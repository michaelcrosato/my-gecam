import { Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { Car } from '../vehicles/car.ts';
import type { P3 } from '../vehicles/doors.ts';
import type { Body, Layer, Worker } from './body.ts';
import { still, through } from './boarding.ts';
import { OnHandle } from './handle.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { axisAngle, J } from './rig.ts';

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), lerp = (a: number, b: number, t: number): number => a + (b - a) * t, wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180, smooth = (x: number): number => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), e4 = new Float64Array(4);
/** On its stand it leans so far (vehicles/stand.ts), on the leg of its rider only a little: radians, to the left. A short leg gets it further down. */
const STAND = -0.19, LEG = -0.05;
/** Seconds: getting on, getting off, and a foot on its way between peg and ground. */
const ON = 2.5, OFF = 2.4, STEP = 0.36;
/** Where he stands before he gets on, and again when he is off: to the left of the saddle and behind the peg, and how far he looks towards it, degrees. */
const BESIDE = { x: -0.43, z: 0.3, turn: 24 };
/** A foot: on its peg or on the ground, or on its way there. */
interface Foot { ground: boolean; t: number; /** So far ahead of its place it is put down, for the machine rolls on. */ lead: number; /** Where it set off, in the world or, if it was on its peg, in the space of the machine. */ readonly from: Vector3; own: boolean; /** Where it stands. */ readonly at: Vector3; /** Where it is now. */ readonly now: Vector3 }
/** How he gets on, 0 beside it .. 1 in the saddle, in the space of the machine: his hips, the ankle of the leg that goes over, where he looks, how far he bows and to which side. */
interface Way { hips: number[][]; ankle: number[][]; yaw: number[][]; bow: number[][] }
/** Where he stands beside it, in the world: his hips and both ankles; and how far he looks towards it, degrees. The machine leans over meanwhile, so his way is laid anew in every step. */
export interface Stands { readonly hips: Vector3; readonly left: Vector3; readonly right: Vector3; readonly turn: number }

/**
 * Whoever sits on a motorcycle: hips on the saddle, feet on the pegs as long as it rolls and on the ground when it stands, the left one first and, if he waits and his legs are long enough, the right one too; it leans on his leg meanwhile. In a bend his
 * head stays more upright than the machine and looks where the road goes. The same body gets on and off: then `u` says how far he is.
 */
export class Astride implements Worker {
  gone = false; u = 1; stands: Stands | null = null; private way: Way | null = null; /** How much all this counts against how he would stand by himself: it comes when he begins, and goes when he is off. */ private w = 1; off = false; readonly trunk: [number, number, number] = [0, 0, 0]; readonly head: [number, number, number] = [0, 0, 0];
  private readonly g: Game; private readonly p: Person; readonly car: Car; private readonly S: NonNullable<Car['data']['saddle']>; private readonly foot: Record<Side, Foot>; private waits = 0; private rolls = 0; private was = 0; private bends = 0; /** Metres that his left leg is too short for the ground as he sits. */ private lacks = 0;
  constructor(g: Game, p: Person, car: Car) {
    this.g = g; this.p = p; this.car = car; this.S = car.data.saddle!; const rolls = Math.abs(car.speed) > 0.6, make = (ground: boolean): Foot => ({ ground, t: 1, lead: 0, from: new Vector3(), own: false, at: new Vector3(), now: new Vector3() }); this.foot = { left: make(!rolls), right: make(false) }; car.object.updateWorldMatrix(true, false); this.waits = 9;
    for (const s of SIDES) { const f = this.foot[s]; f.at.copy(this.beneath(s, va)); f.now.copy(f.ground ? f.at : this.peg(s, va)); } p.body.workers.push(this); car.onLeg = rolls ? 0 : LEG;
  }
  private get size(): number { return this.p.body.proto.hip * this.p.body.scale[1] / 0.93; }
  world(q: P3 | readonly number[], out: Vector3): Vector3 { return this.car.object.localToWorld(out.set(q[0]!, q[1]!, q[2]!)); }
  /** The ankle over the peg, the middle of the sole on it. */
  private peg(s: Side, out: Vector3): Vector3 { const [x, y, z] = this.S.peg, k = this.size; return this.world([s === 'left' ? -x : x, y + 0.092 * k, z + 0.045 * k], out); }
  /** Where a foot has its place on the ground: a little before the peg, where the shin passes it; or `ahead` of that, metres towards the back, for a foot under which it rolls backwards. */
  private beneath(s: Side, out: Vector3, ahead = 0): Vector3 { const o = this.car.object.position, h = (this.car.heading * Math.PI) / 180, x = (s === 'left' ? -0.3 : 0.3), z = -0.035 + ahead; out.set(o.x + Math.cos(h) * x - Math.sin(h) * z, 0, o.z + Math.sin(h) * x + Math.cos(h) * z); return this.ground(out); }
  ground(out: Vector3): Vector3 { const f = this.g.world.ground(out.x, out.z, this.car.position.y + 0.6); out.y = (f.none ? this.car.position.y : f.y) + 0.092 * this.size; return out; }

  /** Once a step of the game: which foot goes where. */
  step(dt: number): boolean {
    if (this.off) { this.w -= dt * 2; if (this.w <= 0) this.gone = true; return !this.gone; } if (!this.stands && this.p.riding !== this.car.object) this.gone = true; /* he fell off it, or a film was cut */ if (this.gone) { this.car.onLeg = null; return false; } this.fresh = Math.min(1, this.fresh + dt * 5); const { car, foot: { left, right } } = this, v = Math.abs(car.speed), gas = (car.controls.throttle ?? 0) > 0.03, slower = v < this.was - 0.002; this.was = v; this.waits = v < 0.12 ? this.waits + dt : 0; if (this.stands) { this.along(); return true; }
    this.rolls = car.speed < (this.rolls > 0.25 ? -0.03 : -0.1) ? this.rolls + dt : 0; const back = this.rolls > 0.25, lead = back ? 0.16 : 0; /* it has no reverse gear: he walks it back with his feet, one after the other. Its springs throw it back a little at every stop: that is not meant */
    const goes = (f: Foot, ground: boolean): void => { if (f.ground === ground) return; f.ground = ground; f.t = 0; f.lead = lead; f.own = ground; f.from.copy(f.now); if (f.own) car.object.worldToLocal(f.from); };
    if (left.ground ? !back && v > 0.4 && !slower : back || (v < 1.1 && slower) || v < 0.2) goes(left, !left.ground); if (right.ground ? !back && (v > 0.12 || gas) : back || (this.waits > 1.4 && !gas && this.lacks < 0.05)) goes(right, !right.ground);
    const gone = (f: Foot, s: Side): number => Math.hypot(f.at.x - this.beneath(s, va).x, f.at.z - va.z), farther: Side = gone(left, 'left') > gone(right, 'right') ? 'left' : 'right';
    for (const s of SIDES) { const f = this.foot[s], o = this.foot[s === 'left' ? 'right' : 'left']; if (f.t >= 1 && f.ground && gone(f, s) > (back ? 0.14 : 0.2) && (!back || (o.t >= 1 && s === farther))) { f.t = 0; f.lead = lead; f.own = false; f.from.copy(f.at); } /* it rolls on under him: another step */
      const to = f.ground ? this.beneath(s, va, f.lead) : this.peg(s, va); if (f.t < 1) { f.t = Math.min(f.ground && !back && v > 0.12 ? 0.985 : 1, f.t + dt / STEP); /* it hovers over the ground until the machine stands */ const e = swing(f.t), up = Math.sin(Math.PI * f.t); vb.copy(f.from); if (f.own) car.object.localToWorld(vb); f.now.lerpVectors(vb, to, e); f.now.y += up * 0.045; f.now.addScaledVector(vc.set(s === 'left' ? -1 : 1, 0, 0).transformDirection(car.object.matrixWorld), up * 0.05); if (f.t >= 1) f.at.copy(f.now); } else f.now.copy(f.ground ? f.at : to); }
    // It leans on the leg that stands; on both it stands upright.
    const l = left.ground ? 1 : 0, r = right.ground ? 1 : 0; car.onLeg = l && !r ? LEG - clamp(this.lacks * 0.7, 0, 0.07) : 0; const lie = (car as unknown as { lean: number }).lean; this.bends += (lie - this.bends) * (1 - Math.exp(-6 * dt)); const on = clamp(v / 3, 0, 1); this.head[1] = (-this.bends / RAD) * 0.4 * on; this.head[2] = (this.bends / RAD) * 0.5; this.trunk[1] = 0; this.trunk[2] = 0; this.leans(dt, clamp((v - 12) * 0.7, 0, 14)); return true;
  }
  /** He bends forward until his elbows are a little bent, whoever he is, and further against the wind: half of it in his back, half of it in the saddle, where his hips tip forward. Degrees. */
  private tips = 7; private forward = 14; private leans(dt: number, wind: number): void { const b = this.p.body, w = b.wheel as unknown as Record<Side, { elements: number[] }> | null; if (!w) return; let most = -9; for (const s of SIDES) { const e = w[s].elements, u = b.jointAt(J[`${s}UpperArm`]!, va), l = b.jointAt(J[`${s}LowerArm`]!, vb), h = b.jointAt(J[`${s}Hand`]!, vc), long = u.distanceTo(l) + l.distanceTo(h); most = Math.max(most, Math.hypot(e[12]! - u.x, e[13]! - u.y, e[14]! - u.z) - long * 0.925); } this.forward = clamp(this.forward + clamp(most / 0.0055, -30, 60) * Math.min(1, dt * 6), -6, 48); this.tips = (this.forward + wind) / 2; this.trunk[0] = this.tips; }

  // ---- on and off
  /** From where he stands (`u` 0), or to where he will stand (`u` 1: he sits, and his feet are where they are). */
  goes(stands: Stands, u: number): void { const { left, right } = this.foot; this.ends = u > 0.5 ? { hips: this.rests(), left: this.car.object.worldToLocal(left.now.clone()), right: this.car.object.worldToLocal(right.now.clone()) } : null; this.stands = stands; this.u = u; this.fresh = u > 0.5 ? 1 : 0; this.along(); }
  private ends: { hips: number[]; left: Vector3; right: Vector3 } | null = null;
  /** His hips when he sits, in the space of the machine: over the leg that stands, and nearer to the tank as long as one does. */
  private rests(dl = this.down('left'), dr = this.down('right')): number[] { const { at } = this.S; return [at[0] - 0.035 * (dl - dr), at[1] + 0.083 * this.size, at[2] - 0.05 * Math.max(dl, dr)]; }
  private down(s: Side): number { const f = this.foot[s]; return f.ground ? swing(f.t) : 1 - swing(f.t); }
  private lay(): void {
    const { S } = this, { hips, right: foot, turn } = this.stands!, k = this.size, own = (v: Vector3): number[] => { const w = this.car.object.worldToLocal(va.copy(v)); return [w.x, w.y, w.z]; }, h = own(hips), a = own(foot), over = S.over + 0.125, back = S.at[2] + clamp(0.63 * k, 0.5, 0.64), [px, py, pz] = S.peg, sits = this.ends?.hips ?? this.rests(1, 0), e = this.ends?.right, peg = e ? [e.x, e.y, e.z] : [px, py + 0.092 * k, pz + 0.045 * k];
    this.way = { hips: [[0, ...h], [0.2, h[0]! + 0.03, h[1]! - 0.015, 0.17], [0.38, h[0]! + 0.05, h[1]! + 0.01, 0.12], [0.54, -0.13, Math.max(h[1]!, sits[1]! + 0.02), 0.13], [0.7, -0.06, sits[1]! + 0.035, 0.16], [0.86, ...sits], [1, ...sits]],
      ankle: [[0, ...a], [0.17, a[0]!, a[1]! + 0.008, a[2]!], [0.26, a[0]!, a[1]! + 0.15, a[2]! + 0.07], [0.36, a[0]! - 0.02, 0.5, back - 0.06], [0.47, -0.2, over - 0.05, back + 0.06], [0.56, 0.07, over + 0.01, back + 0.04], [0.67, 0.33, over - 0.16, back - 0.14], [0.8, Math.max(px + 0.1, peg[0]! + 0.02), 0.55, pz + 0.16], [0.94, ...peg], [1, ...peg]],
      yaw: [[0, turn], [0.3, 32], [0.55, 24], [0.8, 3], [1, 0]], bow: [[0, 2, 0], [0.2, 17, 0], [0.44, 34, 9], [0.6, 30, 6], [0.8, 14, 0], [1, this.tips, 0]] };
  }
  yaw(): number { return through(this.way!.yaw, this.u)[0]!; }
  /** How much of him goes by all this and not by the movement he comes from: which way his knees and his soles point, that comes within a moment. */ private fresh = 1;
  /** Everything of him where it is at `u` of the way. */
  private along(): void {
    this.lay(); const { u, car, foot: { left, right } } = this, w = this.way!; car.onLeg = lerp(STAND, LEG, smooth((u - 0.66) / 0.24)); this.world(through(w.ankle, u), right.now); right.ground = !!this.ends && u > 0.94 && right.ground; right.t = 1; const [f, side] = through(w.bow, u) as [number, number]; this.trunk[0] = f; this.trunk[1] = side; this.head[0] = -f * 0.35; this.head[1] = this.head[2] = 0;
    // First the left one goes close to the machine, before its peg: there it stands, and he over it, until he rides; and it is the last to go away from it.
    const e = clamp((u - 0.03) / 0.17, 0, 1); left.ground = true; left.t = 1; if (this.ends) car.object.localToWorld(va.copy(this.ends.left)); else this.beneath('left', va); if (this.ends) this.ground(va); left.now.lerpVectors(this.stands!.left, va, swing(e)); left.now.y += Math.sin(Math.PI * e) * 0.08; left.at.copy(left.now); this.waits = 0;
  }
  busy(): boolean { return false; }
  hands(): void {}
  legs(b: Body): void {
    const { sk } = b, { P } = sk, { S, u, car } = this, k = this.size, own = (v: Vector3): Vector3 => v.applyMatrix4(b.back), way = this.stands ? this.way : null, W = this.w, F = W * this.fresh, dl = this.down('left'), dr = this.down('right');
    const h = way ? through(way.hips, u) : this.rests(dl, dr); own(this.world(h, va)); if (way && u < 0.88) { // until the saddle carries him no higher than the leg he stands on lets him, on his toes
      own(vb.copy(this.foot.left.now)); const H = J['leftUpperLeg']! * 3, c = J['leftLowerLeg']! * 3, j = J['leftFoot']! * 3, long = Math.hypot(P[H]! - P[c]!, P[H + 1]! - P[c + 1]!, P[H + 2]! - P[c + 2]!) + Math.hypot(P[c]! - P[j]!, P[c + 1]! - P[j + 1]!, P[c + 2]! - P[j + 2]!) + 0.05 * k, x = va.x + P[H]! - P[0]! - vb.x, z = va.z + P[H + 2]! - P[2]! - vb.z, most = vb.y + Math.sqrt(Math.max(0.04, long * long - x * x - z * z)) - (P[H + 1]! - P[1]!), over = va.y - most; if (over > -0.03) va.y -= (over > 0.03 ? over : (over + 0.03) ** 2 / 0.12) * (1 - smooth((u - 0.66) / 0.22)); }
    for (const [i, x] of [va.x, va.y, va.z].entries()) sk.hips[i] = P[i] = lerp(P[i]!, x, W); { const tip = this.tips * RAD * W * (way ? smooth((u - 0.55) / 0.35) : 1); if (Math.abs(tip) > 0.001) { axisAngle(e4, 1, 0, 0, tip); sk.turn(J.hips, e4); } } sk.below(0);
    qa.copy(this.p.object.quaternion).invert(); // what is level in the world, seen from him
    for (const s of SIDES) {
      const f = this.foot[s], l = s === 'left', m = l ? 1 : -1, a = J[`${s}UpperLeg`]!, c = J[`${s}LowerLeg`]!, j = J[`${s}Foot`]!, over = way && !l ? smooth((u - 0.14) / 0.16) * (1 - smooth((u - 0.68) / 0.16)) : 0, on = way && !l ? smooth((u - 0.7) / 0.2) : way ? 0 : 1 - (l ? dl : dr); own(vb.copy(f.now)); const H = a * 3, long = (Math.hypot(P[H]! - P[c * 3]!, P[H + 1]! - P[c * 3 + 1]!, P[H + 2]! - P[c * 3 + 2]!) + Math.hypot(P[c * 3]! - P[j * 3]!, P[c * 3 + 1]! - P[j * 3 + 1]!, P[c * 3 + 2]! - P[j * 3 + 2]!)) * 0.985;
      // A leg that is too short for the ground stands on its toes: the heel comes up, the ball stays where it is.
      let toes = 0; const flat = Math.hypot(vb.x - P[H]!, vb.z - P[H + 2]!), short = P[H + 1]! - vb.y - Math.sqrt(Math.max(0.01, long * long - flat * flat)), stands = 1 - on - over; if (short > 0 && stands > 0.01) { const up = Math.min(short, 0.13 * k) * stands; toes = Math.asin(clamp(up / (0.17 * k), 0, 0.8)); vb.y += up; } if (l && !way) this.lacks = Math.max(0, short);
      const fwd = lerp(lerp(0.8, -0.15, over), 0.9, on), out = lerp(lerp(0.12, 0.95, over), 0.34, on), high = lerp(lerp(0.3, 0.12, over), 0.55, on); const n = j * 3, Wf = this.off ? swing(l ? W * 2 - 1 : W * 2) : W; /* off it, one foot after the other takes a small step to where he stands by himself */ sk.reach(a, c, j, lerp(P[n]!, vb.x, Wf), lerp(P[n + 1]!, vb.y, Wf) + (this.off ? Math.sin(Math.PI * Wf) * 0.045 : 0), lerp(P[n + 2]!, vb.z, Wf), P[H]! + m * out, P[H + 1]! + high, P[H + 2]! + fwd, 0.94 * F);
      // Its sole: on the peg as the machine lies, on the ground level; on the way over the toes hang.
      qb.setFromAxisAngle(Y, m * 7 * RAD).multiply(vq.setFromAxisAngle(X, 4 * RAD)); if (on < 1) { va.set(0, 0, -1).transformDirection(car.object.matrixWorld); const head = Math.atan2(va.x, va.z) + m * 13 * RAD - (way ? this.yaw() * RAD * (1 - smooth((u - 0.84) / 0.14)) : 0); vq.setFromAxisAngle(Y, head).multiply(vr.setFromAxisAngle(X, toes)).premultiply(qa); if (over > 0) vq.slerp(vr.setFromAxisAngle(X, 0.75), over); qb.slerp(vq, 1 - on); }
      if (F < 1) { const q = j * 4; qb.slerp(vq.set(sk.Q[q]!, sk.Q[q + 1]!, sk.Q[q + 2]!, sk.Q[q + 3]!), 1 - F); } e4[0] = qb.x; e4[1] = qb.y; e4[2] = qb.z; e4[3] = qb.w; sk.setQ(j, e4); sk.below(j);
    }
  }
}
const vq = new Quaternion(), vr = new Quaternion();

/** On a motorcycle and off it again: up to it from the left, a hand on the grip, the right leg over its back, and down; as he sits he takes it off its stand. Off it goes the other way round. */
export class Mounting implements Done {
  done = false; /** The machine says where he is. */ holds = false; private readonly g: Game; private readonly p: Person; readonly car: Car; private readonly out: boolean; private readonly brisk: number; private on: Astride | null = null; private stage: 'comes' | 'turns' | 'takes' | 'swings' | 'settles' = 'comes'; private t = 0; private all = 0; private last = -1; private way: Done | null = null; private layer: Layer | null = null; private readonly at = new Vector3(); private h = 0;
  private readonly hand: Record<Side, OnHandle | null> = { left: null, right: null }; private tank = false; private readonly from = { p: new Vector3(), q: new Quaternion() }; private readonly to = { p: new Vector3(), q: new Quaternion() };
  constructor(g: Game, p: Person, car: Car, o: { out: boolean; brisk: number }) { this.g = g; this.p = p; this.car = car; this.out = o.out; this.brisk = o.brisk; this.beside(); if (o.out) { this.on = p.saddled_; this.holds = true; this.stage = 'takes'; } else this.way = p.position.distanceTo(this.at) > 0.25 ? p.goesTo(this.at, 0.16) : null; }
  /** Where he stands beside it, on the ground, and which way he looks. */
  private beside(): void { const { car } = this, h = car.heading * RAD, { x, z, turn } = BESIDE; this.at.set(car.position.x + Math.cos(h) * x - Math.sin(h) * z, car.position.y, car.position.z + Math.sin(h) * x + Math.cos(h) * z); const f = this.g.world.ground(this.at.x, this.at.z, car.position.y + 0.6); if (!f.none) this.at.y = f.y; this.h = car.heading + turn; }
  /** A hand round a grip, from above; or flat on the tank. */
  private takes(side: Side, tank: boolean, go: number): void {
    const { p, car } = this, b = p.body, G = car.data.grips!, m = side === 'left' ? -1 : 1, was = this.hand[side]; if (was) was.want = 0; const o = car.object, at: P3 = tank ? car.data.saddle!.tank : [m * G.at[0], G.at[1] + 0.005, G.at[2]], h = new OnHandle(b, still((_, out) => { o.localToWorld(out.at.set(at[0], at[1], at[2])); out.fingers.set(tank ? 0.35 : m * 0.12, tank ? -0.1 : 0.12, -1).normalize().transformDirection(o.matrixWorld); out.palm.set(0, -1, 0).transformDirection(o.matrixWorld); out.shape = tank ? 'flat' : 'bar'; }), side, p.position); h.go = go / this.brisk; h.help = 0.05; b.workers.push(h); this.hand[side] = h;
  }
  private next(s: Mounting['stage']): true { this.stage = s; this.t = 0; return true; }
  /** Once a step. False when nothing of it is left. */
  step(dt: number): boolean {
    if (this.last === this.g.engine.tick) return !this.done; this.last = this.g.engine.tick; const { p, car, out } = this, b = p.body, k = this.brisk; this.t += dt; if ((this.all += dt) > 24 || !p.object.parent || !(p.fit || this.holds) || car.wrecked || Math.abs(car.speed) > 1) { this.stop(); return false; }
    switch (this.stage) {
      case 'comes': { if (this.way && !this.way.done) return true; const far = Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z); if (far > 0.8) { this.g.log(`${p.name} does not get to the motorcycle: no way leads to its left side`); this.stop(); return false; } p.stepTo(this.at, Math.max(0.25, far / 1.1)); p.turnTo(this.h); p.glanceAt(car.object.localToWorld(new Vector3(0, 1, -0.3)), 1); return this.next('turns'); }
      case 'turns': {
        if (this.t < 1.8 && (this.t < 0.15 || Math.abs(wrap(p.heading - this.h)) > 9 || Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.06)) return true; if (!this.hand.left) { this.takes('left', false, 0.5); this.t = 1.8; } let calm = true; for (const f of SIDES) { b.jointAt(J[`${f}Foot`]!, va); if (va.distanceTo(this.feet[f]) > 0.004) calm = false; this.feet[f].copy(va); } if (this.t < 3 && !calm) return true; // and both feet stand
        this.on = p.saddled_ = new Astride(this.g, p, car); this.on.goes({ hips: b.jointAt(J['hips']!, new Vector3()), left: this.feet.left, right: this.feet.right, turn: wrap(p.heading - car.heading) }, 0); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); this.holds = true; this.takes('right', true, 0.45); this.tank = true; this.moves(); return this.next('swings');
      }
      case 'takes': { // his hands stay on the grips while the machine goes over onto its stand
        if (!this.hand.left) for (const s of SIDES) this.takes(s, false, 0.3); for (const s of SIDES) { this.hand[s]!.stands(p.position); b.grip[s] = Math.max(0, b.grip[s] - dt * 3.6); } if (this.t < 0.34 / k) return true;
        const l = b.lean[0]; this.on = p.saddled_!; p.saddled_ = null; p.unseated_(); p.saddled_ = this.on; b.lean[0] = l; this.from.p.copy(this.at); this.from.q.setFromAxisAngle(Y, Math.PI - this.h * RAD); { const a = this.h * RAD, foot = (x: number, z: number): Vector3 => this.on!.ground(new Vector3(this.at.x + Math.cos(a) * x - Math.sin(a) * z, 0, this.at.z + Math.sin(a) * x + Math.cos(a) * z)), tall = b.proto.hip * b.scale[1]; this.on.goes({ hips: new Vector3(this.at.x, this.at.y + tall, this.at.z), left: foot(-0.1, 0), right: foot(0.17, 0), turn: BESIDE.turn }, 1); } return this.next('swings');
      }
      case 'swings': {
        const T = (out ? OFF : ON) / k, x = clamp(this.t / T, 0, 1), e = x - (Math.sin(2 * Math.PI * x) / (2 * Math.PI)) * 0.35 /* he sets off gently and arrives gently */, u = out ? 1 - e : e, { hand } = this; this.on!.u = u; for (const s of SIDES) hand[s]?.stands(p.position); b.grip.left = b.grip.right = 0; b.lean[0] *= Math.exp(-3 * dt);
        if (!out) { if (u > 0.7 && this.tank) { this.takes('right', false, 0.42); this.tank = false; } if (u > 0.46 && !this.layer) this.layer = p.boards_('sit_car', p.sitting_(true), { fade: 0.4 * T, loop: true }); } else { if (u < 0.74 && !this.tank && u > 0.4) { this.takes('right', true, 0.4); this.tank = true; } if (u < 0.5 && !this.layer) this.layer = p.boards_('sit_car', p.recording('m_idle_neutral_01', 'f_idle_neutral_01'), { fade: 0.36 * T, loop: true }); if (u < 0.14 && hand.right) hand.right.want = 0; if (u < 0.05 && hand.left) hand.left.want = 0; }
        this.moves(); if (x < 1) return true; if (out) { this.holds = false; this.over(); b.replant(); p.stands_(); this.end(); return false; } this.on!.stands = null; p.seated_(car, 'driver', this.layer!); return this.next('settles');
      }
      case 'settles': { let on = true; for (const s of SIDES) { b.grip[s] = Math.min(1, b.grip[s] + dt * 3); this.hand[s]?.stands(p.position); if (b.grip[s] < 1) on = false; } if (!on || this.t < 0.2) return true; this.end(); return false; }
    }
  }
  private readonly feet = { left: new Vector3(), right: new Vector3() };
  /** His root goes from the ground into the saddle, and turns with him. */
  private moves(): void { const { p, on } = this, u = on!.u; p.place_(this.car, 'driver', this.to.p, this.to.q); va.lerpVectors(this.from.p, this.to.p, smooth((u - 0.2) / 0.66)); const h = this.car.heading + on!.yaw(); qa.setFromAxisAngle(Y, Math.PI - h * RAD).slerp(this.to.q, smooth((u - 0.6) / 0.3)); p.position.copy(va); p.object.quaternion.copy(qa); vb.set(0, 0, 1).applyQuaternion(qa); p.turnedTo(Math.atan2(vb.x, -vb.z) / RAD); }
  /** He is off it: it stands on its stand. */
  private over(): void { if (this.on) this.on.off = true; this.on = this.p.saddled_ = null; this.car.onLeg = null; }
  private end(): void { for (const s of SIDES) if (this.hand[s]) this.hand[s]!.want = 0; this.done = true; }
  /** Broken off: who is half on sits, who is half off stands beside it. */
  stop(): void { if (this.done) return; const { p, car } = this, half = this.holds && !p.riding; this.end(); if (!half) return; this.holds = false; if (!p.alive) { this.over(); return; } if (!this.out && this.on!.u > 0.6) { this.on!.stands = null; this.on!.u = 1; p.seated_(car, 'driver', this.layer ?? p.boards_('sit_car', p.sitting_(true), { fade: 0.2, loop: true })); p.body.grip.left = p.body.grip.right = 1; } else { this.over(); p.position.copy(this.at); p.body.replant(); p.stands_(); } }
}
