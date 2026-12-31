/**
 * The closed outline of what a cloud of blobs encloses, in few triangles: a head with whatever is on it. A ball drawn in from outside has no place for the peak of a cap, the rim of a helmet or a
 * chin, and those throw the shadows that say somebody is really there. Here the air under a peak stays air.
 *
 * Blobs are poured into a fine grid, and air flows in from outside until it meets them; what it does not reach is inside. The surface between the two is laid onto the blobs themselves, and then edges
 * are taken away as long as that changes little (Garland and Heckbert 1997). Plain numbers, nothing of three.js: helpers do this beside the page's thread.
 */
export interface Spots { readonly place: Float64Array; /** Lower triangle, as in BlobColumns. */ readonly shape: Float64Array; readonly alpha: Float64Array; readonly normal: Float64Array }
export interface Husk { P: Float32Array; I: Uint32Array }

/** Edge of a cell, metres; and how far around a corner blobs count that it is laid onto. */
const CELL = 0.008, ROUND = 0.015;
/** Half the width of a gap that air does not go through, in cells. */
const FAT = 2;
/** How far below the blobs it ends up. Next to nothing: a peak is 4 mm thick, and has two sides. */
const UNDER = 0.001;

/** `which`: of these blobs. `core`: is a point inside for certain, whatever holes there are between the blobs? `floor`: it is cut off there, metres. `most`: triangles that may be left. */
export function* husk(b: Spots, which: Int32Array, core: (x: number, y: number, z: number) => boolean, floor: number, most: number): Generator<undefined, Husk, void> {
  const { place: Q, shape: L, alpha } = b, count = which.length; let x0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = 0; i < count; i++) { const o = which[i]! * 3, x = Q[o]!, y = Q[o + 1]!, z = Q[o + 2]!; if (x < x0) x0 = x; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z; }
  x0 -= (FAT + 1.5) * CELL; z0 -= (FAT + 1.5) * CELL; const nx = Math.ceil((x1 - x0) / CELL) + FAT + 2, ny = Math.max(4, Math.ceil((y1 - floor) / CELL) + FAT + 2), nz = Math.ceil((z1 - z0) / CELL) + FAT + 2, sheet = nx * ny, all = sheet * nz, full = new Float32Array(all);
  // How much of the light each cell stops: every blob a little wider than it is, or it would slip between two cells.
  const s = (CELL * 0.4) ** 2; for (let i = 0; i < count; i++) {
    const n = which[i]!, o = n * 3, l = n * 6, px = Q[o]!, py = Q[o + 1]!, pz = Q[o + 2]!, a = L[l]!, b = L[l + 1]!, c = L[l + 2]!, d = L[l + 3]!, e = L[l + 4]!, f = L[l + 5]!, solid = alpha[n]!, xx = a * a + s, xy = a * b, yy = b * b + c * c + s, xz = a * d, yz = b * d + c * e, zz = d * d + e * e + f * f + s, i0 = yy * zz - yz * yz, i1 = xz * yz - xy * zz, i2 = xy * yz - xz * yy, det = xx * i0 + xy * i1 + xz * i2;
    const A = i0 / det, B = i1 / det, C = i2 / det, D = (xx * zz - xz * xz) / det, E = (xy * xz - xx * yz) / det, F = (xx * yy - xy * xy) / det, r = Math.min(0.03, 2.3 * Math.sqrt(Math.max(xx, yy, zz)));
    const xs = Math.max(0, Math.ceil((px - x0 - r) / CELL - 0.5)), xe = Math.min(nx - 1, Math.floor((px - x0 + r) / CELL - 0.5)), ys = Math.max(0, Math.ceil((py - floor - r) / CELL - 0.5)), ye = Math.min(ny - 1, Math.floor((py - floor + r) / CELL - 0.5)), ze = Math.min(nz - 1, Math.floor((pz - z0 + r) / CELL - 0.5)), mid = (px - x0) / CELL - 0.5;
    for (let z = Math.max(0, Math.ceil((pz - z0 - r) / CELL - 0.5)); z <= ze; z++) for (let y = ys; y <= ye; y++) {
      // Of each row only the cells it reaches, and one more on both sides: most blobs are flat.
      const v = floor + (y + 0.5) * CELL - py, w = z0 + (z + 0.5) * CELL - pz, h = v * B + w * C, room = h * h - A * (v * v * D + w * w * F + 2 * v * w * E - 6); if (room < 0) continue; const half = Math.sqrt(room) / A / CELL + 1, at = mid - h / A / CELL, row = nx * y + sheet * z;
      for (let x = Math.max(xs, Math.ceil(at - half)), to = Math.min(xe, Math.floor(at + half)); x <= to; x++) { const u = x0 + (x + 0.5) * CELL - px, m = u * u * A + v * v * D + w * w * F + 2 * (u * v * B + u * w * C + v * w * E); if (m < 6) full[row + x] = 1 - (1 - full[row + x]!) * (1 - solid * Math.exp(-0.5 * m)); }
    }
  }
  yield;
  // Air comes in from all sides but from below, where the neck goes on. It is fat: through gaps between collar and neck, or between a helmet and the temples, it does not fit. Then it settles into the
  // corners again, up to the root of a peak.
  const list: number[] = []; for (let z = -FAT; z <= FAT; z++) for (let y = -FAT; y <= FAT; y++) for (let x = -FAT; x <= FAT; x++) if (x * x + y * y + z * z <= FAT * FAT + 1) list.push(x, y, z); const ball = Int32Array.from(list), steps = Int32Array.from({ length: list.length / 3 }, (_, k) => list[k * 3]! + nx * list[k * 3 + 1]! + sheet * list[k * 3 + 2]!), many = steps.length;
  const on = new Uint8Array(all), shut = new Uint8Array(all), air = new Uint8Array(all), todo = new Int32Array(all); let n = 0;
  for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { if (full[i]! >= 0.5) on[i] = 1; else if (core(x0 + (x + 0.5) * CELL, floor + (y + 0.5) * CELL, z0 + (z + 0.5) * CELL)) { full[i] = 1; on[i] = 1; } }
  // Around whatever is there everything is shut. What has something on all six sides adds nothing to what those shut already.
  for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    if (!on[i]) continue; if (x >= FAT && y >= FAT && z >= FAT && x < nx - FAT && y < ny - FAT && z < nz - FAT) { if (on[i - 1]! + on[i + 1]! + on[i - nx]! + on[i + nx]! + on[i - sheet]! + on[i + sheet]! === 6) shut[i] = 1; else for (let k = 0; k < many; k++) shut[i + steps[k]!] = 1; continue; }
    for (let k = 0; k < ball.length; k += 3) { const X = x + ball[k]!, Y = y + ball[k + 1]!, Z = z + ball[k + 2]!; if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) shut[X + nx * Y + sheet * Z] = 1; }
  }
  for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) if ((!x || !z || y === ny - 1 || x === nx - 1 || z === nz - 1) && !shut[i]) { air[i] = 1; todo[n++] = i; }
  for (let at = 0; at < n; at++) {
    const i = todo[at]!, x = i % nx, q = (i - x) / nx, y = q % ny, z = (q - y) / ny; let edge = false;
    if (x > 0) { const j = i - 1; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } } if (x + 1 < nx) { const j = i + 1; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } }
    if (y > 0) { const j = i - nx; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } } if (y + 1 < ny) { const j = i + nx; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } }
    if (z > 0) { const j = i - sheet; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } } if (z + 1 < nz) { const j = i + sheet; if (shut[j]) edge = true; else if (!air[j]) { air[j] = 1; todo[n++] = j; } }
    if (!edge) continue; if (x >= FAT && y >= FAT && z >= FAT && x < nx - FAT && y < ny - FAT && z < nz - FAT) { for (let k = 0; k < many; k++) { const j = i + steps[k]!; if (shut[j] && !on[j]) air[j] = 1; } continue; }
    for (let k = 0; k < ball.length; k += 3) { const X = x + ball[k]!, Y = y + ball[k + 1]!, Z = z + ball[k + 2]!; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = X + nx * Y + sheet * Z; if (shut[j] && !on[j]) air[j] = 1; }
  }
  for (let i = 0; i < all; i++) if (!air[i] && !on[i]) { full[i] = 1; on[i] = 1; }
  yield;
  // The surface: a corner in each cell it goes through, where it cuts the edges on the average, and a square across every edge it cuts (surface nets). Below the floor there is nothing.
  const corner = new Int32Array(sheet * nz + nx * nz).fill(-1), row = nx * (ny + 1), P: number[] = [], I: number[] = [], v = new Float64Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = -1; y < ny - 1; y++) {
    // The four cells on the left of a corner were those on the right of the one before it: where all eight are the same there is no surface.
    const base = nx * y + sheet * z, low = y < 0 ? 0 : 1; let here = (low && (on[base]! | (on[base + sheet]! << 2))) | (on[base + nx]! << 1) | (on[base + nx + sheet]! << 3);
    for (let x = 0; x < nx - 1; x++) {
      const i = base + x, was = here; here = (low && (on[i + 1]! | (on[i + 1 + sheet]! << 2))) | (on[i + 1 + nx]! << 1) | (on[i + 1 + nx + sheet]! << 3); if (was === here && (was === 0 || was === 15)) continue;
      let mask = 0; for (let k = 0; k < 8; k++) { v[k] = y < 0 && !(k & 2) ? 0 : full[i + (k & 1) + (k & 2 ? nx : 0) + (k & 4 ? sheet : 0)]!; if (v[k]! >= 0.5) mask |= 1 << k; } let sx = 0, sy = 0, sz = 0, m = 0;
      for (let k = 0; k < 8; k++) for (let b = 1; b < 8; b *= 2) { const j = k | b; if (j === k || ((mask >> k) & 1) === ((mask >> j) & 1)) continue; const t = Math.min(0.95, Math.max(0.05, (0.5 - v[k]!) / (v[j]! - v[k]!))); sx += (k & 1) + (b === 1 ? t : 0); sy += ((k >> 1) & 1) + (b === 2 ? t : 0); sz += (k >> 2) + (b === 4 ? t : 0); m++; }
      corner[x + nx * (y + 1) + row * z] = P.length / 3; P.push(x0 + (x + 0.5 + sx / m) * CELL, floor + (y + 0.5 + sy / m) * CELL, z0 + (z + 0.5 + sz / m) * CELL);
    }
  }
  const square = (a: number, b: number, d: number, e: number, out: boolean): void => { a = corner[a]!; b = corner[b]!; d = corner[d]!; e = corner[e]!; if (a < 0 || b < 0 || d < 0 || e < 0) return; if (out) I.push(a, b, d, a, d, e); else I.push(a, d, b, a, e, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = x + nx * y + sheet * z, is = on[i]!; if (y && on[i + 1] === is && on[i + nx] === is && on[i + sheet] === is) continue; const c = x + nx * (y + 1) + row * z, here = is === 1; if (on[i + 1] !== is) square(c - nx - row, c - row, c, c - nx, here); if (on[i + nx] !== is) square(c - 1 - row, c - 1, c, c - row, here);
    if (on[i + sheet] !== is) square(c - 1 - nx, c - nx, c, c - 1, here); if (!y && here) square(c - 1 - nx - row, c - nx - row, c - nx, c - 1 - nx, true);
  }
  yield; const places = new Float64Array(P), corners = new Int32Array(I); laid(places, corners, b, which); yield; return thinned(places, corners, most);
}

/** Moves every corner onto the blobs beside it that face the same way as it does: so what is thin keeps its two sides. */
function laid(P: Float64Array, I: Int32Array, { place: Q, normal: M, alpha }: Spots, which: Int32Array): void {
  const n = which.length, B = new Float64Array(n * 7), next = new Int32Array(n), N = facing(P, I), low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = Math.floor(Q[which[i]! * 3 + k]! / ROUND); if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; }
  const [x0, y0, z0] = low as [number, number, number], sx = high[0]! - x0 + 1, sy = high[1]! - y0 + 1, sz = high[2]! - z0 + 1, first = new Int32Array(n ? sx * sy * sz : 0).fill(-1), fx = new Int32Array(3), fy = new Int32Array(3), fz = new Int32Array(3);
  for (let i = 0; i < n; i++) { const q = which[i]!, o = q * 3, b = i * 7; for (let k = 0; k < 3; k++) { B[b + k] = Q[o + k]!; B[b + 3 + k] = M[o + k]!; } B[b + 6] = alpha[q]!; const k = Math.floor(Q[o]! / ROUND) - x0 + sx * (Math.floor(Q[o + 1]! / ROUND) - y0 + sy * (Math.floor(Q[o + 2]! / ROUND) - z0)); next[i] = first[k]!; first[k] = i; }
  for (let o = 0; o < P.length; o += 3) {
    const x = P[o]!, y = P[o + 1]!, z = P[o + 2]!, nx = N[o]!, ny = N[o + 1]!, nz = N[o + 2]!; let sum = 0, w = 0; for (let a = 0; a < 3; a++) { const d = (a - 1) * ROUND; fx[a] = Math.floor((x + d) / ROUND) - x0; fy[a] = Math.floor((y + d) / ROUND) - y0; fz[a] = Math.floor((z + d) / ROUND) - z0; }
    for (let a = 0; a < 3; a++) { const cx = fx[a]!; if (cx < 0 || cx >= sx) continue; for (let b = 0; b < 3; b++) { const cy = fy[b]!; if (cy < 0 || cy >= sy) continue; for (let c = 0; c < 3; c++) { const cz = fz[c]!; if (cz < 0 || cz >= sz) continue; for (let j = first[cx + sx * (cy + sy * cz)]!; j >= 0; j = next[j]!) {
      const q = j * 7, dx = x - B[q]!, dy = y - B[q + 1]!, dz = z - B[q + 2]!, far = dx * dx + dy * dy + dz * dz; if (far > ROUND * ROUND) continue; const k = B[q + 3]! * nx + B[q + 4]! * ny + B[q + 5]! * nz; if (k < 0.35) continue; const g = B[q + 6]! * k * Math.exp(-far / 7.2e-5); sum += (dx * nx + dy * ny + dz * nz) * g; w += g; } } } }
    if (w > 1e-3) { const by = Math.min(0.013, Math.max(-0.012, sum / w + UNDER)); P[o] = x - nx * by; P[o + 1] = y - ny * by; P[o + 2] = z - nz * by; }
  }
}

/** Which way each corner looks: the mean of its triangles, larger ones count more. */
export function facing(P: ArrayLike<number>, I: ArrayLike<number>): Float32Array {
  const N = new Float32Array(P.length); for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
  for (let o = 0; o < N.length; o += 3) { const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; } return N;
}

/** Takes edges away, always one of those that change least, until so many triangles are left. */
function thinned(P: Float64Array, T: Int32Array, most: number): Husk {
  const n = P.length / 3, nt = T.length / 3, gone = new Uint8Array(nt), round: number[][] = Array.from({ length: n }, () => []), Q = new Float64Array(n * 10), age = new Int32Array(n), F = new Float64Array(5), was = new Float64Array(6); let left = nt, turned = new Float64Array(192);
  /** The plane of a triangle, and half its area, into `F`. */
  const flat = (t: number): void => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1e-12; F[0] = x / l; F[1] = y / l; F[2] = z / l; F[3] = -(x * P[a] + y * P[a + 1] + z * P[a + 2]) / l; F[4] = l / 2; };
  for (let t = 0; t < nt; t++) { flat(t); const [x, y, z, d, w] = F; for (let k = 0; k < 3; k++) { const v = T[t * 3 + k], q = v * 10; round[v].push(t); Q[q] += x * x * w; Q[q + 1] += x * y * w; Q[q + 2] += x * z * w; Q[q + 3] += x * d * w; Q[q + 4] += y * y * w; Q[q + 5] += y * z * w; Q[q + 6] += y * d * w; Q[q + 7] += z * z * w; Q[q + 8] += z * d * w; Q[q + 9] += d * d * w; } }
  // Edges lie in drawers, each for costs up to a fifth higher than the one before: among tens of thousands the very cheapest is not worth a search.
  const drawers: number[][] = Array.from({ length: 256 }, () => []), room = nt * 6, ends = new Int32Array(room * 3), meet = new Float64Array(room * 3); let edges = 0, lowest = 255;
  /** What it costs to join two corners, and where they had best meet: where the planes round them do, or in the middle, or at one of them. */
  const judge = (a: number, b: number): void => {
    const u = a * 10, w = b * 10, q0 = Q[u] + Q[w], q1 = Q[u + 1] + Q[w + 1], q2 = Q[u + 2] + Q[w + 2], q3 = Q[u + 3] + Q[w + 3], q4 = Q[u + 4] + Q[w + 4], q5 = Q[u + 5] + Q[w + 5], q6 = Q[u + 6] + Q[w + 6], q7 = Q[u + 7] + Q[w + 7], q8 = Q[u + 8] + Q[w + 8], q9 = Q[u + 9] + Q[w + 9];
    const at = (x: number, y: number, z: number): number => q0 * x * x + q4 * y * y + q7 * z * z + 2 * (q1 * x * y + q2 * x * z + q3 * x + q5 * y * z + q6 * y + q8 * z) + q9, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2, far = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;
    let x = mx, y = my, z = mz, cost = at(x, y, z), c = at(ax, ay, az); if (c < cost) { cost = c; x = ax; y = ay; z = az; } c = at(bx, by, bz); if (c < cost) { cost = c; x = bx; y = by; z = bz; }
    const c0 = q4 * q7 - q5 * q5, c1 = q1 * q7 - q5 * q2, c2 = q1 * q5 - q4 * q2, det = q0 * c0 - q1 * c1 + q2 * c2; if (Math.abs(det) > 1e-4 * (q0 + q4 + q7) ** 3) { const d1 = q6 * q7 - q5 * q8, d2 = q6 * q5 - q4 * q8, d3 = q1 * q8 - q6 * q2, X = (-q3 * c0 + q1 * d1 - q2 * d2) / det, Y = (-q0 * d1 + q3 * c1 - q2 * d3) / det, Z = (q0 * d2 + q1 * d3 - q3 * c2) / det; if ((X - mx) ** 2 + (Y - my) ** 2 + (Z - mz) ** 2 < far) { c = at(X, Y, Z); if (c < cost) { cost = c; x = X; y = Y; z = Z; } } }
    if (edges === room) return; const k = Math.min(255, Math.max(0, Math.floor((Math.log2(Math.max(0, cost) + 1e-9 * far + 1e-20) + 64) * 4))), i = edges++ * 3; ends[i] = a; ends[i + 1] = b; ends[i + 2] = age[a] + age[b]; meet[i] = x; meet[i + 1] = y; meet[i + 2] = z; drawers[k].push(i); if (k < lowest) lowest = k;
  };
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)]; if (a < b) judge(a, b); }
  const has = (t: number, v: number): boolean => T[t * 3] === v || T[t * 3 + 1] === v || T[t * 3 + 2] === v, marks = new Int32Array(n); let mark = 0;
  while (left > most) {
    while (lowest < 256 && !drawers[lowest].length) lowest++; if (lowest > 255) break; const e = drawers[lowest].pop()!, a = ends[e], b = ends[e + 1]; if (age[a] < 0 || age[b] < 0 || age[a] + age[b] !== ends[e + 2]) continue; const stay: number[] = [], both: number[] = []; for (const t of round[a]) if (!gone[t]) (has(t, b) ? both : stay).push(t); for (const t of round[b]) if (!gone[t] && !has(t, a)) stay.push(t);
    // No triangle may turn over or shrink to nothing.
    if (stay.length * 3 > turned.length) turned = new Float64Array(stay.length * 6); for (let i = 0; i < stay.length; i++) { flat(stay[i]); turned[i * 3] = F[0]; turned[i * 3 + 1] = F[1]; turned[i * 3 + 2] = F[2]; } for (let k = 0; k < 3; k++) { was[k] = P[a * 3 + k]; was[k + 3] = P[b * 3 + k]; } for (let k = 0; k < 3; k++) P[a * 3 + k] = P[b * 3 + k] = meet[e + k];
    let good = true; for (let i = 0; i < stay.length && good; i++) { flat(stay[i]); good = F[4] > 1e-8 && F[0] * turned[i * 3] + F[1] * turned[i * 3 + 1] + F[2] * turned[i * 3 + 2] > 0.25; } if (!good) { for (let k = 0; k < 3; k++) { P[a * 3 + k] = was[k]; P[b * 3 + k] = was[k + 3]; } continue; }
    for (const t of both) { gone[t] = 1; left--; } for (const t of stay) for (let k = 0; k < 3; k++) if (T[t * 3 + k] === b) T[t * 3 + k] = a; round[a] = stay; round[b] = []; for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k]; age[a]++; age[b] = -1;
    mark++; marks[a] = mark; for (const t of stay) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (marks[v] === mark) continue; marks[v] = mark; judge(Math.min(a, v), Math.max(a, v)); }
  }
  const to = new Int32Array(n).fill(-1), out: number[] = [], J: number[] = []; for (let t = 0; t < nt; t++) if (!gone[t]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (to[v] < 0) { to[v] = out.length / 3; out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } J.push(to[v]); }
  return { P: Float32Array.from(out), I: Uint32Array.from(J) };
}
