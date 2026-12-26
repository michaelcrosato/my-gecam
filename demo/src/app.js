import { start } from './main.js'
import { Sound } from './sound.js'

const $ = (s) => document.querySelector(s), key = {}, q = new URLSearchParams(location.hash.slice(1)), coarse = matchMedia('(pointer: coarse)').matches
const LEVELS = [1, 2, 3, 4, 6, 8, 12, 16] // exposures per picture
let D, snd = null, sound = false, last = 0, acc = 0, shown = 0, since = 0, info = false, uiAt = 0, gpu = 0, busy = false, late = 0, seen = 0, ceiling = 17, retry = 0
const say = (h, t) => {
  const a = document.createElement('h1'), b = document.createElement('p')
  a.textContent = h; b.textContent = t
  $('#msg').replaceChildren(a, b)
  $('#msg').hidden = false
  $('#bar').hidden = $('#load').hidden = true
}
const label = () => {
  for (const b of document.querySelectorAll('[data-dev]')) b.setAttribute('aria-pressed', b.dataset.dev === D.rec.device)
  for (const b of document.querySelectorAll('[data-take]')) b.setAttribute('aria-pressed', b.dataset.take === D.sim.name)
  const y = D.sim.out
  $('#walk').hidden = $('#blur').hidden = !y
  $('#blur').textContent = D.sim.mask ? 'Show his face' : 'Blur his face'
  $('#snd').textContent = sound ? 'Sound off' : 'Sound on'
}
const device = (d) => { D.rec.use(d); D.sim.jolt = Math.max(D.sim.jolt, 0.5); acc = seen = late = 0; label() }
const take = (n) => { D.sim.play(n); label() }
const another = () => { const o = D.sim.order; take(o[(o.indexOf(D.sim.name) + 1) % o.length]) }
const walk = () => { const s = D.sim; if (s.out) { s.sent = 1; s.who.wander() } }
const blur = () => { if (D.sim.out) { D.sim.mask = !D.sim.mask; label() } }
let words = null
const voice = (on) => {
  if (on && !snd) { try { snd = new Sound(); if (words) snd.voice(words) } catch { return } }
  if (snd) snd.c.resume()
  sound = on
  label()
}
const wake = () => { uiAt = performance.now(); document.body.classList.remove('quiet') }
const pads = () => { try { return [...navigator.getGamepads()].filter((p) => p && p.connected) } catch { return [] } }
const once = (id, down, f) => { if (down && !key[id]) f(); key[id] = down ? 1 : 0 }

function read() {
  const I = D.sim.input, K = (...a) => (a.some((k) => key[k]) ? 1 : 0), dz = (v) => (Math.abs(v) < 0.14 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.14)) / 0.86)
  I.x = K('KeyD') - K('KeyA'); I.z = K('KeyW') - K('KeyS'); I.y = K('KeyR') - K('KeyF')
  I.yaw = K('ArrowRight') - K('ArrowLeft'); I.pitch = K('ArrowUp') - K('ArrowDown'); I.zoom = K('KeyE', 'Equal') - K('KeyQ', 'Minus')
  for (const p of pads()) {
    const b = (i) => (p.buttons[i] ? p.buttons[i].value : 0), a = (i) => dz(p.axes[i] || 0)
    I.x += a(0); I.z -= a(1); I.yaw += a(2); I.pitch -= a(3); I.zoom += b(7) - b(6); I.y += b(5) - b(4)
    once('_take', b(3) > 0, () => another())
    once('_walk', b(0) > 0, walk)
    once('_dev', b(2) > 0, () => device({ tape: 'film', film: 'none', none: 'tape' }[D.rec.device]))
  }
}
// takes as many exposures as this graphics card has time for, and no more
function pace(T) {
  const n = D.rec.N, i = LEVELS.indexOf(n), room = T * 1000
  if (++seen < (gpu > room * 2.5 ? 8 : 50)) return
  if (late > 0.35 && gpu > room * 0.6 && i > 0) {
    ceiling = n; retry = performance.now() + 30000
    D.rec.use(D.rec.device, LEVELS[Math.max(0, i - (gpu > room * 1.6 ? 2 : 1))])
    seen = late = 0
  } else if (late < 0.04 && gpu < room * 0.38 && i < LEVELS.length - 1 && (LEVELS[i + 1] < ceiling || performance.now() > retry)) {
    D.rec.use(D.rec.device, LEVELS[i + 1])
    seen = 0
  }
}
function picture(el) {
  const T = D.rec.device === 'film' ? 1 / 24 : 1 / 60
  acc += el
  if (acc < T * 0.92) return
  let steps = 0
  do { read(); const was = D.sim.name; D.advance(T); if (was !== D.sim.name) label(); acc -= T; steps++ } while (acc >= T && steps < 5)
  if (acc > T) acc = 0
  late += ((steps > 1 ? 1 : 0) - late) * 0.04
  const t0 = performance.now()
  D.shoot(T)
  D.show()
  shown++
  if (!busy) { busy = true; D.renderer.backend.device.queue.onSubmittedWorkDone().then(() => { gpu += (performance.now() - t0 - gpu) * (gpu ? 0.1 : 1); busy = false }) }
  if (snd) snd.update(D.sim, D.rec.device, sound)
  else D.sim.events.length = 0
  pace(T)
}
function loop(now) {
  requestAnimationFrame(loop)
  const el = Math.min(0.25, Math.max(0, (now - last) / 1000))
  last = now
  if (document.hidden) return
  picture(el)
  if (now - since > 1000) {
    const fps = (shown * 1000) / (now - since)
    shown = 0; since = now
    if (info) $('#info').textContent = `${fps.toFixed(fps < 10 ? 1 : 0)} pictures a second · ${D.rec.n} exposure${D.rec.n > 1 ? 's' : ''} each, ${D.rec.W} × ${D.rec.H} · ${(D.splats.drawn / 1000).toFixed(0)},000 splats · ${gpu.toFixed(1)} ms per picture · ${D.gpu}`
  }
  if (now - uiAt > 5000) document.body.classList.add('quiet')
}
const bytes = (id) => {
  const e = document.getElementById(id), s = e.textContent.trim()
  e.remove()
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const b = atob(s), a = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i)
  return a
}

;(async () => {
  if (!navigator.gpu)
    return say('This needs WebGPU', window.isSecureContext ? 'This browser doesn’t have it, or has it switched off. An up-to-date Chrome or Edge on a computer with a graphics card will play it.' : 'Browsers only allow WebGPU on secure pages. Open the file itself, or use an https address.')
  try {
    await new Promise((r) => setTimeout(r, 30))
    const T = window.META, takes = {}
    for (const k in T) takes[k] = { meta: T[k], bin: bytes('take-' + k) }
    words = bytes('voice')
    D = window.D = await start($('#c'), takes, { N: +q.get('n') || (coarse ? 3 : 8) })
  } catch (e) {
    console.error(e)
    return e.message === 'no-webgpu' ? say('This needs WebGPU', 'The browser has WebGPU but found no graphics card it can use. Check that hardware acceleration is on in its settings.') : say('The tape could not start', String(e.message || e))
  }
  const dev = D.renderer.backend.device, a = dev.adapterInfo || {}
  D.gpu = [a.vendor, a.architecture, a.description].filter(Boolean).join(' ') || 'unnamed graphics card'
  dev.lost.then((i) => { if (i.reason !== 'destroyed') say('The graphics card stopped answering', 'Reload the page to start again.') })
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}) }
  const about = () => { const d = $('#about'); d.open ? d.close() : d.showModal() }
  const does = {
    Digit1: () => device('tape'), Digit2: () => device('film'), Digit3: () => device('none'), KeyV: () => another(), KeyG: walk, KeyB: blur, KeyM: () => voice(!sound), Enter: full,
    KeyI: () => { info = !info; $('#info').hidden = !info; $('#info').textContent = 'Measuring…' },
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || $('#about').open) return
    const on = e.target.closest?.('button,a')
    if (on && (e.code === 'Enter' || e.code === 'Space')) return
    if (/^Arrow/.test(e.code)) e.preventDefault()
    if (!e.repeat) does[e.code]?.()
    key[e.code] = 1
  })
  addEventListener('keyup', (e) => { key[e.code] = 0 })
  addEventListener('blur', () => { for (const k in key) key[k] = 0 })
  document.addEventListener('visibilitychange', () => { if (snd) document.hidden ? snd.c.suspend() : snd.c.resume() })
  for (const b of document.querySelectorAll('[data-dev]')) b.onclick = () => device(b.dataset.dev)
  for (const b of document.querySelectorAll('[data-take]')) { b.onclick = () => take(b.dataset.take); b.hidden = !D.sim.order.includes(b.dataset.take) }
  $('#walk').onclick = walk
  $('#blur').onclick = blur
  $('#snd').onclick = () => voice(!sound)
  $('#full').onclick = full
  $('#who').onclick = about
  $('#shut').onclick = about
  for (const b of document.querySelectorAll('button')) b.addEventListener('click', (e) => { if (e.detail) b.blur() })
  for (const n of ['pointermove', 'pointerdown']) addEventListener(n, wake)
  addEventListener('focusin', wake)
  // point the camera by dragging the picture, zoom with the wheel or two fingers
  const st = $('#stage'), P = new Map()
  let gap = 0
  const spread = () => { const [u, v] = [...P.values()]; return Math.hypot(u.x - v.x, u.y - v.y) }
  st.addEventListener('pointerdown', (e) => { st.setPointerCapture?.(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) gap = spread() })
  st.addEventListener('pointermove', (e) => {
    const o = P.get(e.pointerId)
    if (!o) return
    const k = (0.785 / $('#c').clientWidth) * 1.0
    if (P.size === 1) { D.sim.turn[0] -= (e.clientX - o.x) * k; D.sim.turn[1] += (e.clientY - o.y) * k }
    o.x = e.clientX; o.y = e.clientY
    if (P.size === 2) { const g = spread(); if (gap > 0) zoom(g / gap); gap = g }
  })
  for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, (e) => { P.delete(e.pointerId); gap = 0 })
  const zoom = (k) => { const s = D.sim; s.auto = false; s.idle = 0; s.zoom = Math.min(45, Math.max(13, s.zoom / k)) }
  addEventListener('wheel', (e) => { if (!$('#about').open) zoom(Math.exp(-Math.sign(e.deltaY) * 0.09)) }, { passive: true })
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) D.sim.calm = 0.2 // a steadier hand for people who asked their system for less movement
  D.advance(1 / 60)
  D.shoot(1 / 60)
  D.show()
  label()
  await dev.queue.onSubmittedWorkDone()
  $('#load').hidden = true
  $('#bar').hidden = false
  wake()
  document.body.dataset.ready = '1'
  if (q.has('hold')) return
  since = last = performance.now()
  requestAnimationFrame(loop)
})()
