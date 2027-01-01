// Turns a game folder into one JavaScript file: three.js without its WebGL parts, only the engine parts in use, small shaders.
import fs from 'node:fs'; import path from 'node:path';
import { build, transformSync } from 'esbuild';
import { bare, placesIn, quoted, ROOT, shown, sources } from './library.mjs';
const THREE = path.join(ROOT, 'node_modules/three'), SRC = path.join(ROOT, 'engine/src');

const STUBS = {
  'webgl-fallback/WebGLBackend.js': `export default class WebGLBackend { constructor() { throw new Error('WebGPU is required'); } }`,
  'webgl-fallback/nodes/GLSLNodeBuilder.js': 'export default class GLSLNodeBuilder {}',
  'webgl-fallback/utils/WebGLCapabilities.js': 'export default class WebGLCapabilities {}',
  './XRManager.js': 'export default class XRManager { constructor() { this.enabled = false; this.isPresenting = false; this.cameraAutoUpdate = true; } getEnvironmentBlendMode() {} addEventListener() {} dispose() {} renderLayers() {} setAnimationLoop() {} }',
};
/**
 * three.js compiles in slices of 8 ms and waits for the next picture after each: right behind a running game, but a world is opened behind a screen that moves by itself, and there most of
 * the time went into waiting. Longer slices, and only a breath between them; `calm` keeps to short ones and to three.js' own wait, for whatever is compiled behind a running game; and `gate` is what it waits for before it begins, so that two never work in the same picture. Whoever compiles a second time, for what has come since, only tells what is ready where it stands now, and with `unmoved` not even that; and a world that nobody wants any more (`off`) is not compiled to its end. What is not found any more stops the build: then three.js has changed, and this has to be looked at again.
 */
const HASTE = [['>= _compileYieldInterval;', '>= ( this.calm ? 2 : 30 );'], ["if ( typeof requestAnimationFrame === 'undefined' || (", "if ( ! this.calm || typeof requestAnimationFrame === 'undefined' || ("], ['const scheduler = new CompileScheduler();', 'const scheduler = new CompileScheduler(); scheduler.calm = this.calm; const { gate } = this;'],
  ['if ( targetScene === null ) targetScene = scene;', 'if ( targetScene === null ) targetScene = scene; const { off } = this;'], ['for ( const item of compilationPromises ) {', 'if ( gate ) { await gate; await scheduler.yield(); } for ( const item of compilationPromises ) { if ( off?.aborted ) break;'],
  ['await yieldToMain();', 'await new Promise( ( r ) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage( 0 ); } );'],
  ['renderObject.group = item.group;', 'renderObject.group = item.group; if ( this._pipelines.isReady( renderObject ) ) { if ( ! this.unmoved ) for ( const f of [ "updateBefore", "updateForRender", "updateAfter" ] ) this._nodes[ f ]( renderObject ); onLoaded(); continue; }']];
/**
 * Values that all things share lie in one block of the shader, in the order in which they were made (`forAll` in render/still-draws.ts). Those of the camera are made once, and those of a world with each world: they would stand before
 * the camera's in the first and behind them in the second. Then the text is another one, and the graphics card builds every shader of the land once more when a player presses Play: a third of a second.
 */
const ORDER = ['binding.uniforms.sort( ( a, b ) => a.nodeUniform.node.id - b.nodeUniform.node.id );', 'binding.uniforms.sort( ( a, b ) => ( a.nodeUniform.node.ours ?? 0 ) - ( b.nodeUniform.node.ours ?? 0 ) || a.nodeUniform.node.id - b.nodeUniform.node.id );'];
/** Puts other lines into a file of three.js, or says that it has changed. */
const patched = async (file, pairs) => { let s = await fs.promises.readFile(file, 'utf8'); for (const [from, to] of pairs) { if (!s.includes(from)) throw new Error(`three.js has changed: tools/lib/bundle.mjs looks in vain for "${from}"`); s = s.replace(from, to); } return { contents: s, loader: 'js' }; };
const threeSmall = { name: 'three', setup(b) {
  b.onResolve({ filter: /^three(\/webgpu)?$/ }, () => ({ path: THREE + '/src/Three.WebGPU.js', sideEffects: false }));
  b.onResolve({ filter: /^three\/tsl$/ }, () => ({ path: THREE + '/src/Three.TSL.js', sideEffects: false }));
  b.onResolve({ filter: /^three\/(addons|examples\/jsm)\// }, (a) => ({ path: path.join(THREE, 'examples/jsm', a.path.replace(/^three\/(addons|examples\/jsm)\//, '')), sideEffects: false }));
  b.onResolve({ filter: /\.js$/ }, (a) => { for (const k in STUBS) if (a.path.endsWith(k) && a.importer.includes('/three/src/')) return { path: k, namespace: 'stub' }; });
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: STUBS[a.path] }));
  b.onLoad({ filter: /three\/src\/renderers\/common\/Renderer\.js$/ }, (a) => patched(a.path, HASTE)); b.onLoad({ filter: /three\/src\/renderers\/common\/Bindings\.js$/ }, (a) => patched(a.path, [ORDER]));
} };
/** Parts that others reach for by themselves, perhaps long after the test run: a man who draws a gun, a torch that is found, a storm. */
const ALWAYS = ['fx', 'weapons', 'props', 'light'];
/** Leaves out the engine parts a game neither mentions nor touched during its test run. */
function slim(gameDir, only) {
  // A part is asked for as a field of something, g.vehicles, or taken out of it, { vehicles } = g. A function that is called `place`, or `vehicles: false` in a ray, asks for nothing: 860 kB of streets and cars once came into a page with these two.
  const files = sources(gameDir).map((f) => fs.readFileSync(f, 'utf8')), text = files.map(bare).join('\n'), asks = (n) => new RegExp(`[.]\\s*${n}\\b|\\[\\s*(['"\`])${n}\\1\\s*\\]|\\{[^{}]*\\b${n}\\b[^{}]*\\}\\s*(?:=(?!=)|:\\s*\\w*<?Game\\b|\\)|,\\s*[\\w$]+\\s*(?::[^)]*)?\\))`).test(text), used = (n) => ALWAYS.includes(n) || only.has(n) || only.has(`kind:${{ vehicles: 'vehicle', people: 'person' }[n]}`) || asks(n);
  const { open } = placesIn(files.join('\n'), sources(gameDir).some((f) => f.endsWith('.js'))), words = open ? quoted(gameDir).words : new Set();
  return {
    parts(src) { for (const [, name, cls] of [...src.matchAll(/(\w+): ([A-Z]\w*)(?=[,\s])/g)]) if (!used(name)) src = src.replace(new RegExp(`import \\{ ${cls} \\} from '[^']+';\\n`), '').replace(`${name}: ${cls}`, `${name}: quiet()`); return src; },
    places(src) {
      const made = new Set([...only].filter((id) => id.startsWith('place:')).map((id) => id.split(':')[1])); // 'place:street:suburb' is g.place.street
      for (const [line, group, file] of [...src.matchAll(/import \{ (\w+) \} from '\.\/(\w+)\/index\.ts';\n/g)]) {
        const names = /export const \w+\s*(?::[^=]+)?=\s*\{([^}]*)\}/.exec(fs.readFileSync(path.join(SRC, 'place', file, 'index.ts'), 'utf8'))?.[1].match(/\w+/g) ?? [];
        if (!names.some((n) => made.has(n) || asks(n) || words.has(n))) src = src.replace(line, `const ${group} = {};\n`).replace(new RegExp(`\\.\\.\\.${group}\\b,?\\s*`), '');
      }
      return src;
    },
  };
}
/** Only a game that says `ownPad: true` opens a DualSense by itself, however it says it: `{ ...spec, ownPad }`. In a page whose game does not speak of it, or says false, there is no line of WebHID. */
const opens = (gameDir) => sources(gameDir).some((f) => { try { return /\bownPad\b(?!\s*:\s*false\b)/.test(transformSync(fs.readFileSync(f, 'utf8'), { loader: 'ts', minifyWhitespace: true, legalComments: 'none' }).code); } catch { return false; } }); // read without its comments; what is wrong in it the bundler says
const engine = (minify, thin, only, ownPad) => ({ name: 'gecam', setup(b) {
  if (!ownPad) b.onLoad({ filter: /engine\/src\/input\/own-pad\.ts$/ }, () => ({ loader: 'ts', contents: 'export const OWN_PAD = null;' }));
  b.onResolve({ filter: /^gecam$/ }, () => ({ path: path.join(SRC, 'index.ts') }));
  b.onResolve({ filter: /^gecam\// }, (a) => ({ path: path.join(SRC, a.path.slice(6)) }));
  b.onLoad({ filter: /engine\/src\/.*\.text\.ts$/ }, async (a) => ({ contents: await textOf(a.path.replace('.text.ts', '.ts'), minify), loader: 'text' }));
  if (minify) b.onLoad({ filter: /engine\/src\/.*\.ts$/ }, async (a) => {
    // Comments and indentation inside shader strings are dead weight in the finished page.
    let s = await fs.promises.readFile(a.path, 'utf8');
    if (thin && a.path === path.join(SRC, 'parts.ts')) s = thin.parts(s);
    if (thin && a.path === path.join(SRC, 'place/index.ts')) s = thin.places(s);
    if (thin && a.path === path.join(SRC, 'vehicles/aircraft.ts') && !only.has('kind:aircraft')) s = `export const makeAircraft = (): any => { throw new Error('This game was packed without aircraft. Fix: name the aircraft as a plain string in the source.'); };`;
    if (thin && a.path === path.join(SRC, 'vehicles/boat.ts') && !only.has('kind:boat')) s = `export class Boat { constructor() { throw new Error('This game was packed without boats. Fix: name the boat as a plain string in the source.'); } }`;
    if (thin && a.path === path.join(SRC, 'place/nature/sea.ts') && !only.has('place:sea')) s = `export const seasOf = (): Set<any> => new Set(); export const sea = (): any => { throw new Error('This game was packed without the sea. Fix: write g.place.sea(...) in the source as it is called.'); };`;
    return { loader: 'ts', contents: s.replace(/\/\* wgsl \*\/ `((?:\\[\s\S]|\$\{(?:[^{}]|\{[^{}]*\})*\}|[^`\\])*)`/g, (_, w) => '`' + w.replace(/^\s*\/\/\/?.*$/gm, '').replace(/(^|[\s;{}])\/\/[^\n]*$/gm, '$1').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/^[ \t]+/gm, '').replace(/\n{2,}/g, '\n') + '`') };
  });
} });

/** A module and all it needs as one text that leaves its exports in `KIT`: what the helpers beside the page's thread are made of (core/aside.ts). Whatever else its imports would do when they are loaded is left out. */
export async function textOf(file, minify) {
  const alone = { name: 'alone', setup(b) { b.onResolve({ filter: /^\.\.?\// }, (a) => (a.importer.startsWith(SRC) ? { path: path.resolve(a.resolveDir, a.path), sideEffects: false } : undefined)); } };
  const { outputFiles, metafile } = await build({ entryPoints: [file], absWorkingDir: ROOT, bundle: true, write: false, format: 'iife', globalName: 'KIT', target: 'es2024', minify, legalComments: 'none', logLevel: 'silent', plugins: [alone, threeSmall], metafile: true, treeShaking: true });
  const much = Object.entries(Object.values(metafile.outputs)[0].inputs).filter(([f, { bytesInOutput: n }]) => n && f.includes('/three/')); if (much.length) throw new Error(`${path.relative(ROOT, file)} brings along three.js (${much[0][0]}), and a helper has no use for it.\n  Fix: keep what makes objects of three.js out of the functions it exports`);
  return outputFiles[0].text;
}

export function entryOf(gameDir) {
  const f = ['game.ts', 'game.js'].map((n) => path.join(gameDir, n)).find((p) => fs.existsSync(p));
  if (!f) throw new Error(`${gameDir} has no game.ts.\n  Fix: make one with: ./gecam new <name>`);
  return f;
}
export async function bundle(gameDir, { minify = false, only = null } = {}) {
  const entry = entryOf(gameDir), t = performance.now();
  try {
    const r = await build({
      stdin: { contents: `import spec from ${JSON.stringify(entry)};\nimport { boot } from 'gecam/boot.ts';\nif (!spec || typeof spec.build !== 'function') throw new Error('game.ts must end with: export default game({ ... })');\nvoid boot(spec);`, resolveDir: ROOT, loader: 'ts' }, absWorkingDir: ROOT, // source maps name files from here, wherever the command was typed
      bundle: true, write: false, format: 'esm', target: 'es2024', minify, legalComments: 'none', logLevel: 'silent', sourcemap: minify ? false : 'inline', sourcesContent: false,
      plugins: [threeSmall, engine(minify, only && slim(gameDir, only), only, opens(gameDir))], define: { 'process.env.NODE_ENV': '"production"' }, metafile: true, treeShaking: true,
    });
    return { code: r.outputFiles[0].text, ms: Math.round(performance.now() - t), meta: r.metafile };
  } catch (e) {
    const list = (e.errors ?? []).slice(0, 8).map((x) => `${x.location ? `${shown(path.resolve(ROOT, x.location.file))}:${x.location.line}: ` : ''}${x.text}${x.location ? `\n    ${x.location.lineText.trim()}` : ''}`);
    throw new Error(list.length ? `The game does not compile:\n  ${list.join('\n  ')}` : String(e));
  }
}
