import { tongue } from '../core/tongue.ts';

/**
 * Character generators: the 1-bit lettering that cameras, recorders and caption decoders put into a picture. Drawn for this
 * engine after the chips of the time. A glyph is a few strokes of a square pen on a grid, "x y" pairs in base 36, strokes apart
 * by spaces; the pen leaves the stair-stepped diagonals and cut corners those chips have.
 */

export interface Rom {
  /** Cell in dots, how far down the capitals start, and the pen. */
  readonly w: number; readonly h: number; readonly top: number; readonly pen: readonly [number, number];
  readonly glyphs: Readonly<Record<string, string>>;
  /** Ready-made rows for pictures that are no strokes: hex, one number per row. */
  readonly icons?: Readonly<Record<string, readonly number[]>>;
}

const rows = (n: number, f: (y: number) => number): number[] => Array.from({ length: n }, (_, y) => f(y));
/** Bits x0..x1 set; bit 0 is the leftmost dot. */
const run = (x0: number, x1: number): number => { let b = 0; for (let x = Math.max(0, x0); x <= x1; x++) b |= 1 << x; return b; };

/** 12 x 18 dots: date stamps and displays of camcorders and car recorders. Two dots thick, so tape cannot wash it out. */
export const DISPLAY: Rom = {
  w: 12, h: 18, top: 1, pen: [2, 2],
  glyphs: {
    0: '022060828c6e2e0c02', 1: '1340 404e 1e7e', 2: '0302206082850d0e8e', 3: '022060828566789c6e2e0c 3767', 4: '606e 60090a8a', 5: '80000666888c6e2e0c',
    6: '826020020c2e6e8c886606', 7: '02008083393e', 8: '2060828567898c6e2e0c0927050220 2767', 9: '882806022060828c6e2e0c', A: '0e033050838e 0888',
    B: '0060828567898c6e0e00 0767', C: '83826020020c2e6e8c8b', D: '0050838b5e0e00', E: '80000e8e 0767', F: '80000e 0767', G: '83826020020c2e6e8c8858',
    H: '000e 808e 0787', I: '1070 404e 1e7e', J: '808c6e2e0c0a', K: '000e 8082178c8e', L: '000e8e', M: '0e0045808e', N: '0e00 028c 808e', O: '3050838b5e3e0b0330',
    P: '0e006082866808', Q: '3050838b5e3e0b0330 5a8e', R: '0e006082866808 488c8e', S: '82602002052767898c6e2e0c', T: '0080 404e', U: '000c2e6e8c80', V: '00084e8880',
    W: '000e498e80', X: '00028c8e 80820c0e', Y: '0003478380 474e', Z: '0080820c0e8e', ':': '33434434 3a4a4b3b', '-': '0787 0888', '.': '3d4d4e3e', ',': '3d4d4e2g',
    '/': '80820c0e', "'": '4043', '"': '2023 6063', '!': '4049 4d4e', '?': '030220608285484a 4d4e', '(': '60333b6e', ')': '20535b2e', '+': '434b 0787',
    '%': '0010 0111 81820c0d 7d8d 7e8e', '&': '8e151230506264090c2e5e8a', '#': '212d 616d 0484 0a8a', '*': '434b 147a 741a', '=': '0585 0989', '·': '47', '<': '71177d',
    '>': '11771d', '°': '3050523230', _: '0e8e', '$': '82602002052767898c6e2e0c 404e', '[': '60303e6e', ']': '20505e2e',
  },
  icons: {
    '●': rows(18, (y) => { const d = Math.abs(y - 8.5); return d < 5.6 ? run(6 - Math.round(Math.sqrt(30 - d * d)), 5 + Math.round(Math.sqrt(30 - d * d))) : 0; }),
    '▶': rows(18, (y) => (y >= 2 && y <= 15 ? run(1, 1 + Math.round(1.45 * Math.min(y - 1.5, 15.5 - y))) : 0)),
    '◀': rows(18, (y) => (y >= 2 && y <= 15 ? run(10 - Math.round(1.45 * Math.min(y - 1.5, 15.5 - y)), 10) : 0)),
    '❚': rows(18, (y) => (y >= 2 && y <= 15 ? run(1, 4) | run(7, 10) : 0)),
    '■': rows(18, (y) => (y >= 3 && y <= 14 ? run(1, 10) : 0)),
    '▮': rows(18, (y) => (y >= 2 && y <= 15 ? run(1, 9) : 0)), '▯': rows(18, (y) => (y === 2 || y === 3 || y === 14 || y === 15 ? run(1, 9) : y > 3 && y < 14 ? run(1, 1) | run(9, 9) : 0)),
  },
};

/** 16 x 13 dots, half as wide as high: the closed-caption decoder in a 1990s television. */
export const DECODER: Rom = {
  w: 16, h: 13, top: 2, pen: [4, 1],
  glyphs: {
    0: '4060a2a66848060240', 1: '225058 2888', 2: '02012080a1a30708a8', 3: '012080a1a384a5a7882807 4484', 4: '800506a6 8088', 5: 'a0000383a4a7882807',
    6: 'a1802001072888a7a58404', 7: '00a0a24548', 8: '2080a1a384a5a78828070524030120 2484', 9: 'a42403012080a1a7882807', A: '08024060a2a8 05a5',
    B: '0080a1a384a5a7880800 0484', C: 'a2a1802001072888a7a6', D: '0060a2a6680800', E: 'a00008a8 0484', F: 'a00008 0484', G: 'a2a1802001072888a7a565',
    H: '0008 a0a8 04a4', I: '2080 5058 2888', J: 'a0a788280706', K: '0008 a0a134a7a8', L: '0008a8', M: '080055a0a8', N: '0800a8a0', O: '2080a1a78828070120',
    P: '080080a1a38404', Q: '2080a1a78828070120 66a8', R: '080080a1a38404 54a7a8', S: 'a1802001032484a5a7882807', T: '00a0 5058', U: '00072888a7a0', V: '000458a4a0',
    W: '000853a8a0', X: '0001a7a8 a0a10708', Y: '000154a1a0 5458', Z: '00a0a10708a8', '.': '5758', ',': '575839', "'": '5052', '"': '2022 8082', '!': '5055 5758',
    '?': '012080a1a355 5758', '-': '1494', ':': '5253 5657', ';': '5253 565738', '(': '80525688', ')': '20525628', '/': 'a0a10708', '&': 'a823214060717205072868a5',
    '#': '3038 7078 02a2 06a6', '%': 'a0a10708 0010 98a8', '+': '5256 1494', '*': '5155 1294 9214', '=': '1393 1595', '·': '5455', '>': '218427', '<': '812487', '[': '80404888',
    ']': '20606828', '$': 'a1802001032484a5a7882807 5058', '♪': '6066 60a1a2 1636 0747',
  },
};

/** 5 x 7 dots, as columns with the top dot in bit 0: time-lapse recorders and old date generators. */
const COLUMNS = '0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649552250 0005030000 001c224100 0041221c00 082a1c2a08 08083e0808 0050300000 0808080808 0060600000 2010080402 3e5149453e 00427f4000 4261514946 2141454b31 1814127f10 2745454539 3c4a494930 0171090503 3649494936 064949291e 0036360000 0056360000 0008142241 1414141414 4122140800 0201510906 3e4141594e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090101 3e41415132 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f0204027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 7f2018207f 6314081463 0304780403 6151494543 007f414100 0204081020 0041417f00'.split(' ');
const matrix = (code: number): number[] | null => { const s = COLUMNS[code - 32]; return s ? rows(9, (y) => { let b = 0; if (y >= 1 && y <= 7) for (let x = 0; x < 5; x++) if ((parseInt(s.slice(x * 2, x * 2 + 2), 16) >> (y - 1)) & 1) b |= 1 << x; return b; }) : null; };
export const MATRIX: Rom = { w: 6, h: 9, top: 1, pen: [1, 1], glyphs: {}, icons: { ...Object.fromEntries(COLUMNS.map((_, i) => [String.fromCharCode(32 + i), matrix(32 + i)!])), '·': rows(9, (y) => (y === 4 ? run(2, 2) : 0)) } };

/** Accents as small pictures, a dot of theirs as wide as the pen: above a letter, and below it. */
const ABOVE: Readonly<Record<string, readonly string[]>> = { '\u0301': ['..#', '.#.'], '\u0300': ['#..', '.#.'], '\u0302': ['.#.', '#.#'], '\u030c': ['#.#', '.#.'], '\u0303': ['.##.#', '#.##.'] /* five dots: with three the tape made an acute of it, NÁO for NÃO */, '\u0308': ['#.#'], '\u030a': ['.#.', '#.#', '.#.'], '\u0306': ['#.#', '###'], '\u0304': ['###'], '\u0307': ['.#.'], '\u030b': ['#.#', '#.#'], '\u0309': ['.##', '.#.'] };
const BELOW: Readonly<Record<string, readonly string[]>> = { '\u0327': ['.#', '#.'], '\u0328': ['#.', '.#'], '\u0323': ['#'], '\u0326': ['.#', '#.'] };
/** Letters with a stroke through them, and those that stand on their heads. */
const CROSSED: Readonly<Record<string, string>> = { Ł: 'L', Ø: 'O', Đ: 'D', Ħ: 'H' }, TURNED: Readonly<Record<string, string>> = { '¿': '?', '¡': '!' };
/**
 * A capital with its accent, made and not drawn: capitals fill their cell to the top, so the generators of the time made accented ones a little shorter. Rows that only repeat
 * the one before go, and the mark stands in the room that leaves. Null when the letter or a mark is none of ours.
 */
function accented(rom: Rom, ch: string): number[] | null {
  const upside = dots(rom, TURNED[ch] ?? ''); if (upside) { const a = upside.findIndex((r) => r), b = upside.findLastIndex((r) => r); return upside.map((_, y) => (y >= a && y <= b ? [...Array(rom.w).keys()].reduce((r, x) => r | (((upside[a + b - y]! >> (rom.w - 1 - x)) & 1) << x), 0) >> (rom.w - rom.pen[0] > 4 ? 1 : 0) : 0)); }
  const crossed = CROSSED[ch], [base, ...marks] = crossed ? [crossed] : [...ch.normalize('NFD')], plain = base === ch ? null : dots(rom, base ?? ''); if (!plain || (!crossed && !marks.length) || marks.some((m) => !ABOVE[m] && !BELOW[m])) return null;
  const out = [...plain], dot = rom.w > 8 ? 2 : 1, high = rom.pen[1], up = marks.filter((m) => ABOVE[m]), down = marks.filter((m) => BELOW[m]); let top = out.findIndex((r) => r), end = out.findLastIndex((r) => r);
  /** Takes out `n` rows, from the top or from the foot: first those that are like their neighbour, then one in the middle. */
  const shorter = (n: number, foot: boolean): void => {
    for (; n > 0; n--) {
      let y = -1; if (foot) { for (let i = end - 1; i > top && y < 0; i--) if (out[i] === out[i - 1]) y = i; } else for (let i = top + 2; i < end && y < 0; i++) if (out[i] === out[i - 1]) y = i;
      if (y < 0) y = Math.round((top + end) / 2); if (foot) { for (let i = y; i < end; i++) out[i] = out[i + 1]!; out[end--] = 0; } else { for (let i = y; i > top; i--) out[i] = out[i - 1]!; out[top++] = 0; }
    }
  };
  // One row to each dot of a mark: two would take a quarter of the letter's height, and QUéDATE looks like a small letter in a word of capitals.
  const put = (mark: readonly string[], x: number, y: number): number => { for (const row of mark) { if (y >= 0 && y < rom.h) [...row].forEach((c, i) => { if (c === '#') out[y]! |= run(x + i * dot, x + i * dot + dot - 1); }); y++; } return y; };
  const middle = (mark: readonly string[]): number => Math.round((rom.w - dot - mark[0]!.length * dot) / 2) + (rom.w > 14 ? 1 : 0), tall = (list: readonly string[], of: typeof ABOVE): number => list.reduce((n, m) => n + of[m]!.length, 0);
  if (up.length) { const need = tall(up, ABOVE) + 1; shorter(Math.max(0, need - top), false); let y = top - need; for (const m of [...up].reverse()) y = put(ABOVE[m]!, middle(ABOVE[m]!), y); }
  if (down.length) { const gap = down[0] === '\u0323' ? 1 : 0; shorter(Math.max(0, tall(down, BELOW) - (rom.h - 1 - end) + gap), true); let y = end + 1 + gap; for (const m of down) y = put(BELOW[m]!, m === '\u0328' ? rom.w - 3 - 2 * dot : middle(BELOW[m]!), y); }
  if (crossed) { const flat = ch === 'Đ' || ch === 'Ħ', mid = (top + end) / 2; for (let i = 0; i < (ch === 'Đ' ? 3 : 6) * dot; i++) { const y = Math.round(flat ? mid : mid + (3 * dot - i) * (high > 1 ? 1 : 0.5)); for (let j = 0; j < high; j++) if (y + j >= 0 && y + j < rom.h) out[y + j]! |= run(Math.min(rom.w - 2, i + (ch === 'Ø' ? 1 : 0)), Math.min(rom.w - 2, i + (ch === 'Ø' ? 1 : 0))); } }
  return out;
}

const drawn = new Map<Rom, Map<string, readonly number[] | null>>();
/** The dots of one character: a number per row, bit 0 leftmost. Null when the generator does not have it, not even as a letter with an accent. */
export function dots(rom: Rom, ch: string): readonly number[] | null {
  let cache = drawn.get(rom);
  if (!cache) drawn.set(rom, (cache = new Map()));
  const have = cache.get(ch);
  if (have !== undefined) return have;
  const icon = rom.icons?.[ch], strokes = rom.glyphs[ch];
  let out: number[] | null = icon ? [...icon] : null;
  if (!out && strokes) {
    out = new Array(rom.h).fill(0) as number[];
    const [pw, ph] = rom.pen, stamp = (x: number, y: number): void => { for (let j = 0; j < ph; j++) if (out![y + j + rom.top] !== undefined) out![y + j + rom.top] |= run(x, x + pw - 1); };
    for (const s of strokes.split(' ')) {
      const p: [number, number][] = [];
      for (let i = 0; i < s.length; i += 2) p.push([parseInt(s[i], 36), parseInt(s[i + 1], 36)]);
      for (let i = 0; i < p.length; i++) {
        const [x0, y0] = p[Math.max(0, i - 1)], [x1, y1] = p[i], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let k = 0; k <= n; k++) stamp(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n));
      }
    }
  }
  if (!out && ch) out = accented(rom, ch);
  cache.set(ch, out);
  return out;
}

/** Is there a letter in it that this generator cannot write: Chinese, Arabic, Cyrillic? Then the whole line is drawn with the device's own font (lettering.ts), because half a line of each looks broken. */
export const foreign = (rom: Rom, text: string): boolean => { for (const c of tongue.upper(text.normalize('NFC')).replace(/[ŒÆ]/g, '') /* those it writes as two letters */) if (c > '~' && /[\p{L}\p{M}\p{Nd}]/u.test(c) && !dots(rom, c)) return true; return false; };
/** What a generator can show of a text: capitals, plain quotation marks and dashes; what it does not know becomes a gap. A text in a writing it does not have at all stays as it is, for `foreign`. */
/** `line`: the whole line of which this is a word. In one that is drawn with the device's own letters every sign stays what it is: a comma after a button, Chinese quotation marks. */
export function spell(rom: Rom, text: string, line = text): string {
  const own = tongue.upper(text.normalize('NFC')).replace(/[\u200b\u200e\u200f\u2066-\u2069]/g, ''); if (foreign(rom, line)) return own; // with its joiners: Bengali and Hindi build letters of them
  const flat = own.replace(/[‘’`´]/g, "'").replace(/«\s*|\s*»|[“”„]/g, '"').replace(/[–—−\u2010\u2011]/g, '-').replace(/…/g, '...').replace(/Æ/g, 'AE').replace(/Œ/g, 'OE').replace(/×/g, 'X');
  let out = '';
  for (const c of flat.replace(/[\u200c\u200d]/g, '')) out += /[ \u00a0\u202f]/.test(c) /* a space that holds goes on holding */ || dots(rom, c) ? c : ' ';
  return out;
}

/** Which way a text runs: one with Arabic or Hebrew letters from right to left. Numbers and Latin names keep their order in it by themselves. */
export const flow = (text: string): CanvasDirection => (/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(text) || (tongue.dir === 'rtl' && !/\p{L}/u.test(text) && /\d\u2069?[.,:;!?\u060c\u061b\u061f]+$/.test(text)) /* "4:" in an Arabic row: the colon belongs to the sentence and not to the figure */ ? 'rtl' : 'ltr');

export interface Runs { x: number; y: number; n: number }
/** A line of text as horizontal runs of dots, in dots from its top left corner. */
export function runs(rom: Rom, text: string): Runs[] {
  const out: Runs[] = [];
  let left = 0;
  for (const c of text) {
    const g = dots(rom, c);
    if (g) for (let y = 0; y < g.length; y++) for (let x = 0; x < rom.w; x++) if ((g[y] >> x) & 1) { const from = x; while ((g[y] >> (x + 1)) & 1) x++; out.push({ x: left + from, y, n: x - from + 1 }); }
    left += rom.w;
  }
  return out;
}

/** Writings whose letters are built together, Devanagari, Bengali, Arabic, Thai: nothing may come between them. */
export const BUILT = /(?![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}\p{Script=Inherited}])\p{L}/u;
const fine = (text: string, high: number): boolean => high < 30 && BUILT.test(text); /* letters built of small loops, in a small cell: bold they fill up, and व reads as य */
/** The device's own letters for a writing no generator has, in a cell so many lines high; and how wide a cell is for its height. */
const strangeFont = (high: number, text: string): string => `${fine(text, high) ? 400 : 700} ${high * 0.84}px "Helvetica Neue", Arial, sans-serif`, WIDE = 0.58;
const SPARE = 2; /* lines above and below its cell that such a small line may use: a row of captions is 30 lines high and its cell 26 */
/** How far up and down these writings reach: every word of them, every row and every caption gets one size and one line to stand on, or the line that runs through at its head would jump from word to word. */
const REACH: readonly (readonly [RegExp, string, 'small'?])[] = [[/\p{Script=Devanagari}/u, 'र्टिँकुृ'], [/\p{Script=Bengali}/u, 'র্টিঁকুৃ'], [/\p{Script=Arabic}/u, 'أإجيعلآ', 'small' /* only where letters may grow: two rows of a caption in two sizes */]];
let pen: OffscreenCanvasRenderingContext2D | null = null;
const met = new Map<string, { wide: number; k: number; base: number }>(), laid = new Map<string, { list: Runs[]; wide: number }>();
/** How such a line stands in a cell `high` lines high: its width, how much smaller it gets where accents or tails would not fit, and the line it stands on. */
function meet(text: string, high: number): { wide: number; k: number; base: number } {
  const key = `${high} ${text}`, had = met.get(key); if (had) return had; pen ??= new OffscreenCanvas(8, 8).getContext('2d')!;
  pen.font = strangeFont(high, text); pen.direction = flow(text); const m = pen.measureText(text), far = REACH.find(([of, , small]) => of.test(text) && (!small || fine(text, high))), all = far && pen.measureText(far[1]), up = Math.max(m.actualBoundingBoxAscent, all?.actualBoundingBoxAscent ?? 0), down = Math.max(m.actualBoundingBoxDescent, all?.actualBoundingBoxDescent ?? 0), small = fine(text, high), room = high + (small ? 2 * SPARE : 0), k = Math.min(small ? 1.3 : 1, room / Math.max(1, up + down)), out = { wide: m.width * k, k, base: Math.min(room - down * k, Math.max(up * k, room * (small ? 0.7 : 0.79))) };
  met.set(key, out); if (met.size > 400) met.delete(met.keys().next().value!); return out;
}
/** The room between two words of such a line: a cell of the generator is twice what these writings leave. */
export const gapOf = (rom: Rom, text: string, dx: number, dy: number): number => (REACH.some(([of]) => of.test(text)) ? meet(' ', rom.h * dy).wide * stretch(rom, dx, dy) : rom.w * dx);
/** How much wider than usual the dots of a generator are set here. */
const stretch = (rom: Rom, dx: number, dy: number): number => (rom.w * dx) / (WIDE * rom.h * dy);
/** "PLAY ▶": the signs of a deck are its own in every language, and stand behind the word. */
const SIGN = /^(.+) ([●▶◀❚■▮▯])$/u;
/** The width of a line in units, its dots `dx` wide and `dy` high: letters times cell, or what the device's letters take. `odd`: those are used in any case, for the rest of the line needs them. */
export function wideOf(rom: Rom, text: string, dx: number, dy: number, odd = foreign(rom, text)): number { if (!odd) return [...text].length * rom.w * dx; const s = SIGN.exec(text); return meet(s?.[1] ?? text, rom.h * dy).wide * stretch(rom, dx, dy) + (s ? 1.6 * rom.w * dx : 0); }
/**
 * Such a line as runs of dots: drawn once, and whatever is nearly half covered counts. They are finer than the generator's own, one to a line of the picture, or Chinese would be a blot; the
 * hard edges and the black round them still make it lettering of the machine. `dense`: dots to a unit from left to right.
 */
export function strange(rom: Rom, text: string, dx: number, dy: number, dense: number): { list: readonly Runs[]; wide: number } {
  const high = rom.h * dy, across = stretch(rom, dx, dy) * dense, key = `${high} ${across.toFixed(3)} ${text}`, had = laid.get(key); if (had) return had;
  const s = SIGN.exec(text); if (s) {
    const word = strange(rom, s[1]!, dx, dy, dense), kx = dx * dense, back = flow(s[1]!) === 'rtl', at = back ? 0 : word.wide + 0.6 * rom.w * kx, by = back ? 1.6 * rom.w * kx : 0;
    const out = { list: [...word.list.map((r) => ({ ...r, x: r.x + by })), ...runs(rom, s[2]!).flatMap((r) => Array.from({ length: dy }, (_, i) => ({ x: at + r.x * kx, y: r.y * dy + i, n: r.n * kx })))], wide: word.wide + 1.6 * rom.w * kx }; laid.set(key, out); return out; // never mirrored: it says which way the tape runs
  }
  const { wide, k, base } = meet(text, high), W = Math.ceil(wide * across) + 8, small = fine(text, high), over = small ? SPARE : 0, H = high + 2 * over, c = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, list: Runs[] = [];
  c.font = strangeFont(high, text); c.direction = flow(text); c.textAlign = 'left'; const least = small ? 90 : 117; c.setTransform(across * k, 0, 0, k, 4, base); c.fillText(text, 0, 0);
  const { data: d } = c.getImageData(0, 0, W, H), ink = (x: number, y: number): number => (x < W && y >= 0 && y < H ? d[(y * W + x) * 4 + 3]! : 0), solid = (x: number, y: number): boolean => ink(x, y) > least;
  /** A stroke one line high stands in only one of the two fields, and every other picture is without it: म reads as ग. It gets the line above or below it as well, whichever has more of it. */
  const lone = (x: number, y: number): boolean => small && solid(x, y) && !solid(x, y - 1) && !solid(x, y + 1), on = (x: number, y: number): boolean => solid(x, y) || (lone(x, y - 1) && ink(x, y) >= ink(x, y - 2)) || (lone(x, y + 1) && ink(x, y) > ink(x, y + 2));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) { const from = x; while (on(x + 1, y)) x++; list.push({ x: from - 4, y: y - over, n: x - from + 1 }); }
  const out = { list, wide: wide * across }; laid.set(key, out); if (laid.size > 60) laid.delete(laid.keys().next().value!); return out;
}

/** The same lettering for the page: sharp at any size, one path, colour from CSS. `dot` is how wide a dot is for its height. */
export function romSVG(text: string, o: { rom?: Rom; dot?: number; edge?: string } = {}): string {
  const rom = o.rom ?? DISPLAY, k = o.dot ?? 0.98, own = spell(rom, text), n = (v: number) => String(Math.round(v * 100) / 100);
  if (foreign(rom, own)) { // in lines of a picture, two to a dot
    const { list, wide } = strange(rom, own, k * 2, 2, 1), high = rom.h * 2, path = (e: number): string => list.map((r) => `M${r.x - e} ${r.y - e}h${r.n + 2 * e}v${1 + 2 * e}h${-(r.n + 2 * e)}z`).join('');
    return `<svg class="rom" xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n(wide + 4)} ${high + 4}" style="aspect-ratio:${n(wide + 4)}/${high + 4}" role="img" aria-label="${text.replace(/[&<>"]/g, '')}">${o.edge ? `<path fill="${o.edge}" d="${path(2)}"/>` : ''}<path fill="currentColor" d="${path(0)}"/></svg>`;
  }
  const list = runs(rom, own);
  const path = (e: number): string => list.map((r) => `M${n((r.x - e) * k)} ${r.y - e}h${n((r.n + 2 * e) * k)}v${1 + 2 * e}h${n(-(r.n + 2 * e) * k)}z`).join('');
  const w = [...own].length * rom.w * k;
  return `<svg class="rom" xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${n(w + 2)} ${rom.h + 2}" style="aspect-ratio:${n(w + 2)}/${rom.h + 2}" role="img" aria-label="${text.replace(/[&<>"]/g, '')}">${o.edge ? `<path fill="${o.edge}" d="${path(1)}"/>` : ''}<path fill="currentColor" d="${path(0)}"/></svg>`;
}
