// The watch that stops a game or a test which allocates without end.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { guard, LIMIT } from '../tools/lib/guard.mjs';

const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}`]));

test('a program that grows without end is stopped, also when it was started by another one; a small one is left alone', { skip: process.platform === 'win32' }, async () => {
  assert.ok(LIMIT > 1e9 && LIMIT <= 6e9);
  const grow = 'const a = []; setInterval(() => a.push(Buffer.alloc(3e7, 1)), 20); setTimeout(() => process.exit(3), 15000)', run = (code: string) => spawn(process.execPath, ['-e', `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(code)}], { stdio: 'ignore' }).on('exit', (c, s) => process.exit(s ? 9 : c))`], { stdio: 'ignore' });
  const big = run(grow); let told = 0; const free = guard(big.pid!, ({ pid, bytes }: { pid: number; bytes: number }) => { told = bytes; process.kill(pid, 'SIGKILL'); }, { limit: 4e8, every: 100 });
  assert.equal(await new Promise((r) => big.once('exit', r)), 9); free(); assert.ok(told > 4e8 && told < 2e9, `stopped at ${told}`);
  const small = run('setTimeout(() => process.exit(0), 900)'); let wrong = false; const end = guard(small.pid!, () => { wrong = true; }, { limit: 4e8, every: 100 }); assert.equal(await new Promise((r) => small.once('exit', r)), 0); end(); assert.ok(!wrong);
});

test('help answers what agents type: parts, calls with or without g., any word of the help pages', async () => {
  const { execFileSync } = await import('node:child_process'), ask = (...t: string[]) => { try { return execFileSync('./gecam', ['help', ...t], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e: any) { return String(e.stdout) + String(e.stderr); } };
  assert.match(ask('g.end'), /end\(r\?: Ending\)/); assert.match(ask('g.cam.drop'), /drop\(o\?/); assert.match(ask('torch'), /drain[^]*In the help pages:/); assert.match(ask('pad'), /pad\.walkTo/); assert.match(ask('game', 'pad.lookAt'), /The autopilot[^]*True when on it/); assert.match(ask('blorb'), /no help on "blorb"[^]*parts: game/);
});

test('every command tells about itself with --help, and about nothing else', async () => {
  const { execFileSync } = await import('node:child_process'), ask = (...t: string[]) => execFileSync('./gecam', t, { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  for (const c of ['shot', 'film', 'play', 'keys', 'sound', 'screens', 'voices', 'build', 'test', 'find', 'look', 'check', 'new', 'package', 'hub']) { const t = ask(c, '--help'), first = t.split('\n').filter((l) => /^ {2}\S/.test(l)); assert.ok(first.length > 0, `${c} says nothing`); assert.ok(first.every((l) => l.startsWith(`  ${c}`) || /^ {2}\.\.\. --(set|size|tune|choose|challenge|together|captions)/.test(l)), `${c} tells of others:\n${t}`); }
  assert.match(ask('help', 'person'), /person "<one sentence>"[^]*person back <id>[^]*\*\*A good sentence\*\*[^]*\*\*The body decides the outline\*\*[^]*\*\*How long\*\*[^]*\*\*Where he is\*\*/);
});

test('every call the help pages show can be asked for with all its options', async () => {
  // @ts-ignore a plain module of the command line
  const { callOf } = await import('../tools/lib/types.mjs'), pages = files('engine/src').filter((f) => f.endsWith('HELP.md')).concat('GUIDE.md'), missing: string[] = [], seen = new Set<string>();
  const part: Record<string, string> = { place: 'place', cam: 'camera', sky: 'light', light: 'light', weapons: 'action', fx: 'action', player: 'action', props: 'world', world: 'world', people: 'people', vehicles: 'vehicles', sound: 'sound', ui: 'ui', input: 'input', rng: 'core', saved: 'core', engine: 'engine' };
  for (const f of pages) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(?:g\.(\w+)\.(\w+)|(pad|g)\.(\w+))\s*\(/g)) {
    if (m[1] === 'players') continue; // a list, with what lists can do
    const [where, name] = m[1] ? [part[m[1]], m[2]] : ['core', m[4]], key = m[1] ? `g.${m[1]}.${name}` : `${m[3]}.${name}`; if (seen.has(key)) continue; seen.add(key);
    if (!where) missing.push(`${key} (${f}): no such part`); else if (!callOf(where, name).text) missing.push(`${key} (${f})`);
  }
  assert.ok(seen.size > 100, `only ${seen.size} calls found`); assert.deepEqual(missing, []);
});
test('every library thing the help pages name exists', async () => {
  // @ts-ignore
  const { loadIndex } = await import('../tools/lib/library.mjs'), items = loadIndex(), bad: string[] = [];
  const CALLS: [RegExp, string][] = [[/\bprops\.add\(\s*'(\w+)'/g, 'model'], [/\bpeople\.add\(\s*'(\w+)'/g, 'person'], [/\bvehicles\.add\(\s*'(\w+)'/g, 'vehicle'], [/\bsound\.play\(\s*'(\w+)'/g, 'sound'], [/\bprops\.picture\(\s*'(\w+)'/g, 'picture'], [/\bprops\.material\(\s*'(\w+)'/g, 'material'], [/\bbackdrop\(\s*'(\w+)'/g, 'backdrop']];
  for (const f of files('engine/src').filter((x) => x.endsWith('HELP.md')).concat('GUIDE.md')) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [re, kind] of CALLS) for (const m of text.matchAll(re)) { const it = items[m[1]]; if (!it || (it.kind !== kind && !(kind === 'vehicle' && it.kind === 'aircraft'))) bad.push(`${m[1]} (${f}): ${it ? `a ${it.kind}` : 'unknown'}`); }
    for (const m of text.matchAll(/\bscatter\(\s*\[([^\]]*)\]/g)) for (const [, id] of m[1].matchAll(/'(\w+)'/g)) if (items[id]?.kind !== 'model') bad.push(`${id} (${f}, scatter)`);
  }
  assert.deepEqual(bad, []);
});
