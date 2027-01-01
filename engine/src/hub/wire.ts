/**
 * Numbers as letters, six bits in each: JSON carries them without a byte more. In a shared world (world.ts) everything that moves is told thirty times a second, and all of it has to fit into
 * one packet of 1,100 letters: who plays takes 28 of them on foot, somebody of the game 25, a car 40. A record is the kind of a thing, its number, and the list its `take()` gives (core/link.ts), each number as fine as anybody can
 * see it. How fine, its layout says, once and for both directions.
 */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', BACK = new Map([...ABC].map((c, i) => [c.charCodeAt(0), i]));

export class Out {
  private t = ''; private acc = 0; private n = 0;
  /** A whole number from 0 on in so many bits. What does not fit stops at the end of the scale, and what is no number is 0. */
  u(x: number, bits: number): this {
    let v = x > 0 ? Math.min(2 ** bits - 1, Math.round(x)) : 0;
    while (bits > 0) { const k = Math.min(6 - this.n, bits), rest = 2 ** (bits - k), part = Math.floor(v / rest); v -= part * rest; bits -= k; this.acc = (this.acc << k) | part; if ((this.n += k) === 6) { this.t += ABC[this.acc]; this.acc = this.n = 0; } }
    return this;
  }
  /** With a sign, in steps of `step`. */
  s(x: number, step: number, bits: number): this { return this.u(x / step + 2 ** (bits - 1), bits); }
  /** Letters somebody else has made; what stands before them is filled up to a whole one. */
  raw(t: string): this { if (this.n) this.u(0, 6 - this.n); this.t += t; return this; }
  get text(): string { return this.raw('').t; }
  /** Letters so far, the one begun included. */
  get length(): number { return this.t.length + (this.n ? 1 : 0); }
}

export class In {
  /** It ended too soon, or there were letters in it that are none: whatever was read is worth nothing. */
  broken = false;
  private t: string; private i = 0; private acc = 0; private n = 0;
  constructor(t: string) { this.t = t; }
  u(bits: number): number {
    let v = 0;
    while (bits > 0) {
      if (!this.n) { const c = this.i < this.t.length ? BACK.get(this.t.charCodeAt(this.i++)) : undefined; if (c === undefined) this.broken = true; this.acc = c ?? 0; this.n = 6; }
      const k = Math.min(this.n, bits); this.n -= k; bits -= k; v = v * 2 ** k + ((this.acc >> this.n) & (2 ** k - 1));
    }
    return v;
  }
  s(step: number, bits: number): number { return (this.u(bits) - 2 ** (bits - 1)) * step; }
  /** The next so many letters as they stand, from the beginning of one. */
  raw(letters: number): string { this.n = 0; const t = this.t.slice(this.i, (this.i += letters)); if (t.length < letters) this.broken = true; return t; }
  /** All that was written has been read. */
  get done(): boolean { return this.i >= this.t.length; }
}

/**
 * How one number travels: 's' with a sign and 'u' from 0 on, in steps; 'a' an angle in degrees, all the way round; 'q' this one and the next three are an attitude, a quaternion; 'c' counts,
 * and begins again when it is full (`since` finds the whole number).
 */
export type Field = readonly ['s' | 'u', step: number, bits: number] | readonly ['a' | 'q' | 'c', bits: number];
export type Layout = readonly Field[];
const bitsOf = (f: Field): number => (f[0] === 'q' ? 2 + 3 * f[1] : f[0] === 'a' || f[0] === 'c' ? f[1] : f[2]!);
/** Letters a list of this layout takes. */
export const lettersOf = (l: Layout): number => Math.ceil(l.reduce((n, f) => n + bitsOf(f), 0) / 6);

/** An attitude without its largest number, which follows from the other three; those are never more than the root of a half. */
function turnOut(o: Out, n: readonly number[], at: number, bits: number): void {
  const q = [0, 1, 2, 3].map((i) => n[at + i]!), l = Math.hypot(...q) || 1; let k = 0; for (let i = 1; i < 4; i++) if (Math.abs(q[i]!) > Math.abs(q[k]!)) k = i;
  const s = (q[k]! < 0 ? -1 : 1) / l, step = Math.SQRT1_2 / (2 ** (bits - 1) - 1); o.u(k, 2); for (let i = 0; i < 4; i++) if (i !== k) o.s(q[i]! * s, step, bits);
}
function turnIn(r: In, bits: number): number[] {
  const k = r.u(2), step = Math.SQRT1_2 / (2 ** (bits - 1) - 1), q = [0, 0, 0, 0]; let l = 0; for (let i = 0; i < 4; i++) if (i !== k) { q[i] = r.s(step, bits); l += q[i]! ** 2; } q[k] = Math.sqrt(Math.max(0, 1 - l)); return q;
}
export function put(o: Out, l: Layout, n: readonly number[]): Out {
  let i = 0; for (const f of l) if (f[0] === 'q') { turnOut(o, n, i, f[1]); i += 4; } else if (f[0] === 'a') { const all = 2 ** f[1], x = n[i++]!; o.u(((Math.round((x / 360) * all) % all) + all) % all, f[1]); } else if (f[0] === 'c') o.u(n[i++]! % 2 ** f[1], f[1]); else if (f[0] === 's') o.s(n[i++]!, f[1], f[2]!); else o.u(n[i++]! / f[1], f[2]!);
  return o;
}
export function get(r: In, l: Layout): number[] {
  const n: number[] = []; for (const f of l) if (f[0] === 'q') n.push(...turnIn(r, f[1])); else if (f[0] === 'a') n.push((r.u(f[1]) * 360) / 2 ** f[1]); else if (f[0] === 'c') n.push(r.u(f[1])); else if (f[0] === 's') n.push(r.s(f[1], f[2]!)); else n.push(r.u(f[2]!) * f[1]);
  return n;
}

/** A count of which only the last digits have come, near the last one that is known: never more than half a round further or back. */
export const since = (known: number, digits: number, bits: number): number => { const all = 2 ** bits, d = (((digits - known) % all) + all) % all; return known + (d < all / 2 ? d : d - all); };

/** A place in the world: a millimetre, and 33 km each way. */
const FAR: Field = ['s', 0.001, 26], HIGH: Field = ['s', 0.001, 24];
/**
 * What travels as a record, and how. The order of the numbers is that of the lists in core/link.ts. People of the game are told to 4 mm; whoever plays, and what he drives, to one.
 */
export const LAYOUT = {
  /** Player.take: place, speed, heading, pitch, lean; what he does; shots; how often he was put somewhere; how far he has turned his zoom; on which deck he stands (hub/world.ts), 0 none. */
  player: [FAR, HIGH, FAR, ['s', 0.02, 11], ['s', 0.05, 11], ['s', 0.02, 11], ['a', 12], ['s', 0.25, 10], ['s', 1 / 15, 5], ['u', 1, 6], ['c', 6], ['c', 6], ['u', 0.05, 7], ['u', 1, 7]],
  /** Person.take: place, speed, heading; where he looks, as heading and pitch; how ready his hands are; what he does; on which deck he stands. */
  person: [['s', 0.004, 24], ['s', 0.004, 22], ['s', 0.004, 24], ['s', 0.03, 10], ['s', 0.06, 9], ['s', 0.03, 10], ['a', 10], ['a', 9], ['s', 1.5, 7], ['u', 1 / 15, 4], ['u', 1, 6], ['u', 1, 7]],
  /** Car.take: place, speed, attitude (of a boat too, whose bow is six metres from its middle: with 11 bits it trembled for the others), turning; angle of the front wheels, throttle, brake, revs, gear; switches; how often it was put somewhere. */
  car: [FAR, HIGH, FAR, ['s', 0.02, 14], ['s', 0.03, 12], ['s', 0.02, 14], ['q', 15], ['s', 0.03, 9], ['s', 0.03, 9], ['s', 0.03, 9], ['s', 0.5, 8], ['u', 1 / 31, 5], ['u', 1 / 15, 4], ['u', 50, 8], ['s', 1, 5], ['u', 1, 18], ['c', 6]],
  /** Aircraft.take: the same, and faster. */
  plane: [FAR, HIGH, FAR, ['s', 0.05, 14], ['s', 0.05, 14], ['s', 0.05, 14], ['q', 11], ['s', 0.02, 9], ['s', 0.02, 9], ['s', 0.02, 9], ['s', 1, 8], ['u', 1 / 31, 5], ['u', 1 / 15, 4], ['u', 50, 7], ['s', 1, 5], ['u', 1, 11], ['c', 6]],
  /** A door's leaf, degrees. */
  door: [['u', 0.25, 10]],
  /** placeOf: a thing without a will; and whether it is to be seen. */
  thing: [['s', 0.002, 25], ['s', 0.002, 23], ['s', 0.002, 25], ['q', 10], ['u', 1, 1]],
} as const satisfies Record<string, Layout>;

/** Kind and number of a record: two letters, or five for a number that does not fit in the second. */
export const KINDS = ['player', 'person', 'vehicle', 'door', 'thing', 'mesh', 'lamp', 'plane'] as const;
export type RecordKind = (typeof KINDS)[number];
export function head(o: Out, kind: RecordKind, n: number): Out { o.raw('').u(KINDS.indexOf(kind), 4); return n < 255 ? o.u(n, 8) : o.u(255, 8).u(n, 18); }
export function headed(r: In): { kind: RecordKind | null; n: number } { r.raw(0); const kind = KINDS[r.u(4)] ?? null, n = r.u(8); return { kind, n: n < 255 ? n : r.u(18) }; }
