// A loop that never ends and allocates in every turn takes a whole computer down within a minute. Games and tests run under this
// watch: a program that grows beyond all reason is stopped, and the message says so.
import { execFile } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os';

/** Every program that `root` started, itself included: { pid, bytes }. */
async function family(root) {
  const all = new Map(), linux = fs.existsSync('/proc/self/statm');
  if (linux) for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8'), [, up] = s.slice(s.lastIndexOf(')') + 2).split(' '); all.set(+d, { up: +up, bytes: +fs.readFileSync(`/proc/${d}/statm`, 'utf8').split(' ')[1] * 4096 }); } catch { /* ended meanwhile */ }
  } else if (process.platform !== 'win32') {
    const t = await new Promise((r) => execFile('ps', ['-axo', 'pid=,ppid=,rss='], { timeout: 4000 }, (e, out) => r(e ? '' : out)));
    for (const l of t.split('\n')) { const [pid, up, kb] = l.trim().split(/\s+/).map(Number); if (pid) all.set(pid, { up, bytes: kb * 1024 }); }
  }
  const ours = (pid) => { for (let p = pid, n = 0; p && n < 40; p = all.get(p)?.up, n++) if (p === root) return true; return false; };
  return [...all].filter(([pid]) => ours(pid)).map(([pid, x]) => ({ pid, bytes: x.bytes }));
}
/** Seconds of processor that `root` and everything it started have used so far; null where that cannot be told. */
export async function worked(root) {
  if (!fs.existsSync('/proc/self/stat')) return null; let ticks = 0;
  for (const { pid } of await family(root)) try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' '); ticks += +f[11] + +f[12]; } catch { /* has ended meanwhile */ }
  return ticks / 100;
}
/** What one program of a game or a test may hold: far more than any needs, far less than the computer has. */
export const LIMIT = +(process.env.GECAM_LIMIT ?? 0) || Math.min(6e9, os.totalmem() * 0.4);
/** Watches a program and everything it started. `over(worst)` is called once, when one of them holds more than `limit` bytes. Returns the function that ends the watch. */
export function guard(root, over, { limit = LIMIT, every = 700 } = {}) {
  let on = true, busy = false;
  const t = setInterval(async () => {
    if (busy) return; busy = true;
    try { const worst = (await family(root)).sort((a, b) => b.bytes - a.bytes)[0]; if (on && worst?.bytes > limit) { over(worst); } } finally { busy = false; }
  }, every);
  t.unref();
  return () => { on = false; clearInterval(t); };
}
export const inGB = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;
