// Runs small games in headless Chrome. GC_GPU=swiftshader does it without a graphics card (./gecam test --soft).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { launch } from '../tools/lib/chrome.mjs';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';
import { reference } from './helpers/box.ts';

const dir = (n: string) => path.join(import.meta.dirname, 'games', n), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
/** Mean and spread of brightness, 0..255, and share of the picture that is not near black. */
const look = (png: Buffer) => { const { data } = decodePng(png); let s = 0, q = 0, n = 0, lit = 0; for (let i = 0; i < data.length; i += 4) { const l = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; s += l; q += l * l; n++; if (l > 24) lit++; } const mean = s / n; return { mean, spread: Math.sqrt(q / n - mean * mean), lit: lit / n }; };

describe('a game in the browser', { timeout: 1200000 }, () => {
  let s: any;
  before(async () => { s = await Stage.open(dir('smoke'), { gpu, width: 640, height: 480 }); });
  after(async () => { await s?.close(); });

  test('shows a lit room on tape', async () => {
    await s.call('begin', true); await s.call('advance', 2, soft ? 0.25 : 1.2);
    const p = look(await s.photo(undefined, 640, 480));
    assert.ok(p.mean > 20 && p.mean < 200, `brightness ${p.mean.toFixed(1)}`); assert.ok(p.spread > 12, `contrast ${p.spread.toFixed(1)}`); assert.ok(p.lit > 0.4, `${(p.lit * 100).toFixed(0)}% of the picture is lit`);
  });
  test('the autopilot wins by pressing the same buttons as a player', async () => {
    const st = await s.call('advance', 60, 0);
    assert.equal(st.over?.won, true, JSON.stringify(st.journal)); assert.ok(st.journal.some(([, w]: any) => w === 'pressed'));
  });
  test('the same seed gives the same run', async () => {
    const run = async () => { await s.call('begin', true, 5); const st = await s.call('advance', 60, 0); const at = await s.page.eval(() => { const g = (globalThis as any).gecam.session.run; return [g.player.position.toArray(), g.time, g.world.near(g.player.position, 30).length]; }); return JSON.stringify([st.journal, st.time, at]); };
    assert.equal(await run(), await run());
  });
  test('a machine that cannot keep up gets a lighter picture that still looks right', async () => {
    if (soft) return; // light already
    await s.call('begin', true, 1); await s.call('advance', 2, 1.2); const full = look(await s.photo(undefined, 640, 480));
    await s.page.eval(() => (globalThis as any).gecam.session.engine.lighten()); await s.call('begin', true, 1); await s.call('advance', 2, 1.2);
    const light = look(await s.photo(undefined, 640, 480)); assert.ok(Math.abs(light.mean - full.mean) < full.mean * 0.15 + 4, `brightness ${full.mean.toFixed(1)} full, ${light.mean.toFixed(1)} light`);
  });
  test('every camera gives a picture', async () => { // about 15 lux: tape sees well there, film with its 400 ASA is two stops short, as it was
    for (const id of ['vhs', 'hi8', 'betacam', 'dashcam', 'onboard', 'cctv', 'film16', 'film16color']) {
      await s.call('begin', true, 1); await s.page.eval((m: string) => (globalThis as any).gecam.session.run.cam.use(m), id); await s.call('advance', 1.5, soft ? 0.2 : 0.8);
      const p = look(await s.photo(undefined, 640, 480)); assert.ok(p.mean > (id.startsWith('film') ? 8 : 14) && p.spread > 10, `${id}: brightness ${p.mean.toFixed(1)}, contrast ${p.spread.toFixed(1)}`);
    }
  });
});

test('far down in folders of long names a browser starts as anywhere else, and leaves nothing there', { timeout: 200000, skip: process.platform === 'win32' }, async () => { // nearly everybody who built a game in a folder of his own met this at ./setup
  const was = process.env['TMPDIR'], home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-deep-')), deep = path.join(home, 'a-folder-with-a-long-name-'.repeat(5)); fs.mkdirSync(deep); process.env['TMPDIR'] = deep;
  try { const b = await launch(), page = await b.newPage({ hook: false }); assert.equal(await page.eval(() => 6 * 7), 42); await b.close(); assert.deepEqual(fs.readdirSync(deep), []); } finally { if (was === undefined) delete process.env['TMPDIR']; else process.env['TMPDIR'] = was; fs.rmSync(home, { recursive: true, force: true }); }
});

test('a mistake names itself, the fix and the line', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('mistake'), { gpu, width: 320, height: 240 });
  try { await assert.rejects(() => s.call('begin', true), (e: Error) => /facade_tokio_shops/.test(e.message) && /facade_tokyo_shops|gecam find/.test(e.message) && /game\.ts/.test(e.message) ? true : assert.fail(e.message)); } finally { await s.close(); }
});

for (const quality of ['low', 'phone']) test(`runs on what every WebGPU device guarantees (${quality})`, { timeout: 600000, skip: soft && quality === 'phone' && 'without a card a phone is a machine like any other' }, async () => {
  const s = await Stage.open(dir('smoke'), { gpu, width: 640, height: 480, quality, modest: true });
  try { await s.call('begin', true); await s.call('advance', 2, soft ? 0.25 : 1.2); const p = look(await s.photo(undefined, 640, 480)); assert.ok(p.mean > 20 && p.spread > 12, `brightness ${p.mean.toFixed(1)}, contrast ${p.spread.toFixed(1)}`); } finally { await s.close(); }
});

test('fine models throw shadows, and bounced light softens them', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('shadow'), { gpu, width: 960, height: 720 });
  try {
    await s.call('begin', true); await s.call('advance', soft ? 2 : 3, soft ? 0.4 : 1.5);
    const { data, width, height } = decodePng(await s.photo(undefined, 960, 720));
    const at = async (p: number[]) => { const f = await s.page.eval((q: number[]) => { const g = (globalThis as any).gecam.session.run, v = g.cam.position.clone().set(q[0], q[1], q[2]); return g.cam.inFrame(v); }, p); let l = 0, n = 0; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const i = ((Math.round(f.y * height) + y) * width + Math.round(f.x * width) + x) * 4; l += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; n++; } return l / n; };
    const shade = await at([-1.5, 0.02, -1.9]), open = await at([1.4, 0.02, -1.5]);
    assert.ok(open > shade * (soft ? 1.3 : 1.6), `open ground ${open.toFixed(0)}, under the model ${shade.toFixed(0)}: the model throws no shadow`);
    assert.ok(shade > 12, `under the model ${shade.toFixed(0)}: no light bounces into the shade`);
  } finally { await s.close(); }
});

for (const phone of [false, true]) test(`light matches an exact calculation, bounces included${phone ? ', also with the few rays of a phone' : ''}`, { timeout: 600000, skip: soft && phone && 'without a card a phone is a machine like any other' }, async () => {
  const s = await Stage.open(dir('box'), { gpu, quality: phone ? 'phone' : undefined });
  try {
    await s.call('begin', true); await s.call('advance', soft ? 3 : 5, soft ? 1.5 : 4);
    // The lit picture before the camera touches it, at 120 places, each a mean of 5 x 5 pixels, in cd/m2.
    const r = await s.page.evalWith({ timeout: 300000 }, async () => {
      const e = (globalThis as any).gecam.session.engine, v = e.view, L = v.lighting, t = L.color, d = e.gpu.device, W = t.width, H = t.height, row = Math.ceil((W * 8) / 256) * 256, b = d.createBuffer({ size: row * H, usage: 9 }), enc = d.createCommandEncoder();
      enc.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [W, H]); d.queue.submit([enc.finish()]); await b.mapAsync(1);
      const u = new Uint16Array(b.getMappedRange()), half = (h: number) => { const x = (h >> 10) & 31, m = h & 1023; return x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); }, c = v.camera, tan = Math.tan((c.fov * Math.PI) / 360), m = c.matrixWorld.elements, out = [];
      for (let k = 0; k < 120; k++) { const x = Math.floor(W * (0.08 + 0.84 * ((k * 0.618034) % 1))), y = Math.floor(H * (0.08 + 0.84 * ((k * 0.7548777) % 1))), nx = (((x + 0.5) / W) * 2 - 1) * tan * c.aspect, ny = (1 - ((y + 0.5) / H) * 2) * tan; let sum = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sum += half(u[((y + j) * row) / 2 + (x + i) * 4 + 1]); out.push({ L: (sum / 25) * e.view.lighting.fd[40], d: [m[0] * nx + m[4] * ny - m[8], m[1] * nx + m[5] * ny - m[9], m[2] * nx + m[6] * ny - m[10]] }); }
      return { out, from: [m[12], m[13], m[14]] };
    });
    const look = reference({ lo: [-2.5, 0, -2.5], hi: [2.5, 2.5, 2.5], lamp: [0.8, 1.6, -0.6], lumens: 800, albedo: 0.5 });
    const all: number[] = [], bounced: number[] = [];
    for (const q of r.out) { const w = look(r.from, q.d); if (w.direct + w.bounced > 30) continue; all.push(q.L / (w.direct + w.bounced)); bounced.push((q.L - w.direct) / w.bounced); }
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1], tol = soft ? 0.12 : 0.05; if (phone) assert.deepEqual(await s.page.eval(() => { const { engine: e } = (globalThis as any).gecam.session; return [e.hand, e.view.lighting.paired, e.view.lighting.q.giDiv]; }), [true, true, 4]);
    assert.ok(Math.abs(mid(all) - 1) < tol, `the picture has ${(mid(all) * 100).toFixed(1)}% of the exact light`);
    assert.ok(Math.abs(mid(bounced) - 1) < tol * 1.6, `bounced light is ${(mid(bounced) * 100).toFixed(1)}% of the exact answer`);
  } finally { await s.close(); }
});

test('daylight comes through a window on whatever draws', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('box'), { gpu });
  try {
    // Its light comes from as far as the sky, and not every card has room for that number in a picture: where it became no number at all, half of the light was thrown away with it.
    await s.page.eval(() => { (globalThis as any).gecam.session.args = { day: 'lamp' }; }); await s.call('begin', false, 1); await s.call('advance', soft ? 3 : 5, soft ? 3 : 8);
    // The lit picture before the camera touches it, in cd/m2: floor, far wall and side wall, each a mean of 9 x 9 pixels.
    const seen: number[] = await s.page.evalWith({ timeout: 300000 }, async () => {
      const e = (globalThis as any).gecam.session.engine, v = e.view, t = v.lighting.color, d = e.gpu.device, W = t.width, H = t.height, row = Math.ceil((W * 8) / 256) * 256, b = d.createBuffer({ size: row * H, usage: 9 }), enc = d.createCommandEncoder(); enc.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [W, H]); d.queue.submit([enc.finish()]); await b.mapAsync(1);
      const u = new Uint16Array(b.getMappedRange()), half = (h: number) => { const x = (h >> 10) & 31, m = h & 1023; return x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); }, V = v.camera.position.constructor;
      return [[0.4, 0, -0.6], [0.4, 1.2, -2.5], [2.5, 1.2, -1.6]].map((p) => { const q = new V(...p).project(v.camera), x = Math.round((q.x * 0.5 + 0.5) * W), y = Math.round((0.5 - q.y * 0.5) * H); let sum = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sum += half(u[((y + j) * row) / 2 + (x + i) * 4 + 1]); return (sum / 81) * v.lighting.fd[40]; });
    }), right = [123, 122, 115]; // measured on a graphics card
    seen.forEach((x, i) => assert.ok(Math.abs(x / right[i]! - 1) < 0.2, `${seen.map((x) => x.toFixed(1)).join(', ')} cd/m2 instead of ${right.join(', ')}`));
  } finally { await s.close(); }
});
test('a player starts, plays, pauses and saves a video clip', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('smoke'), { gpu, page: true, width: 1280, height: 720 });
  try {
    const p = s.page, phase = () => p.eval(() => (globalThis as any).__gecamSession.phase), until = async (want: string, ms: number) => { for (let t = 0; t < ms; t += 100) { if ((await phase()) === want) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`still in "${await phase()}", expected "${want}"`); };
    await p.press('Enter', 80); await until('play', 60000);
    await p.waitFor(() => { const c = (globalThis as any).__gecamSession.clip; return !!c && c.r.seconds > 1.5; }, { timeout: 120000 });
    const clip = await p.evalWith({ timeout: 120000 }, async () => { const c = (globalThis as any).__gecamSession.clip; if (!c) return null; const k = await c.take(3), b = new Uint8Array(await k.blob.arrayBuffer()); return { seconds: k.seconds, bytes: b.length, head: String.fromCharCode(...b.subarray(4, 8)), name: k.name }; });
    assert.ok(clip, 'the browser could not encode video'); assert.equal(clip.head, 'ftyp'); assert.ok(clip.seconds > 1 && clip.bytes > 20000, JSON.stringify(clip)); assert.equal(clip.name, 'smoke-test.mp4');
    await p.press('Escape', 80); await until('pause', 20000); await p.press('Enter', 80); await until('play', 20000);
    assert.deepEqual(p.errors.map((e: any) => e.text), []);
  } finally { await s.close(); }
});
test('worlds do not pile up in memory, and the last looks like the first', { timeout: 900000 }, async () => {
  // The wood of the starter: library things that stay loaded, thousands of plants, rain that hangs in no scene, somebody who hunts.
  const s = await Stage.open(dir('nights'), { gpu, width: 320, height: 240 });
  try {
    const held = async () => { for (let i = 0; i < 2; i++) await s.page.send('HeapProfiler.collectGarbage'); const u = await s.page.send('Runtime.getHeapUsage'), card = await s.page.eval(() => { const m = (globalThis as any).gecam.session.engine.renderer.info.memory; return m.geometries + m.textures; }); return { heap: u.usedSize / 1e6, buffers: (u.backingStorageSize ?? 0) / 1e6, card }; };
    // Without a card one picture of the wood takes a minute on a small machine: there the worlds in between are built and played unseen. The next pictures clear them away.
    const go = async (seen = true) => { await s.call('begin', true, 1); await s.call('advance', soft ? 0.6 : 2, soft ? (seen ? 0.05 : 0) : 0.8); }; await go(); const picture = look(await s.photo(undefined, 320, 240));
    // A replaced world goes a few pictures later: measured each time after the same three, as many wait to be cleared away.
    const three = async () => { for (let i = 0; i < 2; i++) await go(!soft); await go(); return held(); }, second = await three(), last = await three(), again = look(await s.photo(undefined, 320, 240));
    assert.ok(last.heap < second.heap + 9 && last.buffers < second.buffers + 12, `memory after four runs ${second.heap.toFixed(0)} + ${second.buffers.toFixed(0)} MB, after seven ${last.heap.toFixed(0)} + ${last.buffers.toFixed(0)} MB: something holds on to old worlds`);
    assert.ok(last.card <= second.card + 4, `${second.card} things on the card after four runs, ${last.card} after seven`); assert.ok(Math.abs(again.mean - picture.mean) < 3 + picture.mean * 0.06 && Math.abs(again.spread - picture.spread) < 3 + picture.spread * 0.08, `first run ${picture.mean.toFixed(1)} ± ${picture.spread.toFixed(1)}, last ${again.mean.toFixed(1)} ± ${again.spread.toFixed(1)}`);
  } finally { await s.close(); }
});
