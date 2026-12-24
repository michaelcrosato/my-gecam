import { Box3, Group, Matrix4, Mesh, MeshBasicMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { Built, Facing, Game, Place } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { Lamp } from '../../light/lamps.ts';
import { Door, type DoorSpec, sfx } from './doors.ts';
import { Room, STATES, type State } from './furnish.ts';
import { Look } from './look.ts';
import { Builder, Solids, type V3 } from './mesh.ts';
import { HALF, type Plan, type PlanRoom, type RoomType, type Wall } from './plan.ts';
import { furnish } from './recipes.ts';
import { buildShell, type OutsideLook, type RoomLook, type Shell, swingOf } from './shell.ts';
import { groundThere } from './surround.ts';
import { Buildings, type Building, type RoomLamp, toggle } from './system.ts';

export interface RoomInfo {
  readonly name: string; readonly type: RoomType;
  /** A free place to stand. */
  readonly at: Vector3;
  readonly min: Vector3; readonly max: Vector3;
  readonly lamps: Lamp[];
  /** Switches everything in the room on or off, or the other way round. */
  light(on?: boolean): void;
  contains(p: Vector3): boolean;
}
export interface BuiltHouse extends Built {
  readonly doors: Door[];
  /** The door between two rooms, or to 'outside': door('living', 'kitchen'). Without names: the front door. */
  door(a?: string, b?: string): Door;
  readonly rooms: Record<string, RoomInfo>;
  /** Name of the room a point is in, or null. */
  roomAt(p: Vector3): string | null;
  /** All lamps of the house at once. */
  lights(on: boolean): void;
}
export interface Spec {
  g: Game; where: string; at: Vector3; facing: number; plan: Plan; state: State; rng: Random; outside: OutsideLook | null; furniture: boolean; clutter?: number;
  /** Which rooms are lit after dark: 'some' looks lived in. */
  lights: 'some' | 'on' | 'off';
  /** Walls, floors and so on by room instead of the usual choice. */
  looks?: (room: PlanRoom, usual: RoomLook, look: Look) => RoomLook;
  /** More geometry outside, drawn into the zone 'outside'; and things to place once the house stands. */
  extra?: (c: Construction) => void;
  after?: (c: Construction, house: BuiltHouse) => void;
  windowLight?: number;
  /** Height of the ground outside, from the floor, where neither the world nor the builder has put any yet; and whether steps are of wood. */
  below?: number; wooden?: boolean;
  /** Set when the caller knows that ground is there already. */
  ground?: boolean;
}
export interface Construction { /** There was ground here before. */ ground?: boolean; g: Game; root: Group; b: Builder; solids: Solids; look: Look; rng: Random; plan: Plan; shell: Shell; zone: (name: string) => Object3D; rooms: (Room | null)[]; night: boolean; spots: Record<string, V3> }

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
/** Sets up a house from its plan: walls, doors, lamps, furniture, everything that moves. */
export function construct(s: Spec): BuiltHouse {
  const { g, plan, rng } = s, look = new Look(g), root = new Group(), b = new Builder(), solids = new Solids(), night = g.sky.night, zones = new Map<string, Object3D>(), system = Buildings.get(g);
  root.name = s.where.replace('place.', '');
  root.position.copy(s.at); root.rotation.y = ((180 - s.facing) * Math.PI) / 180;
  g.scene.add(root); root.updateMatrixWorld(true);
  const zone = (name: string) => { let z = zones.get(name); if (!z) { zones.set(name, (z = new Group())); z.name = name; root.add(z); } return z; }, zoneOf = (i: number) => 'room ' + i;
  zone('outside'); zone('always');
  const styles = plan.rooms.map((r, i) => { const st = (r.extra.state ?? s.state) as State, u = usualLook(r, st, rng.fork('look' + i), look); return s.looks ? s.looks(r, u, look) : u; });
  const shell: Shell = { plan, b, solids, look, rng: rng.fork('shell'), rooms: styles, outside: s.outside, zone: zoneOf, windows: [], doors: [] };
  buildShell(shell);
  const spots: Record<string, V3> = {}, rooms: (Room | null)[] = [], c: Construction = { ground: s.ground ?? groundThere(g, s.at.x, s.at.y, s.at.z), g, root, b, solids, look, rng, plan, shell, zone, rooms, night, spots };

  // Doors.
  const doors: Door[] = [], byOpening = new Map<object, Door>();
  shell.doors.forEach((d) => {
    const o = d.o.o as DoorSpec & { none?: boolean }, w = d.wall, x = w.axis === 'x', name = (i: number) => (i < 0 ? 'outside' : plan.rooms[i].name);
    const swing = swingOf(plan, w, d.o), sign = swing === 'high' ? 1 : -1, J = 0.028, room = swing === 'high' ? w.high : w.low, nearA = d.o.a - w.a < w.b - d.o.b, hinge = o.hinge ?? (nearA ? 'a' : 'b'), age = STATES[(plan.rooms[Math.max(w.low, w.high)].extra.state ?? s.state) as State].age;
    const along = hinge === 'a' ? d.o.a + J + 0.003 : d.o.b - J - 0.003, off = w.c + sign * (HALF - 0.02), at: V3 = x ? [along, d.y, off] : [off, d.y, along], yaw = x ? (hinge === 'a' ? 0 : Math.PI) : hinge === 'a' ? -Math.PI / 2 : Math.PI / 2;
    const tip: V3 = [-Math.sin(yaw), 0, -Math.cos(yaw)], way = (x ? tip[2] : tip[0]) * sign > 0 ? 1 : -1;
    const door = new Door(g, { root: zone('always') as Group, at, yaw, way, width: d.width, height: d.height, rooms: [name(w.low), name(w.high)], look, across: x ? [0, 0, 1] : [1, 0, 0], high: swing === 'high', spec: { age, ...o } });
    if (room >= 0) door.max = Math.min(96, (hinge === 'a' ? d.o.a - w.a : w.b - d.o.b) < 0.2 ? 89 : 96);
    doors.push(door); byOpening.set(d.o, door);
  });

  // Which rooms are lit tonight?
  const lightRng = rng.fork('lights'), order = plan.rooms.map((r, i) => ({ i, k: ({ living: 0.95, kitchen: 0.8, hallway: 0.7, dining: 0.5, bedroom: 0.5, bathroom: 0.4, child: 0.45, office: 0.8, shop: 1, garage: 0.15, basement: 0.25 } as Record<string, number>)[r.type] ?? 0.1 }));
  const lit = plan.rooms.map((r, i) => { const own = r.extra.lights; if (own === 'on' || own === true) return true; if (own === 'off' || own === false) return false; return s.lights === 'on' ? true : s.lights === 'off' ? false : night ? lightRng.chance(r.extra.working ? 0.9 : order[i].k) : ['basement', 'shop', 'office'].includes(r.type) || r.extra.working ? lightRng.chance(0.92) : false; });

  // Furniture. Doors sweep their arc first, so nothing stands in it.
  const switches: { m: Room; at: V3 | null }[] = [];
  plan.rooms.forEach((r, i) => {
    const m = new Room({ g, plan, index: i, look, rng: rng.fork('room' + i + r.name), b, solids, zone: zone(zoneOf(i)), zoneName: zoneOf(i), state: (r.extra.state ?? s.state) as State, clutter: r.extra.clutter ?? s.clutter, night, windows: shell.windows.filter((w) => w.inside === i), lit: lit[i], height: styles[i].ceilingAt });
    for (const d of shell.doors) { const w = d.wall; if (w.low !== i && w.high !== i) continue; const high = w.high === i, into = byOpening.get(d.o)!.sweeps(high); m.space.keepDoor(w.axis === 'x' ? d.x : d.wall.c + (high ? HALF : -HALF), w.axis === 'x' ? d.wall.c + (high ? HALF : -HALF) : d.z, d.width, w.axis, high ? 1 : -1, into); }
    for (const { wall: w, high } of plan.around(i)) for (const o of w.openings) if (o.kind === 'arch') { const q = (o.a + o.b) / 2, e = w.c + (high ? HALF : -HALF); m.space.keepDoor(w.axis === 'x' ? q : e, w.axis === 'x' ? e : q, o.b - o.a, w.axis, high ? 1 : -1, false); }
    rooms.push(m);
    if (r.type !== 'closet') switches.push({ m, at: m.socketsAndSwitch() });
    if (s.furniture && r.extra.furniture !== false) furnish(m); else if (r.type !== 'empty') { m.ceilingLamp(r.type === 'bathroom' ? 'globe' : 'dish'); m.dirt(); }
  });
  s.extra?.(c);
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
    for (let i = 0; i < n; i++) { const e = face + way * (0.85 + i * 0.28), h = y - 0.015 - (i * drop) / n, a = Math.min(face, e), z = Math.max(face, e); for (const put of [(...k: [number, number, number, number, number, number]) => b.box(m, ...k), (...k: [number, number, number, number, number, number]) => solids.box(s.wooden ? 'wood' : 'concrete', ...k)]) if (x) put(d.x - W, y - drop - 0.25, a, d.x + W, h, z); else put(a, y - drop - 0.25, d.z - W, z, h, d.z + W); }
  }

  // One lamp per window hands the sky into the room.
  for (const w of shell.windows) { const l = g.light.lamp({ kind: 'window', size: [w.width, w.height] }), x = w.wall.axis === 'x'; l.position.set(w.x + (x ? 0 : w.way * 0.035), w.y, w.z + (x ? w.way * 0.035 : 0)); l.rotation.y = x ? (w.way > 0 ? Math.PI : 0) : w.way > 0 ? -Math.PI / 2 : Math.PI / 2; l.level = s.windowLight ?? 0.8; zone('always').add(l); }

  // Merge what was drawn, make it solid.
  for (const [name, group] of b.meshes()) { const z = zone(name); for (const m of [...group.children]) { z.add(m); if (name === 'terrain') g.world.add(m, { solid: 'mesh', surface: ((m as Mesh).material as any).userData.ground ?? 'grass' }); } }
  unseen ??= new MeshBasicMaterial();
  for (const { surface, mesh } of solids.meshes(unseen)) { root.add(mesh); g.world.add(mesh, { solid: 'mesh', surface: surface as any }); }
  root.updateMatrixWorld(true);
  for (const z of zones.values()) z.traverse((o) => { if ((o as Mesh).isMesh && !isDoor(o)) o.matrixAutoUpdate = false; });

  const building: Building = { root, plan, doors, names: plan.rooms.map((r) => r.name), zones, zoneOf, tvs: rooms.flatMap((m) => m?.tvs ?? []), spaces: rooms.map((m) => m?.space ?? null), portals: plan.walls.flatMap((w: Wall) => w.openings.map((o) => ({ a: w.low, b: w.high, axis: w.axis, c: w.c, from: o.a, to: o.b, level: w.level, door: byOpening.get(o) ?? null, window: o.kind === 'window' }))) };
  system.add(building);
  system.learn(building);
  // Chairs reach further than the plan thinks: what still blocks a way is taken out again, small things first.
  for (const m of rooms) {
    if (!m || m.space.passable()) continue;
    const list = m.props.filter((o) => o.parent).map((o) => { const k = new Box3().setFromObject(o).applyMatrix4(new Matrix4().copy(root.matrixWorld).invert()); return { o, line: [k.min.x, k.min.z, k.max.x, k.max.z] as const, big: (k.max.x - k.min.x) * (k.max.z - k.min.z) }; }).sort((p, q) => p.big - q.big);
    for (const k of m.space.clearing(list.map((q) => q.line))) { g.world.remove(list[k].o); list[k].o.removeFromParent(); }
  }

  for (const { m, at } of switches) if (at && m.lamps.some((l) => l.works)) { const p = root.localToWorld(new Vector3(...at)); g.player.usable(p, { label: 'Light switch', reach: 1.1, use: () => toggle(g, m.lamps, p) }); }

  // What the game gets to work with.
  const world = (p: V3) => root.localToWorld(new Vector3(...p)), info: Record<string, RoomInfo> = {}, out: Record<string, Vector3> = {};
  plan.rooms.forEach((r, i) => {
    const m = rooms[i]!, L = plan.levels[r.level], stand = m.space.stand({ far: true }), lamps: RoomLamp[] = m.lamps, at = world([stand.x, L.y, stand.z]), box = [world([m.space.x0, L.y, m.space.z0]), world([m.space.x1, L.y + L.height, m.space.z1])];
    out[r.name] = at;
    for (const [k, p] of Object.entries(m.spots)) out[k === 'table' || k === 'bed' ? (out[k] ? `${r.name}_${k}` : k) : k] = world([p[0], L.y + p[1], p[2]]);
    const corner = m.space.stand({ near: { x: m.space.x0 + 0.5, z: m.space.z0 + 0.5 } }); out[`${r.name}_corner`] = world([corner.x, L.y, corner.z]);
    info[r.name] = { name: r.name, type: r.type, at, min: new Vector3(Math.min(box[0].x, box[1].x), box[0].y, Math.min(box[0].z, box[1].z)), max: new Vector3(Math.max(box[0].x, box[1].x), box[1].y, Math.max(box[0].z, box[1].z)), lamps: lamps.map((l) => l.lamp), light: (on) => toggle(g, lamps, at, on), contains: (p) => system.room(building, p) === i };
  });
  const front = doors.find((d) => d.rooms.includes('outside') && (d as any).front) ?? doors.find((d) => d.rooms.includes('outside')) ?? doors[0];
  if (front) out.door = front.sides[front.rooms[0] === 'outside' ? 0 : 1].clone();
  for (const [k, p] of Object.entries(spots)) out[k] = world(p);
  const names = Object.keys(info), house: BuiltHouse = {
    object: root, spots: out, doors, rooms: info,
    contains: (p) => system.room(building, p) >= 0,
    roomAt: (p) => { const i = system.room(building, p); return i < 0 ? null : plan.rooms[i].name; },
    lights(on) { for (const m of rooms) if (m) for (const l of m.lamps) l.lamp.on = on && l.works; sfx(g, 'switch_light', root.position); },
    door(p, q) { const d = p === undefined ? front : doors.find((x) => x.rooms.includes(p) && (q === undefined || x.rooms.includes(q))); if (!d) throw new Error(`${s.where}: there is no door ${p ? `between "${p}" and "${q ?? 'anything'}"` : 'at all'}\n  Fix: doors join ${doors.map((x) => x.rooms.join(' and ')).join('; ') || 'nothing here'}. Rooms: ${names.join(', ')}.`); return d; },
  };
  s.after?.(c, house);
  return house;
}
function isDoor(o: Object3D | null): boolean { for (; o; o = o.parent) if (o.name === 'door') return true; return false; }
/** Turns `at` and `facing` options into a place for the building. */
export function placeOf(g: Game, at: Place, facing: Facing): { at: Vector3; facing: number } { const p = g.world.point(at); return { at: p, facing: g.world.heading(facing, p) }; }
