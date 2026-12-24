import type { Land } from './land.ts';
import { noise2 } from './noise.ts';

export type StripKind = 'airfield' | 'meadow' | 'lake_shore' | 'gravel_bar' | 'ledge' | 'snowfield';
/** A place to land. `heading` is the way to land; `y` and `rise` say how it gets graded; `clear` is the steepest thing in the way in (3 degrees = 0.052). */
export interface Site { kind: StripKind; at: [number, number]; heading: number; length: number; width: number; y: number; rise: number; clear: number; cost: number; /** False where the land had no place of this kind in reach and the nearest thing was graded. */ natural?: boolean }
type Raw = { kind: string; at: [number, number]; heading: number; length: number; width: number };

/** How hard each kind is, how long it is made. */
export const HARD: Record<string, number> = { airfield: 0, meadow: 0, lake_shore: 1, gravel_bar: 2, ledge: 3, snowfield: 4 };
const SIZE: Record<StripKind, [number, number]> = { airfield: [820, 32], meadow: [620, 26], lake_shore: [620, 26], gravel_bar: [580, 26], ledge: [430, 26], snowfield: [680, 40] };
/** Trees within this many metres of the ends of a strip are felled; sow.ts, scrub.ts and the shaders use it too. */
export const FELLED = 420;
const GLIDE = 0.0524, FINAL = 1500, TREE = 15;

/** What is round a place: how deep the nearest water reaches (metres from its shore, 0 = none near), height above the valley, ice. */
function lie(land: Land, x: number, z: number): { water: number; above: number; ice: boolean } {
  const y = land.rough(x, z); let water = 0, low = y;
  if (land.rough(x, z, 3) < 126) for (let i = 0; i < 12; i++) for (const r of [80, 160, 260, 380]) water = Math.max(water, -land.rough(x + Math.cos(i * 0.5236) * r, z + Math.sin(i * 0.5236) * r, 3));
  for (let i = 0; i < 10; i++) for (const r of [500, 1000, 1500]) low = Math.min(low, land.rough(x + Math.cos(i * 0.6283) * r, z + Math.sin(i * 0.6283) * r));
  return { water, above: y - low, ice: land.ice(x, z) > 0.6 };
}
/** How far a place is from being of a kind, in the currency of earth moved: 0 is the real thing. */
function strange(kind: StripKind, p: { water: number; above: number; ice: boolean }): number {
  const lake = p.water > 75, river = !lake && p.water > 4, ice = p.ice && kind !== 'snowfield' ? 30 : 0;
  if (kind === 'lake_shore') return ice + (lake ? 0 : river ? 14 : 24 + p.above / 20);
  if (kind === 'gravel_bar') return ice + (river ? 0 : lake ? 10 : 22 + p.above / 20);
  if (kind === 'ledge') return ice + Math.max(0, 100 - p.above) / 6;
  if (kind === 'snowfield') return p.ice ? 0 : 28 - Math.min(20, p.above / 25);
  return ice + Math.max(0, p.above - 90) / 10;
}
/** What kind of place this is: by the water, on the ice, high on a slope or in the valley. */
export function kindOf(land: Land, x: number, z: number): StripKind {
  if (land.ice(x, z) > 0.6) return 'snowfield';
  const y = land.y(x, z);
  if (land.shore(x, z) < 126) {
    let deep = 0;
    for (let i = 0; i < 12; i++) for (const r of [80, 160, 260, 380]) deep = Math.min(deep, land.shore(x + Math.cos(i * 0.5236) * r, z + Math.sin(i * 0.5236) * r));
    if (deep < -4) return deep < -75 ? 'lake_shore' : 'gravel_bar';
  }
  let low = y;
  for (let i = 0; i < 10; i++) for (const r of [500, 1000, 1500]) low = Math.min(low, land.y(x + Math.cos(i * 0.6283) * r, z + Math.sin(i * 0.6283) * r));
  return y - low > 100 ? 'ledge' : 'meadow';
}

/** What a chosen site really is. A snowfield was wished where no glacier can be reached: then what lies there instead, so that nobody is sent to look for snow on a valley floor. */
export function really(land: Land, s: Pick<Site, 'kind' | 'at' | 'natural'>): StripKind { return s.natural === false && s.kind === 'snowfield' ? kindOf(land, s.at[0], s.at[1]) : s.kind; }

/** Steepest line from the threshold to anything below the way in, as height per metre. `ex, ez` point away from the strip. */
function wayIn(land: Land, x: number, z: number, y: number, ex: number, ez: number): number {
  let most = -1;
  for (let d = 70; d <= FINAL; d += 110) for (const s of [-1, 0, 1]) {
    const o = s * (14 + d * 0.035), px = x + ex * d - ez * o, pz = z + ez * d + ex * o, tall = d > FELLED && land.trees(px, pz) > 0.1 ? TREE : 0;
    most = Math.max(most, (land.y(px, pz) + tall - y) / d);
  }
  return most;
}

/** Metres that something sticks up close behind an end, where a wheel or a wing would touch it just after leaving the ground. */
function doorstep(land: Land, x: number, z: number, y: number, ex: number, ez: number): number {
  let most = 0; for (const d of [45, 80, 120, 165, 220, 290, 380]) for (const o of [-22, 0, 22]) most = Math.max(most, land.y(x + ex * d - ez * o, z + ez * d + ex * o) - y - 1.5 - 0.04 * d); return most;
}
/** Fits a straight strip to the ground there: null where it would touch water. Costs are in "metres of earth moved", roughly. */
function fit(land: Land, x: number, z: number, heading: number, kind: StripKind): Site | null {
  const a = (heading * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a), [L, W] = SIZE[kind], n = 9, ys: number[] = [];
  for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * (L + 40), px = x + dx * t, pz = z + dz * t; if (land.shore(px, pz) < 13 || land.shore(px - dz * (W / 2 + 12), pz + dx * (W / 2 + 12)) < 9 || land.shore(px + dz * (W / 2 + 12), pz - dx * (W / 2 + 12)) < 9) return null; ys.push(land.y(px, pz)); }
  let y = 0, m = 0, q = 0, off = 0, tilt = 0;
  ys.forEach((v) => (y += v / n)); ys.forEach((v, i) => { const t = (i / (n - 1) - 0.5) * (L + 40); m += t * (v - y); q += t * t; });
  const rise = m / q, most = kind === 'ledge' || kind === 'snowfield' ? 0.1 : 0.035, used = Math.max(-most, Math.min(most, rise));
  ys.forEach((v, i) => { off = Math.max(off, Math.abs(v - y - used * (i / (n - 1) - 0.5) * (L + 40))); });
  for (const t of [-0.35, 0, 0.35]) { const px = x + dx * t * L, pz = z + dz * t * L, o = W / 2 + 28; tilt = Math.max(tilt, Math.abs(land.y(px - dz * o, pz + dx * o) - land.y(px + dz * o, pz - dx * o)) / (2 * o)); }
  return { kind, at: [Math.round(x), Math.round(z)], heading, length: L, width: W, y, rise: used, clear: 0, cost: off * 1.5 + Math.max(0, off - 7) * 5 + tilt * 44 + Math.max(0, tilt - 0.17) * 260 + land.trees(x, z) * 2 };
}
const RAD = Math.PI / 180, turned = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** Where a leg starts, and where the wind blows to (degrees), as strong as usual. */
export interface Leg { from: Site | null; wind: number }
const WIND = 4;

/** Steepest thing ahead of a point, as height per metre. */
function ahead(land: Land, x: number, z: number, y: number, dx: number, dz: number, far: number): number {
  let most = -1; for (let d = 150; d <= far; d += 200) for (const s of [-0.12, 0, 0.12]) most = Math.max(most, (land.y(x + dx * d - dz * d * s, z + dz * d + dx * d * s) + 12 - y) / d); return most;
}
/** One end of a strip: the way along it from there, where it starts, how it rises. */
const from = (s: Site, back: boolean) => { const h = back ? (s.heading + 180) % 360 : s.heading, dx = Math.sin(h * RAD), dz = -Math.cos(h * RAD), e = s.length / 2, rise = back ? -s.rise : s.rise; return { h, dx, dz, rise, x: s.at[0] - dx * e, z: s.at[1] - dz * e, y: s.y - rise * e, ex: s.at[0] + dx * e, ez: s.at[1] + dz * e, ey: s.y + rise * e }; };

/**
 * Seconds from standing on one strip to standing on the next, as the careful pilot of vehicles/flight-pilot.ts flies it. It takes
 * off and lands into the wind and away from hills, wants 90 m under it before it turns and a last straight of 1 to 2.5 km, and
 * circles for height that is missing or too much. The numbers were fitted to its flights (tests/nature.test.ts compares).
 */
export function flight(land: Land, a: Site, b: Site, wind: number): number {
  const head = (h: number) => -WIND * Math.cos((h - wind) * RAD);
  // Which way out, and which way in.
  const way = [false, true].map((q) => { const e = from(a, q); return { e, cost: Math.max(0, ahead(land, e.ex, e.ez, e.ey, e.dx, e.dz, 2600) - 0.055) * 900 - head(e.h) * 4 + e.rise * 260 + (q ? 8 : 0) }; }), out = way[0].cost <= way[1].cost ? way[0].e : way[1].e;
  let best = { cost: Infinity, e: out, final: 0, tan: 0, may: 0 };
  for (const q of [false, true]) {
    const e = from(b, q), walls = Math.max(0, ahead(land, e.ex, e.ez, e.ey, e.dx, e.dz, 1500) - 0.09), touch = Math.max(8, Math.min(60, b.length * 0.2 - 62)); let steep = 0.0594, d = 100;
    for (const final of [750, 1150, 1700, 2400]) {
      for (; d <= final + 260; d += 130) for (const w of [-60, 0, 60]) steep = Math.max(steep, (land.y(e.x - e.dx * d - e.dz * w * Math.min(1, d / 300), e.z - e.dz * d + e.dx * w * Math.min(1, d / 300)) + Math.max(0, Math.min(30, (d - 50) * 0.13)) + d * 0.004 - e.y) / (d + touch));
      const gx = e.x - e.dx * (final + 260), gz = e.z - e.dz * (final + 260), may = e.y + Math.max(steep, 0.118) * (final + 260 + touch) + 6; let rim = -1e9;
      for (let i = 0; i < 8; i++) for (const k of [350, 750]) rim = Math.max(rim, land.y(gx + Math.sin(i * 0.785) * k, gz - Math.cos(i * 0.785) * k) - (k > 500 ? 40 : 0));
      const cost = (steep - 0.0594) * 2600 + Math.max(0, Math.atan(steep) / RAD - 7.5) * 260 - head(e.h) * 14 - e.rise * 420 + walls * 160 + (final < 1200 ? 10 : 0) + final * 0.004 + Math.max(0, rim + 70 - may) * 1.4;
      if (cost < best.cost) best = { cost, e, final, tan: steep, may };
    }
  }
  const e = best.e, back = best.final + 260, p = [a.at[0] + out.dx * 1000, a.at[1] + out.dz * 1000], g = [e.x - e.dx * back, e.z - e.dz * back], dx = g[0] - p[0], dz = g[1] - p[1], d = Math.hypot(dx, dz), to = (Math.atan2(dx, -dz) / RAD + 360) % 360, r = 290;
  const t1 = d < 80 ? turned(out.h, e.h) : turned(out.h, to), t2 = d < 80 ? 0 : turned(to, e.h), over = d + r * (t1 + t2) * RAD + (d < 2 * r && t1 + t2 > 150 ? 900 : 0);
  let hill = -1e9; for (let s = 0; s <= d; s += 140) { const x = p[0] + (dx * s) / (d || 1), z = p[1] + (dz * s) / (d || 1); for (const w of [-90, 0, 90]) hill = Math.max(hill, land.y(x - (dz / (d || 1)) * w, z + (dx / (d || 1)) * w) + Math.min(95, 35 + s * 0.08) - (a.y + 95 + s * 0.07)); }
  const have = a.y + 95 + over * 0.07, low = Math.max(hill, e.y + best.tan * back - 45 - have), high = Math.max(a.y + 95, a.y + 95 + (hill > 0 ? hill + 45 : 0)) - best.may - 25;
  return 47 + (1000 + over + back + b.length / 2) / 37 + (low > 0 ? 22 + (low + 45) / 2.6 : 0) + (high > 0 ? 25 + high / 3 : 0) + (out.h === a.heading ? 0 : 25) + (e.h === b.heading ? 0 : 20);
}
/** Chooses the end to come in over: clear of hills, uphill where it is steep, into the wind and quick to reach. Adds what that costs. */
function direct(land: Land, s: Site, leg: Leg): Site {
  const a = s.heading * RAD, dx = Math.sin(a), dz = -Math.cos(a), h = s.length / 2, end = (e: number) => wayIn(land, s.at[0] + dx * h * e, s.at[1] + dz * h * e, s.y + s.rise * h * e, dx * e, dz * e), start = end(-1), far = end(1), bumps = [-1, 1].reduce((c, e) => c + doorstep(land, s.at[0] + dx * h * e, s.at[1] + dz * h * e, s.y + s.rise * h * e, dx * e, dz * e), 0) * 3.5, one: Site = { ...s, clear: start }, two: Site = { ...s, heading: (s.heading + 180) % 360, rise: -s.rise, clear: far };
  // Air sinks behind an edge: a cliff right before the threshold is for daredevils.
  const drop = (e: number) => Math.min(14, Math.max(0, s.y + s.rise * h * e - land.y(s.at[0] + dx * (h + 100) * e, s.at[1] + dz * (h + 100) * e) - 9) * 0.4);
  const price = (q: Site, go: number) => Math.max(0, q.clear - GLIDE) * 1500 + Math.max(0, go - 0.13) * 60 + Math.max(0, -q.rise - 0.006) * 900 + 7 * (1 + Math.cos((q.heading - leg.wind) * RAD)) + (leg.from ? Math.max(0, flight(land, leg.from, q, leg.wind) - 140) * 0.2 : 0), p1 = price(one, far) + bumps + drop(-1), p2 = price(two, start) + bumps + drop(1);
  return p1 <= p2 ? { ...one, cost: s.cost + p1 } : { ...two, cost: s.cost + p2 };
}
/** A surveyed place, moved and turned a little until it fits best; null where there is only water. */
export function fitted(land: Land, s: Raw, wind = 60): Site | null {
  const got: Site[] = [];
  for (let i = 0; i < 48; i++) { const r = 600 * Math.sqrt(i / 48), a = i * 2.39996, x = s.at[0] + Math.cos(a) * r, z = s.at[1] + Math.sin(a) * r; if (land.shore(x, z) < 14) continue; for (let h = 0; h < 180; h += 15) { const f = fit(land, x, z, s.heading + h, s.kind as StripKind); if (f) got.push({ ...f, heading: f.heading % 360, cost: f.cost + r / 400 }); } }
  return got.sort((a, b) => a.cost - b.cost).slice(0, 40).map((f) => direct(land, f, { from: null, wind })).sort((a, b) => a.cost - b.cost)[0] ?? null;
}
/**
 * Strips for a round of short flights: the home strip first, each next one 2.5 to 4 km (the first leg) or 3 to 6 km from the one
 * before, times `spread`, harder from leg to leg, with one end free of terrain and trees above a 3 degree glide for 1.5 km, and so that one flies on into the
 * wind (which blows towards `wind`, degrees) instead of round in circles. `flown`: a round that was tried out for this land.
 * Where the land offers nothing flat the best spot is graded.
 */
export function chooseStrips(land: Land, known: readonly Raw[], count: number, spread = 1, wind = 60, flown?: readonly Raw[]): Site[] {
  if (!count) return [];
  if (flown && flown.length >= count && Math.abs(spread - 1) < 0.05) return flown.slice(0, count).map((s) => ({ ...fit(land, s.at[0], s.at[1], s.heading, s.kind as StripKind)!, heading: s.heading }));
  const edge = land.c.size / 2 - 2700, inside = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < edge;
  const worth = (s: Site | Raw) => HARD[s.kind] * 4 + Math.hypot(...s.at) / 700 + ('cost' in s ? s.cost : 0); // easy, and with mountains all round
  const homes = known.filter((s) => (HARD[s.kind] ?? 9) <= 2 && inside(...s.at)).sort((a, b) => worth(a) - worth(b)).slice(0, 5).map((s) => fitted(land, s, wind)).filter((s): s is Site => !!s);
  const first = homes.sort((a, b) => worth(a) - worth(b))[0] ?? around(land, { from: null, wind }, [], [0, 9000], 0, inside, 1)[0];
  if (!first) return [];
  // A few rounds are kept in play, so that a good second stop with nothing behind it does not win.
  let rounds: { way: Site[]; cost: number }[] = [{ way: [first], cost: 0 }];
  for (let leg = 1; leg < count; leg++) {
    const want = 1 + ((leg - 1) * 3.2) / Math.max(1, count - 2), ring: [number, number] = leg === 1 ? [2500 * spread, 4000 * spread] : [3000 * spread, 6000 * spread];
    const more = rounds.flatMap((r) => around(land, { from: r.way[leg - 1], wind }, r.way, ring, want, inside, leg === count - 1 ? 1 : 3).map((s) => ({ way: [...r.way, s], cost: r.cost + s.cost })));
    if (!more.length) break;
    rounds = more.sort((a, b) => a.cost - b.cost).slice(0, 4);
  }
  return rounds[0].way;
}
/**
 * A round of kinds somebody asked for, in that order, with the same distances. Real places of each kind are found where the land has
 * them; home is put where the others can follow. Where there is none in reach the closest thing is graded (`natural` is false).
 */
export function wished(land: Land, kinds: readonly StripKind[], spread = 1, wind = 60): Site[] {
  if (!kinds.length) return [];
  const edge = land.c.size / 2 - 2700, inside = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < edge, ring = (leg: number): [number, number] => (leg === 1 ? [2500 * spread, 4000 * spread] : [3000 * spread, 6000 * spread]);
  // A rough map of what there is, to look ahead with.
  const rare = [...new Set(kinds.slice(1))], map = new Map<StripKind, [number, number][]>(rare.map((k) => [k, []])), steep = (x: number, z: number) => Math.hypot(land.rough(x + 110, z) - land.rough(x - 110, z), land.rough(x, z + 110) - land.rough(x, z - 110)) / 220;
  for (let i = 0; i < 1500; i++) { const x = (((i * 0.754877666 + 0.2) % 1) * 2 - 1) * edge, z = (((i * 0.569840291 + 0.6) % 1) * 2 - 1) * edge; if (land.rough(x, z, 3) < 20 || steep(x, z) > 0.2) continue; const p = lie(land, x, z); for (const k of rare) if (strange(k, p) < 1) map.get(k)!.push([x, z]); }
  /** Price of a place because of what cannot follow from there. */
  const ahead = (x: number, z: number, leg: number): number => { let c = 0; for (let k = leg + 1; k < kinds.length; k++) { const [lo] = ring(k), far = (k - leg) * ring(k)[1] * 0.85; if (!map.get(kinds[k])!.some(([a, b]) => { const d = Math.hypot(a - x, b - z); return d < far && (k > leg + 1 || d > lo); })) c += 42 / (k - leg); } return c; };
  const next = (leg: number, from: Site | null, taken: readonly Site[], best: number): Site[] => {
    const kind = kinds[leg], [lo, hi] = from ? ring(leg) : [0, land.c.size * 0.34], [cx, cz] = from?.at ?? [0, 0], apart = Math.min(2300, 2000 * spread), found: { x: number; z: number; far: number; odd: number }[] = [];
    for (let i = 0; i < (from ? 800 : 1400); i++) {
      const u = (i * 0.754877666 + 0.31) % 1, v = (i * 0.569840291 + 0.77) % 1, r = Math.sqrt(lo * lo + (hi * hi - lo * lo) * u), x = cx + Math.cos(v * 6.28319) * r, z = cz + Math.sin(v * 6.28319) * r;
      if (!inside(x, z) || land.rough(x, z, 3) < 16 || taken.some((t) => Math.hypot(t.at[0] - x, t.at[1] - z) < apart)) continue;
      const up = from ? land.rough(x, z) - from.y : 0; if (up > r * 0.085 + 20 || -up > r * 0.12 + 30) continue;
      const s = steep(x, z); if (s > (kind === 'ledge' ? 0.32 : 0.24)) continue;
      const odd = strange(kind, lie(land, x, z)); found.push({ x, z, odd, far: (odd < 1 ? odd : 45 + odd) + s * 60 + ahead(x, z, leg) + (from ? Math.abs(up) * 0.03 : Math.hypot(x, z) / 1400) });
    }
    const got: [number, Site][] = [];
    for (const p of found.sort((a, b) => a.far - b.far).slice(0, 84)) for (let h = 0; h < 180; h += 15) { const s = fit(land, p.x, p.z, h, kind); if (s) got.push([s.cost + p.far + 7 * (1 - Math.abs(Math.cos((h - wind) * RAD))), { ...s, cost: s.cost + p.far, natural: p.odd < 1 }]); }
    const good = got.sort((a, b) => a[0] - b[0]).slice(0, 80).map(([, s]) => direct(land, s, { from, wind })).sort((a, b) => a.cost - b.cost), out: Site[] = [];
    for (const s of good) { if (out.length >= best) break; if (out.every((t) => Math.hypot(t.at[0] - s.at[0], t.at[1] - s.at[1]) > 1100)) out.push(s); }
    return out;
  };
  let rounds = next(0, null, [], 6).map((s) => ({ way: [s], cost: s.cost }));
  for (let leg = 1; leg < kinds.length; leg++) { const more = rounds.flatMap((r) => next(leg, r.way[leg - 1], r.way, 3).map((s) => ({ way: [...r.way, s], cost: r.cost + s.cost }))); if (!more.length) break; rounds = more.sort((a, b) => a.cost - b.cost).slice(0, 5); }
  return rounds[0]?.way ?? [];
}
/** The best places for the next leg of a round. */
export function around(land: Land, leg: Leg, taken: readonly Site[], ring: [number, number], want: number, inside: (x: number, z: number) => boolean, best: number): Site[] {
  const from = leg.from, [cx, cz] = from?.at ?? [0, 0], got: Site[] = [], rank: number[] = [], apart = Math.min(2300, ring[0] * 0.8);
  for (let i = 0; i < 520; i++) {
    const u = (i * 0.754877666 + 0.31) % 1, v = (i * 0.569840291 + 0.77) % 1, r = Math.sqrt(ring[0] ** 2 + (ring[1] ** 2 - ring[0] ** 2) * u), x = cx + Math.cos(v * 6.28319) * r, z = cz + Math.sin(v * 6.28319) * r;
    if (!inside(x, z) || land.shore(x, z) < 20 || taken.some((t) => Math.hypot(t.at[0] - x, t.at[1] - z) < apart)) continue;
    const y = land.y(x, z), up = from ? y - from.y : 0;
    if (up > r * 0.075 + 20 || -up > r * 0.11 + 30) continue;
    // Quick look at how steep it is before measuring in twelve directions.
    const e = 110, steep = Math.hypot(land.y(x + e, z) - land.y(x - e, z), land.y(x, z + e) - land.y(x, z - e)) / (2 * e);
    if (steep > 0.3) continue;
    const kind = kindOf(land, x, z), base = Math.abs(HARD[kind] - want) * 5 + taken.filter((t) => t.kind === kind).length * 7 + 1.5 * noise2(x / 900, z / 900);
    // Across the wind and across the way there cost something already here, or the good ones would not be among those looked at closely.
    const far = from ? (Math.atan2(x - cx, -(z - cz)) / RAD + 360) % 360 : 0;
    for (let h = 0; h < 180; h += 15) { const s = fit(land, x, z, h, kind); if (s) got.push({ ...s, cost: s.cost + base }), rank.push(s.cost + base + 7 * (1 - Math.abs(Math.cos((h - leg.wind) * RAD))) + (from ? 9 * (1 - Math.abs(Math.cos((h - far) * RAD))) + 8 * (1 + Math.cos((far - leg.wind) * RAD)) + Math.abs(up) * 0.03 : 0)); }
  }
  const found = got.map((s, i) => [rank[i], s] as const).sort((a, b) => a[0] - b[0]).slice(0, 180).map(([, s]) => direct(land, s, leg)).sort((a, b) => a.cost - b.cost), out: Site[] = [];
  for (const s of found) { if (out.length >= best) break; if (out.every((t) => Math.hypot(t.at[0] - s.at[0], t.at[1] - s.at[1]) > 900)) out.push(s); }
  return out;
}
/** Many good places to land all over the land, best first: for tests and for choosing rounds by hand. */
export function places(land: Land, wind = 60, count = 300): Site[] {
  const edge = land.c.size / 2 - 2700, out: Site[] = [];
  for (let i = 0; i < 9000 && out.length < count * 3; i++) { const x = (((i * 0.754877666) % 1) * 2 - 1) * edge, z = (((i * 0.569840291) % 1) * 2 - 1) * edge; if (land.shore(x, z) < 20 || Math.hypot(land.y(x + 110, z) - land.y(x - 110, z), land.y(x, z + 110) - land.y(x, z - 110)) > 60) continue; let best: Site | null = null; for (let h = 0; h < 180; h += 15) { const s = fit(land, x, z, h, kindOf(land, x, z)); if (s && (!best || s.cost < best.cost)) best = s; } if (best && best.cost < 16) out.push(direct(land, best, { from: null, wind })); }
  return out.filter((s) => s.clear < GLIDE).sort((a, b) => a.cost - b.cost).slice(0, count);
}
