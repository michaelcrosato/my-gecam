/**
 * What a game keeps in its state, for the copies on which its rules do not run: gauges, drawings and prompts are functions of the game and read it there. The copy that decides looks through it a few
 * times a second and says what has changed. Plain things travel: numbers, words, switches, lists, maps, sets and objects of those, places (Vector3), and whatever has a number on all copies, by
 * that number. Everything else, functions, sequences, what the engine has made for the game, is there on every copy already, and stays as it is there.
 */
import { Vector3 } from 'three/webgpu';

/** Things by a short word that means the same on every copy: 'p3'. */
export interface Names { /** Null: only this copy knows it. */ of(thing: object): string | null; /** Undefined: there is none. */ get(word: string): unknown }
/** Sentences by the line they are and what stands in its blanks: whoever sits at the other copy may read them in another language. */
export interface Words { /** Null: it is no line, and travels as it is. */ of(text: string): Plain | null; get(line: unknown): string }
/** What JSON can carry. A '$' in an object says that it stands for something else: a thing, a place, a map, a set, a line of words, a number JSON has no word for, or '?', something that does not travel. */
export type Plain = null | boolean | number | string | Plain[] | { [k: string]: Plain };
/** A change: a new value as it is, `{ '=': value }` where it is a list or an object, or `{ '~': changes by key }` for what has changed inside. '#' is a new length, '-' the keys that are gone. */
export type Change = null | boolean | number | string | { '=': Plain } | { '~'?: { [k: string]: Change }; '#'?: number; '-'?: string[] };

/** So many objects are looked into, and so deep: a state that holds more than that holds a world. */
const MOST = 3000, DEEP = 7;
const isObject = (x: unknown): x is { [k: string]: any } => typeof x === 'object' && x !== null;
const plain = (o: object): boolean => { const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; };
/** Two copies need not agree in the last digit, and a message is shorter without it. */
const near = (x: number): number => (Number.isInteger(x) ? x : Number(x.toFixed(Math.abs(x) < 10 ? 3 : 2)));

/** A picture of a state as plain data. Undefined for what does not travel. */
export class Look {
  /** Objects it has seen the last time, and whether those were all there are. */
  seen = 0; full = true;
  private readonly names: Names; private readonly words: Words['of'] | null;
  /** What the engine has returned to the game: places with all their rooms. They do not change, and the other copies have them. */
  private readonly skip: (o: object) => boolean;
  private way: object[] = [];
  constructor(names: Names, skip: (o: object) => boolean = () => false, words: Words['of'] | null = null) { this.names = names; this.skip = skip; this.words = words; }
  take(x: unknown): Plain | undefined { this.seen = 0; this.full = true; this.way.length = 0; return this.at(x, 0); }
  private at(x: unknown, deep: number): Plain | undefined {
    if (typeof x === 'number') return Number.isFinite(x) ? near(x) : { $: 'n', v: String(x) }; if (typeof x === 'string') { const l = this.words?.(x); return l ? { $: 'l', v: l } : x; } if (x === null || typeof x === 'boolean') return x;
    if (typeof x !== 'object' || ++this.seen > MOST) { if (typeof x === 'object') this.full = false; return undefined; }
    const v = x as any, word = this.names.of(v); if (word !== null) return { $: word }; if (v.isVector3) return { $: 'v', v: [near(v.x), near(v.y), near(v.z)] };
    if (deep > DEEP || this.skip(v) || this.way.includes(v)) return undefined; this.way.push(v);
    try {
      const at = (e: unknown): Plain => { const p = this.at(e, deep + 1); return p === undefined ? { $: '?' } : p; }; if (Array.isArray(v)) return v.map(at); // null is a value and travels
      if (v instanceof Map) { const l: Plain[] = []; for (const [k, e] of v) { const a = this.at(k, deep + 1), b = this.at(e, deep + 1); if (a === undefined || b === undefined) return undefined; l.push([a, b]); } return { $: 'm', v: l }; }
      if (v instanceof Set) { const l: Plain[] = []; for (const e of v) { const a = this.at(e, deep + 1); if (a === undefined) return undefined; l.push(a); } return { $: 's', v: l }; }
      if (!plain(v)) return undefined; const out: { [k: string]: Plain } = {};
      for (const k of Object.keys(v)) { const d = Object.getOwnPropertyDescriptor(v, k)!; if (d.get || k === '$' || d.value === undefined || typeof d.value === 'function') continue; out[k] = at(d.value); } // what is worked out from other values is worked out there as well
      return out;
    } finally { this.way.pop(); }
  }
}

const whole = (x: Plain): Change => (isObject(x) ? { '=': x } : x);
/** What is no longer as it was; undefined when nothing is. */
export function changes(was: Plain | undefined, now: Plain): Change | undefined {
  if (!isObject(now) || !isObject(was) || Array.isArray(now) !== Array.isArray(was) || '$' in now || '$' in was) return was !== undefined && JSON.stringify(was) === JSON.stringify(now) ? undefined : whole(now);
  const inner: { [k: string]: Change } = {}; let any = false; for (const k of Object.keys(now)) { const c = changes((was as any)[k], (now as any)[k]); if (c !== undefined) { inner[k] = c; any = true; } }
  const list = Array.isArray(now), gone = list ? [] : Object.keys(was).filter((k) => !Object.hasOwn(now, k)), shorter = list && now.length < (was as unknown as Plain[]).length; if (!any && !gone.length && !shorter) return undefined;
  const c: Change = { ...(any ? { '~': inner } : {}), ...(shorter ? { '#': now.length } : {}), ...(gone.length ? { '-': gone } : {}) }; return list && !now.some(isObject) && JSON.stringify(c).length > JSON.stringify(now).length + 6 ? { '=': now } : c; // a list of numbers is often shorter as a whole
}

/** Puts a change into the state of this copy. Lists, objects, maps and places stay the ones they are, because the game holds them in its functions. */
export class Learn {
  private readonly names: Names; private readonly words: Words['get'] | null;
  constructor(names: Names, words: Words['get'] | null = null) { this.names = names; this.words = words; }
  /** What a value in a message stands for. */
  value(x: unknown): unknown { return this.made(x as Plain, undefined, 0); }
  into(state: object, c: unknown): void { if (isObject(c) && !('=' in c)) this.inside(state, c, 0); else if (isObject(c)) this.fill(state, c['='] as Plain, 0); }
  private inside(o: any, c: { [k: string]: any }, deep: number): void {
    if (deep > DEEP + 2) return; if (Array.isArray(o) && Number.isInteger(c['#']) && c['#'] >= 0 && c['#'] < o.length) o.length = c['#'];
    for (const k of Array.isArray(c['-']) ? c['-'] : []) if (typeof k === 'string' && Object.hasOwn(o, k)) delete o[k];
    for (const [k, d] of Object.entries(isObject(c['~']) ? c['~'] : {})) {
      if (!this.may(o, k)) continue;
      if (!isObject(d)) o[k] = d; else if ('=' in d) o[k] = this.made(d['='], o[k], deep + 1); else { if (!isObject(o[k])) o[k] = {}; this.inside(o[k], d, deep + 1); }
    }
  }
  /** Not every name may be written: another copy's page is somebody else's. */
  private may(o: any, k: string): boolean { if (/^(__proto__|constructor|prototype)$/.test(k) || (Array.isArray(o) && !/^\d{1,5}$/.test(k))) return false; const d = Object.getOwnPropertyDescriptor(o, k); return !d || (!d.get && !!d.writable && typeof d.value !== 'function'); }
  /** The value a message means. What is here already is filled anew instead of being replaced. */
  private made(x: Plain, here: any, deep: number): unknown {
    if (!isObject(x) || deep > DEEP + 2) return isObject(x) ? null : x; const sign = (x as any)['$'] as unknown;
    if (typeof sign === 'string') {
      const v = (x as any)['v']; if (sign === '?') return here ?? null; if (sign === 'n') return Number(v); if (sign === 'l') return this.words ? this.words(v) : here ?? null;
      if (sign === 'v') { if (!Array.isArray(v) || !v.every(Number.isFinite)) return here ?? null; return here?.isVector3 ? here.set(v[0], v[1], v[2]) : new Vector3(v[0], v[1], v[2]); }
      if (sign === 'm') { const m = here instanceof Map ? here : new Map(); m.clear(); for (const e of Array.isArray(v) ? v : []) if (Array.isArray(e)) m.set(this.made(e[0], undefined, deep + 1), this.made(e[1], undefined, deep + 1)); return m; }
      if (sign === 's') { const s = here instanceof Set ? here : new Set(); s.clear(); for (const e of Array.isArray(v) ? v : []) s.add(this.made(e, undefined, deep + 1)); return s; }
      return this.names.get(sign) ?? null;
    }
    const o = isObject(here) && Array.isArray(here) === Array.isArray(x) && !(here as any).isVector3 ? here : Array.isArray(x) ? [] : {}; this.fill(o, x, deep); return o;
  }
  private fill(o: any, x: Plain, deep: number): void {
    if (!isObject(x)) return; if (Array.isArray(x)) { o.length = x.length; x.forEach((e, i) => { o[i] = this.made(e, o[i], deep + 1); }); return; }
    for (const [k, e] of Object.entries(x)) if (this.may(o, k)) o[k] = this.made(e, o[k], deep + 1);
  }
}
