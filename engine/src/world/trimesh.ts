import { type BufferGeometry, Matrix4, Vector3 } from 'three/webgpu';
import { type Bvh2, buildBvh2, triangleBoxes } from '../light/bvh/build.ts';
import { triangles } from '../render/sync.ts';

export interface RawHit { t: number; tri: number; nx: number; ny: number; nz: number }
const cache = new WeakMap<BufferGeometry, { version: number; mesh: TriMesh }>();

/** Triangles of one geometry with a search tree, in the geometry's own space. */
export class TriMesh {
  readonly pos: Float32Array;
  readonly slot: Uint16Array;
  readonly bvh: Bvh2;
  readonly min = new Vector3();
  readonly max = new Vector3();
  private stack = new Int32Array(128);

  static of(g: BufferGeometry): TriMesh {
    const version = (g.attributes.position as any).version ?? 0;
    let c = cache.get(g);
    if (!c || c.version !== version) { const t = triangles(g); cache.set(g, (c = { version, mesh: new TriMesh(t.pos, t.slot) })); }
    return c.mesh;
  }

  constructor(pos: Float32Array, slot: Uint16Array) {
    this.pos = pos; this.slot = slot;
    this.bvh = buildBvh2(triangleBoxes(pos), pos.length / 9, { maxLeaf: 4 });
    const f = this.bvh.f32;
    this.min.set(f[0], f[1], f[2]); this.max.set(f[4], f[5], f[6]);
  }

  /** Nearest hit along a ray closer than `max`; both sides count. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: RawHit): boolean {
    const { f32: f, u32: u, order } = this.bvh, P = this.pos, st = this.stack;
    if (!P.length) return false;
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    const enter = (n: number, best: number): number => {
      const o = n * 8, a = (f[o] - ox) * ix, b = (f[o + 4] - ox) * ix, c = (f[o + 1] - oy) * iy, d = (f[o + 5] - oy) * iy, e = (f[o + 2] - oz) * iz, g = (f[o + 6] - oz) * iz;
      const lo = Math.max(Math.min(a, b), Math.min(c, d), Math.min(e, g), 0), hi = Math.min(Math.max(a, b), Math.max(c, d), Math.max(e, g), best);
      return lo <= hi * 1.0000002 ? lo : Infinity;
    };
    let best = max, hit = -1, sp = 0;
    if (enter(0, best) === Infinity) return false;
    st[sp++] = 0;
    while (sp) {
      const n = st[--sp];
      if (enter(n, best) === Infinity) continue;
      const first = u[n * 8 + 3], count = u[n * 8 + 7];
      if (!count) {
        const a = enter(first, best), b = enter(first + 1, best);
        if (a <= b) { if (b < Infinity) st[sp++] = first + 1; if (a < Infinity) st[sp++] = first; } else { if (a < Infinity) st[sp++] = first; st[sp++] = first + 1; }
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
        if (d > 1e-6 && d < best) { best = d; hit = t; }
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

  /** Calls `fn` for every triangle whose box touches the given box. */
  touching(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (tri: number) => void): void {
    const { f32: f, u32: u, order } = this.bvh, st = this.stack;
    if (!this.pos.length) return;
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
  for (const p of [a, b]) { closestOnTriangle(p, t[0], t[1], t[2], c1); const d = c1.distanceToSquared(p); if (d < best) { best = d; onSeg.copy(p); onTri.copy(c1); } }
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
