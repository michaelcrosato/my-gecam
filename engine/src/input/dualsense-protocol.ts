// DualSense HID reports as pure functions. No browser objects, so every byte can be tested in Node.
// Offsets were cross-checked against Linux hid-playstation, SDL, dualsensectl, pydualsense, nondebug/dualsense and the
// Game Controller Collective wiki; REPORT.md lists where they disagree. Trigger packing follows Nielk1's MIT notes (rev 6).
import type { HubEffect } from '../core/hub-settings.ts';
import { InputError, needInt, needNumber } from './errors.ts';

export const SONY = 0x054c;
export const DUALSENSE = 0x0ce6;
export const DUALSENSE_EDGE = 0x0df2;
export const HID_FILTERS = [
  { vendorId: SONY, productId: DUALSENSE, usagePage: 0x01, usage: 0x05 },
  { vendorId: SONY, productId: DUALSENSE_EDGE, usagePage: 0x01, usage: 0x05 },
];
export type Transport = 'usb' | 'bluetooth';

// ---- CRC32 (Bluetooth only) --------------------------------------------------------------------------------------
const CRC = /* @__PURE__ */ new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
/** IEEE CRC-32 over the HIDP header byte (0xA1 input, 0xA2 output, 0xA3 feature in, 0x53 feature out), the report ID, then the data. */
export function hidCrc(header: number, reportId: number, data: Uint8Array, length: number): number {
  let c = 0xffffffff;
  c = CRC[(c ^ header) & 255]! ^ (c >>> 8);
  c = CRC[(c ^ reportId) & 255]! ^ (c >>> 8);
  for (let i = 0; i < length; i++) c = CRC[(c ^ data[i]!) & 255]! ^ (c >>> 8);
  return ~c >>> 0;
}
export function sealCrc(header: number, reportId: number, data: Uint8Array): Uint8Array {
  new DataView(data.buffer, data.byteOffset).setUint32(data.length - 4, hidCrc(header, reportId, data, data.length - 4), true);
  return data;
}

// ---- input -------------------------------------------------------------------------------------------------------
export interface Touch { id: number; /** 0 left .. 1 right */ x: number; /** 0 top .. 1 bottom */ y: number }
export interface TriggerFeedback { /** Zone 0..9 the trigger motor stands at. */ zone: number; /** 0 before the effect, 1 inside it, 2 after a weapon effect broke (the shot). */ phase: number }
export interface DualSenseReport {
  /** Like Gamepad.axes: left x, left y, right x, right y; y is positive downwards. */
  axes: [number, number, number, number];
  /** 0..1 in PAD_BUTTONS then PAD_EXTRA_BUTTONS order (23 values). */
  buttons: number[];
  /** Absent in the short Bluetooth report (0x01), which has sticks and buttons only. */
  full: null | {
    gyro: [number, number, number]; accel: [number, number, number];
    /** Sensor clock, one tick is 1/3 microsecond, wraps at 2^32. */
    clock: number;
    temperature: number; touches: Touch[];
    left: TriggerFeedback; right: TriggerFeedback;
    battery: { level: number; state: 'draining' | 'charging' | 'full' | 'fault' };
    headphones: boolean; headsetMic: boolean; micMuted: boolean;
  };
}
/**
 * The WebHID event.data starts after the report ID. USB 0x01 has 63 bytes, Bluetooth 0x31 has 77, Bluetooth 0x01 has 9
 * (Windows pads it), so the transport has to be known: 0x01 means two different layouts.
 */
export function parseReport(transport: Transport, reportId: number, d: DataView): DualSenseReport | null {
  if (transport === 'usb') return reportId === 0x01 && d.byteLength >= 63 ? parseFull(d, 0) : null;
  if (reportId === 0x31 && d.byteLength >= 77) {
    const flags = d.getUint8(0);
    if (!(flags & 1) && flags & 2) return null; // microphone audio, not controls
    const bytes = new Uint8Array(d.buffer, d.byteOffset, 77);
    if (hidCrc(0xa1, 0x31, bytes, 73) !== d.getUint32(73, true)) return null;
    return parseFull(d, 1);
  }
  if (reportId === 0x01 && d.byteLength >= 9) {
    return { axes: sticks(d, 0), buttons: buttons(d.getUint8(4), d.getUint8(5), d.getUint8(6) & 3, d.getUint8(7), d.getUint8(8)), full: null };
  }
  return null;
}
const stick = (v: number): number => Math.max(-1, Math.min(1, (v - 128) / 127));
const sticks = (d: DataView, o: number): [number, number, number, number] => [stick(d.getUint8(o)), stick(d.getUint8(o + 1)), stick(d.getUint8(o + 2)), stick(d.getUint8(o + 3))];
const bit = (v: number, n: number): number => (v >> n) & 1;
function buttons(a: number, b: number, c: number, l2: number, r2: number): number[] {
  const hat = a & 15; // 0 up, clockwise in eighths, 8 released
  const analog = (v: number, pressed: number): number => (v === 0 && pressed ? 1 : v / 255); // some third-party pads only send the bit
  return [
    bit(a, 5), bit(a, 6), bit(a, 4), bit(a, 7), bit(b, 0), bit(b, 1), analog(l2, bit(b, 2)), analog(r2, bit(b, 3)), bit(b, 4), bit(b, 5), bit(b, 6), bit(b, 7),
    +(hat === 7 || hat === 0 || hat === 1), +(hat >= 3 && hat <= 5), +(hat >= 5 && hat <= 7), +(hat >= 1 && hat <= 3), bit(c, 0), bit(c, 1),
    bit(c, 2), bit(c, 4), bit(c, 5), bit(c, 6), bit(c, 7),
  ];
}
function parseFull(d: DataView, o: number): DualSenseReport {
  const u8 = (i: number): number => d.getUint8(o + i);
  const i16 = (i: number): number => d.getInt16(o + i, true);
  const touches: Touch[] = [];
  for (const t of [32, 36]) {
    if (u8(t) & 0x80) continue;
    touches.push({ id: u8(t) & 0x7f, x: Math.min(1, (u8(t + 1) | ((u8(t + 2) & 15) << 8)) / 1919), y: Math.min(1, ((u8(t + 2) >> 4) | (u8(t + 3) << 4)) / 1079) });
  }
  const power = u8(52) >> 4;
  const cells = u8(52) & 15;
  return {
    axes: sticks(d, o), buttons: buttons(u8(7), u8(8), u8(9), u8(4), u8(5)),
    full: {
      gyro: [i16(15), i16(17), i16(19)], accel: [i16(21), i16(23), i16(25)], clock: d.getUint32(o + 27, true), temperature: d.getInt8(o + 31), touches,
      right: { zone: u8(41) & 15, phase: u8(41) >> 4 }, left: { zone: u8(42) & 15, phase: u8(42) >> 4 },
      battery: { level: power === 2 ? 1 : Math.min(1, cells / 10 + 0.05), state: power === 0 ? 'draining' : power === 1 ? 'charging' : power === 2 ? 'full' : 'fault' },
      headphones: !!bit(u8(53), 0), headsetMic: !!bit(u8(53), 1), micMuted: !!bit(u8(53), 2),
    },
  };
}

// ---- motion calibration, feature report 0x05 (41 bytes, byte 0 is the report ID) -----------------------------------
export interface AxisCalibration { bias: number; scale: number }
export interface Calibration { /** degrees per second */ gyro: AxisCalibration[]; /** g */ accel: AxisCalibration[]; factory: boolean }
export const NOMINAL: Calibration = { gyro: [0, 1, 2].map(() => ({ bias: 0, scale: 1 / 16 })), accel: [0, 1, 2].map(() => ({ bias: 0, scale: 1 / 8192 })), factory: false };

export function parseCalibration(d: DataView): Calibration {
  if (d.byteLength < 35 || d.getUint8(0) !== 0x05) return NOMINAL;
  const s = (i: number): number => d.getInt16(i, true);
  const speed2x = s(19) + s(21);
  const gyro = [0, 1, 2].map((a) => {
    const bias = s(1 + a * 2);
    return { bias, scale: speed2x / (Math.abs(s(7 + a * 4) - bias) + Math.abs(s(9 + a * 4) - bias)) };
  });
  const accel = [0, 1, 2].map((a) => {
    const plus = s(23 + a * 4); const minus = s(25 + a * 4);
    return { bias: (plus + minus) / 2, scale: 2 / (plus - minus) };
  });
  // Clones and worn pads return nonsense; SDL ignores the block in that case and so do we.
  const sane = (c: AxisCalibration, nominal: number): boolean => Number.isFinite(c.scale) && Math.abs(c.bias) <= 1024 && Math.abs(1 - c.scale / nominal) <= 0.5;
  return gyro.every((c) => sane(c, 1 / 16)) && accel.every((c) => sane(c, 1 / 8192)) ? { gyro, accel, factory: true } : NOMINAL;
}
export const applyCalibration = (raw: readonly number[], c: readonly AxisCalibration[]): [number, number, number] =>
  [0, 1, 2].map((i) => (raw[i]! - c[i]!.bias) * c[i]!.scale) as [number, number, number];

/** Feature report 0x20: bytes 44..45 hold the update version; 2.24 (0x0224) brought the better rumble emulation. */
export function parseFirmware(d: DataView): { updateVersion: number; hardware: number } | null {
  return d.byteLength >= 46 && d.getUint8(0) === 0x20 ? { updateVersion: d.getUint16(44, true), hardware: d.getUint32(24, true) } : null;
}

// ---- adaptive triggers: 11 bytes, first the mode, then its parameters ----------------------------------------------
/** What the controller itself understands, and `as`: the nearest effect 52in1 has, for a page that reaches the controller only through it. */
export type TriggerBytes = Uint8Array & { readonly breakPoint?: number; readonly as?: HubEffect | null };
const made = (mode: number, p: readonly number[], as: HubEffect | null, breakPoint?: number): TriggerBytes => {
  const b = new Uint8Array(11); b[0] = mode; b.set(p, 1);
  return Object.assign(b, breakPoint === undefined ? { as } : { as, breakPoint });
};
/** Tenths of the way and strengths of 1 to 8 as 52in1 counts them, 0..1; it turns them back into the same numbers. */
const resist = (from: number, strength: number): HubEffect => ({ kind: 'resist', from: from / 9, strength: strength / 8 });
const vibrate = (from: number, strength: number, frequency: number): HubEffect => ({ kind: 'vibrate', from: from / 9, strength: strength / 8, frequency });
const pull = (from: number, to: number, strength: number): HubEffect => ({ kind: 'weapon', from: from / 9, to: to / 9, strength: strength / 8 });
const mean = (s: readonly number[]): number => { const on = s.filter((v) => v > 0); return on.reduce((a, b) => a + b, 0) / on.length; };
const pair = (a: number, b: number): [number, number] => { const m = (1 << a) | (1 << b); return [m & 255, m >> 8]; };
/** Ten zones along the trigger's travel; strengths 1..8 are stored as 0..7 in three bits each, 0 leaves the zone free. */
function zones(strength: readonly number[]): number[] {
  let active = 0; let force = 0;
  strength.forEach((s, i) => { if (s > 0) { active |= 1 << i; force |= ((s - 1) & 7) << (3 * i); } });
  return [active & 255, active >> 8, force & 255, (force >>> 8) & 255, (force >>> 16) & 255, (force >>> 24) & 255];
}
const ten = (what: string, v: readonly number[]): readonly number[] => {
  if (!Array.isArray(v) || v.length !== 10) throw new InputError(`${what} needs ten strengths, got ${Array.isArray(v) ? v.length : JSON.stringify(v)}.`, `Pass one number 0..8 for each tenth of the trigger's travel, for example [0,0,0,3,3,5,5,7,7,8].`);
  v.forEach((s, i) => needInt(`${what} zone ${i}`, s, 0, 8)); return v;
};
const span = (what: string, from: number, to: number, lo: number, hi: number): void => {
  needInt(`${what} from`, from, lo, hi - 1);
  if (!Number.isInteger(to) || to <= from || to > hi) throw new InputError(`${what} runs from ${from} to ${to}.`, `Let "to" be a whole number from ${from + 1} to ${hi}.`);
};
/**
 * Effects for input.dualsense.trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 7 })).
 * Positions are tenths of the travel (0 released, 9 fully pulled); strengths go from 1 (faint) to 8 (hard to pull).
 */
export const TriggerEffect = {
  off: (): TriggerBytes => made(0x05, [], null),
  /** Constant resistance from a point on: brake pedal, heavy door, tired spring. */
  feedback({ from, strength }: { from: number; strength: number }): TriggerBytes {
    needInt('feedback from', from, 0, 9); needInt('feedback strength', strength, 1, 8);
    return made(0x21, zones(Array.from({ length: 10 }, (_, i) => (i >= from ? strength : 0))), resist(from, strength));
  },
  /** Resistance that suddenly gives way, like a gun's trigger or a camera's record button. Fires at `breakPoint`. */
  weapon({ from, to, strength }: { from: number; to: number; strength: number }): TriggerBytes {
    span('weapon', from, to, 2, 8); needInt('weapon strength', strength, 1, 8);
    return made(0x25, [...pair(from, to), strength - 1], pull(from, to, strength), (to + 0.5) / 10);
  },
  /** Buzz from a point on: automatic fire, ABS, a rev limiter. */
  vibration({ from, strength, hertz }: { from: number; strength: number; hertz: number }): TriggerBytes {
    needInt('vibration from', from, 0, 9); needInt('vibration strength', strength, 1, 8); needInt('vibration hertz', hertz, 1, 255);
    return made(0x26, [...zones(Array.from({ length: 10 }, (_, i) => (i >= from ? strength : 0))), 0, 0, hertz], vibrate(from, strength, hertz));
  },
  /** Resistance that grows or eases between two points: a pedal that stiffens. */
  slope({ from, to, startStrength, endStrength }: { from: number; to: number; startStrength: number; endStrength: number }): TriggerBytes {
    span('slope', from, to, 0, 9); needInt('slope startStrength', startStrength, 1, 8); needInt('slope endStrength', endStrength, 1, 8);
    return made(0x21, zones(Array.from({ length: 10 }, (_, i) => (i < from ? 0 : i > to ? endStrength : roundEven(startStrength + ((endStrength - startStrength) * (i - from)) / (to - from))))), resist(from, (startStrength + endStrength) / 2));
  },
  /** A strength for each tenth of the travel. */
  feedbackZones(strength: readonly number[]): TriggerBytes { const z = zones(ten('feedbackZones', strength)); return z[0]! + z[1]! ? made(0x21, z, resist(strength.findIndex((s) => s > 0), mean(strength))) : TriggerEffect.off(); },
  /** A buzz strength for each tenth of the travel, one frequency. */
  vibrationZones(hertz: number, strength: readonly number[]): TriggerBytes {
    needInt('vibrationZones hertz', hertz, 1, 255); const z = zones(ten('vibrationZones', strength));
    return z[0]! + z[1]! ? made(0x26, [...z, 0, 0, hertz], vibrate(strength.findIndex((s) => s > 0), mean(strength), hertz)) : TriggerEffect.off();
  },
  // The next three are leftovers in the firmware, not in Sony's own library. They work today and may disappear.
  /** Weapon with a snap back. */
  bow({ from, to, strength, snap }: { from: number; to: number; strength: number; snap: number }): TriggerBytes {
    span('bow', from, to, 0, 8); needInt('bow strength', strength, 1, 8); needInt('bow snap', snap, 1, 8);
    return made(0x22, [...pair(from, to), (strength - 1) | ((snap - 1) << 3)], pull(from, to, strength));
  },
  /** Two beats per cycle; only readable at a few hertz. */
  galloping({ from, to, firstFoot, secondFoot, hertz }: { from: number; to: number; firstFoot: number; secondFoot: number; hertz: number }): TriggerBytes {
    span('galloping', from, to, 0, 9); needInt('galloping firstFoot', firstFoot, 0, 6); needInt('galloping secondFoot', secondFoot, firstFoot + 1, 7); needInt('galloping hertz', hertz, 1, 255);
    return made(0x23, [...pair(from, to), secondFoot | (firstFoot << 3), hertz], vibrate(from, secondFoot + 1, hertz));
  },
  /** Buzz that swings between two strengths (0..7) every `tenths` of a second. */
  machine({ from, to, strengthA, strengthB, hertz, tenths }: { from: number; to: number; strengthA: number; strengthB: number; hertz: number; tenths: number }): TriggerBytes {
    span('machine', from, to, 1, 9); needInt('machine strengthA', strengthA, 0, 7); needInt('machine strengthB', strengthB, 0, 7); needInt('machine hertz', hertz, 1, 255); needInt('machine tenths', tenths, 0, 255);
    return made(0x27, [...pair(from, to), strengthA | (strengthB << 3), hertz, tenths], vibrate(from, (strengthA + strengthB) / 2 + 1, hertz));
  },
};
function roundEven(v: number): number { const f = Math.floor(v); const r = v - f; return r > 0.5 || (r === 0.5 && f % 2 === 1) ? f + 1 : f; }

// ---- output ------------------------------------------------------------------------------------------------------
/** Only what is present is touched: the report carries "valid" bits, so other settings on the pad stay as they are. */
export interface Output {
  /** 0..1. Switches the coils from audio to rumble emulation; use 'audio' to hand them back. */
  rumble?: { strong: number; weak: number } | 'audio';
  light?: readonly [number, number, number];
  /** Bits 0..4, left to right. Newer pads mirror them, so use playerLights(). */
  players?: number;
  micLight?: 0 | 1 | 2;
  left?: TriggerBytes; right?: TriggerBytes;
  /** Where sound goes and how loud, 0..1. */
  sound?: { to: 'speaker' | 'headphones' | 'both'; volume: number };
  /** One-shot after a Bluetooth connection: take the light bar away from the firmware's pairing animation. */
  claimLights?: boolean;
}
export const playerLights = (player: number): number => [0, 0x04, 0x0a, 0x15, 0x1b][needInt('player', player, 0, 4)]!;

/** The 47 bytes USB report 0x02 and Bluetooth report 0x31 have in common. */
export function encodeOutput(o: Output, improvedRumble: boolean): Uint8Array {
  const b = new Uint8Array(47);
  if (o.rumble && o.rumble !== 'audio') {
    b[0]! |= 0x02; // coils follow the rumble bytes instead of the audio channels
    if (improvedRumble) b[38]! |= 0x04; else b[0]! |= 0x01;
    const k = improvedRumble ? 255 : 127; // the old emulation is twice as strong, SDL halves it too
    b[2] = Math.round(o.rumble.weak * k); b[3] = Math.round(o.rumble.strong * k);
  }
  if (o.right) { b[0]! |= 0x04; b.set(o.right, 10); }
  if (o.left) { b[0]! |= 0x08; b.set(o.left, 21); }
  if (o.sound) {
    b[0]! |= 0x80 | 0x20 | 0x10; b[1]! |= 0x80;
    b[4] = Math.round(o.sound.volume * 0x7f);
    b[5] = o.sound.volume > 0 ? Math.round(0x3d + o.sound.volume * (0x64 - 0x3d)) : 0; // the audible range the PS5 uses
    b[7] = { headphones: 0x00, both: 0x20, speaker: 0x30 }[o.sound.to];
    b[37] = 0x02; // speaker amplifier +6 dB
  }
  if (o.micLight !== undefined) { b[1]! |= 0x01; b[8] = o.micLight; }
  if (o.light) { b[1]! |= 0x04; b.set(o.light.map((v) => Math.round(v * 255)), 44); }
  if (o.players !== undefined) { b[1]! |= 0x10; b[43] = o.players | 0x20; } // 0x20: change at once instead of fading in
  if (o.claimLights) { b[1]! |= 0x08; b[38]! |= 0x02; b[41] = 0x02; }
  return b;
}
export interface Packet { reportId: number; data: Uint8Array }
export const usbPacket = (common: Uint8Array): Packet => ({ reportId: 0x02, data: common });
/** seq must go up by one per packet, 0..15. */
export function bluetoothPacket(common: Uint8Array, seq: number): Packet {
  const data = new Uint8Array(77);
  data[0] = (seq & 15) << 4; data[1] = 0x10; data.set(common, 2);
  return { reportId: 0x31, data: sealCrc(0xa2, 0x31, data) };
}
/** Bluetooth voice coils: 32 stereo frames of signed 8-bit PCM at 3000 Hz, so one packet every 10.667 ms. */
export const BT_HAPTIC_RATE = 3000;
export const BT_HAPTIC_FRAMES = 32;
export function bluetoothHapticPacket(pcm: Int8Array, seq: number, counter: number): Packet {
  if (pcm.length !== 64) throw new InputError(`Bluetooth haptics got ${pcm.length} samples.`, `Pass 64: 32 frames of left, right at ${BT_HAPTIC_RATE} Hz.`);
  const data = new Uint8Array(141);
  data[0] = (seq & 15) << 4;
  data.set([0x91, 7, 0xfe, 0, 0, 0, 0, 0xff, counter & 255, 0x92, 64], 1);
  data.set(new Uint8Array(pcm.buffer, pcm.byteOffset, 64), 12);
  return { reportId: 0x32, data: sealCrc(0xa2, 0x32, data) };
}
/** Tells the two transports apart by the reports the device declares. */
export function transportOf(collections: readonly { outputReports?: readonly { reportId?: number }[] }[]): Transport | null {
  const has = (id: number): boolean => collections.some((c) => c.outputReports?.some((r) => r.reportId === id));
  return has(0x31) ? 'bluetooth' : has(0x02) ? 'usb' : null;
}
/** Each 0..1. Whoever writes 0..255, as in a style sheet, means that. */
export const clampLight = (r: number, g: number, b: number): [number, number, number] => { if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; } return [needNumber('light red', r, 0, 1), needNumber('light green', g, 0, 1), needNumber('light blue', b, 0, 1)]; };
