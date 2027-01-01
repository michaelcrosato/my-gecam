import { Vector3 } from 'three/webgpu';
import type { Route } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import type { Car } from './car.ts';
import { onPicture, onSecond } from './crew.ts';
import { Follow, onLine } from './drivers.ts';
import type { RoadVehicle, Vehicles } from './index.ts';
import { Line } from './line.ts';

const RAD = Math.PI / 180, AT = new Vector3(), clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** Metres within which nobody may appear or vanish in the picture, and within which it is better avoided. */
const CLOSE = 90, FAR = 320;
export interface TrafficOptions { /** Cars on each kilometre. */ perKm: number; ids?: readonly string[]; kmh?: number; /** Metres of empty road ahead of the player (or the camera) and behind him when it begins, and again whenever the game puts his car somewhere else. After that he meets them as usual. */ clear?: number; /** Share of the cars that change lanes at all, 0 calm .. 1 (default). */ overtake?: number; /** false: they drive on when somebody is on the road or a barrier is down. */ careful?: boolean; /** Cars coming the other way: on the left or right half of the road. */ oncoming?: 'left' | 'right' | false; /** Metres ahead and behind the camera in which the road is populated. */ reach?: number }

/** What g.vehicles.traffic() gives back. */
export interface Flow { readonly count: number; /** All of them, near and far. */ readonly cars: readonly RoadVehicle[]; /** Takes all of them off the road at once, also the ones in the picture: call it in a cut. */ stop(): void }
/** Ordinary drivers around the camera, `cars` all of them. Far away they only slide along their lane; near by they are real cars. */
export class Traffic {
  readonly cars: Car[] = [];
  stopped = false;
  private readonly careful: boolean; private v: Vehicles; private line: Line; private route: Route; private rng: Random;
  private ids: readonly string[]; private kmh: number; private eager: number; private ahead: number; private behind: number; private perKm: number; private oncoming: 'left' | 'right' | false;
  /** Where along the road those are around whom it is populated, each with his pace; mostly one. */
  private where: number[] = []; private first = true; private clear: number;
  constructor(v: Vehicles, route: Route, opts: TrafficOptions, nth = 0) {
    const o = options('vehicles.traffic', opts, { perKm: 'positive', ids: 'array?', kmh: ['positive', 80], oncoming: ['any', undefined], reach: ['positive', 1300], overtake: ['number', 1], careful: ['boolean', true], clear: ['number', 0] }); if (!(o.clear >= 0 && o.clear < o.reach)) fail('vehicles.traffic', `clear is ${o.clear}, and the traffic only reaches ${o.reach} m`, o.clear < 0 ? 'give metres: clear: 800.' : `then nobody would be left: a smaller clear, or a larger reach: { clear: ${o.clear}, reach: ${Math.round(o.clear + 600)} }.`); if (!(o.overtake >= 0 && o.overtake <= 1)) fail('vehicles.traffic', `overtake is ${o.overtake}`, 'it is the share of cars that change lanes: 0 none, 0.2 calm, 1 all.');
    if (![undefined, true, false, 'left', 'right'].includes(o.oncoming)) fail('vehicles.traffic', `oncoming is ${JSON.stringify(o.oncoming)}`, "say on which half of the road they come towards you, 'left' or 'right', or false for a road with one direction."); if (Array.isArray(route) /* has an `at` of its own */ || typeof route?.at !== 'function' || !(route.length > 0)) fail('vehicles.traffic', 'the first argument is not a route', 'pass the route a place gives you: const road = g.place.expressway({ km: 8 }); g.vehicles.traffic(road.route, { perKm: 8 }).');
    this.v = v; this.route = route; this.line = Line.of(route); this.rng = v.g.rng.fork(nth ? `traffic ${nth}` : 'traffic'); /* two flows on one road are not each other's mirror image */ this.kmh = o.kmh; this.eager = o.overtake; this.ids = v.trafficIds(o.ids); const two = (route as any).twoWay; this.oncoming = o.oncoming ?? (two ? ((route as any).drives === 'left' ? 'right' : 'left') : false);
    this.ahead = Math.min(o.reach, route.closed ? route.length * 0.5 : route.length); this.behind = Math.min(o.reach * 0.42, route.closed ? route.length * 0.3 : route.length);
    this.perKm = o.perKm; this.clear = o.clear; this.careful = o.careful;
  }
  /** Metres along the road that are populated right now. A road with two ends may have less than the reach. */
  private stretch(near: number): [number, number] { const l = this.line; return l.closed ? [near - this.behind, near + this.ahead] : [Math.max(0, near - this.behind), Math.min(l.length, near + this.ahead)]; }
  /** How many belong on what is populated: where the stretches of several players overlap, it is one road. */
  private crowd(): number { const all = this.where.map((n) => this.stretch(n)); let m = all[0]![1] - all[0]![0]; for (let i = 1; i < all.length; i++) { const [a, b] = all[i]!; let own = 0; for (let k = 0; k < 40; k++) { const d = a + ((b - a) * (k + 0.5)) / 40; if (!all.slice(0, i).some(([p, q]) => this.line.closed ? this.line.wrap(d - p) < q - p : d > p && d < q)) own++; } m += ((b - a) * own) / 40; } return Math.max(1, Math.min(90, Math.round((this.perKm * m) / 1000))); }
  /** Is a place in the stretch of one of them, with a little to spare? */
  private within(all: readonly number[], d: number): boolean { return all.some((n) => { const g = this.line.ahead(n, d); return g <= this.ahead + 30 && g >= -this.behind - 30; }); }
  /** The one of them nearest to a place on the road. */
  private by(d: number): number { let k = 0; for (let i = 1; i < this.where.length; i++) if (Math.abs(this.line.ahead(this.where[i]!, d)) < Math.abs(this.line.ahead(this.where[k]!, d))) k = i; return k; }
  get count(): number { return this.cars.length; }
  stop(): void { this.stopped = true; for (const c of this.cars) if (!this.lost(c)) c.remove(); this.cars.length = 0; }

  private lanes(against: boolean): number[] { const n = this.route.lanes, all = Array.from({ length: n }, (_, i) => i); if (!this.oncoming || n < 2) return all; const half = n >> 1; return (this.oncoming === 'left') === against ? all.slice(0, half) : all.slice(half); }
  /** Puts a car on the road at a distance; false when somebody is already there. */
  private spawn(car: Car | null, d: number, near: number, way: 0 | 1 | -1 = 0): boolean {
    const l = this.line, r = this.rng, against = way ? way < 0 : !!this.oncoming && r.chance(0.5), lanes = this.lanes(against), i = r.pick(lanes), side = l.lane(i), now = this.v.time;
    if (!l.closed && (d < 5 || d > l.length - 5)) return false; if (Math.abs(l.ahead(near, d)) < 45 || (this.where.length > 1 && this.where.some((n) => Math.abs(l.ahead(n, d)) < 45))) return false;
    // Room to everybody who is on the road already, driven or not: 60 m in front of them, 30 m behind.
    for (const o of this.v.all as Car[]) { if (o === car || o.gone) continue; const q = onLine(o, l, now); if (Math.abs(q.side) > l.half + 1.5 || Math.abs(q.high) > 3 || Math.abs(q.side - side) > 2.6) continue; const g = l.ahead(q.d, d) * (against ? -1 : 1), traffic = o.rail !== null || this.cars.includes(o); if (traffic ? Math.abs(g) < 26 : g > -30 - o.half[2] && g < 60 + o.half[2]) return false; }
    // And to whoever stands in this lane, or a barrier across it: nobody begins right before them, and not faster than he can stop.
    let free = 1e9; if (this.careful) for (const w of this.v.afoot) { const s = w.on(l, now), g = l.ahead(d, s.d) * (against ? -1 : 1); if (g > -4 && g < free && s.high < 2.2 && s.high > -1.5 && Math.abs(s.side - side) < s.wide + 1.5) free = g; } if (free < 16) return false;
    l.at(d, side); if (!this.first && onSecond(this.v.g, AT.set(l.x, l.y, l.z), CLOSE)) return false; // far from him who plays, but a second camera looks there
    const lane = lanes.length > 1 ? lanes.indexOf(i) / (lanes.length - 1) : 0.5, rank = this.oncoming === 'left' ? 1 - lane : lane; // slower ones keep to the outside
    const speed = (this.kmh / 3.6) * (0.84 + 0.3 * rank + r.bell(0.06)); let c = car;
    if (!c) { c = this.v.make(r.pick(this.ids), { at: [0, 0, 0], facing: 0, extra: true }); this.cars.push(c); }
    const heavy = c.spec.mass > 3000, pace = Math.min(speed * (heavy ? 0.88 : 1), (c.spec.real?.top ?? 160) / 3.6 * 0.85), f = new Follow(this.v, this.route, { kmh: pace * 3.6, skill: r.range(0.45, 0.85), lane: i, overtake: !heavy && lanes.length > 1 && (this.eager >= 1 || r.chance(this.eager)), careful: this.careful }); f.against = against;
    c.damage = 0; c.driver = f; this.own.set(c, f); c.indicator = 'off'; const first = Math.min(pace, Math.sqrt(5 * (free - 14)), this.bends(d, against ? -1 : 1, side, c.spec.grip)); l.at(d, side); c.place([l.x, l.y + 0.03, l.z], Math.atan2(l.hx, -l.hz) / RAD + (against ? 180 : 0), Math.min(25 + pace * 0.4, first));
    (c as any).road = undefined; f.rolling = first; c.rail = { hold: (x, dt) => this.slide(x, dt, f, against ? -1 : 1, side, pace) };
    return true;
  }
  /**
   * On a road with two ends somebody comes in where his way begins, or at the edge of the populated stretch when that is nearer: from
   * behind when the cars overtake the camera, from ahead when it is the faster one. Never close by in plain view, and far off only if it must be.
   */
  private enter(car: Car | null, near: number): boolean {
    const l = this.line, r = this.rng, way = this.oncoming && r.chance(0.5) ? -1 : 1, [a, b] = this.stretch(near), u = r.range(0, 0.14), fast = (this.drift[this.by(near)] ?? 0) * way > (this.kmh / 3.6) * 0.75;
    const back = way > 0 ? (a > 0 ? a + (near - a) * u : 0) : b < l.length ? b - (b - near) * u : l.length, front = way > 0 ? b - (b - near) * u : a + (near - a) * u, room = way > 0 ? l.length - front : front, d = Math.max(7 + r.range(0, 12), Math.min(l.length - 7 - r.range(0, 12), fast && room > 150 ? front : back));
    l.at(d, 0); const p = AT.set(l.x, l.y, l.z), g = this.v.g; if (onPicture(g, p, FAR)) { if (onPicture(g, p, CLOSE) || this.shy > 0) { this.shy -= 0.1; return false; } }
    if (!this.spawn(car, d, near, way)) return false; this.shy = 4; return true;
  }
  /** Seconds it still waits for the camera to look elsewhere; metres per second the camera moves along the road. */
  private shy = 4; private drift: number[] = []; /** Seconds the camera has had an end of the road close in the picture. */ private shown = 0;
  /** Far from everybody: straight along the lane, no tyres, no springs. */
  private slide(c: Car, dt: number, f: Follow, sign: number, side: number, pace: number): void {
    if (c.driver !== f) { c.loose(); return; } const l = this.line, v = f.rolling, d = l.wrap(onLine(c, l, this.v.time).d + sign * v * dt), b = c.body; l.at(d + 1, side); const y1 = l.y; l.at(d, side);
    const rise = y1 - l.y, lean = l.lean, nx = lean * l.hz - l.hx * rise, nz = -l.hz * rise - lean * l.hx, n = 1 / Math.hypot(nx, 1, nz); f.distance = d; f.wish = pace; // it leans with the road
    b.put(l.x, l.y, l.z, nx * n, n, nz * n, Math.atan2(l.hx * sign, -l.hz * sign), v); for (const w of b.wheels) w.turn += (v / w.radius) * dt; c.pose();
  }

  /** So fast a car with that grip goes round what bends there and within the next forty metres: in a hairpin nobody may be let off his rail at the speed of the open road. */
  private bends(d: number, sign: number, side: number, grip: number): number { const l = this.line; let v = 99; for (const on of [0, 12, 24, 36]) { const { k } = l.at(d + sign * on), r = Math.abs(1 / (k || 1e-6)) - Math.sign(k) * side; v = Math.min(v, Math.sqrt(8 * grip * Math.max(4, r) + 3 * on)); } return v; }
  /** Cars on rails do not drive through each other: whoever catches a slower one follows it. */
  private queue(now: number): void {
    const l = this.line, afoot = this.careful ? this.v.afoot.filter((w) => { const s = w.on(l, now); return Math.abs(s.side) < l.half + s.wide && s.high < 2.2 && s.high > -1.5; }) : []; for (const c of this.cars) {
      const f = c.driver; if (!c.rail || c.gone || !(f instanceof Follow)) continue; const q = onLine(c, l, now), sign = f.against ? -1 : 1; let gap = 160, u = 99;
      for (const o of this.v.all as Car[]) { if (o === c || o.gone) continue; const w = onLine(o, l, now); if (Math.abs(w.side - q.side) > 1.7 || Math.abs(w.high - q.high) > 3) continue; const g = l.ahead(q.d, w.d) * sign - c.half[2] - o.half[2]; if (g > -6 && g < gap && l.ahead(q.d, w.d) * sign > 0) { gap = g; u = Math.max(0, w.v * sign); } }
      for (const w of afoot) { const s = w.on(l, now), g = l.ahead(q.d, s.d) * sign - c.half[2]; if (g > 0 && g < gap && Math.abs(s.side - q.side) < s.wide + 1.5) { gap = g; u = w.shut ? 0 : Math.max(0, s.along * sign); } } // those far away stop for them as well
      const rest = l.closed || f.leads ? 1e9 : (f.against ? q.d : l.length - q.d) - 12, want = Math.min(f.wish, u + (gap - 6 - f.rolling * 0.9) * 0.3, Math.sqrt(4.4 * Math.max(0, rest)), this.bends(q.d, sign, q.side, c.spec.grip)); f.rolling = Math.max(0, f.rolling + Math.min(0.12, Math.max(-0.5, want - f.rolling)));
    }
  }

  /** A car was put onto the road among the traffic: nobody may be inside it, 60 m in front of it or 30 m behind, unless the camera would see him vanish. */
  private room(c: Car, near: number, now: number): void {
    const l = this.line, q = onLine(c, l, now); if (Math.abs(q.side) > l.half + 1.5 || Math.abs(q.high) > 3) return; const sign = c.velocity.x * l.hx + c.velocity.z * l.hz < -1 ? -1 : 1, all = c.player ? this.clear : 0;
    for (const o of [...this.cars]) {
      if (o.gone || this.lost(o)) continue; const w = onLine(o, l, now), size = o.half[2] + c.half[2], g = l.ahead(q.d, w.d) * sign, free = Math.abs(g) - size; if (free > all && (Math.abs(w.side - q.side) > 2.6 || Math.abs(w.high) > 3 || free > (g > 0 ? 60 : 30))) continue;
      if (!all && free > 10 && onPicture(this.v.g, o.position, 120)) continue; let done = false; for (let i = 0; i < 6 && !done; i++) done = this.spawn(o, l.wrap(near + Math.max(all + 10, this.ahead * this.rng.range(0.4, 0.98))), near); if (!done) o.remove();
    }
  }
  private readonly put = new WeakMap<Car, number>();
  /** Who drives each of them here. Once somebody else has the wheel it is his car, and no longer one of ours. */
  private readonly own = new WeakMap<Car, Follow>();
  private lost(c: Car): boolean { return !c.wrecked && c.driver !== this.own.get(c); }

  /** `foci`: around whom the road is alive. */
  step(foci: readonly Vector3[]): void {
    if (this.stopped) return; for (let i = this.cars.length - 1; i >= 0; i--) if (this.lost(this.cars[i]!)) this.cars.splice(i, 1); // before anything can happen to it that would make it ours again: a wreck has no driver
    const l = this.line, r = this.rng, now = this.v.time, W = this.where; W.length = this.drift.length = foci.length;
    if (!this.first) for (const c of this.v.all as Car[]) if (this.put.get(c) !== c.moved && !this.cars.includes(c)) { this.put.set(c, c.moved); let i = 0; for (let k = 1; k < foci.length; k++) if (foci[k]!.distanceToSquared(c.position) < foci[i]!.distanceToSquared(c.position)) i = k; l.find(foci[i]!, W[i] ?? null); const near = l.d; this.room(c, near, now); }
    if (!this.first && this.v.tick % 6) return;
    let k = 0, jump = 0; foci.forEach((p, i) => { const was = this.first ? null : W[i] ?? null; l.find(p, was); const x = was === null ? 0 : l.ahead(was, l.d); this.drift[i] ??= 0; if (was !== null && Math.abs(x) < 60) this.drift[i]! += (clamp(x / 0.1, -90, 90) - this.drift[i]!) * 0.1; W[i] = l.d; if (Math.abs(x) > Math.abs(jump)) { jump = x; k = i; } });
    // One of them is looked after in each round, the one who was moved first of all.
    if (W.length > 1 && Math.abs(jump) <= 400) k = Math.floor(this.v.tick / 6) % W.length; const near = W[k]!, others = W.filter((_, i) => i !== k), want = this.crowd(), [a, b] = this.stretch(near), open = !l.closed;
    // Where the road ends in front of the camera they stop; everywhere else they drive on, and are gone.
    if (open) { l.at(l.length); const far = onPicture(this.v.g, AT.set(l.x, l.y, l.z), CLOSE); l.at(0); const here = onPicture(this.v.g, AT.set(l.x, l.y, l.z), CLOSE); for (const c of this.cars) if (c.driver instanceof Follow && !this.lost(c)) c.driver.leads = !(c.driver.against ? here : far);
      if (here || far) { if ((this.shown += 0.1) > 15 && this.shown < 15.15) this.v.g.log('traffic: this road ends in front of the camera, where no car may appear or vanish, so they stop there and hardly any new ones come. Film from further away, look the other way, or build a longer road.'); } else if (this.shown < 15) this.shown = 0; }
    // The player is somewhere else all of a sudden: a cut. Everybody stands around him anew, not in one crowd where the road comes into reach.
    const some = this.clear ? Math.round((want * (Math.max(0, near - a - this.clear) + Math.max(0, b - near - this.clear))) / Math.max(1, b - a)) : want; let left = some; // as many as belong on what is not kept empty
    if (Math.abs(jump) > 400) for (const c of [...this.cars]) { if (c.gone || c.dents.length || this.lost(c)) continue; if (onSecond(this.v.g, c.position, CLOSE)) { left--; continue; } if (others.length && this.within(others, onLine(c, l, now).d)) { left--; continue; } if (left-- <= 0) { c.remove(); continue; } for (let i = 0; i < 30; i++) { const d = near + r.range(-this.behind, this.ahead) * 0.96; if (Math.abs(d - near) > Math.max(120, this.clear) && (l.closed || (d > a && d < b)) && this.spawn(c, l.wrap(d), near)) break; } }
    this.queue(now);
    if (this.first) { this.first = false; for (const c of this.v.all as Car[]) this.put.set(c, c.moved); const free = this.clear; for (let i = 0, tries = 0; i < some && tries < want * 40; tries++) { const n = others.length ? W[tries % W.length]! : near, [a, b] = this.stretch(n), d = open ? r.range(a, b) : n + r.range(-this.behind, this.ahead) * 0.96; if (free && W.some((q) => Math.abs(q === n ? d - n : l.ahead(q, d)) < free)) continue; if (this.spawn(null, open ? d : l.wrap(d), n)) i++; } return; }
    for (const c of this.cars) {
      if (c.gone || this.lost(c)) continue; const q = onLine(c, l, now), g = l.ahead(W[W.length > 1 ? this.by(q.d) : 0]!, q.d); let away = Infinity; for (const p of foci) away = Math.min(away, c.position.distanceTo(p));
      // At the end of a road with two ends: gone, unless somebody would see it. The next one comes in at the beginning.
      const f = c.driver, left = !open || !(f instanceof Follow) ? 1e9 : f.against ? q.d : l.length - q.d; if ((left < 9 || (left < 24 && Math.abs(c.speed) < 0.5)) && !onPicture(this.v.g, c.position, CLOSE)) { c.remove(); continue; }
      // Out of the window, or wrecked and long out of sight: it comes back at the far end as somebody else.
      if ((!this.within(W, q.d) || (c.wrecked && away > 260)) && !onSecond(this.v.g, c.position, CLOSE)) { const front = g < 0 || c.wrecked ? this.ahead * r.range(0.86, 1) : -this.behind * r.range(0.86, 1); if (c.dents.length) { if (away > 200) c.remove(); } else if (this.cars.length > want + 1) c.remove(); else if (open) this.enter(c, near); else this.spawn(c, l.wrap(near + front), near); }
      else if (c.rail && away < 210) { c.loose(); } else if (!c.rail && away > 330 && !c.dents.length && c.driver instanceof Follow && Math.abs(q.side - l.lane(l.laneOf(q.side))) < 0.35 && Math.abs(c.speed) > 4) { const f = c.driver, side = q.side, pace = c.speed; f.rolling = pace; c.rail = { hold: (x, dt) => this.slide(x, dt, f, f.against ? -1 : 1, side, pace) }; }
    }
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.cars[i].gone || this.lost(this.cars[i])) this.cars.splice(i, 1);
    if (this.cars.length < want && r.chance(0.3)) if (open) this.enter(null, near); else this.spawn(null, l.wrap(near + (r.chance(0.75) ? this.ahead : -this.behind) * r.range(0.86, 1)), near);
  }
}
