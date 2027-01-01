import { Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import { type BuiltHouse, construct } from './assemble.ts';
import type { Room } from './furnish.ts';
import { cutDoor, cutWindow, lampPost, type R4, room } from './house.ts';
import { cellOf, Look } from './look.ts';
import type { Rect, V3 } from './mesh.ts';
import { awning, front, type FrontHole, patch, tileOr, wire } from './outside.ts';
import { Plan } from './plan.ts';
import { nameRooms } from './rooms.ts';
import { type Open, rubbish } from './stage.ts';

/** A place behind something: stand or kneel at `at`, looking over it towards `facing`. */
export interface Cover { at: Vector3; facing: number; behind: string; /** Hides somebody who stands. */ high: boolean }
/** Where a house one can enter stands in the row: its middle, and on which side of the street. */
export interface DesertLot { x: number; side: -1 | 1; storeys: 1 | 2 }
/** Half width of the main street, from its middle to the house fronts; and of a street that crosses it. */
export const FRONT = 4.6, CROSS = 3.7;
const sign = (r: Random): 1 | -1 => (r.next() < 0.5 ? -1 : 1);

/** Filled sack: 60 x 34 x 15 cm. */
function bag(b: any, m: any, r: Random): void { const s = r.range(0, 9); b.sheet(m, 9, 7, (u: number, v: number) => { const p = (u - 0.5) * 2, q = (v - 0.5) * 2; return [p * 0.3, 0.15 * Math.pow(Math.max(0, (1 - p ** 6) * (1 - q ** 4)), 0.45) + 0.006 * Math.sin(p * 7 + s), -q * 0.175]; }, (u: number, v: number) => [u * 1.2, v * 0.8], () => r.range(0.86, 1)); }

/** Desert street along x. Returns what one can hide behind: x, z on the plan, the way one looks from there, and what it is. */
export function desert(c: Open, r: Random, L: number, o: { cross: boolean; lots: readonly DesertLot[] } = { cross: false, lots: [] }): [number, number, number, number, string, boolean][] {
  const { b, look, solids, g, night } = c, zone = c.zone('outside'), W = 7.4, covers: [number, number, number, number, string, boolean][] = [], sand = tileOr(look, 'sand_packed', { age: 0.7, tint: '#f0e2cc' }, '#a08a66'), rubble = tileOr(look, 'rubble_ground', { age: 0.8, tint: '#e6d3b4' }, '#8a7a60');
  const y = (x: number, z: number) => 0.05 * Math.sin(x * 0.31) * Math.sin(z * 0.6) + 0.1 * Math.max(0, Math.abs(z) - W / 2 + 0.6) * 0.4 - 0.03 * Math.exp(-((Math.abs(z) - 0.85) ** 2) / 0.05);
  patch(b, sand, -L / 2 - 60, -W / 2 - 3, L / 2 + 60, W / 2 + 3, y, (x, z) => 0.92 + 0.1 * Math.sin(x * 0.5) * Math.sin(z * 0.9) - 0.1 * Math.exp(-((Math.abs(z) - 0.85) ** 2) / 0.1), 1); solids.box('sand', -L / 2 - 60, -0.6, -70, L / 2 + 60, 0, 70); for (const s of [-1, 1]) patch(b, sand, -L / 2 - 60, s < 0 ? -70 : W / 2 + 3, L / 2 + 60, s < 0 ? -W / 2 - 3 : 70, () => 0.09, (x, z) => 0.9 + 0.08 * Math.sin(x * 0.2 + s * z * 0.3) + 0.05 * Math.sin(x * 0.9) * Math.sin(z * 0.7), 2.5);
  const roofs: [number, number, number][] = [];
  /** One closed house, front at z = 0, from x = 0 to w, 9 m deep. Returns its height. */
  const block = (w: number, near: boolean, lane: boolean): { h: number; ruined: boolean } => {
    const n = r.pick([1, 1, 2, 2, 3]), h = n * 3.05 + r.range(0.5, 1), ruined = r.chance(0.16), skin = r.chance(0.07) ? 'wall_blue' : r.pick(['stucco_white', 'stucco_white', 'stucco_white', 'wall_plaster_dirty', 'wall_plaster_broken', 'concrete_wall', 'wall_offwhite']), wall = tileOr(look, skin, { tint: r.pick(['#ecdcbc', '#e0cca6', '#eadfc8', '#d4c09c', '#f2eadb', '#d9cbb4']), age: 0.9, ...(skin === 'wall_plaster_broken' ? { metres: 3.7 } : {}) }, '#b89c70'), trim = look.paint(r.pick(['#6a7a70', '#7a5a40', '#5a6a78', '#8a7a5a', '#8a7a5a']), { rough: 0.6, age: 0.85 }), holes: FrontHole[] = [];
    const dx = r.range(0.5, w - 1.9), gate = look.has('facade_desert_house') && r.chance(0.6), shutter = (k: number) => ({ id: 'facade_desert_shops', part: ([[0.165, 0.4, 0.375, 0.985], [0.41, 0.3, 0.655, 0.985], [0.69, 0.4, 0.91, 0.985]] as Rect[])[k] }), bars = () => (look.has('facade_desert_house') ? { id: 'facade_desert_house', part: (r.chance(0.5) ? [0.058, 0.235, 0.178, 0.575] : [0.812, 0.235, 0.93, 0.575]) as Rect } : undefined);
    holes.push(gate ? { a: dx, b: dx + 1.35, y0: 0.06, y1: 2.5, kind: 'door', photo: { id: 'facade_desert_house', part: [0.372, 0.15, 0.634, 0.985] } } : { a: dx, b: dx + 1.05, y0: 0.1, y1: 2.3, kind: 'door', color: r.pick(['#4a6a62', '#6a4a30', '#44586a']) });
    for (let q = 0.4; q < w - 1; q += r.range(1.7, 2.9)) if (q + 1 < dx - 0.2 || q > dx + 1.3) holes.push(near && r.chance(0.4) && q + 2.2 < w - 0.2 && (q + 2.2 < dx - 0.2 || q > dx + 1.55) ? { a: q, b: (q += 1.3) + 0.9, y0: 0.1, y1: 2.6, kind: 'boarded', photo: look.has('facade_desert_shops') ? shutter(r.int(0, 2)) : undefined } : { a: q, b: q + 0.85, y0: 1.2, y1: 2.35, kind: 'window', lit: r.chance(0.2) && night, photo: r.chance(0.65) ? bars() : undefined });
    for (let f = 1; f < n; f++) for (let q = 0.6; q < w - 1.2; q += r.range(1.8, 2.8)) holes.push({ a: q, b: q + 0.95, y0: f * 3.05 + 1, y1: f * 3.05 + 2.3, kind: r.chance(0.2) ? 'boarded' : 'window', lit: r.chance(0.25) && night });
    front(b, look, r, { w, h: ruined ? h * 0.6 : h, wall, trim, holes: holes.filter((q) => !ruined || q.y1 < h * 0.6 - 0.2), age: 0.85, deep: 0.24 });
    for (const q of holes) if (q.kind === 'boarded' && !q.photo) b.box(tileOr(look, r.chance(0.6) ? 'shutter_rusty' : 'shutter_grey', { age: 0.7, tint: r.pick(['#ffffff', '#a9c2b4', '#9ab0c4']) }, '#7c7468'), q.a, q.y0, -0.1, q.b, q.y1, -0.06, 'Z'); if (near && r.chance(0.35)) { const drawn = b.noted(() => b.at(dx - 1.2, 2.75, 0, 0, () => awning(b, look, 3.2, 0, 1.6, r.pick(['#a8885a', '#7a8a8c', '#9a4a34']), r.chance(0.4)))); if (ruined && h * 0.6 < 3.1) b.erase(drawn); } // no wall left to hang it on
    for (const s of [0, 1]) b.at(s ? w : 0, 0, s ? 0 : -9, s ? -90 : 90, () => front(b, look, r, { w: 9, h, wall, trim, holes: s ? [{ a: 3, b: 3.9, y0: 1.2, y1: 2.3, kind: 'window' }] : [{ a: 5, b: 5.9, y0: 1.2, y1: 2.3, kind: 'window' }], age: 0.85 })); if (!ruined) { b.box(wall, 0, h - 0.75, -9, w, h - 0.6, 0, 'Y'); b.box(wall, 0, h - 0.75, -0.25, w, h, -0.01, 'Yz'); }
    else { // the front has come down: a ragged edge, above it the walls from inside and what is left of the roof
      const top = h * 0.6, n = Math.round(w / 0.4); b.box(wall, 0, top - 0.2, -0.24, w, top, 0, 'Y'); for (let k = 0; k < n; k++) { const up = 0.45 * Math.sin(k * 12.9 + w * 7) + 0.4 * Math.sin(k * 0.8 + w) + 0.15; if (up > 0.05) b.box(wall, (k * w) / n, top, -0.24, ((k + 1) * w) / n, top + up, -0.004, 'xXYzZ'); }
      b.box(wall, 0, 0, -9, 0.2, h, 0, 'XY'); b.box(wall, w - 0.2, 0, -9, w, h, 0, 'xY'); b.box(wall, 0, 0, -9, w, h, -8.85, 'YZ'); b.box(wall, 0.2, h - 0.75, -8.85, w - 0.2, h - 0.6, -5.4, 'YyZ');
    }
    if (lane) { const q = r.range(0.8, w - 2.4); b.at(w, 0, -9, 180, () => front(b, look, r, { w, h, wall, trim, holes: [{ a: q, b: q + 0.95, y0: 0.1, y1: 2.15, kind: 'door', color: r.pick(['#4a6a62', '#6a4a30', '#44586a', '#5a5a52']) }, ...(w > 6 ? [{ a: q > w / 2 ? 0.9 : w - 1.8, b: q > w / 2 ? 1.6 : w - 1.1, y0: 1.6, y1: 2.3, kind: 'window' as const }] : [])], age: 0.95 })); } // back to the lane: a small door, hardly a window
    else b.box(wall, 0, 0, -9, w, h, -8.85, ruined ? 'z' : 'YzZ'); // from behind, too, it is a house
    if (r.chance(0.3)) b.at(r.range(1, w - 1), r.range(1.5, h - 1), 0.012, 0, () => { if (look.has('sheet_stains')) b.card(look.marks('sheet_stains'), 0, -1, 0, 2.2, 2.2, cellOf(4, 3, 3, 0.01)); });
    if (near) for (let q = 0; q < 14; q++) if (r.chance(0.4)) { const px = r.range(0.2, w - 0.2), py = r.range(0.6, Math.min(3, h)); b.tinted([0.25, 0.2, 0.16], () => b.lathe(look.matt, px, py, 0.004, [[0, 0], [0.035, 0.004]], 6)); }
    return { h, ruined };
  };
  for (let row = 0; row < 2; row++) for (const side of [-1, 1] as const) {
    const gaps = [...(o.cross ? [[-CROSS, CROSS]] : []), ...(row ? [] : o.lots.filter((q) => q.side === side).map((q) => [q.x - 4.5, q.x + 6]))];
    for (let x = -L / 2; x < L / 2 - 3; ) {
      const hit = gaps.find(([p, q]) => x >= p - 0.02 && x < q);
      if (hit) { x = hit[1]; continue; }
      const space = Math.min(L / 2 + 6, ...gaps.filter(([p]) => p > x).map(([p]) => p)) - x;
      if (space < 4.2) { x += space; continue; }
      let w = r.range(5, 10.5);
      if (space - w < 4.4) w = space < 11.6 ? space : space / 2;
      const z = side * (FRONT + r.range(0, 0.7) + row * 13); let q = { h: 3, ruined: false };
      b.at(side < 0 ? x : x + w, 0, z, side < 0 ? 0 : 180, () => { q = block(w, row === 0, row === 0 && o.lots.length > 0); });
      solids.box('concrete', x, 0, side < 0 ? z - 9 : z, x + w, q.h, side < 0 ? z : z + 9); if (!q.ruined) roofs.push([x + w / 2, q.h - 0.6, z + side * 4]);
      if (row === 0 && q.ruined && look.has('rubble_concrete')) { g.props.add('rubble_concrete', { on: zone, at: [x + w / 2, 0, z - side * 1.1], facing: r.range(0, 360) }); for (const e of [-1, 1]) covers.push([x + w / 2 + e * 1.5, z - side * 1.1, -e, 0, 'rubble', false]); patch(b, rubble, x + 0.3, side < 0 ? z : z - 2.2, x + w - 0.3, side < 0 ? z + 2.2 : z, (px, pz) => { const rim = Math.min(px - x - 0.3, x + w - 0.3 - px, 2.2 - Math.abs(pz - z)) - 0.2 - 0.17 * Math.sin(px * 2.3 + pz * 1.7); return y(px, pz) - 0.07 + Math.min(1, Math.max(0, rim / 0.6)) * (0.17 + 0.16 * Math.exp(-((Math.abs(pz - z) / 1.2) ** 2)) * (1 + 0.5 * Math.sin(px * 3))); }, () => 0.95, 0.3); } // it runs out under the sand
      x += w + (r.chance(o.lots.length ? 0.55 : 0.35) ? r.range(1.3, 3.2) : 0.03);
    }
  }
  if (o.cross) { // houses along the street that crosses, and corners to look round
    for (const sx of [-1, 1] as const) for (const sz of [-1, 1] as const) for (let z = 28.4; z < 58; ) { const w = r.range(5.5, 9.5), z0 = sz > 0 ? z : -z - w; let q = { h: 3, ruined: false }; b.at(sx * CROSS, 0, sx < 0 ? z0 + w : z0, sx < 0 ? -90 : 90, () => { q = block(w, false, false); }); solids.box('concrete', sx < 0 ? -CROSS - 9 : CROSS, 0, z0, sx < 0 ? -CROSS : CROSS + 9, q.h, z0 + w); roofs.push([sx * (CROSS + 4), q.ruined ? NaN : q.h - 0.6, z0 + w / 2]); z += w + (r.chance(0.5) ? r.range(1.3, 2.6) : 0.05); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { covers.push([sx * (CROSS - 0.45), sz * (FRONT + 0.75), 0, -sz, 'corner', true]); }
  }
  const lotAt = (x: number, z: number) => o.lots.some((q) => q.side === Math.sign(z) && Math.abs(x - q.x) < 4.8), put = (id: string, x: number, z: number, f: number, q: object = {}) => { if (look.has(id)) g.props.add(id, { on: zone, at: [x, (q as any).y ?? 0.02, z], facing: f, ...Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'y')) }); };
  for (const [x, h, z] of roofs) { const add = Number.isNaN(h) ? (..._: unknown[]) => {} : put; if (r.chance(0.4)) add('water_tank_black', x + r.bell(1), z + r.bell(1), r.range(0, 360), { y: h }); if (r.chance(0.3)) add('aerial_roof', x + 1.2, z, r.range(0, 360), { y: h, solid: false }); }
  // Things in the street; whatever is big enough is worth hiding behind.
  const HIDE: Record<string, [number, string, boolean]> = { market_stall: [1.35, 'stall', false], car_burnt_shell: [2.5, 'wreck', false], car_destroyed: [2.5, 'wreck', true], jersey_barrier: [1.0, 'barrier', false], ibc_tank: [0.95, 'tank', false] }, busy: number[] = [], stood: [number, number, number, number][] = [];
  for (const [id, n] of [['market_stall', 3], ['car_burnt_shell', 1], ['car_destroyed', 1], ['oil_drum_blue', 5], ['tyre_old', 4], ['jersey_barrier', 3], ['litter_spread', 4], ['jerrycan', 2], ['crates_dirty', 3], ['ibc_tank', 1], ['chair_plastic', 4], ['trash_bags_pile', 2]] as const) for (let i = 0; i < n; i++) {
    const hide = HIDE[id]; let x = 0, z = 0;
    for (let k = 0; k < 30; k++) { x = r.range(-L / 2, L / 2); z = sign(r) * (W / 2 - r.range(-0.2, 0.9)); if (!(o.cross && Math.abs(x) < 5.5) && !lotAt(x, z) && !(hide && busy.some((q) => Math.abs(q - x) < 5))) break; }
    if (hide) busy.push(x);
    const turn = hide && o.lots.length ? r.pick([0, 180]) + r.bell(14) : r.range(0, 360);
    if (look.has(id) && id !== 'litter_spread') { const [w, , d] = look.prefab(id).size as number[], a = (turn * Math.PI) / 180, long = (Math.abs(w! * Math.cos(a)) + Math.abs(d! * Math.sin(a))) / 2, deep = (Math.abs(w! * Math.sin(a)) + Math.abs(d! * Math.cos(a))) / 2, most = FRONT - 0.04 - deep; if (Math.abs(z) > most && most > 1) z = Math.sign(z) * most; const post = (q: number): boolean => { const p = -L / 2 + 5 + 24 * Math.round((q + L / 2 - 5) / 24); return Math.abs(p - q) < long + 0.12 || Math.abs(p + 1.2 - q) < long + 0.12; }; /* and the lamp beside it */ while (Math.abs(W / 2 + 0.47 - z) < deep + 0.14 && post(x)) x += 0.3; stood.push([x, z, long, deep]); } /* before the houses and beside the poles, not in them */ if (id === 'trash_bags_pile') for (const [a, e, q] of [[0, 0, 0], [0.55, 0.1, 110], [0.2, 0.5, 230], [-0.45, 0.3, 300]] as const) put('trash_bag', x + a, z + e, turn + q); /* the pile of the library lies on the floor of a wood */ else put(id, x, z, turn);
    if (hide) for (const e of [-1, 1]) covers.push([x + e * hide[0], z, -e, 0, hide[1], hide[2]]);
  }
  const bags = (x: number, z0: number, n: number) => { const jute = look.paint('#a5946c', { rough: 0.95, age: 0.9 }); for (let j = 0; j < 5; j++) for (let i = 0; i < n - (j >> 1); i++) b.at(x + r.bell(0.03), 0.02 + j * 0.135, z0 + (i + (j % 2) * 0.5) * 0.56, 90 + r.bell(5), () => bag(b, jute, r)); solids.box('sand', x - 0.2, 0, z0 - 0.3, x + 0.2, 0.7, z0 + (n - 1) * 0.56 + 0.3); for (const e of [-1, 1]) covers.push([x + e * 0.75, z0 + ((n - 1) * 0.56) / 2, -e, 0, 'sandbags', false]); };
  bags(L * 0.3, -2.6, 9); put('barrier_striped', L * 0.3 + 1.5, 1.6, 90);
  if (o.lots.length) { // a fight has gone through here: another breastwork, and stumps of garden walls
    bags(-L * 0.22, 0.4, 6);
    const mud = tileOr(look, 'wall_plaster_broken', { tint: '#dcc8a0', age: 0.95 }, '#b89c70');
    for (let i = 0; i < 6; i++) { let x = -L / 2 + (L * (i + 0.5)) / 6 + r.bell(2); const s = i % 2 ? 1 : -1, z = s * r.range(1.7, 2.7), l = r.range(1.7, 2.6), n = 7; if (o.cross && Math.abs(x) < 6) continue; while (stood.some(([a, e, p, q]) => Math.abs(a - x) < p + 0.2 && Math.abs(e - z) < q + l / 2)) x += 0.3; /* beside what stands there already */ let top = 0; for (let k = 0; k < n; k++) { const h = r.range(0.72, 1.12); top = Math.max(top, h); b.box(mud, x - 0.16, -0.1, z - l / 2 + (l * k) / n, x + 0.16, h, z - l / 2 + (l * (k + 1)) / n, 'xXYzZ', 'y'); } solids.box('concrete', x - 0.16, -0.1, z - l / 2, x + 0.16, 0.86, z + l / 2); for (const e of [-1, 1]) covers.push([x + e * 0.7, z, -e, 0, 'wall', false]); }
  }
  const m = look.paint('#141414', { rough: 0.8 }), post = tileOr(look, 'siding_bare', { age: 0.7 }, '#5a4c3e'), px: number[] = []; for (let x = -L / 2 + 5; x < L / 2; x += 24) { if (o.cross && Math.abs(x) < 5) continue; px.push(x); b.lathe(post, x, 0, W / 2 + 0.45, [[0.11, 0], [0.08, 6.8]], 8); solids.box('wood', x - 0.1, 0, W / 2 + 0.35, x + 0.1, 6, W / 2 + 0.55); if (px.length % 2) lampPost(c, x + 1.2, W / 2 + 0.5, 0, -1, { r, kelvin: 4200, lm: 2600 }, 5.6); } for (let i = 1; i < px.length; i++) for (let k = 0; k < 4; k++) wire(b, m, [px[i - 1], 6.6 - k * 0.22, W / 2 + 0.45], [px[i], 6.6 - k * 0.22, W / 2 + 0.45], r.range(0.4, 1), 0.01);
  rubbish(c, r, 50, () => { const x = r.range(-L / 2, L / 2), z = sign(r) * r.range(W / 2 - 1.2, W / 2 + 0.7); return [x, y(x, z) + 0.01, z]; });
  return covers;
}

/** Sparse living rooms of a village: mattresses along the walls, a carpet, a low table with tea, a stove, a radio. */
function living(m: Room): void {
  const { r, t, space } = m;
  for (let i = 0; i < (space.area > 14 ? 3 : 2); i++) { const id = 'mattress_single'; if (!m.has(id)) break; const [w, h, d] = m.size(id), s = space.wall(Math.max(w, d), Math.min(w, d), h, { want: 'corner', gap: 0.03 }); if (!s) break; m.add(id, s.x, s.z, s.facing + (d > w ? 90 : 0), { solid: false }); if (m.has('pillows') && r.chance(0.7)) m.add('pillows', s.x, s.z, s.facing, { y: h, solid: false }); }
  { const s = space.floor(2, 1.4, 0.02, { loose: true, facing: r.pick([90, 180]) }); if (s) m.rug(s.x, s.z, s.facing + r.bell(4), 0.85); }
  const low = space.floor(0.85, 0.55, 0.32, { near: { x: (space.x0 + space.x1) / 2, z: (space.z0 + space.z1) / 2 }, within: 1 });
  if (low) { m.at(low, () => t.table(0.8, 0.5, 0.3, t.wood('walnut'), 0.04)); m.put(m.pick(['kettle_old', 'pot_enamel']), low, 0.3, -0.22, 0.02, 20); for (let i = 0; i < 4; i++) m.on(low, 0.3, r.range(0, 0.33), r.range(-0.18, 0.18), 0, () => t.glass()); m.on(low, 0.3, 0.05, 0.17, 0, () => t.ashtray()); }
  const heat = m.pick(['heater_oil', 'stove_iron']); if (heat) m.wall(heat, { want: 'corner', gap: 0.12 });
  const chest = m.pick(['crate_wood', 'trunk_old']); if (chest) { const s = m.wall(chest, { gap: 0.05 }); if (s && m.has('radio')) m.put('radio', s, m.top(chest), 0, 0, r.bell(12)); }
  if (m.has('flat_rug_red') && r.chance(0.7)) { const q = space.bare(1.5, 0.9, 2.2, m.tall); if (q) m.hang(q.edge, q.s, () => t.b.card(m.look.print('flat_rug_red', { rough: 0.95 }), 0, 0.95, 0.012, 1.4, 1.0)); }
  m.ceilingLamp('bulb'); m.dirt(); m.litter([() => t.can(r.int(0, 15)), () => t.glass()]);
}
function kitchen(m: Room): void {
  const { r, t } = m;
  m.made(1.3, 0.5, 0.8, { want: 'corner', front: 0.4 }, () => t.table(1.3, 0.5, 0.78, t.wood('grey'), 0.05));
  const s = m.made(0.9, 0.32, 1.5, { want: 'corner', front: 0.4 }, () => { const ys = t.shelf(0.9, 1.5, 0.3, 4, t.wood('oak')); for (const y of ys) for (let i = 0; i < 4; i++) if (r.chance(0.75)) t.b.at(-0.33 + i * 0.22, y, r.bell(0.03), 0, () => (r.chance(0.5) ? t.bowl() : r.chance(0.5) ? t.can(r.int(0, 15)) : t.bottle('soap'))); });
  void s; for (const id of ['jerrycan', 'pot_steel', 'bucket_metal', 'crates_dirty', 'oil_drum_blue']) if (m.has(id) && r.chance(0.7)) m.wall(id, { gap: 0.06 });
  m.ceilingLamp('bulb'); m.dirt(); m.litter([() => t.can(r.int(0, 15))]);
}
function store(m: Room): void { for (const id of ['mattress_single', 'crate_wood', 'crate_wood', 'jerrycan', 'chair_broken', 'heater_oil']) if (m.has(id) && m.chance(0.75)) m.wall(id, { gap: 0.05, want: 'corner' }); m.ceilingLamp('bulb'); m.dirt(); m.litter([() => m.t.can(m.r.int(0, 15)), () => m.t.bottle('beer')]); }

/**
 * House of mud bricks one can go into: thick walls, holes with shutters for windows, a yard behind a wall, and a flat roof with a parapet.
 * One storey: stairs in the yard lead up. Two storeys: stairs inside, and from the upper room a door onto the roof of the lower half.
 */
export function mudHouse(g: Game, where: string, o: { at: Vector3; facing: number; storeys: 1 | 2; flip: boolean; rng: Random; lights: 'some' | 'on' | 'off' }): BuiltHouse {
  const { rng, flip } = o, two = o.storeys === 2, look = new Look(g), r = rng.fork('mud'), H = 2.72, S = 0.3, T = 0.26, B = -5.2, C = -10.1, GROUND = -0.07, f = (x: number) => (flip ? -x : x), R = (x0: number, z0: number, x1: number, z1: number): R4 => (flip ? [-x1, z0, -x0, z1] : [x0, z0, x1, z1]);
  const color = r.pick(['#4a6a62', '#5a4632', '#44586a', '#6a7a5a']), skin = r.pick(['stucco_white', 'wall_plaster_dirty', 'wall_plaster_broken']), wall = tileOr(look, skin, { tint: r.pick(['#ecdcbc', '#e0cca6', '#d9c8a4']), age: 0.9, ...(skin === 'wall_plaster_broken' ? { metres: 3.7 } : {}) }, '#b89c70'), beam = tileOr(look, 'siding_bare', { age: 0.8, tint: '#b8a184' }, '#5a4c3e'), paint = look.paint(color, { rough: 0.7, age: 0.9 });
  const rooms = two
    ? [room('living', 0, [R(-4, B, 0.4, 0)], 'living', { furnish: living }), room('hallway', 0, [R(0.4, -4.2, 1.9, 0)], 'stairs', { furnish: (m: Room) => { m.ceilingLamp('bulb'); m.dirt(); } }), room('kitchen', 0, [R(1.9, B, 4, 0), R(0.4, B, 1.9, -4.2)], 'kitchen', { furnish: kitchen }), room('bedroom', 1, [R(0.4, B, 4, 0)], 'upstairs', { furnish: store })]
    : [room('living', 0, [R(-4, B, 0.4, 0)], 'living', { furnish: living }), room('kitchen', 0, [R(0.4, B, 4, -2.5)], 'kitchen', { furnish: kitchen }), room('bedroom', 0, [R(0.4, -2.5, 4, 0)], 'bedroom', { furnish: store })];
  nameRooms(rooms);
  const plan = new Plan(rooms, two ? [{ level: 0, rect: R(0.46, -4.2, 1.84, -0.9), up: 'n', room: 1 }] : [], [{ y: 0, height: H }, ...(two ? [{ y: H + S, height: 2.5 }] : [])]), D = (q: object = {}) => ({ style: 'boards', color, strength: 2, ...q }), hole = { style: 'open' };
  cutDoor(plan, 0, -1, f(-0.9), 1.0, D(), 2.02);
  if (two) { cutDoor(plan, 0, 1, -0.48, 0.8, { arch: true }, 2.0); cutDoor(plan, 1, 2, -0.48, 0.8, D({ strength: 1 }), 2.0); cutDoor(plan, 2, -1, f(3), 0.95, D({ back: true }), 2.0); cutDoor(plan, 3, -1, -4.66, 0.82, D({ strength: 1 }), 2.0); }
  else { cutDoor(plan, 0, 1, -3.9, 0.85, D({ strength: 1 }), 2.0); cutDoor(plan, 0, 2, -1.2, 0.85, D({ strength: 1 }), 2.0); cutDoor(plan, 1, -1, f(2.5), 0.95, D({ back: true }), 2.0); }
  for (const [l, z, x] of (two ? [[0, 0, -2.85], [0, 0, 3.0], [1, 0, 2.3], [1, 0, 3.4], [1, B, 2.7], [0, B, -2.4]] : [[0, 0, -2.85], [0, 0, 2.2], [0, B, -1.5]]) as [number, number, number][]) cutWindow(plan, l, 'x', z, f(x), l ? 0.75 : 0.8, 0.95, z ? 0.85 : 1.1, hole);
  if (!two) cutWindow(plan, 0, 'z', f(4), -1.3, 0.75, 1.0, 0.95, hole); else cutWindow(plan, 1, 'z', f(4), -2.6, 0.75, 0.95, 1.05, hole);
  const house = construct({ g, where, at: o.at, facing: o.facing, plan, state: 'squalid', rng, furniture: true, clutter: 0.5, lights: o.lights, windowLight: 1, below: GROUND,
    outside: { wall, trim: paint, depth: T, age: 0.95, lintel: beam, sill: wall, shutters: paint, plinth: { material: wall, height: 0.4 } }, // it goes down into the sand, or one looks in under it
    looks: (q, u) => ({ ...u, wall: tileOr(look, q.name === 'living' ? 'wall_offwhite' : 'wall_plaster_dirty', { tint: q.name === 'living' ? '#d8e0d2' : '#e8dcc0', age: 0.95 }, '#b8a888'), lower: undefined, floor: tileOr(look, 'concrete_floor', { tint: '#d8c8a8', age: 0.9 }, '#8a7a60'), ceiling: beam, trim: beam, joists: true, skirting: 0, crown: 0, age: 0.85, broken: q.name === 'living' ? 0 : 0.25, surface: 'concrete' }),
    extra: (c) => {
      const { b, solids } = c; b.zone = 'outside';
      const box = (m: typeof wall, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces = 'xXYzZ') => { const [p, , q] = R(x0, 0, x1, 0); b.box(m, p, y0, z0, q, y1, z1, faces); solids.box('concrete', p, y0, z0, q, y1, z1); };
      /** Flat roof with a rim; `gap` leaves the rim open between two x at the back. */
      const roof = (x0: number, x1: number, y: number, rim: number, gap?: [number, number], open?: number) => {
        const z0 = B - T, z1 = T, t = 0.2, w = T + 0.06, u = y - S - 0.02, v = y - S + 0.2; box(wall, x0, y - S + 0.18, z0, x1, y, z1);
        box(wall, x0, u, z1 - w, x1, v, z1); box(wall, x0, u, z0, x1, v, z0 + w); box(wall, x0, u, z0, x0 + w, v, z1); if (open === undefined) box(wall, x1 - w, u, z0, x1, v, z1); // walls go up between the beams
        const cap = () => r.range(-0.05, 0.05);
        box(wall, x0, y, z1 - t, x1, y + rim + cap(), z1); box(wall, x0, y, z0, x0 + t, y + rim + cap(), z1); if (open === undefined) box(wall, x1 - t, y, z0, x1, y + rim + cap(), z1);
        if (gap) { box(wall, x0, y, z0, gap[0], y + rim, z0 + t); box(wall, gap[1], y, z0, x1, y + rim + cap(), z0 + t); } else box(wall, x0, y, z0, x1, y + rim + cap(), z0 + t);
      };
      if (two) { roof(-4 - T, 0.4 - T, H + S, 0.85, undefined, 1); roof(0.4 - T, 4 + T, H + S + 2.5 + S, 0.35); }
      else { // stairs in the yard, along its wall
        roof(-4 - T, 4 + T, H + S, 0.85, [-4 - T, -2.8]);
        const n = 16, z0 = -8.75, z1 = B - T, up = H + S - GROUND, x0 = -3.95, x1 = -2.8, [p, , q] = R(x0, 0, x1, 0);
        for (let i = 0; i < n; i++) b.tinted(r.range(0.86, 1), () => b.box(wall, p, GROUND - 0.1, z0 + ((z1 - z0) * i) / n, q, GROUND + (up * (i + 1)) / n, z0 + ((z1 - z0) * (i + 1)) / n, 'xXYz'));
        solids.hexa('concrete', [[p, GROUND - 0.2, z0 - 0.15], [q, GROUND - 0.2, z0 - 0.15], [q, GROUND - 0.2, z1], [p, GROUND - 0.2, z1], [p, GROUND + 0.01, z0 - 0.15], [q, GROUND + 0.01, z0 - 0.15], [q, H + S, z1], [p, H + S, z1]]);
        c.outer.push([[f(-3.38), GROUND, -9.45], [f(-3.38), H + S, B - T], [f(-3.38), H + S, -4.7]]);
      }
      // The yard: a wall as high as a man, a gate to the lane.
      const h = 2.1, t = 0.28; box(wall, -4 - T, GROUND - 0.2, C, -4 - T + t, h, B - T); box(wall, 4 + T - t, GROUND - 0.2, C, 4 + T, h + 0.08, B - T); box(wall, -4 - T, GROUND - 0.2, C, 2.0, h + 0.04, C + t); box(wall, 3.25, GROUND - 0.2, C, 4 + T, h, C + t); box(beam, 1.95, h - 0.06, C + 0.02, 3.3, h + 0.08, C + t - 0.02);
      b.at(f(3.22), GROUND + 0.02, C + t, flip ? 112 : 68, () => { b.box(paint, flip ? 0 : -1.12, 0, -0.02, flip ? 1.12 : 0, 1.95, 0.02); for (const q of [0.3, 1.5]) b.box(beam, flip ? 0 : -1.12, q, 0.02, flip ? 1.12 : 0, q + 0.1, 0.045); });
      for (const [id, x, z, a] of [['oil_drum_blue', 3.4, -5.95, 0], ['tyre_old', 0.9, -5.8, 0], ['crates_dirty', -0.4, -6.1, 10], ['jerrycan', 1.4, -5.85, 40], ['bucket_metal', 2.9, -6.1, 0], ['wheelbarrow_old', 0.2, -7.2, 60]] as const) if (look.has(id) && r.chance(0.75) && !c.shell.doors.some((d) => d.level === 0 && Math.min(d.wall.low, d.wall.high) < 0 && Math.hypot(d.x - f(x), d.z - z) < 1.15)) g.props.add(id, { on: c.zone('outside'), at: [f(x), GROUND, z], facing: a }); // never on a doorstep
    },
    after: (c, h) => { const w = (x: number, y: number, z: number) => c.root.localToWorld(new Vector3(f(x), y, z)); h.spots.yard = w(1.4, GROUND, -7.4); h.spots.gate = w(2.62, GROUND, C - 0.9); h.spots.street = w(-0.9, GROUND, 2.4); h.spots.roof = w(two ? -1.9 : 1.2, H + S, -2.2); h.spots.roof_front = w(two ? -1.9 : 1.6, H + S, -0.35); h.views.roof_front = g.world.heading(w(two ? -1.9 : 1.6, 0, 9), h.spots.roof_front); },
  });
  return house;
}
export type { V3 };
