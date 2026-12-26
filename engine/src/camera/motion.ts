import { Quaternion, Vector3 } from 'three/webgpu';
import { Random } from '../core/random.ts';

/** Critically tunable spring in one dimension: `w` is how fast (rad/s), `z` how damped (1 = no overshoot). */
export class Spring {
  x = 0;
  v = 0;
  w: number;
  z: number;
  constructor(w: number, z: number) { this.w = w; this.z = z; }
  step(target: number, dt: number): number {
    // Semi-implicit with sub-steps: stable for stiff springs at 60 Hz.
    const n = Math.max(1, Math.ceil(this.w * dt * 2));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(dv: number): void { this.v += dv; }
  jump(x: number): void { this.x = x; this.v = 0; }
}

/** Band-limited drift: gaussian noise through two leaky integrators. `hz` is the corner, output has unit spread. */
class Drift {
  private a = 0;
  private b = 0;
  private hz: number;
  private r: Random;
  constructor(hz: number, r: Random) { this.hz = hz; this.r = r; }
  step(dt: number): number {
    const k = 1 - Math.exp(-2 * Math.PI * this.hz * dt);
    this.a += (this.r.bell() - this.a) * k;
    this.b += (this.a - this.b) * k;
    return this.b * 1.9 / Math.sqrt(k);
  }
}

/**
 * How a held camera shakes, as measured on 60 shots of real tape and film: the angular acceleration is noise of level `A`
 * (degrees/s2 per root hertz) between two corners. Below `lo` hertz the person corrects it, above `hi` arms and body damp it.
 * Three numbers each: pan, tilt, roll.
 */
export interface Shake { A: V3; lo: V3; hi: V3 }
type V3 = [number, number, number];
class Tremble {
  private x = 0;
  private v = 0;
  private soft = new Spring(40, 0.707);
  private r: Random;
  constructor(r: Random) { this.r = r; }
  /** Degrees. */
  step(dt: number, A: number, lo: number, hi: number): number {
    const w = 6.2832 * lo, n = A * Math.sqrt(0.5 / dt) * this.r.bell();
    this.v += (n - 1.414 * w * this.v - w * w * this.x) * dt;
    this.x += this.v * dt;
    this.soft.w = 6.2832 * Math.min(hi, 0.35 / dt);
    return this.soft.step(this.x, dt);
  }
}

/** How one way of holding a camera moves. Angles in degrees, distances in metres. */
export interface HoldSpec {
  about: string;
  /** Where the camera sits on the body: height above the ground when standing, forward, to the right. */
  height: number;
  forward: number;
  right: number;
  /** How quickly and how loosely the camera follows the aim. */
  aim: [speed: number, damping: number];
  /** Shake while standing, and while walking on rough ground (a smooth floor is half as bad). */
  still: Shake;
  walking: Shake;
  breath: number;
  /** Per step at a walk: up-down (m), side to side (m), pitch jolt, roll, yaw (degrees). Running multiplies them. */
  bob: [number, number, number, number, number];
  runs: number;
  /** Small re-framings a person makes without thinking: size in degrees and mean seconds between them. */
  reframe: [number, number];
  /** Roll into turns, degrees per rad/s of pan. */
  lean: number;
}

export const HOLDS = {
  hand: { about: 'palm-size camcorder in one hand, a little below the eyes', height: 1.55, forward: 0.28, right: 0.1, aim: [15, 0.72], still: { A: [13.9, 10.2, 9], lo: [0.43, 0.53, 0.74], hi: [8, 8, 12] }, walking: { A: [47, 56, 48], lo: [0.4, 0.66, 0.69], hi: [6.1, 6.6, 12] }, breath: 0.16, bob: [0.02, 0.018, 0.4, 0.5, 0.4], runs: 2.4, reframe: [0.9, 2.6], lean: 1.6 },
  shoulder: { about: 'heavy broadcast camera on the right shoulder', height: 1.62, forward: 0.1, right: 0.16, aim: [10, 0.85], still: { A: [13, 10, 5.5], lo: [0.35, 0.6, 0.6], hi: [8.5, 7, 12] }, walking: { A: [19, 17, 32], lo: [0.35, 0.7, 0.9], hi: [4.9, 8.7, 9.2] }, breath: 0.1, bob: [0.024, 0.02, 0.4, 0.5, 0.3], runs: 2.2, reframe: [0.8, 3.4], lean: 0.8 },
  chest: { about: 'strapped to the chest, turns with the body, not the eyes', height: 1.32, forward: 0.14, right: 0, aim: [11, 0.8], still: { A: [5, 4.5, 4.5], lo: [0.5, 0.5, 0.6], hi: [7, 7, 9] }, walking: { A: [26, 26, 28], lo: [0.6, 0.8, 0.8], hi: [7, 8, 10] }, breath: 0.35, bob: [0.026, 0.024, 0.6, 0.9, 1.1], runs: 2.3, reframe: [0, 9], lean: 1.2 },
  head: { about: 'on a helmet or headband', height: 1.72, forward: 0.1, right: 0.02, aim: [20, 0.8], still: { A: [11, 9, 7], lo: [0.5, 0.6, 0.7], hi: [8, 8, 12] }, walking: { A: [30, 36, 28], lo: [0.5, 0.7, 0.7], hi: [7, 8, 12] }, breath: 0.12, bob: [0.024, 0.016, 0.45, 0.4, 0.3], runs: 2.4, reframe: [1.4, 1.8], lean: 1.4 },
  tripod: { about: 'on a tripod with a fluid head: almost still, slow even pans', height: 1.5, forward: 0, right: 0, aim: [3.2, 1.05], still: { A: [0.7, 0.5, 0.5], lo: [0.5, 0.66, 0.5], hi: [10, 14, 14] }, walking: { A: [0.7, 0.5, 0.5], lo: [0.5, 0.66, 0.5], hi: [10, 14, 14] }, breath: 0, bob: [0, 0, 0, 0, 0], runs: 1, reframe: [0.15, 7], lean: 0 },
} satisfies Record<string, HoldSpec>;
export type HoldId = keyof typeof HOLDS;
/** Leaning round a corner as far as it goes: metres to the side at the height of the head, degrees the view tilts. */
export const LEAN = { out: 0.35, roll: 12 };

/** What the body under the camera is doing, supplied by the player's controller or a person. */
export interface Carrier {
  /** Point on the ground under the body. */
  position: Vector3;
  /** Metres per second over the ground. */
  speed: number;
  /** Where the holder wants to look: radians, clockwise from north, and up. */
  heading: number;
  pitch: number;
  /** 0 standing .. 1 fully crouched. */
  crouch: number;
  onGround: boolean;
  /** 0 calm .. 1 terrified or exhausted: stronger breathing and tremor. */
  stress: number;
  /** 0 smooth floor .. 1 forest floor; 0.5 if not given. */
  rough?: number;
  /** -1 .. 1: the upper body leans out to the left or to the right, as far as LEAN says. */
  lean?: number;
  /** Where a whole body, if one is worn, really carries the lens: replaces height, forward, right and the way out to the side. */
  at?: Vector3 | null;
}

const DEG = Math.PI / 180;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** A camera held by a body that walks, breathes, tires and gets knocked about. */
export class BodyMotion {
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  /** 0 to 1: the player's camera-shake setting. The game world keeps moving; only the shaking is reduced. */
  shake = 1;
  /** Counts footsteps; `stepped` is true on the picture in which a foot lands. */
  steps = 0;
  stepped = false;
  /** Handling noise for the microphone, 0..1. */
  handling = 0;
  spec: HoldSpec;
  private rng: Random;
  private yaw: Spring;
  private tilt: Spring;
  private roll = new Spring(7, 0.8);
  private jolt = [new Spring(34, 0.34), new Spring(30, 0.36), new Spring(27, 0.36)];
  private knock = [new Spring(24, 0.32), new Spring(28, 0.3), new Spring(26, 0.32)];
  private height = new Spring(16, 0.9);
  private drift: Drift[];
  private hands: Tremble[];
  private phase = 0;
  private breathPhase = 0;
  private pace = 0;
  private winded = 0;
  private reframeAt = 1;
  private aimOff = [0, 0];
  private aimOffS = [new Spring(5, 0.9), new Spring(5, 0.9)];
  private started = false;

  constructor(spec: HoldSpec, seed = 1) {
    this.spec = spec;
    this.rng = new Random(seed * 7 + 3);
    this.yaw = new Spring(spec.aim[0], spec.aim[1]);
    this.tilt = new Spring(spec.aim[0], spec.aim[1]);
    this.drift = [3, 4].map((i) => new Drift(0.35, this.rng.fork('d' + i)));
    this.hands = [0, 1, 2].map((i) => new Tremble(this.rng.fork('h' + i)));
  }

  /** The next step starts looking where the carrier looks: after a hard cut. */
  restart(): void { this.started = false; }
  /** Where the lens points without shake: a moment behind where its carrier looks. Radians. */
  get heading(): number { return this.yaw.x; }

  /** A shove: gunshot, landing, collision. Degrees per second for tilt, pan, roll. */
  hit(tilt: number, pan = 0, roll = 0): void {
    this.knock[0].kick(tilt * DEG * 12);
    this.knock[1].kick(pan * DEG * 12);
    this.knock[2].kick(roll * DEG * 12);
    this.handling = Math.min(1, this.handling + (Math.abs(tilt) + Math.abs(pan) + Math.abs(roll)) * 0.06);
  }

  step(dt: number, c: Carrier): void {
    const s = this.spec, k = this.shake, r = this.rng;
    if (!this.started) { this.yaw.jump(c.heading); this.tilt.jump(c.pitch); this.height.jump(1); this.started = true; }
    // Never take the long way round.
    const turn = Math.PI * 2;
    if (Math.abs(c.heading - this.yaw.x) > Math.PI) this.yaw.x += Math.round((c.heading - this.yaw.x) / turn) * turn;

    // --- legs
    this.stepped = false;
    const moving = c.onGround ? c.speed : 0;
    this.pace += (moving - this.pace) * (1 - Math.exp(-dt * 7));
    const running = Math.min(1, Math.max(0, (this.pace - 1.9) / 2.6));
    const amount = Math.min(1, this.pace / 1.35) * (1 + running * (s.runs - 1));
    if (this.pace > 0.25) {
      const was = Math.floor(this.phase);
      this.phase += dt * (1.15 + 0.52 * Math.min(this.pace, 5.5) - 0.045 * Math.min(this.pace, 5.5) ** 2);
      if (Math.floor(this.phase) !== was) {
        this.stepped = true;
        this.steps++;
        const side = this.steps % 2 ? 1 : -1, hard = amount * (0.75 + 0.5 * r.next());
        this.jolt[0].kick(-s.bob[2] * DEG * 17 * hard);
        this.jolt[1].kick(side * s.bob[4] * DEG * 9 * hard * (0.5 + r.next()));
        this.jolt[2].kick(side * s.bob[3] * DEG * 9 * hard);
        this.handling = Math.min(1, this.handling + 0.05 + 0.25 * running);
      }
    }
    // --- lungs
    this.winded += ((running > 0.2 ? 1 : c.stress * 0.8) - this.winded) * (1 - Math.exp(-dt / (running > 0.2 ? 5 : 11)));
    this.breathPhase += dt * (0.24 + 0.42 * this.winded);
    const breath = Math.sin(this.breathPhase * turn) * s.breath * (1 + 2.6 * this.winded);
    // --- the person's own small corrections
    if ((this.reframeAt -= dt) <= 0) {
      this.reframeAt = s.reframe[1] * (0.4 + 1.2 * r.next());
      this.aimOff = [r.bell(s.reframe[0]) * 0.8, r.bell(s.reframe[0]) * 0.5];
    }
    const off0 = this.aimOffS[0].step(this.aimOff[0], dt), off1 = this.aimOffS[1].step(this.aimOff[1], dt);

    const p = this.phase * turn, half = p / 2, d = this.drift.map((q) => q.step(dt));
    const panRate = this.yaw.v, w = Math.min(1, this.pace / 1.35), ground = 0.42 + 0.58 * (c.rough ?? 0.5), nerves = 1 + 0.5 * this.winded + 0.7 * c.stress + 0.5 * running + Math.min(1.5, Math.abs(panRate) * 1.2);
    const t = this.hands.map((q, i) => q.step(dt, (s.still.A[i] + (s.walking.A[i] * ground - s.still.A[i]) * w) * nerves, s.still.lo[i] + (s.walking.lo[i] - s.still.lo[i]) * w, s.still.hi[i] + (s.walking.hi[i] - s.still.hi[i]) * w));
    const yaw = this.yaw.step(c.heading, dt), tilt = this.tilt.step(c.pitch, dt), roll = this.roll.step(-Math.max(-2.5, Math.min(2.5, panRate)) * s.lean, dt);
    const J = this.jolt.map((q) => q.step(0, dt)), K = this.knock.map((q) => q.step(0, dt));
    const a = yaw + k * ((t[0] + off0) * DEG + J[1] + Math.sin(half + 0.6) * s.bob[4] * amount * DEG) + K[1] * (0.35 + 0.65 * k);
    const b = tilt + k * ((t[1] + off1 + breath) * DEG + J[0] + Math.sin(p - 0.9) * s.bob[2] * 0.45 * amount * DEG) + K[0] * (0.35 + 0.65 * k);
    const e = k * ((t[2] + roll) * DEG + J[2] + Math.sin(half) * s.bob[3] * amount * DEG) + K[2] * k - (c.lean ?? 0) * LEAN.roll * DEG;
    this.quaternion.setFromAxisAngle(Y, -a).multiply(q0.setFromAxisAngle(X, b)).multiply(q0.setFromAxisAngle(Z, e));

    const tall = this.height.step(1 - 0.42 * c.crouch, dt);
    const out = c.lean ?? 0, rise = k * (Math.abs(Math.sin(p / 2 + 0.25)) - 0.6) * 2 * s.bob[0] * amount + k * breath * 0.012 + d[0] * 0.004 * k, sway = k * (Math.sin(half) * s.bob[1] * amount + d[1] * 0.006);
    const up = s.height * tall + rise - 0.05 * out * out, side = s.right + sway + out * LEAN.out;
    // The arm trails behind a fast pan, so the lens swings round the body instead of spinning on the spot.
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), reach = s.forward * (1 - 0.35 * Math.max(0, Math.sin(-tilt)));
    if (c.at) this.position.set(c.at.x - fz * sway, c.at.y + rise, c.at.z + fx * sway);
    else this.position.set(c.position.x + fx * reach - fz * side, c.position.y + up + Math.sin(tilt) * s.forward * 0.5, c.position.z + fz * reach + fx * side);
    this.handling *= Math.exp(-dt * 5);
    this.handling = Math.min(1, Math.max(this.handling, Math.abs(panRate) * 0.05));
  }
}
const q0 = new Quaternion();

/** Bolted to a machine: takes its movement whole, adds what the bracket and the engine do. */
export class MountMotion {
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  shake = 1;
  handling = 0;
  /** Bracket: natural frequency in Hz and damping; engine buzz in degrees at full load. */
  hz: number;
  buzz: number;
  private s: Spring[];
  private rng: Random;
  private vel = new Vector3();
  private last = new Vector3();
  private phase = 0;
  private started = false;
  private road: Drift[];
  constructor(hz = 13, buzz = 0.09, seed = 1) {
    this.hz = hz;
    this.buzz = buzz;
    this.rng = new Random(seed * 13 + 1);
    this.s = [0, 1, 2].map((i) => new Spring(hz * 2 * Math.PI * (1 + 0.23 * i), 0.09));
    this.road = [0, 1, 2].map((i) => new Drift(11, this.rng.fork(i)));
  }
  /** `position`/`rotation`: the bracket in the world. `rpm` and `load` (0..1) from the engine, `rough` from the road. */
  step(dt: number, position: Vector3, rotation: Quaternion, rpm = 0, load = 0, rough = 0): void {
    if (!this.started) { this.last.copy(position); this.started = true; }
    const v = v0.copy(position).sub(this.last).divideScalar(dt);
    const acc = v1.copy(v).sub(this.vel).divideScalar(dt).applyQuaternion(q1.copy(rotation).invert());
    this.vel.copy(v);
    this.last.copy(position);
    if (acc.length() > 400) acc.setScalar(0); // moved by a cut, not by force
    const k = this.shake, w2 = this.s.map((q) => q.w * q.w);
    this.phase += (rpm / 60) * dt * Math.PI * 4; // two firings per turn: a four-cylinder
    const b = this.buzz * DEG * (0.35 + 0.65 * load) * Math.min(1.4, rpm / 4500 + 0.25), n = this.road.map((q) => q.step(dt) * rough * 0.12 * DEG);
    // The camera's weight bends the bracket: vertical g tilts it, sideways g rolls it.
    const tilt = this.s[0].step((-acc.y * 26) / w2[0] + n[0], dt), roll = this.s[1].step((acc.x * 20) / w2[1] + n[1], dt), pan = this.s[2].step((acc.x * 9) / w2[2] + n[2], dt);
    this.quaternion.copy(rotation)
      .multiply(q0.setFromAxisAngle(X, k * (tilt + b * Math.sin(this.phase))))
      .multiply(q0.setFromAxisAngle(Y, k * (pan + b * 0.5 * Math.sin(this.phase * 0.5 + 1))))
      .multiply(q0.setFromAxisAngle(Z, k * (roll + b * 0.7 * Math.sin(this.phase + 2))));
    this.position.copy(position);
    this.handling = Math.min(1, Math.abs(acc.y) * 0.012 + rough * 0.12 + load * 0.1);
  }
}
const v0 = new Vector3(), v1 = new Vector3(), q1 = new Quaternion();
