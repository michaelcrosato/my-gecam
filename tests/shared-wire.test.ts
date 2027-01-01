// The shared world, piece by piece: how its numbers travel, what is told of a game's state, and how things that are only told of when they change are shown. Whole rounds: shared.test.ts.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { apart, changes, Learn, Look, type Names, parts } from '../engine/src/hub/mirror.ts';
import { Delay, Track, type TrackShape } from '../engine/src/hub/track.ts';
import { get, head, headed, In, KINDS, LAYOUT, type Layout, lettersOf, Out, put, since } from '../engine/src/hub/wire.ts';
import { Mover } from '../engine/src/hub/world.ts';
import { rngOf } from './hub-lab.ts';

const over = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('numbers as letters', () => {
  test('bits come back as they were written, in any width, and JSON adds nothing to them', () => {
    const rnd = rngOf(5), all: [number, number][] = []; const o = new Out(); for (let i = 0; i < 4000; i++) { const bits = 1 + Math.floor(rnd() * 40), v = Math.floor(rnd() * 2 ** bits); all.push([v, bits]); o.u(v, bits); }
    const t = o.text, r = new In(t); assert.equal(JSON.stringify(t).length, t.length + 2); for (const [v, bits] of all) assert.equal(r.u(bits), v); assert.equal(r.broken, false); assert.equal(t.length, Math.ceil(all.reduce((n, [, b]) => n + b, 0) / 6));
  });
  test('what does not fit stops at the end of the scale, what is no number is nothing, and a message that was cut off says so', () => {
    const r = new In(new Out().u(99, 4).u(-5, 4).u(NaN, 6).s(1e9, 0.5, 8).s(-1e9, 0.5, 8).u(1, 4).text); assert.deepEqual([r.u(4), r.u(4), r.u(6), r.s(0.5, 8), r.s(0.5, 8)], [15, 0, 0, 63.5, -64]); r.u(4); assert.equal(r.broken, false); r.u(12); assert.equal(r.broken, true); const x = new In('A€A'); x.u(18); assert.equal(x.broken, true);
  });
  test('an attitude is right to a fifth of a degree, a heading goes round, and a count is found again from its last digits', () => {
    const rnd = rngOf(9), l: Layout = [['q', 11], ['a', 12], ['c', 6]]; let worst = 0;
    for (let i = 0; i < 2000; i++) { const q = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], n = Math.hypot(...q), u = q.map((x) => x / n), h = (rnd() - 0.5) * 2000, [a, b, c, d, back, k] = get(new In(put(new Out(), l, [...u, h, i]).text), l) as number[]; worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(a! * u[0]! + b! * u[1]! + c! * u[2]! + d! * u[3]!))) * 57.3); assert.ok(Math.abs((((back! - h) % 360) + 540) % 360 - 180) < 0.05); assert.equal(since(i - 20, k!, 6), i); assert.equal(since(i + 20, k!, 6), i); }
    assert.ok(worst < 0.2, `${worst.toFixed(2)} degrees`);
  });
  test('records: a kind, a number of any size, a list; and twenty-five cars or thirty-nine people fit into one packet', () => {
    const lists: { [K in keyof typeof LAYOUT]: number[] } = { player: [12.345, 1.002, -8000.5, 3.2, -9.8, 0.1, 271.3, -44.75, -0.4, 13, 71, 3, 1.55, 127], person: [-250.004, 2.5, 90.12, 1.2, 0, -0.6, 359.9, 12, -33, 1, 21, 90], car: [5150.123, 12.001, -3300.4, 60.02, -1.2, 33, 0.1, 0.7, 0.1, 0.7, 0.3, -0.9, 0.03, -12.5, 1, 0.4, 7150, -1, 1028, 9], plane: [-15150.123, 2012.001, 23300.4, 260.1, -120.5, 33, 0.1, 0.7, 0.1, 0.7, 0.3, -0.9, 0.04, -42, 1, 0.4, 5000, -11, 1239, 9], door: [97.25], thing: [1.234, 0.5, -99.998, 0, 0.6, 0, 0.8, 1] };
    for (const [name, list] of Object.entries(lists)) { const l = LAYOUT[name as keyof typeof LAYOUT] as Layout, t = put(new Out(), l, list).text, back = get(new In(t), l); assert.equal(t.length, lettersOf(l), name); assert.equal(back.length, list.length, name); list.forEach((x, i) => { const q = name === 'car' || name === 'plane' ? i > 5 && i < 10 : name === 'thing' && i > 2 && i < 7; assert.ok(Math.abs(name === 'person' && i === 6 ? ((((back[i]! - x) % 360) + 540) % 360) - 180 : back[i]! - (q ? x / Math.hypot(...(name === 'thing' ? list.slice(3, 7) : list.slice(6, 10))) : name === 'player' && i === 10 ? x % 64 : x)) < (name === 'person' ? 0.8 : 0.51 * (i === 16 ? 50 : name === 'plane' ? 1 : 0.55)), `${name} ${i}: ${x} became ${back[i]}`); }); }
    const o = new Out(); for (const [i, n] of [[1, 7], [4, 254], [4, 255], [3, 200000]] as const) head(o, KINDS[i]!, n).raw('x'); const r = new In(o.text); for (const [i, n] of [[1, 7], [4, 254], [4, 255], [3, 200000]] as const) { assert.deepEqual(headed(r), { kind: KINDS[i], n }); assert.equal(r.raw(1), 'x'); } assert.ok(r.done && !r.broken);
    assert.ok(25 * (lettersOf(LAYOUT.car) + 2) < 1080 && 2 * (lettersOf(LAYOUT.player) + 2) + 39 * (lettersOf(LAYOUT.person) + 2) < 1080, `${lettersOf(LAYOUT.player)} ${lettersOf(LAYOUT.person)} ${lettersOf(LAYOUT.car)}`);
  });
});

describe("a game's state on the other copies", () => {
  /** Two copies of one state: things are known on both by the same word. */
  const pair = (make: (thing: (w: string) => object) => any) => { const side = () => { const things = new Map<string, object>(), thing = (w: string): object => { let t = things.get(w); if (!t) things.set(w, (t = new (class Thing {})())); return t; }, names: Names = { of: (o) => [...things].find(([, t]) => t === o)?.[0] ?? null, get: (w) => things.get(w) }; return { thing, names, s: make(thing) }; }, a = side(), b = side(), look = new Look(a.names), learn = new Learn(b.names); let was = look.take(a.s)!; return { a: a.s, b: b.s, A: a, B: b, look, tell(): string | null { const now = look.take(a.s)!, c = changes(was, now, look.from); was = now; if (c === undefined) return null; const t = JSON.stringify(c); for (const q of parts(c, 90)) learn.into(b.s, JSON.parse(JSON.stringify(q))); return t; } }; }; // in small pieces, as a large one goes
  test('only what has changed is told, and what the game holds in its functions stays the same thing', () => {
    const p = pair((t) => ({ stage: 'street', found: 0, nerve: [1, 1], cast: [{ p: t('p1'), out: false }, { p: t('p2'), out: false }], mark: null, at: new Vector3(1, 2, 3), run() { return 7; }, get twice() { return this.found * 2; } })), { nerve, cast, at } = p.b; assert.equal(p.tell(), null);
    p.a.found = 3; p.a.cast[1].out = true; p.a.mark = p.a.cast[1].p; p.a.at.set(4, 5, 6.00001); p.a.nerve[0] = 0.123456; const t = p.tell()!; assert.ok(t.length < 170, t); assert.deepEqual([p.b.found, p.b.twice, p.b.cast[1].out, p.b.cast[0].out, p.b.nerve[0], p.b.run()], [3, 6, true, false, 0.123, 7]);
    assert.ok(p.b.mark === p.B.thing('p2') && p.b.nerve === nerve && p.b.cast === cast && p.b.at === at); assert.deepEqual(at.toArray(), [4, 5, 6]); assert.equal(p.tell(), null, 'told twice'); p.a.mark = null; p.tell(); assert.equal(p.b.mark, null, 'what is gone is gone there as well');
  });
  test('lists grow and shrink, keys come and go, things change their place', () => {
    const p = pair((t) => ({ list: [1, 2, 3], by: { a: 1, b: 2 } as any, queue: [t('p1'), t('p2')], deep: { x: { y: [] as any[] } } })); p.a.list.push(4, 5); delete p.a.by.a; p.a.by.c = { d: [true, null] }; p.a.queue.shift(); p.a.deep.x.y.push({ n: 1 }); p.tell(); assert.deepEqual([p.b.list, p.b.by, p.b.deep], [[1, 2, 3, 4, 5], { b: 2, c: { d: [true, null] } }, { x: { y: [{ n: 1 }] } }]); assert.ok(p.b.queue.length === 1 && p.b.queue[0] === p.B.thing('p2'));
    p.a.list.length = 1; p.a.by.c = 5; p.a.queue = []; p.a.deep.x.y[0].n = Infinity; p.tell(); assert.deepEqual([p.b.list, p.b.by, p.b.queue, p.b.deep.x.y[0].n], [[1], { b: 2, c: 5 }, [], Infinity]);
  });
  test('a table that is sorted, a queue in which the first goes: the rows change their places and stay who they are, whoever holds one of them', () => {
    const p = pair(() => { const crews = ['Ladder 4', 'Engine 9', 'Rescue 1'].map((name) => ({ name, points: 0 })), jobs = ['Water main', 'Fire', 'Cat in a tree'].map((what) => ({ what })); return { crews, mine: crews[0]!, jobs, first: jobs[0]! }; }), [ladder, engine, rescue] = p.b.crews, [, fire] = p.b.jobs; apart(p.b, p.B.names, new Set()); assert.ok(p.b.crews[0] === ladder && p.b.mine !== ladder && p.b.first !== p.b.jobs[0], 'two names, two objects');
    p.a.crews[1].points = 5; p.a.crews.sort((x: any, y: any) => y.points - x.points); p.a.jobs.shift(); const t = p.tell()!; assert.ok(t.length < 90, t); assert.deepEqual(p.b.crews.map((c: any) => `${c.name} ${c.points}`), ['Engine 9 5', 'Ladder 4 0', 'Rescue 1 0']); assert.ok(p.b.crews[0] === engine && p.b.crews[1] === ladder && p.b.jobs[0] === fire && p.b.jobs.length === 2); assert.deepEqual([p.b.mine, p.b.first], [{ name: 'Ladder 4', points: 0 }, { what: 'Water main' }]);
    p.a.mine.points = 9; p.a.crews[2] = { name: 'Engine 1', points: 3 }; p.a.crews = p.a.crews.filter((c: any) => c.points !== 5); p.tell(); assert.deepEqual([p.b.crews, p.b.mine.points, rescue.name, engine.points], [[{ name: 'Ladder 4', points: 9 }, { name: 'Engine 1', points: 3 }], 9, 'Rescue 1', 5]); assert.ok(p.b.crews[0] === ladder); assert.equal(p.tell(), null);
    p.a.crews = p.a.crews.map((c: any) => ({ ...c })); assert.equal(p.tell(), null, 'written anew with the same words: nothing to say'); p.a.crews.push(p.a.crews[0]); p.tell(); assert.equal(p.b.crews[2].name, 'Ladder 4'); assert.equal(p.tell(), null, 'the same row twice is not told for ever');
  });
  test('whatever is done to a list, both copies have the same in it, and a row that stays in it stays itself', () => {
    const rnd = rngOf(11), pick = (n: number): number => Math.floor(rnd() * n), p = pair(() => ({ rows: Array.from({ length: 5 }, (_, i) => ({ id: i, n: 0, in: { x: i } })), by: new Map<string, any>() })), who = new Map<object, object>(); let id = 5; apart(p.b, p.B.names, new Set()); p.a.rows.forEach((r: any, i: number) => who.set(r, p.b.rows[i]));
    for (let k = 0; k < 600; k++) {
      const { a } = p, l = a.rows as any[]; for (let j = pick(4); j >= 0; j--) { const i = pick(l.length || 1); [() => { if (l[i]) l[i].n = pick(9); }, () => { if (l[i]) l[i].in.x = pick(9); }, () => l.sort((x, y) => x.n - y.n), () => l.reverse(), () => l.shift(), () => l.push({ id: id++, n: pick(9), in: { x: 1 } }), () => l.unshift({ id: id++, n: 1, in: { x: 2 } }), () => { if (l.length) l[i] = { id: id++, n: 2, in: { x: 3 } }; }, () => l.splice(i, 2), () => a.by.set(`k${pick(3)}`, { v: pick(5) }), () => a.by.delete(`k${pick(3)}`)][pick(11)]!(); }
      if (k % 9 === 4) a.rows = l.filter((r) => r.n !== 3); p.tell(); assert.deepEqual(JSON.parse(JSON.stringify([p.b.rows, [...p.b.by]])), JSON.parse(JSON.stringify([a.rows, [...a.by]])), `after ${k}`);
      const now = new Map<object, object>(); a.rows.forEach((r: any, i: number) => { const was = who.get(r); if (was) assert.ok(was === p.b.rows[i], `after ${k}: row ${r.id} is somebody else`); now.set(r, p.b.rows[i]); }); who.clear(); for (const [x, y] of now) who.set(x, y);
    }
  });
  test('a change that is too large for one message goes in pieces, none longer than it may be', () => {
    const p = pair(() => ({ birds: Array.from({ length: 300 }, (_, i) => ({ x: i, y: 0 })), n: 0 })); const was = p.look.take(p.a)!; p.a.birds.forEach((b: any, i: number) => { b.y = i * 1.234; }); p.a.birds.reverse(); p.a.n = 1; const c = changes(was, p.look.take(p.a)!, p.look.from)!, all = parts(c, 2000); assert.ok(all.length > 4 && all.every((q) => JSON.stringify(q).length <= 2000), `${all.map((q) => JSON.stringify(q).length)}`); const learn = new Learn(p.B.names); for (const q of all) learn.into(p.b, JSON.parse(JSON.stringify(q))); assert.deepEqual(p.b, JSON.parse(JSON.stringify(p.look.take(p.a))));
  });
  test('a place that the engine keeps, or one under two names, is not written to; what the game alone holds is', () => {
    const live = new Vector3(1, 0, 1), own = new Vector3(2, 0, 2), deep: any = { a: { at: live } }; deep.a.self = deep.a; const s: any = { target: live, at: own, again: own, deep, list: [live, own], far: new Map([['x', live]]), get twice() { return 2; } }; apart(s, { of: () => null }, new Set([live]));
    assert.ok(s.at === own && s.target !== live && s.again !== own && s.deep.a.at !== live && s.list[0] !== live && s.list[1] !== own && s.far.get('x') !== live && s.deep === deep && s.deep.a.self === s.deep.a); assert.deepEqual(s.target.toArray(), [1, 0, 1]); new Learn({ of: () => null, get: () => null }).into(s, { '~': { target: { '=': { $: 'v', v: [9, 9, 9] } }, at: { '=': { $: 'v', v: [8, 8, 8] } } } }); assert.deepEqual([live.x, own.x, s.target.x], [1, 8, 9]);
    const item = { hp: 10 }, t: any = { bag: new Set([item]), now: item, spots: new Set([live]) }; apart(t, { of: () => null }, new Set([live])); const [held] = t.bag as Set<any>, [spot] = t.spots as Set<any>; assert.ok(held !== t.now && spot !== live && spot.x === 1, 'what stands in a set as well'); const top = new Set<object>([live]); apart(top, { of: () => null }, new Set([live])); assert.ok(!top.has(live) && top.size === 1);
  });
  test('maps and sets, also by things; what cannot travel stays what it is there', () => {
    const p = pair((t) => (t('P2'), { carry: new Map<any, any>([[t('P1'), 'gnome']]), told: new Set(['keys']), odd: new Map([[Symbol('x'), 1]]), steps: [() => 1, { go: () => 2, n: 0 }], loop: null as any })), { carry, steps } = p.b, [first] = steps; p.a.carry.delete(p.A.thing('P1')); p.a.carry.set(p.A.thing('P2'), 'apples'); p.a.told.add('light'); p.a.steps[1].n = 4; p.a.loop = p.a; p.tell();
    assert.ok(p.b.carry === carry && carry.get(p.B.thing('P2')) === 'apples' && carry.size === 1); assert.deepEqual([...p.b.told], ['keys', 'light']); assert.ok(p.b.steps[0] === first && p.b.steps[1].go() === 2 && p.b.steps[1].n === 4); assert.equal(p.b.loop, null); assert.equal(p.b.odd.size, 1);
    const q = pair(() => ({ gates: new Map([['yard', { locked: true, n: 1, go: () => 3, at: { x: 1, y: 2 } }]]) }) as any), gate = q.b.gates.get('yard'); q.a.gates.set('yard', { n: 2, at: { x: 5 } }); q.tell(); assert.ok(q.b.gates.get('yard') === gate && gate.go() === 3); assert.deepEqual([gate.n, 'locked' in gate, gate.at], [2, false, { x: 5 }], 'another one with fewer fields');
  });
  test('a slot that somebody has emptied is empty everywhere, in a list, a map and a set; what does not travel stays as it is there, and takes nothing along that does', () => {
    class Own {} const p = pair((t) => ({ by: new Map<unknown, unknown>([[t('p1'), 'key'], [t('p2'), 'map']]), slots: ['key', 'map', 'reel'], found: new Set<unknown>(['a']), jobs: new Map<string, unknown>([['one', () => 1]]), own: new Map<unknown, number>([[new Own(), 1], ['gate', 1]]), ours: new Set<unknown>([new Own(), 'gate']) })), job = p.b.jobs.get('one'), built = (x: Iterable<unknown>): number => [...x].filter((k) => k instanceof Own).length; assert.equal(p.tell(), null);
    p.a.by.set(p.A.thing('p1'), undefined); p.a.by.set(p.A.thing('p2'), 'torch'); p.a.slots[0] = undefined; delete p.a.slots[1]; p.a.slots[4] = 'rope'; p.a.found.add(undefined).add('b'); p.a.jobs.set('two', 2).set('three', () => 3); p.a.own.set('gate', 2); p.a.ours.add('door'); p.tell(); const { by, slots, found, jobs, own, ours } = p.b;
    assert.deepEqual([[...by.values()], by.has(p.B.thing('p1')), slots, [...found]], [[undefined, 'torch'], true, [undefined, undefined, 'reel', undefined, 'rope'], ['a', undefined, 'b']]); assert.ok(jobs.get('one') === job); assert.deepEqual([jobs.get('two'), jobs.get('three')], [2, null]); assert.deepEqual([built(own.keys()), built(ours)], [1, 1], 'what a copy has built itself, and nobody can tell it of, is still there'); assert.equal(p.tell(), null, 'and it is told once');
  });
  test('a state that is itself a map, a set or a place; something plain where somebody of the engine stood; one set under two names', () => {
    const names: Names = { of: () => null, get: () => undefined }, look = new Look(names), learn = new Learn(names); for (const [was, now, is] of [[new Map(), new Map([['gate', true]]), (m: any) => m.get('gate')], [new Set(), new Set(['key']), (m: any) => m.has('key')], [new Vector3(), new Vector3(1, 2, 3), (m: any) => m.z === 3]] as [any, any, (m: any) => unknown][]) { learn.into(was, JSON.parse(JSON.stringify(changes(look.take(was), look.take(now)!)))); assert.ok(is(was) === true && !('$' in was)); }
    const p = pair((t) => ({ target: t('p1') as any, done: null as any, more: null as any })), him: any = p.B.thing('p1'); him.name = 'Ray'; p.a.target = { name: 'exit', health: 0 }; p.tell(); assert.ok(p.b.target !== him && him.name === 'Ray' && him.health === undefined, 'written onto the man himself'); assert.deepEqual(p.b.target, { name: 'exit', health: 0 });
    const both = new Set<string>(), q: any = { a: both, b: both }; apart(q, names, new Set()); learn.into(q, { '~': { a: { '=': { $: 's', v: ['found'] } } } }); assert.deepEqual([[...q.a], [...q.b]], [['found'], []]);
  });
  test('a state that holds half a world is looked through only so far, and says so; what the engine has made is left out', () => {
    const big = { rooms: Array.from({ length: 5000 }, (_, i) => ({ i })) }, names: Names = { of: () => null, get: () => undefined }, look = new Look(names, (o) => o === big); look.take({ big, n: 1 }); assert.ok(look.full && look.seen < 5); const all = new Look(names); all.take({ big }); assert.equal(all.full, false);
  });
  test("a message is somebody else's: it reaches no function and nothing but the state", () => {
    const p = pair(() => ({ go: () => 1, get fixed() { return 1; }, list: [1], n: 1 })), learn = new Learn(p.B.names), before = Object.prototype as any; for (const bad of [null, 5, 'x', [], { '~': { go: 5, fixed: 9, __proto__: { x: 1 }, constructor: 1 } }, over(JSON.parse('{"~":{"__proto__":{"~":{"polluted":1}}}}')), { '~': { list: { '#': 1e9, '~': { length: 1e9, 99999999: 1 } } } }, { '=': { $: 'v', v: 'x' } }, { '~': { n: { '=': { $: 'nobody' } } } }]) learn.into(p.b, bad);
    assert.equal(p.b.go(), 1); assert.equal(p.b.fixed, 1); assert.deepEqual(p.b.list, [1]); assert.equal(before.polluted, undefined); assert.equal(p.b.n, null);
  });
});

describe('what somebody else moves', () => {
  test('the elevator of his aircraft moves on the copy that decides as it does on the others, and the gear of his car is one or the other', () => {
    for (const kind of ['vehicle', 'plane'] as const) { const m = new Mover({} as any), at = (v: number): number[] => Array.from({ length: 20 }, (_, i) => (i === 17 ? v : i === 9 ? 1 : 0)); m.parks(kind); m.road.push(1, at(0)); m.road.push(1.1, at(1)); const mid = m.road.at(1.05)![17]!; assert.ok(kind === 'plane' ? Math.abs(mid - 0.5) < 1e-6 : mid === 0 || mid === 1, `${kind}: ${mid}`); }
  });
});

describe('what is told only when it changes', () => {
  const door: TrackShape = { pos: [], vel: [], rests: 0.12 };
  test('a door that has stood for a second sets off when it did there, and not a second earlier', () => { const k = new Track(door, new Delay()); k.push(1, [0]); k.push(2, [3]); assert.equal(k.at(1.9)![0], 0); assert.ok(Math.abs(k.at(2 - 1 / 60)![0]! - 1.5) < 1e-6); assert.equal(k.at(2.5)![0], 3); });
  test('somebody who walks is not held up by lost messages', () => { const walk: TrackShape = { pos: [0], vel: [1], rests: 0.12 }, k = new Track(walk, new Delay()); k.push(1, [0, 1.5]); k.push(1.3, [0.45, 1.5]); assert.ok(Math.abs(k.at(1.15)![0]! - 0.225) < 1e-6); const s = new Track(walk, new Delay()); s.push(1, [0, 0]); s.push(2, [0.05, 1.5]); assert.equal(s.at(1.9)![0], 0); });
  test('whoever turns while he runs is shown on his curve and does not cut the corner, and one who stops dead is not carried past the place', () => {
    const of = (bends: boolean): Track => new Track({ pos: [0, 1], vel: [2, 3], bends }, new Delay()), off = (k: Track): number => { const v = 6, w = Math.PI, r = v / w; for (let i = 0; i <= 15; i++) if (i % 4 !== 2) { const a = (w * i) / 30; k.push(i / 30, [r * Math.cos(a), r * Math.sin(a), -v * Math.sin(a), v * Math.cos(a)]); } let most = 0; for (let t = 0.1; t < 0.4; t += 0.004) { const [x, y] = k.at(t)! as [number, number]; most = Math.max(most, Math.abs(Math.hypot(x, y) - r)); } return most * 1000; }; // every fourth one is lost
    const curve = off(of(true)), line = off(of(false)); assert.ok(curve < 1 && line > 8, `${curve.toFixed(2)} mm on the curve, ${line.toFixed(2)} on the line`);
    const k = of(true); k.push(0, [0, 0, 6, 0]); k.push(1 / 30, [0.1, 0, 0, 0]); k.push(2 / 30, [0.1, 0, 0, 0]); let far = 0; for (let t = 0; t < 0.07; t += 0.002) far = Math.max(far, k.at(t)![0]!); assert.ok(far < 0.115, `${far}`);
  });
  test('an attitude never turns the long way round because its sign has changed', () => { const k = new Track({ pos: [], vel: [], quats: [0] }, new Delay()); k.push(0, [0.71, 0, 0, 0.704]); k.push(0.1, [-0.7, 0, 0, -0.714]); const [x, , , w] = k.at(0.05)! as [number, number, number, number]; assert.ok(Math.hypot(x, w) > 0.99); });
  test('all that comes from one sender is shown at one moment, a little behind nine messages in ten, and time never runs backwards', () => {
    const d = new Delay(), rnd = rngOf(4); let last = -1; for (let i = 0; i < 600; i++) { const t = i / 30; d.heard(t, t + 0.1 + rnd() * 0.1 + (i > 300 ? 0.1 : 0)); const a = t + 0.2 - d.back(t + 0.2); assert.ok(a > last, 'time stood still or ran back'); last = a; } assert.ok(d.lag > 0.28 && d.lag < 0.31, `${d.lag}`); assert.ok(Math.abs(d.back(20.2) - d.lag - 0.05) < 0.01);
  });
});
