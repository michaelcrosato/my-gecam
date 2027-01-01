import { bare, isFields, Kept } from './store.ts';
import { plain } from './words.ts';

/** What a game keeps between visits: best times, opened tapes; and what its player has chosen about it, which goes where these go. Plain values only. */
export class Saved {
  private kept: Kept;
  private values: Record<string, unknown>;
  /** While the title screen plays, reading works and nothing is kept: the autopilot sets no records. */
  locked = false;
  /** For core/choices.ts: its part of the same value. */
  readonly choices: Pick<Kept, 'read' | 'write'> = {
    read: () => { this.looks(); return { v: 0, value: { values: (this.told = this.chosen) } }; },
    write: ({ values }: { values?: unknown }) => { const { told } = this, now = (this.told = isFields(values) ? { ...values } : {}); this.looks(); const all = (this.chosen = { ...this.chosen }); for (const k of Object.keys({ ...told, ...now })) if (told[k] !== now[k]) { if (k in now) all[k] = now[k]; else delete all[k]; } this.write(true); },
  };
  /** What was chosen, and as much of it as core/choices.ts knows: it says all of its own, and only what is other than before counts. */
  private chosen: Record<string, unknown>; private told: Record<string, unknown> = {};
  /** Names of values that are new here and not written down yet. */
  private readonly fresh = new Set<string>();
  /** `apart`: where choices lay when they had a place of their own. Nothing is written here: who only opens the page leaves all as it was. */
  constructor(kept = new Kept(null, ''), apart?: Kept) {
    this.kept = kept; const now = kept.read(), { v, value } = now, own = v > 2 && isFields(value['choices']) ? value['choices'] : apart?.read().value['values']; // nothing kept yet counts as the newest form: then the old place is the only one that knows
    this.values = valuesIn(now); this.chosen = isFields(own) ? own : {};
  }
  /** Another page of this game may have kept something since: that stays, and what is new here comes to it. */
  private looks(): void {
    const now = this.kept.news(); if (!now) return; const there = valuesIn(now), mine = this.values; if (this.before) this.before = bare(there); for (const k of this.fresh) if (Object.hasOwn(mine, k)) there[k] = mine[k]; this.values = there; if (isFields(now.value['choices'])) this.chosen = now.value['choices'];
  }
  /** Something lies there that this build cannot read. It stays until the player begins anew: `agree`. Then something good lies there at once: many a game writes nothing here for a long time, and the next visit would ask again. */
  get unreadable(): boolean { this.looks(); return this.kept.unreadable; }
  agree(): void { if (!this.unreadable) return; this.kept.agree(); this.write(true); }
  /** Forgets everything. */
  clear(): void { if (this.locked) return; this.looks(); this.fresh.clear(); this.values = bare(); this.write(); }
  /**
   * A world is being made. What it writes down only it can read, until it `stands`: a world that never does, because it `falls` or because the page is closed before, was never played. What it had written is
   * forgotten then, and what is left of it writes nothing on its way out either.
   */
  begins(): void { this.looks(); this.before = bare(this.values); }
  stands(): void { this.before = null; if (this.owes) { this.owes = false; this.write(); } }
  falls(): void { if (!this.before) return; this.values = this.before; this.before = null; this.fresh.clear(); this.owes = false; this.locked = true; }
  private before: Record<string, unknown> | null = null; private owes = false;
  /** What was kept under this name; `otherwise` if there is nothing, or something of another kind: another version of the game may have kept it. */
  get<T>(name: string, otherwise: T): T {
    this.looks();
    if (!Object.hasOwn(this.values, name)) return otherwise;
    const v = this.values[name], free = otherwise === null || otherwise === undefined; return free || (typeof v === typeof otherwise && v !== null && Array.isArray(v) === Array.isArray(otherwise)) ? (structuredClone(v) as T) : otherwise;
  }
  set(name: string, value: unknown): void {
    const copy = plain(value, 'g.saved.set', `"${name}"`);
    if (this.locked) return;
    this.values[name] = copy; this.fresh.add(name); this.write();
  }
  /** A best score: the higher one stays, also if another page has set it meanwhile. Gives back what was the best until now. */
  record(name: string, score: number): number | null { const best = this.get<unknown>(name, null), was = typeof best === 'number' ? best : null; if (!this.locked && (was === null || score > was)) this.set(name, score); return was; }
  /** `at once`: a choice of the player's own, which hangs on no world. */
  private write(atOnce = false): void { if (this.before && !atOnce) { this.owes = true; return; } this.looks(); this.kept.write({ values: this.before ?? this.values, choices: this.chosen }); if (!this.before) this.fresh.clear(); }
}
/** The game's own part of what is kept, in every form there has been. */
const valuesIn = ({ v, value }: { v: number; value: Record<string, unknown> }): Record<string, unknown> => bare(v < 2 ? value : isFields(value['values']) ? value['values'] : {});
