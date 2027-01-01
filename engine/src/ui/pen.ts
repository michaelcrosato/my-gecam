import { show, tongue } from '../core/tongue.ts';
import { pathOf } from '../input/icons.ts';
import type { Input } from '../input/input.ts';
import { controlsForAll, NAMED, onGlass, pressWord } from '../input/prompts.ts';
import { paintPlate, type Plate, plate } from './keys.ts';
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
/** One line; what stands in braces is an action, and the button for it is drawn there: `write(c, 'Hold {mist} to freeze', 60, 400)`. */
export const write = (c: Ink, text: string | number, x: number, y: number, o: Writing = {}): number => quietly(() => { const t = show('write', String(text)), bits = readers.length && t.includes('{') ? bitsOf(t, o) : null; return bits ? row(c, bits, x, y, o) : own.write(c, t, x, y, o); });

/** Who reads what is drawn right now, and with what in his hands: whoever lets a game draw says so, and afterwards puts back who it was before. */
let readers: readonly Input<any>[] = [];
export const readBy = (who: readonly Input<any>[]): readonly Input<any>[] => { const was = readers; readers = who; return was; };
/** Where a thumb goes, and the two ends of a rocker, as lines like those of icons.ts. Zoom has letters there. */
const WAYS: Readonly<Record<string, string>> = { swipeRight: 'M4 12H20M14 6l6 6-6 6', swipeLeft: 'M20 12H4M10 6l-6 6 6 6', swipeUp: 'M12 20V4M6 10l6-6 6 6', swipeDown: 'M12 4V20M6 14l6 6 6-6', 'rocker+': 'M12 5V19M5 12H19', 'rocker-': 'M5 12H19' };
/** A piece of a line: words, the plates of a button, or the line of the picture that a phone has for it. */
interface Bit { words?: string; plates?: readonly Plate[]; line?: string }
/** Null where no action is named. What is no action stays as it is written, braces and all. On a phone whatever has no picture is called by its name. */
function bitsOf(text: string, { size = 28, face = 'broadcast' }: Writing): readonly Bit[] | null {
  const [me] = readers, out: Bit[] = [], print = { high: Math.round(size * 1.08), font: own.FACE[face] ?? own.FACE.broadcast, track: 0.02 }, say = (t: string): void => { if (t.trim()) out.push({ words: t.trim() }); }; let from = 0, any = false;
  for (const { 0: tag, 1: id, 2: way = '', index } of text.matchAll(NAMED)) {
    if (!me!.typeOf(id!)) continue; const { name, def } = me!.need(id!, null, 'write'), icon = me!.device === 'touch' ? pathOf(name, def) : null; let all: Plate[][] = [], to = '';
    try { if (me!.device !== 'touch') all = controlsForAll(readers, id!, way).map((one) => one.map((k) => plate(k, print))); else if (way) to = onGlass(me!, id!, way, 'write'); } catch { continue; }
    any = true; say(text.slice(from, index)); from = index + tag.length; if (to) out.push(WAYS[to] ? { line: WAYS[to] } : { words: to.at(-1)! }); else if (me!.device === 'touch') out.push(icon ? { line: icon } : { words: show('action', def.label ?? name) });
    else { const hold = pressWord(me!, id!); if (hold && !/\b(?:hold|keep)\b/i.test(text)) out.push({ words: show('engine', hold) }); all.forEach((plates, i) => { if (i) out.push({ words: '/' }); out.push({ plates }); }); }
  }
  if (!any) return null; say(text.slice(from)); return tongue.dir === 'rtl' && flow(text) === 'rtl' ? out.reverse() : out;
}
function row(c: Ink, bits: readonly Bit[], x: number, y: number, o: Writing): number {
  const { size = 28, face = 'broadcast', align = 'left', width = own.W, edge = 'shadow', color = '#efefea' } = o, wide = (b: Bit): number => { if (b.plates) return b.plates.reduce((n, p) => n + p.w + 2, -2); if (b.line) return size * 1.15; c.save(); const w = own.fit(c, b.words!, face, size, 1e4, { track: 0.02, word: 0.1 }).width; c.restore(); return w; };
  const gap = size * 0.28, each = bits.map(wide), all = each.reduce((n, w) => n + w + gap, -gap), k = Math.min(1, width / all), total = all * k, depth = Math.max(2, Math.round(size / 9)); let at = 0;
  c.save(); c.translate(align === 'right' ? x - total : align === 'center' ? x - total / 2 : x, y); c.scale(k, k);
  bits.forEach((b, i) => {
    if (b.words !== undefined) own.write(c, b.words, at, 0, { ...o, align: 'left', width: 1e4 }); // it checks the options as well
    else if (b.plates) { let to = at; for (const p of b.plates) { paintPlate(c, p, to, -size * 0.36 - p.h / 2, edge === 'ring' ? { edge: 2 } : edge === 'shadow' ? { shadow: depth } : {}); to += p.w + 2; } }
    else { const s = (size * 1.15) / 24, line = new Path2D(b.line); c.save(); c.translate(at, -size * 0.36 - s * 12); c.scale(s, s); c.lineCap = c.lineJoin = 'round'; if (edge !== 'none') { c.strokeStyle = '#0a0a0a'; c.lineWidth = 6; c.stroke(line); } c.strokeStyle = color; c.lineWidth = 2.3; c.stroke(line); c.restore(); }
    at += each[i]! + gap;
  });
  c.restore(); return total;
}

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
