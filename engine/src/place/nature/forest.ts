import { BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, type Material, Matrix4, Mesh, Object3D, RGBAFormat, UnsignedByteType, Vector3 } from 'three/webgpu';
import type { Area, Built, Game, Place, Surface } from '../../contract.ts';
import { choose, fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { presentOf } from '../../core/seats.ts';
import { sunAt } from '../../light/astronomy.ts';
import { slow, type Soft, tame } from './brush.ts';
import { barrier, ends, type Left, misplaced, pieces, square, trace } from './edge.ts';
import { carried, clearOf, Flora } from './flora.ts';
import { Ground, type P2, wander, woodland } from './ground.ts';
import { addHeights, isLater, lay, whenClaimed, yields } from './heights.ts';
import { barkMaterial, type FloorSheets, floorMaterial, leafMaterial, snowed, stoneMaterial, unsaid, waterMaterial, weather } from './materials.ts';
import { Mold } from './mold.ts';
import { clamp, fbm2, hash2, noise2, smooth } from './noise.ts';
import { Palette } from './palette.ts';
import { occupied } from './cover.ts';
import { type Crown, Crowns, draw, inAny, melted, pose, post, solidOnly, Spacing } from './planting.ts';
import { abide, drops, settle } from './presence.ts';
import { fern, type FernState, litter, log, rock, snag, sticks, stump, tuft } from './plants.ts';
import { pictureCard, pictureMaterial, Pictures } from './sow.ts';
import { looksOf, shapesThere, tree as treeBy } from './looks.ts';
import { type grow, shadowTree, SPECIES, type Species, YOUNG } from './trees.ts';
import { Life } from './life.ts';

type Tree = keyof typeof SPECIES;
type Young = keyof typeof YOUNG;
type Pick<T> = readonly (readonly [T, number])[];
interface Wood {
  trees: Pick<Tree>; young: Pick<Young>;
  /** Trunks per square metre, young ones per square metre. */
  dense: number; thicket: number;
  /** Per square metre where they like it: ferns, tufts, bushes. */
  ferns: number; grass: number; bush: number; tuft: string; shrub: string;
  /** Leaves on the ground, and how many patches of them. */
  fallen: readonly string[]; litter: number; dead: number;
  floor: FloorSheets; moss: number; mist: number; falling: number;
}
const LEAF_FLOOR: FloorSheets = { litter: 'ground_leaves', bare: 'ground_mud', green: 'ground_moss', wet: 'ground_rot', size: 1.7 }, NEEDLES: FloorSheets = { litter: 'ground_litter', bare: 'ground_mud', green: 'ground_moss', wet: 'ground_rot', size: 1.9, tint: 0.52, litters: [0.88, 0.98, 0.80] };
const WOODS: Record<string, Wood> = {
  autumn: { trees: [['oak_fall', 2.6], ['maple_fall', 2.1], ['beech_fall', 2.2], ['bare', 2.2], ['bare_beech', 1.2], ['spruce', 0.5], ['pole', 3.4]], young: [['sapling_fall', 5], ['brush', 5], ['sapling_fir', 0.6]], dense: 0.066, thicket: 0.075, ferns: 0.05, grass: 0.02, bush: 0.02, tuft: 'grass_dry', shrub: 'branch_bush_fall', fallen: ['oak_dry', 'oak_dry', 'oak_dry', 'redoak', 'redoak', 'beech_dry', 'beech_dry', 'beech_dry', 'maple_fall', 'maple_yellow'], litter: 1, dead: 1, floor: LEAF_FLOOR, moss: 0.55, mist: 0.35, falling: 1 },
  summer: { trees: [['oak', 3], ['maple', 3], ['beech', 3], ['pole_leafy', 3]], young: [['sapling', 6], ['brush', 1.5]], dense: 0.058, thicket: 0.1, ferns: 0.2, grass: 0.14, bush: 0.07, tuft: 'grass_green', shrub: 'branch_bush', fallen: ['oak_dry', 'beech_dry'], litter: 0.4, dead: 0.8, floor: { ...LEAF_FLOOR, litter: 'ground_litter', tint: 0.6, litters: [0.86, 0.96, 0.78] }, moss: 0.7, mist: 0.3, falling: 0.1 },
  pine: { trees: [['pine', 8], ['spruce', 1.1], ['bare_birch', 0.5], ['pole', 0.8]], young: [['sapling_fir', 3], ['brush', 2.4], ['sapling_fall', 0.6]], dense: 0.072, thicket: 0.035, ferns: 0.1, grass: 0.1, bush: 0.03, tuft: 'grass_dry', shrub: 'branch_bush', fallen: ['beech_dry'], litter: 0.12, dead: 1.2, floor: NEEDLES, moss: 0.5, mist: 0.35, falling: 0 },
  spruce: { trees: [['spruce', 9], ['fir', 0.7], ['pole', 0.7]], young: [['sapling_fir', 3], ['brush', 1.6]], dense: 0.085, thicket: 0.022, ferns: 0.07, grass: 0.02, bush: 0.0, tuft: 'grass_dry', shrub: 'branch_bush', fallen: ['beech_dry'], litter: 0.05, dead: 1.5, floor: NEEDLES, moss: 1, mist: 0.5, falling: 0 },
  birch: { trees: [['birch_fall', 9], ['spruce', 1], ['pole', 1.2]], young: [['sapling_fall', 4], ['brush', 3], ['sapling_fir', 1]], dense: 0.082, thicket: 0.05, ferns: 0.08, grass: 0.22, bush: 0.03, tuft: 'grass_dry', shrub: 'branch_bush_fall', fallen: ['beech_dry', 'maple_yellow'], litter: 0.55, dead: 0.8, floor: { ...LEAF_FLOOR, tint: 0.9 }, moss: 0.4, mist: 0.3, falling: 0.8 },
  bare: { trees: [['bare', 4], ['bare_beech', 3.4], ['bare_birch', 0.8], ['spruce', 0.7], ['pole', 4]], young: [['brush', 7], ['sapling_fir', 0.7]], dense: 0.07, thicket: 0.075, ferns: 0.02, grass: 0.05, bush: 0, tuft: 'grass_dry', shrub: 'branch_bush_fall', fallen: ['oak_dry', 'beech_dry'], litter: 0.75, dead: 1.2, floor: { ...LEAF_FLOOR, litter: 'ground_litter', tint: 0.8 }, moss: 0.5, mist: 0.4, falling: 0 },
  rain: { trees: [['jungle', 5], ['pole_leafy', 6], ['beech', 1.4]], young: [['sapling', 9], ['brush', 0.8]], dense: 0.066, thicket: 0.2, ferns: 0.42, grass: 0.05, bush: 0.2, tuft: 'grass_green', shrub: 'branch_bush', fallen: ['oak_dry', 'beech_dry'], litter: 0.45, dead: 1.5, floor: { ...LEAF_FLOOR, litter: 'ground_rot', tint: 0.9 }, moss: 1.4, mist: 0.8, falling: 0.15 },
};
export type ForestKind = 'autumn' | 'summer' | 'pine' | 'spruce' | 'birch' | 'bare' | 'rain';

export interface ForestOptions {
  /** Metres across the part people walk in. More forest stands round it. Default 150. */
  size?: number;
  at?: [number, number];
  /** Which wood. Left out, the game's date decides: autumn in October and November, bare from December to March, else summer. */
  kind?: ForestKind;
  /** 1 is a real, crowded wood; 0.5 open, 1.5 hard to get through. */
  density?: number;
  /** 0 flat, 0.5 rolling (default), 1 steep. */
  hills?: number;
  /** Trodden paths as lists of points, or how many to make up. Default 1. */
  paths?: readonly (readonly [number, number][])[] | number;
  clearings?: readonly { at: [number, number]; radius: number }[] | number;
  /** A brook through the wood: true, or its points. */
  stream?: boolean | readonly [number, number][];
  /** Ground fog, 0..1. */
  mist?: number;
  /** Snow on everything, 0..1. Default 1 when the weather is 'snow'. */
  snow?: number;
  /** Bushes, ferns, saplings: 1 = usual. */
  undergrowth?: number;
  seed?: number | string;
}
/** What state the ferns of a wood are in, one plant after the other: some kinds stay green all winter. */
const FERNS: Record<ForestKind, readonly FernState[]> = { summer: ['fresh', 'fresh', 'fresh'], rain: ['fresh', 'fresh', 'fresh'], pine: ['fresh', 'turning', 'fresh'], spruce: ['fresh', 'fresh', 'dead'], autumn: ['dead', 'turning', 'dead', 'fresh'], birch: ['turning', 'dead', 'turning'], bare: ['dead', 'dead', 'fresh', 'dead'] };
/** How a shrub of the wood differs from a young tree: several stems, low and wide. */
const SHRUB = { stems: 4, clear: 0.03, crown: 0.62, n1: 9, n2: 2, per: 3, up: 40, low: 88, lift: 0.15, spray: 0.42, wob: 0.8 };
/** What gives way between the trees, besides the young ones. */
const SOFT: Record<string, Soft> = { fern: { give: 1, high: 0.6, wide: 0.7, sound: 'leaves' }, tuft: { give: 1, high: 0.5, wide: 0.4, sound: 'grass' }, bush: { give: 0.7, high: 0.95, wide: 0.8, sound: 'leaves' } };
export interface Forest extends Built {
  /** The paths as walked: points every half metre. */
  readonly paths: readonly (readonly P2[])[];
  /** Trunks one can hide behind: place and radius. Filled on the first step of the game. */
  readonly trees: readonly { position: Vector3; radius: number }[];
  /** Ground height; the same as g.world.ground without anything standing on it. */
  height(x: number, z: number): number;
  /** Keeps a place free of plants. Things added in build() keep their place by themselves. */
  clear(area: Area): void;
  /** Birds go up from the trees near this place. Running does that by itself now and then. */
  scare(at: Place): void;
  /** Metres to where the wood closes and nobody gets any farther on foot; negative behind it. Outside of `size` one can walk about 26 m. */
  toEnd(p: Place): number;
  /** Undergrowth that answers a body: it bends, rustles, holds the player back and slaps the lens of whoever runs. 1 as it is, 0 not at all. */
  wild: number;
}
declare module '../../contract.ts' { interface PlacePart { /** A wood one can walk in: `g.place.forest({ size: 150, kind: 'pine', stream: true })`. */ forest(o?: ForestOptions): Forest } }

export function forest(g: Game, opts: ForestOptions = {}): Forest {
  const o = options('place.forest', opts, { size: ['positive', 150], at: ['point', [0, 0]], kind: 'string?', density: ['positive', 1], hills: ['number', 0.5], paths: ['array|number', 1], clearings: ['array|number', 0], stream: ['boolean|array', false], mist: 'number?', snow: 'number?', undergrowth: ['number', 1], seed: 'number?' });
  if (o.size < 20 || o.size > 600) fail('place.forest', `the size is ${o.size} m`, 'use 20 to 600; 150 takes about a minute to cross on foot. For more, use g.place.wilderness.');
  const spec = (g as any).spec as { date?: string; weather?: string } | undefined, month = +(spec?.date ?? '1994-10').slice(5, 7), kind = (o.kind ?? (month >= 12 || month <= 3 ? 'bare' : month >= 10 ? 'autumn' : 'summer')) as ForestKind;
  const usual = choose('place.forest', 'kind of forest', kind, WOODS), W: Wood = (month === 10 || month === 11) && usual.shrub === 'branch_bush' && /pine|spruce/.test(kind) ? { ...usual, shrub: 'branch_bush_fall' } : usual; // no bush is fresh and green in October, whatever the trees over it are
  const seed = (o.seed ?? Math.floor(g.rng.fork('forest').range(1, 1e6))) % 100000, chance = o.seed === undefined ? g.rng : new Random(1), r = chance.fork('forest ' + seed), half = o.size / 2, rim = 62, at = [o.at[0], o.at[o.at.length - 1]] as P2;
  const line = (list: unknown, what: string): P2[] => { if (!Array.isArray(list) || list.length < 2 || list.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) fail('place.forest', `${what} is not a list of places`, `write it as [[0, 40], [5, 0], [-20, -45]]: at least two points, each [x, z].`); return list as P2[]; };
  for (const [k, what] of [['paths', '2'], ['clearings', '1']] as const) if (typeof o[k] === 'number' && !(Number.isInteger(o[k]) && o[k] >= 0)) fail('place.forest', `${k} is ${o[k]}`, `give how many, ${k}: ${what}, or a list of your own.`);
  // Where people and water go.
  const holes = (typeof o.clearings === 'number' ? [...Array(o.clearings)].map(() => ({ at: [at[0] + r.range(-0.36, 0.36) * o.size, at[1] + r.range(-0.36, 0.36) * o.size] as P2, radius: r.range(6, 11) })) : o.clearings) as { at: P2; radius: number }[];
  for (const c of holes) if (!Array.isArray(c?.at) || !(c.radius > 0)) fail('place.forest', 'a clearing needs a place and a radius', 'write clearings: [{ at: [-20, -45], radius: 9 }].');
  const given = typeof o.paths === 'number' ? [...Array(o.paths)].map((_, i): P2[] => { const a = i * 1.9 + r.range(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), b = half + 40; return [[at[0] + s * b, at[1] + c * b], [at[0] + s * half * 0.4 + r.range(-12, 12), at[1] + c * half * 0.4 + r.range(-12, 12)], [at[0] - s * half * 0.35 + r.range(-14, 14), at[1] - c * half * 0.35 + r.range(-14, 14)], [at[0] - s * b, at[1] - c * b]]; }) : (o.paths as unknown[]).map((p, i) => line(p, `path ${i + 1}`));
  const trails = given.map((p, i) => ({ points: wander(p, seed + i * 7), width: 1.15 }));
  const brook = o.stream ? [{ points: wander(o.stream === true ? run(seed, at, half + rim * 0.8, holes) : line(o.stream, 'the stream'), seed + 40, 2.2), width: 2.1 }] : [];
  const land = woodland(seed, o.hills, half + 8), size = o.size + rim * 2, cells = size > 330 ? 1024 : 512, snowy = (o.snow ?? (spec?.weather === 'snow' ? 1 : 0)) as number;
  const root = new Group();
  root.name = 'forest'; root.userData.sown = true; // it has leaves, sticks and grass of its own
  settle(g, root);
  const bounds = square(half + 27, 22), left: Left = (x, z) => bounds(x - at[0], z - at[1]) + 2.5 * noise2(x / 14 + seed, z / 14), toEnd = ends(g, root, left);
  const ground = new Ground({ beside: { claims: () => (g.world as any).claims ?? [], owner: root, half: half + 8 }, size, at, seed, cells: Math.max(512, cells), inner: half + 4, shape: (x, z, rough) => land(x - at[0], z - at[1], rough), trails, streams: brook, clearings: holes, surface: floorOf });
  function floorOf(x: number, z: number): Surface {
    if (ground.read(ground.toStream, x, z) < 0.12) return 'water';
    if (snowy + 0 > 0.5 || weather.snow.value > 0.5) return 'snow';
    if (ground.read(ground.toPath, x, z) < 0.75) return g.sky.wet > 0.5 ? 'mud' : 'dirt';
    return ground.read(ground.open, x, z) > 1 ? 'grass' : W.litter > 0.3 ? 'leaves' : 'dirt';
  }
  const low: Young = /_fall/.test(W.shrub) ? 'sapling_fall' : 'sapling'; // whose leaves and bark the shrubs wear
  const sheets = Palette.of(g, [...new Set(['bark_moss', 'bark_dark', ...[...W.trees.map(([k]) => SPECIES[k].bark), ...W.young.map(([k]) => YOUNG[k].bark), ...(W.bush ? [YOUNG[low].bark] : [])]])], 'place.forest');
  const leaves = Palette.of(g, [...new Set(['leaf_atlas', ...W.trees.flatMap(([k]) => SPECIES[k].leaf as readonly string[]), ...W.young.flatMap(([k]) => YOUNG[k].leaf as readonly string[]), ...(W.ferns ? ['fern'] : []), W.tuft, ...(W.bush ? [W.shrub, ...YOUNG[low].leaf] : [])])], 'place.forest');
  const floors = Palette.of(g, [...new Set([W.floor.litter, W.floor.bare, W.floor.green, W.floor.wet, 'ground_cliff'])], 'place.forest');
  // Trodden, littered, green, wet: what the floor shader reads.
  const N = 512, maps = new Uint8Array(N * N * 4), paint = (): void => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ground.x0 + ((i + 0.5) / N) * size, z = ground.z0 + ((j + 0.5) / N) * size, p = ground.read(ground.toPath, x, z), s = ground.read(ground.toStream, x, z), c = ground.read(ground.open, x, z), k = (j * N + i) * 4;
    const ragged = noise2(x / 7, z / 7), lawn = Math.max(smooth(24, 5, ground.toYard(x, z, 30) + 5 * ragged), smooth(12, 3, ground.seam(x, z, 17) + 4 * ragged)); // where the neighbour's meadow begins
    maps[k] = 255 * clamp(1 - (p - 0.35) / 0.65); maps[k + 1] = 255 * (1 - lawn) * clamp(0.45 + 0.55 * W.litter + 0.35 * fbm2(x / 6, z / 6, 2)); maps[k + 2] = 255 * clamp(0.3 * (1 - W.litter * 0.6) + 0.45 * fbm2(x / 13 + 5, z / 13, 3) + 0.75 * smooth(-1, 3, c) + 0.25 * smooth(4, 1, s) + 1.2 * lawn); maps[k + 3] = 255 * clamp(smooth(1.5, 0.1, s) + 0.25 * smooth(0.1, -0.5, fbm2(x / 17, z / 17 + 9, 2)) - 0.12);
  } wear.needsUpdate = true; }, wear = new DataTexture(maps, N, N, RGBAFormat, UnsignedByteType);
  wear.minFilter = wear.magFilter = LinearFilter;
  const geo = new BufferGeometry(), floor = new Mesh(geo, floorMaterial(floors, wear, { x0: ground.x0, z0: ground.z0, size }, W.floor));
  floor.name = 'forest floor'; floor.frustumCulled = false; lay(floor, ground, [0.03, 0.3], paint); let moved = false; const deaf = [whenClaimed(g, (c, gone) => { if (gone && ground.holds(c)) return; moved = true; if (!gone && !isLater(geo)) paint(); })];
  root.add(floor);
  deaf.push(yields(g, root, floor, ground, addHeights(g, floor, ground), [0.03, 0.3], paint));
  // Whoever builds beside the brook changes its bed: then the water lies elsewhere, too.
  const brooks = ground.brooks.map((b) => waterRibbon(b)), flows = (): void => { if (!moved) return; moved = false; ground.brooks.forEach((b, i) => { const m = brooks[i]!, was = m.geometry; m.geometry = waterRibbon(b, m.material as Material).geometry; was.dispose(); }); }; for (const m of brooks) root.add(m);
  snowed(g, snowy, W.moss * 0.75);
  // Mist lies between the trees by day and lights up in every beam at night, when much less of it does more: somebody 15 m away in the lamp on the camera stays in sight.
  // It thins out as it gets dark, whenever that is: a wood built by day may have its night later.
  const mist = (o.mist ?? W.mist) as number, where = ((g as any).spec?.where ?? [45, 0]) as [number, number], air = g.engine.air, before = { haze: g.sky.haze, height: air.height, base: air.base }, thick = (): number => { const day = smooth(-7, 3, sunAt(g.sky.time.slice(0, 16), ...where).altitude); return Math.max(before.haze, mist * (0.013 * day + (o.mist === undefined ? 0.0028 : 0.006) * (1 - day))); };
  let hung = -1, minute = '';
  if (mist > 0) { g.sky.haze = hung = thick(); air.height = 9; air.base = ground.peek(at[0], at[1]) - 1; }
  const breathe = (): void => { if (mist <= 0 || g.sky.haze !== hung) return; const now = g.sky.time.slice(0, 16); if (now === minute) return; minute = now; const h = thick(); air.density = Math.max(0, air.density + h - hung); g.sky.haze = hung = h; };

  const trunks: { position: Vector3; radius: number }[] = [], keep: Area[] = [], flora: Flora = new Flora(g, { bark: (n) => barkMaterial(sheets, n), leaf: (n) => leafMaterial(leaves, n, { rich: kind === 'summer' || kind === 'rain' ? 1.0 : 0.88 }), stone: (n) => stoneMaterial(floors, 'ground_cliff', n, 0.8), picture: (n) => pictureMaterial(pictures!, n) }), life = new Life(g, { leaves, falling: W.falling, kinds: W.fallen, trees: trunks, home: root });
  let planted = false, pictures: Pictures | null = null, crowns: Crowns | null = null; flora.home = root;
  abide(g, `forest ${root.id}`, root, {
    *begin() { planted = true; ground.planted(); flows(); void geo.attributes; g.engine.expect?.(floor); yield; yield* plant(); misplaced(g, 'forest', left); ground.settle(); },
    step(dt: number) { flows(); breathe(); flora.step(dt); life.step(dt); if (flora.wild > 0) for (const p of presentOf(g)) { const l = p.vehicle ? 99 : left(p.position.x, p.position.z); if (l < 6) slow(g, 1 - 0.68 * smooth(6, 0.5, l) * flora.wild, p); } if (g.sky.weather === 'snow' && snowy < 1 && o.snow === undefined) weather.snow.value = Math.min(1, weather.snow.value + dt / 240); },
    frame(dt: number) { breathe(); flora.frame(dt); life.frame(); crowns?.look(g.cam.position); },
    through(view: object, eye: Vector3) { clearOf(view, eye, carried(g, eye)); life.round(eye); crowns?.look(eye); },
    end() { if (g.sky.haze === hung) { g.sky.haze = before.haze; air.height = before.height; air.base = before.base; } /* its mist goes too */ unsaid(g); for (const f of deaf) f(); flora.end(); pictures?.dispose(); life.end(); geo.dispose(); wear.dispose(); ground.fade(); drops(g, root); },
  });

  function* plant(): Generator<unknown, void, void> {
    const q = chance.fork('planting ' + seed), filled = occupied(g, ground), taken = (x: number, z: number, r: number): boolean => filled(x, z, r) || ground.covered(x, z, r), room = new Spacing(6), total = half + rim - 3, near = half + 24;
    // A handful of individuals of each kind, seen from all sides and at slightly different sizes.
    interface Sort { kind: number; tree: ReturnType<typeof grow>; at: Matrix4[]; young: boolean }
    const pictured: { tree: ReturnType<typeof grow>; look: { far: number; parts: any } }[] = [], sorts = new Map<string, Sort[]>(), make = (name: string, s: any, n: number, young: boolean) => { sorts.set(name, [...Array(n)].map((_, i) => { const tree = treeBy('grow', s, seed + i * 17 + name.length * 131), f = young ? [8, 20, 46] : [18, 46], looks: { far: number; parts: any }[] = looksOf(tree, young ? [0, 1, 2] : [0, 1], sheets.layer, leaves.layer).map((parts, l) => ({ far: f[l], parts })); if (!young) { looks.push({ far: 400, parts: {} }); pictured.push({ tree, look: looks[2] }); } return { tree, young, at: [] as Matrix4[], kind: flora.kind({ name, looks, radius: Math.max(tree.height * 0.56, tree.span * 1.3), middle: tree.height * 0.5, soft: young ? { give: 1, high: tree.height, wide: tree.span, sound: name === 'brush' ? 'twigs' : 'leaves' } : /^pole/.test(name) ? { give: 0.1, high: tree.height, wide: 0.3, sound: 'twigs' } : undefined }) }; })); };
    for (const [k, w] of W.trees) { make(k, SPECIES[k], w > 2 ? 4 : w > 0.9 ? 3 : 2, false); yield; }
    for (const [k, w] of W.young) { make(k, YOUNG[k], w > 2 ? 4 : 2, true); yield; }
    const blocked = (x: number, z: number, r: number, path: number): boolean => ground.read(ground.toPath, x, z) < path || ground.read(ground.toStream, x, z) < 0.35 || ground.read(ground.open, x, z) > -0.4 || (keep.length > 0 && inAny(keep, x, z)) || taken(x, z, r);
    // What the game keeps free stays free, and is drawn for all the same: whatever grows elsewhere stays where it was.
    const grows = (p: Parameters<Flora['add']>[0]): void => { if (!inAny(keep, p.x, p.z)) flora.add(p); };
    const put = (s: Sort, x: number, z: number, size: number, lean: number): void => {
      const y = ground.y(x, z) - 0.03, a = q.range(0, 6.283), sl = ground.slope(x, z), up: [number, number, number] = [q.bell(lean) - sl[0] * 0.08, 1, q.bell(lean) - sl[2] * 0.08], l = Math.hypot(...up), u: [number, number, number] = [up[0] / l, up[1] / l, up[2] / l];
      flora.add({ kind: s.kind, x, y, z, turn: a, size, up: u, tint: q.range(0.82, 1.14) });
      if (Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) < (s.young ? half : near)) s.at.push(pose(x, y, z, a, size, u));
    };
    // Trees first, in clumps and gaps, each with the room its size needs.
    const step = 2.05 / Math.sqrt(o.density * (W.dense / 0.066)), n = Math.ceil((total * 2) / step);
    for (let j = 0; j < n; j++, yield) for (let i = 0; i < n; i++) {
      const x = at[0] - total + (i + q.next()) * step, z = at[1] - total + (j + q.next()) * step, clump = noise2(x / 19 + seed, z / 19) * 0.5 + noise2(x / 7, z / 7 + seed) * 0.3;
      if (q.next() > 0.36 + clump * 0.32) continue;
      const name = draw(q, W.trees), list = sorts.get(name)!, s = q.pick(list), size = q.range(0.82, 1.2), big = s.tree.radius * size, need = 0.75 + big * 7.5;
      if (blocked(x, z, big + 0.45, 0.62 + big) || !room.free(x, z, need)) continue;
      room.take(x, z, need);
      put(s, x, z, size, 0.022 + (big < 0.08 ? 0.06 : 0));
      if (Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) < near) trunks.push({ position: new Vector3(x, ground.y(x, z), z), radius: big * 1.25 });
    }
    yield;
    // The last rows are the wood's edge: trees with branches down to the ground, so no sky shows between far trunks.
    { const E = [0, 1, 2].map((i) => { const conifer = W.trees.some(([k]) => k === 'spruce') && i !== 1, s = { ...(conifer ? SPECIES.spruce : SPECIES[W.trees[0][0]]), clear: 0.02, dead: 0, h: [9, 15] as const, crown: 3.4 }, tree = treeBy('grow', s as any, seed + 900 + i); looksOf(tree, [0], sheets.layer, leaves.layer); return flora.kind({ name: 'edge', looks: (() => { const l = { far: 400, parts: {} as any }; pictured.push({ tree, look: l }); return [l]; })(), radius: tree.height * 0.6, middle: tree.height / 2 }); }); for (let ring = 0; ring < 3; ring++) { const d = half + 43 + ring * 6, m = Math.round((d * 8) / 3.1); for (let i = 0; i < m; i++) { const t = ((i + q.next() * 0.6) / m) * 4, k = Math.floor(t), f = (t - k) * 2 - 1, [x, z] = [[f * d, -d], [d, f * d], [-f * d, d], [-d, -f * d]][k % 4], X = at[0] + x + q.bell(1.4), Z = at[1] + z + q.bell(1.4); if (!ground.inside(X, Z, 2) || ground.read(ground.toPath, X, Z) < 1.2 && ring < 2) continue; flora.add({ kind: q.pick(E), x: X, y: ground.y(X, Z) - 0.1, z: Z, turn: q.range(0, 6.28), size: q.range(0.75, 1.25), tint: q.range(0.6, 0.95) }); } } }
    // Then what grows between them, thicker in some places; along the paths it leans in at face height.
    const each = function* (perM2: number, reach: number, fn: (x: number, z: number, v: number) => void): Generator<unknown, void, void> { const c = 1 / Math.sqrt(Math.max(1e-6, perM2)), m = Math.ceil((reach * 2) / c); if (perM2 < 1e-5) return; for (let j = 0; j < m; j++) { for (let i = 0; i < m; i++) { const x = at[0] - reach + (i + q.next()) * c, z = at[1] - reach + (j + q.next()) * c; fn(x, z, noise2(x / 11 + 31, z / 11 + seed)); } yield; } }, U = o.undergrowth as number;
    yield* each(W.thicket * U * 1.7, half + 14, (x, z, v) => { const p = ground.read(ground.toPath, x, z); if (q.next() > 0.55 + v * 0.75 + (p < 2.4 ? 0.3 : 0)) return; if (blocked(x, z, 0.35, 0.95) || !room.free(x, z, 0.5)) return; put(q.pick(sorts.get(draw(q, W.young))!), x, z, q.range(0.65, 1.2), 0.12); });
    // Where the wood ends it closes: brush and young trees too dense to get through, over the trails as well.
    { const shut = W.young.map(([k, w]) => [k, k === 'sapling_fir' ? Math.max(w, 2.6) : w] as const), reach = half + 38, c = 0.8, m = Math.ceil((reach * 2) / c), inner = half + 8; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const u = -reach + i * c, w = -reach + j * c; if (Math.abs(w) < inner && u > -inner && u < inner - c) { i = Math.floor((inner + reach) / c) - 1; continue; } const x = at[0] + u + q.next() * c, z = at[1] + w + q.next() * c, l = left(x, z); if (l > 11 || l < -8 || q.next() > smooth(11, 1, l) ** 1.5 * smooth(-8, -5, l) * (0.95 + 0.3 * noise2(x / 5, z / 5)) || ground.read(ground.toStream, x, z) < 0.2 || taken(x, z, 0.35) || !room.free(x, z, 0.4, true) || inAny(keep, x, z)) continue; put(q.pick(sorts.get(draw(q, shut))!), x, z, q.range(0.85, 1.5) * (0.75 + 0.35 * smooth(9, 1, l)), 0.16); } }
    const small = (name: string, looks: { parts: any; far: number }[], radius: number, middle = 0.2) => flora.kind({ name, looks, radius, middle, soft: SOFT[name] });
    if (W.ferns * U > 0) { const F = FERNS[kind].map((state, i) => small('fern', [{ parts: fern(seed + i, leaves.layer, 0, state), far: 11 }, { parts: fern(seed + i, leaves.layer, 1, state), far: 38 }], 1)); yield* each(W.ferns * U * 3.2, half + 8, (x, z, v) => { if (q.next() > (v - 0.12) * 1.25 || blocked(x, z, 0.2, 0.8)) return; flora.add({ kind: q.pick(F), x, y: ground.y(x, z), z, turn: q.range(0, 6.28), size: q.range(0.6, 1.35), up: ground.slope(x, z), tint: q.range(0.75, 1.1) }); }); }
    let tufts: number[] = [];
    { const T = (tufts = [0, 1, 2].map((i) => small('tuft', [{ parts: tuft(W.tuft, seed + i, leaves.layer, { size: 0.5, count: 3, spread: 0.28 }), far: 16 }, { parts: tuft(W.tuft, seed + i, leaves.layer, { size: 0.62, count: 1, planes: 2 }), far: 45 }], 0.8))); yield* each(W.grass * U * 3 + 0.12, half + 10, (x, z, v) => { const c = ground.read(ground.open, x, z), like = c > -1 ? 0.95 : 0.12 + W.grass * (1.2 + v * 3); if (q.next() > like || ground.read(ground.toPath, x, z) < 0.72 || ground.read(ground.toStream, x, z) < 0.2 || taken(x, z, 0.1)) return; grows({ kind: q.pick(T), x, y: ground.y(x, z), z, turn: q.range(0, 6.28), size: q.range(0.55, 1.25), up: ground.slope(x, z), tint: q.range(0.7, 1.1) }); }); }
    // Shrubs are loose in a wood: a few stems from one root, leaves in layers on real twigs.
    const shrubby: { tree: ReturnType<typeof grow>; at: Matrix4[] }[] = [];
    if (W.bush * U > 0) {
      const B = [0, 1, 2, 3].map((i) => { const tree = treeBy('grow', { ...YOUNG[low], ...SHRUB, h: [0.95 + i * 0.22, 1.15 + i * 0.25] } as Species, seed + 700 + i * 13), looks = looksOf(tree, [0, 1], sheets.layer, leaves.layer), last = { far: 130, parts: {} as any }, at: Matrix4[] = []; pictured.push({ tree, look: last }); shrubby.push({ tree, at }); return { at, kind: flora.kind({ name: 'bush', looks: [...[8, 22].map((far, l) => ({ far, parts: looks[l] })), last], radius: Math.max(tree.height * 0.56, tree.span * 1.3), middle: tree.height / 2, soft: SOFT.bush }) }; });
      yield* each(W.bush * U * 2.4, half + 14, (x, z, v) => { if (q.next() > 0.35 + v || blocked(x, z, 0.5, 1.2)) return; const b = q.pick(B), y = ground.y(x, z) - 0.02, turn = q.range(0, 6.28), size = q.range(0.6, 1.3); flora.add({ kind: b.kind, x, y, z, turn, size, tint: q.range(0.75, 1.1) }); if (Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) < half) b.at.push(pose(x, y, z, turn, size)); });
    }
    // Where the wood meets a neighbour's meadow nobody mows: high grass, young trees and bushes hide the seam.
    if (ground.o.beside!.claims().some((c) => c.owner !== root)) {
      const rank = [0, 1, 2].map((i) => small('tuft', [{ parts: tuft(W.tuft, seed + 50 + i, leaves.layer, { size: 0.62, count: 5, spread: 0.55 }), far: 24 }, { parts: tuft(W.tuft, seed + 50 + i, leaves.layer, { size: 0.8, count: 2, spread: 0.4, planes: 2 }), far: 90 }], 1.1)), shrubs = W.bush ? [0, 1, 2].map((i) => small('bush', [{ parts: tuft(W.shrub, seed + 60 + i, leaves.layer, { size: 0.95, count: 5, spread: 0.5, planes: 2, sway: 0.6 }), far: 24 }, { parts: tuft(W.shrub, seed + 60 + i, leaves.layer, { size: 1.2, count: 3, spread: 0.4, planes: 2 }), far: 110 }], 1.5, 0.5)) : [];
      // It begins low and in tongues, some metres before it stands high: where the mower turns.
      const edge = [0, 1, 2].map((i) => flora.kind({ name: 'tuft', looks: [{ parts: tuft(W.tuft, seed + 50 + i, leaves.layer, { size: 0.62, count: 4, spread: 0.42 }), far: 20 }, { parts: tuft(W.tuft, seed + 50 + i, leaves.layer, { size: 0.8, count: 2, spread: 0.4, planes: 2 }), far: 70 }], radius: 1, middle: 0.2 }));
      yield* each(2.8, total, (x, z, v) => {
        const e = ground.seam(x, z, 12), ragged = e + 1.6 * noise2(x / 3.1, z / 3.1 + 7) + 0.8 * noise2(x / 1.1 - 3, z / 1.1);
        if (e > -10 && e < -0.6) { const h = hash2(Math.round(x * 131), Math.round(z * 131)), k = hash2(Math.round(x * 131) + 1, Math.round(z * 131)); if (h < smooth(-8.5, -3, ragged) * 0.95 && !filled(x, z, 0.12) && ground.read(ground.toPath, x, z) > 0.6) grows({ kind: edge[Math.floor(k * 2.99)], x, y: Math.max(ground.y(x, z), g.world.ground(x, z).y) - 0.02, z, turn: h * 97, size: (0.16 + 0.4 * smooth(-8.5, -1, ragged)) * (0.65 + 0.7 * k), tint: (0.75 + 0.35 * k) * (0.6 + 0.4 * smooth(-7, -1, ragged)) }); }
        if (e < -4.5 || e > 12) return; const like = smooth(-4.5, -2, e) * smooth(12, 3, e) * (0.7 + 0.6 * v), bush = shrubs.length > 0 && e > -1 && q.next() < 0.055; if (q.next() > like || filled(x, z, bush ? 0.6 : 0.15) || ground.read(ground.toPath, x, z) < (bush ? 1.3 : 0.7) || (bush && !room.free(x, z, 0.6))) return;
        // The meadow may lie over the wood's own ground there.
        grows({ kind: q.pick(bush ? shrubs : rank), x, y: Math.max(ground.y(x, z), g.world.ground(x, z).y) - 0.02, z, turn: q.range(0, 6.28), size: q.range(0.6, 1.3) * (bush ? 1 : 0.3 + 0.7 * smooth(-5.5, 0.2, ragged)), tint: q.range(0.75, 1.1) });
      });
    }
    // The floor: leaves that lie on each other, sticks.
    let heap: (x: number, z: number, r: number) => void = () => {};
    if (W.litter > 0) { const L = [0, 1, 2, 3, 4].map((i) => small('litter', [{ parts: litter(W.fallen, seed + i, leaves.layer, 120), far: 7 }, { parts: litter(W.fallen, seed + i, leaves.layer, 42, 1.3), far: 18 }], 1.1, 0)); if (snowy < 0.6) yield* each(0.85 * W.litter, half + 6, (x, z) => { if (ground.read(ground.toStream, x, z) < 0.3 || q.next() > (ground.read(ground.toPath, x, z) < 0.5 ? 0.3 : 0.92) || taken(x, z, 0)) return; flora.add({ kind: q.pick(L), x, y: ground.y(x, z) + 0.004, z, turn: q.range(0, 6.28), size: q.range(0.85, 1.25), up: ground.slope(x, z, 0.8), tint: q.range(0.62, 1.05) }); });
      // Wind heaps them up against every trunk: no tree stands on the leaves like a pillar on a carpet.
      if (snowy < 0.6 && W.litter > 0.3) { const thick = [0.07, 0.13, 0.22, 0.36], w = new Random(seed * 13 + 5), H = thick.map((r, k) => [0, 1].map((i) => small('litter', [{ parts: litter(W.fallen, seed + k * 7 + i, leaves.layer, 110, 1, r), far: 8 }, { parts: litter(W.fallen, seed + k * 7 + i, leaves.layer, 44, 1.35, r), far: 20 }], r + 0.5, 0)));
        heap = (x, z, r) => { if (r < 0.045 || ground.read(ground.toStream, x, z) < 0.3) return; const k = thick.reduce((a, b, i) => (Math.abs(Math.log(b / r)) < Math.abs(Math.log(thick[a] / r)) ? i : a), 0), lee = w.range(0, 6.28); for (let i = 0; i < 2; i++) { const turn = lee + i * w.range(2.4, 3.8), rx = x + Math.cos(turn) * (r + 0.3), rz = z - Math.sin(turn) * (r + 0.3); if (ground.read(ground.toPath, rx, rz) < 0.35) continue; flora.add({ kind: w.pick(H[k]), x, y: ground.y(x, z) + 0.004, z, turn, size: clamp(r / thick[k], 0.75, 1.3), up: ground.slope(x, z, 0.6), tint: w.range(0.62, 1.0) }); } };
        for (const t of trunks) heap(t.position.x, t.position.z, t.radius / 1.25);
      } }
    { const K = [0, 1, 2, 3].map((i) => small('sticks', [{ parts: sticks(seed + i, sheets.layer, 9), far: 9 }, { parts: sticks(seed + i, sheets.layer, 4, 'bark_dark', 1.4), far: 24 }], 1.2, 0)); yield* each(0.17 * W.dead * (snowy > 0.5 ? 0.25 : 1), half + 6, (x, z) => { if (ground.read(ground.toStream, x, z) < 0.2 || q.next() > (ground.read(ground.toPath, x, z) < 0.5 ? 0.35 : 0.9) || taken(x, z, 0)) return; flora.add({ kind: q.pick(K), x, y: ground.y(x, z) + 0.004, z, turn: q.range(0, 6.28), size: q.range(0.8, 1.4), up: ground.slope(x, z, 0.8), tint: q.range(0.7, 1.3) }); }); }
    // Dead wood, stumps, snags and stones block the way and throw shadows.
    const solid = (name: string, parts: { look: any; shape: Mold }, far: number, radius: number, middle: number, color: number) => ({ kind: small(name, [{ parts: parts.look, far }, { parts: parts.look, far: far * 4 }].slice(0, 1), radius, middle), shape: parts.shape, at: [] as Matrix4[], name, color });
    const things = [...[0, 1, 2, 3].map((i) => { const l = log(seed + i, sheets.layer, 0, i % 2 ? 'bark_dark' : 'bark_moss'); return { ...solid('log', { look: l.look, shape: log(seed + i, () => 0, 1).look.bark }, 75, l.length * 0.6, 0, 0x2e2419), rate: 0.0042, lie: true, room: 1.2, long: l.length }; }), ...[0, 1, 2].map((i) => { const s = stump(seed + i, sheets.layer, 0, i % 2 ? 'bark_dark' : 'bark_moss'); return { ...solid('stump', { look: s.look, shape: stump(seed + i, () => 0, 1).look.bark }, 70, s.height * 0.6 + 0.5, s.height / 2, 0x33281c), rate: 0.0026, lie: false, room: 0.5, thick: s.radius }; }), ...[0, 1, 2].map((i) => { const s = snag(seed + i, sheets.layer, 0); return { ...solid('snag', { look: s.look, shape: snag(seed + i, () => 0, 1).look.bark }, 110, s.height * 0.55, s.height / 2, 0x33291f), rate: 0.0022, lie: false, room: 0.6, thick: s.radius }; }), ...[0, 1, 2, 3].map((i) => ({ ...solid('stone', { look: { stone: rock(seed + i, 0, 3) }, shape: rock(seed + i, 0, 1, 0.62, true) }, 80, 1.3, 0.4, 0x4a463c), rate: 0.006, lie: true, room: 0.4 }))];
    // Nothing treads down what grows along a lying trunk.
    const own = new Random(seed * 31 + 11), overgrow = (x: number, z: number, a: number, half: number): void => { for (let i = 0; i < half * 5; i++) { const s = own.range(-1, 1) * half, e = (own.chance(0.5) ? 1 : -1) * own.range(0.2, 0.46), px = x + Math.cos(a) * s + Math.sin(a) * e, pz = z - Math.sin(a) * s + Math.cos(a) * e; if (ground.read(ground.toStream, px, pz) < 0.3 || own.next() > 0.35 + noise2(px / 1.7, pz / 1.7)) continue; grows({ kind: own.pick(tufts), x: px, y: ground.y(px, pz) - 0.02, z: pz, turn: own.range(0, 6.28), size: own.range(0.3, 0.8), up: ground.slope(px, pz), tint: own.range(0.62, 1) }); } };
    for (const t of things) yield* each(t.rate * (t.name === 'stone' ? 1 : W.dead), half + 18, (x, z) => { const big = t.name === 'stone' ? q.next() ** 3 * 1.0 + 0.16 : q.range(0.75, 1.15); if (blocked(x, z, t.room, t.name === 'log' ? 2.6 : 0.9) || !room.free(x, z, t.room)) return; const up = t.lie ? ground.slope(x, z, 1) : ([q.bell(0.03), 1, q.bell(0.03)] as [number, number, number]), half = ((t as { long?: number }).long ?? 0) * big * 0.5, free = (r: number) => [-1, -0.5, 0.5, 1].every((k) => !blocked(x + Math.cos(r) * half * k, z - Math.sin(r) * half * k, 0.2, 0.9)), a = half ? [0, 1, 2, 3, 4].map(() => q.range(0, 6.28)).find(free) : q.range(0, 6.28); if (a === undefined) return; /* no trunk lies across a trail */ const y = ground.y(x, z) - (t.name === 'stone' ? 0.27 * big : t.name === 'log' ? 0.05 : 0.02); flora.add({ kind: t.kind, x, y, z, turn: a, size: big, up, tint: q.range(0.7, 1.15) * (half ? 0.8 : 1) }); t.at.push(pose(x, y, z, a, big, up)); if (half) overgrow(x, z, a, half); if (!t.lie) heap(x, z, (t as { thick?: number }).thick! * big); });
    // Whoever follows a trail or a brook to its end finds a tree across it, from bank to bank.
    const trunk = things.filter((t) => t.name === 'log').reduce((a, b) => ((b as { long?: number }).long! > (a as { long?: number }).long! ? b : a)), big = 1.35, reach = (trunk as { long?: number }).long! * big * 0.4;
    for (const { points: p } of [...trails, ...ground.brooks]) for (let i = 1; i < p.length; i++) {
      if ((left(...p[i - 1]) - 2.2) * (left(...p[i]) - 2.2) > 0) continue; const [x, z] = p[i], w = p[Math.min(p.length - 1, i + 3)], v = p[Math.max(0, i - 3)], a = Math.atan2(v[0] - w[0], v[1] - w[1]) + q.range(-0.35, 0.35), dx = Math.cos(a), dz = -Math.sin(a), y0 = ground.y(x - dx * reach, z - dz * reach), y1 = ground.y(x + dx * reach, z + dz * reach), rise = (y1 - y0) / (2 * reach), k = 1 / Math.hypot(1, rise);
      if (taken(x, z, 0.5)) continue; const up: [number, number, number] = [-dx * rise * k, k, -dz * rise * k], y = Math.max((y0 + y1) / 2, ground.y(x, z)) + 0.02; flora.add({ kind: trunk.kind, x, y, z, turn: a, size: big, up, tint: 0.72 }); trunk.at.push(pose(x, y, z, a, big, up)); overgrow(x, z, a, reach * 1.2);
    }
    // Stones in the brook.
    if (brook.length) { const S = things.filter((t) => t.name === 'stone'); for (const b of ground.brooks) for (let i = 0; i < b.points.length; i += 1) { if (q.next() > 0.5) continue; const x = b.points[i][0] + q.bell(0.7), z = b.points[i][1] + q.bell(0.7); if (!ground.inside(x, z, 4) || ground.read(ground.toPath, x, z) < 0.4) continue; const s = q.pick(S), big = q.next() ** 2 * 0.32 + 0.07, a = q.range(0, 6.28), y = ground.y(x, z) - big * 0.24; flora.add({ kind: s.kind, x, y, z, turn: a, size: big, tint: q.range(0.5, 0.9) }); if (big > 0.2) s.at.push(pose(x, y, z, a, big)); } }
    // What light and people meet instead of the detailed plants.
    yield;
    const shade = new Group(), block = new Group(), stems: { mold: Mold; at: Matrix4[] }[] = [], posts: typeof stems = [], tops: Crown[] = [], leafy = (t: ReturnType<typeof grow>) => (t.s as any).bare ? 0x3a322a : kind === 'autumn' || kind === 'birch' ? 0x6b4c1e : 0x2b3a16;
    for (const list of sorts.values()) for (const s of list) {
      if (!s.at.length) continue;
      const sh = shadowTree(s.tree), bare = (s.tree.s as any).bare;
      stems.push({ mold: sh.trunk, at: s.at });
      if (!s.young) posts.push({ mold: post(s.tree.radius), at: s.at });
      if (sh.crown) tops.push({ mold: sh.crown, at: s.at, color: leafy(s.tree), cover: sh.cover, thin: bare ? 0 : 0.5 });
    }
    for (const b of shrubby) { const sh = shadowTree(b.tree); if (b.at.length && sh.crown) tops.push({ mold: sh.crown, at: b.at, color: leafy(b.tree), cover: sh.cover, thin: 0.5 }); }
    for (const t of things) if (t.at.length) { stems.push({ mold: t.shape, at: t.at }); posts.push({ mold: t.shape, at: t.at }); }
    yield; for (const m of melted(stems, { color: 0x3a3026, cell: 30, name: 'trunks' })) shade.add(m); g.engine.expect?.(shade); yield;
    const wall = new Mold(); for (const { a, b } of pieces(trace((x, z) => left(x, z) + 1, at), [], 3, 0)) if (!taken(...a, 0.3) && !taken(...b, 0.3)) barrier(wall, a, b, (x, z) => ground.y(x, z));
    if (wall.triangles) posts.push({ mold: wall, at: [new Matrix4()] });
    for (const m of solidOnly(posts, 30)) block.add(m);
    crowns = new Crowns(tops); crowns.look(g.cam.position);
    root.add(shade, crowns.root, block);
    g.world.add(block, { solid: 'mesh', surface: 'wood' });
    // Far trees are pictures of the near ones, taken from three heights.
    yield shapesThere(); pictures = new Pictures(g, pictured.map((p) => p.tree), sheets, leaves);
    pictured.forEach((p, i) => { p.look.parts.picture = pictureCard(pictures!, i); });
    yield; flora.commit(); flora.brush?.face(leaves, YOUNG[W.young[0][0]].leaf[0], root);
    life.ready();
  }

  // Told without working out the whole ground: whoever builds beside this wood changes it once more anyway.
  const named: [string, P2][] = [], spot = (name: string, p: P2) => { named.push([name, p]); };
  if (trails[0]) { const inside = trails[0].points.filter(([x, z]) => Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) < half - 2); spot('path_start', inside[0] ?? trails[0].points[0]); spot('path_end', inside.at(-1) ?? trails[0].points.at(-1)!); spot('path_middle', inside[inside.length >> 1] ?? trails[0].points[0]); }
  holes.forEach((c, i) => spot(i ? `clearing${i + 1}` : 'clearing', c.at));
  if (brook.length) { const p = brook[0].points, m = p.reduce((a, b) => (Math.hypot(b[0] - at[0], b[1] - at[1]) < Math.hypot(a[0] - at[0], a[1] - at[1]) ? b : a)); spot('stream', m); }
  const tries = Array.from({ length: 60 }, (): P2 => [at[0] + r.range(-0.42, 0.42) * o.size, at[1] + r.range(-0.42, 0.42) * o.size]), are = ground.peeks([...named.map(([, p]) => p), at, ...tries]), spots: Record<string, Vector3> = {}, put = (name: string, p: P2, k: number) => { spots[name] = new Vector3(p[0], are[k].y, p[1]); };
  named.forEach(([name, p], k) => put(name, p, k)); { const n = named.length; let best = -1, far = -1; tries.forEach((_, i) => { const q = are[n + 1 + i], d = q.toPath + Math.min(8, q.toStream) - Math.max(0, q.open); if (d > far) { far = d; best = i; } }); put('deep', best < 0 ? at : tries[best], n + 1 + best); }
  return { object: root, spots, paths: trails.map((t) => t.points), trees: trunks, height: (x, z) => ground.y(x, z), contains: (p) => Math.abs(p.x - at[0]) <= half && Math.abs(p.z - at[1]) <= half, clear: (a) => { if (planted) fail('forest.clear', 'the forest has grown already', 'call it in build(), right after g.place.forest().'); keep.push(a); }, scare: (p) => life.scare(g.world.point(p)), toEnd, get wild() { return flora.wild; }, set wild(v) { flora.wild = tame('forest.wild', v); } };
}

/** A brook finds its way from one side to the other, round clearings. */
function run(seed: number, at: P2, reach: number, holes: readonly { at: P2; radius: number }[]): P2[] {
  const a = noise2(seed * 1.3, 4) * 0.6 + 0.9, c = Math.cos(a), s = Math.sin(a), out: P2[] = [];
  for (let i = 0; i <= 9; i++) { const t = (i / 9) * 2 - 1, w = noise2(i * 0.55 + seed, 2.2) * reach * 0.3 + reach * 0.16; let x = at[0] + s * t * reach + c * w, z = at[1] + c * t * reach - s * w; for (const h of holes) { const d = Math.hypot(x - h.at[0], z - h.at[1]), need = h.radius + 6; if (d < need) { x += ((x - h.at[0]) / (d || 1)) * (need - d); z += ((z - h.at[1]) / (d || 1)) * (need - d); } } out.push([x, z]); }
  return out;
}
export function waterRibbon(b: { points: P2[]; level: number[]; width: number }, like?: Material): Mesh {
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [], w = b.width * 0.5 + 0.75;
  let l = 0;
  b.points.forEach((p, i) => { const q = b.points[Math.max(0, i - 1)], r = b.points[Math.min(b.points.length - 1, i + 1)], dx = r[0] - q[0], dz = r[1] - q[1], k = Math.hypot(dx, dz) || 1; if (i) l += Math.hypot(p[0] - q[0], p[1] - q[1]); for (const s of [-1, 1]) { pos.push(p[0] - (dz / k) * w * s, b.level[i], p[1] + (dx / k) * w * s); uv.push(s * w, l); nrm.push(0, 1, 0); } if (i) { const a = i * 2; idx.push(a - 2, a, a - 1, a - 1, a, a + 1); } });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx);
  const m = new Mesh(g, like ?? waterMaterial({ speed: 0.5 }));
  m.name = 'brook'; m.material.side = 2;
  return m;
}
