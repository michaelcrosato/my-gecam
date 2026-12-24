import { type Rom, runs, spell } from './rom.ts';

/** Everything in the picture is drawn in a space of 640 x 480 square units; the sheet stretches it to the 720 samples of a line. */
export const W = 640;
export const H = 480;
export type Ink = OffscreenCanvasRenderingContext2D;

/** Families of the library's own fonts, each with something every computer has behind it. */
export const FACE = {
  broadcast: '"gc-broadcast", "Helvetica Neue", Helvetica, Arial, sans-serif',
  race: '"gc-race", "Arial Black", Arial, sans-serif',
  gothic: '"gc-gothic-jp", "Hiragino Sans", "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif',
  hand: '"gc-hand", "Marker Felt", "Segoe Print", cursive',
  typewriter: '"gc-typewriter", "Courier New", Courier, monospace',
  film: '"gc-film", Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif',
} as const;
export type Face = keyof typeof FACE;
export const isJapanese = (t: string): boolean => /[\u3040-\u30ff\u3400-\u9fff]/.test(t);

/** One size of a character generator: a dot is `dx` units wide and `dy` lines high. Even lines, or the two fields would differ. */
export interface Size { rom: Rom; dx: number; dy: number }

/** Composite tape cannot tell fine white detail from colour: white lettering shimmers in pale pink, violet and green. */
export function shimmer(c: Ink, strength: number, phase: number): CanvasGradient | string {
  if (strength < 0.05) return '#efefef';
  const g = c.createLinearGradient(0, 0, W, 0), hues = [[255, 222, 214], [226, 205, 255], [206, 236, 255], [212, 255, 220], [255, 246, 206], [255, 212, 238]];
  for (let i = 0; i <= 14; i++) { const h = hues[(((i * 5 + Math.floor(phase)) % 6) + 6) % 6]; g.addColorStop(i / 14, `rgb(${h.map((v) => Math.round(240 + (v - 240) * strength * 1.5)).map((v) => Math.min(255, Math.max(120, v))).join(',')})`); }
  return g;
}

/** Draws a line of generator lettering with its hard black edge. `x` is the left or right end. Returns the width. */
export function romText(c: Ink, s: Size, text: string, x: number, y: number, o: { fill?: string | CanvasGradient; edge?: string | null; right?: boolean; centre?: boolean } = {}): number {
  const t = spell(s.rom, text), w = [...t].length * s.rom.w * s.dx, left = o.right ? x - w : o.centre ? x - w / 2 : x, top = Math.round(y / 2) * 2, list = runs(s.rom, t);
  if (o.edge !== null) { c.fillStyle = o.edge ?? '#050505'; c.beginPath(); for (const r of list) c.rect(left + (r.x - 1) * s.dx, top + (r.y - 1) * s.dy, (r.n + 2) * s.dx, 3 * s.dy); c.fill(); }
  c.fillStyle = o.fill ?? '#efefef'; c.beginPath();
  for (const r of list) c.rect(left + r.x * s.dx, top + r.y * s.dy, r.n * s.dx, s.dy);
  c.fill();
  return w;
}

/** Sets a font that makes `text` fit: first a smaller size down to `min`, then narrower letters, as a caption operator would. */
export function fit(c: Ink, text: string, face: Face, size: number, width: number, o: { min?: number; track?: number; word?: number } = {}): { size: number; squeeze: number; width: number } {
  const set = (s: number): number => { c.font = `${s}px ${FACE[face]}`; c.letterSpacing = `${(o.track ?? 0) * s}px`; c.wordSpacing = `${(o.word ?? 0) * s}px`; return c.measureText(text).width - (o.track ?? 0) * s; };
  let s = size, w = set(s);
  if (w > width) { s = Math.max(o.min ?? size * 0.7, (size * width) / w); w = set(s); }
  const squeeze = Math.min(1, width / w);
  return { size: s, squeeze, width: w * squeeze };
}

/** Text with a hard shadow pulled out to the lower right, as character generators of the time did it. */
export function shadowText(c: Ink, text: string, x: number, y: number, fill: string | CanvasGradient, depth: number, squeeze = 1): void {
  c.save(); c.translate(x, y); c.scale(squeeze, 1);
  c.fillStyle = '#060606';
  for (let i = 1; i <= depth; i++) c.fillText(text, i / squeeze, i);
  c.fillStyle = fill; c.fillText(text, 0, 0);
  c.restore();
}

/** Text with a thick outline, one or two rings, for lettering that has to stand on any picture. */
export function ringText(c: Ink, text: string, x: number, y: number, fill: string | CanvasGradient, rings: readonly (readonly [string, number])[], squeeze = 1): void {
  c.save(); c.translate(x, y); c.scale(squeeze, 1); c.lineJoin = 'round'; c.miterLimit = 2;
  for (const [colour, w] of rings) { c.strokeStyle = colour; c.lineWidth = w; c.strokeText(text, 0, 0); }
  c.fillStyle = fill; c.fillText(text, 0, 0);
  c.restore();
}

let scratch: OffscreenCanvas | null = null;
/** The bold sans with a little taken off all round: the medium weight programmes used for names. `thin` is in units. */
export function thinText(c: Ink, text: string, x: number, y: number, fill: string, thin: number, shadow: number, squeeze = 1): void {
  scratch ??= new OffscreenCanvas(720, 120);
  const s = scratch.getContext('2d')!, k = 720 / W;
  s.reset(); s.setTransform(k * squeeze, 0, 0, 1, 360, 80);
  s.font = c.font; s.letterSpacing = c.letterSpacing; s.wordSpacing = c.wordSpacing; s.textAlign = 'center'; s.lineJoin = 'round';
  s.fillStyle = fill; s.fillText(text, 0, 0); s.globalCompositeOperation = 'destination-out'; s.lineWidth = thin; s.strokeText(text, 0, 0);
  c.save(); c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = shadow; c.shadowOffsetX = 1.5; c.shadowOffsetY = 1.5; c.drawImage(scratch, x - W / 2, y - 80, W, 120); c.restore();
}

/** 0 before and after, 1 in between, with soft or quick ends. */
export function presence(t: number, length: number, into: number, out: number): number {
  const a = into > 0 ? t / into : 1, b = out > 0 ? (length - t) / out : 1, k = Math.min(1, Math.max(0, Math.min(a, b)));
  return k * k * (3 - 2 * k);
}
