import { H, type Ink, SHEET, W } from './lettering.ts';

/** The transparent sheet the character generator writes on. It lies over the picture before the tape, so the tape softens it. */
export class Sheet {
  static readonly width = SHEET;
  static readonly height = 480;
  /** What stands still between changes, and the finished sheet when a game draws on top of it every picture. */
  private still = new OffscreenCanvas(Sheet.width, Sheet.height);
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
  /** Sends the sheet to the recorder, with a game's own drawing on top if there is one. That one gets the raw 720 x 480 samples. */
  send(own: ((c: Ink, time: number) => void) | null, time: number): void {
    let source = this.still;
    if (own) {
      this.moving ??= new OffscreenCanvas(Sheet.width, Sheet.height);
      const c = this.moving.getContext('2d')!;
      c.clearRect(0, 0, Sheet.width, Sheet.height); c.drawImage(this.still, 0, 0);
      c.save(); own(c, time); c.restore();
      source = this.moving;
    }
    this.device.queue.copyExternalImageToTexture({ source }, { texture: this.target, premultipliedAlpha: true }, [Sheet.width, Sheet.height]);
    this.sent++;
  }
}
