import { BoxGeometry, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Controls, Driver, Facing, Game, Person, Place, Surface, Vehicle } from '../contract.ts';
import { choose, fail } from '../core/errors.ts';
import { follows, type Shape, SHAPES, Tally, whole, within } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import { playersOf } from '../core/seats.ts';
import type { Sole } from '../world/carry.ts';
import type { World } from '../world/index.ts';
import type { Plan } from './bump.ts';
import { type Sleeves, sleevesOf } from './cloth.ts';
import { type Ball, ballsOf, feel, floorBelow, gather, type Knock, resolve, spot, Walls } from './ground.ts';
import { Chassis, type Wheel } from './physics.ts';
import { type DriveSpec, G, type ShapeSpec } from './spec.ts';
import { type CarDoor, credibleDoors, type DoorName, Doors, type DoorsData, type Gap, type P3 } from './doors.ts';
import type { RoadVehicle } from './index.ts';
import type { Livery } from './livery.ts';
import { loadOf, stow } from './luggage.ts';
import { PROPPED, UPRIGHT } from './stand.ts';
import type { Wear } from './wear.ts';

/** Black vinyl: 0.8 per cent under its skin, 3 to 4 with it. */
const BLACK: Inside = { color: '#171615', shine: 0, mirror: 'flat' };
/** Colour of dashboard, doors and seats, how much they shine, and the mirror in the middle: flat as it came, or a wide one clipped over it, in which the lanes beside show as well. */
export interface Inside { readonly color: string; readonly shine: number; readonly mirror: 'flat' | 'wide' }
const RAD = Math.PI / 180, RPM = 60 / (2 * Math.PI), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** The library entry's data: shape measured on the model, how it drives, how it is dressed. */
export interface VehicleData extends ShapeSpec {
  drive: DriveSpec; plate?: 'us' | 'jp' | 'eu' | null; colors?: string; paint?: string; beacons?: 'us' | 'jp' | 'red'; sign?: string;
  steering?: { at: [number, number, number]; axis: [number, number, number]; radius: number };
  /** Motorcycles: the right grip. */ grips?: { at: [number, number, number]; axis: [number, number, number]; r: number; half: number };
  /** Motorcycles: where one sits on it, on top of the saddle; the right footpeg; where a hand lies on the tank; and how high a leg has to go over its back. */ saddle?: { at: P3; peg: P3; tank: P3; over: number };
  /** What its dashboard throws back in its picture, linear r g b. */ inside?: [number, number, number];
  /** Where a lens sees most of the road over his shoulder, out of the back, and when he turns round: found by rays through the model (library/make/vehicles/views.ts). Place, degrees to the right, degrees up. */ views?: Record<'shoulder' | 'behind' | 'back', [number, number, number, number, number]>;
  /** Gear lever of cars with a manual gearbox: middle of the knob, foot, size of the knob, and the box its triangles lie in. */
  lever?: { knob: [number, number, number]; foot: [number, number, number]; r: number; box: [[number, number, number], [number, number, number]] };
  gauges?: { at: [number, number, number]; n: [number, number, number]; up: [number, number, number]; w: number; h: number };
  plates?: Record<string, { at: [number, number, number]; n: [number, number, number]; up: [number, number, number]; w: number; h: number }>;
  lamps?: Record<string, number[][]>;
  /** Racing cars: where the number goes. */
  numbers?: { door?: [number, number, number]; roof?: [number, number]; ink?: 'white' | 'black' };
  /** Its whole skin is a canvas for a livery. */
  livery?: boolean;
  /** Police cars and taxis: where the name of the town goes. */
  town?: { z: number; y: number; w: number; h: number; ink: string };
  /** Golf carts: where their own name goes, on the nose and on the tail: middle of it above the ground, width, height. */
  title?: { ends: [y: number, w: number, h: number][]; ink: string };
  /** The sound of its horn, where it is no ordinary one. */
  horn?: 'duck_horn';
  /** What opens on it: doors, boot, bonnet. */ doors?: DoorsData;
}
/** One dent: where, which way, how deep, all in the vehicle's own space. */
const hundredths = (x: number): number => Math.round(x * 100) / 100, tens = (x: number): number => Math.round(x / 10) * 10;
export interface Dent { x: number; y: number; z: number; nx: number; ny: number; nz: number; speed: number }
export type Help = 'easy' | 'normal' | 'off';
/** How much the car helps: steering that catches slides, feet that feel the grip, a calming hand on the turning. */
export const HELP: Record<Help, { hands: number; care: number; calm: number }> = { easy: { hands: 0.85, care: 0.97, calm: 0.75 }, normal: { hands: 0.62, care: 0.8, calm: 0.25 }, off: { hands: 0, care: 0, calm: 0 } };

/**
 * A vehicle is taken away. Whoever still is in it in the next step stands where it was; not at once, for most games put him into another one right away (`car.remove(); g.player.drive(other)`), and then nothing of his changes. Where nobody can
 * walk, in a game with `controls: 'drive'`, he stays in what is gone until the game gives him something else to drive.
 */
export function empties(g: Game, v: { readonly object: Object3D; readonly position: Vector3; readonly heading: number }): void {
  if (follows(g)) return; type Who = { vehicle: unknown; exit(v: unknown): Vector3 | null; stepOut(b: { v: unknown }, at: Vector3, facing: number): void }; type Rider = { riding: Object3D | null; ride(on: null, seat?: 'driver', o?: { climbs: boolean }): unknown };
  const all = playersOf(g) as unknown as readonly Who[], people = ((g as unknown as { made?: Map<string, { all?: readonly Rider[] }> }).made?.get('people')?.all ?? []); if (!all.some((p) => p.vehicle === v) && !people.some((p) => p.riding === v.object)) return;
  g.after(0, () => {
    if ((g.input as unknown as { actionNames(): string[] }).actionNames().includes('move')) for (const p of playersOf(g) as unknown as readonly Who[]) if (p.vehicle === v) p.stepOut({ v }, p.exit(v) ?? v.position.clone(), v.heading);
    for (const p of [...people]) if (p.riding === v.object) void p.ride(null, 'driver', { climbs: false });
  });
}

export class Car implements Vehicle {
  readonly id: string;
  /** What captions and lists call it. */
  name = '';
  /** Race number on doors and roof, 0 to 99. */
  number: number | null = null;
  livery: Livery | null = null;
  /** On the doors of police cars and taxis, on the nose of a golf cart. */
  town = '';
  readonly object = new Object3D();
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly body: Chassis;
  readonly data: VehicleData;
  readonly spec: DriveSpec;
  readonly rng: Random;
  readonly balls: Ball[];
  readonly plan: Plan;
  readonly half: [number, number, number];
  controls: Controls = { steer: 0, throttle: 0, brake: 0 };
  indicator: 'off' | 'left' | 'right' | 'both' = 'off';
  /** Lights and siren of emergency vehicles. `siren` gives sound and lights, `beacon` only the lights. */
  beacon = false;
  color: string;
  plate: string;
  /** 0 showroom .. 1 barn find. */
  dirt = 0.3;
  damage = 0;
  wrecked = false;
  help: Help = 'normal';
  /** Seconds the horn still sounds. */
  honk = 0;
  /** Dents waiting for the bodywork, all dents so far, and which corners have lost their lamps: 'head_l', 'tail_r', ... */
  readonly fresh: Dent[] = [];
  readonly dents: Dent[] = [];
  readonly broken = new Set<string>();
  glass = 0;
  /** Gear shown on the lever: also while shifting. */
  reversing = false;
  /** Set by traffic while it only slides along its lane, far from any camera. */
  rail: { hold(car: Car, dt: number): void } | null = null;
  /** What whoever drives it wears; null: what suits the car. */
  get sleeves(): Sleeves | null { return this.wears; }
  set sleeves(x: Sleeves | null) { const s = x === null ? null : sleevesOf(x, 'vehicle.sleeves'); if (s && s[0] !== '#') { if (this.spec.bike) fail('vehicle.sleeves', 'whoever rides a motorcycle has clothes of his own', "give a colour: sleeves: '#2b3038'."); const a = (this.g as any).assets, all = (a?.source?.items ?? {}) as Record<string, any>, id = Object.keys(all).find((i) => all[i].kind === 'sleeve' && all[i].data?.sleeves === s); if (id && !a.has(id)) fail('vehicle.sleeves', `the '${s}' sleeves are not loaded`, `write sleeves: '${s}' in g.vehicles.add, or list them: assets: ['${id}', '${id.replace('arms', 'driver')}'].`); } this.wears = s; }
  private wears: Sleeves | null = null;
  /** What it last ran into, for sound and rumble; cleared by whoever reads it. */
  readonly knock: Knock = { speed: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'metal', scrape: 0 };
  /** Set when another vehicle was hit. */
  touched: Car | null = null;
  player = false;
  gone = false;
  /** One of a stream of traffic, where cars come and go. @internal */
  extra = false;
  /** Metres to the nearest camera, -1 for the player's car: who is drawn in full. @internal */
  away = 0;
  /** Engine off. Whoever takes the wheel starts it, unless the game stops it again after that: an engine that will not start. */
  get parked(): boolean { return this.cold; }
  set parked(x: boolean) { this.cold = !!x; this.told = true; this.drowned = false; }
  private cold = false; private told = false;
  /** Somebody new sits at the wheel. @internal */
  start(): void { if (!this.told || this.drowned) this.cold = this.drowned = false; }
  /** He gets out: off the pedals, and the brake on as he goes, until it stands or somebody presses the throttle. @internal */
  leave(): void { this.controls = { steer: 0, throttle: 0, brake: 0 }; this.empty = true; }
  private empty = false;
  /** Which model it is drawn with, and what became of it. */
  readonly kind: string; wear: Wear | null = null;
  get look(): string { return this.wear ? `${this.kind}|${this.wear}` : this.kind; }
  /** Waiting on a starting grid: the driver holds the brake and plays with the throttle. */
  waiting = false;
  private g: Game;
  private driving: Driver | null = null;
  private lamps: 'off' | 'low' | 'high' | null = null;
  private wheel = 0;
  private foot = 0;
  private wait = 0;
  private back = 0;
  private idle = 0;
  private asked: number | undefined;
  private mounts = new Map<string, Object3D>();
  private readonly walls = new Walls();
  private spared = 0;
  /** The parking brake of a car without a driver. */
  private held = false;
  private rubbed = false;

  constructor(g: Game, id: string, data: VehicleData, spec: DriveSpec, o: { color: string; plate: string; rng: Random; kind?: string }) {
    this.g = g; this.id = id; this.kind = o.kind ?? id; this.data = data; this.spec = spec; this.color = o.color; this.plate = o.plate; this.rng = o.rng; this.object.userData.vehicle = true;
    this.body = new Chassis(spec, data); this.body.care = 0.8;
    const L = data.outline, high = Math.max(...L.top); this.balls = ballsOf(data, Math.max(0.16, Math.min(0.42, data.body.lo[1])));
    this.plan = { half: Math.max(...L.half.slice(2, 8)), from: L.from, to: L.to, high }; this.half = [Math.max(...L.half) + 0.05, high / 2, Math.max(-L.from, L.to) + 0.05];
    this.object.name = id; this.object.rotation.order = 'YXZ';
    // Not drawn: tells anybody who measures the object how big the vehicle is, whatever is shown of it right now.
    const size = new Object3D() as Object3D & { geometry?: BoxGeometry }; size.name = 'size'; size.geometry = new BoxGeometry(this.plan.half * 2, high, L.to - L.from).translate(0, high / 2, (L.from + L.to) / 2); this.object.add(size);
  }

  // ---------------------------------------------------------------------------------- what others read
  get heading(): number { return ((Math.atan2(-this.body.bx, this.body.bz) / RAD) + 360) % 360; }
  set heading(h: number) { if (!Number.isFinite(h)) fail('vehicle.heading', `the heading is ${h}`, 'give degrees clockwise from north.'); this.place(this.position, h, this.speed); }
  get speed(): number { return this.body.speed; }
  get kmh(): number { return Math.abs(this.speed) * 3.6; }
  get rpm(): number { return this.running ? this.body.rpm : 0; }
  get gear(): number { return this.body.gear; }
  get running(): boolean { return !this.wrecked && !this.parked; }
  /** Its lamps work: while it runs, and in a parked one where the game has set `lights`, as if somebody had left them on. */
  get powered(): boolean { return !this.wrecked && (!this.parked || this.lamps !== null); }
  /** Sideways and forward g on whoever sits in it. */
  get lateral(): number { return this.body.ay / G; }
  get surge(): number { return this.body.ax / G; }
  /** Angle of the front wheels in degrees, right positive. */
  get steerAngle(): number { return this.wheel / RAD; }
  get braking(): boolean { return this.running && (this.given ? this.stops : this.reversing ? this.controls.throttle > 0.05 : this.controls.brake > 0.03); }
  /** How hard the tyres slide, 0 rolling .. 1 fully gone, and on what. */
  get slide(): number { let s = 0; for (const w of this.body.wheels) if (w.load > 0) s = Math.max(s, Math.min(1, (w.slide - 0.9) * 0.9) * Math.min(1, w.vs / 2.5)); return Math.max(0, s); }
  get onGround(): boolean { return this.body.grounded > 0; }
  /** What the front wheels stand on. */
  get surface(): Surface { return this.body.wheels[0].surface; }
  get airborne(): boolean { return this.body.grounded === 0; }
  get upsideDown(): boolean { return this.body.uy < 0.2; }

  get driver(): Driver | null { return this.driving; }
  set driver(d: Driver | Person | null) {
    if (d && typeof (d as Person).ride === 'function' && typeof (d as Person).act === 'function') { if ((d as any).riding !== this.object) (d as any).ride(this, 'driver', { climbs: false }); /* at once: the car may be off the next moment. Whoever shall get in by the door is told so before: `yield joe.ride(car)` */ d = { step: () => {} }; } // one of our people: he sits at the wheel, and drives as `controls` say
    d = d as Driver | null;
    if (d !== null && typeof d?.step !== 'function') fail('vehicle.driver', 'that is not a driver', 'use g.vehicles.follow(route), g.vehicles.chase(target), your own { step(car, dt) {} }, or null.');
    this.driving = d; this.told = false; this.stronger = 1; if (!this.detour) this.orders = null; /* what a race asked of the one before */ if (!d) this.controls = { steer: 0, throttle: 0, brake: 0 }; else { this.cold = false; this.body.asleep = 0; }
  }
  get lights(): 'off' | 'low' | 'high' { return this.lamps ?? (this.running && (this.driving || this.player || this.rail) && this.dark ? 'low' : 'off'); }
  set lights(l: 'off' | 'low' | 'high') { if (!['off', 'low', 'high'].includes(l)) choose('vehicle.lights', 'setting', l, { off: 1, low: 1, high: 1 }); this.lamps = l; }
  private get dark(): boolean { const s = this.g.sky; return s.night || s.weather === 'fog' || s.weather === 'storm' || s.weather === 'rain'; }
  private wail = false;
  get siren(): boolean { return this.wail; }
  set siren(on: boolean) { if (on && !this.data.beacons) fail('vehicle.siren', `"${this.id}" has no siren`, 'only emergency vehicles do: police_us, police_jp, ambulance_us, fire_engine.'); this.wail = on; this.beacon = on; }
  horn(seconds = 0.45): void { this.honk = Math.max(this.honk, seconds); }

  /** A place that a camera or a game has asked for before. @internal */
  placed(name: string): Object3D | undefined { return this.mounts.get(name); }
  /** Named places on it. They can be looked round from: turn the object that comes back. */
  mount(name: string): Object3D {
    let o = this.mounts.get(name);
    if (o) return o;
    const p = this.data.points, eye = p.eye_driver ?? [0, 1.1, 0.2], s = eye[0] < 0 ? 1 : -1, L = this.data.outline, high = this.plan.high, w = this.data.wheels, V = (x: number, y: number, z: number, yaw = 0, pitch = 0): [number, number, number, number, number] => [x, y, z, yaw, pitch], glass = p.cam_dash ?? [0, eye[1] - 0.1, eye[2] - 0.75];
    const table: Record<string, () => [number, number, number, number, number]> = {
      driver: () => (this.spec.bike ? V(0, eye[1] + 0.05, eye[2] + 0.04, 0, -14) : p.cam_driver ? V(...p.cam_driver as [number, number, number], 0, -12) /* where one sits high over the wheel it is seen from further back */ : V(eye[0] + s * 0.19, eye[1] + 0.035, eye[2] + 0.16, 0, -4.5)), eyes: () => V(eye[0], eye[1], eye[2], 0, -3), passenger: () => V((p.eye_passenger ?? eye)[0], eye[1], eye[2] + 0.1, 0, -4),
      dash: () => V(glass[0], glass[1] + 0.05, glass[2], 0, -2), rear: () => V(s * -0.02, eye[1] + 0.05, (p.cam_cabin ?? [0, 0, eye[2] + 0.5])[2] + 0.12, 0, -4), behind: () => this.data.views?.behind ?? V(0, high + 0.15, L.to - 0.1, 180, -7), face: () => V(eye[0] + s * 0.28, eye[1] - (this.spec.bike ? -0.02 : 0.08), eye[2] - 0.62, 180 + s * 24, 4),
      // Over the shoulder next to the middle of the car, beside the head: both hands, the instruments and the road.
      shoulder: () => { if (this.data.views) return this.data.views.shoulder; const q = p.cam_shoulder ?? [eye[0] + s * 0.34, eye[1] + 0.09, eye[2] + 0.42], t = this.data.steering?.at ?? [0, eye[1] - 0.3, eye[2] - 0.45], x = t[0] + s * 0.08 - q[0], z = q[2] - t[2]; return V(q[0], q[1], q[2], Math.atan2(x, z) / RAD, -Math.atan2(q[1] - t[1] - 0.17, Math.hypot(x, z)) / RAD); },
      roof: () => V(0, high + 0.22, (L.from + L.to) * 0.5, 0, -4), bonnet: () => V(0, (p.cam_bonnet ?? [0, 1.05, 0])[1] + 0.05, (p.cam_bonnet ?? [0, 0, L.from * 0.5])[2], 0, -2), bumper: () => V(0.25, 0.42, L.from - 0.06, 0, 1), tail: () => V(0, 0.75, L.to + 0.08, 180, 0), chase: () => V(0, high + 0.75, L.to + 4.2, 0, -8),
    };
    for (const k of ['fl', 'fr', 'rl', 'rr']) if (w[k]) table['wheel_' + k] = () => { const q = w[k], side = q[0] < 0 ? -1 : 1; return V(q[0] + side * 0.42, q[1] + 0.34, q[2] + 1.05, side * -8, -13); };
    const [x, y, z, yaw, pitch] = choose('vehicle.mount', 'place', name, table)();
    o = new Object3D(); o.name = name; o.position.set(x, y, z); o.rotation.order = 'YXZ'; o.rotation.set(pitch * RAD, -yaw * RAD, 0); o.userData.home = o.quaternion.clone();
    this.object.add(o); this.mounts.set(name, o);
    return o;
  }

  place(at: Place, facing: Facing, speed = 0): void {
    const w = this.g.world, p = w.point(at), h = w.heading(facing, p), W = w as unknown as World;
    if (![p.x, p.y, p.z, h, speed].every(Number.isFinite)) fail('vehicle.place', `the place is ${p.x}, ${p.y}, ${p.z}, heading ${h}, speed ${speed}`, 'a calculation before this call produced a broken number.');
    // Stand on whatever is under the four corners.
    const sn = Math.sin(h * RAD), cs = Math.cos(h * RAD), b = this.body, y = (x: number, z: number) => (floorBelow(W, p.x + x * cs - z * sn, p.y + 1.2, p.z + x * sn + z * cs, 4) ? spot.y : p.y), [fl, fr, rl, rr] = b.wheels, a0 = y(fl.x, fl.z), a1 = y(fr.x, fr.z), a2 = y(rl.x, rl.z), a3 = y(rr.x, rr.z);
    const long = (a2 + a3 - a0 - a1) / 2 / (rl.z - fl.z), across = (a1 + a3 - a0 - a2) / 2 / (fr.x - fl.x), nx = -(across * cs - long * sn), nz = -(across * sn + long * cs), l = 1 / Math.hypot(nx, 1, nz), mid = (a0 + a1 + a2 + a3) / 4 - ((fl.z + rl.z) / 2) * long;
    b.put(p.x, mid, p.z, nx * l, l, nz * l, h * RAD, speed); this.wheel = 0; this.reversing = false; this.idle = 0; this.pose(); if (this.asked !== undefined && this.controls.gear === this.asked) this.controls.gear = this.asked = b.gear; // the gear he had asked for is another one now: the next lever counts from this
    this.jumped = true; this.moved++; this.soaked = 0; this.putAt = this.g.time;
  }
  /** When it was last put somewhere. */ private putAt = -9;
  /** Nobody is on it: it stands on its stand as it did before anybody looked. @internal */
  props(): void { if (this.spec.bike && this.rests < UPRIGHT) { this.lean = this.rests; this.stand = 1; this.pose(); } }
  /** Off its rail and onto its own tyres: it stands on the road as the road really lies there, or the springs would throw it. */
  loose(): void { if (!this.rail || this.given) return; this.rail = null; const p = this.position, { soaked } = this; this.place({ x: p.x, y: p.y, z: p.z } as Vector3, this.heading, this.speed); this.soaked = soaked; this.jumped = false; this.moved--; }
  // ---------------------------------------------------------------------------------- on another copy of the run (core/link.ts)
  /** Middle of its mass, speed, attitude, turning (rad/s); angle of the front wheels, throttle, brake, revs, gear; switches (see `take`); how often it was put somewhere. */
  static readonly SHAPE: Shape = SHAPES.vehicle;
  private readonly said = [0, 0, 0, 1];
  take(): number[] {
    const b = this.body, c = this.controls, by = (this.g.world as unknown as World).carry?.pace(this) /* other copies have to know where it goes, and not only how it drives about on the deck of a ferry */, q = this.said, s = q[0]! * b.qx + q[1]! * b.qy + q[2]! * b.qz + q[3]! * b.qw < 0 ? -1 : 1, lights = this.lights, i = this.indicator; q[0] = b.qx * s; q[1] = b.qy * s; q[2] = b.qz * s; q[3] = b.qw * s; // never the other sign for the same attitude: one can count between two of them
    return [b.px, b.py, b.pz, b.vx + (by?.x ?? 0), b.vy + (by?.y ?? 0), b.vz + (by?.z ?? 0), ...q, b.wx, b.wy, b.wz, this.wheel / RAD, this.foot, b.brake, b.rpm, b.gear, (c.handbrake ? 1 : 0) | (this.honk > 0 ? 2 : 0) | (lights === 'low' ? 4 : lights === 'high' ? 8 : 0) | (i === 'left' || i === 'both' ? 16 : 0) | (i === 'right' || i === 'both' ? 32 : 0) | (this.wail ? 64 : 0) | (this.beacon ? 128 : 0) | (this.flashing ? 256 : 0) | (this.reversing ? 512 : 0) | (this.cold ? 1024 : 0) | (this.braking ? 2048 : 0) | this.slips, this.moved];
  }
  /**
   * What its tyres and its sides do that one cannot see from how it moves, for other copies: the front wheels slide because it brakes 4096, the back ones 8192, wheels spin 16384; it scrapes along something
   * on the left 32768, on the right 65536; wheels stand still 131072. Each for a tenth of a second longer than it is so: it comes and goes from step to step, and what is said of a car is taken only now and then.
   */
  private get slips(): number { let f = 0; for (let i = 0; i < 6; i++) if (this.g.time < this.slipped[i]!) f |= 4096 << i; return f; }
  private readonly slipped = [-1, -1, -1, -1, -1, -1];
  private slip(): void {
    const b = this.body, v = Math.abs(b.speed), k = this.knock, R = this.slipped, until = this.g.time + 0.1; if (k.scrape > 1.5) R[(k.x - b.px) * b.rx + (k.z - b.pz) * b.rz < 0 ? 3 : 4] = until;
    for (const w of b.wheels) if (w.load > 0 && w.slide > 1.05 && w.vs > 2) { const r = Math.abs(w.spin * w.radius); if (r > v + 1) R[2] = until; else if (r < v * 0.9) { R[w.front ? 0 : 1] = until; if (r < v * 0.25) R[5] = until; } }
  }
  /** How fast the deck goes on which it stands at another copy, over a third of a second. */ private readonly under_ = new Vector3();
  /** Of a car that another copy moves: its brake lights are on. */
  private stops = false;
  /** Held where another copy says it is, and nothing here throws it off: no springs, no drivers, no blows. */
  give(n: readonly number[], dt: number): void {
    const b = this.body, f = n[18]!, l = Math.hypot(n[6]!, n[7]!, n[8]!, n[9]!) || 1; this.rail = GIVEN; b.asleep = 0; if (n[19] !== this.put) { this.put = n[19]!; this.jumped = true; this.moved++; }
    b.px = n[0]!; b.py = n[1]!; b.pz = n[2]!; b.vx = n[3]!; b.vy = n[4]!; b.vz = n[5]!; b.qx = n[6]! / l; b.qy = n[7]! / l; b.qz = n[8]! / l; b.qw = n[9]! / l; b.wx = n[10]!; b.wy = n[11]!; b.wz = n[12]!; b.axes(); { const on = (this.g.world as unknown as World).carry; if (on) { const e = this.under_, by = on.goes(this.sole(null)?.owner, this.position); e.multiplyScalar(Math.exp(-dt * 3)); if (by) e.addScaledVector(by, 1 - Math.exp(-dt * 3)); b.vx -= e.x; b.vy -= e.y; b.vz -= e.z; } } // its wheels turn only as fast as it goes over that deck, which itself goes by fits and starts here, as word of it comes
    this.wheel = n[13]! * RAD; this.foot = b.pull = n[14]!; b.brake = n[15]!; b.engine = (n[16]! * Math.PI) / 30; b.gear = n[17]!; b.hand = f & 1; this.controls = { steer: 0, throttle: n[14]!, brake: n[15]!, handbrake: !!(f & 1) };
    if (f & 2) this.honk = Math.max(this.honk, 0.1); else if (this.honk > 0) this.honk -= dt; this.lamps = f & 8 ? 'high' : f & 4 ? 'low' : 'off'; this.indicator = (f & 48) === 48 ? 'both' : f & 16 ? 'left' : f & 32 ? 'right' : 'off'; this.wail = !!(f & 64); this.beacon = !!(f & 128); this.flashing = !!(f & 256); this.reversing = !!(f & 512); this.cold = !!(f & 1024); this.stops = !!(f & 2048);
    const v = b.speed, W = this.g.world as unknown as World, side = Math.abs(b.slip), near = this.away < 60, k = this.knock;
    for (const w of b.wheels) { // slides as it goes sideways, or as its driver's copy says
      const slips = !!(f & (w.front ? 4096 : 8192)), races = !slips && w.share > 0 && !!(f & 16384), pace = slips ? (f & 131072 ? 0 : 0.6) * v : races ? v + 5 : v; w.spin = pace / w.radius; w.turn += w.spin * dt; w.steer = w.front && !this.spec.tracks ? this.wheel : 0; if (near) feel(W, b, w, dt, false); w.load = near && !w.hit ? 0 : w.f0; w.up = 0;
      if (near && w.hit) { w.cx = w.gx; w.cy = w.gy; w.cz = w.gz; } else { const low = b.cg, back = w.z - b.cz; w.cx = b.px + b.rx * w.x - b.ux * low + b.bx * back; w.cy = b.py + b.ry * w.x - b.uy * low + b.by * back; w.cz = b.pz + b.rz * w.x - b.uz * low + b.bz * back; } // where smoke rises and marks are left
      w.vs = Math.hypot(pace - v, side); w.slide = Math.max(side / (2 + Math.abs(v) * 0.07), slips || races ? 1.6 : 0);
    }
    k.scrape = f & 98304 ? Math.abs(v) * 0.8 : Math.max(0, k.scrape - dt * 60); if (f & 98304) { at.set(this.plan.half * (f & 32768 ? -1 : 1), 0.5, this.plan.from * 0.5).applyQuaternion(turn.set(b.qx, b.qy, b.qz, b.qw)); k.x = b.px + at.x; k.y = b.py + at.y; k.z = b.pz + at.z; k.surface = 'metal'; }
    this.pose();
  }
  get given(): boolean { return this.rail === GIVEN; }
  /** What the rules say of a car that somebody else drives: no faster than this, held, engine off, grip, how easily it breaks, how strong it is; its lamps and signals; petrol, tread, a burst tyre, and how far both last; what pushes it. */
  terms(): (number | string | null)[] { const top = (x: number): number | null => (Number.isFinite(x) ? x : null); return [top(this.limit), this.stay ? 1 : 0, this.cold ? 1 : 0, this.slick, this.fragile, this.stronger, this.lamps, this.indicator, this.wail ? 1 : 0, this.beacon ? 1 : 0, hundredths(this.fuel), hundredths(this.tyres), this.flat, this.life.tyres, this.life.fuel, ...this.wind]; }
  /** On the copy that drives it: only what is new, by its place in that list. */
  obey(t: Readonly<Record<string, any>>): void {
    if ('0' in t) this.limit = t[0] ?? Infinity; if ('1' in t) this.stay = !!t[1]; if ('2' in t) this.parked = !!t[2]; if ('3' in t) this.grip = t[3]; if ('4' in t) this.fragile = t[4]; if ('5' in t) this.stronger = t[5]; if ('6' in t) this.lamps = t[6]; if ('7' in t) this.indicator = t[7]; if ('8' in t) this.wail = !!t[8]; if ('9' in t) this.beacon = !!t[9];
    if ('10' in t) this.fuel = t[10]; if ('11' in t) this.tyres = t[11]; if ('12' in t) { this.flat = t[12]; if (this.flat >= 0) this.burst = true; } if ('13' in t) this.life.tyres = t[13]; if ('14' in t) this.life.fuel = t[14]; for (let i = 0; i < 3; i++) if (`${15 + i}` in t) this.wind[i] = t[15 + i];
  }
  /** Its driver sits at another copy, and there it has run into something: for the rules, which look at `contact`. It holds for one step. @internal */
  bumped(speed: number, surface: Surface, car: unknown): void { if (!this.given || speed < this.contact.speed) return; this.contact.speed = speed; this.contact.surface = surface; this.contact.car = car instanceof Car ? car : null; }
  /**
   * This copy drives it again. @internal It goes on as it was shown until now, leaning and bouncing as it did there, unless the road lies otherwise here: whoever sits in it would see it leap to where it
   * stands at rest.
   */
  mine(): void {
    if (!this.given) return; const b = this.body, { px, py, pz, vx, vy, vz, qx, qy, qz, qw, wx, wy, wz, gear, engine } = b, { wheel } = this; this.rail = NOBODY; this.loose(); this.wind.fill(0); this.drowned = this.cold && this.soaked > 0.08;
    if (this.wet /* it floats, and no floor is meant for it */ || Math.abs(b.py - py) < 0.08 && Math.abs(b.qx * qx + b.qy * qy + b.qz * qz + b.qw * qw) > 0.9994) { Object.assign(b, { px, py, pz, vx, vy, vz, qx, qy, qz, qw, wx, wy, wz, gear, engine }); b.axes(); this.wheel = wheel; this.pose(); } // 4 degrees
  }
  private put = -1;
  private readonly blows = new Tally<Dent>();
  facts() { return { doors: this.opens?.facts() ?? null, dents: this.blows.facts(), broken: [...this.broken], glass: hundredths(this.glass), damage: hundredths(this.damage), wrecked: this.wrecked ? 1 : 0, flat: this.flat, fuel: hundredths(this.fuel), tyres: hundredths(this.tyres) }; }
  /** What the page of whoever drives it says of that, as far as it can be so. @internal */
  credible(f: any): ReturnType<Car['facts']> {
    const was = this.facts(), blows = f?.dents, list = Array.isArray(blows) && Array.isArray(blows[1]) ? blows[1].slice(-4).filter((d: unknown) => !!d && typeof d === 'object') : null, x = (d: any, k: string, most: number): number => within(d[k], -most, most, 0);
    return { doors: credibleDoors(f?.doors, Array.isArray(f?.doors) && this.doors.length ? this.opens!.facts() : was.doors), dents: list ? [whole(blows[0], 0, 1e6), list.map((d: any) => ({ x: x(d, 'x', 12), y: x(d, 'y', 6), z: x(d, 'z', 12), nx: x(d, 'nx', 1), ny: x(d, 'ny', 1), nz: x(d, 'nz', 1), speed: Math.abs(x(d, 'speed', 60)) }))] : was.dents, broken: Array.isArray(f?.broken) ? f.broken.filter((k: unknown) => typeof k === 'string' && Object.hasOwn(this.data.points, k)) : was.broken,
      glass: within(f?.glass, 0, 1, was.glass), damage: within(f?.damage, 0, 1, was.damage), wrecked: f?.wrecked ? 1 : 0, flat: whole(f?.flat ?? -1, -1, 8), fuel: within(f?.fuel, 0, 1, was.fuel), tyres: within(f?.tyres, 0, 1, was.tyres) };
  }
  learn(f: ReturnType<Car['facts']>): void {
    if (f.doors && this.doors.length) this.opens!.learn(f.doors);
    for (const d of this.blows.learn(f.dents)) { this.fresh.push(d); this.dents.push(d); if (this.dents.length > 24) this.dents.shift(); this.crashes(d); } for (const k of f.broken) this.broken.add(k); this.glass = f.glass; this.damage = f.damage; this.fuel = f.fuel; if (f.tyres !== hundredths(this.tyres)) this.tyres = f.tyres; if (f.flat >= 0 && this.flat < 0) this.burst = true; this.flat = f.flat;
    if (f.wrecked && !this.wrecked) { this.wrecked = true; this.driving = null; }
  }

  /** True for one picture after it was put somewhere else: nothing smears across the frame. */
  jumped = true;
  /** How often it was put somewhere: traffic makes room there. @internal */
  moved = 0;
  remove(): void { if (!this.gone) empties(this.g, this); this.gone = true; this.object.removeFromParent(); (this.g.vehicles as any)?.blocks?.drop(this); }

  // ---------------------------------------------------------------------------------- hands and feet
  /** Steering input that gives this angle of the front wheels (rad): the way back through the shaping below, for drivers. */
  steerFor(angle: number): number {
    const m = this.map(), y = clamp((angle - m.free * m.k) / Math.max(1e-4, (1 - m.k) * m.reach + m.k * m.bite), -1, 1); let s = clamp(y / m.lin, -1, 1);
    for (let i = 0; i < 4; i++) s -= (m.lin * s + (1 - m.lin) * s * s * s - y) / (m.lin + 3 * (1 - m.lin) * s * s);
    return clamp(s, -1, 1);
  }
  private readonly m = { free: 0, reach: 0, bite: 0, lin: 1, k: 0 };
  /** How the stick is translated right now. */
  private map() {
    const b = this.body, d = this.spec, m = this.m, v = b.speed, av = Math.abs(v), lock = d.lock * RAD, a = b.cz - b.wheels[0].z, peak = d.peakSlip * RAD * b.wheels[0].foot.slip;
    // Left alone, the front wheels trail the way the car is really going: that is what catches a slide.
    m.free = v > 1 ? clamp(Math.atan2(b.slip + b.yaw * a, v), -lock, lock) : 0;
    m.reach = Math.min(lock, Math.atan((b.base * d.grip * b.wheels[0].foot.mu * G) / Math.max(4, v * v)) + peak * 1.2);
    m.bite = peak * 1.12; m.lin = lerp(1, 0.42, clamp((av - 8) / 45, 0, 1)); m.k = v > 0 ? HELP[this.help].hands * clamp((av - 5) / 9, 0, 1) : 0;
    if (d.tracks) { m.reach = lock; m.k = 0; m.lin = 1; }
    return m;
  }

  /** In deep water it floats for a moment, nose down, and then goes under slowly; the engine has died long before. Whoever drives off a quay has time to get out. How full it is, whether it has splashed, and whether the water has put its engine out: on dry land it runs again. */
  private soaked = 0; private wet = false; private drowned = false;
  /** Every copy of the run reckons that for itself, or it would come up again when its driver has got out and another copy goes on with it; only the one that moves it pushes it. @internal */
  soaks(dt: number): void {
    const seas = (((this.g as unknown as { root?: object }).root ?? this.g) as { seas?: ReadonlySet<{ wet(p: Vector3): boolean; height(x: number, z: number): number }> }).seas; if (!seas?.size && !this.drowned) return; /* the last sea may have been taken away with it in there */ const b = this.body, p = this.position, v = this.velocity; let y = -Infinity; for (const s of seas ?? []) if (s.wet(p)) y = Math.max(y, s.height(p.x, p.z));
    const s = clamp((y - p.y) / (this.half[1]! * 2), 0, 1); if (s <= 0) { this.soaked = Math.max(0, this.soaked - dt * 0.1); this.wet = false; if (this.drowned && this.soaked < 0.08) this.cold = this.drowned = false; return; }
    if (!this.wet) { this.wet = true; const hard = -v.y; if (hard > 1.5) { const fx = this.g.fx as any, at = new Vector3(p.x, y, p.z); fx.sound?.('body_splash', at, { gain: clamp(hard * 0.25, 0.5, 2), rate: 0.55 }); fx.burst?.('splash', at, { size: clamp(hard * 0.5, 1.5, 4), count: 40 }); } }
    if (s > 0.3) this.soaked = Math.min(1, this.soaked + dt / 22); if (this.given) return; if (this.soaked > 0.08 && !this.cold) this.cold = this.drowned = true; const k = b.mass * s, drag = (x: number, a: number, q: number): number => -x * k * (a + q * Math.abs(x)); this.push(drag(v.x, 0.5, 0.25), b.mass * G * s * (1.45 - 0.62 * this.soaked) + drag(v.y, 1.3, 0.9), drag(v.z, 0.5, 0.25));
    const h = this.heading * RAD, calm = Math.exp(-dt * 1.8 * s), down = Math.asin(clamp(-b.by, -1, 1)) + 0.4 * Math.min(1, this.soaked * 4), t = -down * dt * 2.2 * s; b.wx = b.wx * calm + Math.cos(h) * t; b.wy *= calm; b.wz = b.wz * calm + Math.sin(h) * t; // the engine is the heaviest of it
  }
  // ---- on a floor that moves, the deck of a ferry, a car lift (world/carry.ts). What its body reckons with there is its way over that floor: its tyres, brakes and clocks know no other.
  /** Nothing else says where it is. @internal */ get afoot(): boolean { return !this.gone && !this.rail; }
  /** At least one wheel carries it, or it stands and sleeps. @internal */ get grounded(): boolean { return this.body.asleep > 0 || this.body.grounded > 0; }
  /** What most of its wheels stand on; of two axles on two floors the one it has come from. @internal */
  sole(now: Object3D | null): Sole | null {
    let best: Sole | null = null, most = 0; const W = this.body.wheels, of = (q: Wheel): Object3D | null => { const s = q.on as (Sole & { moves: boolean }) | null; return s?.moves ? s.owner ?? null : null; };
    for (const q of W) { if (!q.hit) continue; const o = of(q); let n = 0; for (const p of W) if (p.hit && of(p) === o) n++; if (n > most || (n === most && o === now)) { most = n; best = q.on as Sole; } } return best;
  }
  /** @internal */
  carried(m: Matrix4): void {
    const b = this.body; m.decompose(at, turn, dir); at.set(b.px, b.py, b.pz).applyMatrix4(m); b.px = at.x; b.py = at.y; b.pz = at.z; at.set(b.vx, b.vy, b.vz).applyQuaternion(turn); b.vx = at.x; b.vy = at.y; b.vz = at.z; at.set(b.wx, b.wy, b.wz).applyQuaternion(turn); b.wx = at.x; b.wy = at.y; b.wz = at.z;
    for (const q of b.wheels) if (q.hit) { at.set(q.gx, q.gy, q.gz).applyMatrix4(m); q.gx = at.x; q.gy = at.y; q.gz = at.z; at.set(q.nx, q.ny, q.nz).applyQuaternion(turn); q.nx = at.x; q.ny = at.y; q.nz = at.z; }
    turn.multiply(faced.set(b.qx, b.qy, b.qz, b.qw)).normalize(); b.qx = turn.x; b.qy = turn.y; b.qz = turn.z; b.qw = turn.w; b.axes(); this.pose();
  }
  /** It has driven onto such a floor, or off it. @internal */
  changes(by: Vector3): void { if (this.g.time - this.putAt < 0.1) return; /* whoever is put there, parked on a ferry under way or by the reset button, has the speed he was given over that deck, and has not driven onto it */ const b = this.body; b.vx += by.x; b.vy += by.y; b.vz += by.z; b.asleep = 0; this.idle = 0; }

  /** Before the physics of a step: hands and feet, gearbox, the road under the wheels, walls nearby. */
  prepare(dt: number, near: boolean): void {
    this.soaks(dt);
    const [fx, fy, fz] = this.wind; if (fx || fy || fz) this.push(fx!, fy!, fz!);
    if (this.life.tyres || this.life.fuel || this.flat >= 0 || this.draft > 0 || this.rubbed) { this.rubbed = this.draft > 0 || this.flat >= 0 || this.life.tyres > 0 || this.tyres < 1 || this.slick !== 1; this.rub(dt); }
    const b = this.body, d = this.spec, c = this.controls, v = b.speed, help = HELP[this.help], W = this.g.world as unknown as World;
    let gas = clamp(+c.throttle || 0, 0, 1), stop = clamp(+c.brake || 0, 0, 1); const steer = clamp(+c.steer || 0, -1, 1), manual = c.gear !== undefined;
    // Without a clutch pedal the brake also asks for reverse once the car stands: for whoever plays, who has no other pedal for it. A game that holds the brake of a car of its own wants it to stand (it used to drive off backwards, empty); backwards is `gear: -1` there.
    if (!manual) {
      if (this.reversing && !this.player && stop > 0 && (this.geared || !this.driving)) this.reversing = false; /* whoever had it in reverse has got out, or whoever drives it has let go of the gear lever: the brake is a brake again. Only let go of, it rolls out with that gear in */ if (!this.reversing) this.geared = false;
      if (this.reversing) { if (gas > 0.1 && v > -0.6) this.reversing = false; else { const g0 = gas; gas = stop * 0.75; stop = g0; } } else if (stop > 0.15 && gas < 0.05 && Math.abs(v) < 0.5 && this.player && !this.driving && !this.waiting) { if ((this.back += dt) > 0.28) this.reversing = true; } else this.back = 0; if (this.waiting) this.reversing = false; // on the grid the brake holds him, and asks for nothing
      if (this.reversing && stop < 0.05 && gas < 0.02 && Math.abs(v) < 0.2) stop = 0.3;
    } else this.geared = this.reversing = b.gear < 0;
    if (!this.running) { gas = 0; stop = this.parked ? 1 : 0.25; }
    if (this.tank <= 0) gas = 0; else if (this.tank < 0.012 && Math.sin(this.tank * 9000 + this.position.x) > 0.2) gas = 0; // coughs, then rolls out
    const most = Math.min(this.limit, this.leash); if (v > most) { gas = 0; stop = Math.max(stop, clamp((v - most) * 0.12, 0.05, 0.6)); } else if (v > most - 1) gas = Math.min(gas, 0.35);
    if (this.stay) { gas = 0; stop = 1; this.reversing = false; this.back = 0; }
    // Nobody at the wheel: once it stands, the parking brake is on, until somebody drives off. A hard hit pushes it along with locked wheels.
    if (gas > 0.02 || this.driving || this.player) this.held = false; else if (Math.abs(v) < 1.5) this.held = true;
    if (this.empty) { if (gas > 0.02 || this.driving || this.player) this.empty = false; else stop = Math.max(stop, 0.3); }
    if (this.held) stop = Math.abs(v) < 0.8 ? 1 : Math.max(stop, 0.35); else if (gas < 0.02 && !manual && Math.abs(v) < 0.4) stop = Math.max(stop, 0.4); // and nobody creeps or rolls back while the player reads the sign
    if (this.freewheel) { gas = 0; stop = 0; this.held = false; }
    // ---- steering
    const m = this.map(), shaped = m.lin * steer + (1 - m.lin) * steer * steer * steer, want = clamp(lerp(shaped * m.reach, m.free + shaped * m.bite, m.k), -d.lock * RAD, d.lock * RAD), rate = lerp(2.6, 1.5, clamp(Math.abs(v) / 45, 0, 1)) * dt;
    this.wheel += clamp(want - this.wheel, -rate, rate);
    const w = this.wheel + this.bent, t = Math.tan(w), tr = b.track / 2; b.wheels[0].steer = d.tracks ? 0 : Math.atan((b.base * t) / (b.base - tr * -t)); b.wheels[1].steer = d.tracks ? 0 : Math.atan((b.base * t) / (b.base + tr * -t));
    // ---- feet
    this.foot += (gas - this.foot) * Math.min(1, dt * (gas > this.foot ? 14 : 20)); b.pull = b.shifting > 0 && !d.auto ? 0 : this.foot; b.brake = stop; b.hand = c.handbrake || this.held || this.stay ? 1 : 0; b.power = (this.spared ? 1 : 1 - 0.55 * Math.max(0, this.damage - 0.35) / 0.65) * this.stronger; b.tall = this.stronger > 1 ? 1 / Math.cbrt(this.stronger) : 1; b.dead = !this.running || this.tank <= 0;
    b.care = this.driving ? 0.9 : help.care; b.care = Math.max(b.care, v < 3 && !this.player ? 0.8 : 0);
    if (help.calm > 0 && Math.abs(v) > 6 && b.grounded > 2 && !this.driving) { // easy hands: turning that nobody asked for dies down
      const asked = (v * Math.tan(this.wheel - m.free * 0.5)) / b.base, cap = (d.grip * G) / Math.max(6, v), extra = b.yaw - clamp(asked, -cap, cap); if (Math.abs(extra) > 0.12 && !c.handbrake) { const k = extra * help.calm * dt * 2.2; b.wx += b.ux * k; b.wy += b.uy * k; b.wz += b.uz * k; }
    }
    if (d.tracks) { const turn = steer * clamp(1.1 - Math.abs(v) * 0.03, 0.35, 1.1) * (v < -0.5 ? -1 : 1), k = (b.yaw - turn) * Math.min(1, dt * 5) * (b.grounded > 1 ? 1 : 0); b.wx += b.ux * k; b.wy += b.uy * k; b.wz += b.uz * k; }
    this.gears(dt, gas, stop, manual);
    // ---- sleep: a car that nobody drives and nothing pushes costs nothing
    const calm = this.held ? 0.25 : 0.06, still = gas < 0.01 && Math.abs(v) < calm && Math.abs(b.slip) < calm && Math.abs(b.yaw) < calm * 0.4 && b.grounded > 2 && (stop > 0.05 || b.hand > 0); if (still && this.held) { const k = Math.exp(-dt * 9); b.vx *= k; b.vz *= k; b.wy *= k; }
    this.idle = still ? this.idle + dt : 0; if (this.idle > 0.4) { b.asleep = 1; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; if (d.electric) b.engine = 0; } else b.asleep = 0;
    this.contact.speed = 0; this.contact.car = null; if (b.asleep) { const k = Math.round(this.idle * 60); if (k % 15 || !this.hollow(W, b.wheels[(k / 15) % 4]!)) return; this.idle = 0; b.asleep = 0; }
    for (const q of b.wheels) feel(W, b, q, dt, near);
    gather(W, b, this.half, dt, this.walls); this.knock.speed = 0; this.knock.scrape = 0;
  }
  /** Is what a wheel of a sleeping car stood on no longer there? One of them is asked four times a second. */
  private hollow(w: World, q: Wheel): boolean { return q.hit && !(floorBelow(w, q.gx, q.gy + 0.4, q.gz, 0.8) && Math.abs(spot.y - q.gy) < 0.05); }
  /** It goes backwards because `controls.gear` has said so, and not because somebody has set `reversing` himself. */ private geared = false;
  /** High beam flashed by the player. */
  flashing = false;
  /** Toe knocked out by a crash, rad. */
  bent = 0;

  private gears(dt: number, gas: number, stop: number, manual: boolean): void {
    const b = this.body, d = this.spec, n = d.gears.length, R = b.wheels[d.layout === 'fwd' ? 0 : 2].radius; this.wait -= dt;
    if (b.shifting > 0) return;
    const rpmIn = (g: number) => (Math.abs(b.speed) / R) * d.gears[g - 1] * d.final * b.tall * RPM, shift = (g: number, t = d.auto ? 0.1 : d.shift) => { if (g === b.gear) return; b.gear = g; b.shifting = t; b.locked = false; this.wait = 0.45; this.shifts++; };
    if (manual) {
      const want = clamp(Math.round(this.controls.gear!), -1, n);
      if (want !== this.asked) { this.asked = want; if ((want < 0 && b.speed > 1.5) || (want > 0 && want < b.gear && rpmIn(want) > d.red * 1.05)) this.controls.gear = this.asked = b.gear; else shift(want, d.shift * 0.75); }
      return;
    }
    this.asked = undefined;
    if (this.reversing) { if (b.gear !== -1) shift(-1, 0.15); return; }
    if (d.auto && !b.dead && gas < 0.02 && Math.abs(b.speed) < 4 && !this.driving && !this.player) { if (b.gear !== 0) { b.gear = 0; b.locked = false; } return; } // nobody in it: out of gear, or an automatic would creep away by itself
    if (b.gear < 1) { shift(1, 0.12); return; }
    if (this.wait > 0 || b.grounded === 0) return;
    const push = Math.max(gas, this.pressed), up = lerp(d.red * 0.46, d.red * 0.985, clamp(push * 1.15 - 0.1, 0, 1) ** 1.4), driven = b.wheels[d.layout === 'fwd' ? 0 : 2], spinning = driven.slide > 1.6 && Math.abs(driven.sx) > 0.12;
    if (b.gear < n && b.rpm > up && !spinning && rpmIn(b.gear) > up * 0.93 && rpmIn(b.gear + 1) > d.idle * 1.25) return shift(b.gear + 1);
    if (b.gear > 1) { const low = rpmIn(b.gear - 1), kick = push > 0.8 ? d.red * 0.8 : push > 0.4 ? d.red * 0.52 : stop > 0.2 ? d.red * 0.66 : d.red * 0.36; if (low < kick && low < up * 0.9) shift(b.gear - 1, d.auto ? 0.1 : d.shift * 0.7); }
  }
  /** Drivers who race keep the revs up. 0..1 */
  pressed = 0;
  /** Dashboard, doors and seats: black vinyl unless the game wants another. */
  inner: Inside = BLACK;
  get cabin(): Inside { return this.inner; }
  set cabin(o: string | { color?: string; shine?: number; mirror?: 'flat' | 'wide' }) {
    const v = typeof o === 'string' ? { color: o } : o, color = v?.color ?? this.inner.color, shine = v?.shine ?? this.inner.shine, mirror = v?.mirror ?? this.inner.mirror; if (!v || typeof v !== 'object' || !/^#[0-9a-f]{6}$/i.test(color)) fail('vehicle.cabin', `${JSON.stringify(o)} is not a colour`, "give one as '#171615', or { color: '#3a2f26', shine: 0.5 }."); if (!(shine >= 0 && shine <= 1)) fail('vehicle.cabin', `shine is ${shine}`, '0 is matt, 1 polished plastic.');
    if (mirror !== 'flat' && mirror !== 'wide') choose('vehicle.cabin', 'mirror', mirror, { flat: 1, wide: 1 });
    this.inner = { color, shine, mirror };
  }
  /** Doors, boot and bonnet that open, made when somebody asks for them. Which of them are not shut, a bit for each. @internal */
  opens: Doors | null = null; ajar = 0;
  /** Everything on it that opens: front doors, back doors, boot, bonnet. Empty if nothing does; then `doorless` says why. */
  get doors(): readonly CarDoor[] { return (this.opens ??= new Doors(this.g, this)).all; }
  /** Everything one gets in by: its doors that have a seat behind them, and where it has none, its open sides. @internal */
  get ways(): readonly (CarDoor | Gap)[] { return (this.opens ??= new Doors(this.g, this)).ways; }
  door(name: DoorName): CarDoor {
    const all = this.doors, d = all.find((x) => x.name === name); if (d) return d; if (!all.length) fail('vehicle.door', `nothing opens on "${this.id}": ${this.doorless}`, 'ask car.doors.length first, or take another car.');
    if ((DOORS as readonly string[]).includes(name)) fail('vehicle.door', `"${this.id}" has no ${name.replace('_', ' ')}${name === 'boot' || name === 'bonnet' ? '' : ' door'}`, `it has: ${all.map((x) => x.name).join(', ')}.`); return choose('vehicle.door', 'door', name, Object.fromEntries(all.map((x) => [x.name, x])));
  }
  get boot(): CarDoor | null { return this.doors.find((d) => d.name === 'boot') ?? null; }
  /** What lies in its boot by now, the last thing first. */ get luggage(): Object3D[] { return loadOf(this); }
  /** Lays something into its boot, as if it had been there all the time; false if there is no room for it (vehicles/boots.ts). By hand: `joe.act('load_boot', { on: car, thing: box })`. */ load(thing: Object3D): boolean { const why = stow(this, thing, (o) => (this.g.world as unknown as World).lifts(o)); if (why) this.g.log(`car.load: ${why}`); return !why; }
  get bonnet(): CarDoor | null { return this.doors.find((d) => d.name === 'bonnet') ?? null; }
  /** Why nothing on it opens; empty if something does. */
  get doorless(): string { return this.data.doors?.leaves.length ? '' : this.data.doors?.none ?? 'its doors are painted on'; }
  /** What its engine gives, 1 = as built, with gears to match: somebody who has to stay with another car may get a little more. @internal */
  stronger = 1;
  /** Counts gear changes, for the ear and the hand on the lever. */
  shifts = 0;

  /** One small slice of time; the caller runs all vehicles through it together. */
  slice(h: number, wet: number): void {
    if (this.body.asleep) return;
    this.body.step(h, wet);
    if (this.walls.n) resolve(this.body, this.balls, this.walls, this.knock);
  }

  /** After the physics of a step. */
  finish(dt: number): void {
    const b = this.body;
    b.feelRoad(dt); if (this.honk > 0) this.honk -= dt; let load = 0; for (const q of b.wheels) load += q.load; this.press += (clamp(load / (b.mass * G), 0.5, 2.6) - this.press) * Math.min(1, dt * 9);
    if (!Number.isFinite(b.px + b.py + b.pz + b.qw)) { b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; this.place(this.position.x === this.position.x ? this.position : new Vector3(), 0); }
    b.ox = b.oy = b.oz = 0; if (this.knock.speed > this.contact.speed) { this.contact.speed = this.knock.speed; this.contact.surface = this.knock.surface; this.contact.car = null; }
    if (this.knock.speed > 0.5) this.crash(this.knock.speed, this.knock.x, this.knock.y, this.knock.z, this.knock.nx, this.knock.ny, this.knock.nz);
    if (this.spec.bike) { const lie = this.wrecked || this.body.uy < 0.4 ? 1.36 * (this.lean < 0 ? -1 : 1) : (b.asleep ? 0 /* what pushed it last is over */ : clamp(Math.atan(b.ay / G) * 1.06, -0.86, 0.86)) + this.rests * (1 - clamp(Math.abs(b.speed) / 1.5, 0, 1)); this.lean += (lie - this.lean) * (1 - Math.exp(-(this.wrecked ? 3 : 5.5) * dt)); const down = !this.wrecked && this.rests < UPRIGHT ? 1 : 0; this.stand += clamp(down - this.stand, -dt * 2.6, dt * 3.4); }
    this.pose(); if ((this.g as unknown as { link?: unknown }).link) this.slip();
  }
  // ---------------------------------------------------------------------------------- racing: rubber, petrol, air
  /** Metres that a set of tyres and a tank last at racing speed; 0 = for ever. A race with those rules sets them. */
  life = { tyres: 0, fuel: 0 };
  /** Wear of each wheel, 0 new .. 1 gone, and a tyre that has burst. */
  readonly worn = [0, 0, 0, 0]; flat = -1;
  private tank = 1;
  /** Tread left: 1 new .. 0 gone. The worst wheel counts, as it does on the road. */
  get tyres(): number { return 1 - Math.max(this.worn[0], this.worn[1], this.worn[2], this.worn[3]); }
  set tyres(x: number) { this.worn.fill(clamp(1 - x, 0, 1)); if (x > 0.5) this.flat = -1; this.rubbed = true; }
  /** Petrol left: 1 full .. 0 empty. */
  get fuel(): number { return this.tank; }
  set fuel(x: number) { this.sipped ||= this.tank < 1; this.tank = clamp(x, 0, 1); }
  private sipped = false;
  /** Has petrol ever mattered in it? Then the gauge shows what there is, also when it is full again. @internal */
  get thirsty(): boolean { return this.sipped || this.tank < 1 || this.life.fuel > 0; }
  /** Tyre grip while it drives, as a factor: 1 as built, 0.5 on oil, 0.2 on ice. */
  get grip(): number { return this.slick; }
  set grip(x: number) { if (!(x >= 0) || !Number.isFinite(x)) fail('vehicle.grip', `the grip is ${x}`, 'give a factor: 1 as built, 0.5 on oil.'); this.slick = x; this.rubbed = true; }
  private slick = 1;
  /** An outside force in newtons for this step: wind, a tow rope, a push. Call it in every update for as long as it lasts. */
  push(x: number, y: number, z: number): void { if (![x, y, z].every(Number.isFinite)) fail('vehicle.push', `the force is ${x}, ${y}, ${z}`, 'give newtons along x, y and z: car.push(0, 0, -4000).'); const b = this.body; b.ox += x; b.oy += y; b.oz += z; b.asleep = 0; this.idle = 0; }
  /** The same for a car whose driver sits at another copy of the run: the rules push it here, and there it is felt, in every step until they say something else. */
  private readonly wind = [0, 0, 0];
  /** Another copy moves it: what has pushed it in this step is for that one (`terms`), and must not wait here until the rules have the car again. @internal */
  felt(): void { const b = this.body, w = this.wind; w[0] = tens(b.ox); w[1] = tens(b.oy); w[2] = tens(b.oz); b.ox = b.oy = b.oz = 0; }
  /** Where the player's reset button puts it, if the game wants to say so. */
  onReset: RoadVehicle['onReset'] = null;
  /** The hardest blow of this step: metres per second, what it was, and the other car if it was one. Speed 0: nothing touched it. */
  readonly contact: { speed: number; surface: Surface; car: Car | null } = { speed: 0, surface: 'metal', car: null };
  /** How well it sits in somebody's slipstream, 0..1. */
  draft = 0;
  /** Pit road and the like: no faster than this, m/s. */
  limit = Infinity;
  /** The same for pit road, so that a race leaves `limit` to the game. @internal */
  leash = Infinity;
  /** The race it is in. @internal */
  race: { release(c: Car): void } | null = null;
  /** Held where it is, whatever the pedals say: on the jack, in a car wash. */
  stay = false;
  /** Out of gear and the brake off, whoever has or has not a foot in it: somebody pushes it. */
  freewheel = false;
  /** What the pit wall or the race director says, for whichever driver sits in it: be on this side of the road, no faster than this (m/s), nobody overtakes. */
  orders: { side: number | null; top: number; hold: boolean } | null = null;
  /** Somebody who takes over for a while, on another road: the way through the pits. */
  detour: Driver | null = null;
  /** When a Follow last had the wheel, also if it was the autopilot in the player's seat. */
  followed = -9;
  /** The crew's jack: 1 lifts the right side, -1 the left. */
  jack = 0; private lifted = 0;
  /** How hard the road carries it, 1 standing on the flat: more in a banked bend, a dip or with wings, less over a crest. Smoothed. */
  press = 1;
  /** Grip that the tyres have left, as a share of new ones. */
  get hold(): number { const w = this.worn; return (1 - 0.17 * ((w[0] + w[1] + w[2] + w[3]) / 4) ** 1.4) * Math.min(1, this.slick); }
  /** A tyre bursts: 'fl', 'fr', 'rl', 'rr'. */
  puncture(wheel: 'fl' | 'fr' | 'rl' | 'rr' = 'fr'): void { this.flat = choose('vehicle.puncture', 'wheel', wheel, { fl: 0, fr: 1, rl: 2, rr: 3 }); this.burst = true; }
  /** For whoever plays the bang. */
  burst = false;
  private rub(dt: number): void {
    const b = this.body, W = b.wheels, g = this.spec.grip * this.slick, wash = this.draft > 0.5 && Math.abs(b.ay) > 4 ? 0.03 * this.draft : 0; // the air behind another car carries less
    for (let i = 0; i < W.length; i++) { const q = W[i], k = i & 3; if (this.life.tyres && q.load > 0) { const s = Math.min(2.5, q.slide); this.worn[k] = Math.min(1, this.worn[k] + ((Math.abs(b.speed) * dt) / this.life.tyres) * (0.34 + 0.75 * s * s) * (0.5 + (0.5 * q.load) / q.f0)); } q.mu0 = g * (1 - 0.17 * this.worn[k] ** 1.4) * (q.front ? 1 - wash : 1) * (this.flat === k ? 0.42 : 1); }
    if (this.life.fuel) this.tank = Math.max(0, this.tank - ((Math.abs(b.speed) * dt) / this.life.fuel) * (0.35 + 0.85 * b.pull) - (dt / this.life.fuel) * 2);
    if (this.flat >= 0) { const v = b.speed, q = W[Math.min(W.length - 1, this.flat)], f = clamp(v * 0.5, -5, 5) * (q.load > 0 ? 1 : 0) * dt * 0.16; b.vx += b.bx * f; b.vz += b.bz * f; b.wy += (q.x < 0 ? 1 : -1) * f * 0.03; }
  }

  /** How far a motorcycle leans, radians, right positive. */
  private lean = 0;
  /** How far whoever sits on it lets it lean while it stands, onto his leg; null: as nobody is on it, on its stand. @internal */
  onLeg: number | null = null;
  private get rests(): number { return this.onLeg ?? (this.player || this.driving || this.rail ? 0 : PROPPED); }
  /** Its side stand, 0 folded .. 1 down. */
  stand = 0;
  /** Copies the physics into what everybody else reads. */
  pose(): void {
    const b = this.body; b.originInto(this.position); this.velocity.set(b.vx, b.vy, b.vz);
    this.object.position.copy(this.position); this.object.quaternion.set(b.qx, b.qy, b.qz, b.qw); if (this.lean) this.object.quaternion.multiply(turn.setFromAxisAngle(NOSE, this.lean));
    if (this.jack || Math.abs(this.lifted) > 0.01) { this.lifted += (this.jack - this.lifted) * 0.12; this.object.position.y += Math.abs(this.lifted) * 0.085; this.object.quaternion.multiply(turn.setFromAxisAngle(NOSE, this.lifted * -0.075)); }
  }

  /** A dent it has got at another copy: here one hears and sees the blow (feel.ts), unless something of this copy has just been the other side of it. */
  private crashes(d: Dent): void {
    const k = this.knock; if (!this.given || this.g.time - this.clashed < 0.9 || d.speed <= k.speed) return; this.object.updateWorldMatrix(true, false); at.set(d.x, d.y, d.z).applyMatrix4(this.object.matrixWorld); dir.set(d.nx, d.ny, d.nz).transformDirection(this.object.matrixWorld);
    k.speed = d.speed; k.x = at.x; k.y = at.y; k.z = at.z; k.nx = dir.x; k.ny = dir.y; k.nz = dir.z; k.surface = 'metal';
  }
  /** When two vehicles last met here and this was one of them. @internal */
  clashed = -9;
  /** Which of this run's cars it is: what differs from one to the next goes by this, not by numbers that count on over all the runs of a page. @internal */
  nth = 0;
  /** Bodywork meets something at `speed` m/s; the normal points towards this vehicle. */
  crash(speed: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    if (speed < 1.2 || this.given) return;
    const b = this.body, inv = invert.compose(this.object.position, this.object.quaternion, one).invert(), p = at.set(x, y, z).applyMatrix4(inv), n = dir.set(nx, ny, nz).applyQuaternion(turn.copy(this.object.quaternion).invert());
    const hurt = ((Math.max(0, speed - 2.2) / 19) ** 1.7) * (this.spec.mass > 3000 ? 0.4 : 1) * (this.player && this.g.cheat.safe ? 0 : this.fragile); if (hurt > 0.002) { const dent: Dent = { x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z, speed }; this.fresh.push(dent); this.dents.push(dent); this.blows.add(dent); if (this.dents.length > 24) this.dents.shift(); }
    this.damage = Math.min(1, this.damage + hurt);
    if (speed > 4.5) for (const k in this.data.points) if (/^(head|tail|brake|ind_|reverse|beacon)/.test(k)) { const q = this.data.points[k]; if (Math.hypot(q[0] - p.x, (q[1] - p.y) * 0.6, q[2] - p.z) < 0.35 + speed * 0.022) this.broken.add(k); }
    if (speed > 7) this.glass = Math.min(1, this.glass + (speed - 5) * 0.035);
    if (speed > 8 && Math.abs(p.z) > b.base * 0.3) this.bent = clamp(this.bent + (p.x > 0 ? -1 : 1) * (speed - 7) * 0.0012, -0.03, 0.03);
    if (this.damage >= 1 && !this.wrecked) { this.wrecked = true; this.driving = null; this.g.log(`${this.id} wrecked`); }
  }
  /** 1 = as strong as the real thing; games may toughen a car. */
  fragile = 1;
}
/** A car that another copy of the run drives is on this hook; the other one is for the moment it comes off. */
const DOORS: readonly DoorName[] = ['driver', 'passenger', 'back_left', 'back_right', 'boot', 'boot_other', 'bonnet'];
const GIVEN = { hold(): void {} }, NOBODY = { hold(): void {} };
const NOSE = new Vector3(0, 0, -1), invert = new Matrix4(), one = new Vector3(1, 1, 1), at = new Vector3(), dir = new Vector3(), turn = new Quaternion(), faced = new Quaternion();
