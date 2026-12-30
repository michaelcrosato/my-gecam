import { THREE } from 'gecam';
import { type BuiltHouse, construct, type Construction } from 'gecam/place/buildings/assemble.ts';
import type { DoorStyle } from 'gecam/place/buildings/doors.ts';
import type { Room, State } from 'gecam/place/buildings/furnish.ts';
import { room as planRoom } from 'gecam/place/buildings/house.ts';
import type { Look } from 'gecam/place/buildings/look.ts';
import { Plan, type RoomType, type Stairs, type Wall } from 'gecam/place/buildings/plan.ts';
import type { OutsideLook, RoomLook } from 'gecam/place/buildings/shell.ts';
import { inTime } from 'gecam/place/pieces.ts';
import type { Kit, Mat } from './kit.ts';

/** Rooms with walls, doors that work, windows and light, by the engine's own builder, but drawn on the plan of the lot: every number is a place in the world. */

export interface RoomSpec {
  name: string; rect: readonly [x0: number, z0: number, x1: number, z1: number]; type?: RoomType; level?: number;
  /** Other walls, floor, trim than such a room has by itself. */
  look?: (usual: RoomLook, look: Look) => Partial<RoomLook>;
  /** Puts things into it; `m` counts from its floor. Nothing left out here is filled in by anybody. */
  furnish?: (m: Room) => void;
  /** No ceiling: sun, sky and whoever stands on a gallery look in. */
  roofless?: boolean;
  /** Drawn from wherever `seen` says one can look in, not only through its doors: a room that is open on one side. */
  open?: boolean;
}
export interface BuildingSpec {
  name: string; /** Height of its floor over the ground. */ floor?: number; height?: number; heights?: { y: number; height: number }[]; rooms: readonly RoomSpec[]; stairs?: Stairs[];
  /** Cuts doors and windows. */
  cut: (plan: Plan, n: (name: string) => number) => void;
  outside?: OutsideLook | null; state?: State; lights?: 'some' | 'on' | 'off'; extra?: (c: Construction) => void; windowLight?: number;
  /** From where one can look into it at all. Left out: from everywhere, as far as open and roofless rooms go. */
  seen?: (eye: THREE.Vector3) => boolean;
  /** Walls that are not there at all: neither drawn nor solid. */
  without?: (axis: 'x' | 'z', c: number, a: number, b: number) => boolean;
}
/** Builds it. Ways, doors, light switches and the hiding of rooms nobody sees come with it. */
export function building(k: Kit, o: BuildingSpec): BuiltHouse {
  const list = o.rooms.map((r) => planRoom(r.type ?? 'empty', r.level ?? 0, [[...r.rect]], r.name, { furnish: r.furnish ?? (() => {}) })), plan = new Plan(list, o.stairs ?? [], o.heights ?? [{ y: 0, height: o.height ?? 2.6 }]), index = (n: string): number => (n === 'outside' ? -1 : list.findIndex((r) => r.name === n));
  o.cut(plan, index); const gone: Wall[] = []; if (o.without) for (let i = plan.walls.length - 1; i >= 0; i--) { const w = plan.walls[i]!; if (o.without(w.axis, w.c, w.a, w.b)) gone.push(...plan.walls.splice(i, 1)); }
  const none = k.look.paint('#ff00ff', { own: 'no ceiling' }), free = new Set(o.rooms.map((r, i) => (r.roofless ? i : -1))), open = new Set(o.rooms.map((r, i) => (r.open || r.roofless ? `room ${i}` : '')));
  const make = (): BuiltHouse => construct({
    g: k.g, where: 'place.rooms', at: new THREE.Vector3(0, o.floor ?? 0, 0), facing: 180, plan, state: o.state ?? 'lived_in', rng: k.r.fork(o.name), outside: o.outside ?? null, furniture: true, lights: o.lights ?? 'some', ground: true, windowLight: o.windowLight,
    looks: (r, usual, look) => { const i = list.indexOf(r), own = o.rooms[i]?.look?.(usual, look) ?? {}; return { ...usual, ...own, ...(free.has(i) ? { ceiling: none, ceilingAt: 90, joists: false, crown: 0 } : {}) }; },
    // Where a wall is not there people walk through it, at every step and a half, upstairs out onto the roof. The plan is told once its walls are drawn: without that nobody would ever find out of such a room, or into it.
    extra: (c) => { for (const w of gone) { const n = Math.max(1, Math.round((w.b - w.a) / 1.5)); for (let i = 0; i < n; i++) { const m = w.a + ((i + 0.5) * (w.b - w.a)) / n; w.openings.push({ kind: 'arch', a: m - 0.45, b: m + 0.45, y0: 0, y1: 2, o: {} }); } plan.walls.push(w); } o.extra?.(c); },
    after: (c) => {
      for (const w of gone) plan.walls.splice(plan.walls.indexOf(w), 1);
      const bare: THREE.Object3D[] = []; c.root.traverse((q) => { if ((q as THREE.Mesh).material === none) bare.push(q); }); for (const q of bare) q.removeFromParent();
      // What is open to the sky or to one side is seen from places no doorway leads to: the house does not hide it, the lot does.
      const free = new THREE.Group(); free.name = 'open rooms'; for (const z of [...c.root.children]) if (open.has(z.name)) for (const q of [...z.children]) free.add(q); if (free.children.length) { c.root.add(free); if (o.seen) k.shared.unseen.push({ what: free, seen: o.seen }); }
      // The other rooms the house hides by itself, one by one, as far as it knows; from where nobody sees any of it all of them go.
      if (o.seen) { const rest = new THREE.Group(); rest.name = 'rooms inside'; for (const z of [...c.root.children]) if (/^room \d+$/.test(z.name)) rest.add(z); c.root.add(rest); k.shared.unseen.push({ what: rest, seen: o.seen }); }
    },
  });
  const h = inTime(k.g, make); k.shared.houses[o.name] = h; return h;
}
/** A finish for what such a building shows outside. */
export const skin = (k: Kit, wall: Mat, trim: Mat, o: Partial<OutsideLook> = {}): OutsideLook => ({ wall, trim, depth: 0.15, age: 0.5, ...o });

/**
 * A door that works in a front that is only painted: behind it lies a closet of plywood, just deep enough to be gone in. `wall` is the side the door is on, `at` its middle along that.
 */
export function freeDoor(k: Kit, name: string, o: { room: readonly [number, number, number, number]; wall: 'north' | 'south' | 'east' | 'west'; at: number; floor?: number; wide?: number; high?: number; style?: DoorStyle; color?: string; lining?: string; open?: number; locked?: boolean; hinge?: 'a' | 'b'; swing?: 'low' | 'high'; depth?: number; /** People stand and wait in it: a lamp under its ceiling, and over the door one of a film crew, which holds its own against a street in the sun. */ lit?: boolean; /** Of its room; 2.7. */ height?: number; /** What stands in it. */ furnish?: (m: Room) => void }): void {
  const side = o.wall, line = side === 'south' ? o.room[3] : side === 'north' ? o.room[1] : side === 'east' ? o.room[2] : o.room[0], axis = side === 'south' || side === 'north' ? 'x' : 'z', trim = k.look.paint(o.color ?? '#5b3a2a', { rough: 0.5, age: 0.5 });
  const [ax, az] = axis === 'x' ? [o.at, line] : [line, o.at], cx = (o.room[0] + o.room[2]) / 2, cz = (o.room[1] + o.room[3]) / 2; if (o.lit) { const l = Math.hypot(cx - ax, cz - az), y = (o.floor ?? 0) - k.y; k.lamp({ kind: 'spot', lm: 90000, angle: 125, soft: 0.8, kelvin: 3000, radius: 0.12, bare: true }, ax + ((cx - ax) * 0.16) / l, y + (o.height ?? 2.7) - 0.2, az + ((cz - az) * 0.16) / l, [cx, y + 0.6, cz]); }
  building(k, { name, seen: (p) => Math.hypot(p.x - ax, p.z - az) < 26, floor: o.floor ?? 0, height: o.height ?? 2.7, rooms: [{ name: 'closet', rect: o.room, furnish: (m) => { if (o.lit) m.ceilingLamp(o.furnish ? 'globe' : 'shade', { x: cx, z: cz, on: true, lm: 900 }); o.furnish?.(m); }, look: (_, look) => ({ wall: o.lining ? look.tile(o.lining, { age: 0.4 }) : k.ply, floor: look.tile('floor_boards_old', { age: 0.5 }), ceiling: k.duvetyne, trim, skirting: o.lining ? 0.1 : 0, crown: 0, age: 0.3, broken: 0 }) }], outside: { wall: k.ply, trim, depth: o.depth ?? 0.17, age: 0.5, skip: (w) => w.axis === axis && Math.abs(w.c - line) < 0.01 }, lights: o.lit ? 'on' : 'off',
    cut: (plan, n) => { const w = plan.between(n('closet'), -1).find((q) => q.axis === axis && Math.abs(q.c - line) < 0.01)!; const wide = o.wide ?? 0.94, high = o.high ?? 2.1; plan.open(w, 'door', o.at, wide, 0, high, { style: o.style ?? 'front', color: o.color ?? '#5b3a2a', open: o.open ?? 0, locked: o.locked ?? false, strength: 3, hinge: o.hinge, swing: o.swing }, 0.02); } });
  Object.defineProperty(k.shared.doors, name, { get: () => k.shared.houses[name]!.door(), enumerable: true, configurable: true });
}
