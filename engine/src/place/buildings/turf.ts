import { BufferAttribute, BufferGeometry, InstancedMesh, type Material, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { Random } from '../../core/random.ts';
import type { Look } from './look.ts';
import type { Season } from './outside.ts';

/** One square of lawn: its tufts are in no order, so any number of them can be shown. */
export interface Sod { mesh: InstancedMesh; full: number; at: Vector3; half: number; near: number; far: number }
const SIDE = 5, UP = new Vector3(0, 1, 0);

/** Cards standing (grass) or lying (leaves, flowers), each showing one cell of the lawn sheet. */
class Cards {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private c: number[] = []; private i: number[] = [];
  card(corners: readonly (readonly [number, number, number])[], cell: readonly [number, number, number, number], low: number, high: number, lean: readonly [number, number, number] = [0, 1, 0]): void {
    const k = this.p.length / 3, [x, y, w, h] = cell, l = Math.hypot(...lean);
    corners.forEach((q, j) => { this.p.push(...q); this.n.push(lean[0] / l, lean[1] / l, lean[2] / l); this.u.push((x + (j === 1 || j === 2 ? w - 2 : 2)) / 1024, 1 - (y + (j < 2 ? h - 1 : 1)) / 512); const s = j < 2 ? low : high; this.c.push(s, s, s); });
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  geometry(flip: boolean): BufferGeometry {
    const g = new BufferGeometry(), u = flip ? this.u.map((v, i) => (i % 2 ? 1 - v : v)) : this.u;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(u), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3)); g.setIndex(this.i);
    return g;
  }
}
/**
 * Tufts of mown grass within an arm's length: cards that lean over, drawn from above only. Upright ones would be black on
 * their shady side, for the sun is reckoned with the real face of a card.
 */
function grass(r: Random): Cards {
  const c = new Cards();
  for (let k = 0; k < 9; k++) {
    const a = r.range(0, 6.283), q = r.range(0, 6.283), d = 0.22 * Math.sqrt(r.next()), x = Math.cos(q) * d, z = Math.sin(q) * d, w = r.range(0.07, 0.105), l = r.range(0.07, 0.1), lean = r.range(0.7, 0.98), h = l * Math.cos(lean), o = l * Math.sin(lean), X = Math.cos(a) * w, Z = Math.sin(a) * w, DX = -Math.sin(a) * o, DZ = Math.cos(a) * o;
    c.card([[x + X, -0.004, z + Z], [x - X, -0.004, z - Z], [x - X + DX, h, z - Z + DZ], [x + X + DX, h, z + Z + DZ]], [r.int(0, 3) * 256, 0, 256, 192], 0.82, 1.02, [r.bell(0.14), 1, r.bell(0.14)]);
  }
  return c;
}
/** Things lying on the grass: fallen leaves or little flowers over a patch of two metres. */
function lying(r: Random, n: number, spread: number, cells: () => readonly [number, number, number, number], size: () => number, high: number): Cards {
  const c = new Cards();
  for (let k = 0; k < n; k++) { const q = r.range(0, 6.283), d = spread * Math.sqrt(r.next()), x = Math.cos(q) * d, z = Math.sin(q) * d, a = r.range(0, 6.283), s = size() / 2, y = high * r.range(0.35, 1), tx = r.bell(0.3), tz = r.bell(0.3), v = r.range(0.72, 1.05), at = (i: number, j: number) => { const X = (Math.cos(a) * i - Math.sin(a) * j) * s, Z = (Math.sin(a) * i + Math.cos(a) * j) * s; return [x + X, Math.max(0.004, y + X * tx + Z * tz), z + Z] as const; }; c.card([at(-1, 1), at(1, 1), at(1, -1), at(-1, -1)], cells(), v, v, [-tx, 1, -tz]); }
  return c;
}

/**
 * Real grass on a lawn, thick near the camera and thinning out towards 13 metres; beyond that the ground carries the picture.
 * `share` tells how much grows at a point (0 none, 1 thick); leaves gather round `trees`.
 */
export function sow(g: Game, look: Look, r: Random, o: { box: readonly [number, number, number, number]; y: (x: number, z: number) => number; share: (x: number, z: number) => number; season: Season; dry: number; trees?: readonly (readonly [number, number])[]; into: Object3D; thick?: number }): Sod[] {
  if (!look.has('sheet_lawn')) return [];
  const [X0, Z0, X1, Z1] = o.box, out: Sod[] = [], blades = look.blades(o.dry), flat = look.lawnThings(), flip = !!look.flat('sheet_lawn').color.flipY, shapes = Array.from({ length: 4 }, () => grass(r).geometry(!flip));
  const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3();
  const plant = (geometry: BufferGeometry, material: Material, x0: number, z0: number, size: number, n: number, near: number, far: number, put: () => readonly [number, number, number] | null) => {
    const im = new InstancedMesh(geometry, material, n);
    let k = 0;
    for (let i = 0; i < n; i++) { const a = put(); if (!a) continue; p.set(a[0], o.y(a[0], a[1]), a[1]); q.setFromAxisAngle(UP, r.range(0, 6.283)); s.set(a[2], a[2] * r.range(0.8, 1.15), a[2]); im.setMatrixAt(k++, m.compose(p, q, s)); }
    if (!k) return;
    im.count = k; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = 'lawn'; im.userData.rays = false; im.visible = false; o.into.add(im);
    out.push({ mesh: im, full: k, at: new Vector3(x0 + size / 2, o.y(x0 + size / 2, z0 + size / 2), z0 + size / 2), half: size / 2, near, far });
  };
  for (let z = Z0, c = 0; z < Z1 - 0.2; z += SIDE) for (let x = X0; x < X1 - 0.2; x += SIDE, c++) {
    const w = Math.min(SIDE, X1 - x), d = Math.min(SIDE, Z1 - z);
    plant(shapes[c % 4], blades, x, z, SIDE, Math.round(w * d * 32 * (o.thick ?? 1)), 3, 13, () => { const a = x + r.next() * w, b = z + r.next() * d, k = o.share(a, b); return r.next() < k ? [a, b, r.range(0.8, 1.15) * (0.75 + 0.3 * k)] : null; });
  }
  const free = () => { for (let i = 0; i < 8; i++) { const a = r.range(X0, X1), b = r.range(Z0, Z1); if (o.share(a, b) > 0.35) return [a, b] as const; } return null; }, area = (X1 - X0) * (Z1 - Z0), mid = Math.max(X1 - X0, Z1 - Z0);
  if (o.season === 'summer') {
    const flowers = [0, 1, 2].map((k) => lying(r, 5, 0.9, () => [(k * 4 + r.int(0, 3)) * 64, 448, 64, 64], () => r.range(0.026, 0.04), 0.075).geometry(!flip));
    for (const f of flowers) plant(f, flat, X0, Z0, mid, Math.min(260, Math.round(area * 0.07)), 9, 22, () => { const a = free(); return a && [a[0], a[1], 1]; });
  }
  const late = o.season === 'autumn', litter = Array.from({ length: 3 }, () => lying(r, 7, 0.8, () => { const k = late ? r.int(0, 15) : r.pick([8, 9, 10, 11, 12, 13, 0, 2]); return [(k % 8) * 128, 192 + (k >> 3) * 128, 128, 128]; }, () => r.range(0.055, 0.105), 0.05).geometry(!flip));
  for (const f of litter) plant(f, flat, X0, Z0, mid, Math.min(500, Math.round(area * (late ? 0.32 : o.season === 'winter' ? 0.12 : 0.035)) + (o.trees?.length ?? 0) * (late ? 22 : 5)), 12, 30, () => { const t = o.trees?.length && r.chance(0.65) ? r.pick(o.trees) : null, a = t ? ([t[0] + r.bell(2.1), t[1] + r.bell(2.1)] as const) : free(); return a && a[0] > X0 && a[0] < X1 && a[1] > Z0 && a[1] < Z1 && o.share(a[0], a[1]) > 0.2 ? [a[0], a[1], 1] : null; });
  return out;
}
/** Shows as much of every square as its distance from the camera asks for. */
export function mow(sods: readonly Sod[], eye: Vector3, local: Vector3): void {
  for (const { mesh, full, at, half, near, far } of sods) {
    local.copy(eye); mesh.parent!.worldToLocal(local);
    const d = Math.hypot(Math.max(0, Math.abs(local.x - at.x) - half), local.y - at.y, Math.max(0, Math.abs(local.z - at.z) - half)), k = Math.max(0, Math.min(1, (far - d) / (far - near))), n = Math.ceil(full * k * k);
    mesh.visible = n > 0;
    if (n) mesh.count = n;
  }
}
