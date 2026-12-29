// DualSense extras over WebHID. Nothing here runs until the game calls enable() from its settings screen.
import { InputError } from './errors.ts';
import { checkTrigger, type Extras, type Side, type Use } from './extras.ts';
import {
  DUALSENSE_EDGE, HID_FILTERS, NOMINAL, SONY, TriggerEffect, applyCalibration, bluetoothPacket, clampLight, encodeOutput,
  parseCalibration, parseFirmware, parseReport, playerLights, transportOf, usbPacket,
} from './dualsense-protocol.ts';
import { BluetoothHaptics, DualSenseAudio } from './dualsense-audio.ts';
import type { Waveform } from './dualsense-audio.ts';
import { Gyro } from './gyro.ts';
import type { Calibration, DualSenseReport, Output, Packet, Touch, Transport, TriggerBytes } from './dualsense-protocol.ts';

/** The parts of WebHID this file uses; TypeScript has no types for it yet, and tests pass a fake. */
export interface HidDeviceLike extends EventTarget {
  readonly opened: boolean; readonly vendorId: number; readonly productId: number; readonly productName: string;
  readonly collections: readonly { outputReports?: readonly { reportId?: number }[] }[];
  open(): Promise<void>; close(): Promise<void>; forget?(): Promise<void>;
  sendReport(id: number, data: BufferSource): Promise<void>; receiveFeatureReport(id: number): Promise<DataView>;
}
export interface HidLike extends EventTarget {
  getDevices(): Promise<HidDeviceLike[]>; requestDevice(o: { filters: object[] }): Promise<HidDeviceLike[]>;
}
const DARK = [0, 0, 0] as const;
const FIRMWARE_LIGHT_SHOW = 10_200_000; // sensor ticks (3.4 s) before Bluetooth lets go of the light bar, from SDL

export class DualSense implements Extras {
  /** WebHID exists: desktop Chrome on a secure page (https, localhost or file). Never on phones. */
  readonly supported: boolean; readonly asks = true; uses?: Set<Use>;
  transport: Transport | null = null;
  edge = false;
  report: DualSenseReport | null = null;
  /** Why it is not working, in words for the settings screen. Empty when all is well. */
  problem = '';
  /** Degrees per second: x tips up, y turns left, z rolls left. Without the sensor's drift; 0 while it is only trembling (gyro.ts). */
  get gyro(): readonly [number, number, number] { return this.hand.rate; }
  private readonly hand = new Gyro();
  /** In g. Lying flat reads about [0, 1, 0]. */
  accel: [number, number, number] = [0, 0, 0];
  reports = 0;
  badReports = 0;
  /** Update version of the pad, such as '6.30'; null until read. */
  firmware: string | null = null;
  /** Speaker, microphone and voice coils over USB. Off until audio.enable() is called from a settings item. */
  readonly audio = new DualSenseAudio();
  onChange: () => void = () => {};

  private hid: HidLike | undefined;
  private stream: BluetoothHaptics | null = null;
  private dev: HidDeviceLike | null = null;
  private wanted = false;
  private cal: Calibration = NOMINAL;
  private improvedRumble = true;
  private seq = 0;
  private pending: Output = {};
  private keep: Output = {}; // everything the game has set, to restore after a reconnect
  private rumbling: { strong: number; weak: number } | null = null;
  private sending = false;
  private lightsMine = false;
  private lastClock = -1;
  private turn = { yaw: 0, pitch: 0 };
  private readonly onInput = (e: Event): void => this.input(e as Event & { reportId: number; data: DataView });
  private readonly onPlug = (e: Event): void => void this.plugged((e as Event & { device: HidDeviceLike }).device);
  private readonly onUnplug = (e: Event): void => { if ((e as Event & { device: HidDeviceLike }).device === this.dev) this.lost(); };

  constructor(hid: HidLike | undefined) { this.hid = hid; this.supported = !!hid; }

  get on(): boolean { return this.dev !== null; }

  /**
   * Shows Chrome's device chooser, unless this page was allowed before. Call it directly from a click, key or pad press,
   * and only from the game's settings. Resolves false when the player cancels; `problem` then says why.
   */
  async enable(): Promise<boolean> {
    if (!this.hid) { this.problem = 'This browser has no controller extras. Use Chrome or Edge on a computer.'; this.onChange(); return false; }
    if (this.dev) return true; this.wanted = true; const known = await this.known(); if (!known) this.wanted = false; if (!known || !this.wanted) return false; // he may have switched it off again while the browser was looking
    this.listen();
    if (await this.openAny(known)) return true; if (!this.wanted) return false;
    let picked: HidDeviceLike[];
    try { picked = await this.hid.requestDevice({ filters: HID_FILTERS }); } catch (e) {
      this.wanted = false;
      throw new InputError(`dualsense.enable() was called without a player's click or button press (${(e as Error).message})`, `Call it first thing inside the settings item's onChange (inputSettings(input) has one ready). Never at start-up: input brings it back by itself.`);
    }
    if (picked.length === 0) { this.problem = 'No controller was chosen.'; this.wanted = false; this.onChange(); return false; }
    return this.openAny(picked);
  }
  /** Switches the extras on again without asking, if the player allowed them on an earlier visit. Input does this by itself when the 'dualsense' setting is on. */
  async restore(): Promise<boolean> {
    if (!this.hid) return false; this.wanted = true; const known = await this.known(); if (!known) this.wanted = false; if (!known || !this.wanted) return false;
    this.listen();
    return this.openAny(known);
  }
  /** The controllers this page was given before; null, with the reason in `problem`, where it may have none: a page inside another site's. */
  private async known(): Promise<readonly HidDeviceLike[] | null> {
    try { return await this.hid!.getDevices(); } catch { this.problem = 'The page this game is in does not let it use the controller itself. Vibration works all the same.'; this.onChange(); return null; }
  }
  async disable(): Promise<void> {
    this.wanted = false;
    void this.audio.disable();
    this.hid?.removeEventListener('connect', this.onPlug); this.hid?.removeEventListener('disconnect', this.onUnplug);
    const dev = this.dev;
    if (!dev) return;
    this.relax();
    await this.idle();
    this.lost();
    try { await dev.close(); } catch { /* already gone */ }
  }

  /** Light bar colour, 0..1 each. */
  light(r: number | null, g = 0, b = 0): void { this.own = r === null ? null : clampLight(r, g, b); this.shine(); }
  glow(colour: readonly [number, number, number] | null): void { this.lamp = colour; this.shine(); }
  private own: readonly [number, number, number] | null = null; private lamp: readonly [number, number, number] | null = null;
  /** Dark once it has shown something and nobody wants anything of it. */
  private shine(): void { const had = this.keep.light, c = this.own ?? this.lamp ?? (had ? DARK : null); if (c && !had?.every((v, i) => v === c[i])) this.set({ light: c }); }
  /** Another run: nothing of the old one stays. */
  fresh(): void { this.own = this.lamp = null; this.shine(); for (const side of ['L2', 'R2'] as const) if (this.keep[side === 'L2' ? 'left' : 'right']) this.trigger(side, TriggerEffect.off()); }
  /** The white lights: 1..4 like a PS5, 0 for off. */
  player(n: number): void { this.set({ players: playerLights(n) }); }
  micLight(mode: 'off' | 'on' | 'pulse'): void {
    const v = { off: 0, on: 1, pulse: 2 }[mode] as 0 | 1 | 2 | undefined;
    if (v === undefined) throw new InputError(`micLight('${mode}') is unknown.`, `Use 'off', 'on' or 'pulse'.`);
    this.set({ micLight: v });
  }
  /** trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 7 })). Safe to call every frame: repeats cost nothing. */
  trigger(side: Side, effect: TriggerBytes): void {
    checkTrigger(side, effect, this.uses);
    const k = side === 'L2' ? 'left' : 'right';
    const old = this.keep[k];
    if (old && old.every((v, i) => v === effect[i])) return;
    this.set({ [k]: effect });
  }
  /** 0..1. Sent by the rumble mixer; games call input.rumble(). */
  rumble(strong: number, weak: number): void {
    const next = strong || weak ? { strong, weak } : null;
    if (!next && !this.rumbling) return;
    this.rumbling = next;
    this.pending.rumble = next ?? 'audio'; // giving the coils back lets USB audio haptics play again
    void this.flush();
  }
  /**
   * Plays a waveform on the two voice coils, much finer than rumble: f(seconds) returns [left, right], -1..1; around 60 to
   * 250 Hz feels strongest. Works over Bluetooth at once and over USB after audio.enable(). False means "not possible
   * here", so write: input.dualsense.wave(f, 0.1) || input.rumble({ weak: 0.6, seconds: 0.1 }).
   */
  wave(f: Waveform, seconds: number): boolean {
    if (typeof f !== 'function' || !(seconds > 0 && seconds <= 10)) throw new InputError('wave() needs a function and a length.', 'Write wave((t) => { const v = Math.sin(t * 2 * Math.PI * 120); return [v, v]; }, 0.2).');
    if (!this.dev || this.rumbling) return false; // running rumble has the coils
    if (this.transport === 'usb') return this.audio.wave(f, seconds);
    this.stream ??= new BluetoothHaptics(this.dev); this.stream.play((t) => (t < seconds ? f(t) : null)); return true;
  }
  /** Built-in speaker or headphone jack, and volume 0..1. The sound itself is a USB sound card, see DualSenseAudio. */
  sound(to: 'speaker' | 'headphones' | 'both', volume: number): void {
    if (!['speaker', 'headphones', 'both'].includes(to)) throw new InputError(`sound('${to}') is unknown.`, `Use 'speaker', 'headphones' or 'both'.`);
    if (!(volume >= 0 && volume <= 1)) throw new InputError(`sound volume is ${volume}.`, `Pass 0..1.`);
    this.set({ sound: { to, volume } });
  }
  /** Where the weapon effect broke: true from the click of the trigger until it is let go. */
  fired(side: Side): boolean { return this.report?.full?.[side === 'L2' ? 'left' : 'right'].phase === 2; }
  get touches(): readonly Touch[] { return this.report?.full?.touches ?? []; }
  get battery(): { level: number; state: string } | null { return this.report?.full?.battery ?? null; }

  /** Radians turned since the last call, integrated from every report (250 to 1000 a second), not sampled per frame. */
  takeTurn(_dt = 0, wanted = true): { yaw: number; pitch: number } | null { const t = this.turn; this.turn = { yaw: 0, pitch: 0 }; return wanted && this.dev ? t : null; }

  /** Trigger effects outlive the page, so they must be released when it is hidden, closed or crashes into an error screen; and the light with them. Until `resume` whatever is wished for is only kept, also for a controller that comes back meanwhile. */
  relax(): void {
    this.rumbling = null; this.resting = true;
    this.pending = { ...this.pending, rumble: 'audio', ...this.free() };
    void this.flush();
  }
  /** After relax(), put the game's trigger effects and its light back. */
  resume(): void { this.resting = false; const { left = TriggerEffect.off(), right = TriggerEffect.off(), light } = this.keep; this.pending = { ...this.pending, left, right, ...(light ? { light } : {}) }; void this.flush(); }
  private resting = false;
  private free(): Output { return { left: TriggerEffect.off(), right: TriggerEffect.off(), ...(this.keep.light ? { light: DARK } : {}) }; }
  /** Resolves when everything set so far has left the browser. */
  async idle(): Promise<void> { for (let i = 0; i < 200 && (this.sending || Object.keys(this.pending).length > 0) && this.dev; i++) await new Promise((r) => setTimeout(r, 5)); }

  // -------------------------------------------------------------------------------------------------------------
  private set(o: Output): void { Object.assign(this.keep, o); if (this.resting) { const { left: _l, right: _r, light: _c, ...more } = o; o = more; } Object.assign(this.pending, o); void this.flush(); }

  private listen(): void {
    this.hid!.addEventListener('connect', this.onPlug); // same function, so repeated calls do not stack
    this.hid!.addEventListener('disconnect', this.onUnplug);
  }
  private async plugged(d: HidDeviceLike): Promise<void> { if (this.wanted && !this.dev) await this.openAny([d]); }

  private async openAny(devices: readonly HidDeviceLike[]): Promise<boolean> {
    const mine = devices.filter((d) => d.vendorId === SONY && transportOf(d.collections));
    // USB first: it carries audio and does not run the battery down.
    mine.sort((a, b) => Number(transportOf(a.collections) === 'bluetooth') - Number(transportOf(b.collections) === 'bluetooth'));
    for (const d of mine) if (await this.openOne(d)) return true;
    return false;
  }
  private async openOne(d: HidDeviceLike): Promise<boolean> {
    try { if (!d.opened) await d.open(); } catch {
      this.problem = /Linux/.test(globalThis.navigator?.userAgent ?? '')
        ? 'Chrome may not open the controller. On Linux install the "steam-devices" package (or a udev rule for 054c:0ce6), then plug the controller in again.'
        : 'Chrome may not open the controller. Close other controller tools (Steam Input, DS4Windows) and plug it in again.';
      this.onChange(); return false;
    }
    if (!this.wanted) { try { await d.close(); } catch { /* already gone */ } return false; }
    this.dev = d; this.transport = transportOf(d.collections); this.edge = d.productId === DUALSENSE_EDGE; this.problem = '';
    this.lightsMine = this.transport === 'usb'; this.lastClock = -1; this.cal = NOMINAL; this.seq = 0; this.sending = false;
    d.addEventListener('inputreport', this.onInput);
    // Reading the calibration also switches a Bluetooth pad from the short report 0x01 to the full 0x31.
    try { this.cal = parseCalibration(await d.receiveFeatureReport(0x05)); } catch { /* stays nominal */ }
    try { const fw = parseFirmware(await d.receiveFeatureReport(0x20)); this.firmware = fw && `${fw.updateVersion >> 8}.${(fw.updateVersion & 255).toString(16).padStart(2, '0')}`; this.improvedRumble = this.edge || !fw || fw.updateVersion >= 0x0224; } catch { /* assume current firmware */ }
    if (this.dev !== d || !this.wanted) return false; // unplugged meanwhile, or switched off again: `disable` closes it
    this.pending = { rumble: 'audio', ...this.keep, ...(this.resting ? this.free() : {}) };
    void this.flush();
    this.onChange();
    return true;
  }
  private lost(): void {
    this.dev?.removeEventListener('inputreport', this.onInput);
    this.dev = null; this.stream = null; this.transport = null; this.report = null; this.firmware = null; this.rumbling = null; this.sending = false; this.pending = {};
    this.hand.forget(); this.turn = { yaw: 0, pitch: 0 };
    this.onChange();
  }

  private input(e: { reportId: number; data: DataView }): void {
    if (!this.transport) return;
    const r = parseReport(this.transport, e.reportId, e.data);
    if (!r) { this.badReports++; return; }
    this.reports++;
    this.report = r;
    if (!r.full) return;
    const clock = r.full.clock;
    const ticks = this.lastClock < 0 ? 0 : (clock - this.lastClock + 4294967296) % 4294967296;
    this.lastClock = clock;
    const dt = Math.min(0.1, ticks / 3e6);
    this.motion(r.full.gyro, r.full.accel, dt);
    if (!this.lightsMine && clock >= FIRMWARE_LIGHT_SHOW) { this.lightsMine = true; void this.claimLights(); }
  }
  private motion(gyro: readonly number[], accel: readonly number[], dt: number): void {
    // The bias of the calibration says how strong a turn reads, not where zero is: that the firmware has corrected already (so does Linux's hid-playstation).
    const g = gyro.map((v, i) => v * this.cal.gyro[i]!.scale); this.accel = applyCalibration(accel, this.cal.accel);
    const t = this.hand.step(g, this.accel, dt); this.turn.yaw += t.yaw; this.turn.pitch += t.pitch;
  }

  private async claimLights(): Promise<void> {
    await this.write({ claimLights: true });
    this.pending = { light: this.resting ? this.free().light : this.keep.light, players: this.keep.players, micLight: this.keep.micLight, ...this.pending };
    void this.flush();
  }
  /** One packet at a time, newest values win, so a slow Bluetooth link never builds a queue. */
  private async flush(): Promise<void> {
    if (this.sending || !this.dev) return;
    this.sending = true;
    try {
      while (this.dev) {
        const out = this.pending;
        if (!this.lightsMine) { delete out.light; delete out.players; delete out.micLight; } // sent by claimLights later
        for (const k of Object.keys(out) as (keyof Output)[]) if (out[k] === undefined) delete out[k];
        if (Object.keys(out).length === 0) break;
        this.pending = {};
        if (!(await this.write(out))) break;
        await new Promise((r) => setTimeout(r, this.transport === 'bluetooth' ? 10 : 4));
      }
    } finally { this.sending = false; }
  }
  private async write(out: Output): Promise<boolean> {
    const dev = this.dev;
    if (!dev) return false;
    // Any packet without the rumble bits stops the motors at once, so running rumble rides along in every packet.
    if (!out.rumble && this.rumbling) out = { ...out, rumble: this.rumbling };
    const common = encodeOutput(out, this.improvedRumble);
    const p: Packet = this.transport === 'bluetooth' ? bluetoothPacket(common, this.seq) : usbPacket(common);
    this.seq = (this.seq + 1) & 15;
    try { await dev.sendReport(p.reportId, p.data as BufferSource); return true; } catch { return false; } // gone; 'disconnect' follows
  }
}
