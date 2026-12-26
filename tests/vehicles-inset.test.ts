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

test('rain lies on the glass and fades from it; wipers run while somebody drives, and come to rest when it is over', { timeout: 600000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'games/meadow'), { gpu: soft ? 'swiftshader' : undefined, width: 480, height: 360 });
  /** Of every car in sight: how much rain is on its glass, and where its wipers are (below 0: at rest). */
  const glass = (): Promise<[number, number][]> => s.page.eval(() => { const out: [number, number][] = []; (globalThis as any).gecam.session.run.scene.traverseVisible((o: any) => { const r = o.userData.rain; if (r) out.push([r.x, r.w]); }); return out.sort((a, b) => a[1] - b[1]); });
  try {
    await s.page.eval(() => { (globalThis as any).__scene = (g: any) => { g.sky.weather = 'rain'; g.vehicles.add('sedan_us', { at: [7, -13], parked: true }); const car = g.vehicles.add('sedan_us', { at: [-8, -12], facing: 90 }); car.driver = { step(c: any) { c.controls.throttle = 0.1; } }; return {}; }; });
    await s.call('begin', true, 1); await s.call('advance', 2.5, soft ? 0.4 : 1.5); const wet = await glass(); assert.equal(wet.length, 2, `${wet.length} panes`); assert.ok(wet.every(([x]) => x > 0.3), `rain on them: ${wet.map(([x]) => x.toFixed(2))}`); assert.ok(wet[0][1] < 0 && wet[1][1] >= 0, `wipers: ${wet.map(([, w]) => w.toFixed(2))}`);
    await s.page.eval(() => { (globalThis as any).gecam.session.run.sky.change('clear', 0); }); await s.call('advance', 6, soft ? 0.4 : 6); const dry = await glass(); assert.ok(dry.every(([x, w]) => x < 0.05 && w < 0), `after the rain: ${dry.map((v) => v.map((x) => x.toFixed(2)).join('/'))}`);
  } finally { await s.close(); }
});
