import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three/webgpu';
import { aside, type Asked } from '../../core/aside.ts';
import { type Body, type BuiltMesh, type Corners, type Raw, type RayTriangles, treeCore, trees } from './core.ts';

/**
 * Every shape with its two trees: what rays need of it, and what bodies need. While a world is being built they are asked for as soon as a shape is known, and
 * helpers beside the page's thread make them; whoever cannot wait gets his at once. A shape of the library keeps what was made of it: the next world finds it there.
 */
const far = aside('trees', treeCore);

const SCALE = new Map<unknown, number>([[Int8Array, 127], [Uint8Array, 255], [Uint8ClampedArray, 255], [Int16Array, 32767], [Uint16Array, 65535], [Int32Array, 2147483647], [Uint32Array, 4294967295]]);
function corners(a: BufferAttribute | InterleavedBufferAttribute | undefined): Corners | null {
  if (!a) return null; const woven = a as InterleavedBufferAttribute, plain = a as BufferAttribute, array = (woven.isInterleavedBufferAttribute ? woven.data.array : plain.array) as ArrayLike<number>;
  return { array, stride: woven.isInterleavedBufferAttribute ? woven.data.stride : plain.itemSize, at: woven.isInterleavedBufferAttribute ? woven.offset : 0, scale: a.normalized ? SCALE.get(array.constructor) ?? 0 : 0 };
}
/** A shape without three.js: what is drawn of it, and which material each part has. `whole`: it has only one, then three.js draws all of it, whatever its parts say. */
export function raw(g: BufferGeometry, whole = false): Raw {
  const P = g.attributes.position, I = g.index, r = g.drawRange, total = I ? I.count : P.count, from = Math.min(r.start, total), to = Math.min(total, r.start + r.count);
  return { position: corners(P as BufferAttribute)!, normal: corners(g.attributes.normal as BufferAttribute), uv: corners(g.attributes.uv as BufferAttribute), index: I ? I.array : null, from, to, groups: g.groups.length && !whole ? g.groups.map((q) => [q.start, q.count, q.materialIndex ?? 0] as const) : [[from, to - from, 0]] };
}
/** The same as something one can send: with lists of its own, which are given away. The three.js shape keeps its own. */
function parcel(g: BufferGeometry, body: boolean, whole = false): { shape: Raw; move: Transferable[] } {
  const q = raw(g, whole), copies = new Map<unknown, ArrayLike<number>>(), copy = <T extends ArrayLike<number> | null>(a: T): T => { if (!a) return a; let c = copies.get(a); if (!c) copies.set(a, (c = (a as unknown as Float32Array).slice())); return c as T; }, own = (c: Corners | null) => c && { ...c, array: copy(c.array) };
  const shape: Raw = { ...q, position: own(q.position)!, normal: body ? null : own(q.normal), uv: body ? null : own(q.uv), index: copy(q.index) }; return { shape, move: [...copies.values()].map((a) => (a as Float32Array).buffer as ArrayBuffer) };
}
/** Triangles in it. */
export const many = (g: BufferGeometry): number => (g.index ?? g.attributes.position).count / 3;
/** Another number as soon as corners, order, the drawn part or the parts of a shape are others, or the very lists they stand in. Interleaved corners carry their version one level down. Asked for everything in every picture: no lists are made here. `several`: whoever wears it has a list of materials, and then it matters which part has which. */
export function stateOf(g: BufferGeometry, several = false): number {
  const { start, count } = g.drawRange, P = g.attributes.position as any, I = g.index as any, p = P.version ?? P.data?.version ?? 0, i = I?.version ?? 0, parts = g.groups.length; let s = (g as { gcState?: State }).gcState; // written down at the shape: to look thousands of them up takes longer than to compare them
  if (!s) (g as { gcState?: State }).gcState = s = { P, I, p, i, start, count, parts, n: ++news }; else if (s.P !== P || s.I !== I || s.p !== p || s.i !== i || s.start !== start || s.count !== count || s.parts !== parts) { s.P = P; s.I = I; s.p = p; s.i = i; s.start = start; s.count = count; s.parts = parts; s.n = ++news; }
  if (several) { const all = g.groups; let sum = 0; for (let k = 0; k < all.length; k++) { const q = all[k]!; sum = (sum * 31 + q.start * 7 + q.count + (q.materialIndex ?? 0) * 13) | 0; } if (s.sum !== sum) { if (s.sum !== undefined) s.n = ++news; s.sum = sum; } }
  return s.n;
}
interface State { P: unknown; I: unknown; p: number; i: number; start: number; count: number; parts: number; sum?: number; n: number } let news = 0;

/** Flattens any BufferGeometry, indexed or not, with or without normals and uv. */
export const triangles = (g: BufferGeometry, keep?: (a: number, b: number, c: number) => boolean): RayTriangles => trees.flatten(raw(g), keep);

interface Made<T> { P: unknown; I: unknown; state: number; asked: Asked<T> | null; here: T | null }
/** Something made of a shape, by the name of its variety. */
class Shelf<T> {
  private all = new WeakMap<BufferGeometry, Map<string, Made<T>>>();
  /** Asked for and not here yet. */
  readonly open = new Set<Promise<unknown>>();
  private find(g: BufferGeometry, key: string): Made<T> | undefined {
    const m = this.all.get(g), e = m?.get(key); if (!e || (e.P === g.attributes.position && e.I === g.index && e.state === stateOf(g))) return e;
    e.asked?.cancel(); m!.delete(key); return undefined; // it has other corners by now
  }
  private put(g: BufferGeometry, key: string, asked: Asked<T> | null, here: T | null): Made<T> { let m = this.all.get(g); if (!m) this.all.set(g, (m = new Map())); const e = { P: g.attributes.position, I: g.index, state: stateOf(g), asked, here }; m.set(key, e); return e; }
  ask(g: BufferGeometry, key: string, start: () => Asked<T>): void {
    if (this.find(g, key)) return; const e = this.put(g, key, start(), null), p: Promise<unknown> = e.asked!.result.then((r) => { if (e.asked) e.here = r; }, () => {}).then(() => { e.asked = null; this.open.delete(p); }); this.open.add(p);
  }
  /** Has it come? */
  here(g: BufferGeometry, key: string): boolean { return !!this.find(g, key)?.here; }
  /** What has come or lies here from another world; else it is made on the spot. `keep`: for the next one who asks. */
  take(g: BufferGeometry, key: string, make: () => T, keep: boolean): T {
    const e = this.find(g, key); if (e?.asked) { const { asked } = e; e.asked = null; asked.cancel(); } const r = e?.here ?? make();
    if (!keep) this.all.get(g)?.delete(key); else if (e) e.here = r; else this.put(g, key, null, r); return r;
  }
}
const rays = new Shelf<BuiltMesh>(), bodies = new Shelf<Body>();

/** Rays need this shape soon. `flags`: how each of its materials stops light. */
export function askRays(g: BufferGeometry, flags: Uint32Array): void { rays.ask(g, flags.join(), () => far('rays', many(g), () => { const { shape, move } = parcel(g, false, flags.length === 1); return [[shape, flags], move]; })); }
/** Is what rays need of it here already? */
export const raysHere = (g: BufferGeometry, flags: Uint32Array): boolean => rays.here(g, flags.join());
/** What rays need of a shape, now. Those of the library are kept for the next world, if there is memory for it. */
export const takeRays = (g: BufferGeometry, flags: Uint32Array, keeps: boolean): BuiltMesh => rays.take(g, flags.join(), () => trees.rays(raw(g, flags.length === 1), flags), keeps && !!g.userData.keep);
/** Bodies may want to stand on this shape soon. */
export function askBody(g: BufferGeometry): void { bodies.ask(g, '', () => far('body', many(g), () => { const { shape, move } = parcel(g, true); return [[shape], move]; })); }
export const takeBody = (g: BufferGeometry): Body => bodies.take(g, '', () => trees.body(raw(g)), false);
/** When everything that was asked for has come, or the bodies alone. */
export async function settled(what?: 'bodies'): Promise<void> { for (;;) { const open = what ? [...bodies.open] : [...rays.open, ...bodies.open]; if (!open.length) return; await Promise.all(open); } }
