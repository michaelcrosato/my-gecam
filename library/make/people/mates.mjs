// Recordings of two people in one room: where the second one stood when it began, seen from the first, so that at the moment of the touch the two are as far apart as they were. Every clip starts at a zero of its own, and people of different
// size take steps of different length: so it is measured at the touch, not at the start.
import path from 'node:path'; import { readRaw } from './lib/rawclip.mjs';
const turn = (a, [x, z]) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
/** `a`, `b`: raw clips with `room`. `touch`: seconds into them. -> [metres to the left, ahead, degrees he faces to the left of the first] */
export function mateOf(a, b, touch) {
  const at = [a, b].map((c) => { const i = Math.min(c.n - 1, Math.max(0, Math.round(touch * c.fps))) * 3, root = [c.root[i], c.root[i + 1], c.root[i + 2]], r = turn(c.room.yaw, [root[0], root[1]]); return { root, p: [(r[0] + c.room.x) / c.room.k, (r[1] + c.room.z) / c.room.k], yaw: root[2] + c.room.yaw }; }), k = (a.room.k + b.room.k) / 2;
  const d = turn(-at[0].yaw, [(at[1].p[0] - at[0].p[0]) * k, (at[1].p[1] - at[0].p[1]) * k]), q = turn(at[0].root[2], d), pb = [at[0].root[0] + q[0], at[0].root[1] + q[1]], yaw = at[1].yaw - at[0].yaw + at[0].root[2] - at[1].root[2], s = turn(yaw, [at[1].root[0], at[1].root[1]]);
  return [+(pb[0] - s[0]).toFixed(3), +(pb[1] - s[1]).toFixed(3), +((((yaw * 180) / Math.PI + 540) % 360) - 180).toFixed(1)];
}
if (import.meta.main ?? process.argv[1] === import.meta.filename) { const [dir, a, b, t] = process.argv.slice(2); console.log(mateOf(readRaw(path.join(dir, a)), readRaw(path.join(dir, b)), +t)); }
