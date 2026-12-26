// The scenes the tape plays by itself when somebody films it for a trailer: window.attract.clips are their names, and play(name) starts one
// from its beginning and says when it is over. Each is one take. (Left alone, the page simply films and asks by itself: sim.js.)
const CLIPS = {
  interview: { time: 'day', who: 'man', ask: 'what', shot: 0 },
  engine: { time: 'day', who: 'man', ask: 'who', shot: 1 },
  walk: { time: 'day', who: 'man', ask: 'where', shot: 4 },
  ellen: { time: 'day', who: 'woman', ask: 'you', shot: 1 },
  hat: { time: 'day', who: 'woman', ask: 'believe', shot: 5 },
  night: { time: 'night', who: 'man', ask: 'time', shot: 1 },
  start: { time: 'night', who: 'man', ask: 'wait', shot: 2 },
  film: { time: 'day', who: 'man', ask: 'strange', shot: 5, cam: 'film' },
  made: { time: 'day', who: 'man', ask: 'tell', shot: 0, cam: 'none', made: [1.2, 3.4, 6.6] },
}
export const NAMES = Object.keys(CLIPS)

export class Attract {
  // quiet: puts away whatever is open
  constructor(D, quiet) {
    Object.assign(this, { D, quiet, clip: null, done: null, after: 0 })
  }
  get on() {
    return !!this.clip
  }
  play(name) {
    const c = CLIPS[name],
      { sim, rec } = this.D
    if (!c) return Promise.reject(new Error(`no scene called ${name}; there are ${NAMES.join(', ')}`))
    this.finish()
    this.was = { device: rec.device, shown: sim.shown, light: sim.light }
    this.quiet()
    this.clip = c
    this.t = 0
    rec.use(c.cam || 'tape')
    sim.light = 1
    sim.shown = 0
    sim.cut(c.time, c.who, c.shot)
    sim.hand(false)
    sim.shotT = 0
    this.asked = false
    return new Promise((ok) => (this.done = ok))
  }
  step(dt) {
    const c = this.clip,
      { sim } = this.D
    if (!c) return
    this.t += dt
    sim.talk.rest = 0 // no other question comes up by itself
    if (!this.asked && this.t > 0.5) {
      this.asked = true
      sim.talk.ask(c.ask)
    }
    if (c.made) sim.shown = this.t > c.made[2] ? 0 : this.t > c.made[1] ? 2 : this.t > c.made[0] ? 1 : 0
    if (this.asked && !sim.talk.busy && this.t > 2 && (this.after += dt) > 0.8) this.finish()
  }
  // it is over. Says whether there was anything to end
  finish() {
    if (!this.clip) return false
    const { sim, rec } = this.D
    this.clip = null
    this.after = 0
    rec.use(this.was.device)
    sim.shown = this.was.shown
    sim.light = this.was.light
    this.done?.()
    this.done = null
    return true
  }
  stop() {
    return this.finish()
  }
}
