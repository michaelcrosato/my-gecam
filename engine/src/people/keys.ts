import type { Body, Layer, Worker } from './body.ts';
import type { HandKey, Keys } from './moves/kinds.ts';
import { J } from './rig.ts';
import { fail, nearest } from '../core/errors.ts';
import { keepOut } from './skin.ts';
import { bring, facingOf, HAND, hold, type Laid, laid, lay, OWN, theirs } from './touch.ts';

type Side = 'left' | 'right';
/** There a hand is in the cloth, or lies where stance.ts has measured it. */
const INSIDE = new Set(['pocket', 'belt', 'hip', 'back', 'seam']);
const SIDES = ['left', 'right'] as const, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** The way a hand moves by itself: still, faster, still, with no jolt at either end. */
export const swing = (x: number): number => { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); };
const held = hold(), here = laid(), there = laid(), at = new Float64Array(3), turn = new Float64Array(4), pole = new Float64Array(3);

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
  leave(quick = false): void { const k = this.keys, end = k.round?.[1]; if (this.leaving && !quick) return; this.leaving = true; if (!quick && this.stays && end !== undefined && end < k.seconds) this.t = Math.max(this.t, end); else if (this.away === 0) this.away = quick ? 0.22 : 0.45; }
  /** Does this arm belong to it? Then nothing else gets it. Not before its hand is where it goes first, nor once it is on its way back: so a hand goes from the pocket to the nose and into the pocket again, and folded arms open only as far as they must. */
  busy(side: Side): boolean { const k = this.keys[side]; if (!k || this.w < 0.3) return false; const at = k.filter((q) => q[1] !== null); return at.length > 0 && this.t > at[0][0] - 0.1 && this.t < at[at.length - 1][0] + 0.05; }

  /** A row of numbers with a second in front of each: what they are now. */
  private row(rows: readonly (readonly (number | undefined)[])[] | undefined, out: number[]): void {
    out[0] = out[1] = out[2] = 0; if (!rows?.length) return; const t = this.t; let i = -1; while (i < rows.length - 1 && rows[i + 1][0]! <= t) i++; const a = rows[i], b = rows[i + 1], u = b ? swing((t - (a?.[0] ?? 0)) / Math.max(1e-3, b[0]! - (a?.[0] ?? 0))) : 0;
    for (let k = 0; k < 3; k++) { const p = a?.[k + 1] ?? 0; out[k] = (p + ((b?.[k + 1] ?? (b ? 0 : p)) - p) * u) * this.w; }
  }
  private readonly t3 = [0, 0, 0]; private readonly h3 = [0, 0, 0]; private readonly l3 = [0, 0, 0];
  get trunk(): readonly number[] { this.row(this.keys.trunk, this.t3); return this.t3; }
  get head(): readonly number[] { this.row(this.keys.head, this.h3); return this.h3; }
  get low(): number { this.row(this.keys.low, this.l3); return this.l3[0]; }

  hands(b: Body): void { for (const s of SIDES) if (this.keys[s]) this.arm(b, s, this.keys[s]!); }
  private arm(b: Body, s: Side, rows: readonly HandKey[]): void {
    const t = this.t; let i = -1; while (i < rows.length - 1 && rows[i + 1][0] <= t) i++; const from = rows[i], to = rows[i + 1], P = b.sk.P, Q = b.sk.Q, j = J[s + 'Hand'], z = b.proto.hip / 0.93;
    const has = (k: HandKey | undefined, out: Laid): boolean => { if (!k || k[1] === null) return false; if (typeof k[1] !== 'string' || !k[1].startsWith('their ')) return lay(b, s, k[1], k[2], k[3], out); if (!this.mate || !theirs(b, s, this.mate, k[1], k[2], held, k[3])) return false; bring(b, held, s, out); return true; }, A = has(from, here), B = has(to, there); if (!A && !B) return;
    // Where the arm is by itself counts for "nowhere": it hangs, holds something, or swings as he walks.
    if (!A) { for (let k = 0; k < 3; k++) here.at[k] = P[j * 3 + k]; for (let k = 0; k < 4; k++) here.turn[k] = Q[j * 4 + k]; } if (!B) { for (let k = 0; k < 3; k++) there.at[k] = to ? P[j * 3 + k] : here.at[k]; for (let k = 0; k < 4; k++) there.turn[k] = to ? Q[j * 4 + k] : here.turn[k]; }
    const dx = there.at[0] - here.at[0], dy = there.at[1] - here.at[1], dz = there.at[2] - here.at[2], far = Math.hypot(dx, dy, dz), gap = to ? to[0] - (from?.[0] ?? 0) : 1, takes = clamp(0.26 + far * 0.62, 0.12, 0.85), T = Math.min(gap, takes), u = to ? swing((t - (to[0] - T)) / T) : 0;
    const yaw = facingOf(b), c = Math.cos(yaw), sn = Math.sin(yaw), f = s === 'left' ? 1 : -1, bow = 4 * u * (1 - u) * far * 0.16, ox = (c * f * 0.45 + sn) * bow, oz = (-sn * f * 0.45 + c) * bow; for (let k = 0; k < 3; k++) at[k] = here.at[k] + [dx, dy, dz][k] * u; at[0] += ox; at[2] += oz;
    if (A && !(u > 0)) { // has just come to rest there: a small swing on along the way it came, and after that the slow life of an arm that is held up
      const was = rows[i - 1], since = t - from![0]; if (since < 0.5) { const quick = clamp(0.35 - (from![0] - (was?.[0] ?? 0)) * 0.12, 0.05, 0.3), k = Math.exp(-since * 11) * Math.sin(since * 26) * 0.02 * quick * z * 3; at[1] += k; } const n = (b.life * 1.7 + (f > 0 ? 0 : 2)) % 628; at[0] += Math.sin(n) * 0.0022; at[1] += Math.sin(n * 0.73 + 1) * 0.003; at[2] += Math.sin(n * 1.31 + 2) * 0.0022;
    }
    let d = 0; for (let k = 0; k < 4; k++) d += here.turn[k] * there.turn[k]; let l = 0; for (let k = 0; k < 4; k++) { turn[k] = here.turn[k] * (1 - u) + there.turn[k] * (d < 0 ? -u : u); l += turn[k] * turn[k]; } l = Math.sqrt(l) || 1; for (let k = 0; k < 4; k++) turn[k] /= l;
    const pa = A ? 1 - u : 0, pb = B ? (to ? u : 0) : 0, w = clamp(pa + pb, 0, 1); for (let k = 0; k < 3; k++) pole[k] = here.elbow[k] * pa + there.elbow[k] * pb; b.put(s, at, turn, pole, w, this.w); if (!INSIDE.has(String(from?.[1])) && !INSIDE.has(String(to?.[1]))) keepOut(b, s, 'body', this.w * w);
    if (A) b.curl(s, HAND[here.shape][2], (1 - u) * this.w); if (B) b.curl(s, HAND[there.shape][2], u * this.w);
  }
}

const others = new WeakMap<Keys, Keys>();
/** The same with the other hand. */
export function otherSide(k: Keys): Keys {
  let o = others.get(k); if (!o) others.set(k, (o = { ...k, right: k.left, left: k.right, trunk: k.trunk?.map(([t, f, s, u]) => [t, f, -(s ?? 0), -(u ?? 0)] as const), head: k.head?.map(([t, d, u, l]) => [t, d, -(u ?? 0), -(l ?? 0)] as const) } as Keys)); return o;
}

/** Are these keys that can be played? Says what is wrong with them, and what to write instead. */
export function checkKeys(k: Keys, where: string): void {
  const no = (what: string, fix: string): never => fail(where, what, fix); if (!(k.seconds > 0)) no(`seconds is ${String(k.seconds)}`, 'say how long all of it takes: { seconds: 1.8, right: [...] }.'); if (!k.right && !k.left && !k.trunk && !k.head && !k.low) no('nothing moves', "give a hand its places: right: [[0.5, 'brow'], [1.5, null]].");
  for (const s of SIDES) for (const [i, q] of (k[s] ?? []).entries()) {
    if (!Array.isArray(q) || typeof q[0] !== 'number') no(`${s}[${i}] is ${JSON.stringify(q)}`, "write [second, place, shape]: [0.5, 'brow', 'flat'], or [1.5, null] to let the arm go."); if (i && q[0] < k[s]![i - 1]![0]) no(`${s}[${i}] comes before the one in front of it`, 'put the keys in the order of their seconds.'); const p = q[1];
    if (typeof p === 'string' ? !OWN.includes(p) : p !== null && !(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) no(`${s}[${i}]: there is no place "${String(p)}" on the body`, `${typeof p === 'string' && nearest(p, OWN).length ? `did you mean ${nearest(p, OWN).map((n) => `"${n}"`).join(' or ')}?` : `use one of ${OWN.join(' ')}`}, or [outwards, up, ahead] in arm's lengths from the shoulder.`); if (q[2] !== undefined && !(q[2] in HAND)) no(`${s}[${i}]: a hand cannot be "${String(q[2])}"`, `use one of ${Object.keys(HAND).join(' ')}.`);
  }
}
