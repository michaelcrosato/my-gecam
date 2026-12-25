import { Quaternion, Vector3 } from 'three/webgpu';
import { type Air, flatLand, type Sample, stillAir } from './flight-air.ts';
import type { RotorSpec } from './flight-types.ts';
import { met } from './flight-easy.ts';
import { type Floor, type Knock, Leg, PARTS, type Sticks, wrap } from './flight.ts';

const RAD = Math.PI / 180, G = 9.81, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/**
 * How a helicopter moves: one disc that carries it, tilts and drags it along, a tail rotor against the twist, and a turbine that keeps the
 * rotor at its speed. Hover costs most, flying forward gives lift for nothing, sinking into its own downwash is a trap, and when the
 * engine stops the air turns the rotor on the way down, once.
 * Same axes and readings as `Flight`: x right, y up, z back.
 */
export class HeliFlight {
  readonly spec: RotorSpec;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly quaternion = new Quaternion();
  readonly spin = new Vector3();
  readonly legs: Leg[];
  readonly sticks: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0, brake: 0, flaps: 0, boost: false, wheels: true };
  /** 'gentle' keeps the attitude, hovers by itself when the stick is let go and holds its height; 'expert' is the bare machine. */
  assist: 'gentle' | 'expert' = 'gentle';
  fuel: [number, number];
  thirst = 1;
  load: number;
  ice = 0;
  damage = 0;
  wrecked = false;
  readonly wings: [number, number] = [1, 1];
  readonly knocks: Knock[] = [];
  readonly surfaces = { aileron: 0, elevator: 0, rudder: 0, flaps: 0, wheels: 1 };
  readonly now = { cas: 0, tas: 0, ground: 0, mach: 0, height: 0, sink: 0, bank: 0, pitch: 0, heading: 0, track: 0, alpha: 0, beta: 0, ball: 0, gee: 1, turn: 0, loose: 0, buffet: 0, time: 0 };
  readonly air: Air;
  readonly sample: Sample = stillAir();
  onGround = false;
  aloft = 0;
  ground: (x: number, z: number, from: number) => Floor;
  open: (x: number, y: number, z: number) => boolean = () => false; woods: (x: number, z: number) => number = () => 0;
  shoes: 'wheels' | 'skis' = 'wheels';
  wetness = 0;
  /** Rotor: share of its normal speed, thrust as a share of the weight, power used as a share of what the turbine has. */
  rotor = 1;
  lift = 0;
  power = 0;
  /** The machine that turns it, in the shape other aircraft have. */
  readonly engines = [{ spec: { kind: 'turbine' as const, at: [0, 1, 0.8] as [number, number, number], max: 1, rpm: 100, idle: 62, turn: 1 as const, burn: 0 }, rpm: 100, on: true, health: 1, choke: 0, heat: false, thrust: 0, torque: 0, slip: 0, flow: 0, oil: 70, pressure: 0.8, rough: 0, starter: false, lit: 0, get running(): boolean { return this.on && this.health > 0.02 && this.rpm > 30; }, warm(): void { this.rpm = 62; this.oil = 70; this.pressure = 0.7; } }];
  private vi = 8;
  private tilt = [0, 0];
  private collective = 0;
  private land = flatLand();
  private under: Floor = { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' };
  private corners: { part: string; x: number; y: number; z: number; hit: boolean }[];
  private rise = -99; private deck = -99; private tick = 0;
  private hold = { yaw: 0, keep: false, height: 0, level: false, x: 0, z: 0, here: false, trim: 0 };
  private rock = 0;
  private ux = 0; private uz = 0;
  private felt = 1;

  constructor(spec: RotorSpec, air: Air, ground: (x: number, z: number, from: number) => Floor) {
    this.spec = spec; this.air = air; this.ground = ground; this.fuel = [spec.fuel * 0.4, spec.fuel * 0.4]; this.load = spec.load;
    this.legs = spec.feet.map((at, i) => new Leg({ at, radius: 0.02, travel: 0.22, spring: spec.spring, damp: spec.damp, brake: 1, steer: 0, rebound: 1, node: 'skid_' + i }));
    this.corners = Object.entries(spec.corners).map(([part, [x, y, z]]) => ({ part, x, y, z, hit: false }));
  }
  get mass(): number { return this.spec.empty + this.fuel[0] + this.fuel[1] + this.load + this.ice * 180; }
  get tailwheel(): boolean { return false; }
  get stallAngle(): number { return 9; }
  /** Collective that would just carry it here, 0..1. */
  private get carry(): number { return clamp(0.27 * (1 - 0.55 * clamp(this.now.tas / 45, 0, 1)) * Math.sqrt(this.mass / (this.spec.empty + this.spec.fuel + this.spec.load)) * (1.225 / this.sample.density) ** 0.6, 0.06, 0.9); }

  place(x: number, y: number, z: number, heading: number, speed = 0, floor?: Floor): void {
    this.quaternion.setFromAxisAngle(UP, -heading * RAD); this.spin.set(0, 0, 0); this.knocks.length = 0; this.hold.keep = this.hold.here = this.hold.level = false; const e = this.engines[0]; e.warm();
    if (speed > 1 || (!floor && speed >= 0)) { this.position.set(x, y, z); this.velocity.set(Math.sin(heading * RAD) * speed, 0, -Math.cos(heading * RAD) * speed); this.rotor = 1; e.rpm = 100; this.sticks.throttle = 0.5; this.collective = 0.5; this.onGround = false; this.aloft = 10; this.hold.height = y; this.hold.level = true; }
    else { const low = -this.spec.feet[0][1]; if (floor) this.quaternion.premultiply(q1.setFromUnitVectors(UP, v1.set(floor.normal.x, floor.normal.y, floor.normal.z))); this.position.set(x, y + low - 0.05, z); this.velocity.set(0, 0, 0); this.rotor = 0.62; this.sticks.throttle = 0; this.collective = 0; this.onGround = true; this.aloft = 0; }
    for (const l of this.legs) { l.dx = l.dy = 0; } this.hold.yaw = heading * RAD; this.air.at(x, y, z, 30, this.land, this.sample); this.under = floor ?? this.ground(x, z, y + 2); this.read(1 / 60);
  }

  step(dt: number): void {
    const p = this.position, n = this.now, N = 4, h = dt / N; n.time += dt; this.knocks.length = 0;
    this.under = this.ground(p.x, p.z, p.y + 2); this.ux = p.x; this.uz = p.z; if (p.y - this.under.y < 9) for (const l of this.legs) { v1.set(...l.spec.at).applyQuaternion(this.quaternion).add(p); l.floor = this.ground(v1.x, v1.z, v1.y + 1.4); l.fx = v1.x; l.fz = v1.z; } else for (const l of this.legs) { l.floor = this.under; l.fx = p.x; l.fz = p.z; }
    this.air.terrain(p.x, p.z, this.land); const a = this.air.at(p.x, p.y, p.z, p.y - this.under.y, this.land, this.sample);
    // For hands that are no pilot's: how fast it has to climb to stay clear of the land in front, with room and with next to none.
    if (this.assist !== 'gentle' || this.sticks.steady) this.rise = this.deck = -99; else if (this.tick++ % 6 === 0) { const v = this.velocity; this.rise = this.deck = -99; if (n.ground > 1) for (const t of [0.8, 1.7, 3, 4.6, 6.5, 9, 13]) { const far = t + this.spec.rotor.radius / n.ground, y = met(this, p.x + v.x * far, p.z + v.z * far) - p.y; // the blades get there first
 this.rise = Math.max(this.rise, (y + 3 + Math.min(7, t * 2)) / t); this.deck = Math.max(this.deck, (y + 2.4 + t * 0.4) / t); } }
    for (let i = 0; i < N; i++) this.slice(h, a.density);
    if (this.fuel[0] + this.fuel[1] < this.spec.fuel * 0.006) this.fuel[0] = this.fuel[1] = 0; // the last drops never reach the engine
    const f = this.fuel, burn = this.engines[0].flow * dt * 0.5 * this.thirst; f[0] = Math.max(0, f[0] - burn); f[1] = Math.max(0, f[1] - burn); this.read(dt);
  }

  private slice(h: number, rho: number): void {
    const S = this.spec, R = S.rotor, q = this.quaternion, v = this.velocity, w = this.spin, a = this.sample, e = this.engines[0], m = this.mass, st = this.sticks, n = this.now, up = v1.set(0, 1, 0).applyQuaternion(q), rel = v2.set(v.x - a.x, v.y - a.y, v.z - a.z).applyQuaternion(q1.copy(q).conjugate());
    const phi = n.bank * RAD, theta = n.pitch * RAD, slowly = clamp(1 - n.ground / 9, 0, 1);
    // --- hands: what stick, lever and pedals ask for
    let cx: number, cz: number, coll: number, ped: number;
    if (this.assist === 'gentle' && !this.wrecked) {
      const o = this.hold, free = Math.abs(st.roll) < 0.06 && Math.abs(st.pitch) < 0.06, H = n.heading * RAD, fwd = v.x * Math.sin(H) - v.z * Math.cos(H), side = v.x * Math.cos(H) + v.z * Math.sin(H); let roll = st.roll * 32 * RAD, pitch = st.pitch * 24 * RAD;
      if (free && !this.onGround) { // let go: it slows down and stands still in the air
        if (n.ground < 13 || (st.throttle < 0.35 && n.height < 14)) { /* slow, or on its way down to the ground */ if (!o.here && n.ground < 1.4) { o.here = true; o.x = this.position.x; o.z = this.position.z; } let vx = 0, vz = 0; if (o.here) { vx = clamp((o.x - this.position.x) * 0.35, -2, 2); vz = clamp((o.z - this.position.z) * 0.35, -2, 2); } const wf = vx * Math.sin(H) - vz * Math.cos(H), ws = vx * Math.cos(H) + vz * Math.sin(H); pitch = clamp((fwd - wf) * 0.045, -0.2, 0.22); roll = clamp((ws - side) * 0.05, -0.22, 0.22); } else { roll = 0; pitch = clamp(-0.012 - 0.0011 * fwd, -0.09, 0); o.here = false; }
      } else o.here = false;
      if (this.rise > 4 && !this.onGround) pitch = Math.max(pitch, clamp((this.rise - 4.8) * 0.06, -0.05, 0.36)); // too steep to climb over at this speed: slower
      if (this.onGround) { roll *= 0.25; pitch *= 0.25; }
      const kp = 5.2, kd = 2.3; cx = clamp((pitch - theta) * kp * 0.55 - w.x * kd * 0.42, -1, 1); cz = clamp((roll - phi) * kp * 0.5 + w.z * kd * 0.36, -1, 1);
      // The lever in the middle holds the height; up and down from there is climbing and sinking.
      const ask = Math.abs(st.throttle - 0.5) < 0.07 ? 0 : (st.throttle - 0.5 - Math.sign(st.throttle - 0.5) * 0.07) / 0.43; if (this.onGround && st.throttle < 0.56) { coll = Math.min(this.collective, st.throttle * 0.5); o.level = false; } else { if (ask !== 0) { o.level = false; } else if (!o.level && Math.abs(v.y) < 0.8) { o.level = true; o.height = this.position.y; } const vy = ask > 0 ? ask * 6.5 : ask * 5.5 * (n.height < 14 ? clamp((n.height - 1) / 13, 0.16, 1) : 1), over = Math.min(9, ask < -0.2 ? this.deck : this.rise), level = o.level ? clamp((o.height - this.position.y) * 0.55, -2.5, 2.5) : vy, want = Math.max(level, over); if (o.level && over > level) o.height = Math.max(o.height, this.position.y); o.trim = clamp(o.trim + (want - v.y) * h * 0.09, -0.3, 0.35); coll = clamp(this.carry * (1 / Math.max(0.6, Math.cos(phi) * Math.cos(theta))) ** 0.7 + (want - v.y) * 0.075 + o.trim, 0.02, 1); }
      // Engine gone: lever down, let the air keep the rotor turning, and spend that turning on the last metres.
      if (this.aloft > 0.3 && !(e.on && e.health > 0.25 && this.fuel[0] > 0.01)) { const near = n.height - 1.5; coll = near < 9 ? clamp(this.collective + (Math.max(0.8, near * 0.62) * -1 - v.y) * h * 1.5, 0, 1) : clamp((this.rotor - 0.93) * 2.2, 0, 0.3); o.trim = 0; if (free && n.tas > 14) pitch = near < 26 && near > 6 ? 0.2 : clamp((n.tas - 31) * 0.012, -0.12, 0.12); }
      const ask2 = clamp(st.yaw + (n.tas > 14 ? 0 : 0), -1, 1), rate = -w.y; if (Math.abs(ask2) > 0.05 || !o.keep) { o.yaw = H; o.keep = Math.abs(ask2) <= 0.05; } const turning = n.tas > 14 && !this.onGround ? (G / Math.max(14, n.tas)) * Math.tan(clamp(phi, -1, 1)) : 0; if (turning && Math.abs(phi) > 0.05) o.yaw = H;
      ped = clamp((ask2 * 1.15 + turning + clamp(wrap(o.yaw - H) * 1.4, -0.5, 0.5) * (Math.abs(ask2) > 0.05 ? 0 : 1) - rate) * 1.5, -1, 1); void slowly;
    } else { cx = this.wrecked ? 0 : st.pitch; cz = this.wrecked ? 0 : st.roll; coll = this.wrecked ? 0 : st.throttle; ped = this.wrecked ? 0 : st.yaw; }
    this.collective += clamp(coll - this.collective, -1.6 * h, 1.6 * h); this.tilt[0] += (cx - this.tilt[0]) * Math.min(1, h * 9); this.tilt[1] += (cz - this.tilt[1]) * Math.min(1, h * 9); const s = this.surfaces; s.elevator = this.tilt[0]; s.aileron = this.tilt[1]; s.rudder += clamp(ped - s.rudder, -4 * h, 4 * h);
    // --- rotor: blade angle against inflow gives thrust, momentum theory gives the inflow
    const burning = e.on && e.health > 0.02 && this.fuel[0] + this.fuel[1] > 0.02, W = ((R.rpm * 2 * Math.PI) / 60) * this.rotor, tip = Math.max(5, W * R.radius), A = Math.PI * R.radius ** 2, solid = (R.blades * R.chord) / (Math.PI * R.radius), along = Math.hypot(rel.x, rel.z), down = rel.y, mu = along / tip, pitchAngle = (2.5 + 15.5 * this.collective) * RAD;
    const hub = n.height + R.at[1], cushion = 1 / (1 - Math.min(0.32, (R.radius / (4 * Math.max(R.radius * 0.42, hub))) ** 2) / (1 + (along / 11) ** 2));
    const ct = clamp((solid * R.slope) / 2 * (pitchAngle * (1 / 3 + mu * mu / 2) - (this.vi + down) / tip / 2), -0.004, 0.0165 * (1 - 0.2 * this.ice)), T = ct * rho * A * tip * tip * cushion * (this.wings[0] + this.wings[1]) * 0.5;
    const through = Math.sqrt(along * along + (down + this.vi) ** 2) + 0.4; this.vi += ((T / (2 * rho * A * through)) - this.vi) * Math.min(1, h * 7);
    // Sinking fast through one's own wake: the ring that robs it of lift.
    const ring = clamp((-down - 3.6) / 3.5, 0, 1) * clamp(1 - along / 8.5, 0, 1) * clamp((this.lift - 0.45) * 3, 0, 1) * (-down < 17 ? 1 : 0); this.rock += (ring - this.rock) * h * 1.6; const F = T * (1 - 0.42 * this.rock * (0.8 + 0.35 * Math.sin(n.time * 9) * Math.sin(n.time * 5.3)));
    this.lift = F / (m * G);
    const drag = (solid * R.cd / 8) * (1 + 4.65 * mu * mu) * rho * A * tip ** 3 * (1 + 0.5 * this.ice), useful = F * (down + this.vi * 1.16), need = drag + useful, room = S.power * (rho / 1.225) ** 0.75 * e.health * (burning ? 1 : 0); // negative `useful` drives the rotor: autorotation
    const want = clamp(need + (1 - this.rotor) * S.power * 9, 0, room), given = this.onGround && st.throttle < 0.03 ? Math.min(want, S.power * 0.12) : want; this.power = given / S.power; this.engines[0].rpm += ((burning ? 62 + 41 * Math.sqrt(this.power) : 0) - e.rpm) * h * 1.3; e.flow = burning ? S.burn * (given + S.power * 0.16) : 0; e.torque = this.power; e.pressure += ((this.rotor > 0.3 ? 0.8 : 0) - e.pressure) * h;
    const goal = this.onGround && st.throttle < 0.03 && this.assist === 'gentle' ? 0.94 : 1, spare = given - need; this.rotor = clamp(this.rotor + (spare / (R.inertia * Math.max(2, W))) * h / ((R.rpm * 2 * Math.PI) / 60), 0, burning && this.rotor > goal ? Math.max(goal, this.rotor - h * 0.1) : 1.12); if (this.wrecked) this.rotor = Math.max(0, this.rotor - h * 0.5);
    // --- forces: the disc leans with the stick and is blown back by the wind of flying
    const lean = R.tilt * RAD, flap = clamp(mu * 0.32, 0, 0.09), ax = this.tilt[0] * lean - R.mast * RAD * 0.6 + (along > 0.5 ? flap * (-rel.z / along) : 0) + w.x * -0.045, az = -this.tilt[1] * lean - (along > 0.5 ? flap * (rel.x / along) * -0.6 : 0) + w.z * -0.045;
    let X = -Math.sin(az) * F, Y = Math.cos(ax) * Math.cos(az) * F, Z = Math.sin(ax) * F; const B = S.body, Q = 0.5 * rho; X -= Q * B.side * Math.abs(rel.x) * rel.x; Y -= Q * B.top * Math.abs(rel.y) * rel.y * 0.55 + Q * 0.9 * this.vi * this.vi * B.top * 0.06; Z -= Q * B.front * Math.abs(rel.z) * rel.z;
    // Thrust off the centre turns the body; the hub is stiff enough to pull it along a little.
    const [hx, hy, hz] = R.at; let MX = hy * Z - hz * Y + F * hy * 0.0, MY = hz * X - hx * Z, MZ = hx * Y - hy * X; MX += Math.sin(ax) * F * 0.55; MZ += Math.sin(az) * F * 0.55; MX += R.mast * RAD * 0.6 * F * hy + hz * Y;
    const fast = -rel.z, vt = rel.y + w.x * S.tail.at[2] * -1, tailLift = -Q * Math.max(0, fast) * vt * B.tailArea * 3.2; MX += -S.tail.at[2] * 0.72 * tailLift; Y += tailLift;
    const sideAtTail = rel.x + w.y * S.tail.at[2], fin = -Q * B.finArea * (Math.max(0, fast) * 2.6 + Math.abs(sideAtTail) * 1.2) * sideAtTail; X += fin; MY += S.tail.at[2] * fin; // weathervane
    const twist = given > 1 ? given / Math.max(8, W) : 0, tr = this.assist === 'gentle' ? twist / S.tail.at[2] + s.rudder * S.tail.most * 0.6 : (0.42 + 0.58 * s.rudder) * S.tail.most * 1.05, tail = clamp(tr, -S.tail.most * 0.6, S.tail.most * 1.4) * this.rotor ** 2; MY += twist * 1; MY -= tail * S.tail.at[2]; X += tail * 0.5;
    MX -= w.x * S.inertia[0] * 0.55; MY -= w.y * S.inertia[1] * 0.75; MZ -= w.z * S.inertia[2] * 1.1; if (a.rough > 0.05) { MX += S.inertia[0] * a.rough * 0.05 * Math.sin(n.time * 2.3 + 1); MZ += S.inertia[2] * a.rough * 0.09 * Math.sin(n.time * 3.1); } if (this.rock > 0.05) { MX += S.inertia[0] * this.rock * 0.5 * Math.sin(n.time * 4.1); MZ += S.inertia[2] * this.rock * 0.9 * Math.sin(n.time * 5.3); }
    const f = [X, Y, Z, MX, MY, MZ]; this.touch(h, f, up); const im = 1 / m, F3 = v3.set(f[0], f[1], f[2]).applyQuaternion(q); this.felt += (f[1] * im / G - this.felt) * h * 10;
    v.x += F3.x * im * h; v.y += (F3.y * im - G) * h; v.z += F3.z * im * h; this.position.addScaledVector(v, h); const I = S.inertia; w.set(clamp(w.x + ((f[3] - (I[2] - I[1]) * w.y * w.z) / I[0]) * h, -5, 5), clamp(w.y + ((f[4] - (I[0] - I[2]) * w.z * w.x) / I[1]) * h, -5, 5), clamp(w.z + ((f[5] - (I[1] - I[0]) * w.x * w.y) / I[2]) * h, -5, 5));
    const k = h * 0.5, { x, y, z, w: r } = q; q.set(x + k * (r * w.x + y * w.z - z * w.y), y + k * (r * w.y + z * w.x - x * w.z), z + k * (r * w.z + x * w.y - y * w.x), r - k * (x * w.x + y * w.y + z * w.z)).normalize(); this.angles(); if (!Number.isFinite(this.position.y)) throw new Error('flight: the helicopter left the numbers');
  }
  /** Skids and everything else that meets the ground. */
  private touch(h: number, f: number[], up: Vector3): void {
    const q = this.quaternion, p = this.position, v = this.velocity, w = this.spin, back = q1.copy(q).conjugate(); let on = 0, hit: Leg | null = null, vn0 = 0; if (p.y - this.under.y > 12) { this.aloft += h; this.onGround = false; return; } void up;
    const push = (at: Vector3, N: number, n: Floor['normal'], vx: number, vy: number, vz: number, grip: number, soft: number) => { const vn = vx * n.x + vy * n.y + vz * n.z, tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z, s = Math.hypot(tx, ty, tz), k = (grip * N) / Math.max(s, soft), F = v3.set(n.x * N - tx * k, n.y * N - ty * k, n.z * N - tz * k).applyQuaternion(back), r = v4.copy(at).applyQuaternion(back); f[0] += F.x; f[1] += F.y; f[2] += F.z; f[3] += r.y * F.z - r.z * F.y; f[4] += r.z * F.x - r.x * F.z; f[5] += r.x * F.y - r.y * F.x; };
    const spin = v5.copy(w).applyQuaternion(q); for (const l of this.legs) { const at = v1.set(...l.spec.at).applyQuaternion(q), n = l.floor.normal, gy = l.floor.y - (n.x * (p.x + at.x - l.fx) + n.z * (p.z + at.z - l.fz)) / n.y, deep = (gy - p.y - at.y) * n.y; if (deep <= 0) { l.load = 0; l.push = 0; continue; } const vx = v.x + spin.y * at.z - spin.z * at.y, vy = v.y + spin.z * at.x - spin.x * at.z, vz = v.z + spin.x * at.y - spin.y * at.x, vn = vx * n.x + vy * n.y + vz * n.z, N = clamp(l.spec.spring * deep * (deep > 0.2 ? 2 : 1) - l.spec.damp * vn, 0, this.mass * 40); l.load = N; l.push = deep; l.surface = l.floor.surface; push(at, N, n, vx, vy, vz, l.floor.surface === 'ice' ? 0.1 : l.floor.surface === 'snow' ? 0.3 : 0.55, 0.12); if (N > 0) { on++; hit ??= l; vn0 = Math.max(vn0, -vn); } }
    if (on) { if (this.aloft > 0.7 && hit) this.knocks.push({ kind: 'touch', part: 'skid', speed: vn0, surface: hit.surface, x: hit.fx, y: hit.floor.y, z: hit.fz }); this.aloft = 0; this.onGround = true; } else { this.aloft += h; if (this.aloft > 0.15) this.onGround = false; }
    const u = this.under, n = u.normal; for (const e of this.corners) { const at = v1.set(e.x, e.y, e.z).applyQuaternion(q), gy = u.y - (n.x * (p.x + at.x - this.ux) + n.z * (p.z + at.z - this.uz)) / n.y, deep = (gy - p.y - at.y) * n.y; if (deep <= 0) { if (deep < -0.4) e.hit = false; continue; } const vx = v.x + spin.y * at.z - spin.z * at.y, vy = v.y + spin.z * at.x - spin.x * at.z, vz = v.z + spin.x * at.y - spin.y * at.x, vn = vx * n.x + vy * n.y + vz * n.z; if (!e.hit) { e.hit = true; this.hurt(e.part, Math.max(0, -vn), Math.hypot(vx, vz), u.surface, p.x + at.x, gy, p.z + at.z); } push(at, clamp(this.mass * (90 * deep - 7 * vn), 0, this.mass * 90), n, vx, vy, vz, 0.5, 0.6); }
  }
  hurt(part: string, into: number, past: number, surface: Floor['surface'], x: number, y: number, z: number, what = surface === 'water' ? 'the water' : 'the ground'): void {
    const how = `${PARTS[part] ?? 'it'} hit ${what}`;
    const hard = into + past * 0.06, blade = part.startsWith('blade') || part.startsWith('wing'); this.knocks.push({ kind: 'strike', part, speed: Math.max(hard, blade ? 6 : 0), surface, x, y, z }); this.damage = Math.min(1, this.damage + (blade && this.rotor > 0.3 ? 1 : Math.max(0, hard - 1) * 0.15)); if (this.damage >= 1) this.wreck(how);
  }
  /** What broke that no pilot can mend, and what ended it: in words. */
  broken = ''; ruin = '';
  wreck(why: string): void { this.ruin ||= why; this.damage = 1; this.wrecked = true; this.engines[0].on = false; this.engines[0].health = 0; }
  private angles(): void { const n = this.now, q = this.quaternion, f = v1.set(0, 0, -1).applyQuaternion(q), r = v3.set(1, 0, 0).applyQuaternion(q), u = v4.set(0, 1, 0).applyQuaternion(q); n.pitch = Math.asin(clamp(f.y, -1, 1)) / RAD; n.bank = Math.atan2(-r.y, u.y) / RAD; n.heading = (Math.atan2(f.x, -f.z) / RAD + 360) % 360; }
  private read(dt: number): void {
    this.angles(); const n = this.now, v = this.velocity, a = this.sample, x = v.x - a.x, y = v.y - a.y, z = v.z - a.z, f = v1.set(0, 0, -1).applyQuaternion(this.quaternion); n.tas = Math.hypot(x, y, z); n.cas = Math.max(0, x * f.x + y * f.y + z * f.z) * Math.sqrt(a.density / 1.225); n.ground = Math.hypot(v.x, v.z); n.height = this.position.y - this.under.y; n.sink = -v.y; n.track = n.ground > 1 ? (Math.atan2(v.x, -v.z) / RAD + 360) % 360 : n.heading; n.gee = this.felt; n.turn = -this.spin.y / RAD; n.ball = clamp(-this.spin.z * 0.1 + (v2.set(x, y, z).applyQuaternion(q1.copy(this.quaternion).conjugate()).x) * -0.004, -0.4, 0.4); n.loose = this.rock; n.buffet += (this.rock - n.buffet) * Math.min(1, dt * 6); if (n.cas > this.spec.never * 1.1) this.damage = Math.min(1, this.damage + dt * 0.1);
    if (this.damage >= 1 && !this.wrecked) this.wreck('it flew too fast and came apart');
  }
}
const UP = new Vector3(0, 1, 0), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), q1 = new Quaternion();
