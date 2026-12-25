import type { Built, Game } from '../contract.ts';
import { fail, nearest } from '../core/errors.ts';
import { buildings } from './buildings/index.ts';
import { nature } from './nature/index.ts';
import { roads } from './roads/index.ts';

type Maker = (g: Game, o?: any) => Built;
const ALL: Record<string, Maker> = { ...nature, ...roads, ...buildings };

/** `g.place.<name>(options)` for every generator. Each lives in its own folder and adds its own types to the contract. */
export class Places {
  /** Names of generators used so far, as 'place:forest'. */
  readonly built = new Set<string>();
  /** What they built, for those who have to find their way in it: pilots look for strips. */
  readonly standing: Built[] = [];
  constructor(g: Game) {
    for (const name in ALL) (this as any)[name] = (o?: any) => { this.built.add('place:' + name); if (o?.seed === undefined || o.seed === null) (g as any).assets?.open?.add('place:' + name); const made = ALL[name](g, o); this.standing.push(made); return made; };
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
