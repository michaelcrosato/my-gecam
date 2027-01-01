// Reads a game's description without a browser: what its first second would complain about is known in the check already.
import { execFile } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { build } from 'esbuild';
import { entryOf } from './bundle.mjs'; import { listed, ROOT, shown } from './library.mjs'; import { sourceMapper } from './sourcemap.mjs'; import { flat } from './speakers.mjs';

/** What stands before the answer of the other process: a game may print things of its own. */
const ANSWER = 'gecam:spec '; let count = 0;
/**
 * The engine's own checks (core/errors.ts) stop at the first mistake. Here each is written down and they go on, and what was wrong or missing counts as left out, or as what was probably meant, or has something in it that is no word at all (NOBODY): else one wrong date is told twice, and behind
 * a missing title nothing more is looked at. What is then said of such a word nobody has to hear. Whoever changes those two places changes them here as well: the tests of `check` say so.
 */
const NOBODY = '\u2060', goesOn = (text) => [[/throw (new GecamError\(where, problem, fix\));/, '{ const e = $1, all = (globalThis as any).gcAll; if (all) { all.push(e.message); return undefined as never; } throw e; }'], [/\n {2}return out;\n\}/, `
  for (const k in rules) {
    const r = rules[k]!, spec = Array.isArray(r) ? r[0] : r, kinds = spec.replace(/\\?$/, '').split('|'), v = out[k]; if (v === undefined ? Array.isArray(r) || spec.endsWith('?') : kinds.some((t) => (TYPES[t] ? TYPES[t]!(v) : v === t))) continue;
    if (Array.isArray(r)) out[k] = r[1]; else if (spec.endsWith('?')) delete out[k]; else if (kinds.some((t) => !TYPES[t])) { const words = kinds.filter((t) => !TYPES[t]); out[k] = nearest(String(v), words, 1)[0] ?? words[0]; } else out[k] = ({ string: '${NOBODY}', number: 1, positive: 1, integer: 1, boolean: true, function: () => {}, object: {}, array: [], point: [0, 0], color: '#ffffff' } as Record<string, unknown>)[kinds[0]!];
  }$&`]].reduce((t, [from, to]) => { if (!from.test(t)) throw new Error(`core/errors.ts has changed, and tools/lib/spec.mjs does not know it any more: ${from}`); return t.replace(from, to); }, text);
/**
 * The mistakes in title, options, controls or own actions of a game, in the words of the engine, or what stops its code before there is any world; null when there is none. All of them at once, or whoever has written three would come back three times. The code outside of build() has to run for that,
 * and nobody has decided yet to play this game: so it does in a process of its own, which may read three.js and no other file (the engine is in it), for so many `seconds` at most. What only a browser has is no mistake; it shows there.
 * `texts`: goals and hints it shows later, [where, text]: a button that is named in braces and does not exist, or has no such way, stops the game there, as one in `help` does before it begins.
 */
export async function wrongSpec(dir, seconds = 30, texts = [], also = {}) {
  const SRC = path.join(ROOT, 'engine/src'), file = path.join(ROOT, '.cache', `spec-${process.pid}-${++count}.mjs`), out = await build({
    stdin: { contents: `const all: string[] = ((globalThis as any).gcAll = []);\nimport { compileActions, assertNoClash } from 'gecam/input/actions.ts'; import { createInput } from 'gecam/input/input.ts'; import { NAMED } from 'gecam/input/prompts.ts'; import { setsOf } from 'gecam/input/sets.ts'; import { checkActions } from 'gecam/ui/hud.ts';\nlet say: object = {}, names: string[] | null = null;
const told = (e: any): boolean => { const ours = ['GecamError', 'InputError'].includes(e?.name) || /\\n\\s*Fix: /.test(e?.message ?? ''); if (ours) all.push(e.message); return ours; }, tries = <T>(fn: () => T, or: T): T => { try { return fn(); } catch (e) { if (!told(e)) throw e; return or; } };
try {
  const spec = (await import(${JSON.stringify(entryOf(dir))})).default, { actionsOf } = await import('gecam/core/game.ts'), a = actionsOf(spec); names = Object.keys(spec.challenges ?? {}); let own = Object.keys(a).flatMap((n) => tries(() => compileActions(n, a[n]), []));
  for (let n = 0; n < 9; n++) try { assertNoClash(own); break; } catch (e: any) { const other = told(e) && /^Actions ".*?" and "(.*?)"/.exec(e.message)?.[1]; if (!other) throw e; own = own.filter((x) => x.name !== other); } // the next one, without the second of these two
  const has = (name: string): boolean => { const [n, mode] = name.split('@'); return !!a[n] && (!mode || [a[n]].flat().some((d: any) => d.mode === undefined || [d.mode].flat().includes(mode))); }, help = (Array.isArray(spec.help) ? spec.help : []).map(String); for (const l of help) for (const [, name] of l.matchAll(NAMED)) if (!has(name)) all.push(\`game: help says {\${name}}, and there is no such action\\n  Fix: write one of these in the braces: \${Object.keys(a).join(', ')}.\`); // the rule of core/session.ts
  let input: any = null; try { input = createInput({ actions: a, controls: setsOf(spec.controls), env: { window: new EventTarget(), document: null, getGamepads: () => [], storage: null, coarse: false } } as any); } catch (e: any) { if (!all.includes(e?.message) && !told(e)) throw e; } // what only all of them together show: a name that is ours, the button of the pause
  if (input) for (const [where, text] of [...help.filter((l: string) => [...l.matchAll(NAMED)].every(([, name]) => has(name))).map((l: string) => ['game: help', l]), ...${JSON.stringify(texts)}]) try { checkActions(input, text, ''); } catch (e: any) { if (!e?.fix) throw e; const no = /^\\('(.+?)'\\)/.exec(e.message)?.[1]; all.push(\`\${where}\${no ? \` names the button {\${no}}, and there is no such action\` : e.message.split('\\n')[0].replace(/\\.$/, '')}\\n  Fix: \${e.fix}\`); }
} catch (e: any) { if (!told(e) && e instanceof Error && !(e instanceof ReferenceError || e instanceof TypeError)) say = { wrong: e.message || 'an error without a word', stack: e.stack }; } // something that is not there, or is no function here, may be there in a browser
{ const each = [...new Map(all.filter((m) => !m.includes('${NOBODY}')).map((m) => [/^.*? says ".*?"(?=: )/.exec(m)?.[0] ?? m, m] as const).reverse()).values()].reverse(); if (each.length) say = { wrong: each.slice(0, 8).join('\\n') }; } // what comes after the first may be broken by it: only what the engine itself says of it counts, and of one value that is read word by word only the first word
process.stdout.write('\\n${ANSWER}' + JSON.stringify({ ...say, names }) + '\\n', () => process.exit(0));`, resolveDir: ROOT, loader: 'ts' },
    absWorkingDir: ROOT, bundle: true, write: false, format: 'esm', platform: 'node', target: 'node24', logLevel: 'silent', external: ['three', 'three/*'], sourcemap: 'inline', sourcesContent: false, define: { 'process.env.NODE_ENV': '"production"' }, // as in the page
    plugins: [{ name: 'gecam', setup(b) { b.onResolve({ filter: /^gecam$/ }, () => ({ path: path.join(SRC, 'index.ts') })); b.onResolve({ filter: /^gecam\// }, (a) => ({ path: path.join(SRC, a.path.slice(6)) }));
      b.onLoad({ filter: /engine\/src\/core\/errors\.ts$/ }, (a) => ({ loader: 'ts', contents: goesOn(fs.readFileSync(a.path, 'utf8')) })); } }],
  });
  const code = out.outputFiles[0].text, three = path.join(ROOT, 'node_modules/three'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, code);
  try {
    const { e, said, err } = await new Promise((done) => execFile(process.execPath, ['--permission', ...new Set([file, path.join(ROOT, 'node_modules') /* it may be a link, in a second working copy */, ...[three, fs.realpathSync(three)].map((d) => path.join(d, '*'))].map((f) => `--allow-fs-read=${f}`)), '--max-old-space-size=700', '--disable-warning=ExperimentalWarning', '--disable-warning=SecurityWarning', file], { timeout: seconds * 1000, killSignal: 'SIGKILL', maxBuffer: 1e8, env: { SystemRoot: process.env.SystemRoot } }, (e, said, err) => done({ e, said, err })));
    const at = said.lastIndexOf(`\n${ANSWER}`); if (at < 0) return e?.killed ? `the code outside of build() had not come to an end after ${seconds} seconds.\n  Fix: look for a loop that never ends: nothing in the world moves before build() is called.` : `the code outside of build() ended without a word: ${err.split('\n').find((l) => /^\s*(?:\w*Error\b|Error \[)/.test(l))?.trim() || err.trim().split('\n').filter((l) => !/^Node\.js v/.test(l)).at(-1) || e?.message || 'nobody knows why'}`; // node's own last line is only its version
    const { wrong, stack, names } = JSON.parse(said.slice(at + ANSWER.length + 1)); also.names = names; if (!wrong || !stack) return wrong ?? null;
    const where = sourceMapper(code, ROOT), own = [...stack.matchAll(/\/spec-[\d-]+\.mjs:(\d+):(\d+)/g)].map((m) => where(+m[1], +m[2])).find((p) => p?.file.startsWith(fs.realpathSync(dir) + path.sep)); return `${wrong}${own ? `\n    at ${shown(own.file)}:${own.line}, before there is any world` : ''}`;
  } finally { fs.rmSync(file, { force: true }); }
}

/** The names of its challenges, read in the same way, in a second and without a browser. Null where only a browser can tell. */
export const challengesOf = async (dir) => { const also = {}; await wrongSpec(dir, 30, [], also); return also.names ?? null; };

/** Calls that take the name of a library thing, and the kinds that are meant. */
const NAMED = [['props\\.add', ['model', 'boat']], ['props\\.scatter', ['model']], ['props\\.picture', ['picture']], ['props\\.material', ['material']], ['people\\.add', ['person']], ['vehicles\\.add', ['vehicle', 'aircraft', 'boat']], ['sound\\.play', ['sound']], ['sound\\.ambience', ['ambience']], ['sound\\.music', ['music']], ['sky\\.backdrop', ['backdrop']]].map(([call, kinds]) => [new RegExp(`\\b${call}\\(\\s*(?=\\[|(["'\`])[\\w-]+\\1)`, 'g'), kinds]);
/** The names a call is given, [name, where it stands]: the one that comes first, or those of the list that does. Of `late ? 'a' : 'b'` that is both; what something is compared with, or what stands in brackets of its own, is none. */
function* names(text, from) {
  const list = text[from] === '['; let at = from; for (const part of list ? listed(text, from + 1).parts : [/^(["'`])[\w-]+\1/.exec(text.slice(from, from + 200))[0]]) { at = text.indexOf(part, at); for (const m of part.matchAll(/(?:^|[?:]\s*)(["'`])([\w-]+)\1(?=\s*(?::|$))/g)) yield [m[2], at + m.index + m[0].length]; at += part.length; }
}
const HOW = { vehicle: 'g.vehicles.add', aircraft: 'g.vehicles.add', boat: 'g.vehicles.add', model: 'g.props.add', person: 'g.people.add', picture: 'g.props.picture', material: 'g.props.material', sound: 'g.sound.play', ambience: 'g.sound.ambience', music: 'g.sound.music', backdrop: 'g.sky.backdrop' };
/** What makes a run another one each time, or goes on while the game stands still. */
const FOREIGN = [[/\bMath\.random\s*\(/g, 'Math.random makes every run different', 'use g.rng.next(), g.rng.range(a, b) or g.rng.pick(list).'], [/\b(?:Date\.now|performance\.now)\s*\(|\bnew Date\s*\(\s*\)/g, 'real time breaks replays and tests', 'use g.time.'], [/\b(?:setTimeout|setInterval)\s*\(/g, 'timers run on while the game is paused', 'use g.after(seconds, fn) or g.run(function* () { yield seconds; ... }).']];
/** Names of library things that are none, and the browser's own chance and clocks, in the code of a game as it runs, without its comments and without what it takes from elsewhere: [{ file, line, what, fix }]. `like(id, kinds)`: what may have been meant. */
export async function wrongCalls(files, items, like) {
  // The bundler goes through links: a file is known by where it lies, and named as it was asked for.
  const out = new Map(), own = new Map(files.map((f) => (typeof f === 'string' ? [fs.realpathSync(f), path.resolve(f)] : [f.file, f.file]))), put = ({ file, line }, what, fix) => own.has(file) && out.set(`${file}:${line} ${what}`, { file: own.get(file), line, what, fix });
  // What a game has taught its people counts. Where the name of one comes out of a constant or a table, every word of the source may be it, but not one that stands in an order alone.
  const all = await flat(files), found = (re, n = 1) => new Set(all.flatMap(({ text }) => [...text.matchAll(re)].map((m) => m[n]))), taught = found(/\.teach\(\s*(['"`])([\w-]+)\1/g, 2); if (found(/\.teach\(\s*[^\s'"`]/g, 0).size) for (const { text } of all) for (const w of text.replace(/\.act\(\s*(["'`])[\w-]+\1/g, '').match(/[\w-]+/g) ?? []) taught.add(w);
  // A curtain of the game's own may have an act() as well: then only whom it has added itself is known to be somebody.
  const others = found(/(?<![\w$.'"`])act\s*(?:\([^()]*\)\s*\{|[:=]\s*(?:async\s*)?(?:function\b|\(|[\w$]+\s*=>))/g, 0).size > 0, people = found(/([\w$]+)\s*[=:]\s*(?:[\w$]+\.)*people\.add\(/g), { MOVES } = await import('../../engine/src/people/moves/index.ts'), { near: alike } = await import('./moves.mjs');
  for (const { text, where } of all) {
    const added = new Set(others ? [...text.matchAll(/\bpeople\.add\(/g)].map((m) => { const { end } = listed(text, m.index + m[0].length); return end + /^[\s?]*/.exec(text.slice(end, end + 99))[0].length; }) : []); // g.people.add(...).act(...)
    for (const m of text.matchAll(/\.act\(\s*(?=(["'`])[\w-]+\1)/g)) if (!others || added.has(m.index) || people.has(/([\w$]+)\s*\??$/.exec(text.slice(Math.max(0, m.index - 80), m.index))?.[1])) for (const [said, stands] of names(text, m.index + m[0].length)) { const name = said.replace(/^act:/, ''); if (MOVES[name] || taught.has(name) || name === 'reload' || name.length < 3 /* an example in a text */) continue; const close = alike(name).slice(0, 3); put(where(stands), `there is no movement "${said}"`, `${close.length ? `did you mean ${close.map((n) => `"${n}"`).join(', ')}? ` : ''}In your own words: ./gecam find ${name.replace(/[^a-zA-Z]+/g, ' ').trim() || '<words>'} --kind move`); }
    for (const [re, kinds] of NAMED) for (const m of text.matchAll(re)) for (const [said, stands] of names(text, m.index + m[0].length)) {
      const id = kinds[0] === 'ambience' && !said.startsWith('amb_') ? `amb_${said}` : said, it = items[id] ?? items[said]; if (it && kinds.includes(it.kind)) continue; const at = where(stands), near = it ? [] : like(id, kinds);
      if (it) put(at, `"${said}" is ${/^[aeiou]/.test(it.kind) ? 'an' : 'a'} ${it.kind}, not ${/^[aeiou]/.test(kinds[0]) ? 'an' : 'a'} ${kinds[0]}`, HOW[it.kind] && `${HOW[it.kind]}('${said}', ...)`); else put(at, `the library has no ${kinds[0]} "${said}"`, `${near.length > 20 ? `there are ${near.join(' ')}. ` : near.length ? `did you mean ${near.slice(0, 3).map((n) => `"${n}"`).join(', ')}? ` : ''}./gecam find --kind ${kinds[0]} ${said.replace(/_/g, ' ')}`);
    }
    for (const [re, what, fix] of FOREIGN) for (const m of text.matchAll(re)) put(where(m.index), what, fix);
  }
  return [...out.values()];
}

/**
 * Where a piece of code asks for g.cheat as a whole, as if it were yes or no. It is { safe, endless }, and an object is always there: a game that ends only without it never ends, and TypeScript finds nothing wrong
 * with that. `text`: code without types; the places are counted from its beginning. Another name for it counts as well, `const { cheat } = g`; what a game keeps in its own state, s.cheat or `const { cheat } = s`, does not.
 */
export function cheatAlone(text) {
  const given = [...text.matchAll(/(?<![\w$.])([\w$]+)\s*=\s*(?:[\w$]+\.)*(?:g|game)\.cheat\b(?!\s*(?:\?\.|[.[]))/g)].map((m) => m[1]);
  for (const [, inside] of text.matchAll(/\{([^{}=]*)\}\s*=\s*(?:[\w$]+\.)*(?:g|game)\b(?!\s*(?:\?\.|[.[(]))/g)) { const m = /(?:^|,)\s*cheat\s*(?::\s*([\w$]+)\s*)?(?:,|$)/.exec(inside); if (m) given.push(m[1] ?? 'cheat'); }
  const it = ['(?:[\\w$]+\\.)*(?:g|game)\\.cheat', ...new Set(given)].map((n, k) => (k ? n.replaceAll('$', '\\$') : n)).join('|');
  const asked = new RegExp(`(!\\s*|\\b(?:if|while|Boolean)\\s*\\(\\s*|&&\\s*|\\|\\|\\s*)?(?<![\\w$.])(?:${it})(?![\\w$])(?!\\s*(?:\\?\\.|\\?\\?|[.[:=(]|!=))\\s*(&&|\\|\\||\\?)?`, 'g');
  return [...text.matchAll(asked)].filter((m) => m[1] || m[2]).map((m) => m.index + (m[1]?.length ?? 0));
}
/** The same for the source of a game: [{ file, line, what, fix }]. */
export async function wrongCheats(files) {
  const out = new Map(); for (const { text, where } of await flat(files)) for (const at of cheatAlone(text)) { const { file, line } = where(at); out.set(`${file}:${line}`, { file, line, what: 'g.cheat is asked as if it were yes or no, but it is { safe, endless } and always there: this is the same whatever the player does', fix: 'ask for the one that is meant: if (caught && !g.cheat.safe) g.end(...). safe: nothing hurts him; endless: nothing runs out.' }); }
  return [...out.values()];
}
