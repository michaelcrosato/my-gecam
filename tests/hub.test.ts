// The rounds of 52in1: clock, frames, what is reported and when. With the hub's own code, without a browser. The pages themselves: hub-page.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import type { Challenge } from '../engine/src/contract.ts';
import { worldOf } from '../engine/src/hub/play.ts';
import { checkHub, KINDS } from '../engine/src/hub/spec.ts';
import { BEHIND, Pace, Track, type TrackShape } from '../engine/src/hub/track.ts';
import { Trial } from '../engine/src/hub/trial.ts';
import { cheatAlone, wrongCheats } from '../tools/lib/spec.mjs';
import { tryScenes } from '../tools/lib/trials.mjs';
import { driver, type Ran, resultProblems, ride, rngOf, walker } from './hub-lab.ts';

/** The hub has nothing to say against it, and neither have its client and the measure of how people move. */
function clean(r: Ran, what: string): void {
  assert.deepEqual(r.fails, [], what); assert.deepEqual([...new Set(r.issues)], [], what); assert.deepEqual(r.warnings, [], what); assert.equal(r.record?.status, 'played', what);
  assert.deepEqual(r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`), [], what);
}

describe('frames of the others', () => {
  const shape: TrackShape = { pos: [0, 1, 2], vel: [3, 4, 5], angles: [6], area: 7, snap: 4 }, at = (t: number, v = 5): number[] => [v * t, 0, 0, v, 0, 0, (t * 90) % 360, 0];
  test('thirty a second leave, whatever the frame rate, and never more than the hub takes', () => {
    for (const hz of [11, 30, 60, 144]) { const p = new Pace(); let n = 0; for (let i = 0; i < hz * 300; i++) for (let k = 0; k < 60 / hz + 1; k++) if (p.take(i / hz)) n++; assert.ok(n <= 30 * 300 + 30, `${n} at ${hz}`); }
  });
  test('late, doubled, lost and overtaken: he walks on without a jerk', () => {
    const k = new Track(shape), rnd = rngOf(3), post: { at: number; t: number }[] = []; for (let i = 0; i < 300; i++) if (rnd() > 0.1) { post.push({ at: i / 30 + 0.1 + rnd() * 0.1, t: i / 30 }); if (rnd() < 0.05) post.push({ at: i / 30 + 0.25, t: i / 30 }); }
    post.sort((a, b) => a.at - b.at); let last = 0, most = 0, least = 9; for (let now = 1; now < 9; now += 1 / 60) { while (post.length && post[0]!.at <= now) { const m = post.shift()!; k.push(m.t, at(m.t), m.at); } const x = k.view(now)![0]!; if (now > 2.5) { most = Math.max(most, x - last); least = Math.min(least, x - last); } last = x; }
    assert.ok(least > 0.03 && most < 0.14, `between ${least} and ${most} metres in a picture; his own way is 0.083`);
  });
  test('angles go the short way round, and past the newest frame only for a moment', () => {
    const k = new Track(shape); k.push(0, [0, 0, 0, 0, 0, 0, 350, 0]); k.push(1, [0, 0, 0, 0, 0, 0, 10, 0]); assert.ok(Math.abs((((k.at(0.5)![6]! % 360) + 360) % 360)) < 1e-6);
    const m = new Track(shape); m.push(0, at(0)); m.push(0.1, at(0.1)); assert.ok(m.at(3)![0]! <= 0.5 + 5 * 0.2 + 1e-9, 'he has not walked on for three seconds');
  });
  test('put somewhere else he is there, and did not slide', () => { const k = new Track(shape); k.push(0, [0, 0, 0, 0, 0, 0, 0, 0]); k.push(0.1, [100, 0, 0, 0, 0, 0, 0, 1]); assert.equal(k.at(0.05)![0], 0); assert.equal(k.at(0.1)![0], 100); assert.ok(BEHIND < 0.1); });
  test('a car goes on by itself: where it is now, not where it was', () => {
    const k = new Track({ ...shape, carry: () => true, lead: [6] }), v = 40; for (let i = 0; i <= 30; i++) k.push(i / 30, [v * (i / 30), 0, 0, v, 0, 0, 0, 0], i / 30 + 0.15); for (let n = 1.0; n < 1.15; n += 1 / 60) k.view(n); const x = k.view(1.15)![0]!; assert.ok(Math.abs(x - v * 1.15) < 0.5, `it is at ${x.toFixed(1)} of ${(v * 1.15).toFixed(1)} m`);
  });
});

describe('rounds as 52in1 plays them', () => {
  test('parallel: 1 and 2 players, and the host leaves', async () => {
    for (const [n, hostLeaves] of [[1, false], [2, false], [2, true]] as const) { const asks = new Set<unknown>(), r = await ride({ mode: 'parallel', n, hostLeaves, game: (c) => { asks.add(c.session.input.stays); } }), what = `${n}${hostLeaves ? ', host leaves' : ''}`; clean(r, what); assert.deepEqual([...asks], [true], 'whoever closes the page in the middle of it is asked first'); assert.ok(r.copies.every((c) => !c.ends || c.session.input.stays === false), 'and afterwards no more'); assert.deepEqual(r.rates.map(Math.round), r.rates.map(() => 0), 'nothing is sent'); assert.ok(r.progress.every((p, i) => (hostLeaves && !i) || p.length >= 4), 'every second one report'); }
  });
  test('ghosts: 2, 3 and 4, slow and fast screens, and the host leaves', async () => {
    for (const o of [{ n: 2, hz: 12 }, { n: 2, hz: 20 }, { n: 3, hz: 30 }, { n: 4, hz: 60 }, { n: 2, hz: 144 }, { n: 3, hz: 60, hostLeaves: true }]) {
      const r = await ride({ mode: 'ghost', ...o }), what = JSON.stringify(o); clean(r, what); assert.ok(r.rates.every((x) => x > 29.4 && x < 30.6), `${what}: ${r.rates.map((x) => x.toFixed(1))} a second`);
      assert.ok(r.pictures.length && r.pictures.every((p) => p.judged && p.lag - p.network < 160), `${what}: ${r.pictures.map((p) => Math.round(p.lag - p.network))} ms behind the network`);
    }
  });
  test('cars are drawn where they are, not a car length and more behind', async () => {
    for (const hz of [25, 60]) { const r = await ride({ mode: 'ghost', n: 2, hz, play: 12, make: () => driver(45, true) }); clean(r, `${hz}`); assert.ok(r.pictures.every((p) => p.judged && Math.abs(p.lag) < 40 && p.apart < 15), JSON.stringify(r.pictures.map((p) => [Math.round(p.lag), p.apart]))); }
  });
  test('a picture that takes a third of a second: everybody catches up, and nothing jumps', async () => { const r = await ride({ mode: 'ghost', n: 2, play: 10, stalls: { at: 4, ms: 330 } }); clean(r, 'stall'); assert.ok(r.copies.every((c) => Math.abs(c.steps - 10.3 * 60) < 60), `${r.copies.map((c) => c.steps)}`); });
  test('a page that stands still for a second, because a world is torn down beside it: the others hurry to where they are, and do not fly', async () => {
    for (const make of [undefined, () => walker(1.9), () => driver(45, true)]) for (const ms of [600, 1000]) { const r = await ride({ mode: 'ghost', n: 3, hostLeaves: true, play: 10, make, stalls: { at: 3, ms } }); clean(r, `${ms} ms`); for (const p of r.pictures.filter((x) => x.judged)) assert.ok(p.jumps === 0 && p.lag - p.network < 180, `${ms} ms: ${JSON.stringify(p)}`); }
  });
  test('a page that nobody sees goes on playing, and the others still see its player', async () => {
    const r = await ride({ mode: 'ghost', n: 2, play: 9, hides: { copy: 0, from: 3 } }); assert.deepEqual([r.fails, r.issues, r.warnings, r.record.status], [[], [], [], 'played']); assert.ok(r.copies[0]!.steps > 500, `it did ${r.copies[0]!.steps} steps`); assert.ok(r.rates[0]! > 27, `${r.rates[0]} messages a second`); assert.ok(r.copies[0]!.play!.round.outcome, 'it answered when time was called');
  });
  test('a machine that is too slow never falls behind for ever', async () => { const r = await ride({ mode: 'parallel', n: 1, hz: 10, slow: 3, play: 60 }); clean(r, 'slow'); const c = r.copies[0]!; assert.ok(c.steps < 60 * 60 * 0.6, 'it really was too slow'); assert.ok((c.play as any).due(0, 0.1) <= 600); });

  test('who is done has a moment to see how it ended; then he reports, once and as it was when it ended, also when time is called before that or he looks away; and he stands where he ended', async () => {
    let at = 0; const ends = (over: object) => (c: any, t: number): void => { if (!c.id && t >= 3 && !c.session.run.over) { c.session.run.over = over; at = performance.now(); } }, said = (r: any): number => r.copies[0].posts.find((m: any) => m.type === 'result').at - at;
    for (const [what, o, wait] of [['by itself', {}, 1700], ['as the game wants it', { hold: 4 }, 3500], ['at once, as far as anybody can see it', { hold: 0 }, 400]] as const) { const r = await ride({ mode: 'parallel', n: 1, play: 9, game: ends({ won: true, ...o }) }); assert.ok(Math.abs(said(r) - wait) < 60, `${what}: ${said(r)} ms`); assert.ok(Math.abs((r.results[0]!.time as number) - 3000) < 60, what); }
    const called = await ride({ mode: 'parallel', n: 1, play: 9, game: ends({ won: true, hold: 20 }) }); assert.ok(said(called) < 8000 && Math.abs((called.results[0]!.time as number) - 3000) < 60, `${said(called)} ms, ${called.results[0]!.time}`);
    const g = globalThis as any, was = g.document, looks: (() => void)[] = []; g.document = { hidden: false, addEventListener: (_: string, f: () => void) => { looks.push(f); }, removeEventListener: () => { looks.length = 0; } };
    try { const away = await ride({ mode: 'parallel', n: 1, play: 9, game: (c, t) => { ends({ won: true })(c, t); if (c.session.run.over) { const h = setInterval(() => { clearInterval(h); g.document.hidden = true; for (const f of looks) f(); }, 500); } } }); assert.ok(said(away) < 700, `${said(away)} ms`); assert.equal(looks.length, 0, 'nobody listens to the page after the round'); } finally { g.document = was; }
    const r = await ride({ mode: 'ghost', n: 2, play: 9, game: ends({ won: true }) }); clean(r, 'own end'); const [a, b] = r.results; assert.ok(Math.abs((a!.time as number) - 3000) < 60, JSON.stringify(a)); assert.equal(a!.score, undefined); assert.equal(typeof b!.score, 'number'); assert.ok(r.rates[0]! > 29, 'he is still told about');
    assert.deepEqual(r.record.standings, [[0], [1]]); assert.equal(r.copies[0]!.posts.filter((m) => m.type === 'result').length, 1);
  });
  test('what counts: his score, else his time if he has won, else how he stood', async () => {
    const end = (over: object, stands: object | null) => ride({ mode: 'parallel', n: 1, play: 4, game: (c, t) => { c.session.run.stands = stands; if (t >= 2) c.session.run.over ??= over; } }), of = async (over: object, stands: object | null) => { const m = (await end(over, stands)).results[0]!; return { time: m.time, score: m.score }; };
    assert.deepEqual(await of({ won: false, score: 120 }, { score: 5, label: 'reels' }), { time: undefined, score: 120 }); assert.deepEqual(await of({ won: false }, { score: 5, label: 'reels' }), { time: undefined, score: 5 }); const w = await of({ won: true }, { score: 5, label: 'reels' }); assert.equal(w.score, undefined); assert.ok(Math.abs(Number(w.time) - 2000) < 60);
    const p = (await ride({ mode: 'parallel', n: 1, play: 4, game: (c) => { c.session.run.stands = { score: 7, label: 'reels' }; } })).progress[0]!; assert.deepEqual([p.at(-1)!.score, p.at(-1)!.label], [7, 'reels']);
    const own = (await ride({ mode: 'parallel', n: 1, play: 6 })).progress[0]!.at(-1)!; assert.equal(own.label, 'metres'); assert.ok(own.score > 0);
  });
});

describe('challenges', () => {
  const reach: Challenge<any> = { kind: 'moment', seconds: 6, verb: 'reach', goal: 'Get there', label: 'metres', target: 10, watch: () => 0 }, lasts: Challenge<any> = { kind: 'moment', seconds: 6, verb: 'survive', goal: 'Hold out', lasts: true }, most: Challenge<any> = { ...reach, most: true };
  const play = (is: Challenge<any>, watch: (t: number) => number | { score: number; lost?: boolean }, n = 1, seconds = 9) => ride({ mode: 'moments', n, play: seconds, challenge: { id: 'x', is, watch: (_c, t) => watch(t) } });
  test('reached, missed, held out, given up, as much as possible', async () => {
    const of = async (...a: Parameters<typeof play>) => { const r = await play(...a); clean(r, a[0].goal); const { won, score, target, label, time } = r.results[0] as any; return { won, score, target, label, time: Math.round(time / 100) / 10 }; };
    assert.deepEqual(await of(reach, (t) => t * 4), { won: true, score: 10, target: 10, label: 'metres', time: 2.5 }); assert.deepEqual(await of(reach, (t) => Math.min(9.98, t * 3)), { won: false, score: 9.9, target: 10, label: 'metres', time: 6 });
    assert.deepEqual(await of(reach, (t) => ({ score: t, lost: t > 3 })), { won: false, score: 3, target: 10, label: 'metres', time: 3 }); assert.deepEqual(await of(lasts, () => 0), { won: true, score: 6, target: 6, label: 'seconds', time: 6 });
    assert.deepEqual(await of(lasts, (t) => ({ score: 0, lost: t > 4 })), { won: false, score: 4, target: 6, label: 'seconds', time: 4 }); assert.deepEqual(await of(most, (t) => t * 3), { won: undefined, score: 18, target: 10, label: 'metres', time: 6 });
  });
  test('if the game ends itself, it says how it went: also in the step in which the goal is reached, or is lost', () => {
    const of = (is: Challenge<any>, w: any, own: boolean): unknown[] => { const v = new Trial('x', is).step(6, w, own)!; return [v.won, v.score, resultProblems({ ...v, time: 6000 })]; };
    assert.deepEqual([of(reach, 10, false), of(reach, { score: 4, lost: true }, true), of(lasts, undefined, false)], [[false, 9, []], [true, 10, []], [false, 5.9, []]]);
  });
  test('time is called early, as the harness does: the numbers agree', async () => { for (const is of [reach, lasts, most]) clean(await play(is, (t) => t, 2, 3), is.goal); });
  test('2 players, and the host leaves', async () => { clean(await ride({ mode: 'moments', n: 2, hostLeaves: true, play: 9, challenge: { id: 'x', is: reach, watch: (_c, t) => t } }), 'host leaves'); });
  test('whole things are counted in whole numbers: a near miss is one less', () => { const t = new Trial('x', { ...reach, target: 3 }); t.step(1, 2); assert.equal(t.late(6).score, 2); const u = new Trial('x', { ...reach, target: 1 }); assert.deepEqual([u.late(6).score, u.over!.won], [0, false]); });
  test('a goal missed by a hair stays below its target in the hub\'s eyes, half a kilometre as well as twenty', () => {
    for (let i = 1; i <= 400; i++) for (const share of [0, 0.3, 0.5, 0.7, 0.9, 0.95, 0.99, 0.999]) { const target = i / 20, t = new Trial('x', { ...reach, target }); t.step(1, target * share); const v = t.late(6); assert.deepEqual(resultProblems({ ...v, time: 6000 }), [], `${target * share} of ${target}`); assert.ok(v.score <= target * share + 0.051, `${v.score} for ${target * share} of ${target}`); }
    for (const target of [0.1, 0.5, 1, 3]) { const t = new Trial('x', { ...reach, target }); t.step(1, target); assert.deepEqual([t.over!.won, t.over!.score, resultProblems({ ...t.over, time: 1000 })], [true, target, []]); }
  });
  test('whoever was not there has held out nothing, in ten seconds as little as in five minutes; whoever was, however slow his machine is, has', () => {
    const of = (seconds: number, lived: number, there = lived): unknown[] => { const x = new Trial('x', { ...lasts, kind: 'medium', seconds }); x.step(lived, undefined); const v = x.late(seconds, there); return [v.won, v.score, resultProblems({ ...v, time: seconds * 1000 })]; }, no = (score: number) => [false, score, []], yes = (score: number) => [true, score, []];
    assert.deepEqual([of(10, 1, 2), of(15, 12), of(150, 60), of(300, 280)], [no(1), no(12), no(60), no(280)]); assert.deepEqual([of(3, 1.5), of(10, 8.4), of(150, 140), of(300, 230, 300)], [yes(3), yes(10), yes(150), yes(300)]);
  });
  test('longer kinds bring their own time, and a second try has less of it', () => { assert.equal(new Trial('x', { ...reach, kind: 'short', seconds: undefined }).seconds, KINDS.short); assert.equal(new Trial('x', { ...lasts, kind: 'medium', seconds: undefined }, 120).target, 120); });
  test('the same world for everybody: one of a few, or the one a game names', () => {
    const rng = (l: string) => rngOf(l.length * 31); assert.equal(worldOf('each run', reach, 'x', { seed: 5 }, rng), worldOf(3, reach, 'x', { seed: 99 }, rng)); assert.equal(worldOf(3, { ...reach, seed: 12 }, 'x', { seed: 5 }, rng), 12); assert.equal(worldOf(3, null, null, { seed: 5 }, rng), 3); assert.equal(worldOf('each run', null, null, { seed: 4_000_000_000 }, rng), worldOf('each run', null, null, { seed: 4_000_000_000 }, rng)); assert.equal(worldOf(undefined, null, null, { seed: 5 }, rng), 1);
  });
});


describe('what a game says of itself', () => {
  const ok = { hub: { about: 'Find five things and get out.' } }, bad = (o: object, m: RegExp): void => { assert.throws(() => checkHub(o as never), (e: Error) => { assert.match(e.message, m); assert.match(e.message, /Fix:/); return true; }); }, moment = { kind: 'moment', seconds: 8, verb: 'find', goal: 'Find the car', label: 'metres', target: 40, watch: () => 0 };
  test('about is enough, and every mistake says how to put it right', () => {
    checkHub(ok); checkHub({}); checkHub({ ...ok, challenges: { 'last-battery': moment } as never, clips: { 'the stairs': { seconds: 12, from: { scene: 'house' } } } });
    bad({ hub: {} }, /about/); bad({ hub: { about: 'x'.repeat(201) } }, /201/); bad({ hub: { ...ok.hub, genre: 'Horor' } }, /Horror/); bad({ hub: { ...ok.hub, tags: ['storry'] } }, /story/); bad({ hub: { ...ok.hub, color: 'red' } }, /#/); bad({ hub: { ...ok.hub, series: 'A' } }, /source/); bad({ hub: { ...ok.hub, model: 'claude-opus-5-6' } }, /name its maker/);
    bad({ challenges: { 'Last Battery': moment } }, /small letters/); bad({ challenges: { a: { ...moment, seconds: 20 } } }, /3 to 15/); bad({ challenges: { a: { ...moment, verb: 'locate' } } }, /verb/); bad({ challenges: { a: { ...moment, watch: undefined } } }, /watch/); bad({ challenges: { a: { ...moment, lasts: true } } }, /target/); bad({ challenges: { a: { ...moment, goal: 'x'.repeat(61) } } }, /61/);
    bad({ clips: { a: { seconds: 60 } } }, /60/); bad({ clips: { a: { seconds: 12, challenge: 'b' } } }, /challenge/); bad({ clips: [] }, /list/);
  });
  test('g.cheat asked as if it were yes or no is found in the source, by its line; and nothing that we say ourselves advises it', async () => {
    const found = async (...lines: string[]): Promise<number[]> => (await wrongCheats([{ file: 'game.ts', text: lines.join('\n') }])).map((w: { line: number }) => w.line);
    assert.deepEqual(await found('export const update = (g: any, s: { caught: boolean; cheat: boolean }): number => {', '  // never write if (s.caught && !g.cheat)', '  if (s.caught && !g.cheat) g.end({ won: false });', '  const { cheat, time } = g as any, free = g.cheat;', '  if (time > 3 || free) g.log("x");', '  if (g.cheat) return 1;', '  return cheat ? 1 : 2;', '};'), [3, 5, 6, 7]);
    assert.deepEqual(await found('export const update = (g: any, s: { caught: boolean; cheat: boolean }): number => {', '  if (s.caught && !g.cheat.safe) g.end({ won: false });', '  const { cheat } = g as any, { safe } = g.cheat;', '  if (safe || cheat.endless || g.cheat?.safe) g.log(g.cheat);', '  return s.cheat ? 1 : 2;', '};'), []);
    // What is over too soon gets this advice, and whoever follows it to the letter must have a game that can be lost.
    const { notes } = await tryScenes({ call: async (what: string) => (what === 'advance' ? { over: true, time: 4 } : null) }, { seed: 1, clips: { 'the yard': { seconds: 12 } } }); assert.match(notes[0].fix, /if \(caught && !g\.cheat\.safe\) g\.end/);
    const root = path.join(import.meta.dirname, '..'), files = ['tools', 'engine/src', 'docs', 'games'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true, encoding: 'utf8' }).map((f) => path.join(root, d, f))).filter((f) => /\.(?:mjs|ts|md)$/.test(f) && !/\/(?:out|PACKAGE)\//.test(f)); assert.ok(files.length > 300);
    assert.deepEqual([...files, path.join(root, 'GUIDE.md')].filter((f) => cheatAlone(fs.readFileSync(f, 'utf8')).length).map((f) => path.relative(root, f)), []);
  });
});
