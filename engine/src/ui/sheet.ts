import { H, type Ink, SHEET, W } from './lettering.ts';
import { BLOCK, boxesOf, type Rect } from './room.ts';

const COLS = W / BLOCK, ROWS = H / BLOCK, NOTHING: readonly Rect[] = [];
/** The transparent sheet the character generator writes on. It lies over the picture before the tape, so the tape softens it. */
export class Sheet {
  static readonly width = SHEET;
  static readonly height = 480;
  /** What stands still between changes, a game's own drawing, and both together with what lies under them. */
  private still = new OffscreenCanvas(Sheet.width, Sheet.height);
  private kept: OffscreenCanvas | null = null;
  private moving: OffscreenCanvas | null = null;
  private ink = this.still.getContext('2d')!;
  private device: GPUDevice;
  private target: GPUTexture;
  private grid: Ink | null = null;
  private last = new Uint8Array(COLS * ROWS);
  private both = new Uint8Array(COLS * ROWS);
  /** Where a game's own drawing covers the picture: all of it as it was looked at last, and what had stood there the time before as well. What only passes by, like an arrow over a car, is in the first list alone. */
  now: readonly Rect[] = NOTHING;
  steady: readonly Rect[] = NOTHING;
  /** Pictures for which something was sent to the graphics card. */
  sent = 0;
  constructor(device: GPUDevice, target: GPUTexture) { this.device = device; this.target = target; }

  /** Starts over and hands out a pen in 640 x 480 square units. */
  draw(paint: (c: Ink) => void): void {
    const c = this.ink;
    c.clearRect(0, 0, Sheet.width, Sheet.height); // reset() would throw the canvas away and make a new one
    c.save(); c.setTransform(Sheet.width / W, 0, 0, Sheet.height / H, 0, 0); paint(c); c.restore();
  }
  /** A game draws, on a sheet of its own that is kept until the next time. It gets the raw 720 x 480 samples. */
  own(fn: (c: Ink, time: number) => void, time: number): void { const c = wipe((this.kept ??= new OffscreenCanvas(Sheet.width, Sheet.height))); c.save(); fn(c, time); c.restore(); }
  /** Looks where that drawing is, in blocks of 20 x 20 units on a shrunken copy. Costs about as much as the drawing itself: now and then, not every picture. */
  look(): void {
    if (!this.kept) return;
    const c = (this.grid ??= new OffscreenCanvas(COLS, ROWS).getContext('2d', { willReadFrequently: true })!), { last, both } = this;
    c.clearRect(0, 0, COLS, ROWS); c.imageSmoothingQuality = 'high'; c.drawImage(this.kept, 0, 0, COLS, ROWS); // every dot counts, also those of a thin line
    const d = c.getImageData(0, 0, COLS, ROWS).data;
    for (let i = 0; i < last.length; i++) { const on = d[i * 4 + 3] > 10 ? 1 : 0; both[i] = on & last[i]; last[i] = on; }
    this.now = boxesOf(last, COLS); this.steady = boxesOf(both, COLS);
  }
  /** The game has stopped drawing. */
  blank(): void { if (this.now === NOTHING && !this.kept) return; this.kept = null; this.last.fill(0); this.now = this.steady = NOTHING; }
  /** Sends the sheet to the recorder, with a game's own drawing on top if it has one. `under` goes below everything, in our own units: paper in front of the lens. */
  send(own: boolean, under: ((c: Ink) => void) | null = null): void {
    let source = this.still;
    if ((own && this.kept) || under) {
      const c = wipe((source = this.moving ??= new OffscreenCanvas(Sheet.width, Sheet.height)));
      if (under) { c.save(); c.setTransform(Sheet.width / W, 0, 0, Sheet.height / H, 0, 0); under(c); c.restore(); }
      c.drawImage(this.still, 0, 0); if (own && this.kept) c.drawImage(this.kept, 0, 0);
    }
    this.device.queue.copyExternalImageToTexture({ source }, { texture: this.target, premultipliedAlpha: true }, [Sheet.width, Sheet.height]);
    this.sent++;
  }
}
const wipe = (s: OffscreenCanvas): Ink => { const c = s.getContext('2d')!; c.clearRect(0, 0, Sheet.width, Sheet.height); return c; };
