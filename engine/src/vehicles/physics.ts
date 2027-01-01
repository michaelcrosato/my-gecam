import type { Surface } from '../contract.ts';
import { type DriveSpec, G, type ShapeSpec, torqueCurve } from './spec.ts';

/** What a surface does to tyres: grip, how far they slide before they let go, rolling drag, bumps in metres, how loose it is. */
export interface Footing { mu: number; slip: number; drag: number; bump: number; loose: number }
export const FOOTING: Record<Surface, Footing> = {
  asphalt: { mu: 1, slip: 1, drag: 0.013, bump: 0.0007, loose: 0 }, concrete: { mu: 0.97, slip: 1, drag: 0.013, bump: 0.0015, loose: 0 }, tile: { mu: 0.75, slip: 1, drag: 0.013, bump: 0.0008, loose: 0 }, wood: { mu: 0.75, slip: 1.1, drag: 0.02, bump: 0.002, loose: 0 },
  metal: { mu: 0.68, slip: 1, drag: 0.013, bump: 0.0012, loose: 0 }, gravel: { mu: 0.6, slip: 2.1, drag: 0.045, bump: 0.007, loose: 1 }, dirt: { mu: 0.64, slip: 1.8, drag: 0.035, bump: 0.009, loose: 0.8 }, grass: { mu: 0.48, slip: 1.6, drag: 0.07, bump: 0.013, loose: 0.6 },
  leaves: { mu: 0.45, slip: 1.6, drag: 0.05, bump: 0.008, loose: 0.6 }, mud: { mu: 0.36, slip: 2.2, drag: 0.14, bump: 0.013, loose: 1 }, sand: { mu: 0.46, slip: 2.6, drag: 0.2, bump: 0.01, loose: 1 }, snow: { mu: 0.3, slip: 1.9, drag: 0.05, bump: 0.006, loose: 0.9 },
  ice: { mu: 0.13, slip: 1.1, drag: 0.012, bump: 0.001, loose: 0 }, water: { mu: 0.35, slip: 1.5, drag: 0.3, bump: 0.004, loose: 0.5 }, carpet: { mu: 0.8, slip: 1.2, drag: 0.03, bump: 0, loose: 0 }, glass: { mu: 0.5, slip: 1, drag: 0.013, bump: 0, loose: 0 }, cloth: { mu: 0.6, slip: 1.3, drag: 0.03, bump: 0, loose: 0 }, flesh: { mu: 0.6, slip: 1.3, drag: 0.05, bump: 0.01, loose: 0 },
};

export class Wheel {
  readonly x: number; readonly y: number; readonly z: number;
  readonly radius: number; readonly width: number;
  readonly front: boolean; readonly left: boolean;
  /** Share of the engine's pull, and turning inertia. */
  share = 0; inertia = 1;
  /** The ground under it, looked up once per step: a point and a normal. */
  hit = false; gx = 0; gy = 0; gz = 0; nx = 0; ny = 1; nz = 0; /** What that is, as the world has it: a floor that moves takes the car along (world/carry.ts). */ on: unknown = null;
  surface: Surface = 'asphalt'; foot: Footing = FOOTING.asphalt; mu = 1;
  /** Suspension travel from rest (up is positive), its absolute speed, load in N. */
  up = 0; vup = 0; w = 0; load = 0;
  /** Turning speed in rad/s, angle for the eye, steering angle in rad (right is positive). */
  spin = 0; turn = 0; steer = 0;
  /** Slips the rubber really feels, late by a fraction of a turn. 1 = where grip is best. */
  sx = 0; sy = 0; slide = 0; fx = 0; fy = 0;
  /** Contact point and sliding speed there, for marks, smoke and sound. */
  cx = 0; cy = 0; cz = 0; vs = 0;
  k = 0; c = 0; f0 = 0; bar = 0; kt = 0; mu0 = 1; mass = 20; brake = 0; rc = 0.1;
  /** How far the last step in the road pushed it, in metres: joints, kerbs. */
  knock = 0;
  constructor(x: number, y: number, z: number, radius: number, width: number, front: boolean) { this.x = x; this.y = y; this.z = z; this.radius = radius; this.width = width; this.front = front; this.left = x < 0; }
}

const RPM = 60 / (2 * Math.PI), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Shape of every tyre curve: rises steeply, peaks at 1, then lets go slowly to about 0.8. */
const C = 1.36, B = Math.tan(Math.PI / (2 * C));
export const tyre = (s: number): number => Math.sin(C * Math.atan(B * s));

/**
 * One vehicle as a rigid body on sprung wheels. Plain numbers, no allocation, any number of steps per second from 120 up.
 * Its own space: x right, y up, nose towards -z. `p` is the centre of mass.
 */
export class Chassis {
  readonly d: DriveSpec;
  readonly shape: ShapeSpec;
  readonly wheels: Wheel[] = [];
  readonly mass: number; readonly cg: number; readonly cz: number; readonly base: number; readonly track: number;
  /** Turning inertia about its own x, y, z. */
  readonly ix: number; readonly iy: number; readonly iz: number;
  px = 0; py = 0; pz = 0; qx = 0; qy = 0; qz = 0; qw = 1;
  vx = 0; vy = 0; vz = 0; wx = 0; wy = 0; wz = 0;
  /** Axes in the world: right, up, back. */
  rx = 1; ry = 0; rz = 0; ux = 0; uy = 1; uz = 0; bx = 0; by = 0; bz = 1;
  // ---- controls, 0..1, already shaped by the car
  throttle = 0; brake = 0; hand = 0; steer = 0;
  /** 0 raw .. 1 a skilled foot: keeps wheels just below locking and spinning. */
  care = 0;
  /** Nothing drives, nothing holds: engine dead. */
  dead = false;
  // ---- engine and gearbox
  gear = 1; engine = 80; locked = false; shifting = 0; pull = 0; boost = 0; cut = false;
  power = 1; /** Below 1 all gears are that much longer. */ tall = 1;
  /** Tyres hold a little more along than across. */
  readonly along: number;
  readonly curve: (rpm: number) => number;
  readonly maxTorque: number;
  private readonly flywheel: number; private readonly drag0: number; private readonly peak: number; private readonly kp = 0.115;
  /** Share of the air drag that somebody driving in front takes away. */
  tow = 0;
  /** Forward acceleration and sideways acceleration in m/s2 felt by the driver, smoothed. */
  ax = 0; ay = 0; az = 0;
  /** Forces pushed on from outside this step (wind, tests). */
  ox = 0; oy = 0; oz = 0;
  asleep = 0;
  private fx = 0; private fy = 0; private fz = 0; private tx = 0; private ty = 0; private tz = 0;

  constructor(d: DriveSpec, shape: ShapeSpec) {
    this.d = d; this.shape = shape;
    const w = shape.wheels, names = Object.keys(w), four = names.includes('fl');
    if (four) for (const k of ['fl', 'fr', 'rl', 'rr']) this.wheels.push(new Wheel(w[k][0], w[k][3], w[k][2], w[k][3], w[k][4], k[0] === 'f'));
    else for (const [k, s] of [['f', -1], ['f', 1], ['r', -1], ['r', 1]] as const) this.wheels.push(new Wheel(s * 0.22, w[k][3], w[k][2], w[k][3], w[k][4], k === 'f')); // a motorcycle balances on four narrow points
    const [fl, , rl] = this.wheels, m = d.mass;
    this.mass = m; this.cg = d.cg; this.base = rl.z - fl.z; this.track = Math.abs(fl.x) * 2;
    this.cz = fl.z * d.front + rl.z * (1 - d.front);
    const a = this.cz - fl.z, b = rl.z - this.cz, L = shape.size[2], W = shape.size[0];
    this.iy = m * (0.62 * a * b + 0.38 * ((L * L + W * W) / 12)); this.ix = this.iy * 0.94; this.iz = m * (W * W * 0.11 + 0.06) * (d.cg > 0.7 ? 1.25 : 1);
    this.along = d.bite; this.curve = torqueCurve(d); let top = 0; for (let r = 500; r < d.red; r += 100) top = Math.max(top, this.curve(r)); this.maxTorque = top;
    this.flywheel = d.electric ? 0.014 : d.bike ? 0.028 : 0.09 + d.nm * 0.00042 + (d.red < 3000 ? 1.1 : 0); this.drag0 = d.nm * 0.13; this.peak = (d.peakSlip * Math.PI) / 180;
    this.engine = d.idle / RPM;
    const spring = [0, 1].map((i) => { const load = m * (i ? 1 - d.front : d.front) * 0.5; return load * (2 * Math.PI * d.ride[i]) ** 2; }), t2 = this.track * this.track * 0.5, kr = (spring[0] + spring[1]) * t2, total = kr * (1.35 + Math.max(0, d.grip - 0.75) * 1.6), bars = [Math.max(0, (total * d.roll - spring[0] * t2) / t2), Math.max(0, (total * (1 - d.roll) - spring[1] * t2) / t2)];
    for (const q of this.wheels) {
      const i = q.front ? 0 : 1, load = m * (i ? 1 - d.front : d.front) * 0.5;
      q.f0 = load * G; q.k = spring[i]; q.c = 2 * d.damp * Math.sqrt(spring[i] * load); q.bar = bars[i] * 0.5; q.kt = q.f0 / 0.017; q.mass = Math.max(8, load * 0.1); q.mu0 = d.grip; q.rc = d.bike ? d.cg : q.front ? 0.07 : 0.14; // a motorcycle leans instead of rolling: the car shows it
      q.inertia = (d.tracks ? load * 0.14 : d.bike ? 5 : 0.6 * 17 * (q.radius / 0.3) ** 3) * q.radius * q.radius; const s = d.layout === 'awd' ? d.split ?? 0.4 : d.layout === 'fwd' ? 1 : 0; q.share = (q.front ? s : 1 - s) / 2;
    }
    this.axes();
  }

  get rpm(): number { return this.engine * RPM; }
  /** m/s along the nose. */
  get speed(): number { return -(this.vx * this.bx + this.vy * this.by + this.vz * this.bz); }
  /** m/s to the right of the nose. */
  get slip(): number { return this.vx * this.rx + this.vy * this.ry + this.vz * this.rz; }
  /** Turning rate to the right, rad/s. */
  get yaw(): number { return -(this.wx * this.ux + this.wy * this.uy + this.wz * this.uz); }
  get ratio(): number { const g = this.gear; const f = this.d.final * this.tall; return g > 0 ? this.d.gears[g - 1] * f : g < 0 ? -this.d.reverse * f : 0; }
  get grounded(): number { let n = 0; for (const q of this.wheels) if (q.load > 0) n++; return n; }

  axes(): void {
    const { qx: x, qy: y, qz: z, qw: w } = this;
    this.rx = 1 - 2 * (y * y + z * z); this.ry = 2 * (x * y + w * z); this.rz = 2 * (x * z - w * y);
    this.ux = 2 * (x * y - w * z); this.uy = 1 - 2 * (x * x + z * z); this.uz = 2 * (y * z + w * x);
    this.bx = 2 * (x * z + w * y); this.by = 2 * (y * z - w * x); this.bz = 1 - 2 * (x * x + y * y);
  }

  /** Puts it down at rest on a plane: a point on the ground, its normal, a heading in rad (clockwise from -z), a speed. */
  put(x: number, y: number, z: number, nx: number, ny: number, nz: number, heading: number, speed = 0): void {
    // Up along the normal, nose along the heading.
    let fx = Math.sin(heading), fy = 0, fz = -Math.cos(heading); const k = fx * nx + fy * ny + fz * nz; fx -= nx * k; fy -= ny * k; fz -= nz * k; const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    const rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx, bx = -fx, by = -fy, bz = -fz; // columns: right, up, back
    const tr = rx + ny + bz; let qw, qx, qy, qz;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; qw = s / 4; qx = (nz - by) / s; qy = (bx - rz) / s; qz = (ry - nx) / s; } else if (rx > ny && rx > bz) { const s = Math.sqrt(1 + rx - ny - bz) * 2; qw = (nz - by) / s; qx = s / 4; qy = (nx + ry) / s; qz = (bx + rz) / s; } else if (ny > bz) { const s = Math.sqrt(1 + ny - rx - bz) * 2; qw = (bx - rz) / s; qx = (nx + ry) / s; qy = s / 4; qz = (by + nz) / s; } else { const s = Math.sqrt(1 + bz - rx - ny) * 2; qw = (ry - nx) / s; qx = (bx + rz) / s; qy = (by + nz) / s; qz = s / 4; }
    this.qx = qx; this.qy = qy; this.qz = qz; this.qw = qw; this.axes();
    const h = this.cg - 0.017;
    this.px = x + nx * h + bx * this.cz; this.py = y + ny * h + by * this.cz; this.pz = z + nz * h + bz * this.cz;
    this.vx = fx * speed; this.vy = fy * speed; this.vz = fz * speed; this.wx = this.wy = this.wz = 0; this.asleep = 0; this.ax = this.ay = this.az = 0;
    for (const q of this.wheels) { q.hit = false; q.knock = 0; q.up = 0; q.vup = 0; q.w = 0; q.sx = q.sy = 0; q.spin = speed / q.radius; q.load = q.f0; q.slide = 0; q.vs = 0; q.steer = 0; }
    this.shifting = 0; this.cut = false;
    if (speed > 1) { const g = this.d.gears; let i = g.length; while (i > 1 && (speed / this.wheels[2].radius) * g[i - 1] * this.d.final * this.tall * RPM < this.d.red * 0.42) i--; this.gear = i; this.engine = Math.max(this.d.idle / RPM, (speed / this.wheels[2].radius) * this.ratio); this.locked = true; } else { this.gear = 1; this.engine = this.d.idle / RPM; this.locked = false; }
  }

  /** The model's origin (on the ground, between the axles) in the world. */
  originInto(o: { x: number; y: number; z: number }): void { o.x = this.px - this.ux * this.cg - this.bx * this.cz; o.y = this.py - this.uy * this.cg - this.by * this.cz; o.z = this.pz - this.uz * this.cg - this.bz * this.cz; }

  /** A push of J (N s) at a point in the world. */
  kick(jx: number, jy: number, jz: number, x: number, y: number, z: number): void {
    const im = 1 / this.mass; this.vx += jx * im; this.vy += jy * im; this.vz += jz * im;
    const ax = x - this.px, ay = y - this.py, az = z - this.pz; this.twist(ay * jz - az * jy, az * jx - ax * jz, ax * jy - ay * jx); this.asleep = 0;
  }
  /** The road it stands on, as a direction: what is up for a car on a banked track. */
  readonly road = { x: 0, y: 1, z: 0 }; private hop = 9;
  /**
   * True while it stands on its wheels, or has only just hopped off the ground. Blows then push it along the road and turn it round, but do not
   * lever it over: on a banked track every nudge would end on the roof otherwise. Once it lies badly, anything goes.
   */
  get stands(): boolean { const g = this.road; return this.hop < 0.6 && this.ux * g.x + this.uy * g.y + this.uz * g.z > 0.72; }
  /** Called once per step, after the wheels have found the ground. */
  feelRoad(dt: number): void { let n = 0, x = 0, y = 0, z = 0; for (const q of this.wheels) if (q.hit && q.load > 0) { x += q.nx; y += q.ny; z += q.nz; n++; } if (n >= 2) { const l = Math.hypot(x, y, z) || 1; this.road.x = x / l; this.road.y = y / l; this.road.z = z / l; this.hop = 0; } else this.hop += dt; }
  /** Adds turning from an angular push in world axes. */
  private twist(tx: number, ty: number, tz: number): void {
    const a = (tx * this.rx + ty * this.ry + tz * this.rz) / this.ix, b = (tx * this.ux + ty * this.uy + tz * this.uz) / this.iy, c = (tx * this.bx + ty * this.by + tz * this.bz) / this.iz;
    this.wx += this.rx * a + this.ux * b + this.bx * c; this.wy += this.ry * a + this.uy * b + this.by * c; this.wz += this.rz * a + this.uz * b + this.bz * c;
  }
  /** 1 / (effective mass) against a push along n at a point. */
  yields(nx: number, ny: number, nz: number, x: number, y: number, z: number): number {
    const ax = x - this.px, ay = y - this.py, az = z - this.pz, tx = ay * nz - az * ny, ty = az * nx - ax * nz, tz = ax * ny - ay * nx;
    const a = tx * this.rx + ty * this.ry + tz * this.rz, b = tx * this.ux + ty * this.uy + tz * this.uz, c = tx * this.bx + ty * this.by + tz * this.bz;
    return 1 / this.mass + (a * a) / this.ix + (b * b) / this.iy + (c * c) / this.iz;
  }

  private push(fx: number, fy: number, fz: number, x: number, y: number, z: number): void {
    this.fx += fx; this.fy += fy; this.fz += fz; const ax = x - this.px, ay = y - this.py, az = z - this.pz;
    this.tx += ay * fz - az * fy; this.ty += az * fx - ax * fz; this.tz += ax * fy - ay * fx;
  }

  /** Moves on by h seconds (1/240 or so). The ground under the wheels must be up to date. */
  step(h: number, wet: number): void {
    this.axes(); if (this.shifting > 0) this.shifting = Math.max(0, this.shifting - h);
    const { d, mass: m, rx, ry, rz, ux, uy, uz, bx, by, bz } = this, W = this.wheels;
    this.fx = this.ox; this.fy = this.oy - m * G; this.fz = this.oz; this.tx = this.ty = this.tz = 0;
    // ---- gearbox and clutch: how much reaches the wheels
    const ratio = this.shifting > 0 ? 0 : this.ratio; let mean = 0; for (const q of W) mean += q.spin * q.share; const gearside = mean * ratio, idle = d.idle / RPM;
    const rpm = this.engine * RPM, red = d.red;
    this.boost += ((d.turbo ? clamp((rpm / d.nmAt - 0.35) * 1.6, 0, 1) * this.pull : 1) - this.boost) * Math.min(1, h / Math.max(0.02, d.turbo));
    if (rpm > red * 1.03) this.cut = true; else if (rpm < red * 0.99) this.cut = false;
    const fric = this.drag0 * (0.35 + 0.65 * (rpm / red)), blow = d.turbo ? 0.66 + 0.34 * this.boost : 1; let te = this.dead ? -fric * 1.5 : this.cut ? -fric : this.pull * (this.curve(rpm) * blow * this.power + fric) - fric;
    if (!this.dead && rpm < d.idle) te += Math.min(d.nm * 0.6, (d.idle - rpm) * d.nm * 0.004);
    let drive = 0, lump = 0;
    if (d.electric) { // no clutch, no idling: the motor hangs on the wheels for good, stands when they stand, and holds them when they want to be faster than it
      this.engine = Math.abs(gearside); drive = ((this.dead ? 0 : this.pull * this.curve(rpm) * this.power) - (fric + clamp((rpm - red) * 0.02, 0, 1.2) * d.nm) * clamp(gearside / 4, -1, 1)) * ratio; lump = this.flywheel * ratio * ratio; this.locked = true;
    } else if (ratio === 0) { // clutch open: the engine is on its own, or the driver matches it to the next gear
      if (this.shifting > 0 && this.gear !== 0) { const want = clamp(Math.abs(mean * this.ratio), idle, (red * 1.02) / RPM); this.engine += (want - this.engine) * Math.min(1, (h / Math.max(0.03, d.shift)) * 5); } else this.engine = Math.max(this.dead ? 0 : idle * 0.6, this.engine + (h * te) / this.flywheel);
      this.locked = false;
    } else if (d.auto) { // fluid coupling: multiplies at a standstill, nearly stiff when rolling
      const stall = (d.idle + (d.nmAt * 0.95 - d.idle) * 0.9) / RPM, k = this.maxTorque / (stall * stall), sr = clamp(gearside / Math.max(this.engine, 1), -0.5, 1.6);
      const hold = sr < 1 ? 1 - Math.max(0, sr) ** 7 : -Math.min(1, (sr - 1) * 9), tc = k * this.engine * this.engine * hold * (sr >= 1 ? 0.6 : 1), gain = sr < 0.86 ? 2.05 - 1.05 * (Math.max(0, sr) / 0.86) : 1;
      this.engine = Math.max(this.dead ? 0 : idle * 0.55, this.engine + (h * (te - tc)) / (this.flywheel + 0.09)); drive = tc * gain * ratio; this.locked = sr > 0.9;
    } else if (this.locked) {
      this.engine = Math.max(0, gearside); drive = te * ratio; lump = (this.flywheel) * ratio * ratio;
      if (this.engine < idle * 0.92) { this.locked = false; this.engine = idle; }
    } else { // the left foot: lets the clutch bite as the engine offers torque
      const bite = idle * 1.05, full = ((d.grip > 1.2 ? 0.76 : 0.52) * red * (0.4 + 0.6 * this.pull)) / RPM, x = clamp((this.engine - bite) / Math.max(8, full - bite), 0, 1.1), tc = this.pull > 0.02 || gearside > idle ? this.maxTorque * 1.3 * x * x * Math.sqrt(x) : 0;
      const s = gearside > this.engine ? -Math.min(this.maxTorque * 0.8, (gearside - this.engine) * 4) : tc;
      this.engine = Math.max(this.dead ? 0 : idle * 0.6, this.engine + (h * (te - s)) / this.flywheel); drive = s * ratio;
      if (gearside > idle * 0.95 && this.engine - gearside < 6) { this.locked = true; this.engine = gearside; }
    }
    if (drive * this.gear > 0) drive *= d.auto && !d.electric ? 0.83 : 0.94; // oil and gears take their share
    // ---- wheels
    const stopF = (d.brakes * m * G * d.bias) / 2, stopR = (d.brakes * m * G * (1 - d.bias)) / 2;
    for (let i = 0; i < 4; i++) {
      const q = W[i], ox = q.x, oy = q.y + q.up - this.cg, oz = q.z - this.cz, wx = rx * ox + ux * oy + bx * oz, wy = ry * ox + uy * oy + by * oz, wz = rz * ox + uz * oy + bz * oz, hx = this.px + wx, hy = this.py + wy, hz = this.pz + wz;
      const vx = this.vx + this.wy * wz - this.wz * wy, vy = this.vy + this.wz * wx - this.wx * wz, vz = this.vz + this.wx * wy - this.wy * wx, vb = vx * ux + vy * uy + vz * uz;
      q.vup = q.w - vb;
      const nu = q.nx * ux + q.ny * uy + q.nz * uz; let load = 0, dist = 1e9; const on = q.hit && nu > 0.25;
      if (on) {
        dist = ((hx - q.gx) * q.nx + (hy - q.gy) * q.ny + (hz - q.gz) * q.nz) / nu; const b = q.foot.bump;
        if (b > 0) dist -= b * (Math.sin(hx * 5.3 + hz * 2.1) + Math.sin(hx * -2.9 + hz * 6.7) + 2.2 * Math.sin(hx * 1.3 + hz * 1.7 + 1) + 2.2 * Math.sin(hx * -0.9 + hz * 1.1 + 4));
        const give = q.radius - dist; if (give > 0) { const vn = vx * q.nx + vy * q.ny + vz * q.nz + q.vup * nu; load = Math.min(q.f0 * 9, Math.max(0, q.kt * give - q.f0 * 0.09 * vn)); }
      }
      const other = W[i ^ 1], T = d.travel; let spring = q.f0 + q.k * q.up + q.bar * (q.up - other.up) + (q.vup > 0 ? q.c * 0.75 : q.c * 1.25) * clamp(q.vup, -2.5, 2.5);
      if (q.up > T) spring += q.k * 9 * (q.up - T) + q.c * 0.8 * Math.max(0, q.vup); if (spring < 0) spring = 0; if (q.up < -T) spring = q.k * 6 * (q.up + T);
      q.w += (h * (load * nu - spring)) / q.mass; q.up = clamp(q.up + (q.w - vb) * h, -T * 1.6, T * 1.9);
      this.push(ux * spring, uy * spring, uz * spring, hx, hy, hz);
      q.load = load; q.slide = 0; q.vs = 0; q.fx = q.fy = 0;
      const steerFriction = q.front ? stopF : stopR; let hold = this.brake * steerFriction * q.radius, torque = drive * q.share; const inertia = q.inertia + lump * q.share;
      // Left and right of an axle, coupled a little: sports cars more.
      if (q.share > 0) { const cap = (d.grip > 0.9 ? 0.4 : 0.1) * Math.abs(torque) + 25; torque += clamp((other.spin - q.spin) * 45, -cap, cap); }
      if (load > 0) {
        const cx = hx - ux * dist, cy = hy - uy * dist, cz = hz - uz * dist, ax = cx - this.px, ay = cy - this.py, az = cz - this.pz;
        const px = this.vx + this.wy * az - this.wz * ay, py = this.vy + this.wz * ax - this.wx * az, pz = this.vz + this.wx * ay - this.wy * ax;
        const cs = Math.cos(q.steer), sn = Math.sin(q.steer); let fx = -bx * cs + rx * sn, fy = -by * cs + ry * sn, fz = -bz * cs + rz * sn; const k = fx * q.nx + fy * q.ny + fz * q.nz; fx -= q.nx * k; fy -= q.ny * k; fz -= q.nz * k; const l = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz); fx *= l; fy *= l; fz *= l;
        const sx = fy * q.nz - fz * q.ny, sy = fz * q.nx - fx * q.nz, sz = fx * q.ny - fy * q.nx, Vx = px * fx + py * fy + pz * fz, Vy = px * sx + py * sy + pz * sz, aV = Math.abs(Vx), slow = aV < 2 ? 2 : aV;
        const f = q.foot, wetness = f.loose ? 1 - 0.12 * wet : 1 - 0.27 * wet - (wet > 0.6 && aV > 28 ? Math.min(0.3, (aV - 28) * 0.012) : 0), over = load / q.f0, mu = q.mu0 * q.mu * f.mu * wetness * (over > 1 ? 1 - 0.13 * (over - 1) / (1 + 0.35 * (over - 1)) : 1 + 0.07 * (1 - over));
        const kx = this.kp * f.slip, ky = this.peak * f.slip, top = mu * load, topX = top * this.along;
        if (this.care > 0) { // a good foot feels the wheel
          const room = topX * q.radius * Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, (q.sy / ky) ** 2 * 0.8))), over1 = Math.max(0, Math.abs(q.sx / kx) - 1), ease = Math.max(0.05, 1 - over1 * 0.7);
          if (hold > room * 0.97 * ease) hold += (room * 0.97 * ease - hold) * this.care; const spinRoom = room * (ease * this.care + (1 - this.care) * 1.7); if (Math.abs(torque) > spinRoom) torque += (Math.sign(torque) * spinRoom - torque) * Math.min(1, this.care * 1.6);
        }
        const lagX = 1 - Math.exp((-(aV + 1.5) * h) / 0.16), lagY = 1 - Math.exp((-(aV + 1.2) * h) / 0.42), tx = clamp((q.spin * q.radius - Vx) / slow, -3, 3), ty = clamp(-Vy / slow, -3, 3);
        q.sx += (tx - q.sx) * lagX; q.sy += (ty - q.sy) * lagY;
        const ex = q.sx / kx, ey = q.sy / ky, s = Math.sqrt(ex * ex + ey * ey), F = s > 1e-5 ? (top * (f.loose && s > 1 ? 1 : tyre(s))) / s : top * B * C; const Fx = F * ex * this.along, Fy = F * ey;
        // The wheel's own turning is solved together with its grip, so nothing rings at any speed.
        const stiff = ((topX * B * C) / kx) * lagX * q.radius * q.radius / slow; q.spin += (h * (torque - Fx * q.radius)) / (inertia + h * stiff);
        const grab = (h * (hold + (q.front ? 0 : this.hand * top * q.radius * 1.7) )) / inertia; if (Math.abs(q.spin) <= grab) q.spin = 0; else q.spin -= Math.sign(q.spin) * grab;
        const roll = f.drag * (d.tracks ? 2.8 : 1) * load * (1 + aV * 0.004) * clamp(Vx * 2, -1, 1);
        const lift = q.rc, X = fx * (Fx - roll) + sx * Fy, Y = fy * (Fx - roll) + sy * Fy, Z = fz * (Fx - roll) + sz * Fy, side = load * nu; // what the spring does not carry goes straight into the body
        this.push(X + q.nx * load - ux * side, Y + q.ny * load - uy * side, Z + q.nz * load - uz * side, cx + ux * lift, cy + uy * lift, cz + uz * lift);
        q.fx = Fx; q.fy = Fy; q.slide = s; q.cx = cx; q.cy = cy; q.cz = cz; q.vs = Math.hypot(q.spin * q.radius - Vx, Vy);
      } else {
        q.sx *= 0.98; q.sy *= 0.98; q.spin += (h * torque) / inertia; const grab = (h * (hold + (q.front ? 0 : this.hand * q.f0 * q.radius) + 2)) / inertia; if (Math.abs(q.spin) <= grab) q.spin = 0; else q.spin -= Math.sign(q.spin) * grab;
      }
      q.turn += q.spin * h;
    }
    // ---- air
    const v2 = this.vx * this.vx + this.vy * this.vy + this.vz * this.vz, v = Math.sqrt(v2), dragF = 0.6 * d.cda * (1 - this.tow) * v; this.fx -= this.vx * dragF; this.fy -= this.vy * dragF; this.fz -= this.vz * dragF;
    if (d.lift[0] || d.lift[1]) { const s = this.speed, q = 0.6 * s * s, [fl, , rl] = W, za = fl.z - this.cz, zb = rl.z - this.cz, a = q * d.lift[0], b = q * d.lift[1]; this.push(ux * a, uy * a, uz * a, this.px + bx * za, this.py + by * za, this.pz + bz * za); this.push(ux * b, uy * b, uz * b, this.px + bx * zb, this.py + by * zb, this.pz + bz * zb); }
    // ---- move
    const im = h / m, gx = this.fx * im, gy = this.fy * im, gz = this.fz * im; this.vx += gx; this.vy += gy; this.vz += gz;
    this.twist(this.tx * h, this.ty * h, this.tz * h); const calm = 1 - 0.12 * h; this.wx *= calm; this.wy *= calm; this.wz *= calm;
    this.px += this.vx * h; this.py += this.vy * h; this.pz += this.vz * h;
    const e = h / 2, { qx, qy, qz, qw, wx, wy, wz } = this; let a = qx + e * (wx * qw + wy * qz - wz * qy), b = qy + e * (wy * qw + wz * qx - wx * qz), c = qz + e * (wz * qw + wx * qy - wy * qx), w = qw - e * (wx * qx + wy * qy + wz * qz); const l = 1 / Math.sqrt(a * a + b * b + c * c + w * w); this.qx = a * l; this.qy = b * l; this.qz = c * l; this.qw = w * l;
    // What the driver feels, without gravity.
    const n = Math.min(1, h * 12), fxw = gx / h, fyw = gy / h + G, fzw = gz / h; this.ax += (-(fxw * bx + fyw * by + fzw * bz) - this.ax) * n; this.ay += (fxw * rx + fyw * ry + fzw * rz - this.ay) * n; this.az += (fxw * ux + fyw * uy + fzw * uz - this.az) * n;
  }
}
