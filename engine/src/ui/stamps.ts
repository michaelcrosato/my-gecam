import type { StampSpec } from '../camera/index.ts';
import { H, type Ink, romText, type Size, W } from './lettering.ts';
import { DISPLAY, MATRIX } from './rom.ts';

export type StampStyle = StampSpec['style'];
export type Corner = 'tl' | 'tr' | 'bl' | 'br';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const two = (n: number): string => String(n).padStart(2, '0');

/** What each machine writes, line by line. `lights` is the L of a police recorder: blue lights are on. */
export function stampRows(style: StampStyle, time: string, o: { lines?: readonly string[]; lights?: boolean } = {}): string[] {
  const m = /^(\d+)-(\d+)-(\d+) (\d+):(\d+)(?::(\d+))?/.exec(time);
  if (!m) return [...(o.lines ?? [])];
  const [y, mo, d, h, mi, s] = m.slice(1).map((v) => +(v ?? 0)), clock = `${two(h)}:${two(mi)}:${two(s)}`, date = `${two(mo)}-${two(d)}-${two(y % 100)}`, own = o.lines ?? [];
  switch (style) {
    case 'camcorder': return [...own, `${h < 12 ? 'AM' : 'PM'}${String(h % 12 || 12).padStart(3)}:${two(mi)}`, `${MONTHS[mo - 1]}.${String(d).padStart(2)} ${y}`];
    case 'dashcam': return [...own, `M ${clock}`, `${o.lights === false ? ' ' : 'L'}${date}`];
    case 'cctv': return [...(own.length ? own : ['CAMERA 1']), `${date} ${DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]} ${clock}`];
    case 'bodycam': return [`${date} ${clock}`, ...own];
  }
}
/** Hours, minutes and seconds of tape gone by. */
export const counter = (seconds: number): string => { const s = Math.max(0, Math.floor(seconds)); return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };

/** How big each machine writes and where it does so by itself. */
export const STAMP: Record<StampStyle, { size: Size; pitch: number; corner: Corner }> = {
  camcorder: { size: { rom: DISPLAY, dx: 1.72, dy: 2 }, pitch: 40, corner: 'bl' },
  dashcam: { size: { rom: DISPLAY, dx: 2, dy: 2 }, pitch: 44, corner: 'br' },
  cctv: { size: { rom: MATRIX, dx: 3.35, dy: 4 }, pitch: 38, corner: 'bl' },
  bodycam: { size: { rom: DISPLAY, dx: 1.6, dy: 2 }, pitch: 38, corner: 'tr' },
};
/** Far enough in that an old television still shows it. */
export const EDGE = { x: 40, top: 32, bottom: 34 };

/** Draws the rows into their corner. Returns how many lines of the picture they take there. */
export function paintStamp(c: Ink, style: StampStyle, rows: readonly string[], corner: Corner, fill: string | CanvasGradient): number {
  const { size, pitch } = STAMP[style], right = corner[1] === 'r', high = rows.length * pitch, y0 = corner[0] === 't' ? EDGE.top : H - EDGE.bottom - high + (pitch - size.rom.h * size.dy);
  // Recorders put every line in a fixed column: right-hand stamps end together.
  rows.forEach((r, i) => romText(c, size, r, right ? W - EDGE.x : EDGE.x, y0 + i * pitch, { fill, right }));
  return high;
}
