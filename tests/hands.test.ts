// The player's hands: several controllers, quick thumbs, menus, new runs, a camera held in the hand, and what a phone can reach.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Fingers } from '../engine/src/camera/fingers.ts';
import { Held, Mounted } from '../engine/src/camera/holders.ts';
import { MODELS } from '../engine/src/camera/models.ts';
import { FakePad } from '../engine/src/input/fake.ts';
import { FakeDualSense, FakeHid } from '../engine/src/input/fake-hid.ts';
import { clampLight } from '../engine/src/input/dualsense-protocol.ts';
import { presets } from '../engine/src/input/presets.ts';
import { AutoFire } from '../engine/src/input/assists.ts';
import { createInput } from '../engine/src/input/input.ts';
import { actionsFor, actionsIn } from '../engine/src/input/sets.ts';
import { keepAwake, Touch } from '../engine/src/input/touch.ts';
import { GameScreens } from '../engine/src/ui/screens.ts';
import { planTouch, Thumbs } from '../engine/src/ui/thumbs.ts';
import { lab, load } from './action-lab.ts';
import { explains, near, rig } from './helpers/input.ts';

const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)';

describe('controllers', () => {
  test('the pad in the hand counts, also when a DualSense with its extras on lies on the table', async () => {
    const hid = new FakeHid(), d = new FakeDualSense('usb'); hid.picks = [d]; const xb = new FakePad({ index: 1, id: XBOX }), { input, frame } = rig({ actions: presets.walk(), pads: [new FakePad({ index: 0 }), xb], ownPad: true, env: { hid } as any });
    await input.dualsense.enable(); d.emit({}); frame(3); xb.press('cross'); xb.stick('left', 0, 1); d.emit({}); frame(); assert.ok(input.pressed('jump')); for (let i = 0; i < 30; i++) { d.emit({}); frame(); } near(input.vector('move').y, 1, 0.01); xb.press('options'); d.emit({}); frame(); assert.ok(input.pressed('pause'));
  });
  test('losing the one in the hand pauses, whatever else is connected', () => {
    const a = new FakePad({ index: 0 }), b = new FakePad({ index: 1, id: XBOX }), { input, frame, pads } = rig({ actions: presets.walk(), pads: [a, b] }); a.press('cross'); frame(); a.release('cross'); frame(2); pads[0] = null; frame(); assert.ok(input.pressed('pause')); assert.equal(input.pauseReason, 'controller');
  });
  test('a colour for the light bar may be written either way', () => { assert.deepEqual(clampLight(1, 0.5, 0), [1, 0.5, 0]); assert.deepEqual(clampLight(255, 51, 0), [1, 0.2, 0]); assert.throws(() => clampLight(-1, 0, 0)); });
});

describe('buttons', () => {
  test('the autopilot asking in every step gets press after press, not one long one, also when it lets go of everything before', () => { for (const clears of [false, true]) { const { input, frame } = rig({ actions: presets.walk() }); let n = 0; for (let i = 0; i < 120; i++) { if (clears) input.bot.clear(); input.bot.press('interact'); frame(); if (input.consume('interact')) n++; } assert.ok(n >= 9 && n <= 14, `${n} presses in two seconds`); } });
  test('a new run starts with empty hands', () => {
    const actions = { ...presets.walk(), flare: { type: 'button', pad: 'down', keys: 'J', mode: 'night' }, wave: { type: 'button', pad: 'right', keys: 'K', mode: 'day' } } as any, { input, pad, frame } = rig({ actions }) as any;
    pad.press('circle'); frame(); pad.release('circle'); frame(2); assert.ok(input.held('crouch')); input.lookScale = 0.1; input.hum('saw', 0.5, 0.5); const first = input.mode; input.setMode(first === 'night' ? 'day' : 'night'); frame(2); input.fresh(); frame(2); assert.equal(input.held('crouch'), false); assert.equal(input.lookScale, 1); assert.equal(input.mode, first);
  });
  test('a key that cannot be used is refused, and the old one stays', async () => {
    const { input, keys, frame, window } = rig({ actions: presets.walk() }), send = (code: string) => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(Object.assign(new Event(t, { cancelable: true }), { code })); };
    for (const bad of ['IntlRo', 'AudioVolumeUp']) { const p = input.rebind('jump', 'keys'); frame(); send(bad); frame(); assert.equal((await p).status, 'refused', bad); }
    frame(2); keys.tap('Space'); frame(); assert.ok(input.pressed('jump'));
  });
  test('messages send the author of a game to the right place', () => { const { input } = rig({ actions: presets.walk() }); explains(() => input.consume('whistle' as never), /no such action/, /under actions in game\(/); });
});

describe('on a phone', () => {
  const B = (pad: string, keys: string) => ({ type: 'button', pad, keys }), A = { type: 'axis', pad: { minus: 'left', plus: 'right' }, keys: { minus: '1', plus: '2' } };
  test('the first two-way control a game adds gets the rocker; what finds no place is named', () => {
    const walk = { ...presets.walk(), tune: A, tilt: A } as any, asked = new Set(['move', 'look', 'tune']); let p = planTouch('walk', walk, asked, { own: ['tune', 'tilt'] }); assert.equal(p.rocker, 'tune'); assert.deepEqual(p.lost, []); p = planTouch('walk', walk, new Set([...asked, 'tilt']), { own: ['tune', 'tilt'] }); assert.deepEqual(p.lost, ['tilt']);
    p = planTouch('camera', { ...presets.camera(), tune: A } as any, new Set(['zoom', 'tune']), { own: ['tune'] }); assert.equal(p.rocker, 'zoom'); assert.deepEqual(p.lost, ['tune']);
  });
  test('what helps the thumbs lets go again: the trigger when nobody is an enemy any more, and no gas where the game has taken the pedal away', () => {
    const layer = (genre: string, actions: any): any => { const input = createInput({ device: 'touch', actions, settings: { touchAim: 0 }, env: { window: null, document: null, getGamepads: () => [], storage: null } }) as any; return Object.assign(Object.create(Thumbs.prototype), { input, genre, plan: planTouch(genre as any, actions, null, { throttleByItself: true }), trigger: new AutoFire(), pulled: false, pull: 0, touch: { el: { classList: { toggle() {}, contains() {} }, querySelector: () => null } } }); };
    const t = layer('shooter', presets.shooter()), g: any = { made: new Map([['player', { pitch: 0, heading: 0 }]]), cam: { position: new THREE.Vector3(0, 1.15, 0) }, world: { sees: () => true } }, foes = () => [{ alive: true, name: 'A', position: new THREE.Vector3(0, 0, -4) }] as any, run = (n: number, who: any, u = t): boolean => { let any = false; for (let i = 0; i < n; i++) { u.input.update(1 / 60); u.step(1 / 60, g, who); any = u.input.held('fire'); } return any; };
    assert.equal(run(14, foes), true); assert.equal(run(2, null), false);
    for (let n = 14; n < 45; n++) for (const away of [(u: any) => run(300, null, u), (u: any) => { u.input.signal('kbm', 1, true); run(2, foes, u); u.input.signal('touch', 1, true); }]) { const u = layer('shooter', presets.shooter()); run(n, foes, u); away(u); for (let i = 0; i < 12; i++) assert.equal(run(1, () => [], u), false, `it fires at nobody, left ${n} steps after the first one came into its sights`); }
    const two = actionsFor(['walk', 'drive'], { throttle: [{ type: 'axis', mode: 'foot', pad: { plus: 'left' }, keys: 'K' }, { type: 'axis', mode: 'car', pad: null, keys: null }] as any }), c = layer('drive', actionsIn(two, 'car')); c.input = createInput({ device: 'touch', actions: two, mode: 'car', env: { window: null, document: null, getGamepads: () => [], storage: null } }); c.input.update(1 / 60); c.step(1 / 60, {} as any, null); c.input.update(1 / 60); assert.equal(c.input.value('throttle'), 0, 'taken away at the wheel, and there on foot');
    for (const [keys, gas] of [[null, 0], ['W', 1]] as const) { const d = layer('drive', { ...presets.drive(), throttle: { type: 'axis', pad: keys && 'R2', keys } }); d.input.update(1 / 60); d.step(1 / 60, {} as any, null); d.input.update(1 / 60); assert.equal(d.input.value('throttle'), gas); }
  });
  test('the screen is let go when leave to keep it on comes after the end; and one entry of the history is enough for the page', async () => {
    const g = globalThis as any, was = [g.document, g.history], nav = Object.getOwnPropertyDescriptor(navigator, 'wakeLock'), wait = Promise.withResolvers<any>(), lock = { released: false, async release() { this.released = true; } }; g.document = Object.assign(new EventTarget(), { visibilityState: 'visible' }); Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => wait.promise } });
    try { const done = keepAwake(); done(); wait.resolve(lock); await new Promise(setImmediate); assert.equal(lock.released, true);
      for (const last of [0, 1]) { const all: any[] = [], asked: PromiseWithResolvers<any>[] = []; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => { const p = Promise.withResolvers<any>(); asked.push(p); return p.promise; } } }); const end = keepAwake(); for (const v of ['hidden', 'visible']) { g.document.visibilityState = v; g.document.dispatchEvent(new Event('visibilitychange')); } for (const i of last ? [0, 1] : [1, 0]) { all[i] = { released: false, async release() { this.released = true; } }; asked[i]!.resolve(all[i]); await new Promise(setImmediate); } assert.deepEqual(all.map((l) => l.released).sort(), [false, true]); end(); assert.ok(all.every((l) => l.released), 'put away and back while it was still being asked for'); }
      let deep = 0; g.history = { state: null, pushState(s: any) { this.state = s; deep++; } }; const up = (): void => (Touch.prototype as any).up.call({ guarded: false, fingers: new Map(), o: { fullscreen: false } }, { pointerType: 'touch' }, false); for (let i = 0; i < 4; i++) up(); assert.deepEqual([deep, g.history.state.deep], [1, 1]); g.history.state = null; up(); assert.equal(deep, 2, 'after a Back the next one is caught again'); }
    finally { if (was[0]) g.document = was[0]; else delete g.document; if (was[1]) g.history = was[1]; else delete g.history; if (nav) Object.defineProperty(navigator, 'wakeLock', nav); else delete (navigator as any).wakeLock; }
  });
  test('"Back to normal" on Flying help gives an aircraft back what the game had set, whichever that was', () => {
    for (const [own, other] of [['gentle', 'off'], ['expert', 'on']] as const) { const { input } = rig({ actions: presets.fly() as any }), v: any = { assist: own, flight: {} }, s = Object.assign(Object.create(GameScreens.prototype), { input, s: { run: { present: [{ here: true, vehicle: v }, { here: false, vehicle: { assist: own, flight: {} } }] } }, helped: new WeakMap() }) as any, now = (): string => { s.help(); s.help(); return v.assist; };
      assert.equal(now(), own); input.set({ flyingHelp: other }); assert.equal(now(), other === 'on' ? 'gentle' : 'expert'); input.reset(['flyingHelp']); assert.equal(now(), own); input.set({ flyingHelp: own === 'gentle' ? 'on' : 'off' }); input.reset(['flyingHelp']); assert.equal(now(), own);
      for (const first of ['on', 'off'] as const) { input.set({ flyingHelp: first }); now(); input.set({ flyingHelp: first === 'on' ? 'off' : 'on' }); now(); input.reset(['flyingHelp']); assert.equal(now(), own, 'he has changed his mind twice'); }
      input.set({ flyingHelp: other }); now(); v.assist = 'normal'; assert.equal(now(), other === 'on' ? 'gentle' : 'expert', 'what he has chosen holds'); input.reset(['flyingHelp']); assert.equal(now(), 'normal', 'the game had set it anew meanwhile');
      v.assist = own; input.set({ flyingHelp: other }); now(); s.s.run.present[0] = { here: true, vehicle: null, boarding: new Map([[v, {}]]) }; input.reset(['flyingHelp']); assert.equal(now(), own, 'he stands beside it'); assert.equal(s.craft.assist, own); }
  });
  test('how to play names the thumb that has the stick', () => {
    for (const touchSide of ['right', 'left'] as const) { const { input } = rig({ actions: presets.walk() as any, device: 'touch', settings: { touchSide } }), s: any = { input, christen() {}, s: { spec: {} }, sets: [{ mode: null }], couch: {}, thumbs: { plan: { stick: 'move', look: 'look' } } }, text = (GameScreens.prototype as any).helps.call(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); assert.match(text, touchSide === 'left' ? /Right thumb: move Left thumb: look around/ : /Left thumb: move Right thumb: look around/); }
  });
  test('what finds no place on a phone is told of buttons as well that the game reads only later, if the packer has seen that', () => {
    const own = Object.fromEntries(['L1', 'R1', 'R3', 'left', 'right'].map((pad, i) => [`task${i}`, B(pad, `${i}`)])), actions = { ...presets.walk(), ...own } as any, hand = (): any => createInput({ actions, env: { window: null, document: null, getGamepads: () => [], storage: null } }), input = hand(), robot = hand(), s = Object.assign(Object.create(GameScreens.prototype), { sets: [{ genre: 'walk', mode: null }], s: { spec: { controls: 'walk', actions: own } }, hands: { robot }, input }) as any;
    input.update(1 / 60); input.vector('move'); input.value('zoom'); for (const b of ['light', 'crouch', 'notes', 'task0', 'task1', 'task2', 'task3']) input.pressed(b); assert.deepEqual(s.lostOnPhones, []); robot.knows(['move', 'jump', 'task3', 'task4']); assert.deepEqual(s.lostOnPhones, ['task4']); assert.ok(!s.known(s.sets[0]).has('task4'), 'on the glass it still comes when it is read');
  });
  test('what a game offers on a phone in another way has no button there and is not missed', () => { const own = { a: B('L1', 'R'), b: B('R1', 'Q'), c: B('down', 'X'), d: B('left', 'T'), e: B('right', 'G') } as any, names = Object.keys(own), asked = new Set(['move', 'look', 'run', 'interact', 'jump', 'crouch', 'light', 'notes', 'map', ...names]); const p = planTouch('walk', { ...presets.walk(), ...own, e: { ...own.e, phone: false } } as any, asked, { own: names }); assert.deepEqual(p.lost, []); assert.ok(!p.buttons.some((b) => b.action === 'e') && !p.corner.includes('e')); });
  test('zoom may be a button', () => { const p = planTouch('walk', { ...presets.walk(), zoom: B('R3', 'MouseRight') } as any, new Set(['zoom']), { own: ['zoom'] }); assert.equal(p.rocker, undefined); assert.ok(p.buttons.some((b) => b.action === 'zoom')); });
  for (const g of ['walk', 'shooter', 'drive', 'fly', 'camera'] as const) test(`${g}: everything ready-made has its place`, () => { const a = presets[g]() as any; assert.deepEqual(planTouch(g, a, new Set(Object.keys(a))).lost, []); });
});

describe('fingers on the camera', () => {
  const make = (genre: 'walk' | 'camera' | 'fly', id: keyof typeof MODELS, holder?: any) => {
    const r = rig({ actions: presets[genre]() as any }) as any, g: any = { time: 0, input: r.input, engine: { tick: 0 }, spec: { controls: genre }, made: new Map([['player', { alive: true, frozen: false, mode: genre === 'fly' ? 'fly' : 'walk' }]]) }; let to = 1;
    const cam: any = { holder: holder ?? Object.create(Held.prototype), view: { model: MODELS[id], electronics: { distance: 4 } }, handed: false, rest: 1, get zooming() { return to; }, motor(t: number) { to = t; }, focused: null, focus(f: any) { this.focused = f; }, exposure: 0, balance: null, night: false, nightAt: -1, get nightShot() { return this.night; }, set nightShot(on: boolean) { this.night = on; this.nightAt = g.engine.tick; } }, f = new Fingers(g, cam);
    return { ...r, g, cam, step(n = 1, game?: () => void) { for (let i = 0; i < n; i++) { g.engine.tick++; g.time += 1 / 60; r.frame(); game?.(); f.step(1 / 60); } }, zoom: () => to };
  };
  test('the rocker drives the zoom to its stop and back; a game that zooms itself keeps it', () => {
    const l = make('walk', 'hi8'); l.pad.set('R2', 1); l.step(60); assert.ok(l.zoom() > 2 && l.zoom() < 4, `${l.zoom()}`); l.step(300); assert.equal(l.zoom(), MODELS.hi8.lens.zoom); l.pad.set('R2', 0); l.pad.set('L2', 1); l.step(400); assert.equal(l.zoom(), 1); assert.equal(l.input.asked.has('zoom'), false, 'no rocker on every phone');
    const k = make('walk', 'hi8'); k.cam.handed = true; k.pad.set('R2', 1); k.step(60); assert.equal(k.zoom(), 1); const film = make('walk', 'film16'); film.pad.set('R2', 1); film.step(60); assert.equal(film.zoom(), 1);
  });
  test('night shot: where the machine has it, and once, also when the game switches it as well', () => {
    const l = make('walk', 'hi8'); l.keys.tap('KeyN'); l.step(2); assert.equal(l.cam.night, true); const own = make('walk', 'hi8'); own.keys.tap('KeyN'); own.step(3, () => { if (own.input.pressed('nightShot')) own.cam.nightShot = !own.cam.nightShot; }); assert.equal(own.cam.night, true); const v = make('walk', 'vhs'); v.keys.tap('KeyN'); v.step(2); assert.equal(v.cam.night, false);
  });
  test('a cameraman has focus, iris and white balance', () => {
    const l = make('camera', 'betacam'); l.pad.press('L1'); l.step(1); l.pad.release('L1'); l.step(2); assert.equal(l.cam.focused, 4); l.pad.press('right'); l.step(60); l.pad.release('right'); assert.ok(l.cam.focused > 6, `${l.cam.focused}`); l.pad.press('L1'); l.step(1); l.pad.release('L1'); assert.equal(l.cam.focused, null);
    l.pad.press('up'); l.step(60); l.pad.release('up'); l.step(20); assert.ok(l.cam.exposure > 0.8 && l.cam.exposure <= 3); for (const k of [3200, 5600, null]) { l.keys.tap('KeyB'); l.step(2); assert.equal(l.cam.balance, k); }
  });
  test('from the seat of an aircraft one looks round', () => {
    const seat = new THREE.Object3D(), m = new Mounted(seat, new THREE.Vector3(0, 1, 0), [0, 0], 1, () => ({ rpm: 0, load: 0, rough: 0 }), 1), l = make('fly', 'film16color', m), eye: any = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }; m.shake = 0; const yaw = () => { for (let i = 0; i < 120; i++) m.step(1 / 60, eye); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion); return (Math.atan2(f.x, -f.z) * 180) / Math.PI; };
    assert.ok(Math.abs(yaw()) < 2); l.pad.stick('right', 1, 0); l.step(90); const right = yaw(); assert.ok(right > 55 && right < 80, `${right.toFixed(0)} degrees`); l.pad.press('R3'); l.step(2); assert.ok(l.zoom() > 2); l.pad.rest(); l.step(120); assert.ok(Math.abs(yaw()) < 3); assert.equal(l.zoom(), 1);
    l.cam.rest = 0.8; l.pad.press('R3'); l.step(2); assert.ok(l.zoom() > 1.8 && l.zoom() < 2, 'closer than the lens of the mount'); l.pad.rest(); l.step(2); assert.equal(l.zoom(), 0.8, 'and back to it');
  });
});

describe('on foot', () => {
  before(load);
  test('out of breath one has to walk for a while', () => {
    const r = rig({ actions: presets.walk() }), l = lab({ player: true, input: r.input }), p = l.g.player; l.g.ui.offer = () => {}; r.keys.down('W'); r.keys.down('Shift'); const home = () => { if (p.position.z < -4) p.position.z = 0; }; l.run(16, home); let walked = 0, longest = 0; l.run(20, () => { home(); walked = p.speed < 2 ? walked + 1 / 60 : 0; longest = Math.max(longest, walked); }); assert.ok(longest > 2.5, `rests ${longest.toFixed(1)} s at a time`); assert.ok(longest < 8);
  });
  test('one long press is one use, and a hold begun at one thing is not finished at another', () => {
    const r = rig({ actions: presets.walk() }), { g, run } = lab({ player: true, input: r.input }); g.ui.offer = () => {}; let n = 0; const t = g.player.usable([0, 1.2, -1.2], { label: 'Generator', hold: 0.5, use: () => { n++; } }); run(0.2); r.keys.down('E'); run(1.8); r.keys.up('E'); run(0.2); assert.equal(n, 1); r.keys.down('E'); run(0.7); r.keys.up('E'); run(0.1); assert.equal(n, 2); void t;
  });
});
