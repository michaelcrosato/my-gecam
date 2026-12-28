import type { Control } from '../input/prompts.ts';
import { FACE, type Ink, penOn } from './lettering.ts';
import { DISPLAY, dots, spell } from './rom.ts';

/**
 * Buttons as a character generator of the time would have drawn them: a light plate with a dark sign on it, no colours, so that worn tape leaves them readable from across the room. One drawing for all
 * machines; those that write in dots get it in dots.
 */
export interface Plate { sheet: OffscreenCanvas; /** Units wide and high. */ w: number; h: number; /** The same in black. */ dark?: OffscreenCanvas }
/** How it is drawn: in dots of this size, or smoothly; with which letters. */
export interface Print { high: number; dot?: { dx: number; dy: number }; font: string; /** Room between two letters, in parts of their size. */ track?: number }

const LIGHT = '#ecebe6', DARK = '#08090b', TURN = Math.PI * 2;
/** Samples and lines a unit gets in a smooth drawing. */
const FINE = 3;
type Way = 'up' | 'down' | 'left' | 'right';
const WAYS: Record<Way, number> = { up: -Math.PI / 2, right: 0, down: Math.PI / 2, left: Math.PI }, ARROWS: Record<string, Way> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const XBOX: Record<string, string> = { cross: 'A', circle: 'B', square: 'X', triangle: 'Y', L1: 'LB', R1: 'RB', L2: 'LT', R2: 'RT', L3: 'LS', R3: 'RS' };

/** Capitals, as they are printed on keys: but nobody prints SS on the key for a sharp s. */
const capitals = (t: string): string => { const up = t.toUpperCase(); return [...up].length === [...t].length ? up : t; };
/** What stands on a button as letters; '' where it is a sign. */
function letters({ control, style, label }: Control): string {
  if (control in ARROWS || /^(Mouse|Wheel)|^mouse movement/.test(control)) return '';
  if (label !== undefined || /^(Key|Digit|Numpad|F\d)/.test(control)) return capitals(label ?? control.replace(/^(Key|Digit)/, ''));
  if (style === 'xbox' && XBOX[control]) return XBOX[control];
  return /^[LR][123]$/.test(control) ? control : /^(left|right)Stick/.test(control) ? control[0].toUpperCase() : control === 'ps' ? 'PS' : /^fn/.test(control) ? 'FN' : /^paddle/.test(control) ? (control === 'paddleLeft' ? 'LP' : 'RP') : '';
}

interface Pen { c: OffscreenCanvasRenderingContext2D; h: number }
const round = ({ c }: Pen, x: number, y: number, w: number, h: number, r: number, fill = LIGHT): void => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const disc = ({ c }: Pen, x: number, y: number, r: number, fill = LIGHT): void => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TURN); c.fill(); };
const line = ({ c }: Pen, points: readonly number[], wide: number, ink = DARK, close = false): void => { c.strokeStyle = ink; c.lineWidth = wide; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.beginPath(); for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]); if (close) c.closePath(); c.stroke(); };
const arrow = ({ c }: Pen, x: number, y: number, r: number, way: Way, fill = DARK): void => { c.save(); c.translate(x, y); c.rotate(WAYS[way]); c.fillStyle = fill; c.beginPath(); c.moveTo(r * 0.8, 0); c.lineTo(-r * 0.6, -r); c.lineTo(-r * 0.6, r); c.closePath(); c.fill(); c.restore(); };

/** Signs that are no letters, and how wide they are for their height. */
const SIGNS: Record<string, readonly [wide: number, draw: (p: Pen, w: number) => void]> = {
  cross: [1, (p, w) => { const m = w / 2, r = w * 0.2; disc(p, m, p.h / 2, m); line(p, [m - r, p.h / 2 - r, m + r, p.h / 2 + r], w * 0.115); line(p, [m + r, p.h / 2 - r, m - r, p.h / 2 + r], w * 0.115); }],
  circle: [1, (p, w) => { disc(p, w / 2, p.h / 2, w / 2); p.c.strokeStyle = DARK; p.c.lineWidth = w * 0.105; p.c.beginPath(); p.c.arc(w / 2, p.h / 2, w * 0.215, 0, TURN); p.c.stroke(); }],
  // Four full corners, and uprights heavier than what lies between them: a tape smears everything to the right, and with a thin right side it read as a D.
  square: [1, (p, w) => { const m = w / 2, y = p.h / 2, r = w * 0.275; disc(p, m, y, m); p.c.fillStyle = DARK; p.c.fillRect(m - r, y - r, r * 2, r * 2); p.c.fillStyle = LIGHT; p.c.fillRect(m - w * 0.12, y - w * 0.155, w * 0.24, w * 0.31); }],
  triangle: [1, (p, w) => { const m = w / 2, r = w * 0.235; disc(p, m, p.h / 2, m); line(p, [m, p.h / 2 - r * 1.08, m + r, p.h / 2 + r * 0.72, m - r, p.h / 2 + r * 0.72], w * 0.1, DARK, true); }],
  options: [1, (p, w) => { disc(p, w / 2, p.h / 2, w / 2); for (const k of [-1, 0, 1]) line(p, [w * 0.27, p.h / 2 + k * p.h * 0.165, w * 0.73, p.h / 2 + k * p.h * 0.165], p.h * 0.08); }],
  create: [1, (p, w) => { disc(p, w / 2, p.h / 2, w / 2); line(p, [w / 2, p.h * 0.24, w / 2, p.h * 0.5], w * 0.085); line(p, [w * 0.26, p.h * 0.32, w * 0.39, p.h * 0.53], w * 0.085); line(p, [w * 0.74, p.h * 0.32, w * 0.61, p.h * 0.53], w * 0.085); line(p, [w * 0.3, p.h * 0.7, w * 0.7, p.h * 0.7], w * 0.085); }],
  view: [1, (p, w) => { const { h } = p, t = w * 0.075; disc(p, w / 2, h / 2, w / 2); line(p, [w * 0.4, h * 0.58, w * 0.26, h * 0.58, w * 0.26, h * 0.28, w * 0.6, h * 0.28, w * 0.6, h * 0.4], t); line(p, [w * 0.42, h * 0.44, w * 0.74, h * 0.44, w * 0.74, h * 0.73, w * 0.42, h * 0.73], t, DARK, true); }],
  touchpad: [1.42, (p, w) => { round(p, 0, p.h * 0.1, w, p.h * 0.8, p.h * 0.14); disc(p, w / 2, p.h / 2, p.h * 0.13, DARK); p.c.strokeStyle = DARK; p.c.lineWidth = p.h * 0.07; p.c.beginPath(); p.c.arc(w / 2, p.h / 2, p.h * 0.26, 0, TURN); p.c.stroke(); }],
  mic: [1, (p, w) => { disc(p, w / 2, p.h / 2, w / 2); const { c, h } = p; round(p, w * 0.39, h * 0.14, w * 0.22, h * 0.4, w * 0.11, DARK); c.strokeStyle = DARK; c.lineWidth = w * 0.075; c.beginPath(); c.arc(w / 2, h * 0.42, w * 0.23, 0.08 * Math.PI, 0.92 * Math.PI); c.stroke(); line(p, [w / 2, h * 0.64, w / 2, h * 0.8], w * 0.09); line(p, [w * 0.34, h * 0.81, w * 0.66, h * 0.81], w * 0.075); }],
};
/** A cross of four arms, with an arrow on the one that is meant. */
const dpad = (p: Pen, w: number, way: Way | null): void => {
  const a = w * 0.21, m = w / 2, y = p.h / 2; round(p, m - a, y - m, a * 2, w, w * 0.06); round(p, 0, y - a, w, a * 2, w * 0.06);
  for (const n of way ? [way] : (Object.keys(WAYS) as Way[])) { const far = w * (way ? 0.28 : 0.33); arrow(p, m + Math.round(Math.cos(WAYS[n])) * far, y + Math.round(Math.sin(WAYS[n])) * far, w * (way ? 0.185 : 0.11), n); }
};
/** A mouse from above, and the part of it that is meant. */
function mouse(p: Pen, x: number, w: number, part: string): void {
  const { h, c } = p, m = x + w / 2, rim = w * 0.12; round(p, x, h * 0.02, w, h * 0.96, w * 0.46);
  // The part that is meant is dark, and a light rim stays round it: on a dark picture a mouse with a dark corner would look like a broken one.
  if (part === 'MouseLeft' || part === 'MouseRight') { c.save(); c.beginPath(); c.roundRect(x + rim, h * 0.02 + rim, w - rim * 2, h * 0.96 - rim * 2, w * 0.36); c.clip(); c.fillStyle = DARK; c.fillRect(part === 'MouseLeft' ? x : m + w * 0.05, 0, w * 0.45, h * 0.43); c.restore(); }
  line(p, [x + rim * 0.6, h * 0.49, x + w - rim * 0.6, h * 0.49], h * 0.05); if (part === 'MouseBack' || part === 'MouseForward') round(p, x + w * 0.04, h * (part === 'MouseBack' ? 0.6 : 0.3), w * 0.2, h * 0.24, w * 0.08, DARK); if (part === 'MouseMiddle' || /^Wheel/.test(part)) round(p, m - w * 0.12, h * 0.12, w * 0.24, h * 0.28, w * 0.1, DARK); else line(p, [m, h * 0.04, m, h * 0.49], w * 0.07);
}

const made = new Map<string, Plate>();
/** The picture of one control, drawn once. */
export function plate(k: Control, print: Print): Plate {
  const key = JSON.stringify([k.control, k.style, k.label, print]), had = made.get(key); if (had) return had;
  const { high: h, dot } = print, control = k.control === 'create' && k.style === 'xbox' ? 'view' : k.control, text = letters(k), type = text !== '' && (!dot || [...text].some((c) => c !== ' ' && !dots(DISPLAY, c))), mark = text.length === 1 && !/[\p{L}\p{N}]/u.test(text), size = type ? h * (mark ? 1 : 0.68) : 0, stick = /^(?:left|right)Stick(?:\.(\w+))?$/.exec(control), way = (ARROWS[control] ?? (control in WAYS ? control : (stick?.[1] ?? '') in WAYS ? stick![1] : /^mouse movement\.(\w+)$/.exec(control)?.[1] ?? null)) as Way | null, measure = new OffscreenCanvas(4, 4).getContext('2d')!;
  measure.font = dot ? `700 ${size}px ${FACE.gothic}` : `${size}px ${print.font}`; measure.letterSpacing = `${(print.track ?? 0) * size}px`;
  const wideText = type ? measure.measureText(text).width - (print.track ?? 0) * size : dot ? spell(DISPLAY, text).length * DISPLAY.w * dot.dx : 0, disced = /^[LR]3$|^fn|^ps$/.test(control) || stick !== null || (k.style === 'xbox' && /^(cross|circle|square|triangle)$/.test(control));
  const both = stick?.[1] === 'y', sides = stick?.[1] === 'x' ? 2 : both || ((stick || /^mouse movement\./.test(control)) && way) ? 1 : control === 'mouse movement' ? 2 : 0, side = sides * h * 0.36, body = text ? (disced ? Math.max(h, wideText + h * 0.3) : Math.max(h * 0.86, wideText + h * 0.36)) : /^(Mouse|mouse|Wheel)/.test(control) ? h * 0.72 + (/^Wheel/.test(control) ? h * 0.52 : 0) : SIGNS[control] ? h * SIGNS[control][0] : h, w = body + side;
  // In dots: one pixel each. Smooth: three to a unit, and the sheet makes less of them.
  const sx = dot ? 1 / dot.dx : FINE, sy = dot ? 1 / dot.dy : FINE, W = Math.max(1, Math.round(w * sx)), H = Math.max(1, Math.round(h * sy)), c = penOn(W, H), sheet = c.canvas, p: Pen = { c, h };
  c.scale(sx, sy); const x0 = sides === 2 || (sides === 1 && way === 'left') ? h * 0.36 : 0;
  if (way && !stick && control in ARROWS) { round(p, 0, 0, w, h, h * 0.16); arrow(p, w / 2, h / 2, h * 0.27, way); }
  else if (way && control in WAYS) dpad(p, w, way); else if (control === 'dpad') dpad(p, w, null);
  else if (/^(Mouse|mouse|Wheel)/.test(control)) { mouse(p, x0, h * 0.72, control); if (/^Wheel/.test(control)) { const up = control === 'WheelUp', x = h * 1; line(p, [x, h * 0.2, x, h * 0.8], h * 0.09, LIGHT); arrow(p, x, up ? h * 0.24 : h * 0.76, h * 0.2, up ? 'up' : 'down', LIGHT); } if (sides === 2) { arrow(p, h * 0.14, h / 2, h * 0.17, 'left', LIGHT); arrow(p, w - h * 0.14, h / 2, h * 0.17, 'right', LIGHT); } else if (sides) arrow(p, way === 'left' ? h * 0.14 : w - h * 0.14, h / 2, h * 0.17, way!, LIGHT); }
  else if (text) { if (disced) round(p, x0, 0, body, h, h / 2); else round(p, x0, h * 0.02, body, h * 0.96, h * 0.17); if (sides === 2) { arrow(p, h * 0.14, h / 2, h * 0.19, 'left', LIGHT); arrow(p, w - h * 0.14, h / 2, h * 0.19, 'right', LIGHT); } else if (both) { arrow(p, w - h * 0.14, h * 0.27, h * 0.17, 'up', LIGHT); arrow(p, w - h * 0.14, h * 0.73, h * 0.17, 'down', LIGHT); } else if (sides) arrow(p, way === 'left' ? h * 0.14 : w - h * 0.14, h / 2, h * 0.19, way!, LIGHT); }
  else if (SIGNS[control]) SIGNS[control][1](p, body); else round(p, 0, 0, w, h, h * 0.17);
  if (type) {
    c.font = measure.font; c.letterSpacing = measure.letterSpacing; c.fillStyle = DARK; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; const m = c.measureText(text), rise = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, base = h / 2 + h * 0.68 * 0.36;
    // A sign stands in the middle of its key; a comma and a period stand low, as they do beside letters: in the middle a comma is an apostrophe.
    c.fillText(text, x0 + (body - wideText) / 2, !mark ? base : rise > size * 0.15 ? h / 2 + rise : Math.min(base, h * 0.9 - m.actualBoundingBoxDescent));
  }
  if (dot) { // every dot is on or off, and light or dark
    const d = c.getImageData(0, 0, W, H), a = d.data; for (let i = 0; i < a.length; i += 4) { const on = a[i + 3] > 127, light = a[i] > 120; for (let j = 0; j < 3; j++) a[i + j] = light ? 236 : 8; a[i + 3] = on ? 255 : 0; }
    const t = type ? '' : spell(DISPLAY, text), from = Math.round((x0 + body / 2) * sx - (t.length * DISPLAY.w) / 2) + 1, down = Math.round((H - DISPLAY.h) / 2) - (/^[,.]$/.test(t) ? 3 : 0); [...t].forEach((ch, n) => dots(DISPLAY, ch)?.forEach((bits, y) => { for (let x = 0; x < DISPLAY.w; x++) if (bits & (1 << x)) { const i = ((y + down) * W + from + n * DISPLAY.w + x) * 4; if (i >= 0 && i < a.length) a[i] = a[i + 1] = a[i + 2] = 8; } })); c.putImageData(d, 0, 0);
  }
  const out = { sheet, w, h }; if (made.size > 200) made.clear(); made.set(key, out); return out;
}
/** The same all in black, for its rim. Kept: a filter would do it too, but it takes the whole sheet for each stroke, two thousandths of a second every time. */
function darkOf(p: Plate): OffscreenCanvas {
  if (!p.dark) { const { width, height } = p.sheet, c = penOn(width, height); p.dark = c.canvas; c.drawImage(p.sheet, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#000'; c.fillRect(0, 0, width, height); } return p.dark;
}
/** Lays it down, its upper left corner at `x`, `y`, on whole samples and even lines like everything a machine writes. `edge`: a dark rim of so many units, or a hard shadow to the lower right. */
export function paintPlate(c: Ink, p: Plate, x: number, y: number, { edge = 0, shadow = 0, dots: on = false }: { edge?: number; shadow?: number; dots?: boolean } = {}): void {
  c.save(); const m = c.getTransform(), left = (Math.round(x * m.a + m.e) - m.e) / m.a, top = on ? 2 * Math.round((y + m.f) / 2) - m.f : y; c.imageSmoothingEnabled = !on; c.imageSmoothingQuality = 'high';
  if (edge || shadow) { const dark = darkOf(p); for (const [dx, dy] of edge ? [[-edge, 0], [edge, 0], [0, -edge], [0, edge]] : Array.from({ length: shadow }, (_, i) => [i + 1, i + 1])) c.drawImage(dark, left + dx, top + dy, p.w, p.h); }
  c.drawImage(p.sheet, left, top, p.w, p.h); c.restore();
}
