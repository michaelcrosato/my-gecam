import { type Mesh, Object3D, Vector3 } from 'three/webgpu';
import type { Act } from './acts.ts';
import type { Body, Layer, Worker } from './body.ts';
import type { Clip } from './clips.ts';
import { motionOf } from './joints.ts';
import type { Over } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';
import { bring, hold, laid } from './touch.ts';
import { swing } from './keys.ts';

/**
 * Over a wall, under a barrier, up on a crate and down again. The recording knows where the thing was and how high; here he goes to where it begins, squarely before the real one, and the floor he goes by rises and falls with it: a wall that
 * is a hand higher than the recorded one is climbed a hand higher. Whoever comes walking or running does not stop before it: he measures his steps and gets into the recording where it is as fast as he is.
 */
interface World3 { ground(x: number, z: number, y?: number): { y: number; none?: boolean }; sees(a: Vector3, b: Vector3): boolean; heading(a: any, from: any): number; beside(p: Vector3): Vector3 | null; ray(from: Vector3, dir: Vector3, far: number, o?: object): { distance: number } | null }
interface Hands {
  /** Goes there without braking before it, or to stop there. */ go(at: Vector3, near: number, speed: number, through: boolean): { done: boolean; end(): void };
  /** Begins the recording at that second; `runs`: he is in the middle of a step. */ begin(from: number, runs: boolean): { done: boolean; layer: Layer };
  /** Are his feet where they are when the recording is at that second? `far` metres are left to where it should begin; null: anywhere. */ meets(clip: Clip, t: number, far: number | null, dt: number, going?: number): boolean;
  /** Pulls him there and round within a moment. */ put(at: Vector3, heading: number): void;
}
const RAD = Math.PI / 180, r = [0, 0, 0], a = new Vector3(), b = new Vector3(), half = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180, clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** A thing's size and middle in the directions it is turned by. A mark without a shape of its own says in `userData.size` how wide, high and deep that is what lies behind it; it stands at its foot, or at the upper edge: whichever fits the floor. */
export function boxOf(o: Object3D, floor = 0): { x: number; z: number; y: number; top: number; wide: number; deep: number; yaw: number } {
  o.updateWorldMatrix(true, true); const e = o.matrixWorld.elements, yaw = Math.atan2(-e[2]!, e[0]!), c = Math.cos(yaw), s = Math.sin(yaw), X = e[12]!, Z = e[14]!, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  o.traverseVisible((m) => { const g = (m as Mesh).isMesh ? (m as Mesh).geometry : null; if (!g) return; if (!g.boundingBox) g.computeBoundingBox(); const q = g.boundingBox!; for (let i = 0; i < 8; i++) { a.set(i & 1 ? q.max.x : q.min.x, i & 2 ? q.max.y : q.min.y, i & 4 ? q.max.z : q.min.z).applyMatrix4(m.matrixWorld); const x = a.x - X, z = a.z - Z; [x * c - z * s, a.y, x * s + z * c].forEach((v, k) => { lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); }); } });
  const size = o.userData.size as readonly number[] | undefined; if (hi[1]! < lo[1]! && size) { const y = e[13]!, [W, H, D] = size as [number, number, number], foot = Math.abs(y - floor) < Math.abs(y - H - floor) ? y : y - H; lo[0] = -W / 2; hi[0] = W / 2; lo[1] = foot; hi[1] = foot + H; lo[2] = -D; hi[2] = 0; }
  const u = (lo[0]! + hi[0]!) / 2, v = (lo[2]! + hi[2]!) / 2; return { x: X + u * c + v * s, z: Z - u * s + v * c, y: lo[1]!, top: hi[1]!, wide: hi[0]! - lo[0]!, deep: hi[2]! - lo[2]!, yaw };
}
/** What of a car one gets over is its bonnet: a mark as large as that, which lies across the car (see boxOf). Null for a van, whose nose is too high, and for what is no car. */
export function bonnetOf(car: unknown): Object3D | null {
  const c = car as { object?: Object3D; data?: { outline?: { from: number; to: number; half: readonly number[]; top: readonly number[] } } }, L = c?.data?.outline; if (!L || !c.object?.isObject3D) return null; const had = c.object.getObjectByName('over the bonnet'); if (had) return had;
  const slice = (L.to - L.from) / L.top.length, n = L.top.findIndex((y) => y > 0.985); if (n < 2) return null; const high = Math.max(...L.top.slice(0, n)), wide = Math.max(...L.half.slice(0, n)) * 2, o = new Object3D(), long = n * slice - 0.5; o.name = 'over the bonnet'; o.position.set(wide / 2, high, L.from + 0.15 + long / 2); o.rotation.y = Math.PI / 2; o.userData['size'] = [long, high, wide]; /* clear of the windscreen */ c.object.add(o); return o;
}
/** How far the ground he goes by is above the floor at this second. */
export function levelAt(L: Over['levels'], t: number): number { if (!L?.length) return 0; if (t <= L[0]![0]) return L[0]![1]; for (let i = 1; i < L.length; i++) { const [t1, y1] = L[i]!, [t0, y0] = L[i - 1]!; if (t < t1) { const u = (t - t0) / Math.max(1e-3, t1 - t0); return y0 + (y1 - y0) * u * u * (3 - 2 * u); } } return L[L.length - 1]![1]; }

/** Hands that lie on top of it while they carry him. */
class OnTop implements Worker {
  private readonly layer: Layer; private readonly when: NonNullable<Over['hands']>; private readonly B: ReturnType<typeof boxOf>; private readonly h: number; private readonly at = { left: new Vector3(), right: new Vector3() }; private readonly set = { left: false, right: false }; private readonly out = laid(); private readonly hold = hold(); gone = false;
  constructor(layer: Layer, when: NonNullable<Over['hands']>, B: ReturnType<typeof boxOf>, h: number) { this.layer = layer; this.when = when; this.B = B; this.h = h * RAD; }
  private share(s: 'left' | 'right'): number { const t = this.layer.t; let w = 0; for (const [a, b, side] of this.when) if (side === s) w = Math.max(w, swing((t - a + 0.16) / 0.16) * (1 - swing((t - b) / 0.2))); return this.gone ? 0 : w; }
  busy(s: 'left' | 'right'): boolean { return this.share(s) > 0.3; }
  hands(b: Body): void {
    for (const s of ['left', 'right'] as const) { const w = this.share(s); if (w < 0.003) { this.set[s] = false; continue; } const B = this.B, q = this.at[s];
      if (!this.set[s]) { b.jointAt(s === 'left' ? LEFT : RIGHT, q); if (this.when.some(([from, , side]) => side === s && this.layer.t >= from - 0.02)) this.set[s] = true; const c = Math.cos(B.yaw), n = Math.sin(B.yaw), x = q.x - B.x, z = q.z - B.z, u = clamp(x * c - z * n, 0.07 - B.wide / 2, B.wide / 2 - 0.07), v = clamp(x * n + z * c, 0.07 - B.deep / 2, B.deep / 2 - 0.07); q.set(B.x + u * c + v * n, B.top, B.z - u * n + v * c); } // where it comes down, there it stays
      const f = this.h + (s === 'left' ? -0.3 : 0.3), H = this.hold; H.at.copy(q); H.fingers.set(Math.sin(f), 0, -Math.cos(f)); H.palm.set(0, -1, 0); H.shape = 'flat'; H.turns = true; bring(b, H, s, this.out); b.put(s, this.out.at, this.out.turn, this.out.elbow, 0, w); }
  }
}
const UP = new Vector3(0, 1, 0), LEFT = J.leftHand!, RIGHT = J.rightHand!;

export class Crossing {
  /** He is over it, or in the middle of it: nothing pushes him, and no wall stops him. */ holds = false;
  private readonly p: Person; private readonly w: World3; private readonly clip: Clip; private readonly o: Over; private readonly hands: Hands; private readonly k: number;
  private readonly from: Vector3; private readonly h: number; private readonly high: number; private readonly base: number; private enter: number; private speed: number; private trip: { done: boolean; end(): void } | null = null; private lined = false; private deed: { done: boolean; layer: Layer } | null = null; private wait = 0; private off = [0, 0]; private slid = 0; private t = 0; private led = 0; private readonly free: boolean; private readonly box: ReturnType<typeof boxOf> | null; private top: OnTop | null = null; private readonly late: number; private readonly last = new Vector3();

  /** Where he has to begin, from the side that costs him the least way. A text: why it does not work here. */
  static plan(p: Person, w: World3, clip: Clip, o: Over, on: Object3D | Vector3 | null): { from: Vector3; h: number; high: number; base: number; box?: ReturnType<typeof boxOf>; t?: number } | string {
    const k = (p.body.proto.hip / clip.hip) * p.body.scale[0], me = p.position, [left, ahead] = o.at, floor = me.y;
    if (o.edge) { // down from where he stands: the edge is before him
      const way = ahead < 0 ? -1 : 1, s = Math.sin(p.heading * RAD) * way, c = -Math.cos(p.heading * RAD) * way; for (let l = 0.1; l < 3; l += 0.05) { const y = w.ground(me.x + s * l, me.z + c * l, floor + 0.3).y; if (floor - y < 0.2) continue; const high = floor - w.ground(me.x + s * (l + 0.35), me.z + c * (l + 0.35), floor + 0.3).y; if (o.high && (high < o.high[0] || high > o.high[1])) return `it goes ${high.toFixed(2)} m down there, and this is for ${o.high.join(' to ')} m`; const far = Math.abs(ahead) * k; let t = 0; if (l < far) for (; t < clip.seconds * 0.6; t += 1 / 60) { clip.root(t, clip.hip, r); if (Math.abs(r[1]!) * k >= far - l) break; } // so near the edge already: he leaves out the steps up to it
        return { from: new Vector3(me.x + s * (l - far), floor, me.z + c * (l - far)), h: p.heading, high, base: floor - high, t }; } return 'no edge is before him within 3 m';
    }
    const B = on && (on as Object3D).isObject3D ? boxOf(on as Object3D, floor) : on ? { x: (on as Vector3).x, z: (on as Vector3).z, y: (on as Vector3).y, top: (on as Vector3).y + o.size[1], wide: o.size[0], deep: o.size[2], yaw: -p.heading * RAD } : null; if (!B) return 'over what?';
    let high = B.top - floor; if (o.under) { const u = w.ray(a.set(B.x, floor + 0.12, B.z), UP, 3, { people: false }); high = u ? u.distance + 0.12 : B.y - floor > 0.5 ? B.y - floor : 3; } // of a barrier with posts only the bar counts
    if (o.high && (high < o.high[0] || high > o.high[1])) return `it is ${high.toFixed(2)} m high, and this is for ${o.high.join(' to ')} m`;
    let best: { from: Vector3; h: number; high: number; base: number; box: ReturnType<typeof boxOf> } | null = null, least = 1e9, why = 'there is no room before it or behind it'; const T = motionOf(clip), out = T.far * k; let past = 0; for (let t = 0; t < clip.seconds; t += 0.05) { clip.root(t, clip.hip, r); if (r[1]! >= ahead) { past = r[0]! * k; break; } } // metres to his left where he crosses it: hardly anybody goes quite straight
   
    for (let i = 0; i < 4; i++) { // his way leads along one of its four directions; h: the heading he has then
      const way = B.yaw + (i * Math.PI) / 2, fx = Math.sin(way), fz = Math.cos(way), deep = i % 2 ? B.wide : B.deep, wide = i % 2 ? B.deep : B.wide; if (o.along ? deep < wide : deep > o.size[2] + 0.5) { why = 'it is too deep to get over'; continue; } if (!o.along && wide < 0.3) continue; const h = 180 - way / RAD, lx = Math.cos(way), lz = -Math.sin(way), room = o.along ? 0 : Math.max(0, wide / 2 - 0.4), side = o.along ? -left * k : clamp((me.x - B.x) * lx + (me.z - B.z) * lz, -room - past, room - past); // he keeps to where he comes from as long as there is wall enough on both sides of him
      const x = B.x + lx * side - fx * ahead * k, z = B.z + lz * side - fz * ahead * k, g = w.ground(x, z, floor + 0.4), e = w.ground(x + fx * out, z + fz * out, floor + 0.4); if (g.none || Math.abs(g.y - floor) > 0.3 || w.beside(a.set(x, g.y + 0.5, z)) || e.none || Math.abs(e.y - floor) > 0.5 || w.beside(a.set(x + fx * out, e.y + 0.5, z + fz * out))) continue;
      const cost = Math.hypot(x - me.x, z - me.z) + Math.abs(half(h - p.heading)) * 0.012; if (cost < least) { least = cost; best = { from: new Vector3(x, g.y, z), h: half(h), high, base: g.y, box: B }; }
    }
    return best ?? why;
  }

  /** `plan` null: over nothing at all, only the recording begins in the middle of a run: he takes a run-up straight ahead, if he does not run already. */
  constructor(p: Person, w: World3, clip: Clip, o: Over, plan: { from: Vector3; h: number; high: number; base: number; box?: ReturnType<typeof boxOf>; t?: number } | null, hands: Hands, pace: number) {
    this.box = plan?.box ?? null; this.late = plan?.t ?? 0;
    this.free = !plan; plan ??= { from: p.position.clone(), h: p.heading, high: 0, base: p.position.y };
    this.p = p; this.w = w; this.clip = clip; this.o = o; this.hands = hands; this.from = plan.from; this.h = plan.h; this.high = plan.high; this.base = plan.base; this.k = (p.body.proto.hip / clip.hip) * p.body.scale[0];
    // Where in the recording he is as fast as he comes, before he takes off.
    const first = o.levels?.find((q, i) => i > 0 && Math.abs(q[1] - o.levels![0]![1]) > 0.02), i = first ? o.levels!.indexOf(first) - 1 : 0, off = o.takes ?? (first ? o.levels![i]![0] : clip.seconds * 0.3), v = (t: number): number => { clip.root(t, clip.hip, r); const x = r[0]!, z = r[1]!; clip.root(Math.min(clip.seconds, t + 0.12), clip.hip, r); return Math.hypot(r[0]! - x, r[1]! - z) / 0.12; };
    let t = 0, best = 0, at = 0; for (t = 0; t < off - 0.25; t += 0.05) { const s = v(t); if (s > best) { best = s; at = t; } if (s * this.k >= pace * 0.92) { at = t; best = s; break; } } this.enter = best > 0.7 ? at : 0; this.speed = this.enter || v(0) > 1 ? Math.max(0.9, best * this.k) : 0;
    if (this.free) { this.enter = 0; this.speed = v(0) * this.k; return; }
    const far = Math.hypot(p.position.x - this.from.x, p.position.z - this.from.z); if (o.edge || !this.speed || (far < 1.3 && p.speed < 0.6 && v(0) < 1) || !this.room(this.run)) { this.speed = 0; this.enter = 0; }
  }
  /** Metres before the entry at which he has to be on his line: a double step to get his feet right, and a little. */
  private get run(): number { return this.speed > 2.2 ? 3 : 1.9; }
  private spot(t: number, back = 0): Vector3 { this.clip.root(t, this.clip.hip, r); const s = Math.sin(this.h * RAD), c = -Math.cos(this.h * RAD), z = r[1]! * this.k - back, x = r[0]! * this.k; return new Vector3(this.from.x + s * z - -c * x, this.from.y, this.from.z + c * z - s * x); }
  private room(back: number): boolean { const q = this.spot(this.enter, back), e = this.spot(this.enter), g = this.w.ground(q.x, q.z, this.from.y + 0.4); return !g.none && Math.abs(g.y - this.from.y) < 0.15 && !this.w.beside(a.set(q.x, g.y + 0.5, q.z)) && this.w.sees(a.set(q.x, q.y + 0.45, q.z), b.set(e.x, e.y + 0.45, e.z)); }

  /** Goes on by a step. False: it is over. */
  step(dt: number): boolean {
    const p = this.p, x = p.position; this.t += dt; if (!p.alive || this.t > 40) { this.stop(); return false; }
    if (this.deed) {
      const L = this.deed.layer; if (this.slid < 1) { const was = this.slid; this.slid = Math.min(1, this.slid + dt / 0.45); x.x += this.off[0]! * (this.slid - was); x.z += this.off[1]! * (this.slid - was); p.turnsBy(this.off[2]! * (this.slid - was), dt); }
      this.height(L); p.velocity.set((x.x - this.last.x) / dt, 0, (x.z - this.last.z) / dt); this.last.copy(x); if (this.led > 0) { this.led = Math.max(0, this.led - dt / 0.2); p.body.led = this.led * this.led * (3 - 2 * this.led); } if (!this.deed.done) return true; this.stop(); return false;
    }
    if (this.free) { this.trip ??= this.hands.go(new Vector3(x.x + Math.sin(this.h * RAD) * 14, x.y, x.z - Math.cos(this.h * RAD) * 14), 0.5, this.speed, true); if (this.trip.done || this.t > 6) { this.stop(); return false; } if (p.speed > this.speed * 0.8 && this.hands.meets(this.clip, 0, null, dt)) this.begin(0, true, x, dt); return true; }
    if (this.speed) {
      const e = this.spot(this.enter), s = Math.sin(this.h * RAD), c = -Math.cos(this.h * RAD), dx = e.x - x.x, dz = e.z - x.z, D = dx * s + dz * c, side = Math.abs(dx * c - dz * s), turned = Math.abs(half(p.heading - this.h));
      if (!this.lined && ((D > this.run * 0.75 && side < 0.12 && turned < 14) || (this.trip?.done && Math.hypot(dx, dz) < this.run + 1))) { this.lined = true; this.trip = this.hands.go(this.spot(this.enter, -1), 0.05, this.speed, true); }
      if (!this.lined) { if (!this.trip) { const back = D < this.run * 0.75; /* too near: he walks back to where there is room for a run-up, stands, and turns round */ this.trip = this.hands.go(this.spot(this.enter, this.run + 0.35), back ? 0.2 : 0.4, back && p.speed < 1.6 ? 1.35 : Math.max(this.speed, Math.min(3.6, p.speed)), !(back && p.speed < 1.6)); } else if (this.trip.done) { this.speed = 0; this.trip = null; } return true; }
      if (D < -0.25 || side > 0.45 || this.trip!.done) { this.trip!.end(); this.trip = null; this.speed = 0; this.enter = 0; return true; } // he has missed it: from a stand, then
      if (side < 0.3 && turned < 20 && this.hands.meets(this.clip, this.enter, D, dt, this.speed)) this.begin(this.enter, true, e, dt); return true;
    }
    if (this.late) { this.begin(this.late, false, x); return true; }
    if (!this.trip && !this.wait && Math.hypot(this.from.x - x.x, this.from.z - x.z) > 0.34) { this.trip = this.hands.go(this.from, 0.12, 1.3, false); return true; } if (this.trip && !this.trip.done) return true;
    if (Math.hypot(this.from.x - x.x, this.from.z - x.z) > 0.7) { this.stop(); return false; }
    if (!this.wait) this.hands.put(this.from, this.h); this.wait += dt; if (this.wait > 2.6 || (this.wait > 0.3 && Math.abs(half(p.heading - this.h)) < 5 && p.speed < 0.1)) this.begin(0, false, this.from); return true;
  }
  /** How high he goes, and how much of it the recording has in his hips. */
  private height(L: Layer): void { const p = this.p; const o = this.o, level = levelAt(o.levels, L.t), sc = p.body.scale[1], up = o.levels ? (level / Math.max(0.05, o.size[1])) * this.high : 0, by = (level * p.body.proto.hip) / this.clip.hip; if (o.levels || !this.free) p.position.y = this.base + up; p.body.over = this.free ? null : o.under ? { layer: L, by: 0, up: 0, high: 9, real: 9 } : { layer: L, by, up, high: (o.size[1] * p.body.proto.hip * sc) / this.clip.hip, real: this.high }; }
  private begin(t: number, runs: boolean, at: Vector3, dt = 0): void { const p = this.p; this.trip?.end(); if (runs) p.position.addScaledVector(p.velocity, dt); /* he goes on in this step as well */ this.off = [at.x - p.position.x, at.z - p.position.z, runs || this.free ? 0 : half(this.h - p.heading)]; this.holds = true; if (runs && !this.free) p.turnsBy(half(this.h - p.heading), 1); this.deed = this.hands.begin(t, runs); this.led = runs ? 1 : p.body.striding; p.body.led = this.led; this.height(this.deed.layer); this.last.copy(p.position); if (this.o.hands && this.box) { this.top = new OnTop(this.deed.layer, this.o.hands, this.box, this.h); p.body.workers.push(this.top); } }
  /** Nothing holds him up any more. */
  stop(): void { this.trip?.end(); if (this.holds && this.p.body.led === 0) this.p.body.led = null; this.holds = false; if (!this.deed?.done || levelAt(this.o.levels, 1e9) < 0.05) this.p.body.over = null; /* he is up on it: while the recording fades out of him it still carries its height in his hips; the body forgets it then (body.ts) */ const w = this.p.body.workers, i = this.top ? w.indexOf(this.top) : -1; if (i >= 0) w.splice(i, 1); this.top = null; }
}
