/**
 * Engines computed, not sampled: every cylinder that fires sends a pressure pulse down its own pipe. Out comes sound pressure in
 * pascal at 1 m, in two parts so that the scene can put them in two places: exhaust, propeller, rotor or blast; and the engine
 * bay with intake, valve gear, turbo, fan and turbine whine. One closed function without outside references, like recorder-core.ts.
 */
export interface PistonSpec {
  kind: 'piston'; idle: number; redline: number;
  /** crank angle in degrees (0..720) at which each cylinder opens its exhaust; a two-stroke or rotary lists two turns */ fire: number[];
  /** which exhaust pipe each cylinder uses (0 or 1), and the pipe length from cylinder to junction, m */ bank: number[]; runner: number[];
  /** length of the main pipe, m; reflection at its end 0..0.95 (more = hollower) */ pipe: number; ring: number;
  /** silencer: low-pass Hz, and how much passes unfiltered (0 stock, 0.3 sports, 1 open pipe) */ mute: number; open: number;
  /** level at 1 m with full load at redline, dB SPL */ spl: number;
  /** how unequal the cylinders and the single firings are (0.03 modern, 0.25 lumpy camshaft or old engine) */ uneven: number; lope: number;
  /** pulse rise time in ms at full load: 0.25 race engine, 0.8 soft */ rise: number;
  /** intake roar (dB re exhaust at full load) and its resonance, Hz */ intake: number; airbox: number;
  /** valve gear and block noise, dB re exhaust at full load; diesel knock adds hard clicks at low rpm */ mech: number; knock?: number;
  turbo?: { level: number; hz: number; lag: number; valve: 'hiss' | 'flutter' | 'none' };
  /** pops when the throttle closes at high rpm, 0..1 */ pops: number;
  /** rush of gas in the pipe and ringing of sheet metal, 1 = normal */ flow?: number; body?: number;
  /** gear whine: teeth per crank turn, dB */ gearWhine?: [number, number];
  /** propeller on the same shaft: blades, gear ratio propeller/crank, diameter m, dB re exhaust */ prop?: { blades: number; ratio: number; dia: number; level: number };
}
export interface JetSpec { kind: 'jet'; spl: number; /** tone of the blast: more = duller */ dull?: number; /** nozzle size m, blast speed m/s at full thrust */ dia: number; speed: number; /** fan blades and turns per second at full speed */ blades: number; revs: number; /** whine and buzz-saw level, dB re blast at full thrust */ whine: number; buzz: number; core: number; crackle: number; lag: number }
export interface HeliSpec { kind: 'heli'; spl: number; blades: number; rpm: number; dia: number; tailBlades: number; tailRpm: number; tail: number; turbine: number; whine: number; /** blade slap in descent and turns, 0..1 */ slap: number }
/** An electric motor and its gears: silent at rest, then two notes that climb with the speed. `redline`: turns per minute at full speed. `teeth`: how many of each pair of gears meet in one turn of the motor. `bars` of the commutator that sing under the brushes, and how loud, dB. `clack`: the switch behind the pedal, dB SPL */
export interface ElectricSpec { kind: 'electric'; redline: number; spl: number; teeth: [number, number]; bars: number; brushes: number; clack: number }
/** tyres and air. inside = as heard in the cabin (no wall needed), otherwise at 1 m from the car. Levels at 28 m/s (100 km/h) */
export interface RoadSpec { kind: 'road'; tyre: number; wind: number; inside: boolean; /** distance between axles, m */ base: number; /** expansion joints every so many metres, 0 = none: the ta-tan of an elevated expressway */ joint: number }
export type EngineSpec = PistonSpec | JetSpec | HeliSpec | ElectricSpec | RoadSpec;
export interface EngineControls {
  /** piston, electric: crank rpm. jet: fan speed 0..1. helicopter: rotor speed 0..1.05. road: speed in m/s */ speed: number;
  /** throttle or load 0..1 (jet: above 1 = afterburner up to 2; helicopter: collective pitch; road: roughness, 0.1 new asphalt, 0.4 coarse, 1 gravel) */ load: number;
  /** air speed in m/s, for propeller and rotor */ air?: number;
}
export interface EngineCore {
  /** Works on measuring how loud it is, so many samples at a time; true when that is done. Before that there is nothing to hear from it, and it has to be told its speed again (`jump`). */
  ready(samples: number): boolean;
  /** The factor that came out of it: another one of the same kind and seed can be given it. */
  readonly calib: number;
  process(out0: Float32Array, out1: Float32Array | null, c: EngineControls): void;
  /** Already running at this speed: nothing spools up. */
  jump(c: EngineControls): void;
  state(): { rpm: number; boost: number };
}

/** `known`: its factor, if somebody has measured it before; 0: nobody has, and `ready` does it bit by bit. Without it it is done at once, which takes as long as several blocks of sound may. */
export function createEngineCore(sr: number, spec: EngineSpec, seedIn = 1, known?: number): EngineCore {
  const TAU = Math.PI * 2, PA = 2e-5, dB = (d: number) => Math.pow(10, d / 20), cl = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
  let seed = (seedIn * 2654435761) | 0 || 1; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };
  // resonator or band filter with changeable frequency (state variable form)
  const svf = () => { let l = 0, b = 0, g = 0.1, r = 1, d = 1; return { set(f: number, q: number) { g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr); r = 1 / q; d = 1 / (1 + g * (g + r)); }, lp: 0, bp: 0, hp: 0, run(x: number) { const h = (x - (g + r) * b - l) * d, v1 = g * h, bb = v1 + b; b = bb + v1; const v2 = g * bb, ll = v2 + l; l = ll + v2; this.hp = h; this.bp = bb * r; this.lp = ll; return ll; } }; };
  const pole = (f: number) => 1 - Math.exp(-TAU * f / sr), smooth = (tau: number, k: number) => 1 - Math.exp(-k / (tau * sr));
  const K = 16;

  if (spec.kind === 'piston') {
    const s = spec, n = s.fire.length, C = 520, two = s.bank.some(b => b > 0), BUF = 4096, M = BUF - 1;       // hot exhaust gas: sound runs at about 520 m/s
    const evt = [new Float32Array(BUF), new Float32Array(BUF)], evtIn = new Float32Array(BUF), run = s.runner.map(l => l / C * sr);
    const cylGain = s.fire.map((_, i) => 1 + s.uneven * (((i * 7919 + 13) % 17) / 8 - 1));
    // one pipe per bank: pulse shaper (two poles = blow-down), slow stroke pulse, waveguide with an open end
    const mk = (b: number) => ({ a1: 0, a2: 0, w1: 0, w2: 0, dl: new Float32Array(BUF), lp: 0, len: Math.max(8, 2 * s.pipe * (b ? 1.07 : 1) / C * sr), mu: svf(), mu2: svf(), flow: 0, nz: 0, nz2: 0, x1: 0 });
    const pipes = [mk(0), mk(1)]; for (const p of pipes) { p.mu.set(s.mute, 0.8); p.mu2.set(s.mute * 1.9, 0.7); }
    const box = svf(), box2 = svf(), blk = svf(), blk2 = svf(), blk3 = svf(), tick = svf(), knock = svf(), tb = svf(), tb2 = svf(), bov = svf(), thump = svf();
    box.set(s.airbox, 2.6); box2.set(s.airbox * 3.4, 2); blk.set(118, 2.5); blk2.set(270, 3); blk3.set(640, 1.6); tick.set(3400, 1.1); knock.set(1650, 1.7); bov.set(3300, 0.9); thump.set(62, 1.6);
    let t = 0, th = Math.abs(rnd()) * 720, rpm = s.idle, load = 0, boost = 0, bovE = 0, bovP = 0, cut = 0, cutT = 0, rpmN = 0, tPh = 0, gPh = 0, tickE = 0, knockE = 0, wob = 0, last = 0, pp = 0, bladeJ = 1, bladeN = 0, lopeA = 1, hp0 = 0, dc = 0, prevLoad = 0;
    const kLp = 0.32, propLp = svf(), propLo = svf(), kFlow = 1 - Math.exp(-1 / (0.0045 * sr)); propLp.set(900, 0.7); propLo.set(420, 0.7);
    // sheet metal, pipes and hangers: a handful of fixed resonances that every real car prints on its sound
    const modes = [97, 163, 241, 352, 498, 716, 1040, 1490, 2230].map((f, i) => { const m = svf(); m.set(f * (1 + 0.12 * rnd()), 4 + 5 * Math.abs(rnd())); return { m, g: (0.5 + 0.7 * Math.abs(rnd())) * (i > 5 ? 0.8 : 1) }; }); let air = 0;
    const fireAt = (buf: Float32Array, at: number, a: number) => { const i = Math.floor(at), f = at - i; buf[i & M] += a * (1 - f); buf[(i + 1) & M] += a * f; };
    function process(o0: Float32Array, o1: Float32Array | null, c: EngineControls) {
      const N = o0.length, sBuf = K / sr;
      for (let i0 = 0; i0 < N; i0 += K) {
        const end = Math.min(N, i0 + K); wob += (rnd() - wob) * 0.012;
        const want = Math.min(Math.max(60, c.speed), s.redline * 1.06), kS = smooth(0.012, K); const lowIdle = cl(1.7 - want / s.idle, 0, 1); rpm += (want * (1 + wob * (0.035 + 0.5 * s.uneven * lowIdle)) - rpm) * kS; load += (cl(c.load, 0, 1) - load) * smooth(0.02, K);
        const x = rpm / s.redline, dTh = 6 * rpm / sr; if (want >= s.redline) { cutT -= K; if (cutT <= 0) { cut = cut ? 0 : 1; cutT = sr * (cut ? 0.034 : 0.03); } } else cut = 0;          // rev limiter: the ignition stutters
        if (s.turbo) { const to = cl((rpm / s.redline - 0.22) * 1.9, 0, 1) * load; boost += (to - boost) * smooth(to > boost ? s.turbo.lag : 0.35, K); if (prevLoad - load > 0.012 && boost > 0.35 && bovE < 0.05 && s.turbo.valve !== 'none') { bovE = boost; bovP = 0; } }
        prevLoad = load; const over = load < 0.06 && x > 0.42 ? (x - 0.42) * 1.7 : 0;
        // the pulse gets stronger and steeper with load; its length in time shrinks slowly with speed
        const amp = (0.11 + 0.89 * Math.pow(load, 0.8)) * (0.55 + 0.45 * x), tau = s.rise * 1e-3 * (1 + 1.1 * (1 - load)) * (1.25 - 0.45 * x), kA = 1 - Math.exp(-1 / (tau * sr)), stroke = Math.max(6e-4, 60 / rpm * 0.13), kW = 1 - Math.exp(-1 / (stroke * sr));
        const norm = 1 / (kA * 0.37), normW = 0.30 / (kW * 0.37), hiss = (s.flow ?? 1) * (0.55 + 1.5 * load) * (0.55 + 0.6 * x), rush = (s.flow ?? 1) * (0.012 + 0.05 * load) * x, gB = s.body ?? 1, gM = dB(s.mech), gI = dB(s.intake) * (0.12 + 0.88 * load) * (0.35 + 0.65 * x), gT = s.turbo ? dB(s.turbo.level) * boost * boost : 0, dT = s.turbo ? s.turbo.hz * (0.35 + 0.65 * Math.sqrt(boost)) * (1 + wob * 0.01) / sr : 0;
        if (s.turbo) { tb.set(s.turbo.hz * (0.4 + 0.6 * boost) * 0.8, 1.2); tb2.set(s.turbo.hz * (0.35 + 0.65 * Math.sqrt(boost)), 22); }
        let dP = 0, pa = 0, gP = 0, gV = 0; if (s.prop) { const rev = rpm / 60 * s.prop.ratio, mach = Math.min(0.97, Math.hypot(Math.PI * s.prop.dia * rev, c.air ?? 0) / 343); dP = rev * s.prop.blades / sr; pa = cl(0.16 + 0.70 * Math.pow(mach, 2.6), 0.16, 0.9); gP = dB(s.prop.level) * Math.pow(mach / 0.8, 3) * (0.35 + 0.65 * load) * Math.pow(1 - pa, 0.45) * 1.6; gV = dB(s.prop.level) * Math.pow(mach / 0.8, 4) * 0.55; }
        const level = PA * dB(s.spl) * calib * (0.42 + 0.58 * x), dG = s.gearWhine ? s.gearWhine[0] * rpm / 60 / sr : 0, gG = s.gearWhine ? dB(s.gearWhine[1]) * x * (0.3 + 0.7 * load) : 0;
        for (let i = i0; i < end; i++, t++) {
          const th0 = th; th += dTh; const wrap = th >= 720; if (wrap) th -= 720;
          for (let k = 0; k < n; k++) {
            const f = s.fire[k]; if (wrap ? (f > th0 || f <= th) : (f > th0 && f <= th)) {
              if (k === 0 && s.lope > 0) lopeA = 1 + s.lope * rnd() * (x < 0.3 ? 1 : 0.15);
              const fr = ((th - f + 720) % 720) / dTh, on = cut ? 0.12 : 1; let a = amp * on * cylGain[k] * lopeA * (1 + (0.13 + s.uneven) * rnd() * (1.3 - load * 0.6)), late = (0.035 + 0.16 * s.uneven) * rnd() * (1.25 - 0.6 * load) * 120 / rpm / n * sr; if (s.lope > 0 && x < 0.3 && rnd() > 1 - s.lope * 0.35) a *= 0.25;                  // weak firing of a lumpy idle
              if (over > 0 && (rnd() + 1) / 2 < s.pops * over * 0.16) a += (1.5 + 2.5 * (rnd() + 1)) * s.pops;                                                                  // fuel burning in the pipe
              else if (cut && s.pops > 0 && rnd() > 1 - 0.3 * s.pops) a += 2 * s.pops;
              fireAt(evt[two ? s.bank[k] : 0], t + 1 - fr + run[k] + Math.max(0, 0.06 * 120 / rpm / n * sr + late), a); fireAt(evtIn, t + 1 - fr + 0.25 * 720 / dTh / Math.max(1, n / 2), 0.7 + 0.3 * rnd()); tickE = Math.max(tickE, 0.6 + 0.4 * rnd()); if (s.knock) knockE = Math.max(knockE, (0.55 + 0.45 * rnd()) * cylGain[k] * (1 - 0.5 * x) * (rnd() > -0.75 ? 1 : 0.25));
            }
          }
          let ex = 0; const ti = t & M;
          for (let b = 0; b < (two ? 2 : 1); b++) {
            const p = pipes[b], e = evt[b][ti]; evt[b][ti] = 0;
            p.a1 += (e * norm - p.a1) * kA; p.a2 += (p.a1 - p.a2) * kA; p.w1 += (e * normW - p.w1) * kW; p.w2 += (p.w1 - p.w2) * kW;
            let q = p.a2 + p.w2; p.flow += (Math.abs(q) - p.flow) * (Math.abs(q) > p.flow ? 0.05 : kFlow); p.nz += (rnd() - p.nz) * 0.34; p.nz2 += (p.nz - p.nz2) * 0.5; q += p.nz2 * hiss * p.flow;                                                                                         // gas flow hisses while it flows
            const rp = t - p.len, ri = Math.floor(rp), fr = rp - ri, back = p.dl[ri & M] * (1 - fr) + p.dl[(ri + 1) & M] * fr; p.lp += (back - p.lp) * kLp; let y = q - s.ring * p.lp;
            y = y > 0 ? y / (1 + 0.10 * y) : y / (1 - 0.22 * y); p.dl[ti] = y;                                                                                                // loud waves steepen and saturate
            p.mu.run(y); const m = p.mu2.run(p.mu.lp), o = m * (1 - s.open) + y * s.open; ex += (o - p.x1) * 5.2 + o * 0.10; p.x1 = o;                                         // an open pipe end radiates the change of flow
          }
          air += (rnd() - air) * 0.12; const dry = ex; for (let k = 0; k < 9; k++) { const o = modes[k]; o.m.run(dry); ex += o.m.bp * o.g * gB; } ex += air * rush;
          if (s.prop) { pp += dP; if (pp >= 1) { pp -= 1; bladeN++; bladeJ = 1 + 0.30 * rnd() + (bladeN % s.prop.blades === 0 ? 0.08 : 0); pp += 0.012 * rnd(); } const cs = Math.cos(TAU * pp), v = (pa * cs - pa * pa) / (1 - 2 * pa * cs + pa * pa); const pn = rnd(); propLp.run(pn); propLo.run(pn); ex += (v * bladeJ * gP + (propLp.bp * 1.6 + propLo.bp * 1.7) * (0.6 + 0.55 * cs) * gV) / calibP; }
          o0[i] = ex * level;
          if (o1) {
            const inn = evtIn[ti]; evtIn[ti] = 0; const nz = rnd(); box.run(-inn * 9 + nz * 0.12); box2.run(-inn * 5 + nz * 0.35); let y = (box.bp * 1.4 + box2.bp * 0.8) * gI;
            blk.run(inn * 6 * amp); blk2.run(inn * 5 * amp); tick.run(tickE * nz); tickE *= 0.992; y += (blk.bp * 0.5 + blk2.bp * 0.35 + tick.bp * 0.55 * (0.25 + x)) * gM;
            if (s.knock) { knock.run(knockE * nz * 1.5 + inn * 2); blk3.run(knockE * nz); knockE *= 0.9905; y += (knock.bp * 0.9 + blk3.bp * 1.6) * s.knock * gM; }
            if (gT > 0) { tPh += dT; if (tPh >= 1) tPh -= 1; tb.run(nz); tb2.run(nz); y += gT * (Math.sin(TAU * tPh) * 0.10 + tb2.bp * 2.2 + tb.bp * 0.7); }
            if (bovE > 0.003) { bovP += (s.turbo!.valve === 'flutter' ? 27 - 13 * Math.min(1, bovP * 0.2) : 0) / sr; bov.run(nz); const am = s.turbo!.valve === 'flutter' ? Math.max(0, Math.sin(TAU * bovP)) * 1.5 : 1; y += bov.bp * bovE * am * dB(s.turbo!.level + 13); bovE *= s.turbo!.valve === 'flutter' ? 1 - 2.2 / sr / 0.35 : 1 - 1 / (0.16 * sr); }
            if (gG > 0) { gPh += dG; if (gPh >= 1) gPh -= 1; y += gG * (Math.sin(TAU * gPh) + 0.35 * Math.sin(TAU * 2 * gPh)); }
            o1[i] = y * level;
          }
        }
      }
    }
    // calibrate: run full load at redline once, for half a second without the propeller, and scale to the level in the spec
    let calib = known || 1, calibP = 0.55 * calib, at = known ? Infinity : 0, sum = 0; const slice = new Float32Array(sr / 100), half = sr >> 2, full = { speed: s.redline * 0.985, load: 1 };
    function ready(samples: number): boolean {
      if (at >= 2 * half) return true; if (!at) { rpm = full.speed; load = 1; } const { prop } = s; s.prop = undefined;
      for (let n = 0; n < samples && at < 2 * half; n += slice.length) { process(slice, null, full); if (at >= half) for (let i = 0; i < slice.length; i++) sum += slice[i] * slice[i]; at += slice.length; } s.prop = prop;
      if (at < 2 * half) return false; calib = PA * dB(s.spl) / Math.sqrt(sum / half); calibP = 0.55 * calib; rpm = s.idle; load = 0; return true;
    }
    if (known === undefined) ready(sr);
    return { ready, get calib() { return calib; }, process, jump(c) { rpm = Math.min(Math.max(60, c.speed), s.redline); load = prevLoad = cl(c.load, 0, 1); if (s.turbo) boost = cl((rpm / s.redline - 0.22) * 1.9, 0, 1) * load; }, state: () => ({ rpm, boost }) };
  }

  if (spec.kind === 'jet') {
    const s = spec, blast = svf(), blast2 = svf(), rum = svf(), hissF = svf(), coreF = svf(), fanF = svf(), TB = 4096, saw = new Float32Array(TB); rum.set(70, 0.8); hissF.set(2600, 0.6);
    for (let b = 0; b < s.blades; b++) { const a = 0.5 + 0.5 * Math.abs(rnd()), at = Math.round((b + 0.16 * rnd()) / s.blades * TB), w = TB / s.blades * 0.9; for (let i = 0; i < w; i++) saw[(at + i) % TB] += a * (1 - 2 * i / w); }        // supersonic blade tips: one shock per blade, all slightly different
    let n1 = c0(0.2), thr = 0, ab = 0, ph = 0, pc = 0, w1 = 0, w2 = 0, sk = 0, gust = 0; function c0(x: number) { return x; }
    function process(o0: Float32Array, o1: Float32Array | null, c: EngineControls) {
      const N = o0.length; for (let i0 = 0; i0 < N; i0 += K) {
        const end = Math.min(N, i0 + K); n1 += (cl(c.speed, 0.05, 1.05) - n1) * smooth(s.lag, K); thr += (cl(c.load, 0, 1) - thr) * smooth(0.25, K); ab += (cl(c.load - 1, 0, 1) - ab) * smooth(0.12, K); w1 += (rnd() - w1) * 0.004; w2 += (rnd() - w2) * 0.0015; gust += (rnd() - gust) * 0.02;
        const U = s.speed * (0.16 + 0.84 * Math.pow(n1, 1.7) * (0.55 + 0.45 * thr)) * (1 + 0.55 * ab), fp = cl(0.21 * U / s.dia, 25, 900); blast.set(fp, 0.55); blast2.set(fp * 3.1, 0.5); const rel = Math.pow(U / s.speed, U < 420 ? 5.2 : 3.6), g = PA * dB(s.spl) * rel, buzz = dB(s.buzz) * cl((n1 - 0.72) * 4.5, 0, 1), wh = dB(s.whine) * (0.18 + 0.82 * n1) * Math.pow(Math.max(0.05, n1), 0.8), dPh = s.revs * n1 * (1 + w2 * 0.004), dPc = s.core * (0.45 + 0.55 * n1) * (1 + w1 * 0.004) / sr, wob = 1 + 9 * w1; coreF.set(s.core * (0.45 + 0.55 * n1), 14); fanF.set(s.revs * n1 * s.blades, 16);
        for (let i = i0; i < end; i++) {
          const nz = rnd(); blast.run(nz); blast2.run(nz); rum.run(rnd()); hissF.run(nz); let y = blast.bp * 1.9 + (blast2.bp * 1.15 + hissF.bp * 0.33) / (s.dull ?? 1) + rum.lp * (0.5 + 1.6 * ab) * (s.dull ?? 1); const cr = s.crackle * (0.35 + 0.9 * ab) * cl(U / 500, 0, 1.4); if (cr > 0) { const p = y > 0.35 ? y - 0.35 : 0; sk += (p * p * 3.5 - sk) * 0.5; y += sk * cr; }                      // crackle: steep positive peaks
          o0[i] = y * g * Math.max(0.3, 1 + 2.2 * gust + 14 * w1) * 1.05;
          if (o1) { ph += dPh / sr; if (ph >= 1) ph -= 1; pc += dPc; if (pc >= 1) pc -= 1; coreF.run(nz); const b = TAU * ph * s.blades; fanF.run(nz); o1[i] = PA * dB(s.spl) * (wh * wob * (0.26 * Math.sin(b) + 0.10 * Math.sin(2 * b + 0.7) + 0.12 * Math.sin(TAU * pc) + fanF.bp * 2.4 + coreF.bp * 2.0 + hissF.bp * 0.5) + buzz * saw[ph * TB | 0] * 0.55 * wob); }
        }
      }
    }
    return { ready: () => true, calib: 1, process, jump(c) { n1 = cl(c.speed, 0.05, 1.05); thr = cl(c.load, 0, 1); ab = cl(c.load - 1, 0, 1); }, state: () => ({ rpm: n1, boost: ab }) };
  }

  if (spec.kind === 'electric') {
    const s = spec, frame = svf(), pan = svf(), lid = svf(), brush = svf(), tick = svf(), tock = svf(); frame.set(265, 4); pan.set(610, 5); lid.set(1450, 4); brush.set(3100, 0.9); tick.set(1900, 3); tock.set(360, 5); // steel frame, floor pan, seat box: the notes wax and wane as they climb through what these like
    let rpm = 0, load = 0, a = 0, b = 0, c1 = 0, turn = 0, w = 0, w2 = 0, on = false, hit = 0;
    function process(o0: Float32Array, o1: Float32Array | null, c: EngineControls) {
      const N = o0.length; for (let i0 = 0; i0 < N; i0 += K) {
        const end = Math.min(N, i0 + K); rpm += (cl(c.speed, 0, s.redline * 1.2) - rpm) * smooth(0.03, K); load += (cl(c.load, 0, 1) - load) * smooth(0.05, K); w += (rnd() - w) * 0.006; w2 += (rnd() - w2) * 0.03; if (c.load > 0.03 !== on) { on = !on; hit = on ? 1 : 0.5; }
        const x = rpm / s.redline, f = rpm / 60 / sr, push = 0.3 + 0.7 * Math.pow(load, 0.7), g = PA * dB(s.spl) * 3.5 * x * Math.sqrt(x) * push, da = s.teeth[0] * f * (1 + 0.012 * w), db = s.teeth[1] * f, dc = s.bars * f, gb = dB(s.brushes) * (0.4 + 0.6 * load), gc = PA * dB(s.clack) * 6;
        for (let i = i0; i < end; i++) {
          a += da; if (a >= 1) a -= 1; b += db; if (b >= 1) b -= 1; c1 += dc; if (c1 >= 1) c1 -= 1; turn += f; if (turn >= 1) turn -= 1; const out = 1 + 0.16 * Math.sin(TAU * turn) + 0.5 * w2, A = TAU * a, C = TAU * b, y = (0.34 * Math.sin(A) + 0.15 * Math.sin(2 * A + 1) + 0.07 * Math.sin(3 * A)) * out + (0.42 * Math.sin(C) + 0.24 * Math.sin(2 * C + 0.6) + 0.1 * Math.sin(3 * C)) * (1 + 1.6 * w), n = rnd(); frame.run(y); pan.run(y); lid.run(y);
          o0[i] = g * (0.55 * y + 0.5 * frame.bp + 0.55 * pan.bp + 0.4 * lid.bp);
          if (o1) { brush.run(n * (0.5 + 0.5 * Math.sin(TAU * c1))); const e = hit > 1e-4 ? hit * (0.6 + 0.4 * n) : 0; hit *= 0.9965; tick.run(e * n); tock.run(e); o1[i] = g * gb * (brush.bp * 2 + 0.25 * Math.sin(TAU * c1)) + gc * (0.5 * tick.bp + tock.bp); }
        }
      }
    }
    return { ready: () => true, calib: 1, process, jump(c) { rpm = cl(c.speed, 0, s.redline * 1.2); load = cl(c.load, 0, 1); on = c.load > 0.03 && rpm > 200; }, state: () => ({ rpm, boost: 0 }) };
  }

  if (spec.kind === 'road') {
    const s = spec, t1 = svf(), t2 = svf(), t3 = svf(), w1 = svf(), w2 = svf(), b1 = svf(), b2 = svf(), b3 = svf(), st = svf(); const ins = s.inside; t1.set(ins ? 62 : 190, 0.7); t2.set(ins ? 165 : 820, 0.8); t3.set(ins ? 620 : 2100, 0.6); w1.set(ins ? 240 : 420, 0.5); w2.set(ins ? 1100 : 2400, 0.5); b1.set(38, 3); b2.set(92, 4); b3.set(ins ? 235 : 310, 7); st.set(2300, 1.1);
    let v = 0, ro = 0.2, g1 = 0, g2 = 0, d = 0, hitF = 0, stone = 0, q1 = 0; const pend: number[] = []; let tt = 0;
    return { ready: () => true, calib: 1, jump(c) { v = Math.max(0, c.speed); ro = cl(c.load, 0, 1); }, state: () => ({ rpm: v, boost: 0 }), process(o0, o1, c) {
      const N = o0.length; for (let i0 = 0; i0 < N; i0 += K) {
        const end = Math.min(N, i0 + K); v += (Math.max(0, c.speed) - v) * smooth(0.1, K); ro += (cl(c.load, 0, 1) - ro) * smooth(0.2, K); g1 += (rnd() - g1) * 0.004; g2 += (rnd() - g2) * 0.02; q1 += (rnd() - q1) * 0.0012; const x = v / 28, u = Math.max(0, v + (c.air ?? 0)) / 28; // the slipstream takes away at once what its own speed only gathers: never below nothing
        const lt = PA * dB(s.tyre) * Math.pow(x, 1.7) * (0.6 + 1.5 * ro) * (1 + 9 * q1), lw = PA * dB(s.wind) * Math.pow(u, 2.9) * Math.max(0.3, 1 + 5 * g1 + 2.0 * g2), pSt = ro > 0.55 ? (ro - 0.5) * v * 1.6 / sr * K : 0, lj = PA * dB(s.tyre + 13) * Math.min(2.2, 0.35 + x);
        if (s.joint > 0) { d += v * K / sr; if (d >= s.joint) { d -= s.joint; const a = 0.7 + 0.3 * Math.abs(rnd()); pend.push(tt, a, tt + s.base / Math.max(1, v), a * 0.85); } } tt += K / sr; for (let k = 0; k < pend.length; k += 2) if (pend[k] <= tt) { hitF += pend[k + 1]; pend.splice(k, 2); k -= 2; } if (pSt > 0 && (rnd() + 1) / 2 < pSt) stone = 0.3 + Math.abs(rnd());
        for (let i = i0; i < end; i++) {
          const n = rnd(), m = rnd(); t1.run(n); t2.run(n); t3.run(n); w1.run(m); w2.run(m); const e = hitF * (1 + 0.8 * rnd()); hitF *= 0.988; b1.run(e); b2.run(e); b3.run(e); st.run(stone * n); stone *= 0.996;
          o0[i] = lt * (ins ? t1.bp * 6.2 + t2.bp * 2.6 + t3.bp * 0.55 : t1.bp * 1.6 + t2.bp * 2.4 + t3.bp * 0.75) + lj * (b1.bp * 3.2 + b2.bp * 1.8 + b3.bp * 0.9) + lt * st.bp * 5;
          if (o1) o1[i] = lw * (w1.bp * 2.3 + w2.bp * (ins ? 0.7 : 1.1));
        }
      } } };
  }
  const s = spec, nzF = svf(), nz2 = svf(), low = svf(), gearF = svf(), nzL = svf(); nzL.set(210, 0.7); nzF.set(720, 0.6); nz2.set(2400, 0.7); low.set(45, 0.9); gearF.set(s.whine, 14);
  let r = 0, pm = Math.abs(rnd()), pt = 0, pw = 0, pg = 0, ld = 0.4, j = 1, jn = 1, j2 = 1, w = 0, slapA = 0;
  function process(o0: Float32Array, o1: Float32Array | null, c: EngineControls) {
    const N = o0.length; for (let i0 = 0; i0 < N; i0 += K) {
      const end = Math.min(N, i0 + K); r += (cl(c.speed, 0, 1.08) - r) * smooth(0.8, K); ld += (cl(c.load, 0, 1) - ld) * smooth(0.25, K); w += (rnd() - w) * 0.003; const rev = s.rpm / 60 * r, mach = Math.min(0.96, Math.hypot(Math.PI * s.dia * rev + 0, 0) / 343 + (c.air ?? 0) / 343 * 0.8);
      const a = cl(0.22 + 0.42 * mach * mach + 0.38 * slapA, 0.2, 0.93), g = PA * dB(s.spl) * r * r * (0.45 + 0.55 * ld), dM = rev * s.blades / sr, dT = s.tailRpm / 60 * r * s.tailBlades / sr, gT = dB(s.tail), gN = 1.15 * Math.pow(mach / 0.7, 2.5), gW = dB(s.turbine);
      for (let i = i0; i < end; i++) {
        pm += dM; if (pm >= 1) { pm -= 1; pm += 0.008 * rnd(); j = 1 + 0.32 * rnd(); jn = 1 + 0.45 * rnd(); slapA += ((s.slap * (0.5 + 0.5 * Math.abs(rnd())) * (0.4 + Math.min(1, (c.air ?? 0) / 40))) - slapA) * 0.4; } const cs = Math.cos(TAU * pm), v = (a * cs - a * a) / (1 - 2 * a * cs + a * a) * Math.pow(1 - a, 0.35) * 0.9;
        const nz = rnd(); nzF.run(nz); nz2.run(nz); nzL.run(nz); low.run(v); const am = Math.pow(0.5 + 0.5 * cs, 2.2); pt += dT; if (pt >= 1) { pt -= 1; j2 = 1 + 0.35 * rnd(); } const ct = Math.cos(TAU * pt), tr = (0.72 * ct - 0.52) / (1.52 - 1.44 * ct);
        o0[i] = g * (v * j + low.lp * 0.5 + (nzF.bp * 1.3 + nz2.bp * 0.55 + nzL.bp * 1.5) * (0.20 + 1.0 * am * jn) * gN + tr * j2 * gT * 0.6);
        if (o1) { pw += s.whine * (0.5 + 0.5 * r) * (1 + w * 0.01) / sr; if (pw >= 1) pw -= 1; pg += s.whine * 0.37 * r / sr; if (pg >= 1) pg -= 1; gearF.run(nz); o1[i] = PA * dB(s.spl) * gW * Math.min(1, r * 1.3) * (0.10 * Math.sin(TAU * pw) + 0.07 * Math.sin(TAU * pg) + gearF.bp * 3.2 + nz2.bp * 1.1 + nzF.bp * 0.7); }
      }
    }
  }
  return { ready: () => true, calib: 1, process, jump(c) { r = cl(c.speed, 0, 1.08); ld = cl(c.load, 0, 1); }, state: () => ({ rpm: r * s.rpm, boost: 0 }) };
}
