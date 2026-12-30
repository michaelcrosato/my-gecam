// What a stranger found in LAST MAIL TO KESTREL on a slow machine: the dashboard glittered.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader';
describe('the cockpit of LAST MAIL TO KESTREL', { timeout: 900000, skip: soft ? 'too slow without a graphics card, and there every picture is a light one' : false }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(import.meta.dirname, '../games/kestrel'), { width: 1600, height: 900, whole: true }); }); after(async () => { await s?.close(); });

  test('its rough dashboard has a sheen in the sun and does not glitter, in the light picture neither', async () => {
    const file = path.join(os.tmpdir(), `gecam-dashboard-${process.pid}.png`), seen: Record<string, { flashes: number; mean: number }> = {};
    for (const [name, low] of [['full', false], ['light', true]] as const) {
      await s.call('begin', false, 1, false, { args: { leg: '0', stop: '1' } }); await s.call('advance', 15.4, 0); await s.page.eval((low: boolean) => (globalThis as any).gecam.session.engine.lighten(low), low); let flashes = 0, sum = 0, n = 0; for (let take = 0; take < 4; take++) { // with little light no picture is like the last: the hood of one is a quarter brighter than that of another
      await s.call('advance', take ? 0.2 : 0.6, take ? 0.2 : 0.6); await s.photo(file); const p = decodePng(fs.readFileSync(file)), at = (x: number, y: number): number => p.data[(y * p.width + x) * 4 + 1]!; fs.unlinkSync(file);
      // A flash: far brighter than what lies round it, on the rough hood above the instruments.
      for (let y = 505; y < 535; y++) for (let x = 520; x < 850; x++) { let round = 0; for (const [i, j] of [[-7, 0], [7, 0], [0, -6], [0, 6], [-6, -5], [6, 5], [-6, 5], [6, -5]] as const) round += at(x + i, y + j) / 8; sum += at(x, y); n++; if (at(x, y) > round + 26) flashes++; } }
      seen[name] = { flashes: Math.round((flashes / n) * 1e4) / 1e4, mean: Math.round((sum / n) * 10) / 10 };
    }
    const say = JSON.stringify(seen); assert.ok(seen.light!.flashes < 0.012, `it glitters: ${say}`); assert.ok(seen.light!.mean > seen.full!.mean * 0.65, `the sheen is gone: ${say}`);
  });
});
