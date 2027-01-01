import { Vector3 } from 'three/webgpu';
import type { Facing, Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { atDusk } from './system.ts';
import type { Random } from '../../core/random.ts';
import { type BuiltHouse, type Construction, construct, placeOf } from './assemble.ts';
import type { State } from './furnish.ts';
import { closetIn, cutCloset, cutDoor, cutWindow, furnishStreet, park, roadway, room } from './house.ts';
import { cellOf, Look } from './look.ts';
import type { V3 } from './mesh.ts';
import { awning, boardFence, cornice, front, type FrontHole, Garden, steps, tileOr, Trees, wire, wireFence } from './outside.ts';
import { Plan } from './plan.ts';
import { flatRoof, nameRooms, skin, STATE_RULE } from './rooms.ts';
import { SEED, seeded } from './seed.ts';
import { surround } from './surround.ts';

export interface RowhouseOptions {
  at?: Place; facing?: Facing; state?: State; clutter?: number; /** What has doors and drawers opens: listed in `.opens`. */ opens?: boolean; lights?: 'some' | 'on' | 'off';
  /** Is the front door locked? A raid kicks it in. */
  locked?: boolean;
  /** The street with the rows of neighbours, and the alley behind. */
  street?: boolean;
  cars?: number; seed?: string | number;
  /** Trees on its own ground: false none, a number so many. Left out: as many as suit it. */
  trees?: boolean | number;
}
const DROP = 0.62, W = 4.4, H = 2.62, FLOOR = 0.3, TOP = 2 * H + FLOOR + 0.05;
/** Neighbours on either side, and where their street ends: 26 metres beyond the last one. */
const N = 6, END = W / 2 + N * W + 26;
export interface FrontStyle { wall: any; trim: any; stone: any; steps: any; w: number; side: boolean; wide: boolean; cornice: any; awning: string | null; boarded: number; lamps: number; door: string }
/** How one house of a row looks; neighbours differ a little, as they do. */
export function rowStyle(look: Look, r: Random, age: number): FrontStyle {
  const k = r.next(), stone = tileOr(look, 'concrete_grey', { age: 0.5, tint: '#ffffff' }, '#b5afa2');
  return { wall: k < 0.62 ? tileOr(look, r.pick(['brick_red', 'brick_red', 'brick_factory']), { age: 0.45 + age * 0.4, tint: r.pick(['#ffffff', '#e3cdc2', '#cdb7ab', '#f0ded4']) }, '#7d4030') : k < 0.84 ? tileOr(look, 'wall_stone_japan', { age: 0.5, tint: r.pick(['#d9d2c4', '#c4c3bd', '#ddd0b8']) }, '#8f897c') : tileOr(look, 'brick_red', { age: 0.7, tint: r.pick(['#c9d3c4', '#d8cfae', '#a9b6bf']) }, '#9a9484'), trim: look.paint(r.pick(['#d8d3c4', '#c9c2ae', '#3b4a40', '#5a2a24', '#2e3a4a']), { rough: 0.55, age: 0.4 + age * 0.6 }), stone, steps: r.chance(0.7) ? tileOr(look, 'stucco_white', { age: 0.55, tint: '#e6e2d8' }, '#d2cec4') : stone, w: W, side: r.chance(0.5), wide: r.chance(0.45), cornice: look.paint(r.pick(['#cfc8b6', '#4a3a30', '#3a4a42', '#d9d5c8']), { rough: 0.6, age: 0.6 }), awning: r.chance(0.3) ? r.pick(['#2f5a3c', '#7a2a24', '#2a4a6a']) : null, boarded: r.chance(0.14 + age * 0.12) ? 1 : 0, lamps: 0.34, door: r.pick(['#4a2620', '#26362a', '#27303c', '#c9c3b4', '#6a5236', '#7a1f1c']) };
}
/** Openings of a two-storey front, x from 0 to w. */
export function rowHoles(s: FrontStyle, r: Random, night: boolean, y = 0): FrontHole[] {
  const dx = s.side ? 0.75 : s.w - 0.75, out: FrontHole[] = [{ a: dx - 0.48, b: dx + 0.48, y0: y, y1: y + 2.55, kind: 'door', color: s.door, lit: r.chance(0.3) && night }], c = s.side ? (s.w + 1.35) / 2 : (s.w - 1.35) / 2, lit = () => r.chance(s.lamps) && night, k = s.boarded ? 'boarded' : 'window';
  if (s.wide) out.push({ a: c - 0.95, b: c + 0.95, y0: y + 0.85, y1: y + 2.35, kind: k, lit: lit() }); else for (const d of [-0.68, 0.68]) out.push({ a: c + d - 0.44, b: c + d + 0.44, y0: y + 0.8, y1: y + 2.45, kind: k, lit: lit() });
  const n = s.w > 4.2 && r.chance(0.4) ? 3 : 2; for (let i = 0; i < n; i++) { const m = (s.w * (i + 0.5)) / n; out.push({ a: m - 0.44, b: m + 0.44, y0: y + H + FLOOR + 0.6, y1: y + H + FLOOR + 2.15, kind: s.boarded && r.chance(0.7) ? 'boarded' : 'window', lit: lit() }); }
  return out;
}
/** One closed house of a row with its steps, x from 0 to w, front at z = 0, pavement at y = 0. */
export function rowShell(c: Construction, r: Random, s: FrontStyle, deep = 12, back = true): void {
  const { b, look, night } = c, tar = tileOr(look, 'asphalt_cracked', { tint: '#8a8a88', age: 0.8 }, '#33322f'), top = DROP + TOP + 0.35;
  front(b, look, r, { w: s.w, h: top, wall: s.wall, trim: s.trim, stone: s.stone, holes: [...rowHoles(s, r, night, DROP), { a: s.w * 0.5 - 0.35, b: s.w * 0.5 + 0.35, y0: 0.12, y1: 0.42, kind: 'boarded' }], age: 0.6, deep: 0.14 });
  cornice(b, s.cornice, s.w, top - 0.5); const dx = s.side ? 0.75 : s.w - 0.75;
  for (let i = 0; i < 3; i++) b.box(s.steps, dx - 0.6, 0, 0, dx + 0.6, DROP - (i * DROP) / 3, 0.36 + i * 0.29, 'xXYZ', undefined, 1 - i * 0.03);
  if (r.chance(0.35)) for (const e of [-0.56, 0.56]) b.bar(look.paint('#1d1d1d', { rough: 0.5 }), [[dx + e, DROP, 0.02], [dx + e, DROP + 0.85, 0.02], [dx + e, DROP + 0.8, 0.4], [dx + e, 0.85, 1.0], [dx + e, 0, 1.0]], 0.014, 6);
  if (s.awning) b.at(s.side ? s.w / 2 - 0.2 : 0.15, DROP + 2.75, 0, 0, () => awning(b, look, s.w / 2 + 0.05, 0, 0.85, s.awning!));
  if (r.chance(0.4)) { const x = s.w * r.pick([0.25, 0.75]), y = DROP + H + FLOOR + 0.62; if (look.has('aircon_window')) c.g.props.add('aircon_window', { on: c.zone('outside'), at: worldIn(c, b, x, y, 0.02), facing: facingIn(b), solid: false }); }
  b.box(tar, 0, top - 0.35, -deep, s.w, top - 0.32, 0, 'Y'); b.box(s.wall, 0, top - 0.35, -0.3, s.w, top + 0.02, -0.02, 'Yz'); b.bar(look.paint('#5a5650', { rough: 0.6, metal: 0.5, age: 0.6 }), [[s.w - 0.02, top - 0.4, 0.05], [s.w - 0.02, 0.1, 0.05]], 0.045, 7);
  if (back) b.at(s.w, 0, -deep, 180, () => front(b, look, r, { w: s.w, h: top - 0.35, wall: s.wall, trim: s.trim, holes: [{ a: 0.5, b: 1.35, y0: DROP - 0.1, y1: DROP + 2, kind: 'door', color: '#6a6a60' }, { a: 2.3, b: 3.3, y0: DROP + 0.9, y1: DROP + 2.2, kind: 'window', lit: r.chance(0.3) && night }, { a: 0.6, b: 1.5, y0: DROP + H + 0.9, y1: DROP + H + 2.3, kind: 'window', lit: r.chance(0.3) && night }, { a: 2.7, b: 3.6, y0: DROP + H + 0.9, y1: DROP + H + 2.3, kind: 'window', lit: r.chance(0.3) && night }], age: 0.7, deep: 0.1 }));
  if (r.chance(0.5)) { const x = r.range(1, s.w - 1), z = -r.range(3, 8), m = tileOr(look, 'brick_red', { age: 0.8 }, '#7d4030'); b.box(m, x - 0.3, top - 0.35, z - 0.3, x + 0.3, top + 0.8, z + 0.3); }
}
/** Where the builder stands now, as a place inside the house; and which way it faces. */
export function worldIn(_c: Construction, b: any, x: number, y: number, z: number): V3 { const v = new Vector3(x, y, z).applyMatrix4(b.m); return [v.x, v.y, v.z]; }
export function facingIn(b: any): number { const e = b.m.elements; return 180 + (Math.atan2(-e[8], e[10]) * 180) / Math.PI; }

/** Run-down brick row house in Baltimore, 1996: street, two storeys of rooms, back yard, alley. */
export function rowhouse(g: Game, opts: RowhouseOptions = {}): BuiltHouse {
  const v = options('place.rowhouse', opts, { at: ['point', [0, 0]], facing: ['number|point', 180], state: [STATE_RULE, 'squalid'], clutter: 'number?', opens: ['boolean', false], lights: ['some|on|off', 'some'], locked: ['boolean', true], street: ['boolean', true], cars: ['integer', 3], trees: 'any?', seed: SEED }), trees = new Trees('place.rowhouse', v.trees);
  const rng = seeded(g, 'rowhouse', v.seed), look = new Look(g), age = v.state === 'abandoned' ? 1 : v.state === 'squalid' ? 0.75 : 0.35, old = '#c8bea4', D = (o: object = {}) => ({ style: 'panel', color: old, open: rng.chance(0.5) ? rng.range(0.55, 1) : 0, ...o });
  const rooms = [room('living', 0, [[-2.2, 1.6, 2.2, 6.0]]), room('hallway', 0, [[1.08, -2.0, 2.2, 1.6]], 'stairs'), room('dining', 0, [[-2.2, -2.0, 1.08, 1.6]]), room('kitchen', 0, [[-2.2, -6.0, 2.2, -2.0]]),
    room('hallway', 1, [[-0.1, -3.0, 2.2, 1.6], [0.3, -4.2, 2.2, -3.0]], 'landing'), room('bedroom', 1, [[-2.2, 1.6, 2.2, 6.0]]), room('child', 1, [[-2.2, -3.0, -0.1, 1.6]]), room('bedroom', 1, [[-2.2, -6.0, 0.3, -3.0]]), room('bathroom', 1, [[0.3, -6.0, 2.2, -4.2]])];
  nameRooms(rooms); const wardrobes = [closetIn(rooms, 5, [-2.2, 1.6, -0.84, 2.46]), closetIn(rooms, 6, [-2.2, 0.74, -0.1, 1.6])];
  const plan = new Plan(rooms, [{ level: 0, rect: [1.08, -1.85, 2.2, 1.35], up: 'n', room: 1 }], [{ y: 0, height: H }, { y: H + FLOOR, height: H }]), sash = { style: 'sash', cols: 1 };
  cutDoor(plan, 0, -1, -1.45, 0.96, { style: 'front', color: '#5a221c', locked: v.locked, strength: 2, hinge: 'a' }, 2.5 - 0.42); cutDoor(plan, 0, 2, -0.7, 1.5, { arch: true }, 2.2); cutDoor(plan, 0, 1, 1.68, 0.8, { arch: true }); cutDoor(plan, 2, 3, -1.5, 0.82, D()); cutDoor(plan, 3, -1, 1.45, 0.86, { style: 'glass', color: old, locked: false, strength: 1 });
  cutDoor(plan, 4, 5, 0.62, 0.78, D()); cutDoor(plan, 4, 6, -2.3, 0.78, D()); cutDoor(plan, 4, 7, -3.6, 0.78, D()); cutDoor(plan, 4, 8, 1.5, 0.78, D({ open: 0.3 })); for (const i of wardrobes) cutCloset(plan, i, D({ open: 0 }));
  cutWindow(plan, 0, 'x', 6.0, 0.95, 1.75, 0.8, 1.5, sash); for (const x of [-1.1, 1.1]) cutWindow(plan, 1, 'x', 6.0, x, 0.9, 0.62, 1.5, sash); cutWindow(plan, 0, 'x', -6.0, -0.6, 1.0, 1.02, 1.15, sash); cutWindow(plan, 1, 'x', -6.0, -1.0, 0.9, 0.7, 1.4, sash); cutWindow(plan, 1, 'x', -6.0, 1.25, 0.6, 1.25, 0.8, sash);
  const p = placeOf(g, v.at, v.facing), out = skin('brick', look, rng.fork('skin'), age)!; p.at.y += DROP; out.plinth = { material: out.wall, height: DROP };
  out.skip = (w) => w.axis === 'z'; // the neighbours' walls
  return construct({ g, where: 'place.rowhouse', at: p.at, facing: p.facing, plan, state: v.state, rng, outside: out, furniture: true, clutter: v.clutter, opens: v.opens, lights: v.lights, windowLight: 0.65, extra: function* (c) {
    const { b, solids } = c, r = rng.fork('outside'), F = 6.0 + out.depth, B = -6.0 - out.depth; b.zone = 'outside';
    flatRoof(c, 0.1); const topY = TOP + 0.35; b.at(-W / 2, 0, F, 0, () => { b.box(out.wall, 0, TOP - 0.04, -0.3, W, topY, 0, 'YZz'); cornice(b, look.paint('#4a3a30', { rough: 0.6, age: 0.8 }), W, topY - 0.5); });
    const marble = tileOr(look, 'stucco_white', { age: 0.7, tint: '#dcd7cb' }, '#cfcac0'); // three worn white steps, straight onto the pavement
    { const x = -1.45; for (let i = 0; i < 3; i++) { b.box(marble, x - 0.62, -DROP, F, x + 0.62, -0.01 - (i * DROP) / 3, F + 0.4 + i * 0.29, 'xXYZ', undefined, 1 - i * 0.04); } solids.hexa('concrete', [[x - 0.62, -DROP - 0.1, F], [x + 0.62, -DROP - 0.1, F], [x + 0.62, -DROP - 0.1, F + 1.15], [x - 0.62, -DROP - 0.1, F + 1.15], [x - 0.62, -0.01, F + 0.3], [x + 0.62, -0.01, F + 0.3], [x + 0.62, -DROP, F + 1.15], [x - 0.62, -DROP, F + 1.15]]); solids.box('concrete', x - 0.62, -DROP, F, x + 0.62, -0.01, F + 0.36); const iron = look.paint('#1c1c1c', { rough: 0.5, age: 0.5 }); b.bar(iron, [[x + 0.58, -0.01, F + 0.03], [x + 0.58, 0.86, F + 0.03], [x + 0.58, 0.82, F + 0.4], [x + 0.58, 0.3, F + 1.05], [x + 0.58, -DROP, F + 1.05]], 0.015, 6); }
    const lamp = g.light.lamp({ kind: 'bulb', lm: 380, kelvin: 2700, radius: 0.04 }); lamp.position.set(-0.72, 2.25, F + 0.12); atDusk(c.g, lamp, c.night, r.chance(0.7) && v.lights !== 'off', c.mains); c.zone('outside').add(lamp); b.block(look.paint('#22201e', { rough: 0.5 }), -0.72, 2.3, F + 0.07, 0.1, 0.08, 0.14);
    if (r.chance(0.7) && look.has('aircon_window')) g.props.add('aircon_window', { on: c.zone('outside'), at: [1.1, H + FLOOR + 0.66, F], facing: 180, solid: false });
    // Back: a small landing and steps to the yard.
    const S = tileOr(look, 'concrete_grey', { age: 0.7 }, '#8f8b82'); b.at(0, 0, 0, 180, () => {}); { const x = 1.45, z = B; b.box(S, x - 0.6, -DROP - 0.1, z - 1.0, x + 0.6, -0.02, z); solids.box('concrete', x - 0.6, -DROP - 0.1, z - 1.0, x + 0.6, -0.02, z); for (let i = 1; i <= 2; i++) b.box(S, x - 0.6, -DROP - 0.1, z - 1.0 - i * 0.29, x + 0.6, -0.02 - (i * DROP) / 3, z - 1.0 - (i - 1) * 0.29); solids.hexa('concrete', [[x - 0.6, -DROP - 0.1, z - 1.9], [x + 0.6, -DROP - 0.1, z - 1.9], [x + 0.6, -DROP - 0.1, z - 1], [x - 0.6, -DROP - 0.1, z - 1], [x - 0.6, -DROP, z - 1.9], [x + 0.6, -DROP, z - 1.9], [x + 0.6, -0.02, z - 1], [x - 0.6, -0.02, z - 1]]); }
    yield; yardAndAlley(c, r, B, v.street ? END : W / 2, trees); yield; if (v.street) yield* street(c, r, F, B, v.cars);
    if (trees.left) { const G = new Garden(g, look, r.fork('more trees'), undefined, trees), y = -DROP - 0.01; G.fill(c, v.street ? [{ at: [27 - END, B - 17.6, END - 27, B - 13.6], y: () => y }] : []); c.zone('outside').add(G.commit(solids)); } // in the strip of grass beyond the alley
    yield; // The street is paved from the row to the alley and to the doors across; the neighbours' yards and what lies round the corners is plain ground.
    const E = END, a = B - 12.6, far = F + 14.1; surround(c, 'city', v.street ? [-E, a - 6, E, F + 27] : [-3, B - 13, 3, F + 3], -DROP, r.fork('far'), v.street, v.street ? ([[-E, a + 4.4, -2.2, B], [2.2, a + 4.4, E, B], [-E, B, 26 - E, F], [E - 26, B, E, F], [-E, a - 6, 26 - E, a], [E - 26, a - 6, E, a], [-E, far, E, F + 27]] as [number, number, number, number][]).map((at) => ({ at })) : [], null, undefined, v.street ? { road: F + 7.05 } : {});
    void steps; void wire;
  }, after: (c, h) => { const w = (x: number, z: number, y = -DROP) => c.root.localToWorld(new Vector3(x, y, z)); h.spots.street = w(-1.45, 13.2); h.spots.pavement = w(-1.45, 8.2); h.spots.yard = w(0, -10.5); h.spots.alley = w(-1, -16.6); (h.door('living', 'outside') as any).front = true; } });
}
function yardAndAlley(c: Construction, r: Random, B: number, wide: number, trees: Trees): void {
  const { b, solids, look, g } = c, slab = tileOr(look, 'concrete_floor', { age: 0.9 }, '#77736a'), y = -DROP, Z = B - 8.2, zone = c.zone('outside');
  for (let z = Z; z < B - 0.05; z += 2.05) for (const x of [-2.2, 0]) b.tinted(r.range(0.75, 1.05), () => b.box(slab, x + 0.006, y - 0.1, z + 0.006, x + 2.194, y + r.bell(0.008), z + 2.044, 'xXYzZ')); solids.box('concrete', -wide, y - 0.5, Z - 4.4, wide, y, B);
  wireFence(b, solids, look, [[-2.2, B], [-2.2, Z]], 1.25, y); boardFence(b, solids, look, [[2.2, B], [2.2, Z]], 1.7, () => y, r); wireFence(b, solids, look, [[-2.2, Z], [0.7, Z]], 1.25, y); // a gap at the back is the gate
  const put = (id: string, x: number, z: number, f: number, q: object = {}) => { if (look.has(id)) g.props.add(id, { on: zone, at: [x, y, z], facing: f, ...q }); };
  put('trash_can_rusty', -1.7, B - 1.0, 180); put('trash_can_full', -1.65, B - 1.9, 90); put('trash_bag', -1.1, B - 0.6, 30); put('clothesline', 0, B - 4.4, 90); put('bicycle', 1.9, B - 4.0, 92); put('mattress_double', -1.95, B - 5.6, 90, { tilt: 84 }); put('milk_crate', 0.9, B - 5.2, 20); put('tyre_old', -1.4, Z + 0.8, 0); put('litter_spread', 0.4, Z - 1.5, 0); put('shopping_cart', -1.0, Z - 1.9, 100);
  // The lines go over both fences, to a post in either neighbour's yard.
  if (look.has('clothesline')) { const iron = look.paint('#6d6f6c', { rough: 0.6, metal: 0.3, age: 0.8 }); for (const x of [-3.62, 3.62]) { b.bar(iron, [[x, y - 0.1, B - 4.4], [x, y + 2.12, B - 4.4]], 0.036, 8); b.bar(iron, [[x, y + 2.08, B - 6.75], [x, y + 2.08, B - 2.05]], 0.024, 6); solids.box('metal', x - 0.04, y, B - 4.44, x + 0.04, y + 2.1, B - 4.36); } }
  const G = new Garden(g, look, r.fork('weeds'), undefined, trees); for (let i = 0; i < 90; i++) { const s = r.pick([[-2.1, r.range(Z, B)], [2.08, r.range(Z, B)], [r.range(-2.1, 2.1), Z + 0.1], [r.range(-14, 14), Z - 0.2], [r.range(-14, 14), Z - 4.2]]); G.tuft(s[0] + r.bell(0.05), y, s[1] + r.bell(0.05), r.range(0.4, 1.3)); } if (r.chance(0.7) || trees.left) G.tree(-6.6, y, Z + 2.4, 7); zone.add(G.commit(solids));
}
function* street(c: Construction, r: Random, F: number, B: number, cars: number): Generator<unknown, void, void> {
  const { b, solids, look, g } = c, y = -DROP, x0 = -W / 2 - N * W, x1 = W / 2 + N * W, zone = c.zone('outside');
  const style: FrontStyle[] = []; for (let i = 0; i < 2 * N; i++) style.push(rowStyle(look, r.fork('s' + i), 0.6));
  for (let i = 0; i < N; i++) { b.at(-W / 2 - (i + 1) * W, y, F, 0, () => rowShell(c, r.fork('l' + i), style[i])); b.at(W / 2 + i * W, y, F, 0, () => rowShell(c, r.fork('r' + i), style[N + i])); yield; }
  solids.box('concrete', x0, y, B, -W / 2 - 0.02, y + 7, F); solids.box('concrete', W / 2 + 0.02, y, B, x1, y + 7, F);
  // End walls, painted advertising long gone.
  const wall = tileOr(look, 'brick_factory', { age: 0.8 }, '#7d4030'); for (const [x, s] of [[x0, -1], [x1, 1]] as const) b.at(x, y, s > 0 ? F : B, s > 0 ? -90 : 90, () => front(b, look, r, { w: F - B, h: DROP + TOP, wall, trim: wall, holes: [], age: 0.8 }));
  const asphalt = tileOr(look, 'asphalt_cracked', { age: 0.85, tint: '#c9c9c6' }, '#3f3f3d'), slab = tileOr(look, 'pavement_slabs', { age: 0.85 }, '#8f8b82'), Z = F + 2.75, wide = 8.6, far = Z + wide + 2.75;
  roadway(b, solids, look, r, { x0: x0 - 26, x1: x1 + 26, z0: Z, width: wide, y, walk: 2.59, verge: 0, road: asphalt, slab, grass: slab });
  for (let i = 0; i < 2 * N + 2; i++) { const s = rowStyle(look, r.fork('o' + i), 0.65); b.at(x0 + (i + 1) * W, y, far, 180, () => rowShell(c, r.fork('f' + i), s, 11, false)); yield; }
  solids.box('concrete', x0, y, far, x0 + (2 * N + 2) * W, y + 7, far + 11);
  // Across the alley the backs of the next street; beyond the corners more blocks, only as shapes.
  const alley = B - 8.2 - 4.4; b.box(asphalt, x0 - 26, y - 0.1, alley, x1 + 26, y - 0.004, alley + 4.4, 'Y'); for (let i = 0; i < 2 * N + 1; i++) b.at(x0 + i * W, y, alley - 6, 0, () => front(b, look, r, { w: W, h: 6.6, wall: r.chance(0.6) ? wall : tileOr(look, 'brick_red', { age: 0.6 }, '#7d4030'), trim: look.paint('#b9b2a0', { age: 0.7 }), holes: [{ a: 0.6, b: 1.45, y0: 0.4, y1: 2.45, kind: 'door' }, { a: 2.5, b: 3.4, y0: 1.2, y1: 2.6, kind: 'window', lit: r.chance(0.3) && c.night }, { a: 0.7, b: 1.6, y0: 3.9, y1: 5.3, kind: 'window', lit: r.chance(0.35) && c.night }, { a: 2.7, b: 3.6, y0: 3.9, y1: 5.3, kind: 'window', lit: r.chance(0.35) && c.night }], age: 0.8, deep: 0.1 }));
  boardFence(b, solids, look, [[x0, alley], [x1, alley]], 1.7, () => y, r); solids.box('grass', x0, y - 0.4, alley - 6, x1, y, alley); b.box(tileOr(look, 'lawn_mown', { tint: '#bda77c', age: 0.9 }, '#4a4a30'), x0, y - 0.2, alley - 6, x1, y - 0.01, alley, 'Y');
  for (const s of [-1, 1]) for (const [z, f] of [[F - 6, 0], [far + 6, 180]] as const) { const x = s < 0 ? x0 - 32 : x1 + 10; b.at(f ? x + 22 : x, y, z + (f ? -6 : 6), f, () => front(b, look, r, { w: 22, h: 9, wall, trim: look.paint('#b9b2a0', { age: 0.7 }), stone: tileOr(look, 'concrete_grey', {}, '#a8a296'), holes: Array.from({ length: 15 }, (_, i) => ({ a: 1 + (i % 5) * 4.2, b: 2.4 + (i % 5) * 4.2, y0: 1.1 + Math.floor(i / 5) * 2.9, y1: 2.7 + Math.floor(i / 5) * 2.9, kind: 'window' as const, lit: r.chance(0.3) && c.night })), age: 0.7 })); }
  yield; furnishStreet(c, { x0: x0 - 8, x1: x1 + 8, near: Z - 0.45, far: Z + wide + 0.45, y, r, every: 27, wires: true, skip: [[-1.45, 2.4]] });
  const put = (id: string, x: number, z: number, f: number, q: object = {}) => { if (look.has(id)) g.props.add(id, { on: zone, at: [x, y, z], facing: f, ...q }); };
  for (let i = 0; i < 9; i++) { const near = r.chance(0.6), x = r.range(x0 + 2, x1 - 2); if (near && Math.abs(x + 1.45) < 2.2) continue; put(r.pick(['trash_can_metal', 'trash_can_rusty', 'trash_bag', 'trash_can_full', 'trash_bag', 'milk_crate']), x, near ? F + 0.55 : far - 0.55, near ? 180 : 0); }
  yield; // Every house has its rubbish out, and what nobody wanted any more stands at the kerb. By a chance of its own; before our door the pavement stays free.
  { const q = r.fork('rubbish'), BIN = ['trash_bag', 'trash_bag', 'trash_can_metal', 'trash_can_rusty', 'trash_can_full', 'milk_crate'], ours = (x: number) => Math.abs(x + 1.45) < 3.4;
    for (let i = 0; i < 2 * N + 1; i++) for (const over of [0, 1]) { const x = x0 + (i + q.range(0.36, 0.62)) * W; if ((!over && ours(x)) || q.chance(0.3)) continue; for (let k = 0, n = q.int(1, 3); k < n; k++) put(q.pick(BIN), x + k * 0.62 + q.bell(0.04), over ? far - 0.5 : F + 0.5, (over ? 0 : 180) + q.bell(20)); }
    const kerb = (x: number, over: boolean, what: readonly (readonly [string, number, number, object?])[]) => { for (const [id, dx, f, o] of what) put(id, x + dx, over ? Z + wide + 0.62 : Z - 0.62, (over ? 180 : 0) + f, o ?? {}); };
    kerb(6.2, true, [['chair_broken', 0, 30], ['trash_bag', 0.6, 0], ['trash_bag', 1.05, 70], ['tv_crt_90s', -0.7, 200]]); kerb(-7.4, true, [['mattress_double', 0, 90, { tilt: 80 }], ['trash_bag', 1.3, 20], ['suitcases_old', -1.4, 10]]); kerb(-12.5, false, [['trash_bag', 0, 0], ['trash_can_full', 0.7, 15], ['crates_dirty', -1.3, 4]]); kerb(11.2, false, [['trash_bag', 0, 40], ['trash_bag', 0.5, 0]]); if (cars > 1 && look.has('car_under_cover')) g.props.add('car_under_cover', { on: zone, at: [3.4, y - 0.17, Z + wide - 1.1], facing: 91 }); // nobody has driven it for years
    for (const [x, z] of [[4.4, far - 1.4], [-5.6, F + 1.7]]) put('litter_spread', x, z, q.range(0, 360)); }
  put('phone_booth', x1 - 4, F + 0.6, 180); put('mailbox_street', x0 + 5, Z - 0.6, 0); put('newspaper_box', x1 - 6.5, F + 0.5, 180); put('stop_sign', x1 + 1.5, Z - 0.5, 90); put('dumpster_blue', 9, B - 10.6, 90); put('chair_plastic', -3.4, F + 0.7, 170); put('sofa_beige_worn', 13.5, F + 0.75, 182);
  for (let i = 0; i < 46; i++) { const x = r.range(x0, x1), z = r.pick([Z + r.range(0.05, 0.5), Z + wide - r.range(0.05, 0.5), F + r.range(0.1, 2), far - r.range(0.1, 2), B - r.range(9, 12)]), k = r.int(0, 3), h = z > Z && z < Z + wide ? y - 0.19 : y + 0.012; b.at(x, h, z, r.range(0, 360), () => { const t = c.rooms[0]!.t; if (k === 0) t.b.lying(t.sheet, 0, 0, 0, 0.3, 0.4, cellOf(0, 12, 6, 0)); else if (k === 1) t.b.with(lie(), () => t.can(r.int(10, 13), 0.033, 0.12)); else if (k === 2) t.dye(r.pick(['#d8d2c4', '#b8b0a0']), (m) => t.b.sheet(m, 3, 3, (u, w) => [(u - 0.5) * 0.24, 0.012 + 0.02 * Math.sin(u * 5 + w * 3), (0.5 - w) * 0.2]), true); else t.b.with(lie(), () => t.bottle('beer')); }); }
  yield; if (look.has('sheet_graffiti')) for (let i = 0; i < 7; i++) { const near = r.chance(0.5), k = r.int(0, 5), q = cellOf(k, 3, 2, 0.01), w = r.range(1.0, 1.9); b.at(r.range(x0 + 3, x1 - 3), y, near ? F + 0.012 : far - 0.012, near ? 0 : 180, () => b.card(look.marks('sheet_graffiti'), 0, 0.5, 0, w, w, q)); }
  park(c, ['sedan_us', 'hatch_eu', 'van_us', 'pickup_us', 'sedan_jp', 'taxi_us'], ([[-9.5, Z + 1.15, 90], [7.5, Z + 1.1, 90], [2.5, Z + wide - 1.15, 270], [-15.5, Z + wide - 1.1, 270], [16, Z + 1.15, 90]] as [number, number, number][]).slice(0, cars), y - 0.17, r);
}
import { Matrix4 } from 'three/webgpu';
const lie = () => new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.034, 0);
