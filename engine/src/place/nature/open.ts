import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, RGBAFormat, SphereGeometry, Vector3 } from 'three/webgpu';
import type { Area, Built, Game, Place, Surface } from '../../contract.ts';
import type { Claimed } from '../../world/claims.ts';
import { fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { presentOf, sightsOf } from '../../core/seats.ts';
import { slow, tame } from './brush.ts';
import { ends, type Left, misplaced, square, trace } from './edge.ts';
import { type FenceKind, fenceMaterial } from './fences.ts';
import { Flora } from './flora.ts';
import { Ground, type GroundOptions, laneMap, type P2, wander } from './ground.ts';
import { addHeights, isLater, lay, whenClaimed, yields } from './heights.ts';
import { barkMaterial, type FloorSheets, floorMaterial, leafMaterial, murkMaterial, stoneMaterial, seaMaterial, snowed, swell, unsaid, waterMaterial, weather } from './materials.ts';
import { clamp, coarse, fbm2, noise2, smooth } from './noise.ts';
import { Palette } from './palette.ts';
import { Planter } from './planter.ts';
import { Carpet } from './carpet.ts';
import { occupied } from './cover.ts';
import { inAny, Spacing } from './planting.ts';
import { abide, drawn, drops, settle } from './presence.ts';
import { rock } from './plants.ts';
import { pictureMaterial } from './sow.ts';
import { prop } from './things.ts';
import { sheetsFor, WEARS } from './crowns.ts';
import { shapesThere } from './looks.ts';
import { SPECIES, type Species, YOUNG } from './trees.ts';

/** Is there room for something that needs so many metres? */
type Free = (x: number, z: number, room: number) => boolean;
/**
 * What fields, parks, deserts and beaches have in common: walkable ground out to a far edge, a floor of four scans, things that
 * grow, all planted on the first step round whatever the game has put there.
 */
export class Open extends Planter {
  readonly ground: Ground;
  readonly flora: Flora;
  readonly keep: Area[] = [];
  readonly half: number;
  readonly sheets: Palette; readonly barks: Palette; readonly floors: Palette;
  private planted = false;
  private carpets: Carpet[] = [];
  private readonly wearMap: DataTexture;
  private readonly lanes: { map: DataTexture; bytes: Uint8Array; track: 'walk' | 'ruts' } | null = null;
  private later: ((free: Free) => void)[] = [];
  private eachPicture: ((eye: Vector3) => void)[] = [];
  /** Runs when the place is over. */
  readonly last: (() => void)[] = [];
  /** Metres to where the world ends on foot. */
  readonly toEnd: (p: Place) => number;
  readonly left: Left;
  readonly bright: number;

  constructor(g: Game, name: string, o: { size: number; far: number; seed: number; shape: GroundOptions['shape']; paths?: { points: P2[]; width: number }[]; streams?: { points: P2[]; width: number }[]; floor: FloorSheets; wear: (x: number, z: number, g: Ground) => [number, number, number, number]; leaf: string[]; bark: string[]; surface: (x: number, z: number, g: Ground) => Surface; stone?: string; moss?: number; cells?: number; bright?: number; /** Resolution of the barks, and how dark they are. */ barkSize?: number; dark?: number; /** Metres left to where one can walk no farther, the fence that stands there (as far down as `deepest`), and how much of his pace a place leaves whoever walks. */ end: Left; fence: FenceKind; deepest?: number; hold?: (x: number, z: number) => number }) {
    super(g, new Random(1).fork(`${name} ${o.seed}`)); this.half = o.size / 2; this.root.name = name; this.root.userData.sown = true; this.bright = o.bright ?? 1;
    settle(g, this.root);
    const total = o.size + o.far * 2, where = 'place.' + name;
    this.ground = new Ground({ beside: { claims: () => (g.world as any).claims ?? [], owner: this.root, half: this.half + 8 }, size: total, seed: o.seed, inner: this.half, cells: o.cells ?? 1024, shape: o.shape, trails: o.paths, streams: o.streams, surface: (x, z, q) => (weather.snow.value > 0.5 ? 'snow' : o.surface(x, z, q)) });
    this.sheets = Palette.of(g, o.leaf, where); this.barks = Palette.of(g, o.bark, where, o.barkSize ?? 512); this.floors = Palette.of(g, [...new Set([o.floor.litter, o.floor.bare, o.floor.green, o.floor.wet, o.stone ?? 'ground_cliff'])], where);
    snowed(g, (g as any).spec?.weather === 'snow' ? 1 : 0, o.moss ?? 0.2);
    const N = 1024, d = new Uint8Array(N * N * 4), G = this.ground;
    // The third value is what the grass round the camera grows by: none on somebody else's yard or road, whether it was there before or comes later.
    // So far away nothing is near: up to 24 m, for a road does not know it more exactly.
    const mown = (c: Claimed) => { if (c.owner !== this.root) for (let j = 0; j < N; j++) for (let i = 0; i < N;) { const far = c.out(G.x0 + ((i + 0.5) / N) * total, G.z0 + ((j + 0.5) / N) * total); if (far < 0) d[(j * N + i) * 4 + 2] = 0; i += Math.max(1, Math.floor((Math.min(far, 24) / total) * N)); } };
    const paint = () => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = o.wear(G.x0 + ((i + 0.5) / N) * total, G.z0 + ((j + 0.5) / N) * total, G), k = (j * N + i) * 4; for (let e = 0; e < 4; e++) d[k + e] = 255 * clamp(v[e]); } G.o.beside!.claims().forEach(mown); wear.needsUpdate = true; };
    const geo = new BufferGeometry(), wear = new DataTexture(d, N, N, RGBAFormat); wear.minFilter = wear.magFilter = LinearFilter; const late = whenClaimed(g, (c, gone) => { if (!gone && !isLater(geo)) { mown(c); wear.needsUpdate = true; } });
    if (o.floor.track && o.paths?.length) { const bytes = laneMap(o.paths, G.x0, G.z0, total, N), map = new DataTexture(bytes, N, N, RGBAFormat); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true; this.lanes = { map, bytes, track: o.floor.track }; }
    const floor = new Mesh(geo, floorMaterial(this.floors, wear, { x0: G.x0, z0: G.z0, size: total }, { ...o.floor, lanes: this.lanes?.map })); floor.name = name + ' ground'; floor.userData.wear = wear; floor.frustumCulled = false;
    (floor.material as any).color.setRGB(0.11 * this.bright, 0.1 * this.bright, 0.06 * this.bright);
    this.root.add(floor); lay(floor, G, [0.04, 0.5], paint); const deaf = yields(g, this.root, floor, G, addHeights(g, floor, G), [0.04, 0.5], paint);
    this.dark = o.dark ?? 0.86; this.flora = new Flora(g, { leaf: (n) => leafMaterial(this.sheets, n, { relief: 1.2, rich: 1, thin: 0.6 }), bark: (n) => barkMaterial(this.barks, n, { dark: o.dark ?? 0.86 }), stone: (n) => stoneMaterial(this.floors, o.stone ?? 'ground_cliff', n), fence: (n) => fenceMaterial(n), picture: (n) => pictureMaterial(this.pictures!, n, 0.95) });
    this.wearMap = wear; this.left = o.end; this.toEnd = ends(g, this.root, o.end);
    this.flora.reach = 900; this.flora.home = this.root;
    abide(g, `${name} ${this.root.id}`, this.root, {
      begin: () => this.sowing(name, o),
      step: (dt) => { this.flora.step(dt); if (o.hold) for (const p of presentOf(g)) if (!p.vehicle) slow(g, o.hold(p.position.x, p.position.z), p); },
      frame: (dt) => { this.frame(dt); for (const f of this.eachPicture) f(this.g.engine.eye.position); }, through: (view, eye) => { this.through(view, eye); for (const f of this.eachPicture) f(eye); },
      end: () => { unsaid(g); deaf(); late(); this.end(); this.carpets.forEach((c) => c.end()); geo.dispose(); wear.dispose(); this.lanes?.map.dispose(); G.fade(); for (const f of this.last) f(); drops(g, this.root); },
    });
  }
  private *sowing(name: string, o: ConstructorParameters<typeof Open>[2]): Generator<unknown, void, void> {
    const { g, ground: G } = this; this.planted = true; G.planted(); const taken = occupied(g, G), free: Free = (x, z, r) => !taken(x, z, r) && !G.covered(x, z, r) && !inAny(this.keep, x, z);
    // The fence stands a hand behind the end; thicker things keep off it.
    this.fence(o.fence, trace((x, z) => o.end(x, z) + 0.4, [0, 0]), (o.paths ?? []).map((p) => p.points), free, o.deepest); for (const f of this.later.splice(0)) { f((x, z, r) => (r < 0.3 || Math.abs(o.end(x, z) + 0.4) > 0.3 + r * 0.6) && free(x, z, r)); yield; }
    this.cast(); yield shapesThere(); this.plant(); misplaced(g, name, o.end);
  }
  /** Metres to the right of the nearest lane's middle and outside its edge, at most 4. */
  lane(x: number, z: number): { side: number; edge: number } {
    const G = this.ground, n = 1024, q = this.lanes?.bytes, i = Math.floor(((x - G.x0) / ((G.nx - 1) * G.cell)) * n), j = Math.floor(((z - G.z0) / ((G.nx - 1) * G.cell)) * n); if (!q || i < 0 || j < 0 || i >= n || j >= n) return { side: 4, edge: 4 };
    const k = (j * n + i) * 4, v = (e: number) => (q[k + e] / 255) * 8 - 4; return v(1) <= v(3) ? { side: v(0), edge: v(1) } : { side: v(2), edge: v(3) };
  }
  protected y(x: number, z: number): number { return this.ground.y(x, z); }
  protected up(x: number, z: number): readonly [number, number, number] { return this.ground.slope(x, z); }
  /** Runs on the first step of the game, when everything else stands. */
  onPlant(f: (free: Free) => void): void { this.later.push(f); }
  clear(a: Area): void { if (this.planted) fail('clear', 'everything has grown already', 'call it in build(), right after making the place.'); this.keep.push(a); }

  stones(n = 4, flat = 0.62): number[] { let ids = this.made.get('stone' + flat); if (!ids) this.made.set('stone' + flat, (ids = [...Array(n)].map((_, i) => { const k = this.flora.kind({ name: 'stone', looks: [{ parts: { stone: rock(50 + i, 0, 3, flat) }, far: 26 }, { parts: { stone: rock(50 + i, 0, 2, flat) }, far: 95 }, { parts: { stone: rock(50 + i, 0, 1, flat) }, far: 260 }], radius: 1.3, middle: 0.4 }), trunk: Matrix4[] = []; this.stems.push({ mold: rock(50 + i, 0, 1, flat, true), at: trunk }); this.posts.push(this.stems.at(-1)!); this.shapes.set(k, { trunk, crown: null }); return k; }))); return ids; }
  /** Tries places all over an area about `every` metres apart; `like` says how much it likes one, 0..1. */
  sow(every: number, reach: number, like: (x: number, z: number) => number, fn: (x: number, z: number) => void): void { const r = this.rng, n = Math.ceil((reach * 2) / every); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -reach + (i + r.next()) * every, z = -reach + (j + r.next()) * every; if (r.next() < like(x, z)) fn(x, z); } }
  /** Grass all round the camera, wherever the third value of `wear` is high. */
  carpet(o: { sheet: string; tall: number; step?: number; share?: number; tint?: number; count?: number; wide?: number; from?: number }): void { this.carpets.push(new Carpet(this.g, this.root, this.ground, this.wearMap, this.sheets, o, this.lanes ?? undefined)); }

  /** Runs before every picture for as long as the place can be seen. */
  onFrame(f: (eye: Vector3) => void): void { this.eachPicture.push(f); }
  built(spots: Record<string, P2>): Built & { height(x: number, z: number): number; clear(area: Area): void; toEnd(p: Place): number; wild: number } { const G = this.ground, F = this.flora, P = Object.entries(spots), are = G.peeks(P.map(([, p]) => p)); return { object: this.root, spots: Object.fromEntries(P.map(([k, p], i) => [k, new Vector3(p[0], are[i].y, p[1])])), contains: (p) => Math.abs(p.x) < this.half && Math.abs(p.z) < this.half, height: (x, z) => G.y(x, z), clear: (a) => this.clear(a), toEnd: this.toEnd, get wild() { return F.wild; }, set wild(v) { F.wild = tame('wild', v); } }; }
}
const lines = (where: string, v: unknown): P2[][] => { if (!Array.isArray(v) || !v.length || v.some((l) => !Array.isArray(l) || l.length < 2 || l.some((p: any) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)))) fail(where, Array.isArray(v) && !v.length ? 'there is not one lane or path' : 'a lane or path is not a list of places', 'write it as [[[0, 40], [5, 0], [-20, -45]]]: a list of lines, each with at least two points [x, z]. Left out, it has some of its own.'); return v as P2[][]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export interface Spread extends Built { height(x: number, z: number): number; clear(area: Area): void; /** Bushes and high grass answer a body: 1 as it is, 0 not at all. */ wild: number; readonly paths: readonly (readonly P2[])[]; /** Metres to where the world ends for whoever is on foot: a fence with its gates shut, at the shore the sea as well. Negative behind it. */ toEnd(p: Place): number }

// ------------------------------------------------------------------------------------------------ countryside
export interface CountrysideOptions { /** Metres across. Default 300. */ size?: number; /** Lanes as lists of points. Default: one across, one joining it. */ lanes?: readonly (readonly [number, number][])[]; /** Farm buildings by the lane. Default true. */ farm?: boolean; /** Wooden power line along the lane. Default true. */ wires?: boolean; /** 0 flat .. 1 hilly. */ hills?: number; seed?: number | string }
export function countryside(g: Game, opts: CountrysideOptions = {}): Spread {
  const o = options('place.countryside', opts, { size: ['positive', 300], lanes: 'array?', farm: ['boolean', true], wires: ['boolean', true], hills: ['number', 0.4], seed: ['integer', 3] }), half = o.size / 2, s = o.seed * 5.7, R = new Random(1).fork('fields ' + o.seed);
  if (o.size < 60 || o.size > 700) fail('place.countryside', `the size is ${o.size} m`, 'use 60 to 700.');
  const far = 170, month = +(((g as any).spec?.date as string | undefined) ?? '1994-07').slice(5, 7), winter = month >= 12 || month <= 3, autumn = month >= 10 && month < 12, late = month === 9, given = o.lanes ? lines('place.countryside', o.lanes) : [[[-half - far, 14], [-half * 0.4, 4], [half * 0.35, -6], [half + far, 10]], [[-half * 0.05, 0], [half * 0.05, -half * 0.5], [-half * 0.1, -half - far]]] as P2[][], lanes = given.map((l, i) => ({ points: wander(l, o.seed + i, 0.7), width: i ? 2.6 : 3.4 }));
  // Fields: cells of an uneven net, each with its own crop; hedges stand on the lines between them.
  const F = 74, seeds = new Map<number, P2>(), seedOf = (i: number, j: number): P2 => { let p = seeds.get(i * 1000 + j); if (!p) seeds.set(i * 1000 + j, (p = [(i + 0.5 + 0.36 * noise2(i * 1.7 + s, j * 2.3)) * F, (j + 0.5 + 0.36 * noise2(i * 2.9, j * 1.3 + s)) * F])); return p; }, field = (x: number, z: number) => { const ci = Math.floor(x / F), cj = Math.floor(z / F); let a = 1e9, b = 1e9, id = 0; for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const p = seedOf(i, j), d = Math.hypot(p[0] - x, p[1] - z); if (d < a) { b = a; a = d; id = (((i * 73 + j * 151) % 97) + 97) % 97; } else if (d < b) b = d; } return { edge: (b - a) / 2, id }; }, crop = (id: number) => (['meadow', 'stubble', 'plough', 'meadow', 'corn'] as const)[id % 5];
  const out = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) - half, woods = square(half + 96, 30), end = (x: number, z: number) => woods(x, z) + 14 * noise2(x / 75, z / 75 + s), rise = (x: number, z: number) => smooth(40, far, out(x, z)) * (13 + 9 * noise2(x / 120, z / 120 + s)), shape = (x: number, z: number, rough: boolean) => rise(x, z) + o.hills * (9 * fbm2(x / 190 + s, z / 190, 2) + 1.6 * noise2(x / 47, z / 47 + s)) + (rough ? 0.05 * noise2(x / 1.9, z / 1.9) + (() => { const f = field(x, z); return f.edge < 1.6 ? 0.28 * smooth(1.6, 0.3, f.edge) : 0; })() : 0);
  const grass = winter || autumn ? 'grass_dry' : 'grass_green', oaks = (winter ? ['bare'] : autumn ? ['oak_fall', 'beech_fall'] : ['oak', 'beech']) as (keyof typeof SPECIES)[], bush = autumn ? 'bush_fall' : late ? 'bush_late' : 'bush', wears = (k: string) => WEARS[late ? k + '_late' : k];
  const p = new Open(g, 'countryside', { size: o.size, far, seed: o.seed, shape, paths: lanes, end, fence: 'stock', floor: { litter: 'ground_furrows', bare: 'ground_stones', green: 'ground_grass', wet: 'ground_dry', size: 2.4, dry: true, greens: winter || autumn ? [1.25, 1.05, 0.62] : [0.72, 1.12, 0.5], wets: [1, 0.86, 0.55], track: 'ruts' }, leaf: [...new Set([...oaks.flatMap((k) => (wears(k) ? sheetsFor(wears(k)) : SPECIES[k].leaf) as readonly string[]), grass, 'grass_dry', ...(winter ? [] : sheetsFor([bush])), 'twigs_bare'])], bark: ['bark_oak', 'bark_beech', 'bark_dark'], surface: (x, z, q) => (q.read(q.toPath, x, z) < 0.6 ? 'gravel' : crop(field(x, z).id) === 'plough' ? 'mud' : 'grass'),
    wear: (x, z, q) => { const f = field(x, z), c = crop(f.id), t = q.read(q.toPath, x, z); return [0, c === 'plough' && t > 2.4 ? 1 : 0.1, (c === 'meadow' || c === 'corn' ? 0.95 : 0.15) + smooth(3.4, 1.2, f.edge) + smooth(3.5, 1.4, t) * 0.8, c === 'stubble' ? smooth(1.8, 2.8, f.edge) : 0]; } });
  p.onPlant((free) => {
    const G = p.ground, lane = (x: number, z: number) => G.read(G.toPath, x, z), wear = (k: string) => (wears(k) ? { foliage: wears(k), full: autumn ? 0.85 : 1, spread: 1.25 } : undefined), T = oaks.flatMap((k) => p.trees('tree ' + k, { ...SPECIES[k], clear: 0.2, crown: 5, h: [10, 15], n1: 24, n2: winter ? 9 : 7, per: 2 } as Species, 2, undefined, wear(k))), H = winter ? p.trees('hedge', { ...YOUNG.brush, leaf: ['twigs_bare'], bare: true, h: [1.6, 2.6], crown: 1.25, spray: 0.62, n1: 12, n2: 3, per: 3, stems: 3 } as Species, 4, [16, 44]) : p.bushes('hedge', { foliage: [bush], height: [1.5, 2.6], wide: [0.85, 1.25] }, 5), D = p.tufts('grass_dry', { size: 0.6, count: 4, spread: 0.7, far: 70 }), room = new Spacing(12);
    p.carpet({ sheet: grass, tall: 0.34, tint: winter ? 0.8 : 1.1 });
    const E = p.trees('edge', { ...SPECIES[oaks[0]], clear: 0.04, crown: 5.4, h: [9, 14], n1: 18 } as Species, 4, winter ? [30, 60] : undefined, winter ? undefined : { foliage: wears(oaks[0]), full: 0.8, low: 0.02 });
    p.sow(5.2, half + far - 5, (x, z) => (end(x, z) < -2 ? 0.9 : 0), (x, z) => { // the wood begins behind the fence
      if (lane(x, z) > 4) p.put(p.rng.pick(E), x, z, p.rng.range(0.6, 1.35), { shade: false }); });
    p.sow(1.25, half + far - 6, (x, z) => { const f = field(x, z); return f.edge < 0.75 ? 0.85 : 0; }, (x, z) => { if (lane(x, z) < 3.4 || !free(x, z, 1) || noise2(x / 23 + s, z / 23) < -0.42) return; p.put(p.rng.pick(H), x, z, p.rng.range(0.75, 1.2), { shade: Math.max(Math.abs(x), Math.abs(z)) < half }); });
    p.sow(17, half + far - 8, (x, z) => (field(x, z).edge < 3 ? 0.55 : crop(field(x, z).id) === 'meadow' ? 0.05 : 0), (x, z) => { if (lane(x, z) < 4 || !free(x, z, 3) || !room.free(x, z, 9)) return; room.take(x, z, 9); p.put(p.rng.pick(T), x, z, p.rng.range(0.7, 1.2)); });
    // Grass between the wheel tracks and along them, kept short by wheels; longer where nothing drives.
    const short = p.tufts(grass, { size: 0.2, count: 5, spread: 0.2, far: 42, sway: 0.2 }), rank = p.tufts(grass, { size: 0.36, count: 4, spread: 0.26, far: 60 });
    p.sow(0.36, half + 40, (x, z) => { const q = p.lane(x, z), a = Math.abs(q.side); return q.edge > 1 ? 0 : a < 0.5 ? 0.75 + 0.3 * noise2(x / 2.1, z / 2.1) : a > 1.18 ? 0.55 : 0; }, (x, z) => { if (!free(x, z, 0.1)) return; const a = Math.abs(p.lane(x, z).side); p.put(p.rng.pick(a < 1.5 ? short : rank), x, z, p.rng.range(0.55, 1.2) * (a < 0.5 ? 0.9 : 1), { lean: true, tint: winter ? 0.8 : 1.05 }); });
    p.sow(1.3, half, (x, z) => { const f = field(x, z), t = lane(x, z); return t < 0.9 ? 0 : f.edge < 2.4 || t < 2.4 ? 0.6 : crop(f.id) === 'meadow' ? 0.05 : 0.02; }, (x, z) => { if (free(x, z, 0.1)) p.put(p.rng.pick(D), x, z, p.rng.range(0.55, 1.25), { lean: true }); });
    p.sow(0.62, half, (x, z) => { const f = field(x, z); return crop(f.id) === 'corn' && f.edge > 2.6 && Math.abs(((x * 0.8 + z * 0.6) / 0.9) % 1) < 0.4 ? 0.8 : 0; }, (x, z) => { if (lane(x, z) > 2.5 && free(x, z, 0.2)) p.put(p.rng.pick(D), x, z, p.rng.range(1.5, 2.1), { tint: winter ? 0.8 : 1.05 }); });
  });
  const main = lanes[0].points, on = (t: number, e: number): { p: P2; a: number } => { const i = Math.max(1, Math.min(main.length - 2, Math.round(t * (main.length - 1)))), q = main[i + 1] ?? main[i], dx = q[0] - main[i - 1][0], dz = q[1] - main[i - 1][1], l = Math.hypot(dx, dz) || 1; return { p: [main[i][0] - (dz / l) * e, main[i][1] + (dx / l) * e], a: (Math.atan2(dx, -dz) * 180) / Math.PI }; };
  let farm: P2 = [half * 0.3, half * 0.2];
  if (o.farm) { const b = on(0.62, 26); farm = on(0.62, 19).p; /* before its gate, not in the barn */ prop(g, p.root, 'barn_red', { at: [b.p[0], b.p[1]], facing: b.a - 90 }); const c = on(0.645, 34); prop(g, p.root, 'grain_silo', { at: [c.p[0], c.p[1]], facing: 0 }); for (let i = 0; i < 5; i++) { const h = on(0.6 + R.range(-0.01, 0.012), 13 + R.range(0, 5)); prop(g, p.root, 'hay_bale', { at: [h.p[0], h.p[1]], facing: R.range(0, 360) }); } }
  if (o.wires) { const every = 42, n = Math.max(1, Math.floor((main.length * 0.5) / every)); let last: Vector3 | null = null; const top: [Vector3, Vector3][] = []; for (let i = 0; i <= n; i++) { const q = on(i / n, -5.2), y = p.ground.y(q.p[0], q.p[1]); if (!prop(g, p.root, 'power_pole_simple', { at: [q.p[0], y - 0.3, q.p[1]], facing: q.a + 90 })) break; const v = new Vector3(q.p[0], y + 8.3, q.p[1]); if (last) top.push([last, v]); last = v; } if (top.length) p.root.add(wires(top)); }
  return Object.assign(p.built({ lane_start: main[Math.round(main.length * 0.3)], lane_end: main[Math.round(main.length * 0.7)], farm, crossing: lanes[1]?.points[0] ?? main[main.length >> 1] }), { paths: lanes.map((l) => l.points) });
}
/** Hanging wires as thin ribbons that always show their edge. */
export function wires(spans: readonly [Vector3, Vector3][], sag = 0.9, apart = [-1.1, -0.35, 0.95]): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [], r = 0.012;
  for (const [a, b] of spans) for (const e of apart) { const d = new Vector3().subVectors(b, a).setY(0).normalize(), sx = -d.z * e, sz = d.x * e, n = 12; for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(a.x, b.x, t) + sx, y = lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), z = lerp(a.z, b.z, t) + sz, k = pos.length / 3; for (let c = 0; c < 3; c++) { const q = (c / 3) * 6.283; pos.push(x - d.z * Math.cos(q) * r, y + Math.sin(q) * r, z + d.x * Math.cos(q) * r); nrm.push(-d.z * Math.cos(q), Math.sin(q), d.x * Math.cos(q)); } if (i) for (let c = 0; c < 3; c++) { const u = k - 3 + c, v = k - 3 + ((c + 1) % 3); idx.push(u, v, u + 3, v, v + 3, u + 3); } } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx);
  const m = new Mesh(g, WIRE()); m.name = 'wires'; m.userData.rays = false; m.userData.solid = false; m.frustumCulled = false;
  return m;
}
let wire: MeshStandardMaterial | null = null;
const WIRE = (): MeshStandardMaterial => (wire ??= new MeshStandardMaterial({ color: 0x161616, roughness: 0.6 }));

// ------------------------------------------------------------------------------------------------ desert
export interface DesertOptions { /** Metres across. Default 400. */ size?: number; /** 'stony' plain with scrub and rock, or 'dunes'. */ kind?: 'stony' | 'dunes'; /** A dry river bed through it. Default true. */ wadi?: boolean; /** Vehicle tracks as lists of points. */ tracks?: readonly (readonly [number, number][])[]; seed?: number | string }
export function desert(g: Game, opts: DesertOptions = {}): Spread {
  const o = options('place.desert', opts, { size: ['positive', 400], kind: ['stony|dunes', 'stony'], wadi: ['boolean', true], tracks: 'array?', seed: ['integer', 5] }), half = o.size / 2, s = o.seed * 3.9, far = 420, dunes = o.kind === 'dunes';
  if (o.size < 60 || o.size > 900) fail('place.desert', `the size is ${o.size} m`, 'use 60 to 900.');
  const tracks = (o.tracks ? lines('place.desert', o.tracks) : [[[-half - 200, 20], [-half * 0.3, 6], [half * 0.3, -8], [half + 200, 14]]] as P2[][]).map((l, i) => ({ points: wander(l, o.seed + i, 1.4), width: 3 })), bed = o.wadi && !dunes ? wander([[-half * 0.8, -half - far * 0.8], [-half * 0.35, -half * 0.3], [half * 0.1, half * 0.25], [half * 0.5, half + far * 0.8]], o.seed + 9, 9) : null;
  const near = !bed ? () => 1e3 : coarse((x, z) => { let d = 1e9; for (let i = 0; i < bed.length; i += 6) d = Math.min(d, (bed[i][0] - x) ** 2 + (bed[i][1] - z) ** 2); return Math.sqrt(d); }, half + far + 4, 4), dune = (x: number, z: number, l: number) => { const u = (x * 0.86 + z * 0.5 + 26 * noise2(x / 130 + s, z / 130)) / l, f = u - Math.floor(u), q = f < 0.72 ? smooth(0, 0.72, f) : 1 - smooth(0.72, 1, f) ; return q * (0.55 + 0.45 * noise2(x / (l * 2.2), z / (l * 2.2) + s)); };
  const shape = (x: number, z: number, rough: boolean) => { const out = Math.max(Math.abs(x), Math.abs(z)) - half, edge = smooth(30, far * 0.8, out), w = near(x, z); let y = dunes ? 7.5 * dune(x, z, 74) + 1.1 * dune(z * 1.1, x, 21) : 3 * fbm2(x / 210 + s, z / 210, 2) + 0.5 * noise2(x / 34, z / 34 + s); y += edge * (dunes ? 16 * dune(x, z, 170) : 34 * Math.max(0, fbm2(x / 240 - s, z / 240 + s, 4) + 0.35) ** 1.3); y -= 1.5 * smooth(17, 6, w + 3 * noise2(x / 15, z / 15)); if (rough) y += dunes ? 0.012 * Math.sin((x * 0.86 + z * 0.5) * 17 + 3 * noise2(x / 2.2, z / 2.2)) : 0.05 * noise2(x / 2.3, z / 2.3) + 0.03 * noise2(x / 0.8, z / 0.8); return y; };
  const p = new Open(g, 'desert', { size: o.size, far, seed: o.seed, shape, paths: tracks, end: square(half + 185, 14), fence: 'wire', floor: { litter: dunes ? 'ground_sand' : 'ground_stones', bare: 'ground_sand', green: 'ground_sand', wet: 'ground_gravel', size: 3.2, tint: 1.05, dry: true, litters: dunes ? [1, 1, 1] : [1.42, 1.14, 0.84], bares: [0.94, 0.89, 0.82], greens: [0.98, 0.92, 0.83], wets: [1.75, 1.27, 0.82], track: 'ruts', worn: dunes ? 0 : 0.7 }, leaf: ['grass_dry', 'branch_sage', 'twigs_bare'], bark: ['bark_dark'], stone: 'ground_rock', moss: 0, bright: 2.6, surface: () => 'sand',
    wear: (x, z) => { const w = near(x, z); return [clamp(0.5 * smooth(0.05, 0.4, fbm2(x / 26, z / 26 + s, 3)) + smooth(12, 5, w) * 0.4), dunes ? 1 : 0.8, dunes ? 0 : smooth(0.1, 0.5, noise2(x / 44 + 7, z / 44)), smooth(9, 4, w) * smooth(-0.3, 0.3, noise2(x / 6, z / 6))]; } });
  p.onPlant((free) => {
    const G = p.ground, S = p.stones(4, 0.7), D = p.tufts('grass_dry', { size: 0.36, count: 4, spread: 0.45, far: 90 }), B = p.tufts('branch_sage', { size: 0.62, count: 5, spread: 0.5, far: 200, planes: 2, sway: 0.5 }), T = p.tufts('twigs_bare', { size: 0.7, count: 4, spread: 0.45, far: 160, planes: 2, sway: 0.4 }), t = (x: number, z: number) => G.read(G.toPath, x, z), few = dunes ? 0.08 : 1;
    p.sow(3.3, half + 150, (x, z) => few * (0.16 + 0.4 * smooth(0, 0.5, noise2(x / 31, z / 31 + s)) + 0.5 * smooth(22, 9, near(x, z)) * smooth(4, 9, near(x, z))), (x, z) => { if (t(x, z) > 2.2 && free(x, z, 0.4)) p.put(p.rng.pick(p.rng.chance(0.5) ? D : p.rng.chance(0.6) ? B : T), x, z, p.rng.range(0.55, 1.4), { lean: true, tint: 1.15 }); });
    p.sow(3.6, half + 230, (x, z) => (dunes ? 0 : 0.16 + 0.55 * smooth(0.25, 0.6, noise2(x / 38 - s, z / 38)) + 0.3 * smooth(12, 5, near(x, z))), (x, z) => { const big = p.rng.next() ** 4 * 1.7 + 0.06; if (t(x, z) > 1.8 + big && free(x, z, big)) p.put(p.rng.pick(S), x, z, big, { lean: true, sink: big * 0.28, shade: big > 0.22 }); });
  });
  return Object.assign(p.built({ middle: [0, 0], track_start: tracks[0].points[Math.round(tracks[0].points.length * 0.35)], track_end: tracks[0].points[Math.round(tracks[0].points.length * 0.65)], ...(bed ? { wadi: bed[bed.length >> 1] } : {}) }), { paths: tracks.map((l) => l.points) });
}

// ------------------------------------------------------------------------------------------------ shore
export interface ShoreOptions { /** Metres of beach. Default 260. */ size?: number; /** Dunes behind the beach, 0..1. */ dunes?: number; seed?: number | string }
/** A beach: the sea lies to the south (+Z), dunes with grass to the north. */
export function shore(g: Game, opts: ShoreOptions = {}): Spread {
  const o = options('place.shore', opts, { size: ['positive', 260], dunes: ['number', 0.7], seed: ['integer', 4] }), half = o.size / 2, s = o.seed * 4.3, far = 260;
  if (o.size < 60 || o.size > 600) fail('place.shore', `the size is ${o.size} m`, 'use 60 to 600.');
  const line = (x: number) => 26 + 9 * noise2(x / 74 + s, 1) + 3 * noise2(x / 21, s), shape = (x: number, z: number, rough: boolean) => { const d = line(x) - z, crest = smooth(26, 58, d) * o.dunes; let y = d > 0 ? 0.055 * d * smooth(-4, 14, d) + 0.35 * smooth(12, 17, d) : 0.07 * d; y += crest * (4.6 + 3.4 * noise2(x / 27, z / 27 + s) + 1.3 * noise2(x / 9, z / 9)); if (rough) y += 0.03 * noise2(x / 1.7, z / 1.7) + 0.012 * noise2(x / 0.5, z / 0.5); return y; };
  const path = [{ points: wander([[8, -half - 60], [2, -40], [-2, 6]], o.seed, 1.2), width: 1.3 }];
  const inland = square(half + 56, 9), wade = (x: number, z: number) => z - line(x); // one wades in up to the chest, slower and slower
  const p = new Open(g, 'shore', { size: o.size, far, seed: o.seed, shape, paths: path, end: (x, z) => Math.min(inland(x, z), 16 - wade(x, z)), fence: 'paling', deepest: -0.6, hold: (x, z) => 1 - 0.68 * smooth(3, 15, wade(x, z)), floor: { litter: 'ground_sand', bare: 'ground_sand', green: 'ground_dry', wet: 'ground_gravel', size: 2.8, dry: true, tint: 1.45, bares: [1.42, 1.38, 1.3], sea: 0.02 }, leaf: ['grass_dry', 'grass_green', 'branch_bush'], bark: ['bark_dark'], stone: 'ground_cliff', moss: 0.2, bright: 2.8, surface: (x, z) => (line(x) - z < 0.5 ? 'water' : 'sand'),
    wear: (x, z, q) => { const d = line(x) - z; return [smooth(0.6, 0.1, q.read(q.toPath, x, z)), 1, smooth(30, 60, d) * 0.7 * clamp(0.6 + noise2(x / 9, z / 9)), smooth(16.5, 15, d) * smooth(13.2, 14.6, d) * clamp(0.5 + noise2(x / 5, 3)) * 0.9]; } });
  // The sea follows the shore line: close rows of points where waves break, wide ones out to the horizon.
  const out = [-14, -7, -3, -1.2, 0]; for (let d = 0.9; d < 3400; d += d < 30 ? 0.9 : d * 0.24) out.push(d);
  const side = [0]; for (let x = 3; x < 2400; x += x < half + 90 ? 3 : x * 0.3) side.push(x);
  const across = [...side.slice(1).reverse().map((x) => -x), ...side], P: number[] = [], O: number[] = [], I: number[] = [], w = across.length, sea = new BufferGeometry();
  out.forEach((d, j) => across.forEach((x, i) => { P.push(x, 0.02, line(x) + d); O.push(d); if (i && j) { const a = (j - 1) * w + i - 1, b = a + w; I.push(a, b, b + 1, a, b + 1, a + 1); } }));
  sea.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); sea.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: P.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); sea.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: O.length * 2 }, (_, i) => P[(i >> 1) * 3 + (i & 1) * 2] / 2.6), 2)); sea.setAttribute('off', new BufferAttribute(Float32Array.from(O), 1)); sea.setIndex(I);
  const water = new Mesh(sea, seaMaterial()); water.name = 'sea'; water.frustumCulled = false; p.root.add(water);
  // Whoever ducks under a wave, or puts a camera below, sees murk: the surface has no underside.
  const murk = new Mesh(new SphereGeometry(1, 24, 16), murkMaterial(g.engine.sky.map)); murk.name = 'under water'; murk.scale.setScalar(0.3); murk.visible = false; murk.frustumCulled = false; murk.userData.rays = false; murk.userData.solid = false; let ready = false; murk.userData.comes = (on: boolean): void => { ready = on; }; p.root.add(murk);
  const under = (e: Vector3): boolean => { const d = wade(e.x, e.z); return d > 0.5 && e.y < 0.03 + swell(d, e.x, g.time); }, ducks = (e: Vector3): void => { const wet = under(e); murk.visible = wet || ready; water.visible = !wet; murk.position.copy(e); murk.updateMatrixWorld(); }, lens = new Vector3();
  p.onFrame(() => { const all = sightsOf(g), wet = all.filter((s) => under(s.eye.position)).length; murk.visible = wet > 0; water.visible = wet < all.length; }); // what one of the lenses sees has to be known before the first one draws: or the small one, alone below, would see clear, and alone above a sea without a look
  p.last.push(drawn(g, p.root, (c) => ducks(lens.setFromMatrixPosition(c.matrixWorld)))); // each camera for itself, that of a small picture as well
  p.onPlant((free) => { const G = p.ground, t = (x: number, z: number) => G.read(G.toPath, x, z), D = p.tufts('grass_dry', { size: 0.62, count: 5, spread: 0.6, far: 90, sway: 0.9 }), W = p.tufts('grass_green', { size: 0.55, count: 4, spread: 0.6, far: 90, sway: 0.9 }), B = p.tufts('branch_bush', { size: 0.9, count: 4, spread: 0.6, far: 160 }), T = p.stones(3, 0.5), K = p.driftwood();
    p.sow(1.05, half + 60, (x, z) => { const d = line(x) - z; return d < 30 ? 0 : smooth(30, 46, d) * clamp(0.45 + 0.8 * noise2(x / 8, z / 8)); }, (x, z) => { if (t(x, z) > 0.8 && free(x, z, 0.1)) p.put(p.rng.pick(p.rng.chance(0.7) ? D : W), x, z, p.rng.range(0.7, 1.35), { lean: true }); });
    p.sow(6, half + 100, (x, z) => (line(x) - z > 55 ? 0.35 : 0), (x, z) => { if (t(x, z) > 1.4 && free(x, z, 0.6)) p.put(p.rng.pick(B), x, z, p.rng.range(0.8, 1.6)); });
    p.sow(2.4, half + 30, (x, z) => { const d = line(x) - z; return d > 13 && d < 18 ? 0.35 : d > 2 && d < 26 ? 0.03 : 0; }, (x, z) => { if (!free(x, z, 0.2)) return; if (p.rng.chance(0.16)) p.put(p.rng.pick(K), x, z, p.rng.range(0.5, 1.1), { lean: true, tint: 1.7 }); else { const b = p.rng.next() ** 3 * 0.35 + 0.04; p.put(p.rng.pick(T), x, z, b, { lean: true, sink: b * 0.28, shade: b > 0.2 }); } }); });
  return Object.assign(p.built({ water: [0, line(0) - 2], beach: [0, line(0) - 12], dune: [0, line(0) - 48], path_start: path[0].points.find(([x, z]) => inland(x, z) > 2) ?? path[0].points[0] }), { paths: path.map((l) => l.points) });
}

// ------------------------------------------------------------------------------------------------ park
export interface ParkOptions { /** Metres across. Default 160. */ size?: number; /** Walks as lists of points. Default: two that cross. */ paths?: readonly (readonly [number, number][])[]; /** A pond. Default true. */ pond?: boolean; seed?: number | string }
export function park(g: Game, opts: ParkOptions = {}): Spread {
  const o = options('place.park', opts, { size: ['positive', 160], paths: 'array?', pond: ['boolean', true], seed: ['integer', 6] }), half = o.size / 2, s = o.seed * 2.7, far = 80;
  if (o.size < 40 || o.size > 400) fail('place.park', `the size is ${o.size} m`, 'use 40 to 400.');
  const month = +(((g as any).spec?.date as string | undefined) ?? '1994-07').slice(5, 7), winter = month >= 12 || month <= 3, autumn = month >= 10 && month < 12, late = month === 9, bush = autumn ? 'bush_fall' : late ? 'bush_late' : 'bush', wears = (k: string) => WEARS[late ? k + '_late' : k], kinds = (winter ? ['bare', 'bare_beech', 'spruce'] : autumn ? ['maple_fall', 'oak_fall', 'beech_fall'] : ['maple', 'oak', 'beech']) as (keyof typeof SPECIES)[], pond = o.pond ? ([half * 0.42, -half * 0.36] as P2) : null, rp = half * 0.2;
  const walks = (o.paths ? lines('place.park', o.paths) : [[[-half - 40, half * 0.3], [-half * 0.2, half * 0.12], [half * 0.4, half * 0.2], [half + 40, 0]], [[half * 0.05, half + 40], [-half * 0.08, 0], [half * 0.05, -half - 40]]] as P2[][]).map((l, i) => ({ points: wander(l, o.seed + i, 0.25), width: 2.4 })), toPond = (x: number, z: number) => (pond ? Math.hypot(x - pond[0], (z - pond[1]) * 1.35) - rp * (1 + 0.12 * noise2(x / 9, z / 9)) : 99);
  const shape = (x: number, z: number, rough: boolean) => { const w = toPond(x, z); let y = 1.5 * fbm2(x / 70 + s, z / 70, 2); if (pond) y = lerp(-0.3 + Math.max(0, w) * 0.09, y, smooth(1, 14, w)) - (w < 0 ? Math.min(0.7, -w * 0.25) : 0); return y + (rough ? 0.02 * noise2(x / 1.6, z / 1.6) : 0); };
  const p = new Open(g, 'park', { size: o.size, far, seed: o.seed, shape, paths: walks, end: square(half + 19, 7), fence: 'railing', cells: 512, floor: { litter: autumn ? 'ground_leaves' : 'ground_grass', bare: 'ground_gravel', green: 'ground_grass', wet: 'ground_mud', size: 1.9, greens: winter ? [1.1, 1.0, 0.65] : [0.72, 1.08, 0.5], bares: [0.66, 0.62, 0.55], wets: [1.25, 1.12, 0.95], ragged: 0.5, track: 'walk', lawn: month >= 4 && month <= 9 ? 1 : 0, drift: autumn ? 1 : 0 }, barkSize: 1024, dark: 0.5, leaf: [...new Set([...kinds.flatMap((k) => (wears(k) ? sheetsFor(wears(k)) : SPECIES[k].leaf) as readonly string[]), 'leaf_atlas', 'grass_green', ...(winter ? ['twigs_bare'] : sheetsFor([bush]))])], bark: [...new Set([...kinds.map((k) => SPECIES[k].bark as string), 'bark_dark'])], surface: (x, z, q) => (toPond(x, z) < 0 ? 'water' : q.read(q.toPath, x, z) < 0.6 ? 'gravel' : 'grass'),
    wear: (x, z) => [0, autumn ? clamp(0.2 + 0.9 * fbm2(x / 13, z / 13 + s, 2)) : 0.4, autumn ? 0.62 - 0.4 * fbm2(x / 13, z / 13 + s, 2) : 1, smooth(1.2, -0.2, toPond(x, z))] });
  if (pond) { const n = 40, P = [pond[0], -0.34, pond[1]], U = [0, 0], I: number[] = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832; P.push(pond[0] + Math.cos(a) * rp * 1.3, -0.34, pond[1] + Math.sin(a) * rp); U.push(Math.cos(a) * rp, Math.sin(a) * rp); if (i) I.push(0, i + 1, i); } const q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); q.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: P.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); q.setAttribute('uv', new BufferAttribute(Float32Array.from(U), 2)); q.setIndex(I); const m = new Mesh(q, waterMaterial({ speed: 0.12, rough: 0.05, color: 0x12170e })); m.material.side = 2; m.name = 'pond'; p.root.add(m); }
  p.onPlant((free) => { const G = p.ground, t = (x: number, z: number) => G.read(G.toPath, x, z), wear = (k: string) => (wears(k) ? { foliage: wears(k), full: autumn ? 0.85 : 1, spread: 1.12 } : undefined), T = kinds.flatMap((k) => p.trees(k, { ...SPECIES[k], clear: 0.2, crown: SPECIES[k].crown * 1.15, h: [11, 17], n1: 24, n2: winter ? 10 : 7, per: 2, spray: 1.1 } as Species, 2, undefined, wear(k))), E = p.trees('edge', { ...SPECIES[kinds[0]], clear: 0.03, crown: 4.8, h: [9, 14] } as Species, 3, winter ? [30, 60] : undefined, winter ? undefined : { foliage: wears(kinds[0]), full: 0.8, low: 0.02 }), B = winter ? p.tufts('twigs_bare', { size: 1.1, count: 4, spread: 0.6, far: 160 }) : p.bushes('shrub', { foliage: [bush], height: [0.7, 1.7], wide: [0.5, 1.15] }), room = new Spacing(12);
    p.sow(7, half + far - 6, (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)); return m > half ? 0.75 : clamp(0.16 + 0.55 * noise2(x / 30 + s, z / 30)); }, (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)); if (t(x, z) < 2.6 || toPond(x, z) < 3 || !free(x, z, 1.5) || !room.free(x, z, m > half ? 5 : 8)) return; room.take(x, z, m > half ? 5 : 8); p.put(p.rng.pick(m > half + 14 ? E : T), x, z, p.rng.range(0.75, 1.15), { shade: m < half + 30 }); });
    p.sow(3, half + far - 10, (x, z) => (Math.max(Math.abs(x), Math.abs(z)) > half + 3 ? 0.5 : noise2(x / 14 - s, z / 14) > 0.62 ? 0.5 : 0), (x, z) => { if (t(x, z) > 1.6 && toPond(x, z) > 1 && free(x, z, 0.8)) p.put(p.rng.pick(B), x, z, p.rng.range(0.7, 1.4)); });
    // Under one's feet every blade, further off fewer and wider ones; rougher tufts where no mower gets: at the edges of the walks and round the trees.
    p.carpet({ sheet: 'blades', tall: 0.066, step: 0.155, count: 15, wide: 0.0046, tint: winter ? 0.6 : 0.8 }); p.carpet({ sheet: 'blades', tall: 0.066, step: 0.42, count: 24, wide: 0.0085, from: 7.5, tint: winter ? 0.5 : 0.66 });
    const V = p.tufts('grass_green', { size: 0.17, count: 5, spread: 0.2, far: 34, sway: 0.15 }), W = p.tufts('grass_green', { size: 0.26, count: 5, spread: 0.24, far: 46, sway: 0.2 }), foot: [number, number][] = p.stems.flatMap((q) => q.at.map((a): [number, number] => [a.elements[12], a.elements[14]])).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < half + 10);
    p.sow(0.34, half + 6, (x, z) => { const e = p.lane(x, z).edge; return e > -0.2 && e < 0.42 ? 0.62 + 0.5 * noise2(x / 1.7, z / 1.7) : 0; }, (x, z) => { if (free(x, z, 0.1)) p.put(p.rng.pick(V), x, z, p.rng.range(0.45, 1.05), { lean: true, tint: winter ? 1 : 1.45 }); });
    for (const [x, z] of foot) for (let i = 0; i < 9; i++) { const a = p.rng.range(0, 6.283), r = p.rng.range(0.28, 0.75), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (p.lane(X, Z).edge > 0.1 && free(X, Z, 0.1)) p.put(p.rng.pick(W), X, Z, p.rng.range(0.6, 1.2), { lean: true, tint: winter ? 1 : 1.35 }); }
    // Fallen leaves: thick in autumn, where the wind leaves them, against the edges of the walks and in the lee of the trunks; a few dry ones all year.
    const kind = autumn ? ['oak_dry', 'redoak', 'maple_fall', 'maple_yellow', 'beech_dry'] : ['oak_dry', 'beech_dry'], thick = p.leaves(kind, autumn ? 64 : 9), thin = p.leaves(kind, autumn ? 20 : 5), leafy = (x: number, z: number) => { const e = Math.abs(p.lane(x, z).edge); return (autumn ? 0.16 : 0.05) + smooth(0.95, 0.15, e) * (autumn ? 0.7 : 0.3) * clamp(0.6 + noise2(x / 2.3, z / 2.3)) + (autumn ? smooth(0.05, 0.6, noise2(x / 5 + s, z / 5)) * 0.5 : 0); };
    p.sow(1.05, half + 8, leafy, (x, z) => { if (toPond(x, z) > 0.4 && free(x, z, 0.1)) p.put(p.rng.pick(p.rng.chance(leafy(x, z)) ? thick : thin), x, z, p.rng.range(0.8, 1.15), { lean: true, sink: -0.004 }); });
    for (const [x, z] of foot) { for (let i = 0; i < (autumn ? 9 : 2); i++) { const a = p.rng.range(0, 6.283), r = 0.4 + 3.4 * p.rng.next(), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (toPond(X, Z) > 0.4 && free(X, Z, 0.1)) p.put(p.rng.pick(r < 2 ? thick : thin), X, Z, p.rng.range(0.8, 1.15), { lean: true, sink: -0.004 }); } if (p.rng.chance(0.8)) { const a = p.rng.range(0, 6.283), r = p.rng.range(0.8, 3.5), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (free(X, Z, 0.1)) p.put(p.rng.pick(p.twigs()), X, Z, p.rng.range(0.7, 1.2), { lean: true, sink: -0.002 }); } }
  });
  const bench = (i: number, t: number, e: number) => { const w = walks[i % walks.length].points, k = Math.max(1, Math.min(w.length - 2, Math.round(t * (w.length - 1)))), dx = w[k + 1][0] - w[k - 1][0], dz = w[k + 1][1] - w[k - 1][1], l = Math.hypot(dx, dz) || 1; prop(g, p.root, 'bench_street', { at: [w[k][0] - (dz / l) * e, w[k][1] + (dx / l) * e], facing: (Math.atan2(dz * Math.sign(e), -(-dx) * Math.sign(e)) * 180) / Math.PI }); };
  bench(0, 0.4, 2); bench(0, 0.6, -2); bench(1, 0.62, 2);
  return Object.assign(p.built({ middle: walks[0].points[walks[0].points.length >> 1], gate: walks[1]?.points[Math.round((walks[1]?.points.length ?? 1) * 0.22)] ?? walks[0].points[0], ...(pond ? { pond: [pond[0] - rp * 1.5, pond[1]] as P2 } : {}) }), { paths: walks.map((l) => l.points) });
}
declare module '../../contract.ts' { interface PlacePart {
  /** Fields with hedges, lanes, single trees, a farm, a power line. */ countryside(o?: CountrysideOptions): Spread;
  /** Stony desert or dunes, dry river, scrub, hills at the horizon. */ desert(o?: DesertOptions): Spread;
  /** Beach with the sea to the south and dunes to the north. */ shore(o?: ShoreOptions): Spread;
  /** Lawns, walks, old trees, a pond. */ park(o?: ParkOptions): Spread;
} }
export type { Place };
