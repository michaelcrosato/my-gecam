// A DualSense made of bytes, for tests: builds the input reports a real one sends and records what the page writes.
import { DUALSENSE, SONY, sealCrc } from './dualsense-protocol.ts';
import type { Transport } from './dualsense-protocol.ts';
import type { HidDeviceLike, HidLike } from './dualsense.ts';

export interface FakeState {
  /** Raw bytes 0..255, 128 is the centre. */
  sticks?: [number, number, number, number]; l2?: number; r2?: number;
  /** Bytes 7, 8, 9 of the USB report. */
  buttons?: [number, number, number];
  gyro?: [number, number, number]; accel?: [number, number, number]; clock?: number;
  /** [id, x, y] in pad units, 1920 x 1080. */
  touches?: [number, number, number][];
  /** Byte 52: high half is the state, low half the level. */
  power?: number; rightTrigger?: number; leftTrigger?: number;
}
export class FakeDualSense extends EventTarget implements HidDeviceLike {
  opened = false; readonly vendorId = SONY; readonly productId: number; readonly productName = 'DualSense Wireless Controller';
  readonly transport: Transport;
  readonly collections: { usagePage: number; usage: number; outputReports: { reportId: number }[] }[];
  /** Everything the page sent: report ID and data. */
  readonly sent: { id: number; data: Uint8Array }[] = [];
  readonly asked: number[] = [];
  failOpen = false;
  calibration: DataView;
  firmware = 0x0630;
  constructor(transport: Transport = 'usb', productId = DUALSENSE) {
    super(); this.transport = transport; this.productId = productId;
    this.collections = [{ usagePage: 1, usage: 5, outputReports: (transport === 'usb' ? [0x02] : [0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39]).map((reportId) => ({ reportId })) }];
    // A typical factory block: bias near zero, +-8640 counts at 540 deg/s, +-8192 counts at 1 g.
    const c = new DataView(new ArrayBuffer(41)); c.setUint8(0, 0x05);
    [2, -3, 1, 8642, -8638, 8637, -8643, 8641, -8639, 540, 540, 8200, -8184, 8192, -8192, 8180, -8204].forEach((v, i) => c.setInt16(1 + i * 2, v, true));
    this.calibration = c;
  }
  async open(): Promise<void> { if (this.failOpen) throw new DOMException('Failed to open the device.', 'NotAllowedError'); if (this.opened) throw new DOMException('The device is already open.', 'InvalidStateError'); this.opened = true; }
  async close(): Promise<void> { this.opened = false; }
  async sendReport(id: number, data: BufferSource): Promise<void> {
    if (!this.opened) throw new DOMException('The device must be opened first.', 'InvalidStateError');
    this.sent.push({ id, data: new Uint8Array(data as unknown as Uint8Array) });
  }
  async receiveFeatureReport(id: number): Promise<DataView> {
    this.asked.push(id);
    if (id === 0x05) return this.calibration;
    if (id === 0x20) { const d = new DataView(new ArrayBuffer(64)); d.setUint8(0, 0x20); d.setUint16(44, this.firmware, true); return d; }
    throw new DOMException('Failed to receive the feature report.', 'NotAllowedError');
  }
  /** Sends one input report to the page. */
  emit(s: FakeState = {}, o: { breakCrc?: boolean } = {}): void {
    const usb = new Uint8Array(63);
    usb.set(s.sticks ?? [128, 128, 128, 128], 0); usb[4] = s.l2 ?? 0; usb[5] = s.r2 ?? 0;
    usb.set(s.buttons ?? [0x08, 0, 0], 7);
    const v = new DataView(usb.buffer);
    (s.gyro ?? [2, -3, 1]).forEach((g, i) => v.setInt16(15 + i * 2, g, true));
    (s.accel ?? [8, 8192, -12]).forEach((g, i) => v.setInt16(21 + i * 2, g, true));
    v.setUint32(27, s.clock ?? 0, true); v.setInt8(31, 27);
    for (let i = 0; i < 2; i++) {
      const t = s.touches?.[i]; const o32 = 32 + i * 4;
      if (!t) { usb[o32] = 0x80; continue; }
      usb[o32] = t[0]; usb[o32 + 1] = t[1] & 255; usb[o32 + 2] = (t[1] >> 8) | ((t[2] & 15) << 4); usb[o32 + 3] = t[2] >> 4;
    }
    usb[41] = s.rightTrigger ?? 0; usb[42] = s.leftTrigger ?? 0; usb[52] = s.power ?? 0x08;
    if (this.transport === 'usb') { this.fire(0x01, usb); return; }
    const bt = new Uint8Array(77); bt[0] = 0x01; bt.set(usb, 1); sealCrc(0xa1, 0x31, bt); if (o.breakCrc) bt[76]! ^= 0xff;
    this.fire(0x31, bt);
  }
  fire(reportId: number, data: Uint8Array): void { this.dispatchEvent(Object.assign(new Event('inputreport'), { reportId, data: new DataView(data.buffer, data.byteOffset, data.byteLength), device: this })); }
}
export class FakeHid extends EventTarget implements HidLike {
  /** Allowed on an earlier visit. */
  allowed: FakeDualSense[] = [];
  /** What the player picks in the chooser; empty means "cancel". */
  picks: FakeDualSense[] = [];
  /** Set to false to act like Chrome without a user gesture. */
  gesture = true;
  prompts = 0;
  async getDevices(): Promise<HidDeviceLike[]> { return this.allowed; }
  async requestDevice(): Promise<HidDeviceLike[]> {
    if (!this.gesture) throw new DOMException("Failed to execute 'requestDevice' on 'HID': Must be handling a user gesture to show a permission request.", 'SecurityError');
    this.prompts++; this.allowed.push(...this.picks); return this.picks;
  }
  plug(d: FakeDualSense): void { this.dispatchEvent(Object.assign(new Event('connect'), { device: d })); }
  unplug(d: FakeDualSense): void { d.opened = false; this.dispatchEvent(Object.assign(new Event('disconnect'), { device: d })); }
}
