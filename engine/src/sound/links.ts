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
}
export const LINKS = {
  police: { about: 'police two-way radio', lo: 330, hi: 2900, drive: 16, clip: 0.75, noise: -46, fm: true, tail: 0.13, click: true, peak: [1700, 1.2, 5], spl: 68 },
  aircraft: { about: 'aircraft and tower, always hissing', lo: 340, hi: 2500, drive: 18, clip: 0.9, noise: -27, fm: false, tail: 0, click: true, peak: [1500, 1, 5], spl: 74 },
  army: { about: 'field radio', lo: 380, hi: 2600, drive: 18, clip: 0.95, noise: -34, fm: true, tail: 0.18, click: true, peak: [1900, 1.4, 6], spl: 70 },
  phone: { about: 'telephone receiver', lo: 300, hi: 3400, drive: 6, clip: 0.25, noise: -48, fm: false, tail: 0, click: false, spl: 56 },
  intercom: { about: 'door or cabin intercom', lo: 260, hi: 4200, drive: 10, clip: 0.5, noise: -44, fm: false, tail: 0, click: false, peak: [900, 1, 4], spl: 66 },
  megaphone: { about: 'megaphone or car loudspeaker', lo: 420, hi: 4500, drive: 20, clip: 1, noise: -52, fm: false, tail: 0, click: true, peak: [1300, 2, 9], spl: 102 },
  tv: { about: 'television or transistor radio in the room', lo: 150, hi: 7500, drive: 3, clip: 0.1, noise: -58, fm: false, tail: 0, click: false, peak: [380, 1.2, 4], spl: 62 },
} satisfies Record<string, Link>;
export type LinkId = keyof typeof LINKS;

/** `signal` 1 is a strong station, 0.5 noisy with short gaps, below 0.2 hardly readable. Returns the voice as the set says it, a little longer. */
export function throughLink(x: Float32Array, sr: number, kind: LinkId, signal = 1, seed = 1): Float32Array {
  const s: Link = LINKS[kind], pre = Math.round(sr * (s.click ? 0.07 : 0)), post = Math.round(sr * (s.tail + 0.03)), out = new Float32Array(pre + x.length + post);
  let q = (seed * 2654435761) | 0 || 1; const rnd = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return (q >>> 0) / 2147483648 - 1; };
  const filter = (type: 'lp' | 'hp' | 'pk', f: number, Q: number, g = 0) => {
    const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q), A = 10 ** (g / 40), a0 = type === 'pk' ? 1 + al / A : 1 + al, a1 = -2 * c, a2 = type === 'pk' ? 1 - al / A : 1 - al;
    const b0 = type === 'pk' ? 1 + al * A : type === 'lp' ? (1 - c) / 2 : (1 + c) / 2, b1 = type === 'pk' ? -2 * c : type === 'lp' ? 1 - c : -(1 + c), b2 = type === 'pk' ? 1 - al * A : b0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (v: number) => { const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; };
  };
  const into = [filter('hp', s.lo, 0.54), filter('hp', s.lo, 1.3), filter('lp', s.hi, 0.54), filter('lp', s.hi, 1.3)], back = [filter('hp', s.lo * 0.9, 0.7), filter('lp', s.hi * 1.05, 0.54), filter('lp', s.hi * 1.05, 1.3), ...(s.peak ? [filter('pk', ...s.peak)] : [])], hiss = [filter('hp', s.lo, 0.7), filter('lp', s.hi, 0.7)];
  let rms = 0; for (const v of x) rms += v * v; rms = Math.sqrt(rms / Math.max(1, x.length)) || 1;
  const g0 = (0.16 / rms) * 10 ** (s.drive / 40), up = 1 - Math.exp(-1 / (0.003 * sr)), down = 1 - Math.exp(-1 / (0.12 * sr)), weak = Math.max(0, 1 - signal), nz = 10 ** (s.noise / 20) * (s.fm ? 1 + 40 * weak ** 2.2 : 1 + 5 * weak); let env = 0, gap = 0, left = 0, fade = 1;
  for (let i = 0; i < out.length; i++) {
    let v = (x[i - pre] ?? 0) * g0; for (const f of into) v = f(v); const e = Math.abs(v); env += (e - env) * (e > env ? up : down); v *= 0.42 / Math.max(0.42 / 10 ** (s.drive / 20), env);
    v = v * (1 - s.clip) + Math.tanh(v * 2.6) * 0.62 * s.clip; let n = rnd(); for (const f of hiss) n = f(n);
    if (weak > 0.15 && --left <= 0) { left = sr * (0.04 + 0.5 * (rnd() + 1) * signal); gap = rnd() > 1 - 1.1 * weak ? 1 : 0; if (gap) left = sr * (0.01 + 0.05 * (rnd() + 1)); } fade += ((gap ? 0.08 : 1) - fade) * 0.01; // a moving station fades for moments
    let y = v * fade + n * nz * 1.7 * (s.fm ? 1 + (1 - fade) * 5 : 1); if (i >= pre + x.length) y = i < pre + x.length + s.tail * sr ? n * 0.75 : 0;
    for (const f of back) y = f(y); if (s.click && (i < sr * 0.004 || Math.abs(i - pre * 0.35) < 2)) y += rnd() * 0.25; out[i] = Math.max(-1, Math.min(1, y * 0.9));
  }
  return out;
}
