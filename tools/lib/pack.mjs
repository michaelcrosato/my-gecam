// Packs a game into one HTML file, and the loader that unpacks it in the browser.
//
//   import { packHtml } from './pack.mjs';
//   const html = packHtml({ title: 'My game', main: bundledJs, files: { 'tex/wall.avif': buffer, 'physics.wasm': buffer } });
//   writeFileSync('game.html', html);
//
// In the game (an ES module bundled into one file, without imports):
//   const bytes = await gcPack.bytes('tex/wall.avif');     // Uint8Array, its own memory; ask for it once
//   const bitmap = await gcPack.bitmap('tex/wall.avif');    // ImageBitmap with the stored colours, for GPU textures
//   gcPack.names                                            // every file in the pack
//
// Layout: all files one after another, cut into pieces of 3 MB. Each piece is base64 inside <script type="text/plain">,
// followed by a tiny script that decodes it and removes the text. So the page shows progress while it loads, and never
// holds all the text at once. Code, JSON, wasm and meshes are deflated; pictures and sound are stored as they are.
// The game's own code is inside the pack too: no host, minifier or mail scanner finds any code or address to rewrite.
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pageWords } from './page-words.mjs';

const PIECE = 3 * 1024 * 1024; // a multiple of 3, so every piece is whole base64 without padding
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const packed = /\.(avif|webp|png|jpe?g|gif|ktx2|opus|ogg|mp3|m4a|aac|webm|mp4|woff2|gz|br|zip)$/i;

/**
 * The order in the head is 52in1's (catalogue.md, "The head"): charset, then its session client `client` before every other script and byte for byte as it was, then title and `tags`, and
 * only then what else runs or styles: `lines` (the game's own texts as JSON, lines.mjs: the loader reads them already), `script`, the loader's style. `notice` is a comment that comes before all of it. head.mjs makes most of it.
 */
export function packHtml({ title = 'Game', main, files = {}, lang = 'en', background = '#000', color = '#ccc', messages = {}, notice = '', client = '', tags = '', script = '', lines = '' }) {
  if (typeof main !== 'string' || !main) throw new Error('packHtml: main must be the bundled game code as a string (esbuild --bundle --format=esm)');
  if (/^\s*import\s*[\w{*'"]/m.test(main.slice(0, 20000)) && /from\s*['"][^'"]+['"]/.test(main.slice(0, 20000))) throw new Error('packHtml: main still has import statements; bundle it first, one HTML file cannot load modules from beside itself');
  const index = [], parts = []; let at = 0;
  for (const [name, content] of Object.entries({ 'main.js': main, ...files })) {
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content);
    let stored = raw, how = 0;
    if (!packed.test(name)) { const d = deflateRawSync(raw, { level: 9 }); if (d.length < raw.length * 0.97) { stored = d; how = 1; } }
    index.push([name, stored.length, raw.length, how]); parts.push(stored); at += stored.length;
  }
  const all = Buffer.concat(parts, at), pieces = [], sums = [];
  for (let i = 0; i < all.length; i += PIECE) { const p = all.subarray(i, i + PIECE); sums.push(createHash('sha256').update(p).digest('hex').slice(0, 16)); pieces.push(p.toString('base64')); }
  const text = { loading: 'Loading', noGpu: 'This game needs WebGPU. Please open it in a current version of Chrome on a computer with a graphics card, or on a recent phone.', insecure: 'WebGPU works only on https pages or in a file on your computer. Please open the https address of this game.', damaged: 'This copy of the game is damaged. Please download it again.', failed: 'The game could not start.', ...messages };
  const config = JSON.stringify({ index, sums, size: all.length, piece: PIECE, text }).replace(/</g, '\\u003c');
  return [
    `<!doctype html>\n${notice}<html lang="${esc(lang)}"><head><meta charset="utf-8">\n`, client ? `<script>${client}</script>\n` : '',
    `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>${esc(title)}</title>\n${tags}${lines}${script}`,
    `<style>html,body{margin:0;height:100%;background:${background};color:${color};overflow:hidden}#gc-load{position:fixed;inset:0;display:grid;place-content:center;justify-items:center;gap:1em;padding:2em;text-align:center;font:18px/1.5 system-ui,sans-serif;white-space:pre-line}#gc-load i{display:block;width:min(60vw,16em);height:4px;background:#fff3}#gc-load b{display:block;height:100%;width:0;background:currentColor}</style></head><body>`,
    `<div id="gc-load" role="status"><span>${esc(text.loading)}</span><i><b></b></i></div>`,
    `<script>(${loader})(${config}, ${pageWords})</script>\n`,
    ...pieces.flatMap((p) => ['<script type="text/plain">', p, '</script><script>gcPack.piece()</script>\n']),
    '<script>gcPack.start()</script></body></html>\n',
  ].join('');
}

/** The files of a packed page again, by name: for whoever has to look into one. */
export function unpack(html) {
  // What the loader was started with: from its first brace to the one that closes it, whatever comes after that.
  const from = html.indexOf('({"index":') + 1; if (!from) throw new Error('unpack: this page was not made by packHtml'); let deep = 0, end = from; for (let quoted = false; end < html.length; end++) { const c = html[end]; if (quoted) { if (c === '\\') end++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true; else if (c === '{' || c === '[') deep++; else if ((c === '}' || c === ']') && !--deep) break; }
  const { index } = JSON.parse(html.slice(from, end + 1)), all = Buffer.concat([...html.matchAll(/<script type="text\/plain">([^<]*)<\/script>/g)].map((m) => Buffer.from(m[1], 'base64'))), out = new Map(); let at = 0;
  for (const [name, stored, , how] of index) { const b = all.subarray(at, (at += stored)); out.set(name, how ? inflateRawSync(b) : b); }
  return out;
}

// Runs in the browser, so it uses nothing from this file. Keep it small: it is the only readable code in the page.
function loader({ index, sums, size, piece, text }, words) {
  let own = { say: (t) => t, dir: 'ltr' }; try { own = words(); } catch (e) { console.warn(e); } for (const k in text) text[k] = own.say(text[k]); // in the player's language, if the page has it
  const box = document.getElementById('gc-load'), files = new Map(), checks = [];
  let next = 0, at = 0, dead = false, file = 0;
  const say = (message, detail) => { if (globalThis.AIHub?.active) AIHub.fail(message); /* in a round of 52in1 the others need not wait for this one */ dead = true; box.style.display = ''; box.textContent = message + (detail ? '\n\n' + detail : ''); if (detail) console.error(message, detail); };
  box.dir = own.dir; box.querySelector('span').textContent = text.loading;
  for (const [name, stored, raw, how] of index) files.set(name, { name, stored, raw, how, fill: 0, data: null });
  const list = [...files.values()];
  const hex = (b) => Array.from(new Uint8Array(b, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
  const inflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  // The answer about WebGPU comes before the first piece is decoded. A fresh browser can say null once, so ask again.
  const gpu = (async () => {
    if (!navigator.gpu) return say(isSecureContext ? text.noGpu : text.insecure);
    for (let i = 0; i < 8; i++) { if (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)) return true; await new Promise((r) => setTimeout(r, 60 * (i + 1))); }
    say(text.noGpu);
  })();
  const pack = {
    names: index.map((e) => e[0]),
    piece() {
      const script = document.currentScript, el = script.previousElementSibling, n = next++;
      if (dead) { el.remove(); script.remove(); return; }
      try {
        const want = Math.min(piece, size - at), bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(el.textContent) : Uint8Array.from(atob(el.textContent), (c) => c.charCodeAt(0));
        if (bytes.length !== want) throw new Error(`piece ${n} has ${bytes.length} bytes instead of ${want}`);
        if (globalThis.crypto?.subtle) checks.push(crypto.subtle.digest('SHA-256', bytes).then((d) => { if (hex(d) !== sums[n]) throw new Error(`piece ${n} was changed`); }));
        for (let from = 0; from < bytes.length;) { // hand the bytes to the files they belong to
          const f = list[file]; f.data ??= new Uint8Array(f.stored);
          const n2 = Math.min(f.stored - f.fill, bytes.length - from); f.data.set(bytes.subarray(from, from + n2), f.fill); f.fill += n2; from += n2; if (f.fill === f.stored) file++;
        }
        at += bytes.length; const bar = box.querySelector('b'); if (bar) bar.style.width = (100 * at) / size + '%';
      } catch (e) { say(text.damaged, e.message); }
      el.remove(); script.remove();
    },
    async bytes(name) {
      const f = files.get(name);
      if (!f) throw new Error(`gcPack: there is no file "${name}". Files: ${pack.names.join(', ')}`);
      if (!f.data) throw new Error(`gcPack: "${name}" was already taken. Keep the bytes yourself, or read it with bytes(name, true)`);
      const data = f.data; if (!arguments[1]) f.data = null; // so that memory is freed when the game is done with it
      return f.how ? inflate(data) : data;
    },
    async text(name) { return new TextDecoder().decode(await pack.bytes(name)); },
    async blob(name, type = '') { return new Blob([await pack.bytes(name)], { type }); },
    async bitmap(name, options) { return createImageBitmap(await pack.blob(name), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...options }); },
    async start() {
      document.currentScript?.remove();
      if (at !== size && !dead) say(text.damaged, `only ${at} of ${size} bytes arrived`);
      if (dead || !(await gpu)) return;
      try { await Promise.all(checks); } catch (e) { return say(text.damaged, e.message); }
      const code = await pack.text('main.js');
      // A browser's remark about its own layout comes as an error too, and stops nothing: no round may be lost for it.
      const failed = (e) => { if (!/^ResizeObserver loop/.test(e?.message)) say(text.failed, String(e?.error?.stack ?? e?.reason?.stack ?? e?.message ?? e).slice(0, 600)); };
      addEventListener('error', failed); addEventListener('unhandledrejection', failed);
      pack.ready = () => { box.remove(); removeEventListener('error', failed); removeEventListener('unhandledrejection', failed); };
      // An inline module script runs wherever this loader itself was allowed to run; import(blob:) is refused by stricter hosts.
      const s = document.createElement('script'); s.type = 'module'; s.textContent = code + '\n//# sourceURL=game.js'; document.head.append(s);
    },
  };
  globalThis.gcPack = pack;
}
