// Drivers look ten seconds ahead, ten times a second, and ask tables of the road that are worked out once. Both have been made quicker, and neither may give another answer for that: cars would drive another way.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import type { Route } from '../engine/src/contract.ts';
import { Line } from '../engine/src/vehicles/line.ts';
import { thread } from '../engine/src/vehicles/thread.ts';

/** Traffic as it comes on an expressway, and jams; everything in it is plain arithmetic, so that it is the same on every machine. */
function scene(i: number): { me: any; all: any[] } {
  let k = 77 + i * 1009; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd(); for (let j = 0; j < 5; j++) rnd();
  const jam = i % 4 === 3, L = i % 3 ? 3 : 1 + Math.floor(R(0, 5.99)), lanes = Array.from({ length: L }, (_, j) => (j + 0.5) * 3.5 - L * 1.75), all: any[] = []; for (const side of lanes) for (let g = jam ? R(-40, 40) : R(40, 160); g < 600 && all.length < 32; g += jam ? R(12, 40) : R(60, 190)) all.push({ gap: g, side: side + R(-0.2, 0.2), to: rnd() < 0.15 ? lanes[Math.floor(R(0, L))]! : side, v: R(18, 34), half: R(0.85, 1.25), size: R(4, 11) });
  const lane = Math.floor(R(0, L)), top = R(45, 85), tight = R(0, 0.002); return { all, me: { v: jam ? R(20, 40) : R(36, 72), side: i % 5 ? lanes[lane]! : R(lanes[0]!, lanes[L - 1]!), slide: i % 5 ? 0 : R(-2, 2), push: 0, lane: i % 7 ? lane : -1, pedal: Math.floor(R(0, 4.99)), wait: R(0, 2), half: 0.95, lanes, edge: L * 1.75 - 0.8, late: R(0.25, 0.9), room: R(0.42, 0.9), keep: R(4, 8),
    limit: (d: number) => top - 12 * (((d / 400) % 1 + 1) % 1), gain: (u: number) => Math.max(0, 6 - u * 0.07), brake: (u: number) => 9 - u * 0.02, swerve: (u: number, d: number) => Math.max(0.5, 5 - u * 0.03 - tight * u * u * (((d / 300) % 1 + 1) % 1)), most: (u: number) => Math.min(4.2, Math.max(0.6, u * 0.075)) } };
}
/** A road of so many metres, with hairpins and long bends: straight pieces and arcs, put together. */
function road(length: number, closed: boolean): Route {
  const at = (d: number, side = 0) => { const n = Math.floor(d / 50), turn = (i: number): number => ((i * 7919) % 13) - 6, h = Array.from({ length: Math.max(0, n) + 1 }, (_, i) => i).reduce((a, i) => a + (i < n ? turn(i) * 9 : (turn(i) * 9 * (d - n * 50)) / 50), 0); return { point: { x: d, y: d * 0.01 - side * 0.03 * turn(n), z: d * 0.5 }, heading: h }; };
  return { length, closed, lanes: 3, laneWidth: 3.5, at, nearest: () => ({ distance: 0 }) } as unknown as Route;
}

describe('what drivers work out', () => {
  test('is what it was before it was made quicker, whatever has been worked out before', () => {
    const all = Array.from({ length: 400 }, (_, i) => i), digest = (list: number[]): string => { const out: string[] = []; for (const i of list) { const { me, all } = scene(i); out[i] = JSON.stringify(thread(me, all)); } return createHash('md5').update(out.join()).digest('hex').slice(0, 12); };
    assert.equal(digest(all), '70dac4315a48', 'taken from the planner as it was in December 2026'); assert.equal(digest(all.toReversed()), '70dac4315a48', 'the other way round');
  });
  test('and of a road the same comes out at once and in pieces', () => {
    for (const closed of [true, false]) {
      const ask = (l: Line): string => { const h = createHash('md5'); for (const race of [true, false]) for (const wet of [0, 0.8]) h.update(new Uint8Array(l.speeds(1.1, 0.0003, 0.95, race, wet).buffer)); for (let d = -100; d < 3300; d += 7.3) h.update(`${l.fast(d)},${l.bend(d)}`); return h.digest('hex'); };
      const once = ask(Line.of(road(3000, closed))); for (const pieces of [1, 7, 150, 1000]) { const l = Line.of(road(3000, closed)); let there = false; for (let i = 0; i < pieces; i++) there = l.ready(); assert.equal(there, pieces === 1000); assert.equal(ask(l), once, `${pieces} pieces beforehand`); }
      assert.equal(once, closed ? '333031c0e0b4ccb2c70686b8cc05a150' : 'c0f151265dce631a1019cb4adb86de25', 'the tables as they were in December 2026');
    }
  });
});
