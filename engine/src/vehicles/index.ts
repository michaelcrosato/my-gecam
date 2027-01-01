import { type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Driver, Facing, Game, Hit, Place, Route, Surface, Target, Vehicle, VehiclesPart } from '../contract.ts';
import type { Assets, LibraryItem } from '../core/assets.ts';
import { choose, fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import { diceFor, follows, goneFrom, type Link, numbered } from '../core/link.ts';
import { driverOf, eyesOf, playersOf, presentOf } from '../core/seats.ts';
import type { Hittable, World } from '../world/index.ts';
import type { Light } from '../world/loose.ts';
import { makeAircraft } from './aircraft.ts';
import { Boat, type BoatOptions } from './boat.ts';
import type { BoatData } from './boat-hull.ts';
import { bump, collide } from './bump.ts';
import { Car, HELP, type Help, type Inside, type VehicleData } from './car.ts';
import { colorFor, hexOf } from './colors.ts';
import { Chase, type ChaseOptions, Follow, type FollowOptions, forget, where } from './drivers.ts';
import type { CarDoor, DoorName } from './doors.ts';
import { Feel } from './feel.ts';
import { Line } from './line.ts';
import { Fleet } from './look.ts';
import type { Sleeves } from './cloth.ts';
import { type Livery, liveryFor } from './livery.ts';
import { registerVehicleLoader } from './load.ts';
import { plateFor } from './plates.ts';
import { type Laid, Race, type RaceOptions, roadOf, type Track } from './race.ts';
import { shine } from './shine.ts';
import { type Afoot, OnFoot } from './afoot.ts';
import { Blocks } from './solid.ts';
import { type DriveSpec, tuned, TUNES } from './spec.ts';
import { type Flow, Traffic, type TrafficOptions } from './traffic.ts';
import { agedData, blows, type Wear, wearOf } from './wear.ts';
registerVehicleLoader();

export interface AddOptions { at: Place; facing?: Facing; color?: string; plate?: string; /** Factors, 1 = as built: power, grip, mass, brakes, gearing, stiff, drag, steer, balance; down 0..1. */ tune?: { [part: string]: number | undefined }; driver?: Driver | null; /** 0 showroom .. 1 barn find. */ dirt?: number; /** The inside of the player's car: colour of dashboard, doors and seats ('#171615', black vinyl), or { color, shine }: 0 matt, 1 polished, so that street lamps run across it. */ cabin?: string | { color?: string; shine?: number; mirror?: 'flat' | 'wide' }; /** What whoever drives it wears: 'sports' 'suit' 'denim' 'hoodie' 'police' 'soldier', or a colour for the sleeves that suit the car: '#5a2320'. */ sleeves?: Sleeves; /** Metres per second it already has; or say it in km/h. */ speed?: number; kmh?: number; /** Engine off, nobody in it. */ parked?: boolean; /** What became of it: a wreck by the road. */ wear?: Wear; /** What captions, lists and race graphics call it. */ name?: string; /** Race number 0..99 on doors and roof of racing cars; without it each gets one of its own. */ number?: number; /** Racing cars: colours, design and sponsors; what is left out is made up, different for every car. Police cars and taxis: only `town`; golf carts: only `name`. */ livery?: Partial<Livery> & { number?: number; town?: string; name?: string }; extra?: boolean }
/** What a road vehicle tells on top of what every vehicle has. */
export interface RoadVehicle extends Vehicle {
  /** 0 showroom .. 1 barn find. */ dirt: number; /** Emergency lights without the siren. */ beacon: boolean;
  /** Tyres sliding: 0 rolling .. 1 gone. */ readonly slide: number; /** Sideways g, to the right. */ readonly lateral: number;
  /** The inside: '#3a2f26', or { color, shine, mirror: 'wide' }. */ get cabin(): Inside; set cabin(o: string | { color?: string; shine?: number; mirror?: 'flat' | 'wide' });
  /** What whoever drives it wears: 'suit', '#5a2320'; null: what suits the car. */ sleeves: Sleeves | null;
  readonly onGround: boolean; readonly upsideDown: boolean; /** What the front wheels stand on: 'asphalt', 'grass', 'gravel', ... */ readonly surface: Surface;
  /** Engine off, nobody in it. */ parked: boolean; /** How easily it breaks: 1 like the real thing, 0.3 for a film hero. */ fragile: number;
  /** What captions, lists and race graphics call it. */ name: string; /** Race number, racing cars only. */ number: number | null; /** How it is painted, racing cars only. */ readonly livery: Livery | null; /** How well it sits in the slipstream of the car in front, 0..1. */ readonly draft: number;
  /** Tread of the worst tyre and petrol, 1 .. 0. They only go down in a race with those rules. */ tyres: number; fuel: number;
  /** No faster than this, m/s: pit road, a tow. */ limit: number; /** Tyre grip while it drives: 1 as built, 0.5 on oil. */ grip: number;
  /** The player has pressed reset, and it counts: say where the car goes, `() => ({ at: p.point, facing: p.heading })`, or give nothing back and it goes where the engine puts it. Set it in `build`. */
  onReset: (() => { at: Place; facing?: Facing } | null | undefined | void) | null;
  /** An outside force in newtons for this step: wind, a tow rope. Call it in every update for as long as it lasts. */ push(x: number, y: number, z: number): void;
  /** The hardest blow of this step in m/s (0: none), what it met, and the other car if it was one. */ readonly contact: { readonly speed: number; readonly surface: Surface; readonly car: Vehicle | null }; /** A tyre bursts: 'fl' 'fr' 'rl' 'rr'. */ puncture(wheel?: 'fl' | 'fr' | 'rl' | 'rr'): void;
  /** Everything on it that opens, front to back; empty if nothing does: then `doorless` says why. */ readonly doors: readonly CarDoor[]; readonly doorless: string;
  /** One of them: car.door('driver').open(), 'passenger' 'back_left' 'back_right' 'boot' 'bonnet'. */ door(name: DoorName): CarDoor; readonly boot: CarDoor | null; readonly bonnet: CarDoor | null;
  /** Lays something into its boot, as if it had been there all the time; false where there is no room for it. By hand: `joe.act('load_boot', { on: car, thing: box })`. */
  load(thing: Object3D): boolean;
  /** What lies in its boot by now, the last thing first. */
  readonly luggage: Object3D[];
}
declare module '../contract.ts' {
  interface VehiclesPart {
    add(id: string, o: AddOptions): RoadVehicle;
    /** Grid, countdown, laps or distance, places, gaps, finish. `yield race` waits for the end. */
    race(where: Route | Track, o: RaceOptions): Race;
    /** Follows a road's lane, or its racing line from 150 km/h on; a whole track may be passed as well, or a list of places, such as the `path` of a street: then `lane: 1` is right of them, 0 left. */
    follow(route: Route | Track | readonly Place[], o?: FollowOptions): Driver;
    /** Hunts a car or a person: through the traffic of a road, or along the way they take. Lasts as long as they are not caught. */
    chase(target: Target, o?: ChaseOptions): Driver;
    /** Ordinary cars along a road around the player. `cars` are all of them; `stop()` takes them all off the road at once. */
    traffic(route: Route, o: TrafficOptions): Flow;
    /** How much the player's car helps: 'easy', 'normal' or 'off'. */
    help: Help;
  }
  interface Vehicle { /** 0 showroom .. 1 barn find. */ dirt?: number; /** Emergency lights without the siren. */ beacon?: boolean; /** Tyres sliding, 0..1. */ readonly slide?: number; /** Sideways g, to the right. */ readonly lateral?: number; /** What opens on it, on the road only. */ readonly doors?: readonly CarDoor[]; door?(name: DoorName): CarDoor }
}
const SLICES = 4; // of a sixtieth of a second
const AT = new Vector3();
/** In somebody's hands, in a boot, fastened to a car: it goes where that goes. Or taken out of the picture by the game. */
const carried = (o: Object3D): boolean => { for (let p = o.parent; p; p = p.parent) if (p.userData.vehicle || p.userData.person) return true; return !o.parent; };

/** Cars, vans, trucks: added, driven, crashed and drawn. Aircraft come from their own file. */
export class Vehicles implements VehiclesPart {
  readonly g: Game;
  readonly all: Car[] = [];
  /** Boats, each in its water. */
  readonly boats: Boat[] = [];
  readonly flying: (Vehicle & { readonly given: boolean; release(): void; step?(dt: number): void; frame?(dt: number): void })[] = [];
  readonly fleet: Fleet;
  readonly feel: Feel;
  /** @internal */ readonly blocks: Blocks;
  get help(): Help { return this.aid; }
  set help(h: Help) { choose('vehicles.help', 'driving help', h, HELP); this.aid = h; }
  private aid: Help = 'normal';
  time = 0;
  tick = 0;
  /** Picture in which somebody last worked out the speeds for a wetter or drier road. @internal */
  tables = -1;
  get wet(): number { return this.g.sky.wet; }
  /** Whom drivers stop for besides each other. @internal */
  readonly onFoot: OnFoot; get afoot(): readonly Afoot[] { return this.onFoot.at(this.tick); }
  /** Milliseconds of processor time the last steps took, smoothed: physics and drivers. */
  ms = 0;
  private flows: Traffic[] = [];
  private races: Race[] = [];
  /** Around whom the road is alive: the car of each who plays, or the lens where nobody drives. */
  private readonly focus: Vector3[] = [];
  private pairs: Car[] = [];
  private made = 0;
  /** The pedals of the cars that players drive, as they last pressed them. */
  private readonly feet = new WeakMap<Car, Vehicle['controls']>();

  constructor(g: Game) {
    this.g = g; this.fleet = new Fleet(this); this.feel = new Feel(this); this.blocks = new Blocks(g); this.onFoot = new OnFoot(g);
    const self = this, h: Hittable = { kind: 'vehicle', ray: (from, dir, max, ignore) => self.ray(from, dir, max, ignore) };
    (g.world as unknown as World).hittables?.add(h);
  }
  get assets(): Assets { return (this.g as any).assets; }

  /** Games see the exact types in the contract: a RoadVehicle, or an aircraft for the ids of aircraft. */
  add(id: string, o: AddOptions): any {
    const it = this.item(id, 'vehicles.add'), most = it.kind === 'aircraft' ? 330 : 100;
    if (o && (o.speed !== undefined || o.kmh !== undefined)) {
      if (o.kmh !== undefined) { const { kmh, ...rest } = o; if (typeof kmh !== 'number' || !Number.isFinite(kmh)) fail('vehicles.add', `kmh is ${kmh}`, 'give a number: kmh: 170.'); if (o.speed !== undefined) fail('vehicles.add', 'both speed and kmh are given', 'leave one out: speed is in metres per second, kmh in kilometres per hour.'); if (Math.abs(kmh) > most * 3.6) fail('vehicles.add', `it would start at ${Math.round(kmh)} km/h`, `the most is ${most * 3.6} km/h here.`); o = { ...rest, speed: kmh / 3.6 }; }
      else if (typeof o.speed === 'number' && Math.abs(o.speed) > most) fail('vehicles.add', `it would start at ${Math.round(o.speed * 3.6)} km/h`, `speed is in metres per second: ${Math.round(o.speed)} km/h is speed: ${Math.round(o.speed / 3.6)}, or write kmh: ${Math.round(o.speed)}.`);
    }
    if (it.kind === 'aircraft') { this.assets.get(id, 'aircraft', 'vehicles.add'); const a = makeAircraft(this.g, id, o as any), { at, facing, speed, driver, from, ...rest } = o as any; this.flying.push(a); numbered(this.g, 'vehicle', a, { id, dice: a.dice, o: a.pilot ? { ...rest, pilot: a.pilot } : rest }); return a; }
    if (it.kind === 'boat') { const p = this.assets.get<{ scene: Object3D }>(id, 'boat', 'vehicles.add'), b = new Boat(this.g, id, it.data as BoatData, p.scene.clone(true), o as unknown as BoatOptions), { at, facing, speed, driver, ...rest } = o as any; this.boats.push(b); numbered(this.g, 'vehicle', b, { id, dice: b.dice, o: rest }); b.enters(); /* only now: what one can do at its door is told by its number */ return b; }
    return this.make(id, options('vehicles.add', o, { at: 'point', facing: ['number|point', 0], color: 'color?', plate: 'string?', tune: 'object?', driver: ['any', null], dirt: 'number?', speed: ['number', 0], parked: 'boolean?', wear: 'string?', name: 'string?', number: 'integer?', livery: 'object?', extra: 'boolean?', cabin: 'any?', sleeves: 'any?' }));
  }
  private item(id: string, place: string): LibraryItem { const it = this.assets.item(id, undefined, place); if (it.kind !== 'vehicle' && it.kind !== 'aircraft' && it.kind !== 'boat') this.assets.item(id, 'vehicle', place); return it; }

  /** Everything `add` does after checking its input. */
  make(id: string, o: AddOptions): Car {
    const it = this.item(id, 'vehicles.add'), rng = diceFor(this.g, `${id}|${this.made++}`), dice = rng.dice, wear = wearOf(o.wear ?? it.data?.wear, 'vehicles.add'), kind = (it.data?.like as string | undefined) ?? id; this.assets.get(kind, 'vehicle', 'vehicles.add');
    let data = (kind === id ? it.data : { ...this.item(kind, 'vehicles.add').data, ...it.data }) as VehicleData; if (wear) data = agedData(wear, data);
    let spec: DriveSpec = data.drive; if (o.tune) { for (const k in o.tune) if (o.tune[k] === undefined) continue; else if (!(k in TUNES)) options('vehicles.add tune', o.tune, Object.fromEntries(Object.keys(TUNES).map((t) => [t, 'number?']))); else if (!(o.tune[k]! >= 0) || !Number.isFinite(o.tune[k]) || (o.tune[k] === 0 && (k === 'mass' || k === 'gearing'))) fail('vehicles.add', `tune.${k} is ${o.tune[k]}`, `${k}: ${TUNES[k]}. Give a factor such as 1.4.`); const W = data.wheels as Record<string, number[]>; spec = tuned(spec, Object.fromEntries(Object.entries(o.tune).filter(([, x]) => x !== undefined)) as Record<string, number>, (spec.layout === 'fwd' ? W.fl ?? W.f : W.rl ?? W.r)?.[3]); }
    const car = new Car(this.g, id, data, spec, { kind, color: String(o.color ?? data.paint ?? '#888888'), plate: '', rng }); car.nth = this.made;
    if (!o.color && data.colors) car.color = colorFor(data.colors, rng); car.plate = o.plate ?? plateFor(data.plate ?? null, rng, id); car.dirt = o.dirt ?? Math.min(1, Math.max(0.04, 0.3 + rng.bell(0.2)));
    if (o.livery?.number !== undefined && o.number === undefined) o = { ...o, number: o.livery.number };
    if (o.number !== undefined && !(o.number >= 0 && o.number <= 99)) fail('vehicles.add', `the number is ${o.number}`, 'race numbers go from 0 to 99.'); if (o.number !== undefined && !data.numbers) fail('vehicles.add', `"${id}" has no place for a race number`, 'only racing cars wear one: stock_car, touring_car.');
    if (data.numbers) { const taken = new Set(this.all.map((c) => c.number)), r = rng.fork('number'); let n = o.number ?? r.int(1, 99); while (o.number === undefined && taken.has(n) && taken.size < 90) n = r.int(1, 99); car.number = n; }
    if (data.livery) { car.livery = liveryFor(o.livery, o.color === undefined ? undefined : hexOf(String(o.color)), rng.fork('livery'), this.all.map((c) => c.livery)); car.color = car.livery.base; if (data.numbers?.ink === 'black') { car.livery.ink = o.livery?.ink ?? '#141416'; car.livery.edge = o.livery?.edge ?? '#f1eee5'; } }
    else if (o.livery) { const word = data.title ? 'name' : 'town', { [word]: said, ...more } = o.livery as Record<string, unknown>; if (!(data.title ?? data.town) || typeof said !== 'string' || !said || Object.keys(more).length) fail('vehicles.add', `"${id}" cannot wear that livery`, 'colours, design and sponsors are for stock_car and touring_car; police cars and taxis take { town: \'Harlan County\' }, a golf_cart { name: \'DUCK 1\' }.'); car.town = said; }
    car.name = o.name ?? (car.number !== null ? `No. ${car.number}` : id.replace(/_(us|jp|eu)$/, '').replace(/_/g, ' ')); this.g.scene.add(car.object); car.extra = !!o.extra; car.place(o.at, o.facing ?? 0, o.speed ?? 0); if (o.driver) car.driver = o.driver; car.parked = o.parked ?? (!!wear && !o.driver); if (car.parked) car.props();
    if (o.cabin !== undefined) car.cabin = o.cabin as string; if (o.sleeves != null) car.sleeves = o.sleeves;
    if (wear) { car.wear = wear; car.dents.push(...blows(wear, data, rng)); car.dirt = o.dirt ?? 0.9; if (wear !== 'rusty') { car.wrecked = true; car.glass = 1; } }
    const { at, facing, driver, speed, kmh, ...rest } = o; this.all.push(car); numbered(this.g, 'vehicle', car, { id, dice, o: { ...rest, parked: car.parked } });
    return car;
  }

  follow(where: Route | Track | readonly Place[], o: FollowOptions = {}): Driver {
    const route = this.way(where), v = options('vehicles.follow', o, { kmh: 'positive?', skill: ['number', 0.75], lane: 'integer?', overtake: ['boolean', true], careful: ['boolean', true], duel: 'any?', ahead: 'number?', help: 'number?' });
    if (typeof route?.at !== 'function') fail('vehicles.follow', 'the first argument is not a route', 'pass the route a place gives you, g.vehicles.follow(road.route, { kmh: 90 }), or the places the way goes through: street.path.');
    if (v.lane !== undefined && (v.lane < 0 || v.lane >= route.lanes)) fail('vehicles.follow', `lane is ${v.lane}`, `this road has ${route.lanes} lanes: 0 is the leftmost, ${route.lanes - 1} the rightmost.`);
    if (v.duel === undefined && (v.ahead !== undefined || v.help !== undefined)) fail('vehicles.follow', `${v.ahead !== undefined ? 'ahead' : 'help'} is given, but no car to duel with`, 'name it: g.vehicles.follow(road.route, { kmh: 260, duel: car, ahead: 40 }).'); if (v.duel !== undefined && !this.all.includes(v.duel as Car)) fail('vehicles.follow', 'duel is not a car on the road', 'pass the one he drives against: duel: car.'); if (v.help !== undefined && !(v.help >= 0 && v.help <= 1)) fail('vehicles.follow', `help is ${v.help}`, 'it is a share of its power: 0 none, 0.1 a tenth, 1 twice as strong.');
    if (v.duel !== undefined && (v.lane !== undefined || (v.kmh ?? 400) < 150)) fail('vehicles.follow', 'a duel is driven fast and on the racing line', 'leave out lane and give kmh: 150 or more.');
    this.know(route); return new Follow(this, route, v);
  }
  /** Roads that somebody drives on: a chase leads along them. @internal */ readonly roads: Line[] = [];
  private know(route: Route): void { const l = Line.of(route); if (!this.roads.includes(l)) this.roads.push(l); }
  /** The last ways that were only a list of places. Older ones are forgotten: a game may lay a new one for every car it sends off, all night long. Whoever is on one drives on. */
  private readonly laid: Laid = new Map();
  private way(w: Route | Track | readonly Place[]): Route {
    const r = roadOf(w, (p) => this.g.world.point(p), this.laid); for (const [of, old] of this.laid) { if (this.laid.size <= 40) break; this.laid.delete(of); const i = this.roads.indexOf(Line.of(old)); if (i >= 0) this.roads.splice(i, 1); } return r;
  }
  chase(target: Target, o: ChaseOptions = {}): Driver {
    const v = options('vehicles.chase', o, { distance: ['positive', 12], ram: ['boolean', false], skill: ['number', 0.95], help: 'number?', route: 'any?' });
    if (!target || !((target as any).position instanceof Vector3)) fail('vehicles.chase', 'there is nobody to chase', 'pass a vehicle, a person or an object: police.driver = g.vehicles.chase(suspect).');
    const route = v.route === undefined ? undefined : this.way(v.route as Route); if (route !== undefined && typeof route?.at !== 'function') fail('vehicles.chase', 'route is not a route', 'pass the one a place gives you: route: road.route.'); if (v.help !== undefined && !(v.help >= 0 && v.help <= 2)) fail('vehicles.chase', `help is ${v.help}`, 'it is a share of its power: 0 none, 0.25 a quarter, 1 twice as strong. Without it he is as strong as the one he hunts.');
    return new Chase(this, target, { ...v, route });
  }
  traffic(route: Route, o: TrafficOptions): Flow {
    const ways = (route as { ways?: readonly Route[] | null } | null)?.ways; if (ways && o?.oncoming === undefined && o?.perKm > 0) { const both = ways.map((w) => this.traffic(w, { ...o, perKm: o.perKm / 2 })); this.know(route); return { get count() { return both.reduce((n, f) => n + f.count, 0); }, get cars() { return both.flatMap((f) => f.cars); }, stop() { for (const f of both) f.stop(); } }; } // a road on which people come the other way: each lane in its own direction
    const t = new Traffic(this, route, o, this.streams++); this.know(route); this.flows = this.flows.filter((f) => !f.stopped); this.flows.push(t); return t;
  }
  /** Flows so far: each has a chance of its own. */ private streams = 0;
  race(where: Route | Track, o: RaceOptions): Race { if (Array.isArray(where)) where = this.way(where); const r = new Race(this, where, o); this.know(roadOf(where)); for (const x of this.races) if (x.done) { x.clear(); this.past.push(x); } while (this.past.length > 4) this.shelve(this.past.shift()!); this.races = this.races.filter((x) => !x.done); this.races.push(r); numbered(this.g, 'race', r, { where, o }); return r; }

  /** The last races that are over. In a shared world they keep their number for a while: how they ended is still on its way when the next one begins, and a game may go on showing it. */
  private readonly past: Race[] = [];
  /** Then a race loses its number: every copy lets go of it by itself when another one begins, and nobody has to be told. */
  private shelve(r: Race): void { const t = (this.g as any).things; if (!t) return; const told = t.onGone; t.onGone = null; t.gone(r); t.onGone = told; }
  /** Kinds for ordinary traffic: the ones named, or whatever everyday vehicles the game has loaded. */
  trafficIds(ids?: readonly string[]): readonly string[] {
    if (ids) { if (!ids.length) fail('vehicles.traffic', 'the list of ids is empty', "name some: ids: ['sedan_us', 'pickup_us', 'van_us']."); for (const id of ids) { const it = this.item(id, 'vehicles.traffic'); if (it.kind !== 'vehicle') fail('vehicles.traffic', `"${id}" is not a road vehicle`, 'leave it out.'); this.assets.get(id, 'vehicle', 'vehicles.traffic'); } return ids; }
    const have = Object.values(this.assets.source.items).filter((i) => i.kind === 'vehicle' && this.assets.has(i.id)), plain = have.filter((i) => !/police|ambulance|fire_engine|touring|stock_car|tank|wreck|motorcycle|_army|coupe|gt_|fastback/.test(i.id)), list = (plain.length ? plain : have).map((i) => i.id), lon = ((this.g as any).spec?.where as [number, number] | undefined)?.[1] ?? -77, home = lon > 120 && lon < 150 ? /_jp$/ : lon > -12 && lon < 40 ? /_eu$/ : /_us|_old$/, local = list.filter((i) => home.test(i));
    if (!list.length) fail('vehicles.traffic', 'no vehicles are loaded for it', "name the kinds you want: ids: ['sedan_us', 'taxi_us', 'pickup_us', 'van_us'] or ['sedan_jp', 'taxi_jp', 'truck_jp'].");
    return local.length ? local : list;
  }

  /** Whoever the player drives, if it is one of ours. Of several players the one whose turn it is. */
  get mine(): Car | null { const v = (this.g as any).made?.get?.('player')?.vehicle; return v instanceof Car && !v.gone ? v : null; }
  /** Every car of ours that somebody drives who plays, and who that is. */
  get driven(): { car: Car; who: any }[] { const all: { car: Car; who: any }[] = []; for (const who of playersOf(this.g)) { const car = who.vehicle as unknown; if (car instanceof Car && !car.gone) all.push({ car, who }); } return all; }

  step(dt: number): void {
    const t0 = performance.now(), g = this.g, wet = g.sky.wet, driven = this.driven, F = this.focus; this.time += dt; this.tick++; for (const l of this.roads) if (!l.ready()) break; // before somebody asks for it in the middle of a drive
    let n = 0; const eyes = eyesOf(g), at = (p: Vector3): void => { (F[n++] ??= new Vector3()).copy(p); }; if (eyes.length > 1) for (const p of playersOf(g)) at(driven.find((d) => d.who === p)?.car.position ?? eyes[p.n - 1]!.position); else for (const d of driven) at(d.car.position); if (!n) at(eyes[0]!.position); F.length = n;
    for (const c of this.all) {
      const p = driven.some((d) => d.car === c); if (p === c.player) continue; c.player = p; if (p) { c.help = this.help; c.start(); continue; }
      // He got out: his foot leaves the pedals with him, unless the game has pressed them since, to let the car go on without him.
      const now = c.controls, was = this.feet.get(c) ?? NOTHING; if (!c.driver && was.steer === now.steer && was.throttle === now.throttle && was.brake === now.brake && was.handbrake === now.handbrake && was.gear === now.gear) c.leave();
    }
    for (const { car } of driven) { car.help = this.help; this.feet.set(car, { ...car.controls }); }
    for (let i = this.all.length - 1; i >= 0; i--) if (this.all[i].gone) { goneFrom(g, this.all[i]); this.fleet.drop(this.all[i]); this.all.splice(i, 1); }
    // Of several copies of a run each drives the cars of those who sit there, and one of them all others.
    const told = follows(g), link = (g as any).link as Link | null; if (link) for (const c of this.all) if (c.given) { const by = driven.find((d) => d.car === c)?.who; if (link.moves ? link.moves(c) : by ? by.here : !told) c.mine(); }
    if (link) for (const a of [...this.flying, ...this.boats]) if (a.given && (link.moves ? link.moves(a) : driverOf(g, a)?.here ?? !told)) a.release();
    if (!told) for (const f of this.flows) f.step(F); for (const c of this.all) { if (c.rail) c.rail.hold(c, dt); else if (!told && c.driver && !c.wrecked) c.driver.step(c, dt); }
    if (this.tick % 3 === 0) this.drafts(); for (const r of this.races) if (told) r.told(); else r.step(dt);
    const near2 = 60 * 60; for (const c of this.all) if (!c.rail) c.prepare(dt, c.player || F.some((p) => c.position.distanceToSquared(p) < near2 * 0.25)); else if (c.given) c.soaks(dt);
    if (link) for (const c of this.all) if (c.given) { c.contact.speed = 0; c.contact.car = null; c.felt(); } // the rules have seen it by now
    this.findPairs(dt); const h = dt / SLICES;
    for (let k = 0; k < SLICES; k++) { for (const c of this.all) if (!c.rail) c.slice(h, wet); for (let i = 0; i < this.pairs.length; i += 2) this.touch(this.pairs[i], this.pairs[i + 1]); }
    for (const c of this.all) if (!c.rail) c.finish(dt); for (const c of this.all) c.opens?.step(dt);
    for (const a of this.flying) a.step?.(dt); for (let i = this.boats.length - 1; i >= 0; i--) if (this.boats[i]!.gone) { goneFrom(g, this.boats[i]!); this.boats.splice(i, 1); } else this.boats[i]!.step(dt);
    if (!told) { this.people(); this.strews(); } this.blocks.step(this.all); this.feel.step(dt);
    this.ms += (performance.now() - t0 - this.ms) * 0.05;
  }
  frame(dt: number): void { this.fleet.frame(dt); for (const a of [...this.flying, ...this.boats]) a.frame?.(dt); }
  /** Before each camera of a divided screen draws: whoever looks out of a car's own eyes sees two arms, everybody else a driver. */
  through(_view: unknown, eye: { position: Vector3 }): void { for (const { car } of this.driven) this.fleet.shellOf(car)?.through(eye.position); }
  /** Instruments and gear lever of a car are for whoever drives it: from another car nobody sees them, and each has twenty pieces. */
  unseen(): readonly (Object3D | null | undefined)[] { return this.driven.map(({ car }) => { const s = this.fleet.shellOf(car); return s && s.away > 7 ? s.cockpit?.group : null; }); }
  end(): void { this.fleet.end(); forget(); }

  private findPairs(dt: number): void {
    const a = this.all, out = this.pairs; out.length = 0;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const p = a[i], q = a[j]; if ((p.rail && q.rail) || (p.body.asleep && q.body.asleep)) continue; const dx = p.position.x - q.position.x, dz = p.position.z - q.position.z, r = p.half[2] + q.half[2] + 0.5 + (Math.abs(p.speed) + Math.abs(q.speed)) * dt; if (dx * dx + dz * dz < r * r) { p.loose(); q.loose(); out.push(p, q); } }
  }
  /** Slipstream: whoever drives close behind another car meets less air, and a little of that helps the one in front. */
  private drafts(): void {
    for (const c of this.all) {
      const b = c.body; let best = 0, shove = 0; if (!c.rail && !b.asleep && b.speed > 18) for (const o of this.all) {
        if (o === c || o.gone) continue; const dx = o.position.x - c.position.x, dz = o.position.z - c.position.z; if (dx * dx + dz * dz > 4900) continue; const along = -(dx * b.bx + dz * b.bz), same = o.body.bx * b.bx + o.body.bz * b.bz; if (same < 0.85 || o.body.speed < 12) continue;
        const x = Math.abs(dx * b.rx + dz * b.rz), wide = Math.max(0, Math.min(1, 1.3 - x / (o.plan.half + 0.5))); if (along < 0) { if (-along + o.plan.from - c.plan.to < 3) shove = Math.max(shove, wide); continue; }
        const gap = Math.max(0, along + c.plan.from - o.plan.to), size = Math.max(0.8, Math.min(1.6, (o.plan.half * 2 * o.plan.high) / 2.4)); best = Math.max(best, Math.exp(-gap / 21) * wide * size);
      }
      c.draft += (Math.min(1, best) - c.draft) * 0.16; if (c.draft < 0.01 && !best) c.draft = 0; b.tow = 0.5 * c.draft + 0.07 * shove;
    }
  }
  private touch(a: Car, b: Car): void {
    if (!collide(a.body, a.plan, b.body, b.plan)) return;
    a.touched = b; b.touched = a; for (const [c, o] of [[a, b], [b, a]] as const) if (bump.speed > c.contact.speed && !c.given) { c.contact.speed = bump.speed; c.contact.surface = 'metal'; c.contact.car = o; } if (bump.speed < 0.4) return;
    a.crash(Math.min(bump.speed, bump.ja * 1.3), bump.x, bump.y, bump.z, bump.nx, 0, bump.nz); b.crash(Math.min(bump.speed, bump.jb * 1.3), bump.x, bump.y, bump.z, -bump.nx, 0, -bump.nz);
    this.feel.clash(a, b, bump.speed, bump.x, bump.y, bump.z);
  }

  /** People in the way get hurt, by speed; and whoever plays, once he has been put somewhere: until then nobody stands at [0, 0]. */
  private people(): void {
    const parts = (this.g as any).made as Map<string, any> | undefined, crowd = parts?.get('people')?.all as any[] | undefined, all = presentOf(this.g) as readonly any[], walk = all.filter((p) => !p.vehicle && p.alive); if (!crowd?.length && !walk.length) return;
    for (const c of this.all) {
      const v = Math.hypot(c.velocity.x, c.velocity.z); if (v < 0.3 || (c.rail && !c.given)) continue;
      const near = (p: Vector3): boolean => { const dx = p.x - c.position.x, dz = p.z - c.position.z; if (dx * dx + dz * dz > 40 || Math.abs(p.y - c.position.y) > 1.6) return false; const b = c.body, x = dx * b.rx + dz * b.rz, z = dx * b.bx + dz * b.bz; return Math.abs(x) < c.plan.half + 0.22 && z > c.plan.from - 0.25 && z < c.plan.to + 0.25; };
      if (crowd) for (const p of crowd) if (p.alive && !p.riding && !all.some((q) => p === q.person || p === q.double) && near(p.position)) this.run(c, p, v, (d) => p.hit(d, c.position.clone()));
      for (const p of walk) if (near(p.position)) this.run(c, p, v, (d) => p.hurt?.(d, c.position.clone()));
    }
  }

  /** What is light and stands in its way flies, and the car hardly feels it: cones, boxes, bins, chairs (world/loose.ts). At walking pace it only pushes them along. */
  private strews(): void {
    const W = this.g.world as unknown as World, all = W.loose; if (!all.size) return;
    for (const c of this.all) {
      const u = c.velocity, v = Math.hypot(u.x, u.z), b = c.body; if (v < 0.3 || c.gone || (c.rail && !c.given)) continue; const long = Math.max(-c.plan.from, c.plan.to);
      for (const [o, t] of all) {
        const free = o.parent === this.g.scene, far = long + t.r + 0.6; if (free && (o.position.x - c.position.x) ** 2 + (o.position.z - c.position.z) ** 2 > far * far) continue; // most of them stand somewhere else
        o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, q0 = AT.copy(t.at).applyMatrix4(o.matrixWorld), dx = q0.x - c.position.x, dz = q0.z - c.position.z; if (dx * dx + dz * dz > far * far) continue; const x = dx * b.rx + dz * b.rz, z = dx * b.bx + dz * b.bz, y = q0.y - c.position.y, on = v * 0.02;
        const wide = Math.abs(e[0]! * b.rx + e[2]! * b.rz) * t.half.x + Math.abs(e[4]! * b.rx + e[6]! * b.rz) * t.half.y + Math.abs(e[8]! * b.rx + e[10]! * b.rz) * t.half.z, deep = Math.abs(e[0]! * b.bx + e[2]! * b.bz) * t.half.x + Math.abs(e[4]! * b.bx + e[6]! * b.bz) * t.half.y + Math.abs(e[8]! * b.bx + e[10]! * b.bz) * t.half.z; // as it stands there: past a bicycle at the kerb a car goes closer than past one across the road
        if (Math.abs(x) > c.plan.half + wide - 0.02 || z < c.plan.from - deep - on || z > c.plan.to + deep + on || y > c.plan.high + 0.15 || y < -0.5 || (!free && carried(o))) continue; const had = this.flew.get(o); if (had && this.time - had < 0.15) continue; this.flew.set(o, this.time);
        const rng = (this.dice ??= this.g.rng.fork('loose things')), aside = (Math.sign(x) || 1) * (0.12 + (0.4 * Math.abs(x)) / c.plan.half) * v, up = v < 2 ? 0.1 : Math.min(3.4, 0.5 + v * 0.14) * rng.range(0.7, 1.2), on_ = v < 2 ? 1.15 : rng.range(1.02, 1.22), s = Math.min(9, v * 0.7);
        W.tumble(o, { mass: t.kg, surface: t.surface, velocity: new Vector3(u.x * on_ + b.rx * aside, up, u.z * on_ + b.rz * aside), spin: new Vector3(rng.bell(s), rng.bell(s), rng.bell(s)) });
        this.topples(o, t, q0.y, all); if (!c.given) { const k = 1 - (t.kg / (b.mass + t.kg)) * 1.2; b.vx *= k; b.vz *= k; } this.g.sound.contact('hit', t.surface, q0.clone(), Math.min(1, 0.15 + v / 19));
      }
    }
  }
  /** What stood on it falls down, and what stood on that: the upper half of a pile would hang in the air. `y`: how high its middle was. */
  private topples(o: Object3D, t: Light, y: number, all: ReadonlyMap<Object3D, Light>): void {
    const tall = (q: Object3D, s: Light): number => { const e = q.matrixWorld.elements; return Math.abs(e[1]!) * s.half.x + Math.abs(e[5]!) * s.half.y + Math.abs(e[9]!) * s.half.z; }, m = new Vector3(), at = t.at.clone().applyMatrix4(o.matrixWorld), top = y + tall(o, t);
    for (const [q, s] of all) { const had = this.flew.get(q); if (q === o || (had !== undefined && this.time - had < 0.5)) continue; q.updateWorldMatrix(true, false); m.copy(s.at).applyMatrix4(q.matrixWorld); if (Math.hypot(m.x - at.x, m.z - at.z) > t.r + s.r || Math.abs(m.y - tall(q, s) - top) > 0.1 || carried(q)) continue; this.flew.set(q, this.time); this.topples(q, s, m.y, all); (this.g.world as unknown as World).tumble(q, { mass: s.kg, surface: s.surface }); }
  }
  private readonly flew = new WeakMap<object, number>(); private dice: Random | null = null;

  /** One blow counts once, however long they touch. At walking pace a car only pushes people along. */
  private run(c: Car, who: { position: Vector3; velocity?: Vector3 }, v: number, hurt: (damage: number) => void): void {
    const m = this.met.get(who), again = m && m.car === c && this.time - m.at < 0.8; if (m) { m.car = c; m.at = this.time; } else this.met.set(who, { car: c, at: this.time });
    if (who.velocity) { const u = who.velocity, k = v < 3.5 ? 1 : 0.6; if (u.x * c.velocity.x + u.z * c.velocity.z < v * v * k) { u.x += (c.velocity.x * 1.1 - u.x) * 0.35 * k; u.z += (c.velocity.z * 1.1 - u.z) * 0.35 * k; } }
    if (again || v < 3.5 || (who as any).crew) return; /* people who work in the pits know how to jump aside */ hurt(Math.max(5, v * v * 0.9)); this.feel.thud(c, who.position, v);
  }
  private met = new WeakMap<object, { car: Car; at: number }>();

  /** In whose cabin is that place? @internal */
  cabin(p: Vector3): Car | null {
    for (const c of this.all) { const { half, high, from, to } = c.plan, x = p.x - c.position.x, y = p.y - c.position.y, z = p.z - c.position.z, r = Math.max(to, -from) + high; if (x * x + y * y + z * z > r * r || c.gone) continue; o.set(x, y, z).applyQuaternion(q.copy(c.object.quaternion).invert()); if (Math.abs(o.x) < half && o.y > 0.1 && o.y < high && o.z > from && o.z < to) return this.fleet.shape(c.look) ? c : null; } return null;
  }
  /** Is nothing of this one between there and there but glass, or a door that stands open? So one sees who sits in it, and so he sees what is outside (camera/index.ts): the boxes round which people walk have no windows. @internal */
  shows(car: Car, from: Vector3, to: Vector3): boolean {
    const way = sight.subVectors(to, from), at = glance.copy(from); let left = way.length() - 0.12; way.normalize(); // a head is as large as that
    for (let i = 0; i < 8 && left > 0; i++) { const h = this.ray(at, way, left, undefined, car); if (!h) return true; if (h.surface !== 'glass') return false; at.copy(h.point).addScaledVector(way, 0.004); left -= h.distance + 0.004; } return left <= 0;
  }
  /** Shots and glances: the real panels of each vehicle, or of this one alone. */
  private ray(from: Vector3, dir: Vector3, max: number, ignore: readonly unknown[] | undefined, only?: Car): Hit | null {
    let best = max, hit: Hit | null = null;
    for (const c of this.all) {
      if (c.gone || (only ? c !== only : ignore && (ignore.includes(c) || ignore.includes(c.object)))) continue;
      const r = c.half[2] + 0.6, ox = c.position.x - from.x, oy = c.position.y + 0.8 - from.y, oz = c.position.z - from.z, along = ox * dir.x + oy * dir.y + oz * dir.z; if (along < -r || along > best + r || ox * ox + oy * oy + oz * oz - along * along > r * r) continue;
      const whole = c.ajar ? null : this.fleet.shape(c.look), body = c.ajar ? this.fleet.piece(c.look, -1) : null, mesh = whole ?? body?.mesh; q.copy(c.object.quaternion).invert(); o.copy(from).sub(c.position).applyQuaternion(q); d.copy(dir).applyQuaternion(q); let met = mesh ? mesh.ray(o.x, o.y, o.z, d.x, d.y, d.z, best, raw) : slab(o, d, c, best), glass = met && (whole ? this.fleet.isGlass(c.look, raw.tri) : !!body && raw.tri >= body.glass);
      if (body) { // through an open door goes what would have met it; the leaf stands somewhere else
        let far = met ? raw.t : best; const n = [raw.nx, raw.ny, raw.nz] as [number, number, number]; for (const l of c.doors) { const p = this.fleet.piece(c.look, l.n); if (!p) continue; const { position: at, quaternion: turn } = l.object; back.copy(turn).invert(); o2.copy(o).sub(at).applyQuaternion(back); d2.copy(d).applyQuaternion(back); if (!p.mesh.ray(o2.x, o2.y, o2.z, d2.x, d2.y, d2.z, far, raw)) continue; far = raw.t; met = true; glass = raw.tri >= p.glass; o2.set(raw.nx, raw.ny, raw.nz).applyQuaternion(turn).toArray(n); } raw.t = far; [raw.nx, raw.ny, raw.nz] = n;
      }
      if (!met) continue; best = raw.t; hit = { point: from.clone().addScaledVector(dir, best), normal: new Vector3(raw.nx, raw.ny, raw.nz).applyQuaternion(c.object.quaternion), distance: best, surface: glass ? 'glass' : 'metal', object: c.object, person: null, vehicle: c }; if (hit.normal.dot(dir) > 0) hit.normal.negate();
    }
    return hit;
  }
  /** Somebody real sits at the wheel: then the figure that comes with the car stays away. */
  manned(c: Car): boolean { const all = (this.g as any).made?.get?.('people')?.all as { riding?: unknown; position: Vector3 }[] | undefined, e = c.data.points.eye_driver; if (!all?.length || !e) return false; for (const p of all) if (p.riding && p.riding === c.object) { q.copy(c.object.quaternion).invert(); o.copy(p.position).sub(c.position).applyQuaternion(q); if (Math.sign(o.x || e[0]) === Math.sign(e[0]) || Math.abs(e[0]) < 0.15) return true; } return false; }
  /** Anyone within reach, nearest first. */
  /** Light that cars throw on a point, lux: the same with pictures and without. @internal */
  lightAt(p: Vector3, without?: Vector3): number { return shine(this.all, p, without); }
  near(at: Target, within: number): Car[] { const p = where(at, new Vector3()); return this.all.filter((c) => !c.gone && c.position.distanceTo(p) < within).sort((a, b) => a.position.distanceToSquared(p) - b.position.distanceToSquared(p)); }
}
const q = new Quaternion(), back = new Quaternion(), o = new Vector3(), d = new Vector3(), o2 = new Vector3(), d2 = new Vector3(), glance = new Vector3(), sight = new Vector3(), raw = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, NOTHING: Vehicle['controls'] = { steer: 0, throttle: 0, brake: 0 };
function slab(o: Vector3, d: Vector3, c: Car, max: number): boolean {
  const lo = [-c.plan.half, 0.2, c.plan.from], hi = [c.plan.half, c.plan.high, c.plan.to], O = [o.x, o.y, o.z], D = [d.x, d.y, d.z]; let t0 = 0, t1 = max, ax = 0;
  for (let i = 0; i < 3; i++) { const k = 1 / (D[i] || 1e-12), a = (lo[i] - O[i]) * k, b = (hi[i] - O[i]) * k, n = Math.min(a, b), f = Math.max(a, b); if (n > t0) { t0 = n; ax = i; } t1 = Math.min(t1, f); if (t0 > t1) return false; }
  raw.t = t0; raw.tri = 0; raw.nx = ax === 0 ? -Math.sign(D[0]) : 0; raw.ny = ax === 1 ? -Math.sign(D[1]) : 0; raw.nz = ax === 2 ? -Math.sign(D[2]) : 0; return true;
}
export { Car } from './car.ts';
export type { CarDoor, DoorName, SeatName, SeatPlace } from './doors.ts';
export type { Livery } from './livery.ts';
export type { Race, RaceOptions, Standing, Track } from './race.ts';
