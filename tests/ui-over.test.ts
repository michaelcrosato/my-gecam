// What a player is told on a phone, and whoever is filmed there: the boxes go round him, low across him where he fills the picture, and never hop after him or because others come and go. No browser: a page that knows its sizes is enough.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Over } from '../engine/src/ui/over.ts';
import { facesBelow, headsOf, meets, type Rect, Room } from '../engine/src/ui/room.ts';
import { Space } from '../engine/src/ui/space.ts';

const on = new Space({ aspect: 390 / 844, samples: 480, lines: 844 }, { top: 0, right: 0, bottom: 240, left: 0 }), W = on.W;
const upright = { on, whole: true, box: { x: 0, y: 0, w: 390, h: 844 }, shape: 'portrait' as const, w: 390, h: 844, notch: 0, thumbs: [], edges: { left: 0, right: Infinity } };
/** A card in the page: so wide and high, with whatever air it has been given above it. */
interface Card { textContent: string; wide: number; high: number; style: { marginTop: string }; readonly offsetWidth: number; readonly offsetHeight: number; readonly offsetTop: number }
/** Sideways, with what the thumbs leave of it: the picture and the hands of the test phone, 844 x 390. */
const side = new Space({ aspect: 844 / 390, samples: 720, lines: 480 }), flat = { on: side, whole: true, box: { x: 0, y: 0, w: 844, h: 390 }, shape: 'landscape' as const, w: 844, h: 390, notch: 0, thumbs: [], edges: { left: 168, right: 806 } };
/** The picture as it was, 4:3 at the top of a phone held upright: the cards stand below it. */
const old = { on: new Space(), whole: false, box: { x: 0, y: 0, w: 390, h: 292.5 }, shape: 'portrait' as const, w: 390, h: 844, notch: 0, thumbs: [], edges: { left: 0, right: Infinity } };
const HANDS: Rect[] = [[21, 213, 161, 353], [907, 265, 1010, 369], [815, 303, 889, 377]].map(([x0, y0, x1, y1]) => ({ what: 'thumb', x0: x0!, y0: y0!, x1: x1!, y1: y1!, soft: true }));
/** The column as a page lays it out: goal and messages under one another, 6 apart, the goal below them where it is turned round. `at` says where each card is on the glass that can be seen, from what the page was told. */
const deck = (screen: typeof upright | typeof flat | typeof old) => {
  const goal: Card[] = [], notes: Card[] = [], dataset: Record<string, string> = { tight: '' }, style: Record<string, string> = {}, ux = screen.on.W / screen.box.w, uy = screen.on.H / screen.box.h;
  const up = (): Card[] => { const g = dataset['tight'] ? [] : goal, n = dataset['tight'] === 'most' ? notes.slice(-1) : notes; return dataset['turned'] ? [...n, ...g] : [...g, ...n]; };
  const card = (textContent: string, high = 60, wide = 230): Card => ({ textContent, high, wide, style: { marginTop: '' }, get offsetWidth() { return up().includes(this) ? this.wide / ux : 0; }, get offsetHeight() { return up().includes(this) ? this.high / uy : 0; }, get offsetTop() { let y = 0; for (const c of up()) { y += parseFloat(c.style.marginTop) || 0; if (c === this) break; y += c.high / uy + 6 / uy; } return y; } });
  const column = { dataset, style, get offsetHeight() { const last = up().at(-1); return last ? last.offsetTop + last.offsetHeight : 0; }, querySelectorAll: () => [...goal, ...notes] };
  const o = new Over({ stage: { dataset: {} }, column, offers: { childElementCount: 0, style: {} }, pointer: { hidden: true, style: {} }, fit() {} } as any);
  const at = (): Record<string, Rect> => (o.waits === 'all' ? {} : Object.fromEntries(up().map((c) => { const x = style['left'] === 'auto' ? screen.on.W - parseFloat(style['right']!) * ux - c.wide : parseFloat(style['left']!) * ux, y = (parseFloat(style['top']!) + c.offsetTop) * uy; return [c.textContent, { x0: x, y0: y, x1: x + c.wide, y1: y + c.high }]; })));
  return { o, goal, notes, card, at, /** Something has come or gone. */ anew(): void { o.fresh(screen, notes.length); }, look(room = new Room(), him: Rect[] = [], take = 0): Record<string, Rect> { const n = room.taken.length; o.put(room, him, take); room.taken.length = n; return at(); } };
};
/** A goal of 60 units and a message of 56, one under the other. */
const page = (): Over => { const d = deck(upright), { o } = d, { fresh } = o; let n = 0; o.fresh = (...a) => { d.goal.splice(0, 1, d.card(`goal ${++n}`, 60, 236)); d.notes.splice(0, 1, d.card(`message ${n}`, 56, 236)); fresh.apply(o, a); }; return o; }; // each time with new words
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
  test('a goal by itself waits three seconds for a free place rather than lie on a face, and what is said to him now only two; then it is told all the same', () => {
    const him = man(W / 2, 150, 440), all = { x0: 0, x1: W, y0: 0, y1: on.H }, wall: Rect = { ...all, what: 'filmed', head: all }, busy = new Room(); busy.take('speech', 30, 350, W - 30, 600);
    for (const [goal, seconds] of [[true, 3], [false, 2]] as const) for (const who of [him, wall]) {
      const d = deck(upright), room = who === him ? busy : new Room(), told = (): boolean => { d.anew(); return !!d.look(room, [who])['it']; }; (goal ? d.goal : d.notes).push(d.card('it', 60, 236)); assert.equal(told(), false); assert.equal(d.o.waits, 'all');
      let t = 0; while (t < 5 && !told()) { d.o.step(0.1, false); t += 0.1; } assert.ok(Math.abs(t - seconds) < 0.2, `${goal ? 'the goal' : 'the message'} came after ${t.toFixed(1)} s`);
    }
  });
});

const same = (a: Rect | undefined, b: Rect | undefined, what: string): void => { assert.ok(a && b, `${what}: it is not there: ${JSON.stringify([a, b])}`); assert.ok(Math.abs(a.x0 - b.x0) < 1 && Math.abs(a.y0 - b.y0) < 1, `${what}: from ${Math.round(a.x0)},${Math.round(a.y0)} to ${Math.round(b.x0)},${Math.round(b.y0)}`); };
/** Somebody close up: his head, and he himself round that. */
const face = (x: number, y: number, r: number): Rect => ({ what: 'filmed', x0: x - r * 2, x1: x + r * 2, y0: y - r, y1: y + r * 9, head: { x0: x - r, x1: x + r, y0: y - r, y1: y + r } });

describe('a card that is being read', () => {
  for (const [name, screen] of [['upright', upright], ['sideways', flat], ['below a 4:3 picture', old]] as const) {
    test(`${name}: stays where it is when the goal above it goes, when another one comes, and when that goes`, () => {
      const d = deck(screen); d.goal.push(d.card('Find three signs', 62)); d.notes.push(d.card('Orange cones mark them', 56)); d.anew(); const first = d.look(), tip = first['Orange cones mark them']; assert.equal(Object.keys(first).length, 2, JSON.stringify(first));
      d.goal.length = 0; d.anew(); same(tip, d.look()['Orange cones mark them'], 'the goal has gone');
      d.notes.push(d.card('Press C and shout', 50)); d.anew(); const two = d.look(), shout = two['Press C and shout']; same(tip, two['Orange cones mark them'], 'another one has come'); assert.ok(shout && !meets(shout, tip!), JSON.stringify(two));
      d.notes.shift(); d.anew(); same(shout, d.look()['Press C and shout'], 'the older one has gone'); d.goal.push(d.card('Find the one with the hat', 62)); d.anew(); const last = d.look(); same(shout, last['Press C and shout'], 'there is a new goal'); assert.ok(last['Find the one with the hat'], 'and it is not shown');
    });
  }
  test('makes room for a new one where there is none for both, and comes back when that has been read', () => {
    const d = deck(upright), room = new Room(); room.take('speech', 0, on.high + 260, W, on.low); d.goal.push(d.card('Find three signs', 100)); d.anew(); assert.ok(d.look(room)['Find three signs']);
    d.notes.push(d.card('Orange cones mark them', 90)); d.anew(); assert.deepEqual(Object.keys(d.look(room)), ['Orange cones mark them']); assert.equal(d.o.waits, 'goal'); d.notes.length = 0; d.anew(); assert.deepEqual(Object.keys(d.look(room)), ['Find three signs']);
  });
  test('gives way once to what has no other place: to the nearest one that is free, and not to the usual one, where a face has come meanwhile', () => {
    for (const x of [260, 330, 400, 520]) for (const y of [120, 170, 220]) { // he has walked in since it was put there
      const d = deck(flat), room = new Room(), him = face(x, y, 80), [head] = headsOf([him]); room.taken.push(...HANDS); room.take('own', 800, 40, 960, 140, true); d.notes.push(d.card('Press C and play the fool', 96, 240)); d.anew(); const at = d.look(room)['Press C and play the fool']!;
      room.take('second', at.x0 - 5, at.y0 + 40, at.x1, at.y1 + 5); const now = d.look(room, [him])['Press C and play the fool']; assert.ok(now, `${x}, ${y}: it is gone`); assert.ok(!meets(now, head!), `${x}, ${y}: it lies on his face, ${JSON.stringify([now, head])}`); assert.ok(!room.taken.some((r) => meets(r, now)), `${x}, ${y}: ${JSON.stringify(now)}`);
      room.taken.pop(); same(now, d.look(room, [him])['Press C and play the fool'], 'what had pushed it has gone'); room.take('second', now.x0, now.y0, now.x1, now.y1); assert.deepEqual(d.look(room, [him]), {}, 'the second time it waits until its place is free'); room.taken.pop(); same(now, d.look(room, [him])['Press C and play the fool'], 'and is there again');
    }
  });
  test('keeps out of where a button may pop up from the start, and of what else is only kept free: when that comes it need not move', () => {
    const him = face(W / 2, 260, 60), pop: Rect = { x0: 180, y0: 548, x1: 364, y1: 600 }, d = deck(upright), room = new Room(); room.take('eyes', 0, 298, W, 408, true); room.take('next', 24, 102, 235, 138, true); d.notes.push(d.card('Press C and play the fool', 86, 275)); d.o.fresh({ ...upright, pops: [pop] }, 1);
    const at = d.look(room, [him])['Press C and play the fool']!; for (const r of [pop, ...room.taken]) assert.ok(!meets(at, r), `${r.what ?? 'the button'}: ${JSON.stringify(at)}`); assert.ok(!meets(at, headsOf([him])[0]!));
    room.taken.push({ ...pop, what: 'thumb' }); room.take('gauge', 24, 102, 235, 138); same(at, d.look(room, [him])['Press C and play the fool'], 'the button is up');
  });
  test('stays through a cut, unless that puts a face under it: then it goes once', () => {
    const d = deck(upright), away = face(W - 40, 560, 30); d.notes.push(d.card('Press C and play the fool', 86, 200)); d.anew(); const at = d.look(new Room(), [], 1)['Press C and play the fool']!; same(at, d.look(new Room(), [away], 2)['Press C and play the fool'], 'nobody is under it');
    const him = face((at.x0 + at.x1) / 2, at.y0 + 40, 50), now = d.look(new Room(), [him], 3)['Press C and play the fool']!; assert.ok(!meets(now, headsOf([him])[0]!), JSON.stringify(now)); same(now, d.look(new Room(), [face((now.x0 + now.x1) / 2, now.y0 + 40, 50)], 4)['Press C and play the fool'], 'once is enough');
  });
  test('whatever happens, in five thousand pictures: it moves once at most while it is up, only for what lies on it, and onto a face only where there is nothing else. Nothing goes, or moves, because it is laid anew', () => {
    let seed = 7; const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647, among = (a: number, b: number): number => a + next() * (b - a); let moves = 0, faces = 0, read = 0;
    for (const screen of [upright, flat]) for (let life = 0; life < 25; life++) {
      const { W, H, left, right, high, low } = screen.on, d = deck(screen), room = new Room(), had = new Map<string, { at: Rect; moved: boolean }>(); let him: Rect[] = [], take = 0, n = 0; if (screen === flat) room.taken.push(...HANDS); const still = room.taken.length;
      for (let t = 0; t < 100; t++) {
        const what = next(); let cut = false;
        if (what < 0.12) d.goal.splice(0, 1, d.card(`goal ${n++}`, among(50, 100), among(150, 240))); else if (what < 0.2) d.goal.length = 0; else if (what < 0.36) d.notes.push(d.card(`tip ${n++}`, among(45, 100), among(150, 270))); else if (what < 0.5) d.notes.shift();
        else if (what < 0.62) { const w = among(80, 300), h = among(30, 90), x = among(left, right - w), y = among(high + 30, low - h); if (next() < 0.6) room.take('speech', x, y, x + w, y + h); else room.take('own', ...([x, y, x + w, y + h].map((v) => Math.round(v / 20) * 20) as [number, number, number, number]), true); } else if (what < 0.76) room.taken.splice(still, 1);
        else if (what < 0.86) { him = next() < 0.3 ? [] : [face(among(0.15, 0.85) * W, among(0.2, 0.7) * H, among(20, 75))]; cut = next() < 0.4; if (cut) take++; } else if (him[0]) { const [x, y] = [among(-30, 30), among(-12, 12)], go = (r: Rect): Rect => ({ ...r, x0: r.x0 + x, x1: r.x1 + x, y0: r.y0 + y, y1: r.y1 + y }); him = [{ ...go(him[0]), head: go(him[0].head!) }]; }
        if (d.notes.length > 3) d.notes.shift(); if (what < 0.5) d.anew(); d.o.step(0.2, !d.goal.length && !d.notes.length); const now = d.look(room, him, take), heads = headsOf(him), before = [...had], where = `${screen === flat ? 'sideways' : 'upright'}, life ${life}, picture ${t}`;
        for (const [text, r] of Object.entries(now)) {
          const inner = { x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x1 - 1, y1: r.y1 - 1 }; // the page rounds
          const old = had.get(text), gone = !!old && (Math.abs(old.at.x0 - r.x0) > 1 || Math.abs(old.at.y0 - r.y0) > 1); read++;
          if (gone) { moves++; assert.ok(!old.moved, `${where}: ${text} moves a second time`); const pushes = (q: Rect): boolean => !q.soft || q.what === 'own', on = room.taken.find((q) => pushes(q) && meets(q, old.at, 1)), under = before.some(([other, { at }]) => other !== text && now[other] && (room.taken.some((q) => pushes(q) && meets(q, at, 1)) || (cut && heads.some((h) => meets(h, at, 1))))); assert.ok(on || under || (cut && heads.some((h) => meets(h, old.at, 1))), `${where}: ${text} moves for nothing: ${JSON.stringify([old.at, r])}`); }
          const hard = room.taken.find((q) => !q.soft && meets(q, inner)); assert.equal(hard, undefined, `${where}: ${text} lies on ${JSON.stringify([hard, r])}`);
          if ((!old || gone) && heads.some((h) => meets(h, inner))) { // is there really nothing else? By trying all places in steps of six
            faces++; const x0 = left + 5, y0 = high + 100; for (let x = x0; x + r.x1 - r.x0 <= right; x += 6) for (let y = y0; y + r.y1 - r.y0 <= low - 20; y += 6) { const q = { x0: x, y0: y, x1: x + r.x1 - r.x0, y1: y + r.y1 - r.y0 }; assert.ok(room.inWay(q) || heads.some((h) => meets(h, q)), `${where}: ${text} lies on a face, ${JSON.stringify([r, heads])}, and ${JSON.stringify(q)} is free`); }
          }
          had.set(text, { at: r, moved: !!old?.moved || gone });
        }
        if (what >= 0.86) for (const [text] of before) assert.ok(now[text], `${where}: ${text} is gone, and nothing has happened`);
        for (const text of had.keys()) if (!now[text]) had.delete(text);
        if (next() < 0.3) { d.anew(); const again = d.look(room, him, take); for (const [text, r] of Object.entries(now)) same(r, again[text], `${where}: ${text}, laid anew though nothing has changed`); for (const [text, r] of Object.entries(again)) if (!now[text]) had.set(text, { at: r, moved: false }); }
      }
    }
    assert.ok(read > 3000 && moves > 20, `this shows nothing: ${read} cards, ${moves} moves, ${faces} on a face`);
  });
});
test('a question stands in the upper half when a face is below and none above, and otherwise where it always stood', () => {
  const at = (x: number, y: number): Rect => ({ what: 'head', x0: x * 640 - 40, x1: x * 640 + 40, y0: y * 480 - 50, y1: y * 480 + 50 }), up = (...all: Rect[]): boolean => facesBelow(all, 640, 480);
  assert.ok(up(at(0.5, 0.75)) && up(at(0.25, 0.7)) && up(at(0.5, 0.75), at(0.7, 0.8))); for (const all of [[], [at(0.5, 0.3)], [at(0.5, 0.75), at(0.3, 0.3)], [at(0.02, 0.8)], [at(0.5, 0.5)], [at(0.5, 1.1)]]) assert.ok(!up(...all), JSON.stringify(all));
});
