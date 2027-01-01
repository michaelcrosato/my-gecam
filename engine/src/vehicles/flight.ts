import { Easy, type Runway } from './flight-easy.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { Surface } from '../contract.ts';
import { type Air, flatLand, type Sample, stillAir } from './flight-air.ts';
import type { Airframe, EngineSpec, WheelSpec, WingSpec } from './flight-types.ts';

const RAD = Math.PI / 180, G = 9.81;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** Ground under a point. */
export interface Floor { y: number; normal: { x: number; y: number; z: number }; surface: Surface }
/** What the hands and feet do: -1..1, throttle and brake 0..1, flaps in notches 0..3. */
export interface Sticks { roll: number; pitch: number; yaw: number; throttle: number; brake: number; flaps: number; boost: boolean; /** Worked at every moment by a pilot or an autopilot, which do not count on being let go: the stick in the middle means wings level and the nose where it is. */ steady?: boolean; /** Wheels out, where they fold. */ wheels: boolean }
/** Something that happened in a step: the aircraft turns these into sound, dust and shaking. */
export interface Knock { kind: 'touch' | 'strike'; part: string; speed: number; surface: Surface; x: number; y: number; z: number }

/** Rolling resistance, grip, and height of the bumps in metres. */
const GROUND: Record<Surface, [roll: number, grip: number, bumps: number]> = {
  asphalt: [0.014, 0.8, 0.003], concrete: [0.014, 0.8, 0.003], gravel: [0.042, 0.55, 0.018], dirt: [0.04, 0.55, 0.018], grass: [0.06, 0.5, 0.022], leaves: [0.07, 0.4, 0.025], mud: [0.16, 0.35, 0.03], sand: [0.15, 0.45, 0.025],
  snow: [0.1, 0.24, 0.02], ice: [0.012, 0.09, 0.006], wood: [0.02, 0.6, 0.008], carpet: [0.03, 0.7, 0], tile: [0.015, 0.6, 0.001], metal: [0.014, 0.5, 0.003], water: [0.9, 0.3, 0.03], glass: [0.014, 0.4, 0], cloth: [0.05, 0.6, 0], flesh: [0.1, 0.6, 0],
};

/** A slice of wing, tail or fin that meets the air by itself. */
interface Piece {
  x: number; y: number; z: number; nx: number; ny: number; area: number; chord: number; slope: number; zero: number; stall: number; cd0: number; induced: number; cm: number; set: number;
  aileron: number; flap: number; elevator: number; rudder: number; wash: number; kind: 0 | 1 | 2;
  /** Share of the flow that has let go, 0..1. */
  loose: number;
}
/** Cuts a surface into pieces per side. */
function cut(w: WingSpec, n: number, kind: 0 | 1 | 2, o: { propRadius: number; props: number[]; wash: number }): Piece[] {
  const out: Piece[] = [], half = w.span / 2, root = (2 * w.area) / (w.span * (1 + w.taper)), ar = w.span ** 2 / w.area, sides = kind === 2 ? [1] : [-1, 1];
  for (const s of sides) for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, m = (a + b) / 2, len = kind === 2 ? w.span : half, chord = root * (1 - (1 - w.taper) * m), area = (chord * len) / n, d = w.dihedral * RAD;
    const x = kind === 2 ? 0 : s * m * half, y = kind === 2 ? w.y + (m - 0.5) * w.span : w.y + Math.abs(x) * Math.sin(Math.min(d, 2.5 * RAD));
    let wash = 0;
    for (const p of o.props) { const near = Math.abs(x - p); wash = Math.max(wash, o.wash * clamp((o.propRadius + len / n / 2 - near) / (len / n), 0, 1)); }
    out.push({
      x, y, z: w.z + (kind === 2 ? 0 : (m - 0.45) * half * Math.tan((w.sweep ?? 0) * RAD)), nx: kind === 2 ? 1 : -s * Math.sin(d), ny: kind === 2 ? 0 : Math.cos(d), area, chord, slope: w.slope, zero: w.zero * RAD, stall: w.stall * RAD, cd0: w.cd0, cm: w.cm,
      induced: 1 / (Math.PI * ar * (kind === 0 ? 0.82 : 0.7)), set: (w.incidence - w.washout * m) * RAD, aileron: kind === 0 && m > 0.5 ? s : 0, flap: kind === 0 && m < 0.55 ? 1 : 0, elevator: kind === 1 ? 1 : 0, rudder: kind === 2 ? 1 : 0, wash: kind === 0 ? wash * 0.6 : wash, kind, loose: 0,
    });
  }
  return out;
}

/** One engine with its propeller, or a jet pipe. */
export class Powerplant {
  readonly spec: EngineSpec;
  rpm = 0;
  /** Fuel and spark are on. */
  on = true;
  /** 1 as new .. 0 broken. */
  health = 1;
  /** Ice in the carburettor, 0..1, and the lever that melts it. */
  choke = 0;
  heat = false;
  /** Newtons forward, newton metres on the shaft, metres per second added to the air behind. */
  thrust = 0;
  torque = 0;
  slip = 0;
  /** kg per second. */
  flow = 0;
  /** Degrees Celsius and share of normal pressure, for the gauges. */
  oil = 20;
  pressure = 0;
  /** Coughs when it is hurt, starved or iced, 0..1. */
  rough = 0;
  starter = false;
  private vi = 4;
  private cough = 0;
  constructor(spec: EngineSpec) { this.spec = spec; }
  /** Turning by its own power: a propeller the wind turns is no running engine. */
  get running(): boolean { return this.on && this.fed && this.health > 0.02 && this.rpm > this.spec.idle * 0.5; }
  private fed = true;

  /** The blades of a turbine turned round to brake, 0..1. */
  back = 0;

  /** `brakes`: on its wheels with the brakes on and the throttle closed; a turbine turns its blades round then. */
  step(h: number, t: number, throttle: number, speed: number, rho: number, ice: number, fuel: boolean, boost: boolean, brakes = false): void {
    const s = this.spec, burning = this.on && fuel && this.health > 0.02; this.fed = fuel;
    this.oil += ((this.running ? 62 + 30 * throttle : 12) - this.oil) * h * 0.012;
    this.rough = clamp((1 - this.health) * 1.1 + this.choke * 0.9 + (this.heat && this.choke > 0.05 ? 0.35 : 0), 0, 1);
    // Misfires come in short runs, not as a hum.
    this.cough = this.rough > 0.03 ? clamp(Math.sin(t * 7.3) + Math.sin(t * 17.9 + 1) + Math.sin(t * 3.1 + 2) - 1.9 + this.rough * 2.2, 0, 1) * Math.min(1, this.rough * 1.4) : 0;
    if (s.kind === 'jet') return this.jet(h, throttle, speed, rho, burning, boost);
    const p = s.prop!, w0 = (s.rpm * Math.PI) / 30, w = Math.max(0, (this.rpm * Math.PI) / 30), q0 = s.max / w0, density = (rho / 1.225) * (this.heat ? 0.88 : 1);
    let drive: number, power: number;
    if (s.kind === 'piston') {
      const open = (0.165 + 0.835 * throttle ** 0.85) * (1 - 0.8 * this.choke), pull = burning && w > w0 * 0.11 ? 1.145 * open * density * this.health * (1 - 0.75 * this.cough) : 0;
      drive = q0 * (pull - 0.145 * (0.6 + 0.4 * (w / w0)) * (w > 0.5 ? 1 : w * 2)); power = q0 * pull * w;
      if (this.starter && burning && w < w0 * 0.14) drive += q0 * 0.32;
    } else {
      // A free turbine gives power, not torque, and takes its time.
      this.back = clamp(this.back + (brakes && burning && speed > 9 ? h * 1.4 : -h * 1.8), 0, 1);
      this.spin += ((burning ? 0.07 + 0.93 * Math.max(throttle, 0.5 * this.back) : 0) * this.health - this.spin) * h / (s.spool ?? 1.2);
      power = s.max * this.spin * Math.min(1, 1.2 * density ** 0.75); drive = power / Math.max(w, w0 * 0.3) - q0 * 0.03 * (w / w0);
    }
    this.flow = burning ? s.burn * (power + s.max * 0.035) : 0;
    this.pressure += ((w > w0 * 0.12 ? Math.min(1, 0.45 + 0.6 * (w / w0)) : 0) - this.pressure) * h * 2;
    // Propeller: fine and coarse stop, the governor between them.
    const n = Math.max(w / (2 * Math.PI), 0.4), D = p.diameter, V = Math.max(0, speed), J = V / (n * D), scale = rho * n * n * D ** 5, bend = (c: [number, number]) => c[0] * (1 - Math.min(9, (J / c[1]) ** 3.2));
    let cp = bend(p.fine);
    if (p.coarse) { const set = w0 * (s.kind === 'turbine' ? 0.97 : throttle > 0.93 ? 1 : 0.885 + 0.08 * throttle), want = ((drive + (p.inertia * (w - set)) / 0.35) * 2 * Math.PI) / scale; cp = clamp(want, cp, Math.max(cp, bend(p.coarse))); }
    const feathered = !burning && s.kind === 'turbine'; if (feathered) cp = 0.3; // its blades turn into the wind and it stands
    const q = w < 1 && !burning ? 0 : (cp * scale) / (2 * Math.PI);
    this.rpm = Math.max(0, w + ((drive - q) / p.inertia) * h) * (30 / Math.PI);
    if (!burning && V < 24 && this.rpm < s.idle * 0.42) this.rpm = Math.max(0, this.rpm - h * 420); // compression stops it
    this.torque = q;
    // With little power the air turns the propeller and not the other way round: it brakes.
    const A = (Math.PI * D * D) / 4, use = q * w, idle = burning || w > 1 ? 0.5 * rho * V * V * A * 0.15 * (1 - clamp(use / (s.max * 0.28), 0, 1)) ** 2 * (feathered ? 0.1 : 1) : 0;
    if (use > 0) {
      // Momentum theory: the air speeds up by twice what the disc feels.
      const eta = (0.6 + (p.eta - 0.6) * Math.min(1, J / 0.72) ** 0.6) * (1 - 0.22 * ice), k = 2 * rho * A; let v = this.vi;
      for (let i = 0; i < 2; i++) { const a = V + v, f = k * v * a * a - use * eta, d = k * a * (a + 2 * v); v = Math.max(0.01, v - f / d); }
      this.vi = v; this.thrust = k * v * (V + v) * (1 - 1.6 * this.back) - idle; this.slip = 2 * v * (1 - this.back);
    } else { this.thrust = Math.min((use / Math.max(V, 12)) * 1.25 - 0.5 * rho * V * V * A * 0.018, -idle); this.slip = 0; this.vi = 1; }
  }
  private spin = 0;
  private jet(h: number, throttle: number, speed: number, rho: number, burning: boolean, boost: boolean): void {
    const s = this.spec, want = burning ? s.idle + (s.rpm - s.idle) * throttle : speed > 80 ? 18 : 0, k = this.rpm / s.rpm;
    this.rpm += (want - this.rpm) * h * (this.rpm < 70 ? 0.55 : 1.1) * (2.6 / (s.spool ?? 2.6));
    this.lit += ((boost && burning && throttle > 0.95 && k > 0.94 ? 1 : 0) - this.lit) * h * 1.6;
    const push = Math.max(0, (k - 0.4) / 0.6) ** 1.9 * this.health * (1 - 0.6 * this.cough) * (rho / 1.225) ** 0.78 * (1 - 0.0007 * Math.min(speed, 260));
    this.thrust = burning ? s.max * push * (1 + ((s.boost ?? 1) - 1) * this.lit) : -0.5 * rho * speed * speed * 0.03;
    this.flow = burning ? s.burn * (Math.max(0, this.thrust) * (1 + 1.6 * this.lit) + s.max * 0.06) : 0; this.pressure += ((k > 0.3 ? 0.6 + 0.4 * k : 0) - this.pressure) * h; this.torque = 0; this.slip = 0;
  }
  /** Afterburner, 0..1. */
  lit = 0;
  /** As if it had been running for a while. */
  warm(): void { this.rpm = this.spec.idle; this.oil = 68; this.pressure = 0.7; this.spin = 0.07; }
}

/** One wheel or ski. */
export class Leg {
  readonly spec: WheelSpec;
  /** How far it is pushed in, metres; load in newtons; turning angle; steering angle in radians; what it stands on. */
  push = 0;
  load = 0;
  spin = 0;
  turn = 0;
  surface: Surface = 'grass';
  /** Sideways and lengthwise speed at the ground, for dust and squeal. */
  slide = 0;
  floor: Floor = { y: -1e4, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' };
  fx = 0; fz = 0; dx = 0; dy = 0;
  roll = 0;
  constructor(spec: WheelSpec) { this.spec = spec; }
}

/**
 * How an aeroplane moves. Lift and drag are worked out for every piece of wing, tail and fin from the air it really meets, so
 * stall, wing drop, spin, adverse yaw, ground effect and crosswind come by themselves. 240 steps a second.
 * Body axes: x right, y up, z back. Everything is in metres, kilograms, seconds and radians inside.
 */
export class Flight {
  readonly spec: Airframe;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly quaternion = new Quaternion();
  /** Turning in body axes: nose up, nose left, roll left. */
  readonly spin = new Vector3();
  readonly engines: Powerplant[];
  readonly legs: Leg[];
  readonly sticks: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0, brake: 0, flaps: 0, boost: false, wheels: true };
  /** 'gentle' keeps the attitude you leave it in, coordinates the rudder and stays clear of the stall; 'expert' is stick and rudder. */
  assist: 'gentle' | 'expert' = 'gentle';
  /** kg in the left and right tank, and of load. */
  fuel: [number, number];
  /** How many times faster than in reality it burns it. */
  thirst = 1;
  load: number;
  /** Ice on the wings, 0..1. */
  ice = 0;
  /** Where the surfaces are now, -1..1; flaps and wheels 0..1. */
  readonly surfaces = { aileron: 0, elevator: 0, rudder: 0, flaps: 0, wheels: 1 };
  get wheelsDown(): boolean { return this.sticks.wheels; }
  set wheelsDown(d: boolean) { this.sticks.wheels = d; }
  /** Nose-up trim, -1..1, for expert flying; moves slowly after the stick by itself. */
  trim = 0.05;
  damage = 0;
  /** Left and right wing can be hurt apart: share of lift left. */
  readonly wings: [number, number] = [1, 1];
  wrecked = false;
  readonly knocks: Knock[] = [];
  /** Readings, refreshed every step. Angles in degrees, speeds in m/s. */
  readonly now = { cas: 0, tas: 0, ground: 0, mach: 0, height: 0, sink: 0, bank: 0, pitch: 0, heading: 0, track: 0, alpha: 0, beta: 0, ball: 0, gee: 1, turn: 0, loose: 0, buffet: 0, time: 0 };
  readonly air: Air;
  readonly sample: Sample = stillAir();
  onGround = false;
  /** Seconds since a main wheel last carried weight. */
  aloft = 0;
  /** Asks the world for the ground below a point, from a height. */
  ground: (x: number, z: number, from: number) => Floor;
  /** Whether the straight way from it to a place is free: so under a bridge, not in a hill. */
  open: (x: number, y: number, z: number) => boolean = () => false;
  /** How high the trees stand there: no ray finds them, it falls through between the trunks. */
  woods: (x: number, z: number) => number = () => 0;
  /** Skis instead of wheels: they glide on snow and drag on everything else. */
  shoes: 'wheels' | 'skis' = 'wheels';
  /** What helps hands that are no pilot's, and the strips it knows. */
  readonly easy = new Easy(); runways: readonly Runway[] = [];
  /** Height of its middle over the ground when it stands, the most it may raise the nose there and how fast the ground below it rises, m/s. */
  get stand(): number { return this.standing; } get steep(): number { return this.steepest; } get rising(): number { return this.climbing; }
  private pieces: Piece[];
  private corners: { part: string; x: number; y: number; z: number; hit: boolean }[];
  private land = flatLand();
  private side = [stillAir(), stillAir(), stillAir()];
  private gust = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 };
  private eps = 0;
  private lastCL = 0.3;
  private hold: { theta: number; height: number; level: boolean; calm: number; heading: number; keep: boolean; trimE: number; trimR: number; lever: number; bank: number; alpha: number; straight: boolean; x: number; z: number; /** Rounding out before a landing, and the angle of attack that carries the weight just now. */ flare: boolean; even: number };
  private mainlegs: number;
  private floorAt = 0;
  private tick = 0;
  private fx = 0; private fy = 0; private fz = 0; private mx = 0; private my = 0; private mz = 0;
  private spot = { x: 0, z: 0 };

  constructor(spec: Airframe, air: Air, ground: (x: number, z: number, from: number) => Floor, seed = 1) {
    this.spec = spec; this.air = air; this.ground = ground;
    this.engines = spec.engines.map((e) => new Powerplant(e));
    this.legs = spec.wheels.map((w) => new Leg(w));
    this.fuel = [spec.fuel * 0.75, spec.fuel * 0.75]; this.load = spec.load;
    const propeller = spec.engines[0].prop, props = propeller ? spec.engines.map((e) => e.at[0]) : [], r = (propeller?.diameter ?? 0) / 2, o = { propRadius: r, props, wash: 0.75 };
    this.pieces = [...cut(spec.wing, 5, 0, o), ...cut(spec.tail, 1, 1, { ...o, propRadius: r * 1.2 }), ...cut(spec.fin, 1, 2, { ...o, propRadius: r * 1.2 })];
    // No two wings are the same: which one drops first is this aircraft's own habit.
    let k = (seed * 7919) % 997; for (const p of this.pieces) if (p.kind === 0) { k = (k * 31 + 17) % 997; p.stall += (k / 997 - 0.5) * 0.7 * RAD; }
    this.corners = Object.entries(spec.corners).map(([part, [x, y, z]]) => ({ part, x, y, z, hit: false }));
    this.mainlegs = this.legs.filter((l) => l.spec.brake > 0).length;
    if (this.tailwheel) this.rest = 10.8;
    const main = spec.wheels.reduce((a, w) => (w.brake > a.brake ? w : a)), tail = spec.corners.tail; this.standing = main.radius - main.at[1]; this.steepest = this.tailwheel ? 13 * RAD : Math.min(12 * RAD, Math.atan2(this.standing + tail[1], tail[2] - main.at[2]) - 1.5 * RAD);
    this.hold = { theta: 0, height: 0, level: false, calm: 0, heading: 0, keep: false, trimE: 0.05, trimR: 0, lever: 0, bank: 0, alpha: 0, straight: false, x: 0, z: 0, flare: false, even: 0 };
  }

  get mass(): number { return this.spec.empty + this.fuel[0] + this.fuel[1] + this.load + this.ice * this.spec.wing.area * 7.5; }
  /** True for aircraft that sit on their tail. */
  get tailwheel(): boolean { return this.legs[this.legs.length - 1].spec.at[2] > 1; }

  /** Puts it down on its wheels, engine running, or into the air at a speed (m/s). */
  place(x: number, y: number, z: number, heading: number, speed = 0, floor?: Floor): void {
    const h = -heading * RAD, q = this.quaternion;
    this.spin.set(0, 0, 0); this.eps = 0; this.knocks.length = 0; this.hold.keep = false; this.hold.level = false; this.hold.calm = 0; this.now.time = this.now.time || 0;
    for (const l of this.legs) { l.fx = l.fz = l.dx = l.dy = 0; l.push = l.load = 0; }
    for (const p of this.pieces) p.loose = 0;
    if (speed > 1) {
      const lift = (this.mass * G) / (0.5 * this.sampleDensity(x, y, z) * speed * speed * this.spec.wing.area), w = this.spec.wing, theta = clamp(lift / w.slope + (w.zero - w.incidence + w.washout * 0.45) * RAD, -0.08, 0.3);
      q.setFromAxisAngle(UP, h).multiply(q1.setFromAxisAngle(RIGHT, theta));
      this.position.set(x, y, z); this.velocity.set(Math.sin(-h) * speed, 0, -Math.cos(-h) * speed);
      // The air it flies in moves along.
      const a = this.air.at(x, y, z, 300, this.land, this.sample); this.velocity.x += a.x; this.velocity.z += a.z;
      this.hold.theta = theta; this.hold.height = y; this.onGround = false; this.aloft = 10;
      for (const e of this.engines) { e.warm(); e.rpm = e.spec.kind === 'jet' ? 80 : e.spec.rpm * 0.88; }
      this.sticks.throttle = Math.max(this.sticks.throttle, this.spec.cruise); this.wheelsDown = !this.spec.folds; this.surfaces.wheels = this.wheelsDown ? 1 : 0;
    } else {
      // Settle on three legs, on the slope that is there.
      const main = this.legs[0].spec, last = this.legs[this.legs.length - 1].spec, sag = (l: WheelSpec, n: number) => l.radius - Math.min(l.travel, (this.mass * G * n) / l.spring);
      const a = main.at[1] - sag(main, 0.44), b = last.at[1] - sag(last, 0.12), pitch = Math.atan((b - a) / (last.at[2] - main.at[2])), n = floor?.normal ?? { x: 0, y: 1, z: 0 };
      q2.setFromUnitVectors(UP, v1.set(n.x, n.y, n.z)); q.copy(q2).multiply(q1.setFromAxisAngle(UP, h)).multiply(q3.setFromAxisAngle(RIGHT, pitch));
      const c = v1.set(0, a, main.at[2]).applyQuaternion(q); // the point under the main wheels
      this.position.set(x, y - (a * Math.cos(pitch) - main.at[2] * Math.sin(pitch)) + 0.005, z); void c;
      this.velocity.set(0, 0, 0); this.onGround = true; this.aloft = 0; this.wheelsDown = true; this.surfaces.wheels = 1;
      for (const e of this.engines) e.warm();
      this.sticks.throttle = 0; this.hold.theta = pitch; this.rest = pitch / RAD;
    }
    this.hold.heading = heading * RAD; this.tick = 0; this.under = floor ?? this.ground(x, z, y + 3); this.floorAt = this.under.y; this.climbing = 0; this.wasFast = speed; this.read(1 / 60); this.wasFast = this.now.cas; this.trend = 0; this.easy.forget(); // it knows its height before it has moved, and nothing of the flight before
  }
  private sampleDensity(x: number, y: number, z: number): number { return this.air.at(x, y, z, 300, this.land, this.sample).density; }

  /** One sixtieth of a second. */
  step(dt: number): void {
    const p = this.position, s = this.surfaces, st = this.sticks, n = this.now, N = 4, h = dt / N, f = this.fuel;
    n.time += dt; this.knocks.length = 0; this.trend += ((n.cas - this.wasFast) / dt - this.trend) * Math.min(1, dt * 3); this.wasFast = n.cas;
    // Ground and air are asked once a step; between, they are planes and straight lines.
    const high = p.y - this.floorAt > 25;
    if (!high || this.tick++ % 6 === 0) { const g = this.ground(p.x, p.z, p.y + 3); if (!high) this.climbing += (clamp((g.y - this.floorAt) / dt, -7, 7) - this.climbing) * Math.min(1, dt * 3); else this.climbing = 0; this.floorAt = g.y; this.under = g; if (high) for (const l of this.legs) { l.floor = g; l.fx = p.x; l.fz = p.z; } this.spot.x = p.x; this.spot.z = p.z; }
    if (!high) this.legs.forEach((l) => { v1.set(l.spec.at[0], l.spec.at[1], l.spec.at[2]).applyQuaternion(this.quaternion).add(p); l.floor = this.ground(v1.x, v1.z, v1.y + 1.6); l.fx = v1.x; l.fz = v1.z; });
    this.air.terrain(p.x, p.z, this.land);
    const above = p.y - this.floorAt, a = this.air.at(p.x, p.y, p.z, above, this.land, this.sample), half = this.spec.wing.span * 0.42, back = this.spec.tail.z;
    if (a.rough > 0.05) {
      const q = this.quaternion; v1.set(half, 0, 0).applyQuaternion(q); v2.set(0, 0, back).applyQuaternion(q);
      const r = this.air.at(p.x + v1.x, p.y + v1.y, p.z + v1.z, above, this.land, this.side[0]), l = this.air.at(p.x - v1.x, p.y - v1.y, p.z - v1.z, above, this.land, this.side[1]), t = this.air.at(p.x + v2.x, p.y + v2.y, p.z + v2.z, above, this.land, this.side[2]), i = q1.copy(q).conjugate();
      v1.set((r.x - l.x) / (2 * half), (r.y - l.y) / (2 * half), (r.z - l.z) / (2 * half)).applyQuaternion(i); v2.set((t.x - a.x) / back, (t.y - a.y) / back, (t.z - a.z) / back).applyQuaternion(i);
      Object.assign(this.gust, { ax: v1.x, ay: v1.y, az: v1.z, bx: v2.x, by: v2.y, bz: v2.z });
    } else Object.assign(this.gust, { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 });
    const flap = this.spec.flaps.notches[clamp(Math.round(st.flaps), 0, 3)], motor = dt / 6.5;
    // The gentle hand lowers the nose as the flaps come out: else they throw the aircraft up, and it falls from there.
    const more = clamp(flap - s.flaps, -motor, motor), nose = this.aloft > 0.25 && more > 0 ? more * this.spec.flaps.lift * RAD * 0.75 : 0, o = this.hold; s.flaps += more; o.theta -= nose; o.alpha -= nose; o.even -= nose;
    if (this.spec.folds) s.wheels += clamp((this.sticks.wheels ? 1 : 0) - s.wheels, -dt / 5, dt / 5);
    const tank = f[0] + f[1] > this.spec.fuel * 0.006; if (!tank) f[0] = f[1] = 0; // the last drops never reach the engine
    if (this.assist === 'gentle' && !st.steady) this.easy.look(this, dt, this.runways);
    const hush = this.assist === 'gentle' && !st.steady && !this.onGround ? this.easy.hush : 0, foot = (this.foot = this.assist === 'gentle' && !st.steady ? Math.max(st.brake, this.easy.toes) : st.brake), brakes = this.onGround && foot > 0.4 && st.throttle < 0.1;
    for (let i = 0; i < N; i++) {
      this.law(h);
      for (const e of this.engines) e.step(h, n.time + i * h, this.wrecked ? 0 : st.throttle * (1 - hush), n.tas * Math.cos(n.alpha * RAD), a.density, this.ice, tank, st.boost, brakes);
      this.forces(h, a, i * h);
      this.integrate(h);
    }
    let burn = 0; for (const e of this.engines) burn += e.flow * dt * this.thirst;
    // Both tanks feed; one always a little faster.
    f[0] = Math.max(0, f[0] - burn * (f[1] > 0 ? 0.52 : 1)); f[1] = Math.max(0, f[1] - burn * (f[0] > 0 ? 0.48 : 1));
    this.read(dt);
  }
  /** The ground right below. */
  under: Floor = { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' };

  /** Metres per second the speed changes each second, smoothed. */
  private trend = 0; private wasFast = 0;
  /** Turns sticks into surfaces: straight through for experts, with a helping hand otherwise. */
  private law(h: number): void {
    const st = this.sticks, s = this.surfaces, n = this.now, w = this.spin, S = this.spec.speeds, cas = Math.max(n.cas, 6), k = clamp((S.approach * 1.15 / cas) ** 2, 0.06, 4), o = this.hold, go = (now: number, to: number, rate: number) => now + clamp(clamp(to, -1, 1) - now, -rate * h, rate * h);
    if (this.wrecked) { s.aileron = go(s.aileron, 0, 1); s.elevator = go(s.elevator, -0.2, 1); return; }
    if (this.assist === 'expert') {
      const free = !this.onGround || cas > S.off * 0.7;
      if (free && Math.abs(st.pitch) > 0.12) this.trim = clamp(this.trim + st.pitch * 0.045 * h * Math.min(1, k), -0.6, 0.8);
      s.aileron = go(s.aileron, st.roll, 5); s.elevator = go(s.elevator, st.pitch * Math.min(1, 0.35 + 0.65 * Math.sqrt(k)) + this.trim, 5); s.rudder = go(s.rudder, st.yaw, 5);
      o.keep = false; o.theta = n.pitch * RAD; o.trimE = s.elevator; o.level = false; return;
    }
    const phi = n.bank * RAD, theta = n.pitch * RAD, V = Math.max(n.tas, 8), q = w.x, r = -w.y, p = -w.z, jet = this.spec.engines[0].kind === 'jet', most = (jet ? 72 : 52) * RAD, tail = this.tailwheel, rolling = this.onGround || this.aloft < 0.25;
    const hands = !st.steady, easy = hands && this.easy.step(h, this, rolling); this.held = hands && rolling && cas > S.off * 0.6 ? clamp(1.2 - (o.theta - theta) / (3 * RAD), 0, 1) : 0;
    // --- roll: the stick asks for a bank, letting go levels the wings.
    let wantBank = rolling && (hands || cas < S.off * 1.05) ? 0 : (Math.abs(st.roll) < 0.04 ? 0 : st.roll) * most;
    if (rolling || wantBank || Math.abs(st.yaw) > 0.05 || Math.abs(phi) > 3 * RAD && !o.straight) o.straight = false; else { if (!o.straight) { o.straight = true; o.heading = n.heading * RAD; } wantBank = clamp(wrap(o.heading - n.heading * RAD) * 1.3, -0.14, 0.14); }
    if (easy) o.bank = this.easy.bank; else o.bank += clamp(wantBank - o.bank, -(jet ? 3 : 1.1) * h, (jet ? 3 : 1.1) * h);
    const rate = clamp(2.3 * (o.bank - phi), jet ? -2.4 : -0.85, jet ? 2.4 : 0.85), feed = (rate * this.spec.wing.span) / (2 * V * 0.085);
    s.aileron = go(s.aileron, feed + (jet ? 0.12 : 0.55) * (rate - p) * Math.sqrt(k), 6);
    // --- pitch: the stick turns the nose, letting go holds it there. Near level it holds the height as well.
    let round = -1;
    const limit = (this.stallAngle - (jet ? 3 : 3.2) * RAD - this.ice * 3 * RAD) , alpha = n.alpha * RAD, moved = Math.abs(st.throttle - o.lever) > 0.035, busy = !easy && Math.abs(st.pitch) > 0.05;
    if (easy) { o.theta = this.easy.theta; o.level = false; o.calm = 0; o.lever = st.throttle; } else if (rolling) {
      o.level = false; o.calm = 0; o.lever = st.throttle;
      const fast = cas > S.off * (tail ? 0.55 : 0.84), power = st.throttle > (hands ? 0.62 : 0.4);
      if (busy) o.theta = clamp(theta + st.pitch * 9 * RAD, -3 * RAD, hands ? Math.max(this.rest * RAD, this.steepest * 0.82) : 13 * RAD); // a beginner's pull does not put the tail on the ground
      else if (power && fast) { const up = cas > S.off * 0.97 ? 9.5 : tail ? 5 : 0.5; o.theta += clamp(up * RAD - o.theta, -7 * RAD * h, 6 * RAD * h); } else if (cas > S.off * 0.72) {
        // Rolling out: a tail wheel comes down as soon as the wing no longer lifts, because it is what steers.
        // For hands that are no pilot's the wing is laid flat, so that the wheels carry and brake.
        const down = clamp((S.off * 1.02 - cas) / (S.off * 0.22), 0, 1), from = clamp(o.theta, 3 * RAD, 7 * RAD); if (hands) o.theta += clamp(clamp(this.climbing / Math.max(5, n.ground) + this.easy.carries(this, 0.35), -1.5 * RAD, tail ? this.rest * RAD : Math.max(theta, 0)) - o.theta, -7 * RAD * h, 9 * RAD * h); else if (tail) o.theta += clamp(from + (this.rest * RAD - from) * down - o.theta, -9 * RAD * h, 9 * RAD * h); else o.theta = Math.min(o.theta, theta, 6 * RAD);
      } else o.theta = theta;
      if (!busy && !(power && fast) && cas <= S.off * 0.72) { s.elevator = go(s.elevator, tail ? clamp(0.3 + (S.off * 0.72 - cas) / S.off, 0.3, 0.8) : 0.05, 2.5); o.trimE = s.elevator; this.feet(h, k, cas, r, rolling); return; }
    } else {
      o.alpha += (alpha - o.alpha) * h * (o.level ? 0.3 : 1);
      if (busy) { o.theta = theta + q * (jet ? 0.15 : 0.3); o.level = false; o.calm = 0; } // whatever it points at when the stick is let go is kept
      if (moved) { o.level = false; o.calm = 0; o.lever += (st.throttle - o.lever) * Math.min(1, h * 1.5); }
      if (!busy && !moved) {
        o.calm += h;
        if (!o.level && o.calm > 1.4 && Math.abs(n.sink) < 0.9 && n.height > 25) { o.level = true; o.height = this.position.y; }
        if (o.level) { const off = o.height - this.position.y; o.theta += clamp(clamp(off * 0.17, -2.5, 2.5) / V + o.alpha - o.theta, -0.07, 0.07) * h * 1.6; if (Math.abs(off) > 60) o.level = false; }
      }
      // Before the ground it rounds out by itself, if it is let: from about three seconds away the sink fades with the height that is left.
      const lift = (0.45 * this.sample.density * V * V * this.spec.wing.area * this.spec.wing.slope) / this.mass; o.even += (alpha - ((n.gee - 1) * G) / lift - o.even) * Math.min(1, h * 3);
      const T = clamp(V / 22, 1.7, 3.8), soft = jet ? 0.6 : 0.5, high = Math.max(0, n.height - this.standing), close = n.sink + this.climbing;
      if (st.pitch < -0.3 || !this.wheelsDown || cas > S.approach * 1.45 || close < 0.2 && high > 4) o.flare = false; else if (high < (close - soft) * T && high < 26) o.flare = true;
      if (o.flare) {
        const e = close - soft - high / T, up = clamp(e * 1.5 + Math.max(0, close - soft) / T, -1.6, 4.5), to = clamp(o.even - n.sink / V + up / lift, high < 2 && !tail ? 1.2 * RAD : -5 * RAD, this.steepest);
        if (busy) round = to; else o.theta += clamp(to - o.theta, -0.09 * h, 0.16 * h); o.level = false; o.calm = 0;
      }
      o.theta = clamp(o.theta, (jet ? -60 : -24) * RAD, (jet ? 60 : 22) * RAD);
      o.theta = clamp(o.theta, theta - 9 * RAD, theta + 9 * RAD);
    }
    const lean = easy ? 0 : Math.min(3, 1 / Math.max(0.3, Math.cos(phi))) - 1, need = o.theta + lean * clamp(alpha + 3 * RAD, 0, 0.3) * 0.85;
    let ask = busy && !rolling ? st.pitch * (jet ? 26 : 12) * RAD : clamp(1.7 * (need - theta), jet ? -0.5 : -0.3, jet ? 0.6 : 0.32); if (round > -1) ask = Math.max(ask, clamp(1.7 * (round - theta), -0.3, 0.5)); if (easy) ask = clamp(2.1 * (o.theta - theta), -0.4, 0.5) + this.easy.rate; let wantQ = ask / Math.max(0.5, Math.cos(phi)) + ((G / V) * Math.sin(phi) ** 2) / Math.max(0.5, Math.cos(phi));
    if (!rolling && busy) { const up = (jet ? 75 : 24) * RAD, down = (jet ? -75 : -22) * RAD; if (theta > up - 0.1) wantQ = Math.min(wantQ, (up - theta) * 2); if (theta < down + 0.1) wantQ = Math.max(wantQ, (down - theta) * 2); }
    // A turn needs some turning of the nose that does not raise the angle to the air: only what is more than that counts.
    const along = easy ? clamp((n.gee - Math.cos(phi)) * G / V, 0, 0.6) : 0, guard = 2.6 * (limit - alpha) - 0.5 * (q - along) + along; if (guard < wantQ) { wantQ = Math.max(guard, -0.3); if (guard < 0 && !busy) o.theta = Math.min(o.theta, theta + 1.5 * RAD); }
    // Nor does it let the speed run out: the nose comes down in time, however hard one pulls. In the last metres before a landing it may.
    if (!rolling && n.height > 5) { const slow = (S.approach / 1.3) * Math.sqrt(this.mass / (this.spec.empty + this.spec.fuel * 1.5 + this.spec.load)) * (1 - 0.1 * s.flaps) * (1 + 0.12 * this.ice), low = 0.05 * (cas + 2.2 * Math.min(0, this.trend) - slow * 1.13) - 0.4 * q; if (low < wantQ) { wantQ = Math.max(low, -0.35); if (low < 0 && !busy) o.theta = Math.min(o.theta, theta + 1.5 * RAD); } }
    const most2 = this.spec.limit[0] * 0.92; if (n.gee > most2) wantQ -= (n.gee - most2) * 0.25;
    // Holding a path takes a firmer hand at speed than turning the nose does: else it sways up and down for half a minute.
    const firm = easy ? Math.sqrt(k) : k, err = wantQ - q, gain = (jet ? 0.55 : 1.15) * (easy ? 1.4 : 1);
    if (Math.abs(s.elevator) < 0.97 || Math.sign(err) !== Math.sign(s.elevator)) o.trimE = clamp(o.trimE + err * (jet ? 1.1 : 1.9) * (easy ? 1.6 : 1) * firm * h, -1, 1);
    // On its wheels the nose comes up as far as the tail allows and no further, however hard one has pulled before it moved.
    const over = hands && rolling && !tail ? clamp((theta + 0.5 * q - this.steepest * 0.8) * 6, 0, 1.5) : 0; o.trimE -= Math.min(over, 1) * h * 1.5;
    s.elevator = go(s.elevator, o.trimE + gain * err * firm - over, 7);
    this.feet(h, k, cas, r, rolling);
  }
  /** Rudder and wheel steering of the gentle setting. */
  private feet(h: number, k: number, cas: number, r: number, rolling: boolean): void {
    const st = this.sticks, s = this.surfaces, n = this.now, o = this.hold, go = (now: number, to: number, rate: number) => now + clamp(clamp(to, -1, 1) - now, -rate * h, rate * h);
    if (rolling) {
      const slow = clamp(1 - n.ground / 22, 0, 1), ask = clamp(st.yaw + st.roll * (0.25 + 0.75 * slow), -1, 1), h0 = n.heading * RAD;
      if (Math.abs(ask) > 0.06 || !o.keep) { o.heading = h0; o.keep = true; o.x = this.position.x; o.z = this.position.z; }
      // Hands off the pedals means straight on: along the line it was pointed down, not just any parallel one.
      const beside = (this.position.x - o.x) * Math.cos(o.heading) + (this.position.z - o.z) * Math.sin(o.heading), lane = st.steady || n.ground < 7 ? null : this.easy.lane, off = lane ? wrap(Math.atan2(lane.dx, -lane.dz) - clamp((-(this.position.x - lane.ax) * lane.dz + (this.position.z - lane.az) * lane.dx) / Math.max(30, n.ground * 2), -0.22, 0.22) - h0) : wrap(o.heading - clamp(beside / Math.max(12, n.ground * 1.1), -0.25, 0.25) - h0), want = Math.abs(ask) > 0.06 ? ask * Math.min(0.62, 7 / Math.max(6, n.ground) * 0.6) : clamp(off * 2.2, -0.45, 0.45);
      if (n.ground > 1.5) o.trimR = clamp(o.trimR + (want - r) * h * 3, -0.7, 0.7); else o.trimR *= 1 - h;
      s.rudder = go(s.rudder, (want - r) * 2.6 + o.trimR + ask * 0.35 * slow, 7);
    } else {
      o.keep = false;
      o.trimR = clamp(o.trimR + n.ball * h * 0.9 * Math.min(1, k), -0.7, 0.7);
      const coordinated = (G / Math.max(12, n.tas)) * Math.sin(n.bank * RAD), auto = o.trimR + clamp(n.beta * RAD * 1.5 * Math.min(1, Math.sqrt(k)) + (coordinated - r) * 0.5 * Math.min(1.4, k), -0.6, 0.6);
      s.rudder = go(s.rudder, auto * (1 - Math.abs(st.yaw)) + st.yaw * 0.75, 5);
    }
  }
  /** Angle where the wing lets go, with the flaps as they are. */
  get stallAngle(): number { return (this.spec.wing.stall - this.spec.wing.incidence + 1 - this.spec.flaps.stall * this.surfaces.flaps - 4.5 * this.ice) * RAD; }

  private forces(h: number, a: Sample, t: number): void {
    const v = this.velocity, w = this.spin, q = this.quaternion, S = this.spec, s = this.surfaces, g = this.gust, rho = a.density, ice = this.ice;
    const { x, y, z, w: k } = q, r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y + k * z), r2 = 2 * (x * z - k * y), u0 = 2 * (x * y - k * z), u1 = 1 - 2 * (x * x + z * z), u2 = 2 * (y * z + k * x), b0 = 2 * (x * z + k * y), b1 = 2 * (y * z - k * x), b2 = 1 - 2 * (x * x + y * y);
    const ax = v.x - a.x, ay = v.y - a.y, az = v.z - a.z, bx = r0 * ax + r1 * ay + r2 * az, by = u0 * ax + u1 * ay + u2 * az, bz = b0 * ax + b1 * ay + b2 * az;
    let FX = 0, FY = 0, FZ = 0, MX = 0, MY = 0, MZ = 0, slip = 0, swirl = 0;
    // --- engines
    for (const e of this.engines) {
      const [ex, ey, ez] = e.spec.at, T = e.thrust, c = e.spec.turn, p = e.spec.prop;
      FZ -= T; MX -= ey * T; MY += ex * T; MZ += c * e.torque;
      if (p) {
        const W = (e.rpm * Math.PI) / 30, H = p.inertia * W * c, R = p.diameter / 2;
        MX += w.y * H * 0.8; MY -= w.x * H * 0.8; MY += c * T * R * 0.3 * clamp(-by / Math.max(12, -bz), -0.5, 0.5);
        slip = Math.max(slip, e.slip); swirl += (c * e.torque) / Math.max(400, rho * Math.PI * R ** 3 * Math.max(8, -bz + e.slip)) / this.engines.length;
      }
      void ez;
    }
    // --- wings and tail
    const wingUp = this.position.y + u1 * S.wing.y - this.floorAt, gh = (16 * Math.max(0.2, wingUp)) / S.wing.span, close = (gh * gh) / (1 + gh * gh), flap = s.flaps, fl = S.flaps, th = S.throws, mach = Math.max(0, this.now.mach - (S.mach ?? 9)), wave = 1 + 60 * mach * mach + (mach > 0 ? 2.5 : 0) * Math.min(1, mach * 12);
    let lift = 0, area = 0, loose = 0;
    for (const p of this.pieces) {
      const ux = bx + w.y * p.z - w.z * p.y - g.ax * p.x - g.bx * p.z, uy = by + w.z * p.x - w.x * p.z - g.ay * p.x - g.by * p.z, uz = bz + w.x * p.y - w.y * p.x - g.az * p.x - g.bz * p.z;
      const u = -uz + p.wash * slip; let n = ux * p.nx + uy * p.ny, turn = p.set, zero = p.zero, top = p.stall - (p.kind === 0 ? 4.5 * RAD * ice : 0), cd0 = p.cd0 * wave + (p.kind === 2 ? 0.01 : 0.026) * ice, cm = p.cm;
      if (p.kind === 0) {
        if (p.aileron) { const d = -s.aileron * p.aileron, a1 = d * th.aileron * (d > 0 ? 0.78 : 1) * RAD * th.aileronGain; turn += a1; cd0 += 0.012 * d * d; }
        if (p.flap) { zero -= fl.lift * RAD * flap; top -= fl.stall * RAD * flap; cd0 += fl.drag * flap; cm += fl.cm * flap; }
      } else if (p.kind === 1) { n += this.eps * Math.max(0, u); turn -= (s.elevator > 0 ? th.up : th.down) * RAD * s.elevator * th.elevatorGain; } else { n -= swirl * p.wash; turn -= s.rudder * th.rudder * RAD * th.rudderGain; }
      const V2 = u * u + n * n; if (V2 < 0.01) continue;
      const V = Math.sqrt(V2); let al = Math.atan2(-n, u) + turn; if (al > Math.PI) al -= 2 * Math.PI; else if (al < -Math.PI) al += 2 * Math.PI;
      const over = al >= 0 ? al - top : -al - (p.stall * 0.85 + zero * 0.5), want = over > 0.3 ? 1 : over < -0.3 ? 0 : 1 / (1 + Math.exp(-over / 0.021));
      p.loose += (want - p.loose) * Math.min(1, h / (want > p.loose ? 0.07 : 0.2));
      const L = p.loose; let cl = clamp(p.slope * (al - zero) * (p.kind === 0 ? (1 + 0.06 * (1 - close)) * (1 - 0.12 * ice) : 1), -2.4, 2.6);
      if (L > 0.02) { cl = (1 - L) * cl + L * 1.08 * Math.sin(2 * al); if (p.kind !== 2) cl *= 1 + 0.2 * L * (1.15 - L) * Math.sin((this.now.time + t) * 67 + p.x * 3) * Math.sin((this.now.time + t) * 41 + p.x); }
      if (p.kind === 0) { cl *= this.wings[p.x < 0 ? 0 : 1]; lift += cl * p.area; area += p.area; loose += L * p.area; }
      const cd = cd0 + (1 - L) * cl * cl * p.induced * (p.kind === 0 ? close : 1) + L * (1.85 * Math.sin(al) ** 2 + 0.05), Q = 0.5 * rho * V2 * p.area, A = Q * cl, D = Q * cd, fn = (A * u - D * n) / V, ff = (-A * n - D * u) / V;
      const px = fn * p.nx, py = fn * p.ny, pz = -ff; // the chord's forward is -z
      FX += px; FY += py; FZ += pz; MX += p.y * pz - p.z * py + (p.kind === 0 ? Q * p.chord * cm * (1 - 0.5 * L) : 0); MY += p.z * px - p.x * pz; MZ += p.x * py - p.y * px;
    }
    if (!area) area = 1; // no air over the wing at all: a jet that rolls as fast as the wind behind it
    const CL = lift / area; this.lastCL += (CL - this.lastCL) * Math.min(1, h * 12);
    const down = (this.lastCL * 1.75 * (0.35 + 0.65 * close)) / (Math.PI * (S.wing.span ** 2 / S.wing.area)); this.eps += (down - this.eps) * Math.min(1, (h * Math.max(8, -bz)) / S.tail.z);
    this.now.loose = loose / area;
    // --- fuselage, struts, wheels
    const B = S.body, V = Math.hypot(bx, by, bz), wheels = (B.wheels ?? 0) * s.wheels, d = 0.5 * rho * (B.drag * wave - B.washed + wheels + 0.05 * ice * S.wing.area * 0.4 + this.sticks.brake * (this.onGround ? 0 : S.folds ? 0.45 : 0)) * V, wash = -bz + slip;
    FX -= d * bx; FY -= d * by; FZ -= d * bz; FZ += 0.5 * rho * B.washed * wash * Math.abs(wash);
    const sideways = -0.5 * rho * B.side * (0.75 * V + 0.5 * Math.abs(bx)) * bx; FX += sideways; MY += B.sideAt * sideways; MZ -= 0.05 * sideways;
    MX += 0.5 * rho * Math.max(0, -bz) * -by * B.pitch; FY -= 0.5 * rho * B.side * 0.35 * Math.abs(by) * by;
    // --- legs
    const f = [FX, FY, FZ, MX, MY, MZ], R = this.frame; R[0] = r0; R[1] = r1; R[2] = r2; R[3] = u0; R[4] = u1; R[5] = u2; R[6] = b0; R[7] = b1; R[8] = b2;
    let main = 0, wet: Leg | null = null; if (this.position.y - this.floorAt < 26) for (const l of this.legs) { if (s.wheels < 0.95) { l.load = 0; l.push = 0; continue; } this.leg(l, h, f); if (l.load <= 0) continue; if (l.spec.brake > 0) main++; if (l.surface === 'water') wet = l; } else for (const l of this.legs) l.load = l.push = 0;
    if (main) { if (this.aloft > 0.8 || (wet && !this.wades) /* off the end of a runway into the sea: that it has come down nobody has to wait for */) { const l = wet ?? this.legs.find((x) => x.spec.brake > 0 && x.load > 0)!, m = l.floor.normal; this.knocks.push({ kind: 'touch', part: l.spec.node, speed: -(v.x * m.x + v.y * m.y + v.z * m.z), surface: l.surface, x: l.fx, y: l.floor.y, z: l.fz }); } this.aloft = 0; this.onGround = true; } else { this.aloft += h; if (this.aloft > 0.12) this.onGround = false; }
    this.wades = !!wet && (this.wades || main > 0); if (this.position.y - this.floorAt < 14) this.scrape(h, f);
    [this.fx, this.fy, this.fz, this.mx, this.my, this.mz] = f;
  }
  private frame = new Float64Array(9); /** One of its wheels is in the water. */ private wades = false;

  private leg(l: Leg, h: number, f: number[]): void {
    const c = l.spec, R = this.frame, [x, y, z] = c.at, p = this.position, v = this.velocity, w = this.spin, n = l.floor.normal;
    const hx = R[0] * x + R[3] * y + R[6] * z, hy = R[1] * x + R[4] * y + R[7] * z, hz = R[2] * x + R[5] * y + R[8] * z, wx = p.x + hx, wz = p.z + hz, g = GROUND[l.floor.surface] ?? GROUND.grass, soft = this.shoes === 'skis' ? 0.4 : Math.min(1, 0.3 / c.radius);
    // Rough ground: small bumps that a bigger tyre swallows.
    const bump = g[2] ? g[2] * soft * (Math.sin(wx * 2.1 + Math.sin(wz * 0.7) * 2) * Math.sin(wz * 1.7 + wx * 0.31) + 0.5 * Math.sin(wx * 5.3 + wz * 4.1)) : 0;
    const gy = l.floor.y - (n.x * (wx - l.fx) + n.z * (wz - l.fz)) / n.y + bump, push = c.radius - (p.y + hy - gy) * n.y;
    if (push <= 0) { l.push = l.load = 0; l.dx = l.dy = 0; l.slide = 0; l.spin *= 1 - h * 0.3; l.roll += l.spin * h; return; }
    const cx = hx - n.x * (c.radius - push), cy = hy - n.y * (c.radius - push), cz = hz - n.z * (c.radius - push);
    // Speed of the contact point: the body's turning is kept in body axes.
    const ox = R[0] * w.x + R[3] * w.y + R[6] * w.z, oy = R[1] * w.x + R[4] * w.y + R[7] * w.z, oz = R[2] * w.x + R[5] * w.y + R[8] * w.z, vx = v.x + oy * cz - oz * cy, vy = v.y + oz * cx - ox * cz, vz = v.z + ox * cy - oy * cx, vn = vx * n.x + vy * n.y + vz * n.z;
    let N = c.spring * push + (push > c.travel ? c.spring * 5 * (push - c.travel) : 0) - c.damp * vn * (vn > 0 ? c.rebound * (this.assist === 'gentle' ? 1.35 : 1) : 1);
    if (l.floor.surface === 'water') N *= 0.3;
    if (N <= 0) { l.push = push; l.load = 0; return; }
    N = Math.min(N, c.spring * 1.6);
    const steer = c.steer * RAD * (this.assist === 'gentle' ? this.surfaces.rudder : this.sticks.yaw) * clamp(1.15 - this.now.ground / 45, 0.12, 1) * (z > 0 ? -1 : 1), sn = Math.sin(steer), cs = Math.cos(steer);
    l.turn = steer;
    let fx = R[0] * sn - R[6] * cs, fy = R[1] * sn - R[7] * cs, fz = R[2] * sn - R[8] * cs; const d = fx * n.x + fy * n.y + fz * n.z; fx -= d * n.x; fy -= d * n.y; fz -= d * n.z; const m = 1 / Math.hypot(fx, fy, fz); fx *= m; fy *= m; fz *= m;
    const sx = fy * n.z - fz * n.y, sy = fz * n.x - fx * n.z, sz = fx * n.y - fy * n.x, along = vx * fx + vy * fy + vz * fz, across = vx * sx + vy * sy + vz * sz;
    let resist = g[0] * (c.radius > 0.3 ? 0.8 : 1), grip = g[1];
    if (this.shoes === 'skis') { resist = l.floor.surface === 'snow' || l.floor.surface === 'ice' ? 0.045 : 0.35; grip = 0.4; }
    // Tyres bend before they slide: this holds the aircraft still on a slope and in a wind, without creeping.
    // The gentle setting brakes the wheels one by one, as feet do: more on the side it wants to turn to, or the tail would come round.
    const toe = this.assist === 'gentle' && c.at[0] ? clamp(1 + this.surfaces.rudder * Math.sign(c.at[0]) * 1.7, 0, 1.35) : 1, stop = c.brake * toe * (this.assist === 'gentle' && this.tailwheel ? Math.max(clamp((this.now.pitch - this.rest + 9) / 7, 0, 1), this.held) * clamp(1 + this.spin.x * 3, 0, 1) : 1), wet = this.wetness, cap = (grip * (1 - 0.35 * wet) + 0) * N, hold = this.wrecked ? 0.4 : this.foot, held = Math.min(cap, resist * N + (this.shoes === 'wheels' ? hold * stop * (this.now.ground < 1 ? 1.6 : 1) : 0)), bend = 0.02 + 0.03 * c.radius;
    l.dx = (l.dx + along * h) / (1 + (Math.abs(along) * h) / bend); l.dy = (l.dy + across * h) / (1 + (Math.abs(across) * h) / bend);
    const Fl = -held * (l.dx / bend), Fs = -Math.sqrt(Math.max(0, cap * cap - Fl * Fl)) * clamp(l.dy / bend, -1, 1), X = n.x * N + fx * Fl + sx * Fs, Y = n.y * N + fy * Fl + sy * Fs, Z = n.z * N + fz * Fl + sz * Fs;
    const bX = R[0] * X + R[1] * Y + R[2] * Z, bY = R[3] * X + R[4] * Y + R[5] * Z, bZ = R[6] * X + R[7] * Y + R[8] * Z, qx = R[0] * cx + R[1] * cy + R[2] * cz, qy = R[3] * cx + R[4] * cy + R[5] * cz, qz = R[6] * cx + R[7] * cy + R[8] * cz;
    f[0] += bX; f[1] += bY; f[2] += bZ; f[3] += qy * bZ - qz * bY; f[4] += qz * bX - qx * bZ; f[5] += qx * bY - qy * bX;
    l.push = push; l.load = N; l.surface = l.floor.surface; l.slide = Math.hypot(across, held > cap * 0.95 ? along : 0); l.spin = hold > 0.9 && held > cap * 0.9 ? 0 : along / c.radius; l.roll += l.spin * h;
  }
  /** Degrees nose-up when it stands. */
  private rest = 0;
  /** Height of the middle when the wheels just touch, and the pitch at which the tail would. */
  private standing = 1.2; private steepest = 0.2;
  /** How fast the ground below rises towards it, m/s. */
  private climbing = 0;
  /** The brakes as they are trodden, by the player or by the help. */
  private foot = 0;
  /** How much brake the elevator can hold with the tail in the air, 0..1: less as the nose comes down. */
  private held = 0;
  /** Rain or snow on the ground, 0..1; set by the aircraft. */
  wetness = 0;

  /** Everything that should not touch the ground, when it does. */
  private scrape(h: number, f: number[]): void {
    const R = this.frame, p = this.position, v = this.velocity, w = this.spin, u = this.under, n = u.normal, k = this.mass * 95, c = this.mass * 7;
    for (const e of this.corners) {
      const hx = R[0] * e.x + R[3] * e.y + R[6] * e.z, hy = R[1] * e.x + R[4] * e.y + R[7] * e.z, hz = R[2] * e.x + R[5] * e.y + R[8] * e.z, gy = u.y - (n.x * (p.x + hx - this.spot.x) + n.z * (p.z + hz - this.spot.z)) / n.y, deep = (gy - p.y - hy) * n.y;
      if (deep <= 0) { if (deep < -0.4) e.hit = false; continue; }
      const ox = R[0] * w.x + R[3] * w.y + R[6] * w.z, oy = R[1] * w.x + R[4] * w.y + R[7] * w.z, oz = R[2] * w.x + R[5] * w.y + R[8] * w.z, vx = v.x + oy * hz - oz * hy, vy = v.y + oz * hx - ox * hz, vz = v.z + ox * hy - oy * hx, vn = vx * n.x + vy * n.y + vz * n.z;
      if (!e.hit) { e.hit = true; this.hurt(e.part, Math.max(0, -vn), Math.hypot(vx, vz), u.surface, p.x + hx, gy, p.z + hz); }
      const N = clamp(k * deep - c * vn, 0, this.mass * 90), tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z, s = Math.hypot(tx, ty, tz), F = (0.5 * N) / Math.max(s, 0.6), X = n.x * N - tx * F, Y = n.y * N - ty * F, Z = n.z * N - tz * F;
      const bX = R[0] * X + R[1] * Y + R[2] * Z, bY = R[3] * X + R[4] * Y + R[5] * Z, bZ = R[6] * X + R[7] * Y + R[8] * Z;
      f[0] += bX; f[1] += bY; f[2] += bZ; f[3] += e.y * bZ - e.z * bY; f[4] += e.z * bX - e.x * bZ; f[5] += e.x * bY - e.y * bX;
      void h;
    }
  }
  /** A part hit something: `into` is the speed against it, `past` along it; `what` it was, in words. */
  hurt(part: string, into: number, past: number, surface: Surface, x: number, y: number, z: number, what = surface === 'water' ? 'the water' : 'the ground'): void {
    const how = `${PARTS[part] ?? 'it'} hit ${what}`;
    const hard = into + past * (part === 'nose' || part === 'roof' ? 0.12 : 0.045);
    this.knocks.push({ kind: 'strike', part, speed: hard, surface, x, y, z });
    if (part.startsWith('prop')) { this.broken ||= how; for (const e of this.engines) if (this.engines.length === 1 || e.spec.at[0] < 0 === (part === 'prop_l')) { if (e.rpm > 200) this.damage += 0.35; e.health = 0; e.on = false; } }
    if (part === 'wing_l' || part === 'wing_r') this.wings[part === 'wing_l' ? 0 : 1] *= 1 - clamp(hard / 14, 0, 0.8); if (Math.min(...this.wings) < 0.6) this.broken ||= how;
    this.damage = Math.min(1, this.damage + Math.max(0, hard - (part === 'tail' ? 2.5 : 1)) * (part === 'tail' || part.startsWith('wing') ? 0.07 : 0.14));
    // A propeller that digs in at speed ends the flight there and then; one that stops while it taxies leaves an aircraft that stands on its nose.
    if (this.damage >= 1 || ((part === 'nose' || part === 'roof') && hard > 7) || (part.startsWith('prop') && into + past > 9)) this.wreck(how);
  }
  /** What broke that no pilot can mend, and what ended it: in words. */
  broken = ''; ruin = '';
  wreck(why: string): void { this.ruin ||= why; this.damage = 1; this.wrecked = true; for (const e of this.engines) { e.on = false; e.health = 0; } }

  private integrate(h: number): void {
    const m = 1 / this.mass, v = this.velocity, p = this.position, w = this.spin, q = this.quaternion, R = this.frame, heavy = this.mass / (this.spec.empty + this.spec.fuel * 1.5 + this.spec.load), I = this.spec.inertia, Ix = I[0] * heavy, Iy = I[1] * heavy, Iz = I[2] * heavy;
    const ax = (R[0] * this.fx + R[3] * this.fy + R[6] * this.fz) * m, ay = (R[1] * this.fx + R[4] * this.fy + R[7] * this.fz) * m, az = (R[2] * this.fx + R[5] * this.fy + R[8] * this.fz) * m;
    v.x += ax * h; v.y += (ay - G) * h; v.z += az * h; p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    const wx = w.x + ((this.mx - (Iz - Iy) * w.y * w.z) / Ix) * h, wy = w.y + ((this.my - (Ix - Iz) * w.z * w.x) / Iy) * h, wz = w.z + ((this.mz - (Iy - Ix) * w.x * w.y) / Iz) * h;
    w.set(clamp(wx, -9, 9), clamp(wy, -9, 9), clamp(wz, -9, 9));
    const e = h * 0.5, { x, y, z, w: k } = q; q.set(x + e * (k * w.x + y * w.z - z * w.y), y + e * (k * w.y + z * w.x - x * w.z), z + e * (k * w.z + x * w.y - y * w.x), k - e * (x * w.x + y * w.y + z * w.z)).normalize();
    // What the body feels, for the ball and the g-meter.
    this.feltX += (this.fx * m - this.feltX) * h * 14; this.feltY += (this.fy * m - this.feltY) * h * 14;
    if (!Number.isFinite(p.y)) throw new Error('flight: the aircraft left the numbers');
  }
  private feltX = 0;
  private feltY = G;

  private read(dt: number): void {
    const n = this.now, q = this.quaternion, v = this.velocity, a = this.sample, f = v1.set(0, 0, -1).applyQuaternion(q), r = v2.set(1, 0, 0).applyQuaternion(q), u = v3.set(0, 1, 0).applyQuaternion(q), x = v.x - a.x, y = v.y - a.y, z = v.z - a.z;
    const fw = x * f.x + y * f.y + z * f.z, up = x * u.x + y * u.y + z * u.z, side = x * r.x + y * r.y + z * r.z;
    n.tas = Math.hypot(x, y, z); n.cas = Math.max(0, fw) * Math.sqrt(a.density / 1.225); n.mach = n.tas / Math.sqrt(401.9 * (a.celsius + 273.15));
    n.height = this.position.y - this.under.y; n.sink = -v.y; n.ground = Math.hypot(v.x, v.z);
    n.pitch = Math.asin(clamp(f.y, -1, 1)) / RAD; n.bank = Math.atan2(-r.y, u.y) / RAD;
    n.heading = (Math.atan2(f.x, -f.z) / RAD + 360) % 360; n.track = Math.hypot(v.x, v.z) > 1 ? (Math.atan2(v.x, -v.z) / RAD + 360) % 360 : n.heading;
    n.alpha = n.tas > 3 ? Math.atan2(-up, Math.max(fw, 0.5)) / RAD : 0; n.beta = n.tas > 5 ? Math.asin(clamp(side / n.tas, -1, 1)) / RAD : 0;
    n.gee = this.feltY / G; n.ball = clamp(-this.feltX / Math.max(4, Math.abs(this.feltY)), -0.4, 0.4); n.turn = -(this.spin.y * Math.cos(n.pitch * RAD)) / RAD;
    n.buffet += (clamp((n.loose - 0.06) * 2.2, 0, 1) - n.buffet) * Math.min(1, dt * 8);
    // Too many g or too fast bends things.
    const L = this.spec.limit; if (!this.onGround && (n.gee > L[0] * 1.25 || n.gee < L[1] * 1.4)) this.damage = Math.min(1, this.damage + dt * 0.25 * Math.max(n.gee - L[0] * 1.25, L[1] * 1.4 - n.gee, 0.2));
    const fast = n.cas > this.spec.never * 1.08; if (fast) this.damage = Math.min(1, this.damage + dt * 0.12); if (this.damage >= 1 && !this.wrecked) this.wreck(fast ? 'it flew too fast and came apart' : 'it was pulled about until it came apart');
  }
  /** Main wheels fitted. */
  get mains(): number { return this.mainlegs; }
}
/** The parts that can hit something, as a pilot would call them. */
export const PARTS: Record<string, string> = { prop: 'the propeller', prop_l: 'the left propeller', prop_r: 'the right propeller', nose: 'the nose', roof: 'the roof', belly: 'the belly', tail: 'the tail', fin: 'the fin', wing_l: 'the left wing', wing_r: 'the right wing', blade_l: 'the rotor', blade_r: 'the rotor', blade_f: 'the rotor', blade_b: 'the rotor' };
const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();
/** Radians into -pi..pi. */
export const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
