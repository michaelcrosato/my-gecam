//   node tools/film.mjs out.png 6 0 "D.sim.play('night',0); D.sim.c=3"     settled pictures: several with  "a.png|b.png"  and  "setup a|setup b"
//   node tools/film.mjs out.rgb 6 3 "..."                                   three seconds, raw 30 fps rgb24
import fs from 'node:fs'
import { open, pixels, done, save } from './stage.mjs'
const [out = 'film.png', N = '6', secs = '0', setup = ''] = process.argv.slice(2), D = await open(+N), T = 1 / 60
const settle = async () => { D.rec.fresh = true; const L = D.sim.look, m = L.meter; L.meter = [m[0], 0.6, 0.6]; const j = D.sim.jolt; for (let i = 0; i < 8; i++) { D.advance(T); D.sim.jolt = 0; D.shoot(T); await done() } L.meter = m }
if (out.endsWith('.png')) {
  const f = out.split('|'), s = setup.split('|')
  for (let i = 0; i < f.length; i++) { const t0 = Date.now(); new Function('D', s[i] || '')(D); await settle(); D.show(); await done(); await save(f[i]); console.log(f[i], D.splats.drawn, 'splats', Date.now() - t0, 'ms') }
} else {
  new Function('D', setup)(D); await settle()
  const fd = fs.openSync(out, 'w'), n = Math.round(+secs * 60); let t0 = Date.now()
  for (let i = 0; i < n; i++) { D.advance(T); D.shoot(T); if (i % 2) { D.show(); fs.writeSync(fd, await pixels()) } else await done(); if (i % 60 === 59) console.log(i + 1, 'of', n, 'fields', ((Date.now() - t0) / 1000).toFixed(0), 's') }
  fs.closeSync(fd)
}
process.exit(0)
