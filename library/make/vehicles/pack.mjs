// Turns converted vehicle models into the library's compact form and writes library/index/vehicles.json.
//
//   TOOLS=<folder with node_modules> node library/make/vehicles/pack.mjs <folder with raw .glb files> [id ...]
//
// TOOLS needs: npm install @gltf-transform/core @gltf-transform/extensions meshoptimizer sharp
// Input: GLB files whose nodes follow one convention (see cargen.py and convert_car.py here): metres, y up, nose towards -z, ground at y 0;
// nodes wheel_fl.., steering_wheel, lamp_*, glass*, gauges, needle_*, mirror_*, plate_front/rear, and empties at_* for eyes, lamps and mounts.
// Output per vehicle: one GLB with a handful of merged parts, and one atlas (colour, normal, roughness/metal) instead of a dozen textures.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
import { VEHICLES } from './list.mjs';
const need = async (m) => import(pathToFileURL(createRequire(path.join(process.env.TOOLS ?? process.cwd(), 'x.js')).resolve(m)));
const { NodeIO, Document, Accessor } = await need('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } = await need('@gltf-transform/extensions'), { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await need('meshoptimizer'), sharp = (await need('sharp')).default;
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const ROOT = path.resolve(import.meta.dirname, '../../..'), OUT = path.join(ROOT, 'library/vehicles'), RAW = process.argv[2], only = process.argv.slice(3);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), srgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055), round = (x, n = 4) => +x.toFixed(n);
const mul = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const dir = (m, p) => { const v = [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]], l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/** Every triangle of a file, flat, in vehicle space, with the name of its node and material. */
async function read(file) {
  const doc = await io.read(file), root = doc.getRoot(), tris = [], points = {}, info = {}, nodes = {};
  const visit = (n, under) => {
    const name = n.getName(), M = n.getWorldMatrix(), top = name && !/^(Mesh|Object)/.test(name) ? name : under;
    if (name.startsWith('at_')) points[name.slice(3)] = mul(M, [0, 0, 0]);
    nodes[name] ??= { matrix: M, extras: n.getExtras() };
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), C = p.getAttribute('COLOR_0'), I = p.getIndices(), n3 = I ? I.getCount() : P.getCount(), mat = p.getMaterial(), e = [];
      const flip = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]) < 0;
      for (let i = 0; i + 3 <= n3; i += 3) {
        const t = { node: top, mat, v: [] };
        for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { const j = I ? I.getScalar(i + k) : i + k; t.v.push({ p: mul(M, P.getElement(j, e)), n: N ? dir(M, N.getElement(j, e)) : null, t: T ? T.getElement(j, []).slice(0, 2) : [0, 0], c: C ? C.getElement(j, []).slice(0, 3) : null }); }
        const [a, b, c] = t.v.map((x) => x.p), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...g);
        if (l < 1e-9) continue;
        for (const x of t.v) x.n ??= g.map((q) => q / l);
        tris.push(t);
      }
    }
    n.listChildren().forEach((c) => visit(c, top));
  };
  for (const s of root.listScenes()) s.listChildren().forEach((n) => visit(n, ''));
  return { doc, tris, points, nodes, info };
}

/** Which of our parts a triangle belongs to. */
function partOf(t) {
  const n = t.node, m = t.mat?.getName() ?? '';
  if (/^needle|^needlehub|^gauges$/.test(n) || /^needle/.test(m)) return null; // drawn by the engine
  if (/^wheel_(fl|fr|rl|rr|f|r)$/.test(n)) return n;
  if (n === 'steering_wheel') return 'steering';
  if (/^plate/.test(n)) return null;
  if (/^mirror/.test(n) && m === 'mirror') return n;
  if (/^lamp_/.test(n) && !/^lamp_(pods|cabin)$/.test(n)) return n;
  if (/^glass/.test(m) || /^glass/.test(n)) return 'glass';
  if (/^(paint|paint2)$/.test(m)) return m === 'paint' ? 'paint' : 'shell';
  if (/^interior|^radio/.test(n) || /interior/i.test(m)) return 'cabin';
  return 'shell';
}

/** Puts pictures and flat colours into one square. Items: { key, w, h } in, { x, y } out. */
function shelves(items, size, gap) {
  let x = 0, y = 0, row = 0;
  for (const it of [...items].sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + it.w + gap > size) { x = 0; y += row + gap; row = 0; }
    if (y + it.h > size || it.w > size) return false;
    it.x = x; it.y = y; x += it.w + gap; row = Math.max(row, it.h);
  }
  return true;
}
const image = async (tex) => Buffer.from(tex.getImage());
/** Paints over what nobody shall see in a picture: a maker's name, a needle that does not move. `holes`: polygons in its pixels. All in there takes the colour of the ground around it; letters and ticks beside it do not count. */
async function wipe(tex, holes) {
  const { data, info } = await sharp(await image(tex)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { width: W, height: H, channels: C } = info, at = (x, y) => (y * W + x) * C, light = ([x, y]) => data[at(x, y)] + data[at(x, y) + 1] + data[at(x, y) + 2];
  for (const q of holes) {
    const within = (x, y) => q.reduce((on, [a, b], i) => { const [c, d] = q[(i + 1) % q.length]; return b > y !== d > y && x < a + ((y - b) / (d - b)) * (c - a) ? !on : on; }, false), hole = [], rim = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (within(x + 0.5, y + 0.5)) hole.push([x, y]); else if ([-2, 0, 2].some((i) => [-2, 0, 2].some((j) => within(x + i + 0.5, y + j + 0.5)))) rim.push([x, y]);
    const mid = rim.map(light).sort((a, b) => a - b)[rim.length >> 1], ground = rim.filter((p) => Math.abs(light(p) - mid) < 60);
    for (const [x, y] of hole) { const s = [0, 0, 0]; let n = 0; for (const [a, b] of ground) { const w = 1 / ((a - x) ** 2 + (b - y) ** 2); n += w; for (let k = 0; k < 3; k++) s[k] += w * data[at(a, b) + k]; } for (let k = 0; k < 3; k++) data[at(x, y) + k] = Math.round(s[k] / n); }
  }
  tex.setImage(await sharp(data, { raw: { width: W, height: H, channels: C } }).png().toBuffer()).setMimeType('image/png');
}

/** One atlas for a list of materials. Returns how to turn a material's uv into the atlas', and writes the pictures. */
async function atlas(tris, size, file, weight, extra) {
  const uses = new Map();
  for (const t of tris) {
    const m = t.mat, tex = m?.getBaseColorTexture() ?? null, c = m ? m.getBaseColorFactor() : [0.5, 0.5, 0.5, 1], vc = t.v[0].c && !tex ? t.v[0].c : null, col = vc ? vc.map((x, i) => x * c[i]) : c;
    const key = tex ? m.getName() : `#${col.slice(0, 3).map((x) => Math.round(srgb(clamp(x, 0, 1)) * 63)).join(',')}|${round(m?.getRoughnessFactor() ?? 0.8, 1)}|${round(m?.getMetallicFactor() ?? 0, 1)}`;
    let u = uses.get(key);
    if (!u) uses.set(key, (u = { key, m, tex, col: col.slice(0, 3), lo: [9, 9], hi: [-9, -9], n: 0, area: 0 }));
    t.use = u; u.n++;
    if (tex) {
      // Repeating uv: bring each triangle back into the first tile if it fits there.
      const lo = [0, 1].map((k) => Math.floor(Math.min(...t.v.map((v) => v.t[k])) + 1e-4)); for (const v of t.v) { v.t = [clamp(v.t[0] - lo[0], 0, 1), clamp(v.t[1] - lo[1], 0, 1)]; for (const k of [0, 1]) { u.lo[k] = Math.min(u.lo[k], v.t[k]); u.hi[k] = Math.max(u.hi[k], v.t[k]); } }
    }
  }
  const list = [...uses.values()].concat(extra ?? []), gap = 6;
  let scale = 1.6;
  for (;; scale *= 0.94) {
    for (const u of list) {
      if (!u.tex) { u.w = u.h = 14; continue; }
      const [W, H] = u.tex.getSize(), w = (u.hi[0] - u.lo[0]) * W, h = (u.hi[1] - u.lo[1]) * H, k = scale * weight(u.key);
      u.w = Math.max(8, Math.round(Math.min(w, w * k))); u.h = Math.max(8, Math.round(Math.min(h, h * k)));
    }
    if (shelves(list, size, gap)) break;
  }
  const layer = async (get, flat, blank) => {
    const parts = [];
    for (const u of list) {
      const src = u.tex ? await get(u) : null; let b;
      if (src) {
        const rgb = await sharp(src.data).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }), md = rgb.info, im = sharp(rgb.data, { raw: { width: md.width, height: md.height, channels: md.channels } }) /* some pictures are grey: always three channels */, l = clamp(Math.floor(u.lo[0] * md.width), 0, md.width - 1), t = clamp(Math.floor(u.lo[1] * md.height), 0, md.height - 1), w = clamp(Math.ceil((u.hi[0] - u.lo[0]) * md.width), 1, md.width - l), h = clamp(Math.ceil((u.hi[1] - u.lo[1]) * md.height), 1, md.height - t);
        let q = im.extract({ left: l, top: t, width: w, height: h }).resize(u.w, u.h, { fit: 'fill', kernel: 'lanczos3' }); if (src.linear) q = q.linear(src.linear[0], src.linear[1]);
        b = await q.extend({ top: Math.min(3, u.y), left: Math.min(3, u.x), right: 3, bottom: 3, extendWith: 'copy' }).png().toBuffer();
      } else { const f = flat(u); b = await sharp({ create: { width: u.w + 3 + Math.min(3, u.x), height: u.h + 3 + Math.min(3, u.y), channels: 3, background: { r: f[0], g: f[1], b: f[2] } } }).png().toBuffer(); }
      parts.push({ input: b, left: u.x - Math.min(3, u.x), top: u.y - Math.min(3, u.y) });
    }
    return sharp({ create: { width: size + 8, height: size + 8, channels: 3, background: blank } }).composite(parts).png().toBuffer().then((x) => sharp(x).extract({ left: 0, top: 0, width: size, height: size }));
  };
  const byte = (x) => Math.round(clamp(x, 0, 1) * 255);
  const color = await layer(async (u) => ({ data: await image(u.tex), linear: ((c) => [c.map((x) => srgb(clamp(x, 0, 1))), [0, 0, 0]])(u.m.getBaseColorFactor().slice(0, 3)) }), (u) => u.col.map((x) => byte(srgb(clamp(x, 0, 1)))), { r: 30, g: 30, b: 30 });
  const hasMr = list.some((u) => u.tex), files = { color: file + '.avif' };
  await color.avif({ quality: 56, effort: 7, chromaSubsampling: '4:2:0' }).toFile(path.join(OUT, files.color));
  const orm = await layer(async (u) => { const t = u.m.getMetallicRoughnessTexture(), r = u.m.getRoughnessFactor(), k = u.m.getMetallicFactor(); if (!t) return { data: await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 255, g: byte(Math.max(r, 0.16)), b: byte(k > 0.6 ? 1 : 0) } } }).png().toBuffer() }; return { data: await image(t), linear: [[0, r, k], [255, 0, 0]] }; }, (u) => [255, byte(u.m?.getRoughnessFactor() ?? 0.8), byte(u.m?.getMetallicFactor() ?? 0)], { r: 255, g: 200, b: 0 });
  files.orm = file + '.orm.avif'; await orm.resize(size >> 1, size >> 1).avif({ quality: 45, effort: 7 }).toFile(path.join(OUT, files.orm));
  if (hasMr && list.some((u) => u.tex && u.m.getNormalTexture())) { const nor = await layer(async (u) => { const t = u.m.getNormalTexture(); return t ? { data: await image(t) } : { data: await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 128, g: 128, b: 255 } } }).png().toBuffer() }; }, () => [128, 128, 255], { r: 128, g: 128, b: 255 }); files.normal = file + '.n.avif'; await nor.resize(size * 0.75, size * 0.75).avif({ quality: 48, effort: 7, chromaSubsampling: '4:4:4' }).toFile(path.join(OUT, files.normal)); }
  const place = (t) => { const u = t.use; for (const v of t.v) v.a = u.tex ? [(u.x + ((v.t[0] - u.lo[0]) / Math.max(1e-6, u.hi[0] - u.lo[0])) * u.w) / size, (u.y + ((v.t[1] - u.lo[1]) / Math.max(1e-6, u.hi[1] - u.lo[1])) * u.h) / size] : [(u.x + u.w / 2) / size, (u.y + u.h / 2) / size]; };
  tris.forEach(place);
  return { files, uses, list, size, swatch: (key) => { const u = uses.get(key); return u && [(u.x + u.w / 2) / size, (u.y + u.h / 2) / size]; } };
}

/** Welded, indexed, quantised geometry of some triangles. */
function geometry(doc, buffer, name, tris, origin = [0, 0, 0], uv = 'a') {
  const seen = new Map(), P = [], N = [], T = [], I = [];
  for (const t of tris) for (const v of t.v) {
    const p = v.p.map((x, i) => x - origin[i]), q = v[uv] ?? [0, 0], k = [...p.map((x) => Math.round(x * 5000)), ...v.n.map((x) => Math.round(x * 60)), ...q.map((x) => Math.round(x * 8192))].join();
    let i = seen.get(k);
    if (i === undefined) { seen.set(k, (i = P.length / 3)); P.push(...p); N.push(...v.n); T.push(...q); }
    I.push(i);
  }
  const idx = new Uint32Array(I), [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true), re = (a, n) => { const o = new Float32Array(unique * n); for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < n; k++) o[remap[i] * n + k] = a[i * n + k]; return o; };
  const p = re(P, 3), n = re(N, 3), t = re(T, 2), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  const span = Math.max(...hi.map((x, i) => x - lo[i]), 1e-3), mid = lo.map((x, i) => (x + hi[i]) / 2), qp = new Int16Array(unique * 4), qn = new Int8Array(unique * 4), qt = new Uint16Array(unique * 2);
  for (let i = 0; i < unique; i++) { for (let k = 0; k < 3; k++) { qp[i * 4 + k] = Math.round(((p[i * 3 + k] - mid[k]) / span) * 2 * 16383); qn[i * 4 + k] = Math.round(clamp(n[i * 3 + k], -1, 1) * 127); } for (let k = 0; k < 2; k++) qt[i * 2 + k] = Math.round(clamp(t[i * 2 + k], 0, 1) * 65535); }
  const acc = (arr, type, norm) => doc.createAccessor().setArray(arr).setType(type).setNormalized(norm).setBuffer(buffer), strip = (a, n) => { const o = new a.constructor((a.length / 4) * n); for (let i = 0; i < a.length / 4; i++) for (let k = 0; k < n; k++) o[i * n + k] = a[i * 4 + k]; return o; };
  const prim = doc.createPrimitive().setAttribute('POSITION', acc(strip(qp, 3), 'VEC3', true)).setAttribute('NORMAL', acc(strip(qn, 3), 'VEC3', true)).setAttribute('TEXCOORD_0', acc(qt, 'VEC2', true)).setIndices(doc.createAccessor().setArray(unique < 65536 ? new Uint16Array(idx) : idx).setType('SCALAR').setBuffer(buffer));
  const s = (span / 2) * (32767 / 16383);
  return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setTranslation(mid.map((x, i) => x + origin[i])).setScale([s, s, s]);
}
const box = (tris) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of tris) for (const v of t.v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v.p[k]); hi[k] = Math.max(hi[k], v.p[k]); } return { lo, hi, mid: lo.map((x, i) => (x + hi[i]) / 2), size: hi.map((x, i) => x - lo[i]) }; };
/** Mirrors a car, so that the wheel is on the other side. Letters stay readable because their pictures are mirrored back. */
function mirror(r) {
  const swap = (n) => n.replace(/_(fl|fr|rl|rr)$/, (m) => ({ _fl: '_fr', _fr: '_fl', _rl: '_rr', _rr: '_rl' })[m]).replace(/_l$/, '_R#').replace(/_r$/, '_l').replace(/_R#$/, '_r');
  for (const t of r.tris) { for (const v of t.v) { v.p[0] *= -1; v.n[0] *= -1; } t.v = [t.v[0], t.v[2], t.v[1]]; t.node = swap(t.node); }
  const p = {}; for (const k in r.points) p[swap(k).replace(/_f([lr])$/, (m) => m)] = [-r.points[k][0], r.points[k][1], r.points[k][2]]; r.points = p;
  for (const k in r.nodes) { const m = r.nodes[k].matrix; r.nodes[k].mirrored = true; m[12] *= -1; }
}

async function make(id, spec) {
  const r = spec.shape ? spec.shape() : await read(path.join(RAW, spec.from + '.glb')), far = spec.shape ? spec.shape(true) : fs.existsSync(path.join(RAW, spec.from + '_lod.glb')) ? await read(path.join(RAW, spec.from + '_lod.glb')) : null;
  if (spec.mirror) { mirror(r); if (far) mirror(far); }
  spec.build?.(r, far); for (const [m, holes] of Object.entries(spec.wipes ?? {})) for (const f of [r, far]) { const tex = f?.doc.getRoot().listMaterials().find((x) => x.getName() === m)?.getBaseColorTexture(); if (tex) await wipe(tex, holes); }
  const groups = {}; for (const t of r.tris) { const p = partOf(t); if (p) (groups[p] ??= []).push(t); else if (/^gauges$/.test(t.node)) (groups.$gauges ??= []).push(t); else if (/^plate/.test(t.node)) (groups['$' + t.node] ??= []).push(t); }
  const farOf = (t) => { const n = t.node, m = t.mat?.getName() ?? ''; return /^glass/.test(m) ? 'far_glass' : /^lamp_/.test(n) ? null : m === 'paint' ? 'far_paint' : 'far_shell'; }, fg = {}; for (const t of far?.tris ?? []) { const p = farOf(t); if (p) (fg[p] ??= []).push(t); }
  // Lamp glass keeps its own small picture inside the outside's atlas.
  const wheels = Object.keys(groups).filter((k) => /^wheel/.test(k)), lamps = Object.keys(groups).filter((k) => /^lamp_/.test(k)), outside = [...(groups.shell ?? []), ...wheels.flatMap((k) => groups[k]), ...lamps.flatMap((k) => groups[k])], inside = [...(groups.cabin ?? []), ...(groups.steering ?? [])];
  const paintTex = groups.paint?.find((t) => t.mat.getBaseColorTexture())?.mat.getBaseColorTexture(), dark = { node: '', mat: null, v: [] };
  const all = [...outside, ...(fg.far_shell ?? [])];
  const A = await atlas(all, spec.atlas ?? 1024, id, (k) => (/wheel|tier|tire|rim/i.test(k) ? 0.62 : /plate/i.test(k) ? 0.2 : /interior/i.test(k) ? 0.2 : 1));
  const B = inside.length ? await atlas(inside, spec.cabin ?? 1024, id + '.in', () => 1) : null;
  const files = { model: `vehicles/${id}.glb`, color: `vehicles/${A.files.color}`, orm: `vehicles/${A.files.orm}` }; if (A.files.normal) files.normal = `vehicles/${A.files.normal}`;
  if (B) { files.inColor = `vehicles/${B.files.color}`; files.inOrm = `vehicles/${B.files.orm}`; if (B.files.normal) files.inNormal = `vehicles/${B.files.normal}`; }
  if (paintTex) { files.paint = `vehicles/${id}.paint.avif`; await sharp(await image(paintTex)).removeAlpha().resize(spec.livery ?? 1024, spec.livery ?? 1024, { fit: 'inside', withoutEnlargement: true }).avif({ quality: 58, effort: 7 }).toFile(path.join(OUT, `${id}.paint.avif`)); for (const t of [...groups.paint, ...(fg.far_paint ?? [])]) for (const v of t.v) v.a = v.t; }
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(); doc.createExtension(KHRMeshQuantization).setRequired(true);
  const put = (name, tris, origin, uv) => { if (tris?.length) { scene.addChild(geometry(doc, buffer, name, tris, origin, uv)); } }, data = { points: {}, wheels: {} };
  for (const k of ['paint', 'shell', 'cabin', 'glass', ...lamps, 'mirror_in', 'mirror_l', 'mirror_r']) put(k, groups[k]);
  for (const k of ['far_paint', 'far_shell', 'far_glass']) put(k, fg[k]);
  for (const k of wheels) { const b = box(groups[k]); data.wheels[k.slice(6)] = [...b.mid.map((x) => round(x)), round(b.size[1] / 2), round(b.size[0])]; }
  // One wheel for both sides (turned round), another for the back when it is wider.
  const wl = wheels.includes('wheel_fl') ? 'wheel_fl' : wheels.find((k) => /_f$/.test(k)), rl = wheels.includes('wheel_rl') ? 'wheel_rl' : wheels.find((k) => /_r$/.test(k)); if (wl) put('wheel', groups[wl], box(groups[wl]).mid); if (rl && (Math.abs(data.wheels[rl.slice(6)][4] - data.wheels[wl.slice(6)][4]) > 0.02 || groups[rl].length !== groups[wl].length)) put('wheel_rear', groups[rl], box(groups[rl]).mid);
  if (groups.steering) { const m = r.nodes.steering_wheel.matrix, inv = r.nodes.steering_wheel, o = [m[12], m[13], m[14]], ax = dir(m, [0, 0, 1]); if (inv.mirrored) ax[0] *= -1; put('steering', groups.steering, o); data.steering = { at: o.map((x) => round(x)), axis: ax.map((x) => round(x)), radius: round(Math.max(...groups.steering.flatMap((t) => t.v.map((v) => { const d = v.p.map((x, i) => x - o[i]), a = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]; return Math.hypot(d[0] - ax[0] * a, d[1] - ax[1] * a, d[2] - ax[2] * a); })))) }; }
  for (const k in r.points) data.points[k] = r.points[k].map((x) => round(x, 3));
  const quad = (tris) => { // centre, right, up and half sizes of a flat panel, from its corners and picture
    const vs = tris.flatMap((t) => t.v), n = vs.reduce((s, v) => s.map((x, i) => x + v.n[i]), [0, 0, 0]), l = Math.hypot(...n); n.forEach((_, i) => (n[i] /= l)); let up = Math.abs(n[1]) > 0.9 ? [0, 0, n[1] > 0 ? -1 : 1] : [0, 1, 0]; const d = up[0] * n[0] + up[1] * n[1] + up[2] * n[2]; up = up.map((x, i) => x - n[i] * d); const ul = Math.hypot(...up); up = up.map((x) => x / ul); const ri = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], u = vs.map((v) => dot(v.p, ri)), w = vs.map((v) => dot(v.p, up)), z = vs.map((v) => dot(v.p, n)), m = (a) => (Math.min(...a) + Math.max(...a)) / 2, c = [m(u), m(w), Math.max(...z)];
    return { at: ri.map((x, i) => round(x * c[0] + up[i] * c[1] + n[i] * c[2])), n: n.map((x) => round(x)), up: up.map((x) => round(x)), w: round(Math.max(...u) - Math.min(...u)), h: round(Math.max(...w) - Math.min(...w)) };
  };
  if (groups.$gauges) data.gauges = quad(groups.$gauges);
  const dials = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'tex/gauges.json'), 'utf8')); for (const k in r.nodes) if (/^needle_/.test(k) && r.nodes[k].extras.a0 !== undefined) {
    const e = r.nodes[k].extras, pv = r.nodes['pivot_' + k.slice(7)] ?? r.nodes[k], m = pv.matrix, side = pv.mirrored ? -1 : 1, z = dir(m, [0, 0, 1]), y = dir(m, [0, 1, 0]); z[0] *= side; y[0] *= side; const like = Object.entries(dials).filter(([, g]) => g[k.slice(7)] && Math.abs((g[k.slice(7)].a0 * Math.PI) / 180 - e.a0) < 0.02 && g[k.slice(7)].v1 === e.v1)[0];
    (data.needles ??= {})[k.slice(7)] = { at: [m[12], m[13], m[14]].map((x) => round(x)), n: z.map((x) => round(x)), up: y.map((x) => round(x)), a0: round(e.a0), a1: round(e.a1), v0: e.v0, v1: e.v1, unit: e.unit, r: round(like?.[1][k.slice(7)].r ?? 0.4, 3) }; } for (const k of ['front', 'rear']) if (groups['$plate_' + k]) { const all = groups['$plate_' + k], out = all.filter((t) => t.v[0].n[2] * (k === 'front' ? -1 : 1) > 0.5); (data.plates ??= {})[k] = quad(out.length ? out : all); } /* some are thin boxes: only the side one can read */
  for (const k of lamps) { const vs = groups[k], b = box(vs), left = vs.filter((t) => t.v[0].p[0] < 0), right = vs.filter((t) => t.v[0].p[0] >= 0); (data.lamps ??= {})[k.slice(5)] = [left, right].filter((x) => x.length).map((x) => { const q = box(x); return [...q.mid, ...q.size].map((y) => round(y, 3)); }); void b; }
  const solid = box([...(groups.paint ?? []), ...(groups.shell ?? [])]), pb = box(groups.paint ?? groups.shell); data.size = solid.size.map((x) => round(x, 3)); data.body = { lo: pb.lo.map((x) => round(x, 3)), hi: pb.hi.map((x) => round(x, 3)) };
  // Outline seen from above and roof height along the car, for collisions: width and height in ten slices from nose to tail.
  const zs = solid.lo[2], ze = solid.hi[2], n = 10, half = Array(n).fill(0), top = Array(n).fill(0); for (const t of spec.whole ? [...groups.paint, ...groups.shell] /* a roof on posts is not painted, but in the way */ : groups.paint ?? groups.shell) for (const v of t.v) { const i = clamp(Math.floor(((v.p[2] - zs) / (ze - zs)) * n), 0, n - 1); half[i] = Math.max(half[i], Math.abs(v.p[0])); top[i] = Math.max(top[i], v.p[1]); } data.outline = { from: round(zs, 3), to: round(ze, 3), half: half.map((x) => round(x, 2)), top: top.map((x) => round(x, 2)) };
  if (!paintTex && groups.paint) data.paint = '#' + groups.paint[0].mat.getBaseColorFactor().slice(0, 3).map((x) => Math.round(srgb(clamp(x, 0, 1)) * 255).toString(16).padStart(2, '0')).join('');
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(path.join(ROOT, 'library', files.model), doc);
  const tris = Object.fromEntries(Object.entries({ ...groups, ...fg }).map(([k, v]) => [k, v.length])), bytes = Object.values(files).reduce((s, f) => s + fs.statSync(path.join(ROOT, 'library', f)).size, 0);
  console.log(id.padEnd(16), Object.entries(files).map(([k, f]) => `${k} ${(fs.statSync(path.join(ROOT, 'library', f)).size / 1024) | 0}`).join('  '), '=', (bytes / 1024) | 0, 'kB', JSON.stringify(tris));
  return { files, data, bytes, doc: r.doc };
}

const indexFile = path.join(ROOT, 'library/index/vehicles.json'), index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {};
for (const [id, spec] of Object.entries(VEHICLES)) {
  if (process.env.MERGE || (only.length && !only.includes(id))) continue;
  const made = spec.like ? null : await make(id, spec), own = spec.like ? VEHICLES[spec.like] : spec;
  const item = { kind: spec.kind ?? 'vehicle', about: spec.about, tags: spec.tags, files: made?.files ?? {}, ...(spec.like ? { needs: [spec.like] } : {}), data: { ...(made?.data ?? {}), ...(spec.like ? { like: spec.like } : {}), ...spec.data }, bytes: made?.bytes ?? 0, licence: own.licence, author: own.author, source: own.source };
  if (process.env.PART) fs.writeFileSync(path.join(process.env.PART, id + '.json'), JSON.stringify(item)); else index[id] = item;
}
if (process.env.PART) process.exit(0); // several at once: each writes its own part, `MERGE=<folder>` without ids puts them together
if (process.env.MERGE) for (const f of fs.readdirSync(process.env.MERGE)) index[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(process.env.MERGE, f), 'utf8'));
const order = Object.keys(VEHICLES), sorted = Object.fromEntries([...order, ...Object.keys(index).filter((k) => /^(sleeve|crew)$/.test(index[k].kind)).sort()].filter((k) => index[k]).map((k) => [k, index[k]]));
/** Whose sleeves the player sees at the wheel, and who sits there when others drive: first the one these sleeves belong to, for the player is seen from outside as well. */
const arms = (k) => VEHICLES[k].arms ?? (/^police/.test(k) ? 'arms_police' : /_army$/.test(k) ? 'arms_soldier' : /touring|stock/.test(k) || (/_jp$/.test(k) && sorted[k].data.colors === 'jp_sport') ? 'arms_jacket' : /pickup|truck|van|bus|wagon|fire|ambulance/.test(k) ? 'arms_denim' : /taxi_us|compact|hatch/.test(k) ? 'arms_hoodie' : 'arms_suit');
const crew = (k) => (/^police/.test(k) ? ['driver_police'] : /jeep_army/.test(k) ? ['driver_soldier'] : /carrier/.test(k) ? [] : /touring|stock/.test(k) ? ['driver_racer'] : k === 'motorcycle' ? ['rider_helmet'] : [arms(k).replace('arms', 'driver'), ...(/pickup|truck|van|bus|taxi|fire|ambulance/.test(k) ? ['driver_cap'] : ['driver_woman', 'driver_man'])]);
for (const k of order) if (sorted[k] && VEHICLES[k].like) sorted[k].data.size = sorted[VEHICLES[k].like].data.size;
/** What one hears of it, besides the engine. */
const heard = (k) => ['tire_squeal', 'tire_skid', 'tire_gravel', sorted[k].data.horn ?? (sorted[k].data.drive.mass > 3000 ? 'truck_horn' : 'car_horn'), 'car_crash', 'car_scrape', 'glass_break', ...(sorted[k].data.drive.electric ? [] : ['car_start']), ...(/touring|stock/.test(k) ? ['tire_blowout'] : []), ...(sorted[k].data.beacons === 'jp' ? ['siren_hilo'] : sorted[k].data.beacons ? ['siren_wail', 'siren_yelp'] : [])];
for (const k of order) if (sorted[k] && !VEHICLES[k].like) sorted[k].needs = [...[...(sorted[k].data.steering ? [arms(k)] : []), ...crew(k)].filter((n) => sorted[n]), ...heard(k)];
fs.writeFileSync(indexFile, JSON.stringify(sorted, null, 1) + '\n');
console.log(`${Object.keys(sorted).length} vehicles, ${(Object.values(sorted).reduce((s, v) => s + v.bytes, 0) / 1e6).toFixed(1)} MB`);
