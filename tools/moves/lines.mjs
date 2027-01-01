#!/usr/bin/env node
// Writes games/backlot/lines.ts: the lines of code of the catalogue (`code` in the records of engine/src/people/moves) as functions, so that BACKLOT runs on its spots exactly what it writes on its slates.
//   node tools/moves/lines.mjs            after a change of a record; tests/moves.test.ts says when it was forgotten
// Places in a line are those of the bare stage, `[0, -6]`: here they become `at(0, -6)`, a place as far from the middle of the spot. So do headings (`turn`), what it sets up itself (`add`: turned like the spot, upon the table there is, gone before the next take),
// what the spot has of its own by the same name (`own`), and the wall that stands 0.675 m before him on the bare stage (`wallAt`: where this spot has one).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { MOVES } from '../../engine/src/people/moves/index.ts'; import { HOME } from './home.ts'; import { codeOf, namesIn } from './stage.ts';
const FILE = path.join(import.meta.dirname, '../../games/backlot/lines.ts');
/** What a line may be about; anything else it names is JavaScript's own. */
export const NAMES = ['joe', 'june', 'walt', 'ruiz', 'kowal', 'dale', 'creature', 'chair', 'chair2', 'stretcher', 'stool', 'sofa', 'bench', 'bed', 'table', 'counter', 'rail', 'wall', 'window', 'stairs', 'door', 'car', 'box', 'house', 'deck', 'g', ...Object.keys(HOME).filter((n) => !['window', 'bed'].includes(n))];
/** A line of the bare stage as it is run on a spot. */
export function onSpot(code, m = {}) {
  const N = '(-?[\\d.]+)', re = (a) => new RegExp(a, 'g'), moved = !!(m.shoves || m.takes || m.lays || m.works || m.over); // what is pushed, lifted, worked on has to be a thing: a mark for one will not do
  let s = code.replace(/\s*\/\/ [^\n]*$/, '') /* what is remarked behind it */.replace(re(`\\.position\\.set\\(${N}, ${N}, ${N}\\)`), '.position.copy(at($1, $3, $2))').replace(re(`\\.heading = ${N}`), '.heading = turn($1)').replace(re(`\\.position\\.y = ${N}`), '.position.y = at(0, 0, $1).y') /* upon what stands there, be the floor as high as it likes */.replace(/const (\w+) = (g\.props\.add\()?/g, (_, n, adds) => `const ${n} = own('${n}'${code.includes(`${n}.userData.work`) ? `, ${!!(adds && moved)}, true` : adds && moved ? ', true' : ''}) ?? ${adds ?? ''}`).replace(/g\.props\.add\(/g, 'add(');
  s = s.replace(/\bact\('sit_table'\)/g, "act('sit_table', { on: chair })"); // the chair this spot has, and the way round it stands: by himself he looks for one within a step or two, and at a round table with a pole he took it for its back
  if (/\bwall\b/.test(m.needs ?? '')) s = s.replace(re(`on: \\[${N}, 0\\.675\\]`), 'on: wallAt($1)');
  return s.replace(re(`(world\\(|of )?\\[\\s*${N}\\s*,\\s*${N}\\s*(?:,\\s*${N}\\s*)?\\]`), (all, its, x, y, z) => (its ? all : z === undefined ? `at(${x}, ${y})` : `at(${x}, ${z}, ${y})`)); // a place in the space of a door or a car stays one
}
export function lines() {
  const out = []; for (const [name, m] of Object.entries(MOVES)) { if (m.none) continue; const code = codeOf(name, m), used = namesIn(code).filter((n) => NAMES.includes(n) && !new RegExp(`\\b(?:const|let)\\b[^;]*\\b${n}\\s*=[^=]`).test(code)), /* what the line itself makes is its own */ placed = onSpot(code, m), its = [...(/\bchair\b/.test(placed) && !used.includes('chair') ? ['chair'] : []), ... ['at', 'turn', 'add', 'own', 'wallAt'].filter((n) => new RegExp(`(?<![.\\w])${n}\\(`).test(placed))], still = used.filter((n) => new RegExp(`\\b${n}\\b`).test(placed)); out.push(`  ${/^[a-z_]\w*$/.test(name) ? name : JSON.stringify(name)}: function* ({ ${[...still, ...its].join(', ')} }: any) { ${placed}; },`); }
  return `// Written by tools/moves/lines.mjs from the records in engine/src/people/moves: do not change it here.\n/** The line of code of every movement, run on a spot of the lot. */\nexport const LINES: Record<string, (stage: any) => Generator<any, void, any>> = {\n${out.join('\n')}\n};\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { fs.writeFileSync(FILE, lines()); console.log(FILE, Object.keys(MOVES).length, 'movements'); }
