// How a run ends, with the engine's own session and without a browser: the last thing that happens is shown, the world goes on for as long as the game wants it to, the results come when somebody asks for them, and
// what hums does not hum on behind them. In a round of 52in1: hub.test.ts, in one world for several: shared.test.ts.
import { load, play, sessionOf } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

const walk = (g: any): void => { g.player.walk({ at: [0, 0] }); };
/** A player's own run, with the screens written down. */
const runs = async (spec: object): Promise<{ s: any; seen: string[]; go(seconds: number): void }> => { const { s } = sessionOf(spec) as any, seen: string[] = []; s.wantsClip = false; s.screens = { show: (p: string) => { seen.push(p); }, frame() {}, loading() {} }; await s.begin(false, 1); return { s, seen, go(seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) { s.step(); if (s.phase === 'play' && s.wantsPause()) s.pause(true); } } }; };

describe('the end of a run', () => {
  before(load);
  test('is shown once more, wherever it comes from, with what it has changed; then show() rests, and so do the rules', async () => {
    const ends: Record<string, (g: any, end: () => void) => object> = {
      'in update': (_g, end) => ({ update: (g: any) => { if (g.time > 0.5) end(); } }), 'in each': (_g, end) => ({ each: (g: any) => { if (g.time > 0.5) end(); } }),
      'by a timer': (_g, end) => ({ later: (g: any) => g.after(0.5, end) }), 'by a part of the engine that comes after the rules': (_g, end) => ({ later: (g: any) => g.engine.use('hunter', { step() { if (g.time > 0.5) end(); } }, 3.5) }),
    };
    for (const [where, how] of Object.entries(ends)) for (const way of [null, 'split-screen co-op']) {
      const seen: string[] = []; let g: any, state: any, rules = 0; const o: any = how(null, () => { if (g.over) return; state.hit = true; g.end({ won: true }); }), p = await play({ together: 'split-screen co-op 2', build(x: any) { g = x; walk(x); o.later?.(x); return (state = { hit: false }); }, update(x: any) { if (x.over) rules++; o.update?.(x); }, each: o.each, show(x: any, s: any) { if (s.hit || x.over) seen.push(`${x.player.n} ${s.hit} ${!!x.over}`); } }, { way: way ?? undefined });
      p.go(1.5); assert.deepEqual([seen, rules], [way ? ['1 true true', '2 true true'] : ['1 true true'], 0], `${where}, ${way ?? 'alone'}`);
    }
  });
  test('is told to each in his own show() as it went for him; for the results it stays as it went for all, also where one of these breaks', async () => {
    const said: string[] = [], { s } = sessionOf({ together: 'split-screen versus 2', build(g: any) { walk(g); return {}; }, show(g: any) { if (!g.over) return; said.push(`${g.player.n} ${g.over.won}`); if (g.player.n === 2) throw new Error('a mistake of the game'); } }) as any; s.screens = null; s.wantsClip = false; s.sit('split-screen versus', { count: 2 }); await s.begin(false, 1); s.step(); s.run.end({ winner: s.run.players[0] }); assert.throws(() => s.step(), /a mistake/); assert.deepEqual([said, s.run.over.won], [['1 true', '2 false'], true]);
  });
  test('takes the buttons out of the autopilot\'s hands: nobody tells them anything any more', async () => {
    for (const where of ['update', 'timer']) { const p = await play({ build(g: any) { walk(g); if (where === 'timer') g.after(1, () => g.end({ won: true })); return {}; }, update(g: any) { if (where === 'update' && g.time > 1) g.end({ won: true }); }, autopilot(_g: any, _s: any, pad: any) { pad.vector('move', 0, 1); } }, { auto: true }); p.go(1.2); const from = p.run.player.position.z; assert.ok(from < -1); p.go(2); assert.ok(from - p.run.player.position.z < 1, `${where}: he went on for ${(from - p.run.player.position.z).toFixed(1)} m`); assert.equal(p.run.input.vector('move').y, 0); }
  });
  test('of a challenge as well, and what went by unseen before it does not count as one', async () => {
    const seen: string[] = [], { s } = sessionOf({ build(g: any) { walk(g); return { n: 0 }; }, update(g: any, st: any) { if (g.time < 0.3 && g.time > 0.1) g.end({ won: false }); if (g.time > 1) st.n = 5; }, show(g: any, st: any) { if (g.over) seen.push(`${st.n} ${g.over.won}`); }, challenges: { five: { kind: 'moment', seconds: 9, verb: 'find', goal: 'Find five', label: 'things', target: 5, skip: 0.5, watch: (_g: any, st: any) => st.n } } }) as any;
    s.screens = null; s.scene = { challenge: 'five' }; await s.begin(false, 1); for (let i = 0; i < 120; i++) s.step(); assert.deepEqual([seen, s.trial.over?.won], [['5 true'], true]);
  });
  test('of a challenge is shown as the challenge has ended, however the game sees it and whatever has ended it', async () => {
    for (const [count, won] of [[6, false], [2, true]] as const) for (const where of ['update', 'each', 'timer', 'late']) {
      const seen: unknown[] = [], end = (g: any): void => { if (g.time > 0.5 && !g.over) g.end({ won }); }, { s } = sessionOf({ build(g: any) { walk(g); if (where === 'timer') g.after(0.5, () => g.end({ won })); if (where === 'late') g.engine.use('hunter', { step: () => end(g) }, 3.5); return {}; }, ...(where === 'update' || where === 'each' ? { [where]: end } : {}), show(g: any) { if (g.over) seen.push(g.over.won); }, challenges: { keys: { kind: 'moment', seconds: 9, verb: 'find', goal: 'Find keys', label: 'keys', target: 5, most: true, watch: () => count } } }) as any;
      s.screens = null; s.scene = { challenge: 'keys' }; await s.begin(false, 1); for (let i = 0; i < 180; i++) s.step(); assert.deepEqual([seen, s.result?.won], [[count >= 5], count >= 5], `${count} of 5, and the game ${won ? 'is won' : 'is lost'} in ${where}`);
    }
  });
  test('lets go of what the autopilot wanted to hold for a while, too', async () => { let did = false; const p = await play({ controls: 'shooter', build(g: any) { walk(g); g.after(1, () => g.end({ won: true })); return {}; }, autopilot(g: any, _s: any, pad: any) { if (g.time > 0.9 && !did) { did = true; pad.press('fire', 4); } } }, { auto: true }); p.go(0.98); assert.equal(p.run.input.held('fire'), true); p.go(0.1); assert.equal(p.run.input.held('fire'), false); });
  test('has its last show() before its results, also where a door or a shot ends it behind the rules and the results come at once', async () => {
    for (const hold of [0, 0.5]) { const log: string[] = [], { s } = sessionOf({ build(g: any) { walk(g); g.engine.use('door', { step() { if (g.time > 0.5 && !g.over) g.end({ won: true, hold }); } }, 2); return {}; }, show(g: any) { if (g.over) log.push('the last show'); } }) as any; s.wantsClip = false; s.replays = true; s.screens = { loading() {}, frame() {}, show(p: string) { if (p === 'over') log.push('the results'); } }; await s.begin(false); for (let i = 0; i < 120; i++) s.step(); assert.deepEqual(log, ['the last show', 'the results'], `hold: ${hold}`); }
  });
  test('comes to its results also where a tester has made the time stand still', async () => {
    const { s, seen } = await runs({ build(g: any) { walk(g); return {}; } }); for (let i = 0; i < 30; i++) s.step(); s.pause(true); s.dev.speed = 0; s.run.end({ won: true }); s.pause(false); s.looping = true; for (let t = 1000; t < 5000; t += 17) s.turn(t, false); assert.equal(s.phase, 'over'); assert.equal(seen.at(-1), 'over'); await s.begin(false); s.looping = true; const { time } = s.run; for (let t = 9000; t < 10000; t += 17) s.turn(t, false); assert.equal(s.run.time, time, 'while the run is on it does');
  });
  test('stands for 2.2 seconds, or as long as the game says; the world and its sequences go on meanwhile', async () => {
    for (const [hold, long] of [[undefined, 2.2], [5, 5], [0, 0]] as const) {
      const { s, seen, go } = await runs({ build(g: any) { walk(g); const st = { bus: 0 }; g.run(function* () { yield 1; g.end({ won: true, hold }); for (;;) { yield; st.bus += 1 / 60; } }); return st; } }); go(1.02); assert.ok(s.run.over); go(long - 0.1); assert.deepEqual(seen.filter((x) => x === 'over'), hold === 0 ? ['over'] : []); go(0.2); assert.equal(s.phase, 'over'); assert.ok((s as any).state.bus > long, `it has gone ${(s as any).state.bus} s`);
    }
    const p = await play({ build: (g: any) => { walk(g); return {}; } }); for (const hold of [-1, 21, NaN, '5']) assert.throws(() => p.run.end({ won: true, hold }), /g\.end[^]*hold[^]*Fix: /); assert.equal(p.run.over, null);
  });
  test('goes on in the tools as well, for a second or as long as the game says, and they know when it was; then the run is done', async () => {
    const { hook } = await import('../engine/src/boot.ts'); for (const hold of [undefined, 4]) {
      const { s, bench } = sessionOf({ build(g: any) { walk(g); g.after(2, () => g.end({ won: true, hold })); return {}; } }) as any; Object.assign(bench, { gpu: { timings: {} }, rays: { stats: {} } }); hook(s); const tool = (globalThis as any).gecam; await tool.begin(true, 1); assert.deepEqual([(await tool.advance(1.5, 0)).ended], [null]);
      const st = await tool.advance(10, 0); assert.ok(Math.abs(st.ended - 2) < 0.05 && Math.abs(st.time - st.ended - (hold ?? 1)) < 0.05, `it ended at ${st.ended} s, and the world went on to ${st.time} s`); assert.equal((await tool.advance(5, 0)).time, st.time);
    }
  });
  test('who has seen enough of it, or looks away, gets the results at once, and no pause of a run that is over; his score is kept all the same', async () => {
    const { s, seen, go } = await runs({ build(g: any) { walk(g); g.after(1, () => g.end({ won: true, score: 70, hold: 9 })); return {}; } }); go(1.5); assert.deepEqual([s.phase, seen.includes('pause')], ['play', false]); s.input.requestPause('button'); go(0.1); assert.deepEqual([s.phase, seen.includes('pause')], ['over', false]); assert.equal(s.saved.get('best score', 0), 70);
  });
  test('takes along what hums until somebody stops it, for nobody is left who would; surroundings and music stay', async () => {
    const stopped: string[] = [], sound = (name: string, o: object): object => ({ name, loop: true, asked: {}, song: false, stop: (fade: number) => stopped.push(`${name} ${fade}`), ...o }), all = [sound('the shower', {}), sound('a shot', { loop: false }), sound('the music', { song: true }), sound('his breath', { asked: null })];
    const { s, go } = await runs({ build(g: any) { g.made.set('sound', { sources: all, play() {} }); walk(g); g.after(0.5, () => g.end({ won: false })); return {}; } }); go(2.5); assert.deepEqual([s.phase, stopped], ['play', []]); go(0.5); assert.deepEqual([s.phase, stopped], ['over', ['the shower 1.2']]); go(1); assert.equal(stopped.length, 1);
  });
});
