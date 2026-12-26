/** Edge of the cells in which neighbours are looked for, and the furthest that one counts, metres. */
const CELL = 0.012;
/** Parts that stand by themselves, one next to the other: mouth and lids (PART in engine/src/render/blobs.ts). */
const APART = new Set([3, 4]);

/**
 * Evens out which way blobs look. Tools give each blob the direction of the one spot of skin in its middle, though it stands for a few millimetres of it; every blob that looks elsewhere
 * than all around it is a dark speck in slanting light. So each takes the mean over its own size, and what is more than 35 degrees off that mean has no say in it. Blobs that look the
 * other way lie on another sheet (the far side of a collar, of an ear) and do not count. Changes `b.normal`; says how many were that far off.
 */
export function calm(b) {
  const { n, place: P, normal: N, shape: L, alpha, part } = b, cells = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, at = (i, k) => Math.floor(P[i * 3 + k] / CELL), was = Int8Array.from(N), area = new Float32Array(n); let stray = 0;
  for (let i = 0; i < n; i++) {
    const [p, q, u, v, w, z] = L.subarray(i * 6, i * 6 + 6), a = p * p, e = p * q, c = q * q + u * u, d = p * v, f = q * v + u * w, g = v * v + w * w + z * z; area[i] = Math.sqrt(Math.max(1e-14, a * c - e * e + a * g - d * d + c * g - f * f)); // of its disc
    if (!APART.has(part[i])) { const k = key(at(i, 0), at(i, 1), at(i, 2)), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
  }
  for (let i = 0; i < n; i++) {
    if (APART.has(part[i])) continue; const o = i * 3, soft = Math.min(CELL / 2, Math.max(0.0015, 1.3 * Math.sqrt(area[i]))), far = Math.min(CELL, soft * 2.2), m = [0, 0, 0];
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const k of cells.get(key(at(i, 0) + x, at(i, 1) + y, at(i, 2) + z)) ?? []) {
      if (k === i || part[k] !== part[i]) continue; const d = Math.hypot(P[k * 3] - P[o], P[k * 3 + 1] - P[o + 1], P[k * 3 + 2] - P[o + 2]); if (d > far || was[k * 3] * was[o] + was[k * 3 + 1] * was[o + 1] + was[k * 3 + 2] * was[o + 2] < -4800) continue;
      const w = alpha[k] * area[k] * Math.exp(-0.5 * (d / soft) ** 2); for (let a = 0; a < 3; a++) m[a] += w * was[k * 3 + a];
    }
    const l = Math.hypot(...m); if (!l) continue; const near = (m[0] * was[o] + m[1] * was[o + 1] + m[2] * was[o + 2]) / l / 127 > 0.82; if (near) for (let a = 0; a < 3; a++) m[a] += alpha[i] * area[i] * was[o + a]; else stray++;
    const s = 127 / Math.hypot(...m); for (let a = 0; a < 3; a++) N[o + a] = Math.round(m[a] * s);
  }
  return stray;
}
