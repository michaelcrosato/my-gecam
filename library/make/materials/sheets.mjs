#!/usr/bin/env node
// Makes the photographic sheets behind wallpapers, packages, stains and cloth with Codex (maintainers only; games never need this).
//   node library/make/materials/sheets.mjs <folder for the raw pictures> [name ...] [--jobs 4]
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const spec = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'sheets.json'), 'utf8')), args = process.argv.slice(2), j = args.indexOf('--jobs'), jobs = j < 0 ? 3 : +args.splice(j, 2)[1];
const out = path.resolve(args.shift() ?? 'raw'), names = args.length ? args : Object.keys(spec.sheets); fs.mkdirSync(out, { recursive: true });
function codex(ask, file) {
  const dir = path.join(out, 'tmp-' + file.replace(/\W/g, '')); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  return new Promise((res) => {
    const c = spawn('codex', ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '--ephemeral', '-C', dir, '-'], { stdio: ['pipe', 'ignore', 'ignore'] }), t = setTimeout(() => c.kill('SIGTERM'), 480000);
    c.stdin.end(`Use your image generation tool to make ONE image and save the result in the current directory as ${file}. Do nothing else and do not write any code.\n${ask}\n`);
    c.on('close', () => { clearTimeout(t); const f = path.join(dir, file), ok = fs.existsSync(f); if (ok) fs.renameSync(f, path.join(out, file)); fs.rmSync(dir, { recursive: true, force: true }); res(ok); });
  });
}
const queue = names.filter((n) => !fs.existsSync(path.join(out, n + '.png')));
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) { const n = queue.shift(), p = spec.sheets[n]; if (!p) { console.log('no sheet called', n); continue; } const t0 = Date.now(), ok = await codex(`${spec.photo}\nThe image is ${p.size}.\nSubject: ${p.ask}`, n + '.png'); console.log(n, ok ? 'ok' : 'FAILED', Math.round((Date.now() - t0) / 1000) + ' s'); } }));
