// How fast a finished game is, as its player meets it: how long he waits, how many pictures he sees, how low that falls, and what a picture costs. `./gecam speed <game>`.
import { execFile } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { promisify } from 'node:util';
import { launch } from './chrome.mjs'; import { ROOT } from './library.mjs'; import { running, takeSlot } from './queue.mjs'; import { serve } from './serve.mjs';
const PROBE = fs.readFileSync(path.join(import.meta.dirname, 'speed-probe.js'), 'utf8'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
/** The value so far up in a sorted list, 0..1. */
export const share = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.round((s.length - 1) * p))] : NaN; };
/** Pictures a second in the slowest hundredth of all pictures, or the slowest thousandth: what players call the 1 % low and the 0.1 % low. `ms`: how long each stood there. */
export const low = (ms, part) => { const s = [...ms].sort((a, b) => b - a); return s.length ? 1000 / mean(s.slice(0, Math.max(1, Math.round(s.length * part)))) : NaN; };
/** From when the page asked for each picture, and whether there was a new one, to how long each of them stood there: a refresh without a new one counts for the last. */
export function stands(rows) { const out = []; let since = 0; for (const [ms, fresh] of rows) { since += ms; if (fresh) { out.push(since); since = 0; } } return out.slice(1); }
/** What each picture cost the page, from the same rows: what it did in a refresh that brought no new one was for the next, as with a film camera, which takes 24 in a second of 60. */
export function works(rows) { const out = []; let ms = 0; for (const [, fresh, busy] of rows) { ms += busy; if (fresh) { out.push(ms); ms = 0; } } return out; }

/** The page in a browser of its own, which knows nothing of the engine's tools. `home`: where it keeps what it remembers from one visit to the next; and that goes by the address as well, so `url` is the same each time. `fresh`: what the game has kept is
 * forgotten before, tries, marks and settings, as if nobody had been here: else each measurement would play another game than the one before. */
async function visit(url, home, fn, { throttle = 1, soft = false, fresh = false } = {}) {
  const shaders = path.join(home, 'shaders'); fs.mkdirSync(shaders, { recursive: true });
  const b = await launch({ gpu: soft ? 'swiftshader' : undefined, timeout: 240000, profile: path.join(home, 'profile'), args: ['--disable-dawn-features=timestamp_quantization'], env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: shaders, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
  try {
    const p = await b.newPage({ hook: false, width: 1920, height: 1080 }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE }); if (throttle > 1) await p.send('Emulation.setCPUThrottlingRate', { rate: throttle }); if (fresh) await p.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'local_storage' }); void p.goto(url, { timeout: 240000 }).catch(() => {});
    for (const t = Date.now(); !(await p.eval(() => globalThis.__speed?.at.title ?? null).catch(() => null)); await wait(20)) { if (p.errors.length) throw new Error(p.errors[0].text); if (Date.now() - t > 240000) throw new Error('its title did not come within four minutes'); } return await fn(p);
  } finally { await b.close(); }
}
/** Seconds until the title is there, and from the button until the game is. */
const starts = (url, home, o) => visit(url, home, async (p) => {
  const title = await p.eval(() => __speed.at.title); await wait(1500);
  const play = await p.evalWith({ timeout: 60000 }, () => new Promise((done) => { const s = __gecamSession, t = performance.now(), key = (type) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { code: 'Enter', key: 'Enter', bubbles: true })), look = () => (s.phase === 'play' && s.engine.view.index > 3 ? done(performance.now() - t) : requestAnimationFrame(look)); key('keydown'); setTimeout(() => key('keyup'), 60); setTimeout(() => done(NaN), 40000); look(); }));
  return { title: title / 1000, play: play / 1000 };
}, o);
/** The game in real time: the page asks for pictures as the screen does, and the autopilot plays the world a player gets first. `light`: with less light, as on a phone. */
const plays = (url, home, seconds, { light = false, ...o }) => visit(url, home, async (p) => {
  await p.evalWith({ timeout: 120000 }, async (light) => {
    const s = __gecamSession, e = s.engine; if (light) s.settings.set('detail', 'light'); s.replays = false; s.scene = null; await s.begin(false, typeof s.spec.seed === 'number' ? s.spec.seed : 1); s.selfPlay(); if (!s.looping) s.loop();
    const rows = (globalThis.__rows = []), turn = s.turn.bind(s); let last = performance.now(); s.turn = (now, seen) => { const t = performance.now(), i = e.view.index, spot = __speed.spot; turn(now, seen); rows.push([t - last, e.view.index - i, performance.now() - t, s.run.time, __speed.spot - spot]); last = t; };
  }, light);
  for (const t = Date.now(); Date.now() - t < seconds * 1000 && !(await p.eval(() => !!__gecamSession.run.over)); ) await wait(500);
  const { rows, rate } = await p.eval(() => ({ rows: __rows.slice(30), rate: __gecamSession.engine.view.model.rate })), ms = stands(rows), work = works(rows), slow = rows.filter((x) => x[2] > 25).sort((a, b) => b[2] - a[2]).slice(0, 5).map((x) => ({ at: +x[3].toFixed(2), ms: +x[2].toFixed(0), ...(x[4] ? { spot: x[4] } : {}) }));
  return { rate, fps: 1000 / mean(ms), low1: low(ms, 0.01), low01: low(ms, 0.001), longest: Math.max(...ms), page: mean(work), page99: share(work, 0.99), slow };
}, { ...o, fresh: true });
/** The same run picture by picture, one after the other: what each costs the page and the card, and so how many there could be if no screen held them back. */
const costs = (url, home, seconds, o) => visit(url, home, async (p) => {
  const { rows, passes } = await p.evalWith({ timeout: 1800000 }, async (seconds) => {
    const s = __gecamSession, e = s.engine, rows = [], passes = {}; s.stop(); s.replays = false; s.asPlayer = true; s.scene = null; await s.begin(true, typeof s.spec.seed === 'number' ? s.spec.seed : 1); s.stop();
    for (let step = 0, n = 0; !s.run.over && s.run.time < seconds; ) { const a = performance.now(); s.step(); const b = performance.now(); step += b - a; if (!e.due) continue; __speed.open(); const t = performance.now(), done = e.draw(), page = step + performance.now() - t, g = __speed.shut(); await done; const card = await g; await e.device.queue.onSubmittedWorkDone(); step = 0; if (++n > 60) { rows.push([page, card?.busy ?? NaN]); for (const [l, ms] of card?.passes ?? []) passes[l] = (passes[l] ?? 0) + ms; } }
    return { rows, passes };
  }, seconds), card = rows.map((x) => x[1]).filter(Number.isFinite), both = rows.map(([a, b]) => Math.max(a, b || 0));
  return { card: card.length ? mean(card) : null, card99: card.length ? share(card, 0.99) : null, could: 1000 / share(both, 0.5), best: 1000 / Math.min(...both), passes: Object.fromEntries(Object.entries(passes).map(([l, ms]) => [l, +(ms / rows.length).toFixed(3)]).sort((a, b) => b[1] - a[1])) };
}, { ...o, fresh: true });

/** All of it. Gives numbers: load { title, again, play } in seconds, live and weak as `plays`, costs as `costs`. */
export async function speedOf(html, { seconds = 60, runs = 3, soft = false, say = () => {} } = {}) {
  const middle = (l) => share(l.filter(Number.isFinite), 0.5), homes = [], home = () => { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-speed-')); homes.push(h); return h; }, o = { soft };
  const s = await serve(ROOT, { isolated: true, handler: async (_q, r, u) => { if (u.pathname !== '/game.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' }).end(html); return true; } }), url = `${s.url}game.html`; // alone in its process it may know the time to 5 microseconds
  try {
    const first = [], again = []; for (let i = 0; i < runs; i++) { const h = home(); first.push(await starts(url, h, o)); again.push(await starts(url, h, o)); } const load = { title: middle(first.map((x) => x.title)), again: middle(again.map((x) => x.title)), play: middle(again.map((x) => x.play)) }; say(`load   the title is there after ${load.title.toFixed(1)} s, on the next visit after ${load.again.toFixed(1)} s; the game ${load.play.toFixed(1)} s after the button`);
    const h = homes[0], told = (x) => `${x.fps.toFixed(1)} pictures a second of ${x.rate}, 1 % low ${x.low1.toFixed(0)}, 0.1 % low ${x.low01.toFixed(0)}, the longest stood ${x.longest.toFixed(0)} ms; the page works ${x.page.toFixed(1)} ms on one (99 %: ${x.page99.toFixed(0)})`;
    const live = await plays(url, h, seconds, o); say(`play   ${told(live)}`); for (const x of live.slow) say(`       ${x.ms} ms of work in one picture, ${x.at} s into the run${x.spot ? `: ${x.spot} shaders were built on the spot` : ''}`);
    const weak = await plays(url, h, Math.round(seconds * 0.6), { ...o, light: true, throttle: 4 }); say(`weak   ${told(weak)}   (light mode, a processor four times as slow)`);
    const each = await costs(url, h, Math.round(seconds * 0.5), o); say(`card   ${each.card === null ? 'it tells no times' : `${each.card.toFixed(1)} ms a picture (99 %: ${each.card99.toFixed(1)}): ${Object.entries(each.passes).slice(0, 7).map(([l, ms]) => `${l} ${ms.toFixed(1)}`).join(', ')}`}; without a screen's limit ${each.could.toFixed(0)} pictures a second, at best ${each.best.toFixed(0)}`);
    return { load, live, weak, costs: each };
  } finally { await s.close(); for (const h of homes) fs.rmSync(h, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
/**
 * Now and earlier, side by side. The same page measured twice differs as well: by so many per cent (the last number of each row) nothing is said about it. How low it falls hangs on a few pictures out of thousands and differs most;
 * and nothing at all is said about that if the screen slept in one of the two (`asleep`).
 */
export function compared(now, then) {
  const asleep = !!(now.asleep || then.asleep), row = (what, f, unit, more, usual, few = false) => { const a = f(then), b = f(now); if (!Number.isFinite(a) || !Number.isFinite(b)) return null; const k = (b / a - 1) * 100, good = few && asleep ? '  (the screen slept)' : Math.abs(k) < usual ? '' : k > 0 === more ? '  better' : '  WORSE'; return `  ${what.padEnd(34)} ${a.toFixed(1).padStart(7)} ${b.toFixed(1).padStart(7)} ${unit}  ${k > 0 ? '+' : ''}${k.toFixed(0)} %${good}`; };
  return [row('first visit until the title', (x) => x.load.title, 's  ', false, 5), row('next visit', (x) => x.load.again, 's  ', false, 5), row('from the button to the game', (x) => x.load.play, 's  ', false, 8), row('pictures a second', (x) => x.live.fps, '   ', true, 2), row('1 % low', (x) => x.live.low1, '   ', true, 15, true), row('0.1 % low', (x) => x.live.low01, '   ', true, 30, true), row('longest picture', (x) => x.live.longest, 'ms ', false, 30, true), row('page, a picture', (x) => x.live.page, 'ms ', false, 6), row('card, a picture', (x) => x.costs.card, 'ms ', false, 3), row('without the limit', (x) => x.costs.could, '   ', true, 5), row('weak machine, pictures a second', (x) => x.weak.fps, '   ', true, 5), row('weak machine, 1 % low', (x) => x.weak.low1, '   ', true, 15, true)].filter(Boolean);
}
/** The command. Measures the finished page; `--than`: compares with what an earlier one has written. */
export async function speed(c) {
  const dir = c.gameDir(), file = path.join(dir, 'game.html'), { sources } = await import('./library.mjs'), made = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0, then = typeof c.flags.than === 'string' ? JSON.parse(fs.readFileSync(c.flags.than, 'utf8')) : null;
  if (!made) c.oops(`${c.rel(file)} is not there`, `build it first: ./gecam build ${c.rel(dir)}`); if (sources(dir).some((f) => fs.statSync(f).mtimeMs > made)) console.log(`(${c.rel(file)} is older than the game's source: this measures the older one)`);
  const free = await takeSlot(); try {
    if (running() > 1) console.log('(another game runs on this machine: these numbers are too low)'); const { stdout } = await promisify(execFile)('nvidia-smi', ['--query-gpu=name,display_active', '--format=csv,noheader']).catch(() => ({ stdout: '' })); const asleep = /Disabled/.test(stdout); if (asleep) console.log("(the screen sleeps: then NVIDIA's driver holds the card up for a tenth of a second every eleven, and the lows say more about that than about the game)");
    const now = await speedOf(fs.readFileSync(file), { seconds: c.num('seconds', 60), soft: !!c.flags.soft, say: (t) => console.log(t) }); if (asleep) now.asleep = true; const out = path.resolve(c.flags.out ?? path.join(c.outDir(dir), 'speed.json')); fs.writeFileSync(out, JSON.stringify(now, null, 1)); if (then) console.log(`\n  ${''.padEnd(34)}  before     now\n${compared(now, then).join('\n')}`); console.log(`\n${c.rel(out)}   (to compare with later: ./gecam speed ${c.rel(dir)} --than ${c.rel(out)} --out another.json)`);
  } finally { free(); }
}
