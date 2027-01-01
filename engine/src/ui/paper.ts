import { Random } from '../core/random.ts';
import { letters, show, SPACES, tongue, width } from '../core/tongue.ts';
import { balanced, wordsOf } from './banner.ts';
import { seamOf } from './cues.ts';
import { fit, fontOf, type Ink, lacks, penOn } from './lettering.ts';
import { handed } from './pen.ts';
import { flow } from './rom.ts';

/** What can be found and read. Sizes are in units of the picture (640 x 480), measured from the sheet's own top left corner. */
export const KINDS = {
  diary: { about: 'a ruled page torn out of a notebook', w: 452, h: 540, x: 94, y: 14, left: 66, wide: 366, first: 48, foot: 344, pitch: 37, hand: 35, typed: 23.5, tilt: -1.7, base: '#e7dfc6', ink: '#1c2450', hands: true },
  letter: { about: 'plain writing paper that was folded twice', w: 452, h: 540, x: 94, y: 14, left: 42, wide: 376, first: 50, foot: 346, pitch: 37, hand: 35, typed: 23.5, tilt: 1.3, base: '#e6e3d8', ink: '#1a1b24', hands: true },
  form: { about: 'a printed form, filled in with a typewriter', w: 484, h: 540, x: 78, y: 14, left: 34, wide: 418, first: 108, foot: 350, pitch: 30, hand: 32, typed: 23.5, tilt: -0.9, base: '#dcdcc6', ink: '#1a1917', hands: false },
  postcard: { about: 'the written side of a picture postcard', w: 568, h: 356, x: 36, y: 26, left: 24, wide: 312, first: 50, foot: 318, pitch: 33.5, hand: 32, typed: 21, tilt: 1.6, base: '#e4dcc8', ink: '#1c2450', hands: true },
  label: { about: 'a gummed label, as on a cassette, a box or a jar', w: 520, h: 0, x: 60, y: 0, left: 30, wide: 460, first: 104, foot: 288, pitch: 46, hand: 46, typed: 30, tilt: -1.3, base: '#ebe5d5', ink: '#1b2550', hands: true },
} as const;
export type PaperKind = keyof typeof KINDS;
export interface Page { rows: readonly string[]; /** The title as it is written over them: in as many rows as it needs, on the first sheet. */ head: readonly string[]; /** How large the hand is, 1 as usual: a little smaller where that saves a sheet. */ scale: number; /** From 0; and how many there are. */ index: number; of: number; title: string; by: string; hand: boolean; kind: PaperKind; draw: ((c: Ink, w: number, h: number) => void) | null; /** Everything that is written on these sheets: a letter in it that the hand lacks, and all of them are written in the device's. */ all: string; /** Seconds a robot reads it, where the English words say so and not these. */ time?: number }
/** Light on the paper: how bright, its colour, and whether it comes from a lamp at the lens, which leaves the edges dark. */
export interface Lit { bright: number; tint: readonly [number, number, number]; lamp: boolean }

/** How much too long a line may be and still be squeezed in by hand, as people do at the edge of a page. */
const SQUEEZE = 1.14;
/** Breaks a text into rows: where the writer did, and where a row gets wider than the sheet. A line of `squeeze` times that is left whole. An empty row separates paragraphs. */
export function breakRows(text: string, wide: number, measure: (t: string) => number, squeeze = 1): string[] {
  const out: string[] = [];
  for (const line of text.trim().split(/\r?\n/)) {
    let row = '', gap = '';
    const whole = line.trim().replace(SPACES, ' ');
    if (whole && measure(whole) <= wide * squeeze) { out.push(whole); continue; }
    for (const { t, gap: next } of tongue.words(whole)) {
      const both = `${row}${gap}${t}`; gap = next; if (row && measure(both) <= wide) { row = both; continue; }
      if (row) out.push(row);
      let w = letters(t); while (w.length > 1 && measure(w.join('')) > wide) {
        const all = w.join(''), at = /^ja/.test(tongue.lang) ? seamOf(all, Math.floor((wide / measure('あ')) * 2)) : 0; let n = at ? letters(all.slice(0, at)).length : w.length - 1; while (n > 1 && measure(w.slice(0, n).join('')) > wide) n--;
        if (n > 1 && /^\p{P}/u.test(w[n]!)) n--; /* no row begins with a full stop */ out.push(w.slice(0, n).join('')); w = w.slice(n);
      }
      row = w.join('');
    }
    if (row || out[out.length - 1]) out.push(row);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
/** A title in as many rows as it needs, all about equally long: no word is left over for the last one. One with a word that had to be cut has more rows than words, and stays as it was broken. */
export function titleRows(title: string, wide: number, measure: (t: string) => number, squeeze = 1): string[] { const rows = breakRows(title, wide, measure, squeeze), words = wordsOf(title), even = rows.length > 1 && words.length >= rows.length && !title.includes('\n') ? balanced(words, rows.length) : rows; return even.every((r) => measure(r) <= wide * squeeze) ? even : rows; }
/** The address on a postcard: up to four rows as large as they fit, five a little closer together. */
export function addressRows(title: string, measure: (t: string, size: number) => number): { rows: string[]; size: number; pitch: number } {
  for (let size = 28; ; size -= 3) { const rows = breakRows(title.replace(/\s-\s/g, '\n'), 172, (t) => measure(t, size), 1.1); if (rows.length <= 4 || size <= 22) return { rows: rows.length > 5 ? [...rows.slice(0, 4), rows.slice(4).join(' ')] : rows, size, pitch: 160 / Math.max(4, Math.min(5, rows.length)) }; }
}
/** Lays rows on sheets: `first` fit on the first, `rest` on the others, and the last one keeps `sign` rows free for a name. No sheet begins or ends with an empty row, and nobody turns to the last one for a single row or a name alone. */
export function onSheets(rows: readonly string[], first: number, rest: number, sign = 0): string[][] {
  const out: string[][] = [];
  let left = [...rows];
  for (;;) {
    while (left.length && !left[0]) left.shift();
    const room = out.length ? rest : first;
    if (left.length + sign <= room) { out.push(left); return out; }
    let n = Math.min(room, left.length);
    const gap = left.lastIndexOf('', n - 1), after = (at: number): number => left.slice(at).filter(Boolean).length;
    if (gap >= n - 2 && gap > 1) n = gap; // a paragraph that would begin on the last row begins on the next sheet
    while (n > 1 && (after(n) < 2 || (after(n) < 4 && left[n - 1] && left[n] && !left[n + 1]))) n--; // at least two rows go along, and never the last one of a paragraph by itself
    const page = left.slice(0, n); while (page.length && !page[page.length - 1]) page.pop(); // empty where a long title has taken all of it
    out.push(page); left = left.slice(n);
  }
}
/** Seconds a sheet takes to be read, found first and then read at leisure. */
/** Steps of the run until a robot that counts down from so many seconds turns the sheet over: Reader.step. */
const stepsOf = (seconds: number): number => { let n = 0; for (let left = seconds; left > 0 || n === 0; n++) left -= 1 / 60; return n; };
/** Seconds for each of `n` sheets in another language, so that a robot is through with them at the same step of the run as with the English ones, however many those are. */
export function sharedOut(english: readonly number[], n: number): number[] { const all = english.reduce((s, t) => s + stepsOf(t), 0); return Array.from({ length: n }, (_, i) => (Math.floor(((i + 1) * all) / n) - Math.floor((i * all) / n) - 0.5) / 60); }
export const sheetTime = (p: Pick<Page, 'rows' | 'title' | 'by' | 'draw'>): number => Math.min(11, Math.max(2.4, 1.4 + (p.rows.join(' ').length + p.title.length + p.by.length) / 18 + (p.draw ? 2 : 0)));

const hash = (t: string): number => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
/** A sketch takes the height of so many rows at least, a name under the text about one and a half. */
const SKETCH = 4.5;
/** Paper with printed lines keeps their distance whatever the hand; on blank paper the rows move together with it. */
const pitchOf = (k: (typeof KINDS)[PaperKind], kind: PaperKind, scale: number): number => (kind === 'letter' || kind === 'postcard' ? k.pitch * scale : k.pitch);
/** Hands to try: as usual, then a little smaller. All of them can be read across a room. */
const HANDS = [1, 0.94, 0.88];

let pen: Ink | null = null;
/** Everything that has to be written, sheet by sheet: in the usual hand, or in one a little smaller if that saves a sheet, as people do who see the end of the paper coming. */
export function sheetsOf(text: string, o: { kind: PaperKind; hand: boolean; title: string; by: string; draw: Page['draw'] }, measure?: (t: string) => number): Page[] {
  const k = KINDS[o.kind], over = o.kind === 'diary' || o.kind === 'letter', full = `${text} ${o.title} ${o.by}`;
  if (!measure) { const c = (pen ??= new OffscreenCanvas(8, 8).getContext('2d')!); c.font = fontOf(o.hand ? 'hand' : 'typewriter', o.hand ? k.hand : k.typed, full); measure = (t) => c.measureText(t).width; }
  const sign = o.by && o.kind !== 'form' ? (o.kind === 'label' ? 1 : 1.3) : 0, wide = measure;
  const set = (scale: number): Page[] => {
    const all = Math.floor((k.foot - k.first) / pitchOf(k, o.kind, scale) + 1.02), rows = breakRows(text, k.wide, (t) => wide(t) * scale, o.hand ? SQUEEZE : 1), head = over && o.title ? titleRows(o.title, k.wide, (t) => wide(t) * scale * 1.04, o.hand ? SQUEEZE : 1) : [], first = Math.max(1, all - head.length);
    let pages = onSheets(rows, first, all, sign);
    if (o.draw && rows.length + head.length && (pages.length > 1 ? all : first) - pages[pages.length - 1].length - sign < SKETCH) pages = [...pages, []];
    return pages.map((r, i) => ({ rows: r, head: i ? [] : head, scale, index: i, of: pages.length, title: o.title, by: i === pages.length - 1 ? o.by : '', hand: o.hand, kind: o.kind, draw: i === pages.length - 1 ? o.draw : null, all: full }));
  };
  const usual = set(1);
  return (usual.length > 1 && HANDS.slice(1).map(set).find((p) => p.length < usual.length)) || usual;
}
/** The space a drawing gets on a sheet, below what is written there. */
export const sketchRoom = (p: Pick<Page, 'rows' | 'head' | 'scale' | 'kind' | 'by'>): { top: number; w: number; h: number } => { const k = KINDS[p.kind], n = p.rows.length + p.head.length, top = n ? k.first + (n - 1) * pitchOf(k, p.kind, p.scale) + 16 : k.first - 24; return { top, w: k.wide, h: k.foot + 14 - top - (p.by ? 34 : 0) }; };

// ---- drawing ----------------------------------------------------------------------------------------------------------
let speck: OffscreenCanvas | null = null;
/** Grey specks of all sizes, for the fibres of paper and the noise of a sensor. Always the same ones. */
export function specks(): OffscreenCanvas {
  if (speck) return speck;
  const n = 256, r = new Random(4711), c = penOn(n, n), d = c.createImageData(n, n); speck = c.canvas;
  for (let i = 0; i < n * n; i++) { const v = r.next() + r.next() - 1, k = i * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = v > 0 ? 255 : 0; d.data[k + 3] = Math.abs(v) * 255; }
  c.putImageData(d, 0, 0);
  return speck;
}
/** Handwriting: every word sits a little differently and is pressed a little harder or softer. `x` is the left end, also where one writes from right to left. */
function scrawl(c: Ink, text: string, x: number, y: number, size: number, r: Random, all = text): void {
  c.font = fontOf('hand', size, all); const back = flow(text) === 'rtl'; if (back) { c.direction = 'rtl'; c.textAlign = 'left'; }
  const space = c.measureText(' ').width; let at = back ? x + c.measureText(text).width : x;
  for (const w of text.split(' ')) {
    const wide = c.measureText(w).width; if (back) at -= wide;
    c.save(); c.translate(at, y + r.range(-1.2, 1.2)); c.rotate(r.range(-0.014, 0.012)); c.globalAlpha *= r.range(0.86, 1);
    c.fillText(w, 0, 0); c.lineWidth = size * 0.012; c.strokeText(w, 0, 0);
    c.restore(); at += (back ? 0 : wide) + space * r.range(0.9, 1.08) * (back ? -1 : 1);
  }
}
/** Writings in which every letter has a type of its own. */
const TYPED = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]*$/u;
const typedWide = (c: Ink, text: string, size: number, all: string): number => { if (TYPED.test(text)) return letters(text).length * size * 0.6; c.font = fontOf('typewriter', size, all); return c.measureText(text).width; };
/** Typing: each letter hits the ribbon by itself. */
function type(c: Ink, text: string, x: number, y: number, size: number, r: Random, all = text): void {
  c.font = fontOf('typewriter', size, all); const step = c.measureText('0').width;
  if (!TYPED.test(text)) { c.direction = flow(text); c.textAlign = 'left'; c.fillText(text, x, y); c.lineWidth = 0.5; c.strokeText(text, x, y); return; }
  letters(text).forEach((ch, i) => { if (ch === ' ') return; c.save(); c.globalAlpha *= r.range(0.78, 1); c.fillText(ch, x + i * step, y + r.range(-0.55, 0.55)); c.lineWidth = r.range(0.2, 0.9); c.strokeText(ch, x + i * step, y); c.restore(); });
}
const print = (c: Ink, text: string, x: number, y: number, size: number, wide: number, right = false): void => { c.save(); const f = fit(c, text, 'broadcast', size, wide, { min: size * 0.7, track: 0.01 }); c.translate(right ? x - f.width : x, y); c.scale(f.squeeze, 1); c.fillText(text, 0, 0); c.restore(); };
const rule = (c: Ink, x0: number, y: number, x1: number, colour: string, thick: number): void => { c.fillStyle = colour; c.fillRect(x0, y - thick / 2, x1 - x0, thick); };

/** The outline of a sheet: cut straight, torn off along the left, or with round corners. */
function outline(kind: PaperKind, w: number, h: number, r: Random): Path2D {
  const p = new Path2D();
  if (kind === 'label') { p.roundRect(0, 0, w, h, 9); return p; }
  if (kind === 'postcard') { p.roundRect(0, 0, w, h, 3); return p; }
  if (kind !== 'diary') { p.moveTo(0, 0); p.lineTo(w, 1.5); p.lineTo(w - 1, h); p.lineTo(1, h); p.closePath(); return p; }
  p.moveTo(5, 0); p.lineTo(w, 0); p.lineTo(w, h); p.lineTo(4, h);
  let x = 5; for (let y = h; y > 0; y -= r.range(3, 9)) { x = Math.min(11, Math.max(0, x + r.range(-3.4, 3.4))); p.lineTo(x, y); }
  p.closePath(); return p;
}
const SCALE = 1.6;
export interface Leaf { canvas: OffscreenCanvas; w: number; h: number; /** Where its top left corner is held in the picture, and its slope in radians. */ x: number; y: number; tilt: number; /** What still has to be painted on it; null when it is done. */ rest: Generator<void, void, void> | null }

/** One sheet, painted once, light and all; from then on it is only moved about. It takes as long as a whole picture, so it goes in parts (`rest`): Reader.on does one with each picture, while the sheet is still below the edge. */
export function paintPaper(p: Page, lit: Lit): Leaf {
  const k = KINDS[p.kind], r = new Random(hash(`${p.kind}${p.rows.join('|')}${p.title}${p.index}`)), { kind } = p;
  const h = kind === 'label' ? k.first + (p.rows.length - 1) * k.pitch + (p.by ? 58 : 30) : k.h, { w } = k;
  const c = penOn(Math.ceil(w * SCALE), Math.ceil(h * SCALE)), { canvas } = c, shape = outline(kind, w, h, r);
  function* painting(): Generator<void, void, void> {
    c.scale(SCALE, SCALE); c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    c.save(); c.fillStyle = k.base; c.fillRect(0, 0, w, h);
    // Fibres, clouds in the pulp, and what years and hands have left on it. The fibres lie straight, a speck to a dot; and the clouds are so soft that a sheet of a tenth of the size holds them. Turned and stretched over all of
    // it, as a pattern can be, each layer would take longer than a whole picture.
    const dust = specks(), n = dust.width, from = -Math.floor((r.range(0, 90) / 90) * n); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.06; for (let y = from; y < canvas.height; y += n) for (let x = from; x < canvas.width; x += n) c.drawImage(dust, x, y); c.restore();
    const soft = penOn(Math.ceil(w / 2), Math.ceil(h / 2)), pulp = soft.createPattern(dust, 'repeat')!; soft.scale(0.5, 0.5); for (const [size, a] of [[2.3, 0.05], [17, 0.055]] as const) { pulp.setTransform(new DOMMatrix().rotate(r.range(0, 90)).scale(size)); soft.globalAlpha = a; soft.fillStyle = pulp; soft.fillRect(0, 0, w + 2, h + 2); }
    c.drawImage(soft.canvas, 0, 0, soft.canvas.width * 2, soft.canvas.height * 2); yield;
    c.globalAlpha = 1; c.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 3; i++) { const x = r.range(0, w), y = r.range(0, Math.min(h, 470)), q = r.range(30, 130), g = c.createRadialGradient(x, y, q * 0.2, x, y, q); g.addColorStop(0, 'rgba(176,148,96,.13)'); g.addColorStop(0.86, 'rgba(176,148,96,.10)'); g.addColorStop(1, 'rgba(176,148,96,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    for (const [x0, y0, x1, y1] of [[0, 0, 26, 0], [w, 0, w - 26, 0], [0, 0, 0, 22]]) { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(150,120,70,.24)'); g.addColorStop(1, 'rgba(150,120,70,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    yield; c.globalCompositeOperation = 'source-over';
    form(c, p, w, h, r);
    if (kind === 'letter') for (const y of [172, 344]) { // a fold: one side catches the light, the other does not
      const g = c.createLinearGradient(0, y - 9, 0, y + 9); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.46, 'rgba(60,50,30,.17)'); g.addColorStop(0.5, 'rgba(40,30,20,.3)'); g.addColorStop(0.54, 'rgba(255,255,250,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, y - 9, w, 18);
    }
    yield; words(c, p, h, r); yield;
    // The light it is held in. Towards the hand that holds it the sheet bends away, which leaves the foot of the picture calm for date and speech.
    c.globalCompositeOperation = 'multiply';
    const [tr, tg, tb] = lit.tint, shade = (v: number): string => `rgb(${[tr, tg, tb].map((q) => Math.round(255 * Math.min(1, Math.max(0, v * q)))).join(',')})`;
    const g = lit.lamp ? c.createRadialGradient(w * 0.5, Math.min(h, 400) * 0.46, 40, w * 0.5, Math.min(h, 400) * 0.46, 400) : c.createLinearGradient(0, 0, w * 0.9, 470);
    if (lit.lamp) { g.addColorStop(0, shade(1)); g.addColorStop(0.45, shade(0.88)); g.addColorStop(1, shade(0.42)); } else { g.addColorStop(0, shade(lit.bright)); g.addColorStop(1, shade(lit.bright * 0.84)); }
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (h > 480) { const f = c.createLinearGradient(0, k.foot + 6, 0, 470); f.addColorStop(0, '#fff'); f.addColorStop(0.45, '#8f8b84'); f.addColorStop(1, '#4b4742'); c.fillStyle = f; c.fillRect(0, k.foot + 6, w, h); }
    c.restore();
    // Cut out last: under a clip with curves Chrome's canvas leaves out whatever multiplies.
    c.globalCompositeOperation = 'destination-in'; c.fillStyle = '#000'; c.fill(shape);
    if (kind === 'diary') { c.globalCompositeOperation = 'destination-out'; for (const y of [70, 236, 402]) { c.beginPath(); c.arc(30, y, 8, 0, 7); c.fill(); } }
  }
  return { canvas, w, h, x: k.x, y: kind === 'label' ? Math.max(24, 200 - h / 2) : k.y, tilt: ((k.tilt + new Random(p.rows.length * 31 + p.index).range(-0.4, 0.4) + (p.index % 2 ? 1.1 : 0)) * Math.PI) / 180, rest: painting() };
}
/** What was printed on the sheet before anybody wrote on it. */
function form(c: Ink, p: Page, w: number, h: number, r: Random): void {
  const k = KINDS[p.kind], ink = p.kind === 'form' ? '#23312c' : '#20356d', back = tongue.dir === 'rtl', head = (t: string, at: number, y: number, size: number, room: number): void => print(c, t, back ? w - at : at, y, size, room, back); // where one begins to read
  if (p.kind === 'diary') { for (let y = k.first + 7; y < h; y += k.pitch) rule(c, 0, y, w, 'rgba(74,104,158,.42)', 1.7); c.fillStyle = 'rgba(186,62,62,.5)'; c.fillRect(54, 0, 1.8, h); }
  else if (p.kind === 'form') {
    c.fillStyle = ink; c.fillRect(20, 24, w - 40, 38); c.fillStyle = k.base; const t = tongue.upper(p.title || show('engine', 'Report')), two = width(t) > 32 ? breakRows(t, w - 170, (q) => width(q) * 11.6) : [t]; if (two.length > 1) { c.fillStyle = ink; c.fillRect(20, 24, w - 40, 48); c.fillStyle = k.base; } two.length > 1 ? [two[0], two.slice(1).join(' ')].forEach((q, i) => head(q, 32, 44 + i * 22, 19, w - 170)) : head(t, 32, 51, 25, w - 170); print(c, show('engine', p.of > 1 ? `PAGE ${p.index + 1} OF ${p.of}` : `No. ${String((hash(p.title + p.by + p.rows.join(' ')) % 89999) + 10000)}` /* four licences are four numbers, and each keeps its own */), back ? 32 : w - 32, 50, 18, 120, !back);
    c.strokeStyle = ink; c.lineWidth = 2.4; c.strokeRect(20, 24, w - 40, h); for (let y = k.first + 8; y < k.foot + 20; y += k.pitch) rule(c, 21, y, w - 21, 'rgba(35,49,44,.34)', 1.4);
  } else if (p.kind === 'postcard') {
    c.fillStyle = 'rgba(60,60,70,.62)'; c.fillRect(352, 34, 1.8, h - 68); const a = addressOf(c, p.title); for (let i = 0; i < Math.max(4, a.rows.length); i++) rule(c, 374, 188 + i * a.pitch, w - 22, 'rgba(60,60,70,.5)', 1.6);
    // The stamp, perforated, and the postmark across it.
    c.save(); c.translate(w - 94, 20); c.fillStyle = '#efe9da'; c.fillRect(0, 0, 74, 90); c.fillStyle = k.base; for (let i = 0; i <= 9; i++) for (const [x, y] of [[i * 8.2, 0], [i * 8.2, 90]]) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill(); } for (let i = 0; i <= 11; i++) for (const x of [0, 74]) { c.beginPath(); c.arc(x, i * 8.2, 2.6, 0, 7); c.fill(); }
    c.fillStyle = r.pick(['#9a4438', '#35618a', '#4d7a52']); c.fillRect(8, 9, 58, 72); c.fillStyle = 'rgba(255,250,236,.85)'; c.beginPath(); c.arc(46, 32, 8, 0, 7); c.fill(); c.beginPath(); c.moveTo(8, 66); c.lineTo(26, 40); c.lineTo(38, 56); c.lineTo(48, 46); c.lineTo(66, 66); c.fill(); print(c, '15', 12, 28, 18, 30); c.restore();
    c.save(); c.translate(w - 108, 74); c.rotate(-0.2); c.strokeStyle = 'rgba(28,26,30,.66)'; c.lineWidth = 2.5; for (const q of [35, 25]) { c.beginPath(); c.arc(0, 0, q, 0, 7); c.stroke(); } for (let i = 0; i < 5; i++) { c.beginPath(); for (let x = 0; x <= 78; x += 6) c.lineTo(-38 - x, -24 + i * 12 + Math.sin(x * 0.16) * 3.4); c.stroke(); } c.restore();
  } else if (p.kind === 'label') {
    c.fillStyle = ink; c.fillRect(0, 0, w, 52); c.fillStyle = '#d8472c'; c.fillRect(0, 44, w, 5); c.fillStyle = '#e9a23a'; c.fillRect(0, 49, w, 5); c.fillStyle = k.base; head(p.title || show('engine', 'Contents'), 24, 32, 24, w - 48);
    for (let i = 0; i < p.rows.length; i++) rule(c, 24, k.first + 11 + i * k.pitch, w - 24, 'rgba(100,120,160,.5)', 1.6);
  }
}
const addressOf = (c: Ink, title: string): ReturnType<typeof addressRows> => addressRows(title, (t, size) => { c.font = fontOf('hand', size, title); return c.measureText(t).width; });
function words(c: Ink, p: Page, h: number, r: Random): void {
  const k = KINDS[p.kind], size = (p.hand ? k.hand : k.typed) * p.scale, pitch = pitchOf(k, p.kind, p.scale), line = (t: string, y: number, s = size): { x: number; wide: number } => {
    const from = (wide: number): number => (tongue.dir === 'rtl' ? k.left + k.wide - wide : k.left); // where one writes from right to left, rows begin at the right edge
    if (!p.hand) { const wide = typedWide(c, t, s, p.all), x = from(wide); type(c, t, x, y, s, r, p.all); return { x, wide }; }
    c.font = fontOf('hand', s, p.all); const full = c.measureText(t).width, wide = Math.min(k.wide, full), x = from(wide); c.save(); c.translate(x, y); c.scale(Math.min(1, k.wide / full), 1); scrawl(c, t, 0, 0, s, r, p.all); c.restore(); return { x, wide };
  };
  c.fillStyle = c.strokeStyle = k.ink;
  let y: number = k.first;
  if (p.kind === 'postcard' && p.title) { // the address, in a smaller hand rather than cut off
    const a = addressOf(c, p.title); a.rows.forEach((t, i) => { c.font = fontOf('hand', a.size, p.title); const full = c.measureText(t).width, much = Math.min(1, 176 / full); c.save(); c.translate(tongue.dir === 'rtl' ? KINDS.postcard.w - 24 - full * much : 378, 180 + i * a.pitch); c.scale(much, 1); scrawl(c, t, 0, 0, a.size, r, p.title); c.restore(); });
  }
  for (const t of p.head) { const { x, wide } = line(t, y, size * 1.04); if (p.hand && p.kind === 'diary') { c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 2, y + 7); c.quadraticCurveTo(x + wide * 0.5, y + 4.5, x + wide + 6, y + 8); c.stroke(); } y += pitch; }
  if (p.of > 1 && p.kind !== 'form' && p.kind !== 'label' && (p.index || !p.head.length)) { c.save(); c.globalAlpha = 0.75; if (p.kind !== 'postcard') scrawl(c, String(p.index + 1), KINDS[p.kind].w - 30, 36, 26, r); c.restore(); }
  for (const t of p.rows) { if (t) line(t, y); y += pitch; }
  if (p.draw) {
    const at = sketchRoom(p);
    c.save(); c.translate(k.left, at.top); c.beginPath(); c.rect(-8, -6, at.w + 16, at.h + 12); c.clip(); c.lineWidth = 3.2; c.lineCap = c.lineJoin = 'round'; c.font = fontOf('hand', 28, ''); c.direction = 'ltr'; c.textAlign = 'start'; handed(c, () => p.draw!(c, at.w, at.h)); c.restore(); y = k.foot + 14 + k.pitch * 0.6;
  }
  if (!p.by) return;
  if (p.kind === 'form') { // signed on the line at the foot of the form
    const at = Math.min(k.foot + 26, Math.max(y + 12, 250)), W = KINDS.form.w, back = tongue.dir === 'rtl'; rule(c, back ? 34 : 220, at + 6, back ? W - 220 : W - 34, '#23312c', 1.8); c.fillStyle = '#23312c'; print(c, show('engine', 'Signature'), back ? W - 34 : 34, at + 4, 17, 160, back); c.fillStyle = c.strokeStyle = '#1c2450'; c.font = fontOf('hand', 36, p.by); const full = c.measureText(p.by).width, much = Math.min(1, (W - 266) / full); c.save(); c.translate(back ? W - 236 - full * much : 236, at + 1); c.scale(much, 1); scrawl(c, p.by, 0, 0, 36, r); c.restore(); return; // a long name gets narrower before it leaves the sheet
  }
  const name = k.hand * p.scale * 1.14; c.save(); c.font = fontOf('hand', name, p.by); const full = c.measureText(p.by).width, wide = Math.min(k.wide, full), x = tongue.dir === 'rtl' ? k.left + 14 : k.left + k.wide - wide - 14, down = p.draw ? k.foot + 12 : Math.min(y + (p.kind === 'label' ? -4 : 6) + (lacks('hand', p.by) ? 12 : 0) /* the device's letters fill their line from top to bottom */, h > 480 ? k.foot + 12 : h - 16);
  c.fillStyle = c.strokeStyle = p.hand ? k.ink : '#1c2450'; c.translate(Math.max(k.left, x), down); c.rotate(-0.045); c.scale(wide / full, 1); scrawl(c, p.by, 0, 0, name, r); c.restore();
}
