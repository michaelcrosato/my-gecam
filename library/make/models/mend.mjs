#!/usr/bin/env node
// Mends models: numbers their makers got wrong (wood like a mirror, lamps too dim to be seen), ground that came along with a scan, fronts that look the wrong way.
// What is wrong with which model stands in data.json under "mend". A build from the raw downloads mends by itself: optimize.mjs calls mend() as its last step. Where the raw
// downloads are no longer at hand, this script does the same to the finished files in library/models, once each (built.json knows which are done), and writes the index anew:
//   node mend.mjs [--from <folder>] [id ...]     --from: takes the files as they were before from there (git show <commit>:library/models/x.glb), to mend one again in another way
// Needs the same packages as optimize.mjs.
//
// mend: { drop: [box, ...], split: [{ name, ...box }, ...], pane: [{ name, at: [x, y, z], size: [w, h] }], back: ['material', ...], mirror: 'x:-0.02:+', tip: [rx, rz], turn: degrees, stretch: [x, y, z],
//         h | w | d | size | scale: metres, sink: metres, mats: { material: {...} } }, done in this order
//   box      x, y, z: [from, to] in metres in the finished model; m: only this material; part: true takes loose parts that lie in the box as a whole, otherwise every triangle whose middle does
//   split    the triangles there get a material of their own with that name, for "mats" and "surfaces"
//   pane     puts a flat sheet there that looks to +Z: the glass of a stove. back: a sign is only printed on one side, the other is bare sheet metal
//   mirror   keeps the side of x = -0.02 where x is larger and puts its mirror image on the other; loose parts within 4 cm of the plane stay as they are
//   tip      turns about x and z, to lay flat or to stand up what does neither; turn: about y until the front looks to +Z; stretch: what is right in one direction only; sink: that deep into the ground
//   mats     rough, metal: a number replaces the picture, [from, to] squeezes it between them; color '#rrggbb', times the picture; map: false (no picture); glass: true | false; solid: true (no cut-outs)
//            glow: cd/m2 of what glows (0 nothing), [cd/m2, '#rrggbb'] in that colour, [cd/m2, 'map'] its own picture shines; paint: { gain, sat, gamma, wipe: ['#from', spread, '#to', ...] } changes the picture
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Logger } from '@gltf-transform/core'; import { KHRMaterialsEmissiveStrength, KHRMaterialsTransmission } from '@gltf-transform/extensions'; import { compactPrimitive, dequantize, getBounds, prune, transformPrimitive, weld } from '@gltf-transform/functions'; import sharp from 'sharp';
import { encode } from './image.mjs'; import { finish, io, keepTriangles, pivotOf, triCount, turned } from './optimize.mjs';

const lin = (c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2), rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), SHAPE = ['drop', 'split', 'pane', 'back', 'mirror', 'tip', 'turn', 'stretch', 'h', 'w', 'd', 'size', 'scale', 'sink'];
const prims = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()), spot = (p) => p.map((v) => Math.round(v * 2500)).join();
const within = (b, c, m) => ['x', 'y', 'z'].every((a, i) => !b[a] || (c[i] >= b[a][0] && c[i] <= b[a][1])) && (!b.m || b.m === m);

/** Loose parts, joined where corners touch: for every triangle of every primitive the box [lo, hi] of its part. */
function parts(list) {
  const ids = new Map(), up = [], root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, e = [], of = new Map();
  for (const p of list) { const P = p.getAttribute('POSITION'), I = p.getIndices(), k = []; for (let i = 0; i < P.getCount(); i++) { const s = spot(P.getElement(i, e)); if (!ids.has(s)) { ids.set(s, up.length); up.push(up.length); } k.push(ids.get(s)); } for (let t = 0; t < I.getCount(); t += 3) { const [a, b, c] = [0, 1, 2].map((q) => k[I.getScalar(t + q)]); up[root(a)] = root(b); up[root(b)] = root(c); } of.set(p, k); }
  const boxes = new Map(); for (const [s, id] of ids) { const r = root(id), v = s.split(',').map((x) => x / 2500), b = boxes.get(r) ?? boxes.set(r, { lo: [...v], hi: [...v] }).get(r); for (let i = 0; i < 3; i++) { b.lo[i] = Math.min(b.lo[i], v[i]); b.hi[i] = Math.max(b.hi[i], v[i]); } }
  return (p, t) => boxes.get(root(of.get(p)[p.getIndices().getScalar(t * 3)]));
}
/** Every triangle as three corners with all they carry, and back. */
const corners = (p) => { const names = p.listSemantics(), A = names.map((s) => p.getAttribute(s)), I = p.getIndices(), out = []; for (let i = 0; i < I.getCount(); i += 3) out.push([0, 1, 2].map((k) => A.map((a) => a.getElement(I.getScalar(i + k), [])))); return { names, tris: out }; };
function put(doc, p, names, tris) { const buffer = doc.getRoot().listBuffers()[0]; names.forEach((s, k) => p.setAttribute(s, doc.createAccessor().setType(p.getAttribute(s).getType()).setArray(new Float32Array(tris.flatMap((t) => t.flatMap((v) => v[k])))).setBuffer(buffer))); p.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from({ length: tris.length * 3 }, (_, i) => i)).setBuffer(buffer)); }

function mirror(doc, how) {
  const [axis, at0, side] = how.split(':'), ax = 'xyz'.indexOf(axis), at = +at0, s = side === '-' ? -1 : 1, all = prims(doc), part = parts(all);
  for (const p of all) {
    const { names, tris } = corners(p), P = names.indexOf('POSITION'), N = names.indexOf('NORMAL'), out = [];
    tris.forEach((t, i) => {
      const b = part(p, i); if (Math.abs(b.lo[ax] - at) < 0.04 && Math.abs(b.hi[ax] - at) < 0.04) { out.push(t); return; }
      const poly = []; for (let k = 0; k < 3; k++) { const a = t[k], c = t[(k + 1) % 3], da = (a[P][ax] - at) * s, dc = (c[P][ax] - at) * s; if (da >= 0) poly.push(a); if (da * dc < 0) { const f = da / (da - dc); poly.push(a.map((v, j) => v.map((x, n) => x + (c[j][n] - x) * f))); } }
      const other = (v) => v.map((x, j) => (j === P ? x.map((y, n) => (n === ax ? 2 * at - y : y)) : j === N ? x.map((y, n) => (n === ax ? -y : y)) : x));
      for (let k = 1; k + 1 < poly.length; k++) { const q = [poly[0], poly[k], poly[k + 1]]; out.push(q, [q[0], q[2], q[1]].map(other)); }
    });
    put(doc, p, names, out);
  }
}
/** Changes a picture pixel by pixel. A picture several materials share is changed for this one alone. */
async function repaint(doc, m, slot, kind, change) {
  const t = m[`get${slot}Texture`](); if (!t) return; const { data, info } = await sharp(t.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), cut = m.getAlphaMode() !== 'OPAQUE' && slot === 'BaseColor'; for (let i = 0; i < data.length; i += 4) change(data, i);
  const own = doc.getRoot().listMaterials().filter((o) => o[`get${slot}Texture`]() === t).length > 1 ? doc.createTexture(t.getName()) : t, im = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }), small = Math.max(info.width, info.height) <= 64;
  own.setImage(new Uint8Array(await encode(cut ? im : im.removeAlpha(), { fmt: 'avif', kind: small ? 'data' : kind, q: small ? 80 : kind === 'data' ? 50 : 52 }))).setMimeType('image/avif'); m[`set${slot}Texture`](own);
}
async function material(doc, m, o) {
  const known = ['rough', 'metal', 'color', 'map', 'glass', 'solid', 'glow', 'paint']; for (const k in o) if (!known.includes(k)) throw new Error(`mend: "${k}" is none of ${known.join(', ')}`);
  if (o.map === false) m.setBaseColorTexture(null); if (o.color) m.setBaseColorFactor([...lin(o.color), 1]); if (o.solid) m.setAlphaMode('OPAQUE');
  if (typeof o.rough === 'number' || typeof o.metal === 'number') { const had = !!m.getMetallicRoughnessTexture(); m.setMetallicRoughnessTexture(null).setRoughnessFactor(o.rough ?? (had ? 0.6 : m.getRoughnessFactor())).setMetallicFactor(o.metal ?? (had ? 0 : m.getMetallicFactor())); }
  else if (o.rough || o.metal) { const [a, b] = o.rough ?? [0, 1], [c, d] = o.metal ?? [0, 1]; await repaint(doc, m, 'MetallicRoughness', 'data', (q, i) => { q[i + 1] = 255 * a + q[i + 1] * (b - a); q[i + 2] = 255 * c + q[i + 2] * (d - c); }); }
  if (o.paint) { const { gain = 1, sat = 1, gamma = 1, wipe } = o.paint, g = [gain].flat(), off = []; for (let k = 0; k < (wipe?.length ?? 0); k += 3) off.push([rgb(wipe[k]), wipe[k + 1], rgb(wipe[k + 2])]); await repaint(doc, m, 'BaseColor', 'color', (q, i) => { for (const [from, spread, to] of off) if (Math.hypot(q[i] - from[0], q[i + 1] - from[1], q[i + 2] - from[2]) < spread) { for (let k = 0; k < 3; k++) q[i + k] = to[k]; break; } const l = 0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2]; for (let k = 0; k < 3; k++) q[i + k] = Math.max(0, Math.min(255, 255 * ((l + (q[i + k] - l) * sat) / 255) ** gamma * (g[k] ?? g[0]))); }); }
  if (o.glass !== undefined) { m.setExtension('KHR_materials_transmission', o.glass ? doc.createExtension(KHRMaterialsTransmission).createTransmission().setTransmissionFactor(1) : null); if (o.glass) m.setAlphaMode('OPAQUE'); }
  if (o.glow !== undefined) { const [nits, by] = [o.glow].flat(); if (by === 'map') m.setEmissiveTexture(m.getBaseColorTexture()).setEmissiveFactor([1, 1, 1]); else if (by) m.setEmissiveTexture(null).setEmissiveFactor(lin(by)); if (!nits) m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]); m.setExtension('KHR_materials_emissive_strength', nits ? doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(nits) : null); }
}
/** Does to a finished model what `how` says. `o`: its options in models.txt; the pivot counts. The shape is in metres and plain numbers afterwards if it was touched. */
export async function mend(doc, how, o = {}) {
  const root = doc.getRoot(), scene = root.listScenes()[0]; doc.setLogger(new Logger(Logger.Verbosity.WARN)); for (const k in how) if (!SHAPE.includes(k) && k !== 'mats') throw new Error(`mend: "${k}" is none of ${SHAPE.join(', ')}, mats`);
  if (SHAPE.some((k) => k in how)) {
    await doc.transform(dequantize()); for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; for (const p of m.listPrimitives()) transformPrimitive(p, n.getWorldMatrix()); n.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
    const gone = (test) => { for (const p of prims(doc)) if (!keepTriangles(doc, p, test(p))) p.dispose(); }, name = (p) => p.getMaterial()?.getName();
    /** For keepTriangles: does this triangle lie in the box, or the whole loose part it belongs to? It is asked for one triangle after the other. */
    const lies = (b) => { const part = b.part ? parts(prims(doc)) : null; return (p) => { if (!part) return (c) => within(b, c, name(p)); const all = Array.from({ length: p.getIndices().getCount() / 3 }, (_, t) => { const q = part(p, t); return within(b, q.lo, name(p)) && within(b, q.hi, name(p)); }); let i = 0; return () => all[i++]; }; };
    for (const b of how.drop ?? []) { const inside = lies(b); gone((p) => { const at = inside(p); return (c) => !at(c); }); }
    for (const s of how.split ?? []) { const inside = lies(s); for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const mat = p.getMaterial(); if (!mat || mat.getName() === s.name) continue; const q = p.clone(), here = inside(p), other = inside(p); if (!keepTriangles(doc, q, here)) { q.dispose(); continue; } q.setMaterial(root.listMaterials().find((x) => x.getName() === s.name) ?? mat.clone().setName(s.name)); if (!keepTriangles(doc, p, (c) => !other(c))) p.dispose(); m.addPrimitive(q); } }
    const sheet = (mat, P, N) => { const a = (type, v, A = Float32Array) => doc.createAccessor().setType(type).setArray(new A(v)).setBuffer(root.listBuffers()[0]), n = P.length / 3; root.listMeshes()[0].addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', a('VEC3', P)).setAttribute('NORMAL', a('VEC3', N)).setAttribute('TEXCOORD_0', a('VEC2', new Array(n * 2).fill(0))).setIndices(a('SCALAR', Array.from({ length: n }, (_, i) => i), Uint32Array))); };
    for (const s of how.pane ?? []) { const [x, y, z] = s.at, [w, h] = s.size.map((v) => v / 2), q = [[-w, -h], [w, -h], [w, h], [-w, -h], [w, h], [-w, h]]; sheet(doc.createMaterial(s.name), q.flatMap(([a, b]) => [x + a, y + b, z]), q.flatMap(() => [0, 0, 1])); }
    for (const n of how.back ?? []) { const bare = doc.createMaterial(n + '_back').setBaseColorFactor([0.25, 0.26, 0.26, 1]).setRoughnessFactor(0.55).setMetallicFactor(0), P = [], N = []; for (const p of prims(doc)) if (name(p) === n) { const c = corners(p), i = c.names.indexOf('POSITION'), k = c.names.indexOf('NORMAL'); for (const t of c.tris) for (const v of [t[0], t[2], t[1]]) { P.push(...v[i].map((x, q) => x - v[k][q] * 0.003)); N.push(...v[k].map((x) => -x)); } p.getMaterial().setDoubleSided(false); } if (!P.length) throw new Error(`mend: nothing is made of "${n}"`); sheet(bare, P, N); }
    if (how.mirror) mirror(doc, how.mirror);
    if (how.tip || how.turn) { const M = turned(how.tip?.[0] ?? 0, how.tip?.[1] ?? 0, how.turn ?? 0); for (const p of prims(doc)) transformPrimitive(p, M); }
    if (how.stretch) for (const p of prims(doc)) transformPrimitive(p, [how.stretch[0], 0, 0, 0, 0, how.stretch[1], 0, 0, 0, 0, how.stretch[2], 0, 0, 0, 0, 1]);
    const b = getBounds(scene), d = [0, 1, 2].map((i) => b.max[i] - b.min[i]), k = how.scale ?? (how.h ? how.h / d[1] : how.w ? how.w / d[0] : how.d ? how.d / d[2] : how.size ? how.size / Math.max(...d) : 1), t = pivotOf(o.pivot ?? 'floor', b, root);
    for (const p of prims(doc)) transformPrimitive(p, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -t[0] * k, -t[1] * k - (how.sink ?? 0), -t[2] * k, 1]);
  }
  for (const [n, q] of Object.entries(how.mats ?? {})) { const some = root.listMaterials().filter((m) => m.getName() === n); if (!some.length) throw new Error(`mend: there is no material "${n}"; it has ${root.listMaterials().map((m) => m.getName()).join(', ')}`); for (const m of some) await material(doc, m, q); }
  await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true })); if (SHAPE.some((k) => k in how)) { await doc.transform(weld()); for (const p of prims(doc)) compactPrimitive(p); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { spec, key } = await import('./build.mjs'), { execFileSync } = await import('node:child_process'), LIB = path.resolve(process.env.GECAM_LIBRARY ?? path.join(import.meta.dirname, '../..')), STATE = path.join(import.meta.dirname, 'built.json'), args = process.argv.slice(2), i = args.indexOf('--from'), from = i < 0 ? null : path.resolve(args.splice(i, 2)[1]), state = JSON.parse(fs.readFileSync(STATE, 'utf8')); let n = 0;
  const save = () => fs.writeFileSync(STATE, '{\n' + Object.keys(state).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(state[k])}`).join(',\n') + '\n}\n'); // after every file: nothing is mended twice, whatever happens
  for (const x of spec()) {
    if (!x.o.mend || (args.length && !args.includes(x.id)) || (!from && state[x.id]?.key === key(x))) continue; const { mend: how, ...before } = x.o;
    if (!from && state[x.id]?.key !== key({ ...x, o: before })) { console.log(`${x.id}: the file is not the one this was meant for: build it from the raw download, or give the file as it was with --from`); process.exitCode = 1; continue; }
    const file = path.join(LIB, 'models', x.id + '.glb'), doc = await io.read(from ? path.join(from, x.id + '.glb') : file); await mend(doc, how, x.o); await finish(doc, SHAPE.some((k) => k in how)); fs.writeFileSync(file, await io.writeBinary(doc));
    const b = getBounds(doc.getRoot().listScenes()[0]); Object.assign(state[x.id], { key: key(x), size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(3)), tris: triCount(doc), mats: doc.getRoot().listMaterials().length }); save(); n++; console.log(x.id, state[x.id].size.join(' x '), state[x.id].tris, 'triangles', (fs.statSync(file).size / 1024).toFixed(0), 'KB');
  }
  console.log(n, 'mended'); execFileSync(process.execPath, [...process.execArgv, path.join(import.meta.dirname, 'build.mjs'), 'raw', '--index'], { stdio: 'inherit' });
}
