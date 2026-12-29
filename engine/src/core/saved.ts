import { bare, isFields, Kept, VERSION } from './store.ts';
import { plain } from './words.ts';

/** What a game keeps between visits: best times, opened tapes. Plain values only. */
export class Saved {
  private kept: Kept;
  private values: Record<string, unknown>;
  /** While the title screen plays, reading works and nothing is kept: the autopilot sets no records. */
  locked = false;
  constructor(kept = new Kept(null, '')) {
    this.kept = kept; const { v, value } = kept.read();
    this.values = bare(v < VERSION ? value : isFields(value['values']) ? value['values'] : {}); if (v < VERSION) this.write();
  }
  /** Forgets everything. */
  clear(): void { if (this.locked) return; this.values = bare(); this.write(); }
  /** All that is kept at this moment, and back to it: a world that wrote something down while it was being made, and then never stood, was never played. */
  get all(): Readonly<Record<string, unknown>> { return bare(this.values); }
  back(all: Readonly<Record<string, unknown>>): void { const now = Object.keys(this.values); if (now.length === Object.keys(all).length && now.every((k) => this.values[k] === all[k])) return; this.values = bare(all); this.write(); }
  /** What was kept under this name; `otherwise` if there is nothing, or something of another kind: another version of the game may have kept it. */
  get<T>(name: string, otherwise: T): T {
    if (!Object.hasOwn(this.values, name)) return otherwise;
    const v = this.values[name], free = otherwise === null || otherwise === undefined; return free || (typeof v === typeof otherwise && v !== null && Array.isArray(v) === Array.isArray(otherwise)) ? (structuredClone(v) as T) : otherwise;
  }
  set(name: string, value: unknown): void {
    const copy = plain(value, 'g.saved.set', `"${name}"`);
    if (this.locked) return;
    this.values[name] = copy; this.write();
  }
  private write(): void { this.kept.write({ values: this.values }); }
}
