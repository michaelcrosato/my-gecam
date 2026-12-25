import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Area } from '../../contract.ts';
import { contains } from '../../props/index.ts';
import type { Random } from '../../core/random.ts';
import { Mold } from './mold.ts';

/** Layer that no camera draws: things on it are only met by light, feet and shots. */
const RAYS_ONLY = 9;
export function geometryOf(m: Mold, extras = false): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(m.position), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(m.normal), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(m.uv), 2));
  if (extras) g.setAttribute('extra', new BufferAttribute(Float32Array.from(m.extra), 4));
  g.setIndex(m.index);
  return g;
}
/** Marks a mesh as unseen by cameras but present for rays. The scene sync leaves the layer of such a mesh alone. */
export function raysOnly<T extends Mesh>(m: T): T { m.userData.layer = 0; m.layers.set(RAYS_ONLY); return m; }
/** Plain still copies of a simple shape: what light and bodies meet where a detailed plant stands. One mesh for each list of places. */
export function ghosts(m: Mold, lists: readonly (readonly Matrix4[])[], o: { color: number; cover?: number; thin?: number; name: string }): InstancedMesh[] {
  const mat = new MeshStandardMaterial({ color: new Color(o.color), roughness: 0.9 }), shape = geometryOf(m);
  if (o.cover !== undefined) { mat.alphaTest = 0.5; mat.side = 2; mat.userData.cover = o.cover; }
  if (o.thin) mat.userData.surface = { thin: o.thin };
  return lists.map((at) => { const im = new InstancedMesh(shape, mat, at.length); at.forEach((x, i) => im.setMatrixAt(i, x)); im.name = o.name; im.frustumCulled = false; im.userData.solid = false; return raysOnly(im); });
}
/** A kind of crown as light meets it, and where such crowns stand. */
export interface Crown { mold: Mold; at: Matrix4[]; cover: number; thin: number; color: number }
/**
 * The crowns of a place. Each is a thing of its own to the light, and it has room for 12000 things all in all. Where more than `most`
 * stand, they are kept in squares, and those round the camera get theirs: nobody sees 150 m into a wood.
 */
export class Crowns {
  readonly root = new Group();
  private squares: { x: number; z: number; many: number; of: Group }[] = [];
  private x = Infinity; private z = Infinity; private readonly most: number; private readonly side: number;
  constructor(crowns: readonly Crown[], most = 9000, side = 60) {
    this.most = most; this.side = side; this.root.name = 'crowns'; const all = crowns.reduce((a, c) => a + c.at.length, 0), wide = all > most, found = new Map<string, (typeof this.squares)[number]>();
    for (const c of crowns) {
      const lists = new Map<string, Matrix4[]>(); for (const m of c.at) { const e = m.elements, key = wide ? `${Math.floor(e[12] / side)},${Math.floor(e[14] / side)}` : 'all'; let l = lists.get(key); if (!l) lists.set(key, (l = [])); l.push(m); }
      const keys = [...lists.keys()]; ghosts(c.mold, [...lists.values()], { color: c.color, cover: c.cover, thin: c.thin, name: 'crowns' }).forEach((m, i) => {
        const key = keys[i]; let s = found.get(key); if (!s) { const [a, b] = wide ? key.split(',').map(Number) : [0, 0]; found.set(key, (s = { x: (a + 0.5) * side, z: (b + 0.5) * side, many: 0, of: new Group() })); this.squares.push(s); this.root.add(s.of); }
        s.many += m.count; s.of.add(m);
      });
    }
  }
  /** Once per picture: who comes next when the camera has gone on. */
  look(eye: Vector3): void {
    if (this.squares.length < 2 || Math.hypot(eye.x - this.x, eye.z - this.z) < this.side / 2) return; this.x = eye.x; this.z = eye.z;
    let left = this.most; for (const s of this.squares.map((q) => ({ q, d: Math.hypot(q.x - eye.x, q.z - eye.z) })).sort((a, b) => a.d - b.d)) { left -= s.q.many; s.q.of.visible = left >= 0; if (left < 0) left = -1; }
  }
}
/**
 * Many still things melted into one mesh per patch of ground. Rays then walk one tight tree instead of hundreds of overlapping
 * boxes, which is two to three times faster in a wood.
 */
export function melted(list: readonly { mold: Mold; at: readonly Matrix4[] }[], o: { color: number; cell: number; name: string }): Mesh[] {
  const cells = new Map<string, { pos: number[]; nrm: number[]; idx: number[] }>(), v = new Vector3(), mat = new MeshStandardMaterial({ color: new Color(o.color), roughness: 0.9 });
  for (const { mold: m, at } of list) for (const x of at) {
    const e = x.elements, key = `${Math.floor(e[12] / o.cell)},${Math.floor(e[14] / o.cell)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { pos: [], nrm: [], idx: [] }));
    const base = c.pos.length / 3;
    for (let i = 0; i < m.position.length; i += 3) { v.set(m.position[i], m.position[i + 1], m.position[i + 2]).applyMatrix4(x); c.pos.push(v.x, v.y, v.z); v.set(m.normal[i], m.normal[i + 1], m.normal[i + 2]).transformDirection(x); c.nrm.push(v.x, v.y, v.z); }
    for (const i of m.index) c.idx.push(base + i);
  }
  return [...cells.values()].map((c) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(c.pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(c.nrm), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((c.pos.length / 3) * 2), 2)); g.setIndex(c.idx); const me = new Mesh(g, mat); me.name = o.name; me.frustumCulled = false; return raysOnly(me); });
}
const UP = new Vector3(0, 1, 0), q1 = new Quaternion(), q2 = new Quaternion(), S = new Vector3(), P = new Vector3(), A = new Vector3();
/** The same pose the plant shader gives: turned about its own axis, then the axis leaned over. */
export function pose(x: number, y: number, z: number, turn: number, size: number, up?: readonly [number, number, number]): Matrix4 {
  if (up) { // the shader's frame: right = up x north, ahead = right x up
    const u = A.set(up[0], up[1], up[2]).normalize().clone(), r = new Vector3().crossVectors(u, new Vector3(0, 0, 1)).add(new Vector3(1e-5, 0, 0)).normalize(), f = new Vector3().crossVectors(r, u), m = new Matrix4().makeBasis(r, u, f);
    q1.setFromRotationMatrix(m);
  } else q1.identity();
  return new Matrix4().compose(P.set(x, y, z), q1.multiply(q2.setFromAxisAngle(UP, turn)), S.set(size, size, size));
}

/** What bodies bump into where a tree stands: a plain post. Real roots would work like a ramp and carry people up the trunk. */
export function post(radius: number, height = 3.2): Mold {
  const m = new Mold(), n = 7, r = radius * 1.1;
  for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2831853, c = Math.cos(a), s = Math.sin(a); m.vert(c * r, -0.5, s * r, c, 0, s, 0, 0, 0, 0, 1, 0); m.vert(c * r, height, s * r, c, 0, s, 0, 0, 0, 0, 1, 0); }
  for (let i = 0; i < n; i++) m.quad(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  return m;
}
/** Posts and dead wood as solid things that neither cameras nor light see. */
export function solidOnly(list: Parameters<typeof melted>[0], cell: number): Mesh[] { return melted(list, { color: 0, cell, name: 'solid' }).map((m) => { m.userData.rays = false; return m; }); }

/** Points already taken, in a grid, with how much room each needs. */
export class Spacing {
  private cells = new Map<number, number[]>();
  private list: [number, number, number][] = [];
  private cell: number;
  constructor(cell: number) { this.cell = cell; }
  private key(i: number, j: number): number { return (i + 5000) * 10007 + j + 5000; }
  /** Does nothing that needs room stand here? With `alone` only the room of the one that comes counts: brush grows up to any trunk. */
  free(x: number, z: number, room: number, alone = false): boolean {
    const c = this.cell, i = Math.floor(x / c), j = Math.floor(z / c);
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) for (const k of this.cells.get(this.key(a, b)) ?? []) { const [px, pz, r] = this.list[k], d = alone ? room : Math.max(room, r); if ((px - x) ** 2 + (pz - z) ** 2 < d * d) return false; }
    return true;
  }
  take(x: number, z: number, room: number): void { const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)); this.cells.set(k, [...(this.cells.get(k) ?? []), this.list.length]); this.list.push([x, z, room]); }
}

export const inAny = (areas: readonly Area[], x: number, z: number): boolean => areas.some((a) => contains(a, x, z));
/** Weighted choice. */
export function draw<T>(g: Random, list: readonly (readonly [T, number])[]): T { let s = g.next() * list.reduce((a, b) => a + b[1], 0); for (const [v, w] of list) if ((s -= w) <= 0) return v; return list[list.length - 1][0]; }
