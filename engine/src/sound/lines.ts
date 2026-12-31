import { Assets, type LibraryItem } from '../core/assets.ts';
import { type Asked, CAST, keyOf, type Manner, type RoomId } from './cast.ts';
import { Clip, type Heard, heard, listened, STEPS } from './clip.ts';
import { type LinkId, type Measured, tape, tapeAside, wayOf } from './links.ts';

/** Id of the item that holds a game's own rendered lines (games/<name>/voices). */
export const LINES = 'lines';
/** Speech has little above 12 kHz, and the voices are made at this rate. */
const RATE = 24000;
interface Entry { voice: string; how: Manner; text: string; radio?: LinkId | RoomId }

Assets.loader('lines', async (item: LibraryItem, get) => {
  const out = new Map<string, Clip>(), all = (item.data ?? {}) as Record<string, Entry>;
  const keys = Object.keys(item.files), one = async (key: string): Promise<void> => {
    const id = `line ${key}`, h = heard(id), r = all[key]?.radio, unpacked = (): Promise<Measured> => listened(get(key), RATE), c = new Clip(id, { spl: 63, pa: 0.1 }, h ?? (await unpacked()), RATE, true, h && (async () => (await unpacked()).samples)); out.set(key, c);
    if (r) { const q = h && heard(named(c, r)), sent = (): Promise<Measured> => over(c, r); keep(c, r, q ?? (await sent()), q && (async () => (await sent()).samples)); } // a radio is worked out once, and here nobody waits for it
  }; let next = 0; await Promise.all(Array.from({ length: 12 }, async () => { while (next < keys.length) await one(keys[next++]!); })); // a few at a time: a studio full of people says hundreds of things, and a browser that is asked for all of them at once gives up
  return out;
});
const radios = new WeakMap<Clip, Map<LinkId | RoomId, Clip>>();
const named = (c: Clip, link: LinkId | RoomId): string => `${c.id} (${link})`;
/** The work of it, done by a helper. */
const over = async (c: Clip, link: LinkId | RoomId): Promise<Measured> => { const s = await c.come()!, [how, signal] = wayOf(link); return tapeAside('sent', s.length * 8, () => [[s, c.rate, how, signal, chance(s), STEPS]]).result; };
/** The same recording as a radio, a telephone or a loudspeaker gives it, or as it was spoken in a commentary booth. Made once and kept as long as the recording itself. */
export function through(c: Clip, link: LinkId | RoomId): Clip {
  const have = radios.get(c)?.get(link); if (have) return have; const [how, signal] = wayOf(link); if (c.samples) return keep(c, link, tape.sent(c.samples, c.rate, how, signal, chance(c.samples), STEPS)); if (!c.come()) return c;
  // Nobody has said this over this set while the game was packed, and it is not unpacked yet: how loud it will be is guessed. A set makes all voices about equally loud, so those that went over it tell: the one in the middle.
  const all = (went.get(link) ?? []).toSorted((a, b) => a.top - b.top), like = all[all.length >> 1] ?? null, n = tape.lasts(Math.round(c.seconds * c.rate), c.rate, how), k = like ? like.top / Math.max(1e-6, c.top) : 1, late = 'walls' in how ? 0 : Math.round((how.click ? 0.07 : 0) * STEPS), loud = Float32Array.from({ length: Math.max(1, Math.ceil((n / c.rate) * STEPS)) }, (_, i) => (c.loud[i - late] ?? 0) * k);
  return keep(c, link, { n, loud, top: c.top * k, mean: like?.mean ?? c.mean }, async () => (await over(c, link)).samples);
}
/** What has gone over each set, so many of them at most. */
const went = new Map<string, { top: number; mean: number }[]>(), MANY = 40;
function keep(c: Clip, link: LinkId | RoomId, m: Measured | Heard, fetch: (() => Promise<Int16Array<ArrayBuffer>>) | null = null): Clip { const r = new Clip(named(c, link), { ...c.info, takes: undefined }, m, c.rate, true, fetch); let all = radios.get(c); if (!all) radios.set(c, (all = new Map())); all.set(link, r); if (!('n' in m && fetch && !heard(r.id))) { const l = went.get(link) ?? went.set(link, []).get(link)!; if (l.length < MANY) l.push({ top: r.top, mean: r.mean }); } /* a guess is no news */ return r; }
/** The recording and all that was made of it. */
export const family = (c: Clip): Clip[] => [c, ...(radios.get(c)?.values() ?? [])];
/** The numbers of a recording and of all that was made of it. */
export const kept = (c: Clip): number[] => family(c).map((r) => r.num);
/** What a set's hiss and gaps go by: the recording itself. Its number would be another one in the next run on the same page, and how loud it is with it. */
const chance = (x: Int16Array): number => { let h = x.length; for (let i = 4; i < x.length; i += 331) h = (Math.imul(h, 31) + x[i]!) | 0; return ((h >>> 0) % 65521) + 1; };

/** Could the one be heard in the other's place? Never a man for a woman or a woman for a man, nor a grown-up for a child. */
const alike = (a: string, b: string): boolean => { const [p, q] = [CAST[a as keyof typeof CAST], CAST[b as keyof typeof CAST]]; return !p || !q || (p[0] === q[0] && p[1] < 13 === q[1] < 13); };

/** Finds the recording of a spoken line. */
export class Lines {
  private assets: Assets;
  private byText: Map<string, [string, Entry][]> | null = null;
  constructor(assets: Assets) { this.assets = assets; }
  /** The line as asked; else the same words in another mood; else in another voice of the game that could be his; else null, and he is heard without words. */
  find(a: Asked, key = keyOf(a)): Clip | null {
    if (!this.assets?.source?.items[LINES] || !this.assets.has(LINES)) return null;
    const all = this.assets.get<Map<string, Clip>>(LINES, 'lines', 'sound.speak'), hit = all.get(key); if (hit) return hit;
    if (!this.byText) { this.byText = new Map(); for (const [k, e] of Object.entries((this.assets.source.items[LINES].data ?? {}) as Record<string, Entry>)) { const t = e.text.toLowerCase(), l = this.byText.get(t); if (l) l.push([k, e]); else this.byText.set(t, [[k, e]]); } }
    const same = this.byText.get(a.text.toLowerCase())?.filter(([, e]) => alike(e.voice, a.voice)); if (!same?.length) return null;
    const best = same.find(([, e]) => e.voice === a.voice) ?? same.find(([, e]) => e.how === a.how) ?? same[0]; return all.get(best[0]) ?? null;
  }
}
