#!/usr/bin/env node
// Turns raw models into held items for library/items (maintainers only).
//   node library/make/items/build.mjs --from <folder with the raw .glb files> --tools <folder whose node_modules has
//        @gltf-transform/{core,extensions,functions}, meshoptimizer and sharp> [--probe] [--draft] [--look] [id ...]
//   --look: the raw files are not at hand: --from has finished items as they were before (git show <commit>:library/items/x.glb); they get `look`, `bits` and `rest` of spec.mjs
// Result: metres, +Y up, business end +Z. Scene > (resting pose) > node `grip` with the main hand at its origin; inside it the
// moving parts and the empties grip2, muzzle, eject, beam, sight. The specs with sources and licences are in spec.mjs.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
import { ITEMS } from './spec.mjs';
const args = process.argv.slice(2), take = (n) => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; }, flag = (n) => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); };
const from = path.resolve(take('--from') ?? '.'), tools = path.resolve(take('--tools') ?? '.'), probe = flag('--probe'), draft = flag('--draft'), again = flag('--look'), req = createRequire(path.join(tools, 'x.js'));
const load = async (n) => { const m = await import(pathToFileURL(req.resolve(n))); return m.default && !m.NodeIO && !m.MeshoptDecoder ? m.default : m; };
const { NodeIO, Document } = await load('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureAVIF } = await load('@gltf-transform/extensions'), { quantize, reorder, weld } = await load('@gltf-transform/functions'), { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await load('meshoptimizer'), sharp = await load('sharp');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const here = import.meta.dirname, lib = path.resolve(here, '../..'), RAD = Math.PI / 180;

/** All triangles of a file as flat arrays, one group per material. */
async function read(file, spec) {
  const d = await io.read(path.join(from, file + '.glb')), groups = new Map();
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh(), name = `${n.getName()} ${n.getParentNode()?.getName() ?? ''}`;
    if (!m || (spec.keep && !spec.keep.test(name)) || (spec.drop && spec.drop.test(name))) continue;
    const W = n.getWorldMatrix(), flip = W[0] * (W[5] * W[10] - W[6] * W[9]) - W[4] * (W[1] * W[10] - W[2] * W[9]) + W[8] * (W[1] * W[6] - W[2] * W[5]) < 0;
    for (const p of m.listPrimitives()) {
      const mat = p.getMaterial(), node = spec.nodes?.[n.getName()] ?? spec.nodes?.[n.getParentNode()?.getName()] ?? '', key = `${node}|${groups.size && [...groups.values()].findIndex((x) => x.mat === mat && x.node === node)}|${mat?.getName()}|${n.getName()}`, g = [...groups.values()].find((x) => x.mat === mat && x.node === node) ?? groups.set(key, { mat, node, P: [], N: [], U: [] }).get(key), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices(), c = I ? I.getCount() : P.getCount(), v = [];
      for (let i = 0; i < c; i++) {
        const k = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i, j = I ? I.getScalar(k) : k;
        P.getElement(j, v); g.P.push(W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13], W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14]);
        if (N) { N.getElement(j, v); const x = W[0] * v[0] + W[4] * v[1] + W[8] * v[2], y = W[1] * v[0] + W[5] * v[1] + W[9] * v[2], z = W[2] * v[0] + W[6] * v[1] + W[10] * v[2], l = Math.hypot(x, y, z) || 1; g.N.push(x / l, y / l, z / l); } else g.N.push(0, 1, 0);
        if (U) { U.getElement(j, v); g.U.push(v[0], v[1]); } else g.U.push(0, 0);
      }
    }
  }
  return [...groups.values()];
}
const turn = (axis, deg) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return axis === 'x' ? [1, 0, 0, 0, c, -s, 0, s, c] : axis === 'y' ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1]; };
const apply = (g, m) => { for (const A of [g.P, g.N]) for (let i = 0; i < A.length; i += 3) { const [x, y, z] = [A[i], A[i + 1], A[i + 2]]; A[i] = m[0] * x + m[1] * y + m[2] * z; A[i + 1] = m[3] * x + m[4] * y + m[5] * z; A[i + 2] = m[6] * x + m[7] * y + m[8] * z; } };
const box = (groups) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const g of groups) for (let i = 0; i < g.P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], g.P[i]); hi[i % 3] = Math.max(hi[i % 3], g.P[i]); } return { lo, hi }; };
/** Turns the longest direction of the thing to Z; `along` turns with it. */
function align(groups, along = groups) {
  let n = 0; const m = [0, 0, 0], C = new Float64Array(9);
  for (const g of groups) for (let i = 0; i < g.P.length; i += 3) { n++; for (let k = 0; k < 3; k++) m[k] += g.P[i + k]; } m.forEach((_, k) => (m[k] /= n));
  for (const g of groups) for (let i = 0; i < g.P.length; i += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += (g.P[i + a] - m[a]) * (g.P[i + b] - m[b]);
  let v = [0.3, 0.2, 0.9]; for (let k = 0; k < 200; k++) { const w = [0, 1, 2].map((a) => C[a * 3] * v[0] + C[a * 3 + 1] * v[1] + C[a * 3 + 2] * v[2]), l = Math.hypot(...w); v = w.map((x) => x / l); }
  const yaw = Math.atan2(v[0], v[2]) / RAD, pitch = Math.asin(v[1]) / RAD; for (const g of new Set([...groups, ...along])) { apply(g, turn('y', -yaw)); apply(g, turn('x', pitch)); }
}
/** Guns that were modelled in some pose: the piece with that many triangles is the barrel and goes along Z, the rest hangs below it. */
function straighten(groups, tris) {
  let barrel = null; for (const g of groups) for (const p of pieces(g)) if (p.t.length === tris) { barrel = { P: p.t.flatMap((t) => g.P.slice(t * 9, t * 9 + 9)), N: [] }; }
  if (!barrel) throw new Error(`no piece of ${tris} triangles`);
  align([barrel], groups);
  const flat = []; for (const g of groups) for (let i = 0; i < g.P.length; i += 3) flat.push([g.P[i], g.P[i + 1]]);
  let best = [1e9, 0]; for (let a = -90; a < 90; a += 0.5) { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); let lo = 1e9, hi = -1e9; for (const [x, y] of flat) { const q = c * x - s * y; lo = Math.min(lo, q); hi = Math.max(hi, q); } if (hi - lo < best[0]) best = [hi - lo, a]; }
  for (const g of groups) apply(g, turn('z', best[1])); apply(barrel, turn('z', best[1]));
  const mean = (l) => l.reduce((n, x) => n + x, 0) / l.length, all = groups.flatMap((g) => g.P); if (mean(all.filter((_, i) => i % 3 === 1)) > mean(barrel.P.filter((_, i) => i % 3 === 1))) for (const g of groups) apply(g, turn('z', 180));
  if (mean(all.filter((_, i) => i % 3 === 2)) > mean(barrel.P.filter((_, i) => i % 3 === 2))) for (const g of groups) apply(g, turn('y', 180));
}
/** Pieces that hang together, so that slides, magazines and bolts can be told from the rest by where they are. */
function pieces(g) {
  const key = new Map(), id = [], up = [];
  for (let i = 0; i < g.P.length; i += 3) { const k = `${Math.round(g.P[i] * 3e4)},${Math.round(g.P[i + 1] * 3e4)},${Math.round(g.P[i + 2] * 3e4)}`; let q = key.get(k); if (q === undefined) { key.set(k, (q = up.length)); up.push(q); } id.push(q); }
  const find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < id.length; i += 3) { const a = find(id[i]); up[find(id[i + 1])] = a; up[find(id[i + 2])] = a; }
  const out = new Map(); for (let t = 0; t < id.length / 3; t++) { const r = find(id[t * 3]), e = out.get(r) ?? out.set(r, { t: [], lo: [9, 9, 9], hi: [-9, -9, -9] }).get(r); e.t.push(t); for (let k = 0; k < 9; k++) { const x = g.P[t * 9 + k]; e.lo[k % 3] = Math.min(e.lo[k % 3], x); e.hi[k % 3] = Math.max(e.hi[k % 3], x); } }
  return [...out.values()];
}
async function image(t, size, q, kind, sat) {
  const im = sharp(Buffer.from(t.getImage())), m = await im.metadata(), w = Math.min(size, m.width);
  let p = im.resize(w, Math.round((w * m.height) / m.width)).removeAlpha(); if (sat !== undefined) p = p.modulate({ saturation: sat });
  return { bytes: await p.avif({ quality: q, effort: 5, chromaSubsampling: '4:4:4' }).toBuffer(), mean: (await p.clone().stats()).channels.map((c) => c.mean / 255) };
}
const qmul = (a, b2) => [a[3] * b2[0] + a[0] * b2[3] + a[1] * b2[2] - a[2] * b2[1], a[3] * b2[1] - a[0] * b2[2] + a[1] * b2[3] + a[2] * b2[0], a[3] * b2[2] + a[0] * b2[1] - a[1] * b2[0] + a[2] * b2[3], a[3] * b2[3] - a[0] * b2[0] - a[1] * b2[1] - a[2] * b2[2]], quat = (l) => l.reduce((q, [ax, d]) => qmul([ax === 'x' ? Math.sin((d * RAD) / 2) : 0, ax === 'y' ? Math.sin((d * RAD) / 2) : 0, ax === 'z' ? Math.sin((d * RAD) / 2) : 0, Math.cos((d * RAD) / 2)], q), [0, 0, 0, 1]);
/** Resting pose: lying on its side, or standing, its lowest point on the ground and its middle over the origin. Returns the size it then has. */
function settle(held, s) {
  const lo = [9, 9, 9], hi = [-9, -9, -9], v = []; held.setRotation(quat(s.rest ?? [['z', 90]])).setTranslation([0, 0, 0]);
  held.traverse((n) => { const W = n.getWorldMatrix(); for (const p of n.getMesh()?.listPrimitives() ?? []) { const P = p.getAttribute('POSITION'), I = p.getIndices(); for (let i = 0; i < I.getCount(); i++) { P.getElement(I.getScalar(i), v); for (let r = 0; r < 3; r++) { const x = W[r] * v[0] + W[4 + r] * v[1] + W[8 + r] * v[2] + W[12 + r]; lo[r] = Math.min(lo[r], x); hi[r] = Math.max(hi[r], x); } } } });
  held.setTranslation([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2]); return hi.map((x, i) => +(x - lo[i]).toFixed(3));
}
/** A finished item with the look, the resting pose and without the bits spec.mjs names. */
async function relook(id) {
  const s = ITEMS[id], doc = await io.read(path.join(from, id + '.glb')), root = doc.getRoot(), held = root.listNodes().find((n) => n.getName() === 'grip'), v = [];
  for (const m of root.listMaterials()) { const l = s.look?.(m.getName()); if (!l) continue; m.setRoughnessFactor(l.rough ?? m.getRoughnessFactor()).setMetallicFactor(l.metal ?? m.getMetallicFactor()); if (l.sat !== undefined) { const t = m.getBaseColorTexture(); t.setImage((await image(t, 4096, s.q ?? 50, 'color', l.sat)).bytes); } }
  if (s.bits) for (const p of held.listChildren().find((n) => n.getName() === 'body').getMesh().listPrimitives()) { const P = p.getAttribute('POSITION'), I = p.getIndices(), out = []; for (let t = 0; t < I.getCount(); t += 3) { const c = [0, 1, 2].map((k) => I.getScalar(t + k)); if (!c.every((i) => P.getElement(i, v).every((x, k) => x >= s.bits[0][k] && x <= s.bits[1][k]))) out.push(...c); } if (out.length < I.getCount()) I.setArray(new Uint16Array(out)); }
  doc.createExtension(EXTMeshoptCompression).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const size = settle(held, s), out = path.join(lib, 'items', id + '.glb'); await io.write(out, doc); console.log(id.padEnd(16), `${(fs.statSync(out).size / 1024).toFixed(0)} kB`, 'size', size.join(' x '));
  return { ...index[id], data: { ...index[id].data, size }, bytes: fs.statSync(out).size };
}

async function make(id) {
  const s = ITEMS[id], groups = (await Promise.all([].concat(s.file).map((f) => read(f, s)))).flat();
  if (!groups.length) throw new Error(id + ': nothing left of the model');
  if (s.align) align(groups);
  if (s.axis) straighten(groups, s.axis);
  for (const [a, d] of s.turn ?? []) for (const g of groups) apply(g, turn(a, d));
  let b = box(groups); const k = s.length ? s.length / (b.hi[2] - b.lo[2]) : s.height ? s.height / (b.hi[1] - b.lo[1]) : s.scale ?? 1; for (const g of groups) for (let i = 0; i < g.P.length; i++) g.P[i] *= k;
  b = box(groups); const o = s.gripAt ?? (s.grip ?? [0, 0, 0]).map((f, i) => (b.lo[i] + b.hi[i]) / 2 + f); for (const g of groups) for (let i = 0; i < g.P.length; i++) g.P[i] -= o[i % 3];
  b = box(groups);
  const size = b.hi.map((h, i) => +(h - b.lo[i]).toFixed(3)), total = groups.reduce((n, g) => n + g.P.length / 9, 0), f3 = (v) => v.map((x) => x.toFixed(3)).join(' ');
  if (probe) { console.log(`== ${id}  ${total} triangles  box ${f3(b.lo)} .. ${f3(b.hi)}  scale ${k.toFixed(5)}`); for (const g of groups) { console.log('  material', g.mat?.getName()); for (const p of pieces(g).filter((p) => p.t.length > 24).sort((x, y) => y.t.length - x.t.length).slice(0, 60)) console.log('   ', String(p.t.length).padStart(6), f3(p.lo), '..', f3(p.hi), s.part?.({ lo: p.lo, hi: p.hi, n: p.t.length }) ?? ''); } }
  const doc = new Document(), root = doc.createNode(id), held = doc.createNode('grip'), scene = doc.createScene(id).addChild(root), buf = doc.createBuffer(); root.addChild(held); void scene;
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER }); doc.createExtension(EXTTextureAVIF).setRequired(true);
  // Triangles by part and material.
  const parts = new Map(), cut = s.tris ? Math.min(1, s.tris / total) : 1;
  for (const g of groups) for (const p of pieces(g)) { const n = g.node || (s.part?.({ lo: p.lo, hi: p.hi, n: p.t.length }) ?? 'body'); if (n === 'drop' || (s.bits && [0, 1, 2].every((k) => p.lo[k] >= s.bits[0][k] && p.hi[k] <= s.bits[1][k])) || (p.t.length < (s.least ?? 0))) continue; const q = parts.get(n) ?? parts.set(n, new Map()).get(n), l = q.get(g) ?? q.set(g, []).get(g); for (const t of p.t) l.push(t); }
  const mats = new Map(); let tris = 0;
  for (const [name, by] of parts) {
    const pivot = s.pivot?.[name] ?? [0, 0, 0], node = doc.createNode(name).setTranslation(pivot).setRotation(quat(s.pose?.[name] ?? [])), mesh = doc.createMesh(name); held.addChild(node.setMesh(mesh));
    for (const [g, list] of by) {
      const P = new Float32Array(list.length * 9), N = new Float32Array(list.length * 9), U = new Float32Array(list.length * 6); list.forEach((t, i) => { for (let q = 0; q < 9; q++) { P[i * 9 + q] = g.P[t * 9 + q] - pivot[q % 3]; N[i * 9 + q] = g.N[t * 9 + q]; } for (let q = 0; q < 6; q++) U[i * 6 + q] = g.U[t * 6 + q]; });
      // Shared corners, then fewer triangles where the shape allows it.
      const seen = new Map(), idx = new Uint32Array(list.length * 3), pp = [], nn = [], uu = [];
      for (let i = 0; i < idx.length; i++) { const key = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], U[i * 2], U[i * 2 + 1]].map((x) => Math.round(x * 2e4)).join() + ',' + [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]].map((x) => Math.round(x * 6)).join(); let v = seen.get(key); if (v === undefined) { seen.set(key, (v = pp.length / 3)); pp.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nn.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); uu.push(U[i * 2], U[i * 2 + 1]); } idx[i] = v; }
      let ix = idx; const pos = new Float32Array(pp);
      if (cut < 0.98) { const at = new Float32Array((pp.length / 3) * 5); for (let v = 0; v < pp.length / 3; v++) at.set([nn[v * 3], nn[v * 3 + 1], nn[v * 3 + 2], uu[v * 2], uu[v * 2 + 1]], v * 5); [ix] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 5, [0.35, 0.35, 0.35, 1.2, 1.2], null, Math.max(36, Math.floor((idx.length / 3) * cut) * 3), 0.02, []); }
      const used = new Map(), P2 = [], N2 = [], U2 = [], I2 = new Uint16Array(ix.length); ix.forEach((v, i) => { let q = used.get(v); if (q === undefined) { used.set(v, (q = P2.length / 3)); P2.push(...[0, 1, 2].map((c) => Math.round(pos[v * 3 + c] * 32768) / 32768)); N2.push(nn[v * 3], nn[v * 3 + 1], nn[v * 3 + 2]); U2.push(uu[v * 2], uu[v * 2 + 1]); } I2[i] = q; });
      tris += ix.length / 3;
      let m = mats.get(g.mat);
      if (!m) {
        const a = g.mat, look = s.look?.(a?.getName() ?? '') ?? {}; m = doc.createMaterial(a?.getName() ?? 'plain').setBaseColorFactor(look.color ? [...look.color, 1] : [...(a?.getBaseColorFactor().slice(0, 3) ?? [0.5, 0.5, 0.5]), 1]).setRoughnessFactor(look.rough ?? a?.getRoughnessFactor() ?? 0.6).setMetallicFactor(look.metal ?? a?.getMetallicFactor() ?? 0); mats.set(a, m);
        const put = async (t, size, q, kind, set) => { if (!t) return; const r = await image(t, size, q, kind, kind === 'color' ? look.sat : undefined); set(doc.createTexture(`${a.getName()} ${kind}`).setImage(r.bytes).setMimeType('image/avif')); if (probe) console.log('   ', kind, (r.bytes.length / 1024).toFixed(0) + ' kB', r.mean.map((x) => x.toFixed(2)).join(' ')); };
        const [c, n, r] = s.maps ?? [1024, 512, 512];
        if (!look.plain && !draft) { await put(a?.getBaseColorTexture(), c, s.q ?? 50, 'color', (t) => m.setBaseColorTexture(t)); await put(a?.getNormalTexture(), n, 54, 'normal', (t) => m.setNormalTexture(t)); await put(a?.getMetallicRoughnessTexture(), r, 46, 'rough', (t) => m.setMetallicRoughnessTexture(t)); }
        if (look.glow) m.setEmissiveFactor(look.glow);
      }
      const A = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
      mesh.addPrimitive(doc.createPrimitive().setIndices(A('SCALAR', I2)).setAttribute('POSITION', A('VEC3', new Float32Array(P2))).setAttribute('NORMAL', A('VEC3', new Float32Array(N2))).setAttribute('TEXCOORD_0', A('VEC2', new Float32Array(U2))).setMaterial(m));
    }
  }
  for (const [n, at] of Object.entries(s.at ?? {})) held.addChild(doc.createNode(n).setTranslation(at.slice(0, 3)).setRotation(quat(at[3] ?? [])));
  const lying = settle(held, s);
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TEXCOORD_\d|WEIGHTS_\d)$/, quantizeNormal: 10, quantizeTexcoord: 12 }));
  const out = path.join(lib, 'items', id + '.glb'); await io.write(out, doc);
  console.log(id.padEnd(16), `${total} -> ${Math.round(tris)} triangles`, `${(fs.statSync(out).size / 1024).toFixed(0)} kB`, 'size', size.join(' x '), 'parts', [...parts.keys()].join(' '));
  return { kind: 'model', about: s.about, tags: s.tags, files: { model: `items/${id}.glb` }, data: { size: lying, solid: false, surface: s.surface ?? 'metal', hold: s.hold, ...(s.data ?? {}) }, bytes: fs.statSync(out).size, licence: s.licence, author: s.author, source: s.source };
}
const file = path.join(lib, 'index/items.json'), index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
for (const id of args.length ? args : Object.keys(ITEMS)) { if (!ITEMS[id]) { console.log('no spec for', id); continue; } try { index[id] = again ? await relook(id) : { ...await make(id), ...(index[id]?.needs ? { needs: index[id].needs } : {}) }; } catch (e) { console.log('FAILED', id, e.stack.split('\n').slice(0, 4).join('\n')); process.exitCode = 1; } }
fs.writeFileSync(file, JSON.stringify(index, null, 1));
