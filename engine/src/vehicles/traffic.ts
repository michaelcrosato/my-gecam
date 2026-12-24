import type { Vector3 } from 'three/webgpu';
import type { Route } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import type { Car } from './car.ts';
import { Follow, onLine } from './drivers.ts';
import type { Vehicles } from './index.ts';
import { Line } from './line.ts';

const RAD = Math.PI / 180;
export interface TrafficOptions { perKm: number; ids?: readonly string[]; kmh?: number; /** Cars coming the other way: on the left or right half of the road. */ oncoming?: 'left' | 'right' | false; /** Metres ahead and behind the camera in which the road is populated. */ reach?: number }

/** Ordinary drivers around the camera. Far away they only slide along their lane; near by they are real cars. */
export class Traffic {
  readonly cars: Car[] = [];
  stopped = false;
  private v: Vehicles; private line: Line; private route: Route; private rng: Random;
  private ids: readonly string[]; private kmh: number; private ahead: number; private behind: number; private want: number; private oncoming: 'left' | 'right' | false;
  private where = 0; private first = true;
  constructor(v: Vehicles, route: Route, opts: TrafficOptions) {
    const o = options('vehicles.traffic', opts, { perKm: 'positive', ids: 'array?', kmh: ['positive', 80], oncoming: ['any', undefined], reach: ['positive', 1300] });
    if (typeof route?.at !== 'function' || !(route.length > 0)) fail('vehicles.traffic', 'the first argument is not a route', 'pass the route a place gives you: const road = g.place.expressway({ km: 8 }); g.vehicles.traffic(road.route, { perKm: 8 }).');
    this.v = v; this.route = route; this.line = Line.of(route); this.rng = v.g.rng.fork('traffic'); this.kmh = o.kmh; this.ids = v.trafficIds(o.ids); const two = (route as any).twoWay; this.oncoming = o.oncoming ?? (two ? ((route as any).drives === 'left' ? 'right' : 'left') : false);
    this.ahead = Math.min(o.reach, route.closed ? route.length * 0.5 : route.length); this.behind = Math.min(o.reach * 0.42, route.closed ? route.length * 0.3 : route.length);
    this.want = Math.min(90, Math.round((o.perKm * (this.ahead + this.behind)) / 1000)); if (!this.want) this.want = 1;
  }
  get count(): number { return this.cars.length; }
  stop(): void { this.stopped = true; for (const c of this.cars) c.remove(); this.cars.length = 0; }

  private lanes(against: boolean): number[] { const n = this.route.lanes, all = Array.from({ length: n }, (_, i) => i); if (!this.oncoming || n < 2) return all; const half = n >> 1; return (this.oncoming === 'left') === against ? all.slice(0, half) : all.slice(half); }
  /** Puts a car on the road at a distance; false when somebody is already there. */
  private spawn(car: Car | null, d: number, near: number): boolean {
    const l = this.line, r = this.rng, against = !!this.oncoming && r.chance(0.5), lanes = this.lanes(against), i = r.pick(lanes), side = l.lane(i), now = this.v.time;
    if (!l.closed && (d < 5 || d > l.length - 5)) return false; if (Math.abs(l.ahead(near, d)) < 45) return false;
    for (const o of this.v.all as Car[]) { if (o === car || o.gone || (o.driver === null && !o.player && !o.rail)) continue; const q = onLine(o, l, now); if (Math.abs(l.ahead(q.d, d)) < 26 && Math.abs(q.side - side) < 2.6) return false; }
    const lane = lanes.length > 1 ? lanes.indexOf(i) / (lanes.length - 1) : 0.5, rank = this.oncoming === 'left' ? 1 - lane : lane; // slower ones keep to the outside
    const speed = (this.kmh / 3.6) * (0.84 + 0.3 * rank + r.bell(0.06)); let c = car;
    if (!c) { c = this.v.make(r.pick(this.ids), { at: [0, 0, 0], facing: 0, extra: true }); this.cars.push(c); }
    const heavy = c.spec.mass > 3000, pace = Math.min(speed * (heavy ? 0.88 : 1), (c.spec.real?.top ?? 160) / 3.6 * 0.85), f = new Follow(this.v, this.route, { kmh: pace * 3.6, skill: r.range(0.45, 0.85), lane: i, overtake: !heavy && lanes.length > 1 }); f.against = against;
    c.damage = 0; c.driver = f; c.indicator = 'off'; l.at(d, side); c.place([l.x, l.y + 0.03, l.z], Math.atan2(l.hx, -l.hz) / RAD + (against ? 180 : 0), Math.min(pace, 25 + pace * 0.4));
    (c as any).road = undefined; c.rail = { hold: (x, dt) => this.slide(x, dt, f, against ? -1 : 1, side, pace) };
    return true;
  }
  /** Far from everybody: straight along the lane, no tyres, no springs. */
  private slide(c: Car, dt: number, f: Follow, sign: number, side: number, pace: number): void {
    const l = this.line, q = onLine(c, l, this.v.time), d = l.wrap(q.d + sign * pace * dt), b = c.body; l.at(d, side); const y = l.y, hx = l.hx * sign, hz = l.hz * sign; f.distance = d;
    b.put(l.x, y, l.z, 0, 1, 0, Math.atan2(hx, -hz), pace); for (const w of b.wheels) w.turn += (pace / w.radius) * dt; c.pose();
  }

  step(focus: Vector3): void {
    if (this.stopped) return; const l = this.line, r = this.rng, now = this.v.time; if (!this.first && this.v.tick % 6) return;
    l.find(focus, this.first ? null : this.where); const near = (this.where = l.d);
    if (this.first) { this.first = false; for (let i = 0, tries = 0; i < this.want && tries < this.want * 12; tries++) if (this.spawn(null, l.wrap(near + r.range(-this.behind, this.ahead) * 0.96), near)) i++; return; }
    for (const c of this.cars) {
      if (c.gone) continue; const q = onLine(c, l, now), g = l.ahead(near, q.d), away = c.position.distanceTo(focus);
      // Out of the window, or wrecked and long out of sight: it comes back at the far end as somebody else.
      if (g > this.ahead + 30 || g < -this.behind - 30 || (c.wrecked && away > 260)) { const front = g < 0 || c.wrecked ? this.ahead * r.range(0.86, 1) : -this.behind * r.range(0.86, 1); if (!c.dents.length) this.spawn(c, l.wrap(near + front), near); else if (away > 200) { c.remove(); } }
      else if (c.rail && away < 210) { c.rail = null; } else if (!c.rail && away > 330 && !c.dents.length && c.driver instanceof Follow && Math.abs(q.side - l.lane(l.laneOf(q.side))) < 0.35 && Math.abs(c.speed) > 4) { const f = c.driver, side = q.side, pace = c.speed; c.rail = { hold: (x, dt) => this.slide(x, dt, f, f.against ? -1 : 1, side, pace) }; }
    }
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.cars[i].gone) this.cars.splice(i, 1);
    if (this.cars.length < this.want && r.chance(0.3)) this.spawn(null, l.wrap(near + (r.chance(0.75) ? this.ahead : -this.behind) * r.range(0.86, 1)), near);
  }
}
