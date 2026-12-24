import { type Ink, romText, type Size, W } from './lettering.ts';
import { DECODER, spell } from './rom.ts';

/** A caption decoder has 32 columns; captioners kept to about 28 so that nothing touched the edge of the tube. */
export const COLUMNS = 28;
const SIZE: Size = { rom: DECODER, dx: 1.17, dy: 2 }, PITCH = 30;

/** Characters a viewer reads in a second while also watching the picture, and the shortest a caption may stand. */
const READING = 15, SHORTEST = 1.3;

/** Cuts speech into pages of at most two rows. Rows break where it reads best: after a comma, and about equally long. */
export function pages(text: string, columns = COLUMNS): string[][] {
  const words = spell(DECODER, text).split(/\s+/).filter(Boolean).flatMap((w) => (w.length <= columns ? [w] : w.match(new RegExp(`.{1,${columns}}`, 'g'))!)), out: string[][] = [];
  while (words.length) {
    // As many words as two rows hold...
    let n = 0, row = 0, used = 0;
    for (const w of words) { const need = used ? used + 1 + w.length : w.length; if (need <= columns) used = need; else if (row === 0) { row = 1; used = w.length; } else break; n++; }
    // ...but rather stop at the end of a sentence than carry two words of the next one along.
    if (n < words.length) for (let i = n; i > n / 2; i--) if (/[.!?]["')]*$/.test(words[i - 1])) { n = i; break; }
    const page = words.splice(0, n), whole = page.join(' ');
    if (whole.length <= columns) { out.push([whole]); continue; }
    let best = 1, score = Infinity;
    for (let i = 1; i < page.length; i++) {
      const a = page.slice(0, i).join(' ').length, b = page.slice(i).join(' ').length;
      if (a > columns || b > columns) continue;
      const s = Math.abs(a - b) - (/[,;:.!?]$/.test(page[i - 1]) ? 7 : 0);
      if (s < score) { score = s; best = i; }
    }
    out.push([page.slice(0, best).join(' '), page.slice(best).join(' ')]);
  }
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
export const cueHeight = (rows: number): number => rows * PITCH;
