import { Matrix4, Vector3 } from 'three/webgpu';
import type { Prototype } from './load.ts';
import { axisAngle, axisOf, J, JOINTS, PARENT, type Skeleton80 } from './rig.ts';

/** Parts of a body that may touch the ground. Everything else counts with the nearest of them towards the hips. */
const TRUNK = ['hips', 'spine', 'chest', 'upperChest'] as const, SIDES = ['left', 'right'] as const, PARTS = new Set([...TRUNK, 'head', ...SIDES.flatMap((s) => ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((n) => s + n))]);
/** Points of the skin that stick out furthest in 26 directions, for each part, in the space of its joint. */
type Hull = Record<string, Float32Array>;
const kept = new WeakMap<Prototype, Hull>(), DIRECTIONS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((d) => d.some(Boolean));
function hullOf(p: Prototype): Hull {
  let h = kept.get(p); if (h) return h; const { shape: s } = p.far, n = s.P.length / 3, own = JOINTS.map((_, i) => { let j = i; while (j > 0 && !PARTS.has(JOINTS[j])) j = PARENT[j]; return j; }), at = new Map<number, number[]>(), m = new Matrix4(), v = new Vector3();
  for (let i = 0; i < n; i++) { let k = 0; for (let c = 1; c < 4; c++) if (s.W[i * 4 + c] > s.W[i * 4 + k]) k = c; const j = own[s.J[i * 4 + k]]; let l = at.get(j); if (!l) at.set(j, (l = [])); v.fromArray(s.P, i * 3).applyMatrix4(m.fromArray(p.inverse, j * 16)); l.push(v.x, v.y, v.z); }
  h = {}; for (const [j, l] of at) { const best = new Set<number>(); for (const [x, y, z] of DIRECTIONS) { let far = -Infinity, k = 0; for (let i = 0; i < l.length; i += 3) { const d = l[i] * x + l[i + 1] * y + l[i + 2] * z; if (d > far) { far = d; k = i; } } best.add(k); } h[JOINTS[j]] = Float32Array.from([...best].flatMap((i) => [l[i], l[i + 1], l[i + 2]])); }
  kept.set(p, h); return h;
}
/** Flesh and cloth give way by so many metres under the weight. */
const SOFT = 0.014;
const low = new Float64Array(3), a3 = new Float64Array(3), e4 = new Float64Array(4);
/** Lowest point of a part as the body lies now, into `low`; its height. Of a round thing like a head it is the middle of all that is about as low: else it would be now on its left and now on its right, and the head would roll to and fro. */
function lowest(sk: Skeleton80, h: Hull, part: string): number { const pts = h[part], j = J[part], P = sk.P; let y = Infinity; if (!pts) { low[0] = P[j * 3]; low[1] = y = P[j * 3 + 1]; low[2] = P[j * 3 + 2]; return y; } for (let i = 0; i < pts.length; i += 3) { axisOf(sk.Q, j * 4, pts[i], pts[i + 1], pts[i + 2], a3); if (P[j * 3 + 1] + a3[1] < y) y = P[j * 3 + 1] + a3[1]; } let W = 0, x = 0, z = 0; for (let i = 0; i < pts.length; i += 3) { axisOf(sk.Q, j * 4, pts[i], pts[i + 1], pts[i + 2], a3); const w = 1 - (P[j * 3 + 1] + a3[1] - y) / 0.03; if (w <= 0) continue; W += w * w; x += w * w * a3[0]; z += w * w * a3[2]; } low[0] = P[j * 3] + x / W; low[1] = y; low[2] = P[j * 3 + 2] + z / W; return y; }
const soft = (x: number): number => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/** Turns a joint so that a point at x, z below it comes up by `up` metres, or down; by `most` radians at most. Leaves the turn in `e4`, says how far. */
function tip(sk: Skeleton80, j: number, x: number, z: number, up: number, most: number): number {
  const P = sk.P, vx = x - P[j * 3], vz = z - P[j * 3 + 2], r = Math.hypot(vx, vz); if (r < 0.03 || Math.abs(up) < 1e-4) return 0; const a = Math.max(-most, Math.min(most, Math.asin(Math.max(-0.95, Math.min(0.95, up / r))))) * soft((r - 0.03) / 0.09);
  axisAngle(e4, -vz / r, 0, vx / r, a); sk.turn(j, e4); return a;
}

/** 1 when the trunk lies flat, 0 when it is upright: whoever squats or sits on the ground does not lie. */
export function flatness(sk: Skeleton80): number { axisOf(sk.Q, J.upperChest * 4, 0, 1, 0, a3); const k = Math.max(0, Math.min(1, (0.72 - Math.abs(a3[1])) / 0.3)); return k * k * (3 - 2 * k); }
/** Seat and shoulders both lie on the ground: tips the trunk until they are as high as each other, or as far as a pack on the back allows. The legs keep their direction. */
export function level(sk: Skeleton80, p: Prototype, floor: (x: number, z: number) => number, k: number): void {
  const h = hullOf(p), seat = lowest(sk, h, 'hips') - floor(low[0], low[2]), up = Math.max(-0.12, Math.min(0.05, seat - (lowest(sk, h, 'upperChest') - floor(low[0], low[2])))), a = tip(sk, J.hips, low[0], low[2], up * k, 0.35);
  if (a) { e4[0] = -e4[0]; e4[1] = -e4[1]; e4[2] = -e4[2]; for (const s of SIDES) sk.turn(J[s + 'UpperLeg'], e4); }
}
/** How far back, belly or side are above the ground, whichever is nearest to it. `floor` gives its height at a point of the person's space. */
export function clearance(sk: Skeleton80, p: Prototype, floor: (x: number, z: number) => number): number { const h = hullOf(p); let gap = Infinity; for (const n of TRUNK) { const y = lowest(sk, h, n); gap = Math.min(gap, y - floor(low[0], low[2])); } return gap + SOFT; }
/** What has already sunk, and where the head rests: kept from step to step, or a hand would drop from the chest to the floor in one picture. All noughts for somebody who has only just come down. */
export const resting = (): Float64Array => new Float64Array(7);
/**
 * Whoever lies rests on back, belly or side: the head comes down after the trunk (`head`: how much of the way), elbow, hand, knee and heel that would be in the ground come
 * out of it, and arms that nothing holds up (`loose`) sink down beside the body or onto it. `k` is how flat he lies.
 */
export function settle(sk: Skeleton80, p: Prototype, floor: (x: number, z: number) => number, k: number, head: number, loose: number, kept: Float64Array, gain: number): void {
  const h = hullOf(p), P = sk.P, A = J.hips * 3, B = J.upperChest * 3; let y = 0, gap = 0; y = lowest(sk, h, 'head'); { const x = low[0] - P[J.head * 3], z = low[2] - P[J.head * 3 + 2], w = kept[6] ? gain : 1; kept[4] += (x - kept[4]) * w; kept[5] += (z - kept[5]) * w; kept[6] = 1; } for (const [j, most] of [[J.neck, 0.6], [J.head, 0.4]] as const) { y = lowest(sk, h, 'head'); const x = P[J.head * 3] + kept[4], z = P[J.head * 3 + 2] + kept[5]; gap = y - floor(x, z); tip(sk, j, x, z, -gap * k * (gap > 0 ? head : 1), most); }
  axisOf(sk.Q, J.chest * 4, 0, 0, 1, a3); const up = Math.min(1, Math.max(0, (a3[1] + 0.5) / 0.6)); // on his back or his side an arm may lie on him; on his belly it is under him
  /** Out of the ground at once, down to it slowly. */ const sunk = (i: number, up: number): number => { if (up < 0) return (kept[i] += (up - kept[i]) * gain); kept[i] = 0; return up; };
  /** What a point comes down to: the ground, or the body where it lies below. */
  const under = (x: number, z: number): number => { const ux = P[B] - P[A], uz = P[B + 2] - P[A + 2], t = Math.max(0, Math.min(1.25, ((x - P[A]) * ux + (z - P[A + 2]) * uz) / (ux * ux + uz * uz || 1))), on = up * soft((0.24 - Math.hypot(x - P[A] - ux * t, z - P[A + 2] - uz * t)) / 0.1), f = floor(x, z); return on > 0 ? f + (P[A + 1] + (P[B + 1] - P[A + 1]) * Math.min(1, t) + 0.13 - f) * on : f; };
  for (const s of SIDES) for (const [upper, lower, end, thick] of [['UpperArm', 'LowerArm', 'Hand', 0.045], ['UpperLeg', 'LowerLeg', 'Foot', 0.06]] as const) {
    const u = J[s + upper], l = J[s + lower], sinks = end === 'Hand' ? loose : 0; gap = P[l * 3 + 1] - thick - (sinks ? under : floor)(P[l * 3], P[l * 3 + 2]); if (gap < 0 || sinks) tip(sk, u, P[l * 3], P[l * 3 + 2], sinks ? sunk(s === 'left' ? 0 : 1, -gap * k * (gap < 0 ? 1 : sinks)) : -gap * k, 0.7);
    y = lowest(sk, h, s + end); gap = y - (sinks ? under : floor)(low[0], low[2]); if (gap < 0 || sinks) tip(sk, l, low[0], low[2], sinks ? sunk(s === 'left' ? 2 : 3, -gap * k * (gap < 0 ? 1 : sinks)) : -gap * k, 0.9);
  }
}
