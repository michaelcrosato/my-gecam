import { Vector3 } from 'three/webgpu';
import type { Facing, Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { follows } from '../../core/link.ts';
import type { Random } from '../../core/random.ts';
import { driverOf } from '../../core/seats.ts';
import type { World } from '../../world/index.ts';
import { type BuiltHouse, type Construction, construct, placeOf } from './assemble.ts';
import { maybe } from './doors.ts';
import type { State } from './furnish.ts';
import { Look } from './look.ts';
import type { Builder, Solids, V3 } from './mesh.ts';
import type { OpenPart } from '../../props/opens.ts';
import { boardFence, front, type FrontHole, gable, Garden, garageDoor, patch, seasonOf, steps, tileOr, Trees, wire } from './outside.ts';
import { HALF, Plan, type PlanRoom, type RoomType } from './plan.ts';
import { insideCloset, party } from './recipes.ts';
import { nameRooms, openUp, skin, STATE_RULE } from './rooms.ts';
import { SEED, seeded } from './seed.ts';
import { surround } from './surround.ts';
import { atDusk, Buildings } from './system.ts';
import { sow } from './turf.ts';

export interface HouseOptions {
  at?: Place; facing?: Facing;
  /** 'colonial' has two storeys, 'ranch' one. */
  kind?: 'colonial' | 'ranch';
  state?: State; clutter?: number; lights?: 'some' | 'on' | 'off';
  /** Fridge, cooker, wardrobes, desks, chests of drawers ... open, with what is in them: for games in which one searches a house. They are listed in `house.opens`. */
  opens?: boolean;
  /** Lawn, fence, trees, things in the yard. */
  garden?: boolean;
  /** Road, neighbours, lamps and wires in front. */
  street?: boolean;
  /** Cars in the drive and at the kerb, as far as the library has them. */
  cars?: number;
  /** Trees on its own ground: false none, a number so many. Left out: as many as suit it. */
  trees?: boolean | number;
  /** The player may open the big door of the garage as well. It is shut and nobody offers it otherwise; `house.garage.open(4)` works all the same. */
  garage?: boolean;
  seed?: string | number;
}
export type R4 = [number, number, number, number];
export const room = (type: RoomType, level: number, rects: R4[], name: string = type, extra: Record<string, any> = {}): PlanRoom => ({ key: name, type, name, level, rects, extra });
/** Puts an opening where a drawing says it is; quietly moves it a little if it does not fit. */
export function cutDoor(plan: Plan, a: number, b: number, at: number, w: number, o: Record<string, any> = {}, h = 2.06): void {
  const walls = plan.between(a, b).filter((q) => at > q.a && at < q.b);
  if (a < 0 || b < 0) walls.sort((p, q) => (q.axis === 'x' ? q.c : -999) - (p.axis === 'x' ? p.c : -999)); // out of doors means the front, where a room has outer walls on both sides
  if (o.back) walls.reverse();
  for (const wall of walls) if (plan.open(wall, o.arch ? 'arch' : 'door', at, w, 0, h, o, 0.02)) return;
}
/** A closet in the corner of a room: its floor is cut out of the room's. Before the plan is made; returns its number. */
export function closetIn(rooms: PlanRoom[], of: number, rect: R4): number { const n = rooms.filter((r) => r.extra.closet === of).length; return rooms.push(room('closet', rooms[of].level, [rect], `${rooms[of].name}_closet${n ? n + 1 : ''}`, { closet: of, furnish: insideCloset, wall: '#cfc8b6' })) - 1; }
/** Its door, in the middle of the long side. It opens into the room, never onto who stands in there. */
export function cutCloset(plan: Plan, inside: number, o: Record<string, any>): void { const w = plan.between(plan.rooms[inside].extra.closet, inside).sort((p, q) => q.b - q.a - (p.b - p.a))[0]; if (w) plan.open(w, 'door', (w.a + w.b) / 2, 0.8, 0, 2.06, { ...o, swing: w.low === inside ? 'high' : 'low' }, 0.02); }
export function cutWindow(plan: Plan, level: number, axis: 'x' | 'z', c: number, at: number, w: number, sill: number, h: number, o: Record<string, any> = {}): void { for (const wall of plan.walls) if (wall.level === level && wall.axis === axis && Math.abs(wall.c - c) < 0.01 && at > wall.a && at < wall.b && plan.open(wall, 'window', at, w, sill, sill + h, o, 0.05)) return; }

const DROP = 0.48;
/** American family house about 1990, inside and out: garden, drive, garage, street and neighbours. */
export function house(g: Game, opts: HouseOptions = {}): BuiltHouse {
  const v = options('place.house', opts, { at: ['point', [0, 0]], facing: ['number|point', 180], kind: 'colonial|ranch?', state: [STATE_RULE, 'lived_in'], clutter: 'number?', opens: ['boolean', false], lights: ['some|on|off', 'some'], garden: ['boolean', true], street: ['boolean', true], cars: ['integer', 2], trees: 'any?', garage: ['boolean', false], seed: SEED }), trees = new Trees('place.house', v.trees);
  const rng = seeded(g, 'house', v.seed), look = new Look(g), worn = v.state === 'squalid' || v.state === 'abandoned', age = v.state === 'abandoned' ? 1 : v.state === 'squalid' ? 0.75 : 0.2, colonial = (v.kind ?? (rng.chance(0.7) ? 'colonial' : 'ranch')) === 'colonial', H = 2.46;
  let rooms: PlanRoom[], plan: Plan, body: R4, wing: R4, big: OpenPart | undefined;
  const main = rng.pick(['#5a2a22', '#2c4030', '#273448', '#7a2420']), win = { style: 'sash' }, D = (o: object = {}) => ({ style: 'panel', color: worn ? '#c9bfa6' : '#dcd6c8', open: rng.chance(0.6) ? rng.range(0.7, 1) : 0, ...o });
  if (colonial) {
    rooms = [room('hallway', 0, [[-1.1, -0.9, 1.1, 4.2]]), room('living', 0, [[-5.2, -0.9, -1.1, 4.2]]), room('dining', 0, [[1.1, 0.5, 5.2, 4.2]]), room('kitchen', 0, [[0.1, -4.2, 5.2, -0.9], [1.1, -0.9, 5.2, 0.5]]), room('living', 0, [[-5.2, -4.2, -1.4, -0.9]], 'den', { wall: rng.chance(0.7) ? 'wood_panel_70s' : undefined, floor: 'carpet_beige' }), room('bathroom', 0, [[-1.4, -4.2, 0.1, -0.9]]), room('garage', 0, [[5.2, -2.2, 9.6, 4.0]]),
      room('hallway', 1, [[-1.1, -1.7, 1.1, 4.2]], 'landing'), room('bedroom', 1, [[-5.2, -0.4, -1.1, 4.2]]), room('child', 1, [[-5.2, -4.2, -1.1, -0.4]]), room('bathroom', 1, [[-1.1, -4.2, 1.1, -1.7]], 'bathroom'), room('bedroom', 1, [[1.1, -4.2, 5.2, 0.6]], 'bedroom'), room('bedroom', 1, [[1.1, 0.6, 5.2, 4.2]], 'study', { clutter: 0.5 })];
    for (const r of rooms) for (const k of Object.keys(r.extra)) if (r.extra[k] === undefined) delete r.extra[k];
    nameRooms(rooms); const wardrobes = [closetIn(rooms, 8, [-5.2, -0.4, -3.84, 0.46]), closetIn(rooms, 9, [-3.84, -1.26, -2.48, -0.4]), closetIn(rooms, 11, [3.84, -0.26, 5.2, 0.6])];
    plan = new Plan(rooms, [{ level: 0, rect: [0.06, -0.5, 1.1, 2.75], up: 'n', room: 0 }], [{ y: 0, height: H }, { y: H + 0.3, height: H }]);
    cutDoor(plan, 0, -1, -0.55, 0.94, { style: 'front', color: main, strength: 3, sweep: 1 }); cutDoor(plan, 1, 0, 2.6, 1.5, { arch: true }, 2.15); cutDoor(plan, 0, 3, -0.45, 0.82, D()); cutDoor(plan, 0, 5, -0.7, 0.78, D({ open: 0.15 })); cutDoor(plan, 1, 4, -4.4, 0.84, D()); cutDoor(plan, 2, 3, 2.2, 1.6, { arch: true }, 2.15); cutDoor(plan, 0, 2, 3.45, 0.82, { arch: true }); cutDoor(plan, 3, 6, -0.3, 0.8, D({ open: 0 })); cutDoor(plan, 4, 5, -2.9, 0.78, D({ open: 0 })); cutDoor(plan, 3, -1, 4.3, 0.9, { style: 'glass', color: '#d9d3c4', strength: 2 }); cutDoor(plan, 6, -1, 7.4, 2.7, { arch: true, garage: true }, 2.2);
    cutDoor(plan, 7, 8, 0.35, 0.8, D()); cutDoor(plan, 7, 9, -1.0, 0.8, D()); cutDoor(plan, 7, 10, -0.5, 0.78, D({ open: 0.2 })); cutDoor(plan, 7, 11, -1.05, 0.8, D()); cutDoor(plan, 7, 12, 3.3, 0.8, D()); for (const i of wardrobes) cutCloset(plan, i, D({ open: 0 }));
    for (const l of [0, 1]) for (const x of [-4.0, -2.3]) cutWindow(plan, l, 'x', 4.2, x, 0.98, 0.72, 1.36, win);
    for (const l of [0, 1]) for (const x of [2.3, 4.0]) cutWindow(plan, l, 'x', 4.2, x, 0.98, 0.72, 1.36, win);
    cutWindow(plan, 1, 'x', 4.2, 0, 0.98, 0.72, 1.36, win); cutWindow(plan, 0, 'x', -4.2, 2.1, 1.5, 1.08, 1.0, win); cutWindow(plan, 0, 'x', -4.2, -3.3, 1.9, 0.72, 1.36, win); cutWindow(plan, 0, 'x', -4.2, -0.65, 0.55, 1.35, 0.7, win); cutWindow(plan, 1, 'x', -4.2, 0, 0.7, 1.25, 0.85, win); cutWindow(plan, 1, 'x', -4.2, -3.2, 0.98, 0.76, 1.3, win); cutWindow(plan, 1, 'x', -4.2, 2.4, 0.98, 0.76, 1.3, win); cutWindow(plan, 1, 'x', -4.2, 4.0, 0.98, 0.76, 1.3, win); cutWindow(plan, 0, 'z', -5.2, 1.8, 0.98, 0.72, 1.36, win); cutWindow(plan, 1, 'z', -5.2, 1.8, 0.98, 0.72, 1.36, win); cutWindow(plan, 0, 'z', 9.6, 1, 0.9, 1.2, 0.6, win);
    body = [-5.2, -4.2, 5.2, 4.2]; wing = [5.2, -2.2, 9.6, 4.0];
  } else {
    rooms = [room('living', 0, [[-2.6, -0.4, 3.0, 3.9]]), room('kitchen', 0, [[0.2, -3.9, 5.4, -0.4]]), room('dining', 0, [[-2.6, -3.9, 0.2, -0.4]]), room('hallway', 0, [[-8.0, -0.5, -2.6, 0.75]]), room('bedroom', 0, [[-8.0, 0.75, -4.0, 3.9]]), room('child', 0, [[-8.0, -3.9, -5.0, -0.5]]), room('bathroom', 0, [[-5.0, -3.9, -2.6, -0.5]]), room('laundry', 0, [[3.0, -0.4, 5.4, 1.6]]), room('garage', 0, [[5.4, -3.0, 9.8, 3.6]]), room('closet', 0, [[-4.0, 0.75, -2.6, 3.9]], 'closet')];
    nameRooms(rooms); const wardrobes = [closetIn(rooms, 4, [-4.86, 2.54, -4.0, 3.9]), closetIn(rooms, 5, [-5.86, -3.9, -5.0, -2.54])];
    plan = new Plan(rooms, [], [{ y: 0, height: H }]);
    cutDoor(plan, 0, -1, 2.3, 0.94, { style: 'front', color: main, strength: 3 }); cutDoor(plan, 0, 2, -1.3, 1.6, { arch: true }, 2.15); cutDoor(plan, 0, 1, 1.4, 0.86, { arch: true }); cutDoor(plan, 1, 2, -2.2, 1.3, { arch: true }, 2.15); cutDoor(plan, 0, 3, 0.2, 0.9, { arch: true }); cutDoor(plan, 3, 4, -7.3, 0.8, D()); cutDoor(plan, 3, 5, -6.6, 0.8, D()); cutDoor(plan, 3, 6, -3.3, 0.78, D({ open: 0.2 })); cutDoor(plan, 3, 9, -3.3, 0.78, D({ open: 0 })); cutDoor(plan, 1, 7, 4.3, 0.8, D()); cutDoor(plan, 7, 8, 0.6, 0.8, D({ open: 0 })); cutDoor(plan, 1, -1, 4.6, 0.9, { style: 'glass', color: '#d9d3c4', strength: 2 }); cutDoor(plan, 8, -1, 7.6, 2.7, { arch: true, garage: true }, 2.2); for (const i of wardrobes) cutCloset(plan, i, D({ open: 0 }));
    cutWindow(plan, 0, 'x', 3.9, -0.7, 2.3, 0.62, 1.45, { style: 'fixed' }); cutWindow(plan, 0, 'x', 3.9, -6.0, 1.6, 0.85, 1.2, win); cutWindow(plan, 0, 'x', -3.9, 2.4, 1.3, 1.08, 1.0, win); cutWindow(plan, 0, 'x', -3.9, -1.2, 1.7, 0.72, 1.36, win); cutWindow(plan, 0, 'x', -3.9, -6.75, 1.2, 0.85, 1.2, win); cutWindow(plan, 0, 'x', -3.9, -3.8, 0.6, 1.35, 0.7, win); cutWindow(plan, 0, 'z', -8.0, 2.4, 1.0, 0.85, 1.2, win);
    body = [-8.0, -3.9, 5.4, 3.9]; wing = [5.4, -3.0, 9.8, 3.6];
  }
  openUp(plan, rng.fork('doors'), { state: v.state, windows: false, entrance: false });
  const p = placeOf(g, v.at, v.facing), out = skin(rng.chance(0.75) ? 'siding' : 'brick', look, rng.fork('skin'), age)!, front0 = body[3] + out.depth, zS = front0 + 8.4, top = colonial ? 2 * H + 0.35 : H + 0.05;
  if (colonial) out.shutters = look.paint(rng.pick(['#26332a', '#1f2731', '#3a1f1c']), { rough: 0.5, age: 0.3 + age * 0.6 });
  out.skip = undefined;
  const y0 = (x: number, z: number) => { const dx = Math.max(body[0] - x, 0, x - wing[2]), dz = Math.max(body[1] - z, 0, z - body[3]), d = Math.min(1, Math.hypot(dx, dz) / 5); return -DROP - 0.02 + d * (0.05 * Math.sin(x * 0.42 + 1) * Math.sin(z * 0.37) - 0.03) * (z > zS - 1.5 ? 0 : 1); };
  const ground = new Vector3(0, DROP, 0).add(p.at);
  return construct({ g, where: 'place.house', at: ground, facing: p.facing, plan, state: v.state, rng, outside: out, furniture: true, clutter: v.clutter, opens: v.opens, lights: v.lights, extra: (c) => {
    const { b, solids } = c, trim = out.trim, r = rng.fork('outside'), tiles = tileOr(look, 'roof_shingle', { tint: r.pick(['#a39a92', '#8a8f94', '#a08a7c']), age: 0.6 + age * 0.4 }, '#4f4a46');
    b.zone = 'outside';
    gable(b, look, solids, body[0] - out.depth, body[1] - out.depth, body[2] + out.depth, body[3] + out.depth, top, { pitch: colonial ? 33 : 24, tiles, trim, wall: out.wall, ridge: 'x' });
    gable(b, look, solids, wing[0] + 0.05, wing[1] - out.depth, wing[2] + out.depth, wing[3] + out.depth, H + 0.05, { pitch: 26, tiles, trim, wall: out.wall, ridge: 'z', over: 0.32, meets: 'low' });
    // The big door of the garage, shut, behind its opening; and the last yards of the drive, which climb to its floor.
    const gx = colonial ? 7.4 : 7.6; big = g.props.opens('garage_door', { on: c.zone('always'), at: [gx, 0, wing[3] - HALF - 0.006], facing: 180, width: 2.7, height: 2.2, color: '#d8d4c8', age: 0.4 + age * 0.5, prompt: v.garage }).part('door');
    climb(b, solids, tileOr(look, 'concrete_grey', { age: 0.65, tint: '#d9d4c8' }, '#8f8b82'), gx, 3.3, wing[3] - HALF, wing[3] + out.depth, wing[3] + 3.5, -0.012, -DROP + 0.016, r.fork('climb'));
    // Porch over the front door.
    const px = colonial ? -0.55 : 2.3, pd = colonial ? 1.7 : 1.5, pw = colonial ? 2.9 : 2.4, stone = tileOr(look, 'brick_red', { age: 0.5 }, '#7d4030'), foot = steps(b, solids, stone, px, -0.02, front0, pw, 2, (DROP - 0.02) / 3, 0.3, pd, undefined);
    for (const s of [-1, 1]) b.block(trim, px + s * (pw / 2 - 0.12), -0.02, front0 + pd - 0.14, 0.13, 2.42, 0.13, undefined, 'y');
    gable(b, look, null, px - pw / 2, front0 - 0.02, px + pw / 2, front0 + pd, 2.42, { pitch: 28, tiles, trim, wall: out.wall, ridge: 'z', over: 0.2, meets: 'start' }); b.box(trim, px - pw / 2, 2.3, front0, px + pw / 2, 2.42, front0 + pd, 'yxXZ');
    const night = c.night, lampOn = night && v.lights !== 'off';
    { const l = g.props.add('wall_lantern_classic', { on: c.zone('outside'), at: [px + 0.72, 1.72, front0 + 0.02], facing: 180, solid: false, lit: r.chance(0.8) && lampOn }); for (const q of l.userData.lamps ?? []) c.mains.wire(q); }
    if (v.state === 'christmas') lights(c, body, top, front0, r);
    // Back door: slab, two steps.
    const bx = colonial ? 4.3 : 4.6, back = body[1] - out.depth; b.at(bx, 0, back, 180, () => {}); { const S = tileOr(look, 'concrete_grey', { age: 0.6 }, '#8f8b82'); b.box(S, bx - 0.8, -DROP - 0.1, back - 1.1, bx + 0.8, -0.02, back); for (const k of [1, 2]) { b.box(S, bx - 0.8, -DROP - 0.1, back - 1.1 - k * 0.3, bx + 0.8, -0.02 - k * 0.143, back - 0.8 - k * 0.3); solids.box('concrete', bx - 0.8, -DROP - 0.5, back - 1.1 - k * 0.3, bx + 0.8, -0.02 - k * 0.143, back - 0.8 - k * 0.3); } solids.box('concrete', bx - 0.8, -DROP - 0.1, back - 1.1, bx + 0.8, -0.02, back); for (const e of [-0.8, 0.8]) solids.box('concrete', bx + e - 0.02, -DROP, back - 1.7, bx + e + 0.02, 0.16, back); b.box(S, colonial ? -1.2 : -2.4, -DROP - 0.1, back - 4.2, bx + 1.2, -DROP + 0.015, back - 0.02, 'xXYzZ'); solids.box('concrete', colonial ? -1.2 : -2.4, -DROP - 0.1, back - 4.2, bx + 1.2, -DROP + 0.015, back); }
    // Chimney.
    if (r.chance(0.7)) { const m = tileOr(look, 'brick_red', { age: 0.7 }, '#7d4030'), x = body[0] - out.depth - 0.32; b.box(m, x - 0.05, -DROP, -0.2, x + 0.33, top + 3.1, 1.1); b.box(m, x - 0.11, top + 3.1, -0.26, x + 0.39, top + 3.22, 1.16); solids.box('concrete', x - 0.05, -DROP, -0.2, x + 0.33, top + 3, 1.1); }
    maybe(() => g.props.add('aerial_roof', { on: c.zone('outside'), at: [2.2, top + (colonial ? 2.6 : 1.7), 0], facing: 220, solid: false }));
    if (!v.garden) { b.box(tileOr(look, 'lawn_mown', v.state === 'abandoned' ? { age: 1, tint: '#a8794a' } : { age: 0.95, tint: '#dcc08c' }, '#4a5a30'), body[0] - 3, -DROP - 0.2, body[1] - 4, wing[2] + 3, -DROP - 0.03, front0 + 4, 'Y'); solids.box('grass', body[0] - 3, -DROP - 0.5, body[1] - 4, wing[2] + 3, -DROP - 0.03, front0 + 4); surround(c, 'country', [body[0] - 3, body[1] - 4, wing[2] + 3, front0 + 4], -DROP, r.fork('far'), true, [], trees); return; }
    yard(c, { body, wing, front0, back, zS, y0, px, foot, gx, r, worn, street: v.street, cars: v.cars, state: v.state, bx, trees });
    surround(c, 'country', v.street ? [-72, back - 58, 78, zS + 75] : [body[0] - 6.5, back - 15, wing[2] + 3.5, zS], -DROP, r.fork('far'), true, [], trees, undefined, v.street ? { road: zS + 6.6, wide: 7.4 } : {}); // after the yard, which has the first right to the trees
  }, after: (c, h) => { const w = (x: number, z: number, y = -DROP) => c.root.localToWorld(new Vector3(x, y, z)); h.spots.garden = w(-3.2, body[1] - 9.8); h.spots.yard = w(3, body[1] - 6.5); h.spots.street = w(px(colonial), zS + 1.2); h.spots.drive = w(colonial ? 7.4 : 7.6, front0 + (v.cars ? 6.9 : 5)); /* behind the car that stands there, not in its boot */ h.garage = big; if (!h.spots.table) h.spots.table = h.rooms.dining.at.clone(); } });
}
const px = (c: boolean) => (c ? -0.55 : 2.3);
/** A drive that climbs: slabs from `z1` at the height `y1` up to `z0` at `y0`, and level on to `back`, under the door. */
function climb(b: Builder, solids: Solids, m: ReturnType<typeof tileOr>, x: number, w: number, back: number, z0: number, z1: number, y0: number, y1: number, r: Random): void {
  const t = 1 / ((m.userData.metres as number) ?? 1), x0 = x - w / 2, x1 = x + w / 2, y = (z: number): number => (z <= z0 ? y0 : y0 + ((y1 - y0) * (z - z0)) / (z1 - z0)), n = 3;
  for (let i = -1; i < n; i++) {
    const a = i < 0 ? back : z0 + ((z1 - z0) * i) / n + 0.006, e = i < 0 ? z0 : z0 + ((z1 - z0) * (i + 1)) / n - (i === n - 1 ? 0 : 0.006), k = i < 0 ? 0.8 : r.range(0.84, 1.03), c = [k, k, k, k] as [number, number, number, number], low = -DROP - 0.1, l = i < 0 ? x - 1.35 : x0, h = i < 0 ? x + 1.35 : x1; // under the door only as wide as its opening
    b.quad(m, [[l, y(e), e], [h, y(e), e], [h, y(a), a], [l, y(a), a]], [[l * t, e * t], [h * t, e * t], [h * t, a * t], [l * t, a * t]], c); if (i < 0) continue;
    b.quad(m, [[x1, low, e], [x1, low, a], [x1, y(a), a], [x1, y(e), e]], [[e * t, 0], [a * t, 0], [a * t, 0.5 * t], [e * t, 0.5 * t]], c); b.quad(m, [[x0, low, a], [x0, low, e], [x0, y(e), e], [x0, y(a), a]], [[a * t, 0], [e * t, 0], [e * t, 0.5 * t], [a * t, 0.5 * t]], c);
  }
  solids.hexa('concrete', [[x0, -DROP - 0.4, z0], [x1, -DROP - 0.4, z0], [x1, -DROP - 0.4, z1], [x0, -DROP - 0.4, z1], [x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]]); solids.box('concrete', x - 1.35, -DROP - 0.4, back, x + 1.35, y0, z0);
}
/** Coloured bulbs along the eaves. */
function lights(c: Construction, body: R4, top: number, z: number, r: Random): void { const cols = ['#ff2a18', '#ffb020', '#2a6aff', '#28d040', '#ff40a0'].map((k) => { const m = c.look.paint(k, { rough: 0.4, glow: 4200, surface: { lamp: true, noShadow: true }, own: c.mains.id }); c.mains.glow(m, 4200); return m; }); for (let x = body[0] - 0.4, i = 0; x < body[2] + 0.4; x += 0.24, i++) c.b.lathe(cols[i % 5], x, top - 0.32 - 0.05 * Math.abs(Math.sin(x * 2.6)), z + 0.47, [[0, 0], [0.018, 0.014], [0.013, 0.045], [0, 0.055]], 6); for (const x of [-3, 0, 3]) { const l = c.g.light.lamp({ kind: 'bulb', lm: 60, color: r.pick(['#ff9a50', '#ff7a6a', '#90b0ff']), radius: 0.2, bare: true } as any); l.position.set(x, top - 0.4, z + 0.6); atDusk(c.g, l, c.night, true, c.mains); c.zone('outside').add(l); } }

interface YardPlan { body: R4; wing: R4; front0: number; back: number; zS: number; y0: (x: number, z: number) => number; px: number; foot: number; gx: number; r: Random; worn: boolean; street: boolean; cars: number; state: State; bx: number; trees: Trees }
function yard(c: Construction, o: YardPlan): void {
  const { g, b, solids, look } = c, { r, y0 } = o, X0 = o.body[0] - 6.5, X1 = o.wing[2] + 3.5, Z0 = o.back - 15, Z1 = o.zS, slab = tileOr(look, 'concrete_grey', { age: 0.65, tint: '#d9d4c8' }, '#8f8b82');
  b.zone = 'outside';
  // Lawn, a little uneven, thinner under trees and where people walk, dark along fences, walls and beds where no mower gets.
  const dry = o.worn ? 0.95 : seasonOf(g) === 'winter' ? 0.7 : 0.35, lawn = look.lawn(dry), walls: Seg[] = [[X0, Z0, X1, Z0], [X0, Z0, X0, o.body[1] + 1], [X1, Z0, X1, o.wing[1] + 1.5], [o.body[0], o.front0, o.body[2], o.front0], [o.body[0], o.body[1], o.body[2], o.body[1]], [o.body[0], o.body[1], o.body[0], o.front0], [o.gx - 1.68, o.wing[3], o.gx - 1.68, Z1], [o.gx + 1.68, o.wing[3], o.gx + 1.68, Z1], [o.px - 0.6, o.foot, o.px - 0.6, Z1], [o.px + 0.6, o.foot, o.px + 0.6, Z1]];
  const seeds = Array.from({ length: 7 }, () => [r.range(X0, X1), r.range(Z0, Z1), r.range(0.6, 2)]), worn = (x: number, z: number) => { let s = 0; for (const [a, e, q] of seeds) s += Math.exp(-(((x - a) ** 2 + (z - e) ** 2) / (q * q))); return s; };
  patch(b, lawn, X0, Z0, X1, Z1, y0, (x, z) => Math.max(0.42, (1.02 - 0.2 * worn(x, z)) * (1 - 0.4 * Math.exp(-toward(walls, x, z) / 0.16))), 0.42);
  solids.box('grass', X0, -DROP - 0.6, Z0, X1, -DROP - 0.03, Z1);
  // Drive and path of cast slabs, with cracks between them.
  const slabs = (x: number, w: number, z0: number, z1: number, len: number) => { for (let z = z0, i = 0; z < z1 - 0.05; z += len, i++) { const e = Math.min(z1, z + len), y = -DROP + 0.012 + r.bell(0.004); b.tinted(r.range(0.82, 1.04), () => b.box(slab, x - w / 2, y - 0.08, z + 0.012, x + w / 2, y, e - 0.012, 'xXYzZ')); } solids.box('concrete', x - w / 2, -DROP - 0.2, z0, x + w / 2, -DROP + 0.012, z1); };
  slabs(o.gx, 3.3, o.wing[3] + 0.1, Z1, 2.6); slabs(o.px, 1.15, o.foot, Z1, 1.15);
  b.tinted(0.5, () => { for (let i = 0; i < 4; i++) b.at(o.gx + r.bell(0.7), -DROP + 0.018, r.range(o.wing[3] + 1.5, Z1 - 1), r.range(0, 360), () => { if (look.has('sheet_stains')) b.lying(look.marks('sheet_stains'), 0, 0, 0, 0.9, 0.9, [0.67, 0.34, 0.99, 0.66]); }); });
  const fy = (x: number, z: number) => y0(x, z) - 0.02;
  boardFence(b, solids, look, [[X0, o.body[1] + 1], [X0, Z0], [X1, Z0], [X1, o.wing[1] + 1.5]], 1.75, fy, r); boardFence(b, solids, look, [[X0, o.body[1] + 1], [o.body[0] - 1.6, o.body[1] + 1]], 1.75, fy, r); boardFence(b, solids, look, [[o.wing[2] + 0.2, o.wing[1] + 1.5], [X1, o.wing[1] + 1.5]], 1.75, fy, r);
  const G = new Garden(g, look, r.fork('plants'), undefined, o.trees);
  for (const [x, z, h] of [[X0 + 2.2, Z1 - 3.2, 9], [o.px + 3.6, Z1 - 2.6, 7.5], [X0 + 2.5, Z0 + 3, 10], [X1 - 3, Z0 + 2.6, 8.5], [1.2, Z0 + 1.6, 7.2]] as const) if (r.chance(0.85) || o.trees.left !== null) G.tree(x + r.bell(0.5), y0(x, z), z + r.bell(0.5), h * r.range(0.85, 1.15));
  G.settle();
  for (let x = o.body[0] + 0.3; x < o.body[2]; x += r.range(0.8, 1.15)) if (Math.abs(x - o.px) > 1.9) G.shrub(x, y0(x, o.front0 + 0.7), o.front0 + 0.72 + r.bell(0.08), r.range(0.7, 1.15));
  for (let i = 0; i < 9; i++) { const z = r.range(Z0 + 0.6, o.body[1]); G.shrub(r.chance(0.5) ? X0 + 0.7 : X1 - 0.7, y0(0, z), z, r.range(0.7, 1.6)); }
  // Grass grows long where no mower gets: along walls, fences, round trunks; and a little everywhere.
  const edge = (x0: number, z0: number, x1: number, z1: number, n: number) => { for (let i = 0; i < n; i++) { const f = r.next(), x = x0 + (x1 - x0) * f + r.bell(0.06), z = z0 + (z1 - z0) * f + r.bell(0.06); G.tuft(x, y0(x, z), z, r.range(0.6, 1.25)); } };
  edge(X0 + 0.1, Z0, X0 + 0.1, o.body[1] + 1, 110); edge(X0, Z0 + 0.1, X1, Z0 + 0.1, 150); edge(X1 - 0.1, Z0, X1 - 0.1, o.wing[1], 90); edge(o.gx - 1.75, o.wing[3], o.gx - 1.75, Z1, 60); edge(o.gx + 1.75, o.wing[3], o.gx + 1.75, Z1, 60); for (const s of [-0.66, 0.66]) edge(o.px + s, o.foot, o.px + s, Z1, 40); for (const [x, , z] of G.trunks) for (let i = 0; i < 16; i++) { const a = r.range(0, 6.28), d = r.range(0.2, 0.5); G.tuft(x + Math.cos(a) * d, y0(x, z), z + Math.sin(a) * d, r.range(0.7, 1.3)); }
  for (let i = 0; i < 160; i++) { const x = r.range(X0, X1), z = r.range(Z0, Z1); if ((x > o.body[0] - 0.4 && x < o.wing[2] + 0.4 && z > o.back - 4.3 && z < o.front0 + 0.4) || Math.abs(x - o.gx) < 1.8 || (Math.abs(x - o.px) < 0.7 && z > o.front0)) continue; G.tuft(x, y0(x, z) - 0.03, z, r.range(0.35, 0.75)); }
  const bare = (x: number, z: number) => (x > o.body[0] - 0.25 && x < o.wing[2] + 0.25 && z > o.wing[1] - 0.25 && z < o.front0 + 0.45) || (x > o.body[0] - 0.25 && x < o.body[2] + 0.25 && z > o.body[1] - 0.1 && z < o.front0 + 0.45) || (x > (o.bx > 4.5 ? -2.45 : -1.25) && x < o.bx + 1.25 && z > o.back - 4.25 && z < o.body[1]) || (Math.abs(x - o.gx) < 1.68 && z > o.wing[3]) || (Math.abs(x - o.px) < 0.6 && z > o.front0) || (Math.abs(x - o.px) < 1.6 && z > o.front0 && z < o.foot);
  Buildings.get(g).sods.push(...sow(g, look, r.fork('turf'), { box: [X0 + 0.1, Z0 + 0.1, X1 - 0.1, Z1], y: y0, share: (x, z) => (bare(x, z) ? 0 : Math.max(0.12, 1 - 0.75 * worn(x, z))), season: seasonOf(g), dry, trees: G.trunks.map(([x, , z]) => [x, z] as const), into: c.zone('terrain') }));
  const zone = c.zone('outside'), add = (id: string, x: number, z: number, facing: number, q: object = {}) => { if (look.has(id)) return g.props.add(id, { on: zone, at: [x, y0(x, z) + 0.02, z], facing, ...q }); return null; };
  // Things in the back garden.
  const kitchen = c.rooms.find((m) => m?.info.type === 'kitchen')!;
  if (o.state === 'birthday') {
    const T = { x: 0.6, z: o.back - 6.4, facing: 180, w: 2.6, d: 0.85 };
    kitchen.outdoors(zone, 'outside', DROP, () => {
      kitchen.at(T, () => kitchen.t.table(T.w, T.d, 0.74, kitchen.t.wood('grey'), 0.05, look.has('fabric_plaid_red') ? look.tile('fabric_plaid_red', { twoSided: true }) : look.matt)); kitchen.block({ ...T, h: 0.75, edge: null, s: 0 }); party(kitchen, T, 0.748);
      const gifts = { x: 3.9, z: o.back - 5.2, facing: 200, w: 1.0, d: 0.7 }; kitchen.at(gifts, () => kitchen.t.table(1.0, 0.7, 0.7, kitchen.t.wood('oak'), 0.04)); kitchen.block({ ...gifts, h: 0.7, edge: null, s: 0 }); for (let i = 0; i < 5; i++) kitchen.on(gifts, 0.71, r.range(-0.32, 0.32), r.range(-0.2, 0.2), r.range(0, 90), () => kitchen.t.gift(r.range(0.18, 0.3), r.range(0.08, 0.2))); kitchen.at({ x: 4.2, z: o.back - 6.1, facing: 150 }, () => kitchen.t.gift(0.7, 0.6, 0.6));
      for (const [x, z] of [[-0.9, 0.1], [T.x + 1.6, 0.2], [3.4, 0.9], [-1.4, -0.7]]) for (let k = 0; k < 3; k++) kitchen.at({ x: x + r.bell(0.12), z: T.z + z + r.bell(0.12), facing: 180 }, () => kitchen.t.balloon(), r.range(1.0, 1.45));
      kitchen.at({ x: 0, z: 0, facing: 180 }, () => { const e = o.back - 0.05, y = DROP + 2.35; kitchen.t.garland([-3.4, y, e], [-1.6, y - 0.1, T.z - 1.6], 0.35); kitchen.t.garland([3.6, y, e], [2.6, y - 0.1, T.z - 1.6], 0.35); kitchen.t.garland([-1.6, y - 0.1, T.z - 1.6], [2.6, y - 0.1, T.z - 1.6], 0.4); const post = kitchen.t.wood('grey'); for (const x of [-1.6, 2.6]) b.block(post, x, 0, T.z - 1.6, 0.07, DROP + 1.9, 0.07, undefined, 'y'); });
    });
    for (let i = 0; i < 8; i++) { const k = i < 3 ? 1 : i < 6 ? -1 : 0, x = k ? T.x + ((i % 3) - 1) * 0.8 : T.x + (i === 6 ? 1 : -1) * 1.65, z = T.z + (k ? k * 0.72 : 0); add(r.chance(0.7) ? 'chair_plastic' : 'folding_chair_orange', x + r.bell(0.05), z + r.bell(0.05), (k > 0 ? 0 : k < 0 ? 180 : i === 6 ? 270 : 90) + r.bell(12), {}); }
    const s = kitchen.plan.levels[0].y; void s; c.spots.table = [T.x - 0.9, -DROP, T.z + 1.5];
  } else if (r.chance(0.8)) add('picnic_table', 0.8, o.back - 6.3, 180 + r.bell(9));
  add('grill', o.bx - 2.6, o.back - 3.4, 200); add('swing_set', X0 + 3.6, Z0 + 5.4, 90); if (r.chance(0.7)) add('toy_ride_car', 2.7, o.back - 4.6, 130); add('tricycle', -1.3, o.back - 3.2, 240, { solid: false }); add('garden_hose', o.body[0] + 1.2, o.back - 0.12, 0); add('bird_feeder', X1 - 4.2, Z0 + 5.5, 0); add('chair_adirondack', -2.6, o.back - 5.2, 150); add('wheelbarrow_old', X1 - 1.6, o.wing[1] - 1.2, 200); add('trash_can_metal', o.wing[2] + 0.75, 0.6, 90); add('wheelie_bin', o.wing[2] + 0.8, 1.6, 90); add('firewood_stack', o.wing[2] + 1.1, o.wing[1] + 3.05, 90); add('bicycle', o.gx + 2.1, o.wing[3] + 1.05, 95); if (r.chance(0.6)) add('watering_can', -1.6, o.back - 1.1, 40, { solid: false }); if (r.chance(0.5)) add('garden_gnome', o.px + 1.5, o.front0 + 2.1, 170, { solid: false });
  for (const [x, z] of [[2.2, o.back - 8.8], [-3.4, o.back - 7.4]]) b.at(x, y0(x, z), z, 0, () => b.tinted([0.55, 0.02, 0.015], () => b.lathe(look.gloss, 0, 0, 0, [[0, 0], [0.07, 0.03], [0.1, 0.1], [0.07, 0.17], [0, 0.2]], 14)));
  if (o.street) { suburb(c, o, G, X0, X1); G.rank = 0; }
  G.fill(c, [{ at: [X0 + 1.6, Z0 + 1.6, X1 - 1.6, Z1 - 1.6], y: y0 }, ...(o.street ? [{ at: [X0 - 55, o.back - 56, X1 + 55, o.back - 17] as const, y: () => -DROP - 0.05 }] : [])], [[-3.2, o.body[1] - 9.8], [3, o.body[1] - 6.5], [o.gx, o.front0 + 5]]);
  zone.add(G.commit(solids));
}

type Seg = readonly [number, number, number, number];
/** Distance from a point to the nearest of some straight lines. */
function toward(list: readonly Seg[], x: number, z: number): number { let d = 99; for (const [x0, z0, x1, z1] of list) { const X = x1 - x0, Z = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * X + (z - z0) * Z) / (X * X + Z * Z || 1))); d = Math.min(d, Math.hypot(x - x0 - X * t, z - z0 - Z * t)); } return d; }

/** The road in front: pavement, kerbs, lamps, poles with wires, houses left, right and across. */
function suburb(c: Construction, o: YardPlan, G: Garden, X0: number, X1: number): void {
  const { g, b, solids, look } = c, { r } = o, Z = o.zS, L = 74, x0 = (X0 + X1) / 2 - L, x1 = (X0 + X1) / 2 + L, y = -DROP, grass = look.lawn(0.5), road = tileOr(look, 'asphalt_cracked', { age: 0.7 }, '#4a4a48'), slab = tileOr(look, 'concrete_grey', { age: 0.65, tint: '#d9d4c8' }, '#8f8b82');
  roadway(b, solids, look, r, { x0, x1, z0: Z + 1.5 + 1.4, width: 7.4, y, walk: 1.5, verge: 1.4, road, slab, grass });
  // Lawns of the neighbours and everything behind them.
  const far = (a: number, e: number, p: number, q: number) => { patch(b, grass, a, e, p, q, (x, z) => y - 0.05 + 0.04 * Math.sin(x * 0.3) * Math.sin(z * 0.27), (x, z) => 0.8 + 0.15 * Math.sin(x * 0.31) * Math.sin(z * 0.23), 4); solids.box('grass', a, y - 0.6, e, p, y - 0.05, q); };
  const zF = Z + 1.5 + 1.4 + 7.4 + 1.4 + 1.5; far(x0, o.back - 60, X0, Z); far(X1, o.back - 60, x1, Z); far(X0, o.back - 60, X1, o.back - 15); far(x0, zF, x1, zF + 62);
  // Real grass on the verges and on the neighbours' front lawns, where one may walk.
  const sod = (box: Seg, thick: number, h = y - 0.05) => Buildings.get(g).sods.push(...sow(g, look, r.fork('sod' + box[0] + box[1]), { box, y: () => h, share: () => 0.9, season: seasonOf(g), dry: 0.5, into: c.zone('terrain'), thick }));
  sod([X0 - 30, Z + 1.5, X1 + 30, Z + 2.88], 1, y - 0.012); sod([X0 - 30, zF - 2.88, X1 + 30, zF - 1.5], 1, y - 0.012); sod([X0 - 22, o.front0, X0, Z], 0.6); sod([X1, o.front0, X1 + 22, Z], 0.6); sod([X0 - 6, zF, X1 + 6, zF + 9], 0.6);
  G.rank = 2; for (const [i, x] of [-23.5, 24.5, -47, 48].entries()) { const cx = (o.body[0] + o.wing[2]) / 2 + x; shellHouse(c, cx, 0, 180, r.fork('n' + i), G, Z); }
  for (const x of [-36, -13, 10.5, 34]) shellHouse(c, x + r.bell(1.2), zF + 13.5, 0, r.fork('f' + x), G, zF);
  G.rank = 3; for (let i = 0; i < 26; i++) { const x = r.range(x0, x1), z = r.chance(0.5) ? r.range(o.back - 58, o.back - 20) : r.range(zF + 26, zF + 58); G.tree(x, y, z, r.range(8, 14)); }
  G.rank = 1; for (let x = x0 + 9; x < x1; x += 15) for (const z of [Z + 2.2, zF - 2.2]) if (Math.abs(x - o.gx) > 3.4 && Math.abs(x - o.px) > 2 && r.chance(0.75)) G.tree(x + r.bell(1.4), y, z, r.range(6.5, 9.5));
  const posts = furnishStreet(c, { x0, x1, near: Z + 2.45, far: zF - 2.45, y, r, every: 34, wires: true, skip: [[o.gx, 2.6], [o.px, 1.4]] });
  const clear = (x: number, z: number): number => { while (G.trunks.some(([a, , e]) => Math.hypot(a - x, e - z) < 0.8) || posts.some(([a, e]) => Math.hypot(a - x, e - z) < 0.65)) x += 0.45; return x; }; // beside the trees and posts at the kerb, not in them
  const box = (at: number, z: number, f: number) => { const x = clear(at, z), p = look.paint('#5a4636', { rough: 0.8, age: 0.6 }); b.block(p, x, y, z, 0.09, 1.02, 0.09); if (look.has('mailbox_us')) g.props.add('mailbox_us', { on: c.zone('outside'), at: [x, y + 1.0, z], facing: f, solid: false }); solids.box('wood', x - 0.05, y, z - 0.05, x + 0.05, y + 1.2, z + 0.05); };
  box(o.gx - 2.1, Z + 2.55, 180); for (const x of [-20, 28]) box(x, Z + 2.55, 180);
  { // The dustmen come tomorrow: tins and sacks at the kerb, before most houses.
    const q = r.fork('rubbish'), out = (x: number, z: number, f: number) => { for (let k = 0, n = q.int(1, 3); k < n; k++) { const id = q.pick(['trash_can_metal', 'wheelie_bin', 'trash_bag', 'trash_bag', 'trash_can_rusty']); if (look.has(id)) g.props.add(id, { on: c.zone('outside'), at: [clear(x + k * 0.66 + q.bell(0.05), z), y - 0.012, z + q.bell(0.05)], facing: f + q.bell(14) }); } };
    for (const x of [o.gx + 2.7, -19.6, 20.6, 29.4]) if (q.chance(0.75)) out(x, Z + 2.2, 180); for (const x of [-31, -9.5, 14.2, 38]) if (q.chance(0.7)) out(x, zF - 2.2, 0);
  }
  const cars = ['sedan_us', 'hatch_eu', 'van_us', 'pickup_us', 'sedan_jp'], spots: [number, number, number][] = [[o.gx, o.wing[3] + 3.4, 180], [o.px - 5, Z + 1.5 + 1.4 + 1.05, 90], [o.px + 19, zF - 1.5 - 1.4 - 1.05, 270], [-27, Z + 3.95, 90]];
  park(c, cars, spots.slice(0, o.cars), y, r);
}
/** Parked cars, if the library has any. */
export function park(c: Construction, ids: readonly string[], spots: readonly [number, number, number][], y: number, r: Random): void { if (!spots.length) return; const have = ids.filter((i) => c.look.has(i)); if (!have.length) return; for (const [x, z, f] of spots) { const p = c.root.localToWorld(new Vector3(x, y + 0.02, z)), turn = 180 - (c.root.rotation.y * 180) / Math.PI - 180; maybe(() => { const car = c.g.vehicles.add(r.pick(have), { at: [p.x, p.y, p.z], facing: f + turn + r.bell(1), parked: true }); (c.g.world as World).tied(c.root, () => { if (car.parked && !driverOf(c.g, car) && !follows(c.g)) car.remove(); }); }); } } // one that somebody has taken is his, even if he has only just got in. In a shared world the copy that decides knows who has, and tells the others

/** Straight road along x with camber, gutters, kerbs, strips of grass and pavements. */
export function roadway(b: Builder, solids: Solids, look: Look, r: Random, o: { x0: number; x1: number; z0: number; width: number; y: number; walk: number; verge: number; road: any; slab: any; grass: any; line?: string | null }): void {
  const { x0, x1, z0, width: W, y } = o, z1 = z0 + W, KERB = 0.13, low = y - KERB, mid = (z0 + z1) / 2, seed = r.range(0, 9);
  patch(b, o.road, x0, z0, x1, z1, (_x, z) => low - 0.07 * ((z - mid) / (W / 2)) ** 2, (x, z) => { const lane = Math.abs(Math.abs(z - mid) - W * 0.24); return 0.95 - 0.16 * Math.exp(-lane * 2.2) + 0.06 * Math.sin(x * 0.7 + seed) * Math.sin(z * 1.3 + seed) - 0.12 * Math.exp(-Math.min(z - z0, z1 - z) / 0.3); }, 1.2);
  solids.box('asphalt', x0, low - 0.5, z0, x1, low - 0.03, z1);
  const tar = look.paint('#1f1f1e', { rough: 0.7, age: 0.4 }); // patched cracks and trenches
  for (let i = 0; i < (x1 - x0) / 7; i++) { const x = r.range(x0, x1), pts: V3[] = []; let z = r.range(z0 + 0.3, mid), q = x; while (z < z1 - 0.2 && pts.length < 26) { pts.push([q, 0, z]); q += r.bell(0.13); z += r.range(0.15, 0.4); } for (let k = 1; k < pts.length; k++) { const [a, , e] = pts[k - 1], [p, , s] = pts[k], h = (zz: number) => low - 0.07 * ((zz - mid) / (W / 2)) ** 2 + 0.004; b.quad(tar, [[a - 0.022, h(e), e], [p - 0.022, h(s), s], [p + 0.022, h(s), s], [a + 0.022, h(e), e]], [[0, 0], [0, 1], [1, 1], [1, 0]]); } }
  for (let i = 0; i < (x1 - x0) / 24; i++) { const x = r.range(x0, x1 - 4), w = r.range(1.2, 4), d = r.range(0.7, 1.7), z = r.range(z0 + 0.4, z1 - d - 0.4); b.tinted(r.range(0.45, 0.7), () => b.box(o.road, x, low - 0.03, z, x + w, low + 0.003 - 0.07 * ((z + d / 2 - mid) / (W / 2)) ** 2, z + d, 'Y')); }
  if (o.line) { const paint = look.paint(o.line, { rough: 0.7, age: 0.8, surface: { retro: 0.5 } }); for (let x = x0; x < x1; x += 12) if (o.line === '#c9a43a') { for (const d of [-0.12, 0.02]) b.box(paint, x, low, mid + d, x + 12, low + 0.004, mid + d + 0.1, 'Y'); } else b.box(paint, x, low, mid - 0.06, x + 3, low + 0.004, mid + 0.06, 'Y'); }
  for (const s of [-1, 1]) {
    const k = s < 0 ? z0 : z1, at = (d0: number, d1: number): [number, number] => (s < 0 ? [k - d1, k - d0] : [k + d0, k + d1]);
    const [a0, a1] = at(0, 0.16); for (let x = x0; x < x1; x += 2.4) b.tinted(r.range(0.8, 1.05), () => b.box(o.slab, x, low - 0.1, a0, Math.min(x1, x + 2.39), y + 0.004, a1, s < 0 ? 'YZ' : 'Yz'));
    solids.box('concrete', x0, low - 0.3, a0, x1, y + 0.004, a1);
    if (o.verge) { const [v0, v1] = at(0.16, 0.16 + o.verge); patch(b, o.grass, x0, v0, x1, v1, () => y - 0.012, (x, z) => 0.78 + 0.14 * Math.sin(x * 0.8) * Math.sin(z * 2), 0.9); solids.box('grass', x0, y - 0.4, v0, x1, y - 0.012, v1); }
    const [w0, w1] = at(0.16 + o.verge, 0.16 + o.verge + o.walk); for (let x = x0; x < x1; x += 1.5) b.tinted(r.range(0.8, 1.04), () => { const h = y + r.bell(0.005); b.box(o.slab, x + 0.008, h - 0.08, w0, x + 1.492, h, w1, 'xXYzZ'); }); solids.box('concrete', x0, y - 0.4, w0, x1, y + 0.003, w1);
  }
}
/** Lamps, poles with wires, hydrants, drains and manholes along a road that runs along x. Returns where the lamps, poles and hydrants stand: x, z. */
export function furnishStreet(c: Construction, o: { x0: number; x1: number; near: number; far: number; y: number; r: Random; every: number; wires: boolean; skip: [number, number][]; lamp?: string; kelvin?: number; lm?: number }): [number, number][] {
  const { g, b, look, solids } = c, zone = c.zone('outside'), posts: [number, number][] = [], free = (x: number) => !o.skip.some(([s, w]) => Math.abs(x - s) < w), put = (id: string, x: number, z: number, f: number, q: object = {}) => (look.has(id) ? g.props.add(id, { on: zone, at: [x, o.y, z], facing: f, ...q }) : null);
  let k = 0;
  for (let x = o.x0 + o.every * 0.35; x < o.x1; x += o.every, k++) { let q = x; while (!free(q)) q += 1; const side = k % 2 ? o.far : o.near; posts.push([q, side]); lampPost(c, q, side, o.y, k % 2 ? -1 : 1, o); }
  if (o.wires) { const poles: number[] = []; for (let x = o.x0 + 4; x < o.x1; x += 29) { let q = x; while (!free(q)) q += 1.2; poles.push(q); posts.push([q, o.far + 0.35]); put(poles.length % 3 ? 'power_pole_simple' : 'power_pole', q, o.far + 0.35, 90); } const m = look.paint('#141414', { rough: 0.8 }); for (let i = 1; i < poles.length; i++) for (const [h, d, s] of [[8.55, -0.9, 0.7], [8.55, 0.9, 0.75], [8.55, 0.3, 0.72], [6.6, 0.12, 0.95], [6.2, 0.12, 0.8]]) wire(b, m, [poles[i - 1], o.y + h, o.far + 0.35 + d], [poles[i], o.y + h, o.far + 0.35 + d], s, h < 7 ? 0.016 : 0.008); }
  for (let x = o.x0 + 12; x < o.x1; x += 47) if (free(x)) { posts.push([x, o.near - 0.25]); put(o.r.chance(0.5) ? 'fire_hydrant' : 'fire_hydrant_old', x, o.near - 0.25, 90); }
  for (let x = o.x0 + 20; x < o.x1; x += 38) { const q = o.r.bell(0.8); put('manhole_cover', x, (o.near + o.far) / 2 + Math.sign(q || 1) * (1.1 + Math.min(0.7, Math.abs(q))), 0, { solid: false })?.translateY(-0.193); } void solids; return posts; // sunk into the lane, a finger's breadth proud
}
/** Steel post with an arm over the road and a sodium lamp, on after dark. */
export function lampPost(c: Construction, x: number, z: number, y: number, way: 1 | -1, o: { lamp?: string; kelvin?: number; lm?: number; r: Random }, h = 7.6): void {
  const { b, look, solids, g } = c, m = look.paint('#6d6f6c', { rough: 0.5, metal: 0.3, age: 0.6 }), reach = 1.9; b.zone = 'outside';
  b.lathe(m, x, y, z, [[0.13, 0], [0.13, 0.5], [0.09, 0.55], [0.06, h - 0.6], [0.055, h - 0.4]], 10); b.bar(m, [[x, y + h - 0.45, z], [x, y + h - 0.1, z + way * 0.35], [x, y + h, z + way * 1.0], [x, y + h + 0.02, z + way * reach]], 0.034, 7); b.at(x, y + h - 0.02, z + way * (reach + 0.2), way > 0 ? 0 : 180, () => { b.sheet(m, 6, 6, (u, v) => { const a = u * Math.PI, q = v * Math.PI; return [-Math.cos(a) * 0.14 * Math.sin(q), 0.09 * Math.sin(a) * Math.sin(q), Math.cos(q) * 0.33]; }); b.sheet(look.cloth(null, { tint: '#d9cfae', thin: 0.7, lets: 0.75 }), 6, 5, (u, v) => { const a = u * Math.PI, q = v * Math.PI; return [Math.cos(a) * 0.12 * Math.sin(q), -0.075 * Math.sin(a) * Math.sin(q), Math.cos(q) * 0.27]; }); });
  solids.box('metal', x - 0.1, y, z - 0.1, x + 0.1, y + 4, z + 0.1);
  const l = g.light.lamp({ kind: 'bulb', lm: o.lm ?? 6800, kelvin: o.kelvin ?? 2050, radius: 0.045 }); l.position.set(x, y + h - 0.045, z + way * (reach + 0.2)); atDusk(c.g, l, c.night, !o.r.chance(0.08)); if (o.r.chance(0.06)) l.flicker = 0.4; c.zone('outside').add(l);
}
/** A neighbour's house: whole from outside, pictures behind its windows. */
export function shellHouse(c: Construction, x: number, z: number, facing: number, r: Random, G: Garden, kerb: number, y = -DROP): void {
  const { b, look, solids, night } = c, two = r.chance(0.6), W = r.range(9, 12), D = 7.6, H = two ? 5.3 : 2.75, trim = look.paint(r.pick(['#d9d5c9', '#cfc9b8']), { rough: 0.55, age: 0.5 }), wall = r.chance(0.7) ? tileOr(look, 'siding_cream', { tint: r.pick(['#ffffff', '#dfe6ea', '#e4e6d2', '#ead9c4', '#c3cdd2', '#c9b79a']), age: 0.45 }, '#cfc6a6') : tileOr(look, 'brick_red', { age: 0.5 }, '#7d4030');
  b.zone = 'outside';
  b.at(x, y, z, facing - 180, () => {
    const holes = (n: number, L: number, door: number | null): FrontHole[] => { const out: FrontHole[] = []; for (let s = 0; s < (two ? 2 : 1); s++) for (let i = 0; i < n; i++) { const m = (L * (i + 0.5)) / n, d = door !== null && s === 0 && Math.abs(m - door) < 1.2; if (d) continue; out.push({ a: m - 0.5, b: m + 0.5, y0: 1.15 + s * 2.7, y1: 2.48 + s * 2.7, kind: 'window', lit: r.chance(0.3) && night }); } if (door !== null) out.push({ a: door - 0.48, b: door + 0.48, y0: 0.42, y1: 2.55, kind: 'door' }); return out; }, dx = W * r.pick([0.5, 0.36, 0.64]);
    const f = (L: number, n: number, door: number | null) => front(b, look, r, { w: L, h: H + 0.3, wall, trim, holes: holes(n, L, door), age: 0.45, deep: 0.1 });
    b.at(-W / 2, 0, D / 2, 0, () => f(W, two ? 5 : 4, dx)); b.at(W / 2, 0, -D / 2, 180, () => f(W, 4, null)); b.at(W / 2, 0, D / 2, -90, () => f(D, 2, null)); b.at(-W / 2, 0, -D / 2, 90, () => f(D, 2, null));
    gable(b, look, null, -W / 2, -D / 2, W / 2, D / 2, H + 0.28, { pitch: two ? 32 : 24, trim, wall, ridge: 'x', tiles: tileOr(look, 'roof_shingle', { tint: r.pick(['#a39a92', '#8a8f94', '#a08a7c']), age: 0.8 }, '#4f4a46') });
    const stone = tileOr(look, 'concrete_grey', { age: 0.6 }, '#8f8b82'), px = -W / 2 + dx; b.box(stone, px - 0.9, 0, D / 2, px + 0.9, 0.38, D / 2 + 1.3); b.box(stone, px - 0.9, 0, D / 2 + 1.3, px + 0.9, 0.19, D / 2 + 1.6); b.box(trim, px - 1.05, 2.72, D / 2, px + 1.05, 2.85, D / 2 + 1.45); for (const s of [-0.95, 0.95]) b.block(trim, px + s, 0.38, D / 2 + 1.35, 0.1, 2.36, 0.1);
    const gw = 3.6, gs = r.chance(0.5) ? 1 : -1; b.at(gs * (W / 2 + gw / 2), 0, 0.4, 0, () => { b.at(-gw / 2, 0, 3, 0, () => front(b, look, r, { w: gw, h: 2.7, wall, trim, holes: [], age: 0.4 })); b.at(0, 0, 3.02, 0, () => garageDoor(b, look.paint('#d8d4c8', { rough: 0.5, age: 0.5 }), 2.6, 2.15)); b.at(gs * gw / 2, 0, gs > 0 ? 3 : -3, gs > 0 ? -90 : 90, () => front(b, look, r, { w: 6, h: 2.7, wall, trim, holes: [], age: 0.4 })); gable(b, look, null, -gw / 2, -3, gw / 2, 3, 2.68, { pitch: 25, trim, wall, ridge: 'z', over: 0.25 }); });
    b.box(stone, gs * (W / 2 + gw / 2) - 1.5, -0.1, 3.5, gs * (W / 2 + gw / 2) + 1.5, 0.012, Math.abs(kerb - z), 'Y'); b.box(stone, px - 0.55, -0.1, D / 2 + 1.6, px + 0.55, 0.012, Math.abs(kerb - z), 'Y');
  });
  const turn = facing === 180 ? 1 : -1; solids.box('wood', x - W / 2 - (facing === 180 ? 3.7 : 3.7), y, z - D / 2, x + W / 2 + 3.7, y + H, z + D / 2);
  for (let i = 0; i < 6; i++) G.shrub(x + r.range(-W / 2, W / 2), y, z + turn * (D / 2 + 0.7), r.range(0.7, 1.4)); if (r.chance(0.8)) G.tree(x + r.range(-W / 2, W / 2), y, z + turn * r.range(6.5, 9), r.range(7, 11)); G.tree(x + r.range(-8, 8), y, z - turn * r.range(8, 13), r.range(8, 12));
  if (r.chance(0.6) && night) { const l = c.g.light.lamp({ kind: 'bulb', lm: 420, kelvin: 2700, radius: 0.05 }); l.position.set(x + turn * 0.4, y + 2.35, z + turn * (D / 2 + 0.7)); c.zone('outside').add(l); }
}
