// Where the picture and the thumbs go. Pure numbers in CSS pixels, so every screen size can be tested without a phone.
import { InputError, needNumber } from './errors.ts';
import type { Box } from './menu.ts';

export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Spot { x: number; y: number; r: number }
export interface TouchLayout {
  kind: 'portrait' | 'landscape';
  /** The whole screen, and the controls lie over it. With a shape of its own: portrait full width at the top, landscape full height in the centre, and the controls beside it where there is room. */
  picture: Box;
  /** What notch, home bar and controls take from the edges of a picture that fills the screen: text keeps clear of it. Upright that is the row of small buttons and all the thumbs have; held sideways the small buttons alone, for the thumbs only hold the sides. */
  inset: Insets;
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
/** Lower or narrower than this no phone is, but the half of a divided screen can be: it gets what the smallest one has, and all of it smaller by as much. */
const LEAST = 200;
const times = <T>(v: T, k: number): T => (typeof v === 'number' ? v * k : Array.isArray(v) ? v.map((x) => times(x, k)) : typeof v === 'object' && v ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, times(x, k)])) : v) as T;
export const OFFER_HEIGHT = 54;
/** Positions round the main button, in units of its radius: the nearest four are within a thumb's sweep. */
type Fan = readonly (readonly [number, number, number])[];
const WIDE: Fan = [[0, 0, 1], [-2.05, 0.45, 0.72], [-1.5, -1.45, 0.72], [0.3, -2.05, 0.72], [-3.45, -0.75, 0.66], [-1.15, 2.05, 0.66]];
/** Portrait leaves the left half to the stick, so the last two go below instead of further in. */
const TALL: Fan = [[0, 0, 1], [-2.05, 0.45, 0.72], [-1.5, -1.45, 0.72], [0.3, -2.05, 0.72], [-1.25, 2.1, 0.66], [0.5, 2.05, 0.66]];

/** How much larger or smaller than usual the player wants his buttons. */
export const SIZES = { small: 0.84, normal: 1, large: 1.25 } as const;
/** What 52in1 lays over the top right corner of the window while a round with so many players runs, and takes the taps of; after .session-board in its assets/css/session.css. */
export const scoresOf = (width: number, players: number): { w: number; h: number } => (players > 0 ? { w: Math.max(176, Math.min(288, 0.45 * width)), h: 29 + 23.2 * players } : { w: 0, h: 0 });
/**
 * `aspect`: the picture keeps this shape, 4 / 3 as it was, instead of filling the screen. `size`: large buttons shrink until nothing lies on anything else. `scores`: so many players stand
 * in 52in1's scores, and the small buttons leave that corner; for whoever has his buttons under the left thumb all this is seen in a mirror, `mirrored`, and it is the other one.
 */
export function touchLayout(width: number, height: number, safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 }, buttons = 1, aspect?: number, size = 1, scores = 0, mirrored = false): TouchLayout {
  const least = Math.max(1, Math.min(width, height)) / LEAST; if (width >= 0 && height >= 0 && least < 1) { const to = (v: number): number => Math.min(10000, Math.max(LEAST, v / least)); return times(touchLayout(to(width), to(height), times(safe, 1 / least), buttons, aspect, size, scores, mirrored), least); }
  let l: TouchLayout; for (let k = size; ; k -= 0.03) { l = laid(width, height, safe, buttons, aspect, Math.max(k, Math.min(size, 1))); if (k <= 1 || !crowded(l, height, aspect)) break; }
  if (!(scores > 0)) return l; const s = scoresOf(width, scores), over = !aspect && l.kind === 'portrait';
  return { ...l, corner: aside(l, width, safe, s, mirrored), inset: over ? { ...l.inset, top: Math.max(l.inset.top, s.h - 6) } : l.inset }; // on a narrow picture nothing much fits beside the scores: what is written begins right below them, some air of its own comes on top
}
/** The small buttons out of the scores' way: held sideways they all go to the left edge, one under the other above the stick; upright they are there already and move closer together where it is narrow. In a mirror two stand right as they are, held sideways, and the third goes beside the first; upright the row begins at the other edge. */
function aside(l: TouchLayout, width: number, safe: Insets, scores: { w: number; h: number }, mirrored: boolean): Spot[] {
  const [first, second] = l.corner as [Spot, Spot], { y: row, r } = first, x = safe.left + 8 + r, far = width - safe.right - 8 - r, y = safe.top + 8 + r;
  if (l.kind === 'portrait') { const pitch = Math.max(2 * r, Math.min(52, (width - scores.w - (mirrored ? width - far : x) - r) / 2)); return row - r > scores.h ? l.corner : l.corner.map((c, i) => ({ ...c, x: mirrored ? far - i * pitch : x + i * pitch })); }
  if (mirrored) return [first, second, { ...first, x: first.x - 50 }];
  const free = l.stick.y - l.stick.r - r - y, pitch = Math.max(2 * r, Math.min(50, free / 2 - 2)), beside = 2 * pitch > free; // above a large stick on a small phone there is room for two only
  return l.corner.map((_, i) => (i === 2 && beside ? { x: x + 50, y, r } : { x, y: y + i * pitch, r }));
}
function crowded(l: TouchLayout, height: number, aspect: number | undefined): boolean {
  const all = [...l.buttons, ...l.corner.slice(0, aspect ? 2 : 3), l.stick], z = l.stickZone;
  if (l.buttons.some((b) => b.x - b.r < z.x + z.w && b.y + b.r > z.y) || all.some((a, i) => all.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + 2))) return true;
  return l.kind === 'portrait' ? (aspect ? l.buttons.some((b) => b.y - b.r < l.picture.y + l.picture.h) : l.inset.bottom > height * 0.475) : !aspect && l.stick.y + l.stick.r > height * 0.76;
}
function laid(width: number, height: number, safe: Insets, buttons: number, aspect: number | undefined, size: number): TouchLayout {
  needNumber('Screen width', width, LEAST, 10000, ' CSS px'); needNumber('Screen height', height, LEAST, 10000, ' CSS px');
  if (buttons < 0 || buttons > MAX_BUTTONS) throw new InputError(`${buttons} touch buttons do not fit under one thumb.`, `Keep ${MAX_BUTTONS} or fewer. Show the rest only when they matter with prompts.offer(), or let an assist do them.`);
  let u = Math.max(33.5, Math.max(34, Math.min(52, Math.min(width, height) * 0.108)) * size); // main button radius: 42 px on a phone, at least 11 mm across
  const inner = { l: safe.left, r: width - safe.right, t: safe.top, b: height - safe.bottom };
  const box = (x: number, y: number, r: number): Spot => ({ x: Math.min(inner.r - r - 8, Math.max(inner.l + r + 8, x)), y: Math.min(inner.b - r - 8, Math.max(inner.t + r + 8, y)), r });
  if (!aspect) return over(width, height, safe, buttons, u, inner, box);
  if (height > width) {
    const w = width; const h = Math.min(w / aspect, (inner.b - inner.t) * 0.62); const pw = h * aspect;
    const picture = { x: (width - pw) / 2, y: inner.t, w: pw, h };
    const top = picture.y + h; const room = inner.b - top;
    u = Math.min(u, room / 7); // nearly square screens (foldables) leave little room below the picture
    const y = top + room * 0.6; // where thumbs rest when both hands hold the phone near its lower third
    const main = box(inner.r - u * 1.75, y, u);
    const spots = TALL.slice(0, buttons).map(([dx, dy, k]) => box(main.x + dx * u, main.y + dy * u, k * u));
    return {
      kind: 'portrait', picture, inset: NONE, stickZone: { x: 0, y: top + 56, w: width * 0.46, h: height - top - 56 }, stick: box(inner.l + u * 2.15, y, u * 1.35),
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
    kind: 'landscape', picture, inset: NONE, stickZone: { x: 0, y: height * 0.18, w: Math.max(picture.x + u * 1.5, width * 0.3), h: height * 0.82 }, stick: box(inner.l + u * 1.75, height * 0.66, u * 1.35),
    buttons: spots,
    corner: [0, 1, 2].map((i) => ({ x: inner.r - 30, y: inner.t + 30 + i * 50, r: 22 })),
    offers: { right: width - Math.min(inner.r - 14, ...low.map((s) => s.x - s.r - 12)), bottom },
    notes: { x: picture.x + picture.w * 0.1, y: picture.y + picture.h * 0.66, w: picture.w * 0.8, h: picture.h * 0.3 },
  };
}
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/**
 * The picture fills the screen and the controls lie on it. Upright both thumbs have the lower third and the small buttons the upper left corner; held sideways the thumbs have the sides, and the
 * small buttons the upper corners, outside of what is written there.
 */
function over(width: number, height: number, safe: Insets, buttons: number, u: number, inner: { l: number; r: number; t: number; b: number }, box: (x: number, y: number, r: number) => Spot): TouchLayout {
  const upright = height > width, picture = { x: 0, y: 0, w: width, h: height }, small = 22;
  const main = upright ? box(inner.r - u * 1.75, Math.min(height * 0.8, inner.b - u * 2.76 - 8), u) : box(inner.r - u * 1.55, height * 0.66, u);
  const spots = (upright ? TALL : WIDE).slice(0, buttons).map(([dx, dy, k]) => box(main.x + dx * u, main.y + dy * u, k * u)), top = Math.min(main.y - main.r, ...spots.map((s) => s.y - s.r));
  // Held sideways the lower left corner belongs to what a camera writes there, two lines of it: the ring of the stick ends above them.
  const stick = box(inner.l + u * (upright ? 2.15 : 1.75), upright ? main.y : Math.min(main.y, height * 0.745 - 4 - u * 1.35), u * 1.35), notes = { x: picture.w * 0.1, y: height * 0.5, w: width * 0.8, h: height * 0.2 };
  if (upright) return {
    kind: 'portrait', picture, stick, buttons: spots, notes, inset: { ...safe, top: safe.top + small * 2 + 10, bottom: height - Math.min(top, stick.y - stick.r) + 6 },
    stickZone: { x: 0, y: main.y - u * 3.2, w: width * 0.46, h: height - main.y + u * 3.2 },
    corner: [0, 1, 2].map((i) => ({ x: inner.l + 8 + small + i * 52, y: inner.t + 8 + small, r: small })),
    offers: { right: 14 + safe.right, bottom: height - top + 12 },
  };
  const bottom = Math.max(safe.bottom + 14, height - (main.y + main.r + 20 + OFFER_HEIGHT)), low = spots.filter((s) => s.y + s.r > height - bottom - OFFER_HEIGHT - 6), at = 8 + small; // pop-ups just under the buttons, also on a tablet
  return {
    kind: 'landscape', picture, stick, buttons: spots, notes, inset: { ...safe, left: safe.left + at + small + 4, right: safe.right + at + small + 4 },
    stickZone: { x: 0, y: height * 0.3, w: width * 0.36, h: height * 0.7 },
    corner: [{ x: inner.r - at, y: inner.t + at, r: small }, { x: inner.r - at, y: inner.t + at + 50, r: small }, { x: inner.l + at, y: inner.t + at, r: small }],
    offers: { right: width - Math.min(inner.r - 14, ...low.map((s) => s.x - s.r - 12)), bottom },
  };
}
/** Largest box of the given shape inside the screen, centred: a picture that stays 4:3, for pads and mouse, on TVs and monitors. */
export function fitPicture(width: number, height: number, aspect = 4 / 3): Box {
  const w = Math.min(width, height * aspect); const h = w / aspect; return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}
