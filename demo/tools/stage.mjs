// Runs the page's own code in Node, on Dawn (the WebGPU engine inside Chrome), with no browser at all.
//   VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json node tools/film.mjs ...
import { create, globals } from 'webgpu'
import { createCanvas } from '@napi-rs/canvas'
import { build } from 'esbuild'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
Object.assign(globalThis, globals)
const gpu = create([])
export const W = +(process.env.W || 960), H = +(process.env.H || W * 0.75)
Object.defineProperty(globalThis, 'navigator', { value: { gpu: { requestAdapter: (o) => gpu.requestAdapter({ powerPreference: o.powerPreference }), getPreferredCanvasFormat: () => 'bgra8unorm', wgslLanguageFeatures: gpu.wgslLanguageFeatures }, userAgent: 'node' }, configurable: true })
Object.assign(globalThis, { self: globalThis, window: globalThis, innerWidth: W, innerHeight: H, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {} })
globalThis.document = { createElement: () => Object.assign(createCanvas(4, 4), { style: {} }), fonts: { add() {} } }
GPUQueue.prototype.copyExternalImageToTexture = function (s, d, size) {
  const w = size.width ?? size[0], h = size.height ?? size[1]
  this.writeTexture(d, s.source.getContext('2d').getImageData(0, 0, w, h).data, { bytesPerRow: w * 4 }, { width: w, height: h })
}
let dev, tex
const ctx = { configure(o) { ctx.format = o.format }, unconfigure() {}, getConfiguration: () => null, getCurrentTexture: () => (tex ||= dev.createTexture({ size: [canvas.width, canvas.height], format: ctx.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC })) }
export const canvas = { width: W, height: H, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} }
export async function open(N) {
  const r = await build({ entryPoints: [root + 'src/main.js'], bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'error' })
  fs.mkdirSync(root + '.build', { recursive: true })
  const f = root + '.build/main.' + process.pid + '.mjs'
  fs.writeFileSync(f, r.outputFiles[0].text)
  const { start } = await import(pathToFileURL(f).href)
  fs.unlinkSync(f)
  const data = {}
  for (const k of ['yard', 'man', 'woman']) data[k] = { bin: new Uint8Array(fs.readFileSync(root + 'data/' + k + '.bin')), meta: JSON.parse(fs.readFileSync(root + 'data/' + k + '.json')) }
  globalThis.Worker = undefined
  const D = await start(canvas, data, JSON.parse(fs.readFileSync(root + 'data/voice.json')), { N, sync: true })
  dev = D.renderer.backend.device
  dev.onuncapturederror = (e) => console.log('GPU ERROR', String(e.error.message).slice(0, 1200))
  return D
}
export const done = () => dev.queue.onSubmittedWorkDone()
export async function pixels() {
  const w = canvas.width, h = canvas.height, bpr = Math.ceil((w * 4) / 256) * 256, b = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder()
  e.copyTextureToBuffer({ texture: ctx.getCurrentTexture() }, { buffer: b, bytesPerRow: bpr }, [w, h])
  dev.queue.submit([e.finish()])
  await b.mapAsync(GPUMapMode.READ)
  const s = new Uint8Array(b.getMappedRange()), o = Buffer.alloc(w * h * 3), bgr = ctx.format.startsWith('bgra')
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * bpr + x * 4, k = (y * w + x) * 3; o[k] = s[i + (bgr ? 2 : 0)]; o[k + 1] = s[i + 1]; o[k + 2] = s[i + (bgr ? 0 : 2)] }
  b.unmap(); b.destroy()
  return o
}
export async function save(file) {
  const p = await pixels(), c = createCanvas(canvas.width, canvas.height), g = c.getContext('2d'), im = g.createImageData(canvas.width, canvas.height)
  for (let i = 0, k = 0; i < p.length; i += 3, k += 4) { im.data[k] = p[i]; im.data[k + 1] = p[i + 1]; im.data[k + 2] = p[i + 2]; im.data[k + 3] = 255 }
  g.putImageData(im, 0, 0)
  fs.writeFileSync(file, c.toBuffer('image/png'))
}
