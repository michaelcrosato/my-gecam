// Turns the raw pictures of pictures.mjs into the library's surfaces for aircraft (maintainers only).
//   TOOLS=<folder with node_modules> node library/make/aircraft/pack.mjs <folder with raw png> <panel_aircraft.png> <panel_jet.png>
// TOOLS needs sharp. Writes library/aircraft/*.avif and library/index/aircraft.json.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const sharp = (await import(pathToFileURL(createRequire(path.resolve(process.env.TOOLS ?? '.', 'x.js')).resolve('sharp')))).default;
const ROOT = path.resolve(import.meta.dirname, '../../..'), OUT = path.join(ROOT, 'library/aircraft'), [RAW, PANEL, JET] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const raw = (n) => path.join(RAW, n + '.png'), save = (im, name, q = 52) => im.avif({ quality: q, effort: 6 }).toFile(path.join(OUT, name + '.avif'));

/** Hides what is left of a seam: the edges are blended with the opposite side. */
async function tile(file, size) {
  const b = Math.round(size * 0.08), im = await sharp(file).removeAlpha().resize(size + b, size + b).raw().toBuffer(), w = size + b, o = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
    const at = (X, Y) => im[(Y * w + X) * 3 + c], kx = x < b ? x / b : 1, ky = y < b ? y / b : 1, a = kx < 1 ? at(x, y) * kx + at(x + size, y) * (1 - kx) : at(x, y), d = ky < 1 ? (kx < 1 ? at(x, y + size) * kx + at(x + size, y + size) * (1 - kx) : at(x, y + size)) : 0;
    o[(y * size + x) * 3 + c] = Math.round(ky < 1 ? a * ky + d * (1 - ky) : a);
  }
  return sharp(o, { raw: { width: size, height: size, channels: 3 } });
}
/** A patch with soft edges. */
async function soft(img, box, feather, turn) {
  const [l, t, w, h] = box, p = await sharp(img).extract({ left: l, top: t, width: w, height: h }).removeAlpha().rotate(turn ? 180 : 0).flop(rnd() < 0.5).raw().toBuffer(), o = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, e = Math.min(x, y, w - 1 - x, h - 1 - y) / feather; o[i * 4] = p[i * 3]; o[i * 4 + 1] = p[i * 3 + 1]; o[i * 4 + 2] = p[i * 3 + 2]; o[i * 4 + 3] = 255 * Math.min(1, Math.max(0, e)); }
  return sharp(o, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}
/** Wrinkle paint without holes: small clean pieces of the photograph laid over each other. */
async function paint(img, clean, W, H) {
  const list = []; for (const lap of [0, 1]) for (let y = -40 - lap * 20; y < H; y += 44) for (let x = -90 - lap * 55; x < W; x += 112) { const c = clean[Math.floor(rnd() * clean.length)], w = Math.min(c[2], 210), h = Math.min(c[3], 92), l = c[0] + Math.floor(rnd() * (c[2] - w)), t = c[1] + Math.floor(rnd() * (c[3] - h)); list.push({ input: await soft(img, [l, t, w, h], 26, rnd() < 0.5), left: Math.round(x + rnd() * 30), top: Math.round(y + rnd() * 16) }); }
  // Overhanging pieces are cut to the sheet first.
  const base = await sharp({ create: { width: W + 420, height: H + 420, channels: 3, background: { r: 38, g: 40, b: 44 } } }).composite(list.map((e) => ({ ...e, left: e.left + 200, top: e.top + 200 }))).png().toBuffer();
  return sharp(base).extract({ left: 200, top: 200, width: W, height: H }).png().toBuffer();
}

const W = 2048, H = 840, sheet = await paint(PANEL, [[1004, 4, 470, 96], [1004, 492, 470, 94], [1445, 545, 480, 50], [1432, 110, 46, 370]], W, H);
const piece = async (box, x, y, size) => ({ input: size ? await sharp(await soft(PANEL, box, 5, false).then(() => sharp(PANEL).extract({ left: box[0], top: box[1], width: box[2], height: box[3] }).toBuffer())).resize(size[0], size[1]).png().toBuffer() : await sharp(PANEL).extract({ left: box[0], top: box[1], width: box[2], height: box[3] }).png().toBuffer(), left: x, top: y });
const softly = async (box, x, y) => { s = 7; const p = await sharp(PANEL).extract({ left: box[0], top: box[1], width: box[2], height: box[3] }).removeAlpha().raw().toBuffer(), [, , w, h] = box, o = Buffer.alloc(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, e = Math.min(i, j, w - 1 - i, h - 1 - j) / 12; for (let c = 0; c < 3; c++) o[k * 4 + c] = p[k * 3 + c]; o[k * 4 + 3] = 255 * Math.min(1, e); } return { input: await sharp(o, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(), left: x, top: y }; };
const px = (m) => Math.round((m + 0.512) * 2000), py = (m) => Math.round((0.42 - m) * 2000);
await save(sharp(sheet).composite([await piece([1478, 20, 472, 518], px(0.068), py(0.416)), await softly([226, 604, 915, 158], px(-0.49), py(0.112)), await softly([1198, 592, 150, 178], px(0.192), py(0.112)), ...(await Promise.all([[4, 4], [1984, 4], [4, 780], [1984, 780], [1010, 4]].map(([x, y]) => softly([10, 12, 54, 54], x, y)))) ]).modulate({ brightness: 1.06 }), 'panel', 56);
await save((await tile(raw('skin'), 1024)), 'skin', 50); await save(await tile(raw('seat'), 768), 'seat', 48); await save(await tile(raw('headliner'), 768), 'headliner', 46); await save(await tile(raw('floor'), 1024), 'floor', 48);
await save(sharp(raw('door')).resize(1024, 768), 'door', 52); await save(sharp(raw('radial')).resize(768, 768), 'radial', 52); await save(sharp(raw('chart')).resize(1024, 768), 'chart', 48);
{ const m = await sharp(raw('sack')).metadata(); await save(sharp(raw('sack')).extract({ left: 0, top: Math.round(m.height * 0.04), width: m.width, height: Math.round(m.height * 0.6) }).resize(768, 512), 'sack', 48); }
await save(sharp(await paint(PANEL, [[1004, 4, 470, 96], [1004, 492, 470, 94]], 512, 512)), 'wrinkle', 46);
if (JET) await save(sharp(JET).resize(1500, 1050), 'panel_jet', 54);
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB');
