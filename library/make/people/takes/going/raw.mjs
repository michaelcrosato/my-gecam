// What the recordings of this folder begin with, on our skeleton. Whatever is missing in the work folder is fetched from where it is free to have, and converted: CMU (http://mocap.cs.cmu.edu, free for all uses, from its BVH mirror), 100STYLE (CC BY 4.0, https://zenodo.org/records/8127870), Microsoft Rocketbox (MIT).
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { readRaw, writeRaw } from '../../lib/rawclip.mjs'; import { fromPack } from '../take.mjs';
const PEOPLE = path.resolve(import.meta.dirname, '../..'), KEPT = 'tmp/going', run = (cmd, ...a) => execFileSync(cmd, a, { stdio: ['ignore', 'ignore', 'inherit'] });
/** A piece of CMU or 100STYLE; `job` as retarget.mjs takes it. */
export function cut(job) {
  if (job.set === 'cmu') { const f = `dl/cmu/bvh/${job.file}.bvh`; if (!fs.existsSync(f)) run('curl', '-sSf', '-A', 'gecam-library/1.0', '--create-dirs', '-o', f, `https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/${job.file.split('_')[0].padStart(3, '0')}/${job.file}.bvh`); }
  else { const l = [job.file, 'Neutral_ID' /* how the actor stands, which retarget.mjs takes for upright */].filter((f) => !fs.existsSync(`dl/100style/${f}.bvh`)); if (l.length) run('node', path.join(PEOPLE, 'zip_range.mjs'), 'https://zenodo.org/api/records/8127870/files/100STYLE.zip/content', 'get', 'dl/100style', `^100STYLE/[^/]+/(${l.join('|')})\\.bvh$`); }
  fs.mkdirSync(KEPT, { recursive: true }); const list = `${KEPT}/${job.name}.job.json`; fs.writeFileSync(list, JSON.stringify([job])); run('node', path.join(PEOPLE, 'retarget.mjs'), list, KEPT); fs.unlinkSync(list); return readRaw(`${KEPT}/${job.name}`);
}
/** Where a recording of Rocketbox lies. Those that lead somewhere are in its folder `xyz`. */
export function box(name) {
  for (const d of ['tmp/rbx', 'tmp/rawclips']) if (fs.existsSync(`${d}/${name}.json`)) return `${d}/${name}`;
  const f = `Assets/Animations/all_animations_max_motextr_xyz/${name}.max.fbx`; run('git', '-C', 'dl/rocketbox', 'checkout', '-q', 'HEAD', '--', f); run('blender', '-b', '--factory-startup', '-noaudio', '--python', path.join(PEOPLE, 'extract_clip.py'), '--', 'tmp/rbx', 'tmp/binds.json', `dl/rocketbox/${f}`); return `tmp/rbx/${name}`;
}
/** A recording of another set, as it lies in the packs; `credit`: whose it is, for more.mjs names everybody a clip owes. */
export async function packed(name, credit) { const { c } = await fromPack(name), to = `${KEPT}/${name}`; fs.mkdirSync(KEPT, { recursive: true }); writeRaw(to, { ...c, room: undefined, source: c.source.replace(/^more_/, ''), credit }); return to; }
