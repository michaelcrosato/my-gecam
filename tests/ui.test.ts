// The parts of the ui that need no browser: lettering, stamps, closed captions, readings, running order, styles, thumb controls.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { actionsOf } from '../engine/src/core/game.ts';
import { art, ENDING, twoRows } from '../engine/src/ui/art.ts';
import { chosen, MOST_ROWS, readBoard } from '../engine/src/ui/board.ts';
import { captionLength, captionPhase } from '../engine/src/ui/captions.ts';
import { COLUMNS, Cues, pages, readingTime } from '../engine/src/ui/cues.ts';
import { reading } from '../engine/src/ui/gauges.ts';
import { Robot } from '../engine/src/ui/hands.ts';
import { DECODER, DISPLAY, dots, MATRIX, romSVG, runs, spell } from '../engine/src/ui/rom.ts';
import { counter, STAMP, stampRows } from '../engine/src/ui/stamps.ts';
import { lookOf, STYLES, styleFor } from '../engine/src/ui/style.ts';
import { planTouch } from '../engine/src/ui/thumbs.ts';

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

describe('closed captions', () => {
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
  });
});

describe('styles', () => {
  test('each brief gets the title that suits it', () => {
    assert.equal(styleFor({ camera: 'hi8', controls: 'walk' }), 'tape'); assert.equal(styleFor({ camera: 'vhs', controls: 'shooter' }), 'evidence'); assert.equal(styleFor({ camera: 'onboard', controls: 'drive' }), 'race');
    assert.equal(styleFor({ camera: 'film16color', controls: 'fly' }), 'film'); assert.equal(styleFor({ camera: 'betacam', controls: 'walk' }), 'station'); assert.equal(styleFor({ controls: 'walk' }), 'tape'); assert.equal(styleFor({ camera: 'cctv', controls: 'walk' }), 'evidence');
  });
  test('a game may choose its own', () => { const l = lookOf({ spec: { camera: 'hi8', controls: 'walk', style: 'station', station: '9' } as never }); assert.deepEqual(l, { style: 'station', caption: 'news', station: '9' }); });
  test('a style that does not exist names the ones that do', () => { assert.throws(() => lookOf({ spec: { controls: 'walk', style: 'tapes' } as never }), /no style called "tapes"[\s\S]*"tape"/); });
  const card = { title: 'BIG <FEET>, SMALL TOWN', sub: 'a & b', lines: [], date: '1991-06-08 15:20', machine: 'betacam', station: '6' };
  test('titles and endings in every style, with the text made safe', () => {
    for (const s of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const t = art(s, card); assert.ok(t.includes('&lt;FEET&gt;') && !t.includes('<FEET>'), s); assert.ok(t.includes('a &amp; b'), s);
      const over = art(s, { ...card, lines: ['4 of 5 found', 'Seen twice'], won: true }); assert.ok(over.includes('<li>4 of 5 found</li>') && !over.includes('a &amp; b'), s); assert.ok(ENDING[s][0] && ENDING[s][1]);
    }
  });
  test('long titles take two rows where they read best', () => { assert.deepEqual(twoRows('BIG FEET, SMALL TOWN', 16), ['BIG FEET,', 'SMALL TOWN']); assert.deepEqual(twoRows('WARRANT', 16), ['WARRANT']); assert.deepEqual(twoRows('ABCDEFGHIJKLMNOPQRS', 16), ['ABCDEFGHIJKLMNOPQRS']); });
  test('captions come, stay and go', () => { for (const s of ['news', 'cops', 'documentary', 'race', 'home'] as const) { const n = captionLength('Dale Purvis', 'Garden Center Owner'); assert.ok(n > 3.5 && n < 6); assert.equal(captionPhase(s, n / 2, n), 1, s); if (s !== 'home') { assert.ok(captionPhase(s, 0, n) < 0.1, s); assert.ok(captionPhase(s, n, n) < 0.1, s); } } });
});

describe('thumb controls', () => {
  const plan = (genre: any, asked: string[] | null, o = {}, actions = {}) => planTouch(genre, actionsOf({ controls: genre, actions } as never), asked && new Set(asked), o);
  test('every genre has a stick, and never more than a thumb can reach', () => { for (const g of ['walk', 'shooter', 'drive', 'fly', 'camera']) { const p = plan(g, null); assert.ok(p.stick, g); assert.ok(p.buttons.length + (p.rocker ? 1 : 0) <= 6, g); assert.ok(p.corner.length <= 2, g); } });
  test('buttons nobody reads stay away', () => { const p = plan('shooter', ['fire', 'aim', 'move', 'look']); assert.deepEqual(p.buttons, [{ action: 'fire', drag: true }, { action: 'aim', drag: true }]); assert.deepEqual(p.corner, []); });
  test("a game's own action gets a button next to the main ones", () => { const p = plan('walk', ['light', 'crouch', 'jump', 'shout'], {}, { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' } }); assert.deepEqual(p.buttons.map((b) => b.action), ['light', 'crouch', 'shout', 'jump']); });
  test('driving: the foot is down by itself unless the player wants the pedal', () => { assert.ok(!plan('drive', null, { throttleByItself: true }).buttons.some((b) => b.action === 'throttle')); assert.equal(plan('drive', null).buttons[0].action, 'throttle'); assert.equal(plan('drive', null, { throttleByItself: true }).buttons[0].action, 'brake'); });
  test('rocker for the throttle lever and for the zoom', () => { assert.equal(plan('fly', null).rocker, 'throttle'); assert.equal(plan('camera', null).rocker, 'zoom'); assert.equal(plan('walk', ['move']).rocker, undefined); assert.equal(plan('walk', ['zoom']).rocker, 'zoom'); });
});

test('the demo has hands of its own: they hear no device and remember what the game asked for', () => {
  const r = new Robot({ actions: actionsOf({ controls: 'walk' } as never), env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false } });
  r.bot.vector('move', 0, 1); r.update(1 / 60);
  assert.deepEqual(r.vector('move' as never), { x: 0, y: 1 }); r.held('crouch' as never); assert.deepEqual([...r.asked], ['move', 'crouch']);
});
