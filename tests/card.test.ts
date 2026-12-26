// What the engine asks of a graphics card: how much it has to light, when things are given back, how long the shutter is open. On a card that only keeps count, so without a browser.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Engine } from '../engine/src/engine.ts';
import { TV } from '../engine/src/camera/frame.ts';
import { CardFull } from '../engine/src/core/report.ts';
import type { View } from '../engine/src/render/view.ts';
import { Card, engineOn, play } from './card-lab.ts';

const lit = (e: Engine): [number, number, boolean][] => e.panes.map(({ view: { lighting: l } }) => [l.width, l.height, l.weak]), pixels = (e: Engine): number => lit(e).reduce((s, [w, h]) => s + w * h, 0);

describe('a machine that cannot keep up', () => {
  test('lights no part of a divided screen better than a phone does, also when the title has only just found it out', async () => {
    for (const n of [1, 2, 3, 4]) {
      const [fast, slow, phone] = [engineOn(new Card()), engineOn(new Card()), engineOn(new Card(), { quality: 'low' })];
      slow.reset(1); await play(slow, 3); slow.lighten(); for (const e of [fast, slow, phone]) { e.reset(2); if (n > 1) e.divide(n); await play(e, 3); }
      assert.deepEqual(lit(slow), lit(phone), `${n} players`); assert.ok(lit(slow).every(([w, h, weak]) => weak && w * h < 480 * 324 * 1.03), `${n} players: ${JSON.stringify(lit(slow))}`); assert.ok(pixels(slow) < pixels(fast) * 0.85, `${n} players: ${pixels(slow)} beside ${pixels(fast)} on a fast one`);
    }
  });
  test('changes nothing under the hands of the run that ends: what is still written goes where there is something', async () => {
    for (const n of [1, 2]) {
      const card = new Card(), e = engineOn(card); e.reset(1); if (n > 1) e.divide(n); await play(e, 3);
      // The sheets of all who play are wiped at the end of a run, which comes after the light has been decided for the next one.
      const sheets = e.panes.map((p) => p.view.recorder.titles); e.use('sheets', { end: () => { for (const texture of sheets) card.device.queue.copyExternalImageToTexture({ source: {} }, { texture }, [1, 1]); } });
      e.lighten(); assert.ok(e.low); e.reset(2); await play(e, 12); assert.deepEqual(card.errors, [], `${n} players`);
    }
  });
});

describe('the time between two pictures', () => {
  test('is what really went by, so that snow falls and pictures smear as fast on a slow machine as on a quick one', async () => {
    for (const [model, every, right] of [['vhs', 1, 1 / 60], ['vhs', 2, 1 / 30], ['vhs', 3, 1 / 20], ['vhs', 30, 0.1], ['film16color', 1, 1 / 24], ['film16color', 6, 0.1]] as const) {
      const e = engineOn(new Card(), { model }), told: number[] = []; e.reset(1); e.use('probe', { frame: (dt: number) => { told.push(dt); } }); await play(e, 60); told.length = 0;
      for (let i = 1; i <= 120; i++) { e.step(); if (i % every === 0 && e.due) await e.draw(); }
      const v = e.view, blur = (v.recorder as unknown as { u: { blur: { value: { shutter: number } } } }).u.blur.value.shutter, last = told.at(-1)!;
      assert.ok(told.length > 2 && Math.abs(last - right) < 1e-6, `${model}, a picture every ${every} steps: ${last.toFixed(4)} s instead of ${right.toFixed(4)}`);
      assert.ok(Math.abs(blur * last - Math.min(last, v.model.sensor.shutter)) < 1e-6, `${model}, every ${every} steps: smeared over ${(blur * last * 1000).toFixed(1)} ms`);
    }
    const e = engineOn(new Card()), told: number[] = []; e.reset(1); e.use('probe', { frame: (dt: number) => { told.push(dt); } }); await play(e, 5); await e.draw(); assert.equal(told.at(-1), 1 / 60, 'the same moment once more is one picture');
  });
});

describe('a card without room', () => {
  const start = async (e: Engine): Promise<void> => { e.reset(1); await e.first(); await e.warmUp(); }, moment = () => new Promise((r) => setTimeout(r, 5));
  test('ends a start before anybody looks at it; with less light the same card has room', async () => {
    await assert.rejects(start(engineOn(new Card(200e6))), (e: Error) => e instanceof CardFull && /no room left .*no memory for/.test(e.message)); await start(engineOn(new Card(200e6), { quality: 'low' }));
    const late = new Card(), e = engineOn(late); late.deny = /^surf0/; e.lighten(); await assert.rejects(start(e), CardFull, 'also when it comes to that only later');
  });
  test('ends nothing in the middle of a game, unless three pictures in a row cannot be drawn', async () => {
    const card = new Card(), e = engineOn(card), heard: string[] = []; e.onBlind = (x) => { heard.push(x.message); }; await start(e); const picture = async (n: number): Promise<void> => { for (; n--; ) { await e.draw(); await moment(); } };
    card.deny = /^nobody looks at it/; e.gpu.buffer('nobody looks at it', 64); await moment(); await picture(12); assert.deepEqual(heard, []);
    // Every picture needs this one. After two of them there is room again, and the third is as good as ever.
    card.deny = /^surf0/; e.lighten(); await moment(); await picture(2); card.deny = null; e.lighten(false); await picture(6); assert.deepEqual(heard, [], 'two are no reason');
    card.deny = /^surf0/; e.lighten(); await picture(2); assert.deepEqual(heard, []); await picture(4); assert.equal(heard.length, 1, 'said once'); assert.match(heard[0]!, /no room left, and three pictures/);
  });
});

describe('the shutter', () => {
  test('is open as long as the machine says, however often a camera gets a picture', async () => {
    for (const model of ['vhs', 'film16color'] as const) for (const [n, slow] of [[1, false], [2, false], [2, true], [3, false], [4, false]] as const) {
      const e = engineOn(new Card(), { model }); e.slow = slow; e.reset(1); if (n > 1) e.divide(n);
      const small = (e as unknown as { look(m: View['model'], s: typeof TV): View }).look(e.view.model, TV); if (n === 1) e.extra.push({ view: small, eye: e.eye, every: 2, on: true }); // a second picture in the corner gets every other one
      await play(e, 60); const all = [...e.panes.map((p) => p.view), ...e.extra.map((x) => x.view)], was = all.map((v) => v.index), steps = 120; await play(e, steps);
      all.forEach((v, i) => {
        const between = steps / 60 / (v.index - was[i]!), open = (v.recorder as unknown as { u: { blur: { value: { shutter: number } } } }).u.blur.value.shutter * between, at = `${model}, ${n} players${slow ? ' on a slow machine' : ''}, camera ${i + 1}, a picture every ${(between * 1000).toFixed(1)} ms`;
        assert.ok(Math.abs(open - v.model.sensor.shutter) < 1e-6, `${at}: smeared over ${(open * 1000).toFixed(1)} ms, and the shutter is open for ${(v.model.sensor.shutter * 1000).toFixed(1)}`);
      });
      if (n > 2 || slow) assert.ok(e.turns === 2); // or this would have shown nothing
    }
  });
});

describe('what stays on the card', () => {
  test('run after run on a divided screen, with cuts, leaves no more there than the first one', async () => {
    const card = new Card(), e = engineOn(card), run = async (seed: number, n: number): Promise<void> => { e.reset(seed); if (n > 1) e.divide(n); await play(e, 12); for (const p of e.panes) p.view.cut(); await play(e, 12); };
    await run(1, 1); const alone = card.names(); await run(2, 2); assert.equal(card.count('before the cut'), 2, 'each camera has kept what it showed before its cut'); const two = card.names();
    for (let seed = 3; seed < 7; seed++) { await run(seed, 2); assert.deepEqual(card.names(), two, `after run ${seed - 1}`); }
    await run(7, 4); await run(8, 1); const more = Object.entries(card.names()).filter(([k, m]) => m > (alone[k] ?? 0)).map(([k, m]) => `${k}: ${alone[k] ?? 0}, now ${m}`); assert.deepEqual(more, [], 'one player again'); assert.deepEqual(card.errors, []);
  });
});
