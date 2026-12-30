import { Matrix4, Vector3 } from 'three/webgpu';
import type { Body, Held, Worker } from './body.ts';
import { axisOf, between, J, qmul } from './rig.ts';

type Side = 'left' | 'right';
const a3 = new Float64Array(3), d3 = new Float64Array(3), p1 = new Float64Array(3), p2 = new Float64Array(3), q4 = new Float64Array(4), r4 = new Float64Array(4), at = new Float64Array(3), none = new Float64Array(3), v = new Vector3();
/** Which way a rod lies in a closed right hand, out at the thumb, in the axes of the hand (SOCKET.tube in body.ts), and where its middle is from the wrist. */
const ROD = [-0.548, 0.05, 0.835], PALM = [-0.085, -0.036, 0.004];

/**
 * Both hands on one long handle: a broom, a shovel, an axe, a barbell. The recording has the hands where they were, and it never saw the handle: so the handle goes from one hand to the other, and both hands turn as far as they must for it to
 * lie in them. The main hand carries it, the other one slides along it. `floor`: the end that works stays on the ground there (a broom, a mop), and so far away from the main hand it was in the recording; the hand takes the handle at that place.
 */
export class OnPole implements Worker {
  private readonly held: Held; private readonly main: Side; private readonly other: Side; private readonly thumbs: readonly [number, number]; private readonly span: readonly [number, number]; private w = 0; want = 1; private readonly far: number; private readonly floor: number; private readonly home: Vector3; private readonly along: Vector3; private readonly slid: number; private readonly lifts: number;
  constructor(b: Body, held: Held, floor: number | readonly [reach: number, low: number] = 0) {
    const [reach, low] = typeof floor === 'number' ? [floor, 9] : floor; this.lifts = low;
    this.held = held; this.main = held.hand; this.other = held.hand === 'left' ? 'right' : 'left'; const h = held.object.userData.handling ?? {}; this.thumbs = h.thumbs ?? [1, 1]; const g = new Vector3().setFromMatrixPosition(held.grip), q = held.grip2 ? new Vector3().setFromMatrixPosition(held.grip2) : g.clone().add(new Vector3(0, 0, -0.5)); this.far = g.distanceTo(q); const slide = h.slide2 ?? [-0.12, 0.12]; this.span = [Math.max(0.12, this.far - Math.max(Math.abs(slide[0]), Math.abs(slide[1]))), this.far + Math.max(Math.abs(slide[0]), Math.abs(slide[1]))]; const tip = held.object.getObjectByName('tip'), root = held.object, k = b.proto.hip / 0.895; root.updateMatrixWorld(true); this.home = root.position.clone(); this.along = new Vector3(0, 0, 1);
    const long = tip ? Math.abs(new Vector3().setFromMatrixPosition(new Matrix4().copy(held.grip).invert().multiply(new Matrix4().copy(root.matrixWorld).invert()).multiply(tip.matrixWorld)).z) : 0.7, [near, wide] = (h.slide as readonly [number, number] | undefined) ?? [-0.1, 0.1]; this.floor = reach && tip ? Math.min(long + Math.max(-near, wide), Math.max(long - Math.max(-near, wide), reach * k)) : 0; this.slid = this.floor ? this.floor - long : 0;
    if (this.slid) { const z = new Vector3(0, 0, 1).transformDirection(held.grip).applyQuaternion(root.quaternion); this.along.copy(z).multiplyScalar((h.thumbs?.[0] ?? 1) < 0 ? -1 : 1); }
  }
  step(dt: number): boolean { this.w = Math.min(1, Math.max(0, this.w + (this.want ? dt / 0.55 /* until he has it in both hands as in the recording */ : -dt / 0.3))); return this.want > 0 || this.w > 0; }
  busy(side: Side): boolean { return this.w > 0.3 && !!side; }
  private palm(b: Body, s: Side, out: Float64Array): void { const j = J[s + 'Hand'], f = s === 'left' ? -1 : 1; axisOf(b.sk.Q, j * 4, PALM[0]! * f, PALM[1]!, PALM[2]!, out); for (let i = 0; i < 3; i++) out[i] += b.sk.P[j * 3 + i]!; }
  /** Turns a hand, the shortest way, until a rod along `d` lies in it, and keeps the palm at `p`. */
  private set(b: Body, s: Side, p: Float64Array, d: Float64Array, sign: number, w: number): void {
    const j = J[s + 'Hand'], f = s === 'left' ? -1 : 1, Q = b.sk.Q; axisOf(Q, j * 4, ROD[0]! * f, ROD[1]!, ROD[2]!, a3); between(q4, a3[0]!, a3[1]!, a3[2]!, d[0]! * sign, d[1]! * sign, d[2]! * sign); qmul(r4, 0, q4, 0, Q, j * 4); axisOf(r4, 0, PALM[0]! * f, PALM[1]!, PALM[2]!, a3); for (let i = 0; i < 3; i++) at[i] = p[i]! - a3[i]!; b.put(s, at, r4, none, 0, w); b.curl(s, 'tube', w); this.kept[s].at.set(at); this.kept[s].turn.set(r4);
  }
  private had = false; private readonly kept = { left: { at: new Float64Array(3), turn: new Float64Array(4) }, right: { at: new Float64Array(3), turn: new Float64Array(4) } };
  hands(b: Body): void {
    if (this.w < 0.003) return; if (b.held[this.main] !== this.held) { // a broom he was only lent is gone before his hands have let go: they do so from where they had it last
      if (!this.want && this.had && !b.held[this.main]) for (const s of [this.main, this.other]) { const k = this.kept[s]; b.put(s, k.at, k.turn, none, 0, this.w); b.curl(s, 'tube', this.w); } return;
    }
    this.had = true; this.palm(b, this.main, p1); this.palm(b, this.other, p2); let l = 0; for (let i = 0; i < 3; i++) { d3[i] = p1[i]! - p2[i]!; l += d3[i]! * d3[i]!; } l = Math.sqrt(l) || 1; for (let i = 0; i < 3; i++) d3[i]! /= l;
    let far = Math.min(this.span[1] - this.slid, Math.max(this.span[0], l)); if (this.floor) this.down(far); if (this.slid) this.held.object.position.copy(this.home).addScaledVector(this.along, this.slid * this.w); if (this.floor || Math.abs(far - l) > 0.002) for (let i = 0; i < 3; i++) p2[i] = p1[i]! - d3[i]! * far; // the other hand stays on the handle
    this.set(b, this.main, p1, d3, this.thumbs[0], this.w); this.set(b, this.other, p2, d3, this.thumbs[1], this.w); void v;
  }
  /** Tips the handle, about the middle between the hands, until its head is on the ground. What the recording lifts it by on the way back stays: that is, what it is higher than `low`. */
  private down(far: number): void {
    const L = this.floor, up = p1[1]! + d3[1]! * L, want = Math.max(0, up - this.lifts), reach = L + far / 2, flat = Math.hypot(d3[0]!, d3[2]!) || 1; for (let i = 0; i < 3; i++) p2[i] = p1[i]! - (d3[i]! * far) / 2; // the middle
    if (p2[1]! > want + reach * 0.985) p2[1] = want + reach * 0.985; const y = (want - p2[1]!) / reach, k = Math.sqrt(1 - y * y) / flat; d3[0]! *= k; d3[1] = y; d3[2]! *= k; for (let i = 0; i < 3; i++) p1[i] = p2[i]! + (d3[i]! * far) / 2;
  }
}
