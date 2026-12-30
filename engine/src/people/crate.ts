import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import { hand, recorded } from './place.ts';
import type { Haul } from './loading.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, HELP = 0.4, /** Hips of the body the recordings lie on, metres. */ STD = 0.8952, none = new Float64Array(3), at = new Float64Array(3), turn = new Float64Array(4), way = new Float64Array(3), root = [0, 0, 0], a = new Vector3(), c = new Vector3(), s1 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), m1 = new Matrix4(), m2 = new Matrix4(), UP = new Vector3(0, 1, 0), palms = { left: new Vector3(), right: new Vector3() };
/** What of a hand lies against the side of a box, from the wrist: SOCKET.box in body.ts. */
const PALM = [-0.085, -0.036, 0.006] as const;

/**
 * A box in both arms while a recording runs: it was lifted there, or something like it. It hangs between the hands as they are, stays level, and the hands lie at its sides whatever its size. Before `takes` it stands where it stands and the hands come
 * to it; at `lays` its foot is on what is under it; and if he keeps it, the arms go over into carrying it when the movement ends.
 */
export class OnCrate implements Worker {
  private readonly layer: Layer; private readonly size: Vector3; private readonly sockets: Readonly<Record<Side, Matrix4>>; private readonly takes: number; private readonly lays: number; private readonly rest: Matrix4 | null; private readonly held: Matrix4 | null; private begun: { t: number; at: Matrix4 } | null = null; private readonly way: Haul | null; private high: number; private asked = false; private readonly goal = { left: new Float64Array(3), right: new Float64Array(3) }; private readonly under: (x: number, z: number, from: number) => number | null;
  private readonly box = new Matrix4(); private readonly down = new Matrix4(); private laid = false; private gone = 1; private leaving = false; private readonly std = { left: hand(), right: hand() }; private lift: [number, number] | null = null;
  /** `rest`: where the box stands in the world before he takes it (null: he has it already); `held`: where he has it then, from there it goes over into the arms of the recording; `under`: how high the ground is somewhere; `sockets`: how a hand lies at a box. */
  constructor(layer: Layer, size: Vector3, o: { takes?: number; lays?: number; rest?: Matrix4 | null; held?: Matrix4 | null; way?: Haul | null; under: (x: number, z: number, from: number) => number | null; sockets: Readonly<Record<Side, Matrix4>> }) { this.held = o.held?.clone() ?? null; this.way = o.way ?? null; this.high = size.y; this.layer = layer; this.size = size; this.takes = o.takes ?? -9; this.lays = o.lays ?? 1e9; this.rest = o.rest?.clone() ?? null; this.under = o.under; this.sockets = o.sockets; }
  leave(): void { this.leaving = true; }
  step(dt: number): boolean { if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.35); return this.gone > 0; }
  /** How much the hands are on it. */
  private get w(): number { const t = this.layer.t; return (this.rest ? swing((t - this.takes + 0.5) / 0.46) : 1) * (1 - swing((t - this.lays - 0.04) / 0.4)) * this.gone; }
  busy(): boolean { return this.w > 0.3; }
  /** Where the hands of the recording are, on a body of this size: near the ground as high as they were, higher up as high as this body is. */
  private bare(b: Body, t: number): void {
    const n = this.std, l = this.layer, k = (b.proto.hip * b.scale[1]) / STD; for (const s of SIDES) { n[s].at.fill(0); n[s].turn.fill(0); } recorded(l, t, n, 1); l.clip.root(t, l.clip.hip, root); const co = Math.cos(-root[2]!), si = Math.sin(-root[2]!);
    for (const s of SIDES) { const h = n[s], m = Math.hypot(...h.turn) || 1, x = h.at[0]! - root[0]!, z = h.at[2]! - root[1]!; q1.set(h.turn[0]! / m, h.turn[1]! / m, h.turn[2]! / m, h.turn[3]! / m); a.set(PALM[0] * (s === 'left' ? -1 : 1), PALM[1], PALM[2]).applyQuaternion(q1); const y = h.at[1]! + a.y; palms[s].set((x * co + z * si) * k + a.x, y * (1 + (k - 1) * swing((y - 0.3) / 0.6)), (-x * si + z * co) * k + a.z); if (l.aside) { palms[s].x -= l.aside[0]; palms[s].z -= l.aside[1]; } /* it is over, and he has gone to where his hips are: the hands stay where they were */ }
  }
  /** The box between two palms, in his own space. */
  private between(out: Matrix4, raise: number): Matrix4 { const { left: L, right: R } = palms; c.addVectors(L, R).multiplyScalar(0.5); c.y += Math.min(0.12, this.size.y * 0.24) + raise; return out.makeRotationY(Math.atan2(-(L.z - R.z), L.x - R.x)).setPosition(c); }
  /** How much the recording has to be raised for the box to stand on the ground when it is taken, and when it is put down. */
  private measure(b: Body): [number, number] {
    const W = m2.copy(b.back).invert(), one = (t: number): number => { if (t < 0 || t > 1e8) return 0; this.bare(b, t); const m = this.between(m1, 0), l = this.layer; l.clip.root(l.t, b.proto.hip, root); const now = [...root]; l.clip.root(t, b.proto.hip, root); // where he will stand then, seen from now
      const dy = root[2]! - now[2]!, x0 = root[0]! - now[0]!, z0 = root[1]! - now[1]!, cn = Math.cos(-now[2]!), sn = Math.sin(-now[2]!), px = x0 * cn + z0 * sn, pz = -x0 * sn + z0 * cn, e = m.elements, x = e[12]! * Math.cos(dy) + e[14]! * Math.sin(dy) + px, z = -e[12]! * Math.sin(dy) + e[14]! * Math.cos(dy) + pz; a.set(x, e[13]!, z).applyMatrix4(W); const foot = a.y - this.size.y / 2, g = this.under(a.x, a.z, foot + 0.35); return g === null ? 0 : Math.max(-0.3, Math.min(0.3, (g - foot) / b.scale[1])); };
    return [this.rest ? one(this.takes) : 0, one(this.lays)];
  }
  private work(b: Body): boolean {
    const t = this.layer.t; if (this.w < 0.003) return false; this.lift ??= this.way ? [0, 0] : this.measure(b); this.bare(b, t); const near = (x: number): number => 1 - swing(Math.abs(t - x) / 0.55), raise = this.lift[0] * near(this.takes) + this.lift[1] * near(this.lays); this.between(this.box, raise);
    if (this.held) this.begun ??= { t, at: new Matrix4().multiplyMatrices(b.back, this.held) }; const own = this.begun && t < this.begun.t + 0.45 ? swing((t - this.begun.t) / 0.45) : -1;
    if ((this.rest && t < this.takes + 0.4) || own >= 0) { if (own >= 0) m1.copy(this.begun!.at); else m1.multiplyMatrices(b.back, this.rest!); const u = own >= 0 ? own : swing((t - this.takes) / 0.4); m1.decompose(a, q1, s1); this.box.decompose(c, q2, s1); if (Math.abs(q1.dot(q2)) < 0.7) q1.multiply(q2.clone().set(0, 1, 0, 0)); /* taken from its other side */ const side = own >= 0 ? swing((Math.abs(a.x) - 0.12) / 0.14) : 0, out = side * Math.sin(Math.PI * u), sx = Math.sign(a.x) || 1; /* out of one hand at his side it goes round him, not through his hip: first ahead, as an arm swings, then across, and its far end comes last */ this.box.makeRotationFromQuaternion(q1.slerp(q2, u + (swing((u - 0.35) / 0.65) - u) * side)).setPosition(a.lerp(c, u)); if (out > 0) { this.box.elements[12]! += sx * 0.1 * out; this.box.elements[14]! += 0.16 * out; } }
    if (this.way) { m1.copy(b.back).invert().multiply(this.box).decompose(a, q1, s1); m2.compose(a, q1, s1.set(1, 1, 1)); this.high = this.way.at(t, m2); this.box.multiplyMatrices(b.back, m2); }
    if (t >= this.lays) { if (!this.laid) { this.laid = true; this.down.copy(b.back).invert().multiply(this.box); } this.box.multiplyMatrices(b.back, this.down); } return true;
  }
  private put(b: Body, s: Side): void { const k = s === 'left' ? 1 : -1; m1.copy(this.box).multiply(m2.makeTranslation((k * this.size.x) / 2 / b.scale[0], -Math.min(0.12, this.high * 0.24), -(this.way?.back ?? 0))).multiply(m2.copy(this.sockets[s]).invert()); m1.decompose(a, q1, s1); at[0] = a.x; at[1] = a.y; at[2] = a.z; turn[0] = q1.x; turn[1] = q1.y; turn[2] = q1.z; turn[3] = q1.w; }
  lean(b: Body): void { if (!this.work(b)) return; const w = this.w * (this.begun ? swing((this.layer.t - this.begun.t) / 0.4) : 1); /* he has it already: his trunk does not go to it at once */ for (const s of SIDES) { this.put(b, s); if (this.way) { const g = this.goal[s], k = this.asked ? 1 - Math.exp(-7 / 60) : 1; for (let i = 0; i < 3; i++) at[i] = g[i] = g[i]! + (at[i]! - g[i]!) * k; } /* and into a deep boot it goes down by and by */ b.stoop(s, at, HELP, w); } this.asked = true; }
  hands(b: Body): void { if (!this.work(b)) return; for (const s of SIDES) { this.put(b, s); b.put(s, at, turn, none, 0, this.w); b.curl(s, 'flat', this.w); } if (this.way) { m1.copy(b.back).invert().multiply(this.box).decompose(a, q1, s1); this.way.is(this.layer.t, m2.compose(a, q1, s1.set(1, 1, 1))); } }
}
void UP;
