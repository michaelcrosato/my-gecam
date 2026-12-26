// What the others see of people in one shared world: how somebody stands is decided on one copy, and told.
import { load, share } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { slab } from './seats-lab.ts';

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
