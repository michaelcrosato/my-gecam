import { cellOf } from 'gecam/place/buildings/look.ts';
import { surround } from 'gecam/place/buildings/surround.ts';
import { type Kit, letters, type Mat, type Rect, type XZ } from './kit.ts';

/** The asphalt of the lot, what is painted on it and what has dripped onto it, the wall round it, and the world beyond. */

type R4 = readonly [number, number, number, number];
export const LOT: R4 = [-72, -58, 72, 56];
/** Soft random hills between 0 and 1, the same everywhere on the lot: patches of asphalt run on from one set into the next. */
export function drift(x: number, z: number, wide: number, n = 0): number {
  const X = x / wide + n * 17.3, Z = z / wide - n * 9.1, i = Math.floor(X), j = Math.floor(Z), f = (t: number) => t * t * (3 - 2 * t), u = f(X - i), v = f(Z - j), h = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453; return s - Math.floor(s); };
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
/** How light the asphalt is at a place: old repairs, wet years, the lanes where carts and trucks go. */
export const tone = (x: number, z: number): number => 0.86 + 0.2 * drift(x, z, 9) + 0.12 * drift(x, z, 2.6, 1) - 0.1 * drift(x, z, 23, 2);
/** Asphalt over a rectangle, solid, in pieces of at most thirty metres. */
export function asphalt(k: Kit, x0: number, z0: number, x1: number, z1: number, y = 0, o: { m?: Mat; surface?: string; k?: number } = {}): void {
  const m = o.m ?? k.look.tile('asphalt_cracked', { tint: '#fff7ea', age: 0.6 }), nx = Math.max(1, Math.ceil((x1 - x0) / 30)), nz = Math.max(1, Math.ceil((z1 - z0) / 30));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.floor(m, x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * (j + 1)) / nz, y, { shade: (x, z) => tone(x, z) * (o.k ?? 1), surface: o.surface ?? 'asphalt', step: 0.8 });
}
/** A stain lying on the ground: 0 water, 1 mould, 3 mud, 4 soot, 5 water, 6 scuffs, 8 splashes. */
export function stain(k: Kit, x: number, z: number, kind: number, w: number, dark = 0.4, y = 0.004): void { k.b.at(x, k.y + y, z, k.r.range(0, 360), () => k.b.tinted([dark * 0.66, dark * 0.78, dark * 1.05], () => k.b.lying(k.look.marks('sheet_stains'), 0, 0, 0, w, w * k.r.range(0.7, 1.1), cellOf(kind, 3, 3, 0.03)))); }
/** Where cars and trucks stand it has dripped for years. */
export function oil(k: Kit, x: number, z: number, n = 3, spread = 0.7): void { for (let i = 0; i < n; i++) stain(k, x + k.r.bell(spread), z + k.r.bell(spread), k.r.pick([5, 0, 8]), k.r.range(0.4, 1.1), 0.24, 0.004 + i * 0.0006); }
/** A line of road paint, worn where wheels cross it. */
export function line(k: Kit, x0: number, z0: number, x1: number, z1: number, w = 0.1, c = '#d8d2c0', y = 0.005): void { const m = k.look.paint(c, { rough: 0.8, age: 0.95 }), L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.5)), dx = (x1 - x0) / L, dz = (z1 - z0) / L; for (let i = 0; i < n; i++) { const a = (L * i) / n, b = (L * (i + 1)) / n, X = -dz * w * 0.5, Z = dx * w * 0.5, P = (d: number, s: number): [number, number, number] => [x0 + dx * d + X * s, k.y + y, z0 + dz * d + Z * s], t = k.r.range(0.7, 1); k.b.quad(m, [P(a, 1), P(b, 1), P(b, -1), P(a, -1)], [[0, 0], [1, 0], [1, 1], [0, 1]], [t, t, t, t]); } }
/** Words on the road, read by whoever comes along `facing`. */
export function roadWords(k: Kit, text: string, x: number, z: number, facing: number, w: number, h: number, c = '#ddd6c2'): void { const { m, r } = k.painter.paint(w, h, (p, W, H) => { letters(p, text, W / 2, H / 2, H * 0.9, c, { face: 'network', wide: W * 0.96 }); p.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { p.fillStyle = `rgba(0,0,0,${k.r.range(0.2, 0.9)})`; const a = k.r.range(0, W), b = k.r.range(0, H); p.fillRect(a, b, k.r.range(0.5, 5), k.r.range(0.3, 1.8)); } p.globalCompositeOperation = 'source-over'; }, { cut: true, dense: 60 }); k.b.at(x, k.y + 0.006, z, facing, () => k.b.lying(m, 0, 0, 0, w, h, r)); }
/** A square of newer asphalt where somebody has dug. */
export function repair(k: Kit, x: number, z: number, w: number, d: number, turn = 0): void { const m = k.look.tile('asphalt_clean', { tint: '#8d8a86', age: 0.4 }); k.b.at(x, k.y + 0.004, z, turn, () => k.b.box(m, -w / 2, -0.01, -d / 2, w / 2, 0, d / 2, 'Y')); k.b.at(x, k.y + 0.0046, z, turn, () => { const t = k.paint('#17171a', { rough: 0.5 }); for (const s of [-1, 1]) { k.b.box(t, -w / 2, -0.01, s * d / 2 - 0.03, w / 2, 0, s * d / 2 + 0.03, 'Y'); k.b.box(t, s * w / 2 - 0.03, -0.01, -d / 2, s * w / 2 + 0.03, 0, d / 2, 'Y'); } }); }
/** Leaves, scraps and a cup in the corners where the wind leaves them. */
export function scraps(k: Kit, from: XZ, to: XZ, n: number): void { const { b, t, r } = k; for (let i = 0; i < n; i++) { const x = r.range(from[0], to[0]), z = r.range(from[1], to[1]), q = r.int(0, 5); b.at(x, k.y, z, r.range(0, 360), () => { if (q < 2) b.lying(t.sheet, 0, 0.004, 0, 0.21, 0.29, cellOf(r.int(0, 3), 12, 6, 0.02).map((v, j) => (j % 2 ? 0.5 + v / 2 : v)) as unknown as Rect); else if (q < 5) t.dye(r.pick(['#d8d2c4', '#b8b0a0', '#a08a64', '#c9b48a']), (m) => b.sheet(m, 3, 3, (u, w) => [(u - 0.5) * 0.16, 0.008 + 0.018 * Math.abs(Math.sin(u * 5 + w * 3 + i)), (0.5 - w) * 0.14]), true); else t.dye('#e9e4d8', (m) => b.bar(m, [[-0.045, 0.036, 0], [0.05, 0.03, 0]], 0.034, 8)); }); } }

/** Everything between the sets. `cut` takes holes out of a rectangle; `all`: the whole lot is built, else a piece of ground round what is there; `wide`: a set that stands about everywhere needs all of it even so. */
export function* ground(k: Kit, all: boolean, holes: readonly R4[], cut: (r: R4, holes: readonly R4[]) => [number, number, number, number][], wide = all): Generator<void, R4, void> {
  const M = 26, box: R4 = wide ? LOT : [Math.min(...holes.map((h) => h[0])) - M, Math.min(...holes.map((h) => h[1])) - M, Math.max(...holes.map((h) => h[2])) + M, Math.max(...holes.map((h) => h[3])) + M];
  for (const [x0, z0, x1, z1] of cut(box, holes)) asphalt(k, x0, z0, x1, z1); yield;
  if (!all) { yield* k.flush(); yield* k.draw(); return box; }
  // The public road runs along the whole south wall, with a verge; the gate has its own piece of it.
  for (const [x0, x1] of [[-73, -62], [-36, 73]] as const) { asphalt(k, x0, 62.4, x1, 75, 0, { k: 0.86 }); for (const z of [68.7, 68.95]) line(k, x0, z, x1, z, 0.12, '#cfa93a'); } const verge = k.look.lawn(0.6); for (const [x0, x1] of [[-73, -62], [-36, 21.4], [30.6, 73]] as const) k.floor(verge, x0, 56, x1, 62.4, 0.02, { surface: 'grass', shade: (x, z) => 0.8 + 0.25 * drift(x, z, 3) }); asphalt(k, 21.4, 56, 30.6, 62.4);
  const { r } = k;
  // The avenue and Duck Road: a line down the middle, stop lines, words for drivers, and years of patches.
  for (let z = -10; z < 40; z += 4.5) if (Math.abs(z - 8) > 5.5) line(k, -44, z, -44, z + 2.4, 0.11, '#cfa93a'); for (let x = -37; x < 20; x += 4.5) line(k, x, -18.5, x + 2.4, -18.5, 0.11, '#cfa93a'); for (let x = 33; x < 70; x += 4.5) line(k, x, -18.5, x + 2.4, -18.5, 0.11, '#cfa93a');
  line(k, -43.6, -12.6, -40.2, -12.6, 0.4); roadWords(k, 'SLOW', -42, 26, 0, 2.6, 3.2); roadWords(k, '5 MPH', -46, 20, 180, 2.6, 3.2); roadWords(k, 'QUIET', -20, -16.2, 90, 3, 2.2); roadWords(k, 'KEEP CLEAR', 7, -21.4, 0, 6, 1.1); roadWords(k, 'KEEP CLEAR', -10.5, -21.4, 0, 6, 1.1);
  for (const [x, z, w, d, a] of [[-45.6, 33, 1.6, 5.2, 0], [-41.8, 3, 2.4, 2.1, 0], [-30, -20, 4.8, 1.3, 0], [-6, -16.2, 1.4, 1.4, 0], [14.6, -20.8, 6.2, 1.1, 0], [-46.4, -30, 1.2, 7, 0], [44, -16, 3.2, 1.2, 0], [61, -20.5, 1.8, 1.8, 0]] as const) repair(k, x, z, w, d, a);
  for (const [x, z] of [[-44.6, 30.5], [-42.2, 13.4], [-43, -7], [-25, -17], [4, -19.4], [-46, -36], [38, -17.5], [58, -18.6]] as const) k.many('manhole_cover', [[x, z, r.range(0, 360), -0.045]], { solid: false });
  for (let i = 0; i < 46; i++) { const a = r.chance(0.45), x = a ? r.range(-47.5, -40.5) : r.range(-39, 71), z = a ? r.range(-50, 39) : r.range(-22.5, -14.5); stain(k, x, z, r.pick([0, 5, 8, 3, 6]), r.range(0.5, 2.2), r.range(0.3, 0.7)); }
  yield* k.flush(); yield* wall(k, r); yield* k.flush(); yield* k.draw(); return [LOT[0] - 1, LOT[1] - 1, LOT[2] + 1, 75];
}

/** The wall round the lot: plaster on blocks, a red band at the foot, tiles on top. Open at the gate. Whatever hides behind it is none of the visitor's business. */
function* wall(k: Kit, r: Kit['r']): Generator<void, void, void> {
  const [X0, Z0, X1, Z1] = LOT, H = 3.1, T = 0.12, m = k.look.tile('stucco_white', { tint: '#e2d3b2', age: 0.75 }), band = k.look.tile('stucco_white', { tint: '#8f4733', age: 0.7 }), cap = k.look.tile('roof_clay', { tint: '#c98a6a', age: 0.8 });
  const run = (x0: number, z0: number, x1: number, z1: number): void => { const along = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 6)); for (let i = 0; i < n; i++) { const a = (L * i) / n, b = (L * (i + 1)) / n, s = r.range(0.9, 1.04); const bx = (mm: Mat, y0: number, y1: number, t: number, f: string): void => { if (along) k.b.box(mm, x0 + a, y0, z0 - t, x0 + b, y1, z0 + t, f, undefined, s); else k.b.box(mm, x0 - t, y0, z0 + a, x0 + t, y1, z0 + b, f, undefined, s); }; bx(m, 0.7, H, T, along ? 'zZ' : 'xX'); bx(band, -0.1, 0.7, T + 0.015, along ? 'zZY' : 'xXY'); bx(cap, H, H + 0.07, T + 0.08, 'xXyYzZ'); if (along) k.b.box(m, x0 + a - 0.2, 0, z0 - T - 0.07, x0 + a + 0.2, H + 0.02, z0 + T + 0.07, 'xXzZ', undefined, s * 0.97); else k.b.box(m, x0 - T - 0.07, 0, z0 + a - 0.2, x0 + T + 0.07, H + 0.02, z0 + a + 0.2, 'xXzZ', undefined, s * 0.97); } if (along) k.solids.box('concrete', x0, -0.3, z0 - T, x1, H, z0 + T); else k.solids.box('concrete', x0 - T, -0.3, z0, x0 + T, H, z1); };
  run(X0, Z1, -49.6, Z1); run(-38.4, Z1, 15, Z1); run(37, Z1, X1, Z1); run(X0, Z0, X1, Z0); run(X0, Z0, X0, Z1); run(X1, Z0, X1, Z1); yield;
  k.sign(22, 1.5, -11, 1.2, Z1 + 0.13, 180, (p, W, H2) => letters(p, 'CANVASBACK PICTURES', W / 2, H2 / 2, H2 * 0.94, '#7a2f1d', { face: 'network', wide: W * 0.97, space: 14 }), { cut: true, dense: 44 });
}

/** What one sees over the wall: meadows and woods in autumn, from the edge of what has been built to the horizon. */
export function* beyond(k: Kit, inner: R4): Generator<void, void, void> {
  const zone = (): typeof k.root => k.root; surround({ b: k.b, look: k.look, g: k.g, root: k.root, solids: k.solids, zone, night: k.g.sky.night, ground: false } as never, 'country', [...inner], 0, k.r.fork('far'), true, [], null, '#cf9a66'); yield; yield* k.flush(); yield* k.draw();
}
