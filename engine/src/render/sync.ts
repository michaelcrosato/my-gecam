import { type BufferGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import type { Head } from '../camera/faces.ts';
import type { RayTriangles } from '../light/bvh/core.ts';
import { askRays, many, raysHere, spans, stateOf as stateOfShape, triangles } from '../light/bvh/shapes.ts';
import { flagsOf } from '../light/rays.ts';
import { fail } from '../core/errors.ts';
import type { MaterialTable } from './materials.ts';
import { blocks, spread } from './materials.ts';
import { apart } from './listed.ts';
import { LAYER, layerOf, tidyBlending } from './see-through.ts';
import type { Blobs } from './blobs.ts';

/** What the sync needs from the ray world. */
export interface RayTarget {
  /** Is this shape still there? One that nothing has used for a while makes room. */
  has(id: number): boolean;
  mesh(t: RayTriangles, materials: Material[]): number;
  /** `was`: the number of the same shape before its corners moved. Nobody asks for that one any more. Null among the materials: that part is not drawn. */
  shape(g: BufferGeometry, materials: readonly (Material | null)[], was?: number): number;
  /** The same of one that stops light in another way. */
  retire(id: number): void;
  /** Does anything have this shape now? */
  used(id: number): boolean;
  /** Nothing but the corners of this shape has moved, and not for the first time: it goes along, and so does each thing that has it. False: it is a new shape. */
  bend(id: number, g: BufferGeometry): boolean;
  bent(id: number): void;
  /** Row-major 3x4 matrix at `at` in `m`. `rows` are material-table rows, one per slot. */
  add(mesh: number, rows: number[], m: ArrayLike<number>, at: number, tint?: number): number;
  move(id: number, m: ArrayLike<number>, at: number): void;
  drop(id: number): void;
}

/** What rays know of a thing is written down at the thing: a list of thousands would have to be asked for each of them in every picture. */
interface Known extends Mesh { gcEntry?: Entry }
interface Entry { /** Whose: a page may have two engines. */ of: unknown;
  seen: number;
  ids: number[];
  geometry: BufferGeometry;
  material: Material | Material[];
  /** Its shape as rays know it, and the state of its corners and of the colours of its copies when they last heard of it. */
  shape: Shape | null; corners: number; tints: number;
  last: Float32Array;
  instanceVersion: number;
  count: number;
  state: number;
  /** Counts how often its materials have been marked with `needsUpdate`; which they are, one after the other, and which are hidden, in one number; and by what the shape was known when it came. */
  told: number; worn: number;
  key: string;
  /** Skinned meshes: one rigid piece per bone. */
  bones?: { bone: Object3D; toBone: Matrix4 }[];
}

/** A shape in the ray world, and in which state its corners were then. */
interface Shape { readonly id: number; state: number }

/** A shape of so many triangles takes the better part of a millisecond to be made ready for rays; and for so many pictures at most one waits for a helper to do it. */
const LARGE = 400, PATIENCE = 12;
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
  /** Every shape as rays know it, by how its materials stop light. */
  private meshes = new WeakMap<BufferGeometry, Map<string, Shape>>();
  private pieces = new WeakMap<BufferGeometry, { id: number; bone: number }[]>();
  private tick = 0;
  private nextId = 1;
  /** Objects drawn after the light: glass, smoke, rain. */
  readonly seeThrough: Mesh[] = [];
  /** And everything else: what a camera draws first. Null if three.js has to look for itself, see listed.ts. */
  get solid(): readonly Object3D[] | null { return this.odd ? null : this.solids; }
  private readonly solids: Object3D[] = []; private odd = false;
  /** People made of blobs: every view draws them itself, see blobs.ts. */
  readonly blobs: Blobs[] = [];
  /** Heads of everybody who is there, `userData.head` of whatever they are part of: recorders may have to hide the faces. */
  readonly heads: Head[] = [];
  /** Things met for the first time, and people nobody has seen yet, hidden or not: whoever comes into a world that runs already has to be made ready for the card (engine.ts, `welcome`). */
  readonly fresh: Object3D[] = [];
  private rays: RayTarget;
  private table: MaterialTable;

  constructor(rays: RayTarget, table: MaterialTable) { this.rays = rays; this.table = table; }

  /** This will be drawn soon: the trees that rays need of it are asked for, unless light knows it already. */
  expect(root: Object3D): void {
    root.traverse((o) => { const m = o as Mesh; if (!m.isMesh || (o as SkinnedMesh).isSkinnedMesh || o.userData.rays === false || this.meshes.get(m.geometry)?.size) return; const mat = m.material; if (layerOf(Array.isArray(mat) ? shown(mat, m.geometry.groups) : mat) === LAYER.solid) askRays(m.geometry, flagsOf(listed(m))); });
  }

  /** Tells every thing which pass draws it, so that its shaders can be compiled before anything else is known about it. `update` finds that done. */
  dress(o: Object3D): void {
    if (!o.visible) return; const mat = (o as Mesh).material as Material | Material[] | undefined;
    if (mat) { const mats = Array.isArray(mat) ? mat : [mat]; for (const m of mats) spread(m); this.pass(o, mat); }
    for (const c of o.children) this.dress(c);
  }
  private pass(o: Object3D, mat: Material | Material[]): number {
    const parts = Array.isArray(mat) ? (o as Mesh).geometry?.groups : undefined, layer = layerOf(parts ? shown(mat as Material[], parts) : (mat as Material)); if (Array.isArray(mat)) mat.forEach(tidyBlending); else tidyBlending(mat); if (!(o as Mesh).isMesh) { o.layers.set(layer); return layer; }
    const on = o.userData.rays === 'only' ? LAYER.rays : layer; if (o.userData.layer !== on) { // it may have become a stand-in since the last picture, or be one no longer
      o.userData.layer = on; o.layers.set(on);
      if (parts && on !== LAYER.rays && parts.some((q) => { const m = (mat as Material[])[q.materialIndex ?? 0]; return m && layerOf(m) !== layer; })) fail('world', `"${o.name || o.type}" has solid and see-through materials in one mesh`, 'what is solid and what is glass or smoke is drawn at different times: make the see-through part a mesh of its own, for example a THREE.PlaneGeometry in front of the box, and add it to the same group.');
    }
    return layer;
  }

  /** `patient`: the world runs, and nobody shall wait for a large thing that has just come. A helper makes what rays need of it; it is drawn at once, and throws its shadow some pictures later. */
  update(scene: Object3D, patient = false): void {
    this.tick++; this.patient = patient;
    this.table.begin();
    this.seeThrough.length = this.solids.length = this.blobs.length = this.heads.length = 0; this.odd = false; for (const [o, at] of this.wanders) if ((!this.reach(o) && this.tick - at > 120) || ((this.tick & 63) === 0 && !within(o, scene) /* taken away, while others of its shape go on waving */)) this.wanders.delete(o);
    this.walk(scene);
    this.entries.forEach(this.swept);
  }

  private swept = (e: Entry, o: Object3D): void => { if (e.seen !== this.tick) { for (const i of e.ids) this.rays.drop(i); this.entries.delete(o); (o as Known).gcEntry = undefined; } };

  /** Whose each of the ray world's things is, of all that stands there by itself: nothing of people, crowds and vehicles, nor of what they carry. */
  owners(): Map<number, Object3D> { const of = new Map<number, Object3D>(); for (const [o, e] of this.entries) if (!e.bones && !roams(o)) for (const i of e.ids) of.set(i, o); return of; }

  private walk(o: Object3D): void {
    if (!o.visible) { if (o.userData.person && !o.userData.met) { o.userData.met = true; this.fresh.push(o); } return; } if (o.userData.head) this.heads.push(o.userData.head); if ((o as Blobs).isBlobs) this.cloud(o as Blobs); if (apart(o)) this.odd = true;
    if ((o as Mesh).isMesh) this.mesh(o as Mesh);
    else if ((o as any).isSprite || (o as any).isPoints || (o as any).isLine) { const mat = (o as any).material as Material | Material[]; if (((o.id + this.tick) & 7) === 0) this.reach(o as Mesh); if (this.pass(o, mat) !== LAYER.solid) this.seeThrough.push(o as Mesh); else { this.solids.push(o); if (Array.isArray(mat)) for (const m of mat) this.table.row(m); else this.table.row(mat); } }
    for (const c of o.children) this.walk(c);
  }

  private cloud(o: Blobs): void {
    if (o.userData.gid === undefined) { o.userData.gid = this.nextId; this.nextId = (this.nextId + 1) % 0xf0000 || 1; }
    o.looks.forEach((m, i) => { o.rows[i] = this.table.row(m); }); this.blobs.push(o);
  }

  private patient = false;
  private waiting = new WeakMap<Object3D, number>();
  private later(o: Mesh, mats: (Material | null)[]): boolean {
    const g = o.geometry; if ((o as SkinnedMesh).isSkinnedMesh || many(g) < LARGE) return false; const x = this.meshes.get(g)?.get(keyOf(mats)); if (x && x.state === stateOf(o, false) && this.rays.has(x.id)) return false;
    const flags = flagsOf(mats), since = this.waiting.get(o); if (raysHere(g, flags)) return false; if (since !== undefined) return this.tick - since < PATIENCE; askRays(g, flags); this.waiting.set(o, this.tick); return true;
  }

  private mesh(o: Mesh): void {
    // Once for each mesh in each picture: no lists are made here, or the page would have to stop and clear up after itself.
    const mat = o.material, several = Array.isArray(mat), skinned = (o as SkinnedMesh).isSkinnedMesh, n = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1;
    if (o.userData.gid === undefined) { o.userData.gid = this.nextId; this.nextId = (this.nextId + Math.max(1, n)) % 0xf0000 || 1; this.fresh.push(o); }
    let told = 0; if (several) for (const m of mat) { if (skinned) m.userData.soft = true; this.table.row(m); told += m.version; } else { if (skinned) mat.userData.soft = true; this.table.row(mat); told = mat.version; } const turn = !this.patient || ((o.id + this.tick) & 7) === 0; // what hardly ever changes is asked of each in every eighth picture; but of all where the world is looked at once (`survey` in engine.ts), or a run without pictures would take another course
    if (this.pass(o, mat) !== LAYER.solid) { this.seeThrough.push(o); if (turn) this.reach(o); return; } this.solids.push(o);
    if (o.userData.rays === false) { if (turn) this.reach(o); return; }
    let e = (o as Known).gcEntry; if (e?.of !== this) e = undefined; if (!e && this.patient && this.later(o, listed(o))) return;
    const st = stateOf(o);
    if (e && e.state !== st && this.bends(o, e, n)) e.state = st;
    let other = !!e && (e.geometry !== o.geometry || e.material !== o.material || e.count !== n || e.state !== st || (turn && e.worn !== this.wears(o))); if (e && !other && e.told !== told) { e.told = told; other = !e.bones && e.key !== keyOf(listed(o)); } // it may stop light in another way now
    if (e && other) { if ((o as any).isInstancedMesh) (o as any).boundingSphere = null; for (const i of e.ids) this.rays.drop(i); this.entries.delete(o); (o as Known).gcEntry = e = undefined; }
    if (!e) { const mats = several ? mat : [mat]; this.entries.set(o, (e = this.enter(o, mats, mats.map((m) => this.table.row(m)), n))); e.told = told; e.worn = this.wears(o); (o as Known).gcEntry = e; }
    e.seen = this.tick;
    if (e.bones) {
      for (let i = 0; i < e.bones.length; i++) { const b = e.bones[i]; toRow(m4.multiplyMatrices(b.bone.matrixWorld, b.toBone).elements, row); this.rays.move(e.ids[i], row, 0); }
    } else if (n > 1 || (o as InstancedMesh).isInstancedMesh) {
      const im = o as InstancedMesh;
      const goes = moved(o, e), other = im.instanceMatrix.version !== e.instanceVersion; if (other && o.frustumCulled) im.boundingSphere = null; /* three.js has measured once how far they reach, and would leave them out where they have gone */
      if (goes || other) { e.instanceVersion = im.instanceMatrix.version; for (let i = 0; i < n; i++) { im.getMatrixAt(i, m4); toRow(m4.premultiply(o.matrixWorld).elements, row); this.rays.move(e.ids[i], row, 0); } }
    } else if (moved(o, e)) { toRow(o.matrixWorld.elements, row); this.rays.move(e.ids[0], row, 0); }
  }

  /** Another number when there is another material in the same list, when one is hidden or shown, and when the thing becomes a stand-in for rays or is one no longer. */
  private wears(o: Mesh): number { const mat = o.material, only = o.userData.rays === 'only' ? 1 : 0; if (!Array.isArray(mat)) return only * 8192 + this.table.row(mat) * 2 + (mat.visible ? 1 : 0); let n: number = only; for (const m of mat) n = ((n * 31 + this.table.row(m) * 2 + (m.visible ? 1 : 0)) * 31 + m.id /* one that is disposed of leaves its row to the next */) | 0; return n; }

  /**
   * What rays know nothing of may have moving corners as well, and has to be in the picture where it is now. Many of it reach as far as their shape does. There are thousands of panes and blades of grass, and to look for the corners of each
   * takes longer than all else that is asked of it: so they are asked by turns, each in every eighth picture, and only whoever has moved his in every one, until he has kept still for two seconds. And so of many, whether any of them has gone elsewhere.
   */
  private reach(o: Mesh): boolean {
    const P = o.geometry.attributes.position as any; if (!P || !o.frustumCulled) return false; const im = o as InstancedMesh, n = P.version ?? P.data?.version ?? 0, i = im.isInstancedMesh ? im.instanceMatrix.version * 1e6 + im.count : 0, k = this.corners.get(o); if (k ? k.P === P && k.n === n && k.i === i : (this.corners.set(o, { P, n, i }), spans(o.geometry) /* or the first others it gets would be taken for its own */, !n && !(this.patient && im.isInstancedMesh && im.boundingSphere) /* drawn before its first turn came, and perhaps moved since */)) return false;
    if (k) { k.P = P; k.n = n; k.i = i; } spans(o.geometry); if (im.isInstancedMesh) im.boundingSphere = null; this.wanders.set(o, this.tick); return true;
  }
  /** The corners of each when it was last asked, and how often they had moved. Not written down at the thing: with one property more on some of them all others take longer to read. */
  private readonly corners = new WeakMap<Object3D, { P: unknown; n: number; i: number }>();
  private readonly wanders = new Map<Mesh, number>();

  /** Only the corners of its shape have moved, as they do in water and cloth in every picture. Who else has the same shape finds it bent already. */
  private bends(o: Mesh, e: Entry, n: number): boolean {
    const x = e.shape, now = stateOf(o, false); if (!x || e.corners === now || e.tints !== tintsOf(o) || e.geometry !== o.geometry || e.material !== o.material || e.count !== n) return false;
    if (x.state !== now) { if (!this.rays.bend(x.id, o.geometry)) return false; x.state = now; } e.corners = now; if ((o as any).isInstancedMesh) (o as any).boundingSphere = null; /* many of them reach as far as their shape does now */ for (const i of e.ids) this.rays.bent(i); return true;
  }

  /** The rigid pieces of a body, one for each bone: made once for everybody who wears it. */
  private cut(o: SkinnedMesh, mats: Material[]): { id: number; bone: number }[] { let parts = this.pieces.get(o.geometry); if (!parts || parts.some((p) => !this.rays.has(p.id))) this.pieces.set(o.geometry, (parts = skinPieces(o).map((p) => ({ id: this.rays.mesh(p.triangles, mats), bone: p.bone })))); return parts; }
  /** Makes what rays need of somebody's body before he is seen for the first time. */
  prepare(root: Object3D): void { root.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh && o.userData.rays !== false && !this.pieces.has(m.geometry)) this.cut(m, Array.isArray(m.material) ? m.material : [m.material]); }); }

  private enter(o: Mesh, mats: Material[], rows: number[], n: number): Entry {
    // It is where it is now: compared with nothing, whatever comes in during a game would count as moved in its second picture, and as moving from then on.
    const e: Entry = { of: this, seen: this.tick, ids: [], geometry: o.geometry, material: o.material, last: new Float32Array(o.matrixWorld.elements), instanceVersion: (o as InstancedMesh).instanceMatrix?.version ?? 0, count: n, state: stateOf(o), shape: null, corners: stateOf(o, false), tints: tintsOf(o), told: 0, worn: 0, key: '' };
    if (this.patient && o.frustumCulled) { spans(o.geometry); if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).boundingSphere = null; } // a large one is drawn while its tree is still being made, and may have moved meanwhile
    toRow(o.matrixWorld.elements, row);
    if ((o as SkinnedMesh).isSkinnedMesh) {
      const s = o as SkinnedMesh;
      const parts = this.cut(s, mats);
      e.bones = parts.map((p) => ({ bone: s.skeleton.bones[p.bone], toBone: new Matrix4().multiplyMatrices(s.skeleton.boneInverses[p.bone], s.bindMatrix) }));
      e.ids = parts.map((p) => this.rays.add(p.id, rows, row, 0));
      return e;
    }
    const g = o.geometry, drawn = listed(o), key = (e.key = keyOf(drawn)); let all = this.meshes.get(g), was = -1; if (!all) this.meshes.set(g, (all = new Map()));
    for (const [k, x] of all) { // what only has other corners goes along here, too: whoever comes with another colour or number while it waves would make it anew, and who has it besides would go on with the old one
      const other = x.state !== e.corners; if (this.rays.has(x.id) && (!other || ((k === key || this.rays.used(x.id)) && this.rays.bend(x.id, g)))) { x.state = e.corners; continue; } all.delete(k); if (other && k === key) was = x.id; else if (other) this.rays.retire(x.id);
    }
    let known = all.get(key); if (!known) all.set(key, (known = { id: this.rays.shape(g, drawn, was), state: e.corners })); e.shape = known;
    const im = o as InstancedMesh;
    const own = mats.some((m) => (m as any).vertexColors) ? meanColour(g) : null, c = im.isInstancedMesh ? im.instanceColor : null, b = (k: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, k))) * 255);
    for (let i = 0; i < n; i++) {
      let tint: number | undefined; if (im.isInstancedMesh) { im.getMatrixAt(i, m4); toRow(m4.premultiply(o.matrixWorld).elements, row); }
      if (c || own) { const [x, y, z] = own ?? [1, 1, 1]; tint = (b(x * (c?.getX(i) ?? 1)) | (b(y * (c?.getY(i) ?? 1)) << 8) | (b(z * (c?.getZ(i) ?? 1)) << 16) | 0xff000000) >>> 0; }
      e.ids.push(this.rays.add(known.id, rows, row, 0, tint));
    }
    return e;
  }
}
const within = (o: Object3D | null, scene: Object3D): boolean => { for (; o; o = o.parent) if (o === scene) return true; return false; };
/** Does it belong to somebody who goes where he likes? Pictures bring what rays see of him, move it and take it away again, so nothing but light may rest on it. */
const roams = (o: Object3D | null): boolean => { for (; o; o = o.parent) { const { person, vehicle, crowd } = o.userData; if (person || vehicle || crowd) return true; } return false; };
/** The first of its materials that a thing shows. A palette may hold more than its shape uses: three.js draws what the parts of the shape name. */
const shown = (mats: readonly Material[], parts: readonly { materialIndex?: number }[]): Material => { for (const q of parts) { const m = mats[q.materialIndex ?? 0]; if (m) return m; } return mats[0]!; };
/**
 * How rays see it: a material for each part of its shape, and null for what three.js does not draw: a hidden material, a part for which there is none, and a list on a shape without parts. One alone in a list is not the same as one without
 * a list: then only the parts are drawn, and nothing of what belongs to none. A stand-in for rays is never drawn: all of it counts, as it is. So does the figure by which a crowd throws its shadows, whose materials are hidden (`forRays` in
 * people/look.ts) and known by being shy.
 */
function listed(o: Mesh): (Material | null)[] {
  const mat = o.material, only = o.userData.rays === 'only' || (Array.isArray(mat) ? mat[0] : mat)?.userData.shy === true, pair = (l: (Material | null)[]): (Material | null)[] => (l.length === 1 ? [l[0]!, l[0]!] : l); if (!Array.isArray(mat)) return [only || mat.visible ? mat : null]; if (only) return pair(mat);
  const parts = o.geometry.groups; if (!parts.length) return [null]; const all = mat.map((m) => (m.visible ? m : null)); for (const { materialIndex: k = 0 } of parts) while (all.length <= k) all.push(null); return pair(all);
}
const means = new WeakMap<BufferGeometry, number[] | null>();
/** Average of the colours at the corners: rays need only the gist. */
function meanColour(g: BufferGeometry): number[] | null {
  let m = means.get(g); if (m !== undefined) return m;
  const c = g.attributes.color; if (!c) { means.set(g, null); return null; }
  m = [0, 0, 0]; for (let i = 0; i < c.count; i++) { m[0] += c.getX(i) / c.count; m[1] += c.getY(i) / c.count; m[2] += c.getZ(i) / c.count; } means.set(g, m); return m;
}
/** By what a shape is known again: how its materials stop light. */
const keyOf = (mats: readonly (Material | null)[]): string => mats.map((m) => (m ? blocks(m) : 'x')).join();
/** Changes when corners, order, drawn part or instance colours do. */
function stateOf(o: Mesh, colours = true): number { return stateOfShape(o.geometry, Array.isArray(o.material)) + (colours ? tintsOf(o) * 0.0001 : 0); }
const tintsOf = (o: Mesh): number => (o as InstancedMesh).instanceColor?.version ?? 0;
function moved(o: Object3D, e: Entry): boolean {
  const a = o.matrixWorld.elements, b = e.last;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-7 * (1 + Math.abs(a[i]))) { b.set(a); return true; }
  return false;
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
