// opens the built page in Chrome with WebGPU, on the graphics card if it can be reached and in software if not, with no network
import { chromium } from 'playwright-core'
const software = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required']
export const FILE = process.env.PAGE || new URL('../interview-tape.html', import.meta.url).href
export async function open({ width = 960, height = 540, touch = false, query = '', hash = '#n=1', blind = false, before = null, scale = 1 } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: software }),
    ctx = await browser.newContext({ viewport: { width, height }, offline: !process.env.PAGE, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale }),
    p = await ctx.newPage(),
    errors = [],
    asked = []
  p.on('console', (m) => /error|warn/i.test(m.type()) && errors.push(m.text().slice(0, 500)))
  p.on('pageerror', (e) => errors.push('PAGE ' + String(e.stack || e).slice(0, 700)))
  p.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && asked.push(r.url()))
  if (blind) await p.addInitScript(() => (window.BLIND = true))
  if (before) await p.addInitScript(before)
  await p.goto(FILE + query + hash)
  await p.waitForFunction(() => document.body.dataset.ready || !document.querySelector('#msg').hidden, null, { timeout: 120000 })
  return { browser, p, errors, asked, S: (f, a) => p.evaluate(f, a) }
}
