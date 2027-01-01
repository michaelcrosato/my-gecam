import { BackSide, Box3, Matrix4, type Mesh, Object3D, Quaternion, Ray, Vector3 } from 'three/webgpu';
import { type Holder, Operator } from '../camera/holders.ts';
import type { Cam } from '../camera/index.ts';
import { type HoldId, HOLDS, LEAN } from '../camera/motion.ts';
import type { Facing, Game, Hit, Person, Place, PlayerPart, Surface, Target, Vehicle } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import { follows, goneFrom, type Link, numbered, type Shape, SHAPES, Tally, tells, type Things, whole, within } from '../core/link.ts';
import { driverOf, inNameOf, playersOf, type Seat } from '../core/seats.ts';
import { DEEDS } from './guns.ts';
import { burns } from './torch.ts';
import { AimAssist, type AimTarget } from '../input/assists.ts';
import { beside, footing } from '../people/footing.ts';
import { FEET, fittings, type Genre, type Mode, SEATS, setsOf, watched } from '../input/sets.ts';
import type { World } from '../world/index.ts';
import { behead } from './headless.ts';
import { sleevesOf } from './sleeves.ts';

const RAD = Math.PI / 180;
/** How much further a mouse sends whoever films than it would turn a head. */
const SWING = 3;
/** The shortest turn that comes to the same, -180 to 180, however often it goes round. */
const around = (d: number) => (((d % 360) + 540) % 360) - 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Has it a door that is heard? Not so a golf cart, an open jeep and whatever one straddles. */
/** A boat: at its wheel one stands on the deck, one takes it and lets go of it at any speed, and has no door to shut. */
const STANDS = new Vector3(), DOWN = new Vector3(0, -1, 0);
/** What he asks of a boat beside him, and of water he swims in. */
interface Rail { readonly gone: boolean; readonly object: Object3D; readonly heading: number; readonly deck: number; holds(p: Vector3): boolean; over(p: Vector3): { to: Vector3; rail: Vector3; aboard: boolean } | null; /** Its side holds whoever only walks. */ keeps?(p: Vector3, v: Vector3, stands: boolean): void }
export interface Pool { /** Metres of water where no floor has been built. */ readonly depth?: number; covers(x: number, z: number): boolean; swims(who: { readonly position: Vector3 }): boolean; height(x: number, z: number): number; wet(p: Vector3): boolean }
/** A part of that vehicle, or somebody who rides in it. */
const partOf = (w: any, v: Object3D): boolean => { if (w.riding) return w.riding === v; for (let o: Object3D | null = w.isObject3D ? w : w.object ?? null; o; o = o.parent) if (o === v) return true; return false; };
const afloat = (v: Vehicle | null): v is Vehicle & { readonly helm: Vector3 } => !!v && 'helm' in v;
const shuts = (v: Vehicle): boolean => { if (afloat(v)) return false; const q = v as unknown as { data?: { doors?: { gaps?: unknown } }; spec?: { bike?: boolean } }; return !q.data?.doors?.gaps && !q.spec?.bike; };
/** Something to use. There is one list for everybody who plays; how far each has got with it is in his own hands. */
export interface Usable { what: Object3D | Person | Vector3; label: string; use: (who: PlayerPart) => void; reach: number; hold: number; when: ((who: PlayerPart) => boolean) | null; weak: boolean; gaze: number; for: PlayerPart | null }
/** Where something to use is, in the world. Null once it has been taken away: a thing, a person, a car or an aircraft, a door handle or a hand of one of them, somebody who has left. */
function placeOf(w: any, out: Vector3, scene: Object3D): Vector3 | null {
  if (w instanceof Vector3) return out.copy(w); if (w.gone) return null; let o = (w.isObject3D ? w : w.object ?? null) as Object3D | null;
  if (o) { while (o.parent) o = o.parent; if (o !== scene) return null; } return w.isObject3D ? w.getWorldPosition(out) : out.copy(w.position);
}
const sight = new Ray(), toLeaf = new Matrix4(), leafBox = new Box3();
/**
 * Where a line of sight meets the leaf of a cupboard, a drawer, a big door, wherever it stands now; null if it goes past it. `level`: whoever stands right before a chest of drawers looks over it, and has it before him all
 * the same: the same line as high as the middle of the leaf.
 */
function meets(leaf: { object: Object3D; face: Box3 }, eye: Vector3, look: Vector3, out: Vector3, level = false): Vector3 | null {
  const o = leaf.object; o.updateWorldMatrix(true, false); leafBox.copy(leaf.face); sight.set(eye, look); if (level) { sight.origin.y = leafBox.getCenter(out).applyMatrix4(o.matrixWorld).y; leafBox.expandByScalar(0.1); } // as broad as he is
  if (!sight.applyMatrix4(toLeaf.copy(o.matrixWorld).invert()).intersectBox(leafBox, out)) return null; leaf.face.clampPoint(out, out).applyMatrix4(o.matrixWorld); // on the leaf itself: a hand's breadth behind it is in the wall it stands at, and from the next room nothing would be between
  return out.y < eye.y + 1 ? out : null; // what is higher is upstairs
}
/** Metres from him to the nearest of a leaf, seen from above: a gate five metres wide has its handle at one end. */
function toTheLeaf(leaf: { object: Object3D; face: Box3 }, at: Vector3): number { const o = leaf.object, p = new Vector3().copy(at); o.updateWorldMatrix(true, false); leaf.face.clampPoint(p.applyMatrix4(toLeaf.copy(o.matrixWorld).invert()), p).applyMatrix4(o.matrixWorld); return Math.hypot(p.x - at.x, p.z - at.z); }
/** How long he has held the button there, whether a wall is between, when that was looked up, and how far to either side of its middle it reaches. */
interface Grip { held: number; free?: boolean; asked?: number; near?: boolean; half?: number }
/** A vehicle one may take: its door, and what the way out is called. */
interface Boarding { v: Vehicle; door: { remove(): void }; /** What the way out is called; null: nobody offers it. */ out: string | null; views: readonly any[] | null; gears: 'automatic' | 'manual' }
/** How he held the camera before he got into one, and the camera of whoever else filmed that. */
interface Before { how: HoldId; film: object | null }
/** Whoever has sat there looked aside, and is gone: a camera put in his place looks ahead again. */
const ahead = (v: Vehicle): void => { const o = v.mount('driver'), home = o.userData['home']; if (home?.isQuaternion) o.quaternion.copy(home); };
/** What a library person offers when the player wears its body (see people/). */
export interface Puppet { drive(o: { position: Vector3; heading: number; pitch: number; velocity: Vector3; crouch: number; grounded: boolean; aiming: boolean }, dt: number): void }

/** Metres from corner to corner of something, seen from above; -1 for what has no shape at all. Stops looking as soon as it is `enough`: of a door handle the whole house was measured, which took longer than a picture. */
function across(o: Object3D, enough: number): number {
  const box = new Box3(), part = new Box3(), size = new Vector3(); let wide = -1; o.updateWorldMatrix(true, true);
  const look = (x: any): void => { if (wide >= enough) return; if (x.geometry) { const of = x.boundingBox !== undefined ? x : x.geometry; if (!of.boundingBox) of.computeBoundingBox(); box.union(part.copy(of.boundingBox).applyMatrix4(x.matrixWorld)); if (!box.isEmpty()) { box.getSize(size); wide = Math.hypot(size.x, size.z); } } for (const c of x.children) look(c); };
  look(o); return wide;
}

/** The body the player steers: on foot, at a wheel or at a stick. The camera is somebody else's business. */
export class Player implements PlayerPart {
  frozen = false;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  private facing = 0;
  get heading(): number { return this.facing; }
  set heading(h: number) { if (typeof h !== 'number' || !Number.isFinite(h)) fail('player.heading', `the heading would become ${typeof h === 'object' && h ? 'a place' : String(h)}, and it is a number of degrees`, 'g.player.heading = g.world.heading(place, g.player.position) turns him to a place; g.player.warp(at, facing) puts him somewhere.'); this.facing = h; }
  private tilt = 0;
  get pitch(): number { return this.tilt; }
  set pitch(p: number) { if (typeof p !== 'number' || !Number.isFinite(p)) fail('player.pitch', `the pitch would become ${typeof p === 'object' && p ? 'a place' : String(p)}, and it is a number of degrees`, '0 looks level, 20 up, -20 down.'); this.tilt = p; }
  health = 100;
  fear = 0;
  person: Person | null = null;
  /** Among several, whoever plays without a body has a figure all the same: for the others to see, and to be hit. His own picture leaves it out. */
  double: Person | null = null;
  vehicle: Vehicle | null = null;
  torch: { on: boolean; battery: number; drain: number; at?: 'hand' | 'camera' } = { on: false, battery: 1, drain: 0 };
  private readonly none = this.torch;
  /** The game gave the player one, lit or not. */
  hasTorch = false;
  carry: string[] = [];
  grounded = true;
  crouching = false;
  /** 0 rested .. 1 out of breath. */
  tired = 0;
  /** Seconds one can run before that. */
  get stamina(): number { return this.o.stamina; }
  set stamina(s: number) { if (!(s > 0)) fail('player.stamina', `it is ${s}`, 'give seconds of running, for example 14.'); this.o.stamina = s; }
  /** What is underfoot. */
  surface: Surface = 'dirt';
  /** Aim down the sights: slower, steadier. Set by the weapons. */
  aiming = false;
  height = 1.78;
  readonly head = new Vector3(0, 1.62, 0);
  readonly chest = new Vector3(0, 1.25, 0);
  /** Clothes of the two forearms one sees without a body. A new object means: change them. */
  wear = { sleeves: 'shirt', gloves: false };
  private g: Game;
  private mode: 'none' | 'walk' | 'drive' | 'fly' = 'none';
  /** What the game has said about jumping; null: nothing. Then keys and pads can, and a phone has no button for it. */
  leaps: boolean | null = null;
  private o = { speed: 1.75, run: 4.6, jump: true, stamina: 14, health: 100, mercy: 0, heals: 0, hits: 0 };
  private feet: { position: Vector3; velocity: Vector3; radius: number; height: number; lift?: number } = { position: this.position, velocity: this.velocity, radius: 0.27, height: 1.78 };
  private left = false;
  /** One list for all who play. */
  private readonly uses: { list: Usable[]; boarding: Map<Vehicle, Boarding> };
  get usables(): readonly Usable[] { return this.uses.list; }
  private grips = new WeakMap<Usable, Grip>();
  private stride = 0;
  private lens = 1;
  private manual = false;
  private since = 10;
  private focus: Usable | null = null;
  private leant = 0;
  private wish = 0;
  /** When the bullet struck that opened the time of mercy, and where it came from. */
  private struck = -1e9; private readonly shooter = new Vector3(NaN, 0, 0);
  private started = false;
  private assist = new AimAssist();
  private bare = false;
  /** What the aircraft he flies has: brakes, flaps, wheels that fold. */
  private fits = fittings(null);
  /** Where the throttle lever of an aircraft was when full power was asked for; null while it is not. */
  private lever: number | null = null;

  constructor(g: Game) { this.g = g; this.uses = (g as any).root?.uses ?? { list: [], boarding: new Map() }; if (this.sets.includes('shooter')) { this.o.mercy = 0.8; this.o.heals = 6; } }
  // ---------------------------------------------------------------------------------------------- one of several
  private get who(): Seat | null { return (this.g as any).seat ?? null; }
  get n(): number { return this.who?.n ?? 1; }
  get name(): string { return this.who?.name ?? 'Player'; }
  get color(): string { return this.who?.color ?? '#f6f4ee'; }
  get here(): boolean { return (this.who?.where ?? 'here') === 'here'; }
  get out(): boolean { return (this.who?.out ?? null) !== null; }
  get gone(): boolean { return !!this.who?.gone; }
  get input(): Game['input'] { return this.link?.his?.(this, 'input') ?? this.g.input; }
  get cam(): Game['cam'] { return this.link?.his?.(this, 'cam') ?? this.g.cam; }
  get ui(): Game['ui'] { return this.link?.his?.(this, 'ui') ?? this.g.ui; }
  get weapons(): Game['weapons'] { return this.g.weapons; }
  /** Others play as well, here or elsewhere; and all of them share one picture. */
  private get several(): boolean { return (this.g as any).several === true; }
  private get shares(): boolean { return this.several && !(this.g as any).apart; }
  /** Somebody else films him: one crew all of them, or, where each sits at a device of his own, everybody his. */
  private get outside(): boolean { return this.shares || (this.g as any).crews === true; }
  /** When he last looked for himself in a picture he shares: then his name stands over him for a moment (ui/marks.ts). @internal */
  sought = -99;
  /** What the others see of him, and what bullets and cars meet: his body, or the figure that stands in for it. */
  get figure(): Person | null { return this.person ?? this.double; }

  /** The ready-made controls of this game: one set, or one to walk and one to sit. */
  private get sets(): readonly Genre[] { const c = (this.g as any).spec?.controls; return c ? setsOf(c) : []; }
  get alive(): boolean { return this.health > 0; }
  /** Little is left of him. */
  get weak(): boolean { return this.alive && this.health <= this.o.health * 0.35; }
  get speed(): number { return this.vehicle ? Math.abs(this.vehicle.speed) : Math.hypot(this.velocity.x, this.velocity.z); }

  /** What a later call does not name stays as it was: whoever gets out of a car keeps wounds, pace and clothes. */
  walk(opts: NonNullable<Parameters<PlayerPart['walk']>[0]> = {}): void {
    const v = options('player.walk', opts, { at: ['point', [0, 0]], facing: ['number|point', 0], as: 'string|array?', name: 'string?', voice: 'string?', health: 'positive?', speed: 'positive?', run: 'positive?', jump: 'boolean?', stamina: 'positive?', mercy: 'number?', heals: 'number?', hits: 'positive?', sleeves: 'string?', gloves: 'boolean?' }), o = this.o;
    const dressed = v.as !== undefined || (!this.outside && !!this.person); // a body that he has only because others see him is none the game has chosen
    this.need(['move', 'look'], 'player.walk', FEET); v.as = this.told ? undefined : this.figureOf(v.as);
    for (const k of ['mercy', 'heals']) if (v[k] < 0) fail('player.walk', `"${k}" is ${v[k]}`, 'give seconds, or 0 for none.');
    if (v.sleeves !== undefined) sleevesOf(v.sleeves, 'player.walk');
    if ((v.sleeves !== undefined || v.gloves) && dressed) fail('player.walk', 'sleeves and gloves are for a player without a body', 'leave them out: a body comes in its own clothes. Choose another with ./gecam find <words> --kind person.');
    if (v.health !== undefined && this.who && this.who.out !== null) (this.g as any).root.back(this); // he was out, and gets another life
    if (v.hits !== undefined && !Number.isInteger(v.hits)) fail('player.walk', `"hits" is ${v.hits}`, 'give a whole number: 2 = the second bullet is the last.');
    if (v.jump !== undefined) this.leaps = v.jump;
    for (const k of ['speed', 'run', 'jump', 'stamina', 'health', 'mercy', 'heals', 'hits'] as const) if (v[k] !== undefined) (o as any)[k] = v[k];
    if (v.hits !== undefined && v.heals === undefined) o.heals = 0; // whoever counts hits does not want them healed behind his back
    o.run = Math.max(o.run, o.speed); if (v.health !== undefined || !this.started) this.health = o.health;
    if ((v.sleeves ?? this.wear.sleeves) !== this.wear.sleeves || (v.gloves ?? this.wear.gloves) !== this.wear.gloves) this.wear = { sleeves: v.sleeves ?? this.wear.sleeves, gloves: v.gloves ?? this.wear.gloves };
    if (this.several && v.name) this.who!.called(v.name);
    const left = this.vehicle, his = !!left && (this.g.cam as any).holder?.on === left.mount('driver');
    this.lets(null); this.mode = 'walk'; this.sit(null); this.vehicle = null; this.started = true; this.hands('foot'); this.tether = null;
    this.warp(v.at, v.facing);
    const was = this.person as { id: string; name: string; voice: string } | null, same = v.as !== undefined && was?.id === v.as; // the same body put somewhere else keeps its name and voice as well
    if (v.as) { this.person?.remove(); this.person = this.g.people.add(v.as, { at: [this.position.x, this.position.y, this.position.z], facing: this.heading, name: v.name ?? (same ? was!.name : this.several ? this.name : 'you'), voice: v.voice ?? (same ? was!.voice : undefined) }); this.bare = false; }
    else if (was) { was.name = v.name ?? was.name; was.voice = v.voice ?? was.voice; } else if (v.name !== undefined || v.voice !== undefined) fail('player.walk', 'a name and a voice belong to a body', "give him one: g.player.walk({ as: 'man_checked_shirt', name: 'Dale', voice: 'man_gravel' }).");
    if (this.several) this.together(opts);
    if (!(this.g.cam as any).holder) if (this.outside) this.g.cam.film((this.shares ? this.g.players : this) as unknown as Target[], { style: 'documentary' }); else this.g.cam.held(this.person ? 'chest' : 'hand');
    else if (his) { const cam = this.g.cam as any, how = this.before.get(left!)?.how ?? (this.person ? 'chest' : 'hand'); cam.cut(() => cam.held(how)); } // he has looked out of its window: now he holds it in his hand again
  }
  /** Which figure of a list is his. On a screen everybody shares nobody can do without one: then it is one of those the game has anyway. */
  private figureOf(as: unknown): string | undefined {
    const all = as === undefined ? null : ([as].flat() as unknown[]); if (all && (!all.length || all.some((x) => typeof x !== 'string'))) fail('player.walk', `"as" is ${JSON.stringify(as)}`, "name a figure of the library, or one for each player: as: ['police_patrol', 'police_vest'].");
    return all ? (all[(this.n - 1) % all.length] as string) : this.outside && !this.person ? this.stranger() : undefined;
  }
  /** Somebody of the library whom the game has loaded, for whoever needs a figure and was given none: each of the players another one, as long as there are enough. */
  private stranger(): string {
    const all = (this.g.people as unknown as { ordinary(): string[] }).ordinary(); if (!all.length) fail('player.walk', `${this.name} needs a body, because others see him`, "name one for each player: g.player.walk({ as: ['man_denim_jacket', 'woman_brown_jacket'] }).");
    return all[(this.n - 1) % all.length]!;
  }
  /** Whoever has no body of his own gets a figure for the others; in a car he had none. */
  private stands({ x, y, z }: Vector3): void { if (this.several && !this.told && !this.person && !this.double) this.double = this.g.people.add(this.stranger(), { at: [x, y, z], facing: this.heading, name: this.name }); }
  /** Among several: whoever has no body of his own gets a figure for the others, and the first one brings along everybody who has not been put anywhere yet. */
  private together(opts: NonNullable<Parameters<PlayerPart['walk']>[0]>): void {
    if (this.told) return; const g = this.g, all = playersOf(g); if (this.person) { this.double?.remove(); this.double = null; } else this.stands(this.position);
    if (this.n > 1) return; const { name, voice, ...rest } = opts, taken = (x: number, y: number, z: number): boolean => all.some((p) => p.started && Math.hypot(p.position.x - x, p.position.z - z) < 0.75 && Math.abs(p.position.y - y) < 1.5) || (g.people.all as readonly Person[]).some((p) => Math.hypot(p.position.x - x, p.position.z - z) < 0.55 && Math.abs(p.position.y - y) < 1.5);
    for (const p of g.players as readonly Player[]) if (!p.started && !p.vehicle) { const at = beside(g, g.world as World, this.position, this.heading, taken); (g as any).as(p, () => p.walk({ ...rest, at: [at.x, at.y, at.z], facing: this.heading })); }
  }
  drive(car: Vehicle, opts: { gears?: 'automatic' | 'manual' } = {}): void {
    if (!car?.controls) fail('player.drive', 'that is not a vehicle', "pass what g.vehicles.add('sedan_us', { at: [0, 0] }) returned.");
    this.manual = options('player.drive', opts, { gears: ['automatic|manual', 'automatic'] }).gears === 'manual';
    this.need(['steer', 'throttle', 'brake'], 'player.drive', ['drive']); this.vacant(car, 'player.drive');
    this.lets(car); car.driver = null; if (afloat(car)) (car as unknown as { parked: boolean }).parked = false; /* whoever takes the wheel has started it */ this.crossing = null; /* in the middle of a climb: that is over, or he would hang at that rail and steer nothing */ this.vehicle = car; this.mode = 'drive'; this.sit(car); this.hands('car'); if (this.manual && !this.g.auto) car.controls.gear = Math.max(1, car.gear); // or it would shift by itself until he has done so once; a bot that knows no lever may leave it to the car
    this.turns(car);
  }
  fly(plane: Vehicle): void {
    if (!plane?.controls) fail('player.fly', 'that is not an aircraft', "pass what g.vehicles.add('bush_plane', { at: [0, 0] }) returned.");
    this.need(['stick', 'throttle', 'rudder'], 'player.fly', ['fly']); this.vacant(plane, 'player.fly');
    this.lets(plane); plane.driver = null; this.crossing = null; this.vehicle = plane; this.mode = 'fly'; this.lever = null; this.fits = fittings(plane); this.sit(plane); this.hands('plane');
    this.turns(plane);
  }
  /** Two at one wheel both steer: whoever plays besides the first needs a vehicle of his own. */
  private vacant(v: Vehicle, where: string): void { const by = driverOf(this.g, v); if (by && by !== this) fail(where, `${by.name} drives it already`, 'give each player one of his own: g.players.forEach((p, i) => p.drive(cars[i])).'); }
  /** The buttons this needs, or how the game gets them. `kinds` are the ready-made sets that have them. */
  private need(actions: string[], where: string, kinds: readonly Genre[]): void {
    const have = this.g.input.actionNames(), a = actions.find((x) => !have.includes(x)), { sets } = this; if (!a) return;
    if (watched(sets[0])) fail(where, "nobody plays a scene with controls: 'none'", `leave this out: whoever is seen in it comes from g.people.add(), and whoever drives by himself is a vehicle's driver. If somebody is to play after all, give him controls: ${kinds.map((k) => `'${k}'`).join(' or ')}.`);
    const others = kinds.length > 1 ? ` (or ${kinds.slice(1).map((k) => `'${k}'`).join(', ')} in its place)` : '', kind = (g: Genre): boolean => (FEET as readonly Genre[]).includes(g) === (FEET as readonly Genre[]).includes(kinds[0]);
    fail(where, `the game has no "${a}" action`, sets.some((s) => kinds.includes(s)) ? `it was taken out of the controls: leave it in, or give it another place under actions.` : sets.length === 1 && !kind(sets[0]) ? `write controls: ['${sets[0]}', '${kinds[0]}']${others} in game({ ... }): one set to walk and one to sit, and this call changes over from one to the other.`
      : sets.length > 1 ? `write controls: ['${sets.find((s) => !kind(s))}', '${kinds[0]}']: a game has one set to walk and one to sit, and this one has ${sets.map((s) => `'${s}'`).join(' and ')}.` : `set controls: ${kinds.map((k) => `'${k}'`).join(' or ')} in game({ ... }), or add the action under actions.`);
  }
  /** In a game with two sets of controls the hands change over with the body. What is held down at that moment means nothing in the other set. */
  private hands(mode: Mode): void { this.stood = 0; if (this.sets.length > 1) { this.g.input.setMode(mode); this.crouching = false; } }
  /** From the wheel of a boat, on foot or straight into something else: his hands come off it, and its engine idles. */
  private lets(next: Vehicle | null): void { if (afloat(this.vehicle) && this.vehicle !== next) (this.vehicle as unknown as { leave(): void }).leave(); }
  /** A body of his own goes along into the seat, and out of it. */
  private sit(v: Vehicle | null): void {
    const p = this.person as (Person & { riding: Object3D | null }) | null, me = this.figure; if (!v && me && afloat(this.vehicle)) me.object.visible = true; if (afloat(v)) { if (p?.riding) void (p as any).ride(null); this.stands(v.helm); return; } // he stands at the wheel of a boat (`helms`), and everybody sees him there
    if (v && this.double && !this.told) { this.double.remove(); this.double = null; } // in a car the others see whoever comes with it at the wheel
    if (!p || (v && !p.alive)) return;
    if (v) { // first to the car, then into it: a cameraman who comes in the same moment begins where the body is
      (p as unknown as Puppet).drive?.({ position: v.position, heading: v.heading, pitch: 0, velocity: v.velocity, crouch: 0, grounded: true, aiming: false }, 1 / 60); (p as any).ride(v, 'driver');
    } else if (p.riding) { (p as any).ride(null); p.object.visible = true; }
  }
  private get boarding(): Map<Vehicle, Boarding> { return this.uses.boarding; }
  private before = new Map<Vehicle, Before>();
  /** Seconds the vehicle has stood, and whether the way out is on offer. */
  private stood = 0;
  /** Seconds for which the way out comes first, since he has used something from the seat: or whoever has something at hand there that can be used again and again would never get out. */
  private outFirst = 0;
  /** He has pulled the handbrake because he cannot drive. */
  private parks = false;
  private leaving: string | null = null;
  boards(v: Vehicle, opts: { in?: string; out?: string | null; when?: () => boolean; views?: readonly any[]; gears?: 'automatic' | 'manual' } = {}): { remove(): void } {
    for (const [q, old] of this.boarding) if ((q as unknown as { gone?: boolean }).gone) { old.door.remove(); this.boarding.delete(q); this.before.delete(q); } /* of those that have been taken away since nothing stays behind */
    if (!v?.controls) fail('player.boards', 'that is not a vehicle', "pass what g.vehicles.add('police_us', { at: [6, 20] }) returned.");
    const o = options('player.boards', opts.out === null ? { ...opts, out: undefined } : opts, { in: ['string', afloat(v) ? 'Take the wheel' : 'Get in'], out: ['string', afloat(v) ? 'Let go of the wheel' : 'Get out'], when: 'function?', views: 'array?', gears: ['automatic|manual', 'automatic'] }), plane = 'flight' in v;
    this.need(['move', 'look', 'interact'], 'player.boards', FEET); this.need(plane ? ['stick', 'throttle', 'rudder'] : ['steer', 'throttle', 'brake'], 'player.boards', [plane ? 'fly' : 'drive']);
    const taken = (): boolean => { const by = driverOf(this.g, v); return !!by && by.alive && !by.out; }; // whoever is dead or out keeps nobody from it
    const free = (who: PlayerPart): boolean => !who.vehicle && !(v as any).gone && !v.driver && !taken() && !(v as { skipper?: Person | null }).skipper && !v.wrecked && (afloat(v) || Math.abs(v.speed) < 1.2) && (!o.when || !!o.when()), had = this.boarding.get(v); had?.door.remove(); // called again: other words for the same door
    const b: Boarding = { v, door: this.usable(v.mount('driver'), { label: o.in, reach: 2.4, use: (who) => (who as Player).enter(b), when: free }), out: opts.out === null ? null : o.out, views: o.views ?? null, gears: o.gears }; this.boarding.set(v, b); tells(this.g, 'boards', v, { out: b.out, views: b.views, gears: b.gears });
    if (b.views && this.vehicle === v && this.own(v)) this.seat(v); // he sits in it already
    return { remove: () => { b.door.remove(); if (this.boarding.get(v) === b) { this.boarding.delete(v); tells(this.g, 'boards', v, null); } } };
  }
  /** The copy that decides has opened this vehicle to whoever plays, or closed it: the way out of it. The door itself has come as a thing to use. @internal */
  opened(v: Vehicle, o: { readonly out: string | null; readonly views: readonly any[] | null; readonly gears: 'automatic' | 'manual' } | null): void {
    if (!o) { this.boarding.delete(v); return; } this.boarding.set(v, { v, door: { remove() {} }, out: o.out === null ? null : `${o.out}`, views: Array.isArray(o.views) ? o.views : null, gears: o.gears === 'manual' ? 'manual' : 'automatic' }); if (o.views && this.vehicle === v && this.own(v)) this.seat(v);
  }
  /** Put into a seat by the game: the camera he has held while he walked goes along, as when he gets in himself; a cameraman goes on filming. */
  private turns(v: Vehicle): void { const cam = this.g.cam as any, h = cam.holder; this.pitch = 0; if (!h) this.seat(v); else if (this.carries(h) || h === this.seats) cam.cut(() => this.seat(v)); }
  /** The camera he has got with his last seat: from one into another it goes along as well. */
  private seats: unknown = null;
  /** What he sees from the seat: his own eyes, or the views the game has named for the camera button. */
  private seat(v: Vehicle): void {
    const cam = this.g.cam, views = this.boarding.get(v)?.views; if (views) cam.views(v, views); else if (!this.outside) cam.mount(v, 'driver');
    else cam.helicopter((this.shares ? this.g.players : v) as unknown as Target[], 'flight' in v ? { height: 60, distance: 160 } : { height: 34, distance: 30 }); // who shares a picture sees his car from outside, together with the others
    this.seats = (cam as any).holder;
  }
  /** Into the seat. A camera of his own changes over with a cut; whoever else films goes on filming. Somebody who sits there dead, or is out, is pulled out of it, to where he who wants it has stood. */
  private enter(b: Boarding): void {
    const at = this.position.clone(), facing = this.heading, by = driverOf(this.g, b.v), cam = this.g.cam as any, h = cam.holder, own = !h || h.own === true;
    const go = (): void => { if (by && by !== this) (this.g as any).as(by, () => { by.stepOut(b, at, facing); this.g.log(`${this.name} pulls him out of the seat`); }); if ('flight' in b.v) this.fly(b.v); else this.drive(b.v, { gears: b.gears }); if (own) this.seat(b.v); };
    this.before.set(b.v, { film: own ? null : h, how: own ? (Object.keys(HOLDS) as HoldId[]).find((k) => HOLDS[k] === h?.motion?.spec) ?? 'hand' : this.before.get(b.v)?.how ?? 'hand' });
    if (own) cam.cut(go); else go();
    if (shuts(b.v)) (this.g.fx as any).sound('car_door_in', this.g.cam.position, { gain: 0.9 });
  }
  /** Out beside the driver's door, or wherever there is room; false when there is none. */
  private alight(b: Boarding): boolean {
    const p = this.exit(b.v); if (p) this.stepOut(b, p, b.v.heading); return !!p;
  }
  private stepOut(b: Boarding, p: Vector3, facing: number): void {
    const { v } = b, cam = this.g.cam as any, { film, how } = this.before.get(v) ?? { film: null, how: 'hand' as HoldId };
    const own = !this.out && !(film && cam.holder === film) && this.own(v), go = (): void => { this.walk({ at: [p.x, p.y, p.z], facing }); if (own) cam.held(how); if (!this.alive) { if (this.figure?.alive) this.figure.health = 0; if (own) cam.drop(); } }; if (own) cam.cut(go); else go(); ahead(v);
    if (shuts(v)) (this.g.fx as any).sound('car_door', v.position.clone().setY(p.y + 1), { gain: 0.9 });
  }
  /** In the seat, is the picture his own: in his hand, at his head, a view of the camera button? Whoever else films goes on: a cameraman, or the dashcam that sees him get out. Without a body there is nobody to film. */
  private own(v: Vehicle): boolean {
    const c = this.g.cam as any, h = c.holder; if (!h || h.own || !this.person) return true;
    return c.seats?.length > 1 ? !(h instanceof Operator) : h.on === v.mount('driver');
  }
  /** Free ground next to a vehicle where somebody can stand: the driver's side first, the other one, behind, in front. Never on the far side of a wall. */
  exit(v: Vehicle): Vector3 | null {
    if (afloat(v)) return v.helm;
    const W = this.g.world, seat = v.mount('driver').getWorldPosition(new Vector3()), h = v.heading * RAD, c = Math.cos(h), s = Math.sin(h), off = (seat.x - v.position.x) * c + (seat.z - v.position.z) * s, side = off > 0.05 ? 1 : -1, low = v.position.y, people = ((this.g as any).made?.get('people')?.all ?? []) as readonly Person[];
    const at = new Vector3(), d = new Vector3(), hit = (from: Vector3, x: number, y: number, z: number, far: number, ignore?: unknown[]): boolean => !!W.ray(from, d.set(x, y, z), far, { people: false, ignore });
    for (const [x, z] of [[1.25, 0], [1.6, 0.7], [1.3, 1.3], [-1.25, 0], [-1.6, 0.7], [2.2, 0], [-2.2, 0], [2.9, 1], [-2.9, 1], [0, 3.3], [1.4, 3.6], [0, -3.6], [-1.4, 3.6]]) {
      const out = side * (x < 0 ? x - 2 * Math.abs(off) : x), p = new Vector3(seat.x + c * out - s * z, 0, seat.z + s * out + c * z), g = W.ground(p.x, p.z, Math.max(seat.y, low + 1)) as { y: number; none?: true }; if (g.none || g.y > low + 1.1 || g.y < low - 1.7) continue; p.y = g.y;
      if (people.some((q) => q !== this.figure && Math.hypot(q.position.x - p.x, q.position.z - p.z) < 0.55 && Math.abs(q.position.y - p.y) < 1.5)) continue;
      if (hit(at.set(p.x, p.y + 0.3, p.z), 0, 1, 0, 1.5) || [0.35, 1.1, 1.6].some((y) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => hit(at.set(p.x, p.y + y, p.z), Math.sin(k * 0.785), 0, Math.cos(k * 0.785), 0.33)))) continue;
      at.copy(seat); const far = at.distanceTo(p.clone().setY(p.y + 1.1)); if (hit(at, p.x - seat.x, p.y + 1.1 - seat.y, p.z - seat.z, far, [v, v.object])) continue;
      if ((W as unknown as { roomy(p: Vector3): boolean }).roomy(p)) return p;
    }
    // In deep water: out of the window on his side, and up to the air; on the other side, behind it or before it where a quay is in the way.
    const seas = (((this.g as any).root ?? this.g).seas ?? []) as Iterable<Pool>, long = ((v as unknown as { half?: readonly number[] }).half?.[2] ?? 2.6) + 0.8, other = 1.35 + 2 * Math.abs(off), { x: X, z: Z } = v.position;
    for (const sea of seas) for (const [x, z] of [[seat.x + c * side * 1.35, seat.z + s * side * 1.35], [seat.x - c * side * other, seat.z - s * side * other], [X - s * long, Z + c * long], [X + s * long, Z - c * long]] as const) {
      if (!sea.covers(x, z)) continue; const y = sea.height(x, z), g = W.ground(x, z, y) as { y: number; none?: true }; if (y <= seat.y - 0.9 || (!g.none && y - g.y <= 1.4)) continue;
      const up = y - 0.25 - seat.y; if (!hit(at.copy(seat), x - seat.x, up, z - seat.z, Math.hypot(x - seat.x, up, z - seat.z) + 0.35, [v, v.object])) return new Vector3(x, y - 1.45, z);
    }
    return null;
  }
  /** At the wheel, once it stands: "Get out". A press that came just before it stood counts. A car may lie on its roof for that, an aircraft has to be down. */
  private wayOut(b: Boarding, key: string, tapped = false): void {
    const i = this.g.input as any; if (!this.stood || b.out === null) return;
    if (this.stood > 0.7 && !tapped && !(i.value('throttle') > 0.1 && this.mode === 'drive')) { this.leaving = b.out; (this.g.ui as any).offer?.(key, b.out, undefined, true); }
    if (!i.consume(key, tapped ? 1 : 0.25)) return; if ((this.g as any).follows) { this.link!.ask('leave', this.n); return; }
    if (this.alight(b)) { this.g.log(`used: ${b.out}`); i.rumble({ strong: 0.15, weak: 0.3, seconds: 0.06 }); } else { this.g.log('no room to get out here'); (this.g.ui as any).tell?.('No room to get out here'); }
  }

  order(words?: string): readonly Person[] { return inNameOf(this.g, this, () => (this.g.people as unknown as { order(words?: string): readonly Person[] }).order(words)); }
  warp(at: Place, facing?: Facing): void {
    const to = this.g.world.point(at), near = (x: number, y: number, z: number): boolean => ((this.g as any).made?.get('people')?.all as readonly Person[] | undefined ?? []).some((p) => p !== this.figure && Math.hypot(p.position.x - x, p.position.z - z) < 0.6 && Math.abs(p.position.y - y) < 1);
    this.put(Array.isArray(at) && at.length === 2 ? footing(this.g, this.g.world as World, to, near) : to, facing); // [x, z] is the ground, not the roof of the car that is parked there
    this.warps.add(this.aboard([this.position.x, this.position.y, this.position.z], this.heading));
  }
  /** Places and a heading as other copies are told them: on the deck of a boat in the boat's own space, and its number as the last of them. By the time they hear of it it has gone on, and whoever was put on a fast one lay in the water behind it. */
  private aboard(places: readonly number[], h: number): number[] {
    const b = this.boats.find((q) => !q.gone && q.deck && q.holds(from.fromArray(places))), mm = (x: number): number => Math.round(x * 1000) / 1000; if (!b) return [...places, h, 0]; const o: number[] = []; for (let k = 0; k < places.length; k += 3) b.object.worldToLocal(from.fromArray(places, k)).toArray(o, k); return [...o.map(mm), mm(h - b.heading), b.deck];
  }
  /** Back from there; null: that boat is gone, and with it the place. */
  private ashore(s: readonly number[]): number[] | null {
    const n = s.at(-1)!, o = s.slice(0, -1), b = n ? this.boats.find((q) => q.deck === n) : null; if (!n) return o; if (!b) return null; for (let k = 0; k + 3 < o.length; k += 3) b.object.localToWorld(from.fromArray(o, k)).toArray(o, k); o[o.length - 1]! += b.heading; return o;
  }
  private get boats(): readonly Rail[] { return (this.g as any).made?.get('vehicles')?.boats ?? []; }
  /** How often he has been put somewhere: what is worn on the body, a lens on the chest, goes along at once. @internal */
  puts = 0;
  private put(at: Vector3 | [number, number, number], facing?: Facing): void {
    this.puts++; this.crossing = null; // on his way over a rail no longer
    if (Array.isArray(at)) this.position.set(...at); else this.position.copy(at);
    this.velocity.set(0, 0, 0);
    if (facing !== undefined) this.heading = this.g.world.heading(facing, this.position);
    const body = this.figure; if (body) { body.position.copy(this.position); body.heading = this.heading; (body as any).moved(); } // whoever films him must find him there at once, and turned: his own lens as well
    this.locate();
  }

  get lean(): number { return this.leant; }
  set lean(x: number) { if (!Number.isFinite(x)) fail('player.lean', `the lean is ${x}`, 'give -1 (left) to 1 (right), 0 to stand straight.'); this.wish = clamp(x, -1, 1); }
  /** Bends the upper body to a side as far as walls and cars allow. The feet stay where they are. */
  private bend(to: number, dt: number): void {
    const side = Math.sign(to || this.leant); if (!side) return;
    const most = this.beside(side); this.leant += (side * Math.min(Math.abs(to), most) - this.leant) * (1 - Math.exp(-dt * 12));
    if (this.leant * side > most) this.leant = side * most; // a wall that comes nearer pushes him back
    if (!to && Math.abs(this.leant) < 0.003) this.leant = 0;
  }
  /** Share of the way out that is free on this side: head and shoulder, where the body stands and a little ahead of it. */
  private beside(side: number): number {
    const h = this.heading * RAD, s = Math.sin(h), c = Math.cos(h), p = this.position; let free = 1; way.set(c * side, 0, s * side);
    for (const y of this.crouching ? [1, 0.72] : [1.6, 1.2]) for (const ahead of [0, 0.2]) { const hit = this.g.world.ray(from.set(p.x + s * ahead, p.y + y, p.z - c * ahead), way, LEAN.out + 0.2, { people: false }); if (hit) free = Math.min(free, Math.max(0, (hit.distance - 0.2) / LEAN.out)); }
    return free;
  }
  /** Keeps `head` and `chest` where they are now. Both go out as far as the lens: whoever can see him round a corner can also be shot at. */
  private locate(): void {
    const p = this.position, h = this.heading * RAD, c = Math.cos(h), s = Math.sin(h), tall = this.height / 1.78, L = this.leant * LEAN.out, [up, mid] = this.vehicle ? [1.1, 0.9] : this.crouching ? [1.05, 0.75] : [1.62 * tall, 1.25 * tall];
    this.head.set(p.x + c * L, p.y + up - 0.05 * this.leant * this.leant, p.z + s * L); this.chest.set(p.x + c * L, p.y + mid, p.z + s * L);
  }

  usable(what: Object3D | Person | Place, opts: Parameters<PlayerPart['usable']>[1]): { remove(): void } {
    const v = options('player.usable', opts as object, { label: 'string', use: 'function', reach: ['positive', 2.1], hold: ['number', 0], when: 'function?', weak: ['boolean', false], gaze: ['number', 0], for: 'any?' });
    const u: Usable = { what: Array.isArray(what) ? this.g.world.point(what) : (what as any), label: v.label, use: v.use, reach: v.reach, hold: v.hold, when: v.when ?? null, weak: v.weak, gaze: Math.min(0.999, v.gaze), for: v.for ?? null }, { uses } = this;
    if (!u.what) fail('player.usable', 'there is nothing to use', 'pass an object, a person or a place first.'); if (u.for && !playersOf(this.g).includes(u.for as Player)) fail('player.usable', '`for` is none of the players', 'for: g.players[1], or leave it out: then it is there for everybody.');
    uses.list.push(u); numbered(this.g, 'use', u);
    return { remove: () => { uses.list = uses.list.filter((x) => x !== u); goneFrom(this.g, u); } };
  }
  private grip(u: Usable): Grip { let q = this.grips.get(u); if (!q) this.grips.set(u, (q = { held: 0 })); return q; }
  /** How far he has got with something that is to be held, 0 to 1; `on`: another hold has begun where the last one ended, seconds ago. For cuffs. @internal */
  progress(u: Usable, on?: number): number { const q = this.grip(u); if (on !== undefined) q.held = on; return u.hold > 0 ? q.held / u.hold : 0; }
  /** Is that what his prompt is about? @internal */
  at(u: Usable): boolean { return this.focus === u; }
  looking(max = 3): Hit | null {
    const dir = new Vector3(0, 0, -1).applyQuaternion(this.g.cam.quaternion), own = this.figure;
    return this.g.world.ray(this.g.cam.position, dir, max, { ignore: own ? [own, own.object] : [] });
  }
  /** A bullet. Shortly after one has hit, the next ones do a fifth: a burst from round a corner frightens before it kills. All pellets of one shot count as one: they come in the same step and from the same muzzle. Two who hit him in the same step are two. */
  shot(damage: number, from?: Vector3): void {
    const { o, shooter } = this, since = this.g.time - this.struck, same = since <= 0 && (from ? !(shooter.distanceToSquared(from) > 1e-4) : Number.isNaN(shooter.x));
    if (o.hits) { if (same || since < o.mercy) return; damage = o.health / o.hits + 1e-6; } // every bullet the same; the pellets of one shot are one hit
    if (!same) { if (since < o.mercy) damage *= 0.2; else { this.struck = this.g.time; if (from) shooter.copy(from); else shooter.x = NaN; } }
    this.hurt(damage, from);
  }
  /** How much of what hits him counts: the dev mode turns it. */
  harm = 1;
  hurt(damage: number, from?: Vector3): void {
    damage *= this.harm;
    if (!this.alive || !(damage > 0) || this.g.cheat.safe || (this.g as any).follows) return; // the rules run on another copy: it says what became of him
    this.blows.add(from ? [damage, from.x, from.y, from.z] : [damage]); this.suffers(damage, from);
  }
  private suffers(damage: number, from?: Vector3): void {
    this.health = Math.max(0, this.health - damage);
    this.fear = Math.min(1, this.fear + 0.3 + damage / 120);
    this.since = 0;
    this.g.cam.shake(0.5 + damage / 30);
    this.g.input.rumble({ strong: Math.min(1, 0.4 + damage / 50), weak: 0.5, seconds: 0.25 });
    if (from) { const back = this.position.clone().sub(from).setY(0).normalize().multiplyScalar(Math.min(3, damage / 12)); this.velocity.add(back); }
    if (!this.alive) { this.g.log('player died'); const f = this.figure; f?.hit(1e6, from, this.vehicle ? f.joint('chest').getWorldPosition(new Vector3()) : undefined); /* at the wheel he slumps in his seat */ this.g.cam.shake(2.5); if (this.mode === 'walk' && this.carries((this.g.cam as any).holder)) this.g.cam.drop(); }
  }

  /** His copy of the run is gone, and he with it: nobody stands there any more whom one could see, hunt or hit, and what he drove rolls to a stand. @internal */
  vanish(): void {
    const { vehicle } = this, eye = this.g.engine.eye; this.health = 0; this.velocity.set(0, 0, 0); this.torch.on = false; if (this.figure) this.figure.object.visible = false; if (this.far) eye.position.set(0, 1e5, 0);
    this.vehicle = null; if (vehicle && 'leave' in vehicle) (vehicle as unknown as { leave(): void }).leave(); this.mode = 'none';
  }

  // ---------------------------------------------------------------------------------------------- on another copy of the run (core/link.ts)
  /** Does he sit at another machine? His own copy says where he is; here nobody walks or steers for him. */
  get far(): boolean { return this.who?.where === 'net'; }
  private get link(): Link | null { return (this.g as any).link ?? null; }
  /**
   * What only he knows, said by his own copy many times a second: feet and speed, heading, pitch, how far he leans; grounded 1, low 2, aims 4, torch on 8; shots he has fired; how often he was put
   * somewhere; where the zoom of his camera stands, in doublings from half the machine's own. In a vehicle that is told by itself, and here is only where he looks.
   */
  static readonly SHAPE: Shape = SHAPES.player;
  take(): number[] { const p = this.position, v = this.velocity; return [p.x, p.y, p.z, v.x, v.y, v.z, this.heading, this.pitch, this.leant, (this.grounded ? 1 : 0) | (this.crouching ? 2 : 0) | (this.aiming ? 4 : 0) | (this.torch.on ? 8 : 0), this.shots, this.warps.facts()[0], Math.max(0, Math.log2((this.g.cam as unknown as Cam).zoomed * 2))]; }
  give(n: readonly number[]): void {
    if (n[11] !== this.warps.facts()[0]) return; // said before he was put where he is now
    const f = n[9]!; if (!this.vehicle) { this.position.set(n[0]!, n[1]!, n[2]!); this.velocity.set(n[3]!, n[4]!, n[5]!); this.heading = n[6]!; } this.pitch = n[7]!; this.leant = n[8]!; this.grounded = !!(f & 1); this.crouching = !!(f & 2); this.aiming = !!(f & 4); this.torch.on = !!(f & 8); this.due += Math.max(0, Math.min(6, n[10]! - this.shots)); this.shots = n[10]!;
    if (n[12] !== undefined) (this.g.cam as unknown as Cam).stands(2 ** n[12] / 2); // what is in his picture is a matter of the rules, and only he turns that ring
  }
  /** Shots he has fired since the run began, counted by his hands; and those of a far one that have not been seen here yet. @internal */
  shots = 0; due = 0;
  /** What his hands have begun, one after the other (`DEEDS` in weapons.ts). @internal */
  readonly did = new Tally<string>();
  /** What he alone decides and changes seldom: what is in his hands; and how far he has got with something that is to be held down, for those who watch him do it. */
  facts() { const c = (this.g as any).made?.get('weapons')?.current as { id: string; rounds: number; spare: number } | null | undefined, u = this.focus, far = u && u.hold > 0 ? Math.round((this.grip(u).held / u.hold) * 10) / 10 : 0; return { holds: far > 0 ? ([this.things!.of(u!), far] as const) : null, hand: c ? [c.id, c.rounds, c.spare] as const : null, battery: Math.round(this.torch.battery * 50) / 50, did: this.did.facts(), eyes: (this.g.cam as unknown as { steered?: readonly [number, number, number] | null }).steered ?? null }; }
  /** What his page says of that, as far as it can be so. @internal */
  credible(f: any): ReturnType<Player['facts']> { const h = f?.hand, was = this.heardOf; return { hand: Array.isArray(h) && typeof h[0] === 'string' ? [h[0].slice(0, 60), whole(h[1], 0, 9999), whole(h[2], 0, 9999)] : null, battery: within(f?.battery, 0, 1, was?.battery ?? 1), holds: Array.isArray(f?.holds) ? [whole(f.holds[0], 0, 1e6), within(f.holds[1], 0, 0.95, 0)] : null, did: Array.isArray(f?.did) && Array.isArray(f.did[1]) ? [whole(f.did[0], 0, 1e6), f.did[1].filter((x: unknown) => (DEEDS as readonly unknown[]).includes(x)).slice(-4)] : was?.did ?? [0, []], eyes: Array.isArray(f?.eyes) ? [whole(f.eyes[0], 0, 9999), within(f.eyes[1], -180, 180, 0), within(f.eyes[2], -90, 90, 0)] as const : null }; }
  learn(f: ReturnType<Player['facts']>): void {
    const was = this.heardOf; this.heardOf = f; this.torch.battery = f.battery; const u = f.holds && this.things!.get<Usable>('use', f.holds[0]); if (this.focus && this.focus !== u) this.grip(this.focus).held = 0; this.focus = u || null; if (u && u.hold > 0) this.grip(u).held = f.holds![1] * u.hold; if (f.hand || was?.hand) (this.g.weapons as any).carries(f.hand); for (const what of this.did.learn(f.did)) (this.g.weapons as any).does(what); (this.g.cam as unknown as { steers?(v: readonly [number, number, number] | null): void }).steers?.(f.eyes);
  }
  private heardOf: ReturnType<Player['facts']> | null = null;
  /** What the rules have made of him, said by the copy that decides: to all others, his own included. */
  fate() { const s = this.who, t = this.things!; return { body: this.person ? t.of(this.person) : 0, double: this.double ? t.of(this.double) : 0, pace: [this.o.speed, this.o.run, this.o.jump ? 1 : 0, this.o.stamina, this.o.health, this.o.mercy, this.o.heals, this.o.hits, this.leaps] as const, health: Math.round(this.health * 100) / 100, frozen: this.frozen ? 1 : 0, swift: this.swift, tether: this.tether && { ...this.tether, ...(this.tether.line ? { line: this.aboard(this.tether.line, this.tether.from) } : {}) }, out: s?.out ?? null, glow: this.glow, rides: this.vehicle ? this.things!.of(this.vehicle) : 0, blows: this.blows.facts(), warps: this.warps.facts(), arms: this.arms.facts() }; }
  /** How the lamp on his camera flickers, and, where it is the rules' and not his own (`torch`), whether it is on and how bright: they may let it die. */
  private get glow(): readonly [flicker: number, on: number, level: number] { const l = (this.g.cam as unknown as { top?: { on: boolean; flicker: number; level: number } | null }).top; return !l ? [0, 0, 1] : [Math.round(l.flicker * 50) / 50, ...(this.torch.at === 'camera' ? [0, 1] as const : [l.on ? 1 : 0, Math.round(l.level * 50) / 50] as const)]; }
  private glowed = '0,0,1';
  accept(f: ReturnType<Player['fate']>): void {
    if (String(f.glow) !== this.glowed) { this.glowed = String(f.glow); const l = this.g.cam.lampObject; l.flicker = f.glow[0]; if (this.torch.at !== 'camera') { this.g.cam.lamp = f.glow[1] > 0; l.level = f.glow[2]; } }
    const { person } = this, body = (n: number, was: Person | null): Person | null => (n ? this.things!.get<Person>('person', n) ?? was : null); this.person = body(f.body, person); this.double = body(f.double, this.double); if (this.person !== person) { this.bare = false; /* the new one still has its head */ if (this.vehicle) this.sit(this.vehicle); } // made there, and here as anybody else: now it is his
    { const [speed, run, jump, stamina, health, mercy, heals, hits, leaps] = f.pace; Object.assign(this.o, { speed, run, jump: !!jump, stamina, health, mercy, heals, hits }); this.leaps = leaps; }
    this.swift = f.swift;
    this.frozen = !!f.frozen; const put = this.warps.learn(f.warps).map((q) => this.ashore(q)).filter((q) => q !== null), car = f.rides ? this.things!.get<Vehicle>('vehicle', f.rides) : null;
    if (car && car !== this.vehicle) { const b = this.boarding.get(car); if (b) this.enter(b); else if ('flight' in car) this.fly(car); else this.drive(car); } else if (!car && this.vehicle) { const last = this.warps.facts()[1].at(-1), at = put.pop() ?? (last && this.ashore(last)) ?? [this.position.x, this.position.y, this.position.z, this.heading], b = this.boarding.get(this.vehicle); if (b) this.stepOut(b, new Vector3(at[0], at[1], at[2]), at[3]!); else this.walk({ at: [at[0]!, at[1]!, at[2]!], facing: at[3] }); this.warps.learn(f.warps); }
    else for (const [x, y, z, h] of put) this.put([x!, y!, z!], h);
    const tied = f.tether?.n ?? 0; if (tied !== this.tiedBy) { this.tiedBy = tied; if (!f.tether?.stay && !f.tether?.line) this.loosened(); const L = f.tether?.line && this.ashore(f.tether.line); this.tether = f.tether && (L ? { ...f.tether, line: L.slice(0, -1), from: L.at(-1)! } : { ...f.tether, line: null }); } // last of all, for whoever gets out of something is free; and only what is new: a deck that moves takes it along here as it does there
    for (const a of this.arms.learn(f.arms)) { (this.g.weapons as any).give(...a); this.arms.learn(f.arms); }
    for (const [d, x, y, z] of this.blows.learn(f.blows)) if (this.alive) this.suffers(d!, x === undefined ? undefined : new Vector3(x, y, z)); this.health = f.health;
    if (f.out !== null && this.who && this.who.out === null) (this.g as any).root.out(this, f.out);
    else if (f.out === null && this.who && this.who.out !== null) (this.g as any).root.back(this);
  }
  private get things(): Things | null { return (this.g as any).things ?? null; }
  /** Here nothing is decided: bodies are made where it is, and come here with their number like everybody else's. */
  private get told(): boolean { return follows(this.g); }
  private readonly blows = new Tally<number[]>();
  private readonly warps = new Tally<number[]>();
  /** Guns and tools the game has handed out: `g.weapons.give` of his. @internal */
  readonly arms = new Tally<[string | null, { rounds?: number; spare?: number }?]>(24); // a whole kit in one moment
  /** Uses the thing with this number, for somebody on another copy, if he is near enough and it can be used. `late`: metres he may have walked on meanwhile. @internal */
  usesThing(n: number, late: number): boolean {
    const u = this.things?.get<Usable>('use', n), w = u?.what as any; if (!u || !this.alive || this.frozen || (u.for && u.for !== this) || (u.when && !u.when(this))) return false;
    const p = placeOf(w, new Vector3(), this.g.scene), leaf = u.weak ? w.userData?.leaf : undefined; if (!p || Math.min(Math.hypot(p.x - this.position.x, p.z - this.position.z), leaf ? toTheLeaf(leaf, this.position) : Infinity) > u.reach + late) return false; this.fire(u); return true;
  }
  /** Out of what he drives. @internal */
  leaves(): boolean { const b = this.vehicle && this.boarding.get(this.vehicle); if (!b || b.out === null || (!afloat(b.v) && Math.abs((b.v as any).speed) > 2.5) || !this.alight(b)) return false; this.g.log(`used: ${b.out}`); return true; }
  /** One step of somebody who sits at another machine: his body goes where he has been said to be. */
  private helms(boat: Vehicle & { readonly helm: Vector3; grasps?(m: Person | null, on: boolean): void }, dt: number): void { // at the wheel of a boat he stands on its deck, both hands on the wheel, whoever sees him
    this.position.copy(boat.helm); const me = this.figure as unknown as (Puppet & { object: Object3D }) | null; if (!me) return; me.drive({ position: this.position, heading: this.heading, pitch: 0, velocity: STANDS, crouch: 0, grounded: true, aiming: false }, dt); boat.grasps?.(me as unknown as Person, true);
    me.object.visible = this.far || !!(this.several && (this.g as any).apart) /* among several each lens leaves out its own (`unseen`) */ || this.g.cam.position.distanceTo(from.copy(this.position).setY(this.position.y + 1.62)) > 0.55;
  }
  private shown(dt: number): void {
    if (this.focus) { const q = this.grip(this.focus); q.held = Math.min(this.focus.hold * 0.99, q.held + dt); } // goes on between two words of his; that it is done he says himself
    this.mends(dt); this.fear = Math.max(0, this.fear - dt * 0.045); if (this.torch.at === 'camera') this.shines(); else if (this.torch.on || this.torch !== this.none) { this.hasTorch = true; void this.g.weapons; }
    if (this.vehicle) { this.leant = 0; this.position.copy(this.vehicle.position); this.heading = this.vehicle.heading; if (afloat(this.vehicle)) this.helms(this.vehicle, dt); else if (this.person) this.person.object.visible = true; }
    else if (this.mode === 'walk') {
      const h = this.heading * RAD, s = Math.sin(h), c = Math.cos(h), side = this.leant * 0.2, me = this.figure as any, v = this.speed; if (me?.body?.lean) me.body.lean[1] = -0.5 * this.leant;
      (me as Puppet | null)?.drive?.({ position: from.set(this.position.x + c * side, this.position.y, this.position.z + s * side), heading: this.heading, pitch: this.pitch, velocity: this.velocity, crouch: this.crouching ? 1 : 0, grounded: this.grounded, aiming: this.aiming }, dt);
      if (this.grounded && v > 0.4) { this.stride += v * dt; const len = 0.62 + 0.19 * v; if (this.stride > len) { this.stride -= len; this.surface = this.g.world.ground(this.position.x, this.position.z, this.position.y + 0.3).surface; this.g.sound.contact('step', this.surface, this.position, (this.crouching ? 0.25 : 0.4) + v * 0.11); } }
    }
    this.locate();
  }

  /** Wounds that heal by themselves, wherever he sits: on the copy that decides, as everything about his health. The others are told. */
  private mends(dt: number): void { this.since += dt; if (this.o.heals > 0 && !this.told && this.alive && this.since > this.o.heals && this.health < this.o.health) this.health = Math.min(this.o.health, this.health + (this.o.health / 5) * dt); }
  step(dt: number): void {
    if (this.far) { this.shown(dt); return; }
    if (this.spent) { const i = this.g.input as any; i.quiet = true; if (!i.has('interact') || !i.held('interact')) this.spent = false; i.quiet = false; } // one long press is one use, and he may let go of it anywhere, also in a scene that holds him still
    this.fear = Math.max(0, this.fear - dt * 0.045); this.mends(dt);
    if (this.torch.at === 'camera') this.onCamera(); else if (this.torch.on || this.torch !== this.none) { this.hasTorch = true; void this.g.weapons; } // that part makes the lamp and puts it into the hand
    if (this.torch.on && this.torch.drain > 0 && !this.g.cheat.endless) { this.torch.battery = Math.max(0, this.torch.battery - this.torch.drain * dt); if (!this.torch.battery) this.torch.on = false; }
    if (this.crossing) this.crosses(dt); else if (this.mode === 'walk') this.onFoot(dt);
    else if (this.vehicle) { this.leant = 0; this.atWheel(dt); }
    this.locate();
    // A lens on the forehead must not look at the inside of its own helmet. Where several pictures are taken here, only his own leaves it out (`through`).
    const bare = !!this.person && !((this.g.engine as any).panes?.length > 1) && this.alive && !this.vehicle && (this.g.cam as any).holder?.motion?.spec === HOLDS.head; if (bare !== this.bare) behead(this.person, (this.bare = bare));
    if (this.mode !== 'none' && !this.frozen && this.alive && !(this.g as { over?: unknown }).over) this.using(dt); else if (this.focus) { this.grip(this.focus).held = 0; this.focus = null; } // whom a scene holds still, or who falls, has let go of it
  }

  /** On a divided screen, before one of its cameras draws: a lens on his forehead must not look at the inside of his helmet, and all others see that he has a head. */
  through(view: unknown): void { if (!this.person) return; const off = view === this.g.engine.view && this.alive && !this.vehicle && (this.g.cam as any).holder?.motion?.spec === HOLDS.head; if (off !== this.bare) behead(this.person, (this.bare = off)); }
  /** What his own lens does not see, as long as he looks through it himself: the figure that stands for him among the others, and the body that sits where his eyes are. */
  unseen(view: unknown): (Object3D | null | undefined)[] {
    if (view !== this.g.engine.view) return []; const own = this.g.cam.position.distanceTo(this.vehicle ? this.position : this.head) < (this.vehicle ? 2.6 : 0.9); return !own ? [] : this.vehicle ? [(afloat(this.vehicle) ? this.figure : this.person)?.object] : [this.double?.object];
  }
  private tucked = 0;
  /** He has a body, and holds the camera himself, in his hand, on his shoulder. What is strapped to him goes along with him. */
  private films(): boolean { const h = (this.g.cam as any).holder; const how = h?.motion?.spec; return !!this.person && this.carries(h) && !!how && how !== HOLDS.head && how !== HOLDS.chest; }
  /** The small lamp on the camcorder: the same battery and the same button, but nothing in the hand. */
  private onCamera(): void {
    const t = this.torch, cam = this.g.cam as any, I = this.g.input as any;
    if (!this.frozen && this.alive && I.has('light') && I.consume('light', 0.15)) { if (t.on || t.battery > 0) t.on = !t.on; this.did.add('switch'); (this.g.fx as any).sound('torch_switch', cam.position, { gain: 0.5 }); }
    this.shines();
  }
  private shines(): void { const t = this.torch, cam = this.g.cam as any; if (cam.lamp !== t.on) cam.lamp = t.on; if (t.on) cam.lampObject.level = burns(Math.max(0.002, t.battery), this.g.time); }
  /**
   * Somebody else films the player on foot: a cameraman, a tripod, a camera on the wall. Then the stick means what it looks like in the picture
   * (up is away from the lens, and stays that way of the world for as long as the stick is pushed there), the body turns the way it walks, and looking about asks the cameraman to walk round. Whoever aims a weapon keeps the usual way, unless he shares the
   * picture with others: then his other stick says where he aims, as seen in the picture as well.
   */
  get filmed(): boolean {
    const h = (this.g.cam as any).holder; if (this.mode !== 'walk' || !this.person || !h || this.carries(h) || (!this.outside && (this.g.input as any).has('fire'))) return false;
    return h.own === false || !!h.orbit || !!h.attend || this.g.cam.position.distanceTo(this.position) > 2.2;
  }
  /** Is that camera in his own hand or strapped to him? One that another player carries films him from outside. */
  private carries(h: { own?: boolean; by?: PlayerPart | null } | null): boolean { return h?.own === true && (h.by ?? this) === this; }
  /** Heading of 'up' on the stick while somebody else films. */
  view = 0;
  /** Where his buttons send him, in metres a second, before anything that stands in his way has changed that: an open door asks for it. */
  readonly goes = { x: 0, z: 0 };
  private late = 0;
  /** Which way the stick has been pushed since 'up' was last read from the picture; what is up in the picture now; seconds since the last cut; when he last could walk. */
  private pushed: number | null = null; private picture = 0; private uncut = 9; private free = -9;
  /** By how many degrees his way may still turn with the picture, because he has turned it himself. */
  private follows = 0;
  private winded = false;
  /** Heading of what he has just used, until he walks on. */
  private turnTo: number | null = null;
  private fromOutside(m: { x: number; y: number }, look: { yaw: number; pitch: number }, dt: number): { x: number; y: number } {
    const eye = this.g.cam.position, from = Math.atan2(this.position.x - eye.x, -(this.position.z - eye.z)) / RAD, len = Math.min(1, Math.hypot(m.x, m.y)), push = Math.atan2(m.x, m.y) / RAD, holder = (this.g.cam as any).holder as Holder, i = this.g.input as any, sends = !!look.yaw && !!holder.orbit && !(this.outside && i.has('fire'));
    // A mouse that turns a head by so much sends a crew round by three times that: nobody aims with it, and half a turn has to fit on a desk. How long the lens is does not count either. An autopilot has nothing in its hands, on whatever machine it plays.
    const { auto } = this.g, turn = auto ? look.yaw : (look.yaw * (i.device === 'kbm' ? SWING : 1)) / (i.lookScale || 1); if (sends) holder.orbit!(-turn, this, !auto && i.device === 'pad' ? 0.5 : undefined);
    // Up is what it is in the picture when he begins to push, and stays that for as long as he pushes the same way: whoever films may walk round him, and he goes straight on. When he pushes
    // another way he has looked at the picture again; but for a moment after a cut he still thinks of the one before. Whoever turns the picture himself
    // steers with it: his way turns to where up will be when the crew stands where it has agreed to go, also when that is less than he has asked for: nobody walks as fast as a stick turns, and there
    // are walls. Twice what he has asked for is enough for that and for what they have walked round him before; and a mouse that was only touched changes nothing.
    // What he asked for before a cut belongs to the picture before it.
    this.uncut = Math.abs(around(from - this.picture)) > 40 ? 0 : this.uncut + dt; this.picture = from; const up = around(from + (holder.due?.() ?? 0) / RAD); this.follows = this.uncut && holder.due?.(this) != null ? this.follows + (sends ? (2 * Math.abs(turn)) / RAD : 0) : 0;
    if (this.g.time - this.free > 0.3) this.pushed = null; this.free = this.g.time; // a scene in which he stood still has shown him where he is
    if (len <= 0.15 || this.pushed === null) { this.view = up; this.pushed = len <= 0.15 ? null : push; }
    else { const by = Math.max(-this.follows, Math.min(this.follows, around(up - this.view))); this.view = around(this.view + by); this.follows -= Math.abs(by); if (Math.abs(around(push - this.pushed)) > 35) { if (this.uncut > 1) this.view = up; this.pushed = push; } }
    if (this.outside) { // he pushes a stick to see which one he is, or sets off again after a while
      if ((look.yaw || look.pitch) && !(this.g.input as any).has('fire')) this.sought = this.g.time; this.rested = len > 0.15 ? 0 : this.rested + dt; if (len > 0.15 && this.idle > 5) this.sought = this.g.time; this.idle = this.rested;
      if ((this.g.input as any).has('fire')) return this.aimed(m, look, len, dt);
    }
    this.pitch *= 1 - Math.min(1, dt * 5);
    if (len <= 0.12) { if (this.turnTo !== null) this.heading = (((this.heading + (((this.turnTo - this.heading + 540) % 360) - 180) * (1 - Math.exp(-dt * 7))) % 360) + 360) % 360; return { x: 0, y: 0 }; }
    this.turnTo = null; const want = around(this.view + push - this.heading); this.heading = (((this.heading + want * (1 - Math.exp(-dt * 9))) % 360) + 360) % 360;
    return { x: 0, y: len * Math.max(0.12, Math.cos(want * RAD)) };
  }
  private rested = 0; private idle = 0;
  /** Where the stick for aiming points, in the picture; how long ago it did. A mouse pushes it about. */
  private readonly sight = { x: 0, y: 0, since: 9 };
  /**
   * With a gun in a picture that several share: one stick walks, the other aims, both as seen in the picture. Without the second one he looks where he goes. Up and down his eyes find by
   * themselves, and somebody he nearly aims at he aims at.
   */
  private aimed(m: { x: number; y: number }, look: { yaw: number; pitch: number }, len: number, dt: number): { x: number; y: number } {
    const g = this.g, i = g.input as any, s = this.sight, face = (to: number, k: number): void => { this.heading = (((this.heading + (((to - this.heading + 540) % 360) - 180) * (1 - Math.exp(-dt * k))) % 360) + 360) % 360; };
    if (g.auto) { if (look.yaw || look.pitch) { this.heading = (((this.heading - look.yaw / RAD) % 360) + 360) % 360; this.pitch = clamp(this.pitch + look.pitch / RAD, -60, 60); } else if (len > 0.12) face(this.view + Math.atan2(m.x, m.y) / RAD, 10); } // a bot turns to what it aims at
    else {
      const x = -look.yaw, y = (look.pitch / 0.7) * (i.settings?.invertY ? -1 : 1), on = Math.hypot(x, y) > 1e-4; if (on) { const k = i.device === 'kbm' ? 5 : 40, a = i.device === 'kbm' ? 1 : 0; s.x = s.x * a + x * k; s.y = s.y * a + y * k; const l = Math.hypot(s.x, s.y); if (l > 1) { s.x /= l; s.y /= l; } s.since = 0; } else s.since += dt;
      const aims = s.since < (i.held('aim') || i.held('fire') ? 9 : 0.7) && Math.hypot(s.x, s.y) > 0.2; if (aims) face(this.picture + Math.atan2(s.x, s.y) / RAD, 16); else if (len > 0.12) face(this.view + Math.atan2(m.x, m.y) / RAD, 10);
      const foe = this.near(aims ? 11 : 16); if (foe) { if (aims || i.held('fire')) face(foe.heading, 9); this.pitch += (foe.pitch - this.pitch) * (1 - Math.exp(-dt * 12)); } else this.pitch *= 1 - Math.min(1, dt * 5);
    }
    if (len <= 0.12) return { x: 0, y: 0 }; const rel = (around(this.view + Math.atan2(m.x, m.y) / RAD - this.heading)) * RAD; return { x: Math.sin(rel) * len, y: Math.cos(rel) * len };
  }
  /** The enemy he nearly aims at: within so many degrees of where he looks, and nothing between. */
  private near(within: number): { heading: number; pitch: number } | null {
    const g = this.g, made = (g as any).made as Map<string, any>, eye = from.copy(this.head); if (!made.get('weapons')?.armed) return null; let best: { heading: number; pitch: number } | null = null, least = within;
    for (const p of this.foes(made)) {
      if (!p.alive || p === this.figure) continue; const at = p.joint('chest').getWorldPosition(new Vector3()), d = Math.hypot(at.x - eye.x, at.z - eye.z); if (d < 0.4 || d > 45) continue; const h = Math.atan2(at.x - eye.x, -(at.z - eye.z)) / RAD, off = Math.abs(around(h - this.heading)); if (off >= least) continue;
      if (!g.world.sees(eye.clone(), at, [p, p.object, this, this.figure, this.figure?.object])) continue; least = off; best = { heading: h, pitch: Math.atan2(at.y - eye.y, d) / RAD };
    }
    return best;
  }
  /** Does the floor decide where he is? @internal */
  get afoot(): boolean { return this.mode === 'walk' && !this.vehicle && !this.crossing && !this.swims; }
  /** In deep water: then no deck takes him along any more, however near it is. */
  private get swims(): boolean { const seas = (((this.g as any).root ?? this.g).seas ?? []) as Iterable<Pool>; for (const s of seas) if (s.swims(this)) return true; return false; }
  /** The floor he stands on has moved and takes him along (world/carry.ts): a deck, a lift. `turn`: degrees clockwise. @internal */
  carried(m: Matrix4, turn: number): void { this.position.applyMatrix4(m); this.heading = (((this.heading + turn) % 360) + 360) % 360; const me = this.figure as { carried?(m: Matrix4, turn: number): void } | null; me?.carried?.(m, turn); (this.g.cam as unknown as { holder?: { carried?(m: Matrix4): void } | null }).holder?.carried?.(m); if (this.tether) this.towed(this.tether, m, turn); }
  private wedged = 0;
  private unwedge(toward: number): void {
    const W = this.g.world, p = this.position, dirs = [...Array(12)].map((_, i) => toward + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 6), at = new Vector3(), d = new Vector3(), free = (q: Vector3, far: number, heights: number[]) => dirs.filter((a) => heights.every((h) => !W.ray(at.set(q.x, q.y + h, q.z), d.set(Math.sin(a), 0, -Math.cos(a)), far, { people: false }))).length;
    if ((W as unknown as { roomy(p: Vector3): boolean }).roomy(p)) return; // he only leans against a wall
    for (const far of [0.7, 1, 1.35, 1.7]) for (const a of dirs) {
      const q = new Vector3(p.x + Math.sin(a) * far, p.y, p.z - Math.cos(a) * far), g = W.ground(q.x, q.z, p.y + 0.5); if (g.none || Math.abs(g.y - p.y) > 0.45) continue; q.y = g.y;
      if (free(q, 0.34, [0.3, 1.1]) < 12 || !(W as unknown as { roomy(p: Vector3): boolean }).roomy(q) || !W.sees(at.set(p.x, p.y + 1.5, p.z).clone(), d.set(q.x, q.y + 1.5, q.z).clone())) continue;
      p.copy(q); this.velocity.set(0, 0, 0); this.g.log('climbed out from between the furniture'); return;
    }
  }
  /** Beside the rail of a boat: the way over it, from the water or a quay onto its deck, or ashore. It is there without the game having asked for it, or whoever falls in would never get out again. */
  private rail: Usable | null = null; private railed = 0;
  private atRail(): readonly Usable[] {
    const { list } = this.uses, { boats } = this, seas = (((this.g as any).root ?? this.g).seas ?? []) as Iterable<Pool> & { size?: number }; if ((!boats.length && !seas.size) || this.mode !== 'walk' || this.crossing) { this.rail = null; return list; }
    if (this.surface !== 'water') this.crest.y = -Infinity; const now = this.g.time; if (now < this.railed && this.railed - now < 0.2) return this.rail ? [...list, this.rail] : list; this.railed = now + 0.1; this.rail = null;
    let ahead = -Infinity; const s = Math.sin(this.heading * RAD), c = -Math.cos(this.heading * RAD), p = this.position; /* in a skiff between a ship and a jetty he means the one he looks at, or it would never be offered */
    for (const b of boats) { if (b.gone) continue; const q = b.over(p); if (!q) continue; const x = q.rail.x - p.x, z = q.rail.z - p.z, on = (x * s + z * c) / (Math.hypot(x, z) || 1); if (on <= ahead) continue; const top = this.passes(q); if (top !== null) { ahead = on; this.rail = { what: q.rail, label: q.aboard ? 'Climb aboard' : 'Step ashore', use: () => this.climbs(b.object, { ...q, top }), reach: 2.2, hold: 0, when: null, weak: true, gaze: 0, for: this }; } }
    if (!this.rail) for (const sea of seas) if (sea.swims(this)) { const q = this.edge(sea, boats); if (q) this.rail = { what: q.rail.clone().setY(Math.min(q.rail.y, this.position.y + 2)) /* of a ladder the rungs before his eyes */, label: 'Climb out', use: () => this.climbs(q.on, q), reach: 2.2, hold: 0, when: null, weak: true, gaze: 0, for: this }; } return this.rail ? [...list, this.rail] : list;
  }
  /** The highest the water has stood at him in the last few seconds. */
  private crest = { t: -9, y: -Infinity };
  /** Out of the water: something firm and level before him, the rim of a basin, a quay, a jetty, a rock, up to a metre and a bit above it. */
  private edge(sea: Pool, boats: readonly Rail[]): { on: Object3D; to: Vector3; rail: Vector3; top: number; aboard: boolean } | null {
    const W = this.g.world as any, p = this.position, wave = sea.height(p.x, p.z), now = this.g.time, from = new Vector3(), to = new Vector3(); if (wave >= this.crest.y || now - this.crest.t > 5 || now < this.crest.t) this.crest = { t: now, y: wave }; const y = Math.min(this.crest.y, wave + 1.2); // he waits for the next crest and reaches up from there: measured from the wave he is in, the offer would come and go with the swell
    for (const turn of [0, 35, -35, 70, -70]) {
      const a = (this.heading + turn) * RAD, s = Math.sin(a), c = -Math.cos(a);
      for (const far of [0.5, 0.75, 1, 1.3]) {
        const h = W.solidRay(from.set(p.x + s * far, y + 1.5, p.z + c * far), DOWN, 1.55 + Math.max(0, y - wave) /* down to the water he is in: a low edge is reached from every wave */) as { point: Vector3; normal: Vector3; object: Object3D } | null; if (!h || h.normal.y < 0.7 || sea.wet(to.copy(h.point).setY(h.point.y + 0.04))) continue; let boat = false; for (let o: Object3D | null = h.object; o; o = o.parent) if (boats.some((b) => b.object === o)) boat = true; if (boat) continue; // over its rail leads another way
        for (const more of [0.12, 0.35]) { to.set(h.point.x + s * more, h.point.y, h.point.z + c * more); const g = W.solidRay(from.copy(to).setY(to.y + 0.5), DOWN, 0.8) as { point: Vector3 } | null; const top = g && Math.abs(g.point.y - h.point.y) < 0.12 && W.roomy(to.copy(g.point)) ? this.passes({ to, rail: h.point }) : null; if (top !== null) return { on: h.object, to: to.clone(), rail: h.point.clone(), top, aboard: true }; } break;
      }
    }
    const q = (((this.g as any).root ?? this.g).swimming as { landing(at: Vector3, heading: number, y: number): { on: Object3D; to: Vector3; rail: Vector3 } | null } | undefined)?.landing(p, this.heading, y); const top = q ? this.passes(q) : null; return q && top !== null ? { ...q, top, aboard: true } : null; // up a ladder, over the rail of a jetty: as our people do it
  }
  /** Is there room for him all the way: up beside it, over its edge and on to where he comes to stand? A low edge behind a wall is none, nor the planks over his head. Says how high he has to get for it, null if there is none. */
  private passes({ to, rail }: { to: Vector3; rail: Vector3 }): number | null {
    const W = this.g.world as World, p = this.position, low = Math.max(rail.y, to.y), dx = to.x - p.x, dz = to.z - p.z, l = Math.hypot(dx, dz) || 1, a = new Vector3(), b = new Vector3(); let y = low; for (let k = -0.04; k < 0.22; k += 0.04) y = Math.max(y, W.solidRay(from.set(rail.x + (dx / l) * k, low + 0.95, rail.z + (dz / l) * k), DOWN, 0.95)?.point.y ?? low); /* on a bulwark there may be a railing, a hand's breadth further in and no thicker than a thumb */ if (![0, 0.35].some((off) => W.sees(a.set(p.x - (dx / l) * off, p.y + 0.9, p.z - (dz / l) * off), b.set(p.x - (dx / l) * off, Math.max(y + 1, p.y + 1.6), p.z - (dz / l) * off)))) return null; /* a fender or the flare of the bow he comes round */
    return [0.6, 1.1].every((up) => [0, 0.2, -0.2].some((s) => W.sees(a.set(p.x - (dz / l) * s, y + up, p.z + (dx / l) * s), b.set(to.x - (dz / l) * s, y + up, to.z + (dx / l) * s)))) ? y : null; // past a post or a lamp he gets, past a wall he does not
  }
  /** Going over it, in a second: up to the rail first, then across. On a deck the way goes along with the boat. */
  private crossing: { on: Object3D; from: Vector3; to: Vector3; land: Vector3 | null; high: number; t: number; wet: boolean } | null = null;
  private climbs(on: Object3D, q: { to: Vector3; rail: Vector3; top: number; aboard: boolean }): void {
    const wet = this.surface === 'water', local = (v: Vector3): Vector3 => on.worldToLocal(v.clone()); this.crossing = { on, from: local(this.position), to: local(q.to), land: q.aboard ? null : q.to.clone(), high: local(q.rail.clone().setY(q.top)).y + 0.05, t: 0, wet }; this.rail = null; this.crouching = false; if (wet) (this.g.fx as any).sound?.('step_water', this.position, { gain: 1, rate: 0.8 });
  }
  private crosses(dt: number): void {
    const c = this.crossing!, i = this.g.input as any; { let top: Object3D = c.on; while (top.parent) top = top.parent; if (top !== this.g.scene) { this.crossing = null; this.grounded = false; return; } } /* what he climbs onto is gone */ c.t = Math.min(1, c.t + dt / ((c.wet ? 1.15 : 0.75) + Math.max(0, c.high - c.from.y - 2.6) * 0.8 /* rung by rung */)); const k = c.t, ease = (x: number): number => { const q = clamp(x, 0, 1); return q * q * (3 - 2 * q); }, over = ease((k - 0.28) / 0.72), up = k < 0.55 ? ease(k / 0.55) : 1 - ease((k - 0.55) / 0.45), was = this.position.clone(), end = c.land ? c.on.worldToLocal(c.land.clone()) : c.to, y = k < 0.55 ? c.from.y + (c.high - c.from.y) * up : end.y + (c.high - end.y) * up;
    this.position.set(c.from.x + (end.x - c.from.x) * over, y, c.from.z + (end.z - c.from.z) * over); c.on.localToWorld(this.position); if (dt > 0) this.velocity.subVectors(this.position, was).divideScalar(dt); if (!this.filmed) { const l = i.look('look'); this.heading = (((this.heading - l.yaw / RAD) % 360) + 360) % 360; this.pitch = clamp(this.pitch + l.pitch / RAD, -82, 82); }
    const me = this.figure as unknown as Puppet | null; me?.drive?.({ position: this.position, heading: this.heading, pitch: this.pitch, velocity: this.velocity, crouch: 0.5 * Math.sin(Math.PI * k), grounded: true, aiming: false }, dt); if (k < 1 && this.alive) return;
    this.crossing = null; this.velocity.set(0, 0, 0); this.grounded = true; (this.g.fx as any).sound?.('land', this.position, { gain: 0.6 }); (this.g.cam as any).shake?.(0.25);
  }
  private onFoot(dt: number): void {
    const i = this.g.input as any, have = (n: string) => i.has(n), can = !this.frozen && this.alive;
    // A longer lens turns more slowly, so aiming through it stays possible.
    const zoom = this.g.engine.view.electronics.zoom;
    if (zoom !== this.lens) { this.lens = zoom; i.lookScale = 1 / Math.max(1, zoom); }
    const filmed = this.filmed, seen = can && filmed ? this.fromOutside(i.vector('move'), i.look('look'), dt) : null, m = seen ?? (can ? i.vector('move') : { x: 0, y: 0 }), l = can && !filmed ? this.helped(i.look('look'), m, dt) : { yaw: 0, pitch: 0 };
    const tie = this.tether, h0 = this.heading, t0 = this.pitch; this.heading = (((this.heading - l.yaw / RAD) % 360) + 360) % 360;
    this.pitch = clamp(this.pitch + l.pitch / RAD, -82, 82);
    if (tie?.turn && !filmed) { const was = around(h0 - tie.from); this.heading = (((tie.from + inside(was, was - l.yaw / RAD, tie.turn, dt * 240)) % 360) + 360) % 360; } if (tie?.tilt && !filmed) this.pitch = inside(t0, this.pitch, tie.tilt, dt * 240);
    const runKey = have('run') ? 'run' : have('sprint') ? 'sprint' : null, ducks = have('crouch') ? 'crouch' : have('steady') ? 'steady' : null;
    if (can && ducks) this.crouching = i.held(ducks) || (this.crouching && !tie?.stay && !this.headroom());
    const wantsRun = !!runKey && i.held(runKey) && m.y > 0.3 && !this.crouching && !this.aiming && !(this.winded = this.tired >= 1 || (this.winded && this.tired > 0.6));
    // Out of breath: slows down first, then needs a while.
    this.tired = this.g.cheat.endless ? 0 : clamp(this.tired + (wantsRun ? dt / this.o.stamina : -dt / (this.o.stamina * 0.7)), 0, 1.02);
    const top = this.swift * (this.crouching ? this.o.speed * 0.5 : wantsRun ? this.o.run * (1 - 0.35 * Math.max(0, this.tired - 0.6) / 0.4) : this.o.speed * (this.aiming ? 0.65 : 1) * (m.y < -0.2 ? 0.8 : 1) * (1 - 0.4 * Math.abs(this.leant)));
    const slow = { mud: 0.75, snow: 0.8, sand: 0.85, water: this.surface === 'water' && this.swims ? 0.42 : 0.6 }[this.surface as string] ?? 1, h = this.heading * RAD, s = Math.sin(h), c = Math.cos(h);
    let wx = (m.x * c + m.y * s) * top * slow, wz = (m.x * s - m.y * c) * top * slow; if (tie?.stay) wx = wz = 0; else if (tie?.line) [wx, wz] = this.along(tie.line, wx, wz); if (this.shares) [wx, wz] = (this.g as any).leash.hold(this, wx, wz); this.goes.x = wx; this.goes.z = wz; const grip = this.grounded ? (this.surface === 'ice' ? 1.2 : 11) : 1.2, k = 1 - Math.exp(-dt * grip);
    this.velocity.x += (wx - this.velocity.x) * k; this.velocity.z += (wz - this.velocity.z) * k;
    this.velocity.y -= 9.81 * dt;
    this.aloft = this.grounded ? 0 : this.aloft + dt; // a jump that comes a moment after the edge counts: the eye is behind the foot
    if (can && this.o.jump && have('jump') && (this.grounded || (this.aloft < 0.1 && this.velocity.y < 0)) && !this.crouching && !tie?.stay && !tie?.line) { i.quiet = !this.leaps; const hop = i.consume('jump', 0.12); i.quiet = false; if (hop) { this.velocity.y = 3.9; this.grounded = false; this.leapt = true; } }
    const floor = (this.g.world as World).carry?.under(this as never), deck = floor ? this.boats.find((b) => b.object === floor) ?? null /* not a raft or a lift of the game's own: its posts and edges are as they are for his usual size */ : null; this.feet.height = this.crouching ? 1.15 : this.height; this.feet.radius = deck ? 0.19 /* on a deck one goes sideways where it is narrow: between the console and the tube of an inflatable there are 42 cm, and a broad body is pressed into one of the two */ : 0.27; this.feet.lift = deck ? 0.42 /* and over the bench of a skiff */ : undefined;
    if (!filmed && !this.g.auto) this.stopShort(dt);
    const tied = !!tie && (tie.stay || !!tie.line), wish = tied ? 0 : Math.hypot(wx, wz), x0 = this.position.x, z0 = this.position.z, r = tied ? this.held(tie!, dt) : this.g.world.walk(this.feet, dt);
    this.grounded = r.grounded; this.surface = r.surface; if (r.grounded || !deck) this.leapt = false;
    if (deck && !this.leapt && !tied) deck.keeps?.(this.position, this.velocity, r.grounded); // over the low side of a skiff one gets by jumping, or with the button that is offered there, and not by walking about
    // Wedged between furniture: whoever pushes for a while and has no way out in any direction climbs over what is low enough.
    this.wedged = wish > 0.6 && Math.hypot(this.position.x - x0, this.position.z - z0) < 0.12 * dt ? this.wedged + dt : Math.max(0, this.wedged - dt * 3); if (this.wedged > 1.4) { this.wedged = 0; this.unwedge(Math.atan2(wx, -wz)); }
    this.bend(can && this.grounded && !wantsRun ? clamp((have('lean') ? i.value('lean') : 0) || this.wish, -1, 1) : 0, dt);
    if (r.fell > 3.2) { this.g.cam.shake(Math.min(3, r.fell / 4)); this.g.sound.contact('hit', r.surface, this.position, Math.min(1, r.fell / 9)); if (r.fell > 8) this.harms((r.fell - 8) * 14); }
    if (this.position.y < -200) fail('player', 'fell out of the world', 'there is no ground under the player: add some with g.place or g.world.add before g.player.walk, or start at another place.');
    const v = this.speed;
    if (this.grounded && v > 0.4) { this.stride += v * dt; const len = 0.62 + 0.19 * v; if (this.stride > len) { this.stride -= len; this.g.sound.contact('step', this.surface, this.position, (this.crouching ? 0.25 : 0.4) + v * 0.11); const e = (this.left = !this.left) ? -0.1 : 0.1; (this.g as any).fx?.tread?.(this.surface, { x: this.position.x + c * e, y: this.position.y, z: this.position.z + s * e }, this.heading); } }
    // A worn body bends at the waist and puts its weight on the outer leg.
    const me = this.figure as any, side = this.leant * 0.2; if (me?.body?.lean) me.body.lean[1] = -0.5 * this.leant;
    // Bent over he would have his own head and sleeves before the camera he holds, and before his torch: he sits further back on his heels.
    this.tucked += ((this.crouching && this.films() ? 0.4 : 0) - this.tucked) * Math.min(1, dt * 9); const back = this.tucked;
    if (me) (me as Puppet).drive?.({ position: from.set(this.position.x + c * side - s * back, this.position.y, this.position.z + s * side + c * back), heading: this.heading, pitch: this.pitch, velocity: this.velocity, crouch: this.crouching ? 1 : 0, grounded: this.grounded, aiming: this.aiming }, dt);
  }

  /** Is there room over him to stand up? What he has crept under stays over him until he has crept out again. */
  private headroom(): boolean { const p = this.position; for (const [x, z] of ROUND) if ((this.g.world as World).solidRay(from.set(p.x + x!, p.y + 0.9, p.z + z!), UP, this.height - 0.88)) return false; return true; }
  /** Seconds since he had something under his feet. */
  private aloft = 0; /** He has jumped, and has not come down yet. */ private leapt = false;
  private swift = 1;
  get pace(): number { return this.swift; }
  set pace(x: number) { if (!(x >= 0 && x <= 20)) fail('player.pace', `it would be ${x}`, 'give a factor on how fast walk() has him go: 1 as it says, 0.6 under a load, 0 not at all.'); this.swift = x; }
  /** What holds him, in words that can be told to other copies: he stays; the middle of what he sees, and how far to either side of it, and down and up, he can turn; the line he goes along, three numbers a point. */
  private tether: { stay: boolean; from: number; turn: readonly [number, number] | null; tilt: readonly [number, number] | null; line: readonly number[] | null; /** Which of all limits these are. */ n: number } | null = null; private tiedBy = 0; private ties = 0;
  /** Nothing holds him in his place any more. Whoever was put lower than the floor, on a chair (`at: [2, -0.4, 3]`), stands on it again and does not fall through it. Not who has a floor under his feet and only something over him, the table he hid under, the roof of a duct. */
  private loosened(): void {
    const t = this.tether, p = this.position, W = this.g.world as World; this.tether = null; if (!t || (!t.stay && !t.line) || this.mode !== 'walk') return;
    const foot = W.solidRay(from.set(p.x, p.y + 0.15, p.z), DOWN, 0.3); if (foot && (!W.back /* not the underside of the floor he sits in */ || [(foot.object as Mesh | null)?.material ?? []].flat().some((m) => m.side === BackSide))) return; for (const high of [0.65, 1.25]) { const g = W.ground(p.x, p.z, p.y + high); if (!g.none && g.y > p.y + 0.02 && g.y - p.y < 1.2) { p.y = g.y; this.velocity.y = 0; return; } }
  }
  limits(opts?: Parameters<PlayerPart['limits']>[0]): void {
    if (!opts || !Object.keys(opts).length) { this.loosened(); return; } const W = 'player.limits', v = options(W, opts, { stay: ['boolean', false], along: 'array?', turn: 'number|array?', tilt: 'number|array?', from: 'number|point?' }), w = this.g.world;
    if (this.mode !== 'walk') fail(W, 'he is not on foot', 'call g.player.walk({ at, facing }) first: it puts him there and frees him of all limits.'); if (v.stay && v.along) fail(W, 'he cannot stay where he is and go along a line', 'leave out stay or along.');
    const span = (what: 'turn' | 'tilt', most: number): [number, number] | null => { const x = v[what] as number | number[] | undefined; if (x === undefined) return null; const s = typeof x === 'number' ? [-Math.abs(x), Math.abs(x)] : x; if (s.length !== 2 || !s.every(Number.isFinite) || s[0]! > s[1]! || s[0]! < -most || s[1]! > most) fail(W, `"${what}" is ${JSON.stringify(x)}`, what === 'turn' ? 'give degrees to either side of `from`, turn: 60, or to the left and to the right, turn: [-90, 30].' : 'give degrees up and down, tilt: 20, or down and up, tilt: [-30, 10].'); return [s[0]!, s[1]!]; };
    const line: Vector3[] | null = v.along ? (v.along as Place[]).map((q) => w.point(q)) : null; if (line && (line.length < 2 || line.every((q) => q.distanceTo(line[0]!) < 0.01))) fail(W, '"along" needs at least two different places', 'along: [[-2.6, 0], [2.6, 0]] is a line of 5.2 m.');
    if (!v.stay && !line) this.loosened(); this.tether = { stay: v.stay, from: v.from === undefined ? this.heading : w.heading(v.from, this.position), turn: span('turn', 180), tilt: span('tilt', 82), line: line ? line.flatMap((q) => [q.x, q.y, q.z]) : null, n: ++this.ties };
    if (line) { this.metres = this.lineAt(this.tether.line!, this.nearestOn(this.tether.line!)); this.roll = 0; this.position.copy(onLine); this.was.copy(onLine); this.locate(); } this.surface = this.g.world.ground(this.position.x, this.position.z, this.position.y + 0.5).surface;
  }
  /** How far along his line he is, how fast he goes there, how fast he would; and where that was: whoever has been put somewhere else since then goes on at the nearest place of it. */
  private metres = 0; private roll = 0; private would = 0; private readonly was = new Vector3(NaN, 0, 0);
  /** The place so many metres along the line, in `onLine`, and which way it goes there, in `lineTo`. One that ends where it begins goes round. */
  private lineAt(L: readonly number[], s: number): number {
    const n = L.length - 3, long = (k: number): number => Math.hypot(L[k + 3]! - L[k]!, L[k + 4]! - L[k + 1]!, L[k + 5]! - L[k + 2]!); let all = 0; for (let k = 0; k < n; k += 3) all += long(k);
    s = Math.hypot(L[n]! - L[0]!, L[n + 1]! - L[1]!, L[n + 2]! - L[2]!) < 0.01 ? ((s % all) + all) % all : clamp(s, 0, all); let i = 0, left = s; while (i < n - 3 && left > long(i)) { left -= long(i); i += 3; }
    const l = long(i) || 1, t = Math.min(1, left / l); onLine.set(L[i]! + (L[i + 3]! - L[i]!) * t, L[i + 1]! + (L[i + 4]! - L[i + 1]!) * t, L[i + 2]! + (L[i + 5]! - L[i + 2]!) * t); lineTo.set((L[i + 3]! - L[i]!) / l, (L[i + 4]! - L[i + 1]!) / l, (L[i + 5]! - L[i + 2]!) / l); return s;
  }
  private nearestOn(L: readonly number[]): number {
    const p = this.position; let best = Infinity, at = 0, all = 0; for (let k = 0; k + 5 < L.length; k += 3) { const x = L[k + 3]! - L[k]!, y = L[k + 4]! - L[k + 1]!, z = L[k + 5]! - L[k + 2]!, l2 = x * x + y * y + z * z, t = l2 ? clamp(((p.x - L[k]!) * x + (p.y - L[k + 1]!) * y + (p.z - L[k + 2]!) * z) / l2, 0, 1) : 0, d = (L[k]! + x * t - p.x) ** 2 + (L[k + 1]! + y * t - p.y) ** 2 + (L[k + 2]! + z * t - p.z) ** 2; if (d < best) { best = d; at = all + t * Math.sqrt(l2); } all += Math.sqrt(l2); }
    return at;
  }
  /** What is left of a wish on a line: which of its two ways it means. A stick held half across it still means it in full, one held straight across means neither. At a corner both sides of it are asked. */
  private along(L: readonly number[], wx: number, wz: number): [number, number] {
    if (!(this.position.distanceToSquared(this.was) < 1e-6)) { this.metres = this.nearestOn(L); this.roll = 0; } const w = Math.hypot(wx, wz); let best = 0, x = 0, z = 0; this.would = 0; if (w < 1e-6) return [0, 0];
    for (const way of [1, -1]) { this.lineAt(L, this.metres + way * 0.06); const flat = Math.hypot(lineTo.x, lineTo.z), on = flat ? ((wx * lineTo.x + wz * lineTo.z) / flat / w) * way : 0; if (on > best) { best = on; x = (lineTo.x / flat) * way; z = (lineTo.z / flat) * way; this.would = way; } }
    const k = clamp((best - 0.15) / 0.45, 0, 1) * w; this.would *= k; return [x * k, z * k];
  }
  /** His line and the middle of his view lie on the floor that carries him. */
  private towed(t: NonNullable<Player['tether']>, m: Matrix4, turn: number): void {
    const L = t.line && [...t.line]; if (L) { for (let k = 0; k < L.length; k += 3) from.fromArray(L, k).applyMatrix4(m).toArray(L, k); this.was.applyMatrix4(m); } this.tether = { ...t, from: t.from + turn, line: L };
  }
  /** From world/carry.ts: the floor he stood on has been taken away, and with it what held him there: he would hang in the air for ever. @internal */
  lost(): void { if (this.tether?.stay || this.tether?.line) this.loosened(); }
  /** One step of somebody who is held: no floor, no wall. He stays, or goes along his line to its end. */
  private held(t: NonNullable<Player['tether']>, dt: number): { grounded: boolean; surface: Surface; fell: number } {
    const v = this.velocity; if (!t.line) v.set(0, 0, 0); else { this.roll += (this.would - this.roll) * (1 - Math.exp(-dt * 11)); const s = this.lineAt(t.line, this.metres + this.roll * dt); if (Math.abs(s - this.metres) < Math.abs(this.roll) * dt * 0.5) this.roll = 0; this.metres = s; this.position.copy(onLine); this.was.copy(onLine); v.copy(lineTo).multiplyScalar(this.roll); }
    return { grounded: true, surface: this.surface, fell: 0 };
  }

  /**
   * Nobody walks up to a shut door until his nose touches it. He stops an arm's length before it, and the lens he holds or wears still sees what he stands before
   * instead of a picture full of paint. Open ones and those that stand ajar he walks through and into, as ever; and into a closet he gets. Autopilots come closer:
   * they look at no picture, and games have been balanced with them.
   */
  private stopShort(dt: number): void {
    const v = this.velocity, h = this.heading * RAD, fx = Math.sin(h), fz = -Math.cos(h); if (v.x * fx + v.z * fz < 0.05) return;
    const hit = this.g.world.ray(from.set(this.position.x, this.position.y + 0.85, this.position.z), way.set(fx, 0, fz), ARM + 0.3, { people: false, vehicles: 'block' }), door = (hit?.object as any)?.userData?.door as { angle: number } | undefined; if (!hit || !door || door.angle > 2) return;
    const n = hit.normal, into = -(v.x * n.x + v.z * n.z), most = Math.max(0, hit.distance * Math.abs(fx * n.x + fz * n.z) - ARM) / dt; if (into > most) { v.x += n.x * (into - most); v.z += n.z * (into - most); }
  }
  /** Help for the stick of a gamepad, never for a mouse: the view turns more slowly over an enemy, goes along with him a little, and comes to him when the player starts to aim. */
  private helped(look: { yaw: number; pitch: number }, move: { x: number; y: number }, dt: number): { yaw: number; pitch: number } {
    const g = this.g, i = g.input as any, k = i.settings?.padAim ?? 0, made = (g as any).made as Map<string, any> | undefined;
    if (!(k > 0) || i.device !== 'pad' || g.demo || !made?.get('weapons')?.armed) return look;
    const eye = g.cam.position, h = this.heading * RAD, t = this.pitch * RAD, dir = way.set(Math.sin(h) * Math.cos(t), Math.sin(t), -Math.cos(h) * Math.cos(t)), mine = [this, this.figure, this.figure?.object], near: AimTarget[] = [];
    for (const p of this.foes(made)) {
      if (!p.alive || p === this.figure) continue;
      const at = (p as any).at && p.joint ? p.joint('chest').getWorldPosition(new Vector3()) : p.position.clone().setY(p.position.y + 1.2), off = from.copy(at).sub(eye), d = off.length();
      if (d < 0.5 || d > 60 || off.dot(dir) < d * 0.9 || !g.world.sees(eye, at, [p, p.object, ...mine])) continue; // nobody behind a wall is given away
      near.push({ id: p.object.id, position: at, radius: 0.3 });
    }
    return this.assist.adjust(dt, { position: eye, yaw: -h, pitch: t }, look, near, { strength: k, moving: Math.hypot(move.x, move.y) > 0.1, aimStarted: i.has('aim') && i.pressed('aim'), range: 60 });
  }
  /** Whom that help may find: the game's own list (g.ui.targets), or everybody who fights the player. */
  private foes(made: Map<string, any>): readonly Person[] {
    const named = made.get('ui')?.foes as (() => readonly Person[]) | null | undefined, people = made.get('people');
    return named ? named() : people ? (people.all as readonly Person[]).filter((p) => people.hostile(p, this)) : [];
  }

  /** At the wheel of a boat he turns his head as in a car (vehicles/feel.ts), and further, for he stands: whoever looks for a lamp on the water, or for somebody beside the motor, has to see where that is. */
  private turnsHead(boat: Vehicle, can: boolean, dt: number): void {
    const i = this.g.input as any, o = boat.mount('driver'), home = (o.userData['home'] ??= o.quaternion.clone()) as Quaternion, e = can && i.has('glance') && i.typeOf?.('glance') === 'vector' ? i.vector('glance') : { x: 0, y: 0 }, r = this.looks; if (r.of !== boat) { if (r.of) ahead(r.of); r.of = boat; r.yaw = r.pitch = 0; }
    const k = 1 - Math.exp(-dt * 9); r.yaw += (e.x * 130 - r.yaw) * k; r.pitch += (e.y * 26 - r.pitch) * k; o.quaternion.setFromAxisAngle(UP, -r.yaw * RAD).multiply(home).multiply(tilt.setFromAxisAngle(AXIS, r.pitch * RAD));
  }
  private readonly looks: { of: Vehicle | null; yaw: number; pitch: number } = { of: null, yaw: 0, pitch: 0 };
  private atWheel(dt: number): void {
    const i = this.g.input as any, car = this.vehicle!, can = !this.frozen && this.alive && !car.wrecked, c = car.controls;
    this.position.copy(car.position); this.heading = car.heading; if (afloat(car)) { this.helms(car, dt); this.turnsHead(car, can, dt); }
    else if (this.person) { // with his own eyes one sees the arms the vehicle brings along; whoever films from the seat behind sees him
      const eye = (car as any).data?.points?.eye_driver as [number, number, number] | undefined, at = eye && this.mode === 'drive' ? from.fromArray(eye).applyQuaternion(car.object.quaternion).add(car.object.position) : car.mount('driver').getWorldPosition(from);
      const own = this.g.cam.position.distanceTo(at) < (eye && this.mode === 'drive' ? 0.32 : 1.3); const hide = own && !(this.several && (this.g as any).apart); if (this.person.object.visible === hide) this.person.object.visible = !hide; // among several each lens leaves out its own (unseen)
    }
    if (this.mode === 'drive') {
      c.steer = can ? i.value('steer') : 0; c.throttle = can ? i.value('throttle') : 0; c.brake = can ? i.value('brake') : afloat(car) ? 0 : 0.3;
      if (i.has('handbrake')) c.handbrake = can && i.held('handbrake');
      // Whoever cannot drive lets it roll to a stand and pulls the handbrake: a pedal that is held any longer asks for reverse, and the car would drive off backwards by itself.
      const parks = !can && !car.wrecked && car.speed < 0.6; if (parks) { c.brake = 0; c.handbrake = true; } else if (this.parks && !i.has('handbrake')) c.handbrake = false; this.parks = parks;
      if (this.manual && can) { if (i.pressed('shiftUp')) c.gear = car.gear + 1; if (i.pressed('shiftDown')) c.gear = car.gear - 1; }
      if (can && i.has('horn') && i.pressed('horn')) car.horn();
      return;
    }
    const s = can ? i.vector('stick') : { x: 0, y: 0 }, a = car as any, { fits } = this, has = (n: string) => can && i.has(n), full = has('boost') && i.held('boost');
    c.steer = s.x; (c as any).pitch = s.y; (c as any).rudder = can ? i.value('rudder') : 0;
    // The lever stays where it is left. The button for full power (with afterburner, where there is one) pushes it to the stop for as long as it is held; then the hand
    // brings it back. Meanwhile it can only be asked for more: a bot that sees full power would otherwise pull the remembered place down.
    const push = can ? i.value('throttle') : 0, lever = clamp((this.lever ?? c.throttle) + (full ? Math.max(0, push) : push) * dt * 0.55, 0, 1);
    c.throttle = full ? Math.min(1, c.throttle + dt * 2) : this.lever === null ? lever : Math.max(lever, c.throttle - dt * 2);
    this.lever = full || c.throttle > lever ? lever : null; (c as any).boost = full;
    // What this one has not got is not read either, so that no list and no phone shows a button for it. With the gentle help the lever pulled on when it is shut brakes on the ground, as everybody expects of that key.
    c.brake = fits.airbrake && has('airbrake') && i.held('airbrake') ? 1 : fits.airbrake && push < -0.5 && c.throttle <= 0 && a.onGround && a.assist === 'gentle' ? 0.85 : 0;
    if (fits.flaps && has('flaps') && i.pressed('flaps')) a.flaps = ((a.flaps ?? 0) + 1) % 4;
    if (fits.gear && has('gear') && i.pressed('gear') && !(a.onGround && a.wheels)) a.wheels = !a.wheels; // as in real ones, a lock keeps the wheels out while it stands on them
  }

  /** The nearest usable thing in front gets a prompt; pressing or holding the button uses it. */
  private using(dt: number): void {
    const i = this.g.input as any, key = i.has('interact') ? 'interact' : null, v = this.vehicle as any, b = v ? this.boarding.get(v) : undefined; this.leaving = null; this.outFirst = Math.max(0, this.outFirst - dt);
    this.stood = v && (afloat(v) || (Math.abs(v.speed) < 1.2 && (v.onGround !== false || (!('flight' in v) && v.velocity.lengthSq() < 1)))) ? this.stood + dt : 0;
    const list = this.atRail(), rail = this.rail; if (!key || (!list.length && !b)) { this.focus = null; return; } const own = (this.g.ui as any).offers?.(key) === true; // the game itself offers something on this button: what nobody has asked for, a door or a drawer, waits. `true` and nothing like it: the stand-in of a screen that has been left out says yes to everything
    const eye = this.mode === 'walk' ? new Vector3(this.position.x, this.position.y + (this.crouching ? 0.9 : 1.5), this.position.z) : v ? v.mount('driver').getWorldPosition(new Vector3()) : this.position.clone(), dir = new Vector3(Math.sin(this.heading * RAD), 0, -Math.cos(this.heading * RAD)), p = new Vector3(), on3 = new Vector3(), look = new Vector3(dir.x * Math.cos(this.pitch * RAD), Math.sin(this.pitch * RAD), dir.z * Math.cos(this.pitch * RAD));
    i.quiet = true; const filmed = this.filmed, aims = i.has('aim') && !!i.held('aim'); i.quiet = false; let best: Usable | null = null, score = Infinity, sees = -1, aimed: Usable | null = null, straight = -1, soft: Usable | null = null, least = Infinity, past = -1; // what he would take, what he looks at most directly, and of what gives way the best; and how directly he looks at each
    const letGo = (u: Usable): void => { const q = this.grips.get(u); if (q) q.held = 0; };
    for (const u of list) {
      const w = u.what as any; if (u.for && u.for !== this) continue; if (own && u.weak) { letGo(u); continue; } if (v && (u.weak || (b && b.out !== null && this.outFirst && this.stood /* while it drives there is no way out, nor ever where the game keeps him in, and the radio can be turned on and on */))) { letGo(u); continue; } // nobody opens the door of a house from his seat
      if (!placeOf(w, p, this.g.scene)) { letGo(u); continue; } if (!(w instanceof Vector3) && !w.isObject3D) p.y += 1.2;
      let d = Math.hypot(p.x - eye.x, p.z - eye.z); const leaf = u.weak && !filmed && d < u.reach + 4 ? w.userData?.leaf : undefined, hit = leaf && meets(leaf, eye, look, on3) && Math.hypot(on3.x - eye.x, on3.z - eye.z) <= u.reach, before = leaf && (hit || (meets(leaf, eye, dir, on3, true) && Math.hypot(on3.x - eye.x, on3.z - eye.z) < 0.7)); if (before) { p.copy(on3); d = Math.hypot(p.x - eye.x, p.z - eye.z); } // of furniture he looks at the door and not at the handle: that one is beside his face, or down at his belt, as soon as he stands right before it
      const high = Math.abs(p.y - eye.y); if (d > u.reach || high > 2.2 || (u.when && !u.when(this))) { letGo(u); continue; }
      const sits = !!v && !afloat(v); if (sits && d > 1.1 && partOf(w, v.object)) { letGo(u); continue; } // of the car itself he reaches the radio and whoever sits beside him, not the bonnet
      const body = !(w instanceof Vector3) && !w.isObject3D && !!w.joint, holds = this.focus === u && (this.grips.get(u)?.held ?? 0) > 0; // somebody is half a metre wide, and no cuffs fly open because one has turned a little while putting them on
      const ahead = ((p.x - eye.x) * dir.x + (p.z - eye.z) * dir.z) / (d || 1), facing = before || d < (u.weak ? 0.15 : 0.5) || filmed || sits ? 1 : ahead, aside = this.aside(u, facing, d); // what lies at his feet he reaches anyhow, but a door at his back is no door before him; seen from outside nobody has to look at it first: he turns to it; and in the seat of a car nobody turns round
      if (aside && (u.weak || d > (holds ? 1.1 : body ? 0.8 : 0))) { letGo(u); continue; } // 35 degrees, or a part of it is nearer to the middle: what is not in the picture is not at hand
      // What the eyes are on comes first; people before things; what a house brings along (doors, switches) gives way to everything else.
      const on = hit ? 0.95 : p.clone().sub(eye).normalize().dot(look), q = hit ? d + 0.2 : holds && !u.weak && this.aside(u, ahead, d) ? -9 /* what he has begun he ends, whatever comes before him meanwhile */ : d + (1 - on) * 2.2 - (w.joint ? 0.5 : 0) + (u.weak ? 0.7 + (1 - facing) * 6 : aside ? 3 /* whoever stands beside him, out of his sight, comes after all he has before him */ : 0); // of two doors the one he stands before, not the nearer one beside it
      if (u.gaze && !filmed && ((on < u.gaze && !before) || aims)) { letGo(u); continue; }
      if (u.weak ? q < least : q < score || on > straight) if (u === rail || this.within(u, eye, p, d, sits)) { if (u.weak) { least = q; soft = u; past = on; } else { if (q < score) { score = q; best = u; sees = on; } if (on > straight) { straight = on; aimed = u; } } }
    }
    if (soft && score > -9 && (!best || sees < past - 0.005)) best = straight >= past - 0.005 ? aimed : score <= least ? best : soft; // a door gives way to whatever he looks at as straight as at the door itself, however near the door is
    this.focus = best; for (const u of list) if (u !== best) letGo(u); // a hold begun at one thing is not finished at the next
    if (!best) { if (b) this.wayOut(b, key); return; }
    const at = this.grip(best); (this.g.ui as any).offer?.(key, best.label, best.hold > 0 ? at.held / best.hold : undefined, true);
    if (best.hold > 0) { const was = at.held; at.held = i.held(key) && !this.spent ? was + dt : 0; if (at.held >= best.hold) { at.held = 0; this.spent = true; i.consume(key, 1); /* this press has done what it was for, and leads nobody out of his seat */ this.fire(best); } else if (b && was && !at.held && was < 0.35) this.wayOut(b, key, true); /* only tapped: that is the way out */ } else if (i.consume(key)) this.fire(best);
  }
  /** Is it out of his sight? `c`: the cosine between it and where he faces, `d`: metres to it. */
  private aside(u: Usable, c: number, d: number): boolean { return c < 0.55 || (c < 0.82 && d * Math.sqrt(1 - c * c) > this.half(u)); }
  /** Metres from the middle of something to its side: a car is in the picture while its middle is not. */
  private half(u: Usable): number {
    const own = this.grip(u), w = u.what as any; if (own.half !== undefined) return own.half; let o: Object3D | null = w instanceof Vector3 || w.joint ? null : w.isObject3D ? w : w.object ?? null; if (!o) return (own.half = 0.4);
    let wide = across(o, 3.2); if (wide < 0) { while (o.parent && o.parent !== this.g.scene) o = o.parent; wide = across(o, 3.2); } // a seat or a handle has no size of its own
    return (own.half = clamp(wide / 2, 0.4, 1.6));
  }
  /**
   * Can he put his hand on it, or is a wall between? What it lies in or on does not count, nor grass and stones in front of it: one free look at it or just above it is enough. Somebody behind the corner is out of reach,
   * and so are a switch behind a cupboard and a door behind another one; the leaf of the door itself is in nobody's way. How near it is makes no difference to a wall.
   */
  private within(u: Usable, eye: Vector3, p: Vector3, far: number, sits: boolean): boolean {
    const own = this.grip(u), near = far < 0.6; if (own.free !== undefined && own.near === near && this.g.time - own.asked! < 0.2 && this.g.time >= own.asked!) return own.free;
    const w = u.what as any, skip = [w, w.object, this.figure, this.figure?.object, ...(sits ? [this.vehicle, this.vehicle!.object] : []) /* out of its window */].filter(Boolean), to = new Vector3(), dir = new Vector3(), short = u.weak ? 0.12 : w.joint ? 0.22 : 0.45, ups = u.weak ? [0.05, 0.3] : [0.05, 0.3, 0.7]; own.asked = this.g.time; own.near = near;
    return (own.free = (near || ups.some((up) => {
      to.copy(p); to.y += up; dir.subVectors(to, eye); const l = dir.length(), hit = this.g.world.ray(eye, dir.multiplyScalar(1 / l), l - Math.min(short, l * 0.4), { people: false, vehicles: 'block', ignore: skip }), door = hit?.object?.userData.door as { position: Vector3 } | undefined;
      return !hit || (!!door && Math.hypot(door.position.x - p.x, door.position.z - p.z) < 0.3); })) && !this.walled(u, eye, p, ups, skip));
  }
  /** Does a wall or a ceiling stand between him and that place, however he bends down for it or leans round? The looks above stop short of it, for things lie in drawers and on shelves; behind a wall as thin as those of a house they would find everything in the next room. */
  private walled(u: Usable, eye: Vector3, p: Vector3, ups: readonly number[], skip: readonly unknown[]): boolean {
    const dx = p.x - eye.x, dz = p.z - eye.z, l = Math.hypot(dx, dz) || 1, from = new Vector3(), to = new Vector3();
    for (const [side, y] of [[0, eye.y], [0, Math.min(eye.y, this.position.y + 0.7)], [0.3, eye.y], [-0.3, eye.y]] as const) {
      from.set(eye.x - (dz / l) * side, y, eye.z + (dx / l) * side); if (from.distanceToSquared(eye) > 0 && !this.g.world.sees(eye, from, skip)) continue;
      for (const up of ups) if (!this.barred(from, to.set(p.x, p.y + up, p.z), skip, u)) return false;
    }
    return true;
  }
  /** Does this line go into something and come out of it again, more than five centimetres of it, or through the leaf of another door? Whatever it ends in does not count: that is what the thing lies in; nor does the leaf of the door itself, from whichever side its handle is reached. The frame of a cupboard reaches into the cupboard: who comes out of the one is still inside the other. */
  private barred(a: Vector3, b: Vector3, skip: readonly unknown[], u: Usable): boolean {
    const W = this.g.world as unknown as World, dir = new Vector3().subVectors(b, a), l = dir.length(), at = new Vector3(); if (l < 0.05) return false; dir.multiplyScalar(1 / l); let gone = 0, into = 0, deep = 0;
    for (let n = 0; n < 12; n++) {
      const left = l - gone + 0.01 /* what hangs flat on the other side of a wall is behind it */, h = left > 0 ? W.solidRay(at.copy(a).addScaledVector(dir, gone), dir, left, skip) : null; if (!h) return false; gone += h.distance;
      const door = h.object?.userData.door as { position: Vector3; knob?: unknown } | undefined;
      if (door && (door.knob === u.what || Math.hypot(door.position.x - b.x, door.position.z - b.z) < 0.3)) { /* his own */ } else if (!W.back) { if (deep++ === 0) into = gone; } else if (deep > 0) { if (door) return true; if (gone - into >= 0.05) { const on = W.solidRay(at.copy(a).addScaledVector(dir, gone + 0.002), dir, 4, skip); if (!on || !W.back || on.object !== h.object) return true; deep = Math.max(2, deep); /* one piece of a wall ends in the next: what counts is where the last of them does */ } deep--; }
      gone += 0.002;
    }
    return false;
  }
  private spent = false;
  /** He has hurt himself. */
  private harms(damage: number): void { if ((this.g as any).follows) this.link!.ask('hurt', this.n, damage); else this.hurt(damage); }
  private fire(u: Usable): void {
    if (this.vehicle) this.outFirst = 3;
    if (this.filmed) { const w = u.what as any, p = w instanceof Vector3 ? w : w.isObject3D ? w.getWorldPosition(new Vector3()) : w.position; this.turnTo = Math.atan2(p.x - this.position.x, -(p.z - this.position.z)) / RAD; }
    this.g.log(`used: ${u.label}`); this.g.input.rumble({ strong: 0.15, weak: 0.3, seconds: 0.06 }); if ((this.g as any).follows && u !== this.rail /* over the rail of a boat he gets by himself, as he walks by himself */) this.link!.ask('use', this.n, this.things!.of(u)); else u.use(this); }
  /** What the prompt is about right now. */
  get atHand(): string | null { return this.focus?.label ?? this.leaving; }
}
/** Metres one stops before a shut door. */
const ARM = 0.62;
/** Where room is needed over somebody who stands up: over his middle, and round it. */
const ROUND = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]], UP = new Vector3(0, 1, 0), AXIS = new Vector3(1, 0, 0), tilt = new Quaternion(), onLine = new Vector3(), lineTo = new Vector3();
/** From one angle to another, but no further out than these two; whoever is outside already comes in by at most `back`. */
const inside = (was: number, now: number, [a, b]: readonly [number, number], back: number): number => (now > b ? Math.max(b, Math.min(now, was) - back) : now < a ? Math.min(a, Math.max(now, was) + back) : now);
const from = new Vector3(), way = new Vector3();
