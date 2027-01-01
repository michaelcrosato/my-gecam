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
/** What JSON can carry. A '$' in an object says that it stands for something else: a thing, a place, a map, a set, a line of words, a number JSON has no word for, 'u', nothing at all (`undefined`), or '?', something that does not travel. */
export type Plain = null | boolean | number | string | Plain[] | { [k: string]: Plain };
/**
 * A change: a new value as it is, `{ '=': value }` where it is a list or an object, or `{ '~': changes by key }` for what has changed inside. '#' is a new length, '-' the keys that are gone, '@' the rows
 * of a list by the place each of them had before, -1 for one that is new.
 */
export type Change = null | boolean | number | string | { '=': Plain } | { '~'?: { [k: string]: Change }; '#'?: number; '-'?: string[]; '@'?: number[] };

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
  /** Of which object of the game each picture of one is: whether a row of a list is the same one as before. */
  readonly from = new WeakMap<object, object>();
  private readonly names: Names; private readonly words: Words['of'] | null;
  /** What the engine has returned to the game: places with all their rooms. They do not change, and the other copies have them. */
  private readonly skip: (o: object) => boolean;
  private way: object[] = [];
  /** An object of the scene that has no name is told as the place where it is: for what is only heard or seen there. */
  private readonly places: boolean;
  constructor(names: Names, skip: (o: object) => boolean = () => false, words: Words['of'] | null = null, places = false) { this.names = names; this.skip = skip; this.words = words; this.places = places; }
  take(x: unknown): Plain | undefined { this.seen = 0; this.full = true; this.way.length = 0; return this.at(x, 0); }
  private at(x: unknown, deep: number): Plain | undefined {
    if (typeof x === 'number') return Number.isFinite(x) ? near(x) : { $: 'n', v: String(x) }; if (typeof x === 'string') { const l = this.words?.(x); return l ? { $: 'l', v: l } : x; } if (x === null || typeof x === 'boolean') return x;
    if (typeof x !== 'object' || ++this.seen > MOST) { if (typeof x === 'object') this.full = false; return undefined; }
    const v = x as any, word = this.names.of(v); if (word !== null) return { $: word }; if (v.isVector3) return { $: 'v', v: [near(v.x), near(v.y), near(v.z)] };
    if (this.places && v.isObject3D) { const p = v.getWorldPosition(new Vector3()); return { $: 'v', v: [near(p.x), near(p.y), near(p.z)] }; }
    if (deep > DEEP || this.skip(v) || this.way.includes(v)) return undefined; this.way.push(v);
    try {
      const at = (e: unknown): Plain => { if (e === undefined) return { $: 'u' }; const p = this.at(e, deep + 1); return p === undefined ? { $: '?' } : p; }; // null is a value and travels, and a slot that somebody has emptied is empty everywhere
      if (Array.isArray(v)) { const l = Array.from(v, at); this.from.set(l, v); return l; }
      // Where a key does not travel, or something in a set, nobody can say which of them is meant: the whole stays as each copy has built it, or that one would be gone there.
      if (v instanceof Map) { const l: Plain[] = []; for (const [k, e] of v) { const a = this.at(k, deep + 1); if (a === undefined) return undefined; l.push([a, at(e)]); } return { $: 'm', v: l }; }
      if (v instanceof Set) { const l: Plain[] = []; for (const e of v) { const a = e === undefined ? at(e) : this.at(e, deep + 1); if (a === undefined) return undefined; l.push(a); } return { $: 's', v: l }; }
      if (!plain(v)) return undefined; const out: { [k: string]: Plain } = {}; this.from.set(out, v);
      for (const k of Object.keys(v)) { const d = Object.getOwnPropertyDescriptor(v, k)!; if (d.get || k === '$' || d.value === undefined || typeof d.value === 'function') continue; out[k] = at(d.value); } // what is worked out from other values is worked out there as well
      return out;
    } finally { this.way.pop(); }
  }
}

const whole = (x: Plain): Change => (isObject(x) ? { '=': x } : x);
/**
 * Where each row of a list stood before, if any of them stands elsewhere now or another one has come in its place; null if they are where they were, and for a list that has been written anew from end to
 * end. A function of the game may hold one of them: when a table is sorted, that one goes to its new place on every copy, instead of being filled with what is written about another.
 */
function moved(was: readonly Plain[], now: readonly Plain[], from: WeakMap<object, object>): number[] | null {
  const row = (x: Plain | undefined): object | undefined => (isObject(x) ? from.get(x) : undefined), at = new Map<object, number>(); was.forEach((x, j) => { const o = row(x); if (o) at.set(o, j); }); if (!at.size) return null;
  const to = now.map((x, i) => { const o = row(x); return !o ? -1 : row(was[i]) === o ? i : at.get(o) ?? -1; }); return to.some((j) => j >= 0) && to.some((j, i) => (j >= 0 ? j !== i : !!row(now[i]) && !!row(was[i]))) ? to : null;
}
/** What is no longer as it was; undefined when nothing is. `from`: which objects the pictures are of (`Look.from`). */
export function changes(was: Plain | undefined, now: Plain, from: WeakMap<object, object> = new WeakMap()): Change | undefined {
  if (!isObject(now) || !isObject(was) || Array.isArray(now) !== Array.isArray(was) || '$' in now || '$' in was) return was !== undefined && JSON.stringify(was) === JSON.stringify(now) ? undefined : whole(now);
  const list = Array.isArray(now), order = list ? moved(was as unknown as Plain[], now, from) : null;
  const inner: { [k: string]: Change } = {}; let any = false; for (const k of Object.keys(now)) { const c = changes((was as any)[order ? order[Number(k)]! : k], (now as any)[k], from); if (c !== undefined) { inner[k] = c; any = true; } }
  const gone = list ? [] : Object.keys(was).filter((k) => !Object.hasOwn(now, k)), shorter = list && !order && now.length < (was as unknown as Plain[]).length; if (!any && !gone.length && !shorter && !order) return undefined;
  const c: Change = { ...(order ? { '@': order } : {}), ...(any ? { '~': inner } : {}), ...(shorter ? { '#': now.length } : {}), ...(gone.length ? { '-': gone } : {}) }; return list && !now.some(isObject) && JSON.stringify(c).length > JSON.stringify(now).length + 6 ? { '=': now } : c; // a list of numbers is often shorter as a whole
}

/** The same change in pieces of at most so many letters, one after the other: a message has an end. What cannot be divided, a new text as long as a book, stays as long as it is. */
export function parts(c: Change, most: number): Change[] {
  const size = (x: unknown): number => JSON.stringify(x).length; if (!isObject(c) || !('~' in c) || size(c) <= most) return [c]; const { '~': inner, ...first } = c as { '~': { [k: string]: Change } }, out: Change[] = []; let now: { [k: string]: Change } = {}, room = most;
  for (const [k, d] of Object.entries(inner)) for (const e of parts(d, most - k.length - 12)) { const l = size(e) + k.length + 4; if (l > room || k in now) { if (Object.keys(now).length) out.push({ '~': now }); now = {}; room = most; } now[k] = e; room -= l; }
  if (Object.keys(now).length) out.push({ '~': now }); if (Object.keys(first).length) out.unshift(first); return out; // rows first go to their places, and then they change
}
/**
 * Makes a state its copy's own, before anything is written into it. Everything in it is told under its name. So what stands there under two names gets an object for each, or one word would change both; and
 * a place that the engine keeps, where a thing stands or somebody is, gets a place of the state's own, or the word that something else is the goal now would move the thing itself. `kept`: those.
 */
export function apart(state: object, names: Pick<Names, 'of'>, kept: ReadonlySet<object>): void {
  const seen = new Set<object>([state]); let left = MOST;
  const own = (v: any, way: readonly object[]): any => {
    if (!isObject(v) || way.includes(v) || way.length > DEEP + 1 || names.of(v) !== null || left-- < 0) return v; const twice = seen.has(v); seen.add(v); if (v['isVector3']) return twice || kept.has(v) ? v['clone']() : v;
    const list = Array.isArray(v), map = v instanceof Map, set = v instanceof Set; if (!list && !map && !set && !plain(v)) return v; const mine: any = !twice ? v : list ? [...(v as unknown as unknown[])] : map ? new Map(v as any) : set ? new Set(v as any) : Object.create(Object.getPrototypeOf(v), Object.getOwnPropertyDescriptors(v)); inside(mine, [...way, v]); return mine;
  }, inside = (o: any, way: readonly object[]): void => {
    if (o instanceof Set) { const had = [...o], mine = had.map((v) => own(v, way)); if (mine.some((v, i) => v !== had[i])) { o.clear(); for (const v of mine) o.add(v); } return; }
    if (o instanceof Map) { for (const [k, v] of [...o]) { const w = own(v, way); if (w !== v) o.set(k, w); } return; }
    for (const k of Object.keys(o)) { const d = Object.getOwnPropertyDescriptor(o, k)!; if (d.get || !d.writable) continue; const w = own(d.value, way); if (w !== d.value) o[k] = w; }
  }; inside(state, [state]);
}

/** Puts a change into the state of this copy. Lists, objects, maps and places stay the ones they are, because the game holds them in its functions. */
export class Learn {
  private readonly names: Names; private readonly words: Words['get'] | null;
  constructor(names: Names, words: Words['get'] | null = null) { this.names = names; this.words = words; }
  /** What a value in a message stands for. */
  value(x: unknown): unknown { return this.made(x as Plain, undefined, 0); }
  into(state: object, c: unknown): void { if (isObject(c)) if ('=' in c) this.made(c['='] as Plain, state, 0); else this.inside(state, c, 0); }
  private inside(o: any, c: { [k: string]: any }, deep: number): void {
    if (deep > DEEP + 2) return; if (Array.isArray(o) && Array.isArray(c['@']) && c['@'].length < 1e5) { const were = [...o]; o.length = 0; for (const j of c['@']) o.push(Number.isInteger(j) && j >= 0 && j < were.length ? were[j] : undefined); }
    if (Array.isArray(o) && Number.isInteger(c['#']) && c['#'] >= 0 && c['#'] < o.length) o.length = c['#'];
    for (const k of Array.isArray(c['-']) ? c['-'] : []) if (typeof k === 'string' && Object.hasOwn(o, k)) delete o[k];
    for (const [k, d] of Object.entries(isObject(c['~']) ? c['~'] : {})) {
      if (!this.may(o, k)) continue;
      if (!isObject(d)) o[k] = d; else if ('=' in d) o[k] = this.made(d['='], o[k], deep + 1); else { if (!isObject(o[k])) o[k] = {}; this.inside(o[k], d, deep + 1); }
    }
  }
  /** Not every name may be written: another copy's page is somebody else's. */
  private may(o: any, k: string): boolean { if (/^(__proto__|constructor|prototype)$/.test(k) || (Array.isArray(o) && !/^\d{1,5}$/.test(k))) return false; const d = Object.getOwnPropertyDescriptor(o, k); return !d || (!d.get && !!d.writable && typeof d.value !== 'function'); }
  /** The value a message means. What is here already is filled anew instead of being replaced; not somebody or something of the engine's, which only stood in the state. */
  private made(x: Plain, here: any, deep: number): unknown {
    if (!isObject(x) || deep > DEEP + 2) return isObject(x) ? null : x; const sign = (x as any)['$'] as unknown;
    if (typeof sign === 'string') {
      const v = (x as any)['v']; if (sign === '?') return here ?? null; if (sign === 'u') return undefined; if (sign === 'n') return Number(v); if (sign === 'l') return this.words ? this.words(v) : here ?? null;
      if (sign === 'v') { if (!Array.isArray(v) || !v.every(Number.isFinite)) return here ?? null; return here?.isVector3 ? here.set(v[0], v[1], v[2]) : new Vector3(v[0], v[1], v[2]); }
      if (sign === 'm') { const m = here instanceof Map ? here : new Map(), were = new Map(m); m.clear(); for (const e of Array.isArray(v) ? v : []) if (Array.isArray(e)) { const k = this.made(e[0], undefined, deep + 1); m.set(k, this.made(e[1], were.get(k), deep + 1)); } return m; }
      if (sign === 's') { const s = here instanceof Set ? here : new Set(); s.clear(); for (const e of Array.isArray(v) ? v : []) s.add(this.made(e, undefined, deep + 1)); return s; }
      return this.names.get(sign) ?? null;
    }
    const o = isObject(here) && (Array.isArray(x) ? Array.isArray(here) : plain(here)) && this.names.of(here) === null ? here : Array.isArray(x) ? [] : {}; this.fill(o, x, deep); return o;
  }
  private fill(o: any, x: Plain, deep: number): void {
    if (!isObject(x)) return; if (Array.isArray(x)) { o.length = x.length; x.forEach((e, i) => { o[i] = this.made(e, o[i], deep + 1); }); return; }
    for (const k of Object.keys(o)) if (!Object.hasOwn(x, k) && this.may(o, k) && o[k] !== undefined) delete o[k]; // it is told as a whole: what is not in it is gone there
    for (const [k, e] of Object.entries(x)) if (this.may(o, k)) o[k] = this.made(e, o[k], deep + 1);
  }
}
