// Translations. They lie beside what they translate, one file for each language: games/<name>/words/<code>.json, and library/words/<code>.json for the lines the engine itself shows, which are translated once for all
// games. Each line lies there with the English it was made from: when that changes, the translation no longer counts, and is asked for again. Every build puts what fits into its page, behind the game's own lines, as
// https://52in1.com/lib/hub/languages.md has it; engine/src/core/tongue.ts shows it there. Nothing here translates: whoever does gets a file with all he has to know (`gecam translate`), and what he gives back is checked.
import fs from 'node:fs'; import path from 'node:path';
import { OWN } from '../../engine/src/core/own-lines.ts'; import { FORMS, width } from '../../engine/src/core/tongue.ts'; import { ROOT } from './library.mjs';

/** The ten most spoken languages in the world but English, and Japanese: those a translation is asked for when nobody says otherwise. */
export const FIRST = ['zh-Hans', 'hi', 'es-419', 'ar', 'fr', 'bn', 'pt-BR', 'ru', 'id', 'ja'];
const LETTERS = { zh: /\p{Script=Han}/u, ja: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, hi: /\p{Script=Devanagari}/u, ar: /\p{Script=Arabic}/u, bn: /\p{Script=Bengali}/u, ru: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, ko: /\p{Script=Hangul}/u, el: /\p{Script=Greek}/u, he: /\p{Script=Hebrew}/u, fa: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, ta: /\p{Script=Tamil}/u, te: /\p{Script=Telugu}/u, th: /\p{Script=Thai}/u };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), all = (l) => (typeof l === 'string' ? [l] : Object.values(l ?? {})), tagsOf = (t) => t.match(/\{[^{}]*\}/g) ?? [], ENGINE = path.join(ROOT, 'library/words');
/** The plural forms a language tells apart. */
export const formsOf = (code) => { const has = new Set(new Intl.PluralRules(code).resolvedOptions().pluralCategories); return FORMS.filter((f) => has.has(f)); };
/** Those of a line that stand for one number alone in this language: there it may go without saying, "the last reel". The Russian `one` is 21 and 101 as well, the French one is none too, unless the line has words of its own for that. */
export const aloneIn = (code, zero = false) => { const rules = new Intl.PluralRules(code), many = {}; for (let n = 0; n <= 1000; n++) { const f = zero && n === 0 ? 'zero' : rules.select(n); many[f] = (many[f] ?? 0) + 1; } return FORMS.filter((f) => many[f] === 1); };
export const nameOf = (code) => { try { const n = new Intl.DisplayNames([code], { type: 'language' }).of(code); return n ? n[0].toLocaleUpperCase(code) + n.slice(1) : code; } catch { return code; } };
const spoken = (code) => { try { return typeof code === 'string' && Intl.getCanonicalLocales(code)[0] === code; } catch { return false; } };

/** Where the translations of a game lie, or those of the engine's own lines (null). */
export const wordsDir = (dir) => (dir ? path.join(dir, 'words') : ENGINE);
/** { code: { by, names, lines: { id: [english, theirs] } } } of a folder; a file that cannot be read says so. */
export function storeOf(dir) {
  const d = wordsDir(dir), out = {}; if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d).filter((n) => n.endsWith('.json')).sort()) { const code = f.slice(0, -5); let t; try { t = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch (e) { throw new Error(`${path.relative(ROOT, path.join(d, f))} is no JSON (${e.message}).\n  Fix: take the last good one from git, or delete it and make it again with: ./gecam translate`); } if (spoken(code) && t?.lines) out[code] = t; }
  return out;
}
/** What is written into the store, by id, so that a change shows as the lines it changes. */
function keep(dir, code, t) { const d = wordsDir(dir), ids = Object.keys(t.lines).sort(); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${code}.json`), `{\n "by": ${JSON.stringify(t.by)},\n${t.names && Object.keys(t.names).length ? ` "names": ${JSON.stringify(t.names)},\n` : ''} "lines": {\n${ids.map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(t.lines[id])}`).join(',\n')}\n }\n}\n`); }

/** The engine's own lines as a list like that of a game: { lines, notes, max }. */
export function engineLines() { const lines = {}, notes = {}, max = {}; for (const l of Object.values(OWN)) for (const [id, text, note, room] of l) if (!id.startsWith('dev.')) { lines[id] = text; if (note) notes[id] = note; if (room) max[id] = room; } return { lines, notes, max, names: [], brief: BRIEF }; }
const BRIEF = 'The words that the game engine itself shows in every game made with it: menus, settings, buttons, results, what the display of an old video camera writes. The games look like films shot with a camcorder in the 1980s and 90s, some of them horror, chases, police footage. Plain, short, calm, the way the menus of a video recorder speak; never jokes. The player is anybody: a man or a woman.';

/** Is that a translation of this line? { wrong } why it cannot be taken, or { doubt } what somebody should look at. */
export function judge(code, line, theirs, max) {
  const text = (v) => typeof v === 'string' && /\S/.test(v), lang = code.split('-')[0];
  if (typeof line === 'string' ? !text(theirs) : !theirs || typeof theirs !== 'object' || Array.isArray(theirs) || !Object.values(theirs).every(text)) return { wrong: typeof line === 'string' ? 'it is no text' : `it needs plural forms: ${[...new Set([...(line.zero ? ['zero'] : []), ...formsOf(code)])].join(', ')}` };
  if (typeof line !== 'string') { const need = [...new Set([...(line.zero ? ['zero'] : []), ...formsOf(code)])], lacks = need.filter((f) => !(f in theirs)), odd = Object.keys(theirs).filter((f) => !need.includes(f)); if (lacks.length || odd.length) return { wrong: `its plural forms are ${Object.keys(theirs).join(', ')}, and this language needs ${need.join(', ')}` }; }
  const alone = typeof line === 'string' ? [] : aloneIn(code, !!line.zero), times = (l, x) => l.filter((y) => y === x).length;
  for (const [form, t] of typeof theirs === 'string' ? [['', theirs]] : Object.entries(theirs)) {
    const count = alone.includes(form), from = typeof line === 'string' ? line : (count ? line[form] : null) ?? line.other, want = tagsOf(from), has = tagsOf(t); if (/[{}]/.test(t.replace(/\{[^{}]*\}/g, ''))) return { wrong: 'a brace stands alone' };
    const odd = [...new Set([...want, ...has])].flatMap((x) => { const [w, h] = [times(want, x), times(has, x)]; return !all(line).some((l) => l.includes(x)) ? [`${x} is new`] : h < w && !(count && x === '{count}') ? [h ? `${x} stands there ${h === 1 ? 'once' : `${h} times`}, in the original ${w === 2 ? 'twice' : `${w} times`}` : `${x} is missing${x === '{count}' && form !== 'other' ? ` in "${form}", which means more than one number in this language` : ''}`] : h > Math.max(w, 1) ? [`${x} stands there ${h === 2 ? 'twice' : `${h} times`}`] : h > w && x !== '{count}' ? [`${x} stands there, in the original only in another form, and nobody could fill it here`] : []; }); if (odd.length) return { wrong: `its tags are not those of the original: ${odd.join(', ')}` };
    const pairs = has.filter((x) => /^\{\/?[a-z]+(=|\})/.test(x) && (x.includes('=') || x.startsWith('{/'))); let open = 0; for (const p of pairs) { open += p.startsWith('{/') ? -1 : 1; if (open < 0) return { wrong: `${p} stands before what it closes` }; }
  }
  const words = all(line).join(' ').replace(/\{[^{}]*\}/g, ' '), said = all(theirs).join(' ').replace(/\{[^{}]*\}/g, ' '), wide = Math.max(...all(theirs).map(width));
  if (max && wide > max * 1.15 + 1) return { doubt: `${wide} wide, and there is room for ${max}` };
  if (LETTERS[lang] && /\p{Ll}{4}/u.test(words) && !LETTERS[lang].test(said)) return { doubt: 'not one letter of the language is in it' };
  return {};
}

/** All that fits this page, language by language: { code: { by, names, lines } }, and which are still English. `theirs`: what somebody else has put into an older page of this game (`carried` in lines.mjs); what lies in the store comes first. */
export function translated(dir, block, theirs = null) {
  const [game, engine] = [storeOf(dir), storeOf(null)], out = {}, left = {}, ids = Object.keys(block.lines).filter((id) => !id.startsWith('dev.'));
  for (const code of new Set([...Object.keys(game), ...Object.keys(theirs ?? {})])) { // a language is one of this game when somebody has translated the game into it; the engine's lines alone would make a menu in Spanish round an English game
    const lines = {}; for (const id of ids) { const l = game[code]?.lines[id] ?? engine[code]?.lines[id]; if (l && same(l[0], block.lines[id])) lines[id] = l[1]; else if (theirs?.[code]?.lines?.[id] !== undefined) lines[id] = theirs[code].lines[id]; }
    const n = ids.filter((id) => !(id in lines)).length; if (Object.keys(lines).length) { out[code] = { by: game[code]?.by ?? theirs?.[code]?.by ?? engine[code]?.by ?? '', ...(game[code]?.names || theirs?.[code]?.names ? { names: { ...theirs?.[code]?.names, ...game[code]?.names } } : {}), lines }; left[code] = n; }
  }
  return { all: out, left };
}
export const translationsTag = (t) => (Object.keys(t).length ? `<script type="application/json" id="game-translations">${JSON.stringify(t).replace(/</g, '\\u003c')}</script>` : '');

const RULES = [
  'Translate every line under "lines" into the language named here, as a novel or an indie film is translated: its meaning, voice and tone; a joke that cannot survive keeps its meaning; swearing stays as strong. The floor is that a native speaker can play and follow it without confusion.',
  'A name, a term and the form of "you" stay the same throughout. The game speaks to its player with one form of "you"; people in it speak to each other as they stand to each other.',
  'Copy each {tag} exactly, every one of them, and none that is not in the original; it may move within the line. What stands in a blank is a name, a number or another line and stays as it is: word the line round it.',
  'A line with "forms" is answered with an object that has exactly those forms. {count} may be left out only in those that "without_count" names: each of them means one number alone in this language. All others stand for several, as "one" does for 1, 21 and 101 in Russian.',
  '"max" is how wide the line may be: whole letters, a Chinese, Japanese or Korean one counts two, tags nothing. Labels and buttons are short: prefer the short word.',
  'Names under "names" stay as written in languages with Latin letters; in others they are spelled by sound, always the same way, and each spelling goes into "names" of the answer. A well-known place takes the form everybody uses (Tóquio, Alaska), and a name that says what somebody is (Matron) may be translated by its meaning, everywhere alike. Words that are not on that list are translated.',
  'Lines are read where they stand: one whose id begins with "checkpoint." only inside "From {place}", in the case and with the article that goes with it; an action only on a button or behind "Hold"; what somebody says only as long as it is heard, so no longer than the English. A word that means two things ("Light", "Case", "Left") is looked up in the game.',
  'Units and money stay as written, unless the figure says something else to your readers (a shoe size). Quotation marks, dashes and the space before punctuation follow the language.',
  'Answer with one JSON file: { "language": "<code>", "by": "<who translated it>", "names": { "Ray": "..." }, "lines": { "<id>": "..." } }. Then: ./gecam translate <what> --add <that file>',
];

/** `gecam translate <game|engine>`: what is missing, a file for whoever translates each language; with --add: takes what came back. */
export async function translate(c) {
  const what = c.rest[0]; if (!what) c.oops('gecam translate needs a game, or the word engine', './gecam translate games/<name>   (the engine\'s own lines, once for all games: ./gecam translate engine)');
  const dir = what === 'engine' ? null : c.gameDir(), name = dir ? path.basename(dir) : 'engine', rel = (f) => c.rel(f); let list;
  if (dir) { const { wordsOf } = await import('./lines.mjs'), w = await wordsOf(dir); if (w.failed) c.oops(`the words of ${rel(dir)} cannot be read: ${w.failed}`, 'see ./gecam check'); const { block } = w; list = { ...block, notes: block.notes ?? {}, max: block.max ?? {}, names: block.names ?? [], brief: block.brief ?? '' }; } else list = engineLines();
  const mine = Object.keys(list.lines).filter((id) => !id.startsWith('dev.') && (!dir || !id.startsWith('engine.'))), store = storeOf(dir);
  if (c.flags.add !== undefined) {
    // One or several, as the shell gives them (`--add back/*.json`) or with commas. All of them are read before anything of any is taken: with one that is broken nothing has changed.
    const names = [...(c.flags.add === true ? [] : fs.existsSync(String(c.flags.add)) ? [String(c.flags.add)] : String(c.flags.add).split(',')), ...c.rest.slice(1)].map((f) => f.trim()).filter(Boolean); let bad = 0; if (!names.length) c.oops('--add does not say which file', `./gecam translate ${what} --add back-ja.json [back-fr.json ...]`);
    const files = names.map((f) => {
      let t; try { t = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { c.oops(`${f} cannot be read: ${e.message}`, 'one JSON file: { "language": "ja", "by": "...", "names": {}, "lines": { "<id>": "..." } }'); }
      if (!t?.lines || typeof t.lines !== 'object' || Array.isArray(t.lines)) c.oops(`${f} has no lines`, '"lines": { "<id>": "..." }'); const code = t.language ?? /-([a-z]{2,3}(?:-[A-Z][A-Za-z]+|-\d+)*)\.json$/.exec(f)?.[1]; if (!spoken(code)) c.oops(`${f} does not say which language it is`, `"language": one of the codes in https://52in1.com/lib/hub/languages.md, such as ${FIRST.join(', ')}`); return { t, code };
    });
    for (const { t, code } of files) {
      const before = bad, spelled = t.names && typeof t.names === 'object' && !Array.isArray(t.names) ? Object.entries(t.names) : [], had = store[code] ?? { lines: {} }, next = { by: String((typeof t.by === 'string' && t.by) || (had.by ?? '')).slice(0, 120), names: { ...had.names, ...Object.fromEntries(spelled.filter(([, v]) => typeof v === 'string' && /\S/.test(v))) }, lines: Object.fromEntries(Object.entries(had.lines).filter(([id, l]) => mine.includes(id) && same(l[0], list.lines[id]))) }; let n = 0; const say = [];
      for (const [who, v] of spelled) if (!(typeof v === 'string' && /\S/.test(v))) { bad++; say.push(`  the name ${JSON.stringify(who)}: NOT TAKEN, its spelling is no text`); }
      for (const [id, l] of Object.entries(t.lines)) { if (!mine.includes(id)) { bad++; say.push(`  ${id}: no line of ${name}`); continue; } const { wrong, doubt } = judge(code, list.lines[id], l, list.max[id]); if (wrong) { bad++; say.push(`  ${id}: NOT TAKEN, ${wrong}\n      ${JSON.stringify(list.lines[id])}\n      ${JSON.stringify(l)}`); continue; } if (doubt) say.push(`  ${id}: taken, but ${doubt}: ${JSON.stringify(l)}`); next.lines[id] = [list.lines[id], l]; n++; }
      // Of a file in which not one line is right nothing is taken: neither its names nor who made it. Nor of an empty one.
      const taken = n > 0 || (bad === before && spelled.length > 0); if (taken) { keep(dir, code, next); store[code] = next; } console.log(`${code}  ${taken ? `${n} lines taken, ${mine.filter((id) => !next.lines[id]).length} still English  -> ${rel(path.join(wordsDir(dir), `${code}.json`))}` : 'nothing taken, all is as it was'}${say.length ? `\n${say.slice(0, 60).join('\n')}${say.length > 60 ? `\n  ... and ${say.length - 60} more` : ''}` : ''}`);
    }
    if (bad) process.exitCode = 1; return;
  }
  const to = c.flags.to ? String(c.flags.to).split(/[,\s]+/).filter(Boolean) : [...new Set([...FIRST, ...Object.keys(store)])]; for (const code of to) if (!spoken(code)) c.oops(`"${code}" is no code of a language`, `those of https://52in1.com/lib/hub/languages.md: ${FIRST.join(' ')}`);
  const out = path.join(ROOT, '.cache/translate'); let asked = 0; fs.mkdirSync(out, { recursive: true });
  for (const code of to) {
    const had = store[code]?.lines ?? {}, open = mine.filter((id) => !(had[id] && same(had[id][0], list.lines[id]))); if (!open.length) { console.log(`${code.padEnd(8)} all ${mine.length} lines`); continue; } asked++;
    const f = path.join(out, `${name}-${code}.json`), lines = Object.fromEntries(open.map((id) => { const l = list.lines[id], forms = typeof l === 'string' ? null : [...new Set([...(l.zero ? ['zero'] : []), ...formsOf(code)])], alone = forms ? aloneIn(code, !!l.zero) : []; return [id, { en: l, ...(list.notes[id] ? { note: list.notes[id] } : {}), ...(list.max[id] ? { max: list.max[id] } : {}), ...(forms ? { forms } : {}), ...(alone.length ? { without_count: alone } : {}) }]; }));
    const known = Object.entries(had).filter(([id]) => !open.includes(id)).slice(0, 40).map(([, l]) => l); fs.writeFileSync(f, `${JSON.stringify({ language: code, called: nameOf(code), what: dir ? `the game "${typeof list.lines[mine.find((id) => id.startsWith('title.'))] === 'string' ? list.lines[mine.find((id) => id.startsWith('title.'))] : name}"` : 'the engine\'s own lines', rules: RULES, brief: list.brief, names: list.names, ...(store[code]?.names ? { spelled: store[code].names } : {}), ...(known.length ? { so_far: known } : {}), lines }, null, 1)}\n`);
    console.log(`${code.padEnd(8)} ${String(open.length).padStart(4)} of ${mine.length} lines are missing: ${rel(f)}`);
  }
  if (asked) console.log(`Each file holds the rules, the brief and the lines. What comes back: ./gecam translate ${what} --add <file>`);
  if (dir) { const E = storeOf(null), its = Object.keys(list.lines).filter((id) => id.startsWith('engine.')), less = to.filter((code) => its.some((id) => !(E[code]?.lines[id] && same(E[code].lines[id][0], list.lines[id])))); if (less.length) console.log(`Of the engine's own lines in this game some are missing in ${less.join(', ')}: ./gecam translate engine`); }
}
