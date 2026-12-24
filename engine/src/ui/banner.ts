import { slab } from './captions.ts';
import type { Rect } from './corner.ts';
import { type Face, fit, type Ink, isJapanese, presence, ringText, romText, shadowText, type Size, W } from './lettering.ts';
import { DISPLAY } from './rom.ts';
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

/** Cuts a text into `n` rows, all about equally long. */
export function balanced(words: readonly string[], n: number): string[] {
  if (n <= 1 || words.length <= 1) return [words.join(' ')];
  let best: string[] = [], score = Infinity;
  for (let i = 1; i <= words.length - n + 1; i++) { const rows = [words.slice(0, i).join(' '), ...balanced(words.slice(i), n - 1)], s = Math.max(...rows.map((r) => r.length)); if (s < score) { score = s; best = rows; } }
  return best;
}
/** The ways to set a message, widest first: as the game broke it (' - ' starts a new row), then in ever more rows. */
export function settings(text: string): string[][] {
  let rows = text.split(/\s+-\s+|\n/).map((t) => t.trim()).filter(Boolean);
  const out = [rows];
  while (rows.length < 3) { // the longest row that can be broken, in two
    let long = -1; rows.forEach((r, i) => { if (/\s/.test(r) && (long < 0 || r.length > rows[long].length)) long = i; });
    if (long < 0) break;
    out.push((rows = [...rows.slice(0, long), ...balanced(rows[long].split(/\s+/), 2), ...rows.slice(long + 1)]));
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

/** Where it may stand: between the columns at the top (`from`..`to`), else beside the taller one, else below both. */
export interface Gap { from: number; to: number; top: number; beside: { from: number; to: number; top: number }; below: number }

/** Returns the place it takes, also in the dark moments of blinking: whatever has to keep clear of it stays where it is. */
export function paintBanner(c: Ink, style: Style, text: string, color: BannerColor, k: number, gap: Gap): Rect {
  const h = HANDS[style], paint = COLORS[color], jp = isJapanese(text), face: Face | null = jp ? 'gothic' : h.face, pad = h.bar ? 16 : 0, half = Math.min(W / 2 - gap.from, gap.to - W / 2) - 8 - pad, side = gap.beside, ways = settings(face === 'film' || jp ? text : text.toUpperCase());
  const rom = (dx: number): Size => ({ rom: DISPLAY, dx, dy: 2 }), measure = (t: string, size: number): number => (face ? fit(c, t, face, size, 9999, { track: 0.02, word: 0.1 }).width : [...t].length * DISPLAY.w * size), wide = (rows: readonly string[], size: number): number => Math.max(...rows.map((r) => measure(r, size)));
  c.save(); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.globalAlpha = k;
  /** The fewest rows that go into `room`, at full size or a little smaller. */
  const into = (room: number): { rows: string[]; size: number } | null => { for (const least of [h.size, h.least]) for (const rows of ways) { const s = Math.min(h.size, (h.size * room) / wide(rows, h.size)); if (s >= least) return { rows, size: s }; } return null; };
  let set = into(half * 2), y = gap.top, mid = W / 2;
  if (!set && (set = into(side.to - side.from - pad * 2 - 16))) { y = side.top; mid = (side.from + side.to) / 2; }
  if (!set) { y = gap.below; const rows = ways[ways.length - 1]; set = into(528) ?? { rows, size: (h.size * 528) / wide(rows, h.size) }; }
  const { rows, size } = set;
  const pitch = face ? size * 0.98 : 44, high = rows.length * pitch + (h.bar ? 13 : 0), w = wide(rows, size) + pad * 2, x = mid - w / 2, place: Rect = { x0: x - (h.leans ? high * 0.2 : 0), x1: x + w + (h.leans ? high * 0.2 : 0) + 6, y0: y, y1: y + high + 4 };
  if (k <= 0) { c.restore(); return place; }
  if (h.bar) {
    const bar = (dx: number, dy: number, fill: string): void => { c.fillStyle = fill; if (h.leans) slab(c, x + dx, y + dy, w, high); else c.fillRect(x + dx, y + dy, w, high); };
    bar(5, 6, '#050507'); bar(0, 0, paint.fill); if (!h.leans) { c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(x, y, w, 3); c.fillStyle = 'rgba(0,0,0,.34)'; c.fillRect(x, y + high - 4, w, 4); }
  }
  rows.forEach((r, i) => {
    if (!face) { romText(c, rom(size), r, mid, y + i * pitch, { fill: paint.letter, centre: true }); return; }
    const f = fit(c, r, face, size, 540, { min: size * 0.9, track: 0.02, word: 0.1 }), left = mid - f.width / 2, base = y + (h.bar ? 5 : 0) + (i + 0.8) * pitch;
    if (h.bar) { c.save(); c.fillStyle = paint.ink; c.translate(left, base); c.scale(f.squeeze, 1); c.fillText(r, 0, 0); c.restore(); }
    else if (jp) ringText(c, r, left, base, paint.letter, [['#0a0a0a', 11]], f.squeeze); else shadowText(c, r, left, base, paint.letter, 3, f.squeeze);
  });
  c.restore();
  return place;
}
