import { tongue, width } from '../core/tongue.ts';
import { fit, H, type Ink, isJapanese, penOn, presence, ringText, romText, romWide, shadowText, thinText, W } from './lettering.ts';
import { paintLowerThird } from './network.ts';
import { DISPLAY } from './rom.ts';
import { AIR, type Rect, type Room } from './room.ts';
import { STANDARD, type Space } from './space.ts';

export type CaptionStyle = 'news' | 'cops' | 'documentary' | 'race' | 'home' | 'network';
export interface CaptionText { title: string; sub: string; station: string }
interface Look { into: number; out: number; /** Lowest line it writes on, with a second line and without one, to keep clear of what stands below. */ foot: readonly [both: number, alone: number]; /** Its uppermost line, which may depend on how many rows the text needs. */ head: number | ((title: string, sub: string, wide: number) => number); /** Comes in from the left instead of fading. */ slides?: boolean; /** Stands in the middle; the others begin on the left. */ centred?: boolean; paint(c: Ink, t: CaptionText, from: number, to: number): Extent }

/** The station's sign: a blue disc with speed lines, the channel standing on it. */
export function badge(c: Ink, x: number, y: number, r: number, channel: string): void {
  c.save(); c.translate(x, y);
  c.fillStyle = '#060606'; c.beginPath(); c.arc(r * 0.1, r * 0.14, r, 0, 7); c.fill();
  c.fillStyle = '#f1f1ee'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  const blue = c.createLinearGradient(0, -r, 0, r); blue.addColorStop(0, '#3a62d8'); blue.addColorStop(1, '#101f70');
  c.fillStyle = blue; c.beginPath(); c.arc(0, 0, r * 0.84, 0, 7); c.fill();
  c.save(); c.clip(); c.fillStyle = '#f1f1ee'; for (const [k, to] of [[-0.3, -0.12], [0, -0.2], [0.3, -0.28]]) c.fillRect(-r, k * r - r * 0.055, r + to * r, r * 0.11); c.restore();
  const wide = channel.length > 1, f = fit(c, channel, 'broadcast', r * (wide ? 1.05 : 1.42), r * 1.3, { min: r * 0.5 }), cap = f.size * 0.72;
  c.transform(1, 0, -0.17, 1, wide ? 0 : r * 0.12, cap / 2); c.textAlign = 'center';
  ringText(c, channel, 0, 0, '#f6f6f2', [['#0a1236', r * 0.2]], f.squeeze);
  c.restore();
}

/** What a style has written: how far it reaches, and how narrow the letters had to get. */
interface Extent { x0: number; x1: number; squeeze: number }
const LEFT = 52;
/** A camcorder's title generator breaks lines only between words; the big name stands above all rows of the small text. */
function homeRows(t: string, big: boolean, wide: number): string[] {
  const size = { rom: DISPLAY, dx: big ? 2.9 : 1.7, dy: big ? 4 : 2 }, rows = ['']; let gap = '';
  for (const w of tongue.words(t)) { const r = rows[rows.length - 1], both = `${r}${gap}${w.t}`; if (r && romWide(size, both) > wide - 72 + 1e-6) rows.push(w.t); else rows[rows.length - 1] = r ? both : w.t; gap = w.gap; }
  return rows;
}
/** Big letters for a name, small ones where there is less room for it. */
const homeBig = (title: string, wide: number): boolean => width(title) <= (32 * wide) / W;
const homeLine = (sub: string, wide: number): number => (sub ? 296 - (homeRows(sub, false, wide).length - 1) * 42 : 326);
/** `from` and `to` are the edges it is set between: 640 units of the picture, as programmes of the time laid them out, or what a second picture leaves of them. Lines are those of a picture 480 high; a higher one lays it further down. */
const styles: Record<CaptionStyle, Look> = {
  // Early-90s local news: name in white, programme or job in yellow, a rule in the station's red, everything with a hard shadow.
  news: { into: 0.28, out: 0.28, foot: [434, 428], head: 334, paint(c, { title, sub, station }, from, to) {
    const left = from + LEFT, bx = to - 92, by = 384, name = tongue.upper(title), space = bx - 42 - left, a = fit(c, name, 'broadcast', 45, space, { min: 33, track: 0.035, word: 0.16 }), at = (wide: number): number => (tongue.dir === 'rtl' ? left + space - wide : left); // where one begins to read both rows stand below each other
    shadowText(c, name, at(a.width), 369, '#ededec', 5, a.squeeze);
    const bar = c.createLinearGradient(0, 378, 0, 388); bar.addColorStop(0, '#ea2a50'); bar.addColorStop(1, '#a30f34');
    c.fillStyle = '#060606'; c.fillRect(left + 1, 386, bx - left, 8);
    c.fillStyle = bar; c.fillRect(left - 2, 378, bx - left, 10);
    let { squeeze } = a; if (sub) { const b = fit(c, sub, 'broadcast', 37, space, { min: 28, track: 0.03, word: 0.16 }); shadowText(c, sub, at(b.width), 424, '#ecc62c', 5, b.squeeze); squeeze = Math.min(squeeze, b.squeeze); }
    badge(c, bx, by, 38, station);
    return { x0: left - 3, x1: bx + 44, squeeze };
  } },
  // The police programme: plain medium sans, not quite white, no shadow to speak of.
  cops: { centred: true, into: 0.35, out: 0.45, foot: [426, 412], head: 356, paint(c, { title, sub }, from, to) {
    const rows: [string, number, number][] = sub ? [[title, 35, 384], [sub, 29, 419]] : [[title, 35, 404]], mid = (from + to) / 2; let half = 0, squeeze = 1;
    for (const [t, size, y] of rows) {
      const f = fit(c, t, 'broadcast', size, to - from - 100, { min: size * 0.75, track: 0.03, word: 0.2 });
      thinText(c, t, mid, y, '#d6d6d4', 1.25, 4, f.squeeze); half = Math.max(half, f.width / 2 + 5); squeeze = Math.min(squeeze, f.squeeze);
    }
    return { x0: mid - half, x1: mid + half, squeeze };
  } },
  // Film titles: a bookish serif that comes and goes slowly.
  documentary: { into: 0.9, out: 0.9, foot: [419, 416], head: 342, paint(c, { title, sub }, from, to) {
    const x = from + LEFT + 6, set = (t: string, size: number, track: number): ReturnType<typeof fit> => fit(c, t, 'film', size, to - from - 140, { min: size * 0.72, track, word: 0.08 }), wide = tongue.dir === 'rtl' ? Math.max(set(title, 40, 0.01).width, sub ? set(sub, 29, 0.02).width : 0) : 0; let far = 0, squeeze = 1;
    const put = (t: string, size: number, y: number, track: number): void => { const f = set(t, size, track); c.save(); c.translate(x + (wide ? wide - f.width : 0), y); c.scale(f.squeeze, 1); c.filter = 'blur(0.55px)'; c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 7; c.shadowOffsetX = 1; c.shadowOffsetY = 2; c.fillStyle = '#efe9da'; c.fillText(t, 0, 0); c.restore(); far = Math.max(far, f.width); squeeze = Math.min(squeeze, f.squeeze); };
    put(title, 40, sub ? 374 : 404, 0.01);
    if (sub) put(sub, 29, 411, 0.02);
    return { x0: x - 7, x1: x + far + 9, squeeze };
  } },
  // Motorsport television and car videos: fast, slanted, loud. Japanese text gets the heavy outlined gothic.
  race: { into: 0.16, out: 0.12, foot: [424, 392], head: 326, slides: true, paint(c, { title, sub }, from, to) {
    const jp = isJapanese(title), from0 = from + LEFT, room = to - from, back = tongue.dir === 'rtl', low = (): ReturnType<typeof fit> => fit(c, sub, isJapanese(sub) ? 'gothic' : 'broadcast', isJapanese(sub) ? 30 : 29, room - 140, { min: 23, track: 0.02, word: 0.1 }); let left = from0, far = 0, squeeze = 1, end = 0;
    if (jp) {
      const f = fit(c, title, 'gothic', 50, room - 100, { min: 34, track: 0.02 }); far = f.width + 18; squeeze = f.squeeze;
      c.save(); c.translate(left, 372); c.transform(1, 0, -0.12, 1, 0, 0); ringText(c, title, 0, 0, '#f4f4f0', [['#0a0a0a', 17], ['#c4152c', 10]], f.squeeze); c.restore();
    } else {
      const name = tongue.upper(title); let f = fit(c, name, 'race', 34, room - 210, { min: 24, track: 0.01, word: 0.05 }); const w = f.width + 58; if (back && sub) { left += Math.max(0, low().width - f.width - 22); f = fit(c, name, 'race', 34, room - 210, { min: 24, track: 0.01, word: 0.05 }); } /* both rows begin at the right, the second a little further out, as they do from left to right */ end = left + f.width + 26; far = left - from0 + w - 5; squeeze = f.squeeze;
      c.fillStyle = '#0b0b0e'; slab(c, left - 14, 338, w, 42);
      c.fillStyle = '#f2c81e'; slab(c, back ? left + w - 30 : left - 14, 338, 16, 42); // where one begins to read
      c.save(); c.translate(left + (back ? 16 : 14), 371); c.scale(f.squeeze, 1); c.fillStyle = '#f2f2ee'; c.fillText(name, 0, 0); c.restore();
    }
    if (sub) {
      const own = isJapanese(sub), f = low(), y = 414, x = back && end ? end - f.width : from0 + (jp ? 0 : 4);
      c.save(); c.translate(x, y); if (!own) c.transform(1, 0, -0.2, 1, 0, 0); ringText(c, sub, 0, 0, '#f5d633', [['#0a0a0a', 10]], f.squeeze); c.restore(); far = Math.max(far, x - from0 + f.width + 12); squeeze = Math.min(squeeze, f.squeeze);
    }
    return { x0: from0 - 24, x1: from0 + far, squeeze };
  } },
  // The title function of a home camcorder: its own block letters in one of eight colours.
  home: { centred: true, into: 0, out: 0, foot: [414, 402], head: (title, sub, wide) => { const big = homeBig(title, wide); return homeLine(sub, wide) - (homeRows(title, big, wide).length - 1) * (big ? 78 : 42); }, paint(c, { title, sub }, from, to) {
    const room = to - from - 72, mid = (from + to) / 2; let half = 0, squeeze = 1;
    const put = (t: string, y: number, fill: string, big: boolean): void => { const rows = homeRows(t, big, to - from), best = big ? 3.5 : 1.95; rows.forEach((r, i) => { const dx = Math.min(best, room / (romWide({ rom: DISPLAY, dx: 1, dy: big ? 4 : 2 }, r) || 1)); half = Math.max(half, romText(c, { rom: DISPLAY, dx, dy: big ? 4 : 2 }, r, mid, y + (i - rows.length + 1) * (big ? 78 : 42), { fill, centre: true }) / 2 + 4); squeeze = Math.min(squeeze, (dx / best) * 1.3); }); };
    put(title, homeLine(sub, to - from), '#f0e24a', homeBig(title, to - from));
    if (sub) put(sub, 376, '#e9e9e9', false);
    return { x0: mid - half, x1: mid + half, squeeze };
  } },
  // American network sports: the box slides in, with the car's number in front of the name.
  network: { into: 0.2, out: 0.16, foot: [432, 406], head: 334, slides: true, paint(c, { title, sub, station }, from, to) { return paintLowerThird(c, title, sub, station, from + 36, to - from - 78); } },
};
const footOf = (look: Look, { sub }: CaptionText): number => look.foot[sub ? 0 : 1];
const headOf = (look: Look, { title, sub }: CaptionText, wide: number): number => (typeof look.head === 'number' ? look.head : look.head(title, sub, wide));
/** A leaning bar, as the graphics computers of the time drew them. */
export function slab(c: Ink, x: number, y: number, w: number, h: number): void { const s = h * 0.2; c.beginPath(); c.moveTo(x + s, y); c.lineTo(x + w + s, y); c.lineTo(x + w - s, y + h); c.lineTo(x - s, y + h); c.closePath(); c.fill(); }

export const captionLength = (title: string, sub: string): number => 3.4 + (title.length + sub.length) * 0.045;

/** Draws a caption `t` seconds after it came up. Returns how present it is, 0..1, in the steps in which it is redrawn. */
export function captionPhase(style: CaptionStyle, t: number, length: number): number { const s = styles[style]; return Math.round(presence(t, length, s.into, s.out) * 24) / 24; }
/** A caption as it was written once, and where it stands: moved up by `up` lines, or down in a picture that is higher than 480. `sub` says whether its second line is on it. */
export interface Plate extends Rect { sheet: OffscreenCanvas; up: number; slides: boolean; sub: boolean }
const written: { key: string; sheet: OffscreenCanvas; at: Extent }[] = [];
/** Writes it between two edges, once; while it comes and goes it is only laid down again. The last four are kept: wide or beside a second picture, with its second line or without. */
function setting(style: CaptionStyle, text: CaptionText, from: number, to: number, on: Space): { sheet: OffscreenCanvas; at: Extent } {
  const key = JSON.stringify([style, text, from, to, on.samples, on.W]), had = written.find((w) => w.key === key);
  if (had) return had;
  const p = penOn(on.samples, H), sheet = p.canvas; if (written.length > 3) written.shift(); // never written over: a plate may still hold it
  p.save(); p.setTransform(on.dense, 0, 0, 1, 0, 0); p.textBaseline = 'alphabetic'; p.textAlign = 'left';
  const made = { key, sheet, at: styles[style].paint(p, text, from, to) }; p.restore(); written.push(made);
  return made;
}
/**
 * Finds the place for a caption: in the lower third, on whatever stands at the foot. Beside a second picture it is set narrower, as long as
 * that stays easy to read; else it stands above it. Where both lines do not fit, the name comes alone. Null when there is no room below `top` for that either.
 */
export function placeCaption(style: CaptionStyle, text: CaptionText, room: Room, foot: number, top: number, hard = false, edges = { left: 0, right: W }, on: Space = STANDARD): Plate | null {
  let from = Math.max(on.left - 40, edges.left - 28), to = Math.min(on.right + 40, edges.right + 24); if (to - from > W) { if (styles[style].centred) { from = Math.max(from, (on.W - W) / 2); to = Math.min(to, (on.W + W) / 2); } else to = from + W; }
  return placed(style, text, room, foot, top, hard, from, to, on) ?? (text.sub ? placed(style, { ...text, sub: '' }, room, foot, top, hard, from, to, on) : null);
}
function placed(style: CaptionStyle, text: CaptionText, room: Room, foot: number, top: number, hard: boolean, left: number, right: number, on: Space): Plate | null {
  const look = styles[style], down = on.low - H, base = footOf(look, text) + down;
  const stand = (from: number, to: number): Plate | null => {
    const { sheet, at } = setting(style, text, from, to, on), high = base - down - headOf(look, text, to - from), low = room.rise(at.x0, at.x1, high, Math.min(foot, base), top, { hard });
    if (low === null) return null; const up = 2 * Math.ceil((base - down - low) / 2), y1 = base - down - up; // on even lines, or the two fields would differ
    return { what: 'name', x0: at.x0, x1: at.x1, y0: y1 - high, y1, sheet, up, slides: !!look.slides, sub: !!text.sub };
  };
  const half = left + (right - left) * 0.52, wide = stand(left, right), high = base - down - headOf(look, text, right - left), low = Math.min(foot, base), side = room.inWay({ x0: half, x1: right - 24, y0: low - high, y1: low });
  if (wide && wide.y1 >= low - 2) return wide;
  // Something stands on the right half at the foot: is there room beside it?
  if (side && side.x0 > half && !(hard && side.soft) && setting(style, text, left, side.x0 + 18, on).at.squeeze >= 0.84) { const slim = stand(left, side.x0 + 18); if (slim && slim.x1 < side.x0 && (!wide || slim.y1 > wide.y1)) return slim; }
  return wide;
}
/** Lays the caption down, `k` of the way in. */
export function paintCaption(c: Ink, p: Plate, k: number): void {
  if (k <= 0) return;
  c.save(); c.setTransform(1, 0, 0, 1, p.slides ? Math.round((1 - k) * -p.sheet.width) : 0, -p.up); c.globalAlpha = p.slides ? 1 : k; c.drawImage(p.sheet, 0, 0); c.restore();
}
