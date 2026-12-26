import { type Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import { playersOf } from '../../core/seats.ts';

/** West, north, east, south edge. */
export type Area4 = readonly [number, number, number, number];
/** The part of a land that this module asks about. */
interface Lie { readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number; y(x: number, z: number): number }

/** What stands or lies on the ground already, seen from above, as metres from any place to the nearest of it. */
export class Cover {
  private readonly x0: number; private readonly z0: number; private readonly cell: number; private readonly nx: number; private readonly nz: number;
  /** While things are put in: bit 0 covered, bit 1 by the thing at hand, bit 2 open to the outside. Afterwards: thirds of a cell to the nearest covered one. */
  private readonly map: Uint8Array;
  constructor(a: Area4, finest = 0.2) {
    const m = 8, w = a[2] - a[0] + 2 * m, d = a[3] - a[1] + 2 * m; this.cell = Math.max(finest, Math.max(w, d) / 1600); this.x0 = a[0] - m; this.z0 = a[1] - m;
    this.nx = Math.ceil(w / this.cell) + 1; this.nz = Math.ceil(d / this.cell) + 1; this.map = new Uint8Array(this.nx * this.nz);
  }
  box(x0: number, z0: number, x1: number, z1: number): void {
    const c = this.cell, i0 = Math.max(0, Math.floor((x0 - this.x0) / c)), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / c)), j0 = Math.max(0, Math.floor((z0 - this.z0) / c)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / c));
    for (let j = j0; j <= j1; j++) if (i1 >= i0) this.map.fill(1, j * this.nx + i0, j * this.nx + i1 + 1);
  }
  /** Every cell a triangle touches: row by row between its leftmost and rightmost point there. */
  private tri(t: readonly number[], bits: number): void {
    const c = this.cell, X = [t[0], t[2], t[4]].map((v) => (v - this.x0) / c), Z = [t[1], t[3], t[5]].map((v) => (v - this.z0) / c), j0 = Math.max(0, Math.floor(Math.min(...Z))), j1 = Math.min(this.nz - 1, Math.floor(Math.max(...Z)));
    for (let j = j0; j <= j1; j++) {
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const ax = X[k], az = Z[k], bx = X[(k + 1) % 3], bz = Z[(k + 1) % 3]; if (Math.max(az, bz) < j || Math.min(az, bz) > j + 1) continue;
        const at = (z: number) => (Math.abs(bz - az) < 1e-9 ? ax : ax + ((bx - ax) * (Math.max(j, Math.min(j + 1, z)) - az)) / (bz - az)), p = at(az), q = Math.abs(bz - az) < 1e-9 ? bx : at(bz); lo = Math.min(lo, p, q); hi = Math.max(hi, p, q);
      }
      for (let i = Math.max(0, Math.floor(lo)); i <= Math.min(this.nx - 1, Math.floor(hi)); i++) this.map[j * this.nx + i] |= bits;
    }
  }
  /** The triangles of something solid, those that do not lie under the land. `hollow`: whatever its walls close in is covered as well. */
  mesh(pos: ArrayLike<number>, to: Matrix4, land: (x: number, z: number) => number, hollow: boolean): void {
    const e = to.elements, bits = hollow ? 3 : 1; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let p = 0; p + 9 <= pos.length; p += 9) {
      const t: number[] = []; let y = 0; for (let k = 0; k < 9; k += 3) { const a = pos[p + k], b = pos[p + k + 1], c = pos[p + k + 2]; t.push(e[0] * a + e[4] * b + e[8] * c + e[12], e[2] * a + e[6] * b + e[10] * c + e[14]); y += (e[1] * a + e[5] * b + e[9] * c + e[13]) / 3; }
      if (y < land((t[0] + t[2] + t[4]) / 3, (t[1] + t[3] + t[5]) / 3) - 0.3) continue;
      this.tri(t, bits); x0 = Math.min(x0, t[0], t[2], t[4]); x1 = Math.max(x1, t[0], t[2], t[4]); z0 = Math.min(z0, t[1], t[3], t[5]); z1 = Math.max(z1, t[1], t[3], t[5]);
    }
    if (!hollow || x1 < x0) return;
    // From outside inwards, as far as the walls of this one thing let it through.
    const c = this.cell, n = this.nx, M = this.map, i0 = Math.max(0, Math.floor((x0 - this.x0) / c) - 1), i1 = Math.min(n - 1, Math.floor((x1 - this.x0) / c) + 1), j0 = Math.max(0, Math.floor((z0 - this.z0) / c) - 1), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / c) + 1), todo: number[] = [];
    const see = (i: number, j: number) => { if (i < i0 || i > i1 || j < j0 || j > j1) return; const k = j * n + i; if (M[k] & 6) return; M[k] |= 4; todo.push(k); };
    for (let i = i0; i <= i1; i++) { see(i, j0); see(i, j1); } for (let j = j0; j <= j1; j++) { see(i0, j); see(i1, j); }
    while (todo.length) { const k = todo.pop()!, i = k % n, j = (k - i) / n; see(i - 1, j); see(i + 1, j); see(i, j - 1); see(i, j + 1); }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * n + i; M[k] = M[k] & 4 ? M[k] & 1 : 1; }
  }
  /** Everything is in: works out the distances. */
  settle(): this {
    const M = this.map, n = this.nx, m = this.nz, low = (k: number, q: number, by: number) => { if (M[q] + by < M[k]) M[k] = M[q] + by; };
    for (let k = 0; k < M.length; k++) M[k] = M[k] & 1 ? 0 : 255;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (!M[k]) continue; if (i) low(k, k - 1, 3); if (j) { low(k, k - n, 3); if (i) low(k, k - n - 1, 4); if (i < n - 1) low(k, k - n + 1, 4); } }
    for (let j = m - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; if (!M[k]) continue; if (i < n - 1) low(k, k + 1, 3); if (j < m - 1) { low(k, k + n, 3); if (i < n - 1) low(k, k + n + 1, 4); if (i) low(k, k + n - 1, 4); } }
    return this;
  }
  /** Is anything nearer than `room` metres? */
  within(x: number, z: number, room: number): boolean {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i >= 0 && j >= 0 && i < this.nx && j < this.nz && (this.map[j * this.nx + i] / 3 - 0.5) * this.cell < room;
  }
}

/**
 * What a game has put on a land so far: nothing may grow through it. Things wider than a car are looked at as they are, not as the box
 * round them: a road that runs across a wood takes its own width of it, and what a house or a fence closes in stays free.
 */
export function occupied(g: Game, land: Lie): (x: number, z: number, room: number) => boolean {
  const X1 = land.x0 + (land.nx - 1) * land.cell, Z1 = land.z0 + (land.nz - 1) * land.cell, list: { a: Area4; s?: any }[] = [], made = (g as any).made as Map<string, any> | undefined, p = new Vector3();
  const add = (x0: number, z0: number, x1: number, z1: number, s?: any) => { if (x1 > land.x0 && x0 < X1 && z1 > land.z0 && z0 < Z1) list.push({ a: [Math.max(x0, land.x0), Math.max(z0, land.z0), Math.min(x1, X1), Math.min(z1, Z1)], s }); }, at = (o: { x: number; z: number }, r: number) => add(o.x - r, o.z - r, o.x + r, o.z + r);
  // The meadow round somebody's house is one wide sheet: its box says nothing about where the yard is. Ground.covered() knows that exactly.
  const lands = ((g.world as any).claims ?? []) as { owner: Object3D }[], claimed = (o: Object3D | null): boolean => { for (; o; o = o.parent) if (lands.some((c) => c.owner === o)) return true; return false; };
  for (const s of ((g.world as any).solids ?? []) as { owner: Object3D; mesh: any; box: { min: Vector3; max: Vector3 } }[]) {
    if (typeof s.mesh.height === 'function') continue; // somebody's land
    const { min, max } = s.box, least = Math.min(max.x - min.x, max.z - min.z); if (least > 40 && claimed(s.owner)) continue;
    add(min.x, min.z, max.x, max.z, least > 3 ? s : undefined);
  }
  for (const o of g.scene.children) if (!(o as any).isLight && o.name !== 'far') { o.getWorldPosition(p); if (p.lengthSq() > 1e-6) at(p, 0.25); }
  for (const p of playersOf(g)) at(p.position, 0.9);
  for (const v of made?.get('vehicles')?.all ?? []) at(v.position, 2.4);
  for (const v of made?.get('people')?.all ?? []) at(v.position, 0.6);
  if (!list.length) return () => false;
  const c = new Cover(list.reduce<Area4>((q, { a }) => [Math.min(q[0], a[0]), Math.min(q[1], a[1]), Math.max(q[2], a[2]), Math.max(q[3], a[3])], [Infinity, Infinity, -Infinity, -Infinity])), y = (x: number, z: number) => land.y(x, z);
  for (const { a, s } of list) if (s) c.mesh(s.mesh.pos, s.toWorld, y, Math.max(s.box.max.x - s.box.min.x, s.box.max.z - s.box.min.z) < 45); else c.box(...a);
  c.settle(); return (x, z, room) => c.within(x, z, room);
}
