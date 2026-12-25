// The watch that stops a game or a test which allocates without end.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { guard, LIMIT } from '../tools/lib/guard.mjs';

test('a program that grows without end is stopped, also when it was started by another one; a small one is left alone', { skip: process.platform === 'win32' }, async () => {
  assert.ok(LIMIT > 1e9 && LIMIT <= 6e9);
  const grow = 'const a = []; setInterval(() => a.push(Buffer.alloc(3e7, 1)), 20); setTimeout(() => process.exit(3), 15000)', run = (code: string) => spawn(process.execPath, ['-e', `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(code)}], { stdio: 'ignore' }).on('exit', (c, s) => process.exit(s ? 9 : c))`], { stdio: 'ignore' });
  const big = run(grow); let told = 0; const free = guard(big.pid!, ({ pid, bytes }: { pid: number; bytes: number }) => { told = bytes; process.kill(pid, 'SIGKILL'); }, { limit: 4e8, every: 100 });
  assert.equal(await new Promise((r) => big.once('exit', r)), 9); free(); assert.ok(told > 4e8 && told < 2e9, `stopped at ${told}`);
  const small = run('setTimeout(() => process.exit(0), 900)'); let wrong = false; const end = guard(small.pid!, () => { wrong = true; }, { limit: 4e8, every: 100 }); assert.equal(await new Promise((r) => small.once('exit', r)), 0); end(); assert.ok(!wrong);
});

test('help answers what agents type: parts, calls with or without g., any word of the help pages', async () => {
  const { execFileSync } = await import('node:child_process'), ask = (...t: string[]) => { try { return execFileSync('./gecam', ['help', ...t], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e: any) { return String(e.stdout) + String(e.stderr); } };
  assert.match(ask('g.end'), /end\(r: Results\)/); assert.match(ask('g.cam.drop'), /drop\(o\?/); assert.match(ask('torch'), /drain[^]*In the help pages:/); assert.match(ask('pad'), /pad\.walkTo/); assert.match(ask('game', 'pad.lookAt'), /The autopilot[^]*True when on it/); assert.match(ask('blorb'), /no help on "blorb"[^]*parts: game/);
});
