import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { Assets } from '../../engine/src/core/assets.ts';
import type { Car } from '../../engine/src/vehicles/car.ts';
import { Vehicles } from '../../engine/src/vehicles/index.ts';
import { Leaves } from '../../engine/src/vehicles/leaves.ts';
import { index, shapes } from '../../library/make/vehicles/models.ts';

/** Real cars on the bare stage: they roll, their doors open, and their shapes are drawn in plain colours, without the glass. */
let own: Assets | null = null; const parts = new Map<string, Map<string, THREE.BufferGeometry>>(), COLORS: Record<string, string> = { paint: '#8c2f28', shell: '#2c2d30', cabin: '#6d5a45', steering: '#1c1c1c' };
/** Reads what is needed, once: before a stage is set. */
export async function loadCars(ids: readonly string[]): Promise<void> { if (!own) { const sounds = JSON.parse(fs.readFileSync(new URL('../../library/index/sounds.json', import.meta.url), 'utf8')); own = new Assets({ items: Object.fromEntries(Object.entries({ ...sounds, ...index } as Record<string, any>).map(([id, it]) => [id, { id, ...it, needs: it.needs?.filter((n: string) => n in index) /* without their sounds: beside the whole engine those want a browser, a car whose sound cannot be unpacked is not there at all, and nobody listens */ }])) as any, bytes: async () => new Uint8Array(0) }); await own.loadAll(Object.keys(index)).catch(() => undefined); } for (const id of ids) if (!parts.has(id) && index[id]) parts.set(id, await shapes(id)); }
const quiet = (): any => { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : typeof k === 'symbol' ? undefined : no), apply: () => no, set: () => true }); return no; };
export function carOn(g: any, id: string, at: [number, number], facing: number, all: THREE.Object3D[]): Car {
  if (!g.vehicles) { const people = g.assets, h: any = Object.create(g); Object.defineProperty(h, 'assets', { value: own }); h.sound = quiet(); h.sky = { ...g.sky, time: '1993-10-07 14:00', wet: 0, falling: 0, weather: 'clear', moonlight: 9, wind: { speed: 2, heading: 40 }, light: 1, warmth: 1 }; h.engine = g.engine; h.engine.light ??= quiet(); h.input = quiet(); g.vehicles = new Vehicles(h); void people; (g.doors_ ??= []).push({ step: (dt: number) => g.vehicles.step(dt) }); }
  return skin(g.vehicles.add(id, { at, facing }) as Car, id, all);
}
/** Gives a car its shape in plain colours, doors and all, where no graphics card draws it. */
export function skin(car: Car, id: string, all: THREE.Object3D[]): Car {
  const P = parts.get(id)!, D = car.data.doors, leaves = new Leaves(P, D, null), mat = (k: string) => new THREE.MeshStandardMaterial({ color: COLORS[k] ?? '#444444', side: THREE.DoubleSide }), body = new THREE.Group(); body.matrixAutoUpdate = true;
  for (const [k, geo] of P) { if (/glass|wheel|mirror_glass|^far_/.test(k) || !geo) continue; const m = new THREE.Mesh(D?.of?.[k] ? leaves.rest(k) ?? new THREE.BufferGeometry() : geo, mat(k)); body.add(m); if (D?.of?.[k]) D.leaves.forEach((l, i) => { const leaf = leaves.leaf(k, i); if (leaf) { const d = new THREE.Mesh(leaf, mat(k)); car.door(l.name).object.add(d); all.push(d); } }); }
  if (leaves.cut || (D as any)?.edges) D!.leaves.forEach((l, i) => { for (const [k, g] of Object.entries(leaves.made(i))) if (g) { const d = new THREE.Mesh(g, mat(k)); car.door(l.name).object.add(d); all.push(d); } for (const [k, g] of Object.entries(leaves.frame(i))) if (g) body.add(new THREE.Mesh(g, mat(k))); }); // the lining, the edges, the frame
  car.object.add(body); all.push(body); return car;
}
