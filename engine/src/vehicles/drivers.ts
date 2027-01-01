import { Vector3 } from 'three/webgpu';
import type { Driver, Game, Route, Target, Vehicle } from '../contract.ts';
import { Random } from '../core/random.ts';
import type { Afoot } from './afoot.ts';
import type { Car } from './car.ts';
import { onPicture } from './crew.ts';
import { damp, Line } from './line.ts';
import { tyre } from './physics.ts';
import { G } from './spec.ts';
import { type Other, type Self, shift, thread } from './thread.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Everybody a driver has to watch out for. */
export interface Company { readonly g: Game; readonly all: readonly Car[]; readonly time: number; /** Picture it is, and the one in which somebody last worked out the speeds for a wetter or drier road. */ readonly tick: number; tables: number; /** How wet the road is, 0..1. */ readonly wet: number; /** Who is on foot, and what is shut. */ readonly afoot: readonly Afoot[] }
/** Where a car is on a road, worked out at most once per step and shared by everyone who looks. */
export function onLine(c: Car, l: Line, now: number): { d: number; side: number; v: number; high: number } {
  const o = c as Car & { road?: { line: Line; at: number; d: number; side: number; v: number; high: number } };
  let r = o.road; if (r && r.line === l && r.at === now) return r;
  const fresh = !r || r.line !== l || now - r.at > 1.5; l.find(c.position, fresh ? null : r!.d); if (!r) r = o.road = { line: l, at: 0, d: 0, side: 0, v: 0, high: 0 };
  r.line = l; r.at = now; r.d = l.d; r.side = l.side; r.v = c.velocity.x * l.hx + c.velocity.z * l.hz; r.high = c.position.y - l.y; // above this road, or on another one that crosses it
  return r;
}

/** Turns "go through that point at this bend" into a steering input. */
function steerTo(car: Car, tx: number, tz: number, look: number, extra: number): number {
  const b = car.body, dx = tx - car.position.x, dz = tz - car.position.z, across = dx * b.rx + dz * b.rz, along = -(dx * b.bx + dz * b.bz), dist2 = Math.max(4, across * across + along * along), v = Math.max(1, b.speed);
  const bend = along < 0 ? Math.sign(across || 1) * 0.25 : (2 * across) / dist2, turn = bend * v; void look;
  const need = clamp((bend * v * v) / (car.spec.grip * car.body.wheels[0].foot.mu * G), -1, 1), slip = Math.sign(need) * slipFor(Math.abs(need)) * car.spec.peakSlip * RAD * 0.25;
  const drift = Math.atan2(b.slip, v); // the tail steps out: look where the car is really going
  return Math.atan(b.base * bend) + slip + clamp((turn - b.yaw) * clamp(2.4 / v, 0.03, 0.22), -0.12, 0.12) + (Math.abs(drift) > 0.05 ? (drift - Math.sign(drift) * 0.05) * 0.9 : 0) + extra;
}
/** Angle of the front wheels that makes the front tyres push sideways with `a` m/s2, whatever the car is doing right now. */
function push(car: Car, a: number, wet: number): number {
  const b = car.body, w = b.wheels[0], most = car.spec.grip * car.hold * w.foot.mu * damp(wet, b.speed) * G * car.press, braked = clamp((car.controls.brake * car.spec.brakes * G) / most, 0, 0.85), plain = Math.min(1, Math.abs(a) / most), share = Math.sign(a) * Math.max(plain, Math.min(0.8, plain / Math.sqrt(1 - braked * braked))), v = Math.max(3, b.speed), free = Math.atan2(b.slip + b.yaw * (b.cz - w.z), v);
  return free + Math.sign(share) * slipFor(Math.abs(share)) * car.spec.peakSlip * RAD * w.foot.slip;
}
/** Share of the grip that the last call of `keepTo` needs for going sideways. */
let asked = 0;
/** Keeps to a line along the road: the bend's own sideways force, plus what brings it back when it is off. `drift` and `push0` = m/s and m/s2 it means to move across. */
function keepTo(car: Car, l: Line, d: number, side: number, drift: number, push0: number, sign: number, wet: number, swing: number): number {
  const b = car.body, v = Math.max(1, b.speed), ahead = 0.1 + 0.04 * clamp(v / 60, 0, 1), p = car.position, q = car.velocity; l.at(d, side); const rx = -l.hz * sign, rz = l.hx * sign;
  // How far off it is, and how fast that changes, measured where it is now; the bend a moment ahead, because tyres and hands are late.
  const across = q.x * rx + q.z * rz, off = (l.x - p.x) * rx + (l.z - p.z) * rz + (drift - across) * ahead, k = l.at(d + sign * v * ahead, side).k * sign, tilt = l.lean * sign * G; // a banked road does part of the work
  const kp = 2.6 - 0.5 * clamp(v / 70, 0, 1), most = car.spec.grip * car.hold * b.wheels[0].foot.mu * damp(wet, b.speed) * G * 0.99 * car.press, bend = v * v * k, mend = clamp(kp * off + 2 * Math.sqrt(kp) * (drift - across) + push0, -swing, swing), want = clamp(bend + mend, -most, most); asked = Math.min(1, Math.abs(bend + mend + tilt) / most);
  // Turning faster or slower than the way asks for is damped, or the tail starts to wag.
  const a = clamp(want + tilt + 15 * (want / v - b.yaw), -most, most);
  if (v > 12) return push(car, a, wet);
  const near = clamp(4 + v * 0.6, 5, 12); l.at(d + sign * near, side); const slow = steerTo(car, l.x, l.z, near, 0), t = clamp((v - 7) / 5, 0, 1); return t > 0 ? slow + (push(car, a, wet) - slow) * t : slow;
}
/** How far the rubber must slip for a share of its grip: the tyre curve backwards. */
const table = Array.from({ length: 33 }, (_, i) => { let s = 0; while (s < 1 && tyre(s) < i / 32) s += 0.001; return s; });
const slipFor = (share: number): number => { const x = clamp(share, 0, 1) * 32, i = Math.min(31, Math.floor(x)); return table[i] + (table[i + 1] - table[i]) * (x - i); };

export interface FollowOptions {
  /** The speed it wants, 0..400; bends, traffic and its engine may allow less. */ kmh?: number; /** 0 learner .. 1 the best there is (0.75). */ skill?: number; /** Keeps to this lane, 0 is the leftmost. Without it to the one he is in, and along a list of places exactly to them. */ lane?: number; /** false: never passes anybody who drives in front of him. In a lane of his own he does not leave it, and whoever is slower in another one stays behind. */ overtake?: boolean;
  /** false: he drives on when somebody is on the road or a barrier is down. Without it he stops for both, as long as he keeps to a lane. */ careful?: boolean;
  /** The car it duels with: it stays about `ahead` metres in front of it (30; below 0: behind), comes back with all it has and lifts when it gets too far away. In the first seven seconds its engine is as strong as it must be to get away from him (not with help: 0). With `kmh: 150` or more, and without `lane`. */ duel?: Vehicle; ahead?: number;
  /** With `duel` only: how much more its engine and its `kmh` may give when it has fallen back: 0.1 = a tenth, 0 = nothing, and a faster car leaves it behind. Without it: an engine as strong as the other one's, and a tenth more. */ help?: number;
}
/** Whom it measures its speed by: a rival it duels with, or somebody it hunts. */
interface Mate { readonly who: Target; readonly ahead: number; /** null: as strong as they are. */ readonly help: number | null; /** Never past him: he counts for the whole width of the road. */ readonly hunts: boolean }
/**
 * Keeps a lane, or the racing line when it is in a hurry; brakes for bends by the grip the car really has, looks for a way past
 * slower ones, and makes the small mistakes of its skill.
 */
export class Follow implements Driver {
  readonly route: Route;
  skill: number;
  kmh: number;
  /** Metres along the route, and laps begun. */
  distance = 0;
  lap = 0;
  race: boolean;
  overtake: boolean;
  /** Stops for whoever is on the road, and for what is shut. */
  careful: boolean;
  /** Seconds this one has been stuck. */
  stuck = 0;
  /** Drives on the other side, against the route's direction. */
  against = false;
  private company: Company;
  private line: Line | null = null; /** @internal */ get line0(): Line { return (this.line ??= Line.of(this.route)); }
  private lane: number | null;
  /** Where on the road it wants to be, metres from the middle; null = on the fast line. */
  goal: number | null = null;
  /** @internal */ side = 0;
  private started = false;
  private speeds: Float32Array | null = null;
  private lanes: Float32Array | null = null;
  private speedsWet = 0; private speedsFor: unknown = null;
  private rng: Random | null = null;
  private think = 0;
  private wobble = 0; private wobbleTo = 0; private error = 1; private errorAt = -1;
  private free = 60; private ahead: Car | null = null; private gap = 1e9;
  private backing = 0; private tries = 0; private lost = 0;
  private blink = 0;
  /** Share of what the car could do in bends: from 0.95 up nearly all of it, at 0.85 about 88 %, at 0.5 a careful 60 %. */
  private pace = 1;
  /** How much grip it keeps in hand to steer round others: 1 when it comes up fast behind slow ones, little among equals, 0 alone. */
  private busy = 0; private crowd = 0;
  /** Sideways speed of the place it steers for, how hard its plan wants to brake (m/s2), and the lane and pedal it has decided on. */
  /** @internal */ mate: Mate | null = null; /** Speed it holds to be where it wants to be, and seconds since it began. */ private held = 999; private since = 0; private more = 1;
  /** Who hunts somebody and has this one drive for him while they are on a road. @internal */ for: Driver | null = null;
  /** This road leads onto another one, or whoever sent it out takes it off at the end: no stop there. @internal */ leads = false; /** Metres before the end at which he comes to rest. */ private readonly stops: number; /** Seconds of driving the wrong way or beside the road. */ private astray = 0;
  /** Seconds it still hurries for somebody behind. */ private hurry = 0; /** How far down the throttle may go on a wet road. */ private ease = 1; private readonly feet = [0, 0]; /** Speed and wish while it is on a rail. @internal */ rolling = 0; /** @internal */ wish = 0; /** @internal */ slide = 0; /** @internal */ push = 0; private slow = 0; private waits = 0; private chosen = -1; private pedal = 0; private swerve = 1.25; private most = 1.6;
  constructor(company: Company, route: Route, o: FollowOptions) {
    this.company = company; this.route = route; this.skill = 0; this.able(o.skill ?? 0.75); this.kmh = o.kmh ?? 400; const places = !!(route as { places?: boolean }).places; this.stops = places ? 0 : 12; this.lane = o.lane ?? (places && this.kmh < 150 ? (route.lanes - 1) / 2 : null); this.overtake = o.overtake ?? true; this.careful = o.careful ?? true;
    if (o.duel) this.mate = { who: o.duel, ahead: o.ahead ?? 30, help: o.help ?? null, hunts: false };
    this.race = o.lane === undefined && this.kmh >= 150;
  }
  /** From here on he drives as well as that. What the bends allow is reckoned anew, so a difference nobody would notice is passed over. @internal */
  able(skill: number): void { const s = clamp(skill, 0, 1); if (Math.abs(s - this.skill) < 0.01 && this.speeds) return; this.skill = s; const x = 1 - s, t = Math.min(1, x / 0.12); this.pace = 1 - 0.8 * x * t * t * (3 - 2 * t); this.speeds = null; }

  step(vehicle: Vehicle, dt: number): void {
    const car = vehicle as Car, b = car.body, l = (this.line ??= Line.of(this.route)), now = this.company.time, r = car.detour && car.detour !== this ? NOWHERE : onLine(car, l, now), v = b.speed, c = car.controls;
    car.followed = now; if (car.detour && car.detour !== this) { this.away = true; car.detour.step(car, dt); return; } if (this.away) this.rejoin();
    if (!this.rng) { this.rng = car.rng?.fork('driver') ?? new Random(1); this.wobble = this.rng.range(-1, 1); }
    if (car.waiting) { c.gear = undefined; c.steer = 0; c.brake = 1; c.handbrake = true; c.throttle = 0.35 + 0.3 * Math.sin(now * 6 + this.wobble * 9); return; }
    if (!this.started) { this.started = true; this.side = r.side; this.slide = 0; this.distance = r.d; if (this.lane === null && !this.race) this.lane = l.laneOf(r.side); }
    const moved = l.ahead(this.distance, r.d); if (l.closed && moved > 0 && r.d < this.distance - l.length / 2) this.lap++; this.distance = r.d;
    const rng = this.rng, s = this.skill, spec = car.spec, foot = b.wheels[0].foot, grip = spec.grip * car.hold * foot.mu * damp(this.wet, v) * 0.94, own = car.plan.half;
    car.pressed = this.race ? 0.95 : 0.25;
    if (this.mate) this.keepUp(car, l, r, dt);
    // ---- mind: ten times a second
    if ((this.think -= dt) <= 0) { this.think = 0.1; this.plan(car, l, r, v); }
    this.busy += clamp(this.crowd - this.busy, -dt * 0.8, dt * 2.5);
    // ---- where to be
    const look = clamp(5 + v * (this.race ? 0.42 : 0.55), 6, 55), edge = Math.max(0.2, l.half - own - 0.15), told = car.orders, mid = told?.side ?? this.goal ?? (this.race ? l.fast(r.d + look) : l.lane(this.lane ?? 0));
    // The place it steers for moves like a car does: sideways acceleration has a limit, well below a quarter of a g at speed.
    if (told?.side != null) { const q = clamp(v * 0.36, 1, v > 20 ? 3.2 : 5) * dt, was = this.side; this.side += clamp(mid - this.side, -q, q); this.slide = dt > 0 ? (this.side - was) / dt : 0; this.push = 0; }
    else if (!this.race || this.chosen >= 0) { if (!this.race) { this.swerve = 1.25; this.most = across(v, 1.8); } shift(this, mid, this.most, this.swerve, dt); }
    else { this.push = 0; const e = mid - this.side, a = swerveAt(v) * 0.85, most = clamp(v * 0.075, 0.6, 4.2), want = Math.sign(e) * Math.min(most, Math.sqrt(1.7 * a * Math.abs(e)), Math.abs(e) * 6); this.slide += clamp(want - this.slide, -a * dt, a * dt); this.side += this.slide * dt; }
    if ((this.wobble += (this.wobbleTo - this.wobble) * dt * 0.7, Math.abs(this.wobble - this.wobbleTo) < 0.1)) this.wobbleTo = rng.range(-1, 1);
    const sway = this.wobble * (0.06 + 0.36 * (1 - s)) * Math.min(1, l.half / 4) * (this.gap < 40 ? 0.4 : 1), t = told?.side != null ? this.side : clamp(this.side + sway, -edge, edge);
    // ---- how fast
    // What bends and brakes allow; again when the rain has changed, one car per picture.
    if (this.speedsFor !== spec || !this.speeds || (Math.abs(this.wet - this.speedsWet) > 0.04 && this.company.tables !== this.company.tick)) {
      this.company.tables = this.company.tick; this.speedsFor = spec; this.speedsWet = this.wet; const g0 = spec.grip * foot.mu * 0.94, g = g0 * (0.9 + 0.12 * s), down = (-(spec.lift[0] + spec.lift[1]) * 0.6 * g0) / (spec.mass * G), hand = 0.32 + 0.6 * s, wet = Math.round(this.wet * 20) / 20;
      this.speeds = l.speeds(g, down, g0 * spec.bite * hand, this.race, wet, spec.brakes * hand); this.lanes = this.race ? l.speeds(g * 0.95, down, g0 * spec.bite * hand, false, wet, spec.brakes * hand) : this.speeds;
    }
    const zone = Math.floor(r.d / 180); if (zone !== this.errorAt) { this.errorAt = zone; this.error = 1 + rng.bell(0.022 * (1 - s) + 0.003) + (s < 0.8 && rng.chance((1 - s) * 0.035) ? 0.07 : 0); } // now and then too brave
    const worse = Math.sqrt(car.hold), off1 = this.race && Math.abs(r.side - l.fast(r.d)) > 0.9, table = off1 ? this.lanes! : this.speeds, limit = (d: number) => l.limit(table, d) * this.pace * worse * Math.min(1.05, this.error) * (1 - 0.15 * this.busy), near = limit(r.d + v * 0.12), next = limit(r.d + v * 0.12 + 12), halt = this.race ? 0.55 * Math.min(spec.brakes, grip * spec.bite) * G : 2.2, last = Math.sqrt(2 * halt * Math.max(0, this.rest(l, r.d))), cap = Math.min(near, this.most0(car) * (this.hurry > 0 ? 1.25 : 1), this.free, told?.top ?? 99, last); // where the road ends, everybody stops
    // Off the road there is less grip, and the way back is not a race.
    const off = Math.abs(r.side) > l.half + 0.5 && told?.side == null, target = off ? Math.min(cap, 13) : cap, over = v - target, slope = target === near ? (near * near - next * next) / 24 : 0;
    const chasing = target === this.free && over > 0 ? (this.race ? 5.8 : 2.4) : 0; let gas = clamp(0.32 + (target - v) * 0.45, 0, this.race && !(this.mate && this.held > v + 1) ? Math.min(1, 1.06 - (1 - s) * 1.2) : 1), stop = 0; /* whoever has to catch up gives all it has */ if (over > 0.4 || slope > 2.5) { stop = clamp(Math.max(slope > 0 ? slope : 0, chasing, target === last ? halt : 0) / (spec.brakes * G) + over * 0.13, 0, 1); if (stop > 0.05) gas = 0; }
    if (this.slow > 0.25) { gas = 0; stop = Math.max(stop, this.slow / (spec.brakes * G)); }
    if (v < 1 && target < 0.4) { gas = 0; stop = 0.6; }
    const tail = Math.abs(Math.atan2(b.slip, Math.max(4, v))); if (tail > 0.12) gas *= clamp(1 - (tail - 0.12) * 4, 0.1, 1); // lifts when the tail steps out
    const angle = keepTo(car, l, r.d, t, this.slide, this.push, this.against ? -1 : 1, this.wet, this.race ? 5.2 : 2.4);
    // Runs wide with nothing left to steer with: off the throttle until it comes back.
    if (this.race && asked > 0.96 && v > 15) { const wide = (r.side - t) * -Math.sign(l.at(r.d).k) * (this.against ? -1 : 1); if (wide > 0.8) { gas *= clamp(1.3 - wide * 0.38, 0, 1); if (wide > 4) stop = Math.max(stop, 0.12); } }
    // Tyres that corner cannot brake as hard as well.
    const bent = Math.min(1, Math.max(asked, Math.abs(b.ay) / (grip * G * car.press)) * 1.08); stop = Math.min(stop, Math.sqrt(Math.max(0.05, 1 - bent * bent)) * (this.chosen < 0 ? 1 : 0.94 * Math.min(1, (grip * spec.bite) / spec.brakes)));
    // In the wet the driven wheels let go first: eases off as soon as they slip, and comes back gently.
    if (this.race && this.wet > 0.3) { let slip = 0; for (let i = spec.layout === 'rwd' ? 2 : 0; i < (spec.layout === 'fwd' ? 2 : b.wheels.length); i++) slip = Math.max(slip, b.wheels[i].slide); this.ease = clamp(this.ease + (slip > 0.8 ? -(slip - 0.8) * 12 : 0.9) * dt, 0.12, 1); gas = Math.min(gas, this.ease); } else this.ease = 1;
    if (Math.abs(angle) > 0.12 && this.race && s < 0.9) gas *= 1 - 0.3 * (1 - s);
    // ---- stuck against something: back out, turn the other way, try again
    if (this.backing > 0) { this.backing -= dt; if (car.driver === this || car.detour === this || (this.for && car.driver === this.for)) { const near = this.behind(car); c.gear = -1; c.throttle = near ? 0 : 0.55; c.brake = v > 0.5 || near ? 1 : 0; } else { c.gear = undefined; c.throttle = 0; c.brake = 0.8; } c.steer = car.steerFor(-clamp(angle * 1.5, -0.5, 0.5)); c.handbrake = false; if (this.backing <= 0) { c.gear = undefined; this.stuck = 0; } return; }
    c.gear = undefined; c.handbrake = false;
    if (gas > 0.3 && Math.abs(v) < 0.7 && target > 2) { if ((this.stuck += dt) > 1.6) { this.backing = 1.3 + rng.range(0, 0.9); this.tries++; } } else { this.stuck = Math.max(0, this.stuck - dt * 2); if (v > 6) this.tries = 0; }
    // The wrong way round on a road too narrow to turn on, or outside the rail and no way back: that does not come right by itself.
    l.at(r.d); const sign = this.against ? -1 : 1, wrong = -(l.hx * b.bx + l.hz * b.bz) * sign < -0.2; this.astray = told?.side == null && (wrong ? Math.abs(v) > 0.7 : Math.abs(r.side) > l.half + 1.2) ? this.astray + dt * (wrong ? 1 : 0.55) : Math.max(0, this.astray - dt * 2);
    this.lost = car.upsideDown || this.tries > 3 || Math.abs(r.side) > l.half + 25 || r.high < -12 || this.astray > 9 ? this.lost + dt : 0;
    if (this.lost > 3.5) { // put back, where nobody stands; and for fourteen seconds only where nobody sees it
      const d = l.closed ? r.d + 4 * sign : clamp(r.d + 4 * sign, 10, Math.max(10, l.length - 10)); l.at(d, clamp(r.side, -edge, edge)); const x = l.x, y = l.y + 0.05, z = l.z, to = Math.atan2(l.hx * sign, -l.hz * sign) / RAD;
      if ((this.lost > 14 || !(onPicture(this.company.g, tmp.set(x, y, z), 120) || (this.astray > 9 && onPicture(this.company.g, car.position, 120)))) && !this.company.all.some((o) => o !== car && !o.gone && Math.hypot(o.position.x - x, o.position.z - z) < car.half[2] + o.half[2] + 1 && Math.abs(o.position.y - y) < 3)) { this.lost = this.tries = this.astray = 0; car.place([x, y, z], to, 4); }
    }
    // Feet take a moment as well. Without any brakes or grip (`tune`) there is nothing to reckon with, and no number that is none may stay in them.
    if (!(gas >= 0)) gas = 0; if (!(stop >= 0)) stop = 0; const press = dt / 0.14; this.feet[0] += clamp(gas - this.feet[0], -press * 2, press); this.feet[1] += clamp(stop - this.feet[1], -press * 1.5, press); if (this.feet[1] > 0.04 && this.feet[1] >= stop) this.feet[0] = Math.min(this.feet[0], 0.2);
    c.steer = car.steerFor(angle) || 0; c.throttle = this.feet[0]; c.brake = this.feet[1] < 0.02 ? 0 : this.feet[1];
    // ---- blinkers, out of habit
    if (!this.race) { const go = (this.goal ?? this.side) - this.side; if (Math.abs(go) > 0.6) this.blink = 1; if (this.blink > 0) { this.blink -= dt * 0.8; car.indicator = Math.abs(go) > 0.25 ? (go > 0 ? 'right' : 'left') : car.indicator; if (this.blink <= 0) car.indicator = 'off'; } }
  }
  /** The most it would drive on an empty, straight road right now. */
  private most0(car: Car): number { return Math.min((this.kmh / 3.6) * this.more, car.limit, this.held); }
  /**
   * The speed that brings it where it wants to be: in front of somebody, or behind. Everything it does for that comes from its engine and its tyres:
   * when it has fallen back it gets a little more power, no more than `help`, and at the start as much as the car it duels with.
   */
  private keepUp(car: Car, l: Line, r: { d: number }, dt: number): void {
    const m = this.mate!, o = m.who as unknown as Car, now = this.company.time, sign = this.against ? -1 : 1; this.since += dt; if ((o as { gone?: boolean }).gone) { this.held = m.hunts ? 0 : 999; car.stronger = 1; return; }
    let d: number, u: number; if (o.body && o.data) { const q = onLine(o, l, now); d = q.d; u = q.v * sign; } else { const p = where(m.who, spotAt); l.find(p, this.at0); d = this.at0 = l.d; const w = (m.who as { velocity?: Vector3 }).velocity; u = w ? (w.x * l.hx + w.z * l.hz) * sign : 0; }
    const e = m.ahead - l.ahead(d, r.d) * sign, own = Math.min(this.kmh / 3.6, car.limit); // metres it has to come forward
    this.held = e > 0 ? u + Math.min(0.45 * e, Math.sqrt(6 * e), 22) : m.hunts ? Math.max(0, u + 0.5 * e) : Math.max(u + 0.1 * e, Math.min(u, own) * 0.84, 6);
    const as = o.spec ? clamp((o.spec.kw * o.stronger * car.spec.mass) / (o.spec.mass * car.spec.kw), 1, 3) : 1; /* a chase lasts: the further he falls back the stronger he is */ let more = 1 + (m.help ?? (m.hunts ? Math.max(0.25, as * (1.15 + 0.9 * clamp((e - 25) / 125, 0, 1)) - 1) : Math.max(0.1, as * 1.1 - 1))) * clamp(e / 30, 0, 1);
    // Off the line together: whoever is asked for a duel has his foot down first.
    if (!m.hunts && m.help !== 0 && this.since < 7 && Math.abs(e) < 60 + Math.abs(m.ahead) && e > 0) more = Math.max(more, as * (1.15 + 0.45 * clamp((u - car.body.speed) / 4, 0, 1)));
    car.stronger += clamp(more - car.stronger, -dt * 0.4, dt * 4); this.more = 1 + (m.help ?? (m.hunts ? 0 : 0.1)) * clamp(e / 60, 0, 1);
  }
  private at0: number | null = null;
  /** Where the one it duels with comes up from behind and would run into it in a moment, or null. */
  private pressed(car: Car, l: Line, r: { d: number; side: number }, v: number): number | null {
    const o = this.mate && !this.mate.hunts ? (this.mate.who as unknown as Car) : null; if (!o?.body) return null; const sign = this.against ? -1 : 1, q = onLine(o, l, this.company.time), room = l.ahead(q.d, r.d) * sign - (car.plan.to - car.plan.from + o.plan.to - o.plan.from) / 2, u = q.v * sign - v;
    return room > 0 && u > 0.8 && room / u < 2.6 && Math.abs(q.side - r.side) < car.plan.half + o.plan.half + 0.4 ? q.side : null;
  }
  /** How wet the road is: everybody who drives knows it, also the one who holds the player's pad. Setting it is not needed any more. */
  get wet(): number { return this.company.wet; }
  set wet(_: number) {}
  /** Somebody stands right behind: no backing out into him. */
  private behind(car: Car): boolean {
    const b = car.body; for (const o of this.company.all) { if (o === car || o.gone) continue; const x = o.position.x - car.position.x, z = o.position.z - car.position.z; if (x * x + z * z > 400 || Math.abs(o.position.y - car.position.y) > 2) continue; const back = x * b.bx + z * b.bz, aside = Math.abs(x * b.rx + z * b.rz); if (back > 0 && back - car.half[2] - o.half[2] < 0.7 + Math.abs(b.speed) * 0.6 && aside < car.plan.half + o.plan.half) return true; }
    return false;
  }
  /** Back on this road from another one: takes it as it finds it. */
  private rejoin(): void { this.away = false; this.slide = 0; this.chosen = -1; this.slow = 0; this.started = false; this.goal = null; this.think = 0; this.stuck = this.tries = this.lost = 0; }
  private away = false;

  private readonly me: Self = { v: 0, side: 0, slide: 0, push: 0, lane: -1, pedal: 0, wait: 0, half: 1, lanes: [], edge: 4, limit: () => 90, gain: () => 0, brake: () => 5, swerve: () => 2, most: () => 4, late: 0.3, room: 0.5, keep: 4 };
  /** Fast among slow ones: finds the way through by looking nine seconds ahead. False when there is nobody to thread through. */
  /** Fills `ahead` with the bends of the next 900 m, every 20 m, and returns the tightest of the next seconds. */
  private bends(l: Line, d: number, sign: number, v: number): number { let k = 0; for (let i = 0; i < ahead.length; i++) { ahead[i] = Math.abs(l.at(d + sign * i * 20).k); if (i * 20 <= v * 2.6) k = Math.max(k, ahead[i]); } return k; }
  private through(car: Car, l: Line, r: { d: number; side: number }, v: number): boolean {
    const now = this.company.time, sign = this.against ? -1 : 1, len = car.plan.to - car.plan.from, far = 70 + v * 9.5, free = Math.min(this.most0(car), 70, this.lanes ? l.limit(this.lanes, r.d) * this.pace : 90); let n = 0, slow = false, danger = 99;
    const prey = this.mate?.hunts ? (this.mate.who as unknown) : null; let behind = 90; // he keeps behind the one he hunts by his speed; what that one will do is not his to foresee
    for (const o of this.company.all) {
      if (o === car || o.gone) continue; const dx = o.position.x - car.position.x, dz = o.position.z - car.position.z, w = Math.max(far, o.body.speed * 7); if (dx * dx + dz * dz > w * w) continue;
      const q = onLine(o, l, now), g = l.ahead(r.d, q.d) * sign, size = (len + o.plan.to - o.plan.from) / 2, u = q.v * sign; if (g > far || g < -size - Math.max(30, (u - v) * 7) || Math.abs(q.side) > l.half + 2.5 || Math.abs(q.high) > 3) continue;
      if (o === prey) { if (g > 0) { const room = g - size - 2.5 - v * 0.08; behind = room > 0 ? Math.sqrt(Math.max(0, u) ** 2 + 13 * room) : Math.max(0, u + room); } continue; }
      const d = o.detour ?? o.driver, f = d instanceof Follow && d.line === l ? d : null, to = f && f.goal !== null ? f.goal : o.indicator === 'left' ? q.side - l.route.laneWidth : o.indicator === 'right' ? q.side + l.route.laneWidth : q.side, e = (threaded[n] ??= { gap: 0, side: 0, to: 0, v: 0, half: 1, size: 5 }); n++;
      e.gap = g - size; e.side = q.side; e.to = Math.abs(to - q.side) > l.route.laneWidth * 1.6 ? q.side + Math.sign(to - q.side) * l.route.laneWidth : to; e.v = u; e.half = o.plan.half; e.size = size; if (g > 0 && (v - u > 7 || (f && !f.race && g < 90 && v < free * 0.8))) slow = true; if (g > size && v > u && Math.min(Math.abs(q.side - this.side), Math.abs(to - this.side)) < e.half + car.plan.half + 0.3) danger = Math.min(danger, (g - size) / (v - u));
    }
    if (!slow || v < 18 || (danger > 5 && this.pressed(car, l, r, v))) return false;
    const m = this.me, s = this.skill, spec = car.spec, edge = Math.max(0.2, l.half - car.plan.half - 0.15), wet = this.wet, grip = spec.grip * car.hold * car.body.wheels[0].foot.mu, table = this.lanes ?? this.speeds, top = Math.min(90, this.most0(car)), k0 = this.bends(l, r.d, sign, v), used = clamp((k0 * v * v) / (grip * damp(wet, v) * G * car.press), 0, 1);
    if (m.lanes.length !== l.route.lanes) m.lanes = Array.from({ length: l.route.lanes }, (_, i) => clamp(l.lane(i), -edge, edge)); m.edge = edge + 0.3; m.v = v; m.side = this.side; m.slide = this.slide; m.push = this.push; m.lane = this.chosen; m.pedal = this.pedal; m.half = car.plan.half; m.room = 0.42 + (1 - s) * 1.3; m.keep = 4 + (1 - s) * 12; m.late = 0.25 + (1 - s) * 2; const hold = grip * G * car.press, over = (u: number, d: number, share: number) => { let k = 0; for (let i = Math.min(45, Math.floor(d / 20)), e = Math.min(46, Math.ceil((d + u * 3) / 20)); i <= e; i++) k = Math.max(k, ahead[i]); return share * hold * damp(wet, u) - k * u * u; }; // what the bend there leaves over
    m.swerve = (u, d) => { const left = over(u, d, 0.9); return Math.min(swerveAt(u) * (1 - 0.3 * wet) * clamp(left / (hold * 0.45), 0.55, 1), Math.max(0.5, left)); }; m.most = (u) => clamp(u * 0.075, 0.6, 4.2);
    const share = this.pace * Math.sqrt(car.hold) * (1 - 0.15 * this.busy) * 0.98, push = spec.kw * 800 * car.body.power; m.limit = (d) => Math.min(top, table ? l.limit(table, r.d + sign * d) * share : 90); m.gain = (u) => Math.max(0, Math.min(grip * 0.45 * G, push / (spec.mass * Math.max(12, u))) - (0.6 * spec.cda * u * u) / spec.mass); const left = Math.sqrt(1 - Math.min(0.92, used) ** 2); m.brake = (u) => Math.min(spec.brakes, grip * spec.bite * damp(wet, u)) * G * (0.35 + 0.4 * s) * left; m.wait = this.waits;
    let w = thread(m, threaded, n);
    // Nothing gentle goes through any more, and somebody is two seconds away: then with all the tyres have.
    if (w.stuck && danger < 2.2) { m.swerve = (u, d) => clamp(over(u, d, 0.8), 0.6, 5); const q = thread(m, threaded, n); if (!q.stuck) w = q; }
    this.swerve = m.swerve(v, 0); this.most = m.most(v); this.goal = w.goal; this.chosen = w.lane; this.waits = w.pedal && Math.abs(w.goal - this.side) < 0.4 ? this.waits + 0.1 : 0; this.pedal = w.pedal; this.slow = w.slow > 0.25 ? w.slow : 0; this.free = Math.min(behind, w.pedal || this.slow ? Math.max(w.v, 5) : 90); this.crowd = 0.8; this.ahead = null; this.gap = 1e9;
    if (w.stuck && this.rng!.chance(0.2)) car.horn(0.6); return true;
  }

  /**
   * Looks at everybody around and picks the place on the road that lets it go fastest. A place only counts when it can be
   * reached before the car that is in the way: nobody dives across a lane that is about to be full.
   */
  private plan(car: Car, l: Line, r: { d: number; side: number }, v: number): void {
    const now = this.company.time, race = this.race, own = car.plan.half, len = car.plan.to - car.plan.from, reach = 45 + v * 5, edge = Math.max(0.2, l.half - own - 0.15), s0 = r.side, sign = this.against ? -1 : 1, wish = Math.min(90, this.most0(car) * (this.hurry > 0 ? 1.25 : 1)), before = this.goal;
    others.length = 0; this.ahead = null; this.gap = 1e9; this.slow = 0; const rest = race ? 1e9 : this.rest(l, r.d), exact = this.lane !== null && this.lane % 1 > 0; /* between the lanes: along the places of a list */
    if (race && !car.orders && this.overtake && this.through(car, l, r, v)) return; this.chosen = -1; let calm = 99;
    for (const o of this.company.all) {
      if (o === car || o.gone) continue; const dx = o.position.x - car.position.x, dz = o.position.z - car.position.z; const comes = !race && o.body.speed > 3 && o.body.bx * car.body.bx + o.body.bz * car.body.bz < -0.5, far = comes ? (v + o.body.speed) * 9 : Math.max(reach, o.body.speed * 10); if (dx * dx + dz * dz > far * far) continue; // whoever comes the other way is looked for further off
      const q = onLine(o, l, now), g = (l.ahead(r.d, q.d) + (race ? 0 : l.beyond(o.position, q.d))) * sign, size = (len + o.plan.to - o.plan.from) / 2; if (g < -size - Math.max(130, (q.v * sign - v) * 10) || g > (comes ? far : reach) || g - size > rest || (g < -size - 25 && q.v * sign < v + 4) || Math.abs(q.side) > l.half + 3 || Math.abs(q.high) > 3) continue; if (race && g - size > 55 && g - size > (v - q.v * sign) * 5) continue; // no worry yet
      const stood = !race && !o.driver && !o.player && o.body.speed < 0.5; let wide = o.plan.half; if (stood) { l.at(q.d); const n = Math.min(1, Math.abs(o.body.bx * l.hx + o.body.bz * l.hz)), real = wide * n + o.half[2] * Math.sqrt(1 - n * n); if (v > 3) wide = real; else if (real > wide + 0.3 && g > 0 && g < size + 14 && Math.abs(q.side - s0) < own + real + 1) calm = 2.5; } // a wreck across the road takes as much of it as it is long: nobody drives into its end. At walking pace he squeezes past it
      const w = o.detour ?? o.driver, f = w instanceof Follow && w.line === l ? w : null, to = f && o.orders?.side != null ? o.orders.side : f && f.goal !== null ? f.goal : o.indicator === 'left' ? q.side - l.route.laneWidth : o.indicator === 'right' ? q.side + l.route.laneWidth : q.side; const nose = !stood && v < 3 && Math.abs(q.v) < 3 && g > 0 && Math.abs(q.side - s0) < own + wide - 0.2; /* right in front of his nose is not beside him: he may turn out, or back out */ others.push({ gap: g < 0 ? Math.min(0, g + size) : Math.max(nose ? 0.01 : 0, g - size), side: q.side, to, v: o.body.speed < -0.3 ? Math.min(0, q.v * sign) /* backs out: nobody moves up behind that */ : q.v * sign, half: (this.mate?.hunts && o === (this.mate.who as unknown)) || (race && !this.overtake && g > size + 1.2 && q.v * sign > 2) ? 30 : wide /* as wide as the road: there is no way past the one he hunts, nor past anybody for whoever must not overtake */, car: o, size, beside: Math.abs(g) < size + 1.2 && !nose, more: stood ? 6 : 0, near: stood ? 0.3 : 0 });
    }
    if (!race && this.careful) calm = Math.min(calm, this.minds(car, l, r, v, reach, sign));
    const line = race ? clamp(l.fast(r.d + v * 0.9), -edge, edge) : l.lane(this.lane ?? l.laneOf(s0));
    this.crowd = 0; if (race) for (const o of others) if (o.beside) this.crowd = Math.max(this.crowd, 0.2); else if (o.gap > 0 && o.gap < 18 + Math.max(0, v - o.v) * 2.4) this.crowd = Math.max(this.crowd, clamp((v - o.v - 1) / 11, 0.12, 1)); if (race && !others.length) { this.goal = null; this.free = 90; return; }
    // In a bend the tyres are busy already: moving across takes longer.
    const used = Math.min(1, (Math.abs(l.at(r.d + v * 0.8).k) * v * v) / (car.spec.grip * G * car.press)), move = (race ? clamp(v * 0.06, 1.2, 3.2) : across(v, 1.5)) * Math.max(0.3, 1 - used * 0.8), shy = 1 - this.skill, room = race ? 0.48 + shy * 1.3 : 0.55, a = race ? 6 - shy * 6 : 2.6, n = l.route.lanes; let best = clamp(s0, -edge, edge), top = -1e9, free = 0, out = false;
    // Somebody in a hurry sits right behind: he steps on it until the other one is past, or three abreast would block the road for minutes.
    if (!race) this.hurry = others.some((o) => o.gap <= 0 && !o.beside && -o.gap < 12 + v * 0.9 && Math.abs(o.side - s0) < 1.8 && (o.car.player || o.car.siren || (o.car.driver instanceof Follow && o.car.driver.race))) ? 4 : Math.max(0, this.hurry - 0.1);
    // A siren behind him in his lane: he moves over as long as nobody fast is less than five seconds away, and nobody pulls out in front of one.
    let siren: number | null = null, soon = 99; if (!race) for (const o of others) if (o.gap <= 0 && !o.beside && o.v > v + 2) { if (o.car.siren && -o.gap < 480) siren = o.side; if (o.v > v + 6) soon = Math.min(soon, -o.gap / (o.v - v)); }
    const over = siren !== null && Math.abs(siren - s0) < 1.9 && soon > 5;
    // Somebody storms up from behind: an ordinary driver stays in his lane, or finishes what he began.
    const stay = !race && !over && others.some((o) => o.gap < 0 && o.v > v + 9 && -o.gap < (o.v - v) * 9), begun = before !== null && Math.abs(s0 - l.lane(this.lane ?? l.laneOf(s0))) > 0.7;
    const hot = this.pressed(car, l, r, v);
    // Something stands in his own lane and will not drive on: he goes round it in another one, also who never overtakes, as soon as nobody comes the other way.
    let stands = 1e9; if (!race) for (const o of others) if (o.more && o.gap > 0 && o.gap < stands && o.gap < 12 + v * 4 && Math.abs(o.side - line) < own + o.half + 0.3) stands = o.gap; const round = stands < 1e9 ? (stands + 16) / Math.max(v, 4) + 1.5 : 0; if (round) this.rounds = true; else if (Math.abs(s0 - line) < 0.5) this.rounds = false;
    let left = -l.half, right = l.half; if (this.rounds) for (const o of others) if (o.more && (o.beside || (o.gap > 0 && o.gap < 12 + v * 4))) if (o.side < 0) left = Math.max(left, o.side + o.half); else right = Math.min(right, o.side - o.half);
    for (let i = 0, all = n + (race ? 2 : (this.rounds ? 3 : 0) + (exact ? 1 : 0)); i < all; i++) {
      const at = i < n ? clamp(l.lane(i), -edge, edge) : !race ? (i === n + 3 || !this.rounds ? line : i === n ? -edge : i === n + 1 ? edge : clamp((left + right) / 2, -edge, edge)) /* or right at the edge of the road, past what lies in the middle of it, and in the middle between cars that are parked at both kerbs */ : i === n ? line : clamp(before ?? s0, -edge, edge); let can = 90, ok = true, dead = false;
      for (const o of others) {
        const clear = own + o.half + room, hits = (x: number, y: number) => { const lo = Math.min(x, y) - clear, hi = Math.max(x, y) + clear; return (o.side > lo && o.side < hi) || (o.to > lo && o.to < hi); };
        const apart = Math.min(Math.abs(at - o.side), Math.abs(at - o.to)), slowly = o.near > 0.25 ? 2.5 : 5;
        if (o.beside) { if (o.more && apart < clear) can = Math.min(can, slowly); const lo = Math.min(s0, at) - clear, hi = Math.max(s0, at) + clear; if (Math.abs(at - s0) > 0.35 && o.side > lo && o.side < hi && (o.side - s0) * (at - s0) > 0) ok = false; continue; }
        if (o.gap > 0) {
          // Where it would be across the road from the moment it draws level until it is past.
          const over = v - o.v, late = race ? 0.45 : 0.6, from = over > 0.5 ? o.gap / over : 99, past = over > 0.5 ? (o.gap + o.size * 2 + 2) / over : 99, a1 = s0 + clamp(at - s0, -move * Math.max(0, from - late), move * Math.max(0, from - late)), a2 = s0 + clamp(at - s0, -move * past, move * past); const keep = (race ? 3 + Math.max(0, v) * (0.07 + shy * 0.7) : 3.5 + Math.max(0, v) * 0.95) + o.more, g = o.gap - keep, slow = Math.max(0, o.v), stop = g > 0 ? Math.sqrt(o.v * o.v + 2 * a * g) - Math.max(0, -o.v) /* who comes the other way takes his share of the metres */ : Math.max(0, slow + g * 0.4);
          if (o.more && apart >= clear - o.near) { // past what stands there: slowly, where there is little room or he is not out of his lane in time; but nobody gets out sideways on the spot, right behind it
            const little = apart < clear, lacks = (o.side - s0) * (at > o.side ? 1 : -1) + clear - (little ? o.near : 0), soon = lacks <= (over > 0.5 ? move * Math.max(0, from - late) : 0); if (soon || lacks < o.gap * 0.7) { if (little || !soon) can = Math.min(can, Math.max(soon ? slowly : 2.2, stop)); continue; }
          } else if (!hits(a1, a2)) continue;
          if (o.more && o.gap < 12 + v * 4) dead = true; if (o.v < -1 && (race ? apart < clear : Math.abs(at - line) > 0.5) && o.gap < over * (race ? 2.5 : round || (begun ? 3 : 6))) ok = false;
          can = Math.min(can, stop);
        } else if (!race && Math.abs(at - s0) > 0.5 && !(begun && Math.abs(at - before!) < 0.4) && Math.abs(s0 - o.side) > own + o.half && hits(at, at) && -o.gap < 4 + Math.max(0, o.v) * 0.45) ok = false; // no room in front of him
        else if (o.v > v + 0.5 && Math.abs(s0 - o.side) >= clear && (o.side - s0) * (at - s0) > 0 && Math.abs(at - s0) > Math.abs(o.side - s0) - clear && -o.gap < (o.v - v) * (race ? 3.4 : 9.5) + 5) ok = false; // somebody faster is coming up there, or in a lane it would have to cross
      }
      if (((!this.overtake && !over && !this.rounds /* also while he is beside it: else he would turn back into it */ && !(siren !== null && Math.abs(at - s0) < 0.5)) || car.orders?.hold) && Math.abs(at - line) > l.route.laneWidth * 0.4) ok = false; if (!race && Math.abs(at - s0) > l.route.laneWidth * 1.35 && (v > 3 || Math.abs(at - line) > 0.1)) ok = false; if (stay && Math.abs(at - s0) > 0.5 && !(begun && Math.abs(at - before!) < 0.4)) ok = false;
      if (hot !== null && Math.abs(at - hot) < own + 1.2) can -= 25; // rather lets him by than be rammed
      const score = Math.min(can, wish) * (dead ? 0.3 : 1) - (dead && this.rounds ? 20 : 0) /* slow ones, too, pull out in time and not right behind it, and nobody turns back into it */ - (siren !== null && Math.abs(at - siren) < 1.9 && (over || Math.abs(at - s0) > 0.5) ? 12 : 0) - Math.abs(at - s0) * (race ? 0.45 : 0.7) - Math.abs(at - line) * (race ? 0.5 : (this.rounds || exact) && !round ? 3 /* past it he goes back to where he belongs, and does not stay on the other side of the road */ : 0.25) - (before !== null && Math.abs(at - before) > 0.4 ? (race ? 1.4 : 1.8) : 0) - (ok ? 0 : 500); if (score > top) { top = score; best = at; free = can; out = !dead; }
    }
    // Nothing on the way: back to the fast line, or to its own lane.
    this.goal = best; if (race && Math.abs(best - line) < 0.3 && free > 85) this.goal = null;
    for (const o of others) if (o.gap > 0 && o.gap < this.gap && Math.abs(o.side - s0) < own + o.half + 0.2) { this.gap = o.gap; this.ahead = o.car; }
    // As long as it still sticks out behind the one in front, that one counts in full.
    if (this.ahead && this.gap < 60) { const o = others.find((x) => x.car === this.ahead)!, when = v - o.v > 0.5 ? this.gap / (v - o.v) : 99, there = s0 + clamp(best - s0, -move * Math.max(0, when - 0.4), move * Math.max(0, when - 0.4)); if (Math.abs(there - o.side) < own + o.half + 0.3 && !(o.more && out)) { const g = this.gap - (race ? 2.5 : 3) - o.more, slow = Math.max(0, o.v); free = Math.min(free, g > 0 ? Math.sqrt(slow * slow + 2 * (race ? 6.5 : 3.5) * g) : slow * 0.8); } }
    this.free = Math.min(free, calm); if (round && !out && stands < 4 && Math.abs(v) < 0.3 && this.free < 0.3 && this.backing <= 0 && others.some((o) => o.more > 5 && o.gap === stands)) this.backing = 2.2; /* too close behind a car that stands there to get out past it: back a little first */ if (this.ahead && this.gap < 9 && v > 14 && v - this.ahead.speed > 9 && this.rng!.chance(0.12)) car.horn(0.5);
  }
  /**
   * Those on foot are others, too: whoever stands on the road is passed like a car that stands there, in another lane, if there is one. Somebody on his way across, or about to
   * step onto it, and a barrier that is down, take its whole width: nobody swerves round them. Who is not let through for a few seconds hoots.
   * Gives back how fast one drives past those who stand on the road itself.
   */
  private minds(car: Car, l: Line, r: { d: number; side: number }, v: number, reach: number, sign: number): number {
    const now = this.company.time, own = car.plan.half, size = (car.plan.to - car.plan.from + 0.6) / 2, rest = this.rest(l, r.d); let held = false, calm = 99;
    for (const w of this.company.afoot) {
      const dx = w.position.x - car.position.x, dz = w.position.z - car.position.z, far = reach + w.half; if (dx * dx + dz * dz > far * far) continue; const q = w.on(l, now), g = l.ahead(r.d, q.d) * sign; if (g < size || g > reach || g - size > rest + (w.shut ? 0 : 0.6) /* well beyond the place where he comes to rest */ || q.high > 2.2 || q.high < -1.5) continue;
      const gap = g - size, near = (x: number): boolean => Math.abs(x - r.side) < own + 1, soon = q.side + q.across * Math.min(2.2, (gap + size * 2) / Math.max(3, v)) /* by the time his tail is past as well: nobody is to walk into his side */, crosses = Math.abs(q.across) > 0.35 && (near(q.side) || near(soon) || (q.side - r.side) * (soon - r.side) < 0); if (w.shut && Math.abs(q.side - r.side) > own + q.wide) continue;
      others.push({ gap, side: w.shut ? r.side : q.side, to: w.shut ? r.side : soon, v: w.shut || crosses ? 0 : q.along * sign, half: w.shut || crosses ? 30 : w.half, car: w as unknown as Car, size, beside: false, more: w.shut ? 0 : 3.5, near: 0.2 }); if (!w.shut && Math.abs(q.side) < l.half && Math.abs(q.side - r.side) < own + 3) calm = Math.min(calm, 6 + gap * 0.25); if (gap < 9 && !w.shut && !w.lies && near(q.side)) held = true;
    }
    const goes = car.running && !car.stay && this.most0(car) > 1 && rest > 8; /* whoever has got to the end of his way, or is held there, asks nobody to make room */ if (!held || !goes || v > 1) this.patience = 3.5; else if ((this.patience -= 0.1) <= 0) { this.patience = this.rng!.range(4, 9); car.horn(0.35); }
    return calm;
  }
  /** Metres he still has to go; no end to it on a way that is closed or leads on. */
  private rest(l: Line, d: number): number { return l.closed || this.leads ? 1e9 : (this.against ? d : l.length - d) - this.stops; }
  private patience = 3.5; /** He has left his lane to get round something. */ private rounds = false;
}
/** How fast an ordinary driver moves across the road, m/s: a little of his speed on the open road, a good deal of it in town, where he goes round what stands there. */
const across = (v: number, most: number): number => clamp(Math.max(v * 0.06, Math.min(v * 0.5, 1.08)), 0.5, most);
/** Sideways acceleration it allows itself for a change of lanes, m/s2: gentle at speed, quick in a pack at corner speed, lazy in traffic. */
const swerveAt = (v: number): number => 2.2 + 2.6 * clamp((54 - v) / 24, 0, 1) ** 1.3;
const threaded: Other[] = [], ahead = new Float64Array(47);
const NOWHERE = { d: 0, side: 0, v: 0, high: 0 };
/** The cars of the last plan belong to a world that may be over. @internal */
export const forget = (): void => { others.length = 0; };
const others: { gap: number; side: number; to: number; v: number; half: number; car: Car; size: number; beside: boolean; /** Metres more that one stays behind: what stands there is gone round, and that takes room. */ more: number; /** And so much closer one goes past it slowly, where there is little room. */ near: number }[] = [];

export interface ChaseOptions { /** Metres it stays behind (12); at speed a little more. */ distance?: number; /** Runs into them. */ ram?: boolean; /** 0..1 (0.95). */ skill?: number; /** How much more than built its engine may give when it falls back: 0.25 = a quarter, 0 = nothing, and a faster car gets away. Without it: as much as theirs. */ help?: number; /** The road they are on, when no traffic and no driver of yours uses it. */ route?: Route }
/**
 * Goes after somebody. On a road that both are on it drives like `follow`, fast through the traffic, never past the one it hunts; where there is none,
 * and for the last metres, it takes the way they took, then straight at them.
 */
export class Chase implements Driver {
  private who: Target;
  private o: { distance: number; ram: boolean; skill: number; help?: number };
  private company: Company & { readonly roads: readonly Line[] };
  private trail: Vector3[] = [];
  private last = new Vector3(Infinity, 0, 0);
  private was = new Vector3(); private moving = new Vector3(); private known = false;
  private backing = 0; private stuck = 0;
  /** Seconds since the chased one was last in reach. */
  lost = 0;
  /** The road it drives on, and how. @internal */ on: Follow | null = null; private next = 0; private places = new WeakMap<Line, number | null>(); private given: Line | null; private slow = 0;
  constructor(company: Chase['company'], who: Target, o: { distance: number; ram: boolean; skill: number; help?: number; route?: Route }) { this.company = company; this.who = who; this.o = o; this.given = o.route ? Line.of(o.route) : null; }

  /** The road both are on, if there is one and it leads to them. Looked for four times a second. */
  private road(car: Car, p: Vector3): void {
    const now = this.company.time; if (now < this.next) return; this.next = now + 0.25; let found: { line: Line; against: boolean } | null = null; const roads = this.given ? [this.given] : this.company.roads;
    for (const l of this.on ? [this.on.line0, ...roads] : roads) {
      l.find(p, this.places.get(l) ?? null); this.places.set(l, l.d); const slack = this.on?.line0 === l ? 2.5 : 1; if (Math.abs(l.side) > l.half + slack || Math.abs(p.y - l.y) > 4) continue;
      const d = l.d, along = this.moving.x * l.hx + this.moving.z * l.hz, was = this.on?.line0 === l ? this.on.against : false, against = Math.abs(along) > 4 ? along < 0 : was, sign = against ? -1 : 1; l.find(car.position, null); if (Math.abs(l.side) > l.half + slack + 1 || Math.abs(car.position.y - l.y) > 4) continue;
      const gap = l.ahead(l.d, d) * sign, nose = -(car.body.bx * l.hx + car.body.bz * l.hz) * sign; if (nose < 0.4 || Math.abs(gap) > 1500) continue; // it stands the wrong way round: turn first
      // They have stopped, or crawl along: go to them. Waiting for somebody who comes from behind is fine as long as he does.
      const speed = Math.abs(along), near = this.o.ram ? 45 : 40; if (speed < 6 && gap < near && gap > -near) this.slow = Math.min(1, this.slow + 0.25); else if (gap < -6 && speed < 6) this.slow = 1; else this.slow = Math.max(0, this.slow - 0.25); if (this.slow >= (this.on ? 1 : 0.5) || (this.o.ram && gap > 0 && gap < 32)) continue;
      found = { line: l, against }; break;
    }
    if (!found) { this.on = null; return; }
    if (this.on?.line0 !== found.line) { this.on = new Follow(this.company, found.line.route, { kmh: 400, skill: this.o.skill }); this.on.for = this; this.on.mate = { who: this.who, ahead: this.o.ram ? 0 : -this.o.distance, help: this.o.help ?? null, hunts: !this.o.ram }; }
    this.on.against = found.against;
  }

  step(vehicle: Vehicle, dt: number): void {
    const car = vehicle as Car, b = car.body, c = car.controls, p = where(this.who, spotAt), v = b.speed;
    if (!this.known) { this.was.copy(p); this.known = true; }
    this.moving.lerp(tmp.copy(p).sub(this.was).divideScalar(Math.max(1e-4, dt)), Math.min(1, dt * 8)); this.was.copy(p);
    if (p.distanceToSquared(this.last) > 9) { this.trail.push(p.clone()); this.last.copy(p); if (this.trail.length > 400) this.trail.shift(); }
    // Drop what is behind.
    while (this.trail.length > 1) { const t = this.trail[0], dx = t.x - car.position.x, dz = t.z - car.position.z, ahead = -(dx * b.bx + dz * b.bz); if (dx * dx + dz * dz < 60 || (ahead < 0 && dx * dx + dz * dz < 900)) this.trail.shift(); else break; }
    const gap = Math.hypot(p.x - car.position.x, p.z - car.position.z); this.lost = gap > 180 ? this.lost + dt : 0;
    this.road(car, p); if (this.on && this.backing <= 0) { this.stuck = 0; this.on.step(car, dt); return; }
    const theirs = Math.hypot(this.moving.x, this.moving.z), look = clamp(6 + v * 0.5, 7, 40), grip = car.spec.grip * b.wheels[0].foot.mu * 0.9; car.stronger = 1;
    let aim: Vector3 = p, bend = 0;
    if (gap > look * 1.25 && this.trail.length > 2) { let i = 0; while (i < this.trail.length - 1 && Math.hypot(this.trail[i].x - car.position.x, this.trail[i].z - car.position.z) < look) i++; aim = this.trail[i]; const step = Math.max(2, Math.round((v * v) / 60 / 3)); for (let j = i; j + 8 < this.trail.length && j < i + step + 6; j += 2) bend = Math.max(bend, bendOf(this.trail[j], this.trail[j + 4], this.trail[j + 8])); }
    else { const lead = clamp(gap / Math.max(12, v + 6), 0, 0.9); aim = tmp.set(p.x + this.moving.x * lead, p.y, p.z + this.moving.z * lead); }
    const corner = bend > 1e-4 ? Math.sqrt((grip * (0.8 + 0.2 * this.o.skill) * G) / bend) : 90, near = this.o.ram ? theirs + 9 : theirs + (gap - this.o.distance) * 0.45, target = clamp(Math.min(corner, near, this.clear(car, aim, v)), 0, 75);
    const angle = steerTo(car, aim.x, aim.z, look, 0), sharp = Math.abs(angle) > 0.35 ? Math.min(target, 9) : target;
    car.pressed = 0.9;
    if (this.backing > 0) { this.backing -= dt; c.gear = -1; c.throttle = 0.6; c.brake = v > 0.5 ? 1 : 0; c.steer = car.steerFor(-clamp(angle * 2, -0.5, 0.5)); if (this.backing <= 0) c.gear = undefined; return; }
    c.gear = undefined; c.handbrake = false; c.steer = car.steerFor(angle); c.throttle = clamp(0.25 + (sharp - v) * 0.4, 0, 1) * clamp(1.4 - Math.abs(Math.atan2(b.slip, Math.max(4, v))) * 4, 0.15, 1); c.brake = v > sharp + 0.6 ? clamp((v - sharp) * 0.13, 0, 1) : sharp < 0.5 && v < 2 ? 0.6 : 0; if (c.brake > 0.05) c.throttle = 0;
    if (c.throttle > 0.3 && Math.abs(v) < 0.7) { if ((this.stuck += dt) > 1.3) { this.backing = 1.4; this.stuck = 0; } } else this.stuck = 0;
  }
  /** Off the road as well nobody is driven into: how fast it may go with whoever is in the way, the hunted one aside. */
  private clear(car: Car, aim: Vector3, v: number): number {
    const p = car.position, l = Math.hypot(aim.x - p.x, aim.z - p.z) || 1, hx = (aim.x - p.x) / l, hz = (aim.z - p.z) / l; let most = 90;
    for (const o of this.company.all) { if (o === car || o.gone || (o as unknown) === this.who) continue; const dx = o.position.x - p.x, dz = o.position.z - p.z, along = dx * hx + dz * hz, room = along - car.half[2] - o.half[2]; if (along < 0 || room > 8 + v * 3 || Math.abs(o.position.y - p.y) > 3) continue; const u = Math.max(0, o.velocity.x * hx + o.velocity.z * hz), side = Math.abs(-dx * hz + dz * hx) - car.plan.half - (Math.abs(o.body.bx * hx + o.body.bz * hz) > 0.7 ? o.plan.half : o.half[2]); if (side < 0.5) most = Math.min(most, Math.sqrt(u * u + 2 * 5.5 * Math.max(0, room - 2.5))); }
    return most;
  }
}
const tmp = new Vector3(), spotAt = new Vector3();
export const where = (t: Target, o: Vector3): Vector3 => ((t as any).isObject3D ? (t as any).getWorldPosition(o) : o.copy(t.position));
function bendOf(a: Vector3, b: Vector3, c: Vector3): number { const ax = b.x - a.x, az = b.z - a.z, bx = c.x - b.x, bz = c.z - b.z, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); return la > 1 && lb > 1 ? Math.abs((ax * bz - az * bx) / (la * lb)) / ((la + lb) / 2) : 0; }
