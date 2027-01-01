import { show, tongue } from '../core/tongue.ts';
import { fit, type Ink, type Paint, ringText, romText, romWide, type Size, WHITE } from './lettering.ts';
import { DISPLAY } from './rom.ts';

/** What the ends of a bar stand for, 0 and 1 by themselves. With 0 between them, or a third number in the middle, the bar has two sides. */
export type Range = readonly [low: number, high: number] | readonly [low: number, middle: number, high: number];
export interface GaugeSpec { id: string; read: () => string | number | null | undefined; /** In the player's language already. */ label?: string; bar?: boolean; range?: Range; warn?: (v: number) => boolean; /** A jump by this much shows beside it for a moment; below 0 where less is better. */ flash?: number; /** The side it prefers. */ side?: 'left' | 'right' }
/** What a gauge shows right now. `share` is 0..1 along a bar, null when it is words; `mid` where a bar with two sides is marked, else null; `jump` stands beside it: "+8%". */
export interface Reading { text: string; share: number | null; mid: number | null; hot: boolean; mute: boolean; jump?: Jump | null }
export interface Jump { text: string; good: boolean }
export const MOST = 3;
const SIZE: Size = { rom: DISPLAY, dx: 1.6, dy: 2 }, CELLS = 5;
/** Steps of a bar: five to each block, one dot of the character generator each, so that slow changes show as well. */
const DOTS = 25;
export const GAUGE_PITCH = 42;
/** Readings every camera of the time had a little picture for. */
const PICTURE: Record<string, 'battery' | 'tape'> = { battery: 'battery', light: 'battery', torch: 'battery', lamp: 'battery', tape: 'tape' };

/** Steps the pointer of a bar with two sides goes in: finer than anybody sees, and still not redrawn for every breath of a number. */
const STEPS = 48;
/** What is wrong with a range, or null. */
export const badRange = (r: readonly unknown[]): string | null => (r.length !== 2 && r.length !== 3 ? `it has ${r.length} numbers` : !r.every((x) => typeof x === 'number' && Number.isFinite(x)) ? `it is [${r.join(', ')}]` : r.some((x, i) => i > 0 && (x as number) <= (r[i - 1] as number)) ? `[${r.join(', ')}] does not rise` : null);
/** What a gauge says right now, as text that only changes when the display would, words in the player's language. With nothing to say ('' or null) it is `mute`: not even its label is shown. */
export function reading(g: GaugeSpec, v: string | number | null | undefined): Reading {
  if (v === null || v === undefined || v === '') return { text: '', share: null, mid: null, hot: false, mute: true };
  const n = typeof v === 'number' ? v : parseFloat(v), bar = typeof v === 'number' && (!!g.range || (g.bar ?? PICTURE[g.id] === 'battery')), lo = g.range?.[0] ?? 0, hi = g.range?.[g.range.length - 1] ?? 1, along = Math.min(1, Math.max(0, (n - lo) / (hi - lo)));
  const mid = !bar || !g.range ? null : g.range.length === 3 ? (g.range[1] - lo) / (hi - lo) : lo < 0 && hi > 0 ? -lo / (hi - lo) : null;
  const share = !bar ? null : mid !== null ? Math.round(along * STEPS) / STEPS : Math.max(0, Math.ceil(along * DOTS - 1e-6)) / DOTS;
  const text = share !== null ? '' : typeof v === 'string' ? show('gauge', v) : PICTURE[g.id] === 'tape' && g.label === undefined ? `${Math.ceil(n)}MIN` : Number.isInteger(n) || Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(1);
  return { text: ofCamera(g) ? text : tongue.digits(text) /* what the camera itself counts stays in its own */, share, mid, hot: !!g.warn && Number.isFinite(n) && g.warn(n), mute: false };
}

/** How long a jump stays up, and how long a value may take for one. */
const STAY = 2, WITHIN = 0.3;
/** Looks out for jumps of one value. Give it every new reading; `text` is what stands beside it now, or null. */
export class Jumps {
  private from = NaN;
  private at = 0;
  private sum = 0;
  private until = -1;
  now(g: GaugeSpec, v: string | number | null | undefined, t: number): Jump | null {
    const least = Math.abs(g.flash ?? 0), m = typeof v === 'string' ? /(-?\d+(?:\.\d+)?)\s*([%\u00b0$\u20ac]|[a-z]{1,4}(?![a-z]))?/i.exec(v) : null, n = typeof v === 'number' ? v : m ? +m[1] : NaN; if (!least) return null;
    if (!Number.isFinite(n)) { this.from = NaN; this.until = -1; return null; } // gone, or words: what comes next is a beginning
    const d = n - this.from; if (Number.isNaN(d)) { this.from = n; this.at = t; } else if (Math.abs(d) >= least - 1e-9) { this.sum = t < this.until ? this.sum + d : d; this.until = t + STAY; this.from = n; this.at = t; } else if (t - this.at > WITHIN) { this.from = n; this.at = t; } // whatever moves slowly is followed
    const share = typeof v === 'number' && !g.range && (g.bar ?? PICTURE[g.id] === 'battery'), a = Math.abs(this.sum) * (share ? 100 : 1), text = share || a >= 10 || Number.isInteger(a) ? String(Math.round(a)) : a.toFixed(1);
    return t < this.until && +text > 0 ? { text: `${this.sum > 0 ? '+' : '-'}${tongue.digits(text)}${share ? '%' : !m?.[2] ? '' : /[a-z]/i.test(m[2]) ? ` ${m[2]}` : m[2]}`, good: this.sum > 0 === g.flash! > 0 } : null;
  }
}
export const JUMP = { good: '#ffe14a', bad: '#ff5a45' } as const;

/** Five blocks as a character generator makes them; the last one fills dot by dot. */
function blocks(c: Ink, x: number, y: number, share: number): void {
  const y0 = 2 * Math.round(y / 2) + 4;
  for (let i = 0; i < CELLS; i++) {
    const at = x + i * SIZE.rom.w * SIZE.dx + 1.6, k = Math.min(5, Math.max(0, Math.round(share * DOTS) - i * 5)) * 1.6;
    c.fillStyle = '#050505'; c.fillRect(at - 1.6, y0 - 2, 17.6, 32); c.fillStyle = WHITE as string; c.fillRect(at, y0, 14.4, 28); if (k < 8) { c.fillStyle = '#050505'; c.fillRect(at + 3.2 + k, y0 + 4, 8 - k, 20); }
  }
}
function battery(c: Ink, x: number, y: number, share: number): number {
  const w = 46, h = 20, fill = WHITE as string;
  c.fillStyle = '#050505'; c.fillRect(x - 2, y - 2, w + 4, h + 4); c.fillRect(x + w, y + 3, 7, h - 6);
  c.fillStyle = fill; c.fillRect(x, y, w, h); c.fillRect(x + w, y + 6, 4, h - 12);
  c.fillStyle = '#050505'; c.fillRect(x + 3, y + 4, w - 6, h - 8);
  c.fillStyle = fill;
  for (let i = 0; i < CELLS; i++) { const k = Math.min(1, Math.max(0, share * CELLS - i)); if (k > 0) c.fillRect(x + 5 + i * 7.4, y + 6, 5.6 * k, h - 12); }
  return w + 8;
}
function cassette(c: Ink, x: number, y: number): number {
  const w = 40, h = 24, fill = WHITE as string;
  c.fillStyle = '#050505'; c.fillRect(x - 2, y - 2, w + 4, h + 4);
  c.fillStyle = fill; c.fillRect(x, y, w, h);
  c.fillStyle = '#050505'; c.fillRect(x + 3, y + 4, w - 6, h - 8);
  c.fillStyle = fill;
  for (const k of [12, 28]) { c.beginPath(); c.arc(x + k, y + h / 2, 5.4, 0, 7); c.fill(); }
  c.fillRect(x + 12, y + h / 2 + 2, 16, 3);
  return w + 8;
}

/** The two sides of a bar, each in its own shade, the mark between them and the pointer. `cy` is the middle line. */
export function twoSides(c: Ink, r: Reading, x: number, cy: number, w: number, h: number, shades: readonly [low: string, high: string, mark: string]): void {
  const m = Math.round(x + w * r.mid!), at = Math.round(x + w * r.share!), block = (x0: number, y0: number, wide: number, high: number, fill: string, edge: number): void => { c.fillStyle = '#050505'; c.fillRect(x0 - edge, y0 - edge, wide + edge * 2, high + edge * 2); c.fillStyle = fill; c.fillRect(x0, y0, wide, high); };
  c.fillStyle = '#050505'; c.fillRect(x - 3, cy - h / 2 - 3, w + 6, h + 6); c.fillStyle = shades[0]; c.fillRect(x, cy - h / 2, m - x, h); c.fillStyle = shades[1]; c.fillRect(m, cy - h / 2, x + w - m, h);
  c.fillStyle = '#050505'; c.fillRect(m - 3.5, cy - h / 2 - 7, 7, h + 14); c.fillStyle = shades[2]; c.fillRect(m - 1.5, cy - h / 2 - 5, 3, h + 10);
  block(Math.min(x + w - 6, Math.max(x - 2, at - 4)), cy - h / 2 - 7, 8, h + 14, WHITE as string, 3);
}

const TWO = 134;
/** One reading per row, in the camera's own display. Returns its width; without ink it only measures. What is longer than `most` is set in narrower letters: a list of three things on a phone held upright. */
export function paintGauge(c: Ink | null, g: GaugeSpec, r: Reading, x: number, y: number, right: boolean, fill: Paint, most = Infinity): number {
  const cell = SIZE.rom.w * SIZE.dx, kind = PICTURE[g.id], two = r.mid !== null, label = g.label ?? (kind ? '' : show('gauge_label', g.id)), cells = kind === 'battery' && !two, bar = r.share !== null && !two && !cells;
  const words = `${label}${label && (r.text || two || bar) ? ' ' : ''}${r.text}`, pic = cells ? 54 : kind === 'tape' ? 48 : 0, gap = pic && words ? 6 : 0, free = most - pic - gap - (two ? TWO : bar ? CELLS * cell : 0), usual = words ? romWide(SIZE, words) : 0, size: Size = usual > free ? { ...SIZE, dx: SIZE.dx * Math.max(0.66, free / usual) } : SIZE, long = words ? romWide(size, words) : 0, all = pic + gap + long + (two ? TWO : bar ? CELLS * cell : 0), more = r.jump ? r.jump.text.length * cell + 14 : 0, wide = all + more;
  if (!c) return wide;
  let at = right ? x - all : x;
  if (r.jump) romText(c, SIZE, r.jump.text, right ? x - wide : x + all + 14, y, { fill: JUMP[r.jump.good ? 'good' : 'bad'] }); // the reading itself does not move
  if (cells) at += battery(c, at, y + 8, r.share ?? 1) + gap;
  if (kind === 'tape') at += cassette(c, at, y + 6) + gap;
  if (tongue.dir === 'rtl' && label && words.trim()) { // the word at the right, what it says left of it: in one piece the sign of "22%" would change sides, and a bar would stand where the word ends
    const tail = r.text ? romWide(size, r.text, words) : 0, air = Math.max(0, long - romWide(size, label, words) - tail), from = at; if (bar) { blocks(c, at, y, r.share!); at += CELLS * cell; } if (two) { twoSides(c, r, at + 2, y + 18, TWO - 4, 10, ['#77776f', '#e4e4e0', WHITE as string]); at += TWO; }
    if (r.text) { romText(c, size, r.text, at, y, { fill, line: words }); at += tail; } romText(c, size, label, at > from ? at + air : at, y, { fill, line: words }); return wide;
  }
  if (words.trim()) romText(c, size, words, at, y, { fill });
  if (bar) blocks(c, at + long, y, r.share!);
  if (two) twoSides(c, r, at + long + 2, y + 18, TWO - 4, 10, ['#77776f', '#e4e4e0', WHITE as string]);
  return wide;
}

/** How wide the label of a race gauge is, with the air behind it. */
export const raceLabel = (m: Ink, g: GaugeSpec): number => { m.save(); const t = tongue.upper(g.label ?? show('gauge_label', g.id)), w = t ? fit(m, t, 'race', 21, 150, { min: 21 * 0.75, track: 0.02, word: 0.1 }).width + 13 : 0; m.restore(); return w; };
/** From one reading of the race graphics to the next. */
export const RACE_PITCH = 34;
/** The readings a camera itself would show stay in its own display, whatever the programme looks like. */
export const ofCamera = (g: GaugeSpec): boolean => g.id in PICTURE && !g.range;
const INK = '#f4f1e6', RED = '#ff4d32', GREEN = '#46d868';
/** The same in the hand of a street-racing video: slanted heavy letters with a black ring, bars on black. `column` is where its value begins, the same for all of them. Returns its width; without ink it only measures, with the pen `m`. */
export function paintRaceGauge(m: Ink, c: Ink | null, g: GaugeSpec, r: Reading, x: number, y: number, right: boolean, dark: boolean, column = 0): number {
  const label = tongue.upper(g.label ?? show('gauge_label', g.id)), set = (t: string, size: number, wide: number) => fit(m, t, 'race', size, wide, { min: size * 0.75, track: 0.02, word: 0.1 }), a = label ? set(label, 21, 150) : null, words = r.share === null ? r.text : '', bar = r.mid !== null ? 150 : 104, first = a ? Math.max(a.width + 13, column) : 4;
  m.save(); const v = words ? set(words, 24, 230) : null, all = first + (v ? v.width + 4 : bar + 4), wide = all + (r.jump ? set(r.jump.text, 24, 130).width + 12 : 0); m.restore();
  if (!c) return wide;
  const x0 = right ? x - all : x, base = y + 24, put = (t: string, at: number, size: number, room: number, fill: string): void => { const f = fit(c, t, 'race', size, room, { min: size * 0.75, track: 0.02, word: 0.1 }); ringText(c, t, at, base, fill, [['#0a0a0a', 6]], f.squeeze); };
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  if (r.jump) put(r.jump.text, right ? x - wide + 3 : x0 + all + 8, 24, 130, r.jump.good ? '#f5d633' : RED);
  if (label) put(label, x0 + 3, 21, 150, r.hot ? (dark ? RED : INK) : INK);
  if (words) put(words, x0 + first, 24, 230, r.hot ? RED : '#f5d633');
  else if (r.mid !== null) twoSides(c, r, x0 + first, base - 7, bar - 3, 10, [RED, GREEN, INK]);
  else { c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(x0 + first - 3, base - 17, bar + 3, 19); if (!(r.hot && dark)) { c.fillStyle = r.hot ? RED : INK; c.fillRect(x0 + first, base - 14, (bar - 3) * r.share!, 13); } }
  c.restore();
  return wide;
}
