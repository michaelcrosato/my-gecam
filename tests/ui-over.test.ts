// What a player is told on a phone, and whoever is filmed there: the boxes go round him, low across him where he fills the picture, and never hop after him. No browser: a page that knows its sizes is enough.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Over } from '../engine/src/ui/over.ts';
import { meets, type Rect, Room } from '../engine/src/ui/room.ts';
import { Space } from '../engine/src/ui/space.ts';

/** A goal of 60 units and a message of 56, one under the other: what of it is shown says how high the column is. */
const page = () => {
  const column = { dataset: { tight: '' } as Record<string, string>, style: {} as Record<string, string>, get offsetHeight() { return { '': 122, goal: 56, most: 56, all: 0 }[this.dataset['tight']!]!; }, querySelectorAll: () => [{ offsetWidth: 236 }] };
  return new Over({ stage: { dataset: {} }, column, offers: { childElementCount: 0, style: {} }, pointer: { hidden: true, style: {} }, fit() {} } as any);
};
const on = new Space({ aspect: 390 / 844, samples: 480, lines: 844 }, { top: 0, right: 0, bottom: 240, left: 0 }), W = on.W;
const upright = { on, whole: true, box: { x: 0, y: 0, w: 390, h: 844 }, shape: 'portrait' as const, w: 390, h: 844, notch: 0, thumbs: [], edges: { left: 0, right: Infinity } };
/** Somebody so high, from the top of his head: as wide as he is in ui/index.ts. */
const man = (x: number, top: number, high: number): Rect => ({ what: 'filmed', x0: x - high * 0.2, x1: x + high * 0.2, y0: top, y1: top + high });
const lies = (o: Over, him: Rect[], room = new Room()): Rect => { o.put(room, him); return room.taken.find((r) => r.what === 'message')!; };

describe('what a phone tells its player', () => {
  test('hangs where it always does while nobody is filmed, and beside somebody who leaves it room', () => {
    const o = page(); o.fresh(upright, 1); const alone = lies(o, []); assert.equal(alone.y0, on.high + 100); assert.equal(alone.y1 - alone.y0, 122);
    o.fresh(upright, 1); assert.deepEqual(lies(o, [man(W - 30, 200, 200)]), alone);
  });
  test('over his head while there is room for it, and the goal waits; low across him where there is none, clear of his face', () => {
    const o = page(); o.fresh(upright, 1); const above = lies(o, [man(W / 2, 170, 420)]); assert.equal(o.waits, 'goal'); assert.ok(above.y1 < 170 && above.y0 === on.high + 100, JSON.stringify(above));
    const him = man(W / 2, 150, 440), p = page(); p.fresh(upright, 1); const at = lies(p, [him]), face = him.y0 + 440 * 0.34; assert.ok(at.y0 > face, `it lies on his face, which ends at ${face}: ${JSON.stringify(at)}`); assert.ok(at.y1 <= on.low - 20, 'the thumbs are below');
  });
  test('there also where a place is kept free for speech, while nobody speaks; above that place while there is room between it and his face', () => {
    const him = man(W / 2, 150, 440), face = him.y0 + 440 * 0.34, near = new Room(), far = new Room(); near.take('place', 30, 350, W - 30, 600, true); far.take('speech', 30, 530, W - 30, 600);
    const o = page(); o.fresh(upright, 1); const at = lies(o, [him], near); assert.ok(at.y0 > face && at.y1 > 350, JSON.stringify(at)); o.fresh(upright, 1); const over = lies(o, [him], far); assert.ok(over.y0 > face && over.y1 < 530, JSON.stringify(over));
  });
  test('stays where it is when he walks on, and looks again when something new is said', () => {
    const o = page(); o.fresh(upright, 1); const first = lies(o, [man(W - 30, 200, 200)]); assert.deepEqual(lies(o, [man(W / 2, 170, 420)]), first); // the same room, somebody else in it
    const room = new Room(); room.take('gauge', 20, 40, 60, 60); assert.deepEqual(lies(o, [man(W / 2, 170, 420)], room), first, 'a clock that goes on moves nothing');
    o.fresh(upright, 1); assert.notDeepEqual(lies(o, [man(W / 2, 170, 420)]), first);
  });
  test('and does not go back when what had pushed it aside has gone: whoever reads has found it once', () => {
    const o = page(), busy = new Room(); o.fresh(upright, 1); busy.take('board', 0, on.high + 90, W, on.high + 200); const aside = lies(o, [], busy); assert.ok(aside.y0 > on.high + 200 || aside.y1 < on.high + 90, JSON.stringify(aside)); assert.deepEqual(lies(o, []), aside); assert.deepEqual(lies(o, [], busy), aside);
    const there = new Room(); there.take('name', aside.x0, aside.y0 + 10, aside.x1, aside.y1); assert.notDeepEqual(lies(o, [], there), aside, 'something else needs its place'); o.fresh(upright, 1); assert.equal(lies(o, []).y0, on.high + 100, 'new words stand where they always do');
  });
  test('and after a cut, which shows another place', () => {
    const o = page(), room = new Room(); o.fresh(upright, 1); const first = lies(o, [man(W - 30, 200, 200)]); room.taken.length = 0; o.put(room, [man(W / 2, 150, 440)], 7); assert.notDeepEqual(room.taken.at(-1), first);
  });
  test('a goal by itself waits three seconds for a free place, and what is said to him now does not', () => {
    const him = man(W / 2, 150, 440), busy = (): Room => { const r = new Room(); r.take('speech', 30, 350, W - 30, 600); return r; }, o = page(); o.fresh(upright, 0); assert.equal(lies(o, [him], busy()), undefined); assert.equal(o.waits, 'all');
    assert.equal(o.step(2.9, false), false); assert.equal(o.step(0.2, false), true); o.fresh(upright, 0); assert.ok(lies(o, [him], busy()));
    const p = page(); p.fresh(upright, 1); assert.ok(lies(p, [him], busy()));
  });
  test('and where there is no way round him it is told all the same', () => {
    const o = page(), wall: Rect = { what: 'filmed', x0: 0, x1: W, y0: 0, y1: on.H }; o.fresh(upright, 1); assert.ok(lies(o, [wall]));
  });
});
