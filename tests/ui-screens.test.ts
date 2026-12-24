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

const dir = path.join(import.meta.dirname, '../games/lab-ui'), soft = process.env.GC_GPU === 'swiftshader', slow = soft ? 12 : 1;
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
    return p.startsWith('/pack/lib/') ? send('application/octet-stream', fs.readFileSync(fileOf(p.slice(10), dir))) : false;
  } } as any);
  browser = await launch({ gpu: soft ? 'swiftshader' : undefined, timeout: 240000 });
});
afterEach(async () => { for (const p of [...(browser?.pages ?? [])]) await p.close(); }); // also those of a failed test: each one holds a whole game
after(async () => { await browser?.close(); await server?.close(); free?.(); });

const SHAPES = { tv: { width: 1280, height: 720 }, flat: { width: 844, height: 390, mobile: true, touch: true }, tall: { width: 390, height: 844, mobile: true, touch: true } };
/** One page with the player's hands on it. */
async function open(shape: keyof typeof SHAPES = 'tv', query: Record<string, string> = {}) {
  const p = await browser.newPage(SHAPES[shape]); await p.goto(`${server.url}?${new URLSearchParams({ reel: 'no', ...query })}`, { timeout: 120000 });
  const phase = () => p.eval(() => (globalThis as any).__gecamSession?.phase);
  const h = {
    p, eval: p.eval.bind(p) as (fn: any, ...a: any[]) => Promise<any>,
    async until(want: string, ms = 20000) { for (const t = Date.now(); Date.now() - t < ms * slow; await wait(40)) { if ((await phase()) === want) return; if (p.errors.length) break; } assert.fail(`the game never got to "${want}", it is at "${await phase()}". ${p.errors.map((e: any) => e.text).slice(0, 2).join('\n')}`); },
    async see(sel: string, ms = 6000) { for (const t = Date.now(); Date.now() - t < ms * slow; await wait(40)) { const b = await p.eval((s: string) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, w: r.width }; }, sel); if (b) return b; } assert.fail(`nothing on the screen matches ${sel}`); },
    focus: () => p.eval(() => [...document.querySelectorAll('.menu:not(.behind) .menu-item.focus')].at(-1)?.getAttribute('data-id')),
    async key(code: string) {
      if (code !== 'Enter') { await p.keyDown(code); await wait(60 * slow); await p.keyUp(code); } // the driver cannot spell Enter
      else for (const type of ['keyDown', 'keyUp']) { await p.send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}) }); await wait(60 * slow); }
      await wait(50 * slow);
    },
    async pad(button: number) { await p.gamepad.set({ buttons: { [button]: 1 } }); await wait(80 * slow); await p.gamepad.set({ buttons: { [button]: 0 } }); await wait(60 * slow); },
    async click(sel: string) { const b = await h.see(sel); await p.click(b.x, b.y); await wait(60 * slow); },
    async tap(sel: string) { const b = await h.see(sel); await p.touch([{ id: 1, x: b.x, y: b.y }]); await wait(60 * slow); await p.touch([]); await wait(80 * slow); },
    async toTitle() { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(true)); await wait(100); await h.until('title'); await h.see('[data-id=play]'); },
    async close() { assert.deepEqual(p.errors.map((e: any) => e.text.split('\n')[0]), []); await p.close(); },
  };
  await h.until('title', 60000); await h.see('[data-id=play]');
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
      if (what === 'cross') { await h.p.gamepad.connect(); await wait(200 * slow); }
      await press(); await h.until('play').catch((e) => assert.fail(`${what} does not start the game: ${e.message}`)); await h.toTitle();
    }
    // Moving through the menu, or a button that means "back", must not.
    for (const quiet of [() => h.key('ArrowDown'), () => h.key('Escape'), () => h.pad(13), () => h.pad(1), () => h.p.mouseMove(500, 300)]) { await quiet(); await wait(150 * slow); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'title'); }
    await h.close();
  });

  test('the demo goes on while somebody reads the menu', async () => {
    const h = await open(); await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words');
    const before = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await wait(500 * slow); assert.ok((await h.eval(() => (globalThis as any).__gecamSession.engine.time)) > before);
    await h.eval(() => { const s = (globalThis as any).__gecamSession; s.input.bot.vector('move', 0, 1); }); await wait(200 * slow);
    assert.equal(await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y), 1, 'the autopilot lost its hands to the menu');
    await h.eval(() => void (globalThis as any).__gecamSession.begin(true)); await wait(1500 * slow); await h.see('.sheet .words'); // the next demo starts behind the page
    await h.key('Escape'); assert.equal(await h.focus(), 'how'); await h.close();
  });

  test('pause stops time and shows the goal; every way back works', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.see('.goal.on'); // the lab sets it after a moment
    const ways: [() => Promise<unknown>, () => Promise<unknown>][] = [[() => h.key('Escape'), () => h.key('Enter')], [() => h.key('Escape'), () => h.key('Escape')], [() => h.pad(9), () => h.pad(0)], [() => h.pad(9), () => h.pad(1)], [() => h.pad(9), () => h.pad(9)], [() => h.key('Escape'), () => h.click('.pause [data-id=resume]')]];
    await h.p.gamepad.connect();
    for (const [stop, go] of ways) {
      await stop(); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck p')?.textContent), /Look in the box/);
      const t = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await wait(300 * slow); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.engine.time), t); await go(); await h.until('play'); await wait(150 * slow);
    }
    await h.close();
  });

  test('every setting does something at once and is remembered', async () => {
    const h = await open(), S = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return { ...s.settings.value, holder: s.run.cam.holder.shake, filter: document.querySelector<HTMLElement>('#picture')!.style.filter, hud: s.screens.hud.captions, glyphs: s.screens.input.settings.glyphs, invert: s.screens.input.settings.invertY }; });
    await h.click('[data-id=settings]'); await h.see('.p-picture');
    for (let i = 0; i < 4; i++) await h.key('ArrowLeft'); await h.key('ArrowDown'); await h.key('ArrowRight'); await h.key('ArrowRight'); await h.key('ArrowDown'); await h.key('Enter');
    let s = await S(); assert.equal(s.shake, 0.6); assert.equal(s.holder, 0.6, 'the hand that holds the camera did not notice'); assert.equal(s.brightness, 1.2); assert.match(s.filter, /gc-bright/); assert.equal(s.subtitles, false); assert.equal(s.hud, false);
    await h.key('KeyE'); const t = await h.see('.p-sound .menu-track'); await h.p.mouseMove(t.x, t.y); await h.p.mouseDown(); await h.p.mouseMove(t.l + t.w * 0.3, t.y); await h.p.mouseUp(); await wait(80 * slow);
    s = await S(); assert.equal(s.volume, 0.3, 'dragging the slider with the mouse');
    await h.click('[data-page=controls]'); await h.key('ArrowRight'); await h.click('[data-id=invertY]'); s = await S(); assert.equal(s.glyphs, 'xbox'); assert.equal(s.invert, true);
    await h.click('[data-id=buttons]'); await h.see('.controls'); await h.key('Escape'); await h.see('.p-controls'); await h.key('Escape'); assert.equal(await h.focus(), 'settings');
    await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title', 60000);
    s = await S(); assert.deepEqual([s.shake, s.holder, s.brightness, s.subtitles, s.volume, s.glyphs, s.invert], [0.6, 0.6, 1.2, false, 0.3, 'xbox', true]);
    await h.eval(() => localStorage.clear()); await h.close();
  });

  test('the mouse moves the focus by hovering', async () => {
    const h = await open(); const at = await h.see('[data-id=credits]'); await h.p.mouseMove(at.x - 40, at.y); await h.p.mouseMove(at.x, at.y); await wait(80 * slow); assert.equal(await h.focus(), 'credits'); await h.p.mouseDown(); await h.p.mouseUp(); await h.see('.credits .roll'); await h.click('.credits [data-do=back]'); assert.equal(await h.focus(), 'credits'); await h.close();
  });

  test('restart and quit ask once more', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause');
    await h.click('[data-id=quit]'); assert.match(await h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), /Press again/); await h.key('ArrowUp'); await wait(80 * slow); assert.equal(await h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), 'Quit');
    const n = await h.eval(() => (globalThis as any).__gecamSession.count); await h.click('[data-id=restart]'); await h.click('[data-id=restart]'); await wait(200); await h.until('play'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.count), n + 1);
    await h.key('Escape'); await h.until('pause'); await h.click('[data-id=quit]'); await h.click('[data-id=quit]'); await wait(200); await h.until('title'); await h.close();
  });

  test('questions: every device answers, time runs out, the game can still be paused', async () => {
    const h = await open(), ask = (seconds?: number) => h.eval((s: number | null) => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }, s ? { seconds: s } : {}); }, seconds ?? null), answer = () => h.eval(() => (globalThis as any).__q.value);
    await h.key('Enter'); await h.until('play'); await h.p.gamepad.connect(); await wait(150 * slow);
    await ask(); await h.see('.ask'); await h.key('ArrowRight'); await h.key('Enter'); assert.equal(await answer(), 'no');
    await ask(); await h.see('.ask'); await h.pad(0); assert.equal(await answer(), 'yes');
    await ask(); await h.click('.ask [data-id=no]'); assert.equal(await answer(), 'no');
    await ask(); await h.see('.ask'); await h.pad(9); await h.until('pause'); assert.equal(await answer(), null); await h.pad(0); await h.until('play'); await h.see('.ask'); await h.pad(0); assert.equal(await answer(), 'yes');
    await ask(0.5); await wait(1500 * slow); assert.equal(await h.eval(() => (globalThis as any).__q.done), true); assert.equal(await answer(), null); assert.equal(await h.eval(() => document.querySelectorAll('.ask').length), 0);
    await h.close();
  });

  test('results show what the game said, and lead on', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: false, title: 'Lost <again>', lines: ['one', 'two', 'three', 'four', 'five'] })); await h.until('over');
    await h.see('.results.lost'); assert.equal(await h.eval(() => document.querySelector('.results h1')!.textContent), 'Lost <again>'); assert.equal(await h.eval(() => document.querySelectorAll('.results li').length), 4); assert.equal(await h.eval(() => document.querySelectorAll('[data-id=clip]').length), 0);
    await h.key('Enter'); await h.until('play');
    await h.eval(() => { const s = (globalThis as any).__gecamSession; s.clip = { save: () => new Promise((r) => setTimeout(r, 200)) }; s.run.end({ won: true }); }); await h.until('over'); await h.click('[data-id=clip]'); await wait(500 * slow); assert.equal(await h.eval(() => document.querySelector('[data-id=clip] .menu-label')!.textContent), 'Clip saved');
    await h.click('[data-id=title]'); await wait(200); await h.until('title'); await h.close();
  });

  for (const shape of ['flat', 'tall'] as const) test(`a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: the whole way with fingers`, async () => {
    const h = await open(shape); await h.tap('[data-id=how]'); await h.see('.sheet .words'); await h.tap('[data-do=back]'); await h.tap('[data-id=settings]'); await h.tap('[data-page=controls]'); await h.tap('.p-controls [data-id=invertY]'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.screens.input.settings.invertY), true); await h.tap('.p-controls [data-do=back]');
    await h.tap('[data-id=play]'); await h.until('play'); assert.equal(await h.eval(() => !!document.pointerLockElement), false, 'the mouse was captured on a touch screen');
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) { await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await wait(16); } await wait(150 * slow); assert.ok((await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y)) > 0.5, 'the stick does not walk'); await h.p.touch([]);
    // The finger that uses the thing must not answer the question that comes up under it.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.player.warp([-0.6, -1.2], -30); }); await h.tap('.touch-offer'); await h.see('.ask'); await wait(300 * slow); assert.equal(await h.eval(() => document.querySelectorAll('.ask').length), 1); await h.tap('.ask [data-id=leave]');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.tell('Swipe me away', { seconds: 30 })); const n = await h.see('.notice'); await h.p.touch([{ id: 2, x: n.x, y: n.y }]); for (let i = 1; i < 9; i++) { await h.p.touch([{ id: 2, x: n.x + i * 16, y: n.y }]); await wait(12); } await h.p.touch([]); await wait(500 * slow); assert.equal(await h.eval(() => [...document.querySelectorAll('.notice')].filter((e) => /Swipe me/.test(e.textContent!)).length), 0);
    await h.tap('[data-touch=pause]'); await h.until('pause'); await wait(300 * slow); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.phase), 'pause', 'the finger that paused also resumed'); await h.tap('[data-id=resume]'); await h.until('play'); await h.close();
  });

  test('nothing hangs over the edge on any screen shape', async () => {
    for (const shape of ['tv', 'flat', 'tall'] as const) {
      const h = await open(shape, { title: 'THE LONGEST NIGHT OF THE LAST SUMMER', subtitle: 'Found in a car near Garrett County' });
      const outside = () => h.eval(() => [...document.querySelectorAll('.screens .menu:not(.behind) .menu-item, .screens .menu:not(.behind) h2, .screens .art h1 .row, .tabs button, .menu-help button')].filter((e) => { if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.closest('.behind, .covered')) return false; const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map((e) => (e.textContent ?? '').trim()));
      assert.deepEqual(await outside(), [], `title, ${shape}`);
      for (const page of ['picture', 'sound', 'controls']) { await h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.settings(at); }, page); await h.see(`.p-${page}`); assert.deepEqual(await outside(), [], `${page}, ${shape}`); }
      await h.close();
    }
  });

  test('mistakes in calls say what to write', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play');
    const say = (code: string) => h.eval((c: string) => { try { new Function('ui', c)((globalThis as any).__gecamSession.run.ui); return 'no error'; } catch (e: any) { return e.message; } }, code);
    for (const [code, want] of [["ui.goal('')", /say what to do in a few words/], ["ui.tell('Press {intract}')", /Write 'interact'/], ["ui.caption('A', 'B', { style: 'new' })", /did you mean style: "news"/], ["ui.caption('A', { seconds: 2 })", /write the second line as text/], ["ui.gauge('a', 5)", /give a function/], ["for (const i of 'abcde') ui.gauge(i, () => 1)", /take one away first/], ["ui.ask('Well?', {})", /give one to six/], ["ui.subtitle('A', { by: 'B' })", /unknown option "by"/], ["ui.draw(1)", /pass a function/], ["ui.race({})", /give a function/]] as [string, RegExp][]) assert.match(await say(code), want, code);
    await h.close();
  });

  test('the picture is only written to when something changed', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => { const u = (globalThis as any).__gecamSession.run.ui; u.gauge('battery', null); }); await wait(9000);
    const sent = () => h.eval(() => [(globalThis as any).__gecamSession.run.ui.sheet.sent, (globalThis as any).__gecamSession.engine.view.index]), [a, i] = await sent(); await wait(1500 * slow); const [b, j] = await sent(); assert.ok(j > i, 'no pictures were taken'); assert.equal(b, a, 'the sheet was sent again without a change'); await h.close();
  });
});
