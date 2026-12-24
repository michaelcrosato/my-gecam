// Voices for a game's spoken lines, and ears for whoever has none: what the microphone recorded, as a WAV file, a picture and words.
import fs from 'node:fs'; import path from 'node:path';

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
  const lead = Math.min(2, from); if (from > lead) await stage.call('advance', from - lead, 0);
  await stage.page.eval(() => gecam.session.run.sound.listen()); const st = await stage.call('advance', to - from + lead, 0);
  const got = await stage.page.evalWith({ timeout: 120000 }, () => { const h = gecam.session.run.sound.heard(), u = new Uint8Array(h.pcm.buffer); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return { rate: h.rate, pcm: btoa(t), heard: h.heard, curve: h.curve, clipped: h.clipped }; });
  const raw = Buffer.from(got.pcm, 'base64'), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), pcm = all.subarray(Math.round(lead * got.rate) * 2);
  const heard = got.heard.map((h) => ({ ...h, at: h.at - lead + from })).filter((h) => h.at + h.seconds > from), curve = got.curve.map(([t, l, g]) => [t - lead + from, l, g]).filter(([t]) => t >= from);
  const a = analyse(pcm, got.rate), png = Buffer.from(await stage.page.evalWith({ timeout: 60000 }, paint, { from, to, curve, heard, spec: a.spec, bands: a.bands, tape: a.level }), 'base64');
  return { wav: wav(pcm, got.rate), png, text: words(heard, curve, a, st), heard, curve, ...a };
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
function words(heard, curve, a, st) {
  const lv = curve.map((c) => c[1]).sort((x, y) => x - y), mid = lv[lv.length >> 1] ?? 0, out = [], quiet = a.level.filter((x) => x < -50).length / Math.max(1, a.level.length);
  out.push(`At the microphone: ${Math.round(lv[Math.floor(lv.length * 0.1)] ?? 0)} to ${Math.round(lv.at(-1) ?? 0)} dB SPL, mostly ${Math.round(mid)}. On tape: ${a.loud} dBFS on average, peak ${a.peak}${quiet > 0.5 ? '; more than half of it is nearly silent' : ''}.`);
  const lines = heard.filter((h) => h.speech), rest = heard.filter((h) => !h.speech && h.above > -16);
  for (const h of lines) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}  ${h.above >= 6 ? 'clear' : h.above >= 0 ? 'understandable' : h.above >= -6 ? 'hard to understand: something is as loud' : 'drowned out'} (${h.db} dB, ${h.above >= 0 ? '+' : ''}${h.above} dB against everything else)`);
  const same = new Map(); for (const h of rest) { const k = same.get(h.what); if (k) { k.n++; k.db = Math.max(k.db, h.db); k.last = h.at; } else same.set(h.what, { ...h, n: 1, last: h.at }); }
  for (const h of [...same.values()].sort((x, y) => x.at - y.at).slice(0, 30)) out.push(`  ${h.at.toFixed(1).padStart(6)} s  ${h.what}${h.n > 1 ? ` x ${h.n} until ${h.last.toFixed(1)} s` : ''}  ${h.db} dB${h.above > 3 ? ', stands out' : ''}`);
  if (!heard.length) out.push('  Nothing but the surroundings was heard.'); void st; return out.join('\n');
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
void fs; void path;
