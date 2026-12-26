// The comfort features of every game in a real browser: what a player finds in the menus, on every device, and what must not happen behind his back.
// How the pages are opened, and the switches GC_GPU, GC_PICTURES and GC_SLOW: ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { PRELUDE } from './helpers/hub.ts';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' }, PRELUDE);

describe('what every game has', { timeout: 1800000 }, () => {
  test('five restarts leave one run in memory', async () => {
    const h = await open(), page = h.p as any;
    // Only weak references, and only to runs: whatever still holds a finished one holds its whole world with it.
    await h.eval(() => { const g = globalThis as any, s = g.__gecamSession, begin = s.begin.bind(s); g.__runs = [new WeakRef(s.run)]; s.begin = async (...a: unknown[]) => { await begin(...a); g.__runs.push(new WeakRef(s.run)); }; });
    const alive = async () => { for (let i = 0; i < 3; i++) { await page.send('HeapProfiler.collectGarbage', {}, 120000); await h.beat(); } return h.eval(() => { const all = (globalThis as any).__runs as WeakRef<object>[]; return { runs: all.length, alive: all.filter((r) => r.deref()).length }; }); };
    await h.key('Enter'); await h.until('play'); await h.beat(6);
    for (let n = 1; n <= 5; n++) { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); await h.beat(6); }
    await h.becomes(alive, { runs: 7, alive: 1 }, 'finished runs stay in memory'); await h.close();
  });
  test('52in1 can silence the whole game between two rounds, and gives it its sound back', async () => {
    const h = await open('tv', { hush: 'yes' }), states = () => h.eval(() => (globalThis as any).__contexts.map((c: AudioContext) => c.state)), hush = (on: boolean) => h.eval((on: boolean) => (globalThis as any).__hush(on), on);
    await h.key('ArrowDown'); await h.key('Enter'); await h.key('Escape'); await h.key('Enter'); await h.key('Escape'); await h.click('[data-id=play]'); await h.until('play'); // the menu's clicks have a context of their own
    await h.becomes(states, ['running', 'running'], 'the menu and the game sound'); await hush(true); await h.becomes(states, ['suspended', 'suspended'], 'something goes on sounding');
    await h.beat(30); assert.deepEqual(await states(), ['suspended', 'suspended'], 'the game has woken its sound by itself'); await hush(false); await h.becomes(states, ['running', 'running'], 'it did not come back'); await h.close();
  });
});
