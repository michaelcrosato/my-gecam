import type { StampSpec } from '../camera/index.ts';
import { type Ink, type Paint, romText, type Size } from './lettering.ts';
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
/** The same in a picture that is only so many letters wide, an upright one: a longer row goes on in the next, broken where a word ends. */
export const foldRows = (rows: readonly string[], letters: number): string[] => rows.flatMap((r) => { const out: string[] = []; while (r.length > letters) { const i = r.lastIndexOf(' ', letters); if (i < 1) break; out.push(r.slice(0, i)); r = r.slice(i + 1); } return [...out, r]; });
/** Hours, minutes and seconds of tape gone by. */
export const counter = (seconds: number): string => { const s = Math.max(0, Math.floor(seconds)); return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };

/** How big each machine writes and where it does so by itself. */
export const STAMP: Record<StampStyle, { size: Size; pitch: number; corner: Corner }> = {
  camcorder: { size: { rom: DISPLAY, dx: 1.72, dy: 2 }, pitch: 40, corner: 'bl' },
  dashcam: { size: { rom: DISPLAY, dx: 2, dy: 2 }, pitch: 44, corner: 'br' },
  cctv: { size: { rom: MATRIX, dx: 3.35, dy: 4 }, pitch: 38, corner: 'bl' },
  bodycam: { size: { rom: DISPLAY, dx: 1.6, dy: 2 }, pitch: 38, corner: 'tr' },
};
/** Draws the rows into their corner, `at` as large as they are. */
export function paintStamp(c: Ink, style: StampStyle, rows: readonly string[], corner: Corner, at: { x0: number; x1: number; y0: number }, fill: Paint): void {
  const { size, pitch } = STAMP[style], right = corner[1] === 'r', y0 = corner[0] === 't' ? at.y0 : at.y0 + (pitch - size.rom.h * size.dy);
  // Recorders put every line in a fixed column: right-hand stamps end together.
  rows.forEach((r, i) => romText(c, size, r, right ? at.x1 : at.x0, y0 + i * pitch, { fill, right }));
}
