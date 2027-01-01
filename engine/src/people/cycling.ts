import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { type Bar, Hands } from '../vehicles/flight-hands.ts';
import type { P3 } from '../vehicles/flight-kit.ts';
import type { World } from '../world/index.ts';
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
/** Where the pedals wait for him to push off: the right one ahead and up; degrees of the left one. */ const START = 135;
/** Hips of the body the recordings lie on, metres; from the rear wheel to the front one, and from the rear one to the crank; how far one turn of the pedals goes. */
const MEASURED = 0.895, BASE = 1.1, BEHIND = 0.46, TURN = 4.9, R = 0.345;
/** The three loops: whole turns of the pedals in each, and where the left pedal is when it begins (degrees: 0 ahead, 90 down). */
const LOOPS = { ride: ['going_bike_ride', 4, 233.8], free: ['going_bike_free', 7, 359.8], stand: ['going_bike_stand', 3, 115.5] } as const; type Way = keyof typeof LOOPS;
/** Getting on and off: where the crank was, seen from where he begins (metres to his left, ahead) and how far the bicycle was turned from his own front, degrees to the left; from and to in seconds. */
const ON = { m: 'going_bike_on', crank: [-0.502, 0.611], turn: 30.1, from: 0, to: 3.95 } as const, OFF = { m: 'going_bike_off', crank: [-0.091, 0.246], turn: -18, from: 3.75, to: 8.5 } as const;
/** How far something has got that lasts from `a` to `b`. */
const at = (t: number, a: number, b: number): number => swing((t - a) / Math.max(1e-3, b - a));
const v = new Vector3(), w = new Vector3(), from = new Vector3(), dir = new Vector3(), q = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), M4 = new Matrix4(), e4 = new Float64Array(4), a3 = new Float64Array(3), a0 = new Float64Array(3), put = new Float64Array(3), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** Is this something with pedals? */
export const isBicycle = (o: unknown): o is Object3D => !!(o as Object3D | null)?.isObject3D && !!(o as Object3D).getObjectByName('crank') && !!(o as Object3D).getObjectByName('saddle') && !!(o as Object3D).getObjectByName('steer');
type Stage = 'comes' | 'turns' | 'mounts' | 'stands' | 'rides' | 'leaves';
class Wait implements Done { done = false; }

export class Cycling implements Worker {
  readonly bike: Object3D; private readonly g: Game; private readonly p: Person; private stage: Stage = 'comes'; private t = 0; /** The bicycle says where he is. */ holds = false; private gone = false;
  private readonly part: Record<string, { o: Object3D; rest: Quaternion }> = {}; private readonly saddle = new Vector3(); private readonly bar: Hands; private readonly on: Wait = new Wait(); private off: Wait | null = null; private trip: (Wait & { way: Vector3[]; near: number; speed: number; stands: boolean; /** What he walks at the end: the wheels do not get there. */ rest: Vector3 | null; /** A way on a deck goes on with it. */ goes: () => unknown }) | null = null; private way: Done | null = null;
  /** Metres a second, how sharply it turns (1/m, to the left), how far it leans to the left, where the left pedal is, how far the wheels have turned; radians. */
  speed = 0; private bend = 0; private tilt = 0; private crank = 0; private rolled = 0; private wheel = 0; private h = 0; private pitch = 0;
  /** How much of each way of riding there is, and how much of it he pedals. */ private readonly much: Record<Way, number> = { ride: 0, free: 0, stand: 0 }; private readonly layers: Partial<Record<Way, Layer>> = {}; private loose = 0; private lets = 0; private pedals = 0; private coasts = 3; private layer: Layer | null = null;
  /** Weights of hands and feet. */ private readonly grip = { left: 0, right: 0 }; private readonly foot = { left: 0, right: 0 }; private ground = 0; private sits = 0; private leans = 0; private readonly stood = new Vector3(); private placed = false; private clock = 0; private solid = true;
  /** Metres he may roll until he meets something, whether that is a person, for how long he has stood before it, how often already; how far along his way he makes for; when he looks again. */ private room = 99; private somebody = false; private stuck = 0; private tries = 0; private ahead = 2; private seen = 0;
  /** Astride, one foot on the ground, he pushes it back so many metres and round. */ private scoots: { back: number; t: number } | null = null; /** Where both ankles were when he set about getting on, and how far that is from the recording. */ private readonly before = { left: new Vector3(), right: new Vector3() }; private readonly gap: { left?: Vector3; right?: Vector3 } = {}; private away: Vector3 | null = null; /** A step of the foot that stands. */ private readonly stepped = new Vector3(); private step_ = -1; /** Each wheel: how high it is and how fast it rises. */ private readonly wheels = { front: { y: NaN, v: 0 }, rear: { y: NaN, v: 0 } };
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
    if (this.trip) this.trip.done = true; const t = Object.assign(new Wait(), { way: [] as Vector3[], near: Math.max(0.6, o.near), speed: clamp(o.speed ?? (o.run ? 6.4 : 3.9), 0.8, 9), stands: !!o.run, rest: null as Vector3 | null, goes: (): unknown => 0 }); this.trip = t; this.tries = 0; this.scoots = null; this.seen = 0; t.way = this.finds(goal, t); return t;
  }
  /** The way for somebody on foot, further away from the walls where there is room, for a bicycle needs more of it; and only as far as wheels go: not up or down stairs. */
  private finds(goal: Vector3, trip: { rest: Vector3 | null; goes: () => unknown }): Vector3[] { const way = this.ways(goal, trip); trip.goes = this.p.moored([goal.clone(), trip.rest, ...way], true); return way; }
  private ways(goal: Vector3, trip: { rest: Vector3 | null }): Vector3[] {
    const W = this.g.world, way = W.path(this.bike.position, goal).map((x) => x.clone()); trip.rest = null; if (!way.length) return [goal.clone()];
    for (let i = 0, a = this.bike.position; i < way.length; a = way[i++]!) { const b = way[i]!, l = Math.hypot(b.x - a.x, b.z - a.z); if (Math.abs(b.y - a.y) < 0.25) continue; const high: number[] = []; for (let d = 0; d <= l; d += 0.2) { high.push(W.ground(a.x + ((b.x - a.x) * d) / l, a.z + ((b.z - a.z) * d) / l, (high.at(-1) ?? a.y) + 0.5).y); const n = high.length; if (n > 3 && Math.abs(high[n - 1]! - high[n - 4]!) > 0.3) { const k = Math.max(0, d - 1.8) / l; trip.rest = way[way.length - 1]!; way.splice(i, way.length, new Vector3(a.x + (b.x - a.x) * k, a.y, a.z + (b.z - a.z) * k)); break; } } if (trip.rest) break; }
    for (const n of way.slice(0, -1)) { v.set(0, 0, 0); from.set(n.x, n.y + 0.5, n.z); for (let i = 0; i < 8; i++) { const h = W.ray(from, dir.set(Math.sin((i * Math.PI) / 4), 0, Math.cos((i * Math.PI) / 4)), 0.9, { people: false, vehicles: 'block' }); if (h) v.addScaledVector(dir, h.distance - 0.9); } const l = v.length(); if (l > 0.05 && !W.ray(from, v, Math.min(l, 0.6) + 0.3, { people: false, vehicles: 'block' })) n.addScaledVector(v, Math.min(1, 0.6 / l)); }
    return way;
  }
  /** Lets go of the bar while he rides, for so many seconds. */ free(seconds: number): Done { this.loose = Math.max(this.loose, seconds); const t = new Wait(); this.g.after(seconds, () => { t.done = true; }); return t; }
  /** Brakes, and puts a foot down. */ halt(): void { if (this.trip) this.trip.done = true; this.trip = null; }
  /** Brakes, gets off and leaves it on its stand. */
  leave(): Done { this.halt(); return (this.off ??= new Wait()); }
  /** Off it at once, where a film is cut: it stands on its stand. */
  off_(): void { const was = this.holds; if (this.gone) return; this.speed = this.tilt = 0; if (was) this.place(0); this.end(); if (was) { this.p.unridden_(); this.parks(); } }
  /** Broken off: he is hit, falls, or was taken elsewhere. The bicycle falls over, unless it stood. */
  stop(): void {
    if (this.gone) return; const { p, bike } = this, was = this.holds; this.end(); if (!was) return; p.unridden_(); if (this.speed > 0.6 || Math.abs(this.tilt) > 0.02) { const f = v.set(0, 0, 1).transformDirection(bike.matrixWorld); this.g.world.tumble(bike, { mass: 16, surface: 'metal', velocity: f.clone().multiplyScalar(this.speed), spin: new Vector3().copy(f).multiplyScalar(this.tilt > 0 ? -1.4 : 1.4) }); } else this.parks();
  }
  private end(): void { this.gone = true; this.holds = false; this.on.done = true; if (this.off) this.off.done = true; if (this.trip) this.trip.done = true; this.trip = null; const all = this.p.body.workers, i = all.indexOf(this); if (i >= 0) all.splice(i, 1); }
  /** From now on it is his, and nobody walks round a box where it stood. */
  private lifts(): void { const { p, bike } = this; if (this.solid) { this.solid = false; const under = bike.parent, S = this.g.scene; bike.updateWorldMatrix(true, false); M4.copy(bike.matrixWorld); p.takesUp(bike); S.add(bike); if (under && under !== S) M4.decompose(bike.position, bike.quaternion, bike.scale); } /* from a deck as well: while he rides it, its place is one in the world, like his own */ this.holds = true; p.body.workers.push(this); p.rides_(this.bar, () => this.bar.step(0)); p.body.grip.left = p.body.grip.right = 0; bike.userData['work']?.(0, 'stand'); }
  private parks(): void { const { bike } = this, W = this.g.world as World; bike.userData['work']?.(1, 'stand'); if (!this.solid) { this.solid = true; const f = W.carry && W.below(v.copy(bike.position).setY(bike.position.y + 0.35), 0.7); if (f && W.carry!.within(f.owner)) (f.object ?? f.owner).attach(bike); /* on a deck it goes along with that */ this.g.world.add(bike, { solid: 'box', moves: true } as never); } }
  /** The floor has taken him along, and what he rides with him; `turn`: degrees clockwise. */
  carried(m: Matrix4, turn: number): void {
    if (!this.holds) return; const { bike, p, wheels } = this, y = bike.position.y; bike.position.applyMatrix4(m); bike.quaternion.premultiply(q.setFromRotationMatrix(m)); bike.updateMatrixWorld(true); this.h += turn; wheels.front.y += bike.position.y - y; wheels.rear.y += bike.position.y - y; for (const x of [this.stood, this.stepped, this.before.left, this.before.right]) x.applyMatrix4(m); p.object.quaternion.premultiply(q);
  }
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
      case 'turns': if (this.t < 2.4 && (this.t < 0.2 || Math.abs(wrap(p.heading - (this.h + ON.turn))) > 8 || (p.body as unknown as { feet: readonly { step: number; ox: number; oz: number; oyaw: number }[] }).feet.some((f) => f.step >= 0 || Math.hypot(f.ox, f.oz) > 0.05 || Math.abs(f.oyaw) > 0.2))) return true; /* and both feet have come after him */ for (const s of SIDES) p.body.jointAt(J[`${s}Foot`]!, this.before[s]); this.lifts(); this.layer = p.boards_('ride_bike', p.recording(ON.m), { fade: 0.6, from: ON.from, until: ON.to, hold: true }); return this.next('mounts');
      case 'mounts': { // hand on the bar, hand on the saddle, over with the leg, and down
        const t = this.layer!.t; this.along(ON, t); this.grip.left = at(t, 0.55, 1.05); this.grip.right = at(t, 3.1, 3.7); this.ground = at(t, 0.3, 0.85); this.foot.right = at(t, 3.35, 3.95); this.sits = at(t, 3.0, 3.85); this.tilt += (0.1 - this.tilt) * ease(3, dt); this.crank += wrap(START - this.crank / RAD) * RAD * ease(2.5, dt); this.place(dt); if (t < ON.to - 0.03) return true; this.on.done = true; this.leans = 1; this.loops(0.7); return this.next(this.trip ? 'rides' : 'stands');
      }
      case 'stands': case 'rides': { if (this.off && this.speed < 0.05 && this.stage === 'stands' && this.t > 0.25) { this.layer = p.boards_('ride_bike', p.recording(OFF.m), { fade: 0.55, from: OFF.from, until: OFF.to, hold: true }); for (const k of ['ride', 'free', 'stand'] as const) delete this.layers[k]; this.next('leaves'); return true; } this.rolls(dt); return true; }
      case 'leaves': { // the leg back over the wheel, and both feet beside it
        const t = this.layer!.t; this.along(OFF, t); this.grip.left = 1 - at(t, 6.95, 7.35); this.grip.right = 1 - at(t, 6.6, 7.15); this.ground = 1 - at(t, 6.6, 6.95); this.foot.right = 1 - at(t, 3.75, 4.05); this.sits = 1 - at(t, 3.9, 4.6); this.wheel *= 1 - ease(3, dt); this.tilt += (0.105 - this.tilt) * ease(2.5, dt); if (t > 6.5) bike.userData['work']?.(at(t, 6.5, 6.9), 'stand'); this.place(dt); if (t < OFF.to - 0.06) return true;
        this.end(); this.parks(); p.unridden_(); p.stands_(); return false;
      }
    }
  }
  /** Where he begins to get on, in the world. */
  private start(out: Vector3): Vector3 { if (!this.holds) { const e = this.bike.matrixWorld.elements; this.bike.updateWorldMatrix(true, false); this.h = 180 - Math.atan2(e[8]!, e[10]!) / RAD; } this.beside(ON, 0, 0, 0, out); const f = this.g.world.ground(out.x, out.z, out.y + 0.6); if (!f.none) out.y = f.y; return out; }
  private get size(): number { return (this.p.body.proto.hip / MEASURED) * this.p.body.scale[1]; }
  /** A place of the recording, metres to his left and ahead of where he began, beside the real bicycle. Returns how he is turned there, degrees. */
  private beside(k: typeof ON | typeof OFF, x: number, z: number, yaw: number, out: Vector3): number {
    const s = this.size, a = -k.turn * RAD, dx = x - k.crank[0] * s, dz = z - k.crank[1] * s, bx = dx * Math.cos(a) + dz * Math.sin(a), bz = -dx * Math.sin(a) + dz * Math.cos(a), y = Math.PI - this.h * RAD, e = this.bike.matrixWorld.elements, P = this.holds ? this.bike.position : w.set(e[12]!, e[13]!, e[14]!) /* it may stand on a deck */; out.set(P.x + bx * Math.cos(y) + bz * Math.sin(y), P.y, P.z - bx * Math.sin(y) + bz * Math.cos(y)); return this.h - (yaw / RAD - k.turn);
  }
  private readonly root = [0, 0, 0];
  /** He goes as he went then, and the bicycle stays under him. */
  private along(k: typeof ON | typeof OFF, t: number): void {
    const { p, root: r } = this, c = this.layer!.clip, hip = p.body.proto.hip, s = p.body.scale[0]; c.root(t, hip, r); const h = this.beside(k, r[0]! * s, r[1]! * s, r[2]!, v), g = this.g.world.ground(v.x, v.z, this.bike.position.y + 0.6); if (this.stage === 'mounts' && !this.away) this.away = w.copy(p.position).sub(v).setY(0).clampLength(0, 0.25).clone(); /* a hand's breadth beside where the recording begins: that goes in the first steps */ const late = this.stage === 'mounts' ? 1 - swing(t / 0.7) : 0; p.position.set(v.x + (this.away?.x ?? 0) * late, g.none ? this.bike.position.y : g.y, v.z + (this.away?.z ?? 0) * late);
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
    const { p, bike } = this, trip = this.trip, P = bike.position; trip?.goes(); const y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y); let want = 0, bend = 0, left = 0;
    if (this.loose > 0) this.loose -= dt;
    if (trip && !this.scoots) { // towards a place on his way that lies a little ahead: so he cuts no corner and draws no angles
      const way = trip.way; while (way.length > 1 && (Math.hypot(way[0]!.x - P.x, way[0]!.z - P.z) < 0.9 || ((way[1]!.x - way[0]!.x) * (P.x - way[0]!.x) + (way[1]!.z - way[0]!.z) * (P.z - way[0]!.z) > 0 && Math.hypot(way[0]!.x - P.x, way[0]!.z - P.z) < 3))) way.shift();
      if ((this.seen -= dt) < 0) { this.seen = 0.1; this.looks(way, fx, fz); } p.glanceAt([P.x + fx * 9, P.y + 1.4, P.z + fz * 9], 0.4); left = this.along_(way, this.ahead, w);
      const dx = w.x - P.x, dz = w.z - P.z, far = Math.hypot(dx, dz) || 1, side = (dx * fz - dz * fx) / far, front = (dx * fx + dz * fz) / far, end = way[way.length - 1]!, ex = end.x - P.x, ez = end.z - P.z, near = Math.hypot(ex, ez); bend = clamp(front < 0 ? Math.sign(side || 1) * 0.6 : (2 * side) / far, -0.6, 0.6); // the circle that leads there
      if (way.length < 2 && (near < trip.near || (near < 2.4 && ex * fx + ez * fz < 0))) { if (trip.rest) { this.walks(trip); return; } trip.done = true; this.trip = null; } else {
        // As fast as he likes, as the bend lets him, as he sees ahead, and so that he can still stop before what is in his way.
        want = Math.min(trip.speed, Math.sqrt(2.3 / Math.max(0.01, Math.abs(bend))), 1.3 + (this.ahead - 1.1) / 0.55, trip.near > 1.5 ? 99 : Math.sqrt(2 * 1.25 * Math.max(0.05, left - trip.near * 0.4)), this.room > 90 ? 99 : Math.sqrt(3.2 * Math.max(0, (this.room -= this.speed * dt) - 0.3)));
        const about = front < 0.25 && !this.circle(side, fx, fz); if (want < 0.3 || about) want = 0; if (this.speed < 0.05 && !want && !this.somebody) this.stuck += dt; else if (want) this.stuck = 0;
        if (this.speed < 0.05 && about && this.room > 0.3) this.scoots = { back: 0, t: 0 }; else if (this.stuck > 0.6) { this.stuck = 0; if (++this.tries > 2) { this.walks(trip); return; } trip.way = this.finds(trip.rest ?? end, trip); this.scoots = { back: 1, t: 0 }; } if (want && this.stage === 'stands') this.next('rides');
      }
    }
    if (this.scoots) this.pushes(dt, fx, fz);
    const push = want > this.speed ? (trip?.stands ? 2.1 : 1.15) * clamp(1.6 - this.speed / Math.max(1, want), 0.25, 1) : -1.9; this.speed = want > this.speed ? Math.min(want, this.speed + push * dt) : Math.max(want, this.speed + push * dt);
    this.bend += (bend - this.bend) * ease(this.speed < 1.5 ? 4 : 6, dt); if (this.speed < 0.03 && !want) { this.speed = 0; if (this.stage === 'rides') this.next('stands'); }
    // The rear wheel goes where it looks, the front one where it is turned.
    const waver = Math.sin(this.clock * 2.1) * 0.6 + Math.sin(this.clock * 3.7 + 1) * 0.4, slow = this.speed / (1 + this.speed ** 2 * 0.5), turn = this.speed * (this.bend + waver * 0.05 * slow) * dt; const rx = P.x - fx * BEHIND + fx * this.speed * dt, rz = P.z - fz * BEHIND + fz * this.speed * dt; this.h -= turn / RAD; const y1 = Math.PI - this.h * RAD, gx = Math.sin(y1), gz = Math.cos(y1); P.x = rx + gx * BEHIND; P.z = rz + gz * BEHIND;
    this.rolled += (this.speed * dt) / R; if (!this.scoots) this.wheel += (Math.atan(BASE * this.bend + waver * 0.12 * slow) - this.wheel) * ease(9, dt);
    // Pedals: he turns them while he gathers speed or keeps it, and lets them rest, one ahead and one behind, when he brakes, or now and then for some metres.
    this.coasts -= dt; if (this.coasts < -2.2) this.coasts = this.p.rng.range(5, 11); const works = this.stage === 'rides' && want > 0.2 && want >= this.speed - 0.05 && (this.coasts > 0 || this.speed < want - 0.15 || !!trip?.stands); this.pedals += ((works ? 1 : 0) - this.pedals) * ease(works ? 5 : 4, dt); const level = Math.sin(this.crank); let spin = (this.speed / TURN) * 2 * Math.PI * this.pedals; if (!works && this.stage === 'rides' && Math.abs(level) > 0.06) spin = Math.max(spin, 1.6); this.crank += spin * dt;
    if (this.stage === 'stands') this.crank += wrap(START - this.crank / RAD) * RAD * ease(3, dt); // the right pedal ahead and up a little, for the next start
    // It leans as far as the bend throws it outwards; when he stands it leans on his leg.
    const g0 = Math.atan((this.speed ** 2 * this.bend) / 9.81), stands = this.stage === 'stands' || this.speed < 0.9 ? 1 - clamp(this.speed / 0.9, 0, 1) : 0, sway = this.much.stand * Math.cos(this.crank) * -0.085; this.tilt += (g0 + waver * 0.02 * slow + stands * 0.11 + sway - this.tilt) * ease(stands > 0.5 ? 5 : 8, dt); this.leans += ((this.stage === 'stands' || (!want && this.speed < 0.25) ? 1 : 0) - this.leans) * ease(want ? 9 : 7, dt); this.ground = this.leans; if (this.stage === 'rides' && this.ground < 0.01) this.placed = false;
    this.sits += (1 - this.much.stand - this.sits) * ease(5, dt); for (const s of SIDES) this.grip[s] += ((1 - this.lets) - this.grip[s]) * ease(this.lets > 0.02 ? 2.3 : 5, dt); this.foot.right += (1 - this.foot.right) * ease(6, dt); this.foot.left = 1; this.shares(dt); this.turnsLoops(); this.place(dt); if (this.stage === 'stands') this.treads(dt); this.seat();
  }
  /** The place so many metres on along his way; returns how long that still is. */
  private along_(way: readonly Vector3[], far: number, out: Vector3): number { let { x, z } = this.bike.position, rest = far, left = 0, found = false; out.copy(way[way.length - 1]!); for (const n of way) { const d = Math.hypot(n.x - x, n.z - z); if (!found && d >= rest) { out.set(x + ((n.x - x) * rest) / d, 0, z + ((n.z - z) * rest) / d); found = true; } rest -= d; left += d; x = n.x; z = n.z; } return left; }
  /** Metres from his front wheel to what stands between him and that place, over a kerb and under a bench, and at the height of the bar; null if nothing does. */
  private meets(to: Vector3, far?: number): number | null {
    const P = this.bike.position, x = to.x - P.x, z = to.z - P.z, l = Math.hypot(x, z) || 1; let best: number | null = null;
    for (const up of [0.32, 0.8]) { const h = this.g.world.ray(from.set(P.x, P.y + up, P.z), dir.set(x / l, Math.tan(this.pitch), z / l), far ?? l + 0.2, { people: false, vehicles: 'block' }); if (h && Math.abs(h.normal.y) < 0.6 && (best === null || h.distance - 1 < best)) best = h.distance - 1; } return best;
  }
  /** As far ahead along his way as he can make for in a straight line, less before a corner; and how far his front wheel may still go: to somebody, to a car, to what stands there. */
  private looks(way: readonly Vector3[], fx: number, fz: number): void {
    const P = this.bike.position, far = 2.2 + this.speed * 0.5 + this.speed ** 2 / 3.2; let a = 1.5 + this.speed * 0.55, met: number | null = null; this.room = 99; this.somebody = false;
    for (; ; a = Math.max(1.1, a * 0.72)) { this.along_(way, a, w); met = this.meets(w); if (met === null || a <= 1.1) break; } this.ahead = a; if (met !== null) this.room = met;
    for (const o of [...(this.g.people as unknown as { all: readonly Person[] }).all, this.g.player as unknown as Person]) { const at = o?.position; if (!at || o === this.p || o.alive === false) continue; const dx = at.x - P.x, dz = at.z - P.z, d = dx * fx + dz * fz; if (d > 0.4 && d < far + 1.3 && Math.abs(dx * fz - dz * fx) < 0.55 && Math.abs(at.y - P.y) < 1.5 && d - 1.3 < this.room) { this.room = d - 1.3; this.somebody = true; } }
    if ((this.g.world as World).passing(from.set(P.x + fx * 0.5, P.y + 0.6, P.z + fz * 0.5), dir.set(P.x + fx * (far + 1), P.y + 0.6, P.z + fz * (far + 1)))) { const m = this.meets(v.set(P.x + fx * far, 0, P.z + fz * far), far + 1); if (m !== null && m < this.room) { this.room = m; this.somebody = false; } }
  }
  /** Is there room to ride round to that side? */
  private circle(side: number, fx: number, fz: number): boolean { const P = this.bike.position, k = side < 0 ? -1.9 : 1.9, x = P.x + fz * k, z = P.z - fx * k; return (this.g.world as World).free(x - 2.3, P.y + 0.32, z - 2.3, x + 2.3, P.y + 1, z + 2.3); }
  /** In a narrow place nobody rides round: he stays astride, pushes it back with his foot, and turns it where it stands. */
  private pushes(dt: number, fx: number, fz: number): void {
    const s = this.scoots!, P = this.bike.position, trip = this.trip; if (!trip) { this.scoots = null; return; } s.t += dt; const k = swing(s.t / 0.4);
    if (s.back > 0) { const by = Math.min(s.back, 0.6 * k * dt); s.back -= by; if (this.g.world.ray(from.set(P.x, P.y + 0.4, P.z), dir.set(-fx, 0, -fz), 1.15, { people: false })) s.back = 0; else { P.x -= fx * by; P.z -= fz * by; this.rolled -= by / R; } if (s.back > 0.4) return; }
    this.along_(trip.way, 1.6, w); const off = wrap(this.g.world.heading(w, P) - this.h), by = Math.sign(off) * Math.min(Math.abs(off), 75 * k * dt), x = P.x - fx * BEHIND, z = P.z - fz * BEHIND; this.h += by; const y = Math.PI - this.h * RAD; P.x = x + Math.sin(y) * BEHIND; P.z = z + Math.cos(y) * BEHIND; this.wheel += (-Math.sign(off) * 0.5 * clamp(Math.abs(off) / 40, 0, 1) - this.wheel) * ease(6, dt); if (Math.abs(off) < 12 && s.back <= 0) { this.scoots = null; this.seen = 0; }
  }
  /** There is no way through on wheels. */
  private walks(trip: NonNullable<typeof this.trip>): void { const { p, g } = this, goal = (trip.rest ?? trip.way[trip.way.length - 1]!).clone(); this.trip = null; this.stuck = 0; g.log(`${p.name} does not get through on the bicycle, gets off and walks the rest`); const off = this.leave(); g.run(function* () { yield off; if (p.fit) yield p.goTo(goal, { near: trip.near }); trip.done = true; }); }
  /** How high a wheel is. It comes up to a kerb a little before it is there and down from one a little after: it is round, and he takes the blow out of it with his arms. What is higher than a hand's length it does not climb. */
  private rises(o: { y: number; v: number }, x: number, z: number, fx: number, fz: number, dt: number): number {
    const from = (Number.isNaN(o.y) ? this.bike.position.y : o.y) + 0.3, d = 0.12 + this.speed * 0.09, a = this.g.world.ground(x, z, from), b = this.g.world.ground(x + fx * d, z + fz * d, from), to = Math.max(a.none ? -1e9 : a.y, b.none ? -1e9 : b.y); if (to < -1e8) return Number.isNaN(o.y) ? this.bike.position.y : o.y;
    if (!dt || Number.isNaN(o.y)) { o.y = to; o.v = 0; } else { const k = 20, t = Math.min(dt, 0.05); o.v += ((to - o.y) * k * k - o.v * 2 * k) * t; o.y += o.v * t; } return o.y;
  }
  /** The bicycle on the ground: how high, along the slope, over to the side; then its parts. */
  private place(dt: number): void {
    const { bike, part } = this, P = bike.position, y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y), ya = this.rises(this.wheels.front, P.x + fx * 0.64, P.z + fz * 0.64, fx, fz, dt), yb = this.rises(this.wheels.rear, P.x - fx * BEHIND, P.z - fz * BEHIND, fx, fz, dt); this.pitch = Math.atan2(ya - yb, BASE); P.y = yb + (ya - yb) * (BEHIND / BASE);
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
  private down(b: Body, out: Vector3): Vector3 { if (this.placed && (this.stage === 'stands' || (this.stage === 'rides' && this.trip))) return out.copy(this.stood).applyMatrix4(b.back); /* he pushes off, and it stays where it stood */ this.beneath(out); if (this.stage !== 'rides') { this.stood.copy(out); this.placed = true; } return out.applyMatrix4(b.back); }
  /** Where his left foot has its place on the ground, beside the bicycle. */
  private beneath(out: Vector3): Vector3 { this.bike.getWorldPosition(out); const y = Math.PI - this.h * RAD, fx = Math.sin(y), fz = Math.cos(y), s = 0.285 * this.size, a = this.stage === 'rides' ? 0 : -0.115; out.set(out.x + fz * s + fx * a, 0, out.z - fx * s + fz * a); const f = this.g.world.ground(out.x, out.z, this.bike.position.y + 0.6); out.y = (f.none ? this.bike.position.y : f.y) + 0.1 * this.size; return out; }
  /** It stands there until that place has gone on under him; then it comes after in a step. */
  private treads(dt: number): void { this.beneath(v); if (!this.placed) { this.stood.copy(v); this.placed = true; this.step_ = -1; return; } if (this.step_ < 0) { if (Math.hypot(v.x - this.stood.x, v.z - this.stood.z) < 0.15) return; this.stepped.copy(this.stood); this.step_ = 0; } this.step_ = Math.min(1, this.step_ + dt / 0.28); this.stood.lerpVectors(this.stepped, v, swing(this.step_)); this.stood.y += Math.sin(Math.PI * this.step_) * 0.05; if (this.step_ >= 1) this.step_ = -1; }
  legs(b: Body): void {
    if (this.gone) return; const { sk } = b, { P, Q } = sk; for (const s of SIDES) {
      const k = s === 'left' ? 1 : -1, a = J[`${s}UpperLeg`]!, l = J[`${s}LowerLeg`]!, f = J[`${s}Foot`]!, t = J[`${s}Toes`]!, pedal = this.part[`pedal_${s}`]!.o, g = s === 'left' ? this.ground : 0, afoot = this.stage === 'mounts' || this.stage === 'leaves', on = afoot && s === 'left' ? g : Math.max(this.foot[s], g); if (afoot) { const over = s === 'right' ? this.clears(P[f * 3]!, P[f * 3 + 2]!, b) * (1 - swing(this.foot.right)) : 0; if (over > P[f * 3 + 1]!) sk.reach(a, l, f, P[f * 3]!, over, P[f * 3 + 2]!, P[l * 3]!, P[l * 3 + 1]!, P[l * 3 + 2]!, 0.2); const deep = 0.012 - Math.min(P[t * 3 + 1]!, P[f * 3 + 1]! - 0.088); if (deep > 0) sk.reach(a, l, f, P[f * 3]!, P[f * 3 + 1]! + deep, P[f * 3 + 2]!); /* never into the ground, however far his hips have come down */ }
      if (this.stage === 'mounts' && this.layer!.t < 0.8) { const lift = Math.sin(Math.PI * swing(this.layer!.w)) * 0.035; if (lift > 0.001) sk.reach(a, l, f, P[f * 3]!, P[f * 3 + 1]! + lift, P[f * 3 + 2]!); } /* a small step to where that recording begins */
      if (on < 0.004) continue; const slant = this.slant(s); // the sole on the pedal, its ball over the middle of it
      axisOf(Q, f * 4, 0, 0, 1, a3); q2.setFromAxisAngle(Y, k * 7 * RAD).multiply(q.setFromAxisAngle(X, -slant)); v.set(P[t * 3]! - P[f * 3]!, P[t * 3 + 1]! - P[f * 3 + 1]!, P[t * 3 + 2]! - P[f * 3 + 2]!).applyQuaternion(q.set(Q[f * 4]!, Q[f * 4 + 1]!, Q[f * 4 + 2]!, Q[f * 4 + 3]!).invert()); const lx = v.x, ly = v.y, lz = v.z; pedal.getWorldPosition(w).applyMatrix4(b.back); const up = 0.032; v.set(lx, ly, lz).applyQuaternion(q2); const px = w.x - v.x - k * 0.005, py = w.y + up - v.y, pz = w.z - v.z; let x = px, y = py, z = pz;
      if (g > 0.004) { const e = afoot ? 1 : swing(g); /* getting on and off he stands on it, and never on that pedal */ this.down(b, w); const lift = Math.sin(Math.PI * swing(g)) * 0.05; x += (w.x - x) * e; y += (w.y - y) * e + lift; z += (w.z - z) * e; q2.slerp(q.setFromAxisAngle(Y, 14 * RAD).multiply(q3.setFromAxisAngle(Z, this.tilt)), e); }
      const n = afoot ? swing(on) : 1; this.sets(b, a, l, f, x, y, z, k, n);
    }
    if (this.stage === 'mounts' && this.layer!.t < 0.7) for (const s of SIDES) { // where he stood, with one foot on the kerb perhaps, goes over into where he stood in the recording
      const a = J[`${s}UpperLeg`]!, l = J[`${s}LowerLeg`]!, f = J[`${s}Foot`]!, w0 = this.before[s]; if (!this.gap[s]) { this.gap[s] = v.copy(w0).applyMatrix4(b.back).sub(w.set(P[f * 3]!, P[f * 3 + 1]!, P[f * 3 + 2]!)).clone(); if (this.gap[s]!.length() > 0.3) this.gap[s]!.set(0, 0, 0); } const d = this.gap[s]!, k = 1 - swing(this.layer!.t / 0.6); if (k > 0.001 && d.lengthSq() > 1e-6) sk.reach(a, l, f, P[f * 3]! + d.x * k, P[f * 3 + 1]! + d.y * k, P[f * 3 + 2]! + d.z * k);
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
