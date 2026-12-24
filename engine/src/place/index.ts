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
  constructor(g: Game) {
    for (const name in ALL) (this as any)[name] = (o?: object) => { this.built.add('place:' + name); return ALL[name](g, o); };
    return new Proxy(this, {
      get: (t, k) => {
        if (k in t || typeof k === 'symbol' || k === 'step' || k === 'frame' || k === 'end') return (t as any)[k];
        const near = nearest(String(k), Object.keys(ALL));
        return fail(`g.place.${String(k)}`, 'there is no such place', near.length ? `did you mean g.place.${near[0]}()?` : `places: ${Object.keys(ALL).join(', ')}. See: ./gecam help place`);
      },
    });
  }
}
