import type { MeshStandardMaterial as Mat } from 'three/webgpu';
import type { Construction } from './assemble.ts';
import type { Random } from '../../core/random.ts';
import { Claim } from '../../world/claims.ts';
import { front, Garden, type Plot, tileOr, type Trees } from './outside.ts';
import { fail } from '../../core/errors.ts';

type Area = [number, number, number, number];
export type Country = 'country' | 'woods' | 'desert' | 'tokyo' | 'city';
/** Is there ground already, from another generator or the game itself? Asked before anything is built. */
export function groundThere(g: Construction['g'], x: number, y: number, z: number): boolean { const V = g.cam.position.clone().set(x, y, z); for (const [a, b] of [[70, 0], [-70, 0], [0, 70], [0, -70], [45, 45]]) if (g.world.ray(V.clone().add({ x: a, y: 60, z: b } as never), V.clone().set(0, -1, 0), 200, { people: false, vehicles: 'block' })) return true; return false; }

/**
 * What lies round a place that stands by itself: ground to the horizon, woods, houses or tower blocks in the distance.
 * `inner` is the part the place itself has covered; `y` its ground. What it leaves open in there it names in `bare`, as high as `y` and with a floor of its own if
 * it likes; trees within its `reach`, thirty metres, count as its own if the game wants a number of `trees`. Everywhere else in `inner` the land lies 44 cm lower, so that it never shows through a floor, and nobody who steps down there gets out again.
 */
export function surround(c: Construction, kind: Country, inner: Area, y: number, r: Random, own = true, bare: readonly { at: Area; floor?: Mat }[] = [], trees: Trees | null = null, lawn?: string): void {
  const { b, look, g } = c, [x0, z0, x1, z1] = inner, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = 480, out = (x: number, z: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const floor = kind === 'desert' ? tileOr(look, 'sand_packed', { age: 0.7, tint: '#f0e2cc' }, '#a08a66') : kind === 'woods' ? tileOr(look, 'lawn_mown', { age: 1, tint: '#a8794a' }, '#4a4030') : kind === 'tokyo' || kind === 'city' ? tileOr(look, 'asphalt_cracked', { age: 0.8 }, '#4a4a48') : tileOr(look, 'lawn_mown', { age: 0.95, tint: lawn ?? '#dcc08c' }, '#5a6038');
  const flat = kind === 'tokyo' || kind === 'city', rise = (x: number, z: number) => { const d = out(x, z), f = Math.min(1, Math.max(0, d - 14) / 120); return y - (own ? 0.14 + (d < 1 ? 0.3 : 0) : 0) + (flat ? 0 : f * (1.6 * Math.sin(x * 0.021 + 1) * Math.sin(z * 0.017 + 2) + 0.7 * Math.sin(x * 0.06) * Math.sin(z * 0.053)) + Math.max(0, d - 170) * (kind === 'desert' ? 0.012 : 0.03)); };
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
    return;
  }
  const G = new Garden(g, look, r.fork('ring'), undefined, trees), n = kind === 'woods' ? 260 : 130;
  for (let i = 0; i < n; i++) { const a = r.range(0, 6.283), d = kind === 'woods' ? 9 + 150 * r.next() ** 1.4 : r.chance(0.3) ? r.range(34, 90) : r.range(90, 260), x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d); if (out(x, z) < 6) continue; const h = r.range(8, 15); G.apart = out(x, z) > (trees?.reach ?? 30); if (d > 80) { if (G.apart || (trees?.left ?? null) === null) G.distant(x, rise(x, z), z, h * 1.15); } else if (r.chance(kind === 'woods' ? 0.35 : 0.2)) G.fir(x, rise(x, z), z, h * 1.1); else G.tree(x, rise(x, z), z, h); }
  for (let i = 0; i < 260; i++) { const a = (i / 260) * 6.283 + r.bell(0.01), d = r.range(250, 330), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; G.distant(x, rise(x, z) - 0.5, z, r.range(11, 17)); }
  if (kind === 'woods') for (let i = 0; i < 120; i++) { const a = r.range(0, 6.283), d = r.range(5, 60), x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d); G.shrub(x, rise(x, z), z, r.range(0.6, 1.5)); }
  G.fill(c, wide(rise)); c.zone('outside').add(G.commit(c.solids));
}
