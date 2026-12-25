// Raw avatar dumps (extract_avatar.py) -> library/people/<id>.glb and the entries of library/index/people.json.
//   cd ~/people-work && node <repo>/library/make/people/build_people.mjs RAWDIR TEXTURE_ROOT[,TEXTURE_ROOT] [--only id,id] [--jobs 6] [--debug DIR]
// Works from the avatars listed in cast.json. Geometry is quantised and meshopt-compressed, pictures are AVIF.
import fs from 'node:fs'; import path from 'node:path'; import { fork } from 'node:child_process';
import { need } from './lib/need.mjs'; import { readTGA } from './lib/tga.mjs'; import { bakeAO, makeBVH } from './lib/bake.mjs';
import { camouflage, garments, raster, smooth, texelMap, blank } from './lib/paint.mjs'; import { RECIPES } from './lib/recipes.mjs';
const { default: sharp } = await need('sharp'), { Document, NodeIO } = await need('@gltf-transform/core'), { KHRMeshQuantization, EXTMeshoptCompression, EXTTextureAVIF } = await need('@gltf-transform/extensions'), { MeshoptEncoder, MeshoptSimplifier } = await need('meshoptimizer');
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const HERE = import.meta.dirname, LIB = path.resolve(HERE, '../..'), CAST = JSON.parse(fs.readFileSync(path.join(HERE, 'cast.json'), 'utf8'));
const [RAW, ROOTS, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; };
const roots = (ROOTS ?? '').split(','), OUT = opt('out', path.join(LIB, 'people')), DEBUG = opt('debug', null), Q = +opt('q', 52); let S = 2; // positions are stored as p / S in normalised int16
sharp.concurrency(3); fs.mkdirSync(OUT, { recursive: true });
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const qrotInv = (q, v) => { const [x, y, z, w] = [-q[0], -q[1], -q[2], q[3]], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
/** Inverse of T(p) R(q), times scale s. */
const inverseBind = (p, q, s) => { const [x, y, z, w] = q, r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], t = [0, 1, 2].map((i) => -(r[i * 3] * p[0] + r[i * 3 + 1] * p[1] + r[i * 3 + 2] * p[2])); return [r[0] * s, r[3] * s, r[6] * s, 0, r[1] * s, r[4] * s, r[7] * s, 0, r[2] * s, r[5] * s, r[8] * s, 0, ...t, 1]; };
const where = (avatar, file) => { const b = path.basename(file), kind = ['Adults', 'Professions', 'Children']; for (const r of roots) for (const k of kind) { const f = path.join(r, 'Assets/Avatars', k, avatar, 'Textures', b); if (fs.existsSync(f)) return f; } throw new Error(`texture ${b} of ${avatar} not found under ${ROOTS}`); };
const resize = async (t, w, h, ch) => { let s = sharp(t.data, { raw: { width: t.w, height: t.h, channels: 4 } }); if (ch === 3) s = s.removeAlpha(); return s.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer(); };
const islands = (I, nv) => { const p = new Int32Array(nv).map((_, i) => i), f = (x) => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; }; for (let t = 0; t < I.length; t += 3) { const a = f(I[t]); p[f(I[t + 1])] = a; p[f(I[t + 2])] = a; } return f; };
const JOINTS = JSON.parse(fs.readFileSync(path.join(HERE, 'joints.json'), 'utf8')); // name -> parent, in the engine's order
const NAMES = Object.keys(JOINTS);

function load(avatar) {
  const j = JSON.parse(fs.readFileSync(`${RAW}/${avatar}.json`)), b = fs.readFileSync(`${RAW}/${avatar}.bin`), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), F = (o, n) => new Float32Array(ab, o, n).slice(), have = Object.fromEntries(j.joints.map((x, i) => [x.name, i]));
  // A few avatars lack joints of the face: put them where their parent is.
  const joints = NAMES.map((n) => (n in have ? j.joints[have[n]] : { ...j.joints[have[JOINTS[n]]], name: n, parent: JOINTS[n] })), to = j.joints.map((x) => NAMES.indexOf(x.name));
  const prims = j.prims.map((p) => ({ material: p.material, images: p.images, nv: p.nv, P: F(p.pos, p.nv * 3), N: F(p.nrm, p.nv * 3), U: F(p.uv, p.nv * 2), J: new Uint8Array(ab, p.joints, p.nv * 4).slice().map((x) => to[x]), W: F(p.weights, p.nv * 4), I: Uint32Array.from(new Uint32Array(ab, p.idx, p.ni)), T: Object.fromEntries(Object.entries(p.targets).map(([k, o]) => [k, F(o, p.nv * 3)])) }));
  return { avatar, joints, height: j.height, hip: j.hipHeight, prims };
}
const kindOf = (m) => (/_head$/.test(m) ? 'head' : /_body$/.test(m) ? 'body' : /glass/.test(m) ? 'glasses' : /opacity/.test(m) ? 'hair' : 'gear');

/** Khaki, sand and beige cloth has the colour of skin: `bare` in the cast says where skin may show besides hands and neck: f forearms, u upper arms, l legs, t trunk. */
const mayBeBare = (c, tm, i) => { const j = tm.joint[i], b = c.bare ?? '', y = tm.pos[i * 3 + 1] / (c.child ? 0.79 : 1), x = Math.abs(tm.pos[i * 3]); if (j < 0) return false; const n = NAMES[j]; return /Hand|Thumb|Index|Middle|Ring|Little|neck|head|jaw/.test(n) || (/LowerArm/.test(n) ? b.includes('f') : /UpperArm|Shoulder/.test(n) ? b.includes('u') || (y > 1.36 && x < 0.13) : /Leg|Foot|Toes/.test(n) ? b.includes('l') || (b.includes('k') && y < 0.52) : b.includes('t') || (!b.includes('x') && y > (c.sex === 'f' || /Female/.test(c.from) ? 1.16 : 1.31) && x < 0.13)); };
async function build(id) {
  const t0 = Date.now(), c = CAST[id], a = load(c.from); for (const p of a.prims) p.kind = kindOf(p.material);
  if (c.drop) a.prims = a.prims.filter((p) => !new RegExp(c.drop).test(p.material));
  await RECIPES[c.recipe]?.shape?.(a, c, NAMES); S = a.height > 1.95 ? 3 : 2;
  // How open every vertex is to the sky.
  { const solid = (p) => p.kind !== 'hair' && p.kind !== 'glasses'; let nv = 0, ni = 0; for (const p of a.prims) { nv += p.nv; if (solid(p)) ni += p.I.length; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), I = new Uint32Array(ni); let v = 0, q = 0; for (const p of a.prims) { P.set(p.P, v * 3); N.set(p.N, v * 3); if (solid(p)) { for (let i = 0; i < p.I.length; i++) I[q + i] = p.I[i] + v; q += p.I.length; } p.v0 = v; v += p.nv; } const ao = bakeAO(P, N, makeBVH(P, I)); for (const p of a.prims) p.ao = ao.slice(p.v0, p.v0 + p.nv); }
  const of = (k) => a.prims.filter((p) => p.kind === k), jn = NAMES, head = of('head')[0], body = of('body')[0];
  const doc = new Document(), buf = doc.createBuffer(); doc.createExtension(KHRMeshQuantization).setRequired(true); doc.createExtension(EXTTextureAVIF).setRequired(true); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const root = doc.createNode(id), scene = doc.createScene(id).addChild(root); doc.getRoot().setDefaultScene(scene);
  // ---- skeleton
  const nodes = a.joints.map((x) => doc.createNode(x.name)), skin = doc.createSkin('skin'), ibm = [];
  a.joints.forEach((x, i) => { const p = x.parent ? a.joints[NAMES.indexOf(x.parent)] : null; (p ? nodes[NAMES.indexOf(x.parent)] : root).addChild(nodes[i]); nodes[i].setTranslation((p ? qrotInv(p.N, x.pos.map((v, k) => v - p.pos[k])) : x.pos).map((v) => +v.toFixed(5))); skin.addJoint(nodes[i]); ibm.push(...inverseBind(x.pos, x.N, S)); });
  skin.setInverseBindMatrices(doc.createAccessor('ibm', buf).setType('MAT4').setArray(new Float32Array(ibm))).setSkeleton(nodes[0]);
  // ---- skin colour of this person: median texel at cheeks and brow
  const texOf = (p, k) => p.tex ? p.tex[k] ?? null : (p.images[k] ? readTGA(where(c.from, p.images[k])) : null), hc = texOf(head, 'color'), at = (t, u, v) => { const x = clamp(Math.floor(u * t.w), 0, t.w - 1), y = clamp(Math.floor(v * t.h), 0, t.h - 1), o = (y * t.w + x) * 4; return [t.data[o], t.data[o + 1], t.data[o + 2]]; }, ref = [[], [], []];
  for (let i = 0; i < head.nv; i++) { let w = 0; for (let k = 0; k < 4; k++) if (/Cheek|BrowInner|browMiddle|nose/.test(jn[head.J[i * 4 + k]])) w += head.W[i * 4 + k]; if (w > 0.25) { const q = at(hc, head.U[i * 2], head.U[i * 2 + 1]); for (let k = 0; k < 3; k++) ref[k].push(q[k]); } }
  const sk = ref.map((x) => (x.length ? med(x) : 150)), lr0 = Math.log((sk[0] + 8) / (sk[1] + 8)), lb0 = Math.log((sk[2] + 8) / (sk[1] + 8)), Y0 = sk[0] * 0.3 + sk[1] * 0.59 + sk[2] * 0.11;
  const like = (r, g, b) => { const lr = Math.log((r + 8) / (g + 8)) - lr0, lb = Math.log((b + 8) / (g + 8)) - lb0, ly = Math.log((r * 0.3 + g * 0.59 + b * 0.11 + 4) / (Y0 + 4)); return Math.exp(-((lr * lr) / 0.05 + (lb * lb) / 0.09) / 2) * smooth(-1.6, -0.75, ly) * (1 - smooth(0.75, 1.1, ly)); };
  // The photographs are more orange than skin on tape: pulled towards the skin patches of a colour chart.
  const tl = clamp((Y0 - 75) / 80), kr = Math.pow(lerp(1.4, 1.29, tl) / (sk[0] / sk[1]), 0.85), kb = Math.pow(sk[1] / sk[2] / lerp(1.2, 1.15, tl), 0.85), yk = Y0 / (sk[0] * kr * 0.3 + sk[1] * 0.59 + sk[2] * kb * 0.11), gain = [kr * yk, yk, kb * yk].map((v) => v * (c.skinLight ?? 1));
  const isHand = (i, p) => /Hand|Thumb|Index|Middle|Ring|Little/.test(jn[p.J[i * 4]]);
  let dye = null;
  async function maps(p, k, w, h, nw, nh) {
    const src = texOf(p, 'color'), col = await resize(src, w, h, 3), oz = Math.min(512, w), oh = Math.round((oz * h) / w), lo = await resize(src, oz, oh, 3), sp = texOf(p, 'specular'), spec = sp ? await resize(sp, oz, oh, 3) : null, nt = texOf(p, 'normal'), nrm = nt ? await resize(nt, nw, nh, 3) : null, n = oz * oh, mask = new Float32Array(n), tm = oz === oh ? texelMap(p, oz) : null;
    if (k === 'body' && c.blank) blank(col, w, h, c.blank);
    if (k !== 'gear') for (let i = 0; i < n; i++) mask[i] = like(lo[i * 3], lo[i * 3 + 1], lo[i * 3 + 2]);
    if (k === 'body' && c.recipe && /tall|ape/.test(c.recipe)) { p.mask = mask; p.mz = oz; } else if (k === 'body') { // whole pieces of the unwrapped body are skin or cloth
      const isl = islands(p.I, p.nv), sum = {}, cnt = {}, hand = {}, ok = new Uint8Array(n); raster(p.I, p.U, oz, oh, (px, t) => { const r = isl(p.I[t * 3]); sum[r] = (sum[r] || 0) + mask[px]; cnt[r] = (cnt[r] || 0) + 1; }); for (let i = 0; i < p.nv; i++) if (isHand(i, p)) hand[isl(i)] = 1;
      raster(p.I, p.U, oz, oh, (px, t) => { const r = isl(p.I[t * 3]); if (sum[r] / cnt[r] > (hand[r] ? 0.12 : 0.45)) ok[px] = 1; }); for (let i = 0; i < n; i++) if (!ok[i] || !mayBeBare(c, tm, i)) mask[i] = 0; p.mask = mask; p.mz = oz;
    }
    if (c.camo && tm) camouflage(col, w, tm, oz, mask, c.camo, k === 'head' ? (q) => tm.pos[q * 3 + 1] > 1.66 : undefined);
    if (c.camo && k === 'gear') { const g = texelMap(p, oz); g.any = false; camouflage(col, w, g, oz, null, c.camo); }
    await RECIPES[c.recipe]?.paint?.({ col, nrm, w, h, k, p, tm, tz: oz, mask, jn, c });
    if (k !== 'gear') { const f = w / oz; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = mask[Math.min(oh - 1, (y / f) | 0) * oz + Math.min(oz - 1, (x / f) | 0)], q = (y * w + x) * 3; if (m >= 0.02) for (let j = 0; j < 3; j++) col[q + j] = clamp(col[q + j] * lerp(1, gain[j], m), 0, 255); } }
    if (c.grade) { const f = w / oz, [sat, light] = c.grade; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = 1 - (k === 'head' ? 1 : mask[Math.min(oh - 1, (y / f) | 0) * oz + Math.min(oz - 1, (x / f) | 0)]), q = (y * w + x) * 3; if (m < 0.02) continue; const l = 0.3 * col[q] + 0.59 * col[q + 1] + 0.11 * col[q + 2]; for (let j = 0; j < 3; j++) col[q + j] = clamp(lerp(col[q + j], (l + (col[q + j] - l) * sat) * light, m), 0, 255); } }
    let code = new Uint8Array(n); if (k === 'body' && c.dye !== false) { dye = garments(await sharp(col, { raw: { width: w, height: h, channels: 3 } }).resize(oz, oh).raw().toBuffer(), oz, tm, mask, jn); code = dye.code; }
    const orm = Buffer.alloc(n * 3), s95 = (() => { const a = []; if (spec) for (let i = 0; i < n; i += 7) if (mask[i] > 0.6) a.push(spec[i * 3 + 1]); a.sort((x, y) => x - y); return (a[Math.floor(a.length * 0.95)] || 60) / 255; })();
    for (let i = 0; i < n; i++) { const s = spec ? (spec[i * 3] * 0.3 + spec[i * 3 + 1] * 0.59 + spec[i * 3 + 2] * 0.11) / 255 : 0.06, m = mask[i]; orm[i * 3 + 1] = Math.round(255 * lerp(clamp(0.95 - 0.95 * s, c.gloss ?? 0.42, 0.95), lerp(0.62, 0.4, clamp(s / s95)), m)); orm[i * 3 + 2] = Math.round(255 * smooth(0.45, 0.7, s) * (1 - m)); }
    const soft = await sharp(orm, { raw: { width: oz, height: oh, channels: 3 } }).blur(0.8).raw().toBuffer(); for (let i = 0; i < n; i++) soft[i * 3] = code[i] * 85;
    if (DEBUG && k === 'body') { const d = Buffer.from(lo); for (let i = 0; i < n; i++) { const t = [[90, 90, 90], [230, 60, 50], [60, 110, 240], [60, 210, 90]][code[i]]; if (mask[i] > 0.4) { d[i * 3] = 255; d[i * 3 + 1] = 210; d[i * 3 + 2] = 160; } else for (let j = 0; j < 3; j++) d[i * 3 + j] = d[i * 3 + j] * 0.5 + t[j] * 0.5; } fs.mkdirSync(DEBUG, { recursive: true }); await sharp(d, { raw: { width: oz, height: oh, channels: 3 } }).png().toFile(`${DEBUG}/${id}_garments.png`); await sharp(col, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${DEBUG}/${id}_body.png`); }
    return { col, nrm, orm: soft, oz, oh };
  }
  const tex = async (nm, raw, w, h, ch, q) => doc.createTexture(nm).setMimeType('image/avif').setImage(new Uint8Array(await sharp(raw, { raw: { width: w, height: h, channels: ch } }).avif({ quality: q, effort: +opt('effort', 5), chromaSubsampling: '4:4:4' }).toBuffer()));
  const mats = {}, mk = (n) => (mats[n] = doc.createMaterial(n).setRoughnessFactor(1).setMetallicFactor(1));
  const size = c.size ?? 1024;
  for (const k of ['body', 'head']) { const p = of(k)[0]; if (!p) continue; const m = await maps(p, k, size, size, size, size); mk(k).setBaseColorTexture(await tex(k + '_color', m.col, size, size, 3, Q)).setNormalTexture(await tex(k + '_normal', m.nrm, size, size, 3, Q - 2)).setMetallicRoughnessTexture(await tex(k + '_orm', m.orm, m.oz, m.oh, 3, Q)); }
  const gear = of('gear'); if (gear.length > 4) throw new Error('too many pieces of kit');
  if (gear.length) { // one atlas of 512 cells
    const cx = gear.length > 1 ? 2 : 1, cy = gear.length > 2 ? 2 : 1, s = 512, w = s * cx, h = s * cy, A = Buffer.alloc(w * h * 3), B = Buffer.alloc(w * h * 3, 128), C = Buffer.alloc(w * h * 3);
    for (let g = 0; g < gear.length; g++) { const p = gear[g], ox = (g % 2) * s, oy = (g >> 1) * s, m = await maps(p, 'gear', s, s, s, s), put = (d, src) => { for (let y = 0; y < s; y++) src.copy(d, ((oy + y) * w + ox) * 3, y * s * 3, (y + 1) * s * 3); }; put(A, m.col); if (m.nrm) put(B, m.nrm); else for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) B[((oy + y) * w + ox + x) * 3 + 2] = 255; put(C, m.orm); p.U = Float32Array.from(p.U, (v, i) => (clamp(v, 0.002, 0.998) * s + (i & 1 ? oy : ox)) / (i & 1 ? h : w)); }
    mk('gear').setBaseColorTexture(await tex('gear_color', A, w, h, 3, Q)).setNormalTexture(await tex('gear_normal', B, w, h, 3, Q - 2)).setMetallicRoughnessTexture(await tex('gear_orm', C, w, h, 3, Q - 4));
  }
  for (const p of [...of('hair'), ...of('glasses')]) {
    const t = texOf(p, 'color'), w = Math.min(512, t.w), h = Math.round((w * t.h) / t.w), raw = await resize(t, w, h, 4); if (p.kind === 'hair') RECIPES[c.recipe]?.strands?.(raw, w, h, c); let acc = Buffer.from(raw);
    for (const r of [2, 6, 18]) { const pm = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) { const al = acc[i * 4 + 3]; for (let k = 0; k < 3; k++) pm[i * 4 + k] = (acc[i * 4 + k] * al) / 255; pm[i * 4 + 3] = al; } const bl = await sharp(pm, { raw: { width: w, height: h, channels: 4 } }).blur(r).raw().toBuffer(); for (let i = 0; i < w * h; i++) if (acc[i * 4 + 3] < 24 && bl[i * 4 + 3] > 0) { for (let k = 0; k < 3; k++) acc[i * 4 + k] = clamp((bl[i * 4 + k] * 255) / bl[i * 4 + 3], 0, 255); acc[i * 4 + 3] = Math.max(acc[i * 4 + 3], 1); } }
    for (let i = 0; i < w * h; i++) { let al = raw[i * 4 + 3]; if (p.kind === 'glasses') al = Math.round(255 * Math.max(smooth(0.72, 0.97, al / 255), (al / 255) * 0.1)); acc[i * 4 + 3] = al; }
    p.mat = p.kind; if (!mats[p.kind]) mk(p.kind).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(p.kind === 'glasses' ? 0.2 : 0.55).setBaseColorTexture(await tex(p.kind + '_color', acc, w, h, 4, Q + 4));
  }
  mk('eyes').setBaseColorTexture(mats.head.getBaseColorTexture()).setMetallicFactor(0).setRoughnessFactor(0.16);
  // ---- geometry
  const stats = {}; let tris = 0;
  /** Vertex shade: skin darkens towards red in its folds, cloth evenly; the inside of the mouth never goes black. */
  const shadeOf = (p, i, part) => { const o = p.ao[i], w = (re) => { let s = 0; for (let k = 0; k < 4; k++) if (re.test(jn[p.J[i * 4 + k]])) s += p.W[i * 4 + k]; return s; }; if (part === 'eyes') { const v = 0.42 + 0.58 * Math.max(o, 0.3); return [v * 0.86, v * 0.83, v * 0.82]; } if (part === 'hair') { const v = clamp(0.35 + 0.65 * o); return [v, v, v]; } if (part === 'head' || part === 'skin') { const inside = part === 'head' && o < 0.3 && w(/jaw|lip|Lip|tongue|Mouth/) > 0.4; if (inside) return [0.62, 0.36, 0.33]; return [clamp(Math.pow(o, 0.62)), clamp(Math.pow(o, 0.92)), clamp(Math.pow(o, 1.0))].map((v) => Math.max(v, 0.12)); } const v = Math.max(0.1, Math.pow(o, 0.95)); return [v, v, v]; };
  function mesh(nm, parts) { // parts: [{ p, I, material }] of one vertex pool
    const P = [], N = [], U = [], J = [], W = [], A = [], T = {}, I = parts.map(() => []); let base = 0; const tn = [...new Set(parts.flatMap(({ p }) => Object.keys(p.T)))].filter(() => nm !== 'eyes'); for (const t of tn) T[t] = [];
    const seen = new Map(); parts.forEach(({ p, I: src, part }, g) => { if (!seen.has(p)) seen.set(p, new Map()); const keep = seen.get(p); for (const i of src) { const key = i * 2 + (part === 'skin' ? 1 : 0); if (!keep.has(key)) { keep.set(key, base++); for (let k = 0; k < 3; k++) { P.push(p.P[i * 3 + k]); N.push(p.N[i * 3 + k]); for (const t of tn) T[t].push(p.T[t]?.[i * 3 + k] ?? 0); } U.push(p.U[i * 2], p.U[i * 2 + 1]); for (let k = 0; k < 4; k++) { J.push(p.J[i * 4 + k]); W.push(p.W[i * 4 + k]); } A.push(...shadeOf(p, i, part), 1); } I[g].push(keep.get(key)); } });
    const all = new Uint32Array(I.flat()), [remap, un] = MeshoptEncoder.reorderMesh(all, true, true), re = (x, k) => { const r = new Float32Array(un * k); for (let i = 0; i < base; i++) if (remap[i] !== 0xffffffff) for (let j = 0; j < k; j++) r[remap[i] * k + j] = x[i * k + j]; return r; };
    const idx = I.map((l) => Uint32Array.from(l, (i) => remap[i])), nv = un, Pn = re(P, 3), Nn = re(N, 3), Un = re(U, 2), Jn = re(J, 4), Wn = re(W, 4), An = re(A, 4), step = 4;
    const n8 = new Int8Array(nv * 3), w8 = new Uint8Array(nv * 4), ac = (t, x, norm = false) => doc.createAccessor('', buf).setType(t).setArray(x).setNormalized(norm);
    for (let i = 0; i < nv; i++) { const l = Math.hypot(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) n8[i * 3 + k] = Math.round((Nn[i * 3 + k] / l) * 127); let s = 0, m = 0; for (let k = 0; k < 4; k++) { w8[i * 4 + k] = Math.min(255, Math.round((Wn[i * 4 + k] * 255) / 8) * 8); s += w8[i * 4 + k]; if (w8[i * 4 + k] > w8[i * 4 + m]) m = k; } w8[i * 4 + m] += 255 - s; }
    const at = { POSITION: ac('VEC3', new Int16Array(nv * 3).map((_, i) => Math.round(((Pn[i] / S) * 32767) / step) * step), true), NORMAL: ac('VEC3', n8, true), TEXCOORD_0: ac('VEC2', new Uint16Array(nv * 2).map((_, i) => Math.round(clamp(Un[i]) * 4095) * 16), true), JOINTS_0: ac('VEC4', new Uint8Array(Jn)), WEIGHTS_0: ac('VEC4', w8, true), COLOR_0: ac('VEC4', new Uint8Array(nv * 4).map((_, i) => Math.round(clamp(An[i]) * 63) * 4 + (An[i] > 0.99 ? 3 : 0)), true) };
    const targets = tn.map((t) => { const x = re(T[t], 3), d = new Int16Array(nv * 3); for (let i = 0; i < nv * 3; i++) d[i] = Math.round(((x[i] / S) * 32767) / 8) * 8; return doc.createPrimitiveTarget(t).setAttribute('POSITION', ac('VEC3', d, true)); });
    parts.forEach(({ part, material }, g) => { const prim = doc.createPrimitive().setMaterial(material).setIndices(ac('SCALAR', nv < 65536 ? new Uint16Array(idx[g]) : idx[g])); for (const k in at) prim.setAttribute(k, at[k]); targets.forEach((t) => prim.addTarget(t)); const M = doc.createMesh(part).addPrimitive(prim); if (tn.length) M.setExtras({ targetNames: tn }).setWeights(tn.map(() => 0)); root.addChild(doc.createNode('mesh_' + part).setMesh(M).setSkin(skin)); stats[part] = (stats[part] ?? 0) + idx[g].length / 3; tris += idx[g].length / 3; });
    // A light version for rays and for people far away: fewer triangles over the same vertices.
    const n = all.length / 3; if (nm !== 'eyes' && nm !== 'glasses' && n > 100) { const flat = Uint32Array.from(idx.flatMap((x) => [...x])), attr = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) attr[i * 5 + k] = Nn[i * 3 + k]; attr[i * 5 + 3] = Un[i * 2]; attr[i * 5 + 4] = Un[i * 2 + 1]; } const [li] = MeshoptSimplifier.simplifyWithAttributes(flat, Pn, 3, attr, 5, [0.4, 0.4, 0.4, 1, 1], null, Math.floor(n * (nm === 'hair' ? 0.45 : 0.28)) * 3, 0.03, ['Permissive']); const lp = doc.createPrimitive().setMaterial(parts[0].material).setIndices(ac('SCALAR', new Uint16Array(li))); for (const k in at) lp.setAttribute(k, at[k]); root.addChild(doc.createNode('mesh_far_' + nm).setMesh(doc.createMesh('far_' + nm).addPrimitive(lp)).setSkin(skin)); }
  }
  { // hands, neck and bare arms are skin to the light, the rest is cloth
    const cloth = [], bare = [], z = body.mz; for (let t = 0; t < body.I.length; t += 3) { let s = 0; for (const [u, v, w] of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) { const x = body.U[body.I[t] * 2] * u + body.U[body.I[t + 1] * 2] * v + body.U[body.I[t + 2] * 2] * w, y = body.U[body.I[t] * 2 + 1] * u + body.U[body.I[t + 1] * 2 + 1] * v + body.U[body.I[t + 2] * 2 + 1] * w; s += body.mask[clamp(Math.floor(y * z), 0, z - 1) * z + clamp(Math.floor(x * z), 0, z - 1)]; } (s > 1.7 ? bare : cloth).push(body.I[t], body.I[t + 1], body.I[t + 2]); }
    mesh('body', [...(cloth.length ? [{ p: body, I: cloth, part: 'cloth', material: mats.body }] : []), ...(bare.length ? [{ p: body, I: bare, part: 'skin', material: mats.body }] : [])]);
    const eye = [NAMES.indexOf('leftEye'), NAMES.indexOf('rightEye')], isEye = (i) => eye.includes(head.J[i * 4]) && head.W[i * 4] > 0.99, e = [], r = []; for (let t = 0; t < head.I.length; t += 3) (isEye(head.I[t]) && isEye(head.I[t + 1]) && isEye(head.I[t + 2]) ? e : r).push(head.I[t], head.I[t + 1], head.I[t + 2]);
    mesh('head', [{ p: head, I: r, part: 'head', material: mats.head }]); if (e.length) mesh('eyes', [{ p: { ...head, T: {} }, I: e, part: 'eyes', material: mats.eyes }]);
  }
  for (const k of ['hair', 'glasses', 'gear']) { const l = of(k); if (l.length) mesh(k, [{ p: joinPrims(l), I: null, part: k, material: mats[k] }].map((x) => ({ ...x, I: x.p.I }))); }
  root.setExtras({ id, unit: S, sex: c.sex ?? (/Female/.test(c.from) ? 'f' : 'm'), height: +a.height.toFixed(3), hip: +a.hip.toFixed(4), skin: sk.map((v, i) => +((v * gain[i]) / 255).toFixed(3)), dye: dye ? { share: dye.share, mean: dye.mean, suit: dye.suit } : null });
  doc.getRoot().getAsset().copyright = '(c) 2020 Microsoft, MIT licence. Microsoft Rocketbox avatar library, converted.'; doc.getRoot().getAsset().generator = 'gecam';
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression, EXTTextureAVIF]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), glb = await io.writeBinary(doc); fs.writeFileSync(`${OUT}/${id}.glb`, glb);
  console.log(`${id.padEnd(24)} ${(glb.length / 1024).toFixed(0).padStart(4)} KB  ${tris} triangles ${JSON.stringify(stats)} garments ${JSON.stringify(dye?.share ?? null)}${dye?.suit ? ' suit' : ''}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return glb.length;
}
/** Several pieces that share one material become one. */
function joinPrims(l) { if (l.length === 1) return l[0]; const cat = (k, C = Float32Array) => { const n = l.reduce((s, p) => s + p[k].length, 0), r = new C(n); let o = 0; for (const p of l) { r.set(p[k], o); o += p[k].length; } return r; }; let v = 0; const I = []; for (const p of l) { for (const i of p.I) I.push(i + v); v += p.nv; } const T = {}; for (const t of new Set(l.flatMap((p) => Object.keys(p.T)))) { T[t] = new Float32Array(v * 3); let o = 0; for (const p of l) { if (p.T[t]) T[t].set(p.T[t], o); o += p.nv * 3; } } return { nv: v, P: cat('P'), N: cat('N'), U: cat('U'), J: cat('J', Uint8Array), W: cat('W'), ao: cat('ao'), I: Uint32Array.from(I), T }; }

const only = opt('only', null)?.split(','), jobs = +opt('jobs', 1), ids = only ?? Object.keys(CAST), stale = rest.includes('--force') || only ? ids : ids.filter((id) => !fs.existsSync(`${OUT}/${id}.glb`));
if (jobs > 1) { // one process per person at a time: encoding AVIF is slow
  const todo = [...stale]; await Promise.all(Array.from({ length: jobs }, async () => { while (todo.length) { const id = todo.shift(), keep = rest.filter((x, i) => !['--jobs', '--only', '--force'].includes(x) && !['--jobs', '--only'].includes(rest[i - 1])); await new Promise((r) => { const p = fork(import.meta.filename, [RAW, ROOTS, '--only', id, ...keep], { cwd: process.cwd(), stdio: 'inherit' }); p.on('exit', (code) => { if (code) console.log(id, 'FAILED'); r(); }); }); } }));
} else for (const id of stale) await build(id);
