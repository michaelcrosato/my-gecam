import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three/webgpu';
import { aside, type Asked } from '../../core/aside.ts';
import { type Body, type BuiltMesh, type Corners, type Raw, type RayTriangles, treeCore, trees, TriFlag } from './core.ts';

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
/**
 * A shape without three.js: what is drawn of it, and which material each part has. For rays `flags` says how each of its materials stops light. If there is only one, three.js draws all of the shape, whatever its parts say. Left out is what
 * is marked as unseen; a part for which there is no material counts as the first. What is drawn of a thing is for somebody else to know: `listed` in render/sync.ts.
 */
export function raw(g: BufferGeometry, flags?: Uint32Array): Raw {
  const P = g.attributes.position, I = g.index, r = g.drawRange, total = I ? I.count : P.count, from = Math.min(r.start, total), to = Math.min(total, r.start + r.count), unseen = (slot: number): boolean => ((flags?.[slot] ?? 0) & TriFlag.Unseen) !== 0;
  return { position: corners(P as BufferAttribute)!, normal: corners(g.attributes.normal as BufferAttribute), uv: corners(g.attributes.uv as BufferAttribute), index: I ? I.array : null, from, to, groups: g.groups.length && flags?.length !== 1 ? g.groups.filter((q) => !unseen(q.materialIndex ?? 0)).map((q) => [q.start, q.count, q.materialIndex ?? 0] as const) : unseen(0) ? [] : [[from, to - from, 0]] };
}
/** The same as something one can send: with lists of its own, which are given away. The three.js shape keeps its own. */
function parcel(g: BufferGeometry, body: boolean, flags?: Uint32Array): { shape: Raw; move: Transferable[] } {
  const q = raw(g, flags), copies = new Map<unknown, ArrayLike<number>>(), copy = <T extends ArrayLike<number> | null>(a: T): T => { if (!a) return a; let c = copies.get(a); if (!c) copies.set(a, (c = (a as unknown as Float32Array).slice())); return c as T; }, own = (c: Corners | null) => c && { ...c, array: copy(c.array) };
  const shape: Raw = { ...q, position: own(q.position)!, normal: body ? null : own(q.normal), uv: body ? null : own(q.uv), index: copy(q.index) }; return { shape, move: [...copies.values()].map((a) => (a as Float32Array).buffer as ArrayBuffer) };
}
/** Triangles in it. */
export const many = (g: BufferGeometry): number => (g.index ?? g.attributes.position).count / 3;
/** Another number as soon as corners, order, the drawn part or the parts of a shape are others, or the very lists they stand in. Interleaved corners carry their version one level down. Asked for everything in every picture: no lists are made here. `several`: whoever wears it has a list of materials, and then it matters which part has which. */
export function stateOf(g: BufferGeometry, several = false): number {
  const { start, count } = g.drawRange, P = g.attributes.position as any, I = g.index as any, p = P.version ?? P.data?.version ?? 0, i = I?.version ?? 0, parts = g.groups.length; let s = (g as { gcState?: State }).gcState; // written down at the shape: to look thousands of them up takes longer than to compare them
  if (!s) (g as { gcState?: State }).gcState = s = { P, I, p, i, start, count, parts, corners: P.count, n: ++news, made: news };
  else if (s.P !== P || s.I !== I || s.p !== p || s.i !== i || s.start !== start || s.count !== count || s.parts !== parts) { const other = s.I !== I || s.i !== i || s.start !== start || s.count !== count || s.parts !== parts || s.corners !== P.count; s.P = P; s.I = I; s.p = p; s.i = i; s.start = start; s.count = count; s.parts = parts; s.corners = P.count; s.n = ++news; if (other) s.made = news; }
  if (several) { const all = g.groups; let sum = 0; for (let k = 0; k < all.length; k++) { const q = all[k]!; sum = (sum * 31 + q.start * 7 + q.count + (q.materialIndex ?? 0) * 13) | 0; } if (s.sum !== sum) { if (s.sum !== undefined) s.n = s.made = ++news; s.sum = sum; } }
  return s.n;
}
/** `made`: what `n` was when anything but the places of its corners changed last. */
interface State { P: unknown; I: unknown; p: number; i: number; start: number; count: number; parts: number; corners: number; sum?: number; n: number; made: number } let news = 0;
const madeOf = (g: BufferGeometry): number => { stateOf(g); return (g as { gcState?: State }).gcState!.made; };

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
export function askRays(g: BufferGeometry, flags: Uint32Array): void { rays.ask(g, flags.join(), () => far('rays', many(g), () => { const { shape, move } = parcel(g, false, flags); return [[shape, flags], move]; })); }
/** Is what rays need of it here already? */
export const raysHere = (g: BufferGeometry, flags: Uint32Array): boolean => rays.here(g, flags.join());
/** What rays need of a shape, now. Those of the library are kept for the next world, if there is memory for it. */
export const takeRays = (g: BufferGeometry, flags: Uint32Array, keeps: boolean): BuiltMesh => rays.take(g, flags.join(), () => trees.rays(raw(g, flags), flags), keeps && !!g.userData.keep);
/** From so much more surface on, a new tree is worth what it costs. */
const GROWN = 1.6;
/** So many plain numbers for each corner, one corner after the other; null if they lie there in another way. */
const plain = (a: unknown, size: number): ArrayLike<number> | null => { const b = a as BufferAttribute; return !(a as InterleavedBufferAttribute).isInterleavedBufferAttribute && !b.normalized && b.itemSize === size ? b.array : null; };
/**
 * A shape whose corners move: water, cloth, a rope. A new tree for each picture takes longer than all the rest of a picture (25 ms for 24,000 triangles). So the tree it has goes along (`bend` in core.ts, a fifteenth of that), and what
 * lies on the card is written over where it lies. That works as long as only corners move; with other triangles it is another shape.
 */
export class Bending {
  /** As it lies on the card. */
  readonly built: BuiltMesh;
  /** Half the surface of its boxes while its tree was new, or that of the one before, if that was more: what is large by itself gets no better by a new tree. */
  size: number;
  /** Its normals or its places on the pictures are others than in the last picture. */
  looks = true;
  /** Its upper nodes are not measured yet (`Top`). */
  stale = false;
  /** What cameras know of it is where its corners were when its tree was made. */
  past = false;
  private readonly made: number; private readonly flags: Uint32Array; private told: Uint32Array | null = null; private N: unknown; private n = -1; private T: unknown; private t = -1; private age = 0;
  constructor(g: BufferGeometry, flags: Uint32Array, before = 0) { this.made = madeOf(g); this.flags = flags; this.built = trees.rays(raw(g, flags), flags, true); this.size = before; reaches(g, this.built.bounds); }
  static can(g: BufferGeometry): boolean { const { position: P, normal: N, uv: T } = g.attributes; return !!plain(P, 3) && (!N || !!plain(N, 3)) && (!T || !!plain(T, 2)); }
  /** Takes over where its corners are now. `at`, `first`: its first node and triangle on the card; `by`: how far it lies there from its own middle. False: it has to be made anew. */
  follow(g: BufferGeometry, at: number, first: number, by: readonly number[]): boolean {
    if (madeOf(g) !== this.made || !Bending.can(g)) return false; const { position: P, normal: N, uv: T } = g.attributes as Record<string, BufferAttribute>;
    this.looks = !N || this.N !== N || this.n !== N.version || (!!T && (this.T !== T || this.t !== T.version)); this.N = N; this.n = N?.version ?? 0; this.T = T; this.t = T?.version ?? 0;
    const size = trees.bend(this.built, at, first, by, P!.array, N?.array ?? null, T?.array ?? null, (this.told ??= new Uint32Array(P!.count)), this.looks); this.stale = this.past = true; reaches(g, this.built.bounds);
    if (!this.age++) this.size = Math.max(this.size, size); return size <= this.size * GROWN;
  }
  /** What hides something of it, where its corners are now. */
  shade(g: BufferGeometry): BuiltMesh['opaque'] { this.past = false; return trees.rays(raw(g, this.flags), this.flags).opaque; }
}
const reached = [0, 0, 0, 0, 0, 0];
/** Rays know nothing of this one, but its corners may move all the same. Another number each time they have: then how far it reaches has been measured again. */
export function spans(g: BufferGeometry): number {
  const P = g.attributes.position as any; if (!P) return 0; const p = P.version ?? P.data?.version ?? 0, w = ((g as { gcSpan?: { P: unknown; p: number; n: number } }).gcSpan ??= { P: null, p: -1, n: -1 }); if (w.P === P && w.p === p) return w.n;
  w.P = P; w.p = p; w.n++; const ball = g.boundingSphere; if (!ball) return w.n; const { array: A, stride, at, scale } = corners(P)!, k = scale ? 1 / scale : 1;
  if (!w.n && !p) { const { x, y, z } = ball.center; let far = 0; for (let i = at, e = at + P.count * stride; i < e; i += stride) far = Math.max(far, (A[i]! * k - x) ** 2 + (A[i + 1]! * k - y) ** 2 + (A[i + 2]! * k - z) ** 2); far = Math.sqrt(far); if (far > ball.radius * 1.0001) ball.radius = far; return w.n; } // as they came, as a rule; but it may have been measured by others, which somebody has replaced before anybody asked
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; // fifty thousand snowflakes in every picture: three.js' own way takes several times as long
  for (let i = at, e = at + P.count * stride; i < e; i += stride) { const x = A[i]!, y = A[i + 1]!, z = A[i + 2]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  reached[0] = x0 * k; reached[1] = y0 * k; reached[2] = z0 * k; reached[3] = x1 * k; reached[4] = y1 * k; reached[5] = z1 * k; reaches(g, reached); return w.n;
}
/** three.js leaves out of a picture what lies outside of it by the ball round a shape, and has measured that once. */
export function reaches(g: BufferGeometry, b: ArrayLike<number>): void { const s = g.boundingSphere; if (!s) return; const { x, y, z } = s.center, r = Math.hypot(Math.max(x - b[0]!, b[3]! - x), Math.max(y - b[1]!, b[4]! - y), Math.max(z - b[2]!, b[5]! - z)); if (r > s.radius) s.radius = r; }
/** Bodies may want to stand on this shape soon. */
export function askBody(g: BufferGeometry): void { bodies.ask(g, '', () => far('body', many(g), () => { const { shape, move } = parcel(g, true); return [[shape], move]; })); }
export const takeBody = (g: BufferGeometry): Body => bodies.take(g, '', () => trees.body(raw(g)), false);
/** When everything that was asked for has come, or the bodies alone. */
export async function settled(what?: 'bodies'): Promise<void> { for (;;) { const open = what ? [...bodies.open] : [...rays.open, ...bodies.open]; if (!open.length) return; await Promise.all(open); } }
