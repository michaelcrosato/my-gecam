// films pieces of the tape one after the other:  node tools/clip.mjs out.rgb N "take,path,from,to" ...
import fs from 'node:fs'
import { open, pixels, done } from './stage.mjs'
const [out, N, ...parts] = process.argv.slice(2), D = await open(+N), T = 1 / 60, fd = fs.openSync(out, 'w')
let k = 0; const t0 = Date.now()
for (const p of parts) {
  const [take, path, a, b] = p.split(',')
  D.sim.auto = true; D.sim.idle = 99
  D.sim.play(take, +path)
  for (let i = 0; i < Math.round(+a * 60); i++) D.sim.step(T)
  D.sim.step(T); D.sim.jolt = 1; D.rec.fresh = true
  const m = D.sim.look.meter; D.sim.look.meter = [m[0], 0.6, 0.6]
  for (let i = 0; i < 6; i++) { D.sim.jolt = 1; D.splats.show(D.sim.scene); D.splats.sortFor(D.sim.view(), true); D.shoot(T); await done() }
  D.sim.look.meter = m
  for (let i = 0; i < Math.round((+b - +a) * 60); i++) { D.advance(T); D.shoot(T); if (i % 2) { D.show(); fs.writeSync(fd, await pixels()) } else await done(); if (++k % 120 === 0) console.log(k, 'fields', ((Date.now() - t0) / 1000).toFixed(0), 's') }
}
fs.closeSync(fd); console.log('done'); process.exit(0)
