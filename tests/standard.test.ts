// The comfort features of every game, as far as they need no browser: what is kept between visits, 52in1's settings, the controller through 52in1, volumes, the dev mode's values.
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { Saved } from '../engine/src/core/saved.ts';
import { Settings } from '../engine/src/core/settings.ts';
import { type Area, Kept, memory, Store } from '../engine/src/core/store.ts';
import { Gyro } from '../engine/src/input/gyro.ts';
import { createInput } from '../engine/src/input/input.ts';
import { presets } from '../engine/src/input/presets.ts';

/** A browser's storage with these texts in it, and what it holds. */
const holding = (texts: Record<string, string> = {}): Area & { all: Map<string, string> } => { const all = new Map(Object.entries(texts)); return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }; };
const inputWith = (kept: Kept, env: object = {}) => createInput({ actions: presets.shooter(), kept, env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false, ...env } });

describe('what is kept in the browser', () => {
  /** Whatever may lie there instead of what was kept: half a file, another program's words, a hand that wrote into it. */
  const BROKEN: Record<string, string> = {
    'nothing but null': 'null', 'a list': '[1,2]', 'a word': '"abc"', 'a number': '7', 'yes': 'true', 'half a file': '{"settings":{"rumble":0.', 'no text at all': '', 'not JSON': '<html>', 'an object of nonsense': '{"v":2,"shake":{"a":1},"volume":[],"settings":[],"bindings":7,"values":"x"}',
    'numbers far out of range': '{"v":2,"shake":-4,"volume":3,"brightness":1e9,"settings":{"rumble":9,"glyphs":"nintendo","deadZone":-1},"bindings":{"fire":5,"jump":{"pad":"no such button","keys":"zzz"}},"values":null}',
    'words for numbers': '{"v":"two","shake":"loud","volume":"loud","subtitles":"no","settings":{"rumble":"much","toggles":{"nope":true}},"bindings":{"fire":"R1"},"values":[1]}',
  };
  test('eleven kinds of broken storage: everything starts as on a first visit, and works', () => {
    const fresh = new Settings(new Kept(null, '')).value, first = inputWith(new Kept(null, '')).settings;
    for (const [what, text] of Object.entries(BROKEN)) for (const old of [false, true]) {
      const area = holding(old ? { 'gecam:T': text, 'gecam-saved:T': text, 'gecam-input:T': text } : { 'gecam:g1:prefs': text, 'gecam:g1:saved': text, 'gecam:g1:input': text }), store = new Store('T', 'g1', area), name = `${what}${old ? ', from an older version' : ''}`;
      const settings = new Settings(store.part('prefs')), saved = new Saved(store.part('saved')), input = inputWith(store.part('input'));
      assert.deepEqual(settings.value, fresh, name); assert.deepEqual(input.settings, first, name); assert.deepEqual(input.controls('fire', 'pad'), ['R2'], name); assert.equal(saved.get('best', 7), 7, name);
      // From here on it is a storage like any other.
      settings.set('volume', 0.4); saved.set('best', 12); input.set({ rumble: 0.3 }); const again = new Store('T', 'g1', area);
      assert.equal(new Settings(again.part('prefs')).value.volume, 0.4, name); assert.equal(new Saved(again.part('saved')).get('best', 7), 12, name); assert.equal(inputWith(again.part('input')).settings.rumble, 0.3, name); assert.equal(store.refused, false, name);
    }
  });
  test('what is no kept value at all is put aside, not thrown away', () => {
    const area = holding({ 'gecam:g1:prefs': '{"volume":0.' }); void new Settings(new Store('T', 'g1', area).part('prefs')).set('shake', 0.5);
    assert.equal(area.all.get('gecam:g1:prefs:broken'), '{"volume":0.'); assert.equal(JSON.parse(area.all.get('gecam:g1:prefs')!).shake, 0.5);
  });
  test('one field that does not fit takes no other one with it', () => {
    const area = holding({ 'gecam:g1:prefs': '{"v":2,"shake":0.2,"volume":"loud","colour":"red"}', 'gecam:g1:input': '{"v":2,"settings":{"rumble":0.5,"deadZone":9},"bindings":{"fire":{"pad":"nose","keys":null},"reload":{"pad":"triangle","keys":"Z"},"nextWeapon":{"pad":"square","keys":"WheelDown"},"interact":{"pad":"L1","keys":"F"},"gadget":{"pad":"left","keys":"X"},"lean":null}}' }), store = new Store('T', 'g1', area);
    const { value } = new Settings(store.part('prefs')), input = inputWith(store.part('input')); assert.deepEqual([value.shake, value.volume, 'colour' in value], [0.2, 0.9, false]); assert.equal(input.settings.rumble, 0.5); assert.equal(input.settings.deadZone, 0.12);
    assert.deepEqual(input.controls('fire', 'pad'), ['R2'], 'a button that is none stays what it was');
  });
  test('two games with one title do not share anything, a new build of a game finds its things again', () => {
    const area = holding(), a = new Saved(new Store('THE HOLLOW', 'aaaaaaaaaa', area).part('saved')), b = new Saved(new Store('THE HOLLOW', 'bbbbbbbbbb', area).part('saved'));
    a.set('tapes', 3); assert.equal(b.get('tapes', 0), 0); b.set('tapes', 5); assert.equal(new Saved(new Store('ANOTHER TITLE', 'aaaaaaaaaa', area).part('saved')).get('tapes', 0), 3);
    assert.deepEqual([...area.all.keys()].sort(), ['gecam:aaaaaaaaaa:saved', 'gecam:bbbbbbbbbb:saved'], 'everything lies under a name of its own');
  });
  test('what was kept before games had a name of their own is taken over once', () => {
    const area = holding({ 'gecam:TAPE 4': '{"shake":0.3,"volume":0.5,"subtitles":false,"brightness":1.2}', 'gecam-saved:TAPE 4': '{"best score":90,"v":"a word of the game"}', 'gecam-input:TAPE 4': '{"settings":{"rumble":0.2},"bindings":{"fire":{"pad":"R1","keys":["MouseLeft"]},"grenade":{"pad":"R2","keys":["KeyG"]}}}' });
    const open = () => { const s = new Store('TAPE 4', 'k3f9k3f9k3', area); return { prefs: new Settings(s.part('prefs')), saved: new Saved(s.part('saved')), input: inputWith(s.part('input')) }; }; const once = open();
    assert.equal(once.prefs.value.shake, 0.3); assert.equal(once.saved.get('best score', 0), 90); assert.equal(once.saved.get('v', ''), 'a word of the game'); assert.equal(once.input.settings.rumble, 0.2); assert.deepEqual(once.input.controls('fire', 'pad'), ['R1']);
    once.prefs.set('shake', 0.9); area.setItem('gecam:TAPE 4', '{"shake":0}'); assert.equal(open().prefs.value.shake, 0.9, 'from then on only the new place counts');
  });
  test('a browser that keeps nothing: the game plays, and says so once somebody looks', () => {
    const full: Area = { getItem: () => null, setItem() { throw new DOMException('full', 'QuotaExceededError'); } }, shut: Area = { getItem() { throw new DOMException('no', 'SecurityError'); }, setItem() { throw new DOMException('no', 'SecurityError'); } };
    for (const area of [full, shut, null]) { const store = new Store('T', 'g1', area), s = new Settings(store.part('prefs')), v = new Saved(store.part('saved')), i = inputWith(store.part('input')); s.set('volume', 0.1); v.set('x', 1); i.set({ rumble: 0 }); assert.deepEqual([s.value.volume, v.get('x', 0), i.settings.rumble, store.refused], [0.1, 1, 0, true]); }
    assert.equal(new Store('T', 'g1', memory()).refused, false);
  });
  test('a value of another kind than the game asks for is none: another version of it may have kept that', () => {
    const v = new Saved(new Kept(memory(), 'k')); v.set('n', 5); v.set('list', [1]); v.set('o', { a: 1 }); v.set('none', null);
    assert.deepEqual([v.get('n', 0), v.get('n', 'five'), v.get('n', null), v.get('list', [] as number[]), v.get('list', { a: 0 }), v.get('o', { a: 0 }), v.get('o', [] as number[]), v.get('none', 3), v.get('none', null)], [5, 'five', 5, [1], { a: 0 }, { a: 1 }, [], 3, null]);
  });
});

describe('aiming with the hands', () => {
  /** Turns that sensors report, seconds by seconds: how far the view goes, in degrees, against how far the hands went. */
  const view = (hertz: number, parts: [seconds: number, from: number, to: number][], drift = 0) => { const g = new Gyro(); let went = 0, hands = 0, n = 0; for (const [s, a, b] of parts) for (let i = 0; i < s * hertz; i++) { const w = a + ((b - a) * i) / (s * hertz), shiver = 0.25 * Math.sin(n * 1.7) * Math.sin(n++ * 0.31); hands += w / hertz; went += (g.step([0.1, w + drift + shiver, -0.1], [0, 1, 0], 1 / hertz).yaw * 180) / Math.PI; } return { went, hands }; };
  test('a slow turn arrives, however slowly one aims; a controller at rest moves nothing', () => {
    for (const hertz of [60, 250]) {
      for (const drift of [0, 0.3, -0.5, 0.9]) { const { went } = view(hertz, [[90, 0, 0]], drift); assert.ok(Math.abs(went) < 0.05, `${drift} a second of drift at ${hertz} Hz: the view crept ${went.toFixed(2)} degrees`); }
      for (const speed of [2.6, 4, 9]) { const { went, hands } = view(hertz, [[3, 0, 0], [20, speed, speed]], 0.3); assert.ok(went > hands * 0.9 && went < hands * 1.12, `20 s at ${speed} degrees a second, ${hertz} Hz: ${went.toFixed(1)} of ${hands.toFixed(1)} degrees`); }
      const { went, hands } = view(hertz, [[2, 0, 0], [3, 0, 1.4], [3, 1.4, 2.8], [3, 2.8, 4.2], [12, 4.2, 4.2]]); assert.ok(went > hands * 0.8, `a turn that eases in, ${hertz} Hz: ${went.toFixed(1)} of ${hands.toFixed(1)} degrees`); // the rule before this one learned every step of it as drift
      const calm = view(hertz, [[20, 1.4, 1.4]]).went, after = view(hertz, [[20, 1.4, 1.4], [30, 0, 0]]).went; assert.ok(Math.abs(after - calm) < 0.05, `laid down after a slow pan it creeps ${(after - calm).toFixed(2)} degrees`);
    }
  });
  test('tipped back on the lap a turn to the left is still one to the left', () => {
    const lean = (deg: number) => { const g = new Gyro(), a = (deg * Math.PI) / 180, up = [0, Math.cos(a), Math.sin(a)]; for (let i = 0; i < 300; i++) g.step([0, 0, 0], up, 1 / 100); let yaw = 0; for (let i = 0; i < 100; i++) yaw += g.step([0, 40 * Math.cos(a), 40 * Math.sin(a)], up, 1 / 100).yaw; return (yaw * 180) / Math.PI; };
    for (const deg of [0, 30, 60]) assert.ok(Math.abs(lean(deg) - 40) < 1, `${deg} degrees: ${lean(deg)}`);
  });
});
