import { type Object3D, Vector3 } from 'three/webgpu';
import type { Done, Place, Route, Vehicle } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import { driverOf, lensesOf } from '../core/seats.ts';
import { RoadLine, through, xzh } from '../place/roads/line.ts';
import type { Car } from './car.ts';
import { Crew, onPicture } from './crew.ts';
import { Follow, onLine } from './drivers.ts';
import type { RoadVehicle, Vehicles } from './index.ts';
import { Line } from './line.ts';

/** What g.place.raceTrack() gives. Only `route` is needed; with a pit road and stalls there are pit stops. */
export interface Track { route: Route; pit?: Route; stalls?(n: number): { point: Vector3; heading: number }; readonly stallCount?: number; grid?(n: number): { point: Vector3; heading: number }; lights?: any }
/** Places one after the other are a way as well, a yard or a street that a place gives as `path`: two lanes of three metres along them, 0 left of the points and 1 right of them; whoever keeps to no lane drives exactly along them, and goes up to the last one. The same list is always the same way. */
export type Points = readonly Place[];
/** Ways along lists of places, by the places themselves: whoever writes the same ones down again, for every car a new list, means the same way. */
export type Laid = Map<string, Route>;
/** `point`: where a place lies in the world. Whoever gives only [x, z] means the ground there and all along between two such places, over a hill as well: drivers pass over whatever is three metres above or below their way. */
function wayOf(all: Points, point?: (p: Place) => { x: number; y: number; z: number }, laid?: Laid): Route {
  const w = all.map((q) => { const v = q as Vector3 | null; return v && !Array.isArray(q) && v.y === undefined && !(q as Object3D).isObject3D ? ([v.x, v.z] as [number, number]) : q; }), sound = (n: readonly number[]): boolean => (n.length === 2 || n.length === 3) && n.every(Number.isFinite), P = w.map((q) => { if (!point || !q || (Array.isArray(q) && !sound(q))) return q ? xzh(q) : []; const p = point(q); return [p.x, p.z, p.y]; }), none = P.findIndex((p) => !sound(p)), of = P.map((p, i) => `${(w[i] as { length?: number } | null)?.length === 2 ? 'ground ' : ''}${p}`).join('; ') /* over the hill or straight through it, and place by place */, was = laid?.get(of); if (was) { laid!.delete(of); laid!.set(of, was); return was; } if (P.length < 2 || none >= 0) fail('vehicles.follow', P.length < 2 ? 'a way needs two places at least' : `place ${none + 1} of the way is none`, 'g.vehicles.follow([[0, 40], [0, -20], [30, -20]], { kmh: 25, lane: 1 }), or the path of a street: street.path.');
  const plan = through(P, false), lies = (i: number): boolean => { const q = w[i]; return !!point && Array.isArray(q) && q.length === 2; }, y = plan.t.map((u, k) => { const i = Math.min(P.length - 2, Math.floor(u)), a = P[i]![2] ?? 0; return lies(i) && lies(i + 1) ? point!([plan.x[k]!, plan.z[k]!]).y : a + ((P[i + 1]![2] ?? 0) - a) * (u - i); }), r = Object.assign(new RoadLine(plan, { lanes: 2, laneWidth: 3, y }), { places: true }); laid?.set(of, r); return r;
}
/** The road itself, whether somebody passes a route, a whole place or only the places it goes through. */
export function roadOf(w: Route | Track | Points, point?: (p: Place) => { x: number; y: number; z: number }, laid?: Laid): Route { if (Array.isArray(w)) return wayOf(w as Points, point, laid); const r = typeof (w as Route)?.at === 'function' ? w : (w as Track)?.route; return ((r as any)?.wide ?? r) as Route; }

export interface RaceOptions {
  /** Whoever takes part, in grid order: pole first. */
  cars: readonly Vehicle[];
  laps?: number; km?: number;
  /** Seconds of red lights before the start; 0 = rolling, they are already going. */
  countdown?: number;
  /** Put them on the grid at this distance along the route; false leaves them where they are. */
  grid?: number | false;
  /** For everybody without a driver of their own, except the player: 0..1. */
  skill?: number;
  /** Tyres wear and petrol runs out. `true`: one stop is needed. A number: laps that a set or a tank lasts. */
  tyres?: boolean | number; fuel?: boolean | number;
  /** Library people who work in the pits, such as ['mechanic', 'worker_dungarees', 'racing_driver']; without it whoever of that kind is loaded; false: nobody. */
  crew?: readonly string[] | false;
  /** A car that stands on the track after a crash brings out the yellow flag: slow, no overtaking, everybody closes up. */
  cautions?: boolean;
}
export interface Standing {
  car: RoadVehicle; name: string; place: number; /** Laps completed. */ lap: number; /** Metres raced. */ distance: number;
  /** Seconds behind the leader, and laps down. */ gap: number; down: number; finished: number | null; best: number | null; last: number | null; out: boolean;
  /** Pit stops made, where it is on one, and seconds until the crew is done. */ stops: number; pit: null | 'coming' | 'lane' | 'served' | 'leaving'; wait: number;
}
interface Runner extends Standing { from: number; at: number; lapAt: number; trail: number[]; still: number; call: boolean; stall: { d: number; side: number }; /** Number of its box. */ box: number; work: number; took: number; had: number; burn: number; tank: number; luck: number; push: number; /** Taken into another race: its place here stands as it was. */ left: boolean; cool: boolean }

const PIT = 80 / 3.6, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const clock = (t: number): string => { const n = Math.round(t * 10); return `${Math.floor(n / 600)}:${((n % 600) / 10).toFixed(1).padStart(4, '0')}`; }; // rounded once: never 0:60.0

/** A race: grid, lights, laps, places, gaps, pit stops, cautions, finish. */
export class Race implements Done {
  /** 'grid' until the lights go out, 'racing', then 'over' when everyone still running is home. */
  state: 'grid' | 'racing' | 'over' = 'grid';
  flag: 'red' | 'green' | 'yellow' | 'white' | 'chequered' = 'red';
  readonly laps: number;
  /** Metres. On a road that ends it may get shorter once, when it turns green. */
  length: number;
  time = 0;
  /** Seconds to the start; counts down. */
  countdown: number;
  /** Called with 'lights', 'go', 'lap', 'yellow', 'green', 'white', 'pit', 'served', 'finish', 'out'. */
  onEvent: ((what: string, s?: Standing) => void) | null = null;
  private v: Vehicles; private line: Line; private track: Track; private list: Runner[];
  private lane: Line | null = null; private enter = 0; private zone: [number, number] = [0, 0]; /** They start from wherever they are when it turns green. */ private anywhere = false;
  /** Drivers it has given to whoever had none: they go with it, or the next race would be driven along the old road. */
  private lent = new WeakMap<Car, unknown>();
  private rules: { tyres: boolean; fuel: boolean; cautions: boolean }; private slow = 0; private first: number | null = null;
  constructor(v: Vehicles, where: Route | Track, opts: RaceOptions) {
    const o = options('vehicles.race', opts, { cars: 'array', laps: 'positive?', km: 'positive?', countdown: ['number', 4], grid: 'any?', skill: ['number', 0.85], tyres: 'any?', fuel: 'any?', cautions: ['boolean', false], crew: 'any?' }), route = roadOf(where);
    if (typeof route?.at !== 'function') fail('vehicles.race', 'the first argument is neither a track nor a route', "pass the track: const track = g.place.raceTrack({ layout: 'oval' }); g.vehicles.race(track, { cars, laps: 20 }).");
    if (o.cars.length < 1 || o.cars.some((c: any) => !c?.controls)) fail('vehicles.race', 'cars must be vehicles', "pass what g.vehicles.add() returned: g.vehicles.race(track, { cars: [mine, ...others], laps: 3 }).");
    if (o.cars.some((c: any) => 'flight' in c)) fail('vehicles.race', 'an aircraft is among the cars', 'only what drives on roads can race on one.'); if (new Set(o.cars).size < o.cars.length) fail('vehicles.race', 'a car is named twice', 'name each one once: cars: [mine, ...others].');
    if (o.laps && o.km) fail('vehicles.race', `both laps: ${o.laps} and km: ${o.km} are given`, 'leave one of them out.'); if (o.laps && !Number.isInteger(o.laps)) fail('vehicles.race', `laps is ${o.laps}`, `a race goes over whole laps; for a part of one give its length: km: ${((o.laps * route.length) / 1000).toFixed(2)}.`);
    if (!route.closed && o.laps) fail('vehicles.race', 'laps need a closed track', 'this road does not end where it begins; use km: 5 instead of laps.');
    for (const k of ['tyres', 'fuel'] as const) if (o[k] !== undefined && typeof o[k] !== 'boolean' && !(typeof o[k] === 'number' && o[k] > 0)) fail('vehicles.race', `${k} is ${JSON.stringify(o[k])}`, `write ${k}: true, or how many laps they last: ${k}: 20.`);
    const l = (this.line = Line.of(route)), RAD = Math.PI / 180, T = (this.track = typeof (where as Route).at === 'function' ? { route } : (where as Track)), grid = o.grid as number | false | undefined; this.v = v;
    // A road with two ends has nothing behind its beginning: the line lies far enough down it for everybody to stand in front, and the finish leaves room to stop.
    const cars = o.cars as Car[], n = cars.length, open = !route.closed, cols = l.half > 3.4 ? 2 : 1, row = cols === 2 ? 8 : 11, base = typeof grid === 'number' ? grid : open ? 14 + n * row : 0, behind = 12 + (n - 1) * row;
    if (grid !== undefined && grid !== false && !Number.isFinite(grid)) fail('vehicles.race', `grid is ${grid}`, 'give metres along the route, or false to leave the cars where they are.');
    if (open && grid !== false && base < behind) fail('vehicles.race', `the grid is at ${base} m, and ${n} cars need ${behind} m of road behind it`, `leave grid out, or write grid: ${behind} or more.`);
    const room = open ? route.length - (grid === false ? Math.max(...cars.map((c) => l.find(c.position, null).d)) : base) : 1e9, stop = Math.min(clamp(route.length * 0.1, 40, 250), Math.max(0, room - 100)); this.anywhere = grid === false; // at least 100 m are raced
    if (room < 150) fail('vehicles.race', `only ${Math.max(0, room).toFixed(0)} m of this road are left to race on`, 'use a longer road or fewer cars.');
    if (o.km && o.km * 1000 > room - 20) fail('vehicles.race', `km is ${o.km}, but from the start line this road goes on for ${(room / 1000).toFixed(2)} km`, `write km: ${Math.max(0.1, Math.floor((room - stop) / 100) / 10)} or less, or leave km out to race to its end.`);
    this.laps = o.laps ?? (o.km ? 0 : route.closed ? 3 : 0); this.length = o.km ? o.km * 1000 : this.laps ? this.laps * route.length : room - stop; this.countdown = o.countdown; this.starts = v.time + Math.max(0, o.countdown); this.rules = { tyres: !!o.tyres, fuel: !!o.fuel, cautions: o.cautions };
    if ((o.tyres || o.fuel) && T.pit && T.stalls) { const p = (this.lane = Line.of(T.pit)), a = p.at(0), e = l.find({ x: a.x, y: a.y, z: a.z }, null); this.enter = e.d; }
    // Whoever comes from another race leaves it first: what that one asked of him is over.
    const again = cars.map((c) => { const r = c.race; r?.release(c); return !!r; }), rolling = (d: number, side: number) => (o.countdown > 0 ? 0 : Math.min(22, Math.sqrt((0.5 * 9.81) / Math.max(1e-4, Math.abs(l.at(d, side).k)))));
    if (grid === undefined && T.grid) cars.forEach((c, i) => { const p = T.grid!(i); c.place(p.point, p.heading, rolling(l.find(p.point, null).d, 0)); });
    else if (grid !== false) cars.forEach((c, i) => { const side = cols === 2 ? (i % 2 ? 1 : -1) * Math.min(2.2, l.half * 0.45) : 0, d = l.wrap(base - 6 - i * row), v0 = rolling(d, side); l.at(d, side); c.place([l.x, l.y + 0.05, l.z], Math.atan2(l.hx, -l.hz) / RAD, v0); });
    const every = T.stallCount ? Math.max(1, Math.floor(T.stallCount / o.cars.length)) : 1, rng = v.g.rng.fork('race'), life = (x: unknown): number => (typeof x === 'number' ? x * route.length : x ? this.length * 0.72 : 0);
    this.list = cars.map((car, i) => {
      const q = onLine(car, l, -1 - i); if (!car.driver && !car.player && !driverOf(v.g, car)) { car.driver = new Follow(v, route, { skill: o.skill }); this.lent.set(car, car.driver); } car.race = this; car.life = { tyres: life(o.tyres), fuel: life(o.fuel) }; if (o.tyres || again[i]) car.tyres = 1; if (o.fuel || again[i]) car.fuel = 1; const at = { d: 0, side: 0 };
      if (this.lane) { const p = T.stalls!(i * every).point, w = this.lane.find(p, null); at.d = w.d; at.side = w.side; }
      return { car, name: car.name, place: i + 1, lap: 0, distance: 0, gap: 0, down: 0, finished: null, best: null, last: null, out: false, stops: 0, pit: null, wait: 0, from: q.d, at: q.d, lapAt: 0, trail: [], still: 0, call: false, stall: at, box: i * every, work: 0, took: 0, had: 0, burn: 0, tank: 1, luck: rng.next(), push: 0, left: false, cool: false } as Runner;
    });
    if (this.lane && o.crew !== false) { if (o.crew !== undefined && !Array.isArray(o.crew)) fail('vehicles.race', `crew is ${o.crew}`, "name library people: crew: ['mechanic', 'worker_dungarees'], or crew: false."); if (o.crew) for (const id of o.crew) (v as any).assets.get(id, 'person', 'vehicles.race'); const ids = Crew.hands(v.g, o.crew || undefined); if (ids.length) { const k = o.cars[0] as Car; this.crew = new Crew(v.g, ids, () => v.fleet.spareWheel(k)); this.muster(); } }
    if (this.lane) { const ends = [...this.list.map((s) => s.stall.d), ...(T.stallCount ? [0, T.stallCount - 1].map((n) => this.lane!.find(T.stalls!(n).point, null).d) : [])]; this.zone = [Math.min(...ends) - 55, Math.max(...ends) + 45]; }
    this.list.forEach((s) => { s.distance = l.ahead(grid === false ? s.at : base, s.at); }); if (this.countdown <= 0) this.go(); else this.lamp('red');
  }
  get done(): boolean { return this.state === 'over'; }
  /** Another race begins with this car: its place here stands as it is, and nobody here tells it what to do any more. @internal */
  release(c: Car): void { const s = this.list?.find((x) => x.car === (c as unknown)); if (c.race === this) c.race = null; if (!s || s.left) return; s.left = true; this.leave(s, c); c.waiting = false; if (c.driver && this.lent.get(c) === c.driver) c.driver = null; if (this.list.every(home)) this.state = 'over'; }
  /** Sends the crew home. @internal */
  clear(): void { this.crew?.remove(); this.crew = null; }
  /** Leader first. */
  get standings(): readonly Standing[] { return this.list; }
  private entry(car: Vehicle, where: string): Runner { const s = this.list.find((x) => x.car === (car as unknown)); if (!s) fail(where, 'that vehicle is not in this race', 'name it in cars: [...] when the race is made.'); return s; }
  of(car: Vehicle): Standing { return this.entry(car, 'race.of'); }
  /** Metres between two cars: positive when the first is ahead. For duels decided by distance. */
  lead(a: Vehicle, b: Vehicle): number { return this.entry(a, 'race.lead').distance - this.entry(b, 'race.lead').distance; }
  /** Tells a driver to come in at the end of this lap. */
  call(car: Vehicle): void { const s = this.entry(car, 'race.call'); if (!this.lane) fail('race.call', 'there is no pit road', "pass the whole track, not its route, and tyres: true or fuel: true: g.vehicles.race(track, { cars, laps: 30, tyres: true })."); s.call = true; }
  /** Ready for television: g.ui.race(() => race.board(mine)). */
  board(car?: Vehicle): { lap?: [number, number]; position?: [number, number]; time: string; speed?: number; flag?: 'green' | 'yellow' | 'white' | 'red' | 'checkered'; rows: { place: number; name: string; number?: number; gap: string; you: boolean }[] } {
    const me = car ? this.entry(car, 'race.board') : null, lead = this.list[0];
    return { ...(this.laps ? { lap: [Math.min(this.laps, (me ?? lead).lap + 1), this.laps] as [number, number] } : {}), ...(me ? { position: [me.place, this.list.length] as [number, number], speed: me.car.kmh } : {}), time: clock(me ? (me.finished ?? this.time) - (me.finished !== null ? 0 : me.lapAt) : this.time),
      ...(this.state !== 'grid' ? { flag: this.flag === 'chequered' ? 'checkered' as const : this.flag } : {}),
      rows: this.list.map((s, i) => ({ place: s.place, name: s.name.toUpperCase(), ...(typeof (s.car as any).number === 'number' ? { number: (s.car as any).number } : {}), gap: s.out ? 'OUT' : s.pit === 'lane' || s.pit === 'served' ? 'PIT' : i === 0 ? (this.laps ? `LAP ${Math.min(this.laps, s.lap + 1)}` : '') : s.down > 0 ? `+${s.down} LAP${s.down > 1 ? 'S' : ''}` : `+${s.gap.toFixed(1)}`, you: s === me })) };
  }

  private lamp(c: 'off' | 'red' | 'yellow' | 'green'): void { if ('lights' in this.track) this.track.lights = c; }
  private go(): void { this.state = 'racing'; this.flag = 'green'; this.lamp('green'); this.off(); this.v.g.log('race: go'); this.onEvent?.('go'); }

  step(dt: number): void {
    if (this.state === 'over') return;
    if (this.state === 'grid') {
      const was = Math.ceil(this.countdown); this.countdown -= dt; this.held(); if (Math.ceil(this.countdown) !== was) this.onEvent?.('lights');
      if (this.countdown <= 0) this.go(); return;
    }
    this.time += dt; const l = this.line, now = this.v.time;
    for (const s of this.list) {
      const c = s.car as unknown as Car; if (s.left) continue; if (s.finished !== null || s.out) { this.home(s, c); continue; } if (c.gone) { this.retire(s); continue; }
      const q = onLine(c, l, now), step = l.ahead(s.at, q.d); if (Math.abs(step) < 60) s.distance += step; s.at = q.d;
      const lap = this.laps ? Math.max(0, Math.floor(s.distance / l.length)) : 0; let round = false;
      if (lap > s.lap) { round = true; s.last = this.time - s.lapAt; s.best = s.best === null ? s.last : Math.min(s.best, s.last); s.lapAt = this.time; s.lap = lap; s.burn = Math.max(s.burn * 0.6, s.tank - c.fuel); s.tank = c.fuel; this.onEvent?.('lap', s); if (s.place === 1 && lap === this.laps - 1 && this.flag === 'green') { this.flag = 'white'; this.onEvent?.('white', s); } }
      while (s.trail.length * 25 <= s.distance) s.trail.push(this.time); // when it passed every 25 m: gaps in seconds come from this
      // The winner ends the race for everybody: the others are home when they next cross the line.
      if (s.distance >= this.length || (this.first !== null && (round || this.time > this.first + 150))) { s.finished = this.time; if (this.laps) s.distance = s.lap * l.length; if (this.first === null) { this.first = this.time; this.flag = 'chequered'; } this.v.g.log(`race: ${s.name} finished ${this.list.filter((x) => x.finished !== null).length}. after ${this.time.toFixed(1)} s`); this.home(s, c); this.onEvent?.('finish', s); continue; }
      const dry = c.fuel <= 0 && Math.abs(c.speed) < 1; s.still = c.wrecked || dry ? s.still + dt * 2.5 : Math.abs(c.speed) < 1 && s.pit !== 'served' ? s.still + dt : 0; if (s.still > 25) this.retire(s);
      if (this.lane) this.pits(s, c, q, dt);
    }
    if (this.crew) { if (this.v.tick % 15 === 0) this.muster(); this.crew.step(); const s = this.crew.car && this.list.find((x) => (x.car as unknown as Car) === this.crew!.car); if (s) { if (s.pit === 'served') this.crew.work(Math.min(1, s.work / s.took)); else this.crew.end(); } }
    if (this.rules.cautions) this.caution(dt);
    this.places();
    if (this.list.every(home)) this.state = 'over';
  }
  // ------------------------------------------------------------------------------------------------ on another copy of the run (core/link.ts)
  /** When the lights go out, by the clock of the cars, which is the same on every copy. */
  private starts: number;
  /** What the rules have made of it. Where everybody is follows from the cars. */
  facts(): unknown { const r = (x: number | null): number | null => (x === null ? null : Math.round(x * 1000) / 1000); return { state: this.state, flag: this.flag, starts: r(this.starts), first: r(this.first), cars: this.list.map((s) => [(this.v.g as any).things.of(s.car), s.lap, r(s.lapAt), r(s.finished), r(s.best), r(s.last), s.out, s.stops, s.pit]).sort((a, b) => (a[0] as number) - (b[0] as number)) }; }
  learn(f: any): void {
    if (f.state !== 'grid' && this.state === 'grid') this.off(); this.state = f.state; if (f.flag !== this.flag) this.lamp(f.flag === 'red' || f.flag === 'yellow' ? f.flag : 'green'); this.flag = f.flag; this.first = f.first; this.starts = f.starts;
    for (const [n, lap, lapAt, finished, best, last, out, stops, pit] of f.cars) { const s = this.list.find((x) => (this.v.g as any).things.of(x.car) === n); if (!s) continue; if (finished !== null) s.distance = this.laps ? lap * this.line.length : this.length; else if (lap !== s.lap) s.distance = Math.max(s.distance, lap * this.line.length); Object.assign(s, { lap, lapAt, finished, best, last, out, stops, pit }); }
    if (this.state !== 'grid') this.places();
  }
  /** The rules of it run elsewhere: here everybody is held until the lights go out, at the same moment as there, and places and gaps are reckoned from where the cars are seen. */
  told(): void {
    if (this.state === 'over') return; const l = this.line, now = this.v.time; this.time = Math.max(0, now - this.starts); if (this.state === 'grid') { this.countdown = this.starts - now; if (this.countdown > 0) this.held(); else { this.state = 'racing'; this.flag = 'green'; this.lamp('green'); this.off(); } return; }
    for (const s of this.list) { const c = s.car as unknown as Car; if (home(s) || c.gone) continue; const q = onLine(c, l, now), step = l.ahead(s.at, q.d); if (Math.abs(step) < 60) s.distance += step; s.at = q.d; while (s.trail.length * 25 <= s.distance) s.trail.push(this.time); } this.places();
  }
  private held(): void { for (const s of this.list) { if (s.left) continue; const c = s.car as unknown as Car; c.waiting = true; c.controls.brake = 1; c.controls.handbrake = true; } }
  private off(): void { for (const s of this.list ?? []) { if (s.left) continue; const c = s.car as unknown as Car; c.waiting = false; c.controls.handbrake = false; c.controls.brake = 0; if (!this.anywhere) continue; s.at = onLine(c, this.line, this.v.time).d; if (!this.line.closed) this.length = Math.min(this.length, this.line.length - 20 - s.at); } } // whoever has rolled on has less road before him, and nobody can race beyond its end
  private places(): void {
    const l = this.line; this.list.sort((a, b) => +a.out - +b.out || (a.finished !== null && b.finished !== null && Math.abs(a.distance - b.distance) < 1 ? a.finished - b.finished : b.distance - a.distance)); const first = this.list[0];
    this.list.forEach((s, i) => { s.place = i + 1; const k = Math.max(0, Math.floor(s.distance / 25)); s.down = this.laps && !s.out ? Math.max(0, Math.floor((first.distance - s.distance) / l.length)) : 0; s.gap = i && first.trail[k] !== undefined ? Math.max(0, this.time - first.trail[k]) : 0; if (s.finished !== null && first.finished !== null) s.gap = Math.max(0, s.finished - first.finished); });
  }

  private retire(s: Runner): void { s.out = true; this.leave(s, s.car as unknown as Car); this.v.g.log(`race: ${s.name} is out`); this.onEvent?.('out', s); }
  /** After the flag: a lap to cool down, out of the way of those who still race. */
  private home(s: Runner, c: Car): void { if (c.gone || c.wrecked || s.out) return; if (c.detour) this.leave(s, c); if (s.cool) return; s.cool = true; if (!driverOf(this.v.g, c)) c.orders = { side: null, top: 24, hold: true }; } // until somebody else takes the wheel, or the next race
  private leave(s: Runner, c: Car): void { if (s.pit === 'served') c.stay = false; s.pit = null; c.detour = null; c.orders = null; c.leash = Infinity; c.jack = 0; }

  // ------------------------------------------------------------------------------------------------ pit stops
  private wants(s: Runner, c: Car): boolean {
    if (this.first !== null || !this.lane) return false; const left = this.laps ? this.laps - s.lap - (s.distance / this.line.length - s.lap) : (this.length - s.distance) / this.line.length, burn = Math.max(s.burn, this.rules.fuel && !s.burn ? this.line.length / c.life.fuel : 0), dry = this.rules.fuel && c.fuel < Math.min(Math.max(burn * 1.5, Math.min(burn * (1.5 + s.luck * 5), 0.4)), burn * left + 0.02), bald = this.rules.tyres && c.tyres < 0.2 + 0.18 * s.luck && left > 2.5 + s.luck * 2;
    return dry || c.flat >= 0 || bald || (this.flag === 'yellow' && left > 4 && ((this.rules.tyres && c.tyres < 0.62) || (this.rules.fuel && c.fuel < 0.55)));
  }
  private pits(s: Runner, c: Car, q: { d: number; side: number }, dt: number): void {
    const l = this.line, p = this.lane!, [z0, z1] = this.zone, v = Math.abs(c.speed), me = this.v.time - c.followed > 0.3; // somebody with a will of his own
    if (s.pit === null || s.pit === 'coming') {
      const g = l.ahead(q.d, this.enter);
      if (!me) {
        if (s.pit === null) { if ((s.call || (g > 0 && g < 420 && this.wants(s, c))) && g > 40 && g < Math.min(420, l.length * 0.4)) { s.pit = 'coming'; s.call = false; } else return; }
        const a = p.at(0), side = clamp(l.find({ x: a.x, y: a.y, z: a.z }, this.enter).side, -l.half - 1.5, l.half + 1.5); c.orders = { side: g < 60 + v * 3 ? clamp(side, -l.half + 1.1, l.half - 1.1) : null, top: Math.sqrt(PIT * PIT + 2 * 4.2 * Math.max(0, g + z0 - 12)), hold: false };
        if (g < 6) { s.pit = 'lane'; const way = new Follow(this.v, p.route, { kmh: 220, skill: 0.95, lane: 0, overtake: false }); way.leads = true; c.detour = way; c.orders = { side: 0, top: 40, hold: true }; this.onEvent?.('pit', s); }
        return;
      }
      if (v < 60 && Math.abs(q.side) > l.half + 1.8) { const w = p.find(c.position, null); if (w.d > 25 && w.d < p.length - 25 && Math.abs(w.side) < p.half + 2.5) { s.pit = 'lane'; this.onEvent?.('pit', s); } } return;
    }
    const w = p.find(c.position, null), d = w.d, side = w.side;
    if (me) { // the player drives himself: the limiter holds the speed, the crew comes to where he stops
      const inside = d > z0 && d < z1; c.leash = inside ? PIT : Infinity;
      if (s.pit !== 'served' && (d >= p.length - 12 || Math.abs(side) > 22 || Math.abs(q.side) < l.half)) { s.pit = null; c.leash = Infinity; return; }
      if (s.pit === 'lane' && v < 0.6 && d > z0 + 25 && d < z1 - 15 && (this.rules.tyres || this.rules.fuel)) this.serve(s, c);
    } else {
      const o = (c.orders ??= { side: 0, top: 9, hold: true }), g = s.stall.d - d, approach = d < z0 ? Math.sqrt(PIT * PIT + 2 * 4.2 * (z0 - d)) : d > z1 ? 90 : PIT;
      if (s.pit === 'lane') { // swings into the box, and stops when it stands in it
        const busy = this.beside(s, -1), e = Math.abs(side - s.stall.side), rest = Math.max(0, g + Math.min(3, Math.max(0, e - 1) * 0.9)); o.side = g < (busy ? 7.5 : 14 + v * 0.9) ? s.stall.side : 0; o.top = Math.min(approach, Math.sqrt(2 * 2.8 * rest) + (rest > 0.5 ? 0.5 : 0), busy && g < 17 ? 4.5 : 99); if ((rest < 0.8 && v < 0.9) || (g < 5 && v < 0.12 && e < 3) || g < -3.5) { o.top = 0; if (v < 0.5) this.serve(s, c); }
      }
      else if (s.pit === 'leaving') { const busy = this.beside(s, 1); o.side = d < s.stall.d + (busy ? 0.6 : 3.5) ? s.stall.side : 0; o.top = d > z1 ? 90 : busy && Math.abs(side) > 1.6 && d < s.stall.d + 14 ? 3.4 : d < s.stall.d + 9 ? 9 : PIT; if (d > p.length - 10 || (d > z1 + 30 && Math.abs(q.side) < l.half - 0.6)) this.leave(s, c); }
    }
    if (s.pit !== 'served') return;
    // ---- the crew: right side up, left side up, petrol all the while
    s.work += dt; const t = s.work, T = s.took, k = clamp(t / T, 0, 1); s.wait = Math.max(0, T - t); const first = s.stall.side < 0 ? 1 : -1; c.jack = !this.rules.tyres || k < 0.14 ? 0 : k < 0.47 ? first : k < 0.56 ? 0 : k < 0.88 ? -first : 0; // the side away from the wall first
    if (this.rules.tyres) { const a = first > 0 ? 1 : 0; if (k > 0.46) { c.worn[a] = c.worn[a + 2] = 0; if (c.flat === a || c.flat === a + 2) c.flat = -1; } if (k > 0.86) { c.worn[1 - a] = c.worn[3 - a] = 0; c.flat = -1; } } if (this.rules.fuel) c.fuel = Math.max(c.fuel, s.had + (1 - s.had) * clamp(k * 1.08, 0, 1));
    // Whoever is at the wheel may leave before they are done, with what he has got. Nobody drives off into somebody else.
    s.push = me && c.controls.throttle > 0.6 && t > 3.5 ? s.push + dt : 0; if (t < T && s.push < 0.7) return;
    if (!me && t < T + 6 && this.list.some((x) => { if (x === s || x.pit !== 'lane' && x.pit !== 'leaving') return false; const e = p.find(x.car.position, null); return e.d < d + 2 && e.d > d - 16 && Math.abs(x.car.speed) > 3; })) return;
    s.pit = 'leaving'; c.stay = false; s.stops++; s.wait = 0; s.tank = c.fuel; c.jack = 0; c.leash = me ? PIT : Infinity; if (c.orders) c.orders.top = 9; this.v.g.log(`race: ${s.name} was served in ${t.toFixed(1)} s`); this.onEvent?.('served', s);
  }
  /** People at work in the next box: behind (-1) or ahead (1). */
  private beside(s: Runner, way: number): boolean { const c = this.crew?.car; if (!c || c === (s.car as unknown as Car)) return false; const x = this.list.find((q) => (q.car as unknown as Car) === c), g = x ? (x.stall.d - s.stall.d) * way : 0; return g > 3 && g < 13; }
  private serve(s: Runner, c: Car): void { const w = this.crew; if (w?.free && T0.copy(this.track.stalls!(s.box).point).distanceTo(c.position) < 40 && (driverOf(this.v.g, c) || w.near(c.position))) w.begin(c); s.pit = 'served'; c.stay = true; s.work = 0; s.push = 0; s.had = c.fuel; const r = this.v.g.rng.fork(`stop${s.name}${s.stops}`); s.took = Math.max(this.rules.tyres ? 12.2 + r.range(0, 3) + (r.chance(0.07) ? 3 : 0) : 0, this.rules.fuel ? 5 + (1 - c.fuel) * 9 : 0); }

  // ------------------------------------------------------------------------------------------------ cautions
  private crew: Crew | null = null;
  /** The crew waits at the player's box, or runs to that of the player who comes in; when it has time, it serves whoever is on the picture. */
  private muster(): void {
    const c = this.crew!, mine = this.list.filter((s) => driverOf(this.v.g, s.car)), T = this.track; if (!c.free) return; const eyes = lensesOf(this.v.g).map((l) => l?.position), soon = this.list.filter((s) => (s.pit === 'coming' || s.pit === 'lane') && !s.out), near = (s: Runner) => (eyes[0] ? Math.min(...eyes.map((e) => T.stalls!(s.box).point.distanceTo(e as any))) : 0);
    const who = soon.find((s) => mine.includes(s)) ?? soon.sort((a, b) => near(a) - near(b))[0] ?? mine[0] ?? this.list[0]; if (!who) return; const p = T.stalls!(who.box); c.stand(p.point, p.heading, who.stall.side < 0 ? -1 : 1, (who.car as unknown as Car).plan.half);
  }
  private trouble = 0;
  private caution(dt: number): void {
    const l = this.line, here = this.list.filter((s) => !s.left), ran = here.filter((s) => !s.out && s.finished === null);
    if (this.flag === 'green') {
      if (this.time < 6 || this.first !== null) return; const bad = here.find((s) => { const c = s.car as unknown as Car; return !c.gone && !s.out && s.finished === null && (s.pit === null || s.pit === 'coming') && (c.wrecked || Math.abs(c.speed) < 3) && Math.abs(onLine(c, l, this.v.time).side) < l.half + 0.8; }); this.trouble = bad ? this.trouble + dt : 0;
      if (bad && this.trouble > 2.2 && (!this.laps || this.laps - this.list[0].lap > 2)) { this.flag = 'yellow'; this.slow = 0; this.trouble = 0; this.lamp('yellow'); this.v.g.log(`race: caution, ${bad.name}`); this.onEvent?.('yellow', bad); } return;
    }
    if (this.flag !== 'yellow') return; this.slow += dt; let last = 0;
    for (const s of here) { const c = s.car as unknown as Car; if (!c.gone && (c.wrecked || s.out) && !c.player && this.slow > 9 && (!onPicture(this.v.g, c.position) || this.slow > 40)) { if (!s.out) this.retire(s); c.remove(); } } // towed away while nobody looks
    let front: Runner | null = null; for (const s of ran) { const c = s.car as unknown as Car; if (s.pit !== null) continue; const g = front ? l.ahead(s.at, front.at) : 0; if (front) last = Math.max(last, g); c.orders = { side: null, top: !front ? 25 : g > 0 && g < 26 ? 24.5 : 38, hold: true }; front = s; }
    const blocked = here.some((s) => { const c = s.car as unknown as Car; return !c.gone && (c.wrecked || Math.abs(c.speed) < 2) && s.pit === null && Math.abs(onLine(c, l, this.v.time).side) < l.half + 0.8; });
    if (this.slow > 24 && ((!blocked && last < 60) || this.slow > 60)) { this.flag = 'green'; this.lamp('green'); for (const s of ran) if (s.pit === null) (s.car as unknown as Car).orders = null; this.v.g.log('race: green'); this.onEvent?.('green'); }
  }
}
const T0 = new Vector3(), home = (s: Runner): boolean => s.finished !== null || s.out || s.left;
