import type { Seat } from './seats.ts';

/** What this needs of a run: who plays, whose part that is, and to do something in somebody's name, or in nobody's. */
export interface Round<T> { seats(): readonly Seat[]; part(s: Seat): T; as<R>(s: Seat | null, fn: () => R): R; /** Asks this again in every step, until it is true. */ until?(fn: () => boolean): void; /** Each has a crew that films him: whoever says "film the players" means everybody by his own. */ crews?: boolean }
interface Asked { readonly done: boolean; readonly value?: string | null; /** It has never got to him. */ readonly lost?: boolean }

/**
 * Several play, each in front of a picture of his own, and the game says something to nobody in particular: `g.ui.goal('Find the car')` in build() or update(), `g.cam.glitch(0.6)`,
 * `g.cam.cut(() => g.cam.tripod([9, 3], dale))`. Then it goes to every screen and to every camera. What is asked for comes from the first one (`g.cam.position`), or from the first who
 * has an answer (`g.cam.inFrame(p)`: in anybody's picture). A question is put to all, and whoever answers first has answered for all of them. `player.ui` and `player.cam` are one player's.
 */
export function everyone<T extends object>(o: Round<T>): T {
  const each = <R>(fn: (p: any, s: Seat) => R): R[] => o.seats().map((s) => o.as(s, () => fn(o.part(s), s))), first = (): any => o.part(o.seats()[0]!);
  /** A thing of which each has one, and what one changes on it is changed on all: `g.cam.lampObject.flicker = 1`. */
  const things: Record<string, () => object> = { lampObject: () => { const all = each((p) => p.lampObject as object); return new Proxy(all[0]!, { get: (t, k) => { const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; }, set: (_, k, v) => all.every((t) => Reflect.set(t, k, v)) }); } };
  /** A question, or a list to choose from, on every screen. */
  const asked = (how: 'ask' | 'list', a: any[]): Asked => {
    const all = new Map(each((p, s) => [s, p[how](...a) as Asked] as const)); let first: Asked | undefined;
    /** The first who has answered. Whoever looks takes the question away from the others. Somebody who has left meanwhile, or whom it has never reached, has answered nothing, unless nobody else is there. */
    const said = (): Asked | undefined => { if (first) return first; const here = o.seats().filter((s) => all.has(s) && !all.get(s)!.lost); first = (here.length ? here : [...all.keys()]).map((s) => all.get(s)!).find((q) => q.done); if (first) each((p, s) => { if (all.get(s)?.done === false) p.answer(first!.value ?? ''); }); return first; };
    o.until?.(() => !!said()); // and if the game never looks, the question must not stay on the screens of the others
    return { get done(): boolean { return !!said(); }, get value() { return said()?.value ?? null; } };
  };
  /** Calls of their own kind: a cut changes the world once and every picture; the others look for the best answer, or wait for one. */
  const own: Record<string, (...a: any[]) => unknown> = {
    cut: (change: () => void) => o.seats().reduceRight<() => void>((go, s) => () => o.as(s, () => (o.part(s) as any).cut(go)), () => o.as(null, change))(),
    inFrame: (...a) => each((p) => p.inFrame(...a)).find((f) => f !== null) ?? null, maySee: (...a) => each((p) => p.maySee(...a)).some(Boolean),
    shot: (...a) => each((p) => p.shot(...a)).reduce((x, y) => (y.score > x.score ? y : x)),
    answer: (...a) => each((p) => p.answer(...a)).some(Boolean),
    ask: (...a) => asked('ask', a), list: (...a) => asked('list', a),
    /** Each has a second picture of his own, and what is done with the one that comes back is done with all. */
    inset: (...a) => {
      const all = each((p) => p.inset(...a) as Record<PropertyKey, any>); return new Proxy(all[0]!, { set: (_, k, v) => all.every((x) => Reflect.set(x, k, v)), get: (t, k) => (typeof t[k] !== 'function' ? t[k] : k === 'cut' ? (change: () => void) => all.reduceRight<() => void>((go, x) => () => x.cut(go), change)() : (...b: unknown[]) => all.map((x) => x[k](...b))[0]) });
    },
    note: (...a) => { const all = each((p) => p.note(...a) as Asked); return { get done() { return all.every((q) => q.done); } }; },
  };
  const plays = (x: unknown): boolean => o.seats().some(({ g: { player: p } }) => x === p || (!!x && (x === p.person || x === p.vehicle))), his = (who: unknown, s: Seat): unknown => (Array.isArray(who) && who.length > 0 && who.every(plays) ? s.g.player : who);
  if (o.crews) Object.assign(own, { film: (who, q) => each((p, s) => p.film(his(who, s), q))[0], helicopter: (who, q) => each((p, s) => p.helicopter(his(who, s), q))[0], trackside: (road, who, q) => each((p, s) => p.trackside(road, his(who, s), q))[0] } satisfies typeof own);
  const calls = new Map<PropertyKey, (...a: unknown[]) => unknown>();
  return new Proxy({} as T, {
    get(_, k) {
      if (typeof k === 'string' && Object.hasOwn(own, k) && typeof first()[k] === 'function') return own[k]; if (typeof k === 'string' && Object.hasOwn(things, k)) return things[k]!(); const v = first()[k]; if (typeof v !== 'function') return v;
      let fn = calls.get(k); if (!fn) calls.set(k, (fn = (...a) => each((p) => p[k](...a))[0])); return fn;
    },
    set(_, k, v) { each((p) => { p[k] = v; }); return true; },
    has: (_, k) => k in first(),
  });
}
