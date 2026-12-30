// The catalogue of movements for the command line: search in everyday words, what is known about each, the page of all of them. The records are in engine/src/people/moves/; what can be measured is read out of the recordings.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { MOVES, SETS } from '../../engine/src/people/moves/index.ts'; import { nearest } from '../../engine/src/core/errors.ts'; import { LIBRARY, quoted } from './library.mjs'; import { join } from './clips.mjs';
export { MOVES, SETS };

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

// ---------------------------------------------------------------------------------------------- search
const STOP = new Set('a an the of to on in at for with and or is are be was his her their its it he she they him them someone somebody person people npc npcs character characters that who while as by into onto from up down over off out one two some this do does doing make makes making let lets animation animations anim movement move moves clip pose action like when where what how i you me my your'.split(' '));
/** Words for the same thing. The first of a row is what the others count as. */
const SAME = ['car auto vehicle automobile sedan', 'police cop policeman policewoman officer sheriff', 'sofa couch settee', 'phone telephone cellphone mobile', 'boot trunk luggage', 'bonnet hood engine', 'gun pistol handgun revolver firearm', 'rifle shotgun', 'friend buddy pal mate', 'thief burglar robber', 'child kid boy girl', 'house home', 'chair seat', 'floor ground', 'wall fence', 'angry mad furious rage annoyed', 'scared afraid frightened terrified fear panic', 'sad unhappy depressed', 'happy glad joyful joy', 'tired sleepy exhausted', 'drunk tipsy wasted boozed', 'hurt injured wounded', 'talk speak chat converse', 'shout yell scream', 'look watch glance stare see', 'give hand pass offer', 'take grab get fetch', 'pick lift', 'put place lay', 'throw toss hurl', 'run sprint', 'walk stroll', 'sneak creep tiptoe', 'fight brawl', 'hit strike beat', 'kick boot', 'fall trip slip', 'shut close', 'open unlock', 'clean wash', 'dish plate', 'eat dine breakfast lunch dinner meal', 'drink sip', 'cook cooking stove', 'read reading', 'write note', 'type typing keyboard computer', 'dance dancing', 'crowd audience spectator', 'wood forest tree', 'monster creature bigfoot beast', 'camera camcorder film', 'photo photograph picture', 'bar pub', 'cold freeze freezing', 'warm heat', 'handshake shake', 'greet hello hi', 'bye goodbye farewell', 'dead die death corpse unconscious', 'sit seated', 'lie lay lying', 'bed sleep', 'guard sentry', 'soldier army military marine', 'arrest cuff handcuff', 'suspect criminal', 'grandma grandmother old elderly grandpa grandfather senior', 'dog', 'rain umbrella', 'bag suitcase', 'box crate package parcel', 'cup mug glass', 'tea coffee', 'beer wine whisky whiskey liquor', 'ball football soccer basketball', 'hammer nail', 'mechanic garage repair fix', 'garden yard leaves', 'shovel spade dig'];
const FIRST = new Map(); for (const row of SAME) { const l = row.split(' '); for (const w of l) FIRST.set(stem(w), [...(FIRST.get(stem(w)) ?? []), stem(l[0])]); }
/** The stem of a word, roughly: smoking, smokes, smoked and smoke are one. */
export function stem(w) {
  const odd = { lying: 'lie', lies: 'lie', laying: 'lay', dying: 'die', dies: 'die', tying: 'tie', running: 'run', ran: 'run', sat: 'sit', stood: 'stand', gave: 'give', took: 'take', fell: 'fall', leaves: 'leaf', knives: 'knife', dishes: 'dish', glasses: 'glass', stairs: 'stair', arguing: 'argu', argue: 'argu', argues: 'argu' }; if (odd[w]) return odd[w]; let s = w.replace(/'s$|'/g, ''); if (s.length < 4) return s;
  if (/[^aeiou]ies$/.test(s)) s = s.slice(0, -3) + 'y'; else if (/(?:s|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2); else if (/[^s]s$/.test(s)) s = s.slice(0, -1); if (/.{3}ing$/.test(s) || /[aeiouy].*ing$/.test(s) && s.length > 5) s = s.slice(0, -3); else if (/.{3}ed$/.test(s)) s = s.slice(0, -2); s = s.replace(/([bdfgmnprt])\1$/, '$1'); return s.length > 3 ? s.replace(/e$/, '') : s;
}
export const words = (t) => t.toLowerCase().replace(/[’`]/g, "'").split(/[^a-z0-9']+/).filter(Boolean), stems = (t) => words(t).map(stem);
let book = null;
/** For every movement, how much each word speaks for it. */
function index() {
  if (book) return book; const all = Object.entries(MOVES).map(([name, m]) => { const at = new Map(), add = (text, w) => { for (const s of stems(text)) { if (STOP.has(s)) continue; at.set(s, Math.max(at.get(s) ?? 0, w)); } }; add(SETS[m.set], 0.5); add((m.needs ?? ''), 0.9); add(m.also ?? '', 2.6); add(m.about, 2.2); add(name.replaceAll('_', ' '), 4); return { name, m, at, name_: stems(name.replaceAll('_', ' ')), text: ` ${stems(`${name.replaceAll('_', ' ')} . ${m.about} . ${m.also ?? ''}`).join(' ')} ` }; }), df = new Map(); for (const e of all) for (const s of e.at.keys()) df.set(s, (df.get(s) ?? 0) + 1);
  return (book = { all, idf: (s) => Math.log(1 + all.length / (1 + (df.get(s) ?? 0))) });
}
/** What fits best, first. Whole words, their stems and words for the same thing count, rare ones more than common ones; who has nearly all that was asked for goes before who has one word of it very well. */
export function searchMoves(asked, max = 8) {
  const { all, idf } = index(), q = words(asked), known = q.map(stem), core = known.map((s, i) => ({ s, w: STOP.has(q[i]) || STOP.has(s) ? 0.12 : /^(man|woman|guy|lady|men|women|girl|boy)$/.test(q[i]) ? 0.35 : 1 })); if (!core.length) return [];
  const hits = all.map((e) => {
    let sum = 0, got = 0, full = 0; for (const { s, w } of core) { const i = idf(s) * w; full += i; let best = e.at.get(s) ?? 0; for (const o of FIRST.get(s) ?? []) for (const [k, v] of e.at) if (k !== s && (FIRST.get(k) ?? []).includes(o)) best = Math.max(best, v * 0.72); if (!best && s.length > 3) for (const [k, v] of e.at) if (k.length > 3 && (k.startsWith(s) || s.startsWith(k))) best = Math.max(best, v * 0.6); sum += i * best; if (best) got += i * Math.min(1, best / 2); }
    for (let i = 1; i < core.length; i++) if (e.text.includes(` ${core[i - 1].s} ${core[i].s} `)) sum += 1.4 * (idf(core[i - 1].s) * core[i - 1].w + idf(core[i].s) * core[i].w) * 0.5; // two words that stand side by side in it too
    const named = e.name_.filter((s) => !STOP.has(s)), whole = named.length && named.every((s) => known.includes(s)); if (whole) sum += 2.2 * named.length; return { name: e.name, m: e.m, s: full ? sum * (0.35 + 0.65 * (got / full)) / Math.sqrt(full) : 0 };
  }).filter((h) => h.s > 0.4).sort((a, b) => b.s - a.s || a.name.localeCompare(b.name)); return hits.slice(0, max);
}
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
  if (m.needs) out.push(`  needs ${needsOf(m)}`); if (m.before) out.push(`  before it: ${list(m.before)}`); if (m.after) out.push(`  after it: ${list(m.after)}`); if (q.from) out.push(`  from: ${q.from}${q.licence ? ` (${q.licence})` : ''}`); return out.join('\n');
}
/** All of them, by set, a line each: `./gecam help moves`. */
export function page() {
  const n = Object.keys(MOVES).length, out = []; for (const [s, about] of Object.entries(SETS)) { const l = Object.entries(MOVES).filter(([, m]) => m.set === s); out.push(`\n**${s}** - ${about} (${l.length})`); for (const [name, m] of l) { const q = measured(name); out.push(`${name}: ${m.about.split(': ')[0]}${m.needs ? ` [${m.needs.replaceAll(' ', '+')}]` : ''}${m.code && (m.order || m.gait) ? ` ${m.code.replace(/^yield /, '')}` : ''}`); void q; } } return { n, text: out.join('\n') };
}

// ---------------------------------------------------------------------------------------------- what a page takes along
/** The recordings a game may play besides those that every page has: of each movement whose name stands in its source as a plain string, as for things of the library; and those the test run has seen. A source that takes the whole list, `MOVES`, gets all. */
export function playedBy(gameDir, noted = []) {
  const { text, words: said } = quoted(gameDir), all = /\bMOVES\b/.test(text.replace(/\/\/[^\n]*/g, '')), out = new Set(noted), add = (name) => { const m = MOVES[name]; if (!m) return; for (const c of [m.m, m.f, ...(m.then ?? []), ...(m.leaves ?? []), ...(m.ways ?? []).flat(), m.duet?.m, m.duet?.f]) if (c) out.add(c); for (const n of [m.duet?.then, m.catches]) if (n && !done.has(n)) { done.add(n); add(n); } }, done = new Set();
  for (const name of Object.keys(MOVES)) if (all || said.has(name) || said.has(`act:${name}`) || (MOVES[name].gait && said.has(MOVES[name].gait)) || MOVES[name].always) add(name); return out;
}
/** A pack of recordings with only some of them in it; null when none is left. */
export function trimmed(packed, keep) {
  const raw = zlib.inflateRawSync(packed), v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = v.getUint32(0, true), list = []; let o = 4; for (let i = 0; i < n; i++) { const h = v.getUint32(o, true), head = JSON.parse(raw.subarray(o + 4, o + 4 + h).toString()); o += 4 + h; const d = v.getUint32(o, true); if (keep.has(head.name)) list.push({ head, data: raw.subarray(o + 4, o + 4 + d) }); o += 4 + d; } return list.length ? zlib.deflateRawSync(join(list), { level: 9 }) : null;
}
