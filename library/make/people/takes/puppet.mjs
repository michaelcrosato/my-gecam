// A whole body moved by keys, for what nobody has recorded: hips on their way through the air, feet and hands at places of the room or of the body. Speeds go on through the keys, nothing stops at them.
import { J, V, Quaternion, Matrix4, handAt, fingers, clamp, smooth } from './take.mjs';
/** Values at single seconds and a smooth way through them that never overshoots (monotone cubic). `keys`: [[t, v]...], v a number or an array. */
export function flow(keys) {
  const T = keys.map((k) => k[0]), Y = keys.map((k) => [k[1]].flat()), n = T.length, w = Y[0].length, M = []; for (let i = 0; i < n; i++) { const m = []; for (let k = 0; k < w; k++) { if (i === 0 || i === n - 1) { m.push(0); continue; } const a = (Y[i][k] - Y[i - 1][k]) / (T[i] - T[i - 1]), b = (Y[i + 1][k] - Y[i][k]) / (T[i + 1] - T[i]); m.push(a * b <= 0 ? 0 : (3 * (T[i + 1] - T[i - 1])) / ((2 * T[i + 1] - T[i] - T[i - 1]) / a + (T[i + 1] + T[i] - 2 * T[i - 1]) / b)); } M.push(m); }
  const one = !Array.isArray(keys[0][1]); return (t) => { let i = 0; while (i < n - 2 && T[i + 1] <= t) i++; const h = T[i + 1] - T[i], u = clamp((t - T[i]) / h, 0, 1), r = Y[i].map((y, k) => { const z = Y[i + 1][k]; return y * (1 + 2 * u) * (1 - u) ** 2 + h * M[i][k] * u * (1 - u) ** 2 + z * u * u * (3 - 2 * u) + h * M[i + 1][k] * u * u * (u - 1); }); return one ? r[0] : r; };
}
const RAD = Math.PI / 180, euler = (yaw, pitch, roll) => new Quaternion().setFromAxisAngle(V(0, 1, 0), yaw * RAD).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), -roll * RAD)).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), pitch * RAD));
/**
 * `still`: a take whose picture 0 is somebody who stands upright; `K`:
 *   hips: [[t, [left, up, ahead]]], turn: [[t, [yaw to his left, pitch forward, roll to his left]]], trunk: [[t, [forward, left, turned left]]], head: [[t, [down, turned left, tilted left]]]
 *   feet.left/right: [[t, [left, up, ahead], [yaw, pitch: toes down], own?]]: where the ankle is; own 1: seen from his hips and turning with them, 0: in the room (any mixture in between)
 *   knees.left/right: [[t, [left, up, ahead]]]: which way that knee points, seen from the hips
 *   hands.left/right: [[t, [left, up, ahead], fingers [..], palm [..], own?]] in the same way (own: seen from the middle of the shoulders, turning with the chest); null for the arm as it hangs
 *   elbows.left/right: [[t, [left, up, ahead]]]: where that elbow goes, seen from the shoulder, turning with the chest
 *   shape: how the fingers close
 */
export function puppet(still, seconds, K, fps = 30) {
  const n = Math.round(seconds * fps) + 1, t = still.clock(Array.from({ length: n }, () => 0)), F = (k, x) => (k ? flow(k) : () => x), hips = flow(K.hips), turn = F(K.turn, [0, 0, 0]), trunk = F(K.trunk, [0, 0, 0]), head = F(K.head, [0, 0, 0]), { sk } = t, SIDES = ['left', 'right'], rest = {}; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) t.c.root[i * 3 + k] = 0;
  /** Hips, trunk and head at a second: what feet and hands may be seen from. */
  const body = (s) => {
    const H = V(...hips(s)), Q = euler(...turn(s)), q = Q.clone().multiply(new Quaternion(sk.Q[J.hips * 4], sk.Q[J.hips * 4 + 1], sk.Q[J.hips * 4 + 2], sk.Q[J.hips * 4 + 3])); for (const x of SIDES) { const f = J[x + 'Foot'] * 4; rest[x] = new Quaternion(sk.Q[f], sk.Q[f + 1], sk.Q[f + 2], sk.Q[f + 3]); } sk.hips[0] = H.x; sk.hips[1] = H.y; sk.hips[2] = H.z; sk.setQ(J.hips, [q.x, q.y, q.z, q.w]); sk.solve();
    const [f, l, y] = trunk(s), I = Q.clone().invert(); for (const [j, a, b, c] of [[J.spine, 0.4, 0.45, 0.35], [J.chest, 0.35, 0.35, 0.35], [J.upperChest, 0.25, 0.2, 0.3]]) { const r = Q.clone().multiply(euler(y * c, f * a, l * b)).multiply(I); sk.turn(j, [r.x, r.y, r.z, r.w]); } sk.solve();
    const [d, w, tilt] = head(s), C = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(t.mat('upperChest'))), r = C.clone().multiply(euler(w / 2, d / 2, tilt / 2)).multiply(C.clone().invert()); for (const j of [J.neck, J.head]) sk.turn(j, [r.x, r.y, r.z, r.w]); sk.solve(); return { H, Q, C, M: t.joint('leftUpperArm').add(t.joint('rightUpperArm')).multiplyScalar(0.5) };
  };
  /** The way of a hand or a foot, reckoned in the room and seen from the body; which of the two counts goes over from one to the other between two keys. */
  const way = (keys, seen, look) => {
    const all = keys.map((k) => { t.at(0); const b = body(k[0]), { at, turn: T } = seen(b), own = k[3] ?? 0, p = V(...k[1]), q = look(k), IT = T.clone().invert(); return { t: k[0], own, room: own ? p.clone().applyQuaternion(T).add(at) : p, seen: own ? p : p.clone().sub(at).applyQuaternion(IT), qr: own ? T.clone().multiply(q) : q, qs: own ? q : IT.clone().multiply(q) }; }), A = flow(all.map((k) => [k.t, k.room.toArray()])), B = flow(all.map((k) => [k.t, k.seen.toArray()])), W = flow(all.map((k) => [k.t, k.own]));
    return (s, b) => { const { at, turn: T } = seen(b), k = clamp(W(s), 0, 1); let i = 0; while (i < all.length - 2 && all[i + 1].t <= s) i++; const u = smooth((s - all[i].t) / (all[i + 1].t - all[i].t)); return { p: V(...A(s)).lerp(V(...B(s)).applyQuaternion(T).add(at), k), q: all[i].qr.clone().slerp(all[i + 1].qr, u).slerp(T.clone().multiply(all[i].qs.clone().slerp(all[i + 1].qs, u)), k) }; };
  };
  const hip = (b) => ({ at: b.H, turn: b.Q }), chest = (b) => ({ at: b.M, turn: b.C }), feet = {}, hands = {}, knees = {}, elbows = {}; for (const x of SIDES) { const g = x === 'left' ? 1 : -1; feet[x] = way(K.feet[x], hip, (k) => euler(k[2]?.[0] ?? 0, k[2]?.[1] ?? 0, 0)); knees[x] = F(K.knees?.[x], [0.15 * g, 0, 1]); elbows[x] = F(K.elbows?.[x], [0.6 * g, -0.6, -0.4]); hands[x] = K.hands?.[x] ? way(K.hands[x].map((k) => [k[0], k[1], [k[2], k[3]], k[4]]), chest, (k) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(handAt(x, V(), V(...k[2][0]), V(...k[2][1]), 'open')))) : null; }
  return t.each((i, s) => {
    const b = body(s); for (const x of SIDES) { const { p, q } = feet[x](s, b), o = q.multiply(rest[x]), A = J[x + 'UpperLeg'], B = J[x + 'LowerLeg'], Ft = J[x + 'Foot'], k = V(...knees[x](s)).applyQuaternion(b.Q); sk.setQ(Ft, [o.x, o.y, o.z, o.w]); sk.reach(A, B, Ft, p.x, p.y, p.z, sk.P[A * 3] + k.x, sk.P[A * 3 + 1] + k.y, sk.P[A * 3 + 2] + k.z, 1); } sk.solve();
    for (const x of SIDES) { if (!hands[x]) continue; const { p, q } = hands[x](s, b), [a, o] = [0.085, 0.03], m = new Matrix4().makeRotationFromQuaternion(q), g = x === 'left' ? 1 : -1, w = V(a * g, -o, 0).applyMatrix4(m); t.put(x, m.setPosition(p.x - w.x, p.y - w.y, p.z - w.z), V(...elbows[x](s)).applyQuaternion(b.C), 0.5); fingers(t, x, K.shape ?? 'open', 1); }
  });
}
