// Runs a game in headless Chrome straight from its sources, under the control of the command line.
import fs from 'node:fs'; import path from 'node:path';
import { launch } from './chrome.mjs'; import { bundle } from './bundle.mjs';
import { fileOf, LIBRARY, loadIndex, ROOT, mentioned, withNeeds } from './library.mjs'; import { serve } from './serve.mjs'; import { sourceMapper } from './sourcemap.mjs'; import { takeSlot } from './queue.mjs'; import { guard, inGB } from './guard.mjs';

/** Our own frames say nothing to the person who wrote the game: keep the message, and point at the game's own lines. */
function explain(e, dir, where) {
  const t = String(e?.message ?? e).replace(/^in the page: /, '');
  if (/OUT_OF_DEVICE_MEMORY|OutOfMemory|vkCreateDevice|INITIALIZATION_FAILED/.test(t)) return 'The graphics card has no memory left; other programs are using it (nvidia-smi shows which).\n  Fix: try again in a minute, close other browsers or games, or add --soft to run on the processor (slow).';
  const lines = t.split('\n'), first = lines.findIndex((l) => /^\s+at /.test(l)), head = (first < 0 ? t : lines.slice(0, first).join('\n')).replace(/^(?:Uncaught )?(?:\(in promise\) )?(?:GecamError|InputError|Error): /, '');
  const own = [], ours = [];
  for (const l of first < 0 ? [] : lines.slice(first)) {
    const m = /^\s+at (?:(?:async )?(.*?) \()?.*?\/game\.js:(\d+):(\d+)\)?$/.exec(l), p = m && where?.(+m[2], +m[3]); if (!p) continue;
    (p.file.startsWith(dir + path.sep) ? own : ours).push(`    at ${path.relative(process.cwd(), p.file)}:${p.line}${m[1] && !/<anonymous>|^Object\./.test(m[1]) ? ` (${m[1].split('.').pop()})` : ''}`);
  }
  // No line of the game on the stack: then the engine itself is at fault, and its lines are the clue.
  return [head, ...(own.length ? own : /Fix:/.test(head) ? [] : ours).slice(0, 4)].join('\n');
}
export class Stage {
  static async open(dir, { gpu, width = 960, height = 720, quality, seed = null, modest = false, page = false, mobile = false, args = {} } = {}) {
    const s = new Stage(); s.dir = path.resolve(dir); s.free = await takeSlot();
    // A crowded graphics card is somebody else's doing and passes: wait for it instead of failing.
    for (let tries = 0; ; tries++) {
      try { return await s.#open({ gpu, width, height, quality, seed, modest, page, mobile, args }); } catch (e) {
        if (tries >= 20 || !/no memory left|vkCreateDevice|requestDevice/.test(String(e.message))) { s.free(); throw e; }
        if (!tries) console.log('(the graphics card is full: waiting for other programs to finish)');
        s.browser = s.server = s.page = undefined; await new Promise((r) => setTimeout(r, 15000));
      }
    }
  }
  async #open({ gpu, width, height, quality, seed, modest, page, mobile, args }) {
    const s = this;
    const items = (s.items = loadIndex(s.dir)), { code } = await bundle(s.dir), preload = [...withNeeds(mentioned(s.dir, items), items)];
    s.where = sourceMapper(code, ROOT); s.packed = new Set(preload);
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style><script>${page ? `globalThis.gcPack={names:[],bytes:async(n)=>{const r=await fetch(n==='library.json'?'/library/needed.json':'/library/'+n.slice(4));if(!r.ok)throw new Error(n+': '+r.status);return new Uint8Array(await r.arrayBuffer())}}` : `globalThis.__gecamTools=${JSON.stringify({ library: '/library/', preload, quality, modest, args })}`}</script><script type="module" src="/game.js"></script>`;
    s.server = await serve(LIBRARY, { handler: async (q, r, url) => {
      const p = decodeURIComponent(url.pathname), send = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); return true; };
      if (p === '/') return send('text/html; charset=utf-8', html);
      if (p === '/game.js') return send('text/javascript; charset=utf-8', code);
      if (p === '/library/needed.json') return send('application/json', JSON.stringify(Object.fromEntries(preload.map((id) => [id, items[id]]))));
      if (p === '/library/index.json') return send('application/json', JSON.stringify(items));
      if (p.startsWith('/library/')) { const f = fileOf(p.slice(9), s.dir); if (!fs.existsSync(f)) { r.writeHead(404).end(); return true; } return send('application/octet-stream', fs.readFileSync(f)); }
      return false;
    } });
    try {
      // The driver's own shader cache survives between runs, which makes every start after the first one quick.
      const cache = path.join(ROOT, '.cache/shaders'); fs.mkdirSync(cache, { recursive: true });
      s.browser = await launch({ gpu, timeout: 240000, env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
      const { browser } = s; s.unguard = guard(browser.child.pid, ({ bytes }) => { const e = new Error(`the game took ${inGB(bytes)} of memory and was stopped before it could take the computer down\n  Fix: something is made again and again without end: look for a while or for loop that never finishes, and for things that update(), autopilot() or g.every add in every step (props.add, fx, new arrays).`); s.stopped = e; browser.cdp.fail(e); browser.kill(); });
      s.page = await s.browser.newPage({ width, height, seed, mobile, userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' : undefined });
      await s.page.goto(s.server.url, { timeout: 60000 });
      if (page) { // the game itself may fail while it builds its world: say so at once instead of waiting for a title that never comes
        for (const t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 150))) { if (await s.page.eval(() => globalThis.__gecamSession?.phase === 'title')) return s; const bad = s.problem(); if (bad) throw bad; if (Date.now() - t0 > 240000) throw new Error('the title screen did not come within four minutes'); }
      }
      await s.page.waitFor(() => !!globalThis.gecam, { timeout: 60000 }).catch((e) => { throw s.problem() ?? e; });
      await s.call('load');
    } catch (e) { const p = s.problem() ?? new Error(explain(e, s.dir, s.where)); await s.browser?.close(); await s.server?.close(); throw p; }
    return s;
  }
  /** First thing that went wrong inside the page, if anything did. */
  problem() { if (this.stopped) return this.stopped; const e = this.page?.errors.find((x) => x.type !== 'error' || !/favicon/.test(x.text)); return e ? new Error(explain(e.text, this.dir, this.where)) : null; }
  async call(name, ...args) {
    try { const r = await this.page.evalWith({ timeout: 600000 }, (n, a) => gecam[n](...a), name, args); const p = this.problem(); if (p) throw p; return r; } catch (e) { throw this.problem() ?? new Error(explain(e, this.dir, this.where)); }
  }
  /**
   * What the player sees: the recording, and over it goal, tips, prompts and questions. The page itself is only photographed while something of that is up. Straight from Chrome
   * and not through page.screenshot(): that one waits for the canvas's next frame first, and here nothing draws by itself (it gave up after ten seconds, each time).
   */
  async photo(file, w = 960, h = 720) {
    const over = await this.page.eval(async () => {
      if (![...document.querySelectorAll('.over:not([hidden]) :is(.goal.on, .notice, .offer, .menu, .leaf)')].some((e) => e.getClientRects().length)) return false;
      for (const a of document.getAnimations()) try { a.finish(); } catch { /* endless ones */ }
      const c = document.querySelector('#picture'), i = new Image(), { left, top, width, height } = c.getBoundingClientRect(); // the canvas is empty between two pictures: the photo stands in for it
      i.id = 'photo'; i.src = `data:image/png;base64,${await gecam.photo(960, 720)}`; Object.assign(i.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }); await i.decode(); c.after(i); return true;
    });
    let b; if (!over) b = Buffer.from(await this.call('photo', w, h), 'base64'); else try { b = Buffer.from((await this.page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, optimizeForSpeed: true })).data, 'base64'); } finally { await this.page.eval(() => document.querySelector('#photo')?.remove()); }
    if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); } return b;
  }
  async close() { this.unguard?.(); await this.browser?.close(); await this.server?.close(); this.free?.(); }
}
