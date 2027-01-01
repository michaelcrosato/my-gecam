import { Quaternion, Vector3 } from 'three/webgpu';

/** What the library says of a boat (library/index/boats.json): metres, y = 0 is the still water line, -Z the bow, x = z = 0 amidships. */
export interface BoatData {
  readonly size: readonly [number, number, number];
  readonly hull: { readonly length: number; readonly beam: number; readonly draft: number; /** Kilograms as it goes to sea. */ readonly mass: number; readonly freeboard: number; /** Half its width at the water line, from bow to stern: [z, metres]. */ readonly outline: readonly (readonly [number, number])[] };
  readonly points: Readonly<Record<string, readonly number[] | readonly (readonly number[])[]>>;
  readonly steering?: { readonly at: readonly number[]; readonly axis: readonly number[]; readonly radius: number }; readonly tiller?: { readonly at: readonly number[]; readonly length: number };
  /** The door of the wheelhouse: which part of the model, its hinge and axis, how far it opens in degrees, how wide and high it is. */ readonly door?: { readonly node: string; readonly at: readonly number[]; readonly axis: readonly number[]; readonly open: number; readonly wide: number; readonly high: number };
  readonly kw: number; readonly knots: number; /** Factor on how hard its rudder works, or how far its motor turns. */ readonly rudder?: number; /** What one walks on: wood creaks in the waves, and steps sound like it. */ readonly deck?: 'wood' | 'metal';
  /** How its engine sounds: 'diesel', 'outboard'. */ readonly engine?: string;
}
/** The water a hull asks: its height at a place, which way it goes there, and its way up. */
export interface Swell { at(x: number, z: number, up: Vector3 | null, goes: Vector3 | null): number }
const G = 9.81, RHO = 1020, STATIONS = 9, clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Where it touches the ground, in shares of its beam, of its draft (below the water line) or its freeboard (above it), and of its length: the keel, the turn of the bilge, the rails. */
const FEET = [[0, -1, -0.34], [0, -1, 0], [0, -1, 0.36], [-0.4, -0.45, -0.05], [0.4, -0.45, -0.05], [-0.5, 1, -0.25], [0.5, 1, -0.25], [-0.5, 1, 0.33], [0.5, 1, 0.33]] as const;
const p = new Vector3(), v = new Vector3(), up = new Vector3(), goes = new Vector3(), F = new Vector3(), T = new Vector3(), f = new Vector3(), r = new Vector3(), q = new Quaternion(), fwd = new Vector3(), side = new Vector3(), top = new Vector3();

/** One of the columns the hull is thought to be made of: where it stands, how much water line it has, how deep it goes, and the water under it in this step. */
interface Column { readonly x: number; readonly z: number; readonly area: number; readonly deep: number; water: number; rate: number; push: Vector3; wx: number; wz: number; sunk: number; was: number }
/** Something it felt: the bow that comes down on a wave, a scrape along a quay, the ground. `hard`: metres a second. */
export interface Bump { readonly what: 'slam' | 'hit' | 'ground'; readonly at: Vector3; readonly hard: number }

/**
 * How a hull lies in the water, goes through it and is thrown about by it. It stands on eighteen columns of water, each of which pushes up by what is under water of it: from that alone come heave, pitch and roll, a list when the
 * load shifts, and the climb over a wave. Drag, keel, propeller and rudder are told in terms of what a helmsman feels: how fast it gets, how long it takes to stop, how wide it turns.
 */
export class Hull {
  readonly data: BoatData; readonly position = new Vector3(); readonly turn = new Quaternion(); readonly velocity = new Vector3(); /** Radians a second, in the world. */ readonly spin = new Vector3();
  /** -1..1: the lever (a third of the power astern), and the wheel, right is positive. */ lever = 0; helm = 0;
  /** What engine and rudder have made of it so far. */ power = 0; rudder = 0;
  /** Of its power, 0..1: damaged, out of fuel. */ health = 1;
  /** Kilograms on board besides, and where they lie: [x, z]. */ load = 0; loaded: [number, number] = [0, 0];
  /** Water in it, kilograms: it lies deeper, leans to where the water runs, and one that is full goes down. */ bilge = 0;
  readonly columns: Column[] = []; readonly bumps: Bump[] = []; /** Is the propeller in the water? */ bites = true; /** Share of the hull in the water, 1 at rest. */ wetted = 1;
  /** 1: full of water, and nothing holds it up any more. */ lost = 0;
  /** Height of the ground below a place, for shallow water. */ ground: ((x: number, z: number) => number) | null = null;
  readonly planes: boolean; private readonly stiff: number; private readonly inertia: [number, number, number]; private readonly thrust: number; private readonly top: number; private readonly high: number; /** What it could carry besides itself before its rail is under water, kilograms. */ private readonly spare: number; /** Where along the hull its weight lies: where the water carries it, so that it lies even. */ private readonly middle: number;
  constructor(data: BoatData) {
    this.data = data; const { length: L, beam: B, draft: D, mass, freeboard, outline } = data.hull; this.top = data.knots * 0.5144; this.planes = data.knots > 15; this.high = D + freeboard;
    const half = (z: number): number => { let i = 1; while (i < outline.length - 1 && outline[i]![0] < z) i++; const [a, b] = [outline[i - 1]!, outline[i]!], k = clamp((z - a[0]) / (b[0] - a[0] || 1), 0, 1); return a[1] + (b[1] - a[1]) * k; }, from = outline[0]![0], to = outline.at(-1)![0], dz = (to - from) / STATIONS; let sum = 0, mid = 0, wide = 0;
    for (let i = 0; i < STATIONS; i++) { const z = from + dz * (i + 0.5), h = Math.max(0.12, half(z)), deep = D * (0.62 + 0.38 * smooth(from, from + L * 0.3, z)); mid += h * dz * deep * z * 2; for (const s of [-1, 1]) { this.columns.push({ x: s * h * 0.62, z, area: h * dz, deep, water: 0, rate: 0, push: new Vector3(0, 1, 0), wx: 0, wz: 0, sunk: 0, was: deep }); sum += h * dz * deep; wide += h * dz; } }
    this.stiff = mass / (RHO * sum); this.spare = mass * ((wide * this.high * 1.15) / sum - 1); this.middle = mid / sum; this.inertia = [mass * (L * L * 0.062 + this.high ** 2 * 0.05), mass * (L * L * 0.068 + B * B * 0.06), mass * (B * B * 0.13 + this.high ** 2 * 0.05)]; this.thrust = (data.kw * 1000 * 0.52) / Math.max(2.5, this.top);
  }
  /** So much water fills it, kilograms: then it is so low that it goes down. A low and heavy one takes little, a light one more than it weighs; freight leaves less room. */
  get holds(): number { const m = this.data.hull.mass; return clamp(this.spare - this.load, m * 0.1, m * 1.6); }
  /** Metres a second along its own nose. */
  get speed(): number { return this.velocity.dot(fwd.set(0, 0, -1).applyQuaternion(this.turn)); }
  get heading(): number { fwd.set(0, 0, -1).applyQuaternion(this.turn); return ((Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI + 360) % 360; }
  /** Lays it on the water as it would lie there. */
  place(x: number, y: number, z: number, heading: number, speed: number): void { this.position.set(x, y, z); this.turn.setFromAxisAngle(up.set(0, 1, 0), (-heading * Math.PI) / 180); this.velocity.set(0, 0, -speed).applyQuaternion(this.turn); this.spin.set(0, 0, 0); for (const c of this.columns) c.was = c.deep; this.power = speed ? clamp((speed / this.top) ** 2, -0.4, 1) : 0; }
  /** Where a point of the hull is in the world. */
  world(x: number, y: number, z: number, out: Vector3): Vector3 { return out.set(x, y, z).applyQuaternion(this.turn).add(this.position); }
  /** How fast a place on it goes. */
  pace(at: Vector3, out: Vector3): Vector3 { return out.copy(this.spin).cross(r.copy(at).sub(this.position)).add(this.velocity); }
  /** A blow from outside at a place in the world, newton seconds. */
  knock(at: Vector3, by: Vector3): void { const m = this.data.hull.mass; this.velocity.addScaledVector(by, 1 / m); this.twist(f.copy(at).sub(this.position).cross(by), 1); }
  private twist(torque: Vector3, dt: number): void { q.copy(this.turn).invert(); f.copy(torque).applyQuaternion(q); f.x *= dt / this.inertia[0]; f.y *= dt / this.inertia[1]; f.z *= dt / this.inertia[2]; this.spin.add(f.applyQuaternion(this.turn)); }

  step(dt: number, water: Swell): void {
    const { hull, points } = this.data, all = hull.mass + this.load + this.bilge; this.bumps.length = 0; this.power += clamp(this.lever * (this.lever < 0 ? 0.4 : 1) * this.health - this.power, -0.9 * dt, 0.7 * dt); this.rudder += clamp(clamp(this.helm, -1, 1) - this.rudder, -1.6 * dt, 1.6 * dt);
    for (const c of this.columns) { this.world(c.x, 0, c.z, p); c.water = water.at(p.x, p.z, up, goes); c.rate = goes.y; c.push.set(up.x * 0.75, 1, up.z * 0.75); c.wx = goes.x; c.wz = goes.z; }
    const n = 3, h = dt / n; for (let i = 0; i < n; i++) this.sub(h, i * h, all, hull, points);
    for (const c of this.columns) { // a bow that comes down on the water after it had been out of it
      if (c.was <= c.deep * 0.12 && c.sunk > c.deep * 0.12) { this.world(c.x, -c.deep * 0.6, c.z, p); const hard = c.rate - this.pace(p, v).y; if (hard > 1.6) { const at = p.clone().setY(c.water); if (!this.bumps.some((b) => b.at.distanceToSquared(at) < 6)) this.bumps.push({ what: 'slam', at, hard }); } } c.was = c.sunk;
    }
  }
  private sub(h: number, late: number, all: number, hull: BoatData['hull'], points: BoatData['points']): void {
    const L = hull.length, { velocity: V, spin: W } = this, rudder = this.rudder * (this.data.rudder ?? 1); fwd.set(0, 0, -1).applyQuaternion(this.turn); side.set(1, 0, 0).applyQuaternion(this.turn); top.set(0, 1, 0).applyQuaternion(this.turn);
    F.set(0, -G * all, 0); this.world(0, 0, this.middle, p); T.copy(r.copy(p).sub(this.position).cross(f.set(0, -G * all, 0))); let sunk = 0, whole = 0, wx = 0, wz = 0;
    for (const c of this.columns) {
      this.world(c.x, -c.deep, c.z, p); const s = clamp(c.water + c.rate * late - p.y, 0, this.high * 1.15); c.sunk = s; whole += c.deep; if (s <= 0) continue; sunk += Math.min(s, c.deep); wx += c.wx; wz += c.wz;
      const rel = this.pace(p, v).y - c.rate, A = RHO * c.area * this.stiff, wet = Math.min(1, s / c.deep), force = A * (G * s * (1 - this.lost) - rel * (2.3 * Math.sqrt(hull.draft) + 0.9 * Math.abs(rel)) * wet); f.copy(c.push).multiplyScalar(Math.max(0, force)); F.add(f); T.add(r.copy(p).addScaledVector(top, s * 0.5).sub(this.position).cross(f)); // it is the middle of what lies in the water that carries
    }
    const wet = (this.wetted = whole ? sunk / whole : 0), k = 1 / this.columns.length; v.set(V.x - wx * k * 0.8, 0, V.z - wz * k * 0.8); const ahead = v.dot(fwd), across = v.dot(side), quick = Math.abs(ahead) / this.top;
    // What the water holds against it: little ahead, much across, for that is what a keel is for.
    const hump = this.planes ? 0.34 * Math.exp(-(((quick - 0.32) / 0.13) ** 2)) : 0 /* a fast hull has to get over its own bow wave, and falls off it at once when the gas is taken away */, drag = this.thrust * (0.16 * quick + 0.84 * quick * quick + hump) * Math.sign(ahead) * (wet > 0.05 ? 1 : 0.1) * (ahead < 0 ? 2.6 : 1); F.addScaledVector(fwd, -drag); F.addScaledVector(side, -all * clamp(across * (0.55 + 1.1 * Math.abs(across) / Math.sqrt(L)), -7, 7) * Math.min(1, wet)); // no hull holds more than some two thirds of its weight in a bend: past that it slides
    // A fast hull climbs onto its own wave, bow first, and lies flat again once it is up.
    if (this.planes && ahead > 0) { const up_ = smooth(0.2, 0.95, quick), lift = G * all * 0.62 * up_ * Math.min(1, wet * 1.6); f.set(0, lift, 0); F.add(f); this.world(0, 0, -L * (0.13 * smooth(0.12, 0.45, quick) * (1 - smooth(0.5, 0.95, quick)) + 0.015), p); T.add(r.copy(p).sub(this.position).cross(f)); }
    const prop = (points['propeller'] ?? [0, -hull.draft * 0.8, L * 0.45]) as readonly number[]; this.world(prop[0]!, prop[1]!, prop[2]!, p); const stern = (this.columns.at(-1)!.water + this.columns.at(-2)!.water) / 2, bites = p.y < stern + 0.05; this.bites = bites;
    if (bites) {
      const outboard = this.planes || !!this.data.tiller, a = clamp(rudder * (outboard ? 0.55 * (1 - 0.72 * Math.min(1, quick)) : 0), -0.9, 0.9), push = this.thrust * this.power * (1 + (this.planes ? 1.15 : 0.25) * (1 - Math.min(1, quick)) ** 1.3) /* a propeller pushes hardest while it stands still */; f.copy(fwd).multiplyScalar(push * Math.cos(a)).addScaledVector(side, -push * Math.sin(a) * 0.8);
      const flow = Math.max(0, ahead) + Math.max(0, this.power) * 2.4; f.addScaledVector(side, -rudder * all * (outboard ? 0.011 : 0.055) * flow * (0.35 + flow / this.top) * Math.sign(ahead < -0.4 ? -1 : 1)); F.add(f); T.add(r.set(p.x - this.position.x, (p.y - this.position.y) * 0.45, p.z - this.position.z).cross(f));
      if (this.planes) T.addScaledVector(fwd, rudder * all * 0.55 * hull.beam * smooth(0.15, 0.7, quick)); // it leans into the bend
    }
    // Weight on one side, and water in the bilge that runs to where it is deep already.
    if (this.load) { this.world(this.loaded[0], 0.3, this.loaded[1], p); T.add(r.copy(p).sub(this.position).cross(f.set(0, -G * this.load, 0))); } if (this.bilge > 0) { const room = Math.max(0, 1 - this.bilge / this.holds); /* the fuller it is, the less of it can run anywhere: a list, but no boat turns over for it */ this.world(clamp(-side.y * 9, -1, 1) * hull.beam * 0.18 * room, 0, clamp(fwd.y * 9, -1, 1) * L * 0.11 * room, p); T.add(r.copy(p).sub(this.position).cross(f.set(0, -G * this.bilge, 0))); }
    // The weight lies a little under the middle of what floats, so it rights itself even when a wave has laid it on its side.
    T.addScaledVector(r.copy(top).cross(f.set(0, 1, 0)), all * G * hull.draft * 0.28);
    const yaw = W.dot(top), roll = W.dot(fwd), pitch = W.dot(side); T.addScaledVector(top, -this.inertia[1] * yaw * (0.75 + 1.4 * Math.abs(yaw) + (this.planes ? 1.6 : 0.5) * quick) * Math.min(1, wet)); T.addScaledVector(fwd, -this.inertia[2] * roll * (0.75 + 0.6 * quick)); T.addScaledVector(side, -this.inertia[0] * pitch * 0.9);
    // Aground it stands on its keel, and leans on the turn of its bilge; one that lies on its side lies on its rail. On the keel alone it would stand like a knife and fall over, into the ground.
    if (this.ground) { let on = top.y < 0.7; for (const [i, [x, y, z]] of FEET.entries()) { if (i > 2 && !on) break; this.world(x * hull.beam, y < 0 ? y * hull.draft : y * hull.freeboard, z * L, p); const g = this.ground(p.x, p.z), deep = g - p.y; if (deep <= 0) continue; on = true; this.pace(p, v); if (v.length() > 0.8 && !this.bumps.some((b) => b.what === 'ground')) this.bumps.push({ what: 'ground', at: p.clone(), hard: v.length() }); f.set(-v.x * all * 0.9, all * (G * Math.min(1.2, deep * 3.5) - v.y * 1.6), -v.z * all * 0.9); F.addScaledVector(f, 0.6); T.addScaledVector(r.copy(p).sub(this.position).cross(f), 0.6); } }
    V.addScaledVector(F, h / all); this.twist(T, h); const most = 4; if (W.lengthSq() > most * most) W.setLength(most); this.position.addScaledVector(V, h); const w = W.length(); if (w > 1e-6) this.turn.premultiply(q.setFromAxisAngle(f.copy(W).multiplyScalar(1 / w), w * h)).normalize();
  }
}
