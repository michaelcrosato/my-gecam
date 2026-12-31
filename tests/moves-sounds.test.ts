// What one hears of the movements: every word is a sound that the library has, every moment lies inside its recording, the noise is there when the hand is there, it stops with him, it is his own voice, and a page takes along what it needs and nothing else.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import type { Act, Sounds } from '../engine/src/people/moves/kinds.ts';
import { byKeys, HEARD, heardOf, idsOf, listsOf, singles, soundOf } from '../engine/src/people/moves/heard.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
import { J } from '../engine/src/people/rig.ts';
import { loadIndex, mentioned } from '../tools/lib/library.mjs';
import { check, ready } from '../tools/moves/check.ts';
import { clips, type Lab, lab } from '../tools/moves/bench.ts';
import { loadThings, propsOn } from '../tools/moves/things.ts';

const LIB = loadIndex(undefined) as Record<string, { kind: string; data: { takes?: number[][]; loop?: number[] } }>, all = Object.entries(MOVES) as [string, Act][], a = new Vector3(), b = new Vector3();
/** A stage with the things and sounds of the library. */
const stage = (): Lab => { const l = lab(); propsOn(l.g); return l; };
const FROM = ['mouth', 'right', 'left', 'hands', 'right foot', 'left foot', 'body', 'on', 'thing'];

describe('the noises in the records', () => {
  test('are words or sounds of the library, and every word stands for sounds that are there', () => {
    const wrong: string[] = [], is = (id: string): boolean => LIB[id]?.kind === 'sound';
    for (const [w, h] of Object.entries(HEARD)) { for (const id of [...idsOf(w), ...(typeof h.id === 'string' ? [h.id] : h.id), ...Object.values(h.on ?? {}).map((q) => q![0])]) if (id && !is(id)) wrong.push(`${w}: the library has no sound ${id}`); for (const t of h.takes ?? []) if (!LIB[h.id as string]?.data.takes?.[t]) wrong.push(`${w}: ${h.id} has no take ${t}`); }
    for (const [name, m] of all) for (const l of listsOf(m)) for (const [, what, loud = 1, from = 'right'] of l) { if (!HEARD[what] && !is(what)) wrong.push(`${name}: ${what} is neither a word nor a sound`); if (!(loud > 0.03 && loud < 4)) wrong.push(`${name}: ${what} at loudness ${loud}`); if (!FROM.includes(from)) wrong.push(`${name}: ${what} from ${from}`); }
    assert.deepEqual(wrong, []); assert.ok(all.filter(([, m]) => listsOf(m).length).length > 380, 'most of the catalogue has become silent');
  });
  test('lie inside their recordings, each in its order', async () => {
    await ready(['walk']); const long = new Map([...clips.values()].flat().map((c) => [c.name, c.seconds])), wrong: string[] = [];
    const look = (name: string, s: Sounds | undefined, own: (string | undefined)[], q: { from?: number; to?: number; speed?: number; keys?: { seconds: number } }): void => {
      if (!s) return; const names = own.filter((x): x is string => !!x), one = (l: Sounds & readonly unknown[], end: number, where: string): void => { let last = -1; for (const [at] of singles(l as never)) { const [x, y] = typeof at === 'number' ? [at, at + 0.01] : at; if (x < (q.from ?? 0) - 0.06 || (y > end + 0.06 && y < 1e8) || y <= x) wrong.push(`${name}: ${where} at ${x} to ${y}, and it lasts from ${q.from ?? 0} to ${end.toFixed(2)}`); void last; last = x; } };
      if (Array.isArray(s)) { const end = names.length ? Math.max(...names.map((n) => Math.min(q.to ?? 1e9, long.get(n) ?? 0))) : 0; one(s as never, byKeys({ m: names[0], ...q }, end - (q.from ?? 0)) ? q.keys!.seconds : end, 'a noise'); return; } for (const [rec, l] of Object.entries(s)) { if (!names.includes(rec)) wrong.push(`${name}: sounds for ${rec}, which it does not play`); else one(l as never, Math.min(q.to ?? 1e9, long.get(rec)!), rec); }
    };
    for (const [name, m] of all) { look(name, m.sounds, [m.m, m.f, ...(m.ways ?? []).flat(), ...(m.then ?? [])], m as never); if (m.duet) look(`${name}, the other one`, m.duet.sounds, [m.duet.m, m.duet.f], m.duet as never); }
    assert.deepEqual(wrong, []);
  });
});

describe('on the bare stage', () => {
  test('it knocks when the knuckles are at the door, and claps when the hands meet', async () => {
    const names = ['knock', 'bang_on_door', 'clap', 'applaud', 'clap_slow', 'hammer']; await ready(names, { who: ['woman_brown_jacket'] });
    for (const n of names) for (const who of [['man_denim_jacket'], ['woman_brown_jacket']]) {
      const way: { t: number; apart: number; right: Vector3; left: Vector3 }[] = [], r = check(n, { who, watch(t: number, [p]: any[]) { p.at(J.rightHand!, a); p.at(J.leftHand!, b); way.push({ t, apart: a.distanceTo(b), right: a.clone(), left: b.clone() }); } }), of = (id: RegExp) => r.heard.filter((h) => id.test(h.id)), near = (t: number) => way.reduce((x, y) => (Math.abs(y.t - t) < Math.abs(x.t - t) ? y : x));
      assert.equal(r.error, null, n); const l = of(/hand_clap|knuckle_knock|^pound$|hammer_nail/); assert.ok(l.length >= 3, `${n} by ${who}: ${l.length} noises`);
      for (const h of l) { const w = near(h.t); if (h.id === 'hand_clap') assert.ok(w.apart < 0.2, `${n} by ${who}: the hands are ${(w.apart * 100).toFixed(0)} cm apart when it claps at ${h.t.toFixed(2)}`); else assert.ok(Math.min(w.right.distanceTo(h.at!), w.left.distanceTo(h.at!)) < 0.5, `${n} by ${who}: it is heard ${(w.right.distanceTo(h.at!) * 100).toFixed(0)} cm from his hand`); }
    }
    const [x, y, z] = check('knock').heard.filter((h) => h.id === 'knuckle_knock').map((h) => h.t); assert.ok(Math.abs(y! - x! - 0.26) < 0.03 && Math.abs(z! - y! - 0.24) < 0.03, `${x} ${y} ${z}`);
  });
  test('never the same clap twice running, silent when it is asked for, and at double speed twice as fast', async () => {
    await ready(['clap', 'knock']); const l = stage(), p = l.people.add('man_denim_jacket', { at: [0, 0] }); l.run(0.5); p.act('clap', { silent: true }); l.run(3); assert.deepEqual(l.noises.filter((n) => n.id === 'hand_clap'), []); p.stop(); l.run(1);
    p.act('clap', { loop: true }); l.run(14); const c = l.noises.filter((n) => n.id === 'hand_clap'); assert.ok(c.length > 25, `${c.length} claps`); for (let i = 1; i < c.length; i++) assert.notEqual(c[i]!.take, c[i - 1]!.take); assert.ok(new Set(c.map((n) => n.take)).size > 5); assert.ok(new Set(c.map((n) => n.gain.toFixed(2))).size > 8);
    const every = (from: number): number => { const t = l.noises.filter((n) => n.id === 'hand_clap' && n.t > from).map((n) => n.t); return (t.at(-1)! - t[0]!) / (t.length - 1); }, slow = every(0); p.stop(); l.run(1.5); const from = l.g.time; p.act('clap', { loop: true, speed: 2 }); l.run(5); assert.ok(Math.abs(every(from + 0.6) - slow / 2) < 0.05, `${slow} and ${every(from + 0.6)}`);
  });
  test('on a title that has not unpacked it yet a noise is left out, and the movement goes on; when it has come it is heard', async () => {
    await ready(['clap']); const l = stage(), p = l.people.add('man_denim_jacket', { at: [0, 0] }), get = l.g.assets.get.bind(l.g.assets); let late = true; l.g.assets.waits = (id: string) => id === 'hand_clap' && late; l.g.assets.get = (id: string, ...o: unknown[]) => { if (id === 'hand_clap' && late) throw new Error('still being unpacked'); return get(id, ...o); }; const claps = (): number => l.noises.filter((n) => n.id === 'hand_clap').length;
    l.run(0.5); p.act('clap', { loop: true }); l.run(3); assert.deepEqual([p.busy, claps()], ['clap', 0]); late = false; l.run(3); assert.ok(claps() > 3, `${claps()} claps`);
  });
  test('a laugh ends when he is called away, and nobody coughs while he talks', async () => {
    await ready(['laugh', 'wave', 'saw', 'cough']); const l = stage(), p = l.people.add('man_denim_jacket', { at: [0, 0] }); l.run(0.5); p.act('laugh'); l.run(2.5); const on = l.noises.filter((n) => n.id === 'laugh_long_man'); assert.equal(on.length, 1); assert.ok(!on[0]!.done); assert.ok(on[0]!.at!.y > 1.3, 'out of his mouth'); p.stop(); l.run(0.1); assert.ok(on[0]!.ended, 'he laughs on'); const n = l.noises.length; l.run(4); assert.equal(l.noises.filter((x) => x.id === 'laugh_long_man').length, 1); void n;
    Object.defineProperty(p, 'talking', { get: () => true }); p.act('cough'); l.run(3); assert.deepEqual(l.noises.filter((x) => x.id === 'cough'), []);
  });
});

test('a piano is heard key by key: each once when it goes down, at its own pitch, and two deep ones close beside each other as one', async () => {
  await loadThings(['piano_console']); const l = stage(), piano = l.g.props.add('piano_console', { at: [0, -3] }); l.run(0.1); const press = piano.userData.press as (x: number, amount: number, black?: boolean) => void, x = (white: number): number => -0.61 + ((white + 0.5) * 1.22) / 52, notes = () => l.noises.filter((n) => n.id === 'piano_note').map((n) => 37 + 8 * n.take! + 12 * Math.log2(n.rate));
  press(x(28), 0.3); assert.equal(notes().length, 0, 'it is hardly down'); press(x(28), 1); press(x(28), 1); assert.deepEqual(notes().map((n) => +n.toFixed(2)), [69]); press(x(28), 0); press(x(23), 1); assert.deepEqual(notes().map((n) => +n.toFixed(2)), [69, 60], 'the C in the middle'); press(x(9), 1); press(x(10), 1); assert.equal(notes().length, 3, 'two deep ones beside each other growl');
});

test('each has his own voice: a man, a woman, a child a little higher, and a creature growls', () => {
  const who = (sex: string, child = false, beast = false) => ({ sex, child, beast }), is = (w: string, o: { sex: string; child: boolean; beast: boolean }) => soundOf(w, o, null, '')?.[0] ?? null;
  assert.deepEqual([is('cough', who('m')), is('cough', who('f')), is('laugh', who('f')), is('sob', who('m'))], ['cough', 'cough_woman', 'laugh_long_woman', 'sob_man']); assert.deepEqual([is('laugh', who('m', true)), is('cough', who('m', true)), soundOf('cough', who('m', true), null, '')![2] > 1.1], ['laugh_child', 'cough_woman', true]);
  assert.deepEqual([is('roar', who('m')), is('roar', who('m', false, true)), is('cough', who('m', false, true)), is('yawn', who('m', false, true))], ['roar_man', 'creature_growl', null, null]);
  assert.deepEqual([soundOf('knock', who('m'), 'metal', '')![0], soundOf('knock', who('m'), 'wood', '')![0], soundOf('fall', who('m'), 'grass', '')![0], soundOf('fall', who('m'), 'cloth', '')![0], soundOf('put', who('m'), null, 'coffee_cup')![0], soundOf('put', who('m'), null, 'receiver')], ['impact_metal', 'knuckle_knock', 'body_fall', 'body_mat', 'cup_down', null]);
});

describe('a page', () => {
  const page = (source: string): Set<string> => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-heard-')); try { fs.writeFileSync(path.join(d, 'game.ts'), source); return mentioned(d, loadIndex(d)); } finally { fs.rmSync(d, { recursive: true }); } };
  test('takes along what is heard of its movements, in the voices of those who are there, and no more', () => {
    const joe = "const joe = g.people.add('man_denim_jacket'); ", one = page(`${joe}joe.act('knock', { on: door }); joe.act('laugh');`); for (const id of ['knuckle_knock', 'laugh_long_man', 'yawn_man']) assert.ok(one.has(id), id); for (const id of ['laugh_long_woman', 'yawn_woman', 'saw_wood', 'hand_clap']) assert.ok(!one.has(id), `${id} is not needed`);
    assert.ok(page("g.people.add('woman_cardigan').act('laugh')").has('laugh_long_woman')); const cup = page(`${joe}const cup = g.props.add('coffee_cup'); joe.act('put_down');`); assert.ok(cup.has('cup_down') && !cup.has('glass_down') && !cup.has('phone_pickup'), 'a cup, and no telephone'); assert.ok(page(`${joe}joe.act('dribble')`).has('ball_bounce'), 'the ball he bounces');
  });
  test('that takes the whole list gets every sound of it', () => { const p = page("import { MOVES } from 'gecam'; for (const n in MOVES) joe.act(n);"), missing = [...new Set(all.flatMap(([, m]) => [...heardOf(m)]))].filter((id) => LIB[id] && !p.has(id)); assert.deepEqual(missing, []); });
});
