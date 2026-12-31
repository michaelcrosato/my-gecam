import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { Body, Worker } from './body.ts';
import type { Duet } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';
import { bring, HAND, hold, laid } from './touch.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, smooth = (x: number): number => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, way = new Float64Array(3), LEGS = SIDES.map((s) => [J[`${s}UpperLeg`]!, J[`${s}LowerLeg`]!, J[`${s}Foot`]!] as const), soles = new Float64Array(14), foot = new Float64Array(4);
const box = new Box3(), X = new Vector3(1, 0, 0), inv = new Matrix4(), inward = new Matrix4(), part = new Box3(), Y = new Vector3(0, 1, 0), qa = new Quaternion(), qb = new Quaternion(), va = new Vector3(), vb = new Vector3(), at_ = laid(), grip = hold();
/** Seconds in which it comes from where it stood into the height of their hands, and back; and metres that somebody goes further down into his knees for it than in the recording. */
const RISE = 0.6, SQUAT = 0.27, /** The same for bars, which go from the ground to where hands hang. */ UP = 0.7;
/**
 * A box, a plank, a stretcher between two people. It stands there until they have their hands on it (`takes`), then it is where their hands are, as high as they are and as slanted, and their hands lie on it where one takes hold of such a thing:
 * at the two ends of a box as high as they were in the recording, round the two bars of something long. At `lays` it stands on the ground again.
 */
export class FourHands {
  readonly o: Object3D; /** Second of the recording. */ private t = 0; /** They walk with it. */ walking = false; up = false; private readonly g: Game; private readonly s: NonNullable<Duet['shares']>; private readonly who: Person; private readonly a: Body; private readonly b: Body; private w = 0; private readonly size = new Vector3(); private readonly mid = new Vector3(); /** Its long side lies along its own Z. */ private readonly along: boolean;
  private readonly from = { p: new Vector3(), q: new Quaternion(), u: 1 }; private high = 0; private tilt = 0; private laid_ = false; private broken = false; private readonly pos = new Vector3(); private readonly rot = new Quaternion();
  /** How high their hands are in the recordings, over the ground: when it leaves the ground, when it comes back to it, and just now. */ private readonly takesAt: number; private readonly laysAt: number; private readonly now: [number, number]; /** From the middle between the two to the middle of their hands. */ private readonly off = { x: 0, z: 0, ok: false };
  /** Which way each of them faces along it (1: as its long side goes): so his left hand is on his left, whether they look at each other or walk one behind the other. */ private readonly faces: [number | null, number | null] = [null, null];
  /** Its long side goes from the first one to the other one (0), or from the other one to him (half a turn): seen once, when their hands go there. */ private turned: number | null = null;
  constructor(g: Game, o: Object3D, a: Person, b: Person, s: NonNullable<Duet['shares']>, hands: (t: number) => number) {
    this.g = g; this.o = o; this.who = a; this.a = a.body; this.b = b.body; this.s = s; this.takesAt = hands(s.takes); this.laysAt = hands(s.lays ?? s.takes); this.now = [this.takesAt, this.takesAt]; o.updateWorldMatrix(true, true); inv.copy(o.matrixWorld).invert(); box.makeEmpty(); o.traverse((m: any) => { if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(inward.multiplyMatrices(inv, m.matrixWorld))); } }); if (box.isEmpty()) box.set(new Vector3(-0.2, 0, -0.2), new Vector3(0.2, 0.3, 0.2)); box.getSize(this.size); box.getCenter(this.mid); this.along = this.size.z >= this.size.x; this.pos.setFromMatrixPosition(o.matrixWorld); this.rot.setFromRotationMatrix(o.matrixWorld);
  }
  /** Where it stands, and which way its long side goes. */
  stands(): { at: Vector3; yaw: number } { this.o.updateWorldMatrix(true, false); const e = this.o.matrixWorld.elements, at = this.mid.clone().applyMatrix4(this.o.matrixWorld); return { at, yaw: Math.atan2(e[this.along ? 8 : 0]!, e[this.along ? 10 : 2]!) }; }
  get length(): number { return this.long * 2; }
  /** How far from its end somebody walks who carries it: arms hang down beside the bars of a stretcher, or reach forward to a box. */ get apart(): number { return this.s.bars ? -0.035 : 0.2; }
  /** How far its middle lies before the middle between the two, towards the first: he stands between the bars, the other one behind them. */ get ahead(): number { return this.s.bars ? 0.125 : 0; }
  /** Half its length, from one of them to the other, and half its width between two hands of one. */
  private get long(): number { return (this.along ? this.size.z : this.size.x) / 2; } private get wide(): number { return (this.along ? this.size.x : this.size.z) / 2; }
  private get half(): number { if (this.turned === null) { const e = this.o.matrixWorld.elements, i = this.along ? 8 : 0, d = vb.subVectors(this.b.root.position, this.a.root.position); this.turned = d.x * e[i]! + d.z * e[i + 2]! < 0 ? Math.PI : 0; } return this.turned; }
  /** How high over its lowest edge one takes hold of it: where the bars are, or where their hands are in the recording, if it is high enough. */ private get grip(): number { return this.s.bars ? this.size.y / 2 : Math.max(Math.min(0.03, this.size.y / 2), Math.min(this.size.y - 0.05, this.takesAt)); }
  /** Puts it down where it is, for good. `broken`: called away in the middle of it. The clock of the recording stands still then, and their hands would stay on it for ever: they let go now. */
  lays(broken = false): void {
    if (broken) this.broken = true; if (this.laid_ || !this.up) return; this.laid_ = true; this.up = false; const o = this.o, c = va.copy(this.mid).applyMatrix4(o.matrixWorld), x = c.x, z = c.z, y = (this.a.root.position.y + this.b.root.position.y) / 2, f = this.g.world.ground(x, z, y + 0.5); this.begin(); const d = vb.subVectors(this.b.root.position, this.a.root.position); this.rot.setFromAxisAngle(Y, Math.atan2(d.x, d.z) + this.half + (this.along ? 0 : -Math.PI / 2)); va.copy(this.mid).applyQuaternion(this.rot); this.pos.set(x - va.x, (f.none || Math.abs(f.y - y) > 0.5 ? y : f.y) - (this.mid.y - this.size.y / 2), z - va.z);
    this.g.after(0.4, () => { if (!this.laid_ || this.from.u >= 1) return; this.from.u = 1; o.position.copy(this.pos); o.quaternion.copy(this.rot); o.updateMatrixWorld(true); }); // also where nobody looks and no picture is made
  }
  private begin(): void { this.from.p.copy(this.o.position); this.from.q.copy(this.o.quaternion); this.from.u = 0; }
  /** From now on it belongs to the two, and is neither ground nor wall. */
  frees(): void { const { o } = this; this.who.takesUp(o); if (o.parent === this.g.scene) return; o.updateWorldMatrix(true, false); const p = new Vector3(), q = new Quaternion(); o.matrixWorld.decompose(p, q, va); o.removeFromParent(); this.g.scene.add(o); o.position.copy(p); o.quaternion.copy(q); }
  /** The clock, once a step: at its seconds it leaves the ground and comes back to it. */
  at(t: number): void {
    this.t = t; const { s, o } = this; if (!this.up && !this.laid_ && t >= s.takes) { this.up = true; void this.half; this.frees(); this.begin(); this.high = 0; }
    if (this.up && t >= (s.lays ?? Infinity)) this.lays();
  }
  /** In every picture: where it is by now, by where all four hands are in the recordings. */
  private settle(dt: number): void {
    const { s, o, a, b, t } = this, lays = s.lays ?? Infinity, near = !this.broken && t > s.takes - 0.5 && t < lays + 0.06; this.w = Math.max(0, Math.min(1, this.w + ((near && !(this.laid_ && !near) ? dt : -dt) / 0.45))); this.from.u = Math.min(1, this.from.u + dt / 0.35); if (!this.up) { if (this.laid_ && this.from.u < 1) { const u = smooth(this.from.u); o.position.lerpVectors(this.from.p, this.pos, u); o.quaternion.slerpQuaternions(this.from.q, this.rot, u); o.updateMatrixWorld(true); } else if (this.laid_) { o.position.copy(this.pos); o.quaternion.copy(this.rot); o.updateMatrixWorld(true); } return; }
    // As high as their hands; but at the second when it leaves the ground, and when it comes back, exactly there.
    const [ha, hb] = this.now, floor = (a.root.position.y + b.root.position.y) / 2, carried = s.high !== undefined && (this.walking || !!s.bars), up = s.bars && !this.walking ? smooth((t - s.takes) / UP) * smooth((lays - t) / UP) : 1, off = (this.grip - this.takesAt) * (1 - smooth((t - s.takes) / RISE)) + (this.grip - this.laysAt) * smooth((t - lays + RISE) / RISE), free = smooth((t - s.takes) / RISE) * smooth((lays - t) / RISE), y = carried ? this.grip + (s.high! - this.grip) * up : (ha + hb) / 2 + off, tilt = carried ? Math.atan2(b.root.position.y - a.root.position.y, Math.max(0.5, this.long * 2)) /* one of them stands higher, on a staircase */ : Math.atan2(hb - ha, Math.max(0.5, this.long * 2)) * free, k = this.high ? 1 - Math.exp(-dt * (this.walking || free > 0.99 ? 9 : 60)) : 1;
    this.high += (y - this.high) * k; this.tilt += (Math.max(-0.5, Math.min(0.5, tilt)) - this.tilt) * k; const d = vb.subVectors(b.root.position, a.root.position), m = va.addVectors(a.root.position, b.root.position).multiplyScalar(0.5).addScaledVector(d, -this.ahead / (Math.hypot(d.x, d.z) || 1)), cx = carried ? 0 : (a.bare.left.x + a.bare.right.x + b.bare.left.x + b.bare.right.x) / 4 - m.x, cz = carried ? 0 : (a.bare.left.z + a.bare.right.z + b.bare.left.z + b.bare.right.z) / 4 - m.z, e = this.off.ok ? 1 - Math.exp(-dt * 7) : 1; this.off.ok = true; this.off.x += (cx - this.off.x) * e; this.off.z += (cz - this.off.z) * e; const mx = m.x + this.off.x, mz = m.z + this.off.z;
    qa.setFromAxisAngle(Y, Math.atan2(d.x, d.z) + this.half); qa.multiply(qb.setFromAxisAngle(X, this.half ? this.tilt : -this.tilt)); if (!this.along) qa.multiply(qb.setFromAxisAngle(Y, -Math.PI / 2)); this.rot.copy(qa); const g = va.set(this.mid.x, this.mid.y - this.size.y / 2 + this.grip, this.mid.z).applyQuaternion(qa); this.pos.set(mx - g.x, floor + this.high - g.y, mz - g.z); const u = smooth(this.from.u); o.position.lerpVectors(this.from.p, this.pos, u); if (this.from.p.y !== this.pos.y) o.position.y = this.pos.y; o.quaternion.slerpQuaternions(this.from.q, this.rot, u); o.updateMatrixWorld(true);
  }
  /** What the hands of one of the two do: 0 the first, 1 the other one. */
  of(i: 0 | 1): Worker & { step(dt: number): boolean } {
    const me = this; let done = false; return {
      step: () => !done, busy: () => me.w > 0.3,
      pelvis(b: Body): void { me.squats(b, i); },
      lean(b: Body): void { if (me.w <= 0.003) return; for (const side of SIDES) { me.where(b, i, side); const far = Math.min(0.34, b.short(side, at_.at, way)); if (far > 0) b.follow(side, way, far * smooth(me.w) * (me.s.bars ? 1 : 0.5)); } },
      hands(b: Body, dt: number): void { if (i === 0) me.settle(dt); if ((me.laid_ || me.broken) && me.w <= 0) done = true; if (me.w <= 0.003) return; for (const side of SIDES) me.lay(b, i, side); },
    };
  }
  /** Down into the knees when it lies lower than what the recording was made with: the feet stay flat where they are. */
  private squats(b: Body, i: 0 | 1): void {
    const { sk } = b, { P, Q, rest } = sk; this.now[i] = ((P[J.leftHand! * 3 + 1]! + P[J.rightHand! * 3 + 1]!) / 2) * b.scale[1] - 0.03; if (this.w <= 0.003) return; let low = 0; for (const side of SIDES) { this.where(b, i, side); low += (P[J[`${side}Hand`]! * 3 + 1]! - at_.at[1]!) / 2; } const down = Math.min(SQUAT * b.proto.hip, Math.max(0, low - 0.04), Math.max(0, P[1]! - 0.43 * b.proto.hip)) * smooth(this.w); if (down < 1e-3) return;
    LEGS.forEach(([, , f], n) => { for (let k = 0; k < 3; k++) soles[n * 7 + k] = P[f * 3 + k]!; for (let k = 0; k < 4; k++) soles[n * 7 + 3 + k] = Q[f * 4 + k]!; }); P[1]! -= down; for (let k = 0; k < 3; k++) sk.hips[k] = P[k]!; sk.below(J.hips!); void rest; LEGS.forEach(([a, k, f], n) => { const o = n * 7; sk.reach(a, k, f, soles[o]!, soles[o + 1]!, soles[o + 2]!); for (let c = 0; c < 4; c++) foot[c] = soles[o + 3 + c]!; sk.setQ(f, foot); sk.below(f); });
  }
  private where(b: Body, i: 0 | 1, side: Side): void {
    const M = this.o.matrixWorld, m = M.elements, l = this.along ? 8 : 0, half = this.half, yaw = b.root.rotation.y, face = (this.faces[i] ??= Math.sin(yaw) * m[l]! + Math.cos(yaw) * m[l + 2]! < 0 ? -1 : 1), e = (i ? 1 : -1) * (half ? -1 : 1), x = (side === 'left' ? 1 : -1) * face * Math.min(this.wide + (this.s.bars ? -0.02 : 0.005), 0.34), z = e * Math.max(0.05, this.long - (this.s.bars ? 0.05 : 0.09)), y = this.mid.y - this.size.y / 2 + this.grip, to = (X: number, Y_: number, Z: number, out: Vector3) => (this.along ? out.set(X, Y_, Z) : out.set(Z, Y_, -X)); to(x, y, z, grip.at); grip.at.x += this.mid.x; grip.at.z += this.mid.z; grip.at.applyMatrix4(M); const inX = -Math.sign(x);
    if (this.s.bars) { to(0, -1, 0, grip.fingers).transformDirection(M); to(inX, -0.15, 0, grip.palm).transformDirection(M); grip.shape = 'tube'; } else { to(inX * 0.55, -0.1, -e * 0.85, grip.fingers).transformDirection(M); to(inX * 0.6, 0.8, 0, grip.palm).transformDirection(M); grip.shape = 'hook'; } grip.turns = true; grip.elbow.set(0, 0, 0); bring(b, grip, side, at_);
  }
  private lay(b: Body, i: 0 | 1, side: Side): void { this.where(b, i, side); b.put(side, at_.at, at_.turn, at_.elbow, 0.4, smooth(this.w)); b.curl(side, HAND[at_.shape][2], smooth(this.w)); }
}
