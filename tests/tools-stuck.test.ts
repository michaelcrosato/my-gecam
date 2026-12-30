// Slow is not stuck. The tools look into a page that does not answer: a loop that never ends is named with its line, and a page that only waits for a slow
// picture, as every one is without a graphics card, comes to no harm by it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const open = (name: string): Promise<any> => Stage.open(path.join(import.meta.dirname, 'games', name), { gpu: process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, width: 160, height: 120 });

test('a page in which no script runs for half a minute is left as it was', { timeout: 240000 }, async () => {
  const s = await open('doors');
  try {
    // Longer than it takes until the tools look, and still at it when they give up looking: the debugger then stops the next script that runs.
    await s.page.eval('gecam.nap = (ms) => new Promise((r) => setTimeout(() => r("awake"), ms))');
    assert.equal(await Promise.race([s.call('nap', 27000), new Promise((r) => { setTimeout(() => r('stopped for good'), 90000).unref(); })]), 'awake'); assert.equal(await s.page.eval('1 + 1'), 2);
  } finally { await s.close(); }
});
test('a loop that never ends is named with its line and what to write instead', { timeout: 240000 }, async () => {
  const s = await open('endless');
  try { await s.call('begin', true, 1); await assert.rejects(s.call('advance', 2, 0), /a loop that never ends, 0\.5 s into the run\n {4}at \S*tests\/games\/endless\/game\.ts:9[\s\S]*Fix: [\s\S]*write an if instead of a while/); } finally { await s.close(); }
});
