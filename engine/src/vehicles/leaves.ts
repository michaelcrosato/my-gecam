import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { TriMesh } from '../world/trimesh.ts';
import { BLOCK, carving, CUT, GAP, type Outline, type Rim, SKIN } from './carve.ts';
import type { DoorsData } from './doors.ts';
import { edged, fitted } from './fittings.ts';
import { lidded } from './bays.ts';

/**
 * Whose the triangles of a part are, in their order: a sign and how many in a row, in base 36, '.4k a9 .3'. A dot: nobody's. a, b, ...: the first, second leaf's. A, B, ...: a shut line drawn round that leaf. +: a sheet that is cut along the
 * lines, *: the skin itself, #: a solid thing that is cut through.
 */
const SIGNS = '.abcdefghij', code = (c: string): number => (c === '+' ? CUT : c === '*' ? SKIN : c === '#' ? BLOCK : c >= 'A' && c <= 'Z' ? GAP + SIGNS.indexOf(c.toLowerCase()) : SIGNS.indexOf(c)), sign = (k: number): string => (k === CUT ? '+' : k === SKIN ? '*' : k === BLOCK ? '#' : k > GAP ? SIGNS[k - GAP]!.toUpperCase() : SIGNS[k]!);
/** For each of `n` triangles 0, the number of its leaf counted from 1, or what else is written there. */
export function whose(runs: string | undefined, n: number): Uint8Array {
  const of = new Uint8Array(n); let at = 0; if (runs) for (const r of runs.split(' ')) { const k = code(r[0]!), c = parseInt(r.slice(1), 36); if (k > 0) of.fill(k, at, at + c); at += c; } return of;
}
export function runsOf(of: ArrayLike<number>): string { const out: string[] = []; for (let i = 0; i < of.length; ) { let k = i; while (k < of.length && of[k] === of[i]) k++; out.push(sign(of[i]!) + (k - i).toString(36)); i = k; } return out.join(' '); }

const views = new WeakMap<BufferGeometry, Map<string, BufferGeometry | null>>();
/**
 * Some of the triangles of a shape, as a shape: what a leaf takes along, or what stays when it swings. Its corners are those of the whole one, which lie on the card once. Remembered by `key`, for as long as the whole one is there.
 * Null if there are none.
 */
export function some(g: BufferGeometry, of: Uint8Array, key: string, wanted: (leaf: number) => boolean): BufferGeometry | null {
  let all = views.get(g); if (!all) views.set(g, (all = new Map())); const had = all.get(key); if (had !== undefined) return had;
  const I = g.index!, a = I.array, keep = new Uint8Array(of.length); let n = 0; for (let t = 0; t < of.length; t++) if (wanted(of[t]!)) { keep[t] = 1; n++; } if (!n) { all.set(key, null); return null; }
  const out = a instanceof Uint32Array ? new Uint32Array(n * 3) : new Uint16Array(n * 3); let k = 0; for (let t = 0; t < of.length; t++) if (keep[t]) { out[k++] = a[t * 3]!; out[k++] = a[t * 3 + 1]!; out[k++] = a[t * 3 + 2]!; }
  const o = new BufferGeometry(); for (const name of Object.keys(g.attributes)) o.setAttribute(name, g.attributes[name]!); o.setIndex(new BufferAttribute(out, 1)); o.boundingSphere = g.boundingSphere; o.userData.some = true; all.set(key, o); return o;
}

/** What a leaf or the frame it lies in is made of besides what the model has, by the part whose look it wears. */
export type Made = Partial<Record<'paint' | 'shell' | 'cabin', BufferGeometry>>;
type Part = { g: BufferGeometry; of: Uint8Array }; type Trims = { leaf: Made[]; frame: Made[] };
const through = <T>(work: Generator<void, T, void>): T => { for (;;) { const r = work.next(); if (r.done) return r.value; } };
/**
 * What opens on a kind of car, part by part. Models that came with doors keep theirs: there it is only said which triangles go along. The cars made for this library are cut open first (carve.ts), once for all of a kind, when the first of
 * them opens; until then nothing is done, and as long as all is shut it is the old shape that is drawn.
 */
export class Leaves {
  readonly n: number; /** It is cut: with a door open other shapes are drawn than with all shut. */ readonly cut: boolean;
  private readonly parts: ReadonlyMap<string, BufferGeometry>; private readonly d: DoorsData | undefined; private readonly kept: Uint32Array | null; private readonly known = new Map<string, Part>(); private readonly rims: Rim[][]; private trims: Trims | null = null;
  /** `kept`: of the cabin the triangles that are left without its lever. */
  constructor(parts: ReadonlyMap<string, BufferGeometry>, d: DoorsData | undefined, kept: Uint32Array | null) { this.parts = new Map(parts); this.d = d; this.kept = kept; this.n = d?.leaves.length ?? 0; this.cut = !!d?.leaves.some((l) => l.line); this.rims = Array.from({ length: this.n }, () => []); }
  private part(part: string): Part | null { return this.known.get(part) ?? through(this.parting(part)); }
  private *parting(part: string): Generator<void, Part | null, void> {
    let k = this.known.get(part); if (k) return k; const g = this.parts.get(part); if (!g) return null; const n = g.index!.count / 3, runs = this.d?.of?.[part], keep = part === 'cabin' ? this.kept : null; let of = whose(runs, keep?.length ? Math.max(n, keep[keep.length - 1]! + 1) : n); if (keep?.length) { const all = of; of = Uint8Array.from(keep, (t) => all[t]!); }
    k = { g, of }; if (this.cut && of.some((x) => x >= CUT && x <= BLOCK)) { const { g: cut, of: now, rims } = yield* carving(g, of, this.lines(), this.n), had = this.known.get(part); if (had) return had; /* somebody could not wait for it */ k = { g: cut, of: now }; rims.forEach((r, i) => { this.rims[i]!.push(...r); }); } this.known.set(part, k); return k;
  }
  private lines(): Outline[] { return this.d!.leaves.flatMap((l, i) => (l.line ? [{ leaf: i + 1, from: l.least !== undefined ? 'above' : l.edge[0] < 0 ? 'left' : 'right', line: Float64Array.from(l.line.split(' '), (x) => Number(x) / 1000), least: l.least } as const] : [])); }
  /** The shape that is meant when it is said whose its triangles are, and that. */
  base(part: string): BufferGeometry | null { return this.part(part)?.g ?? null; }
  of(part: string): Uint8Array { return this.part(part)?.of ?? NONE; }
  /** A part without the leaves in `mask`, and what a leaf takes along of it. */
  rest(part: string, mask = -1, g = this.base(part)): BufferGeometry | null { return g && some(g, this.of(part), `rest ${mask}`, stays(mask)); }
  leaf(part: string, i: number, g = this.base(part)): BufferGeometry | null { return g && some(g, this.of(part), `leaf ${i + 1}`, (k) => k === i + 1); }
  /** What was put in: on the leaf, and on the frame it leaves. All parts are cut first, for they meet at the same line. */
  made(i: number): Made { return this.trim().leaf[i] ?? {}; }
  frame(i: number): Made { return this.trim().frame[i] ?? {}; }
  private trim(): Trims { return this.trims ?? through(this.trimming()); }
  private *trimming(): Generator<void, Trims, void> {
    if (this.trims) return this.trims; const leaf: Made[] = [], frame: Made[] = []; if (this.cut) { for (const p of ['paint', 'shell', 'cabin']) yield* this.parting(p); for (const [i, l] of this.d!.leaves.entries()) { if (!l.line) continue; if (l.least !== undefined) { const { on, off } = this.lid(i); leaf[i] = on; frame[i] = off; yield; continue; } const g = this.leaf('cabin', i), lining = g && TriMesh.of(g), hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, s = l.edge[0] < 0 ? -1 : 1, { on, off } = fitted(this.rims[i]!, l, this.d!, (y, z) => (lining?.ray(s * 1.5, y, z, -s, 0, 0, 1.4, hit) ? 1.5 - hit.t : null)); leaf[i] = on; frame[i] = off; yield; } }
    if (this.d?.edges) for (let i = 0; i < this.n; i++) { const skin = this.leaf('paint', i), card = this.leaf('cabin', i); if (skin && card && this.d.leaves[i]!.sill) leaf[i] = edged(skin, card, this.d.edges); } return (this.trims ??= { leaf, frame });
  }
  private lid(i: number): { on: Made; off: Made } { const g = this.leaf('paint', i), top = g && TriMesh.of(g), hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }; return lidded(this.rims[i]!, this.d!.leaves[i]!, this.d!, (x, z) => (top?.ray(x, 4, z, 0, -1, 0, 4, hit) ? 4 - hit.t : null)); }
  /** All of that beforehand, in pieces of a millisecond or two, for a game that runs. */
  *ahead(): Generator<void, void, void> { for (const p of ['paint', 'shell', 'cabin', 'glass']) { yield* this.parting(p); yield; } yield* this.trimming(); }
}
/** Is a triangle still there when the leaves in `mask` are out? A shut line that is only drawn goes with the first leaf it belongs to. */
export const stays = (mask: number) => (k: number): boolean => k === 0 || !(mask & (1 << ((k > GAP ? k - GAP : k) - 1)));
const NONE = new Uint8Array(0);
