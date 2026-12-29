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
  /**
   * A world is being made. What it writes down only it can read, until it `stands`: a world that never does, because it `falls` or because the page is closed before, was never played. What it had written is
   * forgotten then, and what is left of it writes nothing on its way out either.
   */
  begins(): void { this.before = bare(this.values); }
  stands(): void { this.before = null; if (this.owes) { this.owes = false; this.write(); } }
  falls(): void { if (!this.before) return; this.values = this.before; this.before = null; this.owes = false; this.locked = true; }
  private before: Record<string, unknown> | null = null; private owes = false;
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
  private write(): void { if (this.before) this.owes = true; else this.kept.write({ values: this.values }); }
}
