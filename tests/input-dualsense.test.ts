import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { DualSense } from '../engine/src/input/dualsense.ts';
import { TriggerEffect } from '../engine/src/input/dualsense-protocol.ts';
import { HapticMixer, looksLikeDualSense } from '../engine/src/input/dualsense-audio.ts';
import { FakeDualSense, FakeHid } from '../engine/src/input/fake-hid.ts';
import { FakePad } from '../engine/src/input/fake.ts';
import { dualSenseSettings } from '../engine/src/input/menu.ts';
import { presets } from '../engine/src/input/presets.ts';
import { explains, near, rig } from './helpers/input.ts';

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
/** Common 47 bytes of a sent packet, whatever the transport. */
const body = (p: { id: number; data: Uint8Array }) => (p.id === 0x31 ? p.data.subarray(2, 49) : p.data);

test('nothing happens before enable(); then one prompt, calibration, and state goes out', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('usb'); hid.picks = [pad];
  const ds = new DualSense(hid);
  ds.light(1, 0, 0); ds.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 7 }));
  await settle(); assert.equal(hid.prompts, 0); assert.equal(pad.sent.length, 0);
  assert.equal(await ds.enable(), true); await ds.idle();
  assert.deepEqual([hid.prompts, ds.on, ds.transport, ds.problem], [1, true, 'usb', '']); assert.deepEqual(pad.asked, [0x05, 0x20]);
  const first = body(pad.sent[0]!); assert.equal(pad.sent[0]!.id, 0x02); assert.equal(pad.sent[0]!.data.length, 47);
  assert.deepEqual([...first.subarray(44)], [255, 0, 0]); assert.deepEqual([...first.subarray(10, 14)], [0x25, 0x24, 0, 6]);
  const n = pad.sent.length; for (let i = 0; i < 100; i++) ds.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 7 }));
  await settle(); assert.equal(pad.sent.length, n, 'the same effect every frame sends nothing');
  assert.equal(await ds.enable(), true); assert.equal(hid.prompts, 1, 'no second prompt');
});
test('restore() is silent, cancel and refusal are explained', async () => {
  const hid = new FakeHid(); const ds = new DualSense(hid);
  assert.equal(await ds.restore(), false); assert.equal(hid.prompts, 0);
  assert.equal(await ds.enable(), false); assert.match(ds.problem, /No controller was chosen/);
  hid.gesture = false; await assert.rejects(ds.enable(), (e: any) => e.name === 'InputError' && /click or button press/.test(e.message) && /onChange/.test(e.fix)); hid.gesture = true;
  const bad = new FakeDualSense('usb'); bad.failOpen = true; hid.picks = [bad]; assert.equal(await ds.enable(), false); assert.match(ds.problem, /plug (it|the controller) in again/);
  const none = new DualSense(undefined); assert.equal(none.supported, false); assert.equal(await none.enable(), false); assert.match(none.problem, /Chrome or Edge on a computer/);
  hid.allowed = [new FakeDualSense('bluetooth'), new FakeDualSense('usb')]; const two = new DualSense(hid); assert.equal(await two.restore(), true); assert.equal(two.transport, 'usb', 'the cable wins');
});
test('a page inside another site may not have the controller: that is said, and nothing is thrown', async () => {
  const hid = Object.assign(new FakeHid(), { getDevices: async () => { throw new DOMException('Access to the feature "hid" is disallowed by permissions policy.', 'SecurityError'); } }), ds = new DualSense(hid as any); let told = 0; ds.onChange = () => told++;
  assert.equal(await ds.restore(), false); assert.equal(await ds.enable(), false); assert.match(ds.problem, /does not let it use the controller/); assert.deepEqual([ds.on, hid.prompts, told], [false, 0, 2]);
});
test('Bluetooth: valid CRC, rising sequence, lights only after the pairing animation', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('bluetooth'); hid.allowed = [pad]; const ds = new DualSense(hid);
  ds.light(0, 0, 1); await ds.restore(); await ds.idle();
  assert.ok(pad.sent.every((p) => !(body(p)[1]! & 4)), 'no colour yet');
  pad.emit({ clock: 5_000_000 }); await settle(); assert.ok(pad.sent.every((p) => !(body(p)[1]! & 4)));
  pad.emit({ clock: 10_300_000 }); await settle(80);
  const claim = pad.sent.findIndex((p) => body(p)[1]! & 8); const colour = pad.sent.findIndex((p) => body(p)[1]! & 4);
  assert.ok(claim >= 0 && colour > claim, `claim ${claim}, colour ${colour}`);
  pad.sent.forEach((p, i) => { assert.equal(p.id, 0x31); assert.equal(p.data.length, 77); assert.equal(p.data[0]! >> 4, i & 15); assert.equal(new DataView(p.data.buffer).getUint32(73, true), crc32(Uint8Array.from([0xa2, 0x31, ...p.data.subarray(0, 73)]))); });
});
test('a running rumble survives light changes, and the coils go back to audio afterwards', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('usb'); hid.allowed = [pad]; const ds = new DualSense(hid); await ds.restore(); await ds.idle(); pad.sent.length = 0;
  ds.rumble(1, 0.5); await ds.idle(); ds.light(0, 1, 0); await ds.idle();
  const light = body(pad.sent.at(-1)!); assert.ok(light[1]! & 4); assert.ok(light[0]! & 2, 'rumble bits ride along'); assert.equal(light[3], 255);
  ds.rumble(0, 0); await ds.idle(); assert.equal(body(pad.sent.at(-1)!)[0]! & 3, 0);
  const n = pad.sent.length; ds.rumble(0, 0); await settle(); assert.equal(pad.sent.length, n);
  pad.firmware = 0x0200; const old = new DualSense(Object.assign(new FakeHid(), { allowed: [pad] })); pad.opened = false; await old.restore(); await old.idle(); old.rumble(1, 0); await old.idle(); assert.equal(body(pad.sent.at(-1)!)[3], 127, 'old firmware gets half strength');
});
test('unplugged and plugged in again: everything the game set comes back', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('usb'); hid.allowed = [pad]; const ds = new DualSense(hid); let changes = 0; ds.onChange = () => changes++;
  await ds.restore(); ds.light(1, 1, 0); ds.player(2); await ds.idle();
  hid.unplug(pad); assert.equal(ds.on, false); ds.trigger('L2', TriggerEffect.feedback({ from: 0, strength: 4 }));
  const again = new FakeDualSense('usb'); hid.plug(again); await settle(); await ds.idle(); assert.equal(ds.on, true);
  const b = body(again.sent[0]!); assert.deepEqual([...b.subarray(43)], [0x2a, 255, 255, 0]); assert.equal(b[21], 0x21); assert.ok(changes >= 3);
  await ds.disable(); assert.equal(ds.on, false); assert.equal(again.opened, false); const last = body(again.sent.at(-1)!); assert.deepEqual([last[10], last[21]], [5, 5], 'triggers are released');
  hid.plug(pad); await settle(); assert.equal(ds.on, false, 'disabled means disabled');
});
test('switched off again before the browser has answered: it stays off, and the controller is let go', async () => {
  for (const slow of ['getDevices', 'open', 5, 32] as const) { const hid = new FakeHid(), pad = new FakeDualSense('usb'); hid.allowed = [pad]; const go = Promise.withResolvers<void>(); if (typeof slow === 'number') { const report = pad.receiveFeatureReport.bind(pad); pad.receiveFeatureReport = async (id) => { if (id === slow) await go.promise; return report(id); }; } else if (slow === 'open') { const open = pad.open.bind(pad); pad.open = async () => { await go.promise; await open(); }; } else { const all = hid.getDevices.bind(hid); hid.getDevices = async () => { await go.promise; return all(); }; }
    const { input } = rig({ actions: {}, ownPad: true, env: { hid } } as any), [row] = dualSenseSettings(input as any) as any[]; row.onChange(true); await settle(5); row.onChange(false); go.resolve(); await settle(); while (pad.opened) await settle(5); assert.deepEqual([input.settings.dualsense, input.dualsense.on, pad.opened], [false, false, false], `${slow}`); assert.equal(await input.dualsense.enable(), true); await input.dualsense.disable(); }
});
test('in a menu triggers and light are free, also for a controller that comes back there; behind it they are as they were, and a new run begins without', async () => {
  const hid = new FakeHid(), pad = new FakeDualSense('usb'); hid.allowed = [pad]; const ds = new DualSense(hid), push = TriggerEffect.feedback({ from: 3, strength: 5 }), now = async (p = pad): Promise<unknown[]> => { await settle(); await ds.idle(); let light: number[] = [], right = 0; for (const s of p.sent) { const b = body(s); if (b[1]! & 4) light = [...b.subarray(44, 47)]; if (b[0]! & 4) right = b[10]!; } return [right, ...light]; };
  await ds.restore(); ds.light(0, 1, 0); ds.trigger('R2', push); assert.deepEqual(await now(), [0x21, 0, 255, 0]); ds.relax(); assert.deepEqual(await now(), [5, 0, 0, 0]); ds.light(0, 0, 1); hid.unplug(pad); const again = new FakeDualSense('usb'); hid.plug(again); assert.deepEqual(await now(again), [5, 0, 0, 0], 'it comes back in the menu');
  ds.resume(); assert.deepEqual(await now(again), [0x21, 0, 0, 255]); ds.light(null); assert.deepEqual(await now(again), [0x21, 0, 0, 0]); ds.glow([1, 0, 0]); assert.deepEqual(await now(again), [0x21, 255, 0, 0]); ds.fresh(); assert.deepEqual(await now(again), [5, 0, 0, 0]); await ds.disable();
});
test('gyro: calibrated, integrated by the sensor clock, drift removed', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('usb'); hid.allowed = [pad]; const ds = new DualSense(hid); await ds.restore();
  let clock = 1000; const tick = 12_000; // 4 ms
  for (let i = 0; i < 500; i++) pad.emit({ clock: (clock += tick), gyro: [10, 5, 9] }); // two seconds still, with a small offset
  near(ds.gyro[0], 0, 0.05); near(ds.accel[1], 1, 0.01); ds.takeTurn();
  for (let i = 0; i < 250; i++) pad.emit({ clock: (clock += tick), gyro: [10, 5 + 1440, 9], accel: [8, 8192, -12] }); // 90 deg/s for one second about the upright axis
  const t = ds.takeTurn()!; near((t.yaw * 180) / Math.PI, 90, 1); near((t.pitch * 180) / Math.PI, 0, 0.5);
  assert.deepEqual(ds.takeTurn(), { yaw: 0, pitch: 0 });
  clock = 4294967296 - 6000; pad.emit({ clock, gyro: [10, 1445, 9] }); ds.takeTurn(); pad.emit({ clock: 6000, gyro: [10, 1445, 9] }); near((ds.takeTurn()!.yaw * 180) / Math.PI, 0.36, 0.02, 'clock wrap-around');
});
test('while WebHID is on, Input reads the pad from it and ignores the frozen Gamepad entry', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('bluetooth'); hid.allowed = [pad]; const frozen = new FakePad(); frozen.stick('left', 1, 0);
  const { input, frame } = rig({ actions: presets.shooter(), pads: [frozen], ownPad: true, env: { hid } });
  frame(); assert.equal(input.vector('move').x, 1);
  await input.dualsense.restore(); frame(); assert.equal(input.vector('move').x, 1, 'until the first report the Gamepad API is used');
  pad.emit({ clock: 1, buttons: [0x08, 0, 0] }); frame(); assert.equal(input.vector('move').x, 0);
  pad.emit({ clock: 2, buttons: [0x28, 0, 0], r2: 255 }); frame(); assert.equal(input.pressed('jump'), true); assert.equal(input.held('fire'), true); assert.equal(input.device, 'pad'); assert.equal(input.pad!.brand, 'playstation');
  pad.emit({ clock: 3, buttons: [0x08, 0, 0x02] }); frame(); assert.equal(input.pressed('map'), true, 'touchpad click, which Linux hides from the Gamepad API');
  input.rumble({ strong: 1, seconds: 0.2 }); frame(); await input.dualsense.idle(); assert.equal(frozen.rumbles.length, 0); assert.ok(pad.sent.some((p) => body(p)[3]! > 0));
  for (let i = 0; i < 25; i++) pad.emit({ clock: 1e6 + i * 12000, gyro: [2, 1440, 1] }); frame(); assert.ok(input.look('look').yaw > 0.05, 'tilting left turns left');
});
test('what a game does with a DualSense is told by what it reads: tilting counts, a press of the touchpad is one more button', () => {
  const { input, frame } = rig({ actions: presets.shooter() }); assert.ok(input.controls('map', 'pad').length); frame(); input.pressed('map'); assert.deepEqual([...input.extras], []); input.look('look'); assert.deepEqual([...input.extras], ['motion']);
});
test('voice coils over Bluetooth: 3 kHz packets at the right pace, silent tail, not while rumbling', async () => {
  const hid = new FakeHid(); const pad = new FakeDualSense('bluetooth'); hid.allowed = [pad]; const ds = new DualSense(hid); assert.equal(ds.wave(() => [1, 1], 0.1), false, 'nothing connected'); await ds.restore(); await ds.idle(); pad.sent.length = 0; const at: number[] = [], out = pad.sendReport.bind(pad); pad.sendReport = (id, data) => { if (id === 0x32) at.push(performance.now()); return out(id, data); };
  assert.equal(ds.wave((t) => [Math.sin(t * 2 * Math.PI * 150), 0], 0.2), true); const sent = () => pad.sent.filter((x) => x.id === 0x32); await settle(400); for (let i = 0; i < 60 && sent().length < 19; i++) await settle(50); await settle(60); const p = sent(); // a busy machine sends late, never less
  assert.ok(p.length >= 19 && p.length <= 25, `${p.length} packets for 0.2 s (18.75 plus a silent tail)`); const took = at[18]! - at[0]!; assert.ok(took > 120, `the first 19 packets, 0.2 s of trembling, went out within ${took.toFixed(0)} ms`);
  p.forEach((x, i) => { assert.equal(x.data.length, 141); assert.equal(x.data[9], i); assert.equal(new DataView(x.data.buffer).getUint32(137, true), crc32(Uint8Array.from([0xa2, 0x32, ...x.data.subarray(0, 137)]))); });
  const pcm = (x: { data: Uint8Array }) => new Int8Array(x.data.buffer, 12, 64); assert.ok(pcm(p[3]!).some((v) => Math.abs(v) > 60)); assert.ok(pcm(p.at(-1)!).every((v) => v === 0));
  ds.rumble(1, 0); assert.equal(ds.wave(() => [1, 1], 0.1), false); explains(() => ds.wave(null as any, 1), /needs a function/, /Math\.sin/); assert.equal(ds.firmware, '6.30');
});
test('switched on once, the extras come back on the next visit without a prompt', async () => {
  const hid = new FakeHid(); hid.allowed = [new FakeDualSense('usb')]; const data = new Map([['g', '{"settings":{"dualsense":true}}']]); const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  const { input } = rig({ actions: presets.shooter(), storageKey: 'g', ownPad: true, env: { hid, storage } }); await settle(); assert.equal(input.dualsense.on, true); assert.equal(hid.prompts, 0);
  const own = () => ({ hid: Object.assign(new FakeHid(), { allowed: [new FakeDualSense('usb')] }) }), off = rig({ actions: presets.shooter(), ownPad: true, env: own() }); await settle(); assert.equal(off.input.dualsense.on, false, 'off until the player asks');
  const usual = rig({ actions: presets.shooter(), settings: { dualsense: true }, env: { hid: new Proxy({}, { get: () => assert.fail('a game without ownPad used WebHID') }) as any } }); await settle(); assert.equal(await usual.input.dualsense.enable(), false); assert.equal(usual.input.dualsense.on, false);
});
test('misuse and helpers', () => {
  const ds = new DualSense(new FakeHid());
  explains(() => ds.trigger('R1' as any, TriggerEffect.off()), /not a trigger/, /'L2' or 'R2'/);
  explains(() => ds.trigger('R2', { mode: 'weapon' } as any), /instead of an effect/, /TriggerEffect\.weapon/);
  ds.light(255, 0, 0); explains(() => ds.light(-1, 0, 0), /light red is -1/, /0 to 1/); explains(() => ds.micLight('blink' as any), /micLight/, /'pulse'/); explains(() => ds.sound('tv' as any, 1), /sound\('tv'\)/, /'speaker'/);
  assert.ok(looksLikeDualSense('Speakers (DualSense Wireless Controller)') && looksLikeDualSense('Wireless Controller Analog Surround 4.0') && !looksLikeDualSense('Xbox Wireless Headset'));
  const m = new HapticMixer(); m.play((t) => (t < 0.02 ? [Math.sin(t * 2 * Math.PI * 150), 0] : null));
  const blocks = [m.block(), m.block(), m.block()]; assert.equal(blocks[0]!.length, 64); assert.ok(blocks[0]!.some((v) => v > 80)); assert.ok(blocks[2]!.every((v) => v === 0)); assert.equal(m.busy, false);
  assert.ok(blocks[0]!.every((v, i) => i % 2 === 0 || v === 0), 'left only');
});
