import { fail } from './errors.ts';

const point = (o: any): string => `[${[o.x, o.y, o.z].filter((n) => typeof n === 'number').map((n) => n.toFixed(2)).join(', ')}]`;
const thing = (o: any): boolean => !!(o.isObject3D || (typeof o.position?.x === 'number' && typeof o.position?.z === 'number'));

/** Any value the way somebody wants to read it in a log: things of the world by name and place, numbers as they are, never pages of it. */
export function words(v: unknown, deep = 0): string {
  if (typeof v === 'string') return deep ? JSON.stringify(v) : v;
  if (typeof v === 'number') return Number.isInteger(v) || !Number.isFinite(v) ? String(v) : String(+v.toFixed(Math.abs(v) < 0.1 ? 5 : 3));
  if (typeof v === 'function') return `function ${v.name || ''}`.trim();
  if (v === null || typeof v !== 'object') return String(v);
  const o = v as any; let text: string;
  if (o.isVector3 || o.isVector2) text = point(o);
  else if (thing(o)) text = `${o.name || o.id || o.type || o.constructor?.name || 'something'} at ${point(o.position)}`;
  else if (o instanceof Error) text = o.message;
  else if (deep > 2) text = Array.isArray(o) ? `a list of ${o.length}` : '{ ... }';
  else if (Array.isArray(o)) text = `[${o.slice(0, 24).map((x) => words(x, deep + 1)).join(', ')}${o.length > 24 ? `, ... ${o.length} in all` : ''}]`;
  else if (o instanceof Map || o instanceof Set) text = `${o.constructor.name} ${words([...o], deep + 1)}`;
  else { const keys = Object.keys(o), name = o.constructor && o.constructor !== Object ? `${o.constructor.name.replace(/^_+/, '')} ` : ''; text = `${name}{ ${keys.slice(0, 12).map((k) => `${k}: ${words(o[k], deep + 1)}`).join(', ')}${keys.length > 12 ? ', ...' : ''} }`; }
  return deep || text.length <= 400 ? text : `${text.slice(0, 396)} ...`;
}

/** What may be kept beyond a run, copied: numbers, words, lists and simple objects; positions become { x, y, z }. Everything else is refused by name. */
export function plain(v: unknown, where: string, what: string): unknown {
  const bad = (path: string, is: string): never => fail(where, `${what}: ${path ? `"${path}"` : 'it'} is ${is}`, 'keep plain values: numbers, words, lists and simple objects, no things of the world. Of a person keep the name or the position.');
  const copy = (x: any, path: string, deep: number): unknown => {
    if (x === undefined && !path) return bad('', 'undefined');
    if (x === null || x === undefined) return null;
    if (typeof x === 'string' || typeof x === 'boolean') return x;
    if (typeof x === 'number') return Number.isFinite(x) ? x : bad(path, String(x));
    if (typeof x !== 'object') return bad(path, `a ${typeof x}`);
    if (deep > 12) return bad(path.slice(0, 40), 'nested without end');
    if (Array.isArray(x)) return x.map((y, i) => copy(y, `${path}[${i}]`, deep + 1));
    if (x.isVector3 || x.isVector2) return Object.fromEntries((x.isVector3 ? ['x', 'y', 'z'] : ['x', 'y']).map((k) => [k, copy(x[k], path ? `${path}.${k}` : k, deep + 1)]));
    const p = Object.getPrototypeOf(x); if (p !== null && p !== Object.prototype) return bad(path, `a ${x.constructor?.name?.replace(/^_+/, '') || 'thing'}${x instanceof Set || x instanceof Map ? `: [...${path || 'it'}] makes a list of it` : ''}`);
    return Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).map(([k, y]) => [k, copy(y, path ? `${path}.${k}` : k, deep + 1)]));
  };
  return copy(v, '', 0);
}
