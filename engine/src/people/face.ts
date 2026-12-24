import type { Mood } from '../contract.ts';
import type { Random } from '../core/random.ts';

type Weights = Record<string, number>;
/** What each mood does to a face at rest. Kept small: a tape blurs little, a mask looks false. */
const MOODS: Record<Mood, Weights> = {
  calm: { browInnerUp: 0.08 },
  happy: { smile: 0.5, eyesSquint: 0.28, browOuterUp: 0.12 },
  angry: { browDown: 0.75, noseSneer: 0.22, lipPress: 0.3, eyesSquint: 0.32, frown: 0.15 },
  scared: { browInnerUp: 0.7, eyesWide: 0.55, browOuterUp: 0.35, mouthStretch: 0.2, jawOpen: 0.07 },
  sad: { browInnerUp: 0.6, frown: 0.45, eyesSquint: 0.15 },
  tired: { eyesSquint: 0.38, browInnerUp: 0.15, frown: 0.12 },
  hurt: { browDown: 0.5, browInnerUp: 0.3, eyesSquint: 0.6, mouthStretch: 0.4, noseSneer: 0.3, jawOpen: 0.08 },
  drunk: { eyesSquint: 0.42, smile: 0.18, browOuterUp: 0.3, jawOpen: 0.05 },
};
/** Letters to mouth shapes: rough, but lips hit closed on m, b and p, and round on o and w, which is what one reads. */
const LETTERS: [RegExp, string, number][] = [[/^(sh|ch|j)/, 'viseme_CH', 0.11], [/^th/, 'viseme_TH', 0.09], [/^(ee|ea|ie)/, 'viseme_ih', 0.13], [/^(oo|ou|ow|ew)/, 'viseme_ou', 0.14], [/^(ai|ay|ei|ey)/, 'viseme_E', 0.14], [/^(oa|aw|au)/, 'viseme_oh', 0.14], [/^[mbp]+/, 'viseme_PP', 0.09], [/^[fv]+/, 'viseme_FF', 0.09], [/^[sz]+|^c(?=[eiy])/, 'viseme_SS', 0.09], [/^[tdl]+/, 'viseme_DD', 0.07], [/^n+/, 'viseme_nn', 0.07], [/^r+/, 'viseme_RR', 0.08], [/^[ckgqx]+/, 'viseme_kk', 0.07], [/^a/, 'viseme_aa', 0.13], [/^e(?=\b)/, '', 0], [/^e/, 'viseme_E', 0.11], [/^[iy]/, 'viseme_ih', 0.1], [/^o/, 'viseme_oh', 0.13], [/^u/, 'viseme_ou', 0.11], [/^w/, 'viseme_ou', 0.09], [/^h/, 'viseme_aa', 0.04]];
interface Sound { shape: string; at: number; long: number }

/** Mouth shapes of a line with their times, starting at 0 for the first sound. */
export function mouthOf(text: string): { sounds: Sound[]; seconds: number } {
  const sounds: Sound[] = []; let s = text.toLowerCase().replace(/[^a-z0-9' .,;:!?-]/g, ' ').replace(/\d/g, (d) => ` ${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][+d]} `), t = 0;
  while (s) {
    if (/^[.!?]/.test(s)) { t += 0.34; s = s.replace(/^[.!?\s]+/, ''); continue; }
    if (/^[,;:-]/.test(s)) { t += 0.2; s = s.replace(/^[,;:\s-]+/, ''); continue; }
    if (/^[\s']/.test(s)) { t += /^\s/.test(s) ? 0.03 : 0; s = s.slice(1); continue; }
    let hit = false;
    for (const [re, shape, long] of LETTERS) { const m = re.exec(s); if (m) { if (shape) { sounds.push({ shape, at: t, long }); t += long * 0.82; } s = s.slice(m[0].length || 1); hit = true; break; } }
    if (!hit) s = s.slice(1);
  }
  return { sounds, seconds: Math.max(0.5, t + 0.15) };
}

/** Lips, lids and brows of one person. */
export class Face {
  readonly now: Weights = {};
  mood: Mood = 'calm';
  /** Extra strength of the mood for a moment, 0..1. */
  strain = 0;
  private r: Random;
  private rest: Weights;
  private blinkIn: number;
  private blink = -1;
  private speech: { sounds: Sound[]; t: number; rate: number; level: () => number | null; end: number } | null = null;
  private open = 0;
  shut = 0;
  constructor(r: Random) { this.r = r; this.rest = { browInnerUp: r.range(0, 0.15), smile: r.range(0, 0.12), browOuterUp: r.range(0, 0.1), eyesSquint: r.range(0, 0.12) }; this.blinkIn = r.range(0.3, 4); }

  /** Moves the lips to a line that takes `seconds`; `level` is the loudness of the voice right now, or null if there is none. */
  speak(text: string, seconds: number, level: () => number | null): void { const m = mouthOf(text); this.speech = { sounds: m.sounds, t: 0, rate: m.seconds / Math.max(0.3, seconds), level, end: seconds }; }
  hush(): void { this.speech = null; }
  /** A blink right now: people blink when they turn their eyes away or are startled. */
  wink(): void { if (this.blink < 0) this.blink = 0; }

  step(dt: number, alive: boolean): void {
    const w = this.now, m = MOODS[this.mood], k = 1 - Math.exp(-dt * 5), quick = 1 - Math.exp(-dt * 26), fear = this.mood === 'scared' ? 0.6 : 1;
    this.strain = Math.max(0, this.strain - dt * 0.4);
    const want: Weights = {};
    if (alive) { for (const n in this.rest) want[n] = this.rest[n]; for (const n in m) want[n] = Math.max(want[n] ?? 0, m[n as keyof Weights] * (1 + this.strain * 0.5)); } else { want.jawOpen = 0.18; }
    // --- lids
    if (alive) {
      if (this.blink < 0 && (this.blinkIn -= dt) <= 0) { this.blink = 0; this.blinkIn = this.r.range(1.6, 6) * fear; if (this.r.chance(0.15)) this.blinkIn = 0.25; }
      if (this.blink >= 0) { this.blink += dt; if (this.blink > 0.26) this.blink = -1; }
    }
    const b = this.blink, lids = !alive ? 0.55 : b < 0 ? 0 : b < 0.08 ? b / 0.08 : b < 0.12 ? 1 : Math.max(0, 1 - (b - 0.12) / 0.13);
    w.blinkLeft = w.blinkRight = Math.max(lids, this.shut);
    // --- lips
    const s = this.speech, mouth: Weights = {};
    let voice = 0;
    if (s) {
      s.t += dt;
      if (s.t > s.end + 0.1) this.speech = null;
      const lv = s.level(), t = s.t * s.rate;
      let any = 0;
      for (const x of s.sounds) { if (x.at > t + 0.12) break; const u = (t - x.at + 0.04) / (x.long + 0.06); if (u > 0 && u < 1) { const p = Math.sin(u * Math.PI); mouth[x.shape] = Math.max(mouth[x.shape] ?? 0, p); any = Math.max(any, p); } }
      voice = lv === null ? any * 0.75 : Math.min(1, lv * 1.6) * (0.35 + 0.65 * any);
    }
    this.open += (voice - this.open) * quick;
    for (const n of SHAPES) { const x = (mouth[n] ?? 0) * (n === 'viseme_PP' || n === 'viseme_FF' ? 0.8 : 0.25 + 0.33 * this.open); w[n] = (w[n] ?? 0) + (x - (w[n] ?? 0)) * quick; }
    want.jawOpen = Math.min(0.34, (want.jawOpen ?? 0) + (0.13 + 0.17 * this.strain) * this.open * (1 - (mouth.viseme_PP ?? 0)));
    if (s && want.smile) want.smile *= 0.7;
    for (const n of PARTS) w[n] = (w[n] ?? 0) + ((want[n] ?? 0) - (w[n] ?? 0)) * (n === 'jawOpen' ? quick : k);
  }
}
const SHAPES = ['PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'ih', 'oh', 'ou'].map((n) => 'viseme_' + n), PARTS = ['eyesWide', 'eyesSquint', 'browInnerUp', 'browOuterUp', 'browDown', 'jawOpen', 'smile', 'frown', 'mouthStretch', 'noseSneer', 'upperLipUp', 'lipPress'];
