// What the others see of people in one shared world: how somebody stands is decided on one copy, and told.
import { load, share } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { lens } from './helpers/lens.ts';
import { play, slab, V } from './seats-lab.ts';

before(load);
describe('how somebody stands is the same on every copy', () => {
  test('hands on hips, a man against a wall who gets up again, somebody who dances, somebody who sits', async () => {
    const seen: Record<string, any[]> = {}, at: Record<string, number> = { stands: 5, later: 9 };
    const r = await share({ n: 2, play: 10, spec: { controls: 'shooter', build(g: any) {
      g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); g.world.add(slab(6, 1.5, -8.2, 3, 3, 0.2), { surface: 'plaster' }); const s: any = {}, man = (n: string, x: number, z = -8) => (s[n] = g.people.add('man_denim_jacket', { at: [x, z], facing: 180, name: n }));
      for (const [i, n] of ['hands_on_hips', 'hands_in_pockets', 'hands_behind', 'arms_folded', 'dance'].entries()) man(n, -10 + i * 2); man('lean', 6, -7.6); g.world.add(slab(12, 0.22, -8, 1, 0.44, 0.5), { surface: 'wood' }); man('sit', 12, -7.4);
      g.run(function* () { yield 1; for (const n in s) s[n].act(n, n === 'sit' ? {} : { loop: true }); yield 6 - g.time; s.hands_behind.act('hands_on_hips', { loop: true }); s.lean.goTo([6, -3]); s.arms_folded.stop(); }); return s;
    } }, each(all, t) { for (const k in at) if (!seen[k] && t >= at[k]) seen[k] = all.map((c) => Object.fromEntries(Object.entries<any>((c.session as any).state).map(([n, p]) => [n, { wish: p.body.stance.wish, arms: p.body.stance.arms, on: p.body.stance.on, leaning: p.leaning, support: p.body.stance.support, leans: p.body.stance.leaning }]))); } });
    assert.deepEqual([...r.errors, ...r.fails], []); const [[A, B], [C, D]] = [seen.stands, seen.later]; for (const [n, wish] of [['hands_on_hips', 'hips'], ['hands_in_pockets', 'pockets'], ['hands_behind', 'back'], ['arms_folded', 'folded']]) assert.deepEqual([A[n].arms, B[n].wish, B[n].arms, B[n].on], [wish, wish, wish, true], n);
    assert.ok(A.lean.leaning && B.lean.leaning && A.lean.leans > 0.9 && B.lean.leans > 0.9, 'he leans on both'); assert.equal(B.lean.support.side, A.lean.support.side); assert.ok(Math.abs(B.lean.support.gap - A.lean.support.gap) < 0.01); assert.deepEqual([A.dance.on, B.dance.on, A.sit.on, B.sit.on], [false, false, false, false], 'whoever dances does it with his arms, and nobody sits with his hands on his hips');
    assert.deepEqual([D.hands_behind.wish, D.hands_behind.arms, D.lean.leaning, D.lean.support, D.arms_folded.wish], ['hips', 'hips', false, null, null], 'and it ends there as it ends here'); assert.ok(D.lean.leans < 0.1 && !C.lean.leaning);
  });
});

test('what one hears of a movement is heard on every copy, each clap once and from the same take, and a laugh breaks off on all of them', async () => {
  const TAKES: Record<string, number[][]> = { hand_clap: [[0, 0.2], [0.3, 0.2], [0.6, 0.2], [0.9, 0.2]], laugh_long_man: [[0, 3], [3, 3]] }, heard: string[][] = [[], []]; let first = true; const r = await share({ n: 2, play: 8, spec: { build(g: any) {
    const { has, get } = g.assets; g.assets.has = (id: string) => id in TAKES || has.call(g.assets, id); g.assets.get = (id: string, ...o: unknown[]) => (id in TAKES ? { seconds: 6, info: { takes: TAKES[id] } } : get.call(g.assets, id, ...o));
    g.player.walk({ at: [0, 0] }); const joe = g.people.add('man_denim_jacket', { at: [2, -5], facing: 180 }); g.run(function* () { yield 1; joe.act('clap'); yield 4; joe.act('laugh'); yield 1.6; joe.stop(); }); return { joe };
  } }, each(all) { if (first) { first = false; all.forEach((c, i) => c.run.common.set('sound', new Proxy({ play(id: string, o: any) { if (id in TAKES) heard[i]!.push(`${id} ${o?.take}`); return { done: false, stop() { if (id in TAKES) heard[i]!.push(`${id} stops`); } }; } } as any, { get: (o, k) => o[k] ?? (() => undefined) }))); } } });
  assert.deepEqual([...r.errors, ...r.fails], []); assert.ok(heard[0]!.filter((h) => /^hand_clap/.test(h)).length > 6, `${heard[0]!.join(', ')}`); assert.equal(heard[0]!.filter((h) => /^laugh_long_man \d/.test(h)).length, 1); assert.ok(heard[0]!.includes('laugh_long_man stops')); assert.deepEqual(heard[1], heard[0], 'they hear something else');
});

describe('what one copy has begun does not go on there against the word of the other', () => {
  test('a walk of the first moment is over when he stands, another body has no head before its own lens either, and a crowd runs from every shot', async () => {
    let shot = false; const r = await share({ n: 2, play: 6, spec: { controls: 'shooter', build(g: any) {
      g.engine.view.camera = lens().camera; g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.cam.held('head'); for (const p of g.players) p.weapons.give('pistol'); const [a, b] = [3, 9].map((x) => g.people.add('woman_cardigan', { at: [x, -6] })), first = a.goTo([3, -8]);
      g.after(1, () => b.goTo([9, -30])); g.after(2, () => g.players[1].walk({ at: [5, 0], as: 'man_denim_jacket' })); g.people.crowd({ area: { round: [-9, -9], radius: 3 }, count: 6, doing: 'stand', ids: ['man_denim_jacket'] }); return { a, b, first };
    } }, each(all, t) { if (!shot && t >= 3) { shot = true; all[1]!.session.input.bot.press('fire', 0.05); } } });
    assert.deepEqual([...r.errors, ...r.fails], []); for (const c of r.copies) { const { a, b, first } = (c.session as any).state, me = c.run.players[c.id]; assert.deepEqual([a.busy, first.done, b.busy], ['stand', true, 'walk'], c.key); assert.ok(me.person.body.blobs.headless, `${c.key} looks at the inside of his own head`); assert.equal(c.run.people.crowds[0].members.filter((m: any) => m.flee > 0).length, 6, `${c.key}: they stay calm`); }
  });
  test('what somebody takes into his hands is solid nowhere any more: nobody runs into it where it stood, and it throws nobody about; and all see it in his hand', async () => {
    const r = await share({ n: 2, play: 5, spec: { controls: 'walk', build(g: any) {
      g.world.add(slab(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); const still = g.world.add(slab(5, 0.2, -2, 0.4, 0.4, 0.4), { surface: 'wood' }), moves = g.world.add(slab(3, 0.25, -2, 0.5, 0.5, 0.5), { surface: 'wood', moves: true }), [a, b] = [5, 3].map((x) => g.people.add('man_denim_jacket', { at: [x, -1], facing: 0 })) as any[];
      g.after(0.3, () => { a.hold(still); a.goTo([8, -8]); b.hold(moves); b.goTo([3, -6]); }); return { a, b, still, moves };
    } } });
    assert.deepEqual([...r.errors, ...r.fails], []); for (const c of r.copies) { const { a, b, still, moves } = (c.session as any).state; assert.ok(!c.run.world.ray(V(5, 0.2, 1), V(0, 0, -1), 5, { people: false }), `${c.key}: it still stands there`); assert.ok(a.holding() === still && b.holding() === moves, c.key); assert.ok(Math.hypot(b.position.x - 3, b.position.z + 6) < 1, `${c.key}: he is at ${b.position.toArray().map((x: number) => x.toFixed(1))}`); }
  });
  test('whoever is held still by a scene puts out no fire, on whatever machine he plays', async () => {
    const r = await share({ n: 2, play: 4, spec: { controls: 'shooter', build(g: any) { g.player.walk({ at: [0, 0] }); for (const p of g.players) { p.warp([p.n * 12, 0], 0); p.weapons.give('extinguisher'); p.frozen = true; g.fx.stream('fire', [p.n * 12, 1.4, -3]); } return {}; } }, each(all, t) { if (t > 1) for (const c of all) c.session.input.bot.set('fire', true); } });
    assert.deepEqual([...r.errors, ...r.fails], []); for (const c of r.copies) assert.deepEqual([c.run.fx.streams.map((s: any) => s.rate), c.run.players.map((p: any) => p.weapons.now.charge)], [[1, 1], [1, 1]], c.key);
  });
});

test('whoever plays without a body of his own is told with the gun in his hands, and his sights look past the figure that stands for him', async () => {
  const l = await play({ controls: 'shooter', together: 'split-screen co-op 2', build(g: any) { g.world.add(slab(0, 5.5, 1.1, 10, 1, 2)); g.player.walk({ at: [0, 6, 0.11] }); g.player.weapons.give('rifle'); return {}; } }, { way: 'split-screen co-op' }), [a, b] = l.run.players, told: any[] = []; b.warp([8, 0]); l.go(1);
  l.run.people.on('shot', (e: any) => told.push([e.who === a.double, e.armed, e.holding])); b.weapons.fire('pistol', V(0, 7.25, -4), V(0, 0, 1), b); b.weapons.blast(V(0, 6.5, 2.4), 0.3, b); assert.deepEqual(told, [[true, true, 'rifle'], [true, true, 'rifle']]);
  l.hold(1, 'aim', true); l.hold(1, 'crouch', true); a.pitch = -80; l.go(0.5); a.pitch = -80; l.go(0.2); assert.ok(a.cam.focused > 5, `focused at ${a.cam.focused} m, and the ground is 7 m down`);
});
