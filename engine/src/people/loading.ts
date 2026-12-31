import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { fail } from '../core/errors.ts';
import type { Car } from '../vehicles/car.ts';
import { BOOTS } from '../vehicles/boots.ts';
import type { CarDoor } from '../vehicles/doors.ts';
import { frameOf, inside, lies, loadOf, placeFor, stow, TURNED } from '../vehicles/luggage.ts';
import type { Act } from './moves/kinds.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';

/** A thing that goes a way of its own while his hands are on it: into the boot of a car. `at`: where it is at that second; `m` comes as he would have it in his arms (the middle of it, its long side across, in the world) and goes as it shall be; says how high it is then, for it may be on its side. `back`: so far behind its middle his hands are, metres: who pushes something in has them at its near end. `is`: there it is now, hands and all. crate.ts asks it. */
export interface Haul { readonly back: number; at(t: number, m: Matrix4): number; is(t: number, m: Matrix4): void }
/** With it in his arms: bends over the edge, puts it down, pushes it in, lets go, stands up. And: bends down to it, draws it towards him, lifts it out. Made for a floor at the height of a car's; seconds of the two recordings. */
const INTO: Act = { m: 'work_boot_in', heeds: true, crate: true, sounds: [[1.32, 'put'], [1.5, 'box_handling', 0.6]], about: '' }, OUT_OF: Act = { m: 'work_boot_out', heeds: true, crate: true, sounds: [[0.95, 'box_handling'], [1.4, 'effort', 0.4]], about: '' };
const DOWN = 1.34, PUSH = 1.46, IN = 2.06, UP = 2.95, HAS = 0.95, NEAR = 1.36, HIS = 2.2;
/** Metres: from his hips to the end of the car, and as far as he puts something down. */
const STAND = 0.2, REACH = 0.58, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), one = new Vector3(1, 1, 1);
type P3 = [x: number, y: number, z: number];
/** A way through some places at their seconds that stops at none but the last; the first and the last hold. */
function along(keys: readonly (readonly [t: number, at: P3])[], t: number, out: Vector3): Vector3 {
  const n = keys.length; if (t <= keys[0]![0]) return out.set(...keys[0]![1]); if (t >= keys[n - 1]![0]) return out.set(...keys[n - 1]![1]); let i = 0; while (keys[i + 1]![0] < t) i++; const [ta, a] = keys[i]!, [tb, b] = keys[i + 1]!, u = (t - ta) / (tb - ta), v = [0, 1, 2].map((k) => {
    const s = (j: number): number => { if (j <= 0 || j >= n - 1) return 0; const [t0, p] = keys[j - 1]!, [t1, q] = keys[j]!, [t2, r] = keys[j + 1]!, x = (q[k]! - p[k]!) / (t1 - t0), y = (r[k]! - q[k]!) / (t2 - t1); return x * y <= 0 ? 0 : (2 * x * y) / (x + y); }, h = tb - ta, m0 = s(i) * h, m1 = s(i + 1) * h, u2 = u * u, u3 = u2 * u; return a[k]! * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + b[k]! * (3 * u2 - 2 * u3) + m1 * (u3 - u2);
  }); return out.set(v[0]!, v[1]!, v[2]!);
}
const p1 = new Vector3(), p2 = new Vector3(), s1 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), T = new Matrix4(), TIP = new Matrix4();
/** The thing on its way: `path` in the car's own space, `counts` how much that holds against his arms at a second, `tips` how far it is on its side. */
class Carried implements Haul {
  /** His hands have let go of it, or have it for good: from now on it is somebody else's. */ over = false; /** The second of the recording. */ t = 0; back = 0;
  private readonly o: Object3D; readonly inv: Matrix4; private readonly car: Car; private readonly path: readonly (readonly [number, P3])[]; private readonly counts: (t: number) => number; private readonly tips: (t: number) => number; private readonly high: readonly [number, number]; /** How far it is pushed in or drawn out, from where to where in seconds, and how far from its middle its near end is. */ private readonly push: readonly [from: number, to: number, end: number];
  constructor(o: Object3D, frame: Matrix4, car: Car, path: readonly (readonly [number, P3])[], counts: (t: number) => number, tips: (t: number) => number, high: readonly [number, number], push: readonly [number, number, number]) { this.push = push; this.o = o; this.inv = frame.clone().invert(); this.car = car; this.path = path; this.counts = counts; this.tips = tips; this.high = high; }
  at(t: number, m: Matrix4): number { this.t = t; const [t0, t1, end] = this.push; this.back = end * swing((t - t0) / (t1 - t0)); const k = this.counts(t); if (k > 0) { const c = this.car.object; along(this.path, t, p2).applyQuaternion(c.quaternion).add(c.position); q2.copy(c.quaternion).multiply(TURNED); m.decompose(p1, q1, s1); m.compose(p1.lerp(p2, k), q1.slerp(q2, k), one); } const u = this.tips(t); return this.high[0] + (this.high[1] - this.high[0]) * u; }
  is(t: number, m: Matrix4): void { const { o } = this; if (this.over || o.parent === this.car.object) return; T.copy(m).multiply(TIP.makeRotationX((-Math.PI / 2) * this.tips(t))).multiply(this.inv).decompose(p1, q1, s1); o.position.copy(p1); o.quaternion.copy(q1); o.updateMatrixWorld(true); }
}

/** What of a person this needs beyond what everybody may ask of him. */
export interface Porter {
  /** In both arms, whatever handle it has. */ arms(o: Object3D): void;
  /** One of the two recordings, with the thing on its own way. */ stows(a: Act, o: Object3D, k: { takes?: number; lays?: number; way: Haul; frame: Matrix4; size: Vector3 }): Done;
  /** A thing of the library that nobody has put anywhere yet. */ makes(id: string): Object3D;
  /** As one steps up to something that is no wall for him now. */ step(at: Vector3, h: number, seconds: number): void;
  /** How many orders he has been given up to now, by whomever: goTo, act, stop and the like. */ asked(): number;
}

/** Puts things into the boot of a car, one after the other, or takes one out: opens the lid and shuts it again, with a hand on it, unless it stood open when he came. A generator for g.run; whoever stops him stops it. What is wrong with the order is said at once. */
export function loading(g: Game, p: Person, porter: Porter, into: boolean, on: unknown, what: unknown, to: Vector3 | null): Generator<any, void, any> {
  const car = ((on as { car?: Car } | null)?.car ?? on) as Car | null, name = into ? 'load_boot' : 'unload_boot'; if (!car?.object || !car.doors?.some((d) => d.name === 'boot')) fail('person.act', `"${name}" needs a car with a boot`, `give it: joe.act('${name}', { on: car${into ? ', thing: box' : ''} }).`);
  const all = [into ? (what ?? p.holding('right') ?? p.holding('left')) : what].flat() as unknown[]; if (into && (!all.length || all.some((t) => typeof t !== 'string' && !(t as Object3D | null)?.isObject3D))) fail('person.act', '"load_boot" with nothing to put in', "give him what it is: joe.act('load_boot', { on: car, thing: box }), one thing or a list.");
  return (function* () { yield* steps(g, p, porter, into, car, all as (string | Object3D)[], to); if (p.walking === 'carry' && !(p.holding('right') && p.holding('left'))) p.gait(null); })();
}
function* steps(g: Game, p: Person, porter: Porter, into: boolean, car: Car, all: readonly (string | Object3D)[], to: Vector3 | null): Generator<any, void, any> {
  const lid = car.door('boot'), room = BOOTS[car.id], leaves = [lid, lid.twin].filter((d): d is CarDoor => !!d), L = car.data.outline, end = room?.gate ? room.back + room.gate + 0.02 : L.to, /* the edge of a gate that hangs from the roof is at his forehead when he stands up */ foot = end + STAND + Math.max(0, (lid as { over?: number }).over ?? 0) * 0.55, fit = (): boolean => p.fit && !!p.object.parent, able = (): boolean => !off && fit() && Math.abs(car.speed) < 0.4, near = (at: Vector3, far = 0.6): boolean => Math.hypot(p.position.x - at.x, p.position.z - at.z) < far, floor = (at: Vector3): Vector3 => { const f = g.world.ground(at.x, at.z, p.position.y + 0.6); if (!f.none) at.y = f.y; return at; };
  /** Somebody has told him something else meanwhile, or to stop: that is the end of it. An order from outside ends what he waits for within a moment; the ways he goes by himself in the middle of one do not. */
  let off = false; const waits = function* (d: Done | number): Generator<any, void, any> { const until = typeof d === 'number' ? g.time + d : 0; let n = porter.asked(), told = -9; while (typeof d === 'number' ? g.time < until - 1e-6 : !d.done) { yield; const k = porter.asked(); if (k !== n) { n = k; told = g.time; if (typeof d === 'number') break; } } if (g.time - told < 0.12) off = true; };
  /** Nobody has it any more, and it hangs in the air: down with it. */ const drops = (o: Object3D): void => { p.hold(null); const f = g.world.ground(o.position.x, o.position.z, o.position.y + 0.3); if (!f.none) o.position.y = f.y; };
  /** What is only named comes into his hand when its turn has come: he has one right hand, and what was in it before would hang in the air. */ const takes = (t: string | Object3D): Object3D => { if (typeof t !== 'string') return t; p.hold(t); return p.holding('right')!; };
  const first = all[0], one = into ? takes(first!) : typeof first === 'string' ? porter.makes(first) : first?.isObject3D ? first : loadOf(car)[0];
  if (!room) { g.log(`${p.name}: the boot of ${car.name} has no room for that (see engine/src/vehicles/boots.ts for the cars that have)`); return; }
  const mine = (o: Object3D): boolean => p.holding('right') === o || p.holding('left') === o, both = (o: Object3D): boolean => mine(o) && !!(p.body.held.right?.size ?? p.body.held.left?.size), ahead = car.heading, there = (x: number, back: number): Vector3 => floor(lid.world([x, 0, back]));
  /** A free place on the ground behind the car, to one side: where something can stand meanwhile. */
  const aside = (x: number): Vector3 => { for (const s of x < 0 ? [-1, 1] : [1, -1]) for (const back of [0.62, 1.0]) { const at = there(s * (L.half[L.half.length - 1]! + 0.12), end + back); if (!(g.world as any).beside(p1.copy(at).setY(at.y + 0.5))) return at; } return there(0.9, end + 0.9); };
  const puts = function* (o: Object3D, at: Vector3): Generator<any, boolean, any> { const from = p.position, l = Math.hypot(at.x - from.x, at.z - from.z) || 1, k = Math.max(0, l - 0.55) / l; p.gait('carry'); if (l > 0.8) yield* waits(p.goTo(new Vector3(from.x + (at.x - from.x) * k, at.y, from.z + (at.z - from.z) * k), { near: 0.15 })); yield* waits(p.face(at)); if (!able() || !mine(o)) return false; yield* waits(p.act('set_down_box')); p.gait(null); return able(); };
  const opens = function* (): Generator<any, boolean, any> { for (const d of leaves) if (d.amount < 0.85) { const told = p.holding('right') && p.holding('left'); if (told) return false; yield* waits(p.act('open', { on: d as never })); if (!able() || d.amount < 0.6) return false; } return true; };
  /** Whoever finds it open leaves it open: somebody is not done yet. */ const found = leaves.some((d) => d.amount > 0.5), shuts = function* (): Generator<any, void, any> { if (!found) for (const d of [...leaves].reverse()) if (d.amount > 0.02 && able()) yield* waits(p.act('close', { on: d as never })); };
  /** Right behind the car, before the place where it lies or shall lie. */
  const up = function* (x: number): Generator<any, boolean, any> { const at = there(clamp(x, -0.34, 0.34), foot), wait = there(clamp(x, -0.34, 0.34), foot + 0.22); if (!near(at, 0.3)) yield* waits(p.goTo(wait, { near: 0.12 })); if (!able() || !near(at, 0.9)) { if (able()) g.log(`${p.name} does not get to the boot of ${car.name}: no way leads there`); return false; } porter.step(at, ahead, Math.max(0.35, Math.hypot(p.position.x - at.x, p.position.z - at.z) / 0.8)); yield* waits(0.45); return able() && near(at, 0.2); };
  if (into) {
    for (const t of [one!, ...all.slice(1)]) {
      if (!able()) return; const o = takes(t); if (leaves.some((d) => d.amount < 0.85)) { if (both(o)) { if (!(yield* puts(o, aside(lid.world([0, 0, 0], p2).x)))) return; } if (!(yield* opens())) return; yield* waits(0.15); }
      if (!mine(o)) { yield* waits(p.act('lift_box', { on: o })); if (!able() || !mine(o)) return; } const { frame, size } = frameOf(o), at = placeFor(car, size.x, size.y, size.z); if (!at) { p.gait('carry'); if (!(yield* up(0))) return; g.log(`${p.name}: that does not fit into the boot of ${car.name} any more`); yield* waits(0.5); yield* puts(o, aside(-1)); return; }
      if (both(o)) p.gait('carry'); if (!(yield* up(at.at[0]))) return; const s = foot, X = at.at[0], h = at.size[1], Y = room.gate ? room.floor + 0.03 : room.floor, z = Math.max(at.at[2], Math.min(end - at.size[2] / 2 - 0.02, s - REACH)), y = z > at.at[2] + 0.02 ? Math.max(at.at[1], Y + h / 2) : at.at[1], over = Math.max(room.sill, Y, at.at[1] - h / 2) + 0.05 + Math.max(h, size.y) / 2, far = z > at.at[2] + 0.04;
      const way = new Carried(o, frame, car, [[0.45, [X * 0.6 + clamp(X, -0.34, 0.34) * 0.4, Math.max(over, 1), s - 0.48]], [0.88, [X, Math.max(over, (Math.max(over, 1) + y) / 2 + 0.05), s - 0.48 + (z - s + 0.48) * 0.7]], [DOWN, [X, y, z]], [PUSH, [X, y, z]], [IN, at.at]], (t) => swing((t - 0.18) / 0.42), (t) => (at.tip ? swing((t - 0.42) / 0.6) : 0), [size.y, h], [DOWN - 0.1, PUSH + 0.1, far ? at.size[2] / 2 - 0.05 : 0]); o.updateWorldMatrix(true, false); const hung = !both(o), d = porter.stows(INTO, o, { lays: IN, way, frame, size }), rec = d as unknown as { layer?: { speed: number }; left: number }; let laid = false; if (hung && rec.layer) { rec.layer.speed = 0.5; rec.left += 0.5; } // out of one hand into both, and up: that takes a moment more
      const n = porter.asked(); while (!d.done && way.t < UP) { yield; if (hung && rec.layer && way.t > 0.5) rec.layer.speed = 1; if (!laid && way.t >= IN && able()) { laid = way.over = true; lies(car, o, way.inv, at.at, at.tip); inside(car).push({ o, ...at }); p.gait(null); } }
      if (porter.asked() !== n) off = true; if (!laid) { way.over = true; if (fit()) porter.arms(o); else drops(o); return; }
    }
    if (able()) { yield* waits(0.1); yield* shuts(); } return;
  }
  if (one && leaves.every((d) => d.amount === 0)) stow(car, one); // what he is told to take out lies in there, whether anybody has seen it go in or not
  if (!(yield* opens())) return; const piece = inside(car).find((q) => q.o === one); if (!piece) { g.log(`${p.name}: there is nothing in the boot of ${car.name}`); yield* waits(0.8); yield* shuts(); return; }
  if (!(yield* up(piece.at[0]))) return; const { o, at, tip } = piece, { frame, size } = frameOf(o), s = foot, h = piece.size[1], Y = room.gate ? room.floor + 0.03 : room.floor, z = Math.max(at[2], Math.min(end - piece.size[2] / 2 - 0.02, s - REACH)), y = z > at[2] + 0.02 ? Math.max(at[1], Y + h / 2) : at[1], over = Math.max(room.sill, Y) + 0.05 + Math.max(h, size.y) / 2, X = at[0];
  const way = new Carried(o, frame, car, [[HAS + 0.05, at], [NEAR, [X, y, z]], [1.62, [X, Math.max(over, (Math.max(over, 1) + y) / 2), z + (s - 0.48 - z) * 0.3]], [2, [X, Math.max(over, 1), s - 0.46]]], (t) => 1 - swing((t - 1.55) / 0.55), (t) => (tip ? 1 - swing((t - 1.3) / 0.6) : 0), [size.y, h], [NEAR + 0.12, NEAR - 0.12, z > at[2] + 0.04 ? piece.size[2] / 2 - 0.05 : 0]), d = porter.stows(OUT_OF, o, { takes: HAS, way, frame, size }); let his = false, out = false;
  const n = porter.asked(); while (!d.done && way.t < 2.5) { yield; if (!out && way.t >= HAS) { out = true; g.scene.attach(o); } if (!his && way.t >= HIS && fit()) { his = true; way.over = true; porter.arms(o); p.gait('carry'); } }
  if (porter.asked() !== n) off = true; if (!his) { way.over = true; if (!out) return; if (fit()) porter.arms(o); else drops(o); } if (!able() || !(yield* puts(o, to ? floor(to.clone()) : aside(X)))) return; yield* waits(0.1); yield* shuts();
}
