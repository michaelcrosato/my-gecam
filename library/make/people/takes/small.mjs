// Smaller jobs. CMU 62_25 (nut and bolt low before him), 62_21 (coils a rope), 62_11 (wipes his hands, wipes a bench), 79_34 (fishing), 80_69 (paints a wall), 80_09 (plants), 143_10 (toolbox), RoboMoCap (lever, low wall).
import { Matrix4 } from 'three/webgpu';
import { real } from './things.mjs'; import { Take, floorFeet, rooted, floorKnees, local, fromPack, turnAll, handFor, frameOf,  fingers, handAt, mixM, onPole, aims, V, track, calm, smooth, clamp } from './take.mjs';
const spot = (t, s, w = 0.5) => { t.at(t.frame(s)); const a = t.palm('left', 'open'), b = t.palm('right', 'open'); return a.lerp(b, w).toArray().map((x) => +x.toFixed(3)); };
/** Some takes stand a hand's breadth over the ground. */
const ground = (t) => t.each(() => { const y = Math.min(...['left', 'right'].map((s) => Math.min(t.joint(s + 'Toes').y - 0.012, t.joint(s + 'Foot').y - 0.12))); t.sk.hips[1] -= y; t.sk.solve(); });
export const SMALL = {
  /** A roller goes up and down one wall: its cylinder stays on the plane, above the hand where the hand is high, below it where it is low. */
  paint_wall: () => {
    const t = ground(Take.open('paint_wall').cut(0.35, 10.6)), o = real('hand_roller'), W = 0.93, raw = []; for (let i = 0; i < t.n; i++) { t.at(i); const p = t.palm('right', 'tube'); raw.push([p.x, p.y]); } const q = calm(raw, 1.2), end = t.seconds, w = track([[0, 0], [0.1, 0], [0.75, 1], [end - 0.6, 1], [end - 0.05, 0], [99, 0]]), off = track([[0, 0.12], [0.7, 0.05], [0.95, 0], [end - 0.75, 0], [end - 0.5, 0.05], [99, 0.12]]);
    const tilt = (y) => { const k = [[0.4, -50], [0.8, -25], [1.0, 5], [1.3, 38], [1.7, 48], [2.1, 60]]; let i = 0; while (i < k.length - 2 && k[i + 1][0] < y) i++; return k[i][1] + clamp((y - k[i][0]) / (k[i + 1][0] - k[i][0]), 0, 1) * (k[i + 1][1] - k[i][1]); }, el = calm(q.map(([, y]) => [tilt(y)]), 3);
    t.each((i, s) => { const k = w(s); if (k < 0.01) return; const a = (el[i][0] * Math.PI) / 180, u = V(0, Math.sin(a), Math.cos(a)), [x, y] = q[i], obj = frameOf(u.clone().negate(), V(-1, 0, 0), V(0, 0.027, -0.2), V(x, y + Math.sin(a) * 0.245, W - 0.026 - off(s))); t.put('right', mixM(t.mat('rightHand'), handFor(o, 'right', obj), k), V(-0.7, -0.6, -0.1), 0.35 * k); fingers(t, 'right', 'tube', k); }); t.spot = [0, 1.4, W]; return t;
  },
  /** Sands a board on two saw horses, one hand steadies it. */
  sand: () => {
    const TOP = 0.776, r = Take.open('wipe_bench'), src = []; for (let s = 0; s < 11.8; s += 1.55 / 30) src.push(s); const t = r.clock(src), o = real('sanding_block'), raw = []; for (let i = 0; i < t.n; i++) { t.at(i); raw.push([t.palm('right', 'flat').x]); } const q = calm(raw, 1.2), end = t.seconds, w = track([[0, 0], [0.05, 0], [0.55, 1], [end - 0.55, 1], [end - 0.05, 0], [99, 0]]);
    t.each((i, s) => { t.bend(9 * w(s)); const k = w(s), x = clamp(q[i][0] * 1.05 - 0.05, -0.32, 0.18), lift = (1 - k) * 0.12, h = handFor(o, 'right', new Matrix4().makeRotationY((-Math.PI / 2) * 0.35).setPosition(x, TOP + lift, 0.45)); if (k > 0.01) { t.put('right', mixM(t.mat('rightHand'), h, k), V(-0.7, -0.35, -0.5), 0.35 * k); fingers(t, 'right', 'flat', k); const l = handAt('left', V(0.37, TOP + 0.012 + lift, 0.42), V(-0.3, -0.05, 0.95), V(0, -1, 0), 'flat'); t.put('left', mixM(t.mat('leftHand'), l, k), V(0.7, -0.35, -0.5), 0.35 * k); fingers(t, 'left', 'palm', k); } }); t.spot = [0, TOP, 0.45]; return t;
  },
  /** Casts a line: the rod goes back over the shoulder, whips forward, and then he stands and waits. */
  fish: () => {
    const t = Take.open('fish'), d = aims([[0, [0.05, 0.72, 0.7]], [0.45, [-0.05, 0.92, 0.4]], [0.85, [-0.12, 0.95, -0.28]], [1.25, [-0.2, 0.55, -0.81]], [1.65, [-0.2, 0.42, -0.88]], [1.95, [-0.1, 0.93, -0.3]], [2.12, [0, 0.9, 0.44]], [2.28, [0.03, 0.42, 0.9]], [2.42, [0.03, 0.12, 0.99]], [2.75, [0.02, 0.24, 0.97]], [3.6, [0.02, 0.36, 0.93]], [5, [0.02, 0.44, 0.9]], [6.6, [0.02, 0.42, 0.91]], [7.0, [0.02, 0.5, 0.87]], [7.5, [0.02, 0.43, 0.9]], [9.1, [0.05, 0.6, 0.8]]]), raw = []; for (let i = 0; i < t.n; i++) { t.at(i); raw.push(t.palm('left', 'tube').lerp(t.palm('right', 'tube'), 0.5).toArray()); } const q = calm(raw, 1.4);
    onPole(t, 'right', (i, s) => { const w = d(s), m = V(...q[i]); m.y -= 0.12 * smooth((s - 2.6) / 1.2); return { end: m.addScaledVector(w, -0.09), d: w, apart: 0.18 }; }, [1, 1], { soft: 0.7 }); return t;
  },
  /** The man with the microphone on its pole over everybody's heads, for as long as the take lasts. */
  boom: () => {
    const t = Take.open('rocketbox/m_idle_neutral_04').cut(0, 12), n = t.n, T = t.seconds; onPole(t, 'left', (i, s) => { const a = (s / T) * 2 * Math.PI, w = V(0.1 + 0.02 * Math.sin(a), -0.07 + 0.012 * Math.sin(2 * a + 1), 0.99).normalize(); t.at(i); const h = t.joint('head'); return { end: V(h.x - 0.15, h.y + 0.33 + 0.008 * Math.sin(3 * a), h.z - 0.1), d: w, apart: 0.56 }; }, [1, 1], { soft: 0.5, elbow: { left: V(0.6, 0.35, 0.4), right: V(-0.7, 0.3, 0.1) } }); void n; return t;
  },
  /** Kneels down to a wheel and loosens its nuts with the cross: the first one sticks, then it gives; stroke, back, stroke. The way down and up is Quaternius, Fixing_Kneeling. */
  change_wheel: async () => {
    const r = await fromPack('kneel_fix'), keys = [[0, 0.05], [0.95, 0.98]]; let s = 0.95; for (let k = 0; k < 7; k++) keys.push([(s += 1.35), k % 2 ? 1.3 : 3.3]); keys.push([s + 0.5, 3.9], [s + 1.75, 5.15]); const src = []; for (let k = 0; k <= Math.round((s + 1.75) * 30); k++) { const x = k / 30; let j = 0; while (j < keys.length - 2 && keys[j + 1][0] <= x) j++; const [a, u] = keys[j], [b, v] = keys[j + 1]; src.push(u + (0.5 - 0.5 * Math.cos((Math.PI * (x - a)) / (b - a))) * (v - u)); } const t = r.clock(calm(src.map((x) => [x]), 1.5).map(([x]) => x)), C = V(0.07, 0.37, 0.545), on = track([[0, 0], [0.75, 0], [1.35, 1], [s, 1], [s + 0.45, 0], [99, 0]]);
    const turns = [[1.5, -38, 0], [2.6, -33, 0], [2.95, 42, 0], [3.4, -38, 1], [3.55, -38, 0], [4.3, 44, 0], [4.75, -38, 1], [4.9, -38, 0], [5.6, 46, 0], [6.05, -38, 1], [6.2, -38, 0], [6.85, 46, 0], [7.3, -38, 1], [7.45, -38, 0], [8.05, 46, 0], [8.5, -38, 1], [8.65, -38, 0], [9.2, 46, 0], [99, 46, 0]], ang = track(turns.map(([a, d]) => [a, d])), off = track(turns.flatMap(([a, , o], i) => (o ? [[a - 0.38, 0], [a - 0.2, 1], [a, 0.2]] : [[a + 0.02, 0]]))); t.each((i, x) => t.bend(13 * on(x)));
    onPole(t, 'right', (i, x) => { const a = (ang(x) * Math.PI) / 180, d = V(-Math.cos(a), Math.sin(a), 0), M = C.clone(); M.z -= 0.035 * off(x); return { end: M.addScaledVector(d, -0.1175), d, apart: 0.235, w: on(x) }; }, [-1, 1], { soft: 0.6 }); t.c.source = 'quaternius'; t.spot = [0.07, 0.37, 0.755]; return t;
  },
/** Opens a carton: far flap, near flap, left, right, and looks in. Set by hand over somebody who stands there and breathes (Rocketbox). */
  open_box: () => {
    const t = Take.open('rocketbox/m_idle_neutral_04').cut(0, 8.2), T = 1.12, z = 0.44, L = track([[0, [0.2, 0.95, 0.2]], [0.95, [0.09, T + 0.02, z + 0.02]], [1.05, [0.09, T + 0.02, z + 0.02]], [1.6, [0.09, T + 0.19, z + 0.17]], [2.2, [0.1, T + 0.05, z + 0.32]], [2.65, [0.05, T + 0.05, z + 0.03]], [2.75, [0.05, T + 0.03, z + 0.03]], [3.2, [0.21, T + 0.2, z]], [3.7, [0.4, T + 0.03, z]], [4.3, [0.29, T + 0.025, z - 0.02]], [6.6, [0.29, T + 0.025, z - 0.02]], [7.6, [0.22, 0.9, 0.12]], [9, [0.22, 0.9, 0.12]]]);
    const R = track([[0, [-0.2, 0.95, 0.2]], [1.1, [-0.12, T + 0.05, z - 0.08]], [1.5, [-0.08, T + 0.02, z]], [2.05, [-0.08, T + 0.19, z - 0.15]], [2.6, [-0.1, T + 0.04, z - 0.28]], [3.1, [-0.06, T + 0.05, z]], [3.2, [-0.05, T + 0.03, z]], [3.7, [-0.21, T + 0.2, z]], [4.2, [-0.4, T + 0.03, z]], [4.75, [-0.2, T + 0.06, z]], [5.3, [-0.06, T - 0.14, z + 0.02]], [5.9, [-0.02, T - 0.16, z + 0.05]], [6.5, [-0.18, T + 0.08, z]], [7.6, [-0.22, 0.9, 0.12]], [9, [-0.22, 0.9, 0.12]]]);
    const back = track([[0, 0], [0.9, 20], [1.5, 32], [2.3, 34], [2.9, 22], [4.2, 20], [5.2, 34], [6.1, 34], [7.4, 0], [9, 0]]), neck = track([[0, 0], [0.8, 8], [6.4, 10], [7.4, 0], [9, 0]]), w = track([[0, 0], [0.55, 1], [7.0, 1], [7.7, 0], [9, 0]]); void neck;
    const P = calm(Array.from({ length: t.n }, (_, i) => [...L(i / 30), ...R(i / 30)]), 1.6); t.each((i, s) => { t.bend(back(s)); const k = w(s), q = P[i]; for (const side of ['left', 'right']) { const f = side === 'left' ? 1 : -1, p = side === 'left' ? V(q[0], q[1], q[2]) : V(q[3], q[4], q[5]), G = handAt(side, p, V(-f * 0.35, -0.3, 0.85), V(-f * 0.3, -0.85, -0.35), 'tips'); t.put(side, mixM(t.mat(side + 'Hand'), G, k), V(f * 0.6, -0.6, -0.2), 0.35 * k); fingers(t, side, 'shake', k); } }); t.c.source = 'rocketbox'; t.spot = [0, T, z]; return t;
  },
  /** Winds a rope: the hank hangs from his left fist, the right hand brings loop after loop. CMU 62_21. */
  /** CMU 13_33: a real ladder; two knees put right. */
  ladder: async () => { const t = floorKnees(await fromPack('ladder_up_down')); t.c.source = 'cmu'; return t; },
  /** Over a high fence: he runs up, jumps, hangs on its edge, is up on it on hands and feet, and lets himself down behind it. Parkour recording h1_over_wall: there it was a block a metre thick with a step before and behind it; here the block has become thin and the steps are gone. */
  climb_fence: () => {
    const WALL = 4.9, TOP = 1.6, r = Take.open('new/h1_over_wall'), near = track([[0, 0], [1.95, 0], [2.4, 0.36], [2.9, 0.36], [3.2, 0], [99, 0]]), far = track([[0, 0], [4.95, 0], [5.5, 0.43], [99, 0.43]]), shift = track([[0, 0], [4.55, 0], [4.97, 0.72], [99, 0.72]]); r.c.rot = r.c.rot.slice();
    r.each((i, s) => { r.sk.hips[1] -= near(s) + far(s); r.sk.solve(); }); for (let i = 0; i < r.n; i++) { const s = i / r.fps; r.c.root[i * 3 + 1] -= shift(s); }
    const w = track([[0, 0], [2.95, 0], [3.2, 1], [5.15, 1], [5.45, 0], [99, 0]]); r.each((i, s) => { const k = w(s); if (k < 0.01) return; for (const side of ['left', 'right']) { const f = side === 'left' ? 1 : -1, x = side === 'left' ? 1.0 : 0.52, p = V(x, TOP + 0.02, WALL + 0.02), out = smooth((s - 4.05) / 0.35), G = handAt(side, p, V(f * (0.25 + 0.7 * out), -0.35 + 0.25 * smooth((s - 3.6) / 0.5), 0.9 - 0.85 * out), V(0, -1, -0.15), 'flat'); r.put(side, mixM(r.mat(side + 'Hand'), G, k)); fingers(r, side, 'flat', k); } });
    const src = []; let s = 1.45; while (s < 5.95) { src.push(s); s += (s > 2.75 && s < 3.2 ? 0.62 : s > 5.0 && s < 5.5 ? 0.86 : 1) / 30; } const t = floorFeet(rooted(r.clock(src), 4)), z0 = (() => { r.at(r.frame(1.45)); return r.joint('hips').z; })(); t.at(0); const h0 = t.joint('hips').z; t.when = (x) => +(src.findIndex((q) => q >= x) / 30).toFixed(2); t.spot = [0.76 - (() => { r.at(r.frame(1.45)); return r.joint('hips').x; })(), TOP, +(WALL - z0 + h0).toFixed(3)]; console.log('climb_fence: levels', t.when(3.05), t.when(3.95), t.when(4.8), t.when(5.45), 'hands', t.when(3.2), t.when(5.2), 'at', t.spot.join(' ')); return t;
  },
  /** What he does while he kneels there (Quaternius, Fixing_Kneeling): only that stretch, so that it can go round; the way down and up are recordings of their own. */
  fix_on: async () => { const t = (await fromPack('kneel_fix')).cut(0.85, 4.15); t.c.source = 'quaternius'; return t; },
  /** Up onto something a metre high in one leap (Quaternius, ClimbUp_1m): his place on the ground goes along with him. */
  climb: async () => { const r = await fromPack('climb_1m'), src = []; for (let s = 0; s <= 0.75; s += 1 / 30) { const u = clamp((s - 0.3) / 0.42, 0, 1); src.push(Math.min(s, 0.3) + 0.195 * (1 - (1 - u) ** 2)); } /* in the original he runs on up there; here he comes to a stand */ const t = rooted(r.clock(src), 2.5); t.c.source = 'quaternius'; return t; },
  coil_rope: () => {
    const t = Take.open('coil_rope').cut(8.7, 18.1), o = real('rope_hank'), raw = []; for (let i = 0; i < t.n; i++) { t.at(i); raw.push([...t.palm('left', 'tube').toArray(), t.facing()]); } const q = calm(raw, 2);
    t.each((i) => { const [x, y, z, a] = q[i], g = local(o, 'grip'), up = new Matrix4().makeRotationY(a + 0.25), p = V().setFromMatrixPosition(g).applyMatrix4(up), obj = up.setPosition(x - p.x, y * 0.7 + 0.36 - p.y, z + 0.06 - p.z), G = handFor(o, 'left', obj); t.put('left', G, V(0.9, 0.05, -0.2), 0.6); fingers(t, 'left', 'tube'); fingers(t, 'right', 'tube', 0.8); }); return t;
  },
  toolbox: () => Take.open('toolbox'),
  plant: () => Take.open('plant_flower').cut(0, 16.4),
  under_bonnet: () => { const t = turnAll(Take.open('wrench_low').cut(0.5, 16.9), 48); t.each(() => t.sk.hips); t.spot = spot(t, 5); return t; },
};
void real; void fingers; void handAt; void mixM; void onPole; void aims; void V; void track; void calm; void smooth; void clamp;
