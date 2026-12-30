// Two more of those sets, with things in the hands: node <repo>/library/make/people/takes/news.mjs [news|strap]   -> tmp/new/sf_*
import { Take, V, J, fingers, handAt, axisAngle, qmul, Quaternion, Matrix4, clamp, swing } from './take.mjs'; import fs from 'node:fs';
const PIPE = '.' /* the work folder */, want = process.argv.slice(2);
const open = (n) => Take.open(n.includes('/') ? n : fs.existsSync(`${PIPE}/tmp/new/${n}.json`) ? `tmp/new/${n}` : fs.existsSync(`${PIPE}/tmp/rbx/${n}.json`) ? `tmp/rbx/${n}` : n), own = (t) => t.cut(0, t.seconds);
const pace = (t, a, b, s) => { const n = Math.round(s * t.fps); return own(t.clock(Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n))); };
const ALL = {
  // answers the telephone; what he hears stops the clock in him; after a long while he hangs up without looking
  news() {
    const t = open('house_phone_answer'), fps = t.fps, src = []; let s = 0, v = 1; for (let i = 0; ; i++) { const now = i / fps; src.push(s); if (now >= 10.6) break; const w = now < 4.3 ? 1 : 1 - swing((now - 4.3) / 0.3) * 0.94; v = w; s += v / fps; } const a = own(t.clock(src)), b = pace(t, 10.95 - 0.5 * 0.72, 12.47, (12.47 - 10.95 + 0.36) / 0.72);
    const o = a.join(b, 15); console.log('  news', o.seconds.toFixed(2), 'stood still at', src.at(-1).toFixed(2), 'hangs up at', (a.seconds - 15 / fps + (11.9 - 10.95 + 0.36) / 0.72).toFixed(2)); o.save('sf_bad_news', { source: 'cmu', loop: false });
  },
  // stands in a full train, a hand up at a strap, and goes along with every bend and every set of points
  strap() {
    const b0 = open('m_idle_neutral_04'), [i, j, d] = b0.seam(0.5, 3, 12, 15.5), T0 = (j - i) / b0.fps; console.log('  seam', (i / 30).toFixed(2), (j / 30).toFixed(2), 'unlike', d.toFixed(1), 'long', T0.toFixed(2)); const t = b0.cut(i / b0.fps, j / b0.fps), T = t.seconds, w = (k, f = 0) => (s) => Math.sin((2 * Math.PI * k * s) / T + f), A3 = w(3), A5 = w(5, 1.1), A8 = w(8, 2), A11 = w(11, 0.4), A23 = w(23, 1), B2 = w(2, 0.6), B4 = w(4, 2.2), B9 = w(9, 0.3), B19 = w(19, 2);
    const jolt = (s, at, rate = 1.35, soft = 2.6) => { let x = 0; for (const c of [s, s + T]) { const u = c - at; if (u > 0) x += Math.exp(-u * soft) * Math.sin(2 * Math.PI * rate * u) * Math.min(1, u / 0.12); } return x; };
    const X = (s) => 0.046 * A3(s) + 0.018 * A5(s) + 0.013 * A8(s) + 0.006 * A11(s) + 0.0016 * A23(s) + 0.085 * jolt(s, 5.1) - 0.04 * jolt(s, 9.4, 1.6), Z = (s) => 0.015 * B2(s) + 0.016 * B4(s) + 0.007 * B9(s) + 0.0014 * B19(s) - 0.07 * jolt(s, 9.3, 0.95, 2.2), deep = (s) => 0.014 + 0.04 * Math.abs(jolt(s, 5.1)) + 0.04 * Math.abs(jolt(s, 9.3, 0.95, 2.2));
    const Q = (ax, deg) => { const q = [0, 0, 0, 1]; axisAngle(q, ...ax, (deg * Math.PI) / 180); return q; }, mul = (a, b) => { const q = [0, 0, 0, 1]; qmul(q, 0, a, 0, b, 0); return q; }; let grip = null, far = 0;
    t.each((n, s) => {
      const { sk } = t, feet = ['left', 'right'].map((f) => { const k = J[f + 'Foot']; return [f, [sk.P[k * 3], sk.P[k * 3 + 1], sk.P[k * 3 + 2]], [0, 1, 2, 3].map((c) => sk.Q[k * 4 + c])]; }), x = X(s), z = Z(s), late = 0.11, xl = X(s - late), zl = Z(s - late);
      sk.hips[0] += x; sk.hips[1] -= deep(s); sk.hips[2] += z; sk.solve(); const lean = (x / 0.9) * 57.3, leanL = (xl / 0.9) * 57.3, bow = (z / 0.9) * 57.3, bowL = (zl / 0.9) * 57.3;
      // the hips tilt half as much as the legs, the trunk comes after them, the head stays where the eyes want it
      sk.turn(J.hips, mul(Q([0, 0, 1], -lean * 0.45), Q([1, 0, 0], bow * 0.4))); for (const [f, p, q] of feet) { sk.reach(J[f + 'UpperLeg'], J[f + 'LowerLeg'], J[f + 'Foot'], ...p); sk.setQ(J[f + 'Foot'], q); sk.below(J[f + 'Foot']); }
      sk.turn(J.spine, mul(Q([0, 0, 1], -leanL * 0.4), Q([1, 0, 0], bowL * 0.5))); sk.turn(J.chest, mul(Q([0, 0, 1], -leanL * 0.35), Q([1, 0, 0], bowL * 0.3))); sk.turn(J.neck, mul(Q([0, 0, 1], leanL * 0.5 + lean * 0.2), Q([1, 0, 0], -bowL * 0.5))); sk.turn(J.head, mul(Q([0, 0, 1], leanL * 0.3 + lean * 0.1), Q([1, 0, 0], -bowL * 0.4)));
      sk.turn(J.leftUpperArm, mul(Q([0, 0, 1], leanL * 1.1), Q([1, 0, 0], -bowL * 1.2))); // hangs straight down whatever he does
      sk.turn(J.rightShoulder, Q([0, 0, 1], -9)); const sh = t.joint('rightUpperArm'); if (!grip) { const y = Math.atan2(V(0, 0, 1).transformDirection(t.mat('hips')).x, V(0, 0, 1).transformDirection(t.mat('hips')).z); grip = { at: V(0, 0, 0), base: V(0, 0, 0) }; let sx = 0, sy = 0, sz = 0; grip.base.copy(sh); grip.at.set(sh.x - 0.05 - X(s), 1.86, sh.z + 0.25 - Z(s)); void y; }
      const give = sh.clone().sub(grip.base).multiplyScalar(0.2), at = grip.at.clone().add(V(give.x, Math.abs(give.x) * 0.05, give.z)), m = handAt('right', at, V(0.18, 0.93, 0.3), V(0.15, -0.35, 0.95), 'tube'); far = Math.max(far, t.put('right', m, V(-0.75, -0.55, 0.35), 0.85) ?? 0); fingers(t, 'right', 'tube'); sk.solve();
    });
    console.log('  strap', t.seconds.toFixed(2), 'at', grip.at.toArray().map((x) => x.toFixed(3)).join(' '), 'hips', t.at(0).joint('hips').toArray().map((x) => x.toFixed(3)).join(' '), 'hand short of it by', far.toFixed(3)); t.save('sf_strap', { source: 'rocketbox', loop: true });
  },
};
for (const n of want.length ? want : Object.keys(ALL)) { console.log(n); ALL[n](); }
