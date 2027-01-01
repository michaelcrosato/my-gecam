import type { BufferGeometry, InstancedMesh, Material, Object3D } from 'three/webgpu';
import { fail } from '../core/errors.ts';
import type { Gpu } from '../gpu/gpu.ts';
import type { RayTarget } from '../render/sync.ts';
import { blocks } from '../render/materials.ts';
import { type BuiltMesh, type Bvh2, type Opaque, type RayTriangles, type Top, treeCore, trees, TriFlag } from './bvh/core.ts';
import { Bending, reaches, takeRays } from './bvh/shapes.ts';
import { MOVING, PIECES, REC, STACK, THINGS } from './trace.ts';

const STILL = THINGS - MOVING, INNER = 0x80000000, EMPTY = 0xffffffff;
/** The upper tree over what stands still hangs in so many pieces, or twice as many as there are things: from there on more of them make rays hardly faster. */
const LOOK = 8000;
/** So few pieces are put in order in one go, about half a millisecond; and how long one picture may work on the lasting tree, milliseconds. */
const GO = 1024, SPELL = 1.2;
/** Pictures for which something has to stand still before it goes from the quick tree into the lasting one; and how much of that makes it worth building one: triangles, or things. */
const CALM = 30, MUCH = 1500, MANY = 16;
/** It is built anew as well once more than one in so many of its pieces have been cut out: a world begins with everything in it, and then half of it drives off. */
const HOLLOW = 4;
/** So many new things in one picture are a new place: they are not worked off beside the game. */
const CROWD = 1500;
/** From so many numbers on, shapes that nothing has any more give theirs back. */
const ENOUGH = THINGS / 2;

/** How each material of a shape stops traced light, for its triangles: TriFlag bits, and the share it stops. Null: what has it is not drawn. */
export function flagsOf(materials: readonly (Material | null)[]): Uint32Array {
  const flags = new Uint32Array(Math.max(1, materials.length));
  materials.forEach((m, i) => { if (!m) { flags[i] = TriFlag.Unseen; return; } const lets = m.userData.surface?.lets ?? 0, cut = m.alphaTest > 0 || (m as any).alphaHash || lets > 0; flags[i] = ((cut ? TriFlag.Alpha : 0) | (blocks(m).startsWith('n') ? TriFlag.NoShadow : 0) | (m.userData.shy ? TriFlag.Shy : 0) | (Math.round((lets > 0 ? 1 - lets : m.userData.cover ?? 0.5) * 255) << 16)) >>> 0; });
  return flags;
}

/** One shape on the card. */
interface Shape {
  /** Link of its tree among all nodes. */
  root: number; depth: number; bounds: Float32Array; opaque: Opaque | null; top: Top | null; uses: number; idle: number; room: Room | null;
  /** It waits for the first thing that has it: where that stands decides how it lies on the card. `kept`: the library goes on using these very lists. */
  waits: BuiltMesh | null; kept: boolean;
  /** So far from its own middle it lies on the card, and which thing is there by it alone, or -1: see `RayWorld`. `was`: that thing has gone, and nothing has the shape now; its number is held for it. */
  by: readonly [number, number, number]; own: number; was: number;
  /** Its corners move, and its tree goes along. */
  flex: Bending | null;
  /** Nobody will ask for it again: whoever it belongs to looks different by now. */
  old: boolean;
}

/**
 * Everything rays can hit. Each shape is on the card once, with a tree of its own; over them stands one that is made of two:
 *
 * - **The lasting tree** knows whatever stands still. Large things, a house, a road, a wood's floor, lie across each other, and a ray that had to go through each of them by itself would do most of its work twice. So this
 *   tree looks into them: it holds them in some thousand pieces, each a node of their own trees, sorted by where they are. It is built beside the game, a millisecond in every picture. What is taken away or begins to move
 *   until then is cut out of it at once, which takes a word for each of its pieces.
 * - **The quick tree** knows what moves and what has just come. It is small, and built for every picture.
 *
 * Most of a world is there once and is not turned: its first thing decides where the shape lies on the card (`land`), and rays go from the upper tree right on into it. Its triangles say whose they are. Everything else has to
 * be entered: the ray is turned into its space, and that costs as much as five nodes.
 *
 * A shape that nothing has any more stays where it is until another one needs the room. Stretches of road come and go with the distance, and so does every kind of car: making their trees again each time would hold a picture up
 * for as long as two take.
 */
export class RayWorld implements RayTarget {
  nodes: GPUBuffer;
  tris: GPUBuffer;
  attrs: GPUBuffer;
  readonly inst: GPUBuffer;
  private gpu: Gpu;
  private meshes: Shape[] = [];
  private holes: Room[] = [];
  used(id: number): boolean { return this.meshes[id].uses > 0; }
  has(id: number): boolean { const m = this.meshes[id]; return !!m && (!!m.room || m.root === EMPTY); }
  /** Whether there is memory for what was made of the library's shapes, so that the next world finds it. No answer depends on it. */
  keeps = true;
  /** Node 0 joins both trees; then come theirs, then those of the shapes. */
  private nodeAt = 1 + PIECES + MOVING;
  private triAt = 0;

  // Every thing by its number: is it there, does it move (1) or has it moved and rests again (2), its shape, its matrix, its rows in the material table and tint.
  private n = 0;
  private free: number[] = [];
  private live = new Uint8Array(1024);
  private moves = new Uint8Array(1024);
  private placed = new Uint8Array(1024);
  private meshOf = new Uint32Array(1024);
  private m = new Float32Array(1024 * 12);
  private rows = new Uint32Array(1024 * 6);
  /** Its place in the quick tree's list, or -1; when it came or moved last; the pieces of it in the lasting tree, from which on and how many; and a number that is another one after every change. */
  private spot = new Int32Array(1024).fill(-1);
  private since = new Uint32Array(1024);
  private from = new Uint32Array(1024);
  private much = new Uint32Array(1024);
  private stamp = new Uint32Array(1024);
  private stamps = 0;
  /** The change after which its record was last written. */
  private told = new Uint32Array(1024);
  private fresh: number[] = [];
  private quick: number[] = [];

  /** The lasting tree as it is on the card, and which of its words have to go there. */
  private lasting = { nodes: new Uint32Array(0), box: new Float32Array(0), count: 0, root: EMPTY, bounds: new Float32Array(6), slots: new Uint32Array(0), depth: 0, things: [] as number[] };
  private cuts: number[] = [];
  private cutAll = false;
  /** One that is being built. */
  private work: Generator<void, void, void> | null = null;
  private looked = 0;
  private stood = false;
  private rec = new Float32Array(THINGS * REC * 4);
  private recU = new Uint32Array(this.rec.buffer);
  /** What the quick tree is made in, picture after picture. `anew`: there are other things in it than when it was built, `age` pictures ago; `size`: half the surface of all its nodes at that time. */
  private bench = { rec: new Float32Array(MOVING * REC * 4), nodes: new Uint32Array(MOVING * 16), pieces: new Uint32Array(MOVING * 2), box: new Float32Array(MOVING * 6), tree: undefined as Bvh2 | undefined, anew: true, age: 0, size: 0 };
  private benchU = new Uint32Array(this.bench.rec.buffer);
  private benchF = new Float32Array(this.bench.nodes.buffer);
  readonly stats = { still: 0, moving: 0, triangles: 0, ms: 0 };

  constructor(gpu: Gpu) {
    this.gpu = gpu;
    this.nodes = gpu.buffer('ray nodes', (this.nodeAt + 65536) * 64);
    this.tris = gpu.buffer('ray triangles', 131072 * 48);
    this.attrs = gpu.buffer('ray attributes', 131072 * 24);
    this.inst = gpu.buffer('ray instances', (THINGS + MOVING) * REC * 16 + (PIECES + MOVING) * 8);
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

  mesh(t: RayTriangles, materials: Material[]): number { const id = this.lodge(trees.buildMesh(t, flagsOf(materials)), false); this.land(this.meshes[id], -1); return id; }
  /** The same for a shape as three.js has it: its tree may be there already. It goes to the card with the first thing that has it. `was`: the number it had before it changed, for which nobody will ask again. Whose corners move once will do so again: from then on it can `bend`. */
  shape(g: BufferGeometry, materials: readonly (Material | null)[], was = -1): number {
    const flags = flagsOf(materials), size = this.meshes[was]?.flex?.size; if (was >= 0) this.retire(was); if (was < 0 || !Bending.can(g)) { const b = takeRays(g, flags, this.keeps), P = g.attributes.position as any; if (was >= 0 || (P.version ?? P.data?.version) /* moved before anybody saw it: a bent copy of a shape has the ball of that */) reaches(g, b.bounds); return this.lodge(b, this.keeps && !!g.userData.keep); }
    const flex = new Bending(g, flags, size), id = this.lodge(flex.built, false); if (id !== this.none) this.meshes[id].flex = flex; return id;
  }
  /** Nobody will ask for this shape again. Its room is free as soon as the last thing that has it lets go: a trail that grows is another shape in every picture, and would fill the card. */
  retire(id: number): void { const m = this.meshes[id]; if (m.root === EMPTY || m === GONE) return; if (m.uses) m.old = true; else this.forget(id); }
  /** The corners of a shape have moved: what lies on the card goes along, in its place. False if that cannot be, then it is a new shape. Everything that has it is told of by `bent`. */
  bend(id: number, g: BufferGeometry): boolean {
    const { flex, room, waits, by, old } = this.meshes[id]; if (!flex || !room || waits || old /* there is another one of it: whoever still has this one takes that */ || !flex.follow(g, room.at, room.first, by)) return false; const { nodes, nodeCount, tris, attrs } = flex.built, { queue } = this;
    if (nodeCount) queue.writeBuffer(this.nodes, room.at * 64, nodes as Uint32Array<ArrayBuffer>, 0, nodeCount * 16); queue.writeBuffer(this.tris, room.first * 48, tris as Float32Array<ArrayBuffer>); if (flex.looks) queue.writeBuffer(this.attrs, room.first * 24, attrs as Uint32Array<ArrayBuffer>); return true;
  }
  /** This thing has a shape that has just bent. The lasting tree knows only where that was. */
  bent(i: number): void { if (this.meshes[this.meshOf[i]].root !== EMPTY) this.stirs(i); }

  /** What all shapes have of which nothing is drawn. */
  private none = -1;
  /** Finds it a place on the card. */
  private lodge(b: BuiltMesh, kept: boolean): number {
    if (!b.triCount && this.none >= 0) return this.none;
    const e: Shape = { root: EMPTY, depth: b.depth, bounds: b.bounds, opaque: b.opaque, top: b.top, uses: 0, idle: 0, room: null, waits: null, kept, by: ZERO, own: -1, was: -1, flex: null, old: false }; this.meshes.push(e); if (!b.triCount) return (this.none = this.meshes.length - 1);
    const n = Math.max(1, b.nodeCount), fits = (h: Room): boolean => h.nodes >= n && h.tris >= b.triCount; let fit = this.holes.findIndex(fits);
    // Then what is left of the buffers; then the smallest room of a shape that nothing has had for a while; and only then larger buffers.
    if (fit < 0 && ((this.nodeAt + n) * 64 > this.nodes.size || (this.triAt + b.triCount) * 48 > this.tris.size || (this.triAt + b.triCount) * 24 > this.attrs.size)) {
      let best = -1, least = Infinity; for (const id of this.unused) { const { room: h, idle } = this.meshes[id]; if (h && h.tris < least && this.commits - idle > 30 && fits(h)) { least = h.tris; best = id; } } if (best >= 0) { this.forget(best); fit = this.holes.length - 1; }
    }
    const room = fit < 0 ? { at: this.nodeAt, nodes: n, first: this.triAt, tris: b.triCount } : this.takes(fit, n, b.triCount);
    if (fit < 0) { this.nodeAt += n; this.triAt += b.triCount; this.nodes = this.grow(this.nodes, this.nodeAt * 64); this.tris = this.grow(this.tris, this.triAt * 48); this.attrs = this.grow(this.attrs, this.triAt * 24); }
    e.room = room; e.waits = b; e.root = linked(b.root, room); this.stats.triangles = this.triAt; return this.meshes.length - 1;
  }

  /** Nothing has had this shape for a while, and its room is wanted; or nothing ever will again. */
  private forget(id: number): void { const m = this.meshes[id]; this.unused.delete(id); if (m.was >= 0) this.free.push(m.was); if (m.room) this.gives(m.room); this.meshes[id] = GONE; }
  /** Free rooms that lie side by side are one, and it is the last in the list. */
  private gives({ at, nodes, first, tris }: Room): void {
    const { holes } = this; for (let k = holes.length; k--; ) { const h = holes[k]!, before = h.at + h.nodes === at && h.first + h.tris === first; if (!before && !(at + nodes === h.at && first + tris === h.first)) continue; if (before) { at = h.at; first = h.first; } nodes += h.nodes; tris += h.tris; holes.splice(k, 1); } holes.push({ at, nodes, first, tris });
  }
  /** As much of a free room as is wanted. The rest stays free. */
  private takes(k: number, nodes: number, tris: number): Room { const { holes } = this, h = holes[k]!; if (h.nodes === nodes || h.tris === tris) { holes.splice(k, 1); return h; } holes[k] = { at: h.at + nodes, nodes: h.nodes - nodes, first: h.first + tris, tris: h.tris - tris }; return { at: h.at, nodes, first: h.first, tris }; }

  /** Sends a shape to the card. If thing `i`, the first that has it, is only moved and not turned, the shape goes to where that stands, and the thing need not be entered. */
  private land(e: Shape, i: number): void {
    const b = e.waits, room = e.room; e.waits = null; if (!b || !room) return; const M = this.m, o = i * 12, own = i >= 0 && M[o] === 1 && M[o + 5] === 1 && M[o + 10] === 1 && !M[o + 1] && !M[o + 2] && !M[o + 4] && !M[o + 6] && !M[o + 8] && !M[o + 9];
    const [x, y, z] = (e.by = own ? [M[o + 3], M[o + 7], M[o + 11]] : ZERO), n = b.nodeCount, nodes = e.kept ? b.nodes.slice() : b.nodes, box = new Float32Array(nodes.buffer, nodes.byteOffset, nodes.length), q = this.gpu.device.queue; let { tris } = b;
    for (let k = 0; k < n; k++) { const l = k * 16 + 12; nodes[l] = linked(nodes[l], room); nodes[l + 1] = linked(nodes[l + 1], room); }
    if (own) {
      e.own = i; if (e.kept) tris = tris.slice(); const whose = new Uint32Array(tris.buffer, tris.byteOffset, tris.length); for (let k = 7; k < whose.length; k += 12) whose[k] = i;
      if (x || y || z) {
        for (let k = 0; k < tris.length; k += 12) { tris[k] += x; tris[k + 1] += y; tris[k + 2] += z; }
        for (let k = 0; k < n * 16; k += 16) { box[k] += x; box[k + 1] += x; box[k + 2] += y; box[k + 3] += y; box[k + 4] += x; box[k + 5] += x; box[k + 6] += y; box[k + 7] += y; box[k + 8] += z; box[k + 9] += z; box[k + 10] += z; box[k + 11] += z; }
      }
    }
    if (n) q.writeBuffer(this.nodes, room.at * 64, nodes as Uint32Array<ArrayBuffer>, 0, n * 16);
    q.writeBuffer(this.tris, room.first * 48, tris as Float32Array<ArrayBuffer>);
    q.writeBuffer(this.attrs, room.first * 24, b.attrs as Uint32Array<ArrayBuffer>);
  }

  add(mesh: number, rows: number[], m: ArrayLike<number>, at: number, tint = 0): number {
    const e = this.meshes[mesh], back = this.returns(e, m, at), i = back >= 0 ? back : this.number();
    if (i >= this.live.length) this.widen(); this.unused.delete(mesh);
    this.live[i] = 1; this.moves[i] = this.placed[i] = 0; this.meshOf[i] = mesh; e.uses++; this.stamp[i] = ++this.stamps; this.much[i] = 0; this.spot[i] = -1;
    for (let k = 0; k < 12; k++) this.m[i * 12 + k] = m[at + k];
    const r = i * 6;
    for (let k = 0; k < 5; k++) this.rows[r + k] = (rows[k * 2] ?? rows[0]) | ((rows[k * 2 + 1] ?? rows[0]) << 16);
    this.rows[r + 5] = tint; if (e.waits) this.land(e, i);
    if (e.root !== EMPTY) { this.hurry(i); this.fresh.push(i); this.stats.still++; }
    return i;
  }
  /** A number for a new thing. A shape that nothing has any more holds that of its thing, in case it comes back; whatever is a new shape in every picture, water or a flag, would use them all up within minutes. */
  private number(): number {
    if (!this.free.length && this.n >= ENOUGH) { const rest = this.n < THINGS - 1000 ? 30 : 1; for (const id of this.unused) { const m = this.meshes[id]; if (this.commits - m.idle <= rest) break; /* they lie in the order in which they fell idle: all others are younger */ if (m.was < 0) continue; this.forget(id); if (this.free.length >= 256) break; } }
    return this.free.pop() ?? this.n++;
  }
  /** The thing by which alone a shape was there stands where it stood: then all is as it was. Else its number is free. */
  private returns(e: Shape, m: ArrayLike<number>, at: number): number {
    const i = e.was; if (i < 0) return -1; e.was = -1; for (let k = 0; k < 12; k++) if (this.m[i * 12 + k] !== Math.fround(m[at + k])) { this.free.push(i); return -1; } e.own = i; return i;
  }
  /** Into the quick tree. */
  private hurry(i: number): void { this.bench.anew = true; this.spot[i] = this.quick.length; this.quick.push(i); this.since[i] = this.commits; }
  private leave(i: number): void { this.bench.anew = true; const k = this.spot[i], last = this.quick.pop()!; if (last !== i) { this.quick[k] = last; this.spot[last] = k; } this.spot[i] = -1; }

  move(i: number, m: ArrayLike<number>, at: number): void {
    const o = i * 12, M = this.m; let same = true;
    for (let k = 0; k < 12; k++) if (M[o + k] !== Math.fround(m[at + k])) { same = false; M[o + k] = m[at + k]; }
    if (same) return; const e = this.meshes[this.meshOf[i]]; if (e.own === i) e.own = -1; if (e.root === EMPTY) this.stamp[i] = ++this.stamps; else this.stirs(i);
  }
  /** It is not where it was: out of the lasting tree, into the quick one. */
  private stirs(i: number): void {
    this.stamp[i] = ++this.stamps; if (this.placed[i] && this.moves[i] !== 1) { if (this.moves[i]) this.rest--; this.moves[i] = 1; this.stats.still--; this.stats.moving++; }
    if (this.spot[i] < 0) { this.cut(i); this.hurry(i); } else this.since[i] = this.commits;
  }

  drop(i: number): void {
    const id = this.meshOf[i], e = this.meshes[id], last = --e.uses === 0, kept = last && !e.old; if (kept) { e.idle = this.commits; this.unused.add(id); } if (kept && e.own === i) e.was = i; else this.free.push(i); if (e.own === i) e.own = -1; this.live[i] = 0; this.stamp[i] = ++this.stamps; if (e.root === EMPTY) return;
    if (this.moves[i] === 1) this.stats.moving--; else { this.stats.still--; if (this.moves[i]) this.rest--; } if (this.spot[i] < 0) this.cut(i); else this.leave(i); if (last && e.old) this.forget(id);
  }
  /** Takes it out of the lasting tree: where its pieces hung, nothing is any more. */
  private cut(i: number): void {
    const { lasting: L, cuts } = this, n = this.much[i], f = this.from[i]; this.much[i] = 0; this.lost += n; if (n > 64) this.cutAll = true;
    for (let p = f; p < f + n; p++) { const slot = L.slots[p]; if (slot === EMPTY) L.root = EMPTY; else { const w = (slot >>> 1) * 16 + 12 + (slot & 1); L.nodes[w] = EMPTY; if (!this.cutAll) cuts.push(w); } }
  }

  private widen(): void {
    const g = <T extends Uint8Array | Uint32Array | Int32Array | Float32Array>(a: T): T => { const b = new (a.constructor as any)(a.length * 2); b.set(a); return b; };
    this.live = g(this.live); this.moves = g(this.moves); this.placed = g(this.placed); this.meshOf = g(this.meshOf); this.m = g(this.m); this.rows = g(this.rows); this.spot = g(this.spot); this.since = g(this.since); this.from = g(this.from); this.much = g(this.much); this.stamp = g(this.stamp); this.told = g(this.told);
  }

  /** Pieces that have been cut out of the lasting tree since it was built. The branches on which they hung are still there, and every ray looks into them for nothing: with nearly all of it gone it had half as much to do again as in a new tree. */
  private lost = 0;
  /** How many have moved and stand still again. They count as still, but not for what may stand there from the start. */
  private rest = 0;
  private commits = 0;
  private unused = new Set<number>();
  /** Call once per picture, after everything has moved. */
  commit(): void {
    this.commits++; this.now = null;
    const t0 = performance.now(), { stats, queue } = this; if (stats.still - this.rest > STILL || stats.moving > MOVING || this.n > THINGS) fail('world', `${stats.still} still and ${stats.moving} moving objects`, `keep below ${STILL} still and ${MOVING} moving ones: merge small static meshes, or set object.userData.rays = false on tiny things.`);
    const came = this.fresh.length; for (const i of this.fresh) this.placed[i] = 1; this.fresh.length = 0;
    // The first picture, or a whole new place, or more than the quick tree has room for: then at once, and whatever moves is cut out again soon enough.
    if (!this.stood || came > CROWD || this.quick.length > MOVING) { this.stood = true; this.work = null; for (const _ of this.settle(0)) void _; }
    else {
      if (!this.work && this.commits - this.looked >= 15) { this.looked = this.commits; let triangles = 0, things = 0; for (const i of this.quick) if (this.commits - this.since[i] >= CALM) { things++; triangles += this.meshes[this.meshOf[i]].room?.tris ?? 0; } if (triangles >= MUCH || things >= MANY || this.lost * HOLLOW > this.lasting.slots.length) this.work = this.settle(CALM); }
      while (this.work && performance.now() - t0 < SPELL) if (this.work.next().done) this.work = null;
    }
    const L = this.lasting; if (this.cutAll) queue.writeBuffer(this.nodes, 64, L.nodes as Uint32Array<ArrayBuffer>, 0, L.count * 16); else for (const w of this.cuts) queue.writeBuffer(this.nodes, 64 + w * 4, L.nodes as Uint32Array<ArrayBuffer>, w, 1); this.cuts.length = 0; this.cutAll = false;
    const q = this.hasten(), root = new Uint32Array(16), f = new Float32Array(root.buffer), side = (k: number, link: number, b: ArrayLike<number>): void => {
      if (link === EMPTY) { f.set([1e30, 1e30, 1e30, 1e30], k * 4); f.set([1e30, 1e30], 8 + k * 2); }
      else { f.set([b[0], b[3], b[1], b[4]], k * 4); f.set([b[2], b[5]], 8 + k * 2); }
      root[12 + k] = link;
    };
    side(0, L.root, L.bounds); side(1, q.root, q.bounds); queue.writeBuffer(this.nodes, 0, root); const deep = Math.max(L.depth, q.depth) + 2;
    if (deep > STACK) fail('world', `the scene's ray tree is ${deep} levels deep, more than ${STACK}`, 'a mesh has many overlapping or needle-thin triangles; simplify it.');
    stats.ms = performance.now() - t0;
  }
  private get queue(): GPUQueue { return this.gpu.device.queue; }

  /** Where a thing reaches in the world: its shape's box in the shape's own space, turned with it. */
  private reach(i: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Float32Array, o: number): void {
    const M = this.m, q = i * 12, a = (x0 + x1) / 2, b = (y0 + y1) / 2, c = (z0 + z1) / 2, d = (x1 - x0) / 2, e = (y1 - y0) / 2, f = (z1 - z0) / 2;
    for (let r = 0, k = q; r < 3; r++, k += 4) { const A = M[k], B = M[k + 1], C = M[k + 2], x = A * a + B * b + C * c + M[k + 3], y = Math.abs(A) * d + Math.abs(B) * e + Math.abs(C) * f + 1e-4; out[o + r] = x - y; out[o + 3 + r] = x + y; }
  }
  /** What the card knows of a thing: the way from the world into the space in which its shape lies there, its tint and its rows in the material table. */
  private record(i: number, rec: Float32Array, U: Uint32Array, o: number): void {
    const M = this.m, { rows } = this, m = i * 12, r = i * 6, [X, Y, Z] = this.meshes[this.meshOf[i]].by; into(M, m, rec, o); rec[o + 3] += X; rec[o + 7] += Y; rec[o + 11] += Z;
    U[o + 12] = rows[r]; U[o + 13] = rows[r + 5]; for (let k = 0; k < 4; k++) U[o + 16 + k] = rows[r + 1 + k];
  }

  /** The tree over what moves and what has just come. As long as these are the same things it keeps its branches, and only their boxes are measured again; once these have grown into each other it is built anew. */
  private hasten(): { root: number; bounds: Float32Array; depth: number } {
    const { quick, bench: Q, queue } = this, n = quick.length; if (!n) return { root: EMPTY, bounds: this.lasting.bounds, depth: 0 };
    for (let k = 0; k < n; k++) { const i = quick[k], b = this.meshes[this.meshOf[i]].bounds; this.reach(i, b[0], b[1], b[2], b[3], b[4], b[5], Q.box, k * 6); }
    if (Q.anew || ++Q.age > 30 || measured(Q.tree!, Q.box) > Q.size * 1.1) { Q.tree = trees.buildBvh2(Q.box, n, { reuse: Q.tree }); Q.size = measured(Q.tree, Q.box); Q.anew = false; Q.age = 0; }
    const b2 = Q.tree!, base = 1 + PIECES; let deep = 0;
    const t = trees.plant(b2, Q.nodes, this.benchF, 0, base, (first, _, depth) => {
      const k = b2.order[first], i = quick[k], e = this.meshes[this.meshOf[i]]; deep = Math.max(deep, depth + e.depth);
      if (e.own === i) { if (this.told[i] !== this.stamp[i]) { this.told[i] = this.stamp[i]; this.record(i, this.rec, this.recU, i * REC * 4); queue.writeBuffer(this.inst, i * REC * 16, this.rec, i * REC * 4, REC * 4); } return e.root; }
      this.record(i, Q.rec, this.benchU, k * REC * 4); Q.pieces[k * 2] = THINGS + k; Q.pieces[k * 2 + 1] = e.root; return (INNER | ((PIECES + k) << 4) | 15) >>> 0;
    }), f = b2.f32;
    queue.writeBuffer(this.inst, THINGS * REC * 16, Q.rec, 0, n * REC * 4); queue.writeBuffer(this.inst, (THINGS + MOVING) * REC * 16 + PIECES * 8, Q.pieces, 0, n * 2); if (t.nodes) queue.writeBuffer(this.nodes, base * 64, Q.nodes, 0, t.nodes * 16);
    return { root: t.root, bounds: new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]), depth: deep };
  }

  /** Nothing stands still any more. */
  private bare(): void { Object.assign(this.lasting, { count: 0, root: EMPTY, depth: 0, things: [], slots: new Uint32Array(0) }); this.lost = 0; }
  /** Builds the lasting tree anew, over what is in it and whatever has stood still for so many pictures. Stops between two parts of the work. */
  private *settle(rest: number): Generator<void, void, void> {
    const { meshes, meshOf, commits } = this, who = this.lasting.things.filter((i) => this.live[i] && this.much[i]); for (const i of this.quick) if (commits - this.since[i] >= rest) who.push(i);
    const N = who.length, stamps = Uint32Array.from(who, (i) => this.stamp[i]), most = Math.min(PIECES, Math.max(LOOK, N * 2)); if (!N) { return this.bare(); }
    // How large a node has to be to be opened: counted by its size in steps of a fifth, as they stand in the upper bits of a number.
    const sizes = new Float32Array(N), bins = new Uint32Array(1024), f1 = new Float32Array(1), u1 = new Uint32Array(f1.buffer), M = this.m;
    for (let k = 0; k < N; k++) {
      const i = who[k], { top: t, flex, by } = meshes[meshOf[i]], o = i * 12; if (!t) continue; if (flex?.stale) { trees.measure(flex.built, by); flex.stale = false; } sizes[k] = Math.max(M[o] ** 2 + M[o + 4] ** 2 + M[o + 8] ** 2, M[o + 1] ** 2 + M[o + 5] ** 2 + M[o + 9] ** 2, M[o + 2] ** 2 + M[o + 6] ** 2 + M[o + 10] ** 2);
      for (let j = 0, s = sizes[k]; j < t.count; j++) { f1[0] = t.area[j] * s; bins[u1[0] >>> 21]++; }
    }
    let bin = 1024, sum = N; while (bin > 0 && sum + bins[bin - 1] <= most) sum += bins[--bin]; u1[0] = (bin << 21) >>> 0; const least = f1[0], limit = bin >= 1020 ? Infinity : least; yield;
    // The pieces: whose, which node, where in the world, and how many levels lie below.
    const whose = new Uint32Array(sum), link = new Uint32Array(sum), box = new Float32Array(sum * 6), below = new Uint8Array(sum), from = new Uint32Array(N + 1); let P = 0;
    for (let k = 0; k < N; k++) {
      const i = who[k], e = meshes[meshOf[i]], t = e.top, b = e.bounds; from[k] = P; if (!this.live[i] || this.stamp[i] !== stamps[k]) continue; /* gone or moved since they were counted, and its number may be somebody else's: it is in the quick tree */ let n = 0; if (t) while (n < t.count && Math.fround(t.area[n] * sizes[k]) >= limit) n++;
      if (!n) { whose[P] = i; link[P] = e.root; below[P] = e.depth; this.reach(i, b[0], b[1], b[2], b[3], b[4], b[5], box, P * 6); P++; }
      for (let j = 0; j < n * 2; j++) { const on = t!.next[j]; if (on >= 0 && on < n) continue; const B = t!.box, q = j * 6; whose[P] = i; link[P] = linked(t!.link[j], e.room!); below[P] = t!.below[j]; this.reach(i, B[q], B[q + 1], B[q + 2], B[q + 3], B[q + 4], B[q + 5], box, P * 6); P++; }
    }
    from[N] = P; if (!P) { return this.bare(); } yield;
    // First roughly, then heap by heap. Things that lie where they are go on from here in their own nodes; for the others stands an entry: which one, and with which node to begin.
    const rough = calm.buildBvh2(box, P, { stop: GO }), nodes = new Uint32Array(Math.max(1, P) * 16), F = new Float32Array(nodes.buffer), slots = new Uint32Array(P), pieces = new Uint32Array(P * 2), roots = new Map<number, number>(), levels = new Map<number, number>(); let at = 0, entries = 0, deep = 0; yield;
    for (let q = 0; q < rough.nodeCount; q++) {
      const first = rough.u32[q * 8 + 3], n = rough.u32[q * 8 + 7]; if (!n) continue; const own = rough.order.subarray(first, first + n), part = new Float32Array(n * 6); for (let k = 0; k < n; k++) for (let j = 0, o = own[k] * 6; j < 6; j++) part[k * 6 + j] = box[o + j];
      const b2 = calm.buildBvh2(part, n); let most = 0; const t = calm.plant(b2, nodes, F, at, 1, (i, _, depth, slot) => {
        const p = own[b2.order[i]], thing = whose[p]; slots[p] = slot < 0 ? EMPTY : slot; most = Math.max(most, depth + below[p]); if (meshes[meshOf[thing]].own === thing) return link[p]; pieces[entries * 2] = thing; pieces[entries * 2 + 1] = link[p]; return (INNER | (entries++ << 4) | 15) >>> 0;
      });
      at += t.nodes; roots.set(first, t.root); levels.set(first, most); yield;
    }
    const over = calm.plant(rough, nodes, F, at, 1, (first, n, depth, slot) => { deep = Math.max(deep, depth + levels.get(first)!); if (n === 1 && slot >= 0) slots[rough.order[first]] = slot; return roots.get(first)!; }), f = rough.f32; at += over.nodes; yield;
    // It takes the place of the last one. Whatever has gone or moved meanwhile is cut out of it again.
    const L = this.lasting, { queue } = this; for (const i of L.things) this.much[i] = 0; L.nodes = nodes; L.box = F; L.count = at; L.root = over.root; L.bounds = new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]); L.slots = slots; L.depth = deep; L.things = who; this.lost = 0; this.cuts.length = 0; this.cutAll = false;
    let lo = Infinity, hi = -1; for (let k = 0; k < N; k++) {
      const i = who[k]; this.from[i] = from[k]; this.much[i] = from[k + 1] - from[k]; if (!this.live[i] || this.stamp[i] !== stamps[k]) { this.cut(i); continue; } if (this.spot[i] >= 0) this.leave(i); if (this.moves[i] === 1) { this.moves[i] = 2; this.rest++; this.stats.moving--; this.stats.still++; } this.told[i] = this.stamp[i]; this.record(i, this.rec, this.recU, i * REC * 4); lo = Math.min(lo, i); hi = Math.max(hi, i);
    }
    if (hi >= 0) queue.writeBuffer(this.inst, lo * REC * 16, this.rec, lo * REC * 4, (hi - lo + 1) * REC * 4); if (entries) queue.writeBuffer(this.inst, (THINGS + MOVING) * REC * 16, pieces, 0, entries * 2); if (at) queue.writeBuffer(this.nodes, 64, nodes, 0, at * 16); this.cuts.length = 0; this.cutAll = false;
  }

  /** True when nothing that can be seen stands between two points, as of the last picture. */
  clear(a: Point, b: Point): boolean { return (this.now ??= this.freeze()).clear(a, b, 0); }
  private now: Sight | null = null;
  /** Keeps what is there now, for `Sight`. `owners`: whose each thing is; without them nobody is asked whether he still stands there. */
  freeze(owners?: Map<number, Object3D>, root?: Object3D, but?: Sight): Sight {
    const list: number[] = []; for (let i = 0; i < this.n; i++) if (this.live[i] && this.meshes[this.meshOf[i]].opaque) { const o = owners?.get(i), m = this.meshes[this.meshOf[i]]; if (owners && (!o || but?.knows(o))) continue; if (o && m.flex?.past) m.opaque = m.flex.shade((o as InstancedMesh).geometry); /* as if no picture had been taken since its corners moved for the first time */ list.push(i); }
    if (!list.length) return new Sight([], root ?? null, but); const n = list.length, box = new Float32Array(n * 6); list.forEach((i, k) => { const b = this.meshes[this.meshOf[i]].bounds; this.reach(i, b[0], b[1], b[2], b[3], b[4], b[5], box, k * 6); });
    const e = trees.encodeBvh2(trees.buildBvh2(box, n), 1), rec = new Float32Array(n * 12), of: Seen['of'] = []; for (let k = 0; k < n; k++) { const i = list[e.order[k]]; into(this.m, i * 12, rec, k * 12); of.push({ opaque: this.meshes[this.meshOf[i]].opaque!, o: owners?.get(i) ?? null }); }
    return new Sight([{ root: e.root, tree: { nodes: e.nodes, box: new Float32Array(e.nodes.buffer, e.nodes.byteOffset, e.nodes.length) }, rec, of }], root ?? null, but);
  }

  /** Gives the graphics memory back. */
  dispose(): void { for (const b of [this.nodes, this.tris, this.attrs, this.inst]) b.destroy(); }

  /** Bind these by name in any pass that includes TRACE_WGSL. */
  get resources(): Record<string, GPUBuffer> { return { bvhNodes: this.nodes, bvhTris: this.tris, bvhInst: this.inst, triAttrs: this.attrs }; }
}
/** Trees that are built between two pictures: they must not share working memory with those that are built for each. */
const calm = treeCore(), ZERO: readonly [number, number, number] = [0, 0, 0];
/** What stands where a shape was that has made room. */
const GONE: Shape = Object.freeze({ root: 0, depth: 0, bounds: new Float32Array(6), opaque: null, top: null, uses: 0, idle: 0, room: null, waits: null, kept: false, by: ZERO, own: -1, was: -1, flex: null, old: true });
/** Measures all nodes of a tree, from the leaves up, round boxes that have moved. Gives half the surface of all of them together: what a ray has to do with a tree grows with that. */
function measured({ f32: f, u32: u, nodeCount, order }: Bvh2, box: Float32Array): number {
  let sum = 0; for (let o = (nodeCount - 1) * 8; o >= 0; o -= 8) { // the two sides of a node always lie behind it
    const a = u[o + 3], n = u[o + 7]; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    if (n) for (let i = a; i < a + n; i++) { const p = order[i] * 6; x0 = Math.min(x0, box[p]); y0 = Math.min(y0, box[p + 1]); z0 = Math.min(z0, box[p + 2]); x1 = Math.max(x1, box[p + 3]); y1 = Math.max(y1, box[p + 4]); z1 = Math.max(z1, box[p + 5]); }
    else { const l = a * 8, r = l + 8; x0 = Math.min(f[l], f[r]); y0 = Math.min(f[l + 1], f[r + 1]); z0 = Math.min(f[l + 2], f[r + 2]); x1 = Math.max(f[l + 4], f[r + 4]); y1 = Math.max(f[l + 5], f[r + 5]); z1 = Math.max(f[l + 6], f[r + 6]); }
    f[o] = x0; f[o + 1] = y0; f[o + 2] = z0; f[o + 4] = x1; f[o + 5] = y1; f[o + 6] = z1; const x = x1 - x0, y = y1 - y0, z = z1 - z0; sum += x * y + y * z + z * x;
  }
  return sum;
}
/** A link of a shape's own tree, as it counts among all nodes and triangles. */
const linked = (l: number, { at, first }: Room): number => (l >= INNER ? l + first * 16 : l + at) >>> 0;
/** The way back of a 3x4 matrix. */
function into(M: Float32Array, m: number, rec: Float32Array, o: number): void {
  const a = M[m], b = M[m + 1], c = M[m + 2], d = M[m + 4], g = M[m + 5], f = M[m + 6], h = M[m + 8], j = M[m + 9], l = M[m + 10], x = M[m + 3], y = M[m + 7], z = M[m + 11];
  const A = g * l - f * j, B = f * h - d * l, C = d * j - g * h, whole = a * A + b * B + c * C, s = 1 / whole;
  if (!(Math.abs(whole) > 1e-30)) { rec.fill(0, o, o + 12); rec[o + 3] = rec[o + 7] = rec[o + 11] = 1e30; return; } // pressed flat, or shrunk to nothing: no way leads back, and every ray passes it by
  const r0 = A * s, r1 = (c * j - b * l) * s, r2 = (b * f - c * g) * s, r4 = B * s, r5 = (a * l - c * h) * s, r6 = (c * d - a * f) * s, r8 = C * s, r9 = (b * h - a * j) * s, r10 = (a * g - b * d) * s;
  rec[o] = r0; rec[o + 1] = r1; rec[o + 2] = r2; rec[o + 3] = -(r0 * x + r1 * y + r2 * z);
  rec[o + 4] = r4; rec[o + 5] = r5; rec[o + 6] = r6; rec[o + 7] = -(r4 * x + r5 * y + r6 * z);
  rec[o + 8] = r8; rec[o + 9] = r9; rec[o + 10] = r10; rec[o + 11] = -(r8 * x + r9 * y + r10 * z);
}

type Point = { x: number; y: number; z: number };
/** A tree over the things that stood there at one moment: `rec` holds the ways into the space of each, 12 numbers, `of` its shape and whose it is; null for what does not count any more. */
interface Seen { root: number; tree: Tree; rec: Float32Array; of: ({ opaque: Opaque; o: Object3D | null } | null)[] }
/**
 * What stood still at one moment, for cameras that look for a place: triangle by triangle, whatever is solid, a few microseconds. Leaves and lace hide as much as they cover,
 * glass hides nothing. It never asks the last picture, and is the same on every machine: what is in somebody's way must not depend on whether the game is being filmed or how well it is lit, or the
 * run would take another course. So whatever has moved since then, or has been taken away, is asked where it is now and does not count any more; what moves is the business of `g.world` (cars, doors)
 * and `g.people`.
 */
export class Sight {
  private tops: Seen[]; private root: Object3D | null; private then = new Map<Object3D, { m: number[]; v: number; at: number; ok: boolean }>();
  constructor(tops: Seen[], root: Object3D | null, before?: Sight) {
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
        const x = top.of[inst], o = inst * 12; if (!x) return false; let asked = !x.o, gone = false, last = -1;
        return through(x.opaque, R[o] * a.x + R[o + 1] * a.y + R[o + 2] * a.z + R[o + 3], R[o + 4] * a.x + R[o + 5] * a.y + R[o + 6] * a.z + R[o + 7], R[o + 8] * a.x + R[o + 9] * a.y + R[o + 10] * a.z + R[o + 11],
          R[o] * dx + R[o + 1] * dy + R[o + 2] * dz, R[o + 4] * dx + R[o + 5] * dy + R[o + 6] * dz, R[o + 8] * dx + R[o + 9] * dy + R[o + 10] * dz, (covers, far) => {
            if (!asked) { asked = true; gone = !this.stands(x.o!, tick); } if (gone) return true; if (covers < 255 && Math.abs(far - last) < 1e-7) return false; /* the edge between two triangles belongs to both: a curtain hangs there once */ last = far; left *= 1 - covers / 255; return left < 0.4;
          }) && !gone;
      })) return false;
    }
    return true;
  }
}

/** Where the nodes and triangles of a shape lie. */
interface Room { at: number; nodes: number; first: number; tris: number }
/** Such a tree in main memory: nodes as the shader reads them. */
interface Tree { nodes: Uint32Array; box: Float32Array }
/** Follows the segment o..o+d, in the shape's own space, through everything of it that hides something, until `hit` says stop. It hears of each triangle how much it covers, 0-255, and how far along it is met, 0-1. */
function through({ at, step, nodes: N, leaves: D }: Opaque, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, hit: (covers: number, far: number) => boolean): boolean {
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
      const h = (bx * qx + by * qy + bz * qz) * f; if (h > 0 && h < 1 && hit(w & 0x8000 ? D[q] >> 8 : 255, h)) return true;
    }
  }
  return false;
}
/** The same through a top tree. Its leaves give the numbers of things. */
function walk(t: Tree, root: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, leaf: (first: number, count: number) => boolean): boolean {
  if (root === EMPTY) return false; const N = t.nodes, F = t.box, ix = 1 / (dx || 1e-18), iy = 1 / (dy || 1e-18), iz = 1 / (dz || 1e-18), stack = [root];
  while (stack.length) {
    const l = stack.pop()!; if (l >= 0x80000000) { if (l !== EMPTY && leaf((l & 0x7fffffff) >>> 4, l & 15)) return true; continue; }
    const q = l * 16;
    for (let s = 0; s < 2; s++) {
      const p = q + s * 4, r = q + 8 + s * 2, x0 = (F[p] - ox) * ix, x1 = (F[p + 1] - ox) * ix, y0 = (F[p + 2] - oy) * iy, y1 = (F[p + 3] - oy) * iy, z0 = (F[r] - oz) * iz, z1 = (F[r + 1] - oz) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), 1); if (near <= far * 1.0000004) stack.push(N[q + 12 + s]);
    }
  }
  return false;
}
