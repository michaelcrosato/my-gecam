// BACKLOT shows everything our people can do, and keeps what it promises: every movement of the catalogue has a spot on the lot where one can see it, the wishes of the cutting room can be fulfilled, and what the scenes speak of is there.
import assert from 'node:assert/strict'; import { describe, test } from 'node:test'; import fs from 'node:fs';
import { onLot } from './backlot-lab.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
import { SCENES } from '../games/backlot/scenes/index.ts';
import { Take } from '../games/backlot/director.ts';
import { WISHES } from '../games/backlot/shots.ts';
import { LINES } from '../games/backlot/lines.ts';
import { Vector3 } from 'three/webgpu';

const people = JSON.parse(fs.readFileSync(new URL('../library/index/people.json', import.meta.url), 'utf8')), { d, l, g, homeless } = await onLot(), names = Object.keys(MOVES).filter((n) => !MOVES[n]!.none);
describe('BACKLOT', () => {
  test('shows every movement there is', () => { assert.deepEqual(homeless, []); assert.deepEqual(names.filter((n) => { const w = d.where(n); return !w || !l.spots[w.spot] || !d.programmes[w.spot]!.scenes[w.scene]!.moves.split(' ').includes(n); }), []); });
  test('says where a movement is to be seen as it is now: when a spot plays nothing but one scene any more, that is its first', () => {
    const all = d.programmes as Record<string, any>, kept = { ...all }, shown = names.filter((n) => d.where(n)!.scene > 0), wrong: string[] = []; assert.ok(shown.length > 100);
    for (const n of shown.filter((_, i) => i % 9 === 0)) { const { spot, scene } = d.where(n)!; d.narrows(spot, scene); for (const q of [n, ...all[spot].scenes[0].moves.split(' '), ...kept[spot].scenes[0].moves.split(' ')]) { const w = d.where(q); if (w && !all[w.spot].scenes[w.scene]?.moves.split(' ').includes(q)) wrong.push(`${q} when only ${n} is played at ${spot}`); } assert.equal(all[spot].scenes.length, 1); all[spot] = kept[spot]; (d as any).found.clear(); } assert.deepEqual(wrong, []);
  });
  test('its creatures are met by the graphics card before anybody sees them: at the beginning of a run, and on the title when they are unpacked, two seconds before the first of them comes on', async () => {
    const { bodies, read } = await import('../tools/moves/bench.ts'), A = (g as any).assets, ids = [...new Set(Object.values(d.programmes).flatMap((p) => p.cast))].filter((id) => A.source.items[id] && !A.source.items[id].files.blobs); assert.ok(ids.includes('creature_ape')); for (const id of ids) { if (!bodies.has(id)) bodies.set(id, await read(id)); A.ready.set(id, bodies.get(id)); }
    for (const [demo, from] of [[false, 0], [true, 480]] as const) { const e: any = Object.assign(Object.create(d), { g: Object.create(g, { demo: { value: demo } }), only: null, hidden: [] }), seen: number[] = []; for (let step = 0; step <= 700; step++) { e.doubles(step); if (e.hidden.length) seen.push(step); if (e.hidden.length) assert.deepEqual([e.hidden.length, e.hidden.some((p: any) => p.object.visible)], [ids.length, false]); } assert.deepEqual([seen[0], seen.at(-1)], [from, from + 179], demo ? 'title' : 'run'); }
  });
  test('runs each by the line of code that the catalogue gives', () => assert.deepEqual(names.filter((n) => typeof (LINES as Record<string, unknown>)[n] !== 'function'), [], 'node tools/moves/lines.mjs writes them anew'));
  test('its scenes play at spots that are there, with movements and people that are there', () => {
    const wrong: string[] = []; for (const [spot, list] of Object.entries(SCENES)) { if (!l.spots[spot]) wrong.push(`there is no spot "${spot}"`); for (const s of list) { for (const m of s.moves.split(' ')) if (!MOVES[m]) wrong.push(`${spot}: "${s.title}" speaks of a movement "${m}"`); for (const id of s.cast ?? []) if (id && people[id]?.kind !== 'person') wrong.push(`${spot}: "${s.title}" wants "${id}" in it`); } } assert.deepEqual(wrong, []);
  });
  test('no wish is out of reach, and each fits into its line', () => {
    const wrong: string[] = []; for (const w of WISHES) { const l = w.moves.split(' '); if (w.text.length > 30) wrong.push(`"${w.text}" is ${w.text.length} letters long, 30 fit`); for (const m of l) if (!MOVES[m]) wrong.push(`"${w.text}" would like "${m}"`); if (!l.some((m) => d.where(m))) wrong.push(`"${w.text}": nothing for it is shown anywhere`); } assert.deepEqual(wrong, []);
  });
  test('whoever asks for a movement is taken to where he sees it begin', () => {
    // In a situation that was written for its spot people may well come into the picture; whoever does it by one line of code is in it.
    const blind: string[] = []; for (const n of names) {
      const w = d.where(n)!, p = d.programmes[w.spot]!, scene = p.scenes[w.scene]!; if (scene.far === undefined || /^(drum_on_wheel|road_rage|sing_in_car|hotwire)$/.test(n) /* he sits in the car at once */) continue; const many = scene.people ?? p.cast.length, t = new Take(g, l, l.spots[w.spot], p, Array.from({ length: many }) as any); t.scene = scene; const { view, look } = d.seat(w.spot, w.scene), to = Math.atan2(look.x - view.x, look.z - view.z);
      const seen = Array.from({ length: many }, (_, i) => t.mark(i).at).some((q) => { const x = q.x - view.x, z = q.z - view.z, far = Math.hypot(x, z), off = Math.abs((((Math.atan2(x, z) - to) * 180) / Math.PI + 540) % 360 - 180); return off < 33 && far > 0.9 && far < 13; }); if (!seen) blind.push(`${n} (${w.spot}: ${scene.title})`);
    } assert.deepEqual(blind, []);
  });
  test('one can walk to every spot and stand where one sees it best', () => {
    // From the start to the first of them, and from those that can be reached to the next: nobody looks for a way over the whole lot in one go.
    const spots = Object.entries(l.spots) as [string, any][], leads = (a: any, b: any): boolean => { const way = g.world.path(a, b), end = way?.[way.length - 1]; return !!end && Math.hypot(end.x - b.x, end.z - b.z) < 1.2 && Math.abs(end.y - b.y) < 1; }, far = new Map(spots), at = [l.start]; assert.deepEqual(spots.filter(([k]) => !d.programmes[k]).map(([k]) => k), [], 'nothing ever plays there');
    for (const [k, p] of spots) { const { boat } = p.with.weather ?? {}; if (!p.with.aboard || !boat.holds(p.view)) continue; /* on board one gets over the rail, from the jetty beside it */ const beside = boat.object.localToWorld(new Vector3(-2.75, 1, 0)); beside.y = g.world.ground(beside.x, beside.z, 2).y; assert.ok(boat.over(beside)?.aboard, `nobody gets on board for ${k}`); far.set(k, { view: beside }); } for (let more = true; more && far.size; ) { more = false; for (const [k, p] of far) { const near = [...at].sort((a, b) => a.distanceTo(p.view) - b.distanceTo(p.view)).slice(0, 6); if (near.some((q) => leads(q, p.view))) { far.delete(k); at.push(p.view); more = true; } } } assert.deepEqual([...far.keys()], [], 'no way leads there');
  });
});
