// What the tests of people share: real library bodies and movements in a small world of boxes, without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import { blobAt } from '../engine/src/people/blobs.ts';
import { type Clip, readPack } from '../engine/src/people/clips.ts';
import { People, type Person } from '../engine/src/people/index.ts';
import { type Prototype, readPerson, readSoft } from '../engine/src/people/load.ts';
import { palmOf } from '../engine/src/people/palm.ts';
import { J } from '../engine/src/people/rig.ts';
import { FINGERS, Hold, JOINTS as PHALANGES, mirrored, relaxed, type Thing, THUMB } from '../engine/src/vehicles/grip.ts';
import { World } from '../engine/src/world/index.ts';
import { lens } from './helpers/lens.ts';

export const LIB = path.join(import.meta.dirname, '../library'), index: Record<string, any> = JSON.parse(fs.readFileSync(path.join(LIB, 'index/people.json'), 'utf8')), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const DT = 1 / 60, clips = new Map<string, Clip[]>(), bodies = new Map<string, Prototype>();
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n);
  delete j.images; delete j.textures; delete j.samplers; j.materials = j.materials.map((m: any) => ({ name: m.name })); j.extensionsRequired = j.extensionsRequired.filter((e: string) => !/texture/.test(e)); j.extensionsUsed = j.extensionsUsed.filter((e: string) => !/texture/.test(e));
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin]));
}
export const CAST = ['soldier_desert', 'fighter_afghan', 'man_denim_jacket', 'woman_cardigan', 'police_vest', 'boy_blue_sweater', 'creature_tall', 'woman_long_hair'];
/** One person, as the engine reads him: made of blobs if he is. */
export const read = (id: string): Promise<Prototype> => (index[id].files.blobs ? readSoft({ id, ...index[id] }, new Uint8Array(fs.readFileSync(path.join(LIB, index[id].files.blobs)))) : model(id));
/** The model he was made from, or still is. */
export const model = (id: string): Promise<Prototype> => readPerson({ id, ...index[id] }, bare(path.join(LIB, index[id].files.model)));
/** Reads them all, once for each file of tests. */
export const load = async (): Promise<void> => {
  for (const id in index) if (index[id].kind === 'motions') clips.set(id, readPack(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(LIB, index[id].files.data))))));
  for (const id of CAST) bodies.set(id, await read(id));
};

export const mat = new THREE.MeshStandardMaterial(), slab = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
export interface Lab { g: any; people: People; run(seconds: number, each?: () => void): void; steps: { surface: string; at: THREE.Vector3 }[]; shots: { from: THREE.Vector3; dir: THREE.Vector3; by: Person }[]; said: string[] }
/** The people and movements that have been loaded, as a game has them. */
export function cast(): Assets { const all: Record<string, any> = Object.fromEntries(Object.entries(index).map(([id, it]) => [id, { id, ...it }])), a = new Assets({ items: all, bytes: async () => new Uint8Array() }); for (const [k, v] of [...clips, ...bodies]) (a as any).ready.set(k, v); return a; }
/**
 * A hand as the finished pose has it, against the thing it holds: wrist and fingers read from the skeleton. Millimetres that its skin is inside, and that the
 * farthest of fingertips, thumb and palm is off. `on` carries the thing: a rim lies round its Z, a bar along it.
 */
export function held(p: Person, side: 'left' | 'right', on: THREE.Object3D, thing: Thing): { deep: number; off: number } {
  const b = (p as any).body, q = b.sk.q as Float32Array, f = side === 'left' ? -1 : 1, at = (n: string) => J[side + n] * 4, m = new THREE.Matrix4(), pos = V(0, 0, 0), turn = new THREE.Quaternion(), size = V(0, 0, 0), closed = relaxed(0); on.updateWorldMatrix(true, false); m.copy(on.matrixWorld).invert().multiply(b.bones[J[side + 'Hand']].matrixWorld).decompose(pos, turn, size); m.compose(pos, turn, V(1, 1, 1)); if (side === 'left') mirrored(m, m);
  FINGERS.forEach((n, i) => PHALANGES.forEach((g, k) => { const o = at(n + g); closed.bend[i * 3 + k] = f * 2 * Math.atan2(q[o + 2], q[o + 3]); })); THUMB.forEach((g, k) => { const o = at('Thumb' + g); closed.thumb[k].set(q[o], q[o + 1] * f, q[o + 2] * f, q[o + 3]); });
  const h = new Hold(palmOf(b.proto), thing); h.hand.copy(m); const r = h.measure(closed); return { deep: -r.deep * 1000, off: Math.max(...r.tips, r.thumb, r.palm) * 1000 };
}
/** A game with nothing in it but a floor, people, and records of what they do. `film` also poses them for pictures. */
export function lab(seed = 1, film = false): Lab {
  const scene = new THREE.Scene(), scripts = new Scripts(), late: { step?(dt: number): void }[] = [], engine: any = { use: (_: string, x: { step?(dt: number): void }) => { late.push(x); return x; }, tick: 0, faces: 'shown', eye: { position: V(0, 1.6, 30) }, view: lens(), extra: [], lamps: { found: [] } }, rng = new Random(seed), steps: Lab['steps'] = [], shots: Lab['shots'] = [], said: string[] = [];
  const assets = cast();
  const g: any = { cheat: { safe: false, endless: false }, scene, engine, assets, rng, time: 0, made: new Map(), sky: { night: false, glow: 0 }, cam: {}, log() {}, run: (s: any) => scripts.run(s, 'test'), after: (t: number, fn: () => void) => scripts.run(function* () { yield t; fn(); }, 'after'),
    sound: { contact: (_k: string, surface: string, at: THREE.Vector3) => steps.push({ surface, at: at.clone() }), speak: () => undefined }, ui: { subtitle: (t: string) => said.push(t) }, weapons: { fire: (_id: string, from: THREE.Vector3, dir: THREE.Vector3, by: Person) => { shots.push({ from, dir, by }); const h = g.world.ray(from, dir, 100, { ignore: [by] }); h?.person?.hit(30, from, h.point); return h; } } };
  g.world = new World(g); g.world.add(slab(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); const people = new People(g); g.people = people; g.made.set('people', people);
  return { g, people, steps, shots, said, run(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { g.time += DT; engine.tick++; scripts.step(DT); people.step(DT); g.world.step(DT); for (const x of late) x.step?.(DT); if (film) { const c = engine.view.camera; c.position.copy(engine.eye.position); c.updateMatrixWorld(); people.frame(DT); scene.updateMatrixWorld(); engine.view.index++; } each?.(); } } };
}
/** Points of what the lens sees of somebody, in the world, one of every `step`: the corners of his model or the middles of his blobs, bent as they are drawn. */
export function skinOf(p: Person, step = 2): number[] {
  const out: number[] = [], v = V(0, 0, 0), b = (p as any).body, put = (at: (o: THREE.Vector3) => void, all: readonly [THREE.Matrix4, number][]): void => { const o = V(0, 0, 0); for (const [m, w] of all) { at(v); o.addScaledVector(v.applyMatrix4(m), w); } out.push(o.x, o.y, o.z); };
  if (b.blobs) { const c = b.blobs.cloud, M = Array.from({ length: c.joints }, (_, j) => new THREE.Matrix4().fromArray(b.blobs.now, j * 16).premultiply(b.blobs.matrixWorld)); for (let i = 0; i < c.n[0]; i += step) { const q = blobAt(c, i); put((o) => o.fromArray(q.place), q.joints.map((j, k) => [M[j], q.weights[k]] as [THREE.Matrix4, number]).filter(([, w]) => w)); } return out; }
  for (const q of b.meshes as THREE.SkinnedMesh[]) { const P = q.geometry.attributes.position, W = q.geometry.attributes.skinWeight, B = q.geometry.attributes.skinIndex, M = q.skeleton.bones.map((x, i) => new THREE.Matrix4().multiplyMatrices(x.matrixWorld, q.skeleton.boneInverses[i])); for (let i = 0; i < P.count; i += step) put((o) => o.fromBufferAttribute(P, i), [0, 1, 2, 3].filter((c) => W.getComponent(i, c)).map((c) => [M[B.getComponent(i, c)], W.getComponent(i, c)])); }
  return out;
}
export const spot = (p: Person, n: string) => p.joint(n).getWorldPosition(V(0, 0, 0));

/** The same with a player who walks from point to point, and with bullets that note whom they must not have hit. */
export interface Field extends Lab { me: any; wrong: string[]; blocked: number; go(seconds: number, each?: () => void): void; crates(n: number): void; men(n: number, at?: (i: number) => [number, number]): Person[]; foes(n: number, against: any, o?: object): Person[] }
/** One and the same? Never `assert.equal` for people, minds and things: when that fails Node prints both of them in full, and from each a way leads to the whole game. That took 93 GB once. */
export const same = (a: unknown, b: unknown, what: string): void => assert.ok(a === b, what);
export const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export function field(seed = 1): Field {
  const l = lab(seed) as Field, g = l.g, eye = g.engine.eye.position as THREE.Vector3, r = g.rng.fork('field') as Random, me = (l.me = { position: V(0, 0, 0), velocity: V(0, 0, 0), heading: 0, speed: 0, alive: true, mode: 'walk', crouching: false, hits: 0, way: [] as THREE.Vector3[], pace: 1.4, person: null, vehicle: null, get head() { return me.position.clone().setY(me.position.y + 1.62); }, get chest() { return me.position.clone().setY(me.position.y + 1.25); } }); g.player = me; g.made.set('player', me);
  const within = (p: THREE.Vector3, half: number, seen: boolean) => Math.abs(((g.world.heading([p.x, p.z], me.position) - me.heading + 540) % 360) - 180) < half && (!seen || g.world.sees(me.head, p));
  g.cam = { inFrame: (p: THREE.Vector3, o?: { seen?: boolean }) => (within(p, 38, !!o?.seen) ? { x: 0, y: 0, size: 1 } : null), maySee: (p: THREE.Vector3, o?: { seen?: boolean }) => within(p, 51, o?.seen !== false) }; // his own picture, and the widest anybody has
  l.wrong = []; l.blocked = 0; const same = (a: unknown, b: unknown) => l.people.squads.some((s) => s.has(a) && s.has(b)), foe = (by: Person, q: unknown) => (by.mind as any)?.foes.some((f: any) => f.who === q);
  g.weapons.fire = (_id: string, from: THREE.Vector3, dir: THREE.Vector3, by: Person) => {
    const d = dir.clone().normalize(), h = g.world.ray(from, d, 200, { ignore: [by] }), far = h?.distance ?? 200, past = (p: THREE.Vector3, tall: number) => { const f = d.x * d.x + d.z * d.z, k = ((p.x - from.x) * d.x + (p.z - from.z) * d.z) / f, y = from.y + d.y * k - p.y; return k < 0 || k > far || y < 0 || y > tall ? 9 : Math.hypot(p.x - from.x - d.x * k, p.z - from.z - d.z * k); }; l.shots.push({ from, dir, by });
    if (past(me.position, 1.75) < 0.28) { if (same(by, me)) l.wrong.push(`${by.name} hit the leader`); else me.hits++; } const q = h?.person as Person | undefined, mine = l.people.squads.some((s) => s.has(by));
    if (q && q.alive && mine && !foe(by, q)) l.wrong.push(`${by.name} hit ${q.name}, ${far.toFixed(0)} m away`); q?.hit(30, from, h.point); return h; };
  l.go = (seconds, each) => l.run(seconds, () => {
    const t = me.way[0]; eye.copy(me.head); me.speed = 0; me.velocity.set(0, 0, 0); if (t) { const x = t.x - me.position.x, z = t.z - me.position.z, d = Math.hypot(x, z); if (d < 0.2) me.way.shift(); else { me.speed = me.pace; me.velocity.set((x / d) * me.pace, 0, (z / d) * me.pace); me.heading = (g.world.heading([t.x, t.z], me.position) + 360) % 360;
      if (l.people.all.some((q) => q.solid && flat(q.position, me.position) < 0.5 && (q.position.x - me.position.x) * x + (q.position.z - me.position.z) * z > 0)) l.blocked += DT; me.position.addScaledVector(me.velocity, DT); } } each?.(); });
  l.crates = (n) => { for (let i = 0; i < n; i++) { const x = r.range(-14, 14), z = r.range(-46, -6), low = r.chance(0.65); if (Math.abs(x) > 1.8) g.world.add(slab(x, low ? 0.5 : 1.2, z, r.range(0.9, 2.6), low ? 1 : 2.4, r.range(0.5, 1.4)), { surface: 'wood' }); } };
  l.men = (n, at = (i) => [-2 + i * 1.3, 3]) => ['Marlow', 'Deets', 'Ruiz', 'Doc'].slice(0, n).map((name, i) => l.people.add('soldier_desert', { at: at(i), name, facing: 0 }));
  l.foes = (n, against, o = {}) => Array.from({ length: n }, (_, i) => { const p = l.people.add('fighter_afghan', { at: [r.range(-10, 10), r.range(-46, -32)], name: `foe ${i}`, facing: 180 }); p.fight({ against, weapon: 'rifle', skill: 0.3, courage: 0.7, hold: i % 2 === 0, ...o }); return p; }); return l;
}
export const out = (p: Person) => !p.healthy || (p.mind as any)?.state === 'gave up', state = (all: Person[]) => all.map((p) => `${p.name} ${p.position.toArray().map((x) => x.toFixed(3))} ${p.health.toFixed(1)} ${p.busy}`).join('; ');
/** A house of plain walls: front door to the south, three rooms. */
export function house(l: Lab): { door: [number, number]; rooms: [number, number][] } { for (const [a, b, c, d] of [[-5, -10, -0.5, -10], [0.5, -10, 5, -10], [-5, -18, 5, -18], [-5, -10, -5, -18], [5, -10, 5, -18], [-5, -14, -3, -14], [-2, -14, 5, -14], [1.5, -14, 1.5, -15.5], [1.5, -16.5, 1.5, -18]]) l.g.world.add(slab((a + c) / 2, 1.4, (b + d) / 2, Math.abs(c - a) + 0.15, 2.8, Math.abs(d - b) + 0.15), { surface: 'concrete' }); return { door: [0, -9.2], rooms: [[0, -12], [-3, -16], [3.2, -16]] }; }
