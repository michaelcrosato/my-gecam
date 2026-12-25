// The asset library: index, search, and which ids a game needs.
import fs from 'node:fs'; import path from 'node:path';
export const ROOT = path.resolve(import.meta.dirname, '../..');
export const LIBRARY = path.join(ROOT, 'library');

/** library/index/*.json put together (one file per part of the engine), plus the game's own assets/index.json and its rendered voices. File paths of the game's own things start with "@game/" and "@voices/". */
export function loadIndex(gameDir) {
  const dir = path.join(LIBRARY, 'index'), items = {}, clashes = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) { if (items[id]) { clashes.push(`"${id}" is a ${items[id].kind} and a ${it.kind} (${f})`); continue; } items[id] = { id, ...it }; }
  if (clashes.length) console.error(`library: two things share a name, the first one wins: ${clashes.join('; ')}`);
  const own = gameDir && path.join(gameDir, 'assets/index.json');
  if (own && fs.existsSync(own)) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(own, 'utf8')))) items[id] = { id, ...it, files: Object.fromEntries(Object.entries(it.files).map(([k, v]) => [k, '@game/' + v])) };
  const said = gameDir && path.join(gameDir, 'voices/index.json');
  if (said && fs.existsSync(said)) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(said, 'utf8')))) items[id] = { id, ...it, files: Object.fromEntries(Object.entries(it.files).map(([k, v]) => [k, '@voices/' + v])) };
  return items;
}
export const fileOf = (p, gameDir) => (p.startsWith('@game/') ? path.join(gameDir, 'assets', p.slice(6)) : p.startsWith('@voices/') ? path.join(gameDir, 'voices', p.slice(8)) : path.join(LIBRARY, p));

export function sources(gameDir) {
  // Tools an agent keeps beside its game are none of the game's sources: only .ts and .js, and nothing in folders for tools and tests.
  const out = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['assets', 'out', 'voices', 'node_modules', 'tools', 'test', 'tests'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|js)$/.test(e.name)) out.push(p); } };
  walk(gameDir); return out;
}
const CIVILIANS = ['man_blue_shirt', 'man_denim_cap', 'woman_long_hair', 'woman_cardigan', 'man_balding', 'woman_pink_blouse'];
/** Ids a game mentions: every plain string that is an id, and every generator it calls (g.place.forest -> "place:forest"). */
export function mentioned(gameDir, items) {
  const text = sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n'), ids = new Set();
  // Ambiences and effects have short names; they count wherever they stand, also inside a condition or a table.
  const beds = /\bambience\s*\(/.test(text), bursts = /\bfx\s*\.\s*(?:burst|stream)\s*\(/.test(text);
  for (const m of text.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) { if (Object.hasOwn(items, m[2])) ids.add(m[2]); if (beds && Object.hasOwn(items, 'amb_' + m[2])) ids.add('amb_' + m[2]); if (bursts && Object.hasOwn(items, 'fx:' + m[2])) ids.add('fx:' + m[2]); }
  const chosen = /\bplace\s*(?:as\s+\w+\s*\)\s*)?\[/.test(text); // g.place[kind]()
  for (const m of text.matchAll(/\bplace\s*\.\s*(\w+)/g)) if (Object.hasOwn(items, 'place:' + m[1])) ids.add('place:' + m[1]);
  if (chosen) for (const m of text.matchAll(/(['"`])(\w+)\1/g)) if (Object.hasOwn(items, 'place:' + m[2])) ids.add('place:' + m[2]);
  // What calls bring along by themselves: the bang of a blast, the weapon somebody fights with when none is named.
  if (/\bblast\s*\(/.test(text)) ids.add('fx:explosion');
  if (/\.\s*fight\s*\((?:(?!\bweapon\b)[^)])*\)/.test(text)) ids.add('pistol');
  for (const m of text.matchAll(/\bsleeves\s*:\s*['"`](\w+)/g)) for (const [id, it] of Object.entries(items)) if (it.data?.sleeves === m[1]) ids.add(id);
  // A crowd without names takes everyday people: the same ones every time.
  if (/\bcrowd\s*\((?:(?!\bids\b)[^)])*\)/.test(text)) for (const id of CIVILIANS) if (Object.hasOwn(items, id)) ids.add(id);
  // Traffic without names: everyday cars, Japanese ones where the road is.
  if (/\btraffic\s*\((?:(?!\bids\b)[^;])*\)/.test(text)) for (const id of /expressway|tokyo|_jp'/.test(text) ? ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] : ['sedan_us', 'sedan_us_old', 'pickup_us', 'truck_box']) if (Object.hasOwn(items, id)) ids.add(id);
  // What somebody who hunts or is arrested is heard with.
  for (const [call, sounds] of [[/\.\s*stalk\s*\(/, ['twig_snap', 'branch_snap', 'crawl_brush', 'creature_growl', 'creature_breath', 'creature_scream']], [/\.\s*(?:suspect|arrest|escort)\s*\(/, ['handcuffs', 'cloth_move', 'door_lock', 'car_door']]]) if (call.test(text)) for (const id of sounds) if (Object.hasOwn(items, id)) ids.add(id);
  for (const [id, it] of Object.entries(items)) if (it.always) ids.add(id);
  return ids;
}
/** Ids the engine asks for by itself, such as footsteps: a build finds them, nobody has to write them down. */
export function engineOwn() {
  const ids = new Set(), walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.ts')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/'([a-z][a-z0-9_]{2,40})'/g)) ids.add(m[1]); } };
  walk(path.join(ROOT, 'engine/src')); return ids;
}
const FEET = ['asphalt', 'carpet', 'concrete', 'concrete_run', 'forest', 'glass', 'grass', 'gravel', 'gravel_run', 'leaves', 'metal', 'mud', 'sand', 'snow', 'tile', 'water', 'wood', 'wood_hollow'].map((s) => 'step_' + s);
/**
 * What the player may run into though the test run did not: ground nobody walked on, a fall, weather that turns. `parts`: the engine parts in use.
 * Everything else comes from the kits of places, vehicles and weapons.
 */
export function mayHappen(gameDir, items, parts) {
  const text = sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n'), ids = [], onFoot = /\.\s*walk\s*\(/.test(text);
  if (onFoot || parts.has('people')) ids.push(...FEET, 'cloth_move', 'body_fall', 'creak_floor');
  if (onFoot) ids.push('breath_run', 'breath_panic', 'gasp', 'cough', 'crawl_brush', 'twig_snap', 'torch_switch');
  if (onFoot || parts.has('people') || parts.has('vehicles') || parts.has('weapons')) ids.push('impact_metal', 'impact_wood', 'impact_thud', 'glass_break', 'glass_bottle', 'splash', 'shovel_dirt', 'car_scrape', 'punch');
  if (/\b(rain|storm)\b/.test(text)) ids.push('rain_light', 'rain_heavy', 'rain_roof', 'rain_car', 'thunder_far', 'thunder_close', 'wind_howl');
  return ids.filter((id) => Object.hasOwn(items, id));
}
export function withNeeds(ids, items) {
  const all = new Set(), todo = [...ids];
  while (todo.length) { const id = todo.pop(); if (all.has(id) || !items[id]) continue; all.add(id); todo.push(...(items[id].needs ?? [])); }
  return all;
}

/** Words in any order; whole words beat parts of words, ids and tags beat descriptions. */
export function search(items, words, { kind, max = 24 } = {}) {
  const q = words.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), hits = [];
  for (const [id, it] of Object.entries(items)) {
    if (it.hidden || (kind && it.kind !== kind)) continue;
    const name = id.toLowerCase(), tags = (it.tags ?? []).join(' ').toLowerCase(), about = (it.about ?? '').toLowerCase();
    let s = 0, missing = 0;
    for (const w of q) { const one = w.replace(/(es|s)$/, ''), a = (name.split(/[_:]/).some((x) => x === w || x === one) ? 6 : name.includes(one) ? 3 : 0) + (tags.split(' ').some((x) => x === w || x === one) ? 4 : tags.includes(one) ? 2 : 0) + (new RegExp(`\\b${one}`).test(about) ? 2 : 0); if (!a) missing++; s += a; }
    if (!q.length || s > 0) hits.push({ id, it, s: s - missing * 3, whole: !missing });
  }
  return hits.filter((h) => !q.length || h.s > 0).sort((a, b) => b.s - a.s || a.id.localeCompare(b.id)).slice(0, max);
}
