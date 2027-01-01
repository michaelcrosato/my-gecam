// Voices for a game's spoken lines, made on this machine, and ears for whoever has none.
//
//   await install(toolsDir, say)                       the speech model, once (./setup calls it); a machine without it still builds and plays every game
//   await prepareVoices(gameDir, { stage, say })       learns who says what, renders what is missing into games/<name>/voices
//   await listen(stage, { from: 5, to: 20 })           what the microphone recorded: WAV file, picture, words
//
// The voices belong to nobody: they were designed from descriptions (library/make/sounds). The model is Chatterbox Turbo by Resemble AI (MIT); what it says is heard and checked by
// Whisper base.en of OpenAI (MIT).
import { fork, spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { brotliDecompressSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { CAST, keyOf, OFF, plan, roomOf, secondsOf, throatOf } from '../../engine/src/sound/cast.ts'; import { loadIndex, madeOf, shown, sources } from './library.mjs'; import { ask } from './reader.mjs'; import { whoSays } from './survey.mjs';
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
const EARS = 'https://huggingface.co/onnx-community/whisper-base.en/resolve/51eefc0af78b103839eda9e7e4f4186acc6517fe/';
/** The ear: listens to every line that was rendered. File, bytes, SHA-256, where it comes from. */
export const EAR = [
  ['ear/tokenizer.json', 2405679, '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0', EARS + 'tokenizer.json'], ['ear/tokenizer_config.json', 282662, '93879c3dccdd4b976f709acd85b44778873f30c275e67026f30ca1e4c975230c', EARS + 'tokenizer_config.json'],
  ['ear/encoder.onnx', 23201320, '6e8001198c490bbae018c0044f630c2915efb826bad957006ce36152d0ab2a10', EARS + 'onnx/encoder_model_quantized.onnx'], ['ear/decoder.onnx', 53309666, '88f4ffae377556e6326125226c0797f6d08d6075b4cb9891df709404d33ca067', EARS + 'onnx/decoder_model_quantized.onnx'],
];
const PACKAGES = { 'onnxruntime-node': '1.31.1', '@huggingface/tokenizers': '0.2.0' };
const place = (tools) => path.join(tools, 'voices'), lacks = (tools, list) => list.filter(([f, n]) => { try { return fs.statSync(path.join(place(tools), 'model', f)).size !== n; } catch { return true; } }), hears = (tools) => have(tools) && !lacks(tools, EAR).length;
/** The note that it has spoken once, and nothing that ./setup had put there has gone since: a model of which half is missing would end every build that has a new line. */
const have = (tools) => { const at = (f) => fs.existsSync(path.join(place(tools), f)); return at('ready.json') && (!at('package.json') || Object.keys(PACKAGES).every((p) => at(`node_modules/${p}`))) && (!at('model') || !lacks(tools, MODEL).length); };
const mb = (n) => `${Math.round(n / 1e6)} MB`;

/** Is the speech model on this machine? */
export const speaks = (tools = HOME) => have(tools);
/** Called by ./setup. Never stops it: without the model lines are captions with a murmur. Returns one line for the person at the screen. */
export async function install(tools = HOME, say = () => {}) {
  const dir = place(tools);
  if (process.env.GECAM_VOICES === 'no') return 'left out (GECAM_VOICES=no): lines appear as captions with a murmur';
  // The note that all is well says for which model and which packages that was. Whether they are still there, only a look can tell.
  const all = JSON.stringify({ packages: PACKAGES, model: REPO }), note = path.join(dir, 'ready.json'), read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, noted = read(note) === all, packed = Object.entries(PACKAGES).every(([p, v]) => read(path.join(dir, 'node_modules', p, 'package.json')).includes(`"version": "${v}"`));
  if (noted && packed && !lacks(tools, [...MODEL, ...EAR]).length) return 'speech model ready';
  try {
    fs.mkdirSync(path.join(dir, 'model/onnx'), { recursive: true });
    if (!packed) {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ private: true, dependencies: PACKAGES }));
      const r = spawnSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }); if (r.status !== 0) throw new Error(`npm: ${String(r.stderr || r.error).trim().split('\n').pop()}`);
      // The package brings the runtime for every system; keep ours.
      const bin = path.join(dir, 'node_modules/onnxruntime-node/bin'); for (const v of fs.readdirSync(bin)) for (const p of fs.readdirSync(path.join(bin, v))) for (const a of fs.readdirSync(path.join(bin, v, p))) if (p !== process.platform || a !== process.arch) fs.rmSync(path.join(bin, v, p, a), { recursive: true, force: true });
    }
    const missing = lacks(tools, [...MODEL, ...EAR]);
    if (missing.length) say(`downloading the speech model, ${mb(missing.reduce((a, m) => a + m[1], 0))}`);
    for (const m of missing) await fetchFile(path.join(dir, 'model', m[0]), m);
    if (noted) return 'speech model ready';
    const s = await Speaker.open(tools); if (fs.existsSync(path.join(ROOT, 'library/voices/man.bin'))) { const x = await s.say('Testing.', 'man', 'calm', 1); if (!(x.length > RATE * 0.2)) throw new Error('the model loads but does not speak'); }
    fs.writeFileSync(note, all); return 'speech model ready: lines in games get voices';
  } catch (e) { return `not installed (${String(e?.message ?? e).split('\n')[0].slice(0, 160)}). Games still build and play, with captions and a murmur. Try again with ./setup`; }
}
async function fetchFile(to, [file, size, sum, from = REPO + file], patience = 3) {
  const part = to + '.part'; fs.mkdirSync(path.dirname(to), { recursive: true });
  for (let tries = 0; ; tries++) {
    try {
      const has = fs.existsSync(part) ? fs.statSync(part).size : 0;
      if (has < size) { const r = await fetch(from, { headers: { 'user-agent': 'gecam-setup', ...(has ? { range: `bytes=${has}-` } : {}) } }); if (!r.ok) throw new Error(`${r.status} for ${file}`); const w = fs.createWriteStream(part, { flags: has && r.status === 206 ? 'a' : 'w' }); for await (const c of r.body) if (!w.write(c)) await new Promise((f) => w.once('drain', f)); await new Promise((f, no) => w.end((e) => (e ? no(e) : f()))); }
      const h = createHash('sha256'); for await (const c of fs.createReadStream(part)) h.update(c); if (h.digest('hex') !== sum) { fs.rmSync(part, { force: true }); throw new Error(`${file} arrived damaged`); }
      fs.renameSync(part, to); return;
    } catch (e) { if (tries >= patience) throw e; await new Promise((f) => setTimeout(f, 1500 * (tries + 1))); }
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
// What Whisper looks at: 80 bands (Slaney's: even up to 1 kHz, logarithmic above) a hundred times a second, half a minute at most.
const HZ = 16000, MELS = 80, WIN = 400, HOP = 160, FRAMES = 3000, COS = Float64Array.from({ length: WIN }, (_, i) => Math.cos((2 * Math.PI * i) / WIN)), SIN = COS.map((_, i) => COS[(i + (WIN * 3) / 4) % WIN]);
const BANDS = (() => { const L = Math.log(6.4) / 27, at = Array.from({ length: MELS + 2 }, (_, i) => { const m = ((15 + Math.log(8) / L) * i) / (MELS + 1); return m < 15 ? (m * 200) / 3 : 1000 * Math.exp((m - 15) * L); }); return Array.from({ length: MELS }, (_, k) => { const [a, b, c] = at.slice(k, k + 3), out = []; for (let j = 0; j <= WIN / 2; j++) { const f = (j * HZ) / WIN, v = Math.min((f - a) / (b - a), (c - f) / (c - b)); if (v > 0) out.push([j, (v * 2) / (c - a)]); } return out; }); })();
export function spectrum(x) {
  const n = Math.min(Math.floor((x.length * HZ) / RATE), HZ * 29), y = new Float64Array(n + WIN), H = 24, cut = (2 * 7600) / RATE;
  for (let i = 0; i < n; i++) { const c = (i * RATE) / HZ; let s = 0; for (let k = Math.max(0, Math.ceil(c - H)); k <= Math.min(x.length - 1, Math.floor(c + H)); k++) { const d = c - k; s += x[k] * (d ? Math.sin(Math.PI * d * cut) / (Math.PI * d) : cut) * (0.5 + 0.5 * Math.cos((Math.PI * d) / H)); } y[i + WIN / 2] = s; } for (let i = 1; i <= WIN / 2; i++) y[WIN / 2 - i] = y[WIN / 2 + i];
  const T = Math.min(FRAMES, Math.ceil(n / HOP) + 2), out = new Float32Array(MELS * FRAMES).fill(-10), p = new Float64Array(WIN / 2 + 1); let top = -10;
  for (let t = 0; t < T; t++) { for (let j = 0; j <= WIN / 2; j++) { let re = 0, im = 0; for (let i = 0; i < WIN; i++) { const v = (y[t * HOP + i] ?? 0) * (0.5 - 0.5 * COS[i]), k = (i * j) % WIN; re += v * COS[k]; im += v * SIN[k]; } p[j] = re * re + im * im; } for (let k = 0; k < MELS; k++) { let s = 0; for (const [j, w] of BANDS[k]) s += p[j] * w; const v = Math.log10(Math.max(1e-10, s)); out[k * FRAMES + t] = v; if (v > top) top = v; } }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4; return out;
}
/** "Twenty-two seventeen" and "2217", "eight hundred and twelve" and "812", "January the nineteenth" and "January 19", "eight dollars" and "$8" are the same. */
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' '), NUMBER = new RegExp(`\\b(?:(${TENS.join('|')})(?:[- ](${ONES.slice(1, 10).join('|')}))?|(${ONES.toReversed().join('|')}))\\b`, 'g');
const NTH = { first: 'one', second: 'two', third: 'three', fifth: 'five', eighth: 'eight', ninth: 'nine', twelfth: 'twelve' }, ORDINAL = new RegExp(`\\b(?:(${Object.keys(NTH).join('|')})|(${ONES.join('|')})th|(${TENS.map((t) => t.slice(0, -1)).join('|')})ieth)\\b`, 'g');
export const figures = (t) => t.toLowerCase().replace(ORDINAL, (_, a, b, c) => (a ? NTH[a] : b ?? `${c}y`)).replace(/\ba (?=(?:hundred|thousand)\b)/g, 'one ').replace(NUMBER, (_, a, b, c) => String(c ? ONES.indexOf(c) : TENS.indexOf(a) * 10 + 20 + (b ? ONES.indexOf(b) : 0))).replace(/(\d+) hundred(?: and)? (\d{1,2})\b/g, (_, a, b) => String(+a * 100 + +b)).replace(/(\d+) hundred\b/g, '$100').replace(/(\d+) thousand(?: and)? (\d{1,3})\b/g, (_, a, b) => String(+a * 1000 + +b)).replace(/(\d+) thousand\b/g, '$1000')
  .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1').replace(/\bthe (?=\d)/g, '').replace(/\$(\d+(?:[.,]\d+)*)/g, '$1 dollar').replace(/\bdollars\b/g, 'dollar').replace(/(\d) ?%/g, '$1 percent').replace(/(\d)[\s,.:-]+(?=\d)/g, '$1');
/** Only figures and consonants, as alike as they sound: "Boyle" and "boil", "Voss" and "boss" are no mistake of the speaker. */
const bones = (t) => figures(t).replace(/ph/g, 'f').replace(/[ckq]/g, 'k').replace(/[zx]/g, 's').replace(/[bvw]/g, 'b').replace(/[^a-z0-9]|[aeiouyh]/g, '').replace(/([a-z])\1+/g, '$1');
const apart = (a, b) => { let d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const p = d; d = [i]; for (let j = 1; j <= b.length; j++) d[j] = Math.min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); } return d[b.length] / Math.max(1, a.length); };
/** Somebody who listens to what was rendered. He is not asked what he hears but how likely this sentence is, given what he hears: so names and numbers are no mistakes. */
export class Ear {
  static async open(tools = HOME, threads = 4) {
    const e = new Ear(), dir = path.join(place(tools), 'model/ear'), req = createRequire(path.join(place(tools), 'package.json')), { Tokenizer } = req('@huggingface/tokenizers'), json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); e.ort = req('onnxruntime-node'); e.words = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json'));
    [e.enc, e.dec] = await Promise.all(['encoder', 'decoder'].map((n) => e.ort.InferenceSession.create(path.join(dir, n + '.onnx'), { intraOpNumThreads: threads, logSeverityLevel: 3, enableCpuMemArena: false, enableMemPattern: false }))); return e;
  }
  async ask(seq, h) { const r = await this.dec.run({ input_ids: new this.ort.Tensor('int64', BigInt64Array.from(seq, BigInt), [1, seq.length]), encoder_hidden_states: h }); return { d: r.logits.data, V: r.logits.dims[2] }; }
  /** { sure } is 0 for perfectly clear, about -0.2 for a good recording. Below CLEAR, or with one word he does not recognise at all, he is asked what he takes it for: `heard`. */
  async check(x, text) {
    const h = (await this.enc.run({ input_features: new this.ort.Tensor('float32', spectrum(x), [1, MELS, FRAMES]) })).last_hidden_state, plain = text.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(), t = Array.from(this.words.encode(` ${plain}${/[\p{L}\p{N}]$/u.test(plain) ? '.' : '' /* whoever hears a sentence expects its end: without one it counted as if something were still to come */}`, { add_special_tokens: false }).ids, Number), seq = [50257, 50362, ...t], { d, V } = await this.ask(seq, h), words = []; let end = 0;
    for (let i = 1; i < seq.length; i++) { const next = seq[i + 1] ?? 50256, o = i * V; let m = -Infinity, sum = 0; for (let k = 0; k < V; k++) if (d[o + k] > m) m = d[o + k]; for (let k = 0; k < V; k++) sum += Math.exp(d[o + k] - m); const q = d[o + next] - m - Math.log(sum); if (next === 50256) { end = q; continue; } const w = this.words.decode([next]); if (/^\s/.test(w) || !words.length) words.push([q]); else if (/[a-z0-9]/i.test(w)) words.at(-1).push(q); }
    // The mean of the words, none counting without limit; and nothing may come after the last one.
    const each = words.map((l) => Math.max(-6, l.reduce((p, q) => p + q, 0) / l.length)), sure = each.reduce((a, b) => a + b, 0) / Math.max(1, each.length) + Math.min(0, end + 0.3); if (sure > CLEAR && Math.min(...each) > -3.2) return { sure, ok: true };
    const out = [50257, 50362]; while (out.length < t.length * 2 + 12) { const r = await this.ask(out, h), o = (out.length - 1) * r.V; let b = 0; for (let k = 1; k < 50257; k++) if (r.d[o + k] > r.d[o + b]) b = k; if (b === 50256) break; out.push(b); } const heard = this.words.decode(out.slice(2)).trim(); return { sure, heard, ok: end > -0.8 && apart(bones(plain), bones(heard)) < 0.13 };
  }
}
export const CLEAR = -0.75;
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
  /** `const words = p.rng.pick([...]); p.shout(words)`: what a name was given shortly before counts as if it stood there. */
  const given = (name, before) => { const at = code.lastIndexOf(`${name} = `, before); if (at < 0 || before - at > 2000 || /[\w$.]/.test(code[at - 1] ?? '')) return null; const from = at + name.length + 3; let d = 0, k = from; for (; k < code.length; k++) { if ('([{'.includes(code[k])) d++; else if (')]}'.includes(code[k])) { if (!d--) break; } else if (',;'.includes(code[k]) && !d) break; } return [from, k]; };
  for (const m of code.matchAll(/\bclass\s+(\w+)|\.\s*shout\s*\(/g)) {
    if (m[1]) { mind = m[1]; continue; } const [said, how] = args(code, m.index + m[0].length - 1), o = how ? text.slice(...how) : '', mood = /\bmood\s*:\s*'(\w+)'/.exec(o)?.[1] ?? (mind === 'Afraid' ? 'scared' : 'angry');
    const from = said ? [said, ...[...code.slice(...said).matchAll(/(?<![.\w$])[A-Za-z_$][\w$]*(?![\w$]|\s*[.(])/g)].map((x) => given(x[0], m.index)).filter(Boolean)] : [];
    for (const s of strings) if (/[A-Za-z]{2}/.test(s.value) && from.some(([a, b]) => s.from >= a && s.to <= b) && !out.some((l) => l.text === s.value && (l.who === 'fears') === (mind === 'Afraid'))) out.push({ who: mind === 'Afraid' ? 'fears' : 'fights', text: s.value, mood, loud: /\bloud\s*:\s*true/.test(o) });
  }
  return out;
}

/** Short lines that lie ready in the library, spoken by its usual voices (library/make/sounds/phrases.mjs): radio, commentators, police, soldiers, people in fear. */
let shelf = null; const loose = (t) => t.toLowerCase().replace(/[^a-z0-9'?]+/g, ' ').trim();
export function readyMade(l) {
  if (!shelf) { shelf = new Map(); const at = path.join(ROOT, 'library/voices/phrases'); if (fs.existsSync(at + '.json')) { const all = fs.readFileSync(at + '.bin'); for (const [key, [from, size, seconds, text]] of Object.entries(JSON.parse(fs.readFileSync(at + '.json', 'utf8')))) shelf.set(`${key.split('.', 2).join('.')}.${loose(text)}`, { file: all.subarray(from, from + size), seconds }); } }
  return shelf.get(`${l.voice}.${l.how}.${loose(l.text)}`) ?? null;
}
const seedOf = (key, k) => { let h = 7 + k * 977; for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return (h % 100000) + 1; };

// What people run together when they talk. Whoever learned English late, and narrators, may speak without.
const LONG = [[/\b(I) am\b/, 'm'], [/\b(you|we|they) are\b/i, 're'], [/(?<!\b(?:there|here) )\b(he|she|it|that|there|what|who|where|here|how) is\b/i, 's'], [/\b(do|does|did|is|are|was|were|has|have|had|could|would|should) not\b/i, "n't"], [/\b(ca)n ?not\b/i, "n't"], [/\b(I|you|he|she|it|we|they) will\b/i, 'll'], [/\b(I|you|we|they) have (?=been|seen|got|never|had|done|gone|lost|found|\w+ed\b)/i, 've '], [/\b(I|you|he|she|we|they) would (?=like|rather|never|be)/i, 'd ']], SLOW = /narrator|japanese|russian/;
/** The same sentence as somebody would say it; null when it is said like that already. Stressed or at the end of a sentence nobody shortens: "Yes, it is." */
export function spoken(t) { let s = t, n = 0; for (const [re, end] of LONG) s = s.replace(new RegExp(re.source, re.flags + 'g'), (m, who, ...a) => { const at = a.find((v) => typeof v === 'number'); if (/^\s*(?:[.!?,;:]|$)/.test(s.slice(at + m.length))) return m; n++; return who + (end[0] === 'n' ? end : "'" + end); }); return n ? s : null; }
const list = (l, most = 10) => l.slice(0, most).map((t) => `    ${t}`).join('\n') + (l.length > most ? `\n    and ${l.length - most} more` : '');
/** What can be told about lines before anybody has said them. */
export function review(lines) {
  const out = [], all = [...new Map(lines.map((l) => [l.text, l])).values()], stiff = all.filter((l) => !SLOW.test(l.voice)).map((l) => [l.text, spoken(l.text)]).filter(([, s]) => s), signs = all.filter((l) => /[\d&%$#@*=+<>/\\_]|[^\x00-\x7f\u2010-\u2026\u00a0\u00e8-\u00eb]/.test(l.text)), long = all.filter((l) => secondsOf(l.text) > 18);
  if (stiff.length > 3 && stiff.length > all.length * 0.2) out.push(`${stiff.length} of ${all.length} sentences are written as nobody talks, and will sound read out:\n${list(stiff.map(([a, b]) => `${JSON.stringify(a)}  ->  ${JSON.stringify(b)}`), 6)}\n  Fix: I'm, it's, don't, we'll ... wherever people would say so.`);
  if (signs.length) out.push(`${signs.length > 1 ? `${signs.length} sentences hold` : 'one sentence holds'} digits or signs, which may be read out wrongly:\n${list(signs.map((l) => JSON.stringify(l.text)), 6)}\n  Fix: write them as they are spoken: "two eleven", "ninety-four", "percent".`);
  if (long.length) out.push(`${long.length > 1 ? `${long.length} sentences take` : 'one sentence takes'} more than eighteen seconds:\n${list(long.map((l) => JSON.stringify(l.text.slice(0, 80) + '...')), 4)}\n  Fix: say it in two or three lines.`);
  return out;
}

/** Which voices have to say what: `heard` in a run of the autopilot, and whatever the source holds beyond that. `open`: lines whose speaker nobody can tell, each with those who might. */
async function wanted(files, heard, cast, items, past = new Set()) {
  const want = new Map(), notes = [], open = [], guessed = [], low = (t) => plan(t, 'man').text.toLowerCase(), said = new Map(), alone = new Map(), named = new Set(), talk = new Map(), where = (l) => `${shown(l.file)}:${l.line}`; let src = { people: [], lines: [] }, whole = true;
  for (const l of heard) { want.set(keyOf(l), l); const t = l.text.toLowerCase(), k = said.get(t); if (k) k.push(l.voice); else said.set(t, [l.voice]); if (!l.together) alone.set(t, [...(alone.get(t) ?? []), l.voice]); if (l.named) named.add(t); if (!l.radio) talk.set(l.voice, (talk.get(l.voice) ?? 0) + 1); }
  try { src = await ask('speakers', [files, Object.keys(CAST)]); if (src.tired) { whole = false; notes.push('there are more ways through the source than anybody can follow, so a line may have no voice yet that the autopilot has not said.'); } } catch (e) { whole = false; notes.push(`the lines in the source could not be read, so only those have a voice that the autopilot said (${String(e?.message ?? e).split('\n')[0].slice(0, 160)}).`); }
  // The run knows people by their names and by their place in the state, the source by variable, field and name.
  const met = new Map(Object.entries(cast).map(([k, c]) => [k.toLowerCase(), c])), look = (id) => { const it = items[id], d = it?.data; return it?.kind !== 'person' || !d ? null : d.voice ?? (d.child ? (d.sex === 'f' ? 'girl' : 'boy') : d.age < 19 ? (d.sex === 'f' ? 'girl_teen' : 'boy_teen') : d.age > 58 ? (d.sex === 'f' ? 'old_woman' : 'old_man_slow') : d.sex === 'f' ? 'woman' : d.age > 42 ? 'man_gravel' : 'man'); };
  const own = (p) => (p.voices.length ? p.voices : [...new Set(p.ids.map(look))]).filter((v) => CAST[v]), many = new Map(); for (const p of src.people) for (const v of own(p)) many.set(v, (many.get(v) ?? 0) + 1);
  /** Does the source leave him that voice? One it names; or, where it names none that could be read, any of the same kind as his figure's own: no man's for a woman, no grown-up's for a child. */
  const kind = (v) => `${CAST[v]?.[0]} ${CAST[v]?.[1] < 13}`, fits = (p, v) => { const o = own(p); return !o.length || o.some((x) => (p.voices.length ? [0, 1, 2].some((n) => throatOf(x, n).voice === v) : kind(x) === kind(v))); };
  /** Voices this person may have. People who share a plain voice get different throats, and who comes first shows only in a run. */
  const voicesOf = (p) => { const of = (l) => [...new Set((l ?? []).map((n) => { const v = met.get(n.toLowerCase())?.voice; return v && past.has(n.toLowerCase()) && !fits(p, v) ? null : v; }).filter(Boolean))], his = of(p.called), run = his.length ? his : of(p.names), o = own(p); return run.length && o.length < 2 ? run : [...new Set([...run, ...o.flatMap((v) => (many.get(v) > 1 ? [0, 1, 2].map((n) => throatOf(v, n).voice) : [v]))])]; };
  const those = [...met].filter(([k, c]) => { const his = past.has(k) ? src.people.filter((p) => [...(p.called ?? []), ...p.names].some((n) => n.toLowerCase() === k)) : []; return !his.length || his.some((p) => fits(p, c.voice)); }).map(([, c]) => c); // without the voices that nobody has any more
  const everyone = [...new Set([...those.map((c) => c.voice), ...src.people.flatMap(voicesOf)])].filter((v) => CAST[v]).sort((a, b) => (talk.get(b) ?? 0) - (talk.get(a) ?? 0));
  // Lines that were said or prepared but are not written out in the source: then the ones put together in the code are probably among them.
  const spelt = new Set([...src.lines.filter((l) => l.text), ...ownLines()].map((l) => low(l.text))), tables = heard.some((h) => !spelt.has(h.text.toLowerCase()));
  for (const l of src.lines) {
    if (l.text === null) { const shape = l.parts?.join('...') || l.code, like = l.parts && new RegExp(l.parts.map((p) => plan(p, 'man').text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 'i'); if (l.parts?.some((p) => /[a-z]{2}/i.test(p)) ? !heard.some((h) => like.test(h.text)) : !tables) notes.push(`${where(l)}: "${shape}" is put together while the game runs, and the autopilot never said it.\n  Fix: write the possible sentences out in full in the source, for example in a list, or name each with g.sound.prepare(text, { voice }) when the game begins; until then it is a murmur.`); continue; }
    const t = low(l.text); if (!t) continue; const his = [...new Set([...l.voices, ...l.people.flatMap(voicesOf)])].filter((v) => CAST[v]), before = said.get(t); let voices = l.sure ? his : [];
    // prepare() has settled it, or the run: only a speaker the source is sure of comes on top.
    if (!voices.length && before) { if (!named.has(t) && !l.sure && everyone.some((v) => !before.includes(v))) guessed.push({ l, who: before }); continue; } if (voices.length > 3 && named.has(t)) continue; let unsure = null; if (!voices.length || voices.length > 3) { const all = his.length ? his : everyone; voices = [...new Set([...(before ?? []).filter((v) => all.includes(v)), ...all.toSorted((a, b) => (talk.get(b) ?? 0) - (talk.get(a) ?? 0))])].slice(0, 3); if (!before) open.push((unsure = { l, voices, want: new Map() })); }
    const moods = l.moods.length ? l.moods : [...new Set(l.people.flatMap((p) => p.moods))]; if (!moods.length) moods.push('calm');
    // Where the manner depends on what happens, the one he used in the run will do; but how he said it beside others does not count for whoever plays alone.
    for (const v of voices) if (l.firm && l.moods.length + +l.loud[0] || !alone.get(t)?.includes(v)) for (const mood of moods) for (const loud of l.loud) { const p = plan(l.text, v, mood, loud), want_ = unsure?.want ?? want, room = l.radio ?? (l.call === 'speak' && !l.placed && (l.over || OFF.test(v)) ? roomOf(v) : null), k = keyOf(p); if (!want.has(k)) want_.set(k, { voice: p.voice, how: p.how, text: p.text, ...(room ? { radio: room } : {}) }); }
  }
  // Who fights or is afraid also says things nobody wrote, and the autopilot hears only some of them.
  for (const c of those) if (CAST[c.voice]) for (const l of ownLines()) if (c[l.who]) { const p = plan(l.text, c.voice, l.mood, l.loud); want.set(keyOf(p), { voice: p.voice, how: p.how, text: p.text }); }
  // Everybody who has a voice here, for whoever has to put a name to a line.
  const cast_ = new Map(); for (const p of src.people) for (const v of voicesOf(p)) cast_.set(`${p.called?.[0] ?? p.names[0] ?? '?'} ${v}`, 1); for (const l of src.lines) if (l.sure && !l.people.length) for (const v of l.voices) if (![...cast_.keys()].some((k) => k.endsWith(' ' + v))) cast_.set(v, 1);
  return { want, notes, whole, open, guessed, who: [...cast_.keys()].slice(0, 14), nobody: !everyone.length };
}
/** Lines without a speaker, told once: how many, which, and how to give them one. */
function speechless(open, who, nobody, also) {
  const n = new Set(open.map((o) => `${o.l.file}:${o.l.line} ${o.l.text}`)).size, more = open.reduce((a, o) => a + o.want.size, 0), row = ({ l, voices }) => `${shown(l.file)}:${l.line}  ${JSON.stringify(l.text)}${voices.length ? `  ${voices.join(', ')}` : ''}`;
  return `the source does not tell who says ${n > 1 ? `these ${n} lines` : 'this line'}; ${nobody ? 'nobody in this game has a voice, so they are a murmur' : also}:\n${list([...new Set(open.map(row))])}\n  Fix: say it on the person (dale.say('...')), put the speaker beside it in the table ({ who: 'dale', text: '...' }), ask for his name before (if (p.name === 'Dale') p.say('...')), or name it once when the game begins: g.sound.prepare(${JSON.stringify(open[0].l.text)}, { voice: '<whose it is>' }).${who.length ? `\n  Voices in this game: ${who.join(', ')}.` : ''}`.replace('{more}', String(more));
}

/** Rendered lines are kept for all games and clones on this machine. A line is rendered again only when words, voice, manner or the way of rendering change. */
const cacheDir = () => path.join(process.env.GECAM_CACHE || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'gecam') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/gecam') : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'gecam')), 'voices');
const prints = new Map(); export function cacheKey(l) {
  if (!prints.size) prints.set('', createHash('sha1').update([Speaker, Ear, ways, clean, whisper, render, coder, ogg].map(String).join('\n') + JSON.stringify([INSTEAD, MEL, START, STOP, SILENCE, RATE, CLEAR, MODEL, PACKAGES, hears(HOME)])).digest('hex')); if (!prints.has(l.voice)) { const f = path.join(ROOT, 'library/voices', l.voice + '.bin'); prints.set(l.voice, fs.existsSync(f) ? createHash('sha1').update(fs.readFileSync(f)).digest('hex') : ''); }
  return createHash('sha1').update(JSON.stringify([prints.get(''), prints.get(l.voice), l.voice, l.how, l.text])).digest('hex');
}
const cached = (dir, l) => { try { const b = fs.readFileSync(path.join(dir, cacheKey(l) + '.line')), k = b.indexOf(10); return { ...JSON.parse(b.subarray(0, k)), file: b.subarray(k + 1) }; } catch { return null; } };
/** Written beside and moved into place: another game may read it at this moment. A machine that cannot keep it renders again, that is all. */
const remember = (dir, l, { file, ...more }) => { try { fs.mkdirSync(dir, { recursive: true }); const to = path.join(dir, cacheKey(l) + '.line'), tmp = `${to}.${process.pid}.tmp`; fs.writeFileSync(tmp, Buffer.concat([Buffer.from(JSON.stringify({ ...more, voice: l.voice, how: l.how, text: l.text }) + '\n'), file])); fs.renameSync(tmp, to); } catch { /* fine */ } };

/** How many can speak at once: a quarter of the processors, 0.85 GB each and one for the rest, never more than 70 % of the free memory, and one more only for every three lines. */
export function crew(lines, { cores = os.availableParallelism(), free = process.availableMemory?.() ?? os.freemem(), asked = +process.env.GECAM_WORKERS } = {}) { const n = asked > 0 ? asked : Math.min(cores / 4, (free - 1e9) / 0.85e9, (free * 0.7) / 0.85e9, lines / 3), workers = Math.max(1, Math.min(12, Math.floor(n))); return { workers, threads: Math.max(1, Math.min(8, Math.floor(cores / workers))) }; }
const about = (s) => (s < 90 ? `${Math.max(5, Math.ceil(s / 5) * 5)} s` : `${Math.round(s / 60)} min`), talk = (todo) => todo.reduce((n, [, l]) => n + secondsOf(l.text), 0);
/** Seconds of work for a second of speech on this machine, as the last time took it; before the first time a guess. */
const paceFile = (cache) => path.join(cache ?? cacheDir(), 'pace.json'), pace = (cache) => { try { const p = JSON.parse(fs.readFileSync(paceFile(cache), 'utf8')).pace; if (p > 0.02 && p < 50) return p; } catch { /* the first time */ } return 17 / os.availableParallelism(); };
export const lasts = (todo, cache) => 6 + talk(todo) * pace(cache);
/** What is left to do, seconds, from what was finished since the speakers were ready; lines in work count half. */
export const toGo = (all, done, working, seconds) => (seconds / Math.max(0.1, done + working / 2)) * Math.max(0, all - done - working / 2);
/** Speaks all lines, several at once, each speaker in a process of his own. `done(key, line, samples, doubt)` gets them one by one, in any order. */
async function speakAll(todo, { tools, say, done, cache }) {
  const { workers, threads } = crew(todo.length), left = todo.map(([key, l]) => ({ key, l, tries: 0, secs: secondsOf(l.text) })), all_ = talk(todo), at = new Map(); let ready = 0, spoken = 0, since = 0, told = Date.now(), alive = 0, writing = Promise.resolve(), trouble = '';
  say(`voices: rendering ${todo.length} line${todo.length > 1 ? 's' : ''}${workers > 1 ? `, ${workers} at a time` : ''}, about ${about(lasts(todo, cache))}`);
  await new Promise((finished, failed) => {
    const all = []; let over = false; const stop = (e) => { if (over) return; over = true; for (const c of all) c.kill(); if (e) failed(e); else finished(); };
    for (let k = 0; k < workers; k++) {
      const c = fork(fileURLToPath(import.meta.url), ['--speak', tools, String(threads)], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'], execArgv: ['--disable-warning=ExperimentalWarning'] }); let job = null, err = ''; all.push(c); alive++; c.stderr.on('data', (d) => { err = (err + d).slice(-600); });
      const next = () => { job = left.shift() ?? null; at.set(c, job?.secs ?? 0); if (job) c.send({ key: job.key, l: job.l }); else c.kill(); };
      c.on('message', (m) => {
        if (over) return; if (m.ready) { since ||= Date.now(); next(); return; } const { key, l, secs } = job; job = null; if (m.error) { trouble = m.error; stop(new Error(`voices: "${l.text}" (${l.voice}) could not be rendered: ${m.error}`)); return; }
        ready++; spoken += secs; writing = writing.then(() => done(key, l, m.pcm, m.doubt, m.tries)); writing.catch(stop); next(); const took = (Date.now() - since) / 1000; if (ready === todo.length) { if (spoken > 20) try { fs.mkdirSync(cache ?? cacheDir(), { recursive: true }); fs.writeFileSync(paceFile(cache), JSON.stringify({ pace: +(took / spoken).toFixed(3) })); } catch { /* fine */ } writing.then(() => stop(), stop); return; }
        // The first ones say nothing yet about the speed: the speakers were still waking up.
        if (Date.now() - told > 10000 && ready >= Math.min(workers, todo.length / 2)) { told = Date.now(); say(`voices: ${ready} of ${todo.length}, about ${about(toGo(all_, spoken, [...at.values()].reduce((a, b) => a + b, 0), took))} to go`); }
      });
      // One that dies, for want of memory perhaps, hands its line to the others.
      c.on('exit', (code, signal) => { alive--; if (over) return; if (job) { if (++job.tries < 3) left.unshift(job); trouble = err.trim().split('\n').at(-1) || `ended with ${signal ?? code}`; job = null; } if (!alive && ready < todo.length) stop(new Error(`voices: the speech model stopped after ${ready} of ${todo.length} lines (${trouble}).\n  Fix: close something that needs memory and run it again; what is finished is kept. GECAM_WORKERS=1 renders one line at a time.`)); });
    }
  });
}
/** The other side of it: this file started as `node voices.mjs --speak <tools> <threads>`. */
async function speakHere([tools, threads]) {
  process.on('disconnect', () => process.exit(0)); const speaker = await Speaker.open(tools, +threads); speaker.ear = hears(tools) ? await Ear.open(tools, +threads).catch(() => null) : null;
  process.on('message', async ({ key, l }) => { try { const x = await render(speaker, key, l); process.send({ pcm: Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767), doubt: x.doubt, tries: x.tries }); } catch (e) { process.send({ error: String(e?.message ?? e).slice(0, 300) }); } }); process.send({ ready: true });
}

/**
 * Gives a game's spoken lines a voice. Learns them from a run of the autopilot and from the source, renders what is not there yet and keeps it in
 * <game>/voices (belongs into the repository: then nobody else needs the model). Quick when nothing changed.
 *   stage   (dir) => Promise<Stage>: runs the game when its source changed since the last time
 *   asked   instead of that: what `gecam.session.run.sound.wanted()` said after a run that took place anyway
 *   cache   where rendered lines are kept for all games; null = nowhere
 * Before anything is rendered it throws, once for the same source, when the text alone tells that something should be changed first: lines without a speaker, sentences written as nobody talks.
 */
/** Does the list of lines beside the recordings belong to the game as it is now? Then nobody has to play it for that. A game in which nobody speaks has none, and is listened to with every build: it is played for that anyway. */
export function hasHeard(gameDir) { try { return JSON.parse(fs.readFileSync(path.join(gameDir, 'voices/lines.json'), 'utf8')).source === printOf(plainOf(gameDir)); } catch { return false; } }
/** Does its source hold lines, or are there recordings of some? Without either somebody may speak all the same: whoever gives an order, fights, flees or is arrested. That only a run shows. */
export const hasLines = (gameDir) => /\.\s*(say|speak)\s*\(/.test(plainOf(gameDir)) || fs.existsSync(path.join(gameDir, 'voices/index.json'));
const plainOf = (gameDir) => madeOf(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n'), printOf = (plain) => createHash('sha1').update('3' + plain).digest('hex').slice(0, 12);
export async function prepareVoices(gameDir, { stage, asked = null, say = console.log, seconds = 300, tools = HOME, fresh = false, cache = cacheDir() } = {}) {
  const dir = path.join(gameDir, 'voices'), files = sources(gameDir), index = path.join(dir, 'index.json'), memo = path.join(dir, 'lines.json'), read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const plain = plainOf(gameDir), mute = () => !hasLines(gameDir) && !asked?.lines.length && !Object.values(asked?.cast ?? {}).some((c) => c.fights || c.fears), NOTHING = { lines: 0, made: 0, ready: 0, missing: 0, notes: [] }; if (mute() && !(stage && !asked)) return NOTHING;
  const print = printOf(plain), old = read(memo, { source: '', lines: [], cast: {} }), item = read(index, {}).lines ?? null, known = { ...(item?.data ?? {}) }, renewed = new Set();
  if (!asked && (old.source !== print || fresh) && stage) {
    const s = await stage(gameDir), hear = async (seed) => { await s.call('begin', true, typeof seed === 'number' ? seed : 1); let st, t = 0; do { st = await s.call('advance', 15, 0); t += 15; } while (t < seconds && !st.over); return whoSays(s); };
    // Several who play together say things that nobody says alone, and there is somebody more to say them.
    // Where every run is another one, somebody else may say a line in the next: the first three are listened to.
    try { const { seed } = await s.call('spec'); asked = await hear(seed); for (const n of seed === 'each run' ? [2, 3] : []) { const more = await hear(n); if (more) asked = { lines: [...(asked?.lines ?? []), ...more.lines], cast: { ...more.cast, ...asked?.cast } }; } for (const way of (await s.call('ways')) ?? []) { await s.call('sit', way); const more = await hear(seed); if (more) asked = { lines: [...(asked?.lines ?? []), ...more.lines.map((l) => ({ ...l, together: true }))], cast: { ...more.cast, ...asked?.cast } }; } } finally { await s.close(); }
    if (mute()) return NOTHING;
  }
  // Lines heard in earlier runs of the same source stay wanted: another run may take another turn. Whom this run did not meet keeps the voice he had, unless the source gives him another one by now (`past`: whoever has not been met since; the list remembers that, or the next build would believe the old voice again).
  const heard = [...(asked?.lines ?? []), ...(old.source === print ? old.lines : [])], cast = { ...old.cast, ...(asked?.cast ?? {}) }, met = new Set(Object.keys(asked?.cast ?? {}).map((k) => k.toLowerCase())), past = new Set((old.source === print ? old.past ?? [] : Object.keys(old.cast).map((k) => k.toLowerCase())).filter((k) => !met.has(k))), found = await wanted(files, heard, cast, loadIndex(gameDir), past), { want, notes, whole, who, nobody } = found, file = (k) => path.join(dir, k + '.opus');
  // A line whose speaker nobody can tell would be made for up to three. That is said before, once: when the same source comes again it is made.
  // With --fresh each is taken anew, and what there was stays until then.
  const has = (k) => !!known[k] && fs.existsSync(file(k)), there = (k) => (!fresh || renewed.has(k)) && has(k), can = have(tools), told = old.source === print && !!old.told, held = can && !told ? found.open.filter((o) => [...o.want].some(([k, l]) => !there(k) && !readyMade(l) && !(cache && cached(cache, l)))) : [];
  for (const o of found.open) if (!held.includes(o)) for (const [k, l] of o.want) if (!want.has(k)) want.set(k, l); if (!can && found.open.length) notes.push(speechless(found.open, who, nobody, 'each is made for those who might, up to three'));
  const open = [...want].filter(([k]) => !there(k)), todo = [], gone = whole ? Object.keys(known).filter((k) => !want.has(k)) : []; let made = 0, ready = 0, again = 0, spoken = 0;
  for (const [k, l] of want) if (known[k] && l.radio && known[k].radio !== l.radio) { const { doubt, radio: _, ...rest } = known[k]; known[k] = { ...rest, radio: l.radio, ...(doubt ? { doubt } : {}) }; } // recorded before anybody knew that it goes over a radio: with that note helpers send it through one while the game loads, and nobody waits for it later
  const take = (key, l, bytes, secs, doubt) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(key), bytes); renewed.add(key); known[key] = { voice: l.voice, how: l.how, text: l.text, seconds: secs, ...(l.radio ? { radio: l.radio } : {}), ...(doubt ? { doubt } : {}) }; };
  for (const [key, l] of open) { const r = readyMade(l), c = r || !cache ? null : cached(cache, l); if (r) { take(key, l, r.file, r.seconds); ready++; } else if (c) { take(key, l, c.file, c.seconds, c.doubt); again++; } else todo.push([key, l]); }
  if (ready) say(`voices: ${ready} short line${ready > 1 ? 's' : ''} taken from the library`); if (again) say(`voices: ${again} line${again > 1 ? 's' : ''} rendered before on this machine`);
  const write = (stop = false) => {
    const keys = Object.keys(known).filter((k) => fs.existsSync(file(k))).sort(); if (!keys.length && !fs.existsSync(index) && !stop) return;
    fs.mkdirSync(dir, { recursive: true }); const entry = { kind: 'lines', about: 'Spoken lines of this game', hidden: true, always: true, files: Object.fromEntries(keys.map((k) => [k, k + '.opus'])), data: Object.fromEntries(keys.map((k) => [k, known[k]])), bytes: keys.reduce((n, k) => n + fs.statSync(file(k)).size, 0), licence: 'CC0-1.0', author: 'rendered for this game with designed voices', source: 'tools/lib/voices.mjs' };
    const put = (f, v) => { const t = JSON.stringify(v, null, 1) + '\n'; if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== t) fs.writeFileSync(f, t); }; if (keys.length || fs.existsSync(index)) put(index, { lines: entry });
    // Whoever has a place in the list keeps it, whatever was heard first this time: a build that has learned nothing new changes nothing.
    const place = new Map(old.lines.map((l, i) => [keyOf(l), i])), at = ([k]) => place.get(k) ?? Infinity, inOrder = (all) => all.map((x, i) => [x, i]).sort(([x, i], [y, j]) => (at(x) === at(y) ? i - j : at(x) - at(y))).map(([[, l]]) => l);
    if (asked || old.source === print || stop) put(memo, { source: print, ...(stop || told ? { told: true } : {}), lines: inOrder([...new Map([...heard].sort((a, b) => +!!b.together - +!!a.together).map((l) => [keyOf(l), { voice: l.voice, how: l.how, text: l.text, ...(l.radio ? { radio: l.radio } : {}), ...(l.named ? { named: true } : {}), ...(l.together ? { together: true } : {}) }])).entries()]), cast, ...(past.size ? { past: [...past].sort() } : {}) });
  };
  // What the text alone can tell comes before the first recording, all of it at once.
  const all = [...todo, ...new Map(held.flatMap((o) => [...o.want]))], ask = can && !told && all.length ? [...(held.length ? [speechless(held, who, nobody, 'each would be made for those who might, {more} recordings')] : []), ...review(all.map(([, l]) => l))] : [];
  if (ask.length) {
    write(true); throw new Error(`voices: nothing is rendered yet, for this can be told beforehand:\n${[...ask, ...new Set(notes)].slice(0, 12).join('\n')}\nOr give the same command again: then it goes on as it is, ${all.length} line${all.length > 1 ? 's' : ''}, about ${about(lasts(all, cache))}.`);
  }
  for (const n of [...new Set(notes)].slice(0, 12)) say(n); const doubts = []; let twice = 0;
  if (todo.length && !can) { const none = todo.filter(([k]) => !has(k)).length; say(`voices: ${none ? `${none} of ${want.size} lines have no voice yet and will be a murmur` : 'without the speech model nothing can be recorded anew, so all stays as it is'}.\n  Fix: ./setup installs the speech model (570 MB), then run this again.`); }
  else if (todo.length) {
    // A machine that was set up before there was an ear gets it now; without it a line is only measured.
    if (!hears(tools) && !lacks(tools, MODEL).length) try { const m = lacks(tools, EAR); say(`voices: fetching the ear that checks every line, ${mb(m.reduce((a, x) => a + x[1], 0))}, once`); for (const x of m) await fetchFile(path.join(place(tools), 'model', x[0]), x, 0); } catch { /* another time */ }
    const t0 = Date.now(), packer = await coder(); try { await speakAll(todo, { tools, say, cache, async done(key, l, pcm, doubt, tries) { if (tries) twice++; const bytes = await packer.encode(pcm), secs = +(pcm.length / RATE).toFixed(2); if (cache) remember(cache, l, { file: bytes, seconds: secs, ...(doubt ? { doubt } : {}) }); take(key, l, bytes, secs, doubt); made++; spoken += secs; if (doubt) doubts.push(`${JSON.stringify(l.text)} (${l.voice}, ${l.how}) ${doubt}   ${shown(file(key))}`); } }); } finally { try { write(); } finally { await packer.close(); } }
    say(`voices: ${made} lines, ${spoken.toFixed(0)} s of speech in ${((Date.now() - t0) / 1000).toFixed(0)} s${twice ? `; ${twice} of them said more than once until they were clear` : ''}`);
    if (doubts.length) say(`voices: ${doubts.length > 1 ? `${doubts.length} lines` : 'one line'} came out unclear, however often and differently they were said:\n${list(doubts)}\n  Fix: say it in other words, then listen with ./gecam sound.`);
  }
  for (const k of gone) { delete known[k]; fs.rmSync(file(k), { force: true }); } write();
  return { guessed: found.guessed.map(({ l, who }) => ({ file: l.file, line: l.line, text: l.text, who: [...new Set(who)] })), lines: want.size, made, ready, again, missing: [...want.keys()].filter((k) => !has(k)).length, notes: [...new Set(notes), ...doubts] };
}
/** How a line is said, one after the other until it is understood: [text, manner, temperature]. */
function ways(l, ear) {
  const as = l.text, dots = as.replace(/!/g, '.'), next = INSTEAD[l.how][1] ?? 'calm', all = [[as, l.how, 0.8], [as, l.how, 0.6], [dots === as ? as.replace(/([.?]) (?=[A-Z])/g, ', ') : dots, l.how, 0.7], ['... ' + as, l.how, 0.6], [as, next, 0.7]]; return ear ? all : Array(4).fill(all[0]);
}
/** One line, spoken again in other ways as long as it comes out much too short or long, or the ear does not understand it; the best one is kept. */
async function render(speaker, key, l) {
  const want = secondsOf(l.text), most = Math.round(want * 25 * 2.6 + 60); let best = null;
  for (const [k, [text, how, temp]] of ways(l, !!speaker.ear).entries()) {
    const x = clean(await speaker.say(text, l.voice, how, seedOf(key, k), { most, temp })), s = x.length / RATE, off = Math.abs(Math.log(s / want)), fits = s > want * 0.45 && s < want * 2.1 + 0.8, ear = speaker.ear && fits ? await speaker.ear.check(x, l.text) : null, good = fits && (!ear || ear.ok), worth = (good ? 9 : 0) + (fits ? 4 : -off) + (ear?.sure ?? 0);
    if (!best || worth > best.worth) best = { x, worth, ear, good }; best.tries = k; if (good) break;
  }
  const x = l.how === 'air' ? clean(whisper(best.x, seedOf(key, 9))) : best.x, s = x.length / RATE; x.tries = best.tries; x.doubt = s < want * 0.35 || s > want * 2.6 + 1 ? `came out ${s < want ? 'very short' : 'very long'} (${s.toFixed(1)} s)` : best.ear && !best.good ? `is hard to understand, a listener hears "${best.ear.heard}"` : undefined; return x;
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
  const got = await stage.page.evalWith({ timeout: 120000 }, () => { const h = gecam.session.run.sound.heard(), u = new Uint8Array(h.pcm.buffer); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return { rate: h.rate, pcm: btoa(t), heard: h.heard, missed: h.missed, curve: h.curve, clipped: h.clipped, own: h.own }; });
  const raw = Buffer.from(got.pcm, 'base64'), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), skip = Math.max(0, from - zero), pcm = all.subarray(Math.round(skip * got.rate) * 2), end = Math.min(to, zero + all.length / 2 / got.rate), at = `${end.toFixed(0)} s`;
  // An end is an end; a sheet of paper, a question or a menu is none: game time only waits there.
  const why = end > to - 0.5 ? '' : st.over ? `The game ended at ${st.ended === undefined || st.ended === null ? at : `${st.ended.toFixed(0)} s`}${st.over.title ? ` ("${st.over.title}")` : ''}` : `Game time stood still at ${at}: a note, a question or a menu waits for an answer the autopilot does not give. The game is not over`;
  if (pcm.length < got.rate) throw new Error(`${why || `nothing was recorded after second ${from}`}; there is nothing to hear from second ${from} on.\n  Fix: ${st.over || !why ? 'listen earlier, for example --from 5 --to 20' : 'let the autopilot answer it (./gecam help input), or listen earlier'}`);
  const heard = got.heard.map((h) => ({ ...h, at: h.at + zero })).filter((h) => h.at + h.seconds > from), curve = got.curve.map(([t, l, g]) => [t + zero, l, g]).filter(([t]) => t >= from);
  // What the engine plays by itself, a twig, a door far away, is no news when nobody hears it.
  const missed = (got.missed ?? []).map((m) => ({ ...m, at: m.at + zero, until: (m.until ?? m.at) + zero, line: m.from ? stage.place(m.from) : null })).filter((m) => m.until >= from && (m.line || !m.from)); // a loop that was begun long before and that nobody hears now as well
  const a = analyse(pcm, got.rate), png = Buffer.from(await stage.page.evalWith({ timeout: 60000 }, paint, { from, to: end, curve, heard, spec: a.spec, bands: a.bands, tape: a.level }), 'base64');
  return { wav: wav(pcm, got.rate), png, text: words(heard, curve, a, got.own, missed) + (why ? `\n  ${why}; the recording stops there.` : ''), heard, missed, curve, ...a };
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
/** Why nobody hears it, and what would do: it is too far, something stands between, or it is simply soft. */
export function unheard({ db, rest, far, wall, gain, limit, laid }) {
  const louder = gain * 10 ** ((rest - 3 - db) / 20), what = limit && far > limit ? [`${Math.round(far)} m away, and with far: ${limit} it ends before that`] : [...(far >= 12 || (far >= 4 && wall < 5) ? [`${Math.round(far)} m away`] : []), ...(wall >= 5 ? [`behind something that takes ${wall} dB of it`] : [])];
  if (laid) return `too soft: ${db} dB on the tape, and the sound of the picture under it makes ${rest} (gain: ${+louder.toPrecision(2)})`;
  return `${what.join(' and ') || 'too soft'}: ${db} dB at the microphone, and everything else makes ${rest} (${limit && far > limit ? 'a larger far, or nearer' : louder > 30 ? 'nearer: no gain makes up for that' : `nearer${wall >= 5 ? ', with an open way,' : ''} or gain: ${+louder.toPrecision(2)}`})`;
}
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = (-2 * Math.PI) / l, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < l / 2; k++) { const p = i + k, r = p + l / 2, tr = re[r] * cr - im[r] * ci, ti = re[r] * ci + im[r] * cr; re[r] = re[p] - tr; im[r] = im[p] - ti; re[p] += tr; im[p] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
/** What an ear would tell: how loud, what stood out, which lines can be understood. */
const MIC = { shirt: 'through a microphone under the shirt', hand: 'through the microphone in the hand' };
/** The usual remedy for a line that cannot be understood, by what is louder. A radio in the ear, a narrator and commentators are laid over the recording, as a sound mixer does. */
const cure = (n) => (/^"/.test(n) ? 'two people talk at once: leave out `over: true` and they take turns. Only a shout of the player breaks into what others say.' : /shot|burst|gun|explosion|artillery|grenade|impact/.test(n) ? 'nobody is understood while there is shooting: let him speak a second later, or say it again afterwards.' : /^engine/.test(n) ? 'let him speak when it idles or has passed, or `loud: true`; a radio in the ear or a commentator is laid over the recording: { over: true } without `at`.' : /^music/.test(n) ? 'turn the music down while they talk: g.sound.music(id, { gain: 0.4 }).' : /^ambience|rain|wind/.test(n) ? 'bring the speaker nearer to the camera, `loud: true`, or a quieter ambience: { gain: 0.5 }; a radio in the ear is laid over the recording: { over: true } without `at`.' : 'bring the speaker nearer to the camera, `loud: true`, or stop what is louder; a radio in the ear, a narrator or commentators: { over: true } without `at`.');
function words(heard, curve, a, own, missed = []) {
  const lv = curve.map((c) => c[1]).sort((x, y) => x - y), mid = lv[lv.length >> 1] ?? 0, out = [], quiet = a.level.filter((x) => x < -50).length / Math.max(1, a.level.length);
  out.push(`At the microphone: ${Math.round(lv[Math.floor(lv.length * 0.1)] ?? 0)} to ${Math.round(lv.at(-1) ?? 0)} dB, mostly ${Math.round(mid)} (the camera itself, with wind and hand: ${own}). On tape: ${a.loud} dBFS on average, peak ${a.peak}${quiet > 0.5 ? '; more than half of it is nearly silent' : ''}.`);
  const lines = heard.filter((h) => h.speech), rest = heard.filter((h) => !h.speech && (h.best ?? h.above) > -16);
  for (const h of lines) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}  ${h.above >= 6 ? 'clear' : h.above >= 0 ? 'understandable' : h.above >= -6 ? 'hard to understand' : 'drowned out'}${h.above < 0 && h.by?.length ? ` under ${h.by.map(([n, d]) => `${n} (${d >= 0 ? '+' : ''}${d} dB)`).join(' and ')}` : ''} (${h.mic ? `${MIC[h.mic]}, ` : h.laid ? 'laid over the programme, ' : `${h.db} dB, `}${h.above >= 0 ? '+' : ''}${h.above} dB against ${h.mic ? "the camera's microphone" : h.laid ? 'its sound' : 'everything else'})`);
  // What helps depends on what is louder.
  const cures = new Set(); for (const h of lines) if (h.above < 0) cures.add(cure(h.by?.[0]?.[0] ?? '')); for (const c of cures) out.push(`  Fix: ${c}`);
  const same = new Map(); for (const h of rest) { const k = same.get(h.what); if (k) { k.n++; k.db = Math.max(k.db, h.db); k.last = h.at; } else same.set(h.what, { ...h, n: 1, last: h.at }); }
  for (const h of [...same.values()].sort((x, y) => x.at - y.at).slice(0, 30)) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}${h.n > 1 ? ` x ${h.n} until ${h.last.toFixed(1)} s` : ''}  ${h.mic ? MIC[h.mic] : h.laid ? 'laid over the programme' : `${h.db} dB${h.best !== undefined ? ', only now and then' : h.above > 3 ? ', stands out' : ''}`}`);
  if (!heard.length) out.push('  Nothing but the surroundings was heard.');
  if (missed.length) {
    const all = new Map(); for (const m of missed) { const k = `${m.what} ${m.line}`, had = all.get(k); if (!had) all.set(k, { ...m, n: 1, last: m.at }); else { had.n++; had.last = m.at; if (m.db - m.rest > had.db - had.rest) Object.assign(had, m, { at: had.at }); } }
    out.push('Played and not heard:'); for (const m of [...all.values()].slice(0, 12)) out.push(`  ${m.at.toFixed(1).padStart(6)} s  ${m.what}${m.n > 1 ? ` x ${m.n} until ${m.last.toFixed(1)} s` : ''}  ${unheard(m)}${m.line ? `   ${m.line}` : ''}`); if (all.size > 12) out.push(`  ... and ${all.size - 12} more`);
  }
  return out.join('\n');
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
