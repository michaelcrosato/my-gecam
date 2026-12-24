import { CAST, type Manner, type VoiceId } from './cast.ts';

/** First two resonances of the throat for each vowel, hertz, grown man. */
const VOWEL: Record<string, [number, number]> = { a: [720, 1150], e: [520, 1720], i: [330, 2100], o: [470, 880], u: [340, 980], y: [320, 1900] };
export const MURMUR_RATE = 16000;

/**
 * Somebody speaks, but one cannot make out a word: what a line sounds like before its voice has been rendered, or where no voice model is
 * installed. Rhythm, length and melody follow the text; the words stay behind the hand.
 */
export function murmur(text: string, voice: VoiceId, how: Manner, seconds: number): Float32Array {
  const [, age, pitch, throat] = CAST[voice], sr = MURMUR_RATE, out = new Float32Array(Math.ceil(seconds * sr)), beats: { v: [number, number]; at: number; long: number; stress: number }[] = [];
  let t = 0.05; const words = text.replace(/\[[^\]]*\]/g, ' ').toLowerCase().split(/\s+/).filter(Boolean);
  for (const w of words) {
    const groups = w.match(/[aeiouy]+|\d/g) ?? ['e']; groups.forEach((g, i) => { const long = (i === groups.length - 1 ? 0.19 : 0.165) * (g.length > 1 ? 1.15 : 1); beats.push({ v: VOWEL[g[0]] ?? VOWEL.e, at: t, long, stress: i === 0 && groups.length + w.length > 5 ? 1 : 0.72 }); t += long; });
    if (/[,;:]$/.test(w)) t += 0.16; if (/[.!?]$/.test(w)) t += 0.32;
  }
  const fit = (seconds - 0.12) / Math.max(0.2, t), high = how === 'loud' ? 1.7 : how === 'scared' ? 1.45 : how === 'sad' ? 0.92 : 1, asks = /\?\s*$/.test(text);
  let seed = 7; for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  let phase = 0, k = 0, amp = 0, f1 = 500, f2 = 1400, a1 = 0, a2 = 0, b1 = 0, b2 = 0, lp = 0, l2 = 0, wob = 0, tone = 0;
  for (let i = 0; i < out.length; i++) {
    const s = i / sr / fit; while (k < beats.length - 1 && s >= beats[k + 1].at) k++;
    const b = beats[k], u = b ? (s - b.at) / b.long : 2, on = u >= 0 && u < 0.86 ? Math.sin(Math.min(1, u / 0.86) * Math.PI) ** 0.6 * b.stress : 0; amp += (on - amp) * 0.004;
    if (b) { f1 += (b.v[0] / throat - f1) * 0.0012; f2 += (b.v[1] / throat - f2) * 0.0012; }
    wob += (rnd() - wob) * 0.002; const p = s / Math.max(0.3, t), f0 = pitch * high * (1.14 - 0.26 * p + (asks && p > 0.8 ? (p - 0.8) * 1.6 : 0) + (b ? b.stress - 0.8 : 0) * 0.35 + wob * (age > 65 ? 3 : 1.4)); phase += f0 / sr; if (phase >= 1) phase -= 1;
    // A soft buzz (or only breath) through two resonances, then a hand over the mouth.
    const src = how === 'air' ? rnd() * 0.55 : (phase < 0.6 ? Math.sin((phase / 0.6) * Math.PI) ** 2 : 0) - 0.3 + rnd() * (age > 65 ? 0.09 : 0.03); tone += (src - tone) * 0.45;
    const r1 = Math.exp((-Math.PI * 90) / sr), c1 = 2 * r1 * Math.cos((2 * Math.PI * f1) / sr), y1 = tone * (1 - r1) * 2 + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y1; const r2 = Math.exp((-Math.PI * 130) / sr), c2 = 2 * r2 * Math.cos((2 * Math.PI * f2) / sr), y2 = tone * (1 - r2) * 2 + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = y2;
    lp += ((y1 + y2 * 0.35) * amp - lp) * 0.3; l2 += (lp - l2) * 0.32; out[i] = l2;
  }
  let top = 1e-6; for (const x of out) top = Math.max(top, Math.abs(x)); for (let i = 0; i < out.length; i++) out[i] *= 0.6 / top;
  return out;
}
