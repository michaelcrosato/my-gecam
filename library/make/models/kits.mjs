#!/usr/bin/env node
// Writes kits.json: which library things each building generator may ask for, with any seed and any documented option, and nothing else.
//   node library/make/models/kits.mjs [name ...]      then build.mjs --index puts them into library/index/models.json
// It does not read the generators' lists, it runs them (asks.mjs): lists change, and what a street needs a shop does not. About four minutes.
// Where some options need far less there are narrower kits beside the whole one: engine/src/place/buildings/kits.ts says which.
// Run it after every change of a list, a recipe or an option; tests/buildings-kits.test.ts says when it was forgotten.
import fs from 'node:fs'; import path from 'node:path';
import { asks, closure, drawn, items, KINDS, kitOf, KITS, NARROW } from './asks.mjs';
const FILE = path.join(import.meta.dirname, 'kits.json'), only = process.argv.slice(2), old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}, kits = {}, QUIET = 50;
for (const kind of KINDS) {
  const mine = KITS.filter(([, k]) => k === kind); if (only.length && !only.includes(kind)) { for (const [id] of mine) if (old[id]) kits[id] = old[id]; continue; }
  const found = new Map(mine.map(([id]) => [id, new Set(['grime'])])), t0 = performance.now(), says = []; let from = 0;
  // Each kit gets as many cases as it takes until nothing new has come up for a long while. Two of three let rare things happen often.
  // What a narrow kit finds belongs to the wide ones, too, and the other way round: every case counts for the kit its options name.
  for (const [id, , when] of mine) {
    let n = from, last = from; const all = found.get(id);
    for (; n - last < QUIET; n++) {
      const c = drawn(kind, n, when); let a; try { a = asks(kind, c.options, { ...c.at, often: n % 3 !== 0 }); } catch (e) { if (/has no room for/.test(e.message)) continue; throw new Error(`g.place.${kind}(${JSON.stringify(c.options)}): ${e.message}`, { cause: e }); }
      const name = kitOf(kind, c.options); for (const [k, set] of found) if (name === k || name.startsWith(k + ':')) for (const i of a) { if (k === id && !all.has(i)) last = n; set.add(i); }
    }
    from = n; says.push([id, n]);
  }
  for (const [id, , when] of mine) { const c = closure(found.get(id)), mb = [...c].reduce((s, i) => s + (items[i].bytes ?? 0), 0) / 1e6, given = Object.entries(when).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ');
    kits[id] = { kind: 'kit', hidden: true, about: `Everything g.place.${kind} may use${given ? ` with ${given}` : ''}`, needs: [...found.get(id)].sort(), files: {}, ...(!given && NARROW[kind] ? { data: { narrow: NARROW[kind] } } : {}), bytes: 0, licence: 'CC0-1.0', author: 'gecam', source: 'library/make/models/kits.mjs' };
    console.log(`${id.slice(6)}: ${c.size} things, ${mb.toFixed(1)} MB`); }
  console.log(`   ${from} cases, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
fs.writeFileSync(FILE, JSON.stringify(kits, null, 1) + '\n');
