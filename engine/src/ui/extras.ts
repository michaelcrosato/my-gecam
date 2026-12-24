/** The player's own microphone, for games in which something out there listens. Only Settings may switch it on. */
export class Mic {
  on = false;
  /** Why it does not work, in words for the settings page. */
  problem = '';
  /** A game has asked for it, so the settings page offers it. */
  wanted = false;
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private ear: AnalyserNode | null = null;
  private wave = new Float32Array(1024);
  get supported(): boolean { return !!globalThis.navigator?.mediaDevices?.getUserMedia; }
  /** Asks the browser. Call it straight from the player's choice in Settings. */
  async enable(): Promise<boolean> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      this.context = new AudioContext(); this.ear = this.context.createAnalyser(); this.ear.fftSize = 1024;
      this.context.createMediaStreamSource(this.stream).connect(this.ear);
      this.on = true; this.problem = '';
    } catch (e: any) { this.disable(); this.problem = e?.name === 'NotFoundError' ? 'No microphone is connected.' : 'The browser did not allow it.'; }
    return this.on;
  }
  disable(): void { this.stream?.getTracks().forEach((t) => t.stop()); void this.context?.close().catch(() => undefined); this.stream = this.context = this.ear = null; this.on = false; }
  /** 0 quiet room, about 0.5 speaking, 1 shouting. 0 while it is off. */
  get level(): number {
    this.wanted = true;
    if (!this.ear) return 0;
    this.ear.getFloatTimeDomainData(this.wave);
    let s = 0; for (const v of this.wave) s += v * v;
    const db = 10 * Math.log10(s / this.wave.length + 1e-9);
    return Math.min(1, Math.max(0, (db + 52) / 42));
  }
}
export const mic = new Mic();
