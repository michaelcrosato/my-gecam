import { Random } from '../../core/random.ts';
import { sheetsOf, wideOf } from './branches.ts';
import { add, cross3, dot3, len, lerp3, sub, unit, type V3 } from './mold.ts';
import { clamp, smooth } from './noise.ts';
import { grow, type Limb, type Lobe, type Species, type Spray, type Tree, YOUNG } from './trees.ts';

/** How a kind of tree grows where it has light from all sides. Lengths as shares of its height. */
interface Form {
  /** Radius of the crown; where its lowest leaves hang; how high its widest place lies within the crown, 0..1; how blunt its top is (1 pointed, 3 flat). */
  wide: readonly [number, number]; low: readonly [number, number]; belly: number; top: number;
  /** Size of one mass of foliage as a share of the crown's radius, how far they stand apart from the whole, and how uneven the crown is around the trunk. */
  bough: number; knob: number; uneven: number;
  /** Main limbs, how steeply they rise, how thick the trunk is at breast height. */
  limbs: number; rise: number; trunk: number;
}
/** Two or three forms of each kind; individuals differ within them. */
export const FORMS: Record<string, readonly Form[]> = {
  oak: [
    { wide: [0.42, 0.48], low: [0.072, 0.133], belly: 0.36, top: 2.3, bough: 0.34, knob: 0.2, uneven: 0.21, limbs: 7, rise: 0.55, trunk: 0.021 },
    { wide: [0.35, 0.41], low: [0.108, 0.172], belly: 0.46, top: 2.1, bough: 0.37, knob: 0.22, uneven: 0.18, limbs: 6, rise: 0.8, trunk: 0.019 },
    { wide: [0.38, 0.44], low: [0.0864, 0.156], belly: 0.5, top: 2.7, bough: 0.35, knob: 0.3, uneven: 0.36, limbs: 5, rise: 0.65, trunk: 0.022 },
  ],
  maple: [
    { wide: [0.32, 0.37], low: [0.101, 0.156], belly: 0.4, top: 1.9, bough: 0.38, knob: 0.16, uneven: 0.14, limbs: 7, rise: 1.0, trunk: 0.016 },
    { wide: [0.36, 0.42], low: [0.0936, 0.14], belly: 0.44, top: 2.4, bough: 0.35, knob: 0.19, uneven: 0.18, limbs: 7, rise: 0.85, trunk: 0.017 },
    { wide: [0.27, 0.31], low: [0.122, 0.172], belly: 0.42, top: 1.7, bough: 0.44, knob: 0.2, uneven: 0.2, limbs: 6, rise: 1.25, trunk: 0.015 },
  ],
  beech: [
    { wide: [0.35, 0.42], low: [0.036, 0.0858], belly: 0.34, top: 2.0, bough: 0.35, knob: 0.16, uneven: 0.15, limbs: 8, rise: 0.8, trunk: 0.018 },
    { wide: [0.29, 0.34], low: [0.072, 0.125], belly: 0.4, top: 1.8, bough: 0.4, knob: 0.19, uneven: 0.18, limbs: 7, rise: 1.1, trunk: 0.016 },
  ],
  birch: [
    { wide: [0.22, 0.27], low: [0.115, 0.187], belly: 0.38, top: 1.5, bough: 0.42, knob: 0.3, uneven: 0.21, limbs: 7, rise: 1.6, trunk: 0.0105 },
    { wide: [0.26, 0.32], low: [0.101, 0.156], belly: 0.42, top: 1.8, bough: 0.38, knob: 0.33, uneven: 0.3, limbs: 7, rise: 1.4, trunk: 0.011 },
  ],
};
/** What a crown in the open wears: foliage by name (several mix from bough to bough) and how closed it is, 1 = a full summer crown. */
export interface Dress { foliage: readonly string[]; full?: number; /** Another height for the lowest leaves, as a share of the tree: 0.02 for the edge of a wood. */ low?: number; /** Times as wide: 1.3 for an oak that has a meadow to itself. */ spread?: number }
/** Foliage of the kinds of trees by season. */
export const WEARS: Record<string, readonly string[]> = { oak: ['oak'], maple: ['maple'], beech: ['beech'], birch: ['birch'], oak_late: ['oak_late'], maple_late: ['maple_late'], beech_late: ['beech_late'], birch_late: ['birch_late'], oak_fall: ['oak_fall', 'oak_fall', 'oak_late'], maple_fall: ['maple_fall', 'maple_fall', 'maple_late'], beech_fall: ['beech_fall', 'beech_fall', 'beech_late'], birch_fall: ['birch_fall', 'birch_fall', 'birch_late'] };
/** The sheets a palette needs for it. */
export const sheetsFor = (foliage: readonly string[]): string[] => [...new Set(foliage.flatMap((f) => sheetsOf(f)))];
const GOLDEN = 2.39996;

/** One tree that had light from all sides: a trunk that dissolves into limbs, and masses of leaves at their ends. */
export function openTree(kind: string, s: Species, height: number, seed: number, o: Dress): Tree {
  const g = new Random(seed * 7919 + 101), forms = FORMS[kind.replace(/_(late|fall)$/, '')] ?? FORMS.oak, f = forms[seed % forms.length], H = height, W = H * g.range(...f.wide) * (o.spread ?? 1), low = H * (o.low ?? g.range(...f.low)), limbs: Limb[] = [], off = (v: number) => g.range(-v, v);
  const p1 = g.range(0, 6.28), p2 = g.range(0, 6.28), p3 = g.range(0, 6.28), round = (a: number) => 1 + f.uneven * (0.8 * Math.cos(a - p1) + 0.6 * Math.cos(2 * a - p2) + 0.4 * Math.cos(3 * a - p3));
  // Hollows and bulges of the whole crown, in height as well as round the trunk: no crown is a ball.
  const bulge = [0, 1, 2].map((i) => ({ v: unit([off(1), off(0.8), off(1)]), k: 2.6 + i * 1.3, p: g.range(0, 6.28), a: f.uneven * (0.95 - 0.2 * i) })), lump = (d: V3) => bulge.reduce((a, b) => a + b.a * Math.cos(b.k * dot3(d, b.v) + b.p), 1);
  const prof = (u: number) => { if (u < f.belly) { const q = (f.belly - u) / (f.belly + 0.16); return Math.sqrt(Math.max(0, 1 - q * q)); } return Math.max(0, 1 - ((u - f.belly) / (1.02 - f.belly)) ** f.top) ** 0.62; };
  // The trunk leans a little, bends a little and ends inside the crown.
  const lx = off(0.05), lz = off(0.05), a0 = g.range(0, 6.28), a1 = g.range(0, 6.28), n = 16, tall = H * 0.86, bend = H * 0.016 * (1 + 2 * f.uneven), T: V3[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; T.push([lx * tall * t + bend * (Math.sin(a0 + t * 5) - Math.sin(a0)) * t ** 0.6, tall * t, lz * tall * t + bend * (Math.cos(a1 + t * 4.4) - Math.cos(a1)) * t ** 0.6]); }
  const R = H * f.trunk * g.range(0.88, 1.18), thick = (t: number) => R * Math.max(0.05, 1 - 0.62 * smooth(0, 0.5, t) - 0.36 * smooth(0.4, 1, t)) + 0.006, axis = (y: number): V3 => { const k = clamp(y / tall, 0, 0.9999) * n, i = Math.floor(k); return lerp3(T[i], T[i + 1], k - i); };
  limbs.push({ p: T, r: T.map((_, i) => thick(i / n)), level: 0 });
  const curve = (a: V3, b: V3, lift: number, m: number, rough: number): V3[] => { const c = lerp3(a, b, 0.5), L = len(sub(b, a)); c[1] += lift * L; const p: V3[] = []; for (let i = 0; i <= m; i++) { const t = i / m, q = lerp3(lerp3(a, c, t), lerp3(c, b, t), t), w = Math.sin(Math.PI * t) * rough * L; p.push([q[0] + off(w), q[1] + off(w * 0.6), q[2] + off(w)]); } return p; };
  // Main limbs leave the lower half of the trunk; everything further out hangs on them.
  const hold: { p: V3; r: number }[] = [];
  for (let i = 0; i < f.limbs; i++) {
    const a = i * GOLDEN + p1 + off(0.35), from = low * 0.75 + (H * 0.52 - low * 0.75) * ((i + g.next() * 0.8) / f.limbs), long = W * round(a) * g.range(0.5, 0.68), at = axis(from), to: V3 = [at[0] + Math.cos(a) * long, Math.min(H * 0.86, from + long * f.rise * g.range(0.75, 1.3)), at[2] + Math.sin(a) * long], r0 = thick(from / tall) * g.range(0.42, 0.62), p = curve(at, to, g.range(-0.12, 0.05), 7, 0.035);
    limbs.push({ p, r: p.map((_, k) => r0 * (1 - 0.6 * (k / 7))), level: 0.5 });
    for (const k of [3, 4, 5, 6, 7]) hold.push({ p: p[k], r: r0 * (1 - 0.6 * (k / 7)) });
  }
  for (let y = Math.max(low, H * 0.3); y < tall; y += H * 0.07) hold.push({ p: axis(y), r: thick(y / tall) });
  // Masses of foliage, spread evenly over a crown that is itself uneven; the space under the crown stays open.
  const rb = W * f.bough, area = 4 * Math.PI * ((W * (H - low) * 0.5 + W * W * 0.5) * 0.92), many = Math.max(9, Math.round(area / (Math.PI * rb * rb * 1.2))), boughs: Lobe[] = [], away = g.range(0, 6.28);
  for (let i = 0; i < many; i++) {
    const up = 1 - (1.84 * (i + 0.5)) / many, u = (up + 1) / 2, a = away + i * GOLDEN + off(0.22), r = rb * g.range(0.64, 1.32) * (0.72 + 0.28 * Math.sqrt(1 - up * up)), edge = W * prof(clamp(u, 0.02, 0.985)) * Math.min(1.22, round(a) * Math.max(0.55, lump(unit([Math.cos(a) * Math.sqrt(1 - up * up), up, Math.sin(a) * Math.sqrt(1 - up * up)]))) * (1 + off(f.knob * 1.2))), y = low + (H - low) * (u > 0.72 ? u - (1 - lump([0, 1, 0])) * -0.12 - g.range(0, 0.1) * (u - 0.72) * 3 : u) - up * r * (up > 0 ? 0.72 : 0.42) + off(rb * 0.2), c = axis(y), q = Math.max(0, edge - r * 0.78);
    if (g.chance(0.11)) continue; // now and then one is missing
    const at: V3 = [c[0] + Math.cos(a) * q, Math.max(low + r * 0.55, y), c[2] + Math.sin(a) * q]; boughs.push({ c: at, r, layer: g.pick(o.foliage) });
    let best = hold[0], cost = Infinity; for (const h of hold) { const L = len(sub(at, h.p)), v = L + 1.6 * Math.max(0, h.p[1] - at[1] + 0.3 * L); if (v < cost) { cost = v; best = h; } }
    const L = len(sub(at, best.p)), rr = Math.min(best.r * 0.7, 0.012 + L * 0.016), p = curve(best.p, at, g.range(-0.08, 0.1), 5, 0.05); limbs.push({ p, r: p.map((_, k) => rr * (1 - 0.7 * (k / 5))), level: 1 });
    for (let k = 0; k < 4; k++) { const z = g.int(2, 5), b = unit([g.range(-1, 1), g.range(-0.2, 1), g.range(-1, 1)]), e = add(at, b, r * g.range(0.55, 0.95)), w = curve(p[z], e, 0.06, 3, 0.05); limbs.push({ p: w, r: w.map((_, m) => Math.max(0.004, rr * 0.4 * (1 - 0.7 * (m / 3)))), level: 2 }); }
  }
  const t: Tree = { s: { ...s, clear: low / H, crown: W }, seed, height: H, radius: R, limbs, sprays: [], crown: [0, (H + low) / 2, 0], span: W };
  return leafOut(t, boughs, o.full ?? 1, 1, g);
}

/**
 * Hangs branches and sprigs on masses of foliage. Branches grow outwards and up from inside a mass, sprigs stand out at its skin and
 * break up the outline. Leaves get the light that reaches them: tops the most, undersides and gaps between two masses the least.
 */
function leafOut(t: Tree, boughs: Lobe[], full: number, scale: number, g: Random): Tree {
  const heart: V3 = [0, 0, 0], sprays: Spray[] = [], low = Math.min(...boughs.map((l) => l.c[1] - l.r)), high = Math.max(...boughs.map((l) => l.c[1] + l.r)), off = (v: number) => g.range(-v, v);
  for (const l of boughs) for (let i = 0; i < 3; i++) heart[i] += l.c[i] / boughs.length;
  const shut = (p: V3, self: Lobe, near: readonly Lobe[]) => { let s = 0; for (const l of near) { if (l === self) continue; const d = Math.hypot(p[0] - l.c[0], p[1] - l.c[1], p[2] - l.c[2]) / l.r; if (d < 1.3) s += smooth(1.3, 0.5, d); } return s; };
  for (const l of boughs) {
    const near = boughs.filter((k) => len(sub(k.c, l.c)) < (l.r + k.r) * 1.5), [branch, sprig] = sheetsOf(l.layer), W = wideOf(l.layer), out = unit([l.c[0] - heart[0], (l.c[1] - heart[1]) * 0.6, l.c[2] - heart[2]]), mid = lerp3(l.c, heart, 0.45), a0 = g.range(0, 6.28);
    const hang = (n: number, size: number, sheet: string, depth: readonly [number, number], rim: boolean) => {
      for (let i = 0; i < n; i++) {
        const z = 1 - (2 * (i + g.next())) / n, a = a0 + i * GOLDEN, q = Math.sqrt(Math.max(0, 1 - z * z)), u: V3 = [q * Math.cos(a), z, q * Math.sin(a)], face = dot3(u, out);
        if (face < -0.35 && g.chance(0.75)) continue; // nobody sees the side that looks into the crown
        const p = add(l.c, u, l.r * g.range(...depth)), over = shut(p, l, near); if (over > 0.9 && g.chance(rim ? 0.95 : 0.7)) continue;
        const w = rim ? 0.85 : 0.55, d = unit([u[0] * 0.75 + off(w), u[1] * 0.55 + (u[1] < -0.35 ? -0.1 : rim ? 0.12 : 0.28) + off(w * 0.8), u[2] * 0.75 + off(w)]), m = unit([u[0] + off(0.8), u[1] * 0.7 + 0.25 + off(0.6), u[2] + off(0.8)]), k = dot3(m, d), N = unit([m[0] - d[0] * k, m[1] - d[1] * k, m[2] - d[2] * k]), s = size * scale * g.range(0.84, 1.16);
        // The sky over it, the mass it belongs to, its neighbours.
        const sky = 0.26 + 0.74 * smooth(-0.75, 0.7, u[1] + 0.25 * out[1]), light = sky * Math.exp(-0.9 * shut(add(add(p, u, l.r * 0.3), [0, 1, 0], l.r * 0.35), l, near)) * (0.84 + 0.22 * ((p[1] - low) / (high - low))), shade = (0.1 + 1.06 * light ** 1.05) * g.range(0.86, 1.14);
        sprays.push({ at: add(p, d, -s * (rim ? 0.42 : 0.6)), dir: d, across: unit(cross3(d, N)), size: s, tile: g.int(0, 3), layer: sheet, pick: g.next(), deep: rim ? 1 : 0, shade, foot: rim ? 0.85 : 0.5, mid });
      }
    };
    const skin = 4 * Math.PI * l.r * l.r * full, b = W.branch * scale, w = W.sprig * scale;
    hang(Math.max(6, Math.round((skin * 1.5) / (b * b * 0.42))), W.branch, branch, [0.35, 0.96], false);
    hang(Math.max(6, Math.round((skin * 0.6) / (w * w * 0.42))), W.sprig, sprig, [0.8, 1.16], true);
    // The heart is dark: one looks into shade, not through.
    for (let i = 0; i < 4; i++) { const u = unit([off(1), off(0.7), off(1)]), d = unit([off(1), 0.6, off(1)]), k = dot3(u, d), N = unit([u[0] - d[0] * k, u[1] - d[1] * k, u[2] - d[2] * k]), s = Math.max(b, l.r * 1.1); sprays.push({ at: add(add(l.c, u, l.r * 0.3 * g.next()), d, -s * 0.5), dir: d, across: unit(cross3(d, N)), size: s, tile: g.int(0, 3), layer: branch, pick: 0, deep: 0, shade: g.range(0.13, 0.22), foot: 0.8, mid }); }
  }
  return { ...t, sprays, lobes: boughs, span: Math.max(t.span, ...boughs.map((l) => Math.hypot(l.c[0], l.c[2]) + l.r * 1.25)) };
}

/** A shrub or a piece of hedge: stems from one root under a dome of small-leaved branches down to the ground. */
export function bush(seed: number, o: Dress & { height: number; wide: number }): Tree {
  const g = new Random(seed * 877 + 3), H = o.height, W = o.wide, t = grow({ ...YOUNG.brush, h: [H * 0.8, H * 0.8], n1: 4, n2: 2, per: 0, crown: W * 0.8 } as Species, seed), r = Math.min(H, W * 2) * 0.27, boughs: Lobe[] = [], n = Math.round(4 + (W * W * 5 + W * H * 6) / (r * r * 13)), p1 = g.range(0, 6.28);
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, y = 1 - u * 0.86, a = i * GOLDEN + g.range(-0.3, 0.3), q = Math.sqrt(1 - Math.max(0, y - 0.1) ** 2) * (1 + 0.14 * Math.cos(a - p1)), k = r * g.range(0.72, 1.3); boughs.push({ c: [Math.cos(a) * q * Math.max(0.05, W - k), Math.max(k * 0.5, H * (0.13 + 0.87 * y) * g.range(0.92, 1.05) - k * 0.8), Math.sin(a) * q * Math.max(0.05, W - k)], r: k, layer: g.pick(o.foliage) }); }
  return leafOut({ ...t, height: H }, boughs, o.full ?? 1, clamp(r / 0.36, 0.55, 1), g);
}
