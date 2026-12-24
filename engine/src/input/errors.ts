/** Every misuse throws this. The message always ends with what to write instead. */
export class InputError extends Error {
  readonly fix: string;
  constructor(problem: string, fix: string) {
    super(`${problem}\n  Fix: ${fix}`);
    this.name = 'InputError';
    this.fix = fix;
  }
}

/** Closest known name, or undefined when nothing is close. Case differences count as an exact match. */
export function nearest(name: string, known: readonly string[]): string | undefined {
  const n = String(name).toLowerCase();
  let best: string | undefined;
  let bestD = Infinity;
  for (const k of known) {
    const d = distance(n, k.toLowerCase());
    if (d < bestD) { bestD = d; best = k; }
  }
  return bestD <= Math.max(1, Math.floor(n.length / 3)) ? best : undefined;
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

export const list = (names: readonly string[]): string => names.join(', ');

/** Throws unless v is a finite number inside [min, max]. */
export function needNumber(what: string, v: unknown, min: number, max: number, unit = ''): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new InputError(`${what} is ${typeof v === 'number' ? v : JSON.stringify(v)}, not a number.`, `Pass a number from ${min} to ${max}${unit}.`);
  }
  if (v < min || v > max) throw new InputError(`${what} is ${v}, outside ${min}..${max}${unit}.`, `Pass a number from ${min} to ${max}${unit}.`);
  return v;
}

export function needInt(what: string, v: unknown, min: number, max: number): number {
  needNumber(what, v, min, max);
  if (!Number.isInteger(v)) throw new InputError(`${what} is ${v}, not a whole number.`, `Pass a whole number from ${min} to ${max}.`);
  return v as number;
}
