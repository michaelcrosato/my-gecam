import { fit, H, type Ink, isJapanese, presence, ringText, romText, SHEET, shadowText, thinText, W } from './lettering.ts';
import { paintLowerThird } from './network.ts';
import { DISPLAY } from './rom.ts';

export type CaptionStyle = 'news' | 'cops' | 'documentary' | 'race' | 'home' | 'network';
export interface CaptionText { title: string; sub: string; station: string }
interface Look { into: number; out: number; /** Lowest line it writes on, to keep clear of a date stamp. */ foot: number; /** Its uppermost line, which may depend on how many rows the text needs. */ head: number | ((title: string, sub: string) => number); /** Comes in from the left instead of fading. */ slides?: boolean; paint(c: Ink, t: CaptionText): void }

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

const LEFT = 52;
/** A camcorder's title generator breaks lines only between words; the big name stands above all rows of the small text. */
function homeRows(t: string, big: boolean): string[] {
  const columns = Math.floor(568 / (DISPLAY.w * (big ? 2.9 : 1.7))), rows = [''];
  for (const w of t.split(' ')) { const r = rows[rows.length - 1]; if (r && r.length + 1 + w.length > columns) rows.push(w); else rows[rows.length - 1] = r ? `${r} ${w}` : w; }
  return rows;
}
const homeLine = (sub: string): number => (sub ? 296 - (homeRows(sub, false).length - 1) * 42 : 326);
const styles: Record<CaptionStyle, Look> = {
  // Early-90s local news: name in white, programme or job in yellow, a rule in the station's red, everything with a hard shadow.
  news: { into: 0.28, out: 0.28, foot: 434, head: 334, paint(c, { title, sub, station }) {
    const bx = W - 92, by = 384, name = title.toUpperCase(), width = bx - 42 - LEFT, a = fit(c, name, 'broadcast', 45, width, { min: 33, track: 0.035, word: 0.16 });
    shadowText(c, name, LEFT, 369, '#ededec', 5, a.squeeze);
    const bar = c.createLinearGradient(0, 378, 0, 388); bar.addColorStop(0, '#ea2a50'); bar.addColorStop(1, '#a30f34');
    c.fillStyle = '#060606'; c.fillRect(LEFT + 1, 386, bx - LEFT, 8);
    c.fillStyle = bar; c.fillRect(LEFT - 2, 378, bx - LEFT, 10);
    if (sub) { const b = fit(c, sub, 'broadcast', 37, width, { min: 28, track: 0.03, word: 0.16 }); shadowText(c, sub, LEFT, 424, '#ecc62c', 5, b.squeeze); }
    badge(c, bx, by, 38, station);
  } },
  // The police programme: plain medium sans, not quite white, no shadow to speak of.
  cops: { into: 0.35, out: 0.45, foot: 426, head: 356, paint(c, { title, sub }) {
    const rows: [string, number, number][] = sub ? [[title, 35, 384], [sub, 29, 419]] : [[title, 35, 404]];
    for (const [t, size, y] of rows) {
      const f = fit(c, t, 'broadcast', size, 540, { min: size * 0.75, track: 0.03, word: 0.2 });
      thinText(c, t, W / 2, y, '#d6d6d4', 1.25, 4, f.squeeze);
    }
  } },
  // Film titles: a bookish serif that comes and goes slowly.
  documentary: { into: 0.9, out: 0.9, foot: 419, head: 342, paint(c, { title, sub }) {
    const put = (t: string, size: number, y: number, track: number): void => { const f = fit(c, t, 'film', size, 500, { min: size * 0.72, track, word: 0.08 }); c.save(); c.translate(LEFT + 6, y); c.scale(f.squeeze, 1); c.filter = 'blur(0.55px)'; c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 7; c.shadowOffsetX = 1; c.shadowOffsetY = 2; c.fillStyle = '#efe9da'; c.fillText(t, 0, 0); c.restore(); };
    put(title, 40, sub ? 374 : 404, 0.01);
    if (sub) put(sub, 29, 411, 0.02);
  } },
  // Motorsport television and car videos: fast, slanted, loud. Japanese text gets the heavy outlined gothic.
  race: { into: 0.16, out: 0.12, foot: 424, head: 326, slides: true, paint(c, { title, sub }) {
    const jp = isJapanese(title);
    if (jp) {
      const f = fit(c, title, 'gothic', 50, 540, { min: 34, track: 0.02 });
      c.save(); c.translate(LEFT, 372); c.transform(1, 0, -0.12, 1, 0, 0); ringText(c, title, 0, 0, '#f4f4f0', [['#0a0a0a', 17], ['#c4152c', 10]], f.squeeze); c.restore();
    } else {
      const f = fit(c, title.toUpperCase(), 'race', 34, 430, { min: 24, track: 0.01, word: 0.05 }), w = f.width + 58;
      c.fillStyle = '#0b0b0e'; slab(c, LEFT - 14, 338, w, 42);
      c.fillStyle = '#f2c81e'; slab(c, LEFT - 14, 338, 16, 42);
      c.save(); c.translate(LEFT + 14, 371); c.scale(f.squeeze, 1); c.fillStyle = '#f2f2ee'; c.fillText(title.toUpperCase(), 0, 0); c.restore();
    }
    if (sub) {
      const own = isJapanese(sub), f = fit(c, sub, own ? 'gothic' : 'broadcast', own ? 30 : 29, 500, { min: 23, track: 0.02, word: 0.1 }), y = 414;
      c.save(); c.translate(LEFT + (jp ? 0 : 4), y); if (!own) c.transform(1, 0, -0.2, 1, 0, 0); ringText(c, sub, 0, 0, '#f5d633', [['#0a0a0a', 10]], f.squeeze); c.restore();
    }
  } },
  // The title function of a home camcorder: its own block letters in one of eight colours.
  home: { into: 0, out: 0, foot: 414, head: (title, sub) => { const big = title.length <= 32; return homeLine(sub) - (homeRows(title, big).length - 1) * (big ? 78 : 42); }, paint(c, { title, sub }) {
    const put = (t: string, y: number, fill: string, big: boolean): void => { const rows = homeRows(t, big); rows.forEach((r, i) => romText(c, { rom: DISPLAY, dx: Math.min(big ? 3.5 : 1.95, 568 / (r.length * DISPLAY.w)), dy: big ? 4 : 2 }, r, W / 2, y + (i - rows.length + 1) * (big ? 78 : 42), { fill, centre: true })); };
    put(title, homeLine(sub), '#f0e24a', title.length <= 32);
    if (sub) put(sub, 376, '#e9e9e9', false);
  } },
  // American network sports: the box slides in, with the car's number in front of the name.
  network: { into: 0.2, out: 0.16, foot: 432, head: 334, slides: true, paint(c, { title, sub, station }) { paintLowerThird(c, title, sub, station); } },
};
/** How far a caption is moved up so as not to write over what stands at the foot. */
const lift = (look: Look, low: number): number => 2 * Math.ceil(Math.max(0, look.foot - low) / 2);
/** The line a caption begins at. */
export function captionTop(style: CaptionStyle, low: number, title: string, sub: string): number { const look = styles[style]; return (typeof look.head === 'number' ? look.head : look.head(title, sub)) - lift(look, low); }
/** A leaning bar, as the graphics computers of the time drew them. */
export function slab(c: Ink, x: number, y: number, w: number, h: number): void { const s = h * 0.2; c.beginPath(); c.moveTo(x + s, y); c.lineTo(x + w + s, y); c.lineTo(x + w - s, y + h); c.lineTo(x - s, y + h); c.closePath(); c.fill(); }

export const captionLength = (title: string, sub: string): number => 3.4 + (title.length + sub.length) * 0.045;

/** Draws a caption `t` seconds after it came up. Returns how present it is, 0..1, in the steps in which it is redrawn. */
export function captionPhase(style: CaptionStyle, t: number, length: number): number { const s = styles[style]; return Math.round(presence(t, length, s.into, s.out) * 24) / 24; }
let done: { key: string; sheet: OffscreenCanvas } | null = null;
/** Lays the caption down, `k` of the way in. `low` is the lowest line that is free: it moves up rather than write over a date or a speed. */
export function paintCaption(c: Ink, style: CaptionStyle, text: CaptionText, k: number, low: number): void {
  if (k <= 0) return;
  const look = styles[style], key = JSON.stringify([style, text]);
  if (done?.key !== key) { // written once; while it comes and goes it is only laid down again
    const sheet = done?.sheet ?? new OffscreenCanvas(SHEET, H), p = sheet.getContext('2d')!;
    p.clearRect(0, 0, SHEET, H); p.save(); p.setTransform(SHEET / W, 0, 0, 1, 0, 0); p.textBaseline = 'alphabetic'; p.textAlign = 'left';
    look.paint(p, text); p.restore();
    done = { key, sheet };
  }
  c.save(); c.setTransform(1, 0, 0, 1, look.slides ? Math.round((1 - k) * -SHEET) : 0, -lift(look, low)); c.globalAlpha = look.slides ? 1 : k; c.drawImage(done.sheet, 0, 0); c.restore();
}
