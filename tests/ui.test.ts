// The parts of the ui that need no browser: lettering, stamps, closed captions, readings, running order, styles, thumb controls.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { actionsOf } from '../engine/src/core/game.ts';
import { art, ENDING, endingOf, tally, twoRows } from '../engine/src/ui/art.ts';
import { Clicks } from '../engine/src/ui/clicks.ts';
import { balanced, bannerLength, bannerPhase, placeBanner, settings } from '../engine/src/ui/banner.ts';
import { chosen, lookFor, MOST_ROWS, readBoard } from '../engine/src/ui/board.ts';
import { captionLength, captionPhase, placeCaption } from '../engine/src/ui/captions.ts';
import { COLUMNS, Cues, pages, PRINT, PRINTED, readingTime, spokenOnly, spreadOf } from '../engine/src/ui/cues.ts';
import { badRange, Jumps, type Range, reading } from '../engine/src/ui/gauges.ts';
import { Robot, separateHands } from '../engine/src/ui/hands.ts';
import { romText, write } from '../engine/src/ui/lettering.ts';
import { cloth, lapLine, letters, ordinal } from '../engine/src/ui/network.ts';
import { addressRows, breakRows, KINDS, onSheets, type PaperKind, sharedOut, sheetsOf, sheetTime, sketchRoom } from '../engine/src/ui/paper.ts';
import { plate } from '../engine/src/ui/keys.ts';
import { DECODER, DISPLAY, dots, foreign, MATRIX, romSVG, runs, spell } from '../engine/src/ui/rom.ts';
import { AIR, area, BLOCK, boxesOf, clash, corner, type Rect, Room } from '../engine/src/ui/room.ts';
import { counter, STAMP, stampRows } from '../engine/src/ui/stamps.ts';
import { lookOf, STYLES, styleFor } from '../engine/src/ui/style.ts';
import { planTouch } from '../engine/src/ui/thumbs.ts';
import { checkScreens, freeOf } from '../engine/src/ui/own-pages.ts';
import { CARD, PAGE, type Title, Turns } from '../engine/src/ui/turns.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import { Cam } from '../engine/src/camera/index.ts';
import { OWN } from '../engine/src/core/own-lines.ts';
import { tongue, width } from '../engine/src/core/tongue.ts';
import { presets } from '../engine/src/input/presets.ts';
import { inputSettings } from '../engine/src/input/menu.ts';
import { actionsFor } from '../engine/src/input/sets.ts';
import { Hud } from '../engine/src/ui/hud.ts';
import { initials, Ui } from '../engine/src/ui/index.ts';
import { Marks } from '../engine/src/ui/marks.ts';
import { Reader } from '../engine/src/ui/reader.ts';
import { GameScreens } from '../engine/src/ui/screens.ts';
import { Couch } from '../engine/src/ui/join.ts';
import * as penOf from '../engine/src/ui/pen.ts';
import { Sheet } from '../engine/src/ui/sheet.ts';
import { Space } from '../engine/src/ui/space.ts';
import { Told } from '../engine/src/ui/told.ts';
import { titleRows } from '../engine/src/ui/paper.ts';
import { rig } from './helpers/input.ts';

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-./'";
/** A pen that leaves no trace and takes every letter to be 0.55 of its size wide: enough to find places without a browser. */
const pen = (): any => { const own: Record<string, unknown> = { font: '10px x', letterSpacing: '0px' }; return new Proxy(own, { get: (o, k: string) => (k in o ? o[k] : k === 'measureText' ? (t: string) => ({ width: [...t].length * (parseFloat(String(own['font'])) * 0.55 + parseFloat(String(own['letterSpacing']))) }) : k === 'getTransform' ? () => ({ a: 1.125, d: 1, e: 0, f: 0 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (o, k: string, v) => { o[k] = v; return true; } }); };
(globalThis as any).OffscreenCanvas ??= class { width = 720; height = 480; private c = pen(); constructor() { this.c.canvas = this; } getContext() { return this.c; } };

describe('buttons on the tape', () => {
  test('the square of a PlayStation controller has four full corners, and is as heavy on the right as on the left', () => {
    /** A canvas that knows discs and boxes, which is all that this sign is made of. */
    class Small { readonly data: Uint8ClampedArray; readonly width: number; readonly height: number; constructor(w: number, h: number) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); }
      getContext() { const { width: W, height: H, data } = this; let sx = 1, sy = 1, disc = [0, 0, 0]; const put = (hex: string, inside: (x: number, y: number) => boolean): void => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside((x + 0.5) / sx, (y + 0.5) / sy)) data.set([1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).concat(255), (y * W + x) * 4); };
        const c = { canvas: this, fillStyle: '#000000', scale(x: number, y: number) { sx = x; sy = y; }, beginPath() {}, arc(x: number, y: number, r: number) { disc = [x, y, r]; }, fill() { put(c.fillStyle, (x, y) => Math.hypot(x - disc[0]!, y - disc[1]!) <= disc[2]!); }, fillRect(x: number, y: number, w: number, h: number) { put(c.fillStyle, (u, v) => u >= x && u < x + w && v >= y && v < y + h); }, getImageData: () => ({ data }), putImageData() {}, measureText: () => ({ width: 0 }) }; return c; } }
    const before = (globalThis as any).OffscreenCanvas; (globalThis as any).OffscreenCanvas = Small; try {
      for (const [high, dx, dy] of [[36, 1.46, 2], [36, 2, 2], [36, 3, 2], [30, 2, 2], [24, 1, 2]] as const) {
        const s = plate({ control: 'square', style: 'playstation' } as any, { high, dot: { dx, dy }, font: 'x' }).sheet as unknown as Small, dark = (x: number, y: number): boolean => { const i = (y * s.width + x) * 4; return s.data[i + 3]! > 0 && s.data[i]! < 100; }, all: [number, number][] = []; for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (dark(x, y)) all.push([x, y]);
        assert.ok(all.length > 20, `${high} high in dots of ${dx} by ${dy}: there is no sign`); const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))], [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))], mid = (y0 + y1) >> 1, centre = (x0 + x1) >> 1, name = `${high} high in dots of ${dx} by ${dy}`;
        for (let x = x0; x <= x1; x++) assert.ok(dark(x, y0) && dark(x, y1), `${name}: a gap above or below`); for (let y = y0; y <= y1; y++) assert.ok(dark(x0, y) && dark(x1, y), `${name}: a corner is missing`); assert.ok(!dark(centre, mid), `${name}: it is filled`);
        const run = (x: number, step: number): number => { let n = 0; while (dark(x, mid)) { n++; x += step; } return n; }, [left, right] = [run(x0, 1), run(x1, -1)]; let top = 0; while (dark(centre, y0 + top)) top++; assert.ok(Math.abs(left - right) <= 1 && right * dx >= top * dy * 0.9, `${name}: ${left} dots left, ${right} right, ${top} above`);
      }
    } finally { (globalThis as any).OffscreenCanvas = before; }
  });
});

describe('character generators', () => {
  test('all three know every letter and figure a machine writes', () => { for (const rom of [DISPLAY, DECODER, MATRIX]) for (const c of LETTERS) assert.ok(dots(rom, c), `"${c}" is missing in the ${rom.w} x ${rom.h} generator`); });
  test('no glyph leaves its cell, and no two letters look the same', () => {
    for (const rom of [DISPLAY, DECODER, MATRIX]) {
      const seen = new Map<string, string>();
      for (const c of LETTERS) { const g = dots(rom, c)!; assert.equal(g.length, rom.h); for (const row of g) assert.ok(row >= 0 && row < 2 ** rom.w, `"${c}" is wider than ${rom.w} dots`); const k = g.join(); assert.ok(!seen.has(k), `"${c}" and "${seen.get(k)}" look the same`); seen.set(k, c); }
    }
  });
  test('texts lose what a generator cannot show, not their meaning', () => {
    assert.equal(spell(DISPLAY, 'Café “Łódź” – 5×'), 'CAFÉ "ŁÓDŹ" - 5X'); assert.equal(spell(DISPLAY, '« Là\u202f? » 5\u00a0:'), '"LÀ\u202f?" 5\u00a0:', 'French spaces and quotation marks'); assert.equal(spell(DISPLAY, 'র\u200d্যাম্প\u200b'), 'র\u200d্যাম্প', 'Bengali builds letters with its joiners'); assert.equal(spell(DISPLAY, 'Auf\u200clage'), 'AUFLAGE'); assert.equal(spell(DISPLAY, '+৮৯'), '+৮৯', 'figures alone in digits the generator does not have'); assert.equal(spell(DISPLAY, '،', 'المصباح ، واضغط'), '،', 'a comma after a button, in a line of Arabic'); assert.equal(spell(DISPLAY, '“请勿抹掉”……'), '“请勿抹掉”……'); assert.equal(spell(DECODER, 'a☃b'), 'A B');
  });
  test('capitals keep their accents: a little shorter, with the mark above or below, each different from the plain one', () => {
    for (const rom of [DISPLAY, DECODER, MATRIX]) for (const c of 'ÁÉÍÓÚÑÀÂÄÇĄĘČŠŽŘĚĞĂŻİŐŰŁØĐȘȚÅŮ¿¡·[]') { const g = dots(rom, c); assert.ok(g, `"${c}" is missing in the ${rom.w} x ${rom.h} generator`); assert.equal(g.length, rom.h); for (const row of g) assert.ok(row >= 0 && row < 2 ** rom.w, `"${c}" leaves its cell`); const plain = dots(rom, c.normalize('NFD')[0]!); assert.ok(!plain || c.normalize('NFD').length < 2 || g.join() !== plain.join(), `"${c}" looks like the plain letter`); }
    assert.equal(spell(DISPLAY, '[Fíñd thé réél ··]'), '[FÍÑD THÉ RÉÉL ··]'); assert.equal(spell(DECODER, 'x\u2068y\u2069'), 'XY', 'marks for the direction of writing take no room'); assert.equal(spell(DISPLAY, 'a\u2011b'), 'A-B', 'a hyphen that holds');
  });
  test('players at one screen are told apart by as few letters as it takes', () => { assert.deepEqual(initials(['ROJO', 'AZUL', 'AMARILLO', 'VERDE']), ['R', 'AZ', 'AM', 'V']); assert.deepEqual(initials(['VERMELHO', 'AZUL', 'AMARELO', 'VERDE']), ['VM', 'AZ', 'AM', 'VD']); assert.deepEqual(initials(['RED', 'BLUE']), ['R', 'B']); assert.deepEqual(initials(['UNIT 1', 'UNIT 2']), ['U1:', 'U2:'], 'U180 is no reading'); assert.deepEqual(initials(['الأحمر', 'الأزرق']), ['ح', 'ز']); });
  test('a writing the generators do not have stays whole, for the device to draw', () => { for (const t of ['你好', 'Привет', 'مرحبا', 'नमस्ते', 'xin chào Ơ']) assert.ok(foreign(DISPLAY, t), t); for (const t of ['Plain 12:45', 'á☃b', '♪ la', '▶']) assert.ok(!foreign(DISPLAY, t), t); assert.equal(spell(DISPLAY, '你好, a'), '你好, A'); });
  test('a line of text becomes runs from left to right', () => {
    const r = runs(DISPLAY, '--'); assert.equal(r.length, 6); assert.ok(r.some((q) => q.x >= DISPLAY.w)); assert.equal(runs(DISPLAY, '   ').length, 0);
  });
  test('and it is as wide as what is really written: three dots for an ellipsis, two letters for an sz', () => {
    for (const t of ['GRO\u00df\u2026', 'WAIT\u2026', 'PAUSE']) { const s = romSVG(t), [x0, , w] = /viewBox="([^"]+)"/.exec(s)![1]!.split(' ').map(Number) as [number, number, number], ends = [...s.matchAll(/M([\d.-]+) [\d.-]+h([\d.]+)/g)].map((m) => +m[1]! + +m[2]!); assert.ok(Math.max(...ends) <= x0 + w && Math.max(...ends) > (x0 + w) * 0.85, `${t}: ${Math.max(...ends)} of ${x0 + w}`); }
  });
  test('the same lettering for the page is one safe svg', () => { const s = romSVG('PAUSE ❚<b>'); assert.match(s, /^<svg class="rom"/); assert.match(s, /aria-label="PAUSE ❚b"/); assert.ok(!/NaN|undefined/.test(s)); });
});

describe('date stamps', () => {
  const at = '1994-10-21 23:48:07';
  test('each machine writes the clock its own way', () => {
    assert.deepEqual(stampRows('camcorder', at), ['PM 11:48', 'OCT.21 1994']);
    assert.deepEqual(stampRows('dashcam', at), ['M 23:48:07', 'L10-21-94']);
    assert.deepEqual(stampRows('cctv', at, { lines: ['CAM 03 LOADING BAY'] }), ['CAM 03 LOADING BAY', '10-21-94 FRI 23:48:07']);
    assert.deepEqual(stampRows('bodycam', at, { lines: ['UNIT 2217'] }), ['10-21-94 23:48:07', 'UNIT 2217']);
  });
  test('midnight and noon, single figures, lights off', () => {
    assert.deepEqual(stampRows('camcorder', '1991-01-05 00:03'), ['AM 12:03', 'JAN. 5 1991']); assert.deepEqual(stampRows('camcorder', '1991-12-25 12:00')[0], 'PM 12:00'); assert.equal(stampRows('camcorder', '1991-12-25 09:05')[0], 'AM  9:05');
    assert.equal(stampRows('dashcam', at, { lights: false })[1], ' 10-21-94'); assert.equal(stampRows('cctv', at)[0], 'CAMERA 1');
  });
  test('every line of every style fits the picture', () => { for (const [style, s] of Object.entries(STAMP)) for (const r of stampRows(style as never, at)) assert.ok(r.length * s.size.rom.w * s.size.dx <= 560, `${style}: "${r}"`); });
  test('tape counter', () => { assert.equal(counter(0), '0:00:00'); assert.equal(counter(3725.9), '1:02:05'); });
});

describe('paper to read', () => {
  const by = (n: number) => (t: string): number => t.length * n, letter = "I know what they say about the mill, and most of it is true. I have put the key where we used to hide the cigarettes. Go in by the coal door, never by the front.\n\nWhatever you hear upstairs, it is not me.\n\nBurn this when you have read it.";
  test('rows end where the writer or the edge of the sheet ends them, and no word is lost', () => {
    assert.deepEqual(breakRows('Camp, last night\nDO NOT PLAY', 460, by(12)), ['Camp, last night', 'DO NOT PLAY']); assert.deepEqual(breakRows('one\n\n\n two   words \n\n', 460, by(12)), ['one', '', 'two words']); assert.deepEqual(breakRows('', 100, by(10)), []);
    assert.deepEqual(breakRows('Turn it off,\nand wait', 110, by(10), 1.14), ['Turn it off,', 'and wait'], 'a hand squeezes the last word in'); assert.deepEqual(breakRows('Turn it off,\nand wait', 110, by(10)), ['Turn it', 'off,', 'and wait'], 'a typewriter cannot');
    for (const t of [letter, 'Donaudampfschifffahrtsgesellschaft '.repeat(3), 'a']) { const rows = breakRows(t, 300, by(12)); assert.ok(rows.every((r) => r.length * 12 <= 300)); assert.equal(rows.join('').replace(/ /g, ''), t.replace(/\s/g, '')); }
  });
  test('sheets begin and end with words, and nobody turns one for a single row or a name alone', () => {
    for (let n = 1; n < 60; n++) for (const sign of [0, 1.3]) for (const gap of [0, 2, 4, 7]) {
      const rows = Array.from({ length: n }, (_, i) => (gap && i % gap === gap - 1 && i < n - 1 ? '' : `row ${i}`)), out = onSheets(rows, 8, 9, sign), said = `${n} rows, a gap every ${gap}, name ${sign}`; assert.deepEqual(out.flat().filter(Boolean), rows.filter(Boolean), said);
      out.forEach((s, i) => { assert.ok(s.length <= (i ? 9 : 8) && s.length > 0 && s[0] && s[s.length - 1], `${said}, sheet ${i}`); if (i === out.length - 1) assert.ok(s.length + sign <= (i ? 9 : 8), `${said}: the name needs its place`); if (i && i === out.length - 1) assert.ok(s.filter(Boolean).length > 1, `${said}: one row alone`); });
    }
  });
  test('a hand a little smaller saves a sheet that would hold a word or a name alone', () => {
    const note = (text: string, o = {}) => sheetsOf(text, { kind: 'diary', hand: true, title: '', by: '', draw: null, ...o }, by(14)), full = Array.from({ length: 46 }, (_, i) => ['the', 'lamp', 'forest', 'is', 'never'][i % 5]).join(' ');
    assert.ok(breakRows(full, KINDS.diary.wide, by(14), 1.14).length > 9, 'too long for a sheet in the usual hand'); const p = note(full); assert.equal(p.length, 1); assert.ok(p[0].scale < 1 && p[0].scale >= 0.88); assert.equal(note('Turn it off.')[0].scale, 1);
    for (let words = 1; words < 160; words++) for (const name of ['', 'Ruth']) { const q = note(Array.from({ length: words }, (_, i) => ['the', 'lamp', 'forest', 'is', 'never'][i % 5]).join(' '), { by: name }), last = q[q.length - 1]; if (q.length > 1) assert.ok(last.rows.length >= 2, `${words} words, signed "${name}": ${last.rows.length} rows alone on sheet ${q.length}`); }
  });
  test('a sheet with nothing on it but a long title and a name; a title with a word that has to be cut; one as long as a letter, and the rows it is cut into are the best there are', () => {
    for (let n = 1; n < 14; n++) for (const kind of ['diary', 'letter'] as const) for (const name of ['', 'Sam']) for (const draw of [null, (): void => {}]) { const p = sheetsOf('', { kind, hand: true, title: Array.from({ length: n }, (_, i) => `Row ${i}`).join('\n'), by: name, draw }, by(12)); assert.equal(p[0].head.length, n); assert.equal(p[p.length - 1].by, name); assert.ok(p.length <= 3); if (draw) assert.ok(sketchRoom(p[p.length - 1]).h > 80, `${kind}, ${n} rows: no room for the drawing`); }
    for (const t of ['Confidential: TRACKER_00000000000000000000000001', 'TRACKER_00000000000000000000000001 is confidential']) assert.equal(titleRows(t, 366, by(14)).join('').replace(/ /g, ''), t.replace(/ /g, ''), 'not a letter is lost');
    /** All ways to cut it tried, as it once was done. */ const tried = (w: string[], n: number): string[] => { if (n <= 1 || w.length <= 1) return [w.join(' ')]; let best: string[] = [], score = Infinity; for (let i = 1; i <= w.length - n + 1; i++) { const rows = [w.slice(0, i).join(' '), ...tried(w.slice(i), n - 1)], s = Math.max(...rows.map(width)); if (s < score) { score = s; best = rows; } } return best; };
    const long = 'The report from the night shift at the northern station about the missing workers and the light they saw above the reservoir every night since the accident'.split(' '); for (let from = 0; from < 16; from++) for (let many = 2; many < 11; many++) for (let n = 1; n <= many; n++) assert.deepEqual(balanced(long.slice(from, from + many), n), tried(long.slice(from, from + many), n));
    const { joined } = tongue; let rows = 0; (tongue as any).joined = (w: string[]) => { if (++rows > 5000) throw new Error('every way is tried, and that would take longer than anybody lives'); return joined.call(tongue, w); };
    try { assert.equal(titleRows(long.join(' '), 366, by(14), 1.14).length, 7); rows = 0; assert.equal(balanced([...long, ...long], 14).length, 14); } finally { delete (tongue as any).joined; }
  });
  test('a long title goes on in the next row and takes its place from the text; no kind loses a word of it', () => {
    const t = 'Everything I know about the thing behind the mill', p = sheetsOf(letter, { kind: 'diary', hand: true, title: t, by: '', draw: null }, by(14)); assert.ok(p[0].head.length === 2 && p[0].head.every((r) => r.length * 14 * 1.04 * p[0].scale <= KINDS.diary.wide * 1.15)); assert.equal(p[0].head.join(' '), t); assert.ok(p.slice(1).every((s) => !s.head.length)); assert.ok(p[0].rows.length + p[0].head.length <= 9);
    const q = sheetsOf('x', { kind: 'diary', hand: true, title: 'What I would tell my sister about the thing behind the mill', by: '', draw: null }, by(14))[0].head; assert.ok(q[q.length - 1].includes(' '), `no word alone: ${q.join(' / ')}`);
    const long = 'Mrs. Eleonora Halvorsen-Pruitt - 14 Old Sawmill Road - Kestrel, Alaska 99573 - United States', a = addressRows(long, (t, size) => t.length * size * 0.42); assert.equal(a.rows.join(' '), long.replace(/ - /g, ' ')); assert.ok(a.rows.length <= 5 && a.size >= 22 && a.pitch * a.rows.length <= 160); assert.deepEqual(addressRows('Ted - Kestrel', (t, size) => t.length * size * 0.42), { rows: ['Ted', 'Kestrel'], size: 28, pitch: 40 });
  });
  test('a drawing has a sheet of its own, or a good part of one below a few rows', () => {
    const draw = (): void => {}, on = (text: string, title = '', name = '') => { const q = sheetsOf(text, { kind: 'diary', hand: true, title, by: name, draw }, by(14)), last = q[q.length - 1]; return { sheets: q.length, rows: last.rows.length, ...sketchRoom(last) }; };
    assert.deepEqual([on('').sheets, on('').w, on('').h], [1, 366, 334]); const few = on('Follow the tapes, not the voices.'); assert.ok(few.sheets === 1 && few.h > 200); const more = on('Follow the tapes, not the voices. '.repeat(4)); assert.ok(more.sheets === 2 && more.rows === 0 && more.h === 334, JSON.stringify(more)); for (let n = 1; n < 12; n++) assert.ok(on('Follow the tapes. '.repeat(n), 'Map', 'W.').h > 120, `${n}`);
  });
  test('the first sheet carries the title, the last one the name and the sketch; every kind takes any text', () => {
    for (const kind of Object.keys(KINDS) as PaperKind[]) for (const text of ['Turn it off.', letter, letter.repeat(4)]) {
      const p = sheetsOf(text, { kind, hand: KINDS[kind].hands, title: 'Sam -', by: 'Nell', draw: null }, by(12)), k = KINDS[kind]; assert.deepEqual(p.map((s) => s.by), [...p.slice(1).map(() => ''), 'Nell'], kind); assert.ok(p.every((s, i) => s.index === i && s.of === p.length));
      for (const s of p) assert.ok(k.first + (s.rows.length - 1 + s.head.length) * k.pitch * (kind === 'letter' || kind === 'postcard' ? s.scale : 1) <= k.foot + 1, `${kind}: written over the edge`);
    }
    const draw = (): void => {}, map = sheetsOf(letter, { kind: 'diary', hand: true, title: '', by: 'W.', draw }, by(12)); assert.equal(map[map.length - 1].draw, draw); assert.ok(map.slice(0, -1).every((s) => !s.draw)); assert.equal(sheetsOf('', { kind: 'diary', hand: true, title: '', by: '', draw }, by(12)).length, 1, 'a map needs no words');
  });
  test('a robot is through with a paper at the same step of the run in every language, however many sheets it has there', () => {
    const steps = (t: number): number => { let n = 0; for (let left = t; ; ) { n++; if ((left -= 1 / 60) <= 0) return n; } }, all = (l: readonly number[]): number => l.reduce((s, t) => s + steps(t), 0); for (const english of [[2.4], [3.7311], [2.4, 11, 5.01], [5, 5, 5, 2.4], [7.123, 6.9999]]) for (const n of [1, 2, 3, 5]) { const l = sharedOut(english, n); assert.equal(l.length, n); assert.equal(all(l), all(english), `${english} on ${n}`); assert.ok(Math.max(...l) - Math.min(...l) < 0.03, 'each about as long'); }
  });
  test('reading takes as long as there is to read, and never for ever', () => { const s = (n: number): number => sheetTime({ rows: ['x'.repeat(n)], title: '', by: '', draw: null }); assert.ok(s(5) >= 2.4 && s(100) > s(30) && s(5000) <= 11); });
});

describe('closed captions', () => {
  test('directions for the voice are never written', () => {
    for (const [said, want] of [['[whisper] Sam?', 'Sam?'], ['Run! [screams] Run!', 'Run! Run!'], ['[gasps]', ''], ['  [low]  [slow] Here it comes [pause], look.', 'Here it comes, look.'], ['Nothing to leave out.', 'Nothing to leave out.']]) assert.equal(spokenOnly(said), want);
  });
  const long = 'Listen. We parked the car right here, by the sign, and now there is no sign, there is no car, and I have had about enough of this forest.';
  test('two rows at most, none too wide, nothing lost', () => {
    for (const t of [long, 'No.', 'Police! Search warrant! Hands, let me see your hands!', 'Donaudampfschifffahrtsgesellschaftskapitaen', 'a '.repeat(90)]) {
      const p = pages(t); for (const rows of p) { assert.ok(rows.length <= 2); for (const r of rows) assert.ok(r.length <= COLUMNS && r.length > 0, `"${r}"`); }
      assert.equal(p.flat().join('').replace(/ /g, ''), spell(DECODER, t).replace(/ /g, ''));
    }
    assert.deepEqual(pages('   '), []);
  });
  test('no single word is left over for the last page', () => { for (const p of pages(long).slice(1)) assert.ok(p.join(' ').length > 14, p.join(' / ')); });
  test('pages end where sentences do', () => { assert.deepEqual(pages('I never said it was a bear. I said it was bigger than a bear.').map((p) => p.join(' ')), ['I NEVER SAID IT WAS A BEAR.', 'I SAID IT WAS BIGGER THAN A BEAR.']); });
  const show = (c: Cues, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) c.step(1 / 60); };
  test('a caption stays as long as it takes to read', () => {
    const c = new Cues(); c.add('Did you hear that?'); const need = readingTime(['DID YOU HEAR THAT?']);
    show(c, need - 0.1); assert.deepEqual(c.rows, ['DID YOU HEAR THAT?']); show(c, 0.3); assert.deepEqual(c.rows, []);
  });
  test('when somebody begins to read, what has been said to the end goes at once, and whoever still speaks is written on', () => {
    const c = new Cues(); c.add('It ran out in October. Do not tell my wife.', { who: 'Tibbs', seconds: 1.2 }); show(c, 1.3); assert.ok(c.rows.length, 'nobody can read that fast'); c.add('Abel to barrier two, do you hear me?', { seconds: 4 }); c.yields(); assert.ok(c.rows.length && !/OCTOBER|WIFE/.test(c.rows.join(' ')), c.rows.join(' / ')); show(c, 4.6); c.yields(); assert.equal(c.rows.length, 0);
    c.add('Footsteps', { who: 'Behind', noise: true }); c.yields(); assert.deepEqual(c.rows, ['BEHIND: FOOTSTEPS'], 'what nobody says aloud stays until it can have been read'); show(c, 3); assert.equal(c.rows.length, 0);
  });
  test('with a voice it lasts as long as the voice', () => { const c = new Cues(); c.add('Did you hear that?', { seconds: 5 }); show(c, 5); assert.equal(c.rows.length, 1); show(c, 0.7); assert.equal(c.rows.length, 0); });
  test('an unseen speaker is named once, not in every sentence', () => {
    const c = new Cues(); c.add('Over here.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['THEO: OVER HERE.']); show(c, 2); c.add('Hurry up.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['HURRY UP.']);
    show(c, 12); c.add('Still here.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['THEO: STILL HERE.']); c.add('Yes.', { who: 'Owen', unclear: false }); assert.deepEqual(c.rows, ['THEO: STILL HERE.', 'YES.']);
  });
  test('people who talk over each other still get two rows only; a new line replaces the same mouth', () => {
    const c = new Cues(); c.add('One is talking here.', { who: 'A' }); c.add('Two is talking here.', { who: 'B' }); c.add('Three is as well.', { who: 'C' }); assert.equal(c.rows.length, 2); assert.equal(c.rows[1], 'THREE IS AS WELL.');
    const v = c.version; c.add('No, wait.', { who: 'C' }); assert.equal(c.rows[1], 'NO, WAIT.'); assert.ok(c.version > v); c.clear(); assert.equal(c.rows.length, 0);
  });
  test('a noise in writing says where it comes from every time, and does not take the name away from whoever speaks after it', () => {
    const c = new Cues(), noise = (text: string, who: string) => c.add(text, { who, noise: true, unclear: true, seconds: 2 }); noise('A board creaks.', 'Ahead'); assert.deepEqual(c.rows, ['AHEAD: A BOARD CREAKS.']); show(c, 1); noise('A telephone rings.', 'Ahead'); assert.deepEqual(c.rows, ['AHEAD: A TELEPHONE RINGS.'], 'the second within eight seconds');
    show(c, 5); c.add('Who is there?', { who: 'Rose', unclear: true, seconds: 1 }); show(c, 2); noise('A door slams.', 'Upstairs'); assert.deepEqual(c.rows, ['UPSTAIRS: A DOOR SLAMS.']); show(c, 3); c.add('I heard that.', { who: 'Rose', unclear: true, seconds: 1 }); assert.deepEqual(c.rows, ['I HEARD THAT.'], 'she has just been named');
  });
  test('whoever is cut off is not written to the end, the others are', () => {
    const c = new Cues(); c.add('One is talking here.', { who: 'A', seconds: 4 }); c.add('Two is as well.', { who: 'B', seconds: 4 }); c.cut('One is talking here.'); assert.deepEqual([...c.rows], ['TWO IS AS WELL.']); c.cut('Nobody said that.'); assert.equal(c.rows.length, 1);
  });
});

describe('readings in the camera display', () => {
  const g = (id: string, o: object = {}) => ({ id, read: () => 0, ...o });
  test('a bar fills dot by dot, so that slow changes show, and is only empty when it is empty', () => {
    assert.equal(reading(g('battery'), 0.62).share, 0.64); assert.equal(reading(g('battery'), 0.01).share, 0.04); const seen = new Set<number>(); for (let v = 0; v <= 1; v += 0.01) seen.add(reading(g('trust', { bar: true }), v).share!); assert.equal(seen.size, 26); assert.equal(reading(g('battery'), 0).share, 0); assert.equal(reading(g('light', { bar: true }), 7).share, 1);
  });
  test('with nothing to say a gauge is gone, label and all', () => { for (const v of ['', null, undefined]) assert.deepEqual(reading(g('gap', { label: 'GAP', warn: () => true }), v as never), { text: '', share: null, mid: null, hot: false, mute: true }); assert.equal(reading(g('gap'), 0).mute, false); assert.equal(reading(g('battery'), 0).mute, false); });
  test('a bar with two sides: 0 is marked wherever it lies, or the middle one names', () => {
    const at = (range: Range, v: number) => { const x = reading(g('gap', { range }), v); return [x.mid, x.share].map((q) => q === null ? null : Math.round(q * 100) / 100); };
    assert.deepEqual(at([-180, 180], 0), [0.5, 0.5]); assert.deepEqual(at([-180, 180], -500), [0.5, 0]); assert.deepEqual(at([-180, 180], 90), [0.5, 0.75]); assert.deepEqual(at([-260, 180], 0), [0.59, 0.58]); assert.deepEqual(at([60, 90, 120], 90), [0.5, 0.5]); assert.deepEqual(at([60, 80, 120], 100), [0.33, 0.67]);
    assert.deepEqual(at([0, 200], 100), [null, 0.52], 'with nothing on the other side of 0 it stays a plain bar, in steps'); assert.equal(reading(g('gap', { range: [-1, 1] }), 'OUT').text, 'OUT'); assert.equal(reading(g('gap', { range: [-1, 1], warn: (v: number) => v < -0.5 }), -0.6).hot, true);
    for (const [bad, why] of [[[1], /1 numbers/], [[5, 1], /does not rise/], [[0, 0], /does not rise/], [[-1, 5, 2], /does not rise/], [[NaN, 1], /NaN/], [['a', 1], /it is/]] as [unknown[], RegExp][]) assert.match(badRange(bad)!, why); assert.equal(badRange([-180, 180]), null); assert.equal(badRange([60, 90, 120]), null);
  });
  test('a jump stands beside the value for two seconds, a slow change does not', () => {
    const play = (o: object, values: (string | number | null)[], id = 'view', dt = 0.1) => { const j = new Jumps(), out: string[] = []; values.forEach((v, i) => { const x = j.now(g(id, o), v, i * dt); out.push(x ? `${x.text}${x.good ? '' : '!'}` : ''); }); return out; };
    assert.deepEqual(play({ flash: 3 }, ['47%', '47%', '55%', '55%']), ['', '', '+8%', '+8%']); assert.deepEqual(play({ flash: 3 }, ['55%', '50%']), ['', '-5%!']); assert.deepEqual(play({ flash: -3 }, ['55%', '50%']), ['', '-5%'], 'where less is better'); assert.deepEqual(play({ flash: 3 }, ['47%', '49%', '48%']), ['', '', ''], 'too little');
    assert.ok(play({ flash: 3 }, Array.from({ length: 80 }, (_, i) => `${60 - i * 0.5}%`)).every((t) => !t), 'five a second is a slope'); const long = play({ flash: 3 }, ['47%', ...Array(30).fill('55%')]); assert.equal(long.filter(Boolean).length, 20); assert.deepEqual(play({ flash: 3 }, ['40%', '48%', '53%']), ['', '+8%', '+13%'], 'two in a row add up');
    assert.deepEqual(play({ flash: 0.05, bar: true }, [0.5, 0.62]), ['', '+12%']); assert.deepEqual(play({ flash: 5 }, [6, 36], 'rounds'), ['', '+30']); assert.deepEqual(play({ flash: 1 }, ['12.5 KG', '15 KG']), ['', '+2.5 KG']); assert.deepEqual(play({ flash: 1 }, ['2/5', '3/5']), ['', '+1']); assert.deepEqual(play({ flash: 3 }, [null, '55%', '', '20%', 'OUT', '80%']), ['', '', '', '', '', ''], 'coming back is no jump'); assert.deepEqual(play({}, ['47%', '90%']), ['', ''], 'only where a game wants it');
  });
  test('tape, rounds and words', () => {
    assert.equal(reading(g('tape'), 40.2).text, '41MIN'); assert.equal(reading(g('rounds'), 12).text, '12'); assert.equal(reading(g('speed'), 58.26).text, '58.3'); assert.equal(reading(g('alt'), 1320.7).text, '1321'); assert.equal(reading(g('mode'), 'LP').text, 'LP');
  });
  test('the warning follows the number', () => { const w = g('rounds', { warn: (v: number) => v < 5 }); assert.equal(reading(w, 4).hot, true); assert.equal(reading(w, 5).hot, false); });
});

describe('running order', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ place: i + 1, name: `Driver ${i + 1}`, you: i === 8 }));
  test('always holds the player and the car ahead', () => { const c = chosen(rows); assert.equal(c.length, MOST_ROWS); assert.deepEqual(c.map((r) => r.place), [1, 2, 3, 4, 8, 9]); assert.deepEqual(chosen(rows.slice(0, 3)).length, 3); });
  test('a typo says what is wrong', () => {
    assert.throws(() => readBoard({ laps: [1, 2] }), /unknown option "laps"[\s\S]*did you mean "lap"/); assert.throws(() => readBoard({ rows: [{ pos: 1, name: 'A' }] }), /unknown option "pos"/); assert.throws(() => readBoard({ rows: [{ place: 1 }] }), /"name" is missing/);
    assert.throws(() => readBoard({ flag: 'yelow' }), /did you mean flag: "yellow"/); assert.throws(() => readBoard({ unit: 'kmh' }), /unit/); assert.throws(() => lookFor('nascar'), /no look called "nascar"[\s\S]*network/);
  });
  test('flags, car numbers and replays are for both looks, and both spellings of the last flag are understood', () => {
    const b = readBoard({ lap: [171, 200], flag: 'checkered', replay: false, unit: 'mph', speed: 200, rows: [{ place: 1, number: 43, name: 'Rainey', you: true }] }); assert.equal(cloth(b.flag), 'chequered'); assert.equal(b.rows![0].number, 43); assert.equal(cloth('yellow'), 'yellow'); assert.equal(cloth(undefined), undefined);
  });
  test('American television counts down the laps, and the flag says the rest', () => {
    assert.deepEqual(lapLine({ lap: [171, 200] }), { text: '30 TO GO' }); assert.deepEqual(lapLine({ lap: [199, 200], flag: 'green' }), { text: '2 TO GO' }); assert.deepEqual(lapLine({ lap: [0, 200] }), { text: '200 TO GO' });
    assert.deepEqual(lapLine({ lap: [200, 200] }), { text: 'LAST LAP', flag: 'white' }); assert.deepEqual(lapLine({ lap: [180, 200], flag: 'yellow' }), { text: 'CAUTION', flag: 'yellow' });
    assert.deepEqual(lapLine({ lap: [200, 200], flag: 'checkered' }), { text: 'FINISH', flag: 'chequered' }); assert.deepEqual(lapLine({ flag: 'green' }), { text: 'GREEN FLAG', flag: 'green' }); assert.equal(lapLine({ lap: 'PACE LAPS' }), null); assert.equal(lapLine({}), null);
  });
  test('places and letters', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 43, 111].map(ordinal), ['1ST', '2ND', '3RD', '4TH', '11TH', '12TH', '13TH', '21ST', '22ND', '43RD', '111TH']);
    assert.deepEqual(letters('ctn'), ['CTN', 'SPORTS']); assert.deepEqual(letters('CTN Motorsport'), ['CTN', 'MOTORSPORT']); assert.deepEqual(letters(''), ['LIVE', '']);
  });
});

describe('lettering for a game of its own', () => {
  test('everything the help page names can be imported', async () => { const api = await import('../engine/src/index.ts') as Record<string, unknown>; for (const n of ['write', 'fit', 'shadowText', 'ringText', 'thinText', 'romText']) assert.equal(typeof api[n], 'function', n); for (const n of ['FACE', 'DISPLAY', 'DECODER', 'MATRIX']) assert.equal(typeof api[n], 'object', n); });
  test('a wrong word is explained before anything is drawn', () => { const pen = null as never; assert.throws(() => write(pen, 'A', 0, 0, { face: 'netwrk' as never }), /did you mean face: "network"/); assert.throws(() => write(pen, 'A', 0, 0, { align: 'centre' as never }), /did you mean align: "center"/); assert.throws(() => write(pen, 'A', 0, 0, { colour: 'red' } as never), /did you mean "color"/); assert.throws(() => write(pen, 'A', 0, 0, { size: 0 }), /number above 0/); });
  test('camera lettering stands where the game has put it, on a page of any height: in a window lower than the 480 lines of a tape as well', () => {
    for (const high of [1080, 481, 480, 400, 300]) {
      const k = high / 480, laid: number[] = []; let m = { a: k, d: k, e: 0, f: 0 }; const c: any = { save() {}, restore() {}, getTransform: () => m, setTransform: (a: number, _b: number, _c: number, d: number, e: number, f: number) => { m = { a, d, e, f }; }, drawImage: (_sheet: unknown, _x: number, y: number) => { laid.push(m.d * y + m.f); } }; romText(c, { rom: DISPLAY, dx: 1.6, dy: 2 }, 'REC', 40, 440);
      assert.ok(laid.length === 1 && Math.abs(laid[0]! - 438 * k) < 2, `${high} high: at ${laid} and not at ${(438 * k).toFixed(0)}`);
    }
  });
});

describe('subtitles of a film', () => {
  const film = (): Cues => new Cues(PRINTED);
  test('upper and lower case, real quotation marks, longer lines, still two rows at most', () => {
    assert.deepEqual(pages('Lake, river. "Same as always," I said.', PRINTED), [['Lake, river. \u201cSame as always,\u201d I said.']]); assert.deepEqual(pages("Don't tell 'em... all right?", PRINTED), [['Don\u2019t tell \u2018em\u2026 all right?']]);
    const long = pages('November, nineteen eighty-eight. The Postal Service is closing Route seventy-eight, and nobody in the valley has been asked about it.', PRINTED); for (const q of long) { assert.ok(q.length <= 2); for (const r of q) assert.ok(r.length <= PRINTED.columns, r); }
    assert.equal(long.flat().join(' ').replace(/\s+/g, ' '), 'November, nineteen eighty-eight. The Postal Service is closing Route seventy-eight, and nobody in the valley has been asked about it.');
  });
  test('a voice without a name comes from outside the picture: a narrator, in italics', () => { const c = film(); c.add('November.', { seconds: 2 }); assert.deepEqual([c.rows, c.aside], [['November.'], [true]]); c.step(3); c.add('He never lost a letter.', { who: 'Walt', seconds: 2 }); assert.deepEqual([c.rows, c.aside], [['He never lost a letter.'], [false]]); });
  test('a name only for somebody who is not there, and dashes for two at once', () => { const c = film(); c.add('Lake, river.', { who: 'Ray', unclear: true, seconds: 2 }); assert.deepEqual(c.rows, ['Ray: Lake, river.']); c.add('And then?', { who: 'Walt', seconds: 2 }); assert.deepEqual(c.rows, ['\u2013 Ray: Lake, river.', '\u2013 And then?']); const d = new Cues(); d.add('One.', { who: 'A' }); d.add('Two.', { who: 'B' }); assert.deepEqual(d.rows, ['ONE.', 'TWO.'], 'a decoder has no dashes'); });
  test('they stand at 415 to 455, or at 30 to 71 above an instrument panel', () => { assert.ok(PRINT.bottom - PRINT.high >= 410 && PRINT.bottom <= 456 && PRINT.top === 30 && PRINT.top + PRINT.high <= 72); });
});

describe('one room for everything that is written', () => {
  const room = (...all: [string, number, number, number, number, boolean?][]): Room => { const r = new Room(); for (const [what, x0, y0, x1, y1, soft] of all) r.take(what, x0, y0, x1, y1, soft); return r; };
  test('from the foot a thing rises until nothing is in its way, from the top it sinks', () => {
    const r = room(['stamp', 40, 366, 248, 446], ['name', 28, 260, 420, 350]); assert.equal(r.rise(57, 583, 60, 440, 24), 260 - AIR); assert.equal(r.rise(430, 583, 60, 440, 24), 440, 'beside them the foot is free'); assert.equal(r.rise(57, 583, 60, 440, 220), null, 'not higher than it may');
    assert.equal(r.sink(40, 200, 40, 32, 300), 32); const q = room(['state', 440, 32, 600, 112], ['own', 40, 20, 260, 120, true]); assert.equal(q.sink(40, 200, 40, 32, 300), 120 + AIR); assert.equal(q.sink(40, 200, 40, 32, 150), null); assert.equal(q.sink(40, 200, 40, 32, 150, { hard: true }), 32, 'at last a drawing is written over'); assert.equal(q.sink(280, 420, 40, 32, 300), 32, 'between them');
  });
  test('gaps are what is left between the columns', () => { const r = room(['left', 40, 30, 220, 110], ['right', 440, 30, 600, 90], ['foot', 0, 400, 640, 480]); assert.deepEqual(r.gaps(32, 80, 40, 600), [{ from: 226, to: 434 }]); assert.deepEqual(r.gaps(97, 140, 40, 600), [{ from: 226, to: 600 }], 'below the shorter one'); assert.deepEqual(r.gaps(200, 260, 24, 616), [{ from: 24, to: 616 }]); });
  test('a banner stands between the columns if it can be read there, else under what is up, else across the middle', () => {
    const put = (r: Room, text: string, style: 'race' | 'tape' | 'network' | 'film' = 'race') => placeBanner(pen(), style, text, r, 32)!;
    const alone = put(room(), 'WRECK AHEAD - GO LOW'); assert.equal(alone.y, 32); assert.ok(Math.abs((alone.x0 + alone.x1) / 2 - 320) < 8); assert.equal(put(room(['state', 440, 32, 600, 112]), 'OUT').y, 32);
    const readings: [string, number, number, number, number, boolean?][] = [['own', 40, 20, 260, 120, true], ['state', 440, 32, 600, 112]]; for (const style of ['race', 'tape', 'network', 'film'] as const) { const b = put(room(...readings), '4 KM TO THE EXIT - LEADER WINS', style); assert.ok(b.y >= 118 && b.y <= 128, `${style}: ${b.y}`); assert.equal(clash([b, { what: 'own', x0: 40, y0: 20, x1: 260, y1: 120 }]), null); }
    const tall = put(room(['left', 40, 32, 330, 250], ['right', 340, 32, 600, 250]), 'FINAL LAP'); assert.equal(tall, null, 'no place at the top and none across the middle: something has to step back'); assert.ok(placeBanner(pen(), 'race', 'FINAL LAP', room(['left', 40, 32, 330, 250]), 32, true), 'at last it stands anyway');
  });
  test("a game's own drawing is boxes of blocks, and a visor over half the picture is no writing", () => {
    const cols = 32, on = new Uint8Array(32 * 24), fill = (x0: number, y0: number, x1: number, y1: number): void => { for (let y = y0; y < y1; y++) on.fill(1, y * cols + x0, y * cols + x1); }; fill(2, 1, 13, 4); fill(2, 4, 9, 6); fill(28, 20, 32, 24);
    assert.deepEqual(boxesOf(on, cols).map((r) => [r.x0, r.y0, r.x1, r.y1].map((v) => v / BLOCK)), [[2, 1, 13, 4], [2, 4, 9, 6], [28, 20, 32, 24]]); assert.ok(boxesOf(on, cols).every((r) => r.soft)); fill(0, 0, 32, 12); assert.deepEqual(boxesOf(on, cols), []); assert.deepEqual(boxesOf(new Uint8Array(32 * 24), cols), []);
  });
});

describe('the small title finds a corner', () => {
  const w = 190, h = 60, at = (what: string, x0: number, y0: number, x1: number, y1: number): Rect => ({ what, x0, y0, x1, y1 });
  test('top left when nothing is there, and it stays wherever it is as long as that is free', () => { const a = corner(w, h, [], null)!; assert.equal(a.right, false); assert.ok(a.y < 36); const low = { right: true, y: 300 }; assert.equal(corner(w, h, [at('board', 30, 30, 300, 200)], low), low); });
  test('it leaves for the nearest free place when something comes', () => {
    const first = corner(w, h, [], null), speech = [at('speech', 60, 24, 580, 84)], b = corner(w, h, speech, first)!; assert.ok(b.y > 84 && b.y < 100, 'right below speech that runs across the top'); assert.ok(!speech.some((r) => clash([r, area(b, w, h)])));
    const c = corner(w, h, [at('board', 40, 30, 330, 290)], first)!; assert.equal(c.right, true); assert.ok(c.y < 40);
  });
  test('it steps aside when there is no corner left', () => assert.equal(corner(w, h, [at('all', 0, 0, 640, 480)], { right: false, y: 31 }), null));
  test('what is only kept free is no collision', () => { assert.equal(clash([at('place', 0, 0, 100, 100), at('name', 50, 50, 90, 90)]), null); assert.equal(clash([at('stamp', 0, 0, 100, 100), at('name', 50, 50, 90, 90)])!.length, 2); assert.equal(clash([at('a', 0, 0, 100, 100), at('b', 100, 0, 200, 100)]), null, 'touching is not lying on each other'); });
});

test('a run from a checkpoint gets through to the session with all it was given', async () => {
  const calls: unknown[][] = [], real = { named() {} }, s = { spec: { controls: 'walk' }, input: real as unknown, begin: async (...a: unknown[]) => { calls.push(a); } }, hands = separateHands(s as never);
  await s.begin(false, undefined, { strip: 2 }); assert.deepEqual(calls, [[false, undefined, { strip: 2 }]]); assert.equal(s.input, real); await s.begin(true); assert.deepEqual(calls[1], [true]); assert.equal(s.input, hands.robot);
});
test('what a run has called its buttons is over with it: on the title they have their own names again', async () => {
  const { input } = rig({ actions: { film: { type: 'button', pad: 'R1', keys: 'R', label: 'Record' } } as any }), s = { spec: { controls: 'none' }, input, begin: async () => {} }, { real } = separateHands(s as never), label = (): unknown => real.need('film', null, 'test').def.label; await s.begin(...([false] as unknown as [])); input.relabel('film', 'Stop'); assert.equal(label(), 'Stop'); await s.begin(...([true] as unknown as [])); assert.equal(label(), 'Record');
});

describe('banners', () => {
  test('a message is broken where the game says so, then in ever more rows', () => {
    assert.deepEqual(settings('WRECK AHEAD - GO LOW'), [['WRECK AHEAD', 'GO LOW'], ['WRECK', 'AHEAD', 'GO LOW']]); assert.deepEqual(settings('Oil on the road').map((r) => r.length), [1, 2, 3]);
    assert.deepEqual(balanced(['TWO', 'MINUTES', 'TO', 'GO'], 2), ['TWO MINUTES', 'TO GO']); assert.deepEqual(settings('one\ntwo\nthree'), [['one', 'two', 'three']]);
  });
  test('a single word, or rows of one word each, cannot be broken and still work', () => { assert.deepEqual(settings('STOP'), [['STOP']]); assert.deepEqual(settings('BATTERY LOW'), [['BATTERY LOW'], ['BATTERY', 'LOW']]); assert.deepEqual(settings('事故発生'), [['事故発生']]); assert.deepEqual(settings('-'), [['-']]); });
  test('machines blink twice to be seen, film fades; both are gone in time', () => {
    const n = bannerLength('WRECK AHEAD - GO LOW'); assert.ok(n > 3 && n < 4.5);
    const at = (style: 'network' | 'film', t: number): number => bannerPhase(style, t, n); assert.deepEqual([0, 0.2, 0.4, 0.6, 0.9, 1.1, n - 0.01, n].map((t) => at('network', t)), [1, 1, 0, 1, 0, 1, 1, 0]);
    assert.ok(at('film', 0.05) < 0.2); assert.equal(at('film', n / 2), 1); assert.ok(at('film', n - 0.05) < 0.2);
  });
});

describe('pages that nothing may take along', () => {
  const g = globalThis as any, screens = (o: object): any => Object.assign(Object.create(GameScreens.prototype), o);
  test('a line of the results that names what cannot be meant costs nobody the menu: it stays as it is written, its author hears of it, and the rest of the line is as ever', () => {
    const was = g.reportError, said: string[] = []; g.reportError = (e: Error) => { said.push(e.message); }; try {
      for (const device of ['kbm', 'pad', 'touch'] as const) { const u = screens({ input: rig({ actions: presets.walk() as any, device }).input, couch: { on: false } }), line = u.named('Try {jump.up} & {nobody}, hold {crouch}') as string; assert.match(line, /^Try \{jump\.up\} &amp; \{nobody\}, hold <span/); assert.equal(said.length, 1); assert.match(said.splice(0).join(), /\{jump\.up\} names one way of "jump", and that is a button/); u.named('Hold {crouch}, then {move.back}'); assert.deepEqual(said, []); }
    } finally { g.reportError = was; }
  });
  test('a row of a game\'s own in which something breaks is left out or does nothing, its author hears of it, and every menu is there', () => {
    const was = g.reportError, said: string[] = []; g.reportError = (e: Error) => { said.push(e.message); }; try {
      const did: string[] = [], breaks = (): never => { throw new Error('there is no boat yet'); }, good = { label: (_: unknown, s: any) => `${s.found} found`, go: () => { did.push('went'); } }, rows: any = { broken: { label: breaks, read: ['x'] }, good, none: { label: (_: unknown, s: any) => s.boat && 'The boat', read: ['x'] }, reads: { label: 'The log', read: breaks }, goes: { label: 'Away', go: breaks } };
      const u = screens({ input: {}, couch: { on: false }, sheet: (label: string) => did.push(`page ${label}`), go: () => did.push('a new run'), s: { round: null, world: [{}, { found: 2, boat: undefined }], pause: (on: boolean) => did.push(on ? 'pauses' : 'goes on') } }), of = (menu: string, ids: string[]): any[] => { u.s.spec = { screens: { rows: { [menu]: Object.fromEntries(ids.map((id) => [id, rows[id]])) } } }; return u.extra(menu); };
      for (const menu of ['title', 'pause', 'results']) { assert.deepEqual(of(menu, ['broken', 'good', 'none']).map((i) => i.label), ['2 found'], menu); assert.deepEqual(said.splice(0), ['there is no boat yet']); }
      for (const id of ['reads', 'goes']) { of('pause', [id])[0].onSelect(); assert.deepEqual([said.splice(0), did], [['there is no boat yet'], []], `${id}: the menu stays as it is`); } of('pause', ['good'])[0].onSelect(); assert.deepEqual(did, ['went', 'goes on']);
    } finally { g.reportError = was; }
  });
  test('"From the Mill" and "Left thumb: steer" are made of lines that are in the list: nobody is sent to look for them', () => {
    const lines: Record<string, unknown> = { 'checkpoint.mill': 'The Mill', 'action.steer': 'Steer', 'action.glance': 'Look around' }; for (const group of Object.values(OWN)) for (const [id, text] of group) lines[id] = text;
    tongue.start((id) => (id === 'game-lines' ? JSON.stringify({ language: 'en', lines }) : null), null, null, ['en']); tongue.watch = true; try {
      const { input } = rig({ actions: presets.drive() as any, device: 'touch' }), all: string[] = [], u = screens({ input, christen() {}, sets: [{ genre: 'drive', mode: null }], couch: { on: false }, thumbs: { plan: { stick: 'steer', look: 'glance', buttons: [] } }, s: { spec: {}, checkpoint: { name: 'The Mill', data: {} } }, stack: [] }); Object.defineProperty(u, 'further', { value: true });
      for (const ask of [true, false]) { const [row] = u.checkpoint(ask); all.push(tongue.show('engine', row.label)); row.onSelect = ask ? row.onSelect : () => {}; input.update(1 / 60); row.onSelect(); all.push(tongue.show('engine', row.label)); } assert.deepEqual(all, ['From the Mill', 'From the Mill? Press again', 'From the Mill', 'From the Mill']);
      for (const touchSide of ['right', 'left'] as const) { input.set({ touchSide }); assert.match(u.helps().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '), touchSide === 'left' ? /Right thumb: steer/ : /Left thumb: steer/); } assert.deepEqual([...tongue.missing.values()].map((m) => m.text), []);
    } finally { tongue.start(() => null, null, null, ['en']); tongue.watch = false; }
  });
  test('whether a button is to be held or pressed is asked of buttons only: a game may call a lever of its own "aim", and the settings open', () => {
    const lever = { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: '1', plus: '2' }, label: 'Turret' }; for (const [aim, holds] of [[lever, []], [{ type: 'button', pad: 'down', keys: 'J', label: 'Aim' }, ['aim']]] as const) {
      const actions = { ...presets.drive(), aim } as any, { input, frame } = rig({ actions }) as any; frame(); input.value('steer'); if (holds.length) input.held('aim'); else input.value('aim'); const u = screens({ input, sets: [{ genre: 'drive', mode: null }], s: { spec: { actions: { aim } }, run: null }, hands: { robot: rig({ actions }).input, demo: false } }); assert.deepEqual(u.holds, holds); assert.ok(inputSettings(input, { holds: u.holds }).length > 0);
    }
  });
  test('the row of the title for more ways to play together than two says how many they are for, the fewest and the most', () => {
    for (const [all, want] of [[[[2, 2], [2, 2], [2, 2]], '2 players'], [[[3, 4], [3, 4], [4, 4]], '3 to 4 players'], [[[1, 4], [2, 2], [2, 3]], '2 to 4 players']] as const) { let items: any[] = []; const u = screens({ input: { device: 'kbm', unsupportedPad: null }, home: null, couch: { ways: all.map(([min, max], i) => ({ where: i % 2 ? 'same-screen' : 'split-screen', how: 'co-op', min, max })) }, s: { lastPlace: { now: null }, round: null, spec: {} }, manual: () => [], dressTitle() {}, open: (o: any) => { items = o.items; return { model: { move() {}, current: items[0] } }; } }); u.rows({}); assert.equal(items.find((i) => i.id === 'way0')!.label, want); }
  });
  test('whoever films a scene while others are taking their seats gets it: that page goes with its keys, and the title is made', () => {
    const log: string[] = [], u = screens({ phase: 'title', stage: { dataset: {} }, stack: [], main: null, hud: { small: null, show() {} }, couch: Object.assign(Object.create(Couch.prototype), { page: { close: () => log.push('the seats go') } }), rest() {}, lift() {}, title: () => log.push('the title comes') });
    u.show('title'); assert.deepEqual(log, [], 'the next demo behind it takes nobody from there'); u.closeAll(); u.show('title'); assert.deepEqual(log, ['the seats go', 'the title comes']); u.closeAll(); assert.equal(log.length, 2);
  });
  test('what a game writes on a page of its own says on a phone as well which way to push', () => {
    const was = g.Path2D; g.Path2D = class { d: string; constructor(d: string) { this.d = d; } }; try {
      const drawn = (genre: 'walk' | 'fly' | 'drive', text: string, settings = {}): string => { const { input } = rig({ actions: presets[genre]() as any, device: 'touch', settings }), c = pen(), all: string[] = [], had = penOf.readBy([input]); c.stroke = (p?: { d: string }) => { if (p && all.at(-1) !== p.d) all.push(p.d); }; c.fillText = (t: string) => { if (all.at(-1) !== t) all.push(t); }; try { penOf.write(c, text, 0, 0, { edge: 'none' }); } finally { penOf.readBy(had); } return all.join(' '); }, ways = (t: string[], ...more: [object?]): string[] => t.map((w) => drawn('walk', `{${w}}`, ...more));
      const all = ways(['move.left', 'move.right', 'move.forward', 'move.back', 'zoom+', 'zoom-', 'move']); assert.equal(new Set(all).size, 7, all.join(' | ')); assert.deepEqual(all.slice(4), ['T', 'W', 'Move'], 'as on the rocker; and without a way its name'); const [up, down] = ways(['look.up', 'look.down']); assert.deepEqual([up, down], [all[2], all[3]]); assert.deepEqual(ways(['look.up', 'look.down'], { invertY: true }), [down, up]);
      assert.notEqual(drawn('fly', '{throttle+}'), drawn('fly', '{throttle-}')); assert.equal(drawn('drive', '{steer.left}'), all[0]); assert.equal(drawn('walk', '{jump.up}'), '{jump.up}', 'what cannot be meant stays as it is written');
    } finally { if (was) g.Path2D = was; else delete g.Path2D; }
  });
});

describe('the title takes turns with its scenes', () => {
  const QUIET: Title = { page: 0, reading: false, ready: true, building: false, ended: false };
  /** What happened, and in which second. */
  const run = (t: Turns, seconds: number, o: Partial<Title> = {}): [string, number][] => { const at: [string, number][] = []; for (let i = 1; i <= Math.round(seconds * 60); i++) { const c = t.step(1 / 60, { ...QUIET, ...o }); if (c) at.push([c, Math.round(i / 6) / 10]); } return at; };
  test('the card for ten seconds, a scene until it ends, the card, and the next world is built at once: nobody is there', () => {
    const t = new Turns(); assert.equal(CARD, 10); assert.deepEqual(run(t, CARD + 5), [['clip', CARD]]); assert.equal(t.away, true); assert.equal(t.step(1 / 60, { ...QUIET, ready: false, ended: true }), 'card'); assert.equal(t.step(1 / 60, { ...QUIET, ready: false }), 'build');
    assert.deepEqual(run(t, 4, { building: true, ready: false }), []); assert.deepEqual(run(t, 7), [['clip', 6]].map(([c, s]) => [c, s]) as never);
  });
  test('a touch brings the card back at once and gives time to read; nothing is built while a hand is there', () => {
    const t = new Turns(); run(t, CARD + 3); assert.equal(t.wake(), true); assert.equal(t.away, false); assert.equal(t.waking, true); t.wake(); run(t, 0.6, { ready: false }); assert.equal(t.waking, false, 'going on moving the mouse does not lock the buttons'); assert.deepEqual(run(t, CARD - 0.6, { ready: false }), [['build', CARD - 0.6]]);
  });
  test('whoever moves through the menu keeps it', () => { const t = new Turns(); for (let i = 0; i < 5; i++) { assert.deepEqual(run(t, 8), []); assert.equal(t.wake(), false); } });
  test('a page has a time of its own, a minute at least, and does not close while its text still rolls', () => { assert.ok(PAGE >= 60); for (const page of [PAGE, PAGE * 2]) { const t = new Turns(); assert.deepEqual(run(t, page + 30, { page, reading: true }), []); assert.deepEqual(run(t, page - 0.1, { page }), []); assert.equal(run(t, 0.2, { page })[0]?.[0], 'close'); assert.deepEqual(run(t, 0.1), [['clip', 0]]); } });
  test('pages and rows of a game\'s own are checked, and mistakes are explained', () => {
    const say = (screens: unknown, what: RegExp) => assert.throws(() => checkScreens(screens), what); checkScreens(undefined); checkScreens({}); checkScreens({ title: () => true, pause: () => undefined, rows: { pause: { map: { label: 'The map', draw: () => undefined }, out: { label: () => null, go: () => undefined, sure: true } }, title: { log: { label: 'The log', read: ['One'] } } }, behind: { args: { shot: 'poster' } } });
    const all = { left: 0, top: 0, right: 100, bottom: 100 }; assert.deepEqual(freeOf(all, { left: 0, top: 80, right: 40, bottom: 100 }, 5), { ...all, bottom: 75 }, 'above rows at the foot'); assert.deepEqual(freeOf(all, { left: 70, top: 10, right: 100, bottom: 90 }, 5), { ...all, right: 65 }, 'beside rows at the right'); assert.deepEqual(freeOf(all, { left: 0, top: 0, right: 45, bottom: 90 }, 5), { ...all, left: 50 }, 'beside rows at the left');
    checkScreens({ behind: { skip: 15, seed: 3 } }); checkScreens({ behind: { challenge: 'last-battery' } }); for (const skip of [-1, 15.1, 1200, 1e308]) say({ behind: { skip } }, new RegExp(`behind: skip is ${String(skip).replace(/[.+]/g, '\\$&')}[^]*15 seconds`)); say({ behind: { skip: NaN } }, /skip/); say({ behind: { args: { act: 2 } } }, /behind: args\.act is a number[^]*'2'/); say({ behind: { seed: 1.5 } }, /seed/); say({ behind: { challenge: 'last-battery', from: 3 } }, /behind: it has a challenge and from/); assert.throws(() => checkScreens({ behind: { challenge: 'last-batery' } }, { challenges: { 'last-battery': {} } } as any), /no challenge "last-batery"[^]*did you mean last-battery/);
    say({ titel: () => 1 }, /title/); say({ pause: 'yes' }, /pause/); say({ rows: { pasue: {} } }, /pause/); say({ rows: { pause: { map: { label: 'The map' } } } }, /map: it does nothing[^]*draw: \(c, p, g, s\)/); say({ rows: { pause: { map: { label: 'The map', read: ['x'], go: () => 1 } } } }, /it has read and go/); say({ rows: { pause: { map: { label: 'The map of all that lies there', read: ['x'] } } } }, /26 letters/);
    say({ rows: { title: { a: { label: 'A', read: ['x'] }, b: { label: 'B', read: ['x'] }, c: { label: 'C', read: ['x'] } } } }, /there are 3 rows[^]*2 at most/); say({ rows: { pause: { map: { label: 'The map', read: 'x' } } } }, /read is "x"/); say({ rows: { pause: { map: () => 1 } } }, /map/); say({ behind: { arg: 1 } }, /args/);
  });
  test('a game may give its title another rhythm: how long the card stands at first, and between two scenes', () => {
    const t = new Turns(4, 1); assert.deepEqual(run(t, 5), [['clip', 4]]); assert.equal(t.step(1 / 60, { ...QUIET, ended: true }), 'card'); assert.deepEqual(run(t, 2), [['clip', 1]]); const none = new Turns(4, 0); run(none, 5); none.step(1 / 60, { ...QUIET, ended: true }); assert.equal(none.step(1 / 60, { ...QUIET, ready: false }), 'build'); assert.equal(none.step(1 / 60, { ...QUIET, building: true }), null); assert.equal(none.step(1 / 60, QUIET), 'clip', 'as soon as it is there');
    const woken = new Turns(4, 0); run(woken, 5); woken.wake(); assert.deepEqual(run(woken, 5), [['clip', 4]], 'whoever touches something has the time to read'); assert.deepEqual(run(new Turns(4), 5), [['clip', 4]]);
  });
  test('without a card one scene follows the other, for whoever films', () => { const t = new Turns(0); assert.equal(t.step(1 / 60, QUIET), 'clip'); assert.equal(t.step(1 / 60, { ...QUIET, ended: true }), 'card'); assert.equal(t.step(1 / 60, { ...QUIET, ready: false }), 'build'); assert.equal(t.step(1 / 60, QUIET), 'clip'); });
});

describe('the clicks of the menus', () => {
  test('their sound rests as soon as nobody has clicked for ten seconds, and is there again for the next click', (t) => {
    const g = globalThis as any, names = ['navigator', 'AudioContext', 'GainNode', 'AudioBufferSourceNode', 'BiquadFilterNode', 'OscillatorNode'], were = names.map((n) => Object.getOwnPropertyDescriptor(g, n)), log: string[] = [], put = (n: string, value: unknown): void => { Object.defineProperty(g, n, { value, configurable: true, writable: true }); };
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }; class Part { gain = param; frequency = param; connect(x: unknown): unknown { return x; } disconnect(): void {} start(): void {} stop(): void {} }
    class Context { state = 'running'; currentTime = 0; sampleRate = 48000; destination = {}; constructor() { log.push('new'); } createBuffer(_: number, n: number): unknown { return { getChannelData: () => new Float32Array(n) }; } async resume(): Promise<void> { this.state = 'running'; log.push('awake'); } async suspend(): Promise<void> { this.state = 'suspended'; log.push('rests'); } }
    t.mock.timers.enable({ apis: ['setTimeout'] });
    try {
      put('navigator', { userActivation: { hasBeenActive: true } }); put('AudioContext', Context); for (const n of names.slice(2)) put(n, Part);
      const c = new Clicks(), after = (ms: number): string[] => { t.mock.timers.tick(ms); return log.splice(0); }; c.play('move'); assert.deepEqual(after(9000), ['new']); c.play('select'); assert.deepEqual(after(9999), [], 'counted from the last click'); assert.deepEqual(after(1), ['rests']); assert.deepEqual(after(60000), []);
      c.play('back'); assert.deepEqual(after(10000), ['awake', 'rests'], 'the same one again, no second');
    } finally { names.forEach((n, i) => { if (were[i]) Object.defineProperty(g, n, were[i]!); else delete g[n]; }); }
  });
});

describe('styles', () => {
  test('each brief gets the title that suits it', () => {
    assert.equal(styleFor({ camera: 'hi8', controls: 'walk' }), 'tape'); assert.equal(styleFor({ camera: 'vhs', controls: 'shooter' }), 'evidence'); assert.equal(styleFor({ camera: 'onboard', controls: 'drive' }), 'race');
    assert.equal(styleFor({ camera: 'film16color', controls: 'fly' }), 'film'); assert.equal(styleFor({ camera: 'betacam', controls: 'walk' }), 'station'); assert.equal(styleFor({ controls: 'walk' }), 'tape'); assert.equal(styleFor({ camera: 'cctv', controls: 'walk' }), 'evidence');
  });
  test('a television camera at a race means American network sports', () => { assert.equal(styleFor({ camera: 'betacam', controls: 'drive' }), 'network'); assert.equal(styleFor({ camera: 'hi8', controls: 'drive' }), 'race'); });
  test('a game may choose its own', () => {
    assert.deepEqual(lookOf({ spec: { camera: 'hi8', controls: 'walk', style: 'station', station: '9' } as never }), { style: 'station', caption: 'news', station: '9', letters: '9' });
    assert.deepEqual(lookOf({ spec: { camera: 'hi8', controls: 'walk', style: 'network' } as never }), { style: 'network', caption: 'network', station: '6', letters: '' }); // no letters: the sign says LIVE, never the local station's channel
  });
  test('a style that does not exist names the ones that do', () => { assert.throws(() => lookOf({ spec: { controls: 'walk', style: 'tapes' } as never }), /no style called "tapes"[\s\S]*"tape"/); });
  const card = { title: 'BIG <FEET>, SMALL TOWN', sub: 'a & b', lines: [], date: '1991-06-08 15:20', machine: 'betacam', station: '6', letters: 'CTN' };
  test('titles and endings in every style, with the text made safe', () => {
    for (const s of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const t = art(s, card); assert.ok(t.includes('&lt;FEET&gt;') && !t.includes('<FEET>'), s); assert.ok(t.includes('a &amp; b'), s);
      const over = art(s, { ...card, lines: ['4 of 5 found', 'Seen twice'], won: true }); assert.ok(over.includes('<li>4 of 5 found</li>') && !over.includes('a &amp; b'), s); assert.ok(ENDING[s][0] && ENDING[s][1]);
    }
  });
  test('whoever has only got as far as he could has not lost when the time is up: no page calls him retired, in no language', () => {
    for (const s of Object.keys(STYLES) as (keyof typeof STYLES)[]) { assert.equal(endingOf(s, { won: true, timed: true }), ENDING[s][0]); assert.equal(endingOf(s, { won: false }), ENDING[s][1]); assert.equal(endingOf(s, { won: false, timed: true }), s === 'film' ? 'The End' : 'Time is up'); }
    const page = (o: object): string => art('race', { ...card, won: false, ...o }); assert.ok(page({}).includes('敗北')); assert.ok(page({ timed: true }).includes('終了') && !page({ timed: true }).includes('敗北')); assert.ok(page({ won: true, timed: true }).includes('勝利'));
  });
  test('long titles take two rows where they read best', () => { assert.deepEqual(twoRows('BIG FEET, SMALL TOWN', 16), ['BIG FEET,', 'SMALL TOWN']); assert.deepEqual(twoRows('WARRANT', 16), ['WARRANT']); assert.deepEqual(twoRows('ABCDEFGHIJKLMNOPQRS', 16), ['ABCDEFGHIJKLMNOPQRS']); });
  test('a score stands with the best one before it, or says that this is a new one', () => {
    assert.deepEqual(tally(1240, 1310), { now: '1240', best: '1310', fresh: false }); assert.deepEqual(tally(1311, 1310), { now: '1311', best: '1310', fresh: true }); assert.equal(tally(1310, 1310).fresh, false); assert.deepEqual(tally(7, null), { now: '7', best: null, fresh: false }, 'the first run breaks no record'); assert.equal(tally(12.3456, 0).now, '12.35');
    for (const s of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const over = (now: number, best: number | null): string => art(s, { ...card, lines: ['a'], won: true, score: tally(now, best) }), text = (h: string): string => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      const team = (scores: (number | null)[]): string => text(art(s, { ...card, lines: [], won: true, score: tally(1400, 1310), players: scores.map((score, i) => ({ n: i + 1, name: ['RED', 'BLUE'][i]!, color: '#ff5a3c', won: true, score, out: false })) })); assert.match(team([null, null]), /RED BLUE Score 1400 (新記録 )?New best/, `${s}: what they have reached together`); assert.match(team([3, null]), /RED 3 BLUE Score 1400/, `${s}: only one of them has a score of his own`); assert.doesNotMatch(team([3, 4]), /1400/, s);
      assert.match(text(over(1240, 1310)), /Score 1240 Best 1310/, s); assert.match(text(over(1400, 1310)), /Score 1400 (新記録 )?New best/, s); assert.doesNotMatch(over(1400, 1310), /1310/, s); assert.doesNotMatch(text(over(5, null)), /Best|best/, s); assert.doesNotMatch(text(art(s, { ...card, won: true })), /Score/, s);
    }
  });
  test('the network card shows its letters, and says LIVE without', () => { assert.match(art('network', card), /<b>CTN<\/b><i>SPORTS<\/i>/); assert.match(art('network', { ...card, letters: '' }), /<b>LIVE<\/b>/); assert.match(art('network', { ...card, won: false }), /<i>Final<\/i>/); });
  const SIX = ['news', 'cops', 'documentary', 'race', 'home', 'network'] as const, dale = { title: 'Dale Purvis', sub: 'Garden Center Owner', station: '6' }, inspector = { title: 'Bartholomew Featherstonehaugh', sub: 'Assistant to the county garden inspector', station: '6' };
  test('a name stands in the lower third, on whatever is at the foot', () => {
    for (const s of SIX) { const free = placeCaption(s, dale, new Room(), 440, 130)!; assert.ok(free.y1 > 410 && free.y0 > 290 && free.x0 >= 20 && free.x1 <= 620, s); const room = new Room(); room.take('stamp', 40, 366, 248, 446); const up = placeCaption(s, dale, room, 440, 130)!; assert.ok(up.y1 <= 360 && up.y1 > 340 && up.y1 - up.y0 === free.y1 - free.y0, s); }
  });
  test('beside a second picture it gets narrower while that is easy to read, else it stands above', () => {
    for (const s of SIX) for (const [text, name] of [[dale, 'short'], [inspector, 'long']] as const) { const room = new Room(); room.take('second', 381, 286, 611, 458); const p = placeCaption(s, text, room, 440, 130)!; assert.ok(p.x1 < 381 || p.y1 <= 286 - AIR, `${s}, ${name}: ${JSON.stringify([p.x0, p.y0, p.x1, p.y1])}`); if (name === 'short' && (s === 'race' || s === 'cops')) assert.ok(p.y1 > 410, `${s}: there is room for a short name beside it`); }
  });
  test('a camcorder puts a long second line below a long name, not on it', () => { const top = (title: string, sub: string): number => placeCaption('home', { title, sub, station: '' }, new Room(), 440, 40)!.y0; assert.equal(top('Christmas 1991', "At Grandma's") - top('Christmas 1991', 'Assistant to the county garden inspector'), 42); assert.ok(top('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector') < top('Bartholomew Featherstonehaugh', 'x')); });
  test('captions come, stay and go', () => { for (const s of ['news', 'cops', 'documentary', 'race', 'home', 'network'] as const) { const n = captionLength('Dale Purvis', 'Garden Center Owner'); assert.ok(n > 3.5 && n < 6); assert.equal(captionPhase(s, n / 2, n), 1, s); if (s !== 'home') { assert.ok(captionPhase(s, 0, n) < 0.1, s); assert.ok(captionPhase(s, n, n) < 0.1, s); } } });
});

test('speech stays between the thumbs, as near to the middle as they allow', () => {
  for (const film of [false, true]) {
    const wide = spreadOf(film); assert.equal((wide.from + wide.to) / 2, 320); assert.equal(wide.columns, film ? PRINTED.columns : COLUMNS);
    for (const [left, right] of [[60, 640], [0, 560], [60, 609], [90, 505], [24, 616]]) { const q = spreadOf(film, left, right); assert.ok(q.from >= left - 1e-6 && q.to <= right + 1e-6, `${q.from} to ${q.to} between ${left} and ${right}`); assert.ok(q.columns <= wide.columns && q.columns >= 20); const mid = (q.from + q.to) / 2; assert.ok(Math.abs(mid - 320) < 1e-6 || Math.abs(q.from - left) < 1e-6 || Math.abs(q.to - right) < 1e-6 || q.from <= 24 + 1e-6 || q.to >= 616 - 1e-6, `${mid} without need`); }
    assert.equal(spreadOf(film, 250, 420).columns, wide.columns, 'where nothing is readable any more it goes above them instead');
  }
});

describe('thumb controls', () => {
  const plan = (genre: any, asked: string[] | null, o = {}, actions = {}) => planTouch(genre, actionsOf({ controls: genre, actions } as never), asked && new Set(asked), { own: Object.keys(actions), ...o });
  const names = (p: ReturnType<typeof plan>): string[] => p.buttons.map((b) => b.action), off = { type: 'button', pad: null, keys: null }, gun = ['move', 'look', 'sprint', 'fire', 'aim', 'reload', 'crouch', 'jump', 'melee', 'grenade', 'light'];
  test('every genre has a stick, and never more than a thumb can reach', () => { for (const g of ['walk', 'shooter', 'drive', 'fly', 'camera']) { const p = plan(g, null); assert.ok(p.stick, g); assert.ok(p.buttons.length + (p.rocker ? 1 : 0) <= 6, g); assert.ok(p.corner.length <= 2, g); } });
  test('buttons nobody reads stay away', () => { const p = plan('shooter', ['fire', 'aim', 'move', 'look']); assert.deepEqual(p.buttons, [{ action: 'fire', drag: true }, { action: 'aim', drag: true }]); assert.deepEqual(p.corner, []); });
  test("a game's own action gets a button next to the main ones", () => { const p = plan('walk', ['light', 'crouch', 'jump', 'shout'], {}, { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' } }); assert.deepEqual(p.buttons.map((b) => b.action), ['light', 'crouch', 'shout', 'jump']); });
  test('driving: the foot is down by itself unless the player wants the pedal', () => { assert.ok(!plan('drive', null, { throttleByItself: true }).buttons.some((b) => b.action === 'throttle')); assert.equal(plan('drive', null).buttons[0].action, 'throttle'); assert.equal(plan('drive', null, { throttleByItself: true }).buttons[0].action, 'brake'); });
  test("a game's own button for which there is no room is named, one of the genre's lesser ones is not", () => {
    const own = Object.fromEntries(['L1', 'R1', 'R3', 'down', 'left', 'right'].map((pad, i) => [`task${i}`, { type: 'button', pad, keys: String(i), label: `Task ${i}` }])), p = plan('walk', ['zoom', 'light', 'crouch', 'notes', 'move', 'look', ...Object.keys(own)], {}, own); assert.deepEqual([p.buttons.map((b) => b.action), p.corner, p.lost], [['light', 'crouch', 'task0', 'task1', 'task2'], ['notes', 'task3'], ['task4', 'task5']]); assert.deepEqual(plan('shooter', gun.concat('nextWeapon', 'map')).lost, []);
  });
  test('an action taken off pad and keys is gone from the glass too', () => {
    const p = plan('drive', ['steer', 'brake', 'handbrake', 'horn', 'headlights', 'reset', 'pit', 'camera', 'lookBack'], { throttleByItself: true, shiftByHand: true }, { pit: { type: 'button', pad: 'square', keys: 'P' }, camera: { type: 'button', pad: 'triangle', keys: 'C' }, lookBack: { type: 'button', pad: 'circle', keys: 'B' }, handbrake: off, horn: off, reset: off, headlights: off, shiftUp: off, shiftDown: off });
    assert.deepEqual(names(p), ['brake', 'pit', 'lookBack']); assert.deepEqual(p.corner, ['camera']); assert.equal(plan('walk', ['move', 'look'], {}, { move: { type: 'vector', pad: null, keys: null } }).stick, undefined);
    assert.equal(plan('walk', ['look'], {}, { look: { type: 'look', pad: null, keys: null, mouse: true } }).look, 'look', 'the mouse still turns the head, so a thumb may as well');
  });
  test('the free action gets a button as soon as the game reads it, before what every shooter has', () => {
    assert.deepEqual(names(plan('shooter', [...gun, 'gadget'])), ['fire', 'aim', 'gadget', 'reload', 'crouch', 'grenade']); assert.deepEqual(names(plan('shooter', [...gun, 'gadget'], {}, { gadget: { type: 'button', pad: 'L1', keys: 'X', label: 'Call out' } })).slice(0, 3), ['fire', 'aim', 'gadget']);
    assert.ok(!names(plan('shooter', gun)).includes('gadget')); assert.ok(!names(plan('shooter', null)).includes('gadget'), 'nobody knows yet whether the game reads it');
  });
  test('a jump and a grenade only where they are needed', () => {
    for (const g of ['walk', 'shooter'] as const) assert.ok(!names(plan(g, null)).some((n) => n === 'jump' || n === 'grenade'), 'nobody knows yet'); assert.ok(!names(plan('shooter', gun.filter((a) => a !== 'jump' && a !== 'grenade'))).some((n) => n === 'jump' || n === 'grenade')); assert.ok(names(plan('shooter', ['fire', 'jump'])).includes('jump')); assert.ok(names(plan('shooter', ['fire', 'grenade'])).includes('grenade'));
    assert.ok(names(plan('walk', ['jump'], {}, { jump: { type: 'button', pad: 'cross', keys: 'Space', label: 'Hop' } })).includes('jump'), 'described by the game itself');
  });
  test('things to use pop up by themselves, also when a game gives them another name', () => { assert.ok(!names(plan('walk', ['interact', 'light'], {}, { interact: { type: 'button', pad: 'square', keys: 'E', label: 'Take' } })).includes('interact')); });
  test('rocker for the throttle lever and for the zoom', () => { assert.equal(plan('fly', null).rocker, 'throttle'); assert.equal(plan('camera', null).rocker, 'zoom'); assert.equal(plan('walk', ['move']).rocker, undefined); assert.equal(plan('walk', ['zoom']).rocker, 'zoom'); });
});

test('the demo has hands of its own: they hear no device and remember what the game asked for', () => {
  const r = new Robot({ actions: actionsOf({ controls: 'walk' } as never), env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false } });
  r.bot.vector('move', 0, 1); r.update(1 / 60);
  assert.deepEqual(r.vector('move' as never), { x: 0, y: 1 }); r.held('crouch' as never); assert.deepEqual([...r.asked], ['move', 'crouch']);
});

describe('what a player is told, without a page', () => {
  /** A screen without a page: only what the calls below ask of it. */
  const hudOf = (input: any): any => Object.assign(Object.create(Hud.prototype), { input, usual: null, opener: null, leaf: null, texts: [], parts: new Set(), dropOffers() {}, root: { append() {}, hidden: false }, open: null, onPause: null }), page = (): any => ({ dataset: {}, style: {}, firstElementChild: { dataset: {}, style: {} }, addEventListener() {}, remove() {} });
  const withPage = (fn: () => void): void => { const g = globalThis as any, was = g.document; g.document = { createElement: page }; try { fn(); } finally { if (was) g.document = was; else delete g.document; } };
  test('the button that brought up a sheet works on it, also after a pause, and is the game\'s own again behind it: in games with one set of controls and with two', () => withPage(() => {
    for (const controls of [['walk'], ['walk', 'drive'], ['shooter', 'drive'], ['walk', 'fly']] as any[]) for (const [action, key] of [['interact', controls[0] === 'shooter' ? 'F' : 'E'], [controls[0] === 'shooter' ? 'map' : 'notes', 'Tab']] as const) for (const paused of [false, true]) {
      const what = `${controls} ${action}${paused ? ', after a pause' : ''}`, { input, keys, frame } = rig({ controls, actions: actionsFor(controls) as any } as any) as any, h = hudOf(input), did: string[] = [], tap = (): void => { keys.down(key); frame(); keys.up(key); frame(30); };
      keys.down(key); frame(); assert.equal(input.consume(action), true, what); h.read({ turn: () => did.push('turn'), away: () => did.push('away'), push() {} }); keys.up(key); frame(30); if (paused) { h.show(false); h.show(true); } tap(); assert.deepEqual(did, [action === 'interact' ? 'turn' : 'away'], what);
      h.read(null); frame(2); for (const restart of [false, true]) { if (restart) { input.fresh(); frame(2); } keys.down(key); frame(); assert.equal(input.pressed(action), true, `${what}: dead${restart ? ' also in the next run' : ''}`); keys.up(key); frame(2); }
    }
  }));
  test('the press that puts a sheet away is used up: what has brought it up does not bring it up again, by key and by controller, in every set of controls', () => withPage(() => {
    for (const controls of [['walk'], ['camera'], ['shooter'], ['walk', 'drive'], ['camera', 'drive'], ['walk', 'fly']] as any[]) for (const by of ['key', 'pad']) for (const sheets of [1, 2]) {
      const { input, keys, pad, frame } = rig({ controls, actions: actionsFor(controls) as any } as any) as any, h = hudOf(input), first = controls[0], lasts = by === 'pad' && first === 'shooter' ? 30 : 1, on = by === 'key' ? [keys, first === 'shooter' ? 'F' : 'E', 'down', 'up'] : [pad, first === 'camera' ? 'cross' : 'square', 'press', 'release']; let opened = 0;
      const engine: any = { still: null, view: { recorder: {}, electronics: { manual: {}, gainDb: 0 }, model: { electronics: { afSeconds: 0 } } } }, reader: Reader = new Reader({ engine } as any, h, (dt) => reader.step(dt)); h.reads = () => {};
      const step = (n: number): void => { for (let i = 0; i < n; i++) { frame(); if (engine.still) engine.still(1 / 60); else { reader.step(1 / 60); if (input.consume('interact')) { opened++; reader.show(Array(sheets).fill({}), true); } } } }, press = (): unknown => { on[0][on[2]](on[1]); step(lasts); on[0][on[3]](on[1]); step(30); return [opened, reader.open]; };
      assert.deepEqual(Array.from({ length: 2 * (sheets + 1) }, press), [1, 2].flatMap((n) => [...Array(sheets).fill([n, true]), [n, false]]), `${controls}, ${by}, ${sheets} sheets`);
    }
  }));
  test('a goal that is said anew every second leaves nothing behind', () => { const h = hudOf({ device: 'kbm' }), el: any = { isConnected: true, className: '' }; let wrote = 0; Object.assign(h, { goalEl: el, set() { wrote++; } }); for (let n = 0; n < 500; n++) h.goal(`Time left ${n}`); wrote = 0; h.reword(); assert.deepEqual([h.texts.length, wrote], [1, 1]); });
  test('whoever begins anew while his first goal is still up has it before him as long as the first time, and nothing of the run before stays behind', () => {
    const el = (): any => ({ className: '', dataset: {}, style: { setProperty() {} }, replaceChildren() {}, isConnected: true, querySelector: () => null, classList: { toggle() {} } }), h = hudOf({ mouseFlies: false }); Object.assign(h, { told: new Told(), over: {}, messages: [], offered: new Map(), each: new Map(), prompts: { root: el(), update() {} }, goalEl: el(), stage: el(), pointer: el(), says: '', notices: { clear() {}, show: () => () => {}, el: { lastElementChild: el() } }, word() {}, scene: 0, aims: null, aimed: null, goalLeft: 0, up: null, seen: 0, cut: 1, piece: 0, lost: 0, given: false, homeless: '' }); Object.defineProperty(h, 'inside', { value: true });
    const begins = (): void => { h.clear(); h.goal('Find the car'); h.tell('Use a torch', {}); }, steps = (n: number): void => { for (let i = 0; i < n; i++) h.step(1 / 60); }, lasts = (): number => { let n = 0; for (; n < 600 && (!h.up || h.up === 'Find the car'); n++) steps(1); return n; };
    begins(); const first = lasts(); assert.ok(first > 60); begins(); steps(first - 20); begins(); assert.equal(lasts(), first); h.clear(); assert.deepEqual([h.up, h.seen], [null, 0]);
  });
  test('of a list the autopilot takes the answer the game points at, and the first one if that is none of them', () => {
    const rows = [{ id: 'bus', label: 'Bus' }, { id: 'car', label: 'Car' }]; for (const [at, pick] of [['car', 'car'], ['boat', 'bus'], [undefined, 'bus']] as const) { const u = Object.assign(Object.create(Ui.prototype), { hud: { asking: false }, g: { auto: true }, reader: { open: false } }); u.list('What do you take?', rows, at ? { at } : {}); assert.equal(u.robot.pick, pick, `at: ${at}`); }
  });
  test('a second question is a mistake for the autopilot as it is for a player, and the first one still gets its answer', () => {
    const u = Object.assign(Object.create(Ui.prototype), { hud: { asking: false }, g: { auto: true }, reader: { open: false } }), a = u.ask('One?', { y: 'Yes' }); assert.throws(() => u.ask('Two?', { n: 'No' }), /another question is still open[^]*Fix/); assert.equal(u.answer('y'), true); assert.equal(a.value, 'y'); const b = u.ask('Two?', { n: 'No' }); assert.equal(u.answer(''), true); assert.deepEqual([b.done, b.value], [true, null], 'taken away: no answer');
  });
  test('a drawing that grows and shrinks asks for room every time, and only the last places are remembered', () => {
    const engine = { tick: 0 }, u = Object.assign(Object.create(Ui.prototype), { g: { engine }, on: new Space(), sheet: { origin: () => ({ x: 0, y: 0 }) }, asked: new Set(), given: new Map(), layout: { taken: [{ what: 'gauge', x0: 40, y0: 32, x1: 100, y1: 64 }] } }), first = u.room(90, 40, 'br'); for (; engine.tick < 5000; engine.tick++) { u.room(120 + Math.sin(engine.tick / 60), 40); assert.deepEqual(u.room(90, 40, 'br'), first); } assert.ok(u.given.size < 70, `${u.given.size}`);
    engine.tick = 0; u.given.clear(); u.room(80, 40, 'br'); const stays = u.room(90, 40, 'br'); for (engine.tick = 1; engine.tick < 400; engine.tick++) { u.room(120 + engine.tick, 40); u.room(70, 40, 'tr'); assert.deepEqual(u.room(90, 40, 'br'), stays, `what is up all the time jumps after ${engine.tick} drawings`); }
  });
  test('what a game has drawn on the glass goes with the sheet it was drawn for: a phone that is turned in the moment in which the map is put away shows no map', () => {
    const on = (glass: boolean) => { const wiped: string[] = [], sheet = { clearRect: () => wiped.push('glass') }, old: any = Object.assign(Object.create(Sheet.prototype), { target: 'the old one', on: new Space(), now: [1], last: new Uint8Array(1), seen: new Uint8Array(1), glass, kept: { width: 9, height: 9, getContext: () => sheet } }), u: any = Object.assign(Object.create(Ui.prototype), { sheet: old, given: new Map(), stood: {}, view: { shape: { aspect: 4 / 3, samples: 720, lines: 480 }, recorder: { titles: 'the new one' } }, g: { engine: { device: {} } }, hud: { insets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }), fits: () => true }, stand() {}, widest: () => ({}) }); assert.equal(u.measure(), true); assert.ok(u.sheet !== old); return wiped; };
    assert.deepEqual(on(true), ['glass']);
  });
  test('names stand over the heads in a window of any shape', () => {
    for (const aspect of [4 / 3, 16 / 9, 21 / 9, 0.6]) for (const x of [-6, 0, 5, 8]) {
      const cam: any = Object.assign(Object.create(Cam.prototype), { eye: { position: new Vector3(), quaternion: new Quaternion() }, view: { model: { lens: { fov: 90, barrel: 0.05 } }, shape: { aspect }, electronics: { zoom: 1 } } }), p: any = { head: new Vector3(x, -0.32, -10), alive: true, name: 'RED' }, el: any = { style: {}, dataset: {} }, m: any = new Marks({ cam, present: [p], time: 1 } as any, null as any);
      m.all.set(p, { el, shown: 0 }); m.frame(1 / 60); const at = cam.onScreen(new Vector3(x, 0, -10), { seen: false }), left = parseFloat(el.style.left) / 100; if (at && at.x > 0.05 && at.x < 0.95) assert.ok(Math.abs(left - at.x) < 1e-3 && el.dataset.side === '', `${x} m at ${aspect.toFixed(2)}: ${left} and not ${at.x}`); else assert.equal(el.dataset.side, x < 0 ? 'left' : 'right');
    }
  });
});
