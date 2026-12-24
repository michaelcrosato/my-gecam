#!/usr/bin/env node
// Makes the photographic surfaces of the aircraft with Codex (maintainers only; games never need this).
//   node library/make/aircraft/pictures.mjs <folder for raw png> [name ...] [--jobs 3]
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const spec = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'pictures.json'), 'utf8')), args = process.argv.slice(2), j = args.indexOf('--jobs'), jobs = j < 0 ? 3 : +args.splice(j, 2)[1], out = path.resolve(args.shift() ?? 'raw'), names = args.length ? args : Object.keys(spec.pictures);
fs.mkdirSync(out, { recursive: true });
function codex(ask, file) {
  const dir = path.join(out, 'tmp-' + file.replace(/\W/g, '')); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  return new Promise((res) => {
    const c = spawn('codex', ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '--ephemeral', '-C', dir, '-'], { stdio: ['pipe', 'ignore', 'ignore'] }), t = setTimeout(() => c.kill('SIGTERM'), 420000);
    c.stdin.end(`Use your image generation tool to make ONE image and save the result in the current directory as ${file}. Do nothing else and do not write any code.\n${ask}\n`);
    c.on('close', () => { clearTimeout(t); const f = path.join(dir, file), ok = fs.existsSync(f); if (ok) fs.renameSync(f, path.join(out, file)); fs.rmSync(dir, { recursive: true, force: true }); res(ok); });
  });
}
const queue = names.filter((n) => !fs.existsSync(path.join(out, n + '.png')));
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) { const n = queue.shift(), p = spec.pictures[n]; if (!p) { console.log(`no picture called ${n}`); continue; } console.log(n, (await codex(`${spec.flat} ${p.aspect ? `The image is ${p.aspect}.` : 'The image is square.'}\nSubject: ${p.ask}`, n + '.png')) ? 'ok' : 'FAILED'); } }));
