// What stands in the picture while friends wait for a challenge to begin: people and cameras where they belong, and the clock at nought.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { load, play } from './seats-lab.ts'; // before the engine: see there

before(load);
const spec = (skip?: number) => ({
  controls: 'walk', build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.run(function* () { g.cam.cut(() => { g.player.warp([30, -20], 90); g.cam.film(g.player.person, { style: 'documentary', distance: 3.6 }); }); }); return { steps: 0 }; },
  update(_g: any, s: any) { s.steps++; }, challenges: { there: { kind: 'medium', seconds: 4, verb: 'find', goal: 'Find it', lasts: true, ...(skip === undefined ? {} : { skip }) } },
});
describe('a challenge opens', () => {
  for (const skip of [undefined, 0.5]) test(`${skip ?? 0} s after it was built, and lasts as long as it says from then on`, async () => {
    const p = await play(spec(skip)), s = p.session as any; s.scene = { challenge: 'there' }; await s.begin(false, 1); const run = s.run, t = s.trial; assert.ok(Math.abs(run.time - (skip ?? 0)) < 0.05, `${run.time}`); assert.equal(t.over, null);
    const seen = run.cam.inFrame(run.player.position.clone().setY(1.2), { seen: false }); assert.equal(!!seen, !!skip, 'a cut in the first step has not reached the lens yet; half a second later it has'); assert.ok(run.player.speed < 0.05);
    let left = 0; while (!t.over && left < 60 * 9) { s.step(); left++; } assert.ok(Math.abs(left / 60 - 4) < 0.05, `it lasted ${(left / 60).toFixed(2)} s`); assert.deepEqual([t.over.won, t.over.score, t.over.target], [true, 4, 4]);
  });
  test('no longer than two seconds, and it says so', async () => { await assert.rejects(async () => { const p = await play(spec(5)); void p; }, /skip is 5/); });
});
