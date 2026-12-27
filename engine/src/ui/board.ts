import { choose, options } from '../core/errors.ts';
import { show, tongue } from '../core/tongue.ts';
import { slab } from './captions.ts';
import { fit, type Ink, isJapanese, ringText, thinText, W } from './lettering.ts';
import { cloth, FLAGS, lapLine, paintFlag, paintNetwork, type Placed } from './network.ts';

export interface BoardRow {
  place: number | string;
  name: string;
  /** The car's own number. */
  number?: number | string;
  /** '+4.1', 'PIT', 'OUT' ... */
  gap?: string;
  /** The player: always on the board, and marked. */
  you?: boolean;
}
export type Flag = 'green' | 'yellow' | 'white' | 'red' | 'chequered' | 'checkered';
/** What motorsport television shows while the race runs. Everything is optional; leave out what the race does not have. */
export interface Board {
  rows?: BoardRow[];
  /** [lap being driven, laps]; the network look counts down the laps to go. Or your own words. */
  lap?: string | [number, number];
  /** [place, cars]. */
  position?: string | [number, number];
  time?: string;
  /** In km/h, whatever is shown. */
  speed?: number;
  /** What is shown. Default km/h, in the network look mph. */
  unit?: 'km/h' | 'mph';
  flag?: Flag;
  /** Only the word REPLAY, for slow motion. */
  replay?: boolean;
}
export const MOST_ROWS = 6;
export const LOOKS = { race: 'Japanese and international motorsport television, 1990s', network: 'American network sports, 1980s' } as const;
export type BoardLook = keyof typeof LOOKS;
export const lookFor = (name: string): BoardLook => { choose('ui.race', 'look', name, LOOKS); return name as BoardLook; };

/** Checks what a game returned, so that a typo says what is wrong instead of drawing nothing. Its words come out in the player's language. */
export function readBoard(b: unknown): Board {
  const o = options('ui.race', b as object, { rows: 'array?', lap: 'string|array?', position: 'string|array?', time: 'string?', speed: 'number?', unit: 'km/h|mph?', flag: 'green|yellow|white|red|chequered|checkered?', replay: 'boolean?' }) as Board;
  const said = <T>(t: T): T => (typeof t === 'string' ? (show('race', t) as T) : t);
  return { ...o, lap: said(o.lap), position: said(o.position), time: said(o.time), rows: o.rows?.map((r) => { const q = options('ui.race row', r as object, { place: 'number|string', name: 'string', number: 'number|string?', gap: 'string?', you: 'boolean?' }) as BoardRow; return { ...q, place: said(q.place), name: show('who', q.name), gap: said(q.gap) }; }) };
}
/** The rows that fit: the leaders, and always the player with the car ahead. */
export function chosen(rows: readonly BoardRow[], most = MOST_ROWS): BoardRow[] {
  const me = rows.findIndex((r) => r.you);
  if (rows.length <= most || me < most) return rows.slice(0, most);
  return [...rows.slice(0, most - 2), rows[me - 1], rows[me]];
}

const pair = (v: string | [number, number]): string => (typeof v === 'string' ? v : `${v[0]}/${v[1]}`);
export interface Room { /** Between which edges it stands. */ from: number; to: number; /** Next free line on the left and on the right. */ left: number; right: number; /** The line the speed stands on and its right end, or null while there is no room for it. */ foot: number | null; end: number; /** The dark half of blinking. */ dark: boolean; /** Down to which line the running order may go: it shows as many rows as fit, or none. */ floor: number }

/** Draws it below what is there already on each side. Says which lines are free after that. */
export function paintBoard(c: Ink, b: Board, look: BoardLook, room: Room): Placed {
  c.save(); c.textBaseline = 'alphabetic';
  const { lap } = b, flag = !!cloth(b.flag) && b.flag !== 'green', net = look === 'network', from = net ? room.right + 9 : room.left + (lap !== undefined ? 42 : 0) + (flag ? 40 : 0) + 8, fits = Math.min(MOST_ROWS, Math.floor((room.floor - from) / (net ? 28 : 32))), rows = fits < Math.min(3, b.rows?.length ?? 0) ? [] : chosen(b.rows ?? [], fits);
  const done = net ? paintNetwork(c, b, rows, room) : paintRace(c, b, rows, room);
  c.restore();
  return done;
}
/** The speed as it is shown, in figures and unit. */
export const speedOf = (b: Board, look: BoardLook): [string, string] => { const mph = (b.unit ?? (look === 'network' ? 'mph' : 'km/h')) === 'mph', n = String(Math.round(Math.abs(b.speed ?? 0) / (mph ? 1.609344 : 1))); const unit = show('race', mph ? 'mph' : 'km/h'); return [n, look === 'network' ? tongue.upper(unit) : unit]; };
/** How wide that is, with three figures: a speed that passes a hundred moves nothing. */
export function speedWide(c: Ink, b: Board, look: BoardLook): number {
  const [n, u] = speedOf(b, look), three = n.padStart(3, '8').replace(/\d/g, '8'); c.save();
  const wide = look === 'race' ? fit(c, three, 'race', 62, 240).width + 84 : fit(c, three, 'network', 54, W, { track: 0.02 }).width + fit(c, u, 'network', 27, W, { track: 0.02 }).width + 12; c.restore(); return wide;
}
function paintRace(c: Ink, b: Board, rows: readonly BoardRow[], room: Room): Placed {
  const x = room.from + 4, end = room.to - 4, rowH = 30;
  let y = room.left, z = room.right, from = x, to = end;
  const tag = (label: string, value: string, right: boolean, at: number, color = '#f2c81e'): void => {
    const own = isJapanese(value) ? 'gothic' : 'race', f = fit(c, value, own, 27, 200, { min: 20 }), l = 54 + (label.length > 3 ? 16 : 0), w = l + f.width + 26, left = right ? end - w : x;
    c.fillStyle = '#0b0b0e'; slab(c, left, at, w, 34); c.fillStyle = color; slab(c, left, at, l, 34);
    c.fillStyle = '#0b0b0e'; c.textAlign = 'center'; fit(c, label, 'broadcast', 22, l - 10, { min: 19 }); c.save(); c.transform(1, 0, -0.2, 1, left + l / 2, at + 25); c.fillText(label, 0, 0); c.restore();
    c.textAlign = 'left'; fit(c, value, own, 27, 200, { min: 20 }); c.fillStyle = '#f2f2ee'; c.fillText(value, left + l + 9, at + 27);
    if (right) to = Math.min(to, left - 8); else from = Math.max(from, left + w + 8);
  };
  /** Words on a leaning bar in the flag's own colour. */
  const bar = (text: string, fill: string, ink: string, pic: keyof typeof FLAGS | undefined): void => {
    const f = fit(c, text, 'broadcast', 23, 200, { min: 19, track: 0.02 }), l = pic ? 58 : 14, w = l + f.width + 16;
    c.textAlign = 'left'; c.fillStyle = '#0b0b0e'; slab(c, x + 3, y + 3, w, 32); c.fillStyle = fill; slab(c, x, y, w, 32); if (pic) { c.fillStyle = '#0b0b0e'; slab(c, x, y, 48, 32); } c.fillStyle = ink; c.save(); c.transform(1, 0, -0.2, 1, x + l + 4, y + 24.5); c.fillText(text, 0, 0); c.restore();
    if (pic) paintFlag(c, pic, x + 9, y + 6, 30);
    from = Math.max(from, x + w + 10); y += 40;
  };
  if (b.replay) { if (!room.dark) bar(show('race', 'REPLAY'), '#c4152c', '#f4f4f0', undefined); else y += 40; return { left: y, right: z, from, to }; }
  if (b.lap !== undefined) { tag(show('race', 'LAP'), pair(b.lap), false, y); y += 42; }
  const flag = cloth(b.flag);
  if (flag && flag !== 'green') bar(show('race', flag === 'yellow' ? 'YELLOW FLAG' : lapLine({ flag })!.text), flag === 'chequered' ? '#0b0b0e' : FLAGS[flag].cloth, FLAGS[flag].ink, flag);
  if (b.position !== undefined) { tag(show('race', 'POS'), pair(b.position), true, z); z += 42; }
  if (b.time !== undefined) { tag(show('race', 'TIME'), b.time, true, z); z += 42; }
  if (rows.length) {
    const gaps = rows.some((r) => r.gap), numbers = rows.some((r) => r.number !== undefined), n = numbers ? 34 : 0, wide = (gaps ? 252 : 172) + n;
    rows.forEach((r, i) => {
      const at = y + i * (rowH + 2), jp = isJapanese(r.name);
      c.fillStyle = r.you ? '#ecebe4' : '#0d0f16'; c.fillRect(x, at, wide, rowH);
      c.fillStyle = r.you ? '#c4152c' : '#f2c81e'; c.fillRect(x, at, 32, rowH);
      c.fillStyle = r.you ? '#f4f4f0' : '#0b0b0e'; c.textAlign = 'center'; fit(c, String(r.place), 'broadcast', 24, 28, { min: 18 }); c.fillText(String(r.place), x + 16, at + 24);
      if (r.number !== undefined) { c.fillStyle = r.you ? '#c4152c' : '#f5d633'; fit(c, String(r.number), 'broadcast', 23, 30, { min: 17 }); c.fillText(String(r.number), x + 52, at + 23.5); }
      c.textAlign = 'left'; c.fillStyle = r.you ? '#0b0b0e' : '#f2f2ee';
      const name = jp ? r.name : tongue.upper(r.name), f = fit(c, name, jp ? 'gothic' : 'broadcast', jp ? 25 : 23, 126, { min: 18, track: jp ? 0.05 : 0.02 }), nx = x + 40 + n;
      // Heavy kanji fill up at this size; a little thinner they stay letters.
      if (jp) thinText(c, name, nx, at + 24.5, r.you ? '#0b0b0e' : '#f2f2ee', 1.1, 0, f.squeeze, true); else { c.save(); c.translate(nx, at + 23.5); c.scale(f.squeeze, 1); c.fillText(name, 0, 0); c.restore(); }
      if (r.gap) { c.textAlign = 'right'; c.fillStyle = r.you ? '#0b0b0e' : '#f5d633'; const g = fit(c, r.gap, 'broadcast', 23, 78, { min: 17 }); c.save(); c.translate(x + wide - 7, at + 23.5); c.scale(g.squeeze, 1); c.fillText(r.gap, 0, 0); c.restore(); }
    });
    y += rows.length * (rowH + 2) + 8; from = Math.max(from, x + wide + 8);
  }
  if (b.speed !== undefined && room.foot !== null) {
    // Car videos put the speed over the road in big slanted figures.
    const [n, u] = speedOf(b, 'race'); fit(c, n, 'race', 62, 240); c.textAlign = 'right'; ringText(c, n, room.end - 72, room.foot, '#f4f4f0', [['#0a0a0a', 11]]);
    fit(c, u, 'broadcast', 28, 90); c.save(); c.transform(1, 0, -0.2, 1, room.end, room.foot); ringText(c, u, 0, 0, '#f5d633', [['#0a0a0a', 8]]); c.restore();
  }
  return { left: y, right: z, from, to };
}
