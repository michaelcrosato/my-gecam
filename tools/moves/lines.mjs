#!/usr/bin/env node
// Writes games/backlot/lines.ts: the lines of code of the catalogue (`code` in the records of engine/src/people/moves) as functions, so that BACKLOT runs on its spots exactly what it writes on its slates.
//   node tools/moves/lines.mjs            after a change of a record; tests/moves.test.ts says when it was forgotten
// Places in a line are those of the bare stage, `[0, -6]`: here they become `at(0, -6)`, a place as far from the middle of the spot.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { MOVES } from '../../engine/src/people/moves/index.ts'; import { HOME } from './home.ts'; import { codeOf, namesIn } from './stage.ts';
const FILE = path.join(import.meta.dirname, '../../games/backlot/lines.ts');
/** What a line may be about; anything else it names is JavaScript's own. */
export const NAMES = ['joe', 'june', 'walt', 'ruiz', 'kowal', 'dale', 'creature', 'chair', 'chair2', 'stretcher', 'stool', 'sofa', 'bench', 'bed', 'table', 'counter', 'rail', 'wall', 'window', 'stairs', 'door', 'car', 'box', 'house', 'g', ...Object.keys(HOME).filter((n) => !['window', 'bed'].includes(n))];
export function lines() {
  const out = []; for (const [name, m] of Object.entries(MOVES)) { if (m.none) continue; const code = codeOf(name, m), used = namesIn(code).filter((n) => NAMES.includes(n) && !new RegExp(`\\b(?:const|let)\\b[^;]*\\b${n}\\s*=[^=]`).test(code)), /* what the line itself makes is its own */ placed = code.replace(/\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+)\s*)?\]/g, (_, x, y, z) => (z === undefined ? `at(${x}, ${y})` : `at(${x}, ${z}, ${y})`)), any = placed !== code; out.push(`  ${/^[a-z_]\w*$/.test(name) ? name : JSON.stringify(name)}: function* ({ ${[...used, ...(any ? ['at'] : [])].join(', ')} }: any) { ${placed}; },`); }
  return `// Written by tools/moves/lines.mjs from the records in engine/src/people/moves: do not change it here.\n/** The line of code of every movement, run on a spot of the lot. */\nexport const LINES: Record<string, (stage: any) => Generator<any, void, any>> = {\n${out.join('\n')}\n};\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { fs.writeFileSync(FILE, lines()); console.log(FILE, Object.keys(MOVES).length, 'movements'); }
