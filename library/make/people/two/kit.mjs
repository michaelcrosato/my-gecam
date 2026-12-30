// A workbench for recordings that lie on our skeleton already (raw clips): cut, place in one room, join, slow down, mirror, bend trunk and head, bring hands and feet to places, close loops, and write them again as raw clips.
// Everything is done on takes: rows of pictures { L: turns of every joint within its parent (hips: within the room), hip: place of the hips in the room }, 30 a second. Work folder: the one rebuild.sh fills
import fs from 'node:fs'; import path from 'node:path';
export const PEOPLE = path.resolve(import.meta.dirname, '..'); // run in the work folder that rebuild.sh fills
export const R = await import(`${PEOPLE}/lib/retarget.mjs`), { readRaw, writeRaw, qang } = await import(`${PEOPLE}/lib/rawclip.mjs`), { mateOf } = await import(`${PEOPLE}/mates.mjs`);
const { qmul, qinv, qrot, qnorm, qexp, qlog, sub, add, mul, len, nrm, cross, dot, yawQ, ID } = R; export const FPS = 30, SK = { m: R.skeleton('tmp/raw/Police_Male_03.json'), f: R.skeleton('tmp/raw/Female_Adult_08.json') };
export { qmul, qinv, qrot, qnorm, qexp, qlog, sub, add, mul, len, nrm, cross, dot, yawQ, ID }; export const RAD = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, ease = (x) => { x = clamp(x); return x * x * x * (10 + x * (6 * x - 15)); };
export const mixQ = (a, b, u) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qnorm(a.map((v, i) => v * (1 - u) + b[i] * s * u)); }, mixV = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), yawOf = (q) => { const f = qrot(q, [0, 0, 1]); return Math.atan2(f[0], f[2]); }, about = (axis, deg) => { const h = (deg * RAD) / 2, a = nrm(axis), s = Math.sin(h); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)]; };
/** 0 outside, 1 inside, soft at both ends: seconds t0..t1 with so long a rise and fall. */
export const window_ = (t, t0, t1, rise = 0.35, fall = rise) => ease((t - t0 + rise) / rise) * (1 - ease((t - t1) / fall));
/** A row of [second, value ...]: what holds at t, soft from one to the next. */
export const row = (rows, t) => { let i = -1; while (i < rows.length - 1 && rows[i + 1][0] <= t) i++; const a = rows[Math.max(0, i)], b = rows[Math.min(rows.length - 1, i + 1)]; if (i < 0) return a.slice(1); const u = b[0] > a[0] ? ease((t - a[0]) / (b[0] - a[0])) : 0; return a.slice(1).map((v, k) => v + (b[k + 1] - v) * u); };

export class Take {
  constructor(o) { Object.assign(this, o); this.S = SK[this.sex]; }
  /** `at`: [x, z, degrees] where its zero lies in the room. */
  static read(file, at = [0, 0, 0]) {
    const c = readRaw(file), B = c.bones.length, fr = [], w = at[2] * RAD; for (let i = 0; i < c.n; i++) { const L = {}; c.bones.forEach((b, j) => { L[b] = Array.from(c.rot.subarray((i * B + j) * 4, (i * B + j) * 4 + 4)); }); const y = c.root[i * 3 + 2], h = qrot(yawQ(y), [c.hips[i * 3], c.hips[i * 3 + 1], c.hips[i * 3 + 2]]), p = qrot(yawQ(w), [c.root[i * 3] + h[0], h[1], c.root[i * 3 + 1] + h[2]]); L.hips = qmul(yawQ(y + w), L.hips); fr.push({ L, hip: [p[0] + at[0], p[1], p[2] + at[1]] }); }
    return new Take({ sex: c.sex === 'f' ? 'f' : 'm', fr, meta: { source: c.source, credit: c.credit, bones: c.bones, info: c.info ?? {}, take: c.take, hipHeight: c.hipHeight } });
  }
  /** Two people of one recording in one room, the first at its zero. */
  static pair(a, b, touch) { const m = mateOf(readRaw(a), readRaw(b), touch); return [Take.read(a), Take.read(b, m)]; }
  get n() { return this.fr.length; } get seconds() { return (this.n - 1) / FPS; }
  clone() { return new Take({ ...this, fr: this.fr.map((f) => ({ L: { ...f.L }, hip: f.hip.slice() })) }); }
  /** The picture at a second, also between two. */
  at(t) { const f = clamp(t * FPS, 0, this.n - 1), i = Math.floor(f), u = f - i, a = this.fr[i], b = this.fr[Math.min(this.n - 1, i + 1)]; if (u < 1e-6) return { L: { ...a.L }, hip: a.hip.slice() }; const L = {}; for (const k in a.L) L[k] = mixQ(a.L[k], b.L[k], u); return { L, hip: mixV(a.hip, b.hip, u) }; }
  slice(from, to = this.seconds) { const n = Math.round((to - from) * FPS) + 1; return new Take({ ...this, fr: Array.from({ length: n }, (_, i) => this.at(from + i / FPS)) }); }
  /** Another clock: `map(t)` says which second of this one is shown at t. */
  warp(seconds, map) { return new Take({ ...this, fr: Array.from({ length: Math.round(seconds * FPS) + 1 }, (_, i) => this.at(map(i / FPS))) }); }
  faster(k) { return this.warp(this.seconds / k, (t) => t * k); }
  /** Moves all of it: turned by so many degrees about [x, z], then shifted. */
  move(dx, dz, turn = 0, cx = 0, cz = 0) { const q = yawQ(turn * RAD); for (const f of this.fr) { const p = qrot(q, [f.hip[0] - cx, 0, f.hip[2] - cz]); f.hip = [p[0] + cx + dx, f.hip[1], p[2] + cz + dz]; f.L.hips = qmul(q, f.L.hips); } return this; }
  fk(i) { const f = this.fr[i]; return R.fk(this.S, f.L, f.hip); }
  each(fn) { this.fr.forEach((f, i) => fn(f, i / FPS, i)); return this; }
  /** Turns joints by the hand of the room: `turns`: { spine: [axis, degrees] | quaternion in the room }. Shares: how it is spread over the trunk. */
  turnIn(i, bone, q) { const f = this.fr[i], w = this.fk(i).W, p = this.S.by[bone].parent; f.L[bone] = p ? qnorm(qmul(qinv(w[p]), qmul(q, w[bone]))) : qnorm(qmul(q, f.L[bone])); }
  /** Bends trunk and head: rows of [second, forward, to the left, turned left] in degrees, in his own directions (those of the hips), spread over the spine; head: [second, down, turned left, tilted left]. */
  bend(trunk, head) {
    this.each((f, t, i) => { const y = yawOf(f.L.hips), ax = (v) => qrot(yawQ(y), v), side = ax([1, 0, 0]), front = ax([0, 0, 1]); if (trunk) { const [a, b, c] = row(trunk, t); for (const [j, s] of [['spine', 0.35], ['chest', 0.35], ['upperChest', 0.3]]) this.turnIn(i, j, qmul(qmul(about([0, 1, 0], (c ?? 0) * s), about(side, (a ?? 0) * s)), about(front, -(b ?? 0) * s))); }
      if (head) { const [a, b, c] = row(head, t); for (const [j, s] of [['neck', 0.4], ['head', 0.6]]) this.turnIn(i, j, qmul(qmul(about([0, 1, 0], (b ?? 0) * s), about(side, (a ?? 0) * s)), about(front, -(c ?? 0) * s))); } }); return this;
  }
  /** Brings the end of a limb to a place in the room: `to(t, i)` -> { at: [x,y,z], turn?: world turn of hand or foot, pole?: direction the elbow or knee goes, w: 0..1 }. limb: 'leftArm' 'rightArm' 'leftLeg' 'rightLeg'. */
  reach(limb, to) {
    const s = limb.startsWith('left') ? 'left' : 'right', leg = limb.endsWith('Leg'), [A, B, C] = leg ? [s + 'UpperLeg', s + 'LowerLeg', s + 'Foot'] : [s + 'UpperArm', s + 'LowerArm', s + 'Hand']; let most = 0;
    this.each((f, t, i) => { const g = to(t, i); if (!g || g.w < 1e-3) return; const k = this.fk(i), a = k.P[A], b = k.P[B], c = k.P[C], w = g.w, end = g.turn ? mixQ(k.W[C], g.turn, w) : k.W[C], p = mixV(c, g.at, w); most = Math.max(most, this.limb(i, k, A, B, C, p, end, g.pole, w)); void a; void b; }); return most;
  }
  limb(i, k, A, B, C, p, end, pole, w = 1) {
    const f = this.fr[i], S = this.S, a = k.P[A], b = k.P[B], c = k.P[C], l1 = len(sub(b, a)), l2 = len(sub(c, b)), v = sub(p, a), far = len(v), d = clamp(far, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998), dir = mul(v, 1 / (far || 1)), kn = sub(b, a), bend0 = sub(kn, mul(dir, dot(kn, dir))), leg = /Leg/.test(A), hinge = qrot(k.W[A], leg ? [0, 0, 1] : [0, 0, 1]), h2 = sub(hinge, mul(dir, dot(hinge, dir))); let side = bend0; if (leg && len(h2) > 1e-4) { const w = smooth((len(bend0) - 0.008) / 0.05), b = nrm(bend0), h = nrm(h2); side = len(bend0) > 1e-4 && dot(b, h) > -0.6 ? add(mul(b, w), mul(h, 1 - w)) : w > 0.7 ? b : h; } /* the straighter a leg, the more its hinge says where the knee goes, and nothing switches from one to the other */ side = nrm(len(side) > 1e-4 ? side : h2); if (leg && this.was_) { const o = this.was_[A], q = o && sub(o, mul(dir, dot(o, dir))); if (q && len(q) > 0.3 && dot(nrm(q), side) < 0.5 && len(bend0) < 0.07) side = nrm(q); this.was_[A] = side; } /* a knee does not go from one side to the other between two pictures */
    if (pole) { const q = sub(pole, mul(dir, dot(pole, dir))); if (len(q) > 1e-3) side = nrm(add(mul(side, 1 - w * (pole.w ?? 1)), mul(nrm(q), w * (pole.w ?? 1)))); }
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), K = add(mul(dir, x), mul(side, Math.sqrt(Math.max(0, l1 * l1 - x * x)))), E = mul(dir, d), qa = qmul(R.swing(kn, K), k.W[A]), low = qrot(k.W[B], S.by[C].off), qb = qmul(R.swing(low, sub(E, K)), k.W[B]), up = k.W[S.by[A].parent];
    f.L[A] = qnorm(qmul(qinv(up), qa)); f.L[B] = qnorm(qmul(qinv(qa), qb)); f.L[C] = qnorm(qmul(qinv(qb), end)); return far - d;
  }
  /** Fingers from another take's picture, or curled: { all: [near, middle, far], Index: [...] } degrees. */
  fingers(side, deg, w = () => 1) { const k = side === 'left' ? -1 : 1; this.each((f, t) => { const u = w(t); if (u <= 0) return; for (const g of ['Index', 'Middle', 'Ring', 'Little']) ['Proximal', 'Intermediate', 'Distal'].forEach((x, j) => { const n = side + g + x; f.L[n] = mixQ(f.L[n] ?? ID, qexp([0, 0, k * (deg[g]?.[j] ?? deg.all[j]) * RAD]), u); }); if (deg.thumb !== undefined) { const n = side + 'ThumbMetacarpal'; f.L[n] = mixQ(f.L[n] ?? ID, qexp([0, -k * deg.thumb * -1, 0]), u); } }); return this; }
  /** Left for right. */
  mirror() { const M = (n) => (n.startsWith('left') ? 'right' + n.slice(4) : n.startsWith('right') ? 'left' + n.slice(5) : n); for (const f of this.fr) { const L = {}; for (const k in f.L) { const q = f.L[k]; L[M(k)] = [q[0], -q[1], -q[2], q[3]]; } f.L = L; f.hip = [-f.hip[0], f.hip[1], f.hip[2]]; } return this; }
  /** Goes on in another take: the end of this one goes over into the beginning of that one within so many seconds. `keep`: that one lies in the same room already; else it is laid so that he goes on from where he is. */
  then(b, seconds = 0.4, keep = false) {
    const m = Math.max(1, Math.round(seconds * FPS)), e = this.fr[this.n - 1 - m]; b = b.clone(); if (!keep) { const y0 = yawOf(e.L.hips), y1 = yawOf(b.fr[0].L.hips); b.move(0, 0, (y0 - y1) / RAD, b.fr[0].hip[0], b.fr[0].hip[2]); b.move(e.hip[0] - b.fr[0].hip[0], e.hip[2] - b.fr[0].hip[2]); }
    const fr = this.fr.slice(0, this.n - m); for (let i = 0; i < b.n; i++) { if (i < m) { const u = smooth((i + 1) / (m + 1)), x = this.fr[this.n - m + i], L = {}; for (const k in x.L) L[k] = mixQ(x.L[k], b.fr[i].L[k] ?? x.L[k], u); fr.push({ L, hip: mixV(x.hip, b.fr[i].hip, u) }); } else fr.push(b.fr[i]); } return new Take({ ...this, fr });
  }
  /** Over another take, only for some joints: `w(t)`. The hips stay. */
  over(b, joints, w = () => 1, shift = 0) { this.each((f, t) => { const u = w(t); if (u <= 0) return; const x = b.at(clamp(t + shift, 0, b.seconds)); for (const k in f.L) if (joints.test(k) && x.L[k]) f.L[k] = mixQ(f.L[k], x.L[k], u); }); return this; }
  /** Takes the trembling out: joints by name, half width in pictures. */
  calm(joints, s = 2, hips = 0) { const n = this.n, src = this.fr.map((f) => ({ L: f.L, hip: f.hip })), g = (d, s_) => Math.exp((-d * d) / (2 * s_ * s_)), out = src.map((f, i) => { const L = { ...f.L }; for (const k in L) if (joints.test(k)) { const r = [0, 0, 0, 0]; for (let j = Math.max(0, i - 3 * s); j <= Math.min(n - 1, i + 3 * s); j++) { const q = src[j].L[k], w = g(j - i, s) * (q[0] * L[k][0] + q[1] * L[k][1] + q[2] * L[k][2] + q[3] * L[k][3] < 0 ? -1 : 1); for (let c = 0; c < 4; c++) r[c] += q[c] * w; } L[k] = qnorm(r); } let hip = f.hip; if (hips) { hip = [0, 0, 0]; let W = 0; for (let j = Math.max(0, i - 3 * hips); j <= Math.min(n - 1, i + 3 * hips); j++) { const w = g(j - i, hips); W += w; for (let c = 0; c < 3; c++) hip[c] += src[j].hip[c] * w; } hip = hip.map((v) => v / W); } return { L, hip }; }); this.fr = out; return this; }
  /**
   * Knees are hinges: turns thigh and shin about their own length until the hinge lies across the bend. Nothing moves, but nothing flips any more either, and cloth lies right.
   */
  hinge() {
    for (const s of ['left', 'right']) { const A = s + 'UpperLeg', B = s + 'LowerLeg', C = s + 'Foot', want = [], sure = []; for (let i = 0; i < this.n; i++) { const k = this.fk(i), u = nrm(sub(k.P[B], k.P[A])), v = nrm(sub(k.P[C], k.P[B])), n = cross(u, v), bent = Math.asin(clamp(len(n), 0, 1)) / RAD, x = qrot(k.W[A], [1, 0, 0]), nn = nrm(n), px = sub(x, mul(u, dot(x, u))), a = Math.atan2(dot(cross(nrm(px), nn), u), dot(nrm(px), nn)); want.push(a); sure.push(smooth((bent - 6) / 24) * (Math.abs(a) < 1.75 ? 1 : 0.02)); }
      const W = 12, phi = want.map((_, i) => { let v = 0, w = 0.05; for (let j = Math.max(0, i - 3 * W); j <= Math.min(this.n - 1, i + 3 * W); j++) { const g = Math.exp(-((j - i) ** 2) / (2 * W * W)) * sure[j]; v += want[j] * g; w += g; } return v / w; });
      for (let i = 0; i < this.n; i++) { const k = this.fk(i), f = this.fr[i], u = nrm(sub(k.P[B], k.P[A])), v = nrm(sub(k.P[C], k.P[B])), qa = qmul(about(u, phi[i] / RAD), k.W[A]), qb0 = qmul(R.swing(qrot(qa, this.S.by[C].off), sub(k.P[C], k.P[B])), qa), up = k.W[this.S.by[A].parent]; void v; f.L[A] = qnorm(qmul(qinv(up), qa)); f.L[B] = qnorm(qmul(qinv(qa), qb0)); f.L[C] = qnorm(qmul(qinv(qb0), k.W[C])); } }
    return this;
  }
  /** Where a joint, or a place fixed to it, is in the room at every picture. */
  way(bone, off = [0, 0, 0]) { return this.fr.map((_, i) => { const k = this.fk(i); return add(k.P[bone], qrot(k.W[bone], off)); }); }
  /** When heels and balls of the feet stand (as contacts.mjs has it, a little more careful) -> spans of pictures. */
  stands(side, slow = 0.3) { const S = this.S, ball = S.by[side + 'Toes'].off, H = this.way(side + 'Foot', [0, -0.1, -0.055]), B = this.way(side + 'Foot', ball), on = H.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 1), v = (L) => (Math.hypot(L[b][0] - L[a][0], L[b][2] - L[a][2]) * FPS) / (b - a); return Math.min(H[i][1] < 0.06 ? v(H) : 9, B[i][1] < 0.05 ? v(B) : 9) < slow; }), r = []; for (let i = 1; i < this.n - 1; i++) if (!on[i] && on[i - 1] && on[i + 1]) on[i] = true; for (let i = 0; i < this.n; i++) if (on[i]) { let e = i; while (e + 1 < this.n && on[e + 1]) e++; if (e - i >= 2) r.push([i, e]); i = e; } return r; }
  /** Feet stay where they stand: pins each foot for as long as it stands, and carries what is missing over softly while it is in the air. */
  plant(slow) {
    this.was_ = {};
    for (const s of ['left', 'right']) { const spans = this.stands(s, slow), F = this.way(s + 'Foot'), n = this.n, D = Array.from({ length: n }, () => [0, 0, 0]); if (!spans.length) continue; for (const [a, b] of spans) { let x = 0, z = 0; for (let i = a; i <= b; i++) { x += F[i][0]; z += F[i][2]; } x /= b - a + 1; z /= b - a + 1; for (let i = a; i <= b; i++) D[i] = [x - F[i][0], 0, z - F[i][2]]; }
      for (let j = 0; j + 1 < spans.length; j++) { const a = spans[j][1], b = spans[j + 1][0]; for (let i = a + 1; i < b; i++) D[i] = mixV(D[a], D[b], smooth((i - a) / (b - a))); } for (let i = 0; i < spans[0][0]; i++) D[i] = D[spans[0][0]]; for (let i = spans.at(-1)[1] + 1; i < n; i++) D[i] = D[spans.at(-1)[1]]; for (let i = 0; i < n; i++) { const k = this.fk(i); this.limb(i, k, s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', add(F[i], D[i]), k.W[s + 'Foot']); } }
    this.was_ = null; return this;
  }
  /** Raw clip. `root`: 'path' (his way over the ground lies apart, as everything here has it) | 'none' | 'linear'. o: { loop, info, source, credit }. */
  write(name, o = {}, dir = 'tmp/new') {
    const { fr, n } = this, bones = this.meta.bones, loop = !!o.loop, rootKind = o.root ?? 'path', yaw = this.yaws?.slice() ?? fr.map((f) => yawOf(f.L.hips)); for (let i = 1; i < n; i++) { while (yaw[i] - yaw[i - 1] > Math.PI) yaw[i] -= 2 * Math.PI; while (yaw[i] - yaw[i - 1] < -Math.PI) yaw[i] += 2 * Math.PI; } const e = sub(fr[n - 1].hip, fr[0].hip), h0 = rootKind === 'linear' && Math.hypot(e[0], e[2]) > 0.3 ? Math.atan2(e[0], e[2]) : o.face !== undefined ? o.face * RAD : yaw[0], o0 = fr[0].hip.slice();
    const sm = (get, s) => fr.map((_, i) => { let v = 0, W = 0; for (let j = i - 3 * s; j <= i + 3 * s; j++) { if (!loop && (j < 0 || j >= n)) continue; const g = Math.exp(-((j - i) ** 2) / (2 * s * s)), q = loop ? ((j % (n - 1)) + (n - 1)) % (n - 1) : j, turns = loop ? Math.floor(j / (n - 1)) * (get(n - 1) - get(0)) : 0; v += (get(q) + turns) * g; W += g; } return v / W; }), un = yawQ(-h0), P = fr.map((f) => qrot(un, [f.hip[0] - o0[0], 0, f.hip[2] - o0[2]]));
    const px = rootKind === 'path' ? sm((i) => P[i][0], 8) : null, pz = px && sm((i) => P[i][2], 8), py = px && !o.noyaw ? sm((i) => yaw[i] - h0, 8) : null, rt = fr.map((_, i) => (px ? [px[i] - px[0], pz[i] - pz[0], py ? py[i] - py[0] : 0] : rootKind === 'linear' ? [(P[n - 1][0] * i) / (n - 1), (P[n - 1][2] * i) / (n - 1), 0] : [0, 0, 0])), rot = new Float32Array(n * bones.length * 4), hips = new Float32Array(n * 3), root = new Float32Array(n * 3); let prev = null;
    fr.forEach((f, i) => { const [x, z, y] = rt[i], u = yawQ(-y), h = qrot(u, [P[i][0] - x, f.hip[1], P[i][2] - z]), now = {}; bones.forEach((b, j) => { let q = b === 'hips' ? qmul(u, qmul(un, f.L.hips)) : f.L[b] ?? ID; q = qnorm(q); if (prev) { const w = prev[b]; if (q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + q[3] * w[3] < 0) q = q.map((v) => -v); } now[b] = q; rot.set(q, (i * bones.length + j) * 4); }); prev = now; hips.set(h, i * 3); root.set(rt[i], i * 3); });
    fs.mkdirSync(dir, { recursive: true }); writeRaw(path.join(dir, name), { name, source: o.source ?? this.meta.source, credit: o.credit ?? this.meta.credit, fps: FPS, n, sex: this.sex, bones, face: [], hipHeight: this.S.hip, loop, info: { ...this.meta.info, ...(o.info ?? {}) }, room: { x: o0[0], z: o0[2], yaw: h0, k: 1 }, take: this.meta.take, rot, hips, root }); return name;
  }
  /** Which way he faces, also while he lies: then his feet are ahead of him, as in all recordings of lying. Kept for `write`. */
  faces() {
    let last = 0; this.yaws = this.fr.map((f, i) => { const P = this.fk(i).P, d = sub(P.neck, P.hips), up = d[1] / len(d), w = smooth((up - 0.3) / 0.45), y = yawOf(f.L.hips), l = Math.atan2(d[0], d[2]) + Math.PI, off = Math.atan2(Math.sin(y - l), Math.cos(y - l)); let v = l + off * w; while (i && v - last > Math.PI) v -= 2 * Math.PI; while (i && v - last < -Math.PI) v += 2 * Math.PI; return (last = v); }); return this;
  }
  /** Joints that turn faster than a body does, for a look at the numbers. */
  jumps(limit = 700) { const out = []; for (const b of ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', ...['left', 'right'].flatMap((s) => ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((x) => s + x))]) for (let i = 1; i < this.n; i++) { const v = qang(this.fr[i].L[b], this.fr[i - 1].L[b]) * FPS; if (v > limit) out.push([Math.round(v), b, +(i / FPS).toFixed(2)]); } return out.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x.join(' ')); }
}
