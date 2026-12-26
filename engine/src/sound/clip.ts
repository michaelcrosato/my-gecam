import { Assets, type LibraryItem } from '../core/assets.ts';
import { type Measured, tape, tapeAside } from './links.ts';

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
  constructor(id: string, info: SoundInfo, x: Float32Array | Measured, rate: number, keep = false) {
    const m = x instanceof Float32Array ? tape.measure(x, rate, STEPS) : x; this.id = id; this.info = info; this.rate = rate; this.seconds = (m.samples.length - 8) / rate; this.keep = keep; this.samples = m.samples; this.loud = m.loud; this.top = m.top; this.mean = m.mean;
  }
  /** The samples as numbers from -1 to 1. */
  wave(): Float32Array | null { return this.samples && tape.wave(this.samples); }
  at(seconds: number): number { const k = Math.floor(seconds * STEPS); return k >= 0 && k < this.loud.length ? this.loud[k] : 0; }
}

const decks = new Map<number, OfflineAudioContext>();
/** Unpacks a compressed file at the rate asked for. Works before the first click: nothing is played. */
export async function decode(bytes: Uint8Array<ArrayBuffer>, rate: number): Promise<Float32Array<ArrayBuffer>> {
  let c = decks.get(rate); if (!c) decks.set(rate, (c = new OfflineAudioContext(1, 1, rate)));
  const b = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), a = await c.decodeAudioData(b);
  return a.getChannelData(0) as Float32Array<ArrayBuffer>;
}
/** How loud it is from moment to moment, worked out by a helper if there is one. */
export const measured = (x: Float32Array, rate: number): Promise<Measured> => tapeAside('measure', x.length, () => [[x, rate, STEPS]]).result;
/** Above 16 kHz there is nothing on any of the tapes. */
export const RATE = 32000;
const load = (keep: boolean) => async (item: LibraryItem, get: (f: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<Clip> => new Clip(item.id, item.data as SoundInfo, await measured(await decode(await get('audio'), RATE), RATE), RATE, keep);
Assets.loader('sound', load(false));
Assets.loader('music', load(true));
