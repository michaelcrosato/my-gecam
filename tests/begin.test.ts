// One world is made at a time: whoever begins another one meanwhile, as the player does while the title makes its next scene, gets his own and nothing of the other. Here on the engine's own
// session without a browser; with real pictures and a real key in start.test.ts.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Bench, sessionOf, slab } from './seats-lab.ts'; // first of all, see there
import { CardFull } from '../engine/src/core/report.ts';
import { Engine } from '../engine/src/engine.ts';
import { playRound } from '../engine/src/hub/play.ts';
import { GameScreens } from '../engine/src/ui/screens.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('one world at a time', { timeout: 120000 }, () => {
  /** A game whose world is made in parts, by the engine's own way to do that: each part puts down a box with the number of its run on it. `shown`: the screens it calls for. `flat`: without a breath between the parts. */
  const parts = (spec: object = {}, flat = false) => {
    const log: string[] = [], shown: string[] = []; let runs = 0;
    const { s, bench } = sessionOf({ *build(g: any) { const n = ++runs; for (let i = 1; i <= 8; i++) { const b = slab(i - 4, 0.5, -6, 1, 1, 1); b.name = `run ${n}`; g.world.add(b); log.push(`${n}.${i}`); yield; } g.player.walk({ at: [0, 0] }); return {}; }, ...spec });
    (s as any).wantsClip = false; if (!flat) Object.assign(bench, { left: [], stops: false, within: false, fits() {}, piecemeal: Engine.prototype.piecemeal }); s.screens = { show: (p: string) => { shown.push(p); }, frame() {}, loading() {} } as any;
    return { s, log, shown, stands: () => { const all: Record<string, number> = {}; bench.scene.traverse((o) => { if (/^run/.test(o.name)) all[o.name] = (all[o.name] ?? 0) + 1; }); return all; }, until: async (what: string) => { for (let k = 0; !log.includes(what); k++) { if (k > 5000) throw new Error(`${what} never came: ${log.join(' ')}`); await wait(0); } } };
  };
  test('whoever begins while another world is being made gets his own, and nothing of the other in it', async () => {
    const { s, log, shown, stands, until } = parts(), title = s.begin(true); await until('1.3'); const run = s.begin(false), [first, second] = await Promise.all([title, run]);
    assert.deepEqual(stands(), { 'run 2': 8 }); assert.deepEqual(shown, ['play'], 'nothing of the title in between'); assert.deepEqual([s.phase, s.run.demo, s.tries], ['play', false, 1]); assert.ok(!log.includes('1.8'), 'nobody goes on with what nobody wants'); assert.deepEqual([first, second], [false, true], 'each hears whether his stands');
  });
  test('three in a row: only the last one is made, and what was not played is no try', async () => {
    const { s, log, stands, until } = parts({ seed: 'each run' }), all = [s.begin(false)]; await until('1.2'); all.push(s.begin(true), s.begin(false)); await Promise.all(all);
    assert.deepEqual(log.filter((l) => l.endsWith('.1')), ['1.1', '2.1']); assert.deepEqual(stands(), { 'run 2': 8 }); assert.deepEqual([s.phase, s.tries, s.run.seed], ['play', 1, 1], 'his first run is still the first world');
    await s.begin(false); assert.deepEqual([s.tries, s.run.seed], [2, 2]); const title = parts().s; for (const seed of [1, 2]) { assert.equal(await title.begin(true), true); assert.deepEqual([title.run.seed, title.tries], [seed, 0], 'the title goes from world to world as ever'); }
  });
  test('a card without room gets everything back, and the world is made once more on a lighter engine; if that has no room either it is said', async () => {
    for (const helps of [true, false, null]) { // null: the browser gives no second one at all
      const { s, log, shown } = parts(), given: string[] = [], bench = (name: string, room: boolean): any => { const b: any = Object.assign(new Bench(), { left: [], stops: false, within: false, fits() {}, piecemeal: Engine.prototype.piecemeal }); b.device.destroy = () => given.push(name); if (!room) b.warmUp = async () => { throw new CardFull('no room'); }; return b; };
      const first = bench('the first', false), light = bench('the lighter one', !!helps); s.engine = first; s.lighter = async () => { given.push('another'); if (helps === null) throw new Error('no graphics card'); return light; }; let took = 0; s.onEngine = () => { took++; };
      if (helps) { assert.equal(await s.begin(false), true); assert.deepEqual([shown, s.tries, s.run.engine === light], [['play'], 1, true]); } else { await assert.rejects(s.begin(false), CardFull, 'what is said is that the card is full'); assert.deepEqual(shown, []); }
      assert.deepEqual([given, took, log.filter((l) => l.endsWith('.1')).length], [['the first', 'another'], helps === null ? 0 : 1, helps === null ? 1 : 2], 'once, and the card is empty before'); assert.equal(s.engine, helps === null ? first : light);
    }
  });
  test('what a build has written down counts once: not again when it is made once more, and not at all when nobody plays it', async () => {
    const spec = { *build(g: any) { g.saved.set('lives', g.saved.get('lives', 3) - 1); g.saved.set('visits', { n: 1 }); yield; yield; g.player.walk({ at: [0, 0] }); return {}; } }, kept = (s: any): unknown => JSON.parse(s.store.area.getItem('gecam:Lab:saved')).values;
    const { s } = parts(spec), full = Object.assign(new Bench(), { left: [], stops: false, within: false, fits() {}, piecemeal: Engine.prototype.piecemeal, warmUp: async () => { throw new CardFull('no room'); } }) as any; full.device.destroy = () => {}; s.saved.set('tapes', 5); s.engine = full; s.lighter = async () => new Bench() as any; let closed = 0; (s as any).clip = { rest() {}, close() { closed++; } }; s.screens = null; await s.begin(false); assert.deepEqual([kept(s), s.tries], [{ tapes: 5, lives: 2, visits: { n: 1 } }, 1]); assert.deepEqual([s.clip, (s as any).wantsClip, closed], [null, true, 1], 'what was recorded lies on the card that is gone: another one begins');
    const wrote: number[] = [], two = parts({ *build(g: any) { yield* spec.build(g); wrote.push(g.saved.get('lives', 0)); for (let i = 0; i < 50; i++) yield; return {}; } }).s; two.saved.set('lives', 3); const first = two.begin(false); while (!wrote.length) await wait(0); assert.equal((kept(two) as any).lives, 3, 'whoever closes the page now has lost nothing'); const second = two.begin(false); assert.deepEqual(await Promise.all([first, second]), [false, true]); assert.deepEqual([wrote, (kept(two) as any).lives, two.tries], [[2, 2], 2, 1]); const bad = parts({ build(g: any) { g.saved.clear(); throw new Error('broken'); } }).s; bad.saved.set('tapes', 5); await assert.rejects(bad.begin(false), /broken/); assert.deepEqual(kept(bad), { tapes: 5 });
    const last = parts({ build(g: any) { const n = g.tries; g.engine.use('diary', { end: () => g.saved.set('reels', n ? 0 : 3) }); if (n) throw new Error('broken'); g.player.walk({ at: [0, 0] }); return {}; } }).s; last.saved.set('reels', 1); await last.begin(false); for (let i = 0; i < 2; i++) { await assert.rejects(last.begin(false), /broken/); assert.deepEqual(kept(last), { reels: 3 }, 'what the run before kept as it ended stays, and one that never stood keeps nothing'); }
  });
  test('what happens in the seconds of a challenge that go by unseen decides nothing, and its time begins behind them', async () => {
    const seen: number[] = [], of = async (more: object, spec: object = {}): Promise<any> => { const { s } = sessionOf({ ...spec, build: (g: any) => { g.player.walk({ at: [0, 0] }); return {}; }, challenges: { x: { kind: 'short', verb: 'collect', goal: 'Get one', target: 1, label: 'items', seconds: 5, skip: 1, ...more } } }); s.screens = { show() {}, frame() {}, loading() {} } as any; (s as any).wantsClip = false; s.asPlayer = true; s.scene = { challenge: 'x' }; await s.begin(false, 1); return s; }, steps = (s: any, n: number): any => { for (let i = 0; i < n && !s.trial.over; i++) s.step(); return s.trial.over; };
    const a = await of({ watch: (g: any) => { seen.push(g.time); return { score: Number(g.time > 0.2 && g.time < 0.5), lost: g.time < 0.1 }; } }); assert.ok(a.run.time > 1 && !a.trial.over && a.trial.score === 0 && !seen.length, `${a.run.time} ${JSON.stringify(a.trial.over)}`); assert.deepEqual([steps(a, 400).won, Math.round(a.run.time - a.trial.from)], [false, 5]);
    const c = await of({ watch: (g: any) => Number(g.time > 2) }, { update(g: any) { if (g.time > 0.2 && g.time < 0.4) g.end({ won: false }); } }); assert.ok(c.run.time > 1 && c.run.over === null && !c.trial.over, 'nor does the game end there by its own rules'); assert.equal(steps(c, 400).won, true);
    const b = await of({ lasts: true, target: undefined, label: undefined, watch: (g: any) => ({ score: 0, lost: g.time > 1.6 }) }); assert.ok(steps(b, 400).score < 0.8, `${b.trial.over.score} s of half a second`);
  });
  test('a build that waits for what never comes is told so; one that has a lot to do is not', async () => {
    const waits = parts({ *build(g: any) { const state = { ready: false }; g.after(1, () => { state.ready = true; }); for (let n = 0; !state.ready; n++) { if (n > 60000) throw new Error('nobody has said anything'); yield; } return state; } }, true); await assert.rejects(waits.s.begin(false), /^GecamError: build: it has said yield \d+ times in a row[\s\S]*Fix: nothing moves while the world is built.*g\.run/);
    const long = parts({ *build(g: any) { for (let i = 0; i < 30000; i++) { if (i % 3000 === 0) g.world.add(slab(i / 3000, 1, -5, 0.5, 0.5, 0.5)); yield; } return {}; } }, true); assert.equal(await long.s.begin(false), true);
  });
  test('a round that is over before the world stands: nobody goes on making it, and no picture is taken of it', async () => {
    const g = globalThis as any, was = { document: g.document, requestAnimationFrame: g.requestAnimationFrame }, on: Record<string, (e: object) => void> = {}, said: string[] = [], { s, log, until } = parts(); let asked = 0;
    g.document ??= { hidden: false, pointerLockElement: null, exitPointerLock() {} }; g.requestAnimationFrame = () => { asked++; return 0; };
    try {
      s.screens = { show: (p: string) => said.push(`shows ${p}`), frame() {}, loading() {}, sign: (w: string | null) => said.push(`writes ${w}`), done: () => said.push('done') } as any; const client = { active: true, on: (e: string, f: (e: object) => void) => { on[e] = f; return () => { delete on[e]; }; }, time: () => -Infinity, rng: () => () => 0.5, ready: () => said.push('ready'), fail: (w: string) => said.push(`fails: ${w}`), send: () => true, progress() {}, result() {} } as any;
      const round = playRound(s, client, { me: 0, host: 0, players: [{ id: 0, name: 'A', color: '#ff0000' }, { id: 1, name: 'B', color: '#00ff00' }], mode: 'parallel', seed: 5, limitMs: 600000 } as any, () => said.push('the loading screen goes')); await until('1.3'); on.end!({ reason: 'sat-out' }); await round;
      assert.deepEqual(said, ['done']); assert.deepEqual([s.round!.round.phase, asked], ['over', 0]); assert.ok(!log.includes('1.8'), log.join(' '));
    } finally { (s.round as any)?.ticks(); Object.assign(g, was); if (!was.document) delete g.document; }
  });
  test('a lighter engine that takes over gets the size of the window at once; and while Restart is making its world, no picture is taken for the page that is still open', () => {
    for (const [phase, busy, want] of [['play', false, ['fit']], ['pause', false, ['fit', 'picture']], ['pause', true, ['fit']]] as const) {
      const log: string[] = [], engine = { gpu: { uniforms: () => ({ wgsl: () => '' }), pass: () => ({}) }, fit: () => log.push('fit') }, u: any = Object.create(GameScreens.prototype), put = (o: object): void => { for (const [k, value] of Object.entries(o)) Object.defineProperty(u, k, { value, writable: true }); };
      put({ stage: { clientWidth: 1280, clientHeight: 720 }, s: { engine, phase, settings: { value: { picture: 'full' } } }, input: { device: 'keys' }, hud: { place() {} }, phase, busy, fitted: '', retake: () => log.push('picture') });
      u.takes(); assert.deepEqual(log, [], 'before the page has a size'); u.fit(true); assert.deepEqual(log.splice(0), want); u.fit(true); assert.deepEqual(log, [], 'it has the size it had'); u.takes(); assert.deepEqual(log, want);
    }
  });
  test('the title says nothing when the player has not waited for its scene', async () => {
    const g = globalThis as any, was = g.requestAnimationFrame, said: unknown[] = []; g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1); const { s, shown, until } = parts(), failed = (s as any).failed; (s as any).failed = (e: unknown) => { said.push(e); };
    try { const scene = s.fadeTo(() => s.begin(true)); await until('1.4'); await s.begin(false); assert.equal(await scene, false); assert.deepEqual([said, shown, s.phase], [[], ['play'], 'play']); } finally { g.requestAnimationFrame = was; (s as any).failed = failed; }
  });
});
