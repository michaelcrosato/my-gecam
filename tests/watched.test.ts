// A scene that is only watched, an interview or a commercial: controls: 'none'. What it may leave out, who is not in it, what 52in1 hears of it, and spoken lines that are not written.
import { load, play, V } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { game } from '../engine/src/core/game.ts';
import { Settings } from '../engine/src/core/settings.ts';
import { Store } from '../engine/src/core/store.ts';
import { offerOf } from '../engine/src/hub/offer.ts';
import { actionsFor } from '../engine/src/input/sets.ts';
import { planTouch } from '../engine/src/ui/thumbs.ts';

const NEWS = { title: 'POST AND ALL', camera: 'betacam', date: '1991-11-08 15:35', controls: 'none', build() {} } as const, spec = (o: object = {}): any => ({ ...NEWS, ...o });
const { opensWithKeys } = await import(new URL('../tools/hub/catalogue-check.mjs', import.meta.url).href);
before(load);

describe('a scene that is only watched', () => {
  test('needs no autopilot, and everything else does', () => {
    assert.equal(typeof game(spec()).autopilot, 'function'); for (const controls of ['walk', 'drive', ['walk', 'drive']]) assert.throws(() => game(spec({ controls })), /"autopilot" is missing[^]*controls: 'none'/);
  });
  test('says what makes no sense in it', () => {
    assert.throws(() => game(spec({ together: 'split-screen co-op 2' })), /nobody plays, and there is `together`/); assert.throws(() => game(spec({ challenges: { a: { kind: 'short', verb: 'find', goal: 'Find it', lasts: true } } })), /nobody plays, and there is `challenges`/);
    assert.throws(() => game(spec({ controls: ['none', 'walk'], autopilot() {} })), /'none' stands beside other controls/); assert.throws(() => game(spec({ controls: 'nobody' })), /controls: 'none'/, 'and whoever looks for it by another name is told of it');
  });
  test('has nobody in it whom one could put on his feet, into a car or behind a camera, and says who can be', async () => {
    const FILM = (g: any) => { g.cam.tripod([4, 4], [0, 1, 0]); return {}; }, p = await play({ controls: 'none', build: FILM }), g = p.run; for (const at of [() => g.player.walk({ at: [0, 0] }), () => g.player.drive(g.vehicles.add('sedan_us', { at: [9, 0] }))]) assert.throws(at, /nobody plays a scene with controls: 'none'[^]*g\.people\.add/);
    assert.throws(() => g.cam.held('hand'), /no player holds the camera[^]*g\.cam\.film/); await assert.rejects(play({ controls: 'none', build: () => ({}) }), /no player holds the camera[^]*build\(\)/, 'also where the game forgets to say who films');
  });
  test('ends well by coming to its end', async () => {
    const p = await play({ controls: 'none', build(g: any) { g.cam.tripod([4, 4], [0, 1, 0]); g.after(1, () => g.end()); return {}; } }); p.go(1.5); assert.deepEqual(p.run.over, { won: true }); const q = await play({ controls: 'none', build(g: any) { g.cam.tripod([4, 4], [0, 1, 0]); g.after(1, () => g.end({ title: 'THE END' })); return {}; } }); q.go(1.5); assert.deepEqual(q.run.over, { won: true, title: 'THE END' });
    const r = await play({ build(g: any) { g.player.walk({ at: [0, 0] }); return {}; } }); assert.throws(() => r.run.end(), /"won" is missing/, 'whoever plays wins or loses');
  });
  test('and whoever asks how the run stands is told what was last said, not where a player stands who is not there', async () => {
    const p = await play({ controls: 'none', build(g: any) { g.cam.tripod([4, 4], [0, 1, 0]); void g.player; g.after(1, () => g.log('the letter box has moved')); return {}; } }, { auto: true }); p.go(3); assert.deepEqual(p.session.report(), ['last in the log: 1.0 s the letter box has moved']);
  });
  test('puts nothing on the glass of a phone but what the scene itself has added', () => {
    assert.deepEqual(planTouch('none', {}, null), { stick: undefined, run: undefined, look: undefined, buttons: [], corner: [], rocker: undefined, lost: [] });
    const own = { next: { type: 'button', pad: 'cross', keys: 'Space', label: 'Next channel' } } as const, all = actionsFor('none', own as any) as any; assert.deepEqual(Object.keys(all), ['next']); assert.deepEqual(planTouch('none', all, new Set(['next']), { own: ['next'] }).buttons, [{ action: 'next' }]);
  });
  test('is no round of 52in1: nothing of a session, no tag for how one plays it, and the one button there is for its card', () => {
    const o = offerOf(spec({ hub: { about: 'A farmer and his letter box.' } }), { parts: ['people', 'cam'], asked: [], seconds: 50, goes: false }); assert.deepEqual([o.ways, o.modes, o.seats, o.main, o.goal, o.howto, o.minutes, o.players, o.challenges], [[], [], [], '', '', '', null, null, []]);
    assert.equal(o.controls, 'Esc or Options to pause'); assert.ok(opensWithKeys(o.controls)); assert.deepEqual(o.tags, ['3d', 'gamepad', 'touch']); assert.deepEqual(o.notes, []);
    assert.deepEqual(offerOf(spec({ controls: 'walk' }), {}).ways, ['parallel 1-4', 'ghost 2-4'], 'everything else is, as before');
  });
});

describe('whoever was never put anywhere', () => {
  const SCENES: [string, (g: any) => void, string][] = [
    ['is not run over', (g) => { g.vehicles.add('pickup_us', { at: [0, 30], facing: 0, speed: 14 }); }, 'a pickup drives across [0, 0]'],
    ['is not shot', (g) => { const p = g.people.add('man_denim_jacket', { at: [0, 6], facing: 0 }); g.after(0.5, () => { for (let i = 0; i < 6; i++) g.weapons.fire('rifle', V(0, 1.2, 5), V(0, 0, -1), p); }); }, 'a rifle is fired across [0, 0]'],
    ['is not blown up', (g) => { g.after(0.5, () => g.weapons.blast(V(1.5, 0.1, 0), 1)); }, 'a grenade goes off beside [0, 0]'],
  ];
  for (const [what, build, how] of SCENES) test(`${what}: ${how}`, async () => {
    // With controls for a player who has not come yet, which is what a scene with a cameraman was made with so far.
    for (const controls of ['walk', 'none']) { const p = await play({ controls, build(g: any) { build(g); g.cam.tripod([12, 12], [0, 1, 0]); void g.player; return {}; } }); p.go(4); assert.equal(p.run.player.health, 100, `${controls}: ${p.log().join(' | ').slice(0, 300)}`); }
  });
  test('and once he stands there he is', async () => { const p = await play({ build(g: any) { g.vehicles.add('pickup_us', { at: [0, 30], facing: 0, speed: 14 }); g.player.walk({ at: [0, 0], facing: 0 }); return {}; } }); p.go(4); assert.ok(p.run.player.health < 60, `${p.run.player.health}`); });
});

describe('captions: false', () => {
  const store = () => { const all = new Map<string, string>(), area = { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k), key: (i: number) => [...all.keys()][i] ?? null, get length() { return all.size; }, clear: () => all.clear() }; return { all, open: (own?: object) => new Settings(new Store('T', 'g1', area as any).part('prefs'), own) }; };
  test('is what a player of this game starts with, and what he chooses himself comes first', () => {
    const { all, open } = store(), OFF = { captions: 'off' }; assert.equal(open(OFF).value.captions, 'off'); assert.equal(open().value.captions, 'on', 'any other game writes them');
    const s = open(OFF); s.set('captions', 'large'); assert.equal(open(OFF).value.captions, 'large', 'on his next visit too'); s.reset(['captions']); assert.equal(s.value.captions, 'off', '"Back to normal" is the game as it is meant'); assert.ok(!/captions/.test([...all.values()].join()), 'and what nobody has chosen is not written down');
    s.set('captions', 'on'); assert.equal(open(OFF).value.captions, 'on');
  });
  test('is a yes or a no', () => { assert.equal(game(spec({ captions: false })).captions, false); assert.throws(() => game(spec({ captions: 'off' })), /captions must be a boolean/); });
});
