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
before(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-templates-')); for (const [n, s] of Object.entries({ ...games, guide: guide! })) { fs.mkdirSync(path.join(home, n)); fs.writeFileSync(path.join(home, n, 'game.ts'), s); } });
after(() => fs.rmSync(home, { recursive: true, force: true }));

test('the guide has a whole game in it', () => assert.ok(guide && guide.includes('autopilot(')));
describe('starter games', { timeout: 3600000 }, () => {
  for (const name of [...Object.keys(games), 'guide']) {
    test(`${name}: compiles`, async () => { const { code } = await bundle(path.join(home, name)); assert.ok(code.length > 1000); });
    // On the processor one run is enough to see that nothing breaks; the card plays each to its end.
    test(`${name}: plays to an end by itself`, async () => {
      const s = await Stage.open(path.join(home, name), { gpu });
      try {
        await s.call('begin', true, 1); let st: any, at = 0;
        const max = soft ? 20 : 900;
        while (at < max) { st = await s.call('advance', soft ? 10 : 20, soft ? 0.05 : 0.2); at += soft ? 10 : 20; if (st.over) break; }
        if (!soft) assert.ok(st.over, `still going after ${max} s:\n${st.journal.slice(-8).map((j: any) => j.join('  ')).join('\n')}`);
      } finally { await s.close(); }
    });
  }
});
