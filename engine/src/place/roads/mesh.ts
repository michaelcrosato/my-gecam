import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { newPose, type Pose, type RoadLine } from './line.ts';

/** Four numbers 0..1 carried by every corner: what they mean is up to the material (tint, wear, glow, seed). */
export type Extra = number;
export const extra = (r = 0, g = 0, b = 0, a = 0): Extra => ((Math.round(Math.min(1, Math.max(0, r)) * 255) | (Math.round(Math.min(1, Math.max(0, g)) * 255) << 8) | (Math.round(Math.min(1, Math.max(0, b)) * 255) << 16) | (Math.round(Math.min(1, Math.max(0, a)) * 255) << 24)) >>> 0);
/** A colour as extra; the fourth number is free. */
export const hue = (hex: number, a = 0): Extra => ((((hex >> 16) & 255) | (hex & 0xff00) | ((hex & 255) << 16) | (Math.round(Math.min(1, Math.max(0, a)) * 255) << 24)) >>> 0);

/** Where a thing stands: a point and three directions. x to the right of the road, y up, z backwards. */
export interface Spot { x: number; y: number; z: number; r: [number, number, number]; u: [number, number, number]; b: [number, number, number] }
const q = newPose();
/** A spot beside a road line: `side` metres to the right, `up` metres above the surface there, turned by `yaw` degrees clockwise. Upright unless `lean`. */
export function spot(line: RoadLine, d: number, side: number, up = 0, yaw = 0, lean = false): Spot {
  const p = line.pose(d, q), a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), fx = p.rz, fz = -p.rx; // forward = (sin h, -cos h)
  return {
    x: p.x + p.rx * side, y: p.y + line.cross(p.lean, side) + up, z: p.z + p.rz * side,
    r: [p.rx * c - fx * s, lean ? -p.lean * c - p.grade * s : 0, p.rz * c - fz * s], u: [0, 1, 0], b: [-(fx * c + p.rx * s), lean ? -p.grade * c + p.lean * s : 0, -(fz * c + p.rz * s)],
  };
}
/** A spot in the open, facing a heading: its back (+z) looks to `heading` + 180. */
export function place(x: number, y: number, z: number, heading = 0): Spot { const a = (heading * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x, y, z, r: [c, 0, s], u: [0, 1, 0], b: [-s, 0, c] }; }
/** The same spot moved within its own directions. */
export const shift = (s: Spot, x: number, y: number, z: number): Spot => ({ ...s, x: s.x + s.r[0] * x + s.u[0] * y + s.b[0] * z, y: s.y + s.r[1] * x + s.u[1] * y + s.b[1] * z, z: s.z + s.r[2] * x + s.u[2] * y + s.b[2] * z });

/** Corners and triangles of one material, collected and turned into one mesh: the cheapest thing there is to draw and to trace. */
export class Soup {
  count = 0;
  private cap = 1024;
  private pos = new Float32Array(1024 * 3);
  private nor = new Int16Array(1024 * 4);
  private uv = new Float32Array(1024 * 2);
  private ex = new Uint32Array(1024);
  private ix = new Uint32Array(4096);
  used = 0;

  private more(): void {
    this.cap *= 2;
    const g = <T extends Float32Array | Int16Array | Uint32Array>(a: T, n: number): T => { const b = new (a.constructor as any)(n); b.set(a); return b; };
    this.pos = g(this.pos, this.cap * 3); this.nor = g(this.nor, this.cap * 4); this.uv = g(this.uv, this.cap * 2); this.ex = g(this.ex, this.cap);
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, e: Extra): number {
    if (this.count >= this.cap) this.more();
    const i = this.count++, p = i * 3, n = i * 4;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.nor[n] = nx * 32767; this.nor[n + 1] = ny * 32767; this.nor[n + 2] = nz * 32767;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.ex[i] = e;
    return i;
  }
  tri(a: number, b: number, c: number): void {
    if (this.used + 3 > this.ix.length) { const n = new Uint32Array(this.ix.length * 2); n.set(this.ix); this.ix = n; }
    this.ix[this.used++] = a; this.ix[this.used++] = b; this.ix[this.used++] = c;
  }
  quad(a: number, b: number, c: number, d: number): void { this.tri(a, b, c); this.tri(a, c, d); }

  /** A flat four-cornered face, corners counter-clockwise as seen from its front, uv running with them from (u0, v0) to (u1, v1). */
  face(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], u0: number, v0: number, u1: number, v1: number, e: Extra): void {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = d[0] - a[0], y2 = d[1] - a[1], z2 = d[2] - a[2];
    let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0, e); this.vert(b[0], b[1], b[2], nx, ny, nz, u1, v0, e); this.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1, e); this.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1, e);
    this.quad(i, i + 1, i + 2, i + 3);
  }
  /** A box from corner to corner in a spot's own directions; uv in metres. `skip` leaves out faces: R L U D B F (right, left, up, down, back, front). */
  box(s: Spot, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, e: Extra, skip = ''): void {
    const P = (x: number, y: number, z: number): [number, number, number] => [s.x + s.r[0] * x + s.u[0] * y + s.b[0] * z, s.y + s.r[1] * x + s.u[1] * y + s.b[1] * z, s.z + s.r[2] * x + s.u[2] * y + s.b[2] * z];
    const a = P(x0, y0, z1), b = P(x1, y0, z1), c = P(x1, y1, z1), d = P(x0, y1, z1), f = P(x0, y0, z0), g = P(x1, y0, z0), h = P(x1, y1, z0), i = P(x0, y1, z0), X = x1 - x0, Z = z1 - z0;
    if (!skip.includes('B')) this.face(a, b, c, d, 0, y0, X, y1, e);
    if (!skip.includes('F')) this.face(g, f, i, h, 0, y0, X, y1, e);
    if (!skip.includes('R')) this.face(b, g, h, c, 0, y0, Z, y1, e);
    if (!skip.includes('L')) this.face(f, a, d, i, 0, y0, Z, y1, e);
    if (!skip.includes('U')) this.face(d, c, h, i, 0, 0, X, Z, e);
    if (!skip.includes('D')) this.face(f, g, b, a, 0, 0, X, Z, e);
  }
  /** A straight pole between two points of a spot. */
  pole(s: Spot, a: readonly [number, number, number], b: readonly [number, number, number], r0: number, r1: number, sides: number, e: Extra): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1, ax = Math.abs(dy / l) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let px = ax[1] * dz - ax[2] * dy, py = ax[2] * dx - ax[0] * dz, pz = ax[0] * dy - ax[1] * dx; const pl = Math.hypot(px, py, pz); px /= pl; py /= pl; pz /= pl;
    const qx = (dy * pz - dz * py) / l, qy = (dz * px - dx * pz) / l, qz = (dx * py - dy * px) / l, base = this.count;
    const W = (x: number, y: number, z: number, k: 0 | 1): [number, number, number] => [(k ? s.x : 0) + s.r[0] * x + s.u[0] * y + s.b[0] * z, (k ? s.y : 0) + s.r[1] * x + s.u[1] * y + s.b[1] * z, (k ? s.z : 0) + s.r[2] * x + s.u[2] * y + s.b[2] * z];
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t), n = Math.sin(t), x = px * c + qx * n, y = py * c + qy * n, z = pz * c + qz * n, N = W(x, y, z, 0), A = W(a[0] + x * r0, a[1] + y * r0, a[2] + z * r0, 1), B = W(b[0] + x * r1, b[1] + y * r1, b[2] + z * r1, 1);
      this.vert(A[0], A[1], A[2], N[0], N[1], N[2], i / sides, 0, e); this.vert(B[0], B[1], B[2], N[0], N[1], N[2], i / sides, l, e);
    }
    for (let i = 0; i < sides; i++) { const k = base + i * 2; this.quad(k, k + 2, k + 3, k + 1); }
  }
  /** A pole with closed ends: wheels, tanks, drums. */
  drum(s: Spot, a: readonly [number, number, number], b: readonly [number, number, number], r: number, sides: number, e: Extra, end = e): void {
    this.pole(s, a, b, r, r, sides, e);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], base = this.count - (sides + 1) * 2, M = (p: readonly [number, number, number]) => [s.x + s.r[0] * p[0] + s.u[0] * p[1] + s.b[0] * p[2], s.y + s.r[1] * p[0] + s.u[1] * p[1] + s.b[1] * p[2], s.z + s.r[2] * p[0] + s.u[2] * p[1] + s.b[2] * p[2]], N = [s.r[0] * d[0] + s.u[0] * d[1] + s.b[0] * d[2], s.r[1] * d[0] + s.u[1] * d[1] + s.b[1] * d[2], s.r[2] * d[0] + s.u[2] * d[1] + s.b[2] * d[2]];
    for (const [k, p, f] of [[0, a, -1], [1, b, 1]] as const) { const c = M(p), m = this.vert(c[0], c[1], c[2], N[0] * f, N[1] * f, N[2] * f, 0, 0, end); for (let i = 0; i <= sides; i++) { const q = (base + i * 2 + k) * 3; this.vert(this.pos[q], this.pos[q + 1], this.pos[q + 2], N[0] * f, N[1] * f, N[2] * f, 0, 0, end); } for (let i = 0; i < sides; i++) if (f > 0) this.tri(m, m + 1 + i, m + 2 + i); else this.tri(m, m + 2 + i, m + 1 + i); }
  }
  /** Adds a finished piece at a spot. */
  stamp(p: Piece, s: Spot, sx = 1, sy = 1, sz = 1, e?: Extra): void {
    const base = this.count, { r, u, b } = s;
    for (let i = 0; i < p.count; i++) {
      const x = p.pos[i * 3] * sx, y = p.pos[i * 3 + 1] * sy, z = p.pos[i * 3 + 2] * sz, nx = p.nor[i * 3], ny = p.nor[i * 3 + 1], nz = p.nor[i * 3 + 2];
      this.vert(s.x + r[0] * x + u[0] * y + b[0] * z, s.y + r[1] * x + u[1] * y + b[1] * z, s.z + r[2] * x + u[2] * y + b[2] * z, r[0] * nx + u[0] * ny + b[0] * nz, r[1] * nx + u[1] * ny + b[1] * nz, r[2] * nx + u[2] * ny + b[2] * nz, p.uv[i * 2], p.uv[i * 2 + 1], e ?? p.ex[i]);
    }
    for (let i = 0; i < p.ix.length; i += 3) this.tri(base + p.ix[i], base + p.ix[i + 1], base + p.ix[i + 2]);
  }
  piece(): Piece { const nor = new Float32Array(this.count * 3); for (let i = 0; i < this.count; i++) for (let k = 0; k < 3; k++) nor[i * 3 + k] = this.nor[i * 4 + k] / 32767; return { count: this.count, pos: this.pos.slice(0, this.count * 3), nor, uv: this.uv.slice(0, this.count * 2), ex: this.ex.slice(0, this.count), ix: this.ix.slice(0, this.used) }; }

  geometry(): BufferGeometry {
    const g = new BufferGeometry(), n = this.count;
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('ex', new BufferAttribute(new Uint8Array(this.ex.slice(0, n).buffer), 4, true));
    g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(this.ix.subarray(0, this.used)) : this.ix.slice(0, this.used), 1));
    g.computeBoundingSphere();
    return g;
  }
  get triangles(): number { return this.used / 3; }
  /** The corners of all triangles since `from`, an earlier value of `used`: nine numbers each. */
  corners(from = 0): Float32Array { const out = new Float32Array((this.used - from) * 3); for (let i = from, k = 0; i < this.used; i++, k += 3) { const p = this.ix[i] * 3; out[k] = this.pos[p]; out[k + 1] = this.pos[p + 1]; out[k + 2] = this.pos[p + 2]; } return out; }
}
export interface Piece { count: number; pos: Float32Array; nor: Float32Array; uv: Float32Array; ex: Uint32Array; ix: Uint32Array }

/** One corner of a cross section: metres to the right of the line, metres above the surface there, and extras. */
export type Rib = readonly [x: number, y: number, e?: Extra];
export interface SweepOptions {
  /** Extras where a rib gives none. */
  e?: Extra;
  /** uv across starts here; by default at the height of the first rib, so that on walls v is the height above the road. */
  v0?: number;
  /** Follow the hump at expansion joints. */
  lift?: boolean;
  /** Heights are measured from the middle line instead of from the leaning, crowned surface below each rib. */
  level?: boolean;
  /** Round section: neighbours share normals. */
  round?: boolean;
  /** Close the two ends (convex sections drawn clockwise). */
  caps?: boolean;
  /** Distance at which uv along starts: small numbers keep textures sharp. */
  u0?: number;
}
/**
 * Pulls a cross section along a road. The visible side lies to the left of the drawing direction: a road surface from left to right,
 * a wall on the right facing the road from bottom to top, a free-standing thing clockwise.
 */
export function sweep(out: Soup, line: RoadLine, at: readonly number[], ribs: readonly Rib[] | ((d: number) => readonly Rib[]), o: SweepOptions = {}): void {
  const fixed = typeof ribs === 'function' ? null : ribs, first = fixed ?? (ribs as (d: number) => readonly Rib[])(at[0]), m = first.length, n = at.length, P: Pose = newPose(), e0 = o.e ?? 0, U = o.u0 ?? 0;
  if (m < 2 || n < 2) return;
  const X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), V = new Float64Array(m), E = new Uint32Array(m * n);
  for (let i = 0; i < n; i++) {
    const d = at[i], p = line.pose(d, P), r = fixed ?? (ribs as (d: number) => readonly Rib[])(d), up = o.lift ? line.lift(d) : 0;
    for (let k = 0; k < m; k++) { const [x, y, e] = r[k], c = i * m + k; X[c] = p.x + p.rx * x; Y[c] = p.y + y + up + (o.level ? 0 : line.cross(p.lean, x)); Z[c] = p.z + p.rz * x; E[c] = e ?? e0; }
  }
  V[0] = o.v0 ?? first[0][1];
  for (let k = 1; k < m; k++) V[k] = V[k - 1] + Math.hypot(first[k][0] - first[k - 1][0], first[k][1] - first[k - 1][1]) * (first[k][1] < first[k - 1][1] - 1e-6 && Math.abs(first[k][0] - first[k - 1][0]) < Math.abs(first[k][1] - first[k - 1][1]) ? -1 : 1);
  const N = new Float64Array(3), normal = (i: number, k: number) => {
    // Average of the faces before and after this row, so that bends shade smoothly.
    let nx = 0, ny = 0, nz = 0;
    for (const j of [i - 1, i]) {
      if (j < 0 || j >= n - 1) continue;
      const a = j * m + k, b = a + 1, c = a + m, ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a], fx = X[c] - X[a], fy = Y[c] - Y[a], fz = Z[c] - Z[a];
      const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx, l = Math.hypot(x, y, z) || 1;
      nx += x / l; ny += y / l; nz += z / l;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    N[0] = nx / l; N[1] = ny / l; N[2] = nz / l;
    return N;
  };
  if (o.round) {
    const base = out.count;
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
      let nx = 0, ny = 0, nz = 0;
      if (k > 0) { const a = normal(i, k - 1); nx += a[0]; ny += a[1]; nz += a[2]; }
      if (k < m - 1) { const a = normal(i, k); nx += a[0]; ny += a[1]; nz += a[2]; }
      const l = Math.hypot(nx, ny, nz) || 1, c = i * m + k;
      out.vert(X[c], Y[c], Z[c], nx / l, ny / l, nz / l, at[i] - U, V[k], E[c]);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < m - 1; k++) { const a = base + i * m + k; out.quad(a, a + 1, a + m + 1, a + m); }
  } else for (let k = 0; k < m - 1; k++) {
    const base = out.count;
    for (let i = 0; i < n; i++) { const c = i * m + k, a = normal(i, k); out.vert(X[c], Y[c], Z[c], a[0], a[1], a[2], at[i] - U, V[k], E[c]); out.vert(X[c + 1], Y[c + 1], Z[c + 1], a[0], a[1], a[2], at[i] - U, V[k + 1], E[c + 1]); }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 2; out.quad(a, a + 1, a + 3, a + 2); }
  }
  if (o.caps) for (const [i, turn] of [[0, 1], [n - 1, -1]] as const) {
    const p = line.pose(at[i], P), nx = -p.rz * turn, nz = p.rx * turn, base = out.count;
    for (let k = 0; k < m; k++) { const c = i * m + k; out.vert(X[c], Y[c], Z[c], nx, 0, nz, first[k][0], first[k][1], E[c]); }
    for (let k = 1; k < m - 1; k++) if (turn > 0) out.tri(base, base + k + 1, base + k); else out.tri(base, base + k, base + k + 1);
  }
}
