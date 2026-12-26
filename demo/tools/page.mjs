// CHROME=... node tools/page.mjs file.html   opens the finished page with no network, presses everything, takes pictures
import { chromium } from 'playwright-core'
import path from 'node:path'
const file = path.resolve(process.argv[2] || '../interview.html'), size = { width: +(process.env.PW || 640), height: +(process.env.PH || 480) }, out = process.env.OUT || '/tmp/page', touch = !!process.env.TOUCH
const args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required']
const b = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args }), ctx = await b.newContext({ viewport: size, offline: true, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }), p = await ctx.newPage(), bad = [], req = []
p.on('console', (m) => /error|warn/i.test(m.type()) && bad.push(m.text().slice(0, 500)))
p.on('pageerror', (e) => bad.push('PAGE ' + String(e.stack || e).slice(0, 800)))
p.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) req.push(r.url()) })
await p.goto('file://' + file + (process.env.HASH || '#n=1'))
const t0 = Date.now()
await p.waitForFunction(() => document.body.dataset.ready || !document.querySelector('#msg').hidden, null, { timeout: 200000 })
console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's; message:', await p.evaluate(() => document.querySelector('#msg').hidden ? 'none' : document.querySelector('#msg').innerText))
const st = () => p.evaluate(() => ({ take: D.sim.name, dev: D.rec.device, N: D.rec.N, yaw: +D.sim.yaw.toFixed(2), eye: D.sim.eye.map((v) => +v.toFixed(2)), zoom: +D.sim.zoom.toFixed(1), auto: D.sim.auto, c: +D.sim.c.toFixed(1), drawn: D.splats.drawn, worker: !!D.splats.worker }))
await p.waitForTimeout(4000)
console.log('films by itself', JSON.stringify(await st())); await p.screenshot({ path: out + '-1.png' })
if (!process.env.SHORT) {
  await p.keyboard.down('KeyD'); await p.waitForTimeout(2500); await p.keyboard.up('KeyD'); console.log('D held', JSON.stringify(await st()))
  await p.mouse.move(300, 200); await p.mouse.down(); await p.mouse.move(200, 230, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(1500); console.log('dragged', JSON.stringify(await st()))
  await p.mouse.wheel(0, -300); await p.mouse.wheel(0, -300); await p.waitForTimeout(1200); console.log('wheel', JSON.stringify(await st()))
  console.log('buttons', await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.hidden && b.id !== 'shut').map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' | '))); await p.keyboard.press('KeyG'); await p.keyboard.press('KeyB'); await p.waitForTimeout(3000); console.log('G and B', JSON.stringify(await p.evaluate(() => ({ walking: D.who.walking, at: D.who.at.map((v) => +v.toFixed(2)), mask: D.sim.mask })))); await p.keyboard.press('KeyB'); await p.keyboard.press('KeyI'); await p.keyboard.press('KeyV'); await p.waitForTimeout(2500); console.log('V', JSON.stringify(await st())); await p.screenshot({ path: out + '-2.png' })
  for (const k of ['Digit2', 'Digit3', 'Digit1']) { await p.keyboard.press(k); await p.waitForTimeout(5000); console.log(k, JSON.stringify(await st())); await p.screenshot({ path: out + '-' + k + '.png' }) }
  await p.keyboard.press('KeyM'); await p.waitForTimeout(1500); console.log('sound button says', await p.innerText('#snd'))
  await p.mouse.move(50, 50); await p.mouse.move(60, 60); await p.evaluate(() => document.querySelector('#who').click()); await p.waitForTimeout(800); await p.screenshot({ path: out + '-about.png' }); await p.evaluate(() => document.querySelector('#shut').click())
  console.log('info', await p.innerText('#info'))
}
console.log('errors', bad.length ? bad : 'none', '| network requests', req.length ? req : 'none')
await b.close()
