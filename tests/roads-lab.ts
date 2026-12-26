// What the tests of the roads share: enough of a game to build any place in Node, without a graphics card, and to drive real cars on it.
import fs from 'node:fs';
import path from 'node:path';
import { DataArrayTexture, type InstancedMesh, type Mesh, Scene, Texture, Vector3 } from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { Random } from '../engine/src/core/random.ts';
import { roads } from '../engine/src/place/roads/index.ts';
import { Vehicles } from '../engine/src/vehicles/index.ts';
import { World } from '../engine/src/world/index.ts';

type Any = any;
const LIBRARY = path.resolve(import.meta.dirname, '../library'), read = (f: string) => JSON.parse(fs.readFileSync(path.join(LIBRARY, `index/${f}.json`), 'utf8'));
export const index = read('roads');
export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Enough of a game to build a road in Node: a real world, and pictures that are only names. */
export function stage(night = true): any {
  const made = new Map<string, unknown>(), tex = () => new Texture(), g: any = { scene: new Scene(), rng: new Random(1), time: 0, systems: [] as any[] };
  g.assets = { has: () => true, get(id: string, kind: string) { let v = made.get(id); if (!v) { const d = index[id]?.data ?? {}; if (kind !== 'picture' && !index[id]) throw new Error(`"${id}" is not in the index`); v = kind === 'roadskin' ? { c: tex(), n: tex(), metres: d.metres, mean: d.mean } : kind === 'roadatlas' ? { c: tex(), at: d.at } : kind === 'roadleaf' ? { c: tex(), tiles: d.tiles, mean: d.mean } : kind === 'roadfronts' ? { c: new DataArrayTexture(new Uint8Array(4 * d.fronts.length), 1, 1, d.fronts.length), e: new DataArrayTexture(new Uint8Array(4 * d.fronts.length), 1, 1, d.fronts.length), fronts: d.fronts } : { color: tex(), glow: tex(), size: [1, 1], nits: 100 }; made.set(id, v); } return v; } };
  g.sky = { time: night ? '1993-08-07 21:30' : '1993-08-07 14:00', night, glow: 0, moonlight: 9, wind: { speed: 3, heading: 40 } }; g.engine = { eye: { position: new Vector3() }, extra: [], use: (_: string, s: any) => { g.systems.push(s); return s; } }; g.world = new World(g);
  return g;
}
/** A second world made of what one can see: whatever stands in the way of a car stands in the way of its rays. `only` picks meshes by name. */
export function visible(object: any, only = /(?:)/): World { const g: any = { scene: new Scene() }, w = new World(g); g.world = w; object.updateMatrixWorld(true); object.traverse((o: Mesh) => { if (!o.isMesh || !o.visible || !only.test(o.name) || /glints|far lamps|^leaf|shade|wood/.test(o.name) && !/^ground/.test(o.name) || (o as unknown as InstancedMesh).isInstancedMesh || !(o.material as any).isNodeMaterial && !(o.material as any).isMeshStandardMaterial) return; const keep = o.userData.solid; o.userData.solid = undefined; (w as any).solidify(o, false, 'concrete', false); o.userData.solid = keep; }); return w; }
/** Which files each place has asked for so far. */
export const asked = new Map<string, Set<string>>();
export const build = (name: keyof typeof roads, o: Any = {}, night = true) => { const g = stage(night), get = g.assets.get, ids = asked.get(name) ?? new Set<string>(); asked.set(name, ids); g.assets.get = (id: string, kind: string) => { ids.add(id); return get(id, kind); }; return { g, road: (roads[name] as Any)(g, o) }; };

/** A stage on which real cars drive: `cars` are ids of the library. */
export async function garage(...cars: string[]): Promise<(night?: boolean) => Any> {
  // Pictures and arms are for the eye: they need a browser, and nobody looks.
  const all = read('vehicles'), sounds = read('sounds'), items: Any = {}; for (const j of [all, sounds]) for (const k in j) items[k] = { id: k, ...j[k], needs: j[k].needs?.filter((n: string) => all[n]?.kind !== 'arm') };
  const real = new Assets({ items, bytes: async () => new Uint8Array(0) }); await real.loadAll(cars);
  const quiet = (): Any => { const no: Any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : typeof k === 'symbol' ? undefined : no), apply: () => no, set: () => true }); return no; };
  return (night = true) => {
    const g = stage(night), fake = g.assets; g.assets = new Proxy(real as Any, { get: (t, k) => (k === 'get' ? (id: string, kind: string, who: string) => (all[id] || sounds[id] ? t.get(id, kind, who) : fake.get(id, kind)) : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    Object.assign(g.sky, { wet: 0, falling: 0, weather: 'clear' }); Object.assign(g, { log() {}, made: new Map(), sound: quiet(), fx: quiet(), cam: quiet(), ui: quiet(), input: quiet(), light: quiet(), player: quiet(), spec: { where: [35, 139] } }); g.vehicles = new Vehicles(g); return g;
  };
}
