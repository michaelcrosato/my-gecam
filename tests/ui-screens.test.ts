// The screens around a game, in a real browser: title, pause, settings, questions, paper, results, with every device and on every
// screen shape. Nothing here may depend on how fast the machine is: a press is one press, and what should happen is waited for.
// Nobody here looks at the 3D picture, so none is taken: game, input, pages and everything that is written run at full speed, with or
// without a graphics card. One test, "with real pictures", goes the whole way with everything on.
//   GC_GPU=swiftshader   without a graphics card
//   GC_PICTURES=yes      every test with real pictures
//   GC_SLOW=500          holds every round up by half a second: a machine that is far too slow, to find out on a fast one what still hangs on speed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { bundle } from '../tools/lib/bundle.mjs';
import { launch } from '../tools/lib/chrome.mjs';
import { fileOf, LIBRARY, loadIndex, mentioned, withNeeds } from '../tools/lib/library.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';
import { serve } from '../tools/lib/serve.mjs';

const dir = path.join(import.meta.dirname, 'labs/ui'), soft = process.env.GC_GPU === 'swiftshader', lag = +(process.env.GC_SLOW ?? 0), blind = !process.env.GC_PICTURES;
/** Milliseconds after which something is taken to be broken. Only a failing test ever waits that long. */
const PATIENCE = lag ? 240000 : soft ? 90000 : 40000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let browser: any, server: any, free: () => void;
/** Every page begins as on a first visit, whatever a failed test has left behind; loading it again is the second visit. */
const CLEAN = `if(!sessionStorage.visited){sessionStorage.visited='yes';localStorage.clear()}`;
const BRAKE = `{const hold=()=>{const t=performance.now();while(performance.now()-t<${lag});requestAnimationFrame(hold)};requestAnimationFrame(hold)}`;
/**
 * Without pictures: the camera decides on lens and light and counts as always, but nothing is drawn, no shader is compiled (that alone keeps a machine
 * without a card busy for half a minute for every page) and no clip is encoded. `?pictures=yes` brings all of it back.
 */
const BLIND = `if(!/pictures=yes/.test(location.search)){let s;GPUDevice.prototype.createComputePipelineAsync=()=>new Promise(()=>{});Object.defineProperty(globalThis,'__gecamSession',{configurable:true,get:()=>s,set(v){s=v;v.wantsClip=false;const e=v.engine,w=e.view;w.record=(_,at,turn,dt,t,rand)=>{w.settings=w.electronics.update(dt,undefined,0,rand);w.aim(at,turn,w.settings.fov);w.index++;return{settled:Promise.resolve()}};e.show=()=>{};e.warmUp=async()=>{for(let i=0;i<3;i++)await e.draw()}}})}`;

before(async () => {
  free = await takeSlot();
  const all = loadIndex(dir), items = Object.fromEntries([...withNeeds(mentioned(dir, all), all)].map((i: any) => [i, (all as any)[i]])), { code } = await bundle(dir);
  // The page of a finished game, with a stand-in for the pack that asks this server.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body><script>${CLEAN}${blind ? BLIND : ''}${lag ? BRAKE : ''}globalThis.gcPack={names:[],bytes:async(n)=>new Uint8Array(await(await fetch('/pack/'+n)).arrayBuffer()),ready(){}}</script><script type="module" src="/game.js"></script></body></html>`;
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
  const patience = query.pictures ? 3 * PATIENCE : PATIENCE; // real pictures take their time without a card
  /** While a new run is built the session still says what it was before. */
  const phase = () => p.eval(() => { const s = (globalThis as any).__gecamSession; return !s ? 'nothing yet' : s.screens?.busy ? 'building' : s.phase; });
  /** The game has taken notice: `n` rounds of its input have gone by, however long they take on this machine. */
  const beat = (n = 2) => p.eval(async (n: number, ms: number) => {
    const s = (globalThis as any).__gecamSession, i = s.screens.input, from = i.frame, t = performance.now();
    while (i.frame < from + n && !s.screens.busy) { if (performance.now() - t > ms) throw new Error(`the game stands still: ${i.frame - from} of ${n} rounds in ${ms / 1000} s`); await new Promise((r) => setTimeout(r, 4)); }
  }, n, patience);
  const said = (): string[] => p.errors.map((e: any) => e.text.split('\n')[0]);
  const h = {
    beat, phase,
    p, eval: p.eval.bind(p) as (fn: any, ...a: any[]) => Promise<any>,
    /** Waits until this is true. */
    async soon(what: string, ok: () => Promise<unknown>, more?: () => Promise<string>) { for (const t = Date.now(); Date.now() - t < patience && !p.errors.length; await wait(20)) if (await ok()) return; assert.fail([what, await more?.().catch(() => ''), ...said().slice(0, 2)].filter(Boolean).join('. ')); },
    /** Waits until this is what it should be, or says what it is instead. */
    async becomes(fn: () => Promise<unknown>, want: unknown, what?: string) { let now: unknown; for (const t = Date.now(); Date.now() - t < patience && !p.errors.length; await wait(20)) if (isDeepStrictEqual((now = await fn()), want)) return; assert.deepEqual(said(), []); assert.deepEqual(now, want, what); },
    until: (want: string) => h.soon(`the game never got to "${want}"`, async () => (await phase()) === want, async () => `it is at "${await phase()}"`),
    async see(sel: string) { let b: any; await h.soon(`nothing on the screen matches ${sel}`, async () => (b = await p.eval((s: string) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, w: r.width }; }, sel))); return b as { x: number; y: number; l: number; w: number }; },
    focus: () => p.eval(() => [...document.querySelectorAll('.menu:not(.behind) .menu-item.focus')].at(-1)?.getAttribute('data-id')),
    // One press each, down and up again before anything can take it for a held key: menus run on by themselves while one is held.
    async key(code: string) { await Promise.all([p.keyDown(code), p.keyUp(code)]); await beat(); },
    async pad(button: number) {
      await p.eval(async (b: number, ms: number) => { const g = globalThis as any, s = g.__gecamSession, i = s.screens.input, round = async () => { const f = i.frame, t = performance.now(); while (i.frame === f && !s.screens.busy && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 2)); }; g.__gc.pad.set(0, { buttons: { [b]: 1 } }); await round(); g.__gc.pad.set(0, { buttons: { [b]: 0 } }); await round(); }, button, patience);
      await beat(1);
    },
    async plug() { await p.gamepad.connect(); await beat(3); },
    /** As long as people hold a key, for what depends on that. */
    async hold(code: string) { await p.keyDown(code); await beat(3); await p.keyUp(code); await beat(); },
    async click(sel: string) { const b = await h.see(sel); await p.click(b.x, b.y); await beat(); },
    /** A finger, down and up again at once: on a slow phone that is over before the game's next round, and has to count all the same. */
    async tap(sel: string) { const b = await h.see(sel); await h.tapAt(b.x, b.y); },
    async tapAt(x: number, y: number) { await Promise.all([p.touch([{ id: 1, x, y }]), p.touch([])]); await beat(); },
    /** A finger that draws across the glass. */
    async swipe(x: number, y: number, by: number, steps = 8) { await p.touch([{ id: 2, x, y }]); for (let i = 1; i <= steps; i++) await p.touch([{ id: 2, x: x + (by * i) / steps, y }]); await p.touch([]); await beat(); },
    /** Plays on to this second of the run without taking pictures. */
    ahead: (to: number) => p.eval(async (to: number) => { const s = (globalThis as any).__gecamSession; for (let n = 1; s.engine.time < to; n++) { s.step(); if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } }, to),
    /** Ends the run and plays its last two seconds on to the results, without pictures. */
    async end(o: object) { await p.eval(async (o: object) => { const s = (globalThis as any).__gecamSession; s.run.end(o); for (let n = 1; s.phase === 'play'; n++) { s.step(); if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } }, o); await h.until('over'); },
    /** The title's card goes, or comes back, now instead of in some seconds. */
    async turn(away: boolean) { await h.eval((away: boolean) => { const t = (globalThis as any).__gecamSession.screens.turns; if (t.away !== away) t.t = 1e3; }, away); await h.soon(`the card did not ${away ? 'go' : 'come back'}`, () => h.eval((away: boolean) => (globalThis as any).__gecamSession.screens.turns.away === away, away)); },
    async toTitle() { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(true)); await h.until('title'); await h.see('[data-id=play]'); },
    async close() { assert.deepEqual(said(), []); await p.close(); },
  };
  try { await h.until('title'); await h.see('[data-id=play]'); } catch (e) { await p.close(); throw e; }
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
      if (what === 'cross') { await h.plug(); }
      await press(); await h.until('play').catch((e) => assert.fail(`${what} does not start the game: ${e.message}`)); await h.toTitle();
    }
    // Moving through the menu, or a button that means "back", must not.
    for (const quiet of [() => h.key('ArrowDown'), () => h.key('Escape'), () => h.pad(13), () => h.pad(1), () => h.p.mouseMove(500, 300)]) { await quiet(); await h.beat(9); assert.equal(await h.phase(), 'title'); }
    await h.close();
  });

  test('the card gives way to the demo, and everything brings it back', async () => {
    const h = await open('tv', { style: 'network' }); await h.plug();
    const look = () => h.eval(() => { const s = (globalThis as any).__gecamSession, q = (x: string) => document.querySelector<HTMLElement>(x)!, seen = (x: string) => getComputedStyle(q(x)).visibility === 'visible' && +getComputedStyle(q(x)).opacity > 0.5; return { away: s.screens.turns.away, card: seen('.title .art'), menu: seen('.title .foot'), line: seen('.attract'), dark: +getComputedStyle(q('.title'), '::before').opacity, sign: s.screens.hud.sign, focus: s.screens.main.model.current.id }; });
    /** What is to be seen once every fade is over. */
    const shows = async (want: 'card' | 'demo', what: string) => { let now: any; await h.soon(what, async () => { now = await look(); return want === 'card' ? !now.away && now.card && now.menu && !now.line : now.away && !now.card && !now.menu && now.line && now.dark === 0; }, async () => JSON.stringify(now)); return now; };
    let now = await shows('card', 'first the card'); assert.ok(now.sign); await h.key('ArrowDown'); assert.equal((await look()).focus, 'how');
    await h.turn(true); now = await shows('demo', 'then the demo with one line, as bright as it is'); assert.equal(now.sign, null, 'the recording shows what is written on it'); assert.equal(now.focus, 'play', 'the button must do what the line says'); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('#stage')!).cursor), 'none');
    assert.match(await h.eval(() => document.querySelector('.attract')!.textContent), /start/);
    const back: Record<string, () => Promise<unknown>> = { 'a key': () => h.key('KeyK'), 'an arrow': () => h.key('ArrowDown'), 'Escape': () => h.key('Escape'), 'the mouse': async () => { for (let i = 0; i < 4; i++) await h.p.mouseMove(400 + i * 4, 300); }, 'a click': () => h.p.click(900, 200), 'circle': () => h.pad(1), 'options': () => h.pad(9), 'the d-pad': () => h.pad(13), 'the stick': async () => { await h.p.gamepad.set({ axes: { 1: 1 } }); await h.beat(); await h.p.gamepad.set({ axes: { 1: 0 } }); await h.beat(); } };
    for (const [what, touch] of Object.entries(back)) { await h.turn(true); await touch(); now = await shows('card', `${what} does not bring the card back`); await h.beat(4); assert.equal(await h.phase(), 'title', `${what} must not start the game yet`); assert.equal((await look()).focus, 'play', `${what} moved through a menu nobody saw`); }
    await h.turn(true); await h.turn(false); await shows('card', 'by itself it comes back too');
    await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words'); await h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 6.9; }); await h.beat(12); assert.equal((await look()).away, false, 'it left while somebody was reading'); await h.key('Escape');
    await h.turn(true); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.soon('the card covers the change to the next demo', async () => !(await look()).away); await h.close();
  });
  test('Enter and cross start the game even while the card is away; a tap wakes it first', async () => {
    const h = await open(); await h.turn(true); await h.key('Enter'); await h.until('play'); await h.toTitle(); await h.plug(); await h.turn(true); await h.pad(0); await h.until('play'); await h.close();
    const t = await open('tall'); await t.turn(true); await t.see('.title .foot [data-id=play]'); await t.tapAt(190, 120); await t.beat(6); assert.equal(await t.phase(), 'title'); assert.equal(await t.eval(() => (globalThis as any).__gecamSession.screens.turns.away), false);
    await t.turn(true); await t.tap('[data-id=play]'); await t.until('play'); await t.close(); // the big button is there all the time and means what it says
  });
  test('the demo goes on while somebody reads the menu', async () => {
    const h = await open(), time = () => h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words');
    const before = await time(); await h.soon('the demo stands still', async () => (await time()) > before);
    // An autopilot holds the stick by asking for it in every step.
    const stick = () => h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y); await h.eval(() => { (globalThis as any).__gecamSession.spec.autopilot = (_g: any, _s: any, pad: any) => pad.vector('move', 0, 1); }); await h.becomes(stick, 1, 'the autopilot lost its hands to the menu'); await h.beat(9); assert.equal(await stick(), 1);
    await h.eval(async () => { await (globalThis as any).__gecamSession.begin(true); }); await h.beat(6); await h.see('.sheet .words'); // the next demo starts behind the page
    await h.key('Escape'); await h.becomes(h.focus, 'how'); await h.close();
  });

  test('pause stops time and shows the goal; every way back works', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.see('.goal.on'); // the lab sets it after a moment
    const ways: [() => Promise<unknown>, () => Promise<unknown>][] = [[() => h.key('Escape'), () => h.key('Enter')], [() => h.hold('Escape'), () => h.hold('Escape')], [() => h.pad(9), () => h.pad(0)], [() => h.pad(9), () => h.pad(1)], [() => h.pad(9), () => h.pad(9)], [() => h.key('Escape'), () => h.click('.pause [data-id=resume]')]];
    await h.plug();
    for (const [stop, go] of ways) {
      await stop(); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck p')?.textContent), /Look in the box/);
      const t = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.beat(18); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.engine.time), t); await go(); await h.until('play'); await h.beat(20);
      assert.equal(await h.phase(), 'play', 'it fell back into the pause by itself');
    }
    await h.close();
  });

  test('every setting does something at once and is remembered', async () => {
    const h = await open(), S = () => h.eval(() => { const s = (globalThis as any).__gecamSession, v = s.settings.value, i = s.screens.input.settings; return { shake: v.shake, holder: s.run.cam.holder.shake, brightness: v.brightness, subtitles: v.subtitles, hud: s.screens.hud.captions, volume: v.volume, glyphs: i.glyphs, invert: i.invertY }; });
    /** All of them at every step: a key that moved the wrong one shows up at once. */
    const want: Record<string, unknown> = { ...(await S()) }, now = async (change: Record<string, unknown>, what: string) => { Object.assign(want, change); await h.becomes(S, want, what); };
    await h.click('[data-id=settings]'); await h.see('.p-picture');
    for (let i = 1; i <= 4; i++) { await h.key('ArrowLeft'); const shake = +(1 - i / 10).toFixed(1); await now({ shake, holder: shake }, 'the slider, and the hand that holds the camera'); }
    await h.key('ArrowDown'); await h.key('ArrowRight'); await h.key('ArrowRight'); await now({ brightness: 1.2 }, 'two steps brighter'); assert.match(await h.eval(() => document.querySelector<HTMLElement>('#picture')!.style.filter), /gc-bright/); await h.key('ArrowDown'); await h.key('Enter'); await now({ subtitles: false, hud: false }, 'captions off');
    await h.key('KeyE'); const t = await h.see('.p-sound .menu-track'); await h.p.mouseMove(t.x, t.y); await h.p.mouseDown(); await h.p.mouseMove(t.l + t.w * 0.3, t.y); await h.p.mouseUp(); await now({ volume: 0.3 }, 'dragging the slider with the mouse');
    await h.click('[data-page=controls]'); await h.see('.p-controls'); await h.key('ArrowRight'); await now({ glyphs: 'xbox' }, 'other pictures for the buttons'); await h.click('[data-id=invertY]'); await now({ invert: true }, 'up is down');
    await h.click('[data-id=buttons]'); await h.see('.controls'); await h.key('Escape'); await h.see('.p-controls'); await h.key('Escape'); await h.becomes(h.focus, 'settings');
    await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title'); await now({}, 'all of it is still there on the next visit'); await h.close();
  });

  test('the mouse moves the focus by hovering', async () => {
    const h = await open(); const at = await h.see('[data-id=credits]'); await h.p.mouseMove(at.x - 40, at.y); await h.p.mouseMove(at.x, at.y); await h.becomes(h.focus, 'credits'); await h.p.mouseDown(); await h.p.mouseUp(); await h.see('.credits .roll'); await h.click('.credits [data-do=back]'); await h.becomes(h.focus, 'credits'); await h.close();
  });

  test('paused before the browser hands over the mouse: Esc pauses the next time too', async () => {
    const h = await open(), mine = () => h.eval(() => !!document.pointerLockElement);
    await h.eval(() => { const g = globalThis as any, real = Element.prototype.requestPointerLock as any; g.__asked = g.__answered = 0; Element.prototype.requestPointerLock = async function (this: Element, o: any) { g.__asked++; await new Promise((r) => setTimeout(r, 150)); try { return await real.call(this, o); } finally { g.__answered++; } } as any; });
    await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); await h.soon('the browser never answered', () => h.eval(() => (globalThis as any).__asked === (globalThis as any).__answered)); await h.becomes(mine, false, 'the mouse is free in the menu'); await h.beat(12); assert.equal(await mine(), false, 'and stays free');
    await h.key('Enter'); await h.until('play'); await h.becomes(mine, true, 'the mouse looks around again'); await h.key('Escape'); await h.until('pause'); await h.close();
  });
  test('Esc in the very moment the mouse is handed over still pauses', async () => {
    const h = await open(); // Chrome eats that key: all the page ever sees is that it does not have the mouse
    await h.eval(() => { const real = Element.prototype.requestPointerLock as any; Element.prototype.requestPointerLock = async function (this: Element, o: any) { await real.call(this, o); document.exitPointerLock(); } as any; });
    await h.key('Enter'); await h.until('pause'); await h.close();
  });
  test('restart and quit ask once more', async () => {
    const h = await open(), quit = () => h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), count = () => h.eval(() => (globalThis as any).__gecamSession.count); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause');
    await h.click('[data-id=quit]'); await h.becomes(quit, 'Quit? Press again'); await h.key('ArrowUp'); await h.becomes(quit, 'Quit');
    const n = await count(); await h.click('[data-id=restart]'); assert.equal(await h.phase(), 'pause'); await h.click('[data-id=restart]'); await h.until('play'); assert.equal(await count(), n + 1); await h.beat(12);
    await h.key('Escape'); await h.until('pause'); await h.click('[data-id=quit]'); await h.click('[data-id=quit]'); await h.until('title'); await h.close();
  });

  test('questions: every device answers, time runs out, the game can still be paused', async () => {
    const h = await open(), ask = (seconds?: number) => h.eval((s: number | null) => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }, s ? { seconds: s } : {}); }, seconds ?? null), answer = () => h.eval(() => (globalThis as any).__q.value), open_ = () => h.eval(() => document.querySelectorAll('.ask').length);
    await h.key('Enter'); await h.until('play'); await h.plug();
    await ask(); await h.see('.ask'); await h.key('ArrowRight'); await h.key('Enter'); await h.becomes(answer, 'no');
    await ask(); await h.see('.ask'); await h.pad(0); await h.becomes(answer, 'yes');
    await ask(); await h.click('.ask [data-id=no]'); await h.becomes(answer, 'no');
    await ask(); await h.see('.ask'); await h.pad(9); await h.until('pause'); assert.equal(await answer(), null); await h.pad(0); await h.until('play'); await h.see('.ask'); await h.pad(0); await h.becomes(answer, 'yes');
    await ask(0.5); await h.becomes(() => h.eval(() => (globalThis as any).__q.done), true, 'the moment does not pass'); assert.equal(await answer(), null); await h.becomes(open_, 0); await h.close();
  });

  test('results show what the game said, and lead on', async () => {
    // The session's own recorder is ready some time after the start: it must not take the place of these stand-ins.
    const h = await open(), count = () => h.eval(() => (globalThis as any).__gecamSession.count); await h.key('Enter'); await h.until('play'); await h.eval(() => { const s = (globalThis as any).__gecamSession; Object.defineProperty(s, 'clip', { get: () => null, set() {}, configurable: true }); s.run.end({ won: false, title: 'Lost <again>', lines: ['one', 'two', 'three', 'four', 'five'] }); }); await h.until('over');
    await h.see('.results.lost'); assert.equal(await h.eval(() => document.querySelector('.results h1')!.textContent), 'Lost <again>'); assert.equal(await h.eval(() => document.querySelectorAll('.results li').length), 4); assert.equal(await h.eval(() => document.querySelectorAll('[data-id=clip]').length), 0);
    await h.key('Enter'); await h.until('play');
    await h.eval(() => { const s = (globalThis as any).__gecamSession; const clip = { frame() {}, save: () => new Promise((r) => setTimeout(r, 200)) }; Object.defineProperty(s, 'clip', { get: () => clip, set() {}, configurable: true }); s.run.end({ won: true }); }); await h.until('over'); await h.click('[data-id=clip]'); await h.becomes(() => h.eval(() => document.querySelector('[data-id=clip] .menu-label')!.textContent), 'Clip saved');
    await h.click('[data-id=title]'); await h.until('title');
    // Nobody there any more: after two minutes the title plays again, and is started once only.
    await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.until('over'); const n = await count();
    await h.eval(() => { (globalThis as any).__gecamSession.screens.input.idleSeconds = 119.5; }); await h.until('title'); await h.beat(12); assert.equal(await count(), n + 1); await h.close();
  });

  for (const shape of ['flat', 'tall'] as const) test(`a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: the whole way with fingers`, async () => {
    const h = await open(shape), many = (sel: string, text = '') => h.eval((s: string, t: string) => [...document.querySelectorAll(s)].filter((e) => e.textContent!.includes(t)).length, sel, text);
    await h.tap('[data-id=how]'); await h.see('.sheet .words'); await h.tap('[data-do=back]'); await h.tap('[data-id=settings]'); await h.tap('[data-page=controls]'); await h.tap('.p-controls [data-id=invertY]'); await h.becomes(() => h.eval(() => (globalThis as any).__gecamSession.screens.input.settings.invertY), true, 'the finger on the switch did nothing'); await h.tap('.p-controls [data-do=back]');
    await h.tap('[data-id=play]'); await h.until('play'); assert.equal(await h.eval(() => !!document.pointerLockElement), false, 'the mouse was captured on a touch screen');
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await h.soon('the stick does not walk', async () => (await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y)) > 0.5); await h.p.touch([]);
    // The finger that uses the thing must not answer the question that comes up under it.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.player.warp([-0.6, -1.2], -30); }); await h.tap('.touch-offer'); await h.see('.ask'); await h.beat(18); assert.equal(await many('.ask'), 1); await h.tap('.ask [data-id=leave]'); await h.becomes(() => many('.ask'), 0); await h.soon('the lab does not answer', async () => (await many('.notice', 'You leave it')) > 0); await h.ahead(2.5); // the lab has said all it has to say, or its next message would slide under the finger
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.hud.notices.clear(); ui.tell('Swipe me away', { seconds: 1e4 }); }); const n = await h.see('.notice'); await h.swipe(n.x, n.y, 128); await h.becomes(() => many('.notice', 'Swipe me'), 0, 'the message stays');
    await h.tap('[data-touch=pause]'); await h.until('pause'); await h.beat(18); assert.equal(await h.phase(), 'pause', 'the finger that paused also resumed'); await h.tap('[data-id=resume]'); await h.until('play'); await h.close();
  });

  test('a button that comes later does not take the stick out of the thumb', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }), has = (a: string) => h.eval((a: string) => !!document.querySelector(`[data-touch=${a}]`), a), forward = () => h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y), reads = (a: string) => h.eval((a: string) => void (globalThis as any).__gecamSession.input.pressed(a), a);
    await h.tap('[data-id=play]'); await h.until('play'); await reads('fire'); await h.soon('the first button does not come', async () => (await has('fire')) && !(await has('melee')));
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await h.soon('the stick does not walk', async () => (await forward()) > 0.5);
    await reads('melee'); await h.beat(12); assert.ok((await forward()) > 0.5, 'the player stands still although the thumb is still on the stick'); await h.p.touch([]); await h.soon('the new button does not come', () => has('melee')); await h.becomes(forward, 0); await h.close();
  });
  test('thumbs get help with driving, a keyboard does not', async () => {
    const h = await open('flat', { controls: 'drive', camera: 'onboard' }), gas = () => h.eval(() => (globalThis as any).__gecamSession.input.value('throttle')); await h.tap('[data-id=play]'); await h.until('play'); await h.becomes(gas, 1);
    const b = await h.see('[data-touch=brake]'); await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.becomes(gas, 0, 'braking has to lift the foot'); await h.p.touch([]); await h.becomes(gas, 1);
    await h.hold('KeyF'); await h.becomes(gas, 0, 'the foot is still down after the player took the keyboard'); await h.close();
    const k = await open('tv', { controls: 'drive', camera: 'onboard' }); await k.key('Enter'); await k.until('play'); await k.beat(12); assert.equal(await k.eval(() => (globalThis as any).__gecamSession.input.value('throttle')), 0); await k.close();
  });

  test('the trigger pulls itself at named enemies only, never at a bystander', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }); await h.tap('[data-id=play]'); await h.until('play');
    // Somebody stands right in front of the player.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run, V = g.cam.position.constructor, p = g.player, a = (p.heading * Math.PI) / 180, at = p.position.clone().add(new V(Math.sin(a) * 2.5, 0, -Math.cos(a) * 2.5)); (globalThis as any).__who = { name: 'X', alive: true, position: at, object: null }; g.made.set('people', { all: [(globalThis as any).__who] }); p.pitch = -12; });
    /** How often the trigger is pulled in so many rounds of the game. */
    const pulls = (rounds: number, enough = Infinity) => h.eval(async (rounds: number, enough: number) => { const i = (globalThis as any).__gecamSession.input, up = i.update.bind(i); let n = 0, steps = 0; i.update = (dt: number) => { up(dt); steps++; if (i.pressed('fire')) n++; }; while (steps < rounds && n < enough) await new Promise((r) => setTimeout(r, 5)); delete i.update; return n; }, rounds, enough === Infinity ? 1e9 : enough);
    assert.equal(await pulls(54), 0, 'it fired at a bystander');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.targets(() => [(globalThis as any).__who])); assert.ok((await pulls(240, 1)) > 0, 'it does not fire at an enemy in the sights');
    const n = await pulls(120); assert.ok(n >= 3 && n <= 6, `a pistol wants a new pull for every shot: there were ${n} in two seconds`);
    await h.eval(() => { (globalThis as any).__who.alive = false; }); await h.beat(24); assert.equal(await pulls(30), 0, 'it goes on firing at a dead man'); await h.close();
  });

  test('messages wait while a question is open or the game is paused', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.tell('Remember this', { seconds: 1.2 })); await h.see('.notice'); const there = () => h.eval(() => [...document.querySelectorAll('.notice')].some((e) => /Remember/.test(e.textContent!)));
    await h.key('Escape'); await h.until('pause'); await h.beat(108); await h.key('Enter'); await h.until('play'); assert.equal(await there(), true, 'it ran out during the pause');
    await h.eval(() => void (globalThis as any).__gecamSession.run.ui.ask('Well?', { a: 'Yes' })); await h.beat(90); assert.equal(await there(), true, 'it ran out behind the question'); await h.key('Enter'); await h.becomes(there, false, 'it never goes'); await h.close();
  });

  test('nothing hangs over the edge on any screen shape', async () => {
    for (const shape of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
      const h = await open(shape, { title: 'THE LONGEST NIGHT OF THE LAST SUMMER', subtitle: 'Found in a car near Garrett County' });
      const outside = () => h.eval(() => [...document.querySelectorAll('.screens .menu:not(.behind) .menu-item, .screens .menu:not(.behind) h2, .screens .art h1 .row, .tabs button, .menu-help button')].filter((e) => { if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.closest('.behind, .covered')) return false; const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map((e) => (e.textContent ?? '').trim()));
      await h.becomes(outside, [], `title, ${shape}`);
      for (const page of ['picture', 'sound', 'controls']) { await h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.settings(at); }, page); await h.see(`.p-${page}`); await h.becomes(outside, [], `${page}, ${shape}`); }
      await h.close();
    }
  });

  test('every style fits every phone and screen, title and ending', async () => {
    const over = () => [...document.querySelectorAll('.screen .art h1 .row, .screen .art p, .screen .art li, .screen .net, .foot .menu-item')].filter((e) => { const r = e.getBoundingClientRect(), b = document.querySelector('#picture')!.getBoundingClientRect(), top = e.closest('.foot') ? 0 : b.top; return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < top - 1 || r.bottom > innerHeight + 1); }).map((e) => (e.textContent ?? '').trim());
    for (const style of ['network', 'station', 'race']) for (const shape of ['tv', 'flat', 'tall'] as const) {
      const h = await open(shape, { style, title: 'THE LAST SUNDAY OF SEPTEMBER', subtitle: 'Live from Cedar Gap, Tennessee' }); await h.becomes(() => h.eval(over), [], `title, ${style}, ${shape}`);
      if (shape === 'tv') await h.key('Enter'); else await h.tap('[data-id=play]'); await h.until('play'); await h.end({ won: true, title: 'You won the whole thing in the last lap', lines: ['1st of 22, by 0.4 seconds', 'Best lap 17.42', 'Two pit stops', 'One broken fender'] });
      await h.becomes(() => h.eval(over), [], `ending, ${style}, ${shape}`); await h.close();
    }
  });
  test('speech goes to the first lines while a name shows, and messages keep clear of a banner', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play');
    /** Is there one of the decoder's black boxes at this line of the sheet? */
    const box = (y: number) => h.eval((y: number) => { const d = (globalThis as any).__gecamSession.run.ui.sheet.still.getContext('2d').getImageData(330, y, 60, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) n++; return n > 50; }, y);
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.goal(null); ui.subtitle('It was about so big. And it was mad.', { who: 'Dale', seconds: 1e4 }); }); await h.becomes(() => box(412), true, 'speech belongs to the bottom'); assert.equal(await box(40), false);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.caption('Dale Pruitt', 'Has seen it', { style: 'news', seconds: 1e4 })); await h.becomes(() => box(40), true, 'above the faces'); assert.equal(await box(120), false, 'over a face'); assert.equal(await box(412), false);
    const from = () => h.eval(() => parseFloat(document.querySelector<HTMLElement>('#stage')!.style.getPropertyValue('--from'))), before = await from(); await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner('Flood warning - Leave the valley now', { color: 'red', seconds: 1e4 })); await h.soon('messages stay under the banner', async () => (await from()) > before + 5, async () => `at ${await from()} %`);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner(null)); await h.becomes(from, before); await h.close();
  });
  test('nothing that is written lies on anything else, in any style, with long lines', async () => {
    const say = "ui.subtitle('I have told them again and again that nobody in this whole valley has ever seen anything like it before.', { who: 'Colleen', seconds: 60 });", name = "ui.caption('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector', { seconds: 60 });", loud = "ui.banner('Everybody leave the valley - by the northern road', { color: 'red', seconds: 60 });";
    const board = "ui.gauge('tires', () => 0.5, { bar: true }); ui.gauge('fuel', () => '9 LAPS'); ui.race(() => ({ lap: [171, 200], position: [16, 22], time: '1:42.7', speed: 268, flag: 'yellow', rows: ['Moreau', 'Hayashi', 'Lindqvist', 'Da Costa', 'Whitlock', 'Kowalski', 'Bodine'].map((name, i) => ({ place: i + 1, number: 10 + i, name, gap: '+' + i, you: i === 6 })) }));";
    const none = "ui.cues.clear(); ui.title = null; ui.banner(null); ui.race(null); for (const id of ['tires', 'fuel', 'battery']) ui.gauge(id, null); ui.draw(null); ui.stale = true;", cameras: Record<string, Record<string, string>> = { tape: { camera: 'hi8' }, evidence: { camera: 'dashcam' }, race: { camera: 'onboard', controls: 'drive' }, film: { camera: 'film16color' }, station: { camera: 'betacam' }, network: { camera: 'betacam', controls: 'drive', station: 'CTN' } };
    for (const style of Object.keys(cameras)) {
      const h = await open('tv', { ...cameras[style], style, title: 'THE LONGEST NIGHT OF THE LAST SUMMER' }); await h.turn(true); await h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = -1e6; });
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
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), none + "ui.draw((c) => { c.fillStyle = '#e8e2d0'; c.fillRect(30, 20, 690, 70); }, { every: 0.1 });"); await h.beat(6); await h.becomes(under, 0, `${style}: on a game's own drawing`);
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), name + say); await h.beat(4); assert.equal(await under(), 0, `${style}: a name came up over the small title`); await h.close();
    }
  });
  test('a film has subtitles instead of a decoder: at its foot, or above an instrument panel', async () => {
    for (const [controls, there, not] of [['walk', [414, 456], [28, 74]], ['fly', [28, 74], [414, 456]]] as [string, [number, number], [number, number]][]) {
      const h = await open('tv', { camera: 'film16color', controls }); await h.turn(true);
      await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.subtitle('Lake, river, the ledge, then Kestrel. The same as always, and never a letter lost.', { who: 'Ray', seconds: 1e4 }); }); await h.beat(6);
      const ink = (y: number[]) => h.eval((y: number[]) => { const d = (globalThis as any).__gecamSession.run.ui.sheet.still.getContext('2d').getImageData(0, y[0], 720, y[1] - y[0]).data; let bright = 0, dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) { if (d[i] > 200 && d[i + 2] < d[i]) bright++; else if (d[i] < 40) dark++; } return { bright, dark }; }, y); await h.soon(`${controls}: no subtitle`, async () => (await ink(there)).bright > 1500); const a = await ink(there), b = await ink(not);
      assert.ok(a.dark < a.bright, `${controls}: a thin edge, no box (${a.dark} dark)`); assert.equal(b.bright, 0, controls); await h.close();
    }
  });
  test('a gauge with nothing to say is gone, label and all', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); const there = () => h.eval(() => (globalThis as any).__gecamSession.run.ui.taken.filter((x: any) => x.what === 'gauge').length);
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.gauge('battery', null); (globalThis as any).__gap = ''; ui.gauge('gap', () => (globalThis as any).__gap, { label: 'GAP' }); }); await h.beat(6); assert.equal(await there(), 0); await h.eval(() => { (globalThis as any).__gap = '+1.4'; }); await h.becomes(there, 1); await h.eval(() => { (globalThis as any).__gap = null; }); await h.becomes(there, 0); await h.close();
  });
  test('after a loss the game goes on from its last checkpoint, if there is one', async () => {
    const h = await open(), items = (menu: string) => h.eval((m: string) => [...document.querySelectorAll(`${m} .menu-item`)].map((e) => (e.textContent ?? '').trim()), menu), run = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return [s.run.from, s.checkpoint?.name ?? null]; }), end = (won: boolean) => h.end({ won, title: 'End' });
    assert.ok(!(await items('.title-menu')).some((t: string) => t.startsWith('From'))); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); assert.ok(!(await items('.pause')).some((t: string) => t.startsWith('From')), 'nothing to go back to yet'); await h.eval(() => (globalThis as any).__gecamSession.pause(false)); await h.until('play');
    await h.eval(() => (globalThis as any).__gecamSession.run.checkpoint('The old bridge', { strip: 2 })); await end(false); assert.deepEqual((await items('.end-menu')).filter((t: string) => t.startsWith('From')), ['From the old bridge', 'From the start']); assert.equal(await h.focus(), 'from'); await h.key('Enter'); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    // In the middle of a run it is the second way to restart, and asks once more like the first.
    await h.key('Escape'); await h.until('pause'); const list = await items('.pause'); assert.equal(list.indexOf('From the old bridge'), list.indexOf('Restart') + 1); await h.click('[data-id=from]'); assert.equal(await h.phase(), 'pause'); await h.click('[data-id=from]'); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    await end(true); assert.ok((await items('.end-menu')).includes('Again') && !(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'whoever has won starts again'); await h.click('[data-id=again]'); await h.until('play'); assert.deepEqual(await run(), [null, null]); await end(false); assert.ok(!(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'a new run has no checkpoint yet'); await h.close();
  });
  test('a game may draw less often than pictures are taken', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.ui.gauge('battery', null); (globalThis as any).__n = 0; g.ui.draw(() => { (globalThis as any).__n++; }, { every: 0.25 }); });
    const at = () => h.eval(() => [(globalThis as any).__n, (globalThis as any).__gecamSession.run.time]), [n0, t0] = await at(); await h.beat(150); const [n1, t1] = await at(), want = (t1 - t0) / 0.25; assert.ok(Math.abs(n1 - n0 - want) <= 1.6, `${n1 - n0} drawings in ${(t1 - t0).toFixed(2)} s`);
    // What it drew stays while something of ours changes, and is gone with null.
    const lit = () => h.eval(() => { const s = (globalThis as any).__gecamSession.run.ui.sheet; return s.moving.getContext('2d').getImageData(100, 300, 1, 1).data[3]; });
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.draw((c: any) => { c.fillStyle = '#fff'; c.fillRect(90, 290, 20, 20); }, { every: 1000 }); }); await h.becomes(lit, 255); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('rounds', () => 7)); await h.beat(9); assert.equal(await lit(), 255); await h.close();
  });
  test('the deck says PLAY over every title that leaves it room, and nothing behind one that does not', async () => {
    for (const [style, title, want] of [['tape', 'TAPE 4', 'PLAY ▶'], ['evidence', 'WARRANT', 'PLAY ▶'], ['race', 'WANGAN', 'PLAY ▶'], ['station', 'BIG FEET', 'PLAY ▶'], ['network', 'SUNDAY 200', 'PLAY ▶'], ['network', 'SUNDAY AT CEDAR GAP', ' ']]) {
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
    await h.becomes(() => h.eval(() => (globalThis as any).__pick.value), 'left', 'nobody answers'); await h.eval(() => { (globalThis as any).__gecamSession.asPlayer = false; }); await h.close();
  });
  /** Something to read is up in a moment, or has gone. */
  const reading = (h: Awaited<ReturnType<typeof open>>) => ({
    at: () => h.eval(() => { const r = (globalThis as any).__gecamSession.run.ui.reader; return r.open ? r.now.at + 1 : 0; }),
    line: () => h.eval(() => (document.querySelector('.leaf p') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''),
    /** The sheet is there and no longer deaf to a press that came with it. */
    ready: () => h.soon('nothing to read came up, or it does not listen', () => h.eval(() => { const n = (globalThis as any).__gecamSession.run.ui.reader.now; return n && n.away < 0 && n.t > 0.6 && n.turned > 0.4; })),
    show: (code: string) => h.eval((c: string) => { const g = (globalThis as any).__gecamSession.run; (globalThis as any).__read = new Function('ui', `return ${c}`)(g.ui); }, code),
    done: () => h.eval(() => (globalThis as any).__read.done),
  });
  test('paper: every button turns the sheets and puts the last one away, and the world waits', async () => {
    const h = await open('tv', { note: 'letter' }), r = reading(h), time = () => h.eval(() => (globalThis as any).__gecamSession.run.time), press = async (what: () => Promise<unknown>, want: number, why: string) => { await r.ready(); await what(); await h.becomes(r.at, want, why); };
    await h.key('Enter'); await h.until('play'); await r.ready(); const t = await time(); await h.beat(30); assert.equal(await time(), t, 'the world goes on'); assert.match(await r.line(), /Next sheet 1 \/ 2/); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('.message')!).visibility), 'hidden', 'the goal lies on the paper');
    await press(() => h.key('KeyE'), 2, 'the button that picked it up'); assert.match(await r.line(), /Put it away 2 \/ 2/); await press(() => h.key('KeyQ'), 1, 'back'); await press(() => h.key('ArrowRight'), 2, 'the arrow'); await r.ready(); await h.key('ArrowRight'); await h.beat(12); assert.equal(await r.at(), 2, 'walking to the right must not put it away');
    await press(() => h.key('KeyE'), 0, 'E does not put it away'); await h.soon('the world does not go on', async () => (await time()) > t); await h.soon('the sequence that waited does not go on', () => h.eval(() => (globalThis as any).__gecamSession.run.journal.some((j: any) => /^read /.test(j[1])))); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.input.mode), null, 'the controls still rest');
    await h.plug();
    for (const [what, how] of Object.entries({ Escape: () => h.key('Escape'), Backspace: () => h.key('Backspace'), Space: () => h.key('Space'), Enter: () => h.key('Enter'), 'a click': () => h.p.click(700, 300), 'the right button': () => h.p.click(700, 300, 'right'), cross: () => h.pad(0), circle: () => h.pad(1), square: () => h.pad(2), R1: () => h.pad(5) })) { await r.show("ui.note('One line.', { by: 'N.' })"); await press(how, 0, `${what} does not put it away`); assert.equal(await r.done(), true); await h.beat(12); assert.equal(await h.phase(), 'play', `${what} also paused the game`); }
    await r.show("ui.note('One line.')"); await r.ready(); await h.pad(9); await h.until('pause'); assert.equal(await r.at(), 1, 'the pause took it away'); await h.pad(0); await h.until('play'); await h.beat(6); assert.equal(await r.at(), 1, 'the button that ended the pause put it away'); await press(() => h.pad(0), 0, 'after the pause it cannot be put away'); await h.close();
  });
  for (const shape of ['flat', 'tall'] as const) test(`paper on a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: a tap, a push, a swipe`, async () => {
    const h = await open(shape, { note: 'letter' }), r = reading(h), [x, y] = shape === 'flat' ? [420, 180] : [190, 160], heading = () => h.eval(() => (globalThis as any).__gecamSession.run.player.heading); await h.tap('[data-id=play]'); await h.until('play'); await r.ready(); const facing = await heading();
    await h.p.touch([{ id: 1, x, y }]); for (const by of [30, 60, 30, 0]) await h.p.touch([{ id: 1, x: x + by, y }]); await h.p.touch([]); await h.beat(12); assert.equal(await r.at(), 1, 'pushed a little and let back, it has to stay');
    await h.tapAt(x, y); await h.becomes(r.at, 2, 'a tap turns it'); await r.show("ui.note('First.\\n'.repeat(12))"); await r.ready(); await h.swipe(x, y, -150); await h.becomes(r.at, 2, 'a swipe turns it'); await r.ready(); await h.swipe(x, y, 150); await h.becomes(r.at, 0, 'a swipe puts it away'); await h.beat(12); assert.equal(await heading(), facing, 'the finger on the paper also turned the camera');
    await h.see('.touch-stick'); await h.close();
  });
  test('paper: the world may go on, the results take it away, and behind the title nobody reads', async () => {
    const h = await open('tv', { note: 'diary', paper: 'goes' }), r = reading(h), time = () => h.eval(() => (globalThis as any).__gecamSession.run.time); await h.soon('the title waits for a reader', () => h.eval(() => (globalThis as any).__gecamSession.run.journal.some((j: any) => /^read /.test(j[1])))); assert.equal(await r.at(), 0);
    await h.key('Enter'); await h.until('play'); await r.ready(); const t = await time(); await h.soon('the world stands still', async () => (await time()) > t); assert.equal(await r.at(), 1); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.becomes(r.at, 0); await h.until('over'); assert.equal(await r.line(), ''); await h.key('Enter'); await h.until('play');
    // Whoever cannot press anything, the autopilot, puts it away after the time it takes to read.
    await h.eval(async () => { const s = (globalThis as any).__gecamSession; s.asPlayer = true; await s.begin(true); }); await r.show("ui.note('Short.')"); await h.becomes(r.done, true, 'the autopilot reads for ever'); await h.eval(() => { (globalThis as any).__gecamSession.asPlayer = false; }); await h.close();
  });
  test('a button and the words after it stay on one line, whatever the player holds', async () => {
    const tips = ['{light} Lamp', '{interact}', 'Press {light} for the lamp', 'Hold {crouch} to hide', '{light} Lamp off, and stand still.', 'It has seen your lamp. {light} Lamp off, and stand still.', 'Use {jump} or {crouch}'];
    for (const [shape, device] of [['tv', 'keyboard'], ['tv', 'pad'], ['tall', 'touch']] as const) {
      const h = await open(shape); if (device === 'pad') { await h.plug(); await h.pad(0); } else if (device === 'touch') await h.tap('[data-id=play]'); else await h.key('Enter'); await h.until('play');
      for (const how of ['tell', 'goal']) for (const tip of tips) {
        const got = await h.eval(([how, tip]: string[]) => {
          const ui = (globalThis as any).__gecamSession.run.ui; ui.hud.notices.clear(); ui.hud.goal(null); ui[how](tip); const el = document.querySelector<HTMLElement>(how === 'goal' ? '.goal' : '.notice-text')!, box = el.closest<HTMLElement>('.notice') ?? el, line = parseFloat(getComputedStyle(el).lineHeight), pad = how === 'goal' ? parseFloat(getComputedStyle(el).paddingTop) * 2 : 0, lines = Math.round((el.clientHeight - pad) / line);
          const one = el.cloneNode(true) as HTMLElement; one.style.cssText = 'position:absolute;white-space:nowrap;width:max-content;visibility:hidden'; el.parentElement!.append(one); const fits = one.offsetWidth + box.offsetWidth - el.clientWidth <= document.querySelector('.message')!.clientWidth; one.remove();
          return { broken: fits && lines > 1, alone: [...el.querySelectorAll<HTMLElement>('.prompt, .touch-pic')].filter((e) => { const k = e.closest('.kept') as HTMLElement | null; return !k || k.offsetHeight > line * 2.6; }).length };
        }, [how, tip]); assert.deepEqual(got, { broken: false, alone: 0 }, `${how} "${tip}" with ${device}`);
      }
      await h.close();
    }
  });
  test('directions for the voice are never written', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); const rows = () => h.eval(() => [...(globalThis as any).__gecamSession.run.ui.cues.rows]), say = (t: string) => h.eval((t: string) => { const { ui } = (globalThis as any).__gecamSession.run; ui.cues.clear(); ui.subtitle(t, { seconds: 1e4 }); }, t);
    await say('[whisper] Sam?'); assert.deepEqual(await rows(), ['SAM?']); await say('[gasps]'); assert.deepEqual(await rows(), []); await h.close();
  });
  test('the results count: the score, below it the best one so far or that this is a new one', async () => {
    const lines = () => [...document.querySelectorAll<HTMLElement>('.results li')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().toUpperCase()), over = () => [...document.querySelectorAll('.screen .art li, .screen .art h1 .row')].filter((e) => { const r = e.getBoundingClientRect(), b = document.querySelector('#picture')!.getBoundingClientRect(), foot = document.querySelector('.foot')!.getBoundingClientRect(); return r.right > innerWidth + 1 || r.top < b.top - 1 || r.bottom > innerHeight + 1 || (foot.top > r.top && r.bottom > foot.top + 1); }).map((e) => e.textContent);
    const ends = async (h: Awaited<ReturnType<typeof open>>, score: number | undefined, want: string[]) => { await h.end({ won: true, title: 'You got out of there alive', lines: ['4 of 5 found', '12 minutes left', 'Seen twice', 'and a fourth'], score }); await h.becomes(() => h.eval(lines), want); await h.becomes(() => h.eval(over), [], 'it does not fit'); }, three = ['4 OF 5 FOUND', '12 MINUTES LEFT', 'SEEN TWICE'];
    for (const [shape, style] of [['tv', 'tape'], ['tv', 'evidence'], ['tv', 'race'], ['tv', 'film'], ['tv', 'station'], ['tv', 'network'], ['tall', 'tape'], ['flat', 'network']] as const) {
      const h = await open(shape, { style }), next = async () => { if (shape === 'tv') await h.key('Enter'); else await h.tap(((await h.phase()) === 'title') ? '[data-id=play]' : '[data-id=again]'); await h.until('play'); }; await next();
      await ends(h, 1240, [...three, 'SCORE 1240']); await next(); await ends(h, 900, [...three, 'SCORE 900', 'BEST 1240']); await next(); await ends(h, 1310, [...three, 'SCORE 1310', style === 'race' ? '新記録 NEW BEST' : 'NEW BEST']); if (style === 'tape') { await next(); await ends(h, undefined, [...three, 'AND A FOURTH']); } await h.close();
    }
  });
  test('with real pictures: title, play, paper, pause and results, and not one complaint from the graphics', async () => {
    const h = await open('tv', { pictures: 'yes', note: 'letter' }), r = reading(h), taken = () => h.eval(() => (globalThis as any).__gecamSession.engine.view.index), more = async (what: string) => { const n = await taken(); await h.soon(`no picture comes: ${what}`, async () => (await taken()) > n + 1); };
    await more('title'); await h.key('Enter'); await h.until('play'); await r.ready(); await more('paper in front of the lens'); await h.key('Backspace'); await h.becomes(r.at, 0); await more('play');
    await h.key('Escape'); await h.until('pause'); const n = await taken(); await h.beat(6); assert.equal(await taken(), n, 'the tape runs on during the pause'); await h.key('Enter'); await h.until('play'); await h.end({ won: true, score: 7 }); await h.see('.results'); await more('results'); await h.close();
  });
  test('mistakes in calls say what to write', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play');
    const say = (code: string) => h.eval((c: string) => { try { new Function('ui', c)((globalThis as any).__gecamSession.run.ui); return 'no error'; } catch (e: any) { return e.message; } }, code);
    for (const [code, want] of [["ui.goal('')", /say what to do in a few words/], ["ui.tell('Press {intract}')", /Write 'interact'/], ["ui.caption('A', 'B', { style: 'new' })", /did you mean style: "news"/], ["ui.caption('A', { seconds: 2 })", /write the second line as text/], ["ui.gauge('a', 5)", /give a function/], ["for (const i of 'abcde') ui.gauge(i, () => 1)", /take one away first/], ["ui.ask('Well?', {})", /give one to six/], ["ui.subtitle('A', { by: 'B' })", /unknown option "by"/], ["ui.draw(1)", /pass a function/], ["ui.race({})", /give a function/], ["ui.race(() => null, { look: 'netwrok' })", /network/], ["ui.banner('')", /WRECK AHEAD/], ["ui.banner('A', { color: 'orange' })", /red/], ["ui.draw(() => {}, { every: 0 })", /number above 0/], ["ui.draw(() => {}, 0.1)", /options must be an object/], ["ui.note('')", /write what stands on the sheet/], ["ui.note('A', { kind: 'leter' })", /letter/], ["ui.note('A', { from: 'B' })", /unknown option "from"/], ["ui.ask('Well?', { a: 'Yes' }); try { ui.note('A'); } finally { ui.answer('a'); }", /wait for the answer first/], ["ui.note('A'); try { ui.ask('Well?', { a: 'Yes' }); } finally { ui.reader.drop(); }", /still being read/]] as [string, RegExp][]) assert.match(await say(code), want, code);
    await h.close();
  });

  test('the picture is only written to when something changed', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('battery', null));
    await h.ahead(10.5); await h.beat(9); // until the last caption of the lab is gone
    const sent = () => h.eval(() => [(globalThis as any).__gecamSession.run.ui.sheet.sent, (globalThis as any).__gecamSession.engine.view.index]), [a, i] = await sent(); await h.beat(90); const [b, j] = await sent(); assert.ok(j > i, 'no pictures were taken'); assert.equal(b, a, 'the sheet was sent again without a change'); await h.close();
  });
});
