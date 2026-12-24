// Redraws the skin of the jet at twice the size: the black and blue areas lose the steps in their edges, sheet joints and rivets are added (maintainers only).
//   TOOLS=<folder with node_modules> node library/make/aircraft/livery.mjs <model as converted.glb> library/aircraft/jet_fighter.glb
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const sharp = (await import(pathToFileURL(createRequire(path.resolve(process.env.TOOLS ?? '.', 'x.js')).resolve('sharp')))).default;
const [from, to] = process.argv.slice(2), file = fs.readFileSync(from), size = file.readUInt32LE(12), doc = JSON.parse(file.subarray(20, 20 + size)), bin = file.subarray(28 + size);
const material = doc.materials.find((m) => m.name === 'DefaultWhite'), t = doc.textures[material.pbrMetallicRoughness.baseColorTexture.index], image = doc.images[t.extensions?.EXT_texture_webp?.source ?? t.source], view = doc.bufferViews[image.bufferView];
const { data, info } = await sharp(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), N = info.width, M = N * 2;
if (N !== 1024 || info.height !== N) throw new Error(`the skin is ${info.width} x ${info.height}: give the model as it was converted, with its picture of 1024 x 1024`);

const each = (f) => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = f(x, y, (y * N + x) * 3); return o; };
const blur = (a, s) => { const r = Math.ceil(s * 3), k = []; let sum = 0; for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * s * s)); const pass = (p, dx, dy) => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * p[Math.min(N - 1, Math.max(0, y + i * dy)) * N + Math.min(N - 1, Math.max(0, x + i * dx))]; o[y * N + x] = v / sum; } return o; }; return pass(pass(a, 1, 0), 0, 1); };
const grow = (a, r, want) => { let p = a; for (let n = 0; n < r; n++) { const q = p; p = each((x, y) => { const i = y * N + x; for (const j of [i, x ? i - 1 : i, x < N - 1 ? i + 1 : i, y ? i - N : i, y < N - 1 ? i + N : i]) if (q[j] === want) return want; return 1 - want; }); } return p; };
/** Colours known only where `mask` is 1, carried on into their surroundings. */
const spread = (mask) => { const w = blur(mask, 3), wide = blur(mask, 12); return [0, 1, 2].map((c) => { const own = each((x, y, i) => mask[i / 3] * data[i + c]), a = blur(own, 3), b = blur(own, 12); return each((x, y, i) => (mask[i / 3] ? data[i + c] : w[i / 3] > 0.02 ? a[i / 3] / w[i / 3] : wide[i / 3] > 1e-4 ? b[i / 3] / wide[i / 3] : 0)); }); };
/** Value between the pixels, smooth. */
const at = (a, x, y) => { const X = Math.min(N - 1.001, Math.max(0, x)), Y = Math.min(N - 1.001, Math.max(0, y)), i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, k = j * N + i; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + N] * (1 - u) + a[k + N + 1] * u) * v; };

// Only the nose and the stripe are redrawn: wheels, nozzles, the numbers on the fin and the author's name stay as they are.
const art = (x, y) => y > 500 && y < 925 && !(y > 760 && x < 180), black = each((x, y, i) => +(art(x, y) && x < 940 && x > 60 && Math.max(data[i], data[i + 1], data[i + 2]) < 70)), blue = grow(grow(each((x, y, i) => +(art(x, y) && data[i + 2] - data[i] > 60)), 5, 1), 5, 0), both = each((x, y) => +(black[y * N + x] || blue[y * N + x]));
const far = grow(both, 2, 1), ground = spread(each((x, y) => 1 - far[y * N + x])), core = grow(blue, 2, 0), stripe = spread(each((x, y) => +(core[y * N + x] && !black[y * N + x]))), ink = blur(black, 3.2), paint = blur(both, 3.2), edge = (v) => Math.min(1, Math.max(0, (v - 0.5) * 11 + 0.5));

// Joints between the sheets, in shares of the picture: [from, to] and where they run. Rivets stand in rows beside them.
const lines = []; const joint = (x0, y0, x1, y1, rows = 1) => lines.push([x0 * M, y0 * M, x1 * M, y1 * M, rows]);
for (const [top, bottom, dir, start] of [[0.614, 0.684, -1, 0.79], [0.806, 0.882, 1, 0.205]]) { for (const s of [0.052, 0.098, 0.163, 0.21, 0.268, 0.335, 0.39, 0.452, 0.52, 0.571, 0.64, 0.705]) joint(start + dir * s, top, start + dir * s, bottom); joint(start + dir * 0.052, (top + bottom) / 2 + dir * 0.008, start + dir * 0.74, (top + bottom) / 2 + dir * 0.014); }
for (const s of [0.272, 0.35, 0.43, 0.52, 0.61, 0.7, 0.79, 0.88]) joint(s, 0.712, s, 0.803); joint(0.25, 0.735, 0.94, 0.735); joint(0.25, 0.78, 0.94, 0.78);
for (const y of [0.108, 0.362]) for (const [x0, x1] of [[0.016, 0.288], [0.315, 0.585]]) { for (const s of [0.18, 0.36, 0.54, 0.72, 0.88]) joint(x0 + (x1 - x0) * s, y, x0 + (x1 - x0) * s, y + 0.24); joint(x0, y + 0.048, x1, y + 0.044); joint(x0, y + 0.092, x1, y + 0.088, 2); }
const mark = new Float32Array(M * M).fill(1), put = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= M || j >= M) return; mark[j * M + i] = Math.min(mark[j * M + i], k); };
for (const [x0, y0, x1, y1, rows] of lines) { const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l; for (let d = 0; d < l; d += 0.5) put(x0 + ux * d, y0 + uy * d, 0.66); for (let r = 1; r <= rows; r++) for (const side of [-1, 1]) for (let d = 3; d < l; d += 6) put(x0 + ux * d - uy * side * (1 + 3 * r), y0 + uy * d + ux * side * (1 + 3 * r), 0.8); }

const out = Buffer.alloc(M * M * 3);
for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
  const X = (x + 0.5) / 2 - 0.5, Y = (y + 0.5) / 2 - 0.5, p = edge(at(paint, X, Y)), k = edge(at(ink, X, Y)), i = y * M + x;
  for (let c = 0; c < 3; c++) { const g = at(ground[c], X, Y), b = at(stripe[c], X, Y), v = g + (b - g) * p; out[i * 3 + c] = Math.round((v + (15 - v) * k) * mark[i]); }
}
const skin = await sharp(out, { raw: { width: M, height: M, channels: 3 } }).webp({ quality: 80, effort: 6 }).toBuffer();
if (process.env.LOOK) await sharp(out, { raw: { width: M, height: M, channels: 3 } }).png().toFile(process.env.LOOK);
const parts = []; let end = 0; doc.bufferViews.forEach((v, n) => { const b = n === image.bufferView ? skin : bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pad = (4 - (b.length % 4)) % 4; v.byteOffset = end; v.byteLength = b.length; parts.push(b, Buffer.alloc(pad)); end += b.length + pad; }); doc.buffers[0].byteLength = end;
let head = Buffer.from(JSON.stringify(doc)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]); const h = Buffer.alloc(20), b = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + end, 8); h.writeUInt32LE(head.length, 12); h.write('JSON', 16); b.writeUInt32LE(end, 0); b.write('BIN\0', 4);
fs.writeFileSync(to, Buffer.concat([h, head, b, ...parts])); console.log(`${path.basename(to)}: skin ${(skin.length / 1024).toFixed(0)} KB, file ${(fs.statSync(to).size / 1024).toFixed(0)} KB`);
