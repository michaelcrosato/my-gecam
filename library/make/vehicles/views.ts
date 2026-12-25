// Finds where a camera has to be in every vehicle to see what its name says: over the driver's shoulder, out of the back, and what he sees when he turns round.
// Every car is another shape, so places are tried out: rays through the real model tell how much of the road a lens would see from there. Run after pack.mjs.
//   node library/make/vehicles/views.ts [ids]
// Writes data.views: shoulder, behind and back, each [x, y, z, degrees to the right, degrees up] in the space of the vehicle (car.ts, `mount`; feel.ts, looking back).
import fs from 'node:fs'; import path from 'node:path'; import { Vector3 } from 'three/webgpu';
import { index, solid } from './models.ts';

const RAD = Math.PI / 180, WIDE = 26, HIGH = 20, only = process.argv.slice(2), hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, d3 = (v: number): number => Math.round(v * 1000) / 1000;
type View = [number, number, number, number, number];
for (const id of Object.keys(index)) {
  const it = index[id], D = it.data, e = D?.points?.eye_driver as number[] | undefined; if (it.kind !== 'vehicle' || !it.files?.model || !e || !D.drive || D.like || (only.length && !only.includes(id))) continue; if (!D.steering) { delete D.views; continue; } // from a saddle or a hatch the usual places will do
  const car = await solid(id), L = D.outline as { from: number; to: number }, s = e[0] < 0 ? 1 : -1, st = D.steering, half = D.body.hi[0] as number, helmet = it.needs?.includes('driver_racer'), head = { x: e[0], y: e[1] + 0.03, z: e[2] + 0.09, r: helmet ? 0.18 : 0.145 };
  /** Metres to the first thing in the way. */
  const far = (x: number, y: number, z: number, dx: number, dy: number, dz: number, max = 9): number => (car.ray(x, y, z, dx, dy, dz, max, hit) ? hit.t : max);
  const way = (yaw: number, up: number): [number, number, number] => [Math.sin(yaw * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(yaw * RAD) * Math.cos(up * RAD)];
  const roomy = (x: number, y: number, z: number, room: number): boolean => { for (const a of [0, 45, 90, 135, 180, 225, 270, 315]) for (const u of [-50, 0, 50]) { const [dx, dy, dz] = way(a, u); if (far(x, y, z, dx, dy, dz, room) < room) return false; } return far(x, y, z, 0, 1, 0, room) >= room && far(x, y, z, 0, -1, 0, room) >= room; };
  const inside = (x: number, y: number, z: number): boolean => far(x, y, z, 0, 1, 0) < 1.6 || id === 'jeep_army';
  /** Whether a ray gets out of the vehicle; the driver's head is in the way as well. */
  const out = (v: View, a: number, u: number, withHead = false): boolean => { const [dx, dy, dz] = way(v[3] + a, u); if (far(v[0], v[1], v[2], dx, dy, dz) < 9) return false; if (!withHead) return true; const x = head.x - v[0], y = head.y - v[1], z = head.z - v[2], t = x * dx + y * dy + z * dz; return !(t > 0 && x * x + y * y + z * z - t * t < head.r ** 2); };
  /** Share of the rays in a part of the picture that do. */
  const seen = (v: View, a0: number, a1: number, u0: number, u1: number, o: { head?: boolean } = {}): number => { let k = 0; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 5; j++) if (out(v, a0 + ((a1 - a0) * i) / 8, u0 + ((u1 - u0) * j) / 5, o.head)) k++; return k / 54; };
  /** Tilts the view so far up that no more than a share of the picture is the vehicle itself, below the road. */
  const tilt = (v: View, most: number, from: number, to: number): number => { for (let p = from; p <= to; p += 1) { let own = 0, n = 0; for (let a = -WIDE; a <= WIDE; a += WIDE / 4) for (let u = -HIGH; u <= HIGH; u += HIGH / 8) { n++; if (!out(v, a, p + u)) own++; } if (own / n <= most) return p; } return to; };

  // ---- out of the back window; without one from the edge of the roof, or of the load
  let best: View | null = null, top = 0; for (let z = e[2] + 0.4; z < L.to - 0.04; z += 0.07) for (let y = e[1] - 0.12; y < e[1] + 0.5; y += 0.035) for (const x of [0, 0.22]) { if (!inside(x, y, z) || !roomy(x, y, z, 0.07)) continue; const v: View = [x, y, z, 180, 0], q = seen(v, -20, 20, -11, -1) * 2 + seen(v, -20, 20, 0, 8) + (out(v, 0, -3) && out(v, 0, 1) ? 0.3 : 0) - Math.abs(y - e[1]) * 0.15 - x * 0.5; /* nothing right in the middle */ if (q > top) { top = q; best = v; } }
  if (!best || top < 1.7) { let y = 0; for (let z = L.to - 0.5; z < L.to; z += 0.06) y = Math.max(y, 6 - far(0, 6, z, 0, -1, 0, 6)); best = [0, y + 0.16, L.to - 0.06, 180, -7]; } else best[4] = tilt(best, 0.3, -5, 5); const behind = best;
  // ---- what he sees when he turns round: between the seats if there is a window at the back, else he puts his head out of the door's window
  best = null; top = 0; for (let x = 0.12; x <= Math.abs(e[0]) + 0.12; x += 0.05) for (let z = e[2] - 0.32; z < e[2] + 0.2; z += 0.07) for (let y = e[1] - 0.04; y < e[1] + 0.12; y += 0.035) for (let a = -12; a <= 12; a += 4) { const X = e[0] + s * x; if (!inside(X, y, z) || !roomy(X, y, z, 0.08)) continue; const v: View = [X, y, z, 180 + a, 0], q = seen(v, -11, 11, -7, -1) * 2 + seen(v, -20, 20, -5, 6) - x * 0.35 - Math.abs(z - e[2]) * 0.2 - Math.abs(a) * 0.004; if (q > top) { top = q; best = v; } }
  if (!best || top < 1.3) best = [Math.sign(e[0]) * (half + 0.2), e[1] + 0.04, e[2] - 0.12, 180 + s * -5, -5]; else best[4] = tilt(best, 0.45, -6, 2); const back = best;
  // ---- over his shoulder: the road, and both hands
  const Z = new Vector3(...(st.axis as [number, number, number])).normalize(), Xw = new Vector3(Z.z, 0, -Z.x).normalize(), Yw = new Vector3().crossVectors(Z, Xw), hands = [-1, 1].map((k) => new Vector3(...(st.at as [number, number, number])).addScaledVector(Xw, k * st.radius * 0.94).addScaledVector(Yw, st.radius * 0.36)); best = null; top = -9;
  for (let x = 0.26; x <= 0.6; x += 0.04) for (let z = e[2] - 0.05; z < e[2] + 0.82; z += 0.05) for (let y = e[1] + 0.02; y < e[1] + 0.3; y += 0.035) { const X = e[0] + s * x; if (!inside(X, y, z) || !roomy(X, y, z, 0.085)) continue;
    const yaw = Math.atan2(st.at[0] + s * 0.16 - X, z - st.at[2]) / RAD, v: View = [X, y, z, yaw, -8]; let q = seen(v, -WIDE, WIDE, -9, 3, { head: true }) * 2; for (const h of hands) { const dx = h.x - X, dy = h.y - y, dz = h.z - z, l = Math.hypot(dx, dy, dz), a = Math.atan2(dx, -dz) / RAD - yaw, u = Math.asin(dy / l) / RAD, t = ((head.x - X) * dx + (head.y - y) * dy + (head.z - z) * dz) / l, o = (head.x - X) ** 2 + (head.y - y) ** 2 + (head.z - z) ** 2 - t * t; if (Math.abs(a) < WIDE - 3 && u > -8 - HIGH + 3 && far(X, y, z, dx / l, dy / l, dz / l, l) > l - 0.12 && !(t > 0 && o < head.r ** 2)) q += 0.5; }
    // A tenth of the picture is he himself, at its edge: it is his shoulder one looks over.
    let him = 0; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 9; j++) { const [dx, dy, dz] = way(yaw - WIDE + (2 * WIDE * i) / 12, -8 - HIGH + (2 * HIGH * j) / 9), hx = head.x - X, hy = head.y - y, hz = head.z - z, t = hx * dx + hy * dy + hz * dz; if (t > 0 && hx * hx + hy * hy + hz * hz - t * t < head.r ** 2 && far(X, y, z, dx, dy, dz, t) >= t) him++; } him /= 130;
    q += 1.1 * Math.min(1, him / 0.08) - Math.max(0, him - 0.12) * 6 - Math.abs(x - 0.34) * 0.6 - Math.abs(y - e[1] - 0.1) * 0.5; if (q > top) { top = q; best = v; } }
  const shoulder = best ?? ([e[0] + s * 0.34, e[1] + 0.09, e[2] + 0.3, 0, -8] as View); { let low = 0; for (const h of hands) low = Math.min(low, Math.asin((h.y - shoulder[1]) / h.distanceTo(new Vector3(shoulder[0], shoulder[1], shoulder[2]))) / RAD); shoulder[4] = Math.max(-11, Math.min(-6, low + HIGH - 4)); } // the hands just above the lower edge, the road as high as that allows
  D.views = { shoulder: shoulder.map(d3), behind: behind.map(d3), back: back.map(d3) }; delete D.points.cam_shoulder; const show = (v: View): string => `${v.map((x) => x.toFixed(2)).join(' ')}`; console.log(id.padEnd(13), 'shoulder', show(shoulder), `road ${(seen(shoulder, -WIDE, WIDE, -9, 3, { head: true }) * 100).toFixed(0)}%`, '| behind', show(behind), `${(seen(behind, -20, 20, -11, 8) * 100).toFixed(0)}%`, '| back', show(back), `${(seen(back, -20, 20, -7, 6) * 100).toFixed(0)}%`);
}
fs.writeFileSync(path.resolve(import.meta.dirname, '../../index/vehicles.json'), JSON.stringify(index, null, 1) + '\n');
