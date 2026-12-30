import { Assets, type LibraryItem } from '../core/assets.ts';
import { type Asked, CAST, keyOf, type Manner, type RoomId } from './cast.ts';
import { Clip, decode, measured, STEPS } from './clip.ts';
import { type LinkId, type Measured, tape, tapeAside, wayOf } from './links.ts';

/** Id of the item that holds a game's own rendered lines (games/<name>/voices). */
export const LINES = 'lines';
/** Speech has little above 12 kHz, and the voices are made at this rate. */
const RATE = 24000;
interface Entry { voice: string; how: Manner; text: string; radio?: LinkId | RoomId }

Assets.loader('lines', async (item: LibraryItem, get) => {
  const out = new Map<string, Clip>(), all = (item.data ?? {}) as Record<string, Entry>;
  const keys = Object.keys(item.files), one = async (key: string): Promise<void> => { const c = new Clip(`line ${key}`, { spl: 63, pa: 0.1 }, await measured(await decode(await get(key), RATE), RATE), RATE, true), r = all[key]?.radio; out.set(key, c);
    if (r) { const [how, signal] = wayOf(r); keep(c, r, await tapeAside('sent', c.samples!.length * 8, () => [[c.samples!, c.rate, how, signal, chance(c), STEPS]]).result); } // a radio is worked out once, and here nobody waits for it
  }; let next = 0; await Promise.all(Array.from({ length: 12 }, async () => { while (next < keys.length) await one(keys[next++]!); })); // a few at a time: a studio full of people says hundreds of things, and a browser that is asked for all of them at once gives up
  return out;
});
const radios = new WeakMap<Clip, Map<LinkId | RoomId, Clip>>();
/** The same recording as a radio, a telephone or a loudspeaker gives it, or as it was spoken in a commentary booth. Made once and kept as long as the recording itself. */
export function through(c: Clip, link: LinkId | RoomId): Clip {
  const have = radios.get(c)?.get(link); if (have) return have; if (!c.samples) return c;
  const [how, signal] = wayOf(link); return keep(c, link, tape.sent(c.samples, c.rate, how, signal, chance(c), STEPS));
}
function keep(c: Clip, link: LinkId | RoomId, m: Measured): Clip { const r = new Clip(`${c.id} (${link})`, { ...c.info, takes: undefined }, m, c.rate, true); let all = radios.get(c); if (!all) radios.set(c, (all = new Map())); all.set(link, r); return r; }
/** The numbers of a recording and of all that was made of it. */
export const kept = (c: Clip): number[] => [c.num, ...[...(radios.get(c)?.values() ?? [])].map((r) => r.num)];
/** What a set's hiss and gaps go by: the recording itself. Its number would be another one in the next run on the same page, and how loud it is with it. */
const chance = (c: Clip): number => { const x = c.samples!; let h = x.length; for (let i = 4; i < x.length; i += 331) h = (Math.imul(h, 31) + x[i]!) | 0; return ((h >>> 0) % 65521) + 1; };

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
