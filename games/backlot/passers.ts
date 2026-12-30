import { type Game, type Person, Random, THREE } from 'gecam';
import type { Lot, Spot } from './lot.ts';

/** Somebody's reason to be on his way: how he walks, and what he has with him. */
interface Errand { readonly gait: string | null; readonly speed?: number; readonly holds?: string; readonly hand?: 'left' | 'right'; readonly wears?: string; /** Out for a run: he stops for nobody. */ readonly runs?: boolean }
const ERRANDS: Record<string, readonly Errand[]> = {
  man_sports_jacket: [{ gait: 'rushed', holds: 'clipboard', hand: 'left' }, { gait: 'stroll', speed: 1.15, holds: 'coffee_cup' }, { gait: 'determined', speed: 1.7 }, { gait: null, holds: 'umbrella' }, { gait: 'pockets', speed: 1.15 }],
  man_feed_cap: [{ gait: 'carry', speed: 0.95, holds: 'cardboard_box' }, { gait: null, holds: 'gear_case' }, { gait: 'pockets', speed: 1.1 }, { gait: null, wears: 'monster_head', holds: 'sandwich' }, { gait: null, holds: 'bucket' }],
  woman_navy_suit: [{ gait: 'suitcase', speed: 1.2, holds: 'suitcase' }, { gait: null, holds: 'coffee_cup' }, { gait: 'looking_up', speed: 0.8 }, { gait: 'rushed' }, { gait: 'catwalk', speed: 1.45 }],
  man_track_jacket: [{ gait: null, speed: 2.7, runs: true }, { gait: null, speed: 2.5, runs: true }, { gait: 'run_tired', speed: 2.1, runs: true }],
};
/** What one does on the way: at a shop window, or wherever one happens to be. */
const WINDOW = ['look_closely', 'browse', 'fix_hair', 'rub_chin', 'straighten_tie'], ANYWHERE = ['look_at_watch', 'tie_shoe', 'pat_pockets', 'look_up', 'scratch_head'];

/** The street as squares a step and a half wide: what is solid, and what is taken. */
const STEP = 1.2, PAVED = (z: number): boolean => z < 4.1 || z > 11.9;

/**
 * Extras who are always on their way: out from behind the fronts or out of a door, along the street, across it, a look into a shop window, and round a corner again, never twice the same way. They carry what a film studio carries about, greet whoever films them, and each other. Where a scene
 * is being played they go round it: every spot at which somebody of the lot stands is left alone, and so is the whole of a way that somebody walks. They are never there or gone before the visitor's eyes, and only while he is near.
 * Besides them somebody on a bicycle comes by once a minute, round and round the block. `passers(g, lot)` is all there is to it; `many` people on foot at a time, three if nothing is said; `rider: false`: without the bicycle.
 */
export function passers(g: Game, lot: Lot, o: { many?: number; rider?: boolean } = {}): { readonly people: readonly Person[]; stop(): void } {
  const rng = (g.rng as any as Random).fork('passers'), w = g.world as any, cam = g.cam as any, V = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z), set = lot.sets.street!, [x0, z0] = [set.from[0] + 0.9, 1.75], NX = Math.floor((set.to[0] - 1.2 - x0) / STEP) + 1, NZ = Math.floor((14.3 - z0) / STEP) + 1, many = Math.min(4, o.many ?? 3);
  const X = (i: number): number => x0 + (i % NX) * STEP, Z = (i: number): number => z0 + Math.floor(i / NX) * STEP, at = (x: number, z: number): number => Math.max(0, Math.min(NX - 1, Math.round((x - x0) / STEP))) + NX * Math.max(0, Math.min(NZ - 1, Math.round((z - z0) / STEP)));
  /** Behind the fronts, where nobody in the street sees them, and at which end of it one comes out. And two doors: into the hotel, which is six feet deep, and into the bar. */
  const WINGS: { in: THREE.Vector3; gate: THREE.Vector3; door?: boolean }[] = [{ in: V(-33.6, -2.6), gate: V(-37.2, 2.4) }, { in: V(-33.8, 17.4), gate: V(-37.2, 13.4) }, { in: V(21.6, -7.4), gate: V(20.2, 2.7) }, { in: V(16.2, 18.2), gate: V(20.4, 13.2) }];
  for (const key of ['hotel_door', 'bar_door']) { const d = lot.spots[key]?.with.door; if (!d) continue; const n = d.frame.into.clone().setY(0).normalize(), p = d.position.clone(), s = lot.spots[key]!.at, side = Math.sign((s.x - p.x) * n.x + (s.z - p.z) * n.z) || 1; WINGS.push({ in: V(p.x - n.x * side * 1.45, p.z - n.z * side * 1.45), gate: V(p.x + n.x * side * 1.5, p.z + n.z * side * 1.5), door: true }); }
  /** Shop windows with something in them: where one stands, and which way one looks. */
  const LOOKS: readonly (readonly [number, number, number])[] = [[-26.4, 2.0, 0], [14.0, 2.0, 0], [7.2, 2.1, 0], [-0.3, 2.05, 0], [-34.0, 13.9, 180], [-16.8, 13.9, 180], [-11.4, 13.9, 180], [13.4, 13.9, 180]];
  let solid: Uint8Array | null = null; const walls = (): Uint8Array => { if (solid) return solid; solid = new Uint8Array(NX * NZ); for (let i = 0; i < solid.length; i++) { const x = X(i), z = Z(i), y = w.ground(x, z, 1).y; if (!w.free(x - 0.4, y + 0.3, z - 0.4, x + 0.4, y + 1.7, z + 0.4)) solid[i] = 1; } return solid; };
  const all: Walker[] = [], spots = Object.values(lot.spots).filter((s) => s.at.x > set.from[0] - 2 && s.at.x < set.to[0] + 8 && s.at.z > -2 && s.at.z < 16);
  /** Everything that is taken right now, as circles and strips. Somebody of the lot who stands or walks there is enough. */
  let zones: { ax: number; az: number; bx: number; bz: number; r: number }[] = [], zonesAt = -9;
  const taken = (): typeof zones => {
    if (g.time - zonesAt < 0.4) return zones; zonesAt = g.time; zones = []; const others = g.people.all.filter((p) => p !== rider?.p && !all.some((q) => q.p === p));
    for (const s of spots) { const f = s.with.from as THREE.Object3D | undefined, t = s.with.to as THREE.Object3D | undefined, way = f?.isObject3D && t?.isObject3D, r = Math.max(s.room[0], way ? 1 : s.room[1]) / 2 + 0.7, a = way ? f!.position : s.at, b = way ? t!.position : s.at; if (others.some((p) => aside(p.position.x, p.position.z, a.x, a.z, b.x, b.z) < r)) zones.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r }); }
    for (const p of others) zones.push({ ax: p.position.x, az: p.position.z, bx: p.position.x, bz: p.position.z, r: 0.9 }); return zones;
  };
  const busy = (x: number, z: number, more = 0): boolean => taken().some((q) => aside(x, z, q.ax, q.az, q.bx, q.bz) < q.r + more);
  /** A way through the squares, pulled tight. `likes` makes it another one every time. */
  const route = (from: THREE.Vector3, to: THREE.Vector3, likes: (i: number) => number): THREE.Vector3[] => {
    const S = walls(), n = NX * NZ, cost = new Float32Array(n).fill(1e9), back = new Int16Array(n).fill(-1), done = new Uint8Array(n), a = at(from.x, from.z), b = at(to.x, to.z), price = new Float32Array(n); for (let i = 0; i < n; i++) price[i] = S[i] ? 1e4 : busy(X(i), Z(i)) ? 60 : (PAVED(Z(i)) ? 1 : 1.7) * likes(i); cost[a] = 0;
    for (;;) { let c = -1, least = 1e9; for (let i = 0; i < n; i++) if (!done[i] && cost[i]! < least) { least = cost[i]!; c = i; } if (c < 0 || c === b) break; done[c] = 1; const cx = c % NX, cz = Math.floor(c / NX); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, z = cz + dz; if ((!dx && !dz) || x < 0 || z < 0 || x >= NX || z >= NZ) continue; const i = x + z * NX, d = least + Math.hypot(dx, dz) * (price[i]! + price[c]!) * 0.5; if (d < cost[i]!) { cost[i] = d; back[i] = c; } } }
    const way: number[] = []; for (let i = b; i >= 0 && i !== a; i = back[i]!) way.push(i); way.reverse(); const out: THREE.Vector3[] = []; let p = from, k = 0; const open = (u: THREE.Vector3, v: THREE.Vector3): boolean => { const l = Math.hypot(v.x - u.x, v.z - u.z), paved = PAVED(u.z) && PAVED(v.z); for (let s = 0.6; s < l; s += 0.6) { const x = u.x + ((v.x - u.x) * s) / l, z = u.z + ((v.z - u.z) * s) / l, i = at(x, z); if (price[i]! > 20 || (paved && !PAVED(z))) return false; } return true; };
    while (k < way.length) { let j = Math.min(way.length - 1, k + 14); while (j > k && !open(p, V(X(way[j]!), Z(way[j]!)))) j--; p = V(X(way[j]!), Z(way[j]!)); out.push(p); k = j + 1; } return out;
  };
  const hidden = (p: THREE.Vector3): boolean => ![0.1, 1, 1.75].some((y) => cam.maySee(V(p.x, p.z, w.ground(p.x, p.z, 1).y + y))), near = (): boolean => { const me = g.player.position; return me.x > set.from[0] - 16 && me.x < set.to[0] + 16 && me.z > set.from[1] - 14 && me.z < set.to[1] + 16; };

  class Walker {
    readonly id: string; p: Person | null = null; wing = 0; token = 0; /** Another one of them has stopped him for a moment. */ held = false; greeted = -99; private last = -1; private readonly dice: Random;
    constructor(id: string, wing: number) { this.id = id; this.wing = wing; this.dice = rng.fork(id); }
    come(): void {
      const free = WINGS.map((q, i) => ({ q, i })).filter(({ q, i }) => !q.door && hidden(q.in) && !all.some((o) => o !== this && o.p && o.wing === i)); if (!free.length) return; const { q, i } = free[Math.floor(this.dice.next() * free.length)]!; this.wing = i; const p = (this.p = g.people.add(this.id as any, { at: [q.in.x, q.in.z], facing: this.dice.range(0, 360) } as any)); this.dress(p);
      const token = ++this.token, live = this.live(p), self = this; g.run(function* () { let v: any; for (;;) { if (self.token !== token || !p.alive) return; const r = live.next(v); if (r.done) return; v = yield r.value; } });
    }
    go(): void { this.token++; this.p?.remove(); this.p = null; }
    /** Something else to do, for nobody has seen him put the last thing away. */
    private dress(p: Person): void {
      const l = ERRANDS[this.id]!; let i = Math.floor(this.dice.next() * l.length); if (i === this.last) i = (i + 1) % l.length; this.last = i; this.errand = l[i]!; const q = p as any; p.hold(null, 'left'); p.hold(null, 'right'); if (q.hat) { const h = q.hat; q.wear?.(null); h.removeFromParent?.(); }
      const e = this.errand; if (e.wears) q.wear(g.props.add(e.wears as any, { at: [p.position.x, p.position.z] })); if (e.holds) p.hold(e.holds as any, e.hand ?? 'right'); p.gait(e.gait as any);
    }
    private errand: Errand = { gait: null };
    /** To a place, without stopping at the corners. True if he had to give it up because somebody plays there now. */
    private *along(p: Person, way: readonly THREE.Vector3[], stops: boolean): Generator<any, boolean, any> {
      for (const [i, q] of way.entries()) {
        const last = i === way.length - 1; let trip = p.goTo([q.x, q.z], { near: last && stops ? 0.25 : 0.9, speed: this.errand.speed } as any), look = 0; let blocked = false;
        yield () => { if (this.held) return true; const d = Math.hypot(p.position.x - q.x, p.position.z - q.z); if (!last && d < 1.3) return true; if (g.time > look) { look = g.time + 0.5; this.greet(p); const l = Math.min(4, d); for (let s = 1.2; s < l; s += 0.7) if (busy(p.position.x + ((q.x - p.position.x) * s) / d, p.position.z + ((q.z - p.position.z) * s) / d) && !busy(p.position.x, p.position.z)) { blocked = true; return true; } } return trip.done; };
        if (this.held) { yield () => !this.held; trip = p.goTo([q.x, q.z], { near: 0.9, speed: this.errand.speed } as any); yield () => trip.done || Math.hypot(p.position.x - q.x, p.position.z - q.z) < 1.3; } if (blocked) return true;
      } return false;
    }
    /** Whoever films him is looked at, and nodded to. And so is one of the others. */
    private greet(p: Person): void {
      const me = g.player.position, d = p.position.distanceTo(me); if (d < 4.2 && g.time > this.greeted + 40 && facing(p, me)) { this.greeted = g.time; p.lookAt(g.player as any); const free = !this.errand.wears && !p.holding('right') ? ['nod', 'casual_salute', 'wave'] : ['nod']; if (this.dice.next() < 0.75) p.act(free[Math.floor(this.dice.next() * free.length)]! as any); g.run(function* () { yield 1.7; if (p.alive) p.lookAt(null); }); return; }
      for (const o of all) { const q = o.p; if (!q || o === this || o.held || this.held || g.time < this.met + 25 || g.time < o.met + 25 || q.position.distanceTo(p.position) > 2.4 || !facing(p, q.position) || !facing(q, p.position)) continue; this.met = o.met = g.time; const hands = !p.holding('right') && !q.holding('right') && !this.errand.wears && !o.errand.wears && !this.errand.runs && !o.errand.runs, self = this;
        if (hands && !busy(p.position.x, p.position.z, 1) && this.dice.next() < 0.6) { this.held = o.held = true; const what = ['shake_hands_quick', 'high_five', 'low_five'][Math.floor(this.dice.next() * 3)]!; g.run(function* () { q.stop(); p.stop(); const d = p.act(what as any, { with: q } as any), t0 = g.time; yield () => d.done || g.time - t0 > 7; self.held = o.held = false; }); }
        else { p.lookAt(q); q.lookAt(p); p.act('nod' as any); g.run(function* () { yield 0.4; if (q.alive) q.act('nod' as any); yield 1.1; if (p.alive) p.lookAt(null); if (q.alive) q.lookAt(null); }); } return; }
    }
    met = -99;
    private *live(p: Person): Generator<any, void, any> {
      yield this.dice.range(0.3, 5); for (;;) {
        const from = WINGS[this.wing]!, open = WINGS.map((_, i) => i).filter((i) => i !== this.wing && !all.some((o) => o !== this && o.p && o.wing === i && WINGS[i]!.door) && !(WINGS[i]!.door && (busy(WINGS[i]!.gate.x, WINGS[i]!.gate.z) || busy(WINGS[i]!.in.x, WINGS[i]!.in.z, 1)))), to = open[Math.floor(this.dice.next() * open.length)]!, end = WINGS[to]!, side = this.dice.next() < 0.5 ? 1 : -1, wild = this.dice.range(0.1, 0.7), field = new Random(Math.floor(this.dice.next() * 1e6)), waves = [field.range(0.2, 0.9), field.range(0, 6)], likes = (i: number): number => 1 + wild * (1 + Math.sin(X(i) * waves[0]! * 0.35 + waves[1]! + side * Z(i) * 0.5)) + (side > 0 === Z(i) < 8 ? 0 : 0.35);
        const out = p.goTo([from.gate.x, from.gate.z], { near: from.door ? 0.4 : 0.9, speed: this.errand.speed, shuts: !!from.door } as any); yield () => out.done || (!from.door && Math.hypot(p.position.x - from.gate.x, p.position.z - from.gate.z) < 1.3);
        // Now and then something in a window, and now and then he remembers something.
        const looks = !this.errand.runs && this.dice.next() < 0.6 ? LOOKS.filter((q) => !busy(q[0], q[1], 0.6) && !all.some((o) => o !== this && o.p && Math.hypot(o.p.position.x - q[0], o.p.position.z - q[1]) < 2)) : [], look = looks[Math.floor(this.dice.next() * looks.length)];
        if (look) { const there = V(look[0], look[1]); if (!(yield* this.reach(p, there, likes, true)) && !busy(look[0], look[1], 0.3)) { p.gait(null); yield p.face(look[2]); const full = p.holding('left') || p.holding('right') || this.errand.wears, what = full ? 'look_closely' : WINDOW[Math.floor(this.dice.next() * WINDOW.length)]!; yield p.act(what as any, { seconds: this.dice.range(2.5, 5) }); p.stop(); yield 0.3; p.gait(this.errand.gait as any); } }
        else if (!this.errand.runs && !this.errand.holds && this.dice.next() < 0.45) { const stop = V(this.dice.range(-30, 14), this.dice.next() < 0.5 ? 3.3 : 12.7); if (!busy(stop.x, stop.z, 0.5) && !(yield* this.reach(p, stop, likes, true))) { p.gait(null); yield p.act(ANYWHERE[Math.floor(this.dice.next() * ANYWHERE.length)]! as any, { seconds: 2.4 }); p.stop(); p.gait(this.errand.gait as any); } }
        yield* this.reach(p, end.gate, likes, !!end.door); if (end.door && (busy(end.gate.x, end.gate.z) || busy(end.in.x, end.in.z, 0.5))) continue; /* somebody plays there now: another way then */ this.wing = to; const r = end.door ? 0 : 0.5, home = p.goTo([end.in.x + this.dice.range(-r, r), end.in.z + this.dice.range(-r, r)], { near: end.door ? 0.3 : 0.5, speed: this.errand.speed, shuts: !!end.door } as any); yield home; if (end.door) yield p.face(this.dice.range(0, 360)); yield this.dice.range(1.5, 7); if (hidden(p.position)) this.dress(p);
      }
    }
    /** To a place in the street, and round whatever comes in the way of it. */
    private *reach(p: Person, to: THREE.Vector3, likes: (i: number) => number, stops: boolean): Generator<any, boolean, any> { for (let tries = 0; tries < 6; tries++) if (!(yield* this.along(p, route(p.position, to, likes), stops))) return false; return true; }
  }
  /** Round the block, again and again: along the street, up Route 9, behind the fronts and in again at the other end. For her the street is a road and nothing else. */
  const TOUR: readonly (readonly [number, number])[] = [[-33, 8], [-12, 8], [13, 8], [23.5, 6.8], [25.5, -5], [22.5, -13.6], [9, -15], [-12, -14.6], [-30, -14.6], [-39.4, -12.4], [-40.4, -3], [-39.8, 4.2]];
  class Rider {
    p: Person | null = null; private bike: THREE.Object3D | null = null; private token = 0; private readonly dice = rng.fork('rider'); private met = -99;
    come(): void {
      const me = g.player.position, far = TOUR.map((q, i) => ({ q: V(q[0], q[1]), i })).filter(({ q }) => Math.hypot(q.x - me.x, q.z - me.z) > 13 && hidden(q) && !busy(q.x, q.z)); if (!far.length) return; const { q, i } = far[Math.floor(this.dice.next() * far.length)]!, next = TOUR[(i + 1) % TOUR.length]!, facing = (Math.atan2(next[0] - q.x, -(next[1] - q.z)) * 180) / Math.PI;
      const p = (this.p = g.people.add('woman_blue_blouse' as any, { at: [q.x, q.z], facing } as any)), bike = (this.bike = g.props.add('bicycle_city' as any, { at: [q.x, q.z], facing } as any)), token = ++this.token, live = this.live(p, bike, i + 1), self = this; g.run(function* () { let v: any; for (;;) { if (self.token !== token || !p.alive) return; const r = live.next(v); if (r.done) return; v = yield r.value; } });
    }
    go(): void { this.token++; this.p?.remove(); if (this.bike) g.world.remove(this.bike); this.p = this.bike = null; }
    private *live(p: Person, bike: THREE.Object3D, from: number): Generator<any, void, any> {
      yield (p as any).ride(bike, 'driver', { climbs: false }); for (let i = from; ; i++) {
        const [x, z] = TOUR[i % TOUR.length]!, off = i % TOUR.length < 3 ? this.dice.range(-0.7, 0.7) : 0, speed = this.dice.range(3.1, 4.3), way = p.goTo([x, z + off], { near: 2, speed } as any), t0 = g.time; if (i % TOUR.length === 1 && this.dice.next() < 0.4) g.run(function* () { yield 1.2; if (p.alive) p.act('ride_no_hands' as any, { seconds: 3.5 }); });
        yield () => { const me = g.player.position; if (g.time > this.met + 30 && p.position.distanceTo(me) < 7) { this.met = g.time; p.lookAt(g.player as any); g.run(function* () { yield 1.6; if (p.alive) p.lookAt(null); }); } return way.done || Math.hypot(p.position.x - x, p.position.z - z - off) < 3.4 || g.time - t0 > 45; };
      }
    }
  }
  const rider = o.rider === false ? null : new Rider();
  const ids = Object.keys(ERRANDS), first = Math.floor(rng.next() * ids.length); for (let i = 0; i < many; i++) all.push(new Walker(ids[(first + i) % ids.length]!, i)); let look = 0, over = false;
  (g as any).engine.use('passers-by', { step() { if (over || g.time < look) return; look = g.time + 0.7; const here = near(); for (const q of all) { if (!q.p && here && g.time > 0.6) { q.come(); break; } else if (q.p && (!q.p.alive || (!here && hidden(q.p.position)))) q.go(); } if (rider && !rider.p) { if (here && g.time > 3) rider.come(); } else if (rider?.p && (!rider.p.alive || (!here && hidden(rider.p.position)))) rider.go(); } }, 5.3);
  return { get people() { return [...all.flatMap((q) => (q.p ? [q.p] : [])), ...(rider?.p ? [rider.p] : [])]; }, stop() { over = true; for (const q of all) q.go(); rider?.go(); } };
}
/** How far a point is from a line. */
const aside = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, u = l2 > 1e-4 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0; return Math.hypot(x - ax - dx * u, z - az - dz * u); };
/** Does he look that way, more or less? */
const facing = (p: Person, q: { x: number; z: number }): boolean => { const h = (p.heading * Math.PI) / 180, x = q.x - p.position.x, z = q.z - p.position.z, l = Math.hypot(x, z) || 1; return (x * Math.sin(h) - z * Math.cos(h)) / l > 0.35; };
