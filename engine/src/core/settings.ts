/** What a player may change about the picture and the sound. Kept between visits. */
export interface Prefs { shake: number; volume: number; subtitles: boolean; brightness: number }
const DEFAULTS: Prefs = { shake: 1, volume: 0.9, subtitles: true, brightness: 1 };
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
  /** Tells `fn` now and after every change. Returns what ends it: whoever belongs to one run has to leave with it, or the whole world of that run stays in memory. */
  watch(fn: (p: Prefs) => void): () => void { this.told.add(fn); fn(this.value); return () => { this.told.delete(fn); }; }
}
