// The catalogue of movements for the command line: search in everyday words, what is known about each, the page of all of them. The records are in engine/src/people/moves/; what can be measured is read out of the recordings.
import fs from 'node:fs'; import path from 'node:path'; import { promisify } from 'node:util'; import zlib from 'node:zlib';
import { MOVES, SETS } from '../../engine/src/people/moves/index.ts'; import { listsOf } from '../../engine/src/people/moves/heard.ts'; import { searchMoves as find, stem, understand, words } from '../../engine/src/people/moves/search.ts'; import { Meaning } from '../../engine/src/people/moves/meaning.ts'; import { nearest } from '../../engine/src/core/errors.ts'; import { LIBRARY, movesIn, quoted } from './library.mjs'; import { join } from './clips.mjs';
let knows = false;
/** What fits best, first; with what words mean. */
export function searchMoves(asked, max, typing) { if (!knows) { knows = true; understand(new Meaning(zlib.inflateRawSync(fs.readFileSync(path.join(LIBRARY, 'words/meanings.bin'))))); } return find(asked, max, typing); }
export { MOVES, SETS, stem, words };

let packs = null;
/** Every recording: seconds, whether it goes round, metres it travels, whose it is. */
export function recordings() {
  if (packs) return packs; packs = new Map(); const dir = path.join(LIBRARY, 'clips'), index = JSON.parse(fs.readFileSync(path.join(LIBRARY, 'index/people.json'), 'utf8'));
  for (const it of Object.values(index)) { if (it.kind !== 'motions') continue; const raw = zlib.inflateRawSync(fs.readFileSync(path.join(dir, '..', it.files.data))), v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = v.getUint32(0, true); let o = 4; for (let i = 0; i < n; i++) { const h = v.getUint32(o, true), head = JSON.parse(raw.subarray(o + 4, o + 4 + h).toString()); o += 4 + h; o += 4 + v.getUint32(o, true); packs.set(head.name, { seconds: (head.n - 1) / head.fps, loop: !!head.loop, travels: head.v * ((head.n - 1) / head.fps), gait: head.use === 'gait', author: it.author, licence: it.licence }); } }
  return packs;
}
/** What was measured on the recordings a movement is made of. */
export function measured(name) {
  const m = MOVES[name], R = recordings(), a = m.m && R.get(m.m), b = m.f && R.get(m.f), long = (c) => (c ? (Math.min(m.to ?? c.seconds, c.seconds) - (m.from ?? 0)) / (m.speed ?? 1) : null), secs = m.keys ? m.keys.seconds : long(a);
  return { seconds: secs === null ? null : +secs.toFixed(1), loops: !!(m.loops || a?.loop), stays: !!m.stays, travels: m.travels && a ? +a.travels.toFixed(1) : 0, from: m.keys && !m.m ? 'set by hand' : a?.author ?? null, licence: a?.licence ?? null, both: !!(a && b) };
}
export const codeOf = (name) => { const m = MOVES[name]; return m.code ?? (/partner/.test(m.needs ?? '') ? `june.act('${name}', { with: joe })` : `joe.act('${name}')`); };

/** The names nearest to one that does not exist. */
export const near = (name) => { const l = nearest(name, Object.keys(MOVES), 3); return l.length ? l : searchMoves(name.replaceAll('_', ' '), 3).map((h) => h.name); };

// ---------------------------------------------------------------------------------------------- telling
const NEEDS = { partner: 'somebody else', thing: 'a thing', weapon: 'a weapon', seat: 'a seat', table: 'a table', door: 'a door', car: 'a car', wall: 'a wall', stairs: 'stairs', rail: 'a rail or counter', creature: 'a creature', house: 'a house', ladder: 'a ladder', bed: 'a bed', fire: 'a fire', window: 'a window', furniture: 'furniture', fence: 'a fence' };
export const needsOf = (m) => (m.needs ?? '').split(' ').filter(Boolean).map((n) => NEEDS[n] ?? `a ${n}`).join(' and ');
/** What it is, in one row: what one sees, how long, what it needs, the line of code. */
export function row(name, { code = true, wide = 24 } = {}) {
  const m = MOVES[name], q = measured(name), facts = [m.stance || q.stays || m.leans ? 'stays' : q.loops && !m.gait && !m.order ? 'loops' : q.seconds && !m.gait && !m.order ? `${q.seconds} s` : '', m.needs ? `needs ${needsOf(m)}` : ''].filter(Boolean).join(', ');
  return `${name.padEnd(wide)} ${m.about}${facts ? ` (${facts})` : ''}${code ? `\n${' '.repeat(wide + 1)}${codeOf(name)}` : ''}`;
}
/** Everything about one. */
export function card(name) {
  const m = MOVES[name], q = measured(name), list = (l) => (l ?? '').split(' ').filter(Boolean).join(', '), out = [`${name} (${m.set}): ${m.about}`, `  ${codeOf(name)}`];
  const how = [q.seconds && !m.gait && !m.order ? `${q.seconds} s` : '', m.stance || q.stays ? 'stays until the next order' : q.loops && !m.gait ? 'goes round: { loop: true } or { seconds: 12 }' : '', q.travels > 0.3 && !m.gait ? `moves ${q.travels} m along the ground` : '', m.upper ? 'only the upper body: also while he walks or sits' : '', m.thing ? `brings ${m.thing} along if the hand is empty` : ''].filter(Boolean); if (how.length) out.push(`  ${how.join('; ')}`);
  const heard = [...new Set(listsOf(m).flat().map((q) => q[1]))]; if (heard.length) out.push(`  one hears: ${heard.join(', ').replaceAll('_', ' ')} ({ silent: true } leaves it out)`); if (m.needs) out.push(`  needs ${needsOf(m)}`); if (m.before) out.push(`  before it: ${list(m.before)}`); if (m.after) out.push(`  after it: ${list(m.after)}`); if (q.from) out.push(`  from: ${q.from}${q.licence ? ` (${q.licence})` : ''}`); return out.join('\n');
}
/** All their names, by set: `./gecam help moves`. A thousand of them with a line each would be more than anybody wants to read: one set at a time says what one sees and gives the line of code, `./gecam help moves kitchen`. */
export function page(sets = []) {
  const all = Object.entries(MOVES), of = (s) => all.filter(([, m]) => m.set === s), out = []; if (!sets.length) for (const [s, about] of Object.entries(SETS)) out.push(`**${s}** (${of(s).length}), ${about}: ${of(s).map(([n]) => n).join(' ')}\n`);
  for (const s of sets) { out.push(`\n**${s}** - ${SETS[s]} (${of(s).length}). \`[needs]\` what has to be there; a line of code where it is not \`joe.act('<name>')\`.`); for (const [name, m] of of(s)) out.push(`${name}: ${m.about}${m.needs ? ` [${m.needs.replaceAll(' ', '+')}]` : ''}${m.code && codeOf(name).replace(/^yield /, '') !== `joe.act('${name}')` ? ` ${m.code.replace(/^yield /, '')}` : ''}`); } return { n: all.length, text: out.join('\n') };
}

// ---------------------------------------------------------------------------------------------- what a page takes along
/** The recordings a game may play besides those that every page has: of each movement it may play (`movesIn`), and those the test run has seen. `parts`: what that run has come by, a sea for example, however the source calls it. */
export function playedBy(gameDir, noted = [], parts = []) {
  const out = new Set(noted), said = quoted(gameDir); for (const id of parts) if (id.startsWith('place:')) said.words.add(id); for (const n of movesIn(said)) { const m = MOVES[n]; for (const c of [m.m, m.f, ...(m.then ?? []), ...(m.leaves ?? []), ...(m.rests ?? []), ...(m.ways ?? []).flat(), ...(m.enters ?? []).flat(), m.duet?.m, m.duet?.f]) if (c) out.add(c); if (m.keyboard || /\btable\b/.test(/\bseat\b/.test(m.needs ?? '') ? m.needs : '')) for (const k of ['leave_table', 'leave_table_right']) { out.add(MOVES[k].m); out.add(MOVES[k].f); } /* there one gets up to the side */ }
  for (const c of recordings().keys()) if (c.startsWith('own_')) out.add(c); /* the engine's own: how people stand, sit and talk by themselves */ return out;
}
const deflate = promisify(zlib.deflateRaw);
/** Whose recordings a page owes that has no pack of theirs: some clips are joined out of two people's work and lie with the first (`also` in the index says which). */
export const owed = (item, keep) => [...new Set(Object.entries(item.data?.also ?? {}).filter(([clip]) => keep.has(clip)).flatMap(([, whose]) => whose))].map((s) => `motions_more_${s}`);
/** A pack of recordings with only some of them in it; null when none is left. Several at a time are packed side by side. */
export async function trimmed(packed, keep) {
  const raw = zlib.inflateRawSync(packed), v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = v.getUint32(0, true), list = []; let o = 4; for (let i = 0; i < n; i++) { const h = v.getUint32(o, true), head = JSON.parse(raw.subarray(o + 4, o + 4 + h).toString()); o += 4 + h; const d = v.getUint32(o, true); if (keep.has(head.name)) list.push({ head, data: raw.subarray(o + 4, o + 4 + d) }); o += 4 + d; } return list.length ? deflate(join(list), { level: 9 }) : null;
}
