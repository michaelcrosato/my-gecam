import type { Window } from '../engine.ts';

/** What a player may change about the picture and the sound. Kept between visits. `picture`: it fills the whole window, or is 4:3 with black around it, as it was. */
export interface Prefs { shake: number; volume: number; subtitles: boolean; brightness: number; picture: 'whole' | 'old' }
const DEFAULTS: Prefs = { shake: 1, volume: 0.9, subtitles: true, brightness: 1, picture: 'whole' };
export class Settings {
  readonly value: Prefs = { ...DEFAULTS };
  private key: string;
  private told = new Set<(p: Prefs) => void>();
  constructor(title: string) {
    this.key = `gecam:${title}`;
    try { Object.assign(this.value, JSON.parse(localStorage.getItem(this.key) ?? '{}')); } catch { /* private window: settings last until the page closes */ }
  }
  set<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
    this.value[k] = v;
    try { localStorage.setItem(this.key, JSON.stringify(this.value)); } catch { /* as above */ }
    this.told.forEach((f) => f(this.value));
  }
  watch(fn: (p: Prefs) => void): void { this.told.add(fn); fn(this.value); }
  /** The picture he wants in a window of this size. */
  window(width: number, height: number): Window { const old = this.value.picture === 'old'; return { aspect: old ? 4 / 3 : width / height, open: !old, high: (old ? Math.min(height, width * 0.75) : height) * devicePixelRatio }; }
}
