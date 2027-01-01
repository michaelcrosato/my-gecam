import type { CameraModel } from './models.ts';
import type { Settings } from './recorder.ts';

/** Linear RGB (Rec.709) of a black body, green = 1. */
export function kelvin(t: number): [number, number, number] {
  const k = Math.min(15000, Math.max(1000, t));
  // Planckian locus in xy (Kim et al. cubic fit), then XYZ to linear sRGB.
  const a = 1e9 / k ** 3, b = 1e6 / k ** 2, c = 1e3 / k;
  const x = k < 4000 ? -0.2661239 * a - 0.234358 * b + 0.8776956 * c + 0.17991 : -3.0258469 * a + 2.1070379 * b + 0.2226347 * c + 0.24039;
  const y = k < 2222 ? -1.1063814 * x ** 3 - 1.3481102 * x * x + 2.18555832 * x - 0.20219683 : k < 4000 ? -0.9549476 * x ** 3 - 1.37418593 * x * x + 2.09137015 * x - 0.16748867 : 3.081758 * x ** 3 - 5.8733867 * x * x + 3.75112997 * x - 0.37001483;
  const X = x / y, Z = (1 - x - y) / y;
  const r = 3.2406 * X - 1.5372 - 0.4986 * Z, g = -0.9689 * X + 1.8758 + 0.0415 * Z, bl = 0.0557 * X - 0.204 + 1.057 * Z;
  return [Math.max(0.001, r / g), 1, Math.max(0.001, bl / g)];
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** What comes out of the camera for so much light, by the same curve as in the shader. */
const curve = (x: number, gamma: number) => (x < 0.018 ? 4.5 * x : 1.099 * x ** 0.45 - 0.099) ** (gamma / 0.45);
/** The same from a table, for light up to 1.2: the servo asks two thousand times for each picture. Its steps are finer in the dark. */
const STEPS = 2048, tables = new Map<number, Float64Array>();
function tableOf(gamma: number): Float64Array { let t = tables.get(gamma); if (!t) { tables.set(gamma, (t = new Float64Array(STEPS + 2))); for (let i = 0; i < t.length; i++) t[i] = curve(1.2 * (i / STEPS) ** 4, gamma); } return t; }
function video(x: number, table: Float64Array): number { const at = Math.sqrt(Math.sqrt(x / 1.2)) * STEPS, i = Math.floor(at), a = table[i]; return a + (table[i + 1] - a) * (at - i); }

/** The camera's servo loops: they see only what the light meter saw a few pictures ago, and they take time. */
export class Electronics {
  /** Exposure in stops relative to wide open, 1/60 s, no gain. Positive means gain is on. */
  private stops = 0;
  private stopsV = 0;
  private wbK: number;
  private focusD = 1 / 4; // dioptres, like a real focus ring
  private focusV = 0;
  private hunt = 0;
  private searchFor = 0;
  /** 1 wide .. lens.zoom tele. */
  zoom = 1;
  /** Set by the holder or the game. Undefined = automatic. */
  manual: { exposure?: number; focus?: number; kelvin?: number } = {};
  /** Stops the operator opens (+) or closes (-) the iris against the light meter. */
  bias = 0;
  damage = 0;
  /**
   * Whom a cameraman films, where he is in the picture (-1..1 from the middle, y down) and how large. Whoever works the iris by hand exposes for him and not for the
   * night or the sky behind: his face stays below white, and against the light he is opened up a little. Null: the machine is left to its light meter.
   */
  spot: { x: number; y: number; w: number; h: number } | null = null;
  /**
   * The camera sits in a vehicle and looks out of it: whoever set it up there closed the iris until the country outside shows, and let the cockpit go dark.
   * It only ever closes: a black night outside does not make the dashboard glow. And he keeps the gain low: a hand-held camera makes a grey evening of every night, but from inside
   * a car a night is black, with lamps in it, and what the headlights reach. Beyond 13 dB it makes up for only a third of what is missing: darker where it is darker, and never nothing.
   */
  outlook = false;
  /** How much it takes in now, counted as the lens counts it: radians. */
  get fov(): number { return 2 * Math.atan(Math.tan((this.model.lens.fov * Math.PI) / 360) / this.zoom); }
  /**
   * Somebody turns the filter wheel: machines without automatics have two settings, daylight and lamps, and he changes over a few seconds after he has come into other light.
   * 'day': he stands in the open by day and knows it, however golden the evening and brown the wood. In the last light, five degrees above the horizon, he goes by what he sees.
   */
  wheel: boolean | 'day' = false;
  private lamps = false;
  private turning = 0;
  /** Light the sensor gets on top: 5 in infra-red mode, when the blocking filter swings away. */
  sensitivity = 1;
  private settled = false;
  /** Has found its exposure after a cut: from here on a viewer may look. */
  ready = false;
  private readings = 0;
  /** What the fast gain control takes away at the moment, in stops. */
  private dip = 0;
  /** Light of the last three fields in stops, newest first, and the brightest that lasted in the past seconds. */
  private past = [NaN, NaN, NaN];
  private usual = -99;
  private read: Float32Array | undefined;
  private L = new Float32Array(192);
  /** How bright the cells are that somebody looks at just now: a list for all pictures. */
  private lights = new Float64Array(768);
  private W = new Float32Array(192);
  private H = new Float32Array(192);

  model: CameraModel;

  constructor(model: CameraModel) {
    this.model = model;
    this.wbK = model.electronics.preset;
  }

  get kelvin(): number { return this.wbK; }
  /** Metres at which the lens is focused now. */
  get distance(): number { return this.manual.focus ?? 1 / Math.max(this.focusD, 1 / 400); }
  get gainDb(): number { return clamp(this.stops * 6.02, 0, this.model.sensor.gain); }

  /** Another machine, or a new tape: nothing the last one had found out about colour and distance is left. */
  swap(model: CameraModel): void { this.lamps = false; this.turning = 0; this.model = model; this.wbK = model.electronics.preset; this.focusD = 1 / 4; this.focusV = this.hunt = this.searchFor = 0; this.reset(); }
  /** Somebody turns the focus ring towards so many metres. */
  turn(metres: number, dt: number): void { this.focusD += (1 / Math.max(0.3, metres) - this.focusD) * (1 - Math.exp(-dt * 7)); }

  /** Forget the past, as after switching on: the first reading sets exposure at once. */
  reset(): void { this.settled = false; this.ready = false; this.readings = 0; this.stopsV = 0; this.dip = 0; this.past.fill(NaN); this.usual = -99; }

  /**
   * Camcorders have a fast gain control beside the slow loop: a shot in the dark whites out one field, and the next ones are too dark. Only a jump from one
   * field to the next sets it off, never a pan, and only to a brightness that is new: strobes and dying tubes were as bright a moment ago. It can take
   * away no more than the gain that is switched on, so by daylight nothing happens.
   */
  private jump(light: number): void {
    const p = this.past; p[2] = p[1]; p[1] = p[0]; p[0] = light;
    const over = light - Math.max(p[1], this.usual) - 1.2; if (over > 0) this.dip = Math.max(this.dip, Math.min(0.6 * over, 3, Math.max(0, this.stops)));
    const lasted = Math.min(p[0], p[1], p[2]); if (lasted > this.usual) this.usual = lasted;
  }

  /** By how many stops the subject would have to be brighter or darker to lie where skin and clothes belong; NaN when he fills too little of the picture to tell. */
  private onSpot(meter: Float32Array): number {
    const s = this.spot; if (!s) return NaN; const table = tableOf(this.model.electronics.gamma); const w = Math.max(s.w, 0.07), h = Math.max(s.h, 0.1), cells = this.lights; let n = 0, all = 0;
    for (let y = Math.floor((s.y - h) * 12 + 11.5); y <= (s.y + h) * 12 + 11.5; y++) for (let x = Math.floor((s.x - w) * 16 + 15.5); x <= (s.x + w) * 16 + 15.5; x++) {
      const u = ((x - 15.5) / 16 - s.x) / w, v = ((y - 11.5) / 12 - s.y) / h; if (u * u + v * v > 1) continue; all++; if (x < 0 || y < 0 || x > 31 || y > 23) continue;
      const i = (y * 32 + x) * 8; if (n < 768) cells[n++] = 0.3 * meter[i] + 0.59 * meter[i + 1] + 0.11 * meter[i + 2];
    }
    if (n < 2 || n < all * 0.45) return NaN; const l = cells.subarray(0, n).sort(); // more than half of him is out of the picture
    // As with the zebra pattern in the viewfinder: the brightest skin at 80 percent and no higher, and the middle of him, coat and all, no higher than 62.
    const at = (q: number) => l[Math.min(l.length - 1, Math.floor(l.length * q))], to = (light: number, level: number): number => { if (!(light > 1e-6)) return 9; let lo = -9, hi = 9; for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (video(Math.min(light * 2 ** mid, 1.2), table) > level) hi = mid; else lo = mid; } return lo; };
    return Math.min(to(at(0.88), 0.8), to(at(0.5), 0.62));
  }
  /** By how many stops the picture would have to be brighter or darker for what lies beyond the glass to be bright, and its clouds and snow still to be there. */
  private outside(meter: Float32Array): number {
    const { lights } = this, table = tableOf(this.model.electronics.gamma); let n = 0; for (let i = 0; i < 768; i++) if (meter[i * 8 + 5] < 0.2) lights[n++] = 0.3 * meter[i * 8] + 0.59 * meter[i * 8 + 1] + 0.11 * meter[i * 8 + 2]; // nothing nearer than five metres in this cell
    if (n < 60) return 9; const far = lights.subarray(0, n).sort(), high = far[Math.floor(n * 0.82)]; let lo = -9, hi = 9; const [mean, top] = this.model.film ? [0.435, 0.565] : [0.585, 0.785]; // too small a gap to look through: no opinion. A film's print is brighter than what the meter reckons with
    for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2, m = 2 ** mid; let level = 0; for (let i = 0; i < n; i++) level += video(Math.min(far[i] * m, 1.2), table); if (level / n > mean || video(Math.min(high * m, 1.2), table) > top) hi = mid; else lo = mid; }
    return lo;
  }
  /** `meter` is what the sensor saw a few pictures ago and `exposure` the multiplier it was taken with. */
  update(dt: number, meter: Float32Array | undefined, exposure: number, rand: () => number): Settings {
    const { lens, sensor, electronics: e } = this.model;
    const minStops = -2 * Math.log2(lens.fMin / lens.f) - 1.5 - (lens.nd ?? 0), maxStops = sensor.gain / 6.02;
    const k0 = ((Math.PI * this.sensitivity) / (sensor.lux * 0.9)) * Math.max(1, sensor.shutter * 60);
    if (meter && exposure > 0) {
      let wsum = 0, r = 0, g = 0, b = 0, cw = 0, iz = 0, izw = 0, sharp = 0;
      const { L, W, H } = this;
      L.fill(0); W.fill(0); H.fill(0);
      for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 8, u = (x - 15.5) / 16, v = (y - 13) / 12, c = (y >> 1) * 16 + (x >> 1);
        const w = 0.25 + Math.exp(-2.2 * (u * u + v * v)), l = 0.3 * meter[i] + 0.59 * meter[i + 1] + 0.11 * meter[i + 2];
        L[c] += l / 4; W[c] += w; H[c] += meter[i + 6] / 4; wsum += w;
        const q = meter[i + 6] < 0.1 && l > 0.01 ? w : 0;
        r += q * meter[i]; g += q * meter[i + 1]; b += q * meter[i + 2]; cw += q;
        if (Math.abs(u) < 0.42 && Math.abs(v) < 0.45) { const s = meter[i + 3] * meter[i + 3] + 1e-7; iz += s * (0.4 * meter[i + 4] + 0.6 * meter[i + 5]); izw += s; sharp += meter[i + 3]; }
      }
      // Which exposure would have brought that same scene to the target level?
      const table = tableOf(e.gamma); let lo = -9, hi = 9;
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) / 2, m = 2 ** mid;
        let level = 0;
        for (let c = 0; c < 192; c++) { const l = L[c] * m; level += W[c] * (video(Math.min(l, 1.2), table) + e.aePeak * Math.min(1, l > 1 ? 1 : H[c] * m)); }
        if (level / wsum > e.aeTarget) hi = mid; else lo = mid;
      }
      if (this.outlook) lo = Math.max(lo - 2.2, Math.min(lo, this.outside(meter)));
      let right = Math.log2((exposure * 2 ** lo) / k0); const seen = this.onSpot(meter); // measured from what the machine can do: a night is darker than any gain makes up for
      if (!Number.isNaN(seen)) { const all = clamp(right, minStops, maxStops); right = clamp(Math.log2((exposure * 2 ** seen) / k0), all - 6, all + 0.7); }
      const plain = right + this.bias, low = 13 / 6.02, want = clamp(this.outlook && plain > low ? low + (plain - low) * 0.34 : plain, minStops, maxStops);
      this.usual -= dt * 0.35; if (meter !== this.read) { this.read = meter; if (this.settled && !this.model.film) this.jump(-right); }
      if (!this.settled) { const calm = this.readings > 0 && Math.abs(want - this.stops) < 0.25; this.stops = want; this.readings++; if (this.readings > 3) this.settled = true; this.ready ||= calm || this.settled; }
      else {
        // Second-order servo, a little under-damped: it overshoots slightly when a door opens on daylight.
        const err = want - this.stops, wn = 3 / Math.max(0.05, 3 * dt, e.aeSeconds) /* told to be faster than its pictures come it would swing from black to white, and with 0 seconds be no number */, dead = Math.abs(err) < 0.1 ? 0 : clamp(err, -3, 3);
        this.stopsV += (wn * wn * dead - 2 * 0.55 * wn * this.stopsV) * dt;
        this.stops = clamp(this.stops + this.stopsV * dt, minStops, maxStops);
        if (this.stops === minStops || this.stops === maxStops) this.stopsV = 0;
      }
      if (e.awbSeconds > 0 && cw > 0) {
        const ratio = r / cw / Math.max(1e-6, b / cw);
        let lo = 1800, hi = 12000;
        for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, c = kelvin(m); if (c[0] / c[2] > ratio) lo = m; else hi = m; }
        const want = clamp(lo * 0.75 + e.preset * 0.25, e.awbRange[0], e.awbRange[1]);
        this.wbK += (want - this.wbK) * (1 - Math.exp(-dt / e.awbSeconds));
      }
      if (e.awbSeconds === 0 && this.wheel && cw > 0) {
        const ratio = r / cw / Math.max(1e-6, b / cw), a = kelvin(3900), c = kelvin(4500), warm = this.wheel !== 'day' && (this.lamps ? ratio > c[0] / c[2] : ratio > a[0] / a[2]); this.turning = warm === this.lamps ? 0 : this.turning + dt;
        if (warm !== this.lamps && (!this.ready || this.turning > 2.4)) { this.lamps = warm; this.turning = 0; } this.wbK = this.lamps ? 3300 : e.preset;
      }
      if (e.afSeconds > 0 && this.manual.focus === undefined) {
        const want = clamp(iz / Math.max(izw, 1e-9), 1 / 250, 1.6), weak = clamp(1 - sharp / 0.9, 0, 1);
        this.searchFor -= dt;
        // In poor light or on flat walls the contrast detector loses the peak and the lens goes looking for it.
        if (Math.abs(want - this.focusD) > 0.18 + this.focusD * 0.25 && this.searchFor < -0.4) this.searchFor = e.afSeconds * (0.5 + 0.5 * rand());
        if (this.searchFor < -2 && rand() < dt * 0.12 * weak) { this.searchFor = e.afSeconds * 1.2; this.hunt = 0.5 * weak; }
        this.hunt *= Math.exp(-dt * 1.6 / e.afSeconds);
        const target = want + this.hunt * Math.sin(this.searchFor * 9 / e.afSeconds);
        const wn = 4.2 / e.afSeconds;
        if (this.searchFor > 0 || Math.abs(this.focusV) > 0.01) this.focusV += (wn * wn * (target - this.focusD) - 1.15 * wn * this.focusV) * dt;
        this.focusD = clamp(this.focusD + this.focusV * dt, 1 / 300, 2.2);
      }
    }
    this.dip *= Math.exp(-dt / clamp(0.34 * e.aeSeconds, 0.12, 0.33));
    const stops = this.manual.exposure ?? this.stops - this.dip;
    const N = clamp(lens.f * 2 ** (-Math.min(0, stops) / 2), lens.f, lens.fMin);
    const { fov } = this;
    const bal = kelvin(this.manual.kelvin ?? this.wbK);
    return {
      exposure: k0 * 2 ** stops, gain: clamp(stops * 6.02, 0, sensor.gain),
      balance: [1 / bal[0], 1, 1 / bal[2]], aperture: N, focal: lens.sensor / 2 / Math.tan(fov / 2),
      focus: this.manual.focus ?? 1 / Math.max(this.focusD, 1 / 400), fov, shutter: sensor.shutter, damage: this.damage,
    };
  }
}
