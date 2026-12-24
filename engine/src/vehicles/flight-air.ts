import type { Weather } from '../contract.ts';

/** What the air needs to know about the world. The game's sky and ground answer it; tests give plain numbers. */
export interface AirSource {
  /** Metres per second ten metres above the ground, and the heading it blows towards. */
  wind(): { speed: number; heading: number };
  weather(): Weather;
  /** Height of the ground. */
  ground(x: number, z: number): number;
  /** Degrees Celsius at the height of the valley floor. */
  temperature(): number;
  /** 0 night .. 1 high sun: warms the ground, which makes the air bubble. */
  sun(): number;
}

/** Cloud and bumps that come with each weather. Heights in metres above the valley floor. */
interface Look { base: number; top: number; cover: number; bumps: number; gusts: number; damp: number }
const LOOK: Record<Weather, Look> = {
  clear: { base: 1e9, top: 1e9, cover: 0, bumps: 0.5, gusts: 0.12, damp: 0.35 },
  hazy: { base: 1e9, top: 1e9, cover: 0, bumps: 0.35, gusts: 0.08, damp: 0.65 },
  broken: { base: 1300, top: 2100, cover: 0.5, bumps: 0.9, gusts: 0.18, damp: 0.55 },
  overcast: { base: 900, top: 1900, cover: 1, bumps: 0.35, gusts: 0.14, damp: 0.75 },
  rain: { base: 520, top: 3200, cover: 1, bumps: 0.8, gusts: 0.24, damp: 0.95 },
  storm: { base: 420, top: 9000, cover: 1, bumps: 3.2, gusts: 0.42, damp: 1 },
  snow: { base: 430, top: 2600, cover: 1, bumps: 0.6, gusts: 0.2, damp: 0.9 },
  fog: { base: -50, top: 110, cover: 1, bumps: 0.1, gusts: 0.05, damp: 1 },
};

/** Kilograms per cubic metre at a height above sea level (standard atmosphere, corrected for heat). */
export function density(height: number, celsius = 15 - 0.0065 * height): number {
  return 1.225 * Math.max(0.2, 1 - 2.25577e-5 * height) ** 5.25588 * (288.15 / (celsius + 273.15));
}

const hash = (x: number, y: number, z: number, s: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth random field, -1..1, in three dimensions. */
export function noise3(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c);
  const e = hash(i, j, k, s), f = hash(i + 1, j, k, s), g = hash(i, j + 1, k, s), h = hash(i + 1, j + 1, k, s), l = hash(i, j, k + 1, s), m = hash(i + 1, j, k + 1, s), n = hash(i, j + 1, k + 1, s), o = hash(i + 1, j + 1, k + 1, s);
  const p = e + (f - e) * u, q = g + (h - g) * u, r = l + (m - l) * u, t = n + (o - n) * u, y0 = p + (q - p) * v, y1 = r + (t - r) * v;
  return y0 + (y1 - y0) * w;
}

/** What the air does at one place: its own movement (x, y, z), how thick it is, and how deep in cloud. */
export interface Sample { x: number; y: number; z: number; density: number; celsius: number; cloud: number; /** Strength of the bumps here, m/s. */ rough: number }

/**
 * The air over a landscape: wind that grows with height, gusts, warm bubbles by day, lift on the windward side of ridges, sink and
 * rough air behind them, bumps under and inside cloud. One of these is shared by all aircraft of a game.
 */
export class Air {
  /** Height above sea of the valley floor that cloud heights count from. */
  floor = 0;
  /** Change these to set the cloud yourself: metres above the valley floor. NaN = what the weather says. */
  cloudBase = NaN;
  cloudTop = NaN;
  /** All bumps times this. */
  roughness = 1;
  time = 0;
  private src: AirSource;
  private seed: number;
  private look: Look;
  private kind: Weather;
  /** Blends when the weather changes, so that nothing jumps. */
  private now: Look;
  constructor(src: AirSource, seed = 1) { this.src = src; this.seed = seed | 0; this.kind = src.weather(); this.look = LOOK[this.kind]; this.now = { ...this.look }; }

  get base(): number { return this.floor + (Number.isNaN(this.cloudBase) ? this.now.base : this.cloudBase); }
  get top(): number { return Number.isNaN(this.cloudTop) ? Math.max(this.floor + this.now.top, this.base + 300) : this.floor + this.cloudTop; }
  /** Share of moisture in the air, 0..1: decides ice in the carburettor. */
  get damp(): number { return this.now.damp; }

  step(dt: number): void {
    this.time += dt;
    const w = this.src.weather();
    if (w !== this.kind) { this.kind = w; this.look = LOOK[w]; }
    const k = 1 - Math.exp(-dt / 12), n = this.now, l = this.look;
    for (const f of ['cover', 'bumps', 'gusts', 'damp'] as const) n[f] += (l[f] - n[f]) * k;
    // Cloud comes down or lifts like a ceiling. From nothing it starts high up.
    n.base = n.base > 6000 && l.base < 6000 ? 6000 : n.base + (l.base - n.base) * k; n.top = Math.max(n.top > 12000 ? l.top : n.top + (l.top - n.top) * k, n.base + 100);
  }

  /** Clouds that are really there to see, if a place made some: these count, not the weather's average. */
  seen: ((x: number, y: number, z: number) => number | null) | null = null;
  /** Cloud at a point, 0 clear air .. 1 thick. Broken cloud comes in heaps. */
  cloud(x: number, y: number, z: number): number {
    const real = this.seen?.(x, y, z); if (real !== null && real !== undefined) return real;
    const b = this.base, t = this.top, c = this.now.cover;
    if (y < b - 40 || y > t || c < 0.02 && Number.isNaN(this.cloudBase)) return 0;
    const cover = Number.isNaN(this.cloudBase) ? c : Math.max(c, 0.6), w = this.src.wind(), h = (w.heading * Math.PI) / 180, d = w.speed * 1.6 * this.time, px = x - Math.sin(h) * d, pz = z + Math.cos(h) * d;
    const n = 0.62 * noise3(px / 900, y / 700, pz / 900, this.seed + 11) + 0.38 * noise3(px / 260, y / 200, pz / 260, this.seed + 12), edge = Math.min((y - b + 40) / 90, (t - y) / 120, 1);
    return Math.max(0, Math.min(1, (n * 0.5 + 0.5 - (1 - cover) * 0.98 + 0.1) * (cover > 0.95 ? 8 : 5))) * Math.max(0, edge);
  }

  /** Slope of the land over some hundred metres, kept per aircraft because asking the ground is slow. */
  terrain(x: number, z: number, out: Terrain): void {
    const g = this.src.ground, r = 160, i = out.turn++ & 3;
    if (i === 0) out.e = g(x + r, z); else if (i === 1) out.w = g(x - r, z); else if (i === 2) out.s = g(x, z + r); else out.n = g(x, z - r);
    out.dx += ((out.e - out.w) / (2 * r) - out.dx) * 0.2; out.dz += ((out.s - out.n) / (2 * r) - out.dz) * 0.2;
  }

  /** Wind and everything else at a point `above` metres over the ground. */
  at(x: number, y: number, z: number, above: number, land: Terrain, out: Sample): Sample {
    const w = this.src.wind(), h = (w.heading * Math.PI) / 180, k = this.now, up = Math.max(0.3, above);
    // Wind near the ground is slowed by it; aloft it is nearly twice as strong and turned a little to the right.
    const grow = Math.min(2, Math.max(0.35, (up / 10) ** 0.155)), veer = Math.min(0.3, up / 2500), mean = w.speed * grow, wx = Math.sin(h + veer) * mean, wz = -Math.cos(h + veer) * mean;
    out.celsius = this.src.temperature() - 0.0065 * (y - this.floor);
    out.density = density(y, out.celsius);
    out.cloud = this.cloud(x, y, z);
    // Ridges: air has to follow the slope, less so high above it.
    const follow = Math.exp(-up / 320), climb = (wx * land.dx + wz * land.dz) * follow, lee = Math.max(0, -climb), warm = this.src.sun() * (1 - 0.6 * k.cover);
    const under = this.base < 1e8 ? Math.max(0, 1 - Math.abs(y - this.base) / 350) : 0;
    const rough = this.roughness * (k.gusts * mean * (0.35 + 0.65 * Math.exp(-up / 250)) + 0.55 * warm * Math.min(1, up / 80) * Math.exp(-up / 1500) + 0.9 * lee + k.bumps * (0.35 * out.cloud + 0.3 * under));
    out.rough = rough;
    out.x = wx; out.z = wz; out.y = Math.max(-7, Math.min(7, climb * 0.85));
    if (rough > 0.01) {
      // The pattern drifts with the wind. Big slow swells and small quick knocks, as measured in real gusts.
      const px = x - wx * this.time, pz = z - wz * this.time, s = this.seed, a = rough * 1.05, b = rough * 0.75, c = rough * 0.5, l = Math.min(1, 0.25 + up / 60);
      out.x += a * noise3(px / 210, y / 160, pz / 210, s) + b * noise3(px / 62, y / 50, pz / 62, s + 1) + c * noise3(px / 19, y / 17, pz / 19, s + 2);
      out.z += a * noise3(px / 210, y / 160, pz / 210, s + 3) + b * noise3(px / 62, y / 50, pz / 62, s + 4) + c * noise3(px / 19, y / 17, pz / 19, s + 5);
      out.y += l * (a * noise3(px / 180, y / 160, pz / 180, s + 6) + b * noise3(px / 55, y / 50, pz / 55, s + 7) + c * noise3(px / 17, y / 17, pz / 17, s + 8));
      // Storm clouds breathe: long fast ups and downs.
      if (k.bumps > 2) out.y += (k.bumps - 1) * 2.4 * Math.max(out.cloud, under * 0.6) * noise3(px / 700, 0, pz / 700, s + 9);
    }
    return out;
  }
}
/** Memory of the slopes round one aircraft. */
export interface Terrain { turn: number; e: number; w: number; s: number; n: number; dx: number; dz: number }
export const flatLand = (): Terrain => ({ turn: 0, e: 0, w: 0, s: 0, n: 0, dx: 0, dz: 0 });
export const stillAir = (): Sample => ({ x: 0, y: 0, z: 0, density: 1.225, celsius: 15, cloud: 0, rough: 0 });
