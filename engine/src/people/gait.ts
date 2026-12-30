import type { Clip } from './clips.ts';

/** One walk or run, measured: how fast it goes and when its feet come down. */
export interface Pace { clip: Clip; speed: number; cycles: number; length: number; stay: number }
const wrap = (x: number) => x - Math.floor(x);

/**
 * Walking and running by blending recorded gaits at the same moment of the step. Phase 0 is the left foot coming down, 0.5 the
 * right one; the phase advances with the distance covered, so feet keep pace with the ground at any speed.
 */
export class Gait {
  /** Steps taken, in cycles of two. */
  phase = 0;
  /** So much longer than usual are his steps, for he measures the last ones before he stops. */
  stretch = 1;
  /** Metres covered by one cycle right now. */
  length = 1.4;
  /** On stairs: how far one step takes him, a tread or two. 0 elsewhere. */
  stride = 0;
  /** What he walks with, each by its weight. `own`: played as it was recorded and not in step with the others; it stays so until it has faded out, or his whole body would leap in the moment he is told another walk. */
  readonly mix: { pace: Pace; w: number; own: boolean }[] = [];
  private paces: Pace[] = [];
  private back: Pace | null = null;
  private low: Pace | null = null;
  style: Pace | null = null; private had: Pace | null = null; /** Seconds in which he still goes over from one way to walk into another. */ private change = 0;
  styleShare = 0;
  /** Somebody has told him to walk so: then it is his walk, at its own speed and round about it, also where that is a run. The one he was born with only colours an ordinary walk. */
  told = false;
  hip: number;

  constructor(clips: ReadonlyMap<string, Clip>, sex: 'm' | 'f', hip: number, old: boolean) {
    this.hip = hip;
    const names = sex === 'm' ? ['m_walk_slow_01', 'm_walk_neutral', 'm_run_slow_01', 'm_run_neutral', 'm_run_fast_01'] : ['f_walk_slow_01', 'f_walk_neutral', 'f_walk_fast_01', 'f_run_neutral', 'f_run_fast_01'];
    for (const n of names) { const p = this.pace(clips.get(n)); if (p) this.paces.push(p); }
    this.back = this.pace(clips.get('walk_backwards'));
    this.low = this.pace(clips.get('walk_crouched'));
    void old;
  }
  /** Turns a clip into a pace for this body. */
  pace(clip: Clip | undefined): Pace | null {
    if (!clip?.strikes) return null;
    const cycles = clip.strikes.left.length, speed = (clip.speed * this.hip) / clip.hip;
    return { clip, speed, cycles, length: (speed * clip.seconds) / cycles, stay: (clip.strikes.stayL + clip.strikes.stayR) / 2 / (clip.seconds / cycles) };
  }
  /** Time in a clip at a phase. */
  time(p: Pace, phase: number, own = this.told && p === this.style): number {
    if (own) { const T = p.clip.seconds, t = p.clip.strikes!.left[0]! + (phase / p.cycles) * T; return ((t % T) + T) % T; } // as it was recorded, to the picture: whoever limps or hops takes a short step and a long one. Only ways to walk that are mixed have to fall into step
    const s = p.clip.strikes!, k = Math.floor(((phase % p.cycles) + p.cycles) % p.cycles), f = wrap(phase), l = s.left[k], next = k + 1 < p.cycles ? s.left[k + 1] : s.left[0] + p.clip.seconds;
    let r = s.right.find((x) => x > l && x < next) ?? s.right.map((x) => x + p.clip.seconds).find((x) => x > l && x < next) ?? (l + next) / 2;
    if (!(r > l)) r = (l + next) / 2;
    return (f < 0.5 ? l + (r - l) * f * 2 : r + (next - r) * (f - 0.5) * 2) % p.clip.seconds;
  }
  /** Decides which gaits play at this speed. Negative = backwards. `low` 0..1 how crouched. Within `dt` seconds the mix goes only a part of the way there: from forwards to backwards, or into another way to walk, nobody changes within one step of the game. */
  choose(speed: number, low: number, dt = 1): void {
    if (this.style !== this.had) { this.had = this.style; this.change = 0.7; } else this.change = Math.max(0, this.change - dt); // whoever is told to sneak, or to stop sneaking, goes over into it in his own time: his head is a span lower there
    const m = this.mix, a = Math.abs(speed), P = this.paces, k = m.length ? 1 - Math.exp(-dt * (this.change ? 4.5 : 13)) : 1; for (const x of m) x.w *= 1 - k;
    const put = (pace: Pace | null, w: number) => { if (!pace || w <= 0.004) return; const own = this.told && pace === this.style, x = m.find((q) => q.pace === pace && q.own === own); if (x) x.w += w * k; else m.push({ pace, w: w * k, own }); };
    const up = 1 - low;
    if (speed < -0.05 && this.back) put(this.back, up);
    else if (P.length) {
      let i = 0; while (i < P.length - 2 && a > P[i + 1].speed) i++;
      const p = P[i], q = P[Math.min(i + 1, P.length - 1)];
      let u = q === p ? 0 : Math.min(1, Math.max(0, (a - p.speed) / (q.speed - p.speed)));
      // Nobody half walks and half runs: the change happens quickly, somewhere around two metres a second.
      if (p.speed < 1.95 && q.speed > 2.2) { u = Math.min(1, Math.max(0, (a - 1.75) / 0.45)); u = u * u * (3 - 2 * u); }
      const s = this.style && low < 0.3 ? this.styleShare * (this.told ? this.suits(a) : Math.min(1, Math.max(0, (2 - a) / 0.5))) : 0;
      put(p, up * (1 - u) * (1 - s)); put(q, up * u * (1 - s)); if (s) put(this.style, up * s);
    }
    put(this.low, low); for (let i = m.length - 1; i >= 0; i--) if (m[i].w <= 0.004) m.splice(i, 1);
    let L = 0, W = 0; for (const { pace, w } of m) { L += pace.length * w; W += w; }
    const long = this.stride > 0 ? this.stride * 2 : W ? L / W : 1.4; this.length += (long - this.length) * (1 - Math.exp(-dt * 9));
  }
  /** How long his double step will be once he goes as fast as that. */
  longAt(v: number): number { const P = this.paces; if (this.stride > 0) return this.stride * 2; let i = 0; while (i < P.length - 2 && v > P[i + 1]!.speed) i++; const p = P[i], q = P[Math.min(i + 1, P.length - 1)]; return p && q ? p.length + (q.length - p.length) * (q === p ? 0 : Math.min(1, Math.max(0, (v - p.speed) / (q.speed - p.speed)))) : this.length; }
  /** How much of a way to walk he was told is left at this speed: half as fast again it still goes, further off legs would only flutter, and from a walk to a run (or from a run to a walk) everybody changes over. */
  private suits(a: number): number {
    const v = this.style!.speed, k = a / Math.max(0.1, v), ramp = (x: number, from: number, to: number): number => Math.min(1, Math.max(0, (x - from) / (to - from))); if (v > 2.2) return ramp(k, 0.4, 0.62) * (1 - ramp(k, 1.4, 1.8));
    return (1 - 0.75 * ramp(k, 1.9, 4.5)) * (1 - ramp(a, Math.max(1.75, v * 1.15), Math.max(2.2, v * 1.4)));
  }
  /** The walk he was told, while it is most of what one sees: its feet stand when the recording says so. Whoever limps, skips or drags a leg does not divide his rounds into halves. */
  /** How much of his walk is one that he was told, 0..1: it comes and goes by and by. */
  get exact(): number { let o = 0, W = 0; for (const x of this.mix) { W += x.w; if (x.own) o += x.w; } return W ? o / W : 0; }
  private get own(): Pace | null { return this.told && this.style && (this.mix.find((q) => q.own && q.pace === this.style)?.w ?? 0) > 0.6 ? this.style : null; }
  advance(metres: number, amount: number): number { const was = this.phase; this.phase += metres / (Math.max(this.told ? 0.12 : 0.35, this.length * Math.max(0.25, amount)) * this.stretch); return was; }
  /** The recorded walk or run whose speed is nearest. */
  nearest(v: number): Pace | null { let b: Pace | null = null; for (const p of this.paces) if (!b || Math.abs(p.speed - v) < Math.abs(b.speed - v)) b = p; return b; }
  /** From this speed on all of him walks: whoever was told to creep along on ice is in the middle of it at a quarter of a metre a second. */
  get full(): number { return this.told && this.style ? Math.min(0.7, this.style.speed * 0.8) : 0.7; }
  /** He stands and is about to set off: this foot goes first. */
  begins(left: boolean): void { const k = Math.floor(this.phase); for (let i = 0; i < 40; i++) { this.phase = k + i / 40 + 0.03; if (this.planted(left) || !this.planted(!left)) continue; this.phase = k + (i - 4) / 40; const was = this.phase; if (this.planted(left)) return; this.phase = was; } this.phase = k; }
  sample(w: number, q: Float32Array, hips: Float32Array, faces: Float32Array | null): void { for (const { pace, w: k, own } of this.mix) { const t = this.time(pace, this.phase, own); pace.clip.sample(t, w * k, q); pace.clip.hips(t, w * k, this.hip, hips); if (faces) pace.clip.faces(t, w * k, faces); } }
  /** How much of its time on the ground this foot has behind it, 0..1. */
  stance(left: boolean): number { const o = this.own; if (o) return Math.max(0, o.clip.stood(left, this.time(o, this.phase))); let s = 0, W = 0; const f = wrap(this.phase + (left ? 0 : 0.5)); for (const { pace, w } of this.mix) { s += w * Math.min(1, f / pace.stay); W += w; } return W ? s / W : 0; }
  /** Is this foot on the ground at the present phase? */
  planted(left: boolean): boolean { const o = this.own; if (o) return o.clip.stood(left, this.time(o, this.phase)) >= 0; let s = 0, W = 0; const f = wrap(this.phase + (left ? 0 : 0.5)); for (const { pace, w } of this.mix) { if (f < pace.stay) s += w; W += w; } return W > 0 && s > W * 0.5; }
}
