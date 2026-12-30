import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { type Bar, Hands } from '../vehicles/flight-hands.ts';
import type { P3 } from '../vehicles/flight-kit.ts';
import type { Body, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { axisOf, J } from './rig.ts';

/**
 * A bicycle that is really ridden: `yield joe.ride(bike); yield joe.goTo(place); yield joe.ride(null)`. Any object with the parts `crank` (with `pedal_left`, `pedal_right`), `steer` (with `wheel_front` and the marks `grip_left`, `grip_right`),
 * `wheel_rear` and the mark `saddle` is one (THINGS' `bicycle_city`): zero on the ground under the crank, the front to +z. The wheels turn with the way, the pedals with the wheels, the feet go round with them; it leans into bends, wavers when it is slow, and
 * whoever stands has one foot on the ground. How riders sit, stand on the pedals, let go of the bar, get on and off was recorded on a real one (going_bike_*).
 */
type Side = 'left' | 'right'; 
const SIDES = ['left', 'right'] as const, RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x)), ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt), wrap = (d: number): number => ((d + 540) % 360 + 360) % 360 - 180;
/** Hips of the body the recordings lie on, metres; from the rear wheel to the front one, and from the rear one to the crank; how far one turn of the pedals goes. */
/** Where the pedals wait for him to push off: the right one ahead and up; degrees of the left one. */ const START = 135;
const MEASURED = 0.895, BASE = 1.1, BEHIND = 0.46, TURN = 4.9, R = 0.345;
/** The three loops: whole turns of the pedals in each, and where the left pedal is when it begins (degrees: 0 ahead, 90 down). */
const LOOPS = { ride: ['going_bike_ride', 4, 233.8], free: ['going_bike_free', 7, 359.8], stand: ['going_bike_stand', 3, 115.5] } as const; type Way = keyof typeof LOOPS;
/** Getting on and off: where the crank was, seen from where he begins (metres to his left, ahead) and how far the bicycle was turned from his own front, degrees to the left; from and to in seconds. */
const ON = { m: 'going_bike_on', crank: [-0.502, 0.611], turn: 30.1, from: 0, to: 3.95 } as const, OFF = { m: 'going_bike_off', crank: [-0.091, 0.246], turn: -18, from: 3.75, to: 8.5 } as const;
/** How far something has got that lasts from `a` to `b`. */
const at = (t: number, a: number, b: number): number => swing((t - a) / Math.max(1e-3, b - a));
const v = new Vector3(), w = new Vector3(), q = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), M4 = new Matrix4(), e4 = new Float64Array(4), a3 = new Float64Array(3), a0 = new Float64Array(3), put = new Float64Array(3), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** Is this something with pedals? */
export const isBicycle = (o: unknown): o is Object3D => !!(o as Object3D | null)?.isObject3D && !!(o as Object3D).getObjectByName('crank') && !!(o as Object3D).getObjectByName('saddle') && !!(o as Object3D).getObjectByName('steer');
type Stage = 'comes' | 'turns' | 'mounts' | 'stands' | 'rides' | 'leaves';
class Wait implements Done { done = false; }

export class Cycling implements Worker {
  readonly bike: Object3D; private readonly g: Game; private readonly p: Person; private stage: Stage = 'comes'; private t = 0; /** The bicycle says where he is. */ holds = false; private gone = false;
  private readonly part: Record<string, { o: Object3D; rest: Quaternion }> = {}; private readonly saddle = new Vector3(); private readonly bar: Hands; private readonly on: Wait = new Wait(); private off: Wait | null = null; private trip: (Wait & { way: Vector3[]; near: number; speed: number; stands: boolean }) | null = null; private way: Done | null = null;
  /** Metres a second, how sharply it turns (1/m, to the left), how far it leans to the left, where the left pedal is, how far the wheels have turned; radians. */
  speed = 0; private bend = 0; private tilt = 0; private crank = 0; private rolled = 0; private wheel = 0; private h = 0; private pitch = 0;
  /** How much of each way of riding there is, and how much of it he pedals. */ private readonly much: Record<Way, number> = { ride: 0, free: 0, stand: 0 }; private readonly layers: Partial<Record<Way, Layer>> = {}; private loose = 0; private lets = 0; private pedals = 0; private coasts = 3; private layer: Layer | null = null;
  /** Weights of hands and feet. */ private readonly grip = { left: 0, right: 0 }; private readonly foot = { left: 0, right: 0 }; private ground = 0; private sits = 0; private leans = 0; private readonly stood = new Vector3(); private placed = false; private seen = 0; private blocked = false; private clock = 0; private solid = true;
  constructor(g: Game, p: Person, bike: Object3D, now: boolean) {
    this.g = g; this.p = p; this.bike = bike; bike.updateWorldMatrix(true, true); const back = bike.matrixWorld.clone().invert(); for (const n of ['crank', 'pedal_left', 'pedal_right', 'steer', 'wheel_front', 'wheel_rear']) { const o = bike.getObjectByName(n); if (o) this.part[n] = { o, rest: (o.userData['rest'] ??= o.quaternion.clone()) as Quaternion }; } // where it was ridden before, its parts are not as they were made
    bike.getObjectByName('saddle')!.getWorldPosition(this.saddle).applyMatrix4(back); const steer = this.part['steer']!, was = steer.o.quaternion.clone(); steer.o.quaternion.copy(steer.rest); steer.o.updateWorldMatrix(true, true); const inside = steer.o.matrixWorld.clone().invert();
    // Hands are laid on it as on a yoke: that is reckoned with the front to -z. The thumbs lie towards the stem.
    const seat = new Object3D(); seat.name = 'rider'; seat.rotation.y = Math.PI; bike.getObjectByName('rider')?.removeFromParent(); bike.add(seat); const bar = (s: Side): Bar => { const m = bike.getObjectByName(`grip_${s}`)!, o = m.getWorldPosition(new Vector3()).applyMatrix4(inside), k = s === 'left' ? 1 : -1, up = new Vector3(-0.4226 * k, 0, 0.9063).applyQuaternion(q.copy(steer.rest).invert()); return { on: steer.o, at: o.toArray() as P3, up: up.toArray() as P3, r: 0.0155 }; };
    this.bar = new Hands({ left: bar('left'), right: bar('right') }, [0, 1.66, -0.1], seat); steer.o.quaternion.copy(was); { const e = bike.matrixWorld.elements; this.h = 180 - Math.atan2(e[8]!, e[10]!) / RAD; } this.tilt = Math.asin(clamp(w.set(0, 1, 0).transformDirection(bike.matrixWorld).dot(v.set(1, 0, 0).transformDirection(bike.matrixWorld).setY(0).normalize()), -0.3, 0.3)); if (now) { this.lifts(); this.settle(); }
  }
  // ---- what the person asks of it
  /** For `yield joe.ride(bike)`: over once he is on it. */ get mounted(): Done { return this.on; }
  get rides(): boolean { return this.stage === 'rides' || this.stage === 'stands'; }
  /** Rides there, the way the engine finds; `run`: up on the pedals, faster. With `near` over 1.5 m he does not brake for it, but passes by: for one point of a tour after the other. */
  goTo(goal: Vector3, o: { near: number; speed?: number; run?: boolean }): Done {
    if (this.trip) this.trip.done = true; const t = Object.assign(new Wait(), { way: [] as Vector3[], near: Math.max(0.6, o.near), speed: clamp(o.speed ?? (o.run ? 6.4 : 3.9), 0.8, 9), stands: !!o.run }); this.trip = t; const way = this.g.world.path(this.bike.position, goal); t.way = way.length ? way.map((x) => x.clone()) : [goal.clone()]; return t;
  }
  /** Lets go of the bar while he rides, for so many seconds. */ free(seconds: number): Done { this.loose = Math.max(this.loose, seconds); const t = new Wait(); this.g.after(seconds, () => { t.done = true; }); return t; }
  /** Brakes, and puts a foot down. */ halt(): void { if (this.trip) this.trip.done = true; this.trip = null; }
  /** Brakes, gets off and leaves it on its stand. */
  leave(): Done { this.halt(); return (this.off ??= new Wait()); }
  /** Broken off: he is hit, falls, or was taken elsewhere. The bicycle falls over, unless it stood. */
  stop(): void {
    if (this.gone) return; const { p, bike } = this, was = this.holds; this.end(); if (!was) return; p.unridden_(); if (this.speed > 0.6 || Math.abs(this.tilt) > 0.02) { const f = v.set(0, 0, 1).transformDirection(bike.matrixWorld); this.g.world.tumble(bike, { mass: 16, surface: 'metal', velocity: f.clone().multiplyScalar(this.speed), spin: new Vector3().copy(f).multiplyScalar(this.tilt > 0 ? -1.4 : 1.4) }); } else this.parks();
  }
  private end(): void { this.gone = true; this.holds = false; this.on.done = true; if (this.off) this.off.done = true; if (this.trip) this.trip.done = true; this.trip = null; const all = this.p.body.workers, i = all.indexOf(this); if (i >= 0) all.splice(i, 1); }
  /** From now on it is his, and nobody walks round a box where it stood. */
  private lifts(): void { const { p, bike } = this; if (this.solid) { this.solid = false; const under = bike.parent; p.takesUp(bike); (under ?? this.g.scene).add(bike); } this.holds = true; p.body.workers.push(this); p.rides_(this.bar, () => this.bar.step(0)); p.body.grip.left = p.body.grip.right = 0; bike.userData['work']?.(0, 'stand'); }
  private parks(): void { const { bike } = this; bike.userData['work']?.(1, 'stand'); if (!this.solid) { this.solid = true; this.g.world.add(bike, { solid: 'box', moves: true } as never); } }
  /** In the saddle at once: at the beginning of a scene. */ private settle(): void { const { p } = this; this.on.done = true; this.stage = 'stands'; this.sits = this.ground = this.leans = 1; this.grip.left = this.grip.right = this.foot.right = 1; this.loops(0.01); for (const k in this.layers) { const l = this.layers[k as Way]!; l.w = l.to; } this.tilt = 0.11; this.place(0); this.seat(); }
  private next(s: Stage): true { this.stage = s; this.t = 0; return true; }

  // ---- step by step
  /** Once a step; false when nothing of it is left. */
  ticks(dt: number): boolean {
    if (this.gone) return false; const { p, g, bike } = this; this.t += dt; this.clock += dt; if (!p.object.parent || !bike.parent || (!p.fit && !this.holds)) { this.stop(); return false; }
    switch (this.stage) {
      case 'comes': { // to its left side, a little behind the pedals
        const s = this.start(v), far = Math.hypot(p.position.x - s.x, p.position.z - s.z); if (!this.way) { this.way = far > 0.25 ? p.goesTo(s.clone(), 0.18) : { done: true }; return true; } if (!this.way.done) return true; if (far > 0.9) { g.log(`${p.name} does not get to the bicycle: no way leads there`); this.end(); return false; }
        p.stepTo(s.clone(), Math.max(0.25, far / 1.1)); p.turnTo(this.h + ON.turn); p.glanceAt(bike, 1.4); return this.next('turns');
      }
      case 'turns': if (this.t < 1.6 && (this.t < 0.2 || Math.abs(wrap(p.heading - (this.h + ON.turn))) > 8)) return true; this.lifts(); this.layer = p.boards_('ride_bike', p.recording(ON.m), { fade: 0.4, from: ON.from, until: ON.to, hold: true }); return this.next('mounts');
      case 'mounts': { // hand on the bar, hand on the saddle, over with the leg, and down
        const t = this.layer!.t; this.along(ON, t); this.grip.left = at(t, 0.55, 1.05); this.grip.right = at(t, 3.1, 3.7); this.ground = at(t, 0.3, 0.85); this.foot.right = at(t, 3.35, 3.95); this.sits = at(t, 3.0, 3.85); this.tilt += (0.1 - this.tilt) * ease(3, dt); this.crank += wrap(START - this.crank / RAD) * RAD * ease(2.5, dt); this.place(dt); if (t < ON.to - 0.03) return true; this.on.done = true; this.leans = 1; this.loops(0.7); return this.next(this.trip ? 'rides' : 'stands');
      }
      case 'stands': case 'rides': { if (this.off && this.speed < 0.05 && this.stage === 'stands' && this.t > 0.25) { this.layer = p.boards_('ride_bike', p.recording(OFF.m), { fade: 0.55, from: OFF.from, until: OFF.to, hold: true }); for (const k of ['ride', 'free', 'stand'] as const) delete this.layers[k]; this.next('leaves'); return true; } this.rolls(dt); return true; }
      case 'leaves': { // the leg back over the wheel, and both feet beside it
        const t = this.layer!.t; this.along(OFF, t); this.grip.left = 1 - at(t, 6.95, 7.35); this.grip.right = 1 - at(t, 6.75, 7.05); this.ground = 1 - at(t, 6.75, 6.9); this.foot.right = 1 - at(t, 3.75, 4.05); this.sits = 1 - at(t, 3.9, 4.6); this.wheel *= 1 - ease(3, dt); this.tilt += (0.105 - this.tilt) * ease(2.5, dt); if (t > 6.5) bike.userData['work']?.(at(t, 6.5, 6.9), 'stand'); this.place(dt); if (t < OFF.to - 0.06) return true;
        this.end(); this.parks(); p.unridden_(); p.stands_(); return false;
      }
    }
  }
  /** Where he begins to get on, in the world. */
  private start(out: Vector3): Vector3 { this.beside(ON, 0, 0, 0, out); const f = this.g.world.ground(out.x, out.z, this.bike.position.y + 0.6); if (!f.none) out.y = f.y; return out; }
  private get size(): number { return (this.p.body.proto.hip / MEASURED) * this.p.body.scale[1]; }
  /** A place of the recording, metres to his left and ahead of where he began, beside the real bicycle. Returns how he is turned there, degrees. */
  private beside(k: typeof ON | typeof OFF, x: number, z: number, yaw: number, out: Vector3): number {
    const s = this.size, a = -k.turn * RAD, dx = x - k.crank[0] * s, dz = z - k.crank[1] * s, bx = dx * Math.cos(a) + dz * Math.sin(a), bz = -dx * Math.sin(a) + dz * Math.cos(a), y = Math.PI - this.h * RAD; out.set(this.bike.position.x + bx * Math.cos(y) + bz * Math.sin(y), this.bike.position.y, this.bike.position.z - bx * Math.sin(y) + bz * Math.cos(y)); return this.h - (yaw / RAD - k.turn);
  }
  private readonly root = [0, 0, 0];
  /** He goes as he went then, and the bicycle stays under him. */
  private along(k: typeof ON | typeof OFF, t: number): void {
    const { p, root: r } = this, c = this.layer!.clip, hip = p.body.proto.hip, s = p.body.scale[0]; c.root(t, hip, r); const h = this.beside(k, r[0]! * s, r[1]! * s, r[2]!, v), g = this.g.world.ground(v.x, v.z, this.bike.position.y + 0.6); p.position.set(v.x, g.none ? this.bike.position.y : g.y, v.z);
    const u = swing(this.sits), turned = h + wrap(this.h - h) * u; p.position.lerp(this.bike.position, u); p.turnedTo(turned); p.object.quaternion.setFromAxisAngle(Y, Math.PI - turned * RAD).slerp(this.bike.quaternion, u); // the more he sits, the more he goes with the bicycle and not with the recording
  }
  /** All three ways to ride are there together, each as much as it counts. */
  private loops(fade: number): void { const { p } = this, first = p.boards_('ride_bike', p.recording(LOOPS.free[0]), { fade, loop: true }); this.layers.free = first; for (const k of ['ride', 'stand'] as const) this.layers[k] = p.body.play('base', p.recording(LOOPS[k][0]), { fade, loop: true, keep: true, weight: 0 }); this.layer = null; this.shares(0); this.turnsLoops(); }
  /** Upright on a town bicycle: a third of somebody bent over a racing bar, the rest of somebody who sits up; more of the first the harder he rides. */
  private shares(dt: number): void {
    const m = this.much, t = this.trip, up = t?.stands && this.stage === 'rides' && this.speed > 1.2 && this.pedals > 0.3 ? 1 : 0, k = dt ? ease(2.6, dt) : 1; m.stand += (up - m.stand) * k; this.lets += (((this.loose > 0 && this.speed > 2) ? 1 : 0) - this.lets) * (dt ? ease(3, dt) : 1); const bent = (0.3 + 0.12 * clamp(this.speed / 6, 0, 1)) * (1 - this.lets); m.ride = bent * (1 - m.stand); m.free = (1 - bent) * (1 - m.stand);
    for (const w of ['ride', 'free', 'stand'] as const) { const l = this.layers[w]; if (l) l.to = Math.max(0.0001, inverse(m[w])); }
  }
  /** Their time is where the pedals are. */
  private turnsLoops(): void { for (const k of ['ride', 'free', 'stand'] as const) { const l = this.layers[k]; if (!l) continue; const [, turns, from] = LOOPS[k], u = (((this.crank / (2 * Math.PI) - from / 360) % turns) + turns) % turns; l.speed = 0; l.t = clamp((u / turns) * l.clip.seconds, 0, l.clip.seconds - 1e-3); } }

  // ---- on the way
  private rolls(dt: number): void {
    const { p, bike } = this, trip = this.trip, P = bike.position, y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y); let want = 0, bend = 0, left = 0;
    if (this.loose > 0) this.loose -= dt;
    if (trip) { // towards a place on his way that lies a little ahead: so he cuts no corner and draws no angles
      const way = trip.way; while (way.length > 1 && (Math.hypot(way[0]!.x - P.x, way[0]!.z - P.z) < 1.1 + this.speed * 0.35 || ((way[1]!.x - way[0]!.x) * (P.x - way[0]!.x) + (way[1]!.z - way[0]!.z) * (P.z - way[0]!.z) > 0 && Math.hypot(way[0]!.x - P.x, way[0]!.z - P.z) < 3))) way.shift();
      const ahead = 1.5 + this.speed * 0.55; p.glanceAt([P.x + fx * 9, P.y + 1.4, P.z + fz * 9], 0.4); let from: Vector3 = v.copy(P), rest = ahead; w.copy(way[way.length - 1]!); left = 0; let found = false; for (const n of way) { const d = Math.hypot(n.x - from.x, n.z - from.z); if (!found && d >= rest) { w.set(from.x + ((n.x - from.x) * rest) / d, 0, from.z + ((n.z - from.z) * rest) / d); found = true; } rest -= d; left += d; from = n; }
      const dx = w.x - P.x, dz = w.z - P.z, far = Math.hypot(dx, dz) || 1, side = (dx * fz - dz * fx) / far, front = (dx * fx + dz * fz) / far, end = way[way.length - 1]!, ex = end.x - P.x, ez = end.z - P.z, near = Math.hypot(ex, ez); bend = clamp(front < 0 ? Math.sign(side || 1) * 0.6 : (2 * side) / far, -0.6, 0.6); // the circle that leads there
      if (way.length < 2 && (near < trip.near || (near < 2.4 && ex * fx + ez * fz < 0))) { trip.done = true; this.trip = null; } else { want = Math.min(trip.speed, Math.sqrt(2.3 / Math.max(0.01, Math.abs(bend))), trip.near > 1.5 ? 99 : Math.sqrt(2 * 1.25 * Math.max(0.05, left - trip.near * 0.4))); if (this.stage === 'stands') this.next('rides'); }
      if ((this.seen -= dt) < 0) { this.seen = 0.2; this.blocked = this.stands(fx, fz); } if (this.blocked) want = 0; // somebody, or something, before the wheel
    }
    const push = want > this.speed ? (trip?.stands ? 2.1 : 1.15) * clamp(1.6 - this.speed / Math.max(1, want), 0.25, 1) : -1.9; this.speed = want > this.speed ? Math.min(want, this.speed + push * dt) : Math.max(want, this.speed + push * dt);
    this.bend += (bend - this.bend) * ease(this.speed < 1.5 ? 4 : 6, dt); if (this.speed < 0.03 && !want) { this.speed = 0; if (this.stage === 'rides') this.next('stands'); }
    // The rear wheel goes where it looks, the front one where it is turned.
    const waver = Math.sin(this.clock * 2.1) * 0.6 + Math.sin(this.clock * 3.7 + 1) * 0.4, slow = this.speed / (1 + this.speed ** 2 * 0.5), turn = this.speed * (this.bend + waver * 0.05 * slow) * dt; const rx = P.x - fx * BEHIND + fx * this.speed * dt, rz = P.z - fz * BEHIND + fz * this.speed * dt; this.h -= turn / RAD; const y1 = Math.PI - this.h * RAD, gx = Math.sin(y1), gz = Math.cos(y1); P.x = rx + gx * BEHIND; P.z = rz + gz * BEHIND;
    this.rolled += (this.speed * dt) / R; this.wheel += (Math.atan(BASE * this.bend + waver * 0.12 * slow) - this.wheel) * ease(9, dt);
    // Pedals: he turns them while he gathers speed or keeps it, and lets them rest, one ahead and one behind, when he brakes, or now and then for some metres.
    this.coasts -= dt; if (this.coasts < -2.2) this.coasts = this.p.rng.range(5, 11); const works = this.stage === 'rides' && want > 0.2 && want >= this.speed - 0.05 && (this.coasts > 0 || this.speed < want - 0.15 || !!trip?.stands); this.pedals += ((works ? 1 : 0) - this.pedals) * ease(works ? 5 : 4, dt); const level = Math.sin(this.crank); let spin = (this.speed / TURN) * 2 * Math.PI * this.pedals; if (!works && this.stage === 'rides' && Math.abs(level) > 0.06) spin = Math.max(spin, 1.6); this.crank += spin * dt;
    if (this.stage === 'stands') this.crank += wrap(START - this.crank / RAD) * RAD * ease(3, dt); // the right pedal ahead and up a little, for the next start
    // It leans as far as the bend throws it outwards; when he stands it leans on his leg.
    const g0 = Math.atan((this.speed ** 2 * this.bend) / 9.81), stands = this.stage === 'stands' || this.speed < 0.9 ? 1 - clamp(this.speed / 0.9, 0, 1) : 0, sway = this.much.stand * Math.cos(this.crank) * -0.085; this.tilt += (g0 + waver * 0.02 * slow + stands * 0.11 + sway - this.tilt) * ease(stands > 0.5 ? 5 : 8, dt); this.leans += ((this.stage === 'stands' || (!want && this.speed < 0.25) ? 1 : 0) - this.leans) * ease(want ? 9 : 7, dt); this.ground = this.leans;
    this.sits += (1 - this.much.stand - this.sits) * ease(5, dt); for (const s of SIDES) this.grip[s] += ((1 - this.lets) - this.grip[s]) * ease(this.lets > 0.02 ? 2.3 : 5, dt); this.foot.right += (1 - this.foot.right) * ease(6, dt); this.foot.left = 1; this.shares(dt); this.turnsLoops(); this.place(dt); this.seat();
  }
  /** Is somebody or something in the way, as far as he needs to stop? */
  private stands(fx: number, fz: number): boolean {
    const P = this.bike.position, far = 1.6 + this.speed * 0.5 + this.speed ** 2 / 3.6; for (const o of (this.g.people as unknown as { all: readonly Person[] }).all) { if (o === this.p || !o.alive) continue; const dx = o.position.x - P.x, dz = o.position.z - P.z, a = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (a > 0.4 && a < far && s < 0.55 && Math.abs(o.position.y - P.y) < 1.5) return true; }
    const h = this.g.world.ray(v.set(P.x + fx * 0.7, P.y + 0.75, P.z + fz * 0.7), w.set(fx, 0, fz), Math.max(0.4, far - 0.9), { people: false, vehicles: 'block' }); return !!h && Math.abs(h.normal.y) < 0.6;
  }
  /** The bicycle on the ground: how high, along the slope, over to the side; then its parts. */
  private place(dt: number): void {
    const { bike, part } = this, P = bike.position, y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y), W = this.g.world, a = W.ground(P.x + fx * 0.64, P.z + fz * 0.64, P.y + 0.7), b = W.ground(P.x - fx * BEHIND, P.z - fz * BEHIND, P.y + 0.7), ya = a.none ? P.y : a.y, yb = b.none ? P.y : b.y, to = Math.abs(ya - yb) < 0.7 ? Math.atan2(ya - yb, BASE) : 0; this.pitch += (to - this.pitch) * ease(14, dt); P.y = yb + (ya - yb) * (BEHIND / BASE);
    bike.quaternion.setFromAxisAngle(Y, y).multiply(q.setFromAxisAngle(X, -this.pitch)).multiply(q.setFromAxisAngle(Z, -this.tilt)); const set = (n: string, ax: Vector3, r: number, before = false): void => { const o = part[n]; if (o) { q.setFromAxisAngle(ax, r); if (before) o.o.quaternion.copy(q).multiply(o.rest); else o.o.quaternion.copy(o.rest).multiply(q); } };
    set('wheel_rear', X, this.rolled); set('wheel_front', X, this.rolled); set('steer', Y, this.wheel); set('crank', X, this.crank); for (const s of SIDES) set(`pedal_${s}`, X, -this.crank - this.slant(s)); bike.updateMatrixWorld(true);
  }
  /** Where a pedal is on its round: 0 ahead, a quarter down. */ private round(s: Side): number { return this.crank + (s === 'left' ? 0 : Math.PI); }
  /** How far the toes are up, radians: a little down behind and above, level ahead and below, as measured on riders. */
  private slant(s: Side): number { const a = this.round(s); return (-13 + 12 * Math.cos(a) + 8 * Math.sin(a)) * RAD; }
  /** He is where the bicycle is. */
  private seat(): void { const { p, bike } = this; p.position.copy(bike.position); p.turnedTo(this.h); p.object.quaternion.copy(bike.quaternion); }

  // ---- his body: hips on the saddle, feet on the pedals or on the ground, hands on the grips
  step(): boolean { return !this.gone; }
  busy(): boolean { return false; }
  private spot(b: Body, x: number, y: number, z: number, out: Vector3): Vector3 { return this.bike.localToWorld(out.set(x, y, z)).applyMatrix4(b.back); }
  pelvis(b: Body): void {
    if (this.gone) return; const { sk } = b, s = this.saddle, k = swing(this.sits); this.spot(b, s.x, s.y + 0.092, s.z - 0.015, v); let dx = (v.x - sk.P[0]!) * k, dy = (v.y - sk.P[1]!) * k, dz = (v.z - sk.P[2]!) * k;
    if (this.ground > 0.01) { // the leg on the ground is as long as it is: he comes down to it, and forward off a saddle that is too high for him
      this.down(b, w); const u = J['leftUpperLeg']! * 3, l = J['leftLowerLeg']! * 3, f = J['leftFoot']! * 3, P = sk.P, long = (Math.hypot(P[u]! - P[l]!, P[u + 1]! - P[l + 1]!, P[u + 2]! - P[l + 2]!) + Math.hypot(P[l]! - P[f]!, P[l + 1]! - P[f + 1]!, P[l + 2]! - P[f + 2]!)) * 0.985, x = P[u]! + dx - w.x, z = P[u + 2]! + dz - w.z, most = Math.sqrt(Math.max(0.01, long * long - Math.min(0.2, x * x + z * z))), over = P[u + 1]! + dy - w.y - most; if (over > 0) { dy -= over * swing(this.ground); dz += Math.min(0.2, over * 1.2) * this.ground * k; }
    }
    sk.hips[0] += dx; sk.hips[1] += dy; sk.hips[2] += dz; for (let i = 0; i < 3; i++) sk.P[i] = sk.hips[i]!; sk.below(0); for (const s of SIDES) { let up = 0; for (const l of b.uppers) if (!!l.mirror === (s === 'left')) up = Math.max(up, swing(l.w)); b.grip[s] = this.grip[s] * (1 - up); } /* one hand waves, the other one steers */
  }
  /** So far he bends to the bar that his elbows are a little bent, whoever he is and whatever the bicycle; degrees. */ readonly trunk: [number, number, number] = [0, 0, 0];
  lean(b: Body, dt: number): void {
    if (this.gone) return; let most = -9, on = 0; const { P } = b.sk; for (const s of SIDES) { const k = b.grip[s]; if (k < 0.3) continue; on = Math.max(on, k); v.setFromMatrixPosition(this.bar[s]).applyMatrix4(b.back); const u = J[`${s}UpperArm`]! * 3, l = J[`${s}LowerArm`]! * 3, h = J[`${s}Hand`]! * 3, long = Math.hypot(P[u]! - P[l]!, P[u + 1]! - P[l + 1]!, P[u + 2]! - P[l + 2]!) + Math.hypot(P[l]! - P[h]!, P[l + 1]! - P[h + 1]!, P[l + 2]! - P[h + 2]!); most = Math.max(most, Math.hypot(v.x - P[u]!, v.y - P[u + 1]!, v.z - P[u + 2]!) - long * 0.945); }
    const t = Math.min(dt, 0.05); if (on > 0.3 && most > -9) this.trunk[0] = clamp(this.trunk[0] + clamp((most / 0.0088) * ease(7 * on, t), -26 * t, 60 * t), this.stage === 'mounts' || this.stage === 'leaves' ? 0 : -8, 34); else this.trunk[0] -= this.trunk[0] * ease(4, t);
  }
  /** The ankle of the foot that is on the ground, beside the pedal. */
  private down(b: Body, out: Vector3): Vector3 { if (this.stage === 'rides' && this.trip && this.placed) return out.copy(this.stood).applyMatrix4(b.back); /* he pushes off, and it stays where it stood */ this.bike.getWorldPosition(out); const y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y), s = 0.285 * this.size, a = this.stage === 'rides' ? 0 : -0.115; out.set(out.x + fz * s + fx * a, 0, out.z - fx * s + fz * a); const f = this.g.world.ground(out.x, out.z, this.bike.position.y + 0.6); out.y = (f.none ? this.bike.position.y : f.y) + 0.1 * this.size; if (this.stage !== 'rides') { this.stood.copy(out); this.placed = true; } return out.applyMatrix4(b.back); }
  legs(b: Body): void {
    if (this.gone) return; const { sk } = b, { P, Q } = sk; for (const s of SIDES) {
      const k = s === 'left' ? 1 : -1, a = J[`${s}UpperLeg`]!, l = J[`${s}LowerLeg`]!, f = J[`${s}Foot`]!, t = J[`${s}Toes`]!, pedal = this.part[`pedal_${s}`]!.o, g = s === 'left' ? this.ground : 0, on = Math.max(this.foot[s], g); if (this.stage === 'mounts' || this.stage === 'leaves') { const over = s === 'right' ? this.clears(P[f * 3]!, P[f * 3 + 2]!, b) * (1 - swing(this.foot.right)) : 0; if (over > P[f * 3 + 1]!) sk.reach(a, l, f, P[f * 3]!, over, P[f * 3 + 2]!, P[l * 3]!, P[l * 3 + 1]!, P[l * 3 + 2]!, 0.2); const deep = 0.012 - Math.min(P[t * 3 + 1]!, P[f * 3 + 1]! - 0.088); if (deep > 0) sk.reach(a, l, f, P[f * 3]!, P[f * 3 + 1]! + deep, P[f * 3 + 2]!); /* never into the ground, however far his hips have come down */ }
      if (this.stage === 'mounts' && this.layer!.t < 0.7) { const lift = Math.sin(Math.PI * clamp(this.layer!.w, 0, 1)) * 0.045; if (lift > 0.001) sk.reach(a, l, f, P[f * 3]!, P[f * 3 + 1]! + lift, P[f * 3 + 2]!); } /* a small step to where that recording begins */
      if (on < 0.004) continue; const slant = this.slant(s); // the sole on the pedal, its ball over the middle of it
      axisOf(Q, f * 4, 0, 0, 1, a3); q2.setFromAxisAngle(Y, k * 7 * RAD).multiply(q.setFromAxisAngle(X, -slant)); v.set(P[t * 3]! - P[f * 3]!, P[t * 3 + 1]! - P[f * 3 + 1]!, P[t * 3 + 2]! - P[f * 3 + 2]!).applyQuaternion(q.set(Q[f * 4]!, Q[f * 4 + 1]!, Q[f * 4 + 2]!, Q[f * 4 + 3]!).invert()); const lx = v.x, ly = v.y, lz = v.z; pedal.getWorldPosition(w).applyMatrix4(b.back); const up = 0.032; v.set(lx, ly, lz).applyQuaternion(q2); const px = w.x - v.x - k * 0.005, py = w.y + up - v.y, pz = w.z - v.z; let x = px, y = py, z = pz;
      if (g > 0.004) { const e = swing(g); this.down(b, w); const lift = Math.sin(Math.PI * e) * 0.05; x += (w.x - x) * e; y += (w.y - y) * e + lift; z += (w.z - z) * e; q2.slerp(q.setFromAxisAngle(Y, 14 * RAD).multiply(q3.setFromAxisAngle(Z, this.tilt)), e); }
      const n = swing(this.stage === 'mounts' || this.stage === 'leaves' ? on : 1); this.sets(b, a, l, f, x, y, z, k, n);
    }
  }
  private sets(b: Body, a: number, l: number, f: number, x: number, y: number, z: number, k: number, n: number): void {
    const { sk } = b, { P, Q } = sk, h = a * 3; sk.reach(a, l, f, P[f * 3]! + (x - P[f * 3]!) * n, P[f * 3 + 1]! + (y - P[f * 3 + 1]!) * n, P[f * 3 + 2]! + (z - P[f * 3 + 2]!) * n, P[h]! + k * 0.06, P[h + 1]! + 0.35, P[h + 2]! + 0.7, 0.75 * n); q.set(Q[f * 4]!, Q[f * 4 + 1]!, Q[f * 4 + 2]!, Q[f * 4 + 3]!).slerp(q2, n); e4[0] = q.x; e4[1] = q.y; e4[2] = q.z; e4[3] = q.w; sk.setQ(f, e4); sk.below(f);
  }
  /** While the leg goes over: higher than the rack and the saddle, whatever his hips do. Height of the ankle, his own space. */
  private clears(x: number, z: number, b: Body): number { q.copy(this.bike.quaternion); v.set(x, 0.5, z).applyMatrix4(M4.copy(b.back).invert()); this.bike.worldToLocal(v); const u = swing((0.3 - Math.abs(v.x)) / 0.23) * swing((v.z + 0.98) / 0.14) * swing((0.02 - v.z) / 0.14); return ((0.8 + 0.14 * swing((v.z + 0.78) / 0.16)) * u) / b.scale[1]; }
  /** While he gets on, the right hand holds on to the saddle: lower here than on a racing bicycle. */
  hands(b: Body): void {
    if (this.stage !== 'mounts' || !this.layer) return; const t = this.layer.t, k = at(t, 0.3, 0.6) * (1 - at(t, 3.0, 3.3)); if (k < 0.01) return; const j = J['rightHand']!, { P, Q } = b.sk; this.spot(b, 0, 0.963 * this.size - this.saddle.y, 0, v).sub(this.spot(b, 0, 0, 0, w)); for (let i = 0; i < 3; i++) put[i] = P[j * 3 + i]! - v.getComponent(i); for (let i = 0; i < 4; i++) e4[i] = Q[j * 4 + i]!; b.put('right', put, e4, a0, 0, k);
  }
}
/** Layers fade in with a soft curve: which value stands for this share. */
const inverse = (s: number): number => { let lo = 0, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (m * m * (3 - 2 * m) < s) lo = m; else hi = m; } return (lo + hi) / 2; };
