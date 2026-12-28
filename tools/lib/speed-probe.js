// Put into a finished page before any script of its own, by tools/lib/speed.mjs: remembers when the page did what, and times every pass on the graphics card while somebody asks for it.
(() => {
  if (globalThis.__speed) return; const P = (globalThis.__speed = { at: {}, on: false, spot: 0 }), at = (k) => { P.at[k] ??= performance.now(); }; navigator.getGamepads = () => []; // the owner's own controller may be plugged in
  // The loading screen is ready to go when the title may be seen; two pictures later it is.
  let pack, session; Object.defineProperty(globalThis, 'gcPack', { configurable: true, get: () => pack, set(v) { pack = v; let ready; Object.defineProperty(v, 'ready', { configurable: true, get: () => ready, set(f) { ready = () => { requestAnimationFrame(() => requestAnimationFrame(() => at('title'))); return f(); }; } }); } });
  Object.defineProperty(globalThis, '__gecamSession', { configurable: true, get: () => session, set(v) { session = v; at('engine'); } });
  if (!globalThis.GPUAdapter) return; const N = 512, request = GPUAdapter.prototype.requestDevice; let device = null, free = [], now = null, labels = [];
  GPUAdapter.prototype.requestDevice = async function (d) {
    const f = [...(d?.requiredFeatures ?? [])]; if (this.features.has('timestamp-query') && !f.includes('timestamp-query')) f.push('timestamp-query'); device = await request.call(this, { ...d, requiredFeatures: f });
    if (device.features.has('timestamp-query')) free = [0, 1, 2, 3].map(() => ({ set: device.createQuerySet({ type: 'timestamp', count: N }), out: device.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), back: device.createBuffer({ size: N * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }) }));
    for (const k of ['createRenderPipeline', 'createComputePipeline']) { const was = device[k]; device[k] = function (...a) { P.spot++; return was.apply(this, a); }; } // built on the spot: somebody waits for it
    return device;
  };
  for (const k of ['beginComputePass', 'beginRenderPass']) { const was = GPUCommandEncoder.prototype[k]; GPUCommandEncoder.prototype[k] = function (d) { if (!now || labels.length >= N / 2) return was.call(this, d); const i = labels.push(d?.label || '?') - 1; return was.call(this, { ...d, timestampWrites: { querySet: now.set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } }); }; }
  /** From here on what is drawn is timed, as one picture. */
  P.open = () => { now = free.pop() ?? null; labels = []; };
  /** That was the picture: how long the card was busy with it, and with which passes, in milliseconds; or null. */
  P.shut = async () => {
    const s = now, mine = labels; now = null; if (!s) return null; if (!mine.length) { free.push(s); return null; } const e = device.createCommandEncoder(), size = mine.length * 16; e.resolveQuerySet(s.set, 0, mine.length * 2, s.out, 0); e.copyBufferToBuffer(s.out, 0, s.back, 0, size); device.queue.submit([e.finish()]);
    await s.back.mapAsync(GPUMapMode.READ, 0, size); const t = new BigUint64Array(s.back.getMappedRange(0, size).slice(0)); s.back.unmap(); free.push(s); const all = mine.map((label, i) => [label, Number(t[i * 2] - t[0]) / 1e6, Number(t[i * 2 + 1] - t[0]) / 1e6]).filter(([, a, b]) => b >= a && b - a < 1000).sort((a, b) => a[1] - b[1]);
    let busy = 0, end = -Infinity; for (const [, a, b] of all) if (b > end) { busy += b - Math.max(a, end); end = b; } return { busy, passes: all.map(([l, a, b]) => [l, b - a]) }; // passes that overlap count once
  };
})();
