import { H, type Ink, SHEET, W } from './lettering.ts';

/** The transparent sheet the character generator writes on. It lies over the picture before the tape, so the tape softens it. */
export class Sheet {
  static readonly width = SHEET;
  static readonly height = 480;
  /** What stands still between changes, a game's own drawing if it is kept for a while, and both together. */
  private still = new OffscreenCanvas(Sheet.width, Sheet.height);
  private kept: OffscreenCanvas | null = null;
  private moving: OffscreenCanvas | null = null;
  private ink = this.still.getContext('2d')!;
  private device: GPUDevice;
  private target: GPUTexture;
  /** Pictures for which something was sent to the graphics card. */
  sent = 0;
  constructor(device: GPUDevice, target: GPUTexture) { this.device = device; this.target = target; }

  /** Starts over and hands out a pen in 640 x 480 square units. */
  draw(paint: (c: Ink) => void): void {
    const c = this.ink;
    c.clearRect(0, 0, Sheet.width, Sheet.height); // reset() would throw the canvas away and make a new one
    c.save(); c.setTransform(Sheet.width / W, 0, 0, Sheet.height / H, 0, 0); paint(c); c.restore();
  }
  /**
   * Sends the sheet to the recorder, with a game's own drawing on top if there is one. That one gets the raw 720 x 480 samples.
   * `keep` holds on to it, so that a change of ours does not ask the game to draw again; `fresh` says that it is time for a new one.
   */
  send(own: ((c: Ink, time: number) => void) | null, time: number, o: { keep: boolean; fresh: boolean } = { keep: false, fresh: true }): void {
    let source = this.still;
    const wipe = (s: OffscreenCanvas): Ink => { const c = s.getContext('2d')!; c.clearRect(0, 0, Sheet.width, Sheet.height); return c; }, draw = (c: Ink): void => { c.save(); own!(c, time); c.restore(); };
    if (own) {
      if (o.keep && (o.fresh || !this.kept)) draw(wipe((this.kept ??= new OffscreenCanvas(Sheet.width, Sheet.height))));
      const c = wipe((source = this.moving ??= new OffscreenCanvas(Sheet.width, Sheet.height)));
      c.drawImage(this.still, 0, 0); if (o.keep) c.drawImage(this.kept!, 0, 0); else draw(c);
    }
    this.device.queue.copyExternalImageToTexture({ source }, { texture: this.target, premultipliedAlpha: true }, [Sheet.width, Sheet.height]);
    this.sent++;
  }
}
