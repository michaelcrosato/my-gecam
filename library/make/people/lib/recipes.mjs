// People the source library does not have, made out of ones it has. `shape` changes the geometry, `paint` the colours.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = lerp; return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w); };
const fbm = (p, f) => noise(p[0] * f, p[1] * f, p[2] * f) * 0.55 + noise(p[0] * f * 2.1 + 5, p[1] * f * 2.1, p[2] * f * 2.1) * 0.3 + noise(p[0] * f * 4.7, p[1] * f * 4.7 + 9, p[2] * f * 4.7) * 0.15;
export const RECIPES = {};

/** Visits every texel of a picture with the place on the standing body it shows. */
function eachTexel({ col, w, h, tm, tz }, fn) { const f = w / tz; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = Math.min(tz - 1, (y / f) | 0) * tz + Math.min(tz - 1, (x / f) | 0), i = (y * w + x) * 3; fn(i, [tm.pos[q * 3], tm.pos[q * 3 + 1], tm.pos[q * 3 + 2]], tm.joint[q], q, 0.3 * col[i] + 0.59 * col[i + 1] + 0.11 * col[i + 2]); } }
const set = (col, i, c, k = 1) => { for (let j = 0; j < 3; j++) col[i + j] = clamp(lerp(col[i + j], c[j], k), 0, 255); };

/**
 * Longer or thicker parts. `long`: share of length per joint name, `thick`: share of girth. Skin weights carry the change, so nothing tears;
 * joints move along, feet stay on the ground.
 */
function remodel(a, NAMES, long, thick) {
  const old = a.joints.map((j) => j.pos.slice()), par = a.joints.map((j) => (j.parent ? NAMES.indexOf(j.parent) : -1)), pos = old.map((p) => p.slice()), pick = (t, n) => { for (const [re, v] of t) if (re.test(n)) return v; return 1; };
  // The direction a bone runs in: towards its main child, or on from its parent.
  const child = NAMES.map((n, i) => { const want = { hips: 'spine', spine: 'chest', chest: 'upperChest', upperChest: 'neck', neck: 'head' }[n]; return want ? NAMES.indexOf(want) : par.findIndex((p, k) => p === i && !/lip|Lip|tongue|Thumb|Index|Ring|Little/.test(NAMES[k])); });
  const axis = NAMES.map((n, i) => { const c = child[i], d = c > 0 ? old[c].map((v, k) => v - old[i][k]) : par[i] >= 0 ? old[i].map((v, k) => v - old[par[i]][k]) : [0, 1, 0], l = Math.hypot(...d) || 1; return d.map((v) => v / l); });
  for (let i = 0; i < NAMES.length; i++) if (par[i] >= 0) { const p = par[i], s = pick(long, NAMES[p]), d = old[i].map((v, k) => v - old[p][k]), along = d[0] * axis[p][0] + d[1] * axis[p][1] + d[2] * axis[p][2]; pos[i] = pos[p].map((v, k) => v + d[k] + axis[p][k] * along * (s - 1)); }
  const low = Math.min(pos[NAMES.indexOf('leftFoot')][1] - old[NAMES.indexOf('leftFoot')][1], pos[NAMES.indexOf('rightFoot')][1] - old[NAMES.indexOf('rightFoot')][1]); for (const p of pos) p[1] -= low;
  let top = 0;
  for (const p of a.prims) for (let i = 0; i < p.nv; i++) {
    const v = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], out = [0, 0, 0];
    for (let k = 0; k < 4; k++) { const w = p.W[i * 4 + k]; if (!w) continue; const j = p.J[i * 4 + k], L = pick(long, NAMES[j]), T = pick(thick, NAMES[j]), d = v.map((x, m) => x - old[j][m]), al = d[0] * axis[j][0] + d[1] * axis[j][1] + d[2] * axis[j][2]; for (let m = 0; m < 3; m++) out[m] += w * (pos[j][m] + axis[j][m] * al * L + (d[m] - axis[j][m] * al) * T); }
    for (let m = 0; m < 3; m++) p.P[i * 3 + m] = out[m]; top = Math.max(top, out[1]);
    for (const t in p.T) { const T = p.T[t]; void T; }
  }
  a.joints.forEach((j, i) => { j.pos = pos[i]; }); a.hip = pos[0][1]; a.height = top;
}
/** Fresh normals after a change of shape, smooth over seams. */
function renormal(p) { const m = new Map(), N = new Float32Array(p.nv * 3), key = (i) => `${Math.round(p.P[i * 3] * 5000)},${Math.round(p.P[i * 3 + 1] * 5000)},${Math.round(p.P[i * 3 + 2] * 5000)}`; for (let t = 0; t < p.I.length; t += 3) { const [a, b, c] = [p.I[t] * 3, p.I[t + 1] * 3, p.I[t + 2] * 3], P = p.P, u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const i of [p.I[t], p.I[t + 1], p.I[t + 2]]) { const k = key(i), s = m.get(k) ?? [0, 0, 0]; s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; m.set(k, s); } } for (let i = 0; i < p.nv; i++) { const s = m.get(key(i)) ?? [0, 1, 0], l = Math.hypot(...s) || 1; N[i * 3] = s[0] / l; N[i * 3 + 1] = s[1] / l; N[i * 3 + 2] = s[2] / l; } p.N = N; }

// ---------------------------------------------------------------------------------------------------- the man in the heavy coat
RECIPES.coat = {
  shape(a, c, NAMES) { a.prims = a.prims.filter((p) => p.kind !== 'hair'); remodel(a, NAMES, [], [[/^(spine|chest|upperChest|hips)$/, 1.13], [/UpperArm|Shoulder/, 1.2], [/LowerArm/, 1.22], [/UpperLeg/, 1.12], [/neck/, 1.12]]); for (const p of a.prims) if (p.kind === 'body') renormal(p); },
  paint({ col, w, h, k, tm, tz, mask, jn }) {
    if (k === 'body') eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => { if (j < 0 || mask[q] > 0.4) return; const n = fbm(p, 60) - 0.5, wear = fbm(p, 7) - 0.5, leg = /Leg|Foot|Toes/.test(jn[j]) && p[1] < 0.42, shoe = p[1] < 0.1, s = clamp(l / 215, 0.25, 1.15), c = shoe ? [24, 21, 19] : leg ? [38, 37, 40] : [46, 42, 38]; set(col, i, c.map((v) => v * s * (1 + n * 0.35 + wear * 0.4))); });
    if (k === 'head') eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => { if (j < 0) return; const cap = p[1] > 1.735 - Math.max(0, p[2]) * 0.05 ? 1 : 0; if (cap) set(col, i, [26, 25, 27].map((v) => v * (0.8 + 0.35 * Math.sin(p[0] * 900) * 0.4 + 0.3 * fbm(p, 90)))); else if (l > 60) for (let m = 0; m < 3; m++) col[i + m] *= 0.86; });
  },
};
// ---------------------------------------------------------------------------------------------------- the racing driver
RECIPES.racing = {
  shape(a, c, NAMES) {
    const head = NAMES.indexOf('head'), e = a.joints[NAMES.indexOf('leftEye')].pos, f = a.joints[NAMES.indexOf('rightEye')].pos, mid = [0, (e[1] + f[1]) / 2 + 0.012, (e[2] + f[2]) / 2 - 0.085], P = [], N = [], U = [], I = [], nu = 40, nv = 28;
    // A full-face helmet: a shell drawn round the head, chin bar forward, open below.
    for (let y = 0; y <= nv; y++) for (let x = 0; x <= nu; x++) { const t = (y / nv) * 2.42, s = (x / nu) * 6.28318, st = Math.sin(t), ct = Math.cos(t), fr = Math.max(0, Math.cos(s)), chin = smooth(1.55, 2.3, t) * fr, rx = 0.128 * (1 + 0.02 * chin), ry = t < 1.57 ? 0.142 : 0.158, rz = 0.152 + 0.03 * chin; P.push(mid[0] + Math.sin(s) * st * rx, mid[1] + ct * ry, mid[2] + Math.cos(s) * st * rz); N.push(Math.sin(s) * st, ct, Math.cos(s) * st); U.push(x / nu, y / nv); }
    for (let y = 0; y < nv; y++) for (let x = 0; x < nu; x++) { const q = y * (nu + 1) + x; I.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2); }
    const n = P.length / 3, S = 512, color = Buffer.alloc(S * S * 4, 255), spec = Buffer.alloc(S * S * 4, 255);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x + 0.5) / S, v = ((y + 0.5) / S) * 2.42, s = Math.min(u, 1 - u) * 6.283, i = (y * S + x) * 4, visor = s < 1.22 && v > 1.2 - 0.05 * s && v < 1.78 - 0.1 * s, rim = !visor && s < 1.3 && v > 1.14 && v < 1.84, stripe = Math.abs(v - 0.62 - 0.2 * Math.cos(s)) < 0.12, low = v > 2.02, g = 0.94 + 0.08 * noise(u * 60, v * 40, 1); const c = visor ? [16, 17, 20] : rim ? [22, 22, 24] : stripe ? [150, 40, 36] : low ? [36, 44, 76] : [214, 212, 204]; for (let k = 0; k < 3; k++) { color[i + k] = clamp(c[k] * g, 0, 255); spec[i + k] = visor ? 118 : 92; } }
    const W = new Float32Array(n * 4), J = new Uint8Array(n * 4).fill(head); for (let i = 0; i < n; i++) W[i * 4] = 1;
    a.prims.push({ material: 'made_helmet', kind: 'gear', images: {}, tex: { color: { w: S, h: S, data: color }, specular: { w: S, h: S, data: spec } }, nv: n, P: new Float32Array(P), N: new Float32Array(N), U: new Float32Array(U), J, W, I: new Uint32Array(I), T: {} });
    remodel(a, NAMES, [], [[/^(spine|chest|upperChest|hips)$/, 1.03], [/UpperArm|LowerArm/, 1.06]]);
  },
  paint({ col, w, h, k, tm, tz, mask, jn }) {
    if (k === 'body') eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => {
      if (j < 0) return; const n = jn[j], glove = /Hand|Thumb|Index|Middle|Ring|Little/.test(n), shoe = p[1] < 0.115, s = glove || mask[q] > 0.4 ? clamp(l / 170, 0.5, 1.1) : clamp(l / 78, 0.35, 1.25), g = 1 + (fbm(p, 50) - 0.5) * 0.12, side = Math.abs(p[0]) > 0.145 && p[1] < 1.0, yoke = p[1] > 1.36 && !/Arm/.test(n), arm = /UpperArm|LowerArm/.test(n) && Math.abs(p[2] + 0.02) < 0.02, belt = Math.abs(p[1] - 1.0) < 0.022 && !/Arm/.test(n);
      const patch = p[2] > 0.05 && p[1] > 1.2 && p[1] < 1.265 && Math.abs(Math.abs(p[0]) - 0.085) < 0.042; const c = glove ? [34, 33, 36] : shoe ? [30, 29, 32] : patch ? [206, 202, 190] : belt ? [58, 58, 66] : yoke || side || arm ? [208, 205, 196] : [128, 44, 42]; set(col, i, c.map((v) => v * s * g)); if (glove) mask[q] = 0; });
    if (k === 'head') eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => { if (j >= 0) { set(col, i, [196, 192, 182].map((v) => v * clamp(l / 150, 0.4, 1.05) * (0.94 + 0.1 * fbm(p, 120)))); mask[q] = 0; } });
  },
};
// ---------------------------------------------------------------------------------------------------- age
/** How far a place on the face is from a line drawn on it, metres. */
const toLine = (x, y, pts) => { let d = 9; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], u = pts[i][0] - a, v = pts[i][1] - b, t = clamp(((x - a) * u + (y - b) * v) / (u * u + v * v || 1)); d = Math.min(d, Math.hypot(x - a - u * t, y - b - v * t)); } return d; };
/** Lines of an old face, measured from the middle between the eyes; one half, the other is its mirror. Points, width, depth. */
const LINES = [
  [[[0.0175, -0.038], [0.0245, -0.05], [0.0315, -0.064], [0.0345, -0.077]], 0.0024, 1], [[[0.0275, -0.085], [0.0295, -0.093], [0.0285, -0.101]], 0.0019, 0.45], // beside the nose, below the mouth
  [[[0.049, 0.004], [0.057, 0.0095], [0.066, 0.0125]], 0.0012, 0.8], [[[0.0505, -0.001], [0.06, -0.0015], [0.069, -0.004]], 0.0012, 0.8], [[[0.0485, -0.0065], [0.056, -0.0125], [0.063, -0.019]], 0.0012, 0.7], // outer corners of the eyes
  [[[0, 0.047], [0.02, 0.0495], [0.04, 0.046], [0.052, 0.041]], 0.0014, 0.8], [[[0, 0.058], [0.022, 0.061], [0.044, 0.057]], 0.0014, 0.8], [[[0, 0.069], [0.02, 0.0715], [0.036, 0.068]], 0.0013, 0.55], [[[0.0055, 0.013], [0.0078, 0.025], [0.0062, 0.034]], 0.0013, 0.8], // forehead, between the brows
  [[[0.016, -0.0125], [0.029, -0.0185], [0.043, -0.0145]], 0.0021, 0.75], [[[0.019, -0.0195], [0.032, -0.0265], [0.046, -0.0215]], 0.0019, 0.45], [[[0.044, -0.052], [0.049, -0.068], [0.046, -0.084]], 0.0024, 0.35], // under the eyes, in the cheeks
];
const greyed = (o, l) => o.hair.map((v) => Math.min(250, v * (0.36 + 0.64 * clamp(l / (o.own ?? 50), 0.2, 1.3)))); // a strand of that lightness, turned grey
/**
 * Grey hair and the lines of age on a face that has neither. `old` in the cast: { hair: [r, g, b], mix: how grey, 0..1, beard: the same for a beard, lines: 0..1, pale: lips }.
 * The strands keep their own light and dark; the lines are in the colour and in the relief.
 */
RECIPES.old = {
  shape(a, c, NAMES) { RECIPES.old.eyes = eyesOf(a, NAMES); },
  paint({ col, nrm, w, h, k, tm, tz, jn, c, mask }) {
    const hairy = new Float32Array(tz * tz), o = c.old, E = RECIPES.old.eyes, ey = (E[0][1] + E[1][1]) / 2, ez = (E[0][2] + E[1][2]) / 2, deep = new Float32Array(tz * tz);
    if (k !== 'head') { eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => { if (j >= 0 && /Hand|Thumb|Index|Middle|Ring|Little/.test(jn[j]) && l > 60) { const s = smooth(0.6, 0.72, fbm(p, 95)) * 0.2 * (o.lines ?? 0.8); for (let m = 0; m < 3; m++) col[i + m] *= 1 - s * [0.7, 1, 1.15][m]; } }); return; }
    for (let q = 0; q < tz * tz; q++) { // how deep the lines are
      if (tm.joint[q] < 0) continue; const x = Math.abs(tm.pos[q * 3]), y = tm.pos[q * 3 + 1] - ey, z = tm.pos[q * 3 + 2] - ez, left = tm.pos[q * 3] > 0 ? 1 : 0; if (z < -0.075 || y > 0.085 || y < -0.2) continue; let d = 0;
      for (const [pts, wide, depth] of LINES) { const r = toLine(x + left * 0.0011, y + left * 0.0008 * Math.sin(x * 260), pts) / wide; if (r < 3) d = Math.max(d, depth * Math.exp(-r * r)); }
      if (y < -0.13 && x < 0.055) for (const at of [-0.146, -0.166, -0.181]) d = Math.max(d, 0.42 * smooth(0.055, 0.025, x) * smooth(0.25, 0.6, fbm([tm.pos[q * 3], at, 0], 45)) * Math.exp(-(((y - at - x * x * 5) / 0.0021) ** 2))); deep[q] = d * (o.lines ?? 0.8);
    }
    const at = (x, y) => { x = clamp(x, 0, tz - 1.001); y = clamp(y, 0, tz - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j; return lerp(lerp(deep[j * tz + i], deep[j * tz + i + 1], u), lerp(deep[(j + 1) * tz + i], deep[(j + 1) * tz + i + 1], u), v); }, f = tz / w;
    let n = 0; eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => {
      const X = n % w, Y = (n / w) | 0; n++; if (j < 0) return; const x = Math.abs(p[0]), up = p[1] - ey, back = ez - p[2], sat = (Math.max(col[i], col[i + 1], col[i + 2]) - Math.min(col[i], col[i + 1], col[i + 2])) / (l + 12), d = at((X + 0.5) * f - 0.5, (Y + 0.5) * f - 0.5);
      // Skin: lines, a little paler and blotchy, tired eyes.
      const skin = smooth(70, 105, l) * smooth(0.12, 0.3, sat), ring = Math.exp(-((Math.hypot(x - 0.031, (up + 0.006) * 1.3) / 0.021) ** 2)) * 0.13 * (o.lines ?? 0.8), blot = (fbm(p, 110) - 0.5) * 0.12 + smooth(0.64, 0.8, fbm([p[0] + 3, p[1], p[2]], 75)) * 0.08;
      for (let m = 0; m < 3; m++) col[i + m] = clamp(lerp(col[i + m], l, 0.16 * skin) * (1 - d * [0.3, 0.38, 0.4][m]) * (1 - skin * (blot * [0.8, 1, 1.1][m] + ring * [0.7, 1, 0.9][m])), 0, 255);
      if (o.pale && up < -0.06 && up > -0.09 && x < 0.03 && col[i] / (col[i + 1] + 1) > 1.32) { const s = o.pale * 0.7; set(col, i, [l * 1.16, l * 0.93, l * 0.82], s); }
      // Hair: on the skull and behind the ears; brows half; a beard where one is.
      const ear = smooth(1.42, 1.62, col[i] / (col[i + 1] + 3)) * smooth(0.066, 0.07, x) * smooth(0.04, 0.03, up), head = Math.max(smooth(0.032, 0.046, up), smooth(0.055, 0.082, back) * smooth(-0.13, -0.09, up), smooth(0.052, 0.064, x) * smooth(-0.045, -0.02, up) * smooth(0.0, 0.02, back)) * smooth(o.light ?? 118, (o.light ?? 118) - 36, l) * (1 - ear) * smooth(o.sat ?? 0.8, (o.sat ?? 0.8) - 0.2, sat), brow = smooth(0.017, 0.012, Math.abs(up - 0.021)) * smooth(0.01, 0.014, x) * smooth(0.066, 0.056, x) * smooth(0.05, 0.03, back) * smooth(112, 84, l) * 0.7, strand = 0.72 + 0.56 * fbm([p[0] * 2.2, p[1] * 0.7, p[2] * 2.2], 130), grey = clamp((o.mix ?? 0.85) * (head + brow) * strand * (1 + 0.25 * smooth(0.05, 0.075, x)));
      if (grey > 0.01) { hairy[q] = Math.max(hairy[q], grey); set(col, i, greyed(o, l), grey); }
      if (o.beard && up < -0.03 && back < 0.1 && sat < 0.42) hairy[q] = Math.max(hairy[q], smooth(0.42, 0.24, sat)), set(col, i, o.hair.map((v) => Math.min(250, v * (0.3 + 0.7 * clamp(l / 105, 0.25, 1.4)))), o.beard * smooth(0.42, 0.24, sat) * smooth(-0.03, -0.042, up));
    });
    for (let q = 0; q < tz * tz; q++) mask[q] *= 1 - Math.min(1, hairy[q] * 1.15); // hair is no skin: it takes no part in the common skin tone
    if (nrm) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const gx = at((x + 1.5) * f - 0.5, (y + 0.5) * f - 0.5) - at((x - 0.5) * f - 0.5, (y + 0.5) * f - 0.5), gy = at((x + 0.5) * f - 0.5, (y + 1.5) * f - 0.5) - at((x + 0.5) * f - 0.5, (y - 0.5) * f - 0.5); if (Math.abs(gx) + Math.abs(gy) < 1e-4) continue; const i = (y * w + x) * 3, k2 = 150; nrm[i] = clamp(nrm[i] + gx * k2, 0, 255); nrm[i + 1] = clamp(nrm[i + 1] - gy * k2, 0, 255); }
  },
  /** The same grey for the strands that stick out. */
  strands(raw, w, h, c) { const o = c.old; for (let i = 0; i < w * h; i++) { const l = raw[i * 4] * 0.3 + raw[i * 4 + 1] * 0.59 + raw[i * 4 + 2] * 0.11, s = (o.mix ?? 0.85) * (0.8 + 0.4 * hash(i % w >> 1, 3, 1)); for (let m = 0; m < 3; m++) raw[i * 4 + m] = clamp(lerp(raw[i * 4 + m], greyed(o, l)[m], clamp(s)), 0, 255); } },
};
// ---------------------------------------------------------------------------------------------------- creatures
const eyesOf = (a, NAMES) => ['leftEye', 'rightEye'].map((n) => a.joints[NAMES.indexOf(n)].pos);
RECIPES.tall = {
  shape(a, c, NAMES) {
    remodel(a, NAMES, [[/UpperArm/, 1.24], [/LowerArm/, 1.42], [/Hand$/, 1.12], [/Index|Middle|Ring|Little|Thumb/, 1.55], [/UpperLeg/, 1.2], [/LowerLeg/, 1.36], [/^neck/, 1.35], [/^(spine|chest)$/, 1.1]], [[/^hips$/, 0.76], [/^spine$/, 0.66], [/^chest$/, 0.72], [/^upperChest$/, 0.8], [/Shoulder/, 0.8], [/UpperArm/, 0.6], [/LowerArm/, 0.62], [/Hand$/, 0.86], [/Index|Middle|Ring|Little|Thumb/, 0.8], [/UpperLeg/, 0.6], [/LowerLeg/, 0.6], [/Foot/, 0.88], [/^neck/, 0.68], [/^head$/, 0.9], [/Cheek|Masseter|Nasolabial/, 0.84]]);
    for (const p of a.prims) renormal(p); RECIPES.tall.eyes = eyesOf(a, NAMES);
  },
  paint({ col, w, h, k, tm, tz, mask, jn }) {
    const E = RECIPES.tall.eyes; eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => {
      if (j < 0) return; const n = fbm(p, 9), fine = fbm(p, 45), vein = smooth(0.035, 0, Math.abs(fbm([p[0], p[1] * 0.45, p[2]], 13) - 0.5)); let s = clamp(l / 165, 0.62, 1.12); if (k === 'body' && p[1] > 0.95 && p[1] < 1.3 && /UpperLeg|hips/.test(jn[j])) s = 0.85;
      let c = [128, 122, 114].map((v) => v * s * (0.84 + 0.26 * n + 0.12 * fine)); c = c.map((v, m) => v * (1 - 0.16 * vein * [1, 0.86, 0.8][m]));
      if (k === 'head') { const hair = l < 95 && p[1] > E[0][1] + 0.03; if (hair) c = [112, 107, 100].map((v) => v * (0.85 + 0.25 * fine)); for (const e of E) { const d = Math.hypot(p[0] - e[0], (p[1] - e[1]) * 1.15, (p[2] - e[2]) * 0.6); const dark = smooth(0.036, 0.012, d) * 0.86; c = c.map((v, m) => lerp(v, [18, 14, 14][m], dark)); } if (p[1] < E[0][1] - 0.05 && p[1] > E[0][1] - 0.085 && p[2] > E[0][2] - 0.02 && Math.abs(p[0]) < 0.036) c = c.map((v) => v * 0.5); }
      const dirt = smooth(0.35, 0.05, p[1]) * 0.5 + (/Hand|Thumb|Index|Middle|Ring|Little/.test(jn[j]) ? 0.55 : 0); c = c.map((v, m) => lerp(v, [52, 44, 38][m] * (0.7 + 0.6 * fine), clamp(dirt))); set(col, i, c); mask[q] = 1; });
  },
};
/** How much of the face is bare skin at a place, measured from the middle between the eyes: sockets, nose, mouth. The fur in the engine (people/fur.ts) leaves out the same. */
const apeFace = (x, up, fwd) => { x = Math.abs(x); const wide = up > -0.012 ? 0.05 : up > -0.045 ? lerp(0.036, 0.05, smooth(-0.045, -0.012, up)) : 0.037; return smooth(wide + 0.007, wide - 0.005, x + 1.1 * Math.max(0, -0.075 - up)) * smooth(0.021, 0.012, up) * smooth(-0.106, -0.094, up) * smooth(-0.02, 0.0, fwd); };
RECIPES.ape = {
  shape(a, c, NAMES) {
    remodel(a, NAMES, [[/UpperArm/, 1.14], [/LowerArm/, 1.2], [/Hand$/, 1.1], [/UpperLeg/, 0.9], [/LowerLeg/, 0.9], [/^neck/, 0.6], [/^(spine|chest)$/, 1.07], [/Shoulder/, 1.2]], [[/^hips$/, 1.4], [/^spine$/, 1.52], [/^chest$/, 1.52], [/^upperChest$/, 1.5], [/Shoulder/, 1.55], [/UpperArm/, 1.75], [/LowerArm/, 1.62], [/Hand$/, 1.32], [/Index|Middle|Ring|Little|Thumb/, 1.3], [/UpperLeg/, 1.46], [/LowerLeg/, 1.5], [/Foot|Toes/, 1.34], [/^neck/, 2], [/^head$/, 1.08]]);
    const E = eyesOf(a, NAMES), ey = E[0][1], ez = E[0][2], ox = a.joints[NAMES.indexOf('leftUpperArm')].pos, bell = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
    for (const p of a.prims) for (let i = 0; i < p.nv; i++) { // the head sits between the shoulders
      let [x, y, z] = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]]; const ax = Math.abs(x); if (y > ox[1] - 0.06 && y < ey - 0.05 && z < 0.06) y += 0.055 * bell(ax, ox[0] * 0.55, ox[0] * 0.33) * smooth(ox[1] - 0.06, ox[1] + 0.01, y); p.P[i * 3 + 1] = y;
      if (p.kind !== 'head') continue; const up = y - ey, fwd = z - ez, front = smooth(-0.03, 0.02, fwd); let u = up, f = fwd, k = 1;
      u += smooth(0.035, 0.12, up) * 0.05 * bell(x, 0, 0.05); k *= 1 - 0.13 * smooth(0.03, 0.12, up); f -= smooth(0.028, 0.1, up) * 0.03 * smooth(-0.09, 0.02, fwd); // a crest over a low brow
      const b = bell(up, 0.023, 0.0115) * smooth(0.068, 0.044, ax) * smooth(-0.012, 0.01, fwd); f += 0.017 * b; u -= 0.004 * b; // a shelf of bone over the eyes
      f -= 0.015 * bell(up, -0.032, 0.019) * smooth(0.03, 0.008, ax) * front; k *= 1 + 0.5 * bell(up, -0.037, 0.012) * smooth(0.036, 0.012, ax) * front; // a flat wide nose
      f += 0.027 * bell(up, -0.074, 0.03) * smooth(0.062, 0.02, ax) * front; k *= 1 + 0.2 * bell(up, -0.073, 0.02) * front + 0.18 * smooth(-0.06, -0.1, up) + 0.07 * bell(up, -0.016, 0.02); f += 0.012 * smooth(-0.08, -0.11, up) * front; // a muzzle, a heavy jaw, broad cheekbones
      p.P[i * 3] = x * k; p.P[i * 3 + 1] = ey + u; p.P[i * 3 + 2] = ez + f;
    }
    for (const p of a.prims) renormal(p); RECIPES.ape.eyes = E;
  },
  paint({ col, w, h, k, tm, tz, mask, jn }) {
    const E = RECIPES.ape.eyes; eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => {
      if (j < 0) return; const n = fbm(p, 7), hairs = fbm([p[0] * 3, p[1] * 0.5, p[2] * 3], 60), palm = /Hand|Thumb|Index|Middle|Ring|Little/.test(jn[j]); let c = [23, 18, 15].map((v) => v * (0.5 + 0.6 * n + 0.8 * (hairs - 0.3))), bare = 0; const up = p[1] - E[0][1], fwd = p[2] - E[0][2];
      if (k === 'head') bare = apeFace(p[0], up, fwd); else if (palm) bare = 0.75; else if (p[1] < 0.07) bare = 0.6;
      if (palm) bare = 0.95; const s = clamp(l / 150, 0.5, 1.1) * (palm ? 0.68 : 1), crease = k === 'head' ? smooth(0.5, 0.62, fbm([p[0] * 1.6, p[1] * 3.4, p[2]], 70)) * 0.4 : 0; c = c.map((v, m) => lerp(v, [43, 36, 33][m] * s * (0.72 + 0.56 * n) * (1 - crease), bare));
      if (k === 'head') { for (const e of E) { const d = Math.hypot(p[0] - e[0], (up + 0.001) * 1.25, (p[2] - e[2]) * 0.5); c = c.map((v) => v * (1 - 0.72 * smooth(0.031, 0.013, d))); } if (up < -0.062 && up > -0.082 && Math.abs(p[0]) < 0.04) c = c.map((v) => v * 1.12); } // sockets in the dark, lips a little lighter
      set(col, i, c); mask[q] = k !== 'head' && bare > 0.4 ? 1 : 0; });
  },
};
