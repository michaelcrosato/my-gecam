// Colour work on a person's textures: which texel is skin, which garment it belongs to, and camouflage of the 1980s and 90s.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

/** Visits every texel a triangle covers, a little past its edges: cb(texel, triangle, u, v, w). */
export function raster(I, U, w, h, cb) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], X = [U[a * 2] * w, U[b * 2] * w, U[c * 2] * w], Y = [U[a * 2 + 1] * h, U[b * 2 + 1] * h, U[c * 2 + 1] * h];
    const x0 = Math.max(0, Math.floor(Math.min(...X)) - 1), x1 = Math.min(w - 1, Math.ceil(Math.max(...X)) + 1), y0 = Math.max(0, Math.floor(Math.min(...Y)) - 1), y1 = Math.min(h - 1, Math.ceil(Math.max(...Y)) + 1);
    const A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(A) < 1e-9) continue;
    const e = 1.6 / Math.sqrt(Math.abs(A));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, u = ((X[1] - px) * (Y[2] - py) - (X[2] - px) * (Y[1] - py)) / A, v = ((X[2] - px) * (Y[0] - py) - (X[0] - px) * (Y[2] - py)) / A;
      if (u >= -e && v >= -e && 1 - u - v >= -e) cb(y * w + x, t / 3, u, v, 1 - u - v);
    }
  }
}
/** Bind-pose position and strongest joint of every texel. */
export function texelMap(p, size) {
  const n = size * size, pos = new Float32Array(n * 3), joint = new Int16Array(n).fill(-1), sure = new Float32Array(n).fill(-1);
  raster(p.I, p.U, size, size, (q, t, u, v, w) => {
    const inside = Math.min(u, v, w); if (inside <= sure[q]) return; sure[q] = inside;
    const a = p.I[t * 3], b = p.I[t * 3 + 1], c = p.I[t * 3 + 2]; for (let k = 0; k < 3; k++) pos[q * 3 + k] = p.P[a * 3 + k] * u + p.P[b * 3 + k] * v + p.P[c * 3 + k] * w;
    const s = u >= v && u >= w ? a : v >= w ? b : c; let m = 0; for (let k = 1; k < 4; k++) if (p.W[s * 4 + k] > p.W[s * 4 + m]) m = k; joint[q] = p.J[s * 4 + m];
  });
  return { pos, joint };
}
const lab = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, R = f(r), G = f(g), B = f(b), h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = h((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = h(0.2126 * R + 0.7152 * G + 0.0722 * B), z = h((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
/** A handful of typical colours with their share. Lightness counts half: folds and shade are not another garment. */
function typical(list, k = 4) {
  if (!list.length) return [];
  const c = []; for (let i = 0; i < k; i++) c.push(list[Math.floor(((i + 0.5) / k) * list.length)].slice());
  let count = [];
  for (let it = 0; it < 10; it++) { const s = c.map(() => [0, 0, 0, 0]); for (const p of list) { let b = 0, bd = 1e9; c.forEach((q, i) => { const d = dist(p, q); if (d < bd) { bd = d; b = i; } }); s[b][0] += p[0]; s[b][1] += p[1]; s[b][2] += p[2]; s[b][3]++; } count = s.map((q) => q[3]); s.forEach((q, i) => { if (q[3]) for (let j = 0; j < 3; j++) c[i][j] = q[j] / q[3]; }); }
  return c.map((q, i) => ({ q, share: count[i] / list.length })).filter((x) => x.share > 0.06);
}
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 0.55, a[1] - b[1], a[2] - b[2]);
const near = (p, set) => set.reduce((m, x) => Math.min(m, dist(p, x.q)), 1e9);

/**
 * Which garment a texel belongs to: 0 leave alone (skin, shirt under a jacket, tie, belt, badges), 1 upper, 2 lower, 3 shoes.
 * Seeds are certain places (sleeves and back, shins, toes); the rest goes to the garment whose colours it shares.
 */
export function garments(rgb, size, map, skin, jn) {
  const n = size * size, L = new Array(n), out = new Uint8Array(n), up = [], low = [], shoe = [], kind = (j) => (j < 0 ? '' : /Hand|Thumb|Index|Middle|Ring|Little/.test(jn[j]) ? 'hand' : /Shoulder|UpperArm|LowerArm/.test(jn[j]) ? 'arm' : /UpperLeg|LowerLeg/.test(jn[j]) ? 'leg' : /Foot|Toes/.test(jn[j]) ? 'foot' : 'torso');
  for (let i = 0; i < n; i++) {
    if (map.joint[i] < 0) continue;
    L[i] = lab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    if (skin[i] > 0.4) continue;
    const k = kind(map.joint[i]), y = map.pos[i * 3 + 1], z = map.pos[i * 3 + 2];
    if ((k === 'arm' && /UpperArm|Shoulder/.test(jn[map.joint[i]])) || (k === 'torso' && y > 1.05 && y < 1.4 && z < -0.06)) up.push(L[i]);
    else if (k === 'leg' && y > 0.22 && y < 0.62) low.push(L[i]);
    else if (k === 'foot' && y < 0.055) shoe.push(L[i]);
  }
  const pick = (a, m = 6000) => { const s = Math.max(1, Math.floor(a.length / m)); return a.filter((_, i) => i % s === 0); }, U = typical(pick(up)), D = typical(pick(low)), S = typical(pick(shoe), 3);
  const mean = (set) => set.reduce((m, x) => m.map((v, i) => v + x.q[i] * x.share), [0, 0, 0]), same = U.length && D.length ? dist(mean(U), mean(D)) < 9 : false;
  const score = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (map.joint[i] < 0 || skin[i] > 0.4) { score[i * 4] = 1; continue; }
    const k = kind(map.joint[i]), y = map.pos[i * 3 + 1], u = near(L[i], U), d = near(L[i], D), s = near(L[i], S), far = 17;
    if (k === 'arm' || k === 'hand') score[i * 4 + (u < far + 4 ? 1 : 0)] = 1;
    else if (k === 'torso' && y > 1.0) score[i * 4 + (u < far ? 1 : 0)] = 1;
    else if (k === 'foot' && y < 0.075) score[i * 4 + (s < 24 ? 3 : 0)] = 1;
    else if (k === 'foot') score[i * 4 + (d < s ? 2 : 3)] = 1;
    else if (k === 'leg' && y < 0.5) score[i * 4 + (d < far + 6 ? 2 : s < 14 ? 3 : u < 12 ? 1 : 0)] = 1;
    else score[i * 4 + (Math.min(u, d) > far + 3 ? 0 : same ? (y > 0.86 ? 1 : 2) : u < d ? 1 : 2)] = 1;
  }
  // Clean up speckles: each texel follows the majority around it, garment by garment.
  let cur = score;
  for (let r = 0; r < 2; r++) { const nx = new Float32Array(n * 4); for (let c = 0; c < 4; c++) { const tmp = new Float32Array(n), R = 3; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0; for (let k = -R; k <= R; k++) s += cur[(y * size + clamp(x + k, 0, size - 1)) * 4 + c]; tmp[y * size + x] = s; } for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0; for (let k = -R; k <= R; k++) s += tmp[clamp(y + k, 0, size - 1) * size + x]; nx[(y * size + x) * 4 + c] = s; } } const hard = new Float32Array(n * 4); for (let i = 0; i < n; i++) { let b = 0; for (let c = 1; c < 4; c++) if (nx[i * 4 + c] > nx[i * 4 + b]) b = c; hard[i * 4 + b] = 1; } cur = hard; }
  for (let i = 0; i < n; i++) { let b = 0; for (let c = 1; c < 4; c++) if (cur[i * 4 + c] > cur[i * 4 + b]) b = c; out[i] = skin[i] > 0.4 ? 0 : b; }
  const share = [0, 0, 0, 0]; let all = 0; for (let i = 0; i < n; i++) if (map.joint[i] >= 0) { share[out[i]]++; all++; }
  const avg = [1, 2, 3].map((c) => { const s = [0, 0, 0]; let m = 0; for (let i = 0; i < n; i++) if (out[i] === c) { for (let k = 0; k < 3; k++) s[k] += (rgb[i * 3 + k] / 255) ** 2.2; m++; } return m ? s.map((v) => +(v / m).toFixed(4)) : null; });
  return { code: out, share: share.map((s) => +(s / all).toFixed(3)), mean: avg, suit: same };
}

// ---------------------------------------------------------------------------------------------------- camouflage
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - X), v = f(y - Y), w = f(z - Z), l = lerp; return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1; };
const fbm = (x, y, z) => noise(x, y, z) * 0.6 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.14;
export const CAMO = {
  /** US woodland, 1981 to the late 1990s. */
  woodland: { colors: [[139, 132, 98], [77, 91, 54], [77, 59, 42], [32, 33, 29]], cuts: [-0.05, 0.12, 0.3], freq: [[9, 11, 9], [10, 14, 10], [14, 22, 14]], boots: [16, 15, 14] },
  /** Three-colour desert, 1990 and later. */
  desert: { colors: [[196, 176, 140], [170, 146, 110], [146, 116, 88], [186, 172, 138]], cuts: [0.06, 0.2, 0.5], freq: [[5, 9, 5], [6, 13, 6], [12, 20, 12]], boots: null },
  /** Plain olive drab. */
  olive: { colors: [[88, 90, 64], [84, 86, 60], [80, 81, 57], [74, 75, 53]], cuts: [-0.05, 0.12, 0.35], freq: [[4, 5, 4], [5, 7, 5], [9, 12, 9]], boots: [18, 16, 14] },
};
/** Paints a period pattern over cloth, in the space of the standing body so that it runs over seams. Folds and wear of the original stay. */
export function camouflage(rgb, size, map, mapSize, skin, name, cloth = () => true) {
  const c = CAMO[name], f = size / mapSize, lum = [];
  for (let i = 0; i < size * size; i += 5) { const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], l = 0.3 * r + 0.59 * g + 0.11 * b; if (l > 40 && l < 215) lum.push(l); }
  lum.sort((a, b) => a - b); const mid = lum[lum.length >> 1] ?? 120;
  // Folds without the printed pixels of the original: brightness averaged over a hand's breadth of cloth, plus a little of the detail.
  const n = size * size, R = Math.round(size / 110), raw = new Float32Array(n), a = new Float32Array(n), soft = new Float32Array(n); for (let i = 0; i < n; i++) raw[i] = 0.3 * rgb[i * 3] + 0.59 * rgb[i * 3 + 1] + 0.11 * rgb[i * 3 + 2];
  for (let y = 0; y < size; y++) { let t = 0; for (let x = -R; x < size; x++) { if (x + R < size) t += raw[y * size + x + R]; if (x - R - 1 >= 0) t -= raw[y * size + x - R - 1]; if (x >= 0) a[y * size + x] = t / (Math.min(size - 1, x + R) - Math.max(0, x - R) + 1); } }
  for (let x = 0; x < size; x++) { let t = 0; for (let y = -R; y < size; y++) { if (y + R < size) t += a[(y + R) * size + x]; if (y - R - 1 >= 0) t -= a[(y - R - 1) * size + x]; if (y >= 0) soft[y * size + x] = t / (Math.min(size - 1, y + R) - Math.max(0, y - R) + 1); } }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const q = Math.floor(y / f) * mapSize + Math.floor(x / f), i = (y * size + x) * 3; if (map.joint[q] < 0 && !map.any) continue;
    const m = skin ? skin[q] : 0; if (m > 0.55 || !cloth(q)) continue;
    const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2], l = 0.3 * r + 0.59 * g + 0.11 * b, chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma > 70) continue; // flags and coloured badges stay
    const isCloth = smooth(38, 62, l) * (1 - smooth(225, 245, l)), Y = map.pos[q * 3 + 1], P = [map.pos[q * 3], Y, map.pos[q * 3 + 2]];
    let k = 0; c.cuts.forEach((cut, j) => { const h = c.freq[j]; if (fbm(P[0] * h[0] + j * 13.1, P[1] * h[1] + j * 5.3, P[2] * h[2] - j * 7.7) > cut) k = j + 1; });
    const shade = clamp((soft[y * size + x] / mid) ** 0.9 * (l / Math.max(12, soft[y * size + x])) ** (l < 45 ? 0.8 : 0.22), 0.25, 1.4), boot = c.boots && Y < 0.17 ? 1 - smooth(0.12, 0.17, Y) : 0;
    for (let j = 0; j < 3; j++) { let v = c.colors[k][j] * shade; if (boot) v = lerp(v, c.boots[j] * (0.5 + l / 130), boot); rgb[i + j] = clamp(lerp(rgb[i + j], v, Math.max(isCloth, boot) * (1 - m)), 0, 255); }
  }
}

/**
 * Takes prints and makers' names off cloth. Rectangles [x0, y0, x1, y1] on a picture of 1024 points are filled with the cloth to
 * the left and right of them, mirrored to and fro within a band of 38 points; with a fifth entry 'pale' only the pale points go, for lettering on a dark stripe.
 */
export function blank(col, w, h, rects) {
  const src = Buffer.from(col), at = (x, y, k) => src[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 3 + k];
  for (const [a, b, c, d, how] of rects) {
    const s = w / 1024, x0 = Math.round(a * s), y0 = Math.round(b * s), x1 = Math.round(c * s), y1 = Math.round(d * s), B = Math.round(38 * s), fro = (q) => { const r = q % (2 * B); return r < B ? r : 2 * B - 1 - r; }, pale = (x, y) => Math.min(at(x, y, 0), at(x, y, 1), at(x, y, 2)) > 30;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * w + x) * 3;
      if (how === 'pale') { if (!pale(x, y)) continue; const near = []; for (let r = 1; r < 14 && near.length < 9; r++) for (const [i, j] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) if (!pale(x + i, y + j) && at(x + i, y + j, 2) < 60) near.push([x + i, y + j]); if (near.length) for (let k = 0; k < 3; k++) col[o + k] = near.reduce((t, [i, j]) => t + at(i, j, k), 0) / near.length; continue; }
      const u = (x - x0 + 0.5) / (x1 - x0), t = u * u * (3 - 2 * u), v = Math.min(1, Math.min(y - y0, y1 - 1 - y) / (6 * s)); for (let k = 0; k < 3; k++) { const f = at(x0 - 1 - fro(x - x0), y, k) * (1 - t) + at(x1 + fro(x1 - 1 - x), y, k) * t; col[o + k] = at(x, y, k) * (1 - v) + f * v; }
    }
  }
}
