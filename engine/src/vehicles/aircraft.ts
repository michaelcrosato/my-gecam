import { Color, type Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { kelvin } from '../camera/electronics.ts';
import type { Controls, Done, Driver, Facing, Game, Hit, Person, Place, Route, Surface, Vehicle } from '../contract.ts';
import { Assets } from '../core/assets.ts';
import { Bot } from '../core/autopilot.ts';
import { choose, fail, options } from '../core/errors.ts';
import { diceFor, follows, goneFrom, type Shape, SHAPES, unnumbered, within } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import { driverOf, handsOf, lensesOf, looksOf, nearestEye } from '../core/seats.ts';
import type { Lamp } from '../light/lamps.ts';
import type { Hittable, World } from '../world/index.ts';
import { empties } from './car.ts';
import { hexOf } from './colors.ts';
import { Air } from './flight-air.ts';
import { autofly, autoland, worked } from './flight-bot.ts';
import { buildCraft, type Craft, skis, splitGear } from './flight-build.ts';
import type { Runway } from './flight-easy.ts';
import { type Fault, type From, landable, lineUp, routeOf, THING, throughWindow } from './flight-ground.ts';
import { HeliFlight } from './flight-heli.ts';
import { type Flown, type Goal, Pilot, RotorPilot, stripOf } from './flight-pilot.ts';
import { type Guidance, Guide } from './flight-guide.ts';
import { type Arm, Hands } from './flight-hands.ts';
import { Shell } from './flight-solid.ts';
import { type Airframe, AIRFRAMES, ROTORCRAFT, type RotorSpec } from './flight-types.ts';
import { fitPass } from './flight-glass.ts';
import { Flight, type Floor, type Knock } from './flight.ts';
import type { Readings, Units } from './panel.ts';
import type { Card } from './panel-scraps.ts';
import { glb } from '../props/load.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
// Registered from here, so that a game without aircraft is packed without all of this.
Bot.pilot = autoland; Bot.flyer = autofly;
Assets.loader('aircraft', async (item, get) => {
  if (!item.files.model) return { item, scene: null };
  const scene = await glb(await get('model'), undefined, item.id); if (item.data?.gear) splitGear(scene, item.data.gear);
  return { item, scene };
});

/** What a game may say when it adds one. */
export interface AircraftOptions { /** A place, or a strip: ready to take off there. */ at: Place | Route | { readonly route: Route }; /** On a strip: from which end. 'start' = the way one lands there, 'end' = from the far end back, or about which way, in degrees. Default: the better way out. */ from?: From; facing?: Facing; /** Ground colour. Its line and letters are those of the scheme that comes nearest to it. */ base?: string; /** The line along it. */ color?: string; plate?: string; tune?: { [part: string]: number | undefined }; driver?: Driver | null; speed?: number; parked?: boolean; dirt?: number; assist?: 'gentle' | 'expert'; /** With 'gentle': let go of the stick, the wings come level. */ levels?: boolean; /** With 'gentle': false leaves the way down to a strip to whoever flies; only the last metres are softened. */ lands?: boolean; units?: Units; /** Who sits in it: a person of the library, or `{ id, name, voice }` (what captions call him, and how he speaks), or nobody. */ pilot?: string | false | { id?: string; name?: string; voice?: string }; load?: number; fuel?: number; gear?: 'wheels' | 'skis'; dials?: number; thirst?: number; icing?: number; /** What stands on the card taped to the panel, first its heading: `['MAIL RUN', 'Loon Lake 240']`. Default: the strips of the country, with the course from one to the next. */ note?: readonly string[] }
/** The engines of an aircraft, as one: `plane.engine`. */
export interface Engineroom { /** Runs, or is switched on and off. */ on: boolean; /** Loses power over some seconds and coughs until it stops; `power` is what is left. */ fail(o?: { seconds?: number; power?: number; which?: number }): void; /** As good as new, and running. */ fix(): void; /** Share of its power it can still give, and ice in the carburettor, 0..1. */ readonly health: number; readonly carbIce: number; readonly rpm: number }
export interface Landing { /** Metres per second downwards at the first touch. Under 1 is smooth, over 2 costs a little, over 3.3 bends something. */ verticalSpeed: number; /** Metres beside the centre line of the nearest strip, right positive, and behind its start. Both 0 where no strip is known. */ centre: number; distance: number; /** Whether it was on that strip. */ onStrip: boolean; /** m/s over the ground. */ speed: number; /** Metres from touching down to standing still, once it stands. */ roll: number }
/** All the ways in which one comes to its end, in the words of this engine. */
const ENDS = /^(?:(?:the (?:left |right )?(?:propeller|nose|roof|belly|tail|fin|wing|rotor)|it) hit (?:the|a|an) [a-z]{2,16}|it (?:flew too fast and came apart|was pulled about until it came apart|tipped over|came down without wheels|came down in the water|came down too hard, \d{1,3} m\/s|broke|came apart))$/;
type Flying = Aircraft;
declare module '../contract.ts' {
  /** An aeroplane or helicopter: what `add` gives for their ids. For a game's own state: `import { game, type Aircraft } from 'gecam'`. */
  export type Aircraft = Flying;
  // One line per id: TypeScript then knows that these fly.
  interface VehiclesPart {
    /** An aeroplane or helicopter with cockpit and pilot, on its wheels or, given a height and a speed in m/s, in the air. */
    add(id: 'bush_plane', o: AircraftOptions): Flying;
    add(id: 'trainer', o: AircraftOptions): Flying;
    add(id: 'crop_duster', o: AircraftOptions): Flying;
    add(id: 'twin_prop', o: AircraftOptions): Flying;
    add(id: 'jet_fighter', o: AircraftOptions): Flying;
    add(id: 'helicopter', o: AircraftOptions): Flying;
  }
}

/** The numbers it flies by, with a game's factors for power, drag and weight. */
function tuned(id: string, tune: AircraftOptions['tune']): { rotor: RotorSpec | undefined; spec: Airframe } {
  const t = options('vehicles.add tune', tune ?? {}, { power: ['positive', 1], drag: ['positive', 1], weight: ['positive', 1] }), f = AIRFRAMES[id], h = ROTORCRAFT[id];
  const rotor = h && { ...h, empty: h.empty * t.weight, power: h.power * t.power, body: { ...h.body, front: h.body.front * t.drag } }; if (rotor) return { rotor, spec: rotor as unknown as Airframe };
  return { rotor: undefined, spec: { ...f, empty: f.empty * t.weight, engines: f.engines.map((e) => ({ ...e, max: e.max * t.power })), body: { ...f.body, drag: f.body.drag * t.drag, washed: f.body.washed * t.drag } } };
}
/** The card on the panel: what the game wants on it, else the strips of the country in their order, each with the course that leads there from the one before. */
function cardOf(g: Game, note: readonly string[] | undefined): Card {
  if (note?.length) return { title: String(note[0]).toUpperCase(), lines: note.slice(1).map((l) => { const [, a, b] = /^(.*?)\s*(\S*\d\S*)?$/.exec(String(l).toUpperCase())!; return [a, b ?? '']; }) };
  const all = ((g as any).made?.get?.('place')?.standing ?? []) as { strips?: readonly { name?: string; position?: Vector3 }[] }[], l = all.flatMap((p) => p?.strips ?? []).filter((s) => s.name && s.position); if (l.length < 2) return { title: 'TODAY', lines: [['OIL', '4 QT'], ['TIRES', '28 LB'], ['MAIL', 'FRI.'], ['CALL ANN', '']] };
  return { title: 'MAIL RUN', lines: l.map((s, i) => { const p = l[i - 1]?.position, q = s.position!; return [s.name!.toUpperCase(), p ? String((Math.round(Math.atan2(q.x - p.x, p.z - q.z) / RAD) + 360) % 360 || 360).padStart(3, '0') : '']; }) };
}
/** One sky for all aircraft of a game. */
const skies = new WeakMap<object, { air: Air; tick: number }>();
function airOf(g: Game): Air {
  let s = skies.get(g);
  if (!s) {
    const month = () => +g.sky.time.slice(5, 7), hour = () => +g.sky.time.slice(11, 13), lat = Math.abs((((g as any).spec?.where as [number, number]) ?? [39, -77])[0]), south = ((((g as any).spec?.where as number[]) ?? [39])[0] < 0 ? 6 : 0);
    const air = new Air({
      wind: () => g.sky.wind, weather: () => g.sky.weather, ground: (x, z) => below(g, x, 6000, z, null).y,
      temperature: () => { const t = 30 - 0.42 * Math.max(0, lat - 8) + 0.27 * lat * Math.cos(((month() + south - 7) / 6) * Math.PI) + 4 * Math.cos(((hour() - 15) / 12) * Math.PI); return g.sky.weather === 'snow' ? Math.min(t, -1) : t; },
      sun: () => (g.sky.night ? 0 : clamp(g.engine.sky.keyDir.y * 1.5, 0, 1)),
    }, ((g as any).spec?.seed ?? 1) * 13 + 5);
    // A place with clouds of its own says how deep one is in them, through g.clouds.
    const at = new Vector3();
    air.seen = (x, y, z) => { const c = (g as any).clouds; return typeof c?.at === 'function' ? (c.at(at.set(x, y, z)) as number) : null; };
    skies.set(g, (s = { air, tick: -1 }));
  }
  if (s.tick !== g.engine.tick) { s.tick = g.engine.tick; s.air.step(1 / 60); }
  return s.air;
}
const from = new Vector3(), way = new Vector3(), DOWN = new Vector3(0, -1, 0), NONE: Floor = { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'dirt' };
/** First solid thing under a point, without the aircraft itself; or the sea, if that lies higher: nobody flies under it. */
function below(g: Game, x: number, y: number, z: number, ignore: readonly unknown[] | null): Floor {
  const h = g.world.ray(from.set(x, y, z), DOWN, 12000, { people: false, vehicles: 'block', ignore: ignore ?? undefined });
  const f: Floor = h ? { y: h.point.y, normal: h.normal, surface: h.surface } : { ...NONE }, seas = (((g as unknown as { root?: object }).root ?? g) as { seas?: Iterable<{ covers(x: number, z: number): boolean; height(x: number, z: number): number }> }).seas;
  if (seas) for (const s of seas) if (s.covers(x, z)) { const w = s.height(x, z); if ((w > f.y || !h) && w < y) { f.y = w; f.normal = NONE.normal; f.surface = 'water'; } } return f;
}

/** How high the water stands over this place, null where it does not: what is called [x, z] out at sea is its bed. */
function drowned(g: Game, p: Vector3): number | null { const seas = (((g as unknown as { root?: object }).root ?? g) as { seas?: Iterable<{ wet(p: Vector3): boolean; height(x: number, z: number): number }> }).seas; let y: number | null = null; if (seas) for (const s of seas) if (s.wet(p)) y = Math.max(y ?? -Infinity, s.height(p.x, p.z)); return y; }

/** An aeroplane in the world: flown by the player, by a pilot of its own, or parked. */
export class Aircraft implements Vehicle {
  readonly id: string;
  readonly object = new Object3D();
  /** The physics. A helicopter has its own, with the same readings. */
  readonly flight: Flight;
  readonly rotary: boolean;
  readonly craft: Craft;
  readonly air: Air;
  readonly units: Units;
  controls: Controls & { pitch: number; rudder: number; boost?: boolean } = { steer: 0, throttle: 0, brake: 0, pitch: 0, rudder: 0 };
  indicator: 'off' | 'left' | 'right' | 'both' = 'off';
  siren = false;
  lastLanding: Landing | null = null;
  /** Strips it knows besides those of the country it is in, for a place a game has built itself. */
  readonly strips: Route[] = [];
  /** Every strip a pilot knows here: those of g.place.wilderness() and airfield(), and `strips`. `lastLanding` is measured on them. */
  get fields(): readonly Route[] {
    const all = ((this.g as any).made?.get?.('place')?.standing ?? []) as { object?: Object3D; strips?: readonly { route: Route }[]; route?: Route; taxiway?: unknown }[], now: unknown[] = [...all, ...this.strips], was = this.surveyed; if (now.length === was.length && now.every((x, i) => x === was[i])) return this.known; this.surveyed = now;
    return (this.known = [...new Set([...all.flatMap((p) => p?.strips?.map((s) => s.route) ?? (p?.taxiway && p.route ? [p.route] : [])), ...this.strips])]);
  }
  private known: readonly Route[] = []; private surveyed: readonly unknown[] = [];
  /** The same strips from both ends, for the help of the gentle setting. */
  private get runways(): readonly Runway[] {
    const all = this.fields; if (all !== this.paved) { this.paved = all; this.laid = all.flatMap((r) => { const { ax, ay, az, bx, by, bz, dx, dz, length } = stripOf(r); return [{ ax, ay, az, dx, dz, length }, { ax: bx, ay: by, az: bz, dx: -dx, dz: -dz, length }]; }); } return this.laid;
  }
  private paved: readonly Route[] | null = null; private laid: readonly Runway[] = []; private lever = 0;
  /** Where the orange needle of the radio compass leads: a strip (then it leads onto its line first and down to it from the better end, see `approach`), a place, a vehicle, or null. */
  get homing(): Place | Route | { readonly route: Route } | { position: Vector3 } | null { return this.led; }
  set homing(to: Place | Route | { readonly route: Route } | { position: Vector3 } | null) { if (to === this.led) return; this.led = to ?? null; const strip = to && landable(to); this.guide = strip ? new Guide(this.flown, strip, this.rotary) : null; }
  private led: Place | Route | { readonly route: Route } | { position: Vector3 } | null = null;
  private guide: Guide | null = null;
  /** The way down to the strip that is `homing`, to be shown and called out to somebody who has never flown. Null while that is no strip. */
  get approach(): Guidance | null { return this.guide; }
  /** The place the needle points at. */
  private get target(): Vector3 | null { const b = this.led as Place | { position: Vector3 } | null; return this.guide?.point ?? (b === null ? null : Array.isArray(b) || b instanceof Vector3 ? this.g.world.point(b as Place) : (b as { position: Vector3 }).position); }
  gone = false;
  /** Whether a microphone at `ear`, on `on`, hears it from inside the cabin: on one of the mounts in there, or at a place of the game's own round about the pilot's head. Not at 'window': that is open, for whoever stands before it is to be heard. */
  shelters(on: any, ear: Vector3): boolean {
    if (on?.parent === this.object && on.name in this.craft.mounts) return INSIDE.has(on.name); const p = this.position, eye = this.craft.eye?.[2]; if (eye === undefined || Math.abs(ear.x - p.x) > 9 || Math.abs(ear.z - p.z) > 9 || Math.abs(ear.y - p.y) > 9) return false;
    const [lo, hi] = this.craft.boxes[0], q = a.copy(ear).sub(p).applyQuaternion(qa.copy(this.object.quaternion).invert()); return q.x > lo[0] && q.x < hi[0] && q.y > lo[1] && q.y < hi[1] && q.z > Math.max(lo[2], eye - 0.9) && q.z < Math.min(hi[2], eye + 1.6);
  }
  /** Heat for the carburettor: 'auto' lets the pilot see to it. */
  carbHeat: boolean | 'auto' = 'auto';
  /** Whoever sits in it. */
  pilot: any = null;
  /** Told about every touch and scrape, after sound and dust. */
  onKnock: ((k: Knock) => void) | null = null;
  private g: Game;
  private rng: Random;
  /** The flicker of its radar goes by pictures, so it must not draw from the chance of the flight. */
  private readonly flicker: Random;
  /** The chance it was made with: paint, marks, wear. */
  readonly dice: number;
  private self: readonly unknown[];
  private driving: Driver | null = null;
  /** Whoever flies it without a player's hands, for the curious. */
  brain: Pilot | RotorPilot | null = null;
  private lamps: 'off' | 'low' | 'high' | null = null;
  private mounts = new Map<string, Object3D>();
  private lights_: { landing: Lamp[]; nav: Lamp[]; panel: Lamp | null; windows: Lamp[] };
  private voice: { rpm: number; load: number; stop(): void } | null = null;
  private down: Landing | null = null;
  private rolled = new Vector3();
  private busy = 0;
  private glassIce = 0;
  private freezing = 1;
  private clock = 0;

  constructor(g: Game, id: string, o: AircraftOptions) {
    this.g = g; this.id = id; this.rng = diceFor(g, `${id}|${g.engine.tick}|${counted(g)}`); this.dice = this.rng.dice; this.flicker = this.rng.fork('radar'); this.air = airOf(g);
    const where = ((g as any).spec?.where as [number, number]) ?? [39, -77], { rotor, spec } = tuned(id, o.tune), jet = !rotor && spec.engines[0].kind === 'jet'; this.rotary = !!rotor;
    this.units = o.units ?? (jet || rotor || spec.engines.length > 1 ? 'knots' : where[1] < -50 ? 'mph' : where[1] > 60 ? 'kmh' : 'knots');
    const floor = (x: number, z: number, y: number) => below(g, x, y, z, this.self); this.flight = rotor ? (new HeliFlight(rotor, this.air, floor) as unknown as Flight) : new Flight(spec, this.air, floor, 1 + Math.floor(this.rng.next() * 900));
    this.flight.open = (x, y, z) => { const p = this.flight.position, d = way.set(x - p.x, y - p.y, z - p.z), l = d.length(); return l > 1 && !g.world.ray(p, d.divideScalar(l), l, { people: false, vehicles: 'block', ignore: this.self as unknown[] }); };
    this.flight.woods = (x, z) => this.wood(x, z); this.flight.assist = o.assist ?? 'gentle'; if (o.levels) this.levels = true; if (o.lands === false) this.lands = false; if (o.fuel !== undefined) this.fuel = o.fuel; if (o.load !== undefined) this.load = o.load; if (o.gear) this.flight.shoes = o.gear; if (o.thirst !== undefined) this.thirst = o.thirst; if (o.icing !== undefined) this.icing = o.icing;
    const coat = LIVERY[id] ?? LIVERY.bush_plane, lot = Math.floor(this.rng.next() * coat.length), own = o.base && hexOf(o.base), [ground, accent, trim] = own ? nearest(coat, own) : coat[lot], base = own || ground;
    this.craft = buildCraft(g, id, spec, { base, accent: o.color ?? accent, trim, mark: o.plate ?? registration(where, this.rng), units: this.units, dials: o.dials ?? 1.4, seed: 1 + Math.floor(this.rng.next() * 9999), wear: 0.55 + 0.45 * (o.dirt ?? this.rng.next()), card: cardOf(g, o.note), limit: `MAX. FREIGHT ${where[1] < -50 ? `${Math.round((spec.most * 2.2046) / 5) * 5} LB` : `${spec.most} KG`}` }, ((g as any).assets.get(id, 'aircraft', 'vehicles.add') as { scene: Group | null }).scene);
    if (o.gear === 'skis') skis(this.craft, spec);
    this.object.name = id; this.object.add(this.craft.root); this.object.userData.vehicle = true; g.scene.add(this.object); this.self = [this, this.object];
    this.lights_ = this.fit();
    const w = g.world as unknown as World; this.shape = { kind: 'vehicle', ray: (a, b, c, d) => this.shot(a, b, c, d) }; w.hittables?.add(this.shape);
    try { const strip = landable(o.at); if (strip) this.lineUp(strip, { from: o.from ?? (typeof o.facing === 'number' ? o.facing : undefined) }); else this.place(o.at as Place, o.facing ?? 0, o.speed ?? 0); }
    catch (e) { w.hittables?.delete(this.shape); this.object.removeFromParent(); throw e; } // it cannot be there: then nothing of it is
    if (this.craft.eye) this.craft.mounts.window = throughWindow(this.craft.eye, this.craft.step, this.stand, this.craft.mounts.shoulder as readonly number[]); if (o.driver) this.driver = o.driver;
    this.shell = new Shell(g, this); this.who = o.pilot; if (o.parked) this.parked = true; else this.seat(o.pilot);
  }
  private shape: Hittable;
  private shell: Shell;
  /** Engine off and brakes on, as it was left. Whoever takes the controls, the player or a pilot, starts it. */
  get parked(): boolean { return this.asleep; }
  set parked(yes: boolean) { if (yes === this.asleep) return; this.asleep = yes; for (const e of this.flight.engines) { e.on = !yes; if (yes) e.rpm = 0; else e.starter = true; } this.flight.sticks.brake = yes ? 1 : 0; }
  private asleep = false;
  /** Who is to sit in it. */
  private who: AircraftOptions['pilot'];

  // ---------------------------------------------------------------------------------------------- what games read
  get position(): Vector3 { return this.flight.position; }
  get velocity(): Vector3 { return this.flight.velocity; }
  get heading(): number { return this.flight.now.heading; }
  set heading(h: number) { if (!Number.isFinite(h)) fail('aircraft.heading', `the heading is ${h}`, 'give degrees clockwise from north.'); this.place(this.position.clone(), h, this.speed); }
  /** m/s through space, climbing as well. Standing on its wheels it is none. */
  get speed(): number { const f = this.flight; return f.onGround && f.now.ground <= 0.02 ? 0 : f.velocity.length(); }
  get kmh(): number { return this.speed * 3.6; }
  get rpm(): number { return this.flight.engines[0].rpm; }
  get gear(): number { return 0; }
  get damage(): number { return this.flight.damage; }
  get wrecked(): boolean { return this.flight.wrecked; }
  /** What wrecked it, for the last page of a game: 'the propeller hit the ground'. Null while it is whole. */
  get cause(): string | null { const f = this.flight; return f.wrecked ? f.ruin || 'it broke' : null; }
  /** What the pilot should hear right now: 'stall', 'ground' (it comes too fast), 'fast', 'steep', or null. Horn and shaking come by themselves, words are the game's. */
  get warning(): 'stall' | 'ground' | 'fast' | 'steep' | null { return this.alarm; }
  private alarm: 'stall' | 'ground' | 'fast' | 'steep' | null = null;
  get flaps(): number { return this.flight.sticks.flaps; }
  set flaps(n: number) { if (!(n >= 0 && n <= 3)) fail('aircraft.flaps', `flaps are ${n}`, 'use a notch: 0 up, 1 for take-off, 2 for the approach, 3 for landing.'); this.flight.sticks.flaps = Math.round(n); }
  /** Wheels out: true or false, for aircraft whose wheels fold away. They come out by themselves on a slow, low approach when flying gently. */
  get wheels(): boolean { return this.flight.sticks.wheels; }
  set wheels(down: boolean) { this.flight.sticks.wheels = !!down || !this.flight.spec.folds; }
  get pitch(): number { return this.flight.now.pitch; }
  get bank(): number { return this.flight.now.bank; }
  get altitude(): number { return this.position.y; }
  /** Metres between the wheels and the ground. */
  get height(): number { return Math.max(0, this.flight.now.height - this.stand); }
  get airspeed(): number { return this.flight.now.cas; }
  get verticalSpeed(): number { return -this.flight.now.sink; }
  private get tank(): number { return this.flight.spec.fuel * (this.rotary ? 0.5 : 1); }
  get fuel(): number { const f = this.flight; return (f.fuel[0] + f.fuel[1]) / (2 * this.tank); }
  set fuel(x: number) { if (!(x >= 0 && x <= 1)) fail('aircraft.fuel', `fuel is ${x}`, 'it is a share of full tanks: 0 empty .. 1 full.'); this.flight.fuel = [x * this.tank, x * this.tank]; this.filled = `${++this.count}|${x}`; }
  /** How many times faster than in reality it burns its fuel. A game of ten minutes wants 6 to 10. */
  get thirst(): number { return this.flight.thirst; }
  set thirst(x: number) { if (!(x >= 0)) fail('aircraft.thirst', `the thirst is ${x}`, 'give how many times faster than in reality it burns its fuel: 1 as real, 8 for a short game, 0 never.'); this.flight.thirst = x; }
  get ice(): number { return this.flight.ice; }
  set ice(x: number) { this.flight.ice = clamp(+x || 0, 0, 1); }
  /** 0 clear glass .. 1 iced over. */
  get frost(): number { return this.glassIce; }
  set frost(x: number) { this.glassIce = clamp(+x || 0, 0, 1); }
  /** How many times faster than in reality ice gathers on wings and glass and in the carburettor. */
  get icing(): number { return this.freezing; }
  set icing(x: number) { if (!(x >= 0)) fail('aircraft.icing', `the icing is ${x}`, 'give how many times faster than in reality ice gathers: 1 as real, 3 for a short game, 0 never.'); this.freezing = x; }
  get stalled(): boolean { return !this.onGround && this.flight.now.loose > 0.35; }
  get onGround(): boolean { return this.flight.onGround; }
  /** Depth in cloud, 0..1. */
  get inCloud(): number { return this.flight.sample.cloud; }
  /** Degrees Celsius outside. */
  get outside(): number { return this.flight.sample.celsius; }
  /**
   * 'gentle' flies for somebody who never has: the stick bends its path and leans it over; let go, it keeps the climb, the descent or the turn,
   * stays off the ground, turns from slopes it cannot climb, glides to a strip in front and rounds out over it. 'expert' is stick and rudder,
   * with stalls and spins.
   */
  get assist(): 'gentle' | 'expert' { return this.flight.assist; }
  set assist(a: 'gentle' | 'expert') { if (a !== 'gentle' && a !== 'expert') choose('aircraft.assist', 'setting', a, { gentle: 1, expert: 1 }); this.flight.assist = a; }
  /** Let go of the stick, and the wings come level. Else, the default, small banks come back and a turn of more than 16 degrees goes on until somebody ends it. Only with 'gentle'. */
  get levels(): boolean { return !!this.flight.easy?.levels; }
  set levels(yes: boolean) { if (this.flight.easy) this.flight.easy.levels = !!yes; }
  /** The throttle closed before a strip, it lands by itself: turns in, glides to the beginning, lets the flaps out. False: that is up to whoever flies, and only the last metres are softened. Only with 'gentle'. */
  get lands(): boolean { return this.flight.easy?.lands ?? true; }
  set lands(yes: boolean) { if (this.flight.easy) this.flight.easy.lands = !!yes; }
  /**
   * What the help of 'gentle' does right now. 'landing': the throttle is under two thirds, a strip lies ahead within 1.9 km, and it glides there by itself, with
   * flaps and wheels. 'slope': it turns away from a hillside it cannot climb over. Null: nothing, or somebody else flies.
   */
  get helping(): 'landing' | 'slope' | null { const f = this.flight, e = f.easy; return !e || f.assist !== 'gentle' || f.sticks.steady || f.onGround ? null : e.sure > 0.5 ? 'landing' : e.wall ? 'slope' : null; }
  /** kg of freight on board: heavier means longer runs and slower climbs. More than it takes (bush_plane 420, trainer 300, crop_duster 1100, twin_prop 1500, jet_fighter 2600, helicopter 1300) is left behind. */
  get load(): number { return this.flight.load; }
  set load(kg: number) { const most = this.flight.spec.most; if (!(kg >= 0)) fail('aircraft.load', `the load is ${kg} kg`, `the ${this.id.replace(/_/g, ' ')} takes 0 to ${most} kg.`); if (kg > most * 1.02 && !this.full) { this.full = true; this.g.log(`${this.id}: ${Math.round(kg)} kg do not fit, it takes ${most} kg`); } this.flight.load = Math.min(kg, most); }
  private full = false;
  readonly engine: Engineroom = ((a: Aircraft) => ({
    /** Runs, or is switched on and off. */
    get on(): boolean { return a.flight.engines.some((e) => e.running); },
    set on(v: boolean) { for (const e of a.flight.engines) { e.on = v; if (v) e.starter = true; } },
    /** Trouble: loses power over some seconds and coughs until it stops. `power` is what is left at the end. */
    fail(o: { seconds?: number; power?: number; which?: number } = {}): void { const v = options('aircraft.engine.fail', o, { seconds: ['number', 6], power: ['number', 0], which: 'integer?' }); a.note('engine', `${v.seconds}|${v.power}|${v.which ?? ''}|own`); a.trouble = { t: 0, seconds: Math.max(0.1, v.seconds), power: clamp(v.power, 0, 1), which: v.which }; },
    /** As good as new, and running. */
    fix(): void { a.trouble = null; a.faulty.delete('engine'); a.faulty.delete('carburettor'); a.note('engine', ''); a.note('carburettor', ''); for (const e of a.flight.engines) { e.health = 1; e.choke = 0; e.on = true; e.starter = true; } },
    /** Share of its power it can still give, and ice in the carburettor, 0..1. */
    get health(): number { return Math.min(...a.flight.engines.map((e) => e.health)); }, get carbIce(): number { return a.flight.engines[0].choke; }, get rpm(): number { return a.rpm; },
  }))(this);
  private trouble: { t: number; seconds: number; power: number; which?: number } | null = null;
  /**
   * Breaks something for the story; the help of 'gentle' does not see to it. 'engine' runs down to `power` (0) in `seconds` (6). 'carburettor'
   * ices up in `seconds` (20) until the heat is pulled by hand: `plane.carbHeat = true`. 'electrics': lamps, radio compass, fuel and electric
   * dials are dead. 'leak': the tanks are dry in `seconds` (120). Done when it is over: mended, or thawed.
   */
  fail(what: Fault, o: { seconds?: number; power?: number } = {}): Done {
    choose('aircraft.fail', 'fault', what, { engine: 1, carburettor: 1, electrics: 1, leak: 1 }); const v = options('aircraft.fail', o, { seconds: ['positive', { engine: 6, carburettor: 20, electrics: 1, leak: 120 }[what]], power: ['number', 0] }), f = this.flight;
    if (what === 'carburettor' && !f.engines.some((e) => e.spec.kind === 'piston')) fail('aircraft.fail', `the ${this.id.replace(/_/g, ' ')} has no carburettor`, 'use "engine", "electrics" or "leak".');
    const it = { seconds: v.seconds as number, power: clamp(v.power, 0, 1), rate: (f.fuel[0] + f.fuel[1]) / v.seconds }; this.faulty.set(what, it); if (what === 'engine') this.engine.fail(v); this.note(what, `${it.seconds}|${it.power}`); if (what === 'carburettor' && this.carbHeat === true) this.carbHeat = 'auto';
    const all = this.faulty; return { get done() { return all.get(what) !== it; } };
  }
  /** Puts one thing right, or without a name everything, dents and a wreck as well: as good as new. */
  mend(what?: Fault): void {
    const f = this.flight; if (what !== undefined) { choose('aircraft.mend', 'fault', what, { engine: 1, carburettor: 1, electrics: 1, leak: 1 }); this.faulty.delete(what); this.note(what, ''); if (what === 'carburettor') for (const e of f.engines) e.choke = 0; if (what === 'engine') { this.trouble = null; for (const e of f.engines) { e.health = 1; e.on = e.starter = true; } } return; }
    this.faulty.clear(); this.whole(); this.engine.fix(); this.mended = ++this.count; for (const k of FAULTS) this.broke[k] = ''; // the others need to hear only of this
  }
  /** No dents and no wreck any more, and engines that can run. */
  private whole(): void { const f = this.flight; f.damage = 0; f.wrecked = this.crashed = false; f.wings[0] = f.wings[1] = 1; f.broken = f.ruin = ''; this.helpless = 0; for (const e of f.engines) { e.health = 1; e.choke = 0; } }
  /** What was done to one of its parts last, for whoever flies it on another machine: `how` is empty once it was mended. With it goes when that was last: mended and broken again before it was told, it is to be mended there first. */
  private note(what: Fault, how: string): void { const n = ++this.count; if (!how) this.cured[what] = n; this.broke[what] = `${n}|${this.cured[what]}|${how}`; }
  private readonly cured: Record<Fault, number> = { engine: 0, carburettor: 0, electrics: 0, leak: 0 };
  /** What `fail` broke and nothing has mended yet. */
  get faults(): readonly Fault[] { return [...this.faulty.keys()]; }
  private readonly faulty = new Map<Fault, { seconds: number; power: number; rate: number }>();
  private stand = 1.2;

  get lights(): 'off' | 'low' | 'high' { return this.faulty.has('electrics') ? 'off' : this.lamps ?? (this.running ? (this.dark && this.height < 150 ? 'high' : 'low') : 'off'); }
  set lights(l: 'off' | 'low' | 'high') { if (!['off', 'low', 'high'].includes(l)) choose('vehicle.lights', 'setting', l, { off: 1, low: 1, high: 1 }); this.lamps = l; }
  private get running(): boolean { return this.flight.engines.some((e) => e.running); }
  private get dark(): boolean { return this.g.sky.night || this.g.engine.sky.keyDir.y < 0.05; }
  horn(): void { /* aircraft have none; the stall horn sounds by itself */ }

  get driver(): Driver | null { return this.driving; }
  set driver(d: Driver | null) { if (d !== null && typeof d?.step !== 'function') fail('aircraft.driver', 'that is not a pilot', 'use plane.land(strip), plane.flyTo(place), plane.fly(route), plane.join(other) or plane.hunt(other); or set your own { step(plane, dt) {} }, or null.'); this.driving = d; if (!d) this.controls = { steer: 0, throttle: this.flight.sticks.throttle, brake: 0, pitch: 0, rudder: 0 }; }

  // ---------------------------------------------------------------------------------------------- a pilot of its own
  /** What a pilot sees of this aircraft. */
  readonly flown: Flown = ((a: Aircraft): Flown => { const f = () => a.flight; return {
    get position() { return f().position; }, get velocity() { return f().velocity; }, get now() { return f().now; }, get sticks() { return f().sticks; }, get assist() { return f().assist; }, get onGround() { return f().onGround; }, get spec() { return f().spec; }, get tailwheel() { return f().tailwheel; }, get air() { return a.air; }, get mass() { return f().mass; }, get ice() { return f().ice; }, get trim() { return f().trim; },
    get usual() { const s = f().spec; return s.empty + s.fuel * (a.rotary ? 0.8 : 1.5) + s.load; }, land: (x, z) => a.lies(x, z), woods: (x, z) => a.wood(x, z), grip: (x, z) => ({ snow: 0.5, ice: 0.3, water: 0.3, mud: 0.7 } as Record<string, number>)[below(a.g, x, 6000, z, a.self).surface] ?? 1,
  }; })(this);
  /** Height of the land. A wilderness knows it four times faster than a ray finds it, and pilots ask thousands of times. */
  private lies(x: number, z: number): number {
    void this.places; return this.wild ? this.wild.height!(x, z) : below(this.g, x, 6000, z, this.self).y;
  }
  private wild: { height?(x: number, z: number): number; trees?: unknown } | null = null;
  /** The places that stand in the country. Asked for once in a step, for a pilot who looks for his way wants to know the land at thousands of points; while a world is made each time. */
  private get places(): readonly any[] {
    const { tick } = this.g.engine; if (tick !== this.looked || !tick) { this.looked = tick; this.stood = ((this.g as any).made?.get?.('place')?.standing ?? []) as any[]; this.wild = this.stood.find((p) => p?.strips && typeof p.trees === 'function' && typeof p.height === 'function') ?? null; } return this.stood;
  }
  private looked = -1; private stood: readonly any[] = [];
  /** How high the trees stand there: 15 m in a wood, none where they were felled before and behind a strip. */
  private wood(x: number, z: number): number {
    this.lies(x, z); const w = this.wild as { trees(x: number, z: number): number } | null, t = w ? w.trees(x, z) : 0; if (t < 0.12) return 0;
    for (const s of this.runways) { const u = (x - s.ax) * s.dx + (z - s.az) * s.dz, past = Math.max(0, -u, u - s.length); if (past < 420 && Math.abs(-(x - s.ax) * s.dz + (z - s.az) * s.dx) < 29 + past * 0.14) return 0; } return Math.min(15, t * 40);
  }
  private send(goal: Goal): Done {
    const p = (this.brain ??= this.rotary ? new RotorPilot(this.flown) : new Pilot(this.flown)), self = this; p.knows(this.fields); p.set(goal); let done = false;
    const d: Driver = { step(_c, dt) { done = p.step(dt) || done; self.steers(p, dt); } }; this.driver = d; // he flies on after he has arrived, and stays there or goes by: he has arrived all the same
    return { get done() { return done || self.driving !== d || self.wrecked || self.gone; } };
  }
  /** Hands of an AI pilot: the lever moves no faster than a player's. */
  private steers(p: Pilot | RotorPilot, dt: number): void { const o = p.out, c = this.controls, s = this.flight.sticks; c.steer = o.roll; c.pitch = o.pitch; c.rudder = o.yaw; c.brake = o.brake; c.boost = o.boost; c.throttle = clamp(o.throttle, s.throttle - dt * 0.6, s.throttle + dt * 0.6); s.flaps = o.flaps; this.wheels = o.wheels; s.steady = true; }
  /** Flies to a strip and lands there, from the air or from wherever it is parked. */
  land(strip: Route | { route: Route }): Done { return this.send({ do: 'land', route: routeOf(strip, 'aircraft.land') }); }
  /** Flies to a place; `height` above the sea (default: safely over the land), `kmh`. */
  flyTo(to: Place, o: { height?: number; kmh?: number } = {}): Done { const v = options('aircraft.flyTo', o, { height: 'number?', kmh: 'positive?' }), q = this.g.world.point(to); return this.send({ do: 'to', x: q.x, z: q.z, height: v.height, speed: v.kmh && v.kmh / 3.6 }); }
  /** Follows a flight path given as a Route. */
  fly(route: Route, o: { height?: number; kmh?: number } = {}): Done { const v = options('aircraft.fly', o, { height: 'number?', kmh: 'positive?' }); return this.send({ do: 'route', route: routeOf(route, 'aircraft.fly'), height: v.height, speed: v.kmh && v.kmh / 3.6 }); }
  /** Keeps a place beside another aircraft: metres right, up and behind it. */
  join(leader: { position: Vector3; velocity: Vector3; heading: number }, o: { right?: number; up?: number; back?: number } = {}): Done { const v = options('aircraft.join', o, { right: ['number', 18], up: ['number', 0], back: ['number', 14] }); if (!leader?.velocity) fail('aircraft.join', 'there is nobody to fly beside', 'pass another aircraft: second.join(first, { right: 20, back: 15 }).'); return this.send({ do: 'follow', who: leader, right: v.right, up: v.up, back: v.back }); }
  /** Hunts it: stays close behind. */
  hunt(target: { position: Vector3; velocity: Vector3; heading: number }, o: { distance?: number } = {}): Done { const v = options('aircraft.hunt', o, { distance: ['positive', 90] }); if (!target?.velocity) fail('aircraft.hunt', 'there is nothing to hunt', 'pass a vehicle: enemy.hunt(plane).'); return this.send({ do: 'follow', who: target, right: 0, up: 4, back: v.distance, chase: true }); }

  // ---------------------------------------------------------------------------------------------- places
  /** 'shoulder' behind the pilot, 'driver' beside his head, 'dash', 'face' (looks at him), 'cabin', 'nose', 'wing_l', 'wing_r', 'strut', 'gear', 'tail', ... */
  mount(name: string): Object3D {
    let o = this.mounts.get(name); if (o) return o;
    const [x, y, z, yaw, pitch, lens] = choose('aircraft.mount', 'place', name, this.craft.mounts); o = new Object3D(); o.name = name; if (lens) o.userData.fov = lens; o.position.set(x, y, z); o.rotation.order = 'YXZ'; o.rotation.set(pitch * RAD, -yaw * RAD, 0); this.object.add(o); this.mounts.set(name, o); return o;
  }
  /** On its wheels at a place, or in the air when given a height and a speed (m/s). */
  place(at: Place, facing: Facing, speed = 0): void {
    const w = this.g.world, flat = Array.isArray(at) && at.length === 2, p = w.point(at), h = w.heading(facing, p), f = this.flight;
    if (![p.x, p.y, p.z, h, speed].every(Number.isFinite)) fail('aircraft.place', `the place is ${p.x}, ${p.y}, ${p.z}, heading ${h}, speed ${speed}`, 'a calculation before this call produced a broken number.');
    const g0 = below(this.g, p.x, p.y + 4, p.z, this.self), sea = drowned(this.g, p); if (speed <= 1 && (sea !== null || g0.surface === 'water')) fail('aircraft.place', `at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} there is nothing but water`, 'an aircraft stands on land or on a deck. To begin in the air it needs a height and a speed: at: [x, 120, z], speed: 40.');
    if (speed > 1 && !flat && sea !== null) fail('aircraft.place', `it is to fly ${speed} m/s at ${p.y.toFixed(0)} m, but the water there stands at ${sea.toFixed(0)} m`, 'give a greater height: at: [x, 120, z], speed: 40.'); if (speed > 1 && !flat && p.y < g0.y + 3) fail('aircraft.place', `it is to fly ${speed} m/s at ${p.y.toFixed(0)} m, but the ground there is at ${g0.y.toFixed(0)} m`, 'give a greater height: at: [x, 300, z], speed: 50.');
    if (speed > 1) f.place(p.x, flat ? (sea ?? g0.y) + 300 : p.y, p.z, h, speed); else f.place(p.x, g0.y, p.z, h, 0, g0);
    this.moved++; this.controls.throttle = f.sticks.throttle; this.controls.steer = this.controls.pitch = this.controls.rudder = 0; this.stand = f.onGround ? f.position.y - g0.y : this.stand; this.down = null; this.brain?.restart();
    if (this.air.floor === 0 && !this.floored) { this.floored = true; let low = Infinity; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) low = Math.min(low, below(this.g, p.x + i * 1500, 6000, p.z + j * 1500, this.self).y); this.air.floor = low; }
    this.pose();
  }
  private floored = false;
  // ---------------------------------------------------------------------------------- on another copy of the run (core/link.ts)
  /**
   * The same numbers as a car says (Car.SHAPE), and in the places of wheel and gears what a pilot has in his hands: middle of its mass, speed, attitude, turning; pedals, throttle, brake, revs, stick; stick
   * to the side, flaps, wheels, engine, boost and lamps in one; how often it was put somewhere.
   */
  static readonly SHAPE: Shape = SHAPES.plane;
  /** How often the rules have put it somewhere. */
  moved = 0;
  private readonly said = new Quaternion(); private told: readonly number[] | null = null; private put = -1; private landed = false;
  take(): number[] {
    const f = this.flight, p = f.position, v = f.velocity, w = f.spin, s = f.sticks, l = this.lights, q = this.said, k = q.dot(f.quaternion) < 0 ? -1 : 1; q.set(f.quaternion.x * k, f.quaternion.y * k, f.quaternion.z * k, f.quaternion.w * k); // never the other sign for the same attitude
    return [p.x, p.y, p.z, v.x, v.y, v.z, q.x, q.y, q.z, q.w, w.x, w.y, w.z, s.yaw * 60, s.throttle, s.brake, (f.engines[0].rpm / f.engines[0].spec.rpm) * 5000, s.pitch * 15, (Math.round(s.roll * 7) + 7) | (Math.round(s.flaps) << 4) | (s.wheels ? 64 : 0) | (f.engines.some((e) => e.on) ? 128 : 0) | (s.boost ? 256 : 0) | (l === 'low' ? 512 : l === 'high' ? 1024 : 0), this.moved];
  }
  give(n: readonly number[], _dt: number): void {
    const f = this.flight, s = f.sticks, c = this.controls, b = n[18]!; if (n[19] !== this.put) { this.put = n[19]!; this.moved++; } this.told = n; this.held(n); c.rudder = s.yaw = n[13]! / 60; c.throttle = s.throttle = n[14]!; c.brake = s.brake = n[15]!; c.pitch = s.pitch = n[17]! / 15; c.steer = s.roll = ((b & 15) - 7) / 7;
    s.flaps = (b >> 4) & 3; s.wheels = !!(b & 64); s.boost = c.boost = !!(b & 256); this.lamps = b & 1024 ? 'high' : b & 512 ? 'low' : 'off'; for (const e of f.engines) { e.on = !!(b & 128); e.starter = false; e.rpm = (n[16]! / 5000) * e.spec.rpm; } this.asleep = !(b & 128) && n[14]! < 0.02;
  }
  private held(n: readonly number[]): void { const f = this.flight; f.position.set(n[0]!, n[1]!, n[2]!); f.velocity.set(n[3]!, n[4]!, n[5]!); f.quaternion.set(n[6]!, n[7]!, n[8]!, n[9]!).normalize(); f.spin.set(n[10]!, n[11]!, n[12]!); }
  /** Another copy flies it: here it is held where it is said to be, and nothing hurts it. */
  get given(): boolean { return this.told !== null; }
  /** This copy flies it again. @internal */
  release(): void { this.told = null; }
  facts() { const f = this.flight, r = (x: number): number => Math.round(x * 100) / 100, d = this.lastLanding; return { wrecked: f.wrecked ? this.cause : null, damage: r(f.damage), fuel: r(this.fuel), ice: r(f.ice), landing: d && { ...d, verticalSpeed: r(d.verticalSpeed), centre: r(d.centre), distance: r(d.distance), speed: r(d.speed), roll: Math.round(d.roll) } }; }
  /** What the page of whoever flies it says of that, as far as it can be so: how it came down in this engine's own words, or in none. @internal */
  credible(k: any): ReturnType<Aircraft['facts']> {
    const was = this.facts(), d = k?.landing, n = (key: string, most: number): number => within(d[key], -most, most, 0), why = k?.wrecked; return { damage: within(k?.damage, 0, 1, was.damage), fuel: within(k?.fuel, 0, 1, was.fuel), ice: within(k?.ice, 0, 1, was.ice), wrecked: typeof why !== 'string' ? null : ENDS.test(why) ? why : 'it came apart',
      landing: d && typeof d === 'object' ? { verticalSpeed: n('verticalSpeed', 60), centre: n('centre', 9999), distance: n('distance', 99999), speed: n('speed', 999), roll: n('roll', 99999), onStrip: d.onStrip === true } : null };
  }
  learn(k: ReturnType<Aircraft['facts']>): void { const f = this.flight; f.damage = k.damage; f.ice = k.ice; f.fuel = [k.fuel * this.tank, k.fuel * this.tank]; this.lastLanding = k.landing as Landing | null; if (k.wrecked && !f.wrecked) { f.wreck(k.wrecked); this.crashed = true; this.driving = null; } else if (!k.wrecked && f.wrecked) { this.whole(); f.damage = k.damage; } /* mended there */ }
  /** What the rules say of one that somebody else flies: the help he gets, how fast fuel goes and ice comes, freight; that it was filled up, mended, or something in it broken. */
  terms(): (number | string | null)[] { return [this.assist, this.thirst, this.icing, this.load, this.filled, this.mended, ...FAULTS.map((k) => this.broke[k])]; }
  obey(t: Readonly<Record<string, any>>): void {
    if ('0' in t) this.assist = t[0]; if ('1' in t) this.thirst = t[1]; if ('2' in t) this.icing = t[2]; if ('3' in t) this.load = t[3]; if ('5' in t && t[5]) { this.mend(); for (const k of FAULTS) this.cured[k] = t[5]; } if ('4' in t && t[4]) this.fuel = Number(String(t[4]).split('|')[1]);
    for (const [i, what] of FAULTS.entries()) if (String(6 + i) in t && t[6 + i]) {
      const [, cured, seconds, power, which, own] = String(t[6 + i]).split('|'), n = Number(cured); if (n > this.cured[what]) { this.mend(what); this.cured[what] = n; } if (!seconds) continue; const o = { seconds: Number(seconds), power: Number(power) }; if (own) this.engine.fail({ ...o, ...(which ? { which: Number(which) } : {}) }); else this.fail(what, o);
    }
  }
  /** What was done to it last, with a number in front that goes up: 'filled up to so much', 'mended', and for each part 'this broke', or nothing more once it was mended. */
  private filled = ''; private mended = 0; private broke: Record<Fault, string> = { engine: '', carburettor: '', electrics: '', leak: '' }; private count = 0;
  bumped(): void {}

  /**
   * Ready to take off at one end of a strip, turned round and standing, without ice: for the cut between two legs. Without a strip: the one it stands on.
   * `from`: 'start' = the way one lands there, 'end' = from the far end back, or about which way, in degrees; default: the better way out.
   */
  lineUp(strip?: Route | { readonly route: Route }, o: { from?: From } = {}): void {
    const v = options('aircraft.lineUp', o, { from: 'any?' }), p = this.position, f = this.flight; let r = strip === undefined ? null : routeOf(strip, 'aircraft.lineUp');
    if (!r) { let least = 400; for (const q of this.fields) { const s = stripOf(q), a = (p.x - s.ax) * s.dx + (p.z - s.az) * s.dz, far = Math.hypot(-(p.x - s.ax) * s.dz + (p.z - s.az) * s.dx, Math.max(0, -a, a - s.length)); if (far < least) { least = far; r = q; } } if (!r) fail('aircraft.lineUp', 'it stands on no strip it knows', 'say which: plane.lineUp(strip).'); }
    const { at, facing } = lineUp(r, v.from, { land: (x, z) => this.lies(x, z), wind: this.g.sky.wind, off: f.spec.speeds.off, to: this.guide?.middle ?? this.target }, 'aircraft.lineUp'); this.place(at, facing); f.ice = this.glassIce = 0; f.sticks.flaps = 0; f.surfaces.flaps = 0; this.guest = null;
  }
  /**
   * Somebody walks up to the pilot's window and looks in, and the pilot at him: whoever takes the mail. Done when he stands there.
   * `g.cam.mount(plane, 'window')` films him past the pilot.
   */
  meets(who: Person): Done {
    if (typeof who?.goTo !== 'function') fail('aircraft.meets', 'that is nobody', "pass a person: plane.meets(g.people.add('farmer', { at: [x, z] })).");
    const at = { position: new Vector3() }, guest = (this.guest = { who, at, walk: null as Done | null, there: false }); this.host(); guest.walk = who.goTo(at, { near: 0.25 }); const self = this; return { get done() { return guest.there || self.guest !== guest || self.gone; } }; // nor does anybody wait for him when somebody else comes, or it rolls away
  }
  private guest: { who: Person; at: { position: Vector3 }; walk: Done | null; there: boolean } | null = null;
  /** The place at the window moves with the aircraft; once he is there they look at each other, until it rolls on. */
  private host(): void {
    const q = this.guest; if (!q) return; const [x, z] = this.craft.step, p = q.at.position.set(x, 0, z).applyQuaternion(this.flight.quaternion).add(this.position); p.y = below(this.g, p.x, p.y + 1, p.z, this.self).y;
    if (!q.there && q.walk?.done) { q.there = true; const eye = { position: this.position.clone().add(spot.set(...(this.craft.eye ?? [0, 0, 0])).applyQuaternion(this.flight.quaternion)) }; q.who.face(eye); q.who.lookAt(this.pilot ?? eye); } if (!q.who.alive || (q.there && (this.speed > 2 || q.who.position.distanceToSquared(p) > 25))) this.guest = null;
  }
  remove(): void {
    if (!this.gone) empties(this.g, this); this.gone = true; this.hush(); this.metered(null); goneFrom(this.g, this); this.shell.remove(); this.voice?.stop(); if (this.pilot?.riding === this.object && !follows(this.g)) this.pilot.remove?.(); /* whoever has just got out stays, and a copy that is told hears of him by himself */ (this.g.world as unknown as World).hittables?.delete(this.shape); this.object.removeFromParent(); const all = (this.g.vehicles as any).flying as unknown[] | undefined, i = all?.indexOf(this) ?? -1; if (i >= 0) all!.splice(i, 1);
  }

  // ---------------------------------------------------------------------------------------------- every step
  step(dt: number): void {
    if (this.gone) return; airOf(this.g); if (this.asleep && (this.driving || this.mine)) { this.parked = false; if (!this.pilot && !follows(this.g)) this.seat(this.who); } if (!this.pilot && this.g.engine.tick % 15 === 0 && follows(this.g)) this.boarded();
    const f = this.flight, c = this.controls, s = f.sticks, g = this.g, told = this.told; this.clock += dt;
    if (told) { // the air is asked for revs, surfaces, readings and sound, and then it is where it is said to be
      s.steady = true; f.step(dt); this.held(told); if (f.onGround !== this.landed) { this.landed = f.onGround; if (f.onGround && this.speed > 4) (g as any).sound?.contact?.('hit', 'dirt', f.position.clone(), 0.5); }
      this.pose(); this.near = this.close(); if (this.near) this.work(dt); this.crew(); this.hum(dt); this.shell.step(dt, this.speed, this.height); return;
    }
    s.steady = worked(this, g.engine.tick); if (this.driving && !f.wrecked && !follows(g)) this.driving.step(this, dt);
    // Let go, the lever of a helicopter comes back to the middle: it stays at the height it has.
    if (this.rotary && f.assist === 'gentle' && this.mine && !s.steady) { if (!f.onGround && c.throttle === this.lever) c.throttle += clamp(0.5 - c.throttle, -dt * 1.4, dt * 1.4); this.lever = c.throttle; }
    if (!this.rotary) f.runways = this.runways;
    s.roll = clamp(c.steer || 0, -1, 1); s.pitch = clamp(c.pitch || 0, -1, 1); s.yaw = clamp(c.rudder || 0, -1, 1); s.throttle = clamp(c.throttle || 0, 0, 1); s.brake = clamp(c.brake || 0, 0, 1); s.boost = !!c.boost;
    if (f.onGround && s.throttle < 0.1 && (this.guest || (!this.driving && !this.mine))) s.brake = 1; // nobody flies it, or somebody is on his way to the window: it stands on its brakes
    f.wetness = g.sky.wet; f.step(dt);
    this.weather(dt); this.engineRoom(dt); this.bump(); for (const k of f.knocks) this.knock(k); this.settle(dt); this.cripple(dt); this.listen(); this.guide?.step(dt); this.pose(); this.host(); this.near = this.close(); if (this.near) this.work(dt); this.crew(); this.hum(dt); this.shell.step(dt, this.speed, this.height);
  }
  /** Broken for good but not in pieces, or on its belly: two seconds after it has come to rest it counts as wrecked, or a run would never end. */
  private cripple(dt: number): void {
    const f = this.flight, n = f.now; if (f.wrecked) return; const lies = Math.abs(n.bank) > 50 || Math.abs(n.pitch) > 50, stuck = f.broken && (f.engines.every((e) => e.health < 0.05) || Math.min(...f.wings) < 0.6), belly = f.spec.folds && !this.rotary && f.surfaces.wheels < 0.4;
    this.helpless = n.ground < 1.5 && n.height < 6 && (lies || stuck || belly) && !(this.mine && this.g.cheat.safe) ? this.helpless + dt : 0; if (this.helpless > 2) { f.wreck(f.broken || (lies ? 'it tipped over' : 'it came down without wheels')); this.log(`wrecked: ${f.ruin}`); }
  }
  private helpless = 0;
  /** What there is to warn of. */
  private listen(): void {
    const f = this.flight, n = f.now, eased = !this.rotary && f.assist === 'gentle' && !f.sticks.steady, air = !f.onGround && !f.wrecked, jet = !this.rotary && f.spec.engines[0].kind === 'jet';
    this.stalling = air && (n.loose > (this.rotary ? 0.35 : 0.1) || (!this.rotary && n.alpha * RAD > f.stallAngle - 4 * RAD));
    // Just off the ground everything ahead is higher than one is: no alarm as long as it climbs. Nor for banks that 'gentle' itself allows.
    this.alarm = !air ? null : this.stalling && n.height > 3 ? 'stall' : (eased ? f.easy.danger > 0.5 && (f.aloft > 8 || n.sink > 1) : n.sink > 4 && this.height / n.sink < 3.5 && n.cas > f.spec.speeds.approach * 1.35) ? 'ground' : n.cas > f.spec.never * 0.94 ? 'fast' : Math.abs(n.bank) > (jet ? 85 : this.rotary ? 49 : 60) ? 'steep' : null;
  }
  /** One of those who play flies it himself. */
  private get mine(): boolean { return !!driverOf(this.g, this); }
  /** Puts the visible aircraft where the flying one is. */
  private pose(): void { const f = this.flight; this.object.position.copy(f.position); this.object.quaternion.copy(f.quaternion); }

  /** Ice on wings and glass, ice in the carburettor. */
  private weather(dt: number): void {
    const f = this.flight, a = f.sample, falling = this.g.sky.falling, t = a.celsius, wet = Math.max(a.cloud, falling * (t > -6 ? 0.25 : 0.06)), fast = clamp(f.now.tas / 55, 0, 1.3);
    if (t < 0.5 && t > -22 && wet > 0.05 && !f.onGround) { const k = wet * (t > -12 ? 1 : 0.5) * fast * this.freezing; f.ice = Math.min(1, f.ice + (k * dt) / 230); this.glassIce = Math.min(1, this.glassIce + (k * dt) / 95); }
    else { const melt = t > 1 ? 1 / 70 : 1 / 700; f.ice = Math.max(0, f.ice - melt * dt); this.glassIce = Math.max(0, this.glassIce - (melt + (this.running ? 1 / 160 : 0)) * dt); }
    const iced = this.faulty.get('carburettor');
    for (const e of f.engines) if (e.spec.kind === 'piston') {
      if (iced) { e.heat = this.carbHeat === true; e.choke = clamp(e.choke + (e.heat ? -dt / 9 : (dt * 0.95) / iced.seconds), 0, 0.95 * (1 - iced.power)); if (e.heat && e.choke < 0.02) this.faulty.delete('carburettor'); continue; }
      const damp = Math.max(this.air.damp, a.cloud), risk = clamp((damp - 0.5) * 2, 0, 1) * clamp(1 - Math.abs(t - 6) / 15, 0, 1) * (1.15 - f.sticks.throttle), auto = this.carbHeat === 'auto';
      e.heat = auto ? (e.heat ? e.choke > 0.01 : e.choke > 0.14) && f.assist === 'gentle' : (this.carbHeat as boolean);
      e.choke = clamp(e.choke + (e.heat ? -dt / 11 : e.running ? (risk * dt * this.freezing) / 130 : -dt / 60), 0, 1);
    }
  }
  private engineRoom(dt: number): void {
    const f = this.flight, q = this.trouble; for (const e of f.engines) if (e.starter && (e.rpm > e.spec.idle * 0.8 || !e.on)) e.starter = false;
    const leak = this.faulty.get('leak'); if (leak) for (const i of [0, 1]) f.fuel[i] = Math.max(0, f.fuel[i] - (leak.rate * dt) / 2);
    if (q) { q.t += dt; const k = Math.min(1, q.t / q.seconds); f.engines.forEach((e, i) => { if (q.which === undefined || q.which === i) e.health = Math.min(e.health, 1 - k * (1 - q.power)); }); if (k >= 1) this.trouble = null; }
  }
  /** Trees, houses, other solid things in the way of nose and wing tips. */
  private bump(): void {
    const f = this.flight, v = f.velocity, l = v.length(); if (l < 4 || f.wrecked) return;
    const b = f.spec.corners, names = this.rotary ? ['nose', 'blade_l', 'blade_r'] : ['nose', 'wing_l', 'wing_r'], tips = names.map((x) => b[x]), i = this.g.engine.tick % 3, look = dir.copy(v).multiplyScalar(1 / l); for (const k of l > 45 ? [0, 1, 2] : [i, (i + 1) % 3]) { const [x, y, z] = tips[k] as [number, number, number], at = spot.set(x, y, z).applyQuaternion(f.quaternion).add(f.position), h = this.g.world.ray(at, look, l / 24, { people: false, vehicles: 'block', ignore: this.self }); if (h && h.normal.y < 0.72) { f.hurt(names[k], Math.max(0, -h.normal.dot(v)) * 0.9, l * 0.2, h.surface, h.point.x, h.point.y, h.point.z, THING[h.surface] ?? 'something'); v.multiplyScalar(k ? 0.8 : 0.25); if (k) f.spin.y += (k === 1 ? 1 : -1) * Math.min(2.5, l * 0.05); this.log(`hit something with the ${names[k].replace('_l', ' on the left').replace('_r', ' on the right')}`); break; } }
  }
  private log(t: string): void { if (this.busy <= 0) { this.g.log(`${this.id}: ${t}`); this.busy = 1; } }

  private knock(k: Knock): void {
    const g = this.g, at = new Vector3(k.x, k.y, k.z), s = Math.min(1, k.speed / 5), any = g as any;
    if (k.kind === 'touch') {
      const f = this.flight; if (!this.down) { this.down = { verticalSpeed: k.speed, centre: 0, distance: 0, onStrip: false, speed: f.now.ground, roll: 0 }; this.rolled.copy(at); let least = Infinity;
        for (const r of this.fields) { const p = stripOf(r), a = (at.x - p.ax) * p.dx + (at.z - p.az) * p.dz, b = -(at.x - p.ax) * p.dz + (at.z - p.az) * p.dx, far = Math.hypot(b, Math.max(0, -a, a - p.length)); if (!(far < least)) continue; least = far; const same = Math.cos((f.now.heading - p.heading / RAD) * RAD) > 0; this.down.centre = same ? b : -b; this.down.distance = same ? a : p.length - a; this.down.onStrip = Math.abs(b) < (r.lanes * r.laneWidth) / 2 + 2 && a > -5 && a < p.length + 5; } // a wheel may roll beside it
        this.lastLanding = this.down; } else this.down.verticalSpeed = Math.max(this.down.verticalSpeed, k.speed);
      const safe = this.mine && g.cheat.safe; if (k.surface === 'water' && !safe) { if (!f.wrecked) f.wreck('it came down in the water'); any.fx?.burst?.('splash', at, { size: 2 + s * 2, count: 40 }); any.fx?.sound?.('body_splash', at, { gain: 1 + s, rate: 0.5 }); } // wheels are no floats
      if (k.speed > FIRM && !safe) f.damage = Math.min(1, f.damage + (Math.min(k.speed, TOUGH) - FIRM) * 0.04 + Math.max(0, k.speed - TOUGH) * 0.14); if (k.speed > TOUGH && !safe) { if (k.speed > TOUGH * 1.9) f.wreck(`it came down too hard, ${k.speed.toFixed(0)} m/s`); this.log(`hard landing, ${k.speed.toFixed(1)} m/s`); }
      any.sound?.contact?.('hit', k.surface, at, 0.25 + s * 0.75); if (this.mine) handsOf(g, driverOf(g, this)).rumble({ strong: 0.25 + s * 0.75, weak: 0.4, seconds: 0.12 + s * 0.2 });
      if (DUSTY.has(k.surface)) any.fx?.burst?.('dust', at, { size: 0.8 + s * 2, surface: k.surface });
    } else { any.sound?.contact?.(k.speed > 3 ? 'hit' : 'scrape', k.surface, at, Math.min(1, 0.3 + s)); any.fx?.burst?.(k.speed > 5 ? 'dust' : 'sparks', at, { size: 1 + s * 3, surface: k.surface }); if (this.mine) handsOf(g, driverOf(g, this)).rumble({ strong: 1, weak: 1, seconds: 0.3 }); if (this.flight.wrecked && !this.crashed) { this.crashed = true; this.log(`wrecked, ${k.part.replace(/_/g, ' ')} first`); any.fx?.burst?.('smoke', at, { size: 4 }); } }
    this.onKnock?.(k);
  }
  private crashed = false;
  private settle(dt: number): void { this.busy -= dt; const d = this.down, f = this.flight; if (!d) return; if (f.onGround) { d.roll = Math.hypot(f.position.x - this.rolled.x, f.position.z - this.rolled.z); if (f.now.ground < 0.4) this.down = null; } else if (f.aloft > 4) this.down = null; }
  private hum(dt: number): void {
    const f = this.flight, any = this.g as any; if (this.running && !this.voice) this.voice = any.sound?.engine?.(VOICE[this.id] ?? 'propeller', this) ?? null;
    if (this.voice) { this.voice.rpm = this.rotary ? (f as any).rotor * (f.spec as any).rotor.rpm : this.rpm; this.voice.load = this.rotary ? (f as any).power : clamp(f.sticks.throttle + f.engines[0].lit, 0, 2); }
    const by = driverOf(this.g, this); if (by !== this.by) { this.hush(); this.by = by; } if (by) { const shake = f.now.buffet * 0.5 + (f.onGround ? Math.min(0.4, f.now.ground * 0.012) : clamp((f.now.cas / f.spec.never - 0.88) * 5, 0, 0.6) + (this.alarm === 'steep' ? 0.12 : this.alarm === 'ground' ? 0.25 : 0)); handsOf(this.g, by).hum('aircraft', Math.min(1, shake), Math.min(0.5, 0.05 + this.running_ * 0.08 + f.now.buffet * 0.4)); if (this.stalling !== this.blown) { this.blown = this.stalling; if (this.blown) this.warn = any.assets?.has?.('stall_horn') && any.sound?.play?.('stall_horn', { at: this, loop: true, gain: 0.6 }) || null; else { this.warn?.stop?.(0.05); this.warn = null; } } }
    void dt;
  }
  private get running_(): number { return this.flight.engines[0].rpm / this.flight.engines[0].spec.rpm; }
  private stalling = false; private blown = false; private warn: any = null; private by: unknown = null;
  /** The stall horn and the shaking are for whoever flies it, and end with him. */
  private hush(): void { if (this.blown) { this.blown = false; this.warn?.stop?.(0.05); this.warn = null; } if (this.by) handsOf(this.g, this.by).hum('aircraft', 0, 0); this.by = null; }

  // ---------------------------------------------------------------------------------------------- every picture
  frame(dt: number): void {
    if (this.gone) return; const f = this.flight, c = this.craft, s = f.surfaces, n = f.now, th = f.spec.throws, g = this.g, near = this.near;
    if (c.rotor) { const h = f as unknown as HeliFlight, R = h.spec.rotor.rpm * h.rotor, sh = g.engine.view.model.sensor.shutter; c.rotor.update(R, dt, sh); c.rotor.object.parent!.rotation.set(-Math.PI / 2 + h.surfaces.elevator * 0.12 - 0.05, 0, 0); c.rotor.object.rotation.y = -h.surfaces.aileron * 0.12; c.tailRotor?.update(R * 5.1, dt, sh); }
    // Under a low canopy there is no room beside the helmet: a lens that close is where his head would be.
    if (c.low && this.pilot) this.pilot.object.visible = !lensesOf(g).some((l: any) => { const on = l?.holder?.on as Object3D | undefined; return on?.parent === this.object && on.position.distanceToSquared(spot.set(c.eye![0], c.eye![1], c.eye![2] + 0.05)) < 0.07; });
    if (c.gear) for (const o of c.gear) o.visible = s.wheels > 0.4; if (c.lids) c.lids.visible = s.wheels <= 0.4; if (c.flames) c.flames.forEach((o, i) => { const l = f.engines[i].lit; o.visible = l > 0.03; (o.material as any).emissiveIntensity = 70000 * l * (0.8 + 0.3 * Math.sin(this.clock * 90 + i)); o.scale.z = 0.5 + l * (0.6 + 0.12 * Math.sin(this.clock * 61 + i * 2)); });
    const [ar, al] = c.parts.ailerons; if (ar) ar.rotation.x = -s.aileron * th.aileron * RAD * (s.aileron > 0 ? -1 : -0.8) * -1; if (al) al.rotation.x = s.aileron * th.aileron * RAD * (s.aileron > 0 ? 0.8 : 1);
    for (const o of c.parts.flaps) { o.rotation.x = s.flaps * 38 * RAD; } for (const o of c.parts.elevators) o.rotation.x = -(s.elevator > 0 ? th.up : th.down) * s.elevator * RAD; for (const o of c.parts.rudders) o.rotation.y = s.rudder * th.rudder * RAD;
    for (const l of f.legs) { const w = c.parts.wheels.get(l.spec.node); if (!w) continue; const up = Math.min(l.push, l.spec.travel * 1.3); w.hub.position.y = w.home[1] + up; w.tyre.rotation.x = -l.roll % (Math.PI * 2); if (l.spec.steer) w.hub.rotation.y = -l.turn; if (w.leg) { w.leg.position.y = up * 0.5; w.leg.rotation.z = Math.sign(w.home[0]) * up * 0.45; } }
    const shutter = g.engine.view.model.sensor.shutter; for (const p of c.props) p.propeller.update(f.engines[p.engine].rpm, dt, shutter, f.engines[p.engine].spec.turn);
    this.shine(); this.freeze(dt); this.fog(); this.iris(dt); if (!near) return;
    const st = f.sticks;
    const L = c.levers, pull = (o: Object3D | undefined, k: number, far: number) => { if (o) o.position.z = (o.userData.home as Vector3).z + (1 - k) * far; }; if (c.stick && L.throttle) L.throttle.position.z = (L.throttle.userData.home as Vector3).z + 0.07 - 0.16 * st.throttle; else if (L.throttle) L.throttle.rotation.x = 0.42 - 0.84 * st.throttle; if (L.collective) L.collective.rotation.x = (f as any).collective * 0.42; pull(L.prop, 0.75, 0.05); pull(L.mixture, 0.95, 0.04); pull(L.heat, f.engines[0].heat ? 0 : 1, 0.05); if (L.flaps) L.flaps.rotation.x = -s.flaps * 0.62;
    for (const p of c.pedals) p.position.z = (p.userData.home as Vector3).z - p.userData.side * s.rudder * 0.05;
    this.read(dt); this.wear(); this.measure();
  }
  private near = false;
  /** Does any picture show its cabin from close by, also a small one in a corner? */
  private close(): boolean { const p = this.position; if (nearestEye(this.g, p).far < 30) return true; for (const x of this.g.engine.extra ?? []) if (x.on && x.eye.position.distanceTo(p) < 30) return true; return false; }
  /** Hands on things: what the stick does shows at the yoke, also for whoever sits beside. */
  private work(dt: number): void {
    const s = this.flight.surfaces, st = this.flight.sticks, soft = 1 - Math.exp(-dt * 14); this.hands[0] += (s.aileron * 0.75 + st.roll * 0.25 - this.hands[0]) * soft; this.hands[1] += (s.elevator - this.hands[1]) * soft;
    for (const y of this.craft.yokes) { const h = y.userData.home as Vector3; if (this.craft.stick) { y.rotation.x = this.hands[1] * 0.28; y.rotation.z = -this.hands[0] * 0.3; } else { y.position.z = h.z + this.hands[1] * 0.085; y.rotation.z = -this.hands[0] * 55 * RAD; } }
    if (this.craft.bars.lever) this.reach(dt);
  }
  private hands = [0, 0];
  private seen: Readings | null = null;
  private read(dt: number): void {
    const f = this.flight, n = f.now, c = this.craft; if (!c.panel) return; const t = this.g.sky.time, e = f.engines, p = this.target;
    const r = (this.seen ??= { rpm: [], load: [], fuel: [0, 0] } as unknown as Readings); r.cas = n.cas; r.altitude = f.position.y; r.climb = -n.sink; r.pitch = n.pitch; r.bank = n.bank; r.heading = n.heading; r.turn = n.turn; r.ball = n.ball; r.gee = n.gee; r.alpha = n.alpha; r.mach = n.mach;
    if (this.rotary) { r.rpm[0] = (f as any).rotor * 100; r.load[0] = (f as any).power; } else e.forEach((x, i) => { r.rpm[i] = x.spec.kind === 'turbine' ? (x.rpm / x.spec.rpm) * 100 : x.rpm; r.load[i] = x.spec.kind === 'piston' ? clamp(((x.running ? 0.18 + 0.82 * f.sticks.throttle : 1) * (f.sample.density / 1.225) * (1 - 0.6 * x.choke) * 30 - 10) / 25, 0, 1) : x.spec.kind === 'jet' ? x.rpm / 100 : (x.torque * x.rpm) / Math.max(1, (x.spec.max * 60) / (2 * Math.PI)); });
    r.fuel[0] = f.fuel[0] / this.tank; r.fuel[1] = f.fuel[1] / this.tank; r.oilTemp = e[0].oil; r.oilPressure = e[0].pressure; r.carbTemp = f.sample.celsius - 9 + (e[0].heat ? 38 : 0); r.suction = clamp(e[0].rpm / 1800, 0, 1) * 0.72; r.volts = e[0].running ? 0.18 : -0.12; r.outside = f.sample.celsius; r.flaps = f.surfaces.flaps; r.wheels = f.surfaces.wheels; r.clock = +t.slice(11, 13) * 3600 + +t.slice(14, 16) * 60 + +(t.slice(17, 19) || 0);
    r.beacon = p ? Math.atan2(p.x - f.position.x, -(p.z - f.position.z)) / RAD : null; r.radar = n.height; r.stall = this.stalling; r.lowFuel = this.fuel < 0.12; r.fire = false; r.shake = clamp((e[0].running ? 0.35 + 0.4 * f.sticks.throttle + e[0].rough * 1.5 : 0) + f.sample.rough * 0.12 + n.buffet * 2 + (f.onGround ? n.ground * 0.03 : 0), 0, 3);
    if (this.faulty.has('electrics')) { r.volts = -1; r.fuel[0] = r.fuel[1] = 0; r.beacon = null; r.turn = 0; r.lowFuel = r.stall = false; if (c.scope) c.scope.mesh.visible = false; if (c.headUp) c.headUp.on = false; } else { if (c.scope) c.scope.mesh.visible = true; if (c.headUp) c.headUp.on = true; }
    c.panel.light = this.glowing; c.panel.lift = this.lift; c.panel.update(r, dt); this.jet(r, dt); if (c.compass) c.compass.day = this.glowing < 0.3; c.compass?.update(n.heading, Math.max(this.glowing, clamp(this.g.engine.sky.keyLux[1] / 40000 + (this.g.sky.night ? 0 : 0.6), 0, 2) * 14, this.lift / 3), dt, clamp(n.ball * 2, -1, 1), clamp((n.gee - 1) * 0.6, -1, 1));
  }
  private glowing = 0;
  /** Radar scope and head-up display. */
  private jet(r: Readings, dt: number): void {
    const c = this.craft, f = this.flight; if (!c.scope && !c.headUp) return; const seen = this.echoes; seen.length = 0; const all = (this.g.vehicles as any).flying as Aircraft[]; let best: Aircraft | null = null, close = 1e9;
    for (const o of all) if (o !== this && !o.wrecked) { const d = o.position.distanceTo(this.position), b = ((Math.atan2(o.position.x - f.position.x, -(o.position.z - f.position.z)) / RAD - f.now.heading + 540) % 360) - 180; seen.push({ bearing: b, distance: d, marked: false }); if (Math.abs(b) < 60 && d < close) { close = d; best = o; } } if (best) seen[all.filter((o) => o !== this && !o.wrecked).indexOf(best)].marked = true;
    c.scope?.update(seen, dt, this.flicker.next, this.glowing, this.lift); const v = this.velocity, l = Math.max(1, v.length()), local = (q: Vector3) => { const p = a.copy(q).applyQuaternion(qa.copy(this.object.quaternion).invert()); return [Math.atan2(p.x, -p.z) / RAD, -Math.atan2(p.y, Math.hypot(p.x, p.z)) / RAD] as [number, number]; }, slip = l > 15 ? local(b.copy(v)) : ([0, 0] as [number, number]), t = best ? local(b.copy(best.position).sub(this.position)) : null;
    c.headUp?.update(r, slip, t ? { x: t[0], y: t[1], distance: close } : null, this.glowing > 0.3 ? 60 : 26000, dt);
  }
  private echoes: { bearing: number; distance: number; marked: boolean }[] = [];

  // ---------------------------------------------------------------------------------------------- light, glass, pilot
  private fit(): { landing: Lamp[]; nav: Lamp[]; panel: Lamp | null; windows: Lamp[] } {
    return unnumbered(this.g, () => this.lampsOn()); // they come with the aircraft: other copies of a shared world have them, too
  }
  private lampsOn(): { landing: Lamp[]; nav: Lamp[]; panel: Lamp | null; windows: Lamp[] } {
    const g = this.g, c = this.craft, hang = (l: Lamp, at: readonly number[], yaw = 0, pitch = 0) => { l.position.set(at[0], at[1], at[2]); l.rotation.order = 'YXZ'; l.rotation.set(pitch * RAD, -yaw * RAD, 0); this.object.add(l); return l; };
    const landing = c.lamps.landing.map((m) => hang(g.light.lamp({ kind: 'spot', lm: 5200, kelvin: 3100, angle: 15, soft: 0.7, radius: 0.07 }), [m[0], m[1], m[2]], m[3], m[4])), nav = [[c.lamps.left, '#ff2414', 60], [c.lamps.right, '#10d858', 60], [c.lamps.tail, '#fff0d8', 40]].map(([p, color, lm]) => hang((g.light as any).lamp({ kind: 'bulb', lm, color, radius: 0.02, bare: true }), p as number[]));
    const windows = c.windows.map((w) => { const l = hang(g.light.lamp({ kind: 'window', size: w.size }), w.at, w.yaw + 180, -w.pitch); l.level = DAYLIGHT; return l; });
    let panel: Lamp | null = null; if (c.panel) { panel = hang(g.light.lamp({ kind: 'spot', lm: 1.1, color: '#ff5a30', angle: 120, soft: 1, radius: 0.012 }), [-0.02, 0.7, -0.28], 0, -42); panel.on = false; }
    return { landing, nav, panel, windows };
  }
  private shine(): void {
    const l = this.lights_, k = this.lights, near = nearestEye(this.g, this.position).far ** 2, dark = clamp(1 - this.g.engine.sky.keyLux[1] / 1500, 0, 1) * (this.g.sky.night || this.g.engine.sky.keyDir.y < 0.12 ? 1 : 0);
    for (const x of l.landing) x.on = k === 'high'; for (const x of l.nav) x.on = k !== 'off' && near < 90000; this.glowing = k !== 'off' ? dark : 0; if (l.panel) { l.panel.on = this.glowing > 0.05 && near < 400; l.panel.level = this.glowing; } for (const w of l.windows) w.on = near < 100;
    const m = this.craft.mats as any; for (const [n, e] of [['navLeft', 2600], ['navRight', 2600], ['navTail', 2200]] as const) if (m[n]) m[n].emissiveIntensity = k !== 'off' ? e : 0;
  }
  /** On film nobody measures for you: the crew sets the iris for the view outside and lets the brightest of it burn. Video cameras decide themselves. Whoever films, a lamp under the roof and the paint of the dials follow the iris, so that pilot and dials keep their place in the picture from morning to night. */
  private iris(dt: number): void {
    // Of several pictures the one that is taken in here: each player flies his own.
    const all = looksOf(this.g), look = all.find((l) => { const on = (l.cam as any)?.holder?.on; return !!on && INSIDE.has(on.name) && on.parent === this.object; }); if (!all.length) return;
    const v = look?.view as any, e = v?.electronics, film = !!v?.model.film; this.metered(film ? e : null);
    if (!look) { this.lift = this.white = 0; if (this.crewLamp) this.crewLamp.on = false; return; } const h = (look.cam as any).holder;
    const m = v.recorder.meter as Float32Array | undefined, x = v.recorder.meterExposure as number; if (!m || !(x > 0)) return; let seen = x;
    if (film) {
      let n = 0; const L = this.grays; for (let i = 0; i < 768; i++) if (m[i * 8 + 5] < 0.12 && m[i * 8 + 4] < 0.12) L[n++] = 0.3 * m[i * 8] + 0.59 * m[i * 8 + 1] + 0.11 * m[i * 8 + 2];
      if (n < 40) return; let lo = -9, hi = 9; for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2, g = 2 ** mid; let s = 0; for (let i = 0; i < n; i++) { const l = Math.min(L[i] * g, 1.3); s += l < 0.018 ? 4.5 * l : 1.099 * l ** 0.45 - 0.099; } if (s / n > 0.56) hi = mid; else lo = mid; } // clouds and snow keep their shape; a print is brighter than this curve
      const { lens, sensor } = v.model, k0 = (Math.PI / (sensor.lux * 0.9)) * Math.max(1, sensor.shutter * 60), want = clamp(Math.log2((x * 2 ** lo) / k0) + (e.bias ?? 0), -2 * Math.log2(lens.fMin / lens.f) - 1.5, sensor.gain / 6.02);
      if (!this.exposes || h !== this.heldBy) { this.exposes = e; METERS.set(e, this.mark); this.heldBy = h; this.stops = want; this.sure = 8; } this.stops += (want - this.stops) * (this.sure-- > 0 ? 0.8 : 1 - Math.exp(-dt / 1.8)); e.manual.exposure = this.stops; seen = k0 * 2 ** this.stops;
    }
    // What comes out as full white now, cd/m2. The lamp gives a share of it, as far as a battery allows; from dusk on it is turned low, a small amber light.
    const white = 0.32 / seen; this.white = this.white > 0 && !film ? this.white * (white / this.white) ** (1 - Math.exp(-dt / 0.6)) : white; const u = clamp((6.8 - Math.log2(this.white)) / 4.4, 0, 1), late = u * u * (3 - 2 * u), l = (this.crewLamp ??= this.hangLamp());
    l.lm = Math.max(0.01, this.fill * (this.craft.airy ? 0.3 : 1) * (film ? 1 : 0.45) * (1 - NIGHTLY * late) * Math.min(18500, ((Math.PI * this.white) / 0.7) * 1.6)); l.on = this.fill > 0; l.tint.copy(DAYLAMP).lerp(NIGHTLAMP, late); this.lift = this.white * (film ? 0.27 : 0.4);
  }
  private white = 0;
  /** Strength of the film crew's lamp in the cabin: 0 none, 1.6 as usual, 3 for a face at the window. */
  fill: number = 1.6;
  private crewLamp: Lamp | null = null;
  /** Glow of the luminous paint on the dials that keeps them legible against a bright sky, cd/m2. */
  private lift = 0;
  /** It hangs a hand below the roof. Its doors keep it off roof and frames, which are too close: wherever a mount is moved, nothing there burns out. */
  private hangLamp(): Lamp { const l = unnumbered(this.g, () => (this.g.light as any).lamp({ kind: 'spot', lm: 100, kelvin: 5300, angle: 100, soft: 0.6, radius: 0.08, bare: true }) as Lamp); l.position.set(...this.craft.crew); l.rotation.order = 'YXZ'; l.rotation.set(-0.7, 0.35, 0); this.object.add(l); return l; }
  /** Lets go of the iris of a picture that no longer shows its cabin, unless another aircraft has it by now. */
  private metered(e: any): void { const was = this.exposes; if (!was || was === e) return; this.exposes = null; if (METERS.get(was) === this.mark) { METERS.delete(was); was.manual.exposure = undefined; } }
  /** Stands for it in a list that lives longer than its world. */
  private readonly mark = {}; private exposes: any = null; private heldBy: unknown = null; private stops = 0; private sure = 0; private grays = new Float32Array(768);
/** Rain and ice on the panes. */
  private freeze(dt: number): void {
    const f = this.flight, sky = this.g.sky, a = f.sample, rain = (sky as any).snowing ? 0 : Math.max(sky.falling, a.celsius > 1 ? a.cloud * 0.45 : 0); this.drops += ((a.cloud > 0.02 || sky.falling > 0 ? rain : 0) - this.drops) * Math.min(1, dt * 0.8);
    for (const p of this.craft.panes) p.update(this.glassIce, this.drops, f.now.tas, dt, this.g.engine.sky.keyDir); fitPass(this.g.engine.view); for (const x of [...this.g.engine.panes ?? [], ...this.g.engine.extra]) fitPass(x.view);
  }
  /** Without clouds one can see, the air itself has to turn white inside them. */
  private fog(): void { const g = this.g, e = g.engine; if ((g as any).clouds || !looksOf(g).some((l) => l.eye.position.distanceTo(this.position) < 30)) return; /* there is one air for all pictures of a page: a small one in a corner must not fog the others, nor one that somebody has elsewhere */ const k = this.flight.sample.cloud; if (k > 0.02) e.air.density = Math.max(e.air.density, 0.045 * k ** 1.5); }
  private drops = 0;

  /** Puts somebody in the left seat, if the people are there. */
  private seat(him: AircraftOptions['pilot']): void {
    if (him === false || !this.craft.eye) return; if (typeof (him as any)?.ride === 'function') { this.pilot = him; this.straps(); return; } /* he is in the world already: on another copy of it he was made before his aircraft */ const as = typeof him === 'object' ? options('vehicles.add pilot', him, { id: 'string?', name: 'string?', voice: 'string?' }) : { id: him, name: undefined, voice: undefined }, who = as.id as string | undefined, g = this.g as any, id = who ?? PILOTS[this.id]; if (!id) return;
    if (who === undefined && !g.assets?.has?.(id)) return; // not in this game: the seat stays empty rather than stopping it
    try { const p = this.position; this.pilot = g.people.add(id, { at: [p.x, p.y, p.z], name: as.name ?? 'pilot', ...(as.voice ? { voice: as.voice } : {}) }); } catch (e) { if (who) throw e; this.g.log(`no pilot: ${(e as Error).message.split('\n')[0]}`); return; }
    this.straps();
  }
  /** Sits him down at the controls. The other copies hear that he is in this aircraft, and where: the object he sits on has no number. */
  private straps(): void {
    const e = this.craft.eye!, p = this.pilot; if (this.craft.low) { const o = new Object3D(); o.position.set(e[0], e[1] + 0.03, e[2] + 0.12); o.rotation.x = 0.48; this.object.add(o); p.ride(this.object, o); if (p.body) p.body.lean = [0.25, 0, 0]; p.rides = { on: this, seat: [e[0], e[1] + 0.03, e[2] + 0.12] }; } else { p.ride(this.object, [e[0], e[1], e[2]]); p.rides = { on: this, seat: [e[0], e[1], e[2]] }; } this.strapped = p.seat; // feet forward, trunk not as far back as the legs
    // Men on chairs lean forward every quarter of a minute, a pilot into his dials: he keeps to the calm part, whose ends are alike.
    const sits = p.deed?.layer; if (sits && p.body?.proto?.sex !== 'f') { sits.from = sits.t = 4; sits.until = 13; }
    p.object.userData.solid = false;
    this.palms = new Hands(this.craft.bars, e, this.object); this.fitted = false; if (p.body) p.body.wheel = this.palms;
    if (!this.sights.size) for (const [n, x, h, z] of [['ahead', -1, -1.5, -40], ['panel', -0.32, 0.22, -0.8], ['left', -15, -3, -30], ['right', 14, -3, -30], ['engine', -0.14, 0.27, -0.85], ['up', -4, 6, -30]] as const) { const o = new Object3D(); o.position.set(x, h, z); this.object.add(o); this.sights.set(n, o); }
    if (this.craft.headset) { this.craft.headset.matrixAutoUpdate = false; this.object.add(this.craft.headset); }
    this.crew();
  }
  private strapped: unknown = null;
  /** On a copy that is told what happens somebody has got in as its pilot. */
  private boarded(): void {
    const e = this.craft.eye; if (!e) return; const p = ((this.g as any).made?.get?.('people')?.all as any[] | undefined)?.find((x) => { const s = x.riding === this.object && !x.driven && x.rides?.seat; return Array.isArray(s) && Math.hypot(s[0] - e[0], s[1] - e[1], s[2] - e[2]) < 0.2; }); if (p) { this.pilot = p; this.straps(); }
  }
  /** The headset goes where the head bone was put for this picture. */
  private wear(): void {
    const h = this.craft.headset, bones = this.pilot?.body?.bones as Object3D[] | undefined; if (!h || !bones) return; if (this.headBone < 0) this.headBone = bones.findIndex((x) => x.name === 'head'); const o = bones[this.headBone]; if (!o) { h.visible = false; return; }
    this.object.updateWorldMatrix(true, false); h.matrix.copy(this.object.matrixWorld).invert().multiply(o.matrixWorld); h.visible = !!this.pilot.alive;
  }
  private headBone = -1;
  private palms: Hands | null = null; private fitted = false;
  /** Once he sits: his own shoulders and arms decide how the hands lie. */
  private measure(): void {
    const bones = this.pilot?.body?.bones as Object3D[] | undefined; if (this.fitted || !bones || !this.palms) return; this.fitted = true; const back = new Matrix4().copy(this.object.matrixWorld).invert(), at = (n: string) => new Vector3().setFromMatrixPosition(bones.find((x) => x.name === n)!.matrixWorld).applyMatrix4(back);
    const arm = (side: 'left' | 'right'): Arm => { const shoulder = at(side + 'UpperArm'), elbow = at(side + 'LowerArm'); return { side, shoulder, upper: shoulder.distanceTo(elbow), lower: elbow.distanceTo(at(side + 'Hand')) }; }; this.palms.settle(arm('left'), arm('right'), this.object);
  }
  private sights = new Map<string, Object3D>();
  private glance = 0;
  /** Keeps the pilot in the seat and his hands on the controls; he looks where pilots look. */
  private crew(): void {
    const p = this.pilot; if (!p || !p.alive) return;
    if (p.riding !== undefined && p.riding !== this.object) { if (this.craft.low) p.object.visible = true; /* a lens where his head was may have hidden him */ this.pilot = this.palms = null; if (this.craft.headset) this.craft.headset.visible = false; return; } // he has got out, and is nobody's pilot any more
    if (p.seat !== this.strapped && follows(this.g)) { this.straps(); return; } /* put back into it from what he was told: his hands on the controls again */ this.palms?.step(this.craft.bars.lever ? this.onLever : 0); p.sitIn?.();
    if (this.guest?.there && p.lookAt) { p.lookAt(this.guest.who); this.glance = 0.5; return; }
    if ((this.glance -= 1 / 60) > 0 || !p.lookAt) return; const f = this.flight, low = f.now.height < 60, r = this.rng, turn = f.now.bank > 12 ? 'right' : f.now.bank < -12 ? 'left' : null, k = turn && r.chance(0.6) ? turn : low ? (r.chance(0.25) ? 'panel' : 'ahead') : r.pick(['ahead', 'ahead', 'ahead', 'panel', 'panel', 'left', 'left', 'right', 'engine', 'up']);
    p.lookAt(this.sights.get(k)!); this.glance = k === 'ahead' ? r.range(2, 6) : r.range(0.8, 2.2);
  }
  /** The right hand rests on the yoke, and goes to the throttle when there is something to do there. */
  private onLever = 0; private lastLever = 0; private leverFor = 0;
  private reach(dt: number): void {
    const s = this.flight.sticks; if (Math.abs(s.throttle - this.lastLever) > 0.004 || this.flight.onGround || (this.flight.now.height < 120 && s.flaps > 0)) this.leverFor = 1.6; this.lastLever = s.throttle; this.leverFor -= dt;
    this.onLever = Math.min(1, Math.max(0, this.onLever + (this.leverFor > 0 ? dt : -dt) * 1.6));
  }

  // ---------------------------------------------------------------------------------------------- being hit
  private shot(a0: Vector3, d0: Vector3, max: number, ignore: readonly unknown[] | undefined): Hit | null {
    if (ignore && (ignore.includes(this) || ignore.includes(this.object))) return null; const r = 11; const m = spot.copy(this.position).sub(a0), t = m.dot(d0); if (t < -r || t > max + r || m.lengthSq() - t * t > r * r) return null;
    const q = qa.copy(this.object.quaternion).invert(), o = a.copy(a0).sub(this.position).applyQuaternion(q), d = b.copy(d0).applyQuaternion(q); let best = max, axis = -1, sign = 1; const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
    for (const [lo, hi] of this.craft.boxes) { let t0 = 0, t1 = best, ax = 0; for (let i = 0; i < 3; i++) { const k = 1 / (D[i] || 1e-12), u = (lo[i] - O[i]) * k, v = (hi[i] - O[i]) * k, n = Math.min(u, v), f = Math.max(u, v); if (n > t0) { t0 = n; ax = i; } t1 = Math.min(t1, f); } if (t0 < t1 && t0 > 0) { best = t0; axis = ax; sign = -Math.sign(D[ax]); } }
    if (axis < 0) return null; const n = new Vector3(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0).applyQuaternion(this.object.quaternion); return { point: a0.clone().addScaledVector(d0, best), normal: n, distance: best, surface: 'metal' as Surface, object: this.object, person: null, vehicle: this };
  }
}
/** Aircraft made so far in this run: a second run with the same seed paints the same ones. */
const counts = new WeakMap<object, number>();
function counted(g: object): number { const n = counts.get(g) ?? 0; counts.set(g, n + 1); return n; }
const dir = new Vector3(), spot = new Vector3(), a = new Vector3(), b = new Vector3(), qa = new Quaternion();
/** The crew's lamp by day and at night, and how far they turn it down. */
const DAYLAMP = new Color().fromArray(kelvin(5300)), NIGHTLAMP = new Color().fromArray(kelvin(2700)), NIGHTLY = 0.7;
/** Metres per second downwards that the legs take without harm. */
const TOUGH = 3.3;
/** From here on a landing costs a little. */
const FIRM = 2;
/** Share of the sky that comes in at a window. More than one: what the ground, the wing and the walls throw back is in it. */
const DAYLIGHT = 4.5;
/** What `fail` can break, in the order in which other copies are told of it. */
const FAULTS: readonly Fault[] = ['engine', 'carburettor', 'electrics', 'leak'];
/** Which aircraft has set the iris of which picture. */
const METERS = new WeakMap<object, unknown>();
/** Mounts from which one films out of a dark cabin. */
const INSIDE = new Set(['shoulder', 'driver', 'eyes', 'passenger', 'cabin', 'rear', 'dash', 'face']);
const DUSTY = new Set<Surface>(['dirt', 'sand', 'gravel', 'snow', 'grass', 'mud', 'leaves']);
const VOICE: Record<string, string> = { bush_plane: 'bush_plane', trainer: 'propeller', crop_duster: 'transport_plane', twin_prop: 'transport_plane', jet_fighter: 'jet_fighter', helicopter: 'helicopter' };
const PILOTS: Record<string, string> = { bush_plane: 'man_checked_shirt', trainer: 'pilot_white_shirt', crop_duster: 'farmer', twin_prop: 'pilot_airline', helicopter: 'woman_leather_jacket', jet_fighter: 'racing_driver' };
/** Two or three paint schemes per type: ground colour, line, letters. */
const LIVERY: Record<string, [string, string, string][]> = {
  crop_duster: [['#d6b23c', '#2b2b28', '#1d1d1b'], ['#d9d6cb', '#b5472a', '#3a1a12']], twin_prop: [['#e2e0d8', '#7c2f24', '#3b1712'], ['#dfe0dc', '#2c4f78', '#182c44']],
  bush_plane: [['#d9d6cb', '#a83a22', '#5a1d14'], ['#d8d3c2', '#2f5a86', '#1b3350'], ['#cfae4a', '#33372f', '#1d201b'], ['#c9ccc6', '#3f6b46', '#22392a']], trainer: [['#dedcd2', '#b2462a', '#4a2318'], ['#dcdad0', '#3a6ea0', '#1f3c5c']],
};
/** The scheme whose ground colour comes nearest to this one. */
const nearest = (coat: readonly [string, string, string][], base: string): [string, string, string] => { const c = new Color(base), q = new Color(), off = (s: string): number => { q.set(s); return (q.r - c.r) ** 2 + (q.g - c.g) ** 2 + (q.b - c.b) ** 2; }; return coat.reduce((best, s) => (off(s[0]) < off(best[0]) ? s : best)); };
/** Letters of a made-up aircraft, in the manner of the country. */
function registration(where: [number, number], r: Random): string { const L = () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[r.int(0, 22)], [lat, lon] = where; if (lon > 128 && lon < 146 && lat > 24) return `JA${r.int(3000, 3999)}`; if (lon > -12 && lon < 3 && lat > 49) return `G-${L()}${L()}${L()}${L()}`; if (lon > 3 && lon < 20 && lat > 44) return `D-E${L()}${L()}${L()}`; if (lon < -50 && lat > 50 && lon > -135) return `C-F${L()}${L()}${L()}`; return `N${r.int(2, 9)}${r.int(100, 999)}${L()}`; }

/** Builds an aircraft for g.vehicles.add. */
export function makeAircraft(g: Game, id: string, o: AircraftOptions): Aircraft {
  const strip = landable(o?.at), v = options('vehicles.add', (strip ? { ...o, at: [0, 0] } : o) as object, { at: 'point', from: 'any?', facing: ['number|point', 0], base: 'color?', color: 'color?', plate: 'string?', tune: 'object?', driver: ['any', null], speed: ['number', 0], parked: ['boolean', false], dirt: 'number?', assist: ['gentle|expert', 'gentle'], levels: 'boolean?', lands: 'boolean?', units: 'mph|knots|kmh?', pilot: 'any?', load: 'number?', fuel: 'number?', gear: 'wheels|skis?', dials: 'positive?', thirst: 'number?', icing: 'number?', note: 'array?', extra: 'any?' }) as AircraftOptions;
  if (strip) { v.at = strip; v.facing = o.facing; if (v.speed) fail('vehicles.add', `it is to start on a strip with ${v.speed} m/s`, 'leave `speed` out, or give a height: at: [x, 300, z], speed: 50.'); } else if (v.from !== undefined) fail('vehicles.add', '`from` says at which end of a strip it starts, but `at` is a place', "pass the strip itself: at: strip, from: 'end'.");
  if (!AIRFRAMES[id] && !ROTORCRAFT[id]) fail('vehicles.add', `"${id}" cannot fly`, `aircraft: ${[...Object.keys(AIRFRAMES), ...Object.keys(ROTORCRAFT)].join(', ')}.`);
  if (v.gear === 'skis' && (!AIRFRAMES[id] || AIRFRAMES[id].folds)) fail('vehicles.add', `the ${id.replace(/_/g, ' ')} takes no skis`, 'skis fit bush_plane, trainer and crop_duster.');
  if (v.dials !== undefined && (id === 'jet_fighter' || v.dials < 1 || v.dials > 1.5)) fail('vehicles.add', id === 'jet_fighter' ? 'the dials of the jet come in one size' : `dials are ${v.dials} times the real size`, id === 'jet_fighter' ? 'leave `dials` out: speed and height stand in its head-up display.' : 'give 1 (as in a real cockpit) to 1.5; without it they are 1.4, which can be read on 16 mm film.');
  return new Aircraft(g, id, v);
}
export type { Group };
