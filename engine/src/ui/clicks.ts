import { Desk } from '../sound/desk.ts';

type Kind = 'move' | 'select' | 'back' | 'change';
/** Length in seconds, pitch of the spring, pitch and share of the thump underneath, loudness. */
const KEYS: Record<Kind, [seconds: number, spring: number, thump: number, body: number, gain: number]> = {
  move: [0.014, 3400, 260, 0.25, 0.16], change: [0.016, 2700, 240, 0.35, 0.2], select: [0.05, 1900, 120, 0.9, 0.5], back: [0.045, 1300, 95, 0.9, 0.42],
};

/** Milliseconds without a click after which nobody is in a menu any more. Not less: to wake up takes a moment, and the click would come late. */
const QUIET = 10000;
/** The keys of the deck: small mechanical clicks for menus, made on the spot. Silent until the player has touched the page. */
export class Clicks {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null; private rest: ReturnType<typeof setTimeout> | undefined;
  play(kind: Kind): void {
    if (Desk.keys <= 0 || !navigator.userActivation?.hasBeenActive || typeof AudioContext === 'undefined') return;
    const c = (this.context ??= new AudioContext({ latencyHint: 'interactive' })), [seconds, spring, thump, body, gain] = KEYS[kind], t = c.currentTime + 0.002;
    if (c.state === 'suspended') void c.resume();
    if (!this.noise) { // a fixed crackle, so that every press of a key sounds like the same key
      this.noise = c.createBuffer(1, Math.round(c.sampleRate * 0.08), c.sampleRate);
      const d = this.noise.getChannelData(0); let s = 22222; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 1073741823.5 - 1) * Math.exp((-i / c.sampleRate) * 90); }
    }
    const out = new GainNode(c, { gain: gain * Desk.keys }), crack = new AudioBufferSourceNode(c, { buffer: this.noise }), tone = new BiquadFilterNode(c, { type: 'bandpass', frequency: spring, Q: 1.1 }), low = new OscillatorNode(c, { frequency: thump * 1.5 }), swell = new GainNode(c, { gain: 0 });
    crack.connect(tone).connect(out); low.connect(swell).connect(out); out.connect(c.destination);
    low.frequency.exponentialRampToValueAtTime(thump, t + seconds); swell.gain.setValueAtTime(body, t); swell.gain.exponentialRampToValueAtTime(0.001, t + seconds * 1.6);
    crack.start(t); low.start(t); low.stop(t + seconds * 2); low.onended = () => out.disconnect();
    clearTimeout(this.rest); this.rest = setTimeout(() => void c.suspend().catch(() => undefined), QUIET); // else it would run beside the game's own sound to the end, on a phone that somebody has put away as well
  }
}
