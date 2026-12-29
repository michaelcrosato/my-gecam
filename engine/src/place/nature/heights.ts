import { Box3, BufferAttribute, type BufferGeometry, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Surface } from '../../contract.ts';
import type { Claimed } from '../../world/claims.ts';
import type { Ground } from './ground.ts';

/** A grid of heights: vertex (i, j) stands at x0 + i * cell, z0 + j * cell. Heights may be worked out on demand. */
export interface HeightSource {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number;
  at(i: number, j: number): number;
  /** Lowest and highest ground in a block of `block` x `block` cells. */
  readonly block: number;
  low(bi: number, bj: number): number;
  high(bi: number, bj: number): number;
  readonly min: number; readonly max: number;
  surface(x: number, z: number): Surface;
}

const ROOM = 4096; // triangles kept at a time for whoever asks what the ground looks like under a body

/**
 * Ground as a height function instead of millions of triangles, in the shape the world's solids have (`TriMesh`): rays, touching
 * triangles and bounds. Every cell is two triangles, split from the corner (0, 0) to (1, 1), the same way the ground is drawn.
 */
export class HeightSolid {
  readonly pos = new Float32Array(ROOM * 9);
  private lo = new Vector3();
  private hi = new Vector3();
  private s: HeightSource;
  private next = 0;
  private hx = 0;
  private hz = 0;
  constructor(s: HeightSource) {
    this.s = s;
    this.lo.set(s.x0, 0, s.z0); this.hi.set(s.x0 + (s.nx - 1) * s.cell, 0, s.z0 + (s.nz - 1) * s.cell);
  }
  /** How far it reaches. Heights may have changed since somebody last asked. */
  get min(): Vector3 { this.lo.y = this.s.min; return this.lo; }
  get max(): Vector3 { this.hi.y = this.s.max; return this.hi; }
  /** What the ground is made of where it was last hit or touched. */
  get surface(): Surface { return this.s.surface(this.hx, this.hz); }

  /** Height of the drawn triangle at a point, or null outside. */
  height(x: number, z: number): number | null {
    const s = this.s, u = (x - s.x0) / s.cell, v = (z - s.z0) / s.cell;
    if (!(u >= 0 && v >= 0 && u <= s.nx - 1 && v <= s.nz - 1)) return null;
    const i = Math.min(s.nx - 2, Math.floor(u)), j = Math.min(s.nz - 2, Math.floor(v)), f = u - i, g = v - j, a = s.at(i, j), d = s.at(i + 1, j + 1);
    return f > g ? a + (s.at(i + 1, j) - a) * f + (d - s.at(i + 1, j)) * g : a + (s.at(i, j + 1) - a) * g + (d - s.at(i, j + 1)) * f;
  }

  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: { t: number; tri: number; nx: number; ny: number; nz: number }): boolean {
    const s = this.s, c = s.cell;
    if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) { // straight down or up: the most common question
      const h = this.height(ox, oz);
      if (h === null || Math.abs(dy) < 1e-12) return false;
      const t = (h - oy) / dy;
      if (!(t > 1e-6 && t < max)) return false;
      this.answer(ox, oz, t, out);
      return true;
    }
    // Cut the ray to the grid's box, then walk block by block and only look into blocks it can touch.
    let t0 = 0, t1 = max;
    for (const [o, d, lo, hi] of [[ox, dx, this.lo.x, this.hi.x], [oy, dy, s.min - 0.01, s.max + 0.01], [oz, dz, this.lo.z, this.hi.z]] as const) {
      if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return false; continue; }
      const a = (lo - o) / d, b = (hi - o) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > t1) return false;
    const B = s.block * c, nbx = Math.ceil((s.nx - 1) / s.block), nbz = Math.ceil((s.nz - 1) / s.block), px = ox + dx * t0, pz = oz + dz * t0;
    let bi = Math.min(nbx - 1, Math.max(0, Math.floor((px - s.x0) / B))), bj = Math.min(nbz - 1, Math.max(0, Math.floor((pz - s.z0) / B))), t = t0;
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ax = Math.abs(dx) < 1e-12 ? Infinity : B / Math.abs(dx), az = Math.abs(dz) < 1e-12 ? Infinity : B / Math.abs(dz);
    let nx = ax === Infinity ? Infinity : (s.x0 + (bi + (si > 0 ? 1 : 0)) * B - ox) / dx, nz = az === Infinity ? Infinity : (s.z0 + (bj + (sj > 0 ? 1 : 0)) * B - oz) / dz;
    while (t <= t1 + 1e-9 && bi >= 0 && bj >= 0 && bi < nbx && bj < nbz) {
      const e = Math.min(nx, nz, t1), y0 = oy + dy * t, y1 = oy + dy * e;
      if (Math.min(y0, y1) <= s.high(bi, bj) + 1e-3 && Math.max(y0, y1) >= s.low(bi, bj) - 1e-3 && this.fine(ox, oy, oz, dx, dy, dz, t, e, max, out)) return true;
      t = e;
      if (nx <= nz) { bi += si; nx += ax; } else { bj += sj; nz += az; }
      if (e >= t1) break;
    }
    return false;
  }

  /** Cell by cell between two distances. */
  private fine(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number, max: number, out: any): boolean {
    const s = this.s, c = s.cell, at = t0 + 1e-6;
    let i = Math.min(s.nx - 2, Math.max(0, Math.floor((ox + dx * at - s.x0) / c))), j = Math.min(s.nz - 2, Math.max(0, Math.floor((oz + dz * at - s.z0) / c)));
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ax = Math.abs(dx) < 1e-12 ? Infinity : c / Math.abs(dx), az = Math.abs(dz) < 1e-12 ? Infinity : c / Math.abs(dz);
    let nx = ax === Infinity ? Infinity : (s.x0 + (i + (si > 0 ? 1 : 0)) * c - ox) / dx, nz = az === Infinity ? Infinity : (s.z0 + (j + (sj > 0 ? 1 : 0)) * c - oz) / dz;
    for (let guard = 0; guard < 4096; guard++) {
      const X = s.x0 + i * c, Z = s.z0 + j * c, a = s.at(i, j), b = s.at(i + 1, j), d = s.at(i, j + 1), e = s.at(i + 1, j + 1);
      // Two planes over the cell: y = a + p * (x - X) + q * (z - Z).
      let best = max;
      for (let k = 0; k < 2; k++) {
        const p = (k ? e - d : b - a) / c, q = (k ? d - a : e - b) / c, den = dy - p * dx - q * dz;
        if (Math.abs(den) < 1e-12) continue;
        const t = (a + p * (ox - X) + q * (oz - Z) - oy) / den;
        if (!(t > 1e-6 && t < best)) continue;
        const f = (ox + dx * t - X) / c, g = (oz + dz * t - Z) / c;
        if (f < -1e-5 || g < -1e-5 || f > 1 + 1e-5 || g > 1 + 1e-5 || (k ? f > g + 1e-5 : g > f + 1e-5)) continue;
        best = t;
      }
      if (best < max) { this.answer(ox + dx * best, oz + dz * best, best, out); return true; }
      if (Math.min(nx, nz) > t1) return false;
      if (nx <= nz) { i += si; nx += ax; if (i < 0 || i > s.nx - 2) return false; } else { j += sj; nz += az; if (j < 0 || j > s.nz - 2) return false; }
    }
    return false;
  }
  private answer(x: number, z: number, t: number, out: any): void {
    const s = this.s, c = s.cell, u = (x - s.x0) / c, v = (z - s.z0) / c, i = Math.min(s.nx - 2, Math.max(0, Math.floor(u))), j = Math.min(s.nz - 2, Math.max(0, Math.floor(v))), up = u - i > v - j;
    const a = s.at(i, j), e = s.at(i + 1, j + 1), m = up ? s.at(i + 1, j) : s.at(i, j + 1), p = (up ? m - a : e - m) / c, q = (up ? e - m : m - a) / c, l = Math.hypot(p, 1, q);
    this.hx = x; this.hz = z;
    out.t = t; out.tri = 0; out.nx = -p / l; out.ny = 1 / l; out.nz = -q / l;
  }

  /** Every triangle of the ground whose box touches the given one. They stay valid until a few thousand more were asked for. */
  touching(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (tri: number) => void): void {
    const s = this.s, c = s.cell, i0 = Math.max(0, Math.floor((x0 - s.x0) / c)), i1 = Math.min(s.nx - 2, Math.floor((x1 - s.x0) / c)), j0 = Math.max(0, Math.floor((z0 - s.z0) / c)), j1 = Math.min(s.nz - 2, Math.floor((z1 - s.z0) / c)), P = this.pos;
    this.hx = (x0 + x1) / 2; this.hz = (z0 + z1) / 2;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = s.at(i, j), b = s.at(i + 1, j), d = s.at(i, j + 1), e = s.at(i + 1, j + 1), X = s.x0 + i * c, Z = s.z0 + j * c;
      if (Math.max(a, b, d, e) < y0 || Math.min(a, b, d, e) > y1) continue;
      for (let k = 0; k < 2; k++) {
        const t = this.next = (this.next + 1) % ROOM, o = t * 9;
        P[o] = X; P[o + 1] = a; P[o + 2] = Z;
        if (k) { P[o + 3] = X; P[o + 4] = d; P[o + 5] = Z + c; P[o + 6] = X + c; P[o + 7] = e; P[o + 8] = Z + c; } else { P[o + 3] = X + c; P[o + 4] = e; P[o + 5] = Z + c; P[o + 6] = X + c; P[o + 7] = b; P[o + 8] = Z; }
        fn(t);
      }
    }
  }
  normal(t: number, out: { nx: number; ny: number; nz: number }): void {
    const P = this.pos, p = t * 9, ax = P[p + 3] - P[p], ay = P[p + 4] - P[p + 1], az = P[p + 5] - P[p + 2], bx = P[p + 6] - P[p], by = P[p + 7] - P[p + 1], bz = P[p + 8] - P[p + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    out.nx = x / l; out.ny = y / l; out.nz = z / l;
  }
}

/** Makes a height function solid: people walk on it, rays hit it, things rest on it. Taken away with g.world.remove(owner). */
export function addHeights(g: Game, owner: Object3D, s: HeightSource): HeightSolid {
  const solid = new HeightSolid(s), w = g.world as any;
  if (w.heights) { w.heights(owner, solid); return solid; }
  // The world keeps a list of solids with a mesh each; a height function answers the same questions as a mesh.
  const box = new Box3(); w.solids.push({ object: owner, owner, mesh: solid, toWorld: new Matrix4(), toLocal: new Matrix4(), get box() { return box.set(solid.min, solid.max); }, get surface() { return solid.surface; }, moves: false });
  w.dirty = true; w.version++;
  return solid;
}

const waiting = new WeakSet<BufferGeometry>();
/**
 * A shape that is worked out when somebody first looks at its corners: light, a camera, or whoever counts triangles. While a world is being built the land under it
 * changes with every house and road, and only its last state is drawn. `make` fills the shape in; asked for again before that, it is still done once.
 */
export function shapeLater(g: BufferGeometry, make: () => void): void {
  if (waiting.has(g)) return; waiting.add(g); const own = { attributes: g.attributes, index: g.index } as Record<string, unknown>;
  const now = (): void => { waiting.delete(g); for (const k in own) Object.defineProperty(g, k, { value: own[k], writable: true, enumerable: true, configurable: true }); make(); };
  for (const k in own) Object.defineProperty(g, k, { enumerable: true, configurable: true, get() { now(); return (g as any)[k]; }, set(v) { now(); (g as any)[k] = v; } });
}
/** Is it still to be worked out? */
export const isLater = (g: BufferGeometry): boolean => waiting.has(g);
/** Gives a floor the shape of its ground as it is when somebody looks. `also`: what is worked out together with it. */
export function lay(floor: Mesh, ground: Ground, detail: [number, number], also: () => void = () => {}): void {
  const q = floor.geometry, was = q.attributes.position as BufferAttribute | undefined;
  shapeLater(q, () => {
    also(); const m = ground.mesh(...detail), P = new BufferAttribute(m.position, 3); if (was) P.version = was.version + 1; // light looks at the number to see that the corners are others
    q.setAttribute('position', P); q.setAttribute('normal', new BufferAttribute(m.normal, 3)); q.setAttribute('uv', new BufferAttribute(m.uv, 2)); q.setIndex(new BufferAttribute(m.index, 1)); q.boundingBox = q.boundingSphere = null;
  });
}

/** Calls `then` whenever somebody builds from now on, or has been taken away (`gone`). Returns how to stop that. */
export function whenClaimed(g: Game, then: (c: Claimed, gone: boolean) => void): () => void {
  const l = (g.world as unknown as { onClaim?: ((c: Claimed, gone: boolean) => void)[] }).onClaim; l?.push(then); return () => { const i = l?.indexOf(then) ?? -1; if (i >= 0) l!.splice(i, 1); };
}
/** Whoever builds on or beside this land later is told apart: heights, picture and footing are made again round his yard, and as they were once he has gone, unless something grows on them (`Ground.holds`). `paint` does the picture. Returns how to stop that. */
export function yields(g: Game, owner: Object3D, floor: Mesh, ground: Ground, solid: HeightSolid, detail: [number, number] = [0.03, 0.3], paint: () => void = () => {}): () => void {
  const w = g.world as unknown as { dirty: boolean; version: number }, size = (ground.nx - 1) * ground.cell; let bare = false; void solid;
  return whenClaimed(g, (c, gone) => {
    if (c.owner === owner || (gone && ground.holds(c)) || c.out(ground.x0 + size / 2, ground.z0 + size / 2) > size * 0.75 + 60) return;
    ground.spoil(); bare ||= gone; if (!isLater(floor.geometry)) lay(floor, ground, detail, () => { if (bare) { bare = false; paint(); } }); w.dirty = true; w.version++;
  });
}
