// Injected into every page before any of its own scripts run (Page.addScriptToEvaluateOnNewDocument).
// It must stay a plain script without imports. It gives the driver:
//   __gc.clock    a clock that can be stopped and stepped: rAF, performance.now, Date, setTimeout, setInterval
//   __gc.capture  the pixels of a WebGPU canvas, read back on the GPU inside the frame that drew them
//   __gc.pad      fake gamepads
//   __gc.events   WebGPU errors, lost devices and shader messages that never reach the console by themselves
// The driver replaces the one placeholder below with JSON.
(() => {
  'use strict';
  if (globalThis.__gc) return;
  const options = __GC_OPTIONS__;
  const real = {
    raf: globalThis.requestAnimationFrame?.bind(globalThis),
    now: performance.now.bind(performance),
    Date: globalThis.Date,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };

  const events = [];
  const report = (kind, text) => {
    if (events.length < 500) events.push({ kind, text: String(text), time: real.now() });
    // The binding exists only when the driver attached; it makes errors arrive at once instead of on the next poll.
    try { globalThis.__gcEvent?.(JSON.stringify({ kind, text: String(text) })); } catch {}
  };

  // ------------------------------------------------------------------ clock
  // Running: virtual time = real time + offset. Stopped: virtual time only moves in step().
  const clock = { stopped: false, offset: 0, t: 0, frame: 0, epoch: options.epoch ?? performance.timeOrigin };
  const now = () => (clock.stopped ? clock.t : real.now() + clock.offset);
  performance.now = now;

  class VirtualDate extends real.Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.epoch + now()); }
    static now() { return Math.floor(clock.epoch + now()); }
  }
  // Date() called without new must still return a string, so wrap the class in a function-like proxy.
  globalThis.Date = new Proxy(VirtualDate, { apply: () => new VirtualDate().toString() });

  if (options.seed !== undefined && options.seed !== null) {
    let a = options.seed >>> 0; // mulberry32: enough to make Math.random repeatable, not for anything else
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Timers. All of them live in one queue ordered by virtual due time; while running, one real timer wakes it.
  const timers = new Map();
  let timerId = 1, wake = 0, nesting = 0;
  const arm = () => {
    if (wake) { real.clearTimeout(wake); wake = 0; }
    if (clock.stopped || !timers.size) return;
    let due = Infinity;
    for (const t of timers.values()) if (t.due < due) due = t.due;
    wake = real.setTimeout(() => { wake = 0; runTimers(now()); arm(); }, Math.max(0, due - now()));
  };
  const runTimers = (until) => {
    for (;;) {
      let next = null;
      for (const t of timers.values()) if (t.due <= until && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
      if (!next) return;
      if (next.every === null) timers.delete(next.id); else next.due += Math.max(next.every, 1);
      // A stepped clock shows each timer its own due time, so chains of short timeouts keep their order.
      const saved = clock.t;
      if (clock.stopped) clock.t = Math.min(Math.max(next.due - (next.every === null ? 0 : Math.max(next.every, 1)), saved), until);
      nesting++;
      try { typeof next.fn === 'function' ? next.fn(...next.args) : (0, eval)(String(next.fn)); }
      catch (e) { reportError(e); }
      nesting--;
      if (clock.stopped) clock.t = Math.max(clock.t, saved);
    }
  };
  const addTimer = (fn, ms, args, every) => {
    const id = timerId++, wait = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, args, due: now() + wait, every: every ? wait : null });
    if (!nesting) arm();
    return id;
  };
  globalThis.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, false);
  globalThis.setInterval = (fn, ms, ...args) => addTimer(fn, ms, args, true);
  globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };

  // Frames. The page's callbacks run from one real rAF, or from step() while stopped.
  let queue = new Map(), running = null, frameId = 1, armed = false;
  const afterFrame = [];
  const armFrame = () => {
    if (armed || clock.stopped || !real.raf || (!queue.size && !afterFrame.length)) return;
    armed = true;
    real.raf((ts) => { armed = false; if (!clock.stopped) { runFrame(ts + clock.offset); armFrame(); } });
  };
  const runFrame = (ts) => {
    running = queue; queue = new Map();
    drawn.clear();
    for (const [id, cb] of running) { running.delete(id); try { cb(ts); } catch (e) { reportError(e); } }
    running = null; clock.frame++;
    for (const f of afterFrame.splice(0)) f(ts);
  };
  if (real.raf) {
    globalThis.requestAnimationFrame = (cb) => {
      if (typeof cb !== 'function') throw new TypeError('requestAnimationFrame needs a function');
      const id = frameId++; queue.set(id, cb); armFrame(); return id;
    };
    globalThis.cancelAnimationFrame = (id) => { queue.delete(id); running?.delete(id); };
  }

  // ----------------------------------------------------------------- WebGPU
  const devices = new Set(), contexts = new Map(), drawn = new Set();
  if (globalThis.GPUAdapter) {
    const requestDevice = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (desc) {
      const device = await requestDevice.call(this, desc);
      devices.add(device);
      device.addEventListener('uncapturederror', (e) => report('webgpu', `${e.error.constructor.name}: ${e.error.message}`));
      device.lost.then((i) => { devices.delete(device); if (i.reason !== 'destroyed') report('webgpu-lost', `${i.reason}: ${i.message}`); });
      return device;
    };
    // Shader compile errors: say which line, instead of only "invalid shader module".
    const createShaderModule = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (desc) {
      const m = createShaderModule.call(this, desc);
      if (options.shaderMessages !== false) m.getCompilationInfo().then((info) => {
        for (const x of info.messages) if (x.type === 'error') {
          const lines = desc.code.split('\n');
          const src = lines.slice(Math.max(0, x.lineNum - 3), x.lineNum + 2).map((l, i) => `${Math.max(1, x.lineNum - 2) + i}: ${l}`).join('\n');
          report('wgsl', `${desc.label || 'shader'} line ${x.lineNum}: ${x.message}\n${src}`);
        }
      }, () => {});
      return m;
    };
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function (c) {
      contexts.set(this, { device: c.device, format: c.format, alphaMode: c.alphaMode ?? 'opaque' });
      // COPY_SRC lets the driver copy the canvas texture; the picture is unchanged by it.
      return configure.call(this, { ...c, usage: (c.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC });
    };
    const getCurrentTexture = GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture = function () { drawn.add(this); return getCurrentTexture.call(this); };
  }
  const gpuIdle = () => Promise.all([...devices].map((d) => d.queue.onSubmittedWorkDone().catch(() => {})));

  // Copies the texture the page drew in this very task. Later the browser takes the texture back and it reads as blank.
  const readCanvas = async (ctx) => {
    const { device, format, alphaMode } = contexts.get(ctx);
    const texture = ctx.getCurrentTexture(), { width, height } = texture;
    if (!/^(bgra8|rgba8)unorm/.test(format)) throw new Error(`capture: canvas format ${format} is not supported, only 8-bit rgba or bgra`);
    const row = width * 4, padded = Math.ceil(row / 256) * 256;
    const buffer = device.createBuffer({ size: padded * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: padded }, { width, height });
    device.queue.submit([enc.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buffer.getMappedRange()), out = new Uint8Array(row * height);
    for (let y = 0; y < height; y++) out.set(src.subarray(y * padded, y * padded + row), y * row);
    buffer.unmap(); buffer.destroy();
    const px = new Uint32Array(out.buffer), bgra = format.startsWith('bgra'), opaque = alphaMode === 'opaque';
    if (bgra || opaque) for (let i = 0; i < px.length; i++) {
      let p = px[i];
      if (bgra) p = (p & 0xff00ff00) | ((p & 0xff) << 16) | ((p >>> 16) & 0xff);
      px[i] = opaque ? p | 0xff000000 : p;
    }
    return { width, height, data: out };
  };
  const findContext = (selector) => {
    const live = [...contexts.keys()].filter((c) => c.canvas);
    if (typeof selector === 'object' && selector) return selector; // a context
    if (selector) { const el = document.querySelector(selector); return live.find((c) => c.canvas === el) ?? null; }
    // Several canvases: the largest one that was drawn in this frame is the game's picture.
    const pick = live.filter((c) => drawn.has(c));
    return pick.sort((a, b) => b.canvas.width * b.canvas.height - a.canvas.width * a.canvas.height)[0] ?? null;
  };
  // Resolves with the next frame in which the canvas is really drawn. While the clock is stopped, step() makes that frame.
  const capture = (selector) => new Promise((resolve, reject) => {
    let tries = 0;
    const look = () => {
      const ctx = findContext(selector);
      if (ctx && drawn.has(ctx)) return void readCanvas(ctx).then(resolve, reject);
      if (++tries > 600) return void reject(new Error('capture: no WebGPU canvas was drawn in 600 frames'));
      afterFrame.push(look); armFrame();
    };
    afterFrame.push(look); armFrame();
  });

  // Headless Chrome on a graphics card leaves WebGPU canvases black in its own page screenshots. For such a shot every
  // canvas is covered by a 2D twin that holds the same pixels and matches the same CSS rules; undo() removes the twins.
  let twins = [];
  const cover = async () => {
    undo();
    const live = [...contexts.keys()].filter((c) => c.canvas?.isConnected);
    for (const ctx of live) {
      const s = clock.stopped ? await step(1, 0, { grab: ctx }) : await capture(ctx).catch(() => null);
      if (!s) continue;
      const el = ctx.canvas, twin = document.createElement('canvas');
      for (const a of el.attributes) twin.setAttribute(a.name, a.value);
      twin.width = s.width; twin.height = s.height;
      twin.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(s.data.buffer), s.width, s.height), 0, 0);
      twins.push({ el, twin, display: el.style.getPropertyValue('display'), priority: el.style.getPropertyPriority('display') });
      el.after(twin); el.style.setProperty('display', 'none', 'important');
    }
    return twins.length;
  };
  const undo = () => { for (const t of twins) { t.twin.remove(); t.el.style.removeProperty('display'); if (t.display) t.el.style.setProperty('display', t.display, t.priority); } twins = []; };

  const step = async (n = 1, dt = 1000 / 60, { grab = null } = {}) => {
    if (!clock.stopped) stop();
    let shot = null;
    for (let i = 0; i < n; i++) {
      const target = clock.t + dt;
      runTimers(target); clock.t = target;
      if (grab !== null && i === n - 1) shot = new Promise((res, rej) => afterFrame.push(() => {
        const ctx = findContext(grab || undefined);
        ctx && drawn.has(ctx) ? readCanvas(ctx).then(res, rej) : rej(new Error('capture: the page did not draw its WebGPU canvas in this frame'));
      }));
      runFrame(clock.t);
      await gpuIdle();
    }
    return grab !== null ? shot : clock.t;
  };
  const stop = (at) => { if (!clock.stopped) { clock.t = now(); clock.stopped = true; } if (at !== undefined) clock.t = at; if (wake) { real.clearTimeout(wake); wake = 0; } return clock.t; };
  const start = () => { if (clock.stopped) { clock.offset = clock.t - real.now(); clock.stopped = false; arm(); armFrame(); } return now(); };

  // --------------------------------------------------------------- gamepads
  const pads = [null, null, null, null];
  // Only those a test pretends to have: a headless browser sees the real ones as well, and somebody who plugs in or touches a controller would play along.
  if (globalThis.navigator?.getGamepads) navigator.getGamepads = () => pads.map((p) => p && { ...p, axes: [...p.axes], buttons: p.buttons.map((b) => ({ ...b })) });
  for (const t of ['gamepadconnected', 'gamepaddisconnected']) globalThis.addEventListener?.(t, (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  const padEvent = (type, gamepad) => { const e = new Event(type); Object.defineProperty(e, 'gamepad', { value: gamepad }); globalThis.dispatchEvent(e); };
  const pad = {
    connect(index = 0, id = 'Driver Gamepad (STANDARD GAMEPAD)') {
      pads[index] = { id, index, connected: true, mapping: 'standard', timestamp: now(), axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
      padEvent('gamepadconnected', pads[index]);
    },
    set(index, { axes, buttons } = {}) {
      const p = pads[index]; if (!p) throw new Error(`gamepad ${index} is not connected`);
      if (axes) for (const [i, v] of Object.entries(axes)) p.axes[i] = v;
      if (buttons) for (const [i, v] of Object.entries(buttons)) p.buttons[i] = { value: +v, pressed: +v > 0.5, touched: +v > 0 };
      p.timestamp = now();
    },
    disconnect(index = 0) { const p = pads[index]; pads[index] = null; if (p) { p.connected = false; padEvent('gamepaddisconnected', p); } },
  };

  const base64 = (u8) => {
    if (u8.toBase64) return u8.toBase64();
    let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  Object.defineProperty(globalThis, '__gc', { value: { clock, step, stop, start, capture, cover, undo, readCanvas, gpuIdle, pad, events, devices, contexts, base64, real }, enumerable: false });
})();
