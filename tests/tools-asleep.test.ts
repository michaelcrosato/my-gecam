// Without a graphics card Chrome's software renderer sometimes stops for good. The tools have to notice that and say so, not wait for ten minutes.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

test('a browser in which nothing works any more is noticed within a minute', { skip: process.platform !== 'linux', timeout: 240000 }, async () => {
  const s = await Stage.open(path.join(import.meta.dirname, 'games/doors'), { gpu: 'swiftshader', width: 160, height: 120 }) as any, group = -s.browser.child.pid;
  try {
    const t = Date.now(), call = s.call('begin', false, 1); process.kill(group, 'SIGSTOP');
    await assert.rejects(call, /fallen asleep/); assert.ok(Date.now() - t < 90000, `noticed after ${((Date.now() - t) / 1000).toFixed(0)} s`);
  } finally { process.kill(group, 'SIGCONT'); await s.close(); }
});
