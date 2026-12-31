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

/**
 * What is known of a recording that nobody has unpacked yet: how many samples it has, and how loud it is from moment to moment. That is all the game itself asks for. The packer has listened to every
 * recording and writes it into the page (`ears`), so a title need not wait until hundreds of sounds are unpacked of which most are never heard: each comes when it is played for the first time.
 */
export interface Heard { n: number; loud: Float32Array<ArrayBuffer>; top: number; mean: number }
const ears = new Map<string, Heard>();
/** By the name of its clip. Null: nobody has listened to it yet. */
export const heard = (id: string): Heard | null => ears.get(id) ?? null;
/** A list of them as one file: how long its head is, the head as JSON, [name, samples, top, mean, how many numbers], and then all the numbers: the first byte of each, then the second, which packs better. */
export function writeEars(all: readonly (readonly [string, Heard])[]): Uint8Array<ArrayBuffer> {
  const head = new TextEncoder().encode(JSON.stringify(all.map(([id, h]) => [id, h.n, h.top, h.mean, h.loud.length]))), n = all.reduce((s, [, h]) => s + h.loud.length, 0), numbers = new Float32Array(n), own = new Uint8Array(numbers.buffer), at = 4 + head.length, out = new Uint8Array(at + n * 4);
  let o = 0; for (const [, h] of all) { numbers.set(h.loud, o); o += h.loud.length; } new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) out[at + k * n + i] = own[i * 4 + k]!; return out;
}
function listOf(b: Uint8Array<ArrayBuffer>): [string, Heard][] {
  const at = 4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true), all = JSON.parse(new TextDecoder().decode(b.subarray(4, at))) as [string, number, number, number, number][], n = (b.length - at) / 4, numbers = new Float32Array(n), own = new Uint8Array(numbers.buffer); for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) own[i * 4 + k] = b[at + k * n + i]!;
  let o = 0; return all.map(([id, n, top, mean, many]) => [id, { n, top, mean, loud: numbers.slice(o, (o += many)) }]);
}
export function readEars(b: Uint8Array<ArrayBuffer>): void { for (const [id, h] of listOf(b)) ears.set(id, h); }
/** Whom the list knows. */
export const namesIn = (b: Uint8Array<ArrayBuffer>): Set<string> => new Set(listOf(b).map(([id]) => id));
/** Those of the list that a page has. */
export const someEars = (b: Uint8Array<ArrayBuffer>, has: (id: string) => boolean): Uint8Array<ArrayBuffer> => writeEars(listOf(b).filter(([id]) => has(id)));

/** A recording: 16-bit samples with four zeros on both sides, and how loud it is from moment to moment. */
export class Clip {
  private static count = 0;
  readonly num = ++Clip.count;
  readonly id: string;
  readonly info: SoundInfo;
  readonly rate: number;
  readonly seconds: number;
  /** Given away to the audio thread on first use, unless `keep`: lines and music may still have to go through a radio. Null as well as long as nobody has unpacked it, see `come`. */
  samples: Int16Array<ArrayBuffer> | null;
  private fetch: (() => Promise<Int16Array<ArrayBuffer>>) | null; private coming: Promise<Int16Array<ArrayBuffer>> | null = null;
  readonly keep: boolean;
  /** Loudness in file units, STEPS per second, low notes counting less, as they do for an ear; the loudest moment and the average. */
  readonly loud: Float32Array;
  readonly top: number;
  readonly mean: number;
  /** `fetch`: unpacks what is only known by ear. */
  constructor(id: string, info: SoundInfo, x: Float32Array | Measured | Heard, rate: number, keep = false, fetch: (() => Promise<Int16Array<ArrayBuffer>>) | null = null) {
    const m = x instanceof Float32Array ? tape.measure(x, rate, STEPS) : x, n = 'n' in m ? m.n : m.samples.length - 8; this.id = id; this.info = info; this.rate = rate; this.seconds = n / rate; this.keep = keep; this.samples = 'samples' in m ? m.samples : null; this.loud = m.loud; this.top = m.top; this.mean = m.mean; this.fetch = fetch;
  }
  /** Its samples, unpacked now if nobody has done it. Null: they have been given away. */
  come(): Promise<Int16Array<ArrayBuffer>> | null {
    if (this.samples) return Promise.resolve(this.samples); if (this.coming || !this.fetch) return this.coming; const n = Math.round(this.seconds * this.rate) + 8;
    this.coming = this.fetch().then((s) => { if (s.length !== n) { const own = new Int16Array(n); own.set(s.subarray(0, n - 4)); s = own; } /* another browser may make it a little longer: whoever plays it goes by the number everybody has */ if (this.keep) this.samples = s; return s; }); this.fetch = null; return this.coming;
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
/** Unpacked and measured. */
export const listened = async (bytes: Promise<Uint8Array<ArrayBuffer>>, rate: number): Promise<Measured> => measured(await decode(await bytes, rate), rate);
const load = (keep: boolean) => async (item: LibraryItem, get: (f: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<Clip> => { const h = heard(item.id), all = (): Promise<Measured> => listened(get('audio'), RATE); return new Clip(item.id, item.data as SoundInfo, h ?? (await all()), RATE, keep, h && (async () => (await all()).samples)); };
Assets.loader('sound', load(false));
Assets.loader('music', load(true));
