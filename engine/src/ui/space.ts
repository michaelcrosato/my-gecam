import { type Shape, TV } from '../camera/frame.ts';

/** How far something reaches in from each edge of the picture, in units of it: a notch, the bar at the foot of a phone, thumbs. */
export interface Insets { top: number; right: number; bottom: number; left: number }
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * One picture as something to write on. A unit is as high as a line and as wide as it is high, at every shape: so lettering always has the samples and lines it was drawn for,
 * survives the tape, and looks as large on a phone in the hand as on a television across the room. A 4:3 picture is 640 x 480 of them, a wider one is wider, an upright one is
 * narrower and higher. Corners stay corners; only on a very wide one things that are read stay within the middle 2:1, where eyes find them.
 */
export class Space {
  /** Units across and down. */
  readonly W: number;
  readonly H: number;
  /** Samples of the sheet across, and how many of them a unit takes. Down it is one line each. */
  readonly samples: number;
  readonly dense: number;
  /** Readings, names and boards stand between these. */
  readonly left: number;
  readonly right: number;
  /** The first line and the line behind the last one of what is free to be written on: the whole picture, or what notch and thumbs leave of it. Margins count from here. */
  readonly high: number;
  readonly low: number;
  constructor({ aspect, samples, lines }: Shape = TV, off: Insets = NONE) {
    const W = (this.W = lines * aspect), H = (this.H = lines), out = Math.max(0, W / 2 - H), side = Math.min(40, W / 16);
    this.samples = samples; this.dense = samples / W;
    if (off.left + off.right > W * 0.5 || off.top + off.bottom > H * 0.7) off = NONE; // nothing could be written there any more
    this.left = Math.max(out + side, off.left + 10); this.right = W - Math.max(out + side, off.right + 10);
    this.high = Math.max(0, off.top - 22); this.low = Math.min(H, H - off.bottom + 26);
  }
  /** The upper line of what hangs from the top and the lower one of what stands in a corner at the foot: far enough in that an old television still shows it. */
  get top(): number { return this.high + 32; }
  get foot(): number { return this.low - 34; }
  /** A height that was found in a picture of 480 lines, in this one: as far down in its share of it. */
  at(y: number): number { return this.high + ((this.low - this.high) * y) / 480; }
  /** The left end of the 640 units a game draws in by itself: they are the middle of the picture. */
  get own(): number { return (this.W - 640) / 2; }
}
/** The picture all of this was set out for. */
export const STANDARD = new Space();
