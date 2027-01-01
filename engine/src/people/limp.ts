import { type Matrix4, Vector3 } from 'three/webgpu';
import type { World } from '../world/index.ts';
import type { Body } from './body.ts';
import { between, J, type Skeleton80 } from './rig.ts';

/** Points of a falling body and how thick it is there. */
const POINTS: [string, number][] = [['hips', 0.1], ['upperChest', 0.12], ['head', 0.09], ['leftUpperArm', 0.07], ['leftLowerArm', 0.045], ['leftHand', 0.035], ['rightUpperArm', 0.07], ['rightLowerArm', 0.045], ['rightHand', 0.035], ['leftUpperLeg', 0.09], ['leftLowerLeg', 0.06], ['leftFoot', 0.055], ['rightUpperLeg', 0.09], ['rightLowerLeg', 0.06], ['rightFoot', 0.055]];
const [H, C, HD, LS, LE, LW, RS, RE, RW, LH, LK, LF, RH, RK, RF] = POINTS.map((_, i) => i);
/** Rods that keep their length; the trunk is braced so that it bends only a little. */
const RODS: [number, number, number][] = [[H, C, 1], [C, HD, 1], [LS, RS, 1], [LH, RH, 1], [H, LH, 1], [H, RH, 1], [C, LS, 1], [C, RS, 1], [LH, LS, 0.5], [RH, RS, 0.5], [LH, RS, 0.4], [RH, LS, 0.4], [H, LS, 0.5], [H, RS, 0.5], [HD, LS, 0.7], [HD, RS, 0.7], [H, HD, 0.25], [LS, LE, 1], [LE, LW, 1], [RS, RE, 1], [RE, RW, 1], [LH, LK, 1], [LK, LF, 1], [RH, RK, 1], [RK, RF, 1]];
/** Who tumbles draws the knees up and the arms round his head: what comes how near to what. */
const BALL: [number, number, number][] = [[C, LK, 0.5], [C, RK, 0.56], [H, LF, 0.5], [H, RF, 0.6], [HD, LW, 0.26], [HD, RW, 0.3]];
/** Nothing folds flat: least distance of two points as a share of the stretched limb, at first and once strength has gone. */
const FOLDS: [number, number, number, number, number][] = [[LS, LE, LW, 0.42, 0.55], [RS, RE, RW, 0.42, 0.55], [LH, LK, LF, 0.4, 0.66], [RH, RK, RF, 0.4, 0.7], [C, H, LK, 0.55, 0.78], [C, H, RK, 0.55, 0.78]];

/** Who wears something that hangs round both legs, and how far apart it lets the knees fall, metres: further, and the hem would be torn into rags between them. */
const HEM = /coat|skirt|dress|robe|^(doctor|woman_blue_blouse|woman_party_curls)$/, KNEES = 0.34;

/** A body without strength: falls, slides, bends over edges and comes to rest on whatever is there. */
export class Limp {
  done = false;
  /** Seconds since it went down. */
  age = 0;
  private p: Float64Array; private o: Float64Array; private len: number[]; private fold: number[]; private side = 1;
  private body: Body; private world: World;
  /** Falls with the hands tied behind the back. */
  private tied: boolean;
  private hem: boolean;
  private still = 0;
  /** Seconds since it has come down on something. */
  private lain = 0;
  private tone: Float64Array;
  private a = new Vector3(); private b = new Vector3(); private floor = new Float64Array(POINTS.length).fill(-1e9); private lowest = new Float64Array(POINTS.length); private turn = 0;

  /** Which way he goes down the stairs; the line he keeps to, and how much room there is to his left and right of it; how high the stairs are under him, how much lower a step further on, and how far his roll is out of true. */
  private down: Vector3 | null = null; private line = new Vector3(); private room = [1.3, 1.3]; private here = 1e9; private steep = 0; private askew = 0;
  /** How hard he has struck the ground since somebody asked, metres a second. */ struck = 0;

  /** `push` is a speed given to the part nearest to `at`. `down`: alive, and over and over that way for as long as it goes down there. */
  constructor(body: Body, world: World, velocity: Vector3, push: Vector3, at: Vector3 | null, down: Vector3 | null = null, askew = 0) {
    this.body = body; this.world = world; this.down = down; this.askew = askew; body.jointAt(J.hips, this.line); if (down) { this.steep = 1; this.width(down); } this.tied = body.bound > 0.5; this.hem = HEM.test(body.proto.id);
    const n = POINTS.length, p = (this.p = new Float64Array(n * 3)), o = (this.o = new Float64Array(n * 3)), v = this.a;
    POINTS.forEach(([name], i) => { body.jointAt(J[name], v); if (name === 'head') v.y += 0.08; p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z; });
    const near = (i: number) => (at ? Math.exp(-((p[i * 3] - at.x) ** 2 + (p[i * 3 + 1] - at.y) ** 2 + (p[i * 3 + 2] - at.z) ** 2) / 0.09) : i === C ? 1 : 0.4), dt = 1 / 60;
    for (let i = 0; i < n; i++) { const k = 0.35 + near(i) * 0.9; o[i * 3] = p[i * 3] - (velocity.x + push.x * k) * dt; o[i * 3 + 1] = p[i * 3 + 1] - (velocity.y + push.y * k - (i === H ? 0.6 : 0)) * dt; o[i * 3 + 2] = p[i * 3 + 2] - (velocity.z + push.z * k) * dt; }
    const d = (i: number, j: number) => Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
    this.len = RODS.map(([i, j]) => d(i, j)); this.fold = FOLDS.map(([i, j, k]) => d(i, j) + d(j, k));
    this.side = (p[LH * 3] - p[RH * 3]) * (velocity.x + push.x) + (p[LH * 3 + 2] - p[RH * 3 + 2]) * (velocity.z + push.z) >= 0 ? 1 : -1;
    this.tone = p.slice();
    body.limp = (sk) => this.pose(sk);
  }
  /** Moved by the game: comes to rest again where it is put. */
  shift(by: Vector3): void { for (let i = 0; i < this.p.length; i += 3) for (const q of [this.p, this.o]) { q[i] += by.x; q[i + 1] += by.y; q[i + 2] += by.z; } this.done = false; this.still = 0; this.lain = 0; this.age = Math.min(this.age, 5); }
  /** The floor he lies on has moved, and he with it. */
  carry(m: Matrix4): void { const e = m.elements, { p, o, floor } = this; for (const q of [p, o]) for (let i = 0; i < q.length; i += 3) { const x = q[i]!, y = q[i + 1]!, z = q[i + 2]!; q[i] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!; q[i + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!; q[i + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!; if (q === p && floor[i / 3]! > -1e8) floor[i / 3]! += q[i + 1]! - y; } this.line.applyMatrix4(m); }
  step(dt: number): void {
    if (this.done) return;
    this.age += dt;
    const { p, o, floor } = this, n = POINTS.length; let moved = 0;
    // Once it lies on something, every movement dies away: on stairs and between boxes there would always be something left to slide on.
    if (this.down && this.turn % 3 === 0) { const g = (far: number): number => this.world.ground(p[0] + this.down!.x * far, p[2] + this.down!.z * far, p[1] + 0.4).y, here = (this.here = g(0)); this.steep = Math.max(0, here - g(0.62), this.age < 1.6 ? here - g(1.25) : 0); if (this.steep > 1.4) this.steep = 0; /* no stairs any more, but an edge */ }
    const rolls = this.steep > 0.12; if (rolls) { this.lain = 0; this.still = 0; }
    let on = 0; for (let i = 0; i < n; i++) if (p[i * 3 + 1] < floor[i] + POINTS[i][1] + 0.03) on++; if (on > 2) this.lain += dt; const calm = Math.min(1, Math.max(0, (this.lain - 0.9) / 1.3)), live = 1 - calm;
    for (let i = 0; i < n; i++) {
      const k = i * 3, drag = 0.995 - 0.14 * calm, x = p[k], y = p[k + 1], z = p[k + 2]; let vx = (x - o[k]) * drag, vy = (y - o[k + 1]) * drag, vz = (z - o[k + 2]) * drag;
      const r = POINTS[i][1];
      if (y < floor[i] + r + 0.012) { const f = Math.exp(-dt * (rolls ? 2.5 : 9)); if (this.down && i < 3) this.struck = Math.max(this.struck, -vy / dt); vx *= f; vz *= f; if (vy < 0 && vy > -0.01) vy = 0; } // cloth on the ground does not slide far
      const l = Math.hypot(vx, vy, vz), max = 0.25; if (l > max) { vx *= max / l; vy *= max / l; vz *= max / l; }
      o[k] = x; o[k + 1] = y; o[k + 2] = z; p[k] = x + vx; p[k + 1] = y + vy - 9.81 * dt * dt; p[k + 2] = z + vz; moved = Math.max(moved, l);
      // Walls and furniture.
      if (l > 0.012) { const hit = this.world.ray(this.a.set(x, y, z), this.b.set(vx, vy, vz), l + r, { people: false }); if (hit && hit.normal.y < 0.6) { const into = (p[k] - hit.point.x) * hit.normal.x + (p[k + 1] - hit.point.y) * hit.normal.y + (p[k + 2] - hit.point.z) * hit.normal.z; if (into < r) { p[k] += hit.normal.x * (r - into); p[k + 1] += hit.normal.y * (r - into); p[k + 2] += hit.normal.z * (r - into); const q = hit.normal, out = (p[k] - o[k]) * q.x + (p[k + 1] - o[k + 1]) * q.y + (p[k + 2] - o[k + 2]) * q.z; if (out > 0) { o[k] += q.x * out; o[k + 1] += q.y * out; o[k + 2] += q.z * out; } } } }
    }
    if (rolls) this.over(dt);
    // The ground under a third of the points each step: it does not change that fast.
    for (let i = this.turn++ % 3; i < n; i += 3) { const k = i * 3, from = p[k + 1] + 0.35, d = this.down; floor[i] = this.world.ground(p[k], p[k + 2], d ? Math.min(from, this.here + 0.5 + Math.max(0, (p[0] - p[k]) * d.x + (p[2] - p[k + 2]) * d.z) * 0.8) : from).y; } // on stairs only what belongs to them, not a beam or a rail above
    // What strength is left in the first moments keeps arms and legs from flailing.
    const tone = Math.max(0, 0.5 - this.age) * 0.16;
    if (tone > 0) for (let i = 1; i < n; i++) for (let a = 0; a < 3; a++) { const want = p[a] + (this.tone[i * 3 + a] - this.tone[a]); p[i * 3 + a] += (want - p[i * 3 + a]) * tone * (a === 1 ? 0.5 : 1); }
    // Nobody sits up without strength: the trunk goes over to one side.
    const up = p[C * 3 + 1] - p[H * 3 + 1]; if (this.age > 0.35 && up > 0.12) { const x = p[LS * 3] - p[RS * 3], z = p[LS * 3 + 2] - p[RS * 3 + 2], q = (this.side * live * Math.min(1, up / 0.35) * 5 * dt * dt) / (Math.hypot(x, z) || 1); for (const i of [C, HD, LS, RS]) { p[i * 3] += x * q; p[i * 3 + 2] += z * q; } }
    const slack = Math.min(1, Math.max(0, (this.age - 0.25) / 0.9)), lowest = this.lowest;
    for (let i = 0; i < n; i++) lowest[i] = Math.min(floor[i] + POINTS[i][1], o[i * 3 + 1] + 0.005 + 0.03 * live); // whatever begins inside a box comes out of it slowly
    for (let it = 0; it < 8; it++) {
      RODS.forEach(([i, j, s], c) => this.rod(i, j, this.len[c], s));
      if (this.hem && Math.hypot(p[LK * 3] - p[RK * 3], p[LK * 3 + 1] - p[RK * 3 + 1], p[LK * 3 + 2] - p[RK * 3 + 2]) > KNEES) this.rod(LK, RK, KNEES, 0.6);
      if (this.tied) { this.rod(LW, RW, 0.09, 1); this.front(vF); for (const i of [LW, RW]) { this.rod(i, H, 0.21, 0.5); const d = (p[i * 3] - p[0]) * vF.x + (p[i * 3 + 1] - p[1]) * vF.y + (p[i * 3 + 2] - p[2]) * vF.z + 0.12; if (d > 0) { p[i * 3] -= vF.x * d * 0.5; p[i * 3 + 1] -= vF.y * d * 0.5; p[i * 3 + 2] -= vF.z * d * 0.5; } } }
      FOLDS.forEach(([i, , j, tight, loose], c) => { const a = i * 3, b = j * 3, least = this.fold[c] * (tight + (loose - tight) * slack), d = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); if (d < least) this.rod(i, j, least, 0.35); });
      for (let i = 0; i < n; i++) { const k = i * 3 + 1; if (p[k] < lowest[i]) { p[k] = lowest[i]; if (o[k] < lowest[i]) o[k] = lowest[i]; } } // set right, but not thrown up
      if (this.down) for (let i = 0, d = this.down; i < n; i++) { // between the walls, and not over the side
        const k = i * 3, s = (p[k] - this.line.x) * -d.z + (p[k + 2] - this.line.z) * d.x, over = Math.abs(s) - Math.max(0.05, this.room[s < 0 ? 0 : 1] - POINTS[i][1]); if (over <= 0) continue;
        const q = s < 0 ? over : -over, v = (p[k] - o[k]) * -d.z + (p[k + 2] - o[k + 2]) * d.x; p[k] -= d.z * q; p[k + 2] += d.x * q; o[k] -= d.z * (q + v); o[k + 2] += d.x * (q + v);
      }
    }
    // Knees bend forwards, elbows do not bend back.
    this.front(vF); for (const [h, k, f] of [[LH, LK, LF], [RH, RK, RF]]) { const mx = (p[h * 3] + p[f * 3]) / 2, my = (p[h * 3 + 1] + p[f * 3 + 1]) / 2, mz = (p[h * 3 + 2] + p[f * 3 + 2]) / 2, d = (p[k * 3] - mx) * vF.x + (p[k * 3 + 1] - my) * vF.y + (p[k * 3 + 2] - mz) * vF.z; if (d < 0.02) { const q = (0.02 - d) * 0.35 * live; p[k * 3] += vF.x * q; p[k * 3 + 1] += vF.y * q; p[k * 3 + 2] += vF.z * q; } }
    this.still = moved < 0.0035 + 0.003 * calm ? this.still + dt : 0;
    if ((this.still > 0.4 && this.age > 0.8) || this.lain > (this.down ? 1.7 : 2.7) || this.age > (this.down ? 12 : 7)) this.done = true;
  }
  /** How far the stairs go to his left and his right, by walls and by edges; he keeps to the middle of them. */
  private width(d: Vector3): void {
    const l = this.line, W = this.world, side = this.a; for (const k of [0, 1]) for (const far of [0.8, 1.6, 2.4]) {
      const s = k ? 1 : -1, x = l.x + d.x * far, z = l.z + d.z * far, y = W.ground(x, z, l.y).y, hit = W.ray(this.b.set(x, y + 0.6, z), side.set(-d.z * s, 0, d.x * s), 1.3, { people: false }); if (hit) this.room[k] = Math.min(this.room[k], hit.distance);
      for (let w = 0.2; w < this.room[k]; w += 0.1) if (Math.abs(W.ground(x - d.z * s * w, z + d.x * s * w, y + 0.5).y - y) > 0.35) this.room[k] = w - 0.05;
    }
    const [a, b] = this.room, off = (b - a) / 2; if (a + b < 2.4) { l.x -= d.z * off; l.z += d.x * off; this.room = [(a + b) / 2, (a + b) / 2]; }
  }
  /** Head over heels, a little askew: the edge of a tread holds him below, and above he goes on. He keeps to the line on which he set out, for stairs are narrow. */
  private over(dt: number): void {
    const { p, o } = this, n = POINTS.length, d = this.down!, c = [0, 0, 0], v = [0, 0, 0]; for (let i = 0; i < n * 3; i++) { c[i % 3] += p[i] / n; v[i % 3] += (p[i] - o[i]) / n; }
    const a = Math.cos(this.askew), b = Math.sin(this.askew), wx = (d.z * a - d.x * b) * 6.6 * dt, wz = (-d.x * a - d.z * b) * 6.6 * dt, k = (1 - Math.exp(-dt * 8)) * Math.min(1, Math.max(0, (0.75 - (c[1] - this.floor[H])) / 0.25)); // up x down the stairs, turned a little; in the air there is nothing to roll on
    const go = v[0] * d.x + v[2] * d.z, more = go < 1.8 * dt ? 5 * dt * dt : 0, off = (c[0] - this.line.x) * -d.z + (c[2] - this.line.z) * d.x, back = -(off * 9 + ((v[0] * -d.z + v[2] * d.x) / dt) * 3) * dt * dt;
    for (let i = 0; i < n; i++) { const q = i * 3, x = p[q] - c[0], y = p[q + 1] - c[1], z = p[q + 2] - c[2]; o[q] -= (-wz * y - (p[q] - o[q] - v[0])) * k + d.x * more - d.z * back; o[q + 1] -= (wz * x - wx * z - (p[q + 1] - o[q + 1] - v[1])) * k; o[q + 2] -= (wx * y - (p[q + 2] - o[q + 2] - v[2])) * k + d.z * more + d.x * back; }
    for (const [i, j, l] of BALL) if (Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]) > l) this.rod(i, j, l, 0.07); // he makes himself small, as everybody does
  }
  /** How he lies, on his back or on his belly, and which way he would say that he faces: whoever lies on his back faces his feet, on his belly the way his head points. Degrees. */
  lies(): { back: boolean; h: number } { const p = this.p; this.front(vF); const back = vF.y > -0.1, k = back ? 1 : -1; return { back, h: (Math.atan2((p[0] - p[C * 3]) * k, -(p[2] - p[C * 3 + 2]) * k) * 180) / Math.PI }; }
  /** Which way the hips face. */
  private front(out: Vector3): void { const p = this.p; vX.set(p[LH * 3] - p[RH * 3], p[LH * 3 + 1] - p[RH * 3 + 1], p[LH * 3 + 2] - p[RH * 3 + 2]); vY.set(p[C * 3] - p[H * 3], p[C * 3 + 1] - p[H * 3 + 1], p[C * 3 + 2] - p[H * 3 + 2]); out.crossVectors(vX, vY).normalize(); }
  private rod(i: number, j: number, l: number, s: number): void { const p = this.p, a = i * 3, b = j * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6, k = ((d - l) / d) * 0.5 * s; p[a] += x * k; p[a + 1] += y * k; p[a + 2] += z * k; p[b] -= x * k; p[b + 1] -= y * k; p[b + 2] -= z * k; }
  /** Middle of the body, for everybody who asks where it lies. */
  middle(out: Vector3): Vector3 { return out.set(this.p[0], this.p[1] - 0.1, this.p[2]); }

  /** Puts the skeleton where the points are. */
  private pose(sk: Skeleton80): void {
    const root = this.body.root, yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), [sw, sh] = this.body.scale, q = this.p, L = local;
    for (let i = 0; i < POINTS.length; i++) { const x = q[i * 3] - root.position.x, y = q[i * 3 + 1] - root.position.y, z = q[i * 3 + 2] - root.position.z; L[i * 3] = (x * c - z * s) / sw; L[i * 3 + 1] = y / sh; L[i * 3 + 2] = (x * s + z * c) / sw; }
    const at = (i: number, v: Vector3) => v.set(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]), basis = (l: number, r: number, from: number, to: number, out: Float64Array) => { vX.subVectors(at(l, vX), at(r, vZ)); vY.subVectors(at(to, vY), at(from, vZ)); vZ.crossVectors(vX, vY).normalize(); vY.normalize(); vX.crossVectors(vY, vZ).normalize(); toQ(vX, vY, vZ, out); };
    at(H, vX); sk.hips[0] = vX.x; sk.hips[1] = vX.y; sk.hips[2] = vX.z; sk.P[0] = vX.x; sk.P[1] = vX.y; sk.P[2] = vX.z;
    basis(LH, RH, H, C, qH); basis(LS, RS, H, HD, qC); sk.setQ(J.hips, qH); sk.below(J.hips);
    for (const [j, w] of [[J.spine, 0.3], [J.chest, 0.65], [J.upperChest, 1]] as const) { mix(qH, qC, w, qM); sk.setQ(j, qM); sk.below(j); }
    const point = (a: number, b: number, i: number) => { const P = sk.P, x = P[b * 3] - P[a * 3], y = P[b * 3 + 1] - P[a * 3 + 1], z = P[b * 3 + 2] - P[a * 3 + 2]; between(qM, x, y, z, L[i * 3] - P[a * 3], L[i * 3 + 1] - P[a * 3 + 1], L[i * 3 + 2] - P[a * 3 + 2]); sk.turn(a, qM); };
    point(J.leftUpperArm, J.leftLowerArm, LE); point(J.leftLowerArm, J.leftHand, LW); point(J.rightUpperArm, J.rightLowerArm, RE); point(J.rightLowerArm, J.rightHand, RW);
    point(J.leftUpperLeg, J.leftLowerLeg, LK); point(J.leftLowerLeg, J.leftFoot, LF); point(J.rightUpperLeg, J.rightLowerLeg, RK); point(J.rightLowerLeg, J.rightFoot, RF);
  }
}
const vX = new Vector3(), vY = new Vector3(), vZ = new Vector3(), vF = new Vector3(), qH = new Float64Array(4), qC = new Float64Array(4), qM = new Float64Array(4), local = new Float64Array(POINTS.length * 3);
function mix(a: Float64Array, b: Float64Array, w: number, out: Float64Array): void { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -w : w; let l = 0; for (let i = 0; i < 4; i++) { out[i] = a[i] * (1 - w) + b[i] * s; l += out[i] * out[i]; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) out[i] /= l; }
function toQ(x: Vector3, y: Vector3, z: Vector3, out: Float64Array): void {
  const t = x.x + y.y + z.z; let s: number;
  if (t > 0) { s = 0.5 / Math.sqrt(t + 1); out[3] = 0.25 / s; out[0] = (y.z - z.y) * s; out[1] = (z.x - x.z) * s; out[2] = (x.y - y.x) * s; }
  else if (x.x > y.y && x.x > z.z) { s = 2 * Math.sqrt(1 + x.x - y.y - z.z); out[3] = (y.z - z.y) / s; out[0] = 0.25 * s; out[1] = (y.x + x.y) / s; out[2] = (z.x + x.z) / s; }
  else if (y.y > z.z) { s = 2 * Math.sqrt(1 + y.y - x.x - z.z); out[3] = (z.x - x.z) / s; out[0] = (y.x + x.y) / s; out[1] = 0.25 * s; out[2] = (z.y + y.z) / s; }
  else { s = 2 * Math.sqrt(1 + z.z - x.x - y.y); out[3] = (x.y - y.x) / s; out[0] = (z.x + x.z) / s; out[1] = (z.y + y.z) / s; out[2] = 0.25 * s; }
}
