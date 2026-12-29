import type { Built, Game } from '../contract.ts';
import { fail, nearest } from '../core/errors.ts';
import type { World } from '../world/index.ts';
import { buildings } from './buildings/index.ts';
import { kitOf } from './buildings/kits.ts';
import { nature } from './nature/index.ts';
import { presence } from './nature/presence.ts';
import { inTime } from './pieces.ts';
import { roads } from './roads/index.ts';

type Maker = (g: Game, o?: any) => Built;
const ALL: Record<string, Maker> = { ...nature, ...roads, ...buildings };
/** One house or one country and nothing else: it may be made in slices (`Engine.later`). */
const WHOLE = new Set(['wilderness', 'rooms', 'house', 'rowhouse', 'cabin', 'shop', 'diner', 'office', 'warehouse', 'gardenCentre']);

/** Roads and land count their seeds, houses take words: both take both, and the same word is the same place for ever. */
const numbered = (seed: string): number => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1000003; };

/** `g.place.<name>(options)` for every generator. Each lives in its own folder and adds its own types to the contract. */
export class Places {
  /** Names of generators used so far, as 'place:forest'. */
  readonly built = new Set<string>();
  /** What they built, for those who have to find their way in it: pilots look for strips. */
  get standing(): Built[] { return this.all.filter((b) => !b.object || presence(b.object) !== 'gone'); } // what was removed is no longer there, nor what stood in it
  private all: Built[] = [];
  constructor(g: Game) {
    const tidy = () => { if (!g.engine?.making) this.all = this.standing; }; // at once: until the next place is built a whole country would be kept, 60 MB
    for (const name in ALL) (this as any)[name] = (o?: any) => { g.engine?.complete?.(); this.built.add('place:' + name); if (o?.seed !== undefined && o.seed !== null) (g as any).assets?.seeded?.add(`${name} ${o.seed}`); if (typeof o?.seed === 'string' && !(name in buildings)) o = { ...o, seed: numbered(o.seed) }; if (o?.seed === undefined || o.seed === null) (g as any).assets?.open?.add(kitOf(name, o)); const made = WHOLE.has(name) ? inTime(g, () => ALL[name](g, o)) : ALL[name](g, o); tidy(); this.all.push(made); (g.world as Partial<World>).onGone?.add(tidy); return made; };
    return new Proxy(this, {
      get: (t, k) => {
        if (k in t || typeof k === 'symbol' || k === 'step' || k === 'frame' || k === 'end') return (t as any)[k];
        // Whoever only looks what this is (a test that walks through a game's state) must not be stopped; whoever calls it must.
        if (/^(is[A-Z]|then$|toJSON$|constructor$|length$|position$|object$|children$|parent$)/.test(String(k))) return undefined;
        const near = nearest(String(k), Object.keys(ALL));
        return () => fail(`g.place.${String(k)}`, 'there is no such place', near.length ? `did you mean g.place.${near[0]}()?` : `places: ${Object.keys(ALL).join(', ')}. See: ./gecam help place`);
      },
    });
  }
}
