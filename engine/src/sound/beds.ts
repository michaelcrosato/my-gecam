import { Vector3 } from 'three/webgpu';
import type { Random } from '../core/random.ts';

/** Surroundings as the library describes them: layers that never repeat, and things that happen now and then. */
export interface Recipe {
  /** Heard under the open sky, or inside a building. The other way round it comes through the wall. */
  where: 'out' | 'in';
  /** [sound, loudness, how much it follows the wind 0..1] */
  layers: [id: string, gain: number, wind?: number][];
  /** Single sounds at places around the listener: seconds between them, metres away, metres up. */
  events?: { ids: string[]; every: [number, number]; far: [number, number]; up?: [number, number]; gain?: number }[];
}
/** What the beds need from the sound part. */
export interface Stage {
  bed(id: string, gain: number, fade: number): Bed | null;
  play(id: string, o: { at: [number, number, number]; gain: number }): unknown;
  /** Makes sure a sound is there; false while it is still being fetched. */
  need(id: string): boolean;
  readonly mic: Vector3;
}
export interface Bed { gain: number; /** 0 heard freely .. 1 through a wall. */ muffled: number; stop(fade: number): void }
interface Weather { falling: number; snowing: boolean; wind: number; roof: number; car: number; leafy: boolean; powerless: boolean }
/** Surroundings that hang on the mains. */
const ELECTRIC = new Set(['room_fridge', 'room_fluoro', 'room_hvac', 'room_office', 'transformer_hum']);

/** Ambience and weather. */
export class Beds {
  private s: Stage;
  private r: Random;
  private now: { recipe: Recipe; gain: number; beds: { b: Bed; id: string; base: number; wind: number }[]; next: number[] } | null = null;
  private weather = new Map<string, Bed>();
  private gust = 0;
  private breeze = 1;
  constructor(s: Stage, r: Random) { this.s = s; this.r = r; }

  set(recipe: Recipe | null, gain: number, seconds: number): void {
    this.now?.beds.forEach((x) => x.b.stop(Math.max(0.05, seconds)));
    this.now = null;
    if (!recipe) return;
    const beds = recipe.layers.flatMap(([id, g, wind = 0]) => { const b = this.s.bed(id, g * gain, seconds); return b ? [{ b, id, base: g * gain, wind }] : []; });
    this.now = { recipe, gain, beds, next: (recipe.events ?? []).map((e) => this.r.range(e.every[0] * 0.3, e.every[1])) };
  }

  step(dt: number, w: Weather): void {
    // Wind comes in gusts, and with it everything it moves.
    this.gust += (this.r.bell(1) - this.gust) * dt * 0.8; const wind = Math.max(0, w.wind * (1 + this.gust * 0.7)); this.breeze += (Math.min(2.2, 0.35 + wind / 4) - this.breeze) * dt * 1.2;
    const n = this.now;
    if (n) {
      const wall = n.recipe.where === 'out' ? Math.max(w.roof, w.car) : 1 - Math.max(w.roof, w.car);
      for (const x of n.beds) { x.b.gain = w.powerless && ELECTRIC.has(x.id) ? 0 : x.base * (1 - x.wind + x.wind * this.breeze); x.b.muffled = wall; }
      n.recipe.events?.forEach((e, i) => {
        if ((n.next[i] -= dt) > 0) return;
        n.next[i] = this.r.range(e.every[0], e.every[1]); const a = this.r.range(0, Math.PI * 2), d = this.r.range(e.far[0], e.far[1]), up = e.up ? this.r.range(e.up[0], e.up[1]) : 0.5, m = this.s.mic;
        this.s.play(this.r.pick(e.ids), { at: [m.x + Math.cos(a) * d, m.y - 1.5 + up, m.z + Math.sin(a) * d], gain: (e.gain ?? 1) * n.gain * this.r.range(0.7, 1.15) });
      });
    }
    // Weather, by where one stands: open sky, a roof overhead, the roof of a car.
    const rain = w.snowing ? 0 : w.falling, open = 1 - Math.max(w.roof, w.car);
    this.keep('rain_heavy', rain > 0.02 ? (rain ** 1.4) * (0.12 + 0.88 * open) : 0, 1 - open);
    this.keep('rain_light', rain > 0.02 && rain < 0.8 ? (0.3 + rain) * open * 1.4 : 0, 0);
    this.keep('rain_roof', rain > 0.02 ? rain * w.roof * (1 - w.car) * 1.1 : 0, 0);
    this.keep('rain_car', rain > 0.02 ? rain * w.car * 1.3 : 0, 0);
    const blow = Math.max(0, w.wind - 2.5) / 8;
    const air = blow > 0.02 ? blow * (0.4 + 0.6 * this.breeze) * (1 - 0.8 * w.car) : 0; this.keep('wind_trees', w.leafy ? air : 0, w.roof); this.keep('wind_open', w.leafy ? 0 : air, w.roof);
    this.keep('wind_howl', w.wind > 8 ? ((w.wind - 8) / 8) * (0.5 + 0.5 * w.roof) * this.breeze * 0.8 : 0, w.roof * 0.4);
  }
  private keep(id: string, gain: number, muffled: number): void {
    let b = this.weather.get(id);
    if (gain < 0.01) { if (b) { b.stop(2.5); this.weather.delete(id); } return; }
    if (!b) { if (!this.s.need(id)) return; b = this.s.bed(id, gain, 2) ?? undefined; if (!b) return; this.weather.set(id, b); }
    b.gain = gain; b.muffled = muffled;
  }
}
