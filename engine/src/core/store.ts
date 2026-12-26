/**
 * What a game keeps in the player's browser from one visit to the next: one small class for all of it, because the rules are the same everywhere.
 *  - Everything of a game lies under its own name, `gecam:<id>:<kind>`. The id is made once, with the first build, and stays with the game (tools/lib/identity.mjs):
 *    two games with the same title do not share their saves, and a new build of a game finds what the old one kept.
 *  - What is read back is never trusted. It can be older than the game, cut off, or somebody else's: every field is taken only if it fits, and what is no kept
 *    value at all is put aside under `...:broken`. Nothing of that is thrown: a game starts whatever lies there.
 *  - A browser that keeps nothing (a private window, a full disk, a strict frame) plays all the same. `refused` tells the settings page to say so.
 */
export type Kind = 'prefs' | 'input' | 'saved' | 'load' | 'dev' | 'place' | 'choices';
/** The form in which things are kept now. What was kept before there was a number has 1. */
export const VERSION = 2;
export type Area = Pick<Storage, 'getItem' | 'setItem'>;
type Fields = Record<string, unknown>;
const OLD: Partial<Record<Kind, string>> = { prefs: 'gecam:', saved: 'gecam-saved:', input: 'gecam-input:' };
/** Fields by names that somebody else has chosen: `constructor` and `toString` are names like any other in it, and not what every object has. */
export const bare = <T>(o: Readonly<Record<string, T>> = {}): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, o);
export const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One thing that is kept. Whoever owns it says what its fields are, and checks them with `fitting`. */
export class Kept {
  private area: Area | null; private key: string; private old: string | null; private refuse: () => void;
  constructor(area: Area | null, key: string, old: string | null = null, refuse: () => void = () => {}) { this.area = area; this.key = key; this.old = old; this.refuse = refuse; }
  /** What was kept, and in which form: `v` below VERSION means that whoever reads it should write it back in today's. Nothing there, or nonsense: no fields. */
  read(): { v: number; value: Fields } {
    const now = this.get(this.key), before = now === null && this.old ? this.get(this.old) : null, text = now ?? before; if (text === null) return { v: VERSION, value: {} };
    let all: unknown; try { all = JSON.parse(text); } catch { /* cut off, or never ours */ }
    if (!isFields(all)) { this.put(`${this.key}:broken`, text); return { v: VERSION, value: {} }; }
    if (before !== null) return { v: 1, value: all }; // of that time everything in it is a field, whatever its name
    const { v, ...value } = all; return { v: typeof v === 'number' ? v : 1, value };
  }
  write(value: object): void { if (!this.put(this.key, JSON.stringify({ v: VERSION, ...value }))) this.refuse(); }
  private get(key: string): string | null { try { const t = this.area?.getItem(key); return typeof t === 'string' ? t : null; } catch { return null; } }
  private put(key: string, text: string): boolean { try { if (!this.area) return false; this.area.setItem(key, text); return true; } catch { return false; } }
}

export class Store {
  readonly id: string;
  /** The browser has refused to keep something, or lets this page keep nothing: whatever a player sets lasts until he closes it. */
  refused = false;
  private title: string; private area: Area | null;
  constructor(title: string, id?: string, area: Area | null = ownArea()) { this.title = title; this.id = id || title; this.area = area; this.refused = !area; }
  part(kind: Kind): Kept { const old = OLD[kind]; return new Kept(this.area, `gecam:${this.id}:${kind}`, old ? old + this.title : null, () => { this.refused = true; }); }
}
function ownArea(): Area | null { try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; } } // a page may be forbidden even to look at it
/** For tools and tests: forgotten with the page. */
export function memory(): Area { const kept = new Map<string, string>(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }; }

/** What may stand in a field: a number between two others, one of these words, or yes and no; or a question of its own. */
export type Fits = readonly [least: number, most: number] | readonly string[] | 'boolean' | ((v: unknown) => boolean);
const fits = (v: unknown, r: Fits): boolean => (r === 'boolean' ? typeof v === 'boolean' : typeof r === 'function' ? r(v) : typeof r[0] === 'number' ? typeof v === 'number' && v >= r[0] && v <= (r[1] as number) : (r as readonly unknown[]).includes(v));
/** `start` with every kept field that fits in its place. Others, and fields nobody knows any more, are left out. */
export function fitting<T extends object>(value: Fields, start: T, rules: { readonly [K in keyof T]-?: Fits }): T {
  const out = { ...start }; for (const k in rules) if (Object.hasOwn(value, k) && fits(value[k], rules[k])) out[k] = value[k] as T[typeof k]; return out;
}
