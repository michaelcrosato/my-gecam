// What `gecam shot`, `film` and `play` photograph is what a player at a desk sees: the tape, with goal, tips and prompts written into it, and over it the line under a sheet of paper.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

// Pictures without a graphics card take minutes, and nothing in here depends on the card.
test('a picture shows the goal in the recording and the button of a sheet over it, and is not kept waiting for them', { skip: process.env.GC_GPU === 'swiftshader', timeout: 300000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/ui'), { args: { note: 'diary' } });
  try {
    /** Share of the samples in this part of the picture (0..1 from the top left) for which this is true. */
    const share = (png: Uint8Array, [x0, y0, x1, y1]: number[], is: (r: number, g: number, b: number) => boolean): number => { const p = decodePng(png), xs = [x0, x1].map((v) => Math.round(v * p.width)), ys = [y0, y1].map((v) => Math.round(v * p.height)); let n = 0, all = 0; for (let y = ys[0]; y < ys[1]; y++) for (let x = xs[0]; x < xs[1]; x++) { const i = (y * p.width + x) * 4; all++; if (is(p.data[i], p.data[i + 1], p.data[i + 2])) n++; } return n / all; };
    const box = (png: Uint8Array, at: number[]): number => share(png, at, (r, g, b) => Math.max(r, g, b) < 42), white = (png: Uint8Array, at: number[]): number => share(png, at, (r, g, b) => Math.min(r, g, b) > 150); // the box behind a button; the letters of a camcorder
    const tape = async (): Promise<Uint8Array> => Buffer.from(await s.call('photo', 960, 720), 'base64'), button = [0.66, 0.78, 0.94, 0.92];
    await s.call('begin', true, 1, false); await s.call('advance', 0.8);
    const goal = await s.page.eval(() => { const { ui } = (globalThis as any).gecam.session.run, r = ui.hud.told.taken[0], { W, H } = ui.on; return r ? [r.x0 / W, r.y0 / H, r.x1 / W, r.y1 / H] : null; }) as number[] | null; assert.ok(goal, 'nobody has written the goal');
    const t0 = performance.now(), alone = await tape(), t1 = performance.now(), seen = await s.photo(), t2 = performance.now(), n = white(alone, goal);
    assert.ok(n > 0.1 && Math.abs(white(seen, goal) - n) < 0.05, `the goal belongs into the recording: ${(n * 100).toFixed(0)} % of its place are white there, ${(white(seen, goal) * 100).toFixed(0)} % in the photo`); assert.ok(t2 - t1 < (t1 - t0) * 3 + 1500, `the photo cost ${(t2 - t1).toFixed(0)} ms, the tape alone ${(t1 - t0).toFixed(0)}`);
    await s.page.eval(() => { (globalThis as any).gecam.session.run.ui.hud.bare = 'most'; }); await s.call('advance', 0.15); const bare = white(await tape(), goal); assert.ok(bare < n / 4, `it is still there when nothing but the camera's own is wanted: ${(bare * 100).toFixed(0)} %`); await s.page.eval(() => { (globalThis as any).gecam.session.run.ui.hud.bare = null; });
    await s.call('advance', 0.6); const t3 = performance.now(), paper = await s.photo(); assert.ok(performance.now() - t3 < (t1 - t0) * 3 + 1500, 'the page keeps the photo waiting'); // it waited ten seconds for a picture that never came
     assert.ok(box(paper, button) > box(await tape(), button) + 0.3, 'the line under the sheet is missing');
    assert.equal(await s.page.eval(() => document.querySelectorAll('#photo').length), 0, 'the stand-in for the canvas stays in the page');
  } finally { await s.close(); }
});
