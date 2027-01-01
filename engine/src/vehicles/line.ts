import type { Vector3 } from 'three/webgpu';
import type { Route } from '../contract.ts';
import { G } from './spec.ts';

const RAD = Math.PI / 180, DS = 4, CHUNK = 128;
/** A piece of a road, looked up once and kept: position, direction, bend. Drivers ask for it thousands of times a second. */
interface Chunk { x: Float64Array; y: Float64Array; z: Float64Array; hx: Float32Array; hz: Float32Array; k: Float32Array; /** Rise per metre to the right. */ s: Float32Array }

/** Share of the dry grip that is left: rain, and above 100 km/h the water the tyres no longer push away (as in physics.ts). */
export function damp(wet: number, v: number): number { return 1 - 0.27 * wet - (wet > 0.6 && Math.abs(v) > 28 ? Math.min(0.3, (Math.abs(v) - 28) * 0.012) : 0); }

/**
 * A route as drivers see it: evenly spaced samples, a racing line, and how fast each point can be taken.
 * Distance d in metres along the route, side in metres to the right of its centre.
 */
export class Line {
  readonly route: Route;
  readonly length: number;
  readonly closed: boolean;
  /** Metres from the centre to the edge. */
  readonly half: number;
  private chunks = new Map<number, Chunk>();
  private racing: Float32Array | null = null;
  private racingK: Float32Array | null = null;
  private limits = new Map<string, Float32Array>();
  private readonly n: number;
  private readonly ds: number;
  // results of at()
  x = 0; y = 0; z = 0; hx = 0; hz = -1; k = 0; /** Rise per metre to the right: banking and crown. */ lean = 0;

  private static known = new WeakMap<Route, Line>();
  static of(r: Route): Line { let l = Line.known.get(r); if (!l) Line.known.set(r, (l = new Line(r))); return l; }
  private constructor(r: Route) {
    this.route = r; this.length = r.length; this.closed = r.closed; this.half = (r.lanes * r.laneWidth) / 2;
    this.n = Math.max(2, Math.round(Math.min(r.length, 60000) / DS)); this.ds = Math.min(r.length, 60000) / this.n;
  }

  wrap(d: number): number { const L = this.length; return this.closed ? ((d % L) + L) % L : d < 0 ? 0 : d > L ? L : d; }
  /** Metres from a to b going forward; on a closed route the short way, so it can be negative. */
  ahead(a: number, b: number): number { const L = this.length; if (!this.closed) return b - a; const g = (((b - a) % L) + L) % L; return g > L / 2 ? g - L : g; }

  private chunk(i: number): Chunk {
    let c = this.chunks.get(i);
    if (c) return c;
    c = { x: new Float64Array(CHUNK + 1), y: new Float64Array(CHUNK + 1), z: new Float64Array(CHUNK + 1), hx: new Float32Array(CHUNK + 1), hz: new Float32Array(CHUNK + 1), k: new Float32Array(CHUNK + 1), s: new Float32Array(CHUNK + 1) };
    for (let j = 0; j <= CHUNK; j++) { const d = this.wrap((i * CHUNK + j) * this.ds), p = this.route.at(d, 0), h = p.heading * RAD; c.s[j] = (this.route.at(d, 1).point.y - p.point.y) || 0; c.x[j] = p.point.x; c.y[j] = p.point.y; c.z[j] = p.point.z; c.hx[j] = Math.sin(h); c.hz[j] = -Math.cos(h); }
    // The bend from the directions themselves: routes differ in how they report it.
    for (let j = 0; j < CHUNK; j++) c.k[j] = (c.hx[j] * c.hz[j + 1] - c.hz[j] * c.hx[j + 1]) / this.ds; c.k[CHUNK] = c.k[CHUNK - 1];
    this.chunks.set(i, c);
    return c;
  }
  /** Point, direction and bend (1/m, positive to the right) at a distance and side, into this.x .. this.k. */
  at(d: number, side = 0): this {
    const q = this.wrap(d) / this.ds, i = Math.floor(q), t = q - i, c = this.chunk(Math.floor(i / CHUNK)), j = i % CHUNK, u = 1 - t;
    let hx = c.hx[j] * u + c.hx[j + 1] * t, hz = c.hz[j] * u + c.hz[j + 1] * t; const l = 1 / (Math.hypot(hx, hz) || 1); hx *= l; hz *= l;
    this.x = c.x[j] * u + c.x[j + 1] * t - hz * side; this.y = c.y[j] * u + c.y[j + 1] * t + (c.s[j] * u + c.s[j + 1] * t) * side; this.z = c.z[j] * u + c.z[j + 1] * t + hx * side; this.hx = hx; this.hz = hz; this.k = c.k[j] * u + c.k[j + 1] * t; this.lean = c.s[j] * u + c.s[j + 1] * t;
    return this;
  }

  // results of find()
  d = 0; side = 0;
  /** Where a point is on the route, searching near `from`; without it, asks the route itself. */
  find(p: { x: number; y: number; z: number }, from: number | null): this {
    let d = from ?? NaN;
    if (Number.isNaN(d)) d = this.route.nearest(p as Vector3).distance;
    for (let i = 0; i < 6; i++) { this.at(d); const e = (p.x - this.x) * this.hx + (p.z - this.z) * this.hz; d = this.wrap(d + Math.max(-30, Math.min(30, e))); if (Math.abs(e) < 0.02) break; }
    this.at(d); this.d = d; this.side = -(p.x - this.x) * this.hz + (p.z - this.z) * this.hx;
    if (from !== null && (Math.abs(this.side) > this.half + 40 || Math.hypot(p.x - this.x, p.z - this.z) > this.half + 60)) return this.find(p, null);
    return this;
  }

  /** Metres a point that was found right at the end of a road lies beyond it; below 0: before its beginning. */
  beyond(p: { x: number; z: number }, d: number): number { if (this.closed || (d > 0 && d < this.length)) return 0; this.at(d); return (p.x - this.x) * this.hx + (p.z - this.z) * this.hz; }

  /** The fast way round: pulls a string through the bends, staying `margin` metres off the edges. */
  private pull(): Float32Array { while (!this.racing) this.ready(); return this.racing; }
  private pulling: Generator<undefined, void, void> | null = null;
  /** Works a little on what drivers will ask for: a tenth of a millisecond or two. True when all of it is there. Whoever cannot wait gets the rest at once. */
  ready(): boolean { if (!this.racing) { this.pulling ??= this.string(); if (this.pulling.next().done) this.pulling = null; } return !!this.racing; }
  /** Bend and banking at each sample. */
  private bends = new Float64Array(0); private leans = new Float64Array(0);
  private *string(): Generator<undefined, void, void> {
    const n = this.n, w = Math.max(0, this.half - 1.35), e = new Float32Array(n), X = new Float64Array(n), Z = new Float64Array(n), nx = new Float32Array(n), nz = new Float32Array(n);
    const bends = new Float64Array(n), leans = new Float64Array(n); for (let i = 0; i < n; i++) { this.at(i * this.ds); X[i] = this.x; Z[i] = this.z; nx[i] = -this.hz; nz[i] = this.hx; bends[i] = this.k; leans[i] = this.lean; if (i % CHUNK === CHUNK - 1) yield; } this.bends = bends; this.leans = leans;
    const at = (i: number): number => (this.closed ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i);
    for (const s of [32, 16, 8, 4, 2, 1]) for (let round = 0; round < (s > 4 ? 24 : 40); round++) { yield; for (let i = 0; i < n; i++) {
      const a = at(i - s), b = at(i + s); if (a === i || b === i) continue; const mx = (X[a] + nx[a] * e[a] + X[b] + nx[b] * e[b]) / 2, mz = (Z[a] + nz[a] * e[a] + Z[b] + nz[b] * e[b]) / 2, want = (mx - X[i]) * nx[i] + (mz - Z[i]) * nz[i], v = e[i] + (want - e[i]) * 0.6; e[i] = v > w ? w : v < -w ? -w : v;
    } }
    const K = new Float32Array(n), px = (i: number) => X[i] + nx[i] * e[i], pz = (i: number) => Z[i] + nz[i] * e[i];
    for (let i = 0; i < n; i++) { const a = at(i - 3), b = at(i + 3), ax = px(i) - px(a), az = pz(i) - pz(a), bx = px(b) - px(i), bz = pz(b) - pz(i), la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); K[i] = la && lb ? (ax * bz - az * bx) / (la * lb) / ((la + lb) / 2) : 0; }
    this.racingK = K; this.racing = e;
  }
  /** Side of the racing line at a distance. */
  fast(d: number): number { const e = this.pull(), q = this.wrap(d) / this.ds, i = Math.floor(q) % this.n, j = this.closed ? (i + 1) % this.n : Math.min(this.n - 1, i + 1), t = q - Math.floor(q); return e[i] * (1 - t) + e[j] * t; }
  /** Its bend there. */
  bend(d: number): number { this.pull(); return this.racingK![Math.min(this.n - 1, Math.floor(this.wrap(d) / this.ds) % this.n)]; }

  /**
   * Speeds a vehicle can carry: grip in g, down = extra grip per (m/s)^2, brake in g (at most `most`). `race` uses the racing line, otherwise the lane.
   * In the wet the grip falls with speed, so every bend is solved for the speed it is taken at. Worked out once per kind of car, road and wetness.
   */
  speeds(grip: number, down: number, brake: number, race: boolean, wet = 0, most = 99): Float32Array {
    const key = `${grip.toFixed(2)}|${down.toFixed(6)}|${brake.toFixed(2)}|${race}|${wet.toFixed(2)}|${most.toFixed(2)}`; let v = this.limits.get(key);
    if (v) return v; if (this.limits.size > 240) this.limits.delete(this.limits.keys().next().value!); // hours of changing weather: whoever still drives by the oldest has it in his own hands
    if (race) this.pull(); else while (!this.bends.length) this.ready(); /* the racing line takes long, and in a lane nobody needs it */ const n = this.n, K = race ? this.racingK! : null, { bends: B, leans } = this; v = new Float32Array(n);
    const bends = new Float32Array(n), tilt = new Float32Array(n), trust = new Float32Array(n); // a car never finds all of its grip, least of all in a hairpin, where it is still turning in
    // Grip at a point and speed, with what the banking gives or takes: a banked bend carries part of the car and presses on the tyres, which then hold a little less for their load.
    const holds = (i: number, u: number): number => { const t = tilt[i], g = grip * trust[i] * damp(wet, u), hold = (x: number) => (x + t) / Math.max(0.45, 1 - x * t), N = Math.max(0, (1 + hold(g) * t) / Math.sqrt(1 + t * t) - 1); return hold(g * (1 - (0.15 * N) / (1 + 0.35 * N))); };
    for (let i = 0; i < n; i++) {
      let k = K ? K[i] : 0; if (!K) for (let j = -1; j <= 1; j++) k += (i + j < 0 || i + j >= n ? this.at((i + j) * this.ds).k : B[i + j]) / 3; tilt[i] = Math.max(-0.2, Math.min(0.62, -leans[i] * Math.sign(k))); const q = (bends[i] = Math.abs(k)); trust[i] = 0.97 - 0.07 * Math.max(0, Math.min(1, (q - 0.006) / 0.034));
      const most = (u: number): number => { const a = q - down * damp(wet, u) * G; return a <= 1e-5 ? 140 : Math.min(140, Math.sqrt((holds(i, u) * G) / a)); };
      let top = most(0); if (wet > 0.6 && top > 28) { let lo = 28, hi = top; for (let r = 0; r < 12; r++) { const u = (lo + hi) / 2; if (most(u) >= u) lo = u; else hi = u; } top = lo; } v[i] = top;
    }
    // Brake early enough: from each point back along the road, with what grip the bend leaves over.
    for (let round = 0; round < (this.closed ? 2 : 1); round++) for (let i = n - 1; i >= 0; i--) { const j = i + 1 < n ? i + 1 : this.closed ? 0 : i, w = v[j], f = damp(wet, w), k = K ? bends[i] : Math.abs(B[i]), side = Math.min(1, (w * w * k) / (holds(i, w) * G + down * f * G * w * w)), a = Math.min(most, brake * f) * G * Math.sqrt(Math.max(0.12, 1 - side * side)); v[i] = Math.min(v[i], Math.sqrt(w * w + 2 * a * this.ds)); }
    this.limits.set(key, v);
    return v;
  }
  limit(v: Float32Array, d: number): number { const q = this.wrap(d) / this.ds, i = Math.floor(q) % this.n, j = this.closed ? (i + 1) % this.n : Math.min(this.n - 1, i + 1), t = q - Math.floor(q); return v[i] * (1 - t) + v[j] * t; }

  /** Side of the middle of a lane; 0 is the leftmost. */
  lane(i: number): number { return (i + 0.5) * this.route.laneWidth - this.half; }
  laneOf(side: number): number { return Math.max(0, Math.min(this.route.lanes - 1, Math.floor((side + this.half) / this.route.laneWidth))); }
}
