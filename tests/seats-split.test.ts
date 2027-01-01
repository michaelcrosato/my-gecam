// A divided screen: how it is divided, who sees what in his part of it, and pictures of it in the browser. GC_GPU=swiftshader does it without a graphics card.
import { load, type Play, play, slab, V } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { shapeOf } from '../engine/src/camera/frame.ts';
import { numbered } from '../engine/src/core/link.ts';
import { divided, partOf, pixelsIn, turnOf } from '../engine/src/render/panes.ts';
import { Boat } from '../engine/src/vehicles/boat.ts';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';
import { BOATS, model } from './boats-lab.ts';

describe('how a screen is divided', () => {
  test('side by side in a wide window, one above the other in an upright one, three and four in quarters', () => {
    const say = (n: number, a: number): string => divided(n, a).map((p) => p.join(' ')).join(' | ');
    assert.equal(say(1, 1.78), '0 0 1 1'); assert.equal(say(2, 16 / 9), '0 0 0.5 1 | 0.5 0 0.5 1'); assert.equal(say(2, 21 / 9), '0 0 0.5 1 | 0.5 0 0.5 1'); assert.equal(say(2, 390 / 844), '0 0 1 0.5 | 0 0.5 1 0.5'); assert.equal(say(2, 4 / 3), '0 0 1 0.5 | 0 0.5 1 0.5');
    for (const n of [3, 4]) assert.equal(say(n, 1.6), '0 0 0.5 0.5 | 0.5 0 0.5 0.5 | 0 0.5 0.5 0.5 | 0.5 0.5 0.5 0.5');
    // No part gets a stranger shape than the other way of dividing would give it.
    const odd = (a: number): number => Math.abs(Math.log(a / (4 / 3))); for (let a = 0.4; a < 3; a += 0.07) { const [, , w, h] = divided(2, a)[0]!; assert.ok(odd((a * w) / h) <= odd(w < 1 ? a * 2 : a / 2) + 0.02, `at ${a.toFixed(2)}`); }
  });
  test('nothing is left over but a thin line, in every window', () => {
    for (const [W, H] of [[1600, 900], [1920, 1080], [1366, 768], [390, 844], [1023, 767], [3840, 2160]]) for (const n of [2, 3, 4]) {
      const line = Math.max(2, Math.round(Math.min(W!, H!) / 360)), on = new Uint8Array(W! * H!); let all = 0; for (const p of divided(n, W! / H!)) { const [x, y, w, h] = pixelsIn(p, W!, H!); assert.ok([x, y, w, h].every(Number.isInteger) && x >= 0 && y >= 0 && x + w <= W! && y + h <= H!); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { assert.equal(on[j * W! + i], 0, 'two of them on one pixel'); on[j * W! + i] = 1; all++; } }
      const across = [...on.subarray(0, W!)].filter((v) => !v).length, down = Array.from({ length: H! }, (_, j) => on[j * W!]!).filter((v) => !v).length; assert.ok(across <= line + 1 && down <= line + 1, `${W} x ${H}, ${n}: ${across} and ${down} pixels are black`); assert.ok(across + down >= 2); assert.ok([0, W! - 1, (H! - 1) * W!, H! * W! - 1].every((i) => on[i]), 'a corner is black'); void all;
    }
  });
  test('each part has a picture of its own shape, and all of them together cost what the card can pay', () => {
    assert.deepEqual(partOf([0, 0, 1, 1], 1, 1.78, 900), { shape: shapeOf(1.78), high: 900 }); const two = partOf([0, 0, 0.5, 1], 2, 16 / 9, 900); assert.deepEqual(two.shape, shapeOf(8 / 9)); assert.ok(two.high < 900 && two.high > 500); assert.equal(partOf([0, 0, 0.5, 0.5], 4, 16 / 9, 900).high, 450);
    for (const by of [1, 2]) for (const n of [2, 4]) { const at = [0, 1, 2, 3].map((k) => Array.from({ length: n }, (_, i) => turnOf(i, k, by)).map(Number).join('')); assert.deepEqual(at, by < 2 ? Array(4).fill('1'.repeat(n)) : n === 2 ? ['10', '01', '10', '01'] : ['1001', '0110', '1001', '0110']); }
  });
});

describe('who sees what', () => {
  before(load);
  const armed = (g: any): object => { g.player.walk({ at: [0, 0], facing: 0 }); for (const p of g.players) p.weapons.give('pistol'); return {}; }, SPEC = { controls: 'shooter', together: 'split-screen co-op 2-4, same-screen co-op 2', build: armed };
  const gone = (w: Play, i: number): string[] => { const { view } = w.bench.panes[i], out: string[] = []; for (const [name, s] of w.bench.systems) for (const o of s.unseen?.(view) ?? []) if (o) out.push(`${name.replace(/ \d$/, '')}: ${o.name || o.type}`); return out; };
  test('nobody sees the figure that stands for him, nor the bare arms of anybody else; all others see the figure', async () => {
    const w = await play(SPEC, { way: 'split-screen co-op', count: 2 }); w.go(0.5); w.bench.picture(); const [a, b] = w.run.players;
    for (const [i, me, other] of [[0, a, b], [1, b, a]] as const) { const { view } = w.bench.panes[i], hidden = [...w.bench.systems.values()].flatMap((s) => [...(s.unseen?.(view) ?? [])]); assert.ok(hidden.includes(me.double.object), 'he looks at the inside of his own head'); assert.ok(!hidden.includes(other.double.object), 'the other one is not to be seen'); assert.equal(me.double.object.visible, true, 'light and shadows know him'); const arms = (p: any) => p.weapons.hands.root; assert.ok(hidden.includes(arms(other)) && !hidden.includes(arms(me)), 'arms'); }
    // Filmed from outside he is to be seen, also by himself.
    w.run.as(a, () => a.cam.film(b.figure)); w.go(0.5); w.bench.picture(); assert.ok(!gone(w, 0).some((t) => /player/.test(t)), gone(w, 0).join());
  });
  test('whoever steers a boat stands at its wheel for all others, with a body of his own and without one, also when he comes straight from a car; he sees none of it, and his hands come off the wheel with him', async () => {
    for (const as of [undefined, ['police_vest', 'man_denim_jacket']]) {
      const w = await play({ controls: ['walk', 'drive'], together: 'split-screen co-op 2', build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves: 0.1 }); g.world.add(slab(40, -1, 0, 30, 3, 60)); const b = new Boat(g, 'boat_lab', BOATS.fishing, model(BOATS.fishing), { at: [0, 0] }); b.enters(); g.vehicles.boats.push(b); numbered(g, 'vehicle', b); g.player.walk({ at: [37, 0.5, 0], facing: 0, as }); return { b, car: g.vehicles.add('sedan_us', { at: [40, 0.5, 0] }) }; } }, { way: 'split-screen co-op', count: 2 }), { b, car } = (w.session as any).state, me = w.run.players[0], who = as ? 'with a body' : 'without one';
      const seen = (when: string): void => { w.bench.picture(); const f = me.figure, hidden = w.bench.panes.map(({ view }) => [...w.bench.systems.values()].flatMap((s) => [...(s.unseen?.(view) ?? [])])); assert.ok(f?.object.visible && !hidden[1]!.includes(f.object), `${when}, ${who}: nobody is to be seen`); assert.ok(f.position.distanceTo(me.position) < 0.3, `${when}, ${who}: his figure is ${f.position.distanceTo(me.position).toFixed(1)} m from him`); if (when === 'at the wheel') assert.ok(hidden[0]!.includes(f.object), 'he looks at his own back'); };
      me.drive(car); w.go(0.5); for (const from of ['the car', 'the deck']) { me.drive(b); w.go(1); seen('at the wheel'); assert.ok(me.figure.body.out.left, `no hand on it, coming from ${from}`); me.walk({ at: b.spot([1, 4]), facing: 0 }); w.go(0.5); seen('on deck'); assert.equal(me.figure.body.out.left, null, 'his arms still reach for it'); }
      me.drive(b); w.hold(1, 'throttle', 1); w.go(0.5); me.drive(car); w.hold(1, 'throttle', 0); w.go(0.5); assert.equal(b.controls.throttle, 0, 'it goes on without him for ever'); if (as) assert.equal(me.figure.body.out.left, null, 'in the car his arms reach for the wheel of the boat');
    }
  });
  test('three leave a quarter free: somebody films all of them for it, and no rule asks his camera', async () => {
    const w = await play({ ...SPEC, build(g: any) { g.player.walk({ at: [0, 0], as: ['police_vest', 'man_denim_jacket', 'woman_cardigan'] }); return {}; } }, { way: 'split-screen co-op', count: 3 }); w.go(3); assert.equal(w.bench.panes.length, 4); assert.equal(w.run.looks.length, 4); assert.equal(w.run.lenses.length, 3); assert.equal(w.run.eyes.length, 3);
    const film = w.run.looks[3].cam; w.bench.picture(); for (const p of w.run.players) assert.ok(film.inFrame(p.chest), `${p.name} is not in his picture`); assert.ok(film.position.distanceTo(w.run.players[0].position) > 2, 'he stands among them'); const v = V(film.position.x, film.position.y, film.position.z); assert.ok(w.run.players.every((p: any) => p.cam.position.distanceTo(v) > 1));
  });
  test('a second picture in a pane is a handle that shows nothing', async () => { const w = await play({ ...SPEC, build(g: any) { armed(g); const r = g.cam.inset({ size: 0.3 }); r.tripod([0, 3, 6], g.player); return { r }; } }, { way: 'split-screen co-op', count: 2 }); w.go(0.4); assert.equal(w.bench.extra.length, 0); });
  test('whoever wants to come or go unseen asks the second picture as well, shown or not: a run is the same in every window', async () => {
    const w = await play({ ...SPEC, build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); const r = g.cam.inset({ size: 0.3 }); r.tripod([0, 1.6, 20], [0, 1, 30]); return { r }; } }, { way: 'split-screen co-op', count: 2 }), r = (w.session as any).state.r; w.go(0.4); const there = V(0, 1, 27), by = V(9, 1, 21), cam = w.run.players[0].cam;
    assert.equal(cam.maySee(there), true, 'behind his back, and in the middle of the second picture'); assert.equal(cam.inFrame(there), null, 'to have it in the picture is another matter'); assert.equal(cam.maySee(by), false, 'beside that lens'); r.on = false; assert.equal(cam.maySee(there), false, 'it has been switched off');
  });
});

const soft = process.env['GC_GPU'] === 'swiftshader', gpu = soft ? 'swiftshader' : undefined, dir = path.join(import.meta.dirname, 'labs/seats');
describe('in the browser', { timeout: 900000 }, () => {
  /** Mean brightness of a box of the picture, 0..255. */
  const light = ({ data, width: w, height: h }: any, x0: number, y0: number, x1: number, y1: number): number => { const n = data.length / (w * h); let s = 0, k = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * n; s += data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11; k++; } return s / k; };
  const shot = async (W: number, H: number, together: string, scene: string, more?: (s: any) => Promise<any>): Promise<{ p: any; x: any }> => { const s = await Stage.open(dir, { gpu, width: W, height: H, whole: true, args: { scene }, together } as any); try { await s.call('begin', false, 1); await s.call('advance', 1.6, soft ? 0.2 : 1); const p = decodePng(await s.photo(undefined, W, H)), x = await more?.(s); assert.deepEqual(s.page.errors.map((e: any) => e.text), []); return { p, x }; } finally { await s.close(); } };
  test('two pictures reach every edge, and between them is a thin black line', async () => {
    for (const [W, H] of [[1280, 720], [600, 1000]] as const) {
      const { p, x } = await shot(W, H, 'split-screen co-op 2', 'plain', (s) => s.page.eval(() => { const g = (globalThis as any).gecam.session; return { seen: g.run.players.map((q: any) => g.run.players.map((o: any) => !!q.cam.inFrame(o.chest))), panes: g.engine.panes.length }; })), wide = W > H;
      const mid = light(p, W >> 3, H >> 3, W >> 2, H >> 2), box = (n: string, ...b: [number, number, number, number]) => assert.ok(light(p, ...b) > mid * 0.2, `${W} x ${H}: ${n} is dark`); box('left', 0, 0, 2, H); box('right', W - 2, 0, W, H); box('top', 0, 0, W, 2); box('foot', 0, H - 3, W, H);
      const line = wide ? light(p, W / 2 - 1, 20, W / 2 + 1, H - 20) : light(p, 20, H / 2 - 1, W - 20, H / 2 + 1), beside = wide ? light(p, W / 2 - 9, 20, W / 2 - 4, H - 20) : light(p, 20, H / 2 - 9, W - 20, H / 2 - 4); assert.ok(line < 8, `the line is ${line.toFixed(0)} bright`); assert.ok(beside > mid * 0.2, 'more than a line is black'); assert.equal(x.panes, 2);
    }
  });
  test('what is written in a part lies where there is room for it, and on nothing else', async () => {
    // Where things stand is arithmetic, the same on every machine: without a graphics card one screen has to do.
    for (const [W, H, n] of ([[1600, 900, 2], [900, 1600, 2], [1600, 900, 4]] as const).slice(0, soft ? 1 : 3)) {
      const { x } = await shot(W, H, `split-screen co-op ${n}`, 'plain', async (s) => {
        const each = (f: string) => s.page.eval((f: string) => { const run = (globalThis as any).gecam.session.run; return run.seats.map((q: any) => new Function('ui', 'run', `return (${f})(ui, run)`)(q.own.get('ui'), run)); }, f), out: any[] = [];
        // A title at the foot, readings and a drawing at the head: only on the right is there room for the notes. Then without them, and they go back to the left.
        await each(`(ui) => { ui.gauge('nerve', () => '100%', { label: 'NERVE' }); ui.gauge('speed', () => 122, { label: 'KM/H' }); ui.draw((c, _t, pic) => { c.fillStyle = '#fff'; c.fillRect(pic.width / 2 - 110, 20, 220, 80); }, { every: 0.1, whole: true }); ui.caption('DUEL 2', 'RED 1 - 0 BLUE', { style: 'race', seconds: 9 }); ui.banner('DUEL', { color: 'yellow', seconds: 3 }); ui.goal('Open the gap'); ui.tell('Ready', { seconds: 9 }); }`);
        for (const t of [1.2, 3]) { await s.call('advance', t, soft ? 0.1 : 0.3); out.push(await each(`(ui) => ({ all: ui.taken.filter((q) => !q.soft).map((q) => ({ what: q.what, b: [q.x0, q.y0, q.x1, q.y1] })), said: ui.hud.lines.map((l) => l.text), size: [ui.on.W, ui.on.H] })`)); } return out;
      });
      // Goal and tips stand in the picture of each part, one after the other.
      for (const [k, now] of x.entries()) now.forEach(({ all, said, size }: any, i: number) => {
        const where = `${W} x ${H}, ${n} parts, part ${i + 1}, ${k ? 'later' : 'at first'}`, notes = all.filter((q: any) => q.what === 'message'); assert.equal(notes.length, 1, `${where}: ${all.map((q: any) => q.what)}`); assert.deepEqual(said, [k ? 'Ready' : 'Open the gap'], where); const { b } = notes[0];
        assert.ok(b[0] >= 0 && b[1] >= 0 && b[2] <= size[0] && b[3] <= size[1], `${where}: it is at ${b.map(Math.round)}, in ${size}`); for (const q of all) if (q.what !== 'message') assert.ok(Math.min(b[2], q.b[2]) - Math.max(b[0], q.b[0]) < 1 || Math.min(b[3], q.b[3]) - Math.max(b[1], q.b[1]) < 1, `${where}: it lies on ${q.what}`);
      });
    }
  });
  test('four, and three with somebody who films them', async () => {
    for (const n of [4, 3]) { const { p, x } = await shot(1280, 720, `split-screen co-op ${n}`, 'plain', (s) => s.page.eval(() => { const e = (globalThis as any).gecam.session.engine; return [e.panes.length, e.turns]; })); assert.deepEqual(x, [4, 2]); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) assert.ok(light(p, i! * 640 + 160, j! * 360 + 90, i! * 640 + 480, j! * 360 + 270) > 12, `${n}: quarter ${i} ${j} is dark`); assert.ok(light(p, 639, 10, 641, 350) < 8 && light(p, 10, 359, 630, 361) < 8); }
  });
});

// The bench of these tests has its own way of asking: whether alone nobody is asked the real engine has to show. It stands at the end, for the card made of nothing that it draws on is there for good.
test('alone there is nothing to hide, and the hook is not used; for two each of them is asked for', async () => {
  const { Card, engineOn, play: draws } = await import('./card-lab.ts');
  for (const n of [1, 2]) { const e = engineOn(new Card()), asked = new Set<unknown>(); let hidden = 0; e.reset(1); if (n > 1) e.divide(n); e.use('probe', { through: (v: unknown) => { asked.add(v); }, unseen: () => { hidden++; return []; } } as any); await draws(e, 12); assert.equal(asked.size, n > 1 ? n : 0, `${n} players`); assert.equal(hidden > 0, n > 1); }
});
