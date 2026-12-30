// A crowd does what it is told: a stand full of people jumps up and sits down again, a field full of them dances, and all of them stop at once.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { lab, load } from './people-lab.ts';

before(load);
const IDS = ['man_denim_jacket', 'woman_cardigan'];
/** What each of them does right now, by the name of its recording. */
const does = (c: any): string[] => c.members.map((m: any) => [...m.kind.table.motions].find(([, q]) => q === m.motion)![0]), walks = (c: any): number => c.members.filter((m: any) => m.want > 0).length;
/** How far they get in that time, the one who gets farthest, metres. */
const moves = (l: any, c: any, s: number): number => { const was = c.members.map((m: any) => [m.x, m.z]); l.run(s); return Math.max(...c.members.map((m: any, i: number) => Math.hypot(m.x - was[i][0], m.z - was[i][1]))); };

describe('a crowd that is told something', () => {
  test('on its seats it stands up to cheer, before the seat and not on it, and sits down again where it sat', () => {
    const l = lab(), seats = Array.from({ length: 12 }, (_, i) => [(i % 6) * 0.6, 0.46, Math.floor(i / 6) * 0.9]) as [number, number, number][], o = l.people.crowd({ seats, count: 12, ids: IDS, look: [1.5, 20] }), c = l.people.crowds[0] as any; l.run(1); assert.ok(does(c).every((n) => /sit|seat/.test(n)), does(c).join(' ')); const at = c.members.map((m: any) => [m.x, m.z]);
    o.userData.tell('cheer'); l.run(1.5); assert.ok(does(c).every((n) => /cheer/.test(n)), does(c).join(' ')); c.members.forEach((m: any, i: number) => assert.ok(m.z - at[i][1] > 0.25, `${(m.z - at[i][1]).toFixed(2)} m before the seat`));
    o.userData.tell('sit', null, 0.1); l.run(1.5); assert.ok(does(c).every((n) => /sit|seat/.test(n)), does(c).join(' ')); c.members.forEach((m: any, i: number) => assert.ok(Math.hypot(m.x - at[i][0], m.z - at[i][1]) < 0.01));
  });
  test('on a field it dances where it stands, shoves when it is told to, stops all at once, and goes on its way again', () => {
    const l = lab(), o = l.people.crowd({ area: { from: [-4.5, -3.5], to: [4.5, 3.5] }, count: 24, ids: IDS, knows: ['dance', 'mosh'] }), c = l.people.crowds[0] as any; l.run(4); assert.ok(walks(c) > 12, `${walks(c)} walk`); o.userData.tell('stop', null, 0.1); l.run(1.2); assert.equal(walks(c), 0); assert.ok(moves(l, c, 2) < 0.05);
    o.userData.tell('dance', null, 0.5); l.run(1.5); assert.ok(does(c).every((n) => /danc/.test(n)), does(c).join(' ')); assert.ok(moves(l, c, 2) < 0.05);
    o.userData.tell('mosh', null, 0.3); l.run(5); assert.equal(walks(c), 0); const mid = [0, 1].map((k) => c.members.reduce((s: number, m: any) => s + (k ? m.z : m.x), 0) / 24), far = Math.max(...c.members.map((m: any) => Math.hypot(m.x - mid[0]!, m.z - mid[1]!))); assert.ok(far < 4.2, `${far.toFixed(1)} m from the middle`); assert.ok(moves(l, c, 1) > 0.1, 'they shove each other');
    o.userData.tell('stop', null, 0.05); l.run(0.8); assert.ok(does(c).every((n) => !/danc|cheer/.test(n)), does(c).join(' ')); assert.ok(moves(l, c, 2) < 0.05); o.userData.tell('go'); l.run(4); assert.ok(walks(c) > 8, `${walks(c)} walk`);
  });
  test('it says what it can be taught', () => { assert.throws(() => lab().people.crowd({ area: { round: [0, 0], radius: 5 }, count: 5, ids: IDS, knows: ['fly' as 'dance'] }), /dance/); });
});
