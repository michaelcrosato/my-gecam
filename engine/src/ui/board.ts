import { options } from '../core/errors.ts';
import { slab } from './captions.ts';
import { fit, type Ink, isJapanese, ringText, thinText, W } from './lettering.ts';

export interface BoardRow { place: number | string; name: string; gap?: string; you?: boolean }
/** What motorsport television shows while the race runs. Everything is optional; leave out what the race does not have. */
export interface Board { rows?: BoardRow[]; lap?: string | [number, number]; position?: string | [number, number]; time?: string; speed?: number }
export const MOST_ROWS = 6;

/** Checks what a game returned, so that a typo says what is wrong instead of drawing nothing. */
export function readBoard(b: unknown): Board {
  const o = options('ui.race', b as any, { rows: 'array?', lap: 'string|array?', position: 'string|array?', time: 'string?', speed: 'number?' }) as Board;
  return { ...o, rows: o.rows?.map((r) => options('ui.race row', r as any, { place: 'number|string', name: 'string', gap: 'string?', you: 'boolean?' })) };
}
/** The rows that fit: the leaders, and always the player with the car ahead. */
export function chosen(rows: readonly BoardRow[], most = MOST_ROWS): BoardRow[] {
  const me = rows.findIndex((r) => r.you);
  if (rows.length <= most || me < most) return rows.slice(0, most);
  return [...rows.slice(0, most - 2), rows[me - 1], rows[me]];
}

const pair = (v: string | [number, number]): string => (typeof v === 'string' ? v : `${v[0]}/${v[1]}`);

/** Draws it below what is there already on each side. Returns the next free line of both. */
export function paintBoard(c: Ink, b: Board, top: number, other: number): { left: number; right: number } {
  c.save(); c.textBaseline = 'alphabetic';
  const x = 44, rowH = 30;
  let y = top, z = other;
  const tag = (label: string, value: string, right: boolean, at: number): void => {
    const f = fit(c, value, 'race', 27, 200, { min: 20 }), l = 54 + (label.length > 3 ? 16 : 0), w = l + f.width + 26, left = right ? W - x - w : x;
    c.fillStyle = '#0b0b0e'; slab(c, left, at, w, 34); c.fillStyle = '#f2c81e'; slab(c, left, at, l, 34);
    c.fillStyle = '#0b0b0e'; c.textAlign = 'center'; fit(c, label, 'broadcast', 22, l - 10, { min: 19 }); c.save(); c.transform(1, 0, -0.2, 1, left + l / 2, at + 25); c.fillText(label, 0, 0); c.restore();
    c.textAlign = 'left'; fit(c, value, 'race', 27, 200, { min: 20 }); c.fillStyle = '#f2f2ee'; c.fillText(value, left + l + 9, at + 27);
  };
  if (b.lap !== undefined) { tag('LAP', pair(b.lap), false, y); y += 42; }
  if (b.position !== undefined) { tag('POS', pair(b.position), true, z); z += 42; }
  if (b.time !== undefined) { tag('TIME', b.time, true, z); z += 42; }
  const rows = chosen(b.rows ?? []);
  if (rows.length) {
    const gaps = rows.some((r) => r.gap), wide = gaps ? 252 : 172;
    rows.forEach((r, i) => {
      const at = y + i * (rowH + 2), jp = isJapanese(r.name);
      c.fillStyle = r.you ? '#ecebe4' : '#0d0f16'; c.fillRect(x, at, wide, rowH);
      c.fillStyle = r.you ? '#c4152c' : '#f2c81e'; c.fillRect(x, at, 32, rowH);
      c.fillStyle = r.you ? '#f4f4f0' : '#0b0b0e'; c.textAlign = 'center'; fit(c, String(r.place), 'broadcast', 24, 28, { min: 18 }); c.fillText(String(r.place), x + 16, at + 24);
      c.textAlign = 'left'; c.fillStyle = r.you ? '#0b0b0e' : '#f2f2ee';
      const name = jp ? r.name : r.name.toUpperCase(), f = fit(c, name, jp ? 'gothic' : 'broadcast', jp ? 25 : 23, 126, { min: 18, track: jp ? 0.05 : 0.02 });
      // Heavy kanji fill up at this size; a little thinner they stay letters.
      if (jp) thinText(c, name, x + 40, at + 24.5, r.you ? '#0b0b0e' : '#f2f2ee', 1.1, 0, f.squeeze, true); else { c.save(); c.translate(x + 40, at + 23.5); c.scale(f.squeeze, 1); c.fillText(name, 0, 0); c.restore(); }
      if (r.gap) { c.textAlign = 'right'; c.fillStyle = r.you ? '#0b0b0e' : '#f5d633'; const g = fit(c, r.gap, 'broadcast', 23, 78, { min: 17 }); c.save(); c.translate(x + wide - 7, at + 23.5); c.scale(g.squeeze, 1); c.fillText(r.gap, 0, 0); c.restore(); }
    });
  }
  if (rows.length) y += rows.length * (rowH + 2) + 8;
  if (b.speed !== undefined) {
    // Car videos put the speed over the road in big slanted figures.
    const n = String(Math.round(Math.abs(b.speed))); c.textAlign = 'right';
    fit(c, n, 'race', 62, 240); ringText(c, n, W - x - 72, 434, '#f4f4f0', [['#0a0a0a', 11]]);
    fit(c, 'km/h', 'broadcast', 28, 90); c.save(); c.transform(1, 0, -0.2, 1, W - x, 434); ringText(c, 'km/h', 0, 0, '#f5d633', [['#0a0a0a', 8]]); c.restore();
  }
  c.restore();
  return { left: y, right: z };
}
