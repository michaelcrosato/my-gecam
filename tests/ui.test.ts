// The parts of the ui that need no browser: lettering, stamps, closed captions, readings, running order, styles, thumb controls.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { actionsOf } from '../engine/src/core/game.ts';
import { art, ENDING, tally, twoRows } from '../engine/src/ui/art.ts';
import { balanced, bannerLength, bannerPhase, settings } from '../engine/src/ui/banner.ts';
import { chosen, lookFor, MOST_ROWS, readBoard } from '../engine/src/ui/board.ts';
import { captionLength, captionPhase, captionTop } from '../engine/src/ui/captions.ts';
import { area, clash, corner, type Rect } from '../engine/src/ui/corner.ts';
import { COLUMNS, cueHeight, Cues, CUES_TOP, pages, PRINT, PRINTED, readingTime, spokenOnly } from '../engine/src/ui/cues.ts';
import { reading } from '../engine/src/ui/gauges.ts';
import { Robot, separateHands } from '../engine/src/ui/hands.ts';
import { write } from '../engine/src/ui/lettering.ts';
import { cloth, lapLine, letters, ordinal } from '../engine/src/ui/network.ts';
import { breakRows, KINDS, onSheets, type PaperKind, sheetsOf, sheetTime } from '../engine/src/ui/paper.ts';
import { DECODER, DISPLAY, dots, MATRIX, romSVG, runs, spell } from '../engine/src/ui/rom.ts';
import { counter, STAMP, stampRows } from '../engine/src/ui/stamps.ts';
import { lookOf, STYLES, styleFor } from '../engine/src/ui/style.ts';
import { planTouch } from '../engine/src/ui/thumbs.ts';
import { CARD, DEMO, STAY, Turns } from '../engine/src/ui/turns.ts';

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-./'";

describe('character generators', () => {
  test('all three know every letter and figure a machine writes', () => { for (const rom of [DISPLAY, DECODER, MATRIX]) for (const c of LETTERS) assert.ok(dots(rom, c), `"${c}" is missing in the ${rom.w} x ${rom.h} generator`); });
  test('no glyph leaves its cell, and no two letters look the same', () => {
    for (const rom of [DISPLAY, DECODER, MATRIX]) {
      const seen = new Map<string, string>();
      for (const c of LETTERS) { const g = dots(rom, c)!; assert.equal(g.length, rom.h); for (const row of g) assert.ok(row >= 0 && row < 2 ** rom.w, `"${c}" is wider than ${rom.w} dots`); const k = g.join(); assert.ok(!seen.has(k), `"${c}" and "${seen.get(k)}" look the same`); seen.set(k, c); }
    }
  });
  test('texts lose what a generator cannot show, not their meaning', () => {
    assert.equal(spell(DISPLAY, 'Café “Łódź” – 5×'), 'CAFE "LODZ" - 5X'); assert.equal(spell(DECODER, 'a☃b'), 'A B');
  });
  test('a line of text becomes runs from left to right', () => {
    const r = runs(DISPLAY, '--'); assert.equal(r.length, 6); assert.ok(r.some((q) => q.x >= DISPLAY.w)); assert.equal(runs(DISPLAY, '   ').length, 0);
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
  test('sheets are full, begin and end with words, and nobody turns one for a single row', () => {
    for (let n = 1; n < 60; n++) for (const sign of [0, 1.3]) for (const gap of [0, 4, 7]) {
      const rows = Array.from({ length: n }, (_, i) => (gap && i % gap === gap - 1 && i < n - 1 ? '' : `row ${i}`)), out = onSheets(rows, 8, 9, sign); assert.deepEqual(out.flat().filter(Boolean), rows.filter(Boolean), `${n} rows`);
      out.forEach((s, i) => { assert.ok(s.length <= (i ? 9 : 8) && s.length > 0 && s[0] && s[s.length - 1], `${n} rows, sheet ${i}`); if (i === out.length - 1) { assert.ok(s.length + sign <= (i ? 9 : 8), 'the name needs its place'); if (i) assert.ok(s.length > 1 || out[i - 1].length === 1 || !rows[rows.indexOf(s[0]) - 1], `${n} rows leave the tail of a paragraph alone`); } });
    }
  });
  test('the first sheet carries the title, the last one the name and the sketch; every kind takes any text', () => {
    for (const kind of Object.keys(KINDS) as PaperKind[]) for (const text of ['Turn it off.', letter, letter.repeat(4)]) {
      const p = sheetsOf(text, { kind, hand: KINDS[kind].hands, title: 'Sam -', by: 'Nell', draw: null }, by(12)), k = KINDS[kind]; assert.deepEqual(p.map((s) => s.by), [...p.slice(1).map(() => ''), 'Nell'], kind); assert.ok(p.every((s, i) => s.index === i && s.of === p.length));
      for (const s of p) assert.ok(k.first + (s.rows.length - 1 + (!s.index && (kind === 'diary' || kind === 'letter') ? 1 : 0)) * k.pitch <= k.foot + 1, `${kind}: written over the edge`);
    }
    const draw = (): void => {}, map = sheetsOf(letter, { kind: 'diary', hand: true, title: '', by: 'W.', draw }, by(12)); assert.equal(map[map.length - 1].draw, draw); assert.ok(map.slice(0, -1).every((s) => !s.draw)); assert.equal(sheetsOf('', { kind: 'diary', hand: true, title: '', by: '', draw }, by(12)).length, 1, 'a map needs no words');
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
  test('with a voice it lasts as long as the voice', () => { const c = new Cues(); c.add('Did you hear that?', { seconds: 5 }); show(c, 5); assert.equal(c.rows.length, 1); show(c, 0.7); assert.equal(c.rows.length, 0); });
  test('an unseen speaker is named once, not in every sentence', () => {
    const c = new Cues(); c.add('Over here.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['THEO: OVER HERE.']); show(c, 2); c.add('Hurry up.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['HURRY UP.']);
    show(c, 12); c.add('Still here.', { who: 'Theo', unclear: true }); assert.deepEqual(c.rows, ['THEO: STILL HERE.']); c.add('Yes.', { who: 'Owen', unclear: false }); assert.deepEqual(c.rows, ['THEO: STILL HERE.', 'YES.']);
  });
  test('people who talk over each other still get two rows only; a new line replaces the same mouth', () => {
    const c = new Cues(); c.add('One is talking here.', { who: 'A' }); c.add('Two is talking here.', { who: 'B' }); c.add('Three is as well.', { who: 'C' }); assert.equal(c.rows.length, 2); assert.equal(c.rows[1], 'THREE IS AS WELL.');
    const v = c.version; c.add('No, wait.', { who: 'C' }); assert.equal(c.rows[1], 'NO, WAIT.'); assert.ok(c.version > v); c.clear(); assert.equal(c.rows.length, 0);
  });
});

describe('readings in the camera display', () => {
  const g = (id: string, o: object = {}) => ({ id, read: () => 0, ...o });
  test('a battery shows bars that change in steps, and is only empty when it is empty', () => {
    assert.equal(reading(g('battery'), 0.62).share, 0.8); assert.equal(reading(g('battery'), 0.01).share, 0.2); assert.equal(reading(g('battery'), 0).share, 0); assert.equal(reading(g('light', { bar: true }), 7).share, 1);
  });
  test('with nothing to say a gauge is gone, label and all', () => { for (const v of ['', null, undefined]) assert.deepEqual(reading(g('gap', { label: 'GAP', warn: () => true }), v as never), { text: '', share: null, hot: false, mute: true }); assert.equal(reading(g('gap'), 0).mute, false); assert.equal(reading(g('battery'), 0).mute, false); });
  test('a network draws finer bars', () => { assert.equal(reading(g('tires', { bar: true }), 0.62, 24).share, 15 / 24); assert.equal(reading(g('tires', { bar: true }), 0.62).share, 4 / 5); });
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
  const calls: unknown[][] = [], s = { spec: { controls: 'walk' }, input: 'real', begin: async (...a: unknown[]) => { calls.push(a); } }, hands = separateHands(s as never);
  await s.begin(false, undefined, { strip: 2 }); assert.deepEqual(calls, [[false, undefined, { strip: 2 }]]); assert.equal(s.input, 'real'); await s.begin(true); assert.deepEqual(calls[1], [true]); assert.equal(s.input, hands.robot);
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

describe('the title takes turns with the demo', () => {
  const run = (t: Turns, seconds: number, o = { busy: false, cut: false }): number[] => { const at: number[] = []; for (let i = 1; i <= seconds * 60; i++) if (t.step(1 / 60, o)) at.push(Math.round(i / 6) / 10); return at; };
  test('the card, the demo by itself, the card again', () => { const t = new Turns(); assert.deepEqual(run(t, CARD + DEMO + 1), [CARD, CARD + DEMO]); assert.equal(t.away, false); assert.ok(CARD >= 6 && CARD <= 8 && DEMO >= 20 && DEMO <= 25); });
  test('a touch brings the card back at once and gives time to read', () => { const t = new Turns(); run(t, CARD + 3); assert.equal(t.away, true); assert.equal(t.wake(), true); assert.equal(t.away, false); assert.equal(t.waking, true); t.wake(); run(t, 0.6); assert.equal(t.waking, false, 'going on moving the mouse does not lock the buttons'); assert.deepEqual(run(t, STAY), [STAY - 0.6]); });
  test('whoever moves through the menu keeps it', () => { const t = new Turns(); for (let i = 0; i < 5; i++) { assert.deepEqual(run(t, 5), []); assert.equal(t.wake(), false); } });
  test('it never leaves while a page is open', () => { const t = new Turns(); assert.deepEqual(run(t, 60, { busy: true, cut: false }), []); assert.deepEqual(run(t, CARD + 0.1), [CARD]); });
  test('the card covers the end of a demo and the start of the next', () => { const t = new Turns(); run(t, CARD + 4); assert.equal(t.away, true); assert.equal(t.step(1 / 60, { busy: false, cut: true }), true); assert.equal(t.away, false); assert.deepEqual(run(t, 30, { busy: false, cut: true }), []); const [left] = run(t, 20); assert.ok(left >= 3 && left <= CARD, `it left ${left} s into the next demo`); });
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
  test('long titles take two rows where they read best', () => { assert.deepEqual(twoRows('BIG FEET, SMALL TOWN', 16), ['BIG FEET,', 'SMALL TOWN']); assert.deepEqual(twoRows('WARRANT', 16), ['WARRANT']); assert.deepEqual(twoRows('ABCDEFGHIJKLMNOPQRS', 16), ['ABCDEFGHIJKLMNOPQRS']); });
  test('a score stands with the best one before it, or says that this is a new one', () => {
    assert.deepEqual(tally(1240, 1310), { now: '1240', best: '1310', fresh: false }); assert.deepEqual(tally(1311, 1310), { now: '1311', best: '1310', fresh: true }); assert.equal(tally(1310, 1310).fresh, false); assert.deepEqual(tally(7, null), { now: '7', best: null, fresh: false }, 'the first run breaks no record'); assert.equal(tally(12.3456, 0).now, '12.35');
    for (const s of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const over = (now: number, best: number | null): string => art(s, { ...card, lines: ['a'], won: true, score: tally(now, best) }), text = (h: string): string => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      assert.match(text(over(1240, 1310)), /Score 1240 Best 1310/, s); assert.match(text(over(1400, 1310)), /Score 1400 (新記録 )?New best/, s); assert.doesNotMatch(over(1400, 1310), /1310/, s); assert.doesNotMatch(text(over(5, null)), /Best|best/, s); assert.doesNotMatch(text(art(s, { ...card, won: true })), /Score/, s);
    }
  });
  test('the network card shows its letters, and says LIVE without', () => { assert.match(art('network', card), /<b>CTN<\/b><i>SPORTS<\/i>/); assert.match(art('network', { ...card, letters: '' }), /<b>LIVE<\/b>/); assert.match(art('network', { ...card, won: false }), /<i>Final<\/i>/); });
  test('speech stands above the faces while a name shows, and never on the name', () => { assert.ok(CUES_TOP >= 24 && CUES_TOP + cueHeight(2) <= 90); for (const s of ['news', 'cops', 'documentary', 'race', 'home', 'network'] as const) { assert.ok(captionTop(s, 440, 'Dale Purvis', 'Garden Center Owner') > CUES_TOP + cueHeight(2) + 100, s); assert.ok(captionTop(s, 372, 'Dale Purvis', 'Garden Center Owner') <= captionTop(s, 440, 'Dale Purvis', 'Garden Center Owner'), s); } });
  test('a camcorder puts a long second line below a long name, not on it', () => { const top = (t: string, sub: string): number => captionTop('home', 440, t, sub); assert.equal(top('Christmas 1991', "At Grandma's") - top('Christmas 1991', 'Assistant to the county garden inspector'), 42); assert.ok(top('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector') < top('Bartholomew Featherstonehaugh', 'x')); });
  test('captions come, stay and go', () => { for (const s of ['news', 'cops', 'documentary', 'race', 'home', 'network'] as const) { const n = captionLength('Dale Purvis', 'Garden Center Owner'); assert.ok(n > 3.5 && n < 6); assert.equal(captionPhase(s, n / 2, n), 1, s); if (s !== 'home') { assert.ok(captionPhase(s, 0, n) < 0.1, s); assert.ok(captionPhase(s, n, n) < 0.1, s); } } });
});

describe('thumb controls', () => {
  const plan = (genre: any, asked: string[] | null, o = {}, actions = {}) => planTouch(genre, actionsOf({ controls: genre, actions } as never), asked && new Set(asked), { own: Object.keys(actions), ...o });
  const names = (p: ReturnType<typeof plan>): string[] => p.buttons.map((b) => b.action), off = { type: 'button', pad: null, keys: null }, gun = ['move', 'look', 'sprint', 'fire', 'aim', 'reload', 'crouch', 'jump', 'melee', 'grenade', 'light'];
  test('every genre has a stick, and never more than a thumb can reach', () => { for (const g of ['walk', 'shooter', 'drive', 'fly', 'camera']) { const p = plan(g, null); assert.ok(p.stick, g); assert.ok(p.buttons.length + (p.rocker ? 1 : 0) <= 6, g); assert.ok(p.corner.length <= 2, g); } });
  test('buttons nobody reads stay away', () => { const p = plan('shooter', ['fire', 'aim', 'move', 'look']); assert.deepEqual(p.buttons, [{ action: 'fire', drag: true }, { action: 'aim', drag: true }]); assert.deepEqual(p.corner, []); });
  test("a game's own action gets a button next to the main ones", () => { const p = plan('walk', ['light', 'crouch', 'jump', 'shout'], {}, { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' } }); assert.deepEqual(p.buttons.map((b) => b.action), ['light', 'crouch', 'shout', 'jump']); });
  test('driving: the foot is down by itself unless the player wants the pedal', () => { assert.ok(!plan('drive', null, { throttleByItself: true }).buttons.some((b) => b.action === 'throttle')); assert.equal(plan('drive', null).buttons[0].action, 'throttle'); assert.equal(plan('drive', null, { throttleByItself: true }).buttons[0].action, 'brake'); });
  test('an action taken off pad and keys is gone from the glass too', () => {
    const p = plan('drive', ['steer', 'brake', 'handbrake', 'horn', 'headlights', 'reset', 'pit', 'camera', 'lookBack'], { throttleByItself: true, shiftByHand: true }, { pit: { type: 'button', pad: 'square', keys: 'P' }, camera: { type: 'button', pad: 'triangle', keys: 'C' }, lookBack: { type: 'button', pad: 'circle', keys: 'B' }, handbrake: off, horn: off, reset: off, headlights: off, shiftUp: off, shiftDown: off });
    assert.deepEqual(names(p), ['brake', 'pit', 'lookBack']); assert.deepEqual(p.corner, ['camera']); assert.equal(plan('walk', ['move', 'look'], {}, { move: { type: 'vector', pad: null, keys: null } }).stick, undefined);
    assert.equal(plan('walk', ['look'], {}, { look: { type: 'look', pad: null, keys: null, mouse: true } }).look, 'look', 'the mouse still turns the head, so a thumb may as well');
  });
  test('the free action gets a button as soon as the game reads it, before what every shooter has', () => {
    assert.deepEqual(names(plan('shooter', [...gun, 'gadget'])), ['fire', 'aim', 'gadget', 'reload', 'crouch', 'grenade']); assert.deepEqual(names(plan('shooter', [...gun, 'gadget'], {}, { gadget: { type: 'button', pad: 'L1', keys: 'X', label: 'Call out' } })).slice(0, 3), ['fire', 'aim', 'gadget']);
    assert.ok(!names(plan('shooter', gun)).includes('gadget')); assert.ok(!names(plan('shooter', null)).includes('gadget'), 'nobody knows yet whether the game reads it');
  });
  test('things to use pop up by themselves, also when a game gives them another name', () => { assert.ok(!names(plan('walk', ['interact', 'light'], {}, { interact: { type: 'button', pad: 'square', keys: 'E', label: 'Take' } })).includes('interact')); });
  test('rocker for the throttle lever and for the zoom', () => { assert.equal(plan('fly', null).rocker, 'throttle'); assert.equal(plan('camera', null).rocker, 'zoom'); assert.equal(plan('walk', ['move']).rocker, undefined); assert.equal(plan('walk', ['zoom']).rocker, 'zoom'); });
});

test('the demo has hands of its own: they hear no device and remember what the game asked for', () => {
  const r = new Robot({ actions: actionsOf({ controls: 'walk' } as never), env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false } });
  r.bot.vector('move', 0, 1); r.update(1 / 60);
  assert.deepEqual(r.vector('move' as never), { x: 0, y: 1 }); r.held('crouch' as never); assert.deepEqual([...r.asked], ['move', 'crouch']);
});
