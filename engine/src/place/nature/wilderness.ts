import { Group, Vector3 } from 'three/webgpu';
import type { Built, Game, Route } from '../../contract.ts';
import { fail, options } from '../../core/errors.ts';
import { Clouds } from './clouds.ts';
import { addHeights } from './heights.ts';
import { type Country, type Grade, Land, madeUp } from './land.ts';
import { weather } from './materials.ts';
import { Markers } from './markers.ts';
import { Palette } from './palette.ts';
import { ghosts, melted, pose, post, solidOnly } from './planting.ts';
import { carried, clearOf } from './flora.ts';
import { abide, drawn } from './presence.ts';
import { type Cover, Scrub } from './scrub.ts';
import { type Rule, Sower, STEP, treeIn } from './sow.ts';
import { chooseStrips, really, type StripKind, wished } from './strips.ts';
import { Terrain } from './terrain.ts';
import { furnish } from './things.ts';
import { grow, shadowTree, shapeTree, SPECIES, type Species } from './trees.ts';

export interface WildernessOptions {
  /** Real country from the library: 'alaska_valley', 'alps', 'desert_basin', 'forest_hills', 'japan_mountains', 'island_coast'. Without it the land is made up from the seed. */
  terrain?: string;
  /** Strips to land on: how many (the easiest first, default 4), or which kinds in which order, home first: `['airfield', 'lake_shore', { kind: 'ledge', name: 'Kestrel' }]`. */
  strips?: number | readonly (StripKind | { kind: StripKind; name?: string })[]; /** How far apart: the first leg is 2.5 to 4 km times this, each later one 3 to 6 km; 0.8 (2 to 3.2, then 2.4 to 4.8) to 3; another spread chooses other places. Default 1: one to two minutes in a bush plane. */ spread?: number; /** Barrel fires along the strips, for dusk and night. Default: when the game starts after sunset. */ lit?: boolean;
  /** Snow lies above this height in metres. Default: what the season asks for. */
  snow?: number;
  /** Another land, where it is made up. Real country (`terrain`) keeps its strips whatever the seed: other kinds, another `spread` or another wind when it is made give others. */
  seed?: number | string;
}
/** A place to land. */
export interface Strip {
  readonly kind: StripKind;
  readonly name: string;
  /** What a pilot would be told: 'gravel bar on the river, 9 miles east'. */
  readonly hint: string;
  /** False where the land has no such place in reach and the nearest thing was levelled: a `lake_shore` without a lake. The hint then says 'old lake bed'. */
  readonly natural: boolean;
  readonly position: Vector3; readonly length: number; readonly width: number;
  /** Barrel fires along it, seen from 3 km at dusk: may be lit and put out at any time. */
  lit: boolean;
  /** Runs from the threshold to the far end, in the direction to land. */
  readonly route: Route;
}
export interface Wilderness extends Built {
  readonly strips: readonly Strip[];
  /** Height of the ground; the same as g.world.ground, only faster. */
  height(x: number, z: number): number;
  /** Share of the ground under trees there, 0..1. */
  trees(x: number, z: number): number;
  /** Metres to the nearest shore, negative on water. */
  shore(x: number, z: number): number;
  /** How deep a point is inside a cloud, and how hard it rains or snows out of one there: 0..1. For icing, bumps, blind flying. */
  cloud(p: { x: number; y: number; z: number }): number;
  shower(p: { x: number; y: number; z: number }): number;
}
declare module '../../contract.ts' { interface PlacePart { /** Mountains to fly over, 30 km across and more: `g.place.wilderness({ terrain: 'alaska_valley', strips: 4 })`. */ wilderness(o?: WildernessOptions): Wilderness } }

/** What a pilot would be told. Short: name, kind, slope, distance and direction have to fit into 60 letters of a goal line. */
export const KIND: Record<string, string> = { airfield: 'airfield', meadow: 'valley grass', lake_shore: 'lake beach', gravel_bar: 'gravel bar', ledge: 'hillside ledge', snowfield: 'high snowfield' };
/** What there is when the land has no such place in reach. */
const INSTEAD: Record<string, string> = { lake_shore: 'old lake bed', gravel_bar: 'dry wash', ledge: 'low terrace', snowfield: 'high saddle' };
/** The same kinds, as people there would call them. */
export const LOCAL: Record<string, Record<string, string>> = { desert_basin: { meadow: 'salt flat', lake_shore: 'edge of the pan', gravel_bar: 'dry wash', ledge: 'mountain bench' }, island_coast: { meadow: 'coast pasture', lake_shore: 'sea beach', gravel_bar: 'river mouth', ledge: 'coast shelf' }, forest_hills: { meadow: 'hay field', lake_shore: 'lakeside field', gravel_bar: 'river bottom', ledge: 'ridge-top bald' }, japan_mountains: { meadow: 'plateau field', gravel_bar: 'dry river bed', ledge: 'volcano shoulder' }, alps: { meadow: 'valley meadow', gravel_bar: 'river flats', ledge: 'high alp' } };
export const NAMES: Record<string, Record<string, string[]>> = {
  alaska_valley: { airfield: ['Merrill Camp'], meadow: ['Shamrock Camp', 'Dall Creek', 'Moose Flat'], lake_shore: ['Barrier Beach', 'Chakachamna Point'], gravel_bar: ['Barrier Bar', 'Nagishlamina Bar'], ledge: ['Sourdough Ledge', 'Kestrel', 'Tin Cup'], snowfield: ['Shamrock Glacier', 'Neacola'] },
  alps: { airfield: ['Samedan'], meadow: ['Samaden', 'Plaun', 'Bever'], lake_shore: ['Isola', 'Sankt Gian'], gravel_bar: ['Punt Muragl', 'Champagna'], ledge: ['Alp Surlej', 'Alp Muottas', 'Alp Languard'], snowfield: ['Vadret', 'Diavolezza'] },
  desert_basin: { airfield: ['Furnace Creek'], meadow: ['Stovepipe', 'Borax Flat', 'Badwater'], lake_shore: ['Salt Creek'], gravel_bar: ['Furnace Wash', 'Lost Wagon'], ledge: ['Emigrant Bench', 'Echo Mine', 'Keane Wonder', 'Skidoo'] },
  forest_hills: { airfield: ['Elkins'], meadow: ['Seneca Farm', 'Harman Field', 'Judy Gap'], gravel_bar: ['North Fork', 'Dry Run'], ledge: ['Spruce Knob', 'Dolly Sods', 'Roaring Plains', 'Bear Rocks'] },
  japan_mountains: { airfield: ['Fujigawa'], meadow: ['Asagiri', 'Gotemba', 'Fujino'], lake_shore: ['Yamanaka', 'Shoji'], gravel_bar: ['Sakawa', 'Oshino'], ledge: ['Hakone Ridge', 'Hoei', 'Gogome', 'Ashigara'] },
  island_coast: { airfield: ['Lihue'], meadow: ['Hanapepe', 'Kilauea', 'Poipu'], lake_shore: ['Hanalei', 'Barking Sands'], gravel_bar: ['Wailua', 'Waimea Mouth'], ledge: ['Kokee', 'Kalalau', 'Kapahi'] },
};
/** What grows there: species with changes, how full the woods are, highest wood in metres, size. */
const WOODS: Record<string, { trees: (month: number) => [keyof typeof SPECIES, Partial<Species>][]; dense: number; line: number; tall: number }> = {
  alaska_valley: { trees: () => [['spruce', { h: [9, 17], crown: 1.7, clear: 0.12, dead: 6 }], ['spruce', { h: [8, 15], crown: 1.5, clear: 0.08, dead: 4 }], ['fir', { h: [8, 15], crown: 2.0 }], ['spruce', { h: [6, 12], crown: 1.4, clear: 0.05, dead: 3 }]], dense: 1.15, line: 760, tall: 1 },
  alps: { trees: () => [['spruce', { clear: 0.1, dead: 6 }], ['fir', {}], ['spruce', { clear: 0.06, crown: 2.9, dead: 4 }], ['fir', { crown: 3.2 }]], dense: 0.85, line: 2250, tall: 1 },
  desert_basin: { trees: () => [['fir', { h: [3, 6], crown: 1.8 }]], dense: 0.35, line: 9e3, tall: 0.8 },
  forest_hills: { trees: (m) => (m >= 12 || m <= 3 ? [['bare', {}], ['bare_beech', {}], ['spruce', { clear: 0.1 }], ['bare', {}]] : m >= 10 ? [['oak_fall', { clear: 0.2 }], ['maple_fall', { clear: 0.2 }], ['beech_fall', { clear: 0.2 }], ['spruce', { clear: 0.1 }]] : [['oak', { clear: 0.2 }], ['maple', { clear: 0.2 }], ['beech', { clear: 0.2 }], ['spruce', { clear: 0.1 }]]), dense: 0.95, line: 9e3, tall: 1 },
  japan_mountains: { trees: (m) => [['spruce', { clear: 0.12, crown: 2.3, dead: 5 }], ['spruce', { clear: 0.2, crown: 2.1, dead: 8 }], m >= 10 && m < 12 ? ['maple_fall', { clear: 0.2 }] : m >= 12 || m <= 3 ? ['bare', {}] : ['maple', { clear: 0.2 }], ['fir', {}]], dense: 0.95, line: 2400, tall: 0.95 },
  island_coast: { trees: () => [['jungle', { h: [9, 16], clear: 0.25, crown: 4.8 }], ['beech', { h: [7, 13], clear: 0.15, crown: 4.4, shape: 'round' }], ['oak', { h: [7, 12], clear: 0.12, crown: 4.6 }], ['jungle', { h: [12, 19], clear: 0.35 }]], dense: 0.95, line: 9e3, tall: 1 },
};
const COVER: Record<string, Cover> = {
  alaska_valley: { grass: 'grass_dry', bush: 'branch_bush', tufts: 0.5, bushes: 0.16, stones: 0.05, tall: 0.34 }, alps: { grass: 'grass_green', bush: 'branch_bush', tufts: 0.75, bushes: 0.05, stones: 0.045, tall: 0.24 }, desert_basin: { grass: 'grass_dry', bush: 'branch_bush_fall', tufts: 0.10, bushes: 0.09, stones: 0.16, tall: 0.3, tint: 1.1 },
  forest_hills: { grass: 'grass_green', bush: 'branch_bush', tufts: 0.85, bushes: 0.05, stones: 0.01, tall: 0.42 }, japan_mountains: { grass: 'grass_green', bush: 'branch_bush', tufts: 0.8, bushes: 0.12, stones: 0.03, tall: 0.4 }, island_coast: { grass: 'grass_green', bush: 'branch_bush', tufts: 0.8, bushes: 0.24, stones: 0.02, tall: 0.45 },
};
const MADE = ['Mile Nine', 'Willow Bar', 'Goat Ledge', 'Lonesome', 'Teakettle', 'Whitlock'], WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** A straight line on the ground as a route. */
export function straight(land: Land, g: Grade): Route {
  const heading = (((Math.atan2(g.dx, -g.dz) * 180) / Math.PI) + 360) % 360, length = g.long * 2, x0 = g.x - g.dx * g.long, z0 = g.z - g.dz * g.long;
  return { length, closed: false, lanes: 1, laneWidth: g.wide * 2, at: (d, s = 0) => { const x = x0 + g.dx * d - g.dz * s, z = z0 + g.dz * d + g.dx * s; return { point: new Vector3(x, land.y(x, z), z), heading, bank: 0, curve: 0 }; }, nearest: (p) => { const a = (p.x - x0) * g.dx + (p.z - z0) * g.dz; return { distance: Math.max(0, Math.min(length, a)), side: (p.z - z0) * g.dx - (p.x - x0) * g.dz }; } };
}

export function wilderness(g: Game, opts: WildernessOptions = {}): Wilderness {
  const o = options('place.wilderness', opts, { terrain: 'string?', strips: ['any', 4], spread: ['positive', 1], lit: 'boolean?', snow: 'number?', seed: 'number?' }), seed = (o.seed ?? 1) as number;
  const list = Array.isArray(o.strips) ? (o.strips as readonly (StripKind | { kind: StripKind; name?: string })[]).map((s) => (typeof s === 'string' ? { kind: s } : { ...s })) as { kind: StripKind; name?: string }[] : null, many = list ? list.length : o.strips;
  if (!Number.isInteger(many) || many < 0 || many > 6) fail('place.wilderness', `strips: ${JSON.stringify(o.strips)}`, "give a number from 0 to 6, or up to 6 kinds in order: strips: ['airfield', 'gravel_bar', { kind: 'ledge', name: 'Kestrel' }].");
  for (const s of list ?? []) { if (!(s.kind in KIND)) fail('place.wilderness', `there is no strip of kind "${s.kind}"`, `kinds: ${Object.keys(KIND).join(', ')}.`); const odd = Object.keys(s).find((k) => k !== 'kind' && k !== 'name'); if (odd) fail('place.wilderness', `a strip has no option "${odd}"`, 'give { kind, name }.'); }
  if (o.spread < 0.8 || o.spread > 3) fail('place.wilderness', `the spread is ${o.spread}`, 'use 0.8 to 3: 1 puts 3 to 6 km between strips, 2 twice as much.');
  const country: Country = o.terrain ? (g as any).assets.get(o.terrain, 'terrain', 'place.wilderness') : madeUp(seed), land = new Land(country), root = new Group();
  root.name = 'wilderness';
  g.scene.add(root);
  // Strips: the easiest first, each next one harder and a short flight from the one before.
  const chosen = list ? wished(land, list.map((s) => s.kind), o.spread, g.sky.wind.heading) : chooseStrips(land, country.strips.length ? country.strips : sitesOf(land), many, o.spread, g.sky.wind.heading, country.round), used = new Set<string>(list?.flatMap((s) => s.name ?? []) ?? []), strips: Strip[] = [];
  chosen.forEach((s, i) => {
    const a = (s.heading * Math.PI) / 180, grade: Grade = { x: s.at[0], z: s.at[1], dx: Math.sin(a), dz: -Math.cos(a), long: s.length / 2, wide: s.width / 2, y: s.y, rise: s.rise };
    land.grades.push(grade);
    const real = really(land, s), words = LOCAL[country.name]?.[real] ?? KIND[real];
    const name = list?.[i].name ?? [...(NAMES[country.name]?.[real] ?? []), ...MADE].find((n) => !used.has(n)) ?? `Strip ${i + 1}`;
    used.add(name);
    const say = (s.natural !== false ? words : real === s.kind ? INSTEAD[s.kind] ?? words : real === 'ledge' ? INSTEAD.snowfield : words) + (s.rise > 0.025 ? ', uphill' : ''), prev = chosen[i - 1], mx = prev ? s.at[0] - prev.at[0] : 0, mz = prev ? s.at[1] - prev.at[1] : 0, miles = Math.max(1, Math.round(Math.hypot(mx, mz) / 1609)), wind = WINDS[Math.round((((Math.atan2(mx, -mz) * 180) / Math.PI + 360) % 360) / 45) % 8];
    strips.push({ kind: s.kind, name, hint: prev ? `${say}, ${miles} mile${miles > 1 ? 's' : ''} ${wind}` : `home, ${say}`, natural: s.natural !== false, position: new Vector3(grade.x, grade.y, grade.z), length: s.length, width: s.width, lit: false, route: straight(land, grade) });
  });
  land.forget();
  const spec = (g as any).spec as { date?: string; weather?: string } | undefined, month = +(spec?.date ?? '1994-08').slice(5, 7), lat = Math.abs(((g as any).spec?.where?.[0] as number | undefined) ?? 45);
  const paint = Palette.of(g, ['ground_alpine', 'ground_moss', 'ground_stones', 'ground_cliff'], 'place.wilderness', 512), terrain = new Terrain(g, land, paint);
  // Trees by the real land cover.
  const W = WOODS[country.name] ?? { ...WOODS.alaska_valley, line: 1200, dense: 0.8 }, sorts = W.trees(month).map(([k, over], i) => grow({ ...SPECIES[k], ...over } as Species, 300 + seed * 11 + i * 7)), bark = Palette.of(g, [...new Set(sorts.map((t) => t.s.bark))], 'place.wilderness', 512), leaf = Palette.of(g, [...new Set(sorts.flatMap((t) => [...t.s.leaf]))], 'place.wilderness'), rule: Rule = { dense: W.dense, line: W.line, tall: W.tall, kinds: sorts.length };
  const kinds = sorts.map((t) => ({ name: 'tree', looks: [22, 55, 150].map((far, l) => ({ far, parts: shapeTree(t, l as 0, bark.layer, leaf.layer) })), radius: Math.max(t.height * 0.56, t.span * 1.3), middle: t.height * 0.5 }));
  let sower: Sower | null = null;
  // Where the snow lies at this time of the year: low in winter, near the peaks in August.
  const cold = Math.cos(((month - 1.2) / 12) * 2 * Math.PI) * 0.5 + 0.5, line = o.snow ?? 4600 - lat * 48 - cold * (1500 + lat * 22) + (country.name === 'island_coast' ? 9000 : country.name === 'desert_basin' ? 1200 : 0);
  terrain.snowline.value = line; terrain.season();
  if (country.name === 'forest_hills' || country.name === 'japan_mountains') { const part = country.name === 'forest_hills' ? 1 : 0.35, to = month >= 10 && month < 12 ? [3.0, 1.25, 0.65] : month >= 12 || month <= 3 ? [2.1, 1.35, 1.25] : [1, 1, 1]; terrain.leaves.value.set(1 + (to[0] - 1) * part, 1 + (to[1] - 1) * part, 1 + (to[2] - 1) * part); }
  weather.snow.value = spec?.weather === 'snow' ? 0.7 : 0; weather.moss.value = 0.3;
  root.add(terrain.root);
  addHeights(g, terrain.mesh, land);
  land.ground = (x, z) => (land.shore(x, z) < 0 ? 'water' : land.ice(x, z) > 0.5 || land.y(x, z) > (line as number) + 60 || weather.snow.value > 0.6 ? 'snow' : land.shore(x, z) < 45 ? 'gravel' : land.trees(x, z) > 0.4 ? 'dirt' : 'grass');
  const clouds = new Clouds(g, root, strips[0]?.position.y ?? land.y(0, 0), (x, z) => land.y(x, z));
  (g as any).clouds = clouds; // aircraft ask how deep they are in one: ice, bumps, blindness
  const views = new Set<any>(), off = drawn(g, root, (c) => terrain.look(c));
  const see = () => { for (const v of [g.engine.view, ...[...g.engine.panes ?? [], ...g.engine.extra].map((x) => x.view)]) if (v.camera.far < 1e5) { v.camera.far = 130000; views.add(v); } };
  see();
  // Next to the strips the same trees stand for light and for wings.
  { const at = sorts.map(() => [] as ReturnType<typeof pose>[]), leafy = sorts.map(() => [] as ReturnType<typeof pose>[]), done = new Set<string>(), near: { kind: number; at: ReturnType<typeof pose>; off: number }[] = []; for (const q of land.grades) { const R = q.long + 170, i0 = Math.floor((q.x - R) / STEP), i1 = Math.ceil((q.x + R) / STEP), j0 = Math.floor((q.z - R) / STEP), j1 = Math.ceil((q.z + R) / STEP); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * STEP - q.x, z = (j + 0.5) * STEP - q.z, u = Math.abs(x * q.dx + z * q.dz) - q.long, v = Math.abs(z * q.dx - x * q.dz) - q.wide; if (u > 160 || v > 90 || done.has(`${i},${j}`)) continue; done.add(`${i},${j}`); const t = treeIn(land, rule, i, j); if (t) near.push({ kind: t.kind, at: pose(t.x, t.y - 0.05, t.z, t.turn, t.size), off: Math.max(0, u) * 0.6 + Math.max(0, v) }); } }
    // Crowns are single things to the light, and it has room for 12000 of them all in all: the nearest ones get theirs.
    near.sort((a, b) => a.off - b.off).forEach((t, n) => { at[t.kind].push(t.at); if (n < 5500) leafy[t.kind].push(t.at); });
    const shade = new Group(), block = new Group(), stems: Parameters<typeof melted>[0][number][] = [], posts: typeof stems = []; sorts.forEach((t, i) => { if (!at[i].length) return; const sh = shadowTree(t); stems.push({ mold: sh.trunk, at: at[i] }); posts.push({ mold: post(t.radius, t.height * 0.8), at: at[i] }); if (sh.crown && leafy[i].length) shade.add(...ghosts(sh.crown, [leafy[i]], { color: 0x26331a, cover: sh.cover, thin: 0.4, name: 'crowns' })); }); for (const m of melted(stems, { color: 0x3a3026, cell: 120, name: 'trunks' })) shade.add(m); for (const m of solidOnly(posts, 120)) block.add(m); root.add(shade, block); if (block.children.length) g.world.add(block, { solid: 'mesh', surface: 'wood' }); }
  const cover = COVER[country.name] ?? COVER.alaska_valley, green = month >= 5 && month <= 9 ? cover.grass : 'grass_dry';
  const scrub = new Scrub(g, terrain, Palette.of(g, [green, cover.bush], 'place.wilderness', 512), Palette.of(g, ['bark_dark'], 'place.wilderness', 512), paint, 'ground_cliff', { ...cover, grass: green });
  furnish(g, strips.map((s) => ({ at: (d: number, e: number) => s.route.at(d, e), length: s.length, width: s.width, field: s.kind === 'airfield' })), root);
  const markers = new Markers(g, strips.map((s) => ({ at: (d: number, e: number) => s.route.at(d, e), length: s.length, width: s.width, snow: weather.snow.value > 0.5 || land.ice(s.position.x, s.position.z) > 0.5 || s.position.y > line + 60 })), root, o.lit ?? g.sky.night, (p) => terrain.tone(p), ((t) => t && { bark, leaf, spray: t.s.leaf[0] })(sorts.find((t) => t.s.conifer && bark.ids.includes('bark_dark'))));
  strips.forEach((s, i) => Object.defineProperty(s, 'lit', { enumerable: true, get: () => markers.lit(i), set: (on: boolean) => markers.light(i, !!on) }));
  if (sorts.length) sower = new Sower(g, root, terrain, sorts, kinds, rule, bark, leaf);
  abide(g, `wilderness ${root.id}`, root, { step(dt: number) { sower?.step(dt); scrub.flora.step(dt); if (g.sky.weather === 'snow') weather.snow.value = Math.min(1, weather.snow.value + dt / 200); }, frame(dt: number) { see(); terrain.frame(g.time); sower?.frame(dt); scrub.flora.frame(dt); clouds.frame(dt); markers.frame(dt); }, through(view, eye) { clearOf(view, eye, carried(g, eye)); }, end() { off(); markers.end(); sower?.end(); scrub.flora.end(); clouds.dispose(); if ((g as any).clouds === clouds) delete (g as any).clouds; for (const v of views) v.camera.far = 6000; terrain.dispose(); } });
  const spots: Record<string, Vector3> = {};
  strips.forEach((s, i) => { spots[i ? `strip${i}` : 'home'] = s.position.clone(); });
  return { object: root, spots, strips, height: (x, z) => land.y(x, z), trees: (x, z) => land.trees(x, z), shore: (x, z) => land.shore(x, z), cloud: (p) => clouds.at(p), shower: (p) => clouds.shower(p), contains: (p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < country.size / 2 };
}

/** Looks for places to land in made-up country: flat, open, and dry from end to end. */
export function sitesOf(land: Land): Country['strips'] {
  const out: Country['strips'] = [], half = land.c.size / 2 - 3500, tries: Record<string, [number, number, number, number, number, number]> = { meadow: [520, 26, 80, 900, 0, 0.35], lake_shore: [560, 26, 14, 80, 0, 0.3], gravel_bar: [480, 26, 16, 160, 0, 0.3], ledge: [380, 26, 200, 1e9, 0, 0.5], snowfield: [620, 40, 100, 1e9, 0, 0.1] };
  for (const kind in tries) {
    const [L, W, s0, s1, , t1] = tries[kind], got: { s: number; at: [number, number]; heading: number }[] = [];
    for (let i = 0; i < 900; i++) {
      const x = (((i * 0.754877666) % 1) * 2 - 1) * half, z = (((i * 0.569840291) % 1) * 2 - 1) * half, sd = Math.min(127, land.shore(x, z)), y = land.y(x, z), ice = land.ice(x, z);
      if (sd < s0 || (s1 < 1e8 && sd > Math.min(126, s1)) || land.trees(x, z) > t1 || (kind === 'snowfield') !== ice > 0.6 || (kind === 'ledge' && y < land.floor + 700)) continue;
      for (let h = 0; h < 180; h += 22.5) { const a = (h * Math.PI) / 180; if ([-0.62, -0.5, -0.4, -0.25, -0.1, 0.1, 0.25, 0.4, 0.5, 0.62].some((t) => [-0.5, 0.5].some((e) => land.shore(x + Math.sin(a) * t * L + Math.cos(a) * e * (W + 14), z - Math.cos(a) * t * L + Math.sin(a) * e * (W + 14)) < Math.min(12, s0)))) continue; const p = [-0.5, -0.25, 0, 0.25, 0.5].map((t) => land.y(x + Math.sin(a) * t * L, z - Math.cos(a) * t * L)), rise = (p[4] - p[0]) / L, bump = Math.max(...p.map((v, k) => Math.abs(v - (p[0] + ((p[4] - p[0]) * k) / 4)))); got.push({ s: -bump - Math.abs(rise) * 60, at: [Math.round(x), Math.round(z)], heading: h }); }
    }
    for (const c of got.sort((a, b) => b.s - a.s)) { if (out.filter((q) => q.kind === kind).length >= 2) break; if (out.every((q) => Math.hypot(q.at[0] - c.at[0], q.at[1] - c.at[1]) > 3500)) out.push({ kind, at: c.at, heading: c.heading, length: L, width: W }); }
  }
  return out;
}
