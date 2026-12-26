import { Random } from '../../core/random.ts';
import type { Look } from './flora.ts';
import { noise2, smooth } from './noise.ts';
import { add, cross3, dot3, Mold, side, spin, sub, unit, type V3 } from './mold.ts';
import { BARK, card, girth, type Layers, tube } from './trees.ts';

/** Cells of the sheet of single leaves: first cell and how many. */
export const LEAVES: Record<string, [number, number]> = { oak: [0, 8], maple: [8, 4], beech: [12, 12], oak_dry: [24, 8], beech_dry: [32, 8], maple_yellow: [40, 8], maple_fall: [48, 8], redoak: [56, 8] };

/** How far a fern is in its year: green, going yellow from outside, or brown and fallen over. */
export type FernState = 'fresh' | 'turning' | 'dead';
/** A fern: fronds in a funnel that arch over and hang; dead ones have sunk to the ground. The far level is the same plant frond by frond, only less smoothly bent. */
export function fern(seed: number, layer: Layers, level: 0 | 1, state: FernState = 'fresh'): Look {
  const g = new Random(seed * 31 + 5), o = new Mold(), n = state === 'dead' ? 7 : 9, l = layer('fern'), start = g.range(0, 6.28);
  for (let i = 0; i < n; i++) {
    // Two of three stand round the outside, the last ones are the young inner fronds, steeper and smaller.
    const inner = i >= n - 3, az = start + (inner ? (i * 2 * Math.PI) / 3 : (i * 2 * Math.PI) / (n - 3)) + g.range(-0.35, 0.35), luck = g.next(), rise = g.next(), long = g.range(0.72, 1.02) * (inner ? 0.82 : 1), shade = g.range(0.78, 1.08), twist = g.range(-0.22, 0.22);
    const down = state === 'dead' ? !(inner && luck < 0.35) : state === 'turning' && !inner && luck < 0.3, up = down ? 0.03 + 0.17 * rise : (inner ? 0.95 : 0.55) + 0.4 * rise, tile = state === 'dead' || down ? 3 : state === 'turning' ? (inner && luck < 0.5 ? 0 : 2) : luck < 0.07 ? 2 : luck < 0.55 ? 0 : 1;
    card(o, { at: [Math.cos(az) * 0.03, down ? 0.015 : -0.03, Math.sin(az) * 0.03], dir: unit([Math.cos(az) * Math.cos(up), Math.sin(up), Math.sin(az) * Math.cos(up)]), across: unit([-Math.sin(az), twist, Math.cos(az)]), size: long, tile }, l, level ? 3 : 6, 0.25, [0, -0.6, 0], down ? 0.04 : 0.18, shade, 0.02, down ? 0.02 + 0.1 * luck : 0.42 + 0.3 * luck, 0.62);
  }
  return { leaf: o };
}

/** A tuft of grass or a low bush: crossed pictures of the real thing, leaning apart. */
export function tuft(sheet: string, seed: number, layer: Layers, o: { size?: number; count?: number; spread?: number; planes?: number; sway?: number } = {}): Look {
  const g = new Random(seed * 17 + 3), m = new Mold(), l = layer(sheet), size = o.size ?? 0.6, planes = o.planes ?? 3;
  for (let c = 0; c < (o.count ?? 1); c++) {
    const a0 = g.range(0, 6.28), rr = Math.sqrt(g.next()) * (o.spread ?? 0), at: V3 = [Math.cos(a0) * rr, -0.02, Math.sin(a0) * rr], k = size * g.range(0.7, 1.2), az = g.range(0, 3.14);
    for (let p = 0; p < planes; p++) { const a = az + (p * Math.PI) / planes + g.range(-0.2, 0.2), out = g.range(-0.22, 0.22); card(m, { at, dir: unit([-Math.sin(a) * out, 1, Math.cos(a) * out]), across: [Math.cos(a), 0, Math.sin(a)], size: k * g.range(0.85, 1.1), tile: g.int(0, 3) }, l, 1, 0.75, [at[0], -0.5, at[2]], (o.sway ?? 0.3) * 0.4, g.range(0.8, 1.05), 0.06); }
  }
  return { leaf: m };
}

/** Mown grass, blade by blade: bent strips of two pieces. The picture only lends its colour, a spot inside a green leaf. */
export function blades(seed: number, layer: Layers, o: { count: number; tall: number; wide: number; spread: number }): Look {
  const g = new Random(seed * 41 + 13), m = new Mold(), l = layer('leaf_atlas');
  for (let i = 0; i < o.count; i++) {
    const a = g.range(0, 6.28), r = Math.sqrt(g.next()) * o.spread, x = Math.cos(a) * r, z = Math.sin(a) * r, h = o.tall * g.range(0.45, 1.15), w = o.wide * g.range(0.7, 1.25) * 0.5, b = g.range(0, 6.28), D = [Math.cos(b), Math.sin(b)], lean = g.range(0.15, 0.85), cell = 12 + g.int(0, 11), u = ((cell % 8) + g.range(0.42, 0.58)) / 8, v = (Math.floor(cell / 8) + g.range(0.42, 0.58)) / 8, N = unit([D[0] * 0.35, 1, D[1] * 0.35]), shade = g.range(0.72, 1.25), sway = 0.02 * g.next(), n = m.count;
    for (const [e, y, s, dim] of [[-1, 0, 1, 0.45], [1, 0, 1, 0.45], [-1, 0.55, 0.85, 0.9], [1, 0.55, 0.85, 0.9], [0, 0.95, 0, 1.15]]) { const f = h * lean * y * y; m.vert(x + D[0] * f - D[1] * w * s * e, h * y - 0.006, z + D[1] * f + D[0] * w * s * e, N[0], N[1], N[2], u, v, sway * y, i * 0.37, shade * dim, l); }
    m.quad(n, n + 1, n + 3, n + 2); m.tri(n + 2, n + 3, n + 4);
  }
  return { leaf: m };
}

/** Fallen leaves that really lie on each other: single leaves, curled and tilted, over a patch about 1.8 m wide. With `against` they lie as the wind heaps them up on one side (+X) of a trunk so thick, which stands in the middle. */
export function litter(kinds: readonly string[], seed: number, layer: Layers, count: number, big = 1, against = 0): Look {
  const g = new Random(seed * 101 + 7), o = new Mold(), l = layer('leaf_atlas'), top = against ? g.range(0.1, 0.17) : 0;
  for (let i = 0; i < count; i++) {
    const [first, n] = LEAVES[g.pick(kinds)], cell = first + g.int(0, n - 1), u = (cell % 8) / 8, v = Math.floor(cell / 8) / 8, away = g.next(), a = against ? g.bell(0.75) : g.range(0, 6.28), wide = 0.44 * Math.max(0.35, Math.cos(a * 0.8)), r = against ? against * 1.28 + away ** 1.3 * wide : Math.sqrt(away) * 0.95, s = g.range(0.055, 0.125) * big;
    const slope = against ? Math.max(0, Math.cos(a * 0.8)) * top * 1.7 * (1 - away) ** 0.7 / 0.44 : 0, tilt = Math.abs(g.bell(0.32)), y = 0.004 + g.next() ** 2 * 0.028 + tilt * s * 0.3 + (against ? Math.max(0, Math.cos(a * 0.8)) * top * (1 - away ** 1.3) ** 1.7 : 0);
    const turn = g.range(0, 6.28), axis: V3 = [Math.cos(turn), 0, Math.sin(turn)], X = spin([Math.cos(turn + 1.1), 0, Math.sin(turn + 1.1)], axis, tilt), Z = spin([-Math.sin(turn + 1.1), 0, Math.cos(turn + 1.1)], axis, tilt), N = unit(cross3(Z, X)), at: V3 = [Math.cos(a) * r, y, Math.sin(a) * r], curl = g.range(-0.25, 0.4) * s, b = o.count, shade = g.range(0.6, 1.1), e = 0.002;
    if (slope) for (const q of [X, Z, N]) { const [x, y, z] = q, k = 1 / Math.hypot(1, slope), h = slope * k, c = Math.cos(a), e = Math.sin(a), f = x * c + z * e, w = z * c - x * e, F = f * k + y * h; q[1] = y * k - f * h; q[0] = F * c - w * e; q[2] = F * e + w * c; } // it follows the heap's side down
    if (N[1] < 0) { N[0] = -N[0]; N[1] = -N[1]; N[2] = -N[2]; }
    for (const [i2, j2] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]] as const) { const p = add(add(add(at, X, (i2 - 0.5) * s), Z, (j2 - 0.5) * s), N, i2 === 0.5 ? 0 : curl), q = unit(add(N, X, (i2 - 0.5) * -curl * 3 / s)); o.vert(p[0], Math.max(0.001, p[1]), p[2], q[0], q[1], q[2], u + e + (0.125 - 2 * e) * i2, v + e + (0.125 - 2 * e) * j2, 0, g.next(), shade, l); }
    o.quad(b, b + 1, b + 4, b + 3); o.quad(b + 1, b + 2, b + 5, b + 4);
  }
  return { leaf: o };
}

/** Sticks that came down in the last storms. */
export function sticks(seed: number, bark: Layers, count: number, id = 'bark_dark', long = 1): Look {
  const g = new Random(seed * 53 + 11), o = new Mold(), l = bark(id);
  for (let i = 0; i < count; i++) {
    const a = g.range(0, 6.28), rr = Math.sqrt(g.next()) * 0.9, L = g.range(0.12, 0.3 + 0.6 * g.next()) * long, d0 = g.range(0, 6.28), r = 0.0022 + L * g.range(0.004, 0.011), at: V3 = [Math.cos(a) * rr, r + g.next() * 0.02, Math.sin(a) * rr], p: V3[] = [at];
    let d: V3 = unit([Math.cos(d0), g.range(-0.02, 0.09), Math.sin(d0)]);
    for (let k = 0; k < 4; k++) { d = unit([d[0] + g.range(-0.2, 0.2), d[1] * 0.6 + g.range(-0.05, 0.05), d[2] + g.range(-0.2, 0.2)]); const q = add(p[k], d, L / 4); q[1] = Math.max(r * 0.8, q[1]); p.push(q); }
    tube(o, { p, r: [r, r, r * 0.9, r * 0.75, r * 0.4], level: 5 }, 3, 4, 1e6, BARK[id], l, seed + i);
    if (L > 0.35) for (let k = 0; k < 2; k++) { const q = p[g.int(1, 3)], e = unit(add(d, side(d), g.chance(0.5) ? 0.9 : -0.9)); tube(o, { p: [q, add(q, [e[0], Math.abs(e[1]) * 0.3, e[2]], L * g.range(0.15, 0.4))], r: [r * 0.5, r * 0.25], level: 5 }, 3, 1, 1e6, BARK[id], l, seed + i); }
  }
  return { bark: o };
}

/** Marks a corner as bare wood, for the bark's material: rings and rays round uv (0.5, 0.5) where it was sawn, fibres where it tore. */
export const WOOD = -1, TORN = -2;
/**
 * Closes a trunk. Sawn: a flat face with its rings, a little aslant. Torn: wood parts along its fibres, so on one side a slab stands up to `high` with a ragged
 * edge, and the break runs down from it to the other side; never a level ring, never a lone spike. `slim`: the simple shape for light, inside of all that.
 */
function broken(o: Mold, at: V3, axis: V3, r: number, layer: number, from: Random, high: number, n = 10, sawn = false, bulge: (a: number) => number = () => 0, slim = false): void {
  const g = new Random(Math.floor(from.next() * 1e9)), x = side(axis), y = cross3(axis, x), slant = g.range(-0.12, 0.12), out = (i: number): V3 => { const a = ((i % n) / n) * 6.2832; return add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a)); }, wide = (i: number): number => 1 + bulge(((i % n) / n) * 6.2832);
  const put = (i: number, q: number, up: number, N: V3): number => { const a = ((i % n) / n) * 6.2832, p = add(add(at, out(i), q * wide(i) * r), axis, up); return o.vert(p[0], p[1], p[2], N[0], N[1], N[2], 0.5 + 0.5 * q * Math.cos(a), 0.5 + 0.5 * q * Math.sin(a), sawn ? WOOD : TORN, 0, 1, layer); }, each = <T>(f: (i: number) => T): T[] => Array.from({ length: n + 1 }, (_, i) => f(i));
  const lee = g.range(0, 6.28), steep = g.range(1.2, 2.4), top: number[] = [];
  if (sawn) for (let i = 0; i < n; i++) top.push(slant * r * Math.cos((i / n) * 6.2832) - (slim ? 0.012 : 0));
  while (top.length < n) { const m = g.int(1, Math.round(n / 6)), t = g.range(0.5, 1), fall = g.range(-0.45, 0.45); for (let k = 0; k < m; k++) { const w = (0.5 + 0.5 * Math.cos((top.length / n) * 6.2832 - lee)) ** steep, h = high * ((0.06 + w) * Math.max(0.2, t + fall * (k / m - 0.4)) * (1 - 0.3 * g.next() ** 2) + 0.07 * g.next()); if (top.length < n) top.push(h); } }
  const mean = top.reduce((a, b) => a + b) / n, rough = top.map(() => 0.3 * g.next() * mean), reps = Math.max(1, Math.round((6.283 * r) / 0.8));
  // Outside they wear their bark still, up to the very edge. It begins a little lower, inside the trunk, so that no seam shows.
  const wear = (): void => { const bark = each((i) => [-0.05, top[i % n]].map((up) => { const c = out(i), p = add(add(at, c, r * wide(i) * (up === -0.05 ? 0.97 : 1.004)), axis, up); return o.vert(p[0], p[1], p[2], c[0], c[1], c[2], (i / n) * reps, up / 0.8, 0, 0, 1, layer); })); for (let i = 0; i < n; i++) o.quad(bark[i][0], bark[i + 1][0], bark[i + 1][1], bark[i][1]); };
  if (slim) { // a third of the corners, each no higher than the lowest splinter round it
    const m = Math.ceil(n / 3), at3 = Array.from({ length: m }, (_, k) => k * 3), low = at3.map((i) => Math.min(...[-2, -1, 0, 1, 2].map((d) => top[(i + d + n) % n]))), foot = at3.map((i) => put(i, SLIM, -0.05, out(i))), rim = at3.map((i, k) => put(i, 0.86, low[k] * (sawn ? 1 : 0.6) - 0.008, out(i))), heart = at3.map((i, k) => put(i, 0.42, low[k] * (sawn ? 0.45 : 0.14) - 0.008, axis)), mid = put(0, 0, sawn ? -0.012 : -0.008, axis);
    for (let k = 0; k < m; k++) { const q = (k + 1) % m; o.quad(foot[k], foot[q], rim[q], rim[k]); o.quad(rim[k], rim[q], heart[q], heart[k]); o.tri(mid, heart[k], heart[q]); }
    return;
  }
  if (sawn) { const mid = put(0, 0, 0, axis), rim = each((i) => put(i, 1.004, top[i % n], axis)); for (let i = 0; i < n; i++) o.tri(mid, rim[i], rim[i + 1]); wear(); return; }
  const ring = (q: number, f: number, tilt: number): number[] => each((i) => put(i, q, top[i % n] * f + (q < 1 ? rough[i % n] : 0), unit(add(axis, out(i), tilt)))), mid = put(0, 0, mean * 0.16, axis), rim = ring(1, 1, -1.1), wall = ring(0.8, 0.62, -1.1), heart = ring(0.42, 0.26, -0.6);
  for (let i = 0; i < n; i++) { o.tri(mid, heart[i], heart[i + 1]); o.quad(heart[i], wall[i], wall[i + 1], heart[i + 1]); o.quad(wall[i], rim[i], rim[i + 1], wall[i + 1]); }
  // Splinters stand in the middle of it, too.
  for (let k = 0; k < 5; k++) { const i = g.int(0, n - 1), q = g.range(0.25, 0.7), h = top[i], foot = h * (q < 0.42 ? 0.2 : 0.2 + 1.1 * (q - 0.42)), to = foot + high * g.range(0.08, 0.3) + 0.4 * (h - foot), c = [0, 1, 2].map((m) => { const N = out(((m + g.next()) * n) / 3), a = o.count; for (const [w, up] of [[0.13, foot - 0.03], [0.02, to]]) { const p = add(add(add(at, out(i), q * r), N, w * r), axis, up); o.vert(p[0], p[1], p[2], N[0], N[1], N[2], 0.5 + 0.4 * q * Math.cos(m * 2 + k), 0.5 + 0.4 * q * Math.sin(m * 2 + k), TORN, 0, 1, layer); } return a; }); for (const m of [0, 1, 2]) o.quad(c[m], c[(m + 1) % 3], c[(m + 1) % 3] + 1, c[m] + 1); }
  wear();
}
/** Level 1 is what light and bodies meet of dead wood: slimmer than what is drawn, with its rings on the same points, so that no bark lies in its own shadow. */
const SLIM = 0.78;
/** The same line, ending 5 cm sooner: the simple shape's own end closes it. */
const short = (p: V3[], both = false): V3[] => p.map((q, i) => { const to = i === p.length - 1 ? p[i - 1] : both && !i ? p[1] : null; return to ? add(q, unit(sub(to, q)), 0.05) : q; });
export function log(seed: number, bark: Layers, level: 0 | 1, id = 'bark_moss'): { look: Look; length: number; radius: number } {
  const g = new Random(seed * 71 + 1), o = new Mold(), L = g.range(2.2, 7.5), R = g.range(0.1, 0.27), l = bark(id), p: V3[] = [], n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n; p.push([(t - 0.5) * L, R * 0.72 + 0.03 * Math.sin(t * 5 + seed), 0.09 * Math.sin(t * 4 + seed * 2)]); }
  const r = p.map((_, i) => R * (1 - 0.4 * (i / n)) * (1 + 0.05 * Math.sin(i * 2.1 + seed)));
  const k = level ? SLIM : 1; tube(o, { p: level ? short(p, true) : p, r: r.map((v) => v * k), level: 1 }, level ? 7 : 14, level ? n : 2 * n, 1e6, BARK[id], l, seed, 0, 1);
  const cut = g.chance(0.45); broken(o, p[0], unit(sub(p[0], p[1])), r[0], l, g, r[0] * 1.3, 14, cut, undefined, !!level); broken(o, p[n], unit(sub(p[n], p[n - 1])), r[n], l, g, r[n] * 2.4, 14, false, undefined, !!level);
  if (!level) for (let q = 0; q < 5; q++) { const i = g.int(1, n - 1), a = g.range(0.2, 2.9), d = unit([g.range(-0.4, 0.7), Math.sin(a), Math.cos(a)]), s = g.range(0.1, 0.7); tube(o, { p: [add(p[i], d, r[i] * 0.7), add(p[i], d, r[i] + s * 0.5), add(add(p[i], d, r[i] + s), [0.1, 0.05, 0], s)], r: [0.022, 0.017, 0.008], level: 2 }, 5, 2, 1e6, BARK[id], l, seed + q); }
  // Longer ones it broke when it fell; damp and dark where it lies on the ground, bark in some places and pale bare wood in others: no plank.
  if (!level) {
    for (let q = 0; q < 7; q++) { const i = g.int(2, n - 1), a = g.range(0.1, 3.04), d = unit([g.range(0.1, 0.9), Math.sin(a) * 0.9, Math.cos(a)]), s = g.range(0.35, 1.25), knee = add(add(p[i], d, r[i] + s * 0.45), [0, 0.06, 0], s), w = g.range(0.013, 0.026); tube(o, { p: [add(p[i], d, r[i] * 0.7), knee, add(knee, unit([d[0] + g.range(-0.3, 0.3), d[1] - 0.35, d[2]]), s * 0.5)], r: [w, w * 0.7, w * 0.25], level: 2 }, 4, 2, 1e6, BARK[id], l, seed + 9 + q); }
    for (let i = 0; i < o.count; i++) { const [x, y, z] = o.position.slice(i * 3, i * 3 + 3), patch = noise2(x * 1.3 + seed * 5, z * 2.2 + y * 1.7), fine = noise2(x * 5.1 - seed, y * 6.3 + z * 4); o.extra[i * 4 + 2] *= (0.34 + 0.66 * smooth(0.02, R * 1.35, y + 0.05 * fine)) * (0.82 + 0.34 * patch + 0.14 * fine + 0.3 * smooth(0.28, 0.5, patch)); }
  }
  return { look: { bark: o }, length: L, radius: R };
}
/** What is left of a tree: sawn off low, or broken off higher up. It stands on its roots, leans a little, and is as straight as the tree was. */
export function stump(seed: number, bark: Layers, level: 0 | 1, id = 'bark_moss'): { look: Look; height: number; radius: number } {
  const g = new Random(seed * 37 + 9), o = new Mold(), tall = g.chance(0.35), H = tall ? g.range(1.1, 3) : g.range(0.28, 0.7), R = g.range(0.15, 0.3), l = bark(id), n = 6, p: V3[] = [], lx = g.range(-0.07, 0.07), lz = g.range(-0.07, 0.07), sawn = !tall && g.chance(0.7);
  for (let i = 0; i <= n; i++) { const y = (H * i) / n; p.push([lx * y + 0.02 * H * Math.sin((i / n) * 2 + seed), y, lz * y + 0.02 * H * Math.cos((i / n) * 2 + seed)]); }
  const k = level ? SLIM : 1; tube(o, { p: level ? short(p) : p, r: p.map((_, i) => R * k * (1 - 0.1 * (i / n))), level: 0 }, level ? 9 : 20, level ? n : 10, 1e6, BARK[id], l, seed, level ? 0.7 : 1.1);
  broken(o, p[n], unit(sub(p[n], p[n - 1])), R * 0.9, l, g, R * (tall ? g.range(2.2, 4.4) : 0.8), 30, sawn, (a) => girth(a, seed, H, 1.1) - 1, !!level);
  return { look: { bark: o }, height: H, radius: R };
}
/** A dead standing trunk with a broken top and a few stubs. */
export function snag(seed: number, bark: Layers, level: 0 | 1, id = 'bark_dark'): { look: Look; height: number; radius: number } {
  const g = new Random(seed * 43 + 2), o = new Mold(), H = g.range(4, 10), R = g.range(0.09, 0.2), l = bark(id), n = 10, p: V3[] = [], lx = g.range(-0.12, 0.12), lz = g.range(-0.12, 0.12);
  for (let i = 0; i <= n; i++) p.push([lx * (H * i) / n + 0.08 * Math.sin(i * 0.7 + seed), (H * i) / n, (lz * (H * i)) / n + 0.08 * Math.cos(i * 0.6)]);
  const r = p.map((_, i) => R * (1 - 0.5 * (i / n)));
  const k = level ? SLIM : 1; tube(o, { p: level ? short(p) : p, r: r.map((v) => v * k), level: 0 }, level ? 6 : 12, level ? n : 16, H * 3, BARK[id], l, seed, level ? 0.4 : 0.6);
  broken(o, p[n], unit(sub(p[n], p[n - 1])), r[n], l, g, r[n] * g.range(2.4, 5), 14, false, (a) => girth(a, seed, H, 0.6) - 1, !!level);
  for (let m = 0; m < (level ? 4 : 11); m++) { const i = g.int(2, n - 1), a = g.range(0, 6.28), L = g.range(0.2, 1.1), d = unit([Math.cos(a), g.range(-0.4, 0.3), Math.sin(a)]), q = add(p[i], d, L * 0.5), e = add(q, unit([d[0], d[1] - 0.25, d[2]]), L * 0.5); tube(o, { p: [p[i], q, e], r: [0.016 * k, 0.011 * k, 0.004 * k], level: 2 }, 3, 2, H * 3, BARK[id], l, seed); }
  return { look: { bark: o }, height: H, radius: R };
}

/** A weathered boulder: a ball cut by planes and rounded by noise. uv is not used: its material wraps pictures round it. */
export function rock(seed: number, layer: number, detail: number, flat = 0.62, inside = false): Mold {
  const g = new Random(seed * 97 + 21), o = new Mold(), t = (1 + Math.sqrt(5)) / 2, V: V3[] = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(unit);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) { const mid = new Map<string, number>(), m = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`; let i = mid.get(k); if (i === undefined) { i = V.length; V.push(unit(add(V[a], V[b]))); mid.set(k, i); } return i; }; F = F.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  const cuts = [...Array(9)].map(() => ({ n: unit([g.range(-1, 1), g.range(-0.06, 1), g.range(-1, 1)]) as V3, d: g.range(0.62, 0.92) })), s: V3 = [g.range(0.75, 1.25), flat * g.range(0.8, 1.2), g.range(0.75, 1.1)], z = seed * 3.1;
  const at = (v: V3): V3 => { let r = 1; for (const c of cuts) { const k = v[0] * c.n[0] + v[1] * c.n[1] + v[2] * c.n[2]; if (k > 0.05) r = Math.min(r, c.d / k); } r *= 1 + 0.07 * noise2(v[0] * 2.7 + z, v[1] * 2.7 + v[2] * 1.9) + 0.03 * noise2(v[0] * 7 + v[2] * 5, v[1] * 7 + z); const w = 1 + 0.2 * Math.max(0, -v[1]); return [v[0] * r * w * s[0], v[1] * r * s[1] + s[1] * 0.42, v[2] * r * w * s[2]]; }, P = V.map(at); // straight down at the foot: nothing stands on a stalk
  // What light meets must not stick out of what is drawn anywhere, or the stone would lie in its own shadow: every flat face goes in as deep as the true surface behind it.
  if (inside) {
    const deep = P.map(() => 0), to = P.map((): V3 => [0, 0, 0]);
    for (const [a, b, c] of F) { const n = unit(cross3(sub(P[b], P[a]), sub(P[c], P[a]))); let low = 0; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6 - i; j++) { const q = at(unit(add(add([V[a][0] * i, V[a][1] * i, V[a][2] * i], V[b], j), V[c], 6 - i - j))); low = Math.min(low, dot3(sub(q, P[a]), n)); } for (const i of [a, b, c]) { deep[i] = Math.max(deep[i], -low); to[i] = add(to[i], n); } }
    P.forEach((p, i) => { P[i] = add(p, unit(to[i]), -(deep[i] * 1.12 + 0.012)); });
  }
  const N: V3[] = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of F) { const n = cross3(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) N[i] = add(N[i], n); }
  P.forEach((p, i) => { const n = unit(N[i]); o.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2], 0, 0, 0.6 + 0.4 * Math.min(1, Math.max(0, p[1] * 2)), layer); });
  for (const [a, b, c] of F) o.tri(a, b, c);
  return o;
}
