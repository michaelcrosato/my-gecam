import { t, labels } from './lang.js'
import { BOX } from './osd.js'

// Whatever you have in your hands: a controller, a keyboard with a mouse, or a phone. They all do the same things, and what is written
// on the screen follows the one you used last. What they do depends on where you are: `film` (you walk about with the camera, or it films
// by itself), `menu`, and `paper` (something to read).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

// what is printed on the buttons
const PS = { walk: 'L', aim: 'R', near: 'R2', far: 'L2', ask: '✕', other: '◀ ▶', face: '○', cam: '□', time: '△', light: '▲', made: '▼', low: 'L1', high: 'R1', frame: 'R3', menu: 'OPTIONS', ok: '✕', back: '○', turn: '◀ ▶' },
  XB = { ...PS, walk: 'LS', aim: 'RS', near: 'RT', far: 'LT', ask: 'A', face: 'B', cam: 'X', time: 'Y', low: 'LB', high: 'RB', frame: 'RS', menu: 'MENU', ok: 'A', back: 'B' },
  KEYS = {
    walk: ['KeyW', 'KeyA', 'KeyS', 'KeyD'],
    near: '+',
    far: '-',
    ask: ['KeyE'],
    other: ['KeyQ'],
    face: ['KeyB'],
    cam: '1 2 3',
    time: ['KeyN'],
    light: ['KeyF'],
    made: ['KeyX'],
    low: ['KeyC'],
    high: 'Space',
    frame: ['KeyZ'],
    menu: 'Esc',
    ok: 'Enter',
    back: 'Esc',
    turn: '◀ ▶',
    mute: ['KeyM'],
    info: ['KeyI'],
  }

export class Hands {
  // on: what the page does with it (app.js)
  constructor(D, stage, on) {
    Object.assign(this, { D, stage, on })
    this.last = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
    this.found = PS // what the controller says it is
    this.key = {}
    this.was = {} // the buttons that were down a moment ago, for every pad
    this.dead = new Set() // held since before the scene changed: they count again once they have been let go
    this.touch = new Map()
    this.wait = 0
    this.layout = null
    this.tapped = 0
    globalThis.navigator?.keyboard
      ?.getLayoutMap?.()
      .then((m) => (this.layout = m))
      .catch(() => {})
    labels((a) => BOX[0] + this.label(a).replace(/ /g, '\u00a0') + BOX[1])
    this.listen()
  }
  get brand() {
    return { ps: PS, xbox: XB }[this.on.set.brand] || this.found
  }
  use(what) {
    if (this.last === what) return
    this.last = what
    this.on.changed()
  }
  // the scene has changed: what is still held down belongs to the one before
  clear() {
    this.key = {}
    for (const p of this.pads()) {
      p.buttons.forEach((b, i) => b.value > 0.05 && this.dead.add(p.index + ':' + i))
      if (p.buttons[9]?.value > 0) Object.assign(this, { solo: false, soloOn: true })
    }
    this.touch.clear()
  }

  // ---------------------------------------------------------------- what a button is called
  label(a) {
    if (this.last === 'pad') return this.brand[a] || a
    if (a === 'aim') return t('input.mouse')
    if (a === 'zoom') return t('input.wheel')
    const k = KEYS[a]
    if (!Array.isArray(k)) return k || a
    // a French keyboard says Z where W is
    return k.map((c) => (this.layout?.get(c) || c.replace(/^Key|^Digit/, '')).toUpperCase()).join(' ')
  }

  // ---------------------------------------------------------------- keys, mouse, fingers
  get locked() {
    return document.pointerLockElement === this.stage
  }
  // the mouse turns the camera without a button, and without leaving the window. Where that isn't allowed, it is dragged.
  lock() {
    if (this.locked || this.last !== 'keys' || !this.stage.requestPointerLock) return
    try {
      this.stage.requestPointerLock()?.catch?.(() => {})
    } catch {
      /* then it is dragged */
    }
  }
  free() {
    this.letting = true
    if (this.locked) document.exitPointerLock()
  }
  listen() {
    const { on } = this,
      el = this.stage
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const mode = on.mode()
      // (Enter too: it opens a sheet of paper, and would press the button on it as well)
      if (/^(Arrow|Space$|Tab$|Enter$|NumpadEnter$)/.test(e.code) && mode !== 'paper') e.preventDefault()
      if (e.code !== 'Tab' || mode === 'film') on.awake(true)
      if (mode === 'paper') return void (on.paper(e.code) && e.preventDefault())
      this.use('keys')
      if (mode === 'menu') {
        const go = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }[e.code]
        if (go) return on.menu.go(...go)
        if (e.repeat) return
        if (/^(Enter|Space|NumpadEnter|KeyE)$/.test(e.code)) on.menu.press()
        else if (/^(Escape|Backspace|KeyP|Tab)$/.test(e.code)) on.menu.back()
        return
      }
      if (e.repeat) return
      this.key[e.code] = 1
      this.down(e.code)
    })
    addEventListener('keyup', (e) => {
      this.key[e.code] = 0
    })
    addEventListener('blur', () => {
      this.key = {}
      this.touch.clear()
    })
    document.addEventListener('pointerlockchange', () => {
      // Esc gives the mouse back before the page hears of it: that is somebody who wants the menu
      if (!this.locked && !this.letting && on.mode() === 'film' && document.hasFocus()) on.open()
      this.letting = false
    })
    this.arrow('default')
    el.addEventListener('pointerdown', (e) => this.press(e))
    el.addEventListener('pointermove', (e) => this.drag(e))
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => this.lift(e, n === 'pointercancel'))
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    // no scrolling, no pinching, no loupe
    for (const n of ['touchstart', 'touchmove']) el.addEventListener(n, (e) => e.preventDefault(), { passive: false })
    el.addEventListener(
      'wheel',
      (e) => {
        on.awake()
        if (on.mode() === 'menu') {
          this.roll = (this.roll || 0) + e.deltaY
          if (Math.abs(this.roll) < 30) return
          on.menu.turn(this.roll > 0 ? -1 : 1)
          this.roll = 0
        } else on.zoom(Math.exp(-Math.sign(e.deltaY) * 0.1))
      },
      { passive: true },
    )
    addEventListener('gamepaddisconnected', () => {
      if (this.last === 'pad') on.open()
    })
  }
  down(code) {
    const { on } = this
    ;({
      KeyE: on.ask,
      Enter: on.ask,
      KeyQ: () => on.other(1),
      KeyF: on.light,
      KeyB: on.face,
      KeyN: on.time,
      KeyX: () => on.made(1),
      KeyV: () => on.cam(),
      Digit1: () => on.cam('tape'),
      Digit2: () => on.cam('film'),
      Digit3: () => on.cam('none'),
      KeyM: on.mute,
      KeyI: on.info,
      Escape: on.open,
      KeyP: on.open,
      Tab: on.open,
    })[code]?.()
  }
  // the arrow is there while the mouse moves, and then it gets out of the picture
  arrow(kind) {
    const s = this.stage.style
    if (s.cursor !== kind) s.cursor = kind
    clearTimeout(this.rests)
    this.rests = setTimeout(() => (s.cursor = 'none'), 1800)
  }
  spot(e) {
    const b = this.stage.getBoundingClientRect()
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]
  }
  press(e) {
    const { on } = this,
      mode = on.mode(),
      finger = e.pointerType === 'touch' || e.pointerType === 'pen'
    this.use(finger ? 'touch' : 'keys')
    on.awake(true)
    const [x, y] = this.spot(e),
      hit = on.at(x, y)
    if (!finger) {
      if (mode === 'menu') return
      if (this.locked) {
        // with the mouse in hand: ask, and look closer for as long as the other button is down
        if (e.button === 0) on.ask()
        this.close = e.buttons & 2
        return
      }
      if (e.button !== 0) return
      if (!hit) this.lock()
    }
    try {
      this.stage.setPointerCapture(e.pointerId)
    } catch {
      /* it has gone again already */
    }
    const others = [...this.touch.values()],
      p = { id: e.pointerId, finger, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), far: 0, mode, hit, at: [x, y] }
    // a thumb for each side of the screen: the left one walks, the right one points the camera, and two on the right are a zoom
    p.job = mode !== 'film' ? mode : hit && hit !== 'panel' ? 'button' : !finger ? 'look' : x < 0.5 && !others.some((q) => q.job === 'walk') ? 'walk' : 'look'
    this.touch.set(e.pointerId, p)
    if (mode === 'menu' && hit && hit !== 'panel') on.menu.pick(hit)
  }
  drag(e) {
    const p = this.touch.get(e.pointerId),
      { on, D } = this
    if (this.locked) {
      // a second button that goes down or up comes as a movement, too
      if (e.button >= 0 || e.movementX || e.movementY) this.close = e.buttons & 2
      const k = 0.0021 * on.speed()
      if (e.movementX || e.movementY) {
        on.awake()
        D.sim.turn[0] += clamp(e.movementX, -160, 160) * k
        D.sim.turn[1] -= clamp(e.movementY, -160, 160) * k * on.flip()
      }
      return
    }
    if (!p) {
      if (e.pointerType !== 'mouse') return
      const hit = on.at(...this.spot(e))
      this.arrow(hit && hit !== 'panel' ? 'pointer' : 'default')
      if (on.mode() === 'menu' && hit && hit !== 'panel') {
        this.use('keys')
        on.menu.pick(hit)
      }
      return
    }
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    p.far = Math.max(p.far, Math.hypot(p.x - p.x0, p.y - p.y0))
    if (p.job === 'look' && p.far > 6) {
      const [a, b] = [...this.touch.values()].filter((q) => q.job === 'look')
      if (a && b) {
        const gap = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.gap) on.zoom(gap / this.gap)
        this.gap = gap
        return
      }
      const k = ((p.finger ? 1.5 : 1.0) * 0.8 * on.speed()) / Math.min(innerWidth, innerHeight)
      // to the right is to the right, for a thumb as for a stick
      D.sim.turn[0] += dx * k
      D.sim.turn[1] -= dy * k * on.flip()
      on.awake()
    }
    if (p.job === 'menu' && p.hit && p.hit !== 'panel') {
      const n = Math.round((p.x - p.x0) / 34),
        by = n - (p.n || 0)
      if (by) on.menu.turn(Math.sign(by))
      p.n = n
    }
  }
  lift(e, lost) {
    if (this.locked) this.close = e.buttons & 2
    const p = this.touch.get(e.pointerId),
      { on } = this
    if (!p) {
      if (!lost && e.pointerType === 'mouse' && on.mode() === 'menu' && e.button === 0) {
        const hit = on.at(...this.spot(e))
        if (!hit) on.menu.back()
        else if (hit !== 'panel') {
          on.menu.pick(hit)
          on.menu.press()
        }
      }
      return
    }
    this.touch.delete(e.pointerId)
    this.gap = 0
    on.awake(true) // for a browser it is only a touch once the finger is up again, and before that there is no sound
    const now = performance.now(),
      tap = !lost && p.far < 14 && now - p.t < 500,
      dy = p.y - p.y0
    if (p.mode !== on.mode()) return
    if (p.job === 'menu') {
      if (tap && !p.n) {
        if (!p.hit) on.menu.back()
        else if (p.hit !== 'panel') on.menu.press()
      } else if (!lost && !p.n && dy > 90 && dy > 2 * Math.abs(p.x - p.x0)) on.menu.shut() // swiped away
      return
    }
    if (p.job === 'button') return void (!lost && on.at(...this.spot(e)) === p.hit && on.button(p.hit))
    if (!tap || !p.finger) return
    // a tap on whoever it is asks the next question; two quick ones look closer
    if (now - this.tapped < 340) {
      this.tapped = 0
      on.closer()
    } else {
      this.tapped = now
      if (on.him(...p.at)) on.ask()
    }
  }

  // ---------------------------------------------------------------- controllers
  pads() {
    try {
      return [...navigator.getGamepads()].filter((p) => p && p.connected)
    } catch {
      return []
    }
  }
  // the buttons, every time a picture is made
  poll(now) {
    const { on } = this
    for (const p of this.pads()) {
      const was = (this.was[p.index] ||= []),
        mode = on.mode(),
        v = (i) => this.value(p, i),
        hit = {}
      p.buttons.forEach((b, i) => {
        const now = v(i) > 0.3
        hit[i] = now && !was[i]
        was[i] = now
      })
      if (Object.entries(hit).some(([i, h]) => h && i < 16 && i != 8) || Math.hypot(p.axes[0] || 0, p.axes[1] || 0) > 0.5 || Math.hypot(p.axes[2] || 0, p.axes[3] || 0) > 0.5) {
        this.found = /xbox|045e|xinput|microsoft/i.test(p.id) ? XB : PS
        this.use('pad')
        on.awake(true)
      }
      // Options when it comes up again, and only if it went down by itself: together with Create it belongs to the page this is in
      const down = (p.buttons[9]?.value || 0) > 0
      if (down) this.solo = (this.soloOn ? this.solo : true) && !(p.buttons[8]?.value > 0)
      else if (this.soloOn && this.solo) mode === 'paper' ? on.paper('Escape') : mode === 'menu' ? on.menu.shut() : on.open()
      this.soloOn = down
      if (mode === 'paper') {
        if (hit[0] || hit[1]) on.paper('Escape')
        const y = (p.axes[1] || 0) + (p.axes[3] || 0) + (v(13) ? 1 : 0) - (v(12) ? 1 : 0)
        if (Math.abs(y) > 0.3) on.scroll(y * 14)
        continue
      }
      if (mode === 'menu') {
        // cross, or a stick that is pushed: once, and then again and again if it is held
        const x = (v(15) || v(5) ? 1 : 0) - (v(14) || v(4) ? 1 : 0) || (Math.abs(p.axes[0]) > 0.55 && Math.abs(p.axes[0]) > Math.abs(p.axes[1]) ? Math.sign(p.axes[0]) : 0),
          y = (v(13) ? 1 : 0) - (v(12) ? 1 : 0) || (Math.abs(p.axes[1]) > 0.55 ? Math.sign(p.axes[1]) : 0),
          to = x ? [x, 0] : y ? [0, y] : null
        if (!to) this.wait = 0
        else if (now > this.wait) {
          on.menu.go(...to)
          this.wait = now + (this.wait ? 150 : 380)
        }
        if (hit[0]) on.menu.press()
        if (hit[1]) on.menu.back()
        continue
      }
      if (hit[0]) on.ask()
      if (hit[1]) on.face()
      if (hit[2]) on.cam()
      if (hit[3]) on.time()
      if (hit[12]) on.light()
      if (hit[13]) on.made(1)
      if (hit[14]) on.other(-1)
      if (hit[15]) on.other(1)
    }
  }
  value(p, i) {
    const b = p.buttons[i]
    if (!b) return 0
    const id = p.index + ':' + i
    if (this.dead.has(id)) {
      if (b.value > 0.05) return 0
      this.dead.delete(id)
    }
    return b.value
  }

  // what your hands ask of the camera, for one step of the tape
  read(now) {
    const { on, D } = this,
      I = D.sim.input,
      K = (...a) => (a.some((k) => this.key[k]) ? 1 : 0)
    if (on.mode() !== 'film') return void Object.assign(I, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 0, frame: false })
    let x = K('KeyD') - K('KeyA'),
      z = K('KeyW') - K('KeyS'),
      y = K('Space', 'KeyR') - K('KeyC'),
      yaw = K('ArrowRight') - K('ArrowLeft'),
      pitch = K('ArrowUp') - K('ArrowDown'),
      zoom = K('Equal', 'NumpadAdd') - K('Minus', 'NumpadSubtract'),
      frame = !!K('KeyZ')
    const far = Math.hypot(x, z)
    if (far > 1) {
      x /= far
      z /= far
    }
    for (const p of this.pads()) {
      const v = (i) => this.value(p, i),
        stick = (a, b, gone, bend) => {
          const l = Math.hypot(a, b)
          if (l < gone) return [0, 0]
          const k = Math.min(1, (l - gone) / (0.95 - gone)) ** bend / l
          return [a * k, b * k]
        },
        [rx, ry] = p.mapping === 'standard' || p.axes.length < 5 ? [2, 3] : [3, 4],
        [a, b] = stick(p.axes[0] || 0, p.axes[1] || 0, 0.14, 1.2),
        [c, d] = stick(p.axes[rx] || 0, p.axes[ry] || 0, 0.12, 1.8)
      x += a
      z -= b
      yaw += c * on.speed()
      pitch -= d * on.speed() * on.flip()
      zoom += v(7) ** 1.5 - v(6) ** 1.5
      y += (v(5) > 0.3 ? 1 : 0) - (v(4) > 0.3 ? 1 : 0)
      if (v(11) > 0.3) this.framed = now + 700
    }
    for (const p of this.touch.values()) {
      if (p.job !== 'walk') continue
      // it is where your finger is that counts, not where it began: past the end the middle comes along
      const reach = clamp(Math.min(innerWidth, innerHeight) * 0.16, 46, 100),
        l = Math.hypot(p.x - p.x0, p.y - p.y0)
      if (l > reach) {
        p.x0 = p.x - ((p.x - p.x0) / l) * reach
        p.y0 = p.y - ((p.y - p.y0) / l) * reach
      }
      const dx = (p.x - p.x0) / reach,
        dy = (p.y - p.y0) / reach,
        m = Math.hypot(dx, dy)
      if (m > 0.12) {
        x += (dx / m) * Math.min(1, (m - 0.12) / 0.8)
        z -= (dy / m) * Math.min(1, (m - 0.12) / 0.8)
      }
    }
    if (now < (this.framed || 0)) frame = true
    // a controller that feels how it is turned is a camera in your hands
    if (this.last === 'pad' && !D.sim.auto && on.tilts()) {
      const g = globalThis.AIHubSettings.dualsense.gyro,
        k = (Math.PI / 180) * D.sim.dt * on.speed(),
        still = (v) => (Math.abs(v) < 0.8 ? 0 : v) // it trembles a little even on a table
      D.sim.turn[0] -= still(g?.y || 0) * k
      D.sim.turn[1] += still(g?.x || 0) * k
    }
    // the other mouse button looks closer for as long as it is down
    if (this.close) {
      this.wide ??= D.sim.zoom
      zoom = D.sim.zoom > 20 ? 1.6 : 0
    } else if (this.wide) {
      if (D.sim.zoom < this.wide * 0.97) zoom = -1.6
      else this.wide = undefined
    }
    Object.assign(I, { x, y, z, yaw, pitch, zoom, frame })
  }

  // ---------------------------------------------------------------- what comes back
  rumble(weak, strong, ms) {
    if (!this.on.set.buzz) return
    if (this.last === 'touch') return navigator.vibrate?.(Math.round(ms * 0.4))
    if (this.last !== 'pad') return
    for (const p of this.pads()) p.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, weakMagnitude: Math.min(1, weak), strongMagnitude: Math.min(1, strong) }).catch(() => {})
  }
  // your feet on the gravel, the end of the zoom, and the engine behind them
  feel(now) {
    const s = this.D.sim
    if (this.last === 'touch' || !this.on.set.buzz) return
    const stride = Math.floor(s.strides || 0)
    if (stride !== this.stride) {
      if (!s.auto && this.stride !== undefined) this.rumble(0.05, 0.16, 45)
      this.stride = stride
    }
    const end = !s.auto && ((s.zoom < 13.05 && s.input.zoom > 0) || (s.zoom > 44.95 && s.input.zoom < 0))
    if (end && !this.end) this.rumble(0.3, 0, 40)
    this.end = end
    if (s.engine > 0.05 && now - (this.felt || 0) > 90) {
      this.felt = now
      this.rumble(0.05 * s.engine, 0.3 * s.engine, 110)
    }
  }
  // A DualSense in the hub: the red lamp of a camera that is recording, or the white one on top of it, and a zoom with something behind it.
  sense(now) {
    const ds = globalThis.AIHubSettings?.dualsense
    if (!ds?.connected) return
    const s = this.D.sim,
      film = this.on.mode() === 'film'
    if (ds.triggers) {
      const k = film ? 1 : 0
      if (k !== this.pull) {
        this.pull = k
        ds.trigger('both', k ? { kind: 'resist', from: 0.08, strength: 0.28 } : null)
      }
    }
    if (ds.lightbar) {
      const c = !film ? null : s.time === 'night' && s.light ? '#FFD9A0' : s.auto || Math.floor(now / 700) % 2 ? '#C00000' : '#300000'
      if (c !== this.bar) ds.light((this.bar = c))
    }
  }
}
