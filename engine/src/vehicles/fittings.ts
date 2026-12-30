import { BufferAttribute, BufferGeometry, Vector3 } from 'three/webgpu';
import type { Rim } from './carve.ts';
import type { DoorsData, LeafData } from './doors.ts';
import type { Made } from './leaves.ts';

/** How far the lining lies behind the skin, and behind a window's frame. */
const DEEP = 0.066, THIN = 0.026;
export type Ink = readonly [number, number];
/** Colours that a car's two pictures have, as places in them. Outside: the black of a gap, rubber, dark trim. Inside: bright metal, the lining of the doors, the softer stuff of armrests. */
export interface Inks { gap: Ink; rubber: Ink; trim: Ink; metal: Ink; lining: Ink; soft: Ink; /** The glass of its lamps, for small things under the bonnet. */ pale?: Ink; red?: Ink; amber?: Ink }

/** Builds small things with flat faces, all of one colour of the picture or with the colours they are given. */
export class Trim {
  private readonly p: number[] = []; private readonly n: number[] = []; private readonly t: number[] = []; private readonly I: number[] = [];
  get empty(): boolean { return !this.I.length; }
  /** Four corners round a face; its colours by corner, or one for all. */
  quad(q: readonly Vector3[], uv: readonly [number, number] | readonly (readonly [number, number])[], normal?: Vector3): void {
    const n = normal ?? A.subVectors(q[1]!, q[0]!).cross(B.subVectors(q[3]!, q[0]!)); if (!normal && n.lengthSq() < 1e-14) n.subVectors(q[2]!, q[0]!).cross(B.subVectors(q[3]!, q[1]!)); if (n.lengthSq() < 1e-16) return; n.normalize(); const at = this.p.length / 3;
    q.forEach((v, i) => { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); const c = (typeof uv[0] === 'number' ? uv : uv[i]) as readonly [number, number]; this.t.push(c[0], c[1]); }); this.I.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  /** A box: its middle, and half its size along three ways that stand square on each other. */
  box(m: Vector3, x: Vector3, y: Vector3, z: Vector3, uv: readonly [number, number]): void {
    const c = (i: number, j: number, k: number): Vector3 => m.clone().addScaledVector(x, i).addScaledVector(y, j).addScaledVector(z, k); for (const s of [-1, 1]) { this.quad([c(s, -1, -1), c(s, 1, -1), c(s, 1, 1), c(s, -1, 1)], uv); this.quad([c(-1, s, -1), c(1, s, -1), c(1, s, 1), c(-1, s, 1)], uv); this.quad([c(-1, -1, s), c(1, -1, s), c(1, 1, s), c(-1, 1, s)], uv); }
  }
  /** A round cord along a line; `up` for each of its points stands across it. */
  cord(at: readonly Vector3[], up: readonly Vector3[], r: number, uv: readonly [number, number], sides = 5, closed = false): void {
    const N = at.length, ring = at.map((q, i) => { const f = at[closed ? (i + 1) % N : Math.min(N - 1, i + 1)]!, b = at[closed ? (i + N - 1) % N : Math.max(0, i - 1)]!, d = new Vector3().subVectors(f, b).normalize(), x = up[i]!.clone().addScaledVector(d, -up[i]!.dot(d)).normalize(), y = new Vector3().crossVectors(d, x); return Array.from({ length: sides }, (_, k) => { const a = (k / sides) * 6.283185307, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); return { p: q.clone().addScaledVector(n, r), n }; }); });
    const from = this.p.length / 3; for (const row of ring) for (const { p, n } of row) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.t.push(uv[0], uv[1]); } for (let i = 0; i < (closed ? N : N - 1); i++) for (let k = 0; k < sides; k++) { const a = from + i * sides + k, b = from + i * sides + ((k + 1) % sides), c = from + ((i + 1) % N) * sides + k, d = from + ((i + 1) % N) * sides + ((k + 1) % sides); this.I.push(a, b, c, b, d, c); }
  }
  shape(): BufferGeometry | null {
    if (this.empty) return null; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(this.p), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(this.n), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(this.t), 2)); g.setIndex(new BufferAttribute(Uint16Array.from(this.I), 1)); g.computeBoundingSphere(); return g;
  }
}
const A = new Vector3(), B = new Vector3();


/** How far the lining is behind the skin at a height. */
const deep = (y: number, belt: number): number => (y > belt ? THIN : DEEP);
export interface Knot { p: Vector3; n: Vector3; uv: Ink }
/** Once round the leaf in even steps, along the line it was cut along: where that runs on the skin, and which way the skin faces there. Where there is no skin, as along the foot of a window without a frame, there is a gap. */
export function round(rims: readonly Rim[], line: Float64Array, u: 0 | 2, w: 1 | 2, step: number): Knot[] {
  const out: Knot[] = [], N = line.length, at = (v: Vector3, k: 0 | 1 | 2): number => (k === 0 ? v.x : k === 1 ? v.y : v.z); let left = 0;
  for (let i = 0; i < N; i += 2) {
    const ax = line[i]!, ay = line[i + 1]!, bx = line[(i + 2) % N]!, by = line[(i + 3) % N]!, l = Math.hypot(bx - ax, by - ay); while (left < l) {
      const x = ax + ((bx - ax) * left) / l, y = ay + ((by - ay) * left) / l; let best = 2.3e-4, r: Rim | null = null, t = 0; for (const q of rims) { const px = at(q.a, u), py = at(q.a, w), dx = at(q.b, u) - px, dy = at(q.b, w) - py, k = clamp(((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = (px + dx * k - x) ** 2 + (py + dy * k - y) ** 2; if (d < best) { best = d; r = q; t = k; } }
      if (r) out.push({ p: r.a.clone().lerp(r.b, t), n: r.na.clone().lerp(r.nb, t).normalize(), uv: r.ua }); left += step;
    } left -= l;
  } return out;
}
/** The cut edge of the skin gets a thickness, `back` to the lining: the narrow side of a door, and across from it the frame it lies in. Where the skin has a slit, behind a strip of rubber, that is bridged. */
function thickness(T: Trim, rims: readonly Rim[], way: readonly Knot[], back: (p: Vector3, n: Vector3) => Vector3): void { for (const r of rims) T.quad([r.a, r.b, back(r.b, r.nb), back(r.a, r.na)], [r.ua, r.ub, r.ub, r.ua]); way.forEach((a, i) => { const b = way[(i + 1) % way.length]!, l = a.p.distanceTo(b.p); if (l > STEP * 1.5 && l < 0.16) T.quad([a.p, b.p, back(b.p, b.n), back(a.p, a.n)], a.uv); }); }
export const STEP = 0.03;

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/**
 * Everything that is put in for a door: `on` it, and on the car where it was, `off`. `card`: how far from the middle of the car its lining is, at a height and a place along the car.
 */
export function fitted(rims: readonly Rim[], l: LeafData, d: DoorsData, card: (y: number, z: number) => number | null): { on: Made; off: Made } {
  const belt = l.belt ?? 9, ink = d.ink!, s = l.edge[0] < 0 ? -1 : 1, way = round(rims, Float64Array.from(l.line!.split(' '), (x) => Number(x) / 1000), 2, 1, STEP), on = { paint: new Trim(), shell: new Trim(), cabin: new Trim() }, off = { paint: new Trim(), shell: new Trim(), cabin: new Trim() }; if (!way.length) return { on: {}, off: {} };
  const z0 = l.hinge[0][2] - 0.012, z1 = l.edge[2], y0 = Math.min(...way.map((k) => k.p.y)), long = z1 - z0, middle = V(l.edge[0], (y0 + belt) / 2, (z0 + z1) / 2), back = (p: Vector3, n: Vector3): Vector3 => p.clone().addScaledVector(n, -deep(p.y, belt)); thickness(off.paint, rims, way, back);
  thickness(on.paint, rims, way, (p, n) => { const q = back(p, n), w = Math.hypot(middle.y - p.y, middle.z - p.z) || 1, x = p.y < belt ? card(p.y + ((middle.y - p.y) / w) * 0.012, p.z + ((middle.z - p.z) / w) * 0.012) : null; if (x !== null && x < Math.abs(q.x)) q.x = s * (x + 0.001); return q; }); // right up to the lining
  /** The skin at the edge of the door nearest to a height and a place along the car. */ const near = (y: number, z: number): Knot => way.reduce((a, b) => ((b.p.y - y) ** 2 + (b.p.z - z) ** 2 < (a.p.y - y) ** 2 + (a.p.z - z) ** 2 ? b : a));
  // ---- a seal round the opening, a finger inside of the skin
  const ring = way.filter((_, i) => i % 2 === 0), runs: Knot[][] = [[]]; for (const k of ring) { const r = runs[runs.length - 1]!; if (r.length && r[r.length - 1]!.p.distanceTo(k.p) > 0.12) runs.push([k]); else r.push(k); } const whole = runs.length === 1 && ring.length > 3 && ring[0]!.p.distanceTo(ring[ring.length - 1]!.p) < 0.12; // a door without a window's frame has none along the glass
  for (const r of runs) if (r.length > 2) off.shell.cord(r.map((k, i) => { const a = r[whole ? (i + 1) % r.length : Math.min(r.length - 1, i + 1)]!.p, b = r[whole ? (i + r.length - 1) % r.length : Math.max(0, i - 1)]!.p, m = new Vector3().subVectors(a, b).cross(k.n).normalize(); if (m.dot(A.subVectors(middle, k.p)) < 0) m.negate(); return k.p.clone().addScaledVector(k.n, -deep(k.p.y, belt) + 0.012).addScaledVector(m, 0.005); }), r.map((k) => k.n), 0.0065, ink.rubber, 4, whole);
  // ---- the threshold: a step up to the floor, with a plate of ribbed metal on it that shoes have worn
  const fx = d.floor![0]!, fy = d.floor![1]!, [, , a0, a1] = d.floor!; if (a0 !== undefined && a1 !== undefined) off.cabin.quad([V(0, fy, a0), V(s * fx, fy, a0), V(s * fx, fy, a1), V(0, fy, a1)], ink.lining, Y.clone()); const foot = ring.filter((k) => k.p.y < y0 + 0.02).sort((a, b) => a.p.z - b.p.z), plate = fy + 0.011; for (let i = 0; i + 1 < foot.length; i++) {
    const at = (k: Knot, x: number, y: number): Vector3 => V(s * x, y, k.p.z), a = foot[i]!, b = foot[i + 1]!, xa = Math.abs(a.p.x) - DEEP, xb = Math.abs(b.p.x) - DEEP, end = fx - 0.05; off.paint.quad([at(a, xa + 0.002, a.p.y), at(b, xb + 0.002, b.p.y), at(b, xb - 0.004, plate), at(a, xa - 0.004, plate)], a.uv);
    const ribs = [[xa - 0.004, xb - 0.004], ...[0.25, 0.5, 0.75].flatMap((k) => [k - 0.03, k + 0.03].map((q) => [xa + (end - xa) * q, xb + (end - xb) * q])), [end, end]] as [number, number][]; for (let r = 0; r + 1 < ribs.length; r++) { const up = r % 2 ? 0.0035 : 0; off.cabin.quad([at(a, ribs[r]![0], plate + up), at(b, ribs[r]![1], plate + up), at(b, ribs[r + 1]![1], plate + up), at(a, ribs[r + 1]![0], plate + up)], ink.metal, Y.clone()); } off.cabin.quad([at(a, end, plate), at(b, end, plate), at(b, end - 0.006, fy), at(a, end - 0.006, fy)], ink.metal);
  }
  // ---- between two doors a pillar, which both shut against: hidden behind them, and leaning in above the belt as they do
  const side = way.filter((k) => l.post !== undefined && Math.abs(k.p.z - l.post) < 0.012).sort((a, b) => a.p.y - b.p.y); if (l.post !== undefined && side.length > 1) {
    const rows: Vector3[][] = []; for (let y = y0 + 0.012; ; y = Math.min(y + 0.07, side[side.length - 1]!.p.y - 0.012)) {
      const f = side.findIndex((k) => k.p.y >= y), i = f < 0 ? side.length - 1 : Math.max(1, f), b = side[i]!, a = side[i - 1]!, t = clamp((y - a.p.y) / (b.p.y - a.p.y || 1), 0, 1), x = Math.abs(a.p.x + (b.p.x - a.p.x) * t), up = clamp((y - belt + 0.05) / 0.06, 0, 1), w = 0.044 - 0.014 * up, o = 0.02 + 0.01 * up, inn = DEEP + 0.006 - 0.018 * up; rows.push([V(s * (x - o), y, l.post - w), V(s * (x - o), y, l.post + w), V(s * (x - inn), y, l.post + w), V(s * (x - inn), y, l.post - w)]); if (y >= side[side.length - 1]!.p.y - 0.013) break;
    }
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < 4; k++) { const a = rows[i]!, b = rows[i + 1]!, m = (k + 1) % 4; (k === 2 ? off.cabin : off.paint).quad([a[k]!, a[m]!, b[m]!, b[k]!], k === 2 ? ink.lining : side[0]!.uv); }
  }
  // ---- two hinges in front, at the back the lock and what it shuts into
  for (const y of [y0 + 0.15, belt - 0.14]) { const k = near(y, z0), m = k.p.clone().addScaledVector(k.n, -0.042); m.z = z0; on.shell.box(m.clone().addScaledVector(Z, 0.012), X.clone().multiplyScalar(0.012), Y.clone().multiplyScalar(0.026), Z.clone().multiplyScalar(0.018), ink.gap); off.shell.box(m.addScaledVector(Z, 0.004).addScaledVector(X, -s * 0.014), X.clone().multiplyScalar(0.007), Y.clone().multiplyScalar(0.034), Z.clone().multiplyScalar(0.012), ink.gap); }
  { const y = l.handle[1] - 0.045, k = near(y, z1), m = k.p.clone().addScaledVector(k.n, -0.036); on.cabin.box(m.clone().addScaledVector(Z, 0.0008), X.clone().multiplyScalar(0.017), Y.clone().multiplyScalar(0.04), Z.clone().multiplyScalar(0.0012), ink.metal); on.shell.box(m.clone().addScaledVector(Z, 0.0015).addScaledVector(X, -s * 0.004), X.clone().multiplyScalar(0.013), Y.clone().multiplyScalar(0.007), Z.clone().multiplyScalar(0.0014), ink.gap);
    const q = m.clone(); if (l.post !== undefined && z1 < l.post + 0.02) q.z = l.post - 0.044; for (const e of [-1, 1]) off.cabin.box(q.clone().addScaledVector(X, s * 0.012 * e).addScaledVector(Z, -0.009), X.clone().multiplyScalar(0.0028), Y.clone().multiplyScalar(0.0045), Z.clone().multiplyScalar(0.011), ink.metal); off.cabin.box(q.clone().addScaledVector(Z, -0.02), X.clone().multiplyScalar(0.0145), Y.clone().multiplyScalar(0.0045), Z.clone().multiplyScalar(0.003), ink.metal); off.cabin.box(q.addScaledVector(Z, -0.0008), X.clone().multiplyScalar(0.02), Y.clone().multiplyScalar(0.022), Z.clone().multiplyScalar(0.001), ink.metal); }
  // ---- on the lining: a bright line, a pocket for maps, the crank of the window, the pin of the lock
  const rest = l.pull?.[1] ?? l.handle[1] - 0.12, C = (y: number, z: number, out = 0): Vector3 | null => { const x = card(y, z); return x === null ? null : V(s * (x - out), y, z); }, sheet = (T: Trim, ys: readonly [number, number], zs: readonly [number, number], out: readonly [number, number], uv: Ink, n = 6): void => { for (let i = 0; i < n; i++) { const a = zs[0] + ((zs[1] - zs[0]) * i) / n, b = zs[0] + ((zs[1] - zs[0]) * (i + 1)) / n, q = [C(ys[0], a, out[0]), C(ys[0], b, out[0]), C(ys[1], b, out[1]), C(ys[1], a, out[1])]; if (q.every((v) => v !== null)) T.quad(q as Vector3[], uv); } };
  const low = rest - 0.1; for (const [y, h] of [[rest + 0.085, 0.004], [low, 0.004]] as const) sheet(on.cabin, [y - h, y + h], [z0 + 0.05, z1 - 0.045], [0.0025, 0.0025], ink.metal, 8);
  const p0 = y0 + 0.075, p1 = Math.min(p0 + 0.13, low - 0.03), pz: [number, number] = [z0 + 0.1, z0 + 0.1 + Math.min(0.46, long * 0.5)]; if (p1 > p0 + 0.05) { sheet(on.cabin, [p0, p1], pz, [0.016, 0.034], ink.soft); sheet(on.cabin, [p1, p1], pz, [0.034, 0.028], ink.metal); sheet(on.cabin, [p1 - 0.004, p1], pz, [0.029, 0.0285], ink.lining); sheet(on.cabin, [p0, p0], pz, [0.0, 0.016], ink.soft); for (const z of pz) { const q = [C(p0, z), C(p0, z, 0.016), C(p1, z, 0.034), C(p1, z)]; if (q.every((v) => v !== null)) on.cabin.quad(q as Vector3[], ink.soft); } }
  const cz = z0 + long * (l.name.startsWith('back') ? 0.3 : 0.36), cy = rest - 0.035, hub = l.wound ? C(cy, cz, 0.012) : null, dir = V(0, -0.5, 0.866); if (hub) { on.cabin.cord([hub.clone().addScaledVector(X, s * 0.012), hub.clone().addScaledVector(X, -s * 0.014)], [Y, Y], 0.02, ink.metal, 8); on.cabin.box(hub.clone().addScaledVector(X, -s * 0.014).addScaledVector(dir, 0.055), X.clone().multiplyScalar(0.004), dir.clone().multiplyScalar(0.058), dir.clone().cross(X).multiplyScalar(0.0075), ink.metal); const knob = hub.clone().addScaledVector(X, -s * 0.018).addScaledVector(dir, 0.108); on.cabin.cord([knob, knob.clone().addScaledVector(X, -s * 0.03)], [Y, Y], 0.0105, ink.soft, 7); on.cabin.quad([-1, 1].flatMap((i) => [knob.clone().addScaledVector(X, -s * 0.03).addScaledVector(Y, 0.009 * i).addScaledVector(Z, -0.009 * i), knob.clone().addScaledVector(X, -s * 0.03).addScaledVector(Y, 0.009 * i).addScaledVector(Z, 0.009 * i)]), ink.soft); }
  const made = (t: typeof on): Made => { const m: Made = {}; for (const k of ['paint', 'shell', 'cabin'] as const) { const g = t[k].shape(); if (g) m[k] = g; } return m; }; return { on: made(on), off: made(off) };
}
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** The edges of a shape that only one triangle has, and the third corner of that. */
function open(g: BufferGeometry): { a: number; b: number; c: number }[] {
  const P = g.attributes.position!.array, I = g.index!.array, key = (v: number): string => `${Math.round(P[v * 3]! * 2000)},${Math.round(P[v * 3 + 1]! * 2000)},${Math.round(P[v * 3 + 2]! * 2000)}`, once = new Map<string, { a: number; b: number; c: number }>(), twice = new Set<string>();
  for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) { const a = I[t + c]!, b = I[t + ((c + 1) % 3)]!, x = key(a), y = key(b), k = x < y ? `${x}|${y}` : `${y}|${x}`; if (twice.has(k)) continue; if (once.delete(k)) twice.add(k); else once.set(k, { a, b, c: I[t + ((c + 2) % 3)]! }); } return [...once.values()];
}
/** The narrow side of a door whose model has a skin and a card and nothing between them: from each stretch of the skin's edge to the nearest of the card's. The picture of the skin goes round the edge, mirrored: rust there is on both sides of it. `band`: heights between which something is stuck on that ends at the edge. */
export function edged(skin: BufferGeometry, card: BufferGeometry, band: readonly [number, number]): Made {
  const T = new Trim(), at = (g: BufferGeometry, v: number): Vector3 => new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, v), uv = (v: number): Ink => [skin.attributes.uv!.getX(v), skin.attributes.uv!.getY(v)], rim = open(card).map(({ a, b }) => [at(card, a), at(card, b)] as const);
  const near = (p: Vector3): Vector3 => { let d = Infinity; const best = new Vector3(), q = new Vector3(); for (const [a, b] of rim) { const e = A.subVectors(b, a), k = clamp(B.subVectors(p, a).dot(e) / (e.lengthSq() || 1), 0, 1); q.copy(a).addScaledVector(e, k); const l = ((q.x - p.x) * 0.3) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2; if (l < d) { d = l; best.copy(q); } } return best; };
  for (const { a, b, c } of open(skin)) {
    const p = at(skin, a), q = at(skin, b), r = near(q), s = near(p); if (Math.max(p.distanceTo(s), q.distanceTo(r)) > 0.35) continue;
    const e = new Vector3().subVectors(q, p), f = at(skin, c).sub(p), k = f.dot(e) / (e.lengthSq() || 1), h = f.addScaledVector(e, -k).length() || 1, [ua, ub, uc] = [uv(a), uv(b), uv(c)], fold = (u: Ink, d: number): Ink => [0, 1].map((i) => u[i]! + ((uc[i]! - ua[i]! - k * (ub[i]! - ua[i]!)) * Math.min(d, 0.15)) / h) as unknown as Ink, ia = fold(ua, p.distanceTo(s)), ib = fold(ub, q.distanceTo(r));
    const on = [p.y, q.y].map((y) => y > band[0] && y < band[1]); T.quad([q, p, s, r], on[0] && !on[1] ? [ub, ub, ib, ib] : on[1] && !on[0] ? [ua, ua, ia, ia] : [ub, ua, ia, ib]);
  } const paint = T.shape(); return paint ? { paint } : {};
}
