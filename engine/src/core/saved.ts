import { fail } from './errors.ts';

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
    let text: string | undefined; try { text = JSON.stringify(value); } catch { /* a loop: said below */ }
    if (text === undefined || (typeof value === 'number' && !Number.isFinite(value))) fail('g.saved.set', `"${name}" is ${typeof value === 'number' ? value : 'something that cannot be written down'}`, 'keep plain values: numbers, words, lists and simple objects, no things of the world.');
    if (this.locked) return;
    this.kept[name] = JSON.parse(text); this.write();
  }
  private write(): void { if (!this.memory) try { localStorage.setItem(this.key, JSON.stringify(this.kept)); } catch { /* as above */ } }
}
