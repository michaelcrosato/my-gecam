import { Group, type Object3D, Vector3 } from 'three/webgpu';
import type { Built, Game, Place } from '../../contract.ts';
import { fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import type { Flora } from './flora.ts';
import { Flora as Plants } from './flora.ts';
import { barkMaterial, leafMaterial, snowed } from './materials.ts';
import { Palette } from './palette.ts';
import { Planter } from './planter.ts';
import { abide, drops, presence, settle } from './presence.ts';
import { pictureMaterial } from './sow.ts';
import { sheetsFor, WEARS } from './crowns.ts';
import { shapesThere } from './looks.ts';
import { SPECIES, type Species } from './trees.ts';

export type TreeKind = 'oak' | 'maple' | 'beech' | 'birch' | 'spruce' | 'fir' | 'bush' | 'hedge';
/** `late` is September: dull green with the first yellow and dry leaves. */
export type TreeSeason = 'summer' | 'late' | 'autumn' | 'winter';
export interface TreesOptions {
  /** Where they stand: `[x, z]` is on the ground there, `[x, y, z]` as given. `{ at, height, kind }` for one of its own. */
  at: readonly (Place | { at: Place; height?: number; kind?: TreeKind; clear?: number })[];
  /** Which; several are mixed. Default: what grows where the game plays (`where`), mostly firs in the Pacific Northwest, spruce and birch in Alaska, oak, maple and beech elsewhere. */
  kind?: TreeKind | readonly TreeKind[];
  /** Metres, one number or from and to. Default 9 to 14 for trees, 1 to 1.7 for bushes, 1.8 for a hedge. */
  height?: number | readonly [number, number];
  /** Metres under the lowest leaves: 2.8 where people walk below them, or whoever films walks into the leaves. Left out they hang as low as in a meadow, 1 to 2 m. Not for conifers and bushes. */
  clear?: number;
  /** Green, turning, coloured or bare. Default: by the date. */
  season?: TreeSeason;
  /** Can one walk into the trunks? Default true; bushes never stop anybody. */
  solid?: boolean;
  /** Positions are measured in this place or object, `within: house` for example, wherever it stands at the first step. The trees go when it goes. */
  within?: Object3D | { readonly object: Object3D };
  /** Another mix of the same trees. */
  seed?: number | string;
}
declare module '../../contract.ts' { interface PlacePart { /** Single trees, bushes and hedges on any ground: `g.place.trees({ at: [[12, -4], [15, 3]], kind: 'maple' })`. For gardens, streets, yards. */ trees(o: TreesOptions): Built } }

const KINDS: readonly TreeKind[] = ['oak', 'maple', 'beech', 'birch', 'spruce', 'fir', 'bush', 'hedge'], USUAL: Record<string, readonly [number, number]> = { bush: [1, 1.7], hedge: [1.7, 1.9] }, low = (k: TreeKind) => k === 'bush' || k === 'hedge';
interface Order { kind: TreeKind; season: TreeSeason; at: Place; height: number; /** Where the leaves begin, as a share of the height. */ low: number | null; solid: boolean; within: Object3D | null; /** What came back from the call: with it these trees are hidden and taken away. */ own: Object3D }
/** The species a kind is in a season, and the foliage it wears in the open. Conifers and bare trees wear none. */
const sort = (k: TreeKind, s: TreeSeason): { species: keyof typeof SPECIES; wear?: readonly string[] } => (k === 'spruce' || k === 'fir' ? { species: k } : s === 'winter' ? { species: k === 'beech' ? 'bare_beech' : k === 'birch' ? 'bare_birch' : 'bare' } : { species: k as 'oak', wear: WEARS[s === 'summer' ? k : `${k}_${s === 'late' ? 'late' : 'fall'}`] });
const small = (s: TreeSeason) => (s === 'summer' ? 'bush' : s === 'late' ? 'bush_late' : 'bush_fall');
/** What grows of itself in gardens and along streets of a place, the common ones named more often. Degrees north and east. */
export function growsAt(where: readonly number[] | undefined): readonly TreeKind[] {
  const [lat, lon] = where ?? [45, 0], north = Math.abs(lat);
  if (lat >= 42 && lat <= 60 && lon >= -135 && lon <= -116) return ['fir', 'fir', 'fir', 'fir', 'spruce', 'spruce', 'maple', 'maple', 'birch'];
  if (north > 57) return ['spruce', 'spruce', 'spruce', 'birch', 'birch'];
  if (lat >= 35 && lat < 57 && lon > -116 && lon < -103) return ['spruce', 'fir', 'fir', 'birch', 'maple'];
  return ['oak', 'oak', 'maple', 'maple', 'maple', 'beech', 'birch'];
}

/** Trees of one sort share their shapes. */
const sortOf = (o: Order): string => `${o.kind} ${o.season}${o.solid ? '' : ' soft'}${o.low === null ? '' : ` from ${o.low}`}`;
/** Everything a game plants before its first step stands in one grove: the gardens of a whole street cost as much as one. Each call keeps its own trees all the same. */
const groves = new WeakMap<Game, Grove>();
class Grove extends Planter {
  flora!: Flora; sheets!: Palette; barks!: Palette;
  readonly orders: Order[] = [];
  private level = 0;
  private owners: { o: Object3D; seen: boolean; gone: boolean }[] = [];
  constructor(g: Game) {
    super(g, new Random(1).fork('trees')); this.root.name = 'trees'; g.scene.add(this.root); groves.set(g, this);
    abide(g, `trees ${this.root.id}`, this.root, { begin: () => this.grow(), step: (dt) => { this.look(); if (this.root.parent) this.flora?.step(dt); }, frame: (dt) => { this.look(); this.frame(dt); }, through: (view, eye) => this.through(view, eye), end: () => { if (groves.get(g) === this) groves.delete(g); this.end(); } });
  }
  /** Whose object has been hidden, shown again or taken away meanwhile? Before every step as well, for a bush that is gone must hold nobody back, however many pictures are taken. */
  private look(): void {
    let gone = 0; for (let i = 0; i < this.owners.length; i++) { const w = this.owners[i]!, p = presence(w.o), seen = p === 'seen'; if (p === 'gone') gone++; if (seen !== w.seen) { w.seen = seen; this.flora?.show(i, seen); } if (p === 'gone' && !w.gone) { w.gone = true; if (!w.o.parent) drops(this.g, w.o); /* what stands in a house goes with that */ } }
    if (this.owners.length && gone === this.owners.length) this.root.removeFromParent();
  }
  protected y(): number { return this.level; }
  protected up(): readonly [number, number, number] { return [0, 1, 0]; }
  private *grow(): Generator<unknown, void, void> {
    const g = this.g, sorts = new Map<string, Order>(), left = this.orders.splice(0).filter((o) => presence(o.own) !== 'gone'); groves.delete(g);
    for (const o of left) sorts.set(sortOf(o), o);
    const all = [...sorts.values()]; if (!all.length) { this.root.removeFromParent(); return; }
    snowed(g, g.sky.weather === 'snow' ? 1 : 0, 0.5, true); yield;
    this.sheets = Palette.of(g, all.flatMap((o): readonly string[] => (low(o.kind) ? sheetsFor([small(o.season)]) : sort(o.kind, o.season).wear ? sheetsFor(sort(o.kind, o.season).wear!) : SPECIES[sort(o.kind, o.season).species].leaf)), 'place.trees'); yield;
    this.barks = Palette.of(g, [...new Set(['bark_dark', ...all.flatMap((o) => (low(o.kind) ? [] : [SPECIES[sort(o.kind, o.season).species].bark]))])], 'place.trees', 512); yield;
    this.flora = new Plants(g, { leaf: (n) => leafMaterial(this.sheets, n, { relief: 1.2, rich: 1, thin: 0.6 }), bark: (n) => barkMaterial(this.barks, n, { dark: 0.42 }), picture: (n) => pictureMaterial(this.pictures!, n, 0.95) }); this.flora.reach = 900; this.flora.home = this.root;
    const ids = new Map<string, { ids: number[]; tall: number }>();
    for (const [name, { kind: k, season, solid, low: from }] of sorts) {
      yield;
      const { species, wear } = sort(k, season), S = SPECIES[species] as Species;
      if (low(k)) { const tall = k === 'bush' ? 1.3 : 1.8; ids.set(name, { tall, ids: this.bushes(name, { foliage: [small(season)], height: [tall, tall], wide: k === 'bush' ? [0.7, 0.95] : [0.8, 0.95] }, 4) }); }
      else ids.set(name, { tall: 12, ids: this.trees(name, (S.conifer ? { ...S, h: [12, 12], clear: 0.03, dead: 0, gap: 0.33, inner: 9, crown: S.crown * (k === 'fir' ? 0.92 : 0.86) } : { ...S, clear: 0.2, crown: S.crown * 1.1, h: [12, 12], n1: 24, n2: wear ? 7 : 9, per: 2 }) as Species, 3, S.conifer ? [30, 70] : undefined, wear ? { foliage: wear, full: season === 'autumn' ? 0.85 : 1, ...(from === null ? {} : { low: from }) } : undefined, solid) });
    }
    const p = new Vector3(); let last: Object3D | null = null; yield;
    for (const o of left) {
      if (o.own !== last) { if (last) this.cast(last, 40); last = o.own; this.owner = this.owners.push({ o: last, seen: true, gone: false }) - 1; }
      const m = ids.get(sortOf(o))!, flat = Array.isArray(o.at) && o.at.length === 2;
      p.copy(g.world.point(o.at)); if (o.within) { if (Array.isArray(o.at)) p.set(o.at[0], flat ? 0 : (o.at as readonly number[])[1], o.at[flat ? 1 : 2] as number); o.within.updateWorldMatrix(true, false); p.applyMatrix4(o.within.matrixWorld); }
      this.level = flat ? g.world.ground(p.x, p.z).y : p.y; this.put(this.rng.pick(m.ids), p.x, p.z, o.height / m.tall);
    }
    this.cast(last!, 40); yield shapesThere(); this.plant();
  }
}

/** Trees that belong to no wood: in gardens, along streets, round a yard. They grow on the first step, on whatever ground is there then. */
export function trees(g: Game, opts: TreesOptions): Built {
  const o = options('place.trees', opts, { at: 'array', kind: 'any?', height: 'any?', clear: 'positive?', season: 'summer|late|autumn|winter?', solid: ['boolean', true], within: 'any?', seed: ['integer', 1] }) as any, many = (o.kind === undefined ? growsAt((g as any).spec?.where) : Array.isArray(o.kind) ? o.kind : [o.kind]) as TreeKind[], r = new Random(1).fork(`trees ${o.seed} ${o.at.length}`);
  const own = (q: any): q is { at: Place; height?: number; kind?: TreeKind; clear?: number } => !!q && typeof q === 'object' && !Array.isArray(q) && 'at' in q, month = +g.sky.time.slice(5, 7), season: TreeSeason = o.season ?? (month >= 12 || month <= 3 ? 'winter' : month >= 10 ? 'autumn' : month === 9 ? 'late' : 'summer');
  const within = (o.within?.isObject3D ? o.within : o.within?.object) ?? null; if (o.within !== undefined && !within?.isObject3D) fail('place.trees', '`within` is neither a place nor an object', 'give the house itself, `within: house`, or a three.js object that stands in the scene.');
  const grove = groves.get(g) ?? new Grove(g), mine = new Group(); mine.name = 'trees'; settle(g, mine, within ?? g.scene);
  for (const q of o.at as TreesOptions['at']) {
    const one = own(q) ? q : { at: q as Place }, kind = one.kind ?? r.pick(many), usual = USUAL[kind] ?? [9, 14], h = one.height ?? (typeof o.height === 'number' ? o.height * r.range(0.92, 1.08) : r.range(...((o.height ?? usual) as [number, number])));
    if (!KINDS.includes(kind)) fail('place.trees', `the kind is "${kind}"`, `use one of: ${KINDS.join(', ')}.`);
    if (!(h > 0.2 && h < 45)) fail('place.trees', `a ${kind} ${h} m high`, 'give the height in metres: 6 to 25 for trees, 0.6 to 3 for bushes.');
    const clear = one.clear ?? o.clear; if (clear !== undefined && !(clear > 0 && clear < h * 0.6)) fail('place.trees', `leaves from ${clear} m on a ${kind} ${h} m high`, 'clear: 2.8 is enough to walk under it, and at most six tenths of its height.');
    grove.orders.push({ kind, season, at: one.at, height: h, low: clear === undefined || low(kind) ? null : Math.round((clear / h) * 40) / 40, solid: o.solid && !low(kind), within, own: mine });
  }
  return { object: mine, spots: {}, contains: () => false };
}
