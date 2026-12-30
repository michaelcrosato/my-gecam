import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { Body, Worker } from './body.ts';
import type { Duet } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { bring, HAND, hold, laid } from './touch.ts';

const smooth = (x: number): number => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, way = new Float64Array(3);
const box = new Box3(), X = new Vector3(1, 0, 0), inv = new Matrix4(), part = new Box3(), Y = new Vector3(0, 1, 0), qa = new Quaternion(), qb = new Quaternion(), va = new Vector3(), vb = new Vector3(), at_ = laid(), grip = hold();
/**
 * A box, a plank, a stretcher between two people. It stands there until they have their hands on it (`takes`), then it is where their hands are, as high as they are and as slanted, and their hands lie on it where one takes hold of such a thing:
 * at the lower edge of a box, round the two bars of something long. At `lays` it stands on the ground again.
 */
export class FourHands {
  readonly o: Object3D; /** Second of the recording. */ private t = 0; /** They walk with it. */ walking = false; up = false; private readonly g: Game; private readonly s: NonNullable<Duet['shares']>; private readonly who: Person; private readonly a: Body; private readonly b: Body; private w = 0; private readonly size = new Vector3(); private readonly mid = new Vector3(); /** Its long side lies along its own Z. */ private readonly along: boolean;
  private readonly from = { p: new Vector3(), q: new Quaternion(), u: 1 }; private high = 0; private tilt = 0; private laid_ = false; private readonly pos = new Vector3(); private readonly rot = new Quaternion();
  constructor(g: Game, o: Object3D, a: Person, b: Person, s: NonNullable<Duet['shares']>) {
    this.g = g; this.o = o; this.who = a; this.a = a.body; this.b = b.body; this.s = s; o.updateWorldMatrix(true, true); inv.copy(o.matrixWorld).invert(); box.makeEmpty(); o.traverse((m: any) => { if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } }); if (box.isEmpty()) box.set(new Vector3(-0.2, 0, -0.2), new Vector3(0.2, 0.3, 0.2)); box.getSize(this.size); box.getCenter(this.mid); this.along = this.size.z >= this.size.x; this.pos.setFromMatrixPosition(o.matrixWorld); this.rot.setFromRotationMatrix(o.matrixWorld);
  }
  /** Where it stands, and which way its long side goes. */
  stands(): { at: Vector3; yaw: number } { this.o.updateWorldMatrix(true, false); const e = this.o.matrixWorld.elements, at = this.mid.clone().applyMatrix4(this.o.matrixWorld); return { at, yaw: Math.atan2(e[this.along ? 8 : 0]!, e[this.along ? 10 : 2]!) }; }
  get length(): number { return this.long * 2; }
  /** Half its length, from one of them to the other, and half its width between two hands of one. */
  private get long(): number { return (this.along ? this.size.z : this.size.x) / 2; } private get wide(): number { return (this.along ? this.size.x : this.size.z) / 2; }
  /** Puts it down where it is, for good. */
  lays(): void {
    if (this.laid_ || !this.up) { this.w = 0; return; } this.laid_ = true; this.up = false; const o = this.o, m = new Vector3().addVectors(this.a.root.position, this.b.root.position).multiplyScalar(0.5), f = this.g.world.ground(m.x, m.z, m.y + 0.5); this.begin(); const d = vb.subVectors(this.b.root.position, this.a.root.position), yaw = Math.atan2(d.x, d.z) + (this.along ? 0 : -Math.PI / 2); qa.setFromAxisAngle(Y, yaw); va.copy(this.mid).applyQuaternion(qa); this.pos.set(m.x - va.x, (f.none ? m.y : f.y) - (this.mid.y - this.size.y / 2), m.z - va.z); this.rot.copy(qa); o.position.copy(this.pos); o.quaternion.copy(this.rot); o.updateMatrixWorld(true);
  }
  private begin(): void { this.from.p.copy(this.o.position); this.from.q.copy(this.o.quaternion); this.from.u = 0; }
  /** The clock, once a step: at its seconds it leaves the ground and comes back to it. */
  at(t: number): void {
    this.t = t; const { s, o } = this; if (!this.up && !this.laid_ && t >= s.takes) { this.up = true; this.who.takesUp(o); if (o.parent !== this.g.scene) { o.updateWorldMatrix(true, false); const p = new Vector3(), q = new Quaternion(); o.matrixWorld.decompose(p, q, va); o.removeFromParent(); this.g.scene.add(o); o.position.copy(p); o.quaternion.copy(q); } this.begin(); this.high = 0; }
    if (this.up && t >= (s.lays ?? Infinity)) this.lays();
  }
  /** In every picture: where it is by now, by where all four hands are in the recordings. */
  private settle(dt: number): void {
    const { s, o, a, b } = this;
    const near = this.t > s.takes - 0.4 && this.t < (s.lays ?? Infinity) + 0.05; this.w = Math.max(0, Math.min(1, this.w + ((near ? dt : -dt) / 0.35))); this.from.u = Math.min(1, this.from.u + dt / 0.3); if (!this.up) { if (this.laid_ && this.from.u < 1) { const u = smooth(this.from.u); o.position.lerpVectors(this.from.p, this.pos, u); o.quaternion.slerpQuaternions(this.from.q, this.rot, u); o.updateMatrixWorld(true); } return; }
    const ha = (a.bare.left.y + a.bare.right.y) / 2, hb = (b.bare.left.y + b.bare.right.y) / 2, floor = (a.root.position.y + b.root.position.y) / 2, carried = s.high !== undefined && this.walking, y = carried ? floor + s.high! : (ha + hb) / 2, tilt = carried ? 0 : Math.atan2(hb - ha, Math.max(0.5, this.long * 2)), k = this.high ? 1 - Math.exp(-dt * 14) : 1; this.high += (y - this.high) * k; this.tilt += (Math.max(-0.5, Math.min(0.5, tilt)) - this.tilt) * k;
    const m = new Vector3().addVectors(a.root.position, b.root.position).multiplyScalar(0.5), d = vb.subVectors(b.root.position, a.root.position); if (!carried) { const c = new Vector3().add(a.bare.left).add(a.bare.right).add(b.bare.left).add(b.bare.right).multiplyScalar(0.25); m.x = c.x; m.z = c.z; } qa.setFromAxisAngle(Y, Math.atan2(d.x, d.z)); qb.setFromAxisAngle(X, -this.tilt); qa.multiply(qb); if (!this.along) qa.multiply(qb.setFromAxisAngle(Y, -Math.PI / 2)); this.rot.copy(qa); const g = new Vector3(this.mid.x, this.mid.y - this.size.y / 2 + this.grip, this.mid.z).applyQuaternion(qa); this.pos.set(m.x - g.x, this.high - g.y, m.z - g.z); const u = smooth(this.from.u); o.position.lerpVectors(this.from.p, this.pos, u); o.quaternion.slerpQuaternions(this.from.q, this.rot, u); o.updateMatrixWorld(true);
  }
  /** How high over its lowest edge one takes hold of it. */ private get grip(): number { return this.s.bars ? this.size.y / 2 : Math.min(0.03, this.size.y / 2); }
  /** What the hands of one of the two do: 0 the first, 1 the other one. */
  of(i: 0 | 1): Worker & { step(dt: number): boolean } {
    const me = this; let done = false; return { step: () => !done, busy: () => me.w > 0.3, hands(b: Body, dt: number): void { if (i === 0) me.settle(dt); if (me.laid_ && me.w <= 0) done = true; if (me.w <= 0.003) return; for (const side of ['left', 'right'] as const) me.lay(b, i, side); }, lean(b: Body): void { if (me.w <= 0.003) return; for (const side of ['left', 'right'] as const) { me.where(b, i, side); const far = Math.min(0.3, b.short(side, at_.at, way)); if (far > 0) b.follow(side, way, far * me.w * 0.5); } } };
  }
  private where(b: Body, i: 0 | 1, side: 'left' | 'right'): void {
    const f = side === 'left' ? 1 : -1, e = i ? 1 : -1, x = f * -e * Math.min(this.wide + (this.s.bars ? -0.02 : 0.005), 0.34), z = e * Math.max(0.05, this.long - (this.s.bars ? 0.1 : 0.09)), y = this.mid.y - this.size.y / 2 + this.grip, M = this.o.matrixWorld, to = (X: number, Y_: number, Z: number, out: Vector3) => (this.along ? out.set(X, Y_, Z) : out.set(Z, Y_, -X)); to(x, y, z, grip.at); grip.at.x += this.mid.x; grip.at.z += this.mid.z; grip.at.applyMatrix4(M); const inX = -Math.sign(x);
    if (this.s.bars) { to(0, -1, 0, grip.fingers).transformDirection(M); to(inX, -0.15, 0, grip.palm).transformDirection(M); grip.shape = 'tube'; } else { to(inX * 0.55, -0.1, -e * 0.85, grip.fingers).transformDirection(M); to(inX * 0.6, 0.8, 0, grip.palm).transformDirection(M); grip.shape = 'hook'; } grip.turns = true; grip.elbow.set(0, 0, 0); bring(b, grip, side, at_);
  }
  private lay(b: Body, i: 0 | 1, side: 'left' | 'right'): void { this.where(b, i, side); b.put(side, at_.at, at_.turn, at_.elbow, 0.4, smooth(this.w)); b.curl(side, HAND[at_.shape][2], smooth(this.w)); }
}
