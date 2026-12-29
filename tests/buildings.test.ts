import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Random } from '../engine/src/core/random.ts';
import { HALF, Plan, type PlanRoom, readText } from '../engine/src/place/buildings/plan.ts';
import { nameRooms, openUp } from '../engine/src/place/buildings/rooms.ts';
import { around } from '../engine/src/place/buildings/shell.ts';
import { Space } from '../engine/src/place/buildings/space.ts';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const draw = (text: string, names = {}): Plan => { const list: PlanRoom[] = [], st: any[] = []; readText(text, 0, 1, names, list, st); nameRooms(list); return new Plan(list, st.map((s) => ({ ...s, level: 0, room: 0 })), [{ y: 0, height: 2.45 }]); };
const FLAT = 'LLLLLKKKK\nLLLLLKKKK\nLLLLLKKKK\nHHHHHHHWW\nBBBBHHHWW\nBBBBCCCCC\nBBBBCCCCC\nBBBBCCCCC';

describe('plans', () => {
  test('letters become rooms, and walls stand between them', () => {
    const p = draw(FLAT);
    assert.deepEqual(p.rooms.map((r) => r.name), ['living', 'kitchen', 'hallway', 'bathroom', 'bedroom', 'child']);
    assert.equal(p.at(0, -4, -3.5), 0); assert.equal(p.at(0, 40, 0), -1);
    const w = p.between(0, 1); assert.equal(w.length, 1); assert.equal(w[0].b - w[0].a, 3);
  });
  test('points exactly on the line of a wall further back belong to a room, too', () => {
    const p = draw('KKH\nKKH\nLLL\nLLL'); // the wall between kitchen and hallway ends at the living room
    for (let z = -0.05; z < 2; z += 0.1) for (const x of [-1.5, -0.5, 0.5]) assert.equal(p.at(0, x, z < 0 ? 0 : z), 2, `${x}, ${z}`);
    assert.equal(p.at(0, 0.5, -1), 1); assert.equal(p.at(0, 1.5, 1), -1);
  });
  test('wall faces stop short in inner corners and run past outer ones', () => {
    const p = draw('LLK\nLLK\nLL.'), w = p.walls.find((q) => q.axis === 'z' && q.low === 0 && q.high === 1)!;
    assert.equal(p.end(w, false, false, HALF), -HALF); // the living room's corner at the outside wall
    assert.equal(p.end(w, false, true, HALF), 0);      // its wall simply goes on
  });
  test('every room can be reached and has light, for many seeds', () => {
    for (let seed = 1; seed < 40; seed++) {
      const p = draw(FLAT); openUp(p, new Random(seed), { state: 'lived_in' });
      const have = p.connected(-1); p.rooms.forEach((r, i) => assert.ok(have.has(i), `seed ${seed}: ${r.name} is walled in`));
      assert.ok(p.walls.some((w) => w.openings.some((o) => o.kind === 'window' && (w.low === 0 || w.high === 0))), `seed ${seed}: no window in the living room`);
      for (const w of p.walls) for (const o of w.openings) { assert.ok(o.a >= w.a + HALF - 1e-6 && o.b <= w.b - HALF + 1e-6, 'an opening runs into a corner'); for (const q of w.openings) if (q !== o) assert.ok(o.b < q.a || o.a > q.b, 'two openings overlap'); }
    }
  });
  test('nothing opens onto a flight of stairs', () => {
    const p = draw('LLLHH\nLLL^H\nLLL^H\nLLL^H\nLLLHH'), hall = p.rooms.findIndex((r) => r.type === 'hallway');
    openUp(p, new Random(3), { state: 'lived_in' });
    for (const w of p.between(0, hall)) for (const o of w.openings) assert.ok(o.b <= -1.5 + 1e-6 || o.a >= 1.5 - 1e-6, `door at ${o.a}..${o.b}`);
  });
  test('mistakes say what to do', () => {
    assert.throws(() => draw('LLQ\nLLQ'), /letter "Q".*\n.*Fix: letters: L living/s);
    assert.throws(() => draw('LLb', { b: 'bedrom' }), /did you mean "bedroom"/);
    assert.throws(() => draw('LL^\nLLL\nLLL'), /too steep to climb.*\n.*at least 3 arrows/s);
    assert.throws(() => draw('  \n '), /the plan is empty/);
    assert.throws(() => openUp(draw(FLAT), new Random(1), { state: 'tidy', doors: [['living', 'child']] }), /do not touch.*rooms next to "living"/s);
    assert.throws(() => openUp(draw(FLAT), new Random(1), { state: 'tidy', doors: [['cellar', 'child']] }), /which is no room here/);
  });
  test('openings above each other are both cut out', () => {
    const area = around(0, 4, 0, 6, [{ a: 1, b: 2, y0: 1, y1: 2 }, { a: 0.5, b: 2.5, y0: 3, y1: 5 }]).reduce((s, [a, y0, b, y1]) => s + (b - a) * (y1 - y0), 0);
    assert.ok(Math.abs(area - (24 - 1 - 4)) < 1e-6, `${area}`);
  });
});

describe('furnishing', () => {
  test('furniture keeps out of doorways and never walls anybody in', () => {
    for (let seed = 1; seed < 25; seed++) {
      const p = draw(FLAT), r = new Random(seed); openUp(p, r, { state: 'lived_in' });
      const s = new Space(p, 0, r); let n = 0;
      for (const { wall, high } of p.around(0)) for (const o of wall.openings) if (o.kind !== 'window') { const m = (o.a + o.b) / 2, c = wall.c + (high ? HALF : -HALF); s.keepDoor(wall.axis === 'x' ? m : c, wall.axis === 'x' ? c : m, o.b - o.a, wall.axis, high ? 1 : -1, true); }
      for (let i = 0; i < 30; i++) { const spot = s.wall(r.range(0.4, 2), r.range(0.3, 0.9), 1, { want: 'corner' }); if (spot) n++; assert.ok(s.open(), `seed ${seed}: the doors are cut off from each other`); if (spot?.edge) for (const [a, b] of spot.edge.doors) assert.ok(spot.s + spot.w / 2 <= a || spot.s - spot.w / 2 >= b, 'something stands in a doorway'); }
      assert.ok(n >= 4, `only ${n} things fitted`); const at = s.stand(); assert.ok(s.fits(at.x, at.z, 180, 0.6, 0.6, true));
      for (const k of s.keys) { const found = s.route(k, at), way = found?.way; assert.ok(found?.there && way!.length < 9, `seed ${seed}: no way from the door to where one stands`); let q: { x: number; z: number } = k; for (const w of way!) { const n = Math.ceil(Math.hypot(w.x - q.x, w.z - q.z) / 0.05); for (let i = 3; i <= n; i++) assert.ok(s.fits(q.x + ((w.x - q.x) * i) / n, q.z + ((w.z - q.z) * i) / n, 180, 0.24, 0.24, true), `seed ${seed}: the way leads through furniture`); q = w; } }
    }
  });
});

describe('the furniture and material library', () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index', f), 'utf8')) as Record<string, any>, models = read('models.json'), materials = read('materials.json');
  test('every file is there, licensed, described and of a sensible size', () => {
    let bytes = 0;
    for (const [id, it] of Object.entries({ ...models, ...materials })) {
      for (const f of Object.values(it.files) as string[]) { const p = path.join(ROOT, 'library', f); assert.ok(fs.existsSync(p), `${id}: ${f} is missing`); bytes += fs.statSync(p).size; }
      assert.match(it.licence, /^(CC0-1\.0|CC-BY-4\.0)$/, id); assert.ok(it.author && it.source, `${id}: who made it?`); assert.match(id, /^(place(:\w+)+|[a-z][a-z0-9_]*)$/);
      if (it.kind === 'model') { const [w, h, d] = it.data.size; assert.ok(Math.max(w, h, d) > 0.02 && Math.max(w, h, d) < 62, `${id} is ${it.data.size} m`); assert.ok(it.about.length > 15, id); }
    }
    assert.ok(bytes < 34e6, `${(bytes / 1e6).toFixed(1)} MB`); assert.ok(Object.keys(models).length > 250 && Object.keys(materials).length > 90);
  });
  test('generators only ask for things that exist', () => {
    const all = new Set(fs.readdirSync(path.join(ROOT, 'library/index')).flatMap((f) => Object.keys(read(f))));
    for (const [id, it] of Object.entries(models)) if (it.kind === 'kit') { assert.ok(it.hidden); for (const n of it.needs) assert.ok(all.has(n), `${id} needs "${n}"`); }
  });
});

describe('getting about', { timeout: 1200000 }, () => {
  let s: any;
  before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/visits'), { gpu: process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, width: 320, height: 240 }); });
  after(async () => { await s?.close(); });
  for (const name of ['rowhouse', 'house', 'ranch', 'birthday', 'cabin', 'shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'rooms', 'mud1', 'mud2', 'row1', 'suburb1']) test(`the bot walks into every room of the ${name}, through a locked front door`, async () => {
    await s.page.evalWith({}, (n: string) => { (globalThis as any).visit = n; }, name);
    await s.call('begin', true, 1);
    let st: any;
    for (let i = 0; i < 60; i++) { st = await s.call('advance', 45, 0); if (st.over) break; }
    const log = st.journal.map((q: any) => q[1] as string).filter((q: string) => q.startsWith(name));
    assert.deepEqual(log.filter((q: string) => /NOT REACHED/.test(q)), []); assert.ok(log.length >= 8, `only ${log.length} places`); assert.equal(st.over?.won, true);
  });
});

describe('in the browser', { timeout: 1200000 }, () => {
  const soft = process.env.GC_GPU === 'swiftshader'; let s: any;
  before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/rooms'), { gpu: soft ? 'swiftshader' : undefined, width: 480, height: 360 }); });
  after(async () => { await s?.close(); });
  test('one can walk from room to room and up the stairs', async () => {
    await s.call('begin', true, 1); const st = await s.call('advance', 115, 0);
    assert.equal(st.over?.won, true, JSON.stringify(st.journal));
  });
  test('a way ends in front of a locked door and goes on when it is open', async () => {
    await s.call('begin', false, 1); await s.call('advance', 0.3, 0);
    const r = await s.page.eval(async () => {
      const x = (globalThis as any).gecam.session, g = x.run, h = x.state.row, V = g.player.position.constructor, d = h.door(), out: any = {}, side = d.rooms[0] === 'outside' ? 0 : 1, from = d.sides[side].clone().lerp(d.position, -2.2), inside = h.spots.living, side1 = (p: any) => Math.sign(p.clone().sub(d.position).dot(d.sides[side].clone().sub(d.position)));
      for (const q of h.doors) if (q.rooms.includes('outside')) { q.close(0.05); q.locked = true; q.strength = 2; }
      for (let i = 0; i < 10; i++) x.engine.step();
      from.y = g.world.ground(from.x, from.z, from.y + 0.5).y;
      const shut = g.world.path(from, inside); out.end = shut.at(-1).distanceTo(d.position); out.through = shut.slice(0, -1).some((p: any) => side1(p) < 0);
      for (const q of h.doors) if (q.rooms.includes('outside')) q.strength = 0; out.hard = g.world.path(from, inside).at(-1).distanceTo(inside); // cannot be forced: still only up to it
      d.strength = 2; out.kicks = d.kick() ? 1 : d.kick() ? 2 : 3; for (let i = 0; i < 60; i++) x.engine.step();
      const open = g.world.path(from, inside); out.there = open.at(-1).distanceTo(inside); void V; return out;
    });
    assert.ok(r.end < 0.1, `ends ${r.end} m from the door`); assert.equal(r.through, false); assert.ok(r.hard > 1); assert.equal(r.kicks, 2); assert.ok(r.there < 0.2, `${r.there}`);
  });
  test('doors lock, burst, close and let light through', async () => {
    await s.call('begin', false, 1); await s.call('advance', 0.5, 0);
    const r = await s.page.eval(async () => {
      const x = (globalThis as any).gecam.session, g = x.run, d = x.state.row.door(), steps = (n: number) => { for (let i = 0; i < n; i++) x.engine.step(); }, out: any = { rooms: d.rooms };
      d.close(0.1); steps(20); out.shut = d.angle; out.blind = g.world.sees(d.sides[0].clone().setY(d.position.y + 1.2), d.sides[1].clone().setY(d.position.y + 1.2));
      d.locked = true; d.strength = 2; d.open(); steps(60); out.locked = d.angle; out.first = d.kick(); out.second = d.kick(); steps(60); out.burst = d.angle; out.through = g.world.sees(d.sides[0].clone().setY(d.position.y + 1.2), d.sides[1].clone().setY(d.position.y + 1.2));
      const room = x.state.row.rooms.living; room.light(true); out.on = room.lamps.some((l: any) => l.on); room.light(false); out.off = room.lamps.every((l: any) => !l.on); out.where = x.state.row.roomAt(x.state.row.spots.kitchen);
      return out;
    });
    assert.ok(r.rooms.includes('outside')); assert.equal(r.shut, 0); assert.equal(r.blind, false); assert.equal(r.locked, 0); assert.equal(r.first, false); assert.equal(r.second, true); assert.ok(r.burst > 60, `${r.burst}`); assert.equal(r.through, true); assert.equal(r.on, true); assert.equal(r.off, true); assert.equal(r.where, 'kitchen');
  });
});

describe('homes by the dozen', { timeout: 1200000 }, () => {
  let s: any; const on = <T>(fn: (b: any, g: any, a: any) => T, a: unknown = null): Promise<T> => s.page.eval(`((f, a) => f(gecam.session.state, gecam.session.run, a))(${fn}, ${JSON.stringify(a)})`), run = async (seed: number) => { await s.call('begin', false, seed); await s.call('advance', 0.3, 0.3); await s.page.send('HeapProfiler.collectGarbage'); }; // a few pictures, too: only then does the renderer let go of the last run. Nobody else collects what dozens of houses leave behind: it had grown beyond 5 GB
  before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu: process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, width: 320, height: 240 }); });
  after(async () => { await s?.close(); });
  const PLAIN = { street: false, garden: false, cars: 0 }, KINDS: [string, object][] = [['rowhouse', { street: false, cars: 0 }], ['house', PLAIN], ['cabin', {}], ['rooms', {}], ['shop', {}], ['diner', {}], ['office', {}], ['warehouse', {}], ['gardenCentre', {}]];
  test('a word means one house, whatever the run and whatever was drawn before', async () => {
    const all = (kinds: [string, object][], seed: unknown) => on((b, g, { kinds, seed }) => { for (let i = 0; i < g.time * 300 + 7; i++) g.rng.next(); return kinds.map(([k, o]: any) => b.print(b.make(k, seed === null ? o : { ...o, seed }))); }, { kinds, seed });
    await run(1); const a = await all(KINDS, 'maple street'), c = await all(KINDS, 'oak street'), n = await all(KINDS.slice(0, 2), 7); await run(4242); await on((_b, g) => { for (let i = 0; i < 911; i++) g.rng.next(); }); const b = await all(KINDS, 'maple street'), m = await all(KINDS.slice(0, 2), 7);
    KINDS.forEach(([k], i) => { assert.equal(a[i], b[i], `${k}: 'maple street' is two different places`); assert.notEqual(a[i], c[i], `${k}: every word gives the same place`); }); assert.deepEqual(n, m);
  });
  test('taken away with world.remove a house is gone: its doors and switches, its lawns and evenings, ways through it, and what it had on the card', async () => {
    await run(8); const r = await on((b, g, kinds) => {
      const look = () => { b.steps(2); return { all: b.sys.all.length, uses: g.player.usables.length, sods: b.sys.sods.length, dusk: b.sys.dusk.length }; }; b.clear(); const none = look(), out: any[] = [];
      for (const [k, o] of kinds as any) { const h = b.make(k, { ...o, seed: 'gone' }), here = look(), shapes: any[] = []; let told = 0; h.object.traverse((m: any) => { if (m.isMesh && !m.geometry.userData.keep && !shapes.includes(m.geometry)) { shapes.push(m.geometry); m.geometry.addEventListener('dispose', () => { told++; }); } }); let kept = 0; h.object.traverse((m: any) => { if (m.isMesh && m.geometry.userData.keep) m.geometry.addEventListener('dispose', () => { kept++; }); });
        const c = Object.values(h.rooms)[0] as any, at = c.at.clone(), before = g.world.path(at.clone().setX(at.x - 30), at).length; b.clear(); out.push({ k, here, gone: look(), shapes: shapes.length, told, kept, before, way: g.world.path(at.clone().setX(at.x - 30), at.clone().setX(at.x + 30)).length }); } return { none, out }; }, KINDS.map(([k, o]) => [k, k === 'house' ? { cars: 0 } : o]));
    for (const q of r.out) { assert.ok(q.here.all === 1 && q.here.uses > r.none.uses, `${q.k}: ${JSON.stringify(q.here)}`); assert.deepEqual(q.gone, r.none, q.k); assert.ok(q.shapes > 5 && q.told === q.shapes, `${q.k}: ${q.told} of ${q.shapes} shapes given back`); assert.equal(q.kept, 0, `${q.k}: shapes of the library stay`); }
    assert.ok(r.out.some((q: any) => q.here.sods > 0) && r.out.some((q: any) => q.here.dusk > 0));
    if (process.env.GC_GPU === 'swiftshader') return; // the pictures that the rest needs are too much for the software renderer: it ends, and with it everything behind this test
    // Nor do they pile up in the page, 30 MB with every house: ten seconds later, when the next one has been drawn, they are forgotten. A wheel may remember what it stood on last.
    await on(() => { (globalThis as any).were = []; }); for (let i = 0; i < 5; i++) { await on((b, _g, i) => { (globalThis as any).were.push(new WeakRef(b.make('cabin', { seed: `gone ${i}` }).object)); }, i); await s.call('advance', 0.3, 0.3); } await s.call('advance', 11, 0.5); await on(() => { (globalThis as any).gecam.session.engine.sight = null; }); /* what cameras remember is for tests/rays.test.ts */ for (let i = 0; i < 3; i++) await s.page.send('HeapProfiler.collectGarbage');
    const held = await on(() => (globalThis as any).were.map((w: any) => !!w.deref())); assert.equal(held[4], true); assert.ok(held.filter((x: boolean) => x).length <= 2, `still in the page: ${held}`);
  });
  test('one that is made in slices, with places inside it, after another has been taken away', async () => {
    await run(9); const r = await on(async (b, g) => {
      const e = (globalThis as any).gecam.session.engine, first = b.make('cabin', { seed: 'one' }), before = g.place.standing.length; b.clear(); const none = g.place.standing.length, work = (function* () { const c = g.place.cabin({ at: [0, 0], seed: 'two' }); yield; const s = g.place.shop({ at: [80, 0], seed: 'three' }); yield; return [c, s]; })();
      const [c, s] = await e.piecemeal(() => work.next()), all = g.place.standing; const out = { before, none, doors: [c.doors.length, s.doors.length], known: [first, c, s].map((x) => all.includes(x)) }; for (const x of [c, s]) g.world.remove(x.object); return { ...out, left: g.place.standing.length }; });
    assert.ok(r.before > 1, 'a cabin has places inside it'); assert.deepEqual([r.none, r.known, r.left], [0, [false, true, true], 0]); assert.ok(r.doors.every((n: number) => n > 1), `${r.doors} doors`);
  });
  test('without a seed the house follows the run', async () => { const one = async (seed: number) => { await run(seed); return on((b) => b.things(b.make('rowhouse', { street: false, cars: 0 }))); }; const a = await one(1), b = await one(2), c = await one(1); assert.notDeepEqual(a, b); assert.deepEqual(a, c); });
  test('houses in a street are fixed if the street is, and one house is furnished alike by day and by night', async () => {
    const street = (seed: string | null) => on((b, _g, seed) => { const t = b.make('street', { kind: 'rowhouses', length: 60, enter: 2, life: 0, cars: 0, ...(seed ? { seed } : {}) }); return Object.values(t.houses).map((h) => b.things(h)); }, seed);
    await run(1); const a = await street('maple street'), x = await street(null); await run(77); const b = await street('maple street'), y = await street(null); assert.deepEqual(a, b); assert.notDeepEqual(a[0], a[1]); assert.notDeepEqual(x, y);
    const hour = (t: string) => on((b, g, t) => { g.sky.time = t; b.steps(2); return ['rowhouse', 'house'].map((k) => b.things(b.make(k, { street: false, garden: false, cars: 0, seed: 'maple street' }.garden === false && k === 'rowhouse' ? { street: false, cars: 0, seed: 'maple street' } : { street: false, garden: false, cars: 0, seed: 'maple street' }))); }, t);
    assert.deepEqual(await hour('1994-05-20 13:00'), await hour('1994-05-20 23:30'));
  });
  // Each kind in each state twice, and three times where there is a graphics card: without one ten houses take a minute. How many it is does not hang on how fast they go.
  const MANY = process.env.GC_GPU === 'swiftshader' ? 40 : 60;
  test(`${MANY} houses: every door and flight can be walked, every room, closet and hiding place reached, halls are wide enough for two`, async () => {
    const STATES = ['lived_in', 'squalid', 'abandoned', 'tidy', 'christmas'], list = Array.from({ length: MANY }, (_, i) => [['rowhouse', { street: false, cars: 0 }], ['house', { ...PLAIN, kind: 'colonial' }], ['house', { ...PLAIN, kind: 'ranch' }], ['cabin', {}]][i % 4].map((q: any) => (typeof q === 'string' ? q : { ...q, seed: `seed ${i}`, state: STATES[(i >> 2) % 5], clutter: [undefined, 1, 0.3][i % 3] })));
    for (let i = 0; i < MANY; i += 10) { await run(i + 1); const bad = await on((b, _g, list) => list.flatMap(([k, o]: any) => { const h = b.make(k, o); return [...b.faults(h), ...(h.closets.length < 2 ? ['no closets'] : [])].map((q) => `${k} ${o.kind ?? ''} "${o.seed}" ${o.state}: ${q}`); }), list.slice(i, i + 10)); assert.deepEqual(bad, []); }
  });
  test('nobody is seen through a shut door, whatever kind it is', async () => {
    await run(3); const r = await on((b, _g, kinds) => { let doors = 0; const bad = kinds.flatMap(([k, o]: any) => { const h = b.make(k, { ...o, seed: 'doors' }); doors += h.doors.length; return b.leaks(h, 40, 12).map((q: string) => `${k} ${q}`); }); return { doors, bad }; }, KINDS);
    assert.ok(r.doors > 45, `${r.doors} doors`); assert.deepEqual(r.bad, []);
  });
  test('whoever looks steeply down, in a doorway too, is shown every room that is in the picture', async () => {
    await run(4); const bad = await on((b, _g, list) => list.flatMap(([k, o]: any) => b.dark(b.make(k, o), 4).map((q: string) => `${k} "${o.seed}" ${q}`)), Array.from({ length: 3 }, (_, i) => [['rowhouse', { street: false, cars: 0, seed: `floor ${i}` }], ['house', { ...PLAIN, kind: 'colonial', seed: `floor ${i}` }]]).flat()); assert.deepEqual(bad, []);
  });
  test('no picture hangs twice in one room', async () => {
    await run(4); const r = await on((b, _g, list) => list.map(([k, o]: any) => b.pictures(k, o)), Array.from({ length: 12 }, (_, i) => [i % 2 ? 'house' : 'rowhouse', { ...(i % 2 ? PLAIN : { street: false, cars: 0 }), clutter: 1, seed: `wall ${i}` }])); assert.ok(r.reduce((n: number, q: any) => n + q.all, 0) > 60, JSON.stringify(r.map((q: any) => q.all))); assert.deepEqual(r.flatMap((q: any) => q.twice), []);
  });
  test('on the stairs nobody looks out of the house between the storeys', async () => {
    await run(4); const bad = await on((b, _g, list) => list.flatMap(([k, o]: any) => b.gaps(b.make(k, o)).map((q: string) => `${k} "${o.seed}": ${q}`)), Array.from({ length: 5 }, (_, i) => [['rowhouse', { street: false, cars: 0, state: 'squalid', seed: `flight ${i}` }], ['house', { ...PLAIN, kind: 'colonial', seed: `flight ${i}` }]]).flat()); assert.deepEqual(bad, []);
  });
  test('closets open, hold somebody, and a way leads there', async () => {
    await run(5); const r = await on((b, g) => { const h = b.make('rowhouse', { street: false, cars: 0, seed: 'closet' }), c = h.closets[0], from = h.rooms[c.room].at, end = () => { const w = g.world.path(from, c.at); return w[w.length - 1].distanceTo(c.at); }, out: any = { kinds: [...new Set(h.hides.map((q: any) => q.kind))], room: h.roomAt(c.at), listed: Object.keys(h.rooms).join(' ') }; b.shut(h); c.door.locked = true; out.locked = end(); c.door.locked = false; c.door.open(0.05); b.steps(12); out.open = end(); out.seen = g.world.sees(b.up(c.door.position.clone().lerp(c.at, -1.5), 1.6), b.up(c.at, 1.3)); out.front = Math.abs(((c.facing - g.world.heading(c.door.position, c.at) + 540) % 360) - 180); return out; });
    assert.ok(r.kinds.includes('closet')); assert.equal(r.room, 'bedroom'); assert.doesNotMatch(r.listed, /closet/); assert.ok(r.locked > 0.3, `${r.locked}`); assert.ok(r.open < 0.2, `${r.open}`); assert.equal(r.seen, true); assert.ok(r.front < 1);
  });
});

describe('a town to fight in', { timeout: 600000 }, () => {
  let s: any;
  before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/town'), { gpu: process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, width: 320, height: 240 }); await s.call('begin', false, 1); await s.call('advance', 0.3, 0); });
  after(async () => { await s?.close(); });
  test('has houses to enter, windows to shoot from, cover and lanes', async () => {
    const r = await s.page.eval(() => {
      const x = (globalThis as any).gecam.session, g = x.run, t = x.state.t, out: any = { houses: Object.keys(t.houses), lanes: t.lanes.length, cover: t.cover.length, kinds: [...new Set(t.cover.map((c: any) => c.behind))] }, eye = (p: any, h: number) => p.clone().setY(p.y + h);
      out.sees = Object.values(t.houses).map((h: any) => h.windows.filter((w: any) => w.open && Array.from({ length: 51 }, (_, i) => t.path[0].clone().lerp(t.path[8], i / 50)).some((p: any) => g.world.sees(eye(w.at, 1.5), eye(p, 1.2)))).length);
      const ahead = (c: any, d: number) => { const a = (c.facing * Math.PI) / 180, p = c.at.clone(); p.x += Math.sin(a) * d; p.z -= Math.cos(a) * d; return p; };
      out.hides = t.cover.filter((c: any) => c.behind !== 'corner').filter((c: any) => !g.world.sees(eye(c.at, 0.4), eye(ahead(c, 7), 0.4))).length; out.low = t.cover.filter((c: any) => c.behind !== 'corner').length;
      out.free = t.cover.filter((c: any) => { const b = { position: eye(c.at, 0.03), velocity: c.at.clone().set(0, 0, 0), radius: 0.25, height: 1.7 }; g.world.walk(b, 1 / 60); return Math.hypot(b.position.x - c.at.x, b.position.z - c.at.z) < 0.1; }).length;
      out.walk = t.lanes.map((l: any) => { const w = g.world.path(l[1], l[7]); return w.length ? w[w.length - 1].distanceTo(l[7]) : 99; }); out.roofs = Object.values(t.houses).map((h: any) => h.spots.roof.y - h.spots.living.y);
      out.views = Object.values(t.houses).every((h: any) => Object.keys(h.spots).every((k) => Number.isFinite(h.views[k]))); return out;
    });
    assert.deepEqual(r.houses, ['house1', 'house2', 'house3']); assert.equal(r.lanes, 3); assert.ok(r.cover >= 12, `${r.cover} places to hide`); assert.ok(r.kinds.length >= 3, r.kinds.join());
    for (const n of r.sees) assert.ok(n >= 2, `only ${n} windows look onto the street`);
    assert.ok(r.hides >= r.low * 0.85, `${r.hides} of ${r.low} hide somebody who kneels`); assert.ok(r.free >= r.cover * 0.85, `one can stand at ${r.free} of ${r.cover}`);
    for (const d of r.walk) assert.ok(d < 1.5, `a lane is blocked: ${d.toFixed(1)} m short`); for (const y of r.roofs) assert.ok(y > 2.8 && y < 3.3); assert.equal(r.views, true);
  });
  test('says what is wrong with a street that cannot be built', async () => {
    const say = (o: object) => s.page.evalWith({}, (q: any) => { try { (globalThis as any).gecam.session.run.place.street(q); return 'built'; } catch (e) { return (e as Error).message; } }, o);
    assert.match(await say({ kind: 'tokyo', enter: 1 }), /fronts only/); assert.match(await say({ kind: 'suburb', length: 40, enter: 6 }), /no room for 6/); assert.match(await say({ kind: 'main', crossroads: true }), /crossroads: true goes with kind: 'desert'/);
  });
});
