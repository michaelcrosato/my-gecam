import { BufferAttribute, BufferGeometry, Group, type Material, Matrix4, Mesh, type MeshStandardMaterial, Vector3 } from 'three/webgpu';

export type V3 = [number, number, number];
export type Rect = [number, number, number, number];
interface Part { material: Material; zone: string; pos: number[]; nrm: number[]; uv: number[]; col: number[]; idx: number[]; /** Something of it was taken back. */ gaps?: boolean }
/** What was drawn while somebody took notes: pieces of the lists of triangles. */
export type Drawn = readonly (readonly [part: Part, from: number, to: number])[];
const a = new Vector3(), b = new Vector3(), n = new Vector3();

/**
 * Collects triangles by material and zone (a room), so that a whole house becomes a handful of meshes. Coordinates go through
 * `at`, a stack of matrices; uv is in repeats of the material (`userData.metres`), so patterns keep their real size everywhere.
 */
export class Builder {
  zone = 'house';
  /** Multiplies the colour of what is added next: age, shade, variety. Only materials with vertexColors show it. */
  tint: V3 = [1, 1, 1];
  private parts = new Map<string, Part>();
  private m = new Matrix4();
  private flat = true;
  private stack: { m: Matrix4; flat: boolean }[] = [];

  /** Runs `fn` with everything it adds moved, turned (degrees, clockwise from above like headings) and scaled. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void, scale = 1): void { this.with(new Matrix4().makeRotationY((-yaw * Math.PI) / 180).scale(new Vector3(scale, scale, scale)).setPosition(x, y, z), fn); }
  with(m: Matrix4, fn: () => void): void {
    this.stack.push({ m: this.m, flat: this.flat });
    this.m = this.m.clone().multiply(m); this.flat = false;
    try { fn(); } finally { const s = this.stack.pop()!; this.m = s.m; this.flat = s.flat; }
  }
  tinted(t: number | V3, fn: () => void): void { const old = this.tint; this.tint = typeof t === 'number' ? [old[0] * t, old[1] * t, old[2] * t] : [old[0] * t[0], old[1] * t[1], old[2] * t[2]]; try { fn(); } finally { this.tint = old; } }

  part(material: Material): Part {
    const key = material.uuid + '|' + this.zone;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { material, zone: this.zone, pos: [], nrm: [], uv: [], col: [], idx: [] }));
    if (this.notes && !this.notes.has(p)) this.notes.set(p, p.idx.length);
    return p;
  }
  private notes: Map<Part, number> | null = null;
  /** Runs `fn` and says what it has drawn, for `erase`: the cup goes when the table goes. */
  noted(fn: () => void): Drawn {
    const outer = this.notes, own = (this.notes = new Map<Part, number>());
    try { fn(); } finally { this.notes = outer; if (outer) for (const [p, n] of own) if (!outer.has(p)) outer.set(p, n); }
    return [...own].map(([p, n]) => [p, n, p.idx.length] as const);
  }
  /** Takes back what was drawn, as long as nothing has been made of it yet. */
  erase(what: Drawn): void { for (const [p, a, b] of what) if (b > a) { p.idx.fill(p.idx[a], a, b); p.gaps = true; } }
  /** One corner; returns its number. */
  vertex(p: Part, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, shade = 1): number {
    if (!this.flat) { a.set(x, y, z).applyMatrix4(this.m); b.set(nx, ny, nz).transformDirection(this.m); x = a.x; y = a.y; z = a.z; nx = b.x; ny = b.y; nz = b.z; }
    if (nx * nx + ny * ny + nz * nz < 1e-8) ny = 1; // tips of cones and balls have no direction of their own
    p.pos.push(x, y, z); p.nrm.push(nx, ny, nz); p.uv.push(u, v); p.col.push(this.tint[0] * shade, this.tint[1] * shade, this.tint[2] * shade);
    return p.pos.length / 3 - 1;
  }
  /** Four corners counter-clockwise from the front, with uv for each. */
  quad(m: Material, c: readonly V3[], uv: readonly [number, number][], shade: readonly number[] = [1, 1, 1, 1]): void {
    const p = this.part(m);
    n.set(c[1][0] - c[0][0], c[1][1] - c[0][1], c[1][2] - c[0][2]).cross(a.set(c[3][0] - c[0][0], c[3][1] - c[0][1], c[3][2] - c[0][2])).normalize();
    const { x, y, z } = n, i = c.map((q, k) => this.vertex(p, q[0], q[1], q[2], x, y, z, uv[k][0], uv[k][1], shade[k]));
    p.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /**
   * Axis-parallel box. `faces` lists the sides to draw: x X y Y z Z (small letter = the low side). uv follows the material's real size,
   * upright pictures stay upright. Boards in the library's pictures run from left to right; `grain` lays them along that axis.
   */
  box(m: Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces = 'xXyYzZ', grain?: 'x' | 'y' | 'z', shade = 1): void {
    let q: number;
    if (x1 < x0) { q = x0; x0 = x1; x1 = q; }
    if (y1 < y0) { q = y0; y0 = y1; y1 = q; }
    if (z1 < z0) { q = z0; z0 = z1; z1 = q; }
    const t = 1 / ((m.userData.metres as number) ?? 1), s = [shade, shade, shade, shade];
    /** Corners in the order of the face: left and right along the first axis, low and high along the second. */
    const uv = (second: string, l: number, lo: number, r: number, hi: number): [number, number][] => {
      const k = (u: number, v: number): [number, number] => (grain === second ? [v * t, u * t] : [u * t, v * t]);
      return [k(l, lo), k(r, lo), k(r, hi), k(l, hi)];
    };
    for (const f of faces) switch (f) {
      case 'x': this.quad(m, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], uv('y', z0, -y0, z1, -y1), s); break;
      case 'X': this.quad(m, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], uv('y', -z1, -y0, -z0, -y1), s); break;
      case 'y': this.quad(m, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], uv('z', x0, z0, x1, z1), s); break;
      case 'Y': this.quad(m, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], uv('z', x0, z1, x1, z0), s); break;
      case 'z': this.quad(m, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], uv('y', -x1, -y0, -x0, -y1), s); break;
      case 'Z': this.quad(m, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], uv('y', x0, -y0, x1, -y1), s); break;
    }
  }
  /** Box from its middle on the floor: x, y (bottom), z, width, height, depth. */
  block(m: Material, x: number, y: number, z: number, w: number, h: number, d: number, faces?: string, grain?: 'x' | 'y' | 'z', shade?: number): void { this.box(m, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, faces, grain, shade); }
  /** A front face with a picture on it: middle of the bottom edge, width, height, facing +Z. `r` = u0, v0, u1, v1 with v downwards. */
  card(m: Material, x: number, y: number, z: number, w: number, h: number, r: Rect = [0, 0, 1, 1]): void {
    this.quad(m, [[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], [[r[0], r[3]], [r[2], r[3]], [r[2], r[1]], [r[0], r[1]]]);
  }
  /** The same lying on something, its top edge away from the reader (towards -Z). */
  lying(m: Material, x: number, y: number, z: number, w: number, d: number, r: Rect = [0, 0, 1, 1]): void {
    this.quad(m, [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]], [[r[0], r[3]], [r[2], r[3]], [r[2], r[1]], [r[0], r[1]]]);
  }
  /** Turned shape: radius and height pairs from bottom to top, round the Y axis. `wrap` puts a picture round it. */
  lathe(m: Material, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], seg = 14, wrap?: Rect, turn = 0): void {
    if (seg > 8) { // as round as its size asks for, so that no corner shows in the outline; up to 8 is meant for tiny or far things
      seg = Math.max(seg, Math.min(36, Math.round(14 + 150 * profile.reduce((r, q) => Math.max(r, q[0]), 0))));
      profile = rounded(profile);
    }
    const p = this.part(m), t = 1 / ((m.userData.metres as number) ?? 1), rows: number[][] = [];
    let run = 0;
    for (let i = 0; i < profile.length; i++) {
      const [r, h] = profile[i], q0 = profile[Math.max(0, i - 1)], q1 = profile[Math.min(profile.length - 1, i + 1)], dr = q1[0] - q0[0], dh = q1[1] - q0[1], l = Math.hypot(dr, dh) || 1, row: number[] = [];
      if (i) run += Math.hypot(r - profile[i - 1][0], h - profile[i - 1][1]);
      for (let k = 0; k <= seg; k++) {
        const w = (k / seg) * Math.PI * 2 + turn, c = Math.cos(w), s = Math.sin(w), f = i / (profile.length - 1);
        row.push(this.vertex(p, x + s * r, y + h, z + c * r, (s * dh) / l, -dr / l, (c * dh) / l, wrap ? wrap[0] + (wrap[2] - wrap[0]) * (((k / seg) * 2) % 1.0001) : (k / seg) * 6.283 * Math.max(r, 0.02) * t, wrap ? wrap[3] + (wrap[1] - wrap[3]) * f : run * t));
      }
      rows.push(row);
    }
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) { const q = rows[i], w = rows[i + 1]; if (profile[i][0] > 1e-5) p.idx.push(q[k], q[k + 1], w[k + 1]); if (profile[i + 1][0] > 1e-5) p.idx.push(q[k], w[k + 1], w[k]); }
  }
  /** Round bar through points. */
  bar(m: Material, points: readonly V3[], r: number, seg = 7): void {
    const p = this.part(m), rows: number[][] = [], up = new Vector3(), side = new Vector3(), d = new Vector3();
    let run = 0;
    const t = 1 / ((m.userData.metres as number) ?? 1);
    points.forEach((q, i) => {
      const u = points[Math.max(0, i - 1)], w = points[Math.min(points.length - 1, i + 1)];
      d.set(w[0] - u[0], w[1] - u[1], w[2] - u[2]).normalize();
      side.crossVectors(Math.abs(d.y) > 0.95 ? up.set(1, 0, 0) : up.set(0, 1, 0), d).normalize(); up.crossVectors(d, side);
      if (i) run += Math.hypot(q[0] - u[0], q[1] - u[1], q[2] - u[2]);
      const row: number[] = [];
      for (let k = 0; k <= seg; k++) { const g = (k / seg) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), nx = side.x * c + up.x * s, ny = side.y * c + up.y * s, nz = side.z * c + up.z * s; row.push(this.vertex(p, q[0] + nx * r, q[1] + ny * r, q[2] + nz * r, nx, ny, nz, (k / seg) * 6.283 * r * t, run * t)); }
      rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) p.idx.push(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i][k], rows[i + 1][k + 1], rows[i + 1][k]);
  }
  /** Any smooth surface: `f(u, v)` gives the point for u, v in 0..1; u runs to the right and v up when seen from the front. */
  sheet(m: Material, nu: number, nv: number, f: (u: number, v: number) => V3, uv: (u: number, v: number) => [number, number] = (u, v) => [u, 1 - v], shade: (u: number, v: number) => number = () => 1): void {
    const p = this.part(m), pts: Vector3[] = [], id: number[] = [], W = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(new Vector3(...f(i / nu, j / nv)));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = pts[j * W + i], l = pts[j * W + Math.max(0, i - 1)], r = pts[j * W + Math.min(nu, i + 1)], d = pts[Math.max(0, j - 1) * W + i], u = pts[Math.min(nv, j + 1) * W + i];
      n.subVectors(r, l).cross(new Vector3().subVectors(u, d)).normalize();
      const t = uv(i / nu, j / nv); id.push(this.vertex(p, q.x, q.y, q.z, n.x, n.y, n.z, t[0], t[1], shade(i / nu, j / nv)));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * W + i; p.idx.push(id[k], id[k + 1], id[k + W + 1], id[k], id[k + W + 1], id[k + W]); }
  }
  /** Copies any geometry in, for things other code made. */
  geometry(m: Material, g: BufferGeometry): void {
    const p = this.part(m), P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, base = p.pos.length / 3;
    for (let i = 0; i < P.count; i++) this.vertex(p, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), T ? T.getX(i) : 0, T ? T.getY(i) : 0);
    if (g.index) for (let i = 0; i < g.index.count; i++) p.idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) p.idx.push(base + i);
  }

  /** One mesh per material and zone, grouped by zone: of everything that has been drawn, or of one zone. That is done then, and its lists go: 100 MB for a shop, whose rooms remember who has drawn them. */
  meshes(zone?: string): Map<string, Group> {
    const out = new Map<string, Group>();
    for (const [key, p] of this.parts) {
      if (zone !== undefined && p.zone !== zone) continue; this.parts.delete(key);
      if (p.gaps) { const all = p.idx, left: number[] = (p.idx = []); for (let i = 0; i < all.length; i += 3) if (all[i] !== all[i + 1]) left.push(all[i], all[i + 1], all[i + 2]); p.gaps = false; } if (!p.idx.length) continue;
      const g = new BufferGeometry(), count = p.pos.length / 3;
      g.setAttribute('position', new BufferAttribute(new Float32Array(p.pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(p.nrm), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(p.uv), 2));
      if ((p.material as MeshStandardMaterial).vertexColors) g.setAttribute('color', new BufferAttribute(new Float32Array(p.col), 3));
      g.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(p.idx) : new Uint16Array(p.idx), 1)); p.pos = p.nrm = p.uv = p.col = p.idx = [];
      const mesh = new Mesh(g, p.material);
      mesh.name = p.material.name || 'built';
      if (p.material.userData.decal) mesh.userData.rays = false;
      let z = out.get(p.zone);
      if (!z) { out.set(p.zone, (z = new Group())); z.name = p.zone; }
      z.add(mesh);
    }
    return out;
  }
  get triangles(): number { let k = 0; for (const p of this.parts.values()) k += p.idx.length / 3; return k; }
}

/** Plain solid boxes by what they are made of, merged: the shape people and bullets meet. Never drawn. */
/** A profile with points put in between where it bends softly; sharp corners stay sharp. */
function rounded(p: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] {
  if (p.length < 4) return p;
  const turn = p.map((q, i) => { if (!i || i === p.length - 1) return 0; const a = Math.atan2(q[1] - p[i - 1][1], q[0] - p[i - 1][0]), b = Math.atan2(p[i + 1][1] - q[1], p[i + 1][0] - q[0]); return Math.abs(((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI); });
  const soft = (i: number) => turn[i] < 0.95, out: [number, number][] = [];
  for (let i = 0; i < p.length; i++) {
    out.push([p[i][0], p[i][1]]);
    if (i === p.length - 1) break;
    const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), bend = Math.max(soft(i) ? turn[i] : 0, soft(i + 1) ? turn[i + 1] : 0), n = bend < 0.12 ? 1 : bend < 0.45 ? 2 : 4;
    if (n === 1 || l < 1e-4) continue;
    // tangents: along the neighbours where it bends softly, along the piece itself at a corner
    const tan = (k: number): [number, number] => { const u = soft(k) && k > 0 && k < p.length - 1 ? [p[k + 1][0] - p[k - 1][0], p[k + 1][1] - p[k - 1][1]] : [b[0] - a[0], b[1] - a[1]], q = Math.hypot(u[0], u[1]) || 1; return [(u[0] / q) * l, (u[1] / q) * l]; }, s = tan(i), e = tan(i + 1);
    for (let k = 1; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2; out.push([Math.max(0, h0 * a[0] + h1 * s[0] + h2 * b[0] + h3 * e[0]), h0 * a[1] + h1 * s[1] + h2 * b[1] + h3 * e[1]]); }
  }
  return out;
}

export class Solids {
  private by = new Map<string, number[]>();
  private tops: [number, number, number, number, number, string][] = [];
  /** Highest top under a point that is not above `below`; -Infinity when there is nothing. */
  top(x: number, z: number, below: number): number { let y = -Infinity; for (const [x0, z0, x1, z1, t] of this.tops) if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && t <= below && t > y) y = t; return y; }
  /** What lies uppermost at a point and how high, or null. */
  over(x: number, z: number): { y: number; surface: string } | null { let y = -Infinity, surface = ''; for (const [x0, z0, x1, z1, t, s] of this.tops) if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && t > y) { y = t; surface = s; } return y > -Infinity ? { y, surface } : null; }
  box(surface: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    this.hexa(surface, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
  }
  /** Eight corners: bottom four, then the four above them. */
  hexa(surface: string, c: readonly V3[]): void {
    const X = c.map((q) => q[0]), Y = c.map((q) => q[1]), Z = c.map((q) => q[2]);
    this.tops.push([Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z), Math.max(...Y), surface]);
    let p = this.by.get(surface);
    if (!p) this.by.set(surface, (p = []));
    for (const [i, j, k, l] of [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) p.push(...c[i], ...c[j], ...c[k], ...c[i], ...c[k], ...c[l]);
  }
  /** What has been put there since the last call. */
  meshes(material: Material): { surface: string; mesh: Mesh }[] {
    const fresh = [...this.by]; this.by.clear();
    return fresh.map(([surface, p]) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
      const mesh = new Mesh(g, material);
      mesh.visible = false; mesh.name = 'solid ' + surface;
      return { surface, mesh };
    });
  }
}
