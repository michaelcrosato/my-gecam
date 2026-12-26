// The interview. Every question is something you can ask, and what follows is a list: a line that is said (its name), or something that
// happens. `cut` are not questions: they take you to another hour, or to somebody else.
export const ASK = {
  what: ['a_what1', 'a_what2'],
  strange: ['a_strange'],
  who: ['a_who'],
  tell: ['a_tell1', 'a_tell2'],
  where: ['a_where1', { walk: [-1.75, 0.2] }, 'a_where2'],
  still: ['a_still'],
  dark: [{ cut: ['night', 'man'] }],
  time: ['a_time'],
  afraid: ['a_afraid'],
  wait: ['a_wait1', { hold: 1.1 }, { engine: 1 }, { hold: 3.6 }, 'a_wait2', { hold: 4.5 }],
  how: ['a_how', { shrug: 1 }, { hold: 1.4 }, { engine: 0 }],
  other: [{ cut: ['day', 'woman'] }],
  you: ['w_you'],
  drove: ['w_drove'],
  like: ['w_like'],
  quarter: ['w_quarter'],
  believe: ['w_believe', { shrug: 1 }],
  back: [{ cut: ['day', 'man'] }],
}
// what there is to ask, and whom
export const LIST = {
  man: { day: ['what', 'strange', 'who', 'tell', 'where', 'still', 'dark'], night: ['time', 'afraid', 'wait', 'how', 'other'] },
  woman: { day: ['you', 'drove', 'like', 'quarter', 'believe', 'back'], night: ['you', 'drove', 'like', 'quarter', 'believe', 'back'] },
}
const PAUSE = { q: 0.45, a: 0.4 }

export class Talk {
  // words: every line's place in the sound file, how long it lasts, and how far it opens a mouth, thirty times a second
  constructor(words, on) {
    Object.assign(this, { words, on })
    this.asked = new Set()
    this.reset('man', 'day')
  }
  reset(who, time) {
    Object.assign(this, { who, time, plan: [], line: null, t: 0, wait: 1.2, rest: 0 })
    this.list = LIST[who][time]
    this.at = Math.max(0, this.list.findIndex((q) => !this.asked.has(q)))
  }
  get busy() {
    return this.plan.length > 0 || !!this.line
  }
  get offer() {
    return this.list[this.at]
  }
  another(by = 1) {
    this.at = (this.at + by + this.list.length) % this.list.length
  }
  ask(id = this.offer) {
    if (this.busy) return false
    const cut = ASK[id][0].cut
    this.asked.add(id)
    this.plan = [...(cut ? [] : ['q_' + id]), ...ASK[id]]
    this.wait = 0
    this.now = id
    // the next one that has not been asked yet; when all have, simply the next one
    const n = this.list.length,
      i = this.list.indexOf(id),
      later = Array.from({ length: n }, (_, k) => this.list[(i + 1 + k) % n])
    this.at = this.list.indexOf(later.find((q) => !this.asked.has(q)) ?? later[0])
    return true
  }
  hush() {
    this.plan = []
    this.line = null
    this.wait = 0
  }
  step(dt) {
    this.rest = this.busy ? 0 : this.rest + dt
    if (this.line) {
      this.t += dt
      if (this.t < this.words[this.line][1]) return
      this.wait = PAUSE[this.line[0]] ?? PAUSE.a
      this.line = null
    }
    if (!this.plan.length) return
    if (this.on.walking()) return
    if ((this.wait -= dt) > 0) return
    const next = this.plan.shift()
    if (typeof next === 'string') {
      this.line = next
      this.t = 0
      this.on.said(next)
    } else if (next.hold) this.wait = next.hold
    else this.on.does(next)
  }
  // how far the mouth of whoever is being filmed is open: -1 when it isn't theirs that is talking
  get voice() {
    if (!this.line || this.line[0] === 'q') return -1
    const e = this.words[this.line][2],
      f = this.t * 30,
      i = Math.floor(f),
      v = (k) => (e.charCodeAt(Math.min(e.length - 1, Math.max(0, k))) - 48) / 9
    return v(i) + (v(i + 1) - v(i)) * (f - i)
  }
}
