#!/usr/bin/env node
// Makes the photographic flats of the library with Codex (maintainers only; games never need this).
//   node library/make/pictures.mjs [name ...] [--jobs 3]
// Each picture is made in neutral daylight; those with "night" get a second, registered version whose extra light becomes emission.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const here = import.meta.dirname, spec = JSON.parse(fs.readFileSync(path.join(here, 'pictures.json'), 'utf8'));
const out = path.resolve(here, '../../.work/pictures'); fs.mkdirSync(out, { recursive: true });
const args = process.argv.slice(2), j = args.indexOf('--jobs'), jobs = j < 0 ? 3 : +args.splice(j, 2)[1];
const names = args.length ? args : Object.keys(spec.pictures);
function codex(ask, file, image) {
  const dir = path.join(out, 'tmp-' + file.replace(/\W/g, '')); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const a = ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '--ephemeral', '-C', dir]; if (image) { fs.copyFileSync(image, path.join(dir, 'source.png')); a.push('-i', path.join(dir, 'source.png')); } a.push('-');
  return new Promise((res) => { const c = spawn('codex', a, { stdio: ['pipe', 'ignore', 'ignore'] }), t = setTimeout(() => c.kill('SIGTERM'), 420000);
    c.stdin.end(`Use your image ${image ? 'editing tool on the attached image' : 'generation tool to make ONE image'} and save the result in the current directory as ${file}. Do nothing else and do not write any code.\n${ask}\n`);
    c.on('close', () => { clearTimeout(t); const f = path.join(dir, file), ok = fs.existsSync(f); if (ok) fs.renameSync(f, path.join(out, file)); fs.rmSync(dir, { recursive: true, force: true }); res(ok); }); });
}
async function make(n) {
  const p = spec.pictures[n]; if (!p) return console.log(`no picture called ${n}`);
  const day = path.join(out, n + '.png'), night = path.join(out, n + '.night.png');
  if (!fs.existsSync(day)) console.log(n, (await codex(`${spec.flat} ${p.aspect ? `The image is ${p.aspect}.` : 'The image is square.'}\nSubject: ${p.ask}`, n + '.png')) ? 'ok' : 'FAILED');
  if (p.night && fs.existsSync(day) && !fs.existsSync(night)) console.log(n, 'night', (await codex(`${spec.night}: ${p.night}.`, n + '.night.png', day)) ? 'ok' : 'FAILED');
}
const queue = [...names]; await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await make(queue.shift()); }));
