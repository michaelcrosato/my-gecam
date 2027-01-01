// The heart of a game without a browser: the autopilot's hands, what a game keeps, and the report on a run that does not end.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Bot } from '../engine/src/core/autopilot.ts';
import { game } from '../engine/src/core/game.ts';
import { MODELS } from '../engine/src/camera/models.ts';
import { crew, hire } from '../engine/src/core/aside.ts';
import { Readings } from '../engine/src/core/readings.ts';
import { Scripts, type Wait } from '../engine/src/core/script.ts';
import { report } from '../engine/src/core/report.ts';
import { Saved } from '../engine/src/core/saved.ts';
import { memory, Store } from '../engine/src/core/store.ts';
import { presets } from '../engine/src/input/presets.ts';
import { World } from '../engine/src/world/index.ts';
import { rig } from './helpers/input.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), DT = 1 / 60;
/** A floor, maybe walls, and a player who goes where the stick points, at walking pace. `film` is where somebody else's camera stands; else he carries it. */
function lab(walls: [number, number, number, number][] = [], film?: THREE.Vector3) {
  const r = rig({ actions: presets.walk() as any }) as any, scene = new THREE.Scene(), player: any = { position: V(0, 0, 0), head: V(0, 1.62, 0), heading: 0, pitch: 0, speed: 0, alive: true, vehicle: null, person: null, atHand: null };
  const g: any = { time: 0, rng: null, scene, input: r.input, player, made: new Map([['player', player]]), journal: [], log: (t: string) => g.journal.push([g.time, t]), cam: { position: film ?? V(0, 1.6, 0) }, people: { all: [] }, engine: { scene } };
  g.world = new World(g); const box = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); scene.add(m); g.world.add(m); };
  box(0, -0.1, 0, 40, 0.2, 40); for (const [x, z, w, d] of walls) box(x, 1.5, z, w, 3, d);
  const bot = new Bot(g), step = (plan: (b: Bot) => void): void => {
    bot.fresh(); plan(bot); r.input.update(DT); g.time += DT;
    const m = r.input.vector('move'), l = r.input.look('look'), a = (player.heading * Math.PI) / 180; player.heading -= (l.yaw * 180) / Math.PI; player.pitch += (l.pitch * 180) / Math.PI;
    const to = player.position.clone().add(V((Math.cos(a) * m.x + Math.sin(a) * m.y) * 1.4 * DT, 0, (Math.sin(a) * m.x - Math.cos(a) * m.y) * 1.4 * DT));
    if (g.world.sees(player.position.clone().setY(0.6), to.clone().setY(0.6).add(to.clone().sub(player.position).multiplyScalar(12)))) player.position.copy(to);
    const h = (player.heading * Math.PI) / 180; player.head.set(player.position.x, 1.62, player.position.z); if (!film) g.cam.position.set(player.position.x + Math.sin(h) * 0.19, 1.45, player.position.z - Math.cos(h) * 0.19);
  };
  return { g, bot, player, input: r.input, go(seconds: number, plan: (b: Bot) => void) { for (let i = 0; i < seconds * 60; i++) step(plan); } };
}

describe('sequences', () => {
  /** In which step each part of it runs. */
  const steps = (waits: (tick: () => number) => Wait[], n = 200): number[] => { const s = new Scripts(), at: number[] = []; let tick = 0; s.run(function* () { for (const w of waits(() => tick)) { yield w; at.push(tick); } }); for (tick = 1; tick <= n; tick++) s.step(DT); return at; };
  test('a wait takes at least a step, also right after a condition, so what is switched on for a moment is on for one', () => {
    assert.deepEqual(steps((t) => [() => t() === 5, DT, DT]), [5, 6, 7]); const done = { done: false }; assert.deepEqual(steps((t) => [() => { if (t() === 3) done.done = true; return done.done; }, done, 0.001, () => true, 0.001]), [3, 3, 4, 4, 5]); assert.deepEqual(steps(() => [DT, DT]), [2, 3], 'and at the beginning');
  });
  test('a list waits for all of them, in whatever order they end, and says which entry is nothing to wait for', () => {
    const d = { done: false }; assert.deepEqual(steps((t) => [[DT, () => t() === 9, 0.05], [d, () => { if (t() === 20) d.done = true; return d.done; }], [], [null, undefined, [DT]], DT]), [9, 20, 20, 21, 22]); assert.deepEqual(steps((t) => [Array.from({ length: 30 }).reduce<Wait>((w) => [w], () => t() === 4)]), [4], 'however deep they lie');
    assert.deepEqual(steps((t) => [[() => t() === 3, () => t() === 7]]), [7], 'what was true for a moment has been'); const bad = (w: unknown) => () => { const s = new Scripts(); s.run(function* () { yield w as Wait; }); s.step(DT); s.step(DT); };
    assert.throws(bad([1, 'two']), /its second entry is nothing one can wait for/); assert.throws(bad([(function* () {})()]), /its first entry/); assert.throws(bad([Promise.resolve()]), /its first entry/); assert.throws(bad([1, 2, 3, {}]), /its 4th entry/);
  });
  test('longer ones end when they always did, and none at all waits for nothing', () => { assert.deepEqual(steps((t) => [0.5, () => t() === 60, 1, 0.25]), [31, 60, 118, 133]); assert.deepEqual(steps((t) => [() => t() === 5, 0]), [5, 5]); assert.deepEqual(steps(() => [[0], [{ done: true }, 0], [0], DT]), steps(() => [0, 0, 0, DT]), 'in a list as by itself: once in a step, and a loop round it does not go round for ever'); });
});

describe('the autopilot', () => {
  test('drives as well as it is told at that moment: a new driver for another road or speed, another skill for the same one', () => {
    const { g, bot } = lab(), said: string[] = [], road = {} as any, drive = (o: object) => bot.drive(road, o); (bot as any).v.set = () => {}; g.player.vehicle = { controls: {} }; g.vehicles = { follow: (_: unknown, o: any) => { said.push(`new ${o.kmh} ${o.skill}`); return { step() {}, able(s: number) { said.push(String(s)); } }; } };
    drive({ kmh: 160, skill: 0.2 }); drive({ kmh: 160, skill: 1 }); drive({ kmh: 200 }); assert.deepEqual(said, ['new 160 0.2', '0.2', '1', 'new 200 0.8', '0.8']);
  });
  test('lets go of what it does not set again, but finishes a press', () => {
    const l = lab(); l.go(0.1, (b) => { b.set('run', true); b.vector('move', 0, 1); }); assert.equal(l.input.held('run'), true); assert.equal(l.input.vector('move').y, 1);
    l.bot.press('interact', 0.3); l.go(0.05, () => {}); assert.equal(l.input.held('run'), false); assert.equal(l.input.vector('move').y, 0); assert.equal(l.input.held('interact'), true); l.go(0.5, () => {}); assert.equal(l.input.held('interact'), false);
  });
  test('looks at things however close they are, above, below and beside the lens', () => {
    for (const at of [[0.3, 1.2, 0], [0, 0.1, -0.3], [-0.2, 1.4, 0.2], [0.05, 2.6, 0], [0.6, 0.4, 0.5], [3, 1, 9]] as const) { const l = lab(), to = V(at[0], at[1], at[2]); let when = 0; l.go(3, (b) => { if (b.lookAt(to) && !when) when = l.g.time; }); assert.ok(when > 0 && when < 2, `${at}: ${when ? when.toFixed(2) + ' s' : 'never'}`); }
  });
  test('looks with his own eyes while somebody else films from the other side of the street', () => {
    for (const at of [[2, 1.2, 0], [-1, 1.4, -3], [0.6, 0.4, 0.9]] as const) { const l = lab([], V(-9, 1.3, 14)), to = V(at[0], at[1], at[2]); let when = 0; l.go(3, (b) => { if (b.lookAt(to) && !when) when = l.g.time; }); const off = ((Math.atan2(to.x, -to.z) * 180) / Math.PI - l.player.heading + 540) % 360 - 180; assert.ok(when > 0 && when < 2 && Math.abs(off) < 12, `${at}: ${when} s, ${off.toFixed(0)} degrees beside it`); }
    const l = lab([[0, -1.5, 6, 0.2]], V(-9, 1.3, 14)); let there = 0; l.go(12, (b) => { if (b.walkTo([4.5, -4], { near: 1.5 }) && !there) there = l.g.time; }); assert.ok(there > 0, 'near is what he sees, not what the camera sees');
  });
  test('says where it stands when a run does not end', () => {
    const l = lab([[3, 0, 0.2, 4], [5, 2, 4, 0.2], [5, -2, 4, 0.2], [7, 0, 0.2, 4]]); l.g.log('house cleared'); l.go(12, (b) => { b.walkTo([5, 0]); }); // a closed room
    const r = l.bot.report().join('\n'); assert.match(r, /the player at \[-?[\d.]+, 0\.0, -?[\d.]+\], heading -?\d+, within a metre for \d+ s/); assert.match(r, /walkTo \[5\.0, 0\.0\] for 1[12] s, but there is no way there on foot/); assert.match(r, /last in the log: 0\.0 s house cleared/);
    const free = lab(); free.go(1, (b) => { b.walkTo([0, -9]); }); assert.match(free.bot.report().join('\n'), /walkTo \[0\.0, -9\.0\] for 1 s, \d\.\d m to go/);
    free.go(1, () => {}); assert.match(free.bot.report().join('\n'), /does nothing by itself now/);
  });
});

describe('what a game keeps', () => {
  test('comes back as it was, never by reference, and refuses what cannot be written down', () => {
    const s = new Saved(), list = [1, 2]; assert.equal(s.get('best', 7), 7); s.set('list', list); list.push(3); assert.deepEqual(s.get('list', [] as number[]), [1, 2]); s.get('list', [] as number[]).push(9); assert.deepEqual(s.get('list', []), [1, 2]);
    for (const bad of [NaN, Infinity, () => 1, undefined]) assert.throws(() => s.set('x', bad), /Fix: keep plain values/); const loop: any = {}; loop.self = loop; assert.throws(() => s.set('x', loop), /Fix/);
    s.locked = true; s.set('list', []); s.clear(); assert.deepEqual(s.get('list', []), [1, 2], 'the title screen writes nothing, and forgets nothing'); s.locked = false; s.clear(); assert.equal(s.get('list', null), null);
  });
  test('under any name, also one that every object has already', () => {
    const part = () => store.part('saved'), store = new Store('G', 'g', memory()); for (const name of ['__proto__', 'constructor', 'toString']) for (const v of [8, { n: 1 }]) { const s = new Saved(part()); s.set(name, v); assert.deepEqual([s.get(name, null), new Saved(part()).get(name, null)], [v, v], name); }
  });
  test('runs: a number or each run', () => {
    const spec = { title: 'T', controls: 'walk', build: () => ({}), autopilot() {} } as any; assert.equal(game(spec).seed, 1); assert.equal(game({ ...spec, seed: 'each run' }).seed, 'each run'); assert.throws(() => game({ ...spec, seed: 'each day' }), /seed/);
    game({ ...spec, camera: { ...MODELS.vhs, rate: 30 } }); for (const camera of [{ ...MODELS.vhs, tape: undefined }, { lens: MODELS.vhs.lens }, 'vsh']) assert.throws(() => game({ ...spec, camera }), /camera[^]*Fix: /, 'a camera of the game\'s own needs all of its parts');
    for (const where of [[NaN, -77], [39], [39, '-77'], [, -77], new Array(2)]) assert.throws(() => game({ ...spec, where }), /where is[^]*Fix: /); game({ ...spec, where: [-90, 180] });
  });
});

describe('what goes out to whoever helps', () => {
  test('a report says what happened and where in the page, not where the page lies or who else has played', () => {
    const g = globalThis as any, was = g.document; g.document = { title: 'T', getElementById: () => null, querySelector: () => null };
    try {
      const at = ['at update (file:///Users/alice/Downloads/game.html?token=xyz:1:48291)', 'step@https://inside.example/a/b.html#x:2:99', 'at async blob:https://inside.example/1234-5678:3:4', 'at w (data:text/javascript;charset=utf-8,const%20f=(alice)=%3E1;(f)(2):5:6)', 'at x (file:///D:/Work%20(2)/alice/game%20(1).html:7:8)'], e = Object.assign(new Error('Failed to fetch https://inside.example/c.js?k=1 (see file:///D:/Work%20(2)/alice/c.glb).'), { stack: `Error: x\n${at.map((l) => `    ${l}`).join('\n')}` });
      assert.deepEqual(report(null, e).split('\n').slice(0, 6), ['T: Failed to fetch page (see page).', '  at update (page:1:48291)', '  step@page:2:99', '  at async page:3:4', '  at w (page:5:6)', '  at x (page:7:8)']);
      const run = { journal: [[1, 'out (Betsy)'], [2, 'Betsy took the key']], seats: [{ name: 'Bets' }, { name: 'Betsy' }], round: { players: [{ name: 'Betsy' }] }, seed: 3, time: 2 }, session: any = { spec: { title: 'T' }, run, tries: 1, checkpoint: null, choices: { words: '' }, dev: { words: '' }, engine: { device: {}, gpu: { timings: {} } }, cpuMs: 0 };
      assert.match(report(session), /last: 1\.0 out \(somebody\) \| 2\.0 somebody took the key/); run.round = null as any; assert.match(report(session), /out \(Betsy\)/, 'at one screen they are RED and BLUE, or who they play');
    } finally { if (was) g.document = was; else delete g.document; }
  });
  test('how long a press takes: not that of a press in a menu, in which no picture is taken', async () => {
    const g = globalThis as any, was = g.addEventListener, clock = performance.now, on: Record<string, (e: object) => void> = {}; g.addEventListener = (e: string, f: (e: object) => void) => { on[e] = f; }; performance.now = () => 9000; const s: any = { cpuMs: 4, run: { seed: 1 }, engine: { gpu: { profile: false, timings: {} }, view: { model: { rate: 60 } } } }, r = new Readings(s);
    try { r.on = true; on['keydown']!({ timeStamp: performance.now() - 5000 }); r.drawn(Promise.resolve()); await Promise.resolve(); assert.doesNotMatch(r.text, /KEY/); on['keydown']!({ timeStamp: performance.now() - 20 }); r.drawn(Promise.resolve()); await Promise.resolve(); assert.match(r.text, /KEY 20 MS/); } finally { r.on = false; performance.now = clock; if (was) g.addEventListener = was; else delete g.addEventListener; }
  });
  test('a helper that was hired before the next one was refused is sent home', () => {
    const g = globalThis as any, was = [g.document, g.Worker, Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'hardwareConcurrency')]; let live = 0; g.document = {}; Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true }); g.Worker = class { constructor() { if (live) throw new Error('quota'); live++; } terminate() { live--; } };
    try { hire(); assert.deepEqual([crew().helpers, crew().refused, live], [0, true, 0]); } finally { delete (navigator as any).hardwareConcurrency; [['document', was[0]], ['Worker', was[1]]].forEach(([k, v]) => { if (v) g[k as string] = v; else delete g[k as string]; }); }
  });
});
