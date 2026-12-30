import { Quaternion, Vector3 } from 'three/webgpu';
import type { Body } from './body.ts';
import type { HandKey, Shape, Spot, Turn } from './moves/kinds.ts';
import { axisOf, J } from './rig.ts';

/**
 * Hands that touch something: a brow, a door handle, somebody's shoulder. Everything here says where a hand has to be and how it is turned so that the right part of it lies there, for a body of any size; Body.put bends the arm.
 */
type Side = 'left' | 'right';
export type V3 = Float64Array;
/** A hand where it belongs, in the person's own space: the wrist, how the hand is turned, and which way the elbow goes, seen from the shoulder. */
export interface Laid { /** Only moved onto the skin: turned, bent and closed as recorded. */ own?: boolean; readonly at: V3; readonly turn: Float64Array; readonly elbow: V3; shape: Shape; /** Stays where it is: only its fingers close. */ free?: boolean }
export const laid = (): Laid => ({ at: new Float64Array(3), turn: new Float64Array(4), elbow: new Float64Array(3), shape: 'flat' });
/** From the wrist to what touches: along the fingers, and out of the palm; metres on a hand of somebody 1.80 m tall. And how the fingers close (CURL in body.ts). */
export const HAND: Record<Shape, readonly [along: number, off: number, curl: string]> = {
  open: [0.085, 0.03, 'open'], flat: [0.09, 0.026, 'palm'], rest: [0.158, 0.004, 'rest'], tips: [0.166, 0.004, 'palm'], fist: [0.078, 0.03, 'fist'], point: [0.182, 0.004, 'point'], tube: [0.085, 0.036, 'tube'], bar: [0.085, 0.036, 'tube'],
  hook: [0.102, 0.045, 'hook'], pull: [0.115, 0.036, 'hook'], shake: [0.088, 0.02, 'shake'], pinch: [0.135, 0.04, 'pinch'], tip: [0, 0, 'flat'], thumb: [0.078, 0.03, 'thumb'], knob: [0.1, 0.042, 'knob'],
  five: [0.085, 0.03, 'five'], two: [0.182, 0.004, 'two'], three: [0.182, 0.004, 'three'], four: [0.17, 0.004, 'four'], quote: [0.15, 0.02, 'quote'], okay: [0.11, 0.045, 'okay'], call: [0.1, 0.03, 'call'], bit: [0.13, 0.05, 'bit'], bunch: [0.13, 0.065, 'bunch'], beak: [0.11, 0.075, 'beak'], jaw: [0.14, 0.055, 'jaw'], along: [0.085, 0.03, 'rest'], claw: [0.12, 0.03, 'claw'], ell: [0.182, 0.004, 'ell'], crossed: [0.182, 0.004, 'crossed'], // signs: FINE in body.ts
};
type T3 = readonly [number, number, number];
/** A place on the body: at which joint, how far from it; where fingers and palm of the hand that lies there point; which way the elbow goes. All as [outwards to the side of that hand, up, ahead], in the axes of the joint; the elbow in those of the chest. */
interface Mark { j: string; at: T3; fingers: T3; palm: T3; elbow: T3; shape: Shape }
const MARKS: Record<string, Mark> = {
  brow: { j: 'head', at: [0.05, 0.118, 0.094], fingers: [-0.74, 0.6, 0.18], palm: [-0.1, -0.62, 0.55], elbow: [1, -0.02, 0.12], shape: 'tips' }, // a salute
  visor: { j: 'head', at: [0.01, 0.128, 0.118], fingers: [-0.96, 0.14, 0.12], palm: [0, -1, -0.12], elbow: [0.85, -0.3, 0.45], shape: 'flat' }, // against the sun
  eyes: { j: 'head', at: [0.04, 0.09, 0.105], fingers: [-0.55, 0.8, 0.05], palm: [-0.2, 0, -1], elbow: [0.45, -0.75, 0.4], shape: 'flat' },
  crown: { j: 'head', at: [0.02, 0.2, 0.0], fingers: [-0.75, 0.12, 0.4], palm: [-0.05, -1, 0], elbow: [0.9, 0.45, 0.1], shape: 'flat' },
  temple: { j: 'head', at: [0.082, 0.105, 0.045], fingers: [-0.35, 0.9, 0.05], palm: [-1, 0, 0], elbow: [0.75, -0.4, 0.35], shape: 'rest' },
  ear: { j: 'head', at: [0.092, 0.05, -0.002], fingers: [-0.2, 0.92, -0.2], palm: [-1, -0.1, 0.1], elbow: [0.62, -0.55, 0.35], shape: 'flat' },
  cheek: { j: 'head', at: [0.066, 0.02, 0.07], fingers: [-0.1, 0.95, -0.15], palm: [-0.8, 0, -0.6], elbow: [0.35, -0.85, 0.4], shape: 'flat' },
  nose: { j: 'head', at: [0.004, 0.045, 0.125], fingers: [-0.42, 0.72, -0.35], palm: [-0.55, -0.3, -0.75], elbow: [0.4, -0.75, 0.25], shape: 'rest' },
  lips: { j: 'head', at: [0.002, 0.018, 0.118], fingers: [-0.06, 1, -0.02], palm: [-0.95, 0, -0.3], elbow: [0.32, -0.85, 0.35], shape: 'point' }, // hush: the first finger upright before them
  mouth: { j: 'head', at: [0.045, 0.01, 0.118], fingers: [-0.1, 0.85, 0.35], palm: [-0.75, 0, -0.65], elbow: [0.5, -0.65, 0.5], shape: 'flat' }, // one of two hands that make a trumpet, or a yawn
  chin: { j: 'head', at: [0.006, -0.034, 0.1], fingers: [-0.45, 0.66, -0.35], palm: [-0.35, 0.05, -0.85], elbow: [0.25, -0.9, 0.3], shape: 'hook' },
  nape: { j: 'head', at: [0.026, -0.005, -0.082], fingers: [-0.62, 0.3, -0.5], palm: [-0.4, -0.2, 0.85], elbow: [0.85, 0.35, 0.3], shape: 'rest' },
  throat: { j: 'neck', at: [0.0, 0.0, 0.075], fingers: [-0.85, 0.35, 0.05], palm: [0, 0, -1], elbow: [0.6, -0.6, 0.2], shape: 'flat' },
  heart: { j: 'upperChest', at: [-0.045, 0.03, 0.125], fingers: [-0.93, 0.28, 0.05], palm: [0, 0, -1], elbow: [0.62, -0.75, 0.1], shape: 'flat' },
  belly: { j: 'spine', at: [0.01, 0.0, 0.15], fingers: [-0.95, -0.05, 0.05], palm: [0, 0, -1], elbow: [0.65, -0.6, -0.1], shape: 'flat' },
};
/** Hands on belt, hip, pocket and back lie where stance.ts has measured the clothes. */
const RESTING = new Set(['belt', 'hip', 'pocket', 'back', 'seam']);

const F = new Float64Array(3), P = new Float64Array(3), a3 = new Float64Array(3), b3 = new Float64Array(3), c3 = new Float64Array(3), d3 = new Float64Array(3), Q1 = new Quaternion(), va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3();
const norm = (v: V3): number => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return l; };
/** How a hand is turned whose fingers go along `f` and whose palm faces `p`, as far as that goes together: the fingers count. */
export function turned(out: Float64Array, f: V3, p: V3, side: Side): void {
  const k = side === 'left' ? 1 : -1; norm(f); const d = f[0] * p[0] + f[1] * p[1] + f[2] * p[2]; for (let i = 0; i < 3; i++) p[i] -= f[i] * d; if (norm(p) < 1e-4) { p[0] = 0; p[1] = f[2]; p[2] = -f[1]; norm(p); }
  // The hand's own axes: X from the wrist to the fingers on the left hand and back on the right, Y out of the back of the hand.
  const xx = f[0] * k, xy = f[1] * k, xz = f[2] * k, yx = -p[0], yy = -p[1], yz = -p[2], zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, t = xx + yy + zz;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; out[3] = s / 4; out[0] = (yz - zy) / s; out[1] = (zx - xz) / s; out[2] = (xy - yx) / s; } else if (xx > yy && xx > zz) { const s = Math.sqrt(1 + xx - yy - zz) * 2; out[3] = (yz - zy) / s; out[0] = s / 4; out[1] = (yx + xy) / s; out[2] = (zx + xz) / s; }
  else if (yy > zz) { const s = Math.sqrt(1 + yy - xx - zz) * 2; out[3] = (zx - xz) / s; out[0] = (yx + xy) / s; out[1] = s / 4; out[2] = (zy + yz) / s; } else { const s = Math.sqrt(1 + zz - xx - yy) * 2; out[3] = (xy - yx) / s; out[0] = (zx + xz) / s; out[1] = (zy + yz) / s; out[2] = s / 4; }
}
/** Puts the hand so that what of it touches (by its shape) lies at `at`: from there back to the wrist. `f` and `p` have been made square by `turned`. */
function back(out: Laid, at: V3, f: V3, p: V3, size: number): void { const [along, off] = HAND[out.shape]; for (let i = 0; i < 3; i++) out.at[i] = at[i] - (f[i] * along + p[i] * off) * size; }

/** The axes of a joint in the person's space: outwards to the side of this hand, up, ahead. */
function mixed(b: Body, j: number, side: Side, v: T3, out: V3): V3 {
  const Q = b.sk.Q, k = side === 'left' ? 1 : -1; axisOf(Q, j * 4, v[0] * k, v[1], v[2], out); return out;
}
/** Which way the chest faces along the ground: what is before somebody stays before him when he bows. */
export const facingOf = (b: Body): number => { axisOf(b.sk.Q, J.upperChest * 4, 0, 0, 1, d3); axisOf(b.sk.Q, J.hips * 4, 0, 0, 1, c3); return Math.atan2(d3[0] + c3[0] * 0.4, d3[2] + c3[2] * 0.4); };
export const sizeOf = (b: Body): number => b.proto.hip / 0.93;
const armOf = (b: Body, side: Side): number => { const s = b.sk.rest, e = J[side + 'LowerArm'] * 3, h = J[side + 'Hand'] * 3; return Math.hypot(s[e], s[e + 1], s[e + 2]) + Math.hypot(s[h], s[h + 1], s[h + 2]); };
/** The same as `mixed`, but level: outwards, up, ahead of the chest as it stands over the ground. */
function level(yaw: number, side: Side, v: T3, out: V3): V3 { const k = (side === 'left' ? 1 : -1) * v[0], c = Math.cos(yaw), s = Math.sin(yaw); out[0] = k * c + v[2] * s; out[1] = v[1]; out[2] = -k * s + v[2] * c; return out; }

/** Where a hand goes for a place on his own body, or before it. False: no such place. */
export function lay(b: Body, side: Side, spot: Spot, shape: Shape | undefined, turn: HandKey[3], out: Laid): boolean {
  const z = sizeOf(b), sk = b.sk, o: Side = side === 'left' ? 'right' : 'left'; let f: T3, p: T3, e: T3, j = J.upperChest, flat = false;
  if (typeof spot !== 'string') { // before him, in arm's lengths from the shoulder
    const L = armOf(b, side), yaw = facingOf(b), u = J[side + 'UpperArm'] * 3; level(yaw, side, [spot[0] * L, spot[1] * L, spot[2] * L], P); for (let i = 0; i < 3; i++) P[i] += sk.P[u + i]; out.shape = shape ?? 'rest'; f = [spot[0] * 0.35, spot[1] * 0.6 + 0.12, Math.max(0.15, spot[2])]; p = [-0.25, -1, 0.1]; e = [0.5, -0.8, -0.1]; flat = true;
  } else if (RESTING.has(spot)) { b.stance.lie(b, side, spot as 'belt', out); if (!turn?.fingers && !turn?.palm) { if (turn?.off) { level(facingOf(b), side, turn.off, a3); for (let i = 0; i < 3; i++) out.at[i] += a3[i] * z; } if (turn?.elbow) level(facingOf(b), side, turn.elbow, out.elbow); if (shape) out.shape = shape; return true; } f = [0, -1, 0]; p = [-1, 0, 0]; e = [0.5, -0.5, -0.3]; for (let i = 0; i < 3; i++) P[i] = out.at[i]; out.shape = shape ?? out.shape; }
  else if (spot in MARKS) { const m = MARKS[spot]; j = J[m.j]; mixed(b, j, side, m.at, P); for (let i = 0; i < 3; i++) P[i] = sk.P[j * 3 + i] + P[i] * z; ({ fingers: f, palm: p, elbow: e } = m); out.shape = shape ?? m.shape; }
  else if (spot === 'shoulder') { const u = J[o + 'UpperArm'] * 3; mixed(b, J.upperChest, side, [0.02, 0.05, 0.035], P); for (let i = 0; i < 3; i++) P[i] = sk.P[u + i] + P[i] * z; f = [-0.8, 0.35, -0.35]; p = [0.1, -0.7, -0.7]; e = [0.12, -0.62, 0.72]; out.shape = shape ?? 'flat'; }
  else if (spot === 'elbow' || spot === 'wrist' || spot === 'hand') { const u = J[o + (spot === 'elbow' ? 'LowerArm' : 'Hand')] * 3; for (let i = 0; i < 3; i++) P[i] = sk.P[u + i]; if (spot === 'hand') { axisOf(sk.Q, J[o + 'Hand'] * 4, (o === 'left' ? 1 : -1) * 0.09, -0.02, 0, a3); for (let i = 0; i < 3; i++) P[i] += a3[i] * z; } f = [-0.85, 0.2, 0.25]; p = [0, -0.25, -0.9]; e = [0.35, -0.8, 0.15]; out.shape = shape ?? (spot === 'hand' ? 'flat' : 'tube'); }
  else if (spot === 'shoe') { // the laces of the foot that stands in front, a hand on either side
    const l = J.leftFoot * 3, r = J.rightFoot * 3, yaw = facingOf(b), c = Math.cos(yaw), n = Math.sin(yaw), front = (i: number): number => sk.P[i] * n + sk.P[i + 2] * c, u = front(l) > front(r) ? l : r; axisOf(sk.Q, (u / 3) * 4, 0, 0.02, 0.085, a3); for (let i = 0; i < 3; i++) P[i] = sk.P[u + i] + a3[i] * z; f = [-0.4, -0.72, 0.5]; p = [-0.62, -0.35, -0.6]; e = [0.8, -0.2, 0.1]; flat = true; out.shape = shape ?? 'pinch'; level(yaw, side, [0.03, 0, 0], a3); for (let i = 0; i < 3; i++) P[i] += a3[i] * z;
  } else if (spot === 'thigh' || spot === 'knee') { const u = J[side + 'UpperLeg'] * 3, l = J[side + 'LowerLeg'] * 3, k = spot === 'knee' ? 0.97 : 0.55; axisOf(sk.Q, J[side + 'UpperLeg'] * 4, 0, 0, 1, a3); for (let i = 0; i < 3; i++) { P[i] = sk.P[u + i] + (sk.P[l + i] - sk.P[u + i]) * k + a3[i] * 0.085 * z; F[i] = sk.P[l + i] - sk.P[u + i]; } norm(F); const q = a3; b3[0] = -q[0]; b3[1] = -q[1]; b3[2] = -q[2]; out.shape = shape ?? 'flat'; turned(out.turn, F, b3, side); back(out, P, F, b3, z); level(facingOf(b), side, [0.7, -0.35, -0.45], out.elbow); return true; }
  else if (spot === 'rim' || spot === 'hub') { // of a steering wheel, if he sits at one: its axis comes towards him
    const d = b.wheel?.disc; if (!d) return false; const yaw = facingOf(b), k = side === 'left' ? 1 : -1, c = va.copy(d.at).applyMatrix4(b.back), n = vb.copy(d.axis).transformDirection(b.back); if (n.z > 0) n.negate(); const u = vc.set(0, 1, 0).addScaledVector(n, -n.y).normalize(), out_ = vd.crossVectors(n, u).multiplyScalar(k), top = spot === 'rim', A = 0.9 /* radians above a quarter to three */, rx = top ? Math.cos(A) : 0, ry = top ? Math.sin(A) : 0, r = d.radius + 0.006;
    for (let i = 0; i < 3; i++) { const o = out_.getComponent(i), w = u.getComponent(i), m = n.getComponent(i), rad = o * rx + w * ry; P[i] = c.getComponent(i) + (top ? rad * r + m * 0.01 : m * 0.05); F[i] = top ? -m * 0.85 - rad * 0.3 - o * 0.25 : w * 0.9 + o * 0.2; b3[i] = top ? -rad : -m; }
    out.shape = shape ?? (top ? 'rest' : 'flat'); if (turn?.fingers) level(yaw, side, turn.fingers, F); if (turn?.palm) level(yaw, side, turn.palm, b3); level(yaw, side, turn?.elbow ?? [0.7, -0.6, -0.15], out.elbow); if (turn?.off) { level(yaw, side, turn.off, a3); for (let i = 0; i < 3; i++) P[i] += a3[i] * z; } turned(out.turn, F, b3, side); back(out, P, F, b3, z); return true;
  } else return false;
  if (turn?.fingers) f = turn.fingers; if (turn?.palm) p = turn.palm; if (turn?.elbow) e = turn.elbow; const yaw = facingOf(b);
  if (flat || turn?.fingers) level(yaw, side, f, F); else mixed(b, j, side, f, F); if (flat || turn?.palm) level(yaw, side, p, b3); else mixed(b, j, side, p, b3); level(yaw, side, e, out.elbow);
  if (turn?.off) { level(yaw, side, turn.off, a3); for (let i = 0; i < 3; i++) P[i] += a3[i] * z; } turned(out.turn, F, b3, side); back(out, P, F, b3, z); return true;
}

/** Something in the world for a hand: a place, and if it matters where the fingers go, which way the palm faces and where the elbow. */
export interface Hold { readonly at: Vector3; readonly fingers: Vector3; readonly palm: Vector3; readonly elbow: Vector3; /** False: as the recording has it. */ turns: boolean; shape: Shape; /** What was decided when the hand set off: 1 or -1; and from which side it holds a limb. */ kept?: number; round?: Vector3 }
export const hold = (): Hold => ({ at: new Vector3(), fingers: new Vector3(0, 0, 1), palm: new Vector3(0, -1, 0), elbow: new Vector3(), turns: true, shape: 'flat' });
/** From the world into the person's own space. */
export function bring(b: Body, h: Hold, side: Side, out: Laid): void {
  const back4 = b.back, z = sizeOf(b); va.copy(h.at).applyMatrix4(back4); P[0] = va.x; P[1] = va.y; P[2] = va.z; out.shape = h.shape;
  if (h.turns) { va.copy(h.fingers).transformDirection(back4); vb.copy(h.palm).transformDirection(back4); F[0] = va.x; F[1] = va.y; F[2] = va.z; b3[0] = vb.x; b3[1] = vb.y; b3[2] = vb.z; turned(out.turn, F, b3, side); }
  else { const k = J[side + 'Hand'] * 4, Q = b.sk.Q; for (let i = 0; i < 4; i++) out.turn[i] = Q[k + i]; axisOf(Q, k, side === 'left' ? 1 : -1, 0, 0, F); axisOf(Q, k, 0, -1, 0, b3); }
  back(out, P, F, b3, z); if (h.elbow.lengthSq() > 0.01) { va.copy(h.elbow).transformDirection(back4); out.elbow[0] = va.x; out.elbow[1] = va.y; out.elbow[2] = va.z; } else level(facingOf(b), side, [0.45, -0.85, -0.05], out.elbow);
}

/**
 * A place on somebody else, for a hand of mine, in the world. `mate`: which of his hands comes towards mine, if both go there: they meet half-way. Hands lie as they do between people: on a shoulder from above, round a wrist, flat on a back.
 */
export function theirs(me: Body, my: Side, them: Body, name: string, shape: Shape | undefined, out: Hold, turn?: Turn): boolean { const there = onThem(me, my, them, name, shape, out, turn?.off); if (shape === 'fist' || shape === 'point') out.turns = false; /* knuckles and a finger go there as they come */ if (there && turn) wished(me, my, out, turn, name); return there; }
function onThem(me: Body, my: Side, them: Body, name: string, shape: Shape | undefined, out: Hold, slide?: readonly number[]): boolean {
  const m = /^their (?:(left|right) )?([\w ]+)$/.exec(name); if (!m) return false; const what = m[2], s = (m[1] ?? 'right') as Side, at = (j: string, v: Vector3) => them.jointAt(J[j], v), up = 1; me.jointAt(J[my + 'UpperArm'], va);
  them.axis(J.upperChest, 0, 0, 1, vb); const ahead = vb.setY(0).normalize(), left = vc.set(ahead.z, 0, -ahead.x), k = s === 'left' ? 1 : -1, z = sizeOf(them); out.turns = true; out.elbow.set(0, 0, 0); out.shape = shape ?? 'flat';
  const toward = (p: Vector3) => vd.set(p.x - va.x, 0, p.z - va.z).normalize();
  if (what === 'hand') { // palm to palm, half-way between where the recordings have them
    const p = them.bare[s], q = me.bare[my]; out.at.addVectors(p, q).multiplyScalar(0.5); toward(out.at); const n = my === 'left' ? -1 : 1; out.shape = shape ?? 'shake';
    if (out.shape === 'open' || out.shape === 'flat') { out.fingers.set(vd.x * 0.12, 1, vd.z * 0.12); out.palm.copy(vd); out.at.addScaledVector(vd, -0.012); return true; } // high five
    if (shape === 'pinch' || shape === 'rest' || shape === 'pull') { vb.subVectors(q, p); const l = vb.length() || 1; out.at.addScaledVector(vb, 0.05 / l); out.turns = false; return true; } // a thing goes from one to the other: a hand's breadth stays between them, and both keep it as they hold it
    if (out.shape === 'hook') { vb.subVectors(q, p); const l = vb.length() || 1; out.at.addScaledVector(vb, 0.016 / l); out.turns = false; return true; } // dancers: fingers hooked into each other, each hand turned as it was recorded, high over her head or low between them
    if (out.shape === 'tube') { out.fingers.set(vd.x * 0.25, -1, vd.z * 0.25); out.palm.set(p.x - q.x, 0, p.z - q.z); if (out.palm.lengthSq() < 1e-4) out.palm.set(vd.z * n, 0, -vd.x * n); out.palm.normalize(); return true; } // hand in hand
    out.fingers.set(vd.x, 0.06, vd.z); out.palm.set(vd.z * n, -0.12, -vd.x * n); out.at.addScaledVector(out.palm, -0.012); return true; // a handshake: thumbs up, palms upright against each other
  }
  if (what === 'shoulder') { at(s + 'UpperArm', out.at); out.at.y += 0.062 * z; out.at.addScaledVector(left, -k * 0.025); toward(out.at); out.fingers.set(vd.x, -0.12, vd.z); out.palm.set(vd.x * 0.2, -1, vd.z * 0.2); return true; }
  if (what === 'arm') { at(s + 'UpperArm', out.at).lerp(at(s + 'LowerArm', va), 0.5).addScaledVector(left, k * 0.055 * z); me.jointAt(J[my + 'UpperArm'], va); toward(out.at); out.fingers.set(vd.x * 0.8, 0.45, vd.z * 0.8); out.palm.copy(left).multiplyScalar(-k); return true; }
  if (what === 'elbow' || what === 'forearm' || what === 'wrist' || what === 'ankle' || what === 'upper arm') { // a hand round a limb, from the side where he stands
    const [a, b, u] = what === 'ankle' ? [s + 'LowerLeg', s + 'Foot', 0.88] : what === 'upper arm' ? [s + 'UpperArm', s + 'LowerArm', 0.62] : [s + 'LowerArm', s + 'Hand', what === 'elbow' ? 0.06 : what === 'forearm' ? 0.5 : 0.9]; at(a as string, out.at); at(b as string, out.elbow); const ax = out.fingers.subVectors(out.elbow, out.at); out.at.addScaledVector(ax, u as number); ax.normalize(); out.elbow.set(0, 0, 0);
    vd.subVectors(out.at, va); vd.addScaledVector(ax, -vd.dot(ax)); { const sure = Math.min(1, vd.length() / 0.14); vd.normalize(); if (out.round) { out.round.addScaledVector(ax, -out.round.dot(ax)).normalize(); vd.multiplyScalar(0.1 * sure).add(out.round).normalize(); out.round.copy(vd); } else out.round = vd.clone(); } out.palm.copy(vd); out.at.addScaledVector(vd, -(what === 'wrist' ? 0.028 : what === 'upper arm' ? 0.055 : 0.038) * z); out.fingers.crossVectors(ax, vd).multiplyScalar(my === 'left' ? -1 : 1); out.kept ??= out.fingers.y < -0.35 && Math.abs(ax.y) < 0.8 ? -1 : 1; out.fingers.multiplyScalar(out.kept); out.shape = shape ?? 'tube'; return true;
  }
  // On his trunk hands lie on the clothes, a coat and a belly included. `off` in a record goes along the cloth: outwards to the side of that hand, and up.
  const n = my === 'right' ? 1 : -1, cloth = (y: number, deg: number): void => { const W = them.root.children[0]!.matrixWorld; them.stance.cloth(them, y * z, deg, a3, b3); out.at.set(a3[0]!, a3[1]!, a3[2]!).applyMatrix4(W); out.palm.set(-b3[0]!, -b3[1]!, -b3[2]!).transformDirection(W); };
  if (what === 'back' || what === 'waist') { // round him: the hand lies flat behind him, its fingers across to his other side
    at('chest', out.at); const M = me.root.position, side = (M.x - out.at.x) * left.x + (M.z - out.at.z) * left.z, fore = (M.x - out.at.x) * ahead.x + (M.z - out.at.z) * ahead.z, alike = me.axis(J.hips, 0, 0, 1, vd).dot(ahead), f = (out.kept ??= alike < -0.25 ? n : fore < -0.22 && Math.abs(side) < 0.25 ? -n : Math.sign(side) || 1); /* face to face the right arm goes round his left side, from behind round his right one, and from beside him it comes from where one stands */ cloth((what === 'waist' ? 0.13 : 0.36) + (slide?.[1] ?? 0), 180 - f * (18 + (slide?.[0] ?? 0) * 380)); out.fingers.copy(left).multiplyScalar(-f).setY(0.28 * up); return true;
  }
  if (what === 'chest' || what === 'belly') { const f = my === 'left' ? -1 : 1; cloth((what === 'chest' ? 0.36 : 0.12) + (slide?.[1] ?? 0), f * (32 + (slide?.[0] ?? 0) * 380)); out.fingers.set(-ahead.x * 0.2, 1, -ahead.z * 0.2); return true; }
  if (what === 'side' || what === 'hip') { cloth((what === 'hip' ? 0.02 : 0.2) + (slide?.[1] ?? 0), k * 90); toward(out.at); out.fingers.set(vd.x, -0.1, vd.z); return true; }
  if (what === 'armpit') { at(s + 'UpperArm', out.at); out.at.y -= 0.085 * z; out.at.addScaledVector(left, -k * 0.01); toward(out.at); out.fingers.set(vd.x, 0.15, vd.z); out.palm.set(0, 1, 0).addScaledVector(left, -k * 0.5); out.shape = shape ?? 'hook'; return true; }
  if (what === 'head' || what === 'cheek' || what === 'neck') { at(what === 'neck' ? 'neck' : 'head', out.at); if (what === 'head') { out.at.y += 0.2 * z; toward(out.at); out.fingers.set(vd.x, 0.1, vd.z); out.palm.set(0, -1, 0); } else { out.at.y += (what === 'cheek' ? 0.02 : 0.02) * z; out.at.addScaledVector(left, k * 0.07 * z).addScaledVector(ahead, what === 'cheek' ? 0.05 * z : -0.02); out.fingers.set(-ahead.x * 0.3, 0.95, -ahead.z * 0.3); out.palm.copy(left).multiplyScalar(-k); } return true; }
  if (what === 'knee' || what === 'thigh') { at(s + 'LowerLeg', out.at); if (what === 'thigh') out.at.lerp(at(s + 'UpperLeg', va), 0.45); them.axis(J[s + 'UpperLeg'], 0, 0, 1, out.palm); out.at.addScaledVector(out.palm, 0.08 * z); out.palm.negate(); me.jointAt(J[my + 'UpperArm'], va); toward(out.at); out.fingers.copy(vd); return true; }
  return false;
}
/** A hand on somebody else, turned or shifted as its record says, in the directions of the one whose hand it is. */
const ONCLOTH = /(back|waist|chest|belly|side|hip)$/;
export function wished(b: Body, side: Side, h: Hold, turn: Turn | undefined, name: string): void {
  if (!turn) return; const yaw = facingOf(b), M = b.root.matrixWorld.elements, to = (v: T3, k: number, out: Vector3) => { level(yaw, side, v, a3); return out.set((M[0]! * a3[0]! + M[8]! * a3[2]!) * k, a3[1]! * k, (M[2]! * a3[0]! + M[10]! * a3[2]!) * k); };
  if (turn.fingers) to(turn.fingers, 1, h.fingers).normalize(); if (turn.palm) to(turn.palm, 1, h.palm).normalize(); if (turn.elbow) to(turn.elbow, 1, h.elbow); if (turn.off && !ONCLOTH.test(name)) h.at.add(to(turn.off, sizeOf(b), vd)); else if (turn.off?.[2]) h.at.addScaledVector(h.palm, turn.off[2]! * sizeOf(b)); h.turns = true;
}
/** Every place on somebody else that has a name, for the check of the records. */
export const THEIRS = /^their (?:(?:left|right) )?(?:hand|shoulder|arm|upper arm|elbow|forearm|wrist|ankle|back|waist|chest|belly|side|hip|armpit|head|cheek|neck|knee|thigh)$/;
/** Every place on his own body that has a name. */
export const OWN: readonly string[] = [...Object.keys(MARKS), ...RESTING, 'shoulder', 'elbow', 'wrist', 'hand', 'thigh', 'knee', 'shoe', 'rim', 'hub', 'skin', 'face'];
void Q1;
