import { t, lang, languages, free, nameOf, speak } from './lang.js'

// The camcorder's own menu, written on the picture. Every row is { id, label, value, turns, dim, turn(by), press() }.
const BARS = 7
const bars = (n) => '▮'.repeat(n) + '▯'.repeat(BARS - n)
const cycle = (list, now, by) => list[(list.indexOf(now) + by + list.length) % list.length]

export class Menu {
  constructor(on) {
    this.on = on
    this.page = null // 'main' or 'set' while it is open
    this.at = { main: 0, set: 0 }
  }
  get open() {
    return !!this.page
  }
  rows() {
    const { on } = this,
      { sim: s, rec } = on.D,
      { set } = on,
      yes = (v) => t(v ? 'on' : 'off'),
      step = (k, by) => {
        set[k] = Math.min(BARS, Math.max(k === 'speed' ? 1 : 0, set[k] + by))
        on.apply()
      },
      flip = (k) => {
        set[k] = !set[k]
        on.apply()
      }
    if (this.page === 'main')
      return [
        { id: 'film', label: t('menu.film'), press: () => this.shut() },
        { id: 'who', label: t('menu.who'), value: t('who.' + s.name), turns: true, turn: () => on.person() },
        { id: 'time', label: t('menu.time'), value: t('time.' + s.time), turns: true, turn: () => on.time() },
        { id: 'light', label: t('menu.light'), value: yes(s.time === 'night' && s.light), turns: s.time === 'night', dim: s.time !== 'night', turn: () => on.light() },
        { id: 'face', label: t('menu.face'), value: t(s.mask ? 'face.hidden' : 'face.shown'), turns: true, turn: () => on.face() },
        { id: 'cam', label: t('menu.cam'), value: t('cam.' + rec.device), turns: true, turn: (by) => on.cam(cycle(['tape', 'film', 'none'], rec.device, by)) },
        { id: 'made', label: t('menu.made'), value: t(['off', 'made.who', 'made.all'][s.shown]), turns: true, turn: (by) => on.made(by) },
        { id: 'set', label: t('menu.set'), press: () => this.show('set') },
        { id: 'keys', label: t('menu.keys'), press: () => on.read('keys') },
        { id: 'about', label: t('menu.about'), press: () => on.read('about') },
      ]
    return [
      { id: 'sound', label: t('set.sound'), value: bars(set.sound), turns: true, turn: (by) => step('sound', by) },
      { id: 'words', label: t('set.words'), value: yes(set.words), turns: true, turn: () => flip('words') },
      { id: 'shake', label: t('set.shake'), value: bars(set.shake), turns: true, turn: (by) => step('shake', by) },
      { id: 'speed', label: t('set.speed'), value: bars(set.speed), turns: true, turn: (by) => step('speed', by) },
      { id: 'flip', label: t('set.flip'), value: t(set.flip ? 'flip.on' : 'flip.off'), turns: true, turn: () => flip('flip') },
      { id: 'follow', label: t('set.follow'), value: yes(set.follow), turns: true, turn: () => flip('follow') },
      ...(on.tiltable() ? [{ id: 'tilt', label: t('set.tilt'), value: yes(on.tilts()), turns: true, turn: () => on.tilt() }] : []),
      { id: 'buzz', label: t('set.buzz'), value: yes(set.buzz), turns: true, turn: () => flip('buzz') },
      {
        id: 'brand',
        label: t('set.brand'),
        value: t('brand.' + set.brand),
        turns: true,
        turn: (by) => {
          set.brand = cycle(['auto', 'ps', 'xbox'], set.brand, by)
          on.apply()
        },
      },
      ...(free && languages.length > 1
        ? [
            {
              id: 'lang',
              label: t('set.lang'),
              value: nameOf(lang),
              turns: true,
              turn: (by) => {
                speak(cycle(languages, lang, by))
                on.words()
              },
            },
          ]
        : []),
      ...(document.fullscreenEnabled ? [{ id: 'full', label: t('set.full'), value: yes(!!document.fullscreenElement), turns: true, turn: () => on.full() }] : []),
      { id: 'back', label: t('set.back'), press: () => this.show('main') },
    ]
  }
  show(page) {
    if (page === 'set' && this.page === 'main') this.at.set = 0
    this.page = page
    this.on.click()
  }
  shut() {
    if (!this.page) return
    this.page = null
    this.at.main = 0
    this.on.shut()
  }
  back() {
    this.page === 'set' ? this.show('main') : this.shut()
  }
  go(x, y) {
    if (x) return this.turn(x)
    const n = this.rows().length
    this.at[this.page] = (this.at[this.page] + y + n) % n
    this.on.tick()
  }
  pick(id) {
    const i = this.rows().findIndex((r) => r.id === id)
    if (i < 0 || i === this.at[this.page]) return
    this.at[this.page] = i
    this.on.tick()
  }
  turn(by) {
    const r = this.rows()[this.at[this.page]]
    if (!r?.turn || r.dim) return
    r.turn(by)
    this.on.tick()
  }
  press() {
    const r = this.rows()[this.at[this.page]]
    if (r.press) r.press()
    else if (!r.dim) {
      // a scale that is full begins again
      const full = /^▮+$/.test(r.value || '')
      r.turn(full ? -BARS : 1)
      this.on.tick()
    }
  }
  // what the deck needs to draw it
  get look() {
    return { rows: this.rows().map(({ id, label, value, turns, dim }) => ({ id, label, value, turns, dim })), at: this.at[this.page] }
  }
}
