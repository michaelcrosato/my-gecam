import type { Object3D } from 'three/webgpu';
import type { Surface } from '../../contract.ts';
import type { Claimed } from '../../world/claims.ts';
import type { HeightSource } from './heights.ts';
import { clamp, fbm2, mix, noise2, smooth } from './noise.ts';

export type P2 = readonly [number, number];
/** A line on the ground, sampled every half metre. */
export interface Trail { points: P2[]; width: number }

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

/** Walkable ground on a square grid, with what people and water did to it. */
export class Ground implements HeightSource {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number;
  readonly block = 16;
  min = Infinity; max = -Infinity;
  readonly h: Float32Array;
  /** Metres to the middle of the nearest trail (up to 8) and stream, and metres into a clearing's edge (positive inside). */
  readonly toPath: Float32Array; readonly toStream: Float32Array; readonly open: Float32Array;
  /** Water level where a stream runs, else -1e9. */
  readonly water: Float32Array;
  readonly o: GroundOptions;
  /** Stream lines with their falling water level, for the water mesh. */
  readonly brooks: { points: P2[]; level: number[]; width: number }[] = [];
  private lo: Float32Array; private hi: Float32Array; private nb: number;

  constructor(o: GroundOptions) {
    const natural = o.shape; this.o = o = o.beside ? { ...o, shape: (x, z, rough) => this.beside(x, z, natural(x, z, rough)) } : o;
    const n = (o.cells ?? 512) + 1, at = o.at ?? [0, 0]; this.cell = o.size / (n - 1); this.h = new Float32Array(n * n);
    this.nx = this.nz = n; this.x0 = at[0] - o.size / 2; this.z0 = at[1] - o.size / 2;
    this.toPath = new Float32Array(n * n).fill(8); this.toStream = new Float32Array(n * n).fill(8); this.open = new Float32Array(n * n).fill(-8); this.water = new Float32Array(n * n).fill(-1e9);
    this.nb = Math.ceil((n - 1) / this.block); this.lo = new Float32Array(this.nb * this.nb); this.hi = new Float32Array(this.nb * this.nb);
    this.make();
  }
  /** The land has been taken away. A game may still ask how high it was; what paths and brooks did to it nobody needs any more. */
  fade(): void { const none = new Float32Array(this.nx + 2); Object.assign(this, { toPath: none, toStream: none, open: none, water: none }); }
  /** Works out all heights, again when somebody has built here in the meantime. */
  make(): void {
    const { o, h, nx: n, cell: c } = this;
    this.toPath.fill(8); this.toStream.fill(8); this.open.fill(-8); this.water.fill(-1e9); this.brooks.length = 0; this.min = Infinity; this.max = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = o.shape(this.x0 + i * c, this.z0 + j * c, true);
    for (const q of o.clearings ?? []) this.each(q.at, q.radius + 8, (k, d, x, z) => {
      const edge = q.radius * (1 + 0.16 * noise2(x * 0.35 + 3, z * 0.35)) - d;
      this.open[k] = Math.max(this.open[k], edge);
      h[k] = mix(h[k], o.shape(q.at[0] + (x - q.at[0]) * 0.55, q.at[1] + (z - q.at[1]) * 0.55, false), 0.75 * smooth(-3, 3, edge)); // people camp where it is level
    });
    for (const s of o.streams ?? []) this.brook(s);
    for (const t of o.trails ?? []) this.tread(t);
    for (let b = 0; b < this.nb; b++) for (let a = 0; a < this.nb; a++) {
      let lo = Infinity, hi = -Infinity;
      for (let j = b * 16; j <= Math.min(n - 1, b * 16 + 16); j++) for (let i = a * 16; i <= Math.min(n - 1, a * 16 + 16); i++) { const y = h[j * n + i]; if (y < lo) lo = y; if (y > hi) hi = y; }
      this.lo[b * this.nb + a] = lo; this.hi[b * this.nb + a] = hi; this.min = Math.min(this.min, lo); this.max = Math.max(this.max, hi);
    }
  }
  /** Land beside a yard: level at its fence and just below its ground inside. Outside this land's own part it goes down under the meadow round the neighbour's house. */
  private beside(x: number, z: number, y: number): number {
    const b = this.o.beside!, at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half;
    for (const c of b.claims()) {
      if (c.owner === b.owner) continue; const d = c.out(x, z); if (d > 90) continue;
      if (c.country) { const m = c.country(x, z) + 0.12, up = y > m + 0.6 ? y : m + 0.6 * Math.exp((y - m - 0.6) / 0.6); y = mix(mix(y, up, smooth(90, 60, d)), m - 1.4, smooth(0.5, 7, past) * smooth(72, 34, d)); y = mix(Math.min(m, c.y) - 1.4, y, smooth(8, 13, d + 2.5 * noise2(x / 6, z / 6))); } // the meadow reaches to the first trees
      else { const h = c.level?.(x, z) ?? c.y, wide = c.verge ? Math.min(15, 1.5 + 3 * Math.abs(y - h)) : 15; y = d > 0 ? mix(h - 0.03, y, smooth(0.5, wide, d)) : c.verge ? h - 0.03 - 0.05 * smooth(0, 0.6, -d) : h - 0.03 - 0.42 * smooth(0, 1, -d); } // a yard runs out into the land slowly, a road has banks; a yard may have a street in it that lies lower than its lawns
    }
    return y;
  }
  /** Metres to the nearest neighbour's yard, at most 99. Beside a road they count fourfold: its verge is as narrow as that. */
  toYard(x: number, z: number): number { const b = this.o.beside; let d = 99; if (b) for (const c of b.claims()) if (c.owner !== b.owner) d = Math.min(d, c.out(x, z) * (c.verge ? 4 : 1)); return d; }
  /** Is this place under somebody else's yard or meadow? Nothing grows there. */
  covered(x: number, z: number, room = 0): boolean {
    const b = this.o.beside; if (!b) return false; const at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half;
    return b.claims().some((c) => { if (c.owner === b.owner) return false; const d = c.out(x, z); return d < (c.country ? 10 : c.verge ? Math.min(2.5, room * 5) : 1.5) + room || (past > 3 && d < 50 && !!c.country); });
  }
  /** Metres into this land from the line where a neighbour's yard or meadow ends, negative out there; 99 where nobody is near. */
  seam(x: number, z: number): number {
    const b = this.o.beside; if (!b) return 99; const at = this.o.at ?? [0, 0], past = Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) - b.half; let e = 99;
    for (const c of b.claims()) { if (c.owner === b.owner) continue; const d = c.out(x, z); if (d < 72) e = Math.min(e, c.country ? Math.min(d - 10.5, 3.5 - past) : c.verge ? d * 3 - 2 : d - 2); }
    return e;
  }
  at(i: number, j: number): number { return this.h[j * this.nx + i]; }
  low(a: number, b: number): number { return this.lo[b * this.nb + a]; }
  high(a: number, b: number): number { return this.hi[b * this.nb + a]; }
  surface(x: number, z: number): Surface { return this.o.surface?.(x, z, this) ?? 'dirt'; }

  private each(p: P2, r: number, fn: (k: number, d: number, x: number, z: number) => void): void {
    const n = this.nx, c = this.cell, i0 = Math.max(0, Math.ceil((p[0] - r - this.x0) / c)), i1 = Math.min(n - 1, Math.floor((p[0] + r - this.x0) / c)), j0 = Math.max(0, Math.ceil((p[1] - r - this.z0) / c)), j1 = Math.min(n - 1, Math.floor((p[1] + r - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = this.x0 + i * c, z = this.z0 + j * c, d = Math.hypot(x - p[0], z - p[1]); if (d <= r) fn(j * n + i, d, x, z); }
  }
  /** Distance to a line for every cell near it, and which part of the line is nearest. */
  private near(pts: readonly P2[], reach: number, fn: (k: number, d: number, i: number) => void): void {
    const best = new Map<number, number>(), which = new Map<number, number>();
    pts.forEach((p, i) => this.each(p, reach, (k, d) => { if (d < (best.get(k) ?? 1e9)) { best.set(k, d); which.set(k, i); } }));
    for (const [k, d] of best) fn(k, d, which.get(k)!);
  }
  private tread(t: Trail): void {
    const y = t.points.map(([x, z]) => this.y(x, z)), n = this.nx; // the land as it is now: a path goes down to a ford, not over a dam
    for (let r = 0; r < 14; r++) for (let i = 1; i < y.length - 1; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
    this.near(t.points, t.width * 0.5 + 2.4, (k, d, i) => {
      this.toPath[k] = Math.min(this.toPath[k], Math.max(0, d - t.width * 0.5 + 0.5));
      if (this.water[k] > -1e8) return; // a ford: the stream keeps its bed
      const w = t.width * 0.5, x = this.x0 + (k % n) * this.cell, z = this.z0 + Math.floor(k / n) * this.cell;
      const keep = smooth(w * 0.55, w + 1.5, d), dip = 0.085 * smooth(w + 0.25, w * 0.3, d) - 0.03 * Math.exp(-(((d - w - 0.35) / 0.3) ** 2)); // worn in, with a small ridge at the side
      this.h[k] = mix(y[i] + 0.035 * noise2(x * 1.3, z * 1.3) + 0.012 * noise2(x * 4.1, z * 4.1), this.h[k], keep) - dip;
    });
  }
  private brook(s: Trail): void {
    const { shape } = this.o, pts = s.points, raw = pts.map(([x, z]) => shape(x, z, false)), down = raw[0] >= raw[raw.length - 1] ? pts : [...pts].reverse(), y = down === pts ? raw : [...raw].reverse(), w = s.width / 2;
    for (let r = 0; r < 10; r++) for (let i = 1; i < y.length - 1; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
    const level: number[] = [];
    for (let i = 0, l = Infinity; i < y.length; i++) level.push((l = Math.min(l - 0.0015, y[i] - 0.42 - 0.25 * (0.5 + 0.5 * noise2(i * 0.03, 9)))));
    this.brooks.push({ points: [...down], level, width: s.width });
    const n = this.nx;
    this.near(down, w + 15, (k, d, i) => {
      const x = this.x0 + (k % n) * this.cell, z = this.z0 + Math.floor(k / n) * this.cell, e = w * (1 + 0.35 * noise2(x * 0.4, z * 0.4)), bed = level[i] - 0.24 * (1 - (Math.min(d, e) / e) ** 2) - 0.02 + 0.07 * noise2(x * 1.7, z * 1.7);
      this.toStream[k] = Math.min(this.toStream[k], Math.max(0, d - e));
      if (d < e + 0.9) this.water[k] = Math.max(this.water[k], level[i]);
      // A cut edge of a hand or two, then a shallow valley that fades into the land.
      const cut = 0.30 + 0.16 * noise2(x * 0.23 + 5, z * 0.23), bank = level[i] + 0.03 + cut * smooth(0, 0.55, d - e) + Math.max(0, d - e) * 0.13;
      this.h[k] = d < e ? Math.min(this.h[k], bed) : mix(Math.min(bank + 0.25 * (this.h[k] - shape(x, z, false)), Math.max(this.h[k], bank)), this.h[k], smooth(e + 2, w + 14, d));
    });
  }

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
    const n = this.nx, t = n - 1, h = this.h, err = new Float32Array(n * n), half = this.o.inner, cx = this.x0 + (t * this.cell) / 2, cz = this.z0 + (t * this.cell) / 2;
    const allowed = (k: number): number => { const x = Math.abs(this.x0 + (k % n) * this.cell - cx), z = Math.abs(this.z0 + Math.floor(k / n) * this.cell - cz), d = Math.max(x, z) - half; const wide = mix(fine, coarse, smooth(-2, 30, d)); return this.o.beside && this.toYard(this.x0 + (k % n) * this.cell, this.z0 + Math.floor(k / n) * this.cell) < 20 ? Math.min(wide, 0.025) : wide; }; // beside a yard the drawn land must not poke through it
    const num = t * t * 2 - 2, parents = num - t * t, coord = (id0: number, out: Int32Array): void => {
      let id = id0 + 2, ax = 0, ay = 0, bx = 0, by = 0, qx = 0, qy = 0;
      if (id & 1) bx = by = qx = t; else ax = ay = qy = t;
      while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = qx; ay = qy; } else { ax = bx; ay = by; bx = qx; by = qy; } qx = mx; qy = my; }
      out[0] = ax; out[1] = ay; out[2] = bx; out[3] = by; out[4] = qx; out[5] = qy;
    }, c = new Int32Array(6);
    for (let i = num - 1; i >= 0; i--) {
      coord(i, c);
      const [ax, ay, bx, by, qx, qy] = c, mx = (ax + bx) >> 1, my = (ay + by) >> 1, m = my * n + mx, e = Math.abs((h[ay * n + ax] + h[by * n + bx]) / 2 - h[m]) / allowed(m);
      if (e > err[m]) err[m] = e;
      if (i < parents) { const l = ((ay + qy) >> 1) * n + ((ax + qx) >> 1), r = ((by + qy) >> 1) * n + ((bx + qx) >> 1), w = Math.max(err[m], err[l], err[r]); err[m] = w; }
    }
    const ids = new Uint32Array(n * n), pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    let count = 0;
    const s = this.cell, vert = (x: number, y: number): number => {
      const k = y * n + x;
      if (ids[k]) return ids[k] - 1;
      const l = h[k - (x > 0 ? 1 : 0)], r = h[k + (x < t ? 1 : 0)], u = h[k - (y > 0 ? n : 0)], d = h[k + (y < t ? n : 0)], a = (l - r) / (2 * s), b = (u - d) / (2 * s), q = Math.hypot(a, 1, b);
      pos.push(this.x0 + x * s, h[k], this.z0 + y * s); nrm.push(a / q, 1 / q, b / q); uv.push(x * s, y * s);
      return (ids[k] = ++count) - 1;
    }, cut = (ax: number, ay: number, bx: number, by: number, qx: number, qy: number): void => {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (Math.abs(ax - qx) + Math.abs(ay - qy) > 1 && err[my * n + mx] > 1) { cut(qx, qy, ax, ay, mx, my); cut(bx, by, qx, qy, mx, my); } else idx.push(vert(ax, ay), vert(bx, by), vert(qx, qy));
    };
    cut(0, 0, t, t, t, 0); cut(t, t, 0, 0, 0, t);
    // Seen from above every triangle must turn the same way.
    for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, q = idx[i + 2] * 3, y = (pos[b + 2] - pos[a + 2]) * (pos[q] - pos[a]) - (pos[b] - pos[a]) * (pos[q + 2] - pos[a + 2]); if (y < 0) { const w = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = w; } }
    return { position: Float32Array.from(pos), normal: Float32Array.from(nrm), uv: Float32Array.from(uv), index: Uint32Array.from(idx) };
  }
}

/** Rolling forest ground: ridges and hollows, mounds where old trees fell, small bumps; it climbs outside the playable part so no edge shows. */
export function woodland(seed: number, hills: number, inner: number, rim = 1): GroundOptions['shape'] {
  const s = seed * 13.37;
  return (x, z, rough) => {
    let y = hills * (4.2 * fbm2(x / 78 + s, z / 78 - s, 2, 0.4) + 1.3 * noise2(x / 23 - s, z / 23 + s)) + 0.34 * noise2(x / 8.5 + s, z / 8.5);
    const out = Math.max(Math.abs(x), Math.abs(z)) - inner;
    if (out > 0) y += rim * (3 + 7 * hills) * smooth(0, 62, out) * (0.75 + 0.5 * noise2(x / 40, z / 40 + s));
    if (rough) { const m = noise2(x / 2.6 + s, z / 2.6 - s); y += 0.12 * m * Math.abs(m) + 0.045 * noise2(x / 1.15, z / 1.15 + s); }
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
