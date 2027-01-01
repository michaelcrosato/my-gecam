import { Box3, type BufferAttribute, BufferGeometry, Euler, type Material, Matrix4, type Mesh, type MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Controls, Done, Driver, Facing, Game, Person, Place, Playing, Vehicle } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import { diceFor, follows, type Shape, SHAPES, unnumbered, within } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import { looksOf, playersOf, sightsOf } from '../core/seats.ts';
import { Lamp } from '../light/lamps.ts';
import { type Hull as SeaHull, seasOf } from '../place/nature/sea.ts';
import type { Motor } from '../sound/motors.ts';
import type { World } from '../world/index.ts';
import { type BoatData, type Bump, Hull, type Swell } from './boat-hull.ts';
import { LENS, lampOf } from './boat-load.ts';
import { empties } from './car.ts';
import { Bot } from '../core/autopilot.ts';
import { gangway } from '../people/aboard.ts';

export interface BoatOptions { /** Where it lies: [x, z] on the water. */ at: Place; facing?: Facing; /** m/s it goes at the start. */ speed?: number; /** Engine off, lamps out, until somebody takes the wheel. */ parked?: boolean; /** It lies at a rope there, see `boat.moored`. */ moored?: boolean; /** Kilograms of freight in the hold. */ load?: number; /** Factors on what it can do: { power: 1.3, mass: 0.8 }. */ tune?: { power?: number; mass?: number; rudder?: number }; /** Whoever steers it from the start: one of your people stands at the wheel, or a driver of your own. */ driver?: Driver | Person | null; /** What it is called when somebody speaks of it. */ name?: string }
declare module '../contract.ts' {
  /** A boat: what `add` gives for their ids. For a game's own state: `import { game, type Boat } from 'gecam'`. */
  export type Boat = Afloat;
  // One line per id: TypeScript then knows that these swim.
  interface VehiclesPart {
    /** A boat on the water of g.place.sea(), which must be there before it: one steers it, and walks about on it. `./gecam help boats`. */
    add(id: 'boat_fishing', o: BoatOptions): Afloat;
    add(id: 'boat_rescue', o: BoatOptions): Afloat;
    add(id: 'boat_skiff', o: BoatOptions): Afloat;
    add(id: 'boat_cruiser', o: BoatOptions): Afloat;
  }
}
type Afloat = Boat;
Bot.gangway = gangway; // the autopilot goes on board where people do
/** What `sails` gives back. It is done when she has come to the last place, or when she will never get there; `there` says which of the two. */
export interface Voyage extends Done { readonly there: boolean }
class Task implements Voyage { done = false; there = false; end(there = false): void { if (this.done) return; this.done = true; this.there = there; } }
/** A place on board. It is no child of the boat until something hangs on it, or an order that is repeated in every step would leave thousands there: where it is it works out itself, whenever somebody asks. */
class Spot extends Object3D { override add(...o: Object3D[]): this { const p = this.parent; if (p && !p.children.includes(this)) p.children.push(this); return super.add(...o); } }
/** So many decks at a time have a number of their own (`Boat.deck`): `LAYOUT` in hub/wire.ts has room for no more. */
const DECKS = 127;
type Water = ReturnType<typeof seasOf> extends ReadonlySet<infer S> ? S : never;
const RAD = Math.PI / 180, a = new Vector3(), b = new Vector3(), c = new Vector3(), qa = new Quaternion(), turned = new Quaternion(), lies = new Euler(), DOWN = new Vector3(0, -1, 0), clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x)), num = (p: unknown, i: number, or: number): number => { const v = (p as readonly number[] | undefined)?.[i]; return typeof v === 'number' ? v : or; };
/** Somebody stands at the wheel, and it goes as `controls` or `sails` say. */
const STEERS: Driver = { step() {} };
/** Still water where nobody has made any: a boat on land lies on it and complains. */
const STILL: Swell = { at: (_x, _z, up, goes) => { up?.set(0, 1, 0); goes?.set(0, 0, 0); return -1e4; } };

/**
 * A boat: one steers it like any vehicle and walks about on it like in a house. Its hull lies in the waves of g.place.sea() (boat-hull.ts), its deck takes along whoever stands on it (world/carry.ts), and no water shows inside.
 */
export class Boat implements Vehicle {
  readonly id: string; readonly object = new Object3D(); readonly hull: Hull; readonly data: BoatData;
  controls: Controls = { steer: 0, throttle: 0, brake: 0 }; indicator: 'off' | 'left' | 'right' | 'both' = 'off'; readonly gear = 0; name: string;
  gone = false; readonly dice: number;
  /** Told of every hard landing on a wave (`slam`), every blow against a quay or another boat (`hit`), and when it runs onto the ground (`ground`): `boat.onBump = ({ what, at, hard }) => { ... }`, `hard` in m/s. */
  onBump: ((b: Bump) => void) | null = null;
  /** Nobody steers it, and its engine is off. */ parked: boolean;
  /** It lies at a rope where it is now: goes up and down with the water, and nothing takes it away. False casts off, and so does whoever gives it throttle: a player, a driver, `sails`. */
  get moored(): boolean { return !!this.rope; }
  set moored(on: boolean) { this.rope = on ? new Vector3(this.hull.position.x, this.hull.heading, this.hull.position.z) : null; this.slack = false; if (on && this.way) this.sails(null); }
  private rope: Vector3 | null = null; /** Since it was tied up the lever has stood in the middle once: a boat that is tied up while it still has throttle stays there. */ private slack = false;
  /** With a full throttle at a rope it would lie there roaring, and nobody would know why. The copy with the rules decides it. */
  private castsOff(): void { if (!this.rope || follows(this.g)) return; const k = this.controls; if (Math.abs((k.throttle || 0) - (k.brake || 0)) < 0.1 || !this.running) this.slack = true; else if (this.slack) { this.rope = null; this.g.log(`${this.name} casts off`); } }
  private readonly g: Game; private readonly rng: Random; private driving: Driver | null = null; private hurt = 0; private mounts = new Map<string, Object3D>(); private motor: Motor | null = null; private water: Water | null = null; private parts: { wheel?: Object3D; outboard?: Object3D; turned?: Quaternion } = {};
  private lamps: { lamp: Lamp; work: boolean; glass: MeshStandardMaterial | null; color: string }[] = []; private dark = ''; private spun = 0; private way: { points: Vector3[]; n: number; knots: number; near: number; loop: boolean; done: Task; /** How wide a circle it turns in, metres: wider each time it has missed the place. */ round: number; /** It makes room before it turns: 1 ahead, -1 astern. */ opens: -1 | 0 | 1; looks: number; /** Where it was when it last got on, and the seconds since; the nearest it has come to where it is bound for, and the seconds since then. */ mark: Vector3; held: number; least: number; late: number } | null = null; private touched = -9; private readonly outline: Float32Array; private slapped = 0; private scraped = 0; private solid = false; private rim: readonly (readonly [number, number])[];

  constructor(g: Game, id: string, data: BoatData, model: Object3D, opts: BoatOptions) {
    const o = options('vehicles.add', opts, { at: 'point', facing: ['number|point', 0], speed: ['number', 0], parked: ['boolean', false], moored: ['boolean', false], load: ['number', 0], tune: 'object?', driver: ['any', null], name: 'string?' }), t = options('vehicles.add tune', (o.tune ?? {}) as object, { power: ['positive', 1], mass: ['positive', 1], rudder: ['positive', 1] });
    if (o.load < 0) fail('vehicles.add', `its load is ${o.load} kg`, 'load is freight on board, kilograms from 0 on. A lighter boat is tune: { mass: 0.8 }.');
    this.g = g; this.id = id; const run = ((g as unknown as { root?: object }).root ?? g) as { decks?: number }, others = ((g as unknown as { made?: Map<string, { boats?: readonly Boat[] }> }).made?.get('vehicles')?.boats ?? []); for (let i = 0; i < DECKS && !this.deck; i++) { const n = (((run.decks ?? 0) + i) % DECKS) + 1; if (!others.some((q) => !q.gone && q.deck === n)) this.deck = run.decks = n; } /* the one that has been free the longest: word of the boat that had it before may still be on its way */ this.rng = diceFor(g, `${id}|${(g as any).engine.tick}|boat`); this.dice = this.rng.dice; this.data = { ...data, kw: data.kw * t.power, rudder: (data.rudder ?? 1) * t.rudder, hull: { ...data.hull, mass: data.hull.mass * t.mass } }; this.hull = new Hull(this.data); this.hull.load = o.load; this.name = o.name ?? id.replace(/^boat_/, '').replace(/_/g, ' ') + ' boat'; this.parked = o.parked;
    this.object.name = id; this.object.add(model); model.traverse((n) => { if (n.name === 'wheel') this.parts.wheel = n; if (n.name === 'outboard') this.parts.outboard = n; }); if (this.parts.wheel) this.parts.turned = this.parts.wheel.quaternion.clone(); if (data.door) this.leaf = this.hangs(model, data.door);
    const L = data.hull.outline, from = L[0]![0], to = L.at(-1)![0]; this.outline = Float32Array.from({ length: 32 }, (_, i) => { const z = from + ((to - from) * i) / 31; let k = 1; while (k < L.length - 1 && L[k]![0] < z) k++; const [p, q] = [L[k - 1]!, L[k]!]; return p[1] + (q[1] - p[1]) * clamp((z - p[0]) / (q[0] - p[0] || 1), 0, 1); });
    // Where one leans over the side it is wider than at the water line, and longer: as wide as its model is there.
    const at = new Vector3(), wide = new Float32Array(48), tall = new Float32Array(48).fill(data.hull.freeboard), ends: [number, number] = [Infinity, -Infinity], sides: Mesh[] = []; model.updateMatrixWorld(true); const home = new Matrix4().copy(model.matrixWorld).invert(), to0 = new Matrix4(); model.traverse((n) => { const m = n as Mesh; if (!m.isMesh) return; for (let p: Object3D | null = m; p; p = p.parent) if (p.name === 'hull' || p.name === 'deck') { sides.push(m); break; } });
    const each = (fn: () => void): void => { const q = [new Vector3(), new Vector3(), new Vector3()] as const, piece = data.hull.length / 60; for (const m of sides) { const P = m.geometry.attributes.position! as BufferAttribute, I = m.geometry.index, n = I ? I.count : P.count; to0.multiplyMatrices(home, m.matrixWorld); for (let i = 0; i + 2 < n; i += 3) { for (let k = 0; k < 3; k++) q[k]!.fromBufferAttribute(P, I ? I.getX(i + k) : i + k).applyMatrix4(to0); for (let k = 0; k < 3; k++) { const c0 = q[k]!, c1 = q[(k + 1) % 3]!, parts = Math.max(1, Math.ceil(Math.abs(c1.z - c0.z) / piece)); for (let j = 0; j < parts; j++) { at.lerpVectors(c0, c1, j / parts); if (at.y > 0.25) fn(); } } } } }; /* along the edges of its plates, not only at their corners: on a long straight bulwark those lie metres apart */ each(() => { ends[0] = Math.min(ends[0], at.z); ends[1] = Math.max(ends[1], at.z); }); if (!(ends[1] > ends[0])) { ends[0] = from; ends[1] = to; }
    each(() => { const i = Math.min(47, Math.floor(((at.z - ends[0]) / (ends[1] - ends[0])) * 48)); wide[i] = Math.max(wide[i]!, Math.abs(at.x)); }); for (let i = 0, l = 0, right = new Float32Array(49); i < 48; i++) { if (!i) for (let k = 47; k >= 0; k--) right[k] = Math.max(right[k + 1]!, wide[k]!); l = Math.max(l, wide[i]!); wide[i] = Math.max(wide[i]!, Math.min(l, right[i]!)); } /* where no corner of it happens to lie, and no boat has a waist */ each(() => { const i = Math.min(47, Math.floor(((at.z - ends[0]) / (ends[1] - ends[0])) * 48)); if (Math.abs(at.x) > wide[i]! - 0.3 && at.y < data.hull.freeboard + 2.4) tall[i] = Math.max(tall[i]!, at.y); }); this.side = { from: ends[0], to: ends[1], wide, tall };
    this.rim = Array.from({ length: 9 }, (_, i) => { const z = ends[0] + ((ends[1] - ends[0]) * (i + 0.05)) / 8.1; return [z, this.half(z)] as const; }); this.place(o.at, o.facing, o.speed); this.moored = o.moored; if (o.driver) this.driver = o.driver;
  }
  /** Its side as one leans over it: from bow to stern, half its width there, and how high the rail lies. */
  private side: { from: number; to: number; wide: Float32Array; tall: Float32Array };
  private half(z: number, of: 'wide' | 'tall' = 'wide'): number { const { from, to } = this.side; return this.side[of][Math.floor(clamp((z - from) / (to - from), 0, 0.999) * 48)]!; }

  // ---- what games read
  get position(): Vector3 { return this.hull.position; }
  get velocity(): Vector3 { return this.hull.velocity; }
  get heading(): number { return this.hull.heading; }
  set heading(h: number) { if (!Number.isFinite(h)) fail('boat.heading', `the heading is ${h}`, 'give degrees clockwise from north.'); this.place(this.position.clone(), h, this.speed); }
  get speed(): number { return this.hull.speed; }
  get kmh(): number { return this.speed * 3.6; }
  /** As sailors say it. */ get knots(): number { return this.speed / 0.5144; }
  get rpm(): number { return this.spun; }
  get damage(): number { return this.hurt; }
  get wrecked(): boolean { return this.hurt >= 1; }
  /** 0 dry, 1 full: it lies deeper and deeper, and at 1 it is gone. Set it for a leak; pumps are the game's. */
  get flooded(): number { return Math.min(1, this.hull.bilge / this.hull.holds); }
  set flooded(x: number) { if (!Number.isFinite(x)) fail('boat.flooded', `it is ${x}`, 'use 0 (dry) to 1 (full).'); this.hull.bilge = clamp(x, 0, 1) * this.hull.holds; }
  /** Does its engine run? Not in a wreck, and not under water. */ private get running(): boolean { return !this.parked && !this.wrecked && !this.sunk && this.flooded < 0.8; }
  /** Lies it in the water, and not under it? */ get afloat(): boolean { return !!this.water && this.hull.wetted > 0.02 && !this.sunk; }
  /** Its rail is under water, or it lies on its side: then it is no longer dry inside, and whoever was on board swims. */
  private sunk = false; private low = 0.5; /** How deep it lies and how upright it stands, over a second or so: a wave that goes over it in passing sinks no boat. */ private under = 0; private stands = 1;
  private sinks(dt: number): void {
    const h = this.hull, p = h.position; if (this.wrecked && !(this.told && follows(this.g))) h.bilge = Math.min(h.holds, h.bilge + (h.holds * dt) / 80); const full = h.bilge > h.holds * 0.975; h.lost = clamp(h.lost + (full ? dt / 6 : -dt), 0, 0.8); const deep = this.water!.water.height(p.x, p.z, this.g.time) - p.y, k = 1 - Math.exp(-dt / 1.2); this.under += (deep - this.under) * k; this.stands += (a.set(0, 1, 0).applyQuaternion(h.turn).y - this.stands) * k;
    this.sunk = (h.lost > 0.2 && deep > this.low + 0.3) /* full, and on its way down */ || this.under > this.low + (this.sunk ? 0.3 : 0.7) || this.stands < 0.25; if (this.lies_) this.lies_.full = this.sunk; if (!this.sunk) return; if (this.way && !this.way.done.done) this.givesUp('it has gone down'); this.way = null; this.frees();
  }
  /** It has gone down, and nobody stays bound to it: whoever plays and stands at the wheel lets go of it, and whoever a game has seated on it gets up, as soon as the water has reached him: nobody lets go of a wheel while it washes round his feet. */
  private frees(): void {
    if (follows(this.g)) return; const wet = (p: Vector3): boolean => this.stands < 0.25 || this.water!.water.height(p.x, p.z, this.g.time) - p.y > 0.9;
    for (const q of playersOf(this.g) as unknown as readonly { vehicle: unknown; leaves(): boolean; stepOut(b: { v: Boat }, at: Vector3, facing: number): void }[]) if (q.vehicle === this && wet(this.helm) && !q.leaves() && (this.g.input as unknown as { actionNames(): string[] }).actionNames().includes('move')) q.stepOut({ v: this }, this.helm, this.heading); /* a game that has put him at the wheel itself and never said how one gets off it (`boards`) */
    for (const q of ((this.g as unknown as { made?: Map<string, { all?: readonly Person[] }> }).made?.get('people')?.all ?? []) as readonly (Person & { riding: Object3D | null })[]) if (q.riding === this.object && wet(q.position)) void q.ride(null);
  }
  /** Metres of water below its keel. */ get below(): number { const p = this.position; return p.y - this.data.hull.draft - this.bottom(p.x, p.z); }
  set wound(x: number) { this.hurt = clamp(x, 0, 1); }

  /** Named places on it: 'driver' (the eyes of whoever steers), 'deck', 'mast', 'dash', 'bow', 'stern', 'shoulder'. */
  mount(name: string): Object3D {
    let o = this.mounts.get(name); if (o) return o; const p = this.data.points, { length: L, freeboard: F } = this.data.hull, eye = p['helm_eye'] as readonly number[] | undefined, at = (q: unknown, x: number, y: number, z: number, yaw = 0, pitch = 0): readonly number[] => [num(q, 0, x), num(q, 1, y), num(q, 2, z), yaw, pitch];
    const table: Record<string, readonly number[]> = { driver: at(eye, 0, F + 1.6, L * 0.1), eyes: at(eye, 0, F + 1.6, L * 0.1), dash: at(p['cam_dash'], 0, F + 1.5, L * 0.02), deck: at(p['cam_deck'], 0, F + 1.7, L * 0.2), mast: at(p['cam_mast'], 0, F + 4, 0, 0, -14), bow: at(p['bow'], 0, F + 0.6, -L * 0.45), stern: at(p['stern'], 0, F + 1.3, L * 0.45, 180, -6), shoulder: [num(eye, 0, 0) + 0.5, num(eye, 1, F + 1.6) + 0.15, num(eye, 2, L * 0.1) + 1.1, -6, -6], rear: at(p['cam_deck'], 0, F + 1.9, L * 0.35) };
    const q = table[name] ?? fail('boat.mount', `a boat has no place "${name}"`, `there are: ${Object.keys(table).join(', ')}. Or put an Object3D of your own on it: boat.object.add(it).`); o = new Object3D(); o.name = name; o.position.set(q[0]!, q[1]!, q[2]!); o.rotation.set((q[4] ?? 0) * RAD, -(q[3] ?? 0) * RAD, 0, 'YXZ'); this.object.add(o); this.mounts.set(name, o); return o;
  }
  /** One of those, if somebody has asked for it: other copies of the run call it by its name (hub/world.ts). @internal */
  placed(name: string): Object3D | undefined { return this.mounts.get(name); }
  /** A place on board that goes along with it, for people and things: `mate.goTo(boat.spot([1, 3]))`. Metres to starboard and aft of the middle; without a height it is on the deck. */
  spot(at: readonly [number, number] | readonly [number, number, number], facing = 0): Object3D {
    const o = new Spot(); o.name = 'spot'; if (at.length === 2) this.standing(at[0], at[1], o.position); else o.position.set(at[0], at[1], at[2]); o.rotation.y = Math.PI - facing * RAD; o.parent = this.object; return o;
  }
  /** Where one stands at that place of the deck: as it is said, if one can stand there; from a tube, a hatch or the bracket of the motor a step or two to where there is room on the deck itself, and never through a wall. In the boat's space. False: there is no room near it, and what comes out is only as high as what lies there. */
  private standing(x: number, z: number, out: Vector3): boolean {
    this.object.updateMatrixWorld(true); const W = this.g.world as any, floor = num(this.data.points['helm_stand'], 1, this.data.hull.freeboard * 0.4), high = Math.max(floor + 1.55, this.data.hull.freeboard + 1) /* below the roof of a wheelhouse */, down = b.copy(DOWN).transformDirection(this.object.matrixWorld).clone(), first = new Vector3(), found: { x: number; y: number; z: number; far: number }[] = []; let least = Infinity, sure = false;
    /** Is there room for his body, and not only for his soles? Asked in the directions of the boat: a deck that heels leans its chests and rails at whoever stands beside them, and he has room all the same. In a slot between a hatch and the bulwark he would be squeezed out over the side. */
    const fits = (q: { x: number; y: number; z: number }): boolean => [0.5, 1.1, 1.5].every((up) => [0, 1, 2, 3].every((k) => !W.solidRay(this.object.localToWorld(new Vector3(q.x, q.y + up, q.z)), new Vector3(Math.sin(k * 1.5708), 0, Math.cos(k * 1.5708)).transformDirection(this.object.matrixWorld), 0.22)));
    for (const [r, n] of [[0, 1], [0.3, 6], [0.6, 8], [0.9, 10]] as const) for (let i = 0; i < n; i++) {
      const X = x + Math.sin((i / n) * Math.PI * 2) * r, Z = z + Math.cos((i / n) * Math.PI * 2) * r; if (r && (Z < this.side.from + 0.3 || Z > this.side.to - 0.25 || Math.abs(X) > this.half(Z) - 0.2)) continue; const h = W.solidRay?.(this.object.localToWorld(a.set(X, high, Z)).clone(), down, high + this.data.hull.draft, []) as { point: Vector3; normal: Vector3; object: Object3D } | null; if (!r) first.copy(h?.point ?? this.object.localToWorld(a.set(x, this.data.hull.freeboard * 0.4, z)));
      const q = h && this.object.worldToLocal(h.point.clone()); let away = false; if (!h || !q || h.normal.y < 0.8 || !this.aboard(h.object) || !((away = W.roomy(h.point) as boolean) || fits(q)) || (r && !W.sees(first.clone().setY(Math.max(first.y, h.point.y) + 1), h.point.clone().setY(Math.max(first.y, h.point.y) + 1)))) continue; if (!r && away && q.y < floor + 0.25 && fits(q)) { found.push({ x, y: q.y, z, far: 0 }); sure = true; break; } found.push({ x: X, y: q.y, z: Z, far: away ? r : r + 2 /* in a slot between two posts one can stand, and never get out of it */ }); least = Math.min(least, q.y);
    }
    if (!sure) found.sort((p, q) => p.far + (p.y - least) * 2.5 - q.far - (q.y - least) * 2.5); const best = sure ? found[0] : found.find(fits) ?? found[0]; if (best) out.set(best.x, best.y, best.z); else out.set(x, this.object.worldToLocal(first.clone()).y, z); return !!best;
  }
  /** Where somebody stands who lets go of the wheel. @internal */
  get helm(): Vector3 { const p = this.data.points['helm_stand']; return this.object.localToWorld(new Vector3(num(p, 0, 0), num(p, 1, 0.3), num(p, 2, this.data.hull.length * 0.1))); }

  /**
   * The way over its rail from where somebody stands or swims: onto the deck, or from there onto something firm beside it. Null: there is none within reach. @internal
   */
  over(p: Vector3): { to: Vector3; rail: Vector3; aboard: boolean } | null {
    const { from: z0, to: z1 } = this.side, top = this.data.hull.freeboard, W = this.g.world as any, l = this.object.worldToLocal(a.copy(p)); if (l.y > top + 5 || l.y < -3 || l.z < z0 - 0.5 || l.z > z1 + 1.4 || Math.abs(l.x) > this.data.hull.beam) return null;
    const { x, y, z } = l, half = (at: number): number => this.half(at), side = x < 0 ? -1 : 1, inside = z > z0 && z < z1 && Math.abs(x) < half(z) && y > -this.data.hull.draft - 0.3, stern = z > z1 - 0.9 && z1 - z < half(z) - Math.abs(x) && Math.abs(x) < half(z1) + 0.2, gap = stern ? Math.abs(z1 - z) : Math.abs(half(z) - Math.abs(x)); if (gap > (inside ? 0.95 : 1.25)) return null;
    for (const by of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) for (const deep of [0.55, 0.85, 0.35]) {
      const at = stern ? clamp(x + by, -half(z1) + 0.4, half(z1) - 0.4) : clamp(z + by, z0 + 0.8, z1 - 0.45), off = inside ? -deep : deep, q = stern ? c.set(at, 0, z1 - off) : c.set(side * (half(at) - off), 0, at), high = this.half(stern ? z1 : at, 'tall'), rail = this.object.localToWorld(new Vector3(stern ? at : side * half(at), Math.max(high, y + 0.4), stern ? z1 : at)); this.object.localToWorld(q); if (high - y > 3.3) continue; // that high nobody gets up
      if (!inside) { const h = W.solidRay?.(this.object.localToWorld(b.set(stern ? at : side * (half(at) - off), high + 1.7, stern ? z1 - off : at)).clone(), DOWN, high + 1.7 + this.data.hull.draft) as { point: Vector3; normal: Vector3; object: Object3D } | null; if (h && h.normal.y > 0.7 && h.point.y - p.y > -1.7 && this.aboard(h.object)) { const to = new Vector3(), l = this.object.worldToLocal(h.point.clone()); if (this.standing(l.x, l.z, to)) return { to: this.object.localToWorld(to), rail, aboard: true }; } continue; } /* not onto the bracket of the motor, from which he slips back in */
      const h = W.solidRay?.(b.set(q.x, p.y + 1.35, q.z).clone(), DOWN, 2.7) as { point: Vector3; normal: Vector3; object: Object3D } | null; if (!h || h.normal.y < 0.7 || this.aboard(h.object) /* its own side, a fender */ || this.water?.wet(b.copy(h.point).setY(h.point.y + 0.35))) continue; const to = h.point.clone(); if (W.roomy(to)) return { to, rail, aboard: false };
    }
    return null;
  }

  place(at: Place, facing: Facing, speed = 0): void {
    const p = this.g.world.point(at), to = this.basin(p.x, p.z); if (!to) fail('vehicles.add', 'there is no water where the boat is to lie', "make some before it: g.place.sea({ waves: 0.8 }), or a basin with { area: { from: [-10, -20], to: [10, 20] } }; or lay it down on land as a thing: g.props.add('boat_skiff', ...).");
    this.into(to); this.hull.place(p.x, to.water.height(p.x, p.z, this.g.time), p.z, this.g.world.heading(facing, p), speed); this.hull.lost = this.under = 0; this.stands = 1; this.sunk = false; if (this.lies_) this.lies_.full = false; this.moved++; this.shows(); if (this.rope) this.moored = true; /* at a rope where it is now */
  }
  /** The water at this place: a pool within sight of the sea is a pool. */
  private basin(x: number, z: number): Water | null { let open: Water | null = null; for (const s of seasOf(this.g)) if (s.covers(x, z)) { if (s.basin) return s; open ??= s; } return open; }
  /** The same on its way: out of a dock into the next one or out to sea. Not into one that lies metres higher or lower behind a wall. */
  private next(x: number, z: number): Water | null { const w = this.basin(x, z); return w && Math.abs(w.water.level - this.water!.water.level) < 1 ? w : null; }
  /** From now on it lies in that one. */
  private into(w: Water): void { const was = this.water; this.water = w; if (!this.lies_ || was === w) return; const i = was?.hulls.indexOf(this.lies_) ?? -1; if (i >= 0) was!.hulls.splice(i, 1); w.hulls.push(this.lies_); }
  /** As the water knows it. */
  private lies_: SeaHull | null = null;
  /** It comes into the world: solid, and a floor for whoever is on it. @internal */
  enters(): void { this.object.userData['boat'] = this; /* for rays */ unnumbered(this.g, () => { this.g.scene.add(this.object); this.g.world.add(this.object, { moves: true, surface: this.data.deck ?? 'wood' }); }); /* other copies know it as a vehicle, not as a mesh that moves as well */ this.solid = true; const leaf = this.leaf; if (leaf) for (const [label, shut] of [['Open the door', true], ['Close the door', false]] as const) { const u = this.g.player.usable(leaf.way, { label, weak: true, reach: 1.7, when: () => (leaf.to < 0.5) === shut, use: () => { this.open = shut; } }), known = (this.g as unknown as { things?: { of(x: object): number } | null }).things, last = (this.g.player as unknown as { uses?: { list: readonly object[] } }).uses?.list.at(-1); if (known && last && known.of(last) < 0) u.remove(); /* a boat that comes while they play: the copy with the rules says what one can do at its door */ else leaf.uses.push(u); } const { from, to, wide, tall } = this.side, L = this.data.hull.outline, z0 = L[0]![0], z1 = L.at(-1)![0], skin = new Float32Array(48 * 3); for (let i = 0; i < 48; i++) { const z = from + ((to - from) * (i + 0.5)) / 48, u = (z - z0) / (z1 - z0); skin.set([u < 0 || u > 1 ? 0 : this.outline[Math.min(31, Math.round(u * 31))]!, wide[i]!, tall[i]!], i * 3); } this.low = Math.min(...tall.subarray(8, 42)); this.water!.hulls.push(this.lies_ = { object: this.object, skin, outline: Float32Array.from({ length: 48 }, (_, i) => skin[i * 3]!), top: this.data.hull.freeboard, from, to, draft: this.data.hull.draft }); this.lit(); }
  remove(): void { if (this.gone) return; empties(this.g, this); this.leave(); this.lets(); this.way?.done.end(); this.way = null; this.gone = true; for (const u of this.leaf?.uses ?? []) u.remove(); { const at = (this.g.player as unknown as { uses?: { boarding?: Map<unknown, { door: { remove(): void } }> } }).uses?.boarding; at?.get(this)?.door.remove(); at?.delete(this); for (const q of playersOf(this.g) as unknown as readonly { before?: Map<unknown, unknown> }[]) q.before?.delete(this); } /* nobody takes the wheel of it any more, and no list keeps it */ this.hears(0); this.alarms(); this.motor?.stop(); const l = this.water?.hulls; if (l) { const i = l.findIndex((q) => q.object === this.object); if (i >= 0) l.splice(i, 1); } if (this.solid) this.g.world.remove(this.object); else this.object.removeFromParent(); }

  /** One of our people at the wheel counts as well, as in a car; who it is says `skipper`. */
  get driver(): Driver | null { const m = this.mate as (Person & { gone?: boolean }) | null; return this.driving ?? (m?.alive && !m.gone ? STEERS : null); }
  set driver(d: Driver | Person | null) {
    if (d && typeof (d as Person).act === 'function' && typeof (d as Person).goTo === 'function') { const p = d as Person; this.skipper = p; const at = this.data.points['helm_stand'], st = this.data.steering, z = num(at, 2, this.data.hull.length * 0.1); p.position.copy(this.object.localToWorld(new Vector3(num(st?.at, 0, num(at, 0, 0)), num(at, 1, 0.3), st ? clamp(z, st.at[2]! - 0.47, st.at[2]! + 0.47) : z))); /* an arm's length from it: the player's eyes may be further back */ p.heading = this.heading; return; } // one of our people: he stands at the wheel, and it goes where `sails` says
    if (d && typeof (d as Driver).step !== 'function') fail('boat.driver', 'that is not a driver', 'use one of your people, your own { step(boat, dt) {} }, or null; where it goes says boat.sails([[0, -80], [60, -120]]).');
    this.driving = d as Driver | null; if (d) { this.parked = false; this.slack = true; this.way?.done.end(); this.way = null; } else { this.controls = { steer: 0, throttle: 0, brake: 0 }; this.lets(); }
  }
  /** Who of our people stands at the wheel, both hands on it. */
  get skipper(): Person | null { return this.mate; }
  set skipper(p: Person | null) { this.lets(); this.mate = p; }
  private mate: Person | null = null; private holder: object | null = null; private readonly grips = [new Vector3(), new Vector3()] as const;
  private lets(): void { const m = this.mate; this.mate = null; this.grasps(m, false); }
  private steersByHand(): void {
    const m = this.mate as (Person & { gone?: boolean; able?: boolean }) | null, st = this.data.steering; if (!m) return; if (!m.alive || m.gone || (m as unknown as { afloat?: { on: boolean } | null }).afloat?.on /* it has gone down, and he swims beside it */ || m.position.distanceTo(this.helm) > 1.1) { this.lets(); return; } this.grasps(m, true);
  }
  /** Both hands of somebody on the rim of the wheel, going round with it a little; or off it again. Whoever plays is seen like that as well. @internal */
  grasps(who: Person | null, on: boolean): void {
    const st = this.data.steering, m = who as unknown as { alive: boolean; body: { out: Record<'left' | 'right', Vector3 | null> } } | null; if (!m?.alive || !st || !m.body?.out) return; this.holder = on ? m : null; if (!on) { m.body.out.left = m.body.out.right = null; return; } const [x, y, z] = st.at as readonly number[], turn = -this.hull.rudder * 0.9;
    for (const [i, h] of (['left', 'right'] as const).entries()) { const at = turn + (i ? 0.95 : -0.95); (m.body.out[h] ??= new Vector3()).copy(this.object.localToWorld(this.grips[i]!.set(x! + Math.sin(at) * st.radius * 0.96, y! + Math.cos(at) * st.radius * 0.96, z! + 0.03))); }
  }
  /**
   * By itself from place to place: `const way = boat.sails([[0, -80], [60, -120]], { knots: 6 }); yield way; if (!way.there) ...`. It casts off, goes there and stops at the last one. `loop`: round and round. Null: it stops now.
   * What it gives back is done in any case: when it is there, when somebody takes the wheel or sends it elsewhere, when it goes down, and when it gets no further, aground or held by something; then the report says why.
   */
  sails(to: readonly Place[] | null, o: { knots?: number; near?: number; loop?: boolean } = {}): Voyage {
    this.way?.done.end(); this.way = null; const done = new Task(); if (!to || this.gone) { done.end(); this.controls = { steer: 0, throttle: 0, brake: 0 }; return done; } const v = options('boat.sails', o, { knots: ['positive', Math.min(this.data.knots * 0.7, 14)], near: ['positive', Math.max(5, this.data.hull.length)], loop: ['boolean', false] });
    if (!Array.isArray(to) || !to.length) fail('boat.sails', 'it does not say where to', 'give a list of places: boat.sails([[0, -80], [60, -120]]).'); this.way = { points: to.map((q) => this.g.world.point(q).clone()), n: 0, knots: v.knots, near: v.near, loop: v.loop, done, round: this.circle(v.knots), opens: 0, looks: 0, mark: this.position.clone(), held: 0, least: Infinity, late: 0 }; this.driving = null; /* a driver of the game's own has steered until now: two at one wheel, and nobody would bring it there */ this.parked = false; this.rope = null; return done;
  }
  /** Half the width of the circle it turns in at that speed, metres: a fast hull in three of its lengths, a light one in less, and a heavy one the wider the slower it goes, for its rudder lives on the water that runs past it. */
  private circle(knots: number): number { const { length: L } = this.data.hull, part = Math.min(1, knots / this.data.knots); return (L * (this.hull.planes ? (L > 5 ? 3 : 1.7) : 1.7 + 3.2 * (1 - part) ** 1.3)) / Math.min(2, this.data.rudder ?? 1) ** 0.8; }
  /** It gets no further: whoever waits for it goes on, and the report says so. */
  private givesUp(why: string): void { const w = this.way!, p = this.position, to = w.points[w.n]!, at = (q: Vector3): string => `[${q.x.toFixed(0)}, ${q.z.toFixed(0)}]`; this.g.log(`${this.name} does not get to ${at(to)}: ${why}, ${Math.hypot(to.x - p.x, to.z - p.z).toFixed(0)} m away from it, at ${at(p)}`); w.done.end(); this.controls = { steer: 0, throttle: 0, brake: 0 }; }
  /** One blast. The horn of a ship on a large one, a compressed-air horn on a small one. */
  horn(_seconds = 1.5): void { const large = this.data.hull.length > 9; (this.g.fx as any).sound?.(large ? 'ship_horn' : 'truck_horn', this.mount('mast'), { gain: large ? 0.8 : 0.6 }); }
  /** Water along its sides, louder the faster it goes; at rest it laps against them; wood that works. Only near somebody who could hear it. */
  private noises: { rush: Playing | null; laps: Playing | null; creaks: Playing | null } | null = null;
  private hears(dt: number): void {
    const p = this.position, near = !this.gone && this.afloat && sightsOf(this.g).some(({ eye }) => eye.position.distanceToSquared(p) < 90 * 90); if (!near) { if (this.noises) { for (const q of Object.values(this.noises)) q?.stop(0.4); this.noises = null; } return; }
    const play = (id: string, at: Object3D): Playing | null => (this.g.fx as any).sound?.(id, at, { loop: true, gain: 0.001 }) ?? null, n = (this.noises ??= { rush: play('hull_rush', this.mount('bow')), laps: play('water_lap', this.object), creaks: (this.data.deck ?? 'wood') === 'wood' && this.data.hull.length > 6 ? play('boat_creak', this.mount('driver')) : null }), v = Math.min(1.4, Math.abs(this.speed) / 7), sway = Math.min(1, this.hull.spin.length() * 3), k = 1 - Math.exp(-dt * 3);
    if (n.rush) { n.rush.gain += (Math.max(0.001, v ** 1.5 * 0.9) - n.rush.gain) * k; n.rush.rate = 0.8 + 0.3 * v; } if (n.laps) n.laps.gain += (Math.max(0.001, 0.7 * (1 - Math.min(1, v * 1.5)) + 0.12) - n.laps.gain) * k; if (n.creaks) n.creaks.gain += (0.25 + 0.75 * sway - n.creaks.gain) * k;
  }

  // ---- a step
  /** At its rope, nobody on board or near: then it only goes up and down with the water, which costs next to nothing. Looked at twice a second. */
  private idle = false; private asks = 0;
  private alone(dt: number): boolean {
    if ((this.asks -= dt) > 0 && !(this.idle && !this.rope)) return this.idle; this.asks = 0.5; const p = this.position, near = (q: Vector3, far: number): boolean => q.distanceToSquared(p) < far * far, L = this.data.hull.length;
    return (this.idle = !!this.rope && seasOf(this.g).has(this.water!) && !this.sunk && !this.hull.lost && !this.driving && !this.way && !this.wrecked && this.hull.bilge < this.data.hull.mass * 0.02 && !playersOf(this.g).some((q) => near(q.position, 70)) && !sightsOf(this.g).some(({ eye }) => near(eye.position, 70)) && !((this.g as unknown as { made?: Map<string, { all?: readonly Person[] }> }).made?.get('people')?.all ?? []).some((q) => near(q.position, L * 0.7 + 1)));
  }
  private rides(dt: number): void {
    const h = this.hull, p = h.position, w = this.water!.water, t = this.g.time, L = this.data.hull.length * 0.36, B = this.data.hull.beam * 0.4, H = h.heading * RAD, s = Math.sin(H), c0 = Math.cos(H), at = (ahead: number, side: number): number => w.height(p.x + s * ahead + c0 * side, p.z - c0 * ahead + s * side, t), bow = at(L, 0), stern = at(-L, 0), port = at(0, -B), starboard = at(0, B), k = 1 - Math.exp(-dt * 2.4);
    h.velocity.set(0, 0, 0); h.spin.set(0, 0, 0); p.y += ((bow + stern + port + starboard) / 4 - p.y) * k; h.turn.slerp(turned.setFromEuler(lies.set(Math.atan2(bow - stern, L * 2) * 0.75, -H, Math.atan2(starboard - port, B * 2) * 0.45, 'YXZ')), k); this.shows(); this.runs(dt); this.hears(dt);
  }
  /** How often its feelers are out: beside a quay a boat that hardly moves needs them now and then. */
  private feelers = 0;
  step(dt: number): void {
    if (this.gone) return; const seas = seasOf(this.g), { x: X, z: Z } = this.position, lies = seas.has(this.water!) ? this.next(X, Z) : this.basin(X, Z); if (lies && lies !== this.water) this.into(lies); /* from one basin into the next, or a game has put other water there */
    if (this.way && playersOf(this.g).some((q) => (q.vehicle as unknown) === this)) { this.way.done.end(); this.way = null; } /* whoever takes the wheel says where it goes */
    if (this.told) { this.castsOff(); this.sinks(dt); /* as it lies there: whoever is on board of it here swims as well */ this.shows(); this.whitens(dt); this.runs(dt); this.hears(dt); this.steersByHand(); return; } if (this.alone(dt)) { this.rides(dt); return; } const h = this.hull, w = this.water!, wet = seas.has(w), t = this.g.time, there = (x: number, z: number): Water | null => (!wet ? null : w.covers(x, z) ? w : this.next(x, z)); if (this.driving && !this.wrecked) this.driving.step(this, dt); else if (this.way) this.steers(dt); this.steersByHand(); const k = this.controls; this.castsOff();
    h.lever = !this.running ? 0 : clamp((k.throttle || 0) - (k.brake || 0), -1, 1); h.helm = clamp(k.steer || 0, -1, 1); h.health = 1 - this.hurt * 0.6; h.ground ??= (x, z) => this.bottom(x, z);
    this.sinks(dt); h.step(dt, { at: (x, z, up, goes) => there(x, z)?.water.at(x, z, t, up, goes) ?? STILL.at(x, z, up, goes) }); if (h.velocity.lengthSq() > 0.09 || ++this.feelers % 3 === 0) this.meets(); if (this.rope) { const m = this.rope, p = h.position; h.velocity.x += ((m.x - p.x) * 0.5 - h.velocity.x * 0.9) * dt; h.velocity.z += ((m.z - p.z) * 0.5 - h.velocity.z * 0.9) * dt; const off = (((m.y - h.heading + 540) % 360) - 180) * RAD; h.spin.y -= (off * 0.35 + h.spin.y * 0.6) * dt; }
    for (const q of h.bumps) { this.feels(q); if (this.gone) return; } this.shows(); this.whitens(dt); this.runs(dt); this.hears(dt);
  }
  // ---------------------------------------------------------------------------------- on another copy of the run (core/link.ts)
  /** The same numbers as a car says (Car.SHAPE): middle, speed, attitude, turning; the rudder in degrees, engine ahead and astern, revs, nothing, switches (see `take`); how often it was put somewhere. */
  static readonly SHAPE: Shape = SHAPES.vehicle;
  /** How often the rules have put it somewhere. @internal */
  moved = 0;
  private told: readonly number[] | null = null; private put = -1; private readonly said = new Quaternion();
  take(): number[] {
    const { position: p, velocity: v, spin: w, turn: t } = this.hull, h = this.hull, q = this.said, k = q.dot(t) < 0 ? -1 : 1; q.set(t.x * k, t.y * k, t.z * k, t.w * k); // never the other sign for the same attitude
    return [p.x, p.y, p.z, v.x, v.y, v.z, q.x, q.y, q.z, q.w, w.x, w.y, w.z, h.rudder * 50, Math.max(0, h.lever), Math.max(0, -h.lever), this.spun, 0, (this.parked ? 1 : 0) | (this.lights === 'low' ? 2 : this.lights === 'high' ? 4 : 0) | (h.bites ? 8 : 0) | (this.open ? 16 : 0) | (this.wails ? 32 : 0) | (this.turns ? 64 : 0), this.moved];
  }
  give(n: readonly number[]): void {
    const h = this.hull, f = n[18]!; if (n[19] !== this.put) { this.put = n[19]!; this.moved++; } this.told = n; h.position.set(n[0]!, n[1]!, n[2]!); h.velocity.set(n[3]!, n[4]!, n[5]!); h.turn.set(n[6]!, n[7]!, n[8]!, n[9]!).normalize(); h.spin.set(n[10]!, n[11]!, n[12]!);
    h.rudder = n[13]! / 50; h.lever = h.power = n[14]! - n[15]!; this.spun = n[16]!; this.parked = !!(f & 1); if (follows(this.g)) { this.shines = f & 4 ? 'high' : f & 2 ? 'low' : 'off'; this.open = !!(f & 16); this.wails = !!(f & 32); this.turns = !!(f & 64); } /* whoever steers it says where it goes; its door and its lamps are the rules' */ h.bites = !!(f & 8); this.controls = { steer: h.rudder, throttle: n[14]!, brake: n[15]! };
  }
  get given(): boolean { return this.told !== null; }
  /** This copy moves it again. @internal */
  release(): void { this.told = null; }
  facts() { const r = (x: number): number => Math.round(x * 100) / 100; return { damage: r(this.hurt), flooded: r(this.flooded), moored: this.moored }; }
  /** What the page of whoever steers it says of that, as far as it can be so. How much water is in it is known here: leaks and pumps are the rules', and every word from there would undo what they have done since. @internal */
  credible(f: any): ReturnType<Boat['facts']> { return { damage: within(f?.damage, 0, 1, this.facts().damage), flooded: this.flooded, moored: this.moored }; }
  learn(f: ReturnType<Boat['facts']>): void { this.hurt = f.damage; this.flooded = f.flooded; if (f.moored !== this.moored) this.moored = f.moored; }
  /** What the rules say of one that somebody else steers. */
  terms(): (number | string | null)[] { const r = (x: number): number => Math.round(x * 100) / 100; return [r(this.flooded), r(this.hurt), this.moored ? 1 : 0, this.parked ? 1 : 0, this.lights, this.open ? 1 : 0, this.wails ? 1 : 0, this.turns ? 1 : 0]; }
  obey(t: Readonly<Record<string, any>>): void { if ('0' in t) this.flooded = t[0]; if ('1' in t) this.hurt = t[1]; if ('2' in t) this.moored = !!t[2]; if ('3' in t) this.parked = !!t[3]; if ('4' in t) this.lights = t[4]; if ('5' in t) this.open = !!t[5]; if ('6' in t) this.wails = !!t[6]; if ('7' in t) this.turns = !!t[7]; }
  bumped(): void {}
  leave(): void { this.controls = { steer: 0, throttle: 0, brake: 0 }; if (!this.mate) this.grasps(this.holder as unknown as Person | null, false); }
  /** By this number other copies know its deck: who walks on board says where he is in the boat's own space (`onDeck` in hub/world.ts). Without one he would be seen metres behind as soon as she sails. @internal */
  readonly deck: number = 0;
  /** Whoever walks about on it stays within its sides: a hand's breadth inside of the rail, and no further. Called in each of his steps; if he is outside already, on his way on board, it leaves him alone. @internal */
  keeps(p: Vector3, v: Vector3, stands: boolean): void {
    const l = this.object.worldToLocal(a.copy(p)), { from } = this.side, to = Math.min(this.side.to, num(this.data.points['stern'], 2, 99) + 0.05) /* behind that an inflatable has only the ends of its tubes, and the motor between them */, firm = this.firm.get(p), low = Math.min(num(this.data.points['helm_stand'], 1, 0), this.data.hull.freeboard * 0.4) - 0.25 /* below every floor it has */;
    if (l.y < low) { if (firm && firm.distanceTo(l) < 1) { this.object.localToWorld(p.copy(firm)); v.set(0, 0, 0); } return; } // thrown about in a skiff he was pressed through its bottom; whoever is further off has been put there
    const z = clamp(l.z, from + 0.35, to - 0.2), most = Math.max(0.1, this.half(z) - 0.3), x = clamp(l.x, -most, most), far = Math.hypot(x - l.x, z - l.z); if (stands && far < 0.01) { if (firm) firm.copy(l); else this.firm.set(p, l.clone()); } if (far < 1e-6 || far > 0.6) return;
    const out = b.set(l.x - x, 0, l.z - z).normalize().transformDirection(this.object.matrixWorld), y = p.y; this.object.localToWorld(p.set(x, l.y, z)); p.y = y; const k = v.x * out.x + v.z * out.z; if (k > 0) { v.x -= out.x * k; v.z -= out.z * k; }
  }
  /** Where each of them last had the deck under his feet. */
  private readonly firm = new WeakMap<Vector3, Vector3>();
  /** Is that on board, somebody, a thing, a place: `boat.holds(joe)`, `boat.holds(g.player)`? At its rail and below its deck as well, and whoever swims beside it is not. */
  holds(who: Place | { readonly position: Vector3 }): boolean {
    const p = (who as Vector3 | null)?.isVector3 ? (who as Vector3) : Array.isArray(who) || (who as Object3D | null)?.isObject3D ? this.g.world.point(who as Place) : (who as { position?: Vector3 } | null)?.position; if (!p) fail('boat.holds', 'that is nobody, and no place', 'give one of your people, g.player, a thing or a place: if (boat.holds(g.player)) ...');
    const { from, to } = this.side, h = this.data.hull, { x, y, z } = this.object.worldToLocal(a.copy(p)); return z > from - 0.1 && z < to + 0.1 && y > -h.draft - 0.3 && y < h.freeboard + 6 && Math.abs(x) < this.half(z) + 0.1 && (y < h.freeboard + 1.5 || !this.passes(p));
  }
  /** So high over its deck he may stand on something else, a bridge that it goes under. */
  private passes(p: Vector3): boolean { const f = (this.g.world as World).below(a.copy(p).setY(p.y + 0.35), 0.8); return !!f && !f.moves && !this.aboard(f.owner); }

  /** Strength of the lamp that a film crew hangs up in a wheelhouse, so that one sees more there than the bright windows: 1 as usual, 0 none. */
  fill = 1;
  private crew: Lamp | null = null; private white = 0; private litAt = 0;
  /** In every picture. Whoever films in there has it lit to match what his camera is set to, by day and by night. @internal */
  frame(dt: number): void {
    const at = this.data.points['lamp_cabin'] as readonly number[] | undefined, eye = this.data.points['helm_eye'] as readonly number[] | undefined; if (!at || !eye || this.gone) return; this.object.localToWorld(a.fromArray(eye as number[]));
    const look = this.fill > 0 ? looksOf(this.g).find((l) => l.eye.position.distanceToSquared(a) < 1.5 * 1.5) : null, seen = (look?.view as unknown as { recorder?: { meterExposure?: number } } | undefined)?.recorder?.meterExposure; if (!look || !(seen! > 0)) { if (this.crew) this.crew.on = false; this.white = 0; return; }
    const white = 0.32 / seen!, since = Math.max(dt, this.g.time - this.litAt); this.litAt = this.g.time; /* pictures may be few: it goes by the clock of the game */ this.white = this.white > 0 ? this.white * (white / this.white) ** (1 - Math.exp(-since / 0.6)) : white; const l = (this.crew ??= unnumbered(this.g, () => { const q = (this.g.light as any).lamp({ kind: 'spot', lm: 100, kelvin: 5300, angle: 125, soft: 0.8, radius: 0.35, bare: true }) as Lamp; q.position.set(at[0]!, at[1]! - 0.1, at[2]! + 0.5); q.rotation.set(-0.7, 0, 0); this.object.add(q); return q; }));
    l.on = true; l.lm = Math.max(0.01, this.fill * 15 * Math.min(6000, this.white)); // dark paint and dials come out at a tenth of white, a metre and a half from it
  }
  private shows(): void { const { object: o, hull: h } = this; o.position.copy(h.position); o.quaternion.copy(h.turn); o.updateMatrixWorld(true); }
  /** The ground below it, asked once for every quarter of a metre: it does not change while a boat passes over it. */
  private readonly deeps = new Map<number, { y: number; until: number }>();
  private bottom(x: number, z: number): number { const k = Math.round(x * 4) * 65536 + Math.round(z * 4), was = this.deeps.get(k), now = this.g.time; if (was && was.until > now) return was.y; if (this.deeps.size > 90) this.deeps.clear(); const y = this.sounds(x, z); this.deeps.set(k, { y, until: now + 2 }); return y; }
  private sounds(x: number, z: number): number { const g = this.g.world as any; const y = this.water!.water.level; for (let from = y + 0.5, i = 0; i < 4; i++) { const q = g.solidRay?.(a.set(x, from, z).clone(), DOWN, 200, [this.object]) as { point: Vector3; object: Object3D } | null; if (!q) return y - this.water!.depth; let own = false; for (let p: Object3D | null = q.object; p; p = p.parent) if (p === this.object) own = true; if (g.moves?.(q.object)) own = true; /* a crate that drifts under its bow is no ground */ if (!own) return q.point.y; from = q.point.y - 0.05; } return y - this.water!.depth; }
  /** Quays, rocks, other boats: what its rim touches pushes it back, on its sides, ahead and astern, above the water and below it (a mole that ends just under the surface is as hard as one that does not). */
  private meets(): void {
    if (this.water!.span) this.rims(this.water!.span); const h = this.hull, W = this.g.world as any, near = Math.max(this.data.hull.length, this.data.hull.beam) * 0.6 + 1; let other = false; a.copy(h.position).subScalar(near); b.copy(h.position).addScalar(near); W.around(a, b, (s: { owner: Object3D; land?: boolean }) => { if (s.owner !== this.object && s.owner.name !== 'sea bed' && !this.aboard(s.owner)) other = true; }); if (!other) { this.scraped = 0; return; }
    const first = this.rim[0]!, last = this.rim.at(-1)!; for (const [y, k] of [[0.35, 1], [-this.data.hull.draft * 0.5, 0.8]] as const) {
      for (const [z, half] of this.rim) if (z !== first[0]) for (const s of [-1, 1]) this.touches(0, y, z, s * Math.max(half * k, 0.15), z);
      this.touches(0, y, first[0] + 1.2, 0, first[0] - 0.1); for (const s of [-0.7, 0, 0.7]) this.touches(s * last[1] * k, y, last[0] - 1.2, s * last[1] * k, last[0] + 0.1);
    }
  }
  /** Where a basin ends somebody has built a wall, or other water begins, or a slip on which it lies. If there is none of that, the water holds it back: it would fall out of the world, and whoever steers it too. */
  private rims(r: { x0: number; x1: number; z0: number; z1: number }): void {
    const first = this.rim[0]!, last = this.rim.at(-1)!, half = this.data.hull.beam / 2, w = this.water!; for (const [x, z] of [[0, first[0]], [-last[1], last[0]], [last[1], last[0]], [-half, 0], [half, 0]] as const) {
      const p = this.object.localToWorld(b.set(x, 0, z)), X = clamp(p.x, r.x0, r.x1), Z = clamp(p.z, r.z0, r.z1), out = Math.hypot(X - p.x, Z - p.z) - 0.5; if (out <= 0 || this.next(p.x, p.z) || this.bottom(p.x, p.z) > w.water.level - this.data.hull.draft) continue;
      this.touched = this.g.time; this.pressed(p.clone(), new Vector3(X - p.x, 0, Z - p.z).normalize(), out); (this.g as unknown as { notes?: Set<string> }).notes?.add(`${this.name}: the water ends at [${Math.round(X)}, ${Math.round(Z)}] and nothing stands there. Round a basin, g.place.sea({ area }), come walls of your own, or other water.`);
    }
  }
  /** Something holds it there: out of it along `n`, and no further in. How fast it went in. */
  private pressed(at: Vector3, n: Vector3, deep: number): number {
    const h = this.hull, m = this.data.hull.mass * 0.32; h.pace(at, c); const into = -c.dot(n); h.position.addScaledVector(n, Math.min(deep, 0.25) * 0.6); if (into <= 0) return 0;
    const j = into * 1.15, along = c.addScaledVector(n, into).setY(0), slides = along.length(); h.knock(at, n.multiplyScalar(m * j)); if (slides > 1e-3) h.knock(at, along.multiplyScalar((-m * Math.min(slides, j * 0.22)) / slides)); return into;
  }
  /** One feeler of the rim, from inside the hull to its skin: what it meets pushes back there, and rubs as hard as the boat is pressed against it, no harder: whoever casts off along a jetty scrapes along it and gets away. */
  private touches(x0: number, y: number, z0: number, x1: number, z1: number): void {
    const h = this.hull, W = this.g.world as any, from = this.object.localToWorld(new Vector3(x0, y, z0)), dir = this.object.localToWorld(new Vector3(x1, y, z1)).sub(from), len = dir.length() + 0.05; dir.normalize();
    const hit = W.ray(from, dir, len, { ignore: [this.object, this], people: false }) as { point: Vector3; normal: Vector3; distance: number; object: Object3D | null } | null; if (!hit || this.aboard(hit.object)) return;
    if (this.water!.yields(hit.object, this.side.to - this.side.from)) { const into = h.pace(hit.point, c).dot(dir); if (into > 1 && !h.bumps.some((q) => q.what === 'hit')) h.bumps.push({ what: 'hit', at: hit.point.clone(), hard: Math.min(1.5, into * 0.15) }); return; } // a crate, a buoy: pushed aside (sea.ts), with a thump and no more
    this.touched = this.g.time; const n = hit.normal.clone(), sunk = n.dot(dir) < 0 && W.back && W.inside(from); // its middle is inside the quay already: then out of it on this side
    if (n.y > 0.75 && y < 0) return; /* ground, for its keel; but what stands higher than its water line is a bank, however gentle: it would slide in under it */ if (sunk) n.negate(); n.y = 0; if (n.lengthSq() < 1e-4) return; n.normalize(); const into = this.pressed(hit.point, n, sunk ? hit.distance : len - hit.distance); if (into > 0.5) h.bumps.push({ what: 'hit', at: hit.point.clone(), hard: into });
  }
  /** Something that stands on it, or somebody. */
  private aboard(o: Object3D | null): boolean { for (; o; o = o.parent) if (o === this.object) return true; return false; }
  private feels(q: Bump): void {
    const s = this.g.sound as any, fx = (this.g as any).fx, now = this.g.time; if (q.what === 'slam') { if (now - this.slapped > 0.35) { this.slapped = now; fx?.sound?.('splash', q.at, { gain: clamp(q.hard * 0.22, 0.2, 1.4), rate: this.data.hull.length > 9 ? 0.7 : 1 }); } fx?.burst?.('splash', q.at, { size: clamp(q.hard * 0.35, 0.5, 2.6), count: Math.round(clamp(q.hard * 6, 6, 26)) }); this.shakes(q.hard * 0.14); for (let i = 0; i < 5; i++) this.water!.foam.add(q.at.x + this.rng.range(-0.8, 0.8), q.at.z + this.rng.range(-0.8, 0.8), { r: 0.5, grows: 0.9, life: 4, much: 0.8, vx: this.velocity.x * 0.3, vz: this.velocity.z * 0.3 }); }
    else { if (now - this.scraped > 0.4) { this.scraped = now; s.contact?.('hit', this.data.hull.length > 9 ? 'wood' : 'metal', q.at, clamp(q.hard / 4, 0.15, 1)); this.shakes(q.hard * 0.3); } const again = q.what === 'ground' && now - this.aground < 1; if (q.what === 'ground') this.aground = now; if (q.hard > 1.8 && !again /* running aground is one blow, however long it slides */) this.hurt = Math.min(1, this.hurt + (q.hard - 1.8) * (q.what === 'ground' ? 0.06 : 0.035)); if (again) return; } this.onBump?.(q);
  }
  private aground = -9;
  private shakes(k: number): void { const p = this.position; for (const { eye, cam } of looksOf(this.g)) if (eye.position.distanceTo(p) < this.data.hull.length * 0.8 + 2) (cam as any).shake?.(Math.min(2.2, k)); } // only the cameras that are on board
  /** Bow wave, the white streets along its sides, and the water its propeller has stirred. */
  private whitens(dt: number): void {
    const v = this.speed, L = this.data.hull, F = this.water!.foam, quick = Math.min(1.2, Math.abs(v) / (this.data.knots * 0.5144)), at = (x: number, z: number): Vector3 => this.object.localToWorld(a.set(x, 0, z)); if (!this.afloat) return; const n = (each: number): number => { const k = each * dt; return Math.floor(k) + (this.rng.next() < k % 1 ? 1 : 0); }, side = b.set(1, 0, 0).applyQuaternion(this.object.quaternion).clone(), { x: vx, z: vz } = this.velocity;
    if (v > 0.8) for (let i = n(10 + 26 * quick); i > 0; i--) { const s = this.rng.next() < 0.5 ? -1 : 1, z = L.outline[0]![0] + L.length * (0.1 + 0.35 * this.rng.next() * this.rng.next()), half = this.outline[Math.floor(clamp((z - L.outline[0]![0]) / L.length, 0, 0.99) * 32)]!, p = at(s * (half + 0.12), z), out = s * v * (0.18 + 0.14 * this.rng.next()); F.add(p.x, p.z, { vx: side.x * out + vx * 0.12, vz: side.z * out + vz * 0.12, r: 0.22 + L.beam * 0.05, grows: 0.3 + quick * 0.4, life: 3 + 4 * quick, much: 0.24 + 0.34 * quick }); }
    const stirs = Math.abs(this.hull.power) * 0.6 + quick * 0.6; if (stirs > 0.06 && this.hull.bites) for (let i = n((8 + 30 * stirs) * (1 + Math.abs(v) / 7)); i > 0; i--) { const p = at(this.rng.range(-0.38, 0.38) * L.beam, L.outline.at(-1)![0] + 0.2 + this.rng.next() * 0.8), back = b.set(0, 0, 1).applyQuaternion(this.object.quaternion), k = this.hull.power * 2; F.add(p.x, p.z, { vx: back.x * k + this.rng.range(-0.3, 0.3), vz: back.z * k + this.rng.range(-0.3, 0.3), r: 0.3 + L.beam * (this.data.engine === 'outboard' ? 0.13 : 0.07), grows: 0.22, life: this.data.engine === 'outboard' ? 5 + 5 * quick : 7 + 9 * quick, much: (0.13 + 0.2 * stirs) * (this.data.engine === 'outboard' ? 2.1 : 1) }); }
    if (v > 3.5 && this.data.knots > 15) for (let i = n(9 * quick); i > 0; i--) { // a fast hull throws the water to both sides
      const s = this.rng.next() < 0.5 ? -1 : 1, z = L.outline[0]![0] + L.length * (0.3 + 0.3 * this.rng.next()), p = at(s * (this.outline[Math.floor(clamp((z - L.outline[0]![0]) / L.length, 0, 0.99) * 32)]! + 0.1), z); p.y = this.water!.water.height(p.x, p.z, this.g.time) + 0.05; (this.g as any).fx?.burst?.('splash', p.clone(), { size: 0.8 + 0.9 * quick, count: 7, direction: side.clone().multiplyScalar(s).setY(0.55).normalize() });
    }
    if (Math.abs(v) < 0.8) for (let i = n(1.2); i > 0; i--) { const u = this.rng.next(), s = this.rng.next() < 0.5 ? -1 : 1, p = at(s * (this.outline[Math.floor(u * 31)]! + 0.1), L.outline[0]![0] + L.length * u); F.add(p.x, p.z, { r: 0.25, grows: 0.1, life: 3, much: 0.16 }); }
  }
  private runs(dt: number): void {
    const h = this.hull, on = this.running, idle = this.data.engine === 'outboard' ? 800 : 620, most = this.data.engine === 'outboard' ? 5400 : 2050, to = on ? idle + (most - idle) * Math.min(1, Math.abs(h.power) * (h.bites ? 0.86 : 1.15) + Math.abs(h.lever) * 0.1) : 0; this.spun += (to - this.spun) * Math.min(1, dt * (h.bites ? 2.2 : 7));
    if (on && !this.motor) this.motor = (this.g.sound as any).engine?.(this.data.engine === 'outboard' ? 'outboard' : 'boat', this) ?? null; if (this.motor) { this.motor.rpm = this.spun; this.motor.load = Math.abs(h.lever); if (!on && this.spun < 60) { this.motor.stop(); this.motor = null; } }
    const { wheel, outboard, turned } = this.parts, st = this.data.steering; if (wheel && turned && st) wheel.quaternion.copy(turned).premultiply(qa.setFromAxisAngle(b.fromArray(st.axis as number[]).normalize(), -h.rudder * (this.data.hull.length > 9 ? 7 : 2.6))); if (outboard) outboard.rotation.y = h.rudder * 0.55;
    if (this.lights !== this.dark) { this.dark = this.lights; for (const l of this.lamps) { const on = this.dark === 'high' || (this.dark === 'low' && !l.work); l.lamp.visible = on; if (l.glass) { l.glass.emissive.set(on ? l.color : '#000'); l.glass.emissiveIntensity = on ? (l.work ? 9000 : 2500) : 0; } } }
    this.alarms(); const d = this.leaf; if (d && d.amount !== d.to) { d.amount += clamp(d.to - d.amount, -dt * 1.9, dt * 1.9); for (const o of d.parts) o.quaternion.setFromAxisAngle(d.axis, d.amount * d.wide); if (d.amount === 0) (this.g.fx as any).sound?.('door_close_wood', d.knob, { gain: 0.8 }); }
  }
  /** The door of the wheelhouse, if it has one: its leaf and the pane in it turn about the same hinge. */
  private leaf: { parts: Object3D[]; knob: Object3D; way: Object3D; axis: Vector3; wide: number; amount: number; to: number; uses: { remove(): void }[] } | null = null;
  private hangs(model: Object3D, d: NonNullable<BoatData['door']>): typeof this.leaf {
    const parts: Object3D[] = []; model.traverse((n) => { if (n.name === d.node || n.name === `glass_${d.node}`) parts.push(n); }); if (!parts.length) return null; const box = new Box3().setFromBufferAttribute((parts.map((o) => (o as Mesh).geometry ?? (o.children[0] as Mesh | undefined)?.geometry).find(Boolean) ?? new BufferGeometry()).attributes.position as BufferAttribute), knob = new Object3D(), size = parts[0]!.getWorldScale(new Vector3()).x || 1 /* models are packed in units of their own */, far = (lo: number, hi: number): number => (Math.abs(hi) > Math.abs(lo) ? hi - (Math.sign(hi) * 0.08) / size : lo - (Math.sign(lo) * 0.08) / size), x = box.max.x - box.min.x > box.max.z - box.min.z;
    knob.position.set(x ? far(box.min.x, box.max.x) : 0, (box.min.y + box.max.y) / 2, x ? 0 : far(box.min.z, box.max.z)); parts[0]!.add(knob); const way = new Object3D(), turns = parts.map((o) => o.quaternion.clone()); way.name = 'doorway'; for (const o of parts) o.quaternion.identity(); model.updateMatrixWorld(true); knob.getWorldPosition(way.position); this.object.worldToLocal(way.position); parts.forEach((o, i) => o.quaternion.copy(turns[i]!)); model.updateMatrixWorld(true); this.object.add(way); this.mounts.set('doorway', way); /* where its handle is while it is shut, for it comes open out of the workshop: that place stays, and other copies can name it */ return { parts, knob, way, axis: new Vector3().fromArray(d.axis as number[]).normalize(), wide: d.open * RAD, amount: 1, to: 1, uses: [] };
  }
  /** Is the door of its wheelhouse open? Set it: it swings there. Whoever plays opens and shuts it himself. */
  get open(): boolean { return !!this.leaf && this.leaf.to > 0.5; }
  set open(on: boolean) { const d = this.leaf; if (!d || on === this.open) return; d.to = on ? 1 : 0; if (on) (this.g.fx as any).sound?.('door_open_wood', d.knob, { gain: 0.8 }); }
  /** Red to port, green to starboard, white astern and on the mast: they burn when the sun is down. */
  private lit(): void {
    const p = this.data.points, panes = new Map<string, MeshStandardMaterial>(); this.object.traverse((n) => { const m = n as Mesh, name = m.isMesh ? lampOf(m) : ''; if (name && (m.material as MeshStandardMaterial).emissive) { m.material = (m.material as Material).clone(); panes.set(name, m.material as MeshStandardMaterial); } });
    for (const [name, at] of Object.entries(p)) { if (!name.startsWith('lamp_') || !Array.isArray(at)) continue; if (name === 'lamp_blue') { const lamp = new Lamp({ kind: 'spot', lm: 1500, color: '#1530ff', angle: 46, soft: 0.8, radius: 0.05 } as never); lamp.rotation.order = 'YXZ'; lamp.position.fromArray(at as number[]); lamp.visible = false; this.object.add(lamp); this.blue = { lamp, glass: panes.get(name) ?? null }; continue; } /* goes round when it is in a hurry, and is no lamp to steer by */ const work = /deck|search/.test(name), cabin = name === 'lamp_cabin', color = LENS[name] ?? (work ? '#ffe9c4' : '#fff1d8'), lamp = new Lamp({ lm: LENS[name] ? 60 : work ? 900 : cabin ? 160 : 120, color, radius: 0.04 } as never); lamp.position.fromArray(at as number[]); lamp.visible = false; this.object.add(lamp); this.lamps.push({ lamp, work, glass: panes.get(name) ?? null, color }); }
  }
  /** The blue lamp of a rescue boat goes round, and its two tones are heard; `beacon`: only the lamp. As on a car, and the other boats have neither. */
  get siren(): boolean { return this.wails; } set siren(on: boolean) { this.hurries('siren', on); this.wails = this.turns = on; }
  get beacon(): boolean { return this.turns; } set beacon(on: boolean) { this.hurries('beacon', on); this.turns = on; }
  private wails = false; private turns = false; private blue: { lamp: Lamp; glass: MeshStandardMaterial | null } | null = null; private howl: Playing | null = null;
  private hurries(what: string, on: boolean): void { if (on && !this.data.points['lamp_blue']) fail(`boat.${what}`, `"${this.id}" has no blue lamp and no siren`, "boat_rescue has both. On another boat the two tones are g.sound.play('siren_hilo', { at: boat.object, loop: true }), and a lamp of your own is boat.object.add(g.light.lamp({ color: 'blue' }))."); }
  private alarms(): void {
    const q = this.blue, live = !this.gone && !this.wrecked && !this.sunk, on = live && this.turns; if (q && q.lamp.visible !== on) { q.lamp.visible = on; q.glass?.emissive.set(on ? LENS['lamp_blue']! : '#000'); if (q.glass) q.glass.emissiveIntensity = 0; }
    if (q && on) { const a = this.g.time * 2 * Math.PI * (this.g.engine.flashes < 1 ? 0.5 : 1.75), s = Math.cos(a); q.lamp.rotation.set(-0.03, a, 0); if (q.glass) q.glass.emissiveIntensity = 22000 * (0.05 + Math.max(0, s) ** 5 + 0.5 * Math.max(0, -s) ** 5); }
    const heard = live && this.wails && sightsOf(this.g).some(({ eye }) => eye.position.distanceToSquared(this.position) < 700 * 700); if (heard) this.howl ??= (this.g.fx as any).sound?.('siren_hilo', this.mount('mast'), { loop: true, gain: 1 }) ?? null; else if (this.howl) { this.howl.stop(0.15); this.howl = null; }
  }
  /** As a game has set them; else they burn while the sun is down and its engine runs, as on a car. */
  get lights(): 'off' | 'low' | 'high' { return (this.told && follows(this.g) ? this.shines : null) ?? this.burns ?? (!this.parked && this.g.sky.sun?.altitude < 2 ? 'low' : 'off'); }
  set lights(l: 'off' | 'low' | 'high') { this.burns = l; }
  private burns: 'off' | 'low' | 'high' | null = null; /** What the copy with the rules says of them. */ private shines: 'off' | 'low' | 'high' = 'off';
  /** What somebody at its wheel has to do now to bring it there, and whether it lies there: for the autopilot of a game, which plays with the player's own buttons (core/autopilot.ts). @internal */
  pilots(to: Vector3, o: { knots?: number; near?: number }, dt: number): { there: boolean; controls: Controls } {
    const keep = this.way, was = this.controls, far = Math.hypot(to.x - this.position.x, to.z - this.position.z), near = o.near ?? Math.max(5, this.data.hull.length), knots = o.knots ?? Math.min(this.data.knots * 0.7, 14), still = { steer: 0, throttle: 0, brake: 0 }; let q = this.piloted;
    if (!q || Math.hypot(q.to.x - to.x, q.to.z - to.z) > Math.max(3, near * 0.5)) q = this.piloted = { to: to.clone(), way: { points: [to.clone()], n: 0, knots, near, loop: false, done: new Task(), round: this.circle(knots), opens: 0, looks: 0, mark: this.position.clone(), held: 0, least: Infinity, late: 0 } };
    if (!q.way) { if (far < near * 1.6) return { there: true, controls: still }; this.piloted = null; return this.pilots(to, o, dt); } // it has drifted off again
    q.way.points[0]!.copy(to); q.way.knots = knots; this.way = q.way; this.controls = still; this.steers(dt); q.way = this.way; const controls = this.controls; this.way = keep; this.controls = was; return { there: !q.way && far < near * 1.6, controls };
  }
  private piloted: { to: Vector3; way: Boat['way'] } | null = null;
  private steers(dt: number): void {
    const w = this.way!, p = this.position, to = w.points[w.n]!, dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), last = w.n === w.points.length - 1 && !w.loop, L = this.data.hull.length, v = this.speed, go = (steer: number, want: number): void => { const more = (want - v) * 0.55 + Math.sign(want) * (want / (this.data.knots * 0.5144)) ** 2; this.controls = { steer: clamp(steer, -1, 1), throttle: clamp(more, 0, 1), brake: clamp(-more - (want < 0 ? 0 : 0.12), 0, 1) }; };
    if (!w.done.done && d < w.near) { if (last) w.done.end(true); /* it is there; what is left is to bring it to a stand */ else { w.n = (w.n + 1) % w.points.length; w.opens = 0; w.least = Infinity; } }
    // Held by a quay, by the ground, or with a dead engine it gets no further, and somebody may be waiting for it. (Without its engine it drifts, and that is no way.)
    if (!this.running) w.held = Math.max(w.held, 22) + dt; else if (p.distanceToSquared(w.mark) > (L * 0.3) ** 2) { w.mark.copy(p); w.held = 0; } else w.held += dt; if (d < w.least - 1) { w.least = d; w.late = 0; } else w.late += dt;
    if (!w.done.done && (w.held > 25 || w.late > 150)) this.givesUp(!this.running ? (this.parked ? 'its engine is off' : this.wrecked ? 'it is a wreck' : 'its engine is under water') : this.below < 0.15 ? 'it has run aground' : this.g.time - this.touched < 5 ? 'something is in its way' : 'it gets no nearer');
    if (w.done.done) { if (Math.abs(v) < 0.4 || !this.running) { this.way = null; this.controls = { steer: 0, throttle: 0, brake: 0 }; } else this.controls = { steer: 0, throttle: v < -0.4 ? 0.3 : 0, brake: v > 0.4 ? clamp(v * 0.4, 0.2, 1) : 0 }; return; }
    const h = this.heading * RAD, ahead = dx * Math.sin(h) - dz * Math.cos(h), side = dx * Math.cos(h) + dz * Math.sin(h), off = Math.atan2(side, ahead) / RAD, rate = -this.hull.spin.y / RAD, full = Math.min(w.knots * 0.5144, this.data.knots * 0.5144), slow = last ? Math.min(full, 0.14 * d + 0.6) : full;
    // Round a place that lies inside of the circle it turns in it would go for ever. So it makes room first, straight on, or astern where something is before it.
    const far = Math.hypot(ahead, Math.abs(side) - w.round); if (far > (w.opens ? w.round * 1.2 : w.round - w.near * 0.8)) { if (w.opens) w.round *= 1.15; w.opens = 0; } else if ((w.looks -= dt) <= 0) { w.looks = 0.5; w.opens = this.free(1, w.round * 0.5) ? 1 : this.free(-1, w.round * 0.5) ? -1 : 0; }
    if (w.opens) go(w.opens > 0 ? -rate / 22 : rate / 22, w.opens * full * (w.opens > 0 ? 0.7 : 0.35)); else go((off + Math.sign(off) * Math.max(0, Math.abs(off) - 8) * 2) / 28 - rate / 22 /* far off it lays the rudder hard over */, Math.abs(off) > 25 ? Math.min(full, this.hull.planes ? Math.max(slow, this.data.knots * 0.155) : full) /* slower than that its rudder hardly bites, and the circle gets wider */ : slow);
  }
  /** Is there open water before it (1) or behind it (-1), for so many metres? */
  private free(way: 1 | -1, far: number): boolean {
    const L = this.data.hull.length, p = this.position, y = this.water!.water.level, dir = new Vector3(0, 0, -way).applyQuaternion(this.hull.turn).setY(0).normalize(), hit = (this.g.world as any).ray(new Vector3(p.x, y + 0.35, p.z), dir, L / 2 + far, { ignore: [this.object, this], people: false }) as { object: Object3D | null } | null; if (hit && !this.aboard(hit.object) && !this.water!.yields(hit.object, L)) return false;
    for (const k of [0.4, 0.7, 1]) { const x = p.x + dir.x * (L / 2 + far * k), z = p.z + dir.z * (L / 2 + far * k); if (!this.next(x, z) || this.bottom(x, z) > y - this.data.hull.draft - 0.2) return false; } return true;
  }
  /** Its glass, for whoever wants to break it. @internal */
  get panes(): Material[] { const out: Material[] = []; this.object.traverse((n) => { if (n.name === 'glass') out.push((n as Mesh).material as Material); }); return out; }
}
