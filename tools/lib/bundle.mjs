// Turns a game folder into one JavaScript file: three.js without its WebGL parts, only the engine parts in use, small shaders.
import fs from 'node:fs'; import path from 'node:path';
import { build } from 'esbuild';
import { ROOT, sources } from './library.mjs';
const THREE = path.join(ROOT, 'node_modules/three'), SRC = path.join(ROOT, 'engine/src');

const STUBS = {
  'webgl-fallback/WebGLBackend.js': `export default class WebGLBackend { constructor() { throw new Error('WebGPU is required'); } }`,
  'webgl-fallback/nodes/GLSLNodeBuilder.js': 'export default class GLSLNodeBuilder {}',
  'webgl-fallback/utils/WebGLCapabilities.js': 'export default class WebGLCapabilities {}',
  './XRManager.js': 'export default class XRManager { constructor() { this.enabled = false; this.isPresenting = false; this.cameraAutoUpdate = true; } getEnvironmentBlendMode() {} addEventListener() {} dispose() {} renderLayers() {} setAnimationLoop() {} }',
};
const threeSmall = { name: 'three', setup(b) {
  b.onResolve({ filter: /^three(\/webgpu)?$/ }, () => ({ path: THREE + '/src/Three.WebGPU.js', sideEffects: false }));
  b.onResolve({ filter: /^three\/tsl$/ }, () => ({ path: THREE + '/src/Three.TSL.js', sideEffects: false }));
  b.onResolve({ filter: /^three\/(addons|examples\/jsm)\// }, (a) => ({ path: path.join(THREE, 'examples/jsm', a.path.replace(/^three\/(addons|examples\/jsm)\//, '')), sideEffects: false }));
  b.onResolve({ filter: /\.js$/ }, (a) => { for (const k in STUBS) if (a.path.endsWith(k) && a.importer.includes('/three/src/')) return { path: k, namespace: 'stub' }; });
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: STUBS[a.path] }));
} };
const engine = (minify) => ({ name: 'gecam', setup(b) {
  b.onResolve({ filter: /^gecam$/ }, () => ({ path: path.join(SRC, 'index.ts') }));
  b.onResolve({ filter: /^gecam\// }, (a) => ({ path: path.join(SRC, a.path.slice(6)) }));
  if (minify) b.onLoad({ filter: /engine\/src\/.*\.ts$/ }, async (a) => {
    // Comments and indentation inside shader strings are dead weight in the finished page.
    const s = await fs.promises.readFile(a.path, 'utf8');
    return { loader: 'ts', contents: s.replace(/\/\* wgsl \*\/ `((?:\\[\s\S]|\$\{(?:[^{}]|\{[^{}]*\})*\}|[^`\\])*)`/g, (_, w) => '`' + w.replace(/^\s*\/\/\/?.*$/gm, '').replace(/(^|[\s;{}])\/\/[^\n]*$/gm, '$1').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/^[ \t]+/gm, '').replace(/\n{2,}/g, '\n') + '`') };
  });
} });

export function entryOf(gameDir) {
  const f = ['game.ts', 'game.js'].map((n) => path.join(gameDir, n)).find((p) => fs.existsSync(p));
  if (!f) throw new Error(`${gameDir} has no game.ts.\n  Fix: make one with: npx gecam new <name>`);
  return f;
}
export async function bundle(gameDir, { minify = false } = {}) {
  const entry = entryOf(gameDir), t = performance.now();
  try {
    const r = await build({
      stdin: { contents: `import spec from ${JSON.stringify(entry)};\nimport { boot } from 'gecam/boot.ts';\nif (!spec || typeof spec.build !== 'function') throw new Error('game.ts must end with: export default game({ ... })');\nvoid boot(spec);`, resolveDir: ROOT, loader: 'ts' },
      bundle: true, write: false, format: 'esm', target: 'es2024', minify, legalComments: 'none', logLevel: 'silent', sourcemap: minify ? false : 'inline', sourcesContent: false,
      plugins: [threeSmall, engine(minify)], define: { 'process.env.NODE_ENV': '"production"' }, metafile: true, treeShaking: true,
    });
    return { code: r.outputFiles[0].text, ms: Math.round(performance.now() - t), meta: r.metafile };
  } catch (e) {
    const list = (e.errors ?? []).slice(0, 8).map((x) => `${x.location ? `${path.relative(process.cwd(), x.location.file)}:${x.location.line}: ` : ''}${x.text}${x.location ? `\n    ${x.location.lineText.trim()}` : ''}`);
    throw new Error(list.length ? `The game does not compile:\n  ${list.join('\n  ')}` : String(e));
  }
}
void sources;
