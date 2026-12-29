import { type BufferGeometry, InstancedMesh, type Material, Matrix4, Mesh, Quaternion, Vector3 } from 'three/webgpu';
import type { Random } from '../../core/random.ts';
import type { Leaf, Look } from './look.ts';
import { extra, place, Soup } from './mesh.ts';
import type { Works } from './works.ts';

export type Plant = 'fir' | 'broad' | 'autumn' | 'bush' | 'fern' | 'grass' | 'dry';
interface Kind { leaf: string; tint: number; make: (r: Random, out: Soup, l: Leaf) => void }
const v = new Vector3(), n = new Vector3(), t = new Vector3(), b = new Vector3();

/** One card with leaves: middle, the way it grows, the way it faces. Its shading normal points away from the heart of the plant, so that crowns look round. `size` 1 is the size of the real twig. */
function card(out: Soup, l: Leaf, r: Random, at: Vector3, grow: Vector3, heart: Vector3, size: number, shade: number, tiles: readonly number[] = [0, 1, 2, 3]): void {
  const k = l.tiles[r.pick(tiles)], [u0, v0, u1, v1] = k.u, w = (k.w * size) / 2, h = k.h * size;
  t.copy(grow).normalize(); b.set(r.bell(1), r.bell(0.6), r.bell(1)).cross(t).normalize(); n.copy(at).sub(heart).normalize().addScaledVector(t, 0.25).normalize();
  const P = (x: number, y: number) => v.copy(at).addScaledVector(b, x).addScaledVector(t, y).toArray() as number[], e = extra(shade, 0), c = [P(-w, 0), P(w, 0), P(w, h), P(-w, h)], i = out.count;
  c.forEach((p, j) => out.vert(p[0], p[1], p[2], n.x, n.y, n.z, j === 1 || j === 2 ? u1 : u0, j > 1 ? v0 : v1, e));
  out.quad(i, i + 1, i + 2, i + 3);
}
/** Extra g tells the leaf material that this is wood; r is how light its bark is. */
const bark = (light: number) => extra(light, 1);
const O = place(0, 0, 0), V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const KINDS: Record<Plant, Kind> = {
  fir: { leaf: 'fir', tint: 1, make(r, leaves, l) {
    const H = 16; leaves.pole(O, [0, -0.8, 0], [0, H * 0.95, 0], 0.24, 0.03, 6, bark(0.62));
    for (let y = r.range(2.4, 4.2), i = 0; y < H - 0.6; y += 0.5 + (H - y) * 0.012, i++) { const k = (H - y) / H, R = 0.5 + 2.5 * k ** 0.8, c = y > H - 2 ? 3 : 5; for (let j = 0; j < c; j++) { const a = (j / c) * 6.283 + i * 2.1 + r.range(-0.3, 0.3); card(leaves, l, r, V(Math.cos(a) * 0.1, y, Math.sin(a) * 0.1), V(Math.cos(a), -0.05 - 0.45 * k + r.range(-0.1, 0.1), Math.sin(a)), V(0, y - 2.2, 0), R / 2, 0.42 + 0.5 * (1 - k) + r.range(-0.1, 0.1)); } }
    for (let j = 0; j < 3; j++) card(leaves, l, r, V(0, H * 0.89, 0), V(r.bell(0.1), 1, r.bell(0.1)), V(0, 0, 0), 0.8, 1);
  } },
  broad: { leaf: 'broad', tint: 0.8, make: crown },
  autumn: { leaf: 'autumn', tint: 0.9, make: crown },
  bush: { leaf: 'shrub', tint: 0.44, make(r, leaves, l) { for (let i = 0; i < 9; i++) { const a = r.range(0, 6.28), d = r.range(0, 0.4); card(leaves, l, r, V(Math.cos(a) * d, -0.12, Math.sin(a) * d), V(Math.cos(a) * 0.55, 1.1, Math.sin(a) * 0.55), V(0, -0.6, 0), r.range(0.42, 0.62), r.range(0.55, 1), [0, 1, 2]); } } },
  fern: { leaf: 'undergrowth', tint: 0.8, make(r, leaves, l) { for (let i = 0; i < 6; i++) { const a = r.range(0, 6.28), young = i === 0; card(leaves, l, r, V(Math.cos(a) * 0.28 * i * 0.3, -0.04, Math.sin(a) * 0.28 * i * 0.3), V(Math.cos(a) * 0.5, 1.2, Math.sin(a) * 0.5), V(0, -1, 0), young ? 0.7 : 3.2, r.range(0.6, 1), young ? [2, 3] : [0, 1]); } } },
  grass: { leaf: 'grass_green', tint: 0.75, make: (r, leaves, l) => tuft(r, leaves, l, 2.3) },
  dry: { leaf: 'grass_dry', tint: 0.5, make: (r, leaves, l) => tuft(r, leaves, l, 1.7) },
};
function tuft(r: Random, leaves: Soup, l: Leaf, size: number): void { for (let i = 0; i < 5; i++) { const a = r.range(0, 6.28); card(leaves, l, r, V(Math.cos(a) * 0.22, -0.04, Math.sin(a) * 0.22), V(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3), V(0, -3, 0), size * r.range(0.8, 1.2), r.range(0.6, 1)); } }
function crown(r: Random, leaves: Soup, l: Leaf): void {
  const H = r.range(8.5, 10.5), lean = r.range(-0.5, 0.5), c = V(lean, H * 0.64, 0), wood = bark(1); leaves.pole(O, [0, -0.8, 0], [lean * 0.6, H * 0.5, 0], 0.21, 0.12, 6, wood);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + r.range(-0.4, 0.4), y = H * r.range(0.3, 0.52); leaves.pole(O, [lean * 0.6 * (y / (H * 0.5)), y, 0], [lean + Math.cos(a) * r.range(1.4, 2.4), y + r.range(1.6, 3), Math.sin(a) * r.range(1.4, 2.4)], 0.08, 0.03, 4, wood); }
  for (let i = 0; i < 84; i++) { const y = r.range(-1, 1), a = r.range(0, 6.283), q = Math.sqrt(1 - y * y), k = 0.55 + 0.45 * Math.sqrt(r.next()), d = V(Math.cos(a) * q * 2.9 * k, y * H * 0.32 * k, Math.sin(a) * q * 2.9 * k), at = c.clone().add(d); card(leaves, l, r, at.addScaledVector(d, -0.22), V(d.x + r.bell(0.8), d.y * 0.7 + 0.5 + r.bell(0.8), d.z + r.bell(0.8)), c, r.range(0.95, 1.4), 0.42 + 0.5 * k * (0.6 + 0.4 * y) + r.range(-0.08, 0.08)); }
}

/** What light meets instead of a tree: a few big cut-outs for the crown and a thin prism for the trunk. The same dappled shade for a tenth of the work. */
const crownOf = (kind: Plant): number[] => { const o: number[] = []; for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI, x = Math.cos(a), z = Math.sin(a); if (kind === 'fir') o.push(x * -2.6, 2.8, z * -2.6, x * 2.6, 2.8, z * 2.6, 0, 16.2, 0); else { const R = 2.9, m = 6.2; o.push(x * -R, m, z * -R, x * R, m, z * R, 0, 9.4, 0, x * R, m, z * R, x * -R, m, z * -R, 0, 3.1, 0); } } return o; };
const TRUNK: number[] = []; for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283, b1 = ((k + 1) / 3) * 6.283, R = 0.2; TRUNK.push(Math.cos(b1) * R, -0.5, Math.sin(b1) * R, Math.cos(a) * R, -0.5, Math.sin(a) * R, 0, 7, 0); }
/** What one runs into: an upright post. Something that leans or widens would carry people up the tree. */
const POST: number[] = []; for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283, b1 = ((k + 1) / 3) * 6.283, R = 0.27, p = (t: number, y: number) => [Math.cos(t) * R, y, Math.sin(t) * R]; POST.push(...p(b1, -0.5), ...p(a, -0.5), ...p(a, 4), ...p(b1, -0.5), ...p(a, 4), ...p(b1, 4)); }
const SHADE: Partial<Record<Plant, number[]>> = { fir: crownOf('fir'), broad: crownOf('broad'), autumn: crownOf('autumn') };
function bake(out: Soup, tris: readonly number[], m: Matrix4): void {
  for (let i = 0; i < tris.length; i += 9) {
    const p = [0, 3, 6].map((k) => v.set(tris[i + k], tris[i + k + 1], tris[i + k + 2]).applyMatrix4(m).toArray() as number[]), x1 = p[1][0] - p[0][0], y1 = p[1][1] - p[0][1], z1 = p[1][2] - p[0][2], x2 = p[2][0] - p[0][0], y2 = p[2][1] - p[0][1], z2 = p[2][2] - p[0][2];
    let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = p.map((q) => out.vert(q[0], q[1], q[2], nx, ny, nz, 0, 0, 0)); out.tri(a[0], a[1], a[2]);
  }
}

/** Trees and shrubs, a few shapes of each kind, placed by the thousand and drawn in large groups. */
export class Green {
  /** By the chance they are grown with, which comes from the seed of the road: another road that was built before must not lend this one its trees. */
  private static shapes = new WeakMap<Look, Map<number, Map<string, BufferGeometry>>>();
  private w: Works;
  private tiles = new Map<string, { m: Matrix4[]; near: Matrix4[]; kind: Plant; shape: number; small: boolean }>();
  constructor(w: Works) { this.w = w; }

  private shape(kind: Plant, i: number, r: Random): { geometry: BufferGeometry; material: Material } {
    const { look } = this.w, k = KINDS[kind]; let kept = Green.shapes.get(look); if (!kept) Green.shapes.set(look, (kept = new Map())); let all = kept.get(r.dice);
    if (!all) { if (kept.size > 3) { const [dice, old] = kept.entries().next().value!; kept.delete(dice); for (const q of old.values()) { q.userData.shared = false; q.dispose(); } } kept.set(r.dice, (all = new Map())); } let geometry = all.get(kind + i);
    if (!geometry) { const out = new Soup(); k.make(r.fork(kind + i), out, look.leaf(k.leaf)); geometry = out.geometry(); geometry.userData.shared = true; all.set(kind + i, geometry); }
    return { geometry, material: look.foliage(k.leaf, k.tint) }; // the paint is asked for each time: what no run has asked for lately is given back (Look.begin)
  }
  /** `rays`: close enough to a road that its shadow matters, and its trunk to those who leave the road. */
  add(kind: Plant, x: number, y: number, z: number, scale: number, turn: number, r: Random, rays: boolean, stretch = 1): void {
    const small = !(kind in SHADE), size = small ? 300 : 1500, i = small ? 0 : r.int(0, 2), k = `${kind}|${i}|${Math.floor(x / size)}|${Math.floor(z / size)}`, at = new Matrix4().compose(v.set(x, y, z), q.setFromAxisAngle(up, turn), n.set(scale, scale * stretch, scale)); let e = this.tiles.get(k); if (!e) this.tiles.set(k, (e = { m: [], near: [], kind, shape: i, small }));
    e.m.push(at); if (rays && !small) e.near.push(at);
  }
  finish(r: Random): void {
    const stand = new Map<string, { crown: Soup; trunk: Soup; kind: Plant }>(), T = 420, posts = this.w.sections[0].solid('wood');
    for (const { m, near, kind, shape, small } of this.tiles.values()) {
      const { geometry, material } = this.shape(kind, shape, r), im = new InstancedMesh(geometry, material, m.length);
      m.forEach((x, i) => im.setMatrixAt(i, x)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.userData.solid = im.userData.rays = false; im.name = kind;
      this.w.scatter(im, small ? (kind === 'bush' ? 420 : 210) : 2600);
      for (const x of near) { const k = `${kind}|${Math.floor(x.elements[12] / T)}|${Math.floor(x.elements[14] / T)}`; let e = stand.get(k); if (!e) stand.set(k, (e = { crown: new Soup(), trunk: new Soup(), kind })); bake(e.crown, SHADE[kind]!, x); bake(e.trunk, TRUNK, x); bake(posts, POST, x); }
    }
    for (const { crown, trunk, kind } of stand.values()) for (const [soup, mat] of [[crown, this.w.look.shade(KINDS[kind].leaf, KINDS[kind].tint)], [trunk, this.w.look.shade('', 1)]] as const) {
      const mesh = new Mesh(soup.geometry(), mat); mesh.matrixAutoUpdate = false; mesh.userData.solid = false; mesh.name = 'shade';
      // For the light only: it is in the scene, but on a layer that no camera draws.
      mesh.layers.set(UNSEEN); mesh.userData.layer = 0;
      this.w.scatter(mesh, 300);
    }
    this.tiles.clear();
  }
}
const q = new Quaternion(), up = new Vector3(0, 1, 0), UNSEEN = 30;
