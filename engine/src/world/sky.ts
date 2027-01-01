import { Color } from 'three/webgpu';
import type { Done, Game, SkyPart as Contract, Weather } from '../contract.ts';
import { choose, fail, nearest, options } from '../core/errors.ts';
import { moonAt, sunAt } from '../light/astronomy.ts';

interface Look { cover: number; dense: number; haze: number; air: number; falling: number; wet: number; wind: number; veil: number }
/** What each weather means: cloud, how dark it is, haze, fog in the air, rain or snow, wet ground, wind in m/s, and thin high cloud before the sun. */
const WEATHER: Record<Weather, Look> = {
  clear: { cover: 0.08, dense: 0, haze: 1.2, air: 0, falling: 0, wet: 0, wind: 2, veil: 0 },
  hazy: { cover: 0.22, dense: 0, haze: 5, air: 0.0007, falling: 0, wet: 0, wind: 1, veil: 1 },
  broken: { cover: 0.45, dense: 0.1, haze: 1.7, air: 0, falling: 0, wet: 0, wind: 4, veil: 0.35 },
  overcast: { cover: 1, dense: 0.2, haze: 2.2, air: 0.0003, falling: 0, wet: 0, wind: 3, veil: 0 },
  rain: { cover: 1, dense: 0.5, haze: 3, air: 0.002, falling: 0.6, wet: 1, wind: 5, veil: 0 },
  storm: { cover: 1, dense: 0.95, haze: 3.5, air: 0.0028, falling: 1, wet: 1, wind: 12, veil: 0 },
  snow: { cover: 1, dense: 0.25, haze: 2.5, air: 0.0042, falling: 0.6, wet: 0, wind: 3, veil: 0 },
  fog: { cover: 0.92, dense: 0.1, haze: 4, air: 0.03, falling: 0, wet: 0.35, wind: 0.5, veil: 0 },
};
const KEYS = ['cover', 'dense', 'haze', 'air', 'falling', 'wet', 'wind', 'veil'] as const;

/** Clock, sun, moon and weather. */
export class SkyPart implements Contract {
  frozen = false;
  speed = 1;
  wind = { speed: 2, heading: 60 };
  glow = 0;
  moonlight = 9;
  haze = 0;
  hazeTint: string | number = 0xffffff;
  private warm: number | null = null;
  private g: Game;
  private start: number;
  private passed = 0;
  private now: Look;
  private from: Look;
  private to: Look;
  private t = 1;
  private length = 1;
  private kind: Weather;
  /** What falls, or fell last, is snow. */
  private flakes: boolean;
  /** Seconds since anything fell: the last of it is in the air for two more (action/weather.ts). */
  private dry = 9;
  /** What whoever waits for the weather to have changed looks at: another one for the next change. */
  private turn = { done: false };
  private stale = 0;
  private drawn = '';
  /** Every game has clouds of its own. */
  private shape: number;
  private bolt = 0;
  /** What the lightning gives by itself, 0..1; and the same for whoever wants no flashes: how bright at most, and how far that swell of light has come. */
  private power = 0;
  private most = 0;
  private swell = 1;
  private strike = 6;
  /** Told when lightning strikes, with its distance in metres. */
  onLightning: ((distance: number) => void) | null = null;

  constructor(g: Game) {
    this.g = g;
    const spec = (g as any).spec;
    const own = spec.seed === 'each run' ? g.seed : spec.seed === 1 ? 0 : spec.seed; // small enough for the shaders, which reckon in 32 bits
    this.shape = own ? own % 9973 : [...String(spec.title ?? '')].reduce((a: number, c: string) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
    this.start = parse(spec.date);
    this.kind = spec.weather; this.flakes = this.kind === 'snow';
    this.now = { ...WEATHER[this.kind] }; this.from = { ...this.now }; this.to = this.now;
    this.wind.speed = this.now.wind;
    this.wind.heading = g.rng.fork('wind').range(0, 360);
    this.apply();
  }
  get time(): string { const d = new Date(this.start + this.passed * 1000), p = (n: number) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`; }
  /** '1994-10-21 18:05', or only the hour of the same day: '18:05'. */
  set time(t: string) { this.start = parse(/^\d?\d:\d\d$/.test(t) ? `${this.time.slice(0, 11)}${t.padStart(5, '0')}` : t); this.passed = 0; this.stale = 0; this.apply(); }
  get weather(): Weather { return this.kind; }
  set weather(w: Weather) { this.change(w, 0); }
  get falling(): number { return this.now.falling; }
  get wet(): number { return this.now.wet; }
  /** While it clears up the last of it is snow still, and no rain. */
  get snowing(): boolean { return this.flakes && (this.kind === 'snow' || this.now.falling > 0 || this.dry < 2.5); }
  get sun(): { azimuth: number; altitude: number } { return sunAt(this.time.slice(0, 16), ...((this.g as any).spec.where as [number, number])); }
  get night(): boolean { return this.sun.altitude < -4; }

  /** Hot air over the ground. By itself: from the height of the sun, the clouds, wet ground, season and latitude. */
  get heat(): number {
    if (this.warm !== null) return this.warm;
    const [lat, lon] = (this.g as any).spec.where as [number, number], sun = Math.max(0, Math.sin((sunAt(this.time.slice(0, 16), lat, lon).altitude * Math.PI) / 180)), month = +this.time.slice(5, 7);
    const summer = Math.abs(lat) < 28 ? 0.9 : 0.5 + 0.5 * Math.cos(((month - 7) / 6) * Math.PI) * Math.sign(lat);
    return Math.min(1, sun * 1.2) * (1 - 0.85 * Math.min(1, this.now.cover * 0.9 + this.now.dense)) * (1 - this.now.wet) * (0.15 + 0.85 * summer);
  }
  set heat(x: number) { if (!(x >= 0 && x <= 1)) fail('sky.heat', `the heat is ${x}`, 'give 0 (cold ground) to 1 (desert at noon).'); this.warm = x; this.drawn = ''; this.apply(); }

  change(to: Weather, seconds: number): Done {
    choose('sky.change', 'weather', to, WEATHER);
    if (!(seconds >= 0 && seconds < Infinity)) fail('sky.change', `the time is ${seconds}`, 'give the seconds it should take, 0 for at once.');
    this.kind = to; if (WEATHER[to].falling > 0) this.flakes = to === 'snow'; this.from = { ...this.now }; this.to = WEATHER[to]; this.length = Math.max(1e-3, seconds); this.t = seconds ? 0 : 1;
    if (!seconds) { this.now = { ...this.to }; this.wind.speed = this.now.wind; this.stale = 0; this.apply(); }
    const { turn } = this; this.arrive(); return turn;
  }
  /** The weather stands still again: whoever has waited for that goes on, and does not wait once more when it turns later. */
  private arrive(): void { if (this.t >= 1) { this.turn.done = true; this.turn = { done: false }; } }

  /** A photographed panorama behind everything, from the library. */
  backdrop(id: string | null, o: { heading?: number } = {}): void {
    const v = options('sky.backdrop', o, { heading: ['number', 0], radius: 'number?' }); // `radius` has never done anything: games that give one go on as they were
    if (id !== null) { const all = Object.values((this.g as any).assets.source.items).filter((x: any) => x.kind === 'backdrop').map((x: any) => x.id), near = nearest(id, all); if (!all.includes(id)) fail('sky.backdrop', `there is no backdrop called "${id}"`, near.length ? `did you mean "${near[0]}"?` : 'list them with: ./gecam find --kind backdrop'); }
    this.g.engine.sky.backdrop = id === null ? null : { ...(this.g as any).assets.get(id, 'backdrop'), heading: v.heading };
    this.drawn = '';
    this.apply();
  }

  step(dt: number): void {
    if (this.now.falling > 0) { this.dry = 0; void this.g.fx; } else this.dry += dt; // it draws the rain and the snow
    if (!this.frozen) this.passed += dt * this.speed;
    // Clouds go with the wind, which blows twice as hard up there. A clock that runs fast makes them race.
    if (!this.frozen && this.now.cover > 0) { const k = (this.wind.speed * 2 * dt * Math.min(60, Math.max(1, this.speed))) / 1000, h = (this.wind.heading * Math.PI) / 180, d = this.g.engine.sky.drift; d[0] -= Math.sin(h) * k; d[1] += Math.cos(h) * k; }
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.length);
      for (const k of KEYS) this.now[k] = this.from[k] + (this.to[k] - this.from[k]) * this.t;
      this.wind.speed = this.now.wind; this.arrive();
      this.stale = Math.min(this.stale, 0.1);
    }
    if (this.kind === 'storm' && this.now.dense > 0.7) {
      if ((this.strike -= dt) <= 0) { const r = this.g.rng; this.strike = r.range(5, 18); this.bolt = 1; const d = r.range(300, 5000); this.power = this.g.engine.sky.flash = Math.min(1, 900 / d); this.swell = 0; this.most = Math.min(0.25, 2.2e-4 / (this.g.engine.view.settings?.exposure ?? 1)) * this.power ** 0.4; this.onLightning?.(d); }
    }
    const e = this.g.engine;
    if (this.bolt > 0) { this.bolt -= dt * 4; e.sky.flash = this.power = this.bolt > 0 ? this.power * (this.g.rng.next() < 0.35 ? 0.25 : 1) : 0; this.stale = 0; }
    // Softly: the sky lights up as far as a grey wall gets half as bright as white, and that dies down within a second. The dice above fall all the same, so that a run is the same for everybody.
    if (e.flashes < 1 && this.swell < 1) { this.swell = Math.min(1, this.swell + dt / 1.2); const t = this.swell; e.sky.flash = this.most * (t < 0.15 ? t / 0.15 : ((1 - t) / 0.85) ** 2); this.stale = 0; }
    if ((this.stale -= dt) <= 0) { this.stale = 0.5; this.apply(); }
  }

  /** Whoever turns the moonlight up in a night without a moon waits for it in vain: the tools say so, and name a night near by that has one. */
  private moonless(at: string, sun: number, moon: { altitude: number; lit: number }, lat: number, lon: number): void {
    const { notes } = this.g as unknown as { notes?: Set<string> }; if (!notes || this.noted || this.moonlight === 9 || sun > -6 || (moon.altitude > 3 && moon.lit > 0.2)) return; this.noted = true;
    let day = ''; for (let i = 1; i <= 15 && !day; i++) for (const s of [-1, 1]) { const t = new Date(parse(at) + s * i * 864e5).toISOString().slice(0, 16).replace('T', ' '), m = moonAt(t, lat, lon); if (!day && m.altitude > 15 && m.lit > 0.6 && sunAt(t, lat, lon).altitude < -6) day = t; }
    notes.add(`g.sky.moonlight is ${this.moonlight}, and on ${at} there is no moon to shine (${moon.altitude <= 3 ? 'it is below the horizon' : `${Math.round(moon.lit * 100)} % of it is lit`}): that changes nothing.${day ? ` On ${day} it stands high and bright.` : ''} Otherwise lamps and candles, or g.sky.glow, the light of a town on the clouds.`);
  }
  private noted = false;

  private apply(): void {
    const e = this.g.engine, w = this.now, spec = (this.g as any).spec, [lat, lon] = spec.where as [number, number], at = this.time.slice(0, 16);
    const key = `${at}|${KEYS.map((k) => w[k].toFixed(3))}|${this.glow}|${this.moonlight}|${e.sky.flash}`;
    e.air.density = w.air + this.haze; const tint = new Color(this.hazeTint); e.air.tint = [tint.r, tint.g, tint.b];
    e.wet = w.wet;
    e.heat = this.heat;
    if (key === this.drawn) return;
    this.drawn = key; const sun = sunAt(at, lat, lon), moon = moonAt(at, lat, lon); this.moonless(at, sun.altitude, moon, lat, lon);
    e.sky.set({ sun, moon, cover: w.cover, dense: w.dense, haze: w.haze, veil: w.veil, glow: this.glow, glowTint: [1, 0.62, 0.3], seed: this.shape, moonlight: this.moonlight });
  }
}
function parse(t: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)(?::(\d\d))?$/.exec(t);
  if (!m) fail('sky.time', `the time is "${t}"`, "write it as '1994-10-21 23:48', or '23:48' for the same day.");
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
}
