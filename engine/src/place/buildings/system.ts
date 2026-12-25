import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Engine, System } from '../../engine.ts';
import type { Lamp } from '../../light/lamps.ts';
import type { World } from '../../world/index.ts';
import type { Door } from './doors.ts';
import { sfx } from './doors.ts';
import type { Plan } from './plan.ts';
import type { Space } from './space.ts';
import { mow, type Sod } from './turf.ts';
import { Ways } from './ways.ts';

export interface RoomLamp { lamp: Lamp; level: number; /** Kelvin, lumens and flicker stay with the lamp. */ works: boolean }
/** One finished building: what the system needs to run it. */
export interface Building {
  root: Object3D; plan: Plan; doors: Door[]; names: string[];
  /** Openings one can see through, on the plan: rooms on both sides, -1 outdoors. */
  portals: { a: number; b: number; axis: 'x' | 'z'; c: number; from: number; to: number; level: number; door: Door | null; window: boolean }[];
  zones: Map<string, Object3D>; zoneOf: (room: number) => string;
  tvs: { lamp: Lamp; seed: number }[];
  /** Stairs outside that lead onto the roof: points from foot to head, on the plan. */
  outer?: readonly (readonly [number, number, number])[][];
  /** Free floor of every room. */
  spaces?: (Space | null)[];
}
const v = new Vector3(), q = new Vector3();
const HIDDEN = 0;

/** Runs doors and flickering televisions, spares the camera rooms it cannot see, and leads people through doorways. One per game. */
export class Buildings implements System {
  private static of = new WeakMap<Engine, Buildings>();
  static get(g: Game): Buildings {
    let s = Buildings.of.get(g.engine);
    if (!s || s.g !== g) { s = new Buildings(g); Buildings.of.set(g.engine, s); g.engine.use('buildings', s, 7.5); }
    return s;
  }
  readonly all: Building[] = [];
  /** Told when it gets dark or light during a game: street lamps, and the lamps people would switch on. */
  readonly dusk: ((night: boolean) => void)[] = [];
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
    w.path = (from: Vector3, to: Vector3): Vector3[] => this.ways.find(from, to); // people and the autopilot go by rooms and doors
  }
  add(b: Building): void { this.all.push(b); }
  /** Leaves a building alone that the game has taken away. */
  forget(root: Object3D): void { const i = this.all.findIndex((b) => b.root === root); if (i >= 0) { for (const z of this.all[i].zones.values()) { this.shown.delete(z); this.meshes.delete(z); } this.all.splice(i, 1); } }
  /** Has a look at what is solid in every room, so that people find their way at once. */
  learn(b: Building): void { b.names.forEach((_, i) => this.ways.learn(b, i)); }

  step(dt: number): void {
    const t = this.g.time;
    if (this.count % 30 === 0) { const now = this.g.sky.night; if (this.dark !== null && this.dark !== now) for (const f of this.dusk) f(now); this.dark = now; }
    for (const b of this.all) {
      for (const d of b.doors) { d.step(dt); if (this.count % 6 === 0 && !d.locked && !d.moving && d.angle < 70) this.pass(d); }
      for (const s of b.tvs) if (s.lamp.on && this.count % 2 === 0) { const k = Math.floor(t * 0.7 + s.seed) * 12.9898, cut = Math.abs(Math.sin(k) * 43758.5453) % 1; s.lamp.level = 0.55 + cut * 0.6 + Math.sin(t * 9 + s.seed) * 0.05; }
    }
    this.count++;
  }
  /** People open doors they walk up to. The autopilot presses the button like a player, unless the game has none for it. */
  private pass(d: Door): void {
    const comes = (p: Vector3, vx: number, vz: number) => { const x = d.position.x - p.x, z = d.position.z - p.z, l = Math.hypot(x, z); return Math.abs(p.y - d.position.y) < 1.2 && l < 2 && (l < 0.75 || (vx * x + vz * z) / l > 0.25 * Math.hypot(vx, vz) + 0.12); };
    const people = (this.g as any).made?.get('people')?.all as { position: Vector3; speed: number; heading: number; alive: boolean }[] | undefined;
    if (people) for (const p of people) { const a = (p.heading * Math.PI) / 180; if (p.alive && p.speed > 0.15 && comes(p.position, Math.sin(a) * p.speed, -Math.cos(a) * p.speed)) return void d.open(d.towards(p.position) ? 0.45 : 0.7); }
    const me = this.g.player as any;
    if (this.g.auto && !me.vehicle && !this.g.input.actionNames().includes('interact') && comes(me.position, me.velocity.x, me.velocity.z)) d.open(0.6);
  }

  frame(): void {
    if (this.sods.length) mow(this.sods, this.g.engine.eye.position, v);
    if (!this.culling || !this.all.length) return;
    const e = this.g.engine, eyes = [e.eye, ...e.extra.filter((x) => x.on).map((x) => x.eye)];
    for (const b of this.all) {
      const seen = new Set<string>(['outside', 'always', 'terrain']);
      for (const eye of eyes) this.look(b, eye.position, q.set(0, 0, -1).applyQuaternion(eye.quaternion), seen);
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
  private look(b: Building, eye: Vector3, dir: Vector3, seen: Set<string>): void {
    v.copy(eye); b.root.worldToLocal(v);
    const x = v.x, z = v.z, y = v.y, plan = b.plan, d = dir.clone().transformDirection(b.root.matrixWorld.clone().invert());
    let level = 0;
    plan.levels.forEach((l, i) => { if (y > l.y - 0.3) level = i; });
    const start = y < plan.levels[0].y - 1 ? -1 : plan.at(level, x, z);
    const heading = Math.atan2(d.x, -d.z), flat = Math.hypot(d.x, d.z), half = flat < 0.75 ? Math.PI : 0.95; // looking up or down: everything around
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
        if (near < 0.7) { a = -half; c = half; } // standing in it
        if (Math.abs(a - c) > Math.PI) return; // behind the camera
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
  end(): void { Buildings.of.delete(this.g.engine); }
}
/** A lamp outdoors: burns in the dark, whenever that comes. */
export function atDusk(g: Game, lamp: Lamp, night: boolean, works: boolean): void { lamp.on = night && works; Buildings.get(g).dusk.push((n) => { lamp.on = n && works; }); }
/** The click of a switch and what it does. */
export function toggle(g: Game, lamps: RoomLamp[], at: Vector3, on?: boolean): void {
  const now = on ?? !lamps.some((l) => l.lamp.on);
  for (const l of lamps) l.lamp.on = now && l.works;
  sfx(g, 'switch_light', at, 0.7);
}
