import type { createEngineCore, EngineCore, EngineSpec } from './engine-core.ts';
import type { createRecorderCore, RecorderCore, RecorderSpec, RecorderState, Turned } from './recorder-core.ts';

/** Starts one recorded sound. Times are in samples of the recording, `wait` in seconds. */
export interface StartMail {
  id: number; buf: number; from: number; to: number;
  /** Loop between these two; without them the sound ends at `to`. */
  loop?: [number, number];
  /** Seconds before it begins: the way through the air. */
  wait?: number; fade?: number;
  /** A bed: no place, wide in stereo, wandering through the recording so that nothing comes round again. Seconds between jumps. */
  wander?: [number, number];
  /** Laid over the finished recording instead of being heard by the microphone. */
  over?: boolean;
  /** Comes out of a small loudspeaker: no deep notes. */
  small?: boolean;
  /** A voice from a radio or telephone at the ear, and how loud it is there in a quiet place, dB SPL. Whoever wears it turns it up until he understands it. */
  ear?: number;
  /** With `over`: spoken into a microphone of its own, 1 = wireless under a shirt, 2 = held in the hand. It reaches the tape beside the camera's microphone. */
  mic?: 0 | 1 | 2;
  /** Somebody speaks: the player may have turned voices apart from everything else. */
  say?: boolean;
}
/** An engine: `far` ones are played from a few short turns of the same synthesiser and cost almost nothing. */
export interface EngineMail { id: number; key: string; spec: EngineSpec; seed: number; far: boolean; tyre: boolean }
export type StudioMail =
  | { buf: number; x: Int16Array; rate: number } | { start: StartMail } | { stop: number; fade: number }
  | { engine: EngineMail } | { machine: string; spec: RecorderSpec } | { bump: number } | { cut: true } | { clear: true } | { /** Recordings nobody will ask for again. */ forget: number[] } | { step: Float32Array };

/**
 * Where the numbers of one step stand. HEAD numbers, then echoes, sounds and engines, each with a fixed length. The last two of the head say how much of the world's sounds and of its
 * voices the player has turned away, 0 nothing .. 1 all.
 */
export const LAYOUT = { HEAD: 20, ECHO: 4, SOUND: 8, ENGINE: 17 } as const;
export interface Meter { /** dB SPL at the microphone. */ level: number; /** What the camera adds itself: wind, hand, motor, hiss. */ own: number; /** Energy of the original sound on the tape beneath voices and music laid over it. */ beneath: number; /** Gain from sound pressure to tape, dB. */ gain: number; clipped: number }
export interface StudioCore {
  mail(m: StudioMail): void;
  /** Renders 128 samples. False when nothing was heard from the game for a while and the tape stands still. */
  process(outL: Float32Array, outR: Float32Array): boolean;
  meter(): Meter;
  /** What reached the microphone from each sound since the last call: mean square pressure in pascal, low notes counting less, as for an ear. Of what is laid over the programme: its energy on the tape, full scale = 1. */
  shares(): { sounds: Map<number, number>; total: number; out: number };
}

/**
 * Everything between the sounds of the world and the tape: places every sound by travel time, distance, air and walls, adds echoes and
 * the hall of the place, and hands the sum to the recorder. One closed function: it runs on the audio thread through toString().
 */
export function createStudioCore(sr: number, makeRecorder: typeof createRecorderCore, makeEngine: typeof createEngineCore): StudioCore {
  const B = 128, HEAD = 20, ECHO = 4, SOUND = 8, ENGINE = 17, TAU = Math.PI * 2, UNIT = 1 / 32768;
  const pole = (hz: number) => (hz > 17500 ? 1 : 1 - Math.exp((-TAU * hz) / sr)), kShelf = pole(3000), kDeep = pole(500), kSmall = 1 - Math.exp((-2 * Math.PI * 190) / sr);
  let seed = 88172645; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

  // ---- what is playing
  interface Buf { x: Int16Array; rate: number }
  interface Head { p: number; q: number; mix: number; left: number }
  /** One path from a sound to the microphone: two gains, treble lost in walls and air, treble lost behind the camera. */
  interface Path { gl: number; gr: number; room: number; k: number; hi: number; tl: number; tr: number; troom: number; tk: number; thi: number; a: number; b: number; c: number; w: number; e: number }
  interface Voice extends Path { id: number; x: Int16Array; ratio: number; p: number; from: number; /** Samples of its recording it has gone since it began at `from`, loops and all. */ went: number; end: number; lo: number; span: number; inc: number; tinc: number; wait: number; env: number; slope: number; fresh: boolean; over: boolean; small: boolean; s1: number; s2: number; ear: number; mic: number; say: boolean; heads: Head[] | null; wander: [number, number]; dead: boolean }
  interface Port extends Path { ring: Float32Array; d: number; v: number; td: number }
  interface Motor { id: number; core: EngineCore | null; /** It knows how loud it is, and can be heard. */ ready: boolean; ports: Port[]; turns: Turns | null; tyre: Turns | null; pos: number[]; ctl: { speed: number; load: number; air: number }; want: [number, number, number]; env: number; slope: number; fresh: boolean; dead: boolean; t: number }
  /** Short loops of an engine at a few speeds, made once for every engine too far away to be worth computing. */
  interface Turns { spec: EngineSpec; loops: { x: Float32Array; at: number }[]; todo: { at: number; load: number; n: number }[]; core: EngineCore | null; calib: number; raw: Float32Array; done: number }
  const bufs = new Map<number, Buf>(), /** Sounds that are to begin and whose recording has not come yet, each with the last that a step has said of it: a short one is over for the game before its recording is here, and no step speaks of it any more. `at`: when it was to begin. */ early = new Map<number, { s: StartMail; told: Float32Array | null; at: number }[]>(), voices: Voice[] = [], motors: Motor[] = [], turns = new Map<string, Turns>();
  const path = (): Path => ({ gl: 0, gr: 0, room: 0, k: 1, hi: 1, tl: 0, tr: 0, troom: 0, tk: 1, thi: 1, a: 0, b: 0, c: 0, w: 0, e: 0 });

  // ---- busses
  const micL = new Float32Array(B), micR = new Float32Array(B), room = new Float32Array(B), over = new Float32Array(B), one = new Float32Array(B), two = new Float32Array(B), hallL = new Float32Array(B), hallR = new Float32Array(B), earL = new Float32Array(B), earR = new Float32Array(B);
  // ---- what the player has turned down: factors for voices (sa) and for everything else (fx). While both are the same the recorder does it alone; else voices have busses of their own
  const sayL = new Float32Array(B), sayR = new Float32Array(B), keepL = new Float32Array(B), keepR = new Float32Array(B), turned: Turned = { from: 1, to: 1, l: null, r: null };
  let fx = 1, sa = 1, tfx = 1, tsa = 1, apart = false;
  /** Samples played since the last step; and what ended since somebody last asked for `shares`, if anybody does. */
  let played = 0, asked = false; const ended = new Map<number, number>();
  let hasOver = false, now = 0, silent = 1 << 30, live = 0, duck = 1, tduck = 1, under = 1, tunder = 1, jump = false, outE = 0, micE = 0, micW = 0, mixW = 0, heard = 0;
  const state: RecorderState = { wind: 0, handling: 0, motor: 1, zoom: 0, wear: 0 }, want: RecorderState = { ...state };
  let machine: RecorderCore | null = null; const machines = new Map<string, RecorderCore>();
  // ---- the radio at the ear: how loud it speaks there, how loud everything else is, how far it is turned up and the rest turned down (dB and factors)
  const pressed: RecorderState = { ...state }, perBlock = (tau: number) => 1 - Math.exp(-B / (tau * sr)), kNoise = perBlock(0.04), kUp = perBlock(0.15), kDown = perBlock(0.7), kPress = perBlock(0.07), kFree = perBlock(0.5);
  let ear = 0, noise = 30, steady = 30, settling = 60, begins = false, lift = 0, press = 0, earGain = 1, pressGain = 1, loudest = 95, hiss = -50;

  /** Sends `one` down a path: walls and air, the camera's back, then to the two capsules and into the room. */
  function send(p: Path, g0: number, g1: number, from: number, to: number, say = false): void {
    if (jump) { p.gl = p.tl; p.gr = p.tr; p.room = p.troom; p.k = p.tk; p.hi = p.thi; }
    const s = 0.22, n = 1 / B, gl1 = p.gl + (p.tl - p.gl) * s, gr1 = p.gr + (p.tr - p.gr) * s, rm1 = p.room + (p.troom - p.room) * s; p.k += (p.tk - p.k) * 0.12; p.hi += (p.thi - p.hi) * 0.12;
    const k = p.k, hi = p.hi, outL = say && apart ? sayL : micL, outR = say && apart ? sayR : micR, hall = say && apart ? theirs!.room : room, dl = (gl1 * g1 - p.gl * g0) * n, dr = (gr1 * g1 - p.gr * g0) * n, dm = (rm1 * g1 - p.room * g0) * n; let gl = p.gl * g0 + dl * from, gr = p.gr * g0 + dr * from, gm = p.room * g0 + dm * from, a = p.a, b = p.b, c = p.c, w = p.w, e = 0;
    for (let i = from; i < to; i++) {
      a += (one[i] - a) * k; b += (a - b) * k; c += (b - c) * kShelf; const y = c + (b - c) * hi, l = y * gl;
      const r = y * gr, m = (l + r) * 0.5; outL[i] += l; outR[i] += r; hall[i] += b * gm; w += (m - w) * kDeep; e += (m - w) * (m - w); gl += dl; gr += dr; gm += dm;
    }
    p.a = a + 1e-20; p.b = b; p.c = c; p.w = w; p.gl = gl1; p.gr = gr1; p.room = rm1; p.e += e * pressGain * pressGain;
  }

  function play(v: Voice): void {
    if (v.fresh) return; if (v.dead) { v.went += B * v.inc * v.ratio; return; }
    let from = 0;
    if (v.wait > 0) { if (v.wait >= B) { v.wait -= B; return; } from = v.wait | 0; v.wait = 0; }
    if (jump) v.inc = v.tinc; v.inc += (v.tinc - v.inc) * 0.25;
    const x = v.x, inc = v.inc * v.ratio, g0 = v.env, g1 = Math.max(0, Math.min(1, v.env + v.slope * B)); let to = B, p = v.p;
    if (v.span <= 0) { const n = Math.ceil((v.end - p) / inc); if (n <= from) { v.dead = true; return; } if (from + n < B) to = from + n; }
    one.fill(0);
    for (let i = from; i < to; i++) {
      const k = p | 0, f = p - k, m = x[k - 1], a = x[k], b = x[k + 1], c = x[k + 2];
      one[i] = (a + 0.5 * f * (b - m + f * (2 * m - 5 * a + 4 * b - c + f * (3 * (a - b) + c - m)))) * UNIT;
      p += inc; if (v.span > 0 && p >= v.end) p -= v.span;
    }
    v.p = p; v.went += (to - from) * inc; v.env = g1; if (v.small) { let a = v.s1, b = v.s2; for (let i = from; i < to; i++) { a += (one[i] - a) * kSmall; const y = one[i] - a; b += (y - b) * kSmall; one[i] = (y - b) * 1.2; } v.s1 = a; v.s2 = b; }
    if (v.over) { hasOver = true; const bus = v.mic === 1 ? shirt : v.mic === 2 ? hand : over; if (v.mic === 1) worn = true; else if (v.mic === 2) inHand = true; const d = (g1 - g0) / B, s = 0.03, t = v.gl + (v.tl - v.gl) * s, dg = (t - v.gl) / B; let g = g0, q = v.gl, e = 0, w = v.w; for (let i = from; i < to; i++) { const y = one[i] * g * q; bus[i] += y; w += (y - w) * kDeep; e += (y - w) * (y - w); g += d; q += dg; } v.gl = t; v.w = w; v.e += e; }
    else if (v.ear) {
      ear = Math.max(ear, v.ear); if (!v.s1) { v.s1 = 1; begins = true; } const gl1 = v.gl + (v.tl - v.gl) * 0.22, gr1 = v.gr + (v.tr - v.gr) * 0.22, dl = (gl1 * g1 - v.gl * g0) / B, dr = (gr1 * g1 - v.gr * g0) / B; let gl = v.gl * g0, gr = v.gr * g0, w = v.w, e = 0;
      for (let i = from; i < to; i++) { const l = one[i] * gl, r = one[i] * gr, m = (l + r) * 0.5; earL[i] += l; earR[i] += r; w += (m - w) * kDeep; e += (m - w) * (m - w); gl += dl; gr += dr; } v.gl = gl1; v.gr = gr1; v.w = w; v.e += e * earGain * earGain;
    } else send(v, g0, g1, from, to, v.say);
    if ((v.slope < 0 && g1 <= 0) || (to < B && v.span <= 0)) v.dead = true;
  }

  /** What it has played while the game stood still is played again: lips, captions and the end of a line go by the clock of the game. */
  function back(v: Voice, samples: number): void {
    const inc = v.inc * v.ratio, d = samples * inc; if (v.fresh || v.heads || !(inc > 0)) return; if (v.went < d) { v.wait += (d - v.went) / inc; v.went = 0; } else v.went -= d;
    const u = v.from + v.went; v.p = v.span > 0 && u >= v.end ? v.end - v.span + ((u - v.end) % v.span) : u;
  }
  /** Anything in it that is no number? */
  const sick = (p: Path): boolean => !Number.isFinite(p.a + p.b + p.c + p.w + p.gl + p.gr + p.room + p.k + p.hi + p.e);
  /** One number that is none, from wherever, would go round in hall and recorder for as long as the page lives. Whoever has brought one is taken out, and this block is silent. */
  function clean(): void {
    let sum = 0; for (let i = 0; i < B; i++) sum += micL[i] + micR[i] + room[i] + over[i] + shirt[i] + hand[i] + earL[i] + earR[i]; if (apart) for (let i = 0; i < B; i++) sum += sayL[i] + sayR[i] + theirs!.room[i];
    if (Number.isFinite(sum)) return; for (const x of [micL, micR, room, over, shirt, hand, earL, earR, sayL, sayR, ...(theirs ? [theirs.room] : [])]) x.fill(0); for (const v of voices) if (sick(v) || !Number.isFinite(v.p + v.inc)) { v.dead = true; v.slope = -1; v.e = 0; } for (const m of motors) if (m.ports.some(sick)) { m.dead = true; for (const p of m.ports) p.e = 0; }
  }

  /** A bed: one reading head for each capsule, each now and then slipping to another place in the recording. */
  function bed(v: Voice): void {
    if (v.fresh) return;
    if (jump) { v.gl = v.tl; v.gr = v.tr; v.k = v.tk; }
    const x = v.x, inc = v.tinc * v.ratio, g0 = v.env * duck, e1 = Math.max(0, Math.min(1, v.env + v.slope * B)), g1 = e1 * duck, gl1 = v.gl + (v.tl - v.gl) * 0.02, gr1 = v.gr + (v.tr - v.gr) * 0.02, hs = v.heads!; v.k += (v.tk - v.k) * 0.03;
    for (let h = 0; h < 2; h++) {
      const o = hs[h], out = h ? micR : micL, a0 = h ? v.gr * g0 : v.gl * g0, a1 = h ? gr1 * g1 : gl1 * g1, d = (a1 - a0) / B; let g = a0, s = h ? v.b : v.a, e = 0;
      if ((o.left -= B) <= 0 && v.wander[1] > 0) { o.left = (v.wander[0] + (v.wander[1] - v.wander[0]) * rnd()) * sr; o.q = o.p; o.p = v.lo + rnd() * v.span; o.mix = 0; }
      const m0 = o.mix, m1 = Math.min(1, m0 + B / (sr * 1.7)), wa = Math.sin(m0 * 1.5708), wb = Math.cos(m0 * 1.5708), da = (Math.sin(m1 * 1.5708) - wa) / B, db = (Math.cos(m1 * 1.5708) - wb) / B, both = m0 < 1; let p = o.p, q = o.q, u = wa, w = wb;
      for (let i = 0; i < B; i++) {
        let k = p | 0, f = p - k, y = x[k] + (x[k + 1] - x[k]) * f; p += inc; if (p >= v.end) p -= v.span;
        if (both) { k = q | 0; f = q - k; y = y * u + (x[k] + (x[k + 1] - x[k]) * f) * w; q += inc; if (q >= v.end) q -= v.span; u += da; w += db; }
        s += (y * UNIT - s) * v.k; const z = s * g; out[i] += z; if (!h) { v.w += (z - v.w) * kDeep; e += (z - v.w) * (z - v.w); } g += d;
      }
      o.p = p; o.q = q; o.mix = m1; if (h) v.b = s; else { v.a = s; v.e += e * pressGain * pressGain; }
    }
    v.env = e1; v.gl = gl1; v.gr = gr1; if (v.slope < 0 && e1 <= 0) v.dead = true;
  }

  // ---- a television crew's own microphones: a wireless one under somebody's shirt, one held in the hand. The sound man puts them on the tape beside the camera's.
  const shirt = new Float32Array(B), hand = new Float32Array(B);
  const filter = (peak: boolean, hz: number, q: number, db: number) => { const w = (TAU * hz) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, db / 40), a0 = peak ? 1 + al / A : 1 + al, b0 = (peak ? 1 + al * A : (1 + c) / 2) / a0, b1 = (peak ? -2 * c : -(1 + c)) / a0, b2 = (peak ? 1 - al * A : (1 + c) / 2) / a0, a1 = (-2 * c) / a0, a2 = (peak ? 1 - al / A : 1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x: number) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2 + 1e-18; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const rumble = filter(false, 115, 0.7, 0), chest = filter(true, 750, 0.9, 3), grip = filter(false, 85, 0.7, 0), bright = filter(true, 4200, 0.8, 4), kCloth = pole(3400);
  let worn = false, inHand = false, open = 0, trouble = 0, fault = 0, length = 1, torn = false, spark = 0, dull = 0, noisy = 0;
  function crew(): void {
    if (worn || open > 0) {
      // Cloth over the capsule takes the treble, the chest hums along, a limiter holds the shout. The radio link breaks for moments when he is far off or behind metal.
      open = worn ? sr * 0.3 : open - B; hasOver = true; if (fault <= 0 && rnd() < (trouble * 1.3 * B) / sr) { torn = rnd() < 0.55; length = fault = Math.round((torn ? 0.03 + 0.22 * rnd() * rnd() : 0.05 + 0.15 * rnd()) * sr); }
      for (let i = 0; i < B; i++) {
        const y = chest(rumble(shirt[i])); dull += (y - dull) * kCloth; let x = 0.45 * Math.tanh((dull + (y - dull) * 0.42) / 0.45);
        if (fault > 0) { fault--; const u = Math.min(1, Math.min(fault, length - fault) / (0.002 * sr)); if (torn) { noisy += (rnd() * 2 - 1 - noisy) * 0.5; x = x * (1 - u) + noisy * u * 0.08 * fx; } else { if (rnd() < 70 / sr) spark = (rnd() * 2 - 1) * 0.45; x = x * (1 - 0.3 * u) + spark * u * fx; } } spark *= 0.93; over[i] += x;
      }
    }
    if (inHand) { hasOver = true; for (let i = 0; i < B; i++) over[i] += 0.5 * Math.tanh(bright(grip(hand[i])) / 0.5); }
  }

  // ---- engines
  const RING = 1 << 16, WRAP = RING - 1;
  function drive(m: Motor): void {
    if (m.fresh) return; if (!m.ready) { if (!m.core!.ready(960)) return; m.ready = true; m.ctl.speed = m.want[0]; m.ctl.load = m.want[1]; m.ctl.air = m.want[2]; m.core!.jump(m.ctl); } // a fifteenth of a second until it is measured, or it would hold up everything else
    const s = jump ? 1 : 0.35, c = m.ctl; c.speed += (m.want[0] - c.speed) * s; c.load += (m.want[1] - c.load) * s; c.air += (m.want[2] - c.air) * s;
    const g0 = m.env, g1 = Math.max(0, Math.min(1, m.env + m.slope * B)); m.env = g1; if (m.slope < 0 && g1 <= 0) { m.dead = true; return; }
    if (m.core) {
      m.core.process(one, two, c);
      for (let h = 0; h < 2; h++) {
        const p = m.ports[h], src = h ? two : one, r = p.ring, t = m.t; for (let i = 0; i < B; i++) r[(t + i) & WRAP] = src[i];
      }
      for (let h = 0; h < 2; h++) {
        const p = m.ports[h], r = p.ring, dt = B / sr; if (jump || Math.abs(p.td - p.d) > 0.05) { p.d = p.td; p.v = 0; }
        // The way through the air changes smoothly: that alone bends the pitch.
        p.v += ((p.td - p.d) * 1600 - 80 * p.v) * dt; const d1 = p.d + p.v * dt, step = ((p.d - d1) * sr) / B + 1; let q = m.t - p.d * sr; p.d = d1;
        for (let i = 0; i < B; i++) { const k = Math.floor(q), f = q - k; one[i] = r[k & WRAP] * (1 - f) + r[(k + 1) & WRAP] * f; q += step; }
        send(p, g0, g1, 0, B);
      }
      m.t += B;
      return;
    }
    // Far away: two neighbouring loops of the table, and the tyres.
    const p = m.ports[0], T = m.turns!; one.fill(0);
    if (!T.todo.length) {
      const L = T.loops, x = Math.max(L[0].at, Math.min(L[L.length - 1].at, c.speed)); let k = 0; while (k < L.length - 2 && L[k + 1].at < x) k++;
      const a = L[k], b = L[Math.min(k + 1, L.length - 1)], f = b === a ? 0 : Math.log(x / a.at) / Math.log(b.at / a.at), heli = T.spec.kind !== 'piston', push = T.spec.kind === 'electric' ? (0.3 + 0.7 * Math.pow(Math.max(0, c.load), 0.7)) * Math.min(1, c.speed / L[0].at) : heli ? 1 : (0.11 + 0.89 * Math.pow(Math.max(0, c.load), 0.8)), dop = 1 - m.ports[0].v;
      const ga = Math.cos(f * 1.5708) * push, gb = Math.sin(f * 1.5708) * push, ia = (x / a.at) * dop, ib = (x / b.at) * dop; let pa = m.pos[0], pb = m.pos[1];
      for (let i = 0; i < B; i++) { pa += ia; if (pa >= a.x.length - 1) pa -= a.x.length - 1; pb += ib; if (pb >= b.x.length - 1) pb -= b.x.length - 1; const i0 = pa | 0, i1 = pb | 0; one[i] = (a.x[i0] + (a.x[i0 + 1] - a.x[i0]) * (pa - i0)) * ga + (b.x[i1] + (b.x[i1 + 1] - b.x[i1]) * (pb - i1)) * gb; }
      m.pos[0] = pa; m.pos[1] = pb;
    }
    if (m.tyre && !m.tyre.todo.length && c.air > 1) { const y = m.tyre.loops[0].x, g = Math.pow(c.air / 28, 1.7), d = 1 - m.ports[0].v; let q = m.pos[2]; for (let i = 0; i < B; i++) { q += d; if (q >= y.length - 1) q -= y.length - 1; const k = q | 0; one[i] += (y[k] + (y[k + 1] - y[k]) * (q - k)) * g; } m.pos[2] = q; }
    send(p, g0, g1, 0, B);
  }
  /** The speeds an engine is sampled at. */
  function table(key: string, spec: EngineSpec): Turns {
    let t = turns.get(key); if (t) return t;
    const todo: { at: number; load: number; n: number }[] = [];
    if (spec.kind === 'piston') for (let i = 0; i < 7; i++) { const rpm = spec.idle * Math.pow((spec.redline * 0.985) / spec.idle, i / 6), turn = (120 / rpm) * sr; todo.push({ at: rpm, load: 1, n: Math.round(Math.max(1, Math.round((0.34 * sr) / turn)) * turn) }); }
    else if (spec.kind === 'electric') for (const a of [0.12, 0.25, 0.5, 1]) todo.push({ at: a * spec.redline, load: 1, n: sr >> 1 });
    else if (spec.kind === 'jet') for (const a of [0.25, 0.5, 0.8, 1.02]) todo.push({ at: a, load: a > 0.6 ? 1 : a, n: sr >> 1 });
    else if (spec.kind === 'heli') { const turn = (60 / spec.rpm) * sr; todo.push({ at: 1, load: 0.6, n: Math.round(Math.round(sr / turn) * turn) }); }
    else todo.push({ at: 28, load: 0.25, n: sr });
    t = { spec, loops: [], todo, core: null, calib: 0, raw: new Float32Array(0), done: 0 }; turns.set(key, t); return t;
  }
  /** Makes the loops a little at a time, so that the audio thread never stumbles. */
  function make(t: Turns): void {
    const j = t.todo[0], lead = Math.round(sr * 0.12), over = Math.round(sr * 0.03);
    if (!t.core) t.core = makeEngine(sr, t.spec, 7, t.calib); if (!t.raw.length) { if (!t.core.ready(960)) return; t.calib = t.core.calib; t.core.jump({ speed: j.at, load: j.load }); t.raw = new Float32Array(lead + j.n + over + B); t.done = 0; }
    for (let k = 0; k < 2 && t.done < lead + j.n + over; k++) { t.core.process(one, two, { speed: j.at, load: j.load, air: t.spec.kind === 'road' ? 0 : 30 }); for (let i = 0; i < B; i++) t.raw[t.done + i] = one[i] + two[i] * 0.7; t.done += B; }
    if (t.done < lead + j.n + over) return;
    const x = new Float32Array(j.n + 1); for (let i = 0; i < j.n; i++) x[i] = t.raw[lead + i]; for (let i = 0; i < over; i++) { const f = i / over; x[i] = x[i] * Math.sin(f * 1.5708) + t.raw[lead + j.n + i] * Math.cos(f * 1.5708); } x[j.n] = x[0];
    t.loops.push({ x, at: j.at }); t.todo.shift(); t.core = null; t.raw = new Float32Array(0);
  }

  // ---- the place: single echoes from walls that are really there, and a hall whose size, length and loudness follow the surroundings
  const LONG = 1 << 18, FAR = LONG - 1, newTaps = () => Array.from({ length: 8 }, () => ({ d: 0, td: 0, gl: 0, gr: 0, tl: 0, tr: 0, k: 1, tk: 1, s: 0 })), echo = new Float32Array(LONG), taps = newTaps(), NAPS = 8;
  let nTaps = 0;
  /** `x` answers from the walls: into `echo`, and out of it at `own` places on the way to where the walls of `taps` are now. */
  function echoes(x: Float32Array, echo: Float32Array, own: typeof taps, outL: Float32Array, outR: Float32Array): void {
    for (let i = 0; i < B; i++) echo[(now + i) & FAR] = x[i];
    for (let h = 0; h < NAPS; h++) {
      const t = own[h]; if (own !== taps) { const { td, tl, tr, tk } = taps[h]; t.td = td; t.tl = tl; t.tr = tr; t.tk = tk; } let tl = h < nTaps ? t.tl : 0, tr = h < nTaps ? t.tr : 0; const far = Math.abs(t.td - t.d) > 0.004 * sr || jump;
      if (far && t.gl + t.gr > 1e-6) { tl = 0; tr = 0; } else if (far) t.d = t.td; // a different wall: fade out, move, fade in
      if (tl + tr + t.gl + t.gr < 1e-7) { t.gl = t.gr = 0; continue; }
      const q = far ? 1 : 0.3, gl1 = t.gl + (tl - t.gl) * q, gr1 = t.gr + (tr - t.gr) * q, d1 = far ? t.d : t.d + Math.max(-0.9, Math.min(0.9, (t.td - t.d) / B)) * B * 0.2, st = 1 - (d1 - t.d) / B, dl = (gl1 - t.gl) / B, dr = (gr1 - t.gr) / B; t.k += (t.tk - t.k) * 0.1; let r = now - t.d, gl = t.gl, gr = t.gr, s = t.s;
      for (let i = 0; i < B; i++) { const k = Math.floor(r), f = r - k, y = echo[k & FAR] * (1 - f) + echo[(k + 1) & FAR] * f; s += (y - s) * t.k; outL[i] += s * gl; outR[i] += s * gr; r += st; gl += dl; gr += dr; }
      t.d = d1; t.gl = gl1; t.gr = gr1; t.s = s + 1e-20;
    }
  }
  const RATIO = [0.53, 0.67, 0.79, 0.93, 1.07, 1.23, 1.41, 1.63], IN = [1, 1, 1, -1, 1, -1, -1, -1], SL = [1, 1, -1, 1, -1, -1, 1, 1], SR = [1, -1, 1, 1, 1, -1, 1, -1], HL = 1 << 14, HW = HL - 1, kLow = pole(420), kHigh = pole(3200);
  const newHall = () => ({ size: 0, rest: 0, len: new Int32Array(8), gLow: new Float32Array(8), gMid: new Float32Array(8), gHigh: new Float32Array(8), low: new Float32Array(8), high: new Float32Array(8), line: Array.from({ length: 8 }, () => new Float32Array(HL)), ap: [0, 1, 2].map(() => ({ x: new Float32Array(2048), n: 1 })), out: 0, tout: 0, t: 0 });
  const halls = [newHall(), newHall()]; let hall = 0;
  /** The same place once more, for voices only: made when a player first turns them apart from the rest, or the echo of what he has turned off would stay. */
  let theirs: { room: Float32Array; echo: Float32Array; taps: typeof taps; halls: typeof halls } | null = null;
  const T60 = [0.4, 0.4, 0.3], tT60 = [0.4, 0.4, 0.3]; let size = 3, level = 0, first = true, anew = false;
  function shape(h: ReturnType<typeof newHall>, metres: number): void {
    h.size = metres; for (let i = 0; i < 8; i++) { h.len[i] = Math.max(40, Math.min(HL - B - 2, Math.round(((metres * RATIO[i]) / 343) * sr))) | 1; h.line[i].fill(0); h.low[i] = h.high[i] = 0; }
    [0.23, 0.41, 0.13].forEach((r, i) => { h.ap[i].n = Math.max(7, Math.min(2000, Math.round(((metres * r) / 343) * sr))); h.ap[i].x.fill(0); });
  }
  const s = new Float64Array(8);
  function ring(h: ReturnType<typeof newHall>, input: boolean, room: Float32Array, hallL: Float32Array, hallR: Float32Array): void {
    if (!input && (h.rest -= B) <= 0) return;
    if (input) h.rest = Math.max(T60[0], T60[1]) * 1.2 * sr;
    // Loss per round trip from the reverberation times; loudness from what is left in the lines (energy 1/8 per pass and ear).
    let g2 = 0; for (let i = 0; i < 8; i++) { const e = (-6.908 * h.len[i]) / sr; h.gLow[i] = Math.exp(e / T60[0]); h.gMid[i] = Math.exp(e / T60[1]); h.gHigh[i] = Math.exp(e / T60[2]); g2 += h.gMid[i] ** 2 / 8; }
    h.tout = level * Math.sqrt((8 * (1 - g2)) / Math.max(1e-4, g2)); if (jump) h.out = h.tout; const dOut = (h.tout - h.out) * 0.1 / B;
    let g = h.out;
    for (let i = 0; i < B; i++) {
      let x = input ? room[i] * 0.35355 : 0; const t = h.t;
      for (const a of h.ap) { const p = (t - a.n) & 2047, d = a.x[p], y = d - 0.62 * x; a.x[t & 2047] = x + 0.62 * y; x = y; }
      let l = 0, r = 0;
      for (let k = 0; k < 8; k++) { let y = h.line[k][(t - h.len[k]) & HW]; h.low[k] += (y - h.low[k]) * kLow; h.high[k] += (y - h.high[k]) * kHigh; const lo = h.low[k], hi = y - h.high[k]; y = lo * h.gLow[k] + (y - lo - hi) * h.gMid[k] + hi * h.gHigh[k]; s[k] = y; l += y * SL[k]; r += y * SR[k]; }
      for (let w = 1; w < 8; w <<= 1) for (let k = 0; k < 8; k++) if (!(k & w)) { const a = s[k], b = s[k + w]; s[k] = a + b; s[k + w] = a - b; } // every line feeds every other; the signs in and out are none of this matrix's own patterns
      for (let k = 0; k < 8; k++) h.line[k][t & HW] = s[k] * 0.35355 + x * IN[k] + 1e-20;
      hallL[i] += l * 0.35355 * g; hallR[i] += r * 0.35355 * g; g += dOut; h.t++;
    }
    h.out = g;
  }
  // a car's body hums at a few low notes; once more for what the player has left of voices and the rest, or a voice that is turned off would go on humming in it
  const metal = () => [[62, 6, 1.1], [118, 7, 0.8], [171, 8, 0.55]].map(([f, q, g]) => { const w = (TAU * f) / sr, al = Math.sin(w) / (2 * q); return { b: (al / (1 + al)) * g, c: (-2 * Math.cos(w)) / (1 + al), d: (1 - al) / (1 + al), x1: 0, x2: 0, y1: 0, y2: 0 }; }), body = metal(), left = metal(); let cabin = 0, tcabin = 0;
  const hum = (all: typeof body, x: number): number => { let y = 0; for (const o of all) { const z = o.b * (x - o.x2) - o.c * o.y1 - o.d * o.y2; o.x2 = o.x1; o.x1 = x; o.y2 = o.y1; o.y1 = z; y += z; } return y * cabin; };

  /** What a step says of a sound: how loud it is at either capsule, how dull, how high, and how much of it the room gets. */
  function told(v: Voice, f: Float32Array, o: number): void {
    v.tl = f[o + 1]; v.tr = f[o + 2]; v.tk = pole(f[o + 3]); v.thi = f[o + 4]; v.tinc = f[o + 5]; v.troom = f[o + 6];
    if (v.fresh) { v.fresh = false; v.gl = v.tl; v.gr = v.tr; v.k = v.tk; v.hi = v.thi; v.inc = v.tinc; v.room = v.troom; }
  }
  // ---- one message per step
  function step(f: Float32Array): void {
    if (anew) { anew = false; first = true; echo.fill(0); theirs?.echo.fill(0); for (const all of [halls, theirs?.halls]) for (const h of all ?? []) h.rest = 0; } // another world: what still rang in the walls of the last one has not died away meanwhile, for while this one was built everything stood still here
    if (!live && played > sr * 0.25) for (const v of voices) { if (v.slope >= 0) v.dead = false; back(v, played - sr / 60); } // it stood still, and the tape ran on for half a second before it did: also to the end of what was being said
    silent = played = 0; const nE = f[0], nS = f[1], nM = f[2]; if (f[3] > 0) jump = true;
    want.wind = f[4]; want.handling = f[5]; want.motor = f[6]; want.zoom = f[7]; want.wear = f[8]; tT60[0] = f[9]; tT60[1] = f[10]; tT60[2] = f[11]; size = f[12]; level = f[13]; tcabin = f[14]; tduck = f[15]; tunder = f[16]; trouble = f[17]; tfx = 1 - f[18]; tsa = 1 - f[19];
    let o = HEAD; nTaps = nE;
    for (let i = 0; i < nE; i++, o += ECHO) { const t = taps[i]; t.td = f[o] * sr; t.tl = f[o + 1]; t.tr = f[o + 2]; t.tk = pole(f[o + 3]); }
    for (let i = 0, k = 0; i < nS; i++, o += SOUND) {
      // Both sides keep their sounds in nearly the same order: the next one is mostly the right one.
      const id = f[o]; if (++k >= voices.length || voices[k].id !== id) { k = -1; for (let j = 0; j < voices.length; j++) if (voices[j].id === id) { k = j; break; } if (k < 0) { for (const l of early.values()) for (const e of l) if (e.s.id === id) e.told = f.slice(o, o + SOUND); continue; } }
      told(voices[k], f, o);
    }
    for (let i = 0; i < nM; i++, o += ENGINE) {
      const id = f[o], m = motors.find((q) => q.id === id); if (!m) continue; m.want[0] = f[o + 1]; m.want[1] = f[o + 2]; m.want[2] = f[o + 3];
      for (let h = 0; h < m.ports.length; h++) { const p = m.ports[h], a = o + 4 + h * 6; p.tl = f[a]; p.tr = f[a + 1]; p.tk = pole(f[a + 2]); p.thi = f[a + 3]; p.troom = f[a + 4]; p.td = Math.min(1.3, f[a + 5]); if (m.fresh) { p.gl = p.tl; p.gr = p.tr; p.k = p.tk; p.hi = p.thi; p.room = p.troom; p.d = p.td; } }
      if (!m.core) m.ports[0].v = f[o + 16];
      if (m.fresh) { m.fresh = false; m.ctl.speed = m.want[0]; m.ctl.load = m.want[1]; m.ctl.air = m.want[2]; m.core?.jump(m.ctl); }
    }
  }
  function mail(m: any): void {
    if (m.step) step(m.step);
    else if (m.start) {
      const s = m.start as StartMail, b = bufs.get(s.buf); if (!b) { const l = early.get(s.buf), e = { s, told: null, at: now + (s.wait ?? 0) * sr }; if (l) l.push(e); else early.set(s.buf, [e]); return; } // its recording is still being unpacked: it begins as soon as that is here
      const lo = s.loop ? s.loop[0] : 0, hi = s.loop ? s.loop[1] : s.to, v: Voice = { ...path(), id: s.id, x: b.x, ratio: b.rate / sr, p: s.from + 4, from: s.from + 4, went: 0, end: hi + 4, lo: lo + 4, span: s.loop ? hi - lo : 0, inc: 1, tinc: 1, wait: Math.round((s.wait ?? 0) * sr), env: s.fade ? 0 : 1, slope: s.fade ? 1 / (s.fade * sr) : 0, fresh: true, over: !!s.over, small: !!s.small, s1: 0, s2: 0, ear: s.ear ?? 0, mic: s.mic ?? 0, say: !!s.say, heads: null, wander: s.wander ?? [0, 0], dead: false };
      if (s.wander) v.heads = [0, 1].map((h) => ({ p: v.lo + ((rnd() + h * 0.41) % 1) * v.span, q: 0, mix: 1, left: (s.wander![0] + rnd() * s.wander![1]) * sr * 0.6 }));
      // On a slow line it may be long after that until its recording has arrived. More than a second later it goes on where it would be by now, or is over: else all doors that have shut since then would shut at once.
      if (m.late > sr && !v.heads) { v.went = m.late * v.ratio * (m.told?.[5] ?? 1); v.p += v.went; if (v.span > 0) { while (v.p >= v.end) v.p -= v.span; } else if (v.p >= v.end) return; }
      voices.push(v); if (m.told) told(v, m.told, 0);
    } else if (m.stop !== undefined) { for (const l of early.values()) { const i = l.findIndex((e) => e.s.id === m.stop); if (i >= 0) { l.splice(i, 1); return; } } const v = voices.find((q) => q.id === m.stop) ?? motors.find((q) => q.id === m.stop); if (v) { v.slope = -1 / (Math.max(0.004, m.fade) * sr); if (v.fresh || ((v as Voice).wait > 0 && m.fade <= 0.05)) v.dead = true; } }
    else if (m.forget) for (const n of m.forget) { bufs.delete(n); early.delete(n); }
    else if (m.buf !== undefined) { bufs.set(m.buf, { x: m.x, rate: m.rate }); const l = early.get(m.buf); early.delete(m.buf); for (const e of l ?? []) mail({ start: e.s, told: e.told, late: Math.max(0, now - e.at) }); }
    else if (m.engine) {
      const e = m.engine as EngineMail, port = (n: number): Port => ({ ...path(), ring: new Float32Array(n), d: 0, v: 0, td: 0 });
      motors.push({ id: e.id, core: e.far ? null : makeEngine(sr, e.spec, e.seed, 0), ready: e.far, ports: e.far ? [port(0)] : [port(RING), port(RING)], turns: e.far ? table(e.key, e.spec) : null, tyre: e.far && e.tyre ? table('tyres', { kind: 'road', tyre: 78, wind: 60, inside: false, base: 2.6, joint: 0 }) : null, pos: [rnd() * 3000, rnd() * 3000, rnd() * 30000], ctl: { speed: 0, load: 0, air: 0 }, want: [0, 0, 0], env: 0, slope: 1 / (0.08 * sr), fresh: true, dead: false, t: 0 });
    } else if (m.machine) { let r = machines.get(m.machine); if (!r) machines.set(m.machine, (r = makeRecorder(sr, m.spec))); machine = r; loudest = Math.min(m.spec.agc.hi + 10, m.spec.mic.clip - 6); hiss = m.spec.medium.hiss; }
    else if (m.bump) machine?.bump(m.bump);
    else if (m.cut) { machine?.cut(); jump = true; }
    else if (m.clear) { machines.clear(); /* the next world has a tape of its own: after a shooting or in a car this one has turned itself down by thirty decibels, and the first words there would be lost */ for (const v of voices) { v.slope = -1 / (0.05 * sr); if (v.fresh || v.wait > 0 || !live) v.dead = true; } early.clear(); /* what is still on its way does not arrive in the next world, nor what waits for its recording, nor what had fallen silent in a pause */ for (const q of motors) { q.slope = -1 / (0.05 * sr); if (q.fresh || !live) q.dead = true; } first = anew = true; }
  }

  function process(outL: Float32Array, outR: Float32Array): boolean {
    // No step for a quarter of a second: the game is paused or hidden, and the tape stops with it.
    silent += B; const to = silent < sr * 0.25 ? 1 : 0; if (!to && live < 1e-3) { live = 0; outL.fill(0); outR.fill(0); return false; } played += B;
    micL.fill(0); micR.fill(0); room.fill(0); over.fill(0); shirt.fill(0); hand.fill(0); hallL.fill(0); hallR.fill(0); earL.fill(0); earR.fill(0); ear = 0; begins = false; hasOver = worn = inHand = false; duck += (tduck - duck) * 0.02;
    const fx0 = fx, sa0 = sa; if (first) { fx = tfx; sa = tsa; } else { fx += (tfx - fx) * 0.06; sa += (tsa - sa) * 0.06; if (Math.abs(tfx - fx) < 1e-4) fx = tfx; if (Math.abs(tsa - sa) < 1e-4) sa = tsa; }
    apart = Math.abs(fx - sa) > 1e-4 || tfx !== tsa; if (apart) { sayL.fill(0); sayR.fill(0); if (!theirs) { theirs = { room: new Float32Array(B), echo: new Float32Array(LONG), taps: newTaps(), halls: [newHall(), newHall()] }; for (const h of theirs.halls) shape(h, halls[hall].size || size); } theirs.room.fill(0); }
    for (const v of voices) if (v.heads) bed(v); else play(v);
    for (const m of motors) drive(m);
    clean();
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].dead && (voices[i].slope < 0 || played < sr / 30)) { /* whatever ends while no step comes is kept until one does */ if (asked && voices[i].e) ended.set(voices[i].id, voices[i].e); voices.splice(i, 1); }
    for (let i = motors.length - 1; i >= 0; i--) if (motors[i].dead) motors.splice(i, 1);
    for (const t of turns.values()) if (t.todo.length) { make(t); break; }
    echoes(room, echo, taps, micL, micR); if (apart) echoes(theirs!.room, theirs!.echo, theirs!.taps, sayL, sayR);
    const q = jump || first ? 1 : 0.01; for (let i = 0; i < 3; i++) T60[i] += (tT60[i] - T60[i]) * q;
    if (first || Math.abs(Math.log(size / halls[hall].size)) > 0.4) { hall = 1 - hall; for (const all of [halls, theirs?.halls]) if (all) { shape(all[hall], size); all[hall].out = 0; } first = false; }
    ring(halls[hall], true, room, hallL, hallR); ring(halls[1 - hall], false, room, hallL, hallR); if (theirs) { const [l, r] = apart ? [sayL, sayR] : [hallL, hallR]; ring(theirs.halls[hall], apart, theirs.room, l, r); ring(theirs.halls[1 - hall], false, theirs.room, l, r); } cabin += (tcabin - cabin) * 0.05;
    if (apart) for (let i = 0; i < B; i++) { const f = i / B, a = fx0 + (fx - fx0) * f, b = sa0 + (sa - sa0) * f; keepL[i] = (micL[i] + hallL[i]) * a + sayL[i] * b; keepR[i] = (micR[i] + hallR[i]) * a + sayR[i] * b; micL[i] += sayL[i]; micR[i] += sayR[i]; }
    let rest = 0; for (let i = 0; i < B; i++) {
      micL[i] += hallL[i]; micR[i] += hallR[i];
      if (cabin > 0.01) { const y = hum(body, (micL[i] + micR[i]) * 0.5); micL[i] += y; micR[i] += y; if (apart) { const z = hum(left, (keepL[i] + keepR[i]) * 0.5); keepL[i] += z; keepR[i] += z; } }
      const m = (micL[i] + micR[i]) * 0.5; micW += (m - micW) * kDeep; rest += (m - micW) * (m - micW);
    }
    // Whoever has a radio at his ear turns it up until he understands it: over the engine, the rain, the wind on the microphone, and over the hiss of the tape while
    // the gain is still down after a shot. Where the recorder cannot take more, the rest gives way.
    // The noise around, dB SPL, followed so slowly that the crack of a shot stays what it is and only its ringing gives way. When a line begins, and after a cut, it is known at once.
    noise += (10 * Math.log10(rest / B / 4e-10 + 1) - noise) * (settling > 50 ? 1 : kNoise); if (jump) settling = 60; if (settling > 0) settling--; if (settling || begins) steady = noise; else steady += Math.max((-200 * B) / sr, Math.min((250 * B) / sr, noise - steady)); const ear0 = earGain, press0 = pressGain; let less = 0;
    if (ear) {
      const r = machine?.now?.(), needs = 10 * Math.log10(Math.pow(10, steady / 10) + (r?.own ?? 0) / 4e-10) + 11, at = Math.max(ear, Math.min(Math.max(loudest, ear), Math.max(needs, r ? Math.max(hiss + 12, -34) - r.gain : 0))), up = at - ear;
      less = Math.max(0, Math.min(32, needs - at)); lift += (up - lift) * (begins ? 1 : up > lift ? kUp : kDown); // a new line is loud enough from its first word
    }
    press += (less - press) * (less > press ? (begins ? 0.6 : kPress) : kFree); if (press < 0.05 && !less) press = 0; earGain = Math.pow(10, lift / 20); pressGain = Math.pow(10, -press / 20);
    if (ear || press || press0 !== 1) for (let i = 0; i < B; i++) { const f = i / B, a = ear0 + (earGain - ear0) * f, b = press0 + (pressGain - press0) * f; micL[i] = micL[i] * b + earL[i] * a; micR[i] = micR[i] * b + earR[i] * a; if (apart) { keepL[i] = keepL[i] * b + earL[i] * a * sa; keepR[i] = keepR[i] * b + earR[i] * a * sa; } }
    for (let i = 0; i < B; i++) { const m = (micL[i] + micR[i]) * 0.5; mixW += (m - mixW) * kDeep; micE += (m - mixW) * (m - mixW); }
    state.wind += (want.wind - state.wind) * 0.05; state.handling += (want.handling - state.handling) * 0.2; state.motor += (want.motor - state.motor) * 0.05; state.zoom += (want.zoom - state.zoom) * 0.1; state.wear += (want.wear - state.wear) * 0.3;
    under += (tunder - under) * (tunder < under ? 0.022 : 0.008); crew(); if (machine) { if (press) { Object.assign(pressed, state); pressed.wind *= Math.sqrt(pressGain); } turned.from = fx0; turned.to = fx; turned.l = apart ? keepL : null; turned.r = apart ? keepR : null; machine.process(micL, micR, outL, outR, press ? pressed : state, hasOver ? over : null, under, turned); } else { outL.fill(0); outR.fill(0); }
    const l0 = live; live += (to - live) * 0.09; if (to && live > 0.999) live = 1;
    for (let i = 0; i < B; i++) { const g = l0 + ((live - l0) * i) / B; outL[i] *= g; outR[i] *= g; outE += outL[i] * outL[i]; }
    now += B; heard += B; jump = false;
    return true;
  }
  return {
    mail, process,
    meter() { const m = machine?.meter(); return { level: m?.level ?? 0, own: m?.own ?? 0, beneath: m?.beneath ?? 0, gain: m?.gainDb ?? 0, clipped: m?.clipped ?? 0 }; },
    shares() { const n = Math.max(1, heard), sounds = new Map<number, number>(); asked = true; for (const [id, e] of ended) sounds.set(id, e / n); ended.clear(); for (const v of voices) { sounds.set(v.id, v.e / n); v.e = 0; } for (const m of motors) { let e = 0; for (const p of m.ports) { e += p.e; p.e = 0; } sounds.set(m.id, e / n); } const r = { sounds, total: micE / n, out: outE / n }; micE = outE = heard = 0; return r; },
  };
}
