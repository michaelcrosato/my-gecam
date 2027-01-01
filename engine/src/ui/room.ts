import { STANDARD, type Space } from './space.ts';

/** Something that is up, in units of the picture (space.ts). Beside and below a 4:3 picture on a phone the same units simply go on. */
export interface Rect { x0: number; y0: number; x1: number; y1: number; /** For messages, tests and the curious. */ what?: string; /** Is only gone round while there is another way: what a game draws itself, a place that is kept free. */ soft?: boolean; /** Of somebody who is filmed: where his head is, or null where that is out of the picture. */ head?: Rect | null }
/** Air between two things that are written. */
export const AIR = 6;
export const meets = (a: Rect, b: Rect, air = 0): boolean => a.x0 < b.x1 + air && a.x1 > b.x0 - air && a.y0 < b.y1 + air && a.y1 > b.y0 - air;
/** So much of somebody, from the top of his head, is what one looks at. */
const FACE = 0.34;
export const faceOf = (r: Rect): Rect => ({ ...r, y1: r.y0 + (r.y1 - r.y0) * FACE });
/** The heads of these people, as exactly as they are known. They have a name: whatever has none is never in the way (`but`). */
export const headsOf = (him: readonly Rect[]): Rect[] => him.flatMap((r) => (r.head === null ? [] : [{ ...(r.head ?? faceOf(r)), what: 'head' }]));
/** Is there a head in the lower half of a picture `w` x `h`, where a question stands, and none in the upper half, where it can stand as well? */
export const facesBelow = (heads: readonly Rect[], w: number, h: number): boolean => { const in_ = (from: number, to: number): boolean => heads.some((r) => r.x1 > w * 0.14 && r.x0 < w * 0.86 && r.y1 > h * from && r.y0 < h * to); return in_(0.54, 0.95) && !in_(0.14, 0.5); };
/** The same boxes give the same words. */
export const keyOf = (all: readonly Rect[]): string => all.map((r) => `${Math.round(r.x0)},${Math.round(r.y0)},${Math.round(r.x1)},${Math.round(r.y1)}`).join(' ');
/** Is only kept free: for speech, for the line where road and sky meet, for a button that may pop up, for the next reading, for the faces of whoever is near. */
const KEPT = /^(?:place|view|pop|next|eyes)$/;
/** Two things that lie on each other, if there are any. A `place` that is only kept free does not count. */
export function clash(all: readonly Rect[]): [Rect, Rect] | null {
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (all[i].what !== 'place' && all[j].what !== 'place' && meets(all[i], all[j])) return [all[i], all[j]];
  return null;
}

/**
 * The one layout of everything that is written, on the tape and over it. It knows what is up at the moment and where. Whoever wants to
 * write asks here for a place, in the order of who has the better right: first what cannot move, then the rest, each going round
 * all that came before. So nothing ever covers anything else, as long as there is room at all.
 */
export class Room {
  readonly taken: Rect[] = [];
  /** What comes a moment later. Only the cards of a phone keep out of it: they stay where they are put. */
  readonly later: Rect[] = [];
  take(what: string, x0: number, y0: number, x1: number, y1: number, soft = false): void { if (x1 > x0 && y1 > y0) this.taken.push(soft ? { what, x0, y0, x1, y1, soft } : { what, x0, y0, x1, y1 }); }
  /** What stands in the way of this box; with `hard` only what must not be written over, and never what is called `but`; 'kept' is all that is only kept free. */
  inWay(box: Rect, air = AIR, hard = false, but?: string): Rect | null { for (const r of this.taken) if (!(hard && r.soft) && r.what !== but && !(but === 'kept' && KEPT.test(r.what!)) && meets(box, r, air)) return r; return null; }
  free(box: Rect, air = AIR): boolean { return !this.inWay(box, air); }
  /** May what stands here and is being read stay? A place that is only kept free moves nothing. What a game draws itself is known by blocks only (`BLOCK`): grazing one of those is no reason to go. `graze`: so far such a drawing may reach into it. */
  stays(box: Rect, air = 0, graze = BLOCK / 2): boolean { const inner = { x0: box.x0 + graze, x1: box.x1 - graze, y0: box.y0 + graze, y1: box.y1 - graze }; return !this.taken.some((r) => !KEPT.test(r.what ?? '') && (r.what === 'own' ? meets(inner, r) : meets(box, r, air))); }

  /** A box `h` high that would like to stand on the line `foot`: it rises until nothing is in its way. Returns the line it stands on, or null if it would pass `top`. `but` names what it may be written over. */
  rise(x0: number, x1: number, h: number, foot: number, top: number, o: { air?: number; hard?: boolean; but?: string } = {}): number | null {
    const { air = AIR } = o, box: Rect = { x0, x1, y0: 0, y1: 0 };
    for (let y = foot; y - h >= top; ) { box.y0 = y - h; box.y1 = y; const r = this.inWay(box, air, o.hard, o.but); if (!r) return y; y = Math.min(y - 1, r.y0 - air); }
    return null;
  }
  /** The same from above: it hangs from the line `head` and sinks until nothing is in its way. Returns its upper line, or null if it would pass `floor`. */
  sink(x0: number, x1: number, h: number, head: number, floor: number, o: { air?: number; hard?: boolean; but?: string } = {}): number | null {
    const { air = AIR } = o, box: Rect = { x0, x1, y0: 0, y1: 0 };
    for (let y = head; y + h <= floor; ) { box.y0 = y; box.y1 = y + h; const r = this.inWay(box, air, o.hard, o.but); if (!r) return y; y = Math.max(y + 1, r.y1 + air); }
    return null;
  }
  /** The gaps between two lines, from left to right. */
  gaps(y0: number, y1: number, from: number, to: number, o: { air?: number; hard?: boolean } = {}): { from: number; to: number }[] {
    const { air = AIR } = o, out: { from: number; to: number }[] = []; let x = from;
    for (const r of this.taken.filter((r) => !(o.hard && r.soft) && r.y0 < y1 + air && r.y1 > y0 - air && r.x1 + air > from && r.x0 - air < to).sort((a, b) => a.x0 - b.x0)) { if (r.x0 - air > x) out.push({ from: x, to: r.x0 - air }); x = Math.max(x, r.x1 + air); }
    if (x < to) out.push({ from: x, to });
    return out;
  }
}

// ---- the title screen's small line --------------------------------------------------------------------------------------
/** Where it stands: at the left or right edge, `y` its upper end. */
export interface Spot { right: boolean; y: number }
/** How far from a corner it may get before it is no corner any more. */
const REACH = 215;
export const area = (s: Spot, w: number, h: number, on: Space = STANDARD): Rect => ({ x0: s.right ? on.right - 1 - w : on.left + 1, x1: s.right ? on.right - 1 : on.left + 1 + w, y0: s.y, y1: s.y + h });
/**
 * A place of `w` x `h` that nothing else uses right now. It stays where it is as long as it can, so it does not wander about; else it goes
 * to the free place nearest to a corner, rather at the top. Null when there is none: then it steps aside.
 */
export function corner(w: number, h: number, taken: readonly Rect[], now: Spot | null, on: Space = STANDARD): Spot | null {
  const head = on.top - 1, foot = on.foot + 4, free = (s: Spot): boolean => { const a = area(s, w, h, on); return !taken.some((t) => meets(a, t, AIR + 1)); };
  if (now && free(now)) return now;
  let best: Spot | null = null, score = Infinity;
  const look = (s: Spot, far: number): void => { if (far < score && free(s)) { best = s; score = far; } };
  for (const right of [false, true]) for (let d = 0; d <= REACH; d += 3) { look({ right, y: head + d }, d + (right ? 4 : 0)); look({ right, y: foot - h - d }, d + 70 + (right ? 4 : 0)); }
  return best;
}

// ---- what a game draws itself -------------------------------------------------------------------------------------------
/** Side of the blocks a game's own drawing is looked at in, and the share of the picture from which it is scenery (a visor, a tint) and no writing any more. */
export const BLOCK = 20, SCENERY = 0.4;
/** Boxes round all blocks that are drawn on, row by row, equal rows in one. `on` holds one number per block of a picture `cols` wide. */
export function boxesOf(on: ArrayLike<number>, cols: number): Rect[] {
  const rows = on.length / cols, out: Rect[] = []; let open: Rect[] = [], n = 0;
  for (let y = 0; y < rows; y++) {
    const now: Rect[] = [];
    for (let x = 0; x < cols; x++) {
      if (!on[y * cols + x]) continue;
      const x0 = x; while (x < cols && on[y * cols + x]) x++;
      n += x - x0; const up = open.find((r) => r.x0 === x0 * BLOCK && r.x1 === x * BLOCK);
      if (up) { up.y1 += BLOCK; now.push(up); } else { const r: Rect = { what: 'own', x0: x0 * BLOCK, x1: x * BLOCK, y0: y * BLOCK, y1: (y + 1) * BLOCK, soft: true }; out.push(r); now.push(r); }
    }
    open = now;
  }
  return n > SCENERY * on.length ? [] : out;
}
