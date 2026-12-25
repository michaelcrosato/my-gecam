// A second camera on a car at speed, in headless Chrome. It takes only every other picture, and whatever rides along has to stand still in it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader';
test('the driver in the corner of the picture is as sharp at 250 km/h as in a car that stands', { timeout: 600000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/cars/ride'), { gpu: soft ? 'swiftshader' : undefined, width: 640, height: 480 });
  /** His head and shoulders in the second picture, as brightness. */
  const head = async (kmh: number): Promise<number[]> => {
    await s.page.evalWith({}, (a: object) => { (globalThis as any).gecam.session.args = a; }, { kmh: String(kmh) }); await s.call('begin', true, 1); await s.call('advance', 1.5, soft ? 0.35 : 1); const { data } = decodePng(await s.photo(undefined, 640, 480)), l: number[] = [];
    for (let y = 70; y < 290; y += 4) for (let x = 340; x < 500; x += 4) { let v = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = ((y + j) * 640 + x + i) * 4; v += 0.3 * data[k] + 0.59 * data[k + 1] + 0.11 * data[k + 2]; } l.push(v / 16); } return l;
  };
  try {
    const still = await head(0), fast = await head(250), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, m0 = mean(still), m1 = mean(fast); let a = 0, b = 0, c = 0; for (let i = 0; i < still.length; i++) { const p = still[i] - m0, q = fast[i] - m1; a += p * q; b += p * p; c += q * q; }
    const alike = a / Math.sqrt(b * c); assert.ok(Math.sqrt(b / still.length) > 12, `the picture is empty: ${Math.sqrt(b / still.length).toFixed(1)}`); assert.ok(alike > 0.9, `only ${alike.toFixed(2)} alike: something seems to move that does not`);
  } finally { await s.close(); }
});
