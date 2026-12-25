import { fit, type Ink, type Paint, ringText, romText, type Size, WHITE } from './lettering.ts';
import { DISPLAY } from './rom.ts';

/** What the ends of a bar stand for, 0 and 1 by themselves. With 0 between them, or a third number in the middle, the bar has two sides. */
export type Range = readonly [low: number, high: number] | readonly [low: number, middle: number, high: number];
export interface GaugeSpec { id: string; read: () => string | number | null | undefined; label?: string; bar?: boolean; range?: Range; warn?: (v: number) => boolean }
/** What a gauge shows right now. `share` is 0..1 along a bar, null when it is words; `mid` where a bar with two sides is marked, else null. */
export interface Reading { text: string; share: number | null; mid: number | null; hot: boolean; mute: boolean }
export const MOST = 3;
const SIZE: Size = { rom: DISPLAY, dx: 1.6, dy: 2 }, CELLS = 5;
export const GAUGE_PITCH = 42;
/** Readings every camera of the time had a little picture for. */
const PICTURE: Record<string, 'battery' | 'tape'> = { battery: 'battery', light: 'battery', torch: 'battery', lamp: 'battery', tape: 'tape' };

/** Steps the pointer of a bar with two sides goes in: finer than anybody sees, and still not redrawn for every breath of a number. */
const STEPS = 48;
/** What is wrong with a range, or null. */
export const badRange = (r: readonly unknown[]): string | null => (r.length !== 2 && r.length !== 3 ? `it has ${r.length} numbers` : !r.every((x) => typeof x === 'number' && Number.isFinite(x)) ? `it is [${r.join(', ')}]` : r.some((x, i) => i > 0 && (x as number) <= (r[i - 1] as number)) ? `[${r.join(', ')}] does not rise` : null);
/** What a gauge says right now, as text that only changes when the display would. With nothing to say ('' or null) it is `mute`: not even its label is shown. */
export function reading(g: GaugeSpec, v: string | number | null | undefined, cells = CELLS): Reading {
  if (v === null || v === undefined || v === '') return { text: '', share: null, mid: null, hot: false, mute: true };
  const n = typeof v === 'number' ? v : parseFloat(v), bar = typeof v === 'number' && (!!g.range || (g.bar ?? PICTURE[g.id] === 'battery')), lo = g.range?.[0] ?? 0, hi = g.range?.[g.range.length - 1] ?? 1, along = Math.min(1, Math.max(0, (n - lo) / (hi - lo)));
  const mid = !bar || !g.range ? null : g.range.length === 3 ? (g.range[1] - lo) / (hi - lo) : lo < 0 && hi > 0 ? -lo / (hi - lo) : null;
  const share = !bar ? null : mid !== null ? Math.round(along * STEPS) / STEPS : Math.max(0, Math.ceil(along * cells - 1e-6)) / cells;
  const text = share !== null ? '' : typeof v === 'string' ? v : PICTURE[g.id] === 'tape' && g.label === undefined ? `${Math.ceil(n)}MIN` : Number.isInteger(n) || Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(1);
  return { text, share, mid, hot: !!g.warn && Number.isFinite(n) && g.warn(n), mute: false };
}

function battery(c: Ink, x: number, y: number, share: number): number {
  const w = 46, h = 20, fill = WHITE as string;
  c.fillStyle = '#050505'; c.fillRect(x - 2, y - 2, w + 4, h + 4); c.fillRect(x + w, y + 3, 7, h - 6);
  c.fillStyle = fill; c.fillRect(x, y, w, h); c.fillRect(x + w, y + 6, 4, h - 12);
  c.fillStyle = '#050505'; c.fillRect(x + 3, y + 4, w - 6, h - 8);
  c.fillStyle = fill;
  for (let i = 0; i < Math.round(share * CELLS); i++) c.fillRect(x + 5 + i * 7.4, y + 6, 5.6, h - 12);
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
/** One reading per row, in the camera's own display. Returns its width; without ink it only measures. */
export function paintGauge(c: Ink | null, g: GaugeSpec, r: Reading, x: number, y: number, right: boolean, fill: Paint): number {
  const cell = SIZE.rom.w * SIZE.dx, kind = PICTURE[g.id], two = r.mid !== null, label = g.label ?? (kind ? '' : g.id), segments = r.share === null || two ? '' : '▮'.repeat(Math.round(r.share * CELLS)) + '▯'.repeat(CELLS - Math.round(r.share * CELLS));
  const cells = kind === 'battery' && !two, words = `${label}${label && (r.text || two || (segments && !cells)) ? ' ' : ''}${cells ? '' : segments}${r.text}`, pic = cells ? 54 : kind === 'tape' ? 48 : 0, gap = pic && words ? 6 : 0, long = [...words].length * cell, wide = pic + gap + long + (two ? TWO : 0);
  if (!c) return wide;
  let at = right ? x - wide : x;
  if (cells) at += battery(c, at, y + 8, r.share ?? 1) + gap;
  if (kind === 'tape') at += cassette(c, at, y + 6) + gap;
  if (words.trim()) romText(c, SIZE, words, at, y, { fill });
  if (two) twoSides(c, r, at + long + 2, y + 18, TWO - 4, 10, ['#77776f', '#e4e4e0', WHITE as string]);
  return wide;
}

/** How wide the label of a race gauge is, with the air behind it. */
export const raceLabel = (m: Ink, g: GaugeSpec): number => { m.save(); const t = (g.label ?? g.id).toUpperCase(), w = t ? fit(m, t, 'race', 21, 150, { min: 21 * 0.75, track: 0.02, word: 0.1 }).width + 13 : 0; m.restore(); return w; };
/** From one reading of the race graphics to the next. */
export const RACE_PITCH = 34;
/** The readings a camera itself would show stay in its own display, whatever the programme looks like. */
export const ofCamera = (g: GaugeSpec): boolean => g.id in PICTURE && !g.range;
const INK = '#f4f1e6', RED = '#ff4d32', GREEN = '#46d868';
/** The same in the hand of a street-racing video: slanted heavy letters with a black ring, bars on black. `column` is where its value begins, the same for all of them. Returns its width; without ink it only measures, with the pen `m`. */
export function paintRaceGauge(m: Ink, c: Ink | null, g: GaugeSpec, r: Reading, x: number, y: number, right: boolean, dark: boolean, column = 0): number {
  const label = (g.label ?? g.id).toUpperCase(), set = (t: string, size: number, wide: number) => fit(m, t, 'race', size, wide, { min: size * 0.75, track: 0.02, word: 0.1 }), a = label ? set(label, 21, 150) : null, words = r.share === null ? r.text : '', bar = r.mid !== null ? 150 : 104, first = a ? Math.max(a.width + 13, column) : 4;
  m.save(); const v = words ? set(words, 24, 230) : null, wide = first + (v ? v.width + 4 : bar + 4); m.restore();
  if (!c) return wide;
  const x0 = right ? x - wide : x, base = y + 24, put = (t: string, at: number, size: number, room: number, fill: string): void => { const f = fit(c, t, 'race', size, room, { min: size * 0.75, track: 0.02, word: 0.1 }); ringText(c, t, at, base, fill, [['#0a0a0a', 6]], f.squeeze); };
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  if (label) put(label, x0 + 3, 21, 150, r.hot ? (dark ? RED : INK) : INK);
  if (words) put(words, x0 + first, 24, 230, r.hot ? RED : '#f5d633');
  else if (r.mid !== null) twoSides(c, r, x0 + first, base - 7, bar - 3, 10, [RED, GREEN, INK]);
  else { c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(x0 + first - 3, base - 17, bar + 3, 19); if (!(r.hot && dark)) { c.fillStyle = r.hot ? RED : INK; c.fillRect(x0 + first, base - 14, (bar - 3) * r.share!, 13); } }
  c.restore();
  return wide;
}
