// Two sets of controls in one game: on foot, and at the wheel or in the cockpit. Without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { actionsOf, game } from '../engine/src/core/game.ts';
import { actionGlyphs, createInput, FakePad, glyph, inputSettings, presets, promptHTML, say, wayOf } from '../engine/src/input/index.ts';
import { actionsFor, actionsIn, bothSets, FEET, fittings, type Genre, MODE, SEATS, setIn, setsOf } from '../engine/src/input/sets.ts';
import { checkActions, spoken } from '../engine/src/ui/hud.ts';
import { deafInput } from '../engine/src/input/deaf.ts';
import { Presses } from '../engine/src/input/presses.ts';
import { styleFor } from '../engine/src/ui/style.ts';
import { planTouch } from '../engine/src/ui/thumbs.ts';
import { AIRFRAMES, ROTORCRAFT } from '../engine/src/vehicles/flight-types.ts';
import { loadIndex, mentioned } from '../tools/lib/library.mjs';
import { explains } from './helpers/input.ts';

const PAIRS = FEET.flatMap((f) => SEATS.flatMap((s) => [[f, s], [s, f]] as [Genre, Genre][]));
/** An input with a pad and keys of its own, and a storage that outlives it. */
const hands = (controls: Genre | [Genre, Genre], own: any = {}, storage = new Map<string, string>()) => {
  const pad = new FakePad(), keys = new EventTarget(), key = (type: string, code: string) => { const e = new Event(type, { cancelable: true }) as any; Object.assign(e, { code, key: code, repeat: false }); keys.dispatchEvent(e); };
  const input = createInput({ actions: actionsFor(controls, own) as any, controls: setsOf(controls), storageKey: 't', env: { window: keys, document: null, hid: undefined, getGamepads: () => [pad as any], storage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) } as any, vibrate: () => false, layoutMap: () => undefined, coarse: false } }) as any;
  const go = (n = 1) => { for (let i = 0; i < n; i++) input.update(1 / 60); }; go();
  return { input, pad, go, down: (c: string) => key('keydown', c), up: (c: string) => key('keyup', c), storage };
};
const spec = (controls: unknown, more = {}) => ({ title: 'T', controls, build: () => ({}), autopilot() {}, ...more }) as any;

describe('two sets of controls', () => {
  test('what somebody far away does with a name that is a button in one set and a lever in the other arrives as what it is there', () => {
    const [his, here] = [0, 1].map(() => deafInput({ controls: ['fly', 'walk'] })) as [any, any], a = new Presses(his), b = new Presses(here), step = (): [number, boolean] => { his.update(1 / 60); const count = a.count(), held = a.held(), sticks = a.sticks(); assert.equal(sticks.length, b.wide); b.learn(count, held); b.lean(sticks); b.goes(); here.update(1 / 60); return [here.value('zoom'), here.mode === 'plane' && here.held('zoom')]; }, both = (mode: string): void => { his.setMode(mode); here.setMode(mode); };
    step(); his.bot.set('zoom', 1); step(); assert.deepEqual(step(), [1, true], 'the button of the cockpit'); both('foot'); his.bot.set('zoom', 0); step(); his.bot.set('zoom', 0.5); for (let i = 0; i < 9; i++) step(); assert.deepEqual(step(), [0.5, false], 'on foot it is the rocker of the camera'); his.bot.set('zoom', -1); step(); assert.equal(step()[0], -1);
    both('plane'); his.bot.set('zoom', 0); step(); assert.deepEqual(step(), [0, false], 'nothing of it stays in the cockpit'); his.bot.set('zoom', 1); step(); assert.deepEqual(step(), [1, true]); assert.ok(a.names.includes('fire') && a.names.filter((n) => n === 'zoom').length === 1);
  });
  test('one set is what it always was', () => { for (const g of [...FEET, ...SEATS]) { assert.deepEqual(actionsOf(spec(g)), presets[g]()); assert.deepEqual(actionsOf(spec([g])), presets[g]()); } assert.deepEqual(Object.keys(hands('walk').input.askedIn('foot')), []); assert.equal(hands('walk').input.mode, null, 'no mode where there was none'); });
  test('every pair has every button of both, none twice in one mode, and begins with its first', () => {
    for (const pair of PAIRS) {
      const all = actionsFor(pair), { input } = hands(pair); assert.equal(input.mode, MODE[pair[0]], pair.join());
      for (const g of pair) { const mine = actionsIn(all, MODE[g]); for (const name of Object.keys(presets[g]())) { assert.ok(mine[name], `${pair}: ${name} of ${g} is missing`); assert.equal(mine[name].type, (presets[g]() as any)[name].type, `${pair}: ${name} of ${g} became the other one's`); } assert.ok(mine['interact'], `${pair}: ${g} cannot use anything`); }
    }
  });
  test('the same name keeps its own button and its own kind in each', () => {
    const { input, pad, go } = hands(['shooter', 'fly']); pad.set('R2', 1); go(2); assert.equal(input.held('fire'), true); assert.equal(input.pressed('missile'), false); pad.set('R2', 0); go(2); input.setMode('plane'); pad.set('R2', 1); go(2); assert.equal(input.held('fire'), false, 'R2 is the throttle up there'); assert.ok(input.value('throttle') > 0.9);
    pad.set('R2', 0); pad.set('cross', 1); go(1); assert.equal(input.pressed('fire'), true); assert.equal(input.held('jump'), false);
    const w = hands(['walk', 'fly']); assert.equal(w.input.typeOf('zoom'), 'axis'); assert.equal(w.input.held('zoom'), false, 'asked for the wrong kind at the wrong time it rests, and does not throw'); w.pad.set('R2', 1); w.go(2); assert.ok(w.input.value('zoom') > 0.9); w.pad.set('R2', 0); w.go(); w.input.setMode('plane'); assert.equal(w.input.typeOf('zoom'), 'button'); w.pad.set('R3', 1); w.go(); assert.equal(w.input.held('zoom'), true); assert.equal(w.input.has('jump'), false); assert.equal(w.input.has('flaps'), true);
  });
  test('texts show the button that counts, or the one that is meant', () => {
    const { input } = hands(['shooter', 'fly']); assert.equal(actionGlyphs(input, 'fire'), glyph('MouseLeft')); input.setMode('plane'); const p = hands(['walk', 'fly']).input; assert.match(say(p, '{zoom@plane}'), /ouse/); assert.equal(actionGlyphs(p, 'zoom@plane'), glyph('MouseRight')); assert.notEqual(actionGlyphs(p, 'zoom'), actionGlyphs(p, 'zoom@plane')); p.setMode('plane'); assert.equal(actionGlyphs(p, 'zoom'), actionGlyphs(p, 'zoom@plane'));
    assert.throws(() => p.pressed('fire@boat'), /no such action/); assert.equal(actionGlyphs(p, 'throttle@plane'), actionGlyphs(p, 'throttle'), 'also where only one of them has it'); assert.throws(() => actionGlyphs(p, 'throttle@foot'), /no such action/);
    // Something new of the game's own counts in both, and in a game with one set everything in that one: `{stick.back@plane}` is told to be written `{stick@plane.back}`, and then that was no action.
    const own = hands(['walk', 'fly'], { beacon: { type: 'button', pad: 'right', keys: 'J' } }).input, fly = hands('fly').input; checkActions(own, '{beacon@plane} {beacon@foot}', 'ui.tell'); checkActions(fly, 'Pull {stick@plane.back}, {zoom@plane}', 'ui.tell'); assert.equal(actionGlyphs(own, 'beacon@plane'), glyph('KeyJ', undefined as any, 'J')); for (const [i, t] of [[own, '{beacon@car}'], [fly, '{zoom@foot}'], [fly, '{zoom@plan}']] as const) assert.throws(() => checkActions(i, t, 'ui.tell'), /no such action/, t);
  });
  test('nothing that is held leaks into the other mode: keys, buttons, fingers, a crouch that was switched on', () => {
    const { input, pad, go, down, up } = hands(['walk', 'drive']); down('KeyW'); pad.set('circle', 1); go(2); pad.set('circle', 0); pad.set('square', 1); input.touch.set('interact', 1); go(2); assert.equal(input.held('crouch'), true); assert.ok(input.vector('move').y > 0.9);
    let told = ''; input.on('mode', (m: string) => { told = m; }); input.setMode('car'); go(2); assert.equal(told, 'car'); assert.equal(input.value('throttle'), 0, 'W still down from walking'); assert.equal(input.held('interact'), false, 'the finger and the button that got in'); assert.equal(input.pressed('interact'), false);
    up('KeyW'); pad.set('square', 0); input.touch.set('interact', 0); go(2); down('KeyW'); input.touch.set('interact', 1); go(1); assert.equal(input.pressed('interact'), true, 'pressed anew it counts'); go(30); assert.ok(input.value('throttle') > 0.9); input.touch.set('interact', 0); input.setMode('foot'); go(2); assert.deepEqual(input.vector('move'), { x: 0, y: 0 }); assert.equal(input.held('crouch'), false, 'he got in crouching and gets out crouching');
  });
  test('the button that gets in gets out, and what lay there has moved over', () => {
    for (const [pair, key, moved] of [[['walk', 'drive'], 'E', { headlights: ['up', 'F'], shiftUp: ['R1', 'X'], shiftDown: ['L1', 'Z'] }], [['shooter', 'drive'], 'F', { headlights: ['up', 'T'], shiftUp: ['R1', 'E'] }], [['shooter', 'fly'], 'F', { flaps: ['up', 'V'], airbrake: ['left', 'B'] }], [['walk', 'fly'], 'E', { flaps: ['up', 'F'], airbrake: ['left', 'B'] }]] as [[Genre, Genre], string, Record<string, string[]>][]) {
      const seat = actionsIn(actionsFor(pair), MODE[pair[1]]) as any, foot = actionsIn(actionsFor(pair), 'foot') as any; assert.equal(seat.interact.pad, 'square'); assert.equal(foot.interact.pad, 'square'); assert.equal(seat.interact.keys, key); assert.ok([foot.interact.keys].flat().includes(key)); for (const [a, [pad, keys]] of Object.entries(moved)) assert.deepEqual([seat[a].pad, seat[a].keys], [pad, keys], `${pair}: ${a}`);
    }
  });
  test('a change stays where the action is, something new counts everywhere, a list says it for each', () => {
    const B = (pad: any, keys: any, more = {}) => ({ type: 'button', pad, keys, ...more }), a = actionsFor(['walk', 'drive'], { horn: B('L3', 'B'), shout: B('down', 'J'), siren: B('right', 'K', { mode: 'car' }), interact: B('triangle', 'R', { mode: 'foot' }), look2: [B('left', '1', { mode: 'foot' }), B('left', '2', { mode: 'car' })] } as any) as any;
    assert.equal(a.horn.mode, 'car'); assert.equal(a.horn.keys, 'B'); assert.equal(a.shout.mode, undefined); assert.deepEqual(Object.keys(actionsIn(a, 'foot')).filter((n) => /shout|siren|look2/.test(n)), ['shout', 'look2']); assert.equal((actionsIn(a, 'foot') as any).interact.keys, 'R'); assert.equal((actionsIn(a, 'car') as any).interact.keys, 'E'); assert.equal((actionsIn(a, 'car') as any).look2.keys, '2');
    assert.throws(() => hands(['walk', 'drive'], { shout: B('down', 'H') }), /"horn" and "shout"|"shout" and "horn"/, 'H is the horn, in the car'); assert.throws(() => hands(['walk', 'drive'], { zap: [B('down', '1', { mode: 'foot' }), B('down', '2')] }), /one of them has no mode/); assert.throws(() => hands(['walk', 'drive'], { zap: [B('down', '1', { mode: 'foot' }), B('down', '2', { mode: ['car', 'foot'] })] }), /two definitions for the mode 'foot'/);
  });
  test('players change one button without the other, and it is kept', async () => {
    const h = hands(['shooter', 'fly']), { input, down, up, go } = h; const change = async (id: string, code: string) => { const r = input.rebind(id, 'keys'); go(); down(code); go(); up(code); return r; };
    assert.equal((await change('fire@plane', 'KeyK')).status, 'bound'); assert.deepEqual(input.controls('fire@plane', 'keys'), ['KeyK']); assert.deepEqual(input.controls('fire@foot', 'keys'), ['MouseLeft']);
    const s = await change('fire@plane', 'KeyB'); assert.deepEqual([s.status, s.with], ['swapped', 'airbrake']); assert.deepEqual(input.controls('airbrake', 'keys'), ['KeyK']);
    const again = hands(['shooter', 'fly'], {}, h.storage).input; assert.deepEqual(again.controls('fire@plane', 'keys'), ['KeyB']); assert.deepEqual(again.controls('fire@foot', 'keys'), ['MouseLeft']); again.resetBindings(); assert.deepEqual(again.controls('fire@plane', 'keys'), ['MouseLeft']);
  });
  test('what was read in which mode is known, for the phone and for the lists', () => {
    const { input, go } = hands(['walk', 'drive']); input.held('interact'); input.vector('move'); input.setMode('car'); go(); input.value('steer'); assert.deepEqual([...input.askedIn('foot')].sort(), ['interact', 'move']); assert.deepEqual([...input.askedIn('car')], ['steer'], 'nobody has asked for a way out yet'); input.held('interact'); assert.deepEqual([...input.askedIn('car')].sort(), ['interact', 'steer']);
    assert.ok(input.idsIn('car').includes('interact@car') && !input.idsIn('car').includes('interact@foot') && !input.idsIn('car').includes('jump')); assert.equal(input.actionNames().filter((n: string) => n === 'interact').length, 1);
  });
  test('a phone has a place for everything in both, and other buttons for each', () => {
    for (const pair of PAIRS) for (const g of pair) { const a = actionsIn(actionsFor(pair), MODE[g]), p = planTouch(g, a, null); assert.deepEqual(p.lost, []); assert.ok(p.stick, `${pair}: ${g}`); assert.ok(![...p.buttons.map((b) => b.action), ...p.corner].includes('interact'), 'getting in and out pops up by itself'); }
    const seat = planTouch('drive', actionsIn(actionsFor(['shooter', 'drive']), 'car'), null, { throttleByItself: true }).buttons.map((b) => b.action), foot = planTouch('shooter', actionsIn(actionsFor(['shooter', 'drive']), 'foot'), null).buttons.map((b) => b.action); assert.ok(seat.includes('brake') && !seat.includes('fire') && foot.includes('fire') && !foot.includes('brake'));
  });
  test('a packed game has the doors one hears, though its source never names them', () => { const dir = path.join(import.meta.dirname, 'games/patrol'), ids = mentioned(dir, loadIndex(dir)); assert.ok(ids.has('car_door') && ids.has('car_door_in')); });
  test('the look follows the first of the two', () => { assert.equal(styleFor({ camera: 'vhs', controls: ['shooter', 'drive'] }), 'evidence'); assert.equal(styleFor({ camera: 'vhs', controls: ['drive', 'shooter'] }), 'race'); assert.equal(styleFor({ camera: 'vhs', controls: ['walk', 'fly'] }), 'tape'); assert.equal(setIn(['shooter', 'drive'], 'car'), 'drive'); assert.equal(setIn('walk', null), 'walk'); });
});

describe('one way of a stick or a lever in a text', () => {
  /** What each picture in it is called. */
  const seen = (i: any, text: string, how = say): string[] => [...how(i, text).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  const WAYS = ['.left', '.right', '.up', '.down', '.forward', '.back'];
  test('shows one button and not all of them', () => {
    const { input, pad, go } = hands('fly'); assert.deepEqual(seen(input, 'Hold {throttle+}, then {throttle-}'), ['W key', 'S key']); assert.deepEqual(seen(input, 'Pull {stick.back}, lean {stick.left}, foot on {rudder+}'), ['ARROWUP key', 'ARROWLEFT key', 'D key'], 'pulled back the nose rises: on a keyboard that is the upper arrow');
    assert.equal(seen(input, '{throttle}').length, 2); assert.equal(seen(input, '{stick}').length, 4, 'without a way it shows all of them, as ever'); pad.set('cross', 1); go(2); pad.set('cross', 0); go(); assert.equal(input.device, 'pad');
    assert.deepEqual(seen(input, '{throttle+} {throttle-} {stick.back} {stick.left} {rudder-}'), ['R2', 'L2', 'L stick down', 'L stick left', 'L1']); input.set({ invertY: true }); assert.deepEqual(seen(input, '{stick.back} {stick.left}'), ['L stick up', 'L stick left'], 'whoever has turned up and down over pushes to climb');
    const car = hands('drive').input; assert.deepEqual(seen(car, '{steer-} {steer+} {steer.left} {throttle+}'), ['A key', 'D key', 'A key', 'W key']); const both = hands(['walk', 'fly']).input; assert.deepEqual(seen(both, '{throttle@plane+} {stick@plane.back} {move.forward}'), ['W key', 'ARROWUP key', 'W key']);
    const foot = hands('walk').input; assert.deepEqual(seen(foot, '{look.left} {look.up} {zoom+} {zoom-}'), ['move the mouse left', 'move the mouse up', 'mouse wheel up', 'mouse wheel down']);
  });
  test('what is shown does what is said, whatever is in his hands', () => {
    for (const flip of [false, true]) for (const [genre, name] of [['fly', 'stick'], ['walk', 'move'], ['walk', 'look'], ['drive', 'glance']] as const) for (const way of WAYS) for (const [side, x, y] of [['up', 0, 1], ['down', 0, -1], ['left', -1, 0], ['right', 1, 0]] as const) {
      const { input, pad, go } = hands(genre); input.set({ invertY: flip }); const want = wayOf(input, name, way, 't'), left = name === 'stick' || name === 'move'; pad.set('L3', 1); go(2); pad.set('L3', 0); go(2); pad.stick(left ? 'left' : 'right', x, y); go(3); assert.equal(input.device, 'pad');
      const v = name === 'look' ? (() => { const l = input.look('look'); return { x: -l.yaw, y: l.pitch }; })() : input.vector(name), does = Math.sign(Math.round(v.x * 1e4)) === want.x && Math.sign(Math.round(v.y * 1e4)) === want.y, shown = actionGlyphs(input, name, way) === glyph(`${left ? 'left' : 'right'}Stick.${side}`); assert.equal(shown, does, `${name}${way}, turned over: ${flip}, stick ${side}`);
    }
    for (const way of WAYS) for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) { const { input, go, down } = hands('fly'), want = wayOf(input, 'stick', way, 't'); down(code); go(2); const v = input.vector('stick'); assert.equal(actionGlyphs(input, 'stick', way) === glyph(code), Math.sign(v.x) === want.x && Math.sign(v.y) === want.y, `${way} ${code}`); }
  });
  test('on the glass it is where the thumb goes, or an end of the rocker', () => {
    const glass = (genre: Genre) => Object.assign(Object.create(hands(genre).input), {}) as any, on = (genre: Genre, text: string) => { const i = glass(genre); Object.defineProperty(i, 'device', { value: 'touch' }); return seen(i, text, spoken).filter((n) => !/^(Throttle|Accelerate|Zoom|Pitch and roll|Steer)$/.test(n)); };
    assert.deepEqual(on('fly', '{throttle+} {throttle-} {stick.back} {stick.left}'), ['rocker up', 'rocker down', 'swipe up', 'swipe left']); assert.deepEqual(on('drive', '{steer-}'), ['swipe left']); assert.deepEqual(on('drive', '{throttle+}'), [], 'the pedal goes one way: its own picture'); assert.deepEqual(on('walk', '{zoom+}'), ['rocker up']);
  });
  test('a text that was told on foot still stands when he has got in, also where the lever it names is a button there', () => {
    for (const device of ['pad', 'kbm', 'touch']) { const { input } = hands(['walk', 'fly']); input.signal(device, 1, true); const says = (): string => { checkActions(input, 'Closer: {zoom+}', 'ui.goal'); return spoken(input, 'Closer: {zoom+}'); }, was = says(); input.setMode('plane'); assert.equal(says(), was, device); assert.notEqual(spoken(input, '{zoom}'), was); assert.throws(() => spoken(input, '{fire+}'), /names one way of "fire", and that is a button/); }
  });
  test('mistakes are explained before anybody sees them', () => {
    const fly = hands('fly').input, car = hands('drive').input, check = (i: any, t: string) => () => checkActions(i, t, 'ui.tell');
    explains(check(fly, 'Hold {fire+}'), /names one way of "fire", and that is a button/, /Write \{fire\}\./); explains(check(fly, '{throttle.bak}'), /no such way/, /\{throttle\+\} or \{throttle-\}/); explains(check(fly, 'Pull {stick.bak}'), /no such way/, /Write \{stick\.back\}\./); explains(check(fly, '{stick+}'), /no such way/, /\{stick\.forward\}, \{stick\.back\}/);
    explains(check(car, '{throttle-}'), /only goes up from nothing/, /Write \{throttle\}/); explains(check(fly, '{throtle+}'), /no such action/, /'throttle'/); explains(check(fly, '{stick.back@plane}'), /nobody can read/, /Write \{stick@plane\.back\}/); explains(check(fly, '{throttle +}'), /nobody can read/, /without spaces/);
    for (const fine of ['{stick.back}', '{throttle+} and {fire}', 'a { b } c', 'no braces', '{stick.up}']) check(fly, fine)();
  });
  test('a prompt that wants a long press says so', () => {
    const { input } = hands('shooter'), words = (h: string) => h.replace(/<svg.*?<\/svg>/gs, '[key]').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); assert.equal(words(promptHTML(input, 'interact', 'Cuff', true)), 'Hold [key] Cuff'); assert.equal(words(promptHTML(input, 'interact', 'Open')), '[key] Open');
  });
});

test('the help says what is true: which buttons have a second place, and what players can change', () => {
  const read = (f: string): string => fs.readFileSync(path.join(import.meta.dirname, '../engine/src', f), 'utf8'), rows = read('input/HELP.md').split('\n');
  for (const [genre, make] of Object.entries(presets)) for (const [name, def] of Object.entries(make()) as [string, any][]) if ([def.pad].flat().includes('touchpad')) { assert.ok([def.pad].flat().length > 1, `${genre}: ${name} is on the touchpad alone`); assert.match(rows.find((r) => r.startsWith(`| ${genre} |`))!, new RegExp(`${name}\\W*\\(touchpad or create/`), `${genre}: ${name}`); }
  for (const page of ['input/HELP.md', 'ui/HELP.md']) assert.match(read(page), /camera shake/, page);
});

describe('what an aircraft has', () => {
  test('is what its buttons are called', () => {
    const of = (id: string) => fittings({ flight: { spec: AIRFRAMES[id] ?? ROTORCRAFT[id] }, rotary: id in ROTORCRAFT });
    assert.deepEqual(of('bush_plane'), { airbrake: 'Wheel brakes', gear: null, flaps: 'Flaps', boost: 'Full power' }); assert.deepEqual(of('jet_fighter'), { airbrake: 'Brakes', gear: 'Gear', flaps: 'Flaps', boost: 'Afterburner' }); assert.deepEqual(of('helicopter'), { airbrake: null, gear: null, flaps: null, boost: 'Full power' }, 'it stands on skids');
    for (const id of [...Object.keys(AIRFRAMES), ...Object.keys(ROTORCRAFT)]) assert.ok(of(id).boost, id); assert.equal((presets.fly() as any).airbrake.label, 'Wheel brakes', 'until it is known what he flies'); assert.equal(fittings(null).gear, 'Gear');
  });
  test('and whether it helps is the choice of whoever flies it', () => {
    const { input } = hands('fly'), item = (flying?: boolean) => inputSettings(input, { flying }).find((i) => i.id === 'flyingHelp') as any; assert.equal(item(), undefined, 'nobody flies'); assert.equal(item(true).value, true); assert.equal(item(false).value, false, 'as the game has it'); item(true).onChange(false); assert.equal(input.settings.flyingHelp, 'off'); assert.equal(item(true).value, false, 'then as he wants it'); explains(() => input.set({ flyingHelp: 'yes' }), /flyingHelp is "yes"/, /game, on, off|'game', 'on'/);
  });
});

describe('mistakes name the way', () => {
  test('in the game description', () => {
    for (const [c, want] of [[['walk', 'shooter'], /two ways to walk/], [['drive', 'fly'], /two ways to sit/], [['walk', 'drive', 'fly'], /are 3 sets/], [['walk', 'dive'], /no controls called "dive"/], ['swim', /no controls called "swim"/], [undefined, /controls is missing/], [[], /are 0 sets/]] as [unknown, RegExp][]) { assert.throws(() => game(spec(c)), want); assert.throws(() => game(spec(c)), /controls: \['walk', 'drive'\]/); }
    assert.equal(game(spec(['walk'])).controls, 'walk'); assert.deepEqual(game(spec(['fly', 'walk'])).controls, ['fly', 'walk']);
  });
  test('when an action of the other set is asked for', () => {
    assert.throws(() => hands('walk').input.value('steer'), /controls: \['walk', 'drive'\]/); assert.throws(() => hands('shooter').input.vector('stick'), /controls: \['shooter', 'fly'\]/); assert.throws(() => hands('drive').input.vector('move'), /controls: \['drive', 'walk'\]/); assert.throws(() => hands('drive').input.bot.press('interact'), /controls: \['drive', 'walk'\]/);
    assert.throws(() => hands('walk').input.pressed('fire'), /Add it under actions/, 'a shot is no reason to fly'); assert.equal(bothSets('shout', ['walk']), null); assert.throws(() => hands(['walk', 'drive']).input.vector('stick'), /no such action/);
  });
});
