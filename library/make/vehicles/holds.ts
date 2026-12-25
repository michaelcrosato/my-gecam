// Works out how hands hold every wheel, gear lever and grip of the library, so that no game has to (40 ms each). Run after grips.mjs, arms.mjs and crew.mjs.
//   node library/make/vehicles/holds.ts
// Writes engine/src/vehicles/holds.ts. tests/vehicles-hands.test.ts says when it is out of date.
import fs from 'node:fs'; import path from 'node:path';
import { type HandSkin, known, pack, skinOf } from '../../../engine/src/vehicles/grip.ts';
import { onKnob, onRim, WAYS, wheelOf } from '../../../engine/src/vehicles/hands.ts';
import { HOLDS } from '../../../engine/src/vehicles/holds.ts';
import { handsOf, onBar } from '../../../engine/src/vehicles/sitter.ts';
import { arm, figure, index, shapes } from './models.ts';

for (const k in HOLDS) delete HOLDS[k]; const skins = new Map<string, HandSkin>(), t0 = performance.now();
for (const id in index) if (index[id].kind === 'sleeve') skins.set(id, skinOf(await arm(id))); else if (index[id].kind === 'crew') skins.set(id, handsOf(await figure(id)));
console.log([...skins].map(([k, s]) => `${k}: ${s.kind}`).join(', '));
for (const id in index) {
  const { data: d, needs = [] } = index[id]; if (!d?.steering && !d?.grips) continue; const who = (needs as string[]).filter((n) => skins.has(n)).map((n) => skins.get(n)!), rim = d.steering && wheelOf((await shapes(id)).get('steering')!, d.steering.at, d.steering.axis).rim;
  for (const s of who) { if (rim) for (let w = 0; w < WAYS.length; w++) onRim(s, rim, w); if (d.lever) onKnob(s, d.lever.r); if (d.grips) onBar(s, d.grips.r, d.grips.half); }
}
const out = path.resolve(import.meta.dirname, '../../../engine/src/vehicles/holds.ts'), head = fs.readFileSync(out, 'utf8').split('\n')[0];
fs.writeFileSync(out, `${head}\nexport const HOLDS: Record<string, string> = {\n${[...known].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, g]) => `  '${k}': '${pack(g)}',`).join('\n')}\n};\n`); console.log(known.size, 'holds', fs.statSync(out).size, 'bytes', ((performance.now() - t0) / 1000).toFixed(1), 's');
