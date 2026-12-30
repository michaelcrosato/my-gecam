import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { Car } from '../vehicles/car.ts';
import type { CarDoor, P3, SeatName } from '../vehicles/doors.ts';
import type { Body, Layer, Worker } from './body.ts';
import { OnHandle } from './handle.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { axisAngle, J } from './rig.ts';

type Side = 'left' | 'right';
const RAD = Math.PI / 180, SIDES = ['left', 'right'] as const, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), lerp = (a: number, b: number, t: number) => a + (b - a) * t, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const TRUNK = [J.spine, J.chest, J.upperChest, J.neck], turns = new Float64Array(16), e4 = new Float64Array(4);
const UP = new Vector3(0, 1, 0), va = new Vector3(), vb = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), M = new Matrix4();
/** Where hips and seat meet in the recordings of people who sit down on a chair: that high. */
/** How far he opens it: as far as he needs, and no further than his arm gets it back from the seat. */
const OPEN = 0.8;
const CHAIR = 0.46;

/** Feet on their way over the threshold, trunk and head under the edge of the roof. */
class Climb implements Worker {
  /** In the world: where the ankles are, and how much that counts against what the recording does. */
  readonly foot = { left: new Vector3(), right: new Vector3() }; readonly w = { left: 0, right: 0 }; readonly pitch = { left: 0, right: 0 };
  trunk: number[] = [0, 0, 0]; head: number[] = [0, 0, 0]; gone = false;
  /** Where the joint of his head is to be, in the car's own space, and how much that counts: his trunk leans that way from the hips up. */ readonly to = new Vector3(); aim = 0; private readonly car: Car; constructor(car: Car) { this.car = car; }
  lean(b: Body): void {
    if (this.aim < 0.003) return; const sk = b.sk, P = sk.P, s = J.spine * 3, h = J.head * 3; this.car.object.localToWorld(va.copy(this.to)).applyMatrix4(b.back); const tx = va.x - P[s], ty = va.y - P[s + 1], tz = va.z - P[s + 2];
    for (let i = 0; i < 4; i++) { // four joints share it, so it takes a few turns until the head is on that line
      const x = P[h] - P[s], y = P[h + 1] - P[s + 1], z = P[h + 2] - P[s + 2], cx = y * tz - z * ty, cy = z * tx - x * tz, cz = x * ty - y * tx, l = Math.hypot(cx, cy, cz), a = Math.atan2(l, x * tx + y * ty + z * tz) * (i ? 1 : this.aim); if (l < 1e-5 || Math.abs(a) < 0.004 || (i && this.aim < 0.999)) return; axisAngle(e4, cx, cy, cz, Math.min(1.1, a) * (this.aim < 0.999 ? 0.38 : 0.34)); for (let k = 0; k < 4; k++) for (let c = 0; c < 4; c++) turns[k * 4 + c] = e4[c]!; sk.chain(TRUNK, turns);
    }
  }
  step(): boolean { return !this.gone; }
  busy(): boolean { return false; }
  hands(): void {}
  legs(b: Body): void {
    const P = b.sk.P; for (const s of SIDES) { const w = this.w[s]; if (w < 0.003) continue; const j = J[s + 'Foot'] * 3, a = J[s + 'UpperLeg'], k = J[s + 'LowerLeg']; va.copy(this.foot[s]).applyMatrix4(b.back); const x = lerp(P[j], va.x, w), y = lerp(P[j + 1], va.y, w), z = lerp(P[j + 2], va.z, w), h = a * 3; b.sk.reach(a, k, J[s + 'Foot'], x, y, z, P[h] + (s === 'left' ? 0.12 : -0.12), P[h + 1] + 0.35, P[h + 2] + 0.8, 0.75 * w); }
  }
}

/** Whoever sits in a car has his feet on its floor, before the seat, and not through it. */
export class FeetIn implements Worker {
  gone = false; private readonly car: Car; private readonly feet: readonly [P3, P3]; w = 1; constructor(car: Car, feet: readonly [P3, P3]) { this.car = car; this.feet = feet; }
  step(): boolean { return !this.gone; } busy(): boolean { return false; } hands(): void {}
  legs(b: Body): void {
    if (this.gone || this.w < 0.01) return; const P = b.sk.P; for (const [i, s] of SIDES.entries()) { const f = this.feet[i]!, j = J[s + 'Foot'], a = J[s + 'UpperLeg'], h = a * 3; this.car.object.localToWorld(va.set(f[0], f[1] + 0.085, f[2] + 0.05)).applyMatrix4(b.back); const k = this.w, x = lerp(P[j * 3], va.x, k), y = lerp(P[j * 3 + 1], va.y, k), z = lerp(P[j * 3 + 2], va.z, k); b.sk.reach(a, J[s + 'LowerLeg'], j, x, y, z, P[h] + (s === 'left' ? 0.09 : -0.09), P[h + 1] + 0.6, P[h + 2] + 0.35, 0.6 * k); }
  }
}

/**
 * Into a car and out of it, as people do: up to the door, hand on the handle, the door swings; round with his back to the seat, down with the head low, one leg after the other over the threshold, and the door is drawn shut from inside. Out: the
 * same the other way round, and from outside he pushes it shut. All places are the car's own (vehicles/doors.ts), so it fits a sports car and a van.
 */
export class Boarding implements Done {
  done = false; /** He stands by his own strength no more, or not yet: the car says where he is. */ holds = false;
  readonly car: Car; readonly door: CarDoor; readonly seat: SeatName; readonly out: boolean; private readonly g: Game; private readonly p: Person;
  private back_: number | null = null; private last = -1; private stage: 'goes' | 'turns' | 'takes' | 'opens' | 'steps' | 'sits' | 'swings' | 'reaches' | 'shuts' | 'settles' | 'rises' | 'clears' = 'goes'; private t = 0; private all = 0; private way: Done | null = null; private hand: OnHandle | null = null; private readonly climb: Climb; private layer: Layer | null = null;
  private readonly at = new Vector3(); private h = 0; private readonly from: { p: Vector3; q: Quaternion } = { p: new Vector3(), q: new Quaternion() }; private readonly to: { p: Vector3; q: Quaternion } = { p: new Vector3(), q: new Quaternion() }; private readonly feet = { left: new Vector3(), right: new Vector3() }; private readonly inside = { left: new Vector3(), right: new Vector3() }; private readonly shuts: boolean; private readonly s: -1 | 1; private low = 0; private leaf = 0; private taken = 0; private readonly brisk: number;
  constructor(g: Game, p: Person, car: Car, door: CarDoor, o: { out: boolean; shuts: boolean; brisk?: number }) {
    this.g = g; this.p = p; this.car = car; this.door = door; this.seat = door.seat!.name; this.out = o.out; this.shuts = o.shuts; this.s = door.side as -1 | 1; this.brisk = o.brisk ?? 1; this.climb = new Climb(car); p.body.workers.push(this.climb);
    if (o.out) { this.holds = true; this.stage = 'reaches'; this.grab(this.outer, 0.4); return; }
    const s = door.stand(p.position); this.at.copy(s.at); this.h = s.facing; this.way = p.position.distanceTo(this.at) > 0.25 ? p.goesTo(this.at, 0.2) : null; if (door.isOpen) this.stage = 'goes';
  }
  /** The hand on the side of the door, for somebody who sits there and looks ahead. */
  private get outer(): Side { return this.s < 0 ? 'left' : 'right'; }
  private grab(side: Side, go: number): void { if (this.hand) this.hand.want = 0; const h = new OnHandle(this.p.body, this.door, side, this.p.position); h.go = go / this.brisk; h.help = 0.42; this.p.body.workers.push(h); this.hand = h; }
  private world(q: P3, out: Vector3): Vector3 { return this.car.object.localToWorld(out.set(q[0], q[1], q[2])); }
  /** The heading of somebody in the car who looks so many degrees to the right of where it goes. */
  private heading(right: number): number { const e = this.car.object.matrixWorld.elements; return Math.atan2(-e[8]!, e[10]!) / RAD + right; }
  private next(s: Boarding['stage']): true { this.stage = s; this.t = 0; return true; }
  /** Puts him somewhere between two places that the car knows, and turns him with it. */
  private put(p: Vector3, q: Quaternion): void { const o = this.p; o.position.copy(p); o.object.quaternion.copy(q); vb.set(0, 0, 1).applyQuaternion(q); o.turnedTo(Math.atan2(vb.x, -vb.z) / RAD); }
  private upright(h: number, out: Quaternion): Quaternion { return out.setFromAxisAngle(UP, Math.PI - h * RAD); }
  /** Hips on the edge of the cushion, his back to the inside: where that is, on the ground. */
  private edge(out: Vector3): Vector3 { const q = this.door.seat!, x = q.outer - this.s * 0.13; this.world([x, 0, q.at[2] - 0.02], out); const f = this.g.world.ground(this.at.x, this.at.z, this.at.y + 0.3); out.y = f.none ? this.at.y : f.y; return out; }

  /** Once a step. False when nothing of it is left. */
  step(dt: number): boolean {
    if (this.last === this.g.engine.tick) return !this.done; this.last = this.g.engine.tick; const { p, car, door } = this; this.t += dt; if ((this.all += dt) > 22 || !p.object.parent || !(p.fit || this.holds) || car.wrecked) { this.stop(); return false; } const b = p.body, k = this.brisk; if (this.back_ !== null) { const d = this.back_ - b.lean[0]; b.lean[0] += d * (1 - Math.exp(-5 * dt)); if (Math.abs(d) < 0.004) { b.lean[0] = this.back_; this.back_ = null; } } // the backrest takes him, or lets him go, and not from one picture to the next
    switch (this.stage) {
      case 'goes': {
        if (this.way && !this.way.done) return true; if (Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.8) { this.g.log(`${p.name} does not get to the ${door.name.replace('_', ' ')} door: no way leads there`); this.stop(); return false; }
        if (door.isOpen) { this.reachStep(); return this.next('steps'); } p.stepTo(this.at, Math.max(0.25, Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) / 1.1)); p.turnTo(this.h); p.glanceAt(this.world(door.handle, new Vector3()), 0.8); return this.next('turns');
      }
      case 'turns': if (this.t < 1.5 && (this.t < 0.12 || Math.abs(wrap(p.heading - this.h)) > 30)) return true; this.grab(door.stand(p.position).hand, 0.38); return this.next('takes');
      case 'takes': if (!this.hand!.there) return true; if (door.locked) { if (this.t < this.hand!.go + dt * 1.5) door.noise('locked'); if (this.t < 1.2) return true; this.g.log(`${p.name}: the ${door.name.replace('_', ' ')} door is locked`); this.stop(); return false; } if (this.t < this.hand!.go + 0.08) return true; door.noise('take'); door.hand = p; door.noise('open'); return this.next('opens');
      case 'opens': { // the leaf comes round before him; he leans back from it a little and gives way with half a step
        const u = clamp((this.t * k) / 0.85, 0, 1); door.amount = OPEN * smooth(u); const e = this.world(door.edge, va), away = p.position.clone().sub(e).setY(0); if (u > 0.2 && u < 0.7 && away.length() < 0.45) p.nudge(away.normalize().x * 0.5, away.z * 0.5, 0.08); if (this.hand!.want && u > 0.72) { this.hand!.want = 0; } if (u < 1) return true; door.hand = null; this.reachStep(); return this.next('steps');
      }
      case 'steps': { // into the opening, and round until the seat is behind him
        const far = Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z), off = Math.abs(wrap(p.heading - this.h)); if (this.t < 2.2 && (far > 0.03 || off > 12)) return true; this.sit(); return this.next('sits');
      }
      case 'sits': {
        const l = this.layer!, u = clamp((l.t - l.from) / (l.until - l.from), 0, 1), e = smooth((u - 0.12) / 0.62); va.lerpVectors(this.from.p, this.to.p, e); this.put(va, this.from.q); const duck = Math.sin(Math.PI * clamp((u - 0.15) / 0.95, 0, 1)); this.climb.head = [12 * duck, 0, 0]; this.outside(this.climb.to); this.climb.aim = smooth((u - 0.38) / 0.4); b.seat = this.low * smooth((u - 0.2) / 0.5); if (u < 0.86) return true; this.turnIn(); return this.next('swings');
      }
      case 'swings': {
        const T = 1.25 / k, u = clamp(this.t / T, 0, 1), e = smooth((u - 0.04) / 0.92); va.lerpVectors(this.from.p, this.to.p, e); qa.slerpQuaternions(this.from.q, this.to.q, e); this.put(va, qa); b.seat = this.low * (1 - e); this.legsOver(u, 1); const duck = Math.sin(Math.PI * smooth(u)); this.under(smooth(u * 1.08), this.climb.to); this.climb.aim = 1 - smooth((u - 0.8) / 0.2); this.climb.head = [16 * duck, 0, this.s * 10 * duck]; b.grip.left = b.grip.right = 0;
        // While he still looks out he takes hold of the door, and brings it along as he turns in: later it would be out of his reach.
        if (this.shuts && door.fromInside && !door.slides) { if (u > 0.12 && this.hand?.want !== 1) this.grab(this.outer, 0.5); if (this.hand?.want === 1) { this.hand.stands(p.position); if (this.hand.there) { if (door.hand !== p) { door.hand = p; this.leaf = door.amount; this.taken = u; } door.amount = lerp(this.leaf, Math.min(this.leaf, 0.6), smooth((u - this.taken) / Math.max(0.1, 1 - this.taken))); } } }
        if (u < 1) return true; this.climb.trunk = [0, 0, 0]; this.climb.head = [0, 0, 0]; p.seated_(car, this.seat, this.layer!); this.back_ = b.lean[0]; b.lean[0] = 0; if (!this.shuts || !door.fromInside) return this.next('settles'); if (this.hand?.want !== 1) this.grab(this.outer, 0.42); if (door.hand === p) door.hand = null; return this.next('shuts');
      }
      case 'shuts': { // reaches out for the pull, and the leaf comes home with the arm
        this.settle(dt, this.outer === 'left' ? 'right' : 'left'); if (!this.hand!.there) { this.hand!.stands(p.position); return true; } if (door.hand !== p) { door.hand = p; this.t = 0; this.low = door.amount; } const u = clamp((this.t * k) / 0.62, 0, 1); door.amount = this.low * (1 - u ** 1.8); if (u < 1) return true; door.noise('close'); door.hand = null; this.hand!.want = 0; return this.next('settles');
      }
      case 'settles': { const l = this.settle(dt, 'left'), r = this.settle(dt, 'right'); if (this.t < 0.2 || !l || !r) return true; this.end(); return false; }
      // ---- and out again
      case 'reaches': { this.hand!.stands(p.position); const near = this.outer === 'left' ? 'left' : 'right'; b.grip[near] = Math.max(0, b.grip[near] - dt * 3); if (!this.hand!.there) return true; if (door.locked) { door.noise('locked'); this.stop(); return false; } door.noise('take'); door.hand = p; door.noise('open'); return this.next('rises'); }
      case 'rises': { // pushes the door open, turns out, feet to the ground
        const o = clamp((this.t * k) / 0.6, 0, 1); if (door.hand === p) { door.amount = Math.max(door.amount, OPEN * smooth(o)); if (o >= 0.75) { this.hand!.want = 0; } if (o >= 1) door.hand = null; } b.grip.left = Math.max(0, b.grip.left - dt * 3); b.grip.right = Math.max(0, b.grip.right - dt * 2.4); if (this.t < 0.4 / k) return true;
        if (!this.layer) { const l = b.lean[0]; p.unseated_(); b.lean[0] = l; this.back_ = 0; this.turnOut(); } const T = 1.15 / k, u = clamp((this.t - 0.4 / k) / T, 0, 1), e = smooth(u); va.lerpVectors(this.from.p, this.to.p, e); qa.slerpQuaternions(this.from.q, this.to.q, e); this.put(va, qa); b.seat = this.low * e; this.legsOver(u, -1); const duck = Math.sin(Math.PI * smooth(u * 0.8 + 0.1)); this.under(1 - e, this.climb.to); this.climb.aim = smooth(u / 0.22); this.climb.head = [16 * duck, 0, this.s * 8 * duck]; if (u < 1) return true; this.standUp(); return this.next('clears');
      }
      case 'clears': {
        const l = this.layer!, u = clamp((l.t - l.from) / (l.until - l.from), 0, 1), e = smooth((u - 0.18) / 0.62); if (!this.holds) for (const s of SIDES) this.climb.w[s] = Math.max(0, this.climb.w[s] - dt * 5); if (this.holds) { va.lerpVectors(this.from.p, this.to.p, e); this.put(va, this.from.q); const duck = Math.sin(Math.PI * clamp(u * 1.25, 0, 1)); this.outside(this.climb.to); this.climb.aim = 1 - smooth((u - 0.08) / 0.34); this.climb.head = [10 * duck, 0, 0]; b.seat = this.low * (1 - smooth((u - 0.2) / 0.5)); if (u < 0.93) return true; this.holds = false; b.seat = 0; this.climb.trunk = [0, 0, 0]; this.climb.head = [0, 0, 0]; b.replant(); p.stands_(); if (!this.shuts) { this.end(); return false; } const s = door.stand(p.position, true); this.at.copy(s.at); this.h = s.facing; p.stepTo(this.at, 0.6); p.turnTo(this.h); this.t = 0; return true; }
        // From outside he gives it a push.
        if (this.hand?.want !== 1) { if (this.t < 0.5 && Math.abs(wrap(p.heading - this.h)) > 40) return true; this.grab(door.stand(p.position, true).hand, 0.34); return true; } if (!this.hand.there) return true; if (door.hand !== p) { door.hand = p; this.low = door.amount; this.t = 0; } const x = clamp((this.t * k) / 0.55, 0, 1); door.amount = this.low * (1 - x ** 1.6); const q = this.world(door.edge, va); vb.set(q.x - p.position.x, 0, q.z - p.position.z); { const lacks = this.hand.lacks, far = vb.length(); if (far > 0.45 && (lacks > 0.01 || (x > 0.35 && far > 0.62))) p.nudge(vb.normalize().x * clamp(0.5 + lacks * 6, 0.5, 1.3), vb.z * clamp(0.5 + lacks * 6, 0.5, 1.3), 0.08); } /* and goes after it */ if (x < 1) return true; door.noise('close'); door.hand = null; this.hand.want = 0; this.end(); return false;
      }
    }
  }
  /** His head while his hips are on the edge of the cushion: before him, outside, lower than the roof. In the car's space. */
  private outside(out: Vector3): Vector3 { const q = this.door.seat!, k = this.p.scale_; return out.set(q.outer + this.s * (0.3 * k), Math.min(q.at[1] + 0.66 * k, this.door.roof ? this.door.roof.y - 0.1 : 9), q.at[2] - 0.1); }
  /** His head on its way in, 0 outside .. 1 in his place: under the edge of the roof half-way. */
  private under(u: number, out: Vector3): Vector3 {
    const q = this.door.seat!, r = this.door.roof, a = this.outside(out), ax = a.x, ay = a.y, az = a.z, [ex, ey, ez] = q.eyes, bx = ex, by = ey - 0.12, bz = ez + 0.06; if (!r) return out.set(lerp(ax, bx, u), lerp(ay, by, u), lerp(az, bz, u)); const mx = r.x - this.s * 0.02, my = Math.min(r.y - 0.29, (ay + by) / 2 + 0.05), mz = lerp(az, bz, 0.35), c = (m: number, p: number, n: number) => 2 * m - (p + n) / 2, v = 1 - u;
    return out.set(v * v * ax + 2 * u * v * c(mx, ax, bx) + u * u * bx, v * v * ay + 2 * u * v * c(my, ay, by) + u * u * by, v * v * az + 2 * u * v * c(mz, az, bz) + u * u * bz);
  }
  private reachStep(): void { const { p, door } = this; this.world(door.step, this.at); const f = this.g.world.ground(this.at.x, this.at.z, p.position.y + 0.4); this.at.y = f.none ? p.position.y : f.y; this.h = this.heading(this.s * 72); const far = p.position.distanceTo(this.at); p.stepTo(this.at, clamp(far / 1.1, 0.35, 0.9) / this.brisk); p.turnTo(this.h); }
  private sit(): void {
    const { p } = this, c = p.recording('m_sit_down_chair_01', 'f_sit_down_chair_01'), until = c.seconds - (c.name[0] === 'f' ? 1.5 : 0.35), from = c.name[0] === 'f' ? 0.5 : 0.15; this.layer = p.boards_('sit_car', c, { fade: 0.28, from, until, speed: ((until - from) / 1.35) * this.brisk }); this.holds = true; for (const s of SIDES) { this.climb.foot[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.climb.w[s] = 1; } /* his feet stay where they are while he sits down */ this.from.p.copy(p.position); this.upright(p.heading, this.from.q); this.edge(this.to.p); this.low = this.world(this.door.seat!.at, va).y - this.to.p.y - CHAIR * p.scale_;
  }
  /** From the edge of the cushion to his place, looking ahead. */
  private turnIn(): void {
    const { p } = this; for (const s of SIDES) this.feet[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); p.place_(this.car, this.seat, this.to.p, this.to.q); this.layer = p.boards_('sit_car', p.sitting_(this.seat === 'driver'), { fade: 0.8 / this.brisk, loop: true }); const q = this.door.seat!; this.world([q.feet[0][0], q.feet[0][1] + 0.09, q.feet[0][2] + 0.06], this.inside.left); this.world([q.feet[1][0], q.feet[1][1] + 0.09, q.feet[1][2] + 0.06], this.inside.right);
  }
  private turnOut(): void {
    const { p } = this; for (const s of SIDES) this.inside[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); this.world(this.door.step, this.at); const f = this.g.world.ground(this.at.x, this.at.z, this.at.y + 0.6); if (!f.none) this.at.y = f.y; this.edge(this.to.p); this.upright(this.heading(this.s * 78), this.to.q); this.low = this.world(this.door.seat!.at, va).y - this.to.p.y - CHAIR * p.scale_; const c = p.recording('m_sit_stand_up_chair_01', 'f_sit_stand_up_chair_01'); this.layer = p.boards_('sit_car', c, { fade: 0.8 / this.brisk, from: 0.02, until: 0.03, speed: 0.001 });
    // Both feet beside the car, as far apart as he stands, before the edge of the seat.
    vb.set(0, 0, 1).applyQuaternion(this.to.q); const fwd = vb.clone(), left = new Vector3(fwd.z, 0, -fwd.x), sill = this.world([this.door.sill!.x + this.s * 0.2, 0, this.door.seat!.at[2]], new Vector3()); for (const s of SIDES) { const o = this.feet[s].copy(sill).addScaledVector(left, s === 'left' ? 0.11 : -0.11).addScaledVector(fwd, 0.02), g = this.g.world.ground(o.x, o.z, this.at.y + 0.4); o.y = (g.none ? this.at.y : g.y) + 0.1; }
  }
  private standUp(): void { const { p } = this, c = p.recording('m_sit_stand_up_chair_01', 'f_sit_stand_up_chair_01'), from = c.name[0] === 'f' ? 0.45 : 0.2, until = c.seconds - 0.2; this.layer = p.boards_('sit_car', c, { fade: 0.25, from, until, speed: ((until - from) / 1.35) * this.brisk, hold: true }); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); /* he comes to stand over his feet, which stay where he has put them */ vb.set(0, 0, 1).applyQuaternion(this.from.q); this.to.p.addVectors(this.feet.left, this.feet.right).multiplyScalar(0.5).addScaledVector(vb, -0.02).setY(this.at.y); }
  /** One leg after the other over the threshold: the one towards the nose of the car first when he gets in, the other one first when he gets out. `way` 1: in. */
  private legsOver(u: number, way: 1 | -1): void {
    const first: Side = (this.s < 0) === (way > 0) ? 'right' : 'left', sill = this.door.sill!, top = this.world([sill.x, sill.y + 0.17, this.door.seat!.at[2]], vb).y; for (const s of SIDES) {
      const lead = s === first, a = lead ? 0.02 : 0.32, e = swing((u - a) / (lead ? 0.6 : 0.64)), A = way > 0 ? this.feet[s] : this.inside[s], B = way > 0 ? this.inside[s] : this.feet[s], o = this.climb.foot[s].lerpVectors(A, B, e), over = Math.max(0, top - Math.max(A.y, B.y)) + 0.05; o.y += Math.sin(Math.PI * e) * over + Math.max(0, (top - o.y) * Math.sin(Math.PI * e) ** 0.5 - Math.sin(Math.PI * e) * over); // round the front of the opening, where there is room for a knee
      va.set(0, 0, -1).transformDirection(this.car.object.matrixWorld); o.addScaledVector(va, Math.sin(Math.PI * e) * 0.1); this.climb.w[s] = 1; // to the end: from there on it is the car's floor that has them (FeetIn)
    }
  }
  private settle(dt: number, s: Side): boolean { if (s !== this.outer) this.p.slides_(dt); const g = this.p.body.grip; g[s] = Math.min(1, g[s] + dt * 2.2 * this.brisk); return g[s] >= 1; }
  private end(): void { if (this.back_ !== null) { this.p.body.lean[0] = this.back_; this.back_ = null; } this.climb.gone = true; if (this.hand) this.hand.want = 0; this.done = true; if (!this.out) this.p.body.grip.left = this.p.body.grip.right = 1; }
  /** Broken off: a hand lets go of the door, and who is half inside sits, who is half outside stands. */
  stop(): void {
    if (this.done) return; const { p } = this; if (this.door.hand === p) this.door.hand = null; const half = this.holds && !p.riding; this.end(); if (half && p.alive) { if (this.out || this.stage === 'sits') { this.holds = false; p.position.copy(this.at); p.body.seat = 0; p.stands_(); } else p.seated_(this.car, this.seat, this.layer!); } this.holds = false;
  }
}
void M; void qb;
