import * as THREE from 'three/webgpu'
import { Splats, unpack } from './splats.js'
import { Sim } from './sim.js'
import { Recorder } from './camera.js'
import { Body } from './body.js'

// takes: { day: { bin: Uint8Array, meta }, night: ... }
export async function start(canvas, takes, opt = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: false })
  await renderer.init()
  if (!renderer.backend.isWebGPUBackend) throw new Error('no-webgpu')
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  renderer.sortObjects = false
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene(),
    splats = new Splats(scene),
    meta = {}
  let who = null
  if (takes.man) {
    who = new Body(await unpack(takes.man.bin, takes.man.meta))
    who.g = takes.yard.meta.ground
  }
  for (const k in takes) {
    if (k === 'man') continue
    meta[k] = takes[k].meta
    splats.add(k, await unpack(takes[k].bin, takes[k].meta), k === 'yard' ? who : null)
  }
  const sim = new Sim(meta, who),
    rec = new Recorder(renderer, scene, splats)
  if (opt.N) rec.use(rec.device, opt.N)
  const two = (n) => String(n).padStart(2, '0'),
    stamp = () => {
      const d = new Date(sim.look.at.getTime() + (sim.n * 23 + sim.c) * 1000),
        H = d.getHours()
      rec.stamp([(H < 12 ? 'AM ' : 'PM ') + (H % 12 || 12) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()), sim.look.date])
    }
  const size = () => {
    const w = innerWidth,
      h = innerHeight,
      k = Math.min(w / 4, h / 3),
      dpr = Math.min(devicePixelRatio || 1, 2),
      W = Math.max(4, Math.round(k * 4 * dpr)),
      H = Math.max(3, Math.round(k * 3 * dpr)),
      m = Math.min(1, 1440 / H)
    renderer.setSize(Math.round(W * m), Math.round(H * m), false)
    canvas.style.width = k * 4 + 'px'
    canvas.style.height = k * 3 + 'px'
  }
  size()
  addEventListener('resize', size)
  let on = null
  const advance = (dt) => {
      sim.step(dt)
      const fresh = on !== sim.scene || sim.c < dt * 1.5
      if (on !== sim.scene) splats.show((on = sim.scene))
      splats.sortFor(sim.view(fresh ? 0.004 : 0.006, fresh ? 0 : dt), fresh || opt.sync)
      stamp()
    },
    shoot = (dt) => rec.shoot(sim, dt),
    show = () => rec.show(canvas.width, canvas.height)
  return { renderer, scene, sim, rec, splats, who, advance, shoot, show, size, stamp }
}
