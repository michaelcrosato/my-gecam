// Tries every control in the built page, with a stand-in controller, real keys, a mouse and fingers: node tools/controls.mjs
// Nothing is drawn for it, so it needs no graphics card, only a browser that has WebGPU in software.
import { open } from './browser.mjs'
const giveUp = setTimeout(() => {
  console.log('✗ controls: gave up after four minutes')
  process.exit(2)
}, 240000)
let bad = 0,
  good = 0
const ok = (what, right, more = '') => {
  if (right) return void good++
  bad++
  console.log('✗ ' + what, more)
}
const before = () => {
  window.felt = []
  window.played = 0
  addEventListener('52in1:playing', () => window.played++)
  window.pad = null
  window.newPad = (id) => ({
    connected: true,
    mapping: 'standard',
    id,
    index: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })),
    vibrationActuator: { playEffect: async (kind, o) => window.felt.push(o) },
  })
  navigator.getGamepads = () => [window.pad]
}
const session = async (o) => {
  const s = await open({ blind: true, before, ...o }),
    { p, S } = s,
    wait = async (ms) => {
      await p.waitForTimeout(ms)
      // and at least three pictures, or a slow machine misses a short press
      await S(
        () =>
          new Promise((done) => {
            let n = 3
            const f = () => (n-- ? requestAnimationFrame(f) : done())
            f()
          }),
      )
    }
  return {
    ...s,
    wait,
    key: async (k, ms = 40) => {
      await p.keyboard.down(k)
      await wait(ms)
      await p.keyboard.up(k)
      await wait(20)
    },
    push: (i, v) => S(([i, v]) => (pad.buttons[i].value = v), [i, v]),
    stick: (...axes) => S((a) => (pad.axes = a), axes),
    said: () => S(() => document.querySelector('#say').textContent),
    until: (f, ms = 20000) =>
      p.waitForFunction(f, null, { timeout: ms }).then(
        () => true,
        () => false,
      ),
  }
}

// ---------------------------------------------------------------- keys and mouse
{
  const { browser, p, S, errors, asked, wait, key, said, until } = await session({ width: 1200, height: 675 })
  ok('it films by itself', await S(() => D.sim.auto && !D.menu.open))
  ok('and says how to take the camera', (await until(() => /take the camera/i.test(document.querySelector('#say').textContent))) && /^Play ▶|^Click/.test(await said()), await said())
  ok('it asks the first question by itself', await until(() => D.sim.talk.line === 'q_what'))
  ok('nobody has played yet', await S(() => played === 0))
  await p.keyboard.down('KeyW')
  await wait(500)
  ok('W: yours, and it walks', await S(() => !D.sim.auto && D.sim.mz > 0.3 && played === 1), await S(() => [D.sim.auto, D.sim.mz, played]))
  await p.keyboard.up('KeyW')
  await S(() => D.sim.talk.hush())
  await wait(150)
  ok('it says what the keys do', /W\sA\sS\sD/.test(await said()) && /Wheel/.test(await said()) && /Esc/i.test(await said()), await said())
  const z0 = await S(() => D.sim.eye[2])
  await key('KeyS', 500)
  ok('S: back', await S((z) => D.sim.eye[2] > z, z0))
  const x0 = await S(() => D.sim.eye[0])
  await key('KeyD', 500)
  ok('D: right', await S((x) => D.sim.eye[0] > x, x0))
  await key('KeyA', 700)
  ok('A: left', await S((x) => D.sim.mx < 0 || D.sim.eye[0] < x + 0.6, x0))
  const yaw = await S(() => D.sim.yaw)
  await key('ArrowRight', 400)
  ok('arrow right: looks right', await S((y) => D.sim.yaw > y + 0.03, yaw))
  const pitch = await S(() => D.sim.pitch)
  await key('ArrowDown', 300)
  ok('arrow down: looks down', await S((y) => D.sim.pitch < y - 0.02, pitch))
  await key('KeyZ', 900)
  ok('Z: frames them', await S(() => { const c = D.sim.who.joint(9), e = D.sim.eye; return Math.abs(Math.atan2(c[0] - e[0], -(c[2] - e[2])) - D.sim.yaw) < 0.12 }))
  await key('Equal', 500)
  ok('+: closer', await S(() => D.sim.zoom < 40))
  await p.mouse.move(600, 300)
  await p.mouse.wheel(0, 300)
  await wait(60)
  const zoom = await S(() => D.sim.zoom)
  await p.mouse.wheel(0, -300)
  await wait(60)
  ok('wheel: closer and farther', await S((z) => D.sim.zoom < z, zoom))
  const h = await S(() => D.sim.eye[1])
  await key('KeyC', 500)
  ok('C: low', await S((y) => D.sim.eye[1] < y - 0.1, h))
  await key('Space', 700)
  ok('Space: high', await S((y) => D.sim.eye[1] > y - 0.1, h))
  await S(() => D.sim.cut('day', 'man'))
  await S(() => D.sim.hand(true))
  const q0 = await S(() => D.sim.talk.offer)
  await key('KeyQ')
  ok('Q: another question', await S((q) => D.sim.talk.offer !== q, q0))
  await key('KeyE')
  ok('E: asks', await until(() => D.sim.talk.busy && /^q_/.test(D.sim.talk.line || '')))
  const deck = await S(() => D.rec.deck.key)
  ok('and it is written under the picture', /"aside":true/.test(deck), deck.slice(0, 200))
  await S(() => D.sim.talk.hush())
  await key('KeyB')
  ok('B: his face', await S(() => D.sim.mask === false))
  await key('KeyB')
  ok('B: hidden again', await S(() => D.sim.mask === true))
  await key('KeyX')
  ok('X: he is made of beads', await S(() => D.sim.shown === 1))
  await key('KeyX')
  ok('X: everything is', await S(() => D.sim.shown === 2))
  await key('KeyX')
  ok('X: and back', await S(() => D.sim.shown === 0))
  await key('KeyV')
  ok('V: film', await S(() => D.rec.device === 'film'))
  await key('Digit3')
  ok('3: no camera', await S(() => D.rec.device === 'none'))
  await key('Digit1')
  ok('1: camcorder', await S(() => D.rec.device === 'tape'))
  await key('KeyF')
  ok('F by day: nothing', await S(() => D.sim.light === 1))
  await key('KeyN')
  ok('N: night', await S(() => D.sim.time === 'night' && D.sim.name === 'man'))
  await key('KeyF')
  ok('F: light off', await S(() => D.sim.light === 0))
  await key('KeyF')
  ok('F: light on', await S(() => D.sim.light === 1))
  await key('KeyN')
  ok('N: day', await S(() => D.sim.time === 'day'))
  await key('KeyM')
  ok('M: silent', await S(() => JSON.parse(localStorage['interview-tape.settings']).sound === 0))
  await key('KeyM')
  ok('M: and back', await S(() => JSON.parse(localStorage['interview-tape.settings']).sound === 6))
  await key('KeyI')
  ok('I: how fast it runs', await S(() => !document.querySelector('#info').hidden))
  await key('KeyI')
  // ---- the menu
  await key('Escape')
  ok('Esc: the menu', await S(() => D.menu.page === 'main'))
  ok('it is read out', /Go on filming/.test(await said()), await said())
  await wait(500)
  const e0 = await S(() => D.sim.eye[2])
  await key('KeyW', 300)
  ok('W in the menu: up, and nobody walks', await S((e) => D.menu.at.main === 9 && Math.abs(D.sim.eye[2] - e) < 0.02, e0), await S(() => [D.menu.at.main, D.sim.eye[2]]))
  await S(() => (D.menu.at.main = 0))
  await key('ArrowDown')
  await key('ArrowRight')
  ok('arrows: Ellen', await S(() => D.sim.name === 'woman' && D.menu.open))
  await key('ArrowLeft')
  ok('and the watchman', await S(() => D.sim.name === 'man'))
  for (let i = 0; i < 6; i++) await key('ArrowDown', 20)
  await key('Enter')
  ok('Enter: settings', await S(() => D.menu.page === 'set'))
  await key('ArrowLeft')
  ok('left: quieter', await S(() => JSON.parse(localStorage['interview-tape.settings']).sound === 5))
  await key('ArrowRight')
  await key('Escape')
  ok('Esc: back a page', await S(() => D.menu.page === 'main'))
  await S(() => (D.menu.at.main = 8))
  await key('Enter')
  ok('controls: a sheet of paper', await S(() => !document.querySelector('#keys').hidden && document.querySelectorAll('#rows li').length === 15))
  await key('Escape')
  ok('Esc: put away, and the menu is still there', await S(() => document.querySelector('#keys').hidden && D.menu.page === 'main'))
  await S(() => (D.menu.at.main = 9))
  await key('Enter')
  ok('how it works', await S(() => !document.querySelector('#about').hidden && /do not exist/.test(document.querySelector('#about').textContent)))
  await key('Enter')
  ok('Enter: closed', await S(() => document.querySelector('#about').hidden && D.menu.open))
  await key('Escape')
  ok('Esc: filming again', await S(() => !D.menu.open))
  // ---- the mouse in the menu, on what is written there
  await key('Escape')
  const spot = (id) => S((id) => { const h = D.rec.deck.hits.find((h) => h.id === id); return h && [((h.x0 + h.x1) / 2) * innerWidth, ((h.y0 + h.y1) / 2) * innerHeight] }, id)
  await wait(60)
  let at = await spot('time')
  await p.mouse.move(...at)
  await wait(60)
  ok('the arrow picks a row', await S(() => D.menu.rows()[D.menu.at.main].id === 'time'))
  await p.mouse.click(...at)
  await wait(60)
  ok('a click changes it', await S(() => D.sim.time === 'night' && D.menu.open))
  await p.mouse.click(...at)
  await p.mouse.click(1100, 600)
  await wait(80)
  ok('a click beside it closes it', await S(() => !D.menu.open))
  // ---- the mouse on the picture: held, where the browser allows it, or dragged
  if (await S(() => !!document.pointerLockElement)) {
    await S(() => D.sim.cut('day', 'man'))
    await S(() => D.sim.hand(true))
    await wait(100)
    const y0 = await S(() => D.sim.yaw)
    // (a browser that is steered by a script gets the movements of a mouse it holds wrong, so these are made up)
    const mouse = (type, o) => S(([type, o]) => void document.querySelector('#stage').dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', bubbles: true, ...o })), [type, o])
    for (let i = 0; i < 5; i++) await mouse('pointermove', { movementX: 20 })
    await wait(200)
    ok('the mouse in hand: it looks about', await S((y) => D.sim.yaw > y + 0.05, y0), await S(() => D.sim.yaw))
    await p.mouse.down()
    await p.mouse.up()
    ok('its button asks', await S(() => D.sim.talk.busy))
    await S(() => D.sim.talk.hush())
    for (let i = 0; i < 12; i++) {
      await mouse('pointerdown', { button: 2, buttons: 2 }) // (again and again: that browser lets go of it by itself)
      await wait(40)
    }
    ok('the other one looks closer', await S(() => D.sim.zoom < 38), await S(() => D.sim.zoom))
    await mouse('pointerup', { button: 2, buttons: 0 })
    ok('for as long as it is down', await until(() => D.sim.zoom > 40, 6000), await S(() => D.sim.zoom))
    await S(() => document.exitPointerLock()) // what Esc does
    ok('the mouse is given back: the menu', await until(() => D.menu.open, 3000))
  } else console.log('  (this browser keeps its mouse: not tried)')
  await S(() => (HTMLElement.prototype.requestPointerLock = Element.prototype.requestPointerLock = undefined))
  if (await S(() => D.menu.open)) await key('Escape')
  await S(() => D.sim.cut('day', 'man'))
  await S(() => D.sim.hand(true))
  const y1 = await S(() => D.sim.yaw)
  await p.mouse.move(600, 340)
  await p.mouse.down()
  await p.mouse.move(700, 340, { steps: 6 })
  await wait(200)
  await p.mouse.up()
  ok('dragged to the right: looks right', await S((y) => D.sim.yaw > y + 0.02, y1), await S(() => D.sim.yaw))
  await S(() => D.sim.talk.hush())
  await wait(200)
  at = await spot('ask')
  ok('the question can be clicked', !!at)
  await p.mouse.click(...at)
  ok('and is asked', await until(() => D.sim.talk.busy, 3000))
  // ---- nobody there
  await S(() => {
    D.sim.talk.hush()
    D.sim.idle = 9.7
  })
  await p.mouse.move(605, 341)
  ok('ten seconds without anybody: it films by itself', await until(() => D.sim.auto, 9000))
  ok('and asks', await until(() => D.sim.talk.busy, 9000))
  // ---- scenes for a trailer
  ok('the scenes have names', await S(() => attract.clips.length === 9))
  const played = await S(async () => {
    const end = attract.play('start')
    await new Promise((r) => setTimeout(r, 900))
    const on = D.sim.time === 'night' && D.demo.on
    D.sim.talk.hush()
    D.demo.after = 5
    await Promise.race([end, new Promise((r) => setTimeout(r, 6000))])
    return [on, D.demo.on]
  })
  ok('one plays, and says when it is over', played[0] && !played[1], played)
  // ---- every shape of window
  for (const [w, h] of [[1600, 900], [2100, 900], [1200, 900], [390, 844], [844, 390], [500, 500]]) {
    await p.setViewportSize({ width: w, height: h })
    await wait(260)
    const r = await S(() => { const c = document.querySelector('#c'), b = c.getBoundingClientRect(); return [b.width === innerWidth && b.height === innerHeight, Math.abs(c.width / c.height / (innerWidth / innerHeight) - 1), Math.abs(D.rec.aspect / (innerWidth / innerHeight) - 1)] })
    ok(`${w} × ${h}: the picture is as big as the window`, r[0] && r[1] < 0.01 && r[2] < 0.01, r)
  }
  ok('it keeps its settings under its own name only', await S(() => Object.keys(localStorage).every((k) => k.startsWith('interview-tape.'))))
  ok('nothing went wrong', !errors.length, errors)
  ok('and nothing was loaded from anywhere', !asked.length, asked)
  await browser.close()
}

// ---------------------------------------------------------------- a controller
{
  const { browser, S, errors, wait, push, stick, said, until } = await session({ width: 1280, height: 720 }),
    press = async (i, ms = 60) => {
      await push(i, 1)
      await wait(ms)
      await push(i, 0)
      await wait(30)
    }
  await S(() => (window.pad = newPad('DualSense Wireless Controller (Vendor: 054c Product: 0ce6)')))
  await wait(100)
  ok('pad: lying there it does nothing', await S(() => D.sim.auto))
  await stick(0, -1, 0, 0)
  await wait(500)
  ok('left stick: yours, forward', await S(() => !D.sim.auto && D.sim.mz > 0.4 && D.hands.last === 'pad'))
  await stick(0, 0, 0, 0)
  await S(() => D.sim.talk.hush())
  await wait(120)
  ok('it says what the buttons do', /✕/.test(await said()) && /R2/.test(await said()) && /OPTIONS/i.test(await said()), await said())
  const y = await S(() => D.sim.yaw)
  await stick(0, 0, 1, 0)
  await wait(400)
  await stick(0, 0, 0, 0)
  ok('right stick: looks right', await S((y) => D.sim.yaw > y + 0.05, y))
  await push(7, 1)
  await wait(500)
  ok('R2: closer', await S(() => D.sim.zoom < 38))
  await push(7, 0)
  await push(6, 1)
  await wait(900)
  await push(6, 0)
  ok('L2: farther', await S(() => D.sim.zoom > 40))
  await wait(60)
  await S(() => (felt.length = 0))
  await push(6, 1)
  await wait(900)
  await push(6, 0)
  ok('the end of the zoom is felt', await S(() => felt.length > 0))
  const h = await S(() => D.sim.eye[1])
  await press(4, 500)
  ok('L1: low', await S((h) => D.sim.eye[1] < h - 0.1, h))
  await press(5, 700)
  ok('R1: high', await S((h) => D.sim.eye[1] > h - 0.1, h))
  await press(11, 200)
  ok('R3: them', await S(() => D.sim.input.frame === true))
  const q = await S(() => D.sim.talk.offer)
  await press(15)
  ok('▶: another question', await S((q) => D.sim.talk.offer !== q, q))
  await press(14)
  ok('◀: the one before', await S((q) => D.sim.talk.offer === q, q))
  await press(0)
  ok('✕: asks', await S(() => D.sim.talk.busy))
  await S(() => D.sim.talk.hush())
  await press(1)
  ok('○: face', await S(() => !D.sim.mask))
  await press(1)
  await press(2)
  ok('□: film', await S(() => D.rec.device === 'film'))
  await press(2)
  await press(2)
  ok('□: round again', await S(() => D.rec.device === 'tape'))
  await press(3)
  ok('△: night', await S(() => D.sim.time === 'night'))
  await press(12)
  ok('▲: light', await S(() => D.sim.light === 0))
  await press(12)
  await press(13)
  ok('▼: beads', await S(() => D.sim.shown === 1))
  await press(13)
  await press(13)
  await press(16)
  ok('the PS button does nothing', await S(() => !D.menu.open && D.sim.time === 'night'))
  await push(8, 1)
  await wait(50)
  await push(9, 1)
  await wait(60)
  await push(9, 0)
  await push(8, 0)
  await wait(60)
  ok('Create and Options together: nothing', await S(() => !D.menu.open))
  await press(8)
  ok('Create: nothing', await S(() => !D.menu.open))
  await press(9)
  ok('Options: the menu', await S(() => D.menu.page === 'main'))
  await press(13)
  ok('cross down', await S(() => D.menu.at.main === 1))
  await press(15)
  ok('cross right: Ellen', await S(() => D.sim.name === 'woman'))
  await stick(0, 1, 0, 0)
  await wait(60)
  await stick(0, 0, 0, 0)
  await wait(40)
  ok('the stick moves too, by one', await S(() => D.menu.at.main === 2), await S(() => D.menu.at.main))
  await stick(0, 1, 0, 0)
  await wait(1100)
  await stick(0, 0, 0, 0)
  ok('held, it goes on', await S(() => D.menu.at.main >= 5), await S(() => D.menu.at.main))
  await S(() => (D.menu.at.main = 7))
  await press(0)
  ok('✕: settings', await S(() => D.menu.page === 'set'))
  await S(() => (D.menu.at.set = D.menu.rows().findIndex((r) => r.id === 'brand')))
  await press(15)
  await press(15)
  ok('button names: Xbox', await S(() => D.hands.label('ask') === 'A' && JSON.parse(localStorage['interview-tape.settings']).brand === 'xbox'))
  await press(15)
  await press(1)
  ok('○: back a page', await S(() => D.menu.page === 'main'))
  await S(() => (D.menu.at.main = 8))
  await press(0)
  ok('✕: how to film', await S(() => !document.querySelector('#keys').hidden && /OPTIONS/i.test(document.querySelector('#rows').textContent)))
  await press(1)
  ok('○: put away', await S(() => document.querySelector('#keys').hidden && D.menu.open))
  await press(9)
  ok('Options: filming again', await S(() => !D.menu.open))
  await press(0, 30)
  ok('✕ asks again', await S(() => D.sim.talk.busy))
  await S(() => {
    D.sim.talk.hush()
    D.sim.idle = 9.8
  })
  ok('left alone it films by itself', await until(() => D.sim.auto, 8000))
  await press(0)
  ok('✕ takes the camera and asks', await S(() => !D.sim.auto && D.sim.talk.busy))
  await S(() => (window.pad = newPad('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)')))
  await wait(60)
  await press(0)
  ok('an Xbox controller: its own names', await S(() => D.hands.label('ask') === 'A' && D.hands.label('menu') === 'MENU'))
  ok('nothing went wrong', !errors.length, errors)
  await browser.close()
}

// ---------------------------------------------------------------- a DualSense in 52in1
{
  const { browser, S, errors, wait, push, stick } = await session({
    width: 1280,
    height: 720,
    before: () => {
      window.pad = { connected: true, mapping: 'standard', id: 'DualSense Wireless Controller (Vendor: 054c)', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })) }
      navigator.getGamepads = () => [window.pad]
      window.got = { light: [], trigger: [], speaker: 0, own: 0 }
      window.AIHubSettings = {
        music: 1,
        effects: 0.5,
        dualsense: {
          connected: true, lightbar: true, triggers: true, motion: true, speaker: true, aim: true,
          gyro: { x: 0, y: 0, z: 0 },
          light: (c) => got.light.push(c),
          trigger: (which, e) => got.trigger.push([which, e]),
          openSpeaker: async (c) => (got.speaker++, c.createGain()),
        },
      }
    },
  })
  await S(() => (AIHubSettings.dualsense.gyro.y = -60))
  await wait(200)
  ok('DualSense: turned while nobody films, nothing happens', await S(() => D.sim.auto))
  await S(() => (AIHubSettings.dualsense.gyro.y = 0))
  await stick(0, -1, 0, 0)
  await wait(200)
  await stick(0, 0, 0, 0)
  await wait(300)
  const y = await S(() => D.sim.yaw)
  await S(() => (AIHubSettings.dualsense.gyro.y = -40))
  await wait(400)
  await S(() => (AIHubSettings.dualsense.gyro.y = 0))
  ok('turned to the right, it looks right', await S((y) => D.sim.yaw > y + 0.12, y), await S(() => D.sim.yaw))
  const x = await S(() => D.sim.pitch)
  await S(() => (AIHubSettings.dualsense.gyro.x = 30))
  await wait(300)
  await S(() => (AIHubSettings.dualsense.gyro.x = 0.4))
  ok('its front up: looks up', await S((x) => D.sim.pitch > x + 0.05, x))
  await S(() => (D.sim.idle = 0))
  await wait(300)
  ok('lying on a table it is left alone', await S(() => D.sim.idle > 0.15))
  ok('the light bar is a red lamp', await S(() => got.light.some((c) => /^#[0-9A-F]{6}$/i.test(c || ''))))
  ok('the zoom has something behind it', await S(() => got.trigger.some(([w, e]) => w === 'both' && e.kind === 'resist')))
  await wait(400)
  ok('its loudspeaker is asked for once', await S(() => got.speaker === 1), await S(() => got))
  await push(9, 1)
  await wait(50)
  await push(9, 0)
  await wait(60)
  ok('in the menu the triggers are free', await S(() => got.trigger.at(-1)[1] === null && got.light.at(-1) === null))
  await S(() => D.menu.show('set'))
  ok('Tilt to aim is in the settings, and on', await S(() => D.menu.rows().some((r) => r.id === 'tilt' && r.value === 'On')))
  await S(() => (D.menu.at.set = D.menu.rows().findIndex((r) => r.id === 'tilt')))
  await push(0, 1)
  await wait(50)
  await push(0, 0)
  await wait(50)
  ok('and can be turned off', await S(() => JSON.parse(localStorage['interview-tape.settings']).tilt === 'off' && D.menu.rows().some((r) => r.id === 'tilt' && r.value === 'Off')))
  ok('nothing went wrong', !errors.length, errors)
  await browser.close()
}

// ---------------------------------------------------------------- fingers
for (const [width, height] of [[390, 844], [844, 390]]) {
  const name = width < height ? 'upright: ' : 'on its side: ',
    { browser, p, S, errors, wait, said, until } = await session({ width, height, touch: true }),
    cdp = await p.context().newCDPSession(p),
    touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: x * width, y: y * height, id })) }),
    slide = async (from, to, ms = 300) => {
      await touch('touchStart', from)
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', from.map((v, k) => v + ((to[k] - v) * i) / 6))
        await wait(ms / 6)
      }
    },
    tap = async (x, y) => {
      await touch('touchStart', [x, y])
      await wait(30)
      await touch('touchEnd')
      await wait(60)
    },
    spot = (id) => S((id) => { const h = D.rec.deck.hits.find((h) => h.id === id); return h && [(h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, (h.x1 - h.x0) * innerWidth, (h.y1 - h.y0) * innerHeight] }, id)
  ok(name + 'it says to touch it', (await until(() => /Touch/i.test(document.querySelector('#say').textContent))) && !(await spot('menu')), await said())
  await tap(0.8, 0.12)
  ok(name + 'a touch takes the camera', await S(() => D.hands.last === 'touch'))
  await slide([0.2, 0.7], [0.2, 0.55], 500)
  ok(name + 'left thumb up: forward', await S(() => !D.sim.auto && D.sim.mz > 0.4))
  await touch('touchEnd')
  await wait(400)
  const yaw = await S(() => D.sim.yaw)
  await slide([0.7, 0.5], [0.9, 0.5], 300)
  await touch('touchEnd')
  await wait(200)
  ok(name + 'right thumb to the right: looks right', await S((y) => D.sim.yaw > y + 0.02, yaw))
  await S(() => (D.sim.zoom = 45))
  await touch('touchStart', [0.65, 0.5], [0.75, 0.5])
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', [0.65 - 0.015 * i, 0.5], [0.75 + 0.03 * i, 0.5])
    await wait(30)
  }
  await touch('touchEnd')
  ok(name + 'two fingers apart: closer', await S(() => D.sim.zoom < 40), await S(() => D.sim.zoom))
  await S(() => {
    D.sim.cut('day', 'man')
    D.sim.hand(true)
  })
  await wait(120)
  for (const id of ['menu', 'ask']) {
    const b = await spot(id === 'ask' ? 'ask' : id)
    ok(name + id + ' has a button big enough for a finger', b && b[2] >= 44 && b[3] >= 36, b)
  }
  const pads = await S(() => D.rec.deck.hits.filter((h) => h.id === 'ask').at(-1)),
    him = await S(() => { const f = D.sim.who.joint(9), m = D.sim.pose(0).invert().elements, v = [0, 1, 2].map((r) => m[r] * f[0] + m[4 + r] * f[1] + m[8 + r] * f[2] + m[12 + r]), [tx, ty] = D.rec.view(D.sim.fov); return [0.5 + v[0] / -v[2] / tx / 2, 0.5 - v[1] / -v[2] / ty / 2] })
  await tap(...him)
  ok(name + 'a tap on him asks', await S(() => D.sim.talk.busy), him)
  await S(() => D.sim.talk.hush())
  await wait(500)
  await tap((pads.x0 + pads.x1) / 2, (pads.y0 + pads.y1) / 2)
  ok(name + 'so does the button', await S(() => D.sim.talk.busy))
  await S(() => D.sim.talk.hush())
  await S(() => D.sim.cut('night', 'man'))
  await S(() => D.sim.hand(true))
  await wait(120)
  await tap(...(await spot('light')).slice(0, 2))
  ok(name + 'the light has one at night', await S(() => D.sim.light === 0))
  await tap(...(await spot('menu')).slice(0, 2))
  ok(name + 'Menu opens it', await S(() => D.menu.page === 'main'))
  const row = await spot('time')
  ok(name + 'its rows are as high as there is room', row[3] >= (height > 500 ? 30 : 18), row[3])
  await tap(...row.slice(0, 2))
  ok(name + 'a tap on a row changes it', await S(() => D.sim.time === 'day' && D.menu.open))
  await tap(...(await spot('set')).slice(0, 2))
  ok(name + 'settings', await S(() => D.menu.page === 'set'))
  await tap(...(await spot('back')).slice(0, 2))
  await tap(...(await spot('keys')).slice(0, 2))
  ok(name + 'how to film, for fingers', await S(() => !document.querySelector('#keys').hidden && /left thumb/i.test(document.querySelector('#notes').textContent)))
  const fits = await S(() => { const s = document.querySelector('#keys .sheet').getBoundingClientRect(); return s.left >= 0 && s.right <= innerWidth && s.top >= 0 })
  ok(name + 'and it fits', fits)
  await S(() => (document.querySelector('#keys').scrollTop = 0))
  await touch('touchStart', [0.5, 0.2])
  for (let i = 1; i <= 6; i++) await touch('touchMove', [0.5, 0.2 + i * (height > 500 ? 0.05 : 0.09)])
  await touch('touchEnd')
  await wait(100)
  ok(name + 'swiped away', await S(() => document.querySelector('#keys').hidden && D.menu.open))
  await touch('touchStart', [0.5, 0.2])
  for (let i = 1; i <= 6; i++) await touch('touchMove', [0.5, 0.2 + i * (height > 500 ? 0.05 : 0.09)])
  await touch('touchEnd')
  await wait(100)
  ok(name + 'the menu, too', await S(() => !D.menu.open))
  ok(name + 'nothing went wrong', !errors.length, errors)
  await browser.close()
}

// ---------------------------------------------------------------- words
for (const lang of ['en-XA', 'zh-XC', 'ar-XB']) {
  const { browser, S, errors, wait } = await session({ width: 960, height: 540, query: '?lang=' + lang })
  await S(() => D.hands.on.open())
  await wait(80)
  const r = await S(() => ({ dir: document.documentElement.dir, rows: D.menu.look.rows.map((r) => r.label + (r.value ? ' = ' + r.value : '')) }))
  ok(`${lang}: the menu is all in it`, lang === 'en-XA' ? r.rows.every((x) => /[^\x20-\x7e]/.test(x)) : r.rows.length === 10, r.rows)
  if (lang === 'ar-XB') ok('ar-XB: from right to left', await S(() => D.rec.deck.hits.find((h) => h.id === 'panel').x1 > 0.9 && document.querySelector('#about').dir === 'rtl'))
  await S(() => D.menu.on.read('about'))
  ok(`${lang}: nothing missing in the text`, await S((l) => [...document.querySelectorAll('#about [data-line]')].every((e) => e.textContent.trim() && (l !== 'en-XA' || e.dataset.line.startsWith('dev.') || /[^\x20-\x7e’“”—–]/.test(e.textContent))), lang))
  ok(`${lang}: nothing went wrong`, !errors.length, errors)
  await browser.close()
}

// ---------------------------------------------------------------- where it can't run
for (const [what, before, says] of [
  ['no WebGPU', () => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }), /doesn’t have it|secure pages/],
  ['no graphics card', () => (GPU.prototype.requestAdapter = async () => null), /found no graphics card/],
]) {
  const { browser, S, errors } = await session({ width: 960, height: 540, before })
  const r = await S(() => [document.querySelector('#msg').hidden, document.querySelector('#msg').textContent])
  ok(`${what}: it says so in plain words`, !r[0] && /needs WebGPU/.test(r[1]) && says.test(r[1]), r)
  ok(`${what}: nothing went wrong`, !errors.length, errors)
  await browser.close()
}
clearTimeout(giveUp)
console.log(bad ? `${bad} of ${good + bad} wrong` : `controls: all ${good} right`)
process.exit(bad ? 1 : 0)
