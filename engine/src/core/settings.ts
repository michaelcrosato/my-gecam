import { type Fits, fitting, type Kept, VERSION } from './store.ts';

/** What a player may change about the picture and the sound. Kept between visits. */
export interface Prefs { shake: number; volume: number; /** Turned apart from each other, on top of 52in1's own two. */ music: number; effects: number; voices: number; /** The game may listen, where 52in1 lets games. */ microphone: boolean; subtitles: boolean; brightness: number }
const DEFAULTS: Prefs = { shake: 1, volume: 0.9, music: 1, effects: 1, voices: 1, microphone: true, subtitles: true, brightness: 1 };
const RULES: { [K in keyof Prefs]: Fits } = { shake: [0, 1], volume: [0, 1], music: [0, 1], effects: [0, 1], voices: [0, 1], microphone: 'boolean', subtitles: 'boolean', brightness: [0.6, 1.6] };
export class Settings {
  readonly value: Prefs;
  private kept: Kept;
  private told = new Set<(p: Prefs) => void>();
  constructor(kept: Kept) {
    this.kept = kept; const { v, value } = kept.read();
    this.value = fitting(value, DEFAULTS, RULES); if (v < VERSION) kept.write(this.value);
  }
  set<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
    this.value[k] = v; this.kept.write(this.value);
    this.told.forEach((f) => f(this.value));
  }
  /** Tells `fn` now and after every change. Returns what ends it: whoever belongs to one run has to leave with it, or the whole world of that run stays in memory. */
  watch(fn: (p: Prefs) => void): () => void { this.told.add(fn); fn(this.value); return () => { this.told.delete(fn); }; }
}
