// The heart of a game without a browser: the autopilot's hands, what a game keeps, and the report on a run that does not end.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Bot } from '../engine/src/core/autopilot.ts';
import { game } from '../engine/src/core/game.ts';
import { Saved } from '../engine/src/core/saved.ts';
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

describe('the autopilot', () => {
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
    const s = new Saved('T', true), list = [1, 2]; assert.equal(s.get('best', 7), 7); s.set('list', list); list.push(3); assert.deepEqual(s.get('list', [] as number[]), [1, 2]); s.get('list', [] as number[]).push(9); assert.deepEqual(s.get('list', []), [1, 2]);
    for (const bad of [NaN, Infinity, () => 1, undefined]) assert.throws(() => s.set('x', bad), /Fix: keep plain values/); const loop: any = {}; loop.self = loop; assert.throws(() => s.set('x', loop), /Fix/);
    s.locked = true; s.set('list', []); assert.deepEqual(s.get('list', []), [1, 2], 'the title screen writes nothing'); s.locked = false; s.clear(); assert.equal(s.get('list', null), null);
  });
  test('runs: a number or each run', () => {
    const spec = { title: 'T', controls: 'walk', build: () => ({}), autopilot() {} } as any; assert.equal(game(spec).seed, 1); assert.equal(game({ ...spec, seed: 'each run' }).seed, 'each run'); assert.throws(() => game({ ...spec, seed: 'each day' }), /seed/);
  });
});
