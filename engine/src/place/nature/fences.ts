import { type Material, MeshStandardNodeMaterial } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Random } from '../../core/random.ts';
import type { Kind, PlantNodes } from './flora.ts';
import { noise, weather } from './materials.ts';
import { add, cross3, dot3, Mold, sub, unit, type V3 } from './mold.ts';

const { vec2, vec3, vec4, float, mix, select, smoothstep, clamp, normalWorldGeometry } = TSL as any;

/** `railing` round a park, `stock` between fields, `wire` on steel posts in dry country, `paling` in the dunes. */
export type FenceKind = 'railing' | 'stock' | 'wire' | 'paling';
/** Metres from post to post, how high, and how wide its gate is. */
export const FENCE: Record<FenceKind, { long: number; high: number; gate: number }> = { railing: { long: 2.5, high: 1.6, gate: 3.2 }, stock: { long: 3, high: 1.2, gate: 4 }, wire: { long: 4, high: 1.25, gate: 4.4 }, paling: { long: 2, high: 1.1, gate: 1.7 } };

const TIMBER = 0, ZINC = 1, IRON = 2, WHITE = 3;
/** A flat face with its corners in order round it, turned so that it shows where its normal points. */
function flat(m: Mold, n: V3, q: readonly V3[], shade: number, of: number): void {
  const c = cross3(sub(q[1], q[0]), sub(q[2], q[0])), k = (dot3(c, n) < 0 ? [...q].reverse() : q).map((p) => m.vert(...p, ...n, 0, 0, 0, 0, shade, of));
  for (let i = 2; i < k.length; i++) m.tri(k[0], k[i - 1], k[i]);
}
/** A straight piece from one point to another, `w` wide (along the fence or across it) and `h` high, square cut. */
function beam(m: Mold, a: V3, b: V3, w: number, h: number, of: number, shade = 1): void {
  const d = unit(sub(b, a)), s = unit(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : cross3(d, [0, 1, 0])), u = cross3(s, d), at = (p: V3, i: number, j: number): V3 => [p[0] + s[0] * i * w * 0.5 + u[0] * j * h * 0.5, p[1] + s[1] * i * w * 0.5 + u[1] * j * h * 0.5, p[2] + s[2] * i * w * 0.5 + u[2] * j * h * 0.5];
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const e = j ? [[-1, j], [1, j]] : [[i, -1], [i, 1]]; flat(m, [s[0] * i + u[0] * j, s[1] * i + u[1] * j, s[2] * i + u[2] * j], [at(a, e[0][0], e[0][1]), at(a, e[1][0], e[1][1]), at(b, e[1][0], e[1][1]), at(b, e[0][0], e[0][1])], shade, of); }
  flat(m, d, [at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), at(b, -1, 1)], shade, of);
}
/** A wire: three sides are enough. */
function strand(m: Mold, a: V3, b: V3, r: number): void {
  const d = unit(sub(b, a)), s = unit(Math.abs(d[1]) > 0.9 ? [0, 0, 1] : cross3(d, [0, 1, 0])), u = cross3(s, d), out = (t: number): V3 => [0, 1, 2].map((i) => s[i] * Math.cos(t) + u[i] * Math.sin(t)) as V3;
  for (let i = 0; i < 3; i++) { const t = i * 2.0944 + 1.57, p = out(t), q = out(t + 2.0944); flat(m, out(t + 1.0472), [add(a, p, r), add(a, q, r), add(b, q, r), add(b, p, r)], 1, ZINC); }
}
/** A pointed top. */
function tip(m: Mold, x: number, y: number, w: number, h: number, of: number): void { for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) flat(m, unit([i, w / h, j]), [[x + (i || -1) * w, y, (j || -1) * w], [x + (i || 1) * w, y, (j || 1) * w], [x, y + h, 0]], 1, of); }

/**
 * One piece from post to post, along x. Thin things far away are smaller than a pixel and would flicker: so the farther, the fewer bars
 * and wires it has, and the thicker they are, with as much air between them as before.
 */
export function panel(kind: FenceKind, seed: number, level: 0 | 1 | 2): Mold {
  const m = new Mold(), g = new Random(seed * 53 + 7), { long: L, high: H } = FENCE[kind], x0 = -L / 2, x1 = L / 2, less = [1, 2, 4][level];
  if (kind === 'railing') {
    for (let i = 0; i < 20; i += less) { const x = x0 + (i + 0.5 * less) * 0.125, w = 0.016 * less; beam(m, [x, 0.06, 0], [x, 1.46, 0], w, w, IRON); if (!level) tip(m, x, 1.46, 0.011, 0.08, IRON); }
    for (const y of [0.17, 1.33]) beam(m, [x0, y, 0], [x1, y, 0], 0.04, 0.014 * less ** 0.5, IRON);
    beam(m, [x0, -0.3, 0], [x0, H, 0], 0.05, 0.05, IRON); if (level < 2) beam(m, [x0, H, 0], [x0, H + 0.05, 0], 0.075, 0.075, IRON);
  } else if (kind === 'stock') {
    const lean = g.bell(0.035), across = g.bell(0.03), top = H + g.range(-0.05, 0.08), w = g.range(0.085, 0.12); beam(m, [x0, -0.3, 0], [x0 + lean, top, across], w, w * 0.9, TIMBER, g.range(0.8, 1.15));
    const lines = level === 0 ? [0.1, 0.25, 0.4, 0.56, 0.74, 0.92, 1.12] : level === 1 ? [0.25, 0.56, 0.9, 1.12] : [0.6, 1.1]; for (const y of lines) strand(m, [x0, y, 0.05], [x1, y - (y > 1 ? 0.02 : 0), 0.05], [0.0019, 0.0042, 0.009][level]);
    if (!level) for (let i = 1; i < 20; i++) strand(m, [x0 + i * 0.15, 0.1, 0.05], [x0 + i * 0.15, 0.92, 0.05], 0.0016);
  } else if (kind === 'wire') {
    const lean = g.bell(0.04); beam(m, [x0, -0.3, 0], [x0 + lean, H - 0.13, 0], 0.036, 0.04, IRON, 2.4); beam(m, [x0 + lean, H - 0.13, 0], [x0 + lean, H, 0], 0.037, 0.041, WHITE);
    for (const y of level === 2 ? [0.55, 1.1] : [0.38, 0.62, 0.87, 1.1]) { strand(m, [x0, y, 0.025], [x1, y, 0.025], [0.0024, 0.005, 0.011][level]); if (!level) for (let i = 0; i < 26; i++) { const x = x0 + (i + g.next()) * (L / 26), a = g.range(0, 3.1); strand(m, [x - 0.004, y - Math.cos(a) * 0.014, 0.025 - Math.sin(a) * 0.014], [x + 0.004, y + Math.cos(a) * 0.014, 0.025 + Math.sin(a) * 0.014], 0.0013); } }
  } else {
    beam(m, [x0, -0.4, 0.05], [x0 + g.bell(0.05), H + 0.18, 0.05], 0.07, 0.07, TIMBER, 0.9);
    for (let i = 0; i < 18; i += less) { const x = x0 + (i + 0.5 * less) * (L / 18), t = g.bell(0.035), y = H * g.range(0.92, 1.05); beam(m, [x, -0.12, g.bell(0.008)], [x + t, y, 0], 0.036 * less, 0.011, TIMBER, g.range(0.72, 1.2)); }
    for (const y of [0.3, 0.85]) strand(m, [x0, y, 0.012], [x1, y, 0.012], [0.0024, 0.004, 0.008][level]);
  }
  return m;
}
/** The gate where a way leaves, shut, between its own posts. */
export function gate(kind: FenceKind): Mold {
  const m = new Mold(), W = FENCE[kind].gate / 2, post = (w: number, h: number, of: number) => { for (const e of [-1, 1]) { beam(m, [e * W, -0.4, 0], [e * W, h, 0], w, w, of); beam(m, [e * W, h, 0], [e * W, h + 0.05, 0], w * 1.3, w * 1.3, of); } };
  if (kind === 'railing') {
    post(0.11, 1.95, IRON); for (const e of [-1, 1]) { for (let i = 0; i < 12; i++) { const x = e * (0.07 + i * 0.126), y = 1.72 - 0.0011 * i * i * 1.6; beam(m, [x, 0.08, 0], [x, y, 0], 0.017, 0.017, IRON); tip(m, x, y, 0.012, 0.08, IRON); } for (const y of [0.14, 0.9, 1.44]) beam(m, [e * 0.03, y, 0], [e * (W - 0.09), y, 0], 0.04, 0.03, IRON); beam(m, [e * 0.03, 0.06, 0], [e * 0.03, 1.72, 0], 0.035, 0.035, IRON); }
    beam(m, [-0.09, 0.98, 0.03], [0.09, 0.98, 0.03], 0.02, 0.12, ZINC); // chained up
  } else if (kind === 'paling') {
    post(0.1, 1.3, TIMBER); for (const y of [0.3, 0.85]) beam(m, [-W + 0.08, y, 0.03], [W - 0.08, y, 0.03], 0.035, 0.08, TIMBER, 0.85); beam(m, [-W + 0.1, 0.3, 0.03], [W - 0.1, 0.85, 0.03], 0.034, 0.07, TIMBER, 0.8);
    for (let i = 0; i < 13; i++) { const x = -W + 0.13 + i * ((2 * W - 0.26) / 12); beam(m, [x, 0.08, 0], [x, 1.12 + 0.03 * ((i * 7) % 3), 0], 0.07, 0.016, TIMBER, 0.85 + 0.09 * ((i * 5) % 4)); }
  } else {
    const of = kind === 'wire' ? ZINC : TIMBER, bar = kind === 'wire' ? 0.045 : 0.03, X = W - 0.13; post(kind === 'wire' ? 0.1 : 0.18, 1.42, kind === 'wire' ? ZINC : TIMBER);
    for (const y of [0.22, 0.42, 0.63, 0.86, 1.14]) beam(m, [-X, y, 0], [X, y, 0], bar, kind === 'wire' ? 0.045 : 0.085, of, 0.92 + 0.08 * ((y * 50) % 2)); for (const x of [-X, 0, X]) beam(m, [x, 0.17, 0.03], [x, 1.2, 0.03], kind === 'wire' ? 0.045 : 0.08, bar, of);
    beam(m, [-X, 0.22, 0.03], [0, 1.14, 0.03], bar, 0.07, of, 0.9); beam(m, [0, 0.22, 0.03], [X, 1.14, 0.03], bar, 0.07, of, 0.9);
  }
  return m;
}
/** All that is drawn of a fence: three different pieces of it, and its gate. */
export function fenceKinds(kind: FenceKind): { pieces: Kind[]; gate: Kind } {
  const { long: L, high: H } = FENCE[kind], near = kind === 'stock' ? 9 : 13;
  return {
    pieces: [0, 1, 2].map((i) => ({ name: 'fence', looks: ([0, 1, 2] as const).map((l) => ({ parts: { fence: panel(kind, i + 1, l) }, far: [near, near * 3.2, 420][l] })), radius: L / 2 + H, middle: H / 2 })),
    gate: { name: 'gate', looks: [{ parts: { fence: gate(kind) }, far: 420 }], radius: FENCE[kind].gate / 2 + 1.6, middle: 0.8 },
  };
}

/** Silvered timber, zinc, green-black paint over rust, white paint: `extra.w` says which. */
export function fenceMaterial(n: PlantNodes): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 }), of = n.extra.w.add(0.5).floor(), p = n.own.add(vec3(n.luck.mul(31), 0, n.luck.mul(17))), is = (k: number) => of.sub(k).abs().lessThan(0.5);
  m.positionNode = n.place; m.maskNode = n.mask;
  const grain = noise(vec2(p.x.mul(41).add(p.z.mul(57)), p.y.mul(3.1))), blot = noise(vec2(p.x.mul(1.7), p.y.mul(1.9).add(p.z))), rust = smoothstep(0.2, 0.55, noise(vec2(p.x.mul(9).add(p.z.mul(7)), p.y.mul(6))).add(blot.mul(0.35)));
  const timber = vec3(0.2, 0.182, 0.155).mul(grain.mul(0.32).add(blot.mul(0.22)).add(1)), zinc = mix(vec3(0.31, 0.32, 0.32), vec3(0.17, 0.085, 0.04), rust.mul(0.75)), iron = mix(vec3(0.017, 0.026, 0.02), vec3(0.075, 0.032, 0.014), rust.mul(0.7)), white = vec3(0.62, 0.61, 0.57);
  const c = select(is(TIMBER), timber, select(is(ZINC), zinc, select(is(IRON), iron, white))).mul(n.extra.z).mul(n.tint), low = smoothstep(0.32, 0, n.own.y), snow = smoothstep(0.45, 0.8, normalWorldGeometry.y).mul(weather.snow);
  m.colorNode = vec4(mix(mix(c, vec3(0.06, 0.055, 0.035), low.mul(0.35)), vec3(0.8, 0.83, 0.88), snow), 1);
  m.roughnessNode = clamp(select(is(IRON), float(0.42), select(is(ZINC), float(0.5), float(0.92))).add(rust.mul(0.35)), 0.3, 1);
  m.userData.ground = 'wood';
  return m;
}
