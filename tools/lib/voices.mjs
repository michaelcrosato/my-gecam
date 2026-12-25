// Voices for a game's spoken lines, made on this machine, and ears for whoever has none.
//
//   await install(toolsDir, say)                       the speech model, once (./setup calls it); a machine without it still builds and plays every game
//   await prepareVoices(gameDir, { stage, say })       learns who says what, renders what is missing into games/<name>/voices
//   await listen(stage, { from: 5, to: 20 })           what the microphone recorded: WAV file, picture, words
//
// The voices belong to nobody: they were designed from descriptions (library/make/sounds). The model is Chatterbox Turbo by Resemble AI (MIT).
import { fork, spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { brotliDecompressSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { CAST, keyOf, OFF, plan, roomOf, secondsOf, throatOf } from '../../engine/src/sound/cast.ts'; import { loadIndex } from './library.mjs'; import { speakers } from './speakers.mjs';
const ROOT = path.resolve(import.meta.dirname, '../..'), HOME = path.join(ROOT, '.tools'), RATE = 24000;

// ------------------------------------------------------------------------------------------------ the speech model
const REPO = 'https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX/resolve/d21799bd0354adb85e348b8a0442a8405110a2cf/';
/** File, bytes, SHA-256. */
export const MODEL = [
  ['tokenizer.json', 3562272, '3f04e34bea22f9144d1a19151154095bc9ce0430bf421304f5797e716288a906'], ['tokenizer_config.json', 414, '0d637373c70a54c3c7202c0c12b40ff4f346c329960283f5a88031717d73c66f'],
  ['onnx/embed_tokens_q4.onnx', 2844, 'fd6ba1d22902e8f539d3dd6d7c1c44b98ebb4c84ebbb5e47fcb826ddcf667561'], ['onnx/embed_tokens_q4.onnx_data', 37286384, 'f54a51e234b509b64c3a03bb79e1149fba7e2eba6c2d9c222f18883379e1f5d8'],
  ['onnx/language_model_q4.onnx', 274572, 'b39d03d3f8b943b9e60c6fce3fb41191dbc1df4589f913291db1e214eef669b1'], ['onnx/language_model_q4.onnx_data', 204456572, '2c029dc0acf48752473d8c74c72b5ceaaad76b9886fe106eaf2022142d5b5d5e'],
  ['onnx/conditional_decoder_q4.onnx', 2179022, 'dccb7a6cea3472dc7f7d070eeb70ade18e6327fb4ec61a3d62cf211bfed90ea2'], ['onnx/conditional_decoder_q4.onnx_data', 246397384, 'b5c5317e0b79a1a19dd3d5e2b2091ea06b15716716ab801a54eaeb906c6971ec'],
];
const PACKAGES = { 'onnxruntime-node': '1.31.1', '@huggingface/tokenizers': '0.2.0' };
const place = (tools) => path.join(tools, 'voices'), have = (tools) => fs.existsSync(path.join(place(tools), 'ready.json'));
const mb = (n) => `${Math.round(n / 1e6)} MB`;

/** Called by ./setup. Never stops it: without the model lines are captions with a murmur. Returns one line for the person at the screen. */
export async function install(tools = HOME, say = () => {}) {
  const dir = place(tools);
  if (process.env.GECAM_VOICES === 'no') return 'left out (GECAM_VOICES=no): lines appear as captions with a murmur';
  if (have(tools)) return 'speech model ready';
  try {
    fs.mkdirSync(path.join(dir, 'model/onnx'), { recursive: true });
    if (!fs.existsSync(path.join(dir, 'node_modules/onnxruntime-node/dist'))) {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ private: true, dependencies: PACKAGES }));
      const r = spawnSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }); if (r.status !== 0) throw new Error(`npm: ${String(r.stderr || r.error).trim().split('\n').pop()}`);
      // The package brings the runtime for every system; keep ours.
      const bin = path.join(dir, 'node_modules/onnxruntime-node/bin'); for (const v of fs.readdirSync(bin)) for (const p of fs.readdirSync(path.join(bin, v))) for (const a of fs.readdirSync(path.join(bin, v, p))) if (p !== process.platform || a !== process.arch) fs.rmSync(path.join(bin, v, p, a), { recursive: true, force: true });
    }
    const missing = MODEL.filter(([f, n]) => { try { return fs.statSync(path.join(dir, 'model', f)).size !== n; } catch { return true; } });
    if (missing.length) say(`downloading the speech model, ${mb(missing.reduce((a, m) => a + m[1], 0))}`);
    for (const m of missing) await fetchFile(path.join(dir, 'model', m[0]), m);
    const s = await Speaker.open(tools); if (fs.existsSync(path.join(ROOT, 'library/voices/man.bin'))) { const x = await s.say('Testing.', 'man', 'calm', 1); if (!(x.length > RATE * 0.2)) throw new Error('the model loads but does not speak'); }
    fs.writeFileSync(path.join(dir, 'ready.json'), JSON.stringify({ packages: PACKAGES, model: REPO })); return 'speech model ready: lines in games get voices';
  } catch (e) { return `not installed (${String(e?.message ?? e).split('\n')[0].slice(0, 160)}). Games still build and play, with captions and a murmur. Try again with ./setup`; }
}
async function fetchFile(to, [file, size, sum]) {
  const part = to + '.part';
  for (let tries = 0; ; tries++) {
    try {
      const from = fs.existsSync(part) ? fs.statSync(part).size : 0;
      if (from < size) { const r = await fetch(REPO + file, { headers: { 'user-agent': 'gecam-setup', ...(from ? { range: `bytes=${from}-` } : {}) } }); if (!r.ok) throw new Error(`${r.status} for ${file}`); const w = fs.createWriteStream(part, { flags: from && r.status === 206 ? 'a' : 'w' }); for await (const c of r.body) if (!w.write(c)) await new Promise((f) => w.once('drain', f)); await new Promise((f, no) => w.end((e) => (e ? no(e) : f()))); }
      const h = createHash('sha256'); for await (const c of fs.createReadStream(part)) h.update(c); if (h.digest('hex') !== sum) { fs.rmSync(part, { force: true }); throw new Error(`${file} arrived damaged`); }
      fs.renameSync(part, to); return;
    } catch (e) { if (tries >= 3) throw e; await new Promise((f) => setTimeout(f, 1500 * (tries + 1))); }
  }
}

const START = 6561, STOP = 6562, SILENCE = 4299;
/** What a voice falls back on when it cannot do a manner. */
const INSTEAD = { calm: ['calm'], loud: ['loud', 'scared', 'calm'], scared: ['scared', 'loud', 'calm'], sad: ['sad', 'calm'], air: ['calm'] };
/** Text in, speech out, on the processor. Two lines may be spoken at the same time. */
export class Speaker {
  static async open(tools = HOME, threads = Math.max(2, Math.min(8, os.availableParallelism() >> 1))) {
    const s = new Speaker(), dir = place(tools), req = createRequire(path.join(dir, 'package.json')); s.ort = req('onnxruntime-node'); s.voices = new Map(); s.rows = new Map(); s.dir = path.join(dir, 'model'); s.options = { intraOpNumThreads: threads, logSeverityLevel: 3 };
    const { Tokenizer } = req('@huggingface/tokenizers'), json = (f) => JSON.parse(fs.readFileSync(path.join(s.dir, f), 'utf8')); s.words = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json'));
    [s.embed, s.lm, s.decoder] = await Promise.all(['embed_tokens_q4', 'language_model_q4', 'conditional_decoder_q4'].map((n) => s.ort.InferenceSession.create(path.join(s.dir, 'onnx', n + '.onnx'), s.options))); return s;
  }
  ids(a) { return new this.ort.Tensor('int64', BigInt64Array.from(a, BigInt), [1, a.length]); }
  async look(a) { return (await this.embed.run({ input_ids: this.ids(a) })).inputs_embeds; }
  /** Speech tokens have to be looked up one at a time: the model takes longer lists for text. */
  async row(t) { let r = this.rows.get(t); if (!r) this.rows.set(t, (r = Float32Array.from((await this.look([t])).data))); return r; }
  /**
   * What the model needs to know of a voice in one manner. Acting and person come from different places, or somebody who starts to shout turns into
   * somebody else: the language model hears the acted sample, the part that makes the sound hears two calm seconds first, then the acted ones.
   */
  async voice(name, how) {
    const key = `${name}.${how}`; let v = this.voices.get(key); if (v) return v; const all = readVoice(path.join(ROOT, 'library/voices', name + '.bin')), m = INSTEAD[how].map((h) => all[h]).find(Boolean) ?? all.calm, T = (d, dims) => new this.ort.Tensor('float32', d, dims);
    const D = m.speaker.length, cond = new Float32Array(D * (1 + m.cond.length)); cond.set(m.speaker); for (let i = 0; i < m.cond.length; i++) cond.set(await this.row(m.cond[i]), D * (i + 1));
    const lead = m === all.calm ? 0 : 50, prompt = [...all.calm.prompt.slice(0, lead), ...m.prompt], mel = new Float32Array(prompt.length * 160); mel.set(all.calm.mel.subarray(0, lead * 160)); mel.set(m.mel, lead * 160);
    this.voices.set(key, (v = { cond, D, prompt, x: T(all.calm.x, [1, all.calm.x.length]), mel: T(mel, [1, mel.length / 80, 80]) })); return v;
  }
  async say(text, name, how, seed = 1, { temp = 0.8, most = 900 } = {}) {
    const v = await this.voice(name, how), D = v.D; let q = (seed * 2654435761) | 0 || 1; const rnd = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return (q >>> 0) / 4294967296; };
    const te = await this.look(Array.from(this.words.encode(text).ids, Number)), first = new Float32Array(v.cond.length + te.data.length); first.set(v.cond); first.set(te.data, v.cond.length);
    let e = new this.ort.Tensor('float32', first, [1, first.length / D, D]), n = e.dims[1], pos = Array.from({ length: n }, (_, i) => i); const past = {}, names = this.lm.inputNames.filter((k) => k.startsWith('past')); for (const k of names) past[k] = new this.ort.Tensor('float32', new Float32Array(0), [1, 16, 0, 64]);
    const out = [START]; let ended = false;
    while (out.length < most) {
      const r = await this.lm.run({ inputs_embeds: e, attention_mask: this.ids(Array(n).fill(1)), position_ids: this.ids(pos), ...past }), V = r.logits.dims[2], raw = r.logits.data, l = raw.slice(raw.length - V); for (const t of new Set(out)) l[t] = l[t] < 0 ? l[t] * 1.2 : l[t] / 1.2;
      let m = -Infinity; for (const x of l) if (x > m) m = x; const c = []; for (let i = 0; i < V; i++) { const p = Math.exp((l[i] - m) / temp); if (p > 1e-6) c.push([p, i]); } c.sort((a, b) => b[0] - a[0]); let tot = 0; for (const x of c) tot += x[0]; let acc = 0, k = 0; while (k < c.length && acc < 0.95 * tot) acc += c[k++][0]; let u = rnd() * acc, t = c[0][1]; for (let i = 0; i < k; i++) { u -= c[i][0]; if (u <= 0) { t = c[i][1]; break; } }
      if (t === STOP) { ended = true; break; } out.push(t); e = new this.ort.Tensor('float32', await this.row(t), [1, 1, D]); n++; pos = [n - 1]; for (const p of names) past[p] = r[p.replace('past_key_values', 'present')];
    }
    const w = await this.decoder.run({ speech_tokens: this.ids([...v.prompt, ...out.slice(1).filter((t) => t < START), SILENCE, SILENCE, SILENCE]), speaker_embeddings: v.x, speaker_features: v.mel }), x = Float32Array.from(w.waveform.data); x.ended = ended; return x;
  }
}
/** library/voices/<name>.bin: for each manner the speaker's vector, two short lists of speech tokens and three to five seconds of spectrum in 8 bits. Written by library/make/sounds/pack_voices.mjs. */
export const MEL = [-11.6, 2.4];
export function readVoice(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(0), head = JSON.parse(b.toString('utf8', 4, 4 + n)), d = brotliDecompressSync(b.subarray(4 + n)), at = (o, len) => d.buffer.slice(d.byteOffset + o, d.byteOffset + o + len), out = {};
  for (const [how, h] of Object.entries(head)) { const mel = new Uint8Array(at(h.mel[0], h.mel[1])), W = 80; for (let i = W; i < mel.length; i++) mel[i] = (mel[i] + mel[i - W]) & 255; out[how] = { speaker: new Float32Array(at(h.speaker[0], h.speaker[1] * 4)), cond: new Uint16Array(at(h.cond[0], h.cond[1] * 2)), prompt: new Uint16Array(at(h.prompt[0], h.prompt[1] * 2)), ...(h.x ? { x: new Float32Array(at(h.x[0], h.x[1] * 4)) } : {}), mel: Float32Array.from(mel, (v) => MEL[0] + (v / 255) * (MEL[1] - MEL[0])) }; }
  return out;
}

// ------------------------------------------------------------------------------------------------ from speech to a file
/** Cuts silence off both ends, takes out rumble and brings speech to one loudness. */
export function clean(x) {
  let a1 = 0, y1 = 0; const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { y1 = 0.985 * (y1 + x[i] - a1); a1 = x[i]; y[i] = y1; }
  const H = 240, e = []; for (let p = 0; p + H <= y.length; p += H) { let s = 0; for (let i = p; i < p + H; i++) s += y[i] * y[i]; e.push(Math.sqrt(s / H)); } const top = [...e].sort((a, b) => b - a)[Math.floor(e.length * 0.05)] || 1e-6, on = e.map((v) => v > top * 0.035); let a = on.indexOf(true), b = on.lastIndexOf(true); if (a < 0) { a = 0; b = e.length - 1; }
  const from = Math.max(0, a * H - 0.04 * RATE), to = Math.min(y.length, (b + 1) * H + 0.12 * RATE), z = y.slice(from, to); let s = 0, n = 0; e.forEach((v) => { if (v > top * 0.15) { s += v * v; n++; } }); const g = 0.13 / (Math.sqrt(s / Math.max(1, n)) || 1);
  for (let i = 0; i < z.length; i++) { let v = z[i] * g; const m = Math.abs(v); if (m > 0.7) v = Math.sign(v) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28)); z[i] = v * Math.min(1, i / 120, (z.length - 1 - i) / 960); } return z;
}
/** A real whisper: the shape of mouth and throat stays, the buzz of the vocal cords becomes breath, vowels grow weaker than consonants. */
export function whisper(x, seed = 1) {
  const N = 1024, H = N >> 2, out = new Float32Array(x.length + N), win = Float32Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N)), lift = Math.round(RATE * 0.0019), frames = []; let s = (seed * 2654435761) | 0 || 1; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  for (let p = -N + H; p < x.length; p += H) {
    const re = new Float64Array(N), im = new Float64Array(N); let e = 0; for (let i = 0; i < N; i++) { const v = (x[p + i] ?? 0) * win[i]; re[i] = v; e += v * v; } fft(re, im);
    const c = new Float64Array(N), z = new Float64Array(N); for (let k = 0; k < N; k++) c[k] = Math.log(Math.hypot(re[k], im[k]) + 1e-7) / N; fft(z, c); for (let k = 0; k < N; k++) { const d = Math.min(k, N - k), w = d > lift ? 0 : d === 0 ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * d) / lift); c[k] *= w; z[k] *= w; } fft(c, z); frames.push({ p, e: Math.sqrt(e / N), env: c.map(Math.exp) });
  }
  const top = Math.max(...frames.map((f) => f.e)) || 1;
  for (const f of frames) {
    const re = new Float64Array(N), im = new Float64Array(N); let lo = 0, hi = 0; for (let k = 1; k < N / 2; k++) { const hz = (k * RATE) / N, m = f.env[k] ** 2; if (hz < 1000) lo += m; else if (hz > 2500) hi += m; } const voiced = Math.min(1, Math.max(0, (Math.log10((lo + 1e-12) / (hi + 1e-12)) + 0.3) / 1.5)), g = Math.max(1e-5, f.e / top) ** -0.42 * (1 - 0.72 * voiced);
    for (let k = 1; k < N / 2; k++) { const hz = (k * RATE) / N, j = k * (hz < 1800 ? 0.9 : 0.9 + 0.1 * Math.min(1, (hz - 1800) / 1500)), a = Math.floor(j), env = f.env[a] + (f.env[a + 1] - f.env[a]) * (j - a), tilt = (Math.max(hz, 200) / 1000) ** (0.12 * voiced) * (hz < 260 ? (hz / 260) ** 2 : 1) * (hz > 5000 ? 5000 / hz : 1), ph = 2 * Math.PI * rnd(), m = env * tilt * g; re[k] = re[N - k] = m * Math.cos(ph); im[k] = m * Math.sin(ph); im[N - k] = -im[k]; }
    fft(im, re); for (let i = 0; i < N; i++) if (f.p + i >= 0 && f.p + i < out.length) out[f.p + i] += (re[i] / N) * win[i] * 0.5;
  }
  return out.slice(0, x.length);
}
/** Compresses speech with the Opus encoder of the browser that is here anyway: no other program is needed. Returns Ogg files. */
export async function opus(list, kbps = 26) { const c = await coder(kbps); try { const out = []; for (const x of list) out.push(await c.encode(x)); return out; } finally { await c.close(); } }
/** A browser that packs one recording after the other. */
async function coder(kbps = 26) {
  const { launch } = await import('./chrome.mjs'), { serve } = await import('./serve.mjs'), { findChrome } = await import('./find-chrome.mjs'); process.env.CHROME_PATH ??= findChrome() ?? ''; if (!process.env.CHROME_PATH) delete process.env.CHROME_PATH;
  const srv = await serve(ROOT, { handler: (q, r, u) => { if (u.pathname !== '/') return false; r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>voices</title>'); return true; } }), b = await launch({ gpu: 'swiftshader', timeout: 60000 }), close = async () => { await b.close(); await srv.close(); };
  try {
    const p = await b.newPage({ width: 320, height: 200 }); await p.goto(srv.url, { timeout: 30000 });
    return { close, async encode(x) {
      const pcm = x instanceof Int16Array ? x : Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767), packs = await p.evalWith({ timeout: 60000 }, async (t, rate, bitrate) => {
        const u = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), s = new Int16Array(u.buffer), f = Float32Array.from(s, (v) => v / 32768), got = [], enc = new AudioEncoder({ output: (c) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); got.push(d); }, error: (e) => { throw e; } });
        enc.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate, opus: { application: 'voip', signal: 'voice', frameDuration: 20000, complexity: 10 } }); for (let i = 0; i < f.length + 1200; i += 2400) { const d = new Float32Array(2400); d.set(f.subarray(i, i + 2400)); enc.encode(new AudioData({ format: 'f32', sampleRate: rate, numberOfFrames: 2400, numberOfChannels: 1, timestamp: Math.round((i / rate) * 1e6), data: d })); } await enc.flush(); enc.close();
        return got.map((d) => btoa(String.fromCharCode(...d)));
      }, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'), RATE, kbps * 1000);
      return ogg(packs.map((q) => Buffer.from(q, 'base64')), pcm.length * 2);
    } };
  } catch (e) { await close(); throw e; }
}
const CRC = new Uint32Array(256).map((_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0; });
/** Opus packets of 20 ms into an Ogg file whose length is exact to the sample (48 kHz). */
function ogg(packets, samples) {
  const SKIP = 312, pages = []; let seq = 0; const page = (list, pos, flags) => { const lace = []; for (const p of list) { let n = p.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); } const h = Buffer.alloc(27 + lace.length); h.write('OggS'); h[5] = flags; h.writeBigInt64LE(BigInt(pos), 6); h.writeUInt32LE(0x6765, 14); h.writeUInt32LE(seq++, 18); h[26] = lace.length; Buffer.from(lace).copy(h, 27); const b = Buffer.concat([h, ...list]); let c = 0; for (const v of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ v) & 255]) >>> 0; b.writeUInt32LE(c, 22); pages.push(b); };
  const id = Buffer.alloc(19); id.write('OpusHead'); id[8] = 1; id[9] = 1; id.writeUInt16LE(SKIP, 10); id.writeUInt32LE(RATE, 12); const tags = Buffer.alloc(8 + 4 + 5 + 4); tags.write('OpusTags'); tags.writeUInt32LE(5, 8); tags.write('gecam', 12); page([id], 0, 2); page([tags], 0, 0);
  const need = Math.min(packets.length, Math.ceil((samples + SKIP) / 960)); let run = []; for (let i = 0; i < need; i++) { run.push(packets[i]); const last = i === need - 1; if (last || run.length === 40) { page(run, last ? samples + SKIP : (i + 1) * 960, last ? 4 : 0); run = []; } } return Buffer.concat(pages);
}

// ------------------------------------------------------------------------------------------------ what a game needs
/** Splits source text into code, strings and comments. Returns the text with strings and comments blanked, and the strings. */
function lex(t) {
  const code = t.split(''), strings = []; let i = 0; const blank = (a, b) => { for (let k = a; k < b; k++) if (code[k] !== '\n') code[k] = ' '; };
  while (i < t.length) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') { let j = t.indexOf('\n', i); if (j < 0) j = t.length; blank(i, j); i = j; continue; }
    if (c === '/' && t[i + 1] === '*') { let j = t.indexOf('*/', i + 2); j = j < 0 ? t.length : j + 2; blank(i, j); i = j; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, dynamic = false, raw = ''; while (j < t.length && t[j] !== c) { if (t[j] === '\\') { raw += t[j] + t[j + 1]; j += 2; continue; } if (c === '`' && t[j] === '$' && t[j + 1] === '{') { dynamic = true; let d = 1; const from = j; j += 2; while (j < t.length && d) { if (t[j] === '{') d++; else if (t[j] === '}') d--; j++; } raw += '${' + t.slice(from + 2, j - 1) + '}'; continue; } if (c !== '`' && t[j] === '\n') break; raw += t[j++]; }
      const value = raw.replace(/\\(u\{?[0-9a-fA-F]+\}?|x[0-9a-fA-F]{2}|.)/g, (_, e) => (e[0] === 'u' || e[0] === 'x' ? String.fromCodePoint(parseInt(e.replace(/[ux{}]/g, ''), 16)) : { n: ' ', t: ' ', r: ' ' }[e] ?? e)); strings.push({ from: i, to: j + 1, value, dynamic }); blank(i + 1, j); i = j + 1; continue;
    }
    if (c === '/' && /[=(,:;!&|?{}\n[]\s*$/.test(t.slice(Math.max(0, i - 12), i))) { const m = /^\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])+\/[a-z]*/.exec(t.slice(i)); if (m) { blank(i, i + m[0].length); i += m[0].length; continue; } }
    i++;
  }
  return { code: code.join(''), strings };
}
const closing = (code, i) => { const pair = { '(': ')', '[': ']', '{': '}' }[code[i]], open = code[i]; let d = 0; for (let k = i; k < code.length; k++) { if (code[k] === open) d++; else if (code[k] === pair && !--d) return k; } return code.length; };
/** Arguments of the call whose bracket opens at `i`, as ranges. */
function args(code, i) { const end = closing(code, i), out = []; let d = 0, from = i + 1; for (let k = i + 1; k < end; k++) { if ('([{'.includes(code[k])) d++; else if (')]}'.includes(code[k])) d--; else if (code[k] === ',' && !d) { out.push([from, k]); from = k + 1; } } if (code.slice(from, end).trim() || /['"`]/.test(code.slice(from, end))) out.push([from, end]); return out; }
/** What people say without being told to (engine/src/people/mind.ts): warnings and pleas of whoever fights or is afraid. No game's source holds these lines. */
export function ownLines(file = path.join(ROOT, 'engine/src/people/mind.ts')) {
  const text = fs.readFileSync(file, 'utf8'), { code, strings } = lex(text), out = []; let mind = '';
  for (const m of code.matchAll(/\bclass\s+(\w+)|\.\s*shout\s*\(/g)) {
    if (m[1]) { mind = m[1]; continue; } const [said, how] = args(code, m.index + m[0].length - 1), o = how ? text.slice(...how) : '', mood = /\bmood\s*:\s*'(\w+)'/.exec(o)?.[1] ?? (mind === 'Afraid' ? 'scared' : 'angry');
    for (const s of strings) if (said && s.from >= said[0] && s.to <= said[1]) out.push({ who: mind === 'Afraid' ? 'fears' : 'fights', text: s.value, mood, loud: /\bloud\s*:\s*true/.test(o) });
  }
  return out;
}

/** Short lines that lie ready in the library, spoken by its usual voices (library/make/sounds/phrases.mjs): radio, commentators, police, soldiers, people in fear. */
let shelf = null; const loose = (t) => t.toLowerCase().replace(/[^a-z0-9'?]+/g, ' ').trim();
export function readyMade(l) {
  if (!shelf) { shelf = new Map(); const at = path.join(ROOT, 'library/voices/phrases'); if (fs.existsSync(at + '.json')) { const all = fs.readFileSync(at + '.bin'); for (const [key, [from, size, seconds, text]] of Object.entries(JSON.parse(fs.readFileSync(at + '.json', 'utf8')))) shelf.set(`${key.split('.', 2).join('.')}.${loose(text)}`, { file: all.subarray(from, from + size), seconds }); } }
  return shelf.get(`${l.voice}.${l.how}.${loose(l.text)}`) ?? null;
}
const sources = (dir) => { const out = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['assets', 'out', 'voices', 'node_modules'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|js|mjs)$/.test(e.name)) out.push(p); } }; walk(dir); return out; };
const seedOf = (key, k) => { let h = 7 + k * 977; for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return (h % 100000) + 1; };

/** Which voices have to say what: `heard` in a run of the autopilot, and whatever the source holds beyond that. */
async function wanted(files, heard, cast, items) {
  const want = new Map(), notes = [], open = [], low = (t) => plan(t, 'man').text.toLowerCase(), said = new Map(), named = new Set(), talk = new Map(), where = (l) => `${path.relative(process.cwd(), l.file)}:${l.line}`; let src = { people: [], lines: [] }, whole = true;
  for (const l of heard) { want.set(keyOf(l), l); const t = l.text.toLowerCase(), k = said.get(t); if (k) k.push(l.voice); else said.set(t, [l.voice]); if (l.named) named.add(t); if (!l.radio) talk.set(l.voice, (talk.get(l.voice) ?? 0) + 1); }
  try { src = await speakers(files, new Set(Object.keys(CAST))); } catch (e) { whole = false; notes.push(`the lines in the source could not be read, so only those have a voice that the autopilot said (${String(e?.message ?? e).split('\n')[0].slice(0, 160)}).`); }
  // The run knows people by their names and by their place in the state, the source by variable, field and name.
  const met = new Map(Object.entries(cast).map(([k, c]) => [k.toLowerCase(), c])), look = (id) => { const it = items[id], d = it?.data; return it?.kind !== 'person' || !d ? null : d.voice ?? (d.child ? (d.sex === 'f' ? 'girl' : 'boy') : d.age < 19 ? (d.sex === 'f' ? 'girl_teen' : 'boy_teen') : d.age > 58 ? (d.sex === 'f' ? 'old_woman' : 'old_man_slow') : d.sex === 'f' ? 'woman' : d.age > 42 ? 'man_gravel' : 'man'); };
  const own = (p) => (p.voices.length ? p.voices : [...new Set(p.ids.map(look))]).filter((v) => CAST[v]), many = new Map(); for (const p of src.people) for (const v of own(p)) many.set(v, (many.get(v) ?? 0) + 1);
  /** Voices this person may have. People who share a plain voice get different throats, and who comes first shows only in a run. */
  const voicesOf = (p) => { const run = [...new Set(p.names.map((n) => met.get(n.toLowerCase())?.voice).filter(Boolean))], o = own(p); return run.length && o.length < 2 ? run : [...new Set([...run, ...o.flatMap((v) => (many.get(v) > 1 ? [0, 1, 2].map((n) => throatOf(v, n).voice) : [v]))])]; };
  const everyone = [...new Set([...Object.values(cast).map((c) => c.voice), ...src.people.flatMap(voicesOf)])].filter((v) => CAST[v]).sort((a, b) => (talk.get(b) ?? 0) - (talk.get(a) ?? 0));
  // Lines that were said or prepared but are not written out in the source: then the ones put together in the code are probably among them.
  const spelt = new Set([...src.lines.filter((l) => l.text), ...ownLines()].map((l) => low(l.text))), tables = heard.some((h) => !spelt.has(h.text.toLowerCase()));
  for (const l of src.lines) {
    if (l.text === null) { const shape = l.parts?.join('...') || l.code, like = l.parts && new RegExp(l.parts.map((p) => plan(p, 'man').text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 'i'); if (l.parts?.some((p) => /[a-z]{2}/i.test(p)) ? !heard.some((h) => like.test(h.text)) : !tables) notes.push(`${where(l)}: "${shape}" is put together while the game runs, and the autopilot never said it.\n  Fix: write the possible sentences out in full in the source, for example in a list, or name each with g.sound.prepare(text, { voice }) when the game begins; until then it is a murmur.`); continue; }
    const t = low(l.text); if (!t) continue; let voices = l.sure ? [...new Set([...l.voices, ...l.people.flatMap(voicesOf)])].filter((v) => CAST[v]) : []; const before = said.get(t);
    // prepare() has settled it, or the run: only a speaker the source is sure of comes on top.
    if (!voices.length && before) continue; if (voices.length > 3 && named.has(t)) continue; if (!voices.length || voices.length > 3) { const all = voices.length ? voices : everyone; voices = [...new Set([...(before ?? []).filter((v) => all.includes(v)), ...all.toSorted((a, b) => (talk.get(b) ?? 0) - (talk.get(a) ?? 0))])].slice(0, 3); if (!before) open.push([l, voices]); }
    const moods = l.moods.length ? l.moods : [...new Set(l.people.flatMap((p) => p.moods))]; if (!moods.length) moods.push('calm');
    // Where the manner depends on what happens, the one he used in the run will do.
    for (const v of voices) if (l.firm && l.moods.length + +l.loud[0] || !before?.includes(v)) for (const mood of moods) for (const loud of l.loud) { const p = plan(l.text, v, mood, loud), room = l.radio ?? (l.call === 'speak' && !l.placed && (l.over || OFF.test(v)) ? roomOf(v) : null), k = keyOf(p); if (!want.has(k)) want.set(k, { voice: p.voice, how: p.how, text: p.text, ...(room ? { radio: room } : {}) }); }
  }
  // Who fights or is afraid also says things nobody wrote, and the autopilot hears only some of them.
  for (const c of Object.values(cast)) if (CAST[c.voice]) for (const l of ownLines()) if (c[l.who]) { const p = plan(l.text, c.voice, l.mood, l.loud); want.set(keyOf(p), { voice: p.voice, how: p.how, text: p.text }); }
  if (open.length) { const nobody = !everyone.length, one = open[0]; notes.push(`the source does not tell who says ${open.length > 1 ? `these ${open.length} lines` : 'this line'}; ${nobody ? 'nobody in this game has a voice, so they are a murmur' : 'each was rendered for those who might, up to three'}:\n${open.slice(0, 10).map(([l, v]) => `    ${where(l)}  ${JSON.stringify(l.text)}${v.length ? `  ${v.join(', ')}` : ''}`).join('\n')}${open.length > 10 ? `\n    and ${open.length - 10} more` : ''}\n  Fix: say it on the person (dale.say('...')), put the speaker beside it in the table ({ who: 'dale', text: '...' }), or name it once when the game begins: g.sound.prepare(${JSON.stringify(one[0].text)}, { voice: '${one[1][0] ?? 'man'}' }).`); }
  return { want, notes, whole };
}

/** Rendered lines are kept for all games and clones on this machine. A line is rendered again only when words, voice, manner or the way of rendering change. */
const cacheDir = () => path.join(process.env.GECAM_CACHE || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'gecam') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/gecam') : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'gecam')), 'voices');
const prints = new Map(); export function cacheKey(l) {
  if (!prints.size) prints.set('', createHash('sha1').update([Speaker, clean, whisper, render, coder, ogg].map(String).join('\n') + JSON.stringify([INSTEAD, MEL, START, STOP, SILENCE, RATE, MODEL, PACKAGES])).digest('hex')); if (!prints.has(l.voice)) { const f = path.join(ROOT, 'library/voices', l.voice + '.bin'); prints.set(l.voice, fs.existsSync(f) ? createHash('sha1').update(fs.readFileSync(f)).digest('hex') : ''); }
  return createHash('sha1').update(JSON.stringify([prints.get(''), prints.get(l.voice), l.voice, l.how, l.text])).digest('hex');
}
const cached = (dir, l) => { try { const b = fs.readFileSync(path.join(dir, cacheKey(l) + '.line')), k = b.indexOf(10); return { ...JSON.parse(b.subarray(0, k)), file: b.subarray(k + 1) }; } catch { return null; } };
/** Written beside and moved into place: another game may read it at this moment. A machine that cannot keep it renders again, that is all. */
const remember = (dir, l, { file, ...more }) => { try { fs.mkdirSync(dir, { recursive: true }); const to = path.join(dir, cacheKey(l) + '.line'), tmp = `${to}.${process.pid}.tmp`; fs.writeFileSync(tmp, Buffer.concat([Buffer.from(JSON.stringify({ ...more, voice: l.voice, how: l.how, text: l.text }) + '\n'), file])); fs.renameSync(tmp, to); } catch { /* fine */ } };

/** How many can speak at once: a quarter of the processors, 0.65 GB each and one for the rest, never more than 70 % of the free memory, and one more only for every three lines. */
export function crew(lines, { cores = os.availableParallelism(), free = process.availableMemory?.() ?? os.freemem(), asked = +process.env.GECAM_WORKERS } = {}) { const n = asked > 0 ? asked : Math.min(cores / 4, (free - 1e9) / 0.65e9, (free * 0.7) / 0.65e9, lines / 3), workers = Math.max(1, Math.min(12, Math.floor(n))); return { workers, threads: Math.max(1, Math.min(8, Math.floor(cores / workers))) }; }
/** Speaks all lines, several at once, each speaker in a process of his own. `done(key, line, samples, doubt)` gets them one by one, in any order. */
async function speakAll(todo, { tools, say, done }) {
  const { workers, threads } = crew(todo.length), left = todo.map(([key, l]) => ({ key, l, tries: 0 })), t0 = Date.now(); let ready = 0, told = Date.now(), alive = 0, writing = Promise.resolve(), trouble = '';
  say(`voices: rendering ${todo.length} line${todo.length > 1 ? 's' : ''}${workers > 1 ? `, ${workers} at a time` : ''}`);
  await new Promise((finished, failed) => {
    const all = []; let over = false; const stop = (e) => { if (over) return; over = true; for (const c of all) c.kill(); if (e) failed(e); else finished(); };
    for (let k = 0; k < workers; k++) {
      const c = fork(fileURLToPath(import.meta.url), ['--speak', tools, String(threads)], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'], execArgv: ['--disable-warning=ExperimentalWarning'] }); let job = null, err = ''; all.push(c); alive++; c.stderr.on('data', (d) => { err = (err + d).slice(-600); });
      const next = () => { job = left.shift() ?? null; if (job) c.send({ key: job.key, l: job.l }); else c.kill(); };
      c.on('message', (m) => {
        if (over) return; if (m.ready) { next(); return; } const { key, l } = job; job = null; if (m.error) { trouble = m.error; stop(new Error(`voices: "${l.text}" (${l.voice}) could not be rendered: ${m.error}`)); return; }
        ready++; writing = writing.then(() => done(key, l, m.pcm, m.doubt)); writing.catch(stop); next(); if (ready === todo.length) { writing.then(() => stop(), stop); return; }
        if (Date.now() - told > 10000) { told = Date.now(); const s = ((told - t0) / 1000 / ready) * (todo.length - ready); say(`voices: ${ready} of ${todo.length}, about ${s < 90 ? `${Math.ceil(s / 5) * 5} s` : `${Math.round(s / 60)} min`} to go`); }
      });
      // One that dies, for want of memory perhaps, hands its line to the others.
      c.on('exit', (code, signal) => { alive--; if (over) return; if (job) { if (++job.tries < 3) left.unshift(job); trouble = err.trim().split('\n').at(-1) || `ended with ${signal ?? code}`; job = null; } if (!alive && ready < todo.length) stop(new Error(`voices: the speech model stopped after ${ready} of ${todo.length} lines (${trouble}).\n  Fix: close something that needs memory and run it again; what is finished is kept. GECAM_WORKERS=1 renders one line at a time.`)); });
    }
  });
}
/** The other side of it: this file started as `node voices.mjs --speak <tools> <threads>`. */
async function speakHere([tools, threads]) {
  process.on('disconnect', () => process.exit(0)); const speaker = await Speaker.open(tools, +threads);
  process.on('message', async ({ key, l }) => { try { const x = await render(speaker, key, l); process.send({ pcm: Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767), doubt: x.doubt }); } catch (e) { process.send({ error: String(e?.message ?? e).slice(0, 300) }); } }); process.send({ ready: true });
}

/**
 * Gives a game's spoken lines a voice. Learns them from a run of the autopilot and from the source, renders what is not there yet and keeps it in
 * <game>/voices (belongs into the repository: then nobody else needs the model). Quick when nothing changed.
 *   stage   (dir) => Promise<Stage>: runs the game when its source changed since the last time
 *   asked   instead of that: what `gecam.session.run.sound.wanted()` said after a run that took place anyway
 *   cache   where rendered lines are kept for all games; null = nowhere
 */
export async function prepareVoices(gameDir, { stage, asked = null, say = console.log, seconds = 300, tools = HOME, fresh = false, cache = cacheDir() } = {}) {
  const dir = path.join(gameDir, 'voices'), files = sources(gameDir), index = path.join(dir, 'index.json'), memo = path.join(dir, 'lines.json'), read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const plain = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n'); if (!/\.\s*(say|speak)\s*\(/.test(plain) && !fs.existsSync(index)) return { lines: 0, made: 0, ready: 0, missing: 0, notes: [] };
  const print = createHash('sha1').update('3' + plain).digest('hex').slice(0, 12), old = read(memo, { source: '', lines: [], cast: {} }), item = read(index, {}).lines ?? null, known = fresh ? {} : { ...(item?.data ?? {}) };
  if (!asked && (old.source !== print || fresh) && stage) {
    const s = await stage(gameDir); try { await s.call('begin', true); let st, t = 0; do { st = await s.call('advance', 15, 0); t += 15; } while (t < seconds && !st.over); asked = await s.page.eval(() => gecam.session.run.sound.wanted?.(gecam.session.state) ?? null); } finally { await s.close(); }
  }
  // Lines heard in earlier runs of the same source stay wanted: another run may take another turn.
  const heard = [...(asked?.lines ?? []), ...(old.source === print ? old.lines : [])], cast = { ...old.cast, ...(asked?.cast ?? {}) }, { want, notes, whole } = await wanted(files, heard, cast, loadIndex(gameDir)), file = (k) => path.join(dir, k + '.opus');
  const open = [...want].filter(([k]) => !known[k] || !fs.existsSync(file(k))), todo = [], gone = whole ? Object.keys(known).filter((k) => !want.has(k)) : []; let made = 0, ready = 0, again = 0, spoken = 0;
  const take = (key, l, bytes, secs, doubt) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(key), bytes); known[key] = { voice: l.voice, how: l.how, text: l.text, seconds: secs, ...(l.radio ? { radio: l.radio } : {}), ...(doubt ? { doubt } : {}) }; };
  for (const [key, l] of open) { const r = readyMade(l), c = r || !cache ? null : cached(cache, l); if (r) { take(key, l, r.file, r.seconds); ready++; } else if (c) { take(key, l, c.file, c.seconds, c.doubt); again++; } else todo.push([key, l]); }
  if (ready) say(`voices: ${ready} short line${ready > 1 ? 's' : ''} taken from the library`); if (again) say(`voices: ${again} line${again > 1 ? 's' : ''} rendered before on this machine`);
  const write = () => {
    const keys = Object.keys(known).filter((k) => fs.existsSync(file(k))).sort(); if (!keys.length && !fs.existsSync(index)) return;
    fs.mkdirSync(dir, { recursive: true }); const entry = { kind: 'lines', about: 'Spoken lines of this game', hidden: true, always: true, files: Object.fromEntries(keys.map((k) => [k, k + '.opus'])), data: Object.fromEntries(keys.map((k) => [k, known[k]])), bytes: keys.reduce((n, k) => n + fs.statSync(file(k)).size, 0), licence: 'CC0-1.0', author: 'rendered for this game with designed voices', source: 'tools/lib/voices.mjs' };
    const put = (f, v) => { const t = JSON.stringify(v, null, 1) + '\n'; if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== t) fs.writeFileSync(f, t); }; put(index, { lines: entry });
    if (asked || old.source === print) put(memo, { source: print, lines: [...new Map(heard.map((l) => [keyOf(l), { voice: l.voice, how: l.how, text: l.text, ...(l.radio ? { radio: l.radio } : {}), ...(l.named ? { named: true } : {}) }])).values()], cast });
  };
  if (todo.length && !have(tools)) say(`voices: ${todo.length} of ${want.size} lines have no voice yet and will be a murmur.\n  Fix: ./setup installs the speech model (490 MB), then run this again.`);
  else if (todo.length) {
    const t0 = Date.now(), packer = await coder(); try { await speakAll(todo, { tools, say, async done(key, l, pcm, doubt) { const bytes = await packer.encode(pcm), secs = +(pcm.length / RATE).toFixed(2); if (cache) remember(cache, l, { file: bytes, seconds: secs, ...(doubt ? { doubt } : {}) }); take(key, l, bytes, secs, doubt); made++; spoken += secs; if (doubt) notes.push(`"${l.text}" (${l.voice}): ${doubt}.\n  Fix: reword it a little, then listen with ./gecam sound.`); } }); } finally { write(); await packer.close(); }
    say(`voices: ${made} lines, ${spoken.toFixed(0)} s of speech in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  for (const k of gone) { delete known[k]; fs.rmSync(file(k), { force: true }); } write();
  for (const n of [...new Set(notes)].slice(0, 12)) say(n); return { lines: want.size, made, ready, again, missing: [...want.keys()].filter((k) => !known[k]).length, notes: [...new Set(notes)] };
}
/** One line, spoken again when it came out much too short, too long or never ended. */
async function render(speaker, key, l) {
  const want = secondsOf(l.text); let best = null, off = Infinity;
  for (let k = 0; k < 4; k++) {
    const x = clean(await speaker.say(l.text, l.voice, l.how, seedOf(key, k), { most: Math.round(want * 25 * 2.6 + 60) })), s = x.length / RATE, wrong = Math.abs(Math.log(s / want)); const bad = !x.ended && false;
    if (wrong < off) { off = wrong; best = x; } if (!bad && s > want * 0.45 && s < want * 2.1 + 0.8) break;
  }
  const x = l.how === 'air' ? clean(whisper(best, seedOf(key, 9))) : best, s = x.length / RATE; if (s < want * 0.35 || s > want * 2.6 + 1) x.doubt = `came out ${s < want ? 'very short' : 'very long'} (${s.toFixed(1)} s)`; return x;
}

// ------------------------------------------------------------------------------------------------ ears
/** WAV file from interleaved 16-bit samples. */
export function wav(pcm, rate, channels = 2) {
  const b = Buffer.alloc(44); b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.byteLength, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([b, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)]);
}
/**
 * Records what the player would hear from `from` to `to` seconds of the autopilot's run. `stage` is an open Stage on which `begin` was called.
 * Returns { wav, png, text }: the recording, its loudness and notes over time as a picture, and what was heard in words.
 */
export async function listen(stage, { from = 5, to = 20 } = {}) {
  if (!(to > from)) throw new Error(`--to ${to} is not after --from ${from}.\n  Fix: for example --from 5 --to 20`);
  // Two seconds of run-up: the gain control and the hall need to know what came before.
  const lead = Math.min(2, from); let st = from > lead ? await stage.call('advance', from - lead, 0) : null;
  // Feet tell of a step when a body is posed, which otherwise happens only for a picture. All times are the game's own: while somebody reads a note they stand still.
  const zero = await stage.page.eval(() => { const run = gecam.session.run, s = run.sound, folk = run.made?.get('people'), step = s.step.bind(s); if (typeof folk?.frame === 'function') s.step = (dt) => { folk.frame(dt); step(dt); }; s.listen(); return run.time; });
  if (!st?.over) st = await stage.call('advance', to - zero, 0);
  const got = await stage.page.evalWith({ timeout: 120000 }, () => { const h = gecam.session.run.sound.heard(), u = new Uint8Array(h.pcm.buffer); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return { rate: h.rate, pcm: btoa(t), heard: h.heard, curve: h.curve, clipped: h.clipped, own: h.own }; });
  const raw = Buffer.from(got.pcm, 'base64'), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), skip = Math.max(0, from - zero), pcm = all.subarray(Math.round(skip * got.rate) * 2), end = Math.min(to, zero + all.length / 2 / got.rate), at = `${end.toFixed(0)} s`;
  // An end is an end; a sheet of paper, a question or a menu is none: game time only waits there.
  const why = end > to - 0.5 ? '' : st.over ? `The game ended at ${at}${st.over.title ? ` ("${st.over.title}")` : ''}` : `Game time stood still at ${at}: a note, a question or a menu waits for an answer the autopilot does not give. The game is not over`;
  if (pcm.length < got.rate) throw new Error(`${why || `nothing was recorded after second ${from}`}; there is nothing to hear from second ${from} on.\n  Fix: ${st.over || !why ? 'listen earlier, for example --from 5 --to 20' : 'let the autopilot answer it (./gecam help input), or listen earlier'}`);
  const heard = got.heard.map((h) => ({ ...h, at: h.at + zero })).filter((h) => h.at + h.seconds > from), curve = got.curve.map(([t, l, g]) => [t + zero, l, g]).filter(([t]) => t >= from);
  const a = analyse(pcm, got.rate), png = Buffer.from(await stage.page.evalWith({ timeout: 60000 }, paint, { from, to: end, curve, heard, spec: a.spec, bands: a.bands, tape: a.level }), 'base64');
  return { wav: wav(pcm, got.rate), png, text: words(heard, curve, a, got.own) + (why ? `\n  ${why}; the recording stops there.` : ''), heard, curve, ...a };
}
/** Loudness of the recording ten times a second in dBFS, and its spectrum in 40 bands. */
function analyse(pcm, rate) {
  const n = pcm.length >> 1, hop = Math.round(rate / 20), level = [], spec = [], N = 2048, bands = Array.from({ length: 41 }, (_, i) => 60 * (16000 / 60) ** (i / 40)); let peak = 0, sum = 0;
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let p = 0; p + hop <= n; p += hop) {
    let e = 0; for (let i = p; i < p + hop; i++) { const v = (pcm[i * 2] + pcm[i * 2 + 1]) / 65536; e += v * v; peak = Math.max(peak, Math.abs(pcm[i * 2]), Math.abs(pcm[i * 2 + 1])); } sum += e; level.push(+(10 * Math.log10(e / hop + 1e-10)).toFixed(1));
    const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = ((pcm[(p + i) * 2] ?? 0) / 32768) * win[i]; fft(re, im);
    spec.push(bands.slice(0, 40).map((f, k) => { let q = 0, c = 0; for (let j = Math.max(1, Math.floor((f * N) / rate)); j <= Math.max(1, Math.floor((bands[k + 1] * N) / rate)) && j < N / 2; j++) { q += re[j] ** 2 + im[j] ** 2; c++; } return Math.round(10 * Math.log10(q / Math.max(1, c) + 1e-9)); }));
  }
  return { level, spec, bands: bands.map(Math.round), peak: +(20 * Math.log10(peak / 32768 + 1e-6)).toFixed(1), loud: +(10 * Math.log10(sum / Math.max(1, level.length * hop) + 1e-10)).toFixed(1) };
}
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = (-2 * Math.PI) / l, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < l / 2; k++) { const p = i + k, r = p + l / 2, tr = re[r] * cr - im[r] * ci, ti = re[r] * ci + im[r] * cr; re[r] = re[p] - tr; im[r] = im[p] - ti; re[p] += tr; im[p] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
/** What an ear would tell: how loud, what stood out, which lines can be understood. */
const MIC = { shirt: 'through a microphone under the shirt', hand: 'through the microphone in the hand' };
/** The usual remedy for a line that cannot be understood, by what is louder. A radio in the ear, a narrator and commentators are laid over the recording, as a sound mixer does. */
const cure = (n) => (/^"/.test(n) ? 'two people talk at once: `yield` the first line, or leave out `over: true`; close to each other they then take turns.' : /shot|burst|gun|explosion|artillery|grenade|impact/.test(n) ? 'nobody is understood while there is shooting: let him speak a second later, or say it again afterwards.' : /^engine/.test(n) ? 'let him speak when it idles or has passed, or `loud: true`; a radio in the ear or a commentator is laid over the recording: { over: true } without `at`.' : /^music/.test(n) ? 'turn the music down while they talk: g.sound.music(id, { gain: 0.4 }).' : /^ambience|rain|wind/.test(n) ? 'bring the speaker nearer to the camera, `loud: true`, or a quieter ambience: { gain: 0.5 }; a radio in the ear is laid over the recording: { over: true } without `at`.' : 'bring the speaker nearer to the camera, `loud: true`, or stop what is louder; a radio in the ear, a narrator or commentators: { over: true } without `at`.');
function words(heard, curve, a, own) {
  const lv = curve.map((c) => c[1]).sort((x, y) => x - y), mid = lv[lv.length >> 1] ?? 0, out = [], quiet = a.level.filter((x) => x < -50).length / Math.max(1, a.level.length);
  out.push(`At the microphone: ${Math.round(lv[Math.floor(lv.length * 0.1)] ?? 0)} to ${Math.round(lv.at(-1) ?? 0)} dB, mostly ${Math.round(mid)} (the camera itself, with wind and hand: ${own}). On tape: ${a.loud} dBFS on average, peak ${a.peak}${quiet > 0.5 ? '; more than half of it is nearly silent' : ''}.`);
  const lines = heard.filter((h) => h.speech), rest = heard.filter((h) => !h.speech && h.above > -16);
  for (const h of lines) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}  ${h.above >= 6 ? 'clear' : h.above >= 0 ? 'understandable' : h.above >= -6 ? 'hard to understand' : 'drowned out'}${h.above < 0 && h.by?.length ? ` under ${h.by.map(([n, d]) => `${n} (${d >= 0 ? '+' : ''}${d} dB)`).join(' and ')}` : ''} (${h.mic ? `${MIC[h.mic]}, ` : h.laid ? 'laid over the programme, ' : `${h.db} dB, `}${h.above >= 0 ? '+' : ''}${h.above} dB against ${h.mic ? "the camera's microphone" : h.laid ? 'its sound' : 'everything else'})`);
  // What helps depends on what is louder.
  const cures = new Set(); for (const h of lines) if (h.above < 0) cures.add(cure(h.by?.[0]?.[0] ?? '')); for (const c of cures) out.push(`  Fix: ${c}`);
  const same = new Map(); for (const h of rest) { const k = same.get(h.what); if (k) { k.n++; k.db = Math.max(k.db, h.db); k.last = h.at; } else same.set(h.what, { ...h, n: 1, last: h.at }); }
  for (const h of [...same.values()].sort((x, y) => x.at - y.at).slice(0, 30)) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}${h.n > 1 ? ` x ${h.n} until ${h.last.toFixed(1)} s` : ''}  ${h.mic ? MIC[h.mic] : h.laid ? 'laid over the programme' : `${h.db} dB${h.above > 3 ? ', stands out' : ''}`}`);
  if (!heard.length) out.push('  Nothing but the surroundings was heard.'); return out.join('\n');
}
/** Runs in the page: loudness and spectrum over time, with names where things begin. */
async function paint({ from, to, curve, heard, spec, bands, tape }) {
  const W = 1200, H = 640, L = 64, R = 20, c = new OffscreenCanvas(W, H), x = c.getContext('2d'), X = (t) => L + ((t - from) / (to - from)) * (W - L - R); x.fillStyle = '#101214'; x.fillRect(0, 0, W, H); x.font = '13px sans-serif';
  const top = 210, h1 = 250, h2 = 120, y2 = top + h1 + 34; const im = x.createImageData(spec.length, 40); for (let i = 0; i < spec.length; i++) for (let k = 0; k < 40; k++) { const v = Math.max(0, Math.min(1, (spec[i][k] + 45) / 75)), o = ((39 - k) * spec.length + i) * 4; im.data[o] = 255 * Math.min(1, v * 1.7); im.data[o + 1] = 255 * Math.max(0, v * 1.6 - 0.45); im.data[o + 2] = 255 * Math.max(0.09, 0.5 * Math.sin(v * 3.1)); im.data[o + 3] = 255; }
  const s = new OffscreenCanvas(spec.length, 40); s.getContext('2d').putImageData(im, 0, 0); x.imageSmoothingEnabled = false; x.drawImage(s, L, top, W - L - R, h1);
  x.fillStyle = '#9aa4ad'; x.textAlign = 'right'; for (const f of [100, 300, 1000, 3000, 10000]) { const y = top + h1 - (Math.log(f / bands[0]) / Math.log(bands[40] / bands[0])) * h1; x.fillText(f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`, L - 6, y + 4); }
  const Y = (d) => y2 + h2 - ((d - 20) / 110) * h2; x.strokeStyle = '#2b3238'; for (const d of [40, 60, 80, 100, 120]) { x.beginPath(); x.moveTo(L, Y(d)); x.lineTo(W - R, Y(d)); x.stroke(); x.fillText(`${d} dB`, L - 6, Y(d) + 4); }
  const line = (pts, color, w) => { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); x.lineWidth = 1; };
  line(tape.map((d, i) => [X(from + i / 20), Y(Math.max(20, 130 + d * 1.4))]), '#5b6b78', 1); line(curve.map(([t, d]) => [X(t), Y(Math.max(20, Math.min(130, d)))]), '#ffc14d', 2);
  x.textAlign = 'left'; x.fillStyle = '#ffc14d'; x.fillText('sound level at the microphone', L + 4, y2 - 6); x.fillStyle = '#7d8d9a'; x.fillText('level on the tape', L + 210, y2 - 6); x.fillStyle = '#9aa4ad'; const st = Math.max(1, Math.round((to - from) / 15)); for (let t = Math.ceil(from); t <= to; t += st) { x.fillText(`${t}`, X(t) - 6, H - 8); x.strokeStyle = '#2b3238'; x.beginPath(); x.moveTo(X(t), top); x.lineTo(X(t), H - 22); x.stroke(); }
  // names above, in rows, so that they do not cover each other
  const rows = []; for (const h of heard.filter((q) => q.speech || q.above > -12)) { const name = h.what.length > 46 ? h.what.slice(0, 44) + '...' : h.what, a = X(Math.max(from, h.at)), w = x.measureText(name).width + 14; let r = rows.findIndex((e) => e < a); if (r < 0) { if (rows.length > 10) continue; r = rows.length; rows.push(0); } rows[r] = a + w; const y = top - 14 - r * 17; x.fillStyle = h.speech ? '#7fd1ff' : h.above > 3 ? '#ffffff' : '#a7b0b8'; x.fillText(name, a + 4, y); x.strokeStyle = x.fillStyle; x.globalAlpha = 0.5; x.beginPath(); x.moveTo(a, y - 9); x.lineTo(a, top); x.stroke(); x.globalAlpha = 1; }
  const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t);
}

if (process.argv[2] === '--speak' && process.send && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await speakHere(process.argv.slice(3));
