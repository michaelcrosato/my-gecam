import { letters, show, SPACES, tongue, unspaced, width } from '../core/tongue.ts';
import type { Input } from '../input/index.ts';
import { type Control, controlsFor, controlsForAll, NAMED } from '../input/prompts.ts';
import { PRINT, printHeight } from './cues.ts';
import { paintPlate, type Plate, plate, type Print } from './keys.ts';
import { BUILT, FACE, type Face, fontOf, type Ink, isJapanese, type Paint, romText, romWide, type Size } from './lettering.ts';
import { paintBox } from './network.ts';
import { AIR, faceOf, meets, type Rect, type Room } from './room.ts';
import { DISPLAY, flow, gapOf } from './rom.ts';
import type { Space } from './space.ts';
import type { Style } from './style.ts';

/**
 * What the player is told, written into the picture by the machine that records it: the goal, a tip, what a button would do right now. A crisp box over a worn tape gives every picture away; letters
 * that go through the tape with everything else do not. On televisions and at desks only: on a phone these are things for fingers, and lie on the glass (over.ts).
 */
export interface Line {
  kind: 'goal' | 'tip' | 'offer' | 'hint';
  /** A word or two of its own above the text. Like the text in the language of the game: here both find their lines. */ title?: string;
  /** With {actions} in it; the plain words beside the button where the line has one of its own. */ text: string;
  /** The button a prompt is about: of this action, or this control. */ action?: string; button?: Control;
  /** Only this piece of the text, the first being 0, and into how many it is cut: what is too long for the free part of a picture comes piece by piece. */ piece?: readonly [n: number, of: number];
  /** For what has to be held: how much of the time is over, 0..1. */ held?: number | null;
  /** Whom of several who share this screen it is for: it has his name, in his colour, and names the buttons in his hands. */ who?: { readonly name: string; readonly color: string; readonly input: Input<any> } | null;
}
/** Whoever writes the picture: with which pen, in whose letters, how large, and what it is a picture of. */
export interface Writer {
  c: Ink; fill: Paint; style: Style;
  /** The player wants large letters. */ large: boolean;
  /** The foot of the picture is an instrument panel: nothing may cover that. */ cockpit: boolean;
  /** Where somebody is filmed. */ him: readonly Rect[];
  /** Which take this is: a cut has shown another place since. */ take?: number;
}

/** Is one press not enough? */
const held = (l: Line): boolean => l.held !== null && l.held !== undefined;

// ---- words and buttons --------------------------------------------------------------------------------------------------
/** A word, or a button. What stands together without a space stays together. */
type Bit = { word: string; /** Not the colour of the rest. */ ink?: string } | Control;
interface Token { bits: Bit[]; /** There is no space before it, but a row may end there: Japanese, and words that are too long for one. */ tight?: boolean }
const isWord = (b: Bit): b is { word: string; ink?: string } => 'word' in b;
/** What the player reads of a line, in his language. */
const KIND = { goal: 'goal', tip: 'tell', offer: 'use', hint: 'engine' } as const, said = (l: Line): string => show(KIND[l.kind], l.text);
const words = (text: string): Token[] => tongue.words(text).map(({ t }, i, all) => ({ bits: [{ word: t }], tight: i > 0 && !all[i - 1].gap }));
/** Those who are told: one, or all who share this screen. */
export type Hands = Input<any> | readonly Input<any>[];
/** Splits a text where a row may end, and puts the buttons of the device in hand where it names actions; for several those of each, with a stroke between them. */
export function tokensOf(input: Hands, text: string): Token[] {
  const all = [input].flat() as Input<any>[];
  return text.trim().split(SPACES).filter(Boolean).flatMap((part): Token[] => {
    if (!part.includes('{')) return words(part); const out: Token[] = [], loose = unspaced(part); let at = 0;
    // What touches a button stays with it. Writing without spaces touches everywhere: there only a full stop stays, and a bracket that opens before it.
    const add = (bits: readonly Bit[]): void => { const last = out.at(-1), end = last?.bits.at(-1), [b] = bits; if (last && (!loose || (isWord(b) && !/[\p{L}\p{N}]/u.test(b.word)) || (isWord(end!) && /[(\[「『【《（“‘]$/.test(end.word)))) last.bits.push(...bits); else out.push({ bits: [...bits], tight: !!last }); };
    const plain = (t: string): void => { if (loose) for (const w of words(t)) add(w.bits); else if (t) add([{ word: t }]); };
    for (const m of part.matchAll(NAMED)) { plain(part.slice(at, m.index)); controlsForAll(all, m[1], m[2] ?? '').forEach((keys, i) => { if (i) out.at(-1)!.bits.push({ word: '/' }, ...keys); else add(keys); }); at = m.index + m[0].length; }
    plain(part.slice(at)); return out;
  });
}
/** The words of a line; before those of a prompt its button. */
function wordsOf(input: Hands, l: Line): Token[] {
  if (!l.action && !l.button) return tokensOf(input, said(l));
  const keys = l.button ? [l.button] : controlsFor(([input].flat() as Input<any>[])[0]!, l.action!); return [...(l.who ? [{ bits: [{ word: show('who', l.who.name), ink: l.who.color }] }] : []), ...(held(l) ? words(show('engine', 'Hold')) : []), ...(keys.length ? [{ bits: keys }] : []), ...words(said(l))];
}
/** One piece of a text: all about equally long, and cut where a sentence ends, or a clause, if that is anywhere near. A button stays with the words round it. */
function pieceOf(whole: Token[], n: number, pieces: number): Token[] {
  const all = whole.flatMap((t): Token[] => { const [b] = t.bits; return t.bits.length === 1 && isWord(b) && unspaced(b.word) ? apart(b.word).map((word, i) => ({ bits: [{ ...b, word }], tight: i > 0 || !!t.tight })) : [t]; }), of = Math.min(pieces, all.length);
  const upTo = [0]; for (const t of all) upTo.push(upTo.at(-1)! + 1 + t.bits.reduce((k, b) => k + (isWord(b) ? width(b.word) : 1), 0)); const sum = upTo.at(-1)!, keyed = (t: Token): boolean => t.bits.some((b) => !isWord(b)), cuts = [0];
  const price = (j: number): number => { const { word = '' } = all[j - 1].bits.at(-1) as { word?: string }; return /[.!?。！？؟।]$/.test(word) ? 0 : /[,;:、，；：،؛]$/.test(word) ? 0.05 : keyed(all[j - 1]) || keyed(all[j]) ? 0.25 : 0.15; };
  for (let i = 1; i < of; i++) { let best = 0, least = Infinity; for (let j = cuts[i - 1] + 1; j < all.length; j++) { const cost = Math.abs(upTo[j] / sum - i / of) + price(j); if (cost < least) { least = cost; best = j; } } cuts.push(best || all.length); }
  return all.slice(cuts[Math.min(n, of - 1)], cuts[n + 1] ?? all.length);
}
/** A word that is longer than any row: Japanese where its words end, anything else in the middle. */
function apart(t: string): string[] {
  const all = unspaced(t) ? tongue.words(t, true).map((w) => w.t) : []; if (all.length > 1) return all; const l = letters(t), n = Math.ceil(l.length / 2); return l.length > 1 ? [l.slice(0, n).join(''), l.slice(n).join('')] : [t];
}

// ---- the hands ----------------------------------------------------------------------------------------------------------
/** One programme's way of writing such a line. Units and lines of the picture throughout. */
type Pad = readonly [left: number, top: number, right: number, bottom: number];
interface Hand {
  print: Print;
  /** From one row to the next; how high a row is; how wide a gap between two words. */ pitch: number; tall: number; gap: number;
  /** The widest a row may get. */ most: number;
  /** Stands at the foot of the picture, like everything a studio lays over it, instead of under the camera's own signs at the top. */ foot: boolean;
  /** Its rows stand in the middle, as in a film. */ centre?: boolean;
  /** One size only: a character generator has no other. */ fixed?: boolean;
  /** Room round the text for what lies under it: left, top, right, bottom. `slim`: the same for a prompt, where that has nothing under it. */ pad: Pad; slim?: Pad;
  /** `line`: everything that stands there. A line in two kinds of letters looks broken, so one letter that a hand does not have puts all of it into another. */
  wide(c: Ink, word: string, line: string): number;
  write(c: Ink, word: string, x: number, y: number, o: { line: string; kind: Line['kind']; title: boolean; fill: Paint; ink?: string }): void;
  key(c: Ink, p: Plate, x: number, y: number): void;
  /** Under the text: a rule, a slab, a box. `rows` are where each row begins and how wide it is. */
  ground?(c: Ink, box: Rect, rows: readonly { x: number; y: number; w: number }[], kind: Line['kind']): void;
  /** What fills up while a button is held. */ bar: string;
}
const AMBER = '#ffc43a', SMALL: Size = { rom: DISPLAY, dx: 1.46, dy: 2 }, CELL = DISPLAY.w * SMALL.dx, BLACK = '#060606';
/** Only for the moment, not for the whole picture: these get no rule and no tab. */
const brief = (kind: Line['kind']): boolean => kind === 'offer' || kind === 'hint', padOf = (hand: Hand, kind: Line['kind']): Pad => (brief(kind) && hand.slim) || hand.pad;
/** A face of the library as one of these programmes sets it. */
interface Type { face: Face; size: number; /** Room between two letters, in parts of their size. */ track: number; capitals?: boolean }
const NEWS: Type = { face: 'broadcast', size: 30, track: 0.03 }, RACE: Type = { face: 'race', size: 25, track: 0.02 }, SPORTS: Type = { face: 'network', size: 32, track: 0.02, capitals: true }, FILM: Type = { face: 'broadcast', size: 26, track: 0.014 };
const cased = (f: Type, t: string): string => (f.capitals ? tongue.upper(t) : t);
/** Makes the pen ready, and says how much air it puts behind each letter: asked for it, a browser may answer nothing at all where that is nought. */
function set(c: Ink, f: Type, line: string): number {
  const all = cased(f, line), air = BUILT.test(all) ? 0 : f.track * f.size; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = fontOf(isJapanese(all) ? 'gothic' : f.face, f.size, all); c.letterSpacing = `${air}px`; c.wordSpacing = '0px'; c.direction = flow(all); return air;
}
/** How wide a word is, without the air behind its last letter. */
function typed(c: Ink, f: Type, t: string, line: string): number { c.save(); const air = set(c, f, line), w = c.measureText(cased(f, t)).width - air; c.restore(); return w; }
/** With a hard shadow pulled out to the lower right. */
function hard(c: Ink, f: Type, t: string, line: string, x: number, y: number, fill: string, depth: number): void {
  const text = cased(f, t); c.save(); set(c, f, line); c.fillStyle = BLACK; for (let i = 1; i <= depth; i++) c.fillText(text, x + i, y + i); c.fillStyle = fill; c.fillText(text, x, y); c.restore();
}
function lean(c: Ink, x: number, y: number, w: number, h: number): void { const s = h * 0.2; c.beginPath(); c.moveTo(x + s, y); c.lineTo(x + w + s, y); c.lineTo(x + w - s, y + h); c.lineTo(x - s, y + h); c.closePath(); c.fill(); }

const HANDS: Record<'rom' | 'news' | 'race' | 'network' | 'film', Hand> = {
  // A camcorder or a recorder in a car has one set of letters, for the date and for everything else it has to say.
  rom: {
    print: { high: 36, dot: { dx: SMALL.dx, dy: SMALL.dy }, font: 'monospace' }, pitch: 42, tall: 36, gap: CELL, most: 540, foot: false, fixed: true, pad: [0, 0, 0, 0], bar: '#efefef',
    wide: (_, t, line) => romWide(SMALL, t, line), key: (c, p, x, y) => paintPlate(c, p, x, y, { edge: 2, dots: true }),
    write: (c, t, x, y, { line, title, fill, ink }) => { romText(c, SMALL, t, x, y, { fill: ink ?? (title ? AMBER : fill), line }); },
  },
  // The lower third of a local station: white under a yellow heading, everything with a hard shadow, and the station's red rule.
  news: {
    print: { high: 32, font: FACE.broadcast, track: 0.02 }, pitch: 37, tall: 32, gap: 10, most: 500, foot: true, pad: [0, 0, 4, 14], slim: [0, 0, 4, 4], bar: '#ea2a50',
    wide: (c, t, line) => typed(c, NEWS, t, line), key: (c, p, x, y) => paintPlate(c, p, x, y, { shadow: 4 }),
    write: (c, t, x, y, { line, title, ink }) => hard(c, NEWS, t, line, x, y + 26, ink ?? (title ? '#ecc62c' : '#ededec'), 4),
    ground: (c, b) => { const y = b.y1 - 10, w = b.x1 - b.x0 - 3, g = c.createLinearGradient(0, y, 0, y + 7); g.addColorStop(0, '#ea2a50'); g.addColorStop(1, '#a30f34'); c.fillStyle = BLACK; c.fillRect(b.x0 + 3, y + 3, w, 7); c.fillStyle = g; c.fillRect(b.x0, y, w, 7); },
  },
  // A racing video: each row on a leaning slab of its own.
  race: {
    print: { high: 29, font: FACE.race }, pitch: 40, tall: 36, gap: 10, most: 520, foot: true, pad: [32, 0, 26, 0], bar: '#f2c81e',
    wide: (c, t, line) => typed(c, RACE, t, line), key: (c, p, x, y) => paintPlate(c, p, x, y),
    write: (c, t, x, y, { line, title, ink }) => hard(c, RACE, t, line, x, y + 27, ink ?? (title ? '#f5d633' : '#f2f2ee'), 0),
    ground: (c, _, rows, kind) => { for (const [i, r] of rows.entries()) { c.fillStyle = '#0b0b0e'; lean(c, r.x - 25, r.y, r.w + 44, 36); if (i === 0 && !brief(kind)) { c.fillStyle = '#f2c81e'; if (tongue.dir === 'rtl') lean(c, r.x + r.w + 7, r.y, 12, 36); else lean(c, r.x - 25, r.y, 14, 36); } } }, // the stroke stands where one begins to read
  },
  // A sports network fills a box in its blue. A prompt has only the letters.
  network: {
    print: { high: 32, font: FACE.network, track: 0.02 }, pitch: 36, tall: 32, gap: 9, most: 480, foot: true, pad: [14, 11, 20, 18], slim: [0, 0, 4, 4], bar: '#f6d31f',
    wide: (c, t, line) => typed(c, SPORTS, t, line), key: (c, p, x, y) => paintPlate(c, p, x, y, { shadow: 3 }),
    write: (c, t, x, y, { line, title, kind, ink }) => hard(c, SPORTS, t, line, x, y + 26, ink ?? (title || kind === 'goal' ? '#f6d31f' : '#f1efe6'), 3),
    ground: (c, b) => paintBox(c, b.x0, b.y0, b.x1 - b.x0 - 6, b.y1 - b.y0 - 7, null),
  },
  // A film has only the letters of its print: small, slightly warm, with a thin dark edge. What nobody in the picture says leans.
  film: {
    print: { high: 28, font: FACE.broadcast, track: 0.014 }, pitch: 32, tall: 28, gap: 8, most: 540, foot: true, centre: true, pad: [4, 0, 6, 2], bar: '#f4ecd8',
    wide: (c, t, line) => typed(c, FILM, t, line), key: (c, p, x, y) => paintPlate(c, p, x, y, { edge: 1.6 }),
    write: (c, t, x, y, { line, kind, ink }) => { c.save(); c.translate(x, y + 22); if (!brief(kind)) c.transform(1, 0, -0.21, 1, 0, 0); set(c, FILM, line); c.lineJoin = 'round'; c.strokeStyle = 'rgba(16,11,7,.9)'; c.lineWidth = 3.6; c.strokeText(t, 0, 0); c.fillStyle = ink ?? '#f4ecd8'; c.fillText(t, 0, 0); c.restore(); },
  },
};
/** Which hand writes for which look: a tape and a police recorder write with what is in the machine. */
const WHOSE: Record<Style, keyof typeof HANDS> = { tape: 'rom', evidence: 'rom', station: 'news', race: 'race', network: 'network', film: 'film' };
/** The player asked for large letters; and a text of more letters than one takes in at a glance is set a size smaller, or it would fill half the picture. */
const LARGE = 1.26, LONG = 0.86, MANY = 62;

// ---- rows ---------------------------------------------------------------------------------------------------------------
/** A text broken into rows, with every word and button in its place from the row's left end. */
interface Laid { w: number; h: number; /** Everything that stands there. */ line: string; /** Its rows begin at the right. */ back: boolean; rows: { y: number; w: number; title: boolean; bits: { x: number; bit: Bit; plate?: Plate }[] }[] }
interface Sized { bits: { x: number; bit: Bit; plate?: Plate }[]; w: number; key: boolean; /** Air before it, unless it begins a row. */ gap: number }
/** Breaks tokens into rows no longer than `most`, and not between a button and the words it belongs to. */
function lay(c: Ink, hand: Hand, pad: Pad, title: Token[], text: Token[], most: number): Laid {
  const { gap, pitch, tall } = hand, air = hand.fixed ? gapOf(SMALL.rom, [...title, ...text].flatMap((t) => t.bits.map((b) => (isWord(b) ? b.word : ''))).join(' '), SMALL.dx, SMALL.dy) : gap, room = most - pad[0] - pad[2], close = 3, line = [...title, ...text].flatMap((t) => t.bits.map((b) => (isWord(b) ? b.word : ''))).join(' '), back = flow(line) === 'rtl';
  /** From right to left, but keys that belong together lie as they do on the keyboard. */
  const mirror = (bits: readonly Bit[]): Bit[] => { const runs: Bit[][] = []; for (const b of bits) if (!isWord(b) && runs.length && !isWord(runs.at(-1)![0])) runs.at(-1)!.push(b); else runs.push([b]); return runs.reverse().flat(); };
  const sized = (t: Token): Sized[] => {
    let x = 0; const bits = (back ? mirror(t.bits) : t.bits).map((bit) => { const p = isWord(bit) ? null : plate(bit, hand.print), at = { x, bit, ...(p ? { plate: p } : {}) }; x += (p ? p.w : hand.wide(c, (bit as { word: string }).word, line)) + close; return at; }), w = x - close, one = t.bits[0];
    if (w > room && t.bits.length === 1 && isWord(one)) { const l = apart(one.word); if (l.length > 1) return l.flatMap((word, i) => sized({ bits: [{ ...one, word }], tight: i > 0 || !!t.tight })); }
    return [{ bits, w, key: t.bits.some((b) => !isWord(b)), gap: t.tight ? 0 : air }];
  };
  const long = (p: readonly Sized[]): number => p.reduce((n, t, i) => n + t.w + (i ? t.gap : 0), 0);
  const fold = (all: Sized[]): Sized[][] => {
    // A button, the short word before it and the one after it are one piece, if that does not get too long.
    const pieces: Sized[][] = []; for (const [i, t] of all.entries()) { const last = pieces.at(-1), before = all[i - 1]?.bits.at(-1)?.bit, names = t.key && !!before && isWord(before) && /[:：]$/.test(before.word) /* "Torch: [F]": that button belongs to this word, and not to the next one */, kept = last && (all[i - 1].key || (t.key && all[i - 1].w < gap * 8) || names) && long([...last, t]) < room * (names ? 0.9 : 0.62); if (kept) last.push(t); else pieces.push([t]); }
    // As few rows as there can be; of all ways to do that the one with rows of about the same length, rather broken where a sentence or a clause ends.
    const n = pieces.length, upTo = [0]; for (const p of pieces) upTo.push(upTo.at(-1)! + p[0].gap + long(p)); const wide = (i: number, j: number): number => upTo[j] - upTo[i] - pieces[i][0].gap; let few = 1; for (let i = 0, j = 1; j <= n; j++) if (j > i + 1 && wide(i, j) > room) { few++; i = j - 1; } if (few < 2) return [pieces.flat()];
    const ends = (j: number): boolean => { const { bit } = pieces[j - 1].at(-1)!.bits.at(-1)!; return j === n || (isWord(bit) && /[.,;:!?。、，；：！？،؛؟]$/.test(bit.word)); }, row = (i: number, j: number): number => { const w = wide(i, j) / room; return (w <= 1 ? w * w : j - i > 1 ? Infinity : 4) + (ends(j) ? 0 : 0.12); };
    const least = Array.from({ length: few + 1 }, () => new Array(n + 1).fill(Infinity) as number[]), from = least.map((r) => r.map(() => 0)); least[0][0] = 0;
    for (let r = 1; r <= few; r++) for (let j = r; j <= n; j++) for (let i = j - 1; i >= r - 1; i--) { const more = row(i, j); if (more === Infinity) break; /* and with one word more it fits even less */ const cost = least[r - 1][i] + more; if (cost < least[r][j] + 1e-9) { least[r][j] = cost; from[r][j] = i; } }
    const rows: Sized[][] = []; for (let r = few, j = n; r > 0; j = from[r--][j]) rows.unshift(pieces.slice(from[r][j], j).flat()); return rows;
  };
  const latin = (t: Sized): boolean => t.bits.some(({ bit }) => isWord(bit) && /\p{L}/u.test(bit.word) && flow(bit.word) === 'ltr');
  /** Latin words and names in between keep their own order. */
  const turned = (row: Sized[]): Sized[] => { const runs: Sized[][] = []; for (const [i, t] of row.entries()) if (i && latin(t) && latin(row[i - 1])) runs.at(-1)!.push(t); else runs.push([t]); return runs.reverse().flat(); };
  const rows: Laid['rows'] = []; let y = pad[1], wide = 0;
  for (const [tokens, isTitle] of [[title, true], [text, false]] as const) if (tokens.length) for (const row of fold(tokens.flatMap(sized))) {
    let x = 0; const bits: Sized['bits'] = []; for (const [i, t] of (back ? turned(row) : row).entries()) { if (i) x += t.gap; for (const b of t.bits) bits.push({ ...b, x: x + b.x }); x += t.w; } rows.push({ y, w: x, title: isTitle, bits }); wide = Math.max(wide, x); y += pitch;
  }
  return { w: wide + pad[0] + pad[2], h: y - pitch + tall + pad[3], line, back, rows };
}

// ---- places -------------------------------------------------------------------------------------------------------------
/** Lines of a picture 480 high: messages hang from the first one, where a machine writes at the top; prompts hang from the second, below what is said where there is a date; in a cockpit from the third, above the panel. */
const HEAD = 104, PROMPT = 366, PANEL = 226;
/** What it costs to lie where somebody may speak later, on something the game has drawn itself, on somebody who is filmed, and once more on his face. The way to another place never costs that much, and what has had to give way once goes where nobody will speak; so does what comes while somebody does. */
const PLACE = 24, CLEAR = 300, OWN = 700, HIM = 1500;
/** And what each narrower shape costs: short rows are for places beside somebody, not for a few lines less to go. */
const NARROW = 45;
/** Seconds goal and tips wait for a place that is really free; then one on the game's own drawing will do. A prompt cannot wait, but something else may step back for it: that is what it says it has lost. */
export const PATIENCE = 3;
const LOST = { offer: 40, hint: 1, tip: 5, goal: 2 }, ON_OWN = 45;
/** What a held button needs under its line. Air above and below a message, or it would read as one more of the camera's own readings; air beside a prompt, or it would read as one row with the date. */
const BAR = 11, APART = 15, SIDE = 26 /* more than between a key and its word, or nobody sees which belongs to which */;
interface Stands { key: string; x: number; y: number; /** Which of its shapes it has. */ n: number; /** It has given way once already: more than that nobody who reads can be asked for. */ moved: boolean; /** The take it got its place in. */ take: number }
interface Found { x: number; y: number; n: number; /** It lies on what the game has drawn. */ own: boolean; cost: number }

/** Writes what there is to say. One for each picture; it remembers where its lines stand, so that they do not wander. */
export class Told {
  private at = new Map<string, Stands>();
  private cache = new Map<string, Laid[]>();
  /** Everything it wrote last. */
  readonly taken: Rect[] = [];
  /** The goal or tip among it. */
  private read: { l: Line; r: Rect } | null = null;
  /** Where the goal or tip stands that is being read, if it is still one of these. */
  reads(lines: readonly Line[]): Rect | null { const { read } = this, same = (l: Line): boolean => l.kind === read!.l.kind && l.text === read!.l.text && l.title === read!.l.title && l.piece?.join() === read!.l.piece?.join(); return read && lines.some(same) ? read.r : null; }
  /** Goal or tip had no place: it waits, and does not grow old meanwhile. */
  lacks = false;
  private waited = 0;
  /** Time goes by. True when it has just waited long enough. */
  step(dt: number): boolean { return this.lacks && this.waited <= PATIENCE && (this.waited += dt) > PATIENCE; }

  /** Other words, another device, another shape: measured anew. */
  fresh(): void { this.cache.clear(); }
  /** Its lines look for places anew. */
  move(): void { this.at.clear(); this.read = null; }

  /**
   * Finds places for these lines round everything in the room, and writes them. `dry`: only what that would cost. What stands already stays where it is as long as it can, and what comes goes round that too.
   * A goal or a tip is being read: it keeps its place and its rows whoever walks behind it. Where something lies on it that has no other place, or a cut has put a face under it, it goes elsewhere, once; after
   * that it waits until its place is free again, or for as long as it waits for any other.
   */
  put(w: Writer, on: Space, room: Room, input: Hands, lines: readonly Line[], dry = false): number {
    const hand = HANDS[WHOSE[w.style]]; let lost = 0;
    const all = lines.map((l, i) => {
      const k = hand.fixed ? 1 : (w.large ? LARGE : 1) * (width(said(l)) > MANY ? LONG : 1), key = [w.style, k, Math.round(on.W), l.kind, l.who?.name, l.title, l.action, l.button?.control, held(l), l.piece?.join('/'), l.text, l.who ? '' : [input].flat().length].join('|');
      const name = `${l.kind}${lines.slice(0, i).filter((o) => o.kind === l.kind).length}`, had = this.at.get(name); return { l, k, key, name, shapes: this.shapes(w.c, on, hand, k, l.who?.input ?? input, key, l), had: had?.key === key ? had : null };
    });
    const faces = w.him.map(faceOf), take = w.take ?? 0;
    if (!dry) { this.taken.length = 0; this.lacks = false; this.read = null; if (lines.every((l) => brief(l.kind))) this.waited = 0; for (const n of this.at.keys()) if (!all.some((a) => a.name === n)) this.at.delete(n); }
    const box = ({ l, k }: { l: Line; k: number }, laid: Laid, x: number, y: number): Rect => ({ what: brief(l.kind) ? l.kind : 'message', x0: x, y0: y, x1: x + laid.w * k, y1: y + laid.h * k + (held(l) ? BAR : 0) });
    const shape = (a: (typeof all)[number], at: Stands): Laid => a.shapes[Math.min(at.n, a.shapes.length - 1)]; // with other buttons, for another device in the hand, it may have become shorter
    const stands = (a: (typeof all)[number]): boolean => { if (!a.had) return false; const b = box(a, shape(a, a.had), a.had.x, a.had.y); if (b.x1 > on.right + 1) return false; return brief(a.l.kind) ? !room.taken.some((r) => !(r.soft && r.what === 'place') && meets(b, r)) : room.stays(b, 0, a.had.moved ? Infinity : undefined); }; // over a drawing it is read all the same, and it has given way once
    for (const a of [...all].sort((p, q) => +stands(q) - +stands(p))) {
      const { l, k, had } = a, message = !brief(l.kind), seen = !message || !had || had.moved || had.take === take || !faces.some((r) => meets(r, box(a, shape(a, had), had.x, had.y))), free = stands(a) && seen, waits = !free && message && had?.moved && this.waited <= PATIENCE;
      const again = message && had ? Math.min(had.n, a.shapes.length - 1) : -1, boxes = a.shapes.map((laid) => box(a, laid, 0, 0)), same = free || waits || again < 0 ? null : this.find(w, on, room, hand, l.kind, [boxes[again]!], true); // in the same rows, if they have a place anywhere
      const found = free || waits ? null : same && same.cost < CLEAR ? { ...same, n: again } : this.find(w, on, room, hand, l.kind, boxes, again >= 0), to: Stands | null = found ? { key: a.key, x: found.x, y: found.y, n: found.n, moved: !!had && this.waited <= PATIENCE, take } : free ? had : null;
      if (!to) { lost += LOST[l.kind]; if (!dry && message) this.lacks = true; continue; } // it comes as soon as there is a place
      if (found?.own) { if (!message) lost += ON_OWN; } else if (!dry && message) this.waited = 0;
      const laid = shape(a, to), r = box(a, laid, to.x, to.y); room.taken.push(r); if (dry) continue;
      to.take = take; this.at.set(a.name, to); this.taken.push(r); if (message) this.read = { l, r }; w.c.save(); w.c.translate(to.x, to.y); w.c.scale(k, k); this.paint(w, hand, laid, l); w.c.restore();
    }
    return lost;
  }
  /** The same words in rows of different length, the longest first: beside somebody there is only room for short ones. But a column with hardly more than a word to each row is not read any more: rather above or below, or a moment later. */
  private shapes(c: Ink, on: Space, hand: Hand, k: number, input: Hands, key: string, l: Line): Laid[] {
    let had = this.cache.get(key); if (had) return had; const most = Math.min(hand.most / Math.min(1, k), (on.right - on.left) / k), title = l.title ? tokensOf(input, show('tell_title', l.title)) : [], whole = wordsOf(input, l), text = l.piece ? pieceOf(whole, ...l.piece) : whole; had = [];
    for (const share of brief(l.kind) ? [1, 0.45] : [1, 0.68, 0.5, 0.4]) { const laid = lay(c, hand, padOf(hand, l.kind), title, text, most * share), words = title.length + text.length; if (had.length && !brief(l.kind) && words > 3 && laid.rows.length * 1.5 > words) break; if (!had.length || laid.w < had.at(-1)!.w - 20) had.push(laid); } this.cache.set(key, had); return had;
  }
  /** The free place nearest to where such a line belongs; over somebody only when there is none beside him. Where it is crowded less air will do. */
  private find(w: Writer, on: Space, room: Room, hand: Hand, kind: Line['kind'], shapes: readonly Rect[], again = false): Found | null {
    const best = this.search(w, on, room, hand, kind, shapes, brief(kind) ? AIR + 2 : APART, brief(kind) ? SIDE : AIR, again); if (best && best.cost < (brief(kind) ? OWN : CLEAR)) return best;
    const close = this.search(w, on, room, hand, kind, shapes, AIR, AIR, again); return close && (!best || close.cost < best.cost) ? close : best;
  }
  private search({ him, cockpit, large }: Writer, on: Space, room: Room, hand: Hand, kind: Line['kind'], shapes: readonly Rect[], air: number, side: number, again: boolean): Found | null {
    const prompt = brief(kind), centre = prompt || hand.centre || cockpit, top = on.high + 24, floor = on.low - 26, all = [...room.taken, ...him], faces = him.map(faceOf), onPlace = !prompt && (again || room.taken.some((r) => r.what === 'speech')) ? CLEAR : PLACE, onOwn = kind === 'offer' || (!prompt && this.waited > PATIENCE) ? OWN : Infinity; let best: Found | null = null, least = Infinity;
    for (const [n, { x1: w, y1: h }] of shapes.entries()) {
      const mid = (on.W - w) / 2, home = prompt ? on.at(cockpit ? PANEL : PROMPT) : cockpit ? on.high + PRINT.top + printHeight(large) + 10 : hand.foot ? on.low - 40 - h : on.high + HEAD;
      // Wherever there is a free place, there is one that touches something: a margin, or one of the things and people that are there already. Messages keep to the margins, as machines do; a prompt belongs to the moment and stands as near to the middle as it can.
      const xs = [mid, on.left, on.right - w, ...all.flatMap((r) => [r.x1 + side, r.x0 - side - w])].filter((x) => x >= on.left && x + w <= on.right).map((x) => [x, centre ? Math.abs(x - mid) * 0.12 : x === on.left ? 0 : x === on.right - w ? 30 : 40 + (x - on.left) * 0.1] as const);
      const ys = [home, top, floor - h, ...all.flatMap((r) => [r.y1 + air, r.y0 - air - h])].filter((y) => y >= top && y + h <= floor);
      for (const [x, off] of xs) for (const y of ys) {
        const far = n * NARROW + off + Math.abs(y - home); if (far >= least) continue; const q: Rect = { x0: x - side + 1, y0: y - air + 1, x1: x + w + side - 1, y1: y + h + air - 1 };
        const on = !room.inWay(q, 0) ? 0 : !room.inWay(q, 0, false, 'place') ? onPlace : !room.inWay(q, 0, true) ? onOwn : Infinity, cost = far + on + (him.some((r) => meets(r, q)) ? HIM : 0) + (faces.some((r) => meets(r, q)) ? HIM : 0);
        if (cost < least) { least = cost; best = { x, y: 2 * Math.round(y / 2), n, own: on === OWN, cost }; }
      }
    }
    return best;
  }
  private paint({ c, fill }: Writer, hand: Hand, laid: Laid, l: Line): void {
    const pad = padOf(hand, l.kind), inner = laid.w - pad[0] - pad[2], from = (w: number): number => pad[0] + (hand.centre || brief(l.kind) ? (inner - w) / 2 : laid.back ? inner - w : 0);
    if (pad !== hand.slim) hand.ground?.(c, { x0: 0, y0: 0, x1: laid.w, y1: laid.h }, laid.rows.map((r) => ({ x: from(r.w), y: r.y, w: r.w })), l.kind);
    for (const r of laid.rows) for (const { x, bit, plate: p } of r.bits) if (p) hand.key(c, p, from(r.w) + x, r.y + (hand.tall - p.h) / 2); else { const { word, ink } = bit as { word: string; ink?: string }; hand.write(c, word, from(r.w) + x, r.y, { line: laid.line, kind: l.kind, title: r.title, fill, ink: ink ?? (r.title ? l.who?.color : undefined) }); }
    if (!held(l)) return;
    const y = laid.h + 3; c.fillStyle = '#050505'; c.fillRect(pad[0] - 2, y - 2, inner + 4, 9); c.fillStyle = '#5b5b58'; c.fillRect(pad[0], y, inner, 5); c.fillStyle = hand.bar; c.fillRect(pad[0], y, inner * Math.min(1, l.held!), 5);
  }
}
/** What stands for a text in time: seconds after which it can have been read, while also watching the picture. Of the game's own words, a button being one letter, so that a run is the same in every language. */
export const readIn = (text: string): number => 0.9 + text.replace(NAMED, 'E').length * 0.052;
