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

test('a second picture may be a mirror: what is left in it is right', { timeout: 600000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/cars/ride'), { gpu: soft ? 'swiftshader' : undefined, width: 640, height: 480 });
  /** Brightness of 16 x 10 parts of the second picture, without its white line. */
  const parts = async (mirrored: boolean): Promise<number[][]> => {
    const [x0, y0, x1, y1]: number[] = await s.page.evalWith({}, (on: boolean) => { const g = (globalThis as any).gecam.session.run; g.cam.insets[0].mirrored = on; return g.engine.view.recorder.inset.rect; }, mirrored); await s.call('advance', 0.2, 0.2); const { data } = decodePng(await s.photo(undefined, 640, 480)), w = (x1! - x0!) * 640, h = (y1! - y0!) * 480;
    return Array.from({ length: 10 }, (_, j) => Array.from({ length: 16 }, (_, i) => { let v = 0, n = 0; for (let y = Math.ceil(y0! * 480 + h * (0.06 + 0.088 * j)); y < y0! * 480 + h * (0.06 + 0.088 * (j + 1)); y++) for (let x = Math.ceil(x0! * 640 + w * (0.06 + 0.055 * i)); x < x0! * 640 + w * (0.06 + 0.055 * (i + 1)); x++) { v += data[(y * 640 + x) * 4 + 1]!; n++; } return v / n; }));
  };
  const alike = (p: number[][], q: number[][]): number => { const a = p.flat(), b = q.flat(), m = a.reduce((x, y) => x + y, 0) / a.length, n = b.reduce((x, y) => x + y, 0) / b.length; let u = 0, v = 0, w = 0; a.forEach((x, i) => { u += (x - m) * (b[i]! - n); v += (x - m) ** 2; w += (b[i]! - n) ** 2; }); return u / Math.sqrt(v * w); };
  try {
    await s.page.evalWith({}, () => { (globalThis as any).gecam.session.args = { kmh: '0' }; }); await s.call('begin', true, 1); await s.call('advance', 1.5, soft ? 0.35 : 1); const plain = await parts(false), mirror = await parts(true), turned = mirror.map((r) => [...r].reverse());
    assert.ok(alike(plain, turned) > 0.9, `turned back it is ${alike(plain, turned).toFixed(2)} like the other`); assert.ok(alike(plain, mirror) < alike(plain, turned) - 0.1, `as it is, ${alike(plain, mirror).toFixed(2)}`);
  } finally { await s.close(); }
});

test('a second picture comes up when its camera has seen the place, not as a black box before that', { timeout: 600000 }, async () => {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/cars/ride'), { gpu: soft ? 'swiftshader' : undefined, width: 640, height: 480 });
  /** How bright it is inside, or null as long as it is not up. */
  const inside = async (): Promise<number | null> => {
    const rect: number[] | null = await s.page.eval(() => { const i = (globalThis as any).gecam.session.run.engine.view.recorder.inset; return i.on() && i.shown() ? i.rect : null; }); if (!rect) return null;
    const { data } = decodePng(await s.photo(undefined, 640, 480)), [x0, y0, x1, y1] = rect as [number, number, number, number]; let v = 0, n = 0;
    for (let y = Math.ceil((y0 + (y1 - y0) * 0.1) * 480); y < (y0 + (y1 - y0) * 0.9) * 480; y += 3) for (let x = Math.ceil((x0 + (x1 - x0) * 0.1) * 640); x < (x0 + (x1 - x0) * 0.9) * 640; x += 3) { const k = (y * 640 + x) * 4; v += 0.3 * data[k]! + 0.59 * data[k + 1]! + 0.11 * data[k + 2]!; n++; } return v / n;
  };
  try {
    await s.page.evalWith({}, () => { (globalThis as any).gecam.session.args = { kmh: '0', off: 'yes' }; }); await s.call('begin', true, 1); await s.call('advance', 0.5, 0.2); assert.equal(await inside(), null, 'it is up while it is off');
    await s.page.eval(() => { const g = (globalThis as any).gecam.session.run, i = g.cam.insets[0]; i.cut(() => i.mount([...g.vehicles.all][0], 'face')); i.on = true; });
    // The copy of the tape keeps a little of the picture before, so that whatever is new takes three pictures to be there in full.
    const seen: number[] = []; for (let i = 0; i < 30; i++) { await s.call('advance', 1 / 60, 1 / 60); const v = await inside(); if (v !== null) seen.push(v); }
    const last = seen.at(-1)!, share = seen.map((v) => v / last); assert.ok(seen.length > 5, `of 30 pictures it is up in ${seen.length}`); assert.ok(last > 12, `it shows nothing: ${last.toFixed(1)}`); assert.ok(share[0]! > (soft ? 0.35 : 0.45) && share.slice(1).every((v) => v > 0.7 && v < 1.4), `its first pictures: ${seen.slice(0, 8).map((v) => v.toFixed(0))}, later ${last.toFixed(0)}`);
    await s.page.eval(() => { const g = (globalThis as any).gecam.session.run, i = g.cam.insets[0]; i.cut(() => i.mount([...g.vehicles.all][0], 'behind')); }); await s.call('advance', 1 / 60, 1 / 60); assert.notEqual(await inside(), null, 'a cut inside it takes it away');
    // The second time as well: what was in it then is of yesterday.
    await s.page.eval(() => { (globalThis as any).gecam.session.run.cam.insets[0].on = false; }); await s.call('advance', 0.2, 0.2); assert.equal(await inside(), null); await s.page.eval(() => { const g = (globalThis as any).gecam.session.run, i = g.cam.insets[0]; i.cut(() => i.mount([...g.vehicles.all][0], 'face')); i.on = true; }); await s.call('advance', 1 / 60, 1 / 60); assert.equal(await inside(), null, 'the second time it is up at once');
  } finally { await s.close(); }
});

test('on the title a second picture stands where the menu is not: at the other side in a language that is written from right to left', { timeout: 600000 }, async () => {
  for (const [lang, title, left] of [[null, true, false], ['ar-XB', true, true], ['ar-XB', false, false]] as const) {
    const s: any = await Stage.open(path.join(import.meta.dirname, 'labs/cars/ride'), { gpu: soft ? 'swiftshader' : undefined, width: 320, height: 240, lang });
    try { await s.call('begin', true, 1, title); const x: number = await s.page.eval(() => { const [a, , b] = (globalThis as any).gecam.session.run.engine.view.recorder.inset.rect; return (a + b) / 2; }); assert.equal(x < 0.5, left, `${lang ?? 'English'}, ${title ? 'title' : 'game'}: its middle is at ${x.toFixed(2)}`); } finally { await s.close(); }
  }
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
