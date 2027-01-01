import { Vector3 } from 'three/webgpu';
import { type Body, joined, type Layer, overlap, type Worker } from './body.ts';
import { swing } from './keys.ts';
import { axisOf, J, N, PARENT, qmul } from './rig.ts';

type Side = 'left' | 'right';
/** From when to when (seconds of the recording) which hand keeps to the thing. */
export type Along = readonly [from: number, to: number, hand: Side];
/** Middle of the closed right hand from its wrist: that has to be where it was, whatever the size of the hand; with two hands close together on a handle a few millimetres decide where its other end goes. */
const PALM = [-0.085, -0.036, 0.004];
const LEAD = 0.34, TAIL = 0.36, HELP = 0.4, SIDES = ['left', 'right'] as const;
/** The body all recordings lie on, joint by joint up to the hands, metres (library/make/people, its hips 0.895 m high). A hand that works at something goes where that body's hand went, whoever plays it. */
const REST: Record<string, readonly [number, number, number]> = { hips: [0, 0, 0], spine: [0, 0.1203, -0.0016], chest: [0, 0.153, -0.0069], upperChest: [0, 0.1528, -0.0111], leftShoulder: [0.0728, 0.1382, -0.0039], leftUpperArm: [0.1375, -0.0313, -0.0018], leftLowerArm: [0.2858, 0, 0], leftHand: [0.2709, 0, 0], rightShoulder: [-0.0728, 0.1382, -0.0039], rightUpperArm: [-0.1375, -0.0313, -0.0018], rightLowerArm: [-0.2858, 0, 0], rightHand: [-0.2709, 0, 0] };
const WAY = Object.keys(REST).map((n) => J[n]!), OFF = Object.values(REST), q = new Float32Array(N * 4), Q = new Float32Array(N * 4), P = new Float32Array(N * 3), hips = new Float32Array(3), root = [0, 0, 0], v = new Vector3(), none = new Float64Array(3), way = new Float64Array(3), own = new Float64Array(7);
const there = (t: number, a: number, b: number, lead: number, tail: number): number => swing((t - a + lead) / lead) * (1 - swing((t - b) / tail));
/** How much a hand counts that is somewhere from second `a` to `b` of a recording, 0..1. One that goes round goes over into its beginning; and what a hand has kept to its end (a receiver at the ear) it keeps for all rounds. */
export class Rounds {
  private last = 0; private again = false;
  share(l: Layer, a: number, b: number, lead: number, tail: number): number {
    const t = l.t, k = joined(l), w = there(t, a, b, lead, tail); if (l.loop && t < this.last - 0.2) this.again = true; this.last = t; if (l.loop && b >= l.until && (this.again || k > 0)) return Math.max(w, there(l.until, a, b, lead, tail));
    return k > 0 ? w * (1 - k) + there(t - l.until + overlap(l) + l.from, a, b, lead, tail) * k : w;
  }
  on(l: Layer, a: number, b: number, lead: number, tail: number): boolean { return (l.t > a - lead && l.t < b + tail) || (this.again && l.loop && b >= l.until); }
}
export interface Hand { at: Float64Array; turn: Float64Array; w: number }
export const hand = (): Hand => ({ at: new Float64Array(3), turn: new Float64Array(4), w: 0 });

/** Where the hands of the recording's own body are at a second of it, seen from where he stood when it began: place and turn (the turn in his own space at that second). */
export function recorded(l: Layer, t: number, out: { left: Hand; right: Hand }, share: number): void {
  const c = l.clip; q.fill(0); hips.fill(0); c.sample(t, 1, q); c.hips(t, 1, c.hip, hips); c.root(t, c.hip, root);
  WAY.forEach((j, i) => { // everything above a hand, outwards
    const p = PARENT[j]!, k = j * 4; if (p < 0) { for (let n = 0; n < 4; n++) Q[k + n] = q[k + n]!; for (let n = 0; n < 3; n++) P[j * 3 + n] = hips[n]!; return; } qmul(Q, k, Q, p * 4, q, k);
    const g = p * 4, x = Q[g]!, y = Q[g + 1]!, z = Q[g + 2]!, w = Q[g + 3]!, [a, b, d] = OFF[i]!, tx = 2 * (y * d - z * b), ty = 2 * (z * a - x * d), tz = 2 * (x * b - y * a); P[j * 3] = P[p * 3]! + a + w * tx + y * tz - z * ty; P[j * 3 + 1] = P[p * 3 + 1]! + b + w * ty + z * tx - x * tz; P[j * 3 + 2] = P[p * 3 + 2]! + d + w * tz + x * ty - y * tx;
  });
  const cy = Math.cos(root[2]!), sy = Math.sin(root[2]!); for (const s of SIDES) { const h = out[s], j = J[s + 'Hand']!, x = P[j * 3]!, z = P[j * 3 + 2]!; h.at[0]! += (x * cy + z * sy + root[0]!) * share; h.at[1]! += P[j * 3 + 1]! * share; h.at[2]! += (-x * sy + z * cy + root[1]!) * share; let d = 0; for (let n = 0; n < 4; n++) d += h.turn[n]! * Q[j * 4 + n]!; for (let n = 0; n < 4; n++) h.turn[n]! += Q[j * 4 + n]! * (d < 0 ? -share : share); }
}

/** Where the thing was that the recording was made at, seen from him when he began: metres to his left, up, ahead. null: that way the hands go by his own body (`[null, 0, null]`: a broom, whose head stays on the floor whoever sweeps). */
export type SpotAt = readonly [left: number | null, up: number | null, ahead: number | null];
/**
 * Work at something: a nail, a cut, a chopping board, a wall, the ground. The recording says where it was (`spot`), and the hands keep to the real one exactly as they did to that: a bench of another height, a shorter arm, a coat change nothing
 * of where the hammer lands. Before and after the hands are the body's own. If an arm is too short the trunk goes along.
 */
export class AtPlace implements Worker {
  private readonly layer: Layer; private readonly spot: SpotAt; private readonly along: readonly Along[]; private readonly place: (out: Vector3) => Vector3; private gone = 1; private leaving = false; private readonly travels: boolean;
  private readonly now = { left: hand(), right: hand() }; private readonly on = new Vector3();
  /** `travels`: he goes and turns as recorded; otherwise he stays where he is, and only his hands know that somebody turned. */
  constructor(layer: Layer, spot: SpotAt, place: (out: Vector3) => Vector3, along?: readonly Along[], travels = true) { this.travels = travels; this.layer = layer; this.spot = spot; this.place = place; const to = layer.until - 0.45; this.along = along ?? [[layer.from + 0.5, to, 'left'], [layer.from + 0.5, to, 'right']]; }
  leave(): void { this.leaving = true; }
  step(dt: number): boolean { if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.3); return this.gone > 0; }
  private readonly rounds = new Rounds();
  private share(s: Side): number { let w = 0; for (const a of this.along) if (a[2] === s) w = Math.max(w, this.rounds.share(this.layer, a[0], a[1], LEAD, TAIL)); return w * this.gone; }
  busy(s: Side): boolean { return this.share(s) > 0.3; }
  private work(b: Body): void {
    const n = this.now, l = this.layer, [L, R] = [n.left, n.right]; L.w = this.share('left'); R.w = this.share('right'); if (L.w < 0.003 && R.w < 0.003) return; for (const h of [L, R]) { h.at.fill(0); h.turn.fill(0); }
    const k = joined(l); recorded(l, l.t, n, 1 - k); if (k > 0) recorded(l, l.t - l.until + overlap(l) + l.from, n, k); // where its end goes over into its beginning
    l.clip.root(l.t, l.clip.hip, root); const half = this.travels ? 0 : root[2]! / 2, yaw = b.root.rotation.y - (this.travels ? root[2]! : 0), c = Math.cos(yaw), s = Math.sin(yaw), [X, Y, Z] = this.spot, { P } = b.sk; this.place(this.on);
    for (const side of SIDES) { const h = n[side], x = h.at[0]! - (X ?? 0), y = h.at[1]! - (Y ?? 0), z = h.at[2]! - (Z ?? 0), m = Math.hypot(...h.turn) || 1, j = J[side + 'Hand']! * 3; for (let i = 0; i < 4; i++) h.turn[i]! /= m; if (half) { const si = Math.sin(half), co = Math.cos(half), [qx, qy, qz, qw] = h.turn as unknown as [number, number, number, number]; h.turn[0] = co * qx + si * qz; h.turn[1] = co * qy + si * qw; h.turn[2] = co * qz - si * qx; h.turn[3] = co * qw - si * qy; }
      v.set(this.on.x + x * c + z * s, this.on.y + y, this.on.z - x * s + z * c).applyMatrix4(b.back); own[0] = P[j]!; own[1] = P[j + 1]!; own[2] = P[j + 2]!; own[6] = 1; b.bow.straight(b, own); /* where his own hand would be if he did not bow to it: else he would bow to the hand he has just taken down with him, and on and on */ h.at[0] = X === null ? own[0]! : v.x; h.at[1] = Y === null ? own[1]! : v.y; h.at[2] = Z === null ? own[2]! : v.z; axisOf(h.turn, 0, PALM[0]! * (side === 'left' ? -1 : 1), PALM[1]!, PALM[2]!, way); for (let i = 0; i < 3; i++) if (this.spot[i] !== null) h.at[i]! += way[i]! * (1 / b.scale[i]! - 1); }
  }
  lean(b: Body): void { this.work(b); for (const s of SIDES) { const h = this.now[s]; if (h.w > 0.003) b.stoop(s, h.at, HELP, h.w); } }
  hands(b: Body): void { this.work(b); for (const s of SIDES) { const h = this.now[s]; if (h.w > 0.003) b.put(s, h.at, h.turn, none, 0, h.w); } }
}
