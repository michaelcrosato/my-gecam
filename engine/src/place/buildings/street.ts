import { type Object3D, Vector3 } from 'three/webgpu';
import type { MeshStandardMaterial as Mat } from 'three/webgpu';
import type { Built, Facing, Game, Place, Route } from '../../contract.ts';
import { fail, options } from '../../core/errors.ts';
import { follows } from '../../core/link.ts';
import { atDusk } from './system.ts';
import type { Random } from '../../core/random.ts';
import type { World } from '../../world/index.ts';
import type { BuiltHouse } from './assemble.ts';
import { maybe } from './doors.ts';
import { furnishStreet, house, lampPost, park, roadway, shellHouse } from './house.ts';
import { cellOf } from './look.ts';
import type { Rect } from './mesh.ts';
import { awning, boardFence, cornice, front, type FrontHole, Garden, hull, patch, steps, tileOr, Trees, wire } from './outside.ts';
import { rowhouse, rowShell, rowStyle } from './rowhouse.ts';
import { diner, gardenCentre, office, shop } from './shops.ts';
import { type Open, openAir, rubbish, Signs } from './stage.ts';
import { type Cover, CROSS, desert, type DesertLot, FRONT, mudHouse } from './desert.ts';
import { named } from './names.ts';
import { SEED, seeded, within } from './seed.ts';
import { surround } from './surround.ts';

export type StreetKind = 'main' | 'rowhouses' | 'suburb' | 'tokyo' | 'desert';
export interface StreetOptions {
  /** Middle of the street. */
  at?: Place; /** Heading along it. */ facing?: Facing; kind?: StreetKind; length?: number; cars?: number;
  /** Shops one can walk into: 'shop', 'diner', 'office'. */
  open?: readonly ('shop' | 'diner' | 'office')[];
  /** How many of its houses can be entered: they come back as houses.house1, house2 ... (on a main street the shops). */
  enter?: number;
  /** 0 deserted .. 1 busy: parked cars, people on the pavements, now and then a car, litter. Default 0.5; a desert town is empty. */
  life?: number;
  /** Desert only: a street that crosses it, and lanes behind the houses. */
  crossroads?: boolean; seed?: string | number;
  /** Trees along it and in its gardens: false none, a number so many (on a main street and between row houses in the pavement). Left out: as many as suit it. */
  trees?: boolean | number;
}
export interface Street extends Built { /** Points along the middle of the road, from one end to the other. */ readonly path: Vector3[]; readonly houses: Record<string, BuiltHouse>; /** Other ways, each from end to end: the street that crosses, lanes behind the houses. */ readonly lanes: Vector3[][]; /** Places behind walls, wrecks, stalls, sandbags. */ readonly cover: Cover[]; /** Heading to look at first from every spot. */ readonly views: Record<string, number> }
const sign = (r: Random): 1 | -1 => (r.next() < 0.5 ? -1 : 1);
type Lot = { x: number; w: number; side: -1 | 1; name?: string };
const RULES = { at: ['point', [0, 0]], facing: ['number|point', 0], length: ['positive', 130], cars: 'integer?', open: ['array', []], enter: ['integer', 0], life: 'number?', crossroads: ['boolean', false], trees: 'any?' } as const;


const NAMES: [string, string, string, 'block' | 'serif' | 'hand', number][] = [['HARDWARE', '#8c2a1e', '#efe6cc', 'block', 0], ['RADIO & TV REPAIR', '#23405e', '#eadfae', 'block', 1], ["LADIES' WEAR", '#e6dcc2', '#5a2a3a', 'serif', 2], ['THRIFT SHOP', '#d9c77a', '#3a2a1a', 'block', 3], ["EARL'S BARBER SHOP", '#efeadb', '#8c1e1e', 'serif', 4], ['FLOWERS & SEED', '#2f5a34', '#efe6cc', 'serif', 5], ['DRUGS', '#d8d2c0', '#1e4a7a', 'block', 0], ['VIDEO RENTAL', '#1c1c22', '#e8c23a', 'block', 1], ['SHOES', '#5a2a22', '#efe0c0', 'serif', 2], ['PAWN SHOP', '#e0b83a', '#1c1c1c', 'block', 3], ['LIQUORS', '#1f2a4a', '#e85a3a', 'block', 0], ['BAKERY', '#e8dcc0', '#7a4a2a', 'hand', 5], ['INSURANCE', '#c9cdbc', '#2a3a3a', 'serif', 4], ['LAUNDROMAT', '#a9c6cf', '#1e3a5a', 'block', 1]];
/** Two-storey brick block with a shop below, x from 0 to w, pavement at y = 0. */
function shopBlock(c: Open, r: Random, w: number, signs: Signs, i: number): void {
  const { b, look, night } = c, tall = r.chance(0.72), h = tall ? r.range(7.6, 8.8) : r.range(4.7, 5.4), [text, ground, ink, style, pic] = NAMES[i % NAMES.length], wall = r.chance(0.72) ? tileOr(look, r.pick(['brick_red', 'brick_factory', 'brick_yellow']), { age: 0.55, tint: r.pick(['#ffffff', '#e8d6cb', '#d8c6b8']) }, '#7d4030') : tileOr(look, 'stucco_white', { tint: r.pick(['#d8ccb0', '#b9c2b4', '#cdb7a0']), age: 0.6 }, '#cfc5ae'), trim = look.paint(r.pick(['#3a4a42', '#5a3026', '#cfc8b6', '#2c3644', '#7a6a4a']), { rough: 0.5, age: 0.55 }), stone = tileOr(look, 'concrete_grey', { age: 0.5, tint: '#ffffff' }, '#b5afa2'), dx = r.chance(0.5) ? 0.35 : w - 1.35, open = r.chance(0.8), lit = r.chance(0.35) || !night, holes: FrontHole[] = [];
  const a = dx < 1 ? 1.6 : 0.35, e = dx < 1 ? w - 0.35 : w - 1.6;
  holes.push({ a: dx, b: dx + 1.0, y0: 0.08, y1: 2.55, kind: 'door', color: r.pick(['#3a2a22', '#26362a', '#c9c3b4']), lit: lit && open }, open ? { a, b: e, y0: 0.55, y1: 2.6, kind: 'shop', pic, lit: lit && night } : { a, b: e, y0: 0.55, y1: 2.6, kind: 'boarded' });
  if (tall) { const n = Math.max(2, Math.round(w / 1.9)); for (let k = 0; k < n; k++) { const m = (w * (k + 0.5)) / n; holes.push({ a: m - 0.45, b: m + 0.45, y0: 4.55, y1: 6.3, kind: r.chance(0.08) ? 'boarded' : 'window', lit: r.chance(0.25) && night }); } }
  front(b, look, r, { w, h, wall, trim, stone, holes, age: 0.6, deep: 0.16 }); if (tall) cornice(b, trim, w, h - 0.62, 0.5); else b.box(stone, -0.02, h, -0.25, w + 0.02, h + 0.14, 0.06);
  const mat = night && open && lit ? signs.lit : signs.plain; b.card(mat, w / 2, 2.86, 0.09, Math.min(w - 0.5, 5.6), 0.7, signs.paint(text, ground, ink, style)); b.box(trim, 0.16, 2.8, 0, w - 0.16, 3.62, 0.08, 'xXyYZ', 'x');
  if (open && r.chance(0.6)) b.at(0.3, 2.78, 0.06, 0, () => awning(b, look, w - 0.6, 0, r.range(1.0, 1.5), r.pick(['#2f5a3c', '#7a2a24', '#2a4a6a', '#8a6a2a']), r.chance(0.6)));
  if (r.chance(0.4)) b.at(w - 0.5, 3.7, 0.65, 90, () => { const q = signs.paint(r.pick(['OPEN', 'CAFE', 'RX', 'TV', 'LOANS', 'BAR']), '#1c1c22', '#ff5a3a', 'block'); for (const s of [0, 180]) b.at(0, 0, 0, s, () => b.card(night ? signs.lit : signs.plain, 0, 0, 0.05, 0.95, 0.5, q)); b.box(trim, -0.5, -0.03, -0.049, 0.5, 0.53, 0.049); });
  hull(b, look, wall, w, h, 14);
}
function mainStreet(c: Open, r: Random, L: number, lots: Lot[], signs: Signs): void {
  const { b, look, solids, g } = c, y = 0, road = tileOr(look, 'asphalt_cracked', { age: 0.75, tint: '#d9d9d6' }, '#4a4a48'), slab = tileOr(look, 'concrete_grey', { age: 0.7, tint: '#d9d4c8' }, '#8f8b82'), W = 11.6, walk = 3.1, z0 = -W / 2, edge = W / 2 + 0.16 + walk;
  roadway(b, solids, look, r, { x0: -L / 2 - 45, x1: L / 2 + 45, z0, width: W, y, walk, verge: 0, road, slab, grass: slab, line: '#c9a43a' });
  const paint = look.paint('#d9d6cc', { rough: 0.7, age: 0.8 }); for (const s of [-1, 1]) for (let x = -L / 2 + 3; x < L / 2; x += 6) b.at(x, y - 0.18, s * (W / 2 - 1.1), 0, () => b.box(paint, -0.05, 0, -1.05, 0.05, 0.004, 1.05, 'Y'));
  let k = r.int(0, 13);
  for (const side of [-1, 1] as const) {
    let x = -L / 2;
    const taken = lots.filter((q) => q.side === side).sort((p, q) => p.x - q.x);
    while (x < L / 2 - 3) { const next = taken.find((q) => q.x + q.w > x + 0.01), room = Math.min(L / 2, next ? next.x : L / 2) - x; if (next && room < 4) { x = next.x + next.w; continue; } if (r.chance(0.09) && room > 9) { gap(c, r, side < 0 ? x : x, edge, side, 5); x += 5; continue; } let w = Math.min(room, r.range(5.6, 9.4)); if (room - w < 4.5) w = room; b.at(side < 0 ? x : x + w, y, side * edge, side < 0 ? 0 : 180, () => shopBlock(c, r, w, signs, k++)); solids.box('concrete', x, y, side < 0 ? -edge - 14 : edge, x + w, y + 8, side < 0 ? -edge : edge + 14); x += w; }
  }
  const posts = furnishStreet(c, { x0: -L / 2, x1: L / 2, near: -W / 2 - 0.5, far: W / 2 + 0.5, y, r, every: 26, wires: true, skip: [], kelvin: 2050 });
  const put = (id: string, x: number, s: number, d: number, f = 0) => { if (look.has(id)) g.props.add(id, { on: c.zone('outside'), at: [x, y, s * (W / 2 + d)], facing: (s < 0 ? 180 : 0) + f }); };
  for (let x = -L / 2 + 5; x < L / 2; x += 9.5) { const s = sign(r); const id = r.pick(['bench_street', 'bin_street', 'newspaper_box', 'parking_meter', 'bin_street', 'mailbox_street', 'trash_can_metal']), wide = id === 'bench_street' ? 1.05 : 0.6; let q = x + r.bell(1); const d = r.chance(0.5) ? 0.7 : 2.7; while (posts.some(([a, e]) => Math.abs(a - q) < wide && Math.abs(e - s * (W / 2 + d)) < 0.55)) q += 0.3; /* beside a lamp or a pole, not in it */ put(id, q, s, d, 0); }
  if (look.has('sign_ads_us')) for (const [x, s2] of [[-18, 1], [27, -1]] as const) { const k = r.int(0, 3), m = look.print('sign_ads_us', { rough: 0.6, glow: c.night ? 24 : undefined }), post = look.paint('#4a4640', { rough: 0.7, age: 0.8 }); b.at(x, 8.4, s2 * (edge + 3), s2 < 0 ? -24 : 156, () => { for (const p of [-2.4, 0, 2.4]) b.block(post, p, -1.4, -0.3, 0.14, 1.6, 0.14); b.box(post, -3.3, 0.1, -0.16, 3.3, 3.4, -0.02); b.card(m, 0, 0.16, 0, 6.4, 3.2, cellOf(k, 2, 2, 0.02)); }); }
  put('phone_booth', 12, -1, 2.4); put('traffic_signal_us', L / 2 + 3, 1, 0.7, 270); put('stop_sign', -L / 2 - 2, -1, 0.7, 90);
  rubbish(c, r, 40, () => { const s = sign(r), x = r.range(-L / 2, L / 2); return r.chance(0.6) ? [x, y - 0.2, s * (W / 2 - r.range(0.05, 0.5))] : [x, y + 0.01, s * (edge - r.range(0.05, 0.4))]; });
}
/** Places for small trees along both pavements, each in a square of earth: they stand there only if the game asks for so many. `kerb`: from the middle of the road. */
function alongPavement(c: Open, G: Garden, L: number, kerb: number): void {
  const { b, look, g } = c, earth = tileOr(look, 'rubble_ground', { age: 0.8, tint: '#a08a70' }, '#4a3a2c'), iron = look.paint('#34312e', { rough: 0.6, metal: 0.4, age: 0.6 }), p = new Vector3(), down = new Vector3(0, -1, 0);
  for (const s of [-1, 1]) for (let x = -L / 2 + 4.5; x < L / 2 - 3; x += 7.5) for (const e of [0, 1.6, -1.6]) {
    const X = x + e, z = s * (kerb + 0.7), taken = (dx: number, dz: number) => (c.solids.over(X + dx, z + dz)?.y ?? 0) > 0.3 || !!g.world.ray(c.root.localToWorld(p.set(X + dx, 5, z + dz)), down, 4.7, { people: false });
    if ((Math.abs(X) < 2 && s > 0) || [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.6], [0, -0.45], [1.4, 0], [-1.4, 0]].some(([dx, dz]) => taken(dx, dz))) continue;
    G.spare(X, 0, z, 5.4, () => { b.zone = 'outside'; b.box(earth, X - 0.46, 0.004, z - 0.46, X + 0.46, 0.012, z + 0.46, 'Y'); for (const q of [-0.48, 0.48]) { b.box(iron, X - 0.5, 0, z + q - 0.02, X + 0.5, 0.02, z + q + 0.02); b.box(iron, X + q - 0.02, 0, z - 0.5, X + q + 0.02, 0.02, z + 0.5); } }); break;
  }
}
/** An empty lot between two blocks: fence, weeds, rubbish. */
function gap(c: Open, r: Random, x: number, edge: number, side: number, w: number): void { const { b, look, solids, g } = c, z0 = side < 0 ? -edge - 12 : edge, z1 = side < 0 ? -edge : edge + 12; patch(b, tileOr(look, 'rubble_ground', { age: 0.7, tint: '#cfc6b4' }, '#6b6354'), x, z0, x + w, z1, (px, pz) => 0.034 + 0.03 * Math.sin(px * 3) * Math.sin(pz * 2), () => 0.9); solids.box('gravel', x, -0.5, z0, x + w, 0.03, z1); boardFence(b, solids, look, [[x, side < 0 ? z0 : z1], [x + w, side < 0 ? z0 : z1]], 2, () => 0, r); for (const id of ['dumpster_blue', 'trash_bag', 'litter_spread', 'tyre_old', 'trash_can_rusty']) if (look.has(id) && r.chance(0.7)) g.props.add(id, { on: c.zone('outside'), at: [x + r.range(0.9, w - 0.9), 0, side * (edge + r.range(2, 9))], facing: r.range(0, 360) }); }

function tokyo(c: Open, r: Random, L: number, signs: Signs): void {
  const { b, look, solids, g, night } = c, W = 4.6, edge = W / 2 + 0.55, asphalt = tileOr(look, 'asphalt_clean', { age: 0.7, tint: '#c9c9cc' }, '#3f4042'), line = look.paint('#d9d9d4', { rough: 0.6, age: 0.7, surface: { retro: 0.4 } }), zone = c.zone('outside');
  patch(b, asphalt, -L / 2 - 30, -edge, L / 2 + 30, edge, (_x, z) => -0.02 * (z / edge) ** 2, (x, z) => 0.92 + 0.08 * Math.sin(x * 0.6) * Math.sin(z * 2) - 0.2 * Math.exp(-(edge - Math.abs(z)) / 0.25), 0.9); solids.box('asphalt', -L / 2 - 30, -0.5, -edge, L / 2 + 30, 0, edge);
  for (const s of [-1, 1]) { b.box(line, -L / 2 - 30, 0, s * (W / 2 - 0.4) - 0.07, L / 2 + 30, 0.006, s * (W / 2 - 0.4) + 0.07, 'Y'); const drain = tileOr(look, 'concrete_grey', { age: 0.8 }, '#8f8b82'); for (let x = -L / 2; x < L / 2; x += 0.6) b.tinted(r.range(0.7, 1), () => b.box(drain, x + 0.008, -0.1, s * (edge - 0.34) - 0.17, x + 0.592, 0.012, s * (edge - 0.34) + 0.17, 'xXYzZ')); }
  const words: [string, string, string][] = [['ラーメン', '#c22a1e', '#f4e6c0'], ['居酒屋', '#1c1c1c', '#f0d060'], ['たばこ', '#d8d2c0', '#b01c1c'], ['喫茶', '#4a2a1c', '#ead9b0'], ['スナック 花', '#5a1c4a', '#f4c0d8'], ['質', '#1e3a7a', '#f0f0e0'], ['カラオケ', '#e0b020', '#1c1c4a'], ['理容', '#e6e6e0', '#1c4a8a'], ['酒', '#8a1c1c', '#f4ead0'], ['電気', '#1c5aa0', '#f0f0e0'], ['寿司', '#1c2a5a', '#f4ead0'], ['クリーニング', '#e6ece6', '#2a7a4a']];
  for (const side of [-1, 1] as const) for (let x = -L / 2; x < L / 2 - 2; ) {
    const store = look.has('facade_convenience') && x > -8 && x < 2 && side > 0 && !(c as any).store, w = store ? 9.4 : r.range(3.6, 7.2), n = r.pick([2, 2, 3, 3, 4, 5]), h = 0.35 + n * 2.9, k = r.next(), wall = k < 0.4 ? tileOr(look, r.pick(['facade_tiles_dark', 'tiles_tunnel']), { age: 0.55, tint: r.pick(['#ffffff', '#cdb79c', '#a9988a', '#b7c0c4']) }, '#8a8478') : k < 0.8 ? tileOr(look, 'concrete_wall', { age: 0.8, tint: r.pick(['#ffffff', '#e6ddc8', '#d0d4d4']) }, '#8f897c') : tileOr(look, 'wall_wood_japan', { age: 0.5, tint: '#ffffff' }, '#2a2622'), trim = look.paint(r.pick(['#8d9092', '#5c5f61', '#3c3a36']), { rough: 0.45, metal: 0.4, age: 0.5 }), holes: FrontHole[] = [], shopFront = !store && r.chance(0.62), shut = r.chance(night ? 0.4 : 0.2), word = r.pick(words);
    const dx = r.chance(0.5) ? 0.3 : w - 1.15; if (store) { (c as any).store = true; holes.push({ a: 0.1, b: w - 0.1, y0: 0.04, y1: 3.0, kind: 'shop', photo: { id: 'facade_convenience', part: [0, 0.02, 1, 0.985], glow: night ? 130 : 30 } }); if (night) for (const q of [0.25, 0.75]) { const l = g.light.lamp({ kind: 'panel', lm: 2600, kelvin: 5200, size: [4, 1.9], bare: true } as any); l.position.set(x + w * q, 1.5, side * (edge - 0.02)); l.rotation.y = side > 0 ? 0 : Math.PI; zone.add(l); } } else holes.push({ a: dx, b: dx + 0.85, y0: 0.05, y1: 2.15, kind: 'door', color: r.pick(['#5a4a3a', '#7a7e80', '#2c3a34']), lit: r.chance(0.6) && night });
    const a = dx < 1 ? 1.4 : 0.3, e = dx < 1 ? w - 0.3 : w - 1.4; if (!store && e - a > 1) holes.push(shopFront && !shut ? { a, b: e, y0: 0.35, y1: 2.35, kind: 'shop', pic: r.int(0, 5), lit: night } : { a, b: e, y0: shopFront ? 0.05 : 1.0, y1: 2.35, kind: shopFront ? 'boarded' : 'window', lit: r.chance(0.5) && night });
    for (let f = 1; f < n; f++) { const m = Math.max(1, Math.round(w / 2.4)); for (let q = 0; q < m; q++) { const cx = (w * (q + 0.5)) / m; holes.push({ a: cx - 0.8, b: cx + 0.8, y0: f * 2.9 + 0.95, y1: f * 2.9 + 2.25, kind: 'window', lit: r.chance(0.42) && night }); } }
    b.at(side < 0 ? x : x + w, 0, side * edge, side < 0 ? 0 : 180, () => {
      front(b, look, r, { w, h, wall, trim, holes, age: 0.7, deep: 0.12 });
      if (shopFront && shut && e - a > 1) { const m = tileOr(look, r.chance(0.6) ? 'shutter_grey' : 'shutter_rusty', { age: 0.5 }, '#7c8084'); b.box(m, a, 0.02, -0.09, e, 2.35, -0.05, 'Z'); }
      if (shopFront) { const s = signs.paint(word[0], word[1], word[2], 'block'); b.card(night && !shut ? signs.lit : signs.plain, w / 2, 2.5, 0.13, Math.min(w - 0.3, 3.6), 0.52, s); b.box(trim, 0.12, 2.44, 0, w - 0.12, 3.08, 0.12, 'xXyYZ'); }
      if (look.has('sign_neon_jp') && r.chance(0.5)) { const k = r.int(0, 5), H = r.range(1.7, 3), q = Math.min(w - 0.3, w * 0.88), x0 = [0.018, 0.175, 0.34, 0.505, 0.672, 0.835][k], m2 = look.print('sign_neon_jp', { rough: 0.4, glow: r.chance(0.85) && night ? 170 : undefined }); b.at(q, 3.1 + r.range(0, 0.7), 0.42, 90, () => { b.box(trim, -0.31, -0.02, -0.08, 0.31, H + 0.02, 0.08); for (const f of [0, 180]) b.at(0, 0, 0, f, () => b.card(m2, 0, 0, 0.085, 0.58, H, [x0, 0.085, x0 + 0.142, 0.905])); }); } else if (r.chance(0.6)) { const s = signs.paint(word[0], word[1], word[2], 'block'), H = r.range(1.0, 2.4), lit = r.chance(0.75) && night, q = Math.min(w - 0.4, w * 0.85); b.at(q, 3.3 + r.range(0, 0.6), 0.45, 90, () => { b.box(trim, -0.34, -0.03, -0.09, 0.34, H + 0.03, 0.09); const v = word[0].length > 1 ? 1 : 0; void v; for (const f of [0, 180]) b.at(0, 0, 0, f, () => b.quad(lit ? signs.lit : signs.plain, [[-0.3, 0, 0.095], [0.3, 0, 0.095], [0.3, H, 0.095], [-0.3, H, 0.095]], [[s[2], s[3]], [s[2], s[1]], [s[0], s[1]], [s[0], s[3]]])); }); }
      for (let f = 1; f < n; f++) { if (r.chance(0.55)) { const y = f * 2.9 + 0.1, bw = Math.min(w - 0.4, 2.8), m = look.paint('#9a9d9e', { rough: 0.5, metal: 0.5, age: 0.6 }); b.box(tileOr(look, 'concrete_wall', { age: 0.9 }, '#8f897c'), 0.2, y - 0.12, 0, 0.2 + bw, y, 0.85); b.bar(m, [[0.22, y, 0.83], [0.22, y + 0.95, 0.83], [0.2 + bw, y + 0.95, 0.83], [0.2 + bw, y, 0.83]], 0.018, 6); for (let p = 0.32; p < bw; p += 0.115) b.bar(m, [[0.2 + p, y, 0.83], [0.2 + p, y + 0.95, 0.83]], 0.007, 4); if (r.chance(0.6)) for (let p = 0.4; p < bw - 0.3; p += 0.42) c.t.dye(r.pick(['#d9d5cb', '#8aa0b8', '#b87a7a', '#d8cda0']), (q) => b.sheet(q, 4, 5, (u, v) => [0.2 + p + (u - 0.5) * 0.36, y + 1.6 - (1 - v) * 0.62, 0.6 + 0.02 * Math.sin(u * 9 + p)]), true); } else if (look.has('aircon_wall') && r.chance(0.3)) g.props.add('aircon_wall', { on: zone, at: inB(b, w * r.range(0.25, 0.75), f * 2.9 + 0.3, 0.02), facing: faceB(b), solid: false }); }
      const pipe = look.paint('#8a867c', { rough: 0.6, age: 0.7 }); b.bar(pipe, [[w - 0.08, 0, 0.06], [w - 0.08, h, 0.06]], 0.04, 6); b.bar(pipe, [[0.1, 2.4, 0.04], [0.1, h - 0.5, 0.04]], 0.018, 5);
      hull(b, look, wall, w, h, 9);
    });
    solids.box('concrete', x, 0, side < 0 ? -edge - 9 : edge, x + w, h, side < 0 ? -edge : edge + 9); x += w + (r.chance(0.2) ? 0.5 : 0.04);
  }
  const add = (id: string, x: number, s: number, d: number, f = 0, q: object = {}) => { if (look.has(id)) g.props.add(id, { on: zone, at: [x, 0, s * (edge - d)], facing: (s < 0 ? 180 : 0) + f, ...q }); };
  for (let x = -L / 2 + 3; x < L / 2; x += 5.2) { const s = sign(r), k = r.next(), beside = (wide: number): number => { let q = x; const n = Math.round((x + L / 2 - 6) / 23), at = -L / 2 + 6 + 23 * n; while ((n % 2 ? -1 : 1) === s && Math.abs(q - at) < wide) q += 0.2; return q; }; /* the poles come below */ if (k < 0.3 && look.has('flat_vending')) vending(c, beside(0.8), s, edge, r); else { const id = r.pick(['bicycle', 'crate_plastic', 'beer_crate', 'traffic_cone', 'aircon_outdoor', 'trash_bag', 'postbox_japan', 'bicycle', 'plant_snake']), f = r.pick([0, 90, 84]); add(id, beside(id === 'bicycle' ? 0.95 : 0.6), s, 0.42, id === 'bicycle' && f ? f - 90 : f, {}); } } // a bicycle stands along the wall, there is no room for it across
  const poles: number[] = []; for (let x = -L / 2 + 6; x < L / 2; x += 23) { poles.push(x); const s = poles.length % 2 ? 1 : -1, m = tileOr(look, 'concrete_grey', { age: 0.7 }, '#8f8b82'); b.lathe(m, x, 0, s * (edge - 0.25), [[0.16, 0], [0.11, 9.5]], 10); solids.box('concrete', x - 0.15, 0, s * (edge - 0.25) - 0.15, x + 0.15, 9, s * (edge - 0.25) + 0.15); b.box(m, x - 0.9, 8.4, s * (edge - 0.25) - 0.05, x + 0.9, 8.5, s * (edge - 0.25) + 0.05); b.lathe(look.paint('#7f8486', { rough: 0.5, age: 0.6 }), x + 0.45, 6.6, s * (edge - 0.25), [[0.24, 0], [0.26, 0.05], [0.26, 0.75], [0, 0.85]], 12); const l = g.light.lamp({ kind: 'tube', lm: 2600, kelvin: 4600, size: 0.55 }); l.position.set(x, 4.9, s * (edge - 1.0)); atDusk(g, l, night, !r.chance(0.1)); if (r.chance(0.12)) l.flicker = 0.45; zone.add(l); b.bar(look.steel, [[x, 4.95, s * (edge - 0.25)], [x, 5.05, s * (edge - 1.1)]], 0.02, 6); b.box(look.steel, x - 0.3, 4.94, s * (edge - 1.0) - 0.07, x + 0.3, 5.0, s * (edge - 1.0) + 0.07); }
  const cable = look.paint('#101010', { rough: 0.8 }); for (let i = 1; i < poles.length; i++) for (let k = 0; k < 7; k++) { const s0 = i % 2 ? 1 : -1, s1 = -s0, h = 5.6 + k * 0.45; wire(b, cable, [poles[i - 1] + r.bell(0.3), h, s0 * (edge - 0.25)], [poles[i] + r.bell(0.3), h + r.bell(0.15), s1 * (edge - 0.25)], r.range(0.25, 0.7), k < 3 ? 0.017 : 0.008); } for (let i = 0; i < 16; i++) { const p = r.pick(poles), s = sign(r); wire(b, cable, [p, r.range(5.6, 8), s * 0.2], [p + r.range(-9, 9), r.range(3.2, 7), sign(r) * edge], 0.3, 0.007); }
  rubbish(c, r, 16, () => [r.range(-L / 2, L / 2), 0.012, sign(r) * (edge - r.range(0.05, 0.3))]);
}
const inB = (b: any, x: number, y: number, z: number): [number, number, number] => { const v = new Vector3(x, y, z).applyMatrix4(b.m); return [v.x, v.y, v.z]; }, faceB = (b: any) => 180 - (Math.atan2(b.m.elements[8], b.m.elements[10]) * 180) / Math.PI;
/** Drinks machine: a photographed front that lights the pavement. */
function vending(c: Open, x: number, s: number, edge: number, r: Random): void { const { b, look, solids, g, night } = c, w = 0.82, h = 1.83, d = 0.68; b.at(x, 0.05, s * (edge - d / 2 - 0.04), s < 0 ? 0 : 180, () => { b.box(look.paint(r.pick(['#c9cbc8', '#a81e22', '#d8d8d2']), { rough: 0.35, age: 0.4 }), -w / 2, 0, -d / 2, w / 2, h, d / 2 - 0.005, 'xXYz'); const k = r.int(0, 2); b.card(look.print('flat_vending', { rough: 0.25, glow: night ? 150 : 30 }), 0, 0, d / 2, w, h, [k / 3 + 0.004, 0.02, (k + 1) / 3 - 0.004, 0.985]); }); solids.box('metal', x - w / 2, 0, s * (edge - d / 2) - d / 2, x + w / 2, h, s * (edge - d / 2) + d / 2); if (night) { const l = g.light.lamp({ kind: 'panel', lm: 420, kelvin: 6200, size: [0.8, 0.9], bare: true } as any); l.position.set(x, 1.25, s * (edge - d - 0.06)); l.rotation.y = s < 0 ? Math.PI : 0; c.zone('outside').add(l); } }

/** A street with houses on both sides, one can walk along: American main street, row houses, suburb, Tokyo back street or desert town. */
export function street(g: Game, opts: StreetOptions = {}, /** Not in a town: that sees to the distance itself. */ far = true): Street {
  const v = options('place.street', opts, { ...RULES, kind: ['main|rowhouses|suburb|tokyo|desert', 'main'], seed: SEED } as any), kind = v.kind as StreetKind, L = v.length as number, rng = seeded(g, 'street', v.seed), at = g.world.point(v.at), along = g.world.heading(v.facing, at);
  if (L < 40 || L > 400) fail('place.street', `the street is ${L} m long`, 'use 40 to 400 metres.');
  const signs = new Signs(), houses: Record<string, BuiltHouse> = {}, lots: Lot[] = [], life = Math.max(0, Math.min(1, v.life ?? (kind === 'desert' ? 0 : 0.5))), cars = v.cars ?? Math.round((life * L) / 13), row = kind === 'rowhouses';
  if (v.open.length && kind !== 'main') fail('place.street', `a ${kind} street has no shops to open`, "leave out `open`, or use kind: 'main'. Houses to go into: enter: 2.");
  if (v.crossroads && kind !== 'desert') fail('place.street', `a ${kind} street has no crossroads`, "crossroads: true goes with kind: 'desert' (or g.place.desertTown).");
  const trees = new Trees('place.street', v.trees), none = trees.left === null ? undefined : false; if (trees.left && (kind === 'tokyo' || kind === 'desert')) fail('place.street', `nothing grows in a ${kind} street`, "leave `trees` out, or use kind: 'suburb', 'main' or 'rowhouses'. Single ones: g.place.trees({ at: [[12, -4]] }).");
  if (v.enter < 0 || v.enter > 6) fail('place.street', `${v.enter} houses to enter`, 'enter: 0 to 6. Every one costs about 0.4 s to build.');
  if (v.enter && kind === 'tokyo') fail('place.street', 'the houses of a Tokyo street are fronts only', "leave out `enter`; for rooms next to it use g.place.rooms({ outside: 'concrete' }).");
  if (v.enter > 3 && kind === 'main' && !v.open.length) g.log?.('place.street: a main street has three houses to enter, its shop, diner and office; more of them stand in a row or a suburb');
  const open = v.open.length || kind !== 'main' ? (v.open as string[]) : ['shop', 'diner', 'office'].slice(0, v.enter);
  open.forEach((n, i) => { if (n !== 'shop' && n !== 'diner' && n !== 'office') fail('place.street', `"${n}" cannot be opened`, "open: ['shop'], ['diner'], ['office'] or several."); lots.push({ name: n, side: i % 2 ? 1 : -1, x: -5 + i * 14 - 7, w: n === 'diner' ? 15 : n === 'office' ? 18.4 : 9.6 }); });
  // Which plots of the row or of the suburb get a real house; the rest are fronts.
  const real: { x: number; side: -1 | 1 }[] = [], dry: DesertLot[] = [];
  if (row) for (let k = 0; k < v.enter; k++) { const n = Math.floor(L / 4.4), i = Math.round(n / 2 + (k % 2 ? -1 : 1) * (2 + 2 * k)); if (i > 0 && i < n - 1) real.push({ x: -L / 2 + (i + 0.5) * 4.4, side: k % 2 ? 1 : -1 }); }
  if (kind === 'suburb') { const at0: number[] = []; for (let x = -L / 2 + 11; x < L / 2 - 6; x += 23) at0.push(x); at0.sort((p, q) => Math.abs(p) - Math.abs(q)); for (let k = 0; k < v.enter && k < at0.length * 2; k++) real.push({ x: at0[k >> 1], side: k % 2 ? 1 : -1 }); }
  if (kind === 'desert') { for (const [x, side, storeys] of [[8.4, -1, 2], [-16, 1, 1], [27, 1, 2], [-37, -1, 1], [47, -1, 1], [-54, 1, 2]] as const) if (dry.length < v.enter && Math.abs(x) + 8 < L / 2) dry.push({ x, side, storeys }); }
  if ((row || kind === 'suburb') && real.length < v.enter || (kind === 'desert' && dry.length < v.enter)) fail('place.street', `a street of ${L} m has no room for ${v.enter} houses to enter`, 'make it longer, about 25 metres for each, or ask for fewer.');
  let covers: ReturnType<typeof desert> = [];
  const s = openAir(g, 'place.street', at, along + 90, rng, 0.6, (c) => {
    const r = rng.fork('build'), { b, look, solids } = c;
    if (kind === 'main') mainStreet(c, r, L, lots, signs); else if (kind === 'tokyo') tokyo(c, r, L, signs); else if (kind === 'desert') covers = desert(c, r, L, { cross: v.crossroads, lots: dry }); else {
      const road = tileOr(look, 'asphalt_cracked', { age: 0.8 }, '#4a4a48'), slab = tileOr(look, row ? 'pavement_slabs' : 'concrete_grey', { age: 0.75, tint: '#e0dbd0' }, '#8f8b82'), grass = look.lawn(0.5), W = row ? 8.6 : 7.4, verge = row ? 0 : 1.4, walk = row ? 2.6 : 1.5, edge = W / 2 + 0.16 + verge + walk;
      roadway(b, solids, look, r, { x0: -L / 2 - 30, x1: L / 2 + 30, z0: -W / 2, width: W, y: 0, walk, verge, road, slab, grass });
      const G = new Garden(g, look, r.fork('plants'), undefined, trees); G.rank = 2;
      if (row) for (const side of [-1, 1]) { const n = Math.floor(L / 4.4); for (let i = 0; i < n; i++) if (!real.some((q) => q.side === side && Math.abs(q.x + L / 2 - (i + 0.5) * 4.4) < 1)) b.at(side < 0 ? -L / 2 + i * 4.4 : -L / 2 + (i + 1) * 4.4, 0, side * edge, side < 0 ? 0 : 180, () => rowShell(c, r.fork(`${side}${i}`), rowStyle(look, r.fork(`${side}s${i}`), 0.6))); const ends = [-L / 2, ...real.filter((q) => q.side === side).map((q) => q.x).sort((p, q) => p - q).flatMap((x) => [x - 2.2, x + 2.2]), L / 2]; for (let i = 0; i < ends.length; i += 2) solids.box('concrete', ends[i], 0, side < 0 ? -edge - 12 : edge, ends[i + 1], 7, side < 0 ? -edge : edge + 12); }
      else { for (const side of [-1, 1]) { b.zone = 'outside'; patch(b, grass, -L / 2 - 30, side < 0 ? -edge - 60 : edge, L / 2 + 30, side < 0 ? -edge : edge + 60, () => -0.03, (x, z) => 0.82 + 0.15 * Math.sin(x * 0.4) * Math.sin(z * 0.33), 3); solids.box('grass', -L / 2 - 30, -0.5, side < 0 ? -edge - 60 : edge, L / 2 + 30, -0.03, side < 0 ? -edge : edge + 60); for (let x = -L / 2 + 11; x < L / 2 - 6; x += 23) if (!real.some((q) => q.side === side && Math.abs(q.x - x) < 1)) shellHouse(c, x + r.bell(1.5), side * (edge + 12), side < 0 ? 180 : 0, r.fork(`${side}${x}`), G, side * edge, 0); G.rank = 1; for (let x = -L / 2 + 4; x < L / 2; x += 14) if (r.chance(0.7) || trees.left) G.tree(x + r.bell(1), 0, side * (W / 2 + 0.85), r.range(6.5, 10)); G.rank = 3; for (let i = 0; i < 16; i++) G.tree(r.range(-L / 2 - 25, L / 2 + 25), 0, side * r.range(edge + 24, edge + 55), r.range(8, 14)); } }
      furnishStreet(c, { x0: -L / 2, x1: L / 2, near: -W / 2 - (row ? 0.45 : 0.6), far: W / 2 + (row ? 0.45 : 0.6), y: 0, r, every: 30, wires: true, skip: [] });
      if (row) rubbish(c, r, 40, () => [r.range(-L / 2, L / 2), 0.012, sign(r) * r.range(edge - 2, edge - 0.1)]);
      if (row) alongPavement(c, G, L, W / 2 + 0.16); G.fill(c, row ? [] : [-1, 1].map((q) => ({ at: [-L / 2 - 26, q < 0 ? -edge - 56 : edge + 24, L / 2 + 26, q < 0 ? -edge - 24 : edge + 56] as [number, number, number, number], y: () => -0.03 }))); c.zone('outside').add(G.commit(solids));
    }
    if (kind === 'main' && trees.left) { const G = new Garden(g, look, r.fork('pavement trees'), undefined, trees), e = [-L / 2 - 28, L / 2 + 2]; alongPavement(c, G, L, 11.6 / 2 + 0.16); G.fill(c, e.flatMap((x) => [-1, 1].map((q) => ({ at: [x, q < 0 ? -22 : 11, x + 26, q < 0 ? -11 : 22] as [number, number, number, number], y: () => -0.012 })))); c.zone('outside').add(G.commit(solids)); }
    // Suburb and desert have ground everywhere. The others are paved as far as their houses: behind those and round the ends of the street lies the land, behind the shops of a main street an alley.
    const X = L / 2 + 30, D = { main: 23.5, suburb: 60, desert: 70 }[kind as 'main'] ?? 18, paved = { main: 9.06, rowhouses: 7.06, tokyo: 2.85 }[kind as 'main'], sides = (x0: number, x1: number, floor?: Mat) => (paved ? [-1, 1].map((s2) => ({ at: [x0, s2 < 0 ? -D : paved, x1, s2 < 0 ? -paved : D] as [number, number, number, number], floor })) : []);
    surround(c, kind === 'tokyo' ? 'tokyo' : kind === 'desert' ? 'desert' : kind === 'rowhouses' ? 'city' : 'country', kind === 'desert' ? [-X - 30, -D, X + 30, D] : [-X, -D, X, D], kind === 'desert' ? 0.12 : 0, r.fork('far'), true, kind === 'main' ? [...sides(-X, -L / 2), ...sides(-L / 2, L / 2, tileOr(look, 'asphalt_cracked', { age: 0.85, tint: '#c4c2ba' }, '#4a4a48')), ...sides(L / 2, X)] : sides(-X, X), trees, undefined, { road: 0, wide: kind === 'main' ? 9 : 7.4, plain: !far });
    const W = kind === 'main' ? 11.6 : 8, parked: [number, number, number][] = []; for (let i = 0; i < cars && kind !== 'tokyo' && kind !== 'desert'; i++) { const s2 = i % 2 ? 1 : -1; let x = r.range(-L / 2 + 6, L / 2 - 6); for (let k = L / 6.3; k > 0 && parked.some((p) => p[1] * s2 > 0 && Math.abs(p[0] - x) < 6); k--) x += x + 6.3 > L / 2 - 6 ? 18.3 - L : 6.3; /* not into one that stands there already: they would push each other into the lane and onto the pavement */ parked.push([x, s2 * (W / 2 - 1.15), s2 < 0 ? 90 : 270]); } park(c, ['sedan_us', 'hatch_eu', 'pickup_us', 'van_us', 'sedan_jp', 'taxi_us', 'wagon_us', 'compact_eu'], parked, -0.17, r);
    c.spots.start = [-L / 2 + 4, 0, 0]; c.spots.end = [L / 2 - 4, 0, 0]; c.spots.middle = [0, 0, 0]; c.spots.pavement = [0, 0, kind === 'tokyo' ? 1.6 : W / 2 + 1.2]; // there the houses begin at 2.85
  });
  // Houses with an inside stand in the gaps left for them.
  const place = (x: number, y: number, z: number) => s.root.localToWorld(new Vector3(x, y, z)), towards = (side: number) => along + 90 + (side < 0 ? 0 : 180), xyz = (p: Vector3) => [p.x, p.y, p.z] as [number, number, number];
  for (const q of lots) { let n = q.name!; for (let i = 2; n in houses; i++) n = q.name! + i; const o = { at: xyz(place(q.x + q.w / 2, 0, q.side * (11.6 / 2 + 0.16 + 3.1))), facing: towards(q.side), front: true, ...(typeof v.seed === 'string' || typeof v.seed === 'number' || n !== q.name ? { seed: within('street', v.seed, n) as string } : {}) }; /* the second shop is not the first one once more */ houses[n] = q.name === 'diner' ? diner(g, o) : q.name === 'office' ? office(g, o) : shop(g, o); }
  real.forEach((q, i) => { const seed = within('street', v.seed, `house${i + 1}`) as string; houses[`house${i + 1}`] = row ? rowhouse(g, { at: xyz(place(q.x, 0, q.side * (8.6 / 2 + 0.16 + 2.6 + 6))), facing: towards(q.side), street: false, cars: 0, locked: false, seed, trees: none }) : house(g, { at: xyz(place(q.x, 0, q.side * (7.4 / 2 + 0.16 + 1.4 + 1.5 + 12.72))), facing: towards(q.side), street: false, cars: 1, seed, trees: none }); });
  dry.forEach((q, i) => { houses[`house${i + 1}`] = mudHouse(g, `place.desertTown house${i + 1}`, { at: place(q.x, 0.16, q.side * (FRONT + 0.26)), facing: towards(q.side), storeys: q.storeys, flip: i % 2 === 1, rng: rng.fork('mud' + i), lights: 'some' }); });
  const line = (x0: number, z0: number, x1: number, z1: number) => Array.from({ length: 9 }, (_, i) => { const p = place(x0 + ((x1 - x0) * i) / 8, 0.5, z0 + ((z1 - z0) * i) / 8); return p.setY(g.world.ground(p.x, p.z, p.y).y); }), path = Array.from({ length: 9 }, (_, i) => place(-L / 2 + (L * i) / 8, 0, 0));
  const lanes = kind !== 'desert' ? [] : [...(v.crossroads ? [line(0, -58, 0, 58)] : []), line(-L / 2, -16.3, L / 2, -16.3), line(-L / 2, 16.3, L / 2, 16.3)];
  const cover = covers.flatMap(([x, z, dx, dz, behind, high]) => { const p = place(x, 0.5, z), to = place(x + dx * 5, 0.5, z + dz * 5), at = roomFor(g, p, to); return at ? [{ at, facing: g.world.heading(to, p), behind, high }] : []; });
  if (kind === 'desert') for (const x of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) { // its houses begin where they like, and stalls and wrecks stand before them
    const at = roomFor(g, place(x, 0.5, 4), place(x, 0.5, 9)); if (at && g.world.ground(at.x, at.z).y < at.y + 0.1 && g.world.sees(at.clone().setY(at.y + 1), place(x, 1, 0))) { s.spots.pavement = at; break; }
  }
  for (const [n, h] of Object.entries(houses)) { s.spots[n] = h.spots.door; (g.world as World).tied(s.object, () => g.world.remove(h.object)); }
  if (life > 0 && kind !== 'desert') people(g, s.object, kind, life, L, line, rng.fork('life'));
  const views: Record<string, number> = { start: along, middle: along, pavement: along, end: (along + 180) % 360 };
  for (const [n, h] of Object.entries(houses)) views[n] = h.views.door;
  return { object: s.object, spots: named('place.street', 'spot', s.spots), contains: (p) => { const l = s.root.worldToLocal(p.clone()); return Math.abs(l.x) < L / 2 && Math.abs(l.z) < 30; }, path, houses: named('place.street', 'house', houses), lanes, cover, views: named('place.street', 'spot', views) };
}
/** Where a body really has room behind a thing, as near to the wished place as can be: chairs, barrels and rubble lie about there. */
function roomFor(g: Game, p: Vector3, to: Vector3): Vector3 | null {
  const back = p.clone().sub(to).setY(0).normalize(), side = new Vector3(-back.z, 0, back.x), still = new Vector3();
  for (const k of [0, 0.15, 0.3, 0.45, 0.6, 0.8]) for (const e of [0, 0.25, -0.25, 0.5, -0.5]) {
    const q = p.clone().addScaledVector(back, k).addScaledVector(side, e); q.y = g.world.ground(q.x, q.z, p.y).y;
    const b = { position: q.clone(), velocity: still.set(0, 0, 0), radius: 0.28, height: 1.75 }; g.world.walk(b, 1 / 60);
    if (Math.hypot(b.position.x - q.x, b.position.z - q.z) < 0.04 && Math.abs(b.position.y - q.y) < 0.06) return q;
  }
  return null;
}
/** Who walks and drives there. */
const WALK: Partial<Record<StreetKind, readonly string[]>> = {
  main: ['man_denim_jacket', 'woman_cardigan', 'man_balding', 'woman_pink_blouse', 'man_checked_shirt', 'woman_long_hair'], suburb: ['woman_cardigan', 'man_beige_sweater', 'runner', 'woman_short_blond'],
  rowhouses: ['man_hoodie', 'man_dark_tshirt', 'woman_leather_jacket', 'man_afro', 'man_grey_jacket'], tokyo: ['man_black_suit', 'man_white_shirt', 'woman_navy_suit', 'man_dark_shirt', 'woman_long_hair'],
}, DRIVE: Partial<Record<StreetKind, readonly string[]>> = { main: ['sedan_us', 'pickup_us', 'wagon_us', 'sedan_jp'], suburb: ['wagon_us', 'sedan_us'], rowhouses: ['sedan_us_old', 'sedan_us', 'van_us'], tokyo: ['taxi_jp', 'sedan_jp'] };
/** People on both pavements and a car now and then. A crowd costs as much as two people, however many walk in it. */
function people(g: Game, street: Object3D, kind: StreetKind, life: number, L: number, line: (x0: number, z0: number, x1: number, z1: number) => Vector3[], r: Random): void {
  const have = (list: readonly string[] | undefined) => (list ?? []).filter((id) => (g as any).assets.has(id)), W = { main: 11.6, suburb: 7.4, rowhouses: 8.6, tokyo: 5 }[kind as 'main'] ?? 8, z = W / 2 + (kind === 'main' ? 1.7 : kind === 'tokyo' ? -0.9 : kind === 'suburb' ? 2.3 : 1.4), n = Math.round((life * L) / (kind === 'suburb' ? 26 : 9)), ids = have(WALK[kind]), rides = have(DRIVE[kind]);
  if (ids.length && n) maybe(() => { for (const s of [-1, 1]) { const all = g.people.crowd({ area: { along: [line(-L / 2 + 3, s * z, L / 2 - 3, s * z)[0], line(-L / 2 + 3, s * z, L / 2 - 3, s * z)[8]], width: kind === 'main' ? 2 : 1.2 }, count: Math.max(1, Math.round(n / 2)), ids, doing: 'walk' }); (g.world as World).tied(street, () => g.world.remove(all)); } });
  if (rides.length && life > 0.15) maybe(() => { const flow = g.vehicles.traffic(lane(line(-L / 2 - 26, 0, L / 2 + 26, 0), W), { perKm: kind === 'main' ? 5 + life * 27 : 2 + life * 11, ids: rides, kmh: kind === 'main' ? 38 : 26, ...(kind === 'main' ? { oncoming: 'left' as const } : {}) /* over a double line in the middle; the others are one way streets, with cars at both kerbs */ }); (g.world as World).tied(street, () => { if (!follows(g)) flow.stop(); }); }); // other copies are told which cars go: they do not know which are somebody's by now
  void r;
}
/** The straight middle of a road as something cars can follow. */
function lane(p: Vector3[], width: number): Route {
  const a = p[0], b = p[p.length - 1], length = a.distanceTo(b), d = b.clone().sub(a).divideScalar(length), heading = (Math.atan2(d.x, -d.z) * 180) / Math.PI;
  const at = (s: number, side = 0) => ({ point: a.clone().addScaledVector(d, Math.max(0, Math.min(length, s))).add(new Vector3(-d.z * side, 0, d.x * side)), heading, bank: 0, curve: 0 });
  return { length, closed: false, lanes: 2, laneWidth: Math.min(3.2, width / 2 - 0.6), at, nearest: (q: Vector3) => { const v = q.clone().sub(a), s = Math.max(0, Math.min(length, v.dot(d))); return { distance: s, side: v.x * -d.z + v.z * d.x }; } } as unknown as Route;
}

export interface TownOptions { at?: Place; facing?: Facing; /** Which special places it has. */ places?: readonly ('diner' | 'garden_centre' | 'church' | 'gas_station' | 'shop')[]; length?: number; cars?: number; /** 0 deserted .. 1 busy. */ life?: number; /** Trees round it and in the woods where the road ends: false none, a number so many. Left out: about 300. */ trees?: boolean | number; seed?: string | number }
/** Small American town: main street with shops, church, diner, garden centre, water tower, and the woods where the road ends. */
export function town(g: Game, opts: TownOptions = {}): Street {
  const v = options('place.town', opts, { at: ['point', [0, 0]], facing: ['number|point', 0], places: ['array', ['diner', 'garden_centre', 'church', 'gas_station']], length: ['positive', 120], cars: 'integer?', life: ['number', 0.5], trees: 'any?', seed: SEED }), trees = new Trees('place.town', v.trees), bare = trees.left === null ? undefined : Object.assign(new Trees('place.town', false), { reach: 165 }), all = ['diner', 'garden_centre', 'church', 'gas_station', 'shop'];
  for (const p of v.places) if (!all.includes(p)) fail('place.town', `"${p}" is not a place a town can have`, `places: ${all.join(', ')}.`);
  const at = g.world.point(v.at), along = g.world.heading(v.facing, at), L = v.length as number, s = street(g, { at: [at.x, at.y, at.z], facing: along, kind: 'main', length: L, cars: v.cars, life: v.life, seed: (v.seed ?? { follow: 'town' }) as string, open: v.places.filter((p: string) => p === 'diner' || p === 'shop'), trees: bare as never }, false), rng = seeded(g, 'town', v.seed, ' outskirts');
  const out = openAir(g, 'place.town', at, along + 90, rng, 0.5, (c) => {
    const { b, look, solids } = c, r = rng, E = L / 2, G = new Garden(g, look, r.fork('plants'), undefined, trees), grass = tileOr(look, 'lawn_mown', { age: 0.85, tint: '#dcc696' }, '#4a5a30'), put = (id: string, x: number, z: number, f: number, q: object = {}) => { if (look.has(id)) g.props.add(id, { on: c.zone('outside'), at: [x, 0, z], facing: f, ...q }); };
    for (const [x0, z0, x1, z1] of [[-E - 180, -190, E + 180, -23], [-E - 180, 23, E + 180, 190], [E + 30, -23, E + 180, -9.1], [E + 30, 9.1, E + 180, 23], [-E - 180, -23, -E - 30, -9.1], [-E - 180, 9.1, -E - 30, 23]] as const) { patch(b, grass, x0, z0, x1, z1, (x, z) => -0.05 + 0.05 * Math.sin(x * 0.11) * Math.sin(z * 0.13), (x, z) => 0.82 + 0.14 * Math.sin(x * 0.17 + 2) * Math.sin(z * 0.13), 5); solids.box('grass', x0, -0.6, z0, x1, -0.05, z1); }
    // The road runs on between trees and goes into the woods.
    const road = tileOr(look, 'asphalt_cracked', { age: 0.8, tint: '#d9d9d6' }, '#4a4a48'); for (const k of [-1, 1]) { patch(b, road, k < 0 ? -E - 180 : E + 45, -3.6, k < 0 ? -E - 45 : E + 180, 3.6, () => -0.11, (x, z) => 0.9 + 0.08 * Math.sin(x * 0.4 + z), 3); solids.box('asphalt', k < 0 ? -E - 180 : E + 45, -0.6, -3.6, k < 0 ? -E - 45 : E + 180, -0.11, 3.6); patch(b, grass, k < 0 ? -E - 180 : E + 45, -9.1, k < 0 ? -E - 45 : E + 180, -3.6, () => -0.09, () => 0.85, 3); patch(b, grass, k < 0 ? -E - 180 : E + 45, 3.6, k < 0 ? -E - 45 : E + 180, 9.1, () => -0.09, () => 0.85, 3); }
    for (let i = 0; i < 230; i++) { const x = E + r.range(62, 178), z = sign(r) * r.range(6.5, 90); if (r.chance(0.6)) G.fir(x, -0.05, z, r.range(8, 17)); else G.tree(x, -0.05, z, r.range(9, 16)); } for (let i = 0; i < 60; i++) G.tree(r.range(-E - 100, E + 60), -0.05, sign(r) * r.range(60, 150), r.range(8, 15)); for (let i = 0; i < 90; i++) { const x = E + r.range(58, 120), z = sign(r) * r.range(5, 40); G.shrub(x, -0.05, z, r.range(0.8, 1.8)); }
    for (const x of [-E + 14, 4, E - 18]) for (const s2 of [-1, 1]) if (r.chance(0.8)) shellHouse(c, x + r.bell(3), s2 * 42, s2 < 0 ? 0 : 180, r.fork('b' + x + s2), G, s2 * 60, 0);
    if (v.places.includes('church')) church(c, -E - 16, -19, r); if (v.places.includes('gas_station')) put('gas_station_old', E + 16, 20, 0); put('water_tower', 10, -66, 0); put('power_pole', E + 4, -9.6, 90);
    c.zone('outside').add(G.commit(solids)); c.spots.woods = [E + 70, 0, 0]; c.spots.edge = [E + 50, 0, 0]; if (v.places.includes('church')) c.spots.church = [-E - 16, 0, -9]; if (v.places.includes('gas_station')) c.spots.gas_station = [E + 16, 0, 11];
  });
  s.object.attach(out.object); // one thing, also for whoever takes the town away again
  if (v.places.includes('garden_centre')) { const p = out.root.localToWorld(new Vector3(-L / 2 - 30, 0, 31)); s.houses.garden_centre = gardenCentre(g, { at: [p.x, p.y, p.z], facing: along - 90, front: true, trees: trees.left === null ? undefined : false, ...(typeof v.seed === 'string' || typeof v.seed === 'number' ? { seed: within('town', v.seed, 'garden_centre') } : {}) } as any) as any; (g.world as World).tied(s.object, () => g.world.remove(s.houses.garden_centre!.object)); s.spots.garden_centre = s.houses.garden_centre.spots.yard; s.views.garden_centre = s.houses.garden_centre.views.yard; }
  return { ...s, spots: named('place.town', 'spot', { ...s.spots, ...out.spots }), views: named('place.town', 'spot', { ...s.views, woods: along, edge: along, ...('church' in out.spots ? { church: along } : {}), ...('gas_station' in out.spots ? { gas_station: along + 90 } : {}) }), contains: s.contains };
}
/** White wooden church with a steeple, front towards +z. */
function church(c: Open, x: number, z: number, r: Random): void {
  const { b, look, solids } = c, wall = tileOr(look, 'siding_cream', { tint: '#fbfaf4', age: 0.35 }, '#dedacd'), trim = look.paint('#e4e0d4', { rough: 0.5, age: 0.4 }), W = 9, D = 17, H = 5.4, night = c.night, glass = look.print('sheet_windows', { rough: 0.05 }); void glass; void r;
  b.at(x, 0, z, 0, () => { const side = Array.from({ length: 4 }, (_, i) => ({ a: 2 + i * 3.9, b: 3.1 + i * 3.9, y0: 1.5, y1: 4.2, kind: 'window' as const, lit: night })); b.at(-W / 2, 0, 0, 0, () => front(b, look, r, { w: W, h: H, wall, trim, holes: [{ a: 1.1, b: 2.0, y0: 1.5, y1: 4, kind: 'window', lit: night }, { a: W - 2, b: W - 1.1, y0: 1.5, y1: 4, kind: 'window', lit: night }], age: 0.3 })); b.at(W / 2, 0, 0, -90, () => front(b, look, r, { w: D, h: H, wall, trim, holes: side, age: 0.3 })); b.at(-W / 2, 0, -D, 90, () => front(b, look, r, { w: D, h: H, wall, trim, holes: side, age: 0.3 })); gableAt(c, -W / 2, -D, W / 2, 0, H, wall, trim); b.at(-1.7, 0, 2.6, 0, () => front(b, look, r, { w: 3.4, h: 9.2, wall, trim, holes: [{ a: 0.8, b: 2.6, y0: 0.4, y1: 3.2, kind: 'door', color: '#7a2a22' }, { a: 1.2, b: 2.2, y0: 5.4, y1: 7.2, kind: 'window' }], age: 0.3 })); b.at(1.7, 0, 2.6, -90, () => front(b, look, r, { w: 3.4, h: 9.2, wall, trim, holes: [], age: 0.3 })); b.at(-1.7, 0, -0.8, 90, () => front(b, look, r, { w: 3.4, h: 9.2, wall, trim, holes: [], age: 0.3 })); b.box(trim, -1.9, 9.2, -1, 1.9, 9.45, 2.8); const m = tileOr(look, 'roof_slate_dark', { age: 0.6 }, '#3a3a3c'); for (let k = 0; k < 4; k++) b.at(0, 9.45, 0.9, k * 90, () => b.quad(m, [[-1.5, 0, 1.5], [1.5, 0, 1.5], [0.03, 6.8, 0.03], [-0.03, 6.8, 0.03]], [[0, 0], [1.4, 0], [0.7, -3], [0.7, -3]])); const w = look.paint('#e8e4d8', { rough: 0.4 }); b.block(w, 0, 16.2, 0.9, 0.09, 1.5, 0.09); b.block(w, 0, 17.0, 0.9, 0.8, 0.09, 0.09); steps(b, solids, tileOr(look, 'concrete_grey', { age: 0.6 }, '#8f8b82'), 0, 0.4, 2.6, 2.6, 2, 0.13, 0.32, 1.0); });
  solids.box('wood', x - W / 2, 0, z - D, x + W / 2, 9, z); solids.box('wood', x - 1.7, 0, z, x + 1.7, 9, z + 2.6); for (const [gx, gz] of [[7, -3], [8.3, -5.5], [6.6, -8], [9, -10], [7.4, -12.5], [10, -2.5]]) if (look.has('gravestone')) c.g.props.add('gravestone', { on: c.zone('outside'), at: [x + gx, -0.03, z + gz], facing: 90 + r.bell(6), tilt: r.bell(4) });
}
import { gable } from './outside.ts';
function gableAt(c: Open, x0: number, z0: number, x1: number, z1: number, y: number, wall: any, trim: any): void { gable(c.b, c.look, null, x0, z0, x1, z1, y, { pitch: 42, ridge: 'z', wall, trim, tiles: tileOr(c.look, 'roof_slate_dark', { age: 0.6 }, '#3a3a3c'), over: 0.3 }); }
export interface DesertTownOptions { at?: Place; facing?: Facing; length?: number; /** A street across, lanes behind the houses. */ crossroads?: boolean; /** Houses that can be entered: houses.house1 ... */ houses?: number; seed?: string | number }
/** Dusty town in a desert war: flat roofs, shutters, wrecks, sandbags. */
export function desertTown(g: Game, opts: DesertTownOptions = {}): Street {
  const v = options('place.desertTown', opts, { at: ['point', [0, 0]], facing: ['number|point', 0], length: ['positive', 120], crossroads: ['boolean', true], houses: ['integer', 3], seed: SEED });
  return street(g, { at: v.at, facing: v.facing, length: v.length, seed: (v.seed ?? { follow: 'desert town' }) as string, kind: 'desert', crossroads: v.crossroads, enter: v.houses });
}
export type { Rect };
