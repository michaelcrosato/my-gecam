import { choose, fail } from '../../core/errors.ts';

/** What anything is asked for just to see what it is, and names that are none: `rooms[roomAt(p)]` outdoors. */
const PROBE = /^(is[A-Z]|then$|toJSON$|constructor$|length$|[xyz]$|at$|position$|object$|children$|parent$|nodeType$|null$|undefined$|$)/;
/**
 * A table of names that says what it has when it is asked for something else. A missing spot would otherwise pass for "no place given" and put people at [0, 0], or end
 * as "Cannot read properties of undefined". Whether there is one: `'window3' in house.spots`.
 */
export function named<T>(where: string, kind: string, table: Record<string, T>): Record<string, T> {
  return new Proxy(table, { get: (t, k) => (typeof k === 'symbol' || k in t || PROBE.test(k) ? (t as any)[k] : choose(where, kind, k, t, `Whether there is one: '${k}' in ${/spot/.test(kind) ? 'spots' : `${kind}s`}. All on a plan: ./gecam look ${where.replace('place.', '').split(' ')[0]}`)) });
}
/** The same for a list: closets, windows, hiding places. `say` tells them apart. */
export function listed<T>(where: string, kind: string, list: readonly T[], say: (t: T) => string, none = ''): T[] {
  return new Proxy(list as T[], { get: (t, k) => {
    if (typeof k === 'string' && /^\d+$/.test(k) && +k >= t.length) fail(where, `there is no ${kind} ${k}`, t.length ? `there ${t.length > 1 ? `are ${t.map((q, i) => `${i} ${say(q)}`).join(', ')}` : `is only 0, ${say(t[0])}`}.` : `there is none here at all${none}: ask for its \`length\` first.`);
    return (t as any)[k];
  } });
}
