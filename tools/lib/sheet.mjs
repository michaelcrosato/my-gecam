// Contact sheets without any image program: shrinks our own PNGs and writes labelled rows.
import { decodePng, encodePng } from './png.mjs';
export function shrink(im, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * im.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * im.width) / w)), y0 = Math.floor((y * im.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * im.height) / h)), s = [0, 0, 0]; let n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * im.width + i) * 4; s[0] += im.data[o]; s[1] += im.data[o + 1]; s[2] += im.data[o + 2]; n++; }
    const o = (y * w + x) * 4; out[o] = s[0] / n; out[o + 1] = s[1] / n; out[o + 2] = s[2] / n; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out };
}
const FONT = { '0': '69996', '1': '26227', '2': 'e168f', '3': 'e161e', '4': '99f11', '5': 'f8e1e', '6': '68e96', '7': 'f1244', '8': '69696', '9': '6971e', '.': '00004', s: '7861e', ':': '04040', '-': '00f00', ' ': '00000' };
function label(im, text) {
  let x = 6;
  for (const c of text) { const g = FONT[c]; if (g) for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) if ((parseInt(g[r], 16) >> (3 - k)) & 1) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const o = ((6 + r * 3 + j) * im.width + x + k * 3 + i) * 4; im.data[o] = 255; im.data[o + 1] = 230; im.data[o + 2] = 60; } x += 15; }
}
/** How large cells are and how many stand side by side where the pictures are of a window `w` x `h`: as much to see in each as in a 4:3 one `cell` wide, and rows about as wide. */
const cells = (cell, columns, [w, h]) => { const k = Math.sqrt((w / h) * 0.75); return [Math.round(cell * k), Math.max(1, Math.round(columns / k)), h / w]; };
/** Pictures of a strip that one sheet shows large enough to see something; and how so many are shared out: about as many on each, in full rows of four. */
export const STRIP = 24, strips = (n) => { const k = Math.max(1, Math.ceil(n / STRIP)), each = Math.ceil(n / k / 4) * 4, out = []; for (let left = n; left > 0; left -= each) out.push(Math.min(each, left)); return out; };
/** pictures: [{ png, label }] -> one PNG with `columns` across. `shape`: height by width of a cell, null for squares with the picture inside, or the size of the window they show. */
export function sheet(pictures, columns, cell = 640, shape = 0.75) {
  if (Array.isArray(shape)) [cell, columns, shape] = cells(cell, columns, shape);
  const fit = (im) => { if (shape) return shrink(im, cell, Math.round(cell * shape)); const k = cell / Math.max(im.width, im.height), a = shrink(im, Math.round(im.width * k), Math.round(im.height * k)), out = Buffer.alloc(cell * cell * 4, 24); for (let y = 0; y < a.height; y++) a.data.copy(out, ((y + ((cell - a.height) >> 1)) * cell + ((cell - a.width) >> 1)) * 4, y * a.width * 4, (y + 1) * a.width * 4); return { width: cell, height: cell, data: out }; };
  const list = pictures.map((p) => { const im = fit(decodePng(p.png)); if (p.label) label(im, p.label); return im; }), rows = Math.ceil(list.length / columns), gap = 6, ch = Math.round(cell * (shape || 1)), W = columns * (cell + gap) - gap, H = rows * (ch + gap) - gap, out = Buffer.alloc(W * H * 4, 24);
  list.forEach((im, i) => { const ox = (i % columns) * (cell + gap), oy = Math.floor(i / columns) * (ch + gap); for (let y = 0; y < ch; y++) im.data.copy(out, ((oy + y) * W + ox) * 4, y * cell * 4, (y + 1) * cell * 4); });
  return encodePng(out, W, H);
}
