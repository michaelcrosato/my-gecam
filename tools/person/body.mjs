// Unpacks a person of the library for the Python part: mesh, joints, weights, face shapes and pictures as plain files.
//   node body.mjs <id> <folder>      -> body.json (what is where), body.bin (the numbers), *.avif
import fs from 'node:fs'; import path from 'node:path';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { JOINTS, PARENT } from '../../engine/src/people/rig.ts';

const [id, out] = process.argv.slice(2), root = path.resolve(import.meta.dirname, '../..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'library/index/people.json'), 'utf8')), item = index[id];
if (item?.kind !== 'person') { console.error(`the library has no person "${id}"`); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const glb = fs.readFileSync(path.join(root, 'library', item.files.model)), size = glb.readUInt32LE(12), j = JSON.parse(glb.subarray(20, 20 + size).toString()), bin = glb.subarray(28 + size);
await MeshoptDecoder.ready;

const views = j.bufferViews.map((v) => {
  const x = v.extensions?.EXT_meshopt_compression;
  if (!x) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const to = new Uint8Array(x.count * x.byteStride);
  MeshoptDecoder.decodeGltfBuffer(to, x.count, x.byteStride, bin.subarray(x.byteOffset ?? 0, (x.byteOffset ?? 0) + x.byteLength), x.mode, x.filter);
  return to;
});
const KIND = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** An accessor as an array of numbers, normalised ones already divided. */
const read = (i) => {
  const a = j.accessors[i], [get, bytes, top] = KIND[a.componentType], n = WIDE[a.type], r = new Array(a.count * n).fill(0);
  const fill = (view, offset, count, put) => { const b = views[view], stride = j.bufferViews[view].extensions?.EXT_meshopt_compression?.byteStride ?? j.bufferViews[view].byteStride ?? n * bytes, d = new DataView(b.buffer, b.byteOffset, b.byteLength); for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) { const v = d[get](offset + k * stride + c * bytes, true); put(k, c, a.normalized ? Math.max(-1, v / top) : v); } };
  if (a.bufferView !== undefined) fill(a.bufferView, a.byteOffset ?? 0, a.count, (k, c, v) => { r[k * n + c] = v; });
  if (a.sparse) { const at = [], [g, w] = KIND[a.sparse.indices.componentType], b = views[a.sparse.indices.bufferView], d = new DataView(b.buffer, b.byteOffset, b.byteLength); for (let k = 0; k < a.sparse.count; k++) at.push(d[g]((a.sparse.indices.byteOffset ?? 0) + k * w, true)); fill(a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0, a.sparse.count, (k, c, v) => { r[at[k] * n + c] = v; }); }
  return r;
};

const info = j.nodes.find((n) => n.extras?.hip).extras, unit = info.unit ?? 2, skin = j.skins[0], order = skin.joints.map((n) => JOINTS.indexOf(j.nodes[n].name)), parts = [], blocks = []; let at = 0;
const put = (list, Type) => { const a = Type.from(list), o = at; blocks.push(Buffer.from(a.buffer)); at += a.byteLength; return [o, a.length, Type === Float32Array ? 'f4' : Type === Uint32Array ? 'u4' : 'u1']; };
const rest = new Array(JOINTS.length * 3).fill(0), inverse = read(skin.inverseBindMatrices);
skin.joints.forEach((n, k) => { const t = j.nodes[n].translation ?? [0, 0, 0]; for (let c = 0; c < 3; c++) rest[order[k] * 3 + c] = t[c]; });
const binds = new Array(JOINTS.length * 16).fill(0);
skin.joints.forEach((_, k) => { for (let c = 0; c < 16; c++) binds[order[k] * 16 + c] = inverse[k * 16 + c] / (c < 12 && c % 4 < 3 ? unit : 1); });
for (const n of j.nodes) {
  if (n.mesh === undefined) continue;
  const m = j.meshes[n.mesh], names = m.extras?.targetNames ?? [];
  for (const p of m.primitives) {
    const A = p.attributes, mat = j.materials[p.material], tex = (t) => (t ? j.images[j.textures[t.index].extensions?.EXT_texture_avif?.source ?? j.textures[t.index].extensions?.EXT_texture_webp?.source ?? j.textures[t.index].source].name : null);
    const image = { color: tex(mat.pbrMetallicRoughness?.baseColorTexture), normal: tex(mat.normalTexture), orm: tex(mat.pbrMetallicRoughness?.metallicRoughnessTexture) };
    parts.push({ name: m.name, place: { t: n.translation, r: n.rotation, s: n.scale }, image, morphs: names, P: put(read(A.POSITION).map((v) => v * unit), Float32Array), N: put(read(A.NORMAL), Float32Array), U: put(read(A.TEXCOORD_0), Float32Array), J: put(read(A.JOINTS_0).map((k) => order[k]), Uint8Array), W: put(read(A.WEIGHTS_0), Float32Array), C: A.COLOR_0 !== undefined ? put(read(A.COLOR_0), Float32Array) : null, I: put(read(p.indices), Uint32Array), M: (p.targets ?? []).map((t) => put(read(t.POSITION).map((v) => v * unit), Float32Array)) });
  }
}
for (const i of j.images) fs.writeFileSync(path.join(out, `${i.name}.${i.mimeType.split('/')[1]}`), views[i.bufferView]);
fs.writeFileSync(path.join(out, 'body.bin'), Buffer.concat(blocks));
fs.writeFileSync(path.join(out, 'body.json'), JSON.stringify({ id, about: item.about, data: item.data, info, joints: JOINTS, parent: [...PARENT], rest, binds, parts }));
console.log(`${id}: ${parts.map((p) => `${p.name} ${p.I[1] / 3}`).join(', ')} triangles`);
