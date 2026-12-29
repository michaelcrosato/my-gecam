import type { Window } from '../engine.ts';
import { type Fits, fitting, type Kept, VERSION } from './store.ts';

/** What a player may change about the picture and the sound. Kept between visits. */
export interface Prefs {
  /** How much of the hand's or the car's shaking reaches the picture, 0..1. */
  shake: number;
  /** Shots, lightning, dying tubes: as they are, or soft, for whoever cannot bear flashes (engine.flashes). */
  flashes: 'full' | 'soft';
  brightness: number;
  /** Speech in writing; large is a third bigger. */
  captions: 'off' | 'on' | 'large';
  /** It fills the whole window, or is 4:3 with black around it, as it was. */
  picture: 'whole' | 'old';
  /** What the light may cost: as much as this machine keeps up with, all of it, or as little as on a phone. */
  detail: 'auto' | 'full' | 'light';
  /** On a phone: 30 pictures a second, which it keeps up with for hours, or as many as a camera takes. */
  motion: 'steady' | 'smooth';
  /** null while the player has not said: then phones fill the screen with the first tap, and computers leave it as it is. */
  fullscreen: boolean | null;
  volume: number;
  /** Turned apart from each other, on top of 52in1's own two. */
  music: number; effects: number; voices: number;
  /** The game may listen, where 52in1 lets games. */
  microphone: boolean;
}
const DEFAULTS: Prefs = { shake: 1, flashes: 'full', brightness: 1, captions: 'on', picture: 'whole', detail: 'auto', motion: 'steady', fullscreen: null, volume: 0.9, music: 1, effects: 1, voices: 1, microphone: true };
const RULES: { [K in keyof Prefs]: Fits } = {
  shake: [0, 1], flashes: ['full', 'soft'], brightness: [0.6, 1.6], captions: ['off', 'on', 'large'], picture: ['whole', 'old'], detail: ['auto', 'full', 'light'], motion: ['steady', 'smooth'], fullscreen: (v) => typeof v === 'boolean' || v === null,
  volume: [0, 1], music: [0, 1], effects: [0, 1], voices: [0, 1], microphone: 'boolean',
};
/** Whoever has told his computer or phone that he wants less motion starts with less of it here too. Also in a round of 52in1, which knows nothing of what was set in the game before. */
const calm = (): Partial<Prefs> => { try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? { shake: 0.4, flashes: 'soft' } : {}; } catch { return {}; } };

export class Settings {
  readonly value: Prefs;
  /** What a player starts with on this machine and in this game, and what "Back to normal" goes back to. */
  readonly start: Readonly<Prefs>;
  private kept: Kept;
  private told = new Set<(p: Prefs) => void>();
  /** `own`: what the game itself begins with, such as no captions. What the player has chosen comes before it. */
  constructor(kept: Kept, own: Partial<Prefs> = {}) {
    this.kept = kept; this.start = { ...DEFAULTS, ...calm(), ...own }; const { v, value } = kept.read();
    if (value['subtitles'] === false) value['captions'] ??= 'off'; // so it was called at first, and it was a switch
    if (v < VERSION) for (const [k, was] of Object.entries(DEFAULTS)) if (value[k] === was) delete value[k]; // then everything was written down, also what nobody had ever touched
    this.value = fitting(value, this.start, RULES); if (v < VERSION) this.keep();
  }
  set<K extends keyof Prefs>(k: K, v: Prefs[K]): void { this.value[k] = v; this.keep(); this.tell(); }
  /** These go back to what a player starts with. */
  reset(names: readonly (keyof Prefs)[]): void { for (const k of names) (this.value as unknown as Record<string, unknown>)[k] = this.start[k]; this.keep(); this.tell(); }
  /** Tells `fn` now and after every change. Returns what ends it: whoever belongs to one run has to leave with it, or the whole world of that run stays in memory. */
  watch(fn: (p: Prefs) => void): () => void { this.told.add(fn); fn(this.value); return () => { this.told.delete(fn); }; }
  /** Until it is taken back the browser remembers `detail` as if the player had left it to us: a graphics card that breaks down over the full light must not do so again at every visit. */
  doubt(on: boolean): void { if (this.unsure !== on) { this.unsure = on; this.keep(); } }
  private unsure = false;
  private tell(): void { for (const f of [...this.told]) f(this.value); }
  /** Only what differs from the start is kept: what nobody has ever touched may still change with the machine, or with a new version of the game. */
  private keep(): void { this.kept.write(Object.fromEntries(Object.entries(this.value).filter(([k, v]) => v !== this.start[k as keyof Prefs] && !(this.unsure && k === 'detail')))); }
  /** The picture he wants in a window of this size. */
  window(width: number, height: number): Window { const old = this.value.picture === 'old'; return { aspect: old ? 4 / 3 : width / height, open: !old, high: (old ? Math.min(height, width * 0.75) : height) * devicePixelRatio }; }
}
