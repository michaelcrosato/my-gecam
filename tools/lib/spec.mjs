// Reads a game's description without a browser: what its first second would complain about is known in the check already.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { entryOf } from './bundle.mjs'; import { ROOT } from './library.mjs';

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
