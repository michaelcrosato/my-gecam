import { BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { type Closed, type Grasp, grasp, type HandSkin, Hold, knob, mirrored, mix, relaxed, ring } from './grip.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), ease = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** A steering wheel as hands feel it, in its own space: X right, Y up, Z towards the driver. */
export interface Rim { /** Middle of the tube, its section across and along the axis, and how far it lies before the hub's plane. */ ring: number; a: number; b: number; z: number; /** Where spokes meet its inner side, in steps of two degrees from the right, upwards. */ spokes: boolean[] }

/** Measures a wheel from its triangles (space of the wheel). */
export function rimOf(g: BufferGeometry): Rim {
  const P = g.attributes.position, I = g.index!, n = P.count, r = (i: number) => Math.hypot(P.getX(i), P.getY(i)); let R = 0; for (let i = 0; i < n; i++) R = Math.max(R, r(i));
  // The section at the top, where no spoke is.
  let r0 = 9, r1 = 0, z0 = 9, z1 = -9; for (let i = 0; i < n; i++) { const a = Math.atan2(P.getY(i), P.getX(i)) / RAD, q = r(i); if (Math.abs(a - 90) > 12 || q < R - 0.05) continue; r0 = Math.min(r0, q); r1 = Math.max(r1, q); z0 = Math.min(z0, P.getZ(i)); z1 = Math.max(z1, P.getZ(i)); }
  if (r1 <= r0) { r0 = R - 0.026; r1 = R; z0 = -0.013; z1 = 0.013; }
  const mid = (r0 + r1) / 2, a = (r1 - r0) / 2, spokes: boolean[] = Array(180).fill(false);
  const lo = mid - a - 0.024, hi = mid - a - 0.004; for (let t = 0; t < I.count; t += 3) {
    const [p, q, s] = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], side = (i: number, j: number) => Math.hypot(P.getX(i) - P.getX(j), P.getY(i) - P.getY(j)); if (Math.max(r(p), r(q), r(s)) <= lo || Math.min(r(p), r(q), r(s)) - Math.max(side(p, q), side(q, s), side(s, p)) >= hi) continue; // nothing of it is where spokes meet the rim
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6 - i; j++) { const u = i / 6, v = j / 6, w = 1 - u - v, x = P.getX(p) * w + P.getX(q) * u + P.getX(s) * v, y = P.getY(p) * w + P.getY(q) * u + P.getY(s) * v, d = Math.hypot(x, y); if (d > lo && d < hi) spokes[Math.floor(((Math.atan2(y, x) / RAD + 360) % 360) / 2)] = true; }
  }
  return { ring: mid, a: a + 0.0004, b: (z1 - z0) / 2 + 0.0004, z: (z0 + z1) / 2, spokes };
}
/** A round rim over the few corners the model has: this is what the hands touch and what fills the picture in front of the driver. */
function rimMesh(m: Rim, old: BufferGeometry): BufferGeometry {
  // Its colour comes from the old rim's section at the top, all round: near the spokes the old corners belong to something else.
  const N = 72, S = 14, p: number[] = [], nor: number[] = [], uv: number[] = [], I: number[] = [], P = old.attributes.position, U = old.attributes.uv, top: number[] = []; for (let i = 0; i < P.count; i++) if (Math.hypot(P.getX(i), P.getY(i)) > m.ring - m.a * 1.1 && Math.abs(Math.atan2(P.getY(i), P.getX(i)) / RAD - 90) < 14) top.push(i);
  const like = Array.from({ length: S + 1 }, (_, k) => { const s = (k / S) * 2 * Math.PI, d = m.ring + Math.cos(s) * m.a, z = m.z + Math.sin(s) * m.b; let best = 9, at = top[0] ?? 0; for (const q of top) { const e = (Math.hypot(P.getX(q), P.getY(q)) - d) ** 2 + (P.getZ(q) - z) ** 2; if (e < best) { best = e; at = q; } } return at; });
  for (let i = 0; i <= N; i++) for (let k = 0; k <= S; k++) { const t = (i / N) * 2 * Math.PI, s = (k / S) * 2 * Math.PI, d = m.ring + Math.cos(s) * m.a, nx = Math.cos(s) / m.a, nz = Math.sin(s) / m.b, l = Math.hypot(nx, nz); p.push(Math.cos(t) * d, Math.sin(t) * d, m.z + Math.sin(s) * m.b); nor.push((Math.cos(t) * nx) / l, (Math.sin(t) * nx) / l, nz / l); uv.push(U ? U.getX(like[k]) : 0, U ? U.getY(like[k]) : 0); if (i < N && k < S) { const q = i * (S + 1) + k; I.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(I); return g;
}
/** A steering wheel taken apart, in its own space: how it feels, its hub and spokes, and a round rim in place of the old one. */
export interface Wheel { rim: Rim; hub: BufferGeometry; ring: BufferGeometry }
export function wheelOf(g: BufferGeometry, at: readonly number[], axis: readonly number[]): Wheel {
  const c = g.clone(), q = facing(axis).invert(), p = c.attributes.position as BufferAttribute, n = c.attributes.normal as BufferAttribute, v = new Vector3(), o = new Vector3(at[0], at[1], at[2]); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(o).applyQuaternion(q); p.setXYZ(i, v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyQuaternion(q); n.setXYZ(i, v.x, v.y, v.z); }
  const rim = rimOf(c), I = c.index!, tube = (i: number): boolean => Math.hypot(p.getX(i), p.getY(i)) > rim.ring - rim.a * 1.2 && Math.abs(p.getZ(i) - rim.z) < rim.b * 1.4, left: number[] = []; for (let t = 0; t < I.count; t += 3) { const k = [I.getX(t), I.getX(t + 1), I.getX(t + 2)]; if (!k.every(tube)) left.push(...k); }
  const round = rimMesh(rim, c); c.setIndex(left); return { rim, hub: c, ring: round };
}
/** Turns the wheel's own Z along its axis in the car. */
export const facing = (axis: readonly number[]): Quaternion => new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(axis[0], axis[1], axis[2]).normalize());

/** Ways to hold a rim: how far the palm is turned from its outer side towards the driver, and how much the fingers point along it. A hand is always between two of them: it rolls round the rim, so that the wrist stays straight wherever the wheel carries it. */
export const WAYS = [[-40, 4], [-20, 14], [0, 28], [20, 30], [40, 30], [60, 26]] as const;
const whole = (...x: number[]): string => x.map((v) => Math.round(v * 1e4)).join(' ');
/** A right hand on the rim at three o'clock. */
export function onRim(skin: HandSkin, m: Rim, way: number): Grasp {
  return grasp(skin, `rim ${whole(m.ring, m.a, m.b)} ${way}`, () => { const [turned, tilt] = WAYS[way], up = new Vector3(0, 1, 0); return new Hold(skin, ring(m.ring, m.a, m.b)).place(new Vector3(m.ring, 0, 0), up, new Vector3(Math.cos(turned * RAD), 0, Math.sin(turned * RAD)), tilt * RAD).fingers().thumb(up, new Vector3(-0.45, 0, 0.9)); });
}
/** The knob of a gear lever as hands feel it. */
export const knobOf = (r: number) => knob(r, r * 1.15, 0.007);
/** A right hand on it, from above and a little behind: the palm on top, the fingers over the far side. */
export function onKnob(skin: HandSkin, r: number): Grasp {
  return grasp(skin, `knob ${whole(r)}`, () => new Hold(skin, knobOf(r)).place(new Vector3(0, 0, 0), new Vector3(-0.92, -0.1, -0.35), new Vector3(0.1, 0.96, 0.2), 0, 0.07, 0.002).fingers().thumb(new Vector3(-0.2, -0.45, -0.85), new Vector3(-0.95, 0.1, 0.1), { along: 14, side: 26 }));
}

/** What suits the arms in one car: the way to hold the rim at each place, for both hands, from 90 degrees below a quarter to three upwards in steps of 15; and how the hand lies on the knob. */
export interface Ease { roll: number[][]; knob: number }
/** What one hand does right now. Angles are those of a right hand: 0 to the right, 90 at the top; a left hand's are mirrored. */
interface One { at: number; /** Moving on along the rim: how far it is with that, from where, to where. */ u: number; from: number; to: number; time: number; idle: number; /** How much the rim runs through it. */ slip: number; /** At the lever: seconds. */ shift: number }
/** Where a gear lever stands: the middle of its knob, its foot, and the size of the knob. */
export interface Lever { knob: [number, number, number]; foot: [number, number, number]; r: number }
/** Seconds at the lever, and for the fingers to close on it. */
const STAY = 0.36, CLOSE = 0.07;

/**
 * The hands of a driver. They hold the rim and turn with it. When it carries one of them too far, that hand loosens, slides back along the rim and
 * closes again, while the other holds; when the rim runs faster than hands can follow it runs through them. One of them changes gear.
 */
export class DriversHands {
  /** Left and right: where the hand is (space of the car) and how it is closed. */
  readonly hand = [new Matrix4(), new Matrix4()] as const; readonly closed: readonly [Closed, Closed] = [relaxed(0), relaxed(0)];
  /** How the lever leans, radians, forwards and to the right. */
  readonly lean = { forward: 0, right: 0 };
  /** Where they rest, degrees above a quarter to three. */
  readonly home: number;
  private skin: HandSkin; private rim: Rim; private lever: Lever | null; private inner: 0 | 1; private one: [One, One]; private base = new Matrix4(); private last: number | null = null; private speed = 0; private gear = 1; private ways: { q: Quaternion; p: Vector3; closed: Closed }[] = []; private top: Grasp | null = null;
  private ease: Ease; private go = 0.24; private back = 0.28;
  /** `at` and `axis`: the wheel in the car. `inner`: the hand next to the lever, 0 left, 1 right. */
  constructor(skin: HandSkin, rim: Rim, at: readonly number[], axis: readonly number[], inner: 0 | 1, lever: Lever | null) {
    this.skin = skin; this.rim = rim; this.lever = lever; this.inner = inner; this.base.compose(new Vector3(at[0], at[1], at[2]), facing(axis), new Vector3(1, 1, 1));
    // As near to a quarter to three as the spokes leave room for four fingers; rather above them than below.
    let best = 22, least = 1e9; for (let a = -8; a <= 62; a += 2) { const c = (a < 20 ? (20 - a) * 1.4 : a - 20) + (this.spokes(0, a, 0) + this.spokes(1, a, 0)) * 12; if (c < least) { least = c; best = a; } } this.home = best;
    const make = (): One => ({ at: best, u: 1, from: best, to: best, time: 0.4, idle: 0, slip: 0, shift: -1 }), plain = Array.from({ length: 14 }, (_, i) => clamp(2 + (i * 15 - 95) / 32, 0, WAYS.length - 1)); this.one = [make(), make()];
    // How long the hand is on its way to the lever, there and back.
    if (lever) { const far = V0.set((inner ? 1 : -1) * rim.ring * Math.cos(best * RAD), rim.ring * Math.sin(best * RAD), rim.z).applyMatrix4(this.base).distanceTo(V1.set(...lever.knob)); this.go = clamp(0.09 + far * 0.45, 0.2, 0.42); this.back = this.go * 1.15; }
    this.ease = { roll: [plain, plain], knob: 0 };
  }
  private stale = true; private shown = 9; /** Whether `feel` has been called. */ felt = false;
  /** Another pair of hands takes over, where these are. */
  wear(skin: HandSkin): void { if (skin.kind !== this.skin.kind) { this.ways.length = 0; this.top = null; this.stale = true; } this.skin = skin; }
  /** `wrist` says how far a wrist would bend with the hand there (space of the car): finds how the hands have to roll round the rim, and lie on the knob, to keep it straight. Gives the result for others with the same arms in the same car. */
  feel(wrist: ((side: 0 | 1, m: Matrix4) => number) | Ease): Ease {
    this.felt = this.stale = true; if (typeof wrist !== 'function') return (this.ease = wrist); const old = this.ease.roll[0], last = WAYS.length - 1;
    const roll = ([0, 1] as const).map((side) => { const raw = old.map((usual, i) => { let best = usual, least = 1e9; for (let w = 0; w <= last; w += 0.5) { this.pose(side, i * 15 - 90, w, 0, M0, null); const b = wrist(side, M0), c = b * b + 0.004 * (w - usual) ** 2; if (c < least) { least = c; best = w; } } return best; }); for (let n = 0; n < 2; n++) for (let i = 1, was = raw[0]; i < raw.length - 1; i++) { const now = raw[i]; raw[i] = (was + 2 * now + raw[i + 1]) / 4; was = now; } return raw; });
    let knob = 0, least = 1e9; if (this.lever) for (let y = -70; y <= 70; y += 10) { const b = wrist(this.inner, this.onLever(y, 0, M0)), c = b * b + (y / 260) ** 2; if (c < least) { least = c; knob = y; } } return (this.ease = { roll, knob });
  }
  private wayAt(side: 0 | 1, a: number): number { const x = clamp((a + 90) / 15, 0, 12.999), i = Math.floor(x), r = this.ease.roll[side]; return r[i] + (r[i + 1] - r[i]) * (x - i); }
  private hold(k: number): { q: Quaternion; p: Vector3; closed: Closed } { let w = this.ways[k]; if (!w) { const g = onRim(this.skin, this.rim, k), q = new Quaternion().setFromRotationMatrix(g.hand), p = new Vector3().setFromMatrixPosition(g.hand); p.x -= this.rim.ring; this.ways[k] = w = { q, p: p.applyQuaternion(q.clone().invert()), closed: g.closed }; } return w; }
  /** A hand on the rim at an angle, held in a way (or between two), `lift` metres off it. Space of the car. */
  private pose(side: 0 | 1, a: number, way: number, lift: number, out: Matrix4, c: Closed | null): Matrix4 {
    const i = Math.min(Math.floor(way), WAYS.length - 2), f = way - i, A = this.hold(i), B = this.hold(i + 1); Q0.slerpQuaternions(A.q, B.q, f); V0.lerpVectors(A.p, B.p, f); V0.y += lift; V0.applyQuaternion(Q0); V0.x += this.rim.ring; if (c) mix(A.closed, B.closed, f, c);
    M1.makeRotationZ(a * RAD); M1.elements[14] = this.rim.z; out.compose(V0, Q0, ONE).premultiply(M1); if (side === 0) mirrored(out, out); return out.premultiply(this.base);
  }
  /** How many spokes are in the way of the fingers there, with the wheel turned by so many degrees. */
  private spokes(side: 0 | 1, a: number, turn: number): number { const at = (side ? a : 180 - a) - turn; let n = 0; for (let q = -12; q <= 12; q += 2) if (this.rim.spokes[Math.floor((((at + q) % 360) + 360) % 360 / 2)]) n++; return n; }
  /** The nearest place without. */
  private clear(side: 0 | 1, a: number, turn: number): number { let best = a, least = 1e9; for (let d = -18; d <= 18; d += 3) { const c = this.spokes(side, a + d, turn) * 5 + Math.abs(d); if (c < least) { least = c; best = a + d; } } return best; }

  /** One picture: `turn` is how far the wheel is turned, radians, against the clock; `shifting`: a gear is changed now, `gear` is the one it goes to. False when nothing moved. */
  step(turn: number, dt: number, shifting: boolean, gear: number): boolean {
    const go = this.go, back = this.back, all = go + STAY + back, d = (turn - (this.last ?? turn)) / RAD; this.last = turn; if (dt > 0) this.speed += (d / dt - this.speed) * Math.min(1, dt * 14);
    const fast = Math.abs(this.speed), h = this.home, lo = h - 68, hi = Math.max(h + 26, 66), L = this.lever; let moved = this.stale; this.stale = false; // each hand keeps to its own half, or they would meet at the top
    if (L) { const o = this.one[this.inner]; if (shifting) { if (o.shift < 0) o.shift = 0; else if (o.shift > go + STAY) o.shift = go * (1 - (o.shift - go - STAY) / back); else o.shift = Math.min(o.shift, go + CLOSE); } this.gear = gear; }
    for (const side of [0, 1] as const) {
      const o = this.one[side], other = this.one[1 - side], t = side ? d : -d; if (o.u < 1 || o.shift >= 0) moved = true; let slip = 0;
      if (o.shift >= 0) { o.shift += dt; if (o.shift > all) o.shift = -1; }
      if (o.u < 1) { if (o.u < 0.16) o.from = clamp(o.from + t, lo - 18, hi + 9); o.u = Math.min(1, o.u + dt / o.time); if (o.u > 0.8) o.to = clamp(o.to + t, lo - 18, hi + 9); if (o.u >= 1) o.at = o.to; continue; }
      if (o.shift >= 0) { if (o.shift > go && o.shift < go + STAY) o.at = clamp(o.at, h - 20, h + 24); else o.at = clamp(o.at + t, lo - 18, hi + 9); continue; } // comes back to about where it was
      o.at += t; if (o.at > hi + 9) { o.at = hi + 9; slip = 1; } else if (o.at < lo - 18) { o.at = lo - 18; slip = 1; } if (o.slip > 0.01 || slip) moved = true; o.slip += (slip - o.slip) * Math.min(1, dt * 12);
      const calm = Math.abs(turn) < 14 * RAD && fast < 12 && Math.abs(o.at - h) > 14; o.idle = calm ? o.idle + dt : 0;
      const want = fast > 520 ? null : o.at > hi ? h - 44 : o.at < lo ? hi - 12 : o.idle > 0.7 ? h : null; if (want === null || other.u < 1 || other.shift >= 0) continue; // one at a time, and nobody takes hold of a wheel that runs faster
      o.time = o.idle > 0.7 ? 0.45 : clamp((Math.abs(want - o.at) * RAD * this.rim.ring) / 1.1, 0.24, 0.42); o.to = this.clear(side, want, turn / RAD + this.speed * o.time * 0.8); o.u = 0; o.from = o.at; o.idle = 0;
    }
    // ---- the lever goes where the gear is, when a hand is on it
    if (L) { const s = this.one[this.inner].shift, g = this.gear, f = g === 0 ? 0 : g < 0 ? -1 : g % 2 ? 1 : -1, r = g === 0 ? 0 : g < 0 ? 1.4 : ((g - 1) >> 1) - 1, k = s < 0 ? 1 : s > go + STAY - CLOSE ? 0 : Math.min(1, dt * 22 * ease((s - go - CLOSE * 0.7) / 0.08)); this.lean.forward += (f * 0.16 - this.lean.forward) * k; this.lean.right += (r * 0.09 - this.lean.right) * k; }
    if (!moved && Math.abs(turn - this.shown) < 0.002) return false; this.shown = turn; // half a millimetre at the rim
    for (const side of [0, 1] as const) {
      const o = this.one[side], out = this.hand[side], c = this.closed[side];
      if (o.u < 1) { // it feeds the rim: loose round it, a finger's breadth off, never away from it
        const u = o.u, k = ease((u - 0.12) / 0.76), loose = ease(u / 0.2) * (1 - ease((u - 0.8) / 0.2)), lift = 0.004 * ease((u - 0.06) / 0.18) * (1 - ease((u - 0.76) / 0.18)), a = o.from + (o.to - o.from) * k; this.pose(side, a, this.wayAt(side, a), lift, out, c); mix(c, LOOSE, 0.3 * loose, c, 0);
      } else { this.pose(side, o.at, this.wayAt(side, o.at), o.slip * 0.003, out, c); if (o.slip > 0.01) mix(c, LOOSE, 0.2 * o.slip, c, 0); }
      if (o.shift < 0 || !L) continue;
      // To the lever and back: the fingers open before the hand leaves the rim, it comes towards the driver and round the outside on its way, and closes on the knob once it is there. Nothing is dragged through anything.
      const s = o.shift, t = s < go ? s / go : s > go + STAY ? (all - s) / back : 1, k = ease((t - 0.2) / 0.8), w = this.onTop(), grip = ease((s - go) / CLOSE) * (1 - ease((s - go - STAY + CLOSE) / CLOSE));
      mix(c, OPEN, ease(t / 0.22), c, ease((t - (this.wayAt(side, o.at) > 2 ? 0.24 : 0.15)) / 0.22)); if (grip) mix(c, w.closed, grip, c);
      off(out, 0.03 * ease(t / 0.2)); this.onLever(this.ease.knob, 0.02 * (1 - ease((t - 0.72) / 0.28)), M2); if (t < 1) blend(out, M2, k, ease((t - 0.42) / 0.5), out); else out.copy(M2); const bow = Math.sin(Math.PI * k ** 0.6) * 0.09, B = this.base.elements; for (let n = 0; n < 3; n++) out.elements[12 + n] += (B[8 + n] + B[n] * (side ? 1 : -1)) * bow;
    }
    return true;
  }
  private onTop(): Grasp { return (this.top ??= onKnob(this.skin, this.lever!.r)); }
  /** The hand on the knob, turned about it by some degrees, `lift` metres off it. */
  private onLever(turned: number, lift: number, out: Matrix4): Matrix4 { out.copy(this.onTop().hand); if (this.inner === 0) mirrored(out, out); off(out, lift).premultiply(M1.makeRotationY(turned * RAD)); return out.premultiply(this.stick(M3)); }
  /** Middle of the knob and how it leans, in the space of the car. */
  stick(out: Matrix4): Matrix4 { const L = this.lever!; Q0.setFromEuler(EUL.set(-this.lean.forward, 0, -this.lean.right)); V0.set(L.knob[0] - L.foot[0], L.knob[1] - L.foot[1], L.knob[2] - L.foot[2]).applyQuaternion(Q0).add(V1.set(L.foot[0], L.foot[1], L.foot[2])); return out.compose(V0, Q0, ONE); }
  /** What each hand does, for tests: on the rim (closed round it), moving on along it, or away at the lever. */
  doing(side: 0 | 1): 'holds' | 'moves' | 'away' | 'shifts' { const o = this.one[side], go = this.go; return o.shift >= 0 ? (o.shift >= go + CLOSE && o.shift <= go + STAY - CLOSE ? 'shifts' : 'away') : o.u < 1 || o.slip > 0.05 ? 'moves' : 'holds'; }
}
const LOOSE = relaxed(0.8), OPEN = relaxed(0.45), EUL = new Euler(), M0 = new Matrix4(), M1 = new Matrix4(), M2 = new Matrix4(), M3 = new Matrix4(), Q0 = new Quaternion(), Q1 = new Quaternion(), V0 = new Vector3(), V1 = new Vector3(), V2 = new Vector3(), ONE = new Vector3(1, 1, 1);
/** Moves a hand away from what it holds, in the direction of its back. */
function off(m: Matrix4, by: number): Matrix4 { if (by) { const e = m.elements; e[12] += e[4] * by; e[13] += e[5] * by; e[14] += e[6] * by; } return m; }
function blend(a: Matrix4, b: Matrix4, k: number, turn: number, out: Matrix4): void { a.decompose(V0, Q0, V2); b.decompose(V1, Q1, V2); out.compose(V0.lerp(V1, k), Q0.slerp(Q1, turn), ONE); }
