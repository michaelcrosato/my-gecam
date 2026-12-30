// Raw clips -> when each foot stands on the ground, and which clips loop by themselves. pack_motions.mjs reads the result.
//   node <repo>/library/make/people/contacts.mjs tmp/rawclips,tmp/rawfinal out/contacts.json
import fs from 'node:fs'; import path from 'node:path'; import { readRaw } from './lib/rawclip.mjs'; import { measure } from './lib/contacts.mjs';
const [dirs, out] = process.argv.slice(2), index = {}, wanted = Object.values(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'motions.json'), 'utf8'))).flatMap((p) => Object.keys(p.clips));
for (const name of wanted) { const dir = dirs.split(',').find((d) => fs.existsSync(`${d}/${name}.json`)); if (!dir) { console.log('missing', name); continue; } index[name] = measure(readRaw(`${dir}/${name}`), name); }
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(index)); console.log(Object.keys(index).length, 'clips measured');
