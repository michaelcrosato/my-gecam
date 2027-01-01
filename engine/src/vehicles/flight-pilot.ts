import type { Vector3 } from 'three/webgpu';
import type { Route } from '../contract.ts';
import { type Air, density } from './flight-air.ts';
import { type Sticks, wrap } from './flight.ts';

const RAD = Math.PI / 180, G = 9.81;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
type XZ = { x: number; z: number };

/** The parts of an aircraft a pilot looks at. */
export interface Flown {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly now: { cas: number; tas: number; ground: number; height: number; sink: number; bank: number; pitch: number; heading: number; track: number; alpha: number };
  readonly sticks: Sticks;
  readonly assist: 'gentle' | 'expert';
  readonly onGround: boolean;
  readonly spec: { speeds: { off: number; climb: number; cruise: number; approach: number }; cruise: number; glide: number };
  readonly tailwheel: boolean;
  readonly air: Air;
  readonly mass: number;
  /** Weight the speeds are written for. */
  readonly usual: number;
  /** Ice on the wings, 0..1. */
  readonly ice?: number;
  /** Where the elevator stands with the stick let go, -1..1, when nobody trims for him. */
  readonly trim?: number;
  /** How well brakes hold there: 1 on dry ground, less on snow. */
  grip?(x: number, z: number): number;
  /** Height of the ground, without trees. */
  land(x: number, z: number): number;
  /** And how high the trees stand on it. */
  woods?(x: number, z: number): number;
}
/** A straight strip to land on, seen from one end. */
export interface Strip { ax: number; ay: number; az: number; bx: number; by: number; bz: number; length: number; heading: number; dx: number; dz: number; slope: number }
export type Goal =
  | { do: 'land'; route: Route }
  | { do: 'to'; x: number; z: number; height?: number; speed?: number; near?: number }
  | { do: 'route'; route: Route; height?: number; speed?: number; side?: number }
  | { do: 'follow'; who: { position: Vector3; velocity: Vector3; heading: number }; right: number; up: number; back: number; chase?: boolean };
export type Phase = 'parked' | 'turning' | 'rolling' | 'climbing' | 'cruising' | 'approach' | 'flare' | 'stopping' | 'stopped';

export function stripOf(r: Route, reverse = false): Strip {
  const a = r.at(reverse ? r.length : 0).point, b = r.at(reverse ? 0 : r.length).point, l = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z)), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
  return { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, length: l, heading: Math.atan2(dx, -dz), dx, dz, slope: (b.y - a.y) / l };
}
/** Steepest angle (as a slope) from a point over the land ahead. */
export function rising(land: (x: number, z: number) => number, x: number, y: number, z: number, dx: number, dz: number, far: number): number {
  let most = -1; for (let d = 150; d <= far; d += 150) for (const s of [-0.12, 0, 0.12]) most = Math.max(most, (land(x + dx * d - dz * d * s, z + dz * d + dx * d * s) + 12 - y) / d); return most;
}
/** Metres of run a take-off wants. `off`: the speed at which it leaves the ground. */
export function runFor(off: number, slope: number, y: number): number { return (off * off) / 2.95 / clamp(1 - slope * 5, 0.6, 1.5) / (density(y) / 1.225) ** 2; }
/**
 * Seconds until it is on its way, to compare the two directions of a strip: the run in this wind and on this slope, `ahead` metres of which there are,
 * the steepest `hill` behind it (as a slope; it has to turn away from it, which gets dangerous from 0.14 on, all the more on a strip that runs uphill), and the
 * turn to where it is going (radians, or null).
 */
export function wayOut(s: Strip, ahead: number, off: number, wind: XZ, hill: number, to: number | null): number {
  const head = -(wind.x * s.dx + wind.z * s.dz), run = runFor(off, s.slope, s.ay) * Math.max(0.6, 1 - head / off) ** 2;
  return (2 * run) / Math.max(off * 0.5, off - head) + Math.max(0, run * 1.15 - ahead) * 0.3 + Math.max(0, -head - 4) * 6 + Math.max(0, hill - 0.055) * 220 + Math.max(0, hill - 0.14) * 600 + Math.max(0, s.slope - 0.02) * 600 + (to === null ? 0 : Math.abs(wrap(to - s.heading)) * 8);
}
const along = (s: Strip, x: number, z: number) => (x - s.ax) * s.dx + (z - s.az) * s.dz;
/** Metres right of the centre line. */
const beside = (s: Strip, x: number, z: number) => -(x - s.ax) * s.dz + (z - s.az) * s.dx;

/** Shortest way to a point and direction with turns of radius r, as straight bits of about `step` metres. Tries left and right turns at both ends. */
export function curve(x: number, z: number, h: number, tx: number, tz: number, th: number, r: number, step: number, cost: (p: XZ[]) => number): XZ[] {
  let best: XZ[] = [], low = Infinity;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    // Centres of the first and last circle; a, b = 1 turns right.
    const cx = x + a * r * Math.cos(h), cz = z + a * r * Math.sin(h), dx = tx + b * r * Math.cos(th), dz = tz + b * r * Math.sin(th), d = Math.hypot(dx - cx, dz - cz), dir = Math.atan2(dx - cx, -(dz - cz));
    let go = dir;
    if (a !== b) { if (d < 2 * r) continue; go = dir + a * Math.asin((2 * r) / d); }
    const one = a > 0 ? pos(go - h) : pos(h - go), two = b > 0 ? pos(th - go) : pos(go - th), mid = a === b ? d : Math.sqrt(Math.max(0, d * d - 4 * r * r)), p: XZ[] = [];
    for (let s = step; s < one * r; s += step) { const q = h + (a * s) / r; p.push({ x: cx - a * r * Math.cos(q), z: cz - a * r * Math.sin(q) }); }
    const ex = cx - a * r * Math.cos(go), ez = cz - a * r * Math.sin(go); for (let s = 0; s < mid; s += step) p.push({ x: ex + Math.sin(go) * s, z: ez - Math.cos(go) * s });
    for (let s = 0; s < two * r; s += step) { const q = go + (b * s) / r; p.push({ x: dx - b * r * Math.cos(q), z: dz - b * r * Math.sin(q) }); }
    p.push({ x: tx, z: tz });
    const c = (one + two) * r + mid + cost(p); if (c < low) { low = c; best = p; }
  }
  return best;
}
const pos = (a: number) => { const t = 2 * Math.PI, m = a % t; return m < 0 ? m + t : m > t - 1e-6 ? 0 : m; };

/** Metres before the last straight where the way there ends, and the steepest slope full flaps carry it down. */
const MORE = 160, STEEP = 0.125;
export interface Approach { strip: Strip; /** Glide angle in radians, distance of the last straight, where the wheels should meet the ground. */ angle: number; final: number; touch: number; cost: number }

/**
 * Flies an aircraft with its sticks, as a person would: takes off from where it stands, finds a way between mountains and under
 * the cloud, lines up with a strip and lands, or goes round again. One pilot per aircraft; `step` 60 times a second.
 */
export class Pilot {
  phase: Phase = 'cruising';
  readonly out: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0, brake: 0, flaps: 0, boost: false, wheels: true, steady: true };
  /** Tries at the present landing. */
  tries = 0;
  /** 0 clumsy .. 1 test pilot. */
  skill = 0.9;
  private a: Flown;
  private goal: Goal | null = null;
  private strips: Strip[] = [];
  private here: Strip | null = null;
  private app: Approach | null = null;
  private path: XZ[] = [];
  private at = 0;
  private alpha = 0;
  private lever = 0.6;
  private time = 0;
  private look = 0;
  private need = 0;
  private circling = 0;
  private last = 0;
  private want = 0;
  private stuck = 0;
  private idle = 0;
  private rolled = 0;
  private lined = false;
  constructor(a: Flown) { this.a = a; this.alpha = 0; this.lever = a.sticks.throttle; }

  /** Approach speed for today's weight. */
  private get slowly(): number { const a = this.a; return a.spec.speeds.approach * 0.95 * Math.sqrt(a.mass / a.usual) * (1 + 0.16 * (a.ice ?? 0)); }
  /** What to do next. The same goal again changes nothing. */
  set(goal: Goal): void {
    const g = this.goal as any, n = goal as any;
    if (g && g.do === n.do && g.route === n.route && g.x === n.x && g.z === n.z && g.who === n.who) { this.goal = goal; return; }
    this.goal = goal; this.path = []; this.at = 0; this.app = null; this.tries = this.rounds = 0; this.circling = 0; this.well = null; this.sinking = null;
    const a = this.a;
    if (a.onGround && a.now.ground < 20) this.phase = 'parked'; else if (this.phase !== 'climbing' && this.phase !== 'rolling') this.phase = 'cruising';
  }
  /** It has been put somewhere else: the same goal, thought over again from there. */
  restart(): void { const g = this.goal; this.goal = null; if (g) this.set(g); }
  /** The strips of the country it is in, to take off from again. Another list takes the place of the one before: a pilot does not look for strips that are gone. */
  knows(all: readonly Route[]): void { if (all === this.told) return; this.told = all; this.strips.length = 0; for (const r of all) this.learn(r); }
  private told: readonly Route[] | null = null;
  private learn(r: Route): void { const s = stripOf(r); if (!this.strips.some((x) => Math.abs(x.ax - s.ax) + Math.abs(x.az - s.az) < 2)) this.strips.push(s, stripOf(r, true)); }

  /** Works the sticks; true when the goal is reached. */
  step(dt: number): boolean {
    const a = this.a, n = a.now, o = this.out, g = this.goal;
    this.time += dt; o.wheels = a.onGround || this.phase === 'approach' || this.phase === 'flare' || this.phase === 'stopping' || (this.phase === 'climbing' && n.height < 40) || (o.flaps > 0 && n.cas < a.spec.speeds.approach * 1.7); o.boost = false; o.yaw = 0; o.brake = 0;
    if (!g) { this.phase = a.onGround ? 'stopped' : 'cruising'; if (a.onGround) { o.throttle = 0; o.brake = 1; o.roll = o.pitch = 0; } else this.steer(n.heading * RAD, a.position.y, a.spec.speeds.cruise, dt); return false; }
    if (g.do === 'land') this.learn(g.route);
    // Came to a stop on the way up: a slope, a bump, too heavy. Begin again.
    this.idle = a.onGround && n.ground < 1.5 && (this.phase === 'climbing' || this.phase === 'cruising') ? this.idle + dt : 0; if (this.idle > 4) { this.idle = 0; this.phase = 'parked'; }
    switch (this.phase) {
      case 'parked': case 'stopped': return this.parked(g);
      case 'turning': this.taxi(); return false;
      case 'rolling': this.roll(dt); return false;
      case 'climbing': this.climb(dt); return false;
      case 'approach': this.descend(dt); return false;
      case 'flare': this.flare(dt); return false;
      case 'stopping': return this.stop();
    }
    return this.travel(g, dt);
  }

  // ---------------------------------------------------------------------------------------------- on the ground
  private parked(g: Goal): boolean {
    const a = this.a, p = a.position, o = this.out; o.roll = o.pitch = o.yaw = 0; o.throttle = 0; o.brake = 1; o.flaps = 0;
    // Rolled out over the end? Then it taxies back onto the strip it came down on.
    const on = (more: number) => this.strips.find((s) => { const d = along(s, p.x, p.z); return d > -more && d < s.length + more && Math.abs(beside(s, p.x, p.z)) < 60 + more * 0.1; }); let under = on(60) ?? on(450);
    if (g.do === 'land') { const s = stripOf(g.route), d = along(s, p.x, p.z); if (d > -80 && d < s.length + 80 && Math.abs(beside(s, p.x, p.z)) < 70) { this.phase = 'stopped'; return a.now.ground < 0.8; }
      // Over the end, but near: no need to fly again, it taxies back.
      if (d > -450 && d < s.length + 450 && Math.abs(beside(s, p.x, p.z)) < 110) { this.here = d > 0 ? s : stripOf(g.route, true); this.lined = false; this.phase = 'turning'; return false; } }
    this.rolled = 0; this.lined = false;
    if (!under) { this.strips.push(...this.survey()); under = on(60); }
    // Which way out: room, hills in the way, wind on the nose.
    let best: Strip | null = null, low = Infinity; const w = this.wind(), aim = g.do === 'land' ? g.route.at(g.route.length / 2).point : g.do === 'to' ? g : g.do === 'follow' ? g.who.position : null, there = aim ? Math.atan2(aim.x - p.x, -(aim.z - p.z)) : null;
    for (const s of this.strips) if (along(s, p.x, p.z) > -500 && along(s, p.x, p.z) < s.length + 500 && Math.abs(beside(s, p.x, p.z)) < 110) {
      // Whoever stands at the beginning of a strip takes off from there: to taxi to the other end and turn round costs more than a little wind or a turn in the air.
      const off = a.spec.speeds.off, left = s.length - along(s, p.x, p.z), room = Math.min(s.length * 0.72, runFor(off, s.slope, s.ay) * Math.max(0.6, 1 + (w.x * s.dx + w.z * s.dz) / off) ** 2), round = Math.abs(wrap(s.heading - a.now.heading * RAD)) > 1.5;
      const c = wayOut(s, Math.max(left, room), off, w, this.obstacle(s.bx, s.by, s.bz, s.dx, s.dz, 2600), there) + (left > room ? (round ? 10 : 0) : (room - left) / 9 + (round ? 10 : 20));
      if (c < low) { low = c; best = s; }
    }
    this.here = best; const s = best!, left = s.length - along(s, p.x, p.z), turned = Math.abs(wrap(s.heading - a.now.heading * RAD));
    this.phase = turned < 0.3 && left > Math.min(s.length * 0.72, this.runway(s.slope) * Math.max(0.6, 1 + (w.x * s.dx + w.z * s.dz) / a.spec.speeds.off) ** 2) ? 'rolling' : 'turning';
    return false;
  }
  /** A field nobody told him of: he looks round for the line on which the ground runs on evenly for longest, and takes that for a strip. */
  private survey(): Strip[] {
    const a = this.a, p = a.position, step = 15; let best = { h: a.now.heading * RAD, ahead: 0, behind: 0 }, most = 200;
    for (let k = 0; k < 12; k++) {
      const h = (a.now.heading + k * 15) * RAD, dx = Math.sin(h), dz = -Math.cos(h), y = (d: number, e = 0) => a.land(p.x + dx * d - dz * e, p.z + dz * d + dx * e);
      const reach = (way: 1 | -1): number => { let d = 0, slope = (y(12) - y(-12)) / 24; for (; d < 900; d += step) { const next = (y(way * (d + step)) - y(way * d)) / (way * step), tilt = Math.abs(y(way * (d + step), 5) - y(way * (d + step), -5)) / 10; if (Math.abs(next - slope) > 0.035 || tilt > 0.09) break; slope += (next - slope) * 0.2; } return d; };
      const ahead = reach(1), behind = reach(-1), long = Math.min(900, ahead + behind) * (k ? 1 : 1.25); if (long > most) { most = long; best = { h, ahead, behind }; }
    }
    // Nothing even anywhere: whoever put it there will have meant the way it points, unless that way is much steeper.
    let { h, ahead, behind } = best; const dx = Math.sin(h), dz = -Math.cos(h), wild = ahead + behind === 0; if (wild) { const steep = (s: 1 | -1) => this.obstacle(p.x, p.y, p.z, dx * s, dz * s, 1500); if (steep(1) > steep(-1) + 0.05) behind = 900; else ahead = 900; }
    const make = (from: number, to: number): Strip => { const s = Math.sign(to - from), l = Math.abs(to - from), ax = p.x + dx * from, az = p.z + dz * from, bx = p.x + dx * to, bz = p.z + dz * to, ay = a.land(ax, az), by = a.land(bx, bz); return { ax, ay, az, bx, by, bz, length: l, heading: wrap(h + (s > 0 ? 0 : Math.PI)), dx: dx * s, dz: dz * s, slope: wild ? 0 : (by - ay) / l }; };
    return [make(-behind, ahead), make(ahead, -behind)];
  }
  /** Metres it wants for taking off. */
  private runway(slope = 0): number { return runFor(this.a.spec.speeds.off, slope, this.a.position.y); }
  private wind(): XZ { return this.windAt ??= this.a.air.at(this.a.position.x, this.a.position.y + 10, this.a.position.z, 10, { turn: 0, e: 0, w: 0, s: 0, n: 0, dx: 0, dz: 0 }, { x: 0, y: 0, z: 0, density: 0, celsius: 0, cloud: 0, rough: 0 }); }
  private windAt: XZ | null = null;
  /** Steepest angle (as a slope) from a point over the land ahead. */
  private obstacle(x: number, y: number, z: number, dx: number, dz: number, far: number): number { return rising((a, b) => this.a.land(a, b), x, y, z, dx, dz, far); }
  /** Back to the start of the strip and round, at a brisk walk. */
  private taxi(): void {
    const a = this.a, p = a.position, s = this.here!, o = this.out, d = along(s, p.x, p.z), off = beside(s, p.x, p.z), g = this.goal; if (g?.do === 'land' && d > 0 && d < s.length + 40 && Math.abs(off) < 40) { const q = stripOf(g.route); if (Math.abs(q.ax - s.ax) + Math.abs(q.az - s.az) < 3 || Math.abs(q.bx - s.ax) + Math.abs(q.bz - s.az) < 3) { o.throttle = 0; o.brake = 1; if (a.now.ground < 0.5) this.phase = 'stopped'; return; } }
    const h = a.now.heading * RAD, room = Math.min(s.length * 0.72, this.runway(s.slope) * 1.05), start = Math.max(12, Math.min(30, s.length * 0.05));
    let to: number, v = 11; this.lined ||= s.length - d > room || d < start;
    if (this.lined) { to = s.heading - clamp(off / 14, -0.6, 0.6); v = Math.abs(wrap(to - h)) > 0.4 ? 4.2 : 6; if (Math.abs(wrap(s.heading - h)) < 0.22 && Math.abs(off) < 8) { this.phase = 'rolling'; this.stuck = 0; return; } } else { to = s.heading + Math.PI + clamp((off - 4) / 14, -0.6, 0.6); if (Math.abs(wrap(to - h)) > 0.5) v = 4.2; else if (d < start + 45 || s.length - d > room - 45) v = 5; }
    const e = wrap(to - h); o.yaw = clamp(e * 1.6, -1, 1); o.roll = 0; o.pitch = 0; o.flaps = 0;
    const err = v - a.now.ground; o.throttle = clamp(0.1 + err * 0.16 + this.stuck, 0, this.stuck > 0.45 ? 1 : 0.9); o.brake = clamp((-err - 0.4) * 0.45, 0, 0.7); this.stuck = a.now.ground < 0.6 ? Math.min(0.5, this.stuck + 0.004) : this.stuck * 0.98;
  }
  private roll(dt: number): void {
    const a = this.a, p = a.position, s = this.here!, o = this.out, off = beside(s, p.x, p.z), v = Math.max(8, a.now.ground), aim = s.heading - clamp(off / (v * 1.6), -0.3, 0.3), e = wrap(aim - a.now.heading * RAD);
    this.rolled += dt; o.flaps = s.length < this.runway() * 1.25 ? 2 : 1; o.throttle = Math.min(1, this.rolled / 1.6); o.yaw = Math.abs(e) > 0.012 ? clamp(e * 2.4, -0.7, 0.7) : 0; o.roll = 0;
    const off2 = a.spec.speeds.off; this.pitchRate += ((a.now.pitch - this.wasPitch) / dt - this.pitchRate) * 0.3; this.wasPitch = a.now.pitch; o.pitch = a.now.cas > off2 * 0.96 ? clamp((9 - a.now.pitch - (a.assist === 'expert' ? this.pitchRate * 0.7 : 0)) * 0.14, -0.4, 0.9) : 0;
    if (!a.onGround && a.now.height > 7) { this.phase = 'climbing'; this.want = s.heading; this.hold = a.spec.speeds.cruise > 150 ? 0.16 : 0; }
    // Not coming off: too short, too heavy. Stop while there is room.
    if (this.rolled > 45) { this.phase = 'stopping'; }
  }

  // ---------------------------------------------------------------------------------------------- in the air
  private climb(dt: number): void {
    const a = this.a, s = this.here, o = this.out, n = a.now; o.flaps = n.cas > a.spec.speeds.climb * (n.height > 60 ? 0.86 : 0.98) ? 0 : 1; const line = s ? s.heading - clamp(beside(s, a.position.x, a.position.z) / 200, -0.3, 0.3) : this.want;
    this.low(line, dt); if (n.height > (a.spec.speeds.cruise > 150 ? 90 : this.tries ? 48 : 32) && (n.cas > a.spec.speeds.climb * 0.86 || n.height > 220)) { this.phase = 'cruising'; this.free = null; this.shut = false; }
  }
  /** Close to the ground nothing matters but the way out: straight on while it is open, else where the land stays lowest. */
  private low(line: number, dt: number): void {
    const a = this.a, n = a.now, h = n.track * RAD, k = this.slope, p = a.position; if ((this.scan -= dt) <= 0) {
      this.scan = 0.35; const now = this.rising(this.free ?? line); if (now < k * 0.7 && this.free !== null && this.rising(line) < k * 0.7) this.free = null;
      else if (now > k) { let low = now, best = this.free ?? line; for (const t of [0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3.1]) { const c = this.rising(h + t) + Math.abs(t) * 0.012 + (this.free !== null && Math.sign(t) !== Math.sign(wrap(this.free - h)) ? 0.03 : 0); if (c < low - 0.015) { low = c; best = h + t; } } this.shut = low > k * 0.45; if (best !== line) this.free = best; }
    }
    // Walls all round: up in tight circles over the floor of the valley, once there is height and speed for it.
    const way = this.free ?? line; if (this.shut && n.height > 45 && n.cas > a.spec.speeds.climb * 0.88) { const v = a.spec.speeds.climb * 0.87; this.well ??= this.hollow(this.floors(), v); const w = this.well, most = clamp(0.3 + n.height * 0.02, 0.3, 0.85); this.circle(w, 6, v, dt); if (a.assist === 'gentle') this.out.roll = clamp(this.out.roll, -most, most); this.out.flaps = n.height < 80 ? 1 : 0; return; }
    const flaps = this.out.flaps; if (n.height > 5 && this.heed(null, way, p.y + 300, dt)) { this.out.flaps = flaps; return; }
    const S = a.spec.speeds; this.steer(way, p.y + 400, S.cruise > 150 ? S.off * 1.3 : S.climb, dt, true); const most = clamp(0.1 + n.height * 0.012, 0.1, 0.6); if (a.assist === 'gentle') this.out.roll = clamp(this.out.roll, -most, most);
  }
  private scan = 0;
  private free: number | null = null;
  private shut = false;
  /** Places over which circling is likely to be safe: here, and along the strip it left. */
  private floors(): XZ[] { const s = this.here, p = this.a.position; return [p, ...(s && Math.hypot(s.ax - p.x, s.az - p.z) < 3000 ? [{ x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2 }, { x: s.ax, z: s.az }, { x: s.bx, z: s.bz }] : [])]; }
  /** Steepest climb asked for by the land in a direction, over the next kilometre or so, as a slope. */
  private rising(h: number): number { const a = this.a, p = a.position; let most = -1; for (const d of [120, 220, 340, 480, 660, 900, 1250]) for (const w of [-0.14, 0, 0.14]) most = Math.max(most, (a.land(p.x + Math.sin(h + w) * d, p.z - Math.cos(h + w) * d) + Math.min(40, 8 + d * 0.06) - p.y) / d); return most; }
  /** Steepest turn for this height: 20 degrees just above the trees, 43 once there is air below. */
  private get lean(): number { const a = this.a; return a.spec.speeds.cruise > 150 ? 0.95 : this.patient ? 0.52 : clamp(0.3 + a.now.height * 0.005, 0.35, 0.75); }
  /** Turns, climbs and keeps speed. Angles in radians, height in metres above the sea, speed as the airspeed indicator shows it. */
  private steer(heading: number, height: number, speed: number, dt: number, climbing = false): void {
    const a = this.a, n = a.now, o = this.out, S = a.spec.speeds, V = Math.max(15, n.tas), turn = wrap(heading - n.track * RAD), jet = S.cruise > 150;
    const most = this.lean, bank = clamp(turn * (jet ? 1.25 : this.gain), -most, most); this.gain = 1.5;
    const best = a.spec.cruise < 0.65 && jet ? 25 : 0.075 * V + 1.2; let rise = clamp((height - a.position.y) * 0.1, -Math.min(jet ? 25 : 5.5, V * 0.085), best);
    // Speed comes before height: the nose goes down when it gets slow, and stays up until it has slowed down.
    if (n.cas > speed + 5 && rise < -1.2) rise = Math.max(rise, -1.2 - Math.max(0, a.position.y - height - 60) * 0.03);
    const slow = n.cas - Math.min(S.climb * (o.flaps ? 0.88 : 0.95), speed * 0.93), lim = slow < 0 ? slow * 0.55 : slow * 0.9 + 1.5;
    // Just off the ground there is no height to trade: as long as the wings carry, it gains a little and gathers speed meanwhile.
    const least = climbing && n.height < 45 ? clamp((n.cas - S.off * 0.93) * 0.45, -1, jet ? 4 : 1.6) : -3, vs = Math.min(rise, best > lim && rise > lim ? Math.max(lim, least) : rise);
    this.aim(bank, vs, dt);
    const power = clamp(a.spec.cruise + (rise * a.mass * G) / Math.max(1, this.pull()) * 0.9 + (speed - n.cas) * 0.045, 0.08, 1);
    this.lever += (power - this.lever) * Math.min(1, dt * 0.9); o.throttle = climbing || (rise > best * 0.7 && slow < 8) ? 1 : clamp(this.lever, 0, 1); this.want = heading;
  }
  /** Bank, and metres per second up. The angle that carries the weight is learnt from what the climb dial says, slowly. */
  private aim(bank: number, vs: number, dt: number): void {
    // Slow means no steep turns: in a bank the wings have to carry more.
    { const a = this.a, stall = a.spec.speeds.approach * 0.92 * Math.sqrt(a.mass / a.usual) * (a.sticks.flaps > 1 ? 0.93 : 1) * (1 + 0.16 * (a.ice ?? 0)), most = Math.max(0.12, Math.acos(clamp((stall / Math.max(12, a.now.cas)) ** 2, 0.4, 0.995))); bank = clamp(bank, -most, most); }
    const n = this.a.now, V = Math.max(15, n.tas), S = this.a.spec.speeds, off = vs + n.sink, guess = clamp(0.085 * (S.approach * 1.2 / Math.max(12, n.cas)) ** 2 - 0.045 - 0.05 * this.a.sticks.flaps / 3, -0.09, 0.22);
    if (Math.abs(this.a.now.bank) < 40) this.alpha = clamp(this.alpha + (clamp(off / V, -0.06, 0.06) * 0.35) * dt, -0.08, 0.1);
    const lean = (1 / Math.max(0.5, Math.cos(n.bank * RAD)) - 1) * (guess + 0.07); this.fly(bank, vs / V + guess + this.alpha + lean + clamp(off / V, -0.05, 0.05) * 0.35, dt);
  }
  private pull(): number { return this.a.mass * G * (this.a.spec.speeds.cruise > 150 ? 60 : 8.5); }
  /** Puts bank and nose where they should be, through the stick of either setting. */
  private fly(bank: number, nose: number, dt: number): void {
    const a = this.a, n = a.now, o = this.out, jet = a.spec.speeds.cruise > 150, e = clamp(nose, -0.3, 0.32) / RAD - n.pitch;
    if (a.assist === 'gentle') { o.roll = clamp(bank / ((jet ? 72 : 52) * RAD), -1, 1); if (Math.abs(o.roll) < 0.05) o.roll = 0; o.pitch = clamp(e * (jet ? 0.09 : 0.14), -1, 1); if (Math.abs(o.pitch) < 0.05) o.pitch = 0; } else {
      const k = clamp((a.spec.speeds.approach * 1.2 / Math.max(10, n.cas)) ** 2, 0.08, 2.5), db = bank / RAD - n.bank; this.rollRate += ((n.bank - this.wasBank) / dt - this.rollRate) * 0.3; this.pitchRate += ((n.pitch - this.wasPitch) / dt - this.pitchRate) * 0.3;
      o.roll = clamp((db * 0.05 - this.rollRate * 0.022) * k, -1, 1); this.hold = clamp(this.hold + (clamp(e, -5, 5) * 0.4 - this.pitchRate) * 0.012 * k * dt * 6, -0.8, 0.8); o.pitch = clamp(this.hold + (e * 0.055 - this.pitchRate * 0.05) * k, -1, 1); o.yaw = jet ? 0 : clamp((a as any).now.ball * 4, -0.7, 0.7); // in a jet the rudder would only feed its swaying
    }
    this.wasBank = n.bank; this.wasPitch = n.pitch;
  }
  /** The stick that puts the elevator there, trimmed as it is now. */
  private stick(elevator: number): number { const a = this.a, k = clamp((a.spec.speeds.approach * 1.15 / Math.max(6, a.now.cas)) ** 2, 0.06, 4); return clamp((elevator - (a.trim ?? 0)) / Math.min(1, 0.35 + 0.65 * Math.sqrt(k)), -1, 1); }
  private rollRate = 0; private pitchRate = 0; private wasBank = 0; private wasPitch = 0; private hold = 0;

  private travel(g: Goal, dt: number): boolean {
    const a = this.a, p = a.position, S = a.spec.speeds, o = this.out; o.flaps = 0;
    if (g.do === 'follow') return this.follow(g, dt);
    if (g.do === 'route') {
      const near = g.route.nearest(p), d = near.distance + Math.max(60, a.now.tas * 4.5), end = !g.route.closed && near.distance > g.route.length - 40, q = g.route.at(g.route.closed ? d % g.route.length : Math.min(d, g.route.length), g.side ?? 0).point;
      this.guard(Math.atan2(q.x - p.x, -(q.z - p.z)), g.height ?? Math.max(q.y, a.land(p.x, p.z) + 60), g.speed ?? S.cruise, dt); return end;
    }
    if (g.do === 'land') {
      this.app ??= this.choose(g.route); const app = this.app, s = app.strip, gate = this.gate(app, MORE), d = Math.hypot(gate.x - p.x, gate.z - p.z);
      if (this.at === 0 && !this.path.length) this.path = this.way(p, gate, 0, app);
      const left = this.follow2(), high = s.ay + Math.tan(app.angle) * (app.final + MORE + left), fits = this.fits(app), gateHigh = s.ay + Math.tan(app.angle) * (app.final + MORE); void d;
      if (this.sinking) { // too high: down in circles over the lowest ground, then line up again
        const w = this.sinking, floor = this.under(w) + 75; if (p.y < Math.max(fits - 12, floor + 8) || (this.circling += dt / 200) > 3) { this.sinking = null; this.app = null; this.path = []; this.at = 0; return false; } else { this.circle(w, -clamp((p.y - fits) * 0.12, 1.5, 5), S.approach * 1.3, dt); return false; }
      }
      if (this.at >= this.path.length - 1 || left < 60) { if (p.y > fits + 25 && this.circling < 2.4) { this.circling += 0.3; this.rounds++; this.sinking = this.hollow([gate, { x: s.ax, z: s.az }, { x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2 }, { x: s.bx, z: s.bz }, p], S.approach * 1.25); return false; } if (p.y < gateHigh - 45 && this.circling < 3.5) { this.circling += dt / 60; this.well ??= this.hollow([gate, p], S.climb); this.circle(this.well, 6, S.climb, dt); this.rejoin = true; return false; } if (this.rejoin) { this.rejoin = false; this.rounds++; this.well = null; this.app = null; this.path = []; this.at = 0; return false; } if (!this.patient && Math.abs(wrap(s.heading - a.now.track * RAD)) > 1) { this.rounds++; this.app = null; this.path = []; this.at = 0; return false; } this.phase = 'approach'; this.last = 0; this.lever = 0.3; return false; }
      if (this.gaining(left > 1500)) { this.spiral(dt); return false; }
      const jet = S.cruise > 150, calm = jet || this.patient, roof = a.air.base - 70; o.flaps = 0;
      if (calm) {
        const safe = this.lowest(900) + (left < 1800 ? 70 : 110), early = gateHigh - Math.max(0, left - (jet ? 4000 : 900)) * (jet ? 0.1 : 0.06), height = Math.max(Math.min(clamp(high, safe, safe + (left > 6000 ? 120 : 45)), Math.max(safe - 40, roof)), Math.min(high, early), left > 1500 ? p.y + this.short() + 70 : -1e9), near = left < (jet ? 26000 : 4200);
        this.guard(this.bearing(), height, near ? S.approach * (left < (jet ? 9000 : 1500) ? 1.16 : jet && left > 15000 ? 1.9 : 1.33) : S.cruise * 0.96, dt); if (jet && near && a.now.cas > S.approach * (left < 9000 ? 1.25 : left > 15000 ? 2 : 1.45)) { o.brake = 1; o.throttle = Math.min(o.throttle, 0.05); }
        if (left < 3200 && a.now.cas < S.approach * 1.6) o.flaps = left < 1300 && a.now.cas < S.approach * 1.35 ? 2 : 1; return false;
      }
      // Low over the land, as fast as it goes, until height and speed together are just what the flaps can still take away before the strip.
      const safe = this.lowest(700) + clamp(36 + left * 0.025, 36, 72), want = gateHigh + left * 0.05, height = Math.max(Math.min(clamp(want, safe, safe + 30), Math.max(safe - 30, roof)), Math.min(want, gateHigh - Math.max(0, left - 500) * this.slope * 0.6), left > 1500 ? p.y + this.short() + 60 : -1e9), end = this.slowly * 1.06, thin = a.now.tas / Math.max(1, a.now.cas);
      const D = Math.max(0, left + app.final + MORE - 120), may = Math.sqrt(end * end + 2 * G * Math.max(0, 0.115 * Math.min(D, 800) + 0.062 * Math.max(0, D - 800) - Math.max(0, p.y - s.ay - 8))) / thin, speed = clamp(may, S.approach * 1.14, S.cruise * 1.14), fast = a.now.cas - speed;
      this.guard(this.bearing(), height, speed, dt); if (fast > 2 && !this.dodge) { o.throttle = Math.min(o.throttle, 0.04); this.lever = Math.min(this.lever, 0.1); if (a.now.cas < S.approach * 1.62) o.flaps = a.now.cas < S.approach * 1.44 ? (left < 1200 ? 3 : 2) : 1; } else if (left < 700 && a.now.cas < S.approach * 1.35 && p.y > gateHigh - 25) o.flaps = 2; return false;
    }
    const goal = { x: g.x, z: g.z }, d = Math.hypot(goal.x - p.x, goal.z - p.z); if (!this.path.length) this.path = this.way(p, goal, 0, null);
    if (d < (g.near ?? Math.max(60, a.now.tas * 1.4, S.cruise > 150 ? a.now.tas ** 2 / 28 : 0))) { // a jet needs kilometres to turn: passing by is arriving
      this.path = [goal]; this.at = 0; return true; }
    this.follow2(); if (g.height === undefined && this.gaining(true)) { this.spiral(dt); return false; }
    this.guard(this.bearing(), g.height ?? Math.max(this.lowest(1600) + 160, p.y + this.short() + 70), g.speed ?? S.cruise, dt); return false;
  }
  /** Like steer, but with an eye on the mountains. */
  private guard(heading: number, height: number, speed: number, dt: number): void { if (!this.heed(null, heading, height, dt)) this.steer(heading, height, speed, dt); }
  /** Metres it climbs per metre flown, at this height and weight. */
  private get slope(): number { const a = this.a; return (a.spec.speeds.cruise > 150 ? 0.25 : 0.078) * clamp((density(a.position.y) / 1.225 - 0.45) / 0.55, 0.2, 1) * Math.min(1, (a.usual / a.mass) ** 1.5) * (1 - 0.65 * (a.ice ?? 0)); }
  /**
   * Plays the next seconds in the head: turning towards a heading, or with a bank that is held, going for a height. Returns the smallest
   * height over the land on that way, less a margin that grows with time; `end` is where it points then.
   */
  private foresee(bank: number | null, heading: number, height: number, seconds: number): number {
    const a = this.a, n = a.now, p = a.position, V = Math.max(20, n.ground), S = a.spec.speeds, jet = S.cruise > 150, most = this.lean; let track = n.track * RAD, b = n.bank * RAD, x = p.x, z = p.z, y = p.y, up = -n.sink, spare = Math.max(0, (n.cas ** 2 - (S.climb * 0.95) ** 2) / (2 * G)) * 0.6, worst = 1e9; const h0 = Math.max(0, n.height - 2) * 0.45;
    for (let t = 1; t <= seconds; t++) {
      b += clamp((bank ?? clamp(wrap(heading - track) * (jet ? 1.25 : 2), -most, most)) - b, -0.5, 0.5); track += (G * Math.tan(b)) / V; const more = Math.min(spare, 4), can = V * this.slope * (1.25 - 0.25 / Math.max(0.5, Math.cos(b)) ** 2) + more; spare -= more; up += clamp(clamp((height - y) * 0.1, -5.5, can) - up, -2.5, 2.5);
      x += Math.sin(track) * V; z -= Math.cos(track) * V; y += up; worst = Math.min(worst, y - a.land(x, z) - Math.min(12 + 1.6 * t, h0 + 2.2 * t));
    }
    this.end = track; return worst;
  }
  private end = 0;
  private dodge: { bank: number | null } | null = null;
  /** Takes over when the plan would end in a hillside: the turn that keeps the most air under the wheels, climbing. True while it does. */
  private heed(bank: number | null, heading: number, height: number, dt: number): boolean {
    const a = this.a, p = a.position, n = a.now, S = a.spec.speeds, was = this.dodge;
    if ((this.look -= dt) <= 0) {
      this.look = 0.3; const T = 15;
      if (this.foresee(bank, heading, height, T) < (was ? 25 : 0)) {
        let top = -1e9, best: number | null = null; const lim = clamp(0.1 + n.height * 0.014, 0.12, 0.85); for (const q of [null, 0, 0.35, -0.35, 0.62, -0.62, 0.85, -0.85]) { const b = q === null ? q : clamp(q, -lim, lim), gap = this.foresee(b, heading, p.y + 300, T), c = Math.min(gap, 45) - Math.abs(wrap(this.end - heading)) * 3 - Math.abs(b ?? 0) * 3 + (was && (was.bank === b || (b !== null && was.bank !== null && b * was.bank > 0)) ? 12 : 0); if (c > top) { top = c; best = b; } }
        this.dodge = { bank: best }; this.need = 1.2;
      } else if ((this.need -= 0.3) <= 0) this.dodge = null;
    }
    const d = this.dodge; if (!d) return false; if (d.bank === null) { this.steer(heading, p.y + 200, S.climb, dt, true); return true; }
    this.aim(d.bank, clamp((n.cas - S.climb * 0.93) * 0.6 + 2, n.height < 35 ? 0.2 : -1.5, S.cruise > 150 ? 25 : 8), dt); this.out.flaps = 0; this.out.throttle = 1; this.lever = 0.9; this.want = heading; return true;
  }
  /** Metres missing to clear the way that is left, climbing as well as it can. Above 0: gain height first. */
  private short(): number {
    if (this.time - this.shortAt < 0.5) return this.shortOf; this.shortAt = this.time;
    const a = this.a, p = a.position, S = a.spec.speeds, k = this.slope; let worst = -1e9, d = 0, q: XZ = p; void S;
    for (let i = this.at; i < this.path.length && d < 9000; i++) { const r = this.path[i], l = Math.max(1, Math.hypot(r.x - q.x, r.z - q.z)), nx = (r.x - q.x) / l, nz = (r.z - q.z) / l; for (let s = d ? 0 : 150; s < l && d + s < 9000; s += 110) for (const w of [-90, 0, 90]) worst = Math.max(worst, a.land(q.x + nx * s - nz * w, q.z + nz * s + nx * w) + (this.patient ? Math.min(95, 35 + (d + s) * 0.08) : Math.min(75, 22 + (d + s) * 0.06)) - (p.y + (d + s) * k)); d += l; q = r; }
    // The place where the last straight begins has a height of its own.
    const app = this.app; if (app && d < 9000) worst = Math.max(worst, app.strip.ay + Math.tan(app.angle) * (app.final + MORE) - 22 - (p.y + Math.max(0, d - 100) * k));
    return (this.shortOf = worst);
  }
  private shortAt = -9; private shortOf = 0;
  /** Whether to circle for height first. Once begun it goes on until there is some to spare and the nose points the right way. */
  private gaining(far: boolean): boolean {
    const s = this.short(); if (!this.well) return far && s > 0; const off = Math.abs(wrap(this.bearing() - this.a.now.track * RAD)); if (s < (this.patient ? -45 : -8) && off < 0.4 || s < -110 && off < 0.9) { this.well = null; return false; } return true;
  }
  /** Circles over the lowest ground around, to gain height before a ridge or to lose it before a landing. */
  private well: (XZ & { way: number; r: number }) | null = null;
  /** The best circle near some places: over the lowest land, tight between steep hills, wide where there is room. */
  private hollow(near: readonly XZ[], speed: number): XZ & { way: number; r: number } {
    const a = this.a, p = a.position, h = a.now.track * RAD; let low = Infinity, best = { ...near[0], way: 1, r: (speed * speed) / (G * 0.52) };
    for (const [tan, price] of [[0.52, 0], [0.86, 25]]) { const r = (speed * speed) / (G * tan); for (const c of near) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx * r * 0.9, z = c.z + dz * r * 0.9; let top = -1e9; for (let i = 0; i < 12; i++) for (const k of [0.8, 1.05, 1.35]) { const q = (i * Math.PI) / 6; top = Math.max(top, a.land(x + Math.sin(q) * r * k, z - Math.cos(q) * r * k) - (k > 1.2 ? 30 : 0)); }
      const cost = top + Math.hypot(x - p.x, z - p.z) * 0.03 + price + Math.max(0, top + 35 - p.y) * 3; if (cost < low) { low = cost; const side = (x - p.x) * Math.cos(h) + (z - p.z) * Math.sin(h); best = { x, z, way: side >= 0 ? 1 : -1, r }; }
    } }
    return best;
  }
  /** One step on the circle, going up or down by so many m/s. */
  private circle(w: XZ & { way: number; r: number }, vs: number, speed: number, dt: number): void {
    const a = this.a, p = a.position, dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), out = Math.atan2(dx, -dz), V = Math.max(15, a.now.tas), to = d > w.r * 1.8 ? out + Math.PI - w.way * Math.asin(clamp(w.r / d, 0, 1)) : out + w.way * (Math.PI / 2 + clamp((d - w.r) / w.r, -0.8, 0.8));
    const S = a.spec.speeds, slow = a.now.cas - Math.min(speed, S.climb) * 0.95, up = vs > 0 ? clamp(slow * 0.6 + 2, -1.5, vs) : vs, lean = d < w.r * 1.8 ? (w.way * V * V) / (G * w.r) : 0, e = wrap(to - a.now.track * RAD);
    const most = Math.min(0.8, Math.atan((V * V) / (G * w.r)) * 1.25), bank = clamp(Math.atan(lean) + e * 1.1, -most, most); if (a.now.height > 12 && this.heed(d > w.r * 1.8 ? null : bank, to, p.y + vs * 15, dt)) return; this.aim(bank, up, dt); this.out.flaps = 0; this.want = a.now.track * RAD;
    if (vs > 0) { this.out.throttle = 1; this.lever = 0.9; } else { this.lever += (clamp(a.spec.cruise * 0.62 + (speed - a.now.cas) * 0.05 + vs * 0.03, 0.05, 0.9) - this.lever) * Math.min(1, dt); this.out.throttle = this.lever; }
  }
  private spiral(dt: number): void {
    if (this.a.now.height < 60 && !this.well && this.rising(this.a.now.track * RAD) > 0.03) { this.low(this.a.now.track * RAD, dt); return; }
    const a = this.a, v = a.spec.speeds.climb; this.well ??= this.hollow(this.floors(), v); this.circle(this.well, 6, v, dt);
  }
  private rejoin = false;
  private sinking: (XZ & { way: number; r: number }) | null = null;
  private under(w: XZ & { r: number }): number { let y = -1e9; for (let i = 0; i < 12; i++) for (const k of [0.8, 1.1]) { const q = (i * Math.PI) / 6; y = Math.max(y, this.a.land(w.x + Math.sin(q) * w.r * k, w.z - Math.cos(q) * w.r * k)); } return y; }
  /** Height it may have at the gate and still come down in time. */
  private fits(p: Approach): number { return p.strip.ay + Math.max(Math.tan(p.angle), STEEP) * (p.final + MORE + p.touch) + 6; }

  /** Highest land within a corridor of the way that is left, for some distance ahead. */
  private lowest(far: number): number {
    const a = this.a, p = a.position; if ((this.time - this.sawAt) < 0.5) return this.saw; this.sawAt = this.time;
    let y = a.land(p.x, p.z), d = 0, q: XZ = p; for (let i = this.at; i < this.path.length && d < far; i++) { const r = this.path[i], l = Math.hypot(r.x - q.x, r.z - q.z), nx = (r.x - q.x) / Math.max(1, l), nz = (r.z - q.z) / Math.max(1, l); for (let s = 0; s < l && d + s < far; s += 120) for (const w of [-70, 0, 70]) y = Math.max(y, a.land(q.x + nx * s - nz * w, q.z + nz * s + nx * w)); d += l; q = r; }
    return (this.saw = y);
  }
  private saw = 0; private sawAt = -9;
  /** Moves along the path; returns metres left. */
  private follow2(): number {
    const p = this.a.position, r = Math.max(70, this.a.now.tas * 2.2); while (this.at < this.path.length - 1 && Math.hypot(this.path[this.at].x - p.x, this.path[this.at].z - p.z) < r) this.at++;
    // Skip corners that are already behind.
    while (this.at < this.path.length - 1) { const q = this.path[this.at], n = this.path[this.at + 1]; if ((n.x - q.x) * (p.x - q.x) + (n.z - q.z) * (p.z - q.z) > 0) this.at++; else break; }
    let d = 0, q: XZ = p; for (let i = this.at; i < this.path.length; i++) { d += Math.hypot(this.path[i].x - q.x, this.path[i].z - q.z); q = this.path[i]; } return d;
  }
  private bearing(): number {
    const a = this.a, p = a.position, q = this.path[this.at] ?? p, V = Math.max(20, a.now.ground);
    // How hard to turn towards a point that far ahead, so that a curve is held and not cut or overshot.
    this.gain = a.spec.speeds.cruise > 150 || this.patient ? 1.25 : clamp((2 * V * V) / (G * clamp(Math.hypot(q.x - p.x, q.z - p.z), 70, V * 3.2)), 1.5, 3.2);
    return Math.atan2(q.x - p.x, -(q.z - p.z));
  }
  private gain = 1.5;
  /** His way to a strip for somebody else at the stick: which end, how long a last straight, and the points between the mountains that lead to where it begins. */
  plan(r: Route, finals: readonly number[]): { strip: Strip; final: number; path: readonly XZ[] } { const app = this.choose(r, finals); return { strip: app.strip, final: app.final + MORE, path: this.way(this.a.position, this.gate(app, MORE), 0, null) }; }
  private radius(): number { const v = this.a.spec.speeds.approach * 1.3; return (v * v) / (G * (this.a.spec.speeds.cruise > 150 || this.patient ? 0.5 : 0.76)); }

  /** A way between the hills: a coarse map of the land, and the cheapest path over it. */
  private way(from: XZ, to: XZ, _h: number, app: Approach | null): XZ[] {
    const a = this.a, d = Math.hypot(to.x - from.x, to.z - from.z), roof = Math.min(a.air.base - 90, 1e6), y0 = (a.position.y);
    const end = (p: XZ, h: number): XZ[] => (app ? curve(p.x, p.z, h, to.x, to.z, app.strip.heading, this.radius(), 90, (q) => this.hilly(q, app)) : [to]);
    const clear = (p: XZ, q: XZ) => { const l = Math.hypot(q.x - p.x, q.z - p.z); for (let s = 0; s < l; s += 200) { const y = a.land(p.x + ((q.x - p.x) * s) / l, p.z + ((q.z - p.z) * s) / l); if (y + 90 > Math.max(y0 + s * 0.05, y0) || y + 60 > roof) return false; } return true; };
    if (app) { const q = end(from, a.now.track * RAD); let s0 = 0, l: XZ = from, open = true; for (const x of q) { s0 += Math.hypot(x.x - l.x, x.z - l.z); l = x; const y = a.land(x.x, x.z); if (y + clamp(18 + s0 * 0.07, 20, 60) > y0 + Math.max(0, s0 - 200) * this.slope * 0.75 || y + 60 > roof) { open = false; break; } } if (open) return q; }
    if (d < 1800 || clear(from, to)) return d < 1500 || !app ? end(from, a.now.track * RAD) : this.join(from, to, app, end);
    const N = 48, size = Math.max(d * 1.5, 4000) / N, cx = (from.x + to.x) / 2, cz = (from.z + to.z) / 2, X = (i: number) => cx + (i - N / 2 + 0.5) * size, Z = (j: number) => cz + (j - N / 2 + 0.5) * size, cell = (p: XZ) => clamp(Math.floor((p.x - cx) / size + N / 2), 0, N - 1) + N * clamp(Math.floor((p.z - cz) / size + N / 2), 0, N - 1);
    const land = new Float32Array(N * N), cost = new Float32Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) land[i + N * j] = a.land(X(i), Z(j));
    const s = cell(from), t = cell(to), open = [s]; cost[s] = 0;
    const ceiling = Math.min(roof, Math.max(y0, land[s], land[t]) + 1500);
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[k]]) k = i; const c = open.splice(k, 1)[0]; if (done[c]) continue; done[c] = 1; if (c === t) break;
      const i = c % N, j = (c / N) | 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if (!u && !v) continue; const m = i + u, q = j + v; if (m < 0 || q < 0 || m >= N || q >= N) continue; const e = m + N * q, l = Math.hypot(u, v) * size, y = land[e] + 110, w = cost[c] + l * (1 + Math.max(0, y - y0) / 260 + (y > ceiling ? 14 + (y - ceiling) / 40 : 0)); if (w < cost[e]) { cost[e] = w; back[e] = c; open.push(e); } }
    }
    const raw: XZ[] = []; for (let c = t; c >= 0 && c !== s; c = back[c]) raw.unshift({ x: X(c % N), z: Z((c / N) | 0) }); raw.pop();
    // Straighten: skip corners when the land between allows it.
    const top = (p: XZ, q: XZ) => { let y = -1e9; const l = Math.hypot(q.x - p.x, q.z - p.z); for (let r = 0; r <= l; r += size * 0.5) y = Math.max(y, a.land(p.x + ((q.x - p.x) * r) / Math.max(1, l), p.z + ((q.z - p.z) * r) / Math.max(1, l))); return y; };
    const out: XZ[] = []; let p: XZ = from, i = 0; while (i < raw.length) { let k = i, y = top(p, raw[i]); for (let j = i + 1; j < Math.min(raw.length, i + 14); j++) { y = Math.max(y, top(raw[j - 1], raw[j])); if (top(p, raw[j]) <= y + 25) k = j; } out.push(raw[k]); p = raw[k]; i = k + 1; }
    while (app && out.length && Math.hypot(out[out.length - 1].x - to.x, out[out.length - 1].z - to.z) < this.radius() * 3) out.pop();
    const q = out[out.length - 1] ?? from, h = out.length ? Math.atan2(q.x - (out[out.length - 2] ?? from).x, -(q.z - (out[out.length - 2] ?? from).z)) : a.now.track * RAD; return [...out, ...end(q, h)];
  }
  private join(from: XZ, to: XZ, app: Approach, end: (p: XZ, h: number) => XZ[]): XZ[] { const d = Math.hypot(to.x - from.x, to.z - from.z), k = Math.max(0, d - this.radius() * 4) / d, q = { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k }; void app; return k > 0.05 ? [q, ...end(q, Math.atan2(to.x - from.x, -(to.z - from.z)))] : end(from, this.a.now.track * RAD); }
  /** Price of flying a curved arrival over high ground, in metres of detour. */
  private hilly(p: XZ[], app: Approach): number { let c = 0, s = 0; const y = app.strip.ay + Math.tan(app.angle) * app.final; for (let i = p.length - 1; i >= 0; i -= 2) { const h = this.a.land(p[i].x, p[i].z) + 70 - (y + 20 + s * 0.05); if (h > 0) c += h * 14; s += 180; } return c; }

  // ---------------------------------------------------------------------------------------------- landing
  /** The quick way did not work, or ice or thin air leave nothing to spare: a long straight, and time to slow down. */
  private get patient(): boolean { return this.tries + this.rounds > 0 || (this.a.ice ?? 0) > 0.35 || (this.goal?.do === 'land' && density(this.goal.route.at(0).point.y) < 0.955); }
  private rounds = 0;
  /** Which end, how steep, and how long a last straight (one of `finals`): the shortest way in that hills, wind and the length of the strip allow. */
  choose(r: Route, finals?: readonly number[]): Approach {
    const a = this.a, p = a.position, S = a.spec.speeds, w = this.wind(), jet = S.cruise > 150, h0 = a.now.track * RAD, R = this.radius(), size = Math.max(1, S.approach / 36); const ends: (Approach | null)[] = [null, null], mid = r.at(r.length / 2).point, hold = a.grip?.(mid.x, mid.z) ?? 1;
    for (const back of [false, true]) {
      const s = stripOf(r, back), head = -(w.x * s.dx + w.z * s.dz), near = clamp(s.length * 0.2 - 62 + Math.max(0, s.slope) * 500, 8, 80), base = Math.tan(a.spec.glide * RAD), tail = Math.max(0, -head);
      // A hump just before the strip: aim further down it, as far as the length allows.
      for (const touch of [near, near + 45, near + 90, near + 135]) if (touch === near || touch < s.length * 0.4) for (const final of finals ?? (jet ? [9000, 7000, 5200, 3800] : this.patient ? [3200, 2400, 1700, 1150] : [1700, 1150, 850, 620].map((x) => x * size))) {
        let steep = base; for (let d = 30; d <= final + MORE; d += d < 120 ? 18 : 90) for (const q of d < 100 ? [-9, 0, 9] : [-60, 0, 60]) { const y = a.land(s.ax - s.dx * d - s.dz * q * Math.min(1, d / 300), s.az - s.dz * d + s.dx * q * Math.min(1, d / 300)) + (d < 100 ? 3.2 : 0) + clamp((d - 50) * (jet ? 0.045 : 0.13), 0, 30) + d * 0.004; steep = Math.max(steep, (y - s.ay - s.slope * touch) / (d + touch)); }
        const gx = s.ax - s.dx * (final + MORE), gz = s.az - s.dz * (final + MORE), may = s.ay + Math.max(steep, STEEP) * (final + MORE + touch) + 6; let rim = -1e9; for (let i = 0; i < 8; i++) for (const k of [350, 750]) rim = Math.max(rim, a.land(gx + Math.sin(i * 0.785) * k, gz - Math.cos(i * 0.785) * k) - (k > 500 ? 40 : 0));
        // Metres to fly: to the gate, with both turns, and down the last straight.
        const d = Math.hypot(gx - p.x, gz - p.z), to = Math.atan2(gx - p.x, -(gz - p.z)), way = d + R * (d < 300 ? 0 : Math.abs(wrap(to - h0))) * 0.6 + R * Math.abs(wrap(s.heading - (d < 300 ? h0 : to))) + final;
        const shut = Math.max(0, rim + 70 - may), walls = Math.max(0, this.obstacle(s.bx, s.by, s.bz, s.dx, s.dz, 1500) - 0.09), roll = Math.max(0, (150 / hold) * ((S.approach + tail) / S.approach) ** 2 * (s.slope < -0.02 ? 1.5 : 1) + 90 - (s.length - touch + near) * 0.8);
        const cost = Math.max(0, steep - base) * 1500 + Math.max(0, Math.atan(steep) / RAD - 7) * 260 + tail * tail * 2.4 - Math.min(head, 6) * 2.5 - s.slope * 420 + Math.max(0, -s.slope - 0.015) * 900 + (back ? 16 : 0) + roll * 0.9 + walls * 160 + (touch - near) * 0.07 + way * (jet || this.patient ? 0.002 : 0.028) + shut * 1.4;
        const e = +back, best = ends[e]; if (!best || cost < best.cost) ends[e] = { strip: s, angle: Math.min(Math.atan(steep), 9 * RAD), final, touch, cost };
      }
    }
    const [one, two] = ends as [Approach, Approach];
    // From far away the nearer end may lie behind a mountain: compare what the ways there really cost.
    if (!jet && Math.hypot(one.strip.ax - p.x, one.strip.az - p.z) > 5000 && Math.abs(one.cost - two.cost) < 400) for (const e of [one, two]) { let top = -1e9, long = 0, q: XZ = p; for (const x of this.way(p, this.gate(e, MORE), 0, e)) { const l = Math.hypot(x.x - q.x, x.z - q.z); for (let d = 0; d < l; d += 300) top = Math.max(top, a.land(q.x + ((x.x - q.x) * d) / l, q.z + ((x.z - q.z) * d) / l)); long += l; q = x; } e.cost += Math.max(0, top + 70 - p.y) * 0.25 + long * 0.004; }
    return one.cost <= two.cost ? one : two;
  }
  private gate(p: Approach, more: number): XZ { const s = p.strip, d = p.final + more; return { x: s.ax - s.dx * d, z: s.az - s.dz * d }; }
  private toTouch(p: Approach): number { return p.touch - along(p.strip, this.a.position.x, this.a.position.z); }

  private descend(dt: number): void {
    const a = this.a, p = a.position, app = this.app!, s = app.strip, n = a.now, o = this.out, S = a.spec.speeds, d = this.toTouch(app), off = beside(s, p.x, p.z), V = Math.max(15, n.tas), ground = s.ay + s.slope * (d > 0 ? app.touch : app.touch - d), want = ground + Math.max(0, d) * Math.tan(app.angle) + 1.6;
    const jet = S.cruise > 150, end = this.slowly * clamp(s.length / 460, 0.92, 1) * (1 + 0.025 * (3 - Math.min(3, o.flaps))) + Math.min(4, a.air.roughness * 1.2 * 0 + this.gusty()), closing = Math.max(12, Math.hypot(a.velocity.x, a.velocity.z)), e = p.y - want;
    // Fast at first; full flaps take the speed away on the way down, more slowly the steeper it is.
    const v0 = jet || this.patient ? end : Math.min(S.approach * 1.34, Math.sqrt(end * end + 2 * G * clamp(0.125 - Math.tan(app.angle), 0.02, 0.07) * Math.max(0, d - 190)));
    o.flaps = n.cas < S.approach * 1.5 ? (d < app.final * 0.55 || e > 12 || app.angle > 5.5 * RAD || (!jet && n.cas > v0 + 1) ? 3 : 2) : 1;
    // Line: aim at a point ahead on the centre line. Height: the glide path, corrected.
    const reach = clamp(V * 6.5, 150, 420), aim = s.heading - Math.atan2(off, reach) - clamp((off - this.last) / dt / V, -0.2, 0.2) * 0.6; this.last = off;
    const turn = wrap(aim - n.track * RAD), hard = jet || this.patient ? 0.42 : d > 260 ? 0.62 : 0.45, bank = clamp(turn * (hard > 0.5 ? 2.1 : 1.5), -hard, hard), slow = n.cas - v0, sink = clamp(closing * Math.tan(app.angle) + e * 0.16, e < -6 ? -3.5 : 0.2, Math.max(4.5, closing * 0.17) * (slow > 6 && d > 250 ? clamp(1 - (slow - 6) * 0.05, 0.55, 1) : 1));
    // Still turning onto the line: is there a hill in the way?
    if (d > 380 && Math.abs(wrap(s.heading - n.track * RAD)) > 0.25 && (this.look -= dt) <= 0) { this.look = 0.3; if (this.foresee(null, s.heading, want - 6, clamp((d - 300) / V, 2, 9)) < -6) return this.again(); }
    this.aim(bank, -sink + (slow < -1 ? slow * 0.5 : 0), dt);
    this.lever = clamp(this.lever + ((v0 - n.cas) * 0.035 - clamp((n.cas - this.lastV) / dt, -3, 3) * 0.035 + clamp(-e, -20, 20) * 0.0022) * dt, 0, 0.9); this.lastV = n.cas; o.throttle = clamp(this.lever + (v0 - n.cas) * 0.045 - e * 0.012, 0, 1);
    const h = p.y - a.land(p.x, p.z);
    // A bad approach is thrown away, not saved.
    if (d < 420 && d > 60 && (Math.abs(off) > 14 + d * (jet || this.patient ? 0.06 : 0.035 + d * 0.00022) || e > 16 + d * 0.07 || e < -14 - d * 0.02 || (Math.abs(n.bank) > 32 && (jet || this.patient || d < 230))) || d < -s.length * 0.35 || (e < -70 && d > 420)) return this.again();
    const close = Math.max(0, n.sink + V * s.slope); if (h < clamp(2.4 + close * 0.7 + close * close * 0.2, 5, 26) && d < 240) { this.phase = 'flare'; this.sank = n.sink; }
  }
  private lastV = 0; private sank = 0;
  private gusty(): number { return Math.min(4, Math.hypot(this.wind().x, this.wind().z) * 0.25); }
  private again(): void { this.tries++; this.phase = 'climbing'; this.here = this.app!.strip; this.path = []; this.at = 0; this.circling = 0; this.sinking = null; this.windAt = null; if (this.tries % 2 === 0) this.app = null; this.lever = 1; }
  private flare(dt: number): void {
    const a = this.a, p = a.position, app = this.app!, s = app.strip, n = a.now, o = this.out, V = Math.max(12, n.tas), h = Math.max(0, p.y - a.land(p.x, p.z) - (a.tailwheel ? 1.3 : 1.1)), off = beside(s, p.x, p.z), drift = -a.velocity.x * s.dz + a.velocity.z * s.dx, rot = wrap(s.heading - n.heading * RAD);
    o.flaps = 3; o.throttle = Math.max(0, o.throttle - dt * 0.7); this.lever = o.throttle;
    const sink = 0.3 + 0.36 * h - s.slope * V; // along the ground, also when that rises
     this.fly(clamp(-off * 0.018 - drift * 0.075, -0.16, 0.16), Math.min(n.pitch * RAD + clamp((n.sink - (this.sank - n.sink) / dt * 0.65 - sink) * 0.055, -0.012, 0.12), (a.tailwheel ? 11.5 : 9) * RAD + Math.max(0, s.slope)), dt); this.sank = n.sink;
    // Straighten the nose along the strip just before the wheels touch, the low wing into the wind.
    if (h < 1.8) o.yaw = clamp(rot * 2.6, -0.8, 0.8);
    if (a.onGround) { this.phase = 'stopping'; this.rolled = 0; } else if (along(s, p.x, p.z) > Math.min(s.length * 0.62, s.length - 215) && h > 0.5) this.again();
  }
  private stop(): boolean {
    const a = this.a, p = a.position, s = this.app?.strip ?? this.here!, n = a.now, o = this.out, off = beside(s, p.x, p.z), v = Math.max(6, n.ground), e = wrap(s.heading - clamp(off / (v * 2), -0.2, 0.2) - n.heading * RAD); this.rolled += 1 / 60;
    const hands = a.assist === 'expert', S = a.spec.speeds; o.throttle = 0; o.roll = 0; o.pitch = hands ? clamp(this.stick(0.65), 0, 0.9) * clamp((S.off * 0.8 - n.cas) / (S.off * 0.25), 0, 1) : a.tailwheel && a.onGround && n.cas < S.off * 0.8 ? 0.7 : 0; /* whoever trims himself has to hold the nose up while he brakes */ if (a.onGround && this.rolled > 0.4) o.flaps = 0; // weight on the wheels, not on the wing
    o.yaw = Math.abs(e) > 0.015 ? clamp(e * 2.2, -0.8, 0.8) : 0;
    const room = s.length - along(s, p.x, p.z), stopIn = (n.ground * n.ground) / (2 * Math.max(8, room - 25)); o.brake = this.rolled < (s.length < 460 ? 0.25 : 0.8) ? 0 : n.ground < 6 ? 0.8 : clamp(0.35 + stopIn * 0.32, 0.35, 1); if (!a.onGround && n.height > 3.5 && n.cas > a.spec.speeds.off * 0.8) { this.phase = this.app ? 'flare' : 'climbing'; this.want = n.heading * RAD; }
    if (hands) { const most = clamp(8 / Math.max(1, n.ground), 0.12, 0.8); o.yaw = clamp(o.yaw, -most, most); o.brake = Math.abs(n.bank) > 7 || n.pitch < (a.tailwheel ? 4 : -4) ? 0 : Math.min(o.brake, n.cas > S.off * 0.75 ? 0.25 : 0.65); }
    if (n.ground < 0.5) { this.phase = 'stopped'; this.lever = 0; this.windAt = null; return !!this.app; } return false;
  }

  // ---------------------------------------------------------------------------------------------- with others
  private lag = 0;
  /** Keeps a place beside, or behind, somebody who moves. */
  private follow(g: Goal & { do: 'follow' }, dt: number): boolean {
    const a = this.a, p = a.position, w = g.who, h = w.heading * RAD, s = Math.sin(h), c = Math.cos(h), x = w.position.x + g.right * c - g.back * s, z = w.position.z + g.right * s + g.back * c, y = w.position.y + g.up, speed = Math.hypot(w.velocity.x, w.velocity.z), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), front = dx * s - dz * c, side = dx * c + dz * s;
    // Far away: cut the corner. Close: fly the same way and close the gap gently.
    const t = clamp(d / Math.max(20, a.now.tas), 0, 12), far = d > 260, to = far ? Math.atan2(dx + w.velocity.x * t, -(dz + w.velocity.z * t)) : h + clamp(side / 90, -0.5, 0.5), floor = a.land(p.x, p.z) + (g.chase ? 25 : 45);
    const drift = a.now.tas - a.now.ground, want = Math.max(a.spec.speeds.approach - drift, speed + clamp(front * 0.09, -9, far ? 60 : 12)); this.guard(to, Math.max(floor, y), want + drift, dt);
    if (!far) { this.lag = clamp(this.lag + clamp(front, -25, 25) * 0.0011 * dt, -0.35, 0.35); this.out.throttle = clamp(a.spec.cruise + this.lag + (want - a.now.ground) * 0.09 + (y - p.y) * 0.012, 0, 1); }
    return d < 25;
  }
}

/** Flies a helicopter: up, over the hills, slower and slower, down on the spot. Uses the same stick, pedals and lever as a player. */
export class RotorPilot {
  phase: Phase = 'cruising';
  readonly out: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0.5, brake: 0, flaps: 0, boost: false, wheels: true, steady: true };
  tries = 0;
  private a: Flown;
  private goal: Goal | null = null;
  private side = 0;
  private hill = 0;
  private look = 0;
  constructor(a: Flown) { this.a = a; }
  knows(): void { /* it needs no strips */ }
  restart(): void { this.phase = this.a.onGround ? 'parked' : 'cruising'; }
  set(goal: Goal): void { const g = this.goal as any, n = goal as any; if (g && g.do === n.do && g.route === n.route && g.x === n.x && g.z === n.z && g.who === n.who) { this.goal = goal; return; } this.goal = goal; this.phase = this.a.onGround ? 'parked' : 'cruising'; }
  private lever(up: number): void { const v = clamp(up, -1, 1); this.out.throttle = Math.abs(v) < 0.04 ? 0.5 : 0.5 + Math.sign(v) * 0.07 + v * 0.42; }
  step(dt: number): boolean {
    const a = this.a, n = a.now, p = a.position, o = this.out, g = this.goal, S = a.spec.speeds; o.roll = o.pitch = o.yaw = 0; if (!g) { if (a.onGround) o.throttle = 0; else this.lever(0); return false; }
    let x: number, z: number, y: number, lands = false, fast = S.cruise, near = 0; const h = n.heading * RAD;
    if (g.do === 'land') { const s = stripOf(g.route), m = Math.min(s.length * 0.35, 90); x = s.ax + s.dx * m; z = s.az + s.dz * m; y = s.ay + s.slope * m; lands = true; } else if (g.do === 'to') { x = g.x; z = g.z; y = g.height ?? a.land(x, z) + 40; fast = Math.min(g.speed ?? fast, S.cruise * 1.1); near = g.near ?? 25; }
    else if (g.do === 'route') { const q = g.route.nearest(p), l = g.route.length, d = q.distance + Math.max(40, n.ground * 4), r = g.route.at(g.route.closed ? d % l : Math.min(d, l), g.side ?? 0).point; x = r.x; z = r.z; y = g.height ?? Math.max(r.y, a.land(p.x, p.z) + 45); fast = Math.min(g.speed ?? fast, S.cruise * 1.1); } else { const w = g.who, c = Math.cos(w.heading * RAD), s = Math.sin(w.heading * RAD); x = w.position.x + g.right * c - g.back * s; z = w.position.z + g.right * s + g.back * c; y = Math.max(w.position.y + g.up, a.land(p.x, p.z) + 25); }
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), lead = g.do === 'follow' ? Math.hypot(g.who.velocity.x, g.who.velocity.z) : 0;
    if (a.onGround && (this.phase === 'stopping' || this.phase === 'stopped' || (lands && d < 12))) { this.phase = 'stopped'; o.throttle = 0; return n.ground < 0.8; }
    if (this.phase === 'parked') this.phase = 'climbing';
    if ((this.look -= dt) <= 0) { this.look = 0.4; const v = Math.max(12, n.ground), t = Math.atan2(dx, -dz); let top = a.land(p.x, p.z); for (const s of [1.5, 3, 5, 8, 12]) if (v * s < d + 20) for (const w of [-25, 0, 25]) top = Math.max(top, a.land(p.x + Math.sin(t) * v * s + Math.cos(t) * w, p.z - Math.cos(t) * v * s + Math.sin(t) * w)); this.hill = top; }
    const wait = this.hill + 18 > p.y && d > 30, want = Math.min(fast, lead + Math.sqrt(2 * 1.1 * Math.max(0, d - (lands ? 3 : near * 0.4)))) * (wait ? clamp((p.y - this.hill + 6) / 24, 0, 1) : 1) * (n.height < 8 && this.phase === 'climbing' ? 0.1 : 1);
    const to = Math.atan2(dx, -dz), turn = wrap(to - h), fwd = a.velocity.x * Math.sin(h) - a.velocity.z * Math.cos(h), across = a.velocity.x * Math.cos(h) + a.velocity.z * Math.sin(h), quick = n.ground > 13, off = lands && d < 16;
    if (off) { const vf = clamp((dx * Math.sin(h) - dz * Math.cos(h)) * 0.4, -3, 3), vs = clamp((dx * Math.cos(h) + dz * Math.sin(h)) * 0.4, -3, 3); o.pitch = clamp((fwd - vf) * 0.11, -0.5, 0.5); o.roll = clamp((vs - across) * 0.11, -0.5, 0.5); } else { o.pitch = clamp((fwd - want * Math.max(0.15, Math.cos(turn))) * 0.05 - 0.0035 * fwd, -0.85, 0.75); o.roll = quick ? clamp(turn * 1.5, -0.8, 0.8) : clamp(-across * 0.07, -0.5, 0.5); o.yaw = quick ? 0 : clamp(turn * 1.2, -0.8, 0.8); }
    if (Math.abs(o.pitch) < 0.06 && Math.abs(o.pitch) > 0.02) o.pitch = 0.065 * Math.sign(o.pitch);
    const cruise = Math.max(this.hill + 42, d < 350 ? y + clamp(d * 0.16, lands ? 7 : 0, 60) : y), down = lands && d < 5 && n.ground < 2.2; if (down) this.phase = 'flare'; else this.phase = n.height < 12 && d > 60 ? 'climbing' : 'cruising';
    this.lever(down ? (n.height > 12 ? -0.62 : -0.5) : (cruise - p.y) * 0.055 - (Math.abs(n.sink) > 1 ? -n.sink * 0.03 : 0)); if (down && n.height < 2.2) this.phase = 'stopping'; void this.side;
    return (g.do === 'to' && d < near) || (g.do === 'follow' && d < 25 && Math.abs(cruise - p.y) < 25) || (g.do === 'route' && !g.route.closed && d < 40 && g.route.nearest(p).distance > g.route.length - 40); // at the end of a road, or in its place beside the other; it flies on after that as well
  }
}
