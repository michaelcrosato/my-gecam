// Two ways to walk, and to stand, that nobody has recorded so: on tiptoe, and drunk so that nobody shall see it. Both from 100STYLE by I. Mason, S. Starke and T. Komura (CC BY 4.0). All other walks of the set need nothing from here: moves/going.json says where they are cut, and retarget.mjs cuts them.
import { qexp, qmean, qmul, qnorm, writeRaw } from '../../lib/rawclip.mjs'; import { cut } from './raw.mjs';
const slerp = (a, b, u) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d)); const w = Math.acos(d), k = Math.sin(w); if (k < 1e-5) return a.slice(); const p = Math.sin((1 - u) * w) / k, q = (Math.sin(u * w) / k) * s; return qnorm(a.map((x, i) => x * p + b[i] * q)); };
const RAD = Math.PI / 180, WALK = { set: 'style', root: 'linear', loop: true, minSpeed: 0.05 }, STAND = { set: 'style', root: 'none', cycle: [5, 11], loop: true };
/** The actor lifts his heels by three centimetres only. Here they are lifted further: the feet pitched, the toes flat, and the whole man higher by as much. */
function tiptoe(name, job, degrees = 24) {
  const c = cut({ name, ...job }), B = c.bones.length, a = (degrees * RAD) / 2, down = [Math.sin(a), 0, 0, Math.cos(a)], up = [-Math.sin(a), 0, 0, Math.cos(a)], rise = 0.1 * Math.cos(2 * a) + 0.13 * Math.sin(2 * a) - 0.1 /* ten centimetres from the sole to the ankle, thirteen from there to the ball */, rot = Float32Array.from(c.rot), hips = Float32Array.from(c.hips);
  for (let i = 0; i < c.n; i++) { hips[i * 3 + 1] += rise; for (const s of ['left', 'right']) { const f = (i * B + c.bones.indexOf(`${s}Foot`)) * 4, t = (i * B + c.bones.indexOf(`${s}Toes`)) * 4; rot.set(qmul([...rot.subarray(f, f + 4)], down), f); rot.set(qmul(up, [...rot.subarray(t, t + 4)]), t); } } writeRaw(`tmp/new/${name}`, { ...c, rot, hips, source: '100style' });
}
/** How much of the butler is in each joint of the back, the arms and the head, and what they are held straighter by. */
const BUTLER = { spine: 0.46, chest: 0.5, upperChest: 0.55, neck: 0.72, head: 0.72, leftShoulder: 0.85, rightShoulder: 0.85, leftUpperArm: 0.8, rightUpperArm: 0.8, leftLowerArm: 0.8, rightLowerArm: 0.8, leftHand: 0.9, rightHand: 0.9 }, STRAIGHT = { chest: [-3.2 * RAD, 0, 0], neck: [-1.5 * RAD, 0, 0], head: [-3.5 * RAD, 0, 0] };
/** The feet and hips of one who really staggers, and above them the same actor with his arms at his sides. */
function sober(name, job) {
  const b = cut({ name: 'going_byside', ...WALK, file: 'ArmsBySide_FW', from: 102.233, to: 105.183, cycle: [2.6, 2.8] }), c = cut({ name, ...job }), at = (x, i, j) => [...x.rot.subarray((i * x.bones.length + j) * 4, (i * x.bones.length + j) * 4 + 4)], rot = Float32Array.from(c.rot);
  for (const [bone, k] of Object.entries(BUTLER)) { const own = b.bones.indexOf(bone), mean = qmean((i) => at(b, i, own), b.n), j = c.bones.indexOf(bone); for (let i = 0; i < c.n; i++) { let q = slerp(at(c, i, j), mean, k); if (STRAIGHT[bone]) q = qmul(q, qexp(STRAIGHT[bone])); rot.set(q, (i * c.bones.length + j) * 4); } } writeRaw(`tmp/new/${name}`, { ...c, rot, source: '100style' });
}
export const WALKS = {
  going_tiptoe: (name) => tiptoe(name, { ...WALK, file: 'Tiptoe_FW', from: 10.11, to: 12.69, cycle: [2.4, 2.4] }), going_tiptoe_stand: (name) => tiptoe(name, { ...STAND, file: 'Tiptoe_ID', from: 7.35, to: 27.1 }),
  going_sober: (name) => sober(name, { ...WALK, file: 'Drunk_FW', from: 71.22, to: 78.4, cycle: [6.93, 6.93], straight: true }), going_sober_stand: (name) => sober(name, { ...STAND, file: 'Drunk_ID', from: 10.58, to: 22.75 }),
};
