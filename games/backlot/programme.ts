import { Random } from 'gecam';
import { type Move, MOVES } from 'gecam/people/moves/index.ts';
import { lineScene, type Mark, type Programme, type Scene } from './director.ts';
import { suits } from './homes.ts';
import type { Lot, SetName, Spot } from './lot.ts';
import { SCENES } from './scenes/index.ts';
import { ROLES } from './stage.ts';

/** Who is about in each set, for the spots that say nothing else: all of them people of the library. */
const FOLK: Record<SetName, readonly string[]> = {
  gate: ['guard_old', 'guard_woman', 'man_grey_jacket', 'woman_wool_coat'], lot: ['man_beige_sweater', 'woman_blue_blouse', 'man_balding', 'woman_leather_jacket', 'man_waistcoat', 'woman_short_blond', 'man_diamond_sweater', 'man_afro'], street: ['man_denim_jacket', 'woman_brown_jacket', 'man_heavy_coat', 'woman_long_hair', 'man_checked_shirt', 'woman_wool_coat', 'grandfather', 'woman_skirt_suit'],
  house: ['woman_cardigan', 'man_blue_shirt', 'woman_long_cardigan', 'man_beige_sweater', 'woman_pink_blouse', 'man_diamond_sweater'], cars: ['mechanic', 'man_red_top', 'woman_leather_jacket', 'man_feed_cap', 'woman_parka', 'man_sports_jacket'], bar: ['woman_party_curls', 'man_dark_shirt', 'woman_party_blond', 'man_waistcoat', 'woman_red_blazer', 'man_afro'], gym: ['man_track_jacket', 'man_hoodie', 'woman_short_blond', 'man_red_top'],
  workshop: ['mechanic', 'lumberjack', 'man_checked_shirt', 'woman_leather_jacket'], police: ['police_patrol', 'police_vest', 'police_blue_shirt', 'police_detective'], stunt: ['man_dark_shirt', 'man_denim_jacket', 'man_hoodie', 'man_track_jacket'], wood: ['lumberjack', 'woman_parka', 'man_down_jacket', 'man_checked_shirt'], stand: ['man_down_jacket', 'woman_wool_coat', 'man_feed_cap', 'woman_parka'], tank: ['man_down_jacket', 'woman_parka', 'man_heavy_coat', 'woman_leather_jacket', 'man_beige_sweater', 'woman_short_blond'],
};
/** Spots at which certain people belong. */
const CAST: Record<string, readonly string[]> = {
  drill_yard: ['soldier_woodland', 'soldier_olive'], sandbags: ['soldier_cap_woodland', 'soldier_desert'], flag: ['soldier_woodland'], first_aid: ['nurse', 'police_patrol'], arrest_room: ['police_vest', 'man_hoodie'], frisk_car: ['police_patrol', 'man_dark_shirt'], traffic_stop: ['police_patrol', 'woman_long_hair'], raid_door: ['police_vest', 'police_blue_shirt'], behind_bar: ['man_waistcoat'], till: ['man_waistcoat', 'man_feed_cap'],
  guard_post: ['guard_old'], junction: ['police_blue_shirt'], stove: ['woman_pink_blouse'], putting_green: ['man_sports_jacket'], blue_screen: ['woman_short_blond', 'man_beige_sweater'], bar_piano: ['man_afro'], sleeper_table: ['man_heavy_coat'], bus_stop: ['grandfather', 'woman_cardigan'], street_bench: ['grandfather', 'woman_wool_coat'],
};
/** Where a movement is shown that no spot was made for: the first of these that has what it needs. */
const HOME: Record<Move['set'], readonly string[]> = {
  music: ['band_stage', 'bar_piano', 'piano'], drama: ['arrest_room', 'desk', 'kitchen_table'], going: ['walk_test', 'avenue', 'sunny_pavement'], standing: ['interview', 'brick_wall'], talking: ['interview', 'speaker'], house: ['living_rug', 'sofa', 'bedroom_door'], kitchen: ['kitchen_block', 'kitchen_table'], work: ['vice', 'nail_table', 'crates'], cars: ['kerb_sedan', 'back_seat'], together: ['street_bench', 'living_rug', 'interview'], dance: ['dance_floor', 'dance_corner'], sport: ['gym_mat', 'court_catch'],
  fear: ['blue_screen', 'thicket'], fight: ['stunt_mat', 'ring'], police: ['drill_yard', 'cover_wall'], wild: ['campfire', 'wood_path', 'blue_screen'], crowd: ['arena', 'extras'], water: ['tank_swim', 'tank_edge', 'tank_stern'],
};
/** Where people begin a single line of code at a spot whose middle is far from what they need there: by the bench, and not at the end of the table. */
const MARKS: Record<string, readonly Mark[]> = { lunch_table: [[1.65, 2.02, -169], [0.65, 2.3, -150], [2.4, 2.9, 170]], tank_edge: [[0, -2, 0, 2.7], [1.3, -3.75, -25, 2.7]], tank_stern: [[0, 0], [1.25, 3.5, 176, 2.7]] /* on the jetty, and what the spot counts from is in the water before it */ };
const CREATURES = ['creature_ape', 'creature_tall'];

const rolesIn = (name: string): number => { const m = MOVES[name]!, code = m.code ?? (/partner/.test(m.needs ?? '') ? 'june joe' : 'joe'); return ROLES.filter((r) => new RegExp(`\\b${r}\\b`).test(code)).length || 1; };
/** Can this movement be shown at this spot at all? */
const fits = (s: Spot, name: string): boolean => { const m = MOVES[name]; return !!m && !m.none && suits(s, name, m) && !(m.set === 'crowd') && !/\b(house|creature)\b/.test(m.code ?? ''); };

/**
 * The programme of the whole lot: at every spot the situations that were written for it, and after them the movements of the catalogue that it was made for (`Spot.for`), each by its own line of code. Whatever is in the catalogue and in none of them gets a place where
 * it fits: so there is nothing our people can do that cannot be seen here (tests/backlot.test.ts).
 */
export function programmes(lot: Lot): { all: Record<string, Programme>; homeless: string[] } {
  const lists = new Map<string, Scene[]>(), shown = new Set<string>(), put = (spot: string, s: Scene): void => { lists.set(spot, [...(lists.get(spot) ?? []), s]); for (const m of s.moves.split(' ')) shown.add(m); }, homeless: string[] = [];
  for (const [spot, l] of Object.entries(SCENES)) if (lot.spots[spot]) for (const s of l) if (s.moves.split(' ').every((m) => MOVES[m])) put(spot, s);
  for (const s of Object.values(lot.spots)) for (const m of s.for) if (fits(s, m) && !lists.get(s.key)?.some((x) => x.moves.split(' ')[0] === m)) put(s.key, lineScene(m));
  for (const [name, m] of Object.entries(MOVES)) if (!shown.has(name) && !m.none) { const at = HOME[m.set].find((k) => lot.spots[k] && fits(lot.spots[k]!, name)) ?? Object.values(lot.spots).find((s) => fits(s, name))?.key; if (at) put(at, lineScene(name)); else homeless.push(name); }
  const all: Record<string, Programme> = {}, seen = new Map<string, number>();
  for (const [key, scenes] of lists) {
    const s = lot.spots[key]!, many = Math.min(4, Math.max(...scenes.map((x) => x.people ?? x.moves.split(' ').reduce((n, m) => Math.max(n, rolesIn(m)), 1)))), folk = FOLK[s.set], rng = new Random(7).fork(key), cast = [...(CAST[key] ?? [])]; for (let i = 0; i < 4; i++) { const wish = scenes.map((x) => x.cast?.[i]).find(Boolean); if (wish) { while (cast.length < i) cast.push(folk.find((id) => !cast.includes(id))!); cast[i] = wish; } } while (cast.length < many) { const free = folk.filter((id) => !cast.includes(id)).sort((a, b) => (seen.get(a) ?? 0) - (seen.get(b) ?? 0)), pick = free[Math.floor(rng.next() * Math.min(3, free.length))] ?? folk[0]!; cast.push(pick); }
    for (const id of cast) seen.set(id, (seen.get(id) ?? 0) + 1); all[key] = { cast: cast.slice(0, many), scenes, goes: /dance|rows|ring$/.test(key), marks: MARKS[key] };
  }
  void CREATURES; return { all, homeless };
}
