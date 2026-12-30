import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three/webgpu';
import { Random } from '../../engine/src/core/random.ts';
import { Props } from '../../engine/src/props/index.ts';
import { glb, type Prefab } from '../../engine/src/props/load.ts';
import { bare, LIB } from './bench.ts';

/** Real things of the library on the bare stage: their true shapes, handles and doors, in plain colours, for nobody here can read pictures. */
export const LIBRARY: Record<string, any> = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8'))));
const models = new Map<string, Prefab>(), COLORS = ['#7a5a3a', '#8a8f94', '#5a4630', '#6b2f2a', '#3d4a58', '#a8a296', '#4c5a3c', '#2e2e30', '#b09a6a', '#74603f'];
const tone = (name: string): string => COLORS[new Random(1).fork(name).int(0, COLORS.length - 1)]!, plain = (o: THREE.Object3D, id: string): void => o.traverse((m: any) => { if (m.isMesh) for (const x of [m.material].flat()) if (x.color?.getHex() === 0xffffff && !x.transmission) x.color.set(tone(`${id} ${x.name}`)); });
/** Every thing a line of code or a record names. */
export const thingsIn = (text: string): string[] => [...new Set([...text.matchAll(/['"]([a-z][a-z0-9_]*)['"]/g)].map((m) => m[1]!))].filter((id) => LIBRARY[id]?.kind === 'model');
/** Reads what is needed, once: before a stage is set. */
export async function loadThings(ids: readonly string[]): Promise<void> {
  for (const id of ids) for (const k of [id, ...(LIBRARY[id]?.needs ?? [])]) { const it = LIBRARY[k]; if (!it || it.kind !== 'model' || models.has(k)) continue; const item = { id: k, ...it }; if (!it.files?.model) { models.set(k, { item, scene: undefined, size: it.data?.size ?? [0.3, 0.3, 0.3] } as unknown as Prefab); continue; }
    const scene = await glb(bare(path.join(LIB, it.files.model)), [], k); plain(scene, k); models.set(k, { item, scene, size: it.data?.size ?? new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).toArray(), ground: it.data?.surface } as Prefab); }
}
const quiet = (): any => { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : typeof k === 'symbol' ? undefined : no), apply: () => no, set: () => true }); return no; };
/** Gives a lab the part `g.props` of a real game. */
export function propsOn(g: any): void {
  const a = g.assets, get = a.get.bind(a), blank = new THREE.Texture(); g.assets = Object.create(a); Object.assign(a.source.items, Object.fromEntries(Object.entries(LIBRARY).filter(([id]) => !a.source.items[id]).map(([id, it]) => [id, { id, ...it }])));
  g.assets.has = (id: string): boolean => models.has(id) || (LIBRARY[id] && LIBRARY[id].kind !== 'model') || a.has(id);
  g.assets.get = (id: string, kind?: string, where?: string): unknown => { const it = LIBRARY[id]; if (it?.kind === 'model' && models.has(id)) return models.get(id); if (it?.kind === 'sound') return { id, info: it.data, seconds: it.data.takes?.at(-1).reduce((x: number, y: number) => x + y) ?? it.data.loop?.[1] ?? 2 }; if (it?.kind === 'material' || it?.kind === 'picture') return { item: { id, ...it }, material: new THREE.MeshStandardMaterial({ color: tone(id) }), metres: it.data?.metres ?? 1, color: blank, glow: null, size: it.data?.size ?? [1, 1], nits: 1 }; return get(id, kind, where); };
  const real = g.sound; g.sound = new Proxy(real, { get: (o, k) => (k in o ? o[k] : quiet()) }); g.light ??= { lamp: () => Object.assign(new THREE.Object3D(), { on: false }) }; g.engine.sky ??= { map: null }; g.player ??= { position: new THREE.Vector3(0, 0, 6) }; g.player.usable ??= () => ({ remove() {} }); g.props = new Props(g);
}
