// Without a graphics card Chrome's software renderer sometimes stops for good. The tools have to notice that and say so, not wait for ten minutes.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

test('a browser in which nothing works any more is noticed within a minute, whoever asked it, and nobody waits for it a second time', { skip: process.platform !== 'linux', timeout: 240000 }, async () => {
  const s = await Stage.open(path.join(import.meta.dirname, 'games/doors'), { gpu: 'swiftshader', width: 160, height: 120 }) as any;
  try {
    const t = Date.now(), asked = s.page.eval('1 + 1'), called = s.call('begin', false, 1); process.kill(-s.browser.child.pid, 'SIGSTOP');
    await Promise.all([asked, called].map((q) => assert.rejects(q, /fallen asleep/))); const took = Date.now() - t; assert.ok(took > 40000 && took < 90000, `noticed after ${(took / 1000).toFixed(0)} s`);
    for (const again of [() => s.page.eval('1 + 1'), () => s.call('begin', false, 1)]) await assert.rejects(again, /fallen asleep/); assert.ok(Date.now() - t - took < 1000, 'the next one waited again');
  } finally { await s.close(); }
});
