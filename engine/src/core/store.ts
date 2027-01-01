/**
 * What a game keeps in the player's browser from one visit to the next: one small class for all of it, because the rules are the same everywhere.
 *  - Everything of a game lies under its own name, `gecam:<id>:<kind>`. The id is made once, with the first build, and stays with the game (tools/lib/identity.mjs):
 *    two games with the same title do not share their saves, and a new build of a game finds what the old one kept.
 *  - What is read back is never trusted. It can be older than the game, cut off, or somebody else's: every field is taken only if it fits, and what is no kept
 *    value at all is put aside under `...:broken`. Nothing of that is thrown: a game starts whatever lies there.
 *  - A browser that keeps nothing (a private window, a full disk, a strict frame) plays all the same. `refused` tells the settings page to say so.
 *  - Two pages of a game may be open. What lies there is right, and not what a page remembers of it: it is looked at before anything of it is read, offered, announced or written, and over what another page has
 *    written since goes only what is new, a place somebody comes to, a value, a win; not that he is still being taken to the old place, has lost from there, or closes the page.
 *  - `saved` and `place` are the player's progress and go with him from device to device (https://52in1.com/lib/hub/saves.md; the page's head names them, tools/lib/head.mjs). So they hold nothing of this
 *    device, whoever only looks at the title leaves them as they were, and what cannot be read in them stays there until he has agreed to begin anew. All the others are this device's.
 */
export type Kind = 'prefs' | 'input' | 'saved' | 'load' | 'dev' | 'place' | 'choices';
/** The form in which things are kept now. What was kept before there was a number has 1; since 3 the player's choices lie with what the game keeps. */
export const VERSION = 3;
/** The keys a player's progress is under, as the head of a page names them for 52in1. */
export const PROGRESS = ['saved', 'place'] as const;
export const keyOf = (id: string, kind: Kind): string => `gecam:${id}:${kind}`;
export type Area = Pick<Storage, 'getItem' | 'setItem'>;
type Fields = Record<string, unknown>;
const OLD: Partial<Record<Kind, string>> = { prefs: 'gecam:', saved: 'gecam-saved:', input: 'gecam-input:' };
/** Fields by names that somebody else has chosen: `constructor` and `toString` are names like any other in it, and not what every object has. */
export const bare = <T>(o: Readonly<Record<string, T>> = {}): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, o);
export const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One thing that is kept. Whoever owns it says what its fields are, and checks them with `fitting`. */
export class Kept {
  private area: Area | null; private key: string; private old: string | null; private refuse: () => void; private held: boolean;
  /** What lies there and nobody here can read: cut off, or from a newer build of the game. */
  private strange: string | null = null;
  /** As it lay there when this page read or wrote it last. */
  private seen: string | null = null;
  /** `held`: it is the player's progress, and nothing is written over what cannot be read before he has agreed to it. */
  constructor(area: Area | null, key: string, old: string | null = null, refuse: () => void = () => {}, held = false) { this.area = area; this.key = key; this.old = old; this.refuse = refuse; this.held = held; }
  get unreadable(): boolean { return this.strange !== null; }
  /** He begins anew: from now on this place is written to. What lay there is put aside. */
  agree(): void { if (this.strange === null) return; this.put(`${this.key}:broken`, this.strange); this.strange = null; }
  /** What was kept, and in which form (`v`). Nothing there, or nonsense: no fields. */
  read(): { v: number; value: Fields } {
    const now = (this.seen = this.get(this.key)), before = now === null && this.old ? this.get(this.old) : null, text = now ?? before; if (text === null) return { v: VERSION, value: {} };
    let all: unknown; try { all = JSON.parse(text); } catch { /* cut off, or never ours */ }
    const newer = this.held && before === null && isFields(all) && typeof all['v'] === 'number' && all['v'] > VERSION;
    if (!isFields(all) || newer) { if (!this.held) this.put(`${this.key}:broken`, text); else if (text) this.strange = text; return { v: VERSION, value: {} }; }
    if (before !== null) return { v: 1, value: all }; // of that time everything in it is a field, whatever its name
    const { v, ...value } = all; return { v: typeof v === 'number' ? v : 1, value };
  }
  /** What another page of this game has written here since this one looked, for two tabs share one storage. Null: it is as this page knows it, or nobody here can read it. Whoever writes all of it asks first, or what the other one has kept would be gone. */
  news(): { v: number; value: Fields } | null { const now = this.get(this.key); if (now === null || now === this.seen) return null; this.strange = null; /* what nobody could read lies there no longer */ const all = this.read(); return this.unreadable ? null : all; }
  write(value: object): void { if (this.unreadable) return; const text = JSON.stringify({ v: VERSION, ...value }); if (this.get(this.key) !== text && !this.put(this.key, text)) this.refuse(); else this.seen = text; }
  private get(key: string): string | null { try { const t = this.area?.getItem(key); return typeof t === 'string' ? t : null; } catch { return null; } }
  private put(key: string, text: string): boolean { try { if (!this.area) return false; this.area.setItem(key, text); return true; } catch { return false; } }
}

export class Store {
  readonly id: string;
  /** The browser has refused to keep something, or lets this page keep nothing: whatever a player sets lasts until he closes it. */
  refused = false;
  private title: string; private area: Area | null;
  constructor(title: string, id?: string, area: Area | null = ownArea()) { this.title = title; this.id = id || title; this.area = area; this.refused = !area; }
  part(kind: Kind): Kept { const old = OLD[kind]; return new Kept(this.area, keyOf(this.id, kind), old ? old + this.title : null, () => { this.refused = true; }, (PROGRESS as readonly Kind[]).includes(kind)); }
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
