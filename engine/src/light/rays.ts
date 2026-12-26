import type { BufferGeometry, InstancedMesh, Material, Object3D } from 'three/webgpu';
import { fail } from '../core/errors.ts';
import type { Gpu } from '../gpu/gpu.ts';
import type { RayTarget } from '../render/sync.ts';
import { blocks } from '../render/materials.ts';
import { type BuiltMesh, type Bvh2, type Opaque, type RayTriangles, trees, TriFlag } from './bvh/core.ts';
import { takeRays } from './bvh/shapes.ts';
import { STACK } from './trace.ts';

const REC = 32; // floats per instance record
const STILL = 12000, MOVING = 4000; // room in the two top trees
const EMPTY = 0xffffffff;

/** How each material of a shape stops traced light, for its triangles: TriFlag bits, and the share it stops. */
export function flagsOf(materials: readonly Material[]): Uint32Array {
  const flags = new Uint32Array(Math.max(1, materials.length));
  materials.forEach((m, i) => { const lets = m.userData.surface?.lets ?? 0, cut = m.alphaTest > 0 || (m as any).alphaHash || lets > 0; flags[i] = ((cut ? TriFlag.Alpha : 0) | (blocks(m).startsWith('n') ? TriFlag.NoShadow : 0) | (m.userData.shy ? TriFlag.Shy : 0) | (Math.round((lets > 0 ? 1 - lets : m.userData.cover ?? 0.5) * 255) << 16)) >>> 0; });
  return flags;
}

/**
 * Everything rays can hit. Meshes are built once; things that never move share one tree that is only rebuilt when the
 * set changes, things that move share a second, small tree rebuilt for every picture.
 */
export class RayWorld implements RayTarget {
  nodes: GPUBuffer;
  tris: GPUBuffer;
  attrs: GPUBuffer;
  readonly inst: GPUBuffer;
  private gpu: Gpu;
  private meshes: { root: number; depth: number; bounds: Float32Array; opaque: Opaque | null; uses: number; idle: number; room: Room | null }[] = [];
  private holes: Room[] = [];
  has(id: number): boolean { return !!this.meshes[id]?.room || this.meshes[id]?.root === EMPTY; }
  /** The top trees as the graphics card has them, for `clear`. */
  private tops: { root: number; tree: Tree }[] = [];
  /** Whether there is memory for what was made of the library's shapes, so that the next world finds it. No answer depends on it. */
  keeps = true;
  private nodeAt = 1 + STILL + MOVING;
  private triAt = 0;
  private depth = 0;
  private n = 0;
  private free: number[] = [];
  private live = new Uint8Array(1024);
  /** 0 still, 1 moving. */
  private moves = new Uint8Array(1024);
  private meshOf = new Uint32Array(1024);
  private m = new Float32Array(1024 * 12);
  private prev = new Float32Array(1024 * 12);
  private rows = new Uint32Array(1024 * 6);
  private placed = new Uint8Array(1024);
  private stillDirty = true;
  private stillRoot = EMPTY;
  private stillCount = 0;
  private stillDepth = 0;
  private stillBox: Float32Array = new Float32Array(6);
  private rec = new Float32Array((STILL + MOVING) * REC);
  private recU = new Uint32Array(this.rec.buffer);
  private scratch: { still?: Bvh2; moving?: Bvh2 } = {};
  readonly stats = { still: 0, moving: 0, triangles: 0, ms: 0 };
  private static count = 0;
  private readonly number = ++RayWorld.count;

  constructor(gpu: Gpu) {
    this.gpu = gpu;
    this.nodes = gpu.buffer('ray nodes', (this.nodeAt + 65536) * 64);
    this.tris = gpu.buffer('ray triangles', 131072 * 48);
    this.attrs = gpu.buffer('ray attributes', 131072 * 24);
    this.inst = gpu.buffer('ray instances', (STILL + MOVING) * REC * 4);
  }

  private grow(b: GPUBuffer, need: number): GPUBuffer {
    if (need <= b.size) return b;
    const max = this.gpu.device.limits.maxStorageBufferBindingSize, size = Math.min(max, Math.max(need, b.size * 2));
    if (need > max) fail('world', `the scene needs ${Math.round(need / 1e6)} MB for one kind of ray data, more than this graphics card allows (${Math.round(max / 1e6)} MB)`, 'use fewer different detailed meshes; repeat the same model instead, repeats are almost free.');
    const c = this.gpu.buffer(b.label, size), e = this.gpu.device.createCommandEncoder();
    e.copyBufferToBuffer(b, 0, c, 0, b.size);
    this.gpu.device.queue.submit([e.finish()]);
    b.destroy();
    return c;
  }

  mesh(t: RayTriangles, materials: Material[]): number { return this.upload(trees.buildMesh(t, flagsOf(materials))); }
  /** The same for a shape as three.js has it: its tree may be there already. */
  shape(g: BufferGeometry, materials: Material[]): number { return this.upload(takeRays(g, flagsOf(materials), this.keeps)); }

  upload(b: BuiltMesh): number {
    if (!b.triCount) { this.meshes.push({ root: EMPTY, depth: 0, bounds: new Float32Array(6), opaque: null, uses: 0, idle: 0, room: null }); return this.meshes.length - 1; }
    const fit = this.holes.findIndex((h) => h.nodes >= Math.max(1, b.nodeCount) && h.tris >= b.triCount), hole = fit < 0 ? null : this.holes.splice(fit, 1)[0], first = hole?.first ?? this.triAt;
    const n = Math.max(1, b.nodeCount), at = hole?.at ?? this.nodeAt, q = this.gpu.device.queue, link = (l: number) => (l >= 0x80000000 ? l + first * 16 : l + at) >>> 0;
    this.nodes = this.grow(this.nodes, (at + n) * 64);
    this.tris = this.grow(this.tris, (first + b.triCount) * 48);
    this.attrs = this.grow(this.attrs, (first + b.triCount) * 24);
    // The links count from the place of this tree. One of the library comes with those of the last world, and two materials of one kind may bring it twice: then the second gets nodes of its own.
    const nodes = b.world === this.number ? b.nodes.slice() : b.nodes, down = (first - b.first) * 16, over = at - b.at, moved = (l: number) => (l >= 0x80000000 ? l + down : l + over) >>> 0;
    for (let i = 0; i < b.nodeCount; i++) { nodes[i * 16 + 12] = moved(nodes[i * 16 + 12]); nodes[i * 16 + 13] = moved(nodes[i * 16 + 13]); }
    if (nodes === b.nodes) { b.at = at; b.first = first; b.world = this.number; }
    q.writeBuffer(this.nodes, at * 64, nodes as Uint32Array<ArrayBuffer>, 0, n * 16);
    q.writeBuffer(this.tris, first * 48, b.tris as Float32Array<ArrayBuffer>);
    q.writeBuffer(this.attrs, first * 24, b.attrs as Uint32Array<ArrayBuffer>);
    const id = this.meshes.length; this.meshes.push({ root: link(b.root), depth: b.depth, bounds: b.bounds, opaque: b.opaque, uses: 0, idle: 0, room: hole ?? { at, nodes: n, first, tris: b.triCount } });
    this.depth = Math.max(this.depth, b.depth);
    if (!hole) { this.nodeAt += n; this.triAt += b.triCount; }
    this.stats.triangles = this.triAt;
    return id;
  }

  add(mesh: number, rows: number[], m: ArrayLike<number>, at: number, tint = 0): number {
    const i = this.free.pop() ?? this.n++;
    if (i >= this.live.length) this.widen();
    this.live[i] = 1; this.moves[i] = 0; this.meshOf[i] = mesh; this.meshes[mesh].uses++; this.placed[i] = 0;
    for (let k = 0; k < 12; k++) this.m[i * 12 + k] = m[at + k];
    const r = i * 6;
    for (let k = 0; k < 5; k++) this.rows[r + k] = (rows[k * 2] ?? rows[0]) | ((rows[k * 2 + 1] ?? rows[0]) << 16);
    this.rows[r + 5] = tint;
    this.stillDirty = true;
    return i;
  }

  move(i: number, m: ArrayLike<number>, at: number): void {
    const o = i * 12;
    for (let k = 0; k < 12; k++) this.m[o + k] = m[at + k];
    if (this.placed[i]) { if (!this.moves[i]) { this.moves[i] = 1; this.stillDirty = true; } } else this.stillDirty = true;
  }

  drop(i: number): void { const m = this.meshes[this.meshOf[i]]; if (--m.uses === 0) { m.idle = this.commits; this.unused.add(this.meshOf[i]); } this.live[i] = 0; this.free.push(i); if (!this.moves[i]) this.stillDirty = true; }

  /** What was committed before the first picture was only for `clear`: everything may still find its place without counting as moving. */
  unplace(): void { this.placed.fill(0); this.moves.fill(0); this.stillDirty = true; }

  private widen(): void {
    const g = <T extends Uint8Array | Uint32Array | Float32Array>(a: T): T => { const b = new (a.constructor as any)(a.length * 2); b.set(a); return b; };
    this.live = g(this.live); this.moves = g(this.moves); this.meshOf = g(this.meshOf); this.m = g(this.m); this.prev = g(this.prev); this.rows = g(this.rows); this.placed = g(this.placed);
  }

  /** Call once per picture, after everything has moved. */
  private commits = 0;
  private unused = new Set<number>();
  commit(): void {
    this.commits++; this.now = null; for (const id of this.unused) { const m = this.meshes[id]; if (m.uses) this.unused.delete(id); else if (this.commits - m.idle > 30) { this.unused.delete(id); if (m.room) { this.holes.push(m.room); this.meshes[id] = { root: 0, depth: 0, bounds: m.bounds, opaque: null, uses: 0, idle: 0, room: null }; } } }
    const t0 = performance.now(), still: number[] = [], moving: number[] = [];
    for (let i = 0; i < this.n; i++) if (this.live[i] && this.meshes[this.meshOf[i]].root !== EMPTY) (this.moves[i] ? moving : still).push(i);
    if (still.length > STILL || moving.length > MOVING) fail('world', `${still.length} still and ${moving.length} moving objects`, `keep below ${STILL} still and ${MOVING} moving ones: merge small static meshes, or set object.userData.rays = false on tiny things.`);
    if (this.stillDirty) {
      this.stillDirty = false;
      const r = this.tree(still, 1, 0, 'still');
      this.stillRoot = r.root; this.stillCount = still.length; this.stillDepth = r.depth; this.stillBox = r.box;
      this.gpu.device.queue.writeBuffer(this.inst, 0, this.rec, 0, still.length * REC);
    }
    const d = this.tree(moving, 1 + STILL, STILL, 'moving'), root = new Uint32Array(16), f = new Float32Array(root.buffer), side = (k: number, link: number, b: Float32Array) => {
      if (link === EMPTY) { f.set([1e30, 1e30, 1e30, 1e30], k * 4); f.set([1e30, 1e30], 8 + k * 2); }
      else { f.set([b[0], b[3], b[1], b[4]], k * 4); f.set([b[2], b[5]], 8 + k * 2); }
      root[12 + k] = link;
    };
    side(0, this.stillRoot, this.stillBox); side(1, d.root, d.box);
    this.gpu.device.queue.writeBuffer(this.nodes, 0, root);
    if (moving.length) this.gpu.device.queue.writeBuffer(this.inst, STILL * REC * 4, this.rec, STILL * REC, moving.length * REC);
    const deep = this.depth + Math.max(this.stillDepth, d.depth) + 3;
    if (deep > STACK) fail('world', `the scene's ray tree is ${deep} levels deep, more than ${STACK}`, 'a mesh has many overlapping or needle-thin triangles; simplify it.');
    this.stats.still = this.stillCount; this.stats.moving = moving.length; this.stats.ms = performance.now() - t0;
  }

  /** Builds one top tree and its instance records. */
  private tree(list: number[], nodeBase: number, recBase: number, which: 'still' | 'moving'): { root: number; depth: number; box: Float32Array } {
    const n = list.length;
    if (!n) { delete this.tops[which === 'still' ? 0 : 1]; return { root: EMPTY, depth: 0, box: new Float32Array(6) }; }
    const M = this.m, box = new Float32Array(n * 6);
    for (let k = 0; k < n; k++) {
      const i = list[k], b = this.meshes[this.meshOf[i]].bounds, o = i * 12, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], e = [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2];
      for (let r = 0; r < 3; r++) {
        const q = o + r * 4, x = M[q] * c[0] + M[q + 1] * c[1] + M[q + 2] * c[2] + M[q + 3], y = Math.abs(M[q]) * e[0] + Math.abs(M[q + 1]) * e[1] + Math.abs(M[q + 2]) * e[2] + 1e-4;
        box[k * 6 + r] = x - y; box[k * 6 + 3 + r] = x + y;
      }
    }
    const b2 = (this.scratch[which] = trees.buildBvh2(box, n, { reuse: this.scratch[which] })), e = trees.encodeBvh2(b2, 1), nodes = e.nodes;
    const link = (l: number) => (l >= 0x80000000 ? l + recBase * 16 : l + nodeBase) >>> 0;
    for (let i = 0; i < e.nodeCount; i++) { nodes[i * 16 + 12] = link(nodes[i * 16 + 12]); nodes[i * 16 + 13] = link(nodes[i * 16 + 13]); }
    if (e.nodeCount) this.gpu.device.queue.writeBuffer(this.nodes, nodeBase * 64, nodes as Uint32Array<ArrayBuffer>, 0, e.nodeCount * 16);
    const { rec, recU, prev: P, rows } = this;
    for (let k = 0; k < n; k++) {
      const i = list[e.order[k]], m = i * 12, o = (recBase + k) * REC;
      const a = M[m], b = M[m + 1], c = M[m + 2], d = M[m + 4], g = M[m + 5], f = M[m + 6], h = M[m + 8], j = M[m + 9], l = M[m + 10], x = M[m + 3], y = M[m + 7], z = M[m + 11];
      const A = g * l - f * j, B = f * h - d * l, C = d * j - g * h, s = 1 / (a * A + b * B + c * C);
      const r0 = A * s, r1 = (c * j - b * l) * s, r2 = (b * f - c * g) * s, r4 = B * s, r5 = (a * l - c * h) * s, r6 = (c * d - a * f) * s, r8 = C * s, r9 = (b * h - a * j) * s, r10 = (a * g - b * d) * s;
      rec[o] = r0; rec[o + 1] = r1; rec[o + 2] = r2; rec[o + 3] = -(r0 * x + r1 * y + r2 * z);
      rec[o + 4] = r4; rec[o + 5] = r5; rec[o + 6] = r6; rec[o + 7] = -(r4 * x + r5 * y + r6 * z);
      rec[o + 8] = r8; rec[o + 9] = r9; rec[o + 10] = r10; rec[o + 11] = -(r8 * x + r9 * y + r10 * z);
      recU[o + 12] = this.meshes[this.meshOf[i]].root; recU[o + 13] = i; recU[o + 14] = rows[i * 6]; recU[o + 15] = rows[i * 6 + 5];
      const src = this.placed[i] ? P : M;
      for (let q = 0; q < 12; q++) rec[o + 16 + q] = src[m + q];
      for (let q = 0; q < 4; q++) recU[o + 28 + q] = rows[i * 6 + 1 + q];
      for (let q = 0; q < 12; q++) P[m + q] = M[m + q];
      this.placed[i] = 1;
    }
    this.tops[which === 'still' ? 0 : 1] = { root: link(e.root), tree: { nodes, box: new Float32Array(nodes.buffer, nodes.byteOffset, nodes.length), at: nodeBase } };
    const f = b2.f32;
    return { root: link(e.root), depth: e.depth, box: new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]) };
  }

  /** True when nothing that can be seen stands between two points, as of the last picture. */
  clear(a: Point, b: Point): boolean { return (this.now ??= this.freeze()).clear(a, b, 0); }
  private now: Sight | null = null;
  /** Keeps what is there now, for `Sight`. `owners`: whose each instance is; without them nobody is asked whether he still stands there. */
  freeze(owners?: Map<number, Object3D>, root?: Object3D, but?: Sight): Sight {
    const tops: Top[] = [], still = this.tops[0], moving = this.tops[1];
    for (const [t, from, n] of [[still, 0, this.stillCount], [moving, STILL, this.stats.moving]] as const) {
      if (!t) continue; const top: Top = { root: t.root, tree: t.tree, first: from, rec: this.rec.slice(from * REC, (from + n) * REC), of: [] };
      for (let k = 0; k < n; k++) { const i = this.recU[(from + k) * REC + 13], { opaque } = this.meshes[this.meshOf[i]], o = owners?.get(i); top.of.push(opaque && (!owners || (o && !but?.knows(o))) ? { opaque, o: o ?? null } : null); } tops.push(top);
    }
    return new Sight(tops, root ?? null, but);
  }

  /** Gives the graphics memory back. */
  dispose(): void { for (const b of [this.nodes, this.tris, this.attrs, this.inst]) b.destroy(); }

  /** Bind these by name in any pass that includes TRACE_WGSL. */
  get resources(): Record<string, GPUBuffer> { return { bvhNodes: this.nodes, bvhTris: this.tris, bvhInst: this.inst, triAttrs: this.attrs }; }
}

type Point = { x: number; y: number; z: number };
/** One top tree as it was: `rec` holds the ways into the space of each instance, `of` its shape and whose it is; null for what does not count. */
interface Top { root: number; tree: Tree; first: number; rec: Float32Array; of: ({ opaque: Opaque; o: Object3D | null } | null)[] }
/**
 * What stood still at one moment, for cameras that look for a place: triangle by triangle, whatever is solid, a few microseconds. Leaves and lace hide as much as they cover,
 * glass hides nothing. It never asks the last picture, and is the same on every machine: what is in somebody's way must not depend on whether the game is being filmed or how well it is lit, or the
 * run would take another course. So whatever has moved since then, or has been taken away, is asked where it is now and does not count any more; what moves is the business of `g.world` (cars, doors)
 * and `g.people`.
 */
export class Sight {
  private tops: Top[]; private root: Object3D | null; private then = new Map<Object3D, { m: number[]; v: number; at: number; ok: boolean }>();
  constructor(tops: Top[], root: Object3D | null, before?: Sight) {
    this.root = root; for (const [o, w] of before?.then ?? []) if (this.hangs(o)) this.then.set(o, w);
    // Whoever has been taken away is forgotten, and everything of his with him: a game that builds a new scene every minute would hold all of them otherwise.
    const kept = (before?.tops ?? []).map((t) => ({ ...t, of: t.of.map((x) => (x && (!x.o || this.then.has(x.o)) ? x : null)) })); this.tops = [...kept, ...tops].filter((t) => t.of.some((x) => x));
    for (const t of tops) for (const x of t.of) if (x?.o && !this.then.has(x.o)) this.then.set(x.o, { m: x.o.matrixWorld.elements.slice(), v: (x.o as InstancedMesh).instanceMatrix?.version ?? 0, at: -1, ok: true });
  }
  knows(o: Object3D): boolean { return this.then.has(o); }
  private hangs(o: Object3D): boolean { let p: Object3D | null = o; while (p && p !== this.root) p = p.parent; return p === this.root; }
  /** Does it still stand where it stood? Asked once per step of the game, and only of what is in somebody's way. */
  private stands(o: Object3D, tick: number): boolean {
    const w = this.then.get(o)!; if (w.at === tick) return w.ok; w.at = tick; if (!this.hangs(o)) return (w.ok = false);
    o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; for (let i = 0; i < 16; i++) if (Math.abs(e[i] - w.m[i]) > 1e-3) return (w.ok = false);
    return (w.ok = ((o as InstancedMesh).instanceMatrix?.version ?? 0) === w.v);
  }
  clear(a: Point, b: Point, tick: number): boolean {
    let left = 1; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (const top of this.tops) {
      const R = top.rec; if (walk(top.tree, top.root, a.x, a.y, a.z, dx, dy, dz, (inst) => {
        const k = inst - top.first, x = top.of[k], o = k * REC; if (!x) return false; let asked = !x.o, gone = false;
        return through(x.opaque, R[o] * a.x + R[o + 1] * a.y + R[o + 2] * a.z + R[o + 3], R[o + 4] * a.x + R[o + 5] * a.y + R[o + 6] * a.z + R[o + 7], R[o + 8] * a.x + R[o + 9] * a.y + R[o + 10] * a.z + R[o + 11],
          R[o] * dx + R[o + 1] * dy + R[o + 2] * dz, R[o + 4] * dx + R[o + 5] * dy + R[o + 6] * dz, R[o + 8] * dx + R[o + 9] * dy + R[o + 10] * dz, (covers) => {
            if (!asked) { asked = true; gone = !this.stands(x.o!, tick); } if (gone) return true; left *= 1 - covers / 255; return left < 0.4;
          }) && !gone;
      })) return false;
    }
    return true;
  }
}

/** Where the nodes and triangles of a shape lie. */
interface Room { at: number; nodes: number; first: number; tris: number }
/** A top tree in main memory: nodes as the shader reads them, `at` = number of its first node. */
interface Tree { nodes: Uint32Array; box: Float32Array; at: number }
/** Follows the segment o..o+d, in the shape's own space, through everything of it that hides something, until `hit` says stop. It hears of each triangle how much it covers, 0-255. */
function through({ at, step, nodes: N, leaves: D }: Opaque, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, hit: (covers: number) => boolean): boolean {
  ox = (ox - at[0]) / step[0]; oy = (oy - at[1]) / step[1]; oz = (oz - at[2]) / step[2]; dx /= step[0]; dy /= step[1]; dz /= step[2]; const ix = 1 / (dx || 1e-18), iy = 1 / (dy || 1e-18), iz = 1 / (dz || 1e-18);
  for (let i = 0; i < N.length;) {
    const X = N[i], Y = N[i + 1], Z = N[i + 2], l = N[i + 3], x0 = ((X & 65535) - ox) * ix, x1 = ((X >>> 16) - ox) * ix, y0 = ((Y & 65535) - oy) * iy, y1 = ((Y >>> 16) - oy) * iy, z0 = ((Z & 65535) - oz) * iz, z1 = ((Z >>> 16) - oz) * iz;
    const past = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), 1) * 1.0000004, leaf = l >= 0x80000000; i = past && !leaf ? l * 4 : i + 4; if (past || !leaf) continue;
    const q = l - 0x80000000, n = D[q] & 255, first = q + 1 + n;
    for (let k = q + 1; k < first; k++) {
      const w = D[k], a = first + (w & 31) * 3, b = first + ((w >> 5) & 31) * 3, c = first + ((w >> 10) & 31) * 3, vx = D[a], vy = D[a + 1], vz = D[a + 2], ax = D[b] - vx, ay = D[b + 1] - vy, az = D[b + 2] - vz, bx = D[c] - vx, by = D[c + 1] - vy, bz = D[c + 2] - vz;
      const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (!det) continue;
      const f = 1 / det, tx = ox - vx, ty = oy - vy, tz = oz - vz, u = (tx * px + ty * py + tz * pz) * f; if (u < 0 || u > 1) continue;
      const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) * f; if (v < 0 || u + v > 1) continue;
      const h = (bx * qx + by * qy + bz * qz) * f; if (h > 0 && h < 1 && hit(w & 0x8000 ? D[q] >> 8 : 255)) return true;
    }
  }
  return false;
}
/** The same through a top tree. Its leaves give the numbers of things. */
function walk(t: Tree, root: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, leaf: (first: number, count: number) => boolean): boolean {
  if (root === EMPTY) return false; const N = t.nodes, F = t.box, ix = 1 / (dx || 1e-18), iy = 1 / (dy || 1e-18), iz = 1 / (dz || 1e-18), stack = [root];
  while (stack.length) {
    const l = stack.pop()!; if (l >= 0x80000000) { if (l !== EMPTY && leaf((l & 0x7fffffff) >>> 4, l & 15)) return true; continue; }
    const q = (l - t.at) * 16;
    for (let s = 0; s < 2; s++) {
      const p = q + s * 4, r = q + 8 + s * 2, x0 = (F[p] - ox) * ix, x1 = (F[p + 1] - ox) * ix, y0 = (F[p + 2] - oy) * iy, y1 = (F[p + 3] - oy) * iy, z0 = (F[r] - oz) * iz, z1 = (F[r + 1] - oz) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), 1); if (near <= far * 1.0000004) stack.push(N[q + 12 + s]);
    }
  }
  return false;
}
