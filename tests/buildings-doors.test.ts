// Through every door of every building, in the browser, with a real player who has nothing but his buttons.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;
const HOMES = ['rowhouse', 'house', 'ranch', 'cabin', 'ruin', 'flat'];
/** Without a graphics card, on a small machine, everything takes ten times as long: a sample there, the whole of it here. */
const soft = !!gpu, SEEDS = soft ? 3 : 12, LIMIT = soft ? 2400000 : 1200000;

describe('on foot', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/doors'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Plays tests/games/doors to its end: how many ways he went, and where he was held up. */
  const go = async (o: object): Promise<{ ways: number; bad: string[] }> => {
    await s.page.evalWith({}, (q: object) => { (globalThis as any).doors = q; }, o); await s.call('begin', true, 1); await s.page.send('HeapProfiler.collectGarbage'); let st: any; for (let i = 0; i < 100; i++) { st = await s.call('advance', 60, 0); if (st.over) break; }
    const log = st.journal.map((q: any) => q[1] as string), n = +(/: (\d+) ways/.exec(log.find((q: string) => / ways (round|through) \d+ doors/.test(q)) ?? '')?.[1] ?? 0); return { ways: n, bad: log.filter((q: string) => /HANGS|LATE|NO WAY/.test(q)).map((q: string) => `${JSON.stringify(o)} ${q}`) };
  };
  test('past, in and out of every shop from many sides, with the doors open, shut and locked, seen by himself or by whoever films him', async () => {
    const all: string[] = []; let n = 0; const modes = [{ state: 'as built' }, { state: 'shut', filmed: true }, { state: 'open', run: true }, { state: 'locked', filmed: true, run: true }];
    for (const name of ['shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'shop_in_a_street', 'diner_in_a_street', 'office_in_a_street']) for (const m of soft ? modes.slice(1, 2) : modes) { const r = await go({ of: name, every: 9, ...m }); n += r.ways; all.push(...r.bad); }
    assert.deepEqual(all, []); assert.ok(n > (soft ? 150 : 700), `${n} ways`);
  });
  test('somebody who has walked round him with the camera again and again does not make him turn on the spot', async () => { for (const turned of [3, -3]) { const r = await go({ of: 'shop', state: 'shut', filmed: true, every: 40, turned }); assert.deepEqual(r.bad, []); assert.ok(r.ways > 5); } });
  // A valid way is not enough: his body has to get through, past furniture and leaves that stand ajar, whatever lies about.
  for (const name of HOMES) test(`through every door of the ${name}, between all doors of a room and from room to room, clutter 0.8 and 1`, async () => {
    const all: string[] = []; let n = 0; for (let k = 0; k < SEEDS; k++) { const r = await go({ of: name, all: true, clutter: k % 2 ? 1 : 0.8, seed: `walk ${k}` }); n += r.ways; all.push(...r.bad); } assert.deepEqual(all, []); assert.ok(n > (500 * SEEDS) / 12, `${n} ways`);
  });
});
