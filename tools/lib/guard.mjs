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
/** Bytes that these programs hold together, what several of them share counted once; null where nobody says so. */
export function heldBy(pids) { let all = 0; for (const p of pids) try { all += +/^Pss:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1] * 1024; } catch { /* ended meanwhile, or no Linux */ } return all || null; }
/** What one program of a game or a test may hold: far more than any needs, far less than the computer has. */
export const LIMIT = +(process.env.GECAM_LIMIT ?? 0) || Math.min(6e9, os.totalmem() * 0.4);
/** Watches a program and everything it started. `over({ pid, bytes })` is called once for each of them that holds more than `limit` bytes: a run of tests goes on after one of them was stopped, and the next may be as bad. Returns the function that ends the watch. */
export function guard(root, over, { limit = LIMIT, every = 700 } = {}) {
  let on = true, busy = false; const told = new Set();
  const t = setInterval(async () => {
    if (busy) return; busy = true;
    try { const all = await family(root); for (const pid of told) if (!all.some((x) => x.pid === pid)) told.delete(pid); for (const x of all) if (on && x.bytes > limit && !told.has(x.pid)) { told.add(x.pid); over(x); } } finally { busy = false; }
  }, every);
  t.unref();
  return () => { on = false; clearInterval(t); };
}
export const inGB = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;
