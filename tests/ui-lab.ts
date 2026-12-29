// The pages of a game in a real browser, with the player's hands on them: keys, mouse, pad and fingers. For tests of everything that lies around and over a game.
// Nothing here may depend on how fast the machine is: a press is one press, and what should happen is waited for. Nobody looks at the 3D picture, so none is taken:
// game, input, pages and everything that is written run at full speed, with or without a graphics card. `?pictures=yes` is for the few tests that want them.
//   GC_GPU=swiftshader   without a graphics card
//   GC_PICTURES=yes      every test with real pictures
//   GC_SLOW=500          holds every round up by half a second: a machine that is far too slow, to find out on a fast one what still hangs on speed.
//   GC_THROTTLE=20       a processor twenty times slower in everything the page does: to find out what hangs on the order in which things are told.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { bundle } from '../tools/lib/bundle.mjs';
import { launch } from '../tools/lib/chrome.mjs';
import { fileOf, LIBRARY, loadIndex, mentioned, withNeeds } from '../tools/lib/library.mjs';
import { tagOf, wordsOf } from '../tools/lib/lines.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';
import { serve } from '../tools/lib/serve.mjs';

const soft = process.env.GC_GPU === 'swiftshader', lag = +(process.env.GC_SLOW ?? 0), throttle = +(process.env.GC_THROTTLE ?? 0), blind = !process.env.GC_PICTURES;
/** Milliseconds after which something is taken to be broken. Only a failing test ever waits that long. */
const PATIENCE = lag || throttle ? 240000 : soft ? 90000 : 40000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Every page begins as on a first visit, whatever a failed test has left behind; loading it again is the second visit. */
const CLEAN = `if(!sessionStorage.visited){sessionStorage.visited='yes';localStorage.clear()}`;
const BRAKE = `{const hold=()=>{const t=performance.now();while(performance.now()-t<${lag});requestAnimationFrame(hold)};requestAnimationFrame(hold)}`;
/**
 * Without pictures: the camera decides on lens and light and counts as always, but nothing is drawn, no shader is compiled (that alone keeps a machine
 * without a card busy for half a minute for every page), no clip is encoded, and what is written stays off the card: nobody waits for it here, and a test
 * that lays out hundreds of screens in one go would pile up gigabytes. `?pictures=yes` brings all of it back.
 */
const BLIND = `if(!/pictures=yes/.test(location.search)){let s;GPUDevice.prototype.createComputePipelineAsync=()=>new Promise(()=>{});GPUQueue.prototype.copyExternalImageToTexture=()=>{};Object.defineProperty(globalThis,'__gecamSession',{configurable:true,get:()=>s,set(v){s=v;v.wantsClip=false;const e=v.engine,w=e.view;w.record=(_,at,turn,dt,t,rand)=>{w.settings=w.electronics.update(dt,undefined,0,rand);w.aim(at,turn,w.settings.fov);w.index++;return{settled:Promise.resolve()}};e.show=()=>{};e.warmUp=async()=>{for(let i=0;i<3;i++)await e.draw()}}})}`;

export const SHAPES = { tv: { width: 1280, height: 720 }, flat: { width: 844, height: 390, mobile: true, touch: true }, tall: { width: 390, height: 844, mobile: true, touch: true }, old: { width: 1024, height: 768 }, small: { width: 800, height: 600 }, wide: { width: 2560, height: 1080 }, half: { width: 800, height: 900 }, strip: { width: 1024, height: 384 }, se: { width: 667, height: 375, mobile: true, touch: true }, mini: { width: 360, height: 640, mobile: true, touch: true }, tablet: { width: 1024, height: 768, mobile: true, touch: true }, /** A laptop whose screen can be touched: begin with a key, or it takes itself for a phone. */ laptop: { width: 1280, height: 720, touch: true } };
/** One browser, and one place in the queue, for all pages of a test file, however many games it shows: whoever has a place must not wait for another, or all would wait for each other. */
let shared: Promise<{ browser: any; free: () => void }> | null = null, users = 0;
const enter = async (): Promise<any> => { users++; shared ??= (async () => { const free = await takeSlot(); try { return { browser: await launch({ gpu: soft ? 'swiftshader' : undefined, timeout: 240000 }), free }; } catch (e) { free(); throw e; } })(); return (await shared).browser; };
const leave = async (): Promise<void> => { if (--users) return; const was = await shared?.catch(() => null); shared = null; await was?.browser.close(); was?.free(); };
type Lines = { lines: Record<string, any>; notes: Record<string, string>; max: Record<string, number>; names: string[] };
/**
 * The pages of a game as a finished one, with a stand-in for the pack. Call it once at the top of a test file; it hands out pages with the player's hands on them.
 * `words`: more for the list of its lines; what it returns stands behind that list in the head. `prelude` runs in every page before anything of the game: stand-ins for what surrounds it.
 */
export function pagesOf(dir: string, first: Record<string, string> = {}, words?: (list: Lines, query: URLSearchParams) => string, prelude = '') {
  let browser: any, server: any;
  before(async () => {
    browser = await enter();
    const all = loadIndex(dir), items = Object.fromEntries([...withNeeds(mentioned(dir, all), all)].map((i: any) => [i, (all as any)[i]])), { code } = await bundle(dir), { block } = (await wordsOf(dir)) as { block: Lines };
    // The page of a finished game, with a stand-in for the pack that asks this server.
    const page = (query: URLSearchParams): string => { const more = words?.(block, query) ?? '', list = tagOf(block); return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>${list}${more}</head><body><script>${CLEAN}${blind ? BLIND : ''}${lag ? BRAKE : ''}${prelude}\nglobalThis.gcPack={names:[],bytes:async(n)=>new Uint8Array(await(await fetch('/pack/'+n)).arrayBuffer()),ready(){}}</script><script type="module" src="/game.js"></script></body></html>`; };
    server = await serve(LIBRARY, { handler: async (_q: any, r: any, url: URL) => {
      const p = decodeURIComponent(url.pathname), send = (type: string, body: any) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body); return true; };
      if (p === '/') return send('text/html; charset=utf-8', page(url.searchParams)); if (p === '/game.js') return send('text/javascript; charset=utf-8', code); if (p === '/pack/library.json') return send('application/json', JSON.stringify(items));
      if (!p.startsWith('/pack/lib/')) return false;
      for (let tries = 0; tries < 40; tries++) try { return send('application/octet-stream', fs.readFileSync(fileOf(p.slice(10), dir))); } catch { await wait(250); } // the library may be written anew at this very moment
      return false;
    } } as any);
  });
  afterEach(async () => { for (const p of [...(browser?.pages ?? [])]) await p.close(); }); // also those of a failed test: each one holds a whole game
  after(async () => { await leave(); await server?.close(); });

  /** One page with the player's hands on it. A crowded graphics card is somebody else's doing and passes: that is waited for. */
  const open = async (shape: keyof typeof SHAPES = 'tv', query: Record<string, string> = {}): Promise<Awaited<ReturnType<typeof openNow>>> => {
    for (let tries = 0; ; tries++) try { return await openNow(shape, query); } catch (e: any) { if (tries >= 12 || !/OUT_OF_DEVICE_MEMORY|OutOfMemory|vkCreateDevice|requestDevice/.test(String(e.message))) throw e; await wait(15000); }
  };
  async function openNow(shape: keyof typeof SHAPES, query: Record<string, string>) {
    const p = await browser.newPage(SHAPES[shape]); if (throttle) await p.send('Emulation.setCPUThrottlingRate', { rate: throttle }); await p.goto(`${server.url}?${new URLSearchParams({ ...first, ...query })}`, { timeout: 120000 });
    const patience = !blind || query.pictures || first.pictures ? 3 * PATIENCE : PATIENCE; // real pictures take their time without a card
    /** While a new run is built the session still says what it was before. */
    const phase = () => p.eval(() => { const s = (globalThis as any).__gecamSession; return !s ? 'nothing yet' : s.screens?.busy ? 'building' : s.phase; });
    /** The game has taken notice: `n` rounds of its input have gone by, however long they take on this machine. */
    const beat = (n = 2) => p.eval(async (n: number, ms: number) => {
      const s = (globalThis as any).__gecamSession, i = s.screens.input, from = i.frame, t = performance.now();
      while (i.frame < from + n && !s.screens.busy) { if (performance.now() - t > ms) throw new Error(`the game stands still: ${i.frame - from} of ${n} rounds in ${ms / 1000} s`); await new Promise((r) => setTimeout(r, 4)); }
    }, n, patience);
    const said = (): string[] => p.errors.map((e: any) => e.text.split('\n')[0]);
    /** On a slow machine a page can be so far behind that the press that starts the game is lost. A player presses once more. */
    const begins = async (sel: string, press: (x: number, y: number) => Promise<unknown>): Promise<void> => {
      if (!(soft || lag || throttle) || sel !== '[data-id=play]') return; const begun = (): Promise<boolean> => p.eval(() => { const s = (globalThis as any).__gecamSession; return s.phase !== 'title' || s.screens.busy || s.building || !document.querySelector('[data-id=play]'); });
      for (let i = 0; i < 3; i++) { for (let k = 0; k < 40; k++) { if (await begun()) return; await wait(150); } const c = await h.see(sel); await press(c.x, c.y); }
    };
    const h = {
      beat, phase,
      p, eval: p.eval.bind(p) as (fn: any, ...a: any[]) => Promise<any>,
      /** Waits until this is true. */
      async soon(what: string, ok: () => Promise<unknown>, more?: () => Promise<string>) { for (const t = Date.now(); Date.now() - t < patience && !p.errors.length; await wait(20)) if (await ok()) return; assert.fail([what, await more?.().catch(() => ''), ...said().slice(0, 2)].filter(Boolean).join('. ')); },
      /** Waits until this is what it should be, or says what it is instead. */
      async becomes(fn: () => Promise<unknown>, want: unknown, what?: string) { let now: unknown; for (const t = Date.now(); Date.now() - t < patience && !p.errors.length; await wait(20)) if (isDeepStrictEqual((now = await fn()), want)) return; assert.deepEqual(said(), []); assert.deepEqual(now, want, what); },
      async until(want: string) { await h.soon(`the game never got to "${want}"`, async () => (await phase()) === want, async () => `it is at "${await phase()}"`); if (want === 'over') await h.soon('the results never listen', () => p.eval(() => !((globalThis as any).__gecamSession.screens.stack.at(-1)?.deaf > 0))); }, // they answer nothing in the first moment
      /** A fault the test itself has provoked: waits until the page has reported it, which a slow one does late, and takes it off the list. Any other fault stays one. */
      async fault(what: RegExp) { for (const t = Date.now(); Date.now() - t < patience && !p.errors.length; await wait(20)); assert.ok(p.errors.length, `the page has not reported ${what}`); assert.deepEqual(said().filter((e) => !what.test(e)), []); p.errors.length = 0; },
      /** Where it is as soon as it stands still: what has just come up is laid out in the next round only, and a finger would come down beside it. */
      async see(sel: string) {
        const at = (): Promise<{ x: number; y: number; l: number; w: number } | null> => p.eval((s: string) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, w: r.width }; }, sel);
        let a: any, b: any; await h.soon(`nothing on the screen matches ${sel}`, async () => { if (!(a = await at())) return false; await beat(1); return !!(b = await at()) && Math.hypot(a.x - b.x, a.y - b.y) < 3; }, async () => (a ? 'It is there, but never stands still' : '')); return b as { x: number; y: number; l: number; w: number };
      },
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
      async click(sel: string) { const b = await h.see(sel); await p.click(b.x, b.y); await beat(); await begins(sel, (x, y) => p.click(x, y)); },
      /** A finger, down and up again at once: on a slow phone that is over before the game's next round, and has to count all the same. */
      async tap(sel: string) { const b = await h.see(sel); await h.tapAt(b.x, b.y); await begins(sel, h.tapAt); },
      async tapAt(x: number, y: number) { await Promise.all([p.touch([{ id: 1, x, y }]), p.touch([])]); await beat(); },
      /** A finger that draws across the glass. */
      async swipe(x: number, y: number, by: number, steps = 8) { await p.touch([{ id: 2, x, y }]); for (let i = 1; i <= steps; i++) await p.touch([{ id: 2, x: x + (by * i) / steps, y }]); await p.touch([]); await beat(); },
      /** Plays on to this second of the run without taking pictures; and then until the page has taken one, for what is written there is laid out for a picture. */
      ahead: (to: number) => p.eval(async (to: number, ms: number) => { const s = (globalThis as any).__gecamSession; for (let n = 1; s.engine.time < to; n++) { s.step(); if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } const { view } = s.engine, at = view.index, t = performance.now(); while (view.index === at && s.phase === 'play' && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 4)); }, to, patience),
      /** Ends the run and plays its last two seconds on to the results, without pictures. */
      async end(o: object) { await p.eval(async (o: object) => { const s = (globalThis as any).__gecamSession; s.run.end(o); for (let n = 1; s.phase === 'play'; n++) { s.step(); if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } }, o); await h.until('over'); },
      /** The title's card goes, or comes back, now instead of in some seconds. */
      async turn(away: boolean) { await h.eval((away: boolean) => { const { turns, clip } = (globalThis as any).__gecamSession.screens; if (turns.away === away) return; if (away) turns.t = 1e3; else clip.from = -1e6; }, away); await h.soon(`the card did not ${away ? 'go' : 'come back'}`, () => h.eval((away: boolean) => (globalThis as any).__gecamSession.screens.turns.away === away, away)); },
      /** The scene that is on now does not end. */
      async stay() { await h.eval(() => { (globalThis as any).__gecamSession.screens.clip.from = 1e6; }); },
      async toTitle() { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(true)); await h.until('title'); await h.see('[data-id=play]'); },
      async close() { assert.deepEqual(said(), []); await p.close(); },
    };
    try { await h.until('title'); await h.see('[data-id=play]'); } catch (e) { await p.close(); throw e; }
    return h;
  }
  return open;
}
