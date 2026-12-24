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
RECIPES.ape = {
  shape(a, c, NAMES) {
    remodel(a, NAMES, [[/UpperArm/, 1.12], [/LowerArm/, 1.18], [/Hand$/, 1.08], [/UpperLeg/, 0.93], [/LowerLeg/, 0.92], [/^neck/, 0.72], [/^(spine|chest)$/, 1.06]], [[/^hips$/, 1.28], [/^spine$/, 1.36], [/^chest$/, 1.4], [/^upperChest$/, 1.4], [/Shoulder/, 1.45], [/UpperArm/, 1.6], [/LowerArm/, 1.55], [/Hand$/, 1.3], [/Index|Middle|Ring|Little|Thumb/, 1.3], [/UpperLeg/, 1.32], [/LowerLeg/, 1.45], [/Foot|Toes/, 1.32], [/^neck/, 1.75], [/^head$/, 1.06]]);
    const E = eyesOf(a, NAMES), head = a.prims.find((p) => p.kind === 'head'); // a crest over a low brow, a heavy jaw
    for (let i = 0; i < head.nv; i++) { const x = head.P[i * 3], y = head.P[i * 3 + 1], z = head.P[i * 3 + 2], up = y - E[0][1], fwd = z - E[0][2]; if (up > 0.02) { head.P[i * 3 + 1] += smooth(0.02, 0.12, up) * 0.05 * smooth(0.09, 0.01, Math.abs(x)); head.P[i * 3 + 2] -= smooth(0.02, 0.1, up) * 0.02; } if (up < -0.02 && fwd > -0.06) head.P[i * 3 + 2] += smooth(-0.02, -0.09, up) * 0.03 * smooth(-0.06, 0.0, fwd); }
    for (const p of a.prims) renormal(p); RECIPES.ape.eyes = E;
  },
  paint({ col, w, h, k, tm, tz, mask, jn }) {
    const E = RECIPES.ape.eyes; eachTexel({ col, w, h, tm, tz }, (i, p, j, q, l) => {
      if (j < 0) return; const n = fbm(p, 7), hairs = fbm([p[0] * 3, p[1] * 0.5, p[2] * 3], 60), palm = /Hand|Thumb|Index|Middle|Ring|Little/.test(jn[j]); let c = [42, 31, 24].map((v) => v * (0.5 + 0.6 * n + 0.65 * (hairs - 0.3))), bare = 0;
      if (k === 'head') { const up = p[1] - E[0][1], fwd = p[2] - E[0][2]; bare = smooth(-0.035, 0.0, fwd) * smooth(0.055, 0.02, up) * smooth(-0.13, -0.1, up) * smooth(0.075, 0.05, Math.abs(p[0])); } else if (palm) bare = 0.75; else if (p[1] < 0.07) bare = 0.6;
      const s = clamp(l / 150, 0.5, 1.1); c = c.map((v, m) => lerp(v, [62, 50, 44][m] * s * (0.8 + 0.4 * n), bare)); if (k === 'head') for (const e of E) { const d = Math.hypot(p[0] - e[0], p[1] - e[1], (p[2] - e[2]) * 0.6); c = c.map((v) => v * (1 - 0.7 * smooth(0.03, 0.012, d))); } set(col, i, c); mask[q] = bare > 0.4 ? 1 : 0; });
  },
};
