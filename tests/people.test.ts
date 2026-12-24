// People without a browser: real library bodies and movements in a small world of boxes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import { ACTS, GAITS } from '../engine/src/people/acts.ts';
import { type Clip, readPack } from '../engine/src/people/clips.ts';
import { mouthOf } from '../engine/src/people/face.ts';
import { HABITS } from '../engine/src/people/habits.ts';
import { People, type Person } from '../engine/src/people/index.ts';
import { FITS, type Prototype, readPerson } from '../engine/src/people/load.ts';
import { J, N, PARENT, Skeleton80 } from '../engine/src/people/rig.ts';
import { rounded, type Shape } from '../engine/src/people/shape.ts';
import { skinPieces } from '../engine/src/render/sync.ts';
import { World } from '../engine/src/world/index.ts';

const LIB = path.join(import.meta.dirname, '../library'), index: Record<string, any> = JSON.parse(fs.readFileSync(path.join(LIB, 'index/people.json'), 'utf8')), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DT = 1 / 60, clips = new Map<string, Clip[]>(), bodies = new Map<string, Prototype>();
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n);
  delete j.images; delete j.textures; delete j.samplers; j.materials = j.materials.map((m: any) => ({ name: m.name })); j.extensionsRequired = j.extensionsRequired.filter((e: string) => !/texture/.test(e)); j.extensionsUsed = j.extensionsUsed.filter((e: string) => !/texture/.test(e));
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin]));
}
const CAST = ['man_denim_jacket', 'woman_cardigan', 'police_vest', 'boy_blue_sweater', 'creature_tall'];
before(async () => {
  for (const id in index) if (index[id].kind === 'motions') clips.set(id, readPack(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(LIB, index[id].files.data))))));
  for (const id of CAST) bodies.set(id, await readPerson({ id, ...index[id] }, bare(path.join(LIB, index[id].files.model))));
});

const mat = new THREE.MeshStandardMaterial(), slab = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
interface Lab { g: any; people: People; run(seconds: number, each?: () => void): void; steps: { surface: string; at: THREE.Vector3 }[]; shots: { from: THREE.Vector3; dir: THREE.Vector3; by: Person }[]; said: string[] }
/** A game with nothing in it but a floor, people, and records of what they do. `film` also poses them for pictures. */
function lab(seed = 1, film = false): Lab {
  const scene = new THREE.Scene(), scripts = new Scripts(), engine: any = { tick: 0, eye: { position: V(0, 1.6, 30) }, view: { index: 0 }, lamps: { found: [] } }, rng = new Random(seed), steps: Lab['steps'] = [], shots: Lab['shots'] = [], said: string[] = [];
  const all: Record<string, any> = Object.fromEntries(Object.entries(index).map(([id, it]) => [id, { id, ...it }])), assets = new Assets({ items: all, bytes: async () => new Uint8Array() });
  for (const [k, v] of [...clips, ...bodies]) (assets as any).ready.set(k, v);
  const g: any = { scene, engine, assets, rng, time: 0, made: new Map(), sky: { night: false, glow: 0 }, cam: {}, log() {}, run: (s: any) => scripts.run(s, 'test'), after: (t: number, fn: () => void) => scripts.run(function* () { yield t; fn(); }, 'after'),
    sound: { contact: (_k: string, surface: string, at: THREE.Vector3) => steps.push({ surface, at: at.clone() }), speak: () => undefined }, ui: { subtitle: (t: string) => said.push(t) }, weapons: { fire: (_id: string, from: THREE.Vector3, dir: THREE.Vector3, by: Person) => { shots.push({ from, dir, by }); const h = g.world.ray(from, dir, 100, { ignore: [by] }); h?.person?.hit(30, from, h.point); return h; } } };
  g.world = new World(g); g.world.add(slab(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); const people = new People(g); g.people = people; g.made.set('people', people);
  return { g, people, steps, shots, said, run(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { g.time += DT; engine.tick++; scripts.step(DT); people.step(DT); g.world.step(DT); if (film) { people.frame(DT); scene.updateMatrixWorld(); engine.view.index++; } each?.(); } } };
}
const spot = (p: Person, n: string) => p.joint(n).getWorldPosition(V(0, 0, 0));

describe('the library of people', () => {
  test('every movement a name stands for is there', () => { const have = new Set([...clips.values()].flat().map((c) => c.name)); for (const [n, a] of Object.entries(ACTS)) for (const c of [a.m, a.f, ...(a.then ?? [])]) assert.ok(!c || have.has(c), `${n}: ${c}`); for (const [n, l] of Object.entries(GAITS)) for (const c of l) assert.ok(have.has(c!), `${n}: ${c}`); for (const f of FITS) assert.ok(have.has(f[0]) && have.has(f[1]), f.join(' ')); });
  test('every person says age, sex and height, and children are marked', () => { for (const [id, it] of Object.entries(index)) if (it.kind === 'person') { const d = it.data; assert.ok(d.age > 5 && d.age < 90 && /^[mf]$/.test(d.sex) && d.height > 1.2 && d.height < 2.6, id); assert.equal(!!d.child, d.age < 14, id); assert.ok(it.needs.length >= 4, `${id} needs movements`); } });
  test('walks and runs know when each foot comes down', () => { for (const c of [...clips.values()].flat()) if (c.strikes) { assert.ok(c.strikes.left.length > 0, c.name); assert.ok(c.speed > 0.05, `${c.name} moves ${c.speed}`); } });
  test('poses of a clip are smooth: no joint jumps between two pictures', () => { const q = new Float32Array(N * 4), p = new Float32Array(N * 4); for (const c of [...clips.values()].flat()) { let worst = 0, joint = 0; for (let t = 0; t <= c.seconds; t += 1 / 30) { q.fill(0); c.sample(t, 1, q); if (t > 0) for (let j = 0; j < J.lipBottom; j++) { const o = j * 4, d = Math.abs(q[o] * p[o] + q[o + 1] * p[o + 1] + q[o + 2] * p[o + 2] + q[o + 3] * p[o + 3]), a = 2 * Math.acos(Math.min(1, d)); if (a > worst) { worst = a; joint = j; } } p.set(q); } assert.ok(worst < 1.4, `${c.name}: ${((worst * 180) / Math.PI).toFixed(0)} degrees at joint ${joint}`); } });
});

describe('the skeleton', () => {
  test('parents come before children', () => { for (let i = 1; i < N; i++) assert.ok(PARENT[i] < i); });
  test('a limb reaches what is within reach and stretches towards what is not', () => {
    const s = new Skeleton80(bodies.get('man_denim_jacket')!.rest); s.solve(); const a = J.leftUpperArm, b = J.leftLowerArm, c = J.leftHand, at = (j: number) => V(s.P[j * 3], s.P[j * 3 + 1], s.P[j * 3 + 2]), l1 = at(a).distanceTo(at(b)), l2 = at(b).distanceTo(at(c)), r = new Random(3);
    for (let i = 0; i < 200; i++) { const far = r.range(0.15, 0.98) * (l1 + l2), d = V(r.range(-0.3, 1), r.range(-1, 1), r.range(-0.2, 1)).normalize(), t = at(a).addScaledVector(d, Math.max(far, Math.abs(l1 - l2) * 1.05 + 0.02)); s.reach(a, b, c, t.x, t.y, t.z, 0.6, 0.6, -0.2, 0.8); assert.ok(at(c).distanceTo(t) < 1e-3, `off by ${at(c).distanceTo(t)}`); assert.ok(Math.abs(at(a).distanceTo(at(b)) - l1) < 1e-4 && Math.abs(at(b).distanceTo(at(c)) - l2) < 1e-4, 'bones keep their length'); }
    const miss = s.reach(a, b, c, 5, 1.4, 0); assert.ok(miss > 3 && Number.isFinite(s.P[c * 3]));
  });
  test('rounding keeps seams closed and adds points only where a surface bends', () => {
    const n = 8, P: number[] = [], Nn: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) for (const y of [0, 1]) { const a = (i / n) * Math.PI * 2; P.push(Math.cos(a) * 0.2, y, Math.sin(a) * 0.2); Nn.push(Math.cos(a), 0, Math.sin(a)); } for (let i = 0; i < n; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const k = P.length / 3, s: Shape = { P: Float32Array.from(P), N: Float32Array.from(Nn), U: new Float32Array(k * 2), J: new Uint8Array(k * 4), W: Float32Array.from({ length: k * 4 }, (_, i) => (i % 4 ? 0 : 1)), C: new Float32Array(k * 4).fill(1), I: Uint32Array.from(I), M: {} }, o = rounded(s); let least = 1; for (let i = 0; i < o.P.length; i += 3) least = Math.min(least, Math.hypot(o.P[i], o.P[i + 2]));
    assert.ok(o.I.length > s.I.length); assert.ok(least > 0.194, `the tube is as thin as ${least}`); assert.equal(o.W.reduce((a, b) => a + b, 0), o.P.length / 3);
  });
});

describe('people', () => {
  test('walk to a place round a wall, and the feet do not slide', () => {
    const l = lab(1, true); l.g.world.add(slab(0, 1.5, -4, 8, 3, 0.3)); const p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }), t = p.goTo([0, -8]); p.joint('head');
    let worst: number[] = []; const was: Record<string, THREE.Vector3 | null> = {}; l.run(14, () => { for (const f of ['left', 'right']) { const g = p.body.gait, on = g.planted(f === 'left'), u = g.stance(f === 'left'), a = spot(p, f + (u > 0.45 ? 'Toes' : 'Foot')), b = was[f]; if (b && on && p.speed > 1 && (u < 0.12 || (u > 0.5 && u < 0.95))) worst.push(Math.hypot(a.x - b.x, a.z - b.z) * 60); was[f] = on ? a : null; } });
    assert.ok(t.done, `at ${p.position.toArray()}`); assert.ok(p.position.distanceTo(V(0, 0, -8)) < 0.6); worst = worst.sort((a, b) => a - b); const mid = worst[worst.length >> 1]; assert.ok(worst.length > 100 && mid < 0.02 && worst[Math.floor(worst.length * 0.9)] < 0.15, `planted feet move at ${mid.toFixed(3)} m/s, at worst ${worst[Math.floor(worst.length * 0.9)].toFixed(3)} (${worst.length})`);
    assert.ok(l.steps.length > 12 && l.steps.every((s) => s.surface === 'concrete'), `${l.steps.length} steps heard`);
  });
  test('are lit and mirrored in the pose they are drawn in', () => { // light rays meet a coarse body of rigid pieces: forearms and shins must follow their own bones
    const m = new THREE.Matrix4(), v = V(0, 0, 0); for (const id of ['man_denim_jacket', 'woman_cardigan', 'boy_blue_sweater']) for (const act of ['phone', 'sit', 'walk']) {
      const l = lab(5, true), p = l.people.add(id, { at: [0, 0] }); if (act === 'walk') p.goTo([0, -20]); else p.act(act, { seconds: 60 }); l.run(3); p.joint('head'); const drawn: number[] = [], meshes = p.body.root.getObjectsByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh[], solid = meshes.find((q) => q.name === 'rays')!;
      for (const q of meshes) if (q !== solid) { const P = q.geometry.attributes.position, W = q.geometry.attributes.skinWeight, B = q.geometry.attributes.skinIndex, M = q.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, q.skeleton.boneInverses[i])); for (let i = 0; i < P.count; i += 2) { const o = V(0, 0, 0); for (let c = 0; c < 4; c++) if (W.getComponent(i, c)) o.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(M[B.getComponent(i, c)]), W.getComponent(i, c)); drawn.push(o.x, o.y, o.z); } }
      const parts = skinPieces(solid); let n = 0, off = 0; for (const q of parts) { m.multiplyMatrices(solid.skeleton.bones[q.bone].matrixWorld, solid.skeleton.boneInverses[q.bone]); for (let i = 0; i < q.triangles.pos.length; i += 9) { v.fromArray(q.triangles.pos, i).applyMatrix4(m); let near = 1; for (let k = 0; k < drawn.length; k += 3) near = Math.min(near, (drawn[k] - v.x) ** 2 + (drawn[k + 1] - v.y) ** 2 + (drawn[k + 2] - v.z) ** 2); n++; if (near > 0.05 ** 2) off++; } }
      assert.ok(parts.length >= 16, `${id}: ${parts.length} pieces`); assert.ok(off / n < 0.015, `${id}, ${act}: ${((100 * off) / n).toFixed(1)}% of the light body is somewhere else`);
    }
  });
  test('turn on the spot by stepping', () => { const l = lab(2, true), p = l.people.add('woman_cardigan', { at: [0, 0], facing: 0 }); l.run(0.5); const t = p.face(170); l.run(2.5); assert.ok(t.done); assert.ok(Math.abs(p.heading - 170) < 4, String(p.heading)); const a = spot(p, 'leftToes').sub(spot(p, 'leftFoot')); assert.ok(a.z > 0, 'the feet have come round too'); });
  test('climb stairs with their feet on the treads', () => { const l = lab(3, true); for (let i = 0; i < 6; i++) l.g.world.add(slab(0, 0.085 * (i + 1), -2 - i * 0.3, 1.6, 0.17 * (i + 1), 0.3)); l.g.world.add(slab(0, 0.51, -5, 1.6, 1.02, 3)); const p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }); p.goTo([0, 1.02, -5]); let low = 1; l.run(7, () => { for (const f of ['leftToes', 'rightToes']) { const a = spot(p, f); low = Math.min(low, a.y - l.g.world.ground(a.x, a.z, a.y + 0.4).y); } }); assert.ok(Math.abs(p.position.y - 1.02) < 0.05, `height ${p.position.y}`); assert.ok(low > -0.13, `toes go ${low} into a step`); });
  test('sit at the height of the seat and get up for the next order', () => { const l = lab(4, true); l.g.world.add(slab(3, 0.275, 0, 1, 0.55, 0.5)); const p = l.people.add('man_denim_jacket', { at: [3, 0.55, 0], facing: 180, doing: 'sit' }); l.run(1.5); const h = spot(p, 'hips').y; assert.ok(h > 0.6 && h < 0.78, `hips at ${h}`); assert.ok(spot(p, 'leftFoot').y < 0.2); p.goTo([3, 4]); l.run(6); assert.ok(p.position.distanceTo(V(3, 0, 4)) < 0.6); assert.ok(spot(p, 'hips').y > 0.8); });
  test('look at things with eyes and head', () => { const l = lab(5, true), p = l.people.add('woman_cardigan', { at: [0, 0], facing: 180 }); p.joint('head'); p.lookAt([2, 1.6, 2]); l.run(1.5); const h = p.joint('head'), f = V(0, 0, 1).transformDirection(h.matrixWorld); assert.ok(f.x > 0.35, `head turns ${f.toArray()}`); });
  test('come to rest on the ground when they die, wherever that is', () => { for (const stairs of [false, true]) { const l = lab(6, true); if (stairs) for (let i = 0; i < 6; i++) l.g.world.add(slab(0, 0.085 * (i + 1), -i * 0.3, 3, 0.17 * (i + 1), 0.3)); const p = l.people.add('police_vest', { at: stairs ? [0, 0.51, -0.6] : [0, 0], facing: 180 }); l.run(0.4); p.hit(500, V(0, 1.4, 5), p.position.clone().add(V(0, 1.3, 0.1))); assert.equal(p.alive, false); l.run(6); for (const n of ['head', 'hips', 'leftHand', 'rightFoot', 'upperChest']) { const a = spot(p, n), g = l.g.world.ground(a.x, a.z, a.y + 0.3).y; assert.ok(a.y - g < 0.42 && a.y - g > -0.06, `${stairs ? 'stairs' : 'flat'}: ${n} is ${(a.y - g).toFixed(2)} above the ground`); } const was = spot(p, 'head'); l.run(1); assert.ok(was.distanceTo(spot(p, 'head')) < 0.002, 'lies still'); } });
  test('are hit by rays where one sees them; children are passed by', () => { const l = lab(7), p = l.people.add('man_denim_jacket', { at: [0, -5], facing: 180 }); l.run(0.5); const at = (y: number, x = 0) => l.g.world.ray(V(x, y, 0), V(0, 0, -1), 20) as any; assert.equal(at(1.68)?.part, 'head'); assert.equal(at(1.3)?.part, 'torso'); assert.equal(at(1.3)?.person, p); assert.equal(at(0.5, 0.1)?.part, 'leg'); assert.equal(at(1.3, 1), null); const c = lab(7); c.people.add('boy_blue_sweater', { at: [0, -5] }); assert.equal(c.g.world.ray(V(0, 1, 0), V(0, 0, -1), 20), null); });
  test('keep out of each other\'s way', () => { const l = lab(8), a = l.people.add('man_denim_jacket', { at: [0, -5], facing: 180 }), b = l.people.add('police_vest', { at: [0, 5], facing: 0 }); a.goTo([0, 6]); b.goTo([0, -6]); let near = 9; l.run(9, () => { near = Math.min(near, a.position.distanceTo(b.position)); }); assert.ok(near > 0.42, `came as near as ${near.toFixed(2)} m`); assert.ok(a.position.z > 5 && b.position.z < -5); });
  test('speak for as long as the words take', () => { const l = lab(9), p = l.people.add('woman_cardigan', { at: [0, 0] }), t = p.say('Did you hear that? It came from the cellar.'); assert.ok(p.talking && !t.done); l.run(6); assert.ok(t.done && !p.talking); assert.equal(l.said.length, 1); const m = mouthOf('Mama'); assert.equal(m.sounds.filter((s) => s.shape === 'viseme_PP').length, 2); });
  test('do what `doing` says, all of it', () => { const l = lab(10, true); Object.keys(HABITS).forEach((d, i) => { if (d !== 'film') l.people.add('man_denim_jacket', { at: [(i % 8) * 4 - 14, Math.floor(i / 8) * 4 - 8], doing: d, name: d }); }); l.run(20); for (const p of l.people.all) assert.ok(Number.isFinite(p.position.x + spot(p, 'head').y), p.name); });
  test('the same seed gives the same run, filmed or not', () => { const go = (film: boolean) => { const l = lab(11, film), a = l.people.add('man_denim_jacket', { at: [0, 0], doing: 'wander' }), b = l.people.add('police_vest', { at: [3, 0], doing: 'patrol' }), c = l.people.add('woman_cardigan', { at: [8, -9] }); a.fight({ against: [b], weapon: 'pistol' }); b.fight({ against: [a], weapon: 'pistol' }); c.fear({ of: a }); l.run(15); return JSON.stringify([a, b, c].map((p) => [p.position.toArray(), p.health, p.busy]).concat([l.shots.length] as any)); }; assert.equal(go(false), go(true)); assert.equal(go(true), go(true)); });
});

describe('minds', () => {
  test('nobody fires through a wall', () => { const l = lab(12); l.g.world.add(slab(0, 2, 0, 30, 4, 0.3)); const a = l.people.add('man_denim_jacket', { at: [0, -4], facing: 180 }), b = l.people.add('police_vest', { at: [0, 4], facing: 0 }); for (const [x, y] of [[a, b], [b, a]] as const) x.fight({ against: [y], weapon: 'rifle', warns: false, hold: true }); l.run(12); assert.equal(l.shots.length, 0); });
  test('a warning comes before the first shot, and time to answer it', () => { const l = lab(13), a = l.people.add('man_denim_jacket', { at: [0, -6], facing: 180 }), b = l.people.add('woman_cardigan', { at: [0, 0] }); a.fight({ against: [b], weapon: 'revolver', courage: 0.6 }); let first = 0; l.run(12, () => { if (l.shots.length && !first) first = l.g.time; }); assert.ok(l.said.length > 0, 'he says something'); assert.ok(first > 1.5, `first shot after ${first.toFixed(1)} s`); });
  test('two sides fight it out, and those who gave up are left alone', () => { const l = lab(14), A = [0, 1].map((i) => l.people.add('police_vest', { at: [i * 2, -9], facing: 180 })), B = [0, 1].map((i) => l.people.add('man_denim_jacket', { at: [i * 2, 9], facing: 0 })); A.forEach((p) => p.fight({ against: B, weapon: 'rifle', skill: 0.8, courage: 1 })); B.forEach((p) => p.fight({ against: A, weapon: 'pistol', skill: 0.2, courage: 0.2 })); l.run(60); assert.ok(B.every((p) => !p.alive || p.mood === 'calm'), B.map((p) => `${p.health} ${p.mood} ${p.busy}`).join(', ')); const n = l.shots.length; l.run(5); assert.equal(l.shots.length, n, 'no shots afterwards'); });
  test('without a gun there is no more shooting', () => { const l = lab(15), a = l.people.add('man_denim_jacket', { at: [0, -6], facing: 180 }), b = l.people.add('police_vest', { at: [0, 0] }), t = a.fight({ against: [b], weapon: 'pistol', warns: false }); l.run(1); a.drop(); l.run(1); const n = l.shots.length; l.run(4); assert.equal(l.shots.length, n); assert.ok(t.done && a.mood === 'calm'); });
  test('children have no part in violence', () => { const l = lab(16), c = l.people.add('boy_blue_sweater', { at: [0, 0] }); for (const bad of [() => c.fight(), () => c.act('punch'), () => c.aimAt([0, 1, 5])]) assert.throws(bad, /is a child[^]*adult/); const was = c.health; c.hit(50, V(0, 1, 3)); assert.equal(c.health, was); });
  test('mistakes explain themselves', () => { const l = lab(17), p = l.people.add('man_denim_jacket', { at: [0, 0] }); assert.throws(() => p.act('wawe'), /did you mean "wave"/); assert.throws(() => l.people.add('man_denim_jaket', { at: [0, 0] }), /man_denim_jacket/); assert.throws(() => l.people.add('man_denim_jacket', { at: [0, 0], doing: 'patroll' }), /patrol/); assert.throws(() => p.say(''), /write what is said/); assert.throws(() => p.goTo(undefined as any), /target is missing/); assert.throws(() => p.hit(NaN), /damage/); assert.throws(() => p.joint('elbow'), /leftElbow/); assert.throws(() => l.people.add('creature_tall', { at: [3, 0] }).say('hi'), /cannot speak/); });
});

test('twelve people cost little', () => { const l = lab(18, true); for (let i = 0; i < 12; i++) l.people.add(['man_denim_jacket', 'woman_cardigan', 'police_vest'][i % 3], { at: [i * 1.5 - 9, (i % 4) * 2], doing: 'wander' }); l.run(3); const t = performance.now(); l.run(5); const ms = (performance.now() - t) / 300; assert.ok(ms < 12, `${ms.toFixed(2)} ms per step and picture`); console.log(`12 people: ${ms.toFixed(2)} ms per step and picture`); });
