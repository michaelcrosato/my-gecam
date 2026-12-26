/*!
 * Pace and Track come from my-3D2dge's module HUB (engine/modules/hub.js, v0.186.0), https://github.com/michaelcrosato/my-3d2dge
 * MIT License. Copyright (c) 2026 Michael Crosato
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the
 * Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission
 * notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
 * HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
 * SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/**
 * What a copy may send, on the hub's clock: 30 a second, and what was saved up. The hub takes no more, whatever it is, and drops the rest. A timer of 33 ms would
 * not keep to it: browsers cut 33.3 to 33, that is 30.3 a second into a bucket that fills with 30, and after three minutes the first one is refused.
 */
export class Pace {
  readonly rate: number;
  /** The most that is saved up: half of what the hub allows, so its own clock may go a little differently. */
  readonly most: number;
  private left: number;
  private at = 0;
  constructor(rate = 30, most = 30) { this.rate = rate; this.left = this.most = most; }
  /** One message goes out at the time `t`, in seconds, or none may. */
  take(t: number): boolean {
    this.left = Math.min(this.most, this.left + Math.max(0, t - this.at) * this.rate); this.at = Math.max(this.at, t);
    if (this.left < 1 - 1e-9) return false; this.left--; return true;
  }
}

/** What the numbers of a frame mean, by their place in the list. */
export interface TrackShape {
  /** Where it is, and how fast it goes: used to carry on past the newest frame. */
  pos: readonly number[]; vel: readonly number[];
  /** Degrees: the short way round. */
  angles?: readonly number[];
  /** Held until the next frame: kinds, counters, switches. A change in `area` is never slid across: somebody was put somewhere else. */
  steps?: readonly number[]; area?: number;
  /** Farther than this off, and half a second's way at his speed, is no lateness but a jump: metres. */
  snap?: number;
  /** Drawn where it is by now instead of where it was: for what cannot stop or turn in a tenth of a second. Measured with a car at 160 km/h: 0.3 m off its own copy's way and not late, against 11 m late. `lead`: what goes on turning with it. */
  carry?(s: readonly number[]): boolean; lead?: readonly number[];
  /**
   * Between two frames along the curve that has his speed at both ends, instead of straight on: for whoever goes on feet. Measured on one who turns while he sprints: 1.3 mm beside his real way for
   * nineteen moments in twenty and 14 at the worst, on the line 7 and 28. Not for what hits something: its speed before the blow would take it into the wall.
   */
  bends?: boolean;
  /** Where an attitude begins, a quaternion: the same one has two signs, and between two frames it must not change over. */
  quats?: readonly number[];
  /** Seconds. Whoever sends only what has changed says nothing of a thing that stands: after a longer silence than this it has stood until just before it was heard of again. */
  rests?: number;
}
interface Frame { t: number; s: readonly number[] }

/** Drawn this much behind the lateness of nine messages in ten: a late or lost one then shows nothing. Measured: 0.1 s is no smoother, only later. */
export const BEHIND = 0.05;
/** So far a picture may run on past the newest frame before it stands: somebody on foot; a car, which goes on anyway. */
const AHEAD = 0.2, ROLLS = 0.7;
/** What a late frame changes is drawn away in this time, but never faster than one and a half times his own best pace: after a second without news he hurries to where he is, and does not fly there. */
const EASE = 0.1, HURRY = 1.5;
/** What arrives within so many seconds came in one go. */
const ONCE = 0.01;
/** Nothing here brakes or turns harder than this for long, m/s2; what does has hit something. */
const HARD = 60;
const around = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

/** How late what one sender says arrives, and how far behind the clock it is shown for that. In a shared world one for all that comes from him, so that everything in it is shown at one and the same moment. */
export class Delay {
  private late: { at: number; way: number; own: number }[] = [];
  /** Seconds after which what he says is here, as a rule, and below 0 in a world that is so late that he is further on than it is: what nine messages in ten have needed for the way in the last two seconds, and what two in three of the last second were behind the clock when they set off. */
  lag = 0;
  private was: { now: number; back: number } | null = null;
  private newest = -Infinity;
  /**
   * Something of the time `t` is there at `at`; it left at `sent`. `at` is the time of the world that shows it, in the step that finds it first: one that is behind the clock itself has had that much longer to wait for
   * it, and what is shown is late enough without counting that twice. What something newer has overtaken holds nobody up. The two parts are kept apart because a machine that has stood still for a moment catches up, and as long as it does everything it says is
   * late: that is no reason to show him later for seconds afterwards. One that is always late is known by two messages in three. Measured, a page that stands still for a second: 420 ms behind the network in
   * the six seconds after it with one rule for both, 100 with two.
   */
  heard(t: number, at: number, sent = t): void {
    // A page that has stood still for a while sends and takes what has piled up in one go. That counts once, as the newest of it: it says nothing about the way.
    if (t < this.newest) return; this.newest = t; const L = this.late, z = L.at(-1), s = Math.min(at, Math.max(t, sent)), way = at - s, own = s - t; if (z && Math.abs(at - z.at) < ONCE) { z.way = Math.min(z.way, way); z.own = Math.min(z.own, own); } else L.push({ at, way, own }); while (L[0]!.at < at - 2) L.shift();
    const share = (k: 'way' | 'own', last: number, part: number): number => { const q = L.filter((x) => x.at > at - last).map((x) => x[k]).sort((a, b) => a - b); return q[Math.max(0, Math.ceil(q.length * part) - 1)]!; }; this.lag = share('way', 2, 0.9) + share('own', 1, 0.66);
  }
  /**
   * It grows at a tenth of time's own pace, and at up to half of it when it is far off, as when somebody else's machine cannot keep up: nobody ever stands still for it or walks backwards. It shrinks at a
   * quarter of it: nobody sees that somebody walks so much faster for a second.
   */
  back(now: number): number {
    const w = this.was, want = this.lag + BEHIND, dt = w ? now - w.now : 0; if (w && !dt) return w.back;
    const back = w && dt > 0 ? Math.max(w.back - dt * 0.25, Math.min(w.back + dt * Math.min(0.5, Math.max(0.1, (want - w.back) * 2)), want)) : want; this.was = { now, back }; return back;
  }
}

/** Another player's frames, stamped on the hub's clock, which is one timeline on every device. `view(now)` is what to draw now. */
export class Track {
  readonly shape: TrackShape;
  private frames: Frame[] = [];
  private delay: Delay;
  /** Others are shown by the same delay: whoever hears of them all counts it. */
  private shares: boolean;
  /** The fastest he has been lately, m/s. */
  private top = 0;
  get lag(): number { return this.delay.lag; }
  /** When the last one arrived. */
  heard = -Infinity;
  constructor(shape: TrackShape, delay?: Delay) { this.shape = shape; this.shares = !!delay; this.delay = delay ?? new Delay(); }
  get newest(): readonly number[] | null { return this.frames.at(-1)?.s ?? null; }
  /** Seconds of the newest one. */
  get last(): number { return this.frames.at(-1)?.t ?? -Infinity; }

  /** A frame of the time `t` that arrived at `at`. One that comes late slots in; one that came before is dropped. */
  push(t: number, s: readonly number[], at = t, sent = t): void {
    const F = this.frames; let i = F.length; while (i > 0 && F[i - 1].t > t) i--;
    if (i > 0 && F[i - 1].t === t) return; const { rests, quats, vel } = this.shape, a = F[i - 1];
    if (quats && a) for (const k of quats) if (a.s[k] * s[k] + a.s[k + 1] * s[k + 1] + a.s[k + 2] * s[k + 2] + a.s[k + 3] * s[k + 3] < 0) { s = [...s]; for (let j = k; j < k + 4; j++) (s as number[])[j] *= -1; }
    if (rests && a && i === F.length && t - a.t > rests && vel.every((k) => Math.abs(a.s[k]) < 0.08)) { F.push({ t: t - 1 / 30, s: a.s }); i++; }
    F.splice(i, 0, { t, s }); const old = F[F.length - 1].t - 1; while (F.length > 2 && F[0].t < old) F.shift();
    this.heard = Math.max(this.heard, at); this.top = Math.max(this.top * 0.995, Math.hypot(...vel.map((k) => s[k]))); if (!this.shares) this.delay.heard(t, at, sent);
  }
  /** From here on he is where this says, whatever was told before: somebody else has moved him meanwhile. */
  begin(t: number, s: readonly number[]): void { this.frames = [{ t, s }]; this.shown = null; }

  /** The frames read at one time: numbers in between (`bends` says how), never across a change of `area`; past the newest carried on for a moment. */
  at(t: number): number[] | null {
    const F = this.frames, { angles = [], steps = [], area, bends, pos, vel } = this.shape; if (!F.length) return null;
    if (t <= F[0].t) return [...F[0].s]; const z = F[F.length - 1]; if (t >= z.t) return this.on(z, t - z.t);
    let i = F.length - 1; while (F[i - 1].t > t) i--;
    const a = F[i - 1], b = F[i], out = [...a.s]; if (a.s.length !== b.s.length || (area !== undefined && a.s[area] !== b.s[area])) return out;
    const u = (t - a.t) / (b.t - a.t);
    for (let k = 0; k < out.length; k++) if (!steps.includes(k) && k !== area) out[k] = angles.includes(k) ? out[k] + around(b.s[k] - out[k]) * u : out[k] + (b.s[k] - out[k]) * u;
    if (bends) pos.forEach((k, i) => { const h = b.t - a.t, d = b.s[k] - a.s[k]; out[k] += u * (1 - u) * ((1 - u) * (a.s[vel[i]] * h - d) - u * (b.s[vel[i]] * h - d)); }); // Hermite's, as the line and what the two speeds are more than its own
    return out;
  }
  /** Goes on from a frame as it was going: along its speed, and what has weight also gains, brakes and turns on as it did. */
  private on(z: Frame, dt: number): number[] {
    const { pos, vel, lead = [], carry } = this.shape, out = [...z.s], heavy = !!carry?.(z.s), d = Math.min(dt, heavy ? ROLLS : AHEAD); if (d <= 0) return out;
    const y = heavy ? this.before(z) : null, k = y ? 1 / (z.t - y.t) : 0, e = Math.min(d, 0.3);
    if (vel.length) pos.forEach((p, i) => { const v = z.s[vel[i]]; out[p] += v * d + (y ? Math.max(-HARD, Math.min(HARD, (v - y.s[vel[i]]) * k)) * e * e * 0.5 : 0); });
    if (y) for (const i of lead) out[i] += around(z.s[i] - y.s[i]) * k * e; return out;
  }
  private before(z: Frame): Frame | null { const F = this.frames, { area } = this.shape; for (let i = F.length - 2; i >= 0; i--) if (z.t - F[i].t > 0.08) return area !== undefined && F[i].s[area] !== z.s[area] ? null : F[i]; return null; }

  private shown: { now: number; back: number; raw: number[]; off: number[]; out: number[] } | null = null;
  /** What to draw now. The same moment gives the same answer; null before the first frame. */
  view(now: number): number[] | null {
    if (!this.frames.length) return null; const was = this.shown; if (was && was.now === now) return was.out;
    const { pos, vel, area, snap = 4 } = this.shape, carry = !!this.shape.carry?.(this.newest!), dt = was ? now - was.now : 0;
    const back = !carry ? this.delay.back(now) : was && dt > 0 ? Math.max(0, was.back - dt * 0.1) : 0, raw = this.at(now - back)!;
    let off = [0, 0, 0];
    if (was && dt > 0 && (area === undefined || raw[area] === was.raw[area])) {
      // A frame that came late has moved him by more than his own way: he is drawn where he was, and glides over.
      const on = dt - (back - was.back), dev = pos.map((k, i) => (vel.length ? raw[k] - was.raw[k] - raw[vel[i]] * on : 0)), far = Math.hypot(...dev), way = Math.hypot(...vel.map((k) => raw[k] * on));
      off = far > (carry ? 1e-3 : way + 1e-3) ? was.off.map((o, i) => o - dev[i]) : [...was.off];
      const gap = Math.hypot(...off), keep = Math.max(carry ? Math.exp(-dt / 0.16) : 1 - dt / EASE, gap ? 1 - (HURRY * Math.max(1, this.top) * dt) / gap : 0, 0); off = off.map((o) => o * keep); if (Math.hypot(...off) > snap + Math.hypot(...vel.map((k) => raw[k])) * 0.5) off = [0, 0, 0];
    }
    const out = [...raw]; pos.forEach((k, i) => { out[k] += off[i]; }); this.shown = { now, back, raw, off, out }; return out;
  }
}
