// Whoever says in his own words what he wants to see finds the movement: more than five hundred questions of people who did not know the catalogue, with the answers that others found right (tests/moves-questions.json), and what every movement needs so that it can be found.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { describe, test } from 'node:test';
import { ASKED } from '../engine/src/people/moves/asked.ts'; import { MOVES } from '../engine/src/people/moves/index.ts'; import { Meaning } from '../engine/src/people/moves/meaning.ts'; import { searchMoves, understand } from '../engine/src/people/moves/search.ts';

const questions = JSON.parse(fs.readFileSync(new URL('./moves-questions.json', import.meta.url), 'utf8')) as { q: string; best: string[]; good: string[] }[], meaning = new Meaning(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(new URL('../library/words/meanings.bin', import.meta.url)))));
const grade = (): { three: number; five: number; lost: string[] } => { let three = 0, five = 0; const lost: string[] = []; for (const { q, best, good } of questions) { const l = searchMoves(q, 5).map((h) => h.name), want = new Set(best.length ? best : good), will = new Set([...best, ...good]); if (l.slice(0, 3).some((n) => want.has(n))) three++; else lost.push(`${q}: ${l.slice(0, 3).join(' ')} instead of ${[...want].slice(0, 3).join(' ')}`); if (l.some((n) => will.has(n))) five++; } return { three: three / questions.length, five: five / questions.length, lost }; };

describe('a movement is found in everyday words', () => {
  test('exactly it is among the first three for nearly every question, and something that will do among the first five', () => {
    understand(meaning); const g = grade(); assert.ok(g.three > 0.95, `only ${(g.three * 100).toFixed(1)} %: ${g.lost.join('; ')}`); assert.ok(g.five > 0.98, `${(g.five * 100).toFixed(1)} %`);
  });
  test('also where nobody has said what words mean: a page that does not bring the table along', () => { understand(null); const g = grade(); assert.ok(g.three > 0.9, `only ${(g.three * 100).toFixed(1)} %`); understand(meaning); });
  test('every movement says how people ask for it, and nothing is asked for that is not there', () => {
    assert.deepEqual(Object.keys(ASKED).filter((n) => !MOVES[n]), []); assert.deepEqual(Object.entries(MOVES).filter(([n, m]) => !m.none && (ASKED[n] ?? '').split('|').filter((p) => p.trim()).length < 6).map(([n]) => n), [], 'six phrases at least, in engine/src/people/moves/asked.ts');
  });
  test('each is found by what one sees of it', () => { const lost = Object.entries(MOVES).filter(([n, m]) => !m.none && !searchMoves(m.about, 5).some((h) => h.name === n)).map(([n]) => n); assert.ok(lost.length < Object.keys(MOVES).length * 0.01, lost.join(' ')); });
  test('nonsense is not sure of itself', () => { for (const q of ['quantum physics', 'xqzt', 'the of a']) assert.ok((searchMoves(q, 1)[0]?.s ?? 0) < 16, q); });
  test('an answer comes while one types', () => { searchMoves('wave'); const t = performance.now(); for (const { q } of questions) searchMoves(q, 14, true); assert.ok((performance.now() - t) / questions.length < 25); });
});
