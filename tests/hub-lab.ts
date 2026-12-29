// Whole rounds of 52in1 without a browser: the hub's own client, bridge and round (tools/hub/, unchanged), several copies of a stand-in for a game and the harness's poor
// network, all on one clock that nobody has to wait for. After my-3D2dge's tools/hub-sim.mjs (MIT, by the same author).
import fs from 'node:fs';
import vm from 'node:vm';
import { Trial, type Verdict } from '../engine/src/hub/trial.ts';
import type { Challenge } from '../engine/src/contract.ts';
import type { HubClient, RoundInfo } from '../engine/src/hub/round.ts';
import { RoundPlay } from '../engine/src/hub/play.ts';
import type { TrackShape } from '../engine/src/hub/track.ts';

const tool = (f: string): URL => new URL(`../tools/hub/${f}`, import.meta.url);
const { createBridge, createLocalNetwork } = await import(tool('bridge.js').href), { createRound, createMoments, TIMINGS, resultProblems } = await import(tool('round.js').href), { createSmooth, smoothChecks } = await import(tool('smooth.js').href);
const CLIENT = new vm.Script(fs.readFileSync(tool('session.js'), 'utf8'), { filename: 'session.js' });
export const rngOf = (s: number) => (): number => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** What 52in1 has to say against the result of a challenge. */
export { resultProblems };

/** One virtual clock: timers in order of their time, and whatever promises they settle in between. */
export function makeClock() {
  let T = 0, id = 0; const all = new Map<number, { at: number; fn: () => void; every: number }>();
  const C = {
    now: () => T, performance: { now: () => T }, get T() { return T; },
    /** So many are at something that takes real time, files, a world: until they are done none goes by here. Else it would depend on how busy the machine is when play begins, and with that what the network does. */
    busy: 0,
    setTimeout: (fn: () => void, ms = 0) => { all.set(++id, { at: T + Math.max(0, Number(ms) || 0), fn, every: 0 }); return id; }, clearTimeout: (h: number) => { all.delete(h); },
    setInterval: (fn: () => void, ms: number) => { all.set(++id, { at: T + ms, fn, every: ms }); return id; }, clearInterval: (h: number) => { all.delete(h); },
    /** The thread is busy for so long: nothing happens, and whatever was due comes right after it. */
    freeze(ms: number) { T += ms; },
    async advance(ms: number) {
      const end = T + ms;
      for (;;) {
        do await new Promise((r) => setImmediate(r)); while (C.busy > 0); let next: [number, { at: number; fn: () => void; every: number }] | null = null; for (const e of all) if (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[0] < next[0])) next = e;
        if (!next || next[1].at > end) break; T = Math.max(T, next[1].at); if (next[1].every) next[1].at += next[1].every; else all.delete(next[0]); next[1].fn();
      }
      T = Math.max(T, end); await new Promise((r) => setImmediate(r)); // whoever was busy for longer than that has used the time up: no clock goes back
    },
  };
  return C;
}
export type Clock = ReturnType<typeof makeClock>;
/** The engine asks the machine for the time and for a timer in two places: in these tests both belong to the clock. */
export function useClock(c: Clock): () => void {
  const g = globalThis as any, was = { performance: g.performance, setInterval: g.setInterval, clearInterval: g.clearInterval };
  for (const k of ['performance', 'setInterval', 'clearInterval'] as const) Object.defineProperty(g, k, { configurable: true, writable: true, value: c[k] });
  return () => { for (const k of ['performance', 'setInterval', 'clearInterval'] as const) Object.defineProperty(g, k, { configurable: true, writable: true, value: was[k] }); };
}

/** Somebody who is moved the way 52in1's harness moves a player: one way for half a second to a second, then a tenth of a second nothing. */
export interface Mover { name: string; shape: TrackShape; size: number; /** Goes one step on. */ step(dt: number, rnd: () => number): void; state(): number[]; at(): [number, number, number] }
export function walker(top = 3): Mover {
  const p = [0, 0, 0], v = [0, 0, 0]; let left = 0, dir = 0, rest = false;
  return { name: 'on foot', shape: { pos: [0, 1, 2], vel: [3, 4, 5], area: 6, snap: 4 }, size: 7, state: () => [...p, ...v, 0], at: () => [p[0]!, p[1]!, p[2]!],
    step(dt, rnd) {
      if ((left -= dt) <= 0) { rest = !rest; left = rest ? 0.1 : 0.5 + 0.6 * rnd(); if (!rest) dir = (dir + 1 + Math.floor(rnd() * 3)) % 4; }
      const a = (dir * Math.PI) / 2, k = 1 - Math.exp(-dt * 11), w = rest ? 0 : top; v[0] += (Math.sin(a) * w - v[0]!) * k; v[2] += (-Math.cos(a) * w - v[2]!) * k; p[0] += v[0]! * dt; p[2] += v[2]! * dt;
    } };
}
/** A car: it cannot stop or turn at once. Up to `top` metres a second, round bends of a road. */
export function driver(top = 45, carry = false): Mover {
  const p = [0, 0, 0]; let v = 0, h = 0, left = 0, gas = 1, bend = 0, want = 0; const vel = (): number[] => [Math.sin(h) * v, 0, -Math.cos(h) * v];
  return { name: carry ? 'at the wheel, carried on' : 'at the wheel', shape: { pos: [0, 1, 2], vel: [3, 4, 5], angles: [7], area: 6, snap: 4, carry: () => carry, lead: [7] }, size: 8, state: () => [...p, ...vel(), 0, (h * 180) / Math.PI], at: () => [p[0]!, p[1]!, p[2]!],
    step(dt, rnd) {
      if ((left -= dt) <= 0) { left = 0.5 + 0.6 * rnd(); gas = rnd() < 0.7 ? 1 : -1; want = (rnd() - 0.5) * 2; }
      bend += Math.max(-dt * 2.5, Math.min(dt * 2.5, want - bend)); v = Math.max(3, Math.min(top, v + gas * (gas > 0 ? 7 : 9) * dt)); h += (bend * Math.min(9, 5 + v * 0.3) * dt) / Math.max(6, v); p[0] += Math.sin(h) * v * dt; p[2] -= Math.cos(h) * v * dt;
    } };
}

export interface Ran {
  record: any; fails: string[]; issues: string[]; warnings: string[]; checks: { name: string; pass: boolean; detail: string }[]; pictures: any[];
  /** Messages a second of every copy while the round was played. */
  rates: number[]; results: Record<string, unknown>[]; copies: Copy[]; progress: { at: number; score: number; label?: string }[][];
}
interface Copy { key: string; id: number; play: RoundPlay | null; session: any; alive: boolean; sent: number; hidden: boolean; steps: number; posts: any[]; lines: string[]; mover: Mover; ends: string | null }
export interface Plan {
  mode: 'parallel' | 'ghost' | 'moments'; n: number; hz?: number; seed?: number; hostLeaves?: boolean;
  /** Seconds of play before time is called. */ play?: number; make?: () => Mover;
  /** What the game does after each step, with the seconds it has played. */ game?: (c: Copy, t: number) => void;
  challenge?: { id: string; is: Challenge<any>; watch: (c: Copy, t: number) => number | { score: number; lost?: boolean } };
  /** This copy's page is hidden from this second on. */ hides?: { copy: number; from: number };
  /** Milliseconds for which the harness's page does nothing at all, from this second of play: no picture, no timer, no message. That happens when a copy leaves and its world is torn down. */ stalls?: { at: number; ms: number };
  /** Steps a picture has time for: a machine that is too slow. */ slow?: number;
}

/** Does this by the clock of these tests. Whatever comes of it, an assertion that fails too, the tests after it have the machine's own again. */
export async function onClock<T>(what: (C: Clock) => Promise<T>): Promise<T> { const C = makeClock(), undo = useClock(C); try { return await what(C); } finally { undo(); } }
/** One round from hello to the end, as harness.html plays it. */
export const ride = (o: Plan): Promise<Ran> => onClock((C) => rideBy(o, C));
async function rideBy(o: Plan, C: Clock): Promise<Ran> {
  const { mode, n, hz = 60, seed = 7, play = 8 } = o, rnd = rngOf(seed * 7919 + n * 31 + hz), smooth = createSmooth(), fails: string[] = [];
  const net = createLocalNetwork({ latency: 150, jitter: 50, loss: 0.05, upload: 375000, random: rngOf(seed + hz * 13 + n), clock: C, onDeliver: (from: string, to: string, ms: number) => smooth.delivered(from, to, ms) });
  const hub = net.endpoint('hub'), players = Array.from({ length: n }, (_, slot) => ({ key: `p${slot}`, slot, name: ['Red Fox', 'Blue Otter', 'Green Heron', 'Gold Lynx'][slot] })); let status: any = null, record: any = null;
  const common = { round: 1, players, hostKey: 'p0', seed, gate: true, clock: C, deliver: (key: string, m: any) => hub.send(key, { k: 'h', r: 1, m }), onStatus: (s: any) => { status = s; }, onEnd: (r: any) => { record = r; } }, moments = o.challenge ? [{ id: o.challenge.id, verb: 'find', seconds: o.challenge.is.seconds ?? 15, goal: 'x' }] : [];
  const coord = mode === 'moments' ? createMoments({ ...common, moments }) : createRound({ ...common, mode, limitMs: TIMINGS.maxRoundMs }); hub.onMessage((from: string, env: any) => { if (env.k === 'c' && env.r === 1) coord.receive(from, env.m); });
  const copies: Copy[] = [], bridges: any[] = [], progress: Ran['progress'] = players.map(() => []);
  for (const p of players) {
    const end = net.endpoint(p.key), listeners: ((e: any) => void)[] = [], mover = (o.make ?? walker)(), c: Copy = { key: p.key, id: p.slot, play: null, session: null, alive: true, sent: 0, hidden: false, steps: 0, posts: [], lines: [], mover, ends: null }; copies.push(c);
    const bridge = createBridge({ key: p.key, round: 1, coordinator: 'hub', step: mode === 'moments' ? 0 : null, net: end, clock: C, post: (m: any) => { const q = JSON.parse(JSON.stringify(m)); C.setTimeout(() => { if (c.alive) for (const f of [...listeners]) f({ source: parent, data: q, origin: 'null' }); }, 0); }, onProgress: (id: number, q: any) => { if (id === bridge.me) { progress[p.slot]!.push({ at: C.T, ...q }); coord.progress(id, q.score); } } }); bridges.push(bridge);
    end.onMessage((from: string, env: any) => bridge.fromNet(from, env));
    const parent = { postMessage: (m: any) => { const q = JSON.parse(JSON.stringify(m)); c.posts.push({ at: C.T, ...q }); C.setTimeout(() => { if (c.alive) bridge.fromGame(q); }, 0); } }, say = (...a: unknown[]) => { c.lines.push(a.map(String).join(' ')); };
    const page: any = { console: { log: say, warn: say, error: say, info() {}, debug() {} }, parent, performance: C.performance, setTimeout: C.setTimeout, clearTimeout: C.clearTimeout, location: { search: `?aihub=1&aihub-seed=${seed}`, pathname: '/game.html', hash: '' }, addEventListener: (t: string, f: (e: any) => void) => { if (t === 'message') listeners.push(f); }, removeEventListener() {} };
    page.window = page; vm.createContext(page); CLIENT.runInContext(page); const client = page.AIHub as HubClient & { connect(o: object): Promise<RoundInfo | null>; drawnTo?(f: (id: unknown, x: number, y: number, z: number) => void): void; seeded: boolean };
    client.drawnTo?.((id, x, y, z) => smooth.drawn(p.key, id, x, y, z)); if (client.seeded !== true) fails.push(`${p.key}: Math.random is not seeded`);
    void client.connect({ mode: ['parallel', 'ghost', 'moments'], seats: [1, 4] }).then((info) => {
      if (!info) { fails.push(`${p.key}: no welcome`); return; }
      // A stand-in for the session: it goes on by steps, has a run that may end, and somebody in it who moves.
      const run: any = { over: null, stands: null, time: 0, made: new Map([['player', { get position() { const [x, y, z] = mover.at(); return { x, y, z }; } }]]) }, s: any = (c.session = { engine: { still: null }, run, trial: o.challenge ? new Trial(o.challenge.id, o.challenge.is, info.limitMs / 1000) : null, spec: { controls: o.make ? 'drive' : 'walk' }, input: { stopRumble() {} }, screens: { sign() {}, done() {} }, turned: 0, looping: true, debt: 0, stop() { s.looping = false; }, drop() {},
        turn(_now: number, seen = true) {
          if (!s.looping) return; s.turned = C.T; s.debt = c.play!.due(s.debt, 1 / hz); let room = o.slow && seen ? o.slow : 1e9;
          while (s.debt >= 1 && room-- > 0) { s.debt--; if (!s.engine.still) { c.steps++; run.time = c.steps / 60; if (!run.over) { mover.step(1 / 60, rnd); o.game?.(c, run.time); const v: Verdict | null = s.trial && !s.trial.over ? s.trial.step(run.time, o.challenge!.watch(c, run.time)) : null; if (v) run.over = { won: v.won ?? false }; } } c.play!.stepped(); }
          c.play!.round.tick();
        } });
      const q = (c.play = new RoundPlay(s, client, info)); q.round.follow(mover.shape, mover.size); const over = q.over.bind(q); q.over = () => { c.ends = 'over'; over(); }; q.ghosts = { state: () => mover.state(), heard() {}, gone() {} } as any; q.wait(); C.setTimeout(() => q.round.ready(), 200 + 300 * rnd());
    });
  }
  // The harness draws all copies in the frames of its one page. `slow` and `stalls` hold that page up.
  let stall: number | null = null; const send = copies.map(() => 0); void send;
  const frame = (): void => {
    if (record && copies.every((c) => c.ends || !c.alive)) return; const now = copies.find((c) => c.play?.on)?.play!.round.now ?? -1; let next = (1000 / hz) * (0.8 + 0.4 * rnd());
    if (o.stalls && stall === null && now >= o.stalls.at) { stall = C.T; C.freeze(o.stalls.ms); }
    smooth.frame(C.T);
    for (const c of copies) { if (!c.alive || !c.session) continue; if (o.hides && o.hides.copy === c.id && now >= o.hides.from) { c.hidden = true; continue; } c.session.turn(C.T, true); const r = c.play!.round; if (r.playing && !c.ends && mode === 'ghost' && c.play!.on) { for (const { who, s } of r.others()) r.drawn(who.id, s[0]!, s[1]!, s[2]!); r.drawn(r.me, ...c.mover.at()); } }
    C.setTimeout(frame, next);
  };
  C.setTimeout(frame, 5);
  const until = async (ok: () => unknown, ms: number): Promise<boolean> => { for (const end = C.T + ms; C.T < end; await C.advance(20)) if (ok()) return true; return !!ok(); }, sentBy = (i: number): number => bridges[i].stats.sent;
  const out = (): Ran => { const pictures = smooth.pictures({ players: copies.filter((c) => c.alive).map((c) => ({ key: c.key, id: c.id })), since: from }); return { record, fails, issues: [...(record?.issues ?? status?.issues ?? []), ...bridges.flatMap((b) => b.issues)].map((i: any) => `${i.key}: ${i.problem}`), warnings: copies.flatMap((c) => c.lines.filter((l) => l.startsWith('[AIHub]'))), checks: smoothChecks({ pictures, mode }), pictures, rates, results: copies.map((c) => c.posts.find((m) => m.type === 'result') ?? null), copies, progress }; };
  let from = 0, rates: number[] = [];
  if (!(await until(() => status?.players?.length === n && status.players.every((p: any) => p.hello), 12000))) { fails.push('not every copy said hello'); return out(); }
  if (!(await until(() => status.players.every((p: any) => p.ready), 20000))) { fails.push('not every copy was ready'); return out(); }
  coord.release(); if (!(await until(() => status.phase === 'playing' || record, 15000))) { fails.push('the round did not start'); return out(); }
  await C.advance(1500); if (o.hostLeaves || n > 2) { const gone = copies[o.hostLeaves ? 0 : n - 1]!; gone.alive = false; gone.session.looping = false; coord.leave(gone.key, 'left'); }
  from = C.T; const before = copies.map((_, i) => sentBy(i)); await until(() => record, Math.max(0, play * 1000 - 1500)); rates = copies.filter((c) => c.alive).map((c) => (sentBy(c.id) - before[c.id]!) / ((C.T - from) / 1000));
  const early = !!record; if (!record) { if (mode === 'moments') coord.timeUpMoment(); else coord.timeUp(); } if (!(await until(() => record, 7000))) fails.push('the round never ended'); void early;
  await C.advance(2500); for (const c of copies) if (c.alive && !c.ends) fails.push(`${c.key}: was not told that the round ended`);
  return out();
}
