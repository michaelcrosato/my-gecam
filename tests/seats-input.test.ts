// What each of several players has in his hands: a controller of his own, the keyboard with the mouse, or one side of a keyboard for two.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FakeKeys, FakePad } from '../engine/src/input/fake.ts';
import { createInput, type InputEnv } from '../engine/src/input/input.ts';
import { controlsOf, compileActions } from '../engine/src/input/actions.ts';
import { actionsFor } from '../engine/src/input/sets.ts';
import { halfOf, inputFor, sharesKeys } from '../engine/src/input/share.ts';
import { say } from '../engine/src/input/prompts.ts';
import { tokensOf } from '../engine/src/ui/told.ts';
import { MemoryStorage } from './helpers/input.ts';

/** A page with controllers and a keyboard, and any number of players at it. */
function desk(pads: (FakePad | null)[] = [], coarse = false) {
  const window = new EventTarget(), storage = new MemoryStorage(), env: InputEnv = { window, document: null, hid: undefined, getGamepads: () => pads, storage, vibrate: () => true, layoutMap: () => undefined, coarse }, all: any[] = [];
  return { env, storage, pads, keys: new FakeKeys(window), sit(controls: any, device: any, more: any = {}) { const i = inputFor({ controls, actions: more.actions }, device, { env, ...more }) as any; all.push(i); i.update(1 / 60); return i; }, frame(n = 1) { for (let k = 0; k < n; k++) for (const i of all) i.update(1 / 60); } };
}

describe('controllers', () => {
  test('each hears his own and no other, and it shakes in the hands of the right one', () => {
    const d = desk([new FakePad({ index: 0 }), new FakePad({ index: 1 })]), a = d.sit('shooter', { kind: 'pad', pad: 0 }), b = d.sit('shooter', { kind: 'pad', pad: 1 });
    d.pads[1]!.stick('left', 0, 1); d.pads[1]!.press('cross'); d.keys.down('W'); d.keys.down('Space'); d.frame(); assert.equal(a.vector('move').y, 0); assert.equal(b.vector('move').y > 0.9, true); assert.equal(a.pressed('jump'), false); assert.equal(b.pressed('jump'), true);
    b.rumble({ strong: 1, weak: 0, seconds: 0.2 }); d.frame(3); assert.ok(d.pads[1]!.rumbles.length > 0); assert.equal(d.pads[0]!.rumbles.length, 0);
  });
  test('prompts show buttons before he has touched one', () => { const d = desk([new FakePad({ index: 0 })]); assert.equal(d.sit('walk', { kind: 'pad', pad: 0 }).device, 'pad'); assert.equal(d.sit('walk', { kind: 'keys' }).device, 'kbm'); });
  test('unplugged, it asks for a pause; another one may take its place', () => {
    const d = desk([new FakePad({ index: 0 }), new FakePad({ index: 1 }), new FakePad({ index: 2 })]), device = { kind: 'pad' as const, pad: 1 }, b = d.sit('drive', device), a = d.sit('drive', { kind: 'pad', pad: 0 }); d.pads[1]!.press('cross'); d.frame(2); d.pads[1]!.connected = false; d.frame();
    assert.equal(b.pressed('pause'), true); assert.equal(b.pauseReason, 'controller'); assert.equal(a.pressed('pause'), false); (device as { pad: number }).pad = 2; d.pads[2]!.set('R2', 1); d.frame(2); assert.ok(b.value('throttle') > 0.9);
  });
});

describe('one keyboard for two', () => {
  test('is offered where nobody needs the mouse', () => { assert.equal(sharesKeys('drive', false), true); assert.equal(sharesKeys('walk', true), true); assert.equal(sharesKeys('walk', false), false); assert.equal(sharesKeys('shooter', true), false); assert.equal(sharesKeys(['walk', 'drive'], true), true); assert.equal(sharesKeys('fly', true), false); });
  test('WASD steers one car and the arrows the other', () => {
    const d = desk(), a = d.sit('drive', { kind: 'keys', part: 'left' }), b = d.sit('drive', { kind: 'keys', part: 'right' }); d.keys.down('W'); d.keys.down('Left'); d.frame(30); assert.ok(a.value('throttle') > 0.9 && b.value('throttle') === 0); assert.ok(b.value('steer') < -0.9 && a.value('steer') === 0);
    d.keys.down('ShiftRight'); d.frame(); assert.equal(b.held('handbrake'), true); assert.equal(a.held('handbrake'), false); d.keys.down('Space'); d.frame(); assert.equal(a.held('handbrake'), true);
  });
  test('what a game has taken from the keyboard is on neither half of it, and its key is free for something else', () => {
    const own = { shout: { type: 'button', pad: 'R1', keys: 'R' }, joke: { type: 'button', pad: 'L1', keys: 'Q' }, jump: { type: 'button', pad: null, keys: null }, crouch: { type: 'button', pad: null, keys: null }, light: { type: 'button', pad: null, keys: null } } as any, all = actionsFor('walk', own), keys = (part: 'left' | 'right', n: string): string[] => compileActions(n, halfOf(all, part)[n]!).flatMap((a) => controlsOf(a).keys);
    for (const part of ['left', 'right'] as const) for (const n of ['jump', 'crouch', 'light']) assert.deepEqual(keys(part, n), [], `${n} on the ${part}`); assert.deepEqual([keys('left', 'shout'), keys('left', 'joke'), keys('right', 'shout'), keys('right', 'joke'), keys('right', 'run'), keys('right', 'interact')], [['KeyR'], ['KeyQ'], ['Period'], ['Comma'], ['ShiftRight'], ['Enter']]);
  });
  test('what is said to both names the key of each, and one they share only once', () => {
    const d = desk([new FakePad({ index: 0 }), new FakePad({ index: 1 })]), actions = { shout: { type: 'button', pad: 'R1', keys: 'R', label: 'Shout' } }, a = d.sit('walk', { kind: 'keys', part: 'left' }, { actions }), b = d.sit('walk', { kind: 'keys', part: 'right' }, { actions }), p = d.sit('walk', { kind: 'pad', pad: 0 }, { actions }), q = d.sit('walk', { kind: 'pad', pad: 1 }, { actions });
    const said = (hands: any): string => tokensOf(hands, 'Behind you! Press {shout}.').map((t) => t.bits.map((b: any) => b.word ?? `[${b.control}]`).join('')).join(' '); assert.equal(said(a), 'Behind you! Press [KeyR].'); assert.equal(said([a, b]), 'Behind you! Press [KeyR]/[Comma].'); assert.equal(said([a, p]), 'Behind you! Press [KeyR]/[R1].'); assert.equal(said([p, q]), 'Behind you! Press [R1].');
    assert.equal((say([a, b], 'Press {shout}').match(/<svg/g) ?? []).length, 2); assert.equal((say(a, 'Press {shout}').match(/<svg/g) ?? []).length, 1);
  });
  for (const controls of ['drive', 'walk', ['walk', 'drive']] as any[]) test(`no key is on both sides, and everything of ${controls} has one`, () => {
    const own = { shout: { type: 'button', pad: 'down', keys: 'H' }, aimHigh: { type: 'axis', pad: null, keys: { minus: 'J', plus: 'K' } } } as any, all = actionsFor(controls, own), keys = (part: 'left' | 'right'): [string, string[]][] => Object.entries(halfOf(all, part)).flatMap(([n, d]) => compileActions(n, d).map((a) => [a.id, controlsOf(a).keys] as [string, string[]]));
    const [left, right] = [keys('left'), keys('right')], on = new Set(left.flatMap(([, k]) => k)); for (const [n, k] of right) for (const c of k) assert.ok(!on.has(c), `${n} is on ${c}, which the other one has`);
    for (const part of ['left', 'right'] as const) { const { down } = halfOf({ down: { type: 'axis', pad: 'L2', keys: { minus: 'K' } } } as any, part) as any; assert.ok(down.keys.minus && !('plus' in down.keys), 'an axis with one end has one on half a keyboard as well'); }
    for (const list of [left, right]) for (const [n, k] of list) assert.ok(k.length || /^(look|zoom|glance)/.test(n), `${n} has no key`); for (const part of ['left', 'right'] as const) assert.doesNotThrow(() => createInput({ actions: halfOf(all, part), env: desk().env }));
  });
});

describe('settings', () => {
  test('come from the ones this browser keeps, follow the menu, and are never written from here', () => {
    const d = desk([new FakePad({ index: 0 })]); d.storage.setItem('k', JSON.stringify({ settings: { rumble: 0.5 }, bindings: { horn: { pad: 'down', keys: 'B' } } })); const menu = createInput({ actions: actionsFor('drive'), env: d.env, storageKey: 'k' }) as any, i = d.sit('drive', { kind: 'pad', pad: 0 }, { like: menu });
    assert.equal(i.settings.rumble, 0.5); d.pads[0]!.press('down'); d.frame(); assert.equal(i.pressed('horn'), true); menu.set({ rumble: 0.2 }); assert.equal(i.settings.rumble, 0.2); const kept = d.storage.getItem('k'); i.set({ rumble: 1 }); assert.equal(d.storage.getItem('k'), kept); i.dispose(); menu.set({ rumble: 0.7 }); assert.equal(i.settings.rumble, 1);
  });
  test('a button that is changed in the pause menu is another one for everybody from then on, except on half a keyboard', async () => {
    const d = desk([new FakePad({ index: 0 }), new FakePad({ index: 1 })]), menu = createInput({ actions: actionsFor('drive'), env: d.env, storageKey: 'k', controls: ['drive'] }) as any, more = { like: menu }, one = d.sit('drive', { kind: 'keys', part: 'all' }, more), two = d.sit('drive', { kind: 'pad', pad: 1 }, more), left = d.sit('drive', { kind: 'keys', part: 'left' }, more), all = [menu, one, two, left], words: string[] = [];
    const frame = (n = 1) => { for (let k = 0; k < n; k++) { menu.update(1 / 60); d.frame(); } }, change = async (name: string, on: 'pad' | 'keys', down: () => void, up: () => void) => { for (const i of all) i.pushUi(); const done = menu.rebind(name, on); frame(); down(); frame(2); up(); frame(2); const r = await done; for (const i of all) i.popUi(); return r.status; };
    two.on('bindings', () => words.push('two')); left.on('bindings', () => words.push('left')); const his = left.controls('horn', 'keys'), was = one.controls('headlights', 'keys'); assert.equal(await change('horn', 'keys', () => d.keys.down('J'), () => d.keys.up('J')), 'bound'); assert.match(await change('horn', 'pad', () => d.pads[0]!.press('up'), () => d.pads[0]!.release('up')), /bound|swapped/);
    assert.deepEqual([one.controls('horn', 'keys')[0], two.controls('horn', 'pad')[0]], ['KeyJ', 'up']); assert.deepEqual(one.controls('headlights', 'keys'), was, 'the others stay'); assert.deepEqual(words, ['two', 'two'], 'and what is written on the screen is written anew'); assert.deepEqual(left.controls('horn', 'keys'), his);
    d.keys.down('J'); d.pads[1]!.press('up'); frame(); assert.deepEqual([one.pressed('horn'), two.pressed('horn'), left.pressed('horn')], [true, true, false]); d.keys.up('J'); d.pads[1]!.release('up'); frame(2); menu.resetBindings(); assert.deepEqual([one.controls('horn', 'keys'), two.controls('horn', 'pad')], [menu.controls('horn', 'keys'), menu.controls('horn', 'pad')]); assert.notEqual(two.controls('horn', 'pad')[0], 'up');
    const heard = [...menu.listeners.values()].reduce((n: number, l: any) => n + l.size, 0); one.dispose(); two.dispose(); left.dispose(); assert.ok(heard >= 5); assert.equal([...menu.listeners.values()].reduce((n: number, l: any) => n + l.size, 0), 0, 'somebody still listens');
  });
});
