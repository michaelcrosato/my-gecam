// A stage for tests of road vehicles: the real world, the real roads and cars, a pad and a camera that do what they are told, no browser.
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { Random } from '../engine/src/core/random.ts';
import { roads } from '../engine/src/place/roads/index.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import { Vehicles } from '../engine/src/vehicles/index.ts';
import { World } from '../engine/src/world/index.ts';
import { lens } from './helpers/lens.ts';

const read = (f: string) => JSON.parse(fs.readFileSync(new URL(`../library/index/${f}.json`, import.meta.url), 'utf8')), index = read('vehicles'), sounds = read('sounds'), skins = read('roads');
/** Stands in for the parts of the engine that are not tested here: answers every call with itself. */
const quiet = (): any => { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : typeof k === 'symbol' ? undefined : no), apply: () => no, set: () => true }); return no; };
const items: any = {}; for (const all of [index, sounds]) for (const k in all) items[k] = { id: k, ...all[k] };
const own = new Assets({ items, bytes: async () => new Uint8Array(0) }), picture = () => new THREE.Texture(), many = (n: number) => new THREE.DataArrayTexture(new Uint8Array(4 * n), 1, 1, n), made = new Map<string, any>();
await own.loadAll(Object.keys(index));
/** The road's own pictures, without the pictures. */
const skin = (id: string, kind: string) => { const d = skins[id]?.data ?? {}; return kind === 'roadskin' ? { c: picture(), n: picture(), metres: d.metres, mean: d.mean } : kind === 'roadatlas' ? { c: picture(), at: d.at } : kind === 'roadleaf' ? { c: picture(), tiles: d.tiles, mean: d.mean } : kind === 'roadfronts' ? { c: many(d.fronts.length), e: many(d.fronts.length), fronts: d.fronts } : { color: picture(), glow: picture(), size: [1, 1], nits: 100 }; };
const drawn = { has: (id: string) => !!skins[id] || own.has(id), get(id: string, kind: string, who?: string) { if (items[id]) return own.get(id, kind as never, who as never); let v = made.get(id); if (!v) made.set(id, (v = skin(id, kind))); return v; } };

/** A game with a world and vehicles. `press` has the buttons that go down in the next step, `hold` those that are down, `look` is where the camera points in degrees, null for nowhere. */
export function stage(seed = 5) {
  const press = new Set<string>(), hold = new Set<string>(), g: any = {
    cheat: { safe: false, endless: false }, scene: new THREE.Scene(), rng: new Random(seed), made: new Map(), assets: own, lines: [] as string[], log(...w: unknown[]) { g.lines.push(w.join(' ')); }, time: 0, spec: { where: [35.6, 139.8] }, press, hold, look: null as number | null,
    sky: { time: '1993-08-07 14:00', night: false, wet: 0, falling: 0, weather: 'clear', glow: 0, moonlight: 9, wind: { speed: 3, heading: 40 }, light: 1, warmth: 1 }, sound: quiet(), people: { all: [] },
    input: { actionNames: () => ['reset'], hum() {}, rumble() {}, dualsense: null, vector: () => ({ x: 0, y: 0 }), held: (n: string) => hold.has(n), pressed: (n: string) => press.delete(n), consume: () => false },
    engine: { eye: { position: new THREE.Vector3(0, 2, 0), quaternion: new THREE.Quaternion() }, use: (_: string, s: unknown) => s, light: quiet(), view: { ...lens(), electronics: { zoom: 1 } }, extra: [], tick: 0, faces: 'shown' }
  };
  g.cam = { position: g.engine.eye.position, shake() {}, glitch() {}, cut(f: () => void) { f(); }, off(p: THREE.Vector3): number { if (g.look === null) return 180; const a = (Math.atan2(p.x - this.position.x, -(p.z - this.position.z)) * 180) / Math.PI; return Math.abs(((a - g.look + 540) % 360) - 180); }, inFrame(p: THREE.Vector3) { const off = this.off(p); return off < 24 ? { x: off / 24, y: 0 } : null; }, maySee(p: THREE.Vector3) { return this.off(p) < 36; } }; // the player's own picture, and the widest anybody has
  g.world = new World(g); g.vehicles = new Vehicles(g); return g as Stage;
}
export interface Stage { world: World; vehicles: Vehicles; scene: THREE.Scene; rng: Random; sky: any; engine: any; cam: any; input: any; lines: string[]; made: Map<string, any>; press: Set<string>; hold: Set<string>; look: number | null; time: number; assets: any }
/** Builds a place made of roads: road(g, 'expressway', { km: 20 }). */
export function road(g: Stage, kind: string, o: object = {}): any { const a = g.assets; g.assets = drawn; try { return (roads as any)[kind](g, o); } finally { g.assets = a; } }
/** The same place again with nobody on it. */
export function clear(g: Stage, seed: number, wet = 0): Vehicles { g.rng = new Random(seed); g.sky.wet = wet; g.made.clear(); g.time = 0; g.lines.length = 0; return (g.vehicles = new Vehicles(g as any)); }
export function floor(g: Stage, surface = 'asphalt', size = 40000, at: [number, number, number] = [0, 0, 0]): void { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial()); m.position.set(...at); m.updateMatrixWorld(true); g.world.add(m, { surface: surface as never }); }
/** Steps and pictures in turn, as in the engine; without models there is nothing to draw, but everything around it happens. */
export const run = (g: Stage, seconds: number, each?: (t: number) => boolean | void): number => { const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) { if (each?.(i / 60)) return i / 60; g.time += 1 / 60; g.vehicles.step(1 / 60); g.vehicles.frame(1 / 60); } return seconds; };
/** Puts the player at a wheel, or on his feet. Presses the pedals as the player's part does: into the same object, over and over. */
export function sit(g: Stage, car: Car | null): void { if (car) { car.driver = null; g.made.set('player', { vehicle: car, position: car.position }); } else g.made.set('player', { vehicle: null, position: new THREE.Vector3(0, 0, 0), alive: false }); }
