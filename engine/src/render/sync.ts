import { type BufferGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import type { Head } from '../camera/faces.ts';
import type { MaterialTable } from './materials.ts';
import { blocks } from './materials.ts';
import { LAYER, layerOf, tidyBlending } from './see-through.ts';
import type { Blobs } from './blobs.ts';

/** Triangles for the ray builder: nothing shared, one material slot per triangle. */
export interface RayTriangles {
  /** 9 floats per triangle. */
  pos: Float32Array;
  nrm: Float32Array;
  /** 6 floats per triangle. */
  uv: Float32Array;
  /** Index into the mesh's own list of materials. */
  slot: Uint16Array;
}

/** What the sync needs from the ray world. */
export interface RayTarget {
  /** Is this shape still there? One that nothing has used for a while makes room. */
  has(id: number): boolean;
  mesh(t: RayTriangles, materials: Material[]): number;
  /** Row-major 3x4 matrix at `at` in `m`. `rows` are material-table rows, one per slot. */
  add(mesh: number, rows: number[], m: ArrayLike<number>, at: number, tint?: number): number;
  move(id: number, m: ArrayLike<number>, at: number): void;
  drop(id: number): void;
}

interface Entry {
  seen: number;
  ids: number[];
  geometry: BufferGeometry;
  material: Material | Material[];
  last: Float32Array;
  instanceVersion: number;
  count: number;
  state: number;
  /** Skinned meshes: one rigid piece per bone. */
  bones?: { bone: Object3D; toBone: Matrix4 }[];
}

const m4 = new Matrix4(), row = new Float32Array(12);
const toRow = (e: ArrayLike<number>, out: Float32Array | Float64Array, at = 0): void => {
  out[at] = e[0]; out[at + 1] = e[4]; out[at + 2] = e[8]; out[at + 3] = e[12];
  out[at + 4] = e[1]; out[at + 5] = e[5]; out[at + 6] = e[9]; out[at + 7] = e[13];
  out[at + 8] = e[2]; out[at + 9] = e[6]; out[at + 10] = e[10]; out[at + 11] = e[14];
};

/**
 * Reads an ordinary three.js scene once per picture and keeps the ray world and the material table in step with it.
 * Leave something out of the light with `object.userData.rays = false` (grass, dust); it is still drawn and lit. The other way round,
 * `userData.rays = 'only'` is never drawn but casts shadows and shows in mirrors: a simple stand-in for something drawn in detail.
 */
export class SceneSync {
  private entries = new Map<Object3D, Entry>();
  /** Every shape as rays know it: by its state and by how its materials stop light. */
  private meshes = new WeakMap<BufferGeometry, Map<string, number>>();
  private pieces = new WeakMap<BufferGeometry, { id: number; bone: number }[]>();
  private tick = 0;
  private nextId = 1;
  /** Objects drawn after the light: glass, smoke, rain. */
  readonly seeThrough: Mesh[] = [];
  /** People made of blobs: every view draws them itself, see blobs.ts. */
  readonly blobs: Blobs[] = [];
  /** Heads of everybody who is there, `userData.head` of whatever they are part of: recorders may have to hide the faces. */
  readonly heads: Head[] = [];
  private rays: RayTarget;
  private table: MaterialTable;

  constructor(rays: RayTarget, table: MaterialTable) { this.rays = rays; this.table = table; }

  update(scene: Object3D): void {
    this.tick++;
    this.table.begin();
    this.seeThrough.length = this.blobs.length = this.heads.length = 0;
    this.walk(scene);
    for (const [o, e] of this.entries) if (e.seen !== this.tick) { e.ids.forEach((i) => this.rays.drop(i)); this.entries.delete(o); }
  }

  /** Whose each of the ray world's things is. People are left out: their bodies are pieces that never stand still. */
  owners(): Map<number, Object3D> { const of = new Map<number, Object3D>(); for (const [o, e] of this.entries) if (!e.bones) for (const i of e.ids) of.set(i, o); return of; }

  private walk(o: Object3D): void {
    if (!o.visible) return; if (o.userData.head) this.heads.push(o.userData.head); if ((o as Blobs).isBlobs) this.cloud(o as Blobs);
    if ((o as Mesh).isMesh) this.mesh(o as Mesh);
    else if ((o as any).isSprite || (o as any).isPoints || (o as any).isLine) { const layer = layerOf((o as any).material); o.layers.set(layer); if (layer !== LAYER.solid) this.seeThrough.push(o as Mesh); }
    for (const c of o.children) this.walk(c);
  }

  private cloud(o: Blobs): void {
    if (o.userData.gid === undefined) { o.userData.gid = this.nextId; this.nextId = (this.nextId + 1) % 0xf0000 || 1; }
    o.looks.forEach((m, i) => { o.rows[i] = this.table.row(m); }); this.blobs.push(o);
  }

  private mesh(o: Mesh): void {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const n = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1;
    if (o.userData.gid === undefined) { o.userData.gid = this.nextId; this.nextId = (this.nextId + Math.max(1, n)) % 0xf0000 || 1; }
    if ((o as SkinnedMesh).isSkinnedMesh) for (const m of mats) m.userData.soft = true;
    const rows = mats.map((m) => this.table.row(m));
    const layer = layerOf(mats[0]);
    if (o.userData.layer !== layer) { o.userData.layer = layer; o.layers.set(o.userData.rays === 'only' ? LAYER.rays : layer); mats.forEach(tidyBlending); }
    if (layer !== LAYER.solid) { this.seeThrough.push(o); return; }
    if (o.userData.rays === false) return;
    let e = this.entries.get(o);
    const st = stateOf(o); if (e && (e.geometry !== o.geometry || e.material !== o.material || e.count !== n || e.state !== st)) { if ((o as any).isInstancedMesh) (o as any).boundingSphere = null; e.ids.forEach((i) => this.rays.drop(i)); this.entries.delete(o); e = undefined; }
    if (!e) this.entries.set(o, (e = this.enter(o, mats, rows, n)));
    e.seen = this.tick;
    if (e.bones) {
      e.bones.forEach((b, i) => { toRow(m4.multiplyMatrices(b.bone.matrixWorld, b.toBone).elements, row); this.rays.move(e.ids[i], row, 0); });
    } else if (n > 1 || (o as InstancedMesh).isInstancedMesh) {
      const im = o as InstancedMesh;
      if (im.instanceMatrix.version !== e.instanceVersion || moved(o, e)) { e.instanceVersion = im.instanceMatrix.version; for (let i = 0; i < n; i++) { im.getMatrixAt(i, m4); toRow(m4.premultiply(o.matrixWorld).elements, row); this.rays.move(e.ids[i], row, 0); } }
    } else if (moved(o, e)) { toRow(o.matrixWorld.elements, row); this.rays.move(e.ids[0], row, 0); }
  }

  private enter(o: Mesh, mats: Material[], rows: number[], n: number): Entry {
    // It is where it is now: compared with nothing, whatever comes in during a game would count as moved in its second picture, and as moving from then on.
    const e: Entry = { seen: this.tick, ids: [], geometry: o.geometry, material: o.material, last: new Float32Array(o.matrixWorld.elements), instanceVersion: -1, count: n, state: stateOf(o) };
    toRow(o.matrixWorld.elements, row);
    if ((o as SkinnedMesh).isSkinnedMesh) {
      const s = o as SkinnedMesh;
      let parts = this.pieces.get(o.geometry);
      if (!parts || parts.some((p) => !this.rays.has(p.id))) this.pieces.set(o.geometry, (parts = skinPieces(s).map((p) => ({ id: this.rays.mesh(p.triangles, mats), bone: p.bone }))));
      e.bones = parts.map((p) => ({ bone: s.skeleton.bones[p.bone], toBone: new Matrix4().multiplyMatrices(s.skeleton.boneInverses[p.bone], s.bindMatrix) }));
      e.ids = parts.map((p) => this.rays.add(p.id, rows, row, 0));
      return e;
    }
    const g = o.geometry, key = `${stateOf(o, false)}|${mats.map((m) => blocks(m)).join()}`; let all = this.meshes.get(g); if (!all) this.meshes.set(g, (all = new Map()));
    for (const [k, id] of all) if (!this.rays.has(id) || !k.startsWith(`${stateOf(o, false)}|`)) all.delete(k);
    let id = all.get(key); if (id === undefined) all.set(key, (id = this.rays.mesh(triangles(g), mats))); const known = { id };
    const im = o as InstancedMesh;
    const own = mats.some((m) => (m as any).vertexColors) ? meanColour(g) : null, c = im.isInstancedMesh ? im.instanceColor : null, b = (k: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, k))) * 255);
    for (let i = 0; i < n; i++) {
      let tint: number | undefined;
      if (c || own) { const [x, y, z] = own ?? [1, 1, 1]; tint = (b(x * (c?.getX(i) ?? 1)) | (b(y * (c?.getY(i) ?? 1)) << 8) | (b(z * (c?.getZ(i) ?? 1)) << 16) | 0xff000000) >>> 0; }
      e.ids.push(this.rays.add(known.id, rows, row, 0, tint));
    }
    return e;
  }
}
const means = new WeakMap<BufferGeometry, number[] | null>();
/** Average of the colours at the corners: rays need only the gist. */
function meanColour(g: BufferGeometry): number[] | null {
  let m = means.get(g); if (m !== undefined) return m;
  const c = g.attributes.color; if (!c) { means.set(g, null); return null; }
  m = [0, 0, 0]; for (let i = 0; i < c.count; i++) { m[0] += c.getX(i) / c.count; m[1] += c.getY(i) / c.count; m[2] += c.getZ(i) / c.count; } means.set(g, m); return m;
}
/** Changes when corners, order, drawn part or instance colours do. Interleaved corners carry their version one level down; without it this was NaN, which never equals itself, and such a model was entered anew in every picture. */
function stateOf(o: Mesh, colours = true): number { const g = o.geometry, r = g.drawRange, c = (o as InstancedMesh).instanceColor; const p = g.attributes.position as any; return (((p.version ?? p.data?.version ?? 0) * 31 + ((g.index as any)?.version ?? 0)) * 31 + r.start) * 31 + (Number.isFinite(r.count) ? r.count : 0) + (colours && c ? c.version * 0.0001 : 0); }
function moved(o: Object3D, e: Entry): boolean {
  const a = o.matrixWorld.elements, b = e.last;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-7 * (1 + Math.abs(a[i]))) { b.set(a); return true; }
  return false;
}

/** Flattens any BufferGeometry, indexed or not, with or without normals and uv. */
export function triangles(g: BufferGeometry, keep?: (a: number, b: number, c: number) => boolean): RayTriangles {
  const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, I = g.index, r = g.drawRange;
  const total = I ? I.count : P.count, start = Math.min(r.start, total), end = Math.min(total, r.start + r.count), list: number[] = [], slots: number[] = [];
  const groups = g.groups.length ? g.groups : [{ start, count: end - start, materialIndex: 0 }];
  for (const q of groups) for (let i = Math.max(start, q.start); i + 3 <= Math.min(end, q.start + q.count); i += 3) {
    const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
    if (a === b || b === c || a === c || (keep && !keep(a, b, c))) continue;
    list.push(a, b, c); slots.push(q.materialIndex ?? 0);
  }
  const n = slots.length, pos = new Float32Array(n * 9), nrm = new Float32Array(n * 9), uv = new Float32Array(n * 6);
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    pos[i * 3] = P.getX(v); pos[i * 3 + 1] = P.getY(v); pos[i * 3 + 2] = P.getZ(v);
    if (N) { nrm[i * 3] = N.getX(v); nrm[i * 3 + 1] = N.getY(v); nrm[i * 3 + 2] = N.getZ(v); }
    if (T) { uv[i * 2] = T.getX(v); uv[i * 2 + 1] = T.getY(v); }
  }
  if (!N) for (let t = 0; t < n; t++) {
    const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    for (let k = 0; k < 9; k += 3) { nrm[o + k] = x / l; nrm[o + k + 1] = y / l; nrm[o + k + 2] = z / l; }
  }
  return { pos, nrm, uv, slot: Uint16Array.from(slots) };
}

/**
 * Splits a skinned mesh into rigid pieces, one per bone that carries enough of it. Rays then need only one matrix per
 * bone, no skinning. Triangles across a joint go to both bones, so no light leaks through a bent elbow.
 */
export function skinPieces(s: SkinnedMesh): { bone: number; triangles: RayTriangles }[] {
  const g = s.geometry, J = g.attributes.skinIndex, W = g.attributes.skinWeight, count = new Map<number, number>();
  const weight = (v: number, bone: number) => { let w = 0; for (let k = 0; k < 4; k++) if (J.getComponent(v, k) === bone) w += W.getComponent(v, k); return w; };
  for (let v = 0; v < J.count; v++) for (let k = 0; k < 4; k++) if (W.getComponent(v, k) > 0.3) { const b = J.getComponent(v, k); count.set(b, (count.get(b) ?? 0) + 1); }
  // Fingers, toes and face bones move with their parent as far as light can tell.
  const bones = s.skeleton.bones, home = (b: number): number => { let o: Object3D | null = bones[b]; while (o && (count.get(bones.indexOf(o as any)) ?? 0) < 60) o = o.parent; const i = o ? bones.indexOf(o as any) : -1; return i < 0 ? b : i; };
  const group = new Map<number, number[]>();
  for (const b of count.keys()) { const h = home(b); group.set(h, [...(group.get(h) ?? []), b]); }
  const out: { bone: number; triangles: RayTriangles }[] = [];
  for (const [bone, members] of group) {
    const t = triangles(g, (a, b, c) => { let w = 0; for (const m of members) w += weight(a, m) + weight(b, m) + weight(c, m); return w > 1.0; });
    if (t.slot.length) out.push({ bone, triangles: t });
  }
  return out;
}
