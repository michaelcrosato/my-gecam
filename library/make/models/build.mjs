#!/usr/bin/env node
// Builds library/models and library/index/models.json from models.txt and data.json (maintainers only; see optimize.mjs for what to install).
//   node build.mjs <folder with the raw downloads> [id ...] [--jobs 4] [--index]     raw/<source>/<id>/model.glb + meta.json (licence, author, source)
// Sources "own:" are made by script: own/textures.py draws their pictures, own/props.mjs writes raw/own/<id>. What a download has wrong is put right by "mend" in data.json;
// mend.mjs does that to finished models whose downloads are gone. hidden: true in data.json: still there for games that name it, but nobody finds it any more.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fork } from 'node:child_process';
const HERE = import.meta.dirname, LIB = path.resolve(process.env.GECAM_LIBRARY ?? path.join(HERE, '../..')), OUT = path.join(LIB, 'models'), STATE = path.join(HERE, 'built.json');
/** Ids other parts of the library own. */
const TAKEN = 'pistol revolver shotgun_police shotgun_pump smg rifle rifle_ak rifle_bolt machine_gun grenade torch torch_old radio microphone camcorder crowbar bat extinguisher'.split(' ');
const read = (f, or) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : or);
export const spec = () => {
  const extra = read(path.join(HERE, 'data.json'), {}), list = [];
  for (const l of fs.readFileSync(path.join(HERE, 'models.txt'), 'utf8').split('\n')) {
    if (!l.trim() || l.startsWith('#')) continue;
    const [id, from, how, tags, about] = l.split(' | ').map((s) => s.trim()), o = {}; let surface, solid;
    if (!about) throw new Error('models.txt: ' + l);
    for (const w of how.split(' ').filter(Boolean)) { const i = w.indexOf('='), k = w.slice(0, i), v = w.slice(i + 1); if (k === 's') surface = v; else if (k === 'solid') solid = v === 'no' ? false : v; else o[k] = v !== '' && !isNaN(+v) ? +v : v; }
    const { split, mend, hidden, ...data } = extra[id] ?? {}; if (split) o.split = split; if (mend) o.mend = mend;
    list.push({ id, hidden, from, o, tags: tags.split(' '), about, data: { ...(surface ? { surface } : {}), ...(solid !== undefined ? { solid } : {}), ...data } });
  }
  return list;
};
const rawDir = (raw, id) => { const i = id.indexOf(':'); return path.join(raw, id.slice(0, i), id.slice(i + 1).replace(/[^\w.-]+/g, '_')); };
export const key = (x) => crypto.createHash('sha1').update(x.from + JSON.stringify(x.o)).digest('hex').slice(0, 12);
if (process.env.WORKER) {
  const { optimize } = await import('./optimize.mjs');
  process.on('message', async ({ x, raw }) => { try { const d = rawDir(raw, x.from), m = read(path.join(d, 'meta.json')), { glb, info } = await optimize(path.join(d, typeof m.main === 'string' ? m.main : 'model.glb'), { ...x.o }); fs.writeFileSync(path.join(OUT, x.id + '.glb'), glb); process.send({ id: x.id, key: key(x), size: info.size, tris: info.tris, mats: info.materials, licence: m.license, author: m.author?.trim() || 'unknown', source: m.source }); } catch (e) { process.send({ id: x.id, error: e.message.slice(0, 200) }); } });
  process.send('ready');
} else if (process.argv[1]?.endsWith('build.mjs')) {
  const args = process.argv.slice(2), take = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; }, jobs = +take('jobs', 4), onlyIndex = args.includes('--index') && args.splice(args.indexOf('--index'), 1), raw = path.resolve(args.shift() ?? 'raw'), only = new Set(args), all = spec(), state = read(STATE, {});
  fs.mkdirSync(OUT, { recursive: true });
  for (const x of all) if (TAKEN.includes(x.id)) throw new Error(`"${x.id}" belongs to another part of the library`);
  const todo = onlyIndex ? [] : all.filter((x) => (only.size ? only.has(x.id) : state[x.id]?.key !== key(x) || !fs.existsSync(path.join(OUT, x.id + '.glb')))), bad = [], t0 = Date.now(); let k = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, () => new Promise((res) => { const w = fork(import.meta.filename, [], { env: { ...process.env, WORKER: '1' }, execArgv: [...process.execArgv, '--max-old-space-size=1500'] }); const next = () => { if (k < todo.length) w.send({ x: todo[k++], raw }); else { w.kill(); res(); } }; w.on('message', (r) => { if (r !== 'ready') { if (r.error) bad.push(`${r.id}: ${r.error}`); else state[r.id] = r; } next(); }); w.on('exit', (c) => { if (c) { bad.push('a worker died'); res(); } }); })));
  fs.writeFileSync(STATE, '{\n' + Object.keys(state).sort().map((i) => `${JSON.stringify(i)}: ${JSON.stringify(state[i])}`).join(',\n') + '\n}\n');
  const index = {}, dim = (s) => s.map((v) => (v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : v.toFixed(0))).join(' x '); let bytes = 0;
  for (const x of all) { const b = state[x.id], f = path.join(OUT, x.id + '.glb'); if (!b || !fs.existsSync(f)) continue; const n = fs.statSync(f).size; bytes += n;
    index[x.id] = { kind: 'model', ...(x.hidden ? { hidden: true } : {}), about: `${x.about} (${dim(x.data.size ?? b.size)} m wide, high, deep)`, tags: x.tags, files: { model: `models/${x.id}.glb` }, data: { size: b.size, ...x.data }, bytes: n, licence: b.licence, author: b.author, source: b.source }; }
  Object.assign(index, read(path.join(HERE, 'kits.json'), {}));
  for (const f of fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json') && f !== 'models.json')) for (const id of Object.keys(read(path.join(LIB, 'index', f)))) if (index[id]) { console.log(`left out "${id}": ${f} has it already`); delete index[id]; }
  fs.writeFileSync(path.join(LIB, 'index/models.json'), JSON.stringify(index, null, 1) + '\n');
  console.log(`${todo.length - bad.length} built in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${Object.keys(index).length} in the index, ${(bytes / 1e6).toFixed(1)} MB`); if (bad.length) console.log('FAILED\n' + bad.join('\n'));
}
