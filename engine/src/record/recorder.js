// Records what the game shows and plays. Always keeps the last seconds, and the whole run if asked; saving is instant.
//
//   const recorder = await Recorder.create({ device, audio: masterGainNode, width: 960, height: 720, keep: 60, whole: true });
//   // after drawing each frame, in the same task: the finished picture, as a texture or as the canvas's context
//   recorder.frame(canvasContext);
//   const clip = recorder.clip(30);      // { blob, seconds, name } with the last 30 seconds or a little more
//   const run  = recorder.clip();        // everything that is kept
//   Recorder.download(clip);
//
// Pictures: a compute shader scales the frame and converts it to I420 on the card, the buffer is mapped later without
// waiting, and WebCodecs encodes it. That works the same in every Chrome, also headless ones, where every capture of a
// WebGPU canvas (captureStream, VideoFrame, drawImage) comes back black on a graphics card.
// Sound: an AudioWorklet taps the node that also feeds the loudspeakers. Its sample counter is the clock for the sound;
// the difference between that clock and performance.now() is measured all the time and keeps both tracks together.
// Time: the recording has a clock of its own, which runs only while pictures come. In a pause it stands still, so the last minute is the last minute of play, however long somebody thinks about it.
// Storage: segments of two seconds. A finished one becomes a Blob, which Chrome keeps outside the page's memory.
import { mp4Head } from './mp4.js';

const SHADER = `
struct P { size: vec2u, stride: u32, u: u32, v: u32, pad: u32, part: vec2f };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var img: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<storage, read_write> o: array<u32>;
fn at(q: vec2u) -> vec3f { return clamp(textureSampleLevel(img, smp, 0.5 + ((vec2f(min(q, p.size - 1u)) + 0.5) / vec2f(p.size) - 0.5) * p.part, 0.0).rgb, vec3f(0), vec3f(1)); }
const K = vec3f(0.2126, 0.7152, 0.0722); // BT.709, limited range
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { // 8 x 2 pixels each
  let q = id.xy * vec2u(8, 2); if (q.y >= p.size.y || q.x >= p.stride) { return; }
  var c: array<vec3f, 4>;
  for (var y = 0u; y < 2u; y++) { var word = 0u;
    for (var x = 0u; x < 8u; x++) { let r = at(q + vec2u(x, y)); c[x >> 1u] += r; word |= u32(round(16.0 + 219.0 * dot(r, K))) << ((x & 3u) * 8u);
      if ((x & 3u) == 3u) { o[((q.y + y) * p.stride + q.x + x - 3u) >> 2u] = word; word = 0u; } } }
  var cu = 0u; var cv = 0u;
  for (var i = 0u; i < 4u; i++) { let r = c[i] * 0.25; let l = dot(r, K); cu |= u32(round(128.0 + 224.0 * (r.b - l) / 1.8556)) << (i * 8u); cv |= u32(round(128.0 + 224.0 * (r.r - l) / 1.5748)) << (i * 8u); }
  let k = (id.y * (p.stride >> 1u) + id.x * 4u) >> 2u; o[p.u + k] = cu; o[p.v + k] = cv;
}`;
const TAP = `registerProcessor('gc-tap', class extends AudioWorkletProcessor {
  constructor(o) { super(); this.n = o.processorOptions.size; this.new(); this.port.onmessage = () => { this.done = true; }; }
  new() { this.b = new Float32Array(this.n * 2); this.k = 0; }
  process([input]) { if (this.done) return false; const a = input[0], c = input[1] ?? a; if (!this.k) this.at = currentFrame;
    if (a) { this.b.set(a, this.k); this.b.set(c, this.n + this.k); } this.k += 128;
    if (this.k >= this.n) { this.port.postMessage({ at: this.at, b: this.b }, [this.b.buffer]); this.new(); } return true; } });`;
// For whole runs: segments go through IndexedDB. The Blob that comes back is a file on disk, the one in memory is freed by
// the next garbage collection. This also works from file://, where the origin private file system does not. Each run has
// its own database and holds a lock with its name; databases without a holder are leftovers and are deleted.
class Disk {
  static async open() {
    const name = `gc-run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, d = new Disk(); d.name = name; d.n = 0;
    try { const held = new Set((await navigator.locks.query()).held.map((l) => l.name)); for (const x of await indexedDB.databases()) if (/^gc-run-[a-z0-9]+-[a-z0-9]{1,5}$/.test(x.name) && !held.has(x.name)) indexedDB.deleteDatabase(x.name); } catch {}
    try { navigator.locks.request(name, () => new Promise((r) => { d.release = r; })); } catch {}
    d.db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    return d;
  }
  async move(blob) {
    const key = this.n++; await new Promise((ok, no) => { const t = this.db.transaction('s', 'readwrite'); t.objectStore('s').put(blob, key); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
    return new Promise((ok, no) => { const q = this.db.transaction('s').objectStore('s').get(key); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  }
  close() { this.db.close(); indexedDB.deleteDatabase(this.name); this.release?.(); }
}
const COLOR = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
const emptySound = () => ({ data: [], sizes: [], times: [], lag: [] });
const BLOCK = 1920; // sound comes in 40 ms pieces
/** Whoever pauses says so with rest(). Seconds without a picture after which the recording stands still all the same: nobody looks at the page any more. A machine without a graphics card takes one or two for a picture. */
const STANDS = 5;
const TAPS = new WeakMap(); // by context: the worklet is on its way, or there

export class Recorder {
  /** The best encoders this browser really has. H.264 plays everywhere; AAC too, but Chrome on Linux can only make Opus. */
  static async codecs({ width, height, fps, bitrate, sampleRate = 48000 }) {
    if (!globalThis.VideoEncoder) return null;
    let video = null, audio = null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f', 'vp09.00.40.08']) {
      const c = { codec, width, height, framerate: fps, bitrate, latencyMode: 'realtime', ...(codec.startsWith('avc1') ? { avc: { format: 'avc' } } : {}) };
      if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) { video = c; break; }
    }
    if (globalThis.AudioEncoder) for (const codec of ['mp4a.40.2', 'opus']) {
      const c = { codec, sampleRate, numberOfChannels: 2, bitrate: 160000 };
      if ((await AudioEncoder.isConfigSupported(c).catch(() => null))?.supported) { audio = c; break; }
    }
    return video && { video, audio };
  }

  /**
   * device: the GPUDevice of the renderer. audio: an AudioNode with everything the player hears, or null.
   * width, height: size of the video; the picture is scaled to it. keep: seconds that can always be saved.
   * whole: keep everything since create(). bitrate: tape noise is hard to compress, 10 Mbit/s suits 960x720 at 60.
   */
  static async create({ device, audio = null, width = 960, height = 720, fps = 60, keep = 60, whole = false, bitrate = 10e6, onError = (e) => console.warn('recorder:', e) }) {
    const r = new Recorder(); width &= ~1; height &= ~1;
    const codecs = await Recorder.codecs({ width, height, fps, bitrate, sampleRate: audio?.context.sampleRate });
    if (!codecs) throw new Error('Recorder: this browser has no video encoder (WebCodecs), so runs cannot be saved');
    Object.assign(r, { device, width, height, fps, keep, whole, onError, codecs, segments: [], open: null, stats: { frames: 0, encoded: 0, droppedBusy: 0, droppedQueue: 0, bytes: 0, soundGaps: 0 }, last: -1, skew: null, closed: false, heard: [], away: 0, cuts: 0 });
    if (whole) r.disk = await Disk.open().catch(() => null); // without it a long run stays in memory
    r.#gpu(); r.#encoders(); if (audio && codecs.audio) await r.#sound(audio);
    return r;
  }
  #gpu() {
    const { device, width, height } = this; this.stride = Math.ceil(width / 8) * 8; const y = this.stride * height, c = (this.stride / 2) * (height / 2);
    this.size = y + 2 * c; this.layout = [{ offset: 0, stride: this.stride }, { offset: y, stride: this.stride / 2 }, { offset: y + c, stride: this.stride / 2 }];
    this.pipeline = device.createComputePipeline({ label: 'recorder', layout: 'auto', compute: { module: device.createShaderModule({ label: 'recorder', code: SHADER }), entryPoint: 'main' } });
    this.uniform = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(this.uniform, 0, new Uint32Array([width, height, this.stride, y / 4, (y + c) / 4, 0])); this.#part(1, 1);
    this.planes = device.createBuffer({ label: 'recorder i420', size: this.size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.free = []; this.all = [];
  }
  /** How much of the picture is in the video, across and down, from its middle. */
  #part(x, y) { this.device.queue.writeBuffer(this.uniform, 24, new Float32Array([x, y])); this.part = [x, y]; }
  // Buffers wait for the card one after another; a busy card needs more of them. Only when 40 are under way (0.7 seconds)
  // is a frame left out. The game itself never waits.
  #buffer() {
    if (this.free.length) return this.free.pop();
    if (this.all.length >= 40) return null;
    const b = this.device.createBuffer({ label: `recorder read ${this.all.length}`, size: this.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); this.all.push(b); return b;
  }
  #encoders() {
    const fail = (e) => { this.failed = e; this.onError(e); };
    this.video = new VideoEncoder({ error: fail, output: (chunk, meta) => {
      if (meta?.decoderConfig) this.videoConfig = { codec: meta.decoderConfig.codec, width: this.width, height: this.height, description: meta.decoderConfig.description };
      const t = chunk.timestamp / 1e6, key = chunk.type === 'key', data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
      if (key) this.#next(t);
      if (this.open) { const v = this.open.video; v.data.push(data); v.sizes.push(data.length); v.times.push(t); v.keys.push(key); this.stats.encoded++; this.stats.bytes += data.length; }
    } });
    this.video.configure(this.codecs.video);
    if (!this.codecs.audio) return;
    this.audio = new AudioEncoder({ error: fail, output: (chunk, meta) => {
      if (meta?.decoderConfig) this.audioConfig = { codec: meta.decoderConfig.codec, sampleRate: meta.decoderConfig.sampleRate, channels: meta.decoderConfig.numberOfChannels, description: meta.decoderConfig.description };
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); const t = chunk.timestamp / 1e6;
      if (chunk.duration) this.audioConfig.packet = chunk.duration / 1e6;
      const a = this.open ? this.open.audio : (this.early ??= emptySound()); a.data.push(data); a.sizes.push(data.length); a.times.push(t); a.lag.push(this.lag); this.stats.bytes += data.length;
      if (!this.open && a.data.length > 250) for (const k in a) a[k].shift(); // no picture yet: keep 5 seconds
    } });
    this.audio.configure(this.codecs.audio);
  }
  // A key frame begins a new segment. Pictures come back from the card later than the sound, so sound from after the key
  // frame is already waiting in the segment before; it moves over. The old segment is then complete and becomes a Blob.
  #next(t) {
    const s = this.open, from = s ? s.audio : this.early ?? emptySound(), audio = emptySound();
    let cut = from.times.findIndex((x) => x > t - 0.02); if (cut < 0) cut = from.times.length;
    for (const k in audio) audio[k] = from[k].splice(cut);
    this.early = null;
    if (s) { s.blob = new Blob([...s.video.data, ...s.audio.data]); s.video.data = s.audio.data = null; this.segments.push(s);
      if (!this.full) this.disk?.move(s.blob).then((b) => { s.blob = b; }, (e) => { this.full = true; /* what is there already stays until close(): it is part of the run */ this.onError(new Error(`the disk is full or blocked, the run is kept in memory: ${e?.message}`)); }); }
    this.open = { t, video: { data: [], sizes: [], times: [], keys: [] }, audio };
    if (!this.whole) while (this.segments.length > 1 && this.segments[1].t <= t - this.keep) this.segments.shift();
  }
  async #sound(node) {
    const ctx = node.context, base64 = btoa(TAP), load = async () => {
      // From file:// Chrome loads worklets only from data: addresses, some strict hosts only from blob: ones.
      try { await ctx.audioWorklet.addModule('data:text/javascript;base64,' + base64); } catch { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))); }
    };
    if (!TAPS.has(ctx)) TAPS.set(ctx, load()); // a second recorder in the same context: the name is taken, and the module there already
    try { await TAPS.get(ctx); } catch (e) { return this.onError(new Error(`no sound in recordings, the page may not load worklets: ${e.message}`)); }
    this.ctx = ctx; this.tap = new AudioWorkletNode(ctx, 'gc-tap', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit', processorOptions: { size: BLOCK } });
    node.connect(this.tap); this.node = node; let expect = null, take = 0, n = 0, off = 0, cuts = 0; const rate = ctx.sampleRate;
    const feed = (data, t) => { const d = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: data.length / 2, numberOfChannels: 2, timestamp: Math.round(t * 1e6), data }); this.audio.encode(d); d.close(); };
    this.tap.port.onmessage = ({ data: { at, b } }) => {
      if (this.ended || this.closed || this.failed) return; // a last piece may still be on its way when the encoder is gone
      const when = at / rate - this.#offset(); if (when < this.seen + (this.rests ? 0 : STANDS)) this.heard.push({ when, b }); this.#listen(); // later ones are heard while it stands still
    };
    this.hear = (b, t) => {
      if (cuts !== this.cuts) { cuts = this.cuts; take++; n = 0; } // it has stood still: how far the clocks are apart is measured anew
      if (expect === null) expect = Math.min(t, this.first ?? t); // silence from the first picture on, if the sound begins later
      // The context was paused, or the page was asleep: fill with silence, so that sound and picture stay together.
      if (t - expect > 0.08) { this.stats.soundGaps++; take++; n = 0; for (let left = Math.min(t - expect, 3600); left > 0.001;) { const k = Math.max(128, Math.round(Math.min(left, 1) * rate)); feed(new Float32Array(k * 2), expect); expect += k / rate; left -= k / rate; } }
      // The encoder gets one unbroken stream. How far its times are off is averaged over each unbroken take and corrected
      // when the file is written, so neither a bad first estimate nor drifting clocks move the sound against the picture.
      n = Math.min(n + 1, 50); off += (t - expect - off) / n; this.lag = [take, off];
      feed(b, expect); expect += b.length / 2 / rate;
    };
  }
  /** What was heard belongs to the recording as far as pictures have come: whether another one will come nobody knows before. */
  #listen() { while (this.heard.length && this.heard[0].when <= this.seen) { const { when, b } = this.heard.shift(); if (when >= this.since) this.hear(b, when - this.away); } }
  // Seconds between the sound clock and the page clock. currentTime moves in steps, so it is averaged; a paused context
  // stands still, so the average begins anew when it runs again.
  #offset() {
    if (!this.ctx) return 0;
    const now = this.ctx.currentTime - performance.now() / 1000;
    if (this.ctx.state !== 'running') { this.skewN = 0; return this.skew ?? now; }
    if (!this.skewN || Math.abs(now - this.skew) > 0.15) { this.skew = now; this.skewN = 1; } else { this.skewN = Math.min(this.skewN + 1, 60); this.skew += (now - this.skew) / this.skewN; }
    return this.skew;
  }
  /** The game stands still, in a pause or while the next run is built: what goes by until the next picture does not count. */
  rest() { this.rests = true; }
  /**
   * picture: a GPUTexture (rgba8 or bgra8) or a GPUCanvasContext that was drawn in this task. time: seconds, for stepped clocks.
   * shape: width by height of what it shows, if that is not the video's: then what is too much is cut off, and nothing is squeezed.
   */
  frame(picture, time = performance.now() / 1000, shape = this.width / this.height) {
    if (this.closed || this.failed || this.ended) return false;
    const own = this.width / this.height, k = Math.abs(shape / own - 1) < 0.004 ? 1 : own / shape, x = Math.min(1, k), y = Math.min(1, 1 / k); if (x !== this.part[0] || y !== this.part[1]) this.#part(x, y);
    this.#offset(); this.stats.frames++;
    // From here on `time` is that of the recording. After a standstill this picture follows the one before it at once, and what was heard in between is left out.
    if (this.seen === undefined) this.since = time; else if (this.rests || time - this.seen > STANDS) { this.away += time - this.seen - 1 / this.fps; this.since = time; this.cuts++; }
    this.rests = false; this.seen = time; this.#listen(); time -= this.away;
    if (time - this.last < 0.75 / this.fps) return false; // a faster screen than the video
    if (this.video.encodeQueueSize > 8) { this.stats.droppedQueue++; return false; }
    const buffer = this.#buffer(); if (!buffer) { this.stats.droppedBusy++; return false; }
    this.last = time; this.first ??= time; const { device } = this; let texture = picture; const enc = device.createCommandEncoder({ label: 'recorder' });
    if (picture.getCurrentTexture) { // a canvas texture cannot be sampled, so take a copy on the card
      const src = picture.getCurrentTexture(); if (!this.copy || this.copy.width !== src.width || this.copy.height !== src.height || this.copy.format !== src.format) { this.copy?.destroy(); this.copy = device.createTexture({ label: 'recorder copy', size: [src.width, src.height], format: src.format, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING }); }
      enc.copyTextureToTexture({ texture: src }, { texture: this.copy }, [src.width, src.height]); texture = this.copy;
    }
    if (this.bound !== texture) { this.bound = texture; this.group = device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: texture.createView({ format: texture.format }) }, { binding: 2, resource: this.sampler }, { binding: 3, resource: { buffer: this.planes } }] }); }
    const pass = enc.beginComputePass(); pass.setPipeline(this.pipeline); pass.setBindGroup(0, this.group); pass.dispatchWorkgroups(Math.ceil(this.stride / 64), Math.ceil(this.height / 16)); pass.end();
    enc.copyBufferToBuffer(this.planes, 0, buffer, 0, this.size); device.queue.submit([enc.finish()]);
    const asked = performance.now();
    const read = buffer.mapAsync(GPUMapMode.READ).then(() => null, (e) => e), { before } = this;
    // Nobody promises that they come back in the order in which they were taken, and in a file each lasts until the next one: whoever is there early waits for the one before.
    this.before = (async () => {
      const bad = await read; await before; if (this.given) return;
      if (bad) { this.all.splice(this.all.indexOf(buffer), 1); buffer.destroy(); this.onError(bad); return; }
      try {
        if (this.failed) return; this.stats.readMs = Math.max(this.stats.readMs ?? 0, performance.now() - asked);
        const f = new VideoFrame(buffer.getMappedRange(), { format: 'I420', codedWidth: this.width, codedHeight: this.height, timestamp: Math.round(time * 1e6), duration: Math.round(1e6 / this.fps), layout: this.layout, colorSpace: COLOR });
        const key = time - (this.lastKey ?? -9) >= 2; if (key) this.lastKey = time; // of those that could be read: a piece of the film begins with one
        try { this.video.encode(f, { keyFrame: key }); } finally { f.close(); }
      } catch (e) { this.failed ??= e; this.onError(e); } finally { buffer.unmap(); this.free.push(buffer); }
    })();
    return true;
  }
  /** Seconds that can be saved now. */
  get seconds() { const first = this.segments[0] ?? this.open; return first && this.open.video.times.length ? this.open.video.times.at(-1) - first.t : 0; }
  /** The last `seconds`, or everything kept. Starts at a key frame, so it can be up to two seconds longer. Returns at once. */
  clip(seconds = Infinity, name = 'clip') {
    if (this.failed) throw new Error(`Recorder: recording stopped earlier: ${this.failed.message}`);
    if (!this.open?.video.sizes.length) throw new Error('Recorder: nothing is recorded yet; call frame() after drawing');
    const all = [...this.segments, this.open], end = this.open.video.times.at(-1); let from = 0;
    while (from + 1 < all.length && all[from + 1].t <= end - seconds) from++;
    const segments = all.slice(from), { head, duration, soundLead } = mp4Head({ segments, video: this.videoConfig, audio: this.audioConfig ?? null });
    const blob = new Blob([head, ...segments.flatMap((s) => s.blob ?? [...s.video.data, ...s.audio.data])], { type: 'video/mp4' });
    return { blob, seconds: duration, soundLead, name: `${name}.mp4` };
  }
  static download({ blob, name }) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  /** Waits until everything handed over so far is encoded. For tests and before saving at the very end of a run. */
  async flush() { await this.device.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r)); await this.before; await this.video.flush(); await this.audio?.flush(); }
  /** No more pictures come. The encoders and everything on the card are given back once the last one is in; what is kept can still be saved, until close(). */
  async end() { if (this.ended || this.closed) return; this.ended = true; try { await this.flush(); } catch { /* it had failed already */ } this.#give(); }
  #give() { if (this.given) return; this.given = true; try { this.node?.disconnect(this.tap); } catch {} this.tap?.port.postMessage(0); for (const e of [this.video, this.audio]) if (e && e.state !== 'closed') e.close(); for (const b of this.all) b.destroy(); this.planes.destroy(); this.uniform.destroy(); this.copy?.destroy(); }
  close() { if (this.closed) return; this.closed = true; this.#give(); this.disk?.close(); this.segments = []; this.open = null; }
}
