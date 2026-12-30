import type { Body, Layer, Worker } from './body.ts';
import type { HandKey, Keys } from './moves/kinds.ts';
import { Vector3 } from 'three/webgpu';
import { axisAngle, axisOf, euler, J, qmul } from './rig.ts';
import { fail, nearest } from '../core/errors.ts';
import { keepOut } from './skin.ts';
import { bring, facingOf, HAND, hold, type Laid, laid, lay, OWN, theirs } from './touch.ts';

type Side = 'left' | 'right';
/** There a hand is in the cloth, or lies where stance.ts has measured it. */
const INSIDE = new Set(['pocket', 'belt', 'hip', 'back', 'seam']);
const SIDES = ['left', 'right'] as const, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const RAD = Math.PI / 180, LEGS = (['left', 'right'] as const).map((s) => [J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot']] as const), soles = new Float64Array(14), e4 = new Float64Array(4), g4 = new Float64Array(4), h4 = new Float64Array(4), a3 = new Float64Array(3), NO_ELBOW = [0, 0, 0];
/** So deep somebody goes into his knees over flat feet; further down he squats, and his heels come off the ground. */
const KNEES = 0.35;
/** How much of a bow is in the hips, degrees: the first ten are all in the back. */
const tilts = (bow: number): number => Math.max(0, bow - 10) * 0.42;
/** The way a hand moves by itself: still, faster, still, with no jolt at either end. */
export const swing = (x: number): number => { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); };
const MEETS = /^their (?:left |right )?hand$/, size = new Vector3(), spare = laid(), held = hold(), here = laid(), there = laid(), at = new Float64Array(3), turn = new Float64Array(4), pole = new Float64Array(3);

/** Tilts the hips forward by an angle and puts them back and down by so many metres, over feet that stay where they are and flat: who bows, and who bends down to a table (level.ts). No leg gets longer: then the hips go down. */
export function tiltHips(b: Body, tilt: number, far: number, down: number): void {
  const { sk } = b, { P, Q, rest } = sk;
  LEGS.forEach(([, , f], i) => { for (let k = 0; k < 3; k++) soles[i * 7 + k] = P[f * 3 + k]; for (let k = 0; k < 4; k++) soles[i * 7 + 3 + k] = Q[f * 4 + k]; }); P[2] -= far; P[1] -= down; euler(e4, tilt, 0, 0); sk.turn(J.hips, e4); down = 0;
  LEGS.forEach(([a, k, f], i) => { const o = i * 7, long = 0.998 * (Math.hypot(rest[k * 3], rest[k * 3 + 1], rest[k * 3 + 2]) + Math.hypot(rest[f * 3], rest[f * 3 + 1], rest[f * 3 + 2])), x = P[a * 3] - soles[o], q = P[a * 3 + 2] - soles[o + 2]; down = Math.max(down, P[a * 3 + 1] - soles[o + 1] - Math.sqrt(Math.max(0.01, long * long - x * x - q * q))); }); // no leg gets longer: then the hips go down
  P[1] -= down; for (let k = 0; k < 3; k++) sk.hips[k] = P[k]; sk.below(J.hips); LEGS.forEach(([a, k, f], i) => { const o = i * 7; sk.reach(a, k, f, soles[o], soles[o + 1], soles[o + 2]); for (let c = 0; c < 4; c++) e4[c] = soles[o + 3 + c]; sk.setQ(f, e4); sk.below(f); });
}

/**
 * A movement set by hand (Keys in moves/kinds.ts), played over somebody who stands, sits or walks. A hand leaves a place only as late as it needs to be at the next one in time, takes longer for a longer way, swings out before
 * the body instead of through it, and when it was quick it settles after a small swing. While it stays somewhere it is never quite still.
 */
export class Gesture implements Worker {
  readonly keys: Keys; t = 0; over = false;
  /** Goes on until told: round the middle part, or stays in the last pose. */ private readonly stays: boolean; private readonly speed: number; private leaving = false; private went = 0; private w = 1; private away = 0;
  /** Of two: the other one, on whom hands may be laid, and the recording by whose clock it goes. */ private readonly mate: Body | null; by: Layer | null;
  constructor(keys: Keys, o: { stays: boolean; speed: number }, mate: Body | null = null, by: Layer | null = null) { this.keys = keys; this.stays = o.stays; this.speed = o.speed; this.mate = mate; this.by = by; }
  /** Its clock. False when it is over. */
  step(dt: number): boolean {
    const k = this.keys; this.went += dt; this.t = this.by ? this.by.t : this.t + dt * this.speed;
    if (this.stays && !this.leaving) { const [a, b] = k.round ?? [k.seconds, k.seconds]; if (this.t > b) this.t = b > a ? a + ((this.t - a) % (b - a)) : b; }
    if (this.away > 0) { this.w = Math.max(0, this.w - dt / this.away); if (this.w <= 0) this.over = true; } else if (this.t >= k.seconds && !(this.stays && !this.leaving)) this.over = true;
    return !this.over;
  }
  /** Comes to its end now: by its own last keys where it has some, else the arms sink back. */
  leave(quick = false): void { const k = this.keys, [a, end] = k.round ?? [0, k.seconds]; if (this.leaving && !quick) return; this.leaving = true; /* in the middle of the round his hands are somewhere else than at its end: then they go home from there */ if (!quick && this.stays && end < k.seconds && Math.min(Math.abs(this.t - a), Math.abs(this.t - end)) < 0.3) this.t = Math.max(this.t, end); else if (this.away === 0) this.away = quick ? 0.22 : 0.65; }
  /** Does this arm belong to it? Then nothing else gets it. Not before its hand is where it goes first, nor once it is on its way back: so a hand goes from the pocket to the nose and into the pocket again, and folded arms open only as far as they must. */
  busy(side: Side): boolean { const k = this.keys[side]; if (!k || this.w < 0.3) return false; const at = k.filter((q) => q[1] !== null); return at.length > 0 && this.t > at[0][0] - 0.1 && this.t < at[at.length - 1][0] + 0.05; }

  /** A row of numbers with a second in front of each: what they are now. */
  private row(rows: readonly (readonly (number | undefined)[])[] | undefined, out: number[]): void {
    out[0] = out[1] = out[2] = 0; if (!rows?.length) return; const t = this.t; let i = -1; while (i < rows.length - 1 && rows[i + 1][0]! <= t) i++; const a = rows[i], b = rows[i + 1], u = b ? swing((t - (a?.[0] ?? 0)) / Math.max(1e-3, b[0]! - (a?.[0] ?? 0))) : 0;
    for (let k = 0; k < 3; k++) { const p = a?.[k + 1] ?? 0; out[k] = (p + ((b?.[k + 1] ?? (b ? 0 : p)) - p) * u) * swing(this.w); }
  }
  private readonly t3 = [0, 0, 0]; private readonly h3 = [0, 0, 0]; private readonly l3 = [0, 0, 0];
  get trunk(): readonly number[] { this.row(this.keys.trunk, this.t3); this.t3[0] -= tilts(this.t3[0]) * this.stood; return this.t3; }
  get head(): readonly number[] { this.row(this.keys.head, this.h3); return this.h3; }
  get low(): number { this.row(this.keys.low, this.l3); const l = this.l3[0]; return l + (Math.max(0, (l - KNEES) / (1 - KNEES)) - l) * this.stood; }
  /** Which side of the other one's back is meant: decided once. */ private readonly kept: { left?: number; right?: number } = {};
  /** How much of him stands on his feet, 0..1: the legs of somebody who walks or sits are left alone. */ private stood = 1;
  /** Whoever bows pushes his hips back and tilts them, or he would fall on his nose; and whoever goes into his knees a little does it over feet that stay flat. */
  pelvis(b: Body): void {
    const { P } = b.sk, z = b.proto.hip; this.stood = b.sitting ? 0 : clamp(1 - Math.hypot(b.forward, b.sideways) * 4, 0, 1) * clamp((P[1] / z - 0.6) / 0.2, 0, 1); if (this.stood < 0.01) return; this.row(this.keys.trunk, this.t3); const bow = Math.max(0, this.t3[0]), squats = this.low, w = this.stood;
    const tilt = tilts(bow) * RAD * w, far = Math.sin(bow * RAD) * 0.2 * z * w, down = Math.min(KNEES, this.l3[0]) * (1 - squats) * 0.5 * z * w; if (tilt < 0.002 && far < 0.001 && down < 0.001) return;
    tiltHips(b, tilt, far, down);
  }

  /** By how much each knee has gone up with its heel in this picture: x, y, z. */ private readonly knees = [new Float64Array(3), new Float64Array(3)]; private readonly n3 = [0, 0, 0]; private beat = 0;
  /** Heels that cannot keep still: the foot tips over its ball, and the leg goes along up to the hip. No two beats are equally high. */
  legs(b: Body, dt: number): void {
    if (!this.keys.heels) return; const { sk } = b, { P, Q } = sk; this.row(this.keys.heels, this.n3); this.beat += Math.min(dt, 0.1) * 2 * Math.PI * (4.6 + 0.4 * Math.sin(b.life * 0.7));
    LEGS.forEach(([a, k, f], i) => {
      const w = this.n3[i]!, up = this.knees[i]!, t = J[SIDES[i] + 'Toes']; up.fill(0); if (w < 0.004) return; for (let c = 0; c < 3; c++) up[c] = -P[k * 3 + c];
      const h = w * (b.proto.hip / 0.93) * (0.03 + 0.021 * (0.78 + 0.22 * Math.sin(b.life * 1.3 + i)) * Math.sin(this.beat + i * 2.2)), x = P[f * 3] - P[t * 3], y = P[f * 3 + 1] - P[t * 3 + 1], z = P[f * 3 + 2] - P[t * 3 + 2], flat = Math.hypot(x, z) || 1, tip = Math.asin(Math.min(0.7, h / flat)), c = Math.cos(tip), s = Math.sin(tip), back = flat * c - y * s, high = flat * s + y * c;
      axisAngle(g4, -z / flat, 0, x / flat, tip); for (let q = 0; q < 4; q++) h4[q] = Q[t * 4 + q]; qmul(e4, 0, g4, 0, Q, f * 4); sk.reach(a, k, f, P[t * 3] + (x / flat) * back, P[t * 3 + 1] + high, P[t * 3 + 2] + (z / flat) * back); sk.setQ(f, e4); sk.below(f); sk.setQ(t, h4); for (let q = 0; q < 3; q++) up[q] += P[k * 3 + q];
    });
  }
  /** A hand that lies on such a leg rides on it. */
  private rides(b: Body): void {
    const { P, Q } = b.sk, z = b.proto.hip / 0.93; for (const s of SIDES) { if (b.workers.some((o) => o.busy(s))) continue; const j = J[s + 'Hand']; LEGS.forEach(([a, k], i) => {
      if (this.n3[i]! < 0.004) return; const up = this.knees[i]!; axisOf(Q, j * 4, s === 'left' ? 0.085 : -0.085, -0.03, 0, a3); let along = 0, long = 0; for (let c = 0; c < 3; c++) { const l = P[k * 3 + c] - P[a * 3 + c]; along += (P[j * 3 + c] + a3[c] - P[a * 3 + c]) * l; long += l * l; } const u = clamp(along / long, 0, 1); let far = 0; for (let c = 0; c < 3; c++) far += (P[j * 3 + c] + a3[c] - P[a * 3 + c] - (P[k * 3 + c] - P[a * 3 + c]) * u) ** 2;
      const w = swing((0.17 * z - Math.sqrt(far)) / (0.05 * z)) * u; if (w < 0.01) return; for (let c = 0; c < 3; c++) at[c] = P[j * 3 + c] + up[c] * w; for (let c = 0; c < 4; c++) turn[c] = Q[j * 4 + c]; b.put(s, at, turn, NO_ELBOW, 0, 1); }); }
  }

  /** The right arm as it was a step ago: elbow, wrist, and how the hand is turned. The left one is laid first, and if it goes to the other elbow, wrist or hand it finds it there, not where it would hang without a gesture. */ private readonly was = new Float64Array(10); private seen = false;
  private notes(b: Body, trades: boolean): void { for (let k = 0; k < 10; k++) { const a = k < 6 ? b.sk.P : b.sk.Q, i = k < 3 ? J.rightLowerArm * 3 + k : k < 6 ? J.rightHand * 3 + k - 3 : J.rightHand * 4 + k - 6, x = a[i]; if (trades) a[i] = this.was[k]; this.was[k] = x; } }
  hands(b: Body, dt = 1 / 60): void {
    if (this.keys.heels) this.rides(b); const { left, right } = this.keys, both = !!left && !!right, trades = both && this.seen; if (left) { if (trades) this.notes(b, true); this.arm(b, 'left', left, dt); if (trades) this.notes(b, true); } if (right) this.arm(b, 'right', right, dt); if (both) { this.notes(b, false); this.seen = true; }
    for (const [from, to, s, often] of this.keys.taps ?? []) { const w = swing((this.t - from) / 0.25) * swing((to - this.t) / 0.25) * swing(this.w); if (w > 0.01) this.drums(b, s, (this.t - from) * often, w); }
    for (const [from, to, often] of this.keys.twiddles ?? []) { const w = swing((this.t - from) / 0.4) * swing((to - this.t) / 0.4) * swing(this.w); if (w > 0.01) this.twiddle(b, (this.t - from) * often, w); }
  }
  /** Each tip goes in a circle about the line from one hand to the other, and one is always where the other one was half a turn ago. */
  private twiddle(b: Body, turns: number, w: number): void {
    const { P } = b.sk; for (const s of SIDES) {
      const m = J[s + 'ThumbMetacarpal'], e = J[s + 'ThumbDistal'], x = P[e * 3] - P[m * 3], y = P[e * 3 + 1] - P[m * 3 + 1], z = P[e * 3 + 2] - P[m * 3 + 2], a = (turns + (s === 'left' ? 0 : 0.5)) * Math.PI * 2, up = Math.cos(a), on = Math.sin(a), i = y * on - z * up, j = -x * on, k = x * up, l = Math.hypot(i, j, k) || 1;
      axisAngle(e4, i / l, j / l, k / l, 0.34 * w); b.sk.turn(m, e4);
    }
  }
  /** The fingers of a hand come down one after the other, the little one first; then all are up again. */
  private drums(b: Body, s: Side, turns: number, w: number): void {
    axisOf(b.sk.Q, J[s + 'Hand'] * 4, 0, 0, s === 'left' ? 1 : -1, at); ['Little', 'Ring', 'Middle', 'Index'].forEach((f, i) => { const x = (((turns - i * 0.13) % 1) + 1) % 1, up = x < 0.3 ? 0 : swing((x - 0.3) / 0.45) * (1 - swing((x - 0.88) / 0.12)); if (up > 0.01) { axisAngle(e4, at[0], at[1], at[2], up * w * 0.55); b.sk.turn(J[s + f + 'Proximal'], e4); } });
  }
  /** Where hands of two are to meet, each one says where it was before that: they meet half-way between the two places. */
  private says(b: Body, s: Side, rows: readonly HandKey[], n: number): void {
    for (let k = n - 1; k >= 0; k--) { const p = rows[k][1]; if (p === null || (typeof p === 'string' && p.startsWith('their '))) continue; if (!lay(b, s, p, rows[k][2], rows[k][3], spare)) return; axisOf(spare.turn, 0, s === 'left' ? 0.085 : -0.085, -0.03, 0, a3); b.bare[s].set(spare.at[0] + a3[0], spare.at[1] + a3[1], spare.at[2] + a3[2]).multiply(size.set(...b.scale)).applyMatrix4(b.root.matrixWorld); return; }
  }
  private arm(b: Body, s: Side, rows: readonly HandKey[], dt: number): void {
    const t = this.t; let i = -1; while (i < rows.length - 1 && rows[i + 1][0] <= t) i++; for (const n of [i, i + 1]) if (n >= 0 && n < rows.length && typeof rows[n][1] === 'string' && MEETS.test(rows[n][1] as string)) { this.says(b, s, rows, n); break; } const from = rows[i], to = rows[i + 1], P = b.sk.P, Q = b.sk.Q, j = J[s + 'Hand'], z = b.proto.hip / 0.93;
    const has = (k: HandKey | undefined, out: Laid): boolean => { if (!k || k[1] === null) return false; if (typeof k[1] !== 'string' || !k[1].startsWith('their ')) return lay(b, s, k[1], k[2], k[3], out); held.kept = this.kept[s]; held.round = undefined; const there_ = !!this.mate && theirs(b, s, this.mate, k[1], k[2], held, k[3]); this.kept[s] = held.kept; if (!there_) return false; bring(b, held, s, out); return true; }, A = has(from, here), B = has(to, there); if (!A && !B) return;
    // Where the arm is by itself counts for "nowhere": it hangs, holds something, or swings as he walks.
    if (!A) { for (let k = 0; k < 3; k++) here.at[k] = P[j * 3 + k]; for (let k = 0; k < 4; k++) here.turn[k] = Q[j * 4 + k]; } if (!B) { for (let k = 0; k < 3; k++) there.at[k] = to ? P[j * 3 + k] : here.at[k]; for (let k = 0; k < 4; k++) there.turn[k] = to ? Q[j * 4 + k] : here.turn[k]; }
    const dx = there.at[0] - here.at[0], dy = there.at[1] - here.at[1], dz = there.at[2] - here.at[2], far = Math.hypot(dx, dy, dz), gap = to ? to[0] - (from?.[0] ?? 0) : 1, takes = clamp(0.26 + far * 0.62, 0.12, 0.85), T = Math.min(gap, takes), u = to ? swing((t - (to[0] - T)) / T) : 0;
    const yaw = facingOf(b), c = Math.cos(yaw), sn = Math.sin(yaw), f = s === 'left' ? 1 : -1, bow = 4 * u * (1 - u) * far * 0.16, ox = (c * f * 0.45 + sn) * bow, oz = (-sn * f * 0.45 + c) * bow; for (let k = 0; k < 3; k++) at[k] = here.at[k] + [dx, dy, dz][k] * u; at[0] += ox; at[2] += oz;
    if (A && !(u > 0)) { // has just come to rest there: a small swing on along the way it came, and after that the slow life of an arm that is held up
      const was = rows[i - 1], since = t - from![0]; if (since < 0.5) { const quick = clamp(0.35 - (from![0] - (was?.[0] ?? 0)) * 0.12, 0.05, 0.3), k = Math.exp(-since * 11) * Math.sin(since * 26) * 0.02 * quick * z * 3; at[1] += k; } const n = (b.life * 1.7 + (f > 0 ? 0 : 2)) % 628; at[0] += Math.sin(n) * 0.0022; at[1] += Math.sin(n * 0.73 + 1) * 0.003; at[2] += Math.sin(n * 1.31 + 2) * 0.0022;
    }
    let d = 0; for (let k = 0; k < 4; k++) d += here.turn[k] * there.turn[k]; let l = 0; for (let k = 0; k < 4; k++) { turn[k] = here.turn[k] * (1 - u) + there.turn[k] * (d < 0 ? -u : u); l += turn[k] * turn[k]; } l = Math.sqrt(l) || 1; for (let k = 0; k < 4; k++) turn[k] /= l;
    const pa = A ? 1 - u : 0, pb = B ? (to ? u : 0) : 0, w = clamp(pa + pb, 0, 1); for (let k = 0; k < 3; k++) pole[k] = here.elbow[k] * pa + there.elbow[k] * pb; b.put(s, at, turn, pole, w, swing(this.w)); if (!INSIDE.has(String(from?.[1])) && !INSIDE.has(String(to?.[1]))) keepOut(b, s, 'body', this.w * w, dt);
    if (A) b.curl(s, HAND[here.shape][2], (1 - u) * this.w); if (B) b.curl(s, HAND[there.shape][2], u * this.w);
  }
}

const others = new WeakMap<Keys, Keys>();
/** The same with the other hand. */
export function otherSide(k: Keys): Keys {
  let o = others.get(k); if (!o) others.set(k, (o = { ...k, right: k.left, left: k.right, trunk: k.trunk?.map(([t, f, s, u]) => [t, f, -(s ?? 0), -(u ?? 0)] as const), head: k.head?.map(([t, d, u, l]) => [t, d, -(u ?? 0), -(l ?? 0)] as const), heels: k.heels?.map(([t, l, r]) => [t, r ?? 0, l] as const) } as Keys)); return o;
}

/** Are these keys that can be played? Says what is wrong with them, and what to write instead. */
export function checkKeys(k: Keys, where: string): void {
  const no = (what: string, fix: string): never => fail(where, what, fix); if (!(k.seconds > 0)) no(`seconds is ${String(k.seconds)}`, 'say how long all of it takes: { seconds: 1.8, right: [...] }.'); if (!k.right && !k.left && !k.trunk && !k.head && !k.low && !k.heels) no('nothing moves', "give a hand its places: right: [[0.5, 'brow'], [1.5, null]].");
  for (const s of SIDES) for (const [i, q] of (k[s] ?? []).entries()) {
    if (!Array.isArray(q) || typeof q[0] !== 'number') no(`${s}[${i}] is ${JSON.stringify(q)}`, "write [second, place, shape]: [0.5, 'brow', 'flat'], or [1.5, null] to let the arm go."); if (i && q[0] < k[s]![i - 1]![0]) no(`${s}[${i}] comes before the one in front of it`, 'put the keys in the order of their seconds.'); const p = q[1];
    if (typeof p === 'string' ? !OWN.includes(p) : p !== null && !(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) no(`${s}[${i}]: there is no place "${String(p)}" on the body`, `${typeof p === 'string' && nearest(p, OWN).length ? `did you mean ${nearest(p, OWN).map((n) => `"${n}"`).join(' or ')}?` : `use one of ${OWN.join(' ')}`}, or [outwards, up, ahead] in arm's lengths from the shoulder.`); if (q[2] !== undefined && !(q[2] in HAND)) no(`${s}[${i}]: a hand cannot be "${String(q[2])}"`, `use one of ${Object.keys(HAND).join(' ')}.`);
  }
}
