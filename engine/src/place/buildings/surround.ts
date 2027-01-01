import type { MeshStandardMaterial as Mat } from 'three/webgpu';
import type { Construction } from './assemble.ts';
import type { Random } from '../../core/random.ts';
import { Claim } from '../../world/claims.ts';
import { front, type FrontHole, gable, Garden, type Plot, tileOr, type Trees, wire } from './outside.ts';
import type { V3 } from './mesh.ts';
import { fail } from '../../core/errors.ts';

type Area = [number, number, number, number];
export type Country = 'country' | 'woods' | 'desert' | 'tokyo' | 'city';
/** `road`: a street of its own leaves the place at both ends, along x: where its middle lies (z), and how wide it is. `plain`: whoever calls sees to the distance himself. */
export interface Far { readonly road?: number; readonly wide?: number; readonly plain?: boolean }
/** Is there ground already, from another generator or the game itself? Asked before anything is built. */
export function groundThere(g: Construction['g'], x: number, y: number, z: number): boolean { const V = g.cam.position.clone().set(x, y, z); for (const [a, b] of [[70, 0], [-70, 0], [0, 70], [0, -70], [45, 45]]) if (g.world.ray(V.clone().add({ x: a, y: 60, z: b } as never), V.clone().set(0, -1, 0), 200, { people: false, vehicles: 'block' })) return true; return false; }

/**
 * What lies round a place that stands by itself: ground to the horizon, woods, houses or tower blocks in the distance.
 * `inner` is the part the place itself has covered; `y` its ground. What it leaves open in there it names in `bare`, as high as `y` and with a floor of its own if
 * it likes; trees within its `reach`, thirty metres, count as its own if the game wants a number of `trees`. `far` says what leads out of it. Everywhere else in `inner` the land lies 44 cm lower, so that it never shows through a floor, and nobody who steps down there gets out again.
 */
export function surround(c: Construction, kind: Country, inner: Area, y: number, r: Random, own = true, bare: readonly { at: Area; floor?: Mat }[] = [], trees: Trees | null = null, lawn?: string, far: Far = {}): void {
  const { b, look, g } = c, [x0, z0, x1, z1] = inner, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = 480, out = (x: number, z: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const floor = kind === 'desert' ? tileOr(look, 'sand_packed', { age: 0.7, tint: '#f0e2cc' }, '#a08a66') : kind === 'woods' ? tileOr(look, 'lawn_mown', { age: 1, tint: '#a8794a' }, '#4a4030') : kind === 'tokyo' || kind === 'city' ? tileOr(look, 'asphalt_cracked', { age: 0.8 }, '#4a4a48') : tileOr(look, 'lawn_mown', { age: 0.95, tint: lawn ?? '#dcc08c' }, '#5a6038');
  // From 160 metres on country rises to low hills: on level ground one sees nothing of the land but its nearest edge.
  const hills = kind === 'country' && !far.plain, on = (x: number, z: number): boolean => far.road !== undefined && Math.abs(z - far.road) < 8.5 && (x < x0 || x > x1) /* on its road */, turn = r.fork('hills').range(0, 6.28), hill = (x: number, z: number, d: number): number => { if (!hills || d < 160) return 0; const k = Math.min(1, (d - 160) / 250), a = Math.atan2(z - cz, x - cx) + turn; return k * k * (3 - 2 * k) * (15 + 7 * Math.sin(a * 2) + 6 * Math.sin(a * 5 + 1) + 3 * Math.sin(a * 11 + 2)); };
  const flat = kind === 'tokyo' || kind === 'city', rise = (x: number, z: number) => { const d = out(x, z), f = Math.min(1, Math.max(0, d - 14) / 120); return y - (own ? 0.14 + (d < 1 ? 0.3 : 0) : 0) + (flat ? 0 : f * (1.6 * Math.sin(x * 0.021 + 1) * Math.sin(z * 0.017 + 2) + 0.7 * Math.sin(x * 0.06) * Math.sin(z * 0.053)) + Math.max(0, d - 170) * (kind === 'desert' ? 0.012 : 0.03)) + hill(x, z, d); };
  // Whoever has ground of his own under the place says so: woods and fields beside it level out there and keep their trees away.
  if (own) (g.world as unknown as { claim(c: Claim): void }).claim(new Claim(c.root, inner, y, (c as any).ground || flat ? null : rise));
  const wide = (y1: Plot['y']): Plot[] => [{ at: [x0 - 22, z0 - 22, x1 + 22, z1 + 22], y: y1 }];
  if ((c as any).ground) { if (trees?.left) { const G = new Garden(g, look, r.fork('trees'), undefined, trees), V = c.root.position.clone(); G.fill(c, wide((x, z) => { c.root.localToWorld(V.set(x, 0, z)); return g.world.ground(V.x, V.z, V.y + 3).y - c.root.position.y; })); c.zone('outside').add(G.commit(c.solids)); } return; }
  if (flat && trees?.left) fail(trees.where, 'nothing grows there: it stands on asphalt in the middle of a city', 'leave `trees` out, and plant them where you like: g.place.trees({ at: [[12, -4], [15, 3]] }).');
  b.zone = 'terrain';
  const t = 1 / ((floor.userData.metres as number) ?? 1), N = 72, bend = (u: number) => { const p = (u - 0.5) * 2; return p * (0.35 + 0.65 * p * p); }; // finer near the middle
  b.sheet(floor, N, N, (u, v) => { const x = cx + bend(u) * R, z = cz - bend(v) * R; return [x, rise(x, z), z]; }, (u, v) => [(cx + bend(u) * R) * t, (cz - bend(v) * R) * t], (u, v) => 0.8 + 0.14 * Math.sin(u * 61) * Math.sin(v * 47) + 0.08 * Math.sin(u * 23 + v * 31));
  for (const { at: [ax, az, bx, bz], floor: own2 = floor } of bare) { const k = 1 / ((own2.userData.metres as number) ?? 1); b.sheet(own2, Math.ceil((bx - ax) / 4), Math.ceil((bz - az) / 4), (u, v) => [ax + (bx - ax) * u, y - 0.012, bz - (bz - az) * v], (u, v) => [(ax + (bx - ax) * u) * k, (bz - (bz - az) * v) * k], (u, v) => 0.84 + 0.09 * Math.sin((ax + (bx - ax) * u) * 0.31) * Math.sin((bz - (bz - az) * v) * 0.27)); }
  // The yard ends in a slope of a few metres, not in a ledge one can look under.
  if (own) for (const [ax, az, bx, bz, nx, nz] of [[x1, z1, x0, z1, 0, 1], [x0, z0, x1, z0, 0, -1], [x1, z0, x1, z1, 1, 0], [x0, z1, x0, z0, -1, 0]]) {
    const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l, E = 6, at = (u: number, v: number): [number, number] => [ax + (bx - ax) * u + (nx + tx * (2 * u - 1)) * E * v, az + (bz - az) * u + (nz + tz * (2 * u - 1)) * E * v];
    b.sheet(floor, Math.max(2, Math.ceil(l / 3)), 4, (u, v) => { const [x, z] = at(u, v), k = v * v * (3 - 2 * v); return [x, (y - 0.015) * (1 - k) + (y - 0.5) * k, z]; }, (u, v) => { const [x, z] = at(u, v); return [x * t, z * t]; }, (u, v) => 0.86 + 0.08 * Math.sin(u * 37 + v * 5));
  }
  b.zone = 'outside';
  if (kind === 'desert') {
    for (let i = 0; i < 26; i++) { const a = r.range(0, 6.28), d = r.range(60, 230), x = cx + Math.cos(a) * (d + (x1 - x0) / 2), z = cz + Math.sin(a) * (d + (z1 - z0) / 2), w = r.range(6, 14), h = r.range(3, 7); b.at(x, rise(x, z) - 0.3, z, r.range(0, 360), () => { const wall = tileOr(look, 'stucco_white', { tint: '#dcc8a0', age: 0.9 }, '#b89c70'); front(b, look, r, { w, h, wall, trim: wall, holes: [{ a: 1, b: 2, y0: 0, y1: 2.1, kind: 'door' }, { a: w * 0.6, b: w * 0.6 + 0.9, y0: 1.2, y1: 2.3, kind: 'window' }], age: 0.9 }); b.box(wall, 0, 0, -8, w, h, -0.02, 'xXzY'); }); }
    return;
  }
  if (flat) { // tower blocks behind the first rows; photographs do at this distance
    const ids = (kind === 'tokyo' ? [['facade_tokyo_tower', 40, 40], ['facade_tokyo_flats', 18, 18], ['facade_tokyo_office', 18, 18], ['facade_tokyo_narrow', 14, 14]] : [['facade_office_us', 24, 24], ['facade_warehouse', 20, 10], ['facade_office_us', 24, 24]]) as [string, number, number][], have = ids.filter(([i]) => look.has(i)), roof = look.paint('#5a5852', { rough: 0.9, age: 0.7 });
    for (let i = 0; i < 46 && have.length; i++) { const [id, w, h] = r.pick(have), side = i % 4, d = (kind === 'tokyo' ? r.range(6, 150) : r.range(34, 190)) + (h > 30 ? 40 : 0), f = r.next(), k = r.range(0.75, 1.1), W = w * k, H = h * k, m = look.print(id, { rough: 0.35, glow: c.night ? 26 : undefined }), x = side < 2 ? x0 - 10 + (x1 - x0 + 20) * f : side === 2 ? x0 - d - W / 2 : x1 + d + W / 2, z = side === 0 ? z0 - d - W / 2 : side === 1 ? z1 + d + W / 2 : z0 - 40 + (z1 - z0 + 80) * f; if (side > 1 && Math.abs(z - cz) < W / 2 + 7) continue; b.at(x, y - 0.2, z, 0, () => { for (const q of [0, 90, 180, 270]) b.at(0, 0, 0, q, () => b.card(m, 0, 0, W / 2, W, H)); b.box(roof, -W / 2, H - 0.02, -W / 2, W / 2, H, W / 2, 'Y'); if (r.chance(0.5)) b.box(roof, -W * 0.2, H, -W * 0.15, W * 0.15, H + 2.6, W * 0.2, 'xXYzZ'); }); }
    if (!far.plain) blocks(c, kind, inner, y - 0.2, r.fork('blocks'), far, own);
    return;
  }
  const G = new Garden(g, look, r.fork('ring'), undefined, trees), n = kind === 'woods' ? 260 : 130;
  for (let i = 0; i < n; i++) { const a = r.range(0, 6.283), d = kind === 'woods' ? 9 + 150 * r.next() ** 1.4 : r.chance(0.3) ? r.range(34, 90) : r.range(90, 260), x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d); if (out(x, z) < 6) continue; const h = r.range(8, 15), fir = d <= 80 && r.chance(kind === 'woods' ? 0.35 : 0.2); G.apart = out(x, z) > (trees?.reach ?? 30); if (on(x, z)) continue; if (d > 80) { if (G.apart || (trees?.left ?? null) === null) G.distant(x, rise(x, z), z, h * 1.15); } else if (fir) G.fir(x, rise(x, z), z, h * 1.1); else G.tree(x, rise(x, z), z, h); }
  for (let i = 0; i < 260; i++) { const a = (i / 260) * 6.283 + r.bell(0.01), d = r.range(250, 330), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, h = r.range(11, 17); if (!on(x, z)) G.distant(x, rise(x, z) - 0.5, z, h); }
  if (kind === 'woods') for (let i = 0; i < 120; i++) { const a = r.range(0, 6.283), d = r.range(5, 60), x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d); G.shrub(x, rise(x, z), z, r.range(0.6, 1.5)); }
  G.fill(c, wide(rise)); if (kind === 'country' && !far.plain) fields(c, G, inner, y, floor, rise, r.fork('fields'), far); c.zone('outside').add(G.commit(c.solids));
}
/** How far two rectangles are apart. */
const apart = (a: Area, b: Area): number => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));
/** What grows on a field, as a tint of the grass it is drawn with: stubble, hay, ploughed, green corn, clover. */
const CROPS: readonly V3[] = [[1.7, 1.16, 0.95], [1.36, 1.14, 0.92], [1.0, 0.62, 0.62], [0.78, 0.94, 0.72], [0.92, 1.12, 0.7]];
/** Land that somebody works: fields in several colours, hedges between them with trees in them, two or three farms, poles that carry a wire across, and undergrowth that closes the wood at the horizon. Nothing of it comes closer than 34 metres. */
function fields(c: Construction, G: Garden, inner: Area, y: number, floor: Mat, rise: (x: number, z: number) => number, r: Random, { road, wide = 7 }: Far): void {
  const { b, look } = c, cx = (inner[0] + inner[2]) / 2, cz = (inner[1] + inner[3]) / 2, t = 1 / ((floor.userData.metres as number) ?? 1), line = (mid: number, half: number, step: number): number[] => { const n = Math.ceil((half + 250) / step); return Array.from({ length: 2 * n + 1 }, (_, i) => mid + (i - n + r.range(-0.2, 0.2)) * step); };
  const X = line(cx, (inner[2] - inner[0]) / 2, 104), Z = line(cz, (inner[3] - inner[1]) / 2, 82), near = (a: Area): number => (road !== undefined && a[1] < road + 9 && a[3] > road - 9 ? 0 : apart(a, inner)), farms: Area[] = []; // nothing on the road
  b.zone = 'terrain';
  if (road !== undefined) { // it runs on between the fields and over the next hill
    const m = tileOr(look, 'asphalt_cracked', { age: 0.8, tint: '#d9d9d6' }, '#4a4a48'), k = 1 / ((m.userData.metres as number) ?? 1), grit = tileOr(look, 'gravel_yard', { age: 0.6, tint: '#b8ac98' }, '#7a7264'), g = 1 / ((grit.userData.metres as number) ?? 1), dash = look.paint('#c9a43a', { rough: 0.7, age: 0.8 }), L = 235;
    // It begins a little under the street, whose own surface lies a kerb below its pavements, and comes up to the land within a few metres.
    for (const e of [-1, 1]) { const from = e < 0 ? inner[0] + 6 : inner[2] - 6, at = (q: number, z: number, up: number): V3 => { const x = from + e * q, w = Math.min(1, Math.max(0, (q - 6) / 8)); return [x, (rise(x, z) + up) * w + (y - 0.31 + up) * (1 - w), z]; }, strip = (n: Mat, t2: number, z0: number, z1: number, up: number): void => b.sheet(n, 40, 2, (u, v) => at(e > 0 ? u * L : (1 - u) * L, z1 + (z0 - z1) * v, up), (u, v) => [u * L * t2, (z0 - z1) * v * t2], () => 0.94);
      strip(grit, g, road - wide / 2 - 1.1, road + wide / 2 + 1.1, 0.06); strip(m, k, road - wide / 2 + 0.3, road + wide / 2 - 0.3, 0.085); strip(dash, 1, road - 0.16, road - 0.06, 0.1); strip(dash, 1, road + 0.06, road + 0.16, 0.1); }
  }
  for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) {
    const at: Area = [X[i]! + 2.5, Z[j]! + 2.5, X[i + 1]! - 2.5, Z[j + 1]! - 2.5], d = near(at), crop = r.pick(CROPS), k = r.range(0.86, 1.1), plain = r.chance(0.22); if (d < 34 || d > 250 || plain) continue; if (d > 70 && d < 190) farms.push(at);
    const [ax, az, bx, bz] = at, lift = 0.05 + d * 0.0009, rows = r.chance(0.5), P = (u: number, v: number): [number, number] => [ax + (bx - ax) * u, bz - (bz - az) * v];
    b.tinted([crop[0] * k, crop[1] * k, crop[2] * k], () => b.sheet(floor, 12, 10, (u, v) => { const [x, z] = P(u, v); return [x, rise(x, z) + lift, z]; }, (u, v) => { const [x, z] = P(u, v); return rows ? [z * t * 0.35, x * t] : [x * t, z * t * 0.35]; }, (u, v) => 0.92 + 0.1 * Math.sin(u * 9 + i * 3) * Math.sin(v * 7 + j * 5)));
  }
  b.zone = 'outside'; G.apart = true; const hay = look.paint('#a98f55', { rough: 0.95, age: 0.6 });
  for (const [ax, az, bx, bz] of r.shuffle([...farms]).slice(0, 2)) for (let k = 0; k < 11; k++) { const x = r.range(ax + 6, bx - 6), z = r.range(az + 6, bz - 6), a = r.range(0, 3.14), h = 0.62, y = rise(x, z) + 0.75, e: V3 = [Math.cos(a) * h, 0, Math.sin(a) * h]; b.bar(hay, [[x - e[0], y, z - e[2]], [x + e[0], y, z + e[2]]], 0.76, 12); for (const s of [-1, 1]) b.at(x + e[0] * s, y, z + e[2] * s, (Math.atan2(e[0] * s, e[2] * s) * -180) / Math.PI, () => b.quad(hay, Array.from({ length: 4 }, (_, i) => [Math.cos(i * 1.571 - 2.356) * 0.74, Math.sin(i * 1.571 - 2.356) * 0.74, 0.002] as V3), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.7, 0.7, 0.7, 0.7])); } // round bales
  const post = tileOr(look, 'floor_boards_old', { tint: '#b0a48e', age: 0.8 }, '#5a4c3c'), line2 = look.paint('#6f7274', { rough: 0.5, metal: 0.7, age: 0.6 });
  /** Along the edge of a field: bushes shoulder to shoulder with trees among them, or posts with wire; far off only trees and what grows under them. */
  const hedge = (x0: number, z0: number, x1: number, z1: number): void => {
    const d = near([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); if (d < 36) return; const l = Math.hypot(x1 - x0, z1 - z0), gate = r.range(0.2, 0.8) * l, tall = r.range(1.6, 3), on = (q: number, off = 0): [number, number] => [x0 + ((x1 - x0) * q) / l + r.bell(off), z0 + ((z1 - z0) * q) / l + r.bell(off)];
    if (d < 95 && r.chance(0.45)) { let was: V3 | null = null; for (let q = 0; q <= l; q += 4) { const [x, z] = on(q, 0.06), y = rise(x, z), top: V3 = [x, y + 1.25, z]; b.block(post, x, y - 0.3, z, 0.11, 1.62, 0.11, undefined, 'y', 0.8); if (was) for (const h of [0, 0.36, 0.72]) b.bar(line2, [[was[0], was[1] - h, was[2]], [x, top[1] - h, z]], 0.007, 3); was = top; } return; }
    for (let q = 0; q < l; q += d < 120 ? r.range(1.5, 2.3) : r.range(4, 6)) { if (Math.abs(q - gate) < 4) continue; const [x, z] = on(q, 0.4), y = rise(x, z); G.shrub(x, y - 0.1, z, d < 120 ? tall * r.range(0.8, 1.25) : r.range(3, 5.5)); if (r.chance(d < 120 ? 0.09 : 0.5)) G.distant(x, y, z, r.range(7, 15)); }
  };
  for (let i = 0; i < X.length; i++) for (let j = 0; j < Z.length; j++) { const far = near([X[i]!, Z[j]!, X[i]!, Z[j]!]); if (far > 240) continue; if (Z[j + 1] !== undefined && r.chance(0.42)) hedge(X[i]!, Z[j]!, X[i]!, Z[j + 1]!); if (X[i + 1] !== undefined && r.chance(0.42)) hedge(X[i]!, Z[j]!, X[i + 1]!, Z[j]!); }
  for (let i = 0; i < 150; i++) { const a = (i / 150) * 6.283 + r.bell(0.02), d = r.range(258, 326), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; G.shrub(x, rise(x, z) - 0.6, z, near([x, z, x, z]) ? r.range(4, 7.5) : 0.4); }
  if (look.has('sheet_windows')) for (const at of r.shuffle(farms).slice(0, 3)) { const x = r.range(at[0] + 18, at[2] - 18), z = r.range(at[1] + 16, at[3] - 16); b.at(x, rise(x, z) - 0.15, z, r.pick([0, 90, 180, 270]) + r.bell(8), () => farm(c, r)); for (let k = 0; k < 5; k++) { const p = x + r.bell(16), q = z + r.bell(14); if (Math.hypot(p - x, q - z) > 11) G.distant(p, rise(p, q), q, r.range(8, 14)); } }
  // Poles and their wire along one of the lines between the fields.
  const z = Z.find((q) => q > inner[3] + 40), cable = look.paint('#1a1a1a', { rough: 0.8 }); if (z === undefined) return;
  for (let k = -4, was: V3 | null = null; k <= 4; k++) { const x = cx + k * 46 + 11, y = rise(x, z + 4), top: V3 = [x, y + 8.1, z + 4]; b.block(post, x, y - 0.3, z + 4, 0.24, 8.9, 0.24, undefined, 'y', 0.8); b.box(post, x - 0.05, y + 7.9, z + 2.8, x + 0.05, y + 8.05, z + 5.2, undefined, 'z', 0.8); if (was) for (const e of [-1.05, 0, 1.05]) wire(b, cable, [was[0], was[1], was[2] + e], [top[0], top[1], top[2] + e], 0.9, 0.014); was = top; }
}
/** A farm seen from far off: a white house, a barn, a silo. */
function farm(c: Construction, r: Random): void {
  const { b, look } = c, trim = look.paint('#d9d5c9', { rough: 0.6, age: 0.6 }), white = tileOr(look, 'siding_cream', { tint: '#fbfaf4', age: 0.5 }, '#dedacd'), red = tileOr(look, 'metal_cladding_red', { age: 0.8 }, '#6a2a20'), roof = tileOr(look, 'roof_shingle', { tint: '#8a8f94', age: 0.8 }, '#4f4a46'), tin = look.paint('#9a9ea0', { rough: 0.5, metal: 0.5, age: 0.7 });
  const box = (wall: Mat, x: number, z: number, w: number, h: number, d: number, pitch: number, holes: readonly FrontHole[]): void => { b.at(x, 0, z, 0, () => { b.at(-w / 2, 0, d / 2, 0, () => front(b, look, r, { w, h, wall, trim, holes, age: 0.5 })); b.box(wall, -w / 2, 0, -d / 2, w / 2, h, d / 2 - 0.02, 'xXz'); gable(b, look, null, -w / 2, -d / 2, w / 2, d / 2, h, { pitch, trim, wall, tiles: wall === red ? tin : roof, over: 0.4 }); }); };
  const lit = c.night, win = (a: number, y: number): FrontHole => ({ a, b: a + 0.95, y0: y, y1: y + 1.4, kind: 'window', lit: lit && r.chance(0.35) });
  box(white, 0, 0, 10, 5.4, 7.5, 36, [win(1, 0.9), { a: 4.5, b: 5.5, y0: 0.2, y1: 2.4, kind: 'door' }, win(7.6, 0.9), win(1, 3.5), win(4.5, 3.5), win(7.6, 3.5)]); box(red, 24, -7, 13, 5, 18, 40, [{ a: 4.6, b: 8.4, y0: 0, y1: 3.8, kind: 'boarded' }]);
  if (r.chance(0.7)) b.lathe(tin, 34.5, 0, -2, [[2.3, 0], [2.3, 11], [1.7, 12.4], [0, 13]], 14);
}
/** Rows of buildings round a place in a city, close together, so that one never looks out over an empty plain: a photograph for each, cropped, turned over and tinted another way each time. */
function blocks(c: Construction, kind: 'tokyo' | 'city' | Country, inner: Area, y: number, r: Random, { road }: Far, own: boolean): void {
  const { b, look } = c, jp = kind === 'tokyo', street = road !== undefined, roof = look.paint('#5a5852', { rough: 0.9, age: 0.7 });
  /** Its picture, how wide and high it is, and how many storeys it may lose. */
  const all: readonly (readonly [string, number, number, number])[] = jp ? [['facade_tokyo_narrow', 14, 14, 0], ['facade_tokyo_flats', 18, 18, 0], ['facade_tokyo_office', 18, 18, 0]] : [['facade_office_us', 24, 24, 6], ['facade_warehouse', 24, 8, 0], ...(street ? ([['facade_rowhouse_brick', 15, 9, 0], ['facade_rowhouse_brick', 15, 9, 0]] as const) : [['facade_warehouse', 24, 8, 0] as const])], have = all.filter(([i]) => look.has(i)); if (!have.length) return;
  const put = (x: number, z: number, turn: number, W: number, H: number, D: number, id: string, part: [number, number, number, number]): void => b.at(x, y, z, turn, () => {
    const m = look.print(id, { rough: 0.45, glow: c.night ? 2.5 : undefined }), k = r.range(0.72, 1.12), warm = r.range(0.92, 1.08), side: [number, number, number, number] = [part[0], part[1], part[0] + (part[2] - part[0]) * Math.min(1, D / W), part[3]];
    b.tinted([k * warm, k, k / warm], () => { b.card(m, 0, 0, 0, W, H, part); b.at(-W / 2, 0, -D / 2, 90, () => b.card(m, 0, 0, 0, D, H, side)); b.at(W / 2, 0, -D / 2, -90, () => b.card(m, 0, 0, 0, D, H, side)); }); b.box(roof, -W / 2, H - 0.02, -D, W / 2, H, 0, 'Y'); b.box(roof, -W / 2, H - 0.3, -0.02, W / 2, H + 0.35, 0.06, 'yYZ', 'x', 0.8);
    if (r.chance(0.6)) { const w = r.range(2, 4.5), p = r.range(-W / 2 + w, W / 2 - w); b.box(roof, p - w / 2, H, -D * 0.7, p + w / 2, H + r.range(1.4, 2.8), -D * 0.35, 'xXYzZ'); }
  });
  /** A row along x from a to e, its fronts on z and looking to `turn`. */
  const row = (a: number, e: number, at: (x: number) => [number, number], turn: number, free?: readonly [number, number]): void => { for (let p = a; p < e; ) {
    const [id, w, h, floors] = r.pick(have), n = floors ? r.int(2, floors) : 0, k = r.range(0.85, 1.1), W = w * k * (floors && r.chance(0.5) ? 0.66 : 1), H = (floors ? (h * n) / floors : h) * k, u = W / (w * k), left = u < 1 ? (1 / 3) * r.int(0, 1) : 0, part: [number, number, number, number] = [left, floors ? 1 - n / floors : 0, left + u, 1]; if (r.chance(0.5)) [part[0], part[2]] = [part[2], part[0]];
    if (free && p < free[1] && p + W > free[0]) { p = Math.max(free[1], p + 1); continue; } const [x, z] = at(p + W / 2); put(x, z, turn, W, H, r.range(10, 16), id, part); p += W + (r.chance(0.3) ? r.range(1.5, 5) : 0.05);
  } };
  const [x0, z0, x1, z1] = inner, g = jp ? 5 : own && !street ? 21 : 8, cz = road ?? (z0 + z1) / 2, way = street ? ([cz - (jp ? 3.4 : 8), cz + (jp ? 3.4 : 8)] as const) : undefined;
  row(x0 - g - 14, x1 + g + 14, (x) => [x, z0 - g], 0); row(x0 - g - 14, x1 + g + 14, (x) => [x, z1 + g], 180); row(z0 - g, z1 + g, (z) => [x0 - g, z], -90, way); row(z0 - g, z1 + g, (z) => [x1 + g, z], 90, way);
  if (street) for (const s of [-1, 1]) row(cz - 34, cz + 34, (z) => [s < 0 ? x0 - 74 : x1 + 74, z], s < 0 ? -90 : 90); // its street ends at a house further on
  if (street || jp || !own) return;
  // Between a lot of its own and the houses across: a kerb, a strip of grass with a gap to drive through, a road round it.
  const grass = look.lawn(0.5), stone = tileOr(look, 'concrete_grey', { age: 0.7 }, '#8f8b82'), paint = look.paint('#c9a43a', { rough: 0.7, age: 0.8 }), Y = y + 0.06;
  const strip = (m: Mat, ax: number, az: number, bx: number, bz: number, h: number): void => b.box(m, ax, Y - 0.3, az, bx, Y + h, bz, 'xXYzZ', bx - ax > bz - az ? 'x' : 'z', 0.9), E = 7.4, F = 10.6, mid = (x0 + x1) / 2;
  for (const [ax, az, bx, bz] of [[x0 - F, z0 - F, x1 + F, z0 - E], [x0 - F, z1 + E, mid - 5, z1 + F], [mid + 5, z1 + E, x1 + F, z1 + F], [x0 - F, z0 - E, x0 - E, z1 + E], [x1 + E, z0 - E, x1 + F, z1 + E]] as const) { strip(stone, ax, az, bx, bz, 0.13); strip(grass, ax + 0.18, az + 0.18, bx - 0.18, bz - 0.18, 0.15); }
  const R = 15.3; for (const [ax, az, bx, bz] of [[x0 - R, z0 - R, x1 + R, z0 - R + 0.12], [x0 - R, z1 + R - 0.12, x1 + R, z1 + R], [x0 - R, z0 - R, x0 - R + 0.12, z1 + R], [x1 + R - 0.12, z0 - R, x1 + R, z1 + R]] as const) b.box(paint, ax, Y - 0.01, az, bx, Y + 0.012, bz, 'Y');
  for (const [ax, az, bx, bz] of [[x0 - g, z0 - g, x1 + g, z0 - g + 1.7], [x0 - g, z1 + g - 1.7, x1 + g, z1 + g], [x0 - g, z0 - g, x0 - g + 1.7, z1 + g], [x1 + g - 1.7, z0 - g, x1 + g, z1 + g]] as const) strip(stone, ax, az, bx, bz, 0.12);
}

