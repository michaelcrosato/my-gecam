import type { Vector3 } from 'three/webgpu';

/**
 * Where somebody stands who opens something: so near that his hand is on the handle all the way without his having to hang in it, and never where the leaf comes round. Found by trying: a body of 1.76 m stands about before the thing, and
 * what it costs him is counted, a stretched arm, a bent back, an arm across the body, a door against the shins. What swings far he goes along with.
 */
export interface Plan { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number; /** From this share on he goes from the first place to the second. */ readonly from: number; /** Which way he faces: 0 to -Z, a quarter turn to +X, radians. */ readonly turn: number; readonly hand: 'left' | 'right'; readonly cost: number }
export interface Task {
  /** Where the hand has hold of it when it is so far open, and the other hand if it takes both. */ hold(amount: number, second: boolean, out: Vector3): Vector3;
  /** What it covers of the floor's plan then, as corners x, z in a row; null if it is over his head. */ foot(amount: number): readonly number[] | null;
  /** The thing itself, from above: x0, z0, x1, z1. Nobody stands in it. */ readonly body: readonly [number, number, number, number]; /** Its handle goes farther than an arm: he may go along. */ readonly far: boolean; readonly both: boolean;
  /** Before it, or at any side of it: nobody shuts a lid from the front that has fallen open. */ readonly anywhere?: boolean;
  /** A hand that has to be it. */ readonly hand?: 'left' | 'right';
  /** A door that turns: its hinge x, z, and the middle of what it opens. He ends before the opening, not behind the door. */ readonly door?: readonly [hx: number, hz: number, mx: number, mz: number];
}
const SHOULDER = 0.19, HIP = 0.95, TRUNK = 0.47, ARM = 0.55, AT = [0, 0.2, 0.4, 0.6, 0.8, 1], sq = (x: number): number => (x > 0 ? x * x : 0);
/** Metres from a place to an outline with corners in a row; 0 inside. */
function off(p: readonly number[], x: number, z: number): number {
  let best = 9, inside = false; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = p[j * 2]!, az = p[j * 2 + 1]!, bx = p[i * 2]!, bz = p[i * 2 + 1]!, dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z)); if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside; } return inside ? 0 : best;
}
export function plan(q: Task, v: Vector3): Plan {
  const G = AT.map((a) => q.hold(a, false, v).toArray()), G2 = q.both ? AT.map((a) => q.hold(a, true, v).toArray()) : null, feet = AT.map((a) => q.foot(a)), [bx0, bz0, bx1, bz1] = q.body, body = [bx0, bz0, bx1, bz0, bx1, bz1, bx0, bz1]; let best: Plan | null = null;
  const share = (a: number, from: number): number => (a <= from ? 0 : (a - from) / (1 - from));
  /** What it costs one arm to have a place. */
  const arm = (x: number, z: number, turn: number, side: number, g: readonly number[]): number => {
    const rx = Math.cos(turn), rz = Math.sin(turn), sx = x + rx * SHOULDER * side, sz = z + rz * SHOULDER * side, dx = g[0]! - sx, dz = g[2]! - sz, l = Math.hypot(dx, dz) || 1e-6; let c = 9e9; for (let i = 0; i < 6; i++) { const w = i * 0.17, s = Math.sin(w) * TRUNK, d = Math.hypot(l - s, HIP + Math.cos(w) * TRUNK - g[1]!); c = Math.min(c, sq(d - ARM) * 26 + sq(0.27 - d) * 14 + w * w * 0.42); }
    const wide = Math.atan2(dx * rx * side + dz * rz * side, dx * rz - dz * rx); return c + sq(wide - 0.75) * 0.5 + sq(-wide - 0.15) * 1.1;
  };
  for (const hand of q.hand ? [q.hand] : (['right', 'left'] as const)) for (const from of q.far ? [0, 0.25, 0.45] : [0]) {
    const s = hand === 'right' ? 1 : -1, cost = (p: readonly number[]): number => {
      const [x0, z0, x1, z1, turn] = q.far ? (p as [number, number, number, number, number]) : ([p[0]!, p[1]!, p[0]!, p[1]!, p[4]!] as const); let c = turn * turn * 0.3 + sq(Math.abs(turn) - 0.4) * 6 + ((x1 - x0) ** 2 + (z1 - z0) ** 2) * 0.5 + (hand === 'left' ? 0.012 : 0);
      if (q.door) { const [hx, hz, mx, mz] = q.door, g = G[5]!, lx = g[0]! - hx, lz = g[2]! - hz, l = Math.hypot(lx, lz) || 1, on = (x: number, z: number): number => (lx * (z - hz) - lz * (x - hx)) / l, s1 = Math.sign(on(mx, mz + 0.4)); c += sq(0.2 - on(x1, z1) * s1) * 30 + (x1 - mx) ** 2 * 0.25; }
      if (!q.anywhere) c += sq(bz1 + 0.2 - z0) * 40 + sq(bz1 + 0.2 - z1) * 40; AT.forEach((a, i) => { const k = share(a, from), x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k, w = i === 0 || i === AT.length - 1 ? 1.6 : 1; c += w * arm(x, z, turn, s, G[i]!); if (G2) c += w * arm(x, z, turn, -s, G2[i]!); const f = feet[i]; if (f) c += sq(0.27 - off(f, x, z)) * 60; c += sq(0.29 - off(body, x, z)) * 60; }); return c;
    };
    for (const side of [0, 0.35, -0.35]) {
      const p = [G[0]![0]! + side, Math.max(bz1, G[0]![2]!) + 0.45, G[5]![0]! + side * 0.5, Math.max(bz1 + 0.4, G[5]![2]! + 0.3), 0]; let c = cost(p); for (let step = 0.2; step > 0.012; step *= 0.6) for (let round = 0; round < 8; round++) { let moved = false; for (let k = 0; k < 5; k++) for (const e of [step, -step]) { p[k]! += e; const n = cost(p); if (n < c - 1e-7) { c = n; moved = true; break; } p[k]! -= e; } if (!moved) break; }
      if (!best || c < best.cost) best = { x0: p[0]!, z0: p[1]!, x1: q.far ? p[2]! : p[0]!, z1: q.far ? p[3]! : p[1]!, from, turn: p[4]!, hand, cost: c };
    }
  }
  return best!;
}
