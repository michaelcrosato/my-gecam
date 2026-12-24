// From reference speech to the small files in library/voices.
//   node pack_voices.mjs vectors takes_dir encoder_dir        -> takes_dir/vectors.json: who each take sounds like, for pick_voices.py
//   node pack_voices.mjs pack takes_dir encoder_dir           -> library/voices/<voice>.bin from takes_dir/picks.json { voice: { manner: file } }
// encoder_dir holds speech_encoder_q4.onnx(+_data) of ResembleAI/chatterbox-turbo-ONNX (MIT). Only this script needs it, games and ./setup do not.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { brotliCompressSync, constants } from 'node:zlib';
import { MEL, Speaker } from '../../../tools/lib/voices.mjs';
const ROOT = path.resolve(import.meta.dirname, '../../..'), [mode, takes, encoder] = process.argv.slice(2), req = createRequire(path.join(ROOT, '.tools/voices/package.json')), ort = req('onnxruntime-node'), RATE = 24000;
/** Speech tokens kept, 25 a second. */
const CALM = 125, ACTED = 75;
const enc = await ort.InferenceSession.create(path.join(encoder, 'speech_encoder_q4.onnx'), { intraOpNumThreads: 6, logSeverityLevel: 3 });
/** Mono float samples of a 16-bit or float WAV at 24 kHz. */
function readWav(f) { const b = fs.readFileSync(f); let o = 12, sr = 0, ch = 1, bits = 16, fmt = 1; while (o < b.length) { const id = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') { fmt = b.readUInt16LE(o + 8); ch = b.readUInt16LE(o + 10); sr = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); } if (id === 'data') { const N = Math.floor(Math.min(n, b.length - o - 8) / (bits / 8) / ch), x = new Float32Array(N); for (let i = 0; i < N; i++) { const p = o + 8 + (i * ch * bits) / 8; x[i] = fmt === 3 ? b.readFloatLE(p) : b.readInt16LE(p) / 32768; } if (sr !== RATE) throw new Error(`${f}: ${sr} Hz, want ${RATE}`); return x; } o += 8 + n + (n & 1); } throw new Error('no data in ' + f); }
/** Speech without long gaps: the model copies how somebody speaks, pauses and all. At most `most` seconds. */
function tighten(x, most) { const H = 480, e = []; for (let p = 0; p + H <= x.length; p += H) { let s = 0; for (let i = p; i < p + H; i++) s += x[i] * x[i]; e.push(Math.sqrt(s / H)); } const top = [...e].sort((a, b) => b - a)[Math.floor(e.length * 0.05)], out = []; let quiet = 0; e.forEach((v, k) => { quiet = v < top * 0.03 ? quiet + 1 : 0; if (quiet < 22 && (out.length || quiet === 0)) out.push(k); }); const y = new Float32Array(Math.min(out.length * H, most * RATE)); out.slice(0, Math.floor(y.length / H)).forEach((k, i) => y.set(x.subarray(k * H, (k + 1) * H), i * H)); let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v)); return y.map((v) => (v * 0.85) / (pk || 1)); }
const encode = async (f, most) => { const x = tighten(readWav(f), most), r = await enc.run({ audio_values: new ort.Tensor('float32', x, [1, x.length]) }), [cond, prompt, who, mel] = enc.outputNames.map((n) => r[n]); return { cond, prompt, who, mel }; };
if (mode === 'vectors') {
  const out = {}, list = fs.readdirSync(takes).filter((f) => f.endsWith('.wav')).sort(); let n = 0; const work = async () => { for (;;) { const f = list.shift(); if (!f) return; const r = await encode(path.join(takes, f), 8); out[f.slice(0, -4)] = Array.from(r.who.data, (v) => +v.toFixed(4)); if (++n % 40 === 0) console.log(n, 'done'); } }; await Promise.all([work(), work(), work()]); fs.writeFileSync(path.join(takes, 'vectors.json'), JSON.stringify(out)); console.log(n, 'vectors');
} else {
  const picks = JSON.parse(fs.readFileSync(path.join(takes, 'picks.json'), 'utf8')), s = await Speaker.open(), table = []; for (let t = 0; t < 6561; t++) table.push(await s.row(t));
  const nearest = (v, o) => { let best = Infinity, at = 0; for (let t = 0; t < table.length; t++) { const e = table[t]; let d = 0; for (let k = 0; k < 96 && d < best; k++) d += (e[k] - v[o + k]) ** 2; if (d < best) { best = d; at = t; } } return [at, best]; };
  const dir = path.join(ROOT, 'library/voices'); fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) if (f.endsWith('.bin')) fs.rmSync(path.join(dir, f)); let all = 0;
  for (const [voice, hows] of Object.entries(picks)) {
    const head = {}, parts = []; let o = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = [o, a.length]; parts.push(b); o += b.length; const pad = (4 - (o % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); o += pad; } return at; }; let far = 0;
    for (const [how, file] of Object.entries(hows)) {
      const r = await encode(path.join(takes, file), 6.4), D = r.cond.dims[2], rows = r.cond.dims[1], cond = new Uint16Array(rows - 1); for (let i = 1; i < rows; i++) { const [t, d] = nearest(r.cond.data, i * D); cond[i - 1] = t; far = Math.max(far, d); }
      // Who somebody is comes from the calm voice, how he acts from the manner: five seconds of calm, three of everything else (Speaker.voice puts them together).
      const keep = how === 'calm' ? CALM : ACTED, F = Math.min(r.mel.dims[1], keep * 2), prompt = Uint16Array.from(r.prompt.data.slice(0, F >> 1), Number), mel = new Uint8Array(F * 80), q = Uint8Array.from(r.mel.data.slice(0, F * 80), (v) => Math.max(0, Math.min(255, Math.round(((v - MEL[0]) / (MEL[1] - MEL[0])) * 255)))); for (let i = mel.length - 1; i >= 0; i--) mel[i] = i >= 80 ? (q[i] - q[i - 80]) & 255 : q[i]; // each picture of the spectrum against the one before
      head[how] = { speaker: put(Float32Array.from(r.cond.data.slice(0, D))), cond: put(cond), prompt: put(prompt), ...(how === 'calm' ? { x: put(Float32Array.from(r.who.data)) } : {}), mel: put(mel) };
    }
    const h = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4); len.writeUInt32LE(h.length); const file = Buffer.concat([len, h, brotliCompressSync(Buffer.concat(parts), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22 } })]); fs.writeFileSync(path.join(dir, voice + '.bin'), file); all += file.length; console.log(voice.padEnd(18), Object.keys(hows).join(' ').padEnd(24), `${Math.round(file.length / 1e3)} kB${far > 1e-3 ? `, token rows off by ${far.toExponential(1)}` : ''}`);
  }
  console.log(`${(all / 1e6).toFixed(2)} MB`);
}
