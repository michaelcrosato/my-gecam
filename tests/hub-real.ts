// Rounds of 52in1 with the engine's own session, players, ghosts and challenges: several copies of a real game, the hub's own client, bridge and round (tools/hub/, unchanged)
// between them, all on one clock that nobody has to wait for. No picture is taken. tests/hub-lab.ts plays them with a stand-in for the game, on the harness's poor network.
import { type Bench, sessionOf } from './seats-lab.ts'; // first of all, as there
import fs from 'node:fs';
import vm from 'node:vm';
import type { Session } from '../engine/src/core/session.ts';
import { playRound } from '../engine/src/hub/play.ts';
import type { HubClient, RoundInfo } from '../engine/src/hub/round.ts';
import { makeClock, rngOf, useClock } from './hub-lab.ts';

const tool = (f: string): URL => new URL(`../tools/hub/${f}`, import.meta.url);
const { createBridge, createLocalNetwork } = await import(tool('bridge.js').href), { createRound, createMoments, resultProblems } = await import(tool('round.js').href);
const CLIENT = new vm.Script(fs.readFileSync(tool('session.js'), 'utf8'), { filename: 'session.js' });

// Canvases that draw nothing, for the names above the others' heads.
const pen: any = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 60, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : () => ({ addColorStop() {} })), set: () => true });
(globalThis as any).Path2D ??= class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} addPath() {} quadraticCurveTo() {} bezierCurveTo() {} roundRect() {} };
(globalThis as any).OffscreenCanvas ??= class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return pen; } };
(globalThis as any).document ??= { hidden: false, pointerLockElement: null, exitPointerLock() {} };

/** One player's page. */
export interface Page {
  readonly id: number; s: Session & { round: any; run: any }; bench: Bench; client: HubClient & { connect(o: object): Promise<RoundInfo | null> }; bridge: any;
  /** Everything it has said to the hub, and when. */ posts: any[];
  /** What the client warned of, and errors its handlers let through: in a browser they reach the page, and while it loads they are its end. */ lines: string[]; thrown: string[];
  /** Mistakes of the game itself. */ errors: string[];
  /** Seconds of play at which the light was made lighter. */ lighter: number[];
  /** Why it never got into the round. */ error: string | null; alive: boolean; frames: ((t: number) => void)[]; /** Milliseconds its graphics card takes for a picture. */ card: number;
  /** The clock of all of them, for whoever has to hold this page up: `freeze(ms)`. */ clock: ReturnType<typeof makeClock>; /** Reads the messages that have come in while it stood still. */ read(): void;
}
export interface Plan {
  mode: 'parallel' | 'ghost' | 'moments'; n?: number; spec: any | ((slot: number) => any); hz?: number; seed?: number; /** Milliseconds. */ limit?: number;
  /** Ids of the challenges, one round each. */ challenges?: string[]; /** Seconds of play after which time is called, as the harness does. */ call?: number;
  /** This page is not looked at from this second of play on; below 0: from before the start. */ hides?: { slot: number; from: number };
  /** This page stands still altogether between these seconds of play, as a phone's does with something else in front: no picture, no timer, no message. */ stands?: { slot: number; from: number; to: number };
  /** Seconds every page needs until its world stands. */ loads?: number;
  /** Called fifty times a second, with the seconds the first page has played; `again`: the page of this player is loaded again. */ during?(pages: Page[], now: number, again: (slot: number) => Page): void;
  /** Before a page takes part. */ prepare?(p: Page): void; /** Seconds, the loading included. */ most?: number;
}
export interface Played { record: any; pages: Page[]; /** The first result of every page. */ results: any[]; /** What the hub finds wrong with them. */ problems: string[]; issues: string[] }

/** One round from hello to the end. */
export async function ride(o: Plan): Promise<Played> {
  const { mode, n = 1, hz = 60, seed = 7 } = o, C = makeClock(), undo = useClock(C), g = globalThis as any, reports = g.reportError, rnd = rngOf(seed * 7919 + n), specOf = (slot: number): any => (typeof o.spec === 'function' ? o.spec(slot) : o.spec), all = specOf(0).challenges ?? {};
  const net = createLocalNetwork({ latency: 60, jitter: 20, loss: 0, upload: 375000, random: rngOf(seed + 13), clock: C }), hub = net.endpoint('hub'), players = Array.from({ length: n }, (_, slot) => ({ key: `p${slot}`, slot, name: ['Red Fox', 'Blue Otter', 'Green Heron', 'Gold Lynx'][slot] })); let status: any = null, record: any = null;
  const common = { round: 1, players, hostKey: 'p0', seed, gate: true, clock: C, deliver: (key: string, m: any) => hub.send(key, { k: 'h', r: 1, m }), onStatus: (s: any) => { status = s; }, onEnd: (r: any) => { record = r; } };
  const coord = mode === 'moments' ? createMoments({ ...common, moments: o.challenges!.map((id) => ({ id, verb: all[id].verb, seconds: all[id].seconds ?? 150, goal: all[id].goal })) }) : createRound({ ...common, mode, limitMs: o.limit ?? 20000 }); hub.onMessage((from: string, env: any) => { if (env.k === 'c' && env.r === 1) coord.receive(from, env.m); });
  const pages: Page[] = [];
  const mount = (slot: number): Page => {
    const p = players[slot]!, end = net.endpoint(p.key), listeners: ((e: any) => void)[] = [], { s, bench } = sessionOf(specOf(slot)), c: Page = { id: slot, s: s as Page['s'], bench, client: null!, bridge: null, posts: [], lines: [], thrown: [], errors: [], lighter: [], error: null, alive: true, frames: [], card: 0, clock: C, read: () => { for (const q of mail.splice(0)) for (const f of [...listeners]) f({ source: parent, data: q, origin: 'null' }); } }, mail: any[] = [], warm = bench.warmUp; pages[slot] = c; let free = 0;
    bench.warmUp = async () => { if (o.loads) await new Promise<void>((ok) => { C.setTimeout(ok, o.loads! * 1000); }); await warm(); };
    bench.device.queue.onSubmittedWorkDone = () => { if (!c.card) return Promise.resolve(); free = Math.max(free, C.T) + c.card; return new Promise((ok) => { C.setTimeout(ok, free - C.T); }); }; // one after the other
    Object.assign(bench, { due: true, draw: () => { bench.picture(); return Promise.resolve(); }, lighten: (low = true) => { if (low && !bench.low) c.lighter.push(c.client.time() / 1000); bench.low = low; } });
    const bridge = (c.bridge = createBridge({ key: p.key, round: 1, coordinator: 'hub', step: mode === 'moments' ? 0 : null, net: end, clock: C, post: (m: any) => { const q = JSON.parse(JSON.stringify(m)); C.setTimeout(() => { mail.push(q); if (c.alive && !still(c)) c.read(); }, 0); }, onProgress: (id: number, q: any) => { if (id === bridge.me) coord.progress(id, q.score); } })); end.onMessage((from: string, env: any) => bridge.fromNet(from, env));
    const parent = { postMessage: (m: any) => { const q = JSON.parse(JSON.stringify(m)); c.posts.push({ now: c.client?.time() / 1000, ...q }); C.setTimeout(() => { if (c.alive) bridge.fromGame(q); }, 0); } }, say = (...a: unknown[]) => { c.lines.push(a.map(String).join(' ')); };
    const page: any = { console: { log: say, warn: say, error: say, info() {}, debug() {} }, parent, performance: C.performance, setTimeout: (f: () => void, ms: number) => C.setTimeout(() => { try { f(); } catch (e) { c.thrown.push(String((e as Error)?.message ?? e)); } }, ms), clearTimeout: C.clearTimeout, location: { search: `?aihub=1&aihub-seed=${seed}`, pathname: '/game.html', hash: '' }, addEventListener: (t: string, f: (e: any) => void) => { if (t === 'message') listeners.push(f); }, removeEventListener() {} };
    page.window = page; vm.createContext(page); CLIENT.runInContext(page); c.client = page.AIHub; o.prepare?.(c);
    const z = s as any, turn = z.turn.bind(z); z.turn = (...a: unknown[]) => { if (still(c)) return; g.reportError = (e: any) => c.errors.push(String(e?.message ?? e)); turn(...a); }; // whose mistake it is
    z.loop = () => { if (z.looping) return; z.looping = true; const tick = (now: number): void => { if (!z.looping) return; c.frames.push(tick); z.turn(now); }; c.frames.push(tick); }; // its own refreshes, not those of a browser
    // as boot.ts begins
    const asked = c.client.connect({ mode: ['parallel', 'ghost', 'moments'], seats: [1, 4] }); void (async () => { try { const info = await asked; if (info) await playRound(s, c.client, info, () => undefined); } catch (e) { c.error = String((e as Error)?.message ?? e); c.client.fail(c.error.split('\n')[0]!); } })(); return c;
  };
  for (const p of players) mount(p.slot);
  const again = (slot: number): Page => { const was = pages[slot]!; was.alive = false; was.s.stop(); was.s.round?.ticks(); return mount(slot); }, clockOf = (c: Page): number => { const t = c.client.time() / 1000; return Number.isFinite(t) ? t : -99; }, still = (c: Page): boolean => o.stands?.slot === c.id && clockOf(c) >= o.stands.from && clockOf(c) < o.stands.to;
  const refresh = (): void => { for (const c of pages) if (c.alive && !still(c)) { c.read(); if (!(o.hides?.slot === c.id && clockOf(c) >= o.hides.from)) for (const f of c.frames.splice(0)) f(C.T); } C.setTimeout(refresh, (1000 / hz) * (0.9 + 0.2 * rnd())); }; C.setTimeout(refresh, 5);
  let released = false, called = false;
  try {
    for (const most = (o.most ?? 60) * 1000; C.T < most && !record; await C.advance(20)) {
      const now = clockOf(pages[0]!); o.during?.(pages, now, again); if (!released && status?.players?.every((p: any) => p.ready || p.out)) { released = true; coord.release(); }
      if (o.call !== undefined && !called && now >= o.call) { called = true; if (coord.timeUpMoment) coord.timeUpMoment(); else coord.timeUp(); }
    }
    await C.advance(1500);
  } finally { undo(); g.reportError = reports; }
  const results = pages.map((c) => c.posts.find((m) => m.type === 'result') ?? null);
  return { record, pages, results, problems: mode === 'moments' ? results.flatMap((r) => (r ? resultProblems(r, { early: o.call !== undefined }) : ['nothing was reported'])) : [], issues: [...(record?.issues ?? status?.issues ?? []), ...pages.flatMap((c) => c.bridge.issues)].map((i: any) => `${i.key}: ${i.problem}`) };
}
/** What of a result counts. */
export const brief = (r: any): any => (r ? Object.fromEntries(['won', 'score', 'target', 'label', 'time'].filter((k) => k in r).map((k) => [k, k === 'time' ? Math.round(r[k] / 100) / 10 : r[k]])) : null);
