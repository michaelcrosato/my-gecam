import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { hills, Land } from '../engine/src/place/roads/land.ts';
import { arcs, JOINT_LIFT, RoadLine, through } from '../engine/src/place/roads/line.ts';
import { extra, hue, place, shift, Soup, spot, sweep } from '../engine/src/place/roads/mesh.ts';
import { LAYOUTS } from '../engine/src/place/roads/track.ts';
import { LampRing } from '../engine/src/place/roads/works.ts';
import { TriMesh } from '../engine/src/world/trimesh.ts';
import { slower } from './helpers/speed.ts';

const ring = (n = 40, r = 2600, wobble = 90) => { const q = new Random(5), p: number[][] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, d = r + q.range(-wobble, wobble); p.push([Math.cos(a) * d, Math.sin(a) * d]); } return p; };
const loop = (o: object = {}) => new RoadLine(arcs(ring(), () => 200, true), { lanes: 3, laneWidth: 3.25, y: 12, bank: { speed: 23, max: 0.075 }, ...o });

test('a route finds its way back: nearest undoes at, on every side, all the way round', () => {
  const l = loop(); assert.ok(l.length > 15000, `${l.length}`);
  for (let i = 0; i < 4000; i++) { const d = (i / 4000) * l.length, s = ((i * 37) % 220) / 10 - 11, q = l.nearest(l.at(d, s).point), e = Math.abs(q.distance - d); assert.ok(Math.min(e, l.length - e) < 0.01, `distance ${d} side ${s}: ${q.distance}`); assert.ok(Math.abs(q.side - s) < 0.001); }
});
test('a closed route goes round, an open one goes straight on', () => {
  const l = loop(), a = l.at(-5), b = l.at(l.length - 5); assert.ok(a.point.distanceTo(b.point) < 1e-6); assert.ok(l.at(l.length + 3).point.distanceTo(l.at(3).point) < 1e-6);
  const o = new RoadLine(through([[0, 0], [100, 0], [200, 0]], false), { lanes: 2, laneWidth: 3 }), end = o.at(o.length + 10).point; assert.ok(Math.abs(end.x - 210) < 0.2 && Math.abs(end.z) < 0.01, end.toArray().join()); assert.equal(o.nearest(new Vector3(260, 0, 3)).distance, o.length);
});
test('headings, sides and signs: east is 90, right is right, bends to the right curve and lean to the right', () => {
  const o = new RoadLine(through([[0, 0], [100, 0], [200, 0]], false), { lanes: 2, laneWidth: 3 }), p = o.at(50, 2); assert.ok(Math.abs(p.heading - 90) < 0.01); assert.ok(Math.abs(p.point.z - 2) < 0.01, 'right of an eastbound road is south (+z)');
  const right = new RoadLine(arcs([[0, 0], [300, 0], [300, 300]], () => 80, false), { lanes: 2, laneWidth: 3, bank: { speed: 20, max: 0.08 } }); let m = 0; for (let d = 0; d < right.length; d += 5) if (Math.abs(right.at(d).curve) > Math.abs(right.at(m).curve)) m = d;
  const c = right.at(m); assert.ok(c.curve > 1 / 100 && c.curve < 1 / 60, `${c.curve}`); assert.ok(c.bank > 2 && right.at(m, 4).point.y < right.at(m, -4).point.y);
});
test('steering stays smooth: curvature never jumps', () => { const l = loop(); let worst = 0; for (let d = 1; d < l.length; d++) worst = Math.max(worst, Math.abs(l.at(d).curve - l.at(d - 1).curve)); assert.ok(worst < 0.0015, `${worst} per metre`); });
test('the other carriageway runs the other way on the same surface', () => {
  const l = loop({ joints: [100, 140, 180] }), b = l.beside(6, { lanes: 3, reverse: true }), p = l.at(3000, 6), q = b.nearest(p.point), r = b.at(q.distance); assert.ok(r.point.distanceTo(p.point) < 0.05); assert.ok(Math.abs(Math.abs(p.heading - r.heading) - 180) < 1); assert.equal(b.joints.length, 3); assert.ok(Math.abs(r.bank + p.bank) < 0.3);
});
test('joints lift the surface by a centimetre, and only there', () => { const l = loop({ joints: [500, 540] }); assert.ok(Math.abs(l.at(500).point.y - 12 - JOINT_LIFT) < 1e-6); assert.ok(Math.abs(l.at(520).point.y - 12) < 1e-9); });
test('looking up a route is quick', () => { const l = loop(), at = Array.from({ length: 500 }, (_, i) => l.at(i * 31, (i % 20) - 10).point), t = performance.now(); let s = 0; for (let k = 0; k < 40; k++) for (const p of at) s += l.nearest(p).side; const us = ((performance.now() - t) * 1000) / 20000; assert.ok(us < 25 * slower(), `${us.toFixed(2)} microseconds per nearest()`); assert.ok(Number.isFinite(s)); });

test('a swept road is where the route says, faces up, and carries wheels', () => {
  const l = loop({ joints: [300] }), s = new Soup(), at = l.stations(200, 700, { half: 12, also: [299.15, 300, 300.85] }); sweep(s, l, at, [[-12, 0], [0, 0], [12, 0]], { lift: true });
  const g = s.geometry(), m = TriMesh.of(g), hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 };
  for (let i = 0; i < 300; i++) { const d = 205 + i * 1.6, x = ((i * 7) % 22) - 11, p = l.at(d, x).point; assert.ok(m.ray(p.x, p.y + 5, p.z, 0, -1, 0, 20, hit), `a hole at ${d}, ${x}`); assert.ok(Math.abs(hit.t - 5) < 0.03, `height off by ${hit.t - 5} at ${d}, ${x}`); assert.ok(hit.ny > 0.9); }
});
test('spots: a sign beside the road faces back, one turned by 90 on the right faces the road', () => {
  const l = new RoadLine(through([[0, 0], [0, -100], [0, -200]], false), { lanes: 2, laneWidth: 3 }), a = spot(l, 50, 4), b = spot(l, 50, 4, 0, 90); assert.ok(Math.abs(a.b[2] - 1) < 1e-6, 'front looks south to a driver going north'); assert.ok(b.b[0] < -0.999, 'front looks west, at the road'); assert.ok(Math.abs(a.x - 4) < 1e-6 && Math.abs(a.z + 50) < 0.01);
});
test('boxes are closed and face outwards', () => { const s = new Soup(); s.box(place(0, 0, 0, 30), -1, 0, -2, 1, 3, 2, 0); const g = s.geometry(), P = g.attributes.position, I = g.index!, c = new Vector3(0, 1.5, 0); let v = 0; for (let i = 0; i < I.count; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(P as any, I.getX(i + k))); const n = b.clone().sub(a).cross(d.clone().sub(a)); assert.ok(n.dot(a.clone().sub(c)) > 0); v += a.dot(b.clone().cross(d)) / 6; } assert.ok(Math.abs(v - 24) < 1e-3, `volume ${v}`); });
test('poles and drums face outwards, whichever way they point', () => {
  for (const kind of ['pole', 'drum'] as const) for (const [x, y, z] of [[0, 1, 0], [0, -1, 0], [0.03, 1, -0.02], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-0.4, 1, 0.7], [0.2, -1, 0.5]]) for (const turn of [0, 90, 200]) {
    const s = new Soup(), at = place(5, 2, -3, turn); if (kind === 'pole') s.pole(at, [0, 0, 0], [x, y, z], 0.2, 0.2, 7, 0); else s.drum(at, [0, 0, 0], [x, y, z], 0.2, 7, 0);
    const g = s.geometry(), P = g.attributes.position, I = g.index!, c = shift(at, x / 2, y / 2, z / 2); let wrong = 0;
    for (let i = 0; i < I.count; i += 3) { const p = [0, 1, 2].map((k) => { const j = I.getX(i + k); return [P.getX(j), P.getY(j), P.getZ(j)]; }), u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = [c.x, c.y, c.z].map((v, k) => (p[0][k] + p[1][k] + p[2][k]) / 3 - v); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] <= 0) wrong++; }
    assert.equal(wrong, 0, `${wrong} of ${I.count / 3} faces of a ${kind} along ${x}, ${y}, ${z} look inwards`);
  }
});
test('extras survive the way into the geometry', () => { const s = new Soup(), e = extra(1, 0.5, 0, 0.25); s.tri(s.vert(0, 0, 0, 0, 1, 0, 0, 0, e), s.vert(1, 0, 0, 0, 1, 0, 0, 0, e), s.vert(0, 0, 1, 0, 1, 0, 0, 0, hue(0xff8000, 1))); const x = s.geometry().attributes.ex; assert.ok(Math.abs(x.getX(0) - 1) < 0.01 && Math.abs(x.getY(0) - 0.5) < 0.01 && Math.abs(x.getW(0) - 0.25) < 0.01 && Math.abs(x.getY(2) - 0.5) < 0.01 && x.getW(2) === 1); });

test('land is level beside the road, never above it, and meets the hills further out', () => {
  const l = new RoadLine(arcs([[0, 0], [300, 0], [420, 260], [800, 300]], () => 90, false), { lanes: 2, laneWidth: 3, y: 20 }), h = hills(3), land = new Land({ line: l, half: 4, natural: (x, z) => 20 + h(x / 60, z / 60) * 14, cut: 1.2, fill: 0.9, near: 38, cell: 15, margin: 200, material: null as any, surface: 'dirt' });
  for (let d = 5; d < l.length - 5; d += 7) for (const s of [-4.5, -3, 0, 2, 4.4]) { const p = l.at(d, s).point; assert.ok(land.height(p.x, p.z) < p.y, `ground through the road at ${d}, ${s}`); }
  const p = l.at(200, 90).point; assert.ok(Math.abs(land.height(p.x, p.z) - (20 + h(p.x / 60, p.z / 60) * 14)) < 0.01);
});

test('limit: the speed a bend allows, by its radius, its banking and the grip', () => {
  const ring = (radius: number, lean: number) => { const N = Math.round(radius * 2 * Math.PI), x: number[] = [], z: number[] = []; for (let i = 0; i < N; i++) { const a = (i / N) * 2 * Math.PI; x.push(Math.sin(a) * radius); z.push(-Math.cos(a) * radius); } const l = new RoadLine({ x, z, closed: true }, { lanes: 2, laneWidth: 3.5 }); l.lean.fill(lean); return l; }, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < b * 0.012, `${a} against ${b}`);
  near(ring(100, 0).limit(30), Math.sqrt(9.81 * 100) * 3.6); near(ring(400, 0).limit(30, 0.5), Math.sqrt(9.81 * 0.5 * 400) * 3.6); assert.ok(ring(100, 0).at(10).curve > 0, 'this ring turns right');
  near(ring(100, 0.2).limit(30), Math.sqrt((9.81 * 100 * 1.2) / 0.8) * 3.6); assert.ok(ring(100, -0.1).limit(30) < ring(100, 0).limit(30), 'leaning outwards costs speed');
  // A straight of 900 m, a bend of 150 m radius, a straight: seen from far away and from close by.
  const x: number[] = [], z: number[] = []; let th = 0, X = 0, Z = 0; for (let d = 0; d < 2036; d += 1) { x.push(X); z.push(Z); if (d > 900 && d < 1136) th += 1 / 150; X += Math.sin(th); Z -= Math.cos(th); } const road = new RoadLine({ x, z, closed: false }, { lanes: 2, laneWidth: 3.5 }), bend = Math.sqrt(9.81 * 150) * 3.6;
  assert.equal(road.limit(300), 400); assert.equal(road.limit(300, 1, 200), 400); near(road.limit(1000), bend); near(road.limit(700, 1, 400), road.limit(850, 1, 300)); assert.ok(road.limit(700, 1, 400) <= bend * 1.01);
  const s = road.straights(600); assert.equal(s.length, 2); assert.ok(Math.abs(s[0].to - 900) < 30 && Math.abs(s[1].from - 1136) < 30, JSON.stringify(s)); assert.equal(road.straights(950).length, 0);
});
test('the ring of lamps keeps each lamp in its place while the camera drives round', () => {
  const sites = Array.from({ length: 300 }, (_, i) => ({ d: i * 10, at: [i, 0, 0] as [number, number, number], aim: [0, -1, 0] as [number, number, number], lm: 1000, kelvin: 2000, angle: 120, soft: 0.5, radius: 0.1 })), r = new LampRing({ add() {} } as any, sites, true, 60, true); let moved = 0, was = r.lamps.map((l) => l.position.x);
  for (let d = 0; d < 6500; d += 1.3) { r.follow(d % 3000); const now = r.lamps.map((l) => l.position.x), n = now.filter((x, i) => x !== was[i]).length; if (d > 0) { moved += n; assert.ok(n <= 2, `${n} lamps jumped at once at ${d}`); } was = now; assert.equal(new Set(now).size, 60, 'no lamp twice'); assert.ok(now.includes(Math.round((d % 3000) / 10) % 300), 'the nearest lamp is lit'); }
  assert.ok(moved > 500); assert.ok(r.lamps.every((l) => l.level > 0), 'none leaves the list');
});
test('every circuit is one clean loop, wide enough apart from itself', () => {
  for (const [name, q] of Object.entries(LAYOUTS)) { if (!q.points.length) continue; const l = new RoadLine(arcs(q.points, (i) => q.points[i][2], true), { lanes: 3, laneWidth: 4 }); assert.ok(l.length > 1500 && l.length < 6500, `${name} ${l.length}`); let turn = l.th[l.rows - 1] - l.th[0]; assert.ok(Math.abs(turn - 2 * Math.PI) < 0.05, `${name} turns ${turn}`); for (let i = 0; i < l.rows; i += 9) for (let j = i + 120; j < l.rows && l.rows - 1 - j + i > 120; j += 9) assert.ok(Math.hypot(l.px[i] - l.px[j], l.pz[i] - l.pz[j]) > 30, `${name} comes too close to itself at ${i} and ${j}`); }
});

test('everything the generators ask the library for is on their lists', () => {
  const root = path.resolve(import.meta.dirname, '..'), dir = path.join(root, 'engine/src/place/roads'), index = JSON.parse(fs.readFileSync(path.join(root, 'library/index/roads.json'), 'utf8')), text = (f: string) => fs.readFileSync(path.join(dir, f + '.ts'), 'utf8');
  const files: Record<string, string[]> = { expressway: ['expressway', 'city'], mountainRoad: ['mountain'], highway: ['highway', 'roadside'], raceTrack: ['track', 'oval', 'crowd'], countryRoad: ['country'], airfield: ['airfield'] }, names = Object.keys(index).filter((k) => k.startsWith('road_')).map((k) => k.slice(5));
  for (const [place_, list] of Object.entries(files)) { const src = list.map(text).join('\n'), needs = new Set<string>(index['place:' + place_].needs); for (const n of names) if (new RegExp(`['"]${n}['"]`).test(src)) assert.ok(needs.has('road_' + n), `${place_} uses ${n}`); if (/look\.concrete\(\)/.test(src)) assert.ok(needs.has('road_concrete_wall'), place_); for (const m of src.matchAll(/look\.flat\((?:q\.pick\(|)'(\w+)'/g)) if (place_ !== 'countryRoad' && place_ !== 'airfield') assert.ok(needs.has(m[1]), `${place_} uses ${m[1]}`); }
  for (const it of Object.values(index) as any[]) for (const f of Object.values(it.files) as string[]) assert.ok(fs.existsSync(path.join(root, 'library', f)), f);
  const mb = (Object.values(index) as any[]).reduce((s, i) => s + i.bytes, 0) / 1e6; assert.ok(mb < 8, `${mb} MB`);
});
