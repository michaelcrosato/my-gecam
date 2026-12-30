import { Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { choose, fail } from '../core/errors.ts';
import { follows, Tally, within } from '../core/link.ts';
import { presentOf } from '../core/seats.ts';
import type { Grip, Moving } from '../world/moving.ts';
import type { Car } from './car.ts';
import type { Inks } from './fittings.ts';

/** A place in the car's own space (`car.object`), metres: to its right, up from the ground it stands on, to its back. The nose is at -z. */
export type P3 = readonly [x: number, y: number, z: number];
export type SeatName = 'driver' | 'passenger' | 'back_left' | 'back_right';
export type DoorName = SeatName | 'boot' | 'boot_other' | 'bonnet';
/** A seat as somebody finds it who gets in. All places in the car's own space. */
export interface SeatPlace {
  readonly name: SeatName;
  /** Middle of the cushion, on top of it: at[1] is its height over the ground. */ readonly at: P3;
  /** z of the cushion's front edge, and of the backrest a hand's breadth above the cushion. */ readonly front: number; readonly back: number;
  /** x of the cushion's edge towards the door. */ readonly outer: number;
  /** Degrees the backrest leans back. */ readonly lean: number;
  /** Where the left and the right heel stand on the floor. */ readonly feet: readonly [P3, P3];
  /** Of the front passenger's seat: the upper edge of its backrest on the driver's side. */ readonly top?: P3;
  /** Where the car wants his eyes. */ readonly eyes: P3;
}
/** The threshold: height of its top, x of its outer edge, x where the floor begins, height of the floor inside, and from which z to which the door leaves an opening at the height of the seat. */
export interface Sill { readonly y: number; readonly x: number; readonly inner: number; readonly floor: number; readonly front: number; readonly back: number }

/** One leaf as the library knows it, measured on the model (library/make/vehicles/doors.ts). */
export interface LeafData {
  name: DoorName; /** The line it turns about, from its lower or left end to its upper or right one; of a sliding door the way of its middle. */ hinge: readonly [P3, P3]; /** Degrees it opens; metres if it slides. */ swing: number; slides?: boolean;
  edge: P3; handle: P3; pull?: P3; /** y, x, inner, floor, front, back. */ sill?: readonly [number, number, number, number, number, number]; /** y, x. */ roof?: readonly [number, number]; seat?: Omit<SeatPlace, 'name'>; /** Of a high cab: what the first foot finds, and at which z one goes in, for a wheel may be below the rest of the opening. */ foothold?: P3; way?: number;
  /** Children, and prisoners, do not get out by it: only its outer handle opens it. */ kept?: boolean;
  /** Where it is cut out of a car that has none (carve.ts): corners in millimetres, z and y of a door. Above `belt` (m) that is only a window's frame. */ line?: string; belt?: number; /** A lid is cut along a line seen from above, x and z, and only what lies this high. */ least?: number; /** z of the pillar between it and the next door. */ post?: number; /** Its window has a crank. */ wound?: boolean;
  /** The window in it: height and x of the lower edge of its glass, which lies on the sill, and of the upper one, from which z to which it goes, and where a hand finds the roof above it: height and x. */ pane?: readonly [low: number, out: number, high: number, inn: number, front: number, back: number, roof: number, over: number];
}
/** A way in that has no door: the side of a golf cart or of an open jeep. `way`: at which z one goes in. `hold`: the post a hand finds on the way up, from its lower end to its upper one. */
export interface GapData { name: SeatName; sill: readonly [y: number, x: number, inner: number, floor: number, front: number, back: number]; roof?: readonly [y: number, x: number]; seat: Omit<SeatPlace, 'name'>; way: number; hold?: readonly [P3, P3] }
/** What opens on a vehicle. `of`: whose the triangles of each part are (leaves.ts). `lamp`: the middle of the ceiling. `none`: nothing opens, and why; `gaps`: where one gets in all the same. */
export interface DoorsData { leaves: LeafData[]; of?: Record<string, string>; lamp?: P3; none?: string; gaps?: GapData[]; /** Of a car that is cut open: places of its colours in its picture, and where its floor ends at the side, x and y; if it has none, which was not to be seen as long as it was shut, also from which z to which one is laid. */ ink?: Inks; floor?: readonly number[]; /** For what lies under its lids: where its axles are along it and how large its wheels, and whether the engine lies across; behind a hatch, where the cabin ends. */ axles?: readonly [front: number, rear: number, radius: number]; across?: boolean; shelf?: number; /** Its model has nothing between the skin and the card of its doors: their narrow sides are put in, without what is stuck on between these heights. */ edges?: readonly [number, number] }

type Noise = Parameters<Moving['noise']>[0];
type Heard = { stop(fade?: number): void; readonly done: boolean } | null;
type Kind = 'door' | 'sliding door' | 'boot' | 'bonnet';
const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), ease = (t: number): number => t * t * (3 - 2 * t);
/** Let go of below the first it falls shut by itself, above the second it goes on to its stop; faster than the third (shares a second) it swings on. */
const LATCH = 0.12, STOP = 0.9, SWINGS = 0.25;
/** Faster than this (m/s) nobody opens anything. */
const ROLLS = 2;
const SECONDS: Record<Kind, number> = { door: 1.1, 'sliding door': 1.6, boot: 1.2, bonnet: 1.5 };
/**
 * Pieces of recordings: which, from where, how long, how loud, how fast. A latch that lets go is light and quick, a door that falls shut heavy. `in`: as one hears it from inside.
 */
type Piece = readonly [id: string, from: number, long: number, gain: number, rate: number];
const CLICK: Piece = ['car_door', 0.232, 0.07, 0.7, 1.2], SHUT: Piece = ['car_door', 1.452, 0.847, 1, 1], RATTLE: Piece = ['door_handle', 0.909, 0.547, 1.3, 1.15];
const HEARD: Record<Kind | 'in', Record<Noise, Piece>> = {
  door: { take: CLICK, open: ['car_door', 0, 0.9, 0.4, 1.14], close: SHUT, locked: RATTLE }, 'sliding door': { take: CLICK, open: ['car_door', 0, 0.5, 0.45, 1.05], close: ['door_slide_van', 2.37, 0.62, 1.1, 1], locked: RATTLE },
  boot: { take: CLICK, open: ['car_door', 0, 0.6, 0.45, 1.28], close: ['car_door', 1.452, 0.847, 1.1, 0.86], locked: RATTLE }, bonnet: { take: CLICK, open: ['car_door', 0.23, 0.35, 0.8, 0.8], close: ['car_door', 0, 0.9, 1.1, 0.9], locked: RATTLE },
  in: { take: CLICK, open: ['car_door_in', 0, 0.332, 0.7, 1.05], close: ['car_door_in', 2.231, 1.117, 1, 1], locked: RATTLE },
}, ROLLING: Piece = ['door_slide_van', 0.1, 2.2, 0.8, 1];

/**
 * A door of a car, the lid of its boot or its bonnet. All places are measured on the model and stand in the car's own space, as they are when it is shut; `world` and `onLeaf` say where they are in the world.
 * Whoever has a hand on it says how far it is open; else it opens and shuts by `open` and `close`, stays where it was left, and falls shut when the car drives off hard.
 */
export class CarDoor implements Moving {
  readonly name: DoorName; readonly kind: Kind; readonly car: Car;
  /** On the car's left -1, across its middle 0, on its right 1. */ readonly side: -1 | 0 | 1;
  /** The line it turns about, from its lower end to its upper one (a lid: from left to right). If it slides, where its middle is shut and open. */ readonly hinge: readonly [P3, P3];
  /** Degrees it is open at `amount` 1; if it slides, metres. */ readonly swing: number; readonly slides: boolean;
  /** The edge that swings, at the height of the handle, and how far from the hinge it is, metres: closer than that one stands in its way. */ readonly edge: P3; readonly reach: number;
  /** Middle of the outer handle. */ readonly handle: P3; /** What one shuts it by from inside. */ readonly pull: P3 | null;
  readonly sill: Sill | null; /** Where a high cab has a step for the first foot, on the way up; null if one steps in from the ground. */ readonly foothold: P3 | null; /** The roof's edge over the opening, beside the seat: its height and its x. */ readonly roof: { readonly y: number; readonly x: number } | null;
  /** On the ground beside the open door: where one stands right before one gets in, and right after getting out, back to the seat. */ readonly step: P3;
  /** Where it leads to; null for boot and bonnet and where there is no seat behind it. */ readonly seat: SeatPlace | null;
  /** Opens from inside as well; not so the back doors of police cars. */ readonly fromInside: boolean;
  /** Its window, see `LeafData`; null if there is no glass in it. */ readonly pane: LeafData['pane'] | null;
  /** Carries everything that goes along with it. It turns; what hangs on it stays in the car's space. */ readonly object = new Object3D();
  /** Seconds somebody in no hurry takes. */ readonly seconds: number;
  /** The other half of a pair: the back of a van or lorry. */ twin: CarDoor | null = null;
  /** Its place among the doors of the car. @internal */ readonly n: number;
  private x = 0; private v = 0; private was = 0; private by: unknown = null; private bolt = false; private wide = false;
  private order: { from: number; to: number; t: number; seconds: number } | null = null; private waits = 0;
  private readonly axis = new Vector3(); private readonly sign: 1 | -1;
  private readonly g: Game; /** The leaf turns about its hinge, and its origin is nowhere near it: it is heard at its handle. */ private readonly ear = new Object3D(); private rolls: Heard = null;

  constructor(g: Game, car: Car, d: LeafData, n: number) {
    this.g = g; this.car = car; this.n = n; this.name = d.name; this.hinge = d.hinge; this.swing = d.swing; this.slides = !!d.slides; this.edge = d.edge; this.handle = d.handle; this.pull = d.pull ?? null; this.pane = d.pane ?? null; this.fromInside = !d.kept && d.name !== 'boot' && d.name !== 'boot_other';
    this.kind = d.slides ? 'sliding door' : d.name === 'bonnet' ? 'bonnet' : d.name === 'boot' || d.name === 'boot_other' ? 'boot' : 'door'; this.side = this.kind === 'boot' || this.kind === 'bonnet' ? 0 : d.edge[0] < 0 ? -1 : 1; this.seconds = SECONDS[this.kind];
    const [y, x, inner, floor, front, back] = d.sill ?? []; this.sill = d.sill ? { y: y!, x: x!, inner: inner!, floor: floor!, front: front!, back: back! } : null; this.roof = d.roof ? { y: d.roof[0], x: d.roof[1] } : null; this.foothold = d.foothold ?? null; this.seat = d.seat ? { name: d.name as SeatName, ...d.seat } : null;
    const [a, b] = d.hinge, A = V(a), e = V(d.edge).sub(A); this.axis.subVectors(V(b), A).normalize(); this.reach = this.slides ? 0 : Math.round(e.clone().addScaledVector(this.axis, -e.dot(this.axis)).length() * 1000) / 1000;
    // The way that leads its edge out: to the side, up for lids, and back for what hangs at the back like a door, or stands there like a gate.
    const out = this.side ? new Vector3(this.side, 0, 0) : Math.abs(this.axis.y) > 0.7 || (d.name === 'boot' && a[1] < d.edge[1] - 0.2) ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0); this.sign = new Vector3().crossVectors(this.axis, e).dot(out) >= 0 ? 1 : -1;
    const L = car.data.outline, m = this.sill ? d.way ?? (this.seat ? clamp(this.seat.at[2] - 0.06, this.sill.front + 0.2, this.sill.back - 0.2) : (this.sill.front + this.sill.back) / 2) : 0; this.step = this.sill ? [this.sill.x + this.side * 0.26, 0, m] : [d.name === 'boot_other' ? -0.35 : this.twinned(d) ? 0.35 : 0, 0, this.kind === 'bonnet' ? L.from - 0.32 : L.to + 0.32];
    this.object.name = `${this.kind} ${d.name}`; this.object.userData.vehicle = car; this.ear.position.set(...d.handle); this.object.add(this.ear); car.object.add(this.object);
  }
  private twinned(d: LeafData): boolean { return d.name === 'boot' && Math.abs(this.axis.y) > 0.7; }

  // ---------------------------------------------------------------------------------------------- how far it is open
  /** 0 shut .. 1 as far as it goes. */
  get amount(): number { return this.x; }
  set amount(a: number) { if (!Number.isFinite(a)) fail('door.amount', `it is ${a}`, 'give a share: 0 is shut, 1 as far as it goes.'); if (!this.by && this.order) this.order = null; this.put(clamp(a, 0, 1)); }
  /** Whoever has a hand on it. While somebody has, it does nothing by itself. */
  get hand(): unknown { return this.by; }
  set hand(who: unknown) { if (who === this.by) return; if (who && !this.by) this.wide = this.x > 0.5; this.by = who ?? null; this.was = this.x; if (who) { this.order = null; this.v = 0; } this.told(); }
  /** How far its window is down: 0 shut .. 1 open. */
  get window(): number { return this.down; }
  set window(a: number) { if (!Number.isFinite(a)) fail('door.window', `it is ${a}`, 'give a share: 0 is shut, 1 all the way down.'); this.winds = null; this.lower(this.pane ? clamp(a, 0, 1) : 0); this.glass = [Math.round(this.down * 100), 1]; }
  private down = 0; private winds: { from: number; to: number; t: number; seconds: number } | null = null;
  /** Winds its window down over some seconds, or up again: `car.door('driver').wind()`, `.wind(0)`. */
  wind(to = 1, seconds = 0.3 + 1.5 * Math.abs(to - this.down)): Done {
    this.timed('wind', seconds); if (!(to >= 0 && to <= 1)) fail('door.wind', `the share is ${to}`, 'give 0 for shut to 1 for all the way down.'); if (!this.pane || Math.abs(to - this.down) < 1e-3) return { done: true };
    const w = (this.winds = { from: this.down, to, t: 0, seconds: Math.max(0.05, seconds) }); this.glass = [Math.round(to * 100), Math.round(w.seconds * 10)]; this.sound(['window_open', 0, w.seconds, 0.3, 1.25], 1); const self = this; return { get done() { return self.winds !== w || self.car.gone; } };
  }
  private lower(x: number): void { this.down = x; this.apart(); }
  /** With a door or a window open the leaf is drawn by itself. */
  private apart(): void { const bit = 1 << this.n; this.car.ajar = this.x > 0 || this.down > 0 ? this.car.ajar | bit : this.car.ajar & ~bit; }
  /** Not now: somebody has locked it, or the car is driving. */
  get locked(): boolean { return this.bolt || Math.abs(this.car.speed) > ROLLS; }
  set locked(on: boolean) { this.bolt = !!on; if (on && this.x > 0 && !this.by) this.close(0.5); }
  get isOpen(): boolean { return this.x > 0.5; }
  get moving(): boolean { return this.order !== null || Math.abs(this.v) > 0.01; }
  /** How far it can open where the car stands, 0..1: as far as a wall, a post or another car lets it. People are not counted: for them it waits. */
  room(): number {
    if (this.kind !== 'door') return 1; const W = this.g.world, h = this.hinge[0], e = this.edge, from = new Vector3(), way = new Vector3();
    for (let a = 0.08; a < 1.001; a += 0.0766) for (const y of [h[1], e[1]]) { this.onLeaf([h[0], y, h[2] + 0.15], from, a); this.onLeaf([e[0], y, e[2]], way, a).sub(from); if (W.ray(from, way, way.length() + 0.02, { ignore: [this.car], people: false })) return Math.max(0, Math.round((a - 0.08) * 100) / 100); } return 1;
  }
  /** Opens it over some seconds, by itself and without anybody; `share` 1 is as far as it goes. It stops before what stands beside the car. Both halves of a pair. */
  open(seconds = this.seconds, share = 1): Done {
    this.timed('open', seconds); if (!(share >= 0 && share <= 1)) fail('door.open', `the share is ${share}`, 'give 0 for shut to 1 for as far as it goes: car.door(\'driver\').open(1.2, 0.5).');
    if (this.locked && this.x === 0) { this.noise('locked'); this.g.log(`door.open(): the ${this.said} of ${this.car.name} ${this.bolt ? 'is locked (set door.locked = false first)' : 'stays shut while it drives'}`); return { done: true }; }
    if (this.kind === 'door' && share > this.x) { const room = this.room(); if (room < share) { if (room < 0.3) this.g.log(`door.open(): something stands beside ${this.car.name}, its ${this.said} opens only ${Math.round(room * 100)} per cent of the way`); share = Math.max(this.x, room); } }
    if (this.x === 0 && share > 0) this.noise('open'); if (this.twin && this.name === 'boot' && !this.twin.by) this.twin.go(share, seconds, this.twin.x === 0 ? 0.35 : 0); return this.go(share, seconds);
  }
  close(seconds = this.seconds * 0.75): Done { this.timed('close', seconds); const { twin } = this; if (twin && this.name === 'boot' && twin.x > 0 && !twin.by) { twin.go(0, seconds); return this.go(0, seconds, 0.3); } return this.go(0, seconds); }
  private get said(): string { return this.kind === 'door' || this.kind === 'sliding door' ? `${this.name.replace('_', ' ')} door` : this.kind; }
  private timed(what: string, seconds: number): void { if (!Number.isFinite(seconds)) fail(`door.${what}`, `it is to take ${seconds} seconds`, `give a number of seconds: door.${what}(1.2).`); }
  private go(to: number, seconds: number, wait = 0): Done {
    this.v = 0; this.waits = 0; const o = (this.order = Math.abs(to - this.x) < 1e-4 && !wait ? null : { from: this.x, to, t: -wait / Math.max(0.05, seconds), seconds: Math.max(0.05, seconds) }); this.told(); const self = this; return { get done() { return o === null || self.order !== o || self.car.gone; } };
  }

  /** One step of its own: what it was told, or what becomes of a door that nobody holds. @internal */
  move(dt: number): void {
    const w = this.winds; if (w) { w.t = Math.min(1, w.t + dt / w.seconds); this.lower(w.from + (w.to - w.from) * w.t); if (w.t >= 1) this.winds = null; }
    this.hurt = Math.max(0, this.hurt - dt); if (this.by) { this.v += ((this.x - this.was) / dt - this.v) * 0.35; this.was = this.x; this.told(); return; }
    const o = this.order; if (o) {
      const t = Math.min(1, o.t + dt / o.seconds), shuts = o.to < o.from, e = t <= 0 ? 0 : shuts && o.to === 0 ? t ** 1.7 : ease(t), next = o.from + (o.to - o.from) * e; // shut it falls: faster and faster, and it ends with a thump
      if (t > 0 && this.meets(next) && (this.waits += dt) < 3) return; if (this.waits >= 3) { this.order = null; this.told(); return; } // somebody stands in its way: it waits for him, and gives up
      if (o.t < 0 && t > 0 && o.from === 0 && !follows(this.g)) this.noise('open'); /* the second of a pair has waited for the first */ o.t = t; if (t >= 1) this.order = null; const v = (next - this.x) / dt; this.put(next); if (t >= 1 && shuts && o.to === 0 && !follows(this.g)) this.falls(Math.abs(v)); return; // other copies are told what is heard
    }
    if (this.x === 0) return; if (follows(this.g)) return; // on another copy it stands where it is said to stand
    // Nobody holds it. The latch takes it the last bit, its stop the other one; a push goes on; and the car shakes it off when it drives away hard. What holds it is the check in its hinge.
    const b = this.car.body, sure = this.x > STOP && this.x < 1 && Math.abs(this.v) < SWINGS; if (this.x < LATCH && this.v <= 0.05) this.v -= 9 * dt; else if (sure) this.v += 1.5 * dt; else {
      const a = this.pulled(b.asleep ? 0 : b.ax, b.asleep ? 0 : b.ay, b.asleep ? 0 : b.speed), hold = this.kind === 'door' ? 1.7 : 2.4; if (Math.abs(this.v) < 0.02 && Math.abs(a) < hold) { if (this.v) { this.v = 0; this.told(); } return; }
      this.v += a * dt; const f = 0.75 * dt; this.v = Math.abs(this.v) <= f && Math.abs(a) < hold ? 0 : this.v - Math.sign(this.v) * f;
    }
    const next = this.x + this.v * dt; if (this.meets(clamp(next, 0, 1))) { this.v = 0; return; } if (next <= 0) { const v = Math.abs(this.v); this.put(0); this.v = 0; this.falls(v); } else if (next >= 1) { this.put(1); this.v = 0; } else this.put(next); this.told();
  }
  /** What the car's own movement does to a door that swings from its front edge, in shares a second squared: driving off throws it shut, braking throws it open, and so do bends and the wind. */
  private pulled(ahead: number, right: number, speed: number): number {
    if (this.kind !== 'door') return this.slides ? clamp(ahead, -4, 4) / Math.max(0.4, this.swing) : 0; const a = this.x * this.swing * RAD; return ((-this.side * right * Math.cos(a) - ahead * Math.sin(a)) / (0.7 * this.reach) - 0.02 * speed * Math.abs(speed) * Math.sin(a)) / (this.swing * RAD);
  }
  /** Another car that runs into it throws it shut, or against its stop. @internal */
  struck(): void {
    if (this.kind !== 'door' || this.x < 0.06 || follows(this.g)) return; for (const o of ((this.g as any).vehicles?.all ?? []) as readonly Car[]) {
      if (o === this.car || o.gone || (o.body.asleep && this.car.body.asleep) || o.position.distanceToSquared(this.car.position) > (o.plan.to - o.plan.from + 4) ** 2) continue; const q = Q2.copy(o.object.quaternion).invert(), L = o.plan;
      const within = (x: number): boolean => [1, 0.6].some((k) => { const [h, e] = [this.hinge[0], this.edge], p = this.onLeaf([h[0] + (e[0] - h[0]) * k, e[1], h[2] + (e[2] - h[2]) * k], V5, x).sub(o.position).applyQuaternion(q); return Math.abs(p.x) < L.half && p.z > L.from && p.z < L.to && p.y > 0 && p.y < L.high; }); if (!within(this.x)) continue;
      const v = V6.copy(o.velocity).sub(this.car.velocity).length(), wide = this.onLeaf(this.edge, new Vector3(), Math.min(1, this.x + 0.05)).sub(this.onLeaf(this.edge, V5)).dot(V6) > 0, step = wide ? 0.03 : -0.03; let to = this.x; while (to > 0 && to < 1 && within(to)) to = clamp(to + step, 0, 1); this.order = null; this.put(to); this.v = to > 0 && to < 1 ? (Math.sign(step) * Math.min(5, v / this.reach)) / (this.swing * RAD) : 0; this.told();
      if (v > 0.8 && this.hurt <= 0) { this.hurt = 0.5; (this.g.sound as any).contact?.('hit', 'metal', this.onLeaf(this.edge), clamp(v / 9, 0.3, 1.2)); if (v > 3) this.car.crash(Math.min(9, v * 0.6), ...this.onLeaf(this.handle, V5).toArray(), ...V6.divideScalar(v).toArray()); } if (to === 0) this.falls(clamp(v / 4, 0.4, 2)); return;
    }
  }
  private hurt = 0;
  private falls(v: number): void { this.loud = clamp(0.35 + v * 0.45, 0.5, 1.35); this.noise('close'); this.loud = 1; }
  private loud = 1;
  /** Would it hit somebody who is on foot? People who sit in this car, or have a hand on it, are not in its way. */
  private meets(next: number): boolean {
    if (Math.abs(next - this.x) < 1e-6 || this.kind !== 'door') return false; const c = this.car, all: { position: Vector3; alive?: boolean; vehicle?: unknown; riding?: unknown }[] = [...presentOf(this.g), ...((this.g as any).made?.get?.('people')?.all ?? [])], h = this.hinge[0];
    for (const p of all) {
      if (p.alive === false || p.vehicle || p.riding || p === this.by || p.position.distanceToSquared(c.position) > 25) continue; const q = V1.copy(p.position).sub(c.object.position).applyQuaternion(Q1.copy(c.object.quaternion).invert()), out = (q.x - h[0]) * this.side, back = q.z - h[2], far = Math.hypot(out, back); if (q.y < -1 || q.y > 1.6 || far > this.reach + 0.2 || out < 0.05) continue;
      const at = Math.atan2(out, back) / RAD, now = this.x * this.swing, then = next * this.swing, room = (Math.asin(Math.min(1, 0.22 / Math.max(0.25, far))) / RAD) * 0.9; if (next > this.x ? at > now && then + room > at : at < now && then - room < at) return true;
    }
    return false;
  }
  private put(x: number): void { if (x === this.x) return; this.x = x; this.pose(this.object, x); this.apart(); }
  /** Where it is when it is that far open. What it carries keeps its place in the car's space: it turns about the hinge, and not about itself. */
  private pose(o: Object3D, x: number): void {
    if (this.slides) { const [a, b] = this.hinge, k = clamp(x / 0.16, 0, 1), s = clamp((x - 0.05) / 0.95, 0, 1); o.quaternion.identity(); o.position.set((b[0] - a[0]) * ease(k), 0, (b[2] - a[2]) * s); return; } // out of the body first, then along it
    const h = V2.set(...this.hinge[0]); o.quaternion.setFromAxisAngle(this.axis, this.sign * this.swing * RAD * x); o.position.copy(h).sub(V3.copy(h).applyQuaternion(o.quaternion));
  }

  // ---------------------------------------------------------------------------------------------- for whoever takes hold of it
  /** Where a place of the car's own space is in the world. */
  world(p: P3, out = new Vector3()): Vector3 { const o = this.car.object; return out.set(...p).applyQuaternion(o.quaternion).add(o.position); }
  /** Where a place on the leaf is in the world, with the leaf as it stands now or that far open. */
  onLeaf(p: P3, out = new Vector3(), amount = this.x): Vector3 { this.pose(at, amount); out.set(...p).applyQuaternion(at.quaternion).add(at.position); const o = this.car.object; return out.applyQuaternion(o.quaternion).add(o.position); }
  /** Is that place of the world in the cabin? */
  private inside(p: Vector3): boolean { if (!this.side) return false; const c = this.car, q = V1.copy(p).sub(c.object.position).applyQuaternion(Q1.copy(c.object.quaternion).invert()); return Math.abs(q.x) < Math.abs(this.sill?.x ?? c.plan.half) - 0.05 && q.z > c.plan.from + 0.5 && q.z < c.plan.to; }
  /** Heading of a way in the car's space. */
  private facing(x: number, z: number): number { return (this.car.heading + Math.atan2(x, -z) / RAD + 720) % 360; }
  /** Where to stand to open it, or with `shut` to shut it, as it is now: clear of its swing and near enough for a hand. Somebody inside stays in his seat. */
  /** How far a gate that hangs from the roof swings out past the end of the car on its way, metres; -1 for every other lid. */
  get over(): number {
    if (this.over_ === null) { this.over_ = -1; if (this.kind === 'boot' && this.hinge[0][1] > this.edge[1] + 0.2 && Math.abs(this.axis.y) < 0.7) { let z = -9; for (let k = 0; k <= 10; k++) { this.pose(at, k / 10); z = Math.max(z, V3.set(...this.edge).applyQuaternion(at.quaternion).add(at.position).z); } z -= this.car.data.outline.to; if (z > 0) this.over_ = z; } } return this.over_;
  }
  private over_: number | null = null;
  /** So far, metres, somebody there has to go back for such a gate to miss him, and which way, in `out`; less than nothing if he is clear of it, and 0 for every other lid. */
  back(from: Vector3, out: Vector3): number { if (this.over < 0) return 0; const z = this.car.data.outline.to, o = this.world([0, 0, z]); out.copy(this.world([0, 0, z + 1])).sub(o); return this.over + 0.19 - (from.x - o.x) * out.x - (from.z - o.z) * out.z || -1e-6; }
  stand(from: Vector3, shut = false): { at: Vector3; facing: number; hand: 'left' | 'right' } {
    if (this.inside(from) && this.seat) return { at: this.world(this.seat.at), facing: this.facing(0, -1), hand: this.side < 0 ? 'left' : 'right' };
    const h = this.hinge[0], s = this.side, to = this.handle, L = this.car.data.outline; let x: number, z: number, look: P3 = to;
    if (this.kind === 'door') { // behind its edge; to shut it beside that, further round, so that it can fall past him
      const far = this.reach + (shut ? 0.37 : 0.19), a = shut ? clamp(this.x * this.swing - 22, 14, 80) : 19; x = h[0] + s * Math.sin(a * RAD) * far; z = h[2] + Math.cos(a * RAD) * far; if (shut) { this.pose(at, this.x); V3.set(...this.edge).applyQuaternion(at.quaternion).add(at.position); look = [V3.x, V3.y, V3.z]; }
    } else if (this.kind === 'sliding door') { const k = shut ? this.x : 0; x = to[0] + s * 0.42; z = to[2] + (this.hinge[1][2] - h[2]) * k - 0.12; look = [to[0], to[1], z + 0.15]; }
    else { const back = this.kind === 'boot', gate = back && h[1] < this.edge[1] - 0.2, v = Math.abs(this.axis.y) > 0.7; x = v ? to[0] + Math.sign(this.edge[0] - h[0] || 1) * 0.12 : 0.12; z = back ? L.to + (gate || v ? 0.62 : Math.max(shut ? 0.17 : 0.34, this.over + 0.2)) : L.from - (shut ? 0.17 : 0.34); /* open its edge is high up over the boot: he goes close up to it, but not under a gate that comes down past him */ look = [x * 0.4, to[1], to[2]]; if (v && shut) { this.pose(at, this.x); V3.set(...this.edge).applyQuaternion(at.quaternion).add(at.position); x = V3.x - Math.sign(h[0]) * 0.46; z = Math.max(L.to + 0.5, V3.z + 0.1); look = [V3.x, V3.y, V3.z - 0.1]; } /* beside its edge, where it is now */ }
    const at_ = this.world([x, 0, z]), W = this.g.world as { ground(x: number, z: number, from?: number): { y: number } }; at_.y = W.ground(at_.x, at_.z, this.car.position.y + 1).y;
    return { at: at_, facing: this.facing(look[0] - x, look[2] - z), hand: s < 0 ? 'left' : 'right' };
  }
  /**
   * The grip for a hand, in the world. From outside the outer handle, from below; or the flat of the hand on the skin beside the edge, to push shut what stood open when the hand came. From inside the armrest. The fingers point the way the arm
   * comes, for the hand turns on a handle as the leaf swings. `inner`: what one holds from inside, for somebody who still stands outside.
   */
  grip(from: Vector3, out: Grip, amount = this.x, inner = false): Grip {
    const c = this.car.object, inside = inner || this.inside(from), shuts = this.by ? this.wide : amount > 0.5, s = this.side; let p: P3, flat = false, palm: P3 = [0, 1, 0], up = 0.28;
    if (s && inside) { p = this.pull ?? this.handle; palm = [0, -1, 0]; up = -0.4; }
    else if (s && shuts && !this.slides) { /* nobody bows to push a door: chest high, where the window leans in a little */ const low = this.handle[1] + 0.16, y = Math.max(low, Math.min(1.06, this.roof ? this.roof.y - 0.14 : 0)), k = this.roof ? clamp((y - low) / Math.max(0.1, this.roof.y - low), 0, 1) : 0; p = [this.handle[0] + (this.roof ? (this.roof.x - this.handle[0]) * k : 0), y, this.edge[2] - 0.07 - k * 0.12]; flat = true; }
    else if (!s && shuts && Math.abs(this.axis.y) < 0.7) { // a lid: over its edge first, and the last bit from above
      const k = ease(clamp(amount * 2, 0, 1)), y = Math.max(this.hinge[0][1] - 0.02, this.edge[1]), low = this.hinge[0][1] < this.edge[1] - 0.2; p = low ? this.edge : [0.1, this.edge[1] + 0.06 + (y - this.edge[1] - 0.05) * (1 - k), this.edge[2] + (this.kind === 'boot' ? -0.03 : 0.03) * (1 - k)]; palm = low ? [0, 1, 0] : [0, -1, 0]; up = low ? 0.1 : 0.05; flat = true;
    } else p = this.handle;
    this.onLeaf(p, out.at, amount); out.shape = flat ? 'flat' : 'pull'; const w = V4.subVectors(out.at, from).setY(0); if (w.lengthSq() < 1e-4) w.set(-s, 0, 0).applyQuaternion(c.quaternion); w.normalize();
    if (s && flat) { this.pose(at, amount); out.palm.set(-s, 0, 0).applyQuaternion(at.quaternion).applyQuaternion(c.quaternion); out.fingers.copy(w).addScaledVector(out.palm, -w.dot(out.palm)); out.fingers.setY(out.fingers.y + 0.5).normalize(); /* straight up where he pushes right before him: a hand does not turn over as the edge goes by */ return out; }
    if (s && inside && this.slides) { out.palm.set(s, 0, 0).applyQuaternion(c.quaternion); out.at.addScaledVector(out.palm, -0.032); out.fingers.set(0, 0.35, -1).normalize().applyQuaternion(c.quaternion); return out; } // along its inside: there is only sheet metal behind the grip
    if (s && !inside) w.addScaledVector(V3.set(-s, 0, 0).applyQuaternion(c.quaternion), 0.8 * (1 - amount)).normalize(); // shut, the hand comes from the side as well
    out.fingers.copy(w).setY(up).normalize(); out.palm.set(...palm).applyQuaternion(c.quaternion); return out;
  }

  // ---------------------------------------------------------------------------------------------- what one hears of it
  /** What was heard of it, in this order: for other copies. */
  private readonly did = new Tally<[Noise, number]>();
  noise(what: Noise): void { choose('door.noise', 'noise', what, HEARD.door); this.did.add([what, Math.round(this.loud * 100) / 100]); this.heard(what, this.loud); }
  private heard(what: Noise, loud: number): void { const e = (this.g as any).cam?.position as Vector3 | undefined; this.sound(e && this.side && this.inside(e) && e.y < this.car.position.y + this.car.plan.high ? HEARD.in[what] : HEARD[this.kind][what], loud); }
  /** One piece of a recording, the one that is meant and not any of its takes. */
  private sound([id, from, long, gain, rate]: Piece, loud: number): Heard {
    const A = (this.g as any).assets; if (!A?.source?.items[id] || !A.has(id)) return null; this.ear.updateWorldMatrix(true, false); let s: any; try { s = this.g.sound.play(id, { at: this.ear, gain: gain * loud, rate }); } catch (e) { if (!/not built yet|there is no/.test(String((e as Error).message))) throw e; return null; } // a game without the sound part
    if (typeof s?.long === 'number') { s.from = from; s.long = long; } return s ?? null;
  }
  /** A sliding door is heard for as long as it slides. @internal */
  listen(): void { if (!this.slides) return; const goes = this.x > 0.02 && this.x < 0.985 && this.moving; if (goes && (!this.rolls || this.rolls.done)) this.rolls = this.sound(ROLLING, 1); else if (!goes && this.rolls) { this.rolls.stop(0.06); this.rolls = null; } }

  // ---------------------------------------------------------------------------------------------- on other copies of the run (core/link.ts)
  private fact: [number, number] = [0, 0]; private known: [number, number] = [0, 0];
  /** Notes where it is going: at once and in how many tenths of a second, or where a hand has it, in steps of two hundredths. */
  private told(): void { const o = this.order; if (o) this.fact = [Math.round(o.to * 100), Math.round(Math.max(0.05, o.seconds * (1 - Math.max(0, o.t))) * 10)]; else { const x = this.x === 0 || this.x === 1 ? this.x * 100 : Math.round(this.x * 50) * 2; if (this.fact[0] !== x || this.fact[1] > 1) this.fact = [x, 1]; } }
  /** Where its window is going, in hundredths, and in how many tenths of a second. */ private glass: [number, number] = [0, 1];
  /** @internal */ facts(): { at: [number, number]; did: [number, [Noise, number][]]; bolt: 0 | 1; glass: [number, number] } { return { at: this.fact, did: this.did.facts(), bolt: this.bolt ? 1 : 0, glass: this.glass }; }
  /** @internal */ learn(f: ReturnType<CarDoor['facts']>): void {
    this.bolt = !!f.bolt; const g = f.glass; if (g && (g[0] !== this.glass[0] || g[1] !== this.glass[1])) this.wind(g[0] / 100, g[1] / 10); const [to, tenths] = f.at; if (to !== this.known[0] || tenths !== this.known[1]) { this.known = [to, tenths]; const x = to / 100; this.order = Math.abs(x - this.x) < 1e-4 ? null : { from: this.x, to: x, t: 0, seconds: Math.max(0.08, tenths / 10) }; this.fact = f.at; }
    for (const [what, loud] of this.did.learn(f.did)) this.heard(what, loud);
  }
}

/** A way in that nothing shuts. It says of itself what a door says that stands open, so that whoever gets in need not ask which of the two it is (people/boarding.ts). */
export class Gap {
  readonly name: SeatName; readonly kind = 'gap'; readonly car: Car; readonly side: -1 | 1; readonly seat: SeatPlace; readonly sill: Sill; readonly roof: { readonly y: number; readonly x: number } | null; readonly foothold = null; readonly step: P3; /** What a hand holds on to. */ readonly hold: readonly [P3, P3] | null;
  readonly isOpen = true; readonly slides = false; readonly fromInside = true; readonly locked = false;
  constructor(car: Car, d: GapData) { const [y, x, inner, floor, front, back] = d.sill; this.car = car; this.name = d.name; this.side = x < 0 ? -1 : 1; this.seat = { name: d.name, ...d.seat }; this.sill = { y, x, inner, floor, front, back }; this.roof = d.roof ? { y: d.roof[0], x: d.roof[1] } : null; this.step = [x + this.side * 0.26, 0, d.way]; this.hold = d.hold ?? null; }
  /** Where a place of the car's own space is in the world. */
  world(p: P3, out = new Vector3()): Vector3 { const o = this.car.object; return out.set(...p).applyQuaternion(o.quaternion).add(o.position); }
}

/** All that opens on one car, and the lamp in its ceiling. */
export class Doors {
  readonly all: readonly CarDoor[]; /** Everything one gets in by: doors with a seat behind them, and gaps. */ readonly ways: readonly (CarDoor | Gap)[];
  /** How bright the lamp inside is, 0..1: on while anything stands open that lets somebody in, and for a moment after. */
  glow = 0;
  private since = 9;
  constructor(g: Game, car: Car) {
    this.all = (car.data.doors?.leaves ?? []).map((d, i) => new CarDoor(g, car, d, i)); const a = this.all.find((d) => d.name === 'boot'), b = this.all.find((d) => d.name === 'boot_other'); if (a && b) { a.twin = b; b.twin = a; } this.ways = [...this.all.filter((d) => d.seat), ...(car.data.doors?.gaps ?? []).map((d) => new Gap(car, d))];
    const A = (g as any).assets; if (this.all.length && A?.load) for (const id of ['car_door', 'car_door_in', 'door_handle', ...(this.all.some((d) => d.slides) ? ['door_slide_van'] : []), ...(this.all.some((d) => d.pane) ? ['window_open'] : [])]) if (A.source?.items[id]) { A.used?.add(id); if (!A.has(id)) void A.load(id).catch(() => undefined); }
  }
  step(dt: number): void {
    let open = false; for (const d of this.all) { d.move(dt); if (d.amount > 0) d.struck(); d.listen(); if (d.side && d.amount > 0) open = true; } this.since = open ? 0 : this.since + dt; const to = open || this.since < 1.6 ? 1 : 0; this.glow = to ? Math.min(1, this.glow + dt / 0.12) : Math.max(0, this.glow - dt / 0.9);
  }
  facts(): ReturnType<CarDoor['facts']>[] { return this.all.map((d) => d.facts()); }
  learn(f: readonly ReturnType<CarDoor['facts']>[]): void { this.all.forEach((d, i) => { if (f[i]) d.learn(f[i]!); }); }
}
/** What somebody else's page says of the doors of a car it drives, as far as it can be so. */
export function credibleDoors(f: unknown, was: ReturnType<Doors['facts']> | null): ReturnType<Doors['facts']> | null {
  if (!was || !Array.isArray(f)) return was; return was.map((w, i) => { const q = f[i], at = q?.at, did = q?.did; if (!Array.isArray(at)) return w; const list = Array.isArray(did) && Array.isArray(did[1]) ? did[1].slice(-4).filter((x: unknown) => Array.isArray(x) && typeof x[0] === 'string' && x[0] in HEARD.door).map((x: any) => [x[0], within(x[1], 0, 1.5, 1)] as [Noise, number]) : null; const glass = q.glass; return { glass: Array.isArray(glass) ? [within(glass[0], 0, 100, 0), within(glass[1], 0, 100, 1)] : w.glass, at: [within(at[0], 0, 100, 0), within(at[1], 0, 100, 1)], did: list ? [Math.round(within(did[0], 0, 1e6, 0)), list] : w.did, bolt: q.bolt ? 1 : 0 }; });
}
const V = (p: P3): Vector3 => new Vector3(p[0], p[1], p[2]), V1 = new Vector3(), V2 = new Vector3(), V3 = new Vector3(), V4 = new Vector3(), V5 = new Vector3(), V6 = new Vector3(), Q1 = new Quaternion(), Q2 = new Quaternion(), at = new Object3D();
