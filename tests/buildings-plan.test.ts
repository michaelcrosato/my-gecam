// The plan of a place, `./gecam look cabin --seed maple`: what it says has to be where it says.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { lonely, placeNamed, survey, words } from '../tools/lib/plan.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;

test('a place is found however it is written, and a thing from the library is none', () => {
  for (const [said, name] of [['cabin', 'cabin'], ['g.place.cabin', 'cabin'], ['garden centre', 'gardenCentre'], ['garden_centre', 'gardenCentre'], ['GardenCentre', 'gardenCentre'], ['place.desertTown', 'desertTown'], ['sofa_brown', null], ['cabin_lamp', null], ['', null]] as const) assert.equal(placeNamed(said), name, said);
  assert.match(lonely('shop', { name: "O'BRIEN", at: [-12, -60], state: 'squalid', cars: 0, trees: false }), /g\.place\.shop\(\{ name: 'O\\'BRIEN', at: \[-12, -60\], state: 'squalid', cars: 0, trees: false \}/);
});
test('in words: rooms with their sizes, doors, spots by room, closets, and only what is near of what comes with it', () => {
  const square = (a: number, b: number, c: number, d: number) => [[a, b], [c, b], [c, d], [a, d]], room = (name: string, r: number[][], size: number[]) => ({ name, type: name, inside: null, size, bent: false, rects: [r] });
  const t = words({ houses: [{ name: 'hut', at: [0, 0, 0], facing: 180, front: [0, 2], levels: [{ y: 0.2, rooms: [room('den', square(-3, -2, 1, 2), [4, 4]), room('bath', square(1, -2, 3, 2), [2, 4])], walls: [], stairs: [], things: [], openings: [{ kind: 'door', rooms: ['den', 'outside'], from: [-0.5, 2], to: [0.5, 2], locked: true, never: false, leaf: null }, { kind: 'arch', rooms: ['den', 'bath'], from: [1, -0.5], to: [1, 0.5], locked: false, never: false, leaf: null }, { kind: 'window', rooms: ['den', 'outside'], from: [-3, 0], to: [-3, 1], locked: false, never: false, leaf: null }] }], closets: [{ room: 'den', at: [-2.5, 0.2, -1.5], front: [-1.5, 0.2, -1.5] }] }],
    spots: [{ name: 'den', of: 'hut', house: 0, at: [-1, 0.2, 0.25], room: 'den', view: 90 }, { name: 'door', of: 'hut', house: 0, at: [0, 0, 3], room: null, view: 0 }], cars: [{ id: 'van_us', at: [6, 4], heading: 0 }], things: [...[1, 2, 3, 4, 5].map((x) => ({ id: 'gnome', at: [x, 5], size: null })), { id: 'far_away', at: [90, 0], size: null }], trees: [[5, 5], [80, 80]], ground: null } as never);
  assert.match(t, /rooms, y 0\.2\n {2}den +4 x 4 m +x -3 to 1, z -2 to 2\n {2}bath +2 x 4 m +x 1 to 3, z -2 to 2\n/); assert.match(t, /den\|outside 0, 2 \(front, locked\); den\|bath 1, 0 \(no door\)/); assert.match(t, / {2}den +den -1, 0\.2, 0\.25\n {2}outside +door 0, 0, 3\n/); assert.match(t, /closets\n {2}den +at -2\.5, 0\.2, -1\.5; front -1\.5, 0\.2, -1\.5/);
  assert.match(t, /van_us 6, 4; gnome 1, 5 \/ 2, 5 \/ 3, 5 \/ 2 more; trees: 1 within 30 m, 2 in all/); assert.doesNotMatch(t, /far_away/); assert.ok(t.split('\n').every((l: string) => l.length < 170));
});

describe('in the browser', { timeout: 600000 }, () => {
  const look = (...t: string[]) => execFileSync('./gecam', ['look', ...t], { cwd: ROOT, encoding: 'utf8' }).replace(/^(?:\((?:SOFTWARE|waiting)[^)]*\)\n)+/, ''), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-plan-')); after(() => fs.rmSync(dir, { recursive: true, force: true }));
  /** Width and height of a PNG. */
  const size = (f: string) => { const b = fs.readFileSync(f); assert.equal(b.toString('latin1', 1, 4), 'PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  test('every spot of a turned cabin lies in the game where the plan says, in the room it says', async () => {
    const f = path.join(dir, 'cabin.png'), t = look('cabin', '--seed', 'maple', '--at', '-12,-60', '--facing', '110', '--out', f), [w, h] = size(f); assert.ok(w === 1200 && h > 500 && h < 2600, `${w} x ${h}`); assert.match(t, /^g\.place\.cabin\(\{ seed: 'maple', at: \[-12, -60\], facing: 110 \}\)\n/);
    const said = new Map<string, number[]>(); for (const m of t.slice(t.indexOf('\nspots'), t.indexOf('\nclosets')).matchAll(/(\w+) (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)(?=;|\n|$)/g)) said.set(m[1], [+m[2], +m[3], +m[4]]);
    const s: any = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); try {
      await s.call('begin', false, 1); await s.call('advance', 0.1, 0); const real = await s.page.eval(`(() => { const h = gecam.session.state.make('cabin', { seed: 'maple', at: [-12, -60], facing: 110 }); return { spots: Object.entries(h.spots).map(([k, p]) => [k, p.toArray()]), rooms: Object.keys(h.rooms), fronts: h.closets.map((c) => c.front.toArray()) }; })()`) as { spots: [string, number[]][]; rooms: string[]; fronts: number[][] };
      const off = real.spots.filter(([k, p]) => !said.has(k) || Math.hypot(...p.map((v, i) => v - said.get(k)![i])) > 0.03).map(([k, p]) => `${k} is at ${p.map((v) => v.toFixed(2))}, said ${said.get(k)}`); assert.deepEqual(off, []); assert.equal(said.size, real.spots.length);
      for (const r of real.rooms) assert.match(t, new RegExp(`\\n {2}${r} +[\\d.]+ x [\\d.]+ m`)); assert.equal((t.match(/; front /g) ?? []).length, real.fronts.length); assert.match(t, /\ndoors\n[^]*\(front/); assert.match(t, /\nwhat comes with it, as x, z\n/);
    } finally { await s.close(); }
  });
  test('what stands higher than a person is on the plan, a rack as well as what the game has put there; what hangs over free floor is not', async () => {
    const s: any = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); try {
      const of = async (make: string) => { await s.call('begin', false, 1); await s.call('advance', 0.1, 0); await s.page.eval(`(() => { const x = gecam.session.state; ${make} })()`); const d = await s.page.evalWith({ timeout: 60000 }, survey) as any; return (x: number, z: number) => Math.max(0, ...d.houses[0].levels[0].things.filter((t: number[]) => Math.hypot(t[0] - x, t[1] - z) < 0.2).map((t: number[]) => t[2])); };
      const hall = await of("x.make('warehouse', { seed: 'oak' });"); assert.ok(hall(4, -4.5) > 2, `the rack: ${hall(4, -4.5)}`); assert.equal(hall(4, -2.4), 0, 'the aisle');
      const hut = await of("const h = x.make('rooms', { plan: [Array(6).fill('AAAAAAAA').join('\\n')], rooms: { A: 'empty' } }), y = h.rooms[Object.keys(h.rooms)[0]].at.y; x.box(-1.5, y, 0, 0.6, 2.3, 0.6); x.box(1.5, y + 2.05, 0, 0.6, 0.2, 0.6);"); assert.ok(hut(-1.5, 0) > 2, `what stands: ${hut(-1.5, 0)}`); assert.equal(hut(1.5, 0), 0, 'what hangs');
    } finally { await s.close(); }
  });
  test('a game shows the houses it has; a word that is no place says how it is asked', () => {
    const f = path.join(dir, 'game.png'), t = look('tests/games/doors', '--out', f); assert.match(t, /^the houses of tests\/games\/doors\n/); assert.match(t, /\n {2}shop +[\d.]+ x [\d.]+ m/); size(f);
    for (const [word, say] of [['cabn', /the plan of the place: \.\/gecam look cabin/], ['rooms', /look games\/<name>/]] as const) { const r = spawnSync('./gecam', ['look', word], { cwd: ROOT, encoding: 'utf8' }); assert.notEqual(r.status, 0, word); assert.match(r.stdout + r.stderr, say); }
  });
});
