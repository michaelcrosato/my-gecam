// The asset library: index, search, and which ids a game needs.
import fs from 'node:fs'; import { createRequire } from 'node:module'; import path from 'node:path'; import { RUN, STEP } from '../../engine/src/sound/contacts.ts'; import { handled } from '../../engine/src/sound/handling.ts';
import { MOVES } from '../../engine/src/people/moves/index.ts'; import { heardOf } from '../../engine/src/people/moves/heard.ts';
export const ROOT = path.resolve(import.meta.dirname, '../..');
export const LIBRARY = path.join(ROOT, 'library');
/** A path as somebody reads it: short inside the folder he is in, and in full outside, for nobody can follow a row of ../../.. */
export const shown = (p) => { const r = path.relative(process.cwd(), p); return !r ? '.' : r === '..' || r.startsWith(`..${path.sep}`) ? path.resolve(p) : r; };

/** library/index/*.json put together (one file per part of the engine), plus the game's own assets/index.json and its rendered voices. File paths of the game's own things start with "@game/" and "@voices/". */
export function loadIndex(gameDir) {
  const dir = path.join(LIBRARY, 'index'), items = {}, clashes = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) { if (items[id]) { clashes.push(`"${id}" is a ${items[id].kind} and a ${it.kind} (${f})`); continue; } items[id] = { id, ...it }; }
  if (clashes.length) console.error(`library: two things share a name, the first one wins: ${clashes.join('; ')}`);
  const more = Object.keys(items).filter((id) => items[id].more); if (more.length) for (const it of Object.values(items)) if (it.kind === 'person') it.needs = [...(it.needs ?? []), ...more]; // the recordings of the catalogue: a finished page takes along only those it may play (`playedBy` in moves.mjs)
  const own = gameDir && path.join(gameDir, 'assets/index.json');
  if (own && fs.existsSync(own)) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(own, 'utf8')))) items[id] = { id, ...it, files: Object.fromEntries(Object.entries(it.files).map(([k, v]) => [k, '@game/' + v])) };
  const said = gameDir && path.join(gameDir, 'voices/index.json');
  if (said && fs.existsSync(said)) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(said, 'utf8')))) items[id] = { id, ...it, files: Object.fromEntries(Object.entries(it.files).map(([k, v]) => [k, '@voices/' + v])) };
  return items;
}
export const fileOf = (p, gameDir) => (p.startsWith('@game/') ? path.join(gameDir, 'assets', p.slice(6)) : p.startsWith('@voices/') ? path.join(gameDir, 'voices', p.slice(8)) : path.join(LIBRARY, p));

/** What a source takes in by its place: `from './it.ts'`, `import '../all.ts'`, `import('./later.ts')`, also where a comment stands in between. */
const GAP = String.raw`(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n]*\n)*`; export const TAKES = new RegExp(`\\b(?:from|import|require)${GAP}\\(?${GAP}(["'\`])(\\.{0,2}\\/[^"'\`\\n]+)\\1`, 'g');
/** The files that these are. The engine, these tools and packages are none of the game's. */
const OURS = ['engine', 'tools', 'library'].map((d) => path.join(ROOT, d) + path.sep), takes = (f) => [...fs.readFileSync(f, 'utf8').matchAll(TAKES)].flatMap(([, , p]) => { const to = path.resolve(path.dirname(f), p); return ['', '.ts', '.js', '.mjs', '.json', '/index.ts', '/index.js'].map((e) => to + e).concat(to.replace(/\.js$/, '.ts')).find((x) => fs.statSync(x, { throwIfNoEntry: false })?.isFile()) ?? []; }).filter((x) => !OURS.some((d) => x.startsWith(d)) && !/[\\/]node_modules[\\/]/.test(x)), CODE = /\.(?:ts|js|mjs)$/;
/** Every source of a game: those in its folder, and the modules these take in from elsewhere, one that several games share for example. Whatever asks what a game needs, says or has changed asks here, or such a module goes unseen. */
export function sources(gameDir) {
  // Tools an agent keeps beside its game are none of the game's sources: only .ts and .js, and nothing in folders for tools and tests.
  const out = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['assets', 'out', 'voices', 'node_modules', 'tools', 'test', 'tests'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|js)$/.test(e.name)) out.push(p); } };
  walk(gameDir); const has = new Set(out.map((f) => path.resolve(f))); for (let i = 0; i < out.length; i++) for (const f of takes(out[i])) if (CODE.test(f) && !has.has(f)) { has.add(f); out.push(f); } return out;
}
/** And what these take in that is no code: a table of levels in a JSON file, a letter in a text. */
export const tables = (gameDir) => [...new Set(sources(gameDir).flatMap(takes))].filter((f) => !CODE.test(f));
/** Everything a game is made of in its own words. */
export const madeOf = (gameDir) => [...sources(gameDir), ...tables(gameDir)];
/** Every plain string on one line of a source. */
const strings = (text) => [...text.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => m[2]);
/** The code of a file as the bundler reads it, without comments, and each text in quotes of its own on its line: longer ones are taken apart where they have blanks. What does not compile the build itself will say. */
const apart = (text) => { let code = read.get(text); if (code === undefined) { try { code = createRequire(import.meta.url)('esbuild').transformSync(text, { loader: 'ts', supported: { 'template-literal': false }, minifyWhitespace: true, legalComments: 'none', charset: 'utf8' }).code; } catch { code = ''; } if (read.size > 400) read.clear(); read.set(text, code); } return code; }, read = new Map(); // a build asks five times about the same files
const CIVILIANS = ['man_blue_shirt', 'man_denim_cap', 'woman_long_hair', 'woman_cardigan', 'man_balding', 'woman_pink_blouse'];
/** Every plain word or text in quotes that a game's sources have, read as they stand and as code, and those of its tables. */
export function quoted(gameDir) { const all = sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')), text = all.join('\n'); return { text, words: new Set([text, bare(text), ...all.map(apart), ...tables(gameDir).map((f) => fs.readFileSync(f, 'utf8'))].flatMap(strings)), plain: plainIn(gameDir) }; }
/** All of a game's source in one text, without its comments. */
export const bareSource = (gameDir) => sources(gameDir).map((f) => bare(fs.readFileSync(f, 'utf8'))).join('\n');
const named = (list) => [...list].map((n) => n.replace(/\$/g, '\\$')).join('|');
/**
 * Where a source speaks of g.place, and not of a point that it calls `place` itself: one `place[1]` once brought the kits of six places into a page, 29 MB. `names`: the generators it calls; `loose`: those it calls by their own name, `const { street } = g.place`;
 * `open`: one is worked out while the game runs, g.place[kind](), or all of them are handed on (`handed`): then whoever gets them may call them what he likes. The game is `g`, `game`, whatever is said to be a `Game`, what comes first in build(), update() and the like, and what any of these is put into. In plain
 * JavaScript nobody says what is a game: there every `place` counts.
 */
export function placesIn(text, plain = false) {
  const code = bare(text), games = new Set(['g', 'game']), own = new Set(plain ? ['place'] : []), out = { names: new Set(), loose: new Set(), open: false, handed: false, /** It goes by another name somewhere. */ renamed: false };
  for (const re of [/([A-Za-z_$][\w$]*)\??\s*:\s*(?:\w+<)?Game\b/g, /\b(?:build|update|show|autopilot|each|set|watch)\s*(?::\s*(?:async\s*)?(?:function\s*\w*\s*)?)?\(\s*([A-Za-z_$][\w$]*)\s*(?::[^,()]*)?(?:,[^()]*)?\)\s*(?::[^={;]+)?(?:\{|=>)/g, /* build: world => */ /\b(?:build|update|show|autopilot|each|set|watch)\s*:\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*=>/g]) for (const m of code.matchAll(re)) games.add(m[1]);
  for (let n = 0; n < 3; n++) for (const m of code.matchAll(new RegExp(`([A-Za-z_$][\\w$]*)\\s*(?::[^=;,(){}]+)?[=:]\\s*(?:this\\.)?(?:${named(games)})\\s*(?:as\\s+\\w+\\s*)?(?=[;,)}\\n])`, 'g'))) games.add(m[1]);
  const g = `(?:[\\w$]+\\s*\\.\\s*)*(?:${named(games)})`, cast = '(?:\\s*as\\s+\\w+\\s*\\))?', rest = '(?!\\s*(?:as\\s+\\w+\\s*\\)\\s*)?\\??\\s*[.[(])';
  for (const m of [...code.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*(?::\\s*(?:\\w+<)?Game\\b|=\\s*${g}\\b${rest})`, 'g')), ...code.matchAll(/\b(?:build|update|show|autopilot)\s*\(\s*\{([^{}]*)\}/g)]) { const n = /(?:^|,)\s*place\s*(?::\s*([\w$]+))?\s*(?=,|$)/.exec(m[1]); if (n) own.add(n[1] ?? 'place'); }
  for (const m of code.matchAll(new RegExp(`([\\w$]+)\\s*(?::[^=;,(){}]+)?[=:]\\s*\\(?\\s*${g}\\s*\\.\\s*place\\b${rest}`, 'g'))) own.add(m[1]);
  // function woods(place: Game['place']) { place.forest({}); }, and ({ forest }: Game['place']) => forest({})
  const typed = '(?:Readonly<)?(?:Game\\s*\\[\\s*[\'"`]place[\'"`]\\s*\\]|PlacePart\\b)'; for (const m of code.matchAll(new RegExp(`([A-Za-z_$][\\w$]*)\\??\\s*:\\s*${typed}`, 'g'))) own.add(m[1]); for (const m of code.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*:\\s*${typed}`, 'g'))) for (const n of m[1].matchAll(/(?:^|,)\s*(\w+)/g)) { out.names.add(n[1]); out.loose.add(n[1]); }
  const spoken = [`(?<![\\w$.])${g}\\s*\\.\\s*place\\b(?!\\s*\\()`, /* what can be called itself is another thing */ ...(own.size ? [`(?<![\\w$])(?:${named(own)})\\b`] : [])];
  for (const m of code.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*=\\s*(?:${spoken.join('|')})${rest}`, 'g'))) for (const n of m[1].matchAll(/(?:^|,)\s*(\w+)/g)) { out.names.add(n[1]); out.loose.add(n[1]); }
  for (const [i, it] of spoken.entries()) for (const m of code.matchAll(new RegExp(`(=\\s*\\(?\\s*|:\\s*)?${it}${cast}\\s*(?:\\?\\.)?\\s*(?:\\.?\\s*(?<=[.])\\s*([\\w$]+)|\\[\\s*(?:(['"\`])(\\w+)\\3\\s*\\])?|)`, 'g'))) { const end = m[0].trimEnd().at(-1); if (m[2] ?? m[4]) out.names.add(m[2] ?? m[4]); else if (end === '[') out.open = true; else if (!i && !m[1]) out.open = out.handed = true; }
  out.renamed = [...own].some((n) => n !== 'place'); return out;
}
/** Is any of it plain JavaScript? */
const plainIn = (gameDir) => sources(gameDir).some((f) => f.endsWith('.js'));
/** Every generator of g.place a source may call: those it names; where one is worked out while the game runs every one whose name stands there as a word; and where all are handed on, every one that is called somewhere, on whatever. */
function generatorsIn(text, words, plain) { const said = placesIn(text, plain), all = new Set(said.names); for (const w of words) if (said.open) all.add(w); else if (w.startsWith('place:')) all.add(w.slice(6)); if (said.handed) for (const m of bare(text).matchAll(/\.\s*(\w+)\s*\(/g)) all.add(m[1]); return all; }
/** The movements a page may play: each whose name stands in its source as a plain string, as for things of the library, those that people do by themselves, and what follows them. A source that takes the whole list, `MOVES`, gets all. */
export function movesIn({ text, words: said, plain = false }) {
  const all = /\bMOVES\b/.test(bare(text)), out = new Set(), wet = said.has('place:sea') || generatorsIn(text, said, plain).has('sea'), add = (n) => { const m = MOVES[n]; if (!m || out.has(n)) return; out.add(n); for (const k of [m.duet?.then, m.duet?.own?.then, m.catches]) if (k) add(k); };
  for (const [n, m] of Object.entries(MOVES)) if (all || said.has(n) || said.has(`act:${n}`) || (m.gait && said.has(m.gait)) || m.always || ((m.water || n === 'climb_over_rail' /* from a quay onto a boat: people/aboard.ts */) && wet) || (n === 'ride_bike' && said.has('bicycle_city'))) add(n); return out;
}
/** Ids a game mentions: every plain string that is an id, and every generator it calls (g.place.forest -> "place:forest"). */
export function mentioned(gameDir, items) {
  const { text, words, plain } = quoted(gameDir), ids = new Set();
  // Ambiences and effects have short names; they count wherever they stand, also inside a condition or a table.
  const beds = /\bambience\s*\(/.test(text), bursts = /\bfx\s*\.\s*(?:burst|stream)\s*\(/.test(text);
  // Read as it stands, without its comments and as code: the apostrophe of "don't" in a comment or a longer text takes the next name with it, a name that stands only in a comment has always counted, and names of fields lose their quotes in code.
  for (const word of words) { if (Object.hasOwn(items, word)) ids.add(word); if (beds && Object.hasOwn(items, 'amb_' + word)) ids.add('amb_' + word); if (bursts && Object.hasOwn(items, 'fx:' + word)) ids.add('fx:' + word); }
  for (const n of generatorsIn(text, words, plain)) if (Object.hasOwn(items, 'place:' + n)) ids.add('place:' + n);
  for (const m of text.matchAll(/\bopens\s*\(\s*(['"`])(\w+)\1/g)) if (Object.hasOwn(items, 'opens:' + m[2])) ids.add('opens:' + m[2]); // g.props.opens('oven'): the stove, what lies in it, its sounds
  if (/\.\s*opens\s*\(\s*(?!\s|(['"`])\w+\1)/.test(bare(text))) for (const word of words) if (Object.hasOwn(items, 'opens:' + word)) ids.add('opens:' + word); // g.props.opens(kind): whichever of them stands somewhere as a word
  if (/\bopens\s*:\s*(?!false\b)/.test(text)) for (const id of [...ids]) if (id.startsWith('place:')) for (const n of items[id].needs ?? []) if (Object.hasOwn(items, 'opens:' + n)) ids.add('opens:' + n); // g.place.house({ opens: true }): its fridge, its wardrobes ...
  // What calls bring along by themselves: the bang of a blast, the weapon somebody fights with when none is named.
  if (/\bblast\s*\(/.test(text)) ids.add('fx:explosion');
  if (/\.\s*fight\s*\((?:(?!\bweapon\b)[^)])*\)/.test(text)) ids.add('pistol');
  for (const m of text.matchAll(/\bsleeves\s*:\s*['"`](\w+)/g)) for (const [id, it] of Object.entries(items)) if (it.data?.sleeves === m[1]) ids.add(id);
  // A crowd without names takes everyday people: the same ones every time.
  if (/\bcrowd\s*\((?:(?!\bids\b)[^)])*\)/.test(text)) for (const id of CIVILIANS) if (Object.hasOwn(items, id)) ids.add(id);
  // Traffic without names: everyday cars, Japanese ones where the road is.
  if (/\btraffic\s*\((?:(?!\bids\b)[^;])*\)/.test(text)) for (const id of /expressway|tokyo|_jp'/.test(text) ? ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] : ['sedan_us', 'sedan_us_old', 'pickup_us', 'truck_box']) if (Object.hasOwn(items, id)) ids.add(id);
  // What somebody who hunts or is arrested is heard with.
  for (const [call, sounds] of [[/\.\s*stalk\s*\(/, ['twig_snap', 'branch_snap', 'crawl_brush', 'creature_growl', 'creature_breath', 'creature_scream']], [/\.\s*(?:suspect|arrest|escort)\s*\(/, ['handcuffs', 'cloth_move', 'door_lock', 'car_door']], [/\.\s*boards\s*\(/, ['car_door', 'car_door_in']]]) if (call.test(text)) for (const id of sounds) if (Object.hasOwn(items, id)) ids.add(id);
  // A movement brings along what he has in his hands for it: whoever sweeps gets his broom. And what one hears of it: a knock, a cough in the voice of those who are there, a cup where there are cups.
  const moves = [...movesIn({ text, words, plain })].map((n) => MOVES[n]); for (const m of moves) for (const t of [m.thing, m.thing2]) if (t && Object.hasOwn(items, t)) ids.add(t);
  const things = [...ids].filter((id) => items[id].kind !== 'sound' && items[id].kind !== 'person'), who = new Set([...ids].filter((id) => items[id].kind === 'person').map((id) => { const d = items[id].data ?? {}; return d.voice === 'none' ? 'beast' : d.child ? 'child' : d.sex; })), has = (re) => things.some((id) => re.test(id)); for (const m of moves) for (const id of heardOf(m, has, who)) if (Object.hasOwn(items, id)) ids.add(id);
  for (const [id, it] of Object.entries(items)) if (it.always) ids.add(id);
  return ids;
}
/** Source without its comments. */
export const bare = (text) => text.replace(/('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, word) => word ?? ' ');
/** Up to the bracket that closes, cut at every comma that stands in no bracket of its own. `end` is the place behind it. */
export function listed(text, from) {
  const parts = []; let depth = 0, i = from, last = from;
  for (; i < text.length; i++) { const c = text[i]; if (c === "'" || c === '"' || c === '`') { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++; } else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (!depth--) break; } else if (c === ',' && !depth) { parts.push(text.slice(last, i).trim()); last = i + 1; } }
  parts.push(text.slice(last, i).trim()); return { parts: parts.filter(Boolean), end: i + 1 };
}
const ELSE = Symbol('worked out while the game runs');
/** The options of a call as they are written: { kind: 'suburb', at: ELSE }. Null when they come from somewhere else. */
function written(args) {
  if (!args.length) return {}; const text = args[0].replace(/\s+as\s+\w+$/, ''); if (text[0] !== '{') return null;
  const o = {}; for (const part of listed(text, 1).parts) {
    const m = /^(['"]?)(\w+)\1\s*(?::\s*([\s\S]+))?$/.exec(part); if (!m) return null; // ...more, [key]: value
    const v = m[3]?.replace(/\s+as\s+\w+$/, '').trim(); o[m[2]] = v === undefined ? ELSE : /^(['"`])[\w -]*\1$/.test(v) ? v.slice(1, -1) : /^-?[\d.]+$/.test(v) ? +v : v === 'true' ? true : v === 'false' ? false : /^\[\s*\]$/.test(v) ? [] : ELSE;
  }
  return o;
}
/** The seeds a call may have, as far as they are written out, as the engine says them: 'maple', 7 for 7.0, or both of `late ? 'oak' : 'elm'`. What is put together from pieces nobody can tell, and what something is compared with is none. */
const seedsIn = (call) => [...call.matchAll(/\bseed\s*:\s*/g)].flatMap((m) => {
  const e = (listed(call, m.index + m[0].length).parts[0] ?? '').replace(/(?:(?:'[^']*'|"[^"]*"|[\w.]+)\s*)?[=!<>]==?\s*(?:'[^']*'|"[^"]*"|[\w.]+)/g, ''); if (/\+|\$\{/.test(e)) return [];
  return [...strings(e), ...[...e.replace(/(['"`]).*?\1|\([-\s\d.,]*\)/g, '').matchAll(/(?:^|[?:,|[])\s*(-?\d[\d_]*(?:\.\d*)?(?:e-?\d+)?)\s*(?=$|[:,\]])/gi)].map((n) => String(+n[1].replaceAll('_', '')))];
});
/** What a call says of a place besides where it stands and its seed. */
const looks = (parts) => (parts[0]?.[0] === '{' ? listed(parts[0], 1).parts.filter((p) => !/^(['"]?)(?:at|facing|seed)\1\s*(?::|$)/.test(p)).sort().join(', ') : parts.join(', '));
/**
 * Which kits of g.place.<name> a game may need: those its test run noted (`noted`), and those its other calls name, for a player goes where the test run did not.
 * When a call works its kind out, every kind counts that stands anywhere in the source as a word; what cannot be told takes the whole kit.
 * With `noted` empty, only calls that are plainly without a seed count; and those with a seed that no run came by, for what they need nobody has seen: `seeded` names the others, 'house maple'.
 * That does not say in which state it was: a house that the source has once tidy and once abandoned counts as one that nobody has seen, and so does `late ? { seed: 'oak' } : {}`.
 */
export function kitsFor(gameDir, items, name, noted, seeded = null) {
  const id = 'place:' + name, narrow = items[id]?.data?.narrow, ids = new Set(noted.map((k) => (Object.hasOwn(items, k) ? k : id)));
  const text = bare(sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n')), asked = [...text.matchAll(new RegExp(`\\bplace\\s*(?:as\\s+\\w+\\s*\\)\\s*)?\\??\\.\\s*${name}\\b\\s*(\\()?`, 'g'))].map((m) => (m[1] ? listed(text, m.index + m[0].length).parts : null)), calls = asked.map((parts) => parts && written(parts));
  if (!noted.length) {
    const seeds = asked.map((parts) => (parts ? seedsIn(parts.join(', ')) : [])), look = asked.map((parts) => parts && looks(parts)), open = (i) => (calls[i] ? Object.keys(narrow?.defaults ?? {}).some((k) => calls[i][k] === ELSE) : /[?:]\s*\{(?![^{}]*\bseed\s*:)[^{}]*\}/.test(asked[i][0]));
    const missed = (i) => !!seeded && seeds[i].some((s) => !seeded.includes(`${name} ${s}`) || open(i) || seeds.some((also, k) => also.includes(s) && look[k] !== look[i])), plain = calls.filter((o, i) => (o && !('seed' in o)) || missed(i)); if (!plain.length) return ids; calls.splice(0, calls.length, ...plain);
  }
  else { const said = placesIn(text, plainIn(gameDir)); if (!calls.length || said.open || said.renamed || said.loose.has(name)) calls.push(null); } // `g.place[kind]()`, `const { street } = g.place`
  if (!narrow) return ids.add(id);
  const every = [text, ...tables(gameDir).map((f) => fs.readFileSync(f, 'utf8'))].join('\n'), spoken = (word) => new RegExp(`\\b${word}\\b`).test(every); // with or without quotes: { suburb: 3, desert: 5 } names two kinds; and a table of levels may name them
  for (const o of calls) {
    /** What an option may be in one run or another. */
    const may = Object.entries(narrow.defaults).map(([key, usual]) => {
      if (o && !(key in o)) return [usual]; if (o && o[key] !== ELSE) return [o[key]];
      const words = narrow.words[key]?.filter(spoken); if (words) return o ? (words.length ? words : [ELSE]) : [...words, usual];
      return o || spoken(key) ? [ELSE] : [usual];
    }), keys = Object.keys(narrow.defaults), same = (p, q) => p === q || (Array.isArray(p) && Array.isArray(q) && !p.length && !q.length);
    for (const row of may.reduce((rows, list) => rows.flatMap((r) => list.map((v) => [...r, v])), [[]])) { const k = narrow.kits.find(({ when }) => Object.entries(when).every(([key, want]) => same(row[keys.indexOf(key)], want))), kit = k ? `${id}:${k.name}` : id; ids.add(Object.hasOwn(items, kit) ? kit : id); }
  }
  return ids;
}
/** Ids the engine asks for by itself, such as footsteps: a build finds them, nobody has to write them down. */
export function engineOwn() {
  const ids = new Set(), walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.ts')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/'([a-z][a-z0-9_]{2,40})'/g)) ids.add(m[1]); } };
  walk(path.join(ROOT, 'engine/src')); return ids;
}
const FEET = ['asphalt', 'carpet', 'concrete', 'concrete_run', 'forest', 'glass', 'grass', 'gravel', 'gravel_run', 'leaves', 'metal', 'mud', 'sand', 'snow', 'tile', 'water', 'wood', 'wood_hollow'].map((s) => 'step_' + s);
/** What stands on the prompts of a game, if each of them is written out in its usable(); null if one is put together from pieces, which may stand anywhere in the source. */
function prompts(text) {
  const out = []; for (const m of text.matchAll(/\busable\s*\(/g)) {
    const from = m.index + m[0].length; let i = from, deep = 1, quote = ''; for (; i < text.length && deep; i++) { const c = text[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; } else if (`'"\``.includes(c)) quote = c; else if ('([{'.includes(c)) deep++; else if (')]}'.includes(c)) deep--; }
    const label = /\blabel\s*:\s*((['"`])(?:\\.|(?!\2)[^\\\n])*\2)(?=\s*[,}])/.exec(text.slice(from, i)); if (!label || label[1].includes('${')) return null; out.push(label[1]);
  }
  return out.join('\n');
}
/**
 * What the player may run into though the test run did not: ground nobody walked on, a fall, weather that turns. `parts`: the engine parts in use.
 * Everything else comes from the kits of places, vehicles and weapons.
 */
export function mayHappen(gameDir, items, parts, ground = null) {
  const text = sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n'), ids = [], onFoot = /\.\s*walk\s*\(/.test(text);
  if (onFoot || parts.has('people')) ids.push(...FEET, 'cloth_move', 'body_fall', 'creak_floor');
  if (onFoot) ids.push('breath_run', 'breath_panic', 'gasp', 'cough', 'crawl_brush', 'twig_snap', 'torch_switch');
  if (onFoot || parts.has('people') || parts.has('vehicles') || parts.has('weapons')) ids.push('impact_metal', 'impact_wood', 'impact_thud', 'glass_break', 'glass_bottle', 'splash', 'shovel_dirt', 'car_scrape', 'punch');
  if (parts.has('weapons')) ids.push('gun_handling', 'gun_dry');
  if (parts.has('vehicles') && /\.\s*(?:door|ride|boards)\s*\(|\bdoors\b|(['"`])(?:boot|bonnet)\1|(['"`])(?:get_in|get_out)\w*\2/.test(text)) ids.push('car_door', 'car_door_in', 'door_handle', 'door_slide_van'); // a trial run may never open one
  if (/\busable\s*\(/.test(text)) ids.push(...handled(prompts(text) ?? text)); // 'Search', 'Open the drawer': the sound part lets hands be heard
  if (/\b(rain|storm)\b/.test(text)) ids.push('rain_light', 'rain_heavy', 'rain_roof', 'rain_car', 'thunder_far', 'thunder_close', 'wind_howl');
  // Where the world is the same in every run, all there is to step on is known, and there is no snow in a house.
  const none = ground ? new Set([...Object.keys(STEP).filter((s) => !ground.has(s)).flatMap((s) => [...STEP[s][0], ...(RUN[s] ? [RUN[s]] : [])]), ...(['grass', 'leaves', 'dirt'].some((s) => ground.has(s)) ? [] : ['crawl_brush', 'twig_snap']), ...(['dirt', 'mud', 'sand', 'grass', 'snow'].some((s) => ground.has(s)) ? [] : ['shovel_dirt']), ...(ground.has('water') ? [] : ['splash'])]) : new Set(), here = ground ? new Set([...ground, 'wood', 'carpet', 'glass', 'concrete'].flatMap((s) => [...(STEP[s]?.[0] ?? []), ...(RUN[s] ? [RUN[s]] : [])])) : new Set();
  return ids.filter((id) => Object.hasOwn(items, id) && (!none.has(id) || here.has(id)));
}
/** What nobody asks for where every car only stands there: drivers, the arms on the wheel, tyres and starters, and a siren that the source never switches on. `wanted`: what the game needs for other reasons; `named`: what its source names, for a car takes its drivers out of the library whether one sits in it or not. */
export function unmanned(gameDir, items, wanted, named = wanted) {
  const text = bare(sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')).join('\n')); if (/\.\s*boards\s*[=(]|\bboards\s*:|\.\s*drive\s*\(|\bdriver\s*:|\.\s*driver\b|(['\"`])traffic\1|\.\s*traffic\b|\.\s*race\s*\(|\.\s*parked\s*=|\bparked\s*:(?!\s*true\b)|\.\s*mount\s*\(|\bsleeves\s*:|\.\s*sleeves\b/.test(text)) return new Set();
  const all = withNeeds(new Set(wanted), items), cars = [...all].filter((id) => items[id].kind === 'vehicle'), asked = new Set(wanted), told = new Set(named); return new Set(cars.flatMap((id) => items[id].needs ?? []).filter((id) => (/^(?:crew|sleeve)$/.test(items[id]?.kind) ? !told.has(id) : (/^(?:tire_\w+|car_start|car_crash)$/.test(id) || (/^siren_(?:wail|yelp|hilo)$/.test(id) && !/\.\s*siren\b|\bsiren\s*:/.test(text))) && !asked.has(id))));
}
/** What an entry of a finished page still asks for: a kit (`opens:wardrobe`) is taken apart for the page, all that is in it is there, and nobody finds it by its name any more; and what is left out is not waited for. Null: all of it is there. */
export const stillNeeds = (needs, here, idle) => (needs?.some((n) => idle.has(n) || !here.has(n)) ? needs.filter((n) => here.has(n) && !idle.has(n)) : null);
export function withNeeds(ids, items) {
  const all = new Set(), todo = [...ids];
  while (todo.length) { const id = todo.pop(); if (all.has(id) || !items[id]) continue; all.add(id); todo.push(...(items[id].needs ?? [])); }
  return all;
}

/** What people call a kind: the words of the calls (g.props.add, g.people.add), and plain ones. */
const CALLED = { model: 'prop thing object item furniture', person: 'people character human npc', vehicle: 'car truck automobile', aircraft: 'plane airplane aeroplane helicopter', boat: 'ship', sound: 'noise sfx effect', music: 'song track', ambience: 'ambient atmosphere', voice: 'speaker', material: 'texture surface', picture: 'photo photograph image poster', backdrop: 'horizon panorama', move: 'movement motion act animation anim gesture' }, KIND = new Map(Object.entries(CALLED).flatMap(([kind, words]) => words.split(' ').map((w) => [w, kind])));
/** One kind of thing, or several, 'model,picture', however many of it are meant: `props`, `cars`. A word that nobody knows stays as it is. */
export const kindsOf = (kind) => [...new Set(String(kind ?? '').toLowerCase().split(/[,|\s]+/).filter(Boolean).map((k) => { const one = k.length > 3 ? k.replace(/s$/, '') : k; return KIND.get(k) ?? KIND.get(one) ?? (CALLED[one] ? one : k); }))];
/** Words in any order; whole words beat parts of words, ids and tags beat descriptions. */
export function search(items, words, { kind, max = 24 } = {}) {
  const q = words.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), hits = [], kinds = kindsOf(kind);
  for (const [id, it] of Object.entries(items)) {
    if (it.hidden || (kinds.length && !kinds.includes(it.kind))) continue;
    const name = id.toLowerCase(), tags = (it.tags ?? []).join(' ').toLowerCase(), about = (it.about ?? '').toLowerCase();
    let s = 0, missing = 0;
    for (const w of q) { const one = w.replace(/(es|s)$/, ''), a = (name.split(/[_:]/).some((x) => x === w || x === one) ? 6 : name.includes(one) ? 3 : 0) + (tags.split(' ').some((x) => x === w || x === one) ? 4 : tags.includes(one) ? 2 : 0) + (new RegExp(`\\b${one}`).test(about) ? 2 : 0); if (!a) missing++; s += a; }
    if (!q.length || s > 0) hits.push({ id, it, s: s - missing * 3, whole: !missing });
  }
  return hits.filter((h) => !q.length || h.s > 0).sort((a, b) => b.s - a.s || a.id.localeCompare(b.id)).slice(0, max);
}
