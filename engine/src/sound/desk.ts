/**
 * What stands between the game and the loudspeakers: one AudioContext and one output node for the whole life of the page.
 * Runs come and go, each with its own `Sound`; they all play through this. There is none where nobody listens (tools, tests).
 */
export class Desk {
  /** 48 kHz whatever the sound card does: the clip recorder encodes at this rate, and AAC encoders know few others. */
  static readonly rate = 48000;
  private static one: Desk | null = null;
  readonly context: AudioContext;
  /** Everything the player hears, after the microphone, the tape and the volume control. Always this same node. */
  readonly output: GainNode;
  /** The studio on the audio thread; null until its code has loaded. */
  private studio: AudioWorkletNode | null = null;
  private waiting: [object, Transferable[]][] = [];
  private stream: MediaStreamAudioDestinationNode | null = null;
  /** Recordings the studio already holds, by number: they stay between runs. */
  readonly holds = new Set<number>();
  /** Whether the studio's code is on its way. */
  started = false;

  /** The desk of this page, made on first use. Before the first click or key a browser keeps it silent, so ask `allowed` first. */
  static open(): Desk | null {
    if (Desk.one) return Desk.one;
    if (typeof AudioContext === 'undefined' || (globalThis as any).__gecamTools) return null;
    return (Desk.one = new Desk());
  }
  static get current(): Desk | null { return Desk.one; }
  /**
   * Has the player touched anything yet? Browsers let no page make a sound before that. In a round of 52in1 he has: the card he answered stood on the page around this one, which hands
   * its leave to play on to us. Each challenge is a page of its own, and would begin mute again. Where the browser sees it otherwise, the desk stays asleep until he does touch something.
   */
  static get allowed(): boolean { return !!(globalThis as any).navigator?.userActivation?.hasBeenActive || !!(globalThis as any).AIHub?.active; }

  private constructor() {
    this.context = new AudioContext({ sampleRate: Desk.rate, latencyHint: 'interactive' });
    this.output = new GainNode(this.context, { gain: 0.9 });
    this.output.connect(this.context.destination);
  }

  /** Loads the studio's code into the audio thread. */
  async load(name: string, source: string): Promise<void> {
    const c = this.context, from = (url: string) => c.audioWorklet.addModule(url);
    // From file:// Chrome loads worklets only from data: addresses, some strict hosts only from blob: ones.
    await from('data:text/javascript;charset=utf-8,' + encodeURIComponent(source)).catch(() => from(URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))));
    const n = new AudioWorkletNode(c, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    n.port.onmessage = (e) => { if (e.data?.idle) void c.suspend(); };
    n.connect(this.output);
    this.studio = n;
    for (const [m, t] of this.waiting.splice(0)) n.port.postMessage(m, t);
  }
  send(m: object, move: Transferable[] = []): void { if (this.studio) this.studio.port.postMessage(m, move); else this.waiting.push([m, move]); }

  /** Called every step: a paused game or a hidden page stops calling, the studio falls silent, and this wakes it again. */
  wake(): void { const now = performance.now(); if (this.context.state !== 'running' && Desk.allowed && now - this.woken > 400) { this.woken = now; void this.context.resume().catch(() => undefined); } }
  /** When that was asked for last: a browser that does not let us keeps every one of these promises. */
  private woken = -Infinity;
  set volume(v: number) { this.output.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) ** 1.6, this.context.currentTime, 0.03); }

  /** The same sound as a media stream, for recorders that want one. */
  capture(): MediaStream { if (!this.stream) { this.stream = new MediaStreamAudioDestinationNode(this.context); this.output.connect(this.stream); } return this.stream.stream; }
}
