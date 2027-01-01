import { options } from '../core/errors.ts';
import { tongue } from '../core/tongue.ts';
import { BUILT, flow, foreign, type Rom, runs, spell, strange, wideOf } from './rom.ts';

/** Everything in a 4:3 picture is drawn in a space of 640 x 480 square units; the sheet stretches it to the 720 samples of a line. What other shapes have: space.ts. */
export const W = 640;
export const H = 480;
export type Ink = OffscreenCanvasRenderingContext2D;
/**
 * A canvas for writing, and its pen. It stays in the computer's own memory: all writing ends up in one sheet that is read out again for every change, and what the graphics card had painted would have to be fetched back from
 * there, while the page stands and waits until the card has got round to it.
 */
export const penOn = (w: number, h: number): Ink => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;

/** Families of the library's own fonts, each with something every computer has behind it. */
export const FACE = {
  broadcast: '"gc-broadcast", "Helvetica Neue", Helvetica, Arial, sans-serif',
  network: '"gc-network", "Helvetica Neue Condensed", "Arial Narrow", "gc-broadcast", Arial, sans-serif',
  race: '"gc-race", "Arial Black", Arial, sans-serif',
  gothic: '"gc-gothic-jp", "Hiragino Sans", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif',
  hand: '"gc-hand", "Marker Felt", "Segoe Print", cursive',
  typewriter: '"gc-typewriter", "Courier New", Courier, monospace',
  film: '"gc-film", Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif',
} as const;
export type Face = keyof typeof FACE;
/** Kana, or characters that Chinese has as well: Japanese, unless the player reads Chinese. */
export const isJapanese = (t: string): boolean => /[\u3040-\u30ff]/.test(t) || (/[\u3400-\u9fff]/.test(t) && !/^zh\b/i.test(tongue.lang));

/** The letters our own fonts have: those of western Europe, `broadcast` those of its east as well, `race` no accents at all. */
const WEST = /[A-Za-z\u00aa\u00b5\u00ba\u00c0-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e]/, HAS: Record<Face, RegExp> = { broadcast: /[A-Za-z\u00aa-\u017f]/, network: WEST, race: /[A-Za-z]/, gothic: /[A-Za-z\u3040-\u30ff\u3400-\u9fff]/, hand: WEST, typewriter: WEST, film: WEST };
/** What the device has in their place, as heavy and as slanted: what stands in front of the size, and the families. */
const DEVICE: Record<Face, readonly [style: string, families: string]> = {
  broadcast: ['700', '"Helvetica Neue", Helvetica, Arial, sans-serif'], network: ['700', '"Helvetica Neue Condensed", "Arial Narrow", Arial, sans-serif'], race: ['italic 900', '"Arial Black", Arial, sans-serif'],
  gothic: ['900', '"Hiragino Sans", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif'], hand: ['400', '"Marker Felt", "Segoe Print", cursive'], typewriter: ['700', '"Courier New", Courier, monospace'], film: ['600', 'Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif'],
};
/** Is there a letter in it that this font does not have? The Japanese one has five hundred characters, enough for what stands in games and not for a text somebody has translated. */
export const lacks = (face: Face, text: string): boolean => !/^[\x00-\x7f]*$/.test(text) && (text.normalize('NFC').match(/[\p{L}\p{M}]/gu) ?? []).some((c) => !HAS[face].test(c) || (face === 'gothic' && c > '\u3000' && /^ja\b/i.test(tongue.lang)));
/** The font for a text in this hand. A word in two kinds of letters looks broken, so one letter that ours lacks sets the whole line in the device's own. */
export const fontOf = (face: Face, size: number, text: string): string => (lacks(face, text) ? `${DEVICE[face][0]} ${size}px ${face === 'typewriter' && BUILT.test(text) ? 'sans-serif' /* no typewriter has them, and its wide space would stand between them */ : DEVICE[face][1]}` : `${size}px ${FACE[face]}`);
/** Letters that are joined or built on each other, as Arabic and Hindi ones: spread apart they would be torn. */
export { BUILT };

/** A pen that measures like the real one and leaves no trace: for trying out where things would stand. */
export function dryPen(real: Ink): Ink {
  const none = (): void => {}, shade = { addColorStop: none }, own: Record<string | symbol, unknown> = { measureText: (t: string) => real.measureText(t), getTransform: () => real.getTransform(), createLinearGradient: () => shade, createRadialGradient: () => shade };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : none), set: (o, k, v) => { o[k] = v; if (k === 'font' || k === 'letterSpacing' || k === 'wordSpacing') real[k] = v; return true; } }) as unknown as Ink;
}
/** One size of a character generator: a dot is `dx` units wide and `dy` lines high. Even lines, or the two fields would differ. */
export interface Size { rom: Rom; dx: number; dy: number }

/** Lettering of a machine: a colour, or white that shimmers. Composite tape cannot tell fine white detail from colour, so there it plays in pale pink, violet and green; `shimmer` 0..1 says how much. */
export type Paint = string | { readonly shimmer: number };
export const WHITE: Paint = '#efefef';
const HUES = [[255, 222, 214], [226, 205, 255], [206, 236, 255], [212, 255, 220], [255, 246, 206], [255, 212, 238]];

const kept = new Map<string, OffscreenCanvas>();
const hash = (t: string): number => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; };
/** One finished line, as samples of the sheet, `dense` of them to a unit. A clock changes one line a second; everything else is only laid down again. */
function lineOf(s: Size, text: string, paint: Paint, edge: string | null, dense: number, away: boolean): OffscreenCanvas {
  const key = `${away ? '!' : ''}${s.rom.w} ${(s.dx * dense).toFixed(3)} ${s.dy} ${typeof paint === 'string' ? paint : paint.shimmer.toFixed(2)} ${edge} ${text}`;
  let made = kept.get(key);
  if (made) { kept.delete(key); kept.set(key, made); return made; }
  const odd = away ? strange(s.rom, text, s.dx, s.dy, dense) : null, kx = odd ? 1 : dense * s.dx, dy = odd ? 1 : s.dy, e = odd ? 2 : 1, list = odd?.list ?? runs(s.rom, text), wide = Math.ceil(odd?.wide ?? [...text].length * s.rom.w * kx) + 6; // `e`: how far the black edge goes round it, in dots
  const c = penOn(wide, (s.rom.h + 2) * s.dy); made = c.canvas;
  c.translate(3, s.dy);
  if (edge) { c.fillStyle = edge; for (const r of list) c.fillRect((r.x - e) * kx, (r.y - e) * dy, (r.n + 2 * e) * kx, (1 + 2 * e) * dy); }
  if (typeof paint === 'string') c.fillStyle = paint;
  else {
    const g = c.createLinearGradient(0, 0, wide, 0), n = Math.max(2, Math.round(wide / 48)), from = hash(text);
    for (let i = 0; i <= n; i++) { const h = HUES[(from + i * 5) % 6]; g.addColorStop(i / n, `rgb(${h.map((v) => Math.min(255, Math.max(120, Math.round(240 + (v - 240) * paint.shimmer * 1.5)))).join(',')})`); }
    c.fillStyle = g;
  }
  for (const r of list) c.fillRect(r.x * kx, r.y * dy, r.n * kx, dy);
  kept.set(key, made);
  if (kept.size > 48) kept.delete(kept.keys().next().value!);
  return made;
}
/** Samples in a line of a 4:3 sheet. */
export const SHEET = 720;

/** How wide a line of generator lettering is. `line`: the whole one, where `text` is only a word of it: one letter in it that the generator lacks, and all of it is in the device's own. */
export const romWide = (s: Size, text: string, line = text): number => wideOf(s.rom, spell(s.rom, text, line), s.dx, s.dy, foreign(s.rom, line));
/** Draws a line of generator lettering with its hard black edge. `x` is the left or right end. Returns the width. */
export function romText(c: Ink, s: Size, text: string, x: number, y: number, o: { fill?: Paint; edge?: string | null; right?: boolean; centre?: boolean; /** The whole line, where `text` is only a word of it. */ line?: string } = {}): number {
  const t = spell(s.rom, text, o.line ?? text), away = foreign(s.rom, o.line ?? text), w = wideOf(s.rom, t, s.dx, s.dy, away), left = o.right ? x - w : o.centre ? x - w / 2 : x, m = c.getTransform();
  if (Math.abs(m.d - 1) > 0.01) { // no tape has lines as fine as this: it is a sheet of glass before the picture, and each dot is a small square on it
    c.save(); c.setTransform(1, 0, 0, m.d, 0, m.f); c.imageSmoothingEnabled = false; c.drawImage(lineOf(s, t, o.fill ?? WHITE, o.edge === undefined ? '#050505' : o.edge, m.a, away), Math.round(left * m.a + m.e) - 3, y - s.dy); c.restore(); return w;
  }
  // On whole samples and even lines, or the two fields would differ.
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(lineOf(s, t, o.fill ?? WHITE, o.edge === undefined ? '#050505' : o.edge, m.a > 0.8 ? m.a : SHEET / W, away), Math.round(left * m.a + m.e) - 3, 2 * Math.round((y + m.f) / 2) - s.dy);
  c.restore();
  return w;
}

/** Sets a font that makes `text` fit: first a smaller size down to `min`, then narrower letters, as a caption operator would. */
export function fit(c: Ink, text: string, face: Face, size: number, width: number, o: { min?: number; track?: number; word?: number } = {}): { size: number; squeeze: number; width: number } {
  const track = BUILT.test(text) ? 0 : o.track ?? 0, set = (s: number): number => { c.font = fontOf(face, s, text); c.letterSpacing = `${track * s}px`; c.wordSpacing = `${(o.word ?? 0) * s}px`; return c.measureText(text).width - track * s; };
  if (tongue.dir === 'rtl') { c.direction = flow(text); if (c.textAlign === 'start') c.textAlign = 'left'; } // where it begins is for whoever draws to say, and he means the left
  let s = size, w = set(s);
  if (w > width) { s = Math.max(o.min ?? size * 0.7, (size * width) / w); w = set(s); }
  const squeeze = Math.min(1, width / w);
  return { size: s, squeeze, width: w * squeeze };
}

/** Text with a hard shadow pulled out to the lower right, as character generators of the time did it. Returns the width. */
export function shadowText(c: Ink, text: string, x: number, y: number, fill: string | CanvasGradient, depth: number, squeeze = 1): number {
  c.save(); c.translate(x, y); c.scale(squeeze, 1);
  c.fillStyle = '#060606';
  for (let i = 1; i <= depth; i++) c.fillText(text, i / squeeze, i);
  c.fillStyle = fill; c.fillText(text, 0, 0);
  c.restore();
  return c.measureText(text).width * squeeze;
}

/** Text with a thick outline, one or two rings, for lettering that has to stand on any picture. Returns the width. */
export function ringText(c: Ink, text: string, x: number, y: number, fill: string | CanvasGradient, rings: readonly (readonly [string, number])[], squeeze = 1): number {
  c.save(); c.translate(x, y); c.scale(squeeze, 1); c.lineJoin = 'round'; c.miterLimit = 2;
  for (const [colour, w] of rings) { c.strokeStyle = colour; c.lineWidth = w; c.strokeText(text, 0, 0); }
  c.fillStyle = fill; c.fillText(text, 0, 0);
  c.restore();
  return c.measureText(text).width * squeeze;
}

export interface Writing {
  /** Capitals are 0.72 of it. Under 22 the tape eats them. Default 28. */
  size?: number;
  face?: Face;
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** At most this wide: first smaller letters, then narrower ones. */
  width?: number;
  /** What keeps it readable on any picture: a hard shadow (television, the default), a black ring (car videos), nothing (on a box of your own). */
  edge?: 'shadow' | 'ring' | 'none';
}
/** One line of lettering that survives the tape, for a game's own `g.ui.draw`: `write(c, 'WIND 14', 42, 316, { color: '#f6d31f' })`. `y` is the line it stands on. Returns the width it took, so the next word knows where to begin: `x += write(...) + 8`. */
export function write(c: Ink, text: string | number, x: number, y: number, o: Writing = {}): number {
  const v = options('write', o, { size: ['positive', 28], face: [Object.keys(FACE).join('|'), 'broadcast'], color: ['string', '#efefea'], align: ['left|center|right', 'left'], width: ['positive', W], edge: ['shadow|ring|none', 'shadow'] }) as Required<Writing>, t = String(text);
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const f = fit(c, t, v.face, v.size, v.width, { min: v.size * 0.7, track: 0.02, word: 0.1 }), left = v.align === 'right' ? x - f.width : v.align === 'center' ? x - f.width / 2 : x;
  if (v.edge === 'shadow') shadowText(c, t, left, y, v.color, Math.max(2, Math.round(v.size / 9)), f.squeeze);
  else ringText(c, t, left, y, v.color, v.edge === 'ring' ? [['#0a0a0a', Math.max(5, v.size * 0.2)]] : [], f.squeeze);
  c.restore();
  return f.width;
}

let scratch: OffscreenCanvas | null = null;
/** The bold sans with a little taken off all round: the medium weight programmes used for names. `thin` is in units. Returns the width. */
export function thinText(c: Ink, text: string, x: number, y: number, fill: string, thin: number, shadow: number, squeeze = 1, left = false): number {
  scratch ??= penOn(SHEET, 120).canvas;
  const s = scratch.getContext('2d')!, k = SHEET / W;
  s.reset(); s.setTransform(k * squeeze, 0, 0, 1, left ? 20 : 360, 80);
  s.font = c.font; s.direction = c.direction; s.letterSpacing = c.letterSpacing; s.wordSpacing = c.wordSpacing; s.textAlign = left ? 'left' : 'center'; s.lineJoin = 'round';
  s.fillStyle = fill; s.fillText(text, 0, 0); if (!lacks('broadcast', text)) { s.globalCompositeOperation = 'destination-out'; s.lineWidth = thin; s.strokeText(text, 0, 0); } // what the device has in its place is thin enough, and nothing would be left of it
  c.save(); if (shadow) { c.shadowColor = 'rgba(0,0,0,.9)'; c.shadowBlur = shadow; c.shadowOffsetX = 1.5; c.shadowOffsetY = 1.5; } for (let i = 0; i < (shadow ? 2 : 1); i++) c.drawImage(scratch, x - (left ? 20 / k : W / 2), y - 80, W, 120); c.restore();
  return c.measureText(text).width * squeeze;
}

/** 0 before and after, 1 in between, with soft or quick ends. */
export function presence(t: number, length: number, into: number, out: number): number {
  const a = into > 0 ? t / into : 1, b = out > 0 ? (length - t) / out : 1, k = Math.min(1, Math.max(0, Math.min(a, b)));
  return k * k * (3 - 2 * k);
}
