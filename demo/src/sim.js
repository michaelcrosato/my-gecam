import * as THREE from 'three/webgpu'

// The person holding the camera, and which recording is on the tape. Left alone it films by itself; touch it and it's yours.
const S = 0.46875,
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  ease = (cur, to, rate, dt) => to + (cur - to) * Math.exp(-rate * dt),
  sm = (t) => t * t * (3 - 2 * t),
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
// where the recordings hold up: this is the space the original cameras stood in, in metres
const KITCHEN = { x: [-0.47, 0.47], y: [-0.14, 0.13], z: [0.42, 0.92], yaw: [-0.95, 1.05], pitch: [-0.75, 0.42], pace: 0.42, near: 13 },
  OUTSIDE = { x: [-2.3, 2.3], y: [0.75, 2.0], z: [0.75, 4.0], yaw: [-1.25, 1.25], pitch: [-0.75, 0.42], pace: 1.25, near: 13 }
export const BOX = { day: KITCHEN, night: KITCHEN, yard: OUTSIDE, lamp: OUTSIDE }
// second, eye x y z, looking at x y z (in the yard: measured from his chest), angle of view across
const PATHS = {
  day: [
    [
      [0, 0.03, 0.03, 0.88, 0.06, -0.13, -0.36, 45],
      [2.2, 0.02, 0.03, 0.87, 0.05, -0.14, -0.36, 45],
      [4.3, 0.0, 0.0, 0.8, 0.0, -0.3, -0.22, 23],
      [6.2, -0.03, 0.0, 0.78, 0.0, -0.32, -0.22, 21],
      [7.8, -0.08, 0.02, 0.8, 0.12, -0.03, -0.34, 27],
      [9.6, -0.1, 0.03, 0.84, 0.1, -0.1, -0.36, 42],
    ],
    [
      [0, -0.36, 0.06, 0.62, 0.1, -0.05, -0.36, 38],
      [2.6, -0.3, 0.05, 0.62, 0.08, -0.12, -0.34, 36],
      [4.6, -0.05, 0.02, 0.62, 0.42, -0.08, -0.4, 40],
      [6.0, 0.1, 0.0, 0.62, 0.36, -0.2, -0.3, 36],
      [7.6, 0.2, -0.02, 0.62, 0.0, -0.3, -0.22, 28],
      [9.6, 0.24, -0.02, 0.64, 0.04, -0.22, -0.3, 34],
    ],
  ],
  night: [
    [
      [0, -0.04, 0.04, 0.9, 0.04, -0.2, -0.42, 45],
      [2.0, -0.03, 0.03, 0.88, 0.04, -0.24, -0.4, 44],
      [3.6, 0.0, 0.02, 0.8, 0.0, -0.4, -0.24, 28],
      [6.0, 0.03, 0.02, 0.78, 0.0, -0.4, -0.24, 26],
      [7.6, 0.05, 0.02, 0.82, 0.05, -0.1, -0.4, 34],
      [10, 0.06, 0.03, 0.88, 0.03, -0.22, -0.4, 44],
    ],
    [
      [0, 0.36, 0.0, 0.62, 0.06, -0.16, -0.4, 40],
      [2.8, 0.32, 0.02, 0.6, 0.0, -0.34, -0.24, 30],
      [5.2, 0.22, 0.03, 0.58, -0.02, -0.38, -0.24, 30],
      [7.0, 0.05, 0.02, 0.62, 0.05, -0.12, -0.4, 36],
      [10, -0.12, 0.02, 0.68, 0.04, -0.18, -0.4, 40],
    ],
  ],
  yard: [
    [
      [0, 0.35, 1.52, 2.9, 0.0, -0.2, 0, 45],
      [4.5, 0.32, 1.52, 2.75, 0.0, -0.16, 0, 43],
      [8, 0.28, 1.52, 2.3, 0.02, 0.12, 0, 27],
      [11.8, 0.26, 1.52, 2.25, 0.02, 0.1, 0, 26],
      [13.6, 0.24, 1.52, 2.4, 0.95, 0.75, -1.6, 42],
      [15.4, 0.22, 1.52, 2.5, 0.8, 0.6, -1.6, 42],
      [17.4, 0.2, 1.52, 2.4, 0.0, 0.0, 0, 33],
      [21.5, 0.1, 1.52, 2.8, 0.0, -0.18, 0, 44],
      [26, -0.25, 1.54, 3.05, 0.0, -0.22, 0, 45],
      [30, -0.6, 1.54, 2.8, 0.0, -0.05, 0, 37],
      [34, -0.75, 1.53, 2.45, 0.0, 0.1, 0, 28],
      [38, -0.75, 1.53, 2.4, 0.0, 0.1, 0, 27],
    ],
    [
      [0, -1.05, 1.5, 1.95, 0.0, 0.08, 0, 38],
      [6.5, -0.85, 1.5, 1.9, 0.0, 0.1, 0, 36],
      [9.5, -0.5, 1.52, 1.95, 0.0, -0.08, 0, 42],
      [13, -0.3, 1.52, 2.0, 1.1, 0.35, -1.2, 45],
      [15.5, -0.2, 1.52, 2.1, 0.9, 0.3, -1.2, 45],
      [18, 0.0, 1.52, 2.4, 0.0, -0.05, 0, 38],
      [23, 0.3, 1.53, 2.9, 0.0, -0.2, 0, 45],
      [29, 0.1, 1.52, 2.9, 0.0, -0.12, 0, 42],
      [33, -0.2, 1.5, 2.6, 0.0, 0.08, 0, 30],
      [38, -0.3, 1.5, 2.5, 0.0, 0.1, 0, 28],
    ],
  ],
}
PATHS.lamp = PATHS.yard.slice().reverse()
// what the light was like. white: how bright white paper is there, in candela per square metre
export const LOOKS = {
  day: { white: 260, spark: 2.2, from: 0.86, boost: [1.3, 1.36, 1.44], meter: [0.2, 0.03, 0.12], maxGain: 1 / 30, glare: 0.075, smear: 0.0006, wb: [0.97, 1.0, 1.05], stop: 3.2, at: new Date(1993, 9, 16, 14, 7, 31), date: 'OCT.16.1993', eye: [0, 0.47, 0, 0.136] },
  night: { white: 62, spark: 0.5, from: 0.95, boost: [3.4, 2.1, 1.6], meter: [0.15, 0.035, 0.12], maxGain: 1 / 26, glare: 0.085, smear: 0.0011, wb: [0.86, 1.0, 1.2], stop: 1.7, at: new Date(1993, 9, 16, 19, 52, 4), date: 'OCT.16.1993', eye: [0, 0.47, 0, 0.136] },
  // the same man and the same place at a quarter to midnight, with nothing but the lamp on top of the camera
  lamp: { white: 58, spark: 0.4, from: 0.95, boost: [0, 0, 0], meter: [0.17, 0.035, 0.12], maxGain: 1 / 24, glare: 0.085, smear: 0.0008, wb: [0.80, 1.0, 1.5], stop: 1.6, at: new Date(1991, 8, 4, 23, 46, 51), date: 'SEP. 4.1991', eye: [0, 2.0, 1.4, 0.65], tintA: [1.1, 1.0, 0.88], tintB: [0.95, 0.95, 0.97], lamp: { at: [0.13, 0.12, 0.05], aim: [-0.04, -0.03, -1], power: 6.2, cone: 0.80, color: [1.0, 0.80, 0.56], ambient: 0.006 } },
  yard: { white: 900, spark: 0.6, from: 0.9, boost: [1.5, 1.4, 1.25], meter: [0.2, 0.03, 0.12], maxGain: 1 / 60, glare: 0.07, smear: 0.0003, wb: [1.0, 1.0, 1.0], stop: 4.5, at: new Date(1991, 8, 4, 16, 38, 12), date: 'SEP. 4.1991', eye: [0, 2.0, 1.4, 0.65], tintA: [1.13, 1.0, 0.86], tintB: [0.93, 0.92, 0.93] },
}
const LEN = 10

// the recordings a copy of this page holds, in the order they play
const ALL = ['yard', 'lamp', 'day', 'night']

export class Sim {
  constructor(meta, who) {
    this.meta = meta
    this.who = who
    this.mask = true
    this.dt = 1 / 60
    this.t = 0
    this.jolt = 1
    this.input = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 0 }
    this.turn = [0, 0]
    this.idle = 99
    this.auto = true
    this.calm = 1
    this.n = 0
    this.fov = 45
    this.focus = 1.1
    this.lens = 0.001
    this.zoom = 45
    this.events = []
    this.order = ALL.filter((k) => meta[k === 'lamp' ? 'yard' : k])
    this.play(this.order[0], 0)
  }
  play(name, path = this.n) {
    const was = this.box
    this.name = name
    this.out = name === 'yard' || name === 'lamp'
    this.scene = this.out ? 'yard' : name
    this.look = LOOKS[name]
    this.path = PATHS[name][path % PATHS[name].length]
    this.c = 0
    this.t0 = this.meta[name]?.t0 ?? 0
    this.box = BOX[name]
    this.sent = 0
    if (name === 'yard' || name === 'lamp') {
      this.who.start()
      this.who.step(1 / 60, this.path[0].slice(1, 4))
    }
    this.took = this.t
    this.jolt = 1
    this.cut = true
    if (this.auto) {
      const k = this.key(0)
      this.eye = k.eye
      this.aim(k.at, 1e9, 1)
      this.vy = this.vp = 0
      this.zoom = k.fov
    } else if (was !== this.box) {
      // somewhere else altogether: start where the picture makes sense
      const k = this.key(0)
      this.eye = k.eye
      this.aim(k.at, 1e9, 1)
      this.zoom = k.fov
    }
    this.events.push('cut')
  }
  next() {
    const i = this.order.indexOf(this.name) + 1
    if (i === this.order.length) this.n++
    this.play(this.order[i % this.order.length])
  }
  key(t) {
    const P = this.path
    let i = 0
    while (i < P.length - 2 && t > P[i + 1][0]) i++
    const a = P[i],
      b = P[i + 1],
      w = sm(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)),
      v = a.map((x, j) => x + (b[j] - x) * w)
    if (this.out) { const c = this.who.joint(9); return { eye: [v[1], v[2], v[3]], at: [c[0] + v[4], c[1] + v[5], c[2] + v[6]], fov: v[7] } }
    return { eye: [v[1], v[2], v[3]], at: [v[4], v[5], v[6]], fov: v[7] }
  }
  aim(at, rate, dt) {
    const d = [at[0] - this.eye[0], at[1] - this.eye[1], at[2] - this.eye[2]],
      yaw = Math.atan2(d[0], -d[2]),
      pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]))
    if (rate > 1e6) {
      this.yaw = yaw
      this.pitch = pitch
    } else {
      // a person's arms: gets there a little late and settles
      this.vy += ((yaw - this.yaw) * 34 - this.vy * 9.6) * dt
      this.vp += ((pitch - this.pitch) * 34 - this.vp * 9.6) * dt
      this.yaw += this.vy * dt
      this.pitch += this.vp * dt
    }
  }
  // clip time, 0 to 1 over the recording's ten seconds, some moments from now
  clip(tau = 0) {
    if (this.out) return 1 + tau / this.dt
    return this.t0 + (this.c + tau) / LEN
  }
  get length() {
    if (this.out) return 37.6
    return (1 - this.t0) * LEN - 0.05
  }
  face() {
    if (this.out) { const w = 0.006, a = this.who.joint(15, 0, 0.075, 0.07); return { at: a.map((v, j) => v + w * noise(this.t * 1.3, 60 + j)), r: this.mask ? 0.122 + 0.004 * noise(this.t * 0.8, 66) : 0 } }
    // whoever hid the face followed it by hand, a little late and not quite steady
    const H = this.meta[this.name].head,
      q = clamp(this.clip(0) - 0.006, 0, 1) * (H.length - 1),
      i = Math.min(H.length - 2, Math.floor(q)),
      f = q - i,
      w = 0.004
    return {
      at: H[i].map((v, j) => v + (H[i + 1][j] - v) * f + w * noise(this.t * 1.3, 60 + j) + (this.name === 'day' ? [-0.012, -0.008, 0.01] : [0, -0.004, 0])[j]),
      r: 0.086 + 0.003 * noise(this.t * 0.8, 66),
    }
  }
  step(dt) {
    this.dt = dt
    this.t += dt
    this.c += dt
    this.prev = this.cur
    if (this.c > this.length) this.next()
    const I = this.input,
      busy = I.x || I.y || I.z || I.yaw || I.pitch || I.zoom || this.turn[0] || this.turn[1]
    this.idle = busy ? 0 : this.idle + dt
    if (busy) this.auto = false
    if (this.idle > 14) this.auto = true
    if (this.out) {
      if (this.auto && !this.sent && this.c > 22.4) { this.sent = 1; this.who.walk(-1.75, 0.2) }
      this.who.step(dt, this.eye)
    }
    if (this.auto) {
      const k = this.key(this.c)
      for (let i = 0; i < 3; i++) this.eye[i] = ease(this.eye[i], k.eye[i], 3.2, dt)
      this.aim(k.at, 5, dt)
      this.zoom = ease(this.zoom, k.fov, 5, dt)
    } else {
      const c = Math.cos(this.yaw),
        s = Math.sin(this.yaw),
        v = this.box.pace * dt
      this.mx = ease(this.mx || 0, I.x, 7, dt)
      this.mz = ease(this.mz || 0, I.z, 7, dt)
      this.my = ease(this.my || 0, I.y, 7, dt)
      this.eye[0] = clamp(this.eye[0] + (this.mx * c + this.mz * s) * v, ...this.box.x)
      this.eye[2] = clamp(this.eye[2] + (this.mx * s - this.mz * c) * v, ...this.box.z)
      this.eye[1] = clamp(this.eye[1] + this.my * v * 0.6, ...this.box.y)
      const g = this.zoom / 45
      this.vy = ease(this.vy, I.yaw * 1.1 * g, 9, dt)
      this.vp = ease(this.vp, I.pitch * 0.9 * g, 9, dt)
      this.ty = (this.ty || 0) + this.turn[0] * g
      this.tp = (this.tp || 0) + this.turn[1] * g
      const e = 1 - Math.exp(-14 * dt),
        a = this.ty * e,
        b = this.tp * e
      this.ty -= a
      this.tp -= b
      this.yaw = clamp(this.yaw + this.vy * dt + a, ...this.box.yaw)
      this.pitch = clamp(this.pitch + this.vp * dt + b, ...this.box.pitch)
      this.vz = ease(this.vz || 0, I.zoom, 8, dt)
      this.zoom = clamp(this.zoom * Math.exp(-this.vz * 0.9 * dt), 13, 45)
    }
    this.turn[0] = this.turn[1] = 0
    this.jolt *= Math.exp(-dt * 4.2)
    this.fov = this.zoom
    // the iris: wider open in the evening, and a longer lens means a bigger hole
    this.lens = Math.min(0.009, 0.0032 / Math.tan((this.fov * Math.PI) / 360) / 2 / this.look.stop)
    this.autofocus(dt)
    const A = this.calm * (0.62 + (0.38 * this.fov) / 45),
      t = this.t
    const cur = {
      a: [
        this.yaw + A * (0.012 * noise(t * 0.45, 1) + 0.0075 * noise(t * 1.5, 2) + 0.0028 * noise(t * 5.5, 3) + 0.0008 * noise(t * 13, 4)),
        this.pitch + A * (0.01 * noise(t * 0.5, 6) + 0.0055 * noise(t * 1.8, 7) + 0.0024 * noise(t * 6.5, 8) + 0.0009 * noise(t * 15, 9)),
        A * (0.014 * noise(t * 0.33, 11) + 0.004 * noise(t * 1.9, 12)),
        this.eye[0] + this.calm * (0.007 * noise(t * 0.5, 14) + 0.002 * noise(t * 2.1, 24)),
        this.eye[1] + this.calm * (0.005 * noise(t * 0.6, 16) + 0.0018 * noise(t * 2.4, 26)),
        this.eye[2] + this.calm * 0.007 * noise(t * 0.4, 18),
      ],
    }
    this.cur = cur
    if (this.cut || !this.prev) this.prev = cur
    this.cut = false
  }
  // hunts for a moment whenever the picture changes a lot, and otherwise sits on what is in the middle
  autofocus(dt) {
    const yard = this.out,
      d = this.name === 'day' ? 1 : 1.06,
      down = clamp((-this.pitch - 0.18) / 0.25, 0, 1),
      side = clamp((this.yaw - 0.42) / 0.12, 0, 1),
      want = yard ? this.range() : ((this.eye[2] + 0.34 - 0.15 * down) * (1 - side) + (this.eye[2] + 0.45) * side) * d + 0.02,
      moved = Math.abs(this.vy || 0) + Math.abs(this.vp || 0) + Math.abs(want - (this.want ?? want)) * 6
    this.want = ease(this.want ?? want, want, 2.5, dt)
    this.hunt = Math.max(0, (this.hunt ?? 0.5) - dt)
    if (this.cut) this.hunt = 0.75
    else if (moved > 0.5 && this.hunt === 0 && this.t - (this.lastHunt || -9) > 3.2) {
      this.hunt = 0.8
      this.lastHunt = this.t
    }
    const k = this.hunt
    this.focus = clamp(ease(this.focus, this.want * (1 + 0.42 * Math.sin(k * 9.5) * k), 7, dt), 0.25, 9)
  }
  // how far away he is, if he is anywhere near the middle of the picture; otherwise the engine behind him
  range() {
    const c = this.who.joint(9), x = c[0] - this.eye[0], z = c[2] - this.eye[2], r = Math.hypot(x, z), off = Math.abs(Math.atan2(Math.sin(Math.atan2(x, -z) - this.yaw), Math.cos(Math.atan2(x, -z) - this.yaw))), w = clamp((off - this.fov * 0.0058) / 0.08, 0, 1)
    return r * (1 - w) + Math.min(6, (this.eye[2] + 2.2) / Math.max(0.3, Math.cos(this.yaw))) * w
  }
  // where the camera was at one instant while the shutter was open: k = -1 is a picture ago, 0 is now
  pose(k) {
    const w = 1 + k,
      a = this.prev.a,
      b = this.cur.a,
      A = b.map((v, i) => a[i] + (v - a[i]) * w)
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(A[1], -A[0], A[2], 'YXZ')).setPosition(A[3], A[4], A[5])
  }
  // what the sorter needs to know
  view(slack = 0.004, ahead = 0) {
    const e = this.pose(0).elements,
      k = Math.tan((this.fov * Math.PI) / 360) * 1.12
    return [e[12], e[13], e[14], e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10], k, k * 0.75, this.clip(ahead), slack]
  }
}
