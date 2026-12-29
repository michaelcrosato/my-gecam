// The DualSense as a USB sound card: channel 1 and 2 are speaker/headphones, 3 and 4 are the left and right voice coils.
// Over Bluetooth there is no sound card; HapticStream sends the coils' samples as HID packets instead.
import { InputError } from './errors.ts';
import { BT_HAPTIC_FRAMES, BT_HAPTIC_RATE, bluetoothHapticPacket } from './dualsense-protocol.ts';
import type { HidDeviceLike } from './dualsense.ts';

export const looksLikeDualSense = (label: string): boolean => /dualsense|wireless controller/i.test(label);

export class DualSenseAudio {
  ctx: AudioContext | null = null;
  /** Connect any mono or stereo node here to play it from the pad's own speaker (it is mono). */
  speaker: GainNode | null = null;
  /** Voice coils. Null when the system only offers two channels; `problem` then says how to change that. */
  coilLeft: GainNode | null = null;
  coilRight: GainNode | null = null;
  problem = '';

  /**
   * Finds the pad's sound card. Chrome hides device names until the microphone is allowed, so this asks for the
   * microphone: call it only from a settings item that says so. Resolves false with `problem` set when it cannot work.
   */
  async enable(): Promise<boolean> {
    const media = navigator.mediaDevices;
    if (!media || !('setSinkId' in AudioContext.prototype)) return this.fail('This browser cannot choose a sound output.');
    let found = await this.find('audiooutput');
    if (!found) {
      try { (await media.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); } catch { return this.fail('The microphone was not allowed, so Chrome does not show which output is the controller.'); }
      found = await this.find('audiooutput');
    }
    if (!found) return this.fail('No controller speaker found. It only exists over a USB cable.');
    await this.disable(); // asked for again: only one of them at a time
    const ctx = new AudioContext({ sinkId: found.deviceId, latencyHint: 'interactive', sampleRate: 48000 } as AudioContextOptions);
    const out = ctx.destination;
    const channels = out.maxChannelCount >= 4 ? 4 : 2;
    out.channelCount = channels; out.channelCountMode = 'explicit'; out.channelInterpretation = 'discrete';
    const merge = ctx.createChannelMerger(channels);
    merge.connect(out);
    const bus = (...to: number[]): GainNode => {
      const g = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });
      to.forEach((c) => g.connect(merge, 0, c)); return g;
    };
    this.speaker = bus(0, 1);
    if (channels === 4) { this.coilLeft = bus(2); this.coilRight = bus(3); this.problem = ''; } else {
      this.problem = /Linux/.test(navigator.userAgent)
        ? 'Only the speaker works: Linux hides the haptic channels. Choose the "Pro Audio" profile for the controller in the sound settings.'
        : 'Only the speaker works: set the controller to "Quadraphonic" in the Windows sound settings (Playback, Configure).';
    }
    this.ctx = ctx;
    await ctx.resume();
    return true;
  }
  /** Plays a waveform on the coils. False when they cannot be reached; `problem` says why. */
  wave(f: Waveform, seconds: number): boolean {
    if (!this.ctx || !this.coilLeft || !this.coilRight) return false;
    const rate = this.ctx.sampleRate; const n = Math.ceil(seconds * rate); const b = this.ctx.createBuffer(2, n, rate); const l = b.getChannelData(0); const r = b.getChannelData(1);
    for (let i = 0; i < n; i++) { const v = f(i / rate); if (!v) break; l[i] = Math.tanh(v[0]); r[i] = Math.tanh(v[1]); }
    const src = new AudioBufferSourceNode(this.ctx, { buffer: b }); const split = new ChannelSplitterNode(this.ctx, { numberOfOutputs: 2 });
    src.connect(split); split.connect(this.coilLeft, 0); split.connect(this.coilRight, 1); src.start(); src.onended = () => split.disconnect();
    return true;
  }
  /** Built-in microphone (two channels, 48 kHz, USB only). Needs the same permission. */
  async microphone(): Promise<MediaStream> {
    const d = await this.find('audioinput');
    if (!d) throw new InputError('The controller microphone was asked for before the pad was found.', 'Call await audio.enable() from a settings item first, and check that it returned true.');
    return navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: d.deviceId }, echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
  }
  async disable(): Promise<void> { await this.ctx?.close(); this.ctx = null; this.speaker = this.coilLeft = this.coilRight = null; }

  private async find(kind: MediaDeviceKind): Promise<MediaDeviceInfo | undefined> {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.find((d) => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications' && looksLikeDualSense(d.label));
  }
  private fail(why: string): false { this.problem = why; return false; }
}

/** Stereo waveform for the coils, -1..1. Ask it for sample `i` of `rate`; return null to end. */
export type Waveform = (seconds: number) => readonly [number, number] | null;

/** Mixes waveforms into 32-frame blocks of signed 8-bit PCM at 3 kHz. Pure, so the timing can be tested. */
export class HapticMixer {
  private voices: { f: Waveform; t: number }[] = [];
  get busy(): boolean { return this.voices.length > 0; }
  play(f: Waveform): void { this.voices.push({ f, t: 0 }); if (this.voices.length > 16) this.voices.shift(); }
  block(): Int8Array {
    const pcm = new Int8Array(BT_HAPTIC_FRAMES * 2);
    for (let i = 0; i < BT_HAPTIC_FRAMES; i++) {
      let l = 0; let r = 0;
      this.voices = this.voices.filter((v) => { const s = v.f(v.t); if (!s) return false; l += s[0]; r += s[1]; v.t += 1 / BT_HAPTIC_RATE; return true; });
      pcm[i * 2] = Math.round(Math.tanh(l) * 127); pcm[i * 2 + 1] = Math.round(Math.tanh(r) * 127);
    }
    return pcm;
  }
}

/** Sends the mixer to a Bluetooth DualSense, one packet every 10.667 ms, and sleeps while nothing plays. */
export class BluetoothHaptics {
  readonly mixer = new HapticMixer();
  private readonly dev: HidDeviceLike;
  private seq = 0;
  private next = 0;
  private running = false;
  private tail = 0;
  constructor(dev: HidDeviceLike) { this.dev = dev; }
  play(f: Waveform): void { this.mixer.play(f); if (!this.running) { this.running = true; this.next = performance.now(); this.tail = 0; void this.tick(); } }
  private async tick(): Promise<void> {
    const step = (BT_HAPTIC_FRAMES / BT_HAPTIC_RATE) * 1000;
    while (this.dev.opened && (this.mixer.busy || this.tail < 4)) {
      this.tail = this.mixer.busy ? 0 : this.tail + 1; // a few silent blocks so the coils come to rest
      const p = bluetoothHapticPacket(this.mixer.block(), this.seq, this.seq);
      this.seq = (this.seq + 1) & 255;
      try { await this.dev.sendReport(p.reportId, p.data as BufferSource); } catch { break; }
      this.next += step;
      const wait = this.next - performance.now();
      if (wait < -50) this.next = performance.now(); // the page stalled: skip ahead instead of rushing
      else if (wait > 1) await new Promise((r) => setTimeout(r, wait));
    }
    this.running = false;
  }
}
