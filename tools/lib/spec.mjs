// Reads a game's description without a browser: what its first second would complain about is known in the check already.
import { execFile } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { build } from 'esbuild';
import { entryOf } from './bundle.mjs'; import { listed, ROOT, shown } from './library.mjs'; import { sourceMapper } from './sourcemap.mjs'; import { flat } from './speakers.mjs';

/** What stands before the answer of the other process: a game may print things of its own. */
const ANSWER = 'gecam:spec '; let count = 0;
/**
 * The mistake in title, options, controls or own actions of a game, in the words of the engine, or what stops its code before there is any world; null when there is none. The code outside of build() has to run for that,
 * and nobody has decided yet to play this game: so it does in a process of its own, which may read three.js and no other file (the engine is in it), for so many `seconds` at most. What only a browser has is no mistake; it shows there.
 */
export async function wrongSpec(dir, seconds = 30) {
  const SRC = path.join(ROOT, 'engine/src'), file = path.join(ROOT, '.cache', `spec-${process.pid}-${++count}.mjs`), out = await build({
    stdin: { contents: `import { compileActions, assertNoClash } from 'gecam/input/actions.ts';\nlet say: object = {};\ntry { const spec = (await import(${JSON.stringify(entryOf(dir))})).default, { actionsOf } = await import('gecam/core/game.ts'), a = actionsOf(spec); assertNoClash(Object.keys(a).flatMap((n) => compileActions(n, a[n]))); }
catch (e: any) { if (['GecamError', 'InputError'].includes(e?.name) || /\\n\\s*Fix: /.test(e?.message ?? '')) say = { wrong: e.message }; else if (e instanceof Error && !(e instanceof ReferenceError || e instanceof TypeError)) say = { wrong: e.message || 'an error without a word', stack: e.stack }; } // something that is not there, or is no function here, may be there in a browser
process.stdout.write('\\n${ANSWER}' + JSON.stringify(say) + '\\n', () => process.exit(0));`, resolveDir: ROOT, loader: 'ts' },
    absWorkingDir: ROOT, bundle: true, write: false, format: 'esm', platform: 'node', target: 'node24', logLevel: 'silent', external: ['three', 'three/*'], sourcemap: 'inline', sourcesContent: false, define: { 'process.env.NODE_ENV': '"production"' }, // as in the page
    plugins: [{ name: 'gecam', setup(b) { b.onResolve({ filter: /^gecam$/ }, () => ({ path: path.join(SRC, 'index.ts') })); b.onResolve({ filter: /^gecam\// }, (a) => ({ path: path.join(SRC, a.path.slice(6)) })); } }],
  });
  const code = out.outputFiles[0].text, three = path.join(ROOT, 'node_modules/three'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, code);
  try {
    const { e, said, err } = await new Promise((done) => execFile(process.execPath, ['--permission', ...new Set([file, path.join(ROOT, 'node_modules') /* it may be a link, in a second working copy */, ...[three, fs.realpathSync(three)].map((d) => path.join(d, '*'))].map((f) => `--allow-fs-read=${f}`)), '--max-old-space-size=700', '--disable-warning=ExperimentalWarning', '--disable-warning=SecurityWarning', file], { timeout: seconds * 1000, killSignal: 'SIGKILL', maxBuffer: 1e8, env: { SystemRoot: process.env.SystemRoot } }, (e, said, err) => done({ e, said, err })));
    const at = said.lastIndexOf(`\n${ANSWER}`); if (at < 0) return e?.killed ? `the code outside of build() had not come to an end after ${seconds} seconds.\n  Fix: look for a loop that never ends: nothing in the world moves before build() is called.` : `the code outside of build() ended without a word: ${err.split('\n').find((l) => /^\s*(?:\w*Error\b|Error \[)/.test(l))?.trim() || err.trim().split('\n').filter((l) => !/^Node\.js v/.test(l)).at(-1) || e?.message || 'nobody knows why'}`; // node's own last line is only its version
    const { wrong, stack } = JSON.parse(said.slice(at + ANSWER.length + 1)); if (!wrong || !stack) return wrong ?? null;
    const where = sourceMapper(code, ROOT), own = [...stack.matchAll(/\/spec-[\d-]+\.mjs:(\d+):(\d+)/g)].map((m) => where(+m[1], +m[2])).find((p) => p?.file.startsWith(fs.realpathSync(dir) + path.sep)); return `${wrong}${own ? `\n    at ${shown(own.file)}:${own.line}, before there is any world` : ''}`;
  } finally { fs.rmSync(file, { force: true }); }
}

/** Calls that take the name of a library thing, and the kinds that are meant. */
const NAMED = [['props\\.add', ['model']], ['props\\.scatter', ['model']], ['props\\.picture', ['picture']], ['props\\.material', ['material']], ['people\\.add', ['person']], ['vehicles\\.add', ['vehicle', 'aircraft']], ['sound\\.play', ['sound']], ['sound\\.ambience', ['ambience']], ['sound\\.music', ['music']], ['sky\\.backdrop', ['backdrop']]].map(([call, kinds]) => [new RegExp(`\\b${call}\\(\\s*(?=\\[|(["'\`])[\\w-]+\\1)`, 'g'), kinds]);
/** The names a call is given, [name, where it stands]: the one that comes first, or those of the list that does. Of `late ? 'a' : 'b'` that is both; what something is compared with, or what stands in brackets of its own, is none. */
function* names(text, from) {
  const list = text[from] === '['; let at = from; for (const part of list ? listed(text, from + 1).parts : [/^(["'`])[\w-]+\1/.exec(text.slice(from, from + 200))[0]]) { at = text.indexOf(part, at); for (const m of part.matchAll(/(?:^|[?:]\s*)(["'`])([\w-]+)\1(?=\s*(?::|$))/g)) yield [m[2], at + m.index + m[0].length]; at += part.length; }
}
const HOW = { vehicle: 'g.vehicles.add', aircraft: 'g.vehicles.add', model: 'g.props.add', person: 'g.people.add', picture: 'g.props.picture', material: 'g.props.material', sound: 'g.sound.play', ambience: 'g.sound.ambience', music: 'g.sound.music', backdrop: 'g.sky.backdrop' };
/** What makes a run another one each time, or goes on while the game stands still. */
const FOREIGN = [[/\bMath\.random\s*\(/g, 'Math.random makes every run different', 'use g.rng.next(), g.rng.range(a, b) or g.rng.pick(list).'], [/\b(?:Date\.now|performance\.now)\s*\(|\bnew Date\s*\(\s*\)/g, 'real time breaks replays and tests', 'use g.time.'], [/\b(?:setTimeout|setInterval)\s*\(/g, 'timers run on while the game is paused', 'use g.after(seconds, fn) or g.run(function* () { yield seconds; ... }).']];
/** Names of library things that are none, and the browser's own chance and clocks, in the code of a game as it runs, without its comments and without what it takes from elsewhere: [{ file, line, what, fix }]. `like(id, kinds)`: what may have been meant. */
export async function wrongCalls(files, items, like) {
  // The bundler goes through links: a file is known by where it lies, and named as it was asked for.
  const out = new Map(), own = new Map(files.map((f) => (typeof f === 'string' ? [fs.realpathSync(f), path.resolve(f)] : [f.file, f.file]))), put = ({ file, line }, what, fix) => own.has(file) && out.set(`${file}:${line} ${what}`, { file: own.get(file), line, what, fix });
  for (const { text, where } of await flat(files)) {
    for (const [re, kinds] of NAMED) for (const m of text.matchAll(re)) for (const [said, stands] of names(text, m.index + m[0].length)) {
      const id = kinds[0] === 'ambience' && !said.startsWith('amb_') ? `amb_${said}` : said, it = items[id] ?? items[said]; if (it && kinds.includes(it.kind)) continue; const at = where(stands), near = it ? [] : like(id, kinds);
      if (it) put(at, `"${said}" is a ${it.kind}, not a ${kinds[0]}`, HOW[it.kind] && `${HOW[it.kind]}('${said}', ...)`); else put(at, `the library has no ${kinds[0]} "${said}"`, `${near.length ? `did you mean ${near.slice(0, 3).map((n) => `"${n}"`).join(', ')}? ` : ''}./gecam find --kind ${kinds[0]} ${said.replace(/_/g, ' ')}`);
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
