#!/usr/bin/env node
// When could one hear something? Plays movements on the bare stage and finds the moments: two hands that meet, a hand that stops at a thing, the end of a hammer that strikes, a foot that comes down, a trunk that hits the ground, a head that jerks, strokes to and fro.
//   node tools/moves/hear.ts clap knock saw            the moments of each, by the seconds of its recordings: numbers for `sounds` in its record (engine/src/people/moves/kinds.ts, words in heard.ts)
//   node tools/moves/hear.ts --check [names]            holds every second in the records against what the recording does then, and says which are off
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vector3 } from 'three/webgpu';
import type { Clip } from '../../engine/src/people/clips.ts';
import type { Person } from '../../engine/src/people/index.ts';
import { ACTS, type Move, MOVES } from '../../engine/src/people/moves/index.ts';
import { soundsFor } from '../../engine/src/people/noises.ts';
import { J } from '../../engine/src/people/rig.ts';
import { clips } from './bench.ts';
import { check, ready } from './check.ts';

/** What is followed. The hands by their middle, for that is what meets: the wrist is a hand's breadth away. */
const POINTS = ['head', 'chest', 'hips', 'left', 'right', 'left foot', 'right foot', 'left knee', 'right knee', 'tip', 'tip2', 'left elbow', 'right elbow', 'left toes', 'right toes'] as const;
export type Point = (typeof POINTS)[number];
/** One recording as somebody has played it: at each of its seconds where everything was, metres, over the ground he stands on; and how far each hand was from what he does it at. */
export interface Track { name: string; clip: string; who: 'm' | 'f'; part: 'a' | 'b'; t: number[]; p: Record<Point, Float64Array>; on: { left: number[]; right: number[]; tip: number[] }; steps: { t: number; hard: number }[]; /** Which way he faces, degrees. */ h: number[]; from: number; to: number; loops: boolean }
/** A moment: which second, what has happened, how fast it was before, metres a second, and what else is known about it. */
export interface Hit { t: number; what: string; v: number; at?: number }

const CAST = { m: 'man_denim_jacket', f: 'woman_brown_jacket' } as const, A = new Vector3(), B = new Vector3();
/** Of a movement every recording there is for it: a man's and a woman's, and all its other ways. */
export function takesOf(name: string): { m: Partial<Move>; who: 'm' | 'f' }[] {
  const q = MOVES[name]!, all = [[q.m, q.f] as const, ...(q.ways ?? [])], out: { m: Partial<Move>; who: 'm' | 'f' }[] = []; if (!q.m) return [{ m: q, who: 'm' }];
  for (const [m, f] of all) { out.push({ m: { ...q, m, f, ways: undefined }, who: 'm' }); if (f && f !== m) out.push({ m: { ...q, m, f, ways: undefined }, who: 'f' }); }
  if (q.duet?.f && !q.f) out.push({ m: { ...q, ways: undefined }, who: 'f' }); return out;
}
/** Plays one of them and writes down where everything is, by the recording's own clock. `ready` first. */
export function tracks(name: string, take: { m: Partial<Move>; who: 'm' | 'f' }): Track[] {
  const was = MOVES[name]!, act = ACTS[name], out = new Map<string, Track>(), other = take.who === 'm' ? 'f' : 'm', own = { ...take.m, sounds: undefined, sides: undefined, duet: take.m.duet && { ...take.m.duet, sounds: undefined } } as Move; MOVES[name] = own; if (act) ACTS[name] = own;
  try {
    // Of two the one who begins is the first name in the line of code or the second: both casts are tried by whoever asks for the other one.
    const r = check(name, { who: [CAST[take.who], CAST[take.who], CAST[other], CAST[other]], watch(t, people) {
      for (const p of people) {
        const q = p as any, pair = q.pair, two = pair && pair.name === name && pair.la, d = two ? null : [q.over, q.deed].find((x) => x?.act && x.name === name); if (!two && !d) continue; if (two && pair.stage !== 'plays') continue;
        const layer = two ? (pair.a === p ? pair.la : pair.lb) : d.layer, hand = d?.gesture && !d.act.m, T = two ? pair.la.t : hand ? d.gesture.t : layer.t, clip = hand ? '' : layer.clip.name, part = two && pair.b === p ? 'b' : 'a', key = `${clip} ${part} ${p.name}`;
        let k = out.get(key); if (!k) out.set(key, (k = { name, clip, who: q.body.proto.sex === 'f' ? 'f' : 'm', part, t: [], p: Object.fromEntries(POINTS.map((n) => [n, [] as unknown])) as never, on: { left: [], right: [], tip: [] }, steps: [], h: [], from: hand ? 0 : layer.from, to: hand ? d.act.keys.seconds : layer.until, loops: false }));
        if (k.t.length && T < k.t.at(-1)! - 0.02) k.loops = true; if (k.loops || (k.t.length && T <= k.t.at(-1)! + 1e-5)) continue; k.t.push(T); k.h.push(p.heading); const y = 0, put = (n: Point, v: Vector3 | null): void => { const l = k.p[n] as unknown as number[]; if (v) l.push(v.x, v.y - y, v.z); else l.push(NaN, NaN, NaN); }, at = (n: string): Vector3 => q.body.jointAt(J[n]!, A);
        put('head', at('head')); put('chest', at('upperChest')); put('hips', at('hips')); for (const s of ['left', 'right'] as const) { const w = at(`${s}Hand`).clone(), f = q.body.jointAt(J[`${s}MiddleProximal`]!, B); put(s, w.lerp(f, 0.9)); put(`${s} foot`, at(`${s}Foot`)); put(`${s} toes`, at(`${s}Toes`)); put(`${s} knee`, at(`${s}LowerLeg`)); put(`${s} elbow`, at(`${s}LowerArm`)); }
        const tip = (s: 'left' | 'right'): Vector3 | null => { const o = p.holding(s), e = o?.getObjectByName('tip'); return e ? e.getWorldPosition(new Vector3()) : null; }, a = q.act?.hand; void a; const main = (own.hand ?? 'right') as 'left' | 'right'; put('tip', tip(main)); put('tip2', tip(main === 'left' ? 'right' : 'left'));
        const o = d?.at ?? null; if (o?.hold) { const h = { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), elbow: new Vector3(), turns: true, shape: 'flat' as const }; if (o.hold(h)) for (const s of ['left', 'right'] as const) k.on[s].push(q.body.jointAt(J[`${s}Hand`]!, A).distanceTo(h.at)); }
        for (const [i, f] of q.body.feet.entries()) { const was = (q as { seen_?: boolean[] }).seen_ ??= [true, true]; if (f.on && !was[i]) k.steps.push({ t: T, hard: Math.max(f.falls ?? 0, (q as { falls_?: number[] }).falls_?.[i] ?? 0) }); was[i] = f.on; ((q as { falls_?: number[] }).falls_ ??= [0, 0])[i] = f.falls ?? 0; }
        void t;
      }
    } }); if (r.error) console.error(`${name}: ${r.error.split('\n')[0]}`);
  } finally { MOVES[name] = was; if (act) ACTS[name] = act; }
  for (const k of out.values()) for (const n of POINTS) k.p[n] = Float64Array.from(k.p[n]); return [...out.values()].filter((k) => k.t.length > 8);
}

// ---------------------------------------------------------------------------------------------- finding the moments
const smooth = (x: number[], n: number): number[] => x.map((_, i) => { let s = 0, w = 0; for (let k = -n; k <= n; k++) if (x[i + k] !== undefined && !Number.isNaN(x[i + k]!)) { s += x[i + k]!; w++; } return w ? s / w : NaN; });
const at3 = (p: Float64Array, i: number, out: number[]): number[] => { out[0] = p[i * 3]!; out[1] = p[i * 3 + 1]!; out[2] = p[i * 3 + 2]!; return out; };
/** Metres a second, over so many steps. */
export function speedOf(k: Track, n: Point, wide = 1): number[] { const p = k.p[n], a = [0, 0, 0], b = [0, 0, 0]; return k.t.map((_, i) => { const x = Math.max(0, i - wide), y = Math.min(k.t.length - 1, i + wide); at3(p, x, a); at3(p, y, b); return Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) / Math.max(1e-3, (k.t[y]! - k.t[x]!)); }); }
const peaks = (x: number[], least: number, apart: number, t: number[]): number[] => { const all = x.map((v, i) => [v, i] as const).filter(([v, i]) => v >= least && v >= (x[i - 1] ?? -1) && v >= (x[i + 1] ?? -1)).sort((a, b) => b[0] - a[0]), out: number[] = []; for (const [, i] of all) if (out.every((j) => Math.abs(t[i]! - t[j]!) >= apart)) out.push(i); return out.sort((a, b) => a - b); };
const round = (x: number, d = 2): number => Number(x.toFixed(d));

/** Two hands come together: where they are nearest, and how fast they came. */
export function meets(k: Track, near = 0.17, fast = 0.5): Hit[] {
  const l = k.p.left, r = k.p.right, d = k.t.map((_, i) => Math.hypot(l[i * 3]! - r[i * 3]!, l[i * 3 + 1]! - r[i * 3 + 1]!, l[i * 3 + 2]! - r[i * 3 + 2]!)), out: Hit[] = [];
  for (let i = 1; i < d.length - 1; i++) { if (d[i]! > near || d[i]! > d[i - 1]! || d[i]! >= d[i + 1]!) continue; let v = 0; for (let j = Math.max(1, i - 12); j <= i; j++) v = Math.max(v, (d[j - 1]! - d[j]!) / Math.max(1e-3, k.t[j]! - k.t[j - 1]!)); if (v < fast) continue; /* they touch when the closing ends, a moment before they are nearest: hands are soft */ let c = i; while (c > 1 && (d[c - 1]! - d[c]!) / Math.max(1e-3, k.t[c]! - k.t[c - 1]!) < v * 0.3) c--; if (out.length && k.t[c]! - out.at(-1)!.t < 0.12) continue; out.push({ t: round(k.t[c]!), what: 'hands meet', v: round(v, 1), at: round(d[i]!) }); } return out;
}
/** Something quick stops short: a fist at a door, a hammer on a nail, a hand on a table. The moment when most of its speed is gone. */
export function stops(k: Track, n: Point, fast = 0.9): Hit[] {
  const v = speedOf(k, n), out: Hit[] = []; for (const i of peaks(v, fast, 0.12, k.t)) { let j = i; while (j < v.length - 1 && v[j]! > v[i]! * 0.35 && k.t[j]! - k.t[i]! < 0.25) j++; if (v[j]! > v[i]! * 0.35) continue; const brake = v[i]! / Math.max(0.012, k.t[j]! - k.t[i]!); if (brake < 12) continue; if (out.length && k.t[j]! - out.at(-1)!.t < 0.08) continue; out.push({ t: round(k.t[j]!), what: `${n} stops`, v: round(v[i]!, 1), at: round(k.p[n][j * 3 + 1]!) }); } return out;
}
/** A hand, or the end of what it holds, turns back at its furthest (`out`: away from him), its lowest (`down`) or highest (`up`): there it was on something, if it was. `deep`: metres that it draws back at least. */
export function turns(k: Track, n: Point, way: 'out' | 'down' | 'up', deep = 0.018, fast = 0.3): Hit[] {
  const p = k.p[n], q = k.p.hips, x = smooth(k.t.map((_, i) => { if (way !== 'out') return (way === 'up' ? 1 : -1) * p[i * 3 + 1]!; const h = (k.h[i]! * Math.PI) / 180; return (p[i * 3]! - q[i * 3]!) * Math.sin(h) - (p[i * 3 + 2]! - q[i * 3 + 2]!) * Math.cos(h); }), 1), out: Hit[] = [], v = speedOf(k, n);
  for (let i = 2; i < x.length - 2; i++) { if (!(x[i]! >= x[i - 1]! && x[i]! > x[i + 1]!)) continue; let a = i, low = x[i]!; while (a > 0 && x[a - 1]! <= x[i]! + 1e-4 && k.t[i]! - k.t[a]! < 0.6) { a--; low = Math.min(low, x[a]!); } let b = i, low2 = x[i]!; while (b < x.length - 1 && x[b + 1]! <= x[i]! + 1e-4 && k.t[b]! - k.t[i]! < 0.6) { b++; low2 = Math.min(low2, x[b]!); } const far = Math.min(x[i]! - low, x[i]! - low2); if (far < deep) continue;
    let top = 0; for (let j = i; j > 0 && k.t[i]! - k.t[j]! < 0.2; j--) top = Math.max(top, v[j]!); if (top < fast) continue; /* it touches when it stops coming nearer, which is before it draws back */ let c = i; while (c > 1 && x[c]! - x[c - 1]! < 0.0015 && x[i]! - x[c]! < 0.006 && k.t[i]! - k.t[c]! < 0.12) c--; if (out.length && k.t[c]! - out.at(-1)!.t < 0.1) continue; out.push({ t: round(k.t[c]!), what: `${n} ${way}`, v: round(top, 1), at: round(far) }); } return out;
}
/** A hand comes to something upright before him, a door, a wall, a bag, and stops there: the plane is where it is stopped again and again. `least`: metres it has drawn back before. */
export function against(k: Track, n: Point, least = 0.025, fast = 0.45): Hit[] {
  const p = k.p[n], h = ((k.h[k.h.length >> 1] ?? 0) * Math.PI) / 180, x = k.t.map((_, i) => p[i * 3]! * Math.sin(h) - p[i * 3 + 2]! * Math.cos(h)), wall = [...x].sort((a, b) => a - b)[Math.floor(x.length * 0.93)]!, out: Hit[] = []; let far = -1e9, from = 0;
  for (let i = 1; i < x.length; i++) { const back = wall - x[i]!; if (back > far) { far = back; from = i; } if (back > 0.014 || far < least) continue; let v = 0; for (let j = Math.max(from, i - 12); j <= i; j++) if (j) v = Math.max(v, (x[j]! - x[j - 1]!) / Math.max(1e-3, k.t[j]! - k.t[j - 1]!)); if (v >= fast) out.push({ t: round(k.t[i]!), what: `${n} against it`, v: round(v, 1), at: round(far) }); far = back; from = i; } return out;
}
/** To and fro: when each stroke begins, how fast it goes and how long it takes (`at`), and which way (+ away from him, or up; - back). One ends where the next one begins: where he is slowest between two. */
export function strokes(k: Track, n: Point, fast = 0.35): Hit[] {
  const p = k.p[n], N = k.t.length, there = k.t.map((_, i) => !Number.isNaN(p[i * 3]!)), v = smooth(speedOf(k, n), 2).map((x) => (Number.isNaN(x) ? 0 : x)), top = peaks(v, fast, 0.1, k.t), out: Hit[] = [], cuts: number[] = []; if (!top.length) return out;
  const least = (a: number, b: number): number => { let m = a; for (let i = a; i <= b; i++) if (v[i]! < v[m]!) m = i; return m; }, kept: number[] = [];
  for (const i of top) { const q = kept.at(-1); if (q === undefined) { kept.push(i); continue; } const m = least(q, i); if (v[m]! < 0.6 * Math.min(v[q]!, v[i]!)) { kept.push(i); cuts.push(m); } else if (v[i]! > v[q]!) kept[kept.length - 1] = i; }
  const h = ((k.h[N >> 1] ?? 0) * Math.PI) / 180; kept.forEach((i, q) => { let a = q ? cuts[q - 1]! : 0, b = q < cuts.length ? cuts[q]! : N - 1; while (a < i && (!there[a] || v[a]! < v[i]! * 0.2)) a++; while (b > i && (!there[b] || v[b]! < v[i]! * 0.2)) b--; const d = [0, 1, 2].map((c) => p[b * 3 + c]! - p[a * 3 + c]!), ahead = d[0]! * Math.sin(h) - d[2]! * Math.cos(h); if (Math.hypot(...d) < 0.03) return; out.push({ t: round(k.t[a]!), what: `${n} stroke ${(Math.abs(ahead) > Math.abs(d[1]!) * 0.7 ? ahead : d[1]!) >= 0 ? '+' : '-'}`, v: round(v[i]!, 1), at: round(k.t[b]! - k.t[a]!) }); }); return out;
}
/** Part of the body comes to the ground, or to whatever is there: low, and it was falling. */
export function lands(k: Track, n: Point, low: number, fast = 0.8): Hit[] {
  const p = k.p[n], out: Hit[] = [], y = k.t.map((_, i) => p[i * 3 + 1]!), v = y.map((_, i) => (i ? (y[i - 1]! - y[i]!) / Math.max(1e-3, k.t[i]! - k.t[i - 1]!) : 0)); let top = 0; for (let i = 1; i < y.length; i++) { top = Math.max(top * 0.93, v[i]!); if (y[i]! < low && top > fast && v[i]! < top * 0.35) { if (!out.length || k.t[i]! - out.at(-1)!.t > 0.35) out.push({ t: round(k.t[i]!), what: `${n} lands`, v: round(top, 1), at: round(y[i]!) }); top = 0; } } return out;
}
/** The head jerks: a cough, a sneeze, a hiccup, a blow. Seen from his hips, for he may be walking. */
export function jerks(k: Track, fast = 0.35): Hit[] {
  const p = k.p.head, q = k.p.hips, x = [0, 1, 2].map((c) => smooth(k.t.map((_, i) => p[i * 3 + c]! - q[i * 3 + c]!), 1)), v = k.t.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(k.t.length - 1, i + 1); return Math.hypot(...x.map((l) => l[b]! - l[a]!)) / Math.max(1e-3, k.t[b]! - k.t[a]!); }), g = v.map((_, i) => (v[Math.min(v.length - 1, i + 2)]! - v[Math.max(0, i - 2)]!) * 15);
  return peaks(g, fast * 8, 0.2, k.t).map((i) => { let j = i; while (j < v.length - 1 && v[j + 1]! >= v[j]!) j++; return { t: round(k.t[i]!), what: 'head jerks', v: round(v[j]!, 1) }; }).filter((h) => h.v >= fast);
}
/** One of two hits the other one, or takes hold of him: where these two points come nearest, and how fast the way between them closed. */
export function strikes(k: Track, n: Point, other: Track, m: Point, near = 0.32, fast = 1.5): Hit[] {
  const p = k.p[n], q = other.p[m], N = Math.min(k.t.length, other.t.length), d = Array.from({ length: N }, (_, i) => Math.hypot(p[i * 3]! - q[i * 3]!, p[i * 3 + 1]! - q[i * 3 + 1]!, p[i * 3 + 2]! - q[i * 3 + 2]!)), out: Hit[] = [];
  for (let i = 1; i < N - 1; i++) { if (d[i]! > near || d[i]! > d[i - 1]! || d[i]! >= d[i + 1]!) continue; let v = 0; for (let j = Math.max(1, i - 10); j <= i; j++) v = Math.max(v, (d[j - 1]! - d[j]!) / Math.max(1e-3, k.t[j]! - k.t[j - 1]!)); if (v < fast) continue; let c = i; while (c > 1 && (d[c - 1]! - d[c]!) / Math.max(1e-3, k.t[c]! - k.t[c - 1]!) < v * 0.3) c--; if (!out.length || k.t[c]! - out.at(-1)!.t > 0.12) out.push({ t: round(k.t[c]!), what: `${n} at the ${m} of the other one`, v: round(v, 1), at: round(d[i]!) }); } return out;
}
/** From when to when a hand, or the end of what it holds, is at his mouth: `at` is the end. */
export function mouth(k: Track, n: Point, near = 0.17): Hit[] {
  const p = k.p[n], q = k.p.head, out: Hit[] = []; let from = -1; for (let i = 0; i <= k.t.length; i++) { const h = ((k.h[Math.min(i, k.t.length - 1)] ?? 0) * Math.PI) / 180, on = i < k.t.length && Math.hypot(p[i * 3]! - q[i * 3]! - Math.sin(h) * 0.1, p[i * 3 + 1]! - q[i * 3 + 1]! - 0.03, p[i * 3 + 2]! - q[i * 3 + 2]! + Math.cos(h) * 0.1) < near; if (on && from < 0) from = i; if (!on && from >= 0) { if (k.t[i - 1]! - k.t[from]! > 0.1) out.push({ t: round(k.t[from]!), what: `${n} at mouth`, v: 0, at: round(k.t[i - 1]!) }); from = -1; } } return out;
}
/** Everything that could be heard in one recording. */
export function moments(k: Track): Hit[] {
  const tips = (['tip', 'tip2'] as const).filter((n) => !Number.isNaN(k.p[n][0]!)), seat = k.p.hips[1]! ?? 0.9; void seat;
  return [...meets(k), ...(['left', 'right', ...tips] as Point[]).flatMap((n) => [...stops(k, n), ...turns(k, n, 'out'), ...turns(k, n, 'down'), ...against(k, n)]), ...jerks(k), ...(['left', 'right', ...tips] as Point[]).flatMap((n) => mouth(k, n)), ...lands(k, 'hips', 0.4), ...lands(k, 'chest', 0.45), ...lands(k, 'head', 0.4), ...(['left knee', 'right knee'] as const).flatMap((n) => lands(k, n, 0.16, 0.7)), ...(['left', 'right'] as const).flatMap((n) => lands(k, n, 0.12, 0.8)), ...k.steps.filter((s) => s.hard > 0.25).map((s) => ({ t: round(s.t), what: 'step', v: round(s.hard, 1) }))].sort((a, b) => a.t - b.t);
}
/** All recordings of a movement, played and measured. */
export async function measure(names: readonly string[], each: (name: string, k: Track[]) => void): Promise<void> {
  await ready(names, { who: [CAST.m, CAST.f] }); for (const n of names) { const all = new Map<string, Track>(); for (const take of takesOf(n)) for (const k of tracks(n, take)) { const key = `${k.clip} ${k.part}`, have = all.get(key); if (!have || k.t.length > have.t.length) all.set(key, k); } each(n, [...all.values()]); }
}
/** Seconds of a recording. */
export const secondsOf = (clip: string): number | null => { for (const l of clips.values()) for (const c of l as Clip[]) if (c.name === clip) return c.seconds; return null; };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.indexOf('--json'), file = json >= 0 ? args.splice(json, 2)[1]! : null, checks = args.includes('--check'), names = args.filter((a) => !a.startsWith('--')), list = names.length ? names : Object.keys(MOVES).filter((n) => ACTS[n] && (!checks || MOVES[n]!.sounds || MOVES[n]!.duet?.sounds)), all: Record<string, unknown[]> = {};
  const bad = list.filter((n) => !ACTS[n]); if (bad.length) { console.error(`no movement of its own: ${bad.join(' ')}`); process.exit(1); }
  await measure(list, (n, ks) => {
    if (file) { all[n] = ks.map((k) => ({ ...k, p: Object.fromEntries(Object.entries(k.p).map(([q, v]) => [q, Array.from(v, (x) => (Number.isNaN(x) ? null : round(x, 3)))])), t: k.t.map((x) => round(x, 3)) })); console.log(n, ks.map((k) => `${k.clip}/${k.part} ${k.t.length}`).join('  ')); return; }
    for (const k of ks) {
      const m = moments(k), told = soundsFor(k.part === 'b' ? MOVES[n]!.duet?.sounds : MOVES[n]!.sounds, k.clip);
      if (checks) { for (const q of told ?? []) { if (typeof q[0] !== 'number') continue; const near = m.map((h) => ({ h, d: Math.abs(h.t - (q[0] as number)) })).sort((a, b) => a.d - b.d)[0]; console.log(`${n} ${k.clip}${k.part === 'b' ? ' (the other one)' : ''}: ${q[0]} ${q[1]}  ${near && near.d < 0.15 ? `${near.h.what} at ${near.h.t} (${near.h.v} m/s)` : 'nothing moves like that then'}`); } continue; }
      console.log(`\n${n}  ${k.clip || 'by hand'}  ${k.who}${k.part === 'b' ? '  the other one' : ''}  ${round(k.t[0]!)}..${round(k.t.at(-1)!)} s`); for (const h of m) console.log(`  ${String(h.t).padStart(6)}  ${h.what.padEnd(16)} ${String(h.v).padStart(4)} m/s${h.at !== undefined ? `   ${h.at} m` : ''}`);
    }
  });
  if (file) fs.writeFileSync(path.resolve(file), JSON.stringify(all));
}
