import { show, tongue } from '../core/tongue.ts';
import * as own from './lettering.ts';
import type { Ink, Size, Writing } from './lettering.ts';
import { flow } from './rom.ts';

// What games write and draw themselves. They hand over words in the language they are written in, and each finds its line here, before anything is measured. The functions of lettering.ts
// take words that have been through that already: so while one of them draws, the pen asks no more.
let ours = false;
const quietly = <T>(draw: () => T): T => { const was = ours; ours = true; try { return draw(); } finally { ours = was; } };
/** What stands on a thing in the picture, chalk on a slate, code on a screen, the plate of a car, is part of the picture: `g.ui.draw((c) => sign(() => { ... }))`. It stays as it is written, and nobody has to translate it. */
export const sign = <T>(draw: () => T): T => quietly(draw);
/** Looks the words up first, and leaves the rest to our own function. */
const told = <A extends unknown[], R>(f: (c: Ink, text: string, ...more: A) => R) => (c: Ink, text: string, ...more: A): R => quietly(() => f(c, show('write', text), ...more));

export const fit = told(own.fit), shadowText = told(own.shadowText), ringText = told(own.ringText), thinText = told(own.thinText);
export const romText = (c: Ink, s: Size, text: string, x: number, y: number, o: Parameters<typeof own.romText>[5] = {}): number => own.romText(c, s, show('write', text), x, y, o);
export const write = (c: Ink, text: string | number, x: number, y: number, o: Writing = {}): number => quietly(() => own.write(c, show('write', String(text)), x, y, o));

/** While a game draws with this pen, what it writes with `fillText` and `strokeText` is in the player's language, and is measured in it as well. Where it begins or ends stays where the game put it. */
export function handed<T>(c: Ink, draw: () => T): T {
  const { fillText, strokeText, measureText } = c, said = (t: unknown): string => (ours ? String(t) : show('draw', String(t)));
  const put = (f: typeof fillText) => (t: string, ...at: [x: number, y: number, wide?: number]): void => {
    const text = said(t); if (ours || tongue.dir === 'ltr' || flow(text) === 'ltr') return f.call(c, text, ...at);
    const { direction, textAlign } = c; c.textAlign = textAlign === 'start' ? 'left' : textAlign === 'end' ? 'right' : textAlign; c.direction = 'rtl'; f.call(c, text, ...at); c.direction = direction; c.textAlign = textAlign;
  };
  c.fillText = put(fillText); c.strokeText = put(strokeText); c.measureText = (t) => measureText.call(c, said(t));
  try { return draw(); } finally { Object.assign(c, { fillText, strokeText, measureText }); }
}
