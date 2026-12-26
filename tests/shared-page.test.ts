// One world on several machines, as a finished page in 52in1's own harness: tests/games/shared, a yard with a guard, eight levers, a crate and a car, for two to four. What needs no browser: shared.test.ts.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { launch } from '../tools/lib/chrome.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';
import { playRound } from '../tools/lib/rounds.mjs';
import { serve } from '../tools/lib/serve.mjs';

const ROOT = path.join(import.meta.dirname, '..'), GAME = path.join(import.meta.dirname, 'games/shared'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;

describe('a finished page of a game with one world for several', { timeout: 900000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-shared-')), file = path.join(dir, 'game.html'); let free: () => void, browser: any, server: any;
  before(async () => {
    await promisify(execFile)('./gecam', ['build', GAME, '--out', file, ...(gpu ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }); const html = fs.readFileSync(file);
    free = await takeSlot(); server = await serve(path.join(ROOT, 'tools/hub'), { handler: (_q: any, r: any, url: URL) => { if (url.pathname !== '/GAME.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); return true; } });
    browser = await launch({ gpu, timeout: 240000, args: ['--autoplay-policy=no-user-gesture-required'] });
  });
  after(async () => { await browser?.close(); await server?.close(); free?.(); fs.rmSync(dir, { recursive: true, force: true }); });

  for (const [name, run] of [['two play, and each sees the other go', {}], ['a copy without a player runs the rules', { scenario: 'server' }], ['the one that runs them leaves, and the round is void', { scenario: 'host-leave' }]] as const) test(name, async () => {
    const r: any = await playRound(browser, server.url, { mode: 'shared-world', how: 'co-op', players: 2, ...run }, { blind: !!gpu });
    assert.deepEqual(r.checks.filter((c: any) => !c.pass).map((c: any) => `${c.name}: ${c.detail}`), []); assert.equal(r.pass, true);
    const all = r.inside.filter(Boolean), left = 'scenario' in run && run.scenario === 'host-leave'; // whoever ran the rules has gone then
    assert.ok(left || all.some((x: any) => x.world?.hosts), 'nobody ran the rules'); for (const x of all) { assert.ok(x.world, 'a copy without a world of several'); assert.equal(x.alone, false); }
  });
});
