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

export interface LandOptions {
  /** Roads on this land, each with half its built width: the ground there is flat and just below the surface. */
  roads: { line: RoadLine; half: number }[];
  /** The land as it was before the road came. */
  natural: (x: number, z: number) => number;
  /** Rise and fall per metre of the slopes that lead from the road to the natural land. */
  cut: number;
  fill: number;
  /** Metres beside a road that are modelled finely, and the grid beyond. */
  near: number;
  cell: number;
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
  tone?: (x: number, z: number, edge: number, road: number, d: number, side: number) => Extra;
  /** Keep the ground out of the way here (tunnels, bridges): returns true where the strip beside the road is left out. */
  gap?: (d: number, side: number) => boolean;
  /** More metres that stay level at some places: lay-bys, yards. */
  level?: (d: number, side: number) => number;
  /** Here the road runs under the hill and leaves the land alone. */
  hidden?: (d: number) => boolean;
  /** The first metres of a tunnel, where the hill comes down to its mouth. */
  mouth?: (d: number) => boolean;
}

/** A sheet of points as smooth ground: `m` columns, `n` rows along the road. `flip` when columns run to the left. `V` holds metres beside the road, for what is mown along it. */
export function sheet(out: Soup, X: Float64Array, Y: Float64Array, Z: Float64Array, E: Uint32Array, m: number, n: number, flip: boolean, keep: (i: number, k: number) => boolean, pitch = m, V?: Float64Array): void {
  const base = out.count, f = flip ? -1 : 1;
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const c = i * pitch + k, a = i * pitch + Math.max(0, k - 1), b = i * pitch + Math.min(m - 1, k + 1), d = Math.max(0, i - 1) * pitch + k, e = Math.min(n - 1, i + 1) * pitch + k;
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[e] - X[d], vy = Y[e] - Y[d], vz = Z[e] - Z[d];
    let nx = (uy * vz - uz * vy) * f, ny = (uz * vx - ux * vz) * f, nz = (ux * vy - uy * vx) * f; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (ny < 0) { nx = 0; ny = 1; nz = 0; }
    out.vert(X[c], Y[c], Z[c], nx, ny, nz, 0, V ? V[c] : 0, E[c]);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < m - 1; k++) { if (!keep(i, k)) continue; const a = base + i * m + k, b = a + 1, c = a + m + 1, d = a + m; if (flip) out.quad(b, a, d, c); else out.quad(a, b, c, d); }
}

/** Ground that fits itself to roads: natural hills far away, cuttings and banks where the road needs them, level ground beneath it. */
export class Land {
  readonly o: LandOptions;
  private p = newPose();
  constructor(o: LandOptions) { this.o = o; }

  /** Distance to the nearest paved edge (negative on the road), and the road there. */
  edge(x: number, z: number): { edge: number; d: number; side: number; road: number } {
    let best = { edge: Infinity, d: 0, side: 0, road: 0 };
    this.o.roads.forEach(({ line, half }, i) => { if (this.o.roads.length > 1 && line.away(x, z, 200) > 200 + half) return; const q = line.nearest({ x, z }), e = Math.hypot(...this.off(line, q.distance, x, z)) - half; if (e < best.edge) best = { edge: this.o.hidden?.(q.distance) ? 1e9 : e, d: q.distance, side: q.side, road: i }; });
    return best;
  }
  private off(line: RoadLine, d: number, x: number, z: number): [number, number] { const p = line.pose(d, this.p); return [x - p.x, z - p.z]; }

  height(x: number, z: number): number { const e = this.edge(x, z); return this.heightAt(x, z, e.edge, e.d, e.side, e.road); }
  private heightAt(x: number, z: number, edge: number, d: number, side: number, road: number): number {
    const { cut, fill, ditch = 0 } = this.o, bench = (this.o.bench ?? 1) + (this.o.level?.(d, side) ?? 0), n = this.o.natural(x, z);
    if (edge > 260 || !this.o.roads.length) return n;
    const { line, half } = this.o.roads[road], p = line.pose(d, this.p), base = p.y + line.cross(p.lean, Math.max(-half, Math.min(half, side)));
    if (edge <= 0) return base - 0.08;
    const e = Math.max(0, edge - bench), lip = base - 0.05 - Math.min(edge, bench) * 0.05, up = lip + e * cut * (0.6 + 0.4 * Math.min(1, e / 3)), down = lip - e * fill;
    let h = Math.max(down, Math.min(up, n));
    // Close to the road the slope starts gently, and water runs off in a ditch where the hill rises.
    const k = Math.min(1, e / 2.5); h = lip + (h - lip) * k * k * (3 - 2 * k);
    if (ditch && n > lip + 0.5 && edge < 2.2 && bench < 4) h -= ditch * Math.max(0, 1 - Math.abs(edge - 1) / 0.75);
    return h;
  }

  /** Fine strips along road `i`, cut where they would run into another bend; then a grid for the rest. */
  build(w: Works, sections: { road: number; list: Section[] }[]): void {
    const { near, material, surface } = this.o, T = [0, 0.018, 0.045, 0.085, 0.15, 0.25, 0.4, 0.62, 1];
    for (const { road, list } of sections) for (const s of list) {
      const { line, half } = this.o.roads[road], at = line.stations(s.from, s.to, { half: half + 4, most: 7, off: 0.05 }), out = s.soup(material), hull = s.solid(surface), q = newPose();
      for (const side of [-1, 1]) {
        const m = T.length + 1, n = at.length, X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n), V = new Float64Array(m * n);
        for (let i = 0; i < n; i++) {
          const p = line.pose(at[i], q), px = p.x, pz = p.z, rx = p.rx * side, rz = p.rz * side;
          // How far out does this piece of ground belong to this piece of road?
          let reach = near;
          const mine = (r: number) => { const x = px + rx * (half + r), z = pz + rz * (half + r), e = this.edge(x, z); return e.edge > r - 0.35 - r * 0.02; };
          for (let k = 1; k < T.length; k++) if (!mine(T[k] * near)) { let lo = T[k - 1] * near, hi = T[k] * near; for (let j = 0; j < 7; j++) { const mid = (lo + hi) / 2; if (mine(mid)) lo = mid; else hi = mid; } reach = Math.max(0.2, lo); break; }
          for (let k = 0; k < T.length; k++) {
            const r = T[k] * reach - (k === 0 ? 0.35 : 0), x = px + rx * (half + r), z = pz + rz * (half + r), c = i * m + k;
            X[c] = x; Z[c] = z; V[c] = side * (half + r); Y[c] = this.heightAt(x, z, r, at[i], side * (half + r), road); E[c] = this.o.tone?.(x, z, r, road, at[i], side * (half + r)) ?? extra(0, 0);
          }
          const c = i * m + m - 1; V[c] = V[c - 1]; X[c] = X[c - 1]; Z[c] = Z[c - 1]; Y[c] = Y[c - 1] - 2.5; E[c] = E[c - 1];
        }
        const keep = (i: number) => !this.o.gap?.((at[i] + at[i + 1]) / 2, side);
        sheet(out, X, Y, Z, E, m, n, side < 0, keep, m, V); sheet(hull, X, Y, Z, E, m - 1, n, side < 0, keep, m);
      }
    }
    this.grid(w);
  }

  private grid(w: Works): void {
    const { cell, margin, near, material, surface, roads } = this.o;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const { line } of roads) for (let i = 0; i < line.rows; i += 8) { x0 = Math.min(x0, line.px[i]); x1 = Math.max(x1, line.px[i]); z0 = Math.min(z0, line.pz[i]); z1 = Math.max(z1, line.pz[i]); }
    x0 -= margin; z0 -= margin; x1 += margin; z1 += margin;
    this.box = [x0, z0, x1, z1];
    const area = (ax: number, az: number, bx: number, bz: number, c: number, hole: [number, number, number, number] | null, mat: Material, solid: boolean) => {
      const nx = Math.max(1, Math.round((bx - ax) / c)), nz = Math.max(1, Math.round((bz - az) / c)), sx = (bx - ax) / nx, sz = (bz - az) / nz, H = new Float64Array((nx + 1) * (nz + 1)), A = new Float64Array(H.length), lifted = new Set<number>();
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = ax + i * sx, z = az + j * sz, k = j * (nx + 1) + i, e = hole ? null : this.edge(x, z);
        A[k] = e ? e.edge : 1e9;
        H[k] = e ? this.heightAt(x, z, e.edge, e.d, e.side, e.road) - (e.edge < near - c * 0.6 ? 2.5 : 0) : this.o.natural(x, z);
        // The hill begins above a tunnel's mouth, not in it.
        if (e && e.edge < 9 && this.o.mouth?.(e.d)) { H[k] = this.o.roads[e.road].line.pose(e.d, this.p).y + 7.6; lifted.add(k); }
        if (hole && x > hole[0] + 1 && x < hole[2] - 1 && z > hole[1] + 1 && z < hole[3] - 1) H[k] -= 30;
      }
      const m = nx + 1, n = nz + 1, s = w.section(0, 0), X = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const k = j * m + i; X[k] = ax + i * sx; Z[k] = az + j * sz; E[k] = this.o.tone?.(X[k], Z[k], Math.max(A[k], near), 0, 0, 1) ?? extra(0, 0); }
      const keep = (j: number, i: number) => {
        const k = j * m + i;
        if (hole) { const x = X[k] + sx / 2, z = Z[k] + sz / 2; return !(x > hole[0] + sx && x < hole[2] - sx && z > hole[1] + sz && z < hole[3] - sz); }
        const four = [k, k + 1, k + m, k + m + 1], most = Math.max(...four.map((q) => A[q]));
        if (most <= near - 1) return false; // the strips beside the road cover this
        if (most < 1e8) return four.every((q) => A[q] > 6);
        return four.every((q) => A[q] > 9 || lifted.has(q)); // over a tunnel: nothing may hang down into the road before it
      };
      sheet(s.soup(mat), X, H, Z, E, m, n, true, keep); if (solid) sheet(s.solid(surface), X, H, Z, E, m, n, true, keep);
      s.far = true;
    };
    area(x0, z0, x1, z1, cell, null, material, true);
    if (this.o.far) { const f = this.o.far; area(x0 - f, z0 - f, x1 + f, z1 + f, Math.max(60, f / 28), [x0, z0, x1, z1], this.o.farMaterial ?? material, false); }
  }
  /** x0, z0, x1, z1 of the finely gridded land. */
  box: [number, number, number, number] = [0, 0, 0, 0];
}
