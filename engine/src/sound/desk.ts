import { hubShare } from '../core/hub-settings.ts';

/** What a player has turned his volumes to, 0..1 each: all of it, and three kinds of sound apart. */
export interface Volumes { volume: number; music: number; effects: number; voices: number }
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
  /**
   * Silent, and connected to nothing: 52in1 quiets a game between two rounds by stopping every context in which it has seen a source start, and ours has none but the
   * studio, which it cannot know. Kept here, or the browser may throw it away.
   */
  private readonly known: ConstantSourceNode;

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
    this.output = new GainNode(this.context, { gain: Desk.end });
    this.output.connect(this.context.destination);
    this.known = new ConstantSourceNode(this.context, { offset: 0 }); this.known.start();
  }

  /**
   * What is left of each kind of sound next to the loudest of the three: every run reads it in each step (Sound.step). The loudest is turned down at the very end, in `output`, because in
   * front of the camera's microphone its gain control would turn everything up again.
   */
  static readonly left = { music: 1, effects: 1, voices: 1 };
  /** How loud the deck's own keys click in the menus: with the effects. */
  static keys = 0.9;
  private static end = 0.9 ** 1.6;
  /** The player has moved a slider here or in 52in1, which counts voices among the effects: its volumes and our own multiply. */
  static turn(v: Volumes): void {
    const own = (x: number): number => Math.max(0, Math.min(1, x)) ** 1.6, m = own(v.music) * hubShare('music'), e = own(v.effects) * hubShare('effects'), s = own(v.voices) * hubShare('effects'), most = Math.max(m, e, s);
    Object.assign(Desk.left, { music: most && m / most, effects: most && e / most, voices: most && s / most }); Desk.keys = v.volume * e; Desk.end = own(v.volume) * most;
    if (Desk.one) Desk.one.output.gain.setTargetAtTime(Desk.end, Desk.one.context.currentTime, 0.03);
  }

  /** Loads the studio's code into the audio thread. */
  async load(name: string, source: string): Promise<void> {
    const c = this.context, from = (url: string) => c.audioWorklet.addModule(url); let n: AudioWorkletNode;
    // From file:// Chrome loads worklets only from data: addresses, some strict hosts only from blob: ones.
    try {
      await from('data:text/javascript;charset=utf-8,' + encodeURIComponent(source)).catch(() => from(URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))));
      n = new AudioWorkletNode(c, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    } catch (e) { this.mute = true; this.waiting.length = 0; throw e; }
    n.port.onmessage = (e) => { if (e.data?.idle) void c.suspend(); };
    n.connect(this.output);
    this.studio = n;
    for (const [m, t] of this.waiting.splice(0)) n.port.postMessage(m, t);
  }
  send(m: object, move: Transferable[] = []): void { if (this.studio) this.studio.port.postMessage(m, move); else if (!this.mute) this.waiting.push([m, move]); }
  /** This page lets no sound code in: nobody will ever fetch what waits, and sixty letters a second would pile up. */
  private mute = false;

  /** Called every step: a paused game or a hidden page stops calling, the studio falls silent, and this wakes it again. */
  wake(): void { const now = performance.now(); if (this.context.state !== 'running' && Desk.allowed && now - this.woken > 400) { this.woken = now; void this.context.resume().catch(() => undefined); } }
  /** When that was asked for last: a browser that does not let us keeps every one of these promises. */
  private woken = -Infinity;

  /** The same sound as a media stream, for recorders that want one. */
  capture(): MediaStream { if (!this.stream) { this.stream = new MediaStreamAudioDestinationNode(this.context); this.output.connect(this.stream); } return this.stream.stream; }
}
