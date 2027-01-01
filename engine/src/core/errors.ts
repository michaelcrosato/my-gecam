/** Every mistake a game can make ends here: what went wrong, and what to type instead. */
export class GecamError extends Error {
  readonly fix: string;
  constructor(where: string, problem: string, fix: string) {
    super(`${where}: ${problem}\n  Fix: ${fix}`);
    this.name = 'GecamError';
    this.fix = fix;
  }
}

export function fail(where: string, problem: string, fix: string): never {
  throw new GecamError(where, problem, fix);
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

/** The closest known names to a misspelt one, best first. */
export function nearest(word: string, known: Iterable<string>, max = 5): string[] {
  const w = word.toLowerCase();
  const parts = w.split(/[^a-z0-9]+/).filter((p) => p.length > 2);
  return [...known]
    .map((k) => {
      const l = k.toLowerCase();
      const hit = l.includes(w) || w.includes(l) ? -3 : parts.some((p) => l.includes(p)) ? -1.5 : 0;
      return { k, s: distance(w, l) / Math.max(w.length, l.length) + hit };
    })
    .filter((x) => x.s < 0.55)
    .sort((a, b) => a.s - b.s)
    .slice(0, max)
    .map((x) => x.k);
}

/** Looks a name up in a table, or fails with the closest names. */
export function choose<T>(where: string, kind: string, name: string, table: Record<string, T>, more = ''): T {
  if (Object.prototype.hasOwnProperty.call(table, name)) return table[name];
  const all = Object.keys(table), near = nearest(String(name), all), w = String(name).toLowerCase(), slip = near.some((n) => n.toLowerCase().includes(w) || distance(w, n.toLowerCase()) <= (w.length < 6 ? 1 : 2)); // for another word altogether, 'shut' where 'close' is meant, the nearest letters help nobody: then all there are, if they are few
  fail(where, `there is no ${kind} called "${name}"`, `${near.length ? `did you mean ${near.map((n) => `"${n}"`).join(' or ')}?${slip || all.length > 40 ? '' : ` There are: ${all.join(', ')}.`}` : `use one of: ${all.slice(0, 40).join(', ')}${all.length > 40 ? ', ...' : ''}.`}${more ? ' ' + more : ''}`);
}

/**
 * Checks an options object against a short description and fills in defaults:
 *   options('people.add', o, { at: 'point', facing: 'number|point?', speed: ['number', 1.4], mood: ['calm|scared|angry', 'calm'] })
 * Types: number, positive, integer, string, boolean, function, object, array, color, point ([x,z] or [x,y,z]), any.
 * Lower-case words that are not types are literal choices. A trailing ? means optional. [type, default] fills a default.
 */
export type Rule = string | [string, unknown];
const TYPES: Record<string, (v: any) => boolean> = {
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  positive: (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
  integer: (v) => Number.isInteger(v),
  string: (v) => typeof v === 'string',
  boolean: (v) => typeof v === 'boolean',
  function: (v) => typeof v === 'function',
  object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  array: Array.isArray,
  color: (v) => typeof v === 'string' || (typeof v === 'number' && v >= 0),
  point: (v) => isThing(v) || (Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every((n) => typeof n === 'number' && Number.isFinite(n))) || (typeof v === 'object' && v !== null && 'x' in v && 'z' in v),
  any: () => true,
};
const SAY: Record<string, string> = { point: '[x, z] or [x, y, z] in metres', color: 'a colour such as "#a03020"', positive: 'a number above 0', integer: 'a whole number' };

/** Something of three.js: as a place it stands for where it is now, in the world. */
const isThing = (v: unknown): v is { matrixWorld: object; position: { clone(): { setFromMatrixPosition(m: object): unknown } }; updateWorldMatrix(up: boolean, down: boolean): void } => (v as { isObject3D?: boolean } | null)?.isObject3D === true;
const whereIs = (v: unknown): unknown => { if (!isThing(v)) return v; v.updateWorldMatrix(true, false); return v.position.clone().setFromMatrixPosition(v.matrixWorld); };
export function options<T extends object>(where: string, input: T | undefined, rules: Record<string, Rule>): any {
  if (input !== undefined && !TYPES.object(input)) fail(where, `options must be an object, got ${describe(input)}`, `write ${where}(..., { ${Object.keys(rules).slice(0, 3).join(', ')} }).`);
  const src = (input ?? {}) as Record<string, unknown>, out: Record<string, unknown> = {};
  if ((src['position'] as { isVector3?: boolean } | undefined)?.isVector3 && !('position' in rules) && Object.getPrototypeOf(src) !== Object.prototype /* { position: ... } is only a word it does not know */) fail(where, 'got somebody or something where its options belong', `write them in braces, ${where.replace(/^person\./, 'joe.')}({ ${Object.keys(rules)[0]}: ... }). Options are: ${Object.keys(rules).join(', ')}.`); // joe.fight(june)
  for (const k in src) {
    if (!(k in rules)) {
      const near = nearest(k, Object.keys(rules), 2);
      fail(where, `unknown option "${k}"`, near.length ? `did you mean "${near.join('" or "')}"?` : `options are: ${Object.keys(rules).join(', ')}.`);
    }
  }
  for (const k in rules) {
    const r = rules[k], spec = Array.isArray(r) ? r[0] : r, opt = Array.isArray(r) || spec.endsWith('?');
    const v = src[k];
    if (v === undefined) {
      if (!opt) fail(where, `"${k}" is missing`, `add ${k}: ${example(spec)}.`);
      if (Array.isArray(r)) out[k] = r[1];
      continue;
    }
    const kinds = spec.replace(/\?$/, '').split('|');
    if (!kinds.some((t) => (TYPES[t] ? TYPES[t](v) : v === t))) {
      const literal = kinds.filter((t) => !TYPES[t]);
      const near = typeof v === 'string' && literal.length ? nearest(v, literal, 1)[0] : undefined;
      fail(where, `"${k}" is ${describe(v)}`, near ? `did you mean ${k}: "${near}"? Choices: ${literal.join(', ')}.` : `${k} must be ${kinds.map((t) => (TYPES[t] ? SAY[t] ?? `a ${t}` : `"${t}"`)).join(' or ')}.`);
    }
    out[k] = kinds.includes('point') && !kinds.some((t) => t !== 'point' && TYPES[t]?.(v)) ? whereIs(v) : v; // where a thing itself may be given, to be followed, it stays the thing
  }
  return out;
}
function describe(v: unknown): string {
  if (typeof v === 'number') return Number.isNaN(v) ? 'NaN (a calculation went wrong before this call)' : String(v);
  if (typeof v === 'string') return `"${v}"`;
  if (Array.isArray(v)) return v.some((n) => typeof n === 'number' && !Number.isFinite(n)) ? `[${v.join(', ')}], which holds a broken number` : v.length > 6 ? `an array of ${v.length}` : `[${v.map((x) => (x === undefined ? 'undefined' : typeof x === 'object' && x !== null ? (Array.isArray(x) ? '[...]' : 'an object') : JSON.stringify(x))).join(', ')}]`;
  return v === null ? 'null' : `a ${typeof v}`;
}
function example(spec: string): string {
  const t = spec.replace(/\?$/, '').split('|')[0];
  return ({ point: '[0, 0]', number: '1', positive: '1', integer: '1', string: '"..."', boolean: 'true', color: '"#ffffff"', function: '() => {}', object: '{}', array: '[]' } as Record<string, string>)[t] ?? `"${t}"`;
}
