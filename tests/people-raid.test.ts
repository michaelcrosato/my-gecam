// A squad in real houses: stairs, doors, furniture and people who shoot. Needs the browser, because houses do.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

describe('a police team takes a house', { timeout: 1200000 }, () => {
  let s: any;
  before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'people-raid'), { gpu: process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, width: 320, height: 240 }); });
  after(async () => { await s?.close(); });
  for (const name of ['rowhouse', 'cabin', 'house', 'town']) test(`every room of the ${name}, without a wrong shot, and nobody stays behind`, async () => {
    await s.page.evalWith({}, (n: string) => { (globalThis as any).raid = n; }, name); await s.call('begin', true, 1); let st: any;
    for (let i = 0; i < 12; i++) { st = await s.call('advance', 10, 0); if (st.over) break; } const said = st.journal.map((q: any) => q[1] as string).filter((q: string) => /rooms, not seen|down|wounded|gives up/.test(q));
    assert.equal(st.over?.won, true, `${JSON.stringify(st.over)} ${said.join(' | ')}`);
  });
});
