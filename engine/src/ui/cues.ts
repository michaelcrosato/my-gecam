import { letters, show, tongue, width as lettersIn } from '../core/tongue.ts';
import { fit, type Ink, romText, romWide, type Size, W } from './lettering.ts';
import { BUILT, DECODER, DISPLAY, spell } from './rom.ts';
import { STANDARD, type Space } from './space.ts';

/** A caption decoder has 32 columns; captioners kept to about 30 so that nothing touched the edge of the tube. */
export const COLUMNS = 30;
/** The decoder's letters; and for whoever wants them a third larger the big ones that camcorders write with. Both have two lines to a dot. */
const USUAL = { size: { rom: DECODER, dx: 1.04, dy: 2 } as Size, pitch: 30, columns: COLUMNS }, LARGE = { size: { rom: DISPLAY, dx: 1.89, dy: 2 } as Size, pitch: 40, columns: 22 };

/** How speech is set: by a caption decoder in capitals and 30 columns, or printed into a film as subtitles. */
export interface Setting { columns: number; spell(text: string): string; film?: boolean }
/** Between which edges speech stands, and how many letters go into a row there. */
export interface Spread { from: number; to: number; columns: number; /** A third larger than usual. */ large: boolean }
export const DECODED: Setting = { columns: COLUMNS, spell: (t) => spell(DECODER, t) };
/** Typeset like a title: upper and lower case, real quotation marks. */
export const PRINTED: Setting = { columns: 42, film: true, spell: (t) => t.replace(/(^|[\s([])"/g, '$1\u201c').replace(/"/g, '\u201d').replace(/(^|[\s([\u201c])'/g, '$1\u2018').replace(/'/g, '\u2019').replace(/\.\.\./g, '\u2026').replace(/\s-\s/g, ' \u2013 ') };

/** What is said, without directions for the voice: '[whisper] Sam?' is written as 'Sam?', and '[gasps]' not at all. */
export const spokenOnly = (text: string): string => text.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();

/** Characters a viewer reads in a second while also watching the picture, and the shortest a caption may stand. */
const READING = 15, SHORTEST = 1.3;

/**
 * Cuts speech into pages of at most two rows, all about equally full, so that no single word is left for the last one.
 * Pages end where sentences or clauses do, if that is anywhere near.
 */
export function pages(text: string, set: Setting = DECODED): string[][] {
  const columns = set.film && /^(?:bn|hi|mr|ne)/.test(tongue.lang) ? Math.round(set.columns * (/^bn/.test(tongue.lang) ? 0.95 /* its vowels are counted */ : 0.76)) /* a printed letter of these is a third wider than a Latin one */ : set.columns, words = tongue.words(set.spell(text)).flatMap((w) => cut(w, columns)), n = words.length, wide = words.map((w) => width(w.t));
  if (!n) return [];
  const length = (i: number, j: number): number => { let l = 0; for (let k = i; k < j; k++) l += wide[k] + (k < j - 1 && words[k].gap ? 1 : 0); return l; }, row = (i: number, j: number): string => words.slice(i, j).map((w, k) => w.t + (k < j - i - 1 ? w.gap : '')).join('');
  /** Best place to break words i..j into two rows; -1 when one row is enough, null when two are not. */
  const split = (i: number, j: number): number | null => {
    if (length(i, j) <= columns) return -1;
    let best: number | null = null, score = Infinity;
    for (let k = i + 1; k < j; k++) { const a = length(i, k), b = length(k, j); if (a > columns || b > columns) continue; const s = Math.abs(a - b) - (/[,;:.!?，、；：。！？،؛؟।]$/.test(words[k - 1].t) ? (/^(?:zh|ja)/.test(tongue.lang) ? 16 /* there one breaks at the sign first, and for equal length second */ : 7) : 0); if (s < score) { score = s; best = k; } }
    return best;
  };
  const end = (j: number): number => (j === n || /[.!?。！？؟।]["')”’」』）]*$/.test(words[j - 1].t) ? 0 : /[,;:，、；：،؛]$/.test(words[j - 1].t) ? 90 : 320), ideal = Math.min(length(0, n), columns * 1.7);
  const cost = new Array(n + 1).fill(Infinity) as number[], from = new Array(n + 1).fill(0) as number[];
  cost[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0 && length(i, j) <= columns * 2 + 1; i--) { if (split(i, j) === null) continue; const short = Math.max(0, ideal - length(i, j)), c = cost[i] + 200 + short * short + end(j); if (c < cost[j]) { cost[j] = c; from[j] = i; } }
  const out: string[][] = [];
  for (let j = n; j > 0; j = from[j]) { const i = from[j], k = split(i, j)!; out.unshift(k < 0 ? [row(i, j)] : [row(i, k), row(k, j)]); }
  return out;
}
/** How much of a row a text takes: its letters. The vowels that Bengali sets beside a consonant count as none and take half a one. */
const width = (t: string): number => lettersIn(t) + (/\p{Script=Bengali}/u.test(t) ? 0.55 * (t.match(/\p{Mc}/gu)?.length ?? 0) : 0);
/** In a Japanese phrase a row ends well behind a small word that ends one, に は が から, and badly before an ending or a letter no word begins with. */
const GOOD = /\P{Script=Hiragana}(?:[がをにはともへでの]|から|まで|より|って)$/u, BAD = /^(?:[がをにはともへでのてただねよかなわぞんしせ]|ます|まし|ませ|です|でし|ない|なかっ|なら|から|まで|って|けど|そう|よう|しか|だけ|ばかり|など)[\p{P}\p{S}]*$|^[らりるれろんっゃゅょぁぃぅぇぉー\p{P}]/u;
/** Where such a phrase is best parted, in letters from its start; 0: nowhere. */
export function seamOf(t: string, columns: number): number {
  const seg: string[] = []; for (const { segment: s, isWordLike } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(t)) if (isWordLike || !seg.length) seg.push(s); else seg[seg.length - 1] += s;
  let best = 0, least = 60, a = ''; for (let k = 1; k < seg.length; k++) { a += seg[k - 1]; if (width(a) > columns) break; const b = t.slice(a.length), s = (BAD.test(seg[k]!) ? 60 : 0) + (GOOD.test(a) ? 0 : 20) + (width(b) > columns ? 30 : 0) + Math.abs(width(a) - width(b)) / 2; if (s < least) { least = s; best = a.length; } } return best;
}
/** A word that is longer than a row, in pieces of whole letters; none begins with a full stop. */
function cut(w: { t: string; gap: '' | ' ' }, columns: number): { t: string; gap: '' | ' ' }[] {
  if (width(w.t) <= columns) return [w]; const at = /^ja/.test(tongue.lang) ? seamOf(w.t, columns) : 0; if (at) return [{ t: w.t.slice(0, at), gap: '' }, ...cut({ t: w.t.slice(at), gap: w.gap }, columns)];
  const out: { t: string; gap: '' | ' ' }[] = []; let t: string[] = [];
  for (const l of letters(w.t)) { if (t.length && width(t.join('') + l) > columns) { const last = /^\p{P}/u.test(l) && t.length > 1 ? [t.pop()!] : []; out.push({ t: t.join(''), gap: '' }); t = last; } t.push(l); } return [...out, { t: t.join(''), gap: w.gap }];
}
/** Seconds a page has to stand to be read. */
export const readingTime = (rows: readonly string[]): number => { const t = rows.join(' '); return Math.max(SHORTEST, Math.max(t.length, lettersIn(t)) / READING + 0.5); }; // a Japanese or Chinese character takes as long as two letters

interface Cue { who: string | null; /** What was said, as the game has it. */ of: string; rows: string[][]; until: number[]; from: number; /** When the voice is through with it. */ heard: number; aside: boolean }

/** What the decoder shows at any moment. People may talk over each other; two rows are the limit. */
export class Cues {
  private list: Cue[] = [];
  private t = 0;
  private spoke: { who: string | null; at: number } = { who: null, at: -Infinity };
  /** Goes up whenever the rows change. */
  version = 0;
  rows: readonly string[] = [];
  /** For each row: does the voice come from outside the picture, like a narrator's? Film sets those in italics. */
  aside: readonly boolean[] = [];
  private set: Setting;
  constructor(set: Setting = DECODED) { this.set = set; }
  /** Shorter rows from now on, where thumbs hold the edges of the picture. What is up already stays as it is. */
  set columns(n: number) { if (n !== this.set.columns) this.set = { ...this.set, columns: n }; }
  /** Larger letters from now on, or the usual ones: not every machine has the same. */
  set large(on: boolean) { if (!this.set.film) this.set = { ...this.set, spell: on ? (t) => spell(LARGE.size.rom, t) : DECODED.spell }; }

  /** The picture has another shape, in the middle of a sentence perhaps. Rows that do not fit into it are broken anew, and what is left of the voice's time is shared out among them. */
  refold(columns: number): void {
    this.columns = columns; const { t } = this;
    for (const c of this.list) {
      if (c.rows.every((page) => page.every((r) => width(r) <= columns))) continue;
      const n = Math.max(0, c.until.findIndex((u) => u > t)), left = c.until[c.until.length - 1] - t, rows = pages(tongue.joined(c.rows.slice(n).flat()), this.set), chars = rows.reduce((n, r) => n + r.join(' ').length, 0); let at = t;
      c.rows = rows; c.until = rows.map((r) => (at += Math.max(readingTime(r) * 0.62, (left * r.join(' ').length) / chars)));
    }
    this.show();
  }

  /**
   * `text` and `who` in the language of the game: here they find their lines. `seconds` is how long the voice speaks. The name says who it is, for viewers who cannot tell. Of a `noise`, `who` is where it comes from, and
   * that is written every time: whoever reads instead of hearing has nothing else to go by.
   */
  add(text: string, o: { who?: string; seconds?: number; unclear?: boolean; noise?: boolean } = {}): void {
    const who = o.who ?? null, again = who !== null && this.spoke.who === who && this.t - this.spoke.at < 8, named = !!who && (!!o.noise || (!!o.unclear && !again));
    const rows = pages(named ? `${who}: ${text}` : text, this.set);
    if (!rows.length) return;
    // Pages share the voice's time by their length; nobody gets less than it takes to read.
    const chars = rows.reduce((n, r) => n + r.join(' ').length, 0), until: number[] = [];
    let at = this.t;
    for (const r of rows) { const need = readingTime(r); at += o.seconds ? Math.max(need * 0.62, (o.seconds * r.join(' ').length) / chars) : need; until.push(at); }
    if (o.seconds) until[until.length - 1] = Math.max(at, this.t + o.seconds + 0.45);
    // In another language the words are others and the time is the same.
    const said = show('say', text), name = named ? show('who', who!) : who; let shown = { rows, until };
    if (said !== text || name !== who) { const more = pages(named ? `${name}${tongue.colon}${said}` : said, this.set), all = until[until.length - 1] - this.t, long = more.map((r) => width(r.join(' '))), sum = long.reduce((a, b) => a + b, 0); let to = this.t; if (more.length) shown = { rows: more, until: long.map((n) => (to += (all * n) / sum)) }; }
    this.list = this.list.filter((c) => c.who !== who || who === null); // the same mouth: the new line replaces the old
    this.list.push({ who, of: text, ...shown, from: this.t, heard: o.seconds ? this.t + o.seconds : shown.until.at(-1)! /* nobody speaks: it is there to be read */, aside: who === null });
    if (!o.noise) this.spoke = { who, at: until[until.length - 1] };
    this.show();
  }
  step(dt: number): void { this.t += dt; if (this.list.length) this.show(); }
  clear(): void { this.list = []; this.show(); }
  /** Somebody begins to read a letter: what has been said to the end does not stay up over its last rows. */
  yields(): void { this.list = this.list.filter((c) => c.heard > this.t); this.show(); }
  /** Whoever was saying this has been cut off, and is not written to the end either. */
  cut(text: string): void { const { length } = this.list; this.list = this.list.filter((c) => c.of !== text); if (this.list.length !== length) this.show(); }

  private show(): void {
    this.list = this.list.filter((c) => c.until[c.until.length - 1] > this.t);
    const now = this.list.flatMap((c) => c.rows[Math.max(0, c.until.findIndex((u) => u > this.t))].map((text) => ({ text, c }))).slice(-2);
    // Two people in one subtitle: a dash in front of each, as film has always done it.
    const two = !!this.set.film && now.length === 2 && now[0].c !== now[1].c, rows = now.map((r) => (two ? `\u2013 ${r.text}` : r.text));
    this.aside = now.map((r) => r.c.aside);
    if (rows.length !== this.rows.length || rows.some((r, i) => r !== this.rows[i])) { this.rows = rows; this.version++; }
  }
}

/** How many columns a row takes in this size. */
const cells = (row: string, size: Size): number => +(romWide(size, row) / (size.rom.w * size.dx)).toFixed(4);
/** White capitals on black boxes. `bottom` is the line they stand on, `mid` their middle. */
export function paintCues(c: Ink, rows: readonly string[], bottom: number, mid = W / 2, large = false): void {
  const { size, pitch } = large ? LARGE : USUAL, cell = size.rom.w * size.dx, top = Math.round((bottom - rows.length * pitch) / 2) * 2, long = rows.map((r) => cells(r, size)), wide = Math.max(...long);
  rows.forEach((r, i) => {
    // The decoder writes into columns: a shorter row starts on a whole cell.
    const left = mid - (wide * cell) / 2 + Math.floor((wide - long[i]) / 2) * cell, y = top + i * pitch;
    c.fillStyle = '#030303'; c.fillRect(left - cell * 0.8, y, (long[i] + 1.6) * cell, pitch + (i === rows.length - 1 && BUILT.test(r) ? 2 : 0)); // the feet of Bengali and Hindi letters stand on its edge otherwise
    romText(c, size, r, left, y + 2, { edge: null, fill: '#ececec' });
  });
}
/** How far the black boxes reach to either side. */
export const cueReach = (rows: readonly string[], mid = W / 2, large = false): { from: number; to: number } => { const { size } = large ? LARGE : USUAL, half = (Math.max(0, ...rows.map((r) => cells(r, size))) / 2 + 0.8) * size.rom.w * size.dx; return { from: mid - half, to: mid + half }; };
export const cueHeight = (rows: number, large = false): number => rows * (large ? LARGE : USUAL).pitch;
/** Fewest letters in a row beside something, usual and large ones: below that no sentence can be read any more, and speech goes above what is in its way. */
const FEWEST = [20, 15] as const;
/** How many letters go into the widest row, how wide one is, and how much of one the black box has on both sides together. */
const lettersOf = (film: boolean, large: boolean): { most: number; cell: number; edge: number } => { const { size, columns } = large ? LARGE : USUAL, most = film ? (large ? 32 : PRINTED.columns) : columns; return { most, cell: film ? 548 / most : size.rom.w * size.dx, edge: film ? 0 : 1.6 }; };
/** Can a sentence be read in rows between these edges? */
export const roomy = (film: boolean, from: number, to: number, large = false): boolean => { const { cell, edge } = lettersOf(film, large); return to - from >= (FEWEST[large ? 1 : 0] + edge) * cell; };
/** The widest row there can be: speech always stands clear of what is anywhere below that, so that its lines do not jump with every sentence. Between `left` and `right`, the thumbs' controls on a narrow phone, it gets shorter; and so it does in an upright picture, which has no room for the rows of a television. */
export function spreadOf(film: boolean, left = 0, right = Infinity, on: Space = STANDARD, large = false): Spread {
  const { most, cell, edge } = lettersOf(film, large), own = [on.left - 16, on.right + 16] as const;
  let lo = Math.max(left, own[0]), hi = Math.min(right, own[1]); if (!roomy(film, lo, hi, large)) [lo, hi] = own;
  const columns = Math.min(most, Math.floor((hi - lo) / cell - edge)), half = ((columns + edge) * cell) / 2, mid = Math.min(hi - half, Math.max(lo + half, on.W / 2)); return { from: mid - half, to: mid + half, columns, large }; // in the middle, or as near to it as the thumbs allow
}

/** Subtitles of a 16 mm print: small, slightly warm letters with a thin dark edge, no box. Two lines end at 455, or begin at 30 where the foot of the picture is an instrument panel. */
const TYPE = 24, THIRD = 4 / 3, /** From row to row. Devanagari and Bengali build up and down: their books set a quarter more. */ lead = (): number => (/^(?:hi|mr|ne|bn)/.test(tongue.lang) ? 30 : 25);
export const PRINT = { top: 30, bottom: 455, high: 41 } as const;
/** How much room two rows of it take. */
export const printHeight = (large = false): number => Math.round((PRINT.high + lead() - 25) * (large ? THIRD : 1)) + 4;
const measured = (c: Ink, row: string, wide: number, k: number): ReturnType<typeof fit> => fit(c, row, 'broadcast', TYPE * k, wide, { min: 20 * k, track: 0.014, word: 0.08 });
/** From where to where these rows reach, set between two edges. */
export function printReach(c: Ink, rows: readonly string[], at: { from: number; to: number }, large = false): { from: number; to: number } { c.save(); const half = Math.max(0, ...rows.map((r) => measured(c, r, at.to - at.from, large ? THIRD : 1).width)) / 2, mid = (at.from + at.to) / 2; c.restore(); return { from: mid - half, to: mid + half }; }
/** `foot` is the line the last row stands on; with `top` they hang from the top of the picture instead, that much lower than usual. */
export function paintSubtitles(c: Ink, rows: readonly string[], aside: readonly boolean[], foot: number, at: { from: number; to: number } = { from: 46, to: W - 46 }, top = false, large = false): void {
  const k = large ? THIRD : 1;
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  rows.forEach((r, i) => {
    const f = measured(c, r, at.to - at.from, k), y = top ? PRINT.top + foot + (17 + i * lead()) * k : foot - (rows.length - 1 - i) * lead() * k;
    c.save(); c.translate((at.from + at.to) / 2 - f.width / 2, y); if (aside[i]) c.transform(1, 0, -0.21, 1, 0, 0); c.scale(f.squeeze, 1);
    c.strokeStyle = 'rgba(16,11,7,.9)'; c.lineWidth = 3.4 * k; c.strokeText(r, 0, 0); c.fillStyle = '#f4ecd8'; c.fillText(r, 0, 0);
    c.restore();
  });
  c.restore();
}
