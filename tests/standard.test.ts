// The comfort features of every game, as far as they need no browser: what is kept between visits, 52in1's settings, the controller through 52in1, volumes, the dev mode's values.
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { aboutOf, USAGE } from '../engine/src/core/about.ts';
import { Dev } from '../engine/src/core/dev.ts';
import { game } from '../engine/src/core/game.ts';
import { Saved } from '../engine/src/core/saved.ts';
import { Settings } from '../engine/src/core/settings.ts';
import { type Area, Kept, memory, Store } from '../engine/src/core/store.ts';
import { TriggerEffect } from '../engine/src/input/dualsense-protocol.ts';
import { Gyro } from '../engine/src/input/gyro.ts';
import { dualSenseSettings, inputSettings } from '../engine/src/input/menu.ts';
import { createInput } from '../engine/src/input/input.ts';
import { Tally, tally } from '../engine/src/input/tally.ts';
import { presets } from '../engine/src/input/presets.ts';
import { Desk } from '../engine/src/sound/desk.ts';
import { createEngineCore } from '../engine/src/sound/engine-core.ts';
import { MACHINES } from '../engine/src/sound/machines.ts';
import { createRecorderCore } from '../engine/src/sound/recorder-core.ts';
import { createStudioCore } from '../engine/src/sound/studio-core.ts';
import { cueHeight, cueReach, Cues, DECODED, pages, PRINTED, printHeight, spreadOf } from '../engine/src/ui/cues.ts';
import { type Blocks, flashes } from './helpers/flashes.ts';
import { makeHub, type StandIn } from './helpers/hub.ts';
import { explains, rig } from './helpers/input.ts';

/** A browser's storage with these texts in it, and what it holds. */
const holding = (texts: Record<string, string> = {}): Area & { all: Map<string, string> } => { const all = new Map(Object.entries(texts)); return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }; };
const inputWith = (kept: Kept, env: object = {}) => createInput({ actions: presets.shooter(), kept, env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false, ...env } });

/** Runs this with 52in1's settings in the page, and takes them away again. */
function inHub<T>(start: Record<string, unknown>, fn: (hub: StandIn) => T): T { const g = globalThis as any, hub = (g.AIHubSettings = makeHub(start)), off = (): void => { delete g.AIHubSettings; }; let r: T; try { r = fn(hub); } catch (e) { off(); throw e; } if (r instanceof Promise) return r.finally(off) as T; off(); return r; }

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
      settings.set('volume', 0.4); saved.agree(); /* a new game over what nobody can read: tests/saves.test.ts */ saved.set('best', 12); input.set({ rumble: 0.3 }); const again = new Store('T', 'g1', area);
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

describe('volumes', () => {
  const B = 128, dB = (x: number): number => 20 * Math.log10(x + 1e-9), close = (a: number, b: number, off: number, what: string): void => assert.ok(Math.abs(a - b) <= off, `${what}: ${a.toFixed(2)}, not ${b.toFixed(2)} +- ${off}`);
  /** How strong one tone is in a recording. */
  const tone = (x: number[], hz: number): number => { let re = 0, im = 0; for (let i = 0; i < x.length; i++) { const a = (2 * Math.PI * hz * i) / 48000; re += x[i]! * Math.cos(a); im += x[i]! * Math.sin(a); } return dB((2 * Math.hypot(re, im)) / x.length); };
  /** Somebody speaks (1000 Hz) while something rattles (400 Hz), in a room, and music (2500 Hz) lies over it: what is on the tape after four seconds, with so much of each left. */
  function mix(camera: string, left: { effects: number; voices: number; music?: number }): { voice: number; rattle: number; song: number; all: number } {
    const core = createStudioCore(48000, createRecorderCore, createEngineCore), wave = (hz: number): Int16Array => Int16Array.from({ length: 32000 * 6 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 32000) * 12000), out: number[] = []; core.mail({ machine: camera, spec: { ...MACHINES[camera]!, seed: 3 } });
    [1000, 400, 2500].forEach((hz, i) => { core.mail({ buf: i, x: wave(hz), rate: 32000 }); core.mail({ start: { id: i + 1, buf: i, from: 0, to: 190000, ...(i === 0 ? { say: true } : {}), ...(i === 2 ? { over: true } : {}) } }); }); let debt = 0;
    for (let k = 0; k < 330; k++) { const f = new Float32Array(20 + 24); f[1] = 3; f[6] = f[15] = f[16] = 1; f[9] = f[10] = f[11] = 0.8; f[12] = 6; f[13] = 0.3; f[18] = 1 - left.effects; f[19] = 1 - left.voices; const m = 0.06 * (left.music ?? 1); f.set([1, 0.05, 0.05, 20000, 1, 1, 0.04, 0, 2, 0.05, 0.05, 20000, 1, 1, 0.04, 0, 3, m, m, 20000, 1, 1, 0, 0], 20); core.mail({ step: f }); debt += 800; while (debt >= B) { debt -= B; const l = new Float32Array(B), r = new Float32Array(B); core.process(l, r); if (k > 240) out.push(...l); } }
    return { voice: tone(out, 1000), rattle: tone(out, 400), song: tone(out, 2500), all: dB(Math.sqrt(out.reduce((s, v) => s + v * v, 0) / out.length)) };
  }
  test('each kind goes down by what the player took away, and the gain control turns nothing up instead', () => {
    for (const camera of ['hi8', 'vhs', 'film16']) {
      const full = mix(camera, { effects: 1, voices: 1 });
      for (const [effects, voices] of [[0.25, 0.25], [0.25, 1], [1, 0.2]] as const) { const now = mix(camera, { effects, voices }), what = `${camera}, effects ${effects}, voices ${voices}`; close(now.rattle - full.rattle, dB(effects), 1.5, `${what}: the rattling`); close(now.voice - full.voice, dB(voices), 1.5, `${what}: the voice`); close(now.song - full.song, 0, 1.5, `${what}: the music`); }
    }
  });
  test('nothing left is silence: no hiss, no hum, no motor, only what is laid over it', () => {
    for (const camera of ['hi8', 'vhs', 'film16']) { // a tape does not run evenly: one tone alone is smeared, so what should be heard is measured as a whole
      assert.ok(mix(camera, { effects: 0, voices: 0, music: 0 }).all < -110, camera); const song = mix(camera, { effects: 0, voices: 0 }); assert.ok(song.all > -42 && Math.max(song.rattle, song.voice) < song.all - 45, `${camera}, music alone: ${JSON.stringify(song)}`);
      const talk = mix(camera, { effects: 0, voices: 1, music: 0 }); assert.ok(talk.all > -30 && talk.rattle < talk.all - 40, `${camera}, voices alone, and no echo of the rest: ${JSON.stringify(talk)}`); const rest = mix(camera, { effects: 1, voices: 0, music: 0 }); assert.ok(rest.all > -30 && rest.voice < rest.all - 40, `${camera}, everything but voices: ${JSON.stringify(rest)}`);
    }
  });
  test("our sliders and 52in1's multiply; voices count among its effects; the loudest kind is turned down last", () => {
    const own = (x: number): number => x ** 1.6, end = (): number => (Desk as any).end, at = (a: number, b: number, what: string): void => close(a, b, 1e-9, what);
    Desk.turn({ volume: 0.5, music: 1, effects: 1, voices: 1 }); at(end(), own(0.5), 'by itself'); assert.deepEqual(Desk.left, { music: 1, effects: 1, voices: 1 });
    inHub({ music: 0.5, effects: 0.25 }, () => { Desk.turn({ volume: 1, music: 1, effects: 1, voices: 0.5 }); at(end(), 0.5, 'the music is the loudest'); at(Desk.left.music, 1, 'music'); at(Desk.left.effects, 0.5, 'effects'); at(Desk.left.voices, 0.5 * own(0.5), 'voices'); at(Desk.keys, 0.25, 'the menu'); });
    inHub({ music: 0, effects: 0 }, () => { Desk.turn({ volume: 1, music: 1, effects: 1, voices: 1 }); assert.deepEqual([end(), Desk.left.music, Desk.left.effects, Desk.left.voices, Desk.keys], [0, 0, 0, 0, 0]); });
    inHub({ music: 'loud', effects: 7 }, () => { Desk.turn({ volume: 1, music: 1, effects: 1, voices: 1 }); at(end(), 1, 'nonsense counts as nothing said'); }); Desk.turn({ volume: 0.9, music: 1, effects: 1, voices: 1 });
  });
});

describe('the controller through 52in1', () => {
  const ALL = { connected: true, lightbar: true, triggers: true, motion: true, touchpad: true, speaker: true }, last = (hub: StandIn, what: string, side?: string): unknown => hub.said.filter((s) => s[0] === what && (!side || s[1] === side)).at(-1)?.at(-1);
  /** Hands on a controller that 52in1 holds. */
  const held = (start: object = { dualsense: ALL }, more: object = {}) => { const hub = makeHub(start as Record<string, unknown>), r = rig({ actions: presets.shooter(), env: { hub }, ...more }); return { hub, ...r }; };
  test('every effect of ours becomes one of its three, with the same numbers once it has turned them back', () => {
    const back = (e: any) => ({ ...e, from: Math.round(e.from * 9), strength: Math.round(e.strength * 8), ...(e.to === undefined ? {} : { to: Math.round(e.to * 9) }) }), { hub, input } = held(), R = (e: any) => { input.dualsense.trigger('R2', e); const v = last(hub, 'trigger', 'right'); return v && back(v); };
    for (let from = 0; from <= 9; from++) for (let strength = 1; strength <= 8; strength++) { assert.deepEqual(R(TriggerEffect.feedback({ from, strength })), { kind: 'resist', from, strength }); assert.deepEqual(R(TriggerEffect.vibration({ from, strength, hertz: 20 + from })), { kind: 'vibrate', from, strength, frequency: 20 + from }); }
    assert.deepEqual(R(TriggerEffect.weapon({ from: 2, to: 5, strength: 7 })), { kind: 'weapon', from: 2, to: 5, strength: 7 }); assert.equal(R(TriggerEffect.off()), null);
    assert.deepEqual(R(TriggerEffect.slope({ from: 2, to: 8, startStrength: 2, endStrength: 6 })), { kind: 'resist', from: 2, strength: 4 }); assert.deepEqual(R(TriggerEffect.feedbackZones([0, 0, 0, 2, 2, 4, 4, 8, 8, 8])), { kind: 'resist', from: 3, strength: 5 }); assert.deepEqual(R(TriggerEffect.vibrationZones(30, [0, 0, 0, 0, 6, 6, 6, 6, 6, 6])), { kind: 'vibrate', from: 4, strength: 6, frequency: 30 });
    assert.equal(R(TriggerEffect.bow({ from: 1, to: 6, strength: 5, snap: 3 }))!.kind, 'weapon'); for (const e of [TriggerEffect.galloping({ from: 1, to: 8, firstFoot: 2, secondFoot: 5, hertz: 3 }), TriggerEffect.machine({ from: 1, to: 8, strengthA: 3, strengthB: 5, hertz: 40, tenths: 2 })]) assert.equal(R(e)!.kind, 'vibrate');
    explains(() => input.dualsense.trigger('R1' as any, TriggerEffect.off()), /not a trigger/, /'L2' or 'R2'/); explains(() => input.dualsense.trigger('R2', { kind: 'resist' } as any), /instead of an effect/, /TriggerEffect\.weapon/);
  });
  test('only while a DualSense is there and its owner wants it: before that a grey row says where, afterwards all wishes come back', () => {
    const { hub, input } = held({}), rows = () => dualSenseSettings(input).map((i) => [i.id, i.locked ?? (i as any).value]); assert.equal(input.dualsense.on, false);
    assert.deepEqual(rows(), [['dualsense', "Connect it in 52in1's Settings, under Controller."]]); input.dualsense.light(1, 0, 0); input.dualsense.trigger('L2', TriggerEffect.feedback({ from: 3, strength: 4 })); assert.equal(last(hub, 'light'), null); assert.equal(last(hub, 'trigger', 'left'), null);
    let told = 0; input.dualsense.onChange = () => told++; hub.turn({ dualsense: ALL }); assert.equal(told, 1); assert.equal(input.dualsense.on, true); assert.equal(last(hub, 'light'), '#ff0000'); assert.equal((last(hub, 'trigger', 'left') as any).kind, 'resist'); assert.deepEqual(rows(), [['dualsense', true], ['tilt', false], ['gyroSensitivity', 1]]);
    (dualSenseSettings(input)[0] as any).onChange(false); assert.deepEqual([input.dualsense.on, input.settings.dualsense, last(hub, 'light'), last(hub, 'trigger', 'left')], [false, false, null, null], 'switched off in this game'); assert.deepEqual(rows(), [['dualsense', false]]);
    hub.turn({ dualsense: { connected: false } }); assert.match(String(rows()[0]![1]), /Connect it/); assert.deepEqual(hub.said.filter((s) => s[0] === 'mic'), []);
  });
  test('in a menu the triggers are free and the light is given back; a new run begins with neither', () => {
    const { hub, input } = held(); input.dualsense.light(0, 0, 1); input.dualsense.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 6 })); const now = () => [last(hub, 'light'), (last(hub, 'trigger', 'right') as any)?.kind ?? null];
    assert.deepEqual(now(), ['#0000ff', 'weapon']); input.pushUi(); assert.deepEqual(now(), [null, null]); input.pushUi(); input.popUi(); assert.deepEqual(now(), [null, null], 'a page on top of the menu is closed'); input.popUi(); assert.deepEqual(now(), ['#0000ff', 'weapon']); input.fresh(); assert.deepEqual(now(), [null, null]);
  });
  test('the gyro is read only while somebody aims with it here: else it would take the stick from the Motion aim of 52in1', () => {
    const { hub, input, frame } = held(); hub.move({ gyro: { x: 0, y: 40, z: 0 } }); frame(30); assert.equal(hub.reads['gyro'], 0, 'nobody has switched it on'); assert.equal(input.look('look').yaw, 0);
    input.set({ tilt: true }); let yaw = 0; for (let i = 0; i < 60; i++) { frame(); yaw += input.look('look').yaw; } assert.ok(Math.abs((yaw * 180) / Math.PI - 40) < 1, `${(yaw * 180) / Math.PI} degrees in a second at 40`); const n = hub.reads['gyro']!; input.pushUi(); frame(30); assert.equal(hub.reads['gyro'], n, 'read in a menu'); input.popUi(); input.set({ tilt: false }); frame(30); assert.equal(hub.reads['gyro'], n);
    const aims = held({ dualsense: { ...ALL, aim: true } }); aims.hub.move({ gyro: { x: 0, y: 40, z: 0 } }); aims.frame(5); assert.ok(aims.input.tilts && aims.input.look('look').yaw > 0, 'whoever aims so in 52in1 aims so here'); aims.input.set({ tilt: false }); assert.equal(aims.input.tilts, false);
    const walks = held({ dualsense: { ...ALL, aim: true } }, { actions: presets.walk() }); walks.frame(30); assert.equal(walks.hub.reads['gyro'], 0, 'a game whose view does not follow the hands leaves it to 52in1'); assert.deepEqual(dualSenseSettings(walks.input).map((i) => i.id), ['dualsense']);
  });
  test('vibration goes the usual way, where 52in1 turns it down by itself; buttons and sticks as well', () => { const { input, pad, frame } = held(); pad.stick('left', 1, 0); pad.press('cross'); frame(); assert.equal(input.vector('move').x, 1); assert.equal(input.pressed('jump'), true); input.rumble({ strong: 1, seconds: 0.2 }); frame(); assert.ok(pad.rumbles.length > 0); assert.ok(input.extras.has('haptics')); });
  test('who never touched the switch in an older version gets what 52in1 allows', () => {
    const kept = (text: string) => { const area = holding({ k: text }), hub = makeHub({ dualsense: ALL }); return rig({ actions: presets.shooter(), kept: new Kept(area, 'k'), env: { hub } }).input; };
    assert.deepEqual([kept('{"settings":{"dualsense":false,"rumble":0.5}}').dualsense.on, kept('{"v":2,"settings":{"dualsense":false}}').dualsense.on, kept('{"v":2,"settings":{"dualsense":null}}').dualsense.on, kept('{"settings":{"dualsense":true}}').dualsense.on], [true, false, true, true]);
  });
  test('without 52in1 nothing is there, nothing is asked, and wrong calls are still told', async () => {
    const { input } = rig({ actions: presets.shooter() }), ds = input.dualsense; assert.deepEqual([ds.on, ds.supported, await ds.enable(), await ds.restore(), ds.wave(() => [1, 1], 0.1)], [false, false, false, false, false]); ds.light(1, 0, 0); ds.trigger('R2', TriggerEffect.off());
    assert.deepEqual(dualSenseSettings(input).map((i) => [i.id, i.locked]), [['dualsense', 'Allow it on 52in1.com, in Settings.']]); explains(() => ds.light(-1, 0, 0), /light red is -1/, /0 to 1/); explains(() => ds.trigger('L3' as any, TriggerEffect.off()), /not a trigger/, /'L2'/);
  });
  test("the light bar is the camera's lamp: red while it records, a heart when he is badly hurt, red and blue near a siren", () => {
    const told = { low: false, hurt: false, siren: false, calm: false }, at = (t: number, o: object) => tally(t, { ...told, ...o }), many = (o: object) => Array.from({ length: 240 }, (_, i) => at(i / 60, o)); assert.ok(many({}).every((c) => c[0] === 0.3 && c[1] === 0 && c[2] === 0));
    const dark = many({ low: true }).filter((c) => c[0] === 0).length / 240; assert.ok(dark > 0.25 && dark < 0.4, `dark for ${dark} of the time`); const s = many({ siren: true }); assert.ok(s.some((c) => c[0] > 0.7 && !c[2]) && s.some((c) => c[2] > 0.7 && !c[0])); const h = many({ hurt: true }).map((c) => c[0]); assert.ok(Math.max(...h) > 0.95 && Math.min(...h) < 0.2);
    // Whoever wants no flashes gets slow changes, never dark and bright at once.
    for (const o of [{ hurt: true }, { siren: true }]) { const c = many({ ...o, calm: true }); assert.ok(c.every((v, i) => !i || Math.hypot(...v.map((x, k) => x - c[i - 1]![k]!)) < 0.06), JSON.stringify(o)); }
    const { hub, input } = held(), g: any = { input, time: 0, over: null, engine: { eye: { position: { x: 0, y: 0, z: 0 } } }, made: new Map<string, any>([['player', { torch: { battery: 1 }, weak: false }]]) }, t = new Tally(g), run = (s: number) => { for (let i = 0; i < s * 60; i++) { g.time += 1 / 60; t.step(1 / 60); } }; assert.ok(input.extras.has('light bar'));
    run(0.5); assert.equal(last(hub, 'light'), '#4d0000'); const n = hub.said.length; run(3); assert.equal(hub.said.length, n, 'the same colour is said once'); g.made.get('player').weak = true; run(1); assert.ok(hub.said.length > n + 5); input.dualsense.light(0, 1, 0); run(1); assert.equal(last(hub, 'light'), '#00ff00', "a game's own colour stays"); g.over = {}; input.dualsense.light(null); run(0.2); assert.equal(last(hub, 'light'), '#000000');
  });
});

describe('the dev mode', () => {
  const TUNE = { patience: [0.7, 0, 1, 'Its patience'], far: [24, 8, 60, 'Metres it walks', 2] } as const, spec = (more: object = {}): any => ({ title: 'T', tune: TUNE, ...more });
  /** A run as the session makes one: on foot by night with a lamp that burns down, and a car that waits. */
  const run = (more: object = {}): any => ({ demo: false, seed: 3, time: 12, from: null, made: new Map<string, any>([['player', { started: true, harm: 1, health: 50, o: { speed: 1.75, run: 4.6, stamina: 14, health: 100 }, torch: { drain: 1 / 600 }, vehicle: null }], ['sky', { night: true, moonlight: 9 }]]), ...more });
  /** Has built its world, and read `early` meanwhile and `live` since. */
  const at = (area = memory(), early: string[] = [], live: string[] = [], s = spec(), r = run()) => { const d = new Dev(s, new Store('T', 'g1', area).part('dev')); d.begin(r); for (const n of early) void r.tune[n]; d.built(); for (const n of live) void r.tune[n]; return { d, r, knob: (id: string) => d.knobs.find((k) => k.id === id)! }; };
  test('a wrong line in game() says what to write', () => {
    const tune = (t: unknown) => () => game({ title: 'T', controls: 'walk', build: () => 0, autopilot() {}, tune: t } as any), told = (t: unknown, problem: RegExp) => assert.throws(tune(t), (e: any) => e.name === 'GecamError' && problem.test(e.message) && /patience: \[0\.7, 0, 1, 'Its patience'\]/.test(e.fix));
    told([1], /no list of names/); told({ a: 5 }, /"a" has no list/); told({ a: [1, 2] }, /2 entries/); told({ a: [1, 0, 'x', 'A'] }, /its most is "x"/); told({ a: [5, 0, 1, 'A'] }, /is 5, outside of 0 to 1/); told({ a: [1, 2, 0, 'A'] }, /goes from 2 to 0/); told({ a: [1, 0, 2, ''] }, /1 to 26 letters/); told({ a: [1, 0, 2, 'A', 9] }, /step of 9/); assert.ok(tune(TUNE)());
  });
  test('g.tune is the number as it is now; what only build reads is known to count from the next try', () => {
    const { d, r, knob } = at(memory(), ['far', 'patience'], ['patience']); assert.equal(r.tune.patience, 0.7); d.turn('patience', 0.4); assert.equal(r.tune.patience, 0.4); assert.deepEqual([knob('patience').later, knob('far').later], [false, true]); assert.equal(JSON.stringify(r.tune), '{"patience":0.4,"far":24}');
    assert.throws(() => r.tune.patince, (e: any) => /no value called "patince"/.test(e.message) && /"patience"/.test(e.fix)); assert.throws(() => at(memory(), [], [], spec({ tune: undefined })).r.tune.x, (e: any) => /add it in game/.test(e.fix)); assert.throws(() => { r.tune.patience = 1; }, /cannot be set from the game/);
  });
  test('the engine offers what the game uses, and nothing else', () => {
    const { d, knob } = at(); assert.deepEqual(d.knobs.map((k) => k.id), ['patience', 'far', '.pace', '.run', '.stamina', '.health', '.harm', '.battery', '.moonlight']); assert.equal(knob('.battery').value, 10); assert.equal(knob('patience').step, 0.05); assert.equal(knob('far').step, 2);
    const car = at(memory(), [], [], spec({ tune: undefined }), run({ made: new Map<string, any>([['player', { torch: { drain: 0 }, vehicle: { fragile: 0.5 } }], ['sky', { night: false }]]) })); assert.deepEqual(car.d.knobs.map((k) => [k.id, k.value]), [['.car', 2]]); car.d.turn('.car', 4); assert.equal(car.r.made.get('player').vehicle.fragile, 0.25);
  });
  test('sliders move the game at once, last through restarts and visits, and one row puts all of it back', () => {
    const area = memory(), { d, r, knob } = at(area), p = r.made.get('player'); d.turn('.pace', 3); d.turn('.health', 200); d.turn('patience', 0.2); assert.deepEqual([p.o.speed, p.o.health, p.health], [3, 200, 100], 'who had half his health has half of the new one'); p.o.speed = 1.75; d.step(); assert.equal(p.o.speed, 3, 'the game set it anew: the tester keeps his');
    const next = run(); d.begin(next); d.built(); assert.equal(next.made.get('player').o.speed, 3, 'the next try'); const again = at(area); assert.equal(again.r.made.get('player').o.speed, 3, 'the next visit'); assert.equal(again.knob('.pace').usual, 1.75); assert.equal(again.r.tune.patience, 0.2);
    again.d.back(); assert.deepEqual([again.r.made.get('player').o.speed, again.r.tune.patience, again.d.changed], [1.75, 0.7, false]); assert.equal(at(area).d.changed, false); assert.throws(() => again.d.turn('patience', 3), /is 3/); assert.throws(() => again.d.turn('nose', 3), /no slider "nose"/); void knob;
    const older = memory(); older.setItem('gecam:g1:dev', '{"v":2,"values":{"patience":9,"gone":1,".pace":"x",".run":6}}'); assert.deepEqual(at(older).d.flags, 'run=6', 'what does not fit any more counts for nothing');
  });
  test('a run in which something was changed keeps nothing, though it is put back; the next one does again', () => {
    const { d, r } = at(); let marks = 0; d.onMark = () => marks++; assert.equal(d.marked, false); d.turn('patience', 0.7); assert.equal(d.marked, false, 'moved to where it was'); d.turn('patience', 0.5); d.turn('patience', 0.7); assert.deepEqual([d.changed, d.marked, marks], [false, true, 1]); d.begin(run()); assert.equal(d.marked, false);
    for (const what of [() => { d.speed = 0.5; }, () => d.set('safe', true), () => d.set('endless', true), () => { d.autopilot = true; }, () => d.byHand()]) { d.speed = 1; d.set('safe', false); d.set('endless', false); d.autopilot = false; d.begin(run()); assert.equal(d.marked, false); what(); assert.equal(d.marked, true, String(what)); } void r;
  });
  test('rules: the engine is told through g.cheat; rounds and challenges are the same for everybody', () => {
    const { d, r } = at(), is = (safe: boolean, endless: boolean) => assert.deepEqual(r.cheat, { safe, endless }); is(false, false); d.set('safe', true); is(true, false); d.set('safe', false); d.set('endless', true); is(false, true); d.set('endless', false); is(false, false); d.set('safe', true); d.speed = 2; d.turn('patience', 0.2);
    for (const what of [{ round: {} }, { challenge: 'battery' }]) { const x = run(what); d.begin(x); d.built(); assert.deepEqual([x.tune.patience, d.changed, d.marked, d.speed, x.cheat], [0.7, false, false, 1, { safe: false, endless: false }]); }
  });
  test('what a tester hands over names everything he has moved, and the command line takes it', () => {
    const { d } = at(); d.turn('patience', 0.4); d.turn('.pace', 2.1); d.set('safe', true); d.speed = 0.5; assert.equal(d.words, 'patience 0.4 (0.7), walking pace 2.1 (1.75), nothing hurts, speed 50 %'); assert.equal(d.flags, 'patience=0.4,pace=2.1');
    const e = at().d; e.from({ patience: '0.4', pace: '2.1' }); assert.equal(e.flags, d.flags); for (const [v, problem, fix] of [[{ patince: '1' }, /no value called "patince"/, /did you mean patience/], [{ patience: 'much' }, /is "much"/, /from 0 to 1/], [{ pace: '99' }, /is "99"/, /from 0\.5 to 4/], [{ zzz: '1' }, /"zzz"/, /there are: patience, far, pace/]] as const) assert.throws(() => at().d.from(v as any), (x: any) => problem.test(x.message) && fix.test(x.fix));
  });
});

describe('what a player may set', () => {
  const g = globalThis as any, less = (on: boolean): void => { if (on) g.matchMedia = (q: string) => ({ matches: /prefers-reduced-motion: reduce/.test(q) }); else delete g.matchMedia; };
  test('whoever wants less motion on his machine starts with less of it here, and only what he changes himself is kept', () => {
    const area = holding(), open = (): Settings => new Settings(new Store('T', 'g1', area).part('prefs')), kept = (): object => JSON.parse(area.all.get('gecam:g1:prefs') ?? 'null');
    try {
      less(true); let s = open(); assert.deepEqual([s.value.shake, s.value.flashes, s.value.volume], [0.4, 'soft', 0.9]); s.set('volume', 0.3); assert.deepEqual(kept(), { v: 3, volume: 0.3 });
      less(false); s = open(); assert.deepEqual([s.value.shake, s.value.flashes, s.value.volume], [1, 'full', 0.3], 'he has changed his mind about motion, and never said anything here');
      less(true); s = open(); s.set('shake', 1); s.set('flashes', 'full'); s = open(); assert.deepEqual([s.value.shake, s.value.flashes], [1, 'full'], 'what he has chosen here counts for more'); let told = 0; s.watch(() => told++); s.reset(['shake', 'flashes']); assert.equal(told, 2); assert.deepEqual([s.value.shake, s.value.flashes, open().value.shake, s.value.volume], [0.4, 'soft', 0.4, 0.3]); assert.deepEqual(kept(), { v: 3, volume: 0.3 });
      area.all.clear(); area.setItem('gecam:T', '{"shake":1,"volume":0.5,"subtitles":true,"brightness":1}'); s = open(); assert.deepEqual([s.value.shake, s.value.volume, s.value.captions], [0.4, 0.5, 'on'], 'the first version wrote everything down, also what nobody had touched');
      g.matchMedia = () => { throw new Error('no'); }; assert.equal(open().start.shake, 1);
    } finally { less(false); }
    area.all.clear(); area.setItem('gecam:T', '{"subtitles":false}'); assert.equal(open().value.captions, 'off'); assert.equal(open().value.captions, 'off');
  });
  test('the full light on a weak machine is not remembered before it has worked: what breaks a graphics card must not do so at every visit', () => {
    const area = memory(), open = (): Settings => new Settings(new Store('T', 'g1', area).part('prefs')), s = open(); s.set('detail', 'full'); s.set('volume', 0.2); s.doubt(true); assert.equal(s.value.detail, 'full'); assert.deepEqual([open().value.detail, open().value.volume], ['auto', 0.2], 'this is what is found after a crash'); s.doubt(false); assert.equal(open().value.detail, 'full');
  });
  test('hold or press: said for each action; the autopilot, and a thumb that runs by pushing further, hold for as long as they mean it', () => {
    const { input, keys, pad, frame } = rig({ actions: presets.shooter() }), held = (n: 'aim' | 'crouch' | 'sprint') => input.held(n); keys.tap('W'); frame(2); assert.deepEqual([input.toggles('crouch'), input.toggles('sprint'), input.toggles('aim')], [false, false, false]);
    pad.stick('left', 0, 1); pad.press('L3'); frame(2); assert.equal(input.device, 'pad'); assert.deepEqual([input.toggles('crouch'), input.toggles('sprint'), input.toggles('aim')], [true, true, false]); pad.release('L3'); frame(60); assert.equal(held('sprint'), true, 'one click of the stick is enough to run'); pad.stick('left', 0, 0); frame(3); assert.equal(held('sprint'), false, 'who stands still has stopped'); pad.stick('left', 0, 1); frame(3); assert.equal(held('sprint'), false);
    input.set({ toggles: { aim: true } }); pad.press('L2'); frame(2); pad.release('L2'); frame(20); assert.equal(held('aim'), true); pad.press('L2'); frame(2); pad.release('L2'); frame(2); assert.equal(held('aim'), false);
    for (const [who, name] of [[input.bot, 'aim'], [input.touch, 'sprint']] as const) { input.touch.steady = 'sprint'; input.set({ toggles: { sprint: true } }); for (let i = 0; i < 3; i++) { who.set(name, true); frame(20); assert.equal(held(name), true, who.name); who.set(name, false); frame(2); assert.equal(held(name), false, who.name); } }
    assert.equal(input.usual(['rumble'], ['aim']), false); input.reset(['rumble'], ['aim', 'sprint']); assert.equal(input.usual(['rumble'], ['aim', 'sprint']), true); assert.deepEqual(input.settings.toggles, {}); explains(() => input.reset([], ['aimm']), /no such action/, /'aim'/);
  });
  test("a game's own start is what a player goes back to, and only what differs from it is kept", () => {
    const area = holding(), open = (rumble: number) => createInput({ actions: presets.shooter(), settings: { rumble, toggles: { crouch: true } }, kept: new Store('T', 'g1', area).part('input'), env: { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, layoutMap: () => undefined } });
    let i = open(0.6); i.set({ padSensitivity: 2 }); assert.deepEqual(JSON.parse(area.all.get('gecam:g1:input')!).settings, { padSensitivity: 2 }); i = open(0.4); assert.deepEqual([i.settings.rumble, i.settings.padSensitivity, i.settings.toggles], [0.4, 2, { crouch: true }], 'the next version of the game may start with another number'); i.set({ rumble: 1, toggles: { crouch: false } }); i.reset(['rumble', 'padSensitivity'], ['crouch']); assert.deepEqual([i.settings.rumble, i.settings.padSensitivity, i.settings.toggles], [0.4, 1, { crouch: true }]);
  });
  test('each device shows its own rows, and only those', () => {
    const { input, keys, pad, frame } = rig({ actions: presets.shooter() }), ids = () => inputSettings(input, { holds: ['crouch', 'aim', 'sprint'], assists: ['aim', 'fire'] }).map((i) => i.id); keys.tap('W'); frame(2); assert.deepEqual(ids(), ['mouseSensitivity', 'invertY', 'crouch', 'aim', 'sprint']);
    pad.press('cross'); frame(2); assert.deepEqual(ids(), ['padSensitivity', 'padAim', 'invertY', 'deadZone', 'rumble', 'glyphs', 'crouch', 'aim', 'sprint']); input.signal('touch', 1, true); assert.deepEqual(ids(), ['touchSensitivity', 'touchAim', 'invertY', 'rumble', 'touchSide', 'touchSize', 'crouch', 'aim', 'sprint', 'touchAutoFire']);
  });
  test('large captions are a third larger, stay in the picture and break their lines anew', () => {
    const text = 'November, nineteen eighty-eight. The Postal Service is closing Route seventy-eight, and nobody in the valley has been asked about it.';
    for (const film of [false, true]) {
      const usual = spreadOf(film), large = spreadOf(film, 0, 640, undefined, true); assert.deepEqual([usual.large, large.large], [false, true]); assert.equal(large.columns, film ? 32 : 22); assert.ok(large.from >= 24 && large.to <= 616, JSON.stringify(large)); assert.ok(film ? printHeight(true) > printHeight() * 1.25 : cueHeight(2, true) === cueHeight(2) * (4 / 3));
      const cues = new Cues(film ? PRINTED : DECODED); cues.columns = large.columns; cues.large = true; cues.add(text, { seconds: 12 }); const seen: string[] = []; for (let i = 0; i < 1200 && cues.rows.length; i++) { for (const r of cues.rows) { assert.ok(r.length <= large.columns, r); if (!film) { const { from, to } = cueReach([r], 320, true); assert.ok(from >= 20 && to <= 620, r); } if (seen.at(-1) !== r && seen.at(-2) !== r) seen.push(r); } cues.step(1 / 60); } assert.equal(seen.join(' ').toLowerCase().replace(/[^a-z]/g, ''), text.toLowerCase().replace(/[^a-z]/g, ''));
    }
    for (const p of pages(text, { ...DECODED, columns: 22 })) assert.ok(p.length <= 2); assert.equal(spreadOf(false, 200, 440, undefined, true).columns, 22, 'where nothing is readable any more it goes above what is in its way');
  });
});

test('about: a slip says what to write; what nobody has said is unknown, and nothing at all is said of a game that says nothing', () => {
  const make = (about: unknown) => () => game({ title: 'T', controls: 'walk', build: () => 0, autopilot() {}, about } as any), told = (about: unknown, problem: RegExp, fix: RegExp) => assert.throws(make(about), (e: any) => problem.test(e.message) && fix.test(e.fix));
  told('a game', /about is "a game"/, /source:/); told({ sauce: 'x' }, /sauce/, /source/); told({ art: 'x'.repeat(401) }, /about\.art has 401 letters/, /400/); told({ feedback: ['x'] }, /feedback/, /testing|prompt|engine|\{/); told({ feedback: { engine: [5] } }, /about\.feedback\.engine has 5/, /list of plain answers/); assert.ok(make({ source: 'a dream', feedback: { prompt: ['Fine.'] } })());
  const made = { build: '2026-12-25 8c3fa2a', tool: 'gecam 0.9.0' }, all = aboutOf({ source: 'a dream', effort: 'high' }, made), of = (l: string) => all[0]!.lines.find((x) => x.label === l)!.text; assert.deepEqual([of('Date'), of('Source'), of('Plan'), of('Model'), of('Usage')], ['2026-12-25', 'a dream', 'unknown', 'unknown', 'added on import'], 'letter by letter: whoever publishes it looks for the last one'); assert.equal(all.length, 1); assert.equal(all[0]!.lines.length, 14); assert.match(of('Tech'), /gecam 0\.9\.0, TypeScript, three\.js/i);
  assert.deepEqual(aboutOf(undefined, made)[0]!.lines.map((l) => l.label), ['Made on', 'Made with']);
});
test("about: the builder's interview as it lies beside the game, under the headings and questions he was asked", () => {
  const interview = { sourceInformation: { date: '2026-12-31 09:00', source: 'a dream', genre: 'Horror', perspective: 'First-person', tech: 'gecam', artDirection: 'Hi8', animation: '', model: 'Anthropic, Claude Opus 5.6, reasoning effort max', usage: 'added on import', more: 'nobody asked' }, testingFeedback: ['Playing it.', 'Counting.'], engineFeedback: ['The light.'], promptFeedback: [], aiHub: { name: 'T' } };
  assert.ok(game({ title: 'T', controls: 'walk', build: () => 0, autopilot() {}, about: interview } as any)); const all = aboutOf(interview, undefined);
  assert.deepEqual(all.map((t) => t.title), ['Source Information', 'Testing Feedback', 'Engine Feedback']); assert.deepEqual(all[0]!.lines.map((l) => l.label), ['Date', 'Source', 'Plan', 'Genre and Perspective', 'Tech', 'Art Direction', 'Animation', 'Audio', 'Online', 'Testing', 'Research', 'Environment', 'Model', 'Usage']);
  assert.deepEqual(all[0]!.lines.map((l) => l.text), ['2026-12-31 09:00', 'a dream', 'unknown', 'Horror, First-person', 'gecam', 'Hi8', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'Anthropic, Claude Opus 5.6, reasoning effort max', 'added on import']);
  assert.deepEqual(all[1]!.lines, [{ label: 'What was the most helpful test you ran?', text: 'Playing it.' }, { label: 'What was the least helpful test you ran?', text: 'Counting.' }]); assert.deepEqual(all[2]!.lines, [{ label: '', text: 'The light.' }], 'one answer to three questions: nobody can tell to which');
  assert.throws(() => game({ title: 'T', controls: 'walk', build: () => 0, autopilot() {}, about: { ...interview, testingFeedback: ['x'.repeat(401)] } } as any), (e: any) => /about\.feedback\.testing has an answer of 401/.test(e.message));
});

test('a packed page says "added on import" once, readable, where the credits look for it: whoever publishes it puts time and cost there', async () => {
  // @ts-ignore plain modules of the command line
  const { packHtml } = await import('../tools/lib/pack.mjs'), { headOf } = await import('../tools/lib/head.mjs'), offer = { name: 'T', tagline: '', about: 'A tape', color: '#101418', style: 'tape', genre: 'Horror', tags: [], controls: 'Keyboard', players: '1', ways: [], extras: [], seats: [1, 1], modes: [], challenges: [], clips: [] };
  const html: string = packHtml({ ...headOf(offer), main: 'void 0;', files: { 'made.json': '{}' } }), head = html.slice(0, html.indexOf('</head>'));
  assert.equal(html.match(/added on import/gi)!.length, 1); assert.match(head, new RegExp(`<meta name="${USAGE}" content="added on import">`)); assert.match(head, /\bAIHubSettings\b/);
});

test('counting flashes: how many a second, how strong and how large they have to be', () => {
  const W = 48, H = 36, film = (seconds: number, of: (t: number, x: number, y: number) => number, red = false, full = 0.0625): Blocks[] => Array.from({ length: seconds * 60 }, (_, i) => { const v = Float32Array.from({ length: W * H }, (_, k) => of(i / 60, k % W, Math.floor(k / W))); return { w: W, h: H, light: red ? new Float32Array(W * H).fill(0.2) : v, red: red ? v : new Float32Array(W * H), full: Uint8Array.from(v, (x) => +(red && x >= full)) }; });
  const blink = (hz: number, lo: number, hi: number) => (t: number): number => (Math.floor(t * hz * 2) % 2 ? hi : lo); assert.equal(flashes(film(3, blink(10, 0.05, 0.6)), 60).bright, 10); assert.equal(flashes(film(3, blink(3, 0.05, 0.6)), 60).bright, 3); assert.equal(flashes(film(3, blink(10, 0.05, 0.12)), 60).bright, 0, 'too weak to count'); assert.equal(flashes(film(3, blink(10, 0.85, 1)), 60).bright, 0, 'bright to brighter');
  const part = (w: number, h: number) => (t: number, x: number, y: number): number => (x >= 10 && x < 10 + w && y >= 10 && y < 10 + h ? blink(10, 0.05, 0.6)(t) : 0.05); assert.equal(flashes(film(2, part(4, 4)), 60).bright, 0, 'a small lamp'); assert.equal(flashes(film(2, part(9, 7)), 60).bright, 10, 'a quarter of ten degrees'); assert.equal(flashes(film(2, blink(6, 0, 0.3), true), 60).red, 6); assert.equal(flashes(film(2, blink(6, 0.1, 0.4), true, 0.5), 60).red, 0, 'neither of the two is a saturated red'); assert.equal(flashes(film(2, (t) => 0.3 + 0.01 * Math.sin(t * 70), true, 0.3), 60).red, 0, 'a steady red that is now just saturated and now just not');
  // The worst second is found wherever it begins, and the worst window wherever it lies.
  const pulses = (...at: number[]) => (t: number): number => (at.includes(Math.round(t * 60)) ? 0.12 : 0); for (const last of [57, 58, 59, 60, 61]) assert.equal(flashes(film(4, pulses(3, 21, 39, last)), 60).bright, 4, `the last one at ${last}`); for (const x0 of [0, 1, 31, 32]) for (const y0 of [0, 1, 32]) assert.equal(flashes(film(2, (t, x, y) => { const k = (y - y0) * 16 + x - x0; return x >= x0 && x < x0 + 16 && k >= 0 && k < 49 ? blink(6, 0, 1)(t) : 0; }), 60).bright, 6, `at ${x0}, ${y0}`);
  const slow = flashes(film(4, (t) => 0.3 + 0.25 * Math.sin(t * 6.283)), 60); assert.ok(slow.bright <= 1 && slow.jump < 0.03, JSON.stringify(slow)); // comes and goes once a second
});
