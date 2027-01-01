import { Box3, Group, Matrix4, Mesh, MeshBasicMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { World } from '../../world/index.ts';
import type { Built, Facing, Game, Place } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { Lamp } from '../../light/lamps.ts';
import { fail, options } from '../../core/errors.ts';
import type { Opening, OpenPart } from '../../props/opens.ts';
import { settle } from '../nature/presence.ts';
import { inPieces } from '../pieces.ts';
import { Door, type DoorSpec, sfx, SIDE } from './doors.ts';
import { Room, STATES, type State } from './furnish.ts';
import { Look } from './look.ts';
import { Builder, Solids, type V3 } from './mesh.ts';
import { HALF, type Plan, type PlanRoom, type RoomType, type Wall } from './plan.ts';
import { byTheWall, furnish } from './recipes.ts';
import { buildShell, hang, hingeOf, type OutsideLook, type RoomLook, type Shell, swingOf, type Veil } from './shell.ts';
import { listed, named } from './names.ts';
import { groundThere } from './surround.ts';
import { Buildings, type Building, Mains, type RoomLamp, toggle } from './system.ts';

export interface RoomInfo {
  readonly name: string; readonly type: RoomType;
  /** A free place to stand. */
  readonly at: Vector3;
  readonly min: Vector3; readonly max: Vector3;
  readonly lamps: Lamp[];
  /** Switches everything in the room on or off, or the other way round. */
  light(on?: boolean): void;
  /** Where something so wide and deep (metres) can stand against a wall here: clear of doors, windows, stairs and furniture, and nobody is walled in. Null when there is no such place. It is taken then: the next call finds another one. `front`: so much free floor before it. */
  wall(width: number, depth: number, o?: { height?: number; front?: number; near?: Place }): { at: Vector3; facing: number } | null;
  /** The same for a thing of the library by its name, its back at the wall: `const p = den.wall('wardrobe_old', { front: 0.6 }); if (p) g.props.opens('wardrobe_old', p);` */
  wall(id: string, o?: { front?: number; near?: Place }): { at: Vector3; facing: number } | null;
  /** Free places on its floor that one gets to from the doors, spread over the room, so many or fewer: to stand, to put something down. */
  free(count?: number): Vector3[];
  contains(p: Vector3): boolean;
}
export interface BuiltHouse extends Built {
  readonly doors: Door[];
  /** The door between two rooms, or to 'outside': door('living', 'kitchen'). Without names: the front door. */
  door(a?: string, b?: string): Door;
  readonly rooms: Record<string, RoomInfo>;
  /** Name of the room a point is in, or null outdoors. In a doorway the nearer room, on the threshold the one inside. */
  roomAt(p: Vector3): string | null;
  /** All lamps of the house at once. */
  lights(on: boolean): void;
  /** Electricity. `house.power = false` is a power cut: lamps, television and the hum of the fridge die, no switch is offered, candles and torches burn on. True brings back what was on. */
  power: boolean;
  /** For every spot the heading with the longest free view: `g.player.walk({ at: h.spots.kitchen, facing: h.views.kitchen })`. */
  readonly views: Record<string, number>;
  /** Windows one can stand at, those to the front first: also spots.window1, window2 ... with their views. `open` ones have no glass: places to shoot from. `pane` is the floor below the middle of the pane, `veil` what hangs there: a net, curtains, a blind, boards. */
  readonly windows: { name: string; at: Vector3; facing: number; room: string; level: number; open: boolean; pane: Vector3; veil: Veil }[];
  /** Closets with a door, big enough to stand in: `g.people.add(id, { at: c.at, facing: c.facing })`. `room` is the one they open into, `front` a free place there before the door: `person.goTo(c.front)` comes out, the door opens by itself. */
  readonly closets: Closet[];
  /** The big door of a house's garage: `house.garage!.open(4)`, `.close()`, `.locked`, `.isOpen`; it runs up under the ceiling. Only `g.place.house` has one. */
  garage?: OpenPart;
  /** With `opens: true`: the fridge, the cooker, wardrobes, desks, nightstands ... of all rooms, each a thing of `g.props.opens`, with the name of its `room`. */
  readonly opens: (Opening & { readonly room: string })[];
  /** Good places to hide, the best first, and only such as the player can get to as the doors stand now. `low`: only whoever crouches is out of sight. `facing` looks at whoever comes in. */
  readonly hides: Hide[];
}
export interface Closet { door: Door; at: Vector3; facing: number; room: string; front: Vector3 }
export interface Hide { kind: 'closet' | 'behind the door' | 'beside the door' | 'under the stairs' | 'behind the sofa' | 'behind the bed'; at: Vector3; facing: number; room: string; low: boolean; door: Door | null; /** Of a closet: where one stands who has come out. */ front?: Vector3 }
export interface Spec {
  g: Game; where: string; at: Vector3; facing: number; plan: Plan; state: State; rng: Random; outside: OutsideLook | null; furniture: boolean; clutter?: number; /** What has doors and drawers opens. */ opens?: boolean;
  /** Which rooms are lit after dark: 'some' looks lived in. */
  lights: 'some' | 'on' | 'off';
  /** Walls, floors and so on by room instead of the usual choice. */
  looks?: (room: PlanRoom, usual: RoomLook, look: Look) => RoomLook;
  /** More geometry outside, drawn into the zone 'outside'; and things to place once the house stands. */
  extra?: (c: Construction) => void | Generator<unknown, void, void>;
  after?: (c: Construction, house: BuiltHouse) => void;
  windowLight?: number;
  /** Height of the ground outside, from the floor, where neither the world nor the builder has put any yet; and whether steps are of wood. */
  below?: number; wooden?: boolean;
  /** Set when the caller knows that ground is there already. */
  ground?: boolean;
}
export interface Construction { /** The electricity of the house: lamps and glowing things outside are wired to it as well. */ mains: Mains; /** Stairs outside that lead onto the roof. */ outer: (readonly [number, number, number])[][]; /** There was ground here before. */ ground?: boolean; g: Game; root: Group; b: Builder; solids: Solids; look: Look; rng: Random; plan: Plan; shell: Shell; zone: (name: string) => Object3D; rooms: (Room | null)[]; night: boolean; spots: Record<string, V3> }

/** Colours of the time for plain painted walls. */
const PAINTS: Partial<Record<RoomType, string[]>> = { living: ['#d9c9a6', '#c9cfb8', '#d8bfa0', '#c8b48c'], bedroom: ['#c9d3da', '#dcc6bd', '#ccd6c2', '#dbd0b4'], child: ['#bfd3de', '#e6dba8', '#d9c3cf'], kitchen: ['#e2d49c', '#d9dcc0', '#d8c7a4'], bathroom: ['#dcd9cc', '#c9dbd3', '#e2cfc8'], hallway: ['#d6c7a5', '#cdc9b5', '#c7b795'], office: ['#d3ccb8', '#c9cbbd'], shop: ['#dedaca', '#cfd6cf'] };
const SKIRT = ['#d8d2c2', '#cfc6b0', '#e0dbcf'];

/** Walls, floor and ceiling as such a room had them about 1970 to 1995. */
export function usualLook(room: PlanRoom, state: State, r: Random, look: Look): RoomLook {
  const age = STATES[state].age, t = room.type, worn = age > 0.5, ruin = state === 'abandoned', e = room.extra, wallAge = 0.25 + age * 0.75;
  const tile = (id: string | null, o: object, colour: string) => (id && look.has(id) ? look.tile(id, o) : look.paint(colour, { rough: 0.9, age: wallAge }));
  const paint = (c: string) => (look.has('wall_paint_white') ? look.tile('wall_paint_white', { tint: c, age: wallAge }) : look.paint(c, { rough: 0.9, age: wallAge }));
  const papers: Partial<Record<RoomType, string[]>> = { living: ['wallpaper_damask_tan', 'wallpaper_roses', 'wallpaper_stripes', 'wood_panel_70s_light', ''], dining: ['wallpaper_stripes', 'wallpaper_damask', 'wallpaper_ivy'], kitchen: ['wallpaper_geese', 'wallpaper_cherries', 'wallpaper_wheat', 'wallpaper_daisies', 'wallpaper_orange_70s', ''], bedroom: ['wallpaper_blue_sprigs', 'wallpaper_roses', '', ''], child: ['wallpaper_boats', 'wallpaper_ducks', ''], hallway: ['wallpaper_damask', 'wallpaper_stripes', 'wallpaper_damask_tan', ''], bathroom: ['wallpaper_tulips', ''] };
  const id = e.wall ?? (ruin ? look.pick(['wallpaper_peeling', 'wall_plaster_dirty', 'wall_offwhite'], r) : look.pick2(papers[t] ?? [''], r)), colour = e.color ?? r.pick(PAINTS[t] ?? ['#cfc8b4']);
  let wall = typeof id === 'string' && id.startsWith('#') ? paint(id) : id ? tile(id, { age: wallAge }, colour) : paint(colour);
  const floors: Record<string, string[]> = { living: worn ? ['carpet_dirty', 'floor_wood_worn'] : ['carpet_beige', 'floor_wood_worn', 'carpet_beige'], dining: ['floor_wood_worn', 'floor_parquet_herringbone', 'carpet_beige'], kitchen: ['lino_old_pattern', 'tiles_checker', 'tiles_beige_diagonal', 'lino_brown'], bedroom: worn ? ['carpet_dirty', 'floor_boards_old'] : ['carpet_pink', 'carpet_beige', 'carpet_blue'], child: ['carpet_blue', 'carpet_beige'], bathroom: ['tiles_white_large', 'tiles_checker', 'lino_brown'], hallway: ['floor_wood_worn', 'floor_parquet_dark', 'lino_brown'], basement: ['concrete_floor', 'concrete_garage'], laundry: ['concrete_floor', 'lino_brown'], attic: ['floor_boards_old'], garage: ['concrete_garage'], workshop: ['concrete_garage'], office: ['carpet_blue', 'carpet_beige', 'lino_brown'], shop: ['tiles_white_large', 'lino_brown', 'terrazzo'], storage: ['concrete_floor'], closet: ['floor_wood_worn'], empty: ['floor_wood_worn'] };
  const fid = (e.floor as string | undefined) ?? look.pick(ruin ? (t === 'kitchen' ? ['lino_old_pattern'] : ['floor_boards_old']) : floors[t] ?? ['floor_wood_worn'], r), floor = tile(fid, { age: 0.2 + age * 0.9 }, '#6b5a46'), surface = (fid && (look.assets.source.items[fid]?.data?.surface as string)) || 'wood';
  const white = ruin ? '#b9b1a0' : worn ? '#cfc5a8' : '#e3dfd2', trim = ruin && look.has('wood_paint_peeling') ? look.tile('wood_paint_peeling', { age: 0.8, tint: '#d9d2c4' }) : look.paint(e.trim ?? (r.chance(0.25) && !worn ? '#8a6244' : r.pick(SKIRT)), { rough: 0.5, age: 0.2 + age * 0.8 });
  let ceiling = ruin ? tile('ceiling_rough', { age: 1, tint: '#c9c0ae' }, white) : tile(r.chance(0.45) && !worn ? 'ceiling_popcorn' : 'wall_paint_white', { tint: white, age: 0.15 + age * 0.8 }, white), lower: RoomLook['lower'], joists = false, skirting = 0.1, crown = t === 'living' || t === 'dining' ? 0.05 : 0;
  if (t === 'bathroom' && !e.wall) lower = { material: tile(ruin ? 'tiles_white_broken' : 'tiles_white_small', { tint: r.pick(['#f0d9d2', '#d5ead9', '#d9e4f0', '#ffffff']), rough: 0.25, age: 0.2 + age * 0.6 }, '#d9dcd4'), height: 1.25, rail: trim };
  if (t === 'hallway' && !ruin && r.chance(0.35)) lower = { material: tile('wood_panel_70s', { age: 0.3 + age * 0.5 }, '#5a3a24'), height: 0.95, rail: trim };
  if (['basement', 'garage', 'workshop', 'storage', 'laundry'].includes(t) && !e.wall) { wall = tile('blocks_concrete', { tint: r.pick(['#ffffff', '#fff4dc']), age: 0.5 + age * 0.5 }, '#8f8a7c'); if (t === 'laundry') wall = paint('#cfcdbd'); skirting = 0; joists = t !== 'laundry'; ceiling = tile('floor_boards_old', { tint: '#b9a68c', age: 0.5 }, '#6b5a46'); }
  if (t === 'attic' && !e.wall) { wall = tile('wood_panel_brown', { age: 0.7, tint: '#d9c8ac' }, '#7a6148'); joists = true; ceiling = wall; skirting = 0; }
  if ((t === 'office' || t === 'shop') && !ruin) ceiling = tile('ceiling_tiles', { age: 0.2 + age * 0.6, tint: '#e9e6da' }, white);
  return { wall, floor, ceiling, trim, lower, joists, skirting, crown, surface, age, broken: e.broken ?? (ruin ? 0.55 : worn ? 0.1 : 0) };
}

let unseen: MeshBasicMaterial | null = null;
export const construct = (s: Spec): BuiltHouse => inPieces(constructing(s));
/** Sets up a house from its plan: walls, doors, lamps, furniture, everything that moves. It stops wherever something else may come in between. */
function* constructing(s: Spec): Generator<unknown, BuiltHouse, void> {
  const { g, plan, rng } = s, look = new Look(g), root = new Group(), b = new Builder(), solids = new Solids(), night = g.sky.night, zones = new Map<string, Object3D>(), system = Buildings.get(g);
  root.name = s.where.replace('place.', ''); root.userData.furnished = true;
  root.position.copy(s.at); root.rotation.y = ((180 - s.facing) * Math.PI) / 180;
  settle(g, root); root.updateMatrixWorld(true);
  const zone = (name: string) => { let z = zones.get(name); if (!z) { zones.set(name, (z = new Group())); z.name = name; root.add(z); } return z; }, zoneOf = (i: number) => 'room ' + i;
  zone('outside'); zone('always');
  const styles = plan.rooms.map((r, i) => { const st = (r.extra.state ?? s.state) as State, u = usualLook(r, st, rng.fork('look' + i), look); return s.looks ? s.looks(r, u, look) : u; });
  const shell: Shell = { plan, b, solids, look, rng: rng.fork('shell'), rooms: styles, outside: s.outside, zone: zoneOf, windows: [], doors: [], flights: [] };
  yield; hang(plan); buildShell(shell); for (const f of shell.flights) (g.world as World).flights.push({ ...f, of: root }); yield;
  const mains = new Mains(system.free()), spots: Record<string, V3> = {}, rooms: (Room | null)[] = [], c: Construction = { mains, outer: [], ground: s.ground ?? groundThere(g, s.at.x, s.at.y, s.at.z), g, root, b, solids, look, rng, plan, shell, zone, rooms, night, spots };

  // Doors.
  const doors: Door[] = [], byOpening = new Map<object, Door>();
  shell.doors.forEach((d) => {
    const o = d.o.o as DoorSpec & { none?: boolean }, w = d.wall, x = w.axis === 'x', name = (i: number) => (i < 0 ? 'outside' : plan.rooms[i].name);
    const swing = swingOf(plan, w, d.o), sign = swing === 'high' ? 1 : -1, J = 0.028, room = swing === 'high' ? w.high : w.low, hinge = hingeOf(w, d.o), age = STATES[(plan.rooms[Math.max(w.low, w.high)].extra.state ?? s.state) as State].age;
    const along = hinge === 'a' ? d.o.a + J + 0.003 : d.o.b - J - 0.003, off = w.c + sign * (HALF - 0.02), at: V3 = x ? [along, d.y, off] : [off, d.y, along], yaw = x ? (hinge === 'a' ? 0 : Math.PI) : hinge === 'a' ? -Math.PI / 2 : Math.PI / 2;
    const tip: V3 = [-Math.sin(yaw), 0, -Math.cos(yaw)], way = (x ? tip[2] : tip[0]) * sign > 0 ? 1 : -1;
    const door = new Door(g, { root: zone('always') as Group, at, yaw, way, width: d.width, height: d.height, rooms: [name(w.low), name(w.high)], look, across: x ? [0, 0, 1] : [1, 0, 0], high: swing === 'high', spec: { age, ...o } });
    if (room >= 0) door.max = Math.min(96, (hinge === 'a' ? d.o.a - w.a : w.b - d.o.b) < 0.2 ? 89 : 96);
    doors.push(door); byOpening.set(d.o, door);
  });

  // Which rooms are lit tonight?
  const lightRng = rng.fork('lights'), order = plan.rooms.map((r, i) => ({ i, k: ({ living: 0.95, kitchen: 0.8, hallway: 0.7, dining: 0.5, bedroom: 0.5, bathroom: 0.4, child: 0.45, office: 0.8, shop: 1, garage: 0.15, basement: 0.25 } as Record<string, number>)[r.type] ?? 0.1 }));
  const lit = plan.rooms.map((r, i) => { const own = r.extra.lights; if (own === 'on' || own === true) return true; if (own === 'off' || own === false) return false; return s.lights === 'on' ? true : s.lights === 'off' ? false : night ? lightRng.chance(r.extra.working ? 0.9 : order[i].k) : ['basement', 'shop', 'office'].includes(r.type) || r.extra.working ? lightRng.chance(0.92) : r.type !== 'closet' && s.state !== 'abandoned' && !shell.windows.some((w) => w.inside === i); }); // by day one needs a lamp only where there is no window: a hall, a laundry, the stairs of a row house

  // Furniture. Doors sweep their arc first, so nothing stands in it.
  const switches: { m: Room; at: V3 | null }[] = [];
  for (const [i, r] of plan.rooms.entries()) {
    const m = new Room({ g, plan, index: i, look, rng: rng.fork('room' + i + r.name), b, solids, zone: zone(zoneOf(i)), zoneName: zoneOf(i), state: (r.extra.state ?? s.state) as State, clutter: r.extra.clutter ?? s.clutter, night, windows: shell.windows.filter((w) => w.inside === i), lit: lit[i], unlit: (r.extra.lights ?? s.lights) === 'off', height: styles[i].ceilingAt, mains, opens: s.opens });
    for (const d of shell.doors) { const w = d.wall; if (w.low !== i && w.high !== i) continue; const high = w.high === i, into = byOpening.get(d.o)!.sweeps(high); m.space.keepDoor(w.axis === 'x' ? d.x : d.wall.c + (high ? HALF : -HALF), w.axis === 'x' ? d.wall.c + (high ? HALF : -HALF) : d.z, d.width, w.axis, high ? 1 : -1, into); if (into) m.space.leaf(byOpening.get(d.o)!.reach); }
    for (const { wall: w, high } of plan.around(i)) for (const o of w.openings) if (o.kind === 'arch') { const q = (o.a + o.b) / 2, e = w.c + (high ? HALF : -HALF); m.space.keepDoor(w.axis === 'x' ? q : e, w.axis === 'x' ? e : q, o.b - o.a, w.axis, high ? 1 : -1, false); }
    rooms.push(m);
    if (r.type !== 'closet') switches.push({ m, at: m.socketsAndSwitch() });
    if (s.furniture && r.extra.furniture !== false) furnish(m); else if (r.type !== 'empty') { m.ceilingLamp(r.type === 'bathroom' ? 'globe' : 'dish'); m.dirt(); } m.wear();
    const own = r.extra.lights ?? s.lights;
    if ((own === 'on' || own === true) && !m.lamps.some((l) => l.lamp.on)) { const l = m.lamps.find((q) => q.works) ?? m.lamps[0]; if (l) { l.works = true; l.lamp.on = true; } } // asked for light: no dead bulbs then
    yield;
  }
  const more = s.extra?.(c); if (more) yield* more; yield;
  // Nobody has to jump: steps to every outside door that has none.
  for (const d of shell.doors) {
    const w = d.wall, y = plan.levels[w.level].y;
    if (w.level !== 0 || (w.low >= 0 && w.high >= 0)) continue;
    const way = w.low < 0 ? -1 : 1, x = w.axis === 'x', face = w.c + way * (s.outside?.depth ?? HALF), q = x ? [d.x, w.c + way * 1.1] : [w.c + way * 1.1, d.z];
    let top = solids.top(q[0], q[1], y + 0.1);
    if (c.ground) { const p = root.localToWorld(new Vector3(q[0], y, q[1])); top = Math.max(top, g.world.ground(p.x, p.z, p.y + 0.3).y - root.position.y); } else if (top === -Infinity) top = s.below ?? y - 0.02;
    const drop = y - top;
    if (drop < 0.25 || drop > 3) continue;
    const n = Math.ceil(drop / 0.19), m = look.has(s.wooden ? 'planks_paint_worn' : 'concrete_grey') ? look.tile(s.wooden ? 'planks_paint_worn' : 'concrete_grey', { age: 0.8, tint: s.wooden ? '#a89a86' : undefined }) : look.paint('#8f8b82', { rough: 0.9 }), W = d.width / 2 + 0.22;
    b.zone = 'outside';
    if (drop > 0.36) for (const e of [-W, W]) { const o = face + way * (0.85 + (n - 1) * 0.28), a = Math.min(face, o), z = Math.max(face, o), h = y - drop + Math.max(0.62, drop + 0.14); if (x) solids.box('concrete', d.x + e - 0.02, y - drop, a, d.x + e + 0.02, h, z); else solids.box('concrete', a, y - drop, d.z + e - 0.02, z, h, d.z + e + 0.02); } // up from the front only
    for (let i = 0; i < n; i++) { const e = face + way * (0.85 + i * 0.28), h = y - 0.015 - (i * drop) / n, a = Math.min(face, e), z = Math.max(face, e); for (const put of [(...k: [number, number, number, number, number, number]) => b.box(m, ...k), (...k: [number, number, number, number, number, number]) => solids.box(s.wooden ? 'wood' : 'concrete', ...k)]) if (x) put(d.x - W, y - drop - 0.25, a, d.x + W, h, z); else put(a, y - drop - 0.25, d.z - W, z, h, d.z + W); }
  }

  // One lamp per window hands the sky into the room.
  for (const w of shell.windows) { const l = g.light.lamp({ kind: 'window', size: [w.width, w.height] }), x = w.wall.axis === 'x'; l.position.set(w.x + (x ? 0 : w.way * 0.035), w.y, w.z + (x ? w.way * 0.035 : 0)); l.rotation.y = x ? (w.way > 0 ? Math.PI : 0) : w.way > 0 ? -Math.PI / 2 : Math.PI / 2; l.level = s.windowLight ?? 0.8; zone('always').add(l); }

  // Make it solid: what people bump into, and what tells them their way.
  const harden = () => { unseen ??= new MeshBasicMaterial(); for (const { surface, mesh } of solids.meshes(unseen)) { root.add(mesh); g.world.add(mesh, { solid: 'mesh', surface: surface as any }); } };
  for (const m of [...(b.meshes('terrain').get('terrain')?.children ?? [])]) { zone('terrain').add(m); g.world.add(m, { solid: 'mesh', surface: ((m as Mesh).material as any).userData.ground ?? 'grass' }); }
  yield; harden(); root.updateMatrixWorld(true); yield;
  const building: Building = { root, mains, uses: [], plan, doors, names: plan.rooms.map((r) => r.name), zones, zoneOf, outer: c.outer, tvs: rooms.flatMap((m) => m?.tvs ?? []), spaces: rooms.map((m) => m?.space ?? null), portals: plan.walls.flatMap((w: Wall) => w.openings.map((o) => ({ a: w.low, b: w.high, axis: w.axis, c: w.c, from: o.a, to: o.b, level: w.level, door: byOpening.get(o) ?? null, window: o.kind === 'window', veil: shell.windows.find((q) => q.o === o)?.veil ?? null }))) };
  system.add(building);
  // In the evening the rooms somebody would be in are lit, in the morning they go dark.
  if (s.lights === 'some') { const evening = rng.fork('evening'), used = plan.rooms.map((_, i) => evening.chance(order[i].k)); system.dusk.push({ of: root, go: (dark) => rooms.forEach((m, i) => { if (m && used[i] && !m.info.extra.working) for (const l of m.lamps) mains.set(l.lamp, dark && l.works); }) }); }
  yield* system.learning(building);
  // Chairs reach further than the plan thinks: what still blocks a way is taken out again, small things first, and what stands on it goes along. Where that was a table a small one by the wall takes its place.
  for (const [i, m] of rooms.entries()) {
    if (!m || m.space.passable()) continue;
    const clear = (): Object3D | null => {
      const list = m.props.filter((o) => o.parent).map((o) => { const k = new Box3().setFromObject(o).applyMatrix4(new Matrix4().copy(root.matrixWorld).invert()); return { o, line: [k.min.x, k.min.z, k.max.x, k.max.z] as const, big: (k.max.x - k.min.x) * (k.max.z - k.min.z) }; }).sort((p, q) => p.big - q.big);
      let table: Object3D | null = null; for (const k of m.space.clearing(list.map((q) => q.line))) { const { o } = list[k]; if (m.takeAway(o) > 0.9 && /table/.test(o.name)) table = o; } return table;
    };
    if (clear() && byTheWall(m)) { harden(); root.updateMatrixWorld(true); system.learn(building, i); if (!m.space.passable()) clear(); }
    yield;
  }
  // Merge what was drawn.
  for (const [name, group] of b.meshes()) zone(name).add(...group.children);
  yield; root.updateMatrixWorld(true);
  for (const z of zones.values()) z.traverse((o) => { if ((o as Mesh).isMesh && !isDoor(o)) o.matrixAutoUpdate = false; });

  for (const { m, at } of switches) { const list = m.lamps.filter((l) => !l.own); if (at && list.some((l) => l.works)) { const p = root.localToWorld(new Vector3(...at)); building.uses.push(g.player.usable(p, { weak: true, label: 'Light switch', reach: 1.1, when: () => mains.on, use: () => toggle(g, list, p, mains) })); } }

  // What the game gets to work with.
  const shut = new Set(plan.rooms.filter((r) => r.extra.closet !== undefined).map((r) => r.name)), square = Math.abs(Math.sin(root.rotation.y * 2)) < 1e-9; // else two corners do not tell how far a room reaches
  const views: Record<string, number> = {}, windows: BuiltHouse['windows'] = [], world = (p: V3) => root.localToWorld(new Vector3(...p)), info: Record<string, RoomInfo> = {}, out: Record<string, Vector3> = {};
  /** A closet cut out of a room counts as that room; it is no place of its own. */
  const host = (i: number): number => (i >= 0 ? (plan.rooms[i].extra.closet as number | undefined) ?? i : i), nameAt = (p: Vector3): string | null => { const i = host(system.roomNear(building, p)); return i < 0 ? null : plan.rooms[i].name; };
  const later = rng.fork('asked later'); // what a game asks for changes nothing in the house
  for (const [i, r] of plan.rooms.entries()) {
    if (host(i) !== i) continue; yield;
    const m = rooms[i]!, L = plan.levels[r.level], lamps: RoomLamp[] = m.lamps, { x0, z0, x1, z1 } = m.space, top = L.y + L.height, box = [world([x0, L.y, z0]), world([x1, top, z1]), ...(square ? [] : [world([x0, L.y, z1]), world([x1, top, z0])])];
    // Of the places with the most free floor round them the one from which most of the room is seen, if one really gets there from the door.
    const walls = { min: box.reduce((p, q) => p.min(q), box[0].clone()), max: box.reduce((p, q) => p.max(q), box[0].clone()) }, ins = doors.filter((d) => d.rooms.includes(r.name) && !d.rooms.some((n) => shut.has(n))).map((d) => d.sides[d.rooms[0] === r.name ? 0 : 1]);
    const list = m.space.roomy().map((q) => { const p = world([q.x, L.y, q.z]), v = outlook(g, p, walls); return { p, v, score: v.score + q.free * 4 }; }).sort((p, q) => q.score - p.score);
    let best = list.find(({ p }) => ins.every((d) => { const w = g.world.path(d, p), e = w[w.length - 1]; return e && Math.hypot(e.x - p.x, e.z - p.z) < 0.25; })) ?? list[0];
    if (!best) { const any = m.space.stand({ far: true }), p = world([any.x, L.y, any.z]); best = { p, v: outlook(g, p, walls), score: 0 }; }
    const at = best.p; views[r.name] = best.v.heading;
    out[r.name] = at;
    for (const [k, p] of Object.entries(m.spots)) out[k === 'table' || k === 'bed' ? (out[k] ? `${r.name}_${k}` : k) : k] = world([p[0], L.y + p[1], p[2]]);
    const corner = m.space.stand({ near: { x: m.space.x0 + 0.5, z: m.space.z0 + 0.5 } }); out[`${r.name}_corner`] = world([corner.x, L.y, corner.z]);
    info[r.name] = { name: r.name, type: r.type, at, min: walls.min, max: walls.max, lamps: lamps.map((l) => l.lamp), light: (on) => toggle(g, lamps, at, mains, on), wall: (what: string | number, more: object | number = {}, rest: object = {}) => {
      const own = typeof what === 'string' ? m.foot(what) : null; if (typeof what === 'string' && !own) fail('room.wall', `there is no thing called "${what}" here`, 'write its name as a plain string somewhere (./gecam find lists them), or give width and depth in metres: room.wall(1.1, 0.5).');
      const q = options('room.wall', own ? { width: own.w, depth: own.d, height: own.h, ...(more as object) } : { width: what, depth: more, ...rest }, { width: 'positive', depth: 'positive', height: ['positive', 1.8], front: ['number', 0], near: 'point?' }), n = q.near && root.worldToLocal(g.world.point(q.near)), f = m.space.more(q.width, q.depth, q.height, { front: q.front, near: n ? { x: n.x, z: n.z } : null, rng: later }); if (!f) return null;
      const p = own ? m.from(f, -own.x, -own.z) : f; return { at: world([p.x, L.y, p.z]), facing: (((f.facing + s.facing - 180) % 360) + 360) % 360 }; }, free: (count = 1) => m.space.places(count, later).map((q) => world([q.x, L.y, q.z])), contains: (p) => host(system.roomNear(building, p)) === i };
  }
  yield;
  const depth = (d: Door) => root.worldToLocal(new Vector3().copy(d.position)).z, front = doors.filter((d) => d.rooms.includes('outside')).sort((p, q) => depth(q) - depth(p))[0] ?? doors[0]; // the front looks along +z
  const within = (p: Vector3) => { const i = host(system.room(building, p)); return i < 0 ? undefined : info[plan.rooms[i].name]; };
  // Where customers come in: an open archway counts, if it lies in front of every door.
  const arch = plan.walls.flatMap((w) => (w.level === 0 && w.axis === 'x' && (w.low < 0 || w.high < 0) ? w.openings.filter((o) => o.kind === 'arch').map((o) => ({ x: (o.a + o.b) / 2, z: w.c, way: w.high < 0 ? 1 : -1 })) : [])).filter((a) => g.world.sees(world([a.x, plan.levels[0].y + 1, a.z - 0.5]), world([a.x, plan.levels[0].y + 1, a.z + 0.5]))).sort((p, q) => q.z - p.z)[0];
  if (arch && arch.way > 0 && (!front || arch.z > depth(front) + 0.5)) {
    const y = plan.levels[0].y; out.door = world([arch.x, y, arch.z + 1.6]); out.door.y = g.world.ground(out.door.x, out.door.z, out.door.y + 0.4).y; views.door = g.world.heading(world([arch.x, y, arch.z]), out.door); out.entry = world([arch.x, y, arch.z - 0.8]); views.entry = outlook(g, out.entry, within(out.entry)).heading;
  } else if (front) {
    // Outside the front door as far back as the landing allows, looking at it; and just inside, looking into the house.
    const o = front.rooms[0] === 'outside' ? 0 : 1, away = front.sides[o].clone().sub(front.position).setY(0).normalize(), y = front.position.y;
    let far = 0.75;
    for (let k = 0.9; k <= 1.8; k += 0.15) { const p = front.position.clone().addScaledVector(away, k); if (Math.abs(g.world.ground(p.x, p.z, y + 0.4).y - y) > 0.06 || !g.world.sees(front.sides[o].clone().setY(y + 1), p.clone().setY(y + 1))) break; far = k; }
    out.door = front.position.clone().addScaledVector(away, far); views.door = g.world.heading(front.position, out.door);
    out.entry = front.sides[1 - o].clone(); views.entry = outlook(g, out.entry, within(out.entry)).heading;
  }
  for (const [k, p] of Object.entries(spots)) out[k] = world(p);
  // Places at the windows, those that look out to the front first. Every window has one, if need be a step further in, so that window3 is the same window whatever stands before the others.
  { const list = shell.windows.map((q) => ({ q, front: q.wall.axis === 'x' && q.way < 0 ? 0 : 1 })).sort((p, q) => p.front - q.front || p.q.level - q.q.level || p.q.x - q.q.x); let n = 0;
    for (const { q } of list) { const m = rooms[q.inside], x = q.wall.axis === 'x', y = plan.levels[q.level].y, wx = x ? q.x : q.wall.c + q.way * 0.6, wz = x ? q.wall.c + q.way * 0.6 : q.z; if (!m) continue; const s0 = m.space.close(wx, wz, 0.4) ?? m.space.close(wx, wz, 0.9) ?? m.space.close(wx, wz, 1.6) ?? m.space.stand({ near: { x: wx, z: wz } }); const at = world([s0.x, y, s0.z]), look = world(x ? [q.x, y, q.wall.c - q.way * 9] : [q.wall.c - q.way * 9, y, q.z]), name = `window${++n}`; windows.push({ name, at, facing: g.world.heading(look, at), room: plan.rooms[q.inside].name, level: q.level, open: q.o.o.style === 'open', pane: world([q.x, y, q.z]), veil: q.veil }); out[name] = at.clone(); views[name] = windows[n - 1].facing; } }
  yield; for (const [k, p] of Object.entries(out)) { const r = info[k.replace(/_corner$/, '')]; views[k] ??= outlook(g, p, k.endsWith('_corner') ? r : undefined).heading; } yield;
  const { closets, hides } = hidden(g, plan, rooms, doors, world), where = hides.map((h) => system.room(building, h.at));
  const names = Object.keys(info), house: BuiltHouse = {
    object: root, spots: out, doors, rooms: info, views, windows,
    contains: (p) => system.roomNear(building, p) >= 0,
    roomAt: nameAt, closets, opens: [],
    get hides() { const me = g.player as unknown as { started: boolean; position: Vector3 }, on = me.started ? system.within(building, me.position) : system.open(building); return listed(s.where, 'hiding place', hides.filter((_, i) => on.has(where[i])), (h) => `${h.kind} in ${h.room}`, ' that can be reached as the doors stand'); },
    lights(on) { for (const m of rooms) if (m) for (const l of m.lamps) mains.set(l.lamp, on && l.works); sfx(g, 'switch_light', root.position); },
    get power() { return mains.on; }, set power(on) { mains.on = on; },
    door(p, q) { const fits = (x: Door) => x.rooms.includes(p!) && (q === undefined || x.rooms.includes(q)), d = p === undefined ? front : doors.find((x) => fits(x) && !x.rooms.some((n) => shut.has(n))) ?? doors.find(fits); if (!d) throw new Error(`${s.where}: there is no door ${p ? `between "${p}" and "${q ?? 'anything'}"` : 'at all'}\n  Fix: doors join ${doors.map((x) => x.rooms.join(' and ')).join('; ') || 'nothing here'}. Rooms: ${names.join(', ')}.`); return d; },
  };
  const opens = rooms.flatMap((m, i) => (m?.openings ?? []).filter((o) => o.object.parent).map((o) => Object.assign(o, { room: plan.rooms[host(i)].name })));
  s.after?.(c, house);
  for (const [k, p] of Object.entries(out)) views[k] ??= outlook(g, p).heading; // spots the builder has added
  return Object.assign(house, { spots: named(s.where, 'spot', out), views: named(s.where, 'spot', views), rooms: named(s.where, 'room', info), closets: listed(s.where, 'closet', closets, (c) => `in ${c.room}`), windows: listed(s.where, 'window', windows, (w) => `in ${w.room}`), opens: listed(s.where, 'thing that opens', opens, (o) => `${o.kind} in ${o.room}`, s.opens ? '' : ': say opens: true where you build it') });
}
/** Closets, and other places where whoever comes in does not see one at once. */
function hidden(g: Game, plan: Plan, rooms: (Room | null)[], doors: Door[], world: (p: V3) => Vector3): { closets: Closet[]; hides: Hide[] } {
  /** Before a door, on this side of it: out of its swing, where a body has room. */
  const before = (d: Door, side: number): Vector3 => {
    const i = plan.rooms.findIndex((r) => r.name === d.rooms[side]), p = d.position, s = d.sides[side], n = new Vector3(s.x - p.x, 0, s.z - p.z).normalize(), inv = d.object.parent!;
    for (const far of [d.width + 0.4, 1, 0.85, 1.5]) for (const e of [0, 0.3, -0.3, 0.6, -0.6]) { const q = inv.worldToLocal(new Vector3(p.x + n.x * far - n.z * e, p.y, p.z + n.z * far + n.x * e)), f = i >= 0 && plan.at(plan.rooms[i].level, q.x, q.z) === i ? rooms[i]?.space.close(q.x, q.z, 0.2) : null; if (f) return world([f.x, plan.levels[plan.rooms[i].level].y, f.z]); }
    return s.clone();
  };
  const closets: Closet[] = [], hides: Hide[] = [], up = (p: Vector3, h: number) => p.clone().setY(p.y + h), floor = (i: number) => plan.levels[plan.rooms[i].level].y;
  plan.rooms.forEach((r, i) => {
    if (r.type !== 'closet') return;
    const m = rooms[i], door = doors.find((d) => d.rooms.includes(r.name)); if (!m || !door) return;
    const c = r.extra.closet !== undefined ? { x: (m.space.x0 + m.space.x1) / 2, z: (m.space.z0 + m.space.z1) / 2 } : m.space.stand({ far: true }), at = world([c.x, floor(i), c.z]);
    const k = door.rooms[0] === r.name ? 0 : 1; if (r.extra.closet !== undefined) door.sides[k].copy(at); // no room for a whole step
    closets.push({ door, at, facing: g.world.heading(door.position, at), room: door.rooms[1 - k], front: before(door, 1 - k) });
  });
  for (const c of closets) hides.push({ kind: 'closet', at: c.at.clone(), facing: c.facing, room: c.room, low: false, door: c.door, front: c.front });
  /** Free floor near a point of a room, on foot from its doors. */
  const free = (i: number, x: number, z: number, reach: number): Vector3 | null => { const p = plan.at(plan.rooms[i].level, x, z) === i ? rooms[i]?.space.close(x, z, reach) : null; return p ? world([p.x, floor(i), p.z]) : null; };
  // Under the stairs: where the flight ends in the air there is a corner behind it.
  for (const s of plan.stairs) { const [x0, z0, x1, z1] = s.rect, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, e = 0.5, q = s.up === 'n' ? [cx, z0 - e] : s.up === 's' ? [cx, z1 + e] : s.up === 'e' ? [x1 + e, cz] : [x0 - e, cz], far = [q[0] + (q[0] - cx) * 0.01 + Math.sign(Math.round((q[0] - cx) * 10)) * 0.35, q[1] + Math.sign(Math.round((q[1] - cz) * 10)) * 0.35]; if (plan.at(s.level, far[0], far[1]) !== s.room) continue; const at = free(s.room, q[0], q[1], 0.25); if (at) hides.push({ kind: 'under the stairs', at, facing: outlook(g, at).heading, room: plan.rooms[s.room].name, low: false, door: null }); }
  // Behind the door, on the side of the hinges, where the open leaf covers one; else on the other side, out of sight until somebody is in the room.
  for (const d of doors) {
    const into = d.sweeps(true) ? 1 : 0, name = d.rooms[into], i = plan.rooms.findIndex((r) => r.name === name); if (i < 0 || plan.rooms[i].type === 'closet' || closets.some((c) => c.door === d)) continue;
    const inv = d.object.parent!, mid = inv.worldToLocal(d.position.clone()), hinge = d.object.position, along = Math.abs(hinge.x - mid.x) > Math.abs(hinge.z - mid.z), s = Math.sign(along ? hinge.x - mid.x : hinge.z - mid.z), side = inv.worldToLocal(d.sides[into].clone()).sub(mid), k = d.width / 2 + 0.36, w = 0.42 / SIDE, from = d.sides[1 - into], over = d.sides[0].clone().sub(d.sides[1]).setY(0).normalize(), a = new Vector3(-over.z, 0, over.x);
    for (const e of [s, -s]) {
      const at = free(i, mid.x + (along ? e * k : 0) + side.x * w, mid.z + (along ? 0 : e * k) + side.z * w, 0.2);
      if (!at || [0, 0.3, -0.3].some((q) => g.world.sees(up(from, 1.6).addScaledVector(a, q), up(at, 1.35), [d.solid]))) continue; // no room, or seen past the frame
      hides.push({ kind: e === s ? 'behind the door' : 'beside the door', at, facing: g.world.heading(d.position, at), room: name, low: false, door: d }); break;
    }
  }
  // Behind furniture that stands away from the wall, seen from every door over its back only.
  rooms.forEach((m, i) => { if (m) for (const b of m.behind) { const at = free(i, b.x, b.z, 0.2); if (!at) continue; const eyes = doors.filter((d) => d.rooms.includes(m.info.name) && !closets.some((c) => c.door === d)).map((d) => up(d.sides[d.rooms[0] === m.info.name ? 0 : 1], 1.6)); if (eyes.some((e) => g.world.sees(e, up(at, 0.45)))) continue; const w = world([b.x, floor(i), b.z]), f = world([b.x + Math.sin((b.facing * Math.PI) / 180), floor(i), b.z - Math.cos((b.facing * Math.PI) / 180)]); hides.push({ kind: b.kind, at, facing: g.world.heading(f, w), room: m.info.name, low: true, door: null }); } });
  return { closets, hides };
}
function isDoor(o: Object3D | null): boolean { for (; o; o = o.parent) if (o.name === 'door') return true; return false; }
/** Turns `at` and `facing` options into a place for the building. */
export function placeOf(g: Game, at: Place, facing: Facing): { at: Vector3; facing: number } { const p = g.world.point(at); return { at: p, facing: g.world.heading(facing, p) }; }

/** Which way there is most to see from a place, at eye height: far, and with things standing in view. The score says how much. */
export function outlook(g: Game, p: Vector3, inside?: { min: Vector3; max: Vector3 }): { heading: number; score: number } {
  const N = 20, eye = p.clone().setY(p.y + 1.5), d = Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2, h = g.world.ray(eye, new Vector3(Math.sin(a), -0.09, -Math.cos(a)), 14, { people: false }); let far = Math.min(11, h?.distance ?? 11); if (inside) { const X = Math.sin(a), Z = -Math.cos(a), tx = X > 1e-3 ? (inside.max.x - p.x) / X : X < -1e-3 ? (inside.min.x - p.x) / X : 99, tz = Z > 1e-3 ? (inside.max.z - p.z) / Z : Z < -1e-3 ? (inside.min.z - p.z) / Z : 99; far = Math.min(far, tx + 0.4, tz + 0.4); }
    const low = g.world.ray(eye, new Vector3(Math.sin(a), -0.5, -Math.cos(a)), 6, { people: false }), up = low ? low.point.y - p.y : 0; // furniture shows below eye level
    return far + (up > 0.25 && up < 1.3 && low!.distance > 0.9 ? 1.7 : 0); }); // in a room, what lies beyond its windows does not count
  let best = 0, score = -1;
  for (let i = 0; i < N; i++) { const s = [0.45, 0.85, 1, 0.85, 0.45].reduce((q, w, k) => q + w * d[(i + k - 2 + N) % N], 0); if (s > score) { score = s; best = i; } }
  return { heading: (best / N) * 360, score };
}
