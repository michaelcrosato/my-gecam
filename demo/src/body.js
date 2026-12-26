import * as THREE from 'three/webgpu'

// Somebody you can tell what to do. His shape and clothes came from one picture; the movements are recorded ones from the engine's
// library, and need no changes because both skeletons rest in the same pose.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (c, t, r, dt) => t + (c - t) * Math.exp(-r * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), sm = (t) => t * t * (3 - 2 * t)
const TALK = [['m_gestic_talk_nervous_01', 0.4], ['m_gestic_talk_neutral_01', 4.6], ['m_gestic_talk_neutral_02', 3.2], ['m_gestic_talk_relaxed_01', 3]]   // and where each gets going
// what keeps the sky off the ground: joint, how far along towards the next one, radius
const BALLS = [[10, 0, 0.085], [11, 0, 0.085], [7, 0, 0.075], [8, 0, 0.075], [4, 0, 0.09], [5, 0, 0.09], [0, 0, 0.19], [6, 0, 0.21], [9, 0, 0.21], [15, 0, 0.12]]

// his limbs as capsules, for shadows, a little thinner than he is so that no dark rim shows round him: from joint, to joint, radius (the head's second end is above the first)
const LIMBS = [[15, -1, 0.084], [12, 15, 0.052], [9, 12, 0.095], [6, 9, 0.15], [3, 6, 0.15], [0, 3, 0.145], [16, 18, 0.05], [17, 19, 0.05], [18, 20, 0.038], [19, 21, 0.038], [1, 4, 0.082], [2, 5, 0.082], [4, 7, 0.06], [5, 8, 0.06]]

export class Body {
  constructor(d) {
    this.d = d
    this.table = new Float32Array(165 * 3 * 4)
    this.tex = new THREE.DataTexture(this.table, 165, 3, THREE.RGBAFormat, THREE.FloatType)
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter
    this.tex.generateMipmaps = false
    this.cur = new Float32Array(55 * 12)
    this.prev = new Float32Array(55 * 12)
    this.G = Array.from({ length: 55 }, () => new THREE.Matrix4())
    this.q = new Float32Array(220)
    this.hipY = d.J[1] - d.sole
    this.kids = d.J
    this.start()
  }
  start() {
    this.at = [0, 0]
    this.head = 0.12
    this.speed = 0
    this.plan = []
    this.t = 0
    this.look = [0, 0]
    this.mix = [{ name: TALK[0][0], t: TALK[0][1], w: 1 }]
    this.turn = 0
    this.steps = 0
    this.feet = [0, 0]
    this.spot = 0
    this.still = false
    this.fresh = true
  }
  play(name, t = 0) {
    if (this.mix[0].name === name) return
    this.mix.unshift({ name, t, w: 0 })
    if (this.mix.length > 3) this.mix.length = 3
  }
  // the next of three places along the train
  wander() { const S = [[-1.75, 0.2], [1.5, 0.35], [0, 0]]; if (this.walking) this.plan = []; else this.walk(...S[this.spot++ % 3]) }
  // go somewhere on the gravel, then turn to the camera and carry on talking
  walk(x, z) { this.plan = [[x, z]] }
  get walking() { return this.plan.length > 0 }
  ground(x, z) {
    const g = this.g, u = clamp((x - g.x0) / g.step - 0.5, 0, g.n - 1.001), v = clamp((z - g.z0) / g.step - 0.5, 0, g.n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, H = (p, q) => g.h[p * g.n + q]
    return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b
  }
  sample(m, w, out, hips) {
    const c = this.d.moves[m.name], f = ((m.t * 30) % (c.n - 1) + (c.n - 1)) % (c.n - 1), i = Math.floor(f), a = f - i, A = i * 220, B = (i + 1) * 220
    for (let j = 0; j < 220; j += 4) {
      let x = c.q[A + j] * (1 - a) + c.q[B + j] * a, y = c.q[A + j + 1] * (1 - a) + c.q[B + j + 1] * a, z = c.q[A + j + 2] * (1 - a) + c.q[B + j + 2] * a, s = c.q[A + j + 3] * (1 - a) + c.q[B + j + 3] * a
      const l = (out[j] * x + out[j + 1] * y + out[j + 2] * z + out[j + 3] * s < 0 ? -w : w) / (Math.hypot(x, y, z, s) || 1)
      out[j] += x * l; out[j + 1] += y * l; out[j + 2] += z * l; out[j + 3] += s * l
    }
    for (let k = 0; k < 3; k++) hips[k] += w * (c.h[i * 3 + k] * (1 - a) + c.h[(i + 1) * 3 + k] * a)
  }
  step(dt, eye) {
    this.t += dt
    // where to
    let want = Math.atan2(eye[0] * 0.75 - this.at[0], eye[2] - this.at[1]), go = 0
    if (this.plan.length) {
      const [x, z] = this.plan[0], dx = x - this.at[0], dz = z - this.at[1], r = Math.hypot(dx, dz)
      if (r < 0.12) { this.plan.shift(); this.turn = (this.turn + 1) % TALK.length } else { want = Math.atan2(dx, dz); go = clamp(r * 1.6, 0.35, 1) * clamp(1.25 - Math.abs(wrap(want - this.head)), 0.1, 1) }
    }
    const err = wrap(want - this.head)
    this.spin = ease(this.spin || 0, go || Math.abs(err) > 0.5 || this.turning ? clamp(err * 2.6, -1.9, 1.9) : 0, 6, dt)
    this.turning = Math.abs(err) > (this.turning ? 0.08 : 0.5)
    this.head += this.spin * dt
    const stroll = 'm_walk_slow_01', c = this.d.moves[stroll], pace = (c.speed * this.hipY) / c.hip
    this.speed = ease(this.speed, go * pace, 4.5, dt)
    this.at[0] += Math.sin(this.head) * this.speed * dt
    this.at[1] += Math.cos(this.head) * this.speed * dt
    if (go) this.play(stroll)
    else if (this.speed < 0.25) this.play(...(this.still ? ['m_idle_neutral_01'] : TALK[this.turn]))
    // cross-fade
    const top = this.mix[0]
    top.w = Math.min(1, top.w + dt / 0.55)
    if (top.w === 1) this.mix.length = 1
    for (const m of this.mix) {
      m.t += dt * (m.name === stroll ? clamp(this.speed / pace, 0.35, 1.15) : 1)
      if (m === top && !go && !this.still && m.t > this.d.moves[m.name].n / 30 - 0.7 && top.w === 1) { this.turn = (this.turn + 1) % TALK.length; this.play(...TALK[this.turn]); break }
    }
    const q = this.q.fill(0), hips = [0, 0, 0]
    let left = 1
    for (const m of this.mix) { const w = m === this.mix[this.mix.length - 1] ? left : left * sm(m.w); this.sample(m, w, q, hips); left -= w }
    this.pose(q, hips, eye, dt)
  }
  pose(q, hips, eye, dt) {
    const { J, parents } = this.d, G = this.G, Q = new THREE.Quaternion(), R = new THREE.Quaternion(), T = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), L = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1), y0 = this.ground(this.at[0], this.at[1])
    this.prev.set(this.cur)
    const s = Math.sin(this.head), c = Math.cos(this.head), hx = hips[0] * this.hipY, hz = hips[2] * this.hipY
    this.floor = y0
    // he looks at whoever holds the camera, or rather at the person beside it, mostly
    const nk = G[12].elements, tx = eye[0] + 0.16 - this.at[0], ty = eye[1] - (y0 + 1.62), tz = eye[2] - this.at[1], away = 0.5 + 0.5 * Math.sin(this.t * 0.83 + Math.sin(this.t * 0.31) * 2.1), lk = this.walking ? 0.25 : 0.35 + 0.65 * sm(clamp(away * 1.7, 0, 1))
    void nk
    this.look[0] = ease(this.look[0], clamp(wrap(Math.atan2(tx, tz) - this.head), -1.0, 1.0) * 0.8 * lk, 4.2, dt)
    this.look[1] = ease(this.look[1], clamp(-Math.atan2(ty, Math.hypot(tx, tz)), -0.4, 0.5) * lk, 4.2, dt)
    for (let j = 0; j < 55; j++) {
      const o = j * 4
      Q.set(q[o], q[o + 1], q[o + 2], q[o + 3]).normalize()
      if (j === 16 || j === 17) Q.premultiply(R.setFromAxisAngle(Z, j === 16 ? 0.1 : -0.1))        // a wide man carries his arms further out
      if (j === 12 || j === 15) Q.premultiply(R.setFromEuler(new THREE.Euler(this.look[1] * 0.5, this.look[0] * 0.5, 0, 'YXZ')))
      if (j === 0) {
        Q.premultiply(R.setFromAxisAngle(T.set(0, 1, 0), this.head))
        T.set(this.at[0] + hx * c + hz * s, y0 + hips[1] * this.hipY, this.at[1] - hx * s + hz * c)
        G[0].compose(T, Q, one)
      } else {
        const p = parents[j]
        L.compose(T.set(J[j * 3] - J[p * 3], J[j * 3 + 1] - J[p * 3 + 1], J[j * 3 + 2] - J[p * 3 + 2]), Q, one)
        G[j].multiplyMatrices(G[p], L)
      }
    }
    const B = this.cur
    for (let j = 0; j < 55; j++) {
      const e = G[j].elements, x = J[j * 3], y = J[j * 3 + 1], z = J[j * 3 + 2], o = j * 12
      for (let r = 0; r < 3; r++) { B[o + r * 4] = e[r]; B[o + r * 4 + 1] = e[4 + r]; B[o + r * 4 + 2] = e[8 + r]; B[o + r * 4 + 3] = e[12 + r] - e[r] * x - e[4 + r] * y - e[8 + r] * z }
    }
    // a boot coming down is something to hear
    for (const [i, j] of [[0, 7], [1, 8]]) { const h = G[j].elements[13] - y0, down = h < 0.125; if (down && !this.feet[i] && this.speed > 0.15) this.steps++; this.feet[i] = h < 0.14 ? (down ? 1 : this.feet[i]) : 0 }
    if (this.fresh) { this.prev.set(this.cur); this.fresh = false }
    const D = this.table
    D.set(this.prev, 0)
    D.set(this.cur, 660)
    D.set([this.at[0], y0 + 0.9, this.at[1], y0], 1320)
    BALLS.forEach(([j, , r], i) => { const e = G[j].elements; D.set([e[12], e[13], e[14], r], 1324 + i * 4) })
    LIMBS.forEach(([a, b, r], i) => { const e = G[a].elements, f = b < 0 ? [...this.joint(a, 0, 0.13, 0.03)] : G[b].elements.slice(12, 15); D.set([e[12], e[13], e[14], r, f[0], f[1], f[2], 0], 1384 + i * 8) })
    this.tex.needsUpdate = true
  }
  joint(j, x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z).applyMatrix4(this.G[j]).toArray() }
}
