// The catalogue is whole: every recording our people have, every call a game can give them and every habit is a movement in it, and so to be seen in BACKLOT (tests/backlot.test.ts), or tools/moves/spare.mjs says what to look for instead, and why.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { HABITS } from '../engine/src/people/habits.ts';
import { type Move, MOVES } from '../engine/src/people/moves/index.ts';
import { clips, load } from '../tools/moves/bench.ts';
import { CALLS, RECORDINGS } from '../tools/moves/spare.mjs';
import { codeOf } from '../tools/moves/stage.ts';

const PEOPLE = path.join(import.meta.dirname, '../engine/src/people'), all = Object.entries(MOVES), codes = all.map(([n, m]) => codeOf(n, m)), rows = RECORDINGS as readonly { by?: string; instead?: string; of: string; why?: string }[], calls = CALLS as Record<string, { shows?: string; none?: string }>;
const recordings = (m: Move): string[] => [m.m, m.f, ...(m.then ?? []), ...(m.leaves ?? []), ...(m.rests ?? []), ...(m.ways ?? []).flat(), ...((m as { enters?: string[][] }).enters ?? []).flat(), m.duet?.m, m.duet?.f].filter((x): x is string => !!x);
/** What a game may call on a person, and what it may set: the members of `interface Person`, wherever it is declared. */
const told = (): { calls: string[]; sets: string[] } => {
  const calls = new Set<string>(), sets = new Set<string>();
  for (const f of ['../contract.ts', 'index.ts']) for (const [, indent, body] of fs.readFileSync(path.join(PEOPLE, f), 'utf8').matchAll(/^( *)(?:export )?interface Person \{\n([\s\S]*?)\n\1\}/gm)) for (const line of body!.split('\n')) { const m = new RegExp(`^${indent}  (readonly )?(\\w+)(\\(|\\??:)`).exec(line); if (m) if (m[3] === '(') calls.add(m[2]!); else if (!m[1]) sets.add(m[2]!); }
  return { calls: [...calls], sets: [...sets] };
};

describe('the catalogue is whole', () => {
  test('every recording of the library is in it, or it is said where one sees it and what has taken its place', async () => {
    await load(); const there = new Set([...clips.values()].flat().map((c) => c.name)), named = new Set(all.flatMap(([, m]) => recordings(m))), spare = new Map(rows.flatMap((r) => r.of.split(' ').map((n) => [n, r] as const))); assert.ok(there.size > 1300, `only ${there.size} recordings`);
    assert.deepEqual([...there].filter((n) => !named.has(n) && !spare.has(n)), [], 'write a record for it in engine/src/people/moves, or a line in tools/moves/spare.mjs');
    assert.deepEqual([...spare.keys()].filter((n) => !there.has(n) || named.has(n)), [], 'these lines of tools/moves/spare.mjs are true no longer');
    const engine = fs.readdirSync(PEOPLE).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(PEOPLE, f), 'utf8')).join('\n'); for (const r of rows) { assert.ok(MOVES[(r.by ?? r.instead)!], `${r.of}: there is no movement "${r.by ?? r.instead}"`); if (r.by) { assert.ok(r.why, r.of); for (const n of r.of.split(' ')) assert.ok(new RegExp(`\\b${n}\\b`).test(engine), `the engine does not play ${n} by itself`); } }
  });
  test('every call that somebody understands is in it, or there is nothing to see', () => {
    const { calls: does, sets } = told(), says = (n: string, set: boolean): boolean => codes.some((c) => new RegExp(set ? `\\.${n}\\s*=[^=]` : `\\.${n}\\(`).test(c)); assert.ok(does.length > 25 && sets.length > 7, `${does.length} calls, ${sets.length} to set`);
    assert.deepEqual([...does.filter((n) => !says(n, false)), ...sets.filter((n) => !says(n, true))].filter((n) => !calls[n]), [], 'write a record whose line of code says it, or a line in tools/moves/spare.mjs');
    assert.deepEqual(Object.keys(calls).filter((n) => !(does.includes(n) || sets.includes(n)) || says(n, sets.includes(n))), [], 'these lines of tools/moves/spare.mjs are true no longer'); for (const [n, c] of Object.entries(calls)) assert.ok(c.shows ? MOVES[c.shows] : c.none, n);
  });
  test('whatever somebody can be doing for good is in it', () => assert.deepEqual(Object.keys(HABITS).filter((h) => !MOVES[h]), []));
});
