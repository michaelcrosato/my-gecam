// What goes wrong in rounds of 52in1: games that end where nobody looks, pages that are hidden, loaded again, slow or broken, and other players' pages that say odd things. With the
// engine's own session and the hub's own code, without a browser. The pages themselves: hub-page.test.ts.
import { brief, type Page, type Plan, ride } from './hub-real.ts'; // first of all
import { makeClock, useClock } from './hub-lab.ts';
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Desk } from '../engine/src/sound/desk.ts';
import { load, sessionOf, slab } from './seats-lab.ts';
import { Boat } from '../engine/src/vehicles/boat.ts';
import { BOATS, model } from './boats-lab.ts';

const walks = (g: any, at = [0, 60], as?: string): object => { g.player.walk({ at, facing: 0, as }); return {}; }, onward = (g: any): void => g.input.bot?.vector('move', 0, 1), ghosts = (p: Page): any => p.s.round.ghosts;
/** A frame or a word as it comes in from another player's page. */
const says = (to: Page, from: number, d: unknown): void => to.bridge.fromNet(`p${from}`, { k: 'g', r: 1, f: from, d }), look = (o: object = {}) => ({ k: 'look', as: 'man_denim_jacket', ride: null, hand: null, torch: null, films: false, ...o });

describe('rounds in which something goes wrong', { timeout: 600000 }, () => {
  before(load);

  describe('challenges', () => {
    const find = { kind: 'moment', seconds: 8, verb: 'find', goal: 'Find five things', label: 'things', target: 5, watch: (_g: any, s: any) => s.found }, hold = { kind: 'moment', seconds: 10, verb: 'survive', goal: 'Stay alive', lasts: true, watch: (g: any) => ({ score: 0, lost: g.time > 3 }) };
    test('are judged wherever the game ends: in update(), by a timer, in a sequence, by the button for "use", by a part of the engine', async () => {
      const at = (over: (g: any, s: any) => void, o: object = {}) => ({ build(g: any) { const s: any = { ...walks(g, [0, 0]), found: 2 }; over(g, s); return s; }, update(_g: any, s: any) { s.each?.(); }, challenges: { x: find }, ...o }), lost = { won: false, score: 2, target: 5, label: 'things' }, won = { ...lost, won: true, score: 5 };
      const door = (g: any): void => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 0.4), new THREE.MeshStandardMaterial()); m.position.set(0, 0.8, -1.2); g.world.add(m); g.player.usable(m, { label: 'Open', use: () => g.end({ won: true }) }); g.after(1, () => g.input.bot.press('interact')); };
      const caught = (g: any): void => { g.engine.use('hunter', { step: () => { if (g.time > 3) g.end({ won: false }); } }, 11); }; // as stalk.on('caught') and people.on('shot') come: after update() of the same step
      for (const [what, spec, want, by] of [
        ['lost in update()', at((g, s) => { s.each = () => { if (g.time > 2) g.end({ won: false }); }; }), lost, 2], ['won in update()', at((g, s) => { s.each = () => { if (g.time > 2) g.end({ won: true }); }; }), won, 2],
        ['lost by g.after', at((g) => { g.after(2, () => g.end({ won: false })); }), lost, 2], ['won by g.after', at((g) => { g.after(2, () => g.end({ won: true })); }), won, 2], ['lost in a sequence, with points of its own', at((g) => { g.run(function* () { yield 2; g.end({ won: false, score: 1234 }); }); }), lost, 2],
        ['won by the button for "use"', at(door), won, 1], ['caught', at(caught, { update: (g: any) => g.standing(120, 'metres') }), lost, 3], ['lost in build()', at((g) => g.end({ won: false })), lost, 0],
        ['lost inside watch(), with all five', at(() => {}, { challenges: { x: { ...find, watch: (g: any) => { if (g.time > 2) g.end({ won: false }); return g.time > 2 ? 5 : 2; } } } }), { ...lost, score: 4 }, 2],
      ] as [string, any, any, number][]) {
        const r = await ride({ mode: 'moments', spec, challenges: ['x'] }), { time, ...said } = brief(r.results[0]) ?? {}; assert.deepEqual([r.problems, r.issues, r.pages[0]!.errors, r.pages[0]!.error], [[], [], [], null], what); assert.deepEqual(said, want, what); assert.ok(Math.abs(time - by) < 1.5, `${what}: after ${time} s`);
        assert.equal(r.record.moments[0].results[0].won, want.won, `${what}: and so the hub keeps it`);
      }
    });
    test('go on when nobody looks at the page, from before the start on: whoever does nothing is lost there as well', async () => {
      const spec = { build: (g: any) => walks(g, [0, 0]), challenges: { hold } }; for (const hides of [undefined, { slot: 0, from: 1 }, { slot: 0, from: -2 }]) { const r = await ride({ mode: 'moments', spec, challenges: ['hold'], hides }), { time, ...said } = brief(r.results[0]); assert.deepEqual(r.problems, []); assert.deepEqual(said, { won: false, score: 3, target: 10, label: 'seconds' }, JSON.stringify(hides)); assert.ok(Math.abs(time - 3) < 0.4, `after ${time} s`); }
    });
    test('are not held out by a page that stands still altogether, as a phone does with something else in front; but by a machine that is only slow', async () => {
      const spec = { build: (g: any) => walks(g, [0, 0]), challenges: { hold, long: { ...hold, kind: 'short', seconds: 90, watch: () => 0 } } }, of = async (id: string, o: Partial<Plan>): Promise<any> => { const r = await ride({ mode: 'moments', spec, challenges: [id], most: 130, ...o }), { won, score } = brief(r.results[0]); assert.deepEqual([r.problems, r.issues], [[], []]); return { won, score, lived: r.pages[0]!.s.run.time }; };
      const early = await of('hold', { stands: { slot: 0, from: 1, to: 8 } }); assert.deepEqual([early.won, early.score], [false, 3], 'looked at again in time: the world makes up for it, and he is found as he would have been'); // whoever does nothing is lost after three seconds
      const late = await of('hold', { stands: { slot: 0, from: 1, to: 10.4 } }); assert.deepEqual([late.won, late.score], [false, 1], 'looked at again when time was called already');
      const slow = await of('long', { prepare: (p) => { const step = p.bench.step.bind(p.bench); p.bench.step = () => { p.clock.freeze(14); step(); }; } }); assert.ok(slow.lived < 75, `it really was too slow: its world has lived ${slow.lived.toFixed(0)} s of 90`); assert.deepEqual([slow.won, slow.score], [true, 90]);
    });
    test('of the kind in which one gets as far as one can: when the time is up nobody has lost, but who crashes has', async () => {
      const far = { kind: 'moment', seconds: 5, verb: 'score', goal: 'As many as you can', label: 'things', target: 5, most: true }, of = async (found: number, is: object): Promise<any> => { const r = await ride({ mode: 'moments', challenges: ['x'], spec: { build: (g: any) => ({ ...walks(g, [0, 0]), found }), challenges: { x: { ...far, ...is } } } }); assert.deepEqual([r.problems, r.issues], [[], []]); const { won, timed, lines } = r.pages[0]!.s.run.over as any; return { won, timed: !!timed, lines }; };
      assert.deepEqual(await of(2, { watch: (_g: any, s: any) => s.found }), { won: false, timed: true, lines: ['2 of 5 things'] }); assert.deepEqual(await of(6, { watch: (_g: any, s: any) => s.found }), { won: true, timed: true, lines: ['6 of 5 things'] });
      assert.deepEqual(await of(2, { watch: (g: any, s: any) => ({ score: s.found, lost: g.time > 3 }) }), { won: false, timed: false, lines: ['2 of 5 things'] }); assert.deepEqual(await of(2, { most: undefined, watch: (_g: any, s: any) => s.found }), { won: false, timed: false, lines: ['2 of 5 things'] });
    });
    test('are not won by a game that breaks down', async () => {
      const boom = (g: any): void => { if (g.time > 3) throw new Error('boom'); }, of = async (o: object, is: object): Promise<any> => { const r = await ride({ mode: 'moments', challenges: ['x'], spec: { build: (g: any) => ({ ...walks(g), found: 5 }), ...o, challenges: { x: is } } }); assert.deepEqual(r.problems, []); assert.equal(r.pages[0]!.errors.length, 1, 'said once'); const { won, score, target } = brief(r.results[0]); return { won, score, target }; };
      assert.deepEqual(await of({ update: boom }, { ...hold, kind: 'short', seconds: undefined, watch: undefined }), { won: false, score: 3, target: 150 }); assert.deepEqual(await of({}, { ...hold, watch: boom }), { won: false, score: 3, target: 10 });
      assert.deepEqual(await of({}, { ...find, watch: (g: any) => (g.time > 3 ? NaN : 2) }), { won: false, score: 2, target: 5 });
    });
  });

  test('a page that is hidden before the start plays with the others, and is seen by them', async () => {
    const spec = { build: (g: any) => walks(g), update: onward }; for (const from of [2, -2]) {
      let looks = 0, seen = 0; const r = await ride({ mode: 'ghost', n: 2, spec, limit: 14000, hides: { slot: 1, from }, during: (pages, now) => { if (now > 3 && now < 13) { looks++; if (pages[0]!.s.round.round.others().length) seen++; } } }), [a, b] = r.pages;
      assert.deepEqual(r.issues, []); assert.ok(b!.bench.tick > 800, `its world did ${b!.bench.tick} steps, hidden from ${from} s on`); assert.ok(seen === looks && looks > 400, `seen ${seen} times of ${looks}`); assert.ok(Math.abs(r.results[0].score - r.results[1].score) <= 1, JSON.stringify(r.results.map(brief))); void a;
    }
  });

  test('a page that is loaded again: seen where he is at once, and everybody looks right', async () => {
    const as = ['police_vest', 'man_denim_jacket', 'woman_cardigan'], car = (g: any, x: number): any => { g.world.add(slab(0, -0.51, 0, 900, 1, 900), { surface: 'asphalt' }); return g.vehicles.add('sedan_us', { at: [x, 60], facing: 0 }); }, him = (p: Page): any => p.s.run.player, mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    for (const [what, spec, off] of [
      ['on foot', (n: number) => ({ build: (g: any) => walks(g, [n * 2, 60], as[n]), update: onward }), 0.8],
      ['at the wheel', (n: number) => ({ controls: 'drive', build(g: any) { g.player.drive(car(g, n * 6)); return {}; }, update(g: any) { g.input.bot?.set('throttle', g.player.vehicle.speed < 9 ? 0.6 : 0); } }), 0.5],
      ['one walks, two drive', (n: number) => ({ controls: ['walk', 'drive'], build(g: any) { if (!n) return walks(g, [0, 60], as[0]); g.player.drive(car(g, n * 6)); return {}; }, update(g: any) { if (!n) onward(g); else g.input.bot?.set('throttle', g.player.vehicle.speed < 9 ? 0.6 : 0); } }), 0.6],
    ] as [string, (n: number) => any, number][]) {
      let back = -1; const wrong: number[] = [], gone: number[] = [];
      const r = await ride({ mode: 'ghost', n: 3, spec, limit: 34000, most: 70, during: (pages, now, again) => {
        if (back < 0) { if (now > 14) { back = now; again(1); } return; } if (!(pages[1]!.client.time() > 1500)) return; // his new world stands, and has been told about for a moment
        for (const p of pages) for (const q of pages) if (p !== q && p.s.round.ghosts) { const o = p.s.round.round.others().find((x: any) => x.who.id === q.id), at = him(q).vehicle?.position ?? him(q).position; if (o) wrong.push(Math.hypot(o.s[0] - at.x, o.s[2] - at.z)); else gone.push(now); }
      } });
      assert.deepEqual([r.issues, r.pages.map((p) => p.error), r.pages.flatMap((p) => [...p.thrown, ...p.errors])], [[], [null, null, null], []], what); assert.ok(wrong.length > 3000 && !gone.length, `${what}: measured ${wrong.length} times, nowhere to be seen ${gone.length} times`);
      assert.ok(mean(wrong) < off && Math.max(...wrong) < off * 2.5, `${what}: shown ${mean(wrong).toFixed(2)} m from where he is, at most ${Math.max(...wrong).toFixed(2)} m`);
      for (const p of r.pages) for (const q of r.pages) if (p !== q) { const is = ghosts(p).all.get(q.id).look, own = ghosts(q).look(); assert.deepEqual([is.ride, is.ride ? null : is.as], [own.ride, own.ride ? null : own.as], `${what}: ${p.id} sees ${q.id}`); }
    }
  });

  test('whoever is loaded again is told what the others look like, also while the round is counted down, and by somebody who is done already', async () => {
    const as = ['police_vest', 'man_denim_jacket'], drives = (g: any): void => { g.world.add(slab(0, -0.51, 0, 900, 1, 900), { surface: 'asphalt' }); g.player.drive(g.vehicles.add('sedan_us', { at: [8, 60], facing: 0 })); };
    for (const rides of [false, true]) for (const [when, at, done, loads] of [['two seconds before the start', -2, Infinity, 6], ['a moment before it', -0.5, Infinity, 6], ['in the first second', 0.6, Infinity, 6], ['while the first one is done already', 12, 5, 1]] as const) {
      const spec = (n: number) => ({ controls: ['walk', 'drive'], build(g: any) { if (n || !rides) walks(g, [n * 3, 60], as[n]); else drives(g); return {}; }, update(g: any) { if (n || !rides) onward(g); else g.input.bot?.set('throttle', g.player.vehicle.speed < 9 ? 0.6 : 0); if (!n && g.time > done) g.end({ won: true }); } }), what = `loaded again ${when}, the first one ${rides ? 'drives' : 'walks'}`;
      let back = false; const r = await ride({ mode: 'ghost', n: 2, spec, limit: 22000, most: 80, loads, during: (_pages, now, again) => { if (!back && now > at) { back = true; again(1); } } }); assert.deepEqual([r.issues, r.pages.map((p) => p.error), r.pages.flatMap((p) => [...p.thrown, ...p.errors])], [[], [null, null], []], what);
      for (const [p, q] of [[r.pages[0]!, r.pages[1]!], [r.pages[1]!, r.pages[0]!]] as const) { const o = ghosts(p).all.get(q.id), own = ghosts(q).look(); assert.deepEqual([o.guess, o.look.ride, o.look.ride ? null : o.look.as], [false, own.ride, own.ride ? null : own.as], `${what}: what ${p.id} knows of ${q.id}`); assert.ok(o.figure?.object.visible, `${what}: ${p.id} sees nobody`); }
      const said = r.pages[0]!.posts.filter((m) => m.type === 'send' && m.data?.k === 'look').length; assert.ok(said <= 4, `${what}: said ${said} times`);
    }
  });

  test('metres count from the first step to the last, whatever the screen shows of it; and a page that was loaded again and does not play yet when time is called says nothing', async () => {
    let way = 0; const walker = { build(g: any) { g.player.walk({ at: [0, 60], facing: 0, speed: 4 }); g.after(2, () => { way = 60 - g.player.position.z; g.end({ won: false }); }); return {}; }, update: onward }, short = await ride({ mode: 'parallel', spec: walker, limit: 4000 }); assert.ok(way > 7 && Math.abs(short.results[0].score - way) <= 0.6, `${short.results[0].score} of ${way.toFixed(1)} m`);
    const hop = { build(g: any) { g.player.walk({ at: [0, 0] }); return {}; }, update(g: any) { if (g.engine.tick === 62) g.player.warp([12, 0]); if (g.engine.tick === 63) g.player.warp([0, 0]); if (g.time > 1.5) g.end({ won: false }); } }; for (const hz of [30, 60]) assert.equal((await ride({ mode: 'parallel', hz, spec: hop, limit: 2500 })).results[0].score, 12, `${hz} pictures a second`);
    let gone = 0; const late = await ride({ mode: 'parallel', limit: 3000, spec: { build(g: any) { void g.player; g.cam.wall([80, 2, 0], [0, 0, 0]); g.after(0.05, () => g.player.walk({ at: [0, 0], speed: 6 })); g.after(2, () => { gone = -g.player.position.z; g.end({ won: false }); }); return {}; }, update: onward } }); assert.ok(gone > 8 && Math.abs(late.results[0].score - gone) <= 1, `put on his feet a moment later: ${late.results[0].score} of ${gone.toFixed(1)} m`);
    for (const at of [7, 5]) { // still being made, or counting down
      let back = false; const r = await ride({ mode: 'ghost', n: 2, spec: { build: (g: any) => walks(g), update: onward }, limit: 9000, loads: at === 7 ? 3 : 2, during: (_p, now, again) => { if (!back && now > at) { back = true; again(1); } } }); assert.deepEqual([r.issues, r.pages.flatMap((p) => [...p.thrown, ...p.errors])], [[], []]); assert.equal(r.results[1], null, 'a run of no metres in place of the one he had'); assert.ok(r.record.scores[1] > 5, JSON.stringify(r.record.scores));
    }
  });

  describe("other players' pages", () => {
    const spec = { build: (g: any) => walks(g, [0, 20], 'man_denim_jacket') }, bodies = (p: Page): any[] => p.s.run.scene.children.filter((o: any) => o.visible && o.getObjectByProperty('isSkinnedMesh', true)), kits = (p: Page): number => p.s.run.made.get('vehicles')?.fleet?.kits?.size ?? 0;
    test('may say what they like: nobody is thrown out for it, nobody stands about who is no ghost, and nothing piles up', async () => {
      const odd: [string, (i: number) => unknown][] = [
        ['a prototype', () => look({ as: '__proto__', hand: 'constructor' })], ['holds a car', () => look({ hand: 'sedan_us' })], ['holds a person', () => look({ hand: 'woman_cardigan', as: null })], ['rides a person', () => look({ ride: 'woman_cardigan' })], ['rides a wreck nobody knows', () => look({ ride: 'sedan_us|nonsense' })], ['rides thin air', () => look({ ride: 'air nothing' })],
        ['numbers, lists and nothing', (i) => [look({ as: 5, hand: [1], torch: {} }), { k: 'look' }, { k: null }, null, 7, 'x', [1, 2], [], [NaN], { k: 'look', as: 'x'.repeat(5000) }][i % 10]], ['somebody else in every message', (i) => look({ as: ['police_vest', 'woman_cardigan', 'soldier_desert', 'creature_tall', 'woman_long_hair'][i % 5] })], ['another car in every message', (i) => look({ ride: `sedan_us|${i}` })],
        ['another weapon in every message', (i) => look({ hand: ['pistol', 'rifle', 'bat', 'torch', 'grenade'][i % 5], torch: i % 2 ? 'torch' : null })], ['asks in every message', () => ({ k: 'who' })], ['frames from tomorrow and yesterday', (i) => [i % 2 ? 9e5 : 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
      ];
      for (const [what, words] of odd) {
        let i = 0, most = 0; const r = await ride({ mode: 'ghost', n: 2, spec, limit: 6000, during: ([a], now) => { if (now > 0.5 && now < 5.5) { says(a!, 1, words(i++)); most = Math.max(most, bodies(a!).length); } } }), [a] = r.pages;
        assert.deepEqual([a!.thrown, a!.errors, a!.error, r.record.status], [[], [], null, 'played'], what); assert.ok(a!.posts.filter((m) => m.type === 'send' && m.data?.k).length < 14, `${what}: he has answered all of it`); assert.ok(i > 200); assert.ok(most <= 2, `${what}: ${most} people stand there`); assert.ok(kits(a!) <= 1, `${what}: ${kits(a!)} models of cars`);
        for (const b of bodies(a!)) if (b !== a!.s.run.player.person?.object) assert.ok(b.userData.haunts, `${what}: somebody stands there who is no ghost`);
        const o = ghosts(a!).all.get(1), all = [...o.kept.values()].filter(Boolean); assert.ok(all.length <= 3, `${what}: ${all.length} figures are kept for one player`); let things = 0; for (const f of all) f.object.traverse(() => { things++; }); assert.ok(things < 700, `${what}: ${things} things hang on him`);
      }
    });
    test('while this one loads as well', async () => {
      const r = await ride({ mode: 'ghost', n: 3, spec, limit: 5000, prepare: (p) => { const warm = p.bench.warmUp; p.bench.warmUp = async () => { for (let i = 0; i < 40; i++) await new Promise((ok) => setImmediate(ok)); await warm(); }; }, during: (pages, now) => { if (now < 0) for (const p of pages.slice(0, 2)) says(p, 2, look({ hand: 'man_denim_jacket' })); } });
      assert.deepEqual([r.issues, r.pages.flatMap((p) => p.thrown), r.pages.map((p) => p.error)], [[], [], [null, null, null]]); assert.ok(r.results.every(Boolean));
    });
  });

  test('another weapon, a lamp, a car: he changes what he holds and not his body, and what he was before is there again', async () => {
    const at: Record<string, any> = {}, see = (p: Page): any => { const o = ghosts(p).all.get(1), f = o.figure; return { figure: f, right: f?.p?.holding('right')?.name ?? null, left: f?.p?.holding('left')?.name ?? null, ride: o.look.ride, all: o.kept.size, ghost: !f?.p || [f.p.holding('right'), f.p.holding('left')].every((h: any) => !h || !!h.userData.haunts) }; };
    const spec = (n: number) => ({ controls: ['shooter', 'drive'], build(g: any) { const c = g.vehicles.add('sedan_us', { at: [4, 60], facing: 0 }); walks(g, [n * 3, 60], ['police_vest', 'man_denim_jacket'][n]); if (n) { g.weapons.give('pistol'); g.weapons.give('rifle'); g.after(2, () => g.weapons.give('pistol')); g.after(4, () => g.weapons.give('rifle')); g.after(6, () => g.player.drive(c)); g.after(8, () => g.player.walk({ at: [2, 50] })); } return {}; } });
    const r = await ride({ mode: 'ghost', n: 2, spec, limit: 11000, during: ([a], now) => { for (const t of [1.5, 3.5, 5.5, 7.5, 9.8]) if (now > t) at[t] ??= see(a!); } }); assert.deepEqual([r.issues, r.pages.flatMap((p) => [...p.thrown, ...p.errors]), r.pages.map((p) => p.error)], [[], [], [null, null]]);
    assert.deepEqual([1.5, 3.5, 5.5, 9.8].map((t) => at[t].right), ['rifle', 'pistol', 'rifle', 'rifle']); assert.ok([1.5, 3.5, 5.5, 9.8].every((t) => at[t].figure === at[1.5].figure && at[t].ghost), 'the same man all the time, and what he holds is as much of a ghost as he is');
    assert.match(at[7.5].ride, /^sedan_us/); assert.notEqual(at[7.5].figure, at[1.5].figure); assert.deepEqual([1.5, 7.5, 9.8].map((t) => at[t].all), [1, 2, 2], 'and nobody else is kept for him');
  });

  test('at the wheel of a boat he is a boat: a copy of the one of that name that lies in one\'s own world, where his is', async () => {
    let near = Infinity, turned = 0, ride_ = '', shown: any = null; const spec = (n: number) => ({ controls: ['walk', 'drive'], build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves: 0.3 }); const b = new Boat(g, 'boat_lab', BOATS.fishing, model(BOATS.fishing), { at: [n * 30, 0], facing: 0 }); b.enters(); g.vehicles.boats.push(b); g.player.walk({ at: b.spot([0.7, 4]), facing: 0 }); if (n) g.after(1.5, () => { g.player.drive(b); g.run(function* () { for (;;) { g.input.bot.set('throttle', 1); g.input.bot.set('steer', 0.6); yield 0; } }); }); return { b }; } });
    const r = await ride({ mode: 'ghost', n: 2, spec, limit: 14000, during: ([a, b], now) => { if (now < 8) return; const o = ghosts(a!).all.get(1), his = (b!.s as any).state.b; ride_ = o.look.ride; shown = o.figure?.object; if (!shown?.visible) return; near = Math.min(near, shown.position.distanceTo(his.object.position)); turned = Math.max(turned, shown.quaternion.angleTo(a!.s.run.scene.quaternion)); } });
    assert.deepEqual([r.issues, r.pages.flatMap((p) => [...p.thrown, ...p.errors]), r.pages.map((p) => p.error)], [[], [], [null, null]]); assert.equal(ride_, 'sea boat_lab'); assert.ok(shown.userData.haunts || shown.name === 'ghost', 'a ghost'); assert.ok(shown.children.length > 5, 'all of it'); assert.ok(near < 1.5, `${near.toFixed(1)} m from his`); assert.ok(turned > 0.2, `turned ${turned.toFixed(2)}`);
  });
  test('and one that is nowhere in one\'s own world is drawn as it comes from the library', async () => {
    const shown: string[] = [], spec = (n: number) => ({ controls: ['walk', 'drive'], build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves: 0.3 }); const scene = model(BOATS.rescue), item = { id: 'boat_lab', kind: 'boat', data: BOATS.rescue }; g.assets.source.items.boat_lab = item; g.assets.ready.set('boat_lab', { item, scene }); if (!n) { g.player.walk({ at: [0, -1.4, 20] }); return {}; } const b = g.vehicles.add('boat_lab', { at: [30, 0] }); g.player.walk({ at: b.spot([0, 1]) }); g.after(1.5, () => g.player.drive(b)); return {}; } });
    const r = await ride({ mode: 'ghost', n: 2, spec, limit: 9000, during: ([a], now) => { if (now < 5) return; const o = ghosts(a!).all.get(1), f = o.figure?.object; shown.push(`${o.look.ride}, ${f ? `${f.visible ? 'seen' : 'unseen'}, ${f.children.length} pieces` : 'nothing but his name'}`); } });
    assert.deepEqual([r.issues, r.pages.flatMap((p) => [...p.thrown, ...p.errors]), r.pages.map((p) => p.error)], [[], [], [null, null]]); assert.match(shown.at(-1)!, /^sea boat_lab, seen, ([5-9]|\d\d) pieces$/);
  });
  test('nor does what stands on one\'s own deck stand on his, and he is there though one\'s own boat is not drawn just now', async () => {
    const shown: (readonly [string, number, number])[] = [], pieces = (o: any): number => { let n = 0; o.traverse((c: any) => { if (c.isMesh) n++; }); return n; }, spec = (n: number) => ({ controls: ['walk', 'drive'], build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves: 0.3 }); const scene = model(BOATS.rescue), item = { id: 'boat_lab', kind: 'boat', data: BOATS.rescue }; g.assets.source.items.boat_lab = item; g.assets.ready.set('boat_lab', { item, scene }); const b = g.vehicles.add('boat_lab', { at: [n * 30, 0] }); for (let i = 0; i < 9; i++) g.world.add(slab(0, 0, 0, 0.1, 0.1, 0.1), { at: b.spot([0, 1 - i * 0.2]) }); if (!n) b.object.visible = false; g.player.walk({ at: n ? b.spot([0, 1]) : [0, -1.4, 20] }); if (n) g.after(1.5, () => g.player.drive(b)); return { whole: pieces(scene) }; } });
    await ride({ mode: 'ghost', n: 2, spec, limit: 9000, during: ([a], now) => { if (now < 5) return; const o = ghosts(a!).all.get(1), f = o.figure?.object; if (f) shown.push([o.look.ride, f.children.length, (a!.s as any).state.whole]); } }); const [name, has, whole] = shown.at(-1)!; assert.equal(name, 'sea boat_lab'); assert.equal(has, whole, 'pieces of his boat, and of one from the library');
  });
  test('a card that cannot keep up gets lighter light in the round, once and for all of it', async () => {
    const spec = { build: (g: any) => walks(g) }, of = async (hz: number, o: Partial<Plan> = {}): Promise<number[]> => (await ride({ mode: 'parallel', spec, hz, limit: 20000, ...o })).pages[0]!.lighter;
    for (const hz of [30, 15, 7]) { const [first, ...more] = await of(hz, { prepare: (p) => { p.card = 1100 / hz; } }); assert.ok(first !== undefined && first < 9 && !more.length, `${hz} pictures a second: ${first} s`); }
    for (const hz of [60, 50, 30]) assert.deepEqual(await of(hz), [], `a screen that shows ${hz} pictures a second is no slow card`);
    // the screen goes on at its own pace, whatever the card can do: what counts is how often a picture gets there
    for (const card of [120, 66, 33]) { const [first, ...more] = await of(60, { prepare: (p) => { p.card = card; } }); assert.ok(first !== undefined && first < 9 && !more.length, `${card} ms for a picture: ${first} s`); } assert.deepEqual(await of(60, { prepare: (p) => { p.card = 14; } }), []);
  });

  test('the title finds it out as well, and its world stays: nobody waits for it to be built again', async () => {
    for (const [card, low] of [[60, true], [12, false]] as const) {
      const C = makeClock(), undo = useClock(C); let free = 0; try {
        const { s, bench } = sessionOf({ build: (g: any) => walks(g) }), z = s as any; Object.assign(bench, { due: true, draw: () => Promise.resolve() }); bench.device.queue.onSubmittedWorkDone = () => { free = Math.max(free, C.T) + card; return new Promise((ok) => { C.setTimeout(ok, free - C.T); }); };
        z.screens = { show() {}, frame() {}, loading() {}, scene: () => null }; await s.begin(true); z.looping = true; for (let i = 0; i < 60 * 9; i++) { z.turn(C.T + 1000); await C.advance(1000 / 60); } assert.deepEqual([bench.low, s.phase, s.count], [low, 'title', 1], `${card} ms for a picture`);
      } finally { undo(); }
    }
  });
  test('in a round the desk may play before anybody has touched the page', () => { const g = globalThis as any, was = g.AIHub; try { delete g.AIHub; assert.equal(Desk.allowed, false); g.AIHub = { active: true }; assert.equal(Desk.allowed, true); g.AIHub = { active: false }; assert.equal(Desk.allowed, false); } finally { g.AIHub = was; } });
});
