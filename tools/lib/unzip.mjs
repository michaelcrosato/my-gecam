// Unpacks a zip file without needing an unzip program. Keeps the "may be run" flag and symbolic links; nothing is written outside the folder, nor through a link.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
export function unzip(file, into) {
  const b = fs.readFileSync(file); let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error(`${file} is not a complete zip file. Fix: download it again.`);
  const root = path.resolve(into), inside = (to) => to === root || to.startsWith(root + path.sep), links = new Set(); let p = b.readUInt32LE(e + 16);
  for (let n = b.readUInt16LE(e + 10); n > 0; n--) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), mode = b.readUInt32LE(p + 38) >>> 16, at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    const to = path.resolve(root, name); if (!inside(to)) throw new Error(`zip entry leaves its folder: ${name}`); for (let d = to; d !== root; d = path.dirname(d)) if (links.has(d)) throw new Error(`zip entry goes through a link: ${name}`);
    if (name.endsWith('/')) { fs.mkdirSync(to, { recursive: true }); continue; }
    if (method !== 0 && method !== 8) throw new Error(`zip entry is packed in a way nobody here can read (method ${method}): ${name}`);
    const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size), data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if ((mode & 0o170000) === 0o120000) { if (!inside(path.resolve(path.dirname(to), data.toString()))) throw new Error(`zip entry is a link out of its folder: ${name}`); links.add(to); fs.symlinkSync(data.toString(), to); } else fs.writeFileSync(to, data, { mode: mode & 0o777 || 0o644 });
  }
}
