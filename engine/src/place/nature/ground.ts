import type { Object3D } from 'three/webgpu';
import type { Surface } from '../../contract.ts';
import type { Claimed } from '../../world/claims.ts';
import type { HeightSource } from './heights.ts';
import { clamp, FbmNear, mix, noise2, NoiseNear, smooth } from './noise.ts';

export type P2 = readonly [number, number];
/** A line on the ground, sampled every half metre. */
export interface Trail { points: P2[]; width: number }
const NONE: readonly number[] = [];

/** Smooth, slightly wandering line through given points: nobody walks dead straight. */
export function wander(through: readonly P2[], seed: number, amount = 0.7, step = 0.5): P2[] {
  const p = through.length > 1 ? through : [through[0], [through[0][0] + 0.01, through[0][1]] as P2], out: P2[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], l = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(1, Math.round(l / step)), tx = -(c[1] - b[1]) / (l || 1), tz = (c[0] - b[0]) / (l || 1);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      const w = amount * Math.min(1, l / 12) * Math.sin(Math.PI * t) * (noise2((i + t) * l * 0.09 + seed, seed * 1.7) * 1.4 + noise2((i + t) * l * 0.31 + seed, 5.1) * 0.5);
      out.push([f(0) + tx * w, f(1) + tz * w]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

export interface GroundOptions {
  /** Metres across, border included. Centred on `at`. */
  size: number;
  at?: P2;
  seed: number;
  /** Heights before anybody walked there. `rough` leaves out small bumps when false. */
  shape: (x: number, z: number, rough: boolean) => number;
  trails?: readonly Trail[];
  streams?: readonly Trail[];
  clearings?: readonly { at: P2; radius: number }[];
  /** Cells along one side: a power of two. */
  cells?: number;
  /** Half the width of the part players see from close by; outside it the mesh is coarse. */
  inner: number;
  surface?: (x: number, z: number, g: Ground) => Surface;
  /** Who else has built here (`g.world.claims`), whose land this is, and half the width of the part that is really its own. */
  beside?: { claims: () => readonly Claimed[]; owner: Object3D; half: number };
}

/** Walkable ground on a square grid, with what people and water did to it. It is worked out when somebody asks, and again only when somebody has built here and somebody asks once more. */
export class Ground implements HeightSource {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number;
  readonly block = 16;
  readonly o: GroundOptions;
  private stale = true;
  private low0 = Infinity; private high0 = -Infinity;
  private H: Float32Array; private toP: Float32Array; private toS: Float32Array; private op: Float32Array; private wa: Float32Array;
  private lines: { points: P2[]; level: number[]; width: number }[] | null = null;
  private lo: Float32Array; private hi: Float32Array; private nb: number;
  /** The land before anybody built here, for the next time somebody does. */
  private wild: Float64Array | null = null;
  /** For each neighbour: metres from the middle of every block of cells to his yard. */
  private about = new Map<Claimed, Float32Array>();
  /** Which corners lie beside a yard: whoever works out the heights knows it for nothing, asking a road once more costs as much as the heights did. */
  private by: Uint8Array | null = null;

  constructor(o: GroundOptions) {
    this.o = o; const n = (o.cells ?? 512) + 1, at = o.at ?? [0, 0]; this.cell = o.size / (n - 1); this.H = new Float32Array(n * n);
    this.nx = this.nz = n; this.x0 = at[0] - o.size / 2; this.z0 = at[1] - o.size / 2;
    this.toP = new Float32Array(n * n); this.toS = new Float32Array(n * n); this.op = new Float32Array(n * n); this.wa = new Float32Array(n * n);
    this.nb = Math.ceil((n - 1) / this.block); this.lo = new Float32Array(this.nb * this.nb); this.hi = new Float32Array(this.nb * this.nb);
  }
  private fresh(): this { if (this.stale) this.make(); return this; }
  get min(): number { return this.fresh().low0; }
  get max(): number { return this.fresh().high0; }
  get h(): Float32Array { return this.fresh().H; }
  /** Metres to the middle of the nearest trail (up to 8) and stream, and metres into a clearing's edge (positive inside). */
  get toPath(): Float32Array { return this.fresh().toP; }
  get toStream(): Float32Array { return this.fresh().toS; }
  get open(): Float32Array { return this.fresh().op; }
  /** Water level where a stream runs, else -1e9. */
  get water(): Float32Array { return this.fresh().wa; }
  /** Stream lines with their falling water level, for the water mesh. They are known before the heights are: whoever wants no more need not wait for those. */
  get brooks(): readonly { points: P2[]; level: number[]; width: number }[] { return (this.lines ??= (this.o.streams ?? []).map((s) => this.course(s))); }
  /** The land has been taken away. A game may still ask how high it was; what paths and brooks did to it nobody needs any more. */
  fade(): void { this.fresh(); this.toP = this.toS = this.op = this.wa = new Float32Array(this.nx + 2); this.settle(); }
  /** Somebody has built here: whoever asks next finds the land laid out anew round him. */
  spoil(): void { this.stale = true; this.lines = null; this.about.clear(); }
  /** Whoever has built here by the time everything is planted stays in the land when he goes: trees stand on his banks. Of whoever comes later nothing is left. */
  planted(): void { for (const c of this.o.beside?.claims() ?? []) this.grown.add(c); }
  holds(c: Claimed): boolean { return this.grown.has(c); }
  private readonly grown = new WeakSet<Claimed>();
  /** Nobody builds here any more, for now: what was kept for that goes. */
  settle(): void { this.wild = null; this.about.clear(); }

  /** Heights as the land would like them, with the neighbours seen to. */
  private shape(x: number, z: number, rough: boolean): number { const y = this.o.shape(x, z, rough), b = this.o.beside; if (b) for (const c of b.claims()) if (c.owner !== b.owner && !this.far(c, x, z, c.country ? 90 : 15)) return this.yielding(x, z, y, b.claims()); return y; }
  /** How high one place is, without working out all the others if nobody has yet. The very number that `y` would give now. */
  peek(x: number, z: number): number { return this.peeks([[x, z]])[0].y; }
  /** The same for several places, with what `toPath`, `toStream` and `open` hold there. What a path does to a place depends on the land along the path, and on nothing else. */
  peeks(places: readonly P2[]): { y: number; toPath: number; toStream: number; open: number }[] {
    if (this.stale) this.few(places); return places.map(([x, z]) => ({ y: this.read(this.H, x, z), toPath: this.read(this.toP, x, z), toStream: this.read(this.toS, x, z), open: this.read(this.op, x, z) }));
  }
  private few(places: readonly P2[]): void {
    const { o, H: h, nx: n, cell: c } = this, b = o.beside, others = b ? b.claims().filter((q) => q.owner !== b.owner) : [], some = new Set<number>();
    for (const p of [...places, ...(o.trails ?? []).flatMap((t) => t.points)]) { const k = this.corner(p[0], p[1]); some.add(k).add(k + 1).add(k + n).add(k + n + 1); }
    this.some = [...some]; this.about.clear();
    for (const k of this.some) { const x = this.x0 + (k % n) * c, z = this.z0 + Math.floor(k / n) * c, y = o.shape(x, z, true); this.toP[k] = this.toS[k] = 8; this.op[k] = -8; this.wa[k] = -1e9; h[k] = others.length ? this.yielding(x, z, y, others) : y; }
    this.work(); this.some = null;
  }
  /** The only corners that are worked out just now; null: all. */
  private some: number[] | null = null;
  /** Works out all heights. */
  private make(): void {
    const { o, H: h, nx: n, cell: c, nb } = this, b = o.beside, others = b ? b.claims().filter((q) => q.owner !== b.owner) : []; this.stale = false; this.about.clear();
    this.toP.fill(8); this.toS.fill(8); this.op.fill(-8); this.wa.fill(-1e9); this.low0 = Infinity; this.high0 = -Infinity;
    if (!this.wild) { const w = (this.wild = new Float64Array(n * n)); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) w[j * n + i] = o.shape(this.x0 + i * c, this.z0 + j * c, true); }
    // Block by block, for most of them lie far from every yard and stay as they are.
    const by = (this.by = others.length ? new Uint8Array(n * n) : null);
    for (let v = 0; v < nb; v++) for (let a = 0; a < nb; a++) {
      const i1 = a === nb - 1 ? n : a * 16 + 16, j1 = v === nb - 1 ? n : v * 16 + 16, near = others.filter((q) => !this.far(q, this.x0 + (a * 16 + 8) * c, this.z0 + (v * 16 + 8) * c, q.country ? 90 : 20));
      for (let j = v * 16; j < j1; j++) for (let i = a * 16; i < i1; i++) { const k = j * n + i, x = this.x0 + i * c, z = this.z0 + j * c; if (!near.length) { h[k] = this.wild[k]; continue; } h[k] = this.yielding(x, z, this.wild[k], near); by![k] = +(this.toYard(x, z, 20) < 20); }
    }
    this.work();
    for (let b = 0; b < this.nb; b++) for (let a = 0; a < this.nb; a++) {
      let lo = Infinity, hi = -Infinity;
      for (let j = b * 16; j <= Math.min(n - 1, b * 16 + 16); j++) for (let i = a * 16; i <= Math.min(n - 1, a * 16 + 16); i++) { const y = h[j * n + i]; if (y < lo) lo = y; if (y > hi) hi = y; }
      this.lo[b * this.nb + a] = lo; this.hi[b * this.nb + a] = hi; this.low0 = Math.min(this.low0, lo); this.high0 = Math.max(this.high0, hi);
    }
  }
  /** What people and water have done to the land. */
  private work(): void {
    const { o, H: h } = this;
    for (const q of o.clearings ?? []) this.each(q.at, q.radius + 8, (k, d, x, z) => {
      const edge = q.radius * (1 + 0.16 * noise2(x * 0.35 + 3, z * 0.35)) - d;
      this.op[k] = Math.max(this.op[k], edge);
      h[k] = mix(h[k], this.shape(q.at[0] + (x - q.at[0]) * 0.55, q.at[1] + (z - q.at[1]) * 0.55, false), 0.75 * smooth(-3, 3, edge)); // people camp where it is level
    });
    for (const s of this.brooks) this.brook(s);
    for (const t of o.trails ?? []) this.tread(t);
  }
  /**
   * Is a place surely farther than `r` metres from somebody's yard? Told from a coarse map of distances, for asking exactly means looking for the nearest piece of a road.
   * Some metres to spare: a road knows its distance only near itself, and beyond that says "far".
   */
  private far(c: Claimed, x: number, z: number, r: number): boolean {
    let m = this.about.get(c); const nb = this.nb, s = this.cell * 16;
    if (!m) { this.about.set(c, (m = new Float32Array(nb * nb))); for (let j = 0; j < nb; j++) for (let i = 0; i < nb; i++) m[j * nb + i] = c.out(this.x0 + (i + 0.5) * s, this.z0 + (j + 0.5) * s); }
    const i = Math.floor((x - this.x0) / s), j = Math.floor((z - this.z0) / s); return i >= 0 && j >= 0 && i < nb && j < nb && m[j * nb + i] > r + s * 0.71 + 4;
  }
  /** Land beside a yard: level at its fence and just below its ground inside. Outside this land's own part it goes down under the meadow round the neighbour's house. */
  private yielding(x: number, z: number, y: number, claims: readonly Claimed[]): number {
    const b = this.o.beside!, at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half;
    for (const c of claims) {
      if (c.owner === b.owner) continue; const d = c.out(x, z); if (d > 90) continue;
      if (c.country) { const m = c.country(x, z) + 0.12, up = y > m + 0.6 ? y : m + 0.6 * Math.exp((y - m - 0.6) / 0.6); y = mix(mix(y, up, smooth(90, 60, d)), m - 1.4, smooth(0.5, 7, past) * smooth(72, 34, d)); y = mix(Math.min(m, c.y) - 1.4, y, smooth(8, 13, d + 2.5 * noise2(x / 6, z / 6))); } // the meadow reaches to the first trees
      else if (d < 15) { const h = c.level?.(x, z) ?? c.y, wide = c.verge ? Math.min(15, 1.5 + 3 * Math.abs(y - h)) : 15; y = d > 0 ? mix(h - 0.03, y, smooth(0.5, wide, d)) : c.verge ? h - 0.03 - 0.05 * smooth(0, 0.6, -d) : h - 0.03 - 0.42 * smooth(0, 1, -d); } // a yard runs out into the land slowly, a road has banks; a yard may have a street in it that lies lower than its lawns
    }
    return y;
  }
  /** Metres to the nearest neighbour's yard, at most 99. Beside a road they count fourfold: its verge is as narrow as that. Whoever does not `care` beyond so many metres may hear 99 from there on. */
  toYard(x: number, z: number, care = 99): number { const b = this.o.beside; let d = 99; if (b) for (const c of b.claims()) if (c.owner !== b.owner) { const k = c.verge ? 4 : 1; if (care < 99 && this.far(c, x, z, care / k)) continue; d = Math.min(d, c.out(x, z) * k); } return d; }
  /** Is this place under somebody else's yard or meadow? Nothing grows there. */
  covered(x: number, z: number, room = 0): boolean {
    const b = this.o.beside; if (!b) return false; const at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half;
    return b.claims().some((c) => { if (c.owner === b.owner || this.far(c, x, z, c.country ? 50 + room : 2.5 + room)) return false; const d = c.out(x, z); return d < (c.country ? 10 : c.verge ? Math.min(2.5, room * 5) : 1.5) + room || (past > 3 && d < 50 && !!c.country); });
  }
  /** Metres into this land from the line where a neighbour's yard or meadow ends, negative out there; 99 where nobody is near. */
  seam(x: number, z: number, care = 99): number {
    const b = this.o.beside; if (!b) return 99; const at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half; let e = 99;
    for (const c of b.claims()) { if (c.owner === b.owner || this.far(c, x, z, c.country ? 72 : Math.min(72, c.verge ? (care + 2) / 3 : care + 2))) continue; const d = c.out(x, z); if (d < 72) e = Math.min(e, c.country ? Math.min(d - 10.5, 3.5 - past) : c.verge ? d * 3 - 2 : d - 2); }
    return e;
  }
  at(i: number, j: number): number { return this.h[j * this.nx + i]; }
  low(a: number, b: number): number { return this.fresh().lo[b * this.nb + a]; }
  high(a: number, b: number): number { return this.fresh().hi[b * this.nb + a]; }
  surface(x: number, z: number): Surface { return this.o.surface?.(x, z, this) ?? 'dirt'; }

  private each(p: P2, r: number, fn: (k: number, d: number, x: number, z: number) => void): void {
    if (this.some) { for (const k of this.some) { const x = this.x0 + (k % this.nx) * this.cell, z = this.z0 + Math.floor(k / this.nx) * this.cell, d = Math.hypot(x - p[0], z - p[1]); if (d <= r) fn(k, d, x, z); } return; }
    const n = this.nx, c = this.cell, i0 = Math.max(0, Math.ceil((p[0] - r - this.x0) / c)), i1 = Math.min(n - 1, Math.floor((p[0] + r - this.x0) / c)), j0 = Math.max(0, Math.ceil((p[1] - r - this.z0) / c)), j1 = Math.min(n - 1, Math.floor((p[1] + r - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = this.x0 + i * c, z = this.z0 + j * c, d = Math.hypot(x - p[0], z - p[1]); if (d <= r) fn(j * n + i, d, x, z); }
  }
  /** Distance to a line for every cell near it, and which part of the line is nearest: the first of those that are equally near. */
  private near(pts: readonly P2[], reach: number, fn: (k: number, d: number, i: number) => void): void {
    if (this.some) { // in squares a little wider than it reaches: whoever is near enough to a corner is in one of the nine round it
      const bins = new Map<number, number[]>(), wide = reach * 1.001, bin = (x: number, z: number) => Math.floor(x / wide) * 65536 + Math.floor(z / wide); pts.forEach((p, q) => { const b = bin(p[0], p[1]), l = bins.get(b); if (l) l.push(q); else bins.set(b, [q]); });
      for (const k of this.some) {
        const x = this.x0 + (k % this.nx) * this.cell, z = this.z0 + Math.floor(k / this.nx) * this.cell, b = bin(x, z); let best = Infinity, which = 0;
        for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) for (const q of bins.get(b + a * 65536 + e) ?? NONE) { const d = Math.hypot(x - pts[q][0], z - pts[q][1]); if (d < best || (d === best && q < which)) { best = d; which = q; } }
        if (best <= reach) fn(k, best, which);
      }
      return;
    }
    const n = this.nx, c = this.cell, X = this.x0, Z = this.z0, west = (p: P2) => Math.max(0, Math.ceil((p[0] - reach - X) / c)), east = (p: P2) => Math.min(n - 1, Math.floor((p[0] + reach - X) / c)), north = (p: P2) => Math.max(0, Math.ceil((p[1] - reach - Z) / c)), south = (p: P2) => Math.min(n - 1, Math.floor((p[1] + reach - Z) / c));
    let i0 = n, i1 = -1, j0 = n, j1 = -1; for (const p of pts) { i0 = Math.min(i0, west(p)); i1 = Math.max(i1, east(p)); j0 = Math.min(j0, north(p)); j1 = Math.max(j1, south(p)); } if (i1 < i0 || j1 < j0) return;
    const w = i1 - i0 + 1, all = w * (j1 - j0 + 1), best = new Float64Array(all).fill(Infinity), which = new Int32Array(all), most = new Float64Array(all).fill(reach * reach * (1 + 1e-12));
    // Every sixteenth point first, then those between: so most cells know early how near it gets, and the square of a distance is enough to pass on.
    for (let by = 32; by > 1; by >>= 1) for (let q = by === 32 ? 0 : by >> 1; q < pts.length; q += by === 32 ? 16 : by) {
      const p = pts[q], a0 = west(p), a1 = east(p), b1 = south(p);
      for (let j = north(p); j <= b1; j++) { const dz = Z + j * c - p[1]; for (let i = a0, k = (j - j0) * w + a0 - i0; i <= a1; i++, k++) { const dx = X + i * c - p[0], d2 = dx * dx + dz * dz; if (d2 > most[k]) continue; const d = Math.hypot(dx, dz); if (d <= reach && (d < best[k] || (d === best[k] && q < which[k]))) { best[k] = d; which[k] = q; most[k] = d2 * (1 + 1e-12); } } }
    }
    for (let j = j0, k = 0; j <= j1; j++) for (let i = i0; i <= i1; i++, k++) if (best[k] < Infinity) fn(j * n + i, best[k], which[k]);
  }
  private tread(t: Trail): void {
    const y = t.points.map(([x, z]) => this.read(this.H, x, z)), n = this.nx; // the land as it is now: a path goes down to a ford, not over a dam
    for (let r = 0; r < 14; r++) for (let i = 1; i < y.length - 1; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
    this.near(t.points, t.width * 0.5 + 2.4, (k, d, i) => {
      this.toP[k] = Math.min(this.toP[k], Math.max(0, d - t.width * 0.5 + 0.5));
      if (this.wa[k] > -1e8) return; // a ford: the stream keeps its bed
      const w = t.width * 0.5, x = this.x0 + (k % n) * this.cell, z = this.z0 + Math.floor(k / n) * this.cell;
      const keep = smooth(w * 0.55, w + 1.5, d), dip = 0.085 * smooth(w + 0.25, w * 0.3, d) - 0.03 * Math.exp(-(((d - w - 0.35) / 0.3) ** 2)); // worn in, with a small ridge at the side
      this.H[k] = mix(y[i] + 0.035 * noise2(x * 1.3, z * 1.3) + 0.012 * noise2(x * 4.1, z * 4.1), this.H[k], keep) - dip;
    });
  }
  private course(s: Trail): { points: P2[]; level: number[]; width: number } {
    const pts = s.points, raw = pts.map(([x, z]) => this.shape(x, z, false)), down = raw[0] >= raw[raw.length - 1] ? pts : [...pts].reverse(), y = down === pts ? raw : [...raw].reverse();
    for (let r = 0; r < 10; r++) for (let i = 1; i < y.length - 1; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
    const level: number[] = [];
    for (let i = 0, l = Infinity; i < y.length; i++) level.push((l = Math.min(l - 0.0015, y[i] - 0.42 - 0.25 * (0.5 + 0.5 * noise2(i * 0.03, 9)))));
    return { points: [...down], level, width: s.width };
  }
  private brook({ points, level, width }: { points: P2[]; level: number[]; width: number }): void {
    const n = this.nx, w = width / 2;
    this.near(points, w + 15, (k, d, i) => {
      const x = this.x0 + (k % n) * this.cell, z = this.z0 + Math.floor(k / n) * this.cell, e = w * (1 + 0.35 * noise2(x * 0.4, z * 0.4)), bed = level[i] - 0.24 * (1 - (Math.min(d, e) / e) ** 2) - 0.02 + 0.07 * noise2(x * 1.7, z * 1.7);
      this.toS[k] = Math.min(this.toS[k], Math.max(0, d - e));
      if (d < e + 0.9) this.wa[k] = Math.max(this.wa[k], level[i]);
      // A cut edge of a hand or two, then a shallow valley that fades into the land.
      const cut = 0.30 + 0.16 * noise2(x * 0.23 + 5, z * 0.23), bank = level[i] + 0.03 + cut * smooth(0, 0.55, d - e) + Math.max(0, d - e) * 0.13;
      const h = this.H; h[k] = d < e ? Math.min(h[k], bed) : mix(Math.min(bank + 0.25 * (h[k] - this.shape(x, z, false)), Math.max(h[k], bank)), h[k], smooth(e + 2, w + 14, d));
    });
  }

  /** The corner of the square a place lies in. */
  private corner(x: number, z: number): number { const n = this.nx; return Math.floor(clamp((z - this.z0) / this.cell, 0, n - 1.001)) * n + Math.floor(clamp((x - this.x0) / this.cell, 0, n - 1.001)); }
  /** Bilinear look-up in any of the maps. */
  read(map: Float32Array, x: number, z: number): number {
    const n = this.nx, u = clamp((x - this.x0) / this.cell, 0, n - 1.001), v = clamp((z - this.z0) / this.cell, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * n + i;
    return mix(mix(map[k], map[k + 1], f), mix(map[k + n], map[k + n + 1], f), g);
  }
  y(x: number, z: number): number { return this.read(this.h, x, z); }
  /** Upward direction of the ground, over about a metre. */
  slope(x: number, z: number, r = 0.5): [number, number, number] { const a = (this.y(x + r, z) - this.y(x - r, z)) / (2 * r), b = (this.y(x, z + r) - this.y(x, z - r)) / (2 * r), l = Math.hypot(a, 1, b); return [-a / l, 1 / l, -b / l]; }
  inside(x: number, z: number, margin = 0): boolean { const n = (this.nx - 1) * this.cell; return x > this.x0 + margin && z > this.z0 + margin && x < this.x0 + n - margin && z < this.z0 + n - margin; }

  /**
   * Triangles where the ground bends and few where it does not (right-triangle network after Evans, as in Martini). Positions,
   * normals from the full grid, uv = metres from the corner.
   */
  mesh(fine = 0.03, coarse = 0.3): { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array } {
    const n = this.nx, t = n - 1, h = this.h, s = this.cell, X = this.x0, Z = this.z0, err = new Float32Array(n * n), half = this.o.inner, cx = X + (t * s) / 2, cz = Z + (t * s) / 2, { by } = this;
    const allowed = (i: number, j: number): number => { const x = X + i * s, z = Z + j * s, d = Math.max(Math.abs(x - cx), Math.abs(z - cz)) - half, wide = mix(fine, coarse, smooth(-2, 30, d)); return by && by[j * n + i] ? Math.min(wide, 0.025) : wide; }; // beside a yard the drawn land must not poke through it
    // How far the ground is from the middle of every line that could be left whole, in shares of what is allowed there; never less than that of the lines inside the two triangles on it.
    // From the smallest up: first the sides of all squares of a size, then the diagonal that each is cut along. It leads to the middle of the square of which this one is a quarter.
    const miss = (i: number, j: number, a: number, b: number): number => Math.abs((h[a] + h[b]) / 2 - h[j * n + i]) / allowed(i, j);
    for (let q = 2; q <= t; q *= 2) {
      const r = q >> 1, e = q >> 2, side = (i: number, j: number, step: number): void => {
        const m = j * n + i; let w = Math.fround(miss(i, j, m - r * step, m + r * step));
        if (e) { if (j >= e) { if (i >= e && err[m - e * n - e] > w) w = err[m - e * n - e]; if (i + e <= t && err[m - e * n + e] > w) w = err[m - e * n + e]; } if (j + e <= t) { if (i >= e && err[m + e * n - e] > w) w = err[m + e * n - e]; if (i + e <= t && err[m + e * n + e] > w) w = err[m + e * n + e]; } }
        err[m] = w;
      };
      for (let j = 0; j <= t; j += q) for (let i = r; i < t; i += q) { side(i, j, 1); side(j, i, n); }
      for (let j = r; j < t; j += q) for (let i = r; i < t; i += q) {
        const m = j * n + i, across = (((i - r) / q) & 1) === (((j - r) / q) & 1) ? r * n + r : r * n - r;
        err[m] = Math.max(Math.fround(miss(i, j, m - across, m + across)), err[m - r], err[m + r], err[m - r * n], err[m + r * n]);
      }
    }
    const ids = new Uint32Array(n * n), at = new Uint32Array(n * n); let count = 0, idx = new Uint32Array(1 << 17), m = 0;
    const vert = (x: number, y: number): number => { const k = y * n + x; if (!ids[k]) { at[count] = k; ids[k] = ++count; } return ids[k] - 1; }, cut = (ax: number, ay: number, bx: number, by: number, qx: number, qy: number): void => {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (Math.abs(ax - qx) + Math.abs(ay - qy) > 1 && err[my * n + mx] > 1) { cut(qx, qy, ax, ay, mx, my); cut(bx, by, qx, qy, mx, my); return; }
      if (m + 3 > idx.length) { const more = new Uint32Array(idx.length * 2); more.set(idx); idx = more; }
      // Seen from above every triangle must turn the same way.
      const a = vert(ax, ay), b = vert(bx, by), q = vert(qx, qy), turn = (by - ay) * (qx - ax) - (bx - ax) * (qy - ay) < 0; idx[m++] = a; idx[m++] = turn ? q : b; idx[m++] = turn ? b : q;
    };
    cut(0, 0, t, t, t, 0); cut(t, t, 0, 0, 0, t);
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const k = at[i], x = k % n, y = (k - x) / n, l = h[k - (x > 0 ? 1 : 0)], r = h[k + (x < t ? 1 : 0)], u = h[k - (y > 0 ? n : 0)], d = h[k + (y < t ? n : 0)], a = (l - r) / (2 * s), b = (u - d) / (2 * s), q = Math.hypot(a, 1, b);
      position[i * 3] = X + x * s; position[i * 3 + 1] = h[k]; position[i * 3 + 2] = Z + y * s; normal[i * 3] = a / q; normal[i * 3 + 1] = 1 / q; normal[i * 3 + 2] = b / q; uv[i * 2] = x * s; uv[i * 2 + 1] = y * s;
    }
    return { position, normal, uv, index: idx.slice(0, m) };
  }
}

/** Rolling forest ground: ridges and hollows, mounds where old trees fell, small bumps; it climbs outside the playable part so no edge shows. */
export function woodland(seed: number, hills: number, inner: number, rim = 1): GroundOptions['shape'] {
  const s = seed * 13.37, wide = new FbmNear(2, 0.4), [mid, low, edge, mound, bump] = Array.from({ length: 5 }, () => new NoiseNear());
  return (x, z, rough) => {
    let y = hills * (4.2 * wide.at(x / 78 + s, z / 78 - s) + 1.3 * mid.at(x / 23 - s, z / 23 + s)) + 0.34 * low.at(x / 8.5 + s, z / 8.5);
    const out = Math.max(Math.abs(x), Math.abs(z)) - inner;
    if (out > 0) y += rim * (3 + 7 * hills) * smooth(0, 62, out) * (0.75 + 0.5 * edge.at(x / 40, z / 40 + s));
    if (rough) { const m = mound.at(x / 2.6 + s, z / 2.6 - s); y += 0.12 * m * Math.abs(m) + 0.045 * bump.at(x / 1.15, z / 1.15 + s); }
    return y;
  };
}

/**
 * Where lanes run, as metres and not as a mask, so that a coarse map still gives a clean edge: for the first lane and for all others
 * the distance to the right of the middle (r, b) and outside the edge (g, a), -4 to 4 m in a byte. The floor draws edges from it.
 */
export function laneMap(lanes: readonly { points: readonly P2[]; width: number }[], x0: number, z0: number, size: number, n = 1024): Uint8Array<ArrayBuffer> {
  const cell = size / n, out = new Uint8Array(n * n * 4).fill(255), best = [0, 1].map(() => new Float32Array(n * n).fill(1e9)), byte = (v: number) => Math.round(255 * Math.max(0, Math.min(1, (v + 4) / 8)));
  lanes.forEach((l, k) => { const c = Math.min(1, k), low = best[c]; for (let i = 1; i < l.points.length; i++) {
    const [ax, az] = l.points[i - 1], [bx, bz] = l.points[i], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-6, far = l.width / 2 + 4.2, i0 = Math.max(0, Math.floor((Math.min(ax, bx) - far - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + far - x0) / cell)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - far - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + far - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) { const px = x0 + (q + 0.5) * cell - ax, pz = z0 + (j + 0.5) * cell - az, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (L * L))), d = Math.hypot(px - dx * t, pz - dz * t), at = j * n + q; if (d >= low[at]) continue; low[at] = d; out[at * 4 + c * 2] = byte(dx * pz - dz * px > 0 ? d : -d); out[at * 4 + c * 2 + 1] = byte(d - l.width / 2); }
  } });
  return out;
}
