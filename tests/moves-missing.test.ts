// What nobody can do yet is said so, with its reason, before what is nearest is shown; and never of anything that is there.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { ASKED } from '../engine/src/people/moves/asked.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
import { missing, MISSING, WHY } from '../tools/moves/missing.mjs';
import { LIBRARY } from '../tools/moves/things.ts';

const ROOT = path.join(import.meta.dirname, '..'), ROWS = MISSING as readonly { what: string; why: string; like: string }[];
describe('what nobody can do yet', () => {
  test('has a reason each, and is found by a question that means it', () => {
    for (const m of ROWS) { assert.ok(m.why in WHY, `${m.what}: no reason "${m.why}"`); assert.equal(missing(m.like)?.what, m.what, `"${m.like}"`); } assert.equal(new Set(ROWS.map((m) => m.what)).size, ROWS.length);
  });
  test('is never said of what is there: not of a name, of what one sees, nor of any phrase by which people ask for it', () => {
    const wrong: string[] = [], ask = (name: string, q: string): void => { const m = missing(q); if (m) wrong.push(`${name}: "${q}" is answered with "nobody can: ${m.what}"`); };
    for (const [name, m] of Object.entries(MOVES)) { ask(name, name.replaceAll('_', ' ')); ask(name, m.about); for (const p of (ASKED[name] ?? '').split('|')) ask(name, p.trim()); }
    for (const x of JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'moves-questions.json'), 'utf8')) as { q: string; best: string[] }[]) if (x.best.length) ask(x.best[0]!, x.q); assert.deepEqual(wrong, []);
  });
  test('waits for a thing only as long as it is not in the library', () => {
    const things: Record<string, string> = { 'breaks up the road with a jackhammer': 'jackhammer', welds: 'welding', 'plays the accordion': 'accordion', 'plays cards, deals them, plays chess': 'playing_cards' }, waits = ROWS.filter((m) => m.why === 'thing').map((m) => m.what);
    assert.deepEqual(waits.sort(), Object.keys(things).sort(), 'name the thing here as well'); for (const [what, id] of Object.entries(things)) assert.ok(!Object.keys(LIBRARY).some((k) => k.startsWith(id)), `${id} is in the library now: ${what} waits for nothing any more`);
  });
  test('is said by ./gecam find, with what is nearest', () => {
    const says = (q: string): string => execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools/gecam.mjs'), 'find', q, '--kind', 'move', '--max', '3'], { encoding: 'utf8' }); const no = says('plays the violin'); assert.match(no, /^Nobody here can do that yet: plays the violin.*\. No free recording .*The nearest:\n\w+/); assert.doesNotMatch(says('waves goodbye'), /Nobody here/);
  });
});
