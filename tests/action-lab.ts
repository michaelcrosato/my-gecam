// What the tests of weapons and effects share: real library models, a small world of boxes, a real player with a scripted pad, all without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three/webgpu';
import { Fx } from '../engine/src/action/fx.ts';
import { Player } from '../engine/src/action/player.ts';
import { Weapons } from '../engine/src/action/weapons.ts';
import { Held } from '../engine/src/camera/holders.ts';
import type { Hit } from '../engine/src/contract.ts';
import { Assets } from '../engine/src/core/assets.ts';
import { GecamError } from '../engine/src/core/errors.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import { People } from '../engine/src/people/index.ts';
import { registerLoaders } from '../engine/src/props/load.ts';
import { World } from '../engine/src/world/index.ts';
import { bodies, clips, index } from './people-lab.ts';

export const LIB = path.join(import.meta.dirname, '../library'), read = (n: string): Record<string, any> => JSON.parse(fs.readFileSync(path.join(LIB, `index/${n}.json`), 'utf8'));
export const items = read('items'), fxs = read('fx'), sounds = read('sounds'), all: Record<string, any> = Object.fromEntries(Object.entries({ ...items, ...fxs, ...sounds }).map(([id, it]) => [id, { id, ...it }]));
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), DT = 1 / 60, HELD = Object.keys(items).filter((k) => items[k].data?.hold);
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
export function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n), plain = (e: string) => !/texture/.test(e);
  delete j.images; delete j.textures; delete j.samplers; j.materials = j.materials.map((m: any) => ({ name: m.name })); if (j.extensionsRequired) j.extensionsRequired = j.extensionsRequired.filter(plain); if (j.extensionsUsed) j.extensionsUsed = j.extensionsUsed.filter(plain);
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin]));
}
export const loaded = new Map<string, unknown>();
/** Reads every gun, tool and effect, once for each file of tests. */
export const load = async (): Promise<void> => {
  registerLoaders();
  const a = new Assets({ items: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { ...v, needs: undefined }])), bytes: async (p) => bare(path.join(LIB, p)) }), ids = Object.keys(items);
  await a.loadAll(ids); for (const id of ids) loaded.set(id, a.get(id));
  const s = fxs.fx_sprites; loaded.set('fx_sprites', { sprites: new THREE.Texture(), marks: new THREE.Texture(), normal: new THREE.Texture(), size: s.data.size, strips: s.data.strips });
  for (const id in sounds) loaded.set(id, {});
};

/** Presses of a player, by name. */
export class Pad {
  down = new Set<string>(); fresh = new Set<string>(); rumbles = 0; x = 0; y = 0;
  has = (n: string): boolean => (this.actionNames() as string[]).includes(n);
  actionNames = () => ['move', 'look', 'fire', 'aim', 'reload', 'melee', 'grenade', 'nextWeapon', 'previousWeapon', 'light', 'sprint', 'crouch', 'lean', 'jump', 'stick', 'throttle', 'rudder', 'airbrake', 'boost', 'gear', 'flaps', 'interact'];
  tilt = 0; push = 0; value = (n: string) => (n === 'lean' ? this.tilt : n === 'throttle' ? this.push : 0);
  held = (n: string) => this.down.has(n);
  pressed = (n: string) => this.fresh.has(n);
  released = () => false;
  consume = (n: string) => this.fresh.delete(n);
  vector = () => ({ x: this.x, y: this.y }); look = () => ({ yaw: 0, pitch: 0 }); rumble = () => { this.rumbles++; }; hum = () => {}; lookScale = 1;
}
export interface Lab { g: any; pad: Pad; w: Weapons; fx: Fx; lines: string[]; heard: string[]; run(seconds: number, each?: (t: number) => void): void; press(n: string): void }
/** A concrete floor and nothing else. `player: false` leaves out the one who holds things; `lens` films through a real holder; `input` replaces the scripted pad; `body` puts the player into a person of the library (./people-lab.ts must have loaded it). */
export function lab(o: { seed?: number; player?: boolean; controls?: string; lens?: 'hand' | 'head' | 'chest'; input?: any; body?: string } = {}): Lab {
  const assets = new Assets({ items: o.body ? { ...all, ...Object.fromEntries(Object.entries(index).map(([id, it]) => [id, { id, ...it }])) } : all, bytes: async () => new Uint8Array() }), scripts = new Scripts(), pad = new Pad(), lines: string[] = [], heard: string[] = [], eye = V(0, 1.6, 0);
  for (const [k, v] of [...loaded, ...(o.body ? [...clips, ...bodies] : [])]) (assets as any).ready.set(k, v);
  const view: any = { index: 0, overscan: 1.06, lighting: { width: 720, height: 540, motion: { format: 'rgba16float', width: 720, height: 540, depthOrArrayLayers: 1, dimension: '2d' } }, model: { sensor: { shutter: 1 / 60 } }, settings: { exposure: 0.01 }, electronics: { zoom: 1 } };
  const g: any = { cheat: { safe: false, endless: false }, scene: new THREE.Scene(), rng: new Random(o.seed ?? 1), assets, time: 0, made: new Map(), engine: { view, tick: 0, eye: { position: eye }, lamps: { found: [] } }, spec: { controls: o.controls ?? 'walk' }, input: o.input ?? pad, sky: { wind: { speed: 1.5, heading: 40 }, falling: 0, wet: 0, snowing: false }, lines, log: (...x: unknown[]) => lines.push(x.join(' ')),
    cam: { position: eye, quaternion: new THREE.Quaternion(), fov: 60, sees: { x: Math.tan(Math.PI / 6), y: Math.tan(Math.PI / 6) * 0.75 }, shakes: 0, shake() { g.cam.shakes++; }, focus() {}, focusOn: null, holder: { body: true, shake: 1 }, held() {} }, sound: { play: (id: string) => { heard.push(id); return { stop() {} }; }, contact() {} }, ui: {},
    after: (t: number, fn: () => void) => scripts.run(function* () { yield t; fn(); }, 'after') };
  g.world = new World(g); g.world.add(box(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); const people = o.body ? new People(g) : null; if (people) { g.people = people; g.made.set('people', people); } g.player = new Player(g); if (o.player !== false) g.player.walk({ at: [0, 0], facing: 0, as: o.body }); else g.player.warp([60, 60]);
  g.fx = new Fx(g); g.weapons = new Weapons(g); g.made.set('player', g.player); g.made.set('weapons', g.weapons);
  const real = o.lens ? new Held(g, o.lens, 1) : null; if (real) { real.shake = 0; g.cam.holder = real; }
  const step = () => { g.time += DT; scripts.step(DT); o.input?.update(DT); if (o.player !== false) { g.player.step(DT); if (!real) eye.set(g.player.position.x, g.player.position.y + 1.6, g.player.position.z); if (!real) g.cam.quaternion.setFromEuler(new THREE.Euler((g.player.pitch * Math.PI) / 180, (-g.player.heading * Math.PI) / 180, 0, 'YXZ')); } people?.step(DT); g.world.step(DT); g.engine.tick++; g.weapons.step(DT); g.fx.step(DT); real?.step(DT, g.cam); if (people) { people.frame(DT); g.scene.updateMatrixWorld(); } g.weapons.frame(); g.fx.frame(DT); view.index++; pad.fresh.clear(); };
  return { g, pad, w: g.weapons, fx: g.fx, lines, heard, press: (n) => pad.fresh.add(n), run(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i / 60); step(); } } };
}
export const box = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial()); m.position.set(x, y, z); return m; };
/** Somebody made of one upright cylinder, who remembers what hurt him. */
export function dummy(g: any, x: number, z: number) {
  const p: any = { name: 'dummy', position: V(x, 0, z), object: new THREE.Object3D(), health: 100, alive: true, hits: [] as { damage: number; y: number }[], hit(d: number, _from: THREE.Vector3, at: THREE.Vector3) { p.hits.push({ damage: d, y: at.y }); p.health -= d; if (p.health <= 0) p.alive = false; } };
  g.world.hittables.add({ kind: 'person', ray(from: THREE.Vector3, dir: THREE.Vector3, max: number, ignore?: readonly unknown[]): Hit | null {
    if (ignore?.includes(p)) return null; const ox = from.x - x, oz = from.z - z, a = dir.x ** 2 + dir.z ** 2, b = ox * dir.x + oz * dir.z, c = ox * ox + oz * oz - 0.05, q = b * b - a * c; if (a < 1e-9 || q < 0) return null;
    const t = (-b - Math.sqrt(q)) / a, y = from.y + dir.y * t; return t > 0 && t < max && y > 0 && y < 1.8 ? { point: from.clone().addScaledVector(dir, t), normal: dir.clone().negate(), distance: t, surface: 'flesh', object: p.object, person: p, vehicle: null } : null;
  } });
  return p;
}
export const explains = (f: () => unknown, problem: RegExp, fix: RegExp) => assert.throws(f, (e: Error & { fix?: string }) => { assert.ok(e instanceof GecamError, `${e.name}: ${e.message}`); assert.match(e.message, problem); assert.match(e.fix ?? '', fix); return true; });
