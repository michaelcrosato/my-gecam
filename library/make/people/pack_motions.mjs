// Raw clips on the engine's skeleton -> library/clips/<source>.motions, and their entries in library/index/people.json.
//   node pack_motions.mjs RAWDIR[,RAWDIR] INDEX.json     INDEX.json: planted-foot intervals and speeds measured when the clips were cut
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { readRaw } from './lib/rawclip.mjs'; import { encode, join } from './lib/curves.mjs';
const HERE = import.meta.dirname, LIB = path.resolve(HERE, '../..'), NAMES = Object.keys(JSON.parse(fs.readFileSync(path.join(HERE, 'joints.json'), 'utf8'))), packs = JSON.parse(fs.readFileSync(path.join(HERE, 'motions.json'), 'utf8')), [dirs, contacts] = process.argv.slice(2), info = JSON.parse(fs.readFileSync(contacts, 'utf8'));
fs.mkdirSync(path.join(LIB, 'clips'), { recursive: true }); const index = {};
for (const [name, p] of Object.entries(packs)) {
  const list = [];
  for (const [clip, o] of Object.entries(p.clips)) {
    const dir = dirs.split(',').find((d) => fs.existsSync(`${d}/${clip}.json`)); if (!dir) { console.log('missing', clip); continue; }
    let c = readRaw(`${dir}/${clip}`); const k = info[clip] ?? {}, B = c.bones.length, F = c.face?.length ?? 0, a = Math.round((o.from ?? 0) * c.fps), b = Math.min(c.n - 1, o.to ? Math.round(o.to * c.fps) : c.n - 1), cut = o.from || o.to;
    if (cut) c = { ...c, n: b - a + 1, rot: c.rot.slice(a * B * 4, (b + 1) * B * 4), hips: c.hips.slice(a * 3, (b + 1) * 3), root: c.root.slice(a * 3, (b + 1) * 3), faceD: F ? c.faceD.slice(a * F * 3, (b + 1) * F * 3) : c.faceD };
    const shift = (l) => (l ? l.map((f) => f - (cut ? a * (30 / c.fps) : 0)) : null), r = c.root, e = (c.n - 1) * 3, dur = (c.n - 1) / c.fps;
    list.push(encode({ ...c, name: clip }, NAMES, { loop: k.loop ?? !!c.loop, cut: cut ? 1 : undefined, use: o.use, v: +(Math.hypot(r[e] - r[0], r[e + 1] - r[1]) / dur).toFixed(3), cl: shift(k.cl), cr: shift(k.cr) }, o.tol ?? 1));
  }
  const raw = join(list), z = zlib.deflateRawSync(raw, { level: 9 }), file = `clips/${name}.motions`; fs.writeFileSync(path.join(LIB, file), z);
  index['motions_' + name] = { kind: 'motions', about: `Movements for people (${list.length} clips)`, hidden: true, files: { data: file }, bytes: z.length, licence: p.licence, author: p.author, source: p.source };
  console.log(name, list.length, 'clips', (z.length / 1024).toFixed(0), 'KB', 'unpacked', (raw.length / 1024).toFixed(0));
}
const f = path.join(LIB, 'index/people.json'), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, all = { ...index, ...Object.fromEntries(Object.entries(old).filter(([k]) => !k.startsWith('motions_'))) };
fs.writeFileSync(f, '{\n' + Object.entries(all).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
