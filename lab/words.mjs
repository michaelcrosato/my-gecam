// The words of the start page in other languages. They lie beside it as those of a game do: lab/words/<code>.json, each line with the English it was made from.
//   node lab/words.mjs                  what is missing in each of the ten languages; writes a list for whoever translates: .cache/translate/lab-<code>.json
//   node lab/words.mjs --add <file>     takes the answer, { "language", "by", "lines": { id: text } }, if its blanks and widths fit
// What the games and the engine have translated already is taken from there: the titles on the tapes, "Play", the words of a loading screen.
import fs from 'node:fs'; import path from 'node:path';
import { foreign, DISPLAY, romSVG } from '../engine/src/ui/rom.ts';
import { width } from '../engine/src/core/tongue.ts';
import { FIRST, nameOf } from '../tools/lib/translate.mjs';

const HERE = import.meta.dirname, ROOT = path.join(HERE, '..'), DIR = path.join(HERE, 'words'), json = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), plain = (t) => t.replace(/<br>/g, ' ').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();
/** The lines that stand in no element of their own. */
const MORE = { 'page.title': 'Games that look like somebody filmed them', 'do.play': 'Play {name}', 'do.watch': 'Watch {name}', 'word.watch': 'Watch', 'word.more': 'More below', 'need.ios': 'An iPhone or iPad has it from version 26 on.', 'need.linux': 'On Linux, Chrome has it when it is started like this: {command}' };
const NOTES = {
  'page.title': 'Title of the browser tab, behind the name: "gecam — ...".', 'do.play': 'The button at the foot of a phone. {name} is the title of a game.', 'do.watch': 'The same for the television report, which one only watches.', 'word.watch': 'On the button for the television report.', 'word.more': 'Read aloud to whoever cannot see the arrow at the foot of the page.',
  'text.need': 'Only where a browser cannot show the games.', 'need.ios': 'Stands behind the line above on an iPhone: "it" is WebGPU.', 'need.linux': 'Stands behind the line above on Linux: "it" is WebGPU.', 'text.free': 'The licence of the engine.', 'link.licences': 'Link to a list of licences.', 'row.github': 'Link to the source code.',
  about: 'The line below the title of a tape: what this game is, as a video shop would put it in half a sentence.', row: 'One line of the menu: whoever chooses it sees that film beside it.', head: 'Heading in the capitals of an old video recorder, in two rows: \\n stands between them. Each row may be as wide as the longer one of the English, or a little wider.', text: 'A paragraph under a heading.',
  'about.backlot': 'BACKLOT: a film studio in 1993. Everybody there practises a movement, and one walks about and watches.', 'about.night_ferry': 'NIGHT FERRY: who of the drivers at a ferry in the rain is lying?', 'about.lights_out': 'LIGHTS OUT: old Mr. Pym walks in his sleep and puts everybody he finds to bed.', 'about.big_feet': 'BIG FEET, SMALL TOWN: a television crew films in a wood, and Bigfoot stands behind them.', 'about.wangan': 'WANGAN 0:43: street racers on the motorway round Tokyo.', 'about.kestrel': 'LAST MAIL TO KESTREL: a mail plane in Alaska.', 'about.warrant': 'WARRANT: police with a camera on the chest storm a house.', 'about.tape4': 'TAPE 4: somebody alone in a wood at night with a camcorder, and something comes to the light.', 'about.post_and_all': 'POST AND ALL: a farmer in Tennessee tells a reporter about his letter box, which stands a little further down the road every morning. It is a film and no game.',
};
const MAX = { about: 44, row: 34, 'do.play': 22, 'do.watch': 22, 'word.watch': 12 }, kind = (id) => id.slice(0, id.indexOf('.'));
/** The start page's own lines, as they stand in it: { id: english }. */
export function lines() {
  const html = fs.readFileSync(path.join(HERE, 'page/index.html'), 'utf8'), out = {};
  for (const [, tag, id, text] of html.matchAll(/<(\w+)[^>]*\bdata-l="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) out[id] = /^h\d$/.test(tag) ? [...text.matchAll(/\{\{rom:([^}]*)\}\}/g)].map((m) => m[1]).join('\n') : plain(text);
  delete out['word.language']; return { ...out, ...MORE };
}
/** Those that somebody has translated elsewhere: { id: [folder of words, the line there] }. */
const tapes = () => [...fs.readFileSync(path.join(HERE, 'page/index.html'), 'utf8').matchAll(/data-name="([^"]+)"/g)].map((m) => m[1]);
const ENGINE = { 'word.play': 'engine.title.play', 'word.language': 'engine.title.language', 'word.evidence': 'engine.evidence.head', 'load.loading': 'engine.boot.loading', 'load.long': 'engine.boot.long', ...Object.fromEntries(['tape', 'things', 'place', 'camera', 'picture'].map((k) => [`load.${k}`, `engine.boot.stage_${k}`])) };
const slug = (id) => id.replace(/-/g, '_');
function borrowed(code) {
  const out = {}, file = (d) => path.join(ROOT, d, `${code}.json`), engine = fs.existsSync(file('library/words')) ? json(file('library/words')).lines : {};
  for (const [id, from] of Object.entries(ENGINE)) if (engine[from]) out[id] = engine[from];
  for (const id of tapes()) { const f = file(`games/${id === 'post-and-all' ? 'interview' : id}/words`), t = fs.existsSync(f) && Object.entries(json(f).lines).find(([k]) => k.startsWith('title.')); if (t) out[`name.${slug(id)}`] = t[1]; }
  return out;
}
const stored = (code) => { const f = path.join(DIR, `${code}.json`); return fs.existsSync(f) ? json(f) : null; };
/** What is wrong with a line of somebody else's, or null. */
const wrong = (id, english, theirs) => {
  const tags = (t) => (t.match(/\{[^{}]*\}/g) ?? []).sort().join(), most = MAX[id] ?? MAX[kind(id)]; if (typeof theirs !== 'string' || !/\S/.test(theirs)) return 'it is no text'; if (tags(theirs) !== tags(english)) return `its blanks are ${tags(theirs) || 'none'}, and the English has ${tags(english) || 'none'}`;
  if (kind(id) === 'head') { const rows = theirs.split('\n'), had = Math.max(...english.split('\n').map(width)) + 4; return rows.length !== 2 ? 'a heading has two rows, with \\n between them' : rows.some((r) => width(r) > had) ? `a row of it is wider than ${had}` : null; }
  return most && width(theirs) > most ? `it is ${width(theirs)} wide, and ${most} fit` : null;
};
/** The two blocks for the head of the page, as https://52in1.com/lib/hub/languages.md has them, and the headings in the recorder's own letters for the languages that can be written in them. */
export function blocks() {
  const own = lines(), names = Object.fromEntries(tapes().map((id) => [id, null])), every = { ...own }, more = {}, heads = {}, missing = [];
  for (const code of FIRST) {
    const theirs = borrowed(code), t = stored(code), all = {}; if (!t) { missing.push(`${code}: all`); continue; }
    for (const [id, v] of Object.entries(theirs)) { every[id] ??= v[0]; if (v[0] === every[id]) all[id] = v[1]; } for (const [id, english] of Object.entries(own)) { const v = t.lines[id]; if (v?.[0] === english && !wrong(id, english, v[1])) all[id] = v[1]; else missing.push(`${code}: ${id}`); }
    more[code] = { by: t.by, lines: all }; const rows = Object.entries(all).filter(([id]) => kind(id) === 'head').map(([id, v]) => [id, v.split('\n')]); if (rows.length && !rows.some(([, r]) => r.some((x) => foreign(DISPLAY, x)))) heads[code] = Object.fromEntries(rows.map(([id, r]) => [id, r.map((x) => romSVG(x)).join('')]));
  }
  void names; const tag = (id, v) => `<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, '\\u003c')}</script>`, notes = Object.fromEntries(Object.keys(own).map((id) => [id, noteOf(id)]).filter(([, n]) => n));
  return { missing, html: [tag('game-lines', { version: 1, language: 'en', lines: every, notes, max: Object.fromEntries(Object.keys(own).map((id) => [id, MAX[id] ?? MAX[kind(id)]]).filter(([, n]) => n)), names: ['gecam'], brief: BRIEF }), tag('game-translations', more), tag('lab-heads', heads)].join('\n') };
}
const noteOf = (id) => NOTES[id] ?? NOTES[kind(id)];
const BRIEF = 'The start page of gecam, a game engine for AI agents whose games look like camera footage of the 1980s and 90s. It looks like the menu of an old video recorder with a shelf of tapes. Short, dry, friendly sentences for people who play, a little proud and never loud. The reader is addressed as in the menus of the games.';

if (process.argv[1] === import.meta.filename) {
  const at = process.argv.indexOf('--add'), own = lines();
  if (at > 0) {
    const a = json(process.argv[at + 1]), bad = [], t = { by: a.by, lines: {} }; if (!FIRST.includes(a.language)) { console.error(`"language" is ${JSON.stringify(a.language)}: ${FIRST.join(', ')}`); process.exit(1); } const had = stored(a.language)?.lines ?? {};
    for (const [id, english] of Object.entries(own)) { const theirs = a.lines?.[id] ?? (had[id]?.[0] === english ? had[id][1] : undefined); if (theirs === undefined) { bad.push(`${id}: missing`); continue; } const no = wrong(id, english, theirs); if (no) bad.push(`${id}: ${no}`); else t.lines[id] = [english, theirs]; }
    for (const id of Object.keys(a.lines ?? {})) if (!(id in own)) bad.push(`${id}: no such line`);
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, `${a.language}.json`), `{\n "by": ${JSON.stringify(t.by)},\n "lines": {\n${Object.keys(t.lines).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(t.lines[id])}`).join(',\n')}\n }\n}\n`);
    console.log(bad.length ? bad.join('\n') : `${a.language}: all ${Object.keys(own).length} lines`); process.exit(bad.length ? 1 : 0);
  }
  const out = path.join(ROOT, '.cache/translate'); fs.mkdirSync(out, { recursive: true });
  for (const code of FIRST) { const had = stored(code)?.lines ?? {}, left = Object.entries(own).filter(([id, e]) => had[id]?.[0] !== e), f = path.join(out, `lab-${code}.json`); if (left.length) fs.writeFileSync(f, JSON.stringify({ language: code, name: nameOf(code), brief: BRIEF, lines: Object.fromEntries(left.map(([id, text]) => [id, { text, note: noteOf(id), ...(MAX[id] ?? MAX[kind(id)] ? { max: MAX[id] ?? MAX[kind(id)] } : {}) }])), titles: Object.fromEntries(Object.entries(borrowed(code)).filter(([id]) => kind(id) === 'name')) }, null, 1)); console.log(`${code.padEnd(8)} ${left.length ? `${left.length} of ${Object.keys(own).length} lines are missing: ${path.relative(ROOT, f)}` : `all ${Object.keys(own).length} lines`}`); }
}
