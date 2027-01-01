// Runs a game in headless Chrome straight from its sources, under the control of the command line.
import fs from 'node:fs'; import path from 'node:path';
import { loadingParts } from './loading.mjs';
import { launch } from './chrome.mjs'; import { bundle } from './bundle.mjs';
import { fileOf, LIBRARY, loadIndex, madeOf, ROOT, mentioned, shown, withNeeds } from './library.mjs'; import { asked, inside, serve } from './serve.mjs'; import { sourceMapper } from './sourcemap.mjs'; import { learns, takeSlot } from './queue.mjs'; import { guard, heldBy, inGB } from './guard.mjs'; import { meant } from './types.mjs';

/** Our own frames say nothing to the person who wrote the game: keep the message, and point at the game's own lines. */
function explain(e, dir, where) {
  const t = String(e?.message ?? e).replace(/^in the page: /, '');
  if (/OUT_OF_DEVICE_MEMORY|OutOfMemory|vkCreateDevice|INITIALIZATION_FAILED/.test(t)) return 'The graphics card has no memory left; other programs are using it (nvidia-smi shows which).\n  Fix: try again in a minute, close other browsers or games, or add --soft to run on the processor (slow).';
  const lines = t.split('\n'), first = lines.findIndex((l) => /^\s+at /.test(l)), head = (first < 0 ? t : lines.slice(0, first).join('\n')).replace(/^(?:Uncaught )?(?:\(in promise\) )?(?:GecamError|InputError|Error): /, '');
  const own = [], ours = [];
  for (const l of first < 0 ? [] : lines.slice(first)) {
    const m = /^\s+at (?:(?:async )?(.*?) \()?.*?\/game\.js:(\d+):(\d+)\)?$/.exec(l), p = m && where?.(+m[2], +m[3]); if (!p) continue;
    (p.file.startsWith(dir + path.sep) ? own : ours).push(`    at ${shown(p.file)}:${p.line}${m[1] && !/<anonymous>|^Object\./.test(m[1]) ? ` (${m[1].split('.').pop()})` : ''}`);
  }
  if (/ is not a function/.test(head) && !/Fix:/.test(head)) { const fix = meant(head); if (fix) own.push(`  Fix: ${fix}`); }
  // No line of the game on the stack: then the engine itself is at fault, and its lines are the clue.
  return [head, ...(own.length ? own : /Fix:/.test(head) ? [] : ours).slice(0, 5)].join('\n');
}
/** Several browsers of one command show the same game: it is put together once for all of them, as long as nobody changes it. Each time took a second, and three at once a gigabyte and a half. */
const once = new Map(), shared = (what, dir, make) => { const k = `${what} ${dir}`, stamp = madeOf(dir).map((f) => { const { mtimeMs, size } = fs.statSync(f); return `${f} ${mtimeMs} ${size}`; }).join('\n'), had = once.get(k); if (had?.stamp === stamp) return had.made; const made = make(); once.set(k, { stamp, made }); made.catch(() => { if (once.get(k)?.made === made) once.delete(k); }); return made; };
export class Stage {
  /** Those that are open. */
  static #all = new Set();
  /** `wait: false`: gives null when this machine has no room for one more game right now. `lang`: one of the three test languages, or one the game has been translated into, as the address of a page names them. `whole`: the picture as a player's window of this size shows it. Without it the tape shows where its lines end, as in all pictures that were made before. */
  static async open(dir, { gpu, width = 960, height = 720, whole = false, quality, seed = null, modest = false, page = false, mobile = false, args = {}, tune = {}, choose = {}, together = null, keys = false, lang = null, captions = null, wait = true } = {}) {
    const s = new Stage(); s.dir = path.resolve(dir); s.size = [width, height]; for (const x of Stage.#all) learns(heldBy(x.browser?.processes() ?? [])); s.free = await takeSlot(wait ? undefined : 0); if (!s.free) return null; // no room for one more just now, with what those take that are there already
    Stage.#all.add(s);
    // A crowded graphics card is somebody else's doing and passes: wait for it instead of failing.
    for (let tries = 0; ; tries++) {
      try { return await s.#open({ gpu, width, height, whole, quality, seed, modest, page, mobile, args, tune, choose, together, keys, lang, captions }); } catch (e) {
        if (tries >= 20 || !/no memory left|vkCreateDevice|requestDevice/.test(String(e.message))) { Stage.#all.delete(s); s.free(); throw e; }
        if (!tries) console.log('(the graphics card is full: waiting for other programs to finish)');
        s.browser = s.server = s.page = undefined; await new Promise((r) => setTimeout(r, 15000));
      }
    }
  }
  async #open({ gpu, width, height, whole, quality, seed, modest, page, mobile, args, tune, choose, together, keys, lang, captions }) {
    const s = this; s.read = Date.now(); /* its sources are read now, however long it has waited for its turn */ const { tagOf, wordsOf } = await import('./lines.mjs'), { translated, translationsTag } = await import('./translate.mjs'), block = (s.words = await shared('words', s.dir, () => wordsOf(s.dir))).block, lines = tagOf(block) + translationsTag(translated(s.dir, block).all); // the same list as in the finished page
    const items = (s.items = loadIndex(s.dir)), { code } = await shared('code', s.dir, () => bundle(s.dir)), preload = [...withNeeds(mentioned(s.dir, items), items)];
    s.where = sourceMapper(code, ROOT); s.packed = new Set(preload);
    // A page as players get it knows of no --set: its session hears of it as soon as there is one, before its first world.
    const told = page && Object.keys(args).length ? `{let s;Object.defineProperty(globalThis,'__gecamSession',{configurable:true,get:()=>s,set(x){(s=x).args=${JSON.stringify(args)}}})}` : '';
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>${lines}<script>${page ? `${told}globalThis.gcPack={names:[],bytes:async(n)=>{const r=await fetch(n==='library.json'?'/library/needed.json':'/library/'+n.slice(4));if(!r.ok)throw new Error(n+': '+r.status);return new Uint8Array(await r.arrayBuffer())}}` : `globalThis.__gecamTools=${JSON.stringify({ library: '/library/', preload, quality, modest, args, tune, choose, together, keys, whole, captions })}`}</script><script type="module" src="/game.js"></script>`;
    s.server = await serve(LIBRARY, { handler: async (q, r, url) => {
      const p = asked(url), send = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); return true; };
      if (p === '/') return send('text/html; charset=utf-8', page ? html.replace('<script type="module"', (m) => loadingParts(path.basename(s.dir)) + m) : html);
      if (p === '/game.js') return send('text/javascript; charset=utf-8', code);
      if (p === '/library/needed.json') return send('application/json', JSON.stringify(Object.fromEntries(preload.map((id) => [id, items[id]]))));
      if (p === '/library/index.json') return send('application/json', JSON.stringify(items));
      if (p.startsWith('/library/')) { const f = fileOf(p.slice(9), s.dir); if (![LIBRARY, path.join(s.dir, 'assets'), path.join(s.dir, 'voices')].some((d) => inside(f, d)) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) { r.writeHead(404).end(); return true; } return send('application/octet-stream', fs.readFileSync(f)); }
      return false;
    } });
    try {
      // The driver's own shader cache survives between runs, which makes every start after the first one quick.
      const cache = path.join(ROOT, '.cache/shaders'); fs.mkdirSync(cache, { recursive: true });
      s.browser = await launch({ gpu, timeout: 240000, env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
      const { browser } = s; s.unguard = guard(browser.child.pid, ({ bytes }) => { const e = new Error(`the game took ${inGB(bytes)} of memory and was stopped before it could take the computer down\n  Fix: something is made again and again without end: look for a while or for loop that never finishes, and for things that update(), autopilot() or g.every add in every step (props.add, fx, new arrays).`); s.stopped = e; browser.cdp.fail(e); browser.kill(); });
      s.page = await s.browser.newPage({ width, height, seed, mobile, userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' : undefined });
      // Only a debugger that was there before can stop a loop that never ends: see #stuck.
      s.page.on('Debugger.paused', (e) => { const look = s.look; s.look = null; if (look) look(e.callFrames); else void s.page.send('Debugger.resume').catch(() => {}); }); await s.page.send('Debugger.enable'); await s.page.send('Debugger.setPauseOnExceptions', { state: 'none' });
      await s.page.goto(s.server.url + (lang ? `?lang=${lang}` : ''), { timeout: 60000 });
      if (page) { // the game itself may fail while it builds its world: say so at once instead of waiting for a title that never comes
        for (const t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 150))) { if (await s.page.eval(() => globalThis.__gecamSession?.phase === 'title')) return s; const bad = s.problem(); if (bad) throw bad; if (Date.now() - t0 > 240000) throw new Error('the title screen did not come within four minutes'); }
      }
      for (const t0 = Date.now(); !(await s.page.eval(() => !!globalThis.gecam)); await new Promise((r) => setTimeout(r, 100))) { const bad = s.problem(); if (bad) throw bad; if (Date.now() - t0 > 60000) throw new Error('the game did not start within a minute'); }
      await s.call('load');
    } catch (e) { const p = s.problem() ?? new Error(explain(e, s.dir, s.where)); s.unguard?.(); s.unguard = undefined; await s.browser?.close(); await s.server?.close(); throw p; }
    return s;
  }
  /** The first line of the game itself on a stack of the page, as "games/x/game.ts:120"; null when it is all engine. */
  place(stack) { for (const m of String(stack).matchAll(/\/game\.js:(\d+):(\d+)/g)) { const p = this.where(+m[1], +m[2]); if (p?.file.startsWith(this.dir + path.sep)) return `${shown(p.file)}:${p.line}`; } return null; }
  /** First thing that went wrong inside the page, if anything did. */
  problem() { if (this.stopped) return this.stopped; const e = this.page?.errors.find((x) => x.type !== 'error' || !/favicon/.test(x.text)); return e ? new Error(explain(e.text, this.dir, this.where)) : null; }
  async call(name, ...args) {
    let over = false; const answer = this.page.evalWith({ timeout: 600000 }, (n, a) => gecam[n](...a), name, args);
    try { const r = await Promise.race([answer, this.#stuck(() => over)]); const p = this.problem(); if (p) throw p; return r; } catch (e) { answer.catch(() => {}); throw this.problem() ?? (e.told ? e : new Error(explain(e, this.dir, this.where))); } finally { over = true; }
  }
  /**
   * Slow is not stuck. Stuck is when the same step of the game is still at it twelve seconds later: then the line on which it turns round is worth more
   * than a time limit. Building a world may take longer. Fails with that line, or never answers.
   */
  #stuck(over) {
    const wait = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); }), never = new Promise(() => {});
    const look = async () => {
      const frames = await Promise.race([new Promise((r) => { this.look = r; void this.page.send('Debugger.pause').catch(() => {}); }), wait(4000)]);
      if (!frames) { this.look = null; return null; } // nothing runs: it waits for the graphics card. The pause comes later all the same; nobody waits for it then, and it is ended at once
      try { const { result } = await this.page.send('Debugger.evaluateOnCallFrame', { callFrameId: frames[0].callFrameId, expression: 'globalThis.gecam?.session?.count + ":" + globalThis.gecam?.session?.run?.time', returnByValue: true }); return { at: result.value, frames }; } finally { await this.page.send('Debugger.resume').catch(() => {}); }
    };
    return (async () => {
      for (await wait(20000); !over(); await wait(15000)) {
        const first = await look().catch(() => null); if (!first) continue; await wait(/:0$/.test(first.at) ? 40000 : 12000); if (over()) break;
        const then = await look().catch(() => null); if (!then || over() || then.at !== first.at) continue;
        const lines = then.frames.map((f) => ({ p: this.where(f.location.lineNumber + 1, f.location.columnNumber + 1), name: f.functionName })).filter((x) => x.p?.file.startsWith(this.dir + path.sep)); if (!lines.length) continue;
        throw Object.assign(new Error(`a loop that never ends, ${(+then.at.split(':')[1]).toFixed(1)} s into the run\n${lines.slice(0, 3).map(({ p, name }) => `    at ${shown(p.file)}:${p.line}${name ? ` (${name})` : ''}`).join('\n')}\n  Fix: nothing in the world moves while a loop is running, so what it waits for never comes. In a sequence wait with: yield () => door.open. In update() write an if instead of a while.`), { told: true });
      }
      return never;
    })();
  }
  /**
   * What the player sees: the recording, and over it questions and paper, on a phone goal, tips and prompts as well. The page itself is only photographed while something of that is up. Straight from Chrome
   * and not through page.screenshot(): that one waits for the canvas's next frame first, and here nothing draws by itself (it gave up after ten seconds, each time).
   */
  async photo(file, w = this.size[0], h = this.size[1]) {
    // A run may have ended, or gone on, while nobody looked. Then the last picture there is shows another moment: new ones are taken of what stands there now, as many as the camera needs to get used to the light.
    // An end counts from the first picture it has missed: its last moment may be another place.
    await this.page.evalWith({ timeout: 240000 }, async (n) => { const { engine: e, run } = gecam.session; if (!(e.time - e.shotAt > (run.over ? 1.5 / e.rate : 0.1))) return; const debt = e.pictureDebt; for (const p of e.panes) p.view.electronics.reset(); for (; n--; ) { await e.draw(); await e.idle(); } e.pictureDebt = debt; }, this.browser.gpu.hardware ? 40 : 8);
    const over = await this.page.eval(async () => {
      if (![...document.querySelectorAll('.over:not([hidden]) :is(.menu, .leaf, .mark:not([hidden])), .over:not([hidden], [data-inside]) :is(.goal.on, .notice, .offer), .glass')].some((e) => e.getClientRects().length)) return false;
      for (const a of document.getAnimations()) try { a.finish(); } catch { /* endless ones */ }
      const c = document.querySelector('#picture'), i = new Image(), { left, top, width, height } = c.getBoundingClientRect(); // the canvas is empty between two pictures: the photo stands in for it
      i.id = 'photo'; i.src = `data:image/png;base64,${await gecam.photo()}`; Object.assign(i.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }); await i.decode(); c.after(i); return true;
    });
    let b; if (!over) b = Buffer.from(await this.call('photo', w, h), 'base64'); else try { b = Buffer.from((await this.page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, optimizeForSpeed: true })).data, 'base64'); } finally { await this.page.eval(() => document.querySelector('#photo')?.remove()); }
    if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); } return b;
  }
  /** Once, however often it is called: by then the place may be somebody else's. */
  close() { return (this.closing ??= (async () => { Stage.#all.delete(this); this.unguard?.(); await this.browser?.close(); await this.server?.close(); this.free?.(); })()); }
}
