import { BufferAttribute, BufferGeometry, Vector3 } from 'three/webgpu';

/**
 * Doors for cars that have none: the cars made for this library are one sheet of metal with shut lines drawn on it, one lining behind it, and nothing in between. Here a leaf is cut out along a line seen from the side, or for lids from
 * above; what a real one shows when it opens is put in by fittings.ts and bays.ts.
 */
export interface Outline {
  /** Its number among the leaves, from 1. */ leaf: number; /** From where the line is seen. */ from: 'left' | 'right' | 'above';
  /** Corners round and round: [along, up] for a door, [across, along] from above. */ line: Float64Array;
  /** Of a lid: only what lies this high is cut. */ least?: number;
}
/** What a triangle may be before it is cut: whole of a leaf (its number), a sheet that is cut, the skin, whose cut edges get a thickness, or a solid thing, which is closed again where it is cut; and above `GAP` the drawn shut line of a leaf, which goes when that leaf does. */
export const CUT = 60, SKIN = 61, BLOCK = 62, GAP = 100;
/** One stretch of a cut: where it runs on the skin, which way the skin faces there, and its place in the picture. */
export interface Rim { a: Vector3; b: Vector3; na: Vector3; nb: Vector3; ua: [number, number]; ub: [number, number] }
export interface Carved { g: BufferGeometry; of: Uint8Array; /** By leaf, from 0. */ rims: Rim[][] }

/** A shape as lists that grow. */
class Sheet {
  readonly p: number[]; readonly n: number[]; readonly t: number[]; readonly I: number[]; readonly of: number[]; /** What each was before it was cut. */ readonly was: number[];
  private readonly ids = new Map<number, number>(); private readonly known: number[] = [];
  constructor(g: BufferGeometry, of: Uint8Array) { const { position, normal, uv } = g.attributes; this.p = Array.from(position!.array); this.n = Array.from(normal!.array); this.t = Array.from(uv!.array); this.I = Array.from(g.index!.array); this.of = Array.from(of); this.was = [...this.of]; }
  /** A number for the place a corner is at: corners that lie on each other have the same. */
  id(v: number): number { let i = this.known[v]; if (i === undefined) { const q = (k: number): number => Math.round(this.p[v * 3 + k]! * 1e4) + 60000, key = (q(0) * 120001 + q(1)) * 120001 + q(2); i = this.ids.get(key) ?? this.ids.size; this.ids.set(key, i); this.known[v] = i; } return i; }
  edge(v: number, w: number): number { const a = this.id(v), b = this.id(w); return a < b ? a * 2097152 + b : b * 2097152 + a; }
  /** A new corner on the way from one to another. */
  mix(v: number, w: number, k: number): number {
    const o = this.p.length / 3; for (let d = 0; d < 3; d++) this.p.push(this.p[v * 3 + d]! + (this.p[w * 3 + d]! - this.p[v * 3 + d]!) * k); const n = [0, 1, 2].map((d) => this.n[v * 3 + d]! + (this.n[w * 3 + d]! - this.n[v * 3 + d]!) * k), l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1; for (const x of n) this.n.push(x / l); for (let d = 0; d < 2; d++) this.t.push(this.t[v * 2 + d]! + (this.t[w * 2 + d]! - this.t[v * 2 + d]!) * k); return o;
  }
  add(a: number, b: number, c: number, like: number): number { const t = this.of.length; this.I.push(a, b, c); this.of.push(this.of[like]!); this.was.push(this.was[like]!); return t; }
}

const inside = (L: Float64Array, x: number, y: number): boolean => { let is = false; for (let i = 0, j = L.length - 2; i < L.length; j = i, i += 2) if (L[i + 1]! > y !== L[j + 1]! > y && x < ((L[j]! - L[i]!) * (y - L[i + 1]!)) / (L[j + 1]! - L[i + 1]!) + L[i]!) is = !is; return is; };
/**
 * Cuts the sheets of one part along all outlines, and says whose each piece is. Corners on a cut are the same on both sides of it, so that nothing shines through. In pieces of a millisecond or two, for a game that runs.
 */
export function* carving(g: BufferGeometry, of: Uint8Array, lines: readonly Outline[], leaves: number): Generator<void, Carved, void> {
  const S = new Sheet(g, of), { p, I } = S, rims: Rim[][] = Array.from({ length: leaves }, () => []), V = (a: readonly number[], v: number): Vector3 => new Vector3(a[v * 3], a[v * 3 + 1], a[v * 3 + 2]); yield;
  for (const o of lines) {
    const s = o.from === 'left' ? -1 : o.from === 'right' ? 1 : 0, u = s ? 2 : 0, w = s ? 1 : 2, L = o.line, least = o.least ?? -Infinity; let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < L.length; i += 2) { x0 = Math.min(x0, L[i]!); x1 = Math.max(x1, L[i]!); y0 = Math.min(y0, L[i + 1]!); y1 = Math.max(y1, L[i + 1]!); }
    /** Does a triangle reach into a box, as seen from there? */ const reaches = (t: number, ax: number, bx: number, ay: number, by: number): boolean => { const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3; return Math.max(p[a + u]!, p[b + u]!, p[c + u]!) > ax && Math.min(p[a + u]!, p[b + u]!, p[c + u]!) < bx && Math.max(p[a + w]!, p[b + w]!, p[c + w]!) > ay && Math.min(p[a + w]!, p[b + w]!, p[c + w]!) < by; };
    const mine = (t: number): boolean => { const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3; if (s) return p[a]! * s >= 0.2 && p[b]! * s >= 0.2 && p[c]! * s >= 0.2; return p[a + 1]! > least && p[b + 1]! > least && p[c + 1]! > least; };
    const live: number[] = []; for (let t = 0; t < S.of.length; t++) if (S.of[t]! >= CUT && S.of[t]! <= BLOCK && mine(t) && reaches(t, x0 - 0.01, x1 + 0.01, y0 - 0.01, y1 + 0.01)) live.push(t);
    for (let i = 0; i < L.length; i += 2) {
      const ax = L[i]!, ay = L[i + 1]!, bx = L[(i + 2) % L.length]!, by = L[(i + 3) % L.length]!, len = Math.hypot(bx - ax, by - ay); if (i % 24 === 22) yield; if (len < 1e-5) continue;
      const ex = (bx - ax) / len, ey = (by - ay) / len, off = (v: number): number => { const f = ex * (p[v * 3 + w]! - ay) - ey * (p[v * 3 + u]! - ax); return Math.abs(f) < 2e-5 ? 0 : f; }, along = (v: number): number => ex * (p[v * 3 + u]! - ax) + ey * (p[v * 3 + w]! - ay), lx = Math.min(ax, bx) - 1e-4, hx = Math.max(ax, bx) + 1e-4, ly = Math.min(ay, by) - 1e-4, hy = Math.max(ay, by) + 1e-4;
      /** Edges that this stretch of the line crosses, and where, seen from the end with the lower number. */ const marks = new Map<number, number>(); let mx0 = 9, mx1 = -9, my0 = 9, my1 = -9;
      for (const t of live) {
        if (!reaches(t, lx, hx, ly, hy)) continue; const v = [I[t * 3]!, I[t * 3 + 1]!, I[t * 3 + 2]!] as const, f = [off(v[0]), off(v[1]), off(v[2])] as const; if ((f[0] >= 0 && f[1] >= 0 && f[2] >= 0) || (f[0] <= 0 && f[1] <= 0 && f[2] <= 0)) continue; let lo = Infinity, hi = -Infinity; const cross: [number, number, number][] = [];
        for (let c = 0; c < 3; c++) { const d = (c + 1) % 3, a = f[c]!, b = f[d]!; if (a === 0) { const q = along(v[c]!); lo = Math.min(lo, q); hi = Math.max(hi, q); } if (a * b < 0) { const k = a / (a - b), q = along(v[c]!) + (along(v[d]!) - along(v[c]!)) * k; lo = Math.min(lo, q); hi = Math.max(hi, q); cross.push([S.edge(v[c]!, v[d]!), S.id(v[c]!) < S.id(v[d]!) ? k : 1 - k, q]); } }
        if (hi > 1e-5 && lo < len - 1e-5) for (const [e, k, q] of cross) { marks.set(e, k); const x = ax + ex * q, y = ay + ey * q; mx0 = Math.min(mx0, x); mx1 = Math.max(mx1, x); my0 = Math.min(my0, y); my1 = Math.max(my1, y); }
      }
      if (!marks.size) continue; const made = new Map<number, number>(), corner = (v: number, w: number): number | null => { const e = S.edge(v, w), k = marks.get(e); if (k === undefined) return null; const low = S.id(v) < S.id(w), a = low ? v : w, b = low ? w : v, key = a * 2097152 + b; let m = made.get(key); if (m === undefined) made.set(key, (m = S.mix(a, b, k))); return m; };
      for (let n = live.length, q = 0; q < n; q++) {
        const t = live[q]!; if (!reaches(t, mx0 - 1e-3, mx1 + 1e-3, my0 - 1e-3, my1 + 1e-3)) continue; /* whoever shares an edge that is cut is cut there too, or there were a crack */ const [a, b, c] = [I[t * 3]!, I[t * 3 + 1]!, I[t * 3 + 2]!] as const, ab = corner(a, b), bc = corner(b, c), ca = corner(c, a), many = +(ab !== null) + +(bc !== null) + +(ca !== null); if (!many) continue; const set = (x: number, y: number, z: number): void => { I[t * 3] = x; I[t * 3 + 1] = y; I[t * 3 + 2] = z; }, add = (x: number, y: number, z: number): void => { live.push(S.add(x, y, z, t)); };
        if (many === 3) { set(a, ab!, ca!); add(ab!, b, bc!); add(ca!, bc!, c); add(ab!, bc!, ca!); }
        else if (many === 2) { const [v, x, y, m, k] = ab === null ? [c, a, b, ca!, bc!] : bc === null ? [a, b, c, ab, ca!] : [b, c, a, bc, ab]; set(v, m, k); add(m, x, y); add(m, y, k); }
        else if (ab !== null) { set(a, ab, c); add(ab, b, c); } else if (bc !== null) { set(a, b, bc); add(a, bc, c); } else { set(a, b, ca!); add(ca!, b, c); }
      }
    }
    for (const t of live) { const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3; if (inside(L, (p[a + u]! + p[b + u]! + p[c + u]!) / 3, (p[a + w]! + p[b + w]! + p[c + w]!) / 3)) S.of[t] = o.leaf; } yield;
    // Where the skin of the leaf ends and something else goes on: there both get a thickness. What is solid is hollow, and where it was cut both halves get an end.
    const edges = (t: number, f: (v: number, w: number) => void): void => { for (let c = 0; c < 3; c++) f(I[t * 3 + c]!, I[t * 3 + ((c + 1) % 3)]!); }, rest = new Map([[SKIN, new Set<number>()], [BLOCK, new Set<number>()]]), ends: [number, number, number][] = []; for (let t = 0; t < S.of.length; t++) { const r = rest.get(S.was[t]!); if (r && S.of[t] !== o.leaf && reaches(t, x0 - 0.01, x1 + 0.01, y0 - 0.01, y1 + 0.01)) edges(t, (v, w) => r.add(S.edge(v, w))); }
    for (const t of live) if (S.of[t] === o.leaf) { const was = S.was[t]!, r = rest.get(was); if (r) edges(t, (v, w) => { if (!r.has(S.edge(v, w))) return; if (was === BLOCK) ends.push([v, w, t]); else rims[o.leaf - 1]!.push({ a: V(p, v), b: V(p, w), na: V(S.n, v), nb: V(S.n, w), ua: [S.t[v * 2]!, S.t[v * 2 + 1]!], ub: [S.t[w * 2]!, S.t[w * 2 + 1]!] }); }); }
    if (ends.length > 2) {
      const m = new Vector3(), n = new Vector3(), a = new Vector3(), b = new Vector3(); for (const [v] of ends) m.add(V(p, v)); m.divideScalar(ends.length); for (const [v, w2] of ends) n.add(a.subVectors(V(p, w2), m).cross(b.subVectors(V(p, v), m))); n.normalize(); const put = (q: Vector3, s: number, like: number): number => { p.push(q.x, q.y, q.z); S.n.push(n.x * s, n.y * s, n.z * s); S.t.push(S.t[like * 2]!, S.t[like * 2 + 1]!); return p.length / 3 - 1; };
      for (const [v, w2, t] of ends) { const A = V(p, v), B = V(p, w2); S.of[S.add(put(m, 1, v), put(B, 1, v), put(A, 1, v), t)] = o.leaf; S.of[S.add(put(m, -1, v), put(A, -1, v), put(B, -1, v), t)] = BLOCK; }
    } yield;
  }
  const out = new BufferGeometry(), n = p.length / 3; out.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3)); out.setAttribute('normal', new BufferAttribute(Float32Array.from(S.n), 3)); out.setAttribute('uv', new BufferAttribute(Float32Array.from(S.t), 2)); out.setIndex(new BufferAttribute(n < 65536 ? Uint16Array.from(I) : Uint32Array.from(I), 1)); out.boundingSphere = g.boundingSphere;
  return { g: out, of: Uint8Array.from(S.of, (x) => (x >= CUT && x <= BLOCK ? 0 : x)), rims };
}
