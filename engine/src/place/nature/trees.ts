import { Random } from '../../core/random.ts';
import { isBranch } from './branches.ts';
import type { Look } from './flora.ts';
import { clamp, smooth } from './noise.ts';
import { add, cross3, dot3, len, lerp3, Mold, side, spin, sub, unit, type V3 } from './mold.ts';

/** What a kind of tree is like. Lengths in metres, angles in degrees from straight up. */
export interface Species {
  bark: string;
  /** Pictures of branches or sprays; more than one mixes colours. Empty for dead trees. */
  leaf: readonly string[];
  /** Height, and radius at chest height. */
  h: readonly [number, number]; r: readonly [number, number];
  /** Share of the trunk below the first living branch. */
  clear: number;
  crown: number; shape: 'round' | 'egg' | 'cone' | 'flat';
  /** Main branches, side branches on each, sprays on each of those. */
  n1: number; n2: number; per: number;
  /** Angle of the main branches at the top and at the bottom of the crown, and how much their ends rise (+) or hang (-). */
  up: number; low: number; lift: number;
  /** Length of one spray. */
  spray: number;
  /** Crookedness of the trunk, chance of splitting into two leaders. */
  wob: number; fork?: number;
  /** Dead branches on the bare part of the trunk. */
  dead?: number;
  /** Branches in rings, sprays lie flat along them. */
  conifer?: boolean; gap?: number; /** Dark sprays round the trunk of a conifer, per metre: what hides the sky behind it. */ inner?: number;
  /** Several stems from one root. */
  stems?: number;
  /** Bare twig cards at the branch ends instead of leaves. */
  bare?: boolean;
  /** How strongly the foot spreads into roots. */
  roots?: number;
  moss?: number;
  thin?: number;
}
export const SPECIES = {
  oak: { bark: 'bark_oak', leaf: ['branch_oak'], h: [15, 21], r: [0.2, 0.42], clear: 0.32, crown: 4.8, shape: 'round', n1: 19, n2: 7, per: 2, up: 28, low: 78, lift: 0.3, spray: 1.4, wob: 0.5, fork: 0.4, dead: 4, roots: 1 },
  maple: { bark: 'bark_moss', leaf: ['branch_maple'], h: [14, 20], r: [0.14, 0.3], clear: 0.36, crown: 3.9, shape: 'egg', n1: 19, n2: 6, per: 2, up: 24, low: 66, lift: 0.35, spray: 1.4, wob: 0.35, fork: 0.25, dead: 3, roots: 0.8 },
  beech: { bark: 'bark_beech', leaf: ['branch_beech'], h: [17, 24], r: [0.16, 0.36], clear: 0.4, crown: 4.2, shape: 'egg', n1: 20, n2: 7, per: 2, up: 24, low: 74, lift: 0.25, spray: 1.4, wob: 0.25, fork: 0.15, dead: 2, roots: 1.2 },
  oak_fall: { bark: 'bark_oak', leaf: ['branch_oak_fall', 'branch_oak_fall', 'branch_oak_late'], h: [15, 21], r: [0.18, 0.4], clear: 0.36, crown: 4.2, shape: 'round', n1: 18, n2: 7, per: 2, up: 26, low: 74, lift: 0.35, spray: 1.35, wob: 0.5, fork: 0.4, dead: 5, roots: 1 },
  maple_fall: { bark: 'bark_moss', leaf: ['branch_maple_fall', 'branch_maple_fall', 'branch_maple_late'], h: [13, 19], r: [0.12, 0.27], clear: 0.38, crown: 3.4, shape: 'egg', n1: 18, n2: 6, per: 2, up: 22, low: 64, lift: 0.4, spray: 1.35, wob: 0.4, fork: 0.25, dead: 4, roots: 0.8 },
  beech_fall: { bark: 'bark_beech', leaf: ['branch_beech_fall', 'branch_beech_fall', 'branch_beech_late'], h: [14, 22], r: [0.12, 0.3], clear: 0.34, crown: 3.8, shape: 'egg', n1: 19, n2: 6, per: 2, up: 24, low: 72, lift: 0.25, spray: 1.35, wob: 0.3, fork: 0.15, dead: 4, roots: 1.2 },
  birch: { bark: 'bark_birch', leaf: ['branch_birch'], h: [13, 19], r: [0.07, 0.15], clear: 0.42, crown: 2.3, shape: 'egg', n1: 18, n2: 5, per: 2, up: 18, low: 52, lift: -0.35, spray: 1.25, wob: 0.55, fork: 0.12, dead: 5, roots: 0.5 },
  birch_fall: { bark: 'bark_birch', leaf: ['branch_birch_fall', 'branch_birch_fall', 'branch_birch_late'], h: [13, 19], r: [0.07, 0.15], clear: 0.42, crown: 2.3, shape: 'egg', n1: 18, n2: 5, per: 2, up: 18, low: 52, lift: -0.35, spray: 1.25, wob: 0.55, fork: 0.12, dead: 5, roots: 0.5 },
  bare: { bark: 'bark_oak', leaf: ['twigs_bare'], h: [15, 22], r: [0.13, 0.36], clear: 0.36, crown: 4.0, shape: 'egg', n1: 19, n2: 7, per: 2, up: 20, low: 66, lift: 0.4, spray: 1.25, wob: 0.5, fork: 0.4, dead: 5, bare: true, roots: 1 },
  bare_beech: { bark: 'bark_beech', leaf: ['twigs_bare'], h: [16, 23], r: [0.1, 0.27], clear: 0.42, crown: 3.4, shape: 'egg', n1: 19, n2: 6, per: 2, up: 18, low: 58, lift: 0.4, spray: 1.2, wob: 0.3, fork: 0.2, dead: 3, bare: true, roots: 1 },
  bare_birch: { bark: 'bark_birch', leaf: ['twigs_bare'], h: [13, 19], r: [0.07, 0.14], clear: 0.44, crown: 2.0, shape: 'egg', n1: 18, n2: 5, per: 2, up: 16, low: 48, lift: -0.35, spray: 1.0, wob: 0.55, dead: 4, bare: true, roots: 0.5 },
  pine: { bark: 'bark_pine', leaf: ['spray_pine'], h: [18, 26], r: [0.13, 0.28], clear: 0.58, crown: 2.9, shape: 'flat', n1: 20, n2: 5, per: 4, up: 40, low: 92, lift: 0.4, spray: 0.7, wob: 0.35, dead: 12, roots: 0.5 },
  spruce: { bark: 'bark_dark', leaf: ['spray_spruce'], h: [17, 27], r: [0.13, 0.3], clear: 0.3, crown: 2.6, shape: 'cone', n1: 0, n2: 0, per: 0, up: 48, low: 106, lift: -0.2, spray: 1.1, wob: 0.12, conifer: true, gap: 0.46, dead: 22, roots: 0.7 },
  fir: { bark: 'bark_dark', leaf: ['spray_fir'], h: [12, 21], r: [0.12, 0.26], clear: 0.06, crown: 2.8, shape: 'cone', n1: 0, n2: 0, per: 0, up: 42, low: 100, lift: -0.1, spray: 1.1, wob: 0.1, conifer: true, gap: 0.42, dead: 0, roots: 0.5 },
  jungle: { bark: 'bark_beech', leaf: ['branch_beech', 'branch_oak'], h: [22, 32], r: [0.22, 0.55], clear: 0.5, crown: 5.6, shape: 'flat', n1: 16, n2: 6, per: 2, up: 30, low: 75, lift: 0.25, spray: 2.0, wob: 0.5, fork: 0.5, dead: 2, roots: 2.6 },
  /** Thin poles that never reached the light. */
  pole: { bark: 'bark_beech', leaf: ['twigs_bare'], h: [7, 13], r: [0.03, 0.065], clear: 0.42, crown: 1.3, shape: 'egg', n1: 10, n2: 3, per: 2, up: 20, low: 58, lift: 0.3, spray: 0.75, wob: 1.0, dead: 7, bare: true, roots: 0.2 },
  pole_leafy: { bark: 'bark_beech', leaf: ['sprig_beech'], h: [6, 11], r: [0.028, 0.06], clear: 0.35, crown: 1.5, shape: 'egg', n1: 11, n2: 3, per: 3, up: 24, low: 66, lift: 0.3, spray: 0.75, wob: 0.9, dead: 5, roots: 0.2 },
} satisfies Record<string, Species>;
/** Small things that fill the space between knee and face. */
export const YOUNG = {
  sapling: { bark: 'bark_beech', leaf: ['sprig_beech'], h: [1.8, 4.2], r: [0.011, 0.022], clear: 0.14, crown: 0.85, shape: 'egg', n1: 11, n2: 2, per: 2, up: 30, low: 74, lift: 0.2, spray: 0.6, wob: 0.5 },
  sapling_fall: { bark: 'bark_beech', leaf: ['sprig_beech_fall', 'sprig_oak_fall'], h: [1.6, 4], r: [0.011, 0.022], clear: 0.16, crown: 0.85, shape: 'egg', n1: 10, n2: 2, per: 2, up: 30, low: 74, lift: 0.2, spray: 0.6, wob: 0.6 },
  sapling_fir: { bark: 'bark_dark', leaf: ['spray_fir'], h: [1.2, 3.6], r: [0.012, 0.03], clear: 0.04, crown: 0.85, shape: 'cone', n1: 0, n2: 0, per: 0, up: 40, low: 92, lift: 0.05, spray: 0.6, wob: 0.1, conifer: true, gap: 0.24 },
  brush: { bark: 'bark_dark', leaf: ['twigs_bare'], h: [1.3, 2.9], r: [0.008, 0.016], clear: 0.06, crown: 0.95, shape: 'egg', n1: 9, n2: 2, per: 1, up: 32, low: 70, lift: 0.3, spray: 0.62, wob: 0.8, bare: true, stems: 3 },
} satisfies Record<string, Species>;

export interface Limb { p: V3[]; r: number[]; level: number }
export interface Spray { at: V3; dir: V3; across: V3; size: number; tile: number; layer: string; pick: number; deep: number; /** Conifers: 0 at the trunk, 1 at the tip of a branch. */ tip?: number; /** Trees in the open: light that gets there, the share of it at the foot of the branch, and the middle its leaves look away from. */ shade?: number; foot?: number; mid?: V3 }
/** A mass of foliage: middle, radius, which foliage it is made of. */
export interface Lobe { c: V3; r: number; layer: string }
export interface Tree { s: Species; seed: number; height: number; radius: number; limbs: Limb[]; sprays: Spray[]; crown: V3; span: number; /** Set for trees that grew in the open. */ lobes?: Lobe[] }

const PROFILE = {
  round: (t: number) => Math.sqrt(Math.max(0, 1 - Math.abs((t - 0.45) / 0.58) ** 2.2)), egg: (t: number) => Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08) ** 0.72)) ** 0.75,
  cone: (t: number) => Math.max(0, 1 - t) ** 0.85 * Math.min(1, 0.4 + t * 5) + 0.05, flat: (t: number) => Math.min(1, 0.35 + t * 1.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.3) ** 2)),
};
const RAD = Math.PI / 180, GOLDEN = 2.39996;

/** One tree as a skeleton: limbs and the places of its sprays. The same skeleton gives every level of detail and its shadow. */
export function grow(s: Species, seed: number): Tree {
  const g = new Random(seed * 7919 + 13), H = g.range(...s.h), clear = s.clear * g.range(0.62, 1.2), R = g.range(...s.r) * (H / ((s.h[0] + s.h[1]) / 2)) ** 0.8, limbs: Limb[] = [], sprays: Spray[] = [], young = H < 5, prof = PROFILE[s.shape];
  const off = (v: number) => (g.next() * 2 - 1) * v;
  const limb = (from: V3, dir: V3, length: number, r: number, level: number, n: number, lift: number, rough = 0.13): Limb => {
    const p: V3[] = [from], rr = [r];
    let d = dir;
    for (let i = 0; i < n; i++) { d = unit([d[0] + off(rough), d[1] + off(rough * 0.8) + lift / n, d[2] + off(rough)]); p.push(add(p[i], d, length / n)); rr.push(Math.max(0.0012, r * (1 - (0.8 * (i + 1)) / n))); }
    const b = { p, r: rr, level };
    limbs.push(b);
    return b;
  };
  const spray = (at: V3, dir: V3, size: number, deep: number, flat: boolean | number = false, tip?: number) => {
    let a = cross3(dir, [0, 1, 0]);
    a = len(a) < 0.05 ? side(dir) : unit(a);
    sprays.push({ at, dir: unit(dir), across: spin(a, unit(dir), typeof flat === 'number' ? flat : flat ? off(0.45) : off(1.25)), size, tile: g.int(0, 3), layer: g.pick(s.leaf), pick: g.next(), deep, tip });
  };
  /** A dead branch: grey, crooked, broken off, with a few twigs left on it. */
  const dead = (at: V3, r: number, az: number, long: number) => {
    const d: V3 = [Math.cos(az), g.range(-0.35, 0.35), Math.sin(az)], b = limb(at, unit(d), long, r, 3, 5, g.range(-0.5, 0.1), 0.16), n = Math.round(long * 4.5);
    for (let k = 0; k < n; k++) { const j = g.int(1, 4), q = unit(sub(b.p[j + 1] ?? b.p[j], b.p[j - 1])), e = unit(add(q, spin(side(q), q, g.range(0, 6.28)), g.range(0.6, 1.4))); limb(b.p[j], e, long * g.range(0.12, 0.4), Math.max(0.0016, r * 0.35), 4, 2, off(0.4), 0.2); }
  };
  const stems = s.stems ?? 1;
  for (let st = 0; st < stems; st++) {
    const lean = stems > 1 ? 0.34 : young ? 0.12 : s.conifer ? 0.025 : 0.055, lx = off(lean), lz = off(lean), n = young ? 10 : 20, T: V3[] = [], a = g.range(0, 9), b = g.range(0, 9), tall = stems > 1 ? H * g.range(0.7, 1) : H, amp = s.wob * (young ? 0.12 : 0.2);
    // No broadleaf grows like a column: it swings to and fro by about its own thickness, one way for some metres, then the other. On its foot it stands upright.
    const swing = young || s.conifer ? 0 : R * Math.min(1.15, s.wob * 2.2) * g.range(0.35, 0.95), c = g.range(0, 6.28), e = g.range(1.05, 1.7) * Math.max(1, R / 0.17) ** 0.7, turn = g.range(0, 6.28), sway = (y: number, w: number, k: number) => swing * (1 - Math.exp(-((y / 1.7) ** 2))) * (Math.sin(c + w + y / (e * k)) - Math.sin(c + w));
    for (let i = 0; i <= n; i++) { const t = i / n; const y = tall * t, u = sway(y, 0, 1), v = 0.45 * sway(y, 2, 0.62); T.push([lx * y + amp * (Math.sin(a + t * 6.5) - Math.sin(a)) * t ** 0.7 + amp * 0.35 * Math.sin(b + t * 17) * t + u * Math.cos(turn) - v * Math.sin(turn), y, lz * y + amp * (Math.cos(b + t * 5.7) - Math.cos(b)) * t ** 0.7 + u * Math.sin(turn) + v * Math.cos(turn)]); }
    const thick = (t: number) => R * (1 - 0.9 * t ** (s.conifer ? 1 : 0.9)) * (1 + 0.12 * (1 - smooth(0, 0.08, t))) + 0.003, on = (t: number): V3 => { const k = Math.min(n - 1e-6, Math.max(0, t) * n), i = Math.floor(k); return lerp3(T[i], T[i + 1], k - i); };
    limbs.push({ p: T, r: T.map((_, i) => thick(i / n)), level: 0 });
    if (s.conifer) {
      let y = Math.max(clear * tall, 0.12), k = 0;
      while (y < tall * 0.985) {
        const t = y / tall, u = (t - clear) / (1 - clear), m = (young ? 5 : 5) + (g.chance(0.4) ? 1 : 0) - (u > 0.85 ? 2 : 0);
        for (let i = 0; i < m; i++) {
          const az = k * GOLDEN + (i * 2 * Math.PI) / m + off(0.35), an = (s.low + (s.up - s.low) * Math.max(0, u) ** 1.4 + off(9)) * RAD, L = Math.max(0.18, s.crown * prof(Math.max(0, u)) * g.range(0.74, 1.16)), d: V3 = [Math.cos(az) * Math.sin(an), Math.cos(an), Math.sin(az) * Math.sin(an)];
          if (g.chance(0.06)) continue;
          const b1 = limb(on(Math.min(0.995, t + off(0.006))), d, L * 0.92, thick(t) * 0.24 + 0.004, 1, 4, s.lift, 0.07), P = b1.p, along = unit(sub(P[2], P[0])), out = unit(sub(P[4], P[2])), across = unit(cross3(along, [0, 1, 0]));
          // Sprays lie along the branch like shingles, the outer ones on top.
          const z = Math.min(s.spray, L * 0.62);
          spray(lerp3(P[0], P[1], 0.5), along, L * 0.6, u, true, 0.18);
          spray(P[2], out, L * 0.62, u, true, 0.8);
          // Twigs hang from the branch like fringes: seen from the side a conifer is closed, not a row of shelves.
          spray(P[1], unit([along[0], along[1] - 0.25, along[2]]), L * 0.62, u, (g.chance(0.5) ? 1 : -1) * g.range(0.8, 1.35), 0.45);
          if (L > 0.7) spray(P[2], unit([out[0], out[1] - 0.35, out[2]]), L * 0.5, u, (g.chance(0.5) ? 1 : -1) * g.range(0.7, 1.4), 0.7);
          if (L > s.spray * 0.8) for (const e of [-1, 1]) { spray(P[1], unit(add(along, across, e * 0.85)), z * 0.8, u, true, 0.5); spray(P[2], unit(add(out, across, e * 0.8)), z * 0.7, u, true, 0.85); }
          if (L > s.spray * 1.7) for (const e of [-1, 1]) spray(P[3], unit(add(out, across, e * 0.7)), z * 0.6, u, true, 1);
        }
        y += (s.gap ?? 0.45) * g.range(0.7, 1.3) * (1 - 0.45 * u); k++;
      }
      for (let i = 0; i < (s.inner ?? 0) * tall * (1 - clear); i++) { const u = g.next() ** 1.3, t = clear + (1 - clear) * u, w = s.crown * prof(u), a = g.range(0, 6.28), q = on(Math.min(0.99, t)); spray([q[0] + Math.cos(a) * w * 0.12, q[1] + w * 0.25, q[2] + Math.sin(a) * w * 0.12], unit([Math.cos(a), g.range(-1.1, -0.3), Math.sin(a)]), Math.max(0.35, w * g.range(0.75, 1.05)), 0, off(1.5), 0); }
      spray(on(0.95), [0, 1, 0], Math.min(0.7, tall * 0.12), 1); spray(on(0.95), [0.1, 1, 0.1], Math.min(0.6, tall * 0.1), 1);
    } else {
      // Some trunks split into two leaders; the crown then grows on both.
      const split = !young && g.chance(s.fork ?? 0) ? g.range(clear * 0.75, clear * 1.15) : 0, lead: { on: (t: number) => V3; r: (t: number) => number }[] = [{ on, r: thick }];
      if (split) {
        const az = g.range(0, 6.28), base = on(split), up = unit(sub(on(split + 0.05), base)), d = unit([up[0] + Math.cos(az) * 0.42, up[1], up[2] + Math.sin(az) * 0.42]), b2 = limb(base, d, tall * (1 - split) * 0.88, thick(split) * 0.78, 0.5 as number, 12, 0.35, 0.06);
        lead.push({ on: (t) => { const k = Math.min(11.999, clamp((t - split) / (1 - split)) * 12), i = Math.floor(k); return lerp3(b2.p[i], b2.p[i + 1], k - i); }, r: (t) => thick(split) * 0.78 * (1 - 0.85 * clamp((t - split) / (1 - split))) });
      }
      for (let i = 0; i < s.n1; i++) {
        const u = (i + g.next() * 0.7) / s.n1, t = clear + (0.985 - clear) * u ** 0.85, az = i * GOLDEN + off(0.6), an = (s.low + (s.up - s.low) * u + off(11)) * RAD, L = Math.max(young ? 0.14 : 0.4, s.crown * prof(u) * g.range(0.7, 1.22)), d: V3 = [Math.cos(az) * Math.sin(an), Math.cos(an), Math.sin(az) * Math.sin(an)], l = lead[t > split + 0.05 && i % 2 ? lead.length - 1 : 0];
        const b1 = limb(l.on(t), d, L, Math.min(l.r(t) * 0.6, 0.012 * (young ? 0.35 : 1) + L * 0.017), 1, 7, s.lift), m = Math.max(1, Math.round(s.n2 * Math.min(1.3, L / s.crown + 0.25)));
        for (let j = 0; j < m; j++) {
          const v = 0.22 + (0.75 * (j + g.next() * 0.6)) / m, k = Math.min(6, Math.floor(v * 7)), q = b1.p[k], dd = unit(sub(b1.p[k + 1], q)), ax = spin(side(dd), dd, g.range(0, 6.28)), e = unit(add([dd[0] * 0.72, dd[1] * 0.72, dd[2] * 0.72], ax, 0.68)), l2 = L * (0.3 + 0.34 * (1 - v)) * g.range(0.7, 1.25) + (young ? 0.05 : 0.15);
          const b2 = limb(q, unit([e[0], e[1] + 0.15 + s.lift * 0.3, e[2]]), l2, b1.r[k] * 0.55, 2, 4, s.lift * 0.7);
          for (let c = 0; c < s.per; c++) {
            const w = (c + 0.35 + g.next() * 0.4) / s.per, z = Math.min(3, Math.floor(w * 4));
            let cd = unit(sub(b2.p[z + 1], b2.p[z]));
            if (c < s.per - 1) cd = unit(add(cd, spin(side(cd), cd, g.range(0, 6.28)), 0.8));
            spray(lerp3(b2.p[z], b2.p[z + 1], (w * 4) % 1), cd, s.spray * g.range(0.75, 1.15) * Math.min(1, 0.55 + (L / s.crown) * 0.6), u);
          }
        }
        spray(b1.p[6], unit(sub(b1.p[7], b1.p[6])), s.spray * g.range(0.8, 1.1), u);
      }
    }
    for (let i = 0; i < (s.dead ?? 0) * g.range(0.6, 1.3); i++) { const t = g.range(s.conifer ? 0.05 : 0.08, Math.max(clear * 1.05, 0.12)), long = (s.conifer ? g.range(0.35, 1.5) : g.range(0.25, 1.3)) * (0.5 + t / (clear || 0.3)) * (young ? 0.3 : 1); dead(on(t), Math.min(0.017, 0.004 + long * 0.008) * g.range(0.7, 1.4), g.range(0, 6.28), long); }
  }
  return { s, seed, height: H, radius: R, limbs, sprays, crown: [0, (H * (clear + 1)) / 2, 0], span: s.crown };
}

/** How wide one repeat of each bark is, and how tall, in metres. */
export const BARK: Record<string, [number, number]> = { bark_oak: [0.5, 1], bark_pine: [0.9, 0.9], bark_moss: [1.1, 1.1], bark_beech: [0.8, 0.8], bark_dark: [0.8, 0.8], bark_birch: [0.55, 0.55] };

/** How far a trunk bulges at an angle, as a share of its radius: no tree is round. */
const lobed = (w: number, seed: number, high: number): number => { const ph = (seed * 1.37) % 6.28; return 0.05 * Math.sin(3 * w + ph + high * 0.4) + 0.035 * Math.sin(5 * w - ph * 2 - high * 0.7) + 0.03 * Math.sin(2 * w + high * 2.1 + ph); };
/** By how much of its radius a trunk spreads into roots, and all of its outline: what closes a trunk has to follow it. */
const rooted = (w: number, seed: number, high: number, roots: number): number => { const ph = (seed * 1.37) % 6.28; return roots * Math.exp(-high / 0.32) * Math.max(0, Math.sin(2.5 * w + ph + 0.8 * Math.sin(w + ph))) ** 2.4; };
const flared = (high: number, roots: number): number => 0.34 * Math.exp(-high / 0.55) * Math.min(1, roots);
export const girth = (w: number, seed: number, high: number, roots: number): number => 1 + lobed(w, seed, high) + flared(high, roots) + rooted(w, seed, high, roots);
/** A tapering tube. Trunks get lobes, roots and dents; `round` = sides, `n` = rings, or `rings`: at which points of its line they sit. */
export function tube(o: Mold, b: { p: V3[]; r: number[]; level: number }, round: number, n: number, H: number, tile: [number, number], layer: number, seed: number, roots = 0, lift = 0, dim = Infinity, rings?: readonly number[]): void {
  const m = b.p.length - 1, P: V3[] = [], R: number[] = [], trunk = b.level === 0, base = o.count, ph = (seed * 1.37) % 6.28;
  if (trunk && !lift) {
    // Rings sit on the skeleton's own points, so every level of detail and the shadow follow exactly the same line. Close up the foot gets extra ones.
    const at = rings ?? [...new Set(Array.from({ length: Math.min(n, m) + 1 }, (_, i) => (n >= m ? i : Math.round((i / n) ** 1.6 * m))))].flatMap((k) => (n > m && k < 2 ? [k, k + 0.12, k + 0.28, k + 0.5, k + 0.72] : [k]));
    for (const k of at) { const j = Math.min(m - 1, Math.floor(k)); P.push(lerp3(b.p[j], b.p[j + 1], k - j)); R.push(b.r[j] + (b.r[j + 1] - b.r[j]) * (k - j)); }
    P[0] = [P[0][0], P[0][1] - 0.35, P[0][2]];
    n = P.length - 1;
  } else for (let i = 0; i <= n; i++) { const k = Math.min(m - 1e-6, (i / n) * m), j = Math.floor(k); P.push(lerp3(b.p[j], b.p[j + 1], k - j)); R.push(b.r[j] + (b.r[j + 1] - b.r[j]) * (k - j)); }
  const reps = Math.max(1, Math.round((2 * Math.PI * R[Math.min(1, n)]) / tile[0])), vs = (reps * tile[0]) / (2 * Math.PI * R[Math.min(1, n)]) / tile[1];
  let x: V3 | null = null, L = 0;
  for (let i = 0; i <= n; i++) {
    const d = unit(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    x = x ? unit(add(x, d, -dot3(x, d))) : side(d);
    const y = cross3(d, x), hy = Math.max(0, P[i][1]), sway = trunk ? (hy / H) ** 2 * 0.5 : (hy / H) ** 1.5 * 0.55 + (b.level >= 1 ? (0.1 * i) / n : 0);
    if (i) L += len(sub(P[i], P[i - 1]));
    const wide = trunk && roots ? flared(hy, roots) : 0;
    const shade = (trunk ? 0.55 + 0.45 * smooth(-0.1, 0.9, hy) : 1) * (hy > dim ? 0.5 : 1);
    for (let s = 0; s <= round; s++) {
      const a = (s / round) * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), w = (s % round) / round * 2 * Math.PI;
      const lobes = trunk ? lobed(w, seed, hy) : 0, root = trunk && roots ? rooted(w, seed, hy, roots) : 0;
      const r = R[i] * (1 + lobes + wide + root), nx = x[0] * c + y[0] * q, ny = x[1] * c + y[1] * q, nz = x[2] * c + y[2] * q, tilt = trunk ? (wide + root * 1.2) * 0.8 : 0;
      const N = unit([nx, ny + tilt, nz]);
      o.vert(P[i][0] + nx * r, P[i][1] + ny * r, P[i][2] + nz * r, N[0], N[1], N[2], (s / round) * reps, L * vs, sway, ph / 6.28, shade * (1 - 0.35 * Math.min(1, root)), layer);
    }
  }
  for (let i = 0; i < n; i++) for (let s = 0; s < round; s++) { const a = base + i * (round + 1) + s, c = a + round + 1; o.tri(a, a + 1, c); o.tri(a + 1, c + 1, c); }
}

/** Where a spray's picture is on its sheet: four per sheet, standing on the middle of the lower edge. */
const TILES = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const;
export function card(o: Mold, c: { at: V3; dir: V3; across: V3; size: number; tile: number }, layer: number, n: number, puff: number, middle: V3, sway: number, shade: number, bend = 0.12, droop = 0, foot = 1, /** How far both sides hang down from the twig in the middle, as a share of the size: no board. */ fold = 0): void {
  const N = unit(cross3(c.across, c.dir)), base = o.count, [u, v] = TILES[c.tile], e = 0.004, cols = fold ? [0, 0.5, 1] : [0, 1], m = cols.length, D = unit(N[1] < 0 ? [-N[0], -N[1], -N[2]] : N);
  for (let i = 0; i <= n; i++) {
    const f = i / n, q = add(add(c.at, c.dir, c.size * f * 0.98), N, bend * c.size * (f * f - f * 0.35));
    q[1] -= droop * c.size * f * f;
    for (const k of cols) {
      const w = k * 2 - 1, p = add(add(q, c.across, (k - 0.5) * c.size * (1 - fold * 0.4)), D, fold ? -fold * c.size * Math.abs(w) * (0.4 + 0.6 * f) : 0), F = fold ? unit(add(D, c.across, w * fold * 2)) : N, out = unit([p[0] - middle[0], (p[1] - middle[1]) * 0.8 + 0.6, p[2] - middle[2]]), g = dot3(F, out) < 0 ? -1 : 1, nn = unit([F[0] * g * (1 - puff) + out[0] * puff, F[1] * g * (1 - puff) + out[1] * puff, F[2] * g * (1 - puff) + out[2] * puff]);
      o.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], u + e + (0.5 - 2 * e) * k, v + 0.5 - e - (0.5 - 2 * e) * f, sway + 0.22 * f, (c.at[0] * 0.37 + c.at[2] * 0.61 + 9) % 1, shade * (foot + (1 - foot) * Math.min(1, f * 1.5)), layer);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const a = base + i * m + k; o.quad(a, a + 1, a + m + 1, a + m); }
}

/** Which points of its line a simpler trunk needs so that it leaves the true one nowhere by more than `slack`: many round a bend, two for a mast. */
function bends(b: Limb, slack: (k: number) => number): number[] {
  const keep = [0, b.p.length - 1], cut = (i: number, j: number): void => {
    let worst = 1, at = 0; for (let k = i + 1; k < j; k++) { const f = (b.p[k][1] - b.p[i][1]) / (b.p[j][1] - b.p[i][1]), q = lerp3(b.p[i], b.p[j], f), off = Math.hypot(b.p[k][0] - q[0], b.p[k][2] - q[2]) / slack(k); if (off > worst) { worst = off; at = k; } }
    if (at) { keep.push(at); cut(i, at); cut(at, j); }
  };
  cut(0, b.p.length - 1);
  return keep.sort((a, c) => a - c);
}
export type Layers = (id: string) => number;
/** Level 0 to 3 of a tree, as parts for the bark and the leaf material. */
export function shapeTree(t: Tree, level: 0 | 1 | 2 | 3, bark: Layers, leaf: Layers): Look {
  const { s, height: H } = t, B = new Mold(), L = new Mold(), tile = BARK[s.bark], bl = bark(s.bark), young = H < 5, big = t.radius > 0.09;
  if (!(t.lobes && young && level)) for (const b of t.limbs) {
    if (b.level === 0) tube(B, b, young ? [5, 4, 3, 3][level] : big ? [16, 9, 6, 4][level] : [8, 6, 4, 3][level], young ? [6, 4, 2, 1][level] : [22, 10, 5, 3][level], H, tile, bl, t.seed, level < 3 ? (s.roots ?? 0) * (t.lobes ? 0.35 : 1) : 0, 0, s.conifer ? t.crown[1] * 2 - H + 0.4 : Infinity, young || !level ? undefined : bends(b, (k) => b.r[k] * [0, 0.25, 0.7, 1.6][level]));
    else if (b.level < 1) tube(B, b, [9, 6, 4, 3][level], [9, 5, 3, 2][level], H, tile, bl, t.seed);
    else if (b.level === 1) { if (level === 0) tube(B, b, young ? 3 : s.conifer ? 3 : 5, s.conifer ? 3 : 6, H, tile, bl, t.seed); else if (level === 1) tube(B, b, 3, s.conifer ? 2 : 3, H, tile, bl, t.seed); else if (level === 2 && !s.conifer && b.r[0] > 0.02) tube(B, b, 3, 2, H, tile, bl, t.seed); }
    else if (b.level === 2) { if (level === 0 || (level === 1 && s.bare)) tube(B, b, 3, level ? 1 : 3, H, tile, bl, t.seed); }
    else if (level === 0) tube(B, b, 3, b.level === 3 ? 4 : 2, H, tile, bl, t.seed); else if (level === 1 && b.level === 3) tube(B, b, 3, 2, H, tile, bl, t.seed);
  }
  const foot = t.crown[1] * 2 - H - t.span * (s.conifer ? 1.2 : 0.45); // normals fan out from below the crown: light comes from above
  const want = [Infinity, 0.5, 0.2, 0.075][level], few = Math.max(young ? 6 : 14, Math.round(t.sprays.length * want)), keep = Math.min(1, few / t.sprays.length), list = keep < 1 ? t.sprays.filter((c) => c.pick < keep) : t.sprays, wide = keep < 1 ? Math.min([1, 1.36, 2.0, 2.9][level], (1 / keep) ** 0.46) : 1, puff = s.bare ? 0 : s.conifer ? 0.3 : 0.5;
  if (t.lobes) { // in the open: all of it up close, three sprigs in four from a dozen metres on, then fewer and larger ones
    const [sprigs, larger, branches, wider] = [[1, 1, 1, 1], [0.75, 1.08, 1, 1], [0.42, 1.28, 0.68, 1.16], [0.42, 1.28, 0.68, 1.16]][level];
    for (const c of t.sprays) { if (c.pick > (c.deep ? sprigs : branches)) continue; const k = c.deep ? larger : wider; card(L, { ...c, size: c.size * k, at: add(c.at, c.dir, -c.size * (k - 1) * 0.5) }, leaf(c.layer), level || c.deep ? 1 : 2, 0.72, c.mid!, (Math.max(0, c.at[1]) / Math.max(4, H)) ** 1.5 * 0.5, c.shade!, 0.14, 0, c.foot); }
    return { bark: B, leaf: L };
  }
  for (const c of list) {
    const deep = clamp(Math.hypot(c.at[0], c.at[2]) / (t.span * 0.8)), shade = s.bare ? 0.85 + 0.3 * c.pick : s.inner && c.tip !== undefined ? (0.14 + 0.98 * c.tip) * (0.86 + 0.28 * c.pick) : 0.5 + 0.5 * Math.max(deep, c.deep ** 2);
    card(L, { ...c, size: c.size * wide }, leaf(c.layer), level === 0 ? 2 : 1, puff, [0, foot, 0], (Math.max(0, c.at[1]) / H) ** 1.5 * 0.55, shade, s.conifer ? -0.1 : 0.12, s.conifer ? 0.08 : s.bare ? 0 : 0.1, 1, s.conifer && !level ? 0.1 + 0.16 * ((c.pick * 7.3) % 1) : 0);
  }
  return L.count ? { bark: B, leaf: L } : { bark: B };
}

/** What rays see of a tree: a slim trunk, and a loose cloud of cards that stops its share of light. */
export function shadowTree(t: Tree): { trunk: Mold; crown: Mold | null; cover: number } {
  const T = new Mold(), C = new Mold(), { s, height: H } = t, young = H < 5;
  // Well inside the drawn bark: a surface must not stand in its own shadow.
  for (const b of t.limbs) if (b.level < 1) tube(T, { ...b, r: b.r.map((r) => Math.max(0.003, r * 0.74)) }, young ? 3 : 5, 3, H, [1, 1], 0, t.seed, (s.roots ?? 0) * 0.35, 0, Infinity, b.level ? undefined : bends(b, (k) => (young ? 0.07 + b.r[k] : Math.max(0.005, b.r[k] * (b.p[k][1] < 7 ? 0.08 : 0.6)))));
  if (s.bare && !young) for (const b of t.limbs) if (b.level === 1 && b.r[0] > 0.028) tube(C, b, 3, 1, H, [1, 1], 0, t.seed);
  if (t.lobes) { // ragged discs inside each mass of leaves: their shadows have no corners, and the leaves on its skin stay in the sun
    const g = new Random(t.seed + 5), many = young ? 2 : 5, disc = (c: V3, r: number, lo: number, hi: number) => { const N = unit([g.range(-1, 1), g.range(-0.2, 1), g.range(-1, 1)]), x = side(N), y = cross3(N, x), b = C.count, m = 7, a0 = g.range(0, 6.28); C.vert(c[0], c[1], c[2], N[0], N[1], N[2], 0, 0, 0, 0, 1, 0); for (let k = 0; k < m; k++) { const a = a0 + (k / m) * 6.2832, q = r * g.range(lo, hi), p = add(add(c, x, Math.cos(a) * q), y, Math.sin(a) * q); C.vert(p[0], p[1], p[2], N[0], N[1], N[2], 0, 0, 0, 0, 1, 0); } for (let k = 0; k < m; k++) C.tri(b, b + 1 + k, b + 1 + ((k + 1) % m)); }, away = (): V3 => unit([g.range(-1, 1), g.range(-1, 1), g.range(-1, 1)]);
    for (const l of t.lobes) for (let i = 0; i < many; i++) disc(add(l.c, away(), l.r * 0.42 * g.next()), l.r, 0.42, 0.72);
    // More of them in the heart: they keep the sun from the far side and from the ground, not from the side it shines on.
    const low = Math.min(...t.lobes.map((l) => l.c[1])), high = Math.max(...t.lobes.map((l) => l.c[1])), W = Math.min(t.span, (high - low) * 0.9);
    if (!young) for (let i = 0; i < 46; i++) { const o = away(), q = t.span * 0.5 * Math.sqrt(g.next()); disc([o[0] * q, low + (high - low) * ((i + 0.5) / 46), o[2] * q], W, 0.17, 0.36); }
    return { trunk: T, crown: C, cover: 0.68 }; // together they let about a third of the sunlight through, the leaves as drawn a fifth
  }
  const n = young ? 7 : s.inner ? 40 : s.conifer ? 26 : 30, keep = n / Math.max(n, t.sprays.length), list = t.sprays.filter((c) => c.pick < keep), wide = Math.min(young ? 2 : 3.1, (1 / keep) ** 0.5), area = list.reduce((a, c) => a + (c.size * wide * 0.62) ** 2 * 1.15, 0);
  // How dark it is in a wood depends on how much of the sky a crown covers, not on how large its pictures are.
  const fit = young || !isBranch(s.leaf[0]) ? 1 : Math.min(1, Math.sqrt(Math.max(45, 4.1 * s.crown ** 2) / Math.max(1, area)));
  for (const c of list) { // the middle of the spray only: its corners are empty
    const z = c.size * wide * 0.62 * fit, a = add(c.at, c.dir, c.size * 0.5 - z * 0.57), b = C.count, N = unit(cross3(c.across, c.dir));
    for (const [i, j] of [[-0.5, 0], [0.5, 0], [0.5, 1.15], [-0.5, 1.15]] as const) { const p = add(add(a, c.dir, z * j), c.across, z * i); C.vert(p[0], p[1], p[2], N[0], N[1], N[2], 0, 0, 0, 0, 1, 0); }
    C.quad(b, b + 1, b + 2, b + 3);
  }
  return { trunk: T, crown: C.count ? C : null, cover: s.bare ? 0.16 : 0.55 };
}
