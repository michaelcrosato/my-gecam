import { type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Surface } from '../../contract.ts';
import { type RawHit, TriMesh } from '../../world/trimesh.ts';

/** The ground is asked in squares of CELL metres, SIDE of them each way, and in quarters of them where one ground meets another or a step. */
export const CELL = 0.25, SIDE = 80, FINE = CELL / 2, WIDE = SIDE * 2;
/** A sheet that a game has laid somewhere without making it solid. */
interface Sheet { object: Object3D; surface: Surface; mesh: TriMesh; inv: Matrix4; x0: number; x1: number; z0: number; z1: number }
export const first = (m: Mesh): Material | undefined => (Array.isArray(m.material) ? m.material[0] : m.material);
const from = new Vector3(), p = new Vector3(), q = new Vector3(), DOWN = new Vector3(0, -1, 0), UP = new Vector3(0, 1, 0), PAVED = new Set<Surface>(['asphalt', 'concrete']), NOBODY = { people: false, vehicles: false }, HIT: RawHit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** What the ground round the lens is, everywhere within ten metres: learned with rays, a few in every picture, all at once after a cut. */
export class Underfoot {
  /** Height, kind (1.. as `kind` says, 0 none, -1 not known yet) and slope of every quarter, by its place in the world modulo WIDE. */
  readonly map = new Float32Array(WIDE * WIDE * 4);
  /** The square under the lens. */
  at: [number, number] = [1 << 29, 1 << 29];
  private g: Game; private kind: (surface: Surface, object: Object3D | null, x: number, y: number, z: number) => number; private known: (s: Surface) => boolean;
  private is = new Int32Array(SIDE * SIDE * 2).fill(1 << 30); private seen = new Int32Array(SIDE * SIDE).fill(-1); private fine = new Int32Array(SIDE * SIDE).fill(-1);
  private order: Int16Array; private next = 0; private then = 0; private turn = 0; private high = 1e9; private version = -1;
  constructor(g: Game, known: (s: Surface) => boolean, kind: Underfoot['kind']) {
    this.g = g; this.known = known; this.kind = kind; const far = (i: number) => Math.hypot((i % SIDE) - SIDE / 2 + 0.5, Math.floor(i / SIDE) - SIDE / 2 + 0.5);
    const by = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter((i) => far(i) * CELL < 10).sort((a, b) => far(a) - far(b)); this.order = new Int16Array(by.flatMap((i) => [(i % SIDE) - SIDE / 2, Math.floor(i / SIDE) - SIDE / 2]));
  }
  /** The square that is number `i` from the lens outwards. */
  private slot(i: number): [ix: number, iz: number, k: number] { const ix = this.at[0] + this.order[i * 2], iz = this.at[1] + this.order[i * 2 + 1]; return [ix, iz, wrap(iz, SIDE) * SIDE + wrap(ix, SIDE)]; }
  /** Goes along with the lens. True when something has been learned. */
  follow(eye: Vector3, cut: boolean): boolean {
    const w = this.g.world as any, cx = Math.floor(eye.x / CELL), cz = Math.floor(eye.z / CELL), n = this.order.length / 2, { is, seen } = this; if (Math.abs(eye.y - this.high) > 1.1) { this.high = eye.y; this.version = -2; }
    if (cx !== this.at[0] || cz !== this.at[1] || w.version !== this.version) { if (w.version !== this.version) this.turn++; this.at = [cx, cz]; this.version = w.version; this.next = this.then = 0; } if (this.then >= n) return false;
    let left = cut ? 2600 : 40, news = false; for (; this.next < n && left > 0; this.next++) { const [ix, iz, k] = this.slot(this.next), mine = is[k * 2] === ix && is[k * 2 + 1] === iz; if (mine && seen[k] === this.turn) continue; is[k * 2] = ix; is[k * 2 + 1] = iz; seen[k] = this.turn; this.fine[k] = -1; this.learn(ix, iz); left--; news = true; }
    if (this.next < n && news) for (let i = this.next; i < n; i++) { const [ix, iz, k] = this.slot(i); if (is[k * 2] !== ix || is[k * 2 + 1] !== iz) this.write(ix, iz, null); } // what lay there belongs to another place
    if (this.next >= n || cut) { left = cut ? 700 : left; const upTo = Math.min(n, cut ? this.next : n); for (; this.then < upTo && left > 0; this.then++) { const [ix, iz, k] = this.slot(this.then); if (this.fine[k] === this.turn) continue; this.fine[k] = this.turn; if (this.border(ix, iz, k)) { for (let j = 0; j < 4; j++) this.quarter(ix, iz, j & 1, j >> 1); left -= 4; news = true; } } if (cut) this.then = 0; }
    return news;
  }
  private quarter(ix: number, iz: number, a: number, b: number): void { const s = this.look((ix * 2 + a + 0.5) * FINE, (iz * 2 + b + 0.5) * FINE), o = (wrap(iz * 2 + b, WIDE) * WIDE + wrap(ix * 2 + a, WIDE)) * 4; this.map.set(s, o); }
  private learn(ix: number, iz: number): void { this.write(ix, iz, this.look((ix + 0.5) * CELL, (iz + 0.5) * CELL)); }
  private write(ix: number, iz: number, s: readonly number[] | null): void {
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const o = (wrap(iz * 2 + b, WIDE) * WIDE + wrap(ix * 2 + a, WIDE)) * 4, M = this.map; if (!s) { M[o + 1] = -1; continue; } const up = Math.sqrt(Math.max(0.3, 1 - s[2] * s[2] - s[3] * s[3])); M[o] = s[0] - ((s[2] * (a - 0.5) + s[3] * (b - 0.5)) * FINE) / up; M[o + 1] = s[1]; M[o + 2] = s[2]; M[o + 3] = s[3]; }
  }
  /** Does another ground begin here, or a step? */
  private border(ix: number, iz: number, k: number): boolean {
    const M = this.map, at = (x: number, z: number) => (wrap(z * 2, WIDE) * WIDE + wrap(x * 2, WIDE)) * 4, o = at(ix, iz), up = Math.sqrt(Math.max(0.3, 1 - M[o + 2] ** 2 - M[o + 3] ** 2)); void k;
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const e = at(ix + x, iz + z); if (M[e + 1] < 0) continue; if (M[e + 1] !== M[o + 1]) return true; if (M[o + 1] > 0 && Math.abs(M[e] - (M[o] - ((M[o + 2] * x + M[o + 3] * z) * CELL) / up)) > 0.035) return true; } return false;
  }
  private readonly out: [number, number, number, number] = [0, 0, 0, 0];
  /** What is there: the highest thing below the lens, and on it a sheet that a game has laid there without making it solid. */
  private look(x: number, z: number): readonly number[] {
    const w = this.g.world as any, h = w.ray(from.set(x, this.high + 0.3, z), DOWN, 60, NOBODY), s = this.out; s[0] = s[1] = s[2] = s[3] = 0; if (!h) return s; s[0] = h.point.y; if (h.normal.y < 0.7 || (PAVED.has(h.surface) && w.ray(from.set(x, h.point.y + 0.1, z), UP, 9, NOBODY))) return s; // the floor of a room is no pavement
    let y = h.point.y as number, kind = this.kind(h.surface, h.object, x, y, z); s[2] = h.normal.x; s[3] = h.normal.z;
    for (const f of this.sheets()) { if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue; p.set(x, y + 0.3, z).applyMatrix4(f.inv); q.set(x, y - 0.06, z).applyMatrix4(f.inv).sub(p); const l = q.length(); if (!f.mesh.ray(p.x, p.y, p.z, q.x / l, q.y / l, q.z / l, l, HIT)) continue; y += 0.3 - (HIT.t / l) * 0.36; kind = this.kind(f.surface, f.object, x, y, z); s[2] = s[3] = 0; }
    s[0] = y; s[1] = kind; return s;
  }
  private flats: Sheet[] | null = null; private flatsFor = -1; private flatsAt = -9;
  private sheets(): Sheet[] {
    const list = (this.g.world as any).flats as { object: Object3D; surface?: Surface }[]; if (this.flats && (this.flatsFor === list.length || Math.abs(this.g.time - this.flatsAt) < 1)) return this.flats; this.flatsFor = list.length; this.flatsAt = this.g.time; const out: Sheet[] = (this.flats = []);
    for (const { object, surface } of list) object.traverse((c) => { const m = c as Mesh, mat = first(m); if (!m.isMesh || (m as any).isInstancedMesh || mat?.transparent) return; const s = surface ?? (mat?.userData.ground as Surface | undefined); if (!s || !this.known(s)) return; m.updateWorldMatrix(true, false); const mesh = TriMesh.of(m.geometry), b = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!), t = b.clone().applyMatrix4(m.matrixWorld); if (t.max.y - t.min.y > 1.5) return; out.push({ object: m, surface: s, mesh, inv: new Matrix4().copy(m.matrixWorld).invert(), x0: t.min.x, x1: t.max.x, z0: t.min.z, z1: t.max.z }); });
    return out;
  }
}
