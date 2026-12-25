import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game, Place } from '../../contract.ts';
import type { P2 } from './ground.ts';
import type { Mold, V3 } from './mold.ts';

/**
 * Where a land ends. Nobody gets farther on foot, and what stands there tells him why long before the ground stops: a thicket, a fence
 * with its gates shut, water up to the chest. `Left` is metres to that line, negative behind it; it need not be exact, only smooth.
 */
export type Left = (x: number, z: number) => number;
/** A square with round corners round the middle of a land, `half` metres to each side. */
export const square = (half: number, corner: number): Left => (x, z) => { const a = Math.abs(x) - half + corner, b = Math.abs(z) - half + corner; return corner - (a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); };

/** Tells the world, and gives a game the way to ask. */
export function ends(g: Game, land: Object3D, left: Left): (p: Place) => number {
  (g.world as unknown as { ends?: { land: Object3D; left: Left }[] }).ends?.push({ land, left });
  return (p) => { const v = g.world.point(p); return left(v.x, v.z); };
}

/** Says in the run's log what a player is meant to use or to meet and cannot get to, because it stands behind the end. */
export function misplaced(g: Game, land: string, left: Left): void {
  const made = (g as any).made as Map<string, any> | undefined, W = g.world as unknown as { beyond?(x: number, y: number, z: number): boolean };
  for (const o of [...(made?.get('player')?.usables ?? []).map((u: any) => u.what), ...(made?.get('people')?.all ?? [])]) {
    const p = (o.isObject3D ? o.getWorldPosition(new Vector3()) : o.isVector3 ? o : o.position) as Vector3; if (left(p.x, p.z) > -1 || !W.beyond?.(p.x, p.y, p.z)) continue;
    g.log(`${o.name || 'something'} at [${p.x.toFixed(0)}, ${p.z.toFixed(0)}] stands ${(-left(p.x, p.z)).toFixed(0)} m behind the end of the ${land}: nobody gets there on foot. Put it nearer or make \`size\` larger.`);
  }
}

const slope = (left: Left, x: number, z: number): [number, number] => { const h = 0.3; return [(left(x + h, z) - left(x - h, z)) / (2 * h), (left(x, z + h) - left(x, z - h)) / (2 * h)]; };
/** The whole line round a land, as points half a metre apart, anticlockwise seen from above; the first is not repeated at the end. */
export function trace(left: Left, middle: P2, step = 0.5): P2[] {
  let a = 0, b = 1; while (left(middle[0] + b, middle[1]) > 0) { a = b; b *= 2; if (b > 1e5) return []; }
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (left(middle[0] + m, middle[1]) > 0) a = m; else b = m; }
  let x = middle[0] + a, z = middle[1]; const out: P2[] = [[x, z]];
  for (let i = 0; i < 60000; i++) {
    const [gx, gz] = slope(left, x, z), l = Math.hypot(gx, gz) || 1; x += (-gz / l) * step; z += (gx / l) * step;
    for (let k = 0; k < 4; k++) { const [px, pz] = slope(left, x, z), q = px * px + pz * pz || 1, e = left(x, z); x -= (px / q) * e; z -= (pz / q) * e; }
    if (i > 4 && Math.hypot(x - out[0][0], z - out[0][1]) < step * 0.8) break; out.push([x, z]);
  }
  return out;
}

/** What stands at the end as cars and shots meet it: a low wall. */
export function barrier(m: Mold, a: P2, b: P2, y: (x: number, z: number) => number, high = 1.1): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: V3 = [(a[1] - b[1]) / l, 0, (b[0] - a[0]) / l], v = [[a, -0.5], [b, -0.5], [b, high], [a, high]].map(([p, h]) => { const [x, z] = p as P2; return m.vert(x, y(x, z) + (h as number), z, ...n, 0, 0, 0, 0, 1, 0); }); m.quad(v[0], v[1], v[2], v[3]);
}

/** One piece of a fence, or a gate: its two ends, and how much longer it is than usual. */
export interface Piece { a: P2; b: P2; stretch: number; gate: boolean }
/** Cuts the line into pieces about `long` metres from post to post, with a gate `wide` metres across wherever one of the ways goes through it. */
export function pieces(line: readonly P2[], ways: readonly (readonly P2[])[], long: number, wide: number): Piece[] {
  const n = line.length, at: number[] = [0]; if (n < 8) return []; for (let i = 0; i < n; i++) { const p = line[i], q = line[(i + 1) % n]; at.push(at[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const all = at[n], spot = (s: number): P2 => { s = ((s % all) + all) % all; let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; } const p = line[lo], q = line[(lo + 1) % n], f = (s - at[lo]) / (at[lo + 1] - at[lo] || 1); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
  // Where a way comes closest to the line and crosses it.
  const doors: number[] = [], side = (p: P2, i: number) => { const u = line[i], v = line[(i + 1) % n]; return (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]); };
  for (const w of ways) { let was = 0, last = -1; for (const p of w) { let best = 1, k = -1; for (let i = 0; i < n; i++) { const d = Math.abs(line[i][0] - p[0]) + Math.abs(line[i][1] - p[1]); if (d < best) { best = d; k = i; } } if (k < 0) { last = -1; continue; } const s = Math.sign(side(p, k)); if (last >= 0 && s !== was) doors.push(at[k]); was = s; last = k; } }
  doors.sort((a, b) => a - b); const open = doors.filter((d, i) => !i || d - doors[i - 1] > wide + long);
  const out: Piece[] = [], row = (from: number, to: number) => { const l = to - from, m = Math.max(1, Math.round(l / long)); if (l > long * 0.4) for (let i = 0; i < m; i++) out.push({ a: spot(from + (l * i) / m), b: spot(from + (l * (i + 1)) / m), stretch: l / m / long, gate: false }); };
  if (!open.length) row(0, all); open.forEach((d, i) => { out.push({ a: spot(d - wide / 2), b: spot(d + wide / 2), stretch: 1, gate: true }); row(d + wide / 2, (i + 1 < open.length ? open[i + 1] : open[0] + all) - wide / 2); });
  return out;
}
