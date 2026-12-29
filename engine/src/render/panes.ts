import type { Object3D } from 'three/webgpu';
import { type Shape, shapeOf, TV } from '../camera/frame.ts';
import type { Eye } from '../engine.ts';
import type { View } from './view.ts';

/** A part of the screen, in shares of it: left, top, width, height. */
export type Part = readonly [x: number, y: number, w: number, h: number];
/** One of the pictures on a divided screen: a camera with a tape of its own, as if its owner sat before a television of his own. */
export interface Pane {
  readonly view: View;
  readonly eye: Eye;
  at: Part;
  /** Lies exactly on it in the page; what is written over the picture hangs beside it. Null where there is no page. */
  readonly peg: HTMLElement | null;
  /** What part of its next picture is due, for a machine that takes fewer of them than the quickest on the screen. */
  owed: number;
  /** Game time of its last picture. */
  last: number;
}
/** What a part of a run says about one of these pictures: it arranges what is drawn for one lens only, and names what this lens does not see, while light, shadows and mirrors go on seeing it. */
export interface Looks { through?(view: View, eye: Eye, dt: number): void; unseen?(view: View): readonly (Object3D | null | undefined)[] }

const HALF = 0.5;
/** How a screen of this shape is divided: side by side when it is wide, one above the other when it is not, so that no picture gets a stranger shape than it must; three and four in quarters. Every part of it shows something. */
export function divided(n: number, aspect: number): Part[] {
  if (n < 2) return [[0, 0, 1, 1]];
  if (n === 2) return aspect > TV.aspect * 1.01 ? [[0, 0, HALF, 1], [HALF, 0, HALF, 1]] : [[0, 0, 1, HALF], [0, HALF, 1, HALF]];
  return [[0, 0, HALF, HALF], [HALF, 0, HALF, HALF], [0, HALF, HALF, HALF], [HALF, HALF, HALF, HALF]];
}
/** The pixels of a part on a canvas. Between two of them stays a thin line, black as the glass between two screens; at the edges nothing stays. */
export function pixelsIn([x, y, w, h]: Part, wide: number, high: number): [x: number, y: number, w: number, h: number] {
  const line = Math.max(2, Math.round(Math.min(wide, high) / 360)), from = (v: number, all: number): number => (v <= 0 ? 0 : Math.round(v * all + line / 2)), to = (v: number, all: number): number => (v >= 1 ? all : Math.round(v * all - line / 2)), x0 = from(x, wide), y0 = from(y, high);
  return [x0, y0, to(x + w, wide) - x0, to(y + h, high) - y0];
}
/** The shape of a part of a screen that is so many pixels high (`high`), and how many a picture of that shape would need to be lit as finely as it may be: two share the card, or four. */
export function partOf([, , w, h]: Part, n: number, aspect: number, high = Infinity): { shape: Shape; high: number } {
  const shape = shapeOf((aspect * w) / h), most = (n < 2 ? Infinity : n === 2 ? 610 : 555) * (shape.lines / TV.lines); return { shape, high: Math.min(high * h, most) };
}
/** Is it this one's turn? By twos every other picture: across the corner in quarters, so that no half of the screen stands still. */
export const turnOf = (i: number, picture: number, by: number): boolean => by < 2 || (picture + (i ^ (i >> 1))) % by === 0;
