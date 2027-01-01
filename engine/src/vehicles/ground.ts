import { Vector3 } from 'three/webgpu';
import type { Surface } from '../contract.ts';
import type { World } from '../world/index.ts';
import { type Chassis, FOOTING, type Wheel } from './physics.ts';

/** Shared scratch: nothing here allocates while driving. */
const lo = new Vector3(), hi = new Vector3(), raw = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 };
export const spot = { hit: false, y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt' as Surface };
let px = 0, py = 0, pz = 0, best = 0, what: unknown = null;
const below = (s: any): void => {
  if (s.object.userData.vehicle || s.owner.userData.loose) return; // no wheel climbs onto what flies before the car; at another copy it may still lie there when they get to it
  const e = s.toLocal.elements;
  if (!s.mesh.ray(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14], -e[4], -e[5], -e[6], best, raw, false, true)) return; // straight down, however the floor itself is turned: its seams are a hair wider then
  const m = s.toWorld.elements; let nx = m[0] * raw.nx + m[4] * raw.ny + m[8] * raw.nz, ny = m[1] * raw.nx + m[5] * raw.ny + m[9] * raw.nz, nz = m[2] * raw.nx + m[6] * raw.ny + m[10] * raw.nz;
  const sx = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], sy = m[4] * m[4] + m[5] * m[5] + m[6] * m[6], sz = m[8] * m[8] + m[9] * m[9] + m[10] * m[10]; if (Math.abs(sx - sy) + Math.abs(sx - sz) > 1e-6 * sx) { nx = e[0] * raw.nx + e[1] * raw.ny + e[2] * raw.nz; ny = e[4] * raw.nx + e[5] * raw.ny + e[6] * raw.nz; nz = e[8] * raw.nx + e[9] * raw.ny + e[10] * raw.nz; } // stretched more one way than the other: a slope leans otherwise than its picture
  const l = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
  nx *= l; ny *= l; nz *= l;
  if (ny < 0.3) return;
  best = raw.t; spot.hit = true; spot.y = py - raw.t; spot.nx = nx; spot.ny = ny; spot.nz = nz; spot.surface = s.surface; what = s;
};
/** The first floor below (x, y, z), at most `reach` metres down. Result in `spot`. `of`: a wheel that keeps what it stands on. */
export function floorBelow(w: World, x: number, y: number, z: number, reach: number, of?: Wheel): boolean {
  px = x; py = y; pz = z; best = reach; spot.hit = false;
  lo.set(x - 1e-3, y - reach, z - 1e-3); hi.set(x + 1e-3, y, z + 1e-3);
  w.around(lo, hi, below); if (of) of.on = what; what = null; // or the last floor would hold its world when that is over
  return spot.hit;
}

/** Looks up the road under a wheel, a little ahead of where it is. `fine` also feels for kerbs in front of the hub. */
export function feel(w: World, c: Chassis, q: Wheel, dt: number, fine: boolean): void {
  const ox = q.x, oy = q.y + q.up - c.cg, oz = q.z - c.cz, k = dt * 0.5, x = c.px + c.rx * ox + c.ux * oy + c.bx * oz + c.vx * k, y = c.py + c.ry * ox + c.uy * oy + c.by * oz + c.vy * k, z = c.pz + c.rz * ox + c.uz * oy + c.bz * oz + c.vz * k;
  const wasY = q.hit ? q.gy - ((x - q.gx) * q.nx + (z - q.gz) * q.nz) / q.ny : NaN; // where the old road surface would be now
  if (!floorBelow(w, x, y + 0.45, z, 0.45 + q.radius + c.d.travel * 2 + 0.6, q)) { q.hit = false; q.knock = 0; return; }
  q.hit = true; q.gx = x; q.gy = spot.y; q.gz = z; q.nx = spot.nx; q.ny = spot.ny; q.nz = spot.nz; if (q.surface !== spot.surface) { q.surface = spot.surface; q.foot = FOOTING[spot.surface] ?? FOOTING.asphalt; }
  if (fine) { // a tyre is round: it climbs an edge before the hub is over it
    const v = Math.hypot(c.vx, c.vz); if (v > 0.3) { const r = q.radius * 0.72, y0 = q.gy, dx = (c.vx / v) * r, dz = (c.vz / v) * r; if (floorBelow(w, x + dx, y + 0.3, z + dz, 0.3 + q.radius + 0.3)) { const rise = spot.y - q.radius * 0.306; const plane = y0 - (dx * q.nx + dz * q.nz) / q.ny; if (spot.y > plane + 0.02 && rise > y0) q.gy = rise; } }
  }
  q.knock = Number.isNaN(wasY) ? 0 : q.gy - wasY;
}

/** A ball that stands for part of the bodywork: centre in the vehicle's own space, radius. */
export interface Ball { x: number; y: number; z: number; r: number }
/** What the bodywork ran into during a step, worst first. */
export interface Knock { speed: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; surface: Surface; scrape: number }

/** Room for this many triangles at first; a finely divided wall makes it grow. The last number is a wall in pieces of a centimetre. */
const MAX = 160, MOST = 40960;
/** Triangles near one vehicle: three corners and the side it came from. Every vehicle keeps its own. */
export class Walls { n = 0; t = new Float64Array(MAX * 12); readonly kinds: Surface[] = []; }
let into: Walls, car: Chassis, roomy = false;
const c0 = new Vector3(), e0 = new Vector3();
let sol: any = null;
const take = (t: number): void => {
  if (into.n * 12 >= into.t.length) { if (into.n >= MOST) return; const t = new Float64Array(into.t.length * 2); t.set(into.t); into.t = t; }
  const T = into.t, P = sol.mesh.pos, i = t * 9, m = sol.toWorld.elements, o = into.n * 12;
  for (let k = 0; k < 3; k++) { const x = P[i + k * 3], y = P[i + k * 3 + 1], z = P[i + k * 3 + 2]; T[o + k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; T[o + k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; T[o + k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; }
  const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
  const d = (car.px - T[o]) * nx + (car.py - T[o + 1]) * ny + (car.pz - T[o + 2]) * nz, s = (d < 0 ? -1 : 1) / l; nx *= s; ny *= s; nz *= s;
  if (!roomy && ny > 0.6) return; // the road: wheels deal with it
  T[o + 9] = nx; T[o + 10] = ny; T[o + 11] = nz; into.kinds[into.n++] = sol.surface;
};
const near = (s: any): void => {
  if (s.object.userData.vehicle || s.owner.userData.loose) return; // what is light flies (Vehicles.strews)
  sol = s; const e = s.toLocal.elements, x = e[0] * c0.x + e[4] * c0.y + e[8] * c0.z + e[12], y = e[1] * c0.x + e[5] * c0.y + e[9] * c0.z + e[13], z = e[2] * c0.x + e[6] * c0.y + e[10] * c0.z + e[14];
  const a = Math.abs(e[0]) * e0.x + Math.abs(e[4]) * e0.y + Math.abs(e[8]) * e0.z, b = Math.abs(e[1]) * e0.x + Math.abs(e[5]) * e0.y + Math.abs(e[9]) * e0.z, c = Math.abs(e[2]) * e0.x + Math.abs(e[6]) * e0.y + Math.abs(e[10]) * e0.z;
  s.mesh.touching(x - a, y - b, z - c, x + a, y + b, z + c, take);
};
/** Collects walls, rails and posts the bodywork could touch during the next `dt` seconds. */
export function gather(w: World, c: Chassis, half: [number, number, number], dt: number, out: Walls): void {
  out.n = 0; into = out; car = c;
  const ex = Math.abs(c.rx) * half[0] + Math.abs(c.ux) * half[1] + Math.abs(c.bx) * half[2], ey = Math.abs(c.ry) * half[0] + Math.abs(c.uy) * half[1] + Math.abs(c.by) * half[2], ez = Math.abs(c.rz) * half[0] + Math.abs(c.uz) * half[1] + Math.abs(c.bz) * half[2], mx = c.vx * dt * 0.5, my = c.vy * dt * 0.5, mz = c.vz * dt * 0.5;
  roomy = c.uy < 0.86 || c.grounded < 2; for (const q of c.wheels) if (q.up > c.d.travel) roomy = true;
  const up = half[1] - c.cg; // middle of the body above the centre of mass
  c0.set(c.px + c.ux * up + mx, c.py + c.uy * up + my, c.pz + c.uz * up + mz); e0.set(ex + Math.abs(mx) + 0.05, ey + Math.abs(my) - (roomy ? 0 : 0.12), ez + Math.abs(mz) + 0.05);
  lo.copy(c0).sub(e0); hi.copy(c0).add(e0); w.around(lo, hi, near); sol = into = car = null as any; // or the last wall would hold its world when that is over
}

const q = { x: 0, y: 0, z: 0 };
function closest(T: Float64Array, o: number, x: number, y: number, z: number): void { // nearest point on a stored triangle (Ericson)
  const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8], abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; if (d1 <= 0 && d2 <= 0) { q.x = ax; q.y = ay; q.z = az; return; }
  const bpx = x - bx, bpy = y - by, bpz = z - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz; if (d3 >= 0 && d4 <= d3) { q.x = bx; q.y = by; q.z = bz; return; }
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q.x = ax + abx * v; q.y = ay + aby * v; q.z = az + abz * v; return; }
  const cpx = x - cx, cpy = y - cy, cpz = z - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz; if (d6 >= 0 && d5 <= d6) { q.x = cx; q.y = cy; q.z = cz; return; }
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const v = d2 / (d2 - d6); q.x = ax + acx * v; q.y = ay + acy * v; q.z = az + acz * v; return; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const v = (d4 - d3) / (d4 - d3 + (d5 - d6)); q.x = bx + (cx - bx) * v; q.y = by + (cy - by) * v; q.z = bz + (cz - bz) * v; return; }
  const k = 1 / (va + vb + vc), v = vb * k, w = vc * k; q.x = ax + abx * v + acx * w; q.y = ay + aby * v + acy * w; q.z = az + abz * v + acz * w;
}

/** Pushes the bodywork out of whatever `gather` found, with scraping. The worst knock of the step ends up in `out`. */
export function resolve(c: Chassis, balls: readonly Ball[], walls: Walls, out: Knock): void {
  const T = walls.t, n = walls.n, kinds = walls.kinds;
  for (const b of balls) {
    const oy = b.y - c.cg, oz = b.z - c.cz, wx = c.rx * b.x + c.ux * oy + c.bx * oz, wy = c.ry * b.x + c.uy * oy + c.by * oz, wz = c.rz * b.x + c.uz * oy + c.bz * oz, x = c.px + wx, y = c.py + wy, z = c.pz + wz;
    let deep = 0, nx = 0, ny = 0, nz = 0, kind = -1;
    for (let i = 0; i < n; i++) {
      const o = i * 12, tx = T[o + 9], ty = T[o + 10], tz = T[o + 11], d = (x - T[o]) * tx + (y - T[o + 1]) * ty + (z - T[o + 2]) * tz;
      if (d > b.r || d < -1.4) continue;
      closest(T, o, x, y, z); const ex = x - q.x, ey = y - q.y, ez = z - q.z, l2 = ex * ex + ey * ey + ez * ez, over = l2 - d * d < 1e-6 + l2 * 1e-6;
      if (over) { const p = b.r - d; if (p > deep) { deep = p; nx = tx; ny = ty; nz = tz; kind = i; } } else if (d > 0 && l2 < b.r * b.r) { const l = Math.sqrt(l2), p = b.r - l; if (p > deep && l > 1e-4) { deep = p; nx = ex / l; ny = ey / l; nz = ez / l; kind = i; } }
    }
    if (kind < 0) continue;
    let hx = x - nx * b.r, hy = y - ny * b.r, hz = z - nz * b.r; const at = [hx, hy, hz], g = c.road, tilt = nx * g.x + ny * g.y + nz * g.z, flat = Math.abs(tilt) < 0.75 && c.stands;
    if (flat) { // a wall beside the road: the push stays in the plane of the road and goes through the middle of the car
      nx -= g.x * tilt; ny -= g.y * tilt; nz -= g.z * tilt; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const up = (hx - c.px) * g.x + (hy - c.py) * g.y + (hz - c.pz) * g.z; hx -= g.x * up; hy -= g.y * up; hz -= g.z * up;
    }
    const ax = hx - c.px, ay = hy - c.py, az = hz - c.pz, vx = c.vx + c.wy * az - c.wz * ay, vy = c.vy + c.wz * ax - c.wx * az, vz = c.vz + c.wx * ay - c.wy * ax, vn = vx * nx + vy * ny + vz * nz; let tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn; if (flat) { const u = tx * g.x + ty * g.y + tz * g.z; tx -= g.x * u; ty -= g.y * u; tz -= g.z * u; } const vt = Math.hypot(tx, ty, tz);
    if (vn < 0) {
      const j = (-(vn < -1.5 ? 1.12 : 1) * vn) / c.yields(nx, ny, nz, hx, hy, hz); let jt = 0; if (vt > 0.01) jt = Math.min(j * 0.32, vt / c.yields(tx / vt, ty / vt, tz / vt, hx, hy, hz));
      c.kick(nx * j - (tx / (vt || 1)) * jt, ny * j - (ty / (vt || 1)) * jt, nz * j - (tz / (vt || 1)) * jt, hx, hy, hz);
      if (-vn > out.speed) { out.speed = -vn; out.x = at[0]; out.y = at[1]; out.z = at[2]; out.nx = nx; out.ny = ny; out.nz = nz; out.surface = kinds[kind]; }
    }
    out.scrape = Math.max(out.scrape, vt); if (out.speed <= 0) { out.x = at[0]; out.y = at[1]; out.z = at[2]; out.nx = nx; out.ny = ny; out.nz = nz; out.surface = kinds[kind]; }
    const p = Math.min(0.12, deep * 0.45); c.px += nx * p; c.py += ny * p; c.pz += nz * p; c.asleep = 0;
  }
}

/** Balls round the outline of a body: bumpers, flanks, roof. */
export function ballsOf(s: { outline: { from: number; to: number; half: number[]; top: number[] }; size: [number, number, number] }, clear = 0.2): Ball[] {
  const { from, to, half, top } = s.outline, L = to - from, big = L > 5.6, r = Math.min(big ? 0.45 : 0.3, half[4] * 0.42), y = clear + r, out: Ball[] = [], at = (z: number) => Math.min(9, Math.max(0, Math.floor(((z - from) / L) * 10)));
  const rows = Math.max(4, Math.round(L / 1.15)); for (let i = 0; i <= rows; i++) { const z = from + r + ((L - 2 * r) * i) / rows, h = Math.max(r, half[at(z)]) - r; out.push({ x: -h, y, z, r }, { x: h, y, z, r }); if (i === 0 || i === rows) out.push({ x: 0, y, z, r }); }
  const high = Math.max(...top), rr = 0.2; const roof = top.map((t, i) => (t > high - 0.14 ? i : -1)).filter((i) => i >= 0), a = from + ((roof[0] + 0.5) * L) / 10, b = from + ((roof[roof.length - 1] + 0.5) * L) / 10, side = high > 2 ? half[5] : half[5] * 0.74;
  for (const z of big ? [a, (a + b) / 2, b] : [a, b]) for (const x of [-1, 1]) out.push({ x: x * (side - rr), y: high - rr, z, r: rr });
  if (high > 2) for (const z of [from + r, to - r]) for (const x of [-1, 1]) out.push({ x: x * (half[5] - r), y: high * 0.6, z, r });
  return out;
}
