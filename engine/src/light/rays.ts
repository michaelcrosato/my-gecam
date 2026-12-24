import type { Material } from 'three/webgpu';
import { fail } from '../core/errors.ts';
import type { Gpu } from '../gpu/gpu.ts';
import type { RayTarget, RayTriangles } from '../render/sync.ts';
import { type Bvh2, buildBvh2, encodeBvh2 } from './bvh/build.ts';
import { type BuiltMesh, buildMesh, TriFlag } from './bvh/pack.ts';
import { STACK } from './trace.ts';

const REC = 32; // floats per instance record
const STILL = 12000, MOVING = 4000; // room in the two top trees
const EMPTY = 0xffffffff;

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
  private meshes: { root: number; depth: number; bounds: Float32Array }[] = [];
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

  mesh(t: RayTriangles, materials: Material[]): number {
    const flags = new Uint32Array(Math.max(1, materials.length));
    materials.forEach((m, i) => { const lets = m.userData.surface?.lets ?? 0, cut = m.alphaTest > 0 || (m as any).alphaHash || lets > 0; flags[i] = ((cut ? TriFlag.Alpha : 0) | (m.userData.surface?.noShadow ? TriFlag.NoShadow : 0) | (Math.round((lets > 0 ? 1 - lets : m.userData.cover ?? 0.5) * 255) << 16)) >>> 0; });
    return this.upload(buildMesh({ pos: t.pos, nrm: t.nrm, uv: t.uv, mat: t.slot, matFlags: flags }, 'bvh2'));
  }

  upload(b: BuiltMesh): number {
    if (!b.triCount) { this.meshes.push({ root: EMPTY, depth: 0, bounds: new Float32Array(6) }); return this.meshes.length - 1; }
    const n = Math.max(1, b.nodeCount), at = this.nodeAt, q = this.gpu.device.queue, link = (l: number) => (l >= 0x80000000 ? l + this.triAt * 16 : l + at) >>> 0;
    this.nodes = this.grow(this.nodes, (at + n) * 64);
    this.tris = this.grow(this.tris, (this.triAt + b.triCount) * 48);
    this.attrs = this.grow(this.attrs, (this.triAt + b.triCount) * 24);
    for (let i = 0; i < b.nodeCount; i++) { b.nodes[i * 16 + 12] = link(b.nodes[i * 16 + 12]); b.nodes[i * 16 + 13] = link(b.nodes[i * 16 + 13]); }
    q.writeBuffer(this.nodes, at * 64, b.nodes as Uint32Array<ArrayBuffer>, 0, n * 16);
    q.writeBuffer(this.tris, this.triAt * 48, b.tris as Float32Array<ArrayBuffer>);
    q.writeBuffer(this.attrs, this.triAt * 24, b.attrs as Uint32Array<ArrayBuffer>);
    this.meshes.push({ root: link(b.root), depth: b.depth, bounds: b.bounds });
    this.depth = Math.max(this.depth, b.depth);
    this.nodeAt += n;
    this.triAt += b.triCount;
    this.stats.triangles = this.triAt;
    return this.meshes.length - 1;
  }

  add(mesh: number, rows: number[], m: ArrayLike<number>, at: number, tint = 0): number {
    const i = this.free.pop() ?? this.n++;
    if (i >= this.live.length) this.widen();
    this.live[i] = 1; this.moves[i] = 0; this.meshOf[i] = mesh; this.placed[i] = 0;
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

  drop(i: number): void { this.live[i] = 0; this.free.push(i); if (!this.moves[i]) this.stillDirty = true; }

  private widen(): void {
    const g = <T extends Uint8Array | Uint32Array | Float32Array>(a: T): T => { const b = new (a.constructor as any)(a.length * 2); b.set(a); return b; };
    this.live = g(this.live); this.moves = g(this.moves); this.meshOf = g(this.meshOf); this.m = g(this.m); this.prev = g(this.prev); this.rows = g(this.rows); this.placed = g(this.placed);
  }

  /** Call once per picture, after everything has moved. */
  commit(): void {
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
    if (!n) return { root: EMPTY, depth: 0, box: new Float32Array(6) };
    const M = this.m, box = new Float32Array(n * 6);
    for (let k = 0; k < n; k++) {
      const i = list[k], b = this.meshes[this.meshOf[i]].bounds, o = i * 12, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], e = [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2];
      for (let r = 0; r < 3; r++) {
        const q = o + r * 4, x = M[q] * c[0] + M[q + 1] * c[1] + M[q + 2] * c[2] + M[q + 3], y = Math.abs(M[q]) * e[0] + Math.abs(M[q + 1]) * e[1] + Math.abs(M[q + 2]) * e[2] + 1e-4;
        box[k * 6 + r] = x - y; box[k * 6 + 3 + r] = x + y;
      }
    }
    const b2 = (this.scratch[which] = buildBvh2(box, n, { reuse: this.scratch[which] })), e = encodeBvh2(b2, 1), nodes = e.nodes;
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
    const f = b2.f32;
    return { root: link(e.root), depth: e.depth, box: new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]) };
  }

  /** Gives the graphics memory back. */
  dispose(): void { for (const b of [this.nodes, this.tris, this.attrs, this.inst]) b.destroy(); }

  /** Bind these by name in any pass that includes TRACE_WGSL. */
  get resources(): Record<string, GPUBuffer> { return { bvhNodes: this.nodes, bvhTris: this.tris, bvhInst: this.inst, triAttrs: this.attrs }; }
}
