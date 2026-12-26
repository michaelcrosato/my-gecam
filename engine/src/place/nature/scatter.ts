import { Random } from '../../core/random.ts';
import { cross3, Mold, spin, sub, unit, type V3 } from './mold.ts';

/** Colours of small things, linear, by the number that their vertices carry; 0 is that of the ground they lie on, or of what grows there. */
export const PAINT: readonly V3[] = [[1, 1, 1], [0.11, 0.055, 0.022], [0.19, 0.115, 0.035], [0.075, 0.05, 0.032], [0.062, 0.049, 0.037], [0.34, 0.325, 0.29], [0.36, 0.16, 0.05], [0.3, 0.29, 0.28], [0.012, 0.012, 0.013], [0.17, 0.14, 0.07], [0.72, 0.75, 0.8], [0.085, 0.06, 0.038]];
const LEAF = 1, TWIG = 4, PAPER = 5, FILTER = 6, METAL = 7, DARK = 8, STRAW = 9;

/** Blades from one spot: bent strips of two pieces and a tip, shaded towards the foot. `dry`: how many of them are straw. */
export function tussock(seed: number, o: { count: number; tall: number; wide: number; spread: number; lean: number; dry: number }): Mold {
  const r = new Random(seed * 67 + 5), m = new Mold(); for (let i = 0; i < o.count; i++) {
    const a = r.range(0, 6.283), q = Math.sqrt(r.next()) * o.spread, x = Math.cos(a) * q, z = Math.sin(a) * q, h = o.tall * r.range(0.45, 1.15), w = o.wide * r.range(0.7, 1.3) * 0.5, b = o.lean > 0.7 ? a + r.bell(0.9) : r.range(0, 6.283), D = [Math.cos(b), Math.sin(b)], lean = o.lean * r.range(0.25, 1.1), N = unit([D[0] * 0.3, 1, D[1] * 0.3]), dry = r.chance(o.dry), shade = r.range(0.75, 1.3) * (dry ? 1 : 1.06), n = m.count;
    for (const [e, y, s, dim] of [[-1, 0, 1, 0.5], [1, 0, 1, 0.5], [-1, 0.5, 0.9, 0.9], [1, 0.5, 0.9, 0.9], [0, 0.96, 0, 1.2]]) { const f = h * lean * y * y; m.vert(x + D[0] * f - D[1] * w * s * e, h * y * (1 - 0.35 * lean * y) - 0.004, z + D[1] * f + D[0] * w * s * e, N[0], N[1], N[2], 0, 0, 0.03 * o.tall * 10 * y * y, i * 0.37, shade * dim, dry ? STRAW : 0); }
    m.quad(n, n + 1, n + 3, n + 2); m.tri(n + 2, n + 3, n + 4);
  }
  return m;
}
/** A hand's breadth of mown grass: many blades of one triangle each, dark at the foot, no two of one length. `wide`: coarser, for farther off. */
export function turf(seed: number, count: number, wide = 1): Mold {
  const r = new Random(seed * 71 + 9), m = new Mold(); for (let i = 0; i < count; i++) {
    const a = r.range(0, 6.283), q = Math.sqrt(r.next()) * 0.09 * wide, x = Math.cos(a) * q, z = Math.sin(a) * q, h = r.range(0.03, 0.075) * (0.6 + 0.4 * wide), w = r.range(0.0035, 0.0065) * wide, b = r.range(0, 6.283), f = h * r.range(0.3, 1.2), c = Math.cos(b), s = Math.sin(b), dry = r.chance(0.16), tone = r.range(0.7, 1.35), N = unit([c * 0.35, 1, s * 0.35]), n = m.count;
    m.vert(x - s * w, -0.004, z + c * w, ...N, 0, 0, 0, 0, tone * 0.38, dry ? STRAW : 0); m.vert(x + s * w, -0.004, z - c * w, ...N, 0, 0, 0, 0, tone * 0.38, dry ? STRAW : 0); m.vert(x + c * f, h, z + s * f, ...N, 0, 0, 0.012, i * 0.37, tone * 1.25, dry ? STRAW : 0); m.tri(n, n + 1, n + 2);
  }
  return m;
}
const PHI = (1 + Math.sqrt(5)) / 2, BALL: V3[] = ([[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]] as V3[]).map(unit), FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
/** A stone with a width of about 1: broken faces, or (`round`) washed smooth; its foot is dark, where the ground keeps the light away. */
function stone(m: Mold, r: Random, at: V3, size: number, round: number): void {
  const tall = r.range(0.45, 0.75), long = r.range(1, 1.45), turn = r.range(0, 6.283), P = BALL.map((v): V3 => { const k = r.range(0.72, 1.12) * 0.5 * size, q = spin([v[0] * k * long, v[1] * k * tall, v[2] * k], [0, 1, 0], turn); return [q[0] + at[0], q[1] + at[1] + size * tall * 0.24, q[2] + at[2]]; }), tone = r.range(0.7, 1.35);
  for (const f of FACES) { const [a, b, c] = f.map((i) => P[i]), N = unit(cross3(sub(b, a), sub(c, a))); if (N[1] < -0.75) continue; const n = m.count; f.forEach((i) => { const s = unit([N[0] + BALL[i][0] * round, N[1] + BALL[i][1] * round, N[2] + BALL[i][2] * round]), up = Math.min(1, Math.max(0, (P[i][1] - at[1]) / (size * 0.32))); m.vert(...P[i], ...s, 0, 0, 0, 0, tone * (0.45 + 0.6 * up), 0); }); m.tri(n, n + 1, n + 2); }
}
export function pebble(seed: number, round: number): Mold { const m = new Mold(); stone(m, new Random(seed * 53 + 11), [0, 0, 0], 1, round); return m; }
/** Grains over a hand's breadth: broken bits with a ridge, enough for something of a centimetre. */
export function grit(seed: number, count: number, spread: number, size: number): Mold {
  const r = new Random(seed * 41 + 7), m = new Mold(); for (let i = 0; i < count; i++) {
    const a = r.range(0, 6.283), q = Math.sqrt(r.next()) * spread, x = Math.cos(a) * q, z = Math.sin(a) * q, s = size * r.range(0.35, 1) * (r.chance(0.12) ? 1.6 : 1), t = r.range(0, 6.283), tone = r.range(0.55, 1.45), at = (b: number, l: number, y: number): V3 => [x + Math.cos(b + t) * l * s, y * s, z + Math.sin(b + t) * l * s * 0.75], ring = [0.3, 1.4, 2.6, 3.7, 5.1].map((b) => at(b, r.range(0.5, 0.8), -0.12)), top = [at(0.6, r.range(0.15, 0.35), r.range(0.3, 0.55)), at(3.6, r.range(0.15, 0.35), r.range(0.25, 0.5))];
    for (const [i0, i1, i2] of [[5, 1, 0], [5, 2, 1], [5, 6, 2], [6, 3, 2], [6, 4, 3], [6, 0, 4], [6, 5, 0]]) { const P = [i0, i1, i2].map((k) => (k > 4 ? top[k - 5] : ring[k])), N = unit(cross3(sub(P[1], P[0]), sub(P[2], P[0]))), o = m.count; if (N[1] < 0) N.forEach((_, k) => { N[k] *= -1; }); P.forEach((p, k) => m.vert(...p, ...N, 0, 0, 0, 0, tone * ([i0, i1, i2][k] > 4 ? 1.08 : 0.5), 0)); m.tri(o, o + 1, o + 2); }
  }
  return m;
}
/** Fallen leaves: folded along the middle, curled up at the edge and at the tip. */
export function leaves(seed: number, count: number, spread: number): Mold {
  const r = new Random(seed * 29 + 3), m = new Mold(); for (let i = 0; i < count; i++) {
    const a = r.range(0, 6.283), q = Math.sqrt(r.next()) * spread, l = r.range(0.035, 0.075), w = l * r.range(0.34, 0.52), fold = r.range(0.1, 0.6) * (r.chance(0.3) ? -1 : 1), curl = r.range(0, 0.9), turn = r.range(0, 6.283), tilt = r.bell(0.35), kind = LEAF + r.int(0, 2), tone = r.range(0.6, 1.35), X = Math.cos(a) * q, Z = Math.sin(a) * q, n = m.count, high = Math.abs(fold) * w + 0.004;
    const put = (u: number, v: number): void => { const wide = Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.06)) ** 0.8 * (1 + 0.16 * Math.sin(u * 17 + i)), x = v * w * wide, y = Math.abs(x) * fold + curl * l * (u - 0.45) ** 2 * 1.3 + (u - 0.5) * tilt * l + high, z = (u - 0.5) * l, p = spin([x, Math.max(0.002, y), z], [0, 1, 0], turn), N = spin(unit([-v * fold, 1, -tilt - curl * (u - 0.45)]), [0, 1, 0], turn); m.vert(p[0] + X, p[1], p[2] + Z, ...N, 0, 0, 0.002, i * 0.6, tone * (v ? 1 : 0.72), kind); };
    for (const u of [0, 0.3, 0.68, 1]) for (const v of [-1, 0, 1]) put(u, v); for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) { const o = n + k * 3 + j; m.quad(o, o + 1, o + 4, o + 3); }
  }
  return m;
}
/** A line of edges with three sides, thick as given at its ends. */
function stick(m: Mold, way: readonly V3[], a: number, b: number, tone: number, kind: number): void {
  way.forEach((p, i) => { const D = unit(sub(way[Math.min(way.length - 1, i + 1)], way[Math.max(0, i - 1)])), S = unit(cross3(D, [0, 1, 0])), U = cross3(S, D), w = a + (b - a) * (i / (way.length - 1)); for (let k = 0; k < 3; k++) { const t = k * 2.094 + 0.5, N: V3 = [0, 1, 2].map((c) => S[c] * Math.cos(t) + U[c] * Math.sin(t)) as V3; m.vert(p[0] + N[0] * w, p[1] + N[1] * w, p[2] + N[2] * w, ...N, 0, 0, 0, 0, tone * (N[1] < -0.2 ? 0.5 : 1), kind); } if (i) { const o = m.count - 6; for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; m.quad(o + k, o + j, o + 3 + j, o + 3 + k); } } });
}
/** A twig, about 25 cm: crooked, with a side shoot. */
export function twig(seed: number): Mold {
  const r = new Random(seed * 31 + 17), m = new Mold(), l = r.range(0.16, 0.3), way: V3[] = []; let y = 0.004; for (let i = 0; i < 5; i++) { way.push([r.bell(0.012) + 0.03 * Math.sin(i * 1.3 + seed), y, (i / 4 - 0.5) * l]); y = Math.max(0.003, y + r.bell(0.006)); }
  const tone = r.range(0.7, 1.25); stick(m, way, 0.0042, 0.0018, tone, TWIG); for (const i of r.chance(0.6) ? [1, 3] : [2]) { const p = way[i], s = r.chance(0.5) ? 1 : -1, q = r.range(0.05, 0.1); stick(m, [p, [p[0] + s * q * 0.5, p[1] + 0.008, p[2] + q * 0.6], [p[0] + s * q * 0.8, p[1] + 0.012, p[2] + q * 1.2]], 0.0022, 0.001, tone, TWIG); }
  return m;
}
/** What people drop: a cigarette end, a crumpled scrap of paper, the cap of a bottle. */
export function dropped(what: 'butt' | 'scrap' | 'cap', seed: number): Mold {
  const r = new Random(seed * 23 + 1), m = new Mold(); if (what === 'butt') { stick(m, [[0, 0.004, -0.013], [0, 0.004, 0.004]], 0.0044, 0.0044, 0.9, PAPER); stick(m, [[0, 0.004, 0.004], [0, 0.004, 0.013]], 0.0045, 0.004, 1, FILTER); return m; }
  if (what === 'cap') { const n = 9, tops = m.count; m.vert(0, 0.006, 0, 0, 1, 0, 0, 0, 0, 0, 1, METAL); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, c = Math.cos(a), s = Math.sin(a); m.vert(c * 0.0125, 0.0062, s * 0.0125, c * 0.4, 0.9, s * 0.4, 0, 0, 0, 0, 1.1, METAL); m.vert(c * 0.0155, 0, s * 0.0155, c, 0.2, s, 0, 0, 0, 0, 0.55, METAL); } for (let i = 0; i < n; i++) { const a = tops + 1 + i * 2, b = tops + 1 + ((i + 1) % n) * 2; m.tri(tops, b, a); m.quad(a, b, b + 1, a + 1); } return m; }
  const N = 4, s = r.range(0.03, 0.05), P = Array.from({ length: N * N }, (_, k): V3 => [((k % N) / (N - 1) - 0.5) * s * 2 + r.bell(0.006), Math.max(0.002, 0.008 + r.bell(0.009)), (Math.floor(k / N) / (N - 1) - 0.5) * s * r.range(1.2, 1.7)]), tone = r.range(0.6, 1.1);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) for (const f of [[0, N, 1], [1, N, N + 1]]) { const q = f.map((k) => P[j * N + i + k]), n = unit(cross3(sub(q[1], q[0]), sub(q[2], q[0]))), o = m.count; if (n[1] < 0) n.forEach((_, k) => { n[k] *= -1; }); for (const p of q) m.vert(...p, ...n, 0, 0, 0, 0, tone, PAPER); m.tri(o, o + 1, o + 2); }
  return m;
}
/** Flat crumbs of one ground on another, one or two centimetres each: enough of them, and a border has no edge any more. */
export function flakes(seed: number, count: number): Mold {
  const r = new Random(seed * 37 + 2), m = new Mold(); for (let k = 0; k < count; k++) {
    const n = r.int(4, 6), a0 = r.range(0, 6.283), q = Math.sqrt(r.next()) * 0.075, X = Math.cos(a0) * q, Z = Math.sin(a0) * q, size = 0.004 + 0.009 * r.next() ** 2, long = r.range(1, 1.9), turn = r.range(0, 6.283), c = Math.cos(turn), s = Math.sin(turn), tone = r.range(0.72, 1.25), o = m.count; m.vert(X, 0.005, Z, 0, 1, 0, 0, 0, 0, 0, tone * 1.08, 0);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, l = size * r.range(0.55, 1.25), x = Math.cos(a) * l * long, z = Math.sin(a) * l; m.vert(X + x * c - z * s, 0.001, Z + x * s + z * c, 0, 1, 0, 0, 0, 0, 0, tone * r.range(0.8, 1.05), 0); } for (let i = 0; i < n; i++) m.tri(o, o + 1 + ((i + 1) % n), o + 1 + i);
  }
  return m;
}
/** A crack in hard ground: a jagged line with branches, some millimetres wide and a hair above it. */
export function crack(seed: number): Mold {
  const r = new Random(seed * 19 + 29), m = new Mold(), run = (at: V3, turn: number, n: number, wide: number): void => {
    let p = at, a = turn, last = -1; for (let i = 0; i <= n; i++) { const w = wide * (1 - i / (n + 0.6)) * r.range(0.6, 1.3) + 0.0008, S = [Math.sin(a), -Math.cos(a)], k = m.count; for (const s of [-1, 1]) m.vert(p[0] + S[0] * w * s, 0.0025, p[2] + S[1] * w * s, 0, 1, 0, 0, 0, 0, 0, 1, DARK); if (last >= 0) m.quad(last, k, k + 1, last + 1); last = k; if (n > 6 && i > 1 && i < n - 1 && r.chance(0.2)) run(p, a + (r.chance(0.5) ? 1 : -1) * r.range(0.6, 1.2), r.int(3, 5), w * 0.6); a = turn + (a - turn) * 0.6 + r.bell(0.55); const l = r.range(0.04, 0.11); p = [p[0] + Math.cos(a) * l, 0, p[2] + Math.sin(a) * l]; }
  };
  const turn = r.range(0, 6.283); run([0, 0, 0], turn, r.int(9, 13), 0.004); run([0, 0, 0], turn + Math.PI, r.int(7, 12), 0.004); return m;
}
