/**
 * What words mean, as points: words that are used alike lie close together. "had too much to drink" shares no word with a movement called `walk_drunk`, and lies beside it all the same. One table for all English words (library/words/meanings.bin,
 * made by library/make/words/meanings.mjs), nothing else: a sentence is the mean of its words, and it takes a few microseconds.
 */
export class Meaning {
  readonly dim: number; private readonly at = new Map<string, number>(); private readonly worth: Float32Array; private readonly rows: Int8Array;
  /** `bytes`: the file, unpacked. */
  constructor(bytes: Uint8Array) {
    const b = bytes.byteOffset % 4 ? bytes.slice() : bytes, n = new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as { dim: number; pieces: string }; this.dim = head.dim;
    const l = head.pieces.split(' '); l.forEach((w, i) => this.at.set(w, i)); this.worth = new Float32Array(b.buffer, b.byteOffset + 4 + n, l.length); this.rows = new Int8Array(b.buffer, b.byteOffset + 4 + n + l.length * 4, l.length * head.dim);
  }
  /** A word is taken whole if it is in the table, and otherwise from its longest beginning on: snow, ##board, ##ing. */
  private pieces(word: string): number[] { const out: number[] = []; for (let i = 0; i < word.length; ) { let j = word.length, id: number | undefined; for (; j > i; j--) if ((id = this.at.get((i ? '##' : '') + word.slice(i, j))) !== undefined) break; if (id === undefined) return []; out.push(id); i = j; } return out; }
  /** Where a text lies: a direction of length 1. */
  of(text: string): Float32Array {
    const v = new Float32Array(this.dim); for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) for (const id of this.pieces(w)) { const k = this.worth[id]!, o = id * this.dim; for (let i = 0; i < this.dim; i++) v[i]! += this.rows[o + i]! * k; }
    let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i]! /= s; return v;
  }
}
/** How alike two of them are: 1 the same, 0 nothing to do with each other. */
export const alike = (a: Float32Array, b: Float32Array): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!; return s; };
