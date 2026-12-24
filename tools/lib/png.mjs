// PNG for 8-bit RGBA pixels, on Node's own zlib. encodePng for screenshots, decodePng to compare them in tests.
import { deflateSync, inflateSync, crc32 } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** rgba: 4 bytes per pixel, rows from top to bottom. Opaque pictures are stored as RGB, which is a quarter smaller. */
export function encodePng(rgba, width, height, { level = 6 } = {}) {
  let opaque = true;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { opaque = false; break; }
  const bpp = opaque ? 3 : 4, row = width * bpp, raw = Buffer.alloc((row + 1) * height);
  const line = Buffer.alloc(row);
  for (let y = 0; y < height; y++) {
    for (let x = 0, s = y * width * 4, d = 0; x < width; x++, s += 4) { line[d++] = rgba[s]; line[d++] = rgba[s + 1]; line[d++] = rgba[s + 2]; if (!opaque) line[d++] = rgba[s + 3]; }
    const o = y * (row + 1);
    raw[o] = 1; // filter "sub": cheap, and good on smooth pictures
    for (let i = 0; i < row; i++) raw[o + 1 + i] = line[i] - (i >= bpp ? line[i - bpp] : 0);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = opaque ? 2 : 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('sRGB', Buffer.from([0])), chunk('IDAT', deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0))]);
}

/** Reads 8-bit RGB and RGBA files without interlacing: what encodePng and Chrome write. */
export function decodePng(file) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  let at = 8, width = 0, height = 0, bpp = 0; const idat = [];
  while (at < file.length) {
    const size = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8), data = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bpp = { 2: 3, 6: 4 }[data[9]]; if (data[8] !== 8 || !bpp || data[12]) throw new Error(`PNG with depth ${data[8]}, colour type ${data[9]} is not supported`); }
    if (type === 'IDAT') idat.push(data);
    at += 12 + size;
  }
  const raw = inflateSync(Buffer.concat(idat)), row = width * bpp, out = Buffer.alloc(width * height * 4), cur = Buffer.alloc(row); let up = Buffer.alloc(row);
  for (let y = 0; y < height; y++) {
    const o = y * (row + 1), filter = raw[o];
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = up[i], c = i >= bpp ? up[i - bpp] : 0;
      let p = 0;
      if (filter === 1) p = a; else if (filter === 2) p = b; else if (filter === 3) p = (a + b) >> 1;
      else if (filter === 4) { const e = a + b - c, x = Math.abs(e - a), z = Math.abs(e - b), w = Math.abs(e - c); p = x <= z && x <= w ? a : z <= w ? b : c; }
      cur[i] = raw[o + 1 + i] + p;
    }
    for (let x = 0, s = 0, d = y * width * 4; x < width; x++) { out[d++] = cur[s++]; out[d++] = cur[s++]; out[d++] = cur[s++]; out[d++] = bpp === 4 ? cur[s++] : 255; }
    up = Buffer.from(cur);
  }
  return { width, height, data: out };
}

/** Mean absolute and largest difference per channel between two pictures of the same size. */
export function comparePixels(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { same: false, reason: `${a.width}x${a.height} against ${b.width}x${b.height}` };
  let sum = 0, max = 0, count = 0;
  for (let i = 0; i < a.data.length; i++) { if (i % 4 === 3) continue; const d = Math.abs(a.data[i] - b.data[i]); sum += d; if (d > max) max = d; if (d) count++; }
  return { same: max === 0, mean: sum / (a.data.length * 0.75), max, differing: count };
}
