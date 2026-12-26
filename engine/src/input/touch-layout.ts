// Where the picture and the thumbs go. Pure numbers in CSS pixels, so every screen size can be tested without a phone.
import { InputError, needNumber } from './errors.ts';
import type { Box } from './menu.ts';

export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Spot { x: number; y: number; r: number }
export interface TouchLayout {
  kind: 'portrait' | 'landscape';
  /** 4:3 (or the given shape). Portrait: full width at the top. Landscape: full height in the centre. */
  picture: Box;
  /** A finger that lands here becomes the stick; anywhere else it looks around. */
  stickZone: Box;
  /** Where the resting stick is drawn, and its radius. */
  stick: Spot;
  /** Right thumb: the main button first, the others fan out within reach. */
  buttons: Spot[];
  /** Small buttons at the top edge, away from the thumbs: pause first. */
  corner: Spot[];
  /** Pop-up actions: distance of the first one from the right and bottom edge. Portrait stacks them upwards, landscape puts them in a row to the left. */
  offers: { right: number; bottom: number };
  /** Messages sit over the picture's lower part. */
  notes: Box;
}
export const MAX_BUTTONS = 6;
export const OFFER_HEIGHT = 54;
/** Positions round the main button, in units of its radius: the nearest four are within a thumb's sweep. */
type Fan = readonly (readonly [number, number, number])[];
const WIDE: Fan = [[0, 0, 1], [-2.05, 0.45, 0.72], [-1.5, -1.45, 0.72], [0.3, -2.05, 0.72], [-3.45, -0.75, 0.66], [-1.15, 2.05, 0.66]];
/** Portrait leaves the left half to the stick, so the last two go below instead of further in. */
const TALL: Fan = [[0, 0, 1], [-2.05, 0.45, 0.72], [-1.5, -1.45, 0.72], [0.3, -2.05, 0.72], [-1.25, 2.1, 0.66], [0.5, 2.05, 0.66]];

/** How much larger or smaller than usual the player wants his buttons. */
export const SIZES = { small: 0.84, normal: 1, large: 1.25 } as const;
/** `size`: larger ones shrink until nothing lies on anything else. */
export function touchLayout(width: number, height: number, safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 }, buttons = 1, aspect = 4 / 3, size = 1): TouchLayout {
  for (let k = size; ; k -= 0.03) { const l = laid(width, height, safe, buttons, aspect, Math.max(k, Math.min(size, 1))); if (k <= 1 || !crowded(l)) return l; }
}
function crowded(l: TouchLayout): boolean {
  const all = [...l.buttons, ...l.corner.slice(0, 2), l.stick], z = l.stickZone;
  return l.buttons.some((b) => b.x - b.r < z.x + z.w && b.y + b.r > z.y) || all.some((a, i) => all.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + 2)) || (l.kind === 'portrait' && l.buttons.some((b) => b.y - b.r < l.picture.y + l.picture.h));
}
function laid(width: number, height: number, safe: Insets, buttons: number, aspect: number, size: number): TouchLayout {
  needNumber('Screen width', width, 200, 10000, ' CSS px'); needNumber('Screen height', height, 200, 10000, ' CSS px');
  if (buttons < 0 || buttons > MAX_BUTTONS) throw new InputError(`${buttons} touch buttons do not fit under one thumb.`, `Keep ${MAX_BUTTONS} or fewer. Show the rest only when they matter with prompts.offer(), or let an assist do them.`);
  let u = Math.max(33.5, Math.max(34, Math.min(52, Math.min(width, height) * 0.108)) * size); // main button radius: 42 px on a phone, at least 11 mm across
  const inner = { l: safe.left, r: width - safe.right, t: safe.top, b: height - safe.bottom };
  const box = (x: number, y: number, r: number): Spot => ({ x: Math.min(inner.r - r - 8, Math.max(inner.l + r + 8, x)), y: Math.min(inner.b - r - 8, Math.max(inner.t + r + 8, y)), r });
  if (height > width) {
    const w = width; const h = Math.min(w / aspect, (inner.b - inner.t) * 0.62); const pw = h * aspect;
    const picture = { x: (width - pw) / 2, y: inner.t, w: pw, h };
    const top = picture.y + h; const room = inner.b - top;
    u = Math.min(u, room / 7); // nearly square screens (foldables) leave little room below the picture
    const y = top + room * 0.6; // where thumbs rest when both hands hold the phone near its lower third
    const main = box(inner.r - u * 1.75, y, u);
    const spots = TALL.slice(0, buttons).map(([dx, dy, k]) => box(main.x + dx * u, main.y + dy * u, k * u));
    return {
      kind: 'portrait', picture, stickZone: { x: 0, y: top + 56, w: width * 0.46, h: height - top - 56 }, stick: box(inner.l + u * 2.15, y, u * 1.35),
      buttons: spots,
      corner: [0, 1, 2].map((i) => ({ x: inner.l + 30 + i * 52, y: top + 30, r: 22 })), // left, so the pop-ups have the right side
      offers: { right: 14 + safe.right, bottom: height - Math.min(main.y - main.r, ...spots.map((s) => s.y - s.r)) + 12 },
      notes: { x: 12, y: picture.y + h * 0.62, w: width - 24, h: h * 0.38 },
    };
  }
  const h = height; const w = Math.min(h * aspect, width); const picture = { x: (width - w) / 2, y: (height - w / aspect) / 2, w, h: w / aspect };
  const main = box(inner.r - u * 1.55, height * 0.66, u);
  const spots = WIDE.slice(0, buttons).map(([dx, dy, k]) => box(main.x + dx * u, main.y + dy * u, k * u));
  const bottom = Math.max(safe.bottom + 14, height - (main.y + main.r + 20 + OFFER_HEIGHT)); // just under the buttons, also on a tablet
  const low = spots.filter((s) => s.y + s.r > height - bottom - OFFER_HEIGHT - 6);
  return {
    kind: 'landscape', picture, stickZone: { x: 0, y: height * 0.18, w: Math.max(picture.x + u * 1.5, width * 0.3), h: height * 0.82 }, stick: box(inner.l + u * 1.75, height * 0.66, u * 1.35),
    buttons: spots,
    corner: [0, 1, 2].map((i) => ({ x: inner.r - 30, y: inner.t + 30 + i * 50, r: 22 })),
    offers: { right: width - Math.min(inner.r - 14, ...low.map((s) => s.x - s.r - 12)), bottom },
    notes: { x: picture.x + picture.w * 0.1, y: picture.y + picture.h * 0.66, w: picture.w * 0.8, h: picture.h * 0.3 },
  };
}
/** Largest box of the given shape inside the screen, centred: the layout for pads and mouse, on TVs and monitors. */
export function fitPicture(width: number, height: number, aspect = 4 / 3): Box {
  const w = Math.min(width, height * aspect); const h = w / aspect; return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}
