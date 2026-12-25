import { BufferGeometry, Float32BufferAttribute, Group, type Material, Matrix4, Mesh, ShapeUtils, Uint32BufferAttribute, Vector2, Vector3 } from 'three/webgpu';

export type P3 = [number, number, number];
export type P2 = [number, number];
interface Part { p: number[]; n: number[]; t: number[]; i: number[] }
const a = new Vector3(), b = new Vector3(), c = new Vector3(), n0 = new Vector3();

/**
 * Builds aircraft out of plates, tubes, turned parts and lofted skins. Everything of one material ends up in one mesh, because a
 * mesh costs processor time and a triangle does not. Texture coordinates are metres divided by `size[material]`, unless given.
 */
export class Kit {
  /** Metres one repeat of a material's picture covers. */
  readonly size: Record<string, number> = {};
  private parts = new Map<string, Part>();
  private m = new Matrix4();
  private turned = false;

  private part(k: string): Part { let q = this.parts.get(k); if (!q) this.parts.set(k, (q = { p: [], n: [], t: [], i: [] })); return q; }
  /** Everything built inside `fn` is moved by this matrix. */
  at(m: Matrix4, fn: () => void): void { const old = this.m; this.m = old.clone().multiply(m); const was = this.turned; this.turned = this.m.determinant() < 0; try { fn(); } finally { this.m = old; this.turned = was; } }
  /** Both sides of the aircraft: x mirrored for the second. */
  both(fn: (side: 1 | -1) => void): void { fn(1); this.at(new Matrix4().makeScale(-1, 1, 1), () => fn(-1)); }

  private vertex(q: Part, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    a.set(x, y, z).applyMatrix4(this.m); n0.set(nx, ny, nz).transformDirection(this.m); q.p.push(a.x, a.y, a.z); q.n.push(n0.x, n0.y, n0.z); q.t.push(u, v); return q.p.length / 3 - 1;
  }
  private face(q: Part, i: number, j: number, k: number): void { if (this.turned) q.i.push(i, k, j); else q.i.push(i, j, k); }
  /** A flat polygon, corners anticlockwise from outside, with its own flat normal. */
  poly(mat: string, pts: readonly P3[], uv?: readonly P2[]): void {
    const q = this.part(mat), s = this.size[mat] ?? 1; a.fromArray(pts[1] as any).sub(b.fromArray(pts[0] as any)); c.fromArray(pts[2] as any).sub(b); const n = a.clone().cross(c).normalize(), X = Math.abs(n.x), Y = Math.abs(n.y), Z = Math.abs(n.z);
    const id = pts.map((p, i) => { const t = uv ? uv[i] : X >= Y && X >= Z ? [p[2] / s, -p[1] / s] : Y >= Z ? [p[0] / s, p[2] / s] : [p[0] / s, -p[1] / s]; return this.vertex(q, p[0], p[1], p[2], n.x, n.y, n.z, t[0], t[1]); });
    for (let i = 1; i < id.length - 1; i++) this.face(q, id[0], id[i], id[i + 1]);
  }
  /** Box about its middle, edges broken by `bevel` so that they catch the light. */
  box(mat: string, x: number, y: number, z: number, w: number, h: number, d: number, bevel = Math.min(w, h, d) * 0.12): void {
    const X = w / 2, Y = h / 2, Z = d / 2, e = Math.min(bevel, X * 0.9, Y * 0.9, Z * 0.9), P = (i: number, j: number, k: number, axis: number): P3 => [x + i * (axis === 0 ? X : X - e), y + j * (axis === 1 ? Y : Y - e), z + k * (axis === 2 ? Z : Z - e)];
    for (const s of [1, -1]) { const o = (l: P3[]) => (s > 0 ? l : l.reverse()); this.poly(mat, o([P(s, -1, 1, 0), P(s, -1, -1, 0), P(s, 1, -1, 0), P(s, 1, 1, 0)])); this.poly(mat, o([P(-1, s, 1, 1), P(1, s, 1, 1), P(1, s, -1, 1), P(-1, s, -1, 1)])); this.poly(mat, o([P(-1, -1, s, 2), P(1, -1, s, 2), P(1, 1, s, 2), P(-1, 1, s, 2)])); }
    if (e < 1e-5) return;
    for (const i of [1, -1]) for (const j of [1, -1]) { const o = (l: P3[]) => (i * j > 0 ? l : l.reverse()); this.poly(mat, o([P(i, j, 1, 0), P(i, j, -1, 0), P(i, j, -1, 1), P(i, j, 1, 1)])); this.poly(mat, o([P(1, i, j, 1), P(-1, i, j, 1), P(-1, i, j, 2), P(1, i, j, 2)]).slice().reverse()); this.poly(mat, o([P(j, 1, i, 2), P(j, -1, i, 2), P(j, -1, i, 0), P(j, 1, i, 0)])); }
    for (const i of [1, -1]) for (const j of [1, -1]) for (const k of [1, -1]) { const l = [P(i, j, k, 0), P(i, j, k, 1), P(i, j, k, 2)]; this.poly(mat, i * j * k > 0 ? l : l.reverse()); }
  }
  /** Round plate facing +z. `uv` = place on a sheet; `dome` bulges its middle. */
  disc(mat: string, at: P3, r: number, sides = 24, uv?: readonly number[], dome = 0): void {
    const q = this.part(mat), U = (x: number, y: number): P2 => (uv ? [(uv[0] + uv[2]) / 2 + (x * (uv[2] - uv[0])) / 2, (uv[1] + uv[3]) / 2 - (y * (uv[3] - uv[1])) / 2] : [0.5 + x / 2, 0.5 - y / 2]), rings = dome ? 3 : 1, id: number[][] = [];
    const m = this.vertex(q, at[0], at[1], at[2] + dome, 0, 0, 1, ...U(0, 0));
    for (let k = 1; k <= rings; k++) { const s = k / rings, row: number[] = []; for (let i = 0; i <= sides; i++) { const t = (i / sides) * Math.PI * 2, x = Math.cos(t) * s, y = Math.sin(t) * s, tilt = dome ? (2 * dome * s) / r : 0; row.push(this.vertex(q, at[0] + x * r, at[1] + y * r, at[2] + dome * (1 - s * s), Math.cos(t) * tilt, Math.sin(t) * tilt, 1, ...U(x * 0.985, y * 0.985))); } id.push(row); }
    for (let i = 0; i < sides; i++) { this.face(q, m, id[0][i], id[0][i + 1]); for (let k = 1; k < rings; k++) { this.face(q, id[k - 1][i], id[k][i], id[k][i + 1]); this.face(q, id[k - 1][i], id[k][i + 1], id[k - 1][i + 1]); } }
  }
  /** Turned on a lathe about z: a list of [radius, z], from the inside to the outside as seen from +z. */
  ring(mat: string, at: P3, profile: readonly P2[], sides = 24, uv?: readonly number[], smooth = false): void {
    const q = this.part(mat), s = this.size[mat] ?? 1; let len = 0;
    const slope = profile.slice(1).map((p, i) => { const l = profile[i], d = Math.hypot(p[0] - l[0], p[1] - l[1]) || 1; return [-(p[1] - l[1]) / d, (p[0] - l[0]) / d]; });
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, z0] = profile[k], [r1, z1] = profile[k + 1], d = Math.hypot(r1 - r0, z1 - z0), at0 = smooth && k > 0 ? mid(slope[k - 1], slope[k]) : slope[k], at1 = smooth && k < slope.length - 1 ? mid(slope[k], slope[k + 1]) : slope[k], row: number[][] = [];
      for (let i = 0; i <= sides; i++) { const t = (i / sides) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), T = (r: number, l: number): P2 => { if (!uv) return [(i / sides) * ((2 * Math.PI * Math.max(r0, r1)) / s), l / s]; const R = profile[profile.length - 1][0] * 1.03; return [(uv[0] + uv[2]) / 2 + ((x * r) / R) * ((uv[2] - uv[0]) / 2), (uv[1] + uv[3]) / 2 - ((y * r) / R) * ((uv[3] - uv[1]) / 2)]; };
        row.push([this.vertex(q, at[0] + x * r0, at[1] + y * r0, at[2] + z0, x * at0[0], y * at0[0], at0[1], ...T(r0, len)), this.vertex(q, at[0] + x * r1, at[1] + y * r1, at[2] + z1, x * at1[0], y * at1[0], at1[1], ...T(r1, len + d))]); }
      for (let i = 0; i < sides; i++) { this.face(q, row[i][0], row[i][1], row[i + 1][1]); this.face(q, row[i][0], row[i + 1][1], row[i + 1][0]); }
      len += d;
    }
  }
  /** Flat outlines facing +z, in shares of `scale`. */
  plane(mat: string, x: number, y: number, z: number, scale: number, outlines: readonly (readonly P2[])[]): void { for (const o of outlines) { const area = o.reduce((s, p, i) => { const r = o[(i + 1) % o.length]; return s + p[0] * r[1] - r[0] * p[1]; }, 0), l = area > 0 ? o : [...o].reverse(); this.poly(mat, l.map((p) => [x + p[0] * scale, y + p[1] * scale, z] as P3)); } }
  /** Pipe along points; a list of radii tapers it, `flat` squashes it across (streamlined struts). */
  tube(mat: string, pts: readonly P3[], r: number | readonly number[], sides = 10, o: { flat?: number; along?: P3; caps?: boolean } = {}): void {
    const q = this.part(mat), s = this.size[mat] ?? 1, V = pts.map((p) => new Vector3(...p)), rows: number[][] = []; let len = 0; const up = new Vector3(), dir = new Vector3(), side = new Vector3(), last = new Vector3();
    V.forEach((p, k) => {
      dir.set(0, 0, 0); if (k) dir.add(a.subVectors(p, V[k - 1]).normalize()); if (k < V.length - 1) dir.add(a.subVectors(V[k + 1], p).normalize()); dir.normalize();
      if (!k) up.set(...(o.along ?? (Math.abs(dir.y) > 0.9 ? [0, 0, 1] : [0, 1, 0]))); else { len += p.distanceTo(V[k - 1]); up.copy(last); } side.crossVectors(dir, up).normalize(); up.crossVectors(side, dir).normalize(); last.copy(up);
      const R = typeof r === 'number' ? r : r[k], row: number[] = []; for (let i = 0; i <= sides; i++) { const t = (i / sides) * Math.PI * 2, x = Math.cos(t) * (o.flat ?? 1), y = Math.sin(t), nx = Math.cos(t), ny = Math.sin(t) * (o.flat ?? 1); row.push(this.vertex(q, p.x + (side.x * x + up.x * y) * R, p.y + (side.y * x + up.y * y) * R, p.z + (side.z * x + up.z * y) * R, side.x * nx + up.x * ny, side.y * nx + up.y * ny, side.z * nx + up.z * ny, (i / sides) * ((2 * Math.PI * R) / s), len / s)); } rows.push(row);
    });
    for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < sides; i++) { this.face(q, rows[k][i], rows[k + 1][i], rows[k + 1][i + 1]); this.face(q, rows[k][i], rows[k + 1][i + 1], rows[k][i + 1]); }
    if (o.caps !== false) for (const k of [0, rows.length - 1]) { const P = V[k], D = (k ? a.subVectors(P, V[k - 1]) : a.subVectors(P, V[1])).normalize().clone(), m = this.vertex(q, P.x, P.y, P.z, D.x, D.y, D.z, 0, 0), ring = rows[k].map((i) => { const j = q.p.length / 3; for (let x = 0; x < 3; x++) { q.p.push(q.p[i * 3 + x]); } q.n.push(q.n[m * 3], q.n[m * 3 + 1], q.n[m * 3 + 2]); q.t.push(0, 0); return j; }); for (let i = 0; i < sides; i++) if (k) this.face(q, m, ring[i], ring[i + 1]); else this.face(q, m, ring[i + 1], ring[i]); }
  }
  /** Curved skin over a grid, smooth. `hide` leaves cells out (windows); `inside` turns it round. */
  skin(mat: string | ((i: number, j: number) => string), nu: number, nv: number, f: (u: number, v: number) => P3, o: { uv?: (u: number, v: number, p: P3) => P2; hide?: (i: number, j: number) => boolean; inside?: boolean; us?: readonly number[]; vs?: readonly number[] } = {}): void {
    const U = (i: number) => (o.us ? o.us[i] : i / nu), W = (j: number) => (o.vs ? o.vs[j] : j / nv), P: Vector3[][] = [], N: Vector3[][] = [];
    for (let i = 0; i <= nu; i++) { P.push([]); N.push([]); for (let j = 0; j <= nv; j++) { P[i].push(new Vector3(...f(U(i), W(j)))); N[i].push(new Vector3()); } }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = P[i][j], r = P[i + 1][j], s = P[i + 1][j + 1], t = P[i][j + 1]; a.subVectors(s, p); b.subVectors(t, r); c.crossVectors(a, b); for (const [x, y] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) N[x][y].add(c); }
    // Closed skins share the normals along their seam.
    for (let i = 0; i <= nu; i++) if (P[i][0].distanceTo(P[i][nv]) < 1e-5) { c.addVectors(N[i][0], N[i][nv]); N[i][0].copy(c); N[i][nv].copy(c); } for (let j = 0; j <= nv; j++) if (P[0][j].distanceTo(P[nu][j]) < 1e-5) { c.addVectors(N[0][j], N[nu][j]); N[0][j].copy(c); N[nu][j].copy(c); }
    const ids = new Map<string, number[]>(), s = o.inside ? -1 : 1;
    const id = (k: string, i: number, j: number): number => { let l = ids.get(k); if (!l) ids.set(k, (l = [])); const e = i * (nv + 1) + j; if (l[e] === undefined) { const p = P[i][j], n = N[i][j], L = n.length() || 1, z = this.size[k] ?? 1, t = o.uv ? o.uv(U(i), W(j), [p.x, p.y, p.z]) : Math.abs(n.x) > Math.abs(n.y) ? [p.z / z, -p.y / z] : [p.x / z, p.z / z]; l[e] = this.vertex(this.part(k), p.x, p.y, p.z, (s * n.x) / L, (s * n.y) / L, (s * n.z) / L, t[0], t[1]); } return l[e]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (o.hide?.(i, j)) continue; const k = typeof mat === 'string' ? mat : mat(i, j), q = this.part(k), p = id(k, i, j), r = id(k, i + 1, j), t = id(k, i + 1, j + 1), w = id(k, i, j + 1); if (P[i][j].distanceTo(P[i + 1][j]) > 1e-6) { if (o.inside) this.face(q, p, t, r); else this.face(q, p, r, t); } if (P[i][j + 1].distanceTo(P[i + 1][j + 1]) > 1e-6) { if (o.inside) this.face(q, p, w, t); else this.face(q, p, t, w); } }
  }
  /** A plate cut to an outline with openings, then bent into place by `map`. Outline and openings in its own flat metres. */
  sheet(mat: string, outline: readonly P2[], holes: readonly (readonly P2[])[], map: (x: number, y: number) => P3, o: { uv?: (x: number, y: number) => P2; inside?: boolean } = {}): void {
    const V = (l: readonly P2[], want: boolean) => { const v = l.map((p) => new Vector2(p[0], p[1])); return ShapeUtils.isClockWise(v) === want ? v : v.reverse(); }, A = V(outline, false), H = holes.map((h) => V(h, true)), all = [...A, ...H.flat()], q = this.part(mat), s = this.size[mat] ?? 1, g = 1e-3, k = o.inside ? -1 : 1;
    const id = all.map((v) => { const p = map(v.x, v.y), e = map(v.x + g, v.y), f = map(v.x, v.y + g); a.set(e[0] - p[0], e[1] - p[1], e[2] - p[2]); b.set(f[0] - p[0], f[1] - p[1], f[2] - p[2]); c.crossVectors(a, b).normalize().multiplyScalar(k); const t = o.uv ? o.uv(v.x, v.y) : ([v.x / s, -v.y / s] as P2); return this.vertex(q, p[0], p[1], p[2], c.x, c.y, c.z, t[0], t[1]); });
    for (const [x, y, z] of ShapeUtils.triangulateShape(A, H)) if (o.inside) this.face(q, id[x], id[z], id[y]); else this.face(q, id[x], id[y], id[z]);
  }
  /** Strip between two bent outlines: the thickness of a window frame. */
  rim(mat: string, outline: readonly P2[], from: (x: number, y: number) => P3, to: (x: number, y: number) => P3, inside = true): void { for (let i = 0; i < outline.length; i++) { const p = outline[i], q = outline[(i + 1) % outline.length], l = [from(...p), from(...q), to(...q), to(...p)]; this.poly(mat, inside ? l : l.reverse()); } }

  /** One mesh per material. */
  build(mats: Record<string, Material>, each?: (m: Mesh, key: string) => void): Group {
    const g = new Group();
    for (const [k, q] of this.parts) {
      if (!q.i.length) continue; if (!mats[k]) throw new Error(`flight-kit: no material "${k}"`);
      const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(q.p, 3)); geo.setAttribute('normal', new Float32BufferAttribute(q.n, 3)); geo.setAttribute('uv', new Float32BufferAttribute(q.t, 2)); geo.setIndex(new Uint32BufferAttribute(q.i, 1));
      const m = new Mesh(geo, mats[k]); m.name = k; m.userData.solid = false; each?.(m, k); g.add(m);
    }
    return g;
  }
}
const mid = (p: number[], q: number[]): number[] => { const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
/** A side window. Where the post of the windscreen slopes across its front corner, the window follows the post: cut out as a rectangle it would run over the edge of the wall. */
export function sideWindow(w: { z0: number; z1: number; y0: number; y1: number }, foot: { z: number; y: number }, head: { z: number; y: number }): P2[] {
  const dz = head.z - foot.z, dy = head.y - foot.y, l = Math.hypot(dz, dy), gap = 0.075, z = foot.z + (dy / l) * gap, y = foot.y - (dz / l) * gap, side = z + ((w.y1 - y) * dz) / dy, low = y + ((w.z0 - z) * dy) / dz;
  if (side <= w.z0 + 0.02) return rounded(w.z0, w.y0, w.z1, w.y1, 0.055);
  const corners: P2[] = low > w.y0 + 0.06 ? [[w.z0, w.y0], [w.z1, w.y0], [w.z1, w.y1], [side, w.y1], [w.z0, low]] : [[z + ((w.y0 - y) * dz) / dy, w.y0], [w.z1, w.y0], [w.z1, w.y1], [side, w.y1]], out: P2[] = [];
  corners.forEach((c, i) => { const a = corners[(i + corners.length - 1) % corners.length], b = corners[(i + 1) % corners.length], la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]), r = Math.min(0.055, la * 0.4, lb * 0.4), p: P2 = [c[0] + ((a[0] - c[0]) / la) * r, c[1] + ((a[1] - c[1]) / la) * r], q: P2 = [c[0] + ((b[0] - c[0]) / lb) * r, c[1] + ((b[1] - c[1]) / lb) * r]; for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * p[0] + 2 * u * t * c[0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[1] + t * t * q[1]]); } });
  return out;
}
/** An outline with points at least every `step` metres: a sheet laid over a round body touches it only where it has points. */
export function fine(outline: readonly P2[], step = 0.1): P2[] { return outline.flatMap((p, i) => { const q = outline[(i + 1) % outline.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step)); return Array.from({ length: n }, (_, k): P2 => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); }); }
/** Rectangle with round corners, for windows. */
export function rounded(x0: number, y0: number, x1: number, y1: number, r: number, n = 5): P2[] { const out: P2[] = []; for (const [x, y, s] of [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]]) for (let i = 0; i <= n; i++) { const t = ((s + i / n) * Math.PI) / 2; out.push([x + Math.cos(t) * r, y + Math.sin(t) * r]); } return out; }
export const move = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 => { const m = new Matrix4(), r = new Matrix4(); if (ry) m.makeRotationY(ry); if (rx) m.multiply(r.makeRotationX(rx)); if (rz) m.multiply(r.makeRotationZ(rz)); m.setPosition(x, y, z); return m; };
