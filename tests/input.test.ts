import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../engine/src/input/input.ts';
import { presets } from '../engine/src/input/presets.ts';
import { gamepads, inOrder } from '../engine/src/input/controls.ts';
import { controlsFor } from '../engine/src/input/prompts.ts';
import { actionsFor, wrongSets } from '../engine/src/input/sets.ts';
import { TriggerEffect } from '../engine/src/input/dualsense-protocol.ts';
import { FakeKeys, FakePad, playScript } from '../engine/src/input/fake.ts';
import { MouseCapture } from '../engine/src/input/mouse.ts';
import { explains, near, rig } from './helpers/input.ts';
import { slower } from './helpers/speed.ts';

const B = (pad: any, keys: any, more: object = {}) => ({ type: 'button', pad, keys, ...more }) as any;

test('a button is pressed for one frame, held, then released', () => {
  const { input, pad, frame } = rig({ actions: { jump: B('cross', 'Space') } });
  pad.press('cross'); frame();
  assert.deepEqual([input.pressed('jump'), input.held('jump'), input.released('jump')], [true, true, false]);
  frame(); assert.deepEqual([input.pressed('jump'), input.held('jump')], [false, true]);
  frame(29); near(input.heldSeconds('jump'), 0.5, 1e-9);
  pad.release('cross'); frame(); assert.deepEqual([input.held('jump'), input.released('jump')], [false, true]);
  frame(); assert.equal(input.released('jump'), false);
});

test('a key tapped between two frames is not lost', () => {
  const { input, keys, frame } = rig({ actions: { jump: B('cross', 'Space') } });
  keys.tap('Space'); frame(); assert.equal(input.pressed('jump'), true);
  frame(); assert.equal(input.released('jump'), true); assert.equal(input.held('jump'), false);
  keys.down('Space'); frame(3); keys.up('Space'); keys.down('Space'); frame();
  assert.equal(input.pressed('jump'), true, 'let go and pressed again inside one frame counts as a new press');
  keys.up('Space'); frame(2);
});

test('whoever can only listen presses on: Enter, Space, Cross or a tap, once per press, and nothing that belongs to a menu', () => {
  const { input, keys, pad, frame } = rig({ actions: { use: B('square', 'E') } }), on = (): boolean => { frame(); return input.goesOn(); };
  assert.equal(on(), false); keys.tap('Enter'); assert.deepEqual([on(), on()], [true, false]); keys.down('Space'); assert.deepEqual([on(), on()], [true, false], 'held down it counts once'); keys.up('Space'); frame(); keys.tap('E'); assert.equal(on(), false, 'the game\'s own button'); frame();
  pad.press('cross'); assert.deepEqual([on(), on()], [true, false]); pad.release('cross'); frame(2); input.tap(); assert.deepEqual([on(), on()], [true, false]);
  keys.tap('Enter'); frame(2); assert.equal(input.goesOn(), false, 'pressed before anybody waited'); input.pushUi(); keys.tap('Enter'); assert.equal(on(), false); keys.down('Enter'); frame(); input.popUi(); assert.equal(on(), false, 'the press that closed the menu'); keys.up('Enter'); frame(); keys.tap('Enter'); assert.equal(on(), true);
});

test('a key whose release was never heard counts again the next time, also after a menu', () => {
  // Chrome keeps the release of Esc to itself when it takes the mouse away with that key.
  const { input, keys, frame } = rig({ actions: presets.walk() }); keys.down('Esc'); frame(); assert.equal(input.pressed('pause'), true); frame(5); assert.equal(input.pressed('pause'), false); keys.down('Esc'); frame(); assert.equal(input.pressed('pause'), true);
  input.pushUi(); frame(3); assert.equal(input.pressed('uiBack'), false, 'still down from before: that is no press in the menu'); input.popUi(); frame(3); assert.equal(input.pressed('pause'), false); keys.down('Esc'); frame(); assert.equal(input.pressed('pause'), true);
});
test('fixed-step code: consume gives each press once and can accept an early one', () => {
  const { input, keys, frame } = rig({ actions: { jump: B('cross', 'Space') } });
  keys.tap('Space'); frame();
  assert.deepEqual([1, 2, 3].map(() => input.consume('jump')), [true, false, false]);
  keys.tap('Space'); frame(5); // 4 frames ago = 67 ms
  assert.equal(input.consume('jump'), false); assert.equal(input.consume('jump', 0.1), true); assert.equal(input.consume('jump', 0.1), false);
  keys.tap('Space'); frame(12); assert.equal(input.consume('jump', 0.1), false, 'too long ago');
});

test("Create with Options, and PS, are 52in1's: together they mean nothing, alone they mean what they always do", () => {
  const actions = { pause: B('options', 'Esc'), map: B('create', 'M'), any: B(['ps', 'R3'], 'P') } as any, inside = rig({ actions, env: { within: true } }), outside = rig({ actions });
  const hits = (r: typeof inside, n: number) => { const seen: string[] = []; for (let i = 0; i < n; i++) { r.frame(); for (const a of ['pause', 'map', 'any'] as const) if ((r.input as any).pressed(a)) seen.push(a); } return seen; };
  for (const [first, second] of [['create', 'options'], ['options', 'create']] as const) {
    inside.pad.press(first); assert.deepEqual(hits(inside, 4), []); inside.pad.press(second); assert.deepEqual(hits(inside, 70), [], 'held for a second that is the bar of the site');
    inside.pad.release(first); assert.deepEqual(hits(inside, 20), [], 'and the one that is let go of last is no press either'); inside.pad.release(second); assert.deepEqual(hits(inside, 20), []);
  }
  inside.pad.press('create'); assert.deepEqual(hits(inside, 3), []); inside.pad.release('create'); assert.deepEqual(hits(inside, 3), ['map'], 'a short press counts when it ends');
  inside.pad.press('options'); assert.deepEqual(hits(inside, 12), ['pause'], 'a longer one after a tenth of a second'); assert.equal((inside.input as any).held('pause'), true); inside.pad.release('options'); assert.deepEqual(hits(inside, 5), []); assert.equal((inside.input as any).held('pause'), false);
  inside.pad.press('ps'); assert.deepEqual(hits(inside, 90), []); inside.pad.release('ps');
  outside.pad.press('create'); assert.deepEqual(hits(outside, 1), ['map'], 'on a page of its own a game has all buttons at once'); outside.pad.release('create'); outside.frame();
});

test('trigger travel: value, press point with hysteresis', () => {
  const { input, pad, frame } = rig({ actions: { fire: B('R2', 'MouseLeft', { pressPoint: 0.5 }) } });
  pad.set('R2', 0.45); frame(); assert.equal(input.held('fire'), false); near(input.value('fire'), (0.45 - 0.04) / 0.92, 1e-9);
  pad.set('R2', 0.6); frame(); assert.equal(input.pressed('fire'), true);
  pad.set('R2', 0.42); frame(); assert.equal(input.held('fire'), true, 'still down just below the press point');
  pad.set('R2', 0.2); frame(); assert.equal(input.held('fire'), false);
  pad.set('R2', 0.02); frame(); assert.equal(input.value('fire'), 0);
});

test('tap and hold share a pad button, while keys stay plain presses', () => {
  const { input, pad, keys, frame, seconds } = rig({ actions: { reload: B('square', 'R', { on: { pad: 'tap' } }), use: B('square', 'F', { on: { pad: 'hold' }, holdSeconds: 0.5 }) } });
  pad.press('square'); seconds(0.2); assert.equal(input.held('reload'), false); near(input.holdProgress('use'), 0.367, 0.05);
  pad.release('square'); frame(); assert.equal(input.pressed('reload'), true); assert.equal(input.pressed('use'), false);
  frame(); assert.equal(input.held('reload'), false);
  pad.press('square'); let fired = 0; for (let i = 0; i < 60; i++) { frame(); if (input.pressed('use')) fired++; }
  assert.equal(fired, 1); assert.equal(input.held('use'), true); assert.equal(input.holdProgress('use'), 1);
  pad.release('square'); frame(); assert.equal(input.pressed('reload'), false, 'a long hold is not a tap'); assert.equal(input.released('use'), true);
  keys.down('F'); frame(); assert.equal(input.pressed('use'), true, 'on the keyboard F works at once');
});

test('a press as long as the hold is the hold and nothing else, on either side of the last moment', () => {
  for (const held of [8, 9, 10, 24]) { const { input, pad, keys, frame } = rig({ actions: { tap: B('square', 'E', { on: 'tap', holdSeconds: 0.15 }), hold: B('square', 'E', { on: 'hold', holdSeconds: 0.15 }) } }), did: string[] = [], step = (n: number): void => { for (let i = 0; i < n; i++) { frame(); for (const a of ['tap', 'hold'] as const) if (input.pressed(a)) did.push(a); } };
    pad.press('square'); step(held); pad.release('square'); step(3); keys.down('E'); step(held); keys.up('E'); step(3); assert.equal(did.length, 2, `${held} steps: ${did}`); assert.equal(did[0], did[1]); if (held === 24) assert.equal(did[0], 'hold'); }
});
test('each device has its own tap and hold: how long the one lasts on the pad says nothing about the key, in whatever order they are written', () => {
  const tap = B('square', 'E', { on: 'tap' }), short = B('square', null, { on: 'hold', holdSeconds: 0.15 }), long = B(null, 'E', { on: 'hold', holdSeconds: 0.4 });
  for (const actions of [{ tap, short, long }, { tap, long, short }]) { const { input, pad, keys, frame } = rig({ actions } as any) as any, of = (down: () => void, up: () => void): string[] => { const did: string[] = []; down(); for (let i = 0; i <= 10; i++) { if (i === 10) up(); frame(); for (const a of ['tap', 'short', 'long']) if (input.pressed(a)) did.push(a); } return did; };
    assert.deepEqual(of(() => keys.down('E'), () => keys.up('E')), ['tap']); assert.deepEqual(of(() => pad.press('square'), () => pad.release('square')), ['short']); }
});
test('toggle on the pad, hold on the keyboard, and the player can change it', () => {
  const { input, pad, keys, frame } = rig({ actions: { crouch: B('circle', 'C', { toggle: 'pad' }) } });
  pad.press('circle'); frame(); assert.equal(input.pressed('crouch'), true); pad.release('circle'); frame(3); assert.equal(input.held('crouch'), true);
  pad.press('circle'); frame(); assert.equal(input.pressed('crouch'), false, 'it was on already'); pad.release('circle'); frame(); assert.equal(input.held('crouch'), false); assert.equal(input.released('crouch'), true); frame();
  keys.down('C'); frame(2); assert.equal(input.held('crouch'), true); keys.up('C'); frame(); assert.equal(input.held('crouch'), false);
  input.set({ toggles: { crouch: true } });
  keys.tap('C'); frame(3); assert.equal(input.held('crouch'), true);
  input.touch.press('crouch'); frame(2); assert.equal(input.held('crouch'), false, 'a touch button switches it off again');
});

test('a controller: a tap switches, a press that lasts holds, so that a text may say "hold" on every device', () => {
  const { input, pad, keys, frame } = rig({ actions: presets.walk() }), low = () => input.held('crouch'), runs = () => input.held('run'), press = (b: string, frames: number) => { pad.press(b as never); frame(frames); pad.release(b as never); frame(2); };
  pad.press('circle'); frame(40); assert.equal(low(), true, 'as long as it is held'); pad.release('circle'); frame(2); assert.equal(low(), false, 'and no longer');
  press('circle', 6); frame(90); assert.equal(low(), true, 'a tap switches it on'); press('circle', 6); assert.equal(low(), false, 'and one more off'); press('circle', 6); pad.press('circle'); frame(40); assert.equal(low(), true, 'who has tapped it and then holds it stays down'); pad.release('circle'); frame(2); assert.equal(low(), false, 'and gets up as he lets go');
  // The same with the stick that is clicked: held it runs, let go it walks.
  pad.stick('left', 0, 1); pad.press('L3'); frame(60); assert.equal(runs(), true); pad.release('L3'); frame(2); assert.equal(runs(), false); press('L3', 5); frame(60); assert.equal(runs(), true, 'one click is enough');
  // Whoever goes down has stopped running, and whoever runs gets up; what is held down goes on.
  press('circle', 5); assert.deepEqual([low(), runs()], [true, false]); press('L3', 5); assert.deepEqual([low(), runs()], [false, true], 'he crawls on while he thinks he runs'); pad.press('circle'); frame(30); press('L3', 5); assert.equal(low(), true, 'his thumb is on it'); pad.release('circle'); frame(2); assert.deepEqual([low(), runs()], [false, true]);
  // A menu that opens while it is held: he lets go under it, and nothing goes on afterwards. What a tap has switched on does.
  pad.stick('left', 0, 0); frame(3); pad.press('circle'); frame(30); input.pushUi(); frame(2); pad.release('circle'); frame(2); input.popUi(); frame(2); assert.equal(low(), false); press('circle', 5); input.pushUi(); frame(5); input.popUi(); frame(2); assert.equal(low(), true); press('circle', 5);
  // On the keyboard it is held, as ever; whoever has asked for presses gets presses, however slow his hand is.
  keys.down('C'); frame(40); assert.equal(low(), true); keys.up('C'); frame(2); assert.equal(low(), false); assert.deepEqual([input.wayOf('crouch'), input.toggles('crouch')], ['hold', false]); press('cross', 2); assert.deepEqual([input.device, input.wayOf('crouch'), input.toggles('crouch')], ['pad', 'either', true]);
  input.set({ toggles: { crouch: true } }); assert.deepEqual([input.wayOf('crouch'), input.wayOf('crouch', true)], ['press', 'either']); press('circle', 60); assert.equal(low(), true); press('circle', 60); assert.equal(low(), false); input.set({ toggles: { crouch: false } }); press('circle', 5); assert.equal(low(), false); pad.press('circle'); frame(4); assert.equal(low(), true); pad.release('circle'); frame(2);
});

test('sticks: dead zone without a jump, full tilt before the rim, y is forward', () => {
  const { input, pad, frame } = rig({ actions: { move: { type: 'vector', pad: 'leftStick', keys: 'WASD' } } });
  pad.stick('left', 0.08, 0.08); frame(); assert.deepEqual(input.vector('move'), { x: 0, y: 0 });
  pad.stick('left', 0, 0.13); frame(); assert.ok(input.vector('move').y > 0 && input.vector('move').y < 0.02);
  pad.stick('left', 0, 0.96); frame(); assert.deepEqual(input.vector('move'), { x: 0, y: 1 });
  pad.stick('left', 0.7, -0.7); frame(); const v = input.vector('move'); near(v.x, -v.y); near(Math.hypot(v.x, v.y), 1, 1e-9);
});
test('keys make a unit vector on diagonals; the stronger device wins', () => {
  const { input, pad, keys, frame } = rig({ actions: { move: { type: 'vector', pad: 'leftStick', keys: 'WASD+arrows' } } });
  keys.down('W'); keys.down('Right'); frame(); near(input.vector('move').x, Math.SQRT1_2); near(input.vector('move').y, Math.SQRT1_2);
  keys.down('S'); keys.up('Right'); frame(); assert.deepEqual(input.vector('move'), { x: 0, y: 0 });
  keys.up('W'); keys.up('S'); pad.stick('left', -0.5, 0); frame(); assert.ok(input.vector('move').x < -0.4);
});

test('steering with keys ramps like a wheel, with the pad it is direct', () => {
  const { input, pad, keys, frame, seconds } = rig({ actions: presets.drive() });
  keys.down('D'); frame(); const first = input.value('steer'); assert.ok(first > 0 && first < 0.06, String(first));
  seconds(0.4); assert.equal(input.value('steer'), 1);
  keys.up('D'); keys.down('A'); frame(3); assert.ok(input.value('steer') < 0.75, 'reversing first lets the wheel fall back fast');
  seconds(0.6); assert.equal(input.value('steer'), -1); keys.up('A'); seconds(0.3); assert.equal(input.value('steer'), 0);
  pad.stick('left', 1, 0); frame(); assert.equal(input.value('steer'), 1);
  pad.set('R2', 0.5); frame(); near(input.value('throttle'), 0.5, 0.001);
});

test('one wheel notch zooms as far as a short trigger pull, and switches one weapon each', () => {
  const { input, keys, frame } = rig({ actions: { zoom: { type: 'axis', pad: { minus: 'L2', plus: 'R2' }, keys: { minus: 'WheelDown', plus: 'WheelUp' } } } });
  let sum = 0; keys.wheel(1); for (let i = 0; i < 30; i++) { frame(); sum += input.value('zoom') / 60; } near(sum, 0.12, 0.02);
  sum = 0; keys.wheel(-3); for (let i = 0; i < 60; i++) { frame(); sum += input.value('zoom') / 60; } near(sum, -0.36, 0.03);
  const w = rig({ actions: { next: B('triangle', 'WheelDown') } }); let n = 0;
  w.keys.wheel(-1); w.keys.wheel(-1); w.keys.wheel(-1); for (let i = 0; i < 30; i++) { w.frame(); if (w.input.pressed('next')) n++; }
  assert.equal(n, 3, 'three notches inside one frame are three weapons');
});

test('a trackpad scrolls in crumbs: they add up to notches instead of counting one each', () => {
  const { input, keys, frame, window } = rig({ actions: { next: B('triangle', 'WheelDown') } }); let n = 0;
  for (let i = 0; i < 60; i++) { window.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 4, wheelDeltaY: -12, deltaMode: 0 })); frame(); if (input.pressed('next')) n++; }
  frame(10); assert.ok(n === 6, `${n} notches from 60 crumbs of a tenth`); keys.wheel(1); frame(); assert.equal(input.pressed('next'), false);
});
test('look: same sign on every device, radians per frame, independent of frame rate', () => {
  const run = (fps: number) => { const r = rig({ actions: { look: { type: 'look', pad: 'rightStick', speed: 180 } as any } } as any); return r; };
  assert.throws(() => run(60), /no keyboard or mouse control/);
  const turned = (fps: number) => { const r = rig({ actions: { look: { type: 'look', pad: 'rightStick', mouse: true, speed: 180 } } }); r.pad.stick('right', 0.9, 0); let yaw = 0; for (let i = 0; i < fps; i++) { r.input.update(1 / fps); yaw += r.input.look('look').yaw; } return (yaw * 180) / Math.PI; };
  const a = turned(60); const b = turned(144); near(a, b, 0.5); assert.ok(a < -150 && a > -180, `stick right turns right (negative yaw): ${a}`);
  const r = rig({ actions: { look: { type: 'look', pad: 'rightStick', mouse: true } } });
  r.pad.stick('right', 0, 0.9); r.frame(); assert.ok(r.input.look('look').pitch > 0, 'stick up looks up');
  r.input.set({ invertY: true }); r.frame(); assert.ok(r.input.look('look').pitch < 0);
  r.input.lookScale = 0.25; const slow = Math.abs((r.frame(), r.input.look('look').pitch)); r.input.lookScale = 1; r.frame(); near(slow * 4, Math.abs(r.input.look('look').pitch), 1e-6);
});

test('the mouse flies: a short move leans on the stick, which sinks back in a second; a glance springs back at once', () => {
  const push = (actions: any, name: string, fps: number, x: number, y: number) => { const { input } = rig({ actions }) as any, at: Record<string, { x: number; y: number }> = {}; let i = 1; input.mouse = { captured: true, take: () => (i <= fps / 5 ? { dx: (x * 5) / fps, dy: (y * 5) / fps } : { dx: 0, dy: 0 }) }; for (; i <= fps * 4; i++) { input.update(1 / fps); at[(i / fps).toFixed(2)] = { ...input.vector(name) }; } return (t: number) => at[t.toFixed(2)]; };
  for (const fps of [60, 25]) { // 200 pixels in a fifth of a second
    const right = push(presets.fly(), 'stick', fps, 200, 0), up = push(presets.fly(), 'stick', fps, 0, -200); assert.ok(right(0.2).x > 0.9, `leans over by ${right(0.2).x.toFixed(2)}`); assert.ok(right(1).x > 0.35 && right(1).x < 0.6, `${right(1).x.toFixed(2)} of it after a second`); assert.ok(right(4).x < 0.05, 'and is upright in the end'); assert.ok(up(0.2).y > 0.9, 'pushed away the nose goes up, as with the arrow');
    const glance = push(presets.drive(), 'glance', fps, 200, 0); assert.ok(glance(0.2).x > 0.5 && glance(1).x < 0.1, 'the eyes come back to the road');
  }
});

test('a new run begins with everything in the middle: not with the stick of the last flight, nor with a bot that has just pressed', () => {
  const i = createInput({ actions: presets.fly(), env: { window: null, document: null, getGamepads: () => [], storage: null } }) as any; let dx = 200; i.mouse = { take: () => ({ dx, dy: 0 }), want() {} }; i.update(1 / 60); dx = 0; assert.ok(i.vector('stick').x > 0.9); i.pushUi(); for (let n = 0; n < 120; n++) i.update(1 / 60); i.fresh(); i.update(0); i.popUi(); i.update(1 / 60); assert.equal(i.vector('stick').x, 0);
  for (let run = 0; run < 2; run++) { i.fresh(); i.update(0); i.bot.press('gear'); i.update(1 / 60); assert.equal(i.pressed('gear'), true, `run ${run}`); }
});
test('two triggers that make one axis answer along its curve as one of them does', () => {
  const { input, pad, frame } = rig({ actions: { zoom: { type: 'axis', pad: { minus: 'L2', plus: 'R2' }, keys: null, curve: 2 }, gas: { type: 'axis', pad: 'R2', keys: null, curve: 2, shared: true } } as any }), at = (l: number, r: number): number => { pad.set('L2', l); pad.set('R2', r); frame(); return input.value('zoom' as never); };
  assert.equal(at(0, 1), 1); assert.equal(at(1, 0), -1); assert.equal(at(1, 1), 0); assert.ok(Math.abs(at(0, 0.5) - input.value('gas' as never)) < 1e-9 && at(0, 0.5) < 0.3); assert.ok(at(0.5, 0) > -0.3);
});
test('device switching: presses at once, bumps never, clear movement after a moment', () => {
  const { input, pad, keys, frame, seconds } = rig({ actions: presets.shooter() });
  const log: string[] = []; input.on('device', (d) => log.push(d));
  assert.equal(input.device, 'kbm');
  pad.stick('right', 0.2, 0.1); seconds(3); assert.equal(input.device, 'kbm', 'a drifting stick stays silent');
  pad.press('cross'); frame(); assert.equal(input.device, 'pad'); pad.release('cross'); pad.rest(); frame();
  keys.move(8, 3); seconds(0.5); assert.equal(input.device, 'pad', 'a bumped desk does not flip the prompts');
  for (let i = 0; i < 20; i++) { keys.move(20, 0); frame(); } assert.equal(input.device, 'kbm', 'a real mouse move does');
  pad.stick('left', 0, 1); seconds(0.6); assert.equal(input.device, 'pad', 'so does a fully pushed stick');
  for (let i = 0; i < 60; i++) { keys.move(20, 0); frame(); } assert.equal(input.device, 'pad', 'but not while the other device is in use');
  keys.tap('R'); frame(); assert.equal(input.device, 'kbm');
  assert.deepEqual(log, ['pad', 'kbm', 'pad', 'kbm']);
});
test('soft signals cannot make the prompts flicker', () => {
  const { input, pad, keys, frame } = rig({ actions: presets.shooter() });
  let changes = 0; input.on('device', () => changes++);
  pad.press('cross'); frame(); pad.release('cross');
  for (let i = 0; i < 600; i++) { pad.stick('left', Math.sin(i / 7) * 0.9, 0); keys.move(15, 0); frame(); } // both at once for ten seconds
  assert.ok(changes <= 3, `changed ${changes} times in 10 s`);
});

test('modes: only the right actions live, and a held button does not leak into the next mode', () => {
  const { input, pad, frame } = rig({ actions: { enter: B('triangle', 'E', { mode: 'foot' }), camera: B('triangle', 'V', { mode: 'car' }), horn: B('L3', 'H', { mode: 'car' }) }, mode: 'foot' });
  pad.press('triangle'); frame(); assert.equal(input.pressed('enter'), true);
  input.setMode('car'); frame(3); assert.equal(input.held('camera'), false, 'the press that entered the car must not switch the camera');
  pad.release('triangle'); frame(); pad.press('triangle'); frame(); assert.equal(input.pressed('camera'), true); assert.equal(input.held('enter'), false);
  explains(() => input.setMode('boat'), /setMode\('boat'\)/, /foot, car/);
});
test('a menu takes the input, and gives it back cleanly', () => {
  const { input, pad, frame } = rig({ actions: { jump: B('cross', 'Space'), move: { type: 'vector', pad: 'leftStick', keys: 'WASD' } } });
  pad.press('options'); frame(); assert.equal(input.pressed('pause'), true); input.pushUi(); pad.release('options'); frame();
  pad.press('cross'); pad.stick('left', 0, 1); frame(); assert.equal(input.pressed('uiAccept'), true); assert.equal(input.held('jump'), false); assert.equal(input.vector('move').y, 0); assert.equal(input.vector('uiMove').y, 1);
  input.popUi(); frame(); assert.equal(input.held('jump'), false, 'the accept press must not make the player jump');
  assert.equal(input.vector('move').y, 1, 'sticks carry on');
  pad.release('cross'); frame(); pad.press('cross'); frame(); assert.equal(input.pressed('jump'), true);
});

test('lost controller and lost focus arrive as one pause press', () => {
  const { input, pad, pads, frame } = rig({ actions: presets.walk() });
  const seen: any[] = []; input.on('pad', (p) => seen.push(p.connected));
  pad.press('cross'); frame(); pads[0] = null; frame(); assert.equal(input.pressed('pause'), true); assert.equal(input.pauseReason, 'controller'); assert.deepEqual(seen, [false]);
  frame(); assert.equal(input.pressed('pause'), false);
  pads[0] = new FakePad(); frame(); assert.deepEqual(seen, [false, true]); assert.equal(input.pad!.brand, 'playstation');
});
test('a pad that appears with its first press already down counts, as Chrome reveals pads', () => {
  const pads: (FakePad | null)[] = [null]; const { input, frame } = rig({ actions: { jump: B('cross', 'Space') }, pads });
  const p = new FakePad(); p.press('cross'); pads[0] = p; frame(); assert.equal(input.device, 'pad'); assert.equal(input.pressed('jump'), true);
});
test('two controllers: the one used last plays', () => {
  const a = new FakePad({ index: 0 }); const b = new FakePad({ index: 1, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)' });
  const { input, frame } = rig({ actions: { jump: B('cross', 'Space') }, pads: [a, b] });
  a.press('cross'); frame(); a.release('cross'); frame(); assert.equal(input.pad!.brand, 'playstation');
  b.press('cross'); frame(); assert.equal(input.pad!.brand, 'xbox'); assert.equal(input.held('jump'), true); b.release('cross'); frame();
  a.press('cross'); frame(); assert.equal(input.pad!.brand, 'playstation'); assert.equal(input.held('jump'), true);
});

test('rumble: bumps ride on the hum, commands stay few, and the motors stop', async () => {
  const { input, pad, frame, seconds } = rig({ actions: presets.drive() });
  input.hum('engine', 0, 0.2); frame(); assert.equal(pad.rumbles.length, 0, 'silent while the keyboard is in use');
  pad.press('cross'); frame(2); pad.release('cross');
  input.rumble({ strong: 0.8, seconds: 0.2 }); frame();
  const hit = pad.rumbles.at(-1)!; assert.equal(hit.type, 'dual-rumble'); near(hit.strongMagnitude!, 0.8, 0.05); near(hit.weakMagnitude!, 0.2, 1e-9);
  seconds(0.5); near(pad.rumbles.at(-1)!.strongMagnitude!, 0); near(pad.rumbles.at(-1)!.weakMagnitude!, 0.2);
  pad.rumbles.length = 0; seconds(1); assert.ok(pad.rumbles.length <= 8, `${pad.rumbles.length} commands per second for a steady hum`);
  assert.ok(pad.rumbles.every((r) => r.duration! <= 5000), 'Chrome rejects effects over 5 s');
  input.pushUi(); frame(2); assert.equal(pad.rumbles.at(-1)!.type, 'reset', 'a paused engine does not buzz on in the menu'); input.popUi(); frame(2); near(pad.rumbles.at(-1)!.weakMagnitude!, 0.2);
  input.hum('engine', 0, 0); frame(2); assert.equal(pad.rumbles.at(-1)!.type, 'reset');
  input.set({ rumble: 0 }); pad.rumbles.length = 0; input.rumble({ strong: 1 }); seconds(0.3); assert.equal(pad.rumbles.length, 0);
});
test('a prompt names a button that the controller has: no touchpad where there is none, from its first press on', () => {
  for (const [buttons, shows] of [[17, 'create'], [18, 'touchpad']] as const) { const pad = new FakePad({ id: buttons < 18 ? 'Xbox 360 Controller' : 'DualSense' }); pad.buttons.length = buttons; const { input, frame } = rig({ actions: presets.walk() as any, pads: [pad], settings: { glyphs: 'auto' } }), said: string[] = []; input.on('device', () => said.push(controlsFor(input, 'notes')[0]!.control));
    pad.press('create'); frame(); assert.deepEqual([said, controlsFor(input, 'notes')[0]!.control, input.pressed('notes' as never)], [[shows], shows, true]); }
  for (const first of [17, 18]) { const pads = [first, 35 - first].map((n, index) => { const p = new FakePad({ index }); p.buttons.length = n; return p; }), { input, frame } = rig({ actions: presets.walk() as any, pads }), now = (): string => controlsFor(input, 'notes')[0]!.control, said: string[] = [], shows = first === 17 ? 'touchpad' : 'create'; input.on('device', () => said.push(now())); pads[1]!.press('create'); frame(); assert.deepEqual([said, now()], [[shows], shows], 'the one that is pressed, not the one that lies beside it'); }
});
test('two buttons change places as they are shown: nobody gets one that this controller does not have', async () => {
  const pad = new FakePad({ id: 'Xbox 360 Controller' }); pad.buttons.length = 17; const { input, frame, storage } = rig({ actions: presets.walk() as any, pads: [pad], device: 'pad', storageKey: 'game' }), p = input.rebind('notes' as never, 'pad'); pad.press('cross'); frame(); assert.equal((await p).status, 'swapped'); pad.release('cross'); frame(2);
  const again = createInput({ actions: presets.walk(), storageKey: 'game', env: { window: null, document: null, getGamepads: () => [], storage } }); for (const i of [input, again]) assert.deepEqual([i.controls('jump' as never, 'pad'), i.controls('notes' as never, 'pad')[0]], [['create'], 'cross']); assert.deepEqual(again.controls('notes' as never, 'pad'), ['cross', 'touchpad'], 'and where there is a touchpad it goes on opening them');
  pad.press('create'); frame(); assert.deepEqual([input.pressed('jump' as never), input.pressed('notes' as never)], [true, false]);
});
test('a page that may not look at controllers is played with keys, and can still say what went wrong', () => {
  const g = globalThis as any, was = Object.getOwnPropertyDescriptor(navigator, 'getGamepads'), window = new EventTarget(); g.window = window; Object.defineProperty(navigator, 'getGamepads', { configurable: true, value() { throw new DOMException('gamepad', 'SecurityError'); } });
  try { const i = createInput({ actions: presets.walk() }); new FakeKeys(window).down('W'); i.update(1 / 60); assert.equal(i.vector('move').y, 1); assert.equal(gamepads().length, 0); } finally { delete g.window; if (was) Object.defineProperty(navigator, 'getGamepads', was); else delete (navigator as any).getGamepads; }
});
test('Xbox trigger motors are used when the pad has them', () => {
  const p = new FakePad({ triggerRumble: true }); const { input, frame } = rig({ actions: presets.shooter(), pads: [p] });
  p.press('cross'); frame(); input.rumble({ rightTrigger: 1, seconds: 0.1 }); frame(); assert.equal(p.rumbles.at(-1)!.type, 'trigger-rumble'); assert.equal(p.rumbles.at(-1)!.rightTrigger, 1);
});
test('on a phone the same calls reach navigator.vibrate', () => {
  const { input, frame, vibrations } = rig({ actions: presets.shooter() });
  input.signal('touch', 1, true); input.rumble({ strong: 1, seconds: 0.1 }); frame(); assert.deepEqual(vibrations.at(-1), [150]);
});

test('scripts play the game, and a real press takes over', () => {
  const { input, pad, frame } = rig({ actions: presets.walk() });
  const run = playScript(input, [{ at: 0, hold: 'move', value: [0, 1], for: 1 }, { at: 0.5, press: 'jump' }, { at: 1, turn: [90, 0], for: 0.5 }]);
  let forward = 0; let jumps = 0; let yaw = 0; let frames = 0;
  while (run.step(1 / 60)) { frame(); frames++; forward += input.vector('move').y / 60; jumps += +input.pressed('jump'); yaw += input.look('look').yaw; }
  near(forward, 1, 0.04); assert.equal(jumps, 1); near(yaw, Math.PI / 2, 1e-6); near(frames / 60, 1.5, 0.05);
  let who = ''; input.on('takeover', (d) => { who = d; }); input.bot.vector('move', 0, 1); frame(120); assert.ok(input.idleSeconds > 1.9);
  pad.press('options'); frame(); assert.equal(who, 'pad'); assert.equal(input.vector('move').y, 0); assert.equal(input.idleSeconds, 0);
});

test('the shot falls where a weapon effect breaks', () => {
  const { input, pad, frame } = rig({ actions: presets.shooter() }); const e = TriggerEffect.weapon({ from: 2, to: 6, strength: 7 });
  pad.set('R2', 0.5); frame(); assert.equal(input.held('fire'), true); pad.rest(); frame(); input.setPressPoint('fire', e.breakPoint!); pad.set('R2', 0.5); frame(); assert.equal(input.held('fire'), false); pad.set('R2', 0.68); frame(); assert.equal(input.pressed('fire'), true);
  pad.rest(); frame(); input.setPressPoint('fire', null); pad.set('R2', 0.5); frame(); assert.equal(input.held('fire'), true); explains(() => input.setPressPoint('fire', 3), /Press point/, /0\.05 to 0\.95/);
});
test('keycaps follow the player\'s keyboard, unknown pads are named', async () => {
  const odd = { id: 'Some Wheel (Vendor: 1234 Product: 5678)', index: 0, connected: true, mapping: '', axes: [0], buttons: [] };
  const { input, frame } = rig({ actions: presets.walk(), pads: [odd as any], env: { layoutMap: () => Promise.resolve(new Map([['KeyW', 'z'], ['KeyQ', 'a']])) } }); await new Promise((r) => setTimeout(r, 5)); frame();
  assert.equal(input.label('KeyW'), 'Z'); assert.equal(input.label('ShiftLeft'), 'SHIFT'); assert.equal(input.label('KeyE'), 'E'); assert.match(input.unsupportedPad!, /Some Wheel/); assert.equal(input.pad, null);
});
test("a controller that Android's Chrome puts in order without saying so is one like any other", () => {
  const phone = 'Mozilla/5.0 (Linux; Android 14; SHIELD) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', desk = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  const pad = (buttons: number, axes: number, mapping = ''): any => ({ id: '8BitDo Something', index: 0, connected: true, mapping, axes: Array(axes).fill(0), buttons: Array.from({ length: buttons }, () => ({ pressed: false, touched: false, value: 0 })) });
  assert.deepEqual([inOrder(pad(17, 4), phone), inOrder(pad(17, 4), desk), inOrder(pad(17, 4, 'standard'), desk), inOrder(pad(12, 2), phone), inOrder(pad(17, 4, 'xr-standard'), phone)], [true, false, true, false, false]);
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: phone } });
  try { const p = pad(17, 4), { input, frame } = rig({ actions: presets.shooter(), pads: [p] }); frame(); p.buttons[7] = { pressed: true, touched: true, value: 1 }; frame(); assert.equal(input.unsupportedPad, null); assert.equal(input.held('fire'), true); } finally { Object.defineProperty(globalThis, 'navigator', was); }
});
test('rebinding: bind, swap, refuse, cancel, save, load, reset', async () => {
  const r = rig({ actions: presets.shooter(), storageKey: 'game' }); const { input, pad, keys, frame, storage } = r;
  let p = input.rebind('melee', 'keys'); frame(); keys.tap('B'); frame(); assert.deepEqual(await p, { status: 'bound', control: 'KeyB' });
  frame(); assert.equal(input.held('melee'), false, 'the key that was just bound does not fire'); keys.tap('B'); frame(); assert.equal(input.pressed('melee'), true);
  p = input.rebind('grenade', 'keys'); frame(); keys.tap('B'); frame(); assert.deepEqual(await p, { status: 'swapped', control: 'KeyB', with: 'melee' });
  assert.deepEqual([input.controls('grenade', 'keys'), input.controls('melee', 'keys')], [['KeyB'], ['KeyG']]);
  p = input.rebind('grenade', 'keys'); frame(); keys.tap('W'); frame(); assert.deepEqual(await p, { status: 'refused', control: 'KeyW', with: 'move' });
  p = input.rebind('grenade', 'pad'); frame(); pad.press('options'); frame(); assert.deepEqual(await p, { status: 'cancelled' }); pad.release('options'); frame();
  p = input.rebind('fire', 'pad'); frame(); pad.press('R1'); frame(); assert.deepEqual(await p, { status: 'swapped', control: 'R1', with: 'grenade' }); pad.release('R1'); frame();
  assert.deepEqual([input.controls('fire', 'pad'), input.controls('grenade', 'pad')], [['R1'], ['R2']]);
  input.set({ invertY: true, mouseSensitivity: 2 });
  const again = createInput({ actions: presets.shooter(), storageKey: 'game', settings: { mouseSensitivity: 0.5 }, env: { window: null, document: null, getGamepads: () => [], storage } });
  assert.equal(again.settings.invertY, true); assert.equal(again.settings.mouseSensitivity, 2, "the player's choice beats the game's default");
  assert.deepEqual(again.controls('fire', 'pad'), ['R1']); again.resetBindings(); assert.deepEqual(again.controls('fire', 'pad'), ['R2']);
});
test('stale or broken saved data never stops a game', () => {
  const storage = { getItem: () => '{"settings":{"glyphs":"banana","rumble":9,"gone":1,"toggles":{"nope":true}},"bindings":{"nope":{"pad":"cross"},"fire":{"pad":"cross","keys":"zzz"}}}', setItem() {} };
  const i = createInput({ actions: presets.shooter(), storageKey: 'x', env: { window: null, document: null, getGamepads: () => [], storage } });
  assert.deepEqual(i.controls('fire', 'pad'), ['R2']); assert.equal(i.settings.rumble, 1); assert.deepEqual(i.settings.toggles, {});
  assert.equal(i.settings.glyphs, 'playstation');
  for (const up of ['[]', 'null']) { const half = createInput({ actions: presets.walk(), storageKey: 'x', env: { window: null, document: null, getGamepads: () => [], storage: { getItem: () => `{"v":2,"bindings":{"move":{"pad":"leftStick","keys":{"up":${up},"down":"S","left":"A","right":"D"}}}}`, setItem() {} } } }); assert.equal(controlsFor(half, 'move').length, 4, 'four ways or none of it'); }
  createInput({ actions: presets.shooter(), storageKey: 'x', env: { window: null, document: null, getGamepads: () => [], storage: { getItem: () => 'not json', setItem() { throw new Error('full'); } } } }).set({ invertY: true });
});

test('what a game has taken away stays away: no list names it, and a button somebody gave it on an earlier visit does not count', () => {
  const away = (type: string, more: object = {}) => ({ type, pad: null, keys: null, label: 'Away', ...more }) as any, actions: any = { ...presets.walk(), nightShot: away('button'), zoom: away('axis'), jump: B(null, 'Space', { label: 'Jump' }), look: away('look', { mouse: true }) };
  const { input, storage } = rig({ actions, storageKey: 'game' }) as any; assert.deepEqual(input.actionNames().filter((n: string) => input.gone(n)), ['zoom', 'nightShot'], 'a key alone is a way to jump, and so is the mouse to look'); assert.equal(input.gone('nobody'), false);
  // As it was kept while the list still offered it.
  storage.setItem('game', JSON.stringify({ v: 2, settings: {}, bindings: { nightShot: { pad: ['R3'], keys: null }, jump: { pad: ['L3'], keys: ['Space'] } } })); const again = rig({ actions: { ...actions, run: B(null, 'Shift') }, storageKey: 'game', env: { storage } }) as any;
  assert.deepEqual(['nightShot', 'jump'].map((n) => again.input.controls(n, 'pad')), [[], ['L3']]); again.pad.press('R3'); again.frame(); assert.equal(again.input.pressed('nightShot'), false);
  again.input.bind('zoom', { pad: { plus: 'R3' } }); assert.equal(again.input.gone('zoom'), false, 'what the game itself gives a button later is there');
  const two = rig({ actions: actionsFor(['walk', 'fly'], { fire: away('button'), zoom: away('axis', { mode: 'foot' }) }) as any }).input; assert.deepEqual(['fire', 'zoom@foot', 'zoom@plane', 'zoom'].map((n) => two.gone(n)), [true, true, false, false], 'on foot and in the cockpit each for itself');
});

test('every preset compiles, works on both devices, and has a label for every action', () => {
  for (const [name, make] of Object.entries(presets)) {
    const actions = make() as Record<string, any>; const { input } = rig({ actions });
    for (const [n, a] of Object.entries(actions)) {
      assert.ok(a.label, `${name}.${n} has no label`);
      if (a.pad !== null) assert.ok(input.controls(n as any, 'pad').length, `${name}.${n} pad`);
      if (a.keys !== null || a.mouse) assert.ok(input.controls(n as any, 'keys').length, `${name}.${n} keys`);
    }
  }
});

test('a time or an angle that is no number is told at once, and does not hold the button for ever', () => {
  const { input } = rig({ actions: presets.walk() as any }); explains(() => input.bot.press('jump', NaN), /press\('jump', seconds\) is NaN/, /number/); explains(() => input.bot.look('look', NaN, 0), /look yaw is NaN/, /number/); input.bot.press('jump', 0); assert.equal(wrongSets('constructor') !== null && wrongSets(['walk', 'toString']) !== null && wrongSets('walk') === null, true);
});
test('mistakes explain themselves', () => {
  const make = (actions: any, more: object = {}) => () => createInput({ actions, env: { window: null, document: null, getGamepads: () => [], storage: null }, ...more } as any);
  explains(make({ fire: B('A', 'F') }), /'A' is an Xbox name/, /'cross'/);
  explains(make({ fire: B('r2', 'F') }), /no pad button named 'r2'/, /'R2'/);
  explains(make({ fire: B('rightStick', 'F') }), /is a stick/, /R3/);
  explains(make({ fire: B('R2', 'LMB') }), /no mouse control named 'LMB'/, /MouseLeft/);
  explains(make({ fire: B('R2', 'Spacebar') }), /no key named 'Spacebar'/, /'Space'/);
  explains(make({ fire: B('R2', 'F11') }), /Chrome toggles fullscreen/, /another key/);
  explains(make({ fire: B('R2', undefined) }), /no keyboard or mouse control/, /keys: null/);
  explains(make({ fire: B('touchpad', 'M') }), /many controllers do not have/, /'create'/);
  explains(make({ duck: B('circle', 'Ctrl') }), /only on Ctrl/, /'C', 'Ctrl'/);
  explains(make({ fire: { typ: 'button', type: 'button', pad: 'R2', keys: 'F' } }), /unknown field "typ"/, /"type"/);
  explains(make({ fire: { type: 'trigger', pad: 'R2' } }), /type "trigger"/, /'button'/);
  explains(make({ move: { type: 'vector', pad: 'leftstick', keys: 'WASD' } }), /no pad stick named 'leftstick'/, /'leftStick'/);
  explains(make({ steer: { type: 'axis', pad: 'leftStick', keys: 'A' } }), /two directions/, /leftStick\.x/);
  explains(make({ a: B('cross', 'E'), b: B('cross', 'F') }), /"a" and "b" both use pad control 'cross'/, /different modes/);
  explains(make({ a: B('cross', 'W'), move: { type: 'vector', pad: 'leftStick', keys: 'WASD' } }), /KeyW/, /free control/);
  explains(make({ uiAccept: B('cross', 'E') }), /built-in/, /Rename/);
  explains(make({ 'open door': B('cross', 'E') }), /not a plain word/, /openDoor/);
  explains(make({ fire: B('R2', 'F') }, { settings: { invertLook: true } }), /No input setting named "invertLook"/, /Write "invertY"|Settings are/);
  explains(() => createInput({} as any), /needs actions/, /presets\.shooter/);
  const { input, frame } = rig({ actions: presets.shooter() }); const any = input as any;
  explains(() => any.pressed('fir'), /pressed\('fir'\): no such action/, /'fire'/);
  explains(() => any.pressed('move'), /"move" is a 'vector' action/, /input\.vector\('move'\)/);
  explains(() => any.value('look'), /'look' action/, /input\.look\('look'\)/);
  explains(() => any.update('16'), /needs the frame time/, /1 \/ 60/);
  explains(() => { for (let i = 0; i < 4; i++) input.update(16.7); }, /looks like milliseconds/, /\/ 1000/);
  explains(() => any.on('click', () => {}), /input\.on\('click'\)/, /device, pad/);
  explains(() => input.rumble({ strong: 2 }), /rumble strong is 2/, /0 to 1/);
  explains(() => (input as any).rumble({ power: 1 }), /power/, /strong, weak/);
  explains(() => input.captureMouse(null as any), /needs a page/, /input\.bot/);
  explains(() => input.bind('fire', { pad: 'cross' }), /already belongs to "jump"/, /rebind\(\)/);
  explains(() => input.bot.vector('move', 0, NaN), /NaN/, /number/); input.bot.vector('move', 3, 4); assert.ok(Math.abs(Math.hypot(input.bot.readVector('move')!.x, input.bot.readVector('move')!.y) - 1) < 1e-9, 'a stick ends at its rim'); input.bot.vector('move', 0, 0);
  explains(() => input.bot.set('move', 1), /vector/, /pad\.vector/);
  explains(() => playScript(input, [{ at: 0, hold: 'move', value: [0, 1] }]), /without a duration/, /for: 0\.5/);
  explains(() => playScript(input, [{ at: 0, press: 'jmp' }]), /no such action/, /'jump'/);
  const idle = createInput({ actions: presets.walk(), env: { window: null, document: null, getGamepads: () => [], storage: null } });
  explains(() => idle.pressed('jump'), /before the first input\.update/, /in update\(\)/);
  frame();
});

test('one update costs microseconds', () => {
  const { input, pad } = rig({ actions: presets.shooter() }); pad.stick('left', 0.5, 0.5); pad.press('R2');
  for (let i = 0; i < 5000; i++) input.update(1 / 60);
  const t = performance.now(); for (let i = 0; i < 20000; i++) input.update(1 / 60); const us = ((performance.now() - t) / 20000) * 1000;
  console.log(`    update(): ${us.toFixed(1)} us with ${Object.keys(presets.shooter()).length + 7} actions`); assert.ok(us < 200 * slower());
});

test('the mouse goes back when the game stops wanting it before the browser has told that it came', async () => {
  // As Chrome does it: the mouse changes hands at once, the event about it comes with the next picture, which may take its time.
  const doc: any = new EventTarget(), el: any = { requestPointerLock: async () => { doc.pointerLockElement = el; due++; } }, lost: string[] = []; let due = 0; doc.pointerLockElement = null; doc.exitPointerLock = () => { if (doc.pointerLockElement) { doc.pointerLockElement = null; due++; } };
  const m = new MouseCapture(doc, new AbortController().signal, () => lost.push('lost')), picture = async () => { await new Promise((r) => setTimeout(r)); for (; due > 0; due--) doc.dispatchEvent(new Event('pointerlockchange')); }; m.attach(el);
  m.want(true); await new Promise((r) => setTimeout(r)); assert.deepEqual([m.captured, doc.pointerLockElement === el], [false, true], 'it is ours, and nobody has told us'); m.want(false); assert.equal(doc.pointerLockElement, null, 'the menu has no mouse'); await picture(); assert.equal(m.captured, false);
  m.want(true); await picture(); assert.equal(m.captured, true); m.want(false); await picture(); assert.deepEqual([m.captured, lost.length], [false, 0], 'given back is not lost');
  m.want(true); m.want(false); await picture(); assert.deepEqual([m.captured, doc.pointerLockElement, lost.length], [false, null, 0], 'called off before the answer');
  m.want(true); await picture(); doc.exitPointerLock(); await picture(); assert.deepEqual([m.captured, lost.length], [false, 1], 'Esc takes it away, and the game hears of it');
  m.want(false); m.want(true); await new Promise((r) => setTimeout(r)); doc.exitPointerLock(); await picture(); assert.ok(lost.length > 1, 'also when that was before anybody knew that it was there');
  m.want(false); m.want(true); await picture(); const n = lost.length; m.want(false); m.want(true); await picture(); await picture(); assert.deepEqual([m.captured, lost.length], [true, n], 'a question that is gone at once is no Esc: the mouse comes back by itself');
});

test('the first key does what a click does: in a round that begins by itself nobody is asked to click', async () => {
  const page = (allowed: () => boolean) => {
    const doc: any = new EventTarget(), asked = { times: 0 }, el: any = { requestPointerLock: async () => { asked.times++; if (!allowed()) throw new DOMException('no gesture yet', 'NotAllowedError'); doc.pointerLockElement = el; doc.dispatchEvent(new Event('pointerlockchange')); } }; doc.pointerLockElement = null; doc.exitPointerLock = () => { doc.pointerLockElement = null; doc.dispatchEvent(new Event('pointerlockchange')); };
    const m = new MouseCapture(doc, new AbortController().signal, () => {}); m.attach(el); return { m, asked, wait: () => new Promise((r) => setTimeout(r)) };
  };
  let touched = false; const a = page(() => touched); a.m.want(true); await a.wait(); assert.equal(a.m.needsClick, true, 'nobody has touched anything yet'); touched = true; a.m.key(); await a.wait(); assert.deepEqual([a.m.captured, a.m.needsClick], [true, false]); const n = a.asked.times; a.m.key(); assert.equal(a.asked.times, n, 'who has the mouse does not ask for it');
  const b = page(() => false); b.m.want(true); await b.wait(); for (let i = 0; i < 9; i++) { b.m.key(); await b.wait(); } assert.equal(b.asked.times, 4, 'a page that never hands it over is not asked at every key'); const c = page(() => true); c.m.key(); await c.wait(); assert.equal(c.asked.times, 0, 'in a menu keys are keys');
});
test('a page that never hands the mouse over is asked once more and then left alone; the view turns while a button is down and the mouse is drawn, and a click stays a click', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = globalThis as any, was = g.Node; g.Node = class {}; t.after(() => { g.Node = was; }); const settled = () => new Promise((r) => setImmediate(r));
  const page = (name: string | null) => {
    const el = new g.Node(), doc: any = new EventTarget(), asked = { times: 0, allowed: false }, move = (dx: number, buttons = 1) => doc.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: dx, movementY: 0, buttons })); doc.pointerLockElement = null; doc.exitPointerLock = () => {};
    if (name) el.requestPointerLock = async () => { asked.times++; if (!asked.allowed) throw new DOMException('no', name); doc.pointerLockElement = el; doc.dispatchEvent(new Event('pointerlockchange')); };
    const held = { times: 0 }, m = new MouseCapture(doc, new AbortController().signal, () => {}, () => { held.times++; }); m.attach(el); return { el, m, asked, move, held };
  };
  const a = page('SecurityError'); a.m.want(true); await settled(); assert.deepEqual([a.m.needsClick, a.m.needsDrag], [true, false], 'after Esc Chrome says no for a moment'); for (let i = 0; i < 6; i++) { t.mock.timers.tick(1300); await settled(); }
  assert.equal(a.asked.times, 2, 'it is asked for ever'); assert.deepEqual([a.m.needsClick, a.m.needsDrag], [false, true], 'no click helps here');
  assert.equal(a.m.press(a.el), true, 'the game does not hear a press that may be the beginning of a drag'); await settled(); a.move(3); assert.deepEqual(a.m.take(), { dx: 0, dy: 0 }, 'a hand that shakes'); a.move(40); assert.ok(a.m.take().dx >= 40, 'the view does not turn'); assert.equal(a.m.lifts(), false, 'whoever has looked around has not clicked'); a.move(40, 0); assert.deepEqual(a.m.take(), { dx: 0, dy: 0 }, 'no button is down'); assert.equal(a.m.needsDrag, false, 'whoever has done it once knows it');
  a.m.press(a.el); await settled(); assert.equal(a.m.lifts(), true, 'pressed and let go without moving: a click'); assert.equal(a.m.press(a.el, 2), false, 'the right button is the game\'s at once'); await settled(); a.move(40, 2); assert.ok(a.m.take().dx >= 40, 'and draws as well'); a.m.lifts(2);
  a.m.press(a.el); await settled(); a.m.take(0.1); assert.equal(a.held.times, 0); a.m.take(0.2); a.m.take(0.2); assert.equal(a.held.times, 1, 'held in one place it is held for the game, once'); a.move(9); assert.ok(a.m.take().dx > 9, 'who fires aims'); assert.equal(a.m.lifts(), false, 'and it is no click when he lets go');
  a.asked.allowed = true; a.m.want(false); a.m.want(true); await settled(); assert.deepEqual([a.m.captured, a.m.refused], [true, false], 'the day it is handed over everything is as usual');
  const none = page(null); none.m.want(true); await settled(); assert.deepEqual([none.m.needsClick, none.m.needsDrag], [false, true], 'a browser that has no such thing'); none.m.press(none.el); none.move(30); assert.ok(none.m.take().dx > 0);
});
test('where the mouse is never handed over, whoever draws the view with one button, as somebody does who aims, fires with the other one at once, and goes on drawing', async (t) => {
  const g = globalThis as any, was = g.Node; g.Node = class {}; t.after(() => { g.Node = was; }); const el = new g.Node(), doc: any = new EventTarget(), m = new MouseCapture(doc, new AbortController().signal, () => {}), draws = (buttons: number): boolean => { doc.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 40, movementY: 0, buttons })); return m.take().dx >= 40; }; doc.pointerLockElement = null; m.attach(el); m.want(true); assert.equal(m.refused, true, 'a browser that has no such thing');
  assert.equal(m.press(el, 2), false); assert.ok(draws(2)); assert.equal(m.press(el, 0), false, 'the shot is heard at once'); assert.ok(draws(3)); assert.equal(m.lifts(0), false, 'and not once more when the button comes up'); assert.ok(draws(2), 'the view still turns'); m.lifts(2);
  assert.equal(m.press(el, 0), true); assert.equal(m.press(el, 2), false, 'the other way round as well'); assert.equal(m.lifts(0), true); m.lifts(2); m.press(el, 0); assert.equal(m.press(el, 0), true, 'the same button once more, which has come up where nobody saw it, is another press'); assert.equal(m.lifts(0), true);
});
test('a tap is no click of a mouse as well, though Safari and Firefox send one after it without saying whose it is', () => {
  const { input, window, frame } = rig({ actions: presets.shooter() as any }), send = (type: string, at: number, o: object = {}) => window.dispatchEvent(Object.assign(Object.defineProperty(new Event(type, { cancelable: true }), 'timeStamp', { value: at }), o)), fires = () => { frame(); return [input.device, input.held('fire' as never) || input.pressed('fire' as never)]; };
  const tap = (at: number, o: object = {}) => { send('pointerdown', at, { pointerType: 'touch' }); send('pointerup', at + 80, { pointerType: 'touch' }); send('mousemove', at + 90, { movementX: 40, movementY: 0, ...o }); send('mousedown', at + 90, { button: 0, ...o }); };
  tap(1000); assert.deepEqual(fires(), ['touch', false], 'as in Safari'); send('mouseup', 1095, { button: 0 }); tap(3000, { sourceCapabilities: { firesTouchEvents: true } }); assert.deepEqual(fires(), ['touch', false], 'as in Chrome'); send('mouseup', 3095, { button: 0, sourceCapabilities: { firesTouchEvents: true } });
  send('mousedown', 5000, { button: 0 }); assert.deepEqual(fires(), ['kbm', true], 'a real mouse later on'); send('mouseup', 5050, { button: 0 }); tap(6000); send('mousedown', 6095, { button: 0, sourceCapabilities: { firesTouchEvents: false } }); assert.deepEqual(fires(), ['kbm', true], 'or at once, where the browser says whose it is');
  send('mouseup', 6200, { button: 0, sourceCapabilities: { firesTouchEvents: false } }); send('mousedown', 9000, { button: 0 }); assert.deepEqual(fires(), ['kbm', true]); tap(9100); send('mouseup', 9195, { button: 0 }); assert.equal(fires()[1], true, 'he taps with the other hand, and the mouse is still down'); send('mouseup', 9400, { button: 0 }); frame(3); assert.equal(fires()[1], false, 'whoever lets go of the mouse right after a tap has let go of it');
});
test('where the mouse is refused, a button ends when nobody holds it any more: let go where nobody saw it, or with another window in front', (t) => {
  const g = globalThis as any, was = g.Node; g.Node = EventTarget; t.after(() => { g.Node = was; });
  const make = () => { const document: any = Object.assign(new EventTarget(), { visibilityState: 'visible', pointerLockElement: null, exitPointerLock() {} }), r = rig({ actions: presets.shooter() as any, env: { document } as any }); r.input.captureMouse(r.window as any); return { ...r, document, move: (buttons: number) => document.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 4, movementY: 0, buttons })), fires: () => r.input.held('fire' as never) }; };
  for (const buttons of [0, 2]) { const a = make(); a.keys.down('MouseLeft'); a.frame(20); assert.ok(a.fires(), 'held in one place it fires'); a.move(buttons); a.frame(2); assert.equal(a.fires(), false, `it came up outside the frame, and ${buttons ? 'another one is down' : 'none is down'}`); }
  const hides = (a: ReturnType<typeof make>): void => { a.document.visibilityState = 'hidden'; a.document.dispatchEvent(new Event('visibilitychange')); };
  for (const away of [(a: ReturnType<typeof make>) => a.keys.blur(), hides]) for (const before of [3, 20]) { const a = make(); a.keys.down('MouseLeft'); a.frame(before); away(a); a.frame(30); assert.equal(a.fires(), false, 'it fires, and nobody is there'); }
});
