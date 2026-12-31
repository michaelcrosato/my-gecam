import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import { slopes } from '../../camera/frame.ts';
import type { Veil } from './shell.ts';
import type { Game } from '../../contract.ts';
import { follows, numbered } from '../../core/link.ts';
import { eyesOf, handsOf, presentOf, sightsOf, wearerOf } from '../../core/seats.ts';
import type { Engine, Eye, System } from '../../engine.ts';
import type { Lamp } from '../../light/lamps.ts';
import type { View } from '../../render/view.ts';
import type { World } from '../../world/index.ts';
import { drops, presence } from '../nature/presence.ts';
import type { Door } from './doors.ts';
import { sfx } from './doors.ts';
import type { Plan } from './plan.ts';
import type { Space } from './space.ts';
import { mow, type Sod } from './turf.ts';
import { Ways } from './ways.ts';

export interface RoomLamp { lamp: Lamp; level: number; /** Kelvin, lumens and flicker stay with the lamp. */ works: boolean; /** What the switch on the wall does not work: a television has its own, a candle has none. */ own?: boolean }
/** What hangs on the electricity of one house. Without it nothing of that burns, whatever a switch, the hour or the game says; when it comes back, everything is as it was meant to be. */
export class Mains {
  private live = true;
  /** How each lamp is meant to be while there is no power. */
  private lamps = new Map<Lamp, boolean>();
  private glows: { m: { emissiveIntensity: number }; rated: number; lamp: Lamp | null }[] = [];
  /** Tells the glowing materials of this house from those of others. */
  readonly id: string;
  constructor(id: string) { this.id = id; }
  wire(lamp: Lamp): void { this.lamps.set(lamp, lamp.on); }
  /** The lamp has been taken away. */
  unwire(lamp: Lamp): void { this.lamps.delete(lamp); }
  /** Something that glows with electricity: always, or with its lamp. It must be of this house alone. */
  glow(m: { emissiveIntensity: number }, rated: number, lamp: Lamp | null = null): void { if (!this.glows.some((q) => q.m === m)) this.glows.push({ m, rated, lamp }); m.emissiveIntensity = rated; }
  /** Switches a lamp, or remembers it until the power is back. */
  set(lamp: Lamp, on: boolean): void { if (this.live || !this.lamps.has(lamp)) lamp.on = on; else this.lamps.set(lamp, on); }
  /** For another copy of the run (core/link.ts). */
  facts(): 0 | 1 { return this.live ? 1 : 0; }
  learn(on: number): void { this.on = !!on; }
  get on(): boolean { return this.live; }
  set on(v: boolean) {
    v = !!v; if (v === this.live) return; this.live = v;
    for (const [l, meant] of this.lamps) if (v) l.on = meant; else { this.lamps.set(l, l.on); l.on = false; }
    this.keep();
  }
  /** Every step and before every picture: whoever switched a lamp on by hand meant it for later. */
  keep(): void {
    if (!this.live) for (const l of this.lamps.keys()) if (l.on) { this.lamps.set(l, true); l.on = false; }
    for (const q of this.glows) { const e = this.live && (q.lamp?.on ?? true) ? q.rated : 0; if (q.m.emissiveIntensity !== e) q.m.emissiveIntensity = e; }
  }
}
/** One finished building: what the system needs to run it. */
export interface Building {
  root: Object3D; plan: Plan; doors: Door[]; names: string[];
  /** Openings one can see through, on the plan: rooms on both sides, -1 outdoors. */
  portals: { a: number; b: number; axis: 'x' | 'z'; c: number; from: number; to: number; level: number; door: Door | null; window: boolean; /** What hangs before a window. */ veil: Veil | null }[];
  zones: Map<string, Object3D>; zoneOf: (room: number) => string;
  tvs: { lamp: Lamp; seed: number }[];
  mains: Mains;
  /** Stairs outside that lead onto the roof: points from foot to head, on the plan. */
  outer?: readonly (readonly [number, number, number])[][];
  /** Free floor of every room. */
  spaces?: (Space | null)[];
  /** What it offers to use besides its doors. */
  uses: { remove(): void }[];
}
const v = new Vector3(), q = new Vector3(), d = new Vector3(), inv = new Matrix4();
const HIDDEN = 0;

/** Runs doors and flickering televisions, spares the camera rooms it cannot see, and leads people through doorways. One per game. */
export class Buildings implements System {
  private static of = new WeakMap<Engine, Buildings>();
  static get(g: Game): Buildings {
    let s = Buildings.of.get(g.engine);
    if (!s || s.g !== g) { s = new Buildings(g); Buildings.of.set(g.engine, s); g.engine.use('buildings', s, 7.5); }
    s.sweep(); return s;
  }
  readonly all: Building[] = [];
  /** Told when it gets dark or light during a game: street lamps, and the lamps people would switch on. `of`: for as long as this stands. */
  readonly dusk: { of: Object3D; go(night: boolean): void }[] = [];
  private dark: boolean | null = null;
  /** Lawns with real grass near the camera. */
  readonly sods: Sod[] = [];
  private g: Game;
  private shown = new Map<Object3D, boolean>();
  private meshes = new Map<Object3D, { o: Object3D; mask: number }[]>();
  private count = 0;
  /** Set to false to draw everything always. */
  culling = true;

  private ways: Ways;

  private constructor(g: Game) {
    this.g = g;
    const w = g.world as World & { path: World['path'] };
    this.ways = new Ways(w, this.all, () => g.time);
    this.lost = w.lost; w.path = (from: Vector3, to: Vector3): Vector3[] => { this.sweep(); return this.ways.find(from, to); }; // people and the autopilot go by rooms and doors
  }
  add(b: Building): void { this.all.push(b); numbered(this.g, 'house', b.mains); for (const s of b.tvs) s.lamp.dances = true; this.g.engine.grown?.(); }
  /** What tells the glowing things of the next building from those of all that stand. */
  free(): string { let n = 0; while (this.all.some((b) => b.mains.id === `${n}`)) n++; return `${n}`; }
  private lost = 0;
  /**
   * What the game has taken away, `world.remove(house.object)`, is no building any more: no way leads through it, nothing of it can be used or waits for the evening, and the card gets back
   * what was drawn. Shapes of the library stay loaded.
   */
  private sweep(): void {
    const { lost } = this.g.world as World; if (!(lost > this.lost)) return; this.lost = lost; const gone = (o: Object3D): boolean => presence(o) === 'gone', clear = <T>(l: T[], of: (x: T) => Object3D): T[] => { const out = l.filter((x) => gone(of(x))); for (const x of out) l.splice(l.indexOf(x), 1); return out; };
    for (const b of clear(this.all, (q) => q.root)) {
      for (const u of [...b.uses, ...b.doors.flatMap((d) => d.uses)]) u.remove(); for (const d of b.doors) d.end(); for (const z of b.zones.values()) { this.shown.delete(z); this.meshes.delete(z); }
      drops(this.g, b.root);
    }
    clear(this.sods, (s) => s.mesh); clear(this.dusk, (d) => d.of);
  }
  /** Has a look at what is solid in every room, or in one, so that people find their way at once. */
  /** All its rooms, one after the other. */
  *learning(b: Building): Generator<unknown, void, void> { for (let i = 0; i < b.names.length; i++) { this.ways.learn(b, i); yield; } }
  learn(b: Building, room?: number): void { if (room !== undefined) this.ways.learn(b, room, true); else b.names.forEach((_, i) => this.ways.learn(b, i)); }

  step(dt: number): void {
    this.sweep(); const t = this.g.time, told = follows(this.g);
    if (this.count % 30 === 0) { const now = this.g.sky.night; if (this.dark !== null && this.dark !== now) for (const d of this.dusk) d.go(now); this.dark = now; }
    if (this.count % 10 === 0) { const s = (this.g as any).made?.get('sound'), eyes = eyesOf(this.g); if (s) s.powerless = eyes.every((e) => this.all.some((b) => !b.mains.on && this.room(b, e.position) >= 0)); } // the fridge in the surroundings falls silent
    for (const b of this.all) {
      b.mains.keep();
      for (const d of b.doors) { d.step(dt); if (this.count % 6 === 0 && !told && !d.locked && !d.moving && d.angle < 70) this.pass(d); }
      for (const s of b.tvs) if (s.lamp.on && this.count % 2 === 0) { const k = Math.floor(t * 0.7 + s.seed) * 12.9898, cut = Math.abs(Math.sin(k) * 43758.5453) % 1; s.lamp.level = 0.55 + cut * 0.6 + Math.sin(t * 9 + s.seed) * 0.05; }
    }
    this.count++;
  }
  /**
   * People open the doors their way leads through: by the knob (people/passage.ts), and for whoever runs, fights or has his hands full it opens as he comes. Whoever only stands near one, crouches or fidgets behind it in his closet leaves it shut.
   * A player has a button for it, and so has the autopilot, unless the game has none.
   */
  private pass(d: Door): void {
    const comes = (p: Vector3, vx: number, vz: number) => { const x = d.position.x - p.x, z = d.position.z - p.z, l = Math.hypot(x, z); return Math.abs(p.y - d.position.y) < 1.2 && l < 2 && (l < 0.75 || (vx * x + vz * z) / l > 0.25 * Math.hypot(vx, vz) + 0.12); };
    const people = (this.g as any).made?.get('people')?.all as { position: Vector3; alive: boolean; trip?: { way: Vector3[] } | null; takesKnob?: boolean }[] | undefined;
    if (people) for (const p of people) if (!wearerOf(this.g, p) && p.alive && p.trip && !p.takesKnob && d.crossed(p.position, p.trip.way)) return void d.open(d.towards(p.position) ? 0.45 : 0.7);
    for (const me of presentOf(this.g) as readonly any[]) if ((me.g ?? this.g).auto && !me.vehicle && !handsOf(this.g, me).actionNames().includes('interact') && comes(me.position, me.velocity.x, me.velocity.z)) return void d.open(0.6);
  }

  /** On a divided screen each lens draws the rooms it sees and no others, and grass is thick near whoever looks at it. */
  through(view: View, eye: Eye): void { if (this.sods.length) mow(this.sods, eye.position, v); this.showRooms([{ eye, view }]); }
  frame(): void {
    for (const b of this.all) b.mains.keep();
    if (this.sods.length) mow(this.sods, this.g.engine.eye.position, v);
    if (!(this.g.engine.panes?.length > 1)) this.showRooms(sightsOf(this.g));
  }
  private showRooms(sights: readonly { readonly eye: Eye; readonly view: View }[]): void {
    if (!this.culling || !this.all.length) return;
    for (const b of this.all) {
      const seen = new Set<string>(['outside', 'always', 'terrain']);
      for (const { eye, view } of sights) this.look(b, eye.position, q.set(0, 0, -1).applyQuaternion(eye.quaternion), seen, view);
      for (const [name, zone] of b.zones) {
        const on = seen.has(name);
        if (this.shown.get(zone) === on && this.count > 8) continue;
        this.shown.set(zone, on);
        let list = this.meshes.get(zone);
        if (!list || list.length !== this.sizeOf(zone)) { list = []; zone.traverse((o) => { if ((o as any).isMesh) list!.push({ o, mask: o.layers.mask || 1 }); }); this.meshes.set(zone, list); }
        for (const m of list) { if (on) { if (m.o.layers.mask === HIDDEN) m.o.layers.mask = m.mask; } else { if (m.o.layers.mask !== HIDDEN) m.mask = m.o.layers.mask; m.o.layers.mask = HIDDEN; } }
      }
    }
  }
  private sizeOf(o: Object3D): number { let n = 0; o.traverse((c) => { if ((c as any).isMesh) n++; }); return n; }

  /** Rooms in view: from the eye through every open door and window in turn, each narrowing what lies behind it. */
  private look(b: Building, eye: Vector3, dir: Vector3, seen: Set<string>, view: View): void {
    b.root.updateWorldMatrix(true, false); inv.copy(b.root.matrixWorld).invert(); v.copy(eye).applyMatrix4(inv); d.copy(dir).transformDirection(inv);
    const x = v.x, z = v.z, y = v.y, plan = b.plan;
    let level = 0;
    plan.levels.forEach((l, i) => { if (y > l.y - 0.3) level = i; });
    const start = y < plan.levels[0].y - 1 ? -1 : plan.at(level, x, z);
    const heading = Math.atan2(d.x, -d.z), flat = Math.hypot(d.x, d.z), { x: th, y: tv } = slopes(view?.shape?.aspect ?? 4 / 3, 2 * Math.atan(Math.tan(((view?.model?.lens?.fov ?? 60) * Math.PI) / 360) / Math.max(0.3, view?.electronics?.zoom ?? 1))), rest = flat - tv * Math.abs(d.y);
    // The corners of a tilted picture see far more to the sides than its middle; looking steeply up or down they see everything around.
    const half = flat < 0.75 || rest < 0.1 ? Math.PI : Math.max(0.95, Math.atan(th / rest) + 0.2);
    const wrap = (a: number) => { a = (a + Math.PI * 3) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
    const walk = (room: number, lo: number, hi: number, depth: number, from: number) => {
      if (room >= 0) seen.add(b.zoneOf(room));
      if (depth > 7) return;
      b.portals.forEach((p, i) => {
        if (i === from || (p.a !== room && p.b !== room)) return;
        if (room < 0 && depth > 0) return; // out of one window and in at another: too rare to pay for
        if (p.door && p.door.angle < 3 && !p.window) return;
        const o = p.a === room ? p.b : p.a, dx0 = (p.axis === 'x' ? p.from : p.c) - x, dz0 = (p.axis === 'x' ? p.c : p.from) - z, dx1 = (p.axis === 'x' ? p.to : p.c) - x, dz1 = (p.axis === 'x' ? p.c : p.to) - z;
        const near = Math.min(Math.hypot(dx0, dz0), Math.hypot(dx1, dz1), Math.hypot(dx0 + dx1, dz0 + dz1) / 2);
        if (room < 0 && near > 45) return;
        let a = wrap(Math.atan2(dx0, -dz0) - heading), c = wrap(Math.atan2(dx1, -dz1) - heading);
        const across = Math.abs(a - c) > Math.PI; // it lies across what is behind the camera: out of the picture, unless one looks so steeply down that the picture goes all round
        if (near < 0.7 || (across && hi - lo > Math.PI)) { a = lo; c = hi; } else if (across) return; // near: standing in it
        const l = Math.max(lo, Math.min(a, c) - 0.03), h = Math.min(hi, Math.max(a, c) + 0.03);
        if (l < h && !(o < 0 && room < 0)) walk(o, l, h, depth + 1, i);
      });
    };
    walk(start, -half, half, 0, -1);
    // Stairwells show the storey they lead to.
    for (const s of plan.stairs) { const up = plan.at(s.level + 1, (s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2); if (up < 0) continue; const A = b.zoneOf(s.room), B = b.zoneOf(up); if (seen.has(A) && !seen.has(B)) walk(up, -half, half, 5, -1); else if (seen.has(B) && !seen.has(A)) walk(s.room, -half, half, 5, -1); }
  }

  /** Room a point stands in; -1 when it is not in this building. */
  room(b: Building, p: Vector3): number { return this.ways.room(b, p); }
  /** The same, but a doorway belongs to the nearer of its rooms, and the threshold of the house to the room inside. */
  roomNear(b: Building, p: Vector3): number {
    const i = this.room(b, p); if (i >= 0) return i;
    const l = b.root.worldToLocal(new Vector3().copy(p));
    for (const q of b.portals) {
      const L = b.plan.levels[q.level], along = q.axis === 'x' ? l.x : l.z, off = (q.axis === 'x' ? l.z : l.x) - q.c, near = off < 0 ? q.a : q.b;
      if (!q.window && l.y > L.y - 0.4 && l.y < L.y + L.height && along > q.from - 0.05 && along < q.to + 0.05 && Math.abs(off) < (near < 0 ? 0.32 : 0.12)) return near >= 0 ? near : off < 0 ? q.b : q.a;
    }
    return -1;
  }
  /** Rooms one can get to on foot from a place, as the doors stand now: a locked one is no obstacle if it can be kicked in. */
  within(b: Building, from: Vector3): Set<number> { return flood(this.joined(b), this.roomNear(b, from)); }
  /** The same for somebody who comes from the street, or, if the house is sealed, for whoever is in the largest part of it. */
  open(b: Building): Set<number> { const links = this.joined(b), list = [flood(links, -1), ...b.names.map((_, i) => flood(links, i))]; return list[0].size > 1 ? list[0] : list.sort((p, q) => q.size - p.size)[0]; }
  /** Which rooms hang together by doorways and stairs. -1 is outdoors, -3 a roof or terrace. */
  private joined(b: Building): [number, number][] {
    const links: [number, number][] = b.portals.filter((p) => !p.window && !(p.door?.locked && p.door.strength <= 0) && !this.ways.barred(b, p)).map((p) => (p.level > 0 ? [p.a < 0 ? -3 : p.a, p.b < 0 ? -3 : p.b] : [p.a, p.b]));
    for (const s of b.plan.stairs) links.push([s.room, b.plan.at(s.level + 1, (s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2)]);
    if (b.outer?.length) links.push([-1, -3]); return links;
  }
  end(): void { Buildings.of.delete(this.g.engine); }
}
/** Everything one gets to from there. */
function flood(links: readonly [number, number][], from: number): Set<number> {
  const seen = new Set([from]), list = [from];
  while (list.length) { const r = list.pop()!; for (const [p, q] of links) for (const [x, y] of [[p, q], [q, p]]) if (x === r && !seen.has(y)) { seen.add(y); list.push(y); } }
  return seen;
}
/** A lamp outdoors: burns in the dark, whenever that comes. */
export function atDusk(g: Game, lamp: Lamp, night: boolean, works: boolean, mains?: Mains): void { lamp.on = night && works; mains?.wire(lamp); Buildings.get(g).dusk.push({ of: lamp, go: (n) => { if (mains) mains.set(lamp, n && works); else lamp.on = n && works; } }); }
/** The click of a switch and what it does: nothing while there is no power. The game itself may say how the lamps shall be afterwards. */
export function toggle(g: Game, lamps: readonly RoomLamp[], at: Vector3, mains: Mains, on?: boolean): void {
  if (mains.on || on !== undefined) { const now = on ?? !lamps.some((l) => l.lamp.on); for (const l of lamps) mains.set(l.lamp, now && l.works); }
  sfx(g, 'switch_light', at, 0.7);
}
