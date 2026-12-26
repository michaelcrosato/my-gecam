// Somebody made of blobs, from the maker's workshop into the library: ./gecam person (tools/person makes them, this lets games use them).
import fs from 'node:fs'; import path from 'node:path';
import { LIBRARY, ROOT } from './library.mjs';

export const WORKSHOP = process.env.GECAM_PERSON ?? path.join(ROOT, '.cache/person'), INDEX = path.join(LIBRARY, 'index/people.json');
/** The movements everybody can do. */
const NEEDS = ['motions_rocketbox', 'motions_100style', 'motions_cmu', 'motions_quaternius'], STOP = new Set('about with from that this over under their there very made into person somebody shirt'.split(' '));
/** Puts finished people into the library. Whoever was there as a model keeps name, voice, tags and what is said about him; the model stays beside the blobs, for it is the body he was made from. */
export function settle(ids) {
  const all = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  for (const id of ids) {
    const from = path.join(WORKSHOP, 'out', id), file = path.join(from, `${id}.blobs`), made = JSON.parse(fs.readFileSync(path.join(from, 'entry.json'), 'utf8'))[id], old = all[id], size = fs.statSync(file).size;
    fs.copyFileSync(file, path.join(LIBRARY, 'people', `${id}.blobs`));
    const tags = old?.tags ?? [...new Set(made.about.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w)).concat(made.data.sex === 'f' ? 'woman' : 'man');
    all[id] = { kind: 'person', about: old?.about ?? made.about, tags, files: { ...old?.files, blobs: `people/${id}.blobs` }, needs: old?.needs ?? NEEDS, data: { ...made.data, ...old?.data }, bytes: size, licence: 'MIT', author: made.author, source: made.source };
  }
  fs.writeFileSync(INDEX, `{\n${Object.entries(all).map(([id, it]) => `${JSON.stringify(id)}: ${JSON.stringify(it)}`).join(',\n')}\n}\n`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) { const ids = process.argv.slice(2); settle(ids); console.log(`In the library now: ${ids.join(', ')}`); }
