import type { Object3D } from 'three/webgpu';
import { Matrix4, Vector3 } from 'three/webgpu';
import { type Cloud, WORDS } from '../../engine/src/render/blob.ts';
import { blobAt } from '../../engine/src/people/blobs.ts';
import { DISPLAY, runs } from '../../engine/src/ui/rom.ts';

/**
 * Pictures of people without a graphics card and without a browser: the soft spots they are made of, drawn as small discs by the processor, a tenth of a second for a whole strip. Not how a game looks; but where every hand and foot is, from any
 * side, as often as one likes. `./gecam look <movement>` falls back to it, and whoever makes movements works with it.
 */
interface Dots { n: number; p: Float32Array; c: Float32Array; m: Float32Array; j: Uint8Array; w: Float32Array; r: Float32Array }
const clouds = new WeakMap<Cloud, Dots>(), linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), shown = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
/** The second level of a body, ten thousand spots, in plain numbers. */
function dotsOf(c: Cloud): Dots {
  let d = clouds.get(c); if (d) return d; const from = c.n[0]!, n = c.n[1]!; d = { n, p: new Float32Array(n * 3), c: new Float32Array(n * 3), m: new Float32Array(n * 3), j: new Uint8Array(n * 4), w: new Float32Array(n * 4), r: new Float32Array(n) };
  for (let i = 0; i < n; i++) { const b = blobAt(c, from + i); d.p.set(b.place, i * 3); d.c.set(b.color.map(linear), i * 3); d.m.set(b.normal, i * 3); d.j.set(b.joints, i * 4); d.w.set(b.weights, i * 4); d.r[i] = b.alpha < 0.15 ? 0 : Math.min(0.03, Math.sqrt(Math.max(b.shape[0]!, b.shape[3]!, b.shape[5]!)) * 1.5); }
  clouds.set(c, d); return d;
}
void WORDS;
export class Film {
  readonly w: number; readonly h: number; readonly rgb: Float32Array; readonly z: Float32Array; private readonly view = new Matrix4(); private f = 1; private readonly eye = new Vector3(); private ox = 0; private oy = 0; private cw: number; private ch: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; this.cw = w; this.ch = h; this.rgb = new Float32Array(w * h * 3).fill(0.5); this.z = new Float32Array(w * h).fill(1e9); }
  /** Draws into a part of the sheet from now on, seen from `eye`, `fov` degrees high. */
  frame(x: number, y: number, w: number, h: number, eye: Vector3, look: Vector3, fov: number): void {
    this.ox = x; this.oy = y; this.cw = w; this.ch = h; this.eye.copy(eye); this.view.lookAt(eye, look, new Vector3(0, 1, 0)).setPosition(eye).invert(); this.f = h / 2 / Math.tan((fov * Math.PI) / 360);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = ((y + j) * this.w + x + i) * 3, sky = 0.62 - (j / h) * 0.2; this.rgb[o] = this.rgb[o + 1] = this.rgb[o + 2] = sky; this.z[(y + j) * this.w + x + i] = 1e9; }
  }
  private put(x: number, y: number, z: number, r: number, g: number, b: number): void { const o = (this.oy + y) * this.w + this.ox + x; if (z >= this.z[o]!) return; this.z[o] = z; this.rgb[o * 3] = r; this.rgb[o * 3 + 1] = g; this.rgb[o * 3 + 2] = b; }
  /** The floor at a height, with lines every half metre: whatever slides is seen against them. */
  floor(y = 0): void {
    const e = this.view.clone().invert().elements; for (let j = 0; j < this.ch; j++) for (let i = 0; i < this.cw; i++) { const dx = (i + 0.5 - this.cw / 2) / this.f, dy = -(j + 0.5 - this.ch / 2) / this.f, x = e[0]! * dx + e[4]! * dy - e[8]!, v = e[1]! * dx + e[5]! * dy - e[9]!, z = e[2]! * dx + e[6]! * dy - e[10]!; if (v > -1e-4) continue; const t = (y - this.eye.y) / v; if (t > 40) continue; const X = this.eye.x + x * t, Z = this.eye.z + z * t, px = t / this.f, line = Math.min(Math.abs(X * 2 - Math.round(X * 2)), Math.abs(Z * 2 - Math.round(Z * 2))) / 2 < Math.max(0.006, px * 0.6) ? 0.24 : 0.34; this.put(i, j, t, line, line, line); }
  }
  person(p: any): void {
    const b = p.body, M = b.blobs; if (!p.object.visible) return; if (!M) return this.creature(b); const d = dotsOf(M.cloud), now = M.now as Float32Array, W = new Matrix4().multiplyMatrices(this.view, new Matrix4().multiplyMatrices(p.object.matrixWorld, new Matrix4().makeScale(...(b.scale as [number, number, number])))).elements, V = p.object.matrixWorld.elements, f = this.f;
    for (let i = 0; i < d.n; i++) {
      const rad = d.r[i]!; if (!rad) continue; let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0; const px = d.p[i * 3]!, py = d.p[i * 3 + 1]!, pz = d.p[i * 3 + 2]!, mx = d.m[i * 3]!, my = d.m[i * 3 + 1]!, mz = d.m[i * 3 + 2]!;
      for (let k = 0; k < 4; k++) { const w = d.w[i * 4 + k]!; if (!w) continue; const o = d.j[i * 4 + k]! * 16; x += w * (now[o]! * px + now[o + 4]! * py + now[o + 8]! * pz + now[o + 12]!); y += w * (now[o + 1]! * px + now[o + 5]! * py + now[o + 9]! * pz + now[o + 13]!); z += w * (now[o + 2]! * px + now[o + 6]! * py + now[o + 10]! * pz + now[o + 14]!); nx += w * (now[o]! * mx + now[o + 4]! * my + now[o + 8]! * mz); ny += w * (now[o + 1]! * mx + now[o + 5]! * my + now[o + 9]! * mz); nz += w * (now[o + 2]! * mx + now[o + 6]! * my + now[o + 10]! * mz); }
      const cz = -(W[2]! * x + W[6]! * y + W[10]! * z + W[14]!); if (cz < 0.1) continue; const cx = W[0]! * x + W[4]! * y + W[8]! * z + W[12]!, cy = W[1]! * x + W[5]! * y + W[9]! * z + W[13]!, sx = this.cw / 2 + (cx / cz) * f, sy = this.ch / 2 - (cy / cz) * f, r = Math.max(0.75, (rad * f) / cz);
      const wx = V[0]! * nx + V[8]! * nz, wz = V[2]! * nx + V[10]! * nz, light = 0.55 + 0.75 * Math.max(0, wx * 0.45 + ny * 0.72 + wz * 0.53) + 0.2 * ny, R = d.c[i * 3]! * light, G = d.c[i * 3 + 1]! * light, B = d.c[i * 3 + 2]! * light, x0 = Math.max(0, Math.ceil(sx - r)), x1 = Math.min(this.cw - 1, Math.floor(sx + r)), y0 = Math.max(0, Math.ceil(sy - r)), y1 = Math.min(this.ch - 1, Math.floor(sy + r));
      for (let v = y0; v <= y1; v++) for (let u = x0; u <= x1; u++) if ((u - sx) ** 2 + (v - sy) ** 2 <= r * r) this.put(u, v, cz, R, G, B);
    }
  }
  /** Somebody who is made of triangles and not of soft spots: creatures. */
  private creature(b: any): void {
    const now = b.skeleton?.now as Float32Array | undefined; if (!now) return; const v = new Vector3(), t = new Vector3(), m = new Matrix4(), A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3(), a = new Vector3(), c = new Vector3(), W = new Matrix4().multiplyMatrices(this.view, b.root.children[0].matrixWorld);
    for (const mesh of b.meshes ?? []) {
      const g = mesh.geometry.attributes, I = mesh.geometry.index; if (!g.skinIndex || !g.position) continue; const P = new Float32Array(g.position.count * 3), mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, col = { r: 0.16, g: 0.11, b: 0.075 }; void mat;
      for (let i = 0; i < g.position.count; i++) { v.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k); if (w) v.addScaledVector(t.fromBufferAttribute(g.position, i).applyMatrix4(m.fromArray(now, g.skinIndex.getComponent(i, k) * 16)), w); } v.applyMatrix4(W).toArray(P, i * 3); }
      const N = I ? I.count : g.position.count; for (let q = 0; q < N; q += 3) { A.fromArray(P, (I ? I.getX(q) : q) * 3); B.fromArray(P, (I ? I.getX(q + 1) : q + 1) * 3); C.fromArray(P, (I ? I.getX(q + 2) : q + 2) * 3); if (A.z > -0.05 || B.z > -0.05 || C.z > -0.05) continue; n.crossVectors(a.subVectors(B, A), c.subVectors(C, A)).normalize(); this.tri(A, B, C, 0.5 + 1.1 * Math.abs(n.z * 0.6 + n.y * 0.6 + n.x * 0.25), col); }
    }
  }
  /** Everything solid below an object, in its own plain colours. */
  mesh(o: Object3D): void {
    const A = new Vector3(), B = new Vector3(), C = new Vector3(), a = new Vector3(), b = new Vector3(), n = new Vector3(), M = new Matrix4(), own = new Matrix4(); o.updateWorldMatrix(true, true);
    o.traverseVisible((m: any) => { if (!m.isMesh || m.isSkinnedMesh || !m.geometry.attributes.position) return; const many = m.isInstancedMesh ? Math.min(m.count, 400) : 1; for (let one = 0; one < many; one++) { M.multiplyMatrices(this.view, m.matrixWorld); if (m.isInstancedMesh) { m.getMatrixAt(one, own); M.multiply(own); } const P = m.geometry.attributes.position, I = m.geometry.index, mat = Array.isArray(m.material) ? m.material[0] : m.material, col = mat?.color ?? { r: 0.5, g: 0.5, b: 0.5 }, N = I ? I.count : P.count; for (let t = 0; t < N; t += 3) {
      const i = I ? I.getX(t) : t, j = I ? I.getX(t + 1) : t + 1, k = I ? I.getX(t + 2) : t + 2; A.fromBufferAttribute(P, i).applyMatrix4(M); B.fromBufferAttribute(P, j).applyMatrix4(M); C.fromBufferAttribute(P, k).applyMatrix4(M); if (A.z > -0.05 || B.z > -0.05 || C.z > -0.05) continue; n.crossVectors(a.subVectors(B, A), b.subVectors(C, A)).normalize(); this.tri(A, B, C, 0.45 + 0.55 * Math.abs(n.z * 0.6 + n.y * 0.6 + n.x * 0.25), col); } } });
  }
  private tri(A: Vector3, B: Vector3, C: Vector3, s: number, col: { r: number; g: number; b: number }): void {
    const f = this.f, w = this.cw / 2, h = this.ch / 2, ax = w - (A.x / A.z) * f, ay = h + (A.y / A.z) * f, bx = w - (B.x / B.z) * f, by = h + (B.y / B.z) * f, cx = w - (C.x / C.z) * f, cy = h + (C.y / C.z) * f, D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-6) return; const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(this.cw - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(this.ch - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / D, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / D; if (u < 0 || v < 0 || u + v > 1) continue; const iz = (1 - u - v) / -A.z + u / -B.z + v / -C.z; this.put(x, y, 1 / iz, col.r * s, col.g * s, col.b * s); }
  }
  /** Letters of the machine's own set. */
  text(x: number, y: number, s: string, size = 1, c: readonly [number, number, number] = [1, 0.9, 0.2]): void { for (const r of runs(DISPLAY, s)) for (let k = 0; k < r.n * size; k++) for (let v = 0; v < size; v++) { const X = x + r.x * size + k, Y = y + r.y * size + v; if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue; const o = (Y * this.w + X) * 3; this.rgb.set(c, o); } }
  /** The same at half the size, four dots in one: edges are smooth then. */
  half(): Film { const w = this.w >> 1, h = this.h >> 1, f = new Film(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) { const o = (y * 2 * this.w + x * 2) * 3 + k, q = o + this.w * 3; f.rgb[(y * w + x) * 3 + k] = (this.rgb[o]! + this.rgb[o + 3]! + this.rgb[q]! + this.rgb[q + 3]!) / 4; } return f; }
  get rgba(): Buffer { const out = Buffer.alloc(this.w * this.h * 4, 255); for (let i = 0; i < this.w * this.h; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = shown(this.rgb[i * 3 + k]!); return out; }
}
