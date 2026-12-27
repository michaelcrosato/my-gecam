// "Save clip": what is in the file. It holds the last minute that was played, however much time went by in between, and the sound stays with its picture. Everything here is read from the saved
// file itself. The clock of the page can be put forward: a minute in the pause, without waiting for it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf } from './ui-lab.ts';

const CLOCK = `{const now=performance.now.bind(performance);let on=0;performance.now=()=>now()+on;globalThis.__later=(s)=>{on+=s*1000}}`;
const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no', pictures: 'yes' }, undefined, CLOCK);
type Page = Awaited<ReturnType<typeof open>>;
/** So long a picture may stand in it, in seconds: without a graphics card one takes a second or two. */
const STANDING = process.env.GC_GPU === 'swiftshader' ? 6 : 1.5;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), later = (h: Page, s: number) => h.eval((s: number) => (globalThis as any).__later(s), s);

/** What the button would save now: seconds, the longest time one picture stands, and how long there is sound. */
const saved = (h: Page): Promise<{ seconds: number; pictures: number; longest: number; sound: number }> => h.p.evalWith({ timeout: 120000 }, async () => {
  const { blob, seconds } = await (globalThis as any).__gecamSession.clip.take(), v = new DataView(await blob.arrayBuffer());
  type Box = { kind: string; from: number; to: number };
  const inside = (b: Box): Box[] => { const out: Box[] = []; for (let p = b.from; p + 8 <= b.to; ) { const n = v.getUint32(p); if (n < 8) break; out.push({ kind: String.fromCharCode(...[4, 5, 6, 7].map((i) => v.getUint8(p + i))), from: p + 8, to: p + n }); p += n; } return out; };
  const find = (at: Box, ...way: string[]): Box[] => way.reduce((all, k) => all.flatMap(inside).filter((b) => b.kind === k), [at]);
  const [video, audio] = find({ kind: '', from: 0, to: v.byteLength }, 'moov', 'trak').map((t) => { // how long each packet lasts: [how many, seconds]
    const scale = v.getUint32(find(t, 'mdia', 'mdhd')[0]!.from + 20), { from } = find(t, 'mdia', 'minf', 'stbl', 'stts')[0]!; return Array.from({ length: v.getUint32(from + 4) }, (_, i) => [v.getUint32(from + 8 + i * 8), v.getUint32(from + 12 + i * 8) / scale] as const);
  });
  const sum = (a: readonly (readonly [number, number])[] = []) => a.reduce((s, [n, d]) => s + n * d, 0); return { seconds, pictures: video!.reduce((s, [n]) => s + n, 0), longest: Math.max(...video!.map(([, d]) => d)), sound: sum(audio) };
});
const seconds = (h: Page): Promise<number> => h.eval(() => (globalThis as any).__gecamSession.clip?.r.seconds ?? -1);
/** A run that is on, with so many seconds of it on the clip. */
async function played(s: number): Promise<Page> { const h = await open('tv'); await h.key('Enter'); await h.until('play'); await more(h, s); return h; }
const more = async (h: Page, s: number): Promise<void> => { const from = Math.max(0, await seconds(h)); await h.soon(`no ${s} s of clip`, async () => (await seconds(h)) > from + s, async () => `it holds ${await seconds(h)} s`); };

describe('a saved clip', () => {
  test('holds what was played before a long pause, and no standing picture', async () => {
    const h = await played(4); await h.key('Escape'); await h.until('pause'); const before = await saved(h); await later(h, 80); await wait(1200);
    const waits = await saved(h); assert.ok(Math.abs(waits.seconds - before.seconds) < 0.1, `${before.seconds} s before the pause, ${waits.seconds} s in it`);
    await h.key('Enter'); await h.until('play'); await more(h, 2); await h.key('Escape'); await h.until('pause'); const after = await saved(h), say = JSON.stringify({ before, after });
    assert.ok(after.seconds > before.seconds + 1.9, `what was played before the pause is gone: ${say}`); assert.ok(after.longest < STANDING, `a picture stands: ${say}`); assert.ok(after.seconds < before.seconds + 20, say); assert.ok(Math.abs(after.sound - after.seconds) < (STANDING > 2 ? STANDING : 0.4), `the sound is of another length: ${say}`); await h.close();
  });
  test('holds the end of the run while the results are up, a few seconds of them and no more, and goes on with the next try', async () => {
    const h = await played(4), before = await seconds(h); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: false, title: 'CRASHED' })); await h.until('over'); await later(h, 2.9); await wait(600); const first = await saved(h);
    await later(h, 66); await wait(1500); const late = await saved(h), say = JSON.stringify({ before, first, late }); assert.ok(late.seconds > before + 1.5, `the end of the run is gone: ${say}`); assert.equal(late.pictures, first.pictures, `the results go on filling it: ${say}`); assert.ok(late.longest < STANDING, say);
    await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); await more(h, 2); const next = await saved(h); assert.ok(next.seconds > late.seconds + 1.5 && next.longest < STANDING, `${say}, then ${JSON.stringify(next)}`); await h.close();
  });
  test('has its sound with the picture again after a standstill, and nothing of what was heard meanwhile', async () => {
    const h = await played(1), r = await h.p.evalWith({ timeout: 240000 }, async () => {
      // A light and a tone come on together every 0.7 s. Between 3.2 and 5.9 s no pictures are taken; the tone goes on.
      const s = (globalThis as any).__gecamSession, { device } = s.engine, Recorder = s.clip.r.constructor; s.stop(); const nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), W = 320, H = 240, EVERY = 0.7, ON = 0.12, GAP = [3.2, 5.9] as const, END = 9;
      const ctx = new AudioContext({ sampleRate: 48000 }); await ctx.resume(); const tone = ctx.createOscillator(), gate = ctx.createGain(); tone.frequency.value = 900; gate.gain.value = 0; tone.connect(gate); tone.start();
      const rec = await Recorder.create({ device, audio: gate, width: W, height: H, fps: 60, bitrate: 2e6 }), picture = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), white = new Uint8Array(W * H * 4).fill(255), black = new Uint8Array(W * H * 4); await nap(400);
      const t0 = performance.now() / 1000 + 0.2, at = () => performance.now() / 1000 - t0; for (let k = 1; k * EVERY < END; k++) { const t = ctx.currentTime + k * EVERY - at(); gate.gain.setValueAtTime(0.8, t); gate.gain.setValueAtTime(0, t + ON); }
      while (at() < 0) await nap(4); for (let t = at(); t < END; t = at()) { if (t < GAP[0] || t > GAP[1]) { device.queue.writeTexture({ texture: picture }, t >= EVERY && t % EVERY < ON ? white : black, { bytesPerRow: W * 4 }, [W, H]); rec.frame(picture); } else rec.rest(); await nap(6); }
      await rec.flush(); const clip = rec.clip(); rec.close();
      const { length, sampleRate, ...sound } = await (async () => { const b = await ctx.decodeAudioData(await clip.blob.arrayBuffer()); return { length: b.length, sampleRate: b.sampleRate, data: b.getChannelData(0) }; })(); await ctx.close();
      const tones: number[] = []; for (let i = 0, quiet = 1e9; i < length; i++) if (Math.abs(sound.data[i]!) > 0.15) { if (quiet > sampleRate * 0.2) tones.push(i / sampleRate); quiet = 0; } else quiet++;
      const v = document.createElement('video'), c = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })!, lights: number[] = []; v.muted = true; v.src = URL.createObjectURL(clip.blob); await new Promise((r, no) => { v.onloadeddata = r; v.onerror = () => no(new Error(String(v.error?.message))); });
      for (let t = 0, dark = true; t < clip.seconds; t += 1 / 60) { v.currentTime = t; await new Promise((r) => (v.onseeked = r)); c.drawImage(v, 0, 0, 8, 8); const lit = c.getImageData(4, 4, 1, 1).data[0]! > 128; if (lit && dark) lights.push(t); dark = !lit; }
      return { seconds: clip.seconds, tones, lights };
    });
    const round = (a: number[]) => a.map((x) => +x.toFixed(2)), say = `lights at ${round(r.lights)}, tones at ${round(r.tones)}, ${r.seconds.toFixed(2)} s`;
    // Without a graphics card one picture can take so long that the standstill begins late, and the encoder leaves out some, above all the first.
    if (STANDING > 2) { assert.ok(Math.abs(r.seconds - 6.3) < 1.3, `6.3 s of pictures: ${say}`); assert.ok(Math.abs(r.tones.length - 8) < 3, say); assert.ok(r.lights.length > 3 && r.lights.at(-1)! > 4, say); }
    else { assert.ok(Math.abs(r.seconds - 6.3) < 0.4, `6.3 s of pictures: ${say}`); assert.equal(r.tones.length, 8, say); assert.equal(r.lights.length, 8, say); }
    for (const [i, t] of r.lights.entries()) assert.ok(Math.min(...r.tones.map((x: number) => Math.abs(t - x))) < 0.12, `light ${i + 1} and its tone are apart: ${say}`);
  });
});
