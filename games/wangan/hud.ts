import { type Game, write } from 'gecam';

type Pen = OffscreenCanvasRenderingContext2D;
interface Pic { readonly width: number; readonly height: number; readonly left: number; readonly top: number }
export const YELLOW = '#ffe23a', RED = '#ff5a3c', WHITE = '#ffffff';

/** A picture held upright: roof and dashboard would leave a strip of road between them. */
export const upright = (g: Game): boolean => (g.engine.view as any).shape.aspect < 0.8;
/** Thumbs need the right side of a phone, and in a round of 52in1 the scores have its upper corner. There the speed stands under the bar, or something would end up on the mirror. */
export const tight = (g: Game): boolean => g.input.device === 'touch' || !!g.round;

/** Rows of large and small letters at the top, right of the mirror; upright they stand at the left, below the buttons. `speed` is the last row, and only there where the right side is needed for something else. */
export function head(g: Game, c: Pen, p: Pic, kmh: number) {
  const tall = p.height > p.width, half = Math.min(96, p.width * 0.19), x = tall ? p.left + half + 6 : p.width / 2 + 8, y = p.top + (tall && g.input.device === 'touch' ? 44 : 28);
  // Everything written goes round what a game draws. A breath of shade on the mirror, too little to be seen, keeps the counter off it, which the scores drive out of its corner.
  if (g.round && !tall && !(g.cam as unknown as { seat?: number }).seat) { c.fillStyle = 'rgba(0,0,0,.07)'; const mid = p.width / 2, from = Math.max(0, mid - 396); c.fillRect(from, 24, mid - 80 - from, 96); }
  const row = (text: string, at: number, color = WHITE, size = 22) => write(c, text, x, y + at, { size, face: 'race', align: 'center', color, width: half * 2 + (tall ? 10 : 40) });
  return { x, y, half, row, speed: () => { if (tight(g)) row(`${Math.round(kmh)} km/h`, 54, YELLOW); } };
}

/** The two cars on a line, and the gap that decides at either end. */
export function gapBar(g: Game, c: Pen, p: Pic, o: { gap: number; limit: number; behind: number; kmh: number; draft: number }): void {
  const { x: x0, y, half, row, speed } = head(g, c, p, o.kmh), { gap, limit, behind } = o, x = x0 + half * Math.max(-1, Math.min(1, gap / (gap < 0 ? behind : limit))), hot = gap > limit * 0.7 || gap < -behind * 0.7;
  row(gap >= 0 ? `+${Math.round(gap)} m` : `${Math.round(gap)} m`, -18, gap >= 0 ? YELLOW : RED, 28);
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x0 - half - 4, y - 8, half * 2 + 8, 16);
  c.fillStyle = RED; c.fillRect(x0 - half, y - 3, half, 6); c.fillStyle = YELLOW; c.fillRect(x0, y - 3, half, 6);
  c.fillStyle = WHITE; c.fillRect(x0 - 2, y - 8, 4, 16);
  if (!hot || g.time % 0.4 < 0.25) { c.fillStyle = '#000'; c.fillRect(x - 8, y - 11, 16, 22); c.fillStyle = WHITE; c.fillRect(x - 5, y - 8, 10, 16); }
  if (o.draft > 0.35 && gap < 0) row('SLIPSTREAM', 30, '#8fe0ff'); else row(`GOAL ${Math.round(limit)} m`, 30);
  speed();
}
