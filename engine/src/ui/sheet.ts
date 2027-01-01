import { H, type Ink, penOn, SHEET, W } from './lettering.ts';
import { handed } from './pen.ts';
import { BLOCK, boxesOf, type Rect } from './room.ts';
import type { Space } from './space.ts';
import { Witness } from './witness.ts';

/** A game's drawing is looked at in cells of half a block. */
const CELL = BLOCK / 2, NOTHING: readonly Rect[] = [];
/** What a game is told about the picture it draws on when it wants all of it: its size, and between which lines things are read well. In units of the picture. */
export interface Whole { readonly width: number; readonly height: number; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
/** How the 640 x 480 a game has drawn on lie on the picture: `k` times as large, moved by `x` and `y`. */
interface Lay { k: number; x: number; y: number }
const FLAT: Lay = { k: 1, x: 0, y: 0 };

/** The transparent sheet the character generator writes on. It lies over the picture before the tape, so the tape softens it. */
export class Sheet {
  readonly on: Space;
  /** What stands still between changes, a game's own drawing, and both together with what lies under them. */
  private still: OffscreenCanvas;
  private kept: OffscreenCanvas | HTMLCanvasElement | null = null;
  /** A game's own drawing lies on a sheet of glass before the picture and does not go through the tape. */
  private glass = false;
  private witness: Witness | null = null;
  /** A game has drawn something else than last time, or it lies somewhere else: it has to be sent. */
  news = false;
  private moving: OffscreenCanvas | null = null;
  private ink: Ink;
  /** Its pen, to measure with. */
  get pen(): Ink { return this.ink; }
  private device: GPUDevice;
  readonly target: GPUTexture;
  /**
   * An upright picture is narrower than the 640 units a game draws in by itself. Then it draws beside the picture, and all of it is laid on as one piece, from where it stands: what is
   * at the right edge stays at the right edge. It only gets smaller where it would not fit.
   */
  private readonly apart: boolean;
  private lay: Lay = FLAT;
  private whole = false;
  private grid: Ink | null = null;
  /** The size of what is looked at, in blocks across and down; twice as many cells. */
  private cols = 0;
  private rows = 0;
  private last = new Uint8Array(0);
  private both = new Uint8Array(0);
  /** The same by cells: what was there last time, and what has stayed. */
  private seen = new Uint8Array(0);
  private stays = new Uint8Array(0);
  private first = false;
  /** So many times it has been looked at since anything in it was other than before. */
  private calm = 0;
  /** Another drawing begins. */
  anew(): void { this.first = true; }
  /** Where a game's own drawing covers the picture: all of it as it was looked at last, and what had stood there the time before as well. What only passes by, like an arrow over a car, is in the first list alone. */
  now: readonly Rect[] = NOTHING;
  steady: readonly Rect[] = NOTHING;
  /** Pictures for which something was sent to the graphics card. */
  sent = 0;
  constructor(device: GPUDevice, target: GPUTexture, on: Space) { this.device = device; this.target = target; this.on = on; this.apart = on.W < W - 0.5; this.still = this.canvas(); this.ink = this.still.getContext('2d')!; }
  private canvas(): OffscreenCanvas { return penOn(this.on.samples, this.on.H).canvas; }
  /** Sets a pen to the units of the picture. */
  private units(c: Ink): void { c.setTransform(this.on.dense, 0, 0, 1, 0, 0); }

  /** Starts over and hands out a pen in units of the picture. */
  draw(paint: (c: Ink) => void): void {
    const c = wipe(this.still); // reset() would throw the canvas away and make a new one
    c.save(); this.units(c); paint(c); c.restore();
  }
  /** Where the origin of a game's own drawing lies on the picture, for places it is told of before it has drawn: the middle 640 x 480, the corner of the whole, or on an upright one the picture itself. */
  origin(whole: boolean): { x: number; y: number } { return { x: whole || this.apart ? 0 : this.on.own, y: 0 }; }
  /**
   * A game draws, on a sheet of its own that is kept until the next time. It gets raw samples, 720 x 480 of them as if the picture were 4:3: they are the middle of a wider one, and
   * whoever draws beyond them draws on the rest. With `whole` it gets units, and is told how many; so it does on a sheet of `glass` before the picture, which the tape never sees.
   */
  own(fn: (c: Ink, time: number, picture: Whole) => void, time: number, whole: boolean, glass: HTMLCanvasElement | null = null): void {
    if (glass) whole = true; if (this.glass && this.kept !== glass) this.blank(); // from now on through the tape, or on another sheet
    const { on } = this, apart = this.apart && !whole, [w, h] = glass ? [glass.width, glass.height] : [apart ? SHEET : on.samples, on.H]; this.first ||= !this.kept || this.whole !== whole; this.whole = whole;
    if (glass ? this.kept !== glass || this.cut !== w * 1e5 + h : this.kept?.width !== w || this.kept.height !== h) { const c = glass ? (glass.getContext('2d') as unknown as Ink) : penOn(w, h); this.kept = glass ?? c.canvas; this.glass = !!glass; this.cut = w * 1e5 + h; this.witness = new Witness(c); this.news = true; }
    this.witness!.begin(); const c = wipe(this.kept!); c.save(); if (glass) c.setTransform(w / on.W, 0, 0, h / on.H, 0, 0); else if (whole) this.units(c); else if (!apart) c.translate(Math.round((on.samples - SHEET) / 2), 0);
    handed(c, () => fn(c, time, { width: on.W, height: on.H, left: on.left, right: on.right, top: on.top, bottom: on.foot })); c.restore(); if (this.witness!.end()) { this.news = true; this.calm = 0; } if (glass) this.news = false; // the page shows it, and nobody has to send anything
  }
  private cut = 0;
  /**
   * Looks where that drawing is, on a shrunken copy. Costs about as much as the drawing itself: now and then, not every picture. `placed`: the game has asked where there is room and
   * drawn there, so on an upright picture its numbers are already those of the picture.
   */
  look(placed = false): void {
    if (!this.kept || (this.calm > 1 && !this.first)) return; this.calm++; // looked at twice as it is: nothing in it is only passing by
    const apart = this.apart && !this.whole, wide = (apart ? W : this.on.W) / CELL, high = this.on.H / CELL, cols = Math.ceil(wide / 2 - 0.01), rows = Math.ceil(high / 2 - 0.01), W2 = cols * 2, H2 = rows * 2;
    if (!this.grid || cols !== this.cols || rows !== this.rows) { this.cols = cols; this.rows = rows; this.grid = new OffscreenCanvas(W2, H2).getContext('2d', { willReadFrequently: true })!; this.last = new Uint8Array(cols * rows); this.both = new Uint8Array(cols * rows); this.seen = new Uint8Array(W2 * H2); this.stays = new Uint8Array(W2 * H2); this.first = true; }
    const c = this.grid, { last, both, seen, stays } = this;
    c.clearRect(0, 0, W2, H2); c.imageSmoothingQuality = 'high'; c.drawImage(this.kept, 0, 0, wide, high); // every dot counts, also those of a thin line
    const d = c.getImageData(0, 0, W2, H2).data, a = (x: number, y: number): number => d[(y * W2 + x) * 4 + 3];
    for (let i = 0; i < seen.length; i++) { const on = d[i * 4 + 3] > 14 ? 1 : 0; stays[i] = on & (this.first ? 1 : seen[i]); seen[i] = on; }
    for (let i = 0; i < last.length; i++) { const x = (i % cols) * 2, y = Math.floor(i / cols) * 2, on = a(x, y) + a(x + 1, y) + a(x, y + 1) + a(x + 1, y + 1) > 40 ? 1 : 0; both[i] = on & (this.first ? 1 : last[i]); last[i] = on; } // of a drawing that has just begun nobody knows yet what stays: all of it counts
    this.first = false;
    const now = boxesOf(last, cols), steady = boxesOf(both, cols), { k, x, y } = this.lay; this.lay = apart ? (placed ? FLAT : this.laid(seen, W2)) : FLAT; if (k !== this.lay.k || x !== this.lay.x || y !== this.lay.y) this.news = true;
    this.now = now.map((r) => this.moved(r)); this.steady = steady.map((r) => this.moved(r));
  }
  /** The third of the picture that piece belongs to, 0 left, 0.5 middle, 1 right, and whether to its foot. A text that gets longer does not make it change sides. */
  private side = 0.5; private low = false;
  /** Where it goes: with the third of the picture it stands in. */
  private laid(seen: Uint8Array, wide: number): Lay {
    let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1; for (let i = 0; i < seen.length; i++) if (seen[i]) { const x = i % wide, y = Math.floor(i / wide); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    if (x1 < 0) return FLAT; [x0, x1, y0, y1] = [x0, x1, y0, y1].map((v) => v * CELL);
    const { on } = this, mid = (x0 + x1) / 2 + (this.side - 0.5) * 60, side = (this.side = mid < W / 3 ? 0 : mid > (W * 2) / 3 ? 1 : 0.5), from = side === 0 ? Math.min(40, x0) : side === 1 ? Math.max(600, x1) : W / 2, to = side === 0 ? on.left : side === 1 ? on.right : on.W / 2;
    const wideAs = side === 0.5 ? Math.max(from - x0, x1 - from) * 2 : side ? from - x0 : x1 - from, k = Math.min(1, (on.right - on.left) / wideAs); this.low = (y0 + y1) / 2 > H / 2 + (this.low ? -30 : 30);
    return { k, x: to - from * k, y: this.low ? on.low - H * k : on.high };
  }
  private moved(r: Rect): Rect { const { k, x, y } = this.lay; return this.lay === FLAT ? r : { ...r, x0: r.x0 * k + x, x1: r.x1 * k + x, y0: r.y0 * k + y, y1: r.y1 * k + y }; }
  /** Does that drawing reach into this box? By cells, so that what only stands close to it does not count. */
  under(r: Rect): boolean {
    if (!this.steady.length) return false; // nothing, or scenery
    const { k, x: dx, y: dy } = this.lay, x0 = (r.x0 - dx) / k, x1 = (r.x1 - dx) / k, y0 = (r.y0 - dy) / k, y1 = (r.y1 - dy) / k, wide = this.cols * 2, high = this.rows * 2;
    const from = (v: number): number => Math.max(0, Math.ceil((v + 3) / CELL - 0.5 - 1e-6)), short = (i: number, v: number): boolean => (i + 0.5) * CELL < v - 3 - 1e-6; // a tie counts the same wherever the drawing has been moved to
    for (let y = from(y0); y < high && short(y, y1); y++) for (let x = from(x0); x < wide && short(x, x1); x++) if (this.stays[y * wide + x]) return true;
    return false;
  }
  /** The game has stopped drawing. */
  blank(): void { if (this.now === NOTHING && !this.kept) return; if (this.glass && this.kept) wipe(this.kept); this.glass = false; this.kept = this.witness = null; this.last.fill(0); this.seen.fill(0); this.now = this.steady = NOTHING; this.lay = FLAT; this.side = 0.5; this.low = false; }
  /** How many times in a row the browser has not taken it. */
  private refused = 0;
  /** Sends the sheet to the recorder, with a game's own drawing on top if it has one. `under` goes below everything, in our own units: paper in front of the lens. */
  send(own: boolean, under: ((c: Ink) => void) | null = null): void {
    let source = this.still; const { on, lay } = this, kept = this.glass ? null : (this.kept as OffscreenCanvas | null);
    if ((own && kept) || under) {
      const c = wipe((source = this.moving ??= this.canvas()));
      if (under) { c.save(); this.units(c); under(c); c.restore(); }
      c.drawImage(this.still, 0, 0);
      if (own && kept) { if (kept.width === on.samples) c.drawImage(kept, 0, 0); else { c.save(); this.units(c); c.drawImage(kept, lay.x, 2 * Math.round(lay.y / 2), W * lay.k, on.H * lay.k); c.restore(); } } // on even lines, or the two fields would differ
    }
    // Short of memory for a moment, the browser cannot hand the sheet over and throws. The last one stays in the picture then, and the next picture tries again: no game has to stop for that.
    try { this.device.queue.copyExternalImageToTexture({ source }, { texture: this.target, premultipliedAlpha: true }, [on.samples, on.H]); this.refused = 0; } catch (e) { if (++this.refused > 120) throw e; this.news = true; return; }
    this.sent++; this.news = false;
  }
}
const wipe = (s: OffscreenCanvas | HTMLCanvasElement): Ink => { const c = s.getContext('2d') as Ink; c.clearRect(0, 0, s.width, s.height); return c; };
