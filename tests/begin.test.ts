// One world is made at a time: whoever begins another one meanwhile, as the player does while the title makes its next scene, gets his own and nothing of the other. Here on the engine's own
// session without a browser; with real pictures and a real key in start.test.ts.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Bench, play, sessionOf, slab } from './seats-lab.ts'; // first of all, see there
import * as THREE from 'three/webgpu';
import { CardFull } from '../engine/src/core/report.ts';
import { Engine } from '../engine/src/engine.ts';
import { Reel, takesOf } from '../engine/src/hub/attract.ts';
import { playRound } from '../engine/src/hub/play.ts';
import { ClipSaver } from '../engine/src/record/index.ts';
import { GameScreens } from '../engine/src/ui/screens.ts';
import { Turns } from '../engine/src/ui/turns.ts';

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
  test('while the next world is made, and where it breaks, a menu still gets the last one that stood, with the state that belongs to it', async () => {
    const seen: unknown[] = []; let n = 0; const { s } = parts({ *build(g: any) { const me = ++n; for (let i = 0; i < 3; i++) { if (s.world) { const [w, x] = s.world as [any, any]; seen.push([me, w.args.n === `${x.n}`, x.n]); } yield; } if (me === 3) throw new Error('broken'); g.player.walk({ at: [0, 0] }); return { n: me }; } });
    for (const k of [1, 2]) { s.args = { n: `${k}` }; await s.begin(k === 1); const [w, x] = s.world as [any, any]; assert.ok(w === s.run.forGame && x === (s as any).state && x.n === k); } s.args = { n: '3' }; await assert.rejects(s.begin(false), /broken/); assert.deepEqual(seen, [2, 2, 2, 3, 3, 3].map((me) => [me, true, me - 1])); assert.equal((s.world[1] as any).n, 2);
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
  test('a world that had no room is ended before another engine takes over, or what hums in it would hum for ever; and a clip that is still on its way then is closed when it comes', async () => {
    const log: string[] = [], bench = (name: string, room: boolean): any => { const b: any = Object.assign(new Bench(), { left: [], stops: false, within: false, fits() {}, piecemeal: Engine.prototype.piecemeal }), was = b.warmUp; b.warmUp = async () => { if (!room) throw new CardFull('no room'); return was(); }; b.device.destroy = () => log.push(`${name} is given back`); return b; };
    let n = 0; const { s } = parts({ build(g: any) { g.player.walk({ at: [0, 0] }); const k = ++n; g.engine.use('motor', { step() {}, end() { log.push(`motor ${k} stops`); } }); return {}; } }), first = bench('the first', true), make = ClipSaver.create, comes: ((c: any) => void)[] = [], clip = (name: string) => ({ rest() {}, close() { log.push(`${name} is closed`); } });
    const g = globalThis as any, had = g.AudioNode; g.AudioNode = class {}; (ClipSaver as any).create = () => new Promise((r) => { comes.push(r); }); try {
      s.engine = first; (s as any).wantsClip = true; await s.begin(false); first.warmUp = async () => { throw new CardFull('no room'); }; s.lighter = async () => bench('the lighter one', true); await s.begin(false); assert.deepEqual(log, ['motor 1 stops', 'motor 2 stops', 'the first is given back']); assert.equal(comes.length, 2, 'the new engine makes its own'); const own = clip('the new clip'); comes[0]!(clip('the old clip')); comes[1]!(own); await wait(0); assert.equal(log.at(-1), 'the old clip is closed'); assert.ok(s.clip === own as unknown);
    } finally { (ClipSaver as any).create = make; if (had) g.AudioNode = had; else delete g.AudioNode; }
    let made!: (r: any) => void; const late = { closed: 0, close() { this.closed++; } }, saver = Object.assign(Object.create(ClipSaver.prototype), { r: { close() {} }, old: null, make: () => new Promise((r) => { made = r; }) }), turns = saver.turn({ aspect: 2 }); saver.close(); made(late); await turns; assert.equal(late.closed, 1, 'one for a window that was being turned, too');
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

describe('while something is still on its way', { timeout: 60000 }, () => {
  const g = globalThis as any, was = { requestAnimationFrame: g.requestAnimationFrame, document: g.document };
  before(() => { g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1); g.document ??= { hidden: false }; }); after(() => { g.requestAnimationFrame = was.requestAnimationFrame; if (!was.document) delete g.document; });
  /** A game in whose finished page one thing is still being unpacked when the title stands: it is there once `come` has been called. `asks`: is called while a world is built. `late`: when the packer has seen somebody ask for it. `arrives`: the last of the page has come. */
  const page = async (o: { late?: { when?: number; play?: number }; asks?: (g: any, get: () => unknown) => void; slow?: boolean; watched?: number } = {}) => {
    const { Assets, NEVER } = await import('../engine/src/core/assets.ts'), shown: string[] = [], stages: string[] = []; let come!: () => void, arrives = (): void => {}, builds = 0; const there = new Promise<void>((r) => { come = r; }), whole = o.slow ? new Promise<void>((r) => { arrives = r; }) : undefined; Assets.loader('late thing', async () => { await there; return 'the thing'; });
    const get = (): unknown => s.assets.get('late_one'), { s, bench } = sessionOf({ build(run: any) { builds++; run.player.walk({ at: [0, 0] }); o.asks?.(run, get); return {}; } }), a = s.assets as any, item = { id: 'late_one', kind: 'late thing', about: '', files: {}, bytes: 0, licence: '', author: '', source: '', when: NEVER, ...o.late };
    s.screens = { show: (p: string) => { shown.push(p); }, frame() {}, loading: (_: unknown, stage: string) => { stages.push(stage); }, scene: () => null } as any; (s as any).wantsClip = false; a.source.items.late_one = item; a.late.set('late_one', item.when); a.count(); if (o.watched) a.source.scenes = [{ name: 'one', seconds: 1, watched: o.watched }]; if (whole) { a.source.whole = whole; a.arrived = false; void whole.then(() => { a.arrived = true; }); }
    let t = 0; return { s, bench, shown, stages, come, arrives: () => arrives(), builds: () => builds, get, /** So many refreshes of the screen. */ turn: (n: number) => { (s as any).looping = true; for (let i = 0; i < n; i++) s.turn((t += 1000 / 60)); } };
  };
  test('a title that asks for it too early stands still and is begun anew when it has come; but whoever has pressed Play by then is in his own run and stays there', async () => {
    for (const plays of [true, false]) {
      const { s, shown, come, turn, get } = await page(); await s.begin(true); turn(30); const time = s.run.time; assert.ok(time > 0.3); s.run.engine.use('asks', { step() { get(); } } as any); turn(20); assert.ok(s.run.time < time + 0.05, 'nobody goes on in half a world'); if (!plays) { come(); await wait(120); assert.deepEqual([shown, s.phase, s.run.demo], [['title', 'title'], 'title', true]); continue; }
      const run = s.begin(false); await wait(30); assert.deepEqual(shown, ['title'], 'he needs it as well'); come(); assert.equal(await run, true); await wait(120); assert.deepEqual([shown, s.phase, s.run.demo], [['title', 'play'], 'play', false], 'the title has taken it from him');
    }
  });
  test('it waits where the packer has stopped watching: of what the scene asks for after that nothing is known', async () => {
    const { s, turn, come } = await page({ watched: 0.5 }); await s.begin(true); turn(60); assert.ok(s.run.time >= 0.49 && s.run.time < 0.56, `it has gone on to ${s.run.time.toFixed(2)} s`); come(); await wait(10); turn(60); assert.ok(s.run.time > 1.3, 'and now it goes on');
  });
  test('what a run asks for before anything else is waited for before it is built, and not after it had to be thrown away', async () => {
    const { s, come, builds, shown } = await page({ late: { play: 0 }, asks: (g, get) => { if (!g.demo) get(); } }); await s.begin(true); const run = s.begin(false); await wait(20); assert.equal(builds(), 1, 'the title only'); come(); assert.equal(await run, true); assert.equal(builds(), 2, 'built once'); assert.deepEqual(shown, ['title', 'play']);
  });
  test('nobody plays before the last of the page has come: what is heard in a run lies there; and whoever waits is told for what', async () => {
    const { s, come, arrives, shown, stages } = await page({ slow: true }); await s.begin(true); come(); const run = s.begin(false); await wait(40); assert.deepEqual(shown, ['title'], 'everything is unpacked, and the sounds are still on the line'); arrives(); assert.equal(await run, true); assert.equal(s.phase, 'play'); assert.ok(!stages.includes('things'), 'his world was built meanwhile');
    const b = await page(); await b.s.begin(true); const from = b.s.begin(false, undefined, { at: [3, 3] }); await wait(20); assert.deepEqual([b.stages.at(-1), b.builds()], ['things', 1], 'from another place anything may be asked for: first all of it is unpacked'); b.come(); assert.equal(await from, true); assert.equal(b.builds(), 2);
  });
  test('late pictures say nothing about the graphics card while things are unpacked beside them, and soon after that they do', async () => {
    for (const weak of [false, true]) { const { s, come } = await page(), z = s as any; await s.begin(true); const watch = (seconds: number, rate: number): boolean => { for (let i = 0; i < seconds * rate; i++) z.watch(1 / rate, false, 1); return z.slow; }; assert.equal(watch(6, 20), false); come(); await s.everybody(); assert.equal(watch(0.8, 20), false, 'that was a moment ago'); assert.equal(watch(8, weak ? 25 : 60), weak, weak ? 'a card that goes on like that is too slow' : 'one that keeps up from then on is not'); }
  });
  test('a scene of the title that cannot be made, has no room on the card or breaks down again and again leaves the card where it is, or brings it back, for the menu is on it; and whoever plays then plays', async () => {
    const told = g.reportError; g.reportError = () => {}; try {
      for (const trouble of ['none', 'build', 'room', 'later'] as const) {
        let n = 0, t = 0; const { s, bench } = sessionOf({ clips: { one: { seconds: 12 }, two: { seconds: 12 } }, *build(w: any) { const me = w.demo ? ++n : 0; yield; if (me > 1 && trouble === 'build') throw new Error('a mistake in this scene'); w.player.walk({ at: [0, 0] }); return { me }; }, update(w: any, x: any) { if (x.me > 1 && trouble === 'later' && w.time > 3) throw new Error('it breaks down'); } }) as any, warm = bench.warmUp;
        Object.assign(bench, { left: [], stops: false, within: false, fits() {}, piecemeal: Engine.prototype.piecemeal, warmUp: async () => { if (n > 1 && s.run.demo && trouble === 'room') throw new CardFull('no room'); return warm(); } }); s.wantsClip = false; const turns = new Turns(), reel = new Reel(takesOf(s.spec)), u: any = Object.create(GameScreens.prototype), away: number[] = [];
        for (const [k, value] of Object.entries({ s, turns, reel, clip: null, stack: [1], stands: 0, leaves: 60, rolls: false, fresh: true, building: false, busy: false, phase: 'title', bare: null, held: null, input: {}, look: { style: 'vhs' }, still: { on: false, stop() {} }, veil: { classList: { add() {} } }, sign() {}, turn() {}, rests() {} })) Object.defineProperty(u, k, { value, writable: true });
        s.screens = { loading() {}, show() {}, scene: () => u.scene(), frame() {} }; reel.next(); await s.begin(true); s.looping = true; for (let i = 0; i < 60 * 70; i++) { s.turn((t += 1000 / 60), false); u.takeTurns(1 / 60); if (turns.away && i % 60 === 0) away.push(i / 60); if (i % 20 === 0 || u.building) await wait(0); }
        const second = away.filter((x) => x > 25).length; if (trouble === 'none') { assert.ok(second > 20 && n > 2, 'scene after scene'); continue; } assert.equal(turns.away, false, `${trouble}: nobody sees the menu any more`); assert.ok(trouble === 'later' ? second > 0 && second < 11 : !second, `${trouble}: the card was away at ${away}`); assert.ok(s.stuck && n < 5, `${trouble}: ${n} worlds`);
        assert.equal(await s.begin(false), true); s.looping = true; for (let i = 0; i < 30; i++) s.turn((t += 1000 / 60), false); assert.ok(!s.stuck && s.run.time > 0.4, `${trouble}: his own run does not go`);
      }
    } finally { g.reportError = told; }
  });
  test('one clip after the other: the one that stands there from the start is the first, and the next one is another', () => {
    const r = new Reel(['dock', 'yard', 'mill'].map((name) => ({ name, seconds: 12 }))), on = (): string => { r.scene(); return r.now.name; }, seen = [on()]; for (let i = 0; i < 4; i++) { r.want = r.next(); seen.push(on()); } assert.deepEqual(seen, ['dock', 'yard', 'mill', 'dock', 'yard']); assert.equal(on(), 'yard', 'back from a run it is the one it was');
    const asked = new Reel(r.takes); asked.want = asked.named('mill'); asked.scene(); asked.want = asked.next(); asked.scene(); assert.equal(asked.now.name, 'dock', 'whoever was asked for by name comes before them');
  });
  test('the next scene of a title is not begun before everything is here, or the picture would be dark until then', () => {
    let built = 0; const u: any = Object.create(GameScreens.prototype), turns = new Turns(2), s: any = { run: { time: 0, over: null }, phase: 'title', assets: { coming: true } }, put = (o: object): void => { for (const [k, value] of Object.entries(o)) Object.defineProperty(u, k, { value, writable: true }); };
    put({ s, clip: null, turns, stack: [1], stands: 0, rolls: false, fresh: false, building: false, input: {}, build: () => { built++; } }); for (let i = 0; i < 9; i++) u.takeTurns(1); assert.equal(built, 0); s.assets.coming = false; u.takeTurns(0.02); assert.equal(built, 1, 'then at once');
  });
});

describe('what is made once', () => {
  test('stays from run to run with all that hangs on it, is the same whichever run has made it, and leaves the chance of that run alone', async () => {
    const paints: number[] = [], seen: any[] = [], { s } = sessionOf({ seed: 'each run', build(g: any) {
      const before = g.rng.dice, wood = g.once('wood', () => { const map = new THREE.DataTexture(new Uint8Array(4), 1, 1); paints.push(g.rng.next()); return { skins: [new THREE.MeshStandardMaterial({ map })], shape: new THREE.BoxGeometry(1, 1, 1), n: 3 }; }); seen.push({ wood, dice: g.rng.dice === before });
      g.world.add(new THREE.Mesh(wood.shape, wood.skins[0]), { at: [2, 0, 2] }); g.player.walk({ at: [0, 0] }); return {}; } }) as any; s.wantsClip = false; s.screens = null; for (let i = 0; i < 3; i++) await s.begin(false);
    const [a, b, c] = seen; assert.ok(a.wood === b.wood && b.wood === c.wood); assert.deepEqual([paints.length, a.dice, b.dice], [1, true, true]); const { skins: [skin], shape } = a.wood; for (const x of [skin, skin.map, shape]) assert.equal(x.userData.keep, true); assert.equal(skin.clone().userData.keep, undefined, 'a copy belongs to its run');
    const other = sessionOf({ build(g: any) { g.once('snow', () => 1); paints.push(g.once('wood', () => g.rng.next())); g.player.walk({ at: [0, 0] }); return {}; } }).s as any; other.wantsClip = false; other.screens = null; await other.begin(false, 77); assert.equal(paints[0], paints[1], 'by its name alone, whatever the run');
  });
  test('however deep it lies, and whatever goes round in a ring; but a copy of a shape belongs to its run, like that of a material, and goes with it', async () => {
    const p = await play({ build(g: any) { g.player.walk({ at: [0, 0] }); return {}; } }), g = p.run, deep = (x: unknown): object => ({ a: { b: [{ c: new Map([['d', { e: { f: [x] } }]]) }] } }), skin = new THREE.MeshStandardMaterial(), key = new THREE.BoxGeometry(), ring: any = { skin }; ring.self = ring; g.once('deep', () => [deep(ring), new Map([[key, 1]])]); assert.deepEqual([skin.userData.keep, key.userData.keep], [true, true]); for (const bad of [deep(new THREE.Group()), new Map([[new THREE.Mesh(), 1]])]) assert.throws(() => g.once('bad', () => bad), /belongs to the one world/);
    const land = g.once('land', () => { const s = new THREE.PlaneGeometry(4, 4, 2, 2); s.userData['name'] = 'moor'; return s; }), own = land.clone(), gone: string[] = []; land.addEventListener('dispose', () => gone.push('the kept one')); own.addEventListener('dispose', () => gone.push('its copy')); assert.deepEqual([own.userData, own.userData.keep, own.attributes.position.count], [{ name: 'moor' }, undefined, 9]); for (const s of [land, own]) g.scene.add(new THREE.Mesh(s, skin)); (Engine.prototype as any).release.call({ renderer: {} }, g.scene); assert.deepEqual(gone, ['its copy']);
  });
  test('is nothing that belongs to one world, and has a name', async () => {
    const p = await play({ build(g: any) { g.player.walk({ at: [0, 0] }); return {}; } }), g = p.run; for (const bad of [() => new THREE.Group(), () => ({ all: [new THREE.Mesh()] })]) assert.throws(() => g.once('x', bad), /g\.once: "x"[^]*Fix: keep what it is made of/); assert.equal(g.once('x', () => 5), 5, 'what was refused is not kept'); for (const [n, f] of [['', () => 1], [3, () => 1], ['y', undefined]]) assert.throws(() => g.once(n, f), /g\.once[^]*Fix: /);
  });
});
