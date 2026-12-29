import { type BufferGeometry, Matrix4, Vector3 } from 'three/webgpu';
import { type Body, trees } from '../light/bvh/core.ts';
import { askBody, raw, stateOf, takeBody } from '../light/bvh/shapes.ts';

export interface RawHit { t: number; tri: number; nx: number; ny: number; nz: number }
const cache = new WeakMap<BufferGeometry, { version: number; mesh: TriMesh }>();

/**
 * Triangles of one geometry with a search tree, in the geometry's own space. How far it reaches is known at once; the triangles and the tree are made when something
 * first comes near, or beside the page's thread if they were asked for in time: most of a world nobody touches in its first moments.
 */
export class TriMesh {
  readonly min = new Vector3();
  readonly max = new Vector3();
  private stack = new Int32Array(128);
  private enters = new Float64Array(128);
  private shape: BufferGeometry | null = null;
  private made: Body | null = null;
  private words: Uint32Array | null = null;

  static of(g: BufferGeometry): TriMesh {
    const version = stateOf(g);
    let c = cache.get(g);
    if (!c || c.version !== version) cache.set(g, (c = { version, mesh: new TriMesh(g) }));
    return c.mesh;
  }

  /** Has anything come near this shape yet? */
  static has(g: BufferGeometry): boolean { return !!cache.get(g)?.mesh.made; }

  constructor(shape: BufferGeometry);
  constructor(pos: Float32Array, slot: Uint16Array);
  constructor(what: BufferGeometry | Float32Array, slot?: Uint16Array) {
    if (slot) this.made = trees.bodyOf(what as Float32Array, slot); else this.shape = what as BufferGeometry;
    const b = this.made?.f32 ?? trees.reach(raw(this.shape!));
    this.min.set(b[0], b[1], b[2]); this.max.set(b[4], b[5], b[6]);
  }
  /** Something will come near it soon. */
  ask(): void { if (this.shape) askBody(this.shape); }
  private get body(): Body { if (!this.made) { this.made = takeBody(this.shape!); this.shape = null; } return this.made; }
  get pos(): Float32Array { return this.body.pos; }
  get slot(): Uint16Array { return this.body.slot; }

  /**
   * Nearest hit along a ray closer than `max`; both sides count. `any`: whichever comes first will do, and nobody wants to know which. Everybody's feet, eyes and shots come through here, some thousand times for one search for
   * a way: so all of it is written out, and where a ray enters a box is reckoned once and remembered until its turn comes. `down`: in the world it goes straight up or down; here that may be any direction, for a floor is often
   * a sheet that was made upright and laid down.
   */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: RawHit, any = false, down = !dx && !dz): boolean {
    const { f32: f, order, pos: P } = this.body, u = (this.words ??= new Uint32Array(f.buffer, f.byteOffset, f.length)), st = this.stack, near = this.enters;
    if (!P.length) return false;
    // For a ray straight up or down every box is a hair wider than it is: on the seam of two floors it lies on the very edge of both, and missed them.
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), e = down ? 1e-6 + (Math.abs(ox) + Math.abs(oy) + Math.abs(oz)) * 1.2e-7 : 0, ex = Math.abs(dx) < 1e-9 ? e : 0, ey = Math.abs(dy) < 1e-9 ? e : 0, ez = Math.abs(dz) < 1e-9 ? e : 0, lx = ox + ex, hx = ox - ex, ly = oy + ey, hy = oy - ey, lz = oz + ez, hz = oz - ez; let best = max, hit = -1, sp = 0;
    {
      const x0 = (f[0] - lx) * ix, x1 = (f[4] - hx) * ix, y0 = (f[1] - ly) * iy, y1 = (f[5] - hy) * iy, z0 = (f[2] - lz) * iz, z1 = (f[6] - hz) * iz, lo = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      if (!(lo <= Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best) * 1.0000002)) return false; st[0] = 0; near[0] = lo; sp = 1;
    }
    while (sp) {
      sp--; if (near[sp] > best * 1.0000002) continue; // something nearer has been found since
      const n = st[sp] * 8, first = u[n + 3], count = u[n + 7];
      if (!count) {
        const p = first * 8, q = p + 8;
        const ax0 = (f[p] - lx) * ix, ax1 = (f[p + 4] - hx) * ix, ay0 = (f[p + 1] - ly) * iy, ay1 = (f[p + 5] - hy) * iy, az0 = (f[p + 2] - lz) * iz, az1 = (f[p + 6] - hz) * iz;
        const bx0 = (f[q] - lx) * ix, bx1 = (f[q + 4] - hx) * ix, by0 = (f[q + 1] - ly) * iy, by1 = (f[q + 5] - hy) * iy, bz0 = (f[q + 2] - lz) * iz, bz1 = (f[q + 6] - hz) * iz;
        const a = Math.max(Math.min(ax0, ax1), Math.min(ay0, ay1), Math.min(az0, az1), 0), b = Math.max(Math.min(bx0, bx1), Math.min(by0, by1), Math.min(bz0, bz1), 0);
        const inA = a <= Math.min(Math.max(ax0, ax1), Math.max(ay0, ay1), Math.max(az0, az1), best) * 1.0000002, inB = b <= Math.min(Math.max(bx0, bx1), Math.max(by0, by1), Math.max(bz0, bz1), best) * 1.0000002;
        if (inA && inB) { if (a <= b) { st[sp] = first + 1; near[sp++] = b; st[sp] = first; near[sp++] = a; } else { st[sp] = first; near[sp++] = a; st[sp] = first + 1; near[sp++] = b; } } else if (inA) { st[sp] = first; near[sp++] = a; } else if (inB) { st[sp] = first + 1; near[sp++] = b; }
        continue;
      }
      for (let k = 0; k < count; k++) {
        const t = order[first + k], p = t * 9;
        const ax = P[p], ay = P[p + 1], az = P[p + 2], e1x = P[p + 3] - ax, e1y = P[p + 4] - ay, e1z = P[p + 5] - az, e2x = P[p + 6] - ax, e2y = P[p + 7] - ay, e2z = P[p + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, v = (tx * px + ty * py + tz * pz) * inv;
        if (v < -1e-5 || v > 1.00001) continue; // a hair wider than the triangle: a ray along a seam must hit one of the two
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (dx * qx + dy * qy + dz * qz) * inv;
        if (w < -1e-5 || v + w > 1.00001) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d > 1e-6 && d < best) { if (any) return true; best = d; hit = t; }
      }
    }
    if (hit < 0) return false;
    this.normal(hit, out);
    out.t = best; out.tri = hit;
    return true;
  }

  normal(t: number, out: { nx: number; ny: number; nz: number }): void {
    const P = this.pos, p = t * 9, ax = P[p + 3] - P[p], ay = P[p + 4] - P[p + 1], az = P[p + 5] - P[p + 2], bx = P[p + 6] - P[p], by = P[p + 7] - P[p + 1], bz = P[p + 8] - P[p + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    out.nx = x / l; out.ny = y / l; out.nz = z / l;
  }

  /** Would `touching` find anything there? */
  touches(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
    const { f32: f, pos } = this.body, u = (this.words ??= new Uint32Array(f.buffer, f.byteOffset, f.length)), st = this.stack; if (!pos.length) return false; let sp = 1; st[0] = 0;
    while (sp) { const o = st[--sp] * 8; if (f[o] > x1 || f[o + 4] < x0 || f[o + 1] > y1 || f[o + 5] < y0 || f[o + 2] > z1 || f[o + 6] < z0) continue; if (u[o + 7]) return true; st[sp++] = u[o + 3]; st[sp++] = u[o + 3] + 1; } return false;
  }
  /** Calls `fn` for every triangle whose box touches the given box. */
  touching(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (tri: number) => void): void {
    const { f32: f, order, pos } = this.body, u = (this.words ??= new Uint32Array(f.buffer, f.byteOffset, f.length)), st = this.stack;
    if (!pos.length) return;
    let sp = 0;
    st[sp++] = 0;
    while (sp) {
      const n = st[--sp], o = n * 8;
      if (f[o] > x1 || f[o + 4] < x0 || f[o + 1] > y1 || f[o + 5] < y0 || f[o + 2] > z1 || f[o + 6] < z0) continue;
      const first = u[o + 3], count = u[o + 7];
      if (count) for (let k = 0; k < count; k++) fn(order[first + k]);
      else { st[sp++] = first; st[sp++] = first + 1; }
    }
  }
}

/** Closest points between a segment and a triangle, everything in world space. Returns the squared distance. */
export function segmentTriangle(a: Vector3, b: Vector3, t: readonly Vector3[], onSeg: Vector3, onTri: Vector3): number {
  let best = Infinity;
  // Segment ends against the face.
  for (let k = 0; k < 2; k++) { const p = k ? b : a; closestOnTriangle(p, t[0], t[1], t[2], c1); const d = c1.distanceToSquared(p); if (d < best) { best = d; onSeg.copy(p); onTri.copy(c1); } }
  // Segment against the three edges.
  for (let i = 0; i < 3; i++) { const d = segmentSegment(a, b, t[i], t[(i + 1) % 3], c1, c2); if (d < best) { best = d; onSeg.copy(c1); onTri.copy(c2); } }
  // Segment passing through the face.
  n1.subVectors(t[1], t[0]); n2.subVectors(t[2], t[0]); n1.cross(n2);
  const da = n1.dot(c1.subVectors(a, t[0])), db = n1.dot(c2.subVectors(b, t[0]));
  if (da * db < 0) { const p = c2.lerpVectors(a, b, da / (da - db)); closestOnTriangle(p, t[0], t[1], t[2], c1); if (c1.distanceToSquared(p) < 1e-8) { onSeg.copy(p); onTri.copy(p); return 0; } }
  return best;
}
const c1 = new Vector3(), c2 = new Vector3(), n1 = new Vector3(), n2 = new Vector3(), ab = new Vector3(), ac = new Vector3(), ap = new Vector3(), bp = new Vector3(), cp = new Vector3(), d1 = new Vector3(), d2 = new Vector3(), r = new Vector3();

export function closestOnTriangle(p: Vector3, a: Vector3, b: Vector3, c: Vector3, out: Vector3): Vector3 { // Ericson, Real-Time Collision Detection
  ab.subVectors(b, a); ac.subVectors(c, a); ap.subVectors(p, a);
  const x1 = ab.dot(ap), x2 = ac.dot(ap);
  if (x1 <= 0 && x2 <= 0) return out.copy(a);
  bp.subVectors(p, b);
  const x3 = ab.dot(bp), x4 = ac.dot(bp);
  if (x3 >= 0 && x4 <= x3) return out.copy(b);
  const vc = x1 * x4 - x3 * x2;
  if (vc <= 0 && x1 >= 0 && x3 <= 0) return out.copy(a).addScaledVector(ab, x1 / (x1 - x3));
  cp.subVectors(p, c);
  const x5 = ab.dot(cp), x6 = ac.dot(cp);
  if (x6 >= 0 && x5 <= x6) return out.copy(c);
  const vb = x5 * x2 - x1 * x6;
  if (vb <= 0 && x2 >= 0 && x6 <= 0) return out.copy(a).addScaledVector(ac, x2 / (x2 - x6));
  const va = x3 * x6 - x5 * x4;
  if (va <= 0 && x4 - x3 >= 0 && x5 - x6 >= 0) return out.copy(b).addScaledVector(r.subVectors(c, b), (x4 - x3) / (x4 - x3 + (x5 - x6)));
  const k = 1 / (va + vb + vc);
  return out.copy(a).addScaledVector(ab, vb * k).addScaledVector(ac, vc * k);
}
function segmentSegment(p1: Vector3, q1: Vector3, p2: Vector3, q2: Vector3, o1: Vector3, o2: Vector3): number {
  d1.subVectors(q1, p1); d2.subVectors(q2, p2); r.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s = 0, t = 0;
  if (a <= 1e-12) t = e > 1e-12 ? Math.min(1, Math.max(0, f / e)) : 0;
  else {
    const c = d1.dot(r);
    if (e <= 1e-12) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  o1.copy(p1).addScaledVector(d1, s); o2.copy(p2).addScaledVector(d2, t);
  return o1.distanceToSquared(o2);
}
export const invert = (m: Matrix4): Matrix4 => new Matrix4().copy(m).invert();
