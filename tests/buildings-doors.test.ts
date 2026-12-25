// Doors, ways, electricity, hiding places and trees of g.place buildings, in the browser, with a real player who has nothing but his buttons.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Random } from '../engine/src/core/random.ts';
import { Beds } from '../engine/src/sound/beds.ts';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;
const HOMES = ['rowhouse', 'house', 'ranch', 'cabin', 'ruin', 'flat'];
/** Without a graphics card, on a small machine, everything takes ten times as long: a sample there, the whole of it here. */
const soft = !!gpu, SEEDS = soft ? 3 : 12, LIMIT = soft ? 2400000 : 1200000;

describe('on foot', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/doors'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Plays tests/games/doors to its end: how many ways he went, and where he was held up. */
  const go = async (o: object): Promise<{ ways: number; bad: string[] }> => {
    await s.page.evalWith({}, (q: object) => { (globalThis as any).doors = q; }, o); await s.call('begin', true, 1); await s.page.send('HeapProfiler.collectGarbage'); let st: any; for (let i = 0; i < 100; i++) { st = await s.call('advance', 60, 0); if (st.over) break; }
    const log = st.journal.map((q: any) => q[1] as string), n = +(/: (\d+) ways/.exec(log.find((q: string) => / ways (round|through) \d+ doors/.test(q)) ?? '')?.[1] ?? 0); return { ways: n, bad: log.filter((q: string) => /HANGS|LATE|NO WAY/.test(q)).map((q: string) => `${JSON.stringify(o)} ${q}`) };
  };
  test('past, in and out of every shop from many sides, with the doors open, shut and locked, seen by himself or by whoever films him', async () => {
    const all: string[] = []; let n = 0; const modes = [{ state: 'as built' }, { state: 'shut', filmed: true }, { state: 'open', run: true }, { state: 'locked', filmed: true, run: true }];
    for (const name of ['shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'shop_in_a_street', 'diner_in_a_street', 'office_in_a_street']) for (const m of soft ? modes.slice(1, 2) : modes) { const r = await go({ of: name, every: 9, ...m }); n += r.ways; all.push(...r.bad); }
    assert.deepEqual(all, []); assert.ok(n > (soft ? 150 : 700), `${n} ways`);
  });
  test('somebody who has walked round him with the camera again and again does not make him turn on the spot', async () => { for (const turned of [3, -3]) { const r = await go({ of: 'shop', state: 'shut', filmed: true, every: 40, turned }); assert.deepEqual(r.bad, []); assert.ok(r.ways > 5); } });
  // A valid way is not enough: his body has to get through, past furniture and leaves that stand ajar, whatever lies about.
  for (const name of HOMES) test(`through every door of the ${name}, between all doors of a room and from room to room, clutter 0.8 and 1`, async () => {
    const all: string[] = []; let n = 0; for (let k = 0; k < SEEDS; k++) { const r = await go({ of: name, all: true, clutter: k % 2 ? 1 : 0.8, seed: `walk ${k}` }); n += r.ways; all.push(...r.bad); } assert.deepEqual(all, []); assert.ok(n > (500 * SEEDS) / 12, `${n} ways`);
  });
});

describe('what a building is asked', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/doors'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Builds it, and asks: `b` the building, `g` the game, `steps(n)`. */
  const ask = async <T>(o: object, fn: (b: any, g: any, steps: (n: number) => void, a: any) => T, a: unknown = null): Promise<T> => {
    await s.page.evalWith({}, (q: object) => { (globalThis as any).doors = q; }, { idle: true, ...o }); await s.call('begin', false, 1); await s.call('advance', 0.2, 0);
    return s.page.eval(`((f, a) => { const x = gecam.session, steps = (n) => { for (let i = 0; i < n; i++) x.step(); }; x.stop?.(); return f(x.state.b, x.run, steps, a); })(${fn}, ${JSON.stringify(a)})`);
  };
  test('locking a door that stands open shuts it first, and a burst one is whole again', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, _g, steps) => {
      const d = b.door('landing', 'bathroom'), out: any = {}; d.locked = false; d.open(0.1); steps(20); out.open = Math.round(d.angle); d.locked = true; out.at = d.locked; steps(6); out.moving = d.moving; steps(60); out.shut = d.angle; d.open(); steps(60); out.stays = d.angle;
      d.strength = 2; out.kicks = [d.kick(), d.kick()]; steps(90); out.burst = d.broken && d.angle > 60; d.locked = true; steps(60); out.mended = [d.broken, d.locked, d.angle, d.strength]; return out;
    });
    assert.ok(r.open > 70, `${r.open}`); assert.equal(r.at, true); assert.equal(r.moving, true); assert.equal(r.shut, 0); assert.equal(r.stays, 0); assert.deepEqual(r.kicks, [false, true]); assert.equal(r.burst, true); assert.deepEqual(r.mended, [false, true, 0, 2]);
  });
  test("strength 'never': no kick opens it, it says that it is locked, and nonsense is refused", async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const d = b.door('kitchen', 'outside'), k = d.rooms[0] === 'outside' ? 1 : 0, out: any = {}; d.strength = 'never'; d.locked = true; out.reads = d.strength; out.kicks = Array.from({ length: 12 }, () => d.kick()).some(Boolean); g.player.warp(d.sides[k], g.world.heading(d.position, d.sides[k])); steps(20); out.angle = d.angle; out.hand = g.player.atHand;
      d.strength = 2; steps(6); out.weak = g.player.atHand; try { d.strength = 'hard'; } catch (e) { out.error = (e as Error).message; } return out;
    });
    assert.equal(r.reads, 0); assert.equal(r.kicks, false); assert.equal(r.angle, 0); assert.equal(r.hand, 'Locked'); assert.equal(r.weak, 'Kick the door in'); assert.match(r.error, /"hard" is no strength[\s\S]*'never'/);
  });
  test('who walks up to a shut door stops an arm\'s length before it, so that the lens sees more than paint; an open one he walks through', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const d = b.doors.find((q: any) => q.rooms.includes('outside')), out: any = {}, side = d.sides.find((q: any) => !b.roomAt(q)) ?? d.sides[0], n = side.clone().sub(d.position).setY(0).normalize(), hand = (globalThis as any).gecam.session.input.bot, far = () => g.player.position.clone().sub(d.position).setY(0).dot(n);
      d.close(0.05); g.player.warp([d.position.x + n.x * 1.6, d.position.z + n.z * 1.6], (Math.atan2(-n.x, n.z) * 180) / Math.PI); steps(10); hand.vector('move', 0, 1); steps(200); out.shut = far(); d.locked = false; d.open(0.4); steps(90); out.open = far(); hand.vector('move', 0, 0); return out;
    });
    assert.ok(r.shut > 0.5 && r.shut < 0.75, `${r.shut} m before the shut door`); assert.ok(r.open < -0.3, `${r.open} m: he did not go through`);
  });
  test('hiding places are only such as the player gets to with the doors as they are', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'hideaway' }, (b, g, steps) => {
      const rooms = () => [...new Set(b.hides.map((h: any) => h.room))].sort() as string[], out: any = { all: b.hides.length }, child = b.door('landing', 'child'), closet = b.closets.find((c: any) => c.room === 'bedroom');
      child.locked = true; child.strength = 'never'; out.noChild = rooms(); child.strength = 2; out.kicked = rooms(); closet.door.locked = true; closet.door.strength = 'never'; out.closet = b.hides.some((h: any) => h.door === closet.door);
      for (const d of b.doors) if (d.rooms.includes('outside')) { d.locked = true; d.strength = 'never'; } g.player.warp([40, 40]); steps(2); out.shutOut = b.hides.length; g.player.warp(b.rooms.child.at); steps(2); child.strength = 'never'; child.locked = true; steps(60); out.inside = rooms(); return out;
    });
    assert.ok(r.all >= 2, `${r.all}`); assert.deepEqual(r.noChild, ['bedroom']); assert.deepEqual(r.kicked, ['bedroom', 'child']); assert.equal(r.closet, false); assert.equal(r.shutOut, 0); assert.deepEqual(r.inside, ['child']);
  });
  test('a door leaves whoever hides behind it alone, and opens for whoever goes through', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const c = b.closets.find((q: any) => q.room === 'bedroom'), out: any = {}, p = g.people.add('man_checked_shirt', { at: c.at, facing: c.facing }); g.player.warp(b.rooms.living.at); c.door.close(0.05); steps(20); let most = 0; const watch = (n: number) => { for (let i = 0; i < n; i += 5) { steps(5); most = Math.max(most, c.door.angle); } return Math.round(most * 10) / 10; };
      out.stands = watch(400); p.crouch = true; out.crouches = watch(300); p.crouch = false; p.lookAt(b.rooms.bedroom.at); p.face(90); out.turns = watch(300); p.goTo([p.position.x + 0.12, p.position.y, p.position.z + 0.1], { near: 0.02 }); out.fidgets = watch(200);
      p.goTo(b.rooms.bedroom.at); steps(420); out.angle = c.door.angle; out.room = b.roomAt(p.position); out.left = p.position.distanceTo(b.rooms.bedroom.at); return out;
    });
    assert.deepEqual([r.stands, r.crouches, r.turns, r.fidgets], [0, 0, 0, 0]); assert.ok(r.angle > 50, `${r.angle}`); assert.equal(r.room, 'bedroom'); assert.ok(r.left < 0.6, `${r.left} m to go`);
  });
  test('whoever hides behind a door stays hidden when it is opened, and whoever stands before it steps back', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      const h = b.hides.find((q: any) => q.kind === 'behind the door'), d = h.door, k = d.rooms[0] === h.room ? 0 : 1, eye = d.sides[1 - k].clone().setY(d.position.y + 1.6), out: any = {}, me = g.player; me.warp(h.at, h.facing); d.close(0.05); steps(20); const was = me.position.clone(); d.open(0.6); steps(90);
      out.moved = me.position.distanceTo(was); out.angle = d.angle; out.seen = [1.3, 0.9].some((y) => g.world.sees(eye, me.position.clone().setY(me.position.y + y))); d.close(0.05); steps(20); me.warp(d.sides[k], 0); steps(4); const p0 = me.position.clone(); d.open(0.6); steps(60); out.back = me.position.distanceTo(p0); out.wide = d.angle; out.clear = me.position.distanceTo(d.position); return out;
    });
    assert.ok(r.moved < 0.12, `moved ${r.moved} m`); assert.ok(r.angle > 60, `${r.angle}`); assert.equal(r.seen, false); assert.ok(r.back > 0.15 && r.back < 0.9, `stepped back ${r.back} m`); assert.ok(r.wide > 85, `${r.wide}`);
  });
  test('who gives up in a shut closet comes out by himself: his way leads to the place before it, and the door opens', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      g.player.warp(b.rooms.living.at); return b.closets.map((c: any) => { const p = g.people.add('man_checked_shirt', { at: c.at, facing: c.facing }); c.door.close(0.05); steps(20); const shut = c.door.angle, done = p.goTo(c.front); let n = 0; while (!done.done && n < 600) { steps(10); n += 10; } const out = { shut, seconds: n / 60, left: Math.hypot(p.position.x - c.front.x, p.position.z - c.front.z), room: b.roomAt(p.position) === c.room, open: c.door.angle, hide: b.hides.find((h: any) => h.door === c.door)?.front === c.front }; p.remove(); return out; });
    });
    assert.equal(r.length, 2); for (const q of r) { assert.equal(q.shut, 0); assert.ok(q.seconds < 6 && q.left < 0.45 && q.room && q.open > 40, JSON.stringify(q)); assert.equal(q.hide, true); }
  });
  test('a light switch is offered with power, and not without', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      const at = () => g.player.atHand; for (const n of ['kitchen', 'living', 'dining', 'bedroom', 'child', 'landing']) for (const d of b.doors) for (const k of [0, 1]) if (d.rooms[k] === n) for (let a = 0; a < 360; a += 45) { g.player.warp(d.sides[k], a); steps(2); if (at() !== 'Light switch') continue; b.power = false; steps(8); const off = at(); b.power = true; steps(8); return { on: 'Light switch', off, again: at() }; } return null;
    });
    assert.ok(r, 'a switch within reach of some door'); assert.notEqual(r!.off, 'Light switch'); assert.equal(r!.again, 'Light switch');
  });
  test('in a doorway one is in the nearer room, on the threshold in the one inside', async () => {
    const r = await ask({ of: 'rowhouse' }, (b) => { const out: string[] = []; for (const d of b.doors) for (let k = 0; k <= 20; k++) { const p = d.sides[0].clone().lerp(d.sides[1], k / 20), half = k < 10 ? d.rooms[0] : d.rooms[1], at = b.roomAt(p), closet = b.closets.some((c: any) => c.door === d), away = p.distanceTo(d.position); if (closet) continue; if (at === null && away < 0.22) out.push(`${d.rooms} ${k}: nowhere`); else if (at !== null && half !== 'outside' && away > 0.08 && at !== half) out.push(`${d.rooms} ${k}: ${at}`); if (at !== null && !b.rooms[at].contains(p)) out.push(`${at} does not contain it`); } return out; });
    assert.deepEqual(r, []);
  });
  test('a power cut: lamps, television and hum die, switches do nothing, a candle burns on; then everything is as it was', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly', time: '1994-05-20 22:30' }, (b, g, steps) => {
      const rooms = Object.values(b.rooms) as any[], lamps = rooms.flatMap((q) => q.lamps), on = () => lamps.filter((l) => l.on).length, out: any = {}, glow = () => { let n = 0; b.object.traverse((o: any) => { const m = o.material; if (m?.emissiveMap && m.emissiveIntensity > 1 && m.name === 'sheet_tv') n++; }); return n; };
      b.lights(true); steps(3); out.before = on(); out.was = lamps.map((l) => l.on); out.telly = glow(); g.player.warp(b.rooms.kitchen.at); steps(20); b.power = false; steps(20); out.dark = on(); out.tellyDark = glow(); out.silent = g.sound.powerless;
      const k = b.rooms.kitchen; k.light(); steps(2); out.switched = on(); const c = g.light.lamp({ kind: 'bulb', lm: 13, kelvin: 1850 }); g.scene.add(c); steps(3); out.candle = c.on;
      b.power = true; steps(20); out.after = on(); out.same = lamps.every((l, i) => l.on === out.was[i]); out.tellyAgain = glow(); out.hum = g.sound.powerless; b.power = false; b.lights(false); b.power = true; steps(2); out.meant = on(); b.power = false; steps(3); lamps[0].on = true; steps(1); out.forced = on(); b.power = true; steps(1); out.later = lamps[0].on; return out;
    });
    assert.ok(r.before > 5, `${r.before} lamps`); assert.equal(r.dark, 0); assert.equal(r.switched, 0); assert.equal(r.forced, 0); assert.equal(r.candle, true); assert.equal(r.after, r.before); assert.equal(r.same, true); assert.ok(r.telly > 0, 'this house has a television that is on'); assert.equal(r.tellyDark, 0); assert.equal(r.tellyAgain, r.telly); assert.equal(r.silent, true); assert.equal(r.hum, false); assert.equal(r.meant, 0); assert.equal(r.later, true, 'what the game switches on during a power cut burns afterwards');
  });
});

test('without power the fridge in the surroundings falls silent, and nothing else does', () => {
  const beds = new Map<string, { gain: number; muffled: number; stop(): void }>(), b = new Beds({ bed: (id: string, gain: number) => { const q = { gain, muffled: 0, stop() {} }; beds.set(id, q); return q; }, play: () => null, need: () => true, mic: { x: 0, y: 1.6, z: 0 } } as any, new Random(3));
  const air = { falling: 0, snowing: false, wind: 1, roof: 1, car: 0, leafy: false }, gains = (powerless: boolean) => { b.step(1 / 60, { ...air, powerless }); return ['room_quiet', 'room_fridge'].map((id) => beds.get(id)!.gain > 0.01); };
  b.set({ where: 'in', layers: [['room_quiet', 1], ['room_fridge', 0.45]] }, 1, 1); assert.deepEqual([gains(false), gains(true), gains(false)], [[true, true], [true, false], [true, true]]);
});

describe('trees', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); await s.call('begin', false, 1); await s.call('advance', 0.2, 0); }); after(async () => { await s?.close(); });
  /** Builds a place and counts the trees within so many metres of its ground, as the world knows it, and in all. Pots and bushes are none. */
  const planted = async (kind: string, o: object, reach = 29.9): Promise<{ near: number; all: number; close: number; error?: string }> => { await s.call('begin', false, 1); await s.call('advance', 0.3, soft ? 0.02 : 0.3); await s.page.send('HeapProfiler.collectGarbage'); return s.page.eval(`(({ kind, o, reach }) => { const x = gecam.session, b = x.state, g = x.run, list = [], plant = g.place.trees, V = g.player.position.constructor; g.place.trees = (q) => { for (const t of q.at) if (t.kind !== 'bush' && t.height >= 2.5) list.push([q.within, new V(...t.at)]); return plant.call(g.place, q); };
    let error; try { b.make(kind, o); } catch (e) { error = e.message; } finally { delete g.place.trees; if (g.place.trees !== plant) g.place.trees = plant; } let close = 99; const near = list.map(([o, p]) => { o.updateWorldMatrix(true, false); return o.localToWorld(p); }).filter((p) => g.world.claims.some((c) => c.out(p.x, p.z) < reach)); near.forEach((p, i) => near.slice(i + 1).forEach((q) => { close = Math.min(close, Math.hypot(p.x - q.x, p.z - q.z)); })); return { near: near.length, all: list.length, close, error }; })(${JSON.stringify({ kind, o, reach })})`); };
  test('`trees` means so many on the ground of a place, false none, and leaves the woods in the distance alone', async () => {
    const bad: string[] = []; for (const kind of soft ? ['house', 'rowhouse', 'gardenCentre'] : ['house', 'rowhouse', 'cabin', 'shop', 'diner', 'gardenCentre', 'town']) {
      const reach = kind === 'town' ? 150 : 29.9, usual = await planted(kind, { seed: 'grove' }, reach), none = await planted(kind, { seed: 'grove', trees: false }, reach); if (none.near) bad.push(`${kind}: trees: false leaves ${none.near}`); if (kind !== 'rowhouse' && !(none.all > 80)) bad.push(`${kind}: the horizon is bare`); if (usual.error || none.error) bad.push(`${kind}: ${usual.error ?? none.error}`);
      for (const n of soft ? [3] : [1, 3, 8]) { const r = await planted(kind, { seed: 'grove', trees: n }, reach); if (r.near !== n) bad.push(`${kind}: trees: ${n} gives ${r.near} ${r.error ?? ''}`); if (r.close < 0.8) bad.push(`${kind}: two of ${n} trees ${r.close.toFixed(1)} m apart`); }
    }
    for (const kind of ['main', 'rowhouses', 'suburb']) for (const n of soft ? [6] : [false, 6, 20]) { const r = await planted('street', { kind, length: 90, life: 0, cars: 0, seed: 'grove', trees: n }); if (r.near !== (n || 0)) bad.push(`a ${kind} street: trees: ${n} gives ${r.near} ${r.error ?? ''}`); }
    assert.deepEqual(bad, []);
  });
  test('where nothing grows or no more fit it says so', async () => {
    for (const [kind, o, why] of [['office', { trees: 3 }, /asphalt in the middle of a city/], ['street', { kind: 'tokyo', trees: 2 }, /nothing grows in a tokyo street/], ['rowhouse', { street: false, trees: 5 }, /no room for 5 trees[\s\S]*trees: 1 fit here/], ['house', { trees: -1 }, /trees: false for none/], ['shop', { trees: 'many' }, /trees: false for none/], ['shop', { front: true, trees: 2 }, /stands in a row/]] as const) assert.match((await planted(kind, o)).error ?? '', why, JSON.stringify(o));
    assert.equal((await planted('office', { trees: false })).error, undefined);
  });
});

describe('the ground', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/pits'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  test('nowhere does one get into a hollow and not out again: behind the shops, round the ends of a street, beside the paving', async () => {
    const names = ['main', 'rowhouses', 'suburb', 'tokyo', 'town', 'desertTown', 'shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'house', 'ranch', 'house_alone', 'house_without_garden', 'rowhouse', 'rowhouse_alone', 'cabin'], bad: string[] = [];
    for (const name of names) {
      await s.page.evalWith({}, (n: string) => { (globalThis as any).pits = n; }, name); await s.call('begin', false, 1); await s.page.send('HeapProfiler.collectGarbage');
      const r: { area: number; traps: string[] } = await s.page.evalWith({ timeout: 120000 }, () => {
        const S = (globalThis as any).gecam.session, g = S.run, st = S.state, V = g.player.position.constructor, R = st.reach as number, C = 0.4, N = Math.round((2 * R) / C), y = new Float32Array(N * N).fill(NaN), down = new V(0, -1, 0), c = st.middle.clone(), X = (i: number) => c.x - R + (i + 0.5) * C, Z = (j: number) => c.z - R + (j + 0.5) * C; for (let i = 0; i < 20; i++) S.step();
        for (let k = 0; k < N * N; k++) { const q = g.world.ray(new V(X(k % N), c.y + 1.7, Z(Math.floor(k / N))), down, 6, { people: false, vehicles: false }); if (q) y[k] = q.point.y; }
        const free = (k: number) => !Number.isNaN(y[k]) && y[k] < c.y + 1.2, up = (a: number, b: number) => free(b) && y[b] - y[a] < 0.36, seen2 = new Map<number, boolean>(), open = (a: number, b: number) => { const key = Math.min(a, b) * 4e5 + Math.max(a, b); let v = seen2.get(key); if (v === undefined) { const p = new V(X(a % N), Math.max(y[a], y[b]) + 0.7, Z(Math.floor(a / N))), d = new V(X(b % N), p.y, Z(Math.floor(b / N))).sub(p), l = d.length(); seen2.set(key, (v = !g.world.ray(p, d.normalize(), l, { people: false, vehicles: false }))); } return v; };
        const near = (k: number) => [k % N ? k - 1 : -1, k % N < N - 1 ? k + 1 : -1, k - N, k + N < N * N ? k + N : -1].filter((q) => q >= 0), flood = (from: number, ok: (a: number, b: number) => boolean) => { const seen = new Uint8Array(N * N), list = [from]; seen[from] = 1; while (list.length) { const a = list.pop()!; for (const b of near(a)) if (!seen[b] && ok(a, b)) { seen[b] = 1; list.push(b); } } return seen; };
        const at = Math.floor((st.start.z - (c.z - R)) / C) * N + Math.floor((st.start.x - (c.x - R)) / C), there = flood(at, (a, b) => up(a, b) && open(a, b)), back = flood(at, (a, b) => free(b) && up(b, a) && open(a, b)), done = new Set<number>(), traps: string[] = []; let n = 0;
        /** A body stands there without being pushed away: slits behind a woodpile are no traps. */
        const fits = (k: number) => { const b = { position: new V(X(k % N), y[k] + 0.02, Z(Math.floor(k / N))), velocity: new V(), radius: 0.27, height: 1.78 }, x = b.position.x, z = b.position.z; for (let i = 0; i < 3; i++) g.world.walk(b, 1 / 60); return Math.hypot(b.position.x - x, b.position.z - z) < 0.02; };
        for (let k = 0; k < N * N; k++) { if (!there[k]) continue; n++; if (back[k] || done.has(k)) continue; const list = [k], all: number[] = []; done.add(k); while (list.length) { const a = list.pop()!; all.push(a); for (const b of near(a)) if (!done.has(b) && there[b] && !back[b]) { done.add(b); list.push(b); } } if (all.length > 2 && all.some(fits)) traps.push(`${(all.length * C * C).toFixed(1)} square metres round ${X(k % N).toFixed(1)}, ${Z(Math.floor(k / N)).toFixed(1)}, ${y[k].toFixed(2)} high`); }
        return { area: n * C * C, traps };
      });
      if (r.area < 200) bad.push(`${name}: only ${r.area.toFixed(0)} square metres to walk on`); for (const t of r.traps) bad.push(`${name}: ${t}`);
    }
    assert.deepEqual(bad, []);
  });
});

describe('names', { timeout: 600000 }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Builds a place and asks it. */
  const ask = async <T>(kind: string, o: object, fn: (h: any, g: any, steps: (n: number) => void) => T): Promise<T> => { await s.call('begin', false, 1); await s.call('advance', 0.3, 0.3); await s.page.send('HeapProfiler.collectGarbage'); return s.page.eval(`((f) => { const x = gecam.session; return f(x.state.make(${JSON.stringify(kind)}, ${JSON.stringify(o)}), x.run, x.state.steps); })(${fn})`); };
  test('the help tells the truth about the rooms, spots and closets every house of a style has', async () => {
    const help = fs.readFileSync(path.join(ROOT, 'engine/src/place/buildings/HELP.md'), 'utf8'), lines = /has, whatever the seed[^\n]*\n```text\n([\s\S]*?)```/.exec(help)![1].trimEnd().split('\n'), bad: string[] = [], names = (t = '') => t.trim().split(/\s+/).filter(Boolean).flatMap((n) => { const m = /^(\w+?)(\d+)-(\d+)$/.exec(n); return m ? Array.from({ length: +m[3] - +m[2] + 1 }, (_, i) => `${m[1]}${+m[2] + i}`) : [n]; });
    assert.ok(lines.length >= 10, `${lines.length} lines`); const house = lines.find((l) => l.startsWith('house'))!;
    for (const l of lines) {
      const [, sub, name, rest] = /^(\s*)(\w+)\s+(.*)$/.exec(l)!, [rooms, spots, closets] = rest.split(';').map((q) => names(q)), all = sub ? /^\w+\s+(.*)$/.exec(house)![1].split(';').map((q) => names(q)) : [[], [], []], R = [...rooms, ...all[0]], S = [...R, ...(spots ?? []), ...all[1]], C = [...(closets ?? []), ...all[2]];
      for (const [i, state] of ['lived_in', 'abandoned', 'squalid'].entries()) {
        const h = await ask(sub ? 'house' : name, { seed: `truth ${i}`, state, ...(sub ? { kind: name, street: false } : name === 'rowhouse' || name === 'house' ? { street: false } : {}) }, (b) => ({ rooms: Object.keys(b.rooms), spots: Object.keys(b.spots), views: Object.keys(b.views), closets: b.closets.map((c: any) => c.room), front: b.closets.map((c: any) => b.roomAt(c.front) === c.room && c.front.distanceTo(c.door.position)) }));
        for (const r of R) if (!h.rooms.includes(r)) bad.push(`${name}: no room ${r}`); for (const q of S) if (!h.spots.includes(q) || !h.views.includes(q)) bad.push(`${name}: no spot ${q} (${state})`); for (const c of C) if (!h.closets.includes(c)) bad.push(`${name}: no closet in ${c}`); for (const f of h.front) if (!(f > 0.7 && f < 1.9)) bad.push(`${name}: the front of a closet is ${f} from its door`);
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });
  test('an unknown spot, room, closet or window says what there is; asking whether there is one, and walking through all of them, is no mistake', async () => {
    const r = await ask('rowhouse', { street: false, cars: 0, seed: 'names' }, (h) => {
      const says = (f: () => unknown) => { try { return `nothing: ${String(f())}`; } catch (e) { return (e as Error).message; } };
      return { spot: says(() => h.spots.window33.clone()), view: says(() => h.views.kitchn), room: says(() => h.rooms.attic.light(false)), closet: says(() => h.closets[5].door), window: says(() => h.windows[40].at), has: ['kitchen' in h.spots, 'attic' in h.rooms], none: String(h.rooms[h.roomAt({ x: 90, y: 0, z: 90, clone() { return this; }, isVector3: true })]), keys: Object.keys({ ...h.spots }).length === Object.keys(h.spots).length, json: JSON.stringify(h.views).length > 50, loop: [...h.closets].length, last: h.closets.at(-1).room, find: String(h.closets.find((c: any) => c.room === 'cellar')) };
    });
    assert.match(r.spot, /^place\.rowhouse: there is no spot called "window33"\n {2}Fix: did you mean "window3"[\s\S]*'window33' in spots[\s\S]*\.\/gecam look rowhouse/); assert.match(r.view, /did you mean "kitchen"/); assert.match(r.room, /no room called "attic"\n {2}Fix: use one of: living, /); assert.match(r.closet, /there is no closet 5\n {2}Fix: there are 0 in bedroom, 1 in child\./); assert.match(r.window, /there is no window 40/);
    assert.deepEqual([r.has, r.none, r.keys, r.json, r.loop, r.last, r.find], [[true, false], 'undefined', true, true, 2, 'child', 'undefined']);
  });
  test('`lawn` tints the meadow round shop, diner and garden centre, and nothing else of them', async () => {
    const lawns = (h: any) => { const got = new Map<string, string>(); h.object.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.color && m.name) got.set(m.name, `${got.get(m.name) ?? ''}${m.color.getHexString()} `); }); return Object.fromEntries(got); };
    for (const kind of ['shop', 'diner', 'gardenCentre']) { const a = await ask(kind, { seed: 'lawn', trees: false }, lawns), b = await ask(kind, { seed: 'lawn', trees: false, lawn: '#c88a60' }, lawns), other = Object.keys(b).filter((k) => a[k] !== b[k]); assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), kind); assert.ok(other.length === 1 && /lawn/.test(other[0]) && /c88a60/.test(b[other[0]]), `${kind}: ${other.map((k) => `${k} ${a[k]}-> ${b[k]}`)}`); }
  });
  test('streets and towns say it as well', async () => {
    const says = (h: any) => { const f = (q: () => unknown) => { try { return `nothing: ${String(q())}`; } catch (e) { return (e as Error).message; } }; return [f(() => h.spots.crossing), f(() => h.houses.house7), Object.keys(h.spots).filter((k) => !(k in h.views)).join(), Object.keys(h.spots).sort().join(' '), Object.values(h.houses).map((q: any) => ['living', 'kitchen', 'door', 'entry', 'yard', 'gate', 'street', 'roof', 'roof_front'].filter((k) => !(k in q.spots)).join()).join()]; };
    const a = await ask('street', { kind: 'rowhouses', length: 60, enter: 1, life: 0, cars: 0 }, says), b = await ask('town', { life: 0, cars: 0 }, says);
    assert.match(a[0], /place\.street: there is no spot called "crossing"/); assert.match(a[1], /no house called "house7"\n {2}Fix: did you mean "house1"/); assert.match(b[0], /place\.town: there is no spot/); assert.deepEqual([a[2], b[2]], ['', '']);
    // What the help promises: the ends, the middle, one before every house and, in a town, one for every place it has and none for those it lacks.
    assert.equal(a[3], 'end house1 middle pavement start'); assert.equal(b[3], 'church diner edge end garden_centre gas_station middle pavement start woods');
    const c = await ask('town', { life: 0, cars: 0, places: ['diner'] }, says), d = await ask('desertTown', {}, says); assert.equal(c[3], 'diner edge end middle pavement start woods'); assert.equal(c[2], ''); assert.match(d[3], /^end house1 (house\d )*middle pavement start$/); assert.equal(d[4].replace(/,/g, ''), '');
  });
});
