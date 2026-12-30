// Sets a screw and drives it in, bent over it. CMU 62_04: his hand turns as it should; here the driver stands on the screw all the time, and the screw goes down with every turn.
import { real } from './things.mjs'; import { Take, turnAll, handFor, frameOf, handAt, fingers, mixM, V, track, clamp, calm, smooth, Matrix4, Quaternion } from './take.mjs';
export const TOP = 0.80, AT_ = V(0.075, 0, 0.405), OUT = 0.042; // where the screw stands; how far it sticks out at first
export const AT = { turns: [] };
export default function screw() {
  const r = Take.open('screw'), [i, j] = r.seam(5.2, 6.2, 11.2, 12.2), t = r.cut(0, (i + 4) / 30).join(r.cut((j - 4) / 30, 15.3), 8), n = t.n, H = [], tw = [], o = real('screwdriver'), end = t.seconds - 1.25, a0 = 1.45;
  // How far the hand is turned about the forearm, going round where it goes round.
  let was = 0; for (let k = 0; k < n; k++) { t.at(k); const m = t.mat('rightHand'), F = V(-1, 0, 0).transformDirection(m), p = V(0, -1, 0).transformDirection(m); H.push(m); const e1 = V(1, 0, 0).addScaledVector(F, -F.x).normalize(), e2 = V().crossVectors(F, e1); let a = Math.atan2(p.dot(e2), p.dot(e1)); while (a - was > Math.PI) a -= 2 * Math.PI; while (a - was < -Math.PI) a += 2 * Math.PI; was = a; tw.push([a]); }
  const soft = calm(tw, 0.7), mid = soft.slice(Math.round(a0 * 30), Math.round(end * 30)).reduce((s, [a]) => s + a, 0) / (Math.round(end * 30) - Math.round(a0 * 30));
  // It only goes in while he turns to the right; the way back turns nothing.
  let sum = 0; const inn = soft.map(([a], k) => { const d = k ? a - soft[k - 1][0] : 0, s = k / 30; if (s > a0 && s < end && d > 0) sum += d; return sum; }), deep = inn.map((v) => v / sum); AT.deep = deep.map((v) => +v.toFixed(3)); AT.from = a0; AT.to = end;
  const on = track([[0, 0], [0.55, 0], [a0, 1], [end, 1], [end + 0.5, 0], [99, 0]]), L = track([[0, 0], [0.1, 0], [0.6, 1], [3.0, 1], [3.5, 2], [end + 0.3, 2], [end + 0.8, 3], [99, 3]]);
  t.each((k, s) => {
    const w = on(s), y = TOP + OUT * (1 - deep[k]) + 0.003, lift = s < a0 ? (a0 - s) * 0.1 : Math.max(0, s - end) * 0.2, axis = V(-0.05, -1, 0.05).normalize(), phi = clamp(soft[k][0] - mid, -0.75, 0.75) * 0.95, u = V(1, 0, 0.12).applyAxisAngle(axis, phi); // u: the way the knuckles look
    if (w > 0) { const obj = frameOf(axis, u, V(0, 0.0148, 0.111), V(AT_.x, y + lift, AT_.z)); t.put('right', mixM(H[k], handFor(o, 'right', obj), w), V(-0.75, 0.25, -0.15), 0.5 * w); }
    const l = L(s), me = t.mat('leftHand'), nail = handAt('left', V(AT_.x + 0.004, y - 0.016, AT_.z), V(-0.72, -0.5, 0.35), V(-0.3, -0.35, -0.85), 'pinch'), flat = handAt('left', V(AT_.x + 0.19, TOP + 0.012, AT_.z + 0.0), V(-0.5, -0.05, 0.86), V(0, -1, -0.05), 'flat'), e = V(0.75, -0.4, -0.3);
    if (l < 1) { t.put('left', mixM(me, nail, l), e, 0.4 * l); fingers(t, 'left', 'pinch', l); } else if (l < 2) { const v = l - 1, m = mixM(nail, flat, v); m.elements[13] += Math.sin(Math.PI * v) * 0.05; t.put('left', m, e, 0.4); fingers(t, 'left', 'pinch', 1 - v); if (v > 0) fingers(t, 'left', 'palm', v); } else { const v = 3 - l; if (v > 0) { t.put('left', mixM(me, flat, v), e, 0.4 * v); fingers(t, 'left', 'palm', v); } } });
  return turnAll(t, -10.5); // the screw is straight before him now: he need not turn for it
}
void Matrix4; void Quaternion;
