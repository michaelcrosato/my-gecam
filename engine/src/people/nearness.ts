import type { Body } from './body.ts';
import type { Clip } from './clips.ts';
import { axisOf, JOINTS, Skeleton80 } from './rig.ts';

/** Where two people are at a second of a recording, in the room it was made in: metres to the left and ahead of where the first one stood when it began, and how far to the left they face, radians. */
export interface Spots { ax: number; az: number; ay: number; bx: number; bz: number; by: number }
const q4 = new Float32Array(JOINTS.length * 4), CELL = 0.05, TRUNK = JOINTS.map((n) => /^(hips|spine|chest|upperChest|neck|head|leftUpperLeg|rightUpperLeg|leftLowerLeg|rightLowerLeg)$/.test(n));
const HANDS = [JOINTS.indexOf('leftHand'), JOINTS.indexOf('rightHand')];
/** The surface of trunk, head and legs in the pose of a recording at a second, laid into the room: x, y, z ... */
function skin(b: Body, c: Clip, t: number, x: number, z: number, yaw: number): Float32Array {
  const sk = new Skeleton80(b.proto.rest), { P, J, W } = b.proto.far.shape, I = b.proto.inverse, n = P.length / 3, out = new Float32Array(n * 3), co = Math.cos(yaw), si = Math.sin(yaw), M = new Float32Array(JOINTS.length * 12), v = [0, 0, 0], [sx, sy] = b.scale; q4.fill(0); c.sample(t, 1, q4); sk.q.set(q4); sk.hips.fill(0); c.hips(t, 1, b.proto.hip, sk.hips); sk.solve();
  for (let j = 0; j < JOINTS.length; j++) for (let k = 0; k < 4; k++) { const e = j * 16 + k * 4; axisOf(sk.Q, j * 4, I[e]!, I[e + 1]!, I[e + 2]!, v as unknown as Float64Array); for (let i = 0; i < 3; i++) M[j * 12 + k * 3 + i] = v[i]! + (k === 3 ? sk.P[j * 3 + i]! : 0); }
  for (let i = 0; i < n; i++) { let X = 0, Y = 0, Z = 0, own = 0; for (let k = 0; k < 4; k++) { const w = W[i * 4 + k]!; if (!w) continue; const j = J[i * 4 + k]!, m = j * 12; if (TRUNK[j]) own += w; const a = P[i * 3]!, d = P[i * 3 + 1]!, e = P[i * 3 + 2]!; X += w * (M[m]! * a + M[m + 3]! * d + M[m + 6]! * e + M[m + 9]!); Y += w * (M[m + 1]! * a + M[m + 4]! * d + M[m + 7]! * e + M[m + 10]!); Z += w * (M[m + 2]! * a + M[m + 5]! * d + M[m + 8]! * e + M[m + 11]!); } if (own < 0.6) { out[i * 3 + 1] = -9; continue; } X *= sx; Z *= sx; out[i * 3] = x + X * co + Z * si; out[i * 3 + 1] = Y * sy; out[i * 3 + 2] = z - X * si + Z * co; }
  return out;
}
/** Which way somebody who lies there lies, from the hips to the head, in the room of his recording: radians to the left of its own ahead. */
export function lengthwise(b: Body, c: Clip, t: number, mirror: boolean): number {
  const sk = new Skeleton80(b.proto.rest), h = JOINTS.indexOf('neck') * 3; q4.fill(0); c.sample(t, 1, q4); sk.q.set(q4); sk.hips.fill(0); c.hips(t, 1, b.proto.hip, sk.hips); sk.solve(); return Math.atan2((sk.P[h]! - sk.P[0]!) * (mirror ? -1 : 1), sk.P[h + 2]! - sk.P[2]!);
}
/** How high both hands of somebody are over the ground he stands on, at a second of his recording, metres. */
export function handsUp(b: Body, c: Clip, t: number): number { const sk = new Skeleton80(b.proto.rest); q4.fill(0); c.sample(t, 1, q4); sk.q.set(q4); sk.hips.fill(0); c.hips(t, 1, b.proto.hip, sk.hips); sk.solve(); return ((sk.P[HANDS[0]! * 3 + 1]! + sk.P[HANDS[1]! * 3 + 1]!) / 2) * b.scale[1] - 0.03; }
/** How far the hands of the one are from the hands of the other at a second of the recordings, metres. */
export function between(a: Body, ca: Clip, b: Body, cb: Clip, q: Spots, t: number): number {
  const mid = (B: Body, c: Clip, x: number, z: number, yaw: number): [number, number] => { const sk = new Skeleton80(B.proto.rest), h = [0, 0]; q4.fill(0); c.sample(t, 1, q4); sk.q.set(q4); sk.hips.fill(0); c.hips(t, 1, B.proto.hip, sk.hips); sk.solve(); for (const s of HANDS) { h[0]! += (sk.P[s * 3]! * B.scale[0]) / 2; h[1]! += (sk.P[s * 3 + 2]! * B.scale[0]) / 2; } return [x + h[0]! * Math.cos(yaw) + h[1]! * Math.sin(yaw), z - h[0]! * Math.sin(yaw) + h[1]! * Math.cos(yaw)]; };
  const [x, z] = mid(a, ca, q.ax, q.az, q.ay), [u, v] = mid(b, cb, q.bx, q.bz, q.by); return Math.hypot(x - u, z - v);
}
/** By how much two people have to be further apart than recorded, metres, so that their bodies just touch at that second: people in recordings are slim, and nobody goes into the other one's coat. */
export function apart(a: Body, ca: Clip, b: Body, cb: Clip, q: Spots, t: number): number {
  const dx = q.bx - q.ax, dz = q.bz - q.az, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, far = new Map<number, number>(), deep: number[] = [], key = (x: number, y: number, z: number) => Math.round((x * uz - z * ux) / CELL) * 1000 + Math.round(y / CELL), A = skin(a, ca, t, q.ax, q.az, q.ay), B = skin(b, cb, t, q.bx, q.bz, q.by);
  for (let i = 0; i < A.length; i += 3) if (A[i + 1]! > -5) { const k = key(A[i]!, A[i + 1]!, A[i + 2]!), u = A[i]! * ux + A[i + 2]! * uz; if (!(far.get(k)! >= u)) far.set(k, u); } const near = new Map<number, number>(); for (let i = 0; i < B.length; i += 3) if (B[i + 1]! > -5) { const k = key(B[i]!, B[i + 1]!, B[i + 2]!), u = B[i]! * ux + B[i + 2]! * uz; if (!(near.get(k)! <= u)) near.set(k, u); }
  for (const [k, u] of far) { const v = near.get(k); if (v !== undefined) deep.push(u - v); } deep.sort((x, y) => y - x); return deep.length ? deep[Math.min(deep.length - 1, 3)]! : 0; // the deepest few places give way: cloth and flesh do
}
