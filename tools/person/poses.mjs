// Moments of the engine's recorded movements, for looking at a person in them.
//   node poses.mjs <file.json> m_idle_neutral_01@0.5 m_walk_neutral@0.4 ...      writes for each the turns of all joints and the way of the hips
//   node poses.mjs list                                                          what there is
import fs from 'node:fs'; import path from 'node:path';
import { inflate, readPack } from '../../engine/src/people/clips.ts'; import { N } from '../../engine/src/people/rig.ts';
const dir = path.resolve(import.meta.dirname, '../../library/clips'), clips = [], [to, ...asked] = process.argv.slice(2);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.motions'))) clips.push(...readPack(await inflate(new Uint8Array(fs.readFileSync(path.join(dir, f))))));
if (!to || to === 'list') { for (const c of clips) console.log(`${c.name}  ${c.seconds.toFixed(1)} s${c.loop ? ', loops' : ''}`); process.exit(); }
const out = {};
for (const a of asked) {
  const [name, t = '0'] = a.split('@'), c = clips.find((x) => x.name === name); if (!c) { console.error(`there is no movement "${name}": node poses.mjs list`); process.exit(2); }
  const q = new Float32Array(N * 4), hips = [0, 0, 0]; c.sample(+t, 1, q); c.hips(+t, 1, 1, hips);
  for (let i = 0; i < N; i++) if (!(Math.hypot(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]) > 0.1)) q.set([0, 0, 0, 1], i * 4);
  out[a] = { q: [...q].map((v) => +v.toFixed(5)), hips: hips.map((v) => +v.toFixed(5)), hip: c.hip };
}
fs.writeFileSync(to, JSON.stringify(out));
