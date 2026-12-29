import type { Material } from 'three/webgpu';
import type { Surface } from '../../contract.ts';
import { newPose, type RoadLine } from './line.ts';
import { type Extra, extra, type Soup } from './mesh.ts';
import type { Section, Works } from './works.ts';

/** Smooth hills from a seed: value noise with soft steps, about -1..1. */
export function hills(seed: number): (x: number, z: number) => number {
  const h = (i: number, j: number) => { let t = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(j + seed * 7919, 0x165667b1); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
  return (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
}

/**
 * What the pieces of a road say about a place, the nearest loudest: the same on both sides of the middle between two bends, so that no step runs
 * through the land there. `say` gets a row of the road.
 */
export function among(line: RoadLine, say: (row: number, x: number, z: number) => number): (x: number, z: number) => number {
  const rows: number[] = [], step = Math.max(1, Math.round(Math.max(8, line.length / 700) / line.step)); for (let i = 0; i < line.rows - (line.closed ? 1 : 0); i += step) rows.push(i);
  return (x, z) => { let sum = 0, all = 0; for (const i of rows) { const a = x - line.px[i], b = z - line.pz[i], q = a * a + b * b + 64, w = 1 / (q * q); all += w; sum += w * say(i, x, z); } return sum / all; };
}

/** A wall that holds the hill back, as three points of its cross section: its foot, the top of its face, the back edge of its top. Metres from the paved edge, and above the road. */
export type HillWall = readonly [foot: readonly [number, number], top: readonly [number, number], back: readonly [number, number]];
export interface LandOptions {
  /** The road on this land and half its built width: the ground there is flat and just below the surface. */
  line: RoadLine;
  half: number;
  /** The land as it was before the road came; `edge` is how far the place is from the pavement now. */
  natural: (x: number, z: number, edge: number) => number;
  /** Rise and fall per metre of the slopes that lead from the road to the natural land. */
  cut: number;
  fill: number;
  /** Metres beside the road that are modelled finely, and the grid beyond, whose cells are halved until `fine` where they meet. */
  near: number;
  cell: number;
  fine?: number;
  /** Metres of land around the road, and how far plain hills go on behind it. */
  margin: number;
  far?: number;
  /** Metres from the paved edge that stay level. */
  bench?: number;
  /** Depth of the ditch on the side of the hill. */
  ditch?: number;
  material: Material;
  farMaterial?: Material;
  surface: Surface;
  /** What the ground is like: extras for the material by distance from the paved edge and by slope. */
  tone?: (x: number, z: number, edge: number, d: number, side: number) => Extra;
  /** More metres that stay level at some places: lay-bys, yards. */
  level?: (d: number, side: number) => number;
  /** Here the road runs under the hill, which closes `roof` metres above it. The mouths are walls that reach `wings` metres beyond the paved edges. */
  tunnels?: { list: readonly { from: number; to: number }[]; roof: number; wings: number };
  /** Walls that hold the hill back, and the distances at which they begin and end. */
  walls?: { at: (d: number, side: number) => HillWall | null; ends: readonly number[] };
}

/** What a place is to the road: metres from its paved edge (negative on it), where along it, metres to the right, and whether the road runs under the hill there. */
export interface Beside { edge: number; d: number; side: number; under: boolean }
/** A line across the land beside the road: from a point on its middle outwards, at a distance `d` along it; `turn` is what a metre of it goes to the right. */
interface Ray { x: number; z: number; ux: number; uz: number; d: number; turn: number }

/** A sheet of points as smooth ground: `m` columns, `n` rows along the road. `flip` when columns run to the left. `V` holds metres beside the road, for what is mown along it. `skirt`: the last column hangs down so far. */
export function sheet(out: Soup, X: Float64Array, Y: Float64Array, Z: Float64Array, E: Uint32Array, m: number, n: number, flip: boolean, keep: (i: number, k: number) => boolean, pitch = m, V?: Float64Array, skirt = 0): void {
  const base = out.count, f = flip ? -1 : 1, w = skirt ? m + 1 : m;
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const c = i * pitch + k, a = i * pitch + Math.max(0, k - 1), b = i * pitch + Math.min(m - 1, k + 1), d = Math.max(0, i - 1) * pitch + k, e = Math.min(n - 1, i + 1) * pitch + k;
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[e] - X[d], vy = Y[e] - Y[d], vz = Z[e] - Z[d];
    let nx = (uy * vz - uz * vy) * f, ny = (uz * vx - ux * vz) * f, nz = (ux * vy - uy * vx) * f; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (ny < 0) { nx = 0; ny = 1; nz = 0; }
    out.vert(X[c], Y[c], Z[c], nx, ny, nz, 0, V ? V[c] : 0, E[c]);
    if (skirt && k === m - 1) out.vert(X[c], Y[c] - skirt, Z[c], nx, ny, nz, 0, V ? V[c] : 0, E[c]);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < w - 1; k++) { if (!keep(i, k)) continue; const a = base + i * w + k, b = a + 1, c = a + w + 1, d = a + w; if (flip) out.quad(b, a, d, c); else out.quad(a, b, c, d); }
}

/** How high the triangles laid into it lie at a place. */
export class Relief {
  private t = new Float32Array(9 * 4096);
  private n = 0;
  private cells = new Map<number, number[]>();
  private static readonly SIZE = 12;
  private key(i: number, j: number): number { return (i + 32768) * 65536 + j + 32768; }
  add(t: Float32Array): void {
    if ((this.n * 9 + t.length) > this.t.length) { const b = new Float32Array(Math.max(this.t.length * 2, this.n * 9 + t.length)); b.set(this.t); this.t = b; }
    this.t.set(t, this.n * 9);
    for (let i = 0; i < t.length; i += 9, this.n++) {
      const S = Relief.SIZE, x0 = Math.min(t[i], t[i + 3], t[i + 6]), x1 = Math.max(t[i], t[i + 3], t[i + 6]), z0 = Math.min(t[i + 2], t[i + 5], t[i + 8]), z1 = Math.max(t[i + 2], t[i + 5], t[i + 8]);
      for (let a = Math.floor(x0 / S); a <= Math.floor(x1 / S); a++) for (let b = Math.floor(z0 / S); b <= Math.floor(z1 / S); b++) { const k = this.key(a, b), l = this.cells.get(k); if (l) l.push(this.n); else this.cells.set(k, [this.n]); }
    }
  }
  /** The highest of them, or undefined where there is none. */
  at(x: number, z: number): number | undefined {
    const l = this.cells.get(this.key(Math.floor(x / Relief.SIZE), Math.floor(z / Relief.SIZE))), t = this.t; if (!l) return undefined;
    let best = -Infinity;
    for (const n of l) {
      const i = n * 9, x0 = t[i], z0 = t[i + 2], ax = t[i + 3] - x0, az = t[i + 5] - z0, bx = t[i + 6] - x0, bz = t[i + 8] - z0, det = ax * bz - az * bx; if (Math.abs(det) < 1e-5) continue;
      const u = ((x - x0) * bz - (z - z0) * bx) / det, v = (ax * (z - z0) - az * (x - x0)) / det;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0002) best = Math.max(best, t[i + 1] + u * (t[i + 4] - t[i + 1]) + v * (t[i + 7] - t[i + 1]));
    }
    return best > -Infinity ? best : undefined;
  }
}

/** Where the points of the fine ground lie between the paved edge and its rim, on smooth land and on rugged land. */
const SMOOTH = [0, 0.018, 0.045, 0.085, 0.15, 0.25, 0.4, 0.62, 1], RUGGED = [0, 0.018, 0.045, 0.085, 0.15, 0.25, 0.37, 0.5, 0.64, 0.81, 1];
/** Pieces of road closer than this to a place have a say in how the ground lies there. */
const SAY = 48;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v)), soft = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/**
 * Ground that fits itself to a road: natural hills far away, cuttings and banks where the road needs them, level ground beneath it. One closed
 * surface: fine rows beside the road and around its ends, and a grid for the rest, cut exactly where they end. What is drawn is what is solid.
 */
export class Land {
  readonly o: LandOptions;
  private p = newPose();
  private relief = new Relief();
  /** Rows of the road three metres apart by place, where it passes itself or runs through a hill; otherwise nothing. */
  private rows: Map<number, number[]> | null = null;
  private plain: { x: number; z: number; sx: number; sz: number; nx: number; nz: number; h: Float64Array; whole: Uint8Array } | null = null;
  constructor(o: LandOptions) {
    this.o = o; const { line } = o, step = Math.max(1, Math.round(3 / line.step)), rows = new Map<number, number[]>(); let meets = !!o.tunnels?.list.length;
    for (let i = 0; i < line.rows; i += step) { const k = cellOf(line.px[i], line.pz[i]), l = rows.get(k); if (l) l.push(i); else rows.set(k, [i]); }
    for (let i = 0; i < line.rows && !meets; i += step * 4) this.around(rows, line.px[i], line.pz[i], SAY * 2, (j, far) => { if (far < SAY * 2 && this.apart(i * line.step, j * line.step) > SAY * 4) meets = true; });
    if (meets) this.rows = rows;
  }
  private around(rows: Map<number, number[]>, x: number, z: number, reach: number, fn: (row: number, far: number) => void): void {
    const { px, pz } = this.o.line;
    for (let a = Math.floor((x - reach) / CELL); a <= Math.floor((x + reach) / CELL); a++) for (let b = Math.floor((z - reach) / CELL); b <= Math.floor((z + reach) / CELL); b++) { const l = rows.get(cellKey(a, b)); if (l) for (const i of l) fn(i, Math.hypot(px[i] - x, pz[i] - z)); }
  }
  /** Metres of road between two distances. */
  private apart(a: number, b: number): number { const s = Math.abs(a - b), { line } = this.o; return line.closed ? Math.min(s, line.length - s) : s; }
  /** Metres into a tunnel; negative outside. */
  private depth(d: number): number { let most = -Infinity; for (const t of this.o.tunnels?.list ?? []) most = Math.max(most, Math.min(d - t.from, t.to - d)); return most; }

  /** The road next to a place. */
  beside(x: number, z: number): Beside {
    const { line, half } = this.o, q = line.nearest({ x, z }, true), p = line.pose(q.distance, this.p);
    return { edge: Math.hypot(x - p.x, z - p.z) - half, d: q.distance, side: q.side, under: this.depth(q.distance) > 0 };
  }

  /** Something else that is ground too: triangles of a strip between two roads, of a yard. */
  also(t: Float32Array): void { this.relief.add(t); }
  /** Height of the ground as it is drawn. */
  height(x: number, z: number): number {
    const h = this.relief.at(x, z); if (h !== undefined) return h;
    const p = this.plain;
    if (p) { const a = (x - p.x) / p.sx, b = (z - p.z) / p.sz, i = Math.floor(a), j = Math.floor(b); if (i >= 0 && j >= 0 && i < p.nx && j < p.nz && p.whole[j * p.nx + i]) { const u = a - i, v = b - j, k = j * (p.nx + 1) + i, A = p.h[k], B = p.h[k + 1], D = p.h[k + p.nx + 1], C = p.h[k + p.nx + 2]; return u + v <= 1 ? A + (B - A) * u + (D - A) * v : C + (D - C) * (1 - u) + (B - C) * (1 - v); } }
    return this.lie(x, z, this.beside(x, z));
  }

  /** How the ground has to lie at a place, by what the road next to it needs. */
  private lie(x: number, z: number, { edge, d, side, under }: Beside): number {
    const { line, half, cut, fill, ditch = 0, tunnels } = this.o, n = this.o.natural(x, z, edge);
    if (edge > 260) return n;
    const p = line.pose(d, this.p), y = p.y, base = y + line.cross(p.lean, clamp(side, -half, half));
    if (edge <= 0 && !under) return base - 0.08;
    const bench = (this.o.bench ?? 1) + (this.o.level?.(d, side) ?? 0), e = Math.max(0, edge - bench), lip = base - 0.05 - clamp(edge, 0, bench) * 0.05, up = lip + e * cut * (0.6 + 0.4 * Math.min(1, e / 3)), down = lip - e * fill;
    let h = Math.max(down, Math.min(up, n));
    // Close to the road the slope starts gently, and water runs off in a ditch where the hill rises.
    h = lip + (h - lip) * soft(e / 2.5);
    if (ditch && n > lip + 0.5 && edge < 2.2 && bench < 4) h -= ditch * Math.max(0, 1 - Math.abs(edge - 1) / 0.75);
    if (this.rows && (edge > 2.2 || under)) h = this.between(x, z, d, under, h);
    // Above a tunnel the hill closes, whatever it was like before.
    if (under) { const g = this.depth(d), out = Math.max(0, Math.abs(side) - half - tunnels!.wings + 1); h = Math.max(h + (n - h) * soft(g / 9), y + tunnels!.roof - out * (2.5 - 1.5 * Math.min(1, g / 9))); }
    return h;
  }
  /** Other pieces of the road that pass near by want their own cuttings and banks. Where two of them leave no room for both slopes, the ground goes evenly from one to the other. */
  private between(x: number, z: number, d: number, under: boolean, h: number): number {
    const { line, half, cut, fill, tunnels } = this.o, bench = this.o.bench ?? 1; let low = -Infinity, high = Infinity, a = 1, b = 1;
    this.around(this.rows!, x, z, SAY, (i, far) => {
      if (far > SAY) return;
      const at = i * line.step, hill = this.depth(at) > 0; if (hill ? under || this.apart(at, d) < 60 : under && this.apart(at, d) < 60) return;
      if (hill) { const e = Math.max(0, far - half - tunnels!.wings + 1), v = line.py[i] + tunnels!.roof - e; if (v > low) { low = v; a = e; } return; }
      const th = line.th[i], right = (x - line.px[i]) * Math.cos(th) + (z - line.pz[i]) * Math.sin(th), e = Math.max(0, far - half - bench), lip = line.py[i] + line.cross(line.lean[i], right > 0 ? half : -half) - 0.05 - bench * 0.05;
      const up = lip + e * cut * (0.6 + 0.4 * Math.min(1, e / 3)), down = lip - e * fill;
      if (up < high) { high = up; b = e; } if (down > low) { low = down; a = e; }
    });
    return low > high ? (high * a + low * b) / Math.max(1e-6, a + b) : Math.max(low, Math.min(high, h));
  }

  /** Builds the ground beside the pieces of road in `list`, around the open ends, and everywhere else within the margin. */
  build(w: Works, list: Section[]): void {
    const { line, half, tunnels, walls } = this.o, ray = (d: number, turn: number): Ray => { const p = line.pose(d, this.p); return { x: p.x, z: p.z, ux: p.rx * turn, uz: p.rz * turn, d, turn }; };
    for (const s of list) {
      // Not where the road is under the hill.
      let open = [[s.from, s.to]]; for (const t of tunnels?.list ?? []) open = open.flatMap(([a, b]) => [[a, Math.min(b, t.from)], [Math.max(a, t.to), b]]).filter(([a, b]) => b - a > 0.01);
      for (const [a, b] of open) { const at = line.stations(a, b, { half: half + 4, most: 7, off: 0.05, also: walls?.ends }); for (const side of [-1, 1]) this.strip(s, at.map((d) => ray(d, side)), side < 0); }
    }
    if (!line.closed) for (const [d, s, f] of [[0, list[0], -1], [line.length, list[list.length - 1], 1]] as const) {
      const p = line.pose(d, this.p), fan: Ray[] = [], n = 18; for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * Math.PI, turn = Math.sin(a), on = Math.cos(a) * f; fan.push({ x: p.x, z: p.z, ux: p.rx * turn + p.rz * on, uz: p.rz * turn - p.rx * on, d, turn }); }
      this.strip(s, fan, f > 0, true);
    }
    this.grid(w);
    if (this.o.far) this.ring(w, this.o.far);
  }

  /** Rows of fine ground from the paved edge outwards; from the middle of the road where it ends. */
  private strip(s: Section, rows: readonly Ray[], flip: boolean, end = false): void {
    const { half, near, material, surface, tone, line, fine = 11 } = this.o, STEPS = fine < 8 ? RUGGED : SMOOTH, first = end ? 1 : 0, m = STEPS.length + first, n = rows.length, X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n), V = new Float64Array(m * n);
    rows.forEach((q, i) => {
      // How far out does this piece of ground belong to this piece of road? A little beyond the middle between it and the next bend, so that no gap is left.
      let reach = near; const mine = (r: number) => this.beside(q.x + q.ux * (half + r), q.z + q.uz * (half + r)).edge > r - 0.5 - r * 0.03;
      if (!mine(near)) { let lo = 0.2; for (let j = 0, hi = near; j < 9; j++) { const mid = (lo + hi) / 2; if (mine(mid)) lo = mid; else hi = mid; } reach = lo; }
      const wall = end ? null : this.o.walls?.at(q.d, q.turn), held = wall && reach > wall[2][0] + 1 ? wall : null, lift = held ? line.pose(q.d, this.p).y : 0, lean = held ? this.p.lean : 0;
      for (let k = 0; k < STEPS.length; k++) {
        let r = STEPS[k] * reach - (k === 0 ? 0.35 : 0), h: number | null = null;
        // Behind a wall the ground stands upright to its top.
        if (held && k > 1) { if (k < 5) { const [a, b] = [[held[1][0] + 0.1, held[0][1]], [held[1][0] + 0.12, held[1][1] - 0.04], [held[2][0], held[2][1] - 0.04]][k - 2]; r = a; h = lift + line.cross(lean, q.turn * (half + a)) + b; } else r = Math.max(r, held[2][0] + ((reach - held[2][0]) * (STEPS[k] - STEPS[4])) / (1 - STEPS[4])); }
        const x = q.x + q.ux * (half + r), z = q.z + q.uz * (half + r), side = q.turn * (half + r), c = i * m + first + k;
        X[c] = x; Z[c] = z; V[c] = side; Y[c] = h ?? this.lie(x, z, { edge: r, d: q.d, side, under: false }); E[c] = tone?.(x, z, r, q.d, side) ?? extra(0, 0);
      }
      if (end) { const c = i * m, r = 0.05 - half; X[c] = q.x + q.ux * 0.05; Z[c] = q.z + q.uz * 0.05; V[c] = q.turn * 0.05; Y[c] = this.lie(X[c], Z[c], { edge: r, d: q.d, side: V[c], under: false }); E[c] = E[c + 1]; }
    });
    const hull = s.solid(surface), from = hull.used; sheet(s.soup(material), X, Y, Z, E, m, n, flip, () => true, m, V, 0.8); sheet(hull, X, Y, Z, E, m, n, flip, () => true); this.relief.add(hull.corners(from));
  }

  /** The land that the fine ground beside the road does not cover: whole cells far away, halved again and again towards its rim, and there cut along it. */
  private grid(w: Works): void {
    const { line, half, near, cell, fine = 11, margin, material, surface, tone, tunnels } = this.o;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < line.rows; i += 8) { x0 = Math.min(x0, line.px[i]); x1 = Math.max(x1, line.px[i]); z0 = Math.min(z0, line.pz[i]); z1 = Math.max(z1, line.pz[i]); }
    x0 -= margin; z0 -= margin; x1 += margin; z1 += margin; this.box = [x0, z0, x1, z1];
    const nx = Math.max(1, Math.round((x1 - x0) / cell)), nz = Math.max(1, Math.round((z1 - z0) / cell)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz, K = 1 << Math.max(1, Math.ceil(Math.log2(Math.max(sx, sz) / fine) - 0.01)), W = nx * K + 1, fx = sx / K, fz = sz / K;
    const s = w.section(0, 0), out = s.soup(material), hull = s.solid(surface), from = hull.used, hidden: number[] = []; s.far = true;
    if (tunnels) for (let i = 0; i < line.rows; i += 5) if (this.depth(i * line.step) > 0) hidden.push(i);

    // Points of the finest grid, worked out when they are first needed.
    interface Point extends Beside { x: number; z: number; h: number; at: number; n: readonly number[] | null }
    const points = new Map<number, Point>(), P = (i: number, j: number): Point => { const k = j * W + i; let q = points.get(k); if (!q) { const x = x0 + i * fx, z = z0 + j * fz, b = this.beside(x, z); q = { ...b, x, z, h: this.lie(x, z, b), at: -1, n: null }; points.set(k, q); } return q; };
    const H = (i: number, j: number) => { i = clamp(i, 0, nx * K); j = clamp(j, 0, nz * K); return P(i, j).h; }, slope = (i: number, j: number, k: number): number[] => { const a = (H(i - k, j) - H(i + k, j)) / (2 * k * fx), b = (H(i, j - k) - H(i, j + k)) / (2 * k * fz), l = Math.hypot(a, 1, b); return [a / l, 1 / l, b / l]; };
    const at: number[][] = [], first = out.count, lay = (x: number, z: number, h: number, n: readonly number[], q: Beside) => { at.push([x, z]); hull.vert(x, h, z, 0, 1, 0, 0, 0, 0); return out.vert(x, h, z, n[0], n[1], n[2], 0, 0, tone?.(x, z, q.under ? 1e9 : Math.max(q.edge, near), q.d, q.side) ?? extra(0, 0)); };
    const base = first - hull.count, tri = (a: number, b: number, c: number) => { out.tri(a, b, c); hull.tri(a - base, b - base, c - base); };
    // On the side of a larger cell a point lies where the straight side does, or there would be a crack.
    const bound = new Map<number, { h: number; n: number[] }>(), corner = (i: number, j: number, k: number): Point => { const q = P(i, j); if (q.at < 0) { const b = bound.get(j * W + i); if (b) q.h = b.h; q.n = b ? b.n : slope(i, j, k); q.at = lay(q.x, q.z, q.h, q.n, q); } return q; };
    const tie = (i: number, j: number, di: number, dj: number, k: number) => { const a = corner(i, j, k), b = corner(i + di * k, j + dj * k, k); for (let t = 1; t < k; t++) { const key = (j + dj * t) * W + i + di * t, f = t / k; if (!bound.has(key)) bound.set(key, { h: a.h + (b.h - a.h) * f, n: a.n!.map((v, m) => v + (b.n![m] - v) * f) }); } };

    const size = (k: number) => (Math.hypot(fx, fz) * k) / 2 + 2, close = (x: number, z: number, k: number) => hidden.some((a) => Math.hypot(line.px[a] - x, line.pz[a] - z) < near + half + size(k) + 3), whole = new Uint8Array(nx * nz), levels: number[][] = Array.from({ length: Math.log2(K) + 1 }, () => []);
    /** 1: all of a cell is needed, 0: nothing, 2: it has to be looked at more closely. */
    const need = (i: number, j: number, k: number): 0 | 1 | 2 => {
      const x = x0 + (i + k / 2) * fx, z = z0 + (j + k / 2) * fz, q = this.beside(x, z).edge - near, r = size(k);
      if (q > r) return 1; if (close(x, z, k)) return 2;
      return q < -r ? 0 : 2;
    };
    const split = (i: number, j: number, k: number, level: number) => { const q = need(i, j, k); if (q === 1 && level === 0) whole[(j / K) * nx + i / K] = 1; if (q === 1 || (q === 2 && k === 1)) levels[level].push(i, j, q); else if (q === 2) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) split(i + (a * k) / 2, j + (b * k) / 2, k / 2, level + 1); };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) split(i * K, j * K, K, 0);

    // Is there fine ground already, or the road itself? Far from tunnels no road comes near a cell that is cut.
    const laid = (x: number, z: number, bored: boolean) => { const there = this.relief.at(x, z) !== undefined; if (!bored) return there; const q = this.beside(x, z); return !q.under && (there || q.edge < 0); }, cuts = new Map<number, number>(), brink = new Set<number>();
    /** Where the fine ground ends between two points, one on it and one beside it. */
    const rim = (a: Point, b: Point, key: number, bored: boolean): number => {
      let v = cuts.get(key); if (v !== undefined) return v;
      let lo = 0, hi = 1; const X = (t: number) => a.x + (b.x - a.x) * t, Z = (t: number) => a.z + (b.z - a.z) * t; for (let n = 0; n < 7; n++) { const t = (lo + hi) / 2; if (laid(X(t), Z(t), bored)) lo = t; else hi = t; }
      const normal = (t: number) => { const u = (p: Point) => p.n ?? slope(Math.round((p.x - x0) / fx), Math.round((p.z - z0) / fz), 1), A = u(a), B = u(b); return A.map((c, m) => c + (B[m] - c) * t); };
      // At the mouth of a tunnel the hill ends above the wall; elsewhere it goes on a little under the fine ground.
      const q = this.beside(X(hi), Z(hi));
      if (q.under && Math.abs(q.side) < half + tunnels!.wings) { v = lay(X(hi), Z(hi), this.lie(X(hi), Z(hi), q), normal(hi), q); brink.add(v); }
      else { const t = Math.max(0, lo - 0.8 / Math.hypot(b.x - a.x, b.z - a.z)), x = X(t), z = Z(t); v = lay(x, z, (this.relief.at(x, z) ?? this.lie(x, z, a)) - 0.03, normal(t), this.beside(x, z)); }
      cuts.set(key, v); return v;
    };
    levels.forEach((list, level) => {
      const k = K >> level;
      for (let n = 0; n < list.length; n += 3) {
        const i = list[n], j = list[n + 1];
        if (list[n + 2] === 1) {
          const a = corner(i, j, k).at, b = corner(i + k, j, k).at, c = corner(i + k, j + k, k).at, d = corner(i, j + k, k).at; tri(b, a, d); tri(b, d, c);
          if (k > 1) { const lone = (x: number, z: number) => level === 0 && (x < 0 || z < 0 || x >= nx || z >= nz || whole[z * nx + x]), I = i / K, J = j / K; if (!lone(I, J - 1)) tie(i, j, 1, 0, k); if (!lone(I, J + 1)) tie(i, j + k, 1, 0, k); if (!lone(I - 1, J)) tie(i, j, 0, 1, k); if (!lone(I + 1, J)) tie(i + k, j, 0, 1, k); }
          continue;
        }
        // Around the cell from corner to corner: what lies beside the fine ground stays, and the rim closes it.
        const ring = [[i + 1, j], [i, j], [i, j + 1], [i + 1, j + 1]], q = ring.map(([a, b]) => P(a, b)), bored = close(x0 + (i + 0.5) * fx, z0 + (j + 0.5) * fz, 1), on = q.map((p) => laid(p.x, p.z, bored)); let poly: number[] = [];
        for (let a = 0; a < 4; a++) { const b = (a + 1) % 4; if (!on[a]) poly.push(corner(ring[a][0], ring[a][1], 1).at); if (on[a] !== on[b]) poly.push(rim(on[a] ? q[a] : q[b], on[a] ? q[b] : q[a], (Math.min(ring[a][1], ring[b][1]) * W + Math.min(ring[a][0], ring[b][0])) * 2 + (a % 2), bored)); }
        // Where the rims of two bends meet, a narrow wedge can lie between the corners: then the whole cell is laid, partly under the fine ground. Not above the mouth of a tunnel, or the hill would hang down into the road.
        const open = (u: number, v: number) => { const x = x0 + (i + u) * fx, z = z0 + (j + v) * fz; if (laid(x, z, bored)) return false; for (let a = 2; a < poly.length; a++) { const [f, g, h] = [poly[0], poly[a - 1], poly[a]].map((v) => at[v - first]), side = (p: number[], q: number[]) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]) < 1e-6; if (side(f, g) && side(g, h) && side(h, f)) return false; } return true; };
        if (on.some((v) => v) && !poly.some((v) => brink.has(v))) wedge: for (let u = 1; u < 14; u += 2) for (let v = 1; v < 14; v += 2) if (open(u / 14, v / 14)) { poly = ring.map(([a, b]) => corner(a, b, 1).at); break wedge; }
        for (let a = 2; a < poly.length; a++) tri(poly[0], poly[a - 1], poly[a]);
      }
    });
    // Whole cells answer by themselves how high they lie, the others through their triangles.
    const h = new Float64Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h[j * (nx + 1) + i] = P(i * K, j * K).h;
    this.plain = { x: x0, z: z0, sx, sz, nx, nz, h, whole }; this.relief.add(hull.corners(from + (levels[0].length / 3) * 6));
  }

  /** Plain hills behind the margin, seen from afar only. */
  private ring(w: Works, far: number): void {
    const [x0, z0, x1, z1] = this.box, ax = x0 - far, az = z0 - far, c = Math.max(60, far / 28), nx = Math.round((x1 + far - ax) / c), nz = Math.round((z1 + far - az) / c), sx = (x1 + far - ax) / nx, sz = (z1 + far - az) / nz, m = nx + 1, n = nz + 1, X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n), s = w.section(0, 0); s.far = true;
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const k = j * m + i, x = (X[k] = ax + i * sx), z = (Z[k] = az + j * sz); Y[k] = this.o.natural(x, z, this.beside(x, z).edge) - (x > x0 + 1 && x < x1 - 1 && z > z0 + 1 && z < z1 - 1 ? 30 : 0); E[k] = this.o.tone?.(x, z, 1e9, 0, 1) ?? extra(0, 0); }
    sheet(s.soup(this.o.farMaterial ?? this.o.material), X, Y, Z, E, m, n, true, (j, i) => { const x = X[j * m + i] + sx / 2, z = Z[j * m + i] + sz / 2; return !(x > x0 + sx && x < x1 - sx && z > z0 + sz && z < z1 - sz); });
  }
  /** x0, z0, x1, z1 of the finely gridded land. */
  box: [number, number, number, number] = [0, 0, 0, 0];
}
const CELL = 32, cellKey = (a: number, b: number) => (a + 32768) * 65536 + b + 32768, cellOf = (x: number, z: number) => cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
