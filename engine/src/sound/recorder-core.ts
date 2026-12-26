/**
 * The recording machine: microphone capsule, preamp, automatic gain, clipper, tape or film or disk, playback.
 * In goes sound pressure in pascal at the microphone (1 Pa rms = 94 dB SPL), out comes a normal -1..1 signal.
 * `createRecorderCore` is one closed function without outside references: it runs in the page (tools, tests) and, through
 * Function.toString(), on the audio thread of a game that is a single file.
 */
export interface MicSpec {
  /** equivalent noise of capsule and preamp, dB SPL(A). Cheap electret 32, good shotgun 14 */
  noise: number;
  /** first-order pattern: p = a + (1-a)cos(angle). 1 omni, .5 cardioid, .25 hypercardioid */
  pattern: number;
  /** high-frequency loss for sound from behind the camera body, dB at 6 kHz */
  shadow: number;
  lowCut: number; highCut: number;
  /** presence peak, dB at 6 kHz */
  presence: number;
  /** peak pressure where capsule or first preamp stage clips, dB SPL */
  clip: number;
  /** wind: effective screen diameter in m, and how much a foam or fur screen takes away, dB */
  windSize: number; windScreen: number;
  /** two capsules, half opening angle in degrees (0 = mono) */
  stereo: number;
}
export interface AgcSpec {
  /** the gain is constant below lo and above hi (dB SPL rms); in between the output stays at target (dBFS rms) */
  lo: number; hi: number; target: number;
  attack: number; hold: number; release: number;
}
export interface MediumSpec {
  /** linear = fixed-head tape track, fm = hi-fi/AFM under the picture, pcm = 8-bit companded digital, optical = 16mm variable-area print */
  kind: 'linear' | 'fm' | 'pcm' | 'optical';
  lo: number; hi: number;
  /** noise floor, dBFS rms (0 dBFS = clip level; "S/N 43 dB" in a data sheet is about -45 here) */
  hiss: number;
  hum: number; mains: number;
  /** speed errors: [rate Hz, peak %] pairs, plus random flutter in % rms */
  speed: [number, number][]; flutter: number;
  /** tape saturation drive in dB (0 = none), record pre-emphasis in dB at high frequencies */
  drive: number; emphasis: number;
  /** level flicker of the head contact in dB, and dropouts per minute */
  flicker: number; dropouts: number;
  /** head switching buzz, dBFS peak, at the field rate */
  headSwitch: number; field: number;
  /** how far below the programme the companding noise breathes, dB (0 = off) */
  breathing: number;
  /** clicks and pops per second, for optical tracks */
  crackle: number;
  channels: 1 | 2;
}
export interface MotorSpec {
  /** loudness at the microphone, dB SPL; drum frequency in Hz; whine frequency in Hz */
  level: number; drum: number; whine: number;
  /** how strongly the noise pulses with every turn or every film frame, 0..1 (video .25, film .9) */ chop?: number;
}
export interface RecorderSpec { mic: MicSpec; agc: AgcSpec; medium: MediumSpec; motor: MotorSpec; seed?: number }
export interface RecorderState {
  /** wind speed at the camera, m/s */ wind: number;
  /** how roughly the camera is being handled, 0..1 */ handling: number;
  /** tape motor running, 0..1 */ motor: number;
  /** zoom motor, -1..1 (speed) */ zoom: number;
  /** 0 = tape in good condition, 1 = worn or badly tracked */ wear: number;
}
/**
 * What the player has turned down of the original sound, as factors from the beginning of a block to its end. The gain control goes on hearing all of it: it would only turn everything up again.
 * With `l` and `r` voices and the rest are turned apart: that is the sound of the world with each taken back as far as it should, and the factors count for what the machine adds.
 */
export interface Turned { from: number; to: number; l: Float32Array | null; r: Float32Array | null }
export interface RecorderCore {
  /** `over` is laid over the recording behind the gain control, already at its final level: music and narration added in the cutting room; `under` turns the original sound down beneath it. */
  process(inL: Float32Array, inR: Float32Array | null, outL: Float32Array, outR: Float32Array | null, st: RecorderState, over?: Float32Array | null, under?: number, turned?: Turned | null): void;
  /** knock on the body: 0.1 a finger, 1 the camera is dropped */
  bump(strength: number): void;
  /** a cut on the tape: short mute with a pop, the gain starts again from maximum */
  cut(): void;
  /** at this moment: the gain from sound pressure to tape in dB, and the energy (pascal squared) of what the camera adds itself */
  now(): { gain: number; own: number };
  meter(): { /** gain from sound pressure to tape, dB */ gainDb: number; /** sound level at the microphone, dB SPL */ level: number; /** what the camera adds itself, wind, hand, motor and hiss, as an ear weights it, since the last call, dB SPL */ own: number; /** energy of the original sound on the tape beneath what is laid over it, as an ear weights it, since the last call; full scale = 1 */ beneath: number; /** recent clipping, 0 = none */ clip: number; /** samples clipped since the start */ clipped: number };
}

export function createRecorderCore(sr: number, spec: RecorderSpec): RecorderCore {
  const { mic, agc, medium: med, motor: mot } = spec;
  const TAU = Math.PI * 2, dB = (d: number) => Math.pow(10, d / 20), PA = 2e-5;           // 0 dB SPL = 20 uPa
  let seed = ((spec.seed ?? 1) * 2654435761) | 0 || 1;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };  // white, rms .577
  const pole = (t: number) => 1 - Math.exp(-1 / (Math.max(t, 1e-5) * sr));
  // ---- filters
  type F = (x: number) => number;
  const biquad = (type: string, f: number, q: number, g = 0): F => {
    f = Math.min(f, sr * 0.47); const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, g / 40);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else { const r = 2 * Math.sqrt(A) * al;                                                  // hs: high shelf
      b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r);
      a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2 + 1e-20; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  };
  const chain = (a: F, b: F): F => x => b(a(x));
  const steep = (type: string, f: number): F => chain(biquad(type, f, 0.541), biquad(type, f, 1.307));       // 24 dB/octave
  // ---- one set of state per channel
  const NCH = med.channels === 2 && mic.stereo > 0 ? 2 : 1;
  const RING = 1 << Math.ceil(Math.log2(sr * 0.12)), MASK = RING - 1;
  const mk = () => ({
    lowCut: biquad('hp', mic.lowCut, 0.7), top: chain(biquad('pk', 6000, 0.9, mic.presence), biquad('lp', mic.highCut, 0.7)), low2: biquad('hp', mic.lowCut, 0.7), top2: chain(biquad('pk', 6000, 0.9, mic.presence), biquad('lp', mic.highCut, 0.7)),
    selfN: chain(biquad('hs', 2500, 0.7, -3), biquad('hp', 60, 0.7)), wind1: 0, wind2: 0,
    emph: biquad('hs', 2800, 0.6, med.emphasis), deemph: biquad('hs', 2800, 0.6, -med.emphasis),
    lo: med.kind === 'linear' ? chain(biquad('hp', med.lo, 0.75), biquad('pk', med.lo * 1.9, 1, 2)) : biquad('hp', med.lo, 0.7),
    hi: steep('lp', med.hi), hi2: med.kind === 'optical' ? biquad('hs', med.hi * 0.45, 0.6, -8) : (x: number) => x,
    hissF: med.kind === 'linear' ? chain(biquad('hs', 1200, 0.5, 9), biquad('lp', med.hi * 1.15, 0.6)) : med.kind === 'optical' ? chain(biquad('hs', 900, 0.5, 5), biquad('lp', med.hi, 0.6)) : chain(biquad('hs', 2500, 0.5, 6), biquad('lp', Math.min(15000, sr * 0.46), 0.6)),
    crk: biquad('bp', Math.min(3200, med.hi * 0.6), 0.6), swF: biquad('lp', 5200, 0.7), env: 0, dropLp: 0, dcx: 0, dcy: 0, ring: new Float32Array(RING), pcm: 0,
  });
  const ch = [mk(), mk()];
  // calibrate noise sources: measure each filter once so that the levels in the spec are what comes out
  const rmsOf = (f: F) => { let e = 0; for (let i = 0; i < 24000; i++) { const y = f(rnd()); if (i > 2000) e += y * y; } return Math.sqrt(e / 22000) || 1; };
  const gSelf = PA * dB(mic.noise) / rmsOf(mk().selfN), unit = 1 / rmsOf(mk().hissF), gHiss = dB(med.hiss) * unit;
  // ---- shared slow state. Everything slow (gain, gusts, tape speed, flicker, dropouts) is computed every K samples and ramped.
  const K = 16, kr = sr / K, slow = (tau: number) => 1 - Math.exp(-1 / (Math.max(tau, 1e-4) * kr));
  const G = (l: number) => agc.target - Math.min(agc.hi, Math.max(agc.lo, l));                    // dB from sound level to recorded level
  let t = 0, gain = G(agc.lo), hold = 0, det = 0, clipCount = 0, clipTotal = 0, lin = dB(gain) / PA;
  const kAtt = slow(agc.attack), kRel = slow(agc.release), kDetA = slow(0.0025), kDetR = slow(0.035);
  // unit-rms slow noise
  const drift = (tau: number) => { const k = slow(tau), g = 1.73 * Math.sqrt((2 - k) / k); let v = 0; return () => { v += (rnd() * g - v) * k; return v; }; };
  const gustA = drift(0.45), gustB = drift(0.06), fk = drift(0.03), wob = drift(0.5);
  let wK = 0, wK2 = 0, wA = 0, wB = 0;
  // handling: three damped modes of the plastic body plus a click, and rubbing fingers
  const mode = (f: number, q: number, g: number) => { const r = Math.exp(-Math.PI * f / q / sr); return { a: 2 * r * Math.cos(TAU * f / sr), b: -r * r, g, y1: 0, y2: 0 }; };
  const m0 = mode(82, 5, 0.1), m1 = mode(187, 6, 0.08), m2 = mode(436, 9, 0.035);
  let hit = 0, click = 0, ringing = 0, rub = 0, rubT = 0, rubE = 0, rubLp = 0; const clickF = biquad('bp', 2300, 0.8), rubHp = biquad('hp', 45, 0.7);
  // motor: one turn of the head drum as a table, a whine, gear noise that pulses with the drum; zoom motor likewise
  const chop = mot.chop ?? 0.25, TB = 2048, drum = new Float32Array(TB), zoomT = new Float32Array(TB), humT = new Float32Array(TB), sine = new Float32Array(TB), am = new Float32Array(TB);
  const rumble = [1, 0.8, 0.55, 0.62, 0.3, 0.22, 0.3, 0.12, 0.1, 0.08];
  for (let i = 0; i < TB; i++) {
    const p = TAU * i / TB; for (let h = 0; h < 10; h++) drum[i] += rumble[h] * Math.sin(p * (h + 1) + h * h) * 0.34;
    zoomT[i] = Math.sin(p) + 0.7 * Math.sin(p * 2 + 1) + 0.5 * Math.sin(p * 5) + 0.45 * Math.sin(p * 9 + 2); sine[i] = Math.sin(p); am[i] = (1 - chop) + chop * (0.35 + 2.4 * Math.pow(0.5 + 0.5 * Math.sin(p), 6) + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(p + 2.4), 9));
    humT[i] = Math.sin(p) + 0.55 * Math.sin(2 * p + 1) + 0.4 * Math.sin(3 * p + 2) + 0.12 * Math.sin(5 * p);
  }
  let ph = 0, phW = 0, zPh = 0, zEnv = 0, hPh = 0; const motF = biquad('bp', 1450, 0.75), motF2 = biquad('bp', 8200, 1.2);      // shape and 875 Hz whine measured on a Sharp Video8 camcorder
  // tape speed errors move the reading point: integral of the speed deviation
  const sp = med.speed.map(([f, d], i) => ({ w: TAU * f / kr, a: (d / 100) * sr / (TAU * f), p: i * 1.7 + (rnd() + 1) * 3 }));
  const flN = biquad('bp', 9 * K, 0.5), gFl = med.flutter > 0 ? (med.flutter / 100) * K / rmsOf(biquad('bp', 9 * K, 0.5)) : 0;   // run at the control rate, hence 9*K
  let flInt = 0, pos = sr * 0.02, fl1 = 1, drop = 0, dropT = 0, dropN = 1, dropD = 0, mute = 0, popT = 0;
  const base = sr * 0.02, field = med.field > 0 ? sr / med.field : 0; let fieldT = 0, sw = 0, sw2 = 0, side = 1, pcmPh = 0;
  const drv = med.drive > 0 ? dB(med.drive) * 0.55 : 0, preLim = PA * dB(mic.clip), breath = med.breathing > 0 ? dB(-med.breathing) * 2 : 0;
  const kEnvA = pole(0.004), kEnvR = pole(0.09), linear = med.kind === 'linear' || med.kind === 'optical', gHum = med.hum > -89 ? dB(med.hum) : 0, gCrk = dB(med.hiss + 21), popN = sr * 0.012;
  const zero = new Float32Array(16384), deep = 1 - Math.exp(-TAU * 500 / sr); let ownE = 0, ownN = 0, ownL = 0, lowE = 0, lowN = 0, lowL = 0, ownFast = 0; const kOwn = 1 - Math.exp(-1 / (0.1 * sr)), moment = { gain: 0, own: 0 };

  function process(inL: Float32Array, inR: Float32Array | null, outL: Float32Array, outR: Float32Array | null, st: RecorderState, over: Float32Array | null = null, under = 1, turned: Turned | null = null) {
    const part = turned && (turned.l || turned.from !== 1 || turned.to !== 1) ? turned : null, keepL = part?.l ?? null, keepR = part?.r ?? null; let e = part ? part.from : 1; const de = part ? (part.to - part.from) / outL.length : 0;
    const N = outL.length, wear = st.wear, w1 = 1 + wear * 2, windOn = st.wind > 0.05, gMot = PA * dB(mot.level) * st.motor, zT = Math.abs(st.zoom), gHs = gHiss * (1 + wear * 1.6), gSw = dB(med.headSwitch) * (1 + wear * 10);
    const src0 = inL.length ? inL : zero, src1 = inR && inR.length ? inR : src0, dMot = mot.drum * TB / sr, dHum = med.mains * TB / sr, pDrop = med.dropouts * (1 + wear * 14) / 60 / kr, pCrk = med.crackle * (1 + wear * 5) / kr;
    for (let i0 = 0; i0 < N; i0 += K) {
      const end = Math.min(N, i0 + K), len = end - i0;
      // ---- control rate
      if (windOn) {                                                                              // turbulence: +12 dB per doubling of speed, flat below V/(3D), then falling
        const V = st.wind * Math.max(0.05, Math.min(2.4, 1 + 0.32 * gustA() + 0.2 * gustB())), fc = Math.max(12, V / (3 * mic.windSize)), lv = PA * dB(78 - mic.windScreen) * V * V / 25;
        wK = 1 - Math.exp(-TAU * fc / sr); wK2 = 1 - Math.exp(-TAU * fc * 7 / sr); wA = 1.73 * Math.sqrt((2 - wK) / wK) * lv; wB = 1.73 * lv * 0.35;
      }
      const g = G(20 * Math.log10(det * 0.4 / PA + 1e-9));                                        // automatic gain works in decibel, like the RC network of the chip
      if (g < gain) { gain += (g - gain) * kAtt; hold = agc.hold * kr; } else if (hold > 0) hold--; else gain += (g - gain) * kRel;
      const lin1 = Math.pow(10, gain / 20) / PA, dLin = (lin1 - lin) / len;
      let p1 = base; for (let k = 0; k < sp.length; k++) { const o = sp[k]; o.p += o.w; if (o.p > TAU) o.p -= TAU; p1 -= o.a * w1 * Math.cos(o.p); }
      if (gFl > 0) { flInt = flInt * 0.9992 + flN(rnd()) * gFl; p1 += flInt * w1; }
      const dPos = (p1 - pos) / len, fl2 = med.flicker > 0 ? Math.max(0, 1 + fk() * med.flicker * 0.115 * w1) : 1, dFl = (fl2 - fl1) / len;
      let dropTo = 0;
      if (dropT > 0) { dropT--; const u = dropT / dropN; dropTo = dropD * Math.min(1, Math.min(u, 1 - u) * 5); }
      else if (pDrop > 0 && (rnd() + 1) / 2 < pDrop) { const q = Math.pow((rnd() + 1) / 2, 3); dropN = dropT = Math.ceil(kr * (linear ? 0.012 + q * 0.11 : 0.0015 + q * 0.02)); dropD = 0.45 + 0.27 * (rnd() + 1); }
      const dDrop = (dropTo - drop) / len; let crk = pCrk > 0 && (rnd() + 1) / 2 < pCrk ? (0.3 + Math.pow((rnd() + 1) / 2, 6) * 6) * (rnd() > 0 ? 1 : -1) : 0;
      if (st.handling > 0.002 && --rubT <= 0) { rubT = kr * (0.03 + (rnd() + 1) * 0.16); rub = Math.pow((rnd() + 1) / 2, 2) * st.handling; if (rnd() > 1 - st.handling * 0.5) { hit += 0.02 * st.handling * (1 + rnd()); ringing = sr; } }
      const dW = gMot > 0 ? mot.whine * (1 + wob() * 0.004) * TB / sr : 0, dZ = (165 + 190 * zEnv) * TB / sr; zEnv += (zT - zEnv) * 0.01; if (zEnv < 0.001) zEnv = 0;
      let peak = 0;
      // ---- audio rate
      for (let i = i0; i < end; i++, t++) {
        let body = 0;                                                                            // heard through the camera body: the same in both channels
        if (ringing > 0) {
          ringing--; const e = hit * (1 + 0.5 * rnd()); hit = hit > 1e-7 ? hit * 0.86 : 0;
          let y = e + m0.a * m0.y1 + m0.b * m0.y2; m0.y2 = m0.y1; m0.y1 = y; body += y * m0.g; y = e + m1.a * m1.y1 + m1.b * m1.y2; m1.y2 = m1.y1; m1.y1 = y; body += y * m1.g; y = e + m2.a * m2.y1 + m2.b * m2.y2; m2.y2 = m2.y1; m2.y1 = y; body += y * m2.g;
          body += clickF(click * rnd()); click *= 0.9965;
        }
        if (st.handling > 0.002) { rubE += (rub - rubE) * 0.0009; rubLp += (rnd() - rubLp) * 0.035; body += rubHp(rubLp) * rubE * 1.7; }
        if (gMot > 0) { ph += dMot; if (ph >= TB) ph -= TB; phW += dW; if (phW >= TB) phW -= TB; const nz = rnd(); body += gMot * (drum[ph | 0] * 0.42 + sine[phW | 0] * 0.62 + sine[(phW * 2) & (TB - 1)] * 0.13 + (motF(nz) * 4.0 + motF2(nz) * 1.5) * am[ph | 0]); }
        if (zEnv > 0) { zPh += dZ; if (zPh >= TB) zPh -= TB; body += PA * 224 * Math.min(1, zEnv * 3) * (zoomT[zPh | 0] + 0.5 * rnd()) * 0.7; }
        if (field) { if (++fieldT >= field) { fieldT -= field; side = -side; sw = 1; sw2 = (0.6 + 0.4 * rnd()) * side; } sw *= 0.965; }
        lin += dLin; pos += dPos; fl1 += dFl; drop += dDrop; hPh += dHum; if (hPh >= TB) hPh -= TB; if (mute > 0) mute--; if (popT > 0) popT--;
        if (part) e += de; const rp = t - pos, ri = Math.floor(rp), f = rp - ri, take = pcmPh + 31468 / sr >= 1; pcmPh += 31468 / sr; if (take) pcmPh -= 1;
        for (let c = 0; c < NCH; c++) {
          const s = ch[c], pure = c ? src1[i] : src0[i]; let x = pure + body;
          if (windOn) { s.wind1 += (rnd() * wA - s.wind1) * wK; s.wind2 += (s.wind1 + rnd() * wB - s.wind2) * wK2; x += s.wind2; }
          const self = s.selfN(rnd()) * gSelf, o = x - pure + self, w = x; x = (x > preLim ? preLim : x < -preLim ? -preLim : x) + self;           // wind and knocks overload here, before the low cut
          if (!c) { ownL += (o - ownL) * deep; const q = (o - ownL) * (o - ownL); ownE += q; ownN++; ownFast += (q - ownFast) * kOwn; }
          x = s.top(s.lowCut(x)); const ax = x < 0 ? -x : x; if (ax > peak) peak = ax;
          if (keepL) x = s.top2(s.low2(((c ? keepR! : keepL)[i] + (w - pure) * e) * (w > preLim ? preLim / w : w < -preLim ? -preLim / w : 1) + self * e)); else if (part) x *= e; // the gain has heard all of it
          x *= lin * under; if (over) { if (!c) { lowL += (x - lowL) * deep; lowE += (x - lowL) * (x - lowL); lowN++; } x += over[i]; } let y = x > 1 ? 1 : x < -1 ? -1 : x; if (y !== x) { clipCount++; clipTotal++; }                   // the recorder's limiter is a hard clipper
          if (linear) { y = s.emph(y); if (drv) y = Math.tanh(y * drv) / drv; y = s.deemph(y); if (med.kind === 'optical') y += 0.05 * y * y; }   // image spread of a print: even harmonics
          else if (med.kind === 'fm') y -= 0.04 * y * y * y;
          else { if (take) { const q = Math.round(Math.sqrt(Math.abs(y)) * 127 + rnd() * 0.25) / 127; s.pcm = y < 0 ? -q * q : q * q; } y = s.pcm; }
          // read the tape at a moving point, 4-point interpolation
          const r = s.ring; r[t & MASK] = y; const ym = r[(ri - 1) & MASK], y0 = r[ri & MASK], y1 = r[(ri + 1) & MASK], y2 = r[(ri + 2) & MASK];
          y = y0 + 0.5 * f * (y1 - ym + f * (2 * ym - 5 * y0 + 4 * y1 - y2 + f * (3 * (y0 - y1) + y2 - ym)));
          const ay = y < 0 ? -y : y; s.env += (ay - s.env) * (ay > s.env ? kEnvA : kEnvR);
          const h = s.hissF(rnd()); let nz = h * gHs; if (breath) nz += h * unit * s.env * breath;    // companding: the noise rises with the programme
          if (med.kind === 'fm') { if (drop > 0) y = y * (1 - drop) + rnd() * 0.32 * drop * e; if (field) nz += s.swF(sw * sw2) * gSw * (0.5 + 3 * s.env); }   // lost carrier: a burst of noise
          else if (drop > 0) { s.dropLp += (y - s.dropLp) * (1 - 0.93 * drop); y = s.dropLp * (1 - drop * 0.8); nz *= 1 - drop * 0.5; } else s.dropLp = y;
          if (pCrk > 0) { nz += s.crk(crk) * gCrk; if (c === NCH - 1) crk = 0; }
          y = s.hi2(s.hi(s.lo(y * fl1))); if (part) y += (nz + gHum * humT[hPh | 0]) * e; else y = y + nz + gHum * humT[hPh | 0];
          if (mute > 0) y *= 0.02; if (popT > 0) y += Math.exp((popT - popN) / (sr * 0.0016)) * 0.5 * e;
          const d = y - s.dcx + 0.9995 * s.dcy; s.dcx = y; s.dcy = d; y = d > 1 ? 1 : d < -1 ? -1 : d;
          if (c) { if (outR) outR[i] = y; } else { outL[i] = y; if (NCH === 1 && outR) outR[i] = y; }
        }
      }
      det += (peak - det) * (peak > det ? kDetA : kDetR);
    }
    clipCount *= 0.998;
  }
  return {
    process,
    bump(s: number) { hit += 3.2 * s; click += 9 * s * s; ringing = sr; },
    cut() { mute = sr * 0.07 | 0; popT = popN | 0; gain = G(agc.lo); hold = 0; },
    now() { moment.gain = gain; moment.own = ownFast; return moment; },
    meter() { const own = 10 * Math.log10(ownE / Math.max(1, ownN) / (PA * PA) + 1e-9), beneath = lowE / Math.max(1, lowN); ownE = ownN = lowE = lowN = 0; return { own, beneath, gainDb: gain, level: 20 * Math.log10(det * 0.4 / PA + 1e-9), clip: clipCount, clipped: clipTotal }; },
  };
}
