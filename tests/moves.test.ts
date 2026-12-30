// The catalogue of movements holds to what it says: every record is complete, everything it names is there, its line of code runs on the bare stage, its recording really plays, and nobody jumps, slides or misses while it does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { type Move, MOVES, SETS } from '../engine/src/people/moves/index.ts';
import { searchMoves } from '../engine/src/people/moves/search.ts';
import { SMALL } from '../engine/src/people/small.ts';
import { check, ready } from '../tools/moves/check.ts';
import { clips, lab, load, slab } from '../tools/moves/bench.ts';
import { lines, NAMES } from '../tools/moves/lines.mjs';
import { codeOf, namesIn } from '../tools/moves/stage.ts';
import { LIBRARY } from '../tools/moves/things.ts';

const all = Object.entries(MOVES), list = (s: string | undefined): string[] => (s ?? '').split(' ').filter(Boolean), recordings = (m: Move): string[] => [m.m, m.f, ...(m.then ?? []), ...(m.leaves ?? []), ...(m.rests ?? []), ...(m.ways ?? []).flat(), ...((m as { enters?: string[][] }).enters ?? []).flat(), m.duet?.m, m.duet?.f].filter((x): x is string => !!x);

describe('the catalogue of movements', () => {
  test('says of each what one sees, in its own words, and where else people look for it', () => {
    for (const [name, m] of all) { assert.match(name, /^[a-z][a-z0-9_]*$/, name); assert.ok(m.about.length > 8 && m.about.length < 170, `${name}: about "${m.about}"`); assert.ok(list(m.also).length >= 3, `${name}: also has ${list(m.also).length} words`); assert.ok(SETS[m.set], `${name}: set ${m.set}`); const twice = list(m.also).filter((w, i, l) => l.indexOf(w) !== i); assert.ok(twice.length < 3, `${name}: also says twice: ${twice.join(' ')}`); }
  });
  test('names only movements, recordings and things that are there', async () => {
    await ready(['walk']); const known = new Set([...clips.values()].flat().map((c) => c.name)), wrong: string[] = [];
    for (const [name, m] of all) { for (const c of recordings(m)) if (!known.has(c)) wrong.push(`${name}: no recording ${c}`); for (const n of [...list(m.before), ...list(m.after), ...(m.catches ? [m.catches] : [])]) if (!MOVES[n]) wrong.push(`${name}: no movement ${n}`); if (m.thing && !LIBRARY[m.thing] && !(m.thing in SMALL)) wrong.push(`${name}: no thing ${m.thing}`); for (const n of namesIn(codeOf(name, m))) if (!NAMES.includes(n) && !/^(yield|act|const|let|true|false|null|new|held)$/.test(n) && !new RegExp(`(?:const|let) ${n}\\b`).test(codeOf(name, m))) wrong.push(`${name}: its line of code speaks of ${n}`); }
    assert.deepEqual(wrong, []);
  });
  test('stands in BACKLOT line by line as it is in the records', () => { const f = path.join(import.meta.dirname, '../games/backlot/lines.ts'); assert.equal(fs.readFileSync(f, 'utf8'), lines(), 'run node tools/moves/lines.mjs'); });
  test('finds by its own name whatever it has', () => { const lost = all.filter(([name]) => !searchMoves(name.replaceAll('_', ' '), 6).some((h) => h.name === name)).map(([n]) => n); assert.deepEqual(lost, []); });
});
/** What is as it is for a reason: how much more of it than usual, and why. */
const LET: Record<string, { jolt?: number; slide?: number; sinks?: number; short?: number; why: string }> = {
  shot_down_wall: { slide: 24, why: 'his feet slip away before him as he slides down the wall' }, tumble_down_stairs: { jolt: 4, why: 'he falls, and comes round from it' },
  load_boot: { jolt: 4, slide: 10, short: 21, why: 'a lid that stands open is over her head: her hand reaches for it, and it falls shut past her' }, unload_boot: { slide: 10, short: 21, why: 'the same lid' },
  slap: { jolt: 6, short: 13, why: 'a blow is a jolt, and the hand goes on past the cheek' }, beat_wall: { jolt: 5.5, why: 'fists that hit a wall stop' }, scratch: { jolt: 5, why: 'claws across a face' }, help_wounded: { jolt: 5, why: 'he drops to his knees beside him' }, knock_out: { jolt: 4.5, why: 'a blow' }, punch_face: { jolt: 4.5, why: 'a blow' }, get_up_fast: { jolt: 4, why: 'off the ground in one leap' }, crawl_wounded: { jolt: 4, why: 'he drags himself along by his hands' },
  hit: { jolt: 4, why: 'is hit' }, hit_head: { jolt: 4, why: 'is hit' }, belly_flop: { jolt: 4, why: 'lands on his belly' }, cover_low: { jolt: 4, why: 'throws himself behind it' }, arrest: { jolt: 4, why: 'an arm is wrenched back' }, wounded: { jolt: 4, why: 'falls' }, knock: { jolt: 4, why: 'knuckles stop at the door' }, fall: { jolt: 4, why: 'the ground stops him' },
  escort: { slide: 19, why: 'is pushed along and stumbles' }, spar_kicks: { slide: 14, why: 'the standing foot turns under a kick' }, shove_behind: { slide: 12, why: 'is pushed off his feet' }, kick_spin: { slide: 10, why: 'the standing foot turns under a kick' }, fend_off: { slide: 10, why: 'is driven back' }, spar: { slide: 10, why: 'the standing foot turns under a kick' }, blind_mans_buff: { slide: 12, why: 'feels his way with his feet' }, dance_flagman: { jolt: 3.8, why: 'throws both arms up as he begins' }, dance_swing: { jolt: 3.2, why: 'one foot crosses the other on the way to his place' }, breakdance: { jolt: 3.6, why: 'drops to the ground' }, breakdance_fall: { jolt: 3.9, why: 'falls out of it' }, punch_belly: { jolt: 4, why: 'a blow' }, knee_slide: { slide: 90, why: 'slides along on his knees: that is what it is' }, bonnet_slide: { jolt: 4.5, why: 'lands out of a run and runs on' },
};
describe('every movement on the bare stage', () => {
  for (const set of Object.keys(SETS)) test(`${set}: runs by its line of code, plays what it names, and nothing jumps, slides or misses`, async (t) => {
    const names = all.filter(([, m]) => m.set === set).map(([n]) => n); if (!names.length) return t.skip('nothing in it'); await ready(names); const wrong: string[] = [];
    for (const n of names) {
      const r = check(n), m = MOVES[n]!, l = LET[n] ?? { why: '' }; if (r.error) { wrong.push(`${n}: ${r.error.split('\n')[0]}`); continue; } if (!r.played && (m.m || m.keys) && !m.order) wrong.push(`${n}: its recording was never seen at work`);
      if (r.jolt.by > (l.jolt ?? 3)) wrong.push(`${n}: ${r.jolt.of} jumps at ${r.jolt.at.toFixed(2)} s (${r.jolt.by.toFixed(1)})`); if (r.slide.by > (l.slide ?? 9)) wrong.push(`${n}: a foot slides ${r.slide.by.toFixed(1)} cm at ${r.slide.at.toFixed(2)} s`); if (r.short.by > (l.short ?? 12)) wrong.push(`${n}: ${r.short.of} stays ${r.short.by.toFixed(0)} cm short at ${r.short.at.toFixed(2)} s`);
    }
    assert.deepEqual(wrong, []);
  });
});
describe('two of them', () => {
  test('come through a door together, whoever walks with whom: the other one falls in behind where it is narrow', async () => {
    const ways = ['hand_in_hand', 'arm_in_arm', 'arm_round', 'walk_together', 'lead_by_hand', 'lead_by_arm']; await load(); await ready(ways); for (const name of ways) {
      const l = lab(7, true); for (const x of [-2.475, 2.475]) l.g.world.add(slab(x, 1.3, -2, 4, 2.6, 0.2)); const a = l.people.add('woman_cardigan', { at: [0.4, 1], facing: 0, name: 'Dana' }), b = l.people.add('man_denim_jacket', { at: [-0.4, 1.1], facing: 0, name: 'Rick' }); l.run(0.5);
      const d = (a as any).act(name, { with: b, to: [0, -6] }); for (let t = 0; !d.done && t < 25; t += 0.25) l.run(0.25); assert.ok(d.done, `${name}: not there after 25 s`); assert.ok(a.position.z < -5 && b.position.z < -4.4, `${name}: they stand at ${a.position.z.toFixed(1)} and ${b.position.z.toFixed(1)}`);
    }
  });
  test('who gets up from a table stays on his feet', async () => {
    for (const name of ['leave_table', 'leave_table_right', 'stand_up']) { await ready([name]); let low = 9; const r = check(name, { watch: (t, people) => { const p = people[0]!; if (p.busy === 'stand') low = Math.min(low, p.joint('hips').getWorldPosition(p.position.clone()).y); } }); assert.equal(r.error, null); assert.ok(low < 9 && low > 0.8, `${name}: his hips are at ${low.toFixed(2)} m afterwards`); }
  });
});
