// A game draws its clock in every picture, and it goes to the graphics card only when it shows something else (ui/witness.ts). On a pen that leaves no trace.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Ink } from '../engine/src/ui/lettering.ts';
import { Witness } from '../engine/src/ui/witness.ts';

const G = globalThis as any, stops: string[] = [];
class Gradient { addColorStop(at: number, color: string): void { stops.push(`${at} ${color}`); } }
class Bitmap {}
/** As the browser's own: calls and colours belong to the kind, not to the pen. */
class Pen {
  readonly did: string[] = []; private color = '#000'; private type = '10px x';
  get fillStyle(): unknown { return this.color; } set fillStyle(v: any) { this.color = v; }
  get font(): string { return this.type; } set font(v: string) { this.type = v; }
  fillText(t: string, x: number, y: number): void { this.did.push(`${t} ${x} ${y}`); } fillRect(...a: number[]): void { this.did.push(a.join()); }
  setLineDash(l: number[]): void { this.did.push(`dash ${l}`); } drawImage(_: unknown, x: number, y: number): void { this.did.push(`image ${x} ${y}`); }
  createLinearGradient(): Gradient { return new Gradient(); } measureText(t: string): { width: number } { return { width: t.length * 5 }; }
}
describe('what a game draws itself', () => {
  const had = [G.CanvasGradient, G.ImageBitmap]; before(() => { G.CanvasGradient = Gradient; G.ImageBitmap = Bitmap; }); after(() => { [G.CanvasGradient, G.ImageBitmap] = had; });
  /** Draws each of these after the other and says which of them were news. */
  const news = (...all: ((c: any) => void)[]): boolean[] => { const pen = new Pen(), w = new Witness(pen as unknown as Ink); return all.map((draw) => { w.begin(); draw(pen); return w.end(); }); };
  const clock = (text: string, color = '#fff', x = 40) => (c: any): void => { c.font = '20px y'; c.fillStyle = color; if (c.measureText(text).width) c.fillText(text, x, 60); };

  test('is news once, and again when a letter, a colour or a place is other than before', () => {
    assert.deepEqual(news(clock('1:59'), clock('1:59'), clock('1:59'), clock('1:58'), clock('1:58'), clock('1:58', '#f00'), clock('1:58', '#f00'), clock('1:58', '#f00', 41), clock('1:58', '#f00', 41)), [true, false, false, true, false, true, false, true, false]);
  });
  test('is news when something is added, and when something is left out', () => {
    const both = (c: any): void => { clock('1:59')(c); c.fillRect(0, 0, 5, 5); }, none = (): void => {}; assert.deepEqual(news(clock('1:59'), both, both, clock('1:59'), clock('1:59'), none, none, clock('1:59')), [true, true, false, true, false, true, false, true]);
  });
  test('has lists in it that are looked into, and colours that run into each other', () => {
    const dash = (...l: number[]) => (c: any): void => c.setLineDash(l); assert.deepEqual(news(dash(4, 2), dash(4, 2), dash(4, 3), dash(4, 3), dash(4, 3, 1)), [true, false, true, false, true]);
    const sky = (to: string) => (c: any): void => { const g = c.createLinearGradient(0, 0, 0, 480); g.addColorStop(0, '#004'); g.addColorStop(1, to); c.fillStyle = g; c.fillRect(0, 0, 640, 480); }; stops.length = 0;
    assert.deepEqual(news(sky('#08f'), sky('#08f'), sky('#f80'), sky('#f80')), [true, false, true, false]); assert.equal(stops.length, 8, 'they get their colours all the same');
  });
  test('is always news with a canvas in it, which may have been drawn on, and with a picture only once', () => {
    const image = (what: object) => (c: any): void => c.drawImage(what, 3, 4), canvas = { width: 5 }, picture = new Bitmap(); assert.deepEqual(news(image(canvas), image(canvas), image(canvas)), [true, true, true]); assert.deepEqual(news(image(picture), image(picture), image(new Bitmap())), [true, false, true]);
  });
  test('is drawn all the same, each time, by the pen itself', () => {
    const pen = new Pen(), w = new Witness(pen as unknown as Ink); for (let i = 0; i < 3; i++) { w.begin(); clock('1:59', '#0f0')(pen); w.end(); } assert.deepEqual(pen.did, ['1:59 40 60', '1:59 40 60', '1:59 40 60']); assert.equal(pen.fillStyle, '#0f0'); assert.equal(pen.measureText('abc').width, 15);
  });
});
