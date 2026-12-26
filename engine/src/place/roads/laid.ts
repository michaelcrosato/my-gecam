import { Group, type Material, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Surface } from '../../contract.ts';
import { Claim, type Claimed } from '../../world/claims.ts';
import type { World } from '../../world/index.ts';
import { hills, Relief, sheet } from './land.ts';
import { newPose, type Plan, type RoadLine, smooth } from './line.ts';
import type { Look } from './look.ts';
import { extra, sweep } from './mesh.ts';
import type { Section } from './works.ts';

// Roads and airfields on ground that somebody else has made: nature's land, which makes room for them, or any mesh, which does not.

/** Metres of shoulder beside a pavement. */
const SHOULDER = 0.7;
/** A floor with less room above it than this is none (World.ground asks for 1.5 m). */
const ROOM = 1.4;
/** Grounds nobody lays a bank on: the next road, a yard, a floor. */
const PAVED: readonly Surface[] = ['asphalt', 'concrete', 'tile', 'wood', 'metal'];

/** The ground a road needs: its pavement and shoulders. Land that yields to claims comes up or down to it by itself, and nothing grows on it. */
export class Corridor implements Claimed {
  readonly owner: Object3D; readonly y: number; readonly country = null; readonly verge = true;
  private line: RoadLine; private half: number;
  /** Cells of 16 m from which the road is not far; anywhere else one need not look for it. */
  private close = new Set<number>();
  private box = [Infinity, Infinity, -Infinity, -Infinity];
  private p = newPose(); private seen = { x: NaN, z: NaN, far: 0, h: 0 };
  constructor(owner: Object3D, line: RoadLine, half: number) {
    this.owner = owner; this.line = line; this.half = half; this.y = line.py[line.rows >> 1]; const b = this.box, step = Math.max(1, Math.round(6 / line.step));
    for (let i = 0; i < line.rows; i += step) { const x = line.px[i], z = line.pz[i], a = Math.floor(x / 16), c = Math.floor(z / 16); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) this.close.add((a + j) * 65536 + c + k); }
  }
  private look(x: number, z: number): { far: number; h: number } {
    const s = this.seen; if (s.x === x && s.z === z) return s;
    const { distance, side } = this.line.nearest({ x, z }), p = this.line.pose(distance, this.p); s.x = x; s.z = z; s.far = Math.hypot(x - p.x, z - p.z); s.h = p.y + this.line.cross(p.lean, Math.max(-this.half, Math.min(this.half, side))); return s;
  }
  out(x: number, z: number): number {
    if (this.close.has(Math.floor(x / 16) * 65536 + Math.floor(z / 16))) return this.look(x, z).far - this.half - SHOULDER;
    const [x0, z0, x1, z1] = this.box; return Math.max(99, Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0)));
  }
  level(x: number, z: number): number { return this.look(x, z).h; }
}

/** Heights for a road that follows the ground under it, smoothed as roads are; level where there is none yet. */
export function follow(g: Game, plan: Plan, half: number): Float64Array {
  const n = plan.x.length, y = new Float64Array(n); let last = NaN, first = -1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = plan.x[b] - plan.x[a], dz = plan.z[b] - plan.z[a], l = Math.hypot(dx, dz) || 1; let sum = 0, m = 0;
    for (const t of [-1, -0.5, 0, 0.5, 1]) { const q = g.world.ground(plan.x[i] - (dz / l) * half * t, plan.z[i] + (dx / l) * half * t); if (!q.none) { sum += q.y; m++; } }
    if (m) { last = sum / m; if (first < 0) first = i; } y[i] = last;
  }
  for (let i = 0; i < n && !(y[i] === y[i]); i++) y[i] = first < 0 ? 0 : y[first];
  smooth(y, 10, plan.closed, 3); return y;
}
/** Lifts a road where ground that did not make room for it would come through the pavement. */
export function clearOf(g: Game, line: RoadLine, half: number): void {
  const n = line.rows, need = new Float64Array(n), lift = new Float64Array(n), p = newPose(); let any = false;
  for (let i = 0; i < n; i++) { line.pose(i * line.step, p); for (let t = -1; t <= 1; t += 0.25) { const s = t * half, q = g.world.ground(p.x + p.rx * s, p.z + p.rz * s); if (!q.none) need[i] = Math.max(need[i], q.y + 0.025 - p.y - line.cross(p.lean, s)); } if (need[i] > 0) any = true; }
  if (!any) return;
  for (let i = 0; i < n; i++) for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) lift[i] = Math.max(lift[i], need[k]);
  smooth(lift, 4, line.closed, 2); for (let i = 0; i < n; i++) line.py[i] += Math.max(lift[i], need[i]);
}

/** A place on the rim of a pavement, as high as the pavement is there, and the way out from it. */
export interface Rim { x: number; y: number; z: number; ux: number; uz: number }

/** Pictures for a bank: where grass grows beside it, where none does, and the gravel of the shoulder. */
export interface Soil { grass: string; bare: string; shoulder?: string }
const ragged = hills(77);
/** Shoulders and banks between a pavement and the ground around it. */
export class Banks {
  private g: Game; private look: Look; private of: Soil; private relief = new Relief();
  constructor(g: Game, look: Look, of: Soil) { this.g = g; this.look = look; this.of = of; }
  /** Height of the ground, banks included. */
  height(x: number, z: number): number { return this.relief.at(x, z) ?? this.g.world.ground(x, z).y; }

  /** Both sides of a stretch of road. */
  road(s: Section, line: RoadLine, from: number, to: number, half: number): void {
    { let deep = 0; const at = line.stations(from, to, { half, most: 5 }); for (const d of at) for (const t of [-1, 0, 1]) { const p = line.at(d, t * half).point, h = this.g.world.ground(p.x, p.z, p.y + 4); if (!h.none) deep = Math.max(deep, p.y - h.y); } for (let k = 1; k * ROOM < deep; k++) sweep(s.solid('dirt'), line, at, [[half, -k * ROOM], [-half, -k * ROOM]]); }
    const at = line.stations(from, to, { half, most: 3 }); for (const side of [-1, 1]) this.lay(s, at.map((d) => rim(line, d, side * half, 0)), side < 0);
  }
  /** Around the end of a road: `way` -1 at its beginning, 1 at its end. */
  end(s: Section, line: RoadLine, way: 1 | -1, half: number): void {
    const d = way > 0 ? line.length : 0, l: Rim[] = []; for (const a of [-90, -60, -30]) l.push(rim(line, d, -half, a, way)); for (const t of [-1, -0.5, 0, 0.5, 1]) l.push(rim(line, d, t * half, 0, way)); for (const a of [30, 60, 90]) l.push(rim(line, d, half, a, way)); this.lay(s, l, way > 0);
  }
  /**
   * A shoulder, and from there 1:2 down to the ground; where the ground rises beside the pavement only a strip that runs out on it. `flip`: seen from
   * the pavement the places follow each other to the left.
   */
  lay(s: Section, rims: readonly Rim[], flip: boolean): void {
    const n = rims.length, m = 6, X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n), under = (q: Rim, r: number) => this.g.world.ground(q.x + q.ux * r, q.z + q.uz * r, q.y + 4), votes = new Map<Surface, number>();
    const foot = rims.map((q) => {
      const h = under(q, SHOULDER); if (h.none) return 2.4; if (PAVED.includes(h.surface)) return 0; votes.set(h.surface, (votes.get(h.surface) ?? 0) + 1);
      if (h.y > q.y - 0.06) return SHOULDER + 0.45 + 0.35 * ragged(q.x / 3.1, q.z / 3.1); for (let r = SHOULDER + 0.4; r < 14; r += 0.4) { const b = under(q, r); if (!b.none && b.y > q.y - 0.08 - (r - SHOULDER) / 2) return r; } return 14;
    });
    // The toe of the bank runs along smoothly.
    for (const way of [1, -1]) for (let k = 1; k < n; k++) { const i = way > 0 ? k : n - 1 - k, j = i - way; if (foot[i]) foot[i] = Math.max(foot[i], foot[j] - Math.hypot(rims[i].x - rims[j].x, rims[i].z - rims[j].z) * 0.6); }
    rims.forEach((q, i) => {
      const f = foot[i], end = f ? under(q, f) : null, low = end && !end.none ? end.y + 0.012 : q.y - 0.05 - (f - SHOULDER) / 2;
      for (let k = 0; k < m; k++) {
        const r = k === 0 ? -0.1 : k === 1 ? Math.min(SHOULDER, f || 0.3) : k === 5 ? f + 0.45 : SHOULDER + ((f || 0.4) - SHOULDER) * ((k - 1) / 3), h = under(q, r), t = Math.max(0, r - SHOULDER) / Math.max(0.1, f - SHOULDER), c = i * m + k;
        let y = k === 0 ? q.y - 0.035 : (q.y - 0.05) * (1 - t) + low * t; if (k && k < 5 && !h.none) y = Math.max(y, h.y + 0.015); if (k === 5) y = (h.none ? low : Math.min(h.y, low)) - 0.14; if (!f && k) y = Math.min(q.y, h.none ? q.y : h.y) - 0.2; // beside another pavement it goes under it
        X[c] = q.x + q.ux * r; Z[c] = q.z + q.uz * r; Y[c] = y; E[c] = extra([0.95, 0.9, 0.45, 0.2, 0.1, 0][k], 0);
      }
    });
    const most = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'dirt', green = most === 'grass', beside = (i: number): Object3D | null | undefined => { const q = rims[i]; return this.g.world.ray(v.set(q.x + q.ux * foot[i], q.y + 4, q.z + q.uz * foot[i]), DOWN, 40)?.object; }, own = plain(beside(n >> 1)) ?? [n >> 1, n >> 2, (n * 3) >> 2, 0, n - 1].map((i) => wild(beside(i))).find(Boolean) ?? null;
    const { grass, bare, shoulder } = this.of, soil = s.soup(this.look.ground('bank', { flat: green ? grass : bare, other: shoulder ?? bare, otherTint: shoulder ? 0.95 : 0.4, otherHue: shoulder && '#b4d4f2', tint: green ? 0.4 : 0.3, dull: green ? '#7c7a40' : '#4a3e2c', surface: green ? 'grass' : 'dirt' }));
    // On ground of one plain colour the bank has that colour as well, and on nature's land it is painted as the land is: whatever grows there, and in whatever season, no seam shows.
    sheet(soil, X, Y, Z, E, m, n, flip, (_, k) => !own || k < 1); if (own) sheet(s.soup(own), X, Y, Z, E, m, n, flip, (_, k) => k > 0); this.stop(s, most, X, Y, Z, E, m, n, flip);
  }
  /** Makes a sheet solid. The ground that was there may lie far below it: floors that face down lie between, so that nobody who asks for the ground at a place is sent there. */
  private stop(s: Section, surface: Surface, X: Float64Array, Y: Float64Array, Z: Float64Array, E: Uint32Array, m: number, n: number, flip: boolean): void {
    const hull = s.solid(surface), start = hull.used; let deep = 0; for (let i = 0; i < X.length; i++) { const h = this.g.world.ground(X[i], Z[i], Y[i] + 0.5); if (!h.none) deep = Math.max(deep, Y[i] - h.y); }
    sheet(hull, X, Y, Z, E, m, n, flip, () => true); this.relief.add(hull.corners(start)); for (let k = 1; k * ROOM < deep; k++) sheet(hull, X, Y.map((y) => y - k * ROOM), Z, E, m, n, !flip, () => true);
  }
  /** Level ground of a material of ours where the ground that is there lies too low: a rectangle in cells, given by its points. */
  level(s: Section, material: Material, surface: Surface, nx: number, nz: number, at: (i: number, j: number) => readonly [x: number, y: number, z: number, e: number]): void {
    const m = nx + 1, n = nz + 1, X = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n); for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) [X[j * m + i], Y[j * m + i], Z[j * m + i], E[j * m + i]] = at(i, j);
    this.stop(s, surface, X, Y, Z, E, m, n, false); sheet(s.soup(material), X, Y, Z, E, m, n, false, () => true);
  }
}
const v = new Vector3(), DOWN = new Vector3(0, -1, 0);
/** The material of a mesh, if it is one plain colour and nothing else. */
function plain(o: Object3D | null | undefined): Material | null { const m = (o as Mesh | null | undefined)?.material as (MeshStandardMaterial & { colorNode?: unknown }) | Material[] | undefined; return m && !Array.isArray(m) && m.isMeshStandardMaterial && !m.map && !m.colorNode && !m.vertexColors && !m.transparent && !m.normalMap ? m : null; }
/** The material of nature's own ground, which can be laid anywhere on it. */
function wild(o: Object3D | null | undefined): Material | null { const m = (o as Mesh | null | undefined)?.material as Material | undefined; return m?.userData?.anywhere ? m : null; }
/** A rim beside a road: `side` metres to the right of it at a distance, looking out sideways, or over its end (`way`) and `turn` degrees to the right of that. */
function rim(line: RoadLine, d: number, side: number, turn: number, way: 0 | 1 | -1 = 0): Rim {
  const p = line.pose(d, newPose()), y = p.y + line.cross(p.lean, side), x = p.x + p.rx * side, z = p.z + p.rz * side; if (!way) return { x, y, z, ux: p.rx * Math.sign(side), uz: p.rz * Math.sign(side) };
  const a = (turn * Math.PI) / 180, on = Math.cos(a) * way, right = Math.sin(a); return { x, y, z, ux: p.rz * on + p.rx * right, uz: -p.rx * on + p.rz * right };
}

/** A level rectangle: its origin, the direction in which it is long, and how far it reaches along that and to the right of it. */
export interface Yard { x: number; z: number; sx: number; sz: number; u0: number; u1: number; v0: number; v1: number }
const inYard = (q: Yard, u: number, v: number): [number, number] => [q.x + q.sx * u - q.sz * v, q.z + q.sz * u + q.sx * v];
/** Finds the height of a level place on ground that is there: as high as wanted or as the ground on the whole, above all that does not make room for it. `low`: somewhere the ground lies so far below that it needs a bed. */
export function settle(g: Game, object: Object3D, q: Yard, wanted?: number): { y: number; low: boolean } {
  const look = (fn: (y: number | null) => void) => { const n = Math.ceil((q.u1 - q.u0) / 8), m = Math.ceil((q.v1 - q.v0) / 8); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const h = g.world.ground(...inYard(q, q.u0 + 2 + ((q.u1 - q.u0 - 4) * i) / n, q.v0 + 2 + ((q.v1 - q.v0 - 4) * j) / m)); fn(h.none ? null : h.y); } }; // not at its very rim, where the land begins to rise or fall
  let sum = 0, n = 0; look((h) => { if (h !== null) { sum += h; n++; } }); let y = wanted ?? (n ? sum / n : 0), low = false;
  const anchor = new Group(); anchor.position.set(q.x, y, q.z); anchor.rotation.y = Math.atan2(-q.sz, q.sx); object.add(anchor); (g.world as World).claim(new Claim(anchor, [q.u0, q.v0, q.u1, q.v1], 0, null));
  look((h) => { if (h !== null) y = Math.max(y, h + 0.01); }); look((h) => { if (h === null || h < y - 0.12) low = true; }); return { y, low };
}
/** The bed of a level place where the ground is uneven: grass from rim to rim, and banks around it. */
export function platform(banks: Banks, list: readonly Section[], grass: Material, q: Yard, y: number, tone: (x: number, z: number) => number): void {
  const n = list.length, cells = Math.max(2, Math.round((q.v1 - q.v0) / 24)), rim = (u: number, v: number, a: number, b: number): Rim => { const [x, z] = inYard(q, u, v), l = Math.hypot(a, b); return { x, y, z, ux: (q.sx * a - q.sz * b) / l, uz: (q.sz * a + q.sx * b) / l }; };
  list.forEach((s, k) => {
    const a = q.u0 + ((q.u1 - q.u0) * k) / n, b = q.u0 + ((q.u1 - q.u0) * (k + 1)) / n, m = Math.max(2, Math.round((b - a) / 24)); banks.level(s, grass, 'grass', cells, m, (i, j) => { const [x, z] = inYard(q, a + ((b - a) * j) / m, q.v0 + ((q.v1 - q.v0) * i) / cells); return [x, y, z, tone(x, z)]; });
    const along = Array.from({ length: Math.ceil((b - a) / 5) + 1 }, (_, i, c = Math.ceil((b - a) / 5)) => a + ((b - a) * i) / c); for (const [v, d] of [[q.v0, -1], [q.v1, 1]]) banks.lay(s, along.map((u) => rim(u, v, 0, d)), d < 0);
  });
  // The two ends with their corners.
  for (const [u, d, s] of [[q.u0, -1, list[0]], [q.u1, 1, list[n - 1]]] as const) { const m = Math.ceil((q.v1 - q.v0) / 5), l: Rim[] = [rim(u, q.v0, 0, -1), rim(u, q.v0, d, -1)]; for (let i = 0; i <= m; i++) l.push(rim(u, q.v0 + ((q.v1 - q.v0) * i) / m, d, 0)); l.push(rim(u, q.v1, d, 1), rim(u, q.v1, 0, 1)); banks.lay(s, l, d > 0); }
}
