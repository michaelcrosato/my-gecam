// Whole rounds in one shared world without a browser: the hub's own client, bridge and round (tools/hub/, unchanged), its poor network, and on every copy a real session of the engine: players, people, doors,
// cars, guns, rules. All on one clock that nobody has to wait for. No picture is taken and no sound is made.
import { type Bench, DT, load, Paper, sessionOf } from './seats-lab.ts'; // first of all: see there
import fs from 'node:fs';
import vm from 'node:vm';
import type { Session } from '../engine/src/core/session.ts';
import type { World } from '../engine/src/hub/world.ts';
import { playRound } from '../engine/src/hub/play.ts';
import type { HubClient, RoundInfo } from '../engine/src/hub/round.ts';
import { type Clock, onClock, rngOf } from './hub-lab.ts';
export { DT, load };

const tool = (f: string): URL => new URL(`../tools/hub/${f}`, import.meta.url);
const { createBridge, createLocalNetwork } = await import(tool('bridge.js').href), { createRound } = await import(tool('round.js').href), { createSmooth, smoothChecks } = await import(tool('smooth.js').href);
const CLIENT = new vm.Script(fs.readFileSync(tool('session.js'), 'utf8'), { filename: 'session.js' });
(globalThis as any).document ??= { hidden: false, pointerLockElement: null, exitPointerLock() {} }; (globalThis as any).requestAnimationFrame ??= () => 0; (globalThis as any).reportError ??= (e: unknown) => { throw e; };

export interface Copy { key: string; id: number; session: Session; bench: Bench; run: any; world: World; papers: Paper[]; client: HubClient; bridge: any; alive: boolean; hidden: boolean; ends: string | null; posts: any[]; lines: string[]; errors: string[]; /** Letters it has sent to each of the others. */ letters: number; longest: number }
export interface Plan {
  spec: any; n: number; how?: 'co-op' | 'versus'; /** Whose copy decides. */ host?: number; /** One more copy decides, without a player. */ server?: boolean;
  hz?: number; seed?: number; /** Seconds of play before time is called. */ play?: number; net?: { latency?: number; jitter?: number; loss?: number };
  /** Before every picture of the harness: presses keys, looks at both worlds. */ each?: (all: Copy[], t: number) => void;
  leaves?: { who: number; at: number }; hides?: { who: number; from: number };
  /** The page that shows all copies stands still for so many milliseconds, at this second of play: no picture, no timer, no message. It does when a copy leaves and its world is torn down. */ stalls?: { at: number; ms: number };
  /** Milliseconds of every picture in which nothing else can happen on that page, and of every step of one copy, or of each copy. */ busy?: number; cost?: number | readonly number[];
}
export interface Shared { copies: Copy[]; record: any; fails: string[]; issues: string[]; warnings: string[]; errors: string[]; checks: { name: string; pass: boolean; detail: string }[]; pictures: any[]; rates: number[]; weights: number[] }

/** One round from hello to the end, as harness.html plays it. It goes the same way every time; GC_SEED=1, 2, 3 ... in front of the command gives every round another network, to find what holds only by luck. */
export const share = (o: Plan): Promise<Shared> => onClock((C) => shareBy(o, C));
async function shareBy(o: Plan, C: Clock): Promise<Shared> {
  const { n, hz = 60, play = 8 } = o, seed = (o.seed ?? 7) + Number(process.env['GC_SEED'] ?? 0), rnd = rngOf(seed * 7919 + n * 31 + hz), smooth = createSmooth(), fails: string[] = [];
  const net = createLocalNetwork({ latency: o.net?.latency ?? 150, jitter: o.net?.jitter ?? 50, loss: o.net?.loss ?? 0.05, upload: 375000, random: rngOf(seed + hz * 13 + n), clock: C, onDeliver: (from: string, to: string, ms: number) => smooth.delivered(from, to, ms) });
  const hub = net.endpoint('hub'), players = Array.from({ length: n }, (_, slot) => ({ key: `p${slot}`, slot, name: ['Red Fox', 'Blue Otter', 'Green Heron', 'Gold Lynx'][slot]! })); let status: any = null, record: any = null;
  const coord = createRound({ round: 1, players, hostKey: `p${o.host ?? 0}`, serverKey: o.server ? 'server' : null, seed, gate: true, clock: C, mode: 'shared-world', play: o.how ?? 'co-op', limitMs: 600000, deliver: (key: string, m: any) => hub.send(key, { k: 'h', r: 1, m }), onStatus: (s: any) => { status = s; }, onEnd: (r: any) => { record = r; } }); hub.onMessage((from: string, env: any) => { if (env.k === 'c' && env.r === 1) coord.receive(from, env.m); });
  const copies: Copy[] = [], seats = [...players.map((p) => ({ key: p.key, id: p.slot })), ...(o.server ? [{ key: 'server', id: n }] : [])];
  for (const { key, id } of seats) {
    const end = net.endpoint(key), listeners: ((e: any) => void)[] = [], { s: session, bench } = sessionOf({ together: `shared-world ${o.how ?? 'co-op'} 1-4`, ...o.spec }), c = { key, id, session, bench, run: null, papers: [], alive: true, hidden: false, ends: null, posts: [], lines: [], errors: [], letters: 0, longest: 0 } as unknown as Copy; copies.push(c);
    c.bridge = createBridge({ key, round: 1, coordinator: 'hub', step: null, net: end, clock: C, post: (m: any) => { const q = JSON.parse(JSON.stringify(m)); C.setTimeout(() => { if (c.alive) for (const f of [...listeners]) f({ source: parent, data: q, origin: 'null' }); }, 0); }, onProgress() {} }); end.onMessage((from: string, env: any) => c.bridge.fromNet(from, env));
    const parent = { postMessage: (m: any) => { const q = JSON.parse(JSON.stringify(m)); if (q.type === 'send') { const l = JSON.stringify(q.data).length; c.letters += l; if (q.reliable === false) c.longest = Math.max(c.longest, l); } else c.posts.push({ at: C.T, ...q }); C.setTimeout(() => { if (c.alive) c.bridge.fromGame(q); }, 0); } }, say = (...a: unknown[]) => { c.lines.push(a.map(String).join(' ')); };
    const page: any = { console: { log: say, warn: say, error: say, info() {}, debug() {} }, parent, performance: C.performance, setTimeout: C.setTimeout, clearTimeout: C.clearTimeout, location: { search: '?aihub=1', pathname: '/game.html', hash: '' }, addEventListener: (t: string, f: (e: any) => void) => { if (t === 'message') listeners.push(f); }, removeEventListener() {} };
    page.window = page; vm.createContext(page); CLIENT.runInContext(page); const client = (c.client = page.AIHub) as HubClient & { connect(o: object): Promise<RoundInfo | null>; drawnTo?(f: (id: unknown, x: number, y: number, z: number) => void): void }; client.drawnTo?.((who, x, y, z) => smooth.drawn(key, who, x, y, z));
    void client.connect({ mode: ['shared-world'], seats: [1, 4] }).then(async (info) => {
      if (!info) { fails.push(`${key}: no welcome`); return; } session.screens = { show() {}, frame() {}, loading() {}, sign() {}, done: () => { c.ends = 'done'; }, broken: (e: unknown) => { c.errors.push(String((e as Error)?.stack ?? e)); } } as any; (session as any).failed = (e: unknown) => { c.errors.push(String((e as Error)?.stack ?? e)); };
      C.busy++; try { Paper.all = []; await playRound(session, client, info, () => undefined); c.papers = Paper.all; c.run = session.run; const cost = typeof o.cost === 'object' ? o.cost[id] ?? 0 : o.cost ?? 0; if (cost) { const step = session.step.bind(session); session.step = () => { C.freeze(cost); step(); }; } c.world = session.round!.world as Copy['world']; } catch (e) { c.errors.push(String((e as Error).stack ?? e)); } finally { C.busy--; }
    });
  }
  let stalled = false; const at = (): number => copies.find((c) => c.alive && c.session.round?.on)?.session.round!.round.now ?? -1;
  const frame = (): void => {
    if (record && copies.every((c) => c.ends || !c.alive)) return; const now = at(); if (o.hides && now >= o.hides.from) copies[o.hides.who]!.hidden = true; if (now >= 0 && !record) o.each?.(copies, now); if (o.stalls && !stalled && now >= o.stalls.at) { stalled = true; C.freeze(o.stalls.ms); } if (o.busy) C.freeze(o.busy); smooth.frame(C.T);
    for (const c of copies) if (c.alive && c.run && !c.hidden) { c.session.turn(C.T, true); if (c.session.round!.on && !c.ends && !c.session.round!.round.server) c.bench.picture(); } C.setTimeout(frame, (1000 / hz) * (0.8 + 0.4 * rnd()));
  };
  C.setTimeout(frame, 5); let from = 0, rates: number[] = [], weights: number[] = [];
  const until = async (ok: () => unknown, ms: number): Promise<boolean> => { for (const end = C.T + ms; C.T < end; await C.advance(20)) if (ok()) return true; return !!ok(); }, out = (): Shared => {
    const host = o.server ? 'server' : `p${o.host ?? 0}`, pictures = smooth.pictures({ players: copies.filter((c) => c.alive && c.key !== 'server').map((c) => ({ key: c.key, id: c.id })), since: from, host });
    return { copies, record, fails, issues: [...(record?.issues ?? status?.issues ?? []), ...copies.flatMap((c) => c.bridge.issues)].map((i: any) => `${i.key}: ${i.problem}`), warnings: copies.flatMap((c) => c.lines.filter((l) => l.startsWith('[AIHub]'))), errors: copies.flatMap((c) => c.errors.map((e) => `${c.key}: ${e}`)), checks: smoothChecks({ pictures, mode: 'shared-world', host }), pictures, rates, weights };
  };
  const all = (): any[] => [...(status?.players ?? []), ...(status?.server ? [status.server] : [])];
  if (!(await until(() => all().length === seats.length && all().every((p) => p.hello), 12000))) { fails.push('not every copy said hello'); return out(); }
  if (!(await until(() => all().every((p) => p.ready) || copies.some((c) => c.errors.length), 20000)) || copies.some((c) => c.errors.length)) { fails.push('not every copy was ready'); return out(); }
  coord.release(); if (!(await until(() => status.phase === 'playing' || record, 15000))) { fails.push('the round did not start'); return out(); }
  const goes = (ms: number): Promise<boolean> => until(() => record || copies.some((c) => c.errors.length), ms); let left = play * 1000;
  if (o.leaves) { await goes(o.leaves.at * 1000); left -= o.leaves.at * 1000; const c = copies[o.leaves.who]!; c.alive = false; c.session.stop(); coord.leave(c.key, 'left'); }
  from = C.T; const before = copies.map((c) => [c.bridge.stats.sent, c.letters] as const); await goes(Math.max(0, left)); const took = (C.T - from) / 1000; rates = copies.map((c, i) => (c.bridge.stats.sent - before[i]![0]) / took); weights = copies.map((c, i) => (c.letters - before[i]![1]) / took);
  if (!record && !copies.some((c) => c.errors.length)) coord.timeUp(); if (!(await until(() => record || copies.some((c) => c.errors.length), 7000)) && !copies.some((c) => c.errors.length)) fails.push('the round never ended'); await C.advance(1500);
  for (const c of copies) if (c.alive && !c.ends) fails.push(`${c.key}: was not told that the round ended`); return out();
}
/** One way for half a second to a second, then a tenth of a second nothing, as the harness holds the keys. */
export function keys(seed = 1): (c: Copy, t: number) => void {
  const rnd = rngOf(seed), of = new Map<string, { until: number; dir: number; rest: boolean }>();
  return (c, t) => { let s = of.get(c.key); if (!s) of.set(c.key, (s = { until: 0, dir: -1, rest: true })); if (t >= s.until) { s.rest = !s.rest; s.until = t + (s.rest ? 0.1 : 0.5 + 0.6 * rnd()); if (!s.rest) s.dir = (s.dir + 1 + Math.floor(rnd() * 3)) % 4; } const a = (s.dir * Math.PI) / 2; c.session.input.bot.vector('move', s.rest ? 0 : Math.round(Math.sin(a)), s.rest ? 0 : Math.round(Math.cos(a))); };
}
/** What is not the same in two copies of one world, in words. Everything has had time to come to rest. */
export function unlike(a: Copy, b: Copy): string[] {
  const out: string[] = [], A = a.run.things, B = b.run.things, plain = (x: unknown): any => JSON.parse(JSON.stringify(x)), say = (what: string, x: unknown, y: unknown): void => { const p = JSON.stringify(x), q = JSON.stringify(y); if (p !== q) out.push(`${what}: ${p} / ${q}`); }, far = (what: string, p: any, q: any, most = 0.05): void => { const d = p.distanceTo(q); if (d > most) out.push(`${what} is ${d.toFixed(2)} m away`); };
  for (const kind of ['person', 'vehicle', 'door', 'lamp', 'prop', 'mesh', 'use', 'house']) {
    const all = [...A.all(kind)], left = new Set([...B.all(kind)].map(([n]: [number]) => n)); for (const [n, x] of all as [number, any][]) { const y = B.get(kind, n); left.delete(n); const w = `${kind} ${n} ${x.name ?? x.id ?? x.label ?? ''}`; if (!y) { out.push(`${w} is missing`); continue; }
      if (x.position && y.position) far(w, x.position, y.position, x.alive === false ? 0.6 : 0.05); if (kind === 'prop' || kind === 'mesh') say(`${w} seen`, x.visible, y.visible); if (kind === 'person') { say(`${w} alive`, x.alive, y.alive); say(`${w} name`, x.name, y.name); }
      const f = x.facts?.(), g = y.facts?.(); if (f !== undefined) { const p = plain(f), q = plain(g); if (p && typeof p === "object" && !Array.isArray(p)) for (const k of Object.keys(p)) if (k !== 'act' && k !== 'over') say(`${w} ${k}`, p[k], q[k]); else if (p[k] && ![...y.body.uppers, ...y.body.base].some((l: any) => l && l.to > 0 && l.clip.name === p[k][1])) out.push(`${w} does not show ${p[k][1]}`); if (!p || typeof p !== 'object' || Array.isArray(p)) say(w, p, q); } }
    for (const n of left) out.push(`${kind} ${n} is only on ${b.key}`);
  }
  a.run.players.forEach((p: any, i: number) => { const q = b.run.players[i], w = `player ${p.n}`; far(w, p.position, q.position, 0.08); for (const k of ['alive', 'crouching', 'frozen', 'out', 'gone']) say(`${w} ${k}`, p[k], q[k]); say(`${w} health`, Math.round(p.health), Math.round(q.health)); say(`${w} rides`, A.of(p.vehicle), B.of(q.vehicle)); say(`${w} hand`, p.weapons.current, q.weapons.current); });
  const S = (a.world as any).look.take((a.session as any).state), T = (b.world as any).look.take((b.session as any).state); for (const k of new Set([...Object.keys(S), ...Object.keys(T)])) say(`state.${k}`, S[k], T[k]); return out;
}
/** Listens in on what the deciding copy says once: how often it has said what. */
export function counted(c: Copy): Map<string, number> { const all = new Map<string, number>(), w = c.world as any, send = w.round.send.bind(w.round); w.round.send = (d: unknown, o: any) => { const ok = send(d, o); if (ok && Array.isArray(d)) for (const [, what, a, , call] of d as any[]) { const k = what === 'call' ? `call ${a} ${call}` : what === 'facts' ? `facts ${a}` : String(what); all.set(k, (all.get(k) ?? 0) + 1); } return ok; }; return all; }
