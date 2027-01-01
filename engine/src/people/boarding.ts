import { Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { Car } from '../vehicles/car.ts';
import type { CarDoor, Gap, P3, SeatName } from '../vehicles/doors.ts';
import type { Grip, Moving } from '../world/moving.ts';
import type { Body, Layer, Worker } from './body.ts';
import { OnHandle } from './handle.ts';
import { swing } from './keys.ts';
import { OnLap } from './level.ts';
import type { Person } from './person.ts';
import { axisAngle, axisOf, J } from './rig.ts';

type Side = 'left' | 'right';
const RAD = Math.PI / 180, SIDES = ['left', 'right'] as const, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), lerp = (a: number, b: number, t: number) => a + (b - a) * t, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const TRUNK = [J.spine, J.chest, J.upperChest, J.neck], turns = new Float64Array(16), e4 = new Float64Array(4), side = new Float64Array(3);
const UP = new Vector3(0, 1, 0), va = new Vector3(), vb = new Vector3(), qa = new Quaternion(), v3 = [0, 0, 0];
/** How far he opens it: at least and at most, and in between as far as his arm gets it back from the seat (`REACH`, metres from the shoulder to its pull). Before a step he stands further out, and a door that slides goes on as far as it takes. */
const OPEN = 0.62, MOST = 0.95, REACH = 0.82, WIDE = 0.74, SLID = 0.62;
/** Which way he looks with his back to the seat, degrees from where the car goes: straight out, for the open door stands before whoever looks further ahead, and his knees and his head would be in it. */
const OUTWARD = 98;
/** Where hips and seat meet in the recordings of people who sit down on a chair: that high. */
const CHAIR = 0.46;
/** A floor higher than this over the ground is climbed onto; into everything lower one sits down backwards, and takes the legs in after. */
const HIGH = 0.45;

/** Something that stands still and that a hand holds on to on the way: the post of a roof, the rim of the wheel, the pull on a door that is open. */
const NOWHERE = new Object3D(); export const still = (find: (from: Vector3, out: Grip) => void): Moving => ({ kind: 'rail', object: NOWHERE, amount: 0, hand: null, locked: false, seconds: 0, stand: (at) => ({ at, facing: 0, hand: 'left' }), grip: (from, out) => { find(from, out); return out; }, noise() {} });
/** A smooth way through places in a row, each with the moment when he is there. He sets off and comes to rest gently, and never swings beyond a place where he turns round. */
export function through(keys: readonly (readonly number[])[], u: number, out: number[] = v3): number[] {
  let i = 0; while (i < keys.length - 2 && keys[i + 1]![0]! < u) i++; const a = keys[i]!, b = keys[i + 1]!, h = b[0]! - a[0]!, t = clamp((u - a[0]!) / h, 0, 1), p = keys[i - 1], n = keys[i + 2], t2 = t * t, t3 = t2 * t;
  const pace = (p: readonly number[] | undefined, q: readonly number[], r: readonly number[] | undefined, k: number): number => { if (!p || !r) return 0; const x = (q[k]! - p[k]!) / (q[0]! - p[0]!), y = (r[k]! - q[k]!) / (r[0]! - q[0]!); return x * y <= 0 ? 0 : Math.sign(x) * Math.min(Math.abs((r[k]! - p[k]!) / (r[0]! - p[0]!)), 3 * Math.min(Math.abs(x), Math.abs(y))); };
  for (let k = 1; k < a.length; k++) { const da = pace(p, a, b, k), db = pace(a, b, n, k); out[k - 1] = (2 * t3 - 3 * t2 + 1) * a[k]! + (t3 - 2 * t2 + t) * h * da + (3 * t2 - 2 * t3) * b[k]! + (t3 - t2) * h * db; } return out;
}
/** A foot goes from one place to another, in the car's space, between two moments; `over`: so high it lifts itself over what lies between. */
type Stride = readonly [from: number, to: number, a: P3, b: P3, over: number];
/** The way up into a high cab or onto the floor of a cart, 0 on the ground .. 1 in the seat, in the car's own space: his hips; his heading, degrees to the right of the car's; how far he bows; and his feet. */
interface Way { hips: number[][]; yaw: number[][]; bow: number[][]; feet: Record<Side, Stride[]>; /** Seconds it takes. */ seconds: number; /** From his hips to the head: how long his trunk is, and how high it begins. */ trunk: number; waist: number }

/** Feet on their way over the threshold, trunk and head under the edge of the roof. */
class Climb implements Worker {
  /** In the world: where the ankles are, and how much that counts against what the recording does. */
  readonly foot = { left: new Vector3(), right: new Vector3() }; readonly w = { left: 0, right: 0 }; readonly pitch = { left: 0, right: 0 };
  trunk: number[] = [0, 0, 0]; head: number[] = [0, 0, 0]; gone = false;
  /** Where the joint of his head is to be, in the car's own space, and how much that counts: his trunk leans that way from the hips up. */ readonly to = new Vector3(); aim = 0; /** Where his hips are, in the car's space, for as long as nothing else carries him. */ readonly hips = new Vector3(); held = 0; /** How much his knees are told which way to bend. */ knees = 1; private readonly car: Car; constructor(car: Car) { this.car = car; }
  lean(b: Body): void {
    if (this.aim < 0.003) return; const sk = b.sk, P = sk.P, s = J.spine * 3, h = J.head * 3; this.car.object.localToWorld(va.copy(this.to)).applyMatrix4(b.back); va.set(va.x - P[s], va.y - P[s + 1], va.z - P[s + 2]).normalize(); vb.set(P[h] - P[s], P[h + 1] - P[s + 1], P[h + 2] - P[s + 2]).normalize(); const { x: tx, y: ty, z: tz } = vb.lerp(va, this.aim).normalize(); // so far on the way from where the recording has it to where it is to be
    for (let i = 0; i < 4; i++) { // four joints share it, so it takes a few turns until the head is on that line
      const x = P[h] - P[s], y = P[h + 1] - P[s + 1], z = P[h + 2] - P[s + 2], cx = y * tz - z * ty, cy = z * tx - x * tz, cz = x * ty - y * tx, l = Math.hypot(cx, cy, cz), a = Math.atan2(l, x * tx + y * ty + z * tz); if (l < 1e-5 || Math.abs(a) < 0.002) return; axisAngle(e4, cx, cy, cz, Math.min(1.1, a) * 0.34); for (let k = 0; k < 4; k++) for (let c = 0; c < 4; c++) turns[k * 4 + c] = e4[c]!; sk.chain(TRUNK, turns);
    }
  }
  /** Metres that he leans out of his seat, to his left: for the pull of a door that stands wide open his back alone is not enough, he goes after it with all of him from the seat up. */ out = 0;
  pelvis(b: Body): void { const d = this.out; if (Math.abs(d) < 0.001) return; const { sk } = b; sk.P[0]! += d * 0.8; for (let i = 0; i < 3; i++) sk.hips[i] = sk.P[i]!; axisAngle(e4, 0, 0, 1, -d * 2.4); sk.turn(J.hips, e4); sk.below(J.hips); }
  /** Once it is over his feet and his head go from here to where they belong, and are not there at once. */
  step(dt: number): boolean { if (!this.gone) return true; const k = dt * 5; this.w.left = Math.max(0, this.w.left - k); this.w.right = Math.max(0, this.w.right - k); this.aim = Math.max(0, this.aim - k); this.held = Math.max(0, this.held - k); this.out *= Math.exp(-12 * dt); if (Math.abs(this.out) < 0.001) this.out = 0; for (const s of SIDES) this.idle[s] = Math.max(0, this.idle[s] - dt * 2.2); return this.w.left + this.w.right + this.aim + this.held + Math.abs(this.out) + this.idle.left + this.idle.right > 0; }
  busy(): boolean { return false; }
  /** How free each arm is, 0..1: what has nothing to do hangs straight down, however deep he bows for a handle, and does not stick out behind him. */ readonly idle = { left: 0, right: 0 };
  hands(b: Body): void { const a = b.bow.angle; if (a > 0.02) for (const s of SIDES) if (this.idle[s] > 0.01) { axisOf(b.sk.Q, 0, 1, 0, 0, side); axisAngle(e4, side[0]!, 0, side[2]!, -a * 0.9 * this.idle[s]); b.sk.turn(J[s + 'UpperArm']!, e4); } }
  legs(b: Body): void {
    const P = b.sk.P; if (this.held > 0.003) { this.car.object.localToWorld(va.copy(this.hips)).applyMatrix4(b.back); for (const [i, x] of [va.x, va.y, va.z].entries()) P[i] = (b.sk.hips[i]! += (x - P[i]!) * this.held); b.sk.below(0); }
    for (const s of SIDES) { const w = this.w[s]; if (w < 0.003) continue; const j = J[s + 'Foot'] * 3, a = J[s + 'UpperLeg'], k = J[s + 'LowerLeg']; va.copy(this.foot[s]).applyMatrix4(b.back); const x = lerp(P[j], va.x, w), y = lerp(P[j + 1], va.y, w), z = lerp(P[j + 2], va.z, w), h = a * 3, m = k * 3; let dx = x - P[h], dy = y - P[h + 1], dz = z - P[h + 2]; { const long = Math.hypot(P[m] - P[h], P[m + 1] - P[h + 1], P[m + 2] - P[h + 2]) + Math.hypot(P[j] - P[m], P[j + 1] - P[m + 1], P[j + 2] - P[m + 2]), far = Math.hypot(dx, dy, dz), room = long * 0.05, over = far - long * 0.94; if (over > 0) { const c = (long * 0.94 + room * (1 - Math.exp(-over / room))) / far; dx *= c; dy *= c; dz *= c; } } /* no leg snaps straight */ const same = (dy * 0.4 + dz * 0.91) / (Math.hypot(dx, dy, dz) || 1), up = smooth((same - 0.4) / 0.5); /* a foot that is lifted right before him, over the sill: the way there says nothing about where the knee goes, and it leapt from the inner side to the outer one. Up, then */ b.sk.reach(a, k, J[s + 'Foot'], P[h] + dx, P[h + 1] + dy, P[h + 2] + dz, P[h] + (s === 'left' ? 0.12 : -0.12), P[h + 1] + 0.35 + up, P[h + 2] + 0.8, 0.75 * w * this.knees); }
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
 * same the other way round, and from outside he pushes it shut. Where the floor is high, or nothing but floor lies before the seat, he climbs: a foot on the step, both hands on what is there, up, in and down; and backwards out of it again. All places are
 * the car's own (vehicles/doors.ts), so it fits a sports car, a lorry and a golf cart.
 */
export class Boarding implements Done {
  done = false; /** He stands by his own strength no more, or not yet: the car says where he is. */ holds = false;
  readonly car: Car; readonly door: CarDoor; readonly seat: SeatName; readonly out: boolean; private readonly g: Game; private readonly p: Person;
  private back_: number | null = null; private last = -1; private stage: 'goes' | 'turns' | 'takes' | 'opens' | 'steps' | 'sits' | 'swings' | 'climbs' | 'reaches' | 'shuts' | 'settles' | 'rises' | 'clears' = 'goes'; private t = 0; private all = 0; private way: Done | null = null; private hand: OnHandle | null = null; private readonly climb: Climb; private layer: Layer | null = null;
  private readonly at = new Vector3(); private h = 0; private readonly from: { p: Vector3; q: Quaternion } = { p: new Vector3(), q: new Quaternion() }; private readonly to: { p: Vector3; q: Quaternion } = { p: new Vector3(), q: new Quaternion() }; private readonly feet = { left: new Vector3(), right: new Vector3() }; private readonly inside = { left: new Vector3(), right: new Vector3() }; private readonly shuts: boolean; private readonly s: -1 | 1; private low = 0; private leaf = 0; private taken = 0; /** He has given the door its push, and it falls shut. */ private pushed = false; /** How much his hands lie in his lap while he gets out. */ private readonly lap = { w: 0, to: 0 }; private readonly brisk: number; /** How far this door is opened: as far as what stands beside the car lets it. */ private readonly wide: number; /** He climbs, and this is how. */ private readonly high: boolean; private readonly gap: Gap | null; private up: Way | null = null; private other: OnHandle | null = null; /** What the hand beside the door holds on to. */ private rail: Moving | null = null; private u = 0;
  constructor(g: Game, p: Person, car: Car, by: CarDoor | Gap, o: { out: boolean; shuts: boolean; brisk?: number }) {
    const door = by as CarDoor; this.gap = by.kind === 'gap' ? by : null; this.high = !!this.gap || !!door.foothold || door.sill!.floor > HIGH; this.g = g; this.p = p; this.car = car; this.door = door; this.s = door.side as -1 | 1; this.wide = this.gap ? 1 : door.slides ? SLID : Math.min(this.high ? WIDE : this.reaches(), door.room()); this.seat = door.seat!.name; this.out = o.out; this.shuts = o.shuts && !this.gap; this.brisk = o.brisk ?? 1; this.climb = new Climb(car); p.body.workers.push(this.climb);
    if (o.out) { this.holds = true; if (this.gap) { this.stage = 'rises'; this.t = 0.3 / this.brisk; /* no door to push, but his hands have to come off the wheel first */ } else { this.stage = 'reaches'; this.grab(this.outer, 0.4, this.high); } return; }
    if (this.gap) this.beside(); else { const s = door.stand(p.position); this.at.copy(s.at); this.h = s.facing; if (!door.slides) { this.world(door.handle, va).sub(this.at).setY(0); this.at.addScaledVector(va.normalize(), 0.14); } /* close by, or a short arm does not get down to it: when the leaf comes he steps back */ } this.way = p.position.distanceTo(this.at) > 0.25 ? p.goesTo(this.at, 0.2) : null; if (door.isOpen) this.stage = 'goes';
  }
  /** The hand on the side of the door, for somebody who sits there and looks ahead. */
  private get outer(): Side { return this.s < 0 ? 'left' : 'right'; }
  /** `inner`: by what is on the inside of the door, though he may stand outside. */
  private grab(side: Side, go: number, inner = false): void { this.hand = this.take(side, inner ? still((from, out) => { this.door.grip(from, out, this.door.amount, true); }) : this.door, go, this.hand); this.hand.go = go / this.brisk; this.hand.help = 0.42; }
  private take(side: Side, m: Moving, go: number, was: OnHandle | null): OnHandle { if (was) was.want = 0; const b = this.p.body, h = new OnHandle(b, m, side, this.p.position), far = m.grip(this.p.position, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'bar' }).at.distanceTo(b.jointAt(J[side + 'Hand'], va)); h.go = Math.max(go, far / 1.55) / this.brisk; /* a hand that has just been in her hair takes longer */ h.help = 0.06; b.workers.push(h); return h; }
  private world(q: P3, out: Vector3): Vector3 { return this.car.object.localToWorld(out.set(q[0], q[1], q[2])); }
  /** The heading of somebody in the car who looks so many degrees to the right of where it goes. */
  private heading(right: number): number { const e = this.car.object.matrixWorld.elements; return Math.atan2(-e[8]!, e[10]!) / RAD + right; }
  private next(s: Boarding['stage']): true { this.stage = s; this.t = 0; return true; }
  /** Puts him somewhere between two places that the car knows, and turns him with it. */
  private put(p: Vector3, q: Quaternion): void { const o = this.p; o.position.copy(p); o.object.quaternion.copy(q); vb.set(0, 0, 1).applyQuaternion(q); o.turnedTo(Math.atan2(vb.x, -vb.z) / RAD); }
  private upright(h: number, out: Quaternion): Quaternion { return out.setFromAxisAngle(UP, Math.PI - h * RAD); }
  /** Hips on the edge of the cushion, his back to the inside: where that is, on the ground. Within the opening, though the seat may lie further back: he slides there as he turns in. */
  private edge(out: Vector3): Vector3 { const q = this.door.seat!, x = q.outer - this.s * 0.13; this.world([x, 0, Math.min(q.at[2] - 0.02, this.door.sill!.back - 0.12 * this.p.scale_)], out); const f = this.g.world.ground(this.at.x, this.at.z, this.at.y + 0.3); out.y = f.none ? this.at.y : f.y; return out; }

  /** So far open he still gets hold of it from where he sits; and further where he would not get past it, as long as he can lean out for it. */
  private reaches(): number {
    const { door } = this, k = this.p.scale_, far = (a: number) => this.pull(a); let a = MOST; while (a > OPEN && far(a) > REACH) a -= 0.03; a = Math.max(OPEN, a);
    while (a < MOST && far(a + 0.03) < REACH + 0.15 && this.clear(door.step[0], door.sill!.back - 0.1 * k, a) < 0.3 * k) a += 0.03; return Math.min(MOST, a);
  }
  /** How far the pull of the door is from his shoulder when it is so far open and he sits in his place, in metres for somebody of the usual size. */
  private pull(a: number): number { const { door, s } = this, q = door.seat!, k = this.p.scale_; return door.onLeaf(door.pull ?? door.handle, va, a).distanceTo(this.car.object.localToWorld(vb.set(q.at[0] + s * 0.18 * k, q.at[1] + 0.5 * k, q.at[2] + 0.12))) / k; }
  /** How far a place beside the car, x and z in its own space, is from the inside of the leaf that is so far open. */
  private clear(x: number, z: number, wide = this.wide): number { const { door, s } = this, h = door.hinge[0], e = this.car.object.worldToLocal(door.onLeaf([door.edge[0], 0, door.edge[2]], va, wide)), ux = e.x - h[0], uz = e.z - h[2], l = Math.hypot(ux, uz) || 1; return ((h[0] - x) * uz + (z - h[2]) * ux) * s / l - clamp(Math.abs(door.edge[0]) - Math.abs((door.pull ?? door.handle)[0]), 0, 0.16); }

  /** So far open the leaf has to stay for as long as his feet and his knees are still on their way past it. */
  private passes(): number { const { door, car, s } = this, h = door.hinge[0], e = door.edge, shut = Math.atan2((e[0] - h[0]) * s, e[2] - h[2]); let a = 0; for (const f of SIDES) for (const j of ['Foot', 'Toes', 'LowerLeg']) { const q = car.object.worldToLocal(this.p.body.jointAt(J[f + j]!, va)), x = (q.x - h[0]) * s, z = q.z - h[2]; if (x > -0.06) a = Math.max(a, (Math.atan2(x + 0.12, Math.max(0.05, z)) - shut) / RAD / door.swing); } return a; }

  /** Once a step. False when nothing of it is left. */
  step(dt: number): boolean {
    if (this.last === this.g.engine.tick) return !this.done; this.last = this.g.engine.tick; const { p, car, door } = this; this.t += dt; if ((this.all += dt) > 22 || !p.object.parent || !(p.fit || this.holds) || car.wrecked || (!this.holds && Math.abs(car.speed) > 1)) { this.stop(); return false; } /* nobody runs after a car that drives off */ const b = p.body, k = this.brisk; for (const s of SIDES) this.climb.idle[s] = 1 - Math.max(this.hand?.side === s ? this.hand.w : 0, this.other?.side === s ? this.other.w : 0); { const h = this.hand, on = !!h && !this.out && h.side === this.outer && (this.stage === 'shuts' || (this.stage === 'swings' && this.t * k > 0.55)); this.climb.out += ((on ? (this.outer === 'left' ? 1 : -1) * h!.w * clamp((this.pull(door.amount) - 0.7) / 1.9, 0, 0.19) * p.scale_ : 0) - this.climb.out) * (1 - Math.exp(-9 * dt)); } if (this.back_ !== null) { const d = this.back_ - b.lean[0]; b.lean[0] += d * (1 - Math.exp(-5 * dt)); if (Math.abs(d) < 0.004) { b.lean[0] = this.back_; this.back_ = null; } } // the backrest takes him, or lets him go, and not from one picture to the next
    switch (this.stage) {
      case 'goes': {
        if (this.way && !this.way.done) return true; if (Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.8) { this.g.log(`${p.name} does not get to the ${door.name.replace('_', ' ')} door: no way leads there`); this.stop(); return false; }
        if (door.isOpen) { this.reachStep(); return this.next('steps'); } p.stepTo(this.at, Math.max(0.25, Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) / 1.1)); p.turnTo(this.h); p.glanceAt(this.world(door.handle, new Vector3()), 0.8); return this.next('turns');
      }
      case 'turns': if (this.t < 1.5 && (this.t < 0.12 || Math.abs(wrap(p.heading - this.h)) > 30 || Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.12)) return true; this.grab(door.stand(p.position).hand, 0.38); return this.next('takes');
      case 'takes': if (!this.hand!.there) return true; if (door.locked) { if (this.t < this.hand!.go + dt * 1.5) door.noise('locked'); if (this.t < 1.2) return true; this.g.log(`${p.name}: the ${door.name.replace('_', ' ')} door is locked`); this.stop(); return false; } if (this.t < this.hand!.go + 0.08) return true; door.noise('take'); door.hand = p; door.noise('open'); return this.next('opens');
      case 'opens': { // the leaf comes round before him; he leans back from it a little and gives way with half a step
        const u = clamp((this.t * k) / (door.slides ? 1.15 : 0.85), 0, 1); door.amount = this.wide * smooth(u); if (door.slides) { /* he goes along with it, gives it a last push, and it rolls on */ if (u > 0.12 && u < 0.6) { vb.set(0, 0, 1).transformDirection(car.object.matrixWorld); p.nudge(vb.x * 0.7, vb.z * 0.7, 0.08); } if (u > 0.55) this.hand!.want = 0; if (u < 1) return true; door.hand = null; this.reachStep(); return this.next('steps'); } const e = this.world(door.edge, va), away = p.position.clone().sub(e).setY(0); if (u > 0.05 && u < 0.7 && away.length() < 0.52) p.nudge(away.normalize().x * 0.8, away.z * 0.8, 0.08); this.hand!.help = 0.42 - 0.24 * smooth(u / 0.4); if (door.amount * door.swing > 14) this.hand!.want = 0; /* a good pull, and it swings on past him */ if (u < 1) return true; door.hand = null; this.reachStep(); return this.next('steps');
      }
      case 'steps': { // into the opening, and round until the seat is behind him; or up to the step, looking in
        const far = Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z), off = Math.abs(wrap(p.heading - this.h)); let calm = true; if (this.high) for (const f of SIDES) { b.jointAt(J[f + 'Foot'], va); if (va.distanceTo(this.feet[f]) > 0.004) calm = false; this.feet[f].copy(va); } /* no foot is in the air any more */ if (this.t < 2.2 && (far > 0.03 || off > 12 || !calm)) return true; if (this.high) { this.plan(); return this.next('climbs'); } this.sit(); return this.next('sits');
      }
      case 'sits': {
        const l = this.layer!, u = clamp((l.t - l.from) / (l.until - l.from), 0, 1), e = smooth((u - 0.12) / 0.62); va.lerpVectors(this.from.p, this.to.p, e); this.put(va, this.from.q); const duck = Math.sin(Math.PI * clamp((u - 0.15) / 0.95, 0, 1)); this.climb.head = [12 * duck, 0, 0]; this.outside(this.climb.to); this.climb.aim = smooth((u - 0.38) / 0.4); b.seat = this.low * smooth((u - 0.2) / 0.5); if (u < 0.86) return true; this.turnIn(); return this.next('swings');
      }
      case 'swings': {
        const T = 1.25 / k, u = clamp(this.t / T, 0, 1), e = smooth((u - 0.04) / 0.92); va.lerpVectors(this.from.p, this.to.p, e); qa.slerpQuaternions(this.from.q, this.to.q, e); this.put(va, qa); b.seat = this.low * (1 - e); this.legsOver(u, 1); const duck = Math.sin(Math.PI * smooth(u)); this.under(smooth(u * 1.08), this.climb.to); this.climb.aim = 1 - smooth((u - 0.8) / 0.2); this.climb.head = [16 * duck, 0, this.s * 10 * duck]; b.grip.left = b.grip.right = 0;
        // While he still looks out he takes hold of the door, and brings it along as he turns in: later it would be out of his reach.
        if (this.shuts && door.fromInside && !door.slides) { if (u > 0.26 && this.hand?.want !== 1) this.grab(this.outer, 0.46); if (this.hand?.want === 1) { this.hand.stands(p.position); if (this.hand.there) { if (door.hand !== p) { door.hand = p; this.leaf = door.amount; this.taken = u; } door.amount = Math.max(lerp(this.leaf, Math.min(this.leaf, 0.55), smooth((u - this.taken) / Math.max(0.1, 1 - this.taken))), Math.min(this.leaf, this.passes())); } } }
        if (u < 1) return true; this.climb.trunk = [0, 0, 0]; this.climb.head = [0, 0, 0]; p.seated_(car, this.seat, this.layer!); this.back_ = b.lean[0]; b.lean[0] = 0; if (!this.shuts || !door.fromInside) return this.next('settles'); if (this.hand?.want !== 1) this.grab(this.outer, 0.42); if (door.hand === p) door.hand = null; return this.next('shuts');
      }
      case 'climbs': { // up and in, or out and down
        const T = this.up!.seconds / k, x = clamp(this.t / T, 0, 1), u = (this.u = this.out ? 1 - x : x), { hand, other } = this; this.pose(u); this.climb.knees = Math.min(1, this.climb.knees + dt * 3.5); if (hand) hand.help = Math.max(0.06, hand.help - dt * 1.2); /* his trunk goes its own way now */ hand?.stands(p.position); other?.stands(p.position); b.grip.left = b.grip.right = 0;
        if (!this.out) { if (u > (this.seat === 'driver' ? 0.2 : 0.46) && !other && u < 0.7) this.leans(0.4); if (u > 0.5 && !this.layer) this.layer = p.boards_('sit_car', p.sitting_(this.seat === 'driver'), { fade: 0.34 * T, loop: true }); if (u > 0.78 && other) other.want = 0; if (u > 0.64 && hand) hand.want = 0; }
        else { if (u < 0.66 && !this.layer) this.layer = p.boards_('sit_car', p.recording('m_idle_neutral_01', 'f_idle_neutral_01'), { fade: 0.4 * T, loop: true }); if (u < 0.72 && !hand?.want && u > 0.4) this.hand = this.take(this.outer, this.rail!, 0.3, hand); if (u < 0.42 && other) other.want = 0; if (u < (!this.gap ? 0.14 : door.foothold ? 0.24 : 0.36) && this.hand) this.hand.want = 0; /* out of a car without doors he looks away from it: once he stands on one foot he lets go, or that arm would go across his chest */ }
        if (x < 1) return true; this.climb.head = [0, 0, 0]; if (this.out) return this.lands();
        p.seated_(car, this.seat, this.layer!); this.back_ = b.lean[0]; b.lean[0] = 0; if (!this.shuts || !door.fromInside) return this.next('settles'); if (this.hand?.want !== 1) this.grab(this.outer, 0.42); if (door.hand === p) door.hand = null; return this.next('shuts');
      }
      case 'shuts': { // reaches out for the pull, and the leaf comes home with the arm
        this.settle(dt, this.outer === 'left' ? 'right' : 'left'); if (!this.hand!.there) { this.hand!.stands(p.position); return true; } if (door.hand !== p) { door.hand = p; this.t = 0; this.low = door.amount; } const u = clamp((this.t * k) / 0.62, 0, 1); door.amount = this.low * (1 - u ** 1.8); if (u < 1) return true; door.noise('close'); door.hand = null; this.hand!.want = 0; return this.next('settles');
      }
      case 'settles': { const l = this.settle(dt, 'left'), r = this.settle(dt, 'right'); if (this.t < 0.2 || !l || !r) return true; this.end(); return false; }
      // ---- and out again
      case 'reaches': { this.hand!.stands(p.position); const near = this.outer === 'left' ? 'left' : 'right'; b.grip[near] = Math.max(0, b.grip[near] - dt * 3); if (!this.hand!.there) return true; if (door.locked) { door.noise('locked'); this.stop(); return false; } door.noise('take'); door.hand = p; door.noise('open'); return this.next('rises'); }
      case 'rises': { // pushes the door open, turns out, feet to the ground
        const o = clamp((this.t * k) / 0.6, 0, 1); if (door.hand === p) { door.amount = Math.max(door.amount, this.wide * smooth(o)); if (o >= 0.55 || (o > 0.15 && this.hand!.lacks > 0.02)) { this.hand!.want = 0; } /* a push, and it swings on */ if (o >= 1) door.hand = null; } { const go = this.gap ? 3.6 : 2.4; b.grip.left = Math.max(0, b.grip.left - dt * Math.max(3, go)); b.grip.right = Math.max(0, b.grip.right - dt * go); } if (this.t < (this.high ? 0.62 : 0.4) / k) return true; if (this.high) { this.plan(); return this.next('climbs'); }
        this.lap.w = Math.min(1, this.lap.w + dt * 5); if (!this.layer) { const l = b.lean[0]; p.unseated_(); b.lean[0] = l; this.back_ = 0; this.turnOut(); } const T = 1.15 / k, u = clamp((this.t - 0.4 / k) / T, 0, 1), e = smooth(u); va.lerpVectors(this.from.p, this.to.p, e); qa.slerpQuaternions(this.from.q, this.to.q, e); this.put(va, qa); b.seat = this.low * e; this.legsOver(u, -1); const duck = Math.sin(Math.PI * smooth(u * 0.8 + 0.1)); this.under(1 - e, this.climb.to); this.climb.aim = smooth(u / 0.22); this.climb.head = [16 * duck, 0, this.s * 8 * duck]; if (u < 1) return true; this.standUp(); return this.next('clears');
      }
      case 'clears': {
        const l = this.layer!, u = clamp((l.t - l.from) / (l.until - l.from), 0, 1), e = smooth((u - 0.18) / 0.62); if (!this.holds) for (const s of SIDES) this.climb.w[s] = Math.max(0, this.climb.w[s] - dt * 5); if (this.holds) { va.lerpVectors(this.from.p, this.to.p, e); this.put(va, this.from.q); const duck = Math.sin(Math.PI * clamp(u * 1.25, 0, 1)); this.outside(this.climb.to); this.lap.w = 1 - smooth((u - 0.2) / 0.4); if (u > 0.6) this.lap.to = this.lap.w = 0; this.climb.aim = 1 - smooth((u - 0.08) / 0.34); this.climb.head = [10 * duck, 0, 0]; b.seat = this.low * (1 - smooth((u - 0.2) / 0.5)); if (u < 0.93) return true; this.holds = false; b.seat = 0; this.climb.trunk = [0, 0, 0]; this.climb.head = [0, 0, 0]; return this.lands(); }
        // From outside he gives it a push.
        if (this.hand?.want !== 1 && !this.pushed) { if (this.t < 0.5 && Math.abs(wrap(p.heading - this.h)) > 40) return true; this.grab(door.stand(p.position, true).hand, 0.34); if (!door.slides) this.hand!.help = 0.2; return true; } if (!this.pushed && !this.hand!.there) return true; if (door.hand !== p) { door.hand = p; this.low = door.amount; this.t = 0; } const x = clamp((this.t * k) / (door.slides ? 1 : 0.55), 0, 1); door.amount = this.low * (1 - (door.slides ? smooth(x) : x ** 1.6)); const q = this.world(door.edge, va); vb.set(q.x - p.position.x, 0, q.z - p.position.z); if (!door.slides && x > 0.5 && !this.pushed) { this.pushed = true; this.hand!.want = 0; } /* it falls home by itself */ if (!this.pushed) { const lacks = this.hand!.lacks, far = vb.length(); if (far > 0.45 && (lacks > 0.01 || (x > 0.35 && far > 0.62))) p.nudge(vb.normalize().x * clamp(0.5 + lacks * 6, 0.5, 1.3), vb.z * clamp(0.5 + lacks * 6, 0.5, 1.3), 0.08); } /* and goes after it */ if (x < 1) return true; door.noise('close'); door.hand = null; this.hand!.want = 0; this.end(); return false;
      }
    }
  }
  /** His head while his hips are on the edge of the cushion: before him, outside, lower than the roof. In the car's space. */
  private outside(out: Vector3): Vector3 { const q = this.door.seat!, k = this.p.scale_; return out.set(q.outer + this.s * (0.3 * k), Math.min(q.at[1] + 0.66 * k, this.door.roof ? this.door.roof.y - 0.1 : 9), q.at[2]); }
  /** His head on its way in, 0 outside .. 1 in his place: under the edge of the roof half-way. */
  private under(u: number, out: Vector3): Vector3 {
    const q = this.door.seat!, r = this.door.roof, a = this.outside(out), ax = a.x, ay = a.y, az = a.z, [ex, ey, ez] = q.eyes, bx = ex, by = ey - 0.12, bz = ez + 0.06; if (!r) return out.set(lerp(ax, bx, u), lerp(ay, by, u), lerp(az, bz, u)); const mx = r.x - this.s * 0.02, my = Math.min(r.y - 0.29, (ay + by) / 2 + 0.05), mz = lerp(az, bz, 0.35), c = (m: number, p: number, n: number) => 2 * m - (p + n) / 2, v = 1 - u;
    return out.set(v * v * ax + 2 * u * v * c(mx, ax, bx) + u * u * bx, v * v * ay + 2 * u * v * c(my, ay, by) + u * u * by, v * v * az + 2 * u * v * c(mz, az, bz) + u * u * bz);
  }
  /** He stands beside the car, and shuts the door from there if it has one. */
  private lands(): boolean { const { p } = this; this.holds = false; p.body.replant(); p.stands_(); if (!this.shuts) { this.end(); return false; } const s = this.door.stand(p.position, true); this.at.copy(s.at); this.h = s.facing; p.stepTo(this.at, 0.6); p.turnTo(this.h); return this.next('clears'); }
  private reachStep(): void { const { p, door } = this; this.beside(); const far = p.position.distanceTo(this.at); p.stepTo(this.at, clamp(far / 1.1, 0.35, 0.9) / this.brisk); p.turnTo(this.h); }
  /** Where he stands once the door is open: back to the seat; before a high floor closer to the step, looking in. So far from the leaf that his shoulder and his arm have room beside it. */
  private beside(): void {
    const { door, s } = this, F = door.foothold, S = door.sill!, k = this.p.scale_, x = !this.high ? door.step[0] : F ? F[0] + s * (0.3 + 0.6 * Math.max(0, F[1] / (this.p.body.proto.hip * k) - 0.5)) /* the higher the step for his legs, the more room his knee needs before it */ : S.x + s * 0.33; let z = door.step[2] + (this.high ? 0.03 : 0); if (!this.gap && !door.slides) for (const to = Math.max(z, S.back - (this.high ? 0.14 : 0.1) * k); z < to && this.clear(x, z) < 0.3 * k; ) z += 0.02; this.world([x, 0, z], this.at); const f = this.g.world.ground(this.at.x, this.at.z, this.p.position.y + 0.4); this.at.y = f.none ? this.p.position.y : f.y; this.h = this.heading(this.high ? -s * 72 : s * OUTWARD);
  }
  /** The way up or down, from where he is now: which foot goes where, and his hips over it. The foot beside the door goes onto the step, the other one in before the seat; without a step the inner foot goes first. */
  private plan(): void {
    const { p, car, door, s, out, gap } = this, b = p.body, q = door.seat!, S = door.sill!, F = door.foothold, k = p.scale_, near = this.outer, far: Side = near === 'left' ? 'right' : 'left', sole = 0.09 * k, own = (v: Vector3): P3 => { const w = car.object.worldToLocal(v); return [w.x, w.y, w.z]; }; car.object.updateWorldMatrix(true, false); if (out) { const y = p.position.y; this.beside(); if (this.at.y > y) this.at.y = y; }
    const foot = (f: Side) => own(b.jointAt(J[f + 'Foot'], new Vector3())), hips = own(b.jointAt(J.hips, new Vector3())), ground = own(this.at.clone()), z0 = door.step[2], turn = out && gap ? s * 42 : -s * 72, a = turn * RAD, lands: P3 = [S.inner - s * 0.15, S.floor + sole, z0 - 0.02], on: P3 | null = F && [F[0], F[1] + sole, F[2]];
    const stands = (f: Side): P3 => { const w = (f === 'left' ? 0.1 : -0.1) * k; return [ground[0] - Math.cos(a) * w, ground[1] + sole, ground[2] - Math.sin(a) * w]; }, sits = (f: Side): P3 => { const h = q.feet[f === 'left' ? 0 : 1]; return [h[0], h[1] + 0.09, h[2] + 0.06]; }, low = { left: out ? stands('left') : foot('left'), right: out ? stands('right') : foot('right') }, high = { left: out ? foot('left') : sits('left'), right: out ? foot('right') : sits('right') };
    const over = (x: P3, y: P3): number => Math.max(0.06, S.y + 0.15 - Math.max(x[1], y[1])), tall = b.proto.hip * k, h0 = out ? [ground[0], ground[1] + tall, ground[2]] : [...hips], h1 = out ? [...hips] : [q.at[0], q.at[1] + 0.1 * k, q.at[2] + 0.02], at = (u: number, x: number, y: number, z: number): number[] => [u, x, y, z];
    const far_ = on && !out ? clamp(Math.hypot(on[0] - low[near][0], on[1] - low[near][1], on[2] - low[near][2]) - 0.85 * k, 0, 0.4) : 0; /* a foot that comes from further behind takes longer to get onto the step */ const feet = {} as Way['feet']; if (on) { feet[near] = [[0.02, 0.22 + far_ * 0.18, low[near], on, 0.05], [0.7, 0.95, on, high[near], over(on, high[near])]]; feet[far] = [[0.3, 0.6, low[far], lands, over(low[far], lands)], [0.72, 0.95, lands, high[far], 0.03]]; } else { feet[far] = [[0.02, 0.32, low[far], lands, over(low[far], lands)], [0.68, 0.93, lands, high[far], 0.03]]; feet[near] = [[0.44, 0.88, low[near], high[near], over(low[near], high[near])]]; }
    const up = Math.min(on ? on[1] - sole + tall * 0.87 : S.floor + tall * 0.74, door.roof ? door.roof.y - 0.6 * k : 9) /* under a low roof nobody stands up on the step, he slides in */, mid = lerp(up, h1[1]!, 0.55), x1 = on ? on[0] + s * 0.03 : S.x - s * 0.1, z1 = on ? (gap || door.slides ? on[2] + 0.04 : Math.max(on[2] + 0.04, S.front + 0.3 * k)) : lerp(z0, q.at[2], 0.25);
    this.up = { feet, hips: [at(0, h0[0]!, h0[1]!, h0[2]!), at(0.2, h0[0]! - s * 0.07, h0[1]! - 0.01, h0[2]!), at(0.48, x1, up, z1), at(0.68, lerp(S.x, q.at[0], on ? 0.4 : 0.6), mid, lerp(z1, q.at[2], 0.6)), at(0.86, h1[0]!, h1[1]!, h1[2]!), at(1, h1[0]!, h1[1]!, h1[2]!)], yaw: [[0, out ? turn : wrap(p.heading - this.heading(0))], [0.3, turn * 0.94], [0.86, 0], [1, 0]], bow: out && gap ? [[0, 5, -0.2], [0.25, 16, -0.2], [0.5, 27, -0.1], [0.75, 20, 0], [1, 2, 0]] : [[0, 6, 0.8], [0.2, 16, 0.8], [0.48, 30, 0.75], [0.7, 26, 0.4], [0.86, 8, 0.1], [1, 0, 0]], seconds: (on ? 2.1 + far_ : 1.75) * (out ? 0.92 : 1), trunk: b.jointAt(J.spine, new Vector3()).distanceTo(b.jointAt(J.head, new Vector3())), waist: b.jointAt(J.spine, new Vector3()).distanceTo(b.jointAt(J.hips, new Vector3())) };
    // Root: on the ground, and where it is when he sits.
    if (out) { const l = b.lean[0]; p.unseated_(); b.lean[0] = l; this.back_ = 0; this.from.p.copy(this.at); this.to.p.copy(p.position); this.to.q.copy(p.object.quaternion); } else { this.from.p.copy(p.position); p.place_(car, this.seat, this.to.p, this.to.q); } this.layer = null; this.holds = true; this.climb.knees = 0; this.u = out ? 1 : 0; this.h = this.heading(turn);
    // Hands: the one beside the door on the post before him; the other one on the wheel.
    const post = gap?.hold ?? ([[S.inner, q.at[1], S.front + 0.02], [S.inner, q.at[1] + 0.9, S.front + 0.02]] as const); this.rail = this.post(post, near); if (out) this.leans(0.2); else this.hand = this.take(near, this.rail, 0.4, this.hand); this.pose(this.u);
  }
  /** Round a post, as high as his chest, and a little higher where he has to go high up: held too high, the elbow tips over as he comes past it. */
  private post([a, b]: readonly [P3, P3], side: Side): Moving { const y = clamp(1.12 * this.p.scale_ + Math.max(0, this.door.sill!.floor - 0.35) * 0.55, a[1] + 0.06, b[1] - 0.06), t = (y - a[1]) / (b[1] - a[1]), at: P3 = [lerp(a[0], b[0], t), y, lerp(a[2], b[2], t)], n = side === 'left' ? -1 : 1; return still((from, out) => { this.world(at, out.at); const d = vb.subVectors(out.at, from).setY(0); if (d.lengthSq() < 0.01) d.set(0, 0, -1).transformDirection(this.car.object.matrixWorld); d.normalize(); out.fingers.set(d.x, 0.2, d.z); out.palm.set(d.z * n, 0, -d.x * n); out.shape = 'bar'; }); }
  /** The other hand: on the rim of the wheel, or flat on the seat beside him. */
  private leans(go: number): void {
    const { door, car } = this, q = door.seat!, st = this.seat === 'driver' ? car.data.steering : undefined, side: Side = this.outer === 'left' ? 'right' : 'left', turn = (v: Vector3): Vector3 => v.transformDirection(car.object.matrixWorld); let m: Moving;
    if (st) { const Z = new Vector3(...st.axis).normalize(), Y = new Vector3(0, Z.z, -Z.y).normalize(), at = new Vector3(...st.at).addScaledVector(Y, st.radius - 0.012).toArray() as unknown as P3; m = still((_, out) => { this.world(at, out.at); turn(out.fingers.copy(Z).negate().addScaledVector(Y, 0.25)); turn(out.palm.copy(Y).negate()); out.shape = 'bar'; }); }
    else { const at: P3 = [q.at[0] - this.s * 0.2, q.at[1], q.at[2] - 0.06]; m = still((_, out) => { this.world(at, out.at); turn(out.fingers.set(0, -0.2, -1)); out.palm.set(0, -1, 0); out.shape = 'flat'; }); }
    this.other = this.take(side, m, go, this.other);
  }
  /** Puts all of him where he is at `u` of the way up. */
  private pose(u: number): void {
    const { door, climb, s } = this, w = this.up!, k = this.p.scale_, [x, y, z] = through(w.hips, u) as [number, number, number]; climb.hips.set(x, y, z); climb.held = this.out ? smooth(u / 0.12) : 1 - smooth((u - 0.86) / 0.14);
    const [deg, side] = through(w.bow, u) as [number, number], r = door.roof, base = y + w.waist, L = w.trunk, ax = -s * side, az = -(1 - Math.abs(side)), l = Math.hypot(ax, az) || 1, up = L * Math.cos(deg * RAD), out = r ? Math.max(0, (x + (ax / l) * L * Math.sin(deg * RAD) - r.x) * s + 0.02) : 0, lid = r ? Math.max(0.1, r.y - 0.26 * k - base + out * 1.6) : 9, dy = Math.max(0.08, -0.05 * Math.log(Math.exp(-up / 0.05) + Math.exp(-lid / 0.05))) /* lower and lower the nearer his head comes to the edge of the roof, and not all at once */, flat = Math.sqrt(Math.max(0, L * L - dy * dy)); climb.to.set(x + (ax / l) * flat, base + dy, z + (az / l) * flat); climb.aim = smooth(u / 0.12) * (1 - smooth((u - 0.76) / 0.24));
    for (const f of SIDES) { const o = climb.foot[f]; let at = w.feet[f][0]![2] as P3; o.set(...at); for (const [t0, t1, a, b, over] of w.feet[f]) if (u > t0) { const v = clamp((u - t0) / (t1 - t0), 0, 1), up = b[1] > a[1] - 0.02, go = smooth(up ? (v - 0.14) / 0.86 : v / 0.86), rise = smooth(up ? v / 0.72 : (v - 0.28) / 0.72); o.set(lerp(a[0], b[0], go), lerp(a[1], b[1], rise) + Math.sin(Math.PI * v) * over, lerp(a[2], b[2], go)); at = b; const l = o.distanceTo(climb.hips), c = 0.3 * k * Math.sin(Math.PI * v) * smooth((0.55 * k - l) / (0.3 * k)); if (c > 0.001 && l > 0.02) o.sub(climb.hips).multiplyScalar(Math.hypot(l, c) / l).add(climb.hips); /* it goes round under his hip and not close by it: the knee would fly up */ } this.car.object.localToWorld(o); climb.w[f] = 1; }
    const e = smooth(u / 0.86); va.lerpVectors(this.from.p, this.to.p, e); this.put(va, this.upright(this.heading(through(w.yaw, u)[0]!), qa).slerp(this.to.q, smooth((u - 0.6) / 0.26)));
  }
  private sit(): void {
    const { p } = this, c = p.recording('m_sit_down_chair_01', 'f_sit_down_chair_01'), until = c.seconds - (c.name[0] === 'f' ? 1.5 : 0.35), from = c.name[0] === 'f' ? 0.5 : 0.15; this.layer = p.boards_('sit_car', c, { fade: 0.28, from, until, speed: ((until - from) / 1.35) * this.brisk }); this.holds = true; for (const s of SIDES) { this.climb.foot[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.climb.w[s] = 1; } /* his feet stay where they are while he sits down */ this.from.p.copy(p.position); this.upright(p.heading, this.from.q); this.edge(this.to.p); this.low = this.world(this.door.seat!.at, va).y - this.to.p.y - CHAIR * p.scale_;
  }
  /** From the edge of the cushion to his place, looking ahead. */
  private turnIn(): void {
    const { p } = this; for (const s of SIDES) this.feet[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); p.place_(this.car, this.seat, this.to.p, this.to.q); this.layer = p.boards_('sit_car', p.sitting_(this.seat === 'driver'), { fade: 0.8 / this.brisk, loop: true }); const q = this.door.seat!; this.world([q.feet[0][0], q.feet[0][1] + 0.09, q.feet[0][2] + 0.06], this.inside.left); this.world([q.feet[1][0], q.feet[1][1] + 0.09, q.feet[1][2] + 0.06], this.inside.right);
  }
  private turnOut(): void {
    const { p } = this; for (const s of SIDES) this.inside[s].copy(p.body.jointAt(J[s + 'Foot'], va)); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); this.beside(); this.edge(this.to.p); this.upright(this.heading(this.s * OUTWARD), this.to.q); this.low = this.world(this.door.seat!.at, va).y - this.to.p.y - CHAIR * p.scale_; const c = p.recording('m_sit_stand_up_chair_01', 'f_sit_stand_up_chair_01'); this.layer = p.boards_('sit_car', c, { fade: 0.8 / this.brisk, from: 0.02, until: 0.03, speed: 0.001 }); // in the recording his hands push him up from a chair beside his hips: here they lie on his thighs. Before all others, so that the hand comes there from the door
    this.lap.to = 1; p.body.workers.unshift(new OnLap(this.lap));
    // Both feet beside the car, as far apart as he stands, before the edge of the seat.
    vb.set(0, 0, 1).applyQuaternion(this.to.q); const fwd = vb.clone(), left = new Vector3(fwd.z, 0, -fwd.x), sill = this.world([this.door.sill!.x + this.s * 0.2, 0, this.car.object.worldToLocal(va.copy(this.at)).z], new Vector3()); for (const s of SIDES) { const o = this.feet[s].copy(sill).addScaledVector(left, s === 'left' ? 0.11 : -0.11).addScaledVector(fwd, 0.02), g = this.g.world.ground(o.x, o.z, this.at.y + 0.4); o.y = (g.none ? this.at.y : g.y) + 0.1; }
  }
  private standUp(): void { const { p } = this, c = p.recording('m_sit_stand_up_chair_01', 'f_sit_stand_up_chair_01'), from = c.name[0] === 'f' ? 0.45 : 0.2, until = c.seconds - 0.2; this.layer = p.boards_('sit_car', c, { fade: 0.25, from, until, speed: ((until - from) / 1.35) * this.brisk, hold: true }); this.from.p.copy(p.position); this.from.q.copy(p.object.quaternion); /* he comes to stand over his feet, which stay where he has put them */ vb.set(0, 0, 1).applyQuaternion(this.from.q); this.to.p.addVectors(this.feet.left, this.feet.right).multiplyScalar(0.5).addScaledVector(vb, -0.02).setY(this.at.y); }
  /** One leg after the other over the threshold: the one towards the nose of the car first when he gets in, the other one first when he gets out. `way` 1: in. */
  private legsOver(u: number, way: 1 | -1): void {
    const first: Side = (this.s < 0) === (way > 0) ? 'right' : 'left', sill = this.door.sill!, top = this.world([sill.x, sill.y + 0.17, this.door.seat!.at[2]], vb).y; for (const s of SIDES) {
      const lead = s === first, a = lead ? 0.02 : 0.32, e = swing((u - a) / (lead ? 0.6 : 0.64)), A = way > 0 ? this.feet[s] : this.inside[s], B = way > 0 ? this.inside[s] : this.feet[s], o = this.climb.foot[s].lerpVectors(A, B, e), over = Math.max(0, top - Math.max(A.y, B.y)) + 0.05; o.y += Math.sin(Math.PI * e) * over + Math.max(0, (top - o.y) * Math.sin(Math.PI * e) ** 0.5 - Math.sin(Math.PI * e) * over); // round the front of the opening, where there is room for a knee, but not where the leaf hangs
      const a_ = this.car.object.worldToLocal(va.copy(A)), ax = a_.x, az = a_.z, b_ = this.car.object.worldToLocal(va.copy(B)), at = clamp((ax - sill.x) / (ax - b_.x || 1), 0.15, 0.85), ahead = Math.min(0.1, lerp(az, b_.z, at) - sill.front - Math.min(0.38, (sill.back - sill.front) / 2)) / Math.sin(Math.PI * at); va.set(0, 0, -1).transformDirection(this.car.object.matrixWorld); o.addScaledVector(va, Math.sin(Math.PI * e) * ahead); this.climb.w[s] = 1; // to the end: from there on it is the car's floor that has them (FeetIn)
    }
  }
  private settle(dt: number, s: Side): boolean { if (s !== this.outer) this.p.slides_(dt); const g = this.p.body.grip; g[s] = Math.min(1, g[s] + dt * 2.2 * this.brisk); return g[s] >= 1; }
  private end(): void { this.lap.w = this.lap.to = 0; if (this.back_ !== null) { this.p.body.lean[0] = this.back_; this.back_ = null; } this.climb.gone = true; if (this.hand) this.hand.want = 0; if (this.other) this.other.want = 0; this.done = true; if (!this.out) this.p.body.grip.left = this.p.body.grip.right = 1; }
  /** Broken off: a hand lets go of the door, and who is half inside sits, who is half outside stands. */
  stop(): void {
    if (this.done) return; const { p } = this; if (this.door.hand === p) this.door.hand = null; const half = this.holds && !p.riding; this.end(); if (half && p.alive) { if (this.out || this.stage === 'sits' || !this.layer) { this.holds = false; p.position.copy(this.at); p.body.seat = 0; p.stands_(); } else p.seated_(this.car, this.seat, this.layer!); } this.holds = false;
  }
}
