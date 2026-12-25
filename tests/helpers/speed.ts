/** What `work` takes on the computer the time limits were set on, in milliseconds. */
const THERE = 20;
function work(): number {
  let s = 0; const v = { x: 0.1, z: 0.3 }, list = Array.from({ length: 512 }, (_, i) => ({ x: Math.sin(i), z: Math.cos(i * 1.7) }));
  for (let k = 0; k < 900; k++) for (const p of list) { const d = Math.hypot(p.x - v.x, p.z - v.z); s += Math.atan2(p.x, p.z + d) * d; v.x = s % 1; }
  return s;
}
/**
 * How much slower this computer is right now: 1 where the limits were set, 2 to 3 on GitHub's. A limit in milliseconds says something about the engine
 * only when multiplied with this.
 */
export function slower(): number {
  work(); let best = Infinity; for (let i = 0; i < 5; i++) { const t = performance.now(); work(); best = Math.min(best, performance.now() - t); }
  return Math.max(1, best / THERE);
}
