#!/usr/bin/env node
// Writes kits.json: which library things each building generator may use. It reads the generators' own sources, so nothing has to be listed twice.
//   node library/make/models/kits.mjs      then build.mjs --index puts them into library/index/models.json
import fs from 'node:fs'; import path from 'node:path';
const HERE = import.meta.dirname, LIB = path.resolve(process.env.GECAM_LIBRARY ?? path.join(HERE, '../..')), SRC = path.join(LIB, '../engine/src/place/buildings');
const known = new Set(fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8')))).filter((i) => !i.startsWith('place:')));
const ids = (f) => new Set([...fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/'([a-z][a-z0-9_]+)'/g)].map((m) => m[1]).filter((i) => known.has(i)));
/** Files a generator reaches through its imports. */
const reach = (f, seen = new Set()) => { if (seen.has(f)) return seen; seen.add(f); for (const m of fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/from '\.\/([\w-]+\.ts)'/g)) reach(m[1], seen); return seen; };
const index = fs.readFileSync(path.join(SRC, 'index.ts'), 'utf8'), names = /export const buildings = \{([^}]*)\}/.exec(index)[1].match(/\w+/g), kits = {};
for (const n of names) { const f = new RegExp(`import \\{[^}]*\\b${n}\\b[^}]*\\} from '\\./([\\w-]+\\.ts)'`).exec(index)[1], needs = new Set(['grime']); for (const x of reach(f)) for (const i of ids(x)) needs.add(i); if (reach(f).has('outside.ts')) needs.add('place:trees'); kits['place:' + n] = { kind: 'kit', hidden: true, about: `Everything g.place.${n} may use`, needs: [...needs].sort(), files: {}, bytes: 0, licence: 'CC0-1.0', author: 'gecam', source: 'library/make/models/kits.mjs' }; }
fs.writeFileSync(path.join(HERE, 'kits.json'), JSON.stringify(kits, null, 1) + '\n'); console.log(Object.entries(kits).map(([k, v]) => `${k} ${v.needs.length}`).join(', '));
