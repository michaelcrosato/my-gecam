// Library vehicles, figures and arms as the engine sees them, read in Node: their shapes, without the pictures (which need a browser).
import fs from 'node:fs'; import path from 'node:path';
import { Assets } from '../../../engine/src/core/assets.ts';
import '../../../engine/src/action/hands.ts'; import type { ArmModel } from '../../../engine/src/action/hands.ts';
import { glb } from '../../../engine/src/props/load.ts';
import { type CrewModel, figureOf, partsOf } from '../../../engine/src/vehicles/load.ts';
import type { BufferGeometry } from 'three/webgpu';
import { TriMesh } from '../../../engine/src/world/trimesh.ts';

const lib = path.resolve(import.meta.dirname, '../..');
export const index: Record<string, any> = JSON.parse(fs.readFileSync(path.join(lib, 'index/vehicles.json'), 'utf8'));
/** A GLB with everything about pictures taken out. */
function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(path.join(lib, file)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n); for (const k of ['images', 'textures', 'samplers']) delete j[k]; j.materials = (j.materials ?? []).map((m: any) => ({ name: m.name })); for (const k of ['extensionsRequired', 'extensionsUsed']) if (j[k]) j[k] = j[k].filter((e: string) => !/texture/.test(e));
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin])) as Uint8Array<ArrayBuffer>;
}
export const shapes = async (id: string): Promise<Map<string, BufferGeometry>> => partsOf(await glb(bare(index[id].files.model)), index[id].data?.wheels);
/** Everything of a vehicle that stands in the way of a look, but the glass: triangles for rays. */
export async function solid(id: string): Promise<TriMesh> { const P = await shapes(id), p: number[] = []; for (const [k, g] of P) { if (!/^(paint|shell|cabin|steering|lamp_.*|mirror.*)$/.test(k)) continue; const a = g.attributes.position, I = g.index!; for (let i = 0; i < I.count; i++) { const v = I.getX(i); p.push(a.getX(v), a.getY(v), a.getZ(v)); } } return new TriMesh(new Float32Array(p), new Uint16Array(p.length / 9)); }
export const figure = async (id: string): Promise<Omit<CrewModel, 'material'>> => figureOf(await glb(bare(index[id].files.model)))!;
export async function arm(id: string): Promise<ArmModel> { const a = new Assets({ items: { a: { id: 'a', kind: 'arm', files: { model: index[id].files.model } } } as any, bytes: async () => bare(index[id].files.model) as any }); await a.loadAll(['a']); return a.get('a', 'arm') as ArmModel; }
