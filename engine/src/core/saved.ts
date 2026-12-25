import { plain } from './words.ts';

/** What a game keeps between visits: best times, opened tapes. Plain values only. */
export class Saved {
  private key: string;
  private kept: Record<string, unknown> = {};
  /** `memory`: in the tools every run starts with nothing kept, so that it can be repeated. */
  private memory: boolean;
  /** While the title screen plays, reading works and nothing is kept: the autopilot sets no records. */
  locked = false;
  constructor(title: string, memory = false) { this.key = `gecam-saved:${title}`; this.memory = memory; this.load(); }
  private load(): void { if (!this.memory) try { this.kept = JSON.parse(localStorage.getItem(this.key) ?? '{}') ?? {}; } catch { /* private window: kept until the page closes */ } }
  /** Forgets everything. */
  clear(): void { this.kept = {}; this.write(); }
  get<T>(name: string, otherwise: T): T { return Object.hasOwn(this.kept, name) ? (structuredClone(this.kept[name]) as T) : otherwise; }
  set(name: string, value: unknown): void {
    const copy = plain(value, 'g.saved.set', `"${name}"`);
    if (this.locked) return;
    this.kept[name] = copy; this.write();
  }
  private write(): void { if (!this.memory) try { localStorage.setItem(this.key, JSON.stringify(this.kept)); } catch { /* as above */ } }
}
