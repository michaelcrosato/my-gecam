// What belongs to a player stays his: the controller in his hands, the buttons he has moved, his records and places, the numbers of each of several players. A fresh reader found every one of these wrong once.
import assert from 'node:assert/strict';
import test, { before, describe } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load, sessionOf } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import { Choices } from '../engine/src/core/choices.ts';
import { Dev } from '../engine/src/core/dev.ts';
import { game } from '../engine/src/core/game.ts';
import { LastPlace } from '../engine/src/core/last-place.ts';
import { Settings } from '../engine/src/core/settings.ts';
import { memory, Store } from '../engine/src/core/store.ts';
import { deafInput } from '../engine/src/input/deaf.ts';
import { TriggerEffect } from '../engine/src/input/dualsense-protocol.ts';
import { FakePad } from '../engine/src/input/fake.ts';
import { createInput } from '../engine/src/input/input.ts';
import { inputSettings, MenuModel } from '../engine/src/input/menu.ts';
import { RumbleMixer } from '../engine/src/input/rumble.ts';
import { actionsFor } from '../engine/src/input/sets.ts';
import { inputFor } from '../engine/src/input/share.ts';
import { touchLayout } from '../engine/src/input/touch-layout.ts';
import { Mic } from '../engine/src/ui/mic.ts';
import { pagesOf } from '../engine/src/ui/pages.ts';
import { report, servicePages } from '../engine/src/ui/service.ts';
import { makeHub, type StandIn } from './helpers/hub.ts';
import { rig } from './helpers/input.ts';

const g = globalThis as any, ENV: any = { window: null, document: null, hid: undefined, hub: null, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false };
const area = (texts: Record<string, unknown> = {}) => { const a = memory(); for (const [k, v] of Object.entries(texts)) a.setItem(k, JSON.stringify(v)); return a; };
/** An input that keeps what the player sets, as a page has it at every visit. */
const visit = (a: ReturnType<typeof memory>, controls: any, more: { actions?: any; device?: any; pads?: any[]; settings?: any } = {}): any => createInput({ actions: actionsFor(controls, more.actions), controls: [controls].flat(), kept: new Store('T', 'g1', a).part('input'), env: { ...ENV, getGamepads: () => more.pads ?? [] }, ...(more.device ? { device: more.device } : {}), ...(more.settings ? { settings: more.settings } : {}) } as any);
/** A page on 52in1, as far as the engine looks for one. */
async function onHub<T>(start: Record<string, unknown>, fn: (hub: StandIn) => T | Promise<T>): Promise<T> {
  const was = { window: g.window, AIHubSettings: g.AIHubSettings, matchMedia: g.matchMedia }, hub = (g.AIHubSettings = makeHub(start)), win: any = new EventTarget(); win.localStorage = null; win.parent = win; g.window = win; g.matchMedia = () => ({ matches: false });
  try { return await fn(hub); } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete g[k]; else g[k] = v; }
}
const SENSE = { dualsense: { connected: true, lightbar: true, triggers: true } };
/** Steps until the run is over, at most so long. */
const steps = (s: any, seconds: number): void => { for (let i = 0; i < seconds * 60 && s.phase !== 'over'; i++) s.step(); };

describe('a DualSense on 52in1 belongs to whoever sits here', () => {
  test('an input that hears no device holds none either: not the autopilot of the title, not somebody far away', () => onHub(SENSE, (hub) => {
    const i = deafInput({ controls: 'shooter' }) as any; assert.equal(i.dualsense.on, false); i.dualsense.glow([1, 0, 0]); i.dualsense.trigger('R2', new Uint8Array(11)); assert.deepEqual(hub.said, []);
  }));
  for (const me of [1, 2]) test(`in a world with somebody far away, as player ${me}: lamp and triggers tell how he is himself`, async () => {
    await load(); await onHub(SENSE, async (hub) => {
      const { s } = sessionOf({ controls: 'shooter', together: 'shared-world co-op 2', build(w: any) { w.player.walk({ at: [0, 0] }); for (const p of w.players) p.weapons.give('pistol', { rounds: 6, spare: 0 }); return {}; }, update() {} }) as any;
      const mine = createInput({ actions: actionsFor('shooter'), controls: ['shooter'], env: { ...ENV, hub } }) as any; s.input = mine; s.screens = null; s.replays = false; s.asPlayer = true;
      s.sit('shared-world co-op', { count: 2, plan: [1, 2].map((n) => (n === me ? { where: 'here', input: mine } : { where: 'net' })) }); await s.begin(false, 1); steps(s, 1); assert.equal(mine.dualsense.on, true);
      const I = s.run.players[me - 1], he = s.run.players[2 - me], his = s.run.seats[2 - me].input, told = (what: string) => hub.said.filter((x) => x[0] === what);
      assert.equal(his.dualsense.on, false, 'whoever is far away has no controller here'); assert.equal((told('trigger').findLast((x) => x[1] === 'right')![2] as any)?.kind, 'weapon', 'my own pistol is in my hand, and nobody has taken it out again');
      /** A lamp that blinks has two colours, one in which a heart beats has many. */
      const colours = (): number => { hub.said.length = 0; steps(s, 1.2); return new Set(told('light').map((x) => x[1])).size; }; he.health = 10; assert.ok(colours() < 3, 'he is badly hurt, and my lamp is as it was'); he.health = 100; steps(s, 0.3); I.health = 10; assert.ok(colours() > 5, 'my own heart beats in it'); s.stop();
    });
  });
});

describe('names that a game may give', () => {
  before(() => { g.document ??= { fullscreenEnabled: false, fullscreenElement: null }; });
  const spec = (more: object): any => game({ title: 'T', controls: 'shooter', build: () => 0, autopilot() {}, ...more } as any);
  const pages = (sp: any, more: { a?: any; device?: string; run?: object } = {}) => {
    const store = new Store('T', 'g1', more.a ?? memory()), choices = new Choices(sp, store.part('choices')), run: any = { demo: false, round: null, challenge: null, seed: 1, from: null, time: 3, over: null, made: new Map(), seats: [], present: [], ...more.run }; run.root = run; choices.begin(run);
    const dev = new Dev(sp, store.part('dev')), input = visit(more.a ?? memory(), 'shooter', { device: more.device ?? 'kbm' }); input.update(0); dev.begin(run); dev.built();
    const session: any = { spec: sp, run, round: run.round, dev, choices, settings: new Settings(store.part('prefs')), engine: { software: false, weak: false }, assets: { source: {} }, readings: { on: false } }, nothing = (): void => {};
    return { settings: () => pagesOf({ session, input, assists: ['aim', 'fire'], holds: ['crouch', 'aim', 'sprint'], changeButtons: nothing, fullscreen: nothing, repaint: nothing } as any), service: () => servicePages({ session, input, go: nothing, resume: nothing, on: nothing, scenes: [], scene: nothing, fly: nothing, bare: false, show: nothing, repaint: nothing } as any), input, session };
  };
  const opens = (list: { id: string; items: any[] }[]): void => { for (const p of list) assert.doesNotThrow(() => new MenuModel(p.items), p.id); };
  for (const n of ['normal', 'constructor', 'toString', 'valueOf', 'fullscreen']) test(`a choice called "${n}": the page opens, begins with the usual answer and takes another one`, () => {
    const p = pages(spec({ choices: { [n]: ['How hard it is', { easy: 'Easy', usual: 'As it comes' }, 'usual'] } })), all = p.settings(); opens(all); const row = all[0]!.items[0] as any; assert.deepEqual([row.id, row.value], [n, 'usual']); row.onChange('easy'); assert.equal((p.settings()[0]!.items[0] as any).value, 'easy');
  });
  for (const n of ['usual', 'copy', 'toString', 'constructor']) test(`a slider called "${n}": the dev mode opens and moves it`, () => {
    const p = pages(spec({ tune: { [n]: [0.7, 0, 1, 'Its patience'] } })), all = p.service(); opens(all); const row = all[0]!.items[0] as any; assert.deepEqual([row.id, row.value], [n, 0.7]); row.onChange(0.4); assert.equal(p.session.dev.tune[n], 0.4); assert.equal(p.session.dev.flags, `${n}=0.4`);
  });
  test('a slider has a name the game can write, and the row that puts all of it back has one it cannot', () => {
    for (const n of ['.pace', 'a b', '2nd', '']) assert.throws(() => spec({ tune: { [n]: [0.7, 0, 1, 'Its patience'] } }), (e: any) => /no name the game could read/.test(e.message) && /letters and digits/.test(e.fix), n);
    const p = pages(spec({ tune: { a: [0.7, 0, 1, 'A'] } })); for (const list of [p.settings().filter((x) => x.id !== 'buttons').map((x) => x.items.at(-1)!.id), [p.service()[0]!.items.at(-2)!.id, p.service()[0]!.items.at(-1)!.id]]) for (const id of list) assert.ok(id.startsWith('.'), id);
  });
  test('in a round the page "This game" shows only what decides nothing, and that counts at once; without such a choice it is left out', () => {
    const sp = spec({ choices: { suspects: ['The people inside', { calm: 'Calm', real: 'As they come' }, 'real'] } }); assert.equal(pages(sp).settings()[0]!.id, 'game'); const round = pages(sp, { run: { round: {} } }).settings(); assert.ok(!round.some((p) => p.id === 'game')); assert.equal(round[0]!.id, 'picture');
    for (const live of [true, false]) { // 52in1 gives a round an empty store: whoever needs noises in writing has to be able to ask for them there
      const p = pages(spec({ choices: { suspects: ['The people inside', { calm: 'Calm', real: 'As they come' }, 'real'], noises: ['Noises in writing', { off: 'Off', on: 'On' }, 'off', { live, always: true }] } }), { run: { round: {} } }), all = p.settings(), page = all[0]!, row = page.items[0] as any; opens(all); assert.deepEqual([page.id, page.items.filter((i) => i.kind).map((i) => i.id)], ['game', ['noises']]);
      row.onChange('on'); assert.equal(p.session.run.choices.noises, 'on', 'at once'); assert.equal(row.note, undefined, 'not from a next run, for there is none'); assert.equal((p.settings()[0]!.items[0] as any).value, 'on'); assert.equal(p.session.run.choices.suspects, 'real'); }
  });
  test('crouching with a controller is pressed or held as it comes; whoever wants only one of them says so, and may take that back', () => {
    const p = pages(spec({}), { device: 'pad' }), row = () => p.settings().flatMap((x) => x.items).find((i) => i.id === 'crouch') as any; assert.deepEqual([row().value, row().options.map((o: any) => o.value)], ['either', ['either', 'hold', 'press']]); for (const v of ['hold', 'press', 'either']) { row().onChange(v); assert.equal(row().value, v); } assert.deepEqual(p.input.settings.toggles, {}, 'nothing of his own is left');
    const aim = p.settings().flatMap((x) => x.items).find((i) => i.id === 'aim') as any; assert.deepEqual([aim.value, aim.options.map((o: any) => o.value)], ['hold', ['hold', 'press']]);
  });
  test('the page about the DualSense says what the packed game does with it, whatever it has come to so far', () => {
    // The third and the fourth are the lists of two finished games, TAPE 4 and BIG FEET.
    for (const [extras, promises] of [[undefined, false], [['light bar', 'haptics'], false], [['light bar', 'touchpad', 'haptics'], false], [['light bar', 'microphone', 'haptics'], false], [['light bar', 'adaptive triggers'], true]] as const) { const p = pages(spec({}), { device: 'pad' }); p.input.dualsense = { asks: true, on: true, problem: '', onChange() {} }; p.session.assets.source.made = extras && { extras }; const row = p.settings().find((x) => x.id === 'extras')!.items[0] as any; assert.equal(/triggers/.test(row.hint), promises, `${extras}`); }
  });
  test('a game that lets the triggers push back itself is on that list by doing so, felt or not; one that only lets go of them is not', () => {
    for (const hub of [undefined, makeHub(SENSE)]) {
      const i = createInput({ actions: actionsFor('walk'), env: { ...ENV, getGamepads: () => [], hub } } as any) as any; i.dualsense.trigger('R2', TriggerEffect.off()); assert.deepEqual([...i.extras], [], `${!!hub}`);
      i.dualsense.trigger('R2', TriggerEffect.vibration({ from: 1, strength: 3, hertz: 9 })); assert.deepEqual([...i.extras], ['adaptive triggers'], `${!!hub}`); i.dispose();
    }
  });
  test('no page of the settings speaks of a car where there is none', () => {
    for (const device of ['kbm', 'pad', 'touch']) for (const x of pages(spec({}), { device }).settings()) for (const i of x.items as any[]) assert.doesNotMatch(`${i.label} ${i.hint ?? ''}`, /\bcars?\b/i, `${device}, ${x.id}, ${i.id}`);
  });
  test('what a packed game is known to read stands in its lists before anybody has read it, and changes no button on a phone', () => {
    const i = visit(area(), ['walk', 'drive']); i.knows(['move', 'interact@car', 'throttle', 'nobody', 'pause', 'uiAccept']); assert.deepEqual([[...i.asked], i.askedIn('foot').size], [[], 0], 'the thumbs go by this'); assert.deepEqual([[...i.askedIn('foot', true)].filter((n) => n !== 'pause'), [...i.askedIn('car', true)].filter((n) => n !== 'pause')], [['move'], ['interact', 'throttle']]); assert.deepEqual(i.reads, ['move', 'interact@car', 'throttle']);
  });
  test('numbers that were kept lie beyond the end of a slider: the page opens, and the slider stands at its end', () => {
    for (const [device, id, kept, at] of [['kbm', 'mouseSensitivity', 8, 5], ['kbm', 'mouseSensitivity', 0.07, 0.1], ['pad', 'padSensitivity', 3.6, 3], ['pad', 'deadZone', 0.45, 0.4], ['touch', 'touchSensitivity', 0.2, 0.3]] as const) {
      const a = area({ 'gecam:g1:input': { v: 2, settings: { [id]: kept } } }), p = pages(spec({}), { a, device }), all = p.settings(); opens(all); const row = all.flatMap((x) => x.items).find((i) => i.id === id) as any; assert.equal(row.value, at, `${id} ${kept}`); assert.equal(p.input.settings[id], kept, 'nobody has touched it yet');
    }
  });
});

describe('several at one device', () => {
  const pads = [new FakePad({ index: 0 }), new FakePad({ index: 1 })], env = { ...ENV, getGamepads: () => pads };
  test('each of them has the buttons and settings that this player has set for the game, from the start', () => {
    const a = area(); { const i = visit(a, 'drive'); i.bind('horn', { pad: 'down', keys: 'B' }); i.set({ invertY: true, rumble: 0.5, toggles: { handbrake: true } }); } a.setItem('gecam-input:T', JSON.stringify({ settings: { rumble: 0 }, bindings: { horn: { pad: 'up', keys: 'J' } } })); // what a version of long ago has left there counts for nothing
    const menu = visit(a, 'drive', { pads }), kept = a.getItem('gecam:g1:input'); for (const d of [{ kind: 'pad', pad: 0 }, { kind: 'pad', pad: 1 }, { kind: 'keys', part: 'all' }] as const) {
      const i = inputFor({ controls: 'drive' }, d, { like: menu, env }) as any; assert.deepEqual([i.controls('horn', 'pad'), i.controls('horn', 'keys'), i.settings.rumble, i.settings.invertY, i.toggles('handbrake'), i.settings.dualsense], [['down'], ['KeyB'], 0.5, true, true, false], JSON.stringify(d)); i.dispose();
    }
    const left = inputFor({ controls: 'drive' }, { kind: 'keys', part: 'left' }, { like: menu, env }) as any, own = inputFor({ controls: 'drive' }, { kind: 'keys', part: 'left' }, { env }) as any; assert.deepEqual(left.controls('horn', 'keys'), own.controls('horn', 'keys'), 'half a keyboard keeps the keys of its side'); assert.equal(left.settings.rumble, 0.5); assert.equal(a.getItem('gecam:g1:input'), kept, 'nothing is written from here');
  });
  test('"Back to normal" in the menu reaches everybody: what is taken back there does not stay in their hands', () => {
    const menu = createInput({ actions: actionsFor('shooter'), controls: ['shooter'], device: 'pad', env }) as any, red = inputFor({ controls: 'shooter' }, { kind: 'pad', pad: 0 }, { like: menu, env }) as any, says = () => (inputSettings(menu, { holds: ['crouch'] }).find((i) => i.id === 'crouch') as any).value;
    const usual = [says(), red.toggles('crouch')]; menu.set({ toggles: { crouch: !red.toggles('crouch') }, rumble: 0.2 }); assert.notEqual(red.toggles('crouch'), usual[1]); assert.equal(red.settings.rumble, 0.2); menu.reset(['rumble'], ['crouch']); assert.deepEqual([says(), red.toggles('crouch'), red.settings.rumble], [...usual, 1]);
  });
});

describe('a new version of the game', () => {
  const own = { radio: { type: 'button', pad: 'down', keys: 'J', label: 'Radio' } };
  test('needs one of the buttons he has moved: only that one goes back, and it is only that one which is lost for good', () => {
    const a = area(), i = visit(a, 'drive'); i.bind('horn', { pad: 'down', keys: 'B' }); i.bind('headlights', { pad: 'up', keys: 'N' }); i.set({ toggles: { handbrake: true } }); const usual = visit(area(), 'drive');
    const next = visit(a, 'drive', { actions: own }); assert.deepEqual([next.controls('horn', 'pad'), next.controls('horn', 'keys')], [usual.controls('horn', 'pad'), usual.controls('horn', 'keys')]); assert.deepEqual([next.controls('headlights', 'pad'), next.controls('headlights', 'keys'), next.controls('radio', 'pad')], [['up'], ['KeyN'], ['down']]); assert.equal(next.toggles('handbrake'), true);
    next.set({ rumble: 0.5 }); const again = visit(a, 'drive', { actions: own }); assert.deepEqual([again.controls('headlights', 'pad'), again.settings.rumble], [['up'], 0.5], 'what he sets next does not wipe out the rest');
  });
  test('whoever goes back to his old place may meet somebody there, who goes back as well, until all have room', () => {
    const a = area(), i = visit(a, 'drive'), [at] = i.controls('horn', 'pad'); i.bind('horn', { pad: 'down', keys: 'B' }); i.bind('headlights', { pad: at, keys: 'N' }); const next = visit(a, 'drive', { actions: own }), usual = visit(area(), 'drive'), pads = next.actionNames().filter((n: string) => ['horn', 'headlights', 'radio'].includes(n)).flatMap((n: string) => next.controls(n, 'pad'));
    assert.deepEqual(next.controls('horn', 'pad'), usual.controls('horn', 'pad')); assert.deepEqual(next.controls('headlights', 'pad'), usual.controls('headlights', 'pad')); assert.equal(new Set(pads).size, pads.length);
  });
  test('has no such action any more: the others he holds or presses stay as he has them, and the game its own start', () => {
    const a = area({ 'gecam:g1:input': { v: 2, settings: { toggles: { crouch: true, sprnt: true, aim: 'yes' } }, bindings: {} } }), i = visit(a, 'shooter', { settings: { toggles: { aim: true } } }); assert.deepEqual(i.settings.toggles, { aim: true, crouch: true }); i.reset([], ['crouch', 'aim']); assert.deepEqual(i.settings.toggles, { aim: true });
  });
});

describe('records and places', () => {
  before(load);
  const CHOICES = { suspects: ['The people inside', { calm: 'Calm', real: 'As they come' }, 'real'] } as const, best = (s: any) => { const v = JSON.parse(s.store.area.getItem('gecam:Lab:saved') ?? '{}'); return Object.fromEntries(Object.entries((v.values ?? v) as object).filter(([k]) => /^best score/.test(k))); };
  /** Four seconds to the stairs, and from there one more to the end. */
  const stairs = (more: object = {}): any => { const { s } = sessionOf({ seed: 'each run', build(w: any) { w.player.walk({ at: [0, 0] }); return { score: w.from?.score ?? 0 }; }, update(w: any, x: any) { if (!w.from && w.time > 4 && !x.done) { x.done = true; w.checkpoint('the stairs', { score: 9000 }); } if (w.from && w.time > 1) w.end({ won: true, score: x.score + 50 }); }, ...more }) as any; s.screens = null; return s; };
  test('a place reached while somebody had changed the rules: whoever begins there has changed them too, though he has put them back', async () => {
    const s = stairs(); await s.begin(false, 5); s.dev.set('safe', true); steps(s, 4.5); s.dev.set('safe', false); assert.equal(s.lastPlace.now, null, 'nothing is kept of such a run'); assert.equal(s.checkpoint.name, 'the stairs'); assert.equal(s.dev.changed, false);
    await s.begin(false, undefined, s.checkpoint.data, s.checkpoint); assert.deepEqual([s.dev.marked, s.saved.locked], [true, true]); steps(s, 9); assert.equal(s.result.score, 9050); assert.deepEqual(best(s), {}, 'no record'); await s.begin(false); assert.deepEqual([s.dev.marked, s.saved.locked], [false, false], 'from the start again all is as it was');
  });
  test('an honest one leaves an honest place', async () => { const s = stairs(); await s.begin(false, 5); steps(s, 4.5); await s.begin(false, undefined, s.checkpoint.data, s.checkpoint); assert.equal(s.dev.marked, false); steps(s, 9); assert.deepEqual(best(s), { 'best score': 9050 }); });
  test('a run that begins in the middle and is begun out of another one goes on from that: in its world, and marked as it was; from the title it is a run like any other', async () => {
    const s = stairs(); await s.begin(false, 5, { score: 1 }, { marked: true, choices: '' }); await s.begin(false, undefined, { score: 2 }); assert.deepEqual([s.run.seed, s.dev.marked, s.saved.locked], [5, true, true]);
    const easy = stairs({ choices: CHOICES }); easy.choices.set('suspects', 'calm'); await easy.begin(false, 5); easy.choices.set('suspects', 'real'); await easy.begin(false, undefined, { score: 3 }); steps(easy, 9); assert.deepEqual(best(easy), { 'best score suspects=calm': 53 });
    for (const [seed, world] of [[719, 719], ['each run', 1]] as const) { const t = stairs({ seed }); await t.begin(true); await t.begin(false, undefined, { score: 4 }); assert.deepEqual([t.run.seed, t.dev.marked], [world, false], `seed: ${seed}`); if (seed !== world) { const worlds: number[] = []; for (const from of [{ score: 4 }, null, { score: 5 }]) { await t.begin(true); await t.begin(false, undefined, from); worlds.push(t.run.seed); } assert.deepEqual(worlds, [2, 3, 4], 'each run has a world of its own, wherever it begins'); await t.begin(true); await t.begin(false, 9, { score: 6 }, { marked: false, choices: '' }); await t.begin(true); await t.begin(false); assert.equal(t.run.seed, 5, 'one that goes on is none of its own'); } }
  });
  test('"Go there": it begins marked, in the world in which the place was reached', async () => {
    const s = stairs({ update(w: any, x: any) { if (w.demo && w.time > 0.5 && !x.done) { x.done = true; w.checkpoint('the last door', { score: 700 }); } if (w.from && w.time > 1) w.end({ won: true, score: 5000 }); } }); s.lastPlace.set('my own stairs', { score: 3 }, 9); await s.begin(true, 41); steps(s, 1); await s.begin(false, 7); steps(s, 1); let went: any[] = []; const input = visit(area(), 'walk'); input.update(0);
    g.document ??= { fullscreenEnabled: false }; const page = servicePages({ session: s, input, go: (...a: any[]) => { went = a; }, resume() {}, on() {}, scenes: [], scene() {}, fly() {}, bare: false, show() {}, repaint() {} } as any).find((p) => p.id === 'goto')!; (page.items.find((i) => i.id === 'there') as any).onSelect();
    assert.deepEqual(went.slice(0, 2), [{ score: 700 }, 41]); await s.begin(false, went[1], went[0], went[2]); assert.deepEqual([s.run.seed, s.dev.marked, s.saved.locked], [41, true, true]); steps(s, 9); assert.equal(s.result.score, 5000); assert.deepEqual(best(s), {}); assert.equal(s.lastPlace.now?.name, 'my own stairs', 'the place he has come to by himself is as it was');
  });
  test('a place reached in the easier game: the record from there belongs to the easier game, at once and at the next visit', async () => {
    for (const later of [false, true]) {
      const s = stairs({ choices: CHOICES }); s.choices.set('suspects', 'calm'); await s.begin(false, 5); steps(s, 4.5); s.choices.set('suspects', 'real'); let from: any = [undefined, s.checkpoint.data, s.checkpoint]; if (later) { s.lastPlace.now = null; s.lastPlace = new LastPlace(s.store.part('place')); const p = s.goesOn(); from = [p.seed, p.from, p.past]; }
      await s.begin(false, ...from); steps(s, 9); assert.deepEqual(best(s), { 'best score suspects=calm': 9050 }, later ? 'the next visit' : 'at once'); await s.begin(false); assert.equal(s.record, 'best score');
    }
  });
  test('the last place may be a list, a number or a word; what a hand has written there counts for nothing', () => {
    for (const data of [['a', 2], 2, 'the yard', { n: 1 }]) { const a = area(), store = new Store('T', 'g1', a); new LastPlace(store.part('place')).set('Lap 2', data, 7); assert.deepEqual(new LastPlace(new Store('T', 'g1', a).part('place')).now?.data, data, JSON.stringify(data)); }
    for (const v of [{ name: 'x', seed: 1 }, { name: 'x', seed: 'one', data: {} }, { name: '', seed: 1, data: {} }, { seed: 1, data: {} }]) assert.equal(new LastPlace(new Store('T', 'g1', area({ 'gecam:g1:place': { v: 2, ...v } })).part('place')).now, null);
  });
  test('a build that names the place it goes on from, and then breaks, is not offered again; one that goes is', async () => {
    const at = (s: any): string | undefined => new LastPlace(s.store.part('place')).now?.name, s = stairs({ build(w: any) { if (w.from) { w.checkpoint('the stairs', w.from); if (w.from.n === 4) throw new Error('broken'); } w.player.walk({ at: [0, 0] }); return { score: 0 }; }, update() {} });
    for (const n of [4, 5]) { s.lastPlace.set('the stairs', { n }, 1); const p = s.goesOn(); try { await s.begin(false, p.seed, p.from, p.past); } catch { s.lastPlace.fails(); } if (n === 4) assert.equal(at(s), undefined, 'it breaks at every visit'); else { steps(s, 1.2); assert.equal(at(s), 'the stairs'); } }
    for (const n of [4, 5]) { const past = { name: 'the stairs', data: { n }, marked: false, choices: '' }; try { await s.begin(false, 1, { n }, past); assert.equal(at(s), undefined, 'not before it goes'); steps(s, 1.2); } catch { s.lastPlace.fails(); } assert.equal(at(s), n === 4 ? undefined : 'the stairs', 'the same from the pause menu'); }
  });
  test('whoever closes the page while his place is being built has not lost it; one that could not be built, or took the page along, is not offered again', () => {
    const a = area(), at = () => new LastPlace(new Store('T', 'g1', a).part('place')); at().set('the stairs', { n: 1 }, 7); const down = at(); down.try(); assert.equal(at().now, null, 'the page has gone down');
    at().set('the stairs', { n: 1 }, 7); const p = at(); p.try(); p.away(true); assert.equal(at().now?.name, 'the stairs', 'closed'); p.away(false); assert.equal(at().now, null, 'only put away: still trying'); p.works(); assert.equal(at().now?.name, 'the stairs', 'it goes');
    const q = at(); q.try(); q.fails(); q.away(true); assert.equal(at().now, null, 'it could not be built');
  });
});

describe('what a game adds to the dev mode', () => {
  before(load);
  const dev = { places: { 'The far bridge': { strip: 3 }, 'The end': 7 }, toggles: { paths: 'Paths they walk', nights: 'Always night' } }, of = (spec: object = {}): any => { const { s } = sessionOf({ dev, tune: { far: [24, 8, 60, 'Metres it walks'] }, build(g: any) { g.player.walk({ at: [0, 0] }); return { early: g.dev.paths }; }, challenges: { race: { kind: 'short', verb: 'reach', goal: 'Reach the bridge', label: 'metres', target: 5, watch: (g: any) => { g.saved.set('n', 1); return -g.player.position.z; } } }, ...spec }) as any; s.wantsClip = false; s.screens = { show() {}, frame() {}, loading() {}, scene: () => ({}) }; return s; };
  test('places nobody has come to yet, first in the list and in no world in particular; one that is reached meanwhile takes its own', async () => {
    const s = of({ build(g: any) { g.player.walk({ at: [0, 0] }); if (!g.from) g.after(4, () => g.checkpoint('The far bridge', { strip: 2 })); return {}; } }); assert.deepEqual([...s.dev.places], [['The far bridge', { data: { strip: 3 } }], ['The end', { data: 7 }]]); await s.begin(false, 5); steps(s, 4.5); assert.deepEqual([...s.dev.places.keys()], ['The end', 'The far bridge']); assert.deepEqual(s.dev.places.get('The far bridge'), { data: { strip: 2 }, seed: 5 });
    const p = s.dev.places.get('The end'); await s.begin(false, p.seed, p.data, { marked: true, choices: '' }); assert.deepEqual([s.run.from, s.run.seed, s.dev.marked], [7, 5, true]);
  });
  test('switches that the game reads by their word: off for everybody else, in challenges and on the title; what is kept, and what a tester hands over, know of them', async () => {
    const s = of(); await s.begin(false, 5); assert.deepEqual({ ...s.run.dev }, { paths: false, nights: false }); assert.deepEqual(s.dev.toggles[1], { id: 'nights', label: 'Always night', on: false }); s.dev.flip('paths', true); assert.deepEqual([s.run.dev.paths, s.run.dev.nights, s.dev.marked, s.saved.locked], [true, false, true, true]); assert.match(report(s), /paths they walk on\n.* --tune paths=on$/);
    await s.begin(false, 5); assert.deepEqual([s.state.early, s.dev.marked], [true, true]); await s.begin(true, 5); assert.equal(s.run.dev.paths, false, 'the title shows the game as it is'); s.dev.flip('paths', false); await s.begin(false, 5); assert.deepEqual([s.run.dev.paths, s.dev.marked], [false, false]);
    s.dev.from({ nights: 'on', far: '30' }); assert.deepEqual([s.run.dev.nights, s.run.tune.far], [true, 30]); s.dev.from({ nights: '0' }); assert.equal(s.run.dev.nights, false); assert.throws(() => s.dev.from({ paths: 'maybe' }), /it is a switch: --tune paths=on/); assert.throws(() => s.run.dev.path, /did you mean "paths"/); assert.throws(() => { s.run.dev.paths = true; }, /cannot be set from the game/);
  });
  test('a challenge for one run, as friends get it and with nothing kept of it; then the game goes on as ever', async () => {
    const s = of(); await s.begin(true); s.dev.flip('paths', true); s.dev.tries('race'); await s.begin(false); assert.deepEqual([s.run.challenge, s.run.dev.paths, s.trial?.target], ['race', false, 5]); steps(s, 0.5); assert.equal(s.saved.get('n', 0), 0); await s.begin(false); assert.deepEqual([s.run.challenge, s.trial], [null, null]);
  });
  test('a challenge is played alone, whoever sat there before, and from a place in it nobody goes on into the game', async () => {
    const s = of({ together: 'split-screen co-op 2', build(g: any) { g.player.walk({ at: [0, 0] }); g.checkpoint('The roof', { level: 8 }); return {}; } }); s.sit('split-screen co-op', { count: 2 }); await s.begin(false, 5); assert.deepEqual([s.run.seats.length, s.checkpoint?.name], [2, 'The roof']); s.dev.tries('race'); await s.begin(false); assert.deepEqual([s.run.challenge, s.run.seats.length], ['race', 1]); assert.ok(s.run.input === s.input && s.checkpoint === null); assert.equal(s.dev.places.get('The roof').data.level, 8, 'a tester may still go there');
    await s.begin(false, undefined, { level: 9 }); assert.deepEqual([s.run.challenge, s.dev.marked, s.saved.locked], [null, true, true], 'nor by a row of its own');
  });
  test('a switch may be called like a slider, of the game or of the engine: what a tester hands over says which is meant', () => {
    const made = (o: object) => new Dev({ title: 'T', ...o } as any, new Store('T', 'g1', memory()).part('dev')), again = (o: object, d: Dev): string => { const e = made(o); e.from(Object.fromEntries(d.flags.split(',').map((x) => x.split('=') as [string, string]))); return e.flags; }, toggles = { health: 'Health over their heads' }, both = { tune: { health: [1, 0, 9, 'How strong they are'] }, dev: { toggles } };
    const a = made({ dev: { toggles } }); a.from({ '.health': '200', health: 'on' }); assert.equal(a.flags, '.health=200,health=on'); assert.equal(again({ dev: { toggles } }, a), a.flags); const b = made(both); b.flip('health', true); assert.equal(again(both, b), 'health=on'); const c = made(both); c.from({ health: '4' }); assert.equal(again(both, c), 'health=4');
  });
  test('and what is no place or no switch is said at once', () => {
    for (const bad of [{ places: { '': {} } }, { places: { 'A name that no button has room for': {} } }, { places: { a: null } }, { places: { a: { who: new Map() } } }, { toggles: { 'my paths': 'x' } }, { toggles: { paths: 'More words than there is room for in it' } }, { toggles: { paths: true } }, { place: {} }]) assert.throws(() => game({ title: 'T', controls: 'walk', autopilot() {}, build: () => ({}), dev: bad } as any), /game: dev[^]*Fix: /, JSON.stringify(bad));
  });
});

describe('the dev mode puts back what it has moved', () => {
  const man = (o: object = {}, more: object = {}): any => ({ started: true, harm: 1, health: 100, o: { speed: 1.75, run: 4.6, stamina: 14, health: 100, ...o }, torch: { drain: 0 }, vehicle: null, ...more });
  const run = (players: any[]): any => { const said: string[] = [], r: any = { demo: false, round: null, challenge: null, seed: 3, time: 12, from: null, seats: players.map((_, i) => ({ n: i + 1 })), present: players, made: new Map<string, any>([['player', players[0]]]), said, log: (...w: unknown[]) => void said.push(w.join(' ')) }; return r; };
  const at = (r: any, a = memory(), spec: any = { title: 'T' }): Dev => { const d = new Dev(spec, new Store('T', 'g1', a).part('dev')); d.begin(r); d.built(); return d; };
  test('to each player his own', () => { const hunter = man(), beast = man({ speed: 3.4, health: 900 }, { health: 450 }), d = at(run([hunter, beast])); d.turn('.pace', 2.5); d.turn('.health', 200); assert.deepEqual([hunter.o.speed, beast.o.speed, beast.health], [2.5, 2.5, 100]); d.back(); assert.deepEqual([hunter.o.speed, beast.o.speed, hunter.o.health, beast.o.health, beast.health], [1.75, 3.4, 100, 900, 450]); });
  test('to each car he has sat in its own, also while he stands beside it', () => {
    const p = man({}, { vehicle: { fragile: 1 } }), first = p.vehicle, second = { fragile: 0.25 }, d = at(run([p])); d.turn('.car', 5); p.vehicle = second; d.step(); assert.deepEqual([first.fragile, second.fragile], [0.2, 0.2]); p.vehicle = null; d.step(); d.back(); assert.deepEqual([first.fragile, second.fragile, d.changed], [1, 0.25, false]);
  });
  test('where a game has more than is usual, the slider, the next visit and the command line agree on it', () => {
    const a = memory(), giant = () => run([man({ health: 1000 }, { health: 1000 })]), d = at(giant(), a), k = d.knobs.find((x) => x.id === '.health')!; assert.deepEqual([k.min, k.max], [10, 1000]); d.turn('.health', 800); assert.equal(d.flags, 'health=800'); assert.equal(at(giant(), a).words, 'health 800 (1000)', 'the next visit');
    const by = (v: string, r = giant()) => { const e = new Dev({ title: 'T' } as any, new Store('T', 'g1', memory()).part('dev')); e.from({ health: v }); e.begin(r); e.built(); return { e, r }; }; assert.equal(by('800').r.present[0].o.health, 800); const { e, r } = by('800', run([man()])); assert.equal(r.present[0].o.health, 500, 'a game that has 100 goes to 500'); assert.equal(e.flags, 'health=500'); assert.match(r.said.join(), /health goes from 10 to 500 here, and is 500 now/); assert.throws(() => by('1e9'), /is "1e9"/);
  });
  test('what a tester hands over names the answers he plays with, and the command begins the same game', () => {
    const spec: any = { title: 'T', tune: { health: [3, 1, 5, 'Hearts'] }, choices: { suspects: ['The people inside', { calm: 'Calm', real: 'As they come', hard: 'On edge' }, 'real'], help: ['Help', { off: 'Off', on: 'On' }, 'off', { live: true }] } }, store = new Store('T', 'g1', memory()), choices = new Choices(spec, store.part('choices')), r = run([man()]); choices.set('suspects', 'hard'); choices.begin(r); const d = at(r, memory(), spec), s: any = { spec, run: r, dev: d, choices, assets: { source: {} } };
    assert.match(report(s), /: suspects hard \(real\)\n.* --seed 3 --choose suspects=hard$/); choices.set('help', 'on'); choices.set('suspects', 'calm'); d.turn('.health', 200); d.turn('health', 2); const text = report(s); assert.match(text, /suspects hard \(real\), help on \(off\), /, 'the run goes by what it began with'); assert.match(text, /--choose suspects=hard,help=on --tune \.health=200,health=2$/, 'the engine has a health and the game has one: the dot says whose');
    const e = new Dev(spec, new Store('T', 'g1', memory()).part('dev')); e.from({ '.health': '200', health: '2' }); assert.equal(e.flags, d.flags); choices.back(); choices.begin(r); d.back(); assert.match(report(s), /: nothing is changed\n.* --seed 3$/);
  });
});

describe('small windows, bumps and microphones', () => {
  test('a window lower than any phone, the half of a divided screen: everything is there, inside, and smaller', () => {
    for (const [w, h] of [[360, 180], [640, 150], [180, 700], [120, 90], [1, 1], [0, 0], [0, 640]] as const) for (const n of [1, 6]) for (const aspect of [undefined, 4 / 3]) {
      const l = touchLayout(w, h, undefined, n, aspect), at = `${w}x${h}, ${n} buttons`; assert.equal(l.buttons.length, n); for (const s of [l.stick, ...l.buttons, ...l.corner]) { assert.ok(s.r >= 0 && [s.x, s.y, s.r].every(Number.isFinite), at); if (w && h) assert.ok(s.x - s.r > -0.5 && s.x + s.r < w + 0.5 && s.y - s.r > -0.5 && s.y + s.r < h + 0.5, `${at}: ${JSON.stringify(s)}`); }
    }
    assert.throws(() => touchLayout(NaN, 300), /Screen width/); assert.deepEqual(touchLayout(844, 390, undefined, 3).buttons.length, 3);
  });
  test('a long bump dies away when a menu opens, and what the menu makes felt is whole', () => {
    const { input, pad, frame } = rig({ actions: actionsFor('shooter') as any }), felt = () => pad.rumbles.at(-1)?.strongMagnitude ?? 0; pad.press('cross'); frame(); input.rumble({ strong: 1, weak: 1, seconds: 5 }); frame(30); assert.ok(felt() > 0.5); input.pushUi(); frame(20); const n = pad.rumbles.length; frame(60); assert.equal(pad.rumbles.length, n, 'nothing more is sent under the menu');
    const m = new RumbleMixer(), level = () => m.mix(1 / 60).strong, ahead = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) m.mix(1 / 60); }; m.pulse({ strong: 1, seconds: 5 }); ahead(1); assert.ok(level() > 0.9); m.ebb(); ahead(0.25); assert.equal(level(), 0); m.pulse({ strong: 0.7, seconds: 0.15 }); assert.ok(Math.abs(level() - 0.7) < 1e-9);
  });
  test('no microphone there: it is asked for once, and again when 52in1 or the player changes something, or after half a minute', async () => {
    await onHub({ mic: true }, async (hub) => {
      let t = 1000; const now = performance.now; performance.now = () => t; g.AudioContext ??= class {}; let asked = 0; (hub as any).openMicrophone = async () => { asked++; return null; }; const settle = () => new Promise((r) => setImmediate(r)), mic = new Mic();
      try {
        const steps = async (n: number) => { for (let i = 0; i < n; i++) { t += 16; void mic.level; await settle(); } }; await steps(300); assert.equal(asked, 1); hub.turn({ mic: true }); await steps(10); assert.equal(asked, 2, 'something was changed on 52in1'); mic.chosen = false; await steps(5); mic.chosen = true; await steps(5); assert.equal(asked, 3, 'the player has switched it on');
        t += 31000; await steps(5); assert.equal(asked, 4, 'half a minute later');
        (hub as any).openMicrophone = async () => { asked++; queueMicrotask(() => hub.turn({ mic: true })); return null; }; t += 31000; await steps(313); assert.ok(asked <= 10, `a 52in1 that tells of its own answer is asked ${asked - 4} times in five seconds`);
      } finally { performance.now = now; }
    });
  });
});

test('the microphone: never behind the title, shut at once when nobody plays, and let go when nothing can listen', async () => {
  await onHub({ mic: true }, async (hub) => {
    const was = [performance.now, g.AudioContext]; let t = 2000, stopped = 0, opened = 0, room = true; performance.now = () => t; const settle = () => new Promise((r) => setImmediate(r)); (hub as any).openMicrophone = async () => { opened++; return { getTracks: () => [{ stop() { stopped++; } }] }; };
    g.AudioContext = class { state = 'running'; constructor() { if (!room) throw new Error('no more of them'); } createAnalyser() { return { getFloatTimeDomainData() {} }; } createMediaStreamSource() { return { connect() {} }; } async close() {} };
    try {
      const mic = new Mic(); mic.chosen = true; mic.wanted = true; hub.turn({ mic: true }); await settle(); assert.equal(opened, 0, 'the demo has asked for it, two seconds after the page was opened');
      void mic.level; await settle(); assert.deepEqual([opened, mic.on], [1, true]); mic.rest(); assert.deepEqual([stopped, mic.on], [1, false], 'a pause'); for (let i = 0; i < 3; i++) { t += 100; assert.equal(mic.level, 0); await settle(); } assert.deepEqual([opened, mic.on], [1, false], 'a gauge has asked for it in the picture behind the menu');
      mic.rest(false); await settle(); assert.equal(opened, 1, 'nobody has asked yet'); void mic.level; mic.rest(); await settle(); assert.deepEqual([opened, stopped, mic.on], [2, 2, false], 'a pause while it was being opened'); mic.rest(false);
      room = false; void mic.level; await settle(); assert.deepEqual([opened, stopped, mic.on], [3, 3, false], 'nothing here can listen'); for (let i = 0; i < 60; i++) { t += 16; void mic.level; await settle(); } assert.equal(opened, 3, 'nor is it asked for again at once');
      room = true; t += 40000; const { GameScreens } = await import('../engine/src/ui/screens.ts'), { mic: his } = await import('../engine/src/ui/mic.ts'); void his.level; await settle(); assert.ok(his.on); (GameScreens.prototype as any).done.call({ phase: 'over' }); assert.ok(!his.on, 'the round is over'); his.chosen = false;
    } finally { performance.now = was[0]; g.AudioContext = was[1]; }
  });
});
test('a folder that was copied for a new game has the id of the old one with it: building says so, for either of them', async () => {
  const { identityOf } = await import('../tools/lib/identity.mjs' as string), all = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-ids-')), dir = (n: string, id?: string): string => { const d = path.join(all, n); fs.mkdirSync(d); if (id !== undefined) fs.writeFileSync(path.join(d, 'id'), id); return d; };
  const a = dir('warrant', 'mzk8huia82\n'), other = dir('kestrel', '6z6th5v7mh\n'); fs.writeFileSync(path.join(all, 'README.md'), ''); dir('none'); assert.equal(identityOf(a), 'mzk8huia82'); const b = dir('raid', 'mzk8huia82');
  for (const d of [a, b]) assert.throws(() => identityOf(d), (e: any) => /warrant/.test(e.message) && /raid/.test(e.message) && /same id, "mzk8huia82"/.test(e.message) && /delete .*id/.test(e.message)); assert.equal(identityOf(other), '6z6th5v7mh'); fs.unlinkSync(path.join(b, 'id')); const id = identityOf(b); assert.match(id, /^[a-z2-9]{10}$/); assert.notEqual(id, 'mzk8huia82'); assert.equal(identityOf(b), id); assert.equal(identityOf(a), 'mzk8huia82');
  for (const n of ['warrant', 'kestrel', 'raid']) fs.unlinkSync(path.join(all, n, 'id')); fs.unlinkSync(path.join(all, 'README.md')); for (const n of ['warrant', 'kestrel', 'raid', 'none']) fs.rmdirSync(path.join(all, n)); fs.rmdirSync(all);
});
