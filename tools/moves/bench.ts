// Real library bodies and movements in a small world of boxes, without a browser: what the tests of people and the film strips of movements are made with.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three/webgpu';
import { Assets } from '../../engine/src/core/assets.ts';
import { Random } from '../../engine/src/core/random.ts';
import { Scripts } from '../../engine/src/core/script.ts';
import { type Clip, readPack } from '../../engine/src/people/clips.ts';
import { People, type Person } from '../../engine/src/people/index.ts';
import { type Prototype, readPerson, readSoft } from '../../engine/src/people/load.ts';
import { World } from '../../engine/src/world/index.ts';
import { lens } from '../../tests/helpers/lens.ts';

export const LIB = path.join(import.meta.dirname, '../../library'), index: Record<string, any> = JSON.parse(fs.readFileSync(path.join(LIB, 'index/people.json'), 'utf8')), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const DT = 1 / 60, clips = new Map<string, Clip[]>(), bodies = new Map<string, Prototype>();
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
export function bare(file: string): Uint8Array<ArrayBuffer> {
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
export interface Lab { g: any; people: People; run(seconds: number, each?: () => void): void; steps: { surface: string; at: THREE.Vector3 }[]; shots: { from: THREE.Vector3; dir: THREE.Vector3; by: Person }[]; said: string[]; /** Every sound that was played, when and where, and when it was stopped. */ noises: Heard[] }
export interface Heard { id: string; t: number; at: THREE.Vector3 | null; on: unknown; gain: number; rate: number; take?: number; ended?: number; readonly done: boolean; stop(): void }
/** The people and movements that have been loaded, as a game has them. */
export function cast(): Assets { const all: Record<string, any> = Object.fromEntries(Object.entries(index).map(([id, it]) => [id, { id, ...it }])), a = new Assets({ items: all, bytes: async () => new Uint8Array() }); for (const [k, v] of [...clips, ...bodies]) (a as any).ready.set(k, v); return a; }
/** A game with nothing in it but a floor, people, and records of what they do. `film` also poses them for pictures. */
export function lab(seed = 1, film = false): Lab {
  const scene = new THREE.Scene(), scripts = new Scripts(), late: { step?(dt: number): void }[] = [], engine: any = { use: (_: string, x: { step?(dt: number): void }) => { late.push(x); return x; }, tick: 0, faces: 'shown', eye: { position: V(0, 1.6, 30) }, view: lens(), extra: [], lamps: { found: [] } }, rng = new Random(seed), steps: Lab['steps'] = [], shots: Lab['shots'] = [], said: string[] = [], noises: Heard[] = [];
  const assets = cast();
  const g: any = { cheat: { safe: false, endless: false }, scene, engine, assets, rng, time: 0, made: new Map(), sky: { night: false, glow: 0 }, cam: { shake() {} }, fx: { burst() {} }, log() {}, run: (s: any) => scripts.run(s, 'test'), after: (t: number, fn: () => void) => scripts.run(function* () { yield t; fn(); }, 'after'),
    sound: { contact: (_k: string, surface: string, at: THREE.Vector3) => steps.push({ surface, at: at.clone() }), speak: () => undefined,
      play: (id: string, o: { at?: any; gain?: number; rate?: number; take?: number } = {}) => { const info = g.assets.has(id) ? g.assets.get(id, 'sound').info : {}, long = info.loop ? Infinity : info.takes ? info.takes[o.take ?? 0][1] : 1, s: Heard = { id, t: g.time, at: o.at?.isVector3 ? o.at.clone() : o.at?.getWorldPosition?.(new THREE.Vector3()) ?? o.at?.position?.clone() ?? null, on: o.at, gain: o.gain ?? 1, rate: o.rate ?? 1, take: o.take, get done() { return s.ended !== undefined || g.time - s.t > long / s.rate; }, stop() { s.ended ??= g.time; } }; noises.push(s); return s; } }, ui: { subtitle: (t: string) => said.push(t) }, weapons: { fire: (_id: string, from: THREE.Vector3, dir: THREE.Vector3, by: Person) => { shots.push({ from, dir, by }); const h = g.world.ray(from, dir, 100, { ignore: [by] }); h?.person?.hit(30, from, h.point); return h; } } };
  g.world = new World(g); g.world.add(slab(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); const people = new People(g); g.people = people; g.made.set('people', people);
  return { g, people, steps, shots, said, noises, run(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { g.time += DT; engine.tick++; scripts.step(DT); people.step(DT); for (const d of g.doors_ ?? []) d.step(DT); g.world.step(DT); for (const x of late) x.step?.(DT); if (film) { const c = engine.view.camera; c.position.copy(engine.eye.position); c.updateMatrixWorld(); people.frame(DT); scene.updateMatrixWorld(); engine.view.index++; } each?.(); } } };
}
