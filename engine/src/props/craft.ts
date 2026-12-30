import { type BufferAttribute, type BufferGeometry, ExtrudeGeometry, Group, Matrix4, type Mesh, type MeshStandardMaterial, Object3D, Path, Shape, type Texture, Vector2, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Random } from '../core/random.ts';
import { type Block, type Finish, type Look, onSheet } from '../place/buildings/look.ts';
import { Builder, type V3 } from '../place/buildings/mesh.ts';

export type Mat = MeshStandardMaterial;
export type P2 = readonly [number, number];
/** What a colour like '#8f6244' is in light, for tints of white materials. */
export const lit = (s: string): V3 => { const l = (i: number) => { const v = parseInt(s.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [l(1), l(3), l(5)]; };
/** So much of the light that falls on it any skin gives back at most, wherever it is brightest: with more, light would grow on its way from wall to wall. */
export const MOST = 0.88;
/**
 * Pictures of the library as patterns for things of any colour: how bright their brightest spot is and how bright they are on average, in light, and how far red, green and blue go apart where they are dark. Only their light and dark is taken. The colour
 * that was asked for is the colour of the skin itself, never more than white: the rays, which know no nodes and in a large place no pictures, take just that for the light it throws on what is around it.
 */
const PATTERNS = { plywood: { high: 0.1983, mean: 0.1342, apart: [0.86, 1, 1.18] }, fabric_linen: { high: 0.417, mean: 0.396, apart: [1, 1, 1] }, leather_brown: { high: 0.0555, mean: 0.0371, apart: [0.88, 1, 1.1] } } as const;
type Patterned = Mat & { pattern?: Texture | null; patternDeep?: Vector4; patternLift?: Vector3 };
/** A colour as it was asked for, or as bright as a thing may be. */
const soft = (s: string): string => { const l = lit(s), over = Math.max(...l) / 0.84; return over <= 1 ? s : `#${l.map((v) => { const x = v / over; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('')}`; };
const { dot, float, materialColor, materialReference, max, min, vec3, vec4 } = TSL as unknown as Record<string, any>, drawnOver = new WeakMap<object, unknown>(), PLAIN = {};
/** The nodes that draw a pattern over a colour, and over its stains (`base`), if it has any: one set for all things, what differs is asked of the material. */
function drawn(base: any): unknown {
  let n = drawnOver.get(base ?? PLAIN); if (n) return n; const deep = materialReference('patternDeep', 'vec4'), bright = min(dot(materialReference('pattern', 'texture').rgb, vec3(0.2126, 0.7152, 0.0722)).mul(deep.w), 1); n = vec4((base ? base.rgb : materialColor.rgb).mul(max(vec3(1, 1, 1).sub(deep.xyz.mul(float(1).sub(bright))), 0)).mul(materialReference('patternLift', 'vec3')), 1); drawnOver.set(base ?? PLAIN, n as object); return n;
}
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** Letters and figures as strokes on a grid of 4 by 6, points as pairs of digits: chalk on a slate, stencils on a crate, a name on a strip of tape. */
const STROKES: Record<string, string> = {
  A: '002640 1232', B: '000636454433 03334241300 00', C: '4536160501103041', D: '00062645412000', E: '46060040 0333', F: '460600 0333', G: '45361605011030414323', H: '0006 4046 0343', I: '1030 1636 2026', J: '3631201001', K: '0006 460340', L: '060040', M: '0006234640', N: '00064046', O: '160501103041453616', P: '00063645443303', Q: '160501103041453616 2240', R: '00063645443303 2340',
  S: '451605133342301001', T: '0646 2620', U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040', 0: '160501103041453616', 1: '152620 1030', 2: '05163645440040', 3: '051636454433 13334241301001', 4: '30360242', 5: '460603334241301001', 6: '4536160501103041423303', 7: '064610', 8: '130405163645443313020110304142 33', 9: '4313040516364541301001',
  '.': '2021', ':': '2122 2425', '-': '1333', '/': '0046', "'": '2624', ',': '2110', '!': '2622 2021', '?': '051636454423 2021', '+': '1333 2224', '&': '40051626341201103042', '#': '1016 3036 0242 0444', '(': '36141230', ')': '16343210', $: '4516051333423010 2026',
};
const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), D = new Vector3(), Q = new Vector3();

/** A smooth way through points: `n` steps between two of them. */
export function curve(pts: readonly V3[], n = 6, closed = false): V3[] {
  const out: V3[] = [], L = pts.length, at = (i: number): V3 => (closed ? pts[((i % L) + L) % L] : pts[clamp(i, 0, L - 1)]);
  for (let i = 0; i < (closed ? L : L - 1); i++) for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)) as V3); }
  out.push(closed ? out[0] : pts[L - 1]); return out;
}
/** Rows of a table with `n` steps between two of them, smoothly: the ribs of something carved. */
export function eased(rows: readonly (readonly number[])[], n = 4): number[][] { const L = rows.length, at = (i: number): readonly number[] => rows[clamp(i, 0, L - 1)]!, out: number[][] = []; for (let i = 0; i + 1 < L; i++) for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push(b.map((x, q) => { const y = 0.5 * (2 * x + (c[q]! - a[q]!) * t + (2 * a[q]! - 5 * x + 4 * c[q]! - d[q]!) * t2 + (3 * x - a[q]! - 3 * c[q]! + d[q]!) * t3), lo = Math.min(x, c[q]!), hi = Math.max(x, c[q]!); return clamp(y, lo - (hi - lo) * 0.08, hi + (hi - lo) * 0.08); })); } out.push([...rows[L - 1]!]); return out; }
/** The same in a plane, for outlines. */
export const bow = (pts: readonly P2[], n = 5, closed = true): P2[] => { const c = curve(pts.map(([x, y]) => [x, y, 0] as V3), n, closed).map(([x, y]) => [x, y] as P2); if (closed) c.pop(); return c; };
/** A piece of a circle: middle, radius, from and to in degrees (0 = +x, counter-clockwise). */
export const arc = (x: number, y: number, r: number, from: number, to: number, n = 10): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [x + Math.cos(a) * r, y + Math.sin(a) * r] as P2; });
/** Turns and moves: degrees about x, then y, then z. */
export const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 => { const k = Math.PI / 180; return new Matrix4().makeRotationZ(rz * k).multiply(new Matrix4().makeRotationY(ry * k)).multiply(new Matrix4().makeRotationX(rx * k)).setPosition(x, y, z); };

/**
 * A workbench for things that are made in code: the builder of houses with finer tools and finer materials, for what is seen from half a metre. Metres, +Y up, +Z the front. What is drawn inside
 * `part` can be moved by itself afterwards; `grip`, `grip2` and `tip` say where hands go and where the thing works.
 */
export class Craft extends Builder {
  readonly look: Look; readonly r: Random;
  /** 0 new .. 1 used for thirty years. */
  age: number;
  private readonly pivots = new Map<string, { at: V3; in: string; turn: V3 }>(); private readonly marks: Object3D[] = [];
  constructor(look: Look, r: Random, age = 0.45) { super(); this.look = look; this.r = r; this.age = age; this.zone = ''; }

  // ---------------------------------------------------------------- materials
  /** Stains and wear of the library lie four metres to a repeat: on a wall. On a thing in the hand they have to be as fine as it is. */
  private fine(m: Mat, size = 0.45): Mat { const x = m as unknown as { grime?: number; grimeScale?: number }; if (x.grime) x.grimeScale = ((m.userData.metres as number) ?? 1) / size; return m; }
  private o(f: Finish, wear = 1): Finish { return { ...f, age: (f.age ?? this.age) * wear, own: 'thing' }; }
  private tile(id: keyof typeof PATTERNS, c: string, f: Finish, wear: number, size: number): Mat {
    if (!this.look.has(id)) return this.paint(c, { rough: f.rough, twoSided: f.twoSided }); const m = this.look.tile(id, { ...this.o(f, wear), own: `thing ${c}` }) as Patterned; if (m.patternLift) return m;
    // Its brightest spot stays below MOST: the brighter the colour, the fainter its pattern. Down to half of it, then the colour gives way: pale wood without grain is plastic.
    const w = lit(c), { high, mean, apart } = PATTERNS[id], dark = 1 - mean / high, k = clamp(Math.min(...w.map((v, i) => (1 - v / MOST) / (apart[i]! * dark))), 0.5, 1), less = Math.min(1, ...w.map((v, i) => (MOST * (1 - k * apart[i]! * dark)) / v));
    m.color.setRGB(w[0] * less, w[1] * less, w[2] * less); m.patternDeep = new Vector4(k * apart[0], k * apart[1], k * apart[2], 1 / high); m.patternLift = new Vector3(...apart.map((a) => 1 / (1 - k * a * dark))); if (m.map) { m.pattern = m.map; m.map = null; m.colorNode = drawn(m.colorNode) as Mat['colorNode' & keyof Mat]; m.needsUpdate = true; } return this.fine(m, size);
  }
  /** Real grain, along x of what is drawn, or along the bar. */
  wood(c = '#c49a64', o: Finish = {}): Mat { return this.tile('plywood', c, { rough: 0.55, metres: 0.7, ...o }, 1, 0.6); }
  /** Paint on wood or sheet metal, enamel, varnish. */
  paint(c: string, o: Finish = {}): Mat { return this.fine(this.look.paint(soft(c), this.o({ rough: 0.42, ...o }, 0.62))); }
  plastic(c: string, o: Finish = {}): Mat { return this.fine(this.look.paint(soft(c), this.o({ rough: 0.48, ...o }, 0.6))); }
  rubber(c = '#1a1a1b', o: Finish = {}): Mat { return this.fine(this.look.paint(c, this.o({ rough: 0.86, ...o }, 0.8))); }
  metal(c = '#9a9ea2', o: Finish = {}): Mat { return this.fine(this.look.paint(soft(c), this.o({ rough: 0.36, metal: 1, ...o }, 0.5))); } // on what mirrors, stains stand out twice as much
  get steel(): Mat { return this.metal(); }
  get iron(): Mat { return this.metal('#55565a', { rough: 0.52, metal: 0.85 }); }
  get chrome(): Mat { return this.metal('#d2d5d8', { rough: 0.14, age: 0.18 }); }
  get brass(): Mat { return this.metal('#a98d58', { rough: 0.32 }); }
  get rust(): Mat { return this.look.has('metal_rust') ? this.look.tile('metal_rust', { metres: 0.5, tint: '#b9a493', own: 'thing' }) : this.iron; }
  /** Cloth of one colour, both sides: canvas, cotton, felt, webbing. */
  cloth(c: string, o: Finish = {}): Mat { return this.tile('fabric_linen', c, { metres: 0.22, twoSided: true, rough: 0.95, surface: { sheen: 0.3 }, ...o }, 0.7, 0.45); }
  leather(c = '#6b4227', o: Finish = {}): Mat { return this.tile('leather_brown', c, { metres: 0.34, ...o }, 0.8, 0.45); }
  paper(c = '#e6e1d3', o: Finish = {}): Mat { return this.fine(this.look.paint(soft(c), this.o({ rough: 0.9, twoSided: true, ...o }, 0.4))); }
  /** One sees through it, in its colour. Of several panes behind each other only the nearest one colours; what stands inside and is no glass is seen. */
  glass(c = '#f1f6f4', dirt = 0.04): Mat { const m = c === '#f1f6f4' ? this.look.glass(dirt) : this.look.paint(c, { rough: 0.05 + dirt * 0.4, own: 'glass' }); m.userData['glass'] = true; m.userData['ground'] = 'glass'; return m; }
  /** One of the printed things of the household sheet: labels, covers, papers. */
  get printed(): Mat { const m = this.look.print('sheet_household', { rough: 0.55, own: 'thing' } as { rough: number }); m.color.setScalar(MOST); return m; } // white paper on it is as white as a picture can be
  /** Colour by tint on one white material: many small coloured things in one mesh. */
  dye(c: string, fn: (m: Mat) => void, rough = 0.4): void { const l = lit(c), w = lit(DYED); this.tinted([l[0] / w[0], l[1] / w[1], l[2] / w[2]], () => fn(this.fine(this.look.paint(DYED, this.o({ rough }, 0.7))))); }
  /** The same with a colour for every corner: what is baked is not one brown. `colour` gives it in light (`lit`) for a place on the thing. */
  painted(fn: (m: Mat) => void, colour: (x: number, y: number, z: number) => V3, rough = 0.5): void { const m = this.fine(this.look.paint(DYED, this.o({ rough }, 0.7))), p = this.part(m), w = lit(DYED)[0]; let i = p.pos.length / 3; fn(m); for (; i < p.pos.length / 3; i++) { const c = colour(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!); for (let q = 0; q < 3; q++) p.col[i * 3 + q] = c[q]! / w; } }

  // ---------------------------------------------------------------- shapes
  /** A box with rounded edges, by its corners: no made thing has sharp ones, and it is the light on them that says so. `edge`: brighter or darker there, for worn paint. `grain`: which way the wood runs. */
  slab(m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bevel = 0.004, o: { grain?: 'x' | 'y' | 'z'; edge?: number; soft?: number } = {}): void {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const p = this.part(m), t = 1 / ((m.userData.metres as number) ?? 1), h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r = Math.min(bevel, h[0] * 0.98, h[1] * 0.98, h[2] * 0.98), n = Math.max(1, o.soft ?? 1), edge = o.edge ?? 1;
    const ts = Array.from({ length: n + 1 }, (_, i) => Math.tan((Math.PI / 4) * (i / n))), rows = (k: number): number[] => [...ts.map((x) => -(h[k] - r) - r * x).reverse(), ...ts.map((x) => h[k] - r + r * x)];
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, U = rows(u), V = rows(v), W = U.length, id: number[] = [];
      for (const b of V) for (const a of U) {
        const q = [0, 0, 0]; q[ax] = s * h[ax]; q[u] = a; q[v] = b; const i = q.map((x, k) => clamp(x, -(h[k] - r), h[k] - r)), d = q.map((x, k) => x - i[k]), l = Math.hypot(...d) || 1, nn = d.map((x) => x / l), w = i.map((x, k) => x + nn[k] * r + c[k]), g = o.grain ? 'xyz'.indexOf(o.grain) : -1;
        let tu = w[u], tv = w[v]; if (ax === 0) [tu, tv] = [w[2] * -s, -w[1]]; else if (ax === 1) [tu, tv] = [w[0], w[2] * s]; else [tu, tv] = [w[0] * s, -w[1]]; // upright pictures stay upright
        if (g >= 0) { const first = ax === 0 ? 2 : 0, second = ax === 1 ? 2 : 1; if (g === second) [tu, tv] = [tv, tu]; else if (g !== first) [tu, tv] = [tu * 0.2, tv]; } // the end of a board shows its rings, not its length
        const bent = Math.abs(nn[ax]) < 0.99; id.push(this.vertex(p, w[0], w[1], w[2], nn[0], nn[1], nn[2], tu * t, tv * t, bent ? edge : 1));
      }
      for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < W; i++) { const k = j * W + i, f = s > 0 ? [k, k + 1, k + W + 1, k, k + W + 1, k + W] : [k, k + W + 1, k + 1, k, k + W, k + W + 1]; for (const x of f) p.idx.push(id[x]); }
    }
  }
  /** The same from the middle of its foot. */
  brick(m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, bevel?: number, o?: Parameters<Craft['slab']>[8]): void { this.slab(m, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, bevel, o); }
  /**
   * Something round along a way: handles, tubes, cables, legs. `r` a number or a function of 0..1; `flat` squeezes it across `up` (an oval handle: 0.7); wood runs along it.
   * Its ends are closed: flat, or `round` like a fingertip.
   */
  tube(m: Mat, pts: readonly V3[], r: number | ((t: number) => number), o: { seg?: number; flat?: number; up?: V3; ends?: boolean; round?: boolean; shade?: (t: number, a: number) => number } = {}): void {
    const p = this.part(m), n = pts.length, R = typeof r === 'number' ? () => r : r, seg = o.seg ?? 10, t = 1 / ((m.userData.metres as number) ?? 1), flat = o.flat ?? 1, ways = pts.map((q) => new Vector3(...q)), len = [0]; for (let i = 1; i < n; i++) len.push(len[i - 1] + ways[i].distanceTo(ways[i - 1])); const all = len[n - 1] || 1;
    const st = ways.map((at, i) => ({ at, d: new Vector3().subVectors(ways[Math.min(n - 1, i + 1)], ways[Math.max(0, i - 1)]).normalize(), r: Math.max(R(len[i] / all), 1e-5), s: len[i] })), flush = o.ends !== false && !o.round;
    if (o.round) for (const end of [-1, 1]) { const e = end > 0 ? st[st.length - 1] : st[0], h = e.r * 0.62; for (const w of [0.55, 1.1, Math.PI / 2]) { const x = { at: e.at.clone().addScaledVector(e.d, end * h * Math.sin(w)), d: e.d, r: Math.max(e.r * Math.cos(w), 1e-5), s: e.s + end * h * Math.sin(w) }; if (end > 0) st.push(x); else st.unshift(x); } }
    const rows: number[][] = [], shade = (s: number, a: number): number => o.shade?.(clamp(s / all, 0, 1), a) ?? 1; Y.set(...(o.up ?? [0.12, 0.98, 0.17]));
    st.forEach(({ at, d, r: q, s }, i) => {
      X.crossVectors(Y, d); if (X.lengthSq() < 1e-6) X.crossVectors(Q.set(1, 0, 0), d); X.normalize(); Y.crossVectors(d, X); const a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)], slope = clamp((b.r - a.r) / (b.s - a.s || 1), -12, 12), row: number[] = [];
      for (let j = 0; j <= seg; j++) { const w = (j / seg) * Math.PI * 2, c = Math.cos(w), k = Math.sin(w), x = c * q, y = k * q * flat; Q.set(0, 0, 0).addScaledVector(X, c * flat).addScaledVector(Y, k).normalize().addScaledVector(d, -slope).normalize(); row.push(this.vertex(p, at.x + X.x * x + Y.x * y, at.y + X.y * x + Y.y * y, at.z + X.z * x + Y.z * y, Q.x, Q.y, Q.z, s * t, (j / seg) * Math.max(0.02, 6.283 * q) * t, shade(s, w))); }
      rows.push(row); if (!flush || (i && i < st.length - 1)) return; const k = i ? 1 : -1, mid = this.vertex(p, at.x, at.y, at.z, d.x * k, d.y * k, d.z * k, 0, 0, shade(s, 0)), rim: number[] = [];
      for (let j = 0; j < seg; j++) { const w = (j / seg) * Math.PI * 2, x = Math.cos(w) * q, y = Math.sin(w) * q * flat; rim.push(this.vertex(p, at.x + X.x * x + Y.x * y, at.y + X.y * x + Y.y * y, at.z + X.z * x + Y.z * y, d.x * k, d.y * k, d.z * k, x * t * 0.3, y * t, shade(s, 0))); }
      for (let j = 0; j < seg; j++) { const u = rim[j], v = rim[(j + 1) % seg]; if (k > 0) p.idx.push(mid, u, v); else p.idx.push(mid, v, u); }
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < seg; j++) { const [u, v] = [rows[i], rows[i + 1]]; p.idx.push(u[j], u[j + 1], v[j + 1], u[j], v[j + 1], v[j]); }
  }
  /** Where the bench stands just now. */
  private get now(): Matrix4 { return (this as unknown as { m: Matrix4 }).m; }
  /** Cut from sheet or board: an outline in x and y, from z0 to z1, its edges broken by `bevel`; `holes` in it. Wood runs along x, with `along: 'y'` along y. */
  plate(m: Mat, outline: readonly P2[], z0: number, z1: number, o: { bevel?: number; holes?: readonly (readonly P2[])[]; along?: 'x' | 'y' } = {}): void {
    const s = new Shape(outline.map(([x, y]) => new Vector2(x, y))), b = Math.min(o.bevel ?? 0.0008, (z1 - z0) / 2.2), t = 1 / ((m.userData.metres as number) ?? 1); for (const h of o.holes ?? []) s.holes.push(new Path(h.map(([x, y]) => new Vector2(x, y))));
    const g: BufferGeometry = new ExtrudeGeometry(s, { depth: z1 - z0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1, steps: 1 }).translate(0, 0, z0 + b), P = g.attributes.position, N = g.attributes.normal, p = this.part(m), from = p.pos.length / 3;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), side = Math.abs(N.getZ(i)) < 0.5, u = side && Math.abs(N.getX(i)) > 0.7 ? z : x, v = side && Math.abs(N.getY(i)) >= 0.7 ? z : -y; this.vertex(p, x, y, z, N.getX(i), N.getY(i), N.getZ(i), (o.along === 'y' ? v : u) * t, (o.along === 'y' ? u : v) * t); }
    for (let i = 0; i < P.count; i++) p.idx.push(from + i); g.dispose();
  }
  /** A skin over ribs: every ring has the same number of points, counter-clockwise seen from where the next ring is. Ends are closed. `cut`: it is carved from one piece, whose grain goes straight through from the first ring to the last. */
  loft(m: Mat, rings: readonly (readonly V3[])[], o: { ends?: boolean; shade?: (k: number, j: number) => number; around?: boolean; cut?: boolean } = {}): void {
    const [g0, g1] = [rings[0]!, rings[rings.length - 1]!].map((g) => g.reduce((s, q) => [s[0] + q[0] / g.length, s[1] + q[1] / g.length, s[2] + q[2] / g.length] as V3, [0, 0, 0] as V3)) as [V3, V3], G = unit([g1[0] - g0[0], g1[1] - g0[1], g1[2] - g0[2]]), A = unit(Math.abs(G[1]) > 0.9 ? [1, 0, 0] : [G[2], 0, -G[0]]), B: V3 = [G[1] * A[2] - G[2] * A[1], G[2] * A[0] - G[0] * A[2], G[0] * A[1] - G[1] * A[0]], dot = (a: V3, q: V3): number => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
    const p = this.part(m), t = 1 / ((m.userData.metres as number) ?? 1), n = rings[0].length, rows: number[][] = []; let run = 0;
    rings.forEach((ring, i) => {
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)]; if (i) run += Math.hypot(ring[0][0] - rings[i - 1][0][0], ring[0][1] - rings[i - 1][0][1], ring[0][2] - rings[i - 1][0][2]); let round = 0;
      const row: number[] = []; for (let j = 0; j <= n; j++) { const q = ring[j % n], l = ring[(j + n - 1) % n], r = ring[(j + 1) % n], u = a[j % n], v = b[j % n]; if (j) round += Math.hypot(q[0] - ring[j - 1][0], q[1] - ring[j - 1][1], q[2] - ring[j - 1][2]); Q.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]).cross(D.set(v[0] - u[0], v[1] - u[1], v[2] - u[2])).normalize(); row.push(this.vertex(p, q[0], q[1], q[2], Q.x, Q.y, Q.z, (o.cut ? dot(G, q) : o.around ? round : run) * t, (o.cut ? dot(A, q) + 0.4 * dot(B, q) : o.around ? run : round) * t, o.shade?.(i, j % n) ?? 1)); } rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) p.idx.push(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i + 1][j]);
    if (o.ends !== false) for (const i of [0, rings.length - 1]) { const ring = rings[i], c = ring.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n, s[2] + q[2] / n] as V3, [0, 0, 0] as V3), w = rings[i ? i - 1 : 1], e = w.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n, s[2] + q[2] / n] as V3, [0, 0, 0] as V3), d = unit([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), mid = this.vertex(p, ...c, ...d, 0, 0), rim = ring.map((q) => this.vertex(p, ...q, ...d, (q[0] - c[0]) * t, (q[1] + q[2] - c[1] - c[2]) * t)); for (let j = 0; j < n; j++) { const a = rim[j], b = rim[(j + 1) % n]; if (i) p.idx.push(mid, a, b); else p.idx.push(mid, b, a); } }
  }
  /** As in every builder, but closed at its foot: what is in a hand is seen from below as well. */
  override lathe(m: Mat, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], seg = 14, wrap?: Parameters<Builder['lathe']>[6], turn = 0): void {
    super.lathe(m, x, y, z, profile, seg, wrap, turn); const [a, b] = profile, e = profile[profile.length - 1]!; if (!a || !b || a[0] < 1e-4 || e[0] > 1e-3) return; // a band or a pipe is open on purpose
    let low = 9, high = -9; for (const [, h] of profile) { low = Math.min(low, h); high = Math.max(high, h); } if (high - a[1] > (high - low) * 0.5) /* and not an inner side that begins at its mouth */ super.lathe(m, x, y, z, [[0, a[1]], [a[0], a[1]]], seg, wrap, turn);
  }
  /** A sheet of some thickness: a front, a back `t` behind it, and its edges. */
  shell(m: Mat, nu: number, nv: number, at: (u: number, v: number) => V3, t: number, uv?: (u: number, v: number) => [number, number]): void {
    const e = 1e-3, back = (u: number, v: number): V3 => { const p = at(u, v), a = at(Math.min(1, u + e), v), b = at(Math.max(0, u - e), v), c = at(u, Math.min(1, v + e)), d = at(u, Math.max(0, v - e)), x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]] as const, y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]] as const, n: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1; return [p[0] - (n[0] / l) * t, p[1] - (n[1] / l) * t, p[2] - (n[2] / l) * t]; }, mix = (p: V3, q: V3, k: number): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    this.sheet(m, nu, nv, at, uv); this.sheet(m, nu, nv, (u, v) => back(1 - u, v), uv); this.sheet(m, nu, 1, (u, v) => mix(back(u, 0), at(u, 0), v), uv); this.sheet(m, nu, 1, (u, v) => mix(at(u, 1), back(u, 1), v), uv); this.sheet(m, 1, nv, (u, v) => mix(back(0, v), at(0, v), u), uv); this.sheet(m, 1, nv, (u, v) => mix(at(1, v), back(1, v), u), uv);
  }
  /** A ball, or an egg: middle and radius; `squash` its height by its width. */
  ball(m: Mat, x: number, y: number, z: number, r: number, squash = 1, seg = 18): void { const rings = Math.max(6, Math.round(seg / 2)); this.lathe(m, x, y, z, Array.from({ length: rings + 1 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / rings; return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r * squash] as [number, number]; }), seg); }
  /** Turned round an axis through a point: like lathe, with the axis pointing anywhere. */
  spin(m: Mat, at: V3, axis: V3, profile: readonly (readonly [number, number])[], seg = 16): void { this.with(new Matrix4().makeRotationFromQuaternion(new Object3D().quaternion.setFromUnitVectors(Y.set(0, 1, 0), Z.set(...axis).normalize())).setPosition(...at), () => this.lathe(m, 0, 0, 0, profile, seg)); }
  /** Heads of screws: a flat cap with a slot. */
  screw(m: Mat, at: V3, axis: V3, r = 0.0035): void { this.spin(m, at, axis, [[r, 0], [r * 0.92, r * 0.28], [0, r * 0.4]], 8); }
  /** A label or cover out of the household sheet, facing +Z. */
  label(block: Block, i: number, w: number, h: number, x = 0, y = 0, z = 0): void { this.card(this.printed, x, y, z, w, h, onSheet(block, i)); }

  /** Writes on a face that looks to +Z: strokes `w` wide, capitals `h` high, from the left or about the middle. `loose`: by hand, 0..1. `round`: on something round of that radius about the y axis, in front. */
  write(m: Mat, text: string, x: number, y: number, z: number, h: number, o: { w?: number; mid?: boolean; loose?: number; wide?: number; round?: number } = {}): void {
    const p = this.part(m), u = h / 6, step = u * 5.6 * (o.wide ?? 1), w = (o.w ?? h * 0.11) / 2, l = o.loose ?? 0, r = this.r; let cx = o.mid ? x - (text.length * step - u * 1.6 * (o.wide ?? 1)) / 2 : x;
    for (const c of text.toUpperCase()) {
      const g = STROKES[c]; if (g) for (const line of g.split(' ')) { const pts: P2[] = []; for (let i = 0; i + 1 < line.length; i += 2) pts.push([cx + (+line[i] + l * r.bell(0.22)) * u * (o.wide ?? 1), y + (+line[i + 1] + l * r.bell(0.22)) * u]); if (o.round) for (let i = pts.length - 1; i > 0; i--) { const [a, b] = [pts[i - 1]!, pts[i]!], n = Math.ceil(Math.abs(b[0] - a[0]) / (0.06 * o.round)); for (let q = n - 1; q > 0; q--) pts.splice(i, 0, [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n]); } for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, ex = (dx / q) * w, ey = (dy / q) * w, id = [[a[0] - ex + ey, a[1] - ey - ex], [b[0] + ex + ey, b[1] + ey - ex], [b[0] + ex - ey, b[1] + ey + ex], [a[0] - ex - ey, a[1] - ey + ex]].map(([i0, j0]) => (o.round ? this.vertex(p, Math.sin(i0 / o.round) * o.round, j0, Math.cos(i0 / o.round) * o.round, Math.sin(i0 / o.round), 0, Math.cos(i0 / o.round), i0 * 4, j0 * 4) : this.vertex(p, i0, j0, z, 0, 0, 1, i0 * 4, j0 * 4, 1 - l * 0.5 * r.next()))); p.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); } }
      cx += step;
    }
  }
  /** Lines of writing nobody can read from here: rows of strokes with gaps between words. */
  scribble(m: Mat, x: number, y: number, z: number, w: number, rows: number, pitch: number, o: { w?: number } = {}): void { const p = this.part(m), r = this.r, t = (o.w ?? pitch * 0.09) / 2; for (let i = 0; i < rows; i++) { let a = x; const end = x + w * (i === rows - 1 ? r.range(0.3, 0.7) : r.range(0.86, 1)), b = y - i * pitch; while (a < end) { const l = r.range(0.012, 0.04) * Math.max(0.6, w / 0.15), n = Math.max(2, Math.round(l / (pitch * 0.3))); let px = a, py = b; for (let k = 1; k <= n; k++) { const qx = a + (l * k) / n, qy = b + pitch * (k % 2 ? r.range(0.2, 0.42) : r.range(-0.04, 0.05)), dx = qx - px, dy = qy - py, q = Math.hypot(dx, dy) || 1, ex = (dy / q) * t, ey = (dx / q) * t, id = [[px + ex, py - ey], [qx + ex, qy - ey], [qx - ex, qy + ey], [px - ex, py + ey]].map(([u, v]) => this.vertex(p, u, v, z, 0, 0, 1, 0, 0)); p.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); px = qx; py = qy; } a += l + pitch * r.range(0.3, 0.6); } } }

  // ---------------------------------------------------------------- what it is made of, and where hands go
  /** What `fn` draws becomes a group called `name` that turns and moves about `at`; its places are those of the whole thing all the same. `turn`: degrees about x, y, z by which its own axes stand (a steering axis leans). */
  moving(name: string, at: V3, fn: () => void, turn: V3 = [0, 0, 0]): void { const was = this.zone; this.pivots.set(name, { at, in: was, turn }); this.zone = name; try { fn(); } finally { this.zone = was; } }
  /** A place on it by name: `z` the way it points, `y` the thumb's side. */
  mark(name: string, at: V3, z: V3, y: V3): void {
    const o = new Object3D(), k = new Vector3(...z).normalize(), u = new Vector3(...y), s = new Vector3().crossVectors(u, k).normalize(); u.crossVectors(k, s); o.name = name; o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(s, u, k)); o.position.set(...at); o.applyMatrix4(this.now); o.userData['zone'] = this.zone; this.marks.push(o);
  }
  grip(at: V3, z: V3, y: V3): void { this.mark('grip', at, z, y); }
  grip2(at: V3, z: V3, y: V3): void { this.mark('grip2', at, z, y); }
  tip(at: V3, z: V3, y: V3 = Math.abs(z[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]): void { this.mark('tip', at, z, y); }
  /** All that was drawn, as one object whose moving parts hang where they turn. */
  made(name = ''): Group {
    const root = new Group(), of = new Map<string, Object3D>([['', root]]), at = new Map<string, Matrix4>([['', new Matrix4()]]); root.name = name;
    for (const [n, p] of this.pivots) { const g = new Group(), w = pose(...p.at, ...p.turn); g.name = n; of.set(n, g); at.set(n, w); }
    for (const [n, p] of this.pivots) { const g = of.get(n)!; new Matrix4().copy(at.get(p.in) ?? at.get('')!).invert().multiply(at.get(n)!).decompose(g.position, g.quaternion, g.scale); (of.get(p.in) ?? root).add(g); }
    const back = new Matrix4(); for (const [zone, group] of this.meshes()) { const g = of.get(zone) ?? root; back.copy(at.get(zone) ?? at.get('')!).invert(); for (const m of [...group.children] as unknown as { geometry: BufferGeometry }[]) { m.geometry.applyMatrix4(back); dimmed(m as unknown as Mesh); g.add(m as unknown as Object3D); } }
    for (const m of this.marks) { const z = m.userData['zone'] as string; delete m.userData['zone']; m.applyMatrix4(back.copy(at.get(z) ?? at.get('')!).invert()); (of.get(z) ?? root).add(m); } return root;
  }
}
/** Light and dark that was drawn onto it corner by corner goes no higher than a skin may. */
function dimmed(m: Mesh): void {
  const s = m.material as Patterned, C = m.geometry.attributes['color'] as BufferAttribute | undefined; s.userData['made'] = true; if (!C || !s.color || s.userData['glass'] || s.emissiveIntensity > 1) return; const c = [s.color.r, s.color.g, s.color.b], l = s.patternLift?.toArray() ?? [1, 1, 1], most = c.map((v, i) => MOST / Math.max(1e-6, v * l[i]!)), a = C.array; for (let i = 0; i < a.length; i++) if (a[i]! > most[i % 3]!) a[i] = most[i % 3]!;
}
const DYED = '#ececec';
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
