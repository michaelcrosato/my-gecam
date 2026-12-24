// The screens around a game, in a real browser: title, pause, settings, questions, results, with every device and on every
// screen shape. GC_GPU=swiftshader runs it without a graphics card.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { bundle } from '../tools/lib/bundle.mjs';
import { launch } from '../tools/lib/chrome.mjs';
import { fileOf, LIBRARY, loadIndex, mentioned, withNeeds } from '../tools/lib/library.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';
import { serve } from '../tools/lib/serve.mjs';

const dir = path.join(import.meta.dirname, '../games/lab-ui'), soft = process.env.GC_GPU === 'swiftshader', slow = soft ? 12 : 1; // patience only: what is awaited is counted in the game's own frames
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let browser: any, server: any, free: () => void;

before(async () => {
  free = await takeSlot();
  const all = loadIndex(dir), items = Object.fromEntries([...withNeeds(mentioned(dir, all), all)].map((i: any) => [i, (all as any)[i]])), { code } = await bundle(dir);
  // The page of a finished game, with a stand-in for the pack that asks this server.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body><script>globalThis.gcPack={names:[],bytes:async(n)=>new Uint8Array(await(await fetch('/pack/'+n)).arrayBuffer()),ready(){}}</script><script type="module" src="/game.js"></script></body></html>`;
  server = await serve(LIBRARY, { handler: async (_q: any, r: any, url: URL) => {
    const p = decodeURIComponent(url.pathname), send = (type: string, body: any) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); return true; };
    if (p === '/') return send('text/html; charset=utf-8', html); if (p === '/game.js') return send('text/javascript; charset=utf-8', code); if (p === '/pack/library.json') return send('application/json', JSON.stringify(items));
    if (!p.startsWith('/pack/lib/')) return false;
    for (let tries = 0; tries < 40; tries++) try { return send('application/octet-stream', fs.readFileSync(fileOf(p.slice(10), dir))); } catch { await wait(250); } // the library may be written anew at this very moment
    return false;
  } } as any);
  browser = await launch({ gpu: soft ? 'swiftshader' : undefined, timeout: 240000 });
});
afterEach(async () => { for (const p of [...(browser?.pages ?? [])]) await p.close(); }); // also those of a failed test: each one holds a whole game
after(async () => { await browser?.close(); await server?.close(); free?.(); });

const SHAPES = { tv: { width: 1280, height: 720 }, flat: { width: 844, height: 390, mobile: true, touch: true }, tall: { width: 390, height: 844, mobile: true, touch: true }, old: { width: 1024, height: 768 }, small: { width: 800, height: 600 }, wide: { width: 2560, height: 1080 }, se: { width: 667, height: 375, mobile: true, touch: true }, mini: { width: 360, height: 640, mobile: true, touch: true } };
/** One page with the player's hands on it. A crowded graphics card is somebody else's doing and passes: that is waited for. */
async function open(shape: keyof typeof SHAPES = 'tv', query: Record<string, string> = {}) {
  for (let tries = 0; ; tries++) try { return await openNow(shape, query); } catch (e: any) { if (tries >= 12 || !/OUT_OF_DEVICE_MEMORY|OutOfMemory|vkCreateDevice|requestDevice/.test(String(e.message))) throw e; await wait(15000); }
}
async function openNow(shape: keyof typeof SHAPES, query: Record<string, string>) {
  const p = await browser.newPage(SHAPES[shape]); await p.goto(`${server.url}?${new URLSearchParams({ reel: 'no', ...query })}`, { timeout: 120000 });
  const phase = () => p.eval(() => (globalThis as any).__gecamSession?.phase);
  /** Lets the game go on for some frames of input, however long they take on this machine. */
  const beat = (n = 3) => p.eval(async (n: number) => {
    const s = (globalThis as any).__gecamSession, i = s.screens.input, from = i.frame, t = performance.now();
    while (i.frame < from + n && !s.screens.busy && performance.now() - t < 20000) await new Promise((r) => setTimeout(r, 4));
  }, n);
  const h = {
    beat,
    p, eval: p.eval.bind(p) as (fn: any, ...a: any[]) => Promise<any>,
    async until(want: string, ms = 20000) { for (const t = Date.now(); Date.now() - t < ms * slow; await wait(40)) { if ((await phase()) === want) return; if (p.errors.length) break; } assert.fail(`the game never got to "${want}", it is at "${await phase()}". ${p.errors.map((e: any) => e.text).slice(0, 2).join('\n')}`); },
    async see(sel: string, ms = 6000) { for (const t = Date.now(); Date.now() - t < ms * slow; await wait(40)) { const b = await p.eval((s: string) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, w: r.width }; }, sel); if (b) return b; } assert.fail(`nothing on the screen matches ${sel}`); },
    focus: () => p.eval(() => [...document.querySelectorAll('.menu:not(.behind) .menu-item.focus')].at(-1)?.getAttribute('data-id')),
    async key(code: string) { await p.keyDown(code); await beat(); await p.keyUp(code); await beat(); },
    async pad(button: number) { await p.gamepad.set({ buttons: { [button]: 1 } }); await beat(); await p.gamepad.set({ buttons: { [button]: 0 } }); await beat(); },
    async click(sel: string) { const b = await h.see(sel); await p.click(b.x, b.y); await beat(); },
    async tap(sel: string) { const b = await h.see(sel); await p.touch([{ id: 1, x: b.x, y: b.y }]); await beat(); await p.touch([]); await beat(); },
    async toTitle() { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(true)); await wait(100); await h.until('title'); await h.see('[data-id=play]'); },
    async close() { await p.eval(() => localStorage.clear()); assert.deepEqual(p.errors.map((e: any) => e.text.split('\n')[0]), []); await p.close(); },
  };
  try { await h.until('title', 60000); await h.see('[data-id=play]'); } catch (e) { await p.close(); throw e; }
  return h;
}

describe('the screens around a game', { timeout: 1800000 }, () => {
  test('any button of any device starts the game', async () => {
    const h = await open();
    const start: Record<string, () => Promise<unknown>> = {
      'Enter': () => h.key('Enter'), 'Space': () => h.key('Space'), 'some other key': () => h.key('KeyK'), 'a click on the picture': () => h.p.click(900, 200),
      'cross': () => h.pad(0), 'square': () => h.pad(2), 'R2': () => h.pad(7), 'options': () => h.pad(9),
    };
    for (const [what, press] of Object.entries(start)) {
      if (soft && !['Enter', 'a click on the picture', 'cross', 'options'].includes(what)) continue; // each start builds a world: without a card the kinds have to do
      if (what === 'cross') { await h.p.gamepad.connect(); await h.beat(12); }
      await press(); await h.until('play').catch((e) => assert.fail(`${what} does not start the game: ${e.message}`)); await h.toTitle();
    }
    // Moving through the menu, or a button that means "back", must not.
    for (const quiet of [() => h.key('ArrowDown'), () => h.key('Escape'), () => h.pad(13), () => h.pad(1), () => h.p.mouseMove(500, 300)]) { await quiet(); await h.beat(9); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'title'); }
    await h.close();
  });

  test('the card gives way to the demo, and everything brings it back', async () => {
    const h = await open('tv', { style: 'network' }); await h.p.gamepad.connect(); await h.beat(12);
    /** Lets the present turn end now instead of in some seconds. */
    const turn = async (away: boolean) => { await h.eval((away: boolean) => { const t = (globalThis as any).__gecamSession.screens.turns; if (t.away !== away) t.t = 1e3; }, away); for (let i = 0; i < 200 && (await look()).away !== away; i++) await wait(20); assert.equal((await look()).away, away); };
    const look = () => h.eval(() => { const s = (globalThis as any).__gecamSession, q = (x: string) => document.querySelector<HTMLElement>(x)!, seen = (x: string) => getComputedStyle(q(x)).visibility === 'visible' && +getComputedStyle(q(x)).opacity > 0.5; return { away: s.screens.turns.away, phase: s.phase, card: seen('.title .art'), menu: seen('.title .foot'), line: seen('.attract'), dark: +getComputedStyle(q('.title'), '::before').opacity, sign: s.screens.hud.sign, focus: s.screens.main.model.current.id }; });
    let now = await look(); assert.ok(now.card && now.menu && !now.line && now.sign, 'first the card'); await h.key('ArrowDown'); assert.equal((await look()).focus, 'how');
    await turn(true); await wait(1500); now = await look(); assert.ok(!now.card && !now.menu && now.line, 'then the demo with one line'); assert.equal(now.dark, 0, 'the picture is still darkened'); assert.equal(now.sign, null, 'the recording shows what is written on it'); assert.equal(now.focus, 'play', 'the button must do what the line says'); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('#stage')!).cursor), 'none');
    assert.match(await h.eval(() => document.querySelector('.attract')!.textContent), /start/);
    const back: Record<string, () => Promise<unknown>> = { 'a key': () => h.key('KeyK'), 'an arrow': () => h.key('ArrowDown'), 'Escape': () => h.key('Escape'), 'the mouse': async () => { for (let i = 0; i < 4; i++) await h.p.mouseMove(400 + i * 4, 300); await h.beat(); }, 'a click': () => h.p.click(900, 200), 'circle': () => h.pad(1), 'options': () => h.pad(9), 'the d-pad': () => h.pad(13), 'the stick': async () => { await h.p.gamepad.set({ axes: { 1: 1 } }); await h.beat(); await h.p.gamepad.set({ axes: { 1: 0 } }); await h.beat(); } };
    for (const [what, touch] of Object.entries(back)) { await turn(true); await touch(); await wait(250); now = await look(); assert.ok(!now.away && now.card && now.menu && !now.line, `${what} does not bring the card back`); assert.equal(now.phase, 'title', `${what} must not start the game yet`); assert.equal(now.focus, 'play', `${what} moved through a menu nobody saw`); }
    await turn(true); await turn(false); await wait(700); assert.ok((await look()).card, 'by itself it comes back too');
    await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words'); await h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 6.9; }); await h.beat(30); assert.equal((await look()).away, false, 'it left while somebody was reading'); await h.key('Escape'); await h.beat(5);
    await turn(true); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.beat(20); assert.equal((await look()).away, false, 'the card covers the change to the next demo'); await h.close();
  });
  test('Enter and cross start the game even while the card is away; a tap wakes it first', async () => {
    const h = await open(), off = () => h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 1e3; }), away = async () => { await off(); for (let i = 0; i < 200 && !(await h.eval(() => (globalThis as any).__gecamSession.screens.turns.away)); i++) await wait(20); };
    await away(); await h.key('Enter'); await h.until('play'); await h.toTitle(); await h.p.gamepad.connect(); await h.beat(12); await away(); await h.pad(0); await h.until('play'); await h.close();
    const t = await open('tall'); await t.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 1e3; }); for (let i = 0; i < 200 && !(await t.eval(() => (globalThis as any).__gecamSession.screens.turns.away)); i++) await wait(20);
    await t.see('.title .foot [data-id=play]'); await t.p.touch([{ id: 1, x: 190, y: 120 }]); await t.beat(); await t.p.touch([]); await t.beat(12); assert.equal(await t.eval(() => (globalThis as any).__gecamSession.phase), 'title'); assert.equal(await t.eval(() => (globalThis as any).__gecamSession.screens.turns.away), false);
    await t.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 1e3; }); await t.beat(10); await t.tap('[data-id=play]'); await t.until('play'); await t.close(); // the big button is there all the time and means what it says
  });
  test('the demo goes on while somebody reads the menu', async () => {
    const h = await open(); await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words');
    const before = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.beat(30); assert.ok((await h.eval(() => (globalThis as any).__gecamSession.engine.time)) > before);
    await h.eval(() => { const s = (globalThis as any).__gecamSession; s.input.bot.vector('move', 0, 1); }); await h.beat(12);
    assert.equal(await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y), 1, 'the autopilot lost its hands to the menu');
    await h.eval(() => void (globalThis as any).__gecamSession.begin(true)); await h.beat(90); await h.see('.sheet .words'); // the next demo starts behind the page
    await h.key('Escape'); assert.equal(await h.focus(), 'how'); await h.close();
  });

  test('pause stops time and shows the goal; every way back works', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.see('.goal.on'); // the lab sets it after a moment
    const ways: [() => Promise<unknown>, () => Promise<unknown>][] = [[() => h.key('Escape'), () => h.key('Enter')], [() => h.key('Escape'), () => h.key('Escape')], [() => h.pad(9), () => h.pad(0)], [() => h.pad(9), () => h.pad(1)], [() => h.pad(9), () => h.pad(9)], [() => h.key('Escape'), () => h.click('.pause [data-id=resume]')]];
    await h.p.gamepad.connect();
    for (const [stop, go] of ways) {
      await stop(); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck p')?.textContent), /Look in the box/);
      const t = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.beat(18); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.engine.time), t); await go(); await h.until('play'); await h.beat(20);
      assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'play', 'it fell back into the pause by itself');
    }
    await h.close();
  });

  test('every setting does something at once and is remembered', async () => {
    const h = await open(), S = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return { ...s.settings.value, holder: s.run.cam.holder.shake, filter: document.querySelector<HTMLElement>('#picture')!.style.filter, hud: s.screens.hud.captions, glyphs: s.screens.input.settings.glyphs, invert: s.screens.input.settings.invertY }; });
    await h.click('[data-id=settings]'); await h.see('.p-picture');
    for (let i = 0; i < 4; i++) await h.key('ArrowLeft'); await h.key('ArrowDown'); await h.key('ArrowRight'); await h.key('ArrowRight'); await h.key('ArrowDown'); await h.key('Enter');
    let s = await S(); assert.equal(s.shake, 0.6); assert.equal(s.holder, 0.6, 'the hand that holds the camera did not notice'); assert.equal(s.brightness, 1.2); assert.match(s.filter, /gc-bright/); assert.equal(s.subtitles, false); assert.equal(s.hud, false);
    await h.key('KeyE'); const t = await h.see('.p-sound .menu-track'); await h.p.mouseMove(t.x, t.y); await h.p.mouseDown(); await h.p.mouseMove(t.l + t.w * 0.3, t.y); await h.p.mouseUp(); await h.beat(5);
    s = await S(); assert.equal(s.volume, 0.3, 'dragging the slider with the mouse');
    await h.click('[data-page=controls]'); await h.key('ArrowRight'); await h.click('[data-id=invertY]'); s = await S(); assert.equal(s.glyphs, 'xbox'); assert.equal(s.invert, true);
    await h.click('[data-id=buttons]'); await h.see('.controls'); await h.key('Escape'); await h.see('.p-controls'); await h.key('Escape'); assert.equal(await h.focus(), 'settings');
    await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title', 60000);
    s = await S(); assert.deepEqual([s.shake, s.holder, s.brightness, s.subtitles, s.volume, s.glyphs, s.invert], [0.6, 0.6, 1.2, false, 0.3, 'xbox', true]);
    await h.close();
  });

  test('the mouse moves the focus by hovering', async () => {
    const h = await open(); const at = await h.see('[data-id=credits]'); await h.p.mouseMove(at.x - 40, at.y); await h.p.mouseMove(at.x, at.y); await h.beat(5); assert.equal(await h.focus(), 'credits'); await h.p.mouseDown(); await h.p.mouseUp(); await h.see('.credits .roll'); await h.click('.credits [data-do=back]'); assert.equal(await h.focus(), 'credits'); await h.close();
  });

  test('paused before the browser hands over the mouse: Esc pauses the next time too', async () => {
    const h = await open();
    await h.eval(() => { const real = Element.prototype.requestPointerLock as any; Element.prototype.requestPointerLock = async function (this: Element, o: any) { await new Promise((r) => setTimeout(r, 150)); return real.call(this, o); } as any; });
    await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); await wait(700); assert.equal(await h.eval(() => !!document.pointerLockElement), false, 'the mouse is free in the menu');
    await h.key('Enter'); await h.until('play'); for (let i = 0; i < 100 && !(await h.eval(() => !!document.pointerLockElement)); i++) await wait(50);
    assert.equal(await h.eval(() => !!document.pointerLockElement), true, 'the mouse looks around again'); await h.key('Escape'); await h.until('pause', 3000); await h.close();
  });
  test('Esc in the very moment the mouse is handed over still pauses', async () => {
    const h = await open(); // Chrome eats that key: all the page ever sees is that it does not have the mouse
    await h.eval(() => { const real = Element.prototype.requestPointerLock as any; Element.prototype.requestPointerLock = async function (this: Element, o: any) { await real.call(this, o); document.exitPointerLock(); } as any; });
    await h.key('Enter'); await h.until('pause', 5000); await h.close();
  });
  test('restart and quit ask once more', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause');
    await h.click('[data-id=quit]'); assert.match(await h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), /Press again/); await h.key('ArrowUp'); await h.beat(5); assert.equal(await h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), 'Quit');
    const n = await h.eval(() => (globalThis as any).__gecamSession.count); await h.click('[data-id=restart]'); await h.click('[data-id=restart]'); await wait(200); await h.until('play'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.count), n + 1); await h.beat(45); // Chrome holds the mouse back for a second after Esc
    await h.key('Escape'); await h.until('pause'); await h.click('[data-id=quit]'); await h.click('[data-id=quit]'); await wait(200); await h.until('title'); await h.close();
  });

  test('questions: every device answers, time runs out, the game can still be paused', async () => {
    const h = await open(), ask = (seconds?: number) => h.eval((s: number | null) => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }, s ? { seconds: s } : {}); }, seconds ?? null), answer = () => h.eval(() => (globalThis as any).__q.value);
    await h.key('Enter'); await h.until('play'); await h.p.gamepad.connect(); await h.beat(9);
    await ask(); await h.see('.ask'); await h.key('ArrowRight'); await h.key('Enter'); assert.equal(await answer(), 'no');
    await ask(); await h.see('.ask'); await h.pad(0); assert.equal(await answer(), 'yes');
    await ask(); await h.click('.ask [data-id=no]'); assert.equal(await answer(), 'no');
    await ask(); await h.see('.ask'); await h.pad(9); await h.until('pause'); assert.equal(await answer(), null); await h.pad(0); await h.until('play'); await h.see('.ask'); await h.pad(0); assert.equal(await answer(), 'yes');
    await ask(0.5); await h.beat(90); assert.equal(await h.eval(() => (globalThis as any).__q.done), true); assert.equal(await answer(), null); assert.equal(await h.eval(() => document.querySelectorAll('.ask').length), 0);
    await h.close();
  });

  test('results show what the game said, and lead on', async () => {
    // The session's own recorder is ready some time after the start: it must not take the place of these stand-ins.
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.eval(() => { const s = (globalThis as any).__gecamSession; Object.defineProperty(s, 'clip', { get: () => null, set() {}, configurable: true }); s.run.end({ won: false, title: 'Lost <again>', lines: ['one', 'two', 'three', 'four', 'five'] }); }); await h.until('over');
    await h.see('.results.lost'); assert.equal(await h.eval(() => document.querySelector('.results h1')!.textContent), 'Lost <again>'); assert.equal(await h.eval(() => document.querySelectorAll('.results li').length), 4); assert.equal(await h.eval(() => document.querySelectorAll('[data-id=clip]').length), 0);
    await h.key('Enter'); await h.until('play');
    await h.eval(() => { const s = (globalThis as any).__gecamSession; const clip = { frame() {}, save: () => new Promise((r) => setTimeout(r, 200)) }; Object.defineProperty(s, 'clip', { get: () => clip, set() {}, configurable: true }); s.run.end({ won: true }); }); await h.until('over'); await h.click('[data-id=clip]'); await h.beat(30); assert.equal(await h.eval(() => document.querySelector('[data-id=clip] .menu-label')!.textContent), 'Clip saved');
    await h.click('[data-id=title]'); await wait(200); await h.until('title');
    // Nobody there any more: after two minutes the title plays again, and is started once only.
    await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.until('over'); const n = await h.eval(() => (globalThis as any).__gecamSession.count);
    await h.eval(() => { (globalThis as any).__gecamSession.screens.input.idleSeconds = 119.5; }); await h.until('title'); await h.beat(20); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.count), n + 1); await h.close();
  });

  for (const shape of ['flat', 'tall'] as const) test(`a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: the whole way with fingers`, async () => {
    const h = await open(shape); await h.tap('[data-id=how]'); await h.see('.sheet .words'); await h.tap('[data-do=back]'); await h.tap('[data-id=settings]'); await h.tap('[data-page=controls]'); await h.tap('.p-controls [data-id=invertY]'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.screens.input.settings.invertY), true); await h.tap('.p-controls [data-do=back]');
    await h.tap('[data-id=play]'); await h.until('play'); assert.equal(await h.eval(() => !!document.pointerLockElement), false, 'the mouse was captured on a touch screen');
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) { await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await wait(16); } await h.beat(9); assert.ok((await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y)) > 0.5, 'the stick does not walk'); await h.p.touch([]);
    // The finger that uses the thing must not answer the question that comes up under it.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.player.warp([-0.6, -1.2], -30); }); await h.tap('.touch-offer'); await h.see('.ask'); await h.beat(18); assert.equal(await h.eval(() => document.querySelectorAll('.ask').length), 1); await h.tap('.ask [data-id=leave]');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.tell('Swipe me away', { seconds: 30 })); const n = await h.see('.notice'); await h.p.touch([{ id: 2, x: n.x, y: n.y }]); for (let i = 1; i < 9; i++) { await h.p.touch([{ id: 2, x: n.x + i * 16, y: n.y }]); await wait(12); } await h.p.touch([]); await h.beat(30); assert.equal(await h.eval(() => [...document.querySelectorAll('.notice')].filter((e) => /Swipe me/.test(e.textContent!)).length), 0);
    await h.tap('[data-touch=pause]'); await h.until('pause'); await h.beat(18); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'pause', 'the finger that paused also resumed'); await h.tap('[data-id=resume]'); await h.until('play'); await h.close();
  });

  test('thumbs get help with driving, a keyboard does not', async () => {
    const h = await open('flat', { controls: 'drive', camera: 'onboard' }), gas = () => h.eval(() => (globalThis as any).__gecamSession.input.value('throttle')); await h.tap('[data-id=play]'); await h.until('play'); await h.beat(12); assert.equal(await gas(), 1);
    const b = await h.see('[data-touch=brake]'); await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.beat(9); assert.equal(await gas(), 0, 'braking has to lift the foot'); await h.p.touch([]); await h.beat(9); assert.equal(await gas(), 1);
    await h.p.keyDown('KeyF'); await h.beat(4); await h.p.keyUp('KeyF'); await h.beat(12); assert.equal(await gas(), 0, 'the foot is still down after the player took the keyboard'); await h.close();
    const k = await open('tv', { controls: 'drive', camera: 'onboard' }); await k.key('Enter'); await k.until('play'); await k.beat(12); assert.equal(await k.eval(() => (globalThis as any).__gecamSession.input.value('throttle')), 0); await k.close();
  });

  test('the trigger pulls itself at named enemies only, never at a bystander', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }); await h.tap('[data-id=play]'); await h.until('play');
    // Somebody stands right in front of the player.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run, V = g.cam.position.constructor, p = g.player, a = (p.heading * Math.PI) / 180, at = p.position.clone().add(new V(Math.sin(a) * 2.5, 0, -Math.cos(a) * 2.5)); (globalThis as any).__who = { name: 'X', alive: true, position: at, object: null }; g.made.set('people', { all: [(globalThis as any).__who] }); p.pitch = -12; });
    const fires = async (seconds: number) => { let hit = false; for (const t = Date.now(); Date.now() - t < seconds * 1000 * slow && !hit; ) { hit = (await h.eval(() => (globalThis as any).__gecamSession.input.value('fire'))) > 0; await wait(20); } return hit; };
    assert.equal(await fires(0.9), false, 'it fired at a bystander');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.targets(() => [(globalThis as any).__who])); assert.equal(await fires(3), true, 'it does not fire at an enemy in the sights');
    const pulls = await h.eval(async () => { const i = (globalThis as any).__gecamSession.input, up = i.update.bind(i); let n = 0, steps = 0; i.update = (dt: number) => { up(dt); steps++; if (i.pressed('fire')) n++; }; while (steps < 120) await new Promise((r) => setTimeout(r, 10)); delete i.update; return n; });
    assert.ok(pulls >= 3 && pulls <= 6, `a pistol wants a new pull for every shot: there were ${pulls} in two seconds`);
    await h.eval(() => { (globalThis as any).__who.alive = false; }); await h.beat(24); assert.equal(await fires(0.5), false, 'it goes on firing at a dead man'); await h.close();
  });

  test('messages wait while a question is open or the game is paused', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.tell('Remember this', { seconds: 1.2 })); await h.see('.notice'); const there = () => h.eval(() => [...document.querySelectorAll('.notice')].some((e) => /Remember/.test(e.textContent!)));
    await h.key('Escape'); await h.until('pause'); await h.beat(108); await h.key('Enter'); await h.until('play'); assert.equal(await there(), true, 'it ran out during the pause');
    await h.eval(() => void (globalThis as any).__gecamSession.run.ui.ask('Well?', { a: 'Yes' })); await h.beat(90); assert.equal(await there(), true, 'it ran out behind the question'); await h.key('Enter'); await h.beat(132); assert.equal(await there(), false); await h.close();
  });

  test('nothing hangs over the edge on any screen shape', async () => {
    for (const shape of (soft ? ['tv', 'flat', 'tall'] : Object.keys(SHAPES)) as (keyof typeof SHAPES)[]) {
      const h = await open(shape, { title: 'THE LONGEST NIGHT OF THE LAST SUMMER', subtitle: 'Found in a car near Garrett County' });
      const outside = () => h.eval(() => [...document.querySelectorAll('.screens .menu:not(.behind) .menu-item, .screens .menu:not(.behind) h2, .screens .art h1 .row, .tabs button, .menu-help button')].filter((e) => { if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.closest('.behind, .covered')) return false; const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map((e) => (e.textContent ?? '').trim()));
      assert.deepEqual(await outside(), [], `title, ${shape}`);
      for (const page of ['picture', 'sound', 'controls']) { await h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.settings(at); }, page); await h.see(`.p-${page}`); assert.deepEqual(await outside(), [], `${page}, ${shape}`); }
      await h.close();
    }
  });

  test('every style fits every phone and screen, title and ending', async () => {
    const over = () => [...document.querySelectorAll('.screen .art h1 .row, .screen .art p, .screen .art li, .screen .net, .foot .menu-item')].filter((e) => { const r = e.getBoundingClientRect(), b = document.querySelector('#picture')!.getBoundingClientRect(), top = e.closest('.foot') ? 0 : b.top; return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < top - 1 || r.bottom > innerHeight + 1); }).map((e) => (e.textContent ?? '').trim());
    for (const style of ['network', 'station', 'race']) for (const shape of ['tv', 'flat', 'tall'] as const) {
      const h = await open(shape, { style, title: 'THE LAST SUNDAY OF SEPTEMBER', subtitle: 'Live from Cedar Gap, Tennessee' }); assert.deepEqual(await h.eval(over), [], `title, ${style}, ${shape}`);
      if (shape === 'tv') await h.key('Enter'); else await h.tap('[data-id=play]'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true, title: 'You won the whole thing in the last lap', lines: ['1st of 22, by 0.4 seconds', 'Best lap 17.42', 'Two pit stops', 'One broken fender'] })); await h.until('over'); await wait(200);
      assert.deepEqual(await h.eval(over), [], `ending, ${style}, ${shape}`); await h.close();
    }
  });
  test('speech goes to the first lines while a name shows, and messages keep clear of a banner', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play');
    /** Is there one of the decoder's black boxes at this line of the sheet? */
    const box = (y: number) => h.eval((y: number) => { const d = (globalThis as any).__gecamSession.run.ui.sheet.still.getContext('2d').getImageData(330, y, 60, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) n++; return n > 50; }, y);
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.goal(null); ui.subtitle('It was about so big. And it was mad.', { who: 'Dale', seconds: 9 }); }); await h.beat(6); assert.equal(await box(412), true, 'speech belongs to the bottom'); assert.equal(await box(40), false);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.caption('Dale Pruitt', 'Has seen it', { style: 'news', seconds: 9 })); await h.beat(30); assert.equal(await box(40), true, 'above the faces'); assert.equal(await box(120), false, 'over a face'); assert.equal(await box(412), false);
    const from = () => h.eval(() => parseFloat(document.querySelector<HTMLElement>('#stage')!.style.getPropertyValue('--from'))), before = await from(); await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner('Flood warning - Leave the valley now', { color: 'red', seconds: 9 })); await h.beat(20); assert.ok((await from()) > before + 5, `messages stay at ${await from()} %, under the banner`);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner(null)); await h.beat(10); assert.equal(await from(), before); await h.close();
  });
  test('nothing that is written lies on anything else, in any style, with long lines', async () => {
    const say = "ui.subtitle('I have told them again and again that nobody in this whole valley has ever seen anything like it before.', { who: 'Colleen', seconds: 60 });", name = "ui.caption('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector', { seconds: 60 });", loud = "ui.banner('Everybody leave the valley - by the northern road', { color: 'red', seconds: 60 });";
    const board = "ui.gauge('tires', () => 0.5, { bar: true }); ui.gauge('fuel', () => '9 LAPS'); ui.race(() => ({ lap: [171, 200], position: [16, 22], time: '1:42.7', speed: 268, flag: 'yellow', rows: ['Moreau', 'Hayashi', 'Lindqvist', 'Da Costa', 'Whitlock', 'Kowalski', 'Bodine'].map((name, i) => ({ place: i + 1, number: 10 + i, name, gap: '+' + i, you: i === 6 })) }));";
    const none = "ui.cues.clear(); ui.title = null; ui.banner(null); ui.race(null); for (const id of ['tires', 'fuel', 'battery']) ui.gauge(id, null); ui.draw(null); ui.stale = true;", cameras: Record<string, Record<string, string>> = { tape: { camera: 'hi8' }, evidence: { camera: 'dashcam' }, race: { camera: 'onboard', controls: 'drive' }, film: { camera: 'film16color' }, station: { camera: 'betacam' }, network: { camera: 'betacam', controls: 'drive', station: 'CTN' } };
    for (const style of soft ? ['tape', 'film'] : Object.keys(cameras)) {
      const h = await open('tv', { ...cameras[style], style, title: 'THE LONGEST NIGHT OF THE LAST SUMMER' }); await h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 1e3; }); for (let i = 0; i < 200 && !(await h.eval(() => (globalThis as any).__gecamSession.screens.turns.away)); i++) await wait(20); await h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = -1e6; });
      let shown = 0;
      for (const [what, code] of Object.entries({ speech: say, name, loud, board, 'name and speech': name + say, 'board and speech': board + say, 'banner and speech': loud + say, 'banner and name': loud + name, everything: board + loud + name + say })) {
        await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), none + code); await h.beat(24);
        const r = await h.eval(() => {
          const s = (globalThis as any).__gecamSession, ui = s.run.ui, t = ui.taken.filter((x: any) => x.what !== 'place'), on: string[] = [], el = document.querySelector<HTMLElement>('.attract')!, b = s.screens.hud.box, q = el.getBoundingClientRect(); t.forEach((a: any, i: number) => t.slice(i + 1).forEach((c: any) => { if (a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0) on.push(`${a.what} on ${c.what}`); }));
          if (el.dataset['at'] !== 'here') return { on, under: 0, here: false, speech: t.some((x: any) => x.what === 'speech') }; // counts what is really drawn under the small title, whatever the lists say
          const d = ui.sheet.still.getContext('2d').getImageData(((q.left - b.x) / b.w) * 720, ((q.top - b.y) / b.h) * 480, (q.width / b.w) * 720, (q.height / b.h) * 480).data; let under = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) under++; return { on, under, here: true, speech: t.some((x: any) => x.what === 'speech') };
        });
        assert.deepEqual(r.on, [], `${style}, ${what}`); assert.equal(r.under, 0, `${style}, ${what}: written under the small title`); if (code.includes('subtitle')) assert.ok(r.speech, `${style}, ${what}: speech has to stay`); shown += +r.here;
      }
      assert.ok(shown >= 5, `${style}: the small title was there in ${shown} of 9 cases only`);
      // What a game draws itself counts too, and my own lettering is not kept waiting for that.
      const under = () => h.eval(() => { const s = (globalThis as any).__gecamSession, el = document.querySelector<HTMLElement>('.attract')!, b = s.screens.hud.box, q = el.getBoundingClientRect(); if (el.dataset['at'] !== 'here') return 0; const d = s.run.ui.sheet.moving.getContext('2d').getImageData(((q.left - b.x) / b.w) * 720, ((q.top - b.y) / b.h) * 480, (q.width / b.w) * 720, (q.height / b.h) * 480).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) n++; return n; });
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), none + "ui.draw((c) => { c.fillStyle = '#e8e2d0'; c.fillRect(30, 20, 690, 70); }, { every: 0.1 });"); await h.beat(90); assert.equal(await under(), 0, `${style}: on a game's own drawing`);
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), name + say); await h.beat(4); assert.equal(await under(), 0, `${style}: a name came up over the small title`); await h.close();
    }
  });
  test('a film has subtitles instead of a decoder: at its foot, or above an instrument panel', async () => {
    for (const [controls, there, not] of [['walk', [414, 456], [28, 74]], ['fly', [28, 74], [414, 456]]] as [string, [number, number], [number, number]][]) {
      const h = await open('tv', { camera: 'film16color', controls }); await h.eval(() => { const s = (globalThis as any).__gecamSession; s.screens.turns.t = 1e3; }); await h.beat(20);
      await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.subtitle('Lake, river, the ledge, then Kestrel. The same as always, and never a letter lost.', { who: 'Ray', seconds: 30 }); }); await h.beat(12);
      const ink = (y: number[]) => h.eval((y: number[]) => { const d = (globalThis as any).__gecamSession.run.ui.sheet.still.getContext('2d').getImageData(0, y[0], 720, y[1] - y[0]).data; let bright = 0, dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) { if (d[i] > 200 && d[i + 2] < d[i]) bright++; else if (d[i] < 40) dark++; } return { bright, dark }; }, y), a = await ink(there), b = await ink(not);
      assert.ok(a.bright > 1500, `${controls}: ${a.bright} warm white samples`); assert.ok(a.dark < a.bright, `${controls}: a thin edge, no box (${a.dark} dark)`); assert.equal(b.bright, 0, controls); await h.close();
    }
  });
  test('a gauge with nothing to say is gone, label and all', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); const there = () => h.eval(() => (globalThis as any).__gecamSession.run.ui.taken.filter((x: any) => x.what === 'gauge').length);
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.gauge('battery', null); (globalThis as any).__gap = ''; ui.gauge('gap', () => (globalThis as any).__gap, { label: 'GAP' }); }); await h.beat(6); assert.equal(await there(), 0); await h.eval(() => { (globalThis as any).__gap = '+1.4'; }); await h.beat(6); assert.equal(await there(), 1); await h.eval(() => { (globalThis as any).__gap = null; }); await h.beat(6); assert.equal(await there(), 0); await h.close();
  });
  test('after a loss the game goes on from its last checkpoint, if there is one', async () => {
    const h = await open(), items = (menu: string) => h.eval((m: string) => [...document.querySelectorAll(`${m} .menu-item`)].map((e) => (e.textContent ?? '').trim()), menu), run = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return [s.run.from, s.checkpoint?.name ?? null]; }), end = (won: boolean) => h.eval((won: boolean) => (globalThis as any).__gecamSession.run.end({ won, title: 'End' }), won);
    assert.ok(!(await items('.title-menu')).some((t: string) => t.startsWith('From'))); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); assert.ok(!(await items('.pause')).some((t: string) => t.startsWith('From')), 'nothing to go back to yet'); await h.eval(() => (globalThis as any).__gecamSession.pause(false)); await h.until('play');
    await h.eval(() => (globalThis as any).__gecamSession.run.checkpoint('The old bridge', { strip: 2 })); await end(false); await h.until('over'); assert.deepEqual((await items('.end-menu')).filter((t: string) => t.startsWith('From')), ['From the old bridge', 'From the start']); assert.equal(await h.focus(), 'from'); await h.key('Enter'); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    // In the middle of a run it is the second way to restart, and asks once more like the first.
    await h.key('Escape'); await h.until('pause'); const list = await items('.pause'); assert.equal(list.indexOf('From the old bridge'), list.indexOf('Restart') + 1); await h.click('[data-id=from]'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'pause'); await h.click('[data-id=from]'); await wait(200); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    await end(true); await h.until('over'); assert.ok((await items('.end-menu')).includes('Again') && !(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'whoever has won starts again'); await h.click('[data-id=again]'); await wait(200); await h.until('play'); assert.deepEqual(await run(), [null, null]); await end(false); await h.until('over'); assert.ok(!(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'a new run has no checkpoint yet'); await h.close();
  });
  test('a game may draw less often than pictures are taken', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.ui.gauge('battery', null); (globalThis as any).__n = 0; g.ui.draw(() => { (globalThis as any).__n++; }, { every: 0.25 }); });
    const at = () => h.eval(() => [(globalThis as any).__n, (globalThis as any).__gecamSession.run.time]), [n0, t0] = await at(); await h.beat(150); const [n1, t1] = await at(), want = (t1 - t0) / 0.25; assert.ok(Math.abs(n1 - n0 - want) <= 1.6, `${n1 - n0} drawings in ${(t1 - t0).toFixed(2)} s`);
    // What it drew stays while something of ours changes, and is gone with null.
    const lit = () => h.eval(() => { const s = (globalThis as any).__gecamSession.run.ui.sheet; return s.moving.getContext('2d').getImageData(100, 300, 1, 1).data[3]; });
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.draw((c: any) => { c.fillStyle = '#fff'; c.fillRect(90, 290, 20, 20); }, { every: 1000 }); }); await h.beat(6); assert.equal(await lit(), 255); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('rounds', () => 7)); await h.beat(6); assert.equal(await lit(), 255); await h.close();
  });
  test('the deck says PLAY over every title that leaves it room, and nothing behind one that does not', async () => {
    for (const [style, title, want] of [['tape', 'TAPE 4', 'PLAY ▶'], ['evidence', 'WARRANT', 'PLAY ▶'], ['race', 'WANGAN', 'PLAY ▶'], ['station', 'BIG FEET', 'PLAY ▶'], ['network', 'SUNDAY 200', 'PLAY ▶'], ['network', 'SUNDAY AT CEDAR GAP', ' ']]) {
      if (soft && style !== 'tape') continue; // geometry of the page, the same with and without a card
      const h = await open('tv', { style, title }), r = await h.eval(() => { const s = (globalThis as any).__gecamSession.screens, b = s.hud.box, e = document.querySelector('.title .art')!, body = (e.querySelector('.paper, .group') ?? e.lastElementChild!).getBoundingClientRect(); return [s.hud.sign, (body.top - b.y) / b.h, (body.right - b.x) / b.w]; }); assert.equal(r[0], want, `${style}: ${title} begins at ${r[1].toFixed(3)} and reaches ${r[2].toFixed(2)}`); await h.close();
    }
  });
  test('a run that is started on the session itself shows what is written on it, too', async () => {
    const h = await open(); assert.match(await h.eval(() => (globalThis as any).__gecamSession.screens.hud.sign), /PLAY/); await h.eval(() => (globalThis as any).__gecamSession.begin(false)); await h.until('play'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.screens.hud.sign), null); await h.close();
  });
  test('pictures of the command line show a recording, the title screen a tape', async () => {
    const h = await open(), now = () => h.eval(() => { const { run } = (globalThis as any).__gecamSession; return [run.demo, run.auto, run.ui.playback]; }); assert.deepEqual(await now(), [true, true, true]);
    await h.eval(async () => { const s = (globalThis as any).__gecamSession; s.asPlayer = true; await s.begin(true); }); assert.deepEqual(await now(), [false, true, false], 'the autopilot plays, and the tape says REC');
    // Nobody is there to answer: questions settle themselves here as on the title screen.
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; (globalThis as any).__pick = ui.ask('Which way?', { left: 'Left', right: 'Right' }); }); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.ui.hud.asking), false);
    for (let i = 0; i < 60 && !(await h.eval(() => (globalThis as any).__pick.done)); i++) await h.beat(6); assert.equal(await h.eval(() => (globalThis as any).__pick.value), 'left'); await h.eval(() => { (globalThis as any).__gecamSession.asPlayer = false; }); await h.close();
  });
  test('mistakes in calls say what to write', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play');
    const say = (code: string) => h.eval((c: string) => { try { new Function('ui', c)((globalThis as any).__gecamSession.run.ui); return 'no error'; } catch (e: any) { return e.message; } }, code);
    for (const [code, want] of [["ui.goal('')", /say what to do in a few words/], ["ui.tell('Press {intract}')", /Write 'interact'/], ["ui.caption('A', 'B', { style: 'new' })", /did you mean style: "news"/], ["ui.caption('A', { seconds: 2 })", /write the second line as text/], ["ui.gauge('a', 5)", /give a function/], ["for (const i of 'abcde') ui.gauge(i, () => 1)", /take one away first/], ["ui.ask('Well?', {})", /give one to six/], ["ui.subtitle('A', { by: 'B' })", /unknown option "by"/], ["ui.draw(1)", /pass a function/], ["ui.race({})", /give a function/], ["ui.race(() => null, { look: 'netwrok' })", /network/], ["ui.banner('')", /WRECK AHEAD/], ["ui.banner('A', { color: 'orange' })", /red/], ["ui.draw(() => {}, { every: 0 })", /number above 0/], ["ui.draw(() => {}, 0.1)", /options must be an object/]] as [string, RegExp][]) assert.match(await say(code), want, code);
    await h.close();
  });

  test('the picture is only written to when something changed', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('battery', null));
    for (const t = Date.now(); Date.now() - t < 90000 && (await h.eval(() => (globalThis as any).__gecamSession.engine.time)) < 10.5; ) await wait(200); // until the last caption of the lab is gone
    const sent = () => h.eval(() => [(globalThis as any).__gecamSession.run.ui.sheet.sent, (globalThis as any).__gecamSession.engine.view.index]), [a, i] = await sent(); await h.beat(90); const [b, j] = await sent(); assert.ok(j > i, 'no pictures were taken'); assert.equal(b, a, 'the sheet was sent again without a change'); await h.close();
  });
});
