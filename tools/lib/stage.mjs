// Runs a game in headless Chrome straight from its sources, under the control of the command line.
import fs from 'node:fs'; import path from 'node:path';
import { launch } from './chrome.mjs'; import { bundle } from './bundle.mjs';
import { fileOf, LIBRARY, loadIndex, ROOT, mentioned, withNeeds } from './library.mjs'; import { serve } from './serve.mjs'; import { takeSlot } from './queue.mjs';

/** Our own frames say nothing to the person who wrote the game: point at the game's lines first. */
function explain(e, dir) {
  if (/OUT_OF_DEVICE_MEMORY|OutOfMemory|vkCreateDevice|INITIALIZATION_FAILED/.test(String(e?.message ?? e))) return 'The graphics card has no memory left; other programs are using it (nvidia-smi shows which).\n  Fix: try again in a minute, close other browsers or games, or add --soft to run on the processor (slow).';
  const t = String(e?.message ?? e).replace(/^in the page: /, ''), lines = t.split('\n'), first = lines.findIndex((l) => /^\s+at /.test(l));
  const head = first < 0 ? t : lines.slice(0, first).join('\n');
  return head.replace(/^(?:Uncaught )?(?:GecamError|InputError|Error): /, '') + (first < 0 ? '' : '\n' + lines.slice(first).filter((l) => !/engine\/src|three\/src|node_modules|<anonymous>$/.test(l)).slice(0, 4).join('\n').replaceAll(dir, '.'));
}
export class Stage {
  static async open(dir, { gpu, width = 960, height = 720, quality, seed = null } = {}) {
    const s = new Stage(); s.dir = path.resolve(dir); s.free = await takeSlot();
    // A crowded graphics card is somebody else's doing and passes: wait for it instead of failing.
    for (let tries = 0; ; tries++) {
      try { return await s.#open({ gpu, width, height, quality, seed }); } catch (e) {
        if (tries >= 20 || !/no memory left|vkCreateDevice|requestDevice/.test(String(e.message))) { s.free(); throw e; }
        if (!tries) console.log('(the graphics card is full: waiting for other programs to finish)');
        s.browser = s.server = s.page = undefined; await new Promise((r) => setTimeout(r, 15000));
      }
    }
  }
  async #open({ gpu, width, height, quality, seed }) {
    const s = this;
    const items = (s.items = loadIndex(s.dir)), { code } = await bundle(s.dir), preload = [...withNeeds(mentioned(s.dir, items), items)];
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style><script>globalThis.__gecamTools=${JSON.stringify({ library: '/library/', preload, quality })}</script><script type="module" src="/game.js"></script>`;
    s.server = await serve(LIBRARY, { handler: async (q, r, url) => {
      const p = decodeURIComponent(url.pathname), send = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); return true; };
      if (p === '/') return send('text/html; charset=utf-8', html);
      if (p === '/game.js') return send('text/javascript; charset=utf-8', code);
      if (p === '/library/index.json') return send('application/json', JSON.stringify(items));
      if (p.startsWith('/library/')) { const f = fileOf(p.slice(9), s.dir); if (!fs.existsSync(f)) { r.writeHead(404).end(); return true; } return send('application/octet-stream', fs.readFileSync(f)); }
      return false;
    } });
    try {
      // The driver's own shader cache survives between runs, which makes every start after the first one quick.
      const cache = path.join(ROOT, '.cache/shaders'); fs.mkdirSync(cache, { recursive: true });
      s.browser = await launch({ gpu, timeout: 240000, env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
      s.page = await s.browser.newPage({ width, height, seed });
      await s.page.goto(s.server.url, { timeout: 60000 });
      await s.page.waitFor(() => !!globalThis.gecam, { timeout: 60000 }).catch((e) => { throw s.problem() ?? e; });
      await s.call('load');
    } catch (e) { const p = s.problem() ?? new Error(explain(e, s.dir)); await s.browser?.close(); await s.server?.close(); throw p; }
    return s;
  }
  /** First thing that went wrong inside the page, if anything did. */
  problem() { const e = this.page?.errors.find((x) => x.type !== 'error' || !/favicon/.test(x.text)); return e ? new Error(explain(e.text, this.dir)) : null; }
  async call(name, ...args) {
    try { const r = await this.page.evalWith({ timeout: 600000 }, (n, a) => gecam[n](...a), name, args); const p = this.problem(); if (p) throw p; return r; } catch (e) { throw this.problem() ?? new Error(explain(e, this.dir)); }
  }
  async photo(file, w = 960, h = 720) { const b = Buffer.from(await this.call('photo', w, h), 'base64'); if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); } return b; }
  async close() { await this.browser?.close(); await this.server?.close(); this.free?.(); }
}
