import { Vector3 } from 'three/webgpu';
import type { Surface, WorldPart } from '../contract.ts';

/** Share of sound a surface swallows: low, middle and high notes. */
const SOFT: Record<Surface, [number, number, number]> = {
  concrete: [0.03, 0.05, 0.07], asphalt: [0.04, 0.06, 0.1], tile: [0.02, 0.03, 0.05], metal: [0.06, 0.05, 0.05], glass: [0.18, 0.06, 0.04], wood: [0.18, 0.1, 0.1], ice: [0.02, 0.03, 0.05], water: [0.01, 0.02, 0.03],
  gravel: [0.25, 0.5, 0.7], dirt: [0.15, 0.35, 0.5], mud: [0.15, 0.3, 0.45], sand: [0.2, 0.4, 0.55], grass: [0.12, 0.45, 0.7], leaves: [0.12, 0.35, 0.65], snow: [0.4, 0.85, 0.95], carpet: [0.08, 0.3, 0.6], cloth: [0.12, 0.45, 0.7], flesh: [0.2, 0.4, 0.5],
};
/** What a sound loses on its way through something thin made of this: dB, and the note above which hardly anything passes. */
const THROUGH: Record<Surface, [number, number]> = {
  concrete: [23, 330], asphalt: [40, 150], tile: [24, 320], metal: [17, 480], glass: [14, 900], wood: [13, 620], ice: [26, 300], water: [26, 300], gravel: [40, 150], dirt: [40, 150], mud: [40, 150], sand: [40, 150], grass: [2, 5000], leaves: [1.5, 5500], snow: [30, 250], carpet: [10, 900], cloth: [2, 4500], flesh: [3, 1800],
};
const N = 32, C = 343, FAR = 420, RIM = 60;
/** Even directions over the sphere, in an order that jumps about. */
const DIRS = Array.from({ length: N }, (_, i) => { const y = 1 - (2 * i + 1) / N, a = i * 2.39996, r = Math.sqrt(1 - y * y); return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r); });
interface Wall { n: Vector3; d: number; hard: number; age: number }
const v = new Vector3();

/** The place the microphone is in, felt out with one ray per step: how long sound lingers, how loud, what throws it back. */
export class Surroundings {
  /** Reverberation time in seconds for low, middle and high notes. */
  readonly t60: [number, number, number] = [0.3, 0.3, 0.2];
  /** How far sound flies between two walls, metres; loudness of the hall against the direct sound at 1 m. */
  free = 6;
  level = 0.05;
  /** 0 under the open sky .. 1 under a roof. */
  roof = 0;
  /** Sources farther away than this belong to another room or to the open country. */
  get reach(): number { return this.free * (1.5 + 1.2 * this.roof); }
  readonly walls: Wall[] = [];
  private dist = new Float32Array(N).fill(RIM);
  private hit = new Uint8Array(N);
  private area = new Float32Array(N).fill(RIM * RIM);
  private soft = Array.from({ length: N }, () => [1, 1, 1] as [number, number, number]);
  private leafy = new Uint8Array(N);
  private i = 0;
  private known = 0;
  private turn = 0;
  private ask: { n: Vector3; hard: number } | null = null;

  /** Forget everything, as after a cut to another place. The next `N` rays are then sent at once. */
  reset(): void { this.known = 0; this.walls.length = 0; }

  step(world: WorldPart, at: Vector3, ignore: readonly unknown[]): void {
    const o = { ignore, people: false, vehicles: 'block' } as const;
    if (this.known < N) { for (let k = 0; k < N; k++) this.feel(world, at, o); this.known = N; this.sum(1); return; }
    // Every third ray looks after a wall that answers: straight at it, where its echo comes from.
    if (++this.turn % 3 === 0 && (this.ask || this.walls.length)) this.wall(world, at, o); else this.feel(world, at, o);
    this.sum(0.05);
  }
  private feel(world: WorldPart, at: Vector3, o: { ignore: readonly unknown[]; people: boolean; vehicles: 'block' }): void {
    const k = (this.i = (this.i + 13) % N), h = world.ray(at, DIRS[k], FAR, o);
    if (!h || h.distance > FAR) { this.hit[k] = 0; this.dist[k] = RIM; this.area[k] = RIM * RIM; return; }
    const cos = Math.max(0.2, Math.abs(h.normal.dot(DIRS[k]))), d = Math.min(h.distance, RIM), s = SOFT[h.surface] ?? SOFT.concrete;
    this.hit[k] = h.distance < RIM ? 1 : 0; this.dist[k] = d; this.area[k] = Math.min((d * d) / cos, RIM * RIM); this.soft[k][0] = s[0]; this.soft[k][1] = s[1]; this.soft[k][2] = s[2]; this.leafy[k] = h.surface === 'leaves' || h.surface === 'grass' ? 1 : 0;
    if (!this.ask && Math.abs(h.normal.y) < 0.4 && s[1] < 0.3 && h.distance * cos > 1.2) this.ask = { n: h.normal.clone(), hard: 1 - s[1] };
  }
  private wall(world: WorldPart, at: Vector3, o: { ignore: readonly unknown[]; people: boolean; vehicles: 'block' }): void {
    const a = this.ask; this.ask = null; let w: Wall | undefined;
    if (a && !(w = this.walls.find((x) => x.n.dot(a.n) > 0.97))) { if (this.walls.length < 7) this.walls.push((w = { n: a.n, d: 0, hard: a.hard, age: 0 })); }
    w ??= this.walls.reduce((x, y) => (y.age > x.age ? y : x), this.walls[0]);
    if (!w) return;
    const h = world.ray(at, v.copy(w.n).negate(), FAR, o);
    if (h && h.normal.dot(w.n) > 0.9) { w.d = w.d ? h.distance : h.distance; w.hard = 1 - (SOFT[h.surface] ?? SOFT.concrete)[1]; w.age = 0; for (const x of this.walls) if (x !== w) x.age++; } else this.walls.splice(this.walls.indexOf(w), 1);
  }
  private sum(ease: number): void {
    let n = 0, d = 0, area = 0, up = 0, roofed = 0; const soft = [0, 0, 0];
    for (let k = 0; k < N; k++) {
      if (DIRS[k].y > 0.35) { up++; if (this.hit[k] && !this.leafy[k]) roofed++; }
      if (!this.hit[k]) continue;
      n++; d += this.dist[k]; area += this.area[k]; for (let b = 0; b < 3; b++) soft[b] += this.soft[k][b] * this.area[k];
    }
    const roof = roofed / Math.max(1, up); this.roof += (roof - this.roof) * ease;
    if (!n) { this.level += (0 - this.level) * ease; return; }
    // Eyring: at every flight a share of the sound leaves through the openings or stays in the walls. Furniture and air take a little more.
    const open = 1 - n / N, free = (d / n) * 1.05, S = (4 * Math.PI * area) / n; let mid = 1;
    for (let b = 0; b < 3; b++) { const a = Math.min(0.97, soft[b] / area + 0.05 + b * 0.015), left = Math.max(0.02, (1 - open) * (1 - a)), t = (0.0402 * free * (roof > 0.5 ? 1 : 1.6)) / -Math.log(left); this.t60[b] += (Math.min(9, Math.max(0.08, t)) - this.t60[b]) * ease; if (b === 1) mid = left; }
    this.free += (Math.max(0.6, free) - this.free) * ease;
    this.level += (Math.min(6, Math.sqrt((50.3 * mid) / (S * -Math.log(mid)))) - this.level) * ease;
  }
}

/** How a sound gets from its source to the microphone when something is in the way. */
export interface Way { /** Loss in dB, and the note where treble starts to go. */ db: number; hz: number; /** Where it seems to come from, and how far it has travelled; null = straight. */ via: Vector3 | null; length: number }
const p = new Vector3(), q = new Vector3(), side = new Vector3(), dir = new Vector3();
const SIDES: [number, number][] = [[0.7, 0], [-0.7, 0], [0, 1.1], [1.9, 0], [-1.9, 0], [0, 2.6], [4.5, 0], [-4.5, 0]];

/** Listens round corners: past the edge of a trunk, over a wall, through an open door, or else through the wall itself. */
export class Ways {
  private world: WorldPart;
  /** Seconds until the next long search is allowed: finding a way through a house costs more than a ray. */
  private rest = 0;
  constructor(world: WorldPart) { this.world = world; }
  step(dt: number): void { this.rest -= dt; }

  /** Fills `w` and returns it. `search` allows a look for open doors. */
  find(w: Way, from: Vector3, mic: Vector3, ignore: readonly unknown[], search: boolean): Way {
    const r = from.distanceTo(mic), o = { ignore, people: false, vehicles: 'block' } as const; w.via = null; w.length = r; w.db = 0; w.hz = 20000;
    if (r < 0.4 || this.world.sees(mic, from, ignore)) return w;
    const a = this.world.ray(mic, dir.subVectors(from, mic), r, o); if (!a) return w;
    // Leaves and curtains are no walls: go on behind them.
    if (a.surface === 'leaves' || a.surface === 'cloth' || a.surface === 'grass') { const t = THROUGH[a.surface]; w.db = t[0]; w.hz = t[1]; if (this.world.sees(p.copy(a.point).addScaledVector(dir.normalize(), 0.3), from, ignore)) return w; }
    // Round the edge.
    dir.subVectors(from, mic).normalize(); side.set(-dir.z, 0, dir.x).normalize(); const back = this.world.ray(from, q.copy(dir).negate(), r, o), mid = back ? (a.distance + r - back.distance) / 2 : a.distance; let best = Infinity;
    for (const [s, up] of SIDES) {
      p.copy(mic).addScaledVector(dir, mid).addScaledVector(side, s); p.y += up; const more = p.distanceTo(mic) + p.distanceTo(from) - r; if (more > best) continue;
      if (this.world.sees(mic, p, ignore) && this.world.sees(p, from, ignore)) { best = more; w.db = 4 + Math.min(9, 5 * Math.sqrt(more)); w.hz = 3200 / (1 + 2.5 * more); w.length = r + more; w.via = more > 0.25 ? (w.via ?? new Vector3()).copy(p) : null; if (more < 0.6) break; }
    }
    if (best < Infinity) return w;
    // Through the wall: every layer takes its share.
    let db = 0, hz = 20000, at = 0; p.copy(mic); for (let k = 0; k < 4; k++) { const h = k ? this.world.ray(p, dir, r - at, o) : a; if (!h) break; const t = THROUGH[h.surface] ?? THROUGH.concrete; db += k ? t[0] * 0.55 : t[0]; hz = Math.min(hz, t[1]); p.copy(h.point).addScaledVector(dir, 0.35); at = p.distanceTo(mic); if (at >= r) break; }
    w.db = Math.min(46, db); w.hz = hz; w.length = r; w.via = null;
    // Through an open door, as one would walk.
    if (search && r < 26 && this.rest <= 0) {
      this.rest = 0.4; const feet = q.copy(mic).setY(this.world.ground(mic.x, mic.z, mic.y).y), way = this.world.path(feet, p.copy(from).setY(this.world.ground(from.x, from.z, from.y + 0.3).y)), end = way.at(-1);
      if (way.length > 1 && end && Math.hypot(end.x - from.x, end.z - from.z) < 1.2) { let l = feet.distanceTo(way[0]); for (let i = 1; i < way.length; i++) l += way[i].distanceTo(way[i - 1]); const bends = way.length - 1, loss = 4 + 3.5 * bends; if (loss + 20 * Math.log10(l / r) < w.db) { w.db = loss; w.hz = 3600 / bends; w.length = Math.max(l, r); w.via = way[0].clone().setY(mic.y); } }
    }
    return w;
  }
}
void C;
