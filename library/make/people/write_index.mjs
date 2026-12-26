// Writes library/index/people.json: one entry per person in cast.json. The motion packs keep theirs, and so does everybody who has been made of blobs since (./gecam person), whether he stands in cast.json or not.   node write_index.mjs
import fs from 'node:fs'; import path from 'node:path';
const HERE = import.meta.dirname, LIB = path.resolve(HERE, '../..'), cast = JSON.parse(fs.readFileSync(path.join(HERE, 'cast.json'), 'utf8')), file = path.join(LIB, 'index/people.json'), old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, out = {};
const motions = Object.keys(old).filter((k) => k.startsWith('motions_')); for (const k of motions) out[k] = old[k];
for (const [id, c] of Object.entries(cast)) {
  if (old[id]?.files.blobs) { out[id] = old[id]; continue; }
  const f = path.join(LIB, 'people', id + '.glb'); if (!fs.existsSync(f)) { console.log('not built:', id); continue; }
  const b = fs.readFileSync(f), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), x = j.nodes.find((n) => n.extras?.hip).extras;
  out[id] = { kind: 'person', about: c.about, tags: c.tags, files: { model: `people/${id}.glb` }, needs: motions, data: { age: c.age, sex: x.sex, height: +((x.height ?? 1.8) * (c.height ?? 1)).toFixed(2), wear: c.wear, ...(c.child ? { child: true } : {}), ...(c.height ? { scale: c.height } : {}), ...(c.data ?? {}) }, bytes: b.length, licence: 'MIT', author: 'Microsoft Rocketbox', source: 'https://github.com/microsoft/Microsoft-Rocketbox' };
}
for (const [id, v] of Object.entries(old)) out[id] ??= v;
fs.writeFileSync(file, '{\n' + Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n'); console.log(Object.keys(out).length, 'entries', (Object.values(out).reduce((s, v) => s + v.bytes, 0) / 1e6).toFixed(1), 'MB');
