import { WebGPURenderer } from 'three/webgpu';

/** Limits we ask for; each is clamped to what the graphics card has, so phones still get a device. */
const LIMITS: Record<string, number> = {
  maxStorageBuffersPerShaderStage: 10, maxStorageTexturesPerShaderStage: 8, maxSampledTexturesPerShaderStage: 24, maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 1 << 30,
  maxColorAttachmentBytesPerSample: 64, maxComputeWorkgroupStorageSize: 32768, maxComputeInvocationsPerWorkgroup: 512, maxTextureDimension2D: 8192,
};
const FEATURES = ['core-features-and-limits', 'timestamp-query', 'float32-filterable', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'subgroups', 'texture-formats-tier1', 'indirect-first-instance', 'depth-clip-control',
  'texture-compression-bc', 'texture-compression-etc2', 'texture-compression-astc'];

/** Why a player cannot play here, in words for the player. */
export class NoWebGpu extends Error {}

/** Asks patiently: right after Chrome starts, the first request can come back empty although the card is fine. `modest` uses only what every WebGPU device has: the test that phones will do. */
export async function openDevice(patienceMs = 6000, modest = !!(globalThis as any).__gecamTools?.modest): Promise<GPUDevice> {
  if (!navigator.gpu) throw new NoWebGpu(isSecureContext ? 'This browser has no WebGPU.' : 'WebGPU needs a secure page: open this file directly or over https.');
  const t0 = performance.now();
  let adapter: GPUAdapter | null = null;
  while (!adapter && performance.now() - t0 < patienceMs) {
    adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })) ?? (await navigator.gpu.requestAdapter());
    if (!adapter) await new Promise((r) => setTimeout(r, 150));
  }
  if (!adapter) throw new NoWebGpu('WebGPU found no graphics card it can use.');
  if (modest) return adapter.requestDevice({ requiredFeatures: ['core-features-and-limits' as GPUFeatureName].filter((f) => adapter.features.has(f)) });
  const requiredLimits: Record<string, number> = {};
  for (const k in LIMITS) {
    const have = (adapter.limits as unknown as Record<string, number>)[k];
    if (have !== undefined) requiredLimits[k] = Math.min(LIMITS[k], have);
  }
  const device = await adapter.requestDevice({ requiredFeatures: FEATURES.filter((f) => adapter.features.has(f as GPUFeatureName)) as GPUFeatureName[], requiredLimits });
  (device as any).info ??= adapter.info;
  return device;
}

export async function openRenderer(canvas: HTMLCanvasElement | OffscreenCanvas, device: GPUDevice): Promise<WebGPURenderer> {
  const r = new WebGPURenderer({ canvas: canvas as HTMLCanvasElement, device, antialias: false, alpha: false, reversedDepthBuffer: true } as any);
  await r.init();
  if (!(r.backend as any).isWebGPUBackend) throw new NoWebGpu('three.js did not start on WebGPU.');
  r.setPixelRatio(1); (r as any).lighting.enabled = false; // our own passes do the light. It is a part of the key of every shader: with it on, whatever is compiled in slices, between two pictures, would be built again when it is drawn
  (r as any).frameAutoUpdate = false; // the engine decides when a new picture starts
  inOneGo((r.backend as any).textureUtils._getPassUtils(), device);
  return r;
}
/**
 * three.js sends the smaller copies of every single picture to the card by themselves. A world begins with hundreds of pictures, and there it was that much more work for the card's process
 * than the pictures themselves: they go together, at the latest before anything else is sent.
 */
function inOneGo(passes: { generateMipmaps(t: GPUTexture, enc?: GPUCommandEncoder | null, layers?: Set<number> | null): void }, device: GPUDevice): void {
  const { queue } = device, submit = queue.submit.bind(queue), make = passes.generateMipmaps.bind(passes); let enc: GPUCommandEncoder | null = null;
  const send = (): void => { if (!enc) return; const all = enc; enc = null; submit([all.finish()]); };
  queue.submit = (list) => { send(); submit(list); };
  passes.generateMipmaps = (t, own = null, layers = null) => { if (own) return make(t, own, layers); if (!enc) { enc = device.createCommandEncoder({ label: 'mipmaps' }); queueMicrotask(send); } make(t, enc, layers); };
}
