import type { Seat } from './seats.ts';

/** What this needs of a run: who plays, whose part that is, and to do something in somebody's name, or in nobody's. */
export interface Round<T> { seats(): readonly Seat[]; part(s: Seat): T; as<R>(s: Seat | null, fn: () => R): R; /** Each has a crew that films him: whoever says "film the players" means everybody by his own. */ crews?: boolean }
interface Asked { readonly done: boolean; readonly value?: string | null }

/**
 * Several play, each in front of a picture of his own, and the game says something to nobody in particular: `g.ui.goal('Find the car')` in build() or update(), `g.cam.glitch(0.6)`,
 * `g.cam.cut(() => g.cam.tripod([9, 3], dale))`. Then it goes to every screen and to every camera. What is asked for comes from the first one (`g.cam.position`), or from the first who
 * has an answer (`g.cam.inFrame(p)`: in anybody's picture). A question is put to all, and whoever answers first has answered for all of them. `player.ui` and `player.cam` are one player's.
 */
export function everyone<T extends object>(o: Round<T>): T {
  const each = <R>(fn: (p: any, s: Seat) => R): R[] => o.seats().map((s) => o.as(s, () => fn(o.part(s), s))), first = (): any => o.part(o.seats()[0]!);
  /** Calls of their own kind: a cut changes the world once and every picture; the others look for the best answer, or wait for one. */
  const own: Record<string, (...a: any[]) => unknown> = {
    cut: (change: () => void) => o.seats().reduceRight<() => void>((go, s) => () => o.as(s, () => (o.part(s) as any).cut(go)), () => o.as(null, change))(),
    inFrame: (...a) => each((p) => p.inFrame(...a)).find((f) => f !== null) ?? null, maySee: (...a) => each((p) => p.maySee(...a)).some(Boolean),
    shot: (...a) => each((p) => p.shot(...a)).reduce((x, y) => (y.score > x.score ? y : x)),
    answer: (...a) => each((p) => p.answer(...a)).some(Boolean),
    ask: (...a) => {
      const all = each((p) => p.ask(...a) as Asked), said = (): Asked | undefined => all.find((q) => q.done); let settled = false;
      return { get done(): boolean { const q = said(); if (q && !settled) { settled = true; if (typeof q.value === 'string') each((p, s) => { if (!all[o.seats().indexOf(s)]?.done) p.answer(q.value); }); } return !!q; }, get value() { return said()?.value ?? null; } };
    },
    note: (...a) => { const all = each((p) => p.note(...a) as Asked); return { get done() { return all.every((q) => q.done); } }; },
  };
  const plays = (x: unknown): boolean => o.seats().some(({ g: { player: p } }) => x === p || (!!x && (x === p.person || x === p.vehicle))), his = (who: unknown, s: Seat): unknown => (Array.isArray(who) && who.length > 0 && who.every(plays) ? s.g.player : who);
  if (o.crews) Object.assign(own, { film: (who, q) => each((p, s) => p.film(his(who, s), q))[0], helicopter: (who, q) => each((p, s) => p.helicopter(his(who, s), q))[0], trackside: (road, who, q) => each((p, s) => p.trackside(road, his(who, s), q))[0] } satisfies typeof own);
  const calls = new Map<PropertyKey, (...a: unknown[]) => unknown>();
  return new Proxy({} as T, {
    get(_, k) {
      if (typeof k === 'string' && Object.hasOwn(own, k) && typeof first()[k] === 'function') return own[k]; const v = first()[k]; if (typeof v !== 'function') return v;
      let fn = calls.get(k); if (!fn) calls.set(k, (fn = (...a) => each((p) => p[k](...a))[0])); return fn;
    },
    set(_, k, v) { each((p) => { p[k] = v; }); return true; },
    has: (_, k) => k in first(),
  });
}
