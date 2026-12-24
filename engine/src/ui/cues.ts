import { type Ink, romText, type Size, W } from './lettering.ts';
import { DECODER, spell } from './rom.ts';

/** A caption decoder has 32 columns; captioners kept to about 30 so that nothing touched the edge of the tube. */
export const COLUMNS = 30;
const SIZE: Size = { rom: DECODER, dx: 1.04, dy: 2 }, PITCH = 30;

/** Characters a viewer reads in a second while also watching the picture, and the shortest a caption may stand. */
const READING = 15, SHORTEST = 1.3;

/**
 * Cuts speech into pages of at most two rows, all about equally full, so that no single word is left for the last one.
 * Pages end where sentences or clauses do, if that is anywhere near.
 */
export function pages(text: string, columns = COLUMNS): string[][] {
  const words = spell(DECODER, text).split(/\s+/).filter(Boolean).flatMap((w) => (w.length <= columns ? [w] : w.match(new RegExp(`.{1,${columns}}`, 'g'))!)), n = words.length;
  if (!n) return [];
  const length = (i: number, j: number): number => { let l = j - i - 1; for (let k = i; k < j; k++) l += words[k].length; return l; };
  /** Best place to break words i..j into two rows; -1 when one row is enough, null when two are not. */
  const split = (i: number, j: number): number | null => {
    if (length(i, j) <= columns) return -1;
    let best: number | null = null, score = Infinity;
    for (let k = i + 1; k < j; k++) { const a = length(i, k), b = length(k, j); if (a > columns || b > columns) continue; const s = Math.abs(a - b) - (/[,;:.!?]$/.test(words[k - 1]) ? 7 : 0); if (s < score) { score = s; best = k; } }
    return best;
  };
  const end = (j: number): number => (j === n || /[.!?]["')]*$/.test(words[j - 1]) ? 0 : /[,;:]$/.test(words[j - 1]) ? 90 : 320), ideal = Math.min(length(0, n), columns * 1.7);
  const cost = new Array(n + 1).fill(Infinity) as number[], from = new Array(n + 1).fill(0) as number[];
  cost[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0 && length(i, j) <= columns * 2 + 1; i--) { if (split(i, j) === null) continue; const short = Math.max(0, ideal - length(i, j)), c = cost[i] + 200 + short * short + end(j); if (c < cost[j]) { cost[j] = c; from[j] = i; } }
  const out: string[][] = [];
  for (let j = n; j > 0; j = from[j]) { const i = from[j], k = split(i, j)!; out.unshift(k < 0 ? [words.slice(i, j).join(' ')] : [words.slice(i, k).join(' '), words.slice(k, j).join(' ')]); }
  return out;
}
/** Seconds a page has to stand to be read. */
export const readingTime = (rows: readonly string[]): number => Math.max(SHORTEST, rows.join(' ').length / READING + 0.5);

interface Cue { who: string | null; rows: string[][]; until: number[]; from: number }

/** What the decoder shows at any moment. People may talk over each other; two rows are the limit. */
export class Cues {
  private list: Cue[] = [];
  private t = 0;
  private spoke: { who: string | null; at: number } = { who: null, at: -Infinity };
  /** Goes up whenever the rows change. */
  version = 0;
  rows: readonly string[] = [];

  /** `seconds` is how long the voice speaks. `name` says who it is, for viewers who cannot tell. */
  add(text: string, o: { who?: string; seconds?: number; unclear?: boolean } = {}): void {
    const who = o.who ?? null, again = who !== null && this.spoke.who === who && this.t - this.spoke.at < 8;
    const rows = pages(who && o.unclear && !again ? `${who}: ${text}` : text);
    if (!rows.length) return;
    // Pages share the voice's time by their length; nobody gets less than it takes to read.
    const chars = rows.reduce((n, r) => n + r.join(' ').length, 0), until: number[] = [];
    let at = this.t;
    for (const r of rows) { const need = readingTime(r); at += o.seconds ? Math.max(need * 0.62, (o.seconds * r.join(' ').length) / chars) : need; until.push(at); }
    if (o.seconds) until[until.length - 1] = Math.max(at, this.t + o.seconds + 0.45);
    this.list = this.list.filter((c) => c.who !== who || who === null); // the same mouth: the new line replaces the old
    this.list.push({ who, rows, until, from: this.t });
    this.spoke = { who, at: until[until.length - 1] };
    this.show();
  }
  step(dt: number): void { this.t += dt; if (this.list.length) this.show(); }
  clear(): void { this.list = []; this.show(); }

  private show(): void {
    this.list = this.list.filter((c) => c.until[c.until.length - 1] > this.t);
    let rows: string[] = [];
    for (const c of this.list) rows.push(...c.rows[Math.max(0, c.until.findIndex((u) => u > this.t))]);
    rows = rows.slice(-2);
    if (rows.length !== this.rows.length || rows.some((r, i) => r !== this.rows[i])) { this.rows = rows; this.version++; }
  }
}

/** White capitals on black boxes. `bottom` is the line they stand on. */
export function paintCues(c: Ink, rows: readonly string[], bottom: number): void {
  const cell = SIZE.rom.w * SIZE.dx, top = Math.round((bottom - rows.length * PITCH) / 2) * 2, wide = Math.max(...rows.map((r) => r.length));
  rows.forEach((r, i) => {
    // The decoder writes into columns: a shorter row starts on a whole cell.
    const left = W / 2 - (wide * cell) / 2 + Math.floor((wide - r.length) / 2) * cell, y = top + i * PITCH;
    c.fillStyle = '#030303'; c.fillRect(left - cell * 0.8, y, (r.length + 1.6) * cell, PITCH);
    romText(c, SIZE, r, left, y + 2, { edge: null, fill: '#ececec' });
  });
}
/** How far the black boxes reach to either side. */
export const cueReach = (rows: readonly string[]): { from: number; to: number } => { const half = (Math.max(0, ...rows.map((r) => r.length)) / 2 + 0.8) * SIZE.rom.w * SIZE.dx; return { from: W / 2 - half, to: W / 2 + half }; };
export const cueHeight = (rows: number): number => rows * PITCH;
/** The first line inside the safe area: two rows end at 84, above the faces of people who are filmed. */
export const CUES_TOP = 24;
