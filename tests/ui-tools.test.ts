// What `gecam shot`, `film` and `play` photograph is what a player sees: the tape, and over it goal, tips, prompts and the line under a sheet of paper.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

// Pictures without a graphics card take minutes, and nothing in here depends on the card.
test('a picture shows the goal and the button of a sheet, and is not kept waiting for them', { skip: process.env.GC_GPU === 'swiftshader', timeout: 300000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/ui'), { args: { note: 'diary' } });
  try {
    /** Share of the samples in this part of the picture (0..1 from the top left) that are as dark as the boxes behind goal and buttons. */
    const box = (png: Uint8Array, [x0, y0, x1, y1]: number[]): number => { const p = decodePng(png), xs = [x0, x1].map((v) => Math.round(v * p.width)), ys = [y0, y1].map((v) => Math.round(v * p.height)); let n = 0, all = 0; for (let y = ys[0]; y < ys[1]; y++) for (let x = xs[0]; x < xs[1]; x++) { const i = (y * p.width + x) * 4; all++; if (p.data[i] < 42 && p.data[i + 1] < 42 && p.data[i + 2] < 42) n++; } return n / all; };
    const tape = async (): Promise<Uint8Array> => Buffer.from(await s.call('photo', 960, 720), 'base64'), goal = [0.075, 0.2, 0.35, 0.34], button = [0.66, 0.78, 0.94, 0.92];
    await s.call('begin', true, 1, false); await s.call('advance', 0.8);
    const t0 = performance.now(), without = await tape(), t1 = performance.now(), seen = await s.photo(), t2 = performance.now();
    assert.ok(box(seen, goal) > box(without, goal) + 0.3, `the goal is missing: ${box(seen, goal).toFixed(2)} dark with it, ${box(without, goal).toFixed(2)} without`);
    assert.ok(t2 - t1 < (t1 - t0) * 3 + 1500, `the prompts cost ${(t2 - t1).toFixed(0)} ms, the tape alone ${(t1 - t0).toFixed(0)}`); // it waited ten seconds for a picture that never came
    await s.call('advance', 1.4); const paper = await s.photo(); assert.ok(box(paper, button) > box(await tape(), button) + 0.3, 'the line under the sheet is missing');
    assert.equal(await s.page.eval(() => document.querySelectorAll('#photo').length), 0, 'the stand-in for the canvas stays in the page');
  } finally { await s.close(); }
});
