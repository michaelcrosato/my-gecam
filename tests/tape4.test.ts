// What a stranger found in TAPE 4 when he had been caught in the last run: where one goes on with the car keys, and what still follows from there.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';
import { listen } from '../tools/lib/voices.mjs';

const gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined, KEYS = { from: { found: 5, tape: 200, battery: 0.6 } };

describe('TAPE 4 by ear', { timeout: gpu ? 2400000 : 600000 }, () => {
  test('what Sam whispers right beside his own microphone stands above leaves and steps', async () => {
    const s = await Stage.open(path.join(import.meta.dirname, '../games/tape4'), { gpu, width: 320, height: 240 }); try {
      await s.call('begin', true, 1); const { heard } = await listen(s, { from: 1, to: 20 }), his = heard.filter((h: any) => h.speech && /^"(Nell\?|Their|Orange)/.test(h.what)), say = heard.filter((h: any) => h.speech).map((h: any) => `${h.what} ${h.db} dB, ${h.above} above the rest`).join('; ');
      assert.ok(his.length >= 2, say); for (const h of his) assert.ok(h.above >= 6, `a whisper that drowns: ${say}`);
    } finally { await s.close(); }
  });
});

describe('TAPE 4 with the car keys', { timeout: gpu ? 2400000 : 600000 }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(import.meta.dirname, '../games/tape4'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** What the game says, in the page. `hand`: nobody plays, but somebody holds a button. */
  const is = <T>(fn: (g: any, s: any, hand: any) => T): Promise<T> => s.page.eval(`((f) => { const x = gecam.session; return f(x.run, x.state, x.input.bot); })(${fn})`);

  test('after a death one stands before the open door, and has only to walk on', async () => {
    for (const how of [KEYS, { challenge: 'get-out' }]) {
      await s.call('begin', false, 1, false, how); await s.call('advance', 0.3, 0); const what = JSON.stringify(how);
      assert.equal(await is((g, s) => s.house.roomAt(g.player.position)), 'child', what); assert.ok((await is((_g, s) => s.house.door('landing', 'child').angle)) > 80, `${what}: the door stands in the way`);
      await is((_g, _s, hand) => void hand.vector('move', 0, 1)); await s.call('advance', 1.8, 0); await is((_g, _s, hand) => void hand.vector('move', 0, 0)); assert.notEqual(await is((g, s) => s.house.roomAt(g.player.position)), 'child', `${what}: he does not get out`);
    }
  });
  test('it comes from there on as well: whoever stands still outside is caught within 20 seconds', async () => {
    await s.call('begin', false, 1, false, KEYS); await s.call('advance', 0.5, 0); await is((g) => void g.player.warp([-53.5, -67.5], 60)); await s.call('advance', 5, 0); assert.equal(await is((_g, s) => !!s.hunt && s.it.object.visible), true, 'what hunts him cannot be seen'); const from = 0.5, st = await s.call('advance', 17, 0);
    assert.equal(st.over?.won, false, `after ${st.time.toFixed(1)} s it is ${await is((_g, s) => Math.round(s.hunt?.distance ?? -1))} m away`); const at = st.journal.find((q: any) => /^caught/.test(q[1]))?.[0]; assert.ok(at - from < 20, `caught after ${at} s`);
  });
  test('in get-out it leaves the closet: whoever stands still has it upon him before the time is up', async () => {
    await s.call('begin', false, 1, false, { challenge: 'get-out' }); const st = await s.call('advance', 9, 0); assert.ok(st.over && !st.over.won, `after ${st.time.toFixed(1)} s it is at ${await is((_g, s) => s.it.position.toArray().map((x: number) => x.toFixed(1)).join(', '))}`);
  });
});
