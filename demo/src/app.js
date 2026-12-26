import { start } from './main.js'
import { Sound } from './sound.js'
import { Hands } from './input.js'
import { Menu } from './menu.js'
import { WAIT } from './sim.js'
import { NAMES, Attract } from './attract.js'
import { t, lang, dir, fillPage } from './lang.js'
import { plain } from './osd.js'

const $ = (s) => document.querySelector(s),
  q = new URLSearchParams(location.hash.slice(1)),
  bare = new URLSearchParams(location.search).has('noui'), // nothing on the picture but what the camcorder has recorded
  coarse = matchMedia('(pointer: coarse)').matches,
  hub = () => globalThis.AIHubSettings // the volumes of 52in1, when the page is open there
const LEVELS = [1, 2, 3, 4, 6, 8, 12, 16] // exposures per picture
let D,
  hands,
  menu,
  demo,
  snd = null,
  words = null, // the voices, until there is a Sound to play them
  last = 0,
  acc = 0,
  shown = 0,
  since = 0,
  info = false,
  paper = null, // what is held in front of the camera to read
  gpu = 0,
  busy = false,
  late = 0,
  seen = 0,
  ceiling = 17,
  retry = 0,
  took = -1e9, // when somebody last took the camera
  free = true, // nobody has the camera
  played = false
const say = (h, p) => {
  const a = document.createElement('h1'),
    b = document.createElement('p')
  a.textContent = h
  b.textContent = p
  a.dir = b.dir = dir
  $('#msg').replaceChildren(a, b)
  $('#msg').hidden = false
  $('#load').hidden = true
}

// ---------------------------------------------------------------- what one has set
const PLACE = 'interview-tape.settings',
  set = { sound: 6, words: true, shake: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 5, speed: 4, flip: false, follow: coarse, tilt: '', buzz: true, brand: 'auto' }
try {
  const o = JSON.parse(localStorage.getItem(PLACE)) || {}
  for (const k in set) if (typeof o[k] === typeof set[k]) set[k] = o[k]
} catch {
  /* nothing is kept here: then these are the settings */
}
const keep = () => {
    try {
      localStorage.setItem(PLACE, JSON.stringify(set))
    } catch {
      /* as above */
    }
  },
  apply = () => {
    D.sim.calm = set.shake / 5
    D.sim.follow = set.follow
    keep()
  }

// a DualSense that 52in1 lets us feel the turns of; unless one has said otherwise, it aims if 52in1's own setting says so
const sensor = () => hub()?.dualsense,
  tiltable = () => !!(sensor()?.connected && sensor().motion),
  tilts = () => tiltable() && (set.tilt ? set.tilt === 'on' : !!sensor().aim)

const mode = () => (paper ? 'paper' : menu?.open ? 'menu' : 'film')

// ---------------------------------------------------------------- sound
// Browsers want to be touched before they make a sound, so the first key, button or finger switches it on.
const voice = () => {
  if (snd?.c.state === 'running') return
  if (!snd) {
    try {
      snd = new Sound(window.BOOK)
      if (words) snd.voice(words)
    } catch {
      return
    }
  }
  if (snd.c.state === 'suspended' && !document.hidden) snd.c.resume().catch(() => {})
}
const loud = () => (set.sound / 7) ** 1.3 * (hub()?.effects ?? 1)

// ---------------------------------------------------------------- the window
const full = () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}
// a screen that goes dark because nobody has touched it for a while is no way to end an interview
let lock = null
const awake = async () => {
  if (lock || document.hidden || !navigator.wakeLock) return
  try {
    lock = await navigator.wakeLock.request('screen')
    lock.addEventListener('release', () => (lock = null))
  } catch {
    lock = null
  }
}

// ---------------------------------------------------------------- what one can do
const click = () => D.sim.events.push('click')
const take = () => {
  if (demo.stop()) return false // whatever ends the demo does nothing else
  D.sim.hand(true)
  D.sim.idle = 0
  mine()
  return true
}
// it has just changed hands, by a button or simply because somebody walked off with it
const mine = () => {
  if (D.sim.auto === free) return
  free = D.sim.auto
  if (free) return
  took = performance.now()
  if (!played) {
    played = true
    dispatchEvent(new Event('52in1:playing'))
  }
}
const does = {
  ask: () => take() && D.sim.talk.ask(),
  other: (by) => take() && !D.sim.talk.busy && D.sim.talk.another(by),
  light: () => {
    if (!take()) return
    const s = D.sim
    if (s.time === 'day') return
    s.light = s.light ? 0 : 1
    click()
    hands.rumble(0.35, 0, 30)
  },
  face: () => {
    if (!take()) return
    D.sim.mask = !D.sim.mask
    click()
  },
  cam: (d) => {
    if (!take()) return
    D.rec.use(d || { tape: 'film', film: 'none', none: 'tape' }[D.rec.device])
    D.sim.jolt = Math.max(D.sim.jolt, 0.5)
    acc = seen = late = 0
    click()
  },
  time: () => take() && D.sim.cut(D.sim.time === 'day' ? 'night' : 'day'),
  person: () => take() && D.sim.cut(D.sim.time, D.sim.name === 'man' ? 'woman' : 'man'),
  made: (by = 1) => {
    if (!take()) return
    D.sim.shown = (D.sim.shown + by + 3) % 3
    click()
  },
  mute: () => {
    if (set.sound) set.was = set.sound
    set.sound = set.sound ? 0 : set.was || 6
    apply()
  },
}

// ---------------------------------------------------------------- something to read
const tag = (name, text, cls) => {
  const e = document.createElement(name)
  if (text !== undefined) e.textContent = text
  if (cls) e.className = cls
  return e
}
const ROWS = {
  pad: [['walk'], ['aim'], ['near far', 'zoom'], ['ask'], ['other'], ['face'], ['time'], ['cam'], ['light'], ['made'], ['low high', 'high'], ['frame'], ['menu']],
  keys: [['walk'], ['aim'], ['zoom'], ['ask'], ['other'], ['face'], ['time'], ['cam'], ['light'], ['made'], ['low high', 'high'], ['frame'], ['menu'], ['mute'], ['info']],
  touch: [],
}
const manual = () => {
  $('#rows').replaceChildren(
    ...ROWS[hands.last].map(([a, id = a]) => {
      const li = tag('li'),
        k = tag('span')
      k.dir = 'ltr' // W A S D, whichever way one reads
      for (const x of a.split(' ')) for (const s of hands.label(x).split(' ')) k.append(tag('kbd', s), ' ')
      li.append(k, tag('span', t('do.' + id)))
      return li
    }),
  )
  $('#notes').replaceChildren(...[...(hands.last === 'touch' ? ['touch.walk', 'touch.aim', 'touch.zoom', 'touch.ask'] : []), ...(tiltable() ? ['tilt'] : []), 'self'].map((id) => tag('p', t('do.' + id))))
  for (const b of document.querySelectorAll('.paper [data-key]')) {
    b.querySelector('kbd')?.remove()
    if (hands.last !== 'touch') b.append(tag('kbd', hands.label(b.dataset.key)))
  }
}
function read(what) {
  if (paper) $('#' + paper).hidden = true
  paper = what
  hands.clear()
  if (!what) return
  hands.free()
  manual()
  const e = $('#' + what)
  e.hidden = false
  e.scrollTop = 0
  e.querySelector('.first').focus({ preventScroll: true })
}
const translate = () => {
  for (const e of document.querySelectorAll('.paper')) e.dir = dir
  fillPage()
  if (hands) manual()
}

// ---------------------------------------------------------------- what is written on the picture
const caption = () => {
  const { talk } = D.sim
  if (!set.words || !talk.line) return null
  const id = talk.line,
    ask = id[0] === 'q',
    text = t(ask ? 'ask.' + id.slice(2) : 'say.' + id),
    long = D.sim.talk.words[id][1]
  // a long answer comes in pieces, each for as long as its share of the words
  const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text)].map((s) => s.segment) : [text],
    cut = []
  for (const p of parts) {
    if (cut.length && (cut.at(-1) + p).length <= 58) cut[cut.length - 1] += p
    else cut.push(p)
  }
  let at = (talk.t / long) * text.length
  for (const p of cut) {
    if (at < p.length || p === cut.at(-1)) return { text: p.trim(), aside: ask }
    at -= p.length
  }
}
const titles = () => {
  const { sim: s, rec } = D,
    now = performance.now(),
    how = hands.last,
    thumb = (44 * rec.deckT.image.height) / innerHeight
  let what = {}
  if (paper || bare) what = {}
  else if (menu.open) what = { menu: { ...menu.look, title: t('menu'), foot: t(how === 'touch' ? 'foot.touch' : 'foot') } }
  else {
    const lines = [],
      yours = !s.auto && !demo.on,
      fresh = now - took < 9000,
      ask = () => lines.push({ text: t(how === 'touch' ? 'ask.touch' : 'ask.line', { question: t('ask.' + s.talk.offer) }), id: 'ask' })
    if (yours) {
      if (fresh) lines.push(...(how === 'pad' ? ['walk', 'aim', 'zoom.pad'] : how === 'keys' ? ['walk', 'aim', 'zoom.keys'] : ['touch.walk', 'touch.aim', 'touch.zoom']).map((h) => ({ text: t('hint.' + h) })))
      if (!s.talk.busy && !s.who.walking) ask()
      if (fresh && how !== 'touch') {
        if (!s.talk.busy) lines.push({ text: t('hint.other') })
        if (s.time === 'night') lines.push({ text: t('hint.light') })
        lines.push({ text: t('hint.menu') })
      }
    } else if (s.c > 0.6 || s.take > 1 || demo.on) {
      if (rec.device === 'tape' && !demo.on && s.take < 2 && s.c < 5.5) lines.push({ text: t('deck.play') + ' ▶', size: 1.15 }, { text: '' })
      lines.push({ text: t('take.' + how), dim: true })
    }
    what = {
      lines,
      caption: caption(),
      pads:
        how === 'touch' && yours
          ? [
              { id: 'menu', text: t('pad.menu'), place: 'top' },
              { id: 'ask', text: t('pad.ask'), place: 'low', on: false },
              ...(s.time === 'night' ? [{ id: 'light', text: t('pad.light'), place: 'low', on: !!s.light }] : []),
            ]
          : [],
    }
  }
  rec.say(what, { lang, dir, thumb })
  // and for those who listen to a screen
  const text = paper ? '' : menu.open ? [menu.look.rows[menu.look.at]].map((r) => r.label + (r.value ? ': ' + r.value : ''))[0] : plain((what.lines || []).map((l) => l.text).join(' '))
  if (text !== titles.was) $('#say').textContent = titles.was = text
}

// takes as many exposures as this graphics card has time for, and no more
function pace(T) {
  const n = D.rec.N,
    i = LEVELS.indexOf(n),
    room = T * 1000
  if (++seen < (gpu > room * 2.5 ? 8 : 50)) return
  if (late > 0.35 && gpu > room * 0.6 && i > 0) {
    ceiling = n
    retry = performance.now() + 30000
    D.rec.use(D.rec.device, LEVELS[Math.max(0, i - (gpu > room * 1.6 ? 2 : 1))])
    seen = late = 0
  } else if (late < 0.04 && gpu < room * 0.38 && i < LEVELS.length - 1 && (LEVELS[i + 1] < ceiling || performance.now() > retry)) {
    D.rec.use(D.rec.device, LEVELS[i + 1])
    seen = 0
  }
}
function picture(now, el) {
  const T = D.rec.device === 'film' ? 1 / 24 : 1 / 60
  acc += el
  if (acc < T * 0.92) return
  let steps = 0
  do {
    hands.read(now)
    if (demo.on && D.sim.busy) demo.stop()
    demo.step(T)
    // reading, or in the menu, nobody is asked anything
    D.sim.asks = mode() === 'film'
    if (mode() !== 'film') D.sim.idle = 0
    D.advance(T)
    mine()
    acc -= T
    steps++
  } while (acc >= T && steps < 5)
  if (acc > T) acc = 0
  late += ((steps > 1 ? 1 : 0) - late) * 0.04
  if (!D.sim.auto && D.sim.idle > WAIT && !D.sim.talk.busy && !hands.touch.size) D.sim.hand(false)
  titles()
  const t0 = performance.now()
  if (!globalThis.BLIND) {
    // (some tests have no use for a picture)
    D.shoot(T)
    D.show()
  }
  shown++
  if (!busy) {
    busy = true
    D.renderer.backend.device.queue.onSubmittedWorkDone().then(() => {
      gpu += (performance.now() - t0 - gpu) * (gpu ? 0.1 : 1)
      busy = false
    })
  }
  hands.feel(now)
  hands.sense(now)
  if (snd?.c.state === 'running') snd.update(D.sim, D.rec.device, loud(), hands.last === 'pad' ? sensor() : null)
  else D.sim.events.length = 0
  pace(T)
}
function loop(now) {
  requestAnimationFrame(loop)
  const el = Math.min(0.25, Math.max(0, (now - last) / 1000))
  last = now
  if (document.hidden) return
  hands.poll(now)
  picture(now, el)
  if (now - since > 1000) {
    const fps = (shown * 1000) / (now - since)
    shown = 0
    since = now
    if (info)
      $('#info').textContent =
        `${fps.toFixed(fps < 10 ? 1 : 0)} pictures a second · ${D.rec.n} exposure${D.rec.n > 1 ? 's' : ''} each, ${D.rec.W} × ${D.rec.H} · ${(D.splats.drawn / 1000).toFixed(0)},000 blobs · ${gpu.toFixed(1)} ms per picture · ${D.gpu}`
  }
}
const bytes = (id) => {
  const e = document.getElementById(id),
    s = e.textContent.trim()
  e.remove()
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const b = atob(s),
    a = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i)
  return a
}

;(async () => {
  translate()
  if (!navigator.gpu) return say(t('msg.webgpu'), t(window.isSecureContext ? 'msg.browser' : 'msg.secure'))
  try {
    await new Promise((r) => setTimeout(r, 30))
    // some browsers have WebGPU and no card to run it on. Asked first, or three.js goes looking for WebGL and trips over that
    if (!(await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))) throw new Error('no-webgpu')
    const data = {}
    for (const k in window.META) data[k] = { meta: window.META[k], bin: bytes('data-' + k) }
    words = bytes('data-voice')
    D = window.D = await start($('#c'), data, window.BOOK, {
      N: +q.get('n') || (coarse ? 3 : 8),
      // how much of the picture a notch or a rounded corner covers
      safe: () => {
        const c = getComputedStyle($('#safe')),
          px = (k) => parseFloat(c[k]) || 0
        return [px('paddingTop') / innerHeight, px('paddingRight') / innerWidth, px('paddingBottom') / innerHeight, px('paddingLeft') / innerWidth]
      },
    })
  } catch (e) {
    if (e.message === 'no-webgpu') return say(t('msg.webgpu'), t('msg.card'))
    console.error(e)
    return say(t('msg.fail'), String(e.message || e))
  }
  const dev = D.renderer.backend.device,
    a = dev.adapterInfo || {}
  D.gpu = [a.vendor, a.architecture, a.description].filter(Boolean).join(' ') || 'unnamed graphics card'
  dev.lost.then((i) => {
    if (i.reason !== 'destroyed') say(t('msg.lost'), t('msg.reload'))
  })
  demo = D.demo = new Attract(D, () => menu.open && menu.shut())
  menu = D.menu = new Menu({
    ...does,
    D,
    set,
    apply,
    full,
    read,
    tiltable,
    tilts,
    tilt: () => {
      set.tilt = tilts() ? 'off' : 'on'
      keep()
    },
    click,
    tick: () => hands.rumble(0.12, 0, 18),
    words: translate,
    shut: () => {
      hands.clear()
      click()
      hands.lock()
      D.sim.idle = 0
    },
  })
  hands = D.hands = new Hands(D, $('#stage'), {
    ...does,
    set,
    menu,
    mode,
    tilts,
    open: () => {
      if (demo.stop()) return
      take()
      hands.free()
      hands.clear()
      menu.show('main')
    },
    button: (id) => ({ menu: () => (hands.clear(), menu.show('main')), ask: does.ask, light: does.light })[id]?.(),
    at: (x, y) => D.rec.deck.at(x, y),
    // is that point of the window on whoever is in the picture?
    him: (x, y) => {
      const s = D.sim,
        ray = D.rec.ray(x, y, s.fov),
        inv = s.pose(0).invert().elements,
        p = s.who.joint(6),
        [vx, vy, vz] = [0, 1, 2].map((r) => inv[r] * p[0] + inv[4 + r] * p[1] + inv[8 + r] * p[2] + inv[12 + r])
      return vz < 0 && Math.abs(ray[0] - vx / -vz) * -vz < 0.42 && Math.abs(ray[1] - vy / -vz) * -vz < 1.15
    },
    closer: () => {
      take()
      D.sim.zoom = D.sim.zoom > 32 ? 24 : 45
    },
    zoom: (k) => take() && D.sim.zoomBy(k),
    speed: () => 2 ** ((set.speed - 4) / 2),
    flip: () => (set.flip ? -1 : 1),
    awake: (touched) => {
      if (!touched) return
      voice()
      awake()
    },
    changed: () => paper && manual(),
    paper: (code) => {
      if (!/^(Escape|Enter|Space|NumpadEnter|Backspace)$/.test(code)) return false
      read(null)
      return true
    },
    scroll: (y) => ($('#' + paper).scrollTop += y),
    info: () => {
      info = !info
      $('#info').hidden = !info
      $('#info').textContent = '…'
    },
  })
  apply()
  translate()
  for (const b of document.querySelectorAll('.paper .first')) b.onclick = () => read(null)
  // paper can be swiped away
  for (const e of document.querySelectorAll('.paper')) {
    let from = null
    e.addEventListener('pointerdown', (p) => {
      hands.use(p.pointerType === 'mouse' ? 'keys' : 'touch')
      from = p.pointerType === 'mouse' ? null : [p.clientX, p.clientY, e.scrollTop]
    })
    e.addEventListener('touchend', (p) => {
      if (!from) return
      const f = p.changedTouches[0],
        dx = f.clientX - from[0],
        dy = f.clientY - from[1]
      if ((Math.abs(dx) > 90 && Math.abs(dx) > 2 * Math.abs(dy)) || (dy > 110 && from[2] <= 0 && dy > 2 * Math.abs(dx))) read(null)
      from = null
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) snd?.c.suspend()
    else {
      snd?.c.resume()
      awake()
    }
  })
  D.advance(1 / 60)
  titles()
  D.shoot(1 / 60)
  D.show()
  await dev.queue.onSubmittedWorkDone()
  $('#load').hidden = true
  document.body.dataset.ready = '1'
  // for whoever films it: one scene at a time
  window.attract = { clips: [...NAMES], play: (name) => demo.play(name) }
  // in 52in1 somebody has just pressed Run, and one may be heard from the start
  if (window.top !== window) voice()
  if (q.has('hold')) return
  since = last = performance.now()
  requestAnimationFrame(loop)
})()
