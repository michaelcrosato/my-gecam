import { Assets, type LibraryItem } from '../core/assets.ts';

/** What the index knows about a recording. */
export interface SoundInfo {
  /** Loudness of the real thing in dB SPL at 1 m (surroundings: where one stands), and the factor from file values to pascal. */
  spl: number; pa: number;
  /** Loop from .. to, in seconds. */
  loop?: [number, number];
  /** Several takes in one file: start and length in seconds. A different one plays every time. */
  takes?: [number, number][];
  /** What the takes are, when they differ. */
  names?: string[];
  /** Speed at which the recording gives this sound, when it is not its own. */
  rate?: number;
  /** Metres: nearer than this it gets no louder. */
  size?: number;
  /** How much weaker it is behind, dB: mouths, horns, loudspeakers. */
  beam?: number;
  /** Farther away than so many metres another recording sounds right. */
  beyond?: [number, string][];
}
/** Envelope steps per second of recording. */
export const STEPS = 60;

/** A decoded recording: 16-bit samples with four zeros on both sides, and how loud it is from moment to moment. */
export class Clip {
  private static count = 0;
  readonly num = ++Clip.count;
  readonly id: string;
  readonly info: SoundInfo;
  readonly rate: number;
  readonly seconds: number;
  /** Given away to the audio thread on first use, unless `keep`: lines and music may still have to go through a radio. */
  samples: Int16Array<ArrayBuffer> | null;
  readonly keep: boolean;
  /** Loudness in file units, STEPS per second, low notes counting less, as they do for an ear; the loudest moment and the average. */
  readonly loud: Float32Array;
  readonly top: number;
  readonly mean: number;
  constructor(id: string, info: SoundInfo, x: Float32Array, rate: number, keep = false) {
    this.id = id; this.info = info; this.rate = rate; this.seconds = x.length / rate; this.keep = keep;
    const s = new Int16Array(x.length + 8), n = rate / STEPS, e = new Float32Array(Math.max(1, Math.ceil(x.length / n)));
    let k = 0, next = n, sum = 0, c = 0, top = 1e-6, low = 0, all = 0; const deep = 1 - Math.exp((-2 * Math.PI * 500) / rate);
    for (let i = 0; i < x.length; i++) {
      const v = x[i]; s[i + 4] = v > 1 ? 32767 : v < -1 ? -32768 : v * 32767; low += (v - low) * deep; sum += (v - low) ** 2; c++;
      if (i + 1 >= next || i + 1 === x.length) { if (k < e.length) { e[k] = Math.sqrt(sum / c); if (e[k] > top) top = e[k]; all += sum; } k++; next += n; sum = c = 0; }
    }
    this.samples = s; this.loud = e; this.top = top; this.mean = Math.sqrt(all / Math.max(1, x.length));
  }
  /** The samples as numbers from -1 to 1. */
  wave(): Float32Array | null { const s = this.samples; if (!s) return null; const x = new Float32Array(s.length - 8); for (let i = 0; i < x.length; i++) x[i] = s[i + 4] / 32768; return x; }
  at(seconds: number): number { const k = Math.floor(seconds * STEPS); return k >= 0 && k < this.loud.length ? this.loud[k] : 0; }
}

const decks = new Map<number, OfflineAudioContext>();
/** Unpacks a compressed file at the rate asked for. Works before the first click: nothing is played. */
export async function decode(bytes: Uint8Array<ArrayBuffer>, rate: number): Promise<Float32Array> {
  let c = decks.get(rate); if (!c) decks.set(rate, (c = new OfflineAudioContext(1, 1, rate)));
  const b = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), a = await c.decodeAudioData(b);
  return a.getChannelData(0);
}
/** Above 16 kHz there is nothing on any of the tapes. */
export const RATE = 32000;
const load = (keep: boolean) => async (item: LibraryItem, get: (f: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<Clip> => new Clip(item.id, item.data as SoundInfo, await decode(await get('audio'), RATE), RATE, keep);
Assets.loader('sound', load(false));
Assets.loader('music', load(true));
