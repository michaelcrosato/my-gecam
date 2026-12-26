// Nine runs of the autopilot through the five games: whatever comes to the screen has to be in the game's list of lines, or no translator would ever see it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', RUNS: Record<string, readonly number[]> = { tape4: [1, 2], warrant: [1, 2], 'big-feet': [1, 2], kestrel: [1], wangan: [1, 2] };

describe('every text that a run shows stands in the list for translators', { timeout: 1800000 }, () => {
  for (const [name, seeds] of Object.entries(RUNS)) test(`${name}, ${soft ? 1 : seeds.length} of ${seeds.length} runs`, async () => {
    const s: any = await Stage.open(path.join(import.meta.dirname, '../games', name), { gpu: soft ? 'swiftshader' : undefined });
    try {
      for (const seed of soft ? seeds.slice(0, 1) : seeds) {
        await s.call('begin', true, seed); let st: any, was = -1;
        do { was = st?.time ?? -1; st = await s.call('advance', 1, 0); await s.page.eval(() => (globalThis as any).gecam.session.run.ui.frame()); } while (!st.over && st.time > was && st.time < 900); // every second what the camera writes, without taking a picture
        assert.ok(st.over, `run ${seed} did not end`); st = await s.call('status');
        assert.deepEqual(st.unlisted.map((u: any) => `${u.kind}: ${u.text}${s.place(u.stack) ? ` (${s.place(u.stack)})` : ''}`), [], `run ${seed}`);
      }
      // And it was really asked: goals, speech and the ending have all been looked up.
      const kinds: Record<string, number> = await s.page.eval(() => { const out: Record<string, number> = {}; for (const k of (globalThis as any).gecam.session.tongue.kept.keys()) { const kind = k.split('|')[0]; out[kind] = (out[kind] ?? 0) + 1; } return out; });
      for (const [kind, least] of [['goal', 2], ['say', 8], ['end_title', 1], ['end_line', 1]] as const) assert.ok((kinds[kind] ?? 0) >= least, `${kind}: only ${kinds[kind] ?? 0} of ${JSON.stringify(kinds)}`);
    } finally { await s.close(); }
  });
});
