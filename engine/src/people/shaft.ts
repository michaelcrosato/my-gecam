import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Held, Worker } from './body.ts';
import { axisOf, between, J, qmul } from './rig.ts';

type Side = 'left' | 'right';
const a3 = new Float64Array(3), d3 = new Float64Array(3), pn = new Float64Array(3), pe = new Float64Array(3), q4 = new Float64Array(4), r4 = new Float64Array(4), at = new Float64Array(3), none = new Float64Array(3), D = new Vector3(), F = new Vector3(), X = new Vector3(), m1 = new Matrix4(), m2 = new Matrix4(), q1 = new Quaternion(), q2 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), one = new Vector3(1, 1, 1);
/** Which way a rod lies in a closed right hand, out at the thumb, in the axes of the hand (SOCKET.tube in body.ts), and where its middle is from the wrist. */
const ROD = [-0.548, 0.05, 0.835], PALM = [-0.085, -0.036, 0.004];
/** How the business end is turned about the handle: its working side (the hollow of a shovel, tines, an edge) as far `up` or `down` as it goes, ahead in a `swing` over the head, or straight `ahead`: a wheel cross. */
export type Face = 'up' | 'down' | 'swing' | 'ahead';

/**
 * Tools with a long handle that strike, cut or dig (pole.ts is for brooms). With `face` the hand at the end of the handle carries it and the one nearer to where it works slides along it, as with every shovel and axe; and the blade is turned the
 * right way whatever the wrists do. With `rod` the hand that holds it says alone where it points, as it lies in that hand: two hands close together (golf, baseball) cannot.
 */
export class OnShaft implements Worker {
  private readonly held: Held; /** The hand nearer to where it works, and the one at its end. */ private readonly near: Side; private readonly rear: Side; private readonly thumbs: Readonly<Record<Side, number>>; private readonly span: readonly [number, number]; private w = 0; want = 1; private readonly face: Face | null; private readonly rod: readonly [number, number, number] | null;
  /** Of the thing itself: how it hangs in the hand; the way along its handle to where it works, its working side and its end, in its own space. */
  private readonly baseP: Vector3; private readonly baseQ: Quaternion; private readonly long = new Vector3(0, 0, 1); private readonly side = new Vector3(0, 1, 0); private readonly end = new Vector3(); private readonly last = new Vector3();
  constructor(b: Body, held: Held, o: { face?: Face; rod?: readonly [number, number, number]; thumbs?: readonly [near: number, rear: number] } = {}) {
    this.held = held; const t = held.object, h = t.userData.handling ?? {}, mark = (n: string): Matrix4 | null => { const e = t.getObjectByName(n); if (!e) return null; t.updateMatrixWorld(true); return new Matrix4().copy(t.matrixWorld).invert().multiply(e.matrixWorld); }, G = mark('grip') ?? held.grip, Q = mark('grip2'), g = new Vector3().setFromMatrixPosition(G).multiply(t.scale); this.long.set(0, 0, 1).transformDirection(G); const q = Q ? new Vector3().setFromMatrixPosition(Q).multiply(t.scale) : g.clone().addScaledVector(this.long, -0.5);
    const first = g.clone().sub(q).dot(this.long) >= 0, mate: Side = held.hand === 'left' ? 'right' : 'left'; this.near = first ? held.hand : mate; this.rear = first ? mate : held.hand; const [a, c] = o.thumbs ?? (h.thumbs as readonly [number, number] | undefined) ?? [1, 1]; this.thumbs = { left: this.near === 'left' ? a : c, right: this.near === 'right' ? a : c };
    const s1 = h.slide ?? [-0.12, 0.12], s2 = h.slide2 ?? [-0.12, 0.12], far = g.distanceTo(q), most = Math.max(...s2.map(Math.abs)); this.face = o.face ?? null; this.rod = o.rod ?? null; this.span = this.face ? [Math.max(0.1, far + Math.min(0, s1[0]) - Math.max(0, s2[1])), far + Math.max(0, s1[1]) + Math.max(0, -s2[0])] : [Math.max(this.rod ? 0.06 : 0.12, far - most), far + most];
    this.baseP = t.position.clone(); this.baseQ = t.quaternion.clone(); this.end.copy(first ? q : g); const T = mark('tip'); if (T) { this.side.set(0, 0, 1).transformDirection(T); if (Math.abs(this.side.dot(this.long)) > 0.9) this.side.set(0, 1, 0).transformDirection(T); } else this.side.set(0, 1, 0).transformDirection(G); this.side.addScaledVector(this.long, -this.side.dot(this.long)).normalize(); void b;
  }
  step(dt: number): boolean { this.w = Math.min(1, Math.max(0, this.w + (this.want ? dt : -dt) / 0.3)); if (this.w <= 0 && !this.want && this.face) { this.held.object.position.copy(this.baseP); this.held.object.quaternion.copy(this.baseQ); } return this.want > 0 || this.w > 0; }
  /** Both hands are on it already. */ now(): void { this.w = 1; }
  busy(side: Side): boolean { return this.w > 0.3 && !!side; }
  private palm(b: Body, s: Side, out: Float64Array): void { const j = J[s + 'Hand']!, f = s === 'left' ? -1 : 1; axisOf(b.sk.Q, j * 4, PALM[0]! * f, PALM[1]!, PALM[2]!, out); for (let i = 0; i < 3; i++) out[i]! += b.sk.P[j * 3 + i]!; }
  /** Turns a hand, the shortest way, until a rod along `d` lies in it, and keeps the palm at `p`. */
  private set(b: Body, s: Side, p: Float64Array, d: Float64Array, w: number): void {
    const j = J[s + 'Hand']!, f = s === 'left' ? -1 : 1, Q = b.sk.Q, sign = this.thumbs[s]; axisOf(Q, j * 4, ROD[0]! * f, ROD[1]!, ROD[2]!, a3); between(q4, a3[0]!, a3[1]!, a3[2]!, d[0]! * sign, d[1]! * sign, d[2]! * sign); qmul(r4, 0, q4, 0, Q, j * 4); axisOf(r4, 0, PALM[0]! * f, PALM[1]!, PALM[2]!, a3); for (let i = 0; i < 3; i++) at[i] = p[i]! - a3[i]!; b.put(s, at, r4, none, 0, w); b.curl(s, 'tube', w);
  }
  hands(b: Body): void {
    if (this.w < 0.003) return; this.palm(b, this.near, pn); /* also when the thing is gone already: his hands go home from where they held it, and do not leap there */ this.palm(b, this.rear, pe); const me = this.held.hand, keeps = this.face ? this.rear : me; let l = 0;
    if (this.rod) { const f = me === 'left' ? -1 : 1; axisOf(b.sk.Q, J[me + 'Hand']! * 4, this.rod[0] * f, this.rod[1], this.rod[2], d3); } else for (let i = 0; i < 3; i++) d3[i] = pn[i]! - pe[i]!;
    l = Math.hypot(d3[0]!, d3[1]!, d3[2]!) || 1; for (let i = 0; i < 3; i++) d3[i]! /= l; const apart = (pn[0]! - pe[0]!) * d3[0]! + (pn[1]! - pe[1]!) * d3[1]! + (pn[2]! - pe[2]!) * d3[2]!, far = Math.min(this.span[1], Math.max(this.span[0], apart)); if (this.rod || Math.abs(far - apart) > 0.002) { if (keeps === this.rear) for (let i = 0; i < 3; i++) pn[i] = pe[i]! + d3[i]! * far; else for (let i = 0; i < 3; i++) pe[i] = pn[i]! - d3[i]! * far; } // the hand that slides stays on the handle
    this.set(b, this.near, pn, d3, this.w); this.set(b, this.rear, pe, d3, this.w); if (this.face && b.held[this.held.hand] === this.held) this.lay(b);
  }
  /** The thing itself: along the handle, its end in the hand at its end, its working side where it belongs. */
  private lay(b: Body): void {
    D.set(d3[0]!, d3[1]!, d3[2]!); if (this.face === 'swing') F.crossVectors(X.set(1, 0, 0), D); else if (this.face === 'ahead') F.set(0, 0, 1).addScaledVector(D, -D.z); else F.set(0, this.face === 'up' ? 1 : -1, 0).addScaledVector(D, this.face === 'up' ? -D.y : D.y);
    const k = F.length(); if (k > 0.12) F.divideScalar(k); else F.copy(this.last); if (this.last.lengthSq() > 0.5 && k < 0.5) F.lerp(this.last, 1 - k * 2); F.addScaledVector(D, -F.dot(D)).normalize(); this.last.copy(F);
    m1.makeBasis(X.crossVectors(this.side, this.long), this.side, this.long).invert(); m2.makeBasis(v1.crossVectors(F, D), F, D).multiply(m1); q1.setFromRotationMatrix(m2); v1.copy(this.end).applyQuaternion(q1); v1.set(pe[0]! - v1.x, pe[1]! - v1.y, pe[2]! - v1.z); // in his own space
    const j = J[this.held.hand + 'Hand']!, { P, Q } = b.sk; m1.compose(v2.set(P[j * 3]!, P[j * 3 + 1]!, P[j * 3 + 2]!), q2.set(Q[j * 4]!, Q[j * 4 + 1]!, Q[j * 4 + 2]!, Q[j * 4 + 3]!), one).invert(); m2.compose(v1, q1, one).premultiply(m1).decompose(v1, q1, v2); const o = this.held.object; o.position.lerpVectors(this.baseP, v1, this.w); o.quaternion.slerpQuaternions(this.baseQ, q1, this.w);
  }
}
