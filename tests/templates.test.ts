// The starter games and the example in the guide are what agents copy first: they must compile, play and end.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { add, airfield } from './flight-lab.ts'; // first of all: it reads aircraft and cars before the engine learns to decode sounds, which Node cannot
import { floor } from './vehicles-lab.ts';
import { bundle } from '../tools/lib/bundle.mjs';
import { Stage } from '../tools/lib/stage.mjs';
import type { Person } from '../engine/src/people/index.ts';
import { field, load } from './people-lab.ts';

const root = path.resolve(import.meta.dirname, '..'), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
const games: Record<string, string> = Object.fromEntries(fs.readdirSync(path.join(root, 'tools/templates')).map((f) => [f.replace('.ts', ''), fs.readFileSync(path.join(root, 'tools/templates', f), 'utf8')]));
const guide = /```ts\n(import \{ game[\s\S]*?)```/.exec(fs.readFileSync(path.join(root, 'GUIDE.md'), 'utf8'))?.[1];
let home = '';
before(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-templates-')); for (const [n, s] of Object.entries(games)) { fs.mkdirSync(path.join(home, n)); fs.writeFileSync(path.join(home, n, 'game.ts'), s); } });
after(() => fs.rmSync(home, { recursive: true, force: true }));

test('the guide shows the walk starter, word for word', () => assert.equal(guide, games.walk));
test('shooter: who is led out counts when they are there, and nobody when Ruiz falls on the way; patched up he goes on with it, and without him the tape ends', async () => {
  // The starter itself in a field, with everybody in cuffs: its rooms are places there, and of all that it asks for only the people are real.
  await load(); const { default: starter } = (await import('../tools/templates/shooter.ts')) as any, pavement = [2, 4];
  const go = (each: (ruiz: Person, rose: Person, t: number) => void, seconds = 60): { ended: { won: boolean; title: string; lines?: string[] } | null; out: string[]; far: number[] } => {
    const l = field(3), spots = { street: [0, 3], door: [0, -9], pavement, living: [0, -4], kitchen: [-3, -5], bedroom: [3, -5] }, out: string[] = [], far: number[] = []; let ended: any = null, t = 0;
    const g = Object.assign(Object.create(l.g), { place: { rowhouse: () => ({ spots, hides: [] }) }, cam: Object.assign(Object.create(l.g.cam), { held() {}, stamp() {} }), weapons: Object.assign(Object.create(l.g.weapons), { give() {} }), sound: Object.assign(Object.create(l.g.sound), { ambience() {} }), input: { consume: () => false }, ui: { goal() {} }, people: Object.assign(Object.create(l.people), { add: (id: string, o: object) => l.people.add(id === 'police_vest' ? id : 'man_denim_jacket', o as any) }), end: (r: unknown) => { ended ??= r; }, log: (...a: unknown[]) => { if (a[0] === 'out') { out.push(String(a[1])); const p = l.people.all.find((x) => x.name === a[1])!; far.push(Math.hypot(p.position.x - pavement[0]!, p.position.z - pavement[1]!)); } } }); l.me.walk = () => {}; l.me.position.set(-6, 0, 6);
    const s = starter.build(g), [rose] = s.people as Person[]; for (const p of s.people) p.cuffed = true; l.go(seconds, () => { if (ended) return; starter.update(g, s); each(s.ruiz, rose!, (t += 1 / 60)); }); return { ended, out, far };
  };
  const well = go(() => {}); assert.deepEqual([well.ended?.title, well.ended?.lines, [...well.out].sort()], ['HOUSE CLEAR', ['3 brought out alive'], ['Dale', 'Kurt', 'Rose']]); assert.ok(well.far.every((d) => d < 1.5), `${well.far}`);
  const dead = go((ruiz, rose) => { if (rose.led && ruiz.alive) ruiz.hit(500); }); assert.deepEqual([dead.ended, dead.out], [{ won: false, title: 'OFFICER DOWN' }, []], 'nobody has come out');
  let down = 0; const up = go((ruiz, rose, t) => { if (rose.led && !down) { down = t; ruiz.wound({ bleeds: 90 }); } else if (down && t > down + 5 && ruiz.wounded) ruiz.help(); }, 90); assert.deepEqual([up.ended?.title, up.out.length], ['HOUSE CLEAR', 3]);
  const left = go((ruiz) => { if (!ruiz.wounded) ruiz.wound({ bleeds: 20 }); }); assert.equal(left.ended?.title, 'OFFICER DOWN', 'nobody helps him: that is an end as well'); assert.deepEqual(left.out, []);
});
test('fly: the mail is unloaded on the strip and where a beginner rolls out beyond it, not in a meadow half a kilometre away; then the plane stands ready on that strip', async () => {
  // So far off it counted as delivered, and the starter looked for a strip within 400 m to stand on and stopped. Of sixteen beginners three came to a stand 170 to 212 m off.
  const { default: starter } = (await import('../tools/templates/fly.ts')) as any, route = (x: number): any => ({ length: 600, closed: false, lanes: 1, laneWidth: 26, at: (d: number, e = 0) => ({ point: new Vector3(x + e, 0, -d), heading: 0, bank: 0, curve: 0 }), nearest: (p: Vector3) => ({ distance: Math.max(0, Math.min(600, -p.z)), side: p.x - x }) });
  const lands = (x: number, z: number): [number, boolean] => {
    const g = airfield() as any, stops = [0, 4000].map((at, i) => ({ name: `Strip ${i}`, hint: 'gravel', length: 600, width: 26, position: new Vector3(at, 0, -300), route: route(at) })), plane = (floor(g, 'grass', 20000), add(g, 'bush_plane', { at: [x, z], facing: 40 })), s = { plane, stops, next: 0, wait: 0, said: null }; plane.homing = stops[0] as any;
    const w = Object.assign(Object.create(g), { auto: true, ui: { goal() {}, tell() {} }, cam: { cut: (f: () => void) => f() }, log() {}, checkpoint() {}, end: () => assert.fail('nothing ends there') }); for (let i = 0; i < 60 * 5; i++) { g.tick(); starter.update(w, s, 1 / 60); } return [s.next, Math.abs(plane.position.x) < 2 && plane.position.z < 1 && plane.position.z > -601];
  };
  assert.deepEqual([lands(0, -200), lands(38, -300), lands(4, 212), lands(-135, -760)], [[1, true], [1, true], [1, true], [1, true]]); assert.deepEqual([lands(539, -300), lands(-300, -500)], [[0, false], [0, false]]);
});
describe('starter games', { timeout: 3600000 }, () => {
  for (const name of Object.keys(games)) {
    test(`${name}: compiles`, async () => { const { code } = await bundle(path.join(home, name)); assert.ok(code.length > 1000); });
    // Each to its end. Where the processor has to draw, the pictures of the first twenty seconds are enough to see that nothing breaks, and the rest goes by without any.
    test(`${name}: plays to an end by itself`, async () => {
      const s = await Stage.open(path.join(home, name), { gpu });
      try {
        await s.call('begin', true, 1); let st: any, at = 0;
        const max = 900;
        while (at < max) { st = await s.call('advance', soft ? 10 : 20, !soft ? 0.2 : at < 20 ? 0.05 : 0); at += soft ? 10 : 20; if (st.over) break; }
        assert.ok(st.over, `still going after ${max} s:\n${st.journal.slice(-8).map((j: any) => j.join('  ')).join('\n')}`);
      } finally { await s.close(); }
    });
    // An agent balances its game on runs without pictures and then looks at one of them: it must be the same run.
    test(`${name}: goes the same way whether or not somebody films it`, async () => {
      const s = await Stage.open(path.join(home, name), { gpu }), long = soft ? 6 : 60, where = () => s.page.eval(() => { const g = (globalThis as any).gecam.session.run; return { me: g.player.position.toArray(), people: (g.made?.get('people')?.all ?? []).map((p: any) => [p.name, ...p.position.toArray(), p.busy]), cars: (g.made?.get('vehicles')?.all ?? []).map((c: any) => c.position?.toArray()) }; });
      try {
        await s.call('begin', true, 2); const plain: any = await s.call('advance', long, 0), there = await where();
        await s.call('begin', true, 2); let filmed: any; for (let t = 0; t < long; t += long / 12) filmed = await s.call('advance', long / 12, soft ? 0.05 : 0.7);
        assert.deepEqual(filmed.journal, plain.journal, 'the same things happen at the same time'); assert.deepEqual(await where(), there, 'and everybody stands where he stood');
      } finally { await s.close(); }
    });
  }
});
