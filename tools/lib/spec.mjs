// Reads a game's description without a browser: what its first second would complain about is known in the check already.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { entryOf } from './bundle.mjs'; import { ROOT } from './library.mjs'; import { flat } from './speakers.mjs';

/** The mistake in title, options, controls or own actions of a game, in the words of the engine; null when there is none. */
export async function wrongSpec(dir) {
  const SRC = path.join(ROOT, 'engine/src'), file = path.join(ROOT, '.cache', `spec-${process.pid}.mjs`), out = await build({
    stdin: { contents: `import { compileActions, assertNoClash } from 'gecam/input/actions.ts';\nexport const run = async () => { const spec = (await import(${JSON.stringify(entryOf(dir))})).default, { actionsOf } = await import('gecam/core/game.ts'), a = actionsOf(spec); assertNoClash(Object.keys(a).flatMap((n) => compileActions(n, a[n]))); };`, resolveDir: ROOT, loader: 'ts' },
    absWorkingDir: ROOT, bundle: true, write: false, format: 'esm', platform: 'node', target: 'node24', logLevel: 'silent', external: ['three', 'three/*'],
    plugins: [{ name: 'gecam', setup(b) { b.onResolve({ filter: /^gecam$/ }, () => ({ path: path.join(SRC, 'index.ts') })); b.onResolve({ filter: /^gecam\// }, (a) => ({ path: path.join(SRC, a.path.slice(6)) })); } }],
  });
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, out.outputFiles[0].text);
  try { await (await import(pathToFileURL(file).href)).run(); return null; } catch (e) { return ['GecamError', 'InputError'].includes(e?.name) || /\n\s*Fix: /.test(e?.message ?? '') ? e.message : null; } finally { fs.rmSync(file, { force: true }); } // whatever needs a browser shows there
}

/**
 * Where a piece of code asks for g.cheat as a whole, as if it were yes or no. It is { safe, endless }, and an object is always there: a game that ends only without it never ends, and TypeScript finds nothing wrong
 * with that. `text`: code without types; the places are counted from its beginning. Another name for it counts as well, `const { cheat } = g`; what a game keeps in its own state, s.cheat, does not.
 */
export function cheatAlone(text) {
  const given = [...text.matchAll(/(?<![\w$.])([\w$]+)\s*=\s*(?:[\w$]+\.)*(?:g|game)\.cheat\b(?!\s*(?:\?\.|[.[]))/g)].map((m) => m[1]);
  for (const [, inside] of text.matchAll(/\{([^{}=]*)\}\s*=(?![=>])/g)) { const m = /(?:^|,)\s*cheat\s*(?::\s*([\w$]+)\s*)?(?:,|$)/.exec(inside); if (m) given.push(m[1] ?? 'cheat'); }
  const it = ['(?:[\\w$]+\\.)*(?:g|game)\\.cheat', ...new Set(given)].map((n, k) => (k ? n.replaceAll('$', '\\$') : n)).join('|');
  const asked = new RegExp(`(!\\s*|\\b(?:if|while|Boolean)\\s*\\(\\s*|&&\\s*|\\|\\|\\s*)?(?<![\\w$.])(?:${it})(?![\\w$])(?!\\s*(?:\\?\\.|\\?\\?|[.[:=(]|!=))\\s*(&&|\\|\\||\\?)?`, 'g');
  return [...text.matchAll(asked)].filter((m) => m[1] || m[2]).map((m) => m.index + (m[1]?.length ?? 0));
}
/** The same for the source of a game: [{ file, line, what, fix }]. */
export async function wrongCheats(files) {
  const out = new Map(); for (const { text, where } of await flat(files)) for (const at of cheatAlone(text)) { const { file, line } = where(at); out.set(`${file}:${line}`, { file, line, what: 'g.cheat is asked as if it were yes or no, but it is { safe, endless } and always there: this is the same whatever the player does', fix: 'ask for the one that is meant: if (caught && !g.cheat.safe) g.end(...). safe: nothing hurts him; endless: nothing runs out.' }); }
  return [...out.values()];
}
