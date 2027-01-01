import { type Object3D, Vector3 } from 'three/webgpu';
import type { Place, Route } from '../../contract.ts';
import { fail } from '../../core/errors.ts';

/** A place as everywhere in the engine, [x, z], [x, y, z] or a Vector3, as x, z and, where given, height. */
export function xzh(q: Place): number[] { if (Array.isArray(q)) return q.length === 3 ? [q[0], q[2], q[1]] : [...q]; const v = q as Vector3; return v?.y === undefined ? [v?.x, v?.z] : [v.x, v.z, v.y]; }
/** A list of places to lay a road along. */
export function course(part: string, name: string, list: readonly Place[], least: 2 | 3): number[][] {
  const out = list.map(xzh);
  if (out.length < least || !out.every((q) => (q.length === 2 || q.length === 3) && q.every(Number.isFinite))) fail(part, `${name} must be a list of at least ${least === 2 ? 'two' : 'three'} places`, `write ${name}: ${least === 2 ? '[[0, 0], [120, -60], [180, -200]]' : '[[-300, 0], [300, 0], [380, 250], [-200, 300]]'}, each [x, z] or [x, height, z] in metres.`);
  let long = 0; for (let i = 1; i < out.length; i++) long += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); if (long < 1) fail(part, `all places of ${name} are the same one`, 'a road needs a length: give places some metres apart, seen from above.'); // it would be smoothed for ever
  return out;
}
/** Says so when a number is outside of what a place can be built with. */
export function within(part: string, name: string, value: number, low: number, high: number, unit = ''): number {
  if (!(value >= low && value <= high)) fail(part, `${name} is ${value}`, `${name} can be ${low} to ${high}${unit && ' ' + unit}.`);
  return value;
}

/** A road seen from above as many points, about a metre apart. */
export interface Plan { x: number[]; z: number[]; closed: boolean }
export interface LineOptions {
  lanes: number;
  laneWidth: number;
  /** Height for every point of the plan, or one number. */
  y?: ArrayLike<number> | number;
  /** Lean in curves: the speed in m/s the road was built for, and the steepest lean as a slope. */
  bank?: { speed: number; max: number } | null;
  /** Slope from the middle to both edges on straights, so that water runs off. */
  crown?: number;
  /** Distances of expansion joints, sorted: the surface rises a centimetre over each. */
  joints?: readonly number[];
}
/** Where the road is at one distance: position, unit vector to the right, slopes. Reused, so copy what you keep. */
export interface Pose { x: number; y: number; z: number; rx: number; rz: number; grade: number; lean: number; curve: number; heading: number }

const DEG = 180 / Math.PI;
/** Height and half length of the hump at an expansion joint. */
export const JOINT_LIFT = 0.012, JOINT_HALF = 0.85;
const CELL = 48;

/** A place for a television camera: where its lens is, and which part of the road it films best (metres along the route). */
export interface TvCamera { position: Vector3; from: number; to: number }

/**
 * Sines, roots and what is added up from them differ in the last digits from machine to machine, and a road is full of questions that hang on them: is a
 * highway of 1400 m cut in two pieces or three, does a post belong to this piece or the next? So a line is rounded to a micrometre where it is made. Everything
 * worked out from it with plain arithmetic is then the same everywhere: to the last bit where an author gave the course in round numbers, which is where such
 * questions come up, and but for a micrometre here and there on long roads made from a seed.
 */
export const even = (v: number): number => Math.round(v * 1048576) / 1048576;
/** The same for one sine or root, finer. */
const unit = (v: number): number => Math.round(v * 4294967296) / 4294967296;

/** The middle line of a road by distance. Everything is looked up in tables a metre apart, so `at` and `nearest` cost well under a microsecond. */
export class RoadLine implements Route {
  readonly length: number;
  readonly closed: boolean;
  private crew: readonly TvCamera[] | (() => readonly TvCamera[]) = [];
  /** Where a television crew would film this road from, in driving order and without gaps; empty on roads nobody races on. Looked for when somebody asks. */
  get cameras(): readonly TvCamera[] { if (typeof this.crew === 'function') this.crew = this.crew(); return this.crew; }
  set cameras(c: readonly TvCamera[] | (() => readonly TvCamera[])) { this.crew = c; }
  readonly lanes: number;
  readonly laneWidth: number;
  /** Of a road on which people come the other way: our own lane and theirs, each in its own direction. Traffic on the whole road drives on both. */
  ways: readonly [RoadLine, RoadLine] | null = null;
  readonly crown: number;
  readonly joints: readonly number[];
  /** Metres between table rows. */
  readonly step: number;
  /** Table rows; a closed road repeats the first one at the end. */
  readonly rows: number;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  /** Heading in radians, never jumping by a full turn. */
  readonly th: Float64Array;
  readonly k: Float64Array;
  /** Fall per metre to the right: positive in right-hand bends. */
  readonly lean: Float64Array;
  private grid = new Map<number, number[]>();
  private coarse: number;
  /** Circles around stretches of it, to find the right one from far away. */
  private rounds: { x: number; z: number; r: number; from: number; to: number }[] = [];

  constructor(plan: Plan, o: LineOptions) {
    this.closed = plan.closed; this.lanes = o.lanes; this.laneWidth = o.laneWidth; this.crown = o.crown ?? 0; this.joints = o.joints ?? [];
    const X = plan.x.map(even), Z = plan.z.map(even), n0 = X.length, seg = plan.closed ? n0 : n0 - 1, run = new Float64Array(seg + 1);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % n0; run[i + 1] = run[i] + unit(Math.hypot(X[j] - X[i], Z[j] - Z[i])); }
    if (!(run[seg] > 0.1)) fail('route', 'nothing is left of this road once its bends are softened', 'give places farther apart, in metres, and do not lead it straight back the way it came.'); // it would be smoothed for ever
    const L = (this.length = run[seg]), n = Math.max(2, Math.round(L)), m = n + 1, step = (this.step = L / n), Y = o.y;
    this.rows = m;
    const x = (this.px = new Float64Array(m)), y = (this.py = new Float64Array(m)), z = (this.pz = new Float64Array(m)), th = (this.th = new Float64Array(m)), k = (this.k = new Float64Array(m)), lean = (this.lean = new Float64Array(m));
    for (let i = 0, s = 0; i < m; i++) {
      const d = Math.min(L, i * step);
      while (s < seg - 1 && run[s + 1] < d) s++;
      const t = Math.min(1, Math.max(0, (d - run[s]) / (run[s + 1] - run[s] || 1))), a = s, b = (s + 1) % n0;
      x[i] = X[a] + (X[b] - X[a]) * t; z[i] = Z[a] + (Z[b] - Z[a]) * t;
      y[i] = Y === undefined ? 0 : typeof Y === 'number' ? Y : even(Y[a] + (Y[b] - Y[a]) * t);
    }
    // Heading from the chord between the neighbours, unrolled; curvature from its change over a few metres.
    for (let i = 0; i < m; i++) {
      const a = i === 0 ? (this.closed ? m - 2 : 0) : i - 1, b = i === m - 1 ? (this.closed ? 1 : m - 1) : i + 1;
      let h = unit(Math.atan2(x[b] - x[a], -(z[b] - z[a])));
      if (i) { const was = th[i - 1]; h += Math.round((was - h) / (2 * Math.PI)) * 2 * Math.PI; }
      th[i] = h;
    }
    const turn = th[m - 1] - th[0], H = (i: number) => (i < 0 ? (this.closed ? th[i + m - 1] - turn : th[0]) : i >= m ? (this.closed ? th[i - m + 1] + turn : th[m - 1]) : th[i]), w = 3;
    for (let i = 0; i < m; i++) k[i] = (H(i + w) - H(i - w)) / (2 * w * step);
    if (o.bank) {
      const { speed, max } = o.bank;
      for (let i = 0; i < m; i++) lean[i] = Math.max(-max, Math.min(max, ((speed * speed * k[i]) / 9.81) * 0.45));
      smooth(lean, Math.round(18 / step), this.closed, 3);
    }
    this.coarse = Math.max(1, Math.round(12 / step));
    for (let i = 0; i < m; i += this.coarse) { const c = cell(x[i], z[i]), l = this.grid.get(c); if (l) l.push(i); else this.grid.set(c, [i]); }
    for (let from = 0, n = this.coarse * 16; from < m; from += n) { const to = Math.min(m, from + n), c = Math.min(m - 1, from + (n >> 1)); let r = 0; for (let i = from; i < to; i += this.coarse) r = Math.max(r, Math.hypot(x[i] - x[c], z[i] - z[c])); this.rounds.push({ x: x[c], z: z[c], r, from, to }); }
  }

  /** Table position for a distance: row, and how far towards the next. Open roads go straight on past their ends. */
  private row(d: number): number { return this.closed ? (((d % this.length) + this.length) % this.length) / this.step : d / this.step; }

  /** Rise of the surface at joints. */
  lift(d: number): number {
    const J = this.joints;
    if (!J.length) return 0;
    if (this.closed) d = ((d % this.length) + this.length) % this.length;
    let lo = 0, hi = J.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (J[mid] < d - JOINT_HALF) lo = mid + 1; else hi = mid; }
    const e = Math.abs(J[lo] - d);
    return e < JOINT_HALF ? JOINT_LIFT * (0.5 + 0.5 * Math.cos((Math.PI * e) / JOINT_HALF)) : 0;
  }

  pose(d: number, o: Pose): Pose {
    const f = this.row(d), i = Math.max(0, Math.min(this.rows - 2, Math.floor(f))), t = f - i, u = Math.min(1, Math.max(0, t)), j = i + 1, h = this.th[i] + (this.th[j] - this.th[i]) * u;
    o.x = this.px[i] + (this.px[j] - this.px[i]) * t; o.z = this.pz[i] + (this.pz[j] - this.pz[i]) * t;
    o.y = this.py[i] + (this.py[j] - this.py[i]) * t;
    o.grade = (this.py[j] - this.py[i]) / this.step; o.heading = h; o.rx = unit(Math.cos(h)); o.rz = unit(Math.sin(h));
    o.lean = this.lean[i] + (this.lean[j] - this.lean[i]) * u; o.curve = this.k[i] + (this.k[j] - this.k[i]) * u;
    return o;
  }
  /** Height of the surface beside the middle line, relative to it: lean in bends, crown on straights. */
  cross(lean: number, side: number): number { const c = this.crown; return -side * lean - (c > 0 ? Math.abs(side) * Math.max(0, c - Math.abs(lean)) : 0); }

  at(distance: number, side = 0): { point: Vector3; heading: number; bank: number; curve: number } {
    if (!Number.isFinite(distance + side)) broken('at', distance, side);
    const p = this.pose(distance, tmp);
    return { point: new Vector3(p.x + p.rx * side, p.y + this.cross(p.lean, side) + this.lift(distance), p.z + p.rz * side), heading: (((p.heading * DEG) % 360) + 360) % 360, bank: Math.atan(p.lean) * DEG, curve: p.curve };
  }

  /**
   * Speed in km/h at which the bend at a distance can be taken; 400 where nothing stands in the way of flat out. `grip` is what the car holds
   * sideways, in g: 0.9 for a good road car, 0.65 for the same car in the rain. With `ahead` it is the slowest of the next so many metres: what to brake for.
   */
  limit(distance: number, grip = 1, ahead = 0): number {
    if (!Number.isFinite(distance + grip + ahead)) broken('limit', distance, grip, ahead); let most = 400;
    for (let e = 0; ; e = Math.min(ahead, e + 4)) {
      const p = this.pose(distance + e, tmp), k = Math.abs(p.curve), tilt = Math.sign(p.curve) * p.lean; // a road that leans into the bend carries part of the load
      if (k > 1e-6) most = Math.min(most, 3.6 * Math.sqrt((9.81 * Math.max(0.05, grip + tilt)) / (Math.max(0.2, 1 - grip * tilt) * k)));
      if (e >= ahead) return most;
    }
  }

  /** Where the road runs straight for at least so many metres, in driving order. On a closed road the last one may go on past the start line: `to` is then more than `length`. */
  straights(metres = 400): { from: number; to: number }[] {
    const L = this.length, bent = (d: number) => Math.abs(this.pose(d, tmp).curve) > 1 / 5000, out: { from: number; to: number }[] = []; let begin = 0;
    if (this.closed) while (begin < L && !bent(begin)) begin += 5; // starts counting in a bend, so that none is cut in two
    let from = -1; for (let d = begin; d <= begin + L; d += 5) { const b = bent(d) || d + 5 > begin + L; if (!b && from < 0) from = d; if (b && from >= 0) { if (d - from >= metres) out.push(from >= L ? { from: from - L, to: d - L } : { from, to: d }); from = -1; } }
    return out.map((q) => ({ from: Math.round(q.from), to: Math.round(q.to) })).sort((a, b) => a.from - b.from);
  }

  /** Where along the road a place is, and how many metres to the right of its middle. With a height it tells two levels of a road apart. `rough`: a hundred metres off and more any stretch about as near will do; land is laid by that, and has to stay as it is. */
  nearest(place: Place | { x: number; y?: number; z: number }, rough = false): { distance: number; side: number } {
    const p = Array.isArray(place) ? { x: place[0], y: place.length === 3 ? place[1] : undefined, z: place.length === 2 || place.length === 3 ? place[place.length - 1] : NaN } : (place as Object3D | null)?.isObject3D ? (place as Object3D).getWorldPosition(new Vector3()) : (place as { x: number; y?: number; z: number }), X = p?.x, Z = p?.z, Y = p?.y; if (!Number.isFinite(X + Z + (Y ?? 0))) fail('route.nearest', `${told(place)} is no place`, 'give it a position, [x, z] or [x, height, z]: route.nearest(car.position).distance is how far along the road the car is.');
    const cx = Math.floor(X / CELL), cz = Math.floor(Z / CELL), { px, py, pz } = this;
    let best = -1, d2 = Infinity;
    // Where a road crosses itself on another level, height decides.
    const look = (i: number) => { const a = px[i] - X, b = pz[i] - Z, c = Y === undefined ? 0 : (py[i] - Y) * 1.5, d = a * a + b * b + c * c; if (d < d2) { d2 = d; best = i; } };
    for (let r = 0; r < 3; r++) {
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const l = this.grid.get(key(cx + a, cz + b)); if (l) for (const i of l) look(i); }
      if (best >= 0 && d2 < (r * CELL) ** 2) break;
    }
    if (best < 0 || (!rough && d2 > (2 * CELL) ** 2)) { // so far off that another stretch may be nearer, beyond the squares that were looked at
      if (!rough && !this.closed) look(this.rows - 1); // the very end is none of the places every 12 m, and beyond it nothing is nearer
      const away = this.rounds.map((c) => Math.max(0, Math.hypot(X - c.x, Z - c.z) - c.r)); let first = 0; away.forEach((d, i) => { if (d < away[first]) first = i; });
      for (let k = -1; k < away.length; k++) { const c = this.rounds[k < 0 ? first : k]; if (k !== first && away[k < 0 ? first : k] ** 2 < d2) for (let i = c.from; i < c.to; i += this.coarse) look(i); }
    }
    // Down to the single row, then onto the line itself.
    for (let s = this.coarse >> 1; s >= 1; s >>= 1) for (;;) { const b0 = best; if (b0 - s >= 0) look(b0 - s); else if (this.closed) look(b0 - s + this.rows - 1); if (b0 + s < this.rows) look(b0 + s); else if (this.closed) look(b0 + s - this.rows + 1); if (best === b0) break; }
    let d = best * this.step, side = 0;
    for (let i = 0; i < 4; i++) {
      const q = this.pose(d, tmp), ex = X - q.x, ez = Z - q.z, along = ex * q.rz - ez * q.rx;
      side = ex * q.rx + ez * q.rz;
      if (Math.abs(along) < 1e-5) break;
      d += along / Math.max(0.2, 1 - side * q.curve);
      if (!this.closed && (d < 0 || d > this.length)) { d = Math.min(this.length, Math.max(0, d)); const e = this.pose(d, tmp); side = (X - e.x) * e.rx + (Z - e.z) * e.rz; break; }
    }
    if (this.closed) d = ((d % this.length) + this.length) % this.length;
    return { distance: d, side };
  }

  /** Is a place surely farther than so many metres from the middle line? Quick: only the circles are asked. */
  beyond(x: number, z: number, metres: number): boolean { for (const c of this.rounds) { const a = c.x - x, b = c.z - z, r = c.r + metres + this.coarse * this.step; if (a * a + b * b <= r * r) return false; } return true; }
  /** Metres from a point to the middle line, seen from above; stops looking beyond `far`: then it may also be Infinity. */
  away(x: number, z: number, far = Infinity): number {
    if (far < Infinity && this.beyond(x, z, far)) return Infinity;
    const r = Math.min(3, Math.ceil(far / CELL) + 1), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = Infinity, at = -1;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const l = this.grid.get(key(cx + a, cz + b)); if (l) for (const i of l) { const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2; if (d < best) { best = d; at = i; } } }
    if (at < 0) return Infinity;
    for (let i = Math.max(0, at - this.coarse), e = Math.min(this.rows - 1, at + this.coarse); i <= e; i++) { const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2; if (d < best) best = d; }
    return Math.sqrt(best);
  }

  /** A line beside this one, for one lane or the other carriageway; `reverse` for traffic that comes towards us. */
  beside(side: number, o: { lanes: number; laneWidth?: number; reverse?: boolean }): RoadLine {
    const x: number[] = [], z: number[] = [], y: number[] = [], n = this.closed ? this.rows - 1 : this.rows, q = { ...tmp }, joints: number[] = [];
    for (let i = 0; i < n; i++) { const d = i * this.step, p = this.pose(d, q); x.push(p.x + p.rx * side); z.push(p.z + p.rz * side); y.push(p.y + this.cross(p.lean, side)); }
    if (o.reverse) { x.reverse(); y.reverse(); z.reverse(); }
    const l = new RoadLine({ x, z, closed: this.closed }, { lanes: o.lanes, laneWidth: o.laneWidth ?? this.laneWidth, y });
    // Lean and joints come from the parent: it is the same surface.
    for (let i = 0; i < l.rows; i++) { const s = this.pose(this.nearest({ x: l.px[i], y: l.py[i], z: l.pz[i] }).distance, q).lean; l.lean[i] = o.reverse ? -s : s; }
    for (const j of this.joints) { const p = this.pose(j, q); joints.push(l.nearest({ x: p.x + p.rx * side, y: p.y, z: p.z + p.rz * side }).distance); }
    (l as { joints: readonly number[] }).joints = joints.sort((a, b) => a - b);
    return l;
  }

  /** Distances at which the road is cut into pieces so that no edge is further than `off` metres from the true curve. */
  stations(from: number, to: number, o: { off?: number; most?: number; half?: number; also?: readonly number[] } = {}): number[] {
    const { off = 0.012, most = 9, half = 6, also = [] } = o, out = [from], q = { ...tmp };
    for (let d = from; d < to - 0.01; ) {
      let c = 0, far = most;
      const { lean, grade } = this.pose(d, q);
      // Bends need short pieces, and so do hilltops, dips and a surface that twists.
      for (let e = 0; e <= most; e += 1.5) { const p = this.pose(d + e, q); c = Math.max(c, Math.abs(p.curve)); if (e > 0 && (Math.abs(p.lean - lean) * half > 0.09 || (Math.abs(p.grade - grade) * e) / 8 > off)) { far = Math.max(1.5, e); break; } }
      const s = Math.min(far, Math.max(1.5, Math.sqrt((8 * off) / Math.max(1e-6, c / Math.max(0.3, 1 - half * c)))));
      const rest = to - d; d = rest <= s * 1.02 ? to : rest < s * 1.6 - 1e-6 ? d + rest / 2 : d + s;
      out.push(d);
    }
    if (also.length) { for (const a of also) if (a > from + 0.01 && a < to - 0.01) out.push(a); out.sort((a, b) => a - b); return out.filter((v, i) => i === 0 || v - out[i - 1] > 0.02); }
    return out;
  }
}
const key = (x: number, z: number) => (x + 4096) * 8192 + (z + 4096), cell = (x: number, z: number) => key(Math.floor(x / CELL), Math.floor(z / CELL));
const tmp: Pose = { x: 0, y: 0, z: 0, rx: 1, rz: 0, grade: 0, lean: 0, curve: 0, heading: 0 };
export const newPose = (): Pose => ({ ...tmp });

const told = (v: unknown): string => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.join(', ')}]` : 'x' in v ? `{ x: ${(v as Vector3).x}, y: ${(v as Vector3).y}, z: ${(v as Vector3).z} }` : 'an object') : String(v));
/** Somebody asks a road about a number that is none, mostly a position. */
function broken(call: 'at' | 'limit', ...given: unknown[]): never {
  const place = given.some((v) => typeof v === 'object' && v !== null);
  fail(`route.${call}`, `${call}(${given.map(told).join(', ')}) needs ${place ? 'metres along the road, not a place' : 'numbers'}`, place ? `ask route.nearest(car.position).distance first: route.${call}(route.nearest(car.position).distance).` : call === 'at' ? 'at(distance, side) takes metres along the road and metres to the right of its middle; a calculation before this call produced a broken number.' : 'limit(distance, grip, ahead) takes metres along the road, grip in g (0.9 for a road car) and metres ahead.');
}

/** Points across a surface, close enough together that it can twist without folding. */
export function across(a: number, b: number, y = 0, step = 3.6): (readonly [number, number])[] { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => [a + ((b - a) * i) / n, y] as const); }

/** Running average, repeated: three rounds come close to a bell curve. Open ends stay where they are. */
export function smooth(a: Float64Array | number[], radius: number, closed: boolean, rounds = 3): void {
  const n = a.length, r = Math.max(0, Math.round(radius));
  if (!r || n < 3) return;
  const src = new Float64Array(n), last = closed && a instanceof Float64Array ? n - 1 : n; // tables of closed roads repeat their first row
  for (let k = 0; k < rounds; k++) {
    src.set(a);
    const get = (i: number) => (closed ? src[((i % last) + last) % last] : i < 0 ? 2 * src[0] - src[Math.min(n - 1, -i)] : i >= n ? 2 * src[n - 1] - src[Math.max(0, 2 * n - 2 - i)] : src[i]);
    let s = 0;
    for (let i = -r; i <= r; i++) s += get(i);
    for (let i = 0; i < n; i++) { a[i] = s / (2 * r + 1); s += get(i + r + 1) - get(i - r); }
  }
  if (last !== n) a[n - 1] = a[0];
}

/** Straights joined by arcs: corner points and the radius wanted at each, as roads are laid out on paper. */
export function arcs(points: readonly (readonly number[])[], radius: (i: number) => number, closed: boolean): Plan {
  const n = points.length, x: number[] = [], z: number[] = [], put = (a: number, b: number) => { const l = x.length; if (!l || Math.hypot(x[l - 1] - a, z[l - 1] - b) > 0.05) { x.push(a); z.push(b); } };
  const cut: { ax: number; az: number; bx: number; bz: number; cx: number; cz: number; r: number; from: number; sweep: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[(i - 1 + n) % n], b = points[(i + 1) % n];
    const ux = a[0] - p[0], uz = a[1] - p[1], vx = b[0] - p[0], vz = b[1] - p[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz), cos = Math.max(-1, Math.min(1, (ux * vx + uz * vz) / (lu * lv))), half = Math.acos(cos) / 2;
    if ((!closed && (i === 0 || i === n - 1)) || half > 1.56) { cut.push({ ax: p[0], az: p[1], bx: p[0], bz: p[1], cx: 0, cz: 0, r: 0, from: 0, sweep: 0 }); continue; }
    const t = Math.min(radius(i) / Math.tan(half), 0.47 * Math.min(lu, lv)), r = t * Math.tan(half), ax = p[0] + (ux / lu) * t, az = p[1] + (uz / lu) * t, bx = p[0] + (vx / lv) * t, bz = p[1] + (vz / lv) * t, h = r / Math.sin(half);
    const mx = ux / lu + vx / lv, mz = uz / lu + vz / lv, ml = Math.hypot(mx, mz), cx = p[0] + (mx / ml) * h, cz = p[1] + (mz / ml) * h, from = Math.atan2(az - cz, ax - cx);
    let sweep = Math.atan2(bz - cz, bx - cx) - from;
    sweep -= Math.round(sweep / (2 * Math.PI)) * 2 * Math.PI;
    cut.push({ ax, az, bx, bz, cx, cz, r, from, sweep });
  }
  const line = (ax: number, az: number, bx: number, bz: number) => { const l = even(Math.hypot(bx - ax, bz - az)), c = Math.max(1, Math.round(l / 1.5)); for (let i = 0; i <= c; i++) put(ax + ((bx - ax) * i) / c, az + ((bz - az) * i) / c); };
  for (let i = 0; i < n; i++) {
    const c = cut[i], q = cut[(i + 1) % n];
    if (c.r) { const m = Math.max(2, Math.ceil(Math.abs(c.sweep * c.r) / 1.2)); for (let j = 0; j <= m; j++) { const a = c.from + (c.sweep * j) / m; put(c.cx + Math.cos(a) * c.r, c.cz + Math.sin(a) * c.r); } }
    if (closed || i < n - 1) line(c.bx, c.bz, q.ax, q.az);
  }
  if (closed && Math.hypot(x[0] - x[x.length - 1], z[0] - z[z.length - 1]) < 0.3) { x.pop(); z.pop(); }
  return ease({ x, z, closed }, 9);
}

/** A soft curve through given points. */
export function through(points: readonly (readonly number[])[], closed: boolean, soften = 6): Plan & { t: number[] } {
  const n = points.length, x: number[] = [], z: number[] = [], t: number[] = [], P = (i: number) => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), m = Math.max(2, Math.ceil(even(Math.hypot(c[0] - b[0], c[1] - b[1])) / 1.2)), len = (p: readonly number[], q: readonly number[]) => Math.sqrt(Math.hypot(p[0] - q[0], p[1] - q[1])) || 1e-3;
    // Centripetal: no loops and no overshoot at points that lie close together.
    const t1 = len(a, b), t2 = t1 + len(b, c), t3 = t2 + len(c, d);
    for (let k = 0; k < m; k++) {
      const u = t1 + ((t2 - t1) * k) / m, e = (j: 0 | 1) => {
        const A1 = a === b ? b[j] : (a[j] * (t1 - u) + b[j] * u) / t1, A2 = (b[j] * (t2 - u) + c[j] * (u - t1)) / (t2 - t1), A3 = c === d ? c[j] : (c[j] * (t3 - u) + d[j] * (u - t2)) / (t3 - t2);
        const B1 = (A1 * (t2 - u) + A2 * u) / t2, B2 = (A2 * (t3 - u) + A3 * (u - t1)) / (t3 - t1);
        return (B1 * (t2 - u) + B2 * (u - t1)) / (t2 - t1);
      };
      x.push(e(0)); z.push(e(1)); t.push(i + k / m);
    }
  }
  if (!closed) { x.push(points[n - 1][0]); z.push(points[n - 1][1]); t.push(n - 1); }
  return { ...ease({ x, z, closed }, soften), t };
}

/** Rounds the change from straight to bend, as a driver turns the wheel. Points stay about where they were. */
function ease(p: Plan, metres: number): Plan { const r = Math.round(metres / 1.25); for (const l of [p.x, p.z]) { smooth(l, r, p.closed, 3); l.forEach((v, i) => (l[i] = even(v))); } return p; }
