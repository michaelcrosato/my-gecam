// Real aircraft in the real world without a browser: built, painted, seated and flown as in a game, only nobody looks. Stands on the stage for road vehicles.
import fs from 'node:fs';
import { Group, MeshStandardMaterial, Object3D, Texture, Vector3 } from 'three/webgpu';
import { Lamp } from '../engine/src/light/lamps.ts';
import type { Aircraft, AircraftOptions } from '../engine/src/vehicles/aircraft.ts';
import { stage, type Stage } from './vehicles-lab.ts';

/** A canvas that takes every stroke and remembers none. */
class Canvas { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext(): unknown { const pixels = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(4 * w * h) }), ramp = { addColorStop() {} }, own: any = { measureText: (t: string) => ({ width: t.length * 10 }), getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h), createImageData: pixels, createRadialGradient: () => ramp, createLinearGradient: () => ramp }; return new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } }); } }
(globalThis as any).OffscreenCanvas ??= Canvas;

const index = JSON.parse(fs.readFileSync(new URL('../library/index/aircraft.json', import.meta.url), 'utf8')), cloth = () => new MeshStandardMaterial({ map: new Texture() });
export const TYPES = ['bush_plane', 'trainer', 'crop_duster', 'twin_prop', 'jet_fighter', 'helicopter'] as const;
/** Somebody who sits where he is put. */
const person = (id: string) => ({ id, object: new Object3D(), position: new Vector3(), alive: true, riding: null as unknown, body: null, ride(on: unknown) { this.riding = on; }, lookAt() {}, remove() { this.alive = false; } });

export function airfield(seed = 5): Stage & { place: { standing: unknown[] }; tick(n?: number): void } {
  const g = stage(seed) as any, cars = g.assets; g.spec = { where: [61, -153], seed };
  g.assets = { has: (id: string) => id in index || cars.has(id) || /^(man|woman|pilot|farmer|racing)/.test(id), item: (id: string, kind: string, where: string) => (index[id] ? { id, ...index[id] } : cars.item(id, kind, where)), get: (id: string, kind: string, where: string) => (index[id] ? { item: { id, ...index[id] }, scene: index[id].files?.model ? new Group() : null } : cars.get(id, kind, where)), source: cars.source };
  g.props = { material: cloth, flat: cloth }; g.light = { lamp: ({ bare: _, ...o }: { bare?: boolean }) => new Lamp(o as never) }; g.place = { standing: [] }; g.made.set('place', g.place); g.made.set('vehicles', g.vehicles);
  const crowd = (g.people = { all: [] as unknown[], add: (id: string) => { const p = person(id); crowd.all.push(p); return p; } }); g.made.set('people', crowd);
  Object.assign(g.sky, { time: '1988-10-14 14:00', snowing: false }); Object.assign(g.engine, { sky: { keyLux: [0, 40000], keyDir: new Vector3(0.3, 0.8, 0.2) }, air: { density: 0 }, view: { model: { film: false, sensor: { shutter: 0.02 } }, electronics: { manual: {}, zoom: 1 }, recorder: {} } });
  g.after = () => {}; g.tick = (n = 1) => { for (let i = 0; i < n; i++) { g.engine.tick++; g.time += 1 / 60; g.vehicles.step(1 / 60); g.world.step(1 / 60); } }; return g;
}
export const add = (g: Stage, id: string, o: AircraftOptions): Aircraft => g.vehicles.add(id, o as never) as unknown as Aircraft;
