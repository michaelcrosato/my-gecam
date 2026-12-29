import { type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Surface } from '../../contract.ts';
import type { World } from '../../world/index.ts';
import { type RawHit, TriMesh } from '../../world/trimesh.ts';
import { presence } from './presence.ts';

/** The ground is asked in squares of CELL metres, SIDE of them each way, and in quarters of them where one ground meets another or a step. */
export const CELL = 0.25, SIDE = 80, FINE = CELL / 2, WIDE = SIDE * 2;
/** A sheet that a game has laid somewhere without making it solid. */
interface Sheet { object: Object3D; surface: Surface; mesh: TriMesh; inv: Matrix4; x0: number; x1: number; z0: number; z1: number }
export const first = (m: Mesh): Material | undefined => (Array.isArray(m.material) ? m.material[0] : m.material);
const from = new Vector3(), p = new Vector3(), q = new Vector3(), DOWN = new Vector3(0, -1, 0), UP = new Vector3(0, 1, 0), NOBODY = { people: false, vehicles: 'block' }, HIT: RawHit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, wrap = (i: number, n: number): number => ((i % n) + n) % n;
/** The place of a square in the lists: they go round, and whoever walks on writes over what lies behind him. And how upright a slope is that has this share of its normal to each side. */
const FAR = SIDE * 100000, key = (ix: number, iz: number): number => ((iz + FAR) % SIDE) * SIDE + ((ix + FAR) % SIDE), steep = (x: number, z: number): number => Math.sqrt(Math.max(0.3, 1 - x * x - z * z)), ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Rays in one picture while the lens goes along, while it goes faster than they can follow, after something was added or taken away, and after something has only moved. */
const RATE = 6, HASTE = 10, QUICK = 10, SLOW = 2;
/** So many squares from the lens outwards are asked one by one (2 m), then every other one (5 m), then every fourth. */
const EXACT = 201, HALF = 1256;

/**
 * What the ground round the lens is, everywhere within ten metres: learned with rays, few of them, for every one costs some microseconds. A lattice is asked, close by every square;
 * where its corners are alike, what lies between is taken from them, where they are not, it is asked as well, and in quarters. All of that at once after a cut, else a little in every picture.
 * Things lie on what somebody has called ground, stands still and has the sky above it: not on tables and crates, not on rafts and lifts, not in rooms.
 */
export class Underfoot {
  /** Height, kind (1.. as `kind` says, 0 none, -1 not known yet) and slope of every quarter, by its place in the world modulo WIDE. */
  readonly map = new Float32Array(WIDE * WIDE * 4);
  /** Of each row of it the part that is other than what was sent last. */
  private lo = new Int16Array(WIDE); private hi = new Int16Array(WIDE).fill(WIDE - 1);
  private touch(i: number): void { const y = Math.floor(i / WIDE), x = i - y * WIDE; if (x < this.lo[y]) this.lo[y] = x; if (x > this.hi[y]) this.hi[y] = x; }
  /** Hands out what of the map has changed since the last time, from which number on and how many of them: walking along that is a few rows out of 160, and all of it 400 kB. */
  send(write: (from: number, count: number) => void): void {
    const { lo, hi } = this; for (let y = 0; y < WIDE; y++) {
      if (hi[y] < lo[y]) continue; let end = y, many = 0; while (end < WIDE && hi[end] >= lo[end]) { many += hi[end] - lo[end] + 1; end++; }
      if (many * 2 > (end - y) * WIDE) write(y * WIDE * 4, (end - y) * WIDE * 4); else for (let r = y; r < end; r++) write((r * WIDE + lo[r]) * 4, (hi[r] - lo[r] + 1) * 4); lo.fill(WIDE, y, end); hi.fill(-1, y, end); y = end;
    }
  }
  /** The square under the lens. */
  at: [number, number] = [1 << 29, 1 << 29];
  private g: Game; private kind: (surface: Surface, object: Object3D | null, x: number, y: number, z: number) => number; private known: (s: Surface) => boolean;
  /** Of every square: where in the world it is, what is there, how it is known (0 not at all, 1 asked, 2 or 4 taken from a lattice of so many squares), and whether its quarters have been looked at. */
  private is = new Int32Array(SIDE * SIDE * 2).fill(1 << 30); private own = new Float32Array(SIDE * SIDE * 4); private how = new Uint8Array(SIDE * SIDE); private edge = new Uint8Array(SIDE * SIDE);
  /** Whose ground each quarter is: it takes along what lies on it. */
  private whose: (Object3D | null)[] = new Array(WIDE * WIDE).fill(null); private found: Object3D | null = null;
  /** How high the ground is there for whoever comes from the lens in small steps: not what stands on it, nor a roof above it. */
  private floor = new Float32Array(SIDE * SIDE); private base = 0; private far = 0;
  /** Rays start a little above the lens, `high`, which is `above` the ground below it: that stays so on a hill, but not when somebody steps onto a bridge or under it. */
  private order: Int16Array; private high = 1e9; private above = NaN; private version = -1; private count = 0; private lost = 0;
  /** How far each round has come: what is there, where it ends, and a second look at what may have changed. */
  private next = 0; private then = 0; private again = 1e9; private quick = false; private more = false; private hurried = -9; private roof = false; private roofIn = 0; private swept = false;
  constructor(g: Game, known: (s: Surface) => boolean, kind: Underfoot['kind']) {
    this.g = g; this.known = known; this.kind = kind; const far = (i: number) => Math.hypot((i % SIDE) - SIDE / 2 + 0.5, Math.floor(i / SIDE) - SIDE / 2 + 0.5);
    const by = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter((i) => far(i) * CELL < 10).sort((a, b) => far(a) - far(b)); this.order = new Int16Array(by.flatMap((i) => [(i % SIDE) - SIDE / 2, Math.floor(i / SIDE) - SIDE / 2]));
  }
  /** Goes along with the lens. True when something has been learned. */
  follow(eye: Vector3, cut: boolean): boolean {
    const w = this.g.world as any, cx = Math.floor(eye.x / CELL), cz = Math.floor(eye.z / CELL), n = this.order.length / 2, { how, edge, order } = this; let news = false;
    if (w.lost !== this.lost) { this.lost = w.lost; news = this.forget(); }
    const u = key(cx, cz), y = !cut && this.here(cx, cz, u) && how[u] ? this.floor[u] : NaN, on = y + this.above;
    if (Math.abs(eye.y - (on === on ? on : this.high)) > 1.1) { how.fill(0); this.next = this.then = 0; this.high = eye.y; this.above = NaN; } // seen from another floor: until it has been asked, what was there stays
    else if (cut) { this.high = eye.y; this.above = NaN; } else if (y === y) { if (on !== on) this.above = eye.y - y; this.high = y + this.above; }
    if (cx !== this.at[0] || cz !== this.at[1]) { this.at = [cx, cz]; this.next = this.then = 0; this.swept = false; }
    const laid = this.sheets(); if (laid || w.version !== this.version) { const count = w.solids.length + w.flats.length; if (this.version !== -1) { if (count !== this.count && !this.quick && this.g.time - this.hurried > 4 && this.fertile()) { this.again = 0; this.quick = true; this.hurried = this.g.time; } else if (this.again < n) this.more = true; else { this.again = 0; this.quick = false; } } this.count = count; this.version = w.version; }
    if (this.next >= n && this.then >= n && this.again >= n) return news;
    // Under a roof hardly any of it can be seen: there it is learned at leisure.
    if (--this.roofIn < 0) { this.roofIn = 30; this.roof = !!w.ray(from.set(eye.x, eye.y + 0.2, eye.z), UP, 9, NOBODY); } let left = cut ? 1e9 : (this.next < n ? HASTE : RATE) * (this.roof ? 0.35 : 1);
    for (; this.next < n && left > 0; this.next++) {
      const ix = cx + order[this.next * 2], iz = cz + order[this.next * 2 + 1], k = key(ix, iz), s = this.next < EXACT ? 1 : this.next < HALF ? 2 : 4; if (this.here(ix, iz, k) && how[k] && how[k] <= s) continue;
      const bx = ix - wrap(ix, s), bz = iz - wrap(iz, s), b = key(bx, bz); let alike = s > 1 && this.inside(bx, bz);
      for (let c = 0; c < 4 && alike; c++) { const jx = bx + (c & 1) * s, jz = bz + (c >> 1) * s, j = key(jx, jz); if (!this.inside(jx, jz)) continue; if (!this.here(jx, jz, j) || how[j] !== 1) { this.ask(jx, jz, j); left--; } if (c && !this.same(b, this.own, j * 4, (c & 1) * s, (c >> 1) * s)) alike = false; }
      if (!alike) { if (this.here(ix, iz, k) && how[k] === 1) continue; this.ask(ix, iz, k); left--; } else if (ix !== bx || iz !== bz) { const o = b * 4, O = this.own, up = steep(O[o + 2], O[o + 3]); this.set(ix, iz, k, [O[o] - ((O[o + 2] * (ix - bx) + O[o + 3] * (iz - bz)) * CELL) / up, O[o + 1], O[o + 2], O[o + 3]], s, this.whose[this.part(bx, bz, 0, 0)]); if (this.floor[b] !== O[o]) this.floor[k] = this.floor[b]; }
      news = true;
    }
    if (this.next < n && !this.swept) for (let i = this.next; i < n; i++) { const ix = cx + order[i * 2], iz = cz + order[i * 2 + 1], k = key(ix, iz); if (this.is[k * 2] !== 1 << 30 && !this.here(ix, iz, k)) { this.is[k * 2] = 1 << 30; this.how[k] = 0; this.write(ix, iz, null); } } this.swept = true; // what lay there belongs to another place
    if (this.next >= n) { if (cut) left = 700; for (const to = cut ? HALF : n; this.then < to && left > 0; this.then++) { const ix = cx + order[this.then * 2], iz = cz + order[this.then * 2 + 1], k = key(ix, iz); if (how[k] !== 1 || edge[k]) continue; edge[k] = 1; if (this.border(ix, iz)) { for (let j = 0; j < 4; j++) this.quarter(ix, iz, j & 1, j >> 1); left -= 4; news = true; } } }
    if (this.next >= n && this.then >= n && !cut) { for (let r = this.quick ? QUICK : SLOW; this.again < n && r > 0; this.again++) { const ix = cx + order[this.again * 2], iz = cz + order[this.again * 2 + 1], k = key(ix, iz); if (how[k] !== 1) continue; r--; if (this.changed(ix, iz, k)) { news = true; this.next = this.then = 0; } } if (this.again >= n) { this.quick = false; if (this.more) { this.more = false; this.again = 0; } } }
    return news;
  }
  /** Does anything lie on any of it? Not in a house: there things are added and taken away all the time, and none of that is worth a second look at once. */
  private fertile(): boolean { for (let k = 0; k < SIDE * SIDE; k++) if (this.how[k] && this.own[k * 4 + 1] > 0) return true; return false; }
  private here(ix: number, iz: number, k: number): boolean { return this.is[k * 2] === ix && this.is[k * 2 + 1] === iz; }
  private inside(ix: number, iz: number): boolean { return Math.abs(ix - this.at[0]) < SIDE / 2 && Math.abs(iz - this.at[1]) < SIDE / 2; }
  private set(ix: number, iz: number, k: number, s: readonly number[], how: number, whose = this.found): void { this.is[k * 2] = ix; this.is[k * 2 + 1] = iz; this.own.set(s, k * 4); this.how[k] = how; this.edge[k] = 0; this.floor[k] = how > 1 || Math.abs(s[0] - this.base) < 0.12 + this.far * 0.14 ? s[0] : this.base; this.write(ix, iz, s, whose); }
  private ask(ix: number, iz: number, k: number): void { this.set(ix, iz, k, this.look((ix + 0.5) * CELL, (iz + 0.5) * CELL, this.start(ix, iz)), 1); for (const [x, z] of ROUND) this.edge[key(ix + x, iz + z)] = 0; }
  /** Does the ground of square `a` go on as it is, so many squares farther, in what `q` holds at `o`? */
  private same(a: number, q: ArrayLike<number>, o: number, x: number, z: number): boolean { const O = this.own, i = a * 4; return O[i + 1] === q[o + 1] && (!O[i + 1] || Math.abs(q[o] - (O[i] - ((O[i + 2] * x + O[i + 3] * z) * CELL) / steep(O[i + 2], O[i + 3]))) < 0.035); }
  /** How high a ray has to start there: uphill the ground is soon higher than the lens, so it starts above the nearest ground that is known on the way there. */
  private start(ix: number, iz: number): number {
    const top = this.high + 0.3, dx = this.at[0] - ix, dz = this.at[1] - iz, l = Math.hypot(dx, dz); this.base = this.high - (this.above || 1.6); this.far = 9;
    for (let s = 1; s <= 6 && s <= l; s++) { const jx = ix + Math.round((dx / l) * s), jz = iz + Math.round((dz / l) * s), j = key(jx, jz); if (this.here(jx, jz, j) && this.how[j]) { this.base = this.floor[j]; this.far = s; return Math.max(top, this.base + 1.2); } } return top;
  }
  /** What has been taken away, or moves from now on, takes along what lies on it: at once and without a ray. */
  private forget(): boolean {
    const w = this.g.world as World, known = new Map<Object3D, boolean>(), W = this.whose; let any = false, was: Object3D | null = null, gone = false; this.flats = this.flats.filter((f) => presence(f.object) !== 'gone');
    for (let i = 0; i < W.length; i++) { const o = W[i]; if (!o) continue; if (o !== was) { was = o; if (known.has(o)) gone = known.get(o)!; else known.set(o, (gone = presence(o) === 'gone' || w.moves(o))); } if (gone) { W[i] = null; this.map[i * 4 + 1] = -1; this.touch(i); this.how[(Math.floor(i / WIDE) >> 1) * SIDE + ((i % WIDE) >> 1)] = 0; any = true; } }
    if (any) this.next = this.then = 0; return any;
  }
  /** Asks once more. If something else is there by now, everything round it that was taken from it is open again. */
  private changed(ix: number, iz: number, k: number): boolean {
    const s = this.look((ix + 0.5) * CELL, (iz + 0.5) * CELL, this.start(ix, iz)); if (s[1] === this.own[k * 4 + 1] && (!s[1] || Math.abs(s[0] - this.own[k * 4]) < 0.003)) return false; this.set(ix, iz, k, s, 1);
    for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) { const j = key(ix + x, iz + z); if (this.how[j] > 1) this.how[j] = 0; this.edge[j] = 0; } return true;
  }
  private quarter(ix: number, iz: number, a: number, b: number): void { const s = this.look((ix * 2 + a + 0.5) * FINE, (iz * 2 + b + 0.5) * FINE, this.start(ix, iz)), i = this.part(ix, iz, a, b); this.map.set(s, i * 4); this.touch(i); this.whose[i] = this.found; }
  /** The place of a quarter in the map. */
  private part(ix: number, iz: number, a: number, b: number): number { return wrap(iz * 2 + b, WIDE) * WIDE + wrap(ix * 2 + a, WIDE); }
  private write(ix: number, iz: number, s: readonly number[] | null, whose: Object3D | null = null): void {
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const i = this.part(ix, iz, a, b), o = i * 4, M = this.map; this.touch(i); this.whose[i] = whose; if (!s) { M[o + 1] = -1; continue; } M[o] = s[0] - ((s[2] * (a - 0.5) + s[3] * (b - 0.5)) * FINE) / steep(s[2], s[3]); M[o + 1] = s[1]; M[o + 2] = s[2]; M[o + 3] = s[3]; }
  }
  /** Does another ground begin here, or a step? */
  private border(ix: number, iz: number): boolean { const k = key(ix, iz); for (const [x, z] of ROUND) { const j = key(ix + x, iz + z); if (this.here(ix + x, iz + z, j) && this.how[j] && !this.same(k, this.own, j * 4, x, z)) return true; } return false; }
  private readonly out: [number, number, number, number] = [0, 0, 0, 0];
  /** What is there: the highest thing below the lens, and on it a sheet that a game has laid there without making it solid. */
  private look(x: number, z: number, top: number): readonly number[] {
    const w = this.g.world as World, h = w.below(from.set(x, top, z), 60), s = this.out; s[1] = s[2] = s[3] = 0; this.found = h && !h.moves ? h.object : null; if (!h) { s[0] = -1e4; return s; } let y = (s[0] = h.point.y); if (h.normal.y < 0.7 || h.moves || !w.sees(p.set(x, y + 0.1, z), q.set(x, y + 9, z))) return s;
    let kind = h.named ? this.kind(h.surface, h.object, x, y, z) : 0; if (kind) { s[2] = h.normal.x; s[3] = h.normal.z; }
    for (const f of this.flats) { if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue; p.set(x, y + 0.3, z).applyMatrix4(f.inv); q.set(x, y - 0.06, z).applyMatrix4(f.inv).sub(p); const l = q.length(); if (!f.mesh.ray(p.x, p.y, p.z, q.x / l, q.y / l, q.z / l, l, HIT)) continue; y += 0.3 - (HIT.t / l) * 0.36; kind = this.kind(f.surface, f.object, x, y, z); this.found = f.object; s[2] = s[3] = 0; }
    s[0] = y; s[1] = kind; return s;
  }
  private flats: Sheet[] = []; private flatsFor = -1; private flatsLast: unknown; private flatsAt = -9;
  /** Looks through the sheets that lie about, at most once a second. True when there are others than before. */
  private sheets(): boolean {
    const list = (this.g.world as any).flats as { object: Object3D; surface?: Surface }[]; if ((this.flatsFor === list.length && this.flatsLast === list.at(-1)) || Math.abs(this.g.time - this.flatsAt) < 1) return false; this.flatsFor = list.length; this.flatsLast = list.at(-1); this.flatsAt = this.g.time; const out: Sheet[] = [], was = this.flats;
    for (const { object, surface } of list) object.traverse((c) => { const m = c as Mesh, mat = first(m); if (!m.isMesh || (m as any).isInstancedMesh || mat?.transparent) return; const s = surface ?? (mat?.userData.ground as Surface | undefined); if (!s || !this.known(s)) return; m.updateWorldMatrix(true, false); const mesh = TriMesh.of(m.geometry); mesh.ask(); const b = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!), t = b.clone().applyMatrix4(m.matrixWorld); if (t.max.y - t.min.y > 1.5) return; out.push({ object: m, surface: s, mesh, inv: new Matrix4().copy(m.matrixWorld).invert(), x0: t.min.x, x1: t.max.x, z0: t.min.z, z1: t.max.z }); });
    this.flats = out; return out.length !== was.length || out.some((f, k) => f.object !== was[k]!.object);
  }
}
