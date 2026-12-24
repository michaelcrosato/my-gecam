import { H, W } from './lettering.ts';

/** Something that is written on the picture, in units of 640 x 480. */
export interface Rect { x0: number; y0: number; x1: number; y1: number; /** For tests and the curious. */ what?: string }
/** Where the title screen's small line stands: at the left or right edge, `y` its upper end. */
export interface Spot { right: boolean; y: number }

export const SIDE = 41, HEAD = 31, FOOT = H - 30;
/** Air around it, and how far from a corner it may get before it is no corner any more. */
const AIR = 7, REACH = 215;

export const area = (s: Spot, w: number, h: number): Rect => ({ x0: s.right ? W - SIDE - w : SIDE, x1: s.right ? W - SIDE : SIDE + w, y0: s.y, y1: s.y + h });
const meets = (a: Rect, b: Rect, air = AIR): boolean => a.x0 < b.x1 + air && a.x1 > b.x0 - air && a.y0 < b.y1 + air && a.y1 > b.y0 - air;
/** Two things that lie on each other, if there are any. A `place` that is only kept free does not count. */
export function clash(all: readonly Rect[]): [Rect, Rect] | null {
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (all[i].what !== 'place' && all[j].what !== 'place' && meets(all[i], all[j], 0)) return [all[i], all[j]];
  return null;
}

/**
 * A place of `w` x `h` that nothing else uses right now. It stays where it is as long as it can, so it does not wander about; else it goes
 * to the free place nearest to a corner, rather at the top. Null when there is none: then it steps aside.
 */
export function corner(w: number, h: number, taken: readonly Rect[], now: Spot | null): Spot | null {
  const free = (s: Spot): boolean => { const a = area(s, w, h); return !taken.some((t) => meets(a, t)); };
  if (now && free(now)) return now;
  let best: Spot | null = null, score = Infinity;
  const look = (s: Spot, far: number): void => { if (far < score && free(s)) { best = s; score = far; } };
  for (const right of [false, true]) for (let d = 0; d <= REACH; d += 3) { look({ right, y: HEAD + d }, d + (right ? 4 : 0)); look({ right, y: FOOT - h - d }, d + 70 + (right ? 4 : 0)); }
  return best;
}
