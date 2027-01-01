import { Box3, type Object3D, Vector3 } from 'three/webgpu';
import type { World } from '../../world/index.ts';
import { findPath } from '../../world/paths.ts';
import type { Door } from './doors.ts';
import type { Line, Space } from './space.ts';
import type { Building } from './system.ts';

type Path = World['path'];
/** A passage: doorway, front steps or flight of stairs. Walked along its points, never left on the way. Rooms are 0, 1, 2 ...; -1 is outdoors, -3 the roof. */
interface Link { a: number; b: number; points: Vector3[]; door: Door | null; wide: number }
/** A piece of the way inside one room or outdoors. `there` is false when it ends short of where it should lead. */
interface Leg { way: Vector3[]; there: boolean; length: number; /** Outdoors: World.fixed and World.thinned when it was last looked along, and what stood on it then. */ seen?: { fixed: number; thinned: number; stood: number } }
const OUT = -1, NOWHERE = -2, ROOF = -3;
/** Up to here a leaf is pushed or pulled out of the way; beyond, one walks round it. */
const AJAR = 60;
const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z), size = (from: Vector3, way: Vector3[]) => { let l = 0, p = from; for (const q of way) { l += p.distanceTo(q); p = q; } return l; };
const FAILED: Leg = { way: [], there: false, length: Infinity };

/**
 * Finds ways through and between buildings. Every piece is really tried before it is given out, so a way that comes back can be walked.
 * It ends in front of the first locked door (forcing it has a price, so a short way round is preferred), or as near to the goal as one gets.
 */
export class Ways {
  private w: World;
  private all: readonly Building[];
  private plain: Path;
  private time: () => number;
  private links = new WeakMap<Building, { at: number; shut: number; list: Link[]; ends: string }>();
  private legs = new WeakMap<Building, Map<string, Leg>>();
  /** Searches outdoors that led nowhere, when, and World.thinned then: they are the dear ones. */
  private lost = new Map<string, { at: number; thinned: number }>();
  constructor(w: World, all: readonly Building[], time: () => number) { this.w = w; this.all = all; this.time = time; const eyes = careful(w); this.plain = (from, to) => findPath(eyes, from, to); }

  /** The way, with a point every 30 cm: whoever follows it aims half a metre ahead, and so keeps clear of corners. */
  find(from: Vector3, to: Vector3): Vector3[] {
    const way = this.seek(from, to), out: Vector3[] = [];
    let at = from;
    for (const p of way) { const n = Math.ceil(at.distanceTo(p) / 0.3); for (let i = 1; i < n; i++) out.push(new Vector3().lerpVectors(at, p, i / n)); out.push(p); at = p; }
    return out;
  }
  private seek(from: Vector3, to: Vector3): Vector3[] {
    const a = this.all.find((x) => this.region(x, from) !== OUT), b = this.all.find((x) => this.region(x, to) !== OUT);
    if (a && b && a !== b) { // from house to house
      const gate = this.gate(b, from, to), first = this.through(a, from, gate);
      return first.length && flat(first[first.length - 1], gate) < 0.3 ? [...first, ...this.through(b, gate, to)] : first;
    }
    if (a || b) return this.through((a ?? b)!, from, to);
    const over = this.all.find((x) => x.plan && this.crosses(x, from, to));
    if (!over) return this.set(from, to);
    const l = this.outdoors(from, to);
    return l.there && l.length < from.distanceTo(to) * 1.6 + 6 ? l.way : this.through(over, from, to); // from the street to the yard behind: through the house, unless it is just round the corner
  }
  /** Over open ground. Whoever stands closer to a wall or a thing than any way leads takes a step away from it first. */
  private set(from: Vector3, to: Vector3): Vector3[] {
    const way = this.plain(from, to); if (way.length || flat(from, to) < 0.6) return way;
    const w = this.w, moved = (p: Vector3, radius: number) => { const b = { position: p.clone(), velocity: new Vector3(), radius, height: 1.7 }; for (let i = 0; i < 2; i++) w.walk(b, 1 / 60); return Math.hypot(b.position.x - p.x, b.position.z - p.z) > 0.012; };
    if (!moved(from, 0.36)) return way; // room enough: there is no way
    const up = (p: Vector3, h: number) => p.clone().setY(p.y + h), list: Vector3[] = [];
    for (const d of [0.35, 0.6]) for (let i = 0; i < 8; i++) { const q = new Vector3(from.x + Math.cos(i * 0.785) * d, from.y, from.z + Math.sin(i * 0.785) * d), g = w.ground(q.x, q.z, q.y + 0.4); q.y = g.y; if (!g.none && Math.abs(g.y - from.y) < 0.36 && !moved(q, 0.36) && w.sees(up(from, 1), up(q, 1)) && w.sees(up(from, 0.4), up(q, 0.4))) list.push(q); }
    for (const q of list.sort((p, r) => flat(p, from) + flat(p, to) - flat(r, from) - flat(r, to)).slice(0, 3)) { const on = this.plain(q, to); if (on.length) return [q, ...on]; }
    return way;
  }
  /** Room, roof or terrace a point is on, or outdoors. */
  private region(b: Building, p: Vector3): number {
    const r = this.room(b, p);
    if (r >= 0 || !b.plan) return r;
    const v = b.root.worldToLocal(new Vector3().copy(p)), l = b.plan.levels[0];
    if (v.y < l.y + 2) return OUT;
    for (const q of b.plan.rooms) for (const [x0, z0, x1, z1] of q.rects) if (v.x > x0 - 0.4 && v.x < x1 + 0.4 && v.z > z0 - 0.4 && v.z < z1 + 0.4) return ROOF;
    return OUT;
  }
  /** Room a point stands in; -1 when it is not in this building. */
  room(b: Building, p: Vector3): number {
    if (!b.plan) return OUT;
    const v = b.root.worldToLocal(new Vector3().copy(p));
    let r = OUT;
    b.plan.levels.forEach((l, i) => { if (v.y > l.y - 0.4 && v.y < l.y + l.height) { const k = b.plan.at(i, v.x, v.z); if (k >= 0) r = k; } });
    return r;
  }

  /** Looks at what is really solid in a room: once when it is built, and again when the game has put something into it or taken something away. Says how often that has changed. */
  learn(b: Building, room: number, anew = false): number {
    const space = b.spaces?.[room]; if (!space) return 0; const { solids, moving, thinned } = this.w as unknown as { solids: { box: Box3 }[]; moving: { box: Box3; owner: Object3D }[]; thinned: number }, old = this.learned.get(space), y = b.plan.levels[b.plan.rooms[room].level].y;
    const box = old?.box ?? new Box3(new Vector3(space.x0, y, space.z0), new Vector3(space.x1, y + 2, space.z1)).applyMatrix4(b.root.matrixWorld), { min: lo, max: hi } = box, here = ({ min, max }: Box3): boolean => min.x < hi.x && max.x > lo.x && min.y < hi.y && max.y > lo.y + 0.3 && min.z < hi.z && max.z > lo.z;
    // What may go again, a crate that has fallen over, a gate: once that is somewhere else, by 5 cm, the room is another one.
    let stir = 0; for (const { box: k, owner } of moving) if (here(k) && !b.doors.some((d) => d.solid === owner)) for (const v of [k.min.x, k.min.y, k.min.z, k.max.x, k.max.y, k.max.z]) stir = (stir * 31 + Math.round(v * 20)) | 0;
    if (old && !anew && old.stir === stir) { // has anything gone from here since, or come?
      let same = !this.gone(old.thinned, here); for (let i = Math.max(0, old.of - thinned + old.thinned); same && i < solids.length; i++) same = !here(solids[i]!.box);
      if (same) { old.of = solids.length; old.thinned = thinned; return old.nth; }
    }
    const now = { of: solids.length, thinned, stir, box, nth: old?.nth ?? 0 }; this.learned.set(space, now);
    const ignore = b.doors.map((d) => d.solid), from = new Vector3(), dir = new Vector3(), p = new Vector3();
    const other = space.learn((x0, z0, x1, z1, h) => {
      from.copy(b.root.localToWorld(p.set(x0, y + h, z0))); dir.copy(b.root.localToWorld(p.set(x1, y + h, z1))).sub(from);
      const l = dir.length(), out: number[] = [];
      dir.divideScalar(l);
      for (let t = 0, n = 0; t < l && n < 90; n++) { const k = this.w.ray(p.copy(from).addScaledVector(dir, t), dir, l - t, { ignore, people: false, vehicles: 'block' }); if (!k) break; t += k.distance; out.push(t); t += 0.02; }
      return out;
    });
    return other ? ++now.nth : now.nth;
  }
  /** Has anything solid that stood still gone from there since World.thinned was this? */
  private gone(since: number, here: (b: Box3) => boolean): boolean { const { thinned, went } = this.w, less = thinned - since; return less > went.length || went.slice(went.length - less).some(here); }
  /** How many solid things there were when a room was looked at, World.thinned, where in it those were that move, the room itself, and how often something in it had changed. */
  private learned = new WeakMap<Space, { of: number; thinned: number; stir: number; box: Box3; nth: number }>();

  /** The shortest way by rooms and passages. Distances are guessed first; the pieces of the best way are then tried one by one, and what fails is struck out. */
  private through(b: Building, from: Vector3, to: Vector3, depth = 0): Vector3[] {
    const links = this.passages(b), n = links.length * 2 + 2, S = 0, T = 1, on = links.map((l) => this.along(l, from)), at = links.map((l) => this.along(l, to));
    const iS = on.findIndex((k) => k >= 0), iT = at.findIndex((k) => k >= 0), region = [iS >= 0 ? NOWHERE : this.region(b, from), iT >= 0 ? NOWHERE : this.region(b, to), ...links.flatMap((l) => [l.a, l.b])], spot = [from, to, ...links.flatMap((l) => [l.points[0], l.points[l.points.length - 1]])];
    const known = new Map<number, Leg>(), id = (u: number, v: number) => u * n + v;
    /** Along a passage; from its middle when somebody stands in it. */
    const pass = (u: number, v: number): Vector3[] | null => {
      const i = (u >> 1) - 1, j = (v >> 1) - 1;
      if (u > T && v > T) return i === j ? ((v & 1) ? links[i].points.slice(1) : [...links[i].points].reverse().slice(1)) : null;
      if (u === S && v > T && j === iS && shut(j, on[j], from, (v & 1) === 1)) return null; // the leaf is in between
      if (u === S && v > T && j === iS) return (v & 1) ? links[j].points.slice(on[j] + 1) : links[j].points.slice(0, on[j] + 1).reverse();
      if (v === T && u > T && i === iT) return shut(i, at[i], to, (u & 1) === 1) ? this.upTo(links[i], u, links[i].door!) : [...((u & 1) ? links[i].points.slice(at[i] + 1, -1).reverse() : links[i].points.slice(1, at[i] + 1)), to];
      if (u === S && v === T && iS >= 0 && iS === iT) return links[iS].door?.locked && before(iS, on[iS], from) !== before(iS, at[iS], to) ? [links[iS].door!.position.clone()] : [to];
      return null;
    };
    /** Is somebody standing in passage j before its door, on the side of its first point? */
    const before = (j: number, at: number, p: Vector3): boolean => { const l = links[j], q = l.points, k = leafIn(l), d = l.door!.position, x = q[k + 1].x - q[k].x, z = q[k + 1].z - q[k].z; return at < k || (at === k && (p.x - d.x) * x + (p.z - d.z) * z < 0); };
    /** Would they have to go through the locked door to get to that end? */
    const shut = (j: number, at: number, p: Vector3, up: boolean): boolean => !!links[j].door?.locked && before(j, at, p) === up;
    const cost = (u: number, v: number): number => {
      if (u === S && v > T && (v >> 1) - 1 === iS && shut(iS, on[iS], from, (v & 1) === 1)) return flat(from, spot[v]) + price(links[iS].door);
      const p = pass(u, v);
      if (p) return size(spot[u], p) + (u > T && v > T ? price(links[(u >> 1) - 1].door) : 0);
      if (region[u] !== region[v] || region[u] === NOWHERE) return Infinity;
      const k = known.get(id(u, v));
      return k ? (k.there ? k.length : Infinity) : spot[u].distanceTo(spot[v]) * (region[u] === OUT ? 1.1 : 1);
    };
    let dist: number[] = [];
    for (let round = 0; round < 60; round++) {
      dist = new Array<number>(n).fill(Infinity);
      const back = new Array<number>(n).fill(-1), done = new Set<number>();
      dist[S] = 0;
      for (;;) {
        let u = -1;
        for (let k = 0; k < n; k++) if (!done.has(k) && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
        if (u < 0 || u === T) break;
        done.add(u);
        for (let v = 1; v < n; v++) if (!done.has(v)) { const d = dist[u] + cost(u, v); if (d < dist[v]) { dist[v] = d; back[v] = u; } }
      }
      if (dist[T] === Infinity) break;
      const chain: number[] = [];
      for (let k: number = T; k >= 0; k = back[k]) chain.unshift(k);
      const way: Vector3[] = [];
      let good = true, longer = false; // a piece that turns out much longer than guessed: another way may be shorter now
      for (let k = 1; k < chain.length && good; k++) {
        const u = chain[k - 1], v = chain[k], p = pass(u, v);
        if (u === S && v > T && (v >> 1) - 1 === iS && !p) return [links[iS].door!.position.clone()]; // right in front of the door
        if (p) {
          const i = ((u > T ? u : v) >> 1) - 1, d = links[i]?.door;
          if (d?.locked && u > T && v > T) return [...way, ...this.upTo(links[i], u, d)]; // the rest when it is open
          way.push(...p.map((q) => q.clone()));
          continue;
        }
        let l = known.get(id(u, v));
        if (!l) { known.set(id(u, v), (l = this.leg(b, region[u], spot[u], spot[v], u > T && v > T ? `${u}>${v}` : null))); if (l.there && l.length > spot[u].distanceTo(spot[v]) * 1.5 + 4) longer = true; }
        if (l.there) way.push(...l.way.map((q) => q.clone())); else good = false;
      }
      if (good && !longer) return way;
    }
    // No way at all: as near as one gets, through the doors that do lead closer.
    let near = -1, least = from.distanceTo(to) - 0.4;
    if (depth < 2) for (let v = 2; v < n; v++) if (dist[v] < Infinity && spot[v].distanceTo(to) < least) { least = spot[v].distanceTo(to); near = v; }
    if (near >= 0) { const way = this.through(b, from, spot[near], depth + 1), end = way[way.length - 1]; if (end && flat(end, spot[near]) < 0.3) return region[near] >= 0 ? [...way, ...this.inside(b, region[near], spot[near], to).way] : way; if (way.length > 1) return way; }
    if (region[S] >= 0) { const l = this.inside(b, region[S], from, to); if (l.way.length) return l.way; }
    return [from.clone()];
  }
  /** The near side of a shut door, then its middle, so that whoever comes there faces it. */
  private upTo(l: Link, u: number, d: Door): Vector3[] { const k = leafIn(l), p = l.points; return [...((u & 1) ? p.slice(k + 1, -1).reverse() : p.slice(1, k + 1)).map((q) => q.clone()), d.position.clone()]; }

  private leg(b: Building, room: number, from: Vector3, to: Vector3, key: string | null): Leg {
    if (!key) return room >= 0 ? this.inside(b, room, from, to) : this.outdoors(from, to);
    let m = this.legs.get(b);
    if (!m) this.legs.set(b, (m = new Map()));
    const k = room >= 0 ? `${key} ${this.learn(b, room)}` + b.doors.map((d) => (d.rooms.includes(b.names[room]) ? (d.angle > AJAR ? 'o' : 's') : '')).join('') : key; // open doors stand in the way
    const { fixed, thinned } = this.w; let l = m.get(k);
    if (l?.seen && l.seen.fixed !== fixed) { if (this.stands(from, l.way) !== l.seen.stood || (l.length > from.distanceTo(to) * 1.1 + 0.5 && this.gone(l.seen.thinned, round([from, ...l.way], 1)))) l = undefined; else Object.assign(l.seen, { fixed, thinned }); } // something new may stand on it, or what it led round has gone
    if (!l) { l = room >= 0 ? this.inside(b, room, from, to) : this.outdoors(from, to); if (m.size > 400) m.clear(); if (l.there || room >= 0) m.set(k, l); if (room < 0) l.seen = { fixed, thinned, stood: this.stands(from, l.way) }; }
    return l;
  }
  /** What is met on that way at the height of a knee and of a hip, as one number: the edge of a step belongs to it, and with a wall across it is another one. */
  private stands(from: Vector3, way: readonly Vector3[]): number {
    const p = new Vector3(), d = new Vector3(); let at = from, sum = 0; for (const q of way) { d.subVectors(q, at); const l = d.length(); if (l > 0.01) { d.divideScalar(l); for (const h of [0.4, 1]) sum = (sum * 31 + Math.round((this.w.ray(p.copy(at).setY(at.y + h), d, l, { people: false, vehicles: 'block' })?.distance ?? 0) * 100)) | 0; } at = q; } return sum;
  }
  private outdoors(from: Vector3, to: Vector3): Leg {
    const c = (p: Vector3) => `${Math.round(p.x / 1.5)},${Math.round(p.z / 1.5)},${Math.round(p.y)}`, key = c(from) + '>' + c(to), bad = this.lost.get(key), now = this.time();
    if (bad && now - bad.at < 25 && now >= bad.at && !this.gone(bad.thinned, round([from, to], 10))) return FAILED;
    const way = this.set(from, to), end = way[way.length - 1];
    if (end && flat(end, to) < 0.35 && Math.abs(end.y - to.y) < 0.9) return { way, there: true, length: size(from, way) };
    if (this.lost.size > 300) this.lost.clear();
    this.lost.set(key, { at: now, thinned: this.w.thinned });
    return { way, there: false, length: Infinity };
  }
  /** Round the furniture of one room. */
  private inside(b: Building, room: number, from: Vector3, to: Vector3): Leg {
    const space = b.spaces?.[room];
    if (!space) return this.outdoors(from, to);
    this.learn(b, room);
    const y = b.plan.levels[b.plan.rooms[room].level].y, local = (p: Vector3) => b.root.worldToLocal(new Vector3().copy(p)), a = local(from), c = local(to), leaves: Line[] = [], name = b.names[room];
    for (const d of b.doors) if (d.angle > AJAR && d.rooms.includes(name)) { const h = local(d.object.getWorldPosition(new Vector3())), t = local(d.object.localToWorld(new Vector3(d.width, 0, 0))); leaves.push([h.x, h.z, t.x, t.z]); }
    let r = space.route(a, c, leaves);
    if (!r?.there && leaves.length) { const q = space.route(a, c); if (q?.there) r = q; }
    if (!r) return this.outdoors(from, to);
    const way = r.way.map((p) => b.root.localToWorld(new Vector3(p.x, y, p.z)));
    return { way, there: r.there, length: r.there ? size(from, way) : Infinity };
  }

  /** The middle of an opening, a step to either side of its wall: from the low side to the high one. */
  private beside(b: Building, p: Building['portals'][number]): [Vector3, Vector3] { const m = (p.from + p.to) / 2, y = b.plan.levels[p.level].y, at = (o: number) => b.root.localToWorld(p.axis === 'x' ? new Vector3(m, y, p.c + o) : new Vector3(p.c + o, y, m)); return [at(-0.55), at(0.55)]; }
  /** An archway nobody gets through: a gate that is down, boards before it. */
  barred(b: Building, p: Building['portals'][number]): boolean { if (p.door || p.window) return false; const [u, v] = this.beside(b, p); return !this.w.sees(u.setY(u.y + 1), v.setY(v.y + 1)); }
  /** Doorways with the steps in front of them, archways and stairs. Looked up again now and then, for the ground outside may come later; and at once when a gate has gone up or down. */
  private passages(b: Building): Link[] {
    const now = this.time(), old = this.links.get(b); let shut = 0; for (const p of b.portals) if (!p.door && !p.window) shut = (shut * 2 + (this.barred(b, p) ? 1 : 0)) % 0x3fffffff;
    if (old && old.shut === shut && now - old.at < 6 && now >= old.at) return old.list;
    const list: Link[] = [], world = (x: number, y: number, z: number) => b.root.localToWorld(new Vector3(x, y, z));
    for (const p of b.portals) {
      if (p.window || this.barred(b, p)) continue;
      const m = (p.from + p.to) / 2, y = b.plan.levels[p.level].y, points: Vector3[] = this.beside(b, p);
      if (p.level > 0) { /* no steps down from there */ } else if (p.a === OUT) { const f = this.foot(points[0], points[1]); if (f) points.unshift(f); }
      if (p.level === 0 && p.b === OUT) { const f = this.foot(points[points.length - 1], points[0]); if (f) points.push(f); }
      // A door that comes towards you is opened from a step away, on the side of its handle.
      if (p.door) { const high = p.door.sweeps(true), r = high ? p.b : p.a, h = p.door.object.position, latch = Math.sign(m - (p.axis === 'x' ? h.x : h.z)) * 0.22, o = high ? 1.05 : -1.05, q = p.axis === 'x' ? [m + latch, p.c + o] : [p.c + o, m + latch], free = r >= 0 ? b.spaces?.[r]?.close(q[0], q[1], 0.1) : null; if (free) { const w = world(free.x, y, free.z); if (high) points.push(w); else points.unshift(w); } }
      const up = p.level > 0 ? ROOF : OUT; // a door upstairs leads onto a terrace
      list.push({ a: p.a === OUT ? up : p.a, b: p.b === OUT ? up : p.b, points, door: p.door, wide: 0.3 });
    }
    for (const s of b.plan.stairs) {
      const [x0, z0, x1, z1] = s.rect, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, up = b.plan.at(s.level + 1, cx, cz), y = b.plan.levels[s.level].y, t = b.plan.levels[s.level + 1]?.y;
      if (up < 0 || t === undefined) continue;
      const foot = s.up === 'n' ? [cx, z1 + 0.35] : s.up === 's' ? [cx, z0 - 0.35] : s.up === 'e' ? [x0 - 0.35, cz] : [x1 + 0.35, cz], head = s.up === 'n' ? [cx, z0 - 0.35] : s.up === 's' ? [cx, z1 + 0.35] : s.up === 'e' ? [x1 + 0.35, cz] : [x0 - 0.35, cz];
      list.push({ a: s.room, b: up, points: [world(foot[0], y, foot[1]), world(head[0], t, head[1])], door: null, wide: Math.min(x1 - x0, z1 - z0) / 2 });
    }
    for (const q of b.outer ?? []) list.push({ a: OUT, b: ROOF, points: q.map(([x, y, z]) => world(x, y, z)), door: null, wide: 0.45 });
    const ends = list.map((l) => `${l.a} ${l.b} ${l.points.map((p) => p.toArray())}`).join(); if (old && old.ends !== ends) this.legs.delete(b); // pieces of ways are kept by the numbers of their passages: with one fewer those would be other rooms
    this.links.set(b, { at: now, shut, list, ends });
    return list;
  }
  /** Foot of the steps that lead straight away from an outside door, or null on level ground. A single step a good way off is none of its steps: that is the kerb of the pavement it stands at, and nobody goes down to the road first to come in from the side. */
  private foot(out: Vector3, inside: Vector3): Vector3 | null {
    const dir = new Vector3(out.x - inside.x, 0, out.z - inside.z).normalize(), q = new Vector3(), p = new Vector3();
    let y = out.y, level = 0, steps = 0, flat = 0;
    for (let k = 0.15; k < 4.5; k += 0.15) {
      p.copy(q.lengthSq() ? q : out).setY(y + 0.9); q.copy(out).addScaledVector(dir, k);
      const g = this.w.ground(q.x, q.z, y + 0.5);
      if (Math.abs(g.y - y) > 0.42 || !this.w.sees(p, new Vector3(q.x, g.y + 0.9, q.z))) return null;
      if (Math.abs(g.y - y) > 0.03) { if (!steps++) flat = level; level = 0; } else level += 0.15;
      y = g.y;
      if (steps && level >= 0.6) return steps === 1 && flat > 0.9 ? null : new Vector3(q.x, y, q.z);
      if (!steps && level > 2.7) return null;
    }
    return null;
  }
  /** Piece of a passage somebody stands on, or -1. */
  private along(l: Link, p: Vector3): number {
    for (let i = 0; i + 1 < l.points.length; i++) {
      const a = l.points[i], b = l.points[i + 1], x = b.x - a.x, z = b.z - a.z, len = Math.hypot(x, z), t = ((p.x - a.x) * x + (p.z - a.z) * z) / len, side = Math.abs((p.x - a.x) * z - (p.z - a.z) * x) / len, y = a.y + ((b.y - a.y) * t) / len;
      if (t > 0.03 && t < len - (l.door || l.wide < 0.35 ? 0.03 : 0.25) && side < l.wide && Math.abs(p.y - y) < 0.75) return i;
    }
    return -1;
  }
  /** Outside end of the entrance somebody would take who comes from there. */
  private gate(b: Building, from: Vector3, to: Vector3): Vector3 { let best = to, d = Infinity; for (const l of this.passages(b)) if (l.a === OUT || l.b === OUT) { const o = l.a === OUT ? l.points[0] : l.points[l.points.length - 1], k = o.distanceTo(from) + o.distanceTo(to) + price(l.door); if (k < d) { d = k; best = o; } } return best; }
  private crosses(b: Building, from: Vector3, to: Vector3): boolean { const a = b.root.worldToLocal(new Vector3().copy(from)), c = b.root.worldToLocal(new Vector3().copy(to)); for (let i = 1; i < 24; i++) if (b.plan.at(0, a.x + ((c.x - a.x) * i) / 24, a.z + ((c.z - a.z) * i) / 24) >= 0) return true; return false; }
}
/** Does a box reach into the one round these places, with so many metres to spare? */
const round = (all: readonly Vector3[], room: number): ((b: Box3) => boolean) => { const mine = new Box3().setFromPoints(all as Vector3[]).expandByScalar(room); return (b) => b.intersectsBox(mine); };
/** Which piece of a passage its door hangs in. */
function leafIn(l: Link): number { const p = l.points, d = l.door!.position; let k = 0; for (let i = 1; i + 1 < p.length; i++) if (flat(p[i], d) + flat(p[i + 1], d) < flat(p[k], d) + flat(p[k + 1], d)) k = i; return k; }
/**
 * The world as the search for ways should see it. The search feels its way along both shoulders of a body, so that a wall thinner than
 * a body, met end-on, would go unnoticed, and at hip height, so that knee-high things would, too: this looks along the middle and lower as well.
 */
function careful(w: World): World {
  const last = new Vector3(), end = new Vector3(), a = new Vector3(), b = new Vector3();
  return {
    get version() { return w.version; }, get fixed() { return w.fixed; }, get patience() { return w.patience; }, stirs: () => w.stirs(),
    ground: (x: number, z: number, y?: number) => w.ground(x, z, y),
    beyond: (x: number, y: number, z: number) => w.beyond(x, y, z),
    free: (...box: Parameters<World['free']>) => w.free(...box), inside: (p: Vector3) => w.inside(p),
    sees: (p: Vector3, q: Vector3) => {
      const d = Math.hypot(p.x - last.x, p.z - last.z), pair = Math.abs(p.y - last.y) < 1e-6 && d > 0.5 && d < 0.62 && Math.abs(Math.hypot(q.x - end.x, q.z - end.z) - d) < 1e-3; // the other shoulder
      if (pair) { a.copy(p).add(last).multiplyScalar(0.5); b.copy(q).add(end).multiplyScalar(0.5); }
      last.copy(p); end.copy(q);
      if (!w.sees(p, q) || (pair && !w.sees(a, b))) return false;
      return !pair || w.sees(a.setY(a.y - 0.1), b.setY(b.y - 0.1));
    },
  } satisfies Pick<World, 'version' | 'fixed' | 'patience' | 'stirs' | 'ground' | 'beyond' | 'free' | 'inside' | 'sees'> as unknown as World;
}
/** What a door costs, in metres one would rather walk. */
function price(d: Door | null): number { return !d || d.angle > 60 ? 0 : !d.locked ? 0.6 : d.strength > 0 ? 5 + d.strength * 2.5 : 250; }
