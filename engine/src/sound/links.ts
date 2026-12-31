import { aside } from '../core/aside.ts';
import type { RoomId } from './cast.ts';

/** What a voice passes through before a loudspeaker says it again. */
export interface Link {
  about: string;
  lo: number; hi: number;
  /** Squeezing before the transmitter in dB, and how hard it clips, 0..1. */
  drive: number; clip: number;
  /** Noise under the voice, dBFS. FM sets are quiet until the station gets weak; AM always hisses. */
  noise: number; fm: boolean;
  /** Hiss after the button is let go, seconds; the click of the button itself. */
  tail: number; click: boolean;
  peak?: [hz: number, q: number, db: number];
  /** Loudness of the set at 1 m. */
  spl: number;
  /** A far station fades and breaks up: 1 = strong. */
  signal?: number;
}
/** Sets that somebody has at his ear, on his chest or on the dashboard: he turns them up until he understands. A television, a megaphone and a station out of reach are only heard. */
export const AT_EAR = /^(?:police|aircraft|army|phone|intercom)$/;
/** What somebody holds away from his ear, for everybody around: it is heard from where he stands. */
export const OUT_LOUD = /^(?:megaphone|tv)$/;
export const LINKS = {
  police: { about: 'police two-way radio', lo: 330, hi: 2900, drive: 16, clip: 0.75, noise: -46, fm: true, tail: 0.13, click: true, peak: [1700, 1.2, 5], spl: 68 },
  aircraft: { about: 'aircraft and tower, always hissing', lo: 340, hi: 2500, drive: 18, clip: 0.9, noise: -27, fm: false, tail: 0, click: true, peak: [1500, 1, 5], spl: 74 },
  army: { about: 'field radio', lo: 380, hi: 2600, drive: 18, clip: 0.95, noise: -34, fm: true, tail: 0.18, click: true, peak: [1900, 1.4, 6], spl: 70 },
  phone: { about: 'telephone receiver', lo: 300, hi: 3400, drive: 6, clip: 0.25, noise: -48, fm: false, tail: 0, click: false, spl: 56 },
  intercom: { about: 'door or cabin intercom', lo: 260, hi: 4200, drive: 10, clip: 0.5, noise: -44, fm: false, tail: 0, click: false, peak: [900, 1, 4], spl: 66 },
  megaphone: { about: 'megaphone or car loudspeaker', lo: 420, hi: 4500, drive: 20, clip: 1, noise: -52, fm: false, tail: 0, click: true, peak: [1300, 2, 9], spl: 102 },
  far: { about: 'two-way radio at the edge of its reach: noise, gaps, hard to understand', lo: 360, hi: 2700, drive: 18, clip: 0.9, noise: -40, fm: true, tail: 0.3, click: true, peak: [1700, 1.2, 5], spl: 68, signal: 0.5 },
  tv: { about: 'television or transistor radio in the room', lo: 150, hi: 7500, drive: 3, clip: 0.1, noise: -58, fm: false, tail: 0, click: false, peak: [380, 1.2, 4], spl: 62 },
} satisfies Record<string, Link>;
export type LinkId = keyof typeof LINKS;

type Filter = 'lp' | 'hp' | 'pk';
/** Filters of the microphone, how hard the station squeezes (ratio), and how loud the walls of the little room answer, dB. */
interface Room { shape: [Filter, number, number, number?][]; ratio: number; walls: number }
const ROOMS: Record<RoomId, Room> = {
  booth: { shape: [['hp', 125, 0.7], ['pk', 520, 1, 2], ['pk', 3600, 0.8, 5], ['lp', 7800, 0.7]], ratio: 5, walls: -15 },
  studio: { shape: [['hp', 65, 0.7], ['pk', 170, 0.8, 2.5], ['pk', 4800, 0.8, 2]], ratio: 2.5, walls: -30 },
};

/** How a recording is kept: 16-bit samples with four zeros on both sides, and how loud it is from moment to moment. */
export interface Measured { samples: Int16Array<ArrayBuffer>; loud: Float32Array<ArrayBuffer>; top: number; mean: number }
/** Whatever goes over a whole recording, sample by sample. It uses nothing from outside: while a game starts, helpers do it beside the page's thread (core/aside.ts). */
function tapeCore() {
  /** Runs a biquad filter over a whole recording, in place. */
  function biquad(x: Float32Array, sr: number, type: Filter, f: number, Q: number, g = 0): void {
    const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q), A = 10 ** (g / 40), pk = type === 'pk', a0 = pk ? 1 + al / A : 1 + al, a1 = (-2 * c) / a0, a2 = (pk ? 1 - al / A : 1 - al) / a0;
    const b0 = (pk ? 1 + al * A : type === 'lp' ? (1 - c) / 2 : (1 + c) / 2) / a0, b1 = (pk ? -2 * c : type === 'lp' ? 1 - c : -(1 + c)) / a0, b2 = pk ? (1 - al * A) / a0 : b0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2 + 1e-18; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  }
  /** The voice of somebody who speaks over the programme, as the station sends it: `booth` is a headset in a box above the stands, `studio` a narrator close to his microphone. */
  function room(x: Float32Array, sr: number, s: Room, seed: number): Float32Array {
    const out = new Float32Array(x.length + Math.round(sr * 0.12)); let q = (seed * 2654435761) | 0 || 1; const rnd = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return (q >>> 0) / 4294967296; };
    let e = 0, n = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; if (v > 0.01 || v < -0.01) { e += v * v; n++; } } const rms = Math.sqrt(e / Math.max(1, n)) || 0.1, up = 1 - Math.exp(-1 / (0.004 * sr)), down = 1 - Math.exp(-1 / (0.11 * sr)), top = rms * 3.2, least = rms * 0.6;
    out.set(x); for (const f of s.shape) biquad(out, sr, ...f);
    // The station's compressor, its gain worked out every sixteenth sample.
    for (let i = 0, env = 0, g = 1; i < x.length; i += 16) { const to = Math.min(x.length, i + 16); for (let k = i; k < to; k++) { const a = out[k] < 0 ? -out[k] : out[k]; env += (a - env) * (a > env ? up : down); } const g1 = env > least ? (env / least) ** (1 / s.ratio - 1) : 1, d = (g1 - g) / 16; for (let k = i; k < to; k++) { g += d; out[k] *= g; } }
    // Glass, desk and ceiling are one or two metres away; after a tenth of a second nothing is left.
    const back = new Float32Array(out.length); for (let t = 0; t < 16; t++) { const at = 0.0021 + 0.0052 * t + 0.003 * rnd(), d = Math.round(at * sr), g = (rnd() < 0.5 ? -1 : 1) * 10 ** ((s.walls - 60 * (at / 0.2)) / 20); for (let i = d; i < out.length; i++) back[i] += out[i - d] * g; }
    biquad(back, sr, 'lp', 3200, 0.6); for (let i = 0; i < out.length; i++) { const y = (out[i] + back[i]) / top, z = y * y; out[i] = y > 3 ? top : y < -3 ? -top : (top * y * (27 + z)) / (27 + 9 * z); }
    return out;
  }

  /** `signal` 1 is a strong station, 0.5 noisy with short gaps, below 0.2 hardly readable. Returns the voice as the set says it, a little longer. */
  function link(x: Float32Array, sr: number, s: Link, signal: number, seed: number): Float32Array {
    const pre = Math.round(sr * (s.click ? 0.07 : 0)), post = Math.round(sr * (s.tail + 0.03)), out = new Float32Array(pre + x.length + post);
    let q = (seed * 2654435761) | 0 || 1; const rnd = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return (q >>> 0) / 2147483648 - 1; };
    const lo = s.lo, hi = s.hi, end = pre + x.length; out.set(x, pre); const hiss = new Float32Array(out.length), dice = new Float32Array(out.length); for (let i = 0; i < out.length; i++) dice[i] = hiss[i] = rnd(); biquad(hiss, sr, 'hp', lo, 0.7); biquad(hiss, sr, 'lp', hi, 0.7);
    let rms = 0; for (let i = 0; i < x.length; i++) rms += x[i] * x[i]; rms = Math.sqrt(rms / Math.max(1, x.length)) || 1;
    const g0 = (0.16 / rms) * 10 ** (s.drive / 40), up = 1 - Math.exp(-1 / (0.003 * sr)), down = 1 - Math.exp(-1 / (0.12 * sr)), weak = Math.max(0, 1 - signal), nz = 10 ** (s.noise / 20) * (s.fm ? 1 + 40 * weak ** 2.2 : 1 + 5 * weak) * 1.7, least = 0.42 / 10 ** (s.drive / 20); let env = 0, gap = 0, left = 0, fade = 1;
    biquad(out, sr, 'hp', lo, 0.54); biquad(out, sr, 'hp', lo, 1.3); biquad(out, sr, 'lp', hi, 0.54); biquad(out, sr, 'lp', hi, 1.3);
    for (let i = 0; i < out.length; i++) {
      let v = out[i] * g0; const e = v < 0 ? -v : v; env += (e - env) * (e > env ? up : down); v *= 0.42 / (env > least ? env : least); v = v * (1 - s.clip) + Math.tanh(v * 2.6) * 0.62 * s.clip; const n = hiss[i];
      if (weak > 0.15 && --left <= 0) { left = sr * (0.04 + 0.5 * (rnd() + 1) * signal); gap = rnd() > 1 - 1.1 * weak ? 1 : 0; if (gap) left = sr * (0.01 + 0.05 * (rnd() + 1)); } fade += ((gap ? 0.08 : 1) - fade) * 0.01; // a moving station fades for moments
      out[i] = i < end ? v * fade + n * nz * (s.fm ? 1 + (1 - fade) * 5 : 1) : i < end + s.tail * sr ? n * 0.75 : 0;
    }
    biquad(out, sr, 'hp', lo * 0.9, 0.7); biquad(out, sr, 'lp', hi * 1.05, 0.54); biquad(out, sr, 'lp', hi * 1.05, 1.3); if (s.peak) biquad(out, sr, 'pk', ...s.peak);
    for (let i = 0; i < out.length; i++) { let y = out[i]; if (s.click && (i < sr * 0.004 || Math.abs(i - pre * 0.35) < 2)) y += dice[i] * 0.25; y *= 0.9; out[i] = y > 1 ? 1 : y < -1 ? -1 : y; }
    return out;
  }

  /** `steps`: how many times per second the loudness is taken, in file units; low notes count less, as they do for an ear. */
  function measure(x: Float32Array, rate: number, steps: number): Measured {
    const s = new Int16Array(x.length + 8), n = rate / steps, e = new Float32Array(Math.max(1, Math.ceil(x.length / n)));
    let k = 0, next = n, sum = 0, c = 0, top = 1e-6, low = 0, all = 0; const deep = 1 - Math.exp((-2 * Math.PI * 500) / rate);
    for (let i = 0; i < x.length; i++) {
      const v = x[i]; s[i + 4] = v > 1 ? 32767 : v < -1 ? -32768 : v * 32767; low += (v - low) * deep; sum += (v - low) ** 2; c++;
      if (i + 1 >= next || i + 1 === x.length) { if (k < e.length) { e[k] = Math.sqrt(sum / c); if (e[k] > top) top = e[k]; all += sum; } k++; next += n; sum = c = 0; }
    }
    return { samples: s, loud: e, top, mean: Math.sqrt(all / Math.max(1, x.length)) };
  }
  /** The samples as numbers from -1 to 1. */
  function wave(s: Int16Array): Float32Array { const x = new Float32Array(s.length - 8); for (let i = 0; i < x.length; i++) x[i] = s[i + 4] / 32768; return x; }
  /** So many samples a recording has when it comes out of a set or a room: both take a little longer. */
  const lasts = (n: number, sr: number, how: Link | Room): number => ('walls' in how ? n + Math.round(sr * 0.12) : Math.round(sr * (how.click ? 0.07 : 0)) + n + Math.round(sr * (how.tail + 0.03)));
  return {
    room, link, measure, wave, lasts,
    /** The same recording as a set or a station sends it, as it is kept. */
    sent: (s: Int16Array, rate: number, how: Link | Room, signal: number, seed: number, steps: number): Measured => measure('walls' in how ? room(wave(s), rate, how, seed) : link(wave(s), rate, how, signal, seed), rate, steps),
  };
}
export const tape = tapeCore(), tapeAside = aside('tape', tapeCore);
/** What a link or a little room is made of, for `tape.sent`. */
export const wayOf = (kind: LinkId | RoomId): [how: Link | Room, signal: number] => (kind in ROOMS ? [ROOMS[kind as RoomId], 1] : [LINKS[kind as LinkId], (LINKS[kind as LinkId] as Link).signal ?? 0.86]);
/** The voice of somebody who speaks over the programme, see `room`. */
export const inRoom = (x: Float32Array, sr: number, kind: RoomId, seed = 1): Float32Array => tape.room(x, sr, ROOMS[kind], seed);
/** A voice over a radio, a telephone, a loudspeaker, see `link`. */
export const throughLink = (x: Float32Array, sr: number, kind: LinkId, signal = 1, seed = 1): Float32Array => tape.link(x, sr, LINKS[kind], signal, seed);
