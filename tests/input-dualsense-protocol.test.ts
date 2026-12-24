import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { TriggerEffect as T, bluetoothHapticPacket, bluetoothPacket, encodeOutput, hidCrc, parseCalibration, parseReport, playerLights, transportOf, usbPacket, NOMINAL, applyCalibration, parseFirmware } from '../engine/src/input/dualsense-protocol.ts';
import { PAD_BUTTONS, PAD_EXTRA_BUTTONS } from '../engine/src/input/controls.ts';
import { FakeDualSense } from '../engine/src/input/fake-hid.ts';

const hex = (s: string) => Uint8Array.from(s.trim().split(/\s+/).map((x) => parseInt(x, 16)));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const names = [...PAD_BUTTONS, ...PAD_EXTRA_BUTTONS];
const down = (r: { buttons: number[] }) => names.filter((_, i) => r.buttons[i]! > 0);

// A real USB report from a pad lying on a desk, published in the nondebug/dualsense README (byte 0 is the report ID).
const REAL_USB = hex(`01 7e 81 84 84 00 00 4b 08 00 00 00 ac 0a af 14
 f2 ff 0a 00 f2 ff b8 ff ff 1d 9e 08 da 8f e8 ae
 1b fc 3e 00 26 f9 7f 87 0b bd 09 09 00 00 00 00
 00 92 a0 e8 ae 29 08 00 b0 7e c8 76 f8 cc a2 2b`);

test('CRC matches zlib, an independent implementation', () => {
  for (const [header, id, n] of [[0xa2, 0x31, 73], [0xa1, 0x31, 73], [0xa2, 0x32, 137], [0x53, 0x08, 42]] as const) {
    const data = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);
    assert.equal(hidCrc(header, id, data, n), crc32(Uint8Array.from([header, id, ...data])));
  }
  // Other projects start from the constant ~0xEADA2D49: it is the CRC state after the single header byte 0xA2.
  assert.equal(crc32(Uint8Array.from([0xa2])), 0xeada2d49);
});

test('a captured real USB report reads as a pad at rest on a table', () => {
  const r = parseReport('usb', REAL_USB[0]!, view(REAL_USB.subarray(1)))!;
  assert.ok(r.axes.every((a) => Math.abs(a) < 0.04), String(r.axes));
  assert.deepEqual(down(r), []);
  const f = r.full!;
  assert.deepEqual(f.gyro, [-14, 10, -14]);
  assert.deepEqual(f.accel, [-72, 7679, 2206]);
  const g = Math.hypot(...applyCalibration(f.accel, NOMINAL.accel));
  assert.ok(g > 0.95 && g < 1.0, `gravity ${g}`);
  assert.equal(f.temperature, 27);
  assert.deepEqual(f.touches, []);
  assert.deepEqual(f.battery, { level: 1, state: 'full' });
  assert.equal(f.clock, 0xaee88fda);
  assert.equal(f.headphones, false);
});

test('the short Bluetooth report has sticks and buttons only, also when Windows pads it', () => {
  const real = hex('7d 7e 83 82 08 00 00 00 00');
  for (const len of [9, 77]) {
    const b = new Uint8Array(len); b.set(real);
    const r = parseReport('bluetooth', 0x01, view(b))!;
    assert.equal(r.full, null); assert.deepEqual(down(r), []); assert.ok(r.axes.every((a) => Math.abs(a) < 0.05));
  }
  const r = parseReport('bluetooth', 0x01, view(hex('80 80 80 80 24 2a 01 ff 40')))!;
  assert.deepEqual(down(r).sort(), ['R1', 'R2', 'cross', 'down', 'options', 'L2', 'ps'].sort());
});

test('every button bit lands on its name', () => {
  const pad = new FakeDualSense('usb');
  const got = (buttons: [number, number, number]) => { let r: any; pad.addEventListener('inputreport', (e: any) => { r = parseReport('usb', e.reportId, e.data); }, { once: true }); pad.emit({ buttons }); return down(r); };
  const expect: [[number, number, number], string][] = [
    [[0x18, 0, 0], 'square'], [[0x28, 0, 0], 'cross'], [[0x48, 0, 0], 'circle'], [[0x88, 0, 0], 'triangle'],
    [[8, 0x01, 0], 'L1'], [[8, 0x02, 0], 'R1'], [[8, 0x04, 0], 'L2'], [[8, 0x08, 0], 'R2'], [[8, 0x10, 0], 'create'], [[8, 0x20, 0], 'options'], [[8, 0x40, 0], 'L3'], [[8, 0x80, 0], 'R3'],
    [[8, 0, 0x01], 'ps'], [[8, 0, 0x02], 'touchpad'], [[8, 0, 0x04], 'mic'], [[8, 0, 0x10], 'fnLeft'], [[8, 0, 0x20], 'fnRight'], [[8, 0, 0x40], 'paddleLeft'], [[8, 0, 0x80], 'paddleRight'],
  ];
  for (const [b, name] of expect) assert.deepEqual(got(b), [name]);
  const hats = ['up', 'up right', 'right', 'down right', 'down', 'down left', 'left', 'up left', ''];
  hats.forEach((h, i) => assert.deepEqual(got([i, 0, 0]).sort(), h.split(' ').filter(Boolean).sort()));
});

test('touch points, triggers, battery states', () => {
  const pad = new FakeDualSense('usb'); let r: any;
  pad.addEventListener('inputreport', (e: any) => { r = parseReport('usb', e.reportId, e.data); });
  pad.emit({ touches: [[5, 1919, 1079], [6, 960, 540]], rightTrigger: 0x24, leftTrigger: 0x13, power: 0x17, r2: 128 });
  assert.deepEqual(r.full.touches[0], { id: 5, x: 1, y: 1 });
  assert.ok(Math.abs(r.full.touches[1].x - 0.5) < 0.01 && Math.abs(r.full.touches[1].y - 0.5) < 0.01);
  assert.deepEqual(r.full.right, { zone: 4, phase: 2 }); assert.deepEqual(r.full.left, { zone: 3, phase: 1 });
  assert.deepEqual(r.full.battery, { level: 0.75, state: 'charging' });
  assert.ok(Math.abs(r.buttons[7] - 0.502) < 0.001);
  pad.emit({ power: 0xb3 }); assert.equal(r.full.battery.state, 'fault');
});

test('Bluetooth 0x31: same content one byte later, bad CRC and microphone packets are dropped', () => {
  const pad = new FakeDualSense('bluetooth'); let r: any = 'none';
  pad.addEventListener('inputreport', (e: any) => { r = parseReport('bluetooth', e.reportId, e.data); });
  pad.emit({ sticks: [0, 255, 128, 128], buttons: [0x28, 0, 0] });
  assert.deepEqual(r.axes.slice(0, 2), [-1, 1]); assert.deepEqual(down(r), ['cross']);
  pad.emit({}, { breakCrc: true }); assert.equal(r, null);
  const mic = new Uint8Array(77); mic[0] = 0x02; assert.equal(parseReport('bluetooth', 0x31, view(mic)), null);
});

test('calibration turns counts into degrees per second and g, and ignores nonsense', () => {
  const c = parseCalibration(new FakeDualSense().calibration);
  assert.equal(c.factory, true);
  // By definition of the block: the "plus" count is 540 deg/s, the "minus" count is -540 deg/s.
  const plus = applyCalibration([8642, 8637, 8641], c.gyro); const minus = applyCalibration([-8638, -8643, -8639], c.gyro);
  for (let i = 0; i < 3; i++) { assert.ok(Math.abs(plus[i]! - 540) < 0.5, String(plus)); assert.ok(Math.abs(minus[i]! + 540) < 0.5, String(minus)); }
  assert.deepEqual(applyCalibration([2, -3, 1], c.gyro).map((v) => Math.abs(Math.round(v * 1e6))), [0, 0, 0]);
  assert.ok(applyCalibration([8200, 8192, 8180], c.accel).every((v) => Math.abs(v - 1) < 1e-9));
  assert.equal(parseCalibration(new DataView(new ArrayBuffer(41))), NOMINAL);
  const zero = new DataView(new ArrayBuffer(41)); zero.setUint8(0, 5); assert.equal(parseCalibration(zero), NOMINAL, 'a clone that sends zeros must not divide by zero');
});

// The packing is checked against a slow, obvious re-statement: strengths as a string of bits, three per zone.
function packed(strength: number[]): number[] {
  let active = ''; let force = '';
  for (const s of strength) { active = (s > 0 ? '1' : '0') + active; force = (s > 0 ? (s - 1).toString(2).padStart(3, '0') : '000') + force; }
  const bytes = (bits: string, n: number) => { const b = bits.padStart(n * 8, '0'); return Array.from({ length: n }, (_, i) => parseInt(b.slice((n - 1 - i) * 8, (n - i) * 8), 2)); };
  return [...bytes(active, 2), ...bytes(force, 4)];
}
const eq = (a: Uint8Array, mode: number, p: number[]) => assert.deepEqual([...a], [mode, ...p, ...Array(10 - p.length).fill(0)]);

test('trigger effects, official modes', () => {
  eq(T.off(), 0x05, []);
  for (let from = 0; from < 10; from++) for (let s = 1; s <= 8; s++) {
    const z = Array.from({ length: 10 }, (_, i) => (i >= from ? s : 0));
    eq(T.feedback({ from, strength: s }), 0x21, packed(z));
    eq(T.vibration({ from, strength: s, hertz: 30 }), 0x26, [...packed(z), 0, 0, 30]);
  }
  eq(T.feedback({ from: 0, strength: 8 }), 0x21, [0xff, 0x03, 0xff, 0xff, 0xff, 0x3f]); // written out by hand once
  eq(T.weapon({ from: 2, to: 5, strength: 7 }), 0x25, [0b00100100, 0, 6]);
  eq(T.weapon({ from: 7, to: 8, strength: 1 }), 0x25, [0x80, 0x01, 0]);
  assert.equal(T.weapon({ from: 2, to: 5, strength: 7 }).breakPoint, 0.55);
  const mixed = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8];
  eq(T.feedbackZones(mixed), 0x21, packed(mixed)); eq(T.vibrationZones(12, mixed), 0x26, [...packed(mixed), 0, 0, 12]);
  eq(T.slope({ from: 1, to: 8, startStrength: 1, endStrength: 8 }), 0x21, packed([0, 1, 2, 3, 4, 5, 6, 7, 8, 8]));
  eq(T.slope({ from: 0, to: 9, startStrength: 8, endStrength: 1 }), 0x21, packed([8, 7, 6, 6, 5, 4, 3, 3, 2, 1]));
  eq(T.feedbackZones(Array(10).fill(0)), 0x05, []);
});
test('trigger effects, leftover firmware modes', () => {
  eq(T.bow({ from: 1, to: 4, strength: 5, snap: 8 }), 0x22, [0b10010, 0, 4 | (7 << 3)]);
  eq(T.galloping({ from: 0, to: 9, firstFoot: 2, secondFoot: 5, hertz: 3 }), 0x23, [1, 2, 5 | (2 << 3), 3]);
  eq(T.machine({ from: 1, to: 9, strengthA: 7, strengthB: 1, hertz: 20, tenths: 5 }), 0x27, [2, 2, 7 | (1 << 3), 20, 5]);
});
test('wrong trigger numbers explain themselves', () => {
  const say = (f: () => unknown, re: RegExp) => assert.throws(f, (e: Error) => e.name === 'InputError' && re.test(e.message) && /Fix: /.test(e.message));
  say(() => T.weapon({ from: 1, to: 5, strength: 3 }), /weapon from is 1/);
  say(() => T.weapon({ from: 4, to: 4, strength: 3 }), /Let "to" be a whole number from 5 to 8/);
  say(() => T.feedback({ from: 3, strength: 0 }), /strength is 0/);
  say(() => T.feedback({ from: 0.5, strength: 3 }), /whole number/);
  say(() => T.vibration({ from: 0, strength: 3, hertz: 300 }), /hertz is 300/);
  say(() => T.feedbackZones([1, 2, 3]), /ten strengths, got 3/);
});

test('output report: only the parts that are set are marked valid', () => {
  assert.ok(encodeOutput({}, true).every((b) => b === 0));
  assert.equal(encodeOutput({}, true).length, 47);
  const light = encodeOutput({ light: [1, 0.5, 0] }, true);
  assert.deepEqual([light[0], light[1], light[38]], [0, 0x04, 0]); assert.deepEqual([...light.subarray(44)], [255, 128, 0]);
  const v2 = encodeOutput({ rumble: { strong: 1, weak: 0.5 } }, true);
  assert.deepEqual([v2[0], v2[38], v2[2], v2[3]], [0x02, 0x04, 128, 255]);
  const v1 = encodeOutput({ rumble: { strong: 1, weak: 0.5 } }, false);
  assert.deepEqual([v1[0], v1[38], v1[2], v1[3]], [0x03, 0, 64, 127]);
  assert.ok(encodeOutput({ rumble: 'audio' }, true).every((b) => b === 0), 'handing the coils back is an all-zero packet');
  const t = encodeOutput({ right: T.weapon({ from: 2, to: 5, strength: 7 }), left: T.off() }, true);
  assert.equal(t[0], 0x0c); assert.deepEqual([...t.subarray(10, 14)], [0x25, 0x24, 0, 6]); assert.equal(t[21], 0x05);
  const p = encodeOutput({ players: playerLights(2), micLight: 2 }, true);
  assert.deepEqual([p[1], p[43], p[8]], [0x11, 0x2a, 2]);
  const s = encodeOutput({ sound: { to: 'speaker', volume: 1 } }, true);
  assert.deepEqual([s[0], s[1], s[5], s[7], s[37]], [0xb0, 0x80, 0x64, 0x30, 2]);
  assert.equal(usbPacket(light).reportId, 0x02);
});
test('Bluetooth output: header, sequence, CRC', () => {
  const p = bluetoothPacket(encodeOutput({ light: [0, 0, 1] }, true), 17);
  assert.equal(p.reportId, 0x31); assert.equal(p.data.length, 77);
  assert.deepEqual([p.data[0], p.data[1], p.data[3], p.data[48]], [0x10, 0x10, 0x04, 255]);
  assert.equal(view(p.data).getUint32(73, true), crc32(Uint8Array.from([0xa2, 0x31, ...p.data.subarray(0, 73)])));
  const h = bluetoothHapticPacket(new Int8Array(64).fill(-1), 3, 300);
  assert.equal(h.data.length, 141); assert.deepEqual([...h.data.subarray(0, 13)], [0x30, 0x91, 7, 0xfe, 0, 0, 0, 0, 0xff, 44, 0x92, 64, 255]);
  assert.equal(view(h.data).getUint32(137, true), crc32(Uint8Array.from([0xa2, 0x32, ...h.data.subarray(0, 137)])));
});
test('transport is told apart by the declared reports', () => {
  assert.equal(transportOf(new FakeDualSense('usb').collections), 'usb');
  assert.equal(transportOf(new FakeDualSense('bluetooth').collections), 'bluetooth');
  assert.equal(transportOf([{ outputReports: [{ reportId: 5 }] }]), null);
  const fw = new DataView(new ArrayBuffer(64)); fw.setUint8(0, 0x20); fw.setUint16(44, 0x0224, true); assert.equal(parseFirmware(fw)!.updateVersion, 0x0224);
});
