import * as THREE from 'three/webgpu'
import { Talk } from './talk.js'

// Whoever holds the camera, and what is in front of it. Left alone it films by itself and asks the questions; touch anything and it's yours.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  ease = (cur, to, rate, dt) => to + (cur - to) * Math.exp(-rate * dt),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  h = (n) => {
    const s = Math.sin(n * 127.1) * 43758.5453
    return s - Math.floor(s)
  },
  noise = (t, s) => {
    const i = Math.floor(t),
      f = t - i,
      u = f * f * (3 - 2 * f)
    return (h(i + s * 31.7) * (1 - u) + h(i + 1 + s * 31.7) * u) * 2 - 1
  }
// where the scan of the yard holds up, in metres: the space one can walk about in
export const YARD = { x: [-2.3, 2.3], y: [0.75, 2.0], z: [0.75, 4.0], yaw: [-1.25, 1.25], pitch: [-0.75, 0.42], pace: 1.25 }
// the cab of the engine, where its light goes on
const CAB = [4.4, 2.75, -2.1]
export const WAIT = 10 // seconds without a touch, and it films by itself again

// what the light is like. white: how bright white paper is there, in candela per square metre
export const LOOKS = {
  day: { white: 900, spark: 0.6, from: 0.9, boost: [1.5, 1.4, 1.25], meter: [0.2, 0.03, 0.12], maxGain: 1 / 60, glare: 0.07, smear: 0.0003, wb: [1.0, 1.0, 1.0], stop: 4.5, at: new Date(1991, 8, 4, 16, 38, 12), date: 'SEP. 4.1991', eye: [0, 2.0, 1.4, 0.65], tintA: [1.13, 1.0, 0.86], tintB: [0.93, 0.92, 0.93] },
  // the same place just before midnight, with nothing but the lamp on top of the camera
  night: { white: 58, spark: 0.4, from: 0.95, boost: [0, 0, 0], meter: [0.17, 0.035, 0.12], maxGain: 1 / 24, glare: 0.085, smear: 0.0008, wb: [0.8, 1.0, 1.5], stop: 1.6, at: new Date(1991, 8, 4, 23, 43, 51), date: 'SEP. 4.1991', eye: [0, 2.0, 1.4, 0.65], tintA: [1.1, 1.0, 0.88], tintB: [0.95, 0.95, 0.97], lamp: { at: [0.13, 0.12, 0.05], aim: [-0.04, -0.03, -1], power: 6.2, cone: 0.8, color: [1.0, 0.8, 0.56], ambient: 0.0075 } },
}
// How the camera stands to whoever is talking when nobody else holds it: how far away, how far round, how high, what is in the middle (measured
// from the chest), the angle of view, and how it drifts while it looks.
const SHOTS = [
  { r: 2.85, a: 0.1, y: 1.52, x: 0, up: -0.18, fov: 45, dr: -0.03, da: 0 },
  { r: 2.25, a: 0.12, y: 1.53, x: 0.02, up: 0.13, fov: 27, dr: 0, da: 0.004 },
  { r: 2.1, a: 0.66, y: 1.5, x: 0, up: 0.04, fov: 41, dr: 0, da: -0.03 },
  { r: 2.4, a: -0.14, y: 1.52, x: 0, up: -0.3, fov: 24, dr: 0, da: 0 },
  { r: 3.1, a: -0.32, y: 1.56, x: 0, up: -0.2, fov: 45, dr: -0.04, da: 0.02 },
  { r: 2.0, a: -0.5, y: 1.5, x: 0, up: 0.13, fov: 30, dr: 0, da: 0.02 },
]

export class Sim {
  // people: { man, woman }, two Bodies; words: the lines of the interview (talk.js)
  constructor(people, words) {
    this.people = people
    this.masks = { man: true, woman: false } // he asked not to be recognised, she didn't mind
    this.t = 0
    this.dt = 1 / 60
    this.input = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 0, frame: false }
    this.turn = [0, 0]
    this.auto = true
    this.asks = true // nobody there to ask: then it does
    this.idle = 99
    this.calm = 1 // how much the hands shake, 1 is a person's
    this.follow = false // keep whoever it is in the picture while one walks
    this.fov = this.zoom = 45
    this.focus = 1.1
    this.lens = 0.001
    this.light = 1
    this.lit = 1
    this.engine = 0 // how much the engine behind them is running
    this.engineTo = 0
    this.bits = 0 // what it is made of: 1 is whoever it is in beads, 2 everything
    this.shown = 0
    this.events = []
    this.tan = (fov) => [Math.tan((fov * Math.PI) / 360), Math.tan((fov * Math.PI) / 360) * 0.75]
    this.talk = new Talk(words, {
      walking: () => this.who.walking,
      said: (line) => this.events.push('said:' + line),
      does: (o) => {
        if (o.walk) this.who.walk(...o.walk)
        if (o.shrug) this.who.shrug()
        if ('engine' in o) this.run(o.engine)
        if (o.cut) this.cut(...o.cut)
      },
    })
    this.cut('day', 'man')
  }
  get mask() {
    return this.masks[this.name]
  }
  set mask(v) {
    this.masks[this.name] = v
  }
  // somewhere else on the tape: another hour, or somebody else
  cut(time, name = this.name, shot = 0) {
    this.time = time
    this.name = name
    this.who = this.people[name]
    this.look = LOOKS[time]
    this.who.start()
    this.who.step(1 / 60, [0.35, 1.52, 2.9])
    this.talk.reset(name, time)
    this.engine = this.engineTo = 0
    this.c = 0
    this.take = (this.take || 0) + 1
    this.jolt = 1
    this.fresh = true
    this.shot = shot
    this.shotT = 0
    const k = this.frame()
    this.eye = k.eye
    this.v = [0, 0, 0]
    this.zoom = k.fov
    this.aim(k.at, 1e9, 1)
    this.vy = this.vp = this.ty = this.tp = 0
    this.events.push('cut')
  }
  run(on) {
    if (on && !this.engineTo) this.events.push('engine')
    if (!on && this.engineTo) this.events.push('engine off')
    this.engineTo = on ? 1 : 0
    this.engineT = 0
  }
  // where the camera would be for the shot it is in
  frame() {
    const c = this.who.joint(9)
    if (this.gaze > 0) return { eye: [c[0] - 1.1, 1.55, c[2] + 2.5], at: [CAB[0] - 0.5, CAB[1] - 0.35, CAB[2]], fov: 40 }
    const s = this.who.walking ? { ...SHOTS[4], r: 3.3 } : SHOTS[this.shot % SHOTS.length],
      r = Math.max(1.7, s.r + s.dr * this.shotT),
      a = s.a + s.da * this.shotT,
      // however wide and low the picture is, there is some air above the head
      hair = this.who.skull(0, 0.19, 0)[1],
      // and in a tall one it is the engine that fills the room, more than the ground
      tall = clamp(1 - this.tan(45)[0] / this.tan(45)[1], 0, 1),
      fov = s.fov * (1 - 0.2 * tall)
    return {
      eye: [clamp(c[0] + r * Math.sin(a), ...YARD.x), s.y, clamp(c[2] + r * Math.cos(a), ...YARD.z)],
      at: [c[0] + s.x, Math.max(c[1] + s.up + 0.34 * tall, hair - 0.78 * r * this.tan(fov)[1]), c[2]],
      fov,
    }
  }
  aim(at, rate, dt) {
    const d = [at[0] - this.eye[0], at[1] - this.eye[1], at[2] - this.eye[2]],
      yaw = Math.atan2(d[0], -d[2]),
      pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]))
    if (rate > 1e6) {
      this.yaw = yaw
      this.pitch = pitch
      return
    }
    // a person's arms: gets there a little late and settles
    this.vy += (wrap(yaw - this.yaw) * 34 * rate - this.vy * 9.6) * dt
    this.vp += ((pitch - this.pitch) * 34 * rate - this.vp * 9.6) * dt
    this.yaw += this.vy * dt
    this.pitch += this.vp * dt
  }
  face() {
    const w = 0.006,
      a = this.who.skull(0, 0.075, 0.07)
    // whoever hid the face followed it by hand, not quite steadily
    return { at: a.map((v, j) => v + w * noise(this.t * 1.3, 60 + j)), r: this.mask && this.bits < 0.5 ? 0.122 + 0.004 * noise(this.t * 0.8, 66) : 0 }
  }
  // is somebody at the controls right now?
  get busy() {
    const I = this.input
    return !!(I.x || I.y || I.z || I.yaw || I.pitch || I.zoom || I.frame || this.turn[0] || this.turn[1])
  }
  // the camera is taken out of its own hands, or given back
  hand(yours) {
    if (this.auto !== yours) return
    this.auto = !yours
    this.idle = 0
    if (yours) this.vy = this.vp = this.ty = this.tp = 0
    else this.shotT = 99
  }
  step(dt) {
    this.dt = dt
    this.t += dt
    this.c += dt
    this.prev = this.cur
    if (this.busy) {
      this.idle = 0
      this.hand(true)
    } else this.idle += dt
    const { talk, who } = this,
      was = talk.busy
    talk.step(dt)
    if (this.asks && this.auto && !talk.busy && talk.rest > (talk.asked.size && this.c > 6 ? 2.6 : 1.9)) talk.ask()
    // the engine: it turns over a few times, catches, and shakes everything a little
    this.engineT = (this.engineT || 0) + dt
    const e = this.engineT,
      caught = this.engineTo ? clamp((e - 2.5) / 2.2, 0, 1) : 0
    this.engine = ease(this.engine, caught, this.engineTo ? 3 : 0.7, dt)
    const crank = this.engineTo && e < 2.5 ? Math.max(0, Math.sin(e * 9.5)) * 0.12 : 0,
      on = this.engine + crank
    who.glow = [...CAB, this.time === 'night' ? 16 * on * (0.82 + 0.18 * noise(this.t * 9, 80)) * (e < 3.4 && noise(this.t * 14, 81) > 0.35 ? 0.35 : 1) : 0]
    who.mind = this.engineTo && e > 0.35 && e < 4.4 ? CAB : null
    this.gaze = this.auto && this.engineTo && e > 1.2 && e < 5.6 ? 1 : 0
    this.bits += clamp(this.shown - this.bits, -2.4 * dt, 1.5 * dt)
    who.bits = [Math.min(1, this.bits), Math.max(0, this.bits - 1)]
    who.step(dt, this.eye, talk.voice)
    this.lit = ease(this.lit, this.light, this.light ? 9 : 26, dt)
    if (this.auto) {
      this.shotT += dt
      // another angle now and then, and never in the middle of being asked something
      if (this.shotT > 6.4 + 2.2 * h(this.shot + this.take * 7) && (!was || talk.line?.[0] !== 'q')) {
        this.shot++
        this.shotT = 0
      }
      const k = this.frame()
      for (let i = 0; i < 3; i++) {
        this.v[i] += ((k.eye[i] - this.eye[i]) * 2.4 - this.v[i] * 3.0) * dt
        this.v[i] = clamp(this.v[i], -0.85, 0.85)
        this.eye[i] += this.v[i] * dt
      }
      this.aim(k.at, this.gaze ? 0.35 : 0.55, dt)
      this.vz = ease(this.vz || 0, clamp(Math.log(this.zoom / k.fov) * 2.2, -0.8, 0.8), 4, dt)
      this.zoom *= Math.exp(-this.vz * dt)
      this.mx = this.mz = this.my = 0
    } else this.drive(dt)
    this.yaw = clamp(this.yaw, ...YARD.yaw)
    this.pitch = clamp(this.pitch, ...YARD.pitch)
    this.turn[0] = this.turn[1] = 0
    this.jolt *= Math.exp(-dt * 4.2)
    this.fov = this.zoom
    // the iris: wider open at night, and a longer lens means a bigger hole
    this.lens = Math.min(0.009, 0.0032 / Math.tan((this.fov * Math.PI) / 360) / 2 / this.look.stop)
    this.autofocus(dt)
    const walk = Math.hypot(this.mx || 0, this.mz || 0),
      A = this.calm * (0.62 + (0.38 * this.fov) / 45),
      t = this.t,
      S = this.calm * walk, // every step goes through the arms into the picture
      f = t * 11.4,
      q = this.engine * 0.0016 * Math.min(1, 0.35 + this.calm)
    this.strides = (this.strides || 0) + walk * dt * 1.81
    this.cur = {
      a: [
        this.yaw + A * (0.012 * noise(t * 0.45, 1) + 0.0075 * noise(t * 1.5, 2) + 0.0028 * noise(t * 5.5, 3) + 0.0008 * noise(t * 13, 4)) + S * 0.005 * Math.sin(f * 0.5) + q * noise(t * 23, 31),
        this.pitch + A * (0.01 * noise(t * 0.5, 6) + 0.0055 * noise(t * 1.8, 7) + 0.0024 * noise(t * 6.5, 8) + 0.0009 * noise(t * 15, 9)) + S * 0.007 * Math.sin(f) + q * noise(t * 26, 32),
        A * (0.014 * noise(t * 0.33, 11) + 0.004 * noise(t * 1.9, 12)) + S * 0.004 * Math.sin(f * 0.5 + 0.8),
        this.eye[0] + this.calm * (0.007 * noise(t * 0.5, 14) + 0.002 * noise(t * 2.1, 24)),
        this.eye[1] + this.calm * (0.005 * noise(t * 0.6, 16) + 0.0018 * noise(t * 2.4, 26)) + S * 0.012 * Math.sin(f + 0.5) + q * 0.6 * noise(t * 29, 33),
        this.eye[2] + this.calm * 0.007 * noise(t * 0.4, 18),
      ],
    }
    if (this.fresh || !this.prev) this.prev = this.cur
    this.fresh = false
  }
  // yours
  drive(dt) {
    const I = this.input,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      v = YARD.pace * dt
    this.mx = ease(this.mx || 0, I.x, 9, dt)
    this.mz = ease(this.mz || 0, I.z, 9, dt)
    this.my = ease(this.my || 0, I.y, 9, dt)
    const was = [this.eye[0], this.eye[2]]
    this.eye[0] = clamp(this.eye[0] + (this.mx * c + this.mz * s) * v, ...YARD.x)
    this.eye[2] = clamp(this.eye[2] + (this.mx * s - this.mz * c) * v, ...YARD.z)
    this.eye[1] = clamp(this.eye[1] + this.my * v * 0.6, ...YARD.y)
    // nobody walks through anybody
    const dx = this.eye[0] - this.who.at[0],
      dz = this.eye[2] - this.who.at[1],
      near = Math.hypot(dx, dz)
    if (near < 0.72) {
      this.eye[0] = this.who.at[0] + (dx / near) * 0.72
      this.eye[2] = this.who.at[1] + (dz / near) * 0.72
    }
    this.moved = Math.hypot(this.eye[0] - was[0], this.eye[2] - was[1]) / dt
    const g = this.zoom / 45,
      hands = I.yaw || I.pitch || this.turn[0] || this.turn[1] || Math.abs(this.ty) > 0.002 || Math.abs(this.tp) > 0.002
    this.still = hands ? 0 : (this.still || 0) + dt
    // held on them: while the button is down, or while one walks and the other hand has nothing to say about it
    if (I.frame || (this.follow && this.still > 0.25 && (Math.hypot(I.x, I.z) > 0.05 || this.who.walking))) {
      const f = this.who.joint(9),
        up = this.zoom < 32 ? 0.16 : -0.02
      this.aim([f[0], f[1] + up, f[2]], I.frame ? 1 : 0.45, dt)
      this.ty = this.tp = 0
    } else {
      this.vy = ease(this.vy, I.yaw * 1.55 * g, 11, dt)
      this.vp = ease(this.vp, I.pitch * 1.15 * g, 11, dt)
      this.ty += this.turn[0] * g
      this.tp += this.turn[1] * g
      const e = 1 - Math.exp(-22 * dt),
        a = this.ty * e,
        b = this.tp * e
      this.ty -= a
      this.tp -= b
      this.yaw += this.vy * dt + a
      this.pitch += this.vp * dt + b
    }
    this.vz = ease(this.vz || 0, I.zoom, 8, dt)
    this.zoom = clamp(this.zoom * Math.exp(-this.vz * 1.15 * dt), 13, 45)
  }
  zoomBy(k) {
    this.hand(true)
    this.idle = 0
    this.zoom = clamp(this.zoom / k, 13, 45)
  }
  // hunts for a moment whenever the picture changes a lot, and otherwise sits on what is in the middle
  autofocus(dt) {
    const want = this.range(),
      moved = Math.abs(this.vy || 0) + Math.abs(this.vp || 0) + Math.abs(want - (this.want ?? want)) * 6
    this.want = ease(this.want ?? want, want, 2.5, dt)
    this.hunt = Math.max(0, (this.hunt ?? 0.5) - dt)
    if (this.fresh) this.hunt = 0.75
    else if (moved > 0.5 && this.hunt === 0 && this.t - (this.lastHunt || -9) > 3.2) {
      this.hunt = 0.8
      this.lastHunt = this.t
    }
    const k = this.hunt
    this.focus = clamp(ease(this.focus, this.want * (1 + 0.42 * Math.sin(k * 9.5) * k), 7, dt), 0.25, 9)
  }
  // how far away they are, if they are anywhere near the middle of the picture; otherwise the engine behind them
  range() {
    const c = this.who.joint(9),
      x = c[0] - this.eye[0],
      z = c[2] - this.eye[2],
      r = Math.hypot(x, z),
      off = Math.abs(wrap(Math.atan2(x, -z) - this.yaw)),
      w = clamp((off - this.fov * 0.0058) / 0.08, 0, 1)
    return r * (1 - w) + Math.min(6, (this.eye[2] + 2.2) / Math.max(0.3, Math.cos(this.yaw))) * w
  }
  // where the camera was at one instant while the shutter was open: k = -1 is a picture ago, 0 is now
  pose(k) {
    const w = 1 + k,
      a = this.prev.a,
      A = this.cur.a.map((v, i) => a[i] + (v - a[i]) * w)
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(A[1], -A[0], A[2], 'YXZ')).setPosition(A[3], A[4], A[5])
  }
  // what the sorter needs to know
  view() {
    const e = this.pose(0).elements,
      [x, y] = this.tan(this.fov)
    return [e[12], e[13], e[14], e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10], x * 1.12, y * 1.12]
  }
}
