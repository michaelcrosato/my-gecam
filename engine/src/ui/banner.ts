import { tongue, width } from '../core/tongue.ts';
import { slab } from './captions.ts';
import { type Face, fit, type Ink, isJapanese, presence, ringText, romText, romWide, shadowText } from './lettering.ts';
import { AIR, type Rect, type Room } from './room.ts';
import { DISPLAY } from './rom.ts';
import { STANDARD, type Space } from './space.ts';
import type { Style } from './style.ts';

/** `fill` and `ink` for a bar, `letter` for lettering without one. */
export const COLORS = {
  red: { fill: '#c3201d', ink: '#f7f3ea', letter: '#ff9a88' },
  yellow: { fill: '#f4cf1d', ink: '#0a0a0c', letter: '#f6df45' },
  green: { fill: '#187a36', ink: '#f7f3ea', letter: '#8cf09a' },
  blue: { fill: '#1b3a9c', ink: '#f7f3ea', letter: '#9cc0ff' },
  white: { fill: '#efece2', ink: '#0a0a0c', letter: '#f1efe6' },
} as const;
export type BannerColor = keyof typeof COLORS;

/** Fonts by look: `null` is the machine's own lettering. `size` when there is room, `least` when there is not. */
const HANDS: Record<Style, { face: Face | null; size: number; least: number; bar?: boolean; leans?: boolean }> = {
  network: { face: 'network', size: 40, least: 31, bar: true }, station: { face: 'broadcast', size: 32, least: 26, bar: true }, race: { face: 'race', size: 30, least: 24, bar: true, leans: true },
  film: { face: 'film', size: 38, least: 29 }, tape: { face: null, size: 1.9, least: 1.55 }, evidence: { face: null, size: 1.9, least: 1.55 },
};

/** Cuts a text into `n` rows, all about equally long. How the rest of it is cut best is worked out once for each word it may begin with: tried anew each time, a title of 27 words in seven rows took two seconds. */
export function balanced(words: readonly string[], n: number): string[] {
  const known = new Map<number, { rows: string[]; widest: number }>(), cut = (from: number, n: number): { rows: string[]; widest: number } => {
    const key = from * 100 + n, had = known.get(key); if (had) return had; let best = { rows: [] as string[], widest: Infinity };
    if (n <= 1 || words.length - from <= 1) { const row = tongue.joined(words.slice(from)); best = { rows: [row], widest: width(row) }; }
    else for (let i = from + 1; i <= words.length - n + 1; i++) { const row = tongue.joined(words.slice(from, i)), wide = width(row); if (wide >= best.widest) break; const rest = cut(i, n - 1), widest = Math.max(wide, rest.widest); if (widest < best.widest) best = { rows: [row, ...rest.rows], widest }; } // the first row only gets longer
    known.set(key, best); return best;
  }; return cut(0, n).rows;
}
/** The words of a text, as `balanced` wants them. */
export const wordsOf = (text: string): string[] => tongue.words(text).map((w) => w.t);
/** The ways to set a message, widest first: as the game broke it (' - ' starts a new row), then in ever more rows. */
export function settings(text: string): string[][] {
  let rows = text.split(/\s+-\s+|\n/).map((t) => t.trim()).filter(Boolean);
  const out = [rows];
  while (rows.length < 3) { // the longest row that can be broken, in two
    let long = -1; rows.forEach((r, i) => { if (wordsOf(r).length > 1 && (long < 0 || width(r) > width(rows[long]))) long = i; });
    if (long < 0) break;
    out.push((rows = [...rows.slice(0, long), ...balanced(wordsOf(rows[long]), 2), ...rows.slice(long + 1)]));
  }
  return out;
}

export const bannerLength = (text: string): number => 2.4 + text.length * 0.06;
/** How present it is after `t` seconds: machines blink twice to be seen, film comes and goes softly. */
export function bannerPhase(style: Style, t: number, length: number): number {
  if (t < 0 || t >= length) return 0;
  if (style === 'film') return Math.round(presence(t, length, 0.4, 0.6) * 12) / 12;
  return t < 1 && (t * 2) % 1 > 0.7 ? 0 : 1;
}

/** A message as it is set, and where. The box holds it also in the dark moments of blinking: whatever has to keep clear of it stays where it is. */
export interface Placed extends Rect { rows: readonly string[]; size: number; /** Its middle, and its first line. */ mid: number; y: number }
/** The lowest line it may begin on, in a picture 480 high: across the middle, where the eyes are anyway. That of an upright picture lies lower than its share of what is free would say. */
const LOWEST = 214, lowestOn = (on: Space): number => Math.max(on.at(LOWEST), Math.min(on.H / 2 - 26, on.at(300)));

/**
 * Finds the place for a message: on the line `head` between what stands there, as large as it can; else beside or below that, at last
 * across the middle. In the fewest rows that fit. Null when there is no room for it.
 */
export function placeBanner(m: Ink, style: Style, text: string, room: Room, head: number, hard = false, on: Space = STANDARD): Placed | null {
  const lowest = lowestOn(on), centre = on.W / 2, h = HANDS[style], jp = isJapanese(text), face: Face | null = jp ? 'gothic' : h.face, pad = h.bar ? 16 : 0, ways = settings(face === 'film' || jp ? text : tongue.upper(text));
  const measure = (t: string, size: number): number => (face ? fit(m, t, face, size, 9999, { track: 0.02, word: 0.1 }).width : romWide({ rom: DISPLAY, dx: size, dy: 2 }, t)), wide = (rows: readonly string[], size: number): number => Math.max(...rows.map((r) => measure(r, size)));
  const high = (rows: number, size: number): number => rows * (face ? size * 0.98 : 44) + (h.bar ? 13 : 0), lines = [head, ...room.taken.filter((r) => !(hard && r.soft) && r.y1 + AIR > head && r.y1 + AIR <= lowest).map((r) => r.y1 + AIR).sort((a, b) => a - b)];
  m.save(); m.textBaseline = 'alphabetic'; m.textAlign = 'left';
  let found: Placed | null = null;
  search: for (const y of lines) for (const least of [h.size, h.least]) for (const rows of ways) {
    const tall = high(rows.length, h.size) + 4, lean = h.leans ? tall * 0.2 : 0, full = wide(rows, h.size), gaps = room.gaps(y, y + tall, on.left - 16, on.right + 16, { hard }), near = (g: { from: number; to: number }): number => Math.max(0, g.from - centre, centre - g.to);
    for (const g of gaps.sort((a, b) => near(a) - near(b) || b.to - b.from - (a.to - a.from))) {
      const space = Math.min(g.to - g.from, 592) - 6 - 2 * (pad + lean), size = Math.min(h.size, (h.size * space) / full); if (size < least) continue;
      const w = wide(rows, size) + pad * 2, deep = high(rows.length, size), mid = Math.min(g.to - w / 2 - lean - 6, Math.max(g.from + w / 2 + lean, centre));
      found = { rows, size, mid, y, x0: mid - w / 2 - lean, x1: mid + w / 2 + lean + 6, y0: y, y1: y + deep + 4 }; break search;
    }
  }
  // Under thumbs there is no place left then: it waits rather than cover something.
  if (!found && hard && !room.taken.some((r) => r.what === 'thumb')) { const rows = ways[ways.length - 1], size = Math.min(h.size, (h.size * Math.min(528, on.right - on.left - 32)) / wide(rows, h.size)), w = wide(rows, size) + pad * 2; found = { rows, size, mid: centre, y: lowest, x0: centre - w / 2, x1: centre + w / 2 + 6, y0: lowest, y1: lowest + high(rows.length, size) + 4 }; }
  m.restore();
  return found;
}
/** Draws it, `k` of the way there. */
export function paintBanner(c: Ink, style: Style, color: BannerColor, k: number, { rows, size, mid, y, x0, x1 }: Placed): void {
  if (k <= 0) return;
  const h = HANDS[style], paint = COLORS[color], jp = rows.some(isJapanese), face: Face | null = jp ? 'gothic' : h.face, pitch = face ? size * 0.98 : 44, high = rows.length * pitch + (h.bar ? 13 : 0), lean = h.leans ? (high + 4) * 0.2 : 0, x = x0 + lean, w = x1 - 6 - lean - x;
  c.save(); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.globalAlpha = k;
  if (h.bar) {
    const bar = (dx: number, dy: number, fill: string): void => { c.fillStyle = fill; if (h.leans) slab(c, x + dx, y + dy, w, high); else c.fillRect(x + dx, y + dy, w, high); };
    bar(5, 6, '#050507'); bar(0, 0, paint.fill); if (!h.leans) { c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(x, y, w, 3); c.fillStyle = 'rgba(0,0,0,.34)'; c.fillRect(x, y + high - 4, w, 4); }
  }
  rows.forEach((r, i) => {
    if (!face) { romText(c, { rom: DISPLAY, dx: size, dy: 2 }, r, mid, y + i * pitch, { fill: paint.letter, centre: true }); return; }
    const f = fit(c, r, face, size, 592, { min: size * 0.9, track: 0.02, word: 0.1 }), left = mid - f.width / 2 + (h.leans ? lean * (1 - (2 * (i + 0.5)) / rows.length) * 0.8 : 0), base = y + (h.bar ? 5 : 0) + (i + 0.8) * pitch;
    if (h.bar) { c.save(); c.fillStyle = paint.ink; c.translate(left, base); c.scale(f.squeeze, 1); c.fillText(r, 0, 0); c.restore(); }
    else if (jp) ringText(c, r, left, base, paint.letter, [['#0a0a0a', 11]], f.squeeze); else shadowText(c, r, left, base, paint.letter, 3, f.squeeze);
  });
  c.restore();
}
