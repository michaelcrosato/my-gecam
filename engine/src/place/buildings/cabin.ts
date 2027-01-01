import { Vector3 } from 'three/webgpu';
import type { Facing, Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { type BuiltHouse, construct, placeOf } from './assemble.ts';
import type { State } from './furnish.ts';
import { closetIn, cutCloset, cutDoor, cutWindow, room } from './house.ts';
import { Look } from './look.ts';
import { gable, steps, tileOr, Trees } from './outside.ts';
import { Plan } from './plan.ts';
import { nameRooms, STATE_RULE } from './rooms.ts';
import { SEED, seeded } from './seed.ts';
import { surround } from './surround.ts';

export interface CabinOptions {
  at?: Place; facing?: Facing;
  /** 'abandoned' is the ruin; 'lived_in' or 'squalid' a hut somebody uses. */
  state?: State; clutter?: number; /** What has doors and drawers opens: listed in `.opens`. */ opens?: boolean; lights?: 'some' | 'on' | 'off'; seed?: string | number;
  /** Trees within thirty metres: false none, a number so many. Left out: as many as suit it. */
  trees?: boolean | number;
}
/** Old two-storey house in the woods, left to rot: broken plaster and laths, a stair, sooty hands of children on the walls upstairs. */
export function cabin(g: Game, opts: CabinOptions = {}): BuiltHouse {
  const v = options('place.cabin', opts, { at: ['point', [0, 0]], facing: ['number|point', 180], state: [STATE_RULE, 'abandoned'], clutter: 'number?', opens: ['boolean', false], lights: ['some|on|off', 'some'], trees: 'any?', seed: SEED }), trees = new Trees('place.cabin', v.trees);
  const rng = seeded(g, 'cabin', v.seed), look = new Look(g), ruin = v.state === 'abandoned', H = 2.5, p = placeOf(g, v.at, v.facing), turn = ((180 - p.facing) * Math.PI) / 180;
  // It stands level on uneven ground: the floor just clears the highest point under it, stones reach down to the lowest.
  let hi = -1e9, lo = 1e9;
  for (const x of [-4.1, -2, 0, 2, 4.1]) for (const z of [-3.2, 0, 3.2, 4.8]) { const X = p.at.x + x * Math.cos(turn) + z * Math.sin(turn), Z = p.at.z - x * Math.sin(turn) + z * Math.cos(turn), y = g.world.ground(X, Z).y; if (z < 4) hi = Math.max(hi, y); lo = Math.min(lo, y); }
  const base = hi + 0.28, drop = Math.min(2.4, base - lo + 0.35), D = (o: object = {}) => ({ style: 'panel', color: '#a89c86', open: rng.pick([0.35, 0.6, 0.9, 1, 0]), ...o }), wall = (id: string) => (ruin ? { wall: id } : {});
  const rooms = [room('hallway', 0, [[-1.1, -3, 1.1, 3]], 'hallway', wall('wall_plaster_dirty')), room('living', 0, [[-3.9, -3, -1.1, 3]], 'living', wall('wallpaper_peeling')), room('kitchen', 0, [[1.1, -3, 3.9, 0.2]]), room('dining', 0, [[1.1, 0.2, 3.9, 3]], 'dining', wall('wall_offwhite')),
    room('hallway', 1, [[-1.1, -3, 1.1, 3]], 'landing', wall('wall_plaster_dirty')), room('bedroom', 1, [[-3.9, -3, -1.1, 3]], 'bedroom', wall('wallpaper_peeling')), room('child', 1, [[1.1, -3, 3.9, 3]], 'child', wall('wall_offwhite'))];
  nameRooms(rooms); const wardrobes = [closetIn(rooms, 5, [-2.46, -3, -1.1, -2.14]), closetIn(rooms, 6, [2.54, -3, 3.9, -2.14])];
  const plan = new Plan(rooms, [{ level: 0, rect: [-1.1, -1.75, -0.05, 1.55], up: 'n', room: 0 }], [{ y: 0, height: H }, { y: H + 0.28, height: 2.3 }]), w = { style: 'sash', cols: 2, rows: 1, color: '#a09684', broken: ruin ? 0.7 : 0 };
  cutDoor(plan, 0, -1, 0.35, 0.94, { style: 'boards', color: '#d9ccb4', open: ruin ? 0.55 : 0, strength: 2 }); cutDoor(plan, 0, 1, 2.35, 0.84, D()); cutDoor(plan, 0, 2, -1.2, 0.84, D()); cutDoor(plan, 0, 3, 1.6, 0.84, D()); cutDoor(plan, 2, 3, 2.9, 0.84, D()); cutDoor(plan, 2, -1, 2.6, 0.86, { style: 'boards', color: '#cdbfa6', open: ruin ? 0.3 : 0, strength: 1 });
  cutDoor(plan, 4, 5, 2.3, 0.82, D()); cutDoor(plan, 4, 6, 0.4, 0.82, D({ open: 0.8 })); for (const i of wardrobes) cutCloset(plan, i, { style: 'boards', color: '#a89c86', open: rng.pick([0, 0, 0.12]) });
  for (const [l, a, c, at] of [[0, 'x', 3, -2.6], [0, 'x', 3, 2.6], [0, 'z', -3.9, 0.2], [0, 'z', 3.9, 1.6], [0, 'z', 3.9, -1.7], [0, 'x', -3, -2.5], [1, 'x', 3, -2.6], [1, 'x', 3, 2.6], [1, 'x', 3, 0], [1, 'z', -3.9, -1.2], [1, 'z', 3.9, 0.8], [1, 'x', -3, 0.4]] as const) cutWindow(plan, l, a, c, at, 0.88, 0.78, l ? 1.2 : 1.35, w);
  const bare = tileOr(look, ruin ? 'siding_bare' : 'siding_old', { age: ruin ? 0.95 : 0.6, tint: '#d9cdbb' }, '#5a4c3e'), trim = tileOr(look, 'wood_paint_peeling', { age: 0.8, tint: '#c9c0b0' }, '#8f8674'), stone = tileOr(look, 'wall_stone_dark', { age: 0.7 }, '#5e594f');
  return construct({ g, where: 'place.cabin', at: new Vector3(p.at.x, base, p.at.z), facing: p.facing, plan, state: v.state, rng, furniture: true, wooden: true, below: -drop + 0.35, clutter: v.clutter, opens: v.opens, lights: ruin ? 'off' : v.lights, windowLight: ruin ? 0.7 : 0.75,
    outside: { wall: bare, trim, depth: 0.13, age: 0.9, plinth: { material: stone, height: drop } },
    extra: (c) => {
      const { b, solids } = c, r = rng.fork('outside'); b.zone = 'outside';
      gable(b, look, solids, -4.03, -3.13, 4.03, 3.13, H + 0.28 + 2.3 + 0.05, { pitch: 42, ridge: 'x', trim, wall: bare, tiles: tileOr(look, 'roof_shingle', { tint: '#8f887c', age: 1 }, '#4a453e'), over: 0.35 });
      solids.box('concrete', -4.03, -drop - 0.3, -3.13, 4.03, -0.02, 3.13);
      { const m = tileOr(look, 'wall_stone_dark', { age: 0.8, tint: '#e0d6c8' }, '#5e594f'); b.box(m, -4.75, -drop, -0.7, -4.0, 8.4, 0.5); solids.box('concrete', -4.75, -drop, -0.7, -4.0, 8.4, 0.5); }
      const n = Math.max(1, Math.round(drop / 0.2) - 1), z = steps(b, solids, tileOr(look, 'planks_paint_worn', { age: 1, tint: '#a89a86' }, '#6b5f50'), 0.35, -0.02, 3.13, 1.9, n, Math.max(0.1, (drop - 0.37) / (n + 1)), 0.3, 1.3); // porch
      for (const s of [-0.85, 0.85]) if (!ruin || s > 0) b.with(lean(0.35 + s, -0.02, 4.3, ruin ? 0.06 : 0), () => b.block(trim, 0, 0, 0, 0.11, 2.3, 0.11, undefined, 'y')); { const y = 2.35, k = ruin ? 0.35 : 0; b.sheet(tileOr(look, 'roof_shingle', { tint: '#8f887c', age: 1 }, '#4a453e'), 5, 3, (u, w2) => [0.35 + (u - 0.5) * 2.5, y + w2 * 0.45 - k * (1 - u) * (1 - w2), 4.6 - w2 * 1.45], (u, w2) => [u * 1.2, -w2 * 0.8]); b.sheet(trim, 5, 3, (u, w2) => [0.35 + (0.5 - u) * 2.5, y - 0.04 + w2 * 0.45 - k * u * (1 - w2), 4.6 - w2 * 1.45]); }
      if (ruin) { // boards over some windows, handprints upstairs, leaves blown in at the door
        const ply = tileOr(look, 'siding_bare', { age: 1, tint: '#c9baa4' }, '#5a4c3e'); for (const q of c.shell.windows) if (q.level === 0 && r.chance(0.45)) { const out = q.way > 0 ? -1 : 1, x = q.wall.axis === 'x'; for (let i = 0; i < 4; i++) { const y = q.y - q.height / 2 + 0.12 + i * 0.34 + r.bell(0.03), t = r.bell(0.05); b.with(board(x ? q.x : q.wall.c + out * 0.17, y, x ? q.wall.c + out * 0.17 : q.z, x ? 0 : Math.PI / 2, t), () => b.box(ply, -0.62, -0.07, -0.012, 0.62, 0.07, 0.012, undefined, 'x')); const up = y - c.plan.levels[q.level].y; q.veil.cloth.push([-0.62, 0.62, up - 0.07, up + 0.07]); } }
        for (const m of c.rooms) if (m && (m.info.name === 'landing' || m.info.name === 'child' || m.info.name === 'bedroom')) for (const e of m.space.edges) if (e.b - e.a > 1.1 && r.chance(m.info.name === 'child' ? 0.95 : 0.6)) for (let i = 0; i < (e.b - e.a > 3 ? 2 : 1); i++) { const w3 = r.range(1.0, 1.5), s = r.range(e.a + w3 / 2, e.b - w3 / 2); if (![...e.doors, ...e.windows.map((q) => [q.a, q.b])].some(([p0, p1]) => s + w3 / 2 > p0 - 0.05 && s - w3 / 2 < p1 + 0.05)) m.hang(e, s, () => m.t.stain('sheet_handprints', 0, w3, w3, r.range(0.75, 1.25), 0.005)); }
      }
      // Built before the land, its yard is claimed: the wood levels out there. Then the floor of the yard is the cabin's own, as with every house: the land round it lies lower.
      const yard = -drop + 0.35, own = !(c as any).ground; if (own) { b.zone = 'terrain'; b.box(tileOr(look, 'lawn_mown', { age: 1, tint: '#a8794a' }, '#4a4030'), -7, yard - 0.2, -6, 7, yard - 0.03, 9, 'Y'); solids.box('grass', -7, yard - 0.5, -6, 7, yard - 0.03, 9); b.zone = 'outside'; }
      surround(c, 'woods', [-7, -6, 7, 9], yard, r.fork('far'), own, [], trees);
      c.spots.porch = [0.35, 0, 3.9]; c.spots.clearing = [0.35, -drop + 0.4, z + 3]; c.spots.corner = [-3.4, H + 0.28, -2.5];
    } });
}
import { Matrix4 } from 'three/webgpu';
const lean = (x: number, y: number, z: number, a: number) => new Matrix4().makeRotationZ(a).setPosition(x, y, z), board = (x: number, y: number, z: number, yaw: number, a: number) => new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationZ(a)).setPosition(x, y, z);
