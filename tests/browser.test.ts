// Runs small games in headless Chrome. GC_GPU=swiftshader does it without a graphics card (./gecam test --soft).
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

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
  test('every camera gives a picture', async () => {
    for (const id of ['vhs', 'hi8', 'betacam', 'dashcam', 'onboard', 'cctv', 'film16', 'film16color']) {
      await s.call('begin', true, 1); await s.page.eval((m: string) => (globalThis as any).gecam.session.run.cam.use(m), id); await s.call('advance', 1.5, soft ? 0.2 : 0.8);
      const p = look(await s.photo(undefined, 640, 480)); assert.ok(p.mean > 14 && p.spread > 10, `${id}: brightness ${p.mean.toFixed(1)}, contrast ${p.spread.toFixed(1)}`);
    }
  });
});

test('a mistake names itself, the fix and the line', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('mistake'), { gpu, width: 320, height: 240 });
  try { await assert.rejects(() => s.call('begin', true), (e: Error) => /facade_tokio_shops/.test(e.message) && /facade_tokyo_shops|gecam find/.test(e.message) && /game\.ts/.test(e.message) ? true : assert.fail(e.message)); } finally { await s.close(); }
});

test('runs on what every WebGPU device guarantees, as phones do', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('smoke'), { gpu, width: 640, height: 480, quality: 'low', modest: true });
  try { await s.call('begin', true); await s.call('advance', 2, soft ? 0.25 : 1.2); const p = look(await s.photo(undefined, 640, 480)); assert.ok(p.mean > 20 && p.spread > 12, `brightness ${p.mean.toFixed(1)}, contrast ${p.spread.toFixed(1)}`); } finally { await s.close(); }
});

test('fine models throw shadows, and bounced light softens them', { timeout: 600000 }, async () => {
  const s = await Stage.open(dir('shadow'), { gpu, width: 960, height: 720 });
  try {
    await s.call('begin', true); await s.call('advance', soft ? 2 : 3, soft ? 0.4 : 1.5);
    const { data, width, height } = decodePng(await s.photo(undefined, 960, 720));
    const at = async (p: number[]) => { const f = await s.page.eval((q: number[]) => { const g = (globalThis as any).gecam.session.run, v = g.cam.position.clone().set(q[0], q[1], q[2]); return g.cam.inFrame(v); }, p); let l = 0, n = 0; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const i = ((Math.round(f.y * height) + y) * width + Math.round(f.x * width) + x) * 4; l += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; n++; } return l / n; };
    const shade = await at([-1.5, 0.02, -1.9]), open = await at([1.4, 0.02, -1.5]);
    assert.ok(open > shade * 1.6, `open ground ${open.toFixed(0)}, under the model ${shade.toFixed(0)}: the model throws no shadow`);
    assert.ok(shade > 12, `under the model ${shade.toFixed(0)}: no light bounces into the shade`);
  } finally { await s.close(); }
});
