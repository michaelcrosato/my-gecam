// The catalogue of movements holds to what it says: every record is complete, everything it names is there, its line of code runs on the bare stage, its recording really plays, and nobody jumps, slides or misses while it does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Box3, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import { type Move, MOVES, SETS } from '../engine/src/people/moves/index.ts';
import { plays as atWork } from '../engine/src/people/moves/playing.ts';
import { searchMoves } from '../engine/src/people/moves/search.ts';
import { J } from '../engine/src/people/rig.ts';
import { SMALL } from '../engine/src/people/small.ts';
import { check, Measure, ready } from '../tools/moves/check.ts';
import { clips, DT, lab, load, slab } from '../tools/moves/bench.ts';
import { lines, NAMES } from '../tools/moves/lines.mjs';
import { codeOf, furnish, namesIn } from '../tools/moves/stage.ts';
import { LIBRARY, propsOn } from '../tools/moves/things.ts';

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
test('what goes round goes round without a leap: its end goes over into its beginning, and hands stay on the shovel, the wall and the receiver; with nothing there to push nobody leaves his hands behind', async () => {
  const names = ['dig', 'direct_traffic', 'paint_wall', 'shield_from_rain', 'vacuum', 'phone_listen', 'trolley'], wrong: string[] = []; await ready(names);
  for (const n of names) {
    const m = MOVES[n]!, l = lab(3, true); propsOn(l.g); const env: Record<string, unknown> = { g: l.g }, joe = l.people.add('man_denim_jacket', { at: [0, 0], facing: 180 }), c = [...clips.values()].flat().find((x) => x.name === m.m)!; env.joe = joe; if (n !== 'trolley') furnish(l.g, m, new Set(), env as never); l.run(0.6); joe.act(n, { loop: true }); l.run(1.5);
    const M = new Measure(l.g, [joe]), round = (c.seconds - (m.from ?? 0)) / (m.speed ?? 1); for (let t = 0; t < Math.min(round + 2, 40); t += DT) { M.begin(); l.run(DT); M.end(t); } if (M.r.jolt.by > 4) wrong.push(`${n}: ${M.r.jolt.of} leaps ${M.r.jolt.by.toFixed(1)} at ${(M.r.jolt.at + 1.5).toFixed(1)} s, a round is ${round.toFixed(1)} s`);
  }
  assert.deepEqual(wrong, []);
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
describe('what hangs from one hand', () => {
  test('hangs with its handle up and beside the leg, though the model of a suitcase lies on its large side', async () => {
    for (const [name, thing] of [['talk_one_handed', 'suitcase'], ['load_boot', 'suitcase_leather'], ['carry_suitcase', 'suitcase']] as const) {
      await ready([name]); let n = 0, up = 0, along = 0; const v = new Vector3(), w = new Vector3(), r = check(name, { watch: (t, people) => { const p = people[0]!, h = p.body.held.right; if (!h || t < 1) return; assert.ok(h.object.name.includes(thing) || h.object.userData.id === thing, `${name}: he holds ${h.object.name}`); h.object.updateWorldMatrix(true, false); const m = new Matrix4().multiplyMatrices(h.object.matrixWorld, h.grip), e = m.elements, at = (j: string): Vector3 => new Vector3().setFromMatrixPosition((p.body as any).bones[J[j]!].matrixWorld);
        v.subVectors(at('leftUpperLeg'), at('rightUpperLeg')).setY(0).normalize(); w.set(e[8]!, 0, e[10]!).normalize(); n++; up += new Vector3(e[4]!, e[5]!, e[6]!).normalize().y; along += 1 - Math.abs(v.dot(w)); } });
      assert.equal(r.error, null); assert.ok(n > 60, `${name}: seen ${n} times`); assert.ok(up / n > 0.93, `${name}: its handle is up by ${(up / n).toFixed(2)}`); assert.ok(along / n > 0.75, `${name}: it is beside his leg by ${(along / n).toFixed(2)}`);
    }
  });
  test('goes round him into both hands, not through his hip', async () => {
    await ready(['load_boot']); let deep = 0, when = 0; const box = new Box3(), one = new Box3(), inv = new Matrix4(), m = new Matrix4(), v = new Vector3(); let thing: Object3D | null = null, done = false;
    check('load_boot', { watch: (t, people) => { const p = people[0]!, h = p.holding('right'); if (h && !thing) { thing = h; h.updateWorldMatrix(true, true); inv.copy(h.matrixWorld).invert(); h.traverse((o) => { const g = (o as Mesh).geometry; if (!g) return; g.computeBoundingBox(); box.union(one.copy(g.boundingBox!).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld))); }); } if (!thing || done || h) return; if (p.busy !== 'load_boot') { done = t > 9; return; } thing.updateWorldMatrix(true, false); inv.copy(thing.matrixWorld).invert(); const bone = (j: string): Vector3 => new Vector3().setFromMatrixPosition((p.body as any).bones[J[j]!].matrixWorld);
      for (const [a, b] of [['hips', 'chest'], ['rightUpperLeg', 'rightLowerLeg'], ['leftUpperLeg', 'leftLowerLeg']] as const) for (let i = 0; i <= 4; i++) { v.lerpVectors(bone(a), bone(b), i / 4).applyMatrix4(inv); const k = Math.min(v.x - box.min.x, box.max.x - v.x, v.y - box.min.y, box.max.y - v.y, v.z - box.min.z, box.max.z - v.z); if (k > deep) { deep = k; when = t; } } } });
    assert.ok(thing, 'he had it in his hand'); assert.ok(deep < 0.015, `the middle of his body is ${(deep * 100).toFixed(1)} cm deep in it at ${when.toFixed(2)} s`);
  });
});
/** Plays a line of code of my own, as if it were that of a movement. */
const plays = (name: string, code: string, watch: (t: number, people: any[], env: Record<string, any>) => void): ReturnType<typeof check> => { const m = MOVES[name] as { code?: string }, was = m.code; m.code = code; try { return check(name, { most: 45, watch }); } finally { m.code = was; } };
const boneOf = (p: any, j: string): Vector3 => new Vector3().setFromMatrixPosition(p.body.bones[J[j]!].matrixWorld), leans = (p: any): number => { const h = boneOf(p, 'hips'), c = boneOf(p, 'neck'); return (Math.atan2(Math.hypot(c.x - h.x, c.z - h.z), c.y - h.y) * 180) / Math.PI; };
describe('somebody who sleeps', () => {
  test('sleeps on until he is shaken, and is awake then where he sat or lay', async () => {
    for (const [name, code, low, high] of [['wake_sleeper', "yield joe.sit(chair); yield 0.3; joe.act('asleep_in_chair'); yield 4; yield june.act('wake_sleeper', { with: joe }); yield 1", 0.3, 0.75], ['wake_sleeper', "yield joe.act('sit_table'); yield 0.3; joe.act('asleep_at_table'); yield 4.5; yield june.act('wake_sleeper', { with: joe }); yield 1", 0.3, 0.75], ['wake_lying', "joe.act('sleep', { on: bed }); yield 12; yield june.act('wake_lying', { with: joe }); yield 1", 0.35, 0.9], ['wake_lying', "yield joe.act('asleep_on_ground'); yield 3; yield june.act('wake_lying', { with: joe }); yield 1", 0.02, 0.3]] as const) {
      await ready([name, 'asleep_in_chair', 'asleep_at_table', 'sleep', 'asleep_on_ground', 'lie_bed']); let near = 9, slept = 0, shut = 1, hips = 0; const r = plays(name, code, (_t, people) => { const [a, b] = people[0]!.body.face.shut > 0 || people[0]!.deed?.name?.includes('sleep') ? [people[1]!, people[0]!] : [people[1]!, people[0]!]; const d = Math.min(boneOf(a, 'rightHand').distanceTo(boneOf(b, 'rightUpperArm')), boneOf(a, 'rightHand').distanceTo(boneOf(b, 'leftUpperArm')), boneOf(a, 'leftHand').distanceTo(boneOf(b, 'leftUpperArm')), boneOf(a, 'leftHand').distanceTo(boneOf(b, 'rightUpperArm'))); near = Math.min(near, d); if (b.body.face.shut > 0.9) slept++; shut = b.body.face.shut; hips = boneOf(b, 'hips').y; });
      assert.equal(r.error, null, code); assert.ok(slept > 60, `${code}: his eyes were shut for ${slept} steps`); assert.ok(near < 0.3, `${code}: her hand comes to ${near.toFixed(2)} m of his shoulder`); assert.ok(shut < 0.1, `${code}: awake, and his eyes are shut by ${shut.toFixed(2)}`); assert.ok(hips > low && hips < high, `${code}: his hips are at ${hips.toFixed(2)} m then`);
    }
  });
});
describe('somebody who sits at a table', () => {
  test('is not pulled up through it: he gets up by himself, to the side; from a chair with room before it he is', async () => {
    for (const name of ['help_up_seat', 'coax_up']) { await ready([name, 'sit_table', 'leave_table']); let inside = 0, both: any[] = []; const at = plays(name, `yield joe.act('sit_table'); void table; yield 1; yield june.act('${name}', { with: joe }); yield 3`, (_t, people, env) => { both = people; const p = people[0]!, o = env.table.position; if (p.busy === 'stand' && Math.abs(p.position.x - o.x) < 0.3 && Math.abs(p.position.z - o.z) < 0.2) inside++; }); assert.equal(at.error, null); assert.equal(at.played, false, `${name}: the recording was played through the table`); assert.equal(inside, 0, `${name}: he stands in the table`); assert.deepEqual(both.slice(0, 2).map((p) => !!p.pair), [false, false], `${name}: they still count as two who do something together`); const free = check(name); assert.equal(free.played, true, `${name}: from a chair it is played as ever`); }
  });
});
describe('what somebody was told', () => {
  test('ends when he is told something else: he lays no hand on what he has not reached, nor on what he has left', async () => {
    await load(); for (const [when, how] of [[0.8, 'goTo'], [0.8, 'stop'], [6, 'goTo'], [6, 'stop']] as const) {
      const l = lab(3, true), p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }) as any, desk = slab(0, 0.5, -4, 1, 1, 0.6), say = `${how} after ${when} s`; l.g.world.add(desk); l.run(0.3); const d = p.act('lay_hand_on', { on: desk, seconds: 8 }); l.run(when); assert.equal(!!p.body.out.right, when > 5, `${say}: is his hand on it?`); if (how === 'stop') p.stop(); else p.goTo([5, 3]); l.run(0.1); const was = p.position.clone(); let out = 0; l.run(9, () => { if (p.body.out.right) out++; });
      assert.ok(d.done, `${say}: it goes on`); assert.equal(out, 0, `${say}: his hand still reaches for it`); if (how === 'goTo') { assert.ok(Math.hypot(p.position.x - 5, p.position.z - 3) < 0.5, `${say}: he does not get there`); assert.ok(Math.abs(((p.heading - Math.atan2(5, -3) * 180 / Math.PI + 540) % 360) - 180) < 60, `${say}: he looks back, ${p.heading.toFixed(0)}`); } else assert.ok(p.position.distanceTo(was) < 0.6, `${say}: he goes on`);
    }
    const l = lab(3, true), p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }) as any, desk = slab(0, 0.5, -3, 1, 1, 0.6); l.g.world.add(desk); l.run(0.3); const d = p.act('lay_hand_on', { on: desk, seconds: 2 }); let on = 0; for (let i = 0; i < 900 && !d.done; i++) l.run(1 / 60, () => { if (p.body.out.right) on++; }); assert.ok(d.done && on > 110 && on < 130, `left alone his hand lay on it for ${on} steps`); assert.equal(p.body.out.right, null);
  });
  test('about his hands is seen in how he stands, and only while he stands so', async () => {
    await load(); const l = lab(5, true), p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }) as any, so = (): string[] => ['hands_on_hips', 'hands_in_pockets', 'arms_folded', 'walk_cowboy'].filter((n) => atWork(MOVES[n]!, p)); p.body.stance.wish = 'hang'; p.body.stance.take('hang'); l.run(1); assert.deepEqual(so(), [], 'he stands there with his arms hanging'); p.act('hands_on_hips', { loop: true }); l.run(1.5); assert.deepEqual(so(), ['hands_on_hips']); p.act('arms_folded', { loop: true }); l.run(1.5); assert.deepEqual(so(), ['arms_folded']); p.goTo([0, -8]); l.run(1.5); assert.deepEqual(so(), [], 'whoever walks does not stand');
  });
});
describe('at a door', () => {
  const other = "yield joe.goTo([0, -3.2]); yield 0.5; yield joe.act('close', { on: door }); yield 1; ";
  test('nobody bows after a knob: opening and shutting, from both sides', async () => {
    await ready(['open', 'close']); for (const [what, code] of [['pushes it open', "yield joe.act('open', { on: door }); yield 1"], ['draws it shut', "yield joe.act('open', { on: door }); yield 1; yield joe.goTo([0.3, 0.6]); yield 0.4; yield joe.act('close', { on: door }); yield 1"], ['draws it open', `${other}yield joe.act('open', { on: door }); yield 1`], ['pushes it shut', `${other}yield joe.act('open', { on: door }); yield 1; yield joe.goTo([0.5, -3.4]); yield joe.act('close', { on: door }); yield 1`]] as const) {
      let most = 0, at = 0, amount = -1; const r = plays('open', code, (t, people, env) => { const l = leans(people[0]); if (l > most) { most = l; at = t; } amount = env.door.amount; }); assert.equal(r.error, null, what); assert.ok(most < 38, `${what}: he leans ${most.toFixed(0)} degrees at ${at.toFixed(1)} s`); assert.ok(what.endsWith('open') ? amount > 0.9 : amount < 0.02, `${what}: it stands open by ${amount.toFixed(2)}`);
    }
  });
  test('whoever comes to a door that is falling shut finds it shut', async () => {
    await ready(['hold_door', 'open']); let most = 0, at = 0, amount = 0; const r = plays('hold_door', "yield joe.act('open', { on: door }); yield 1.2; yield joe.goTo([0.4, 0.4]); yield 0.5; globalThis.HOLDS = 1; door.close(0.4); yield joe.act('hold_door', { on: door }); yield 5; globalThis.HOLDS = 0", (t, people, env) => { if (!(globalThis as any).HOLDS) return; const l = leans(people[0]); if (l > most) { most = l; at = t; } amount = env.door.amount; });
    assert.equal(r.error, null); assert.ok(most < 38, `he leans ${most.toFixed(0)} degrees at ${at.toFixed(1)} s`); assert.ok(amount > 0.85, `it stands open by ${amount.toFixed(2)}`);
  });
  test('who holds it open stands beside it, upright and out of the way, and shows the way with the other hand', async () => {
    await ready(['hold_door', 'after_you']); let most = 0, hand = 0, free = 9, shows = 0; const r = plays('hold_door', "joe.act('hold_door', { on: door }); yield 5; globalThis.HOLDS = 1; joe.act('after_you'); yield 1.4; yield june.goTo([0.2, -4.2]); globalThis.HOLDS = 0; yield 0.2", (_t, people, env) => {
      if (!(globalThis as any).HOLDS) return; const [p, q] = people as [any, any], w = p.body.workers.find((x: any) => x.constructor.name === 'OnHandle'); most = Math.max(most, leans(p)); hand = Math.max(hand, w ? boneOf(p, `${w.side}Hand`).distanceTo(w.grip.at) : 9); free = Math.min(free, p.position.distanceTo(q.position)); const o = boneOf(p, w?.side === 'left' ? 'rightHand' : 'leftHand'), s = boneOf(p, 'hips'); shows = Math.max(shows, Math.hypot(o.x - s.x, o.z - s.z)); assert.ok(env.door.amount > 0.85); });
    assert.equal(r.error, null); assert.ok(most < 14, `he leans ${most.toFixed(0)} degrees`); assert.ok(hand < 0.16, `the hand that holds it is ${hand.toFixed(2)} m from the knob`); assert.ok(free > 0.55, `she squeezes past him at ${free.toFixed(2)} m`); assert.ok(shows > 0.4, `the free hand comes ${shows.toFixed(2)} m from him`);
  });
});
