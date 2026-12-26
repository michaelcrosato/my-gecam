import * as THREE from 'three/webgpu'
import { Splats, unpack } from './splats.js'
import { Sim } from './sim.js'
import { Recorder } from './camera.js'
import { Body } from './body.js'

// data: { yard, man, woman }, each { bin: Uint8Array, meta }; book: the spoken lines
export async function start(canvas, data, book, opt = {}) {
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
    [yard, man, woman] = await Promise.all(['yard', 'man', 'woman'].map((k) => unpack(data[k].bin, data[k].meta))),
    people = { man: new Body(man, 'man'), woman: new Body(woman, 'woman', man.moves) }
  for (const k in people) {
    people[k].g = yard.ground
    people[k].start()
    splats.add(k, yard, people[k])
  }
  const sim = new Sim(people, book),
    rec = new Recorder(renderer, scene, splats)
  sim.tan = (fov) => rec.view(fov)
  if (opt.N) rec.use(rec.device, opt.N)
  const two = (n) => String(n).padStart(2, '0'),
    stamp = () => {
      const d = new Date(sim.look.at.getTime() + (sim.take * 23 + sim.c) * 1000),
        H = d.getHours()
      rec.stamp([(H < 12 ? 'AM ' : 'PM ') + (H % 12 || 12) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()), sim.look.date])
    }
  // the window is the picture, whatever its shape
  const size = () => {
    const w = innerWidth || 4,
      h = innerHeight || 3,
      k = Math.min(Math.min(devicePixelRatio || 1, 2), Math.sqrt(3.7e6 / (w * h)))
    renderer.setSize(Math.max(4, Math.round(w * k)), Math.max(4, Math.round(h * k)), false)
    rec.safe = opt.safe?.() ?? rec.safe
    rec.shape(w / h)
  }
  size()
  let soon
  addEventListener('resize', () => {
    clearTimeout(soon)
    soon = setTimeout(size, 120)
  })
  let on = null
  const advance = (dt) => {
      const take = sim.take
      sim.step(dt)
      const cut = on !== sim.name || take !== sim.take || sim.fresh
      if (on !== sim.name) splats.show((on = sim.name))
      splats.sortFor(sim.view(), cut || opt.sync)
      stamp()
    },
    shoot = (dt) => rec.shoot(sim, dt),
    show = () => rec.show(canvas.width, canvas.height)
  return { renderer, scene, sim, rec, splats, people, advance, shoot, show, size, stamp }
}
