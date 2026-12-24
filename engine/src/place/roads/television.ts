import { type InstancedMesh, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Random } from '../../core/random.ts';
import { LENS } from './crowd.ts';
import { newPose, type RoadLine, type TvCamera } from './line.ts';
import { shift, type Spot } from './mesh.ts';

const CELL = 10, key = (i: number, j: number) => (i + 5000) * 10007 + j + 5000;
/** Knows everything that stands around a road, down to the wires of a fence and the crowns of trees, and says whether one point can be seen from another. */
export class Sight {
  private cells = new Map<number, number[]>();
  private t: number[] = [];
  private seen: Uint32Array = new Uint32Array(0);
  private stamp = 0;
  constructor(object: Object3D) {
    object.traverse((o) => {
      const m = o as Mesh; if (!m.isMesh || (m as unknown as InstancedMesh).isInstancedMesh || !m.geometry.index || /^(solid|far lamps|road\||paint|marks|cuts|skid|reflector|streets|water)/.test(m.name)) return;
      const p = m.geometry.attributes.position.array, ix = m.geometry.index.array;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c]), z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2]); if (x1 - x0 > 160 || z1 - z0 > 160) continue;
        const n = this.t.length / 9; this.t.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]);
        for (let u = Math.floor(x0 / CELL); u <= Math.floor(x1 / CELL); u++) for (let v = Math.floor(z0 / CELL); v <= Math.floor(z1 / CELL); v++) { const k = key(u, v), l = this.cells.get(k); if (l) l.push(n); else this.cells.set(k, [n]); }
      }
    });
    this.seen = new Uint32Array(this.t.length / 9);
  }
  /** True when nothing stands between two points; what is within `skip` metres of either end does not count. */
  clear(a: Vector3, b: Vector3, skip = 0.15): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1, s = skip / l, steps = Math.ceil(Math.hypot(dx, dz) / (CELL * 0.45)) + 1, stamp = ++this.stamp, T = this.t; let last = -1;
    for (let q = 0; q <= steps; q++) {
      const i = Math.floor((a.x + (dx * q) / steps) / CELL), j = Math.floor((a.z + (dz * q) / steps) / CELL), k = key(i, j); if (k === last) continue; last = k;
      const list = this.cells.get(k); if (!list) continue;
      for (const n of list) {
        if (this.seen[n] === stamp) continue; this.seen[n] = stamp;
        const o = n * 9, e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2], e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-9) continue;
        const f = 1 / det, tx = a.x - T[o], ty = a.y - T[o + 1], tz = a.z - T[o + 2], u = (tx * px + ty * py + tz * pz) * f; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * f; if (v < 0 || u + v > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) * f; if (h > s && h < 1 - s) return false;
      }
    }
    return true;
  }
}

export interface Crew {
  /** Where the barrier or the edge of the ground beside the road is, metres from its middle on the side `f`. */
  edge: (d: number, f: 1 | -1) => number;
  /** The ground at a place. */
  ground: (x: number, z: number) => number;
  /** Heights of platforms to try, lowest first; 0 is a man standing on the ground. */
  heights: readonly number[];
  /** Metres behind the edge where a tower may stand. */
  behind: readonly number[];
  /** Longest and shortest stretch for one camera. */
  most: number;
  least: number;
  /** Straights with the distance at which each ends; a camera beyond the end looks back along it. */
  straights?: readonly { from: number; to: number }[];
  /** Places where a car comes out of a bend: a camera low on the grass, `side` is the outside of the bend. */
  exits?: readonly { from: number; to: number; side: 1 | -1 }[];
  /** Ready platforms, such as the terrace over the pits. */
  perches?: readonly Vector3[];
  /** Puts up a scaffold with its platform `height` metres above the spot. */
  build?: (spot: Spot, height: number) => void;
  /** Where cars drive: metres beside the middle. */
  line?: (d: number) => number;
}

/** Looks for camera places all along a road. Each sees its whole stretch, and together they leave no gap. */
export function television(route: RoadLine, sight: Sight, r: Random, o: Crew): TvCamera[] {
  const L = route.length, out: TvCamera[] = [], P = newPose(), car = (d: number) => { const p = route.at(d, o.line?.(d) ?? 0).point; p.y += 0.8; return p; };
  /** Share of a stretch that can be seen from a place. */
  const share = (eye: Vector3, from: number, to: number, stopAt = 1): number => { const n = Math.max(2, Math.ceil((to - from) / 11)); let ok = 0, bad = 0; for (let i = 0; i <= n; i++) { const c = car(from + ((to - from) * i) / n); if (c.distanceTo(eye) > 5 && sight.clear(eye, c)) ok++; else if (++bad / (n + 1) > 1 - stopAt) return 0; } return ok / (n + 1); };
  const stand = (d: number, side: number): Spot => { const f = side > 0 ? 90 : -90, p = route.pose(d, P), a = (f * Math.PI) / 180, fx = p.rz, fz = -p.rx, c = Math.cos(a), s = Math.sin(a), x = p.x + p.rx * side, z = p.z + p.rz * side; return { x, y: o.ground(x, z), z, r: [p.rx * c - fx * s, 0, p.rz * c - fz * s], u: [0, 1, 0], b: [-(fx * c + p.rx * s), 0, -(fz * c + p.rz * s)] }; };
  const lens = (t: Spot, H: number): Vector3 => { const p = H ? shift(t, 0, H + LENS.up, LENS.front) : shift(t, 0, 1.55, 0); return new Vector3(p.x, p.y, p.z); };
  /** Is there room for it, and is it not in the middle of another piece of road? */
  const room = (t: Spot, eye: Vector3): boolean => { const n = route.nearest(t); return Math.abs(n.side) > o.edge(n.distance, n.side > 0 ? 1 : -1) - 1.6 && sight.clear(new Vector3(t.x, t.y + 0.6, t.z), eye, 0.3); };
  const used: [number, number][] = [], free = (from: number, to: number) => used.every(([a, b]) => { for (const k of [-L, 0, L]) if (from + k < b - 1 && to + k > a + 1) return false; return true; });
  const take = (from: number, to: number, position: Vector3, t?: Spot, H = 0) => { used.push([from, to]); if (t && H) o.build?.(t, H); out.push({ position, from: ((from % L) + L) % L, to: ((to % L) + L) % L || L }); };

  // Head-on, down every straight.
  for (const q of o.straights ?? []) {
    const end = route.pose(q.to, newPose()), sx = Math.sin(end.heading), sz = -Math.cos(end.heading); let t: Spot | null = null;
    for (let e = 10; e < 320 && !t; e += 1) { const x = end.x + sx * e, z = end.z + sz * e, n = route.nearest({ x, z }), f = n.side > 0 ? 1 : -1; if (Math.abs(n.side) > o.edge(n.distance, f) + o.behind[0]) t = stand(n.distance, f * (o.edge(n.distance, f) + o.behind[0])); }
    if (!t) continue; let done = false;
    for (const long of [420, 340, 270, 200, 140]) { const from = Math.max(q.from, q.to - long), to = q.to + 6; if (done || to - from < 90) break; if (!free(from, to)) continue; for (const H of o.heights) { const eye = lens(t, H); if (H && room(t, eye) && share(eye, from, to, 1) === 1) { take(from, to, eye, t, H); done = true; break; } } }
  }
  // Low on the grass, where they come out of a bend.
  for (const q of o.exits ?? []) if (free(q.from, q.to)) { const d = q.to + 7, t = stand(d, q.side * (o.edge(d, q.side) - 1.2)), eye = new Vector3(t.x, t.y + 1.25, t.z); if (share(eye, q.from, q.to, 1) === 1) take(q.from, q.to, eye); }
  // Everything between: try places near by and keep the best.
  const fill = (from: number, to: number): void => {
    const len = to - from; if (len < 2) return;
    if (len > o.most) { const n = Math.ceil(len / o.most); for (let i = 0; i < n; i++) fill(from + (len * i) / n, from + (len * (i + 1)) / n); return; }
    let best = -1, pick: { eye: Vector3; t?: Spot; H: number } | null = null; const bend = route.pose((from + to) / 2, P).curve, inner = Math.sign(bend) as 1 | -1 | 0;
    const judge = (eye: Vector3, t: Spot | undefined, H: number, f: number): void => { const seen = share(eye, from, to, Math.max(0.55, best > 1 ? 1 : 0)); if (!seen) return; const away = car((from + to) / 2).distanceTo(eye), v = (seen === 1 ? 2 : seen) - Math.abs(away - 42) / 260 + (Math.abs(bend) > 1 / 400 && f === inner ? 0.12 : 0) + r.next() * 0.12; if (v > best) { best = v; pick = { eye, t, H }; } };
    for (const eye of o.perches ?? []) { const n = route.nearest(eye).distance, k = ((n - from) % L + L) % L; if (k < len + 30) judge(eye, undefined, 0, 0); }
    for (const at of [0.5, 0.75, 0.25, 1, 0]) for (const f of [1, -1] as const) for (const back of o.behind) for (const H of o.heights) { const d = from + len * at, t = stand(d, f * (o.edge(d, f) + back)), eye = lens(t, H); if (room(t, eye)) judge(eye, t, H, f); }
    const p = pick as { eye: Vector3; t?: Spot; H: number } | null;
    if ((best < 1 || !p) && len > o.least * 2) { fill(from, (from + to) / 2); fill((from + to) / 2, to); return; }
    if (p) take(from, to, p.eye, p.t, p.H); else { const t = stand((from + to) / 2, o.edge((from + to) / 2, 1) + o.behind[0]); take(from, to, lens(t, o.heights[o.heights.length - 1]), t, o.heights[o.heights.length - 1]); }
  };
  if (!used.length) fill(0, L);
  else {
    const sorted = used.map(([a, b]) => { const k = Math.floor(a / L) * L; return [a - k, b - k] as [number, number]; }).sort((a, b) => a[0] - b[0]), n = sorted.length;
    for (let i = 0; i < n; i++) { const a = sorted[i][1], next = i + 1 < n ? sorted[i + 1][0] : route.closed ? sorted[0][0] + L : L; if (next - a > 1) fill(a, next); }
    if (!route.closed && sorted[0][0] > 1) fill(0, sorted[0][0]);
  }
  // Slivers between two stretches go to whoever films next to them.
  out.sort((a, b) => a.from - b.from); const length = (c: TvCamera) => (((c.to - c.from) % L) + L) % L || L;
  for (let i = 0; i < out.length && out.length > 3; ) { if (length(out[i]) >= 32) { i++; continue; } const c = out[i], before = out[(i - 1 + out.length) % out.length]; if (i || route.closed) before.to = c.to; else out[1].from = c.from; out.splice(i, 1); }
  return out;
}
