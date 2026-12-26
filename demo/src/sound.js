// The captures are silent, so everything you hear is made here, then recorded the way a camcorder would:
// one small microphone, a level control that pumps, little bass, little treble, tape hiss.
const rng = (r) => () => (r = (r * 16807) % 2147483647) / 2147483647

const clampv = (x, a, b) => Math.min(b, Math.max(a, x))
export class Sound {
  constructor(ctx) {
    const C = (this.c = ctx || new (window.AudioContext || window.webkitAudioContext)()),
      g = (v, to) => { const n = C.createGain(); n.gain.value = v; if (to) n.connect(to); return n },
      f = (type, hz, q, to) => { const n = C.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.Q.value = q; if (to) n.connect(to); return n },
      sr = C.sampleRate
    this.g = g
    const nb = C.createBuffer(1, sr * 4, sr), d = nb.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const loop = (to, rate = 1) => { const s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * 3); return s }
    // the recording chain
    const out = (this.out = g(0, C.destination)), direct = (this.direct = g(0, out)), taped = (this.taped = g(1, out)), wow = C.createDelay(0.05)
    wow.delayTime.value = 0.012
    for (const [hz, a] of [[0.55, 0.00022], [6.3, 0.000045]]) { const o = C.createOscillator(); o.frequency.value = hz; o.connect(g(a, wow.delayTime)); o.start() }
    wow.connect(f('lowpass', 7400, 0.6, f('lowpass', 6800, 0.6, taped)))
    const clip = C.createWaveShaper(), a = new Float32Array(1025)
    for (let i = 0; i <= 1024; i++) a[i] = Math.tanh((i / 512 - 1) * 1.5)
    clip.curve = a
    clip.oversample = '2x'
    clip.connect(wow)
    const agc = C.createDynamicsCompressor()
    agc.threshold.value = -30; agc.knee.value = 8; agc.ratio.value = 5; agc.attack.value = 0.005; agc.release.value = 0.9
    agc.connect(g(2.2, clip))
    const pres = f('peaking', 2600, 0.8, agc)
    pres.gain.value = 5
    const mic = (this.mic = g(1))
    mic.connect((this.low = f('highpass', 170, 0.7, pres)))
    mic.connect(g(0.7, direct))
    loop(g(0.008, f('highpass', 2600, 0.5, taped)))                                  // hiss
    this.motor = g(0.006, f('bandpass', 620, 5, taped))                              // the tape drum, heard through the camera's own body
    loop(this.motor)
    this.film = g(0, taped)
    { const am = g(0.5, f('bandpass', 1500, 1.4, this.film)), o = C.createOscillator(); o.type = 'square'; o.frequency.value = 24; o.connect(g(0.5, am.gain)); o.start(); loop(am) }
    // the room
    const ir = C.createBuffer(1, sr * 0.7, sr), ia = ir.getChannelData(0)
    for (let i = 0; i < ia.length; i++) ia[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ia.length, 5)
    const rev = C.createConvolver()
    rev.buffer = ir
    rev.connect(g(0.35, mic))
    const room = (this.room = g(1, mic))
    room.connect(rev)
    loop(g(0.10, f('lowpass', 190, 0.5, room)))
    loop(g(0.012, f('bandpass', 900, 0.4, room)))
    for (const [hz, v] of [[120, 0.010], [240, 0.005], [360, 0.0025]]) { const o = C.createOscillator(); o.frequency.value = hz; o.connect(g(v, room)); o.start() }
    // hands on the camera, and the zoom motor
    this.hands = g(0, f('lowpass', 260, 0.8, mic))
    loop(this.hands, 0.5)
    this.servo = g(0, f('bandpass', 1150, 3, mic))
    { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 187; o.connect(this.servo); o.start() }
    // day: a drink being poured. Water sounds are bubbles, each a tiny bell that rises as it dies
    const P = (this.pourB = C.createBuffer(1, sr * 7.2, sr)), p = P.getChannelData(0), r = rng(77)
    for (let k = 0; k < 2600; k++) {
      const t0 = 7.0 * r(), fill = t0 / 7, hz = (420 + 620 * fill) * Math.exp((r() - 0.35) * 1.5), len = Math.floor(sr * (0.006 + 0.022 * r())), A = 0.10 * r() * r() * Math.min(1, t0 * 3, (7.05 - t0) * 3), i0 = Math.floor(t0 * sr)
      for (let i = 0, ph = 0; i < len && i0 + i < p.length; i++) { const q = i / len; ph += (2 * Math.PI * hz * (1 + 0.35 * q)) / sr; p[i0 + i] += A * Math.sin(ph) * Math.min(1, i / 20) * Math.exp(-4.5 * q) }
    }
    this.pour = g(0.42, room)
    // evening: a steak in a hot pan, and a gas torch
    const Z = C.createBuffer(1, sr * 5, sr), z = Z.getChannelData(0), q = rng(31)
    let lo = 0, env = 0.5
    for (let i = 0; i < z.length; i++) { if (i % 256 === 0) env += (0.35 + 0.65 * q() - env) * 0.25; const n = q() * 2 - 1; lo += (n - lo) * 0.35; z[i] = (n - lo) * 0.11 * env }
    for (let k = 0; k < 420; k++) { const i0 = Math.floor(q() * (z.length - 1200)), A = 0.05 + 0.5 * q() ** 5, hz = 1400 + 4200 * q(), T = 60 + 500 * q(); for (let i = 0; i < 1200; i++) z[i0 + i] += A * Math.exp(-i / T) * Math.sin((2 * Math.PI * hz * i) / sr) * (0.4 + 0.6 * q()) }
    this.sizzle = g(0, room)
    { const s = C.createBufferSource(); s.buffer = Z; s.loop = true; s.connect(this.sizzle); s.start() }
    this.torch = g(0, room)
    { const am = g(1, f('bandpass', 760, 0.45, this.torch)); loop(am); loop(g(0.35, f('highpass', 2600, 0.5, this.torch))); loop(g(0.35, am.gain), 0.02) }
    // the yard: open air, a little wind, gravel under boots, and his voice, lowered the way television did it for witnesses
    const yard = (this.yard = g(0, mic))
    this.wind = g(0.05, f('lowpass', 420, 0.4, yard))
    loop(this.wind, 0.6)
    loop(g(0.006, f('bandpass', 3200, 0.5, yard)))
    this.pan = C.createStereoPanner()
    this.pan.connect(yard)
    this.say = g(0, f('peaking', 1800, 0.7, this.pan))
    this.noise = nb
    this.C = C
    this.last = null
    this.steps = 0
  }
  clink(when, hz, v) {
    const C = this.C
    for (const [m, a, t] of [[1, 1, 0.16], [2.76, 0.5, 0.09], [5.4, 0.3, 0.05]]) { const o = C.createOscillator(), e = this.g(0, this.room); o.frequency.value = hz * m; e.gain.setValueAtTime(0, when); e.gain.linearRampToValueAtTime(v * a, when + 0.002); e.gain.exponentialRampToValueAtTime(1e-4, when + t); o.connect(e); o.start(when); o.stop(when + t + 0.02) }
  }
  boot(when, v) {
    const C = this.C, s = C.createBufferSource(), e = this.g(0, this.pan), b = C.createBiquadFilter()
    b.type = 'bandpass'; b.frequency.value = 1700 + 900 * Math.random(); b.Q.value = 0.6
    s.buffer = this.noise
    s.connect(b); b.connect(e)
    e.gain.setValueAtTime(0, when)
    for (let i = 0, t = 0; i < 7; i++) { t += 0.012 + 0.03 * Math.random(); e.gain.linearRampToValueAtTime(v * (0.4 + Math.random()) * Math.exp(-i * 0.35), when + t); e.gain.linearRampToValueAtTime(v * 0.08, when + t + 0.012) }
    e.gain.linearRampToValueAtTime(0, when + 0.34)
    s.start(when, Math.random() * 3); s.stop(when + 0.36)
  }
  async voice(bytes) { try { this.words = await this.C.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); this.lastC = -9 } catch (e) { console.warn('no voice', e) } }
  update(sim, device, on) {
    const C = this.C, now = C.currentTime, to = (p, v, k = 0.05) => p.setTargetAtTime(v, now, k), day = sim.name === 'day', out = sim.out, c = sim.c
    to(this.out.gain, on ? 0.76 : 0, 0.08)
    to(this.taped.gain, device === 'none' ? 0 : 1)
    to(this.direct.gain, device === 'none' ? 1 : 0)
    to(this.film.gain, device === 'film' ? 0.05 : 0)
    to(this.motor.gain, device === 'tape' ? 0.05 : 0)
    const cut = sim.events.includes('cut') || this.last !== sim.name || Math.abs(c - (this.lastC ?? c)) > 0.5
    sim.events.length = 0
    this.last = sim.name
    this.lastC = c
    if (cut) {
      try { this.src?.stop() } catch {}
      this.src = null
      if (out && this.words) {
        const s = (this.src = C.createBufferSource())
        s.buffer = this.words
        s.connect(this.say)
        if (c < this.words.duration) s.start(now, Math.max(0, c))
      }
      if (day) {
        const s = (this.src = C.createBufferSource()), at = 0.9
        s.buffer = this.pourB
        s.connect(this.pour)
        if (c < at) s.start(now + at - c); else s.start(now, Math.min(7, c - at))
        for (const [t, hz, v] of [[0.35, 2100, 0.012], [0.62, 2850, 0.008], [8.4, 1900, 0.014], [8.75, 2500, 0.01]]) if (t > c) this.clink(now + t - c, hz, v)
      }
    }
    to(this.room.gain, out ? 0 : 1)
    to(this.yard.gain, out ? 1 : 0)
    if (out) {
      const w = sim.who, dx = w.at[0] - sim.eye[0], dz = w.at[1] - sim.eye[2], r = Math.hypot(dx, dz), a = Math.atan2(dx, -dz) - sim.yaw
      to(this.say.gain, clampv(2.4 / Math.max(0.8, r), 0.3, 2.2) * 0.9)
      to(this.pan.pan, 0.5 * Math.sin(a))
      to(this.wind.gain, 0.007 + 0.006 * (Math.sin(sim.t * 0.37) + Math.sin(sim.t * 0.91 + 2)), 0.3)
      if (w.steps < this.steps) this.steps = w.steps
      if (w.steps > this.steps) { this.steps = w.steps; if (on) this.boot(now + 0.01, 0.16 / Math.max(1, r * 0.6)) }
    }
    to(this.sizzle.gain, day || out ? 0 : 0.3)
    to(this.torch.gain, day || out ? 0 : 0.6 * (0.10 + 0.05 * Math.sin(c * 1.7) + (c > 1.4 && c < 6.2 ? 0.09 : 0) + (c > 7.4 ? 0.07 : 0)), 0.12)
    const mv = Math.abs(sim.vy || 0) + Math.abs(sim.vp || 0) + 0.6 * (Math.abs(sim.mx || 0) + Math.abs(sim.mz || 0)) * (sim.auto ? 0 : 1)
    to(this.hands.gain, Math.min(0.2, 0.008 + 0.14 * mv))
    const dz = Math.abs(Math.log((sim.zoom || 45) / (this.lastZ || sim.zoom || 45))) * 60
    this.lastZ = sim.zoom
    to(this.servo.gain, dz > 0.05 ? 0.004 : 0, 0.04)
  }
}
