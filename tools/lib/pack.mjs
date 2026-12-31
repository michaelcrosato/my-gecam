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
// The code comes first and starts as soon as it is there: whoever asks for a file that is still on its way waits for it.
// The game's own code is inside the pack too: no host, minifier or mail scanner finds any code or address to rewrite.
import { deflateRaw, deflateRawSync, inflateRawSync } from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { loadingScreen, screen, stagesOf, TEXT } from './loading.mjs';
import { pageWords } from './page-words.mjs';

const PIECE = 3 * 1024 * 1024; // a multiple of 3, so every piece is whole base64 without padding
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const packed = /\.(avif|webp|png|jpe?g|gif|ktx2|opus|ogg|mp3|m4a|aac|webm|mp4|woff2|gz|br|zip|blobs|motions)$/i; // people and movements are deflated inside
const BEST = { level: 9 }, deflate = promisify(deflateRaw);
/** Deflates everything that gets smaller by it, several files at a time: for `packHtml`, which would do it one after the other. */
export const squeeze = async (files) => new Map(await Promise.all(Object.entries(files).filter(([name]) => !packed.test(name)).map(async ([name, b]) => [name, await deflate(b, BEST)])));

/**
 * The order in the head is 52in1's (catalogue.md, "The head"): charset, then its session client `client` before every other script and byte for byte as it was, then title and `tags`, and
 * only then what else runs or styles: `lines` (the game's own texts as JSON, lines.mjs: the loader reads them already), `script`, the loader's style. `notice` is a comment that comes before all of it. head.mjs makes most of it.
 * The loading screen says `name` and wears what `style` dresses it in; `took` is what the stages of a start took in a test run; `made` = { id, build, tool } says whose page this is and which build. `squeezed`: what `squeeze` has made of the same files and `main.js`.
 */
export function packHtml({ title = 'Game', name = title, main, files = {}, lang = 'en', background = '#000', color = '#ccc', messages = {}, squeezed = null, notice = '', client = '', tags = '', script = '', lines = '', style, took, made = {} }) {
  if (typeof main !== 'string' || !main) throw new Error('packHtml: main must be the bundled game code as a string (esbuild --bundle --format=esm)');
  if (/^\s*import\s*[\w{*'"]/m.test(main.slice(0, 20000)) && /from\s*['"][^'"]+['"]/.test(main.slice(0, 20000))) throw new Error('packHtml: main still has import statements; bundle it first, one HTML file cannot load modules from beside itself');
  const index = [], parts = []; let at = 0;
  const lists = Object.entries(files).sort(([a], [b]) => a.startsWith('lib/') - b.startsWith('lib/')); // what says what there is comes before all of it: on a slow line the game can begin with the first things
  for (const [name, content] of [['main.js', main], ...lists]) {
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content);
    let stored = raw, how = 0;
    if (!packed.test(name)) { const d = squeezed?.get(name) ?? deflateRawSync(raw, BEST); if (d.length < raw.length * 0.97) { stored = d; how = 1; } }
    index.push([name, stored.length, raw.length, how]); parts.push(stored); at += stored.length;
  }
  const all = Buffer.concat(parts, at), pieces = [], sums = [];
  for (let i = 0; i < all.length; i += PIECE) { const p = all.subarray(i, i + PIECE); sums.push(createHash('sha256').update(p).digest('hex').slice(0, 16)); pieces.push(p.toString('base64')); }
  const text = { ...TEXT, ...messages }, show = loadingScreen({ title: name, style, text, stages: stagesOf(took), id: made.id ?? title, build: [made.build, made.tool && `packed by ${made.tool}`].filter(Boolean).join(', ') });
  const config = JSON.stringify({ index, sums, size: all.length, piece: PIECE, text, page: show.config }).replace(/</g, '\\u003c');
  return [
    `<!doctype html>\n${notice}<html lang="${esc(lang)}"><head><meta charset="utf-8">\n`, client ? `<script>${client}</script>\n` : '',
    `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>${esc(title)}</title>\n${tags}${lines}${script}`,
    `<style>html,body{margin:0;height:100%;background:${background};color:${color};overflow:hidden}${show.css}</style></head><body>`,
    show.html,
    `<script>(${loader})(${config}, ${screen}, ${pageWords})</script>\n`,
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

// Runs in the browser, so it uses nothing from this file. Keep it small: with `screen` of loading.mjs and `pageWords` it is the only readable code in the page.
function loader({ index, sums, size, piece, text, page }, screen, words) {
  let own = { say: (t) => t, dir: 'ltr' }; try { own = words(); } catch (e) { console.warn(e); } for (const k in text) text[k] = own.say(text[k]); page.title = own.say(page.title); // in the player's language, if the page has it
  const show = screen({ ...page, text, dir: own.dir }), files = new Map(), checks = [], MB = 1e6;
  let next = 0, at = 0, dead = false, file = 0, begun = false;
  const say = (message, detail) => {
    if (dead) return; dead = true; if (detail) console.error(message, detail); const round = !!globalThis.AIHub?.active; if (round) AIHub.fail(message); // in a round of 52in1 the others need not wait for this one
    show.fail(message, detail ? [`${page.title}: ${message}`, detail, '', ...show.facts()].join('\n') : '', !round);
  };
  for (const [name, stored, raw, how] of index) { const f = { name, stored, raw, how, fill: 0, data: null }; f.here = new Promise((r) => { f.come = r; }); if (!stored) { f.data = new Uint8Array(0); f.come(); } files.set(name, f); } // nothing will ever come for an empty one
  const list = [...files.values()];
  const hex = (b) => Array.from(new Uint8Array(b, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
  const inflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  // The answer about WebGPU comes before the first piece is decoded. A fresh browser can say null once, so ask again.
  const gpu = (async () => {
    if (!navigator.gpu) return say(isSecureContext ? text.noGpu : text.insecure);
    for (let i = 0; i < 8; i++) { if (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)) return true; await new Promise((r) => setTimeout(r, 60 * (i + 1))); }
    say(text.noGpu);
  })();
  // A piece of 3 MB is long on a slow line: how much of it is here already shows in the script that is just being read.
  const read = (more = 0) => show.stage('tape', (at + more) / MB, size / MB, 'mb'), coming = setInterval(() => { const s = document.scripts[document.scripts.length - 1]; let n = 0; if (s?.type === 'text/plain') for (const c of s.childNodes) n += c.length; read(Math.min(n * 0.75, piece, size - at)); }, 300); read();
  const begin = async () => {
    if (begun) return; begun = true;
    if (!(await gpu)) return;
    let code; try { code = await pack.text('main.js'); } catch { return; } // it has said so
    if (dead) return;
    // A browser's remark about its own layout comes as an error too, and stops nothing: no round may be lost for it.
    const failed = (e) => { if (!/^ResizeObserver loop/.test(e?.message)) say(text.failed, String(e?.error?.stack ?? e?.reason?.stack ?? e?.message ?? e).slice(0, 1200)); };
    addEventListener('error', failed); addEventListener('unhandledrejection', failed);
    pack.ready = () => { show.done(); removeEventListener('error', failed); removeEventListener('unhandledrejection', failed); };
    // An inline module script runs wherever this loader itself was allowed to run; import(blob:) is refused by stricter hosts.
    const s = document.createElement('script'); s.type = 'module'; s.textContent = code + '\n//# sourceURL=game.js'; document.head.append(s);
  };
  let arrived; const pack = {
    names: index.map((e) => e[0]), screen: show, /** When all of the page is here. */ whole: new Promise((r) => { arrived = r; }),
    piece() {
      const script = document.currentScript, n = next++; let el = script.previousElementSibling; while (el && el.type !== 'text/plain') el = el.previousElementSibling; // the game may have put its own things in between by now
      if (dead) { el.remove(); script.remove(); return; }
      try {
        const want = Math.min(piece, size - at), bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(el.textContent) : Uint8Array.from(atob(el.textContent), (c) => c.charCodeAt(0));
        if (bytes.length !== want) throw new Error(`piece ${n} has ${bytes.length} bytes instead of ${want}`);
        if (globalThis.crypto?.subtle) checks.push(crypto.subtle.digest('SHA-256', bytes).then((d) => { if (hex(d) !== sums[n]) { const e = new Error(`piece ${n} was changed`); say(text.damaged, e.message); throw e; } }));
        const good = Promise.all(checks); good.catch(() => {});
        for (let from = 0; from < bytes.length;) { // hand the bytes to the files they belong to
          const f = list[file]; f.data ??= new Uint8Array(f.stored);
          const n2 = Math.min(f.stored - f.fill, bytes.length - from); f.data.set(bytes.subarray(from, from + n2), f.fill); f.fill += n2; from += n2; if (f.fill === f.stored) { f.come(good); f.here.catch(() => {}); file++; }
        }
        at += bytes.length; read(); if (list[0].fill === list[0].stored) void begin();
      } catch (e) { say(text.damaged, e.message); }
      el.remove(); script.remove();
    },
    async bytes(name) {
      const f = files.get(name), keep = arguments[1];
      if (!f) throw new Error(`gcPack: there is no file "${name}". Files: ${pack.names.join(', ')}`);
      await f.here;
      if (!f.data) throw new Error(`gcPack: "${name}" was already taken. Keep the bytes yourself, or read it with bytes(name, true)`);
      const data = f.data; if (!keep) f.data = null; // so that memory is freed when the game is done with it
      return f.how ? (pack.inflate ?? inflate)(data) : data; // once the game runs it has helpers for that
    },
    async text(name) { return new TextDecoder().decode(await pack.bytes(name)); },
    async blob(name, type = '') { return new Blob([await pack.bytes(name)], { type }); },
    async bitmap(name, options) { return createImageBitmap(await pack.blob(name), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...options }); },
    /** All of the page is here. */
    start() {
      document.currentScript?.remove(); clearInterval(coming); if (!dead) read();
      if (at === size) { arrived(); void begin(); }
    },
  };
  globalThis.gcPack = pack;
  addEventListener('DOMContentLoaded', () => { if (at !== size) say(text.damaged, `only ${at} of ${size} bytes arrived`); }); // a file that breaks off in the middle never comes to its last line
}
