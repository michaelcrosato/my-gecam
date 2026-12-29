// The starter games and the example in the guide are what agents copy first: they must compile, play and end.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { bundle } from '../tools/lib/bundle.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const root = path.resolve(import.meta.dirname, '..'), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
const games: Record<string, string> = Object.fromEntries(fs.readdirSync(path.join(root, 'tools/templates')).map((f) => [f.replace('.ts', ''), fs.readFileSync(path.join(root, 'tools/templates', f), 'utf8')]));
const guide = /```ts\n(import \{ game[\s\S]*?)```/.exec(fs.readFileSync(path.join(root, 'GUIDE.md'), 'utf8'))?.[1];
let home = '';
before(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-templates-')); for (const [n, s] of Object.entries(games)) { fs.mkdirSync(path.join(home, n)); fs.writeFileSync(path.join(home, n, 'game.ts'), s); } });
after(() => fs.rmSync(home, { recursive: true, force: true }));

test('the guide shows the walk starter, word for word', () => assert.equal(guide, games.walk));
describe('starter games', { timeout: 3600000 }, () => {
  for (const name of Object.keys(games)) {
    test(`${name}: compiles`, async () => { const { code } = await bundle(path.join(home, name)); assert.ok(code.length > 1000); });
    // Each to its end. Where the processor has to draw, the pictures of the first twenty seconds are enough to see that nothing breaks, and the rest goes by without any.
    test(`${name}: plays to an end by itself`, async () => {
      const s = await Stage.open(path.join(home, name), { gpu });
      try {
        await s.call('begin', true, 1); let st: any, at = 0;
        const max = 900;
        while (at < max) { st = await s.call('advance', soft ? 10 : 20, !soft ? 0.2 : at < 20 ? 0.05 : 0); at += soft ? 10 : 20; if (st.over) break; }
        assert.ok(st.over, `still going after ${max} s:\n${st.journal.slice(-8).map((j: any) => j.join('  ')).join('\n')}`);
      } finally { await s.close(); }
    });
    // An agent balances its game on runs without pictures and then looks at one of them: it must be the same run.
    test(`${name}: goes the same way whether or not somebody films it`, async () => {
      const s = await Stage.open(path.join(home, name), { gpu }), long = soft ? 6 : 60, where = () => s.page.eval(() => { const g = (globalThis as any).gecam.session.run; return { me: g.player.position.toArray(), people: (g.made?.get('people')?.all ?? []).map((p: any) => [p.name, ...p.position.toArray(), p.busy]), cars: (g.made?.get('vehicles')?.all ?? []).map((c: any) => c.position?.toArray()) }; });
      try {
        await s.call('begin', true, 2); const plain: any = await s.call('advance', long, 0), there = await where();
        await s.call('begin', true, 2); let filmed: any; for (let t = 0; t < long; t += long / 12) filmed = await s.call('advance', long / 12, soft ? 0.05 : 0.7);
        assert.deepEqual(filmed.journal, plain.journal, 'the same things happen at the same time'); assert.deepEqual(await where(), there, 'and everybody stands where he stood');
      } finally { await s.close(); }
    });
  }
});
