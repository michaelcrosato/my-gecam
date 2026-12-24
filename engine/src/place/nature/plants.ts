import { Random } from '../../core/random.ts';
import type { Look } from './flora.ts';
import { noise2 } from './noise.ts';
import { add, cross3, Mold, side, spin, sub, unit, type V3 } from './mold.ts';
import { BARK, card, type Layers, tube } from './trees.ts';

/** Cells of the sheet of single leaves: first cell and how many. */
export const LEAVES: Record<string, [number, number]> = { oak: [0, 8], maple: [8, 4], beech: [12, 12], oak_dry: [24, 8], beech_dry: [32, 8], maple_yellow: [40, 8], maple_fall: [48, 8], redoak: [56, 8] };

/** A fern: fronds in a funnel that arch over and hang. */
export function fern(seed: number, layer: Layers, level: 0 | 1, old = 0.15): Look {
  const g = new Random(seed * 31 + 5), o = new Mold(), n = level ? 5 : 9, l = layer('fern');
  for (let i = 0; i < n; i++) {
    const az = (i * 2 * Math.PI) / n + g.range(-0.3, 0.3), up = g.range(0.5, 1.15), d = unit([Math.cos(az) * Math.cos(up), Math.sin(up), Math.sin(az) * Math.cos(up)]), size = g.range(0.55, 0.95) * (level ? 1.12 : 1), dead = g.chance(old);
    card(o, { at: [Math.cos(az) * 0.03, -0.03, Math.sin(az) * 0.03], dir: dead ? unit([d[0], 0.1, d[2]]) : d, across: unit([-Math.sin(az), g.range(-0.2, 0.2), Math.cos(az)]), size, tile: dead ? 3 : g.int(0, 2) }, l, level ? 2 : 5, 0.25, [0, -0.6, 0], 0.18, g.range(0.75, 1.05), 0.02, dead ? 0.25 : g.range(0.45, 0.75));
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

/** Fallen leaves that really lie on each other: single leaves, curled and tilted, over a patch about 1.8 m wide. */
export function litter(kinds: readonly string[], seed: number, layer: Layers, count: number, big = 1): Look {
  const g = new Random(seed * 101 + 7), o = new Mold(), l = layer('leaf_atlas');
  for (let i = 0; i < count; i++) {
    const [first, n] = LEAVES[g.pick(kinds)], cell = first + g.int(0, n - 1), u = (cell % 8) / 8, v = Math.floor(cell / 8) / 8, r = Math.sqrt(g.next()) * 0.95, a = g.range(0, 6.28), s = g.range(0.055, 0.125) * big, tilt = Math.abs(g.bell(0.32)), y = 0.004 + g.next() ** 2 * 0.028 + tilt * s * 0.3;
    const turn = g.range(0, 6.28), axis: V3 = [Math.cos(turn), 0, Math.sin(turn)], X = spin([Math.cos(turn + 1.1), 0, Math.sin(turn + 1.1)], axis, tilt), Z = spin([-Math.sin(turn + 1.1), 0, Math.cos(turn + 1.1)], axis, tilt), N = unit(cross3(Z, X)), at: V3 = [Math.cos(a) * r, y, Math.sin(a) * r], curl = g.range(-0.25, 0.4) * s, b = o.count, shade = g.range(0.6, 1.1), e = 0.002;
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

/** Closes a trunk that broke or was cut: splinters round a hollow. */
function broken(o: Mold, at: V3, axis: V3, r: number, layer: number, g: Random, jag: number, n = 10): void {
  const x = side(axis), y = cross3(axis, x), mid = o.vert(...add(at, axis, -jag * 0.3), ...axis, 0.5, 0.5, 0, 0, 1.5, layer), ring: number[] = [];
  for (let i = 0; i <= n; i++) { const a = ((i % n) / n) * 6.2832, c: V3 = add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a)), p = add(add(at, c, r), axis, i === n ? 0 : 0), k = i === n ? ring[0] : -1; if (k >= 0) { ring.push(k); continue; } const s = jag * g.next(), q = add(p, axis, s), N = unit(add(axis, c, 0.4)); ring.push(o.vert(q[0], q[1], q[2], N[0], N[1], N[2], 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a), 0, 0, 1.25, layer)); }
  for (let i = 0; i < n; i++) o.tri(mid, ring[i], ring[i + 1]);
}
export function log(seed: number, bark: Layers, level: 0 | 1, id = 'bark_moss'): { look: Look; length: number; radius: number } {
  const g = new Random(seed * 71 + 1), o = new Mold(), L = g.range(2.2, 7.5), R = g.range(0.1, 0.27), l = bark(id), p: V3[] = [], n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n; p.push([(t - 0.5) * L, R * 0.72 + 0.03 * Math.sin(t * 5 + seed), 0.09 * Math.sin(t * 4 + seed * 2)]); }
  const r = p.map((_, i) => R * (1 - 0.4 * (i / n)) * (1 + 0.05 * Math.sin(i * 2.1 + seed)));
  tube(o, { p, r, level: 1 }, level ? 7 : 14, level ? 5 : 14, 1e6, BARK[id], l, seed, 0, 1);
  broken(o, p[0], unit(sub(p[0], p[1])), r[0], l, g, 0.14); broken(o, p[n], unit(sub(p[n], p[n - 1])), r[n], l, g, 0.18);
  if (!level) for (let k = 0; k < 5; k++) { const i = g.int(1, n - 1), a = g.range(0.2, 2.9), d = unit([g.range(-0.4, 0.7), Math.sin(a), Math.cos(a)]), s = g.range(0.1, 0.7); tube(o, { p: [add(p[i], d, r[i] * 0.7), add(p[i], d, r[i] + s * 0.5), add(add(p[i], d, r[i] + s), [0.1, 0.05, 0], s)], r: [0.022, 0.017, 0.008], level: 2 }, 5, 2, 1e6, BARK[id], l, seed + k); }
  return { look: { bark: o }, length: L, radius: R };
}
export function stump(seed: number, bark: Layers, level: 0 | 1, id = 'bark_moss'): { look: Look; height: number; radius: number } {
  const g = new Random(seed * 37 + 9), o = new Mold(), H = g.chance(0.35) ? g.range(1.1, 3.4) : g.range(0.25, 0.75), R = g.range(0.13, 0.28), l = bark(id), n = 6, p: V3[] = [];
  for (let i = 0; i <= n; i++) p.push([0.04 * Math.sin(i + seed), (H * i) / n, 0.04 * Math.cos(i * 1.3 + seed)]);
  tube(o, { p, r: p.map((_, i) => R * (1 - 0.12 * (i / n))), level: 0 }, level ? 8 : 18, level ? 4 : 10, 1e6, BARK[id], l, seed, 1.5);
  broken(o, p[n], [0, 1, 0], R * 0.88, l, g, H > 1 ? 0.55 : 0.16, 14);
  return { look: { bark: o }, height: H, radius: R };
}
/** A dead standing trunk with a broken top and a few stubs. */
export function snag(seed: number, bark: Layers, level: 0 | 1, id = 'bark_dark'): { look: Look; height: number; radius: number } {
  const g = new Random(seed * 43 + 2), o = new Mold(), H = g.range(4, 10), R = g.range(0.09, 0.2), l = bark(id), n = 10, p: V3[] = [], lx = g.range(-0.12, 0.12), lz = g.range(-0.12, 0.12);
  for (let i = 0; i <= n; i++) p.push([lx * (H * i) / n + 0.08 * Math.sin(i * 0.7 + seed), (H * i) / n, (lz * (H * i)) / n + 0.08 * Math.cos(i * 0.6)]);
  const r = p.map((_, i) => R * (1 - 0.5 * (i / n)));
  tube(o, { p, r, level: 0 }, level ? 6 : 12, level ? 5 : 16, H * 3, BARK[id], l, seed, 0.6);
  broken(o, p[n], unit(sub(p[n], p[n - 1])), r[n], l, g, 0.5, 9);
  for (let k = 0; k < (level ? 4 : 11); k++) { const i = g.int(2, n - 1), a = g.range(0, 6.28), L = g.range(0.2, 1.1), d = unit([Math.cos(a), g.range(-0.4, 0.3), Math.sin(a)]), q = add(p[i], d, L * 0.5), e = add(q, unit([d[0], d[1] - 0.25, d[2]]), L * 0.5); tube(o, { p: [p[i], q, e], r: [0.016, 0.011, 0.004], level: 2 }, 3, 2, H * 3, BARK[id], l, seed); }
  return { look: { bark: o }, height: H, radius: R };
}

/** A weathered boulder: a ball cut by planes and rounded by noise. uv is not used: its material wraps pictures round it. */
export function rock(seed: number, layer: number, detail: number, flat = 0.62): Mold {
  const g = new Random(seed * 97 + 21), o = new Mold(), t = (1 + Math.sqrt(5)) / 2, V: V3[] = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(unit);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) { const mid = new Map<string, number>(), m = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`; let i = mid.get(k); if (i === undefined) { i = V.length; V.push(unit(add(V[a], V[b]))); mid.set(k, i); } return i; }; F = F.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  const cuts = [...Array(9)].map(() => ({ n: unit([g.range(-1, 1), g.range(-0.06, 1), g.range(-1, 1)]) as V3, d: g.range(0.62, 0.92) })), s: V3 = [g.range(0.75, 1.25), flat * g.range(0.8, 1.2), g.range(0.75, 1.1)], z = seed * 3.1;
  const P = V.map((v): V3 => { let r = 1; for (const c of cuts) { const k = v[0] * c.n[0] + v[1] * c.n[1] + v[2] * c.n[2]; if (k > 0.05) r = Math.min(r, c.d / k); } r *= 1 + 0.07 * noise2(v[0] * 2.7 + z, v[1] * 2.7 + v[2] * 1.9) + 0.03 * noise2(v[0] * 7 + v[2] * 5, v[1] * 7 + z); const w = 1 + 0.2 * Math.max(0, -v[1]); return [v[0] * r * w * s[0], v[1] * r * s[1] + s[1] * 0.42, v[2] * r * w * s[2]]; }); // straight down at the foot: nothing stands on a stalk
  const N: V3[] = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of F) { const n = cross3(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) N[i] = add(N[i], n); }
  P.forEach((p, i) => { const n = unit(N[i]); o.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2], 0, 0, 0.6 + 0.4 * Math.min(1, Math.max(0, p[1] * 2)), layer); });
  for (const [a, b, c] of F) o.tri(a, b, c);
  return o;
}
