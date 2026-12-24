import type { Done, Route, Vehicle } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import type { Car } from './car.ts';
import { Follow, onLine } from './drivers.ts';
import type { Vehicles } from './index.ts';
import { Line } from './line.ts';

export interface RaceOptions {
  /** Whoever takes part, in grid order: pole first. */
  cars: readonly Vehicle[];
  laps?: number; km?: number;
  /** Seconds of red lights before the start; 0 = rolling, they are already going. */
  countdown?: number;
  /** Put them on the grid at this distance along the route. */
  grid?: number | false;
  /** For everybody without a driver of their own, except the player: 0..1. */
  skill?: number;
}
export interface Standing { car: Vehicle; place: number; lap: number; /** Metres raced. */ distance: number; /** Seconds behind the leader. */ gap: number; finished: number | null; best: number | null; out: boolean }

/** A race: grid, lights, laps, places, gaps, finish. */
export class Race implements Done {
  /** 'grid' until the lights go out, 'racing', then 'over' when everyone still running is home. */
  state: 'grid' | 'racing' | 'over' = 'grid';
  readonly laps: number;
  readonly length: number;
  time = 0;
  /** Seconds to the start; counts down. */
  countdown: number;
  /** Called with 'lights', 'go', 'lap', 'finish', 'out'. */
  onEvent: ((what: string, s?: Standing) => void) | null = null;
  private v: Vehicles; private line: Line;
  private list: (Standing & { last: number; from: number; lapAt: number; trail: number[]; still: number })[];
  constructor(v: Vehicles, route: Route, opts: RaceOptions) {
    const o = options('vehicles.race', opts, { cars: 'array', laps: 'positive?', km: 'positive?', countdown: ['number', 4], grid: ['any', 0], skill: ['number', 0.85] });
    if (o.cars.length < 1 || o.cars.some((c: any) => !c?.controls)) fail('vehicles.race', 'cars must be vehicles', "pass what g.vehicles.add() returned: g.vehicles.race(route, { cars: [mine, ...others], laps: 3 }).");
    if (!route.closed && o.laps) fail('vehicles.race', 'laps need a closed track', 'this road does not end where it begins; use km: 5 instead of laps.');
    this.v = v; this.line = Line.of(route); this.laps = o.laps ?? (o.km ? 0 : route.closed ? 3 : 0); this.length = o.km ? o.km * 1000 : this.laps ? this.laps * route.length : route.length - 60; this.countdown = o.countdown;
    const l = this.line, RAD = Math.PI / 180;
    if (o.grid !== false) (o.cars as Car[]).forEach((c, i) => { const cols = l.half > 3.4 ? 2 : 1, side = cols === 2 ? (i % 2 ? 1 : -1) * Math.min(2.2, l.half * 0.45) : 0, d = l.wrap(o.grid - 6 - i * (cols === 2 ? 8 : 11)); l.at(d, side); c.place([l.x, l.y + 0.05, l.z], Math.atan2(l.hx, -l.hz) / RAD, 0); });
    this.list = o.cars.map((car: Car, i: number) => { const q = onLine(car, l, -1 - i); if (!car.driver && !car.player) car.driver = new Follow(v, route, { skill: o.skill }); return { car, place: i + 1, lap: 0, distance: 0, gap: 0, finished: null, best: null, out: false, last: q.d, from: q.d, lapAt: 0, trail: [], still: 0 }; });
    this.list.forEach((s) => { s.distance = l.ahead(o.grid === false ? s.last : o.grid, s.last); }); if (this.countdown <= 0) this.state = 'racing';
  }
  get done(): boolean { return this.state === 'over'; }
  /** Leader first. */
  get standings(): readonly Standing[] { return this.list; }
  of(car: Vehicle): Standing { const s = this.list.find((x) => x.car === car); if (!s) fail('race.of', 'that vehicle is not in this race', 'name it in cars: [...] when the race is made.'); return s; }
  /** Metres between two cars: positive when the first is ahead. For duels decided by distance. */
  lead(a: Vehicle, b: Vehicle): number { return this.of(a).distance - this.of(b).distance; }
  step(dt: number): void {
    if (this.state === 'over') return;
    if (this.state === 'grid') {
      const was = Math.ceil(this.countdown); this.countdown -= dt; for (const s of this.list) { const c = s.car as Car; c.waiting = true; c.controls.brake = 1; c.controls.handbrake = true; } if (Math.ceil(this.countdown) !== was) this.onEvent?.('lights');
      if (this.countdown <= 0) { this.state = 'racing'; for (const s of this.list) { (s.car as Car).waiting = false; s.car.controls.handbrake = false; s.car.controls.brake = 0; } this.v.g.log('race: go'); this.onEvent?.('go'); }
      return;
    }
    this.time += dt; const l = this.line, now = this.v.time;
    for (const s of this.list) {
      const c = s.car as Car; if (s.finished !== null || s.out) continue; const q = onLine(c, l, now), step = l.ahead(s.last, q.d); if (Math.abs(step) < 60) s.distance += step; s.last = q.d;
      const lap = this.laps ? Math.max(0, Math.floor(s.distance / l.length)) : 0; if (lap > s.lap) { const t = this.time - s.lapAt; s.best = s.best === null ? t : Math.min(s.best, t); s.lapAt = this.time; s.lap = lap; this.onEvent?.('lap', s); }
      while (s.trail.length * 25 <= s.distance) s.trail.push(this.time); // when it passed every 25 m: gaps in seconds come from this
      if (s.distance >= this.length) { s.finished = this.time; this.v.g.log(`race: ${c.id} finished ${this.list.filter((x) => x.finished !== null).length}. after ${this.time.toFixed(1)} s`); this.onEvent?.('finish', s); }
      s.still = c.wrecked ? s.still + 1 : Math.abs(c.speed) < 1 ? s.still + dt : 0; if (s.still > 25) { s.out = true; this.onEvent?.('out', s); }
    }
    this.list.sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || +a.out - +b.out || b.distance - a.distance); const first = this.list[0];
    this.list.forEach((s, i) => { s.place = i + 1; const k = Math.max(0, Math.floor(s.distance / 25)); s.gap = i && first.trail[k] !== undefined ? Math.max(0, this.time - first.trail[k]) : 0; if (s.finished !== null && first.finished !== null) s.gap = s.finished - first.finished; });
    if (this.list.every((s) => s.finished !== null || s.out)) this.state = 'over';
  }
}
