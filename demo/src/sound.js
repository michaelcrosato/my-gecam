// All sounds are made here, but for the voices. They go through a small microphone with a pumping level, little bass, little treble and
// hiss, as on the tape; with no camera in between one hears them as they are.
const clampv = (x, a, b) => Math.min(b, Math.max(a, x))
const rng = (s) => () => {
  s = (s * 1664525 + 1013904223) >>> 0
  return s / 4294967296
}

export class Sound {
  // book: every spoken line's place in the sound file and how long it lasts
  constructor(book, C = new AudioContext()) {
    this.c = this.C = C
    this.book = book
    const sr = C.sampleRate,
      g = (this.g = (v, to) => {
        const n = C.createGain()
        n.gain.value = v
        if (to) n.connect(to)
        return n
      }),
      f = (type, hz, q, to) => {
        const n = C.createBiquadFilter()
        n.type = type
        n.frequency.value = hz
        n.Q.value = q
        if (to) n.connect(to)
        return n
      },
      nb = (this.noise = C.createBuffer(1, sr * 4, sr)),
      nd = nb.getChannelData(0),
      loop = (to, rate = 1, buffer = nb) => {
        const s = C.createBufferSource()
        s.buffer = buffer
        s.loop = true
        s.playbackRate.value = rate
        s.connect(to)
        s.start(0, buffer === nb ? Math.random() * 3 : 0)
        return s
      }
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    this.out = g(0, C.destination)
    const lim = C.createDynamicsCompressor()
    lim.threshold.value = -5
    lim.knee.value = 3
    lim.ratio.value = 14
    lim.attack.value = 0.002
    lim.release.value = 0.12
    lim.connect(this.out)
    // what the microphone hears, on tape or straight
    const taped = (this.taped = g(1, lim)),
      direct = (this.direct = g(0, lim)),
      wow = C.createDelay(0.05),
      lfo = C.createOscillator()
    wow.delayTime.value = 0.006
    lfo.frequency.value = 0.7
    lfo.connect(g(0.00022, wow.delayTime))
    lfo.start()
    wow.connect(f('lowpass', 7400, 0.6, f('lowpass', 6800, 0.6, taped)))
    const clip = C.createWaveShaper(),
      a = new Float32Array(1025)
    for (let i = 0; i <= 1024; i++) a[i] = Math.tanh((i / 512 - 1) * 1.5)
    clip.curve = a
    clip.oversample = '2x'
    clip.connect(wow)
    const agc = C.createDynamicsCompressor()
    agc.threshold.value = -30
    agc.knee.value = 8
    agc.ratio.value = 5
    agc.attack.value = 0.005
    agc.release.value = 0.9
    agc.connect(g(2.2, clip))
    const pres = f('peaking', 2600, 0.8, agc)
    pres.gain.value = 5
    const mic = g(1)
    mic.connect(f('highpass', 170, 0.7, pres))
    mic.connect(g(0.7, direct))
    loop(g(0.008, f('highpass', 2600, 0.5, taped))) // hiss
    this.motor = g(0.006, f('bandpass', 620, 5, taped)) // the tape drum, heard through the camera's own body
    loop(this.motor)
    this.film = g(0, taped)
    {
      const am = g(0.5, f('bandpass', 1500, 1.4, this.film)),
        o = C.createOscillator()
      o.type = 'square'
      o.frequency.value = 24
      o.connect(g(0.5, am.gain))
      o.start()
      loop(am)
    }
    // hands on the camera, your own feet, and the zoom motor
    this.hands = g(0, f('lowpass', 260, 0.8, mic))
    loop(this.hands, 0.5)
    this.near = g(1, mic)
    this.servo = g(0, f('bandpass', 1150, 3, mic))
    {
      const o = C.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = 187
      o.connect(this.servo)
      o.start()
    }
    // the yard: open air, a little wind, gravel under boots
    this.wind = g(0.01, f('lowpass', 420, 0.4, mic))
    loop(this.wind, 0.6)
    loop(g(0.006, f('bandpass', 3200, 0.5, mic)))
    this.pan = C.createStereoPanner()
    this.pan.connect(mic)
    this.say = g(0, f('peaking', 1800, 0.7, this.pan))
    // whoever asks stands beside the camera: close to the microphone, and behind it
    this.ask = g(0.85, f('highshelf', 3500, 0.7, mic))
    // crickets, for the night
    {
      const B = C.createBuffer(1, sr * 5, sr),
        d = B.getChannelData(0),
        r = rng(5)
      for (const [hz, every, vol, at0] of [[4350, 0.62, 0.6, 0], [4720, 0.81, 0.35, 0.2], [4080, 0.47, 0.2, 0.1]])
        for (let at = at0; at < 4.8; at += every * (0.94 + 0.12 * r()))
          for (let k = 0; k < 3; k++) {
            const i0 = Math.floor((at + k * 0.034) * sr),
              n = Math.floor(0.021 * sr)
            for (let i = 0; i < n && i0 + i < d.length; i++) d[i0 + i] += vol * Math.sin((2 * Math.PI * hz * i) / sr) * Math.sin((Math.PI * i) / n) ** 2
          }
      this.crickets = g(0, mic)
      loop(this.crickets, 1, B)
    }
    // the engine: sixteen cylinders, no two of them alike, fire 84 times a second. Played slowly it is the same engine being turned over.
    {
      const fires = 84,
        n = Math.round((sr * 48) / fires),
        B = C.createBuffer(1, n, sr),
        d = B.getChannelData(0),
        r = rng(16),
        cyl = Array.from({ length: 16 }, () => 0.55 + 0.75 * r())
      for (let k = 0; k < 48; k++) {
        const i0 = Math.floor((k * sr) / fires),
          A = cyl[k % 16] * (0.9 + 0.2 * r()),
          hz = 74 + 34 * r()
        for (let i = 0, lo = 0; i < sr * 0.055; i++) {
          const s = i / sr
          lo += (r() * 2 - 1 - lo) * 0.2
          d[(i0 + i) % n] += A * (Math.sin(2 * Math.PI * hz * s) * Math.exp(-s * 55) + 0.9 * lo * Math.exp(-s * 95))
        }
      }
      this.engineP = C.createStereoPanner()
      this.engineP.connect(mic)
      this.engine = g(0, f('lowpass', 900, 0.5, this.engineP))
      this.turns = loop(this.engine, 0.1, B)
    }
    this.steps = 0
    this.stride = 0
    this.on = null
  }
  boot(when, v, to) {
    const C = this.C,
      s = C.createBufferSource(),
      e = this.g(0, to),
      b = C.createBiquadFilter()
    b.type = 'bandpass'
    b.frequency.value = 1700 + 900 * Math.random()
    b.Q.value = 0.6
    s.buffer = this.noise
    s.connect(b)
    b.connect(e)
    e.gain.setValueAtTime(0, when)
    for (let i = 0, t = 0; i < 7; i++) {
      t += 0.012 + 0.03 * Math.random()
      e.gain.linearRampToValueAtTime(v * (0.4 + Math.random()) * Math.exp(-i * 0.35), when + t)
      e.gain.linearRampToValueAtTime(v * 0.08, when + t + 0.012)
    }
    e.gain.linearRampToValueAtTime(0, when + 0.34)
    s.start(when, Math.random() * 3)
    s.stop(when + 0.36)
  }
  // a switch on the camera
  click(v = 0.3) {
    const C = this.C,
      now = C.currentTime
    for (const [at, k] of [[0, 1], [0.034, 0.6]]) {
      const s = C.createBufferSource(),
        e = this.g(0, this.near)
      s.buffer = this.noise
      s.connect(e)
      e.gain.setValueAtTime(v * k, now + at)
      e.gain.exponentialRampToValueAtTime(1e-4, now + at + 0.022)
      s.start(now + at, Math.random() * 3)
      s.stop(now + at + 0.03)
    }
  }
  // A DualSense has a loudspeaker of its own, and what you ask then comes out of the thing in your hands.
  async palm(ds) {
    if (!!(ds?.connected && ds.speaker) === !!this.held) return
    this.held = !this.held
    this.own?.disconnect()
    this.own = null
    if (!this.held) return
    try {
      const to = await ds.openSpeaker(this.C)
      if (to && this.held) this.own = this.g(0, to)
    } catch {
      /* then it comes from where everything comes from */
    }
  }
  async voice(bytes) {
    try {
      this.words = await this.C.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    } catch (e) {
      console.warn('no voices', e)
    }
  }
  speak(line, at) {
    try {
      this.src?.stop()
    } catch {
      /* it has ended by itself */
    }
    this.src = null
    this.on = line
    if (!line || !this.words) return
    const [from, long] = this.book[line],
      s = (this.src = this.C.createBufferSource())
    s.buffer = this.words
    s.connect(line[0] === 'q' ? this.ask : this.say)
    if (line[0] === 'q' && this.own) s.connect(this.own)
    if (at < long) s.start(this.C.currentTime, from + at, long - at)
  }
  // loud: everything's volume, 0 to 1
  // ds: the DualSense in your hands, if there is one
  update(sim, device, loud, ds) {
    const C = this.C,
      now = C.currentTime,
      to = (p, v, k = 0.05) => p.setTargetAtTime(v, now, k),
      { talk, who } = sim,
      night = sim.time === 'night'
    to(this.out.gain, 0.8 * loud, 0.06)
    this.palm(ds)
    if (this.own) to(this.own.gain, 0.6 * loud)
    to(this.ask.gain, this.own ? 0.4 : 0.85)
    to(this.taped.gain, device === 'none' ? 0 : 1)
    to(this.direct.gain, device === 'none' ? 1 : 0)
    to(this.film.gain, device === 'film' ? 0.05 : 0)
    to(this.motor.gain, device === 'tape' ? 0.05 : 0)
    for (const e of sim.events) {
      if (e === 'click') this.click()
      if (e === 'cut') this.click(0.16)
    }
    sim.events.length = 0
    if (talk.line !== this.on || (talk.line && this.words && !this.src)) this.speak(talk.line, talk.t)
    const dx = who.at[0] - sim.eye[0],
      dz = who.at[1] - sim.eye[2],
      r = Math.hypot(dx, dz),
      a = Math.atan2(dx, -dz) - sim.yaw
    to(this.say.gain, clampv(2.4 / Math.max(0.8, r), 0.3, 2.2) * 0.9)
    to(this.pan.pan, 0.5 * Math.sin(a))
    to(this.wind.gain, (night ? 0.6 : 1) * (0.007 + 0.006 * (Math.sin(sim.t * 0.37) + Math.sin(sim.t * 0.91 + 2))), 0.3)
    to(this.crickets.gain, night ? 0.028 * (1 - 0.92 * sim.engine) : 0, 0.4)
    // the engine turns over, catches, and runs up
    const e = sim.engineTo && sim.engineT < 2.5 ? 0.5 + 0.5 * Math.sin(sim.engineT * 9.5) : 0,
      runs = sim.engine
    to(this.engine.gain, night || runs > 0.01 ? 0.5 * runs + 0.26 * e : 0, 0.05)
    to(this.turns.playbackRate, runs > 0.02 ? 0.3 + 0.7 * runs : 0.1 + 0.07 * e, 0.12)
    to(this.engineP.pan, clampv(Math.sin(Math.atan2(4 - sim.eye[0], sim.eye[2] + 2) - sim.yaw), -1, 1) * 0.7)
    if (who.steps < this.steps) this.steps = who.steps
    if (who.steps > this.steps) {
      this.steps = who.steps
      this.boot(now + 0.01, 0.16 / Math.max(1, r * 0.6), this.pan)
    }
    const stride = Math.floor(sim.strides || 0)
    if (stride > this.stride) this.boot(now + 0.01, 0.11, this.near)
    this.stride = stride
    const mv = Math.abs(sim.vy || 0) + Math.abs(sim.vp || 0)
    to(this.hands.gain, Math.min(0.2, 0.008 + 0.14 * mv))
    to(this.servo.gain, Math.min(1, Math.abs(sim.vz || 0) * 2.4) * (sim.zoom > 13.2 && sim.zoom < 44.8 ? 0.004 : 0), 0.03)
  }
}
