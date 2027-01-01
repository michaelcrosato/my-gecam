import type { Room } from './furnish.ts';
import type { RoomType } from './plan.ts';
import { cellOf } from './look.ts';
import type { Spot } from './space.ts';
import type { Things } from './things.ts';

type Fn = () => void;
const SOFAS = { good: ['sofa_skirted_cream', 'sofa_brown', 'loveseat_skirted_grey', 'sofa_skirted_cream'], worn: ['sofa_green_old', 'sofa_beige_worn', 'sofa_skirted_cream', 'loveseat_skirted_grey'] };
/** Plain seats that get a fabric of their time. */
const PLAIN: Record<string, { good: string[]; worn: string[] }> = { sofa_skirted_cream: { good: ['fabric_roses', 'fabric_flowers_blue', 'fabric_stripes_wine', 'fabric_shells_peach'], worn: ['fabric_plaid_brown', 'fabric_floral_dark', 'fabric_corduroy_mustard'] }, loveseat_skirted_grey: { good: ['fabric_tartan_green', 'fabric_flowers_blue'], worn: ['fabric_plaid_brown', 'fabric_velvet_brown'] }, wingback_beige: { good: ['fabric_floral_dark', 'fabric_stripes_wine', ''], worn: ['fabric_velvet_brown', 'fabric_corduroy_mustard'] } };
/** Puts a fabric on the seat that was placed last. */
function dress(m: Room, id: string): void { const list = PLAIN[id]?.[m.age > 0.5 ? 'worn' : 'good']; if (list) m.cover(m.props[m.props.length - 1], m.r.pick(list)); else m.r.next(); } // one chance either way, so that what follows stays the same
const CHAIRS = { good: ['wingback_beige', 'recliner_leather', 'armchair_pattern_70s', 'wingback_beige', 'armchair_green'], worn: ['recliner_leather', 'armchair_pattern_70s', 'armchair_green', 'wingback_beige', 'rocking_chair_old'] };
const CURTAINS = { living: ['fabric_velvet_brown', 'fabric_roses', 'fabric_stripes_wine', 'fabric_flowers_blue'], bedroom: ['fabric_roses', 'fabric_flowers_blue', 'fabric_shells_peach', 'fabric_stripes_wine'], kitchen: ['fabric_plaid_red', 'fabric_flowers_blue', 'fabric_stripes_wine'], child: ['fabric_diamonds_navy', 'fabric_flowers_blue'] };
const COVERS = ['cover_roses', 'cover_stripes', 'fabric_tartan_green', 'fabric_flowers_blue'];

/** What lies on a low table in front of a television. */
function lounge(m: Room, t: Things): Fn[] {
  const r = m.r, all: Fn[] = [() => t.pile('magazines', r.int(1, 5)), () => t.remote(), () => t.mug(), () => t.bowl('#c9b68e', r.pick(['#a8261a', '#c58a1c'])), () => t.pile('mail', 3), () => t.mug(), () => t.can(r.int(10, 13), 0.033, 0.12), () => t.pile('videos', r.int(1, 3)), () => t.tissue(), () => t.book()];
  if (m.age > 0.5) all.push(() => t.ashtray(), () => t.bottle('beer'), () => t.can(10, 0.033, 0.12), () => t.can(11, 0.033, 0.12), () => t.plate(true), () => t.bottle('whiskey'), () => t.glass(), () => t.pile('newspapers', 3)); else if (m.chance(0.35)) all.push(() => t.ashtray());
  return r.shuffle(all).slice(0, Math.round(2 + m.clutter * (m.age > 0.5 ? 10 : 6)));
}
function dirtyTable(m: Room, t: Things): Fn[] {
  const r = m.r, all: Fn[] = [() => t.plate(), () => t.plate(), () => t.mug(), () => t.mug(), () => t.glass(), () => t.packet(r.int(0, 3)), () => t.bottle('milk'), () => t.can(r.int(8, 9), 0.032, 0.17), () => t.pile('newspapers', 1), () => t.pile('mail', 4), () => t.fruit(), () => t.bowl('#e2dccb')];
  if (m.age > 0.5) all.push(() => t.ashtray(), () => t.bottle('beer'), () => t.bottle('beer'), () => t.can(10, 0.033, 0.12), () => t.packet(5));
  return r.shuffle(all).slice(0, Math.round(1 + m.clutter * (m.age > 0.5 ? 11 : 6)));
}

/** Shelf unit filled with what people keep. */
function shelves(m: Room, s: Spot, w: number, h: number, kinds: readonly ('books' | 'videos' | 'records' | 'ornaments' | 'boxes' | 'goods')[], wood = m.dark): void {
  m.at(s, () => {
    const t = m.t, ys = t.shelf(w, h, s.d, Math.round(h / 0.33), t.wood(wood));
    ys.slice(0, -1).forEach((y, i) => { const k = kinds[i % kinds.length], fill = m.r.range(0.45, 0.95); t.b.at(0, y, 0.0, 0, () => { if (k === 'books' || k === 'videos' || k === 'records') t.b.at(-(w - 0.06) * (1 - fill) / 2, 0, -0.01, 0, () => t.row((w - 0.06) * fill, k)); else for (let x = -w / 2 + 0.12; x < w / 2 - 0.08; x += m.r.range(0.14, 0.24)) t.b.at(x, 0, 0, m.r.bell(20), k === 'goods' ? m.r.pick([() => t.packet(), () => t.can(), () => t.bottle()]) : k === 'boxes' ? () => t.dye(m.r.pick(['#8a6d48', '#77603f', '#a08a64']), (q) => t.b.block(q, 0, 0, 0, m.r.range(0.12, 0.2), m.r.range(0.1, 0.24), 0.2), true) : m.r.pick([() => t.photo(), () => t.candle(), () => t.mug(), () => t.bowl(), () => t.photo(), () => t.bottle('wine')])); }); });
    t.b.at(0, ys[ys.length - 1], 0, 0, () => { for (let x = -w / 2 + 0.14; x < w / 2 - 0.1; x += m.r.range(0.2, 0.4)) t.b.at(x, 0, 0, m.r.bell(15), m.r.pick([() => t.photo(), () => t.pile('magazines', 3), () => t.bowl(), () => t.photo(undefined, 0.16)])); });
  });
}
const cloth = (m: Room, ids: readonly string[]) => m.pick(m.age > 0.6 ? [...ids, 'cover_grubby'] : ids);

function living(m: Room): void {
  const { r, t, space } = m, worn = m.age > 0.5;
  // The television comes first; everything looks at it.
  const cab = !worn && m.has('tv_cabinet_cherry') && m.chance(0.7), tv = cab ? m.wall('tv_cabinet_cherry', { want: 'corner', front: 1.2 }) : m.made(1.0, 0.45, 0.5, { want: 'corner', front: 1.2 }, () => { const w = t.wood(m.dark); t.b.box(w, -0.5, 0.42, -0.22, 0.5, 0.45, 0.22, undefined, 'x'); t.b.box(w, -0.5, 0.1, -0.22, 0.5, 0.13, 0.22, undefined, 'x'); for (const x of [-0.48, 0.48]) t.b.box(w, x - 0.015, 0, -0.22, x + 0.015, 0.42, 0.22, undefined, 'y'); t.b.at(-0.2, 0.13, 0.02, 0, () => t.pile('videos', 5)); t.b.at(0.2, 0.13, 0.02, 0, () => t.row(0.4, 'videos')); });
  if (tv) {
    const h = cab ? m.top('tv_cabinet_cherry') : 0.45;
    m.television(tv, h, 0, 0.02, m.night ? m.chance(worn ? 0.9 : 0.75) && m.state !== 'christmas' : m.chance(0.2));
    if (m.has('vcr') && cab) m.put('vcr', tv, 0.3, 0, 0.02);
    m.on(tv, h, 0.42, 0.02, 0, () => t.photo()); if (!worn) m.on(tv, h, -0.42, 0.02, 8, () => t.pile('videos', 4));
  }
  const sofaId = m.pick(worn ? SOFAS.worn : SOFAS.good);
  let sofa: Spot | null = null;
  if (sofaId) {
    const [w, h, d] = m.size(sofaId);
    if (tv) { // in the room, looking at the screen, when the wall opposite is too far away
      for (const dist of [2.6, 2.9, 2.3, 3.2]) { if (sofa) break; const p = m.from(tv, r.bell(0.15), dist), s: Spot = { x: p.x, z: p.z, facing: (tv.facing + 180) % 360, w: w + 0.05, d, h, edge: null, s: 0 }; if (r.chance(0.55) && space.claim(s)) { sofa = s; m.add(sofaId, s.x, s.z, s.facing + r.bell(1.5)); } }
    }
    sofa ??= m.wall(sofaId, { across: tv, want: 'middle', gap: 0.05 });
    if (sofa) { dress(m, sofaId); m.sat(sofaId, sofa); m.behind.push({ kind: 'behind the sofa', ...m.from(sofa, 0, -sofa.d / 2 - 0.36), facing: sofa.facing }); }
  }
  if (sofa) {
    const a = m.from(sofa, r.bell(0.1), sofa.d / 2 + 0.62), id = m.pick(['coffee_table_wood', 'coffee_table_oak_round', 'coffee_table_wood']);
    if (m.chance(0.75)) m.rug(a.x, a.z, sofa.facing + r.bell(3), 0.95, !worn && r.chance(0.4));
    if (id) { const [w, h, d] = m.size(id), s: Spot = { x: a.x, z: a.z, facing: sofa.facing, w, d, h, edge: null, s: 0 }; if (space.claim(s)) { m.add(id, s.x, s.z, s.facing + r.bell(4)); m.strew(s, m.top(id), w * 0.76, d * 0.62, lounge(m, t)); } }
    m.on(sofa, m.top(sofaId!, 0.5, 0.05), 0.5, 0.12, r.bell(20), () => { if (m.clutter > 0.5) t.pile('newspapers', 1); });
    if (m.has('pillows') && m.chance(0.4)) m.put('pillows', sofa, m.top(sofaId!, -0.55, 0) + 0.02, -0.55, -0.02, r.bell(10));
    const end = m.has('end_table_wood_metal') ? 'end_table_wood_metal' : null, side = r.chance(0.5) ? 1 : -1;
    for (const k of [side, -side]) { const p = m.from(sofa, k * (sofa.w / 2 + 0.34), -0.12), s: Spot = { x: p.x, z: p.z, facing: sofa.facing, w: 0.56, d: 0.5, h: 0.6, edge: sofa.edge, s: sofa.s + k }; if (end && space.claim(s)) { m.add(end, s.x, s.z, s.facing); m.tall.push(s); const h = m.top(end); const lamp = m.pick(['table_lamp_turned', 'table_lamp_fringed', '']); if (lamp) m.put(lamp, s, h, 0, -0.03, 0, { lit: m.lit }); else m.smallLamp(s, h, 0, -0.03); m.on(s, h, 0.2, 0.14, 10, () => (r.chance(0.5) ? t.mug() : t.photo())); const ph = m.pick(['phone_rotary_blue', 'phone_black', 'phone_cordless']); if (ph && m.chance(0.4)) m.put(ph, s, h, -0.17, 0.12, r.bell(15)); break; } }
  }
  const focus = tv ?? sofa;
  for (let i = 0; i < (space.area > 18 ? 2 : 1); i++) {
    const id = m.pick(worn ? CHAIRS.worn : CHAIRS.good);
    if (!id || !focus) continue;
    const [w, h, d] = m.size(id), s = space.wall(w, d + 0.1, h, { near: sofa ? m.from(sofa, 0, 1.2) : undefined, want: 'corner', gap: 0.08 }) ?? space.floor(w, d, h, { near: m.from(focus, 0, 1.8), within: 1.6 });
    if (s) { const look = (Math.atan2(focus.x - s.x, -(focus.z - s.z)) * 180) / Math.PI, turn = ((look - s.facing + 540) % 360) - 180; const way = s.edge ? s.facing + Math.max(-28, Math.min(28, turn * 0.5)) : look; m.add(id, s.x, s.z, way); dress(m, id); m.sat(id, { x: s.x, z: s.z, facing: way }); if (s.edge) m.tall.push(s); }
  }
  if (m.state === 'christmas') tree(m); else if (m.chance(0.5) && m.has('piano_upright') && space.area > 20) { const p = m.wall('piano_upright', { front: 0.5 }); if (p) { const h = m.top('piano_upright'); m.strew(p, h, 1.1, 0.12, [() => t.photo(), () => t.photo(), () => t.candle(), () => t.bowl()], { size: 0.2 }); } }
  const bw = r.pick([0.8, 1.0, 1.2]), book = m.made(bw, 0.27, 1.85, { want: 'corner', front: 0.4 }, () => {});
  if (book) shelves(m, book, bw, 1.85, worn ? ['videos', 'books', 'ornaments', 'records'] : ['records', 'books', 'books', 'ornaments', 'books']);
  if (m.has('record_player') && m.chance(0.6)) { const s = m.made(0.95, 0.42, 0.62, { front: 0.4 }, () => { const w = t.wood('walnut'), ys = t.shelf(0.95, 0.6, 0.4, 1, w); t.b.at(-0.12, ys[0], 0, 0, () => t.row(0.62, 'records')); }); if (s) { m.put('record_player', s, 0.6, -0.22, 0); m.put('hifi_amplifier', s, 0.6, 0.24, 0); } }
  if (m.chance(0.8)) { const s = space.wall(0.5, 0.5, 1.4, { want: 'corner', gap: 0 }); if (s) { m.block({ ...s, w: 0.2, d: 0.2 }, 'metal', 1.3); m.smallLamp(s, 0, 0, 0, true); m.tall.push(s); } }
  const plant = m.pick(['plant_big_leaf', 'plant_potted', 'plant_snake']);
  if (plant && !worn) m.wall(plant, { want: 'window', gap: 0.05, cover: true });
  if (m.has('grandfather_clock') && m.chance(0.2)) m.wall('grandfather_clock', { want: 'corner' });
  if (!m.lamps.length) { const s = space.wall(0.4, 0.4, 1.6, { want: 'corner' }); if (s) m.smallLamp(s, 0, 0, 0, true); else m.ceilingLamp('dish'); } // no living room without a lamp
  m.curtains(cloth(m, CURTAINS.living), { net: m.chance(worn ? 0.2 : 0.65), long: true, shut: m.night ? r.range(0.4, 0.95) : r.range(0.25, 0.4) });
  if (m.has('wall_clock') && m.chance(0.4)) { const p = space.bare(0.34, 1.6, 2, m.tall); if (p) m.hangModel('wall_clock', p.edge, p.s, 1.85); }
  if (!worn || m.chance(0.4)) flats(m, 'flat_family_photos', FAMILY, [0.3, 0.46], r.int(1, 4), 1.62);
  m.pictures(worn ? 3 : 4, ['paintings', 'photos', 'photos', 'paintings']);
  if (space.area > 9 && m.chance(0.55) && m.has('ceiling_fan') && !worn) { const x = (space.x0 + space.x1) / 2, z = (space.z0 + space.z1) / 2; m.add('ceiling_fan', x, z, r.range(0, 360), { y: m.height, solid: false }); m.light(x, m.height - 0.42, z, { kind: 'bulb', lm: 900, kelvin: 2700, radius: 0.05 }, false); } else m.ceilingLamp(worn ? 'bulb' : r.pick(['dish', 'shade']), { on: (worn || m.chance(0.25)) && m.lit });
}

function tree(m: Room): void {
  const { r, t, space } = m, s = space.wall(1.35, 1.35, 1.2, { want: 'window', cover: true, gap: 0.02 }) ?? space.floor(1.3, 1.3, 1.9);
  if (!s) return;
  m.block({ ...s, w: 0.8, d: 0.8 }, 'leaves', 1.8);
  m.at(s, () => { const spots = t.christmasTree(Math.min(2.05, m.height - 0.32)), glow: Record<string, any> = {}; r.shuffle(spots).slice(0, 46).forEach((p, i) => { const c = ['#ff2a18', '#ffb020', '#2a6aff', '#28d040', '#ff40a0'][i % 5]; if (!glow[c]) { glow[c] = m.look.paint(c, { rough: 0.4, glow: 5200, surface: { lamp: true, noShadow: true }, own: `${m.mains.id} tree` }); m.mains.glow(glow[c], 5200); } t.b.lathe(glow[c], p[0], p[1], p[2], [[0, 0], [0.008, 0.006], [0.0065, 0.02], [0, 0.026]], 6); }); });
  for (const [y, c, lm] of [[0.7, '#ff6a30', 34], [1.15, '#ffb040', 30], [1.6, '#ff8040', 16]] as const) { const a = r.range(0, 6.28); m.light(s.x + Math.cos(a) * 0.5, y, s.z + Math.sin(a) * 0.5, { kind: 'bulb', lm, color: c, radius: 0.05, bare: true }, true); }
  for (let i = 0; i < 9; i++) { const a = r.range(0, 6.28), d = r.range(0.42, 0.95), p = { x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d, facing: r.range(0, 360) }; if (space.at(p.x, p.z) !== 1) m.at(p, () => t.gift()); }
  const toy = m.pick(['teddy_bear', 'toy_train', 'rocking_horse', 'toy_moose']); if (toy) { const q = m.from(s, r.bell(0.3), 0.9); m.add(toy, q.x, q.z, s.facing + r.bell(25), { solid: false }); }
  garlands(m, ['#1f5a2a', '#a81e22', '#1f5a2a', '#c9a23a'], 0.3);
}
/** Cut from a library photograph, hung as it is: posters, framed family pictures. */
function flats(m: Room, id: string, parts: readonly (readonly [number, number, number, number])[], widths: readonly [number, number], n: number, y = 1.6): void { if (!m.has(id)) return; const mat = m.look.print(id, { rough: 0.55 }), size = (m.look.assets.source.items[id].data?.size ?? [1, 1]) as [number, number], list = m.r.shuffle([...parts]).slice(0, n); for (const q of list) { const w = m.r.range(widths[0], widths[1]), h = (w * (q[3] - q[1]) * size[1]) / ((q[2] - q[0]) * size[0]), at = y + m.r.range(-0.12, 0.12), p = m.space.wished(w, at - h / 2, at + h / 2, m.tall); if (!p) return; const it = m.b.noted(() => m.hang(p.edge, p.s, () => m.t.b.with(tz(0, at - h / 2, 0), () => { m.t.b.card(mat, 0, 0, id === 'flat_posters' ? 0.004 : 0.016, w, h, [...q]); if (id !== 'flat_posters') m.t.b.box(m.t.wood('dark'), -w / 2, 0, 0, w / 2, h, 0.0155, 'xXyY'); }))); if (p.none) m.b.erase(it); } }
const POSTERS = [0, 1, 2, 3, 4, 5].map((i) => { const c = cellOf(i, 3, 2, 0.012); return c; }), FAMILY = [[0.036, 0.022, 0.407, 0.648], [0.437, 0.1, 0.7, 0.583], [0.712, 0.093, 0.98, 0.585], [0.057, 0.68, 0.398, 0.985], [0.423, 0.688, 0.655, 0.95], [0.678, 0.66, 0.953, 0.972]] as const;
/** Paper garlands from wall to wall under the ceiling. */
function garlands(m: Room, colours: readonly string[] | undefined, drop: number): void { const s = m.space, y = m.height - 0.07; m.at({ x: 0, z: 0, facing: 180 }, () => { m.t.garland([s.x0 + 0.1, y, s.z0 + 0.1], [s.x1 - 0.1, y, s.z1 - 0.1], drop, colours); m.t.garland([s.x1 - 0.1, y, s.z0 + 0.1], [s.x0 + 0.1, y, s.z1 - 0.1], drop, colours); }); }

function kitchen(m: Room): void {
  const { r, t, space } = m, worn = m.age > 0.5;
  // The longest stretch of wall without a door carries the units, the one with a window if it is long enough.
  const runs = space.edges.flatMap((e) => { const cut = [...e.doors].sort((a, b) => a[0] - b[0]), out: { e: typeof e; a: number; b: number }[] = []; let x = e.a + 0.02; for (const [a, b] of [...cut, [e.b - 0.02, e.b] as [number, number]]) { if (a - 0.12 - x > 1.4 || (a === e.b - 0.02 && a - x > 1.4)) out.push({ e, a: x, b: a === e.b - 0.02 ? a : a - 0.12 }); x = b + 0.12; } return out; }).map((q) => ({ ...q, win: q.e.windows.find((w) => w.a > q.a + 0.2 && w.b < q.b - 0.2 && w.sill > 0.85) })).sort((a, b) => b.b - b.a + (b.win ? 1.2 : 0) - (a.b - a.a) - (a.win ? 1.2 : 0));
  const units: { kind: 'base' | 'sink' | 'gap' | 'drawers'; w: number; wall?: boolean }[] = [], run = runs[0];
  let stove = false, fridge = false;
  if (run) {
    const L = Math.min(run.b - run.a, 4.6), sinkAt = run.win ? (run.win.a + run.win.b) / 2 - run.a : L * 0.42, over = (a: number, b: number) => !run.e.windows.some((w) => w.a - run.a < b + 0.05 && w.b - run.a > a - 0.05), flip = !((run.e.axis === 'x') === (run.e.sign > 0));
    let x = 0;
    const push = (kind: 'base' | 'sink' | 'gap' | 'drawers', w: number) => { units.push({ kind, w, wall: over(x, x + w) && kind !== 'sink' ? true : over(x, x + w) }); x += w; };
    fridge = L > 2.9; stove = L > 2.0;
    if (fridge) push('gap', 0.86);
    const sinkW = 0.8, before = Math.max(0.3, sinkAt - sinkW / 2 - x);
    if (before > 0.9) { push('drawers', 0.42); push('base', before - 0.42); } else if (before > 0.29) push('base', before);
    push('sink', sinkW);
    const rest = L - x;
    if (stove && rest > 1.05) { const a = Math.min(0.6, rest - 0.72 > 0.9 ? 0.45 : Math.max(0, rest - 0.74)); if (a > 0.28) push('base', a); push('gap', 0.74); if (L - x > 0.28) push('base', L - x); } else { stove = false; if (rest > 0.28) push('base', rest); }
    const W = units.reduce((s, u) => s + u.w, 0), mid = run.a + W / 2, order = flip ? [...units].reverse() : units;
    const off = run.e.plane + run.e.sign * 0.3, s: Spot = { x: run.e.axis === 'x' ? mid : off, z: run.e.axis === 'x' ? off : mid, facing: run.e.axis === 'x' ? (run.e.sign > 0 ? 180 : 0) : run.e.sign > 0 ? 90 : 270, w: W, d: 0.6, h: 0.9, edge: run.e, s: mid };
    if (space.claim(s)) {
      let k!: ReturnType<Things['kitchen']>;
      m.at(s, () => { k = t.kitchen(order, { wood: r.pick(['walnut', 'cherry', 'dark', 'oak', null, null] as const), color: r.pick(['#d9d2bd', '#c9c7a0', '#b7c2b0', '#d8d5cc']), top: r.pick(['#b9a98a', '#8a5a3a', '#c4c0b4', '#a7ad94']) }); });
      m.tall.push({ ...s, h: 2.2 });
      let x0 = -W / 2;
      for (const u of order) { // the solid shape, without the gaps
        const c = m.from(s, x0 + u.w / 2, 0);
        if (u.kind !== 'gap') m.block({ ...s, x: c.x, z: c.z, w: u.w, d: 0.58, h: 0.87 });
        if (u.wall) { const q = m.from(s, x0 + u.w / 2, -0.13); const a = s.facing % 180 === 0; m.solids.box('wood', q.x - (a ? u.w : 0.32) / 2, m.y + 1.42, q.z - (a ? 0.32 : u.w) / 2, q.x + (a ? u.w : 0.32) / 2, m.y + 2.12, q.z + (a ? 0.32 : u.w) / 2); }
        x0 += u.w;
      }
      const cooker = m.pick(worn ? ['range_old_white', 'electric_stove', 'gas_stove_white'] : ['electric_stove', 'gas_stove_white', 'range_old_white']), cold = m.pick(worn ? ['fridge_retro', 'fridge_white', 'fridge_80s'] : ['fridge_white', 'fridge_80s']);
      const gaps = [...k.gaps], fg = fridge ? (flip ? gaps.pop() : gaps.shift()) : undefined, sg = stove ? gaps[0] : undefined;
      const stand = (id: string | null, at: number, d0 = 0) => { if (!id) return; const q = m.from(s, at, -0.29 + m.size(id)[2] / 2 + 0.03 + d0); m.add(id, q.x, q.z, s.facing); };
      if (fg !== undefined) { stand(cold, fg); magnets(m, s, fg, cold); } if (sg !== undefined) { stand(cooker, sg); const pot = m.pick(['pot_enamel', 'pot_steel', 'saucepan', 'kettle_red', 'kettle_old', 'frying_pan']); if (pot && cooker) { m.put(pot, s, m.top(cooker, 0.12, -0.05), sg + 0.13, -0.08, r.range(0, 360)); const p2 = m.pick(['kettle_red', 'kettle_old', 'frying_pan']); if (p2 && p2 !== pot) m.put(p2, s, m.top(cooker, -0.12, 0.08), sg - 0.13, 0.08, r.range(0, 360)); } if (m.chance(0.7)) { const q = m.from(s, sg, -0.05); m.light(q.x, 1.62, q.z, { kind: 'tube', lm: 260, kelvin: 3000, size: 0.4, bare: true }, m.chance(0.5) && m.lit).lamp.rotation.y = s.facing % 180 === 0 ? 0 : Math.PI / 2; } }
      if (!fridge) { fridge = true; const f = m.wall(cold, { want: 'corner', front: 0.5 }); if (f) magnets(m, f, 0, cold, true); }
      // The worktop.
      const things: [Fn | string, number][] = r.shuffle([['toaster', 0.32], ['coffee_maker', 0.26], ['knife_block', 0.18], ['bread', 0.3], ['microwave', 0.52], [() => t.roll(), 0.16], [() => t.packet(0), 0.22], [() => t.packet(6), 0.2], [() => t.bottle('soap'), 0.1], [() => t.plates(), 0.28], [() => t.mug(), 0.13], [() => t.fruit(), 0.27], [() => { t.can(0); t.b.at(0.09, 0, 0.02, 0, () => t.can(4)); t.b.at(0.04, 0, 0.1, 0, () => t.can(6, 0.045, 0.13)); }, 0.24], [() => { for (let i = 0; i < 3; i++) t.b.at(i * 0.13, 0, 0, 0, () => t.dye('#d9d2bb', (q) => t.b.lathe(q, 0, 0, 0, [[0.05, 0], [0.055, 0.02], [0.055, 0.13 + 0.03 * i], [0.045, 0.16 + 0.03 * i], [0, 0.175 + 0.03 * i]], 14))); }, 0.42], [() => t.bottle('wine'), 0.1], [() => t.packet(9, 0.2, 0.3), 0.23]] as [Fn | string, number][]);
      for (const [a, b] of k.free) { let x = a + 0.05; while (things.length && x < b - 0.1) { const [q, w] = things[0]; if (x + w > b) { things.shift(); continue; } things.shift(); if (typeof q === 'string') m.put(m.has(q) ? q : null, s, k.height, x + w / 2, -0.1 + r.bell(0.03), r.bell(6)); else m.on(s, k.height, x + w / 2 - 0.04, -0.12 + r.bell(0.05), r.bell(14), q); x += w + (1 - m.clutter) * r.range(0.05, 0.6); } if (worn || m.clutter > 0.6) m.strew(s, k.height, Math.max(0.1, b - a - 0.2), 0.12, r.shuffle([() => t.plate(true), () => t.mug(), () => t.glass(), () => t.bottle('beer'), () => t.can(0)]).slice(0, worn ? 4 : 2), { cx: (a + b) / 2, cz: 0.16, size: 0.2 }); }
      if (m.clutter > 0.5) { m.on(s, 0.72, k.sink - 0.08, -0.02, 20, () => t.plates(worn ? 7 : 3)); m.on(s, 0.72, k.sink + 0.12, 0.06, 0, () => t.mug()); } else m.put('plates_rack', s, k.height, k.sink + 0.45, -0.06);
      m.on(s, k.height, k.sink + 0.2, -0.24, 0, () => t.bottle('soap'));
    }
  }
  table(m, worn ? 'worn' : r.pick(['round', 'formica', 'wood']), dirtyTable(m, t));
  const bin = m.pick(['bin_pedal']); if (bin) m.wall(bin, { want: 'corner' });
  if (worn && m.has('trash_bag')) m.wall('trash_bag', { want: 'corner' });
  const cal = space.bare(0.3, 1.3, 1.75, m.tall); if (cal) m.hang(cal.edge, cal.s, () => t.picture('papers', m.g.sky?.time?.startsWith('1990-10') ? 8 : 9, 0.26, 0.35, 1.52, 'none')); // the calendar is of October 1990; in any other month the pizza man's list hangs there
  const clock = space.bare(0.34, 1.75, 2.1, m.tall); if (clock) m.hangModel('wall_clock', clock.edge, clock.s, 1.92);
  m.pictures(2, ['drawings', 'photos', 'paintings']);
  if (m.chance(0.7)) m.curtains(cloth(m, CURTAINS.kitchen), { long: false, shut: 0.35 }); else m.blinds({ drop: 0.45 });
  m.ceilingLamp(worn ? r.pick(['tube', 'bulb']) : r.pick(['globe', 'tube', 'dish']), { turn: space.x1 - space.x0 > space.z1 - space.z0 ? 0 : 90 });
  if (m.state === 'birthday') { const s = m.tall.find((q) => q.h > 0.6 && q.h < 1); void s; }
}
/** Drawings, notes and bills under magnets on a fridge. */
function magnets(m: Room, s: Spot, x: number, id: string | null, own = false): void { if (!id || m.opens) return; /* they would hang in the air as soon as its door opens */ const [w, h, d] = m.size(id), z = own ? d / 2 : -0.29 + d + 0.03; for (let i = 0; i < 3 + m.clutter * 4; i++) m.on(s, 0, x + m.r.range(-w * 0.32, w * 0.32), z + 0.004, 0, () => { const k = m.r.pick([4, 5, 6, 7, 3, 9, 2]), a = m.r.range(0.1, 0.17), y = m.r.range(h * 0.45, h * 0.85); m.t.b.card(m.t.sheet, 0, y, 0.001 * i, a, a * 1.3, paper(k)); m.t.dye(m.r.pick(['#b02a22', '#2a5ab0', '#d8b030']), (q) => m.t.b.box(q, -0.01, y + a * 1.25, 0.001 * i, 0.01, y + a * 1.25 + 0.02, 0.008 + 0.001 * i, 'xXyYZ')); }); }
const paper = (i: number) => { const c = cellOf(i, 4, 3, 0.03); return [c[0] / 3, 0.5 + c[1] / 2, c[2] / 3, 0.5 + c[3] / 2] as [number, number, number, number]; };

/** A table with chairs round it. */
function table(m: Room, kind: string, things: Fn[], o: { w?: number; d?: number; chairs?: number; cloth?: string | null } = {}): Spot | null {
  const { r, t, space } = m, lib = kind === 'round' && m.has('dining_table_round') ? 'dining_table_round' : kind === 'trestle' && m.has('dining_table_trestle') ? 'dining_table_trestle' : null;
  const w = o.w ?? (lib ? m.size(lib)[0] : r.range(0.95, 1.2)), d = o.d ?? (lib ? m.size(lib)[2] : r.range(0.7, 0.8)), chair = m.pick(m.age > 0.5 ? ['chair_painted', 'folding_chair_orange', 'chair_school', 'chair_broken'] : ['dining_chair_cross', 'chair_painted', 'folding_chair_orange']);
  let s: Spot | null = null;
  for (let i = 0; i < 60 && !s; i++) { const q: Spot = { x: r.range(space.x0 + 0.8, space.x1 - 0.8), z: r.range(space.z0 + 0.8, space.z1 - 0.8), facing: r.chance(0.5) ? 180 : 90, w: w + (i < 40 ? 0.5 : 0.1), d: d + (i < 40 ? 0.9 : 0.1), h: 0.76, edge: null, s: 0 }; if (space.claim(q)) s = q; }
  s ??= space.wall(w, d, 0.76, { want: 'window' });
  if (!s) return null;
  const real: Spot = { ...s, w, d }, top = lib ? m.top(lib) : kind === 'formica' ? 0.753 : 0.76;
  if (lib) m.add(lib, s.x, s.z, s.facing + r.bell(2)); else { m.at(s, () => (kind === 'formica' ? t.formica(w, d, r.pick(['#b9473c', '#c9b04a', '#7f9a8c', '#c8c4b8'])) : t.table(w, d, 0.76, t.wood(m.dark), 0.055, o.cloth && m.has(o.cloth) ? m.look.tile(o.cloth, { twoSided: true }) : undefined))); m.block({ ...real, h: 0.76 }); }
  m.strew(s, top + (o.cloth ? 0.004 : 0), w * 0.72, d * 0.62, things, { size: 0.19 });
  if (chair) { const n = o.chairs ?? r.int(2, 4), seats: [number, number, number][] = [[0, d / 2 + 0.12, 0], [0, -d / 2 - 0.12, 180], [w / 2 + 0.14, 0, 270], [-w / 2 - 0.14, 0, 90], [w * 0.28, d / 2 + 0.12, 0], [-w * 0.28, -d / 2 - 0.12, 180]]; for (const [x, z, f] of (w > 1.5 ? [[-w * 0.24, d / 2 + 0.12, 0], [w * 0.24, d / 2 + 0.12, 0], [-w * 0.24, -d / 2 - 0.12, 180], [w * 0.24, -d / 2 - 0.12, 180], [w / 2 + 0.16, 0, 270], [-w / 2 - 0.16, 0, 90]] as [number, number, number][] : seats).slice(0, n)) { const [cw, , cd] = m.size(chair); // pulled out where there is room, tucked in or left away where somebody has to pass
      for (const out of r.chance(0.35) ? [r.range(0.1, 0.32), 0] : [0]) { const a = m.from(s, x + Math.sign(x) * (Math.abs(x) > w / 2 ? out : 0), z + Math.sign(z) * (Math.abs(z) > d / 2 ? out : 0)), facing = s.facing + f + 180 + r.bell(7 + out * 60); if (space.join({ x: a.x, z: a.z, facing, w: cw + 0.06, d: cd + 0.06, h: 0.9, edge: null, s: 0 })) { m.add(chair, a.x, a.z, facing); break; } } } }
  return real;
}

/** The big table barred the way and is gone: a narrow one stands against the wall instead, with what people put down there. False where the walls are taken, too. */
export function byTheWall(m: Room): boolean {
  const { t, space } = m, r = m.r.fork('by the wall'), w = r.range(1.05, 1.3), d = 0.6, s = space.wall(w, d, 0.76, { gap: 0.03, front: 0.55, rng: r }); if (!s) return false;
  m.at(s, () => t.table(w, d, 0.76, t.wood(r.pick(['walnut', 'dark', 'oak'])), 0.05)); m.block(s); m.tall.push(s); m.strew(s, 0.76, w * 0.8, d * 0.62, dirtyTable(m, t).concat([() => t.candle(0.2), () => t.fruit()]), { size: 0.17 });
  const chair = m.pick(m.age > 0.5 ? ['chair_painted', 'chair_school', 'folding_chair_orange'] : ['dining_chair_cross', 'chair_painted']); if (!chair) return true; const [cw, , cd] = m.size(chair);
  for (const x of r.shuffle([-0.22, 0.2])) { const a = m.from(s, w * x, d / 2 + 0.14), facing = s.facing + 180 + r.bell(12); if (space.join({ x: a.x, z: a.z, facing, w: cw + 0.06, d: cd + 0.06, h: 0.9, edge: null, s: 0 })) { m.add(chair, a.x, a.z, facing); break; } }
  return true;
}

function dining(m: Room): void {
  const { r, t } = m, feast = m.state === 'christmas' || m.state === 'birthday', s = table(m, m.has('dining_table_trestle') && !feast ? 'trestle' : 'wood', feast ? [] : [() => t.fruit(), () => t.candle(0.2), () => t.pile('mail', 4)].slice(0, 1 + Math.round(m.clutter * 2)), { w: 1.8, d: 0.95, chairs: 6, cloth: feast ? 'fabric_plaid_red' : null });
  if (s) { m.spots.table = [s.x, 0, s.z]; if (feast) party(m, s, 0.764); const h = m.height; m.at(s, () => t.hanging('shade'), h); m.light(s.x, h - 0.7, s.z, { kind: 'bulb', lm: 850, kelvin: 2650, radius: 0.04 }, m.lit); }
  const side = m.made(1.5, 0.45, 0.88, { want: 'middle', front: 0.6 }, () => { t.cupboard(1.5, 0.85, 0.45, t.wood(m.dark), 4); });
  if (side) m.strew(side, 0.885, 1.2, 0.2, [() => t.photo(undefined, 0.17), () => t.candle(0.16), () => t.bowl('#c9d3d8'), () => t.bottle('wine'), () => t.photo()], { size: 0.24 });
  if (side && m.chance(0.5)) m.smallLamp(side, 0.885, 0.6, 0);
  m.wall(m.pick(['plant_big_leaf', 'plant_potted']), { want: 'corner', cover: true });
  m.curtains(cloth(m, CURTAINS.living), { net: true, long: true, shut: r.range(0.25, 0.5) });
  m.pictures(4);
}
/** Cake, plates, cups, hats and presents. */
export function party(m: Room, s: { x: number; z: number; facing: number; w: number; d: number }, top: number): void {
  const { r, t } = m, wax = m.state === 'birthday' || m.info.type !== 'dining';
  m.on(s, top, 0, 0, 0, () => { if (wax) for (const p of t.cake()) t.b.lathe(m.look.paint('#ffb045', { glow: 9000, surface: { lamp: true, noShadow: true } }), p[0], p[1], p[2], [[0, 0], [0.004, 0.006], [0, 0.02]], 6); else t.fruit(); });
  if (wax) m.light(s.x, top + 0.2, s.z, { kind: 'bulb', lm: 40, kelvin: 1900, radius: 0.05, bare: true }, true);
  const n = Math.round(s.w / 0.5);
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) m.on(s, top, (i - (n - 1) / 2) * (s.w / n), k * (s.d / 2 - 0.18), k > 0 ? 0 : 180, () => { t.plate(r.chance(0.5), 0.1); t.b.at(0.15, 0, -0.08, 0, () => t.dye(r.pick(['#c22630', '#2a56b8', '#d9b62c']), (q) => t.b.lathe(q, 0, 0, 0, [[0.028, 0], [0.037, 0.1], [0.034, 0.1], [0.026, 0.006], [0, 0.005]], 12))); if (r.chance(0.5)) t.b.at(-0.15, 0, -0.1, 0, () => t.dye(r.pick(['#d9b62c', '#2f8c46', '#c22630']), (q) => t.b.lathe(q, 0, 0, 0, [[0.06, 0], [0, 0.17]], 12))); });
  m.on(s, top, s.w * 0.24, 0, 20, () => t.bottle('soda')); m.on(s, top, -s.w * 0.26, 0.04, 0, () => t.bowl('#d8d0b8', '#c58a1c'));
}

function bedroom(m: Room): void {
  const { r, t, space } = m, worn = m.age > 0.5, small = space.area < 9.5, w = small ? 1.0 : 1.52, low = worn && m.chance(0.5), made = m.state === 'tidy' || m.state === 'christmas' ? 1 : worn ? 0 : m.chance(0.45) ? 1 : 0, cover = m.pick(worn ? ['cover_stripes', 'cover_grubby', 'fabric_tartan_green'] : COVERS), head = r.pick(['walnut', 'cherry', 'metal', 'oak'] as const);
  const bed = m.made(w + 0.08, 2.1, 0.95, { want: 'middle', cover: true, gap: 0.03, solid: false }, () => t.bed(w, cover, made, { head: low ? 'none' : head, low }));
  if (bed) {
    m.block({ ...bed, w, d: 2.0 }, 'cloth', low ? 0.18 : 0.54);
    m.spots.bed = [bed.x, 0, bed.z];
    for (const k of [-1, 1]) m.behind.push({ kind: 'behind the bed', ...m.from(bed, k * (w / 2 + 0.36), 0.25), facing: bed.facing + 90 * k });
    for (const k of [-1, 1]) { const p = m.from(bed, k * (w / 2 + 0.36), -0.78), s: Spot = { x: p.x, z: p.z, facing: bed.facing, w: 0.55, d: 0.42, h: 0.6, edge: bed.edge, s: bed.s + k * (w / 2 + 0.3) }, id = m.has('nightstand_brown') ? 'nightstand_brown' : null; if (!space.claim(s)) continue; let h = 0.55; if (id && !worn) { m.add(id, s.x, s.z, s.facing, { scale: 0.86 }); h = m.top(id) * 0.86; } else { m.at(s, () => t.cupboard(0.46, 0.52, 0.38, t.wood(m.dark), 1)); m.block(s); } m.tall.push(s); if (k < 0 || m.chance(0.7)) { const l = m.pick(['table_lamp_silver', '', '']); if (l) m.put(l, s, h, -0.05, -0.05, 0, { lit: m.chance(0.8) && m.lit }); else m.smallLamp(s, h, -0.05, -0.06); } m.put(m.pick(['clock_radio', 'alarm_clock']), s, h, 0.14, 0.07, -k * 12); m.on(s, h, -0.13, 0.12, 20, () => (r.chance(0.5) ? t.book() : t.glass())); if (worn) m.on(s, h, 0.03, 0.13, 0, () => t.ashtray()); if (small) break; }
  }
  const dr = m.wall(m.pick(['dresser_mirror_old', 'chest_of_drawers', 'dresser_dark', 'chest_of_drawers']), { front: 0.55, far: bed });
  if (dr) { const id = ['dresser_mirror_old', 'chest_of_drawers', 'dresser_dark'].find((q) => m.has(q) && Math.abs(m.size(q)[0] + 0.04 - dr.w) < 0.01) ?? 'chest_of_drawers', h = m.top(id, 0.2, 0.05, 1.2); m.strew(dr, h, dr.w * 0.8, dr.d * 0.4, r.shuffle([() => t.photo(), () => t.photo(undefined, 0.17), () => t.bottle('wine'), () => t.bowl(), () => t.book(), () => t.pile('mail', 2), () => t.tissue(), () => t.candle()]).slice(0, 2 + Math.round(m.clutter * 5)), { size: 0.18, cz: 0.05 }); if (dr.edge && id !== 'dresser_mirror_old' && !dr.edge.windows.some((q) => dr.s > q.a - 0.4 && dr.s < q.b + 0.4)) m.hang(dr.edge, dr.s, () => t.mirror(0.7, 0.85, 1.55)); if (m.chance(0.5)) m.television(dr, h, -dr.w * 0.25, 0, m.chance(0.3) && m.night, m.pick(['tv_portable_80s', 'tv_crt_90s'])); }
  if (!small || !dr) m.wall(m.pick(['wardrobe_old', '']) || null, { want: 'corner', front: 0.6 }) ?? m.made(1.1, 0.58, 2.02, { want: 'corner', front: 0.6 }, () => t.cupboard(1.1, 1.98, 0.56, t.wood(m.dark), 2, m.clutter > 0.6 ? 35 : 0));
  const ch = m.wall(m.pick(['chair_painted', 'dining_chair_cross', 'armchair_green']), { want: 'corner', gap: 0.06, turn: r.bell(14) }); if (ch && m.clutter > 0.4) m.at(ch, () => t.b.sheet(m.look.cloth(m.pick(['fabric_denim', 'fabric_plaid_red', 'fabric_tartan_green']), { lets: 0 }), 10, 12, (u, v) => { const y = 0.47 + Math.max(0, v - 0.45) * 0.9, z = 0.2 - Math.min(v, 0.5) * 0.62 - Math.max(0, v - 0.5) * 0.12; return [(u - 0.5) * (0.42 + 0.05 * Math.sin(v * 9)), Math.min(y, 0.97) + 0.02 * Math.sin(u * 13 + v * 7) + 0.02, z]; }));
  if (!worn && m.chance(0.5) && bed) { const p = m.from(bed, w / 2 + 0.6, 0.3); m.rug(p.x, p.z, bed.facing + 90 + r.bell(4), 0.6, r.chance(0.3)); }
  if (m.has('laundry_basket_full') && m.chance(0.6)) m.wall('laundry_basket_full', { want: 'corner' });
  if (m.clutter > 0.5) { const n = worn ? 3 : 1; for (let i = 0; i < n; i++) m.litter([() => t.heap(r.range(0.7, 1.2), r.range(0.05, 0.13), m.look.cut('sheet_clothes'))], 0.7); m.litter([() => t.shoes(), ...(worn ? [() => t.can(10, 0.033, 0.12), () => t.bottle('beer'), () => t.pile('magazines', 2)] : [])], 0.3); }
  m.curtains(cloth(m, CURTAINS.bedroom), { net: !worn && m.chance(0.6), shut: m.night ? r.range(0.5, 1) : r.range(0.25, 0.6) });
  if (worn) flats(m, 'flat_posters', POSTERS, [0.5, 0.7], r.int(1, 2), 1.5); else flats(m, 'flat_family_photos', FAMILY, [0.26, 0.4], r.int(0, 2), 1.6);
  m.pictures(worn ? 1 : 3);
  m.ceilingLamp(worn ? 'bulb' : r.pick(['dish', 'shade', 'dish']), { on: (worn || m.chance(0.3)) && m.lit });
}

function child(m: Room): void {
  const { r, t, space } = m, bunk = m.has('bed_bunk') && m.chance(0.3), s = bunk ? m.wall('bed_bunk', { want: 'corner', cover: false }) : m.made(1.0, 2.0, 0.95, { want: 'corner', cover: true, solid: false }, () => t.bed(0.92, m.pick(['cover_moons', 'cover_roses']), m.chance(0.4) ? 1 : 0, { head: r.pick(['oak', 'cherry', 'metal'] as const), l: 1.9 }));
  if (s) { if (!bunk) m.block({ ...s, w: 0.92, d: 1.9 }, 'cloth', 0.54); m.spots.bed = [s.x, 0, s.z]; m.put(m.pick(['teddy_bear', 'toy_elephant']), s, 0.56, 0.16, -0.5, r.bell(30)); }
  const desk = m.wall(m.pick(['desk_child', '']) || null, { front: 0.6 }) ?? m.made(1.05, 0.55, 0.74, { front: 0.7, want: 'window' }, () => t.table(1.05, 0.55, 0.73, t.wood('oak'), 0.05));
  if (desk && desk.h < 0.8) { m.strew(desk, 0.735, 0.8, 0.34, [() => t.book(), () => t.pile('magazines', 3), () => t.mug('#c22630'), () => t.book(undefined, true)], { size: 0.22 }); m.put(m.pick(['desk_lamp_teal', 'desk_lamp_worn']), desk, 0.735, 0.38, -0.12, -30, { lit: m.lit }); m.wall(m.pick(['chair_painted', 'stool_wood', 'chair_school']), { near: desk }); }
  const shelf = m.made(0.9, 0.3, 1.1, { front: 0.3 }, () => {}); if (shelf) { shelves(m, shelf, 0.9, 1.1, ['books', 'boxes', 'books'], 'oak'); m.put(m.pick(['toy_moose', 'toy_truck', 'toy_car']), shelf, 1.1, -0.2, 0, r.bell(20)); const id = m.pick(['toy_car', 'toy_train']), turn = r.bell(20), long = id === 'toy_train'; m.put(id, shelf, 1.1, long ? 0 : 0.22, long ? 0.05 : 0, long ? turn * 0.12 : turn); }
  m.wall(m.pick(['rocking_horse', 'toy_ride_car', 'tricycle']), { want: 'corner', gap: 0.1 });
  for (const id of r.shuffle(['toy_truck', 'toy_block_castle', 'toy_train', 'toy_car', 'skateboard', 'toy_elephant', 'suitcase_leather']).slice(0, Math.round(1 + m.clutter * 5))) if (m.has(id)) { const [w, , d] = m.size(id), s = space.floor(w, d, 0.2, { loose: true }), q = s && m.within(s, id); if (q) m.add(id, q.x, q.z, q.facing, { solid: false }); }
  for (let i = 0; i < m.clutter * 16; i++) m.litter([() => t.dye(r.pick(['#c22630', '#2a56b8', '#d9b62c', '#2f8c46']), (q) => t.b.block(q, 0, 0, 0, r.pick([0.04, 0.08]), 0.035, 0.04))], 0.1);
  if (m.clutter > 0.5) m.litter([() => t.heap(0.7, 0.08, m.look.cut('sheet_clothes'))], 0.6);
  m.curtains(cloth(m, CURTAINS.child), { shut: r.range(0.25, 0.5) }); flats(m, 'flat_posters', POSTERS, [0.5, 0.72], r.int(1, 3), 1.5); m.pictures(5, ['drawings', 'drawings', 'covers', 'paintings']); m.ceilingLamp('dish');
}

function bathroom(m: Room): void {
  const { r, t, space } = m, worn = m.age > 0.5, tint = r.pick(['#e8b9b0', '#a9cdbb', '#a8c0d8', '#e5dcc2']);
  const tub = space.area > 3 ? m.wall('bathtub', { want: 'corner', gap: 0, turn: 0, w: 1.72 }) : null;
  if (tub) { const q = m.from(tub, 0, tub.d / 2 - 0.02); m.at({ ...q, facing: tub.facing }, () => t.shower(1.7, m.look.cloth(m.pick(['fabric_shells_peach', 'fabric_flowers_blue', 'fabric_stripes_wine']), { lets: 0.12, thin: 0.5, age: m.age }), r.range(0.3, 1))); m.strew(tub, m.top('bathtub', 0, -0.4), 1.2, 0.02, [() => t.bottle('soap'), () => t.bottle('milk'), () => t.bottle('soap')], { cz: -0.38, size: 0.14 }); }
  const wc = m.wall('toilet', { want: 'corner', turn: 0, w: 0.72, front: 0.45 }); if (wc) { m.on(wc, m.top('toilet', 0, -0.2), 0.05, -0.2, 0, () => t.roll()); if (worn) m.litter([() => t.pile('magazines', 3)], 0.3); }
  const basin = m.wall(m.pick(['sink_pedestal', 'vanity_sink']), { front: 0.5, turn: 0, want: 'middle' });
  if (basin?.edge && !basin.edge.windows.some((q) => basin.s > q.a - 0.35 && basin.s < q.b + 0.35)) {
    m.hang(basin.edge, basin.s, () => { t.b.box(m.look.paint('#d8d4c8', { rough: 0.35, age: 0.3 + m.age }), -0.24, 1.3, 0, 0.24, 1.9, 0.11, 'xXyY'); t.b.card(m.look.mirror, 0, 1.3, 0.112, 0.48, 0.6); t.b.box(m.look.chrome, -0.25, 1.29, 0.1, 0.25, 1.302, 0.116); t.b.box(m.look.chrome, -0.25, 1.898, 0.1, 0.25, 1.91, 0.116); });
    const q = m.from(basin, 0, -basin.d / 2 + 0.09); m.at({ ...q, facing: basin.facing }, () => t.dye('#e9e4d4', (k) => t.b.box(k, -0.2, 1.97, -0.05, 0.2, 2.03, 0.03))); m.light(q.x, 1.99, q.z, { kind: 'bulb', lm: 520, kelvin: 2750, radius: 0.035 }, m.lit);
    m.on(basin, m.top(m.has('sink_pedestal') && Math.abs(m.size('sink_pedestal')[0] + 0.04 - basin.w) < 0.01 ? 'sink_pedestal' : 'vanity_sink', 0.2, -0.12), 0.2, -0.12, 0, () => { t.mug('#a9cdbb'); for (const [x, c] of [[-0.01, '#c22630'], [0.012, '#2a56b8']] as const) t.dye(c, (k) => t.b.bar(k, [[x, 0.02, 0], [x * 3, 0.17, 0.01]], 0.004, 5)); });
  }
  const tw = space.bare(0.55, 0.5, 1.25, m.tall); if (tw) m.hang(tw.edge, tw.s, () => t.towel(tint, 0.42, worn ? 0.5 : 0.62, 1.2));
  const hold = space.bare(0.2, 0.55, 0.85, m.tall.filter((q) => q !== wc)); if (hold) m.hang(hold.edge, hold.s, () => { t.b.with(tz(0, 0.7, 0.08), () => t.roll()); });
  if (basin) { const q = m.from(basin, 0, basin.d / 2 + 0.36); m.at({ ...q, facing: basin.facing + r.bell(6) }, () => t.dye(tint, (k) => t.b.sheet(k, 10, 8, (u, v) => [(u - 0.5) * 0.72, 0.012 + 0.006 * Math.sin(u * 14 + v * 9), (0.5 - v) * 0.48]), true)); }
  m.wall(m.pick(['bin_pedal']), { want: 'corner' }); if (m.chance(0.5)) m.wall('laundry_basket_full', { want: 'corner' });
  m.curtains(cloth(m, ['fabric_shells_peach', 'fabric_flowers_blue']), { long: false, net: true, shut: 0.3 }); m.ceilingLamp('globe', { on: false }); m.pictures(1);
}

/** A closet one can stand in: clothes at both ends, a shelf with boxes over them, shoes; the middle stays free. */
export function insideCloset(m: Room): void {
  const { r, t, space } = m, w = t.wood(m.age > 0.6 ? 'grey' : 'oak');
  const back = space.edges.filter((e) => !e.doors.length).sort((p, q) => q.b - q.a - (p.b - p.a))[0]; if (!back) return;
  m.hang(back, (back.a + back.b) / 2, () => { const l = back.b - back.a; t.b.box(w, -l / 2, 1.8, 0, l / 2, 1.822, 0.36, undefined, 'x'); for (let x = -l / 2 + 0.2; x < l / 2 - 0.15; x += r.range(0.26, 0.4)) if (r.chance(0.8)) t.b.at(x, 1.822, 0.17, r.bell(8), () => t.dye(r.pick(['#8a6d48', '#77603f', '#a08a64', '#5a5650']), (q) => t.b.block(q, 0, 0, 0, r.range(0.16, 0.26), r.range(0.1, 0.22), 0.24), true)); });
  // On the rail behind, too, with a gap in the middle: whoever hides stands between the coats.
  { const l = back.b - back.a, n = l > 1.6 ? 5 : 3, which: number[] = r.shuffle([0, 1, 2, 4, 5]).slice(0, n); which[n >> 1] = undefined as never; if (m.state === 'abandoned') which[r.pick([0, n - 1])] = undefined as never; m.hang(back, (back.a + back.b) / 2, () => t.coats(l - 0.06, which, 1.66)); }
  for (const e of space.edges) if (e !== back && !e.doors.length && e.b - e.a > 0.5) { m.hang(e, (e.a + e.b) / 2, () => t.coats(Math.min(0.62, e.b - e.a - 0.08), r.shuffle([0, 1, 2, 3, 4]).slice(0, m.state === 'abandoned' ? 1 : 2), 1.62)); if (r.chance(0.6)) { const al = e.axis === 'x', off = e.plane + e.sign * 0.1; m.at({ x: al ? (e.a + e.b) / 2 : off, z: al ? off : (e.a + e.b) / 2, facing: al ? (e.sign > 0 ? 180 : 0) : e.sign > 0 ? 90 : 270 }, () => t.shoe()); } }
}

function hallway(m: Room): void {
  const { r, t, space } = m, worn = m.age > 0.5, wide = Math.min(space.x1 - space.x0, space.z1 - space.z0) > 1.5;
  // Coats, and shoes under them: where somebody can stand before them. If there is only the wall over the stairs, none; what comes after them stays what it was.
  const c = space.wished(1.0, 0.7, 1.85, m.tall, true), coats = m.b.noted(() => { if (!c) return; const n = r.int(2, 4), which = r.shuffle([0, 1, 2, 4, 0, 1]).slice(0, n - 1).concat(m.chance(0.4) ? [3] : [2]); m.hang(c.edge, c.s, () => t.coats(0.32 * Math.max(3, n), which)); const al = c.edge.axis === 'x', off = c.edge.plane + c.edge.sign * 0.17; for (let i = 0; i < 3; i++) { const q = c.s + (i - 1) * 0.32, p = { x: al ? q : off, z: al ? off : q, facing: al ? (c.edge.sign > 0 ? 180 : 0) : c.edge.sign > 0 ? 90 : 270 }; if (space.at(p.x, p.z) !== 1) m.at(p, () => t.shoe()); if (r.chance(0.5)) m.at({ ...m.from(p, 0.11, 0.01), facing: p.facing + r.bell(10) }, () => t.shoe()); } }); if (c?.none) m.b.erase(coats);
  if (wide || space.area > 6) { const s = m.wall(m.pick(['console_table_wood']), { front: 0.4 }) ?? m.made(0.7, 0.3, 0.78, { front: 0.4 }, () => t.table(0.7, 0.3, 0.76, t.wood(m.dark), 0.04)); if (s) { const h = m.has('console_table_wood') && s.w > 1 ? m.top('console_table_wood') : 0.765; m.put(m.pick(['phone_black', 'phone_rotary_blue', 'phone_cordless']), s, h, -s.w * 0.22, 0, 8); m.on(s, h, s.w * 0.12, 0.04, 15, () => t.pile('mail', 5)); if (s.w > 1) m.smallLamp(s, h, s.w * 0.33, -0.02); if (s.edge) m.hang(s.edge, s.s, () => t.mirror(0.5, 0.66, 1.52)); } }
  if (!worn && m.has('flat_rug_red')) { const x = (space.x0 + space.x1) / 2, z = (space.z0 + space.z1) / 2, long = space.x1 - space.x0 > space.z1 - space.z0; if (Math.max(space.x1 - space.x0, space.z1 - space.z0) > 2.6 && space.at(x, z) !== 1 && space.at(x, z) !== 2) { const q = space.level(x, z, long ? 1.68 : 1.12, long ? 1.12 : 1.68); if (q) m.rug(q.x, q.z, long ? 180 : 90, 0.62); } }
  if (m.chance(0.3)) m.wall('plant_snake', { want: 'corner' });
  m.curtains(cloth(m, CURTAINS.living), { long: false, net: true }); if (!worn) flats(m, 'flat_family_photos', FAMILY, [0.24, 0.36], r.int(1, 3), 1.6); m.pictures(worn ? 1 : 3, ['photos', 'photos', 'paintings']);
  const long = Math.max(space.x1 - space.x0, space.z1 - space.z0), alongX = space.x1 - space.x0 > space.z1 - space.z0;
  for (let i = 0; i < (long > 6 ? 2 : 1); i++) { const f = long > 6 ? (i ? 0.75 : 0.25) : 0.5; m.ceilingLamp(worn ? 'bulb' : r.pick(['dish', 'globe']), { x: alongX ? space.x0 + long * f : undefined, z: alongX ? undefined : space.z0 + long * f, lm: 620 }); }
}

function boxes(m: Room, n: number): void {
  const { r, t } = m;
  for (let i = 0; i < n; i++) { const s = m.space.wall(0.62, 0.5, 0.9, { want: 'corner', gap: 0.04 }); if (!s) return; const k = r.int(1, 3); let y = 0; for (let j = 0; j < k; j++) { const id = m.pick(['cardboard_box', 'cardboard_box_taped', 'crate_wood']); if (!id) break; const q = m.within({ x: s.x + r.bell(0.03), z: s.z + r.bell(0.03), facing: s.facing + r.bell(9) }, id); m.add(id, q.x, q.z, q.facing, { y, solid: false }); y += m.top(id) * 0.99; } m.block({ ...s, w: 0.5, d: 0.42 }, 'wood', y); void t; }
}
function pipes(m: Room): void { const { t, space, r } = m, cu = m.look.paint('#8a6a50', { rough: 0.45, metal: 0.8, age: 0.5 }), y = m.height - 0.12, z = r.range(space.z0 + 0.4, space.z1 - 0.4); m.at({ x: 0, z: 0, facing: 180 }, () => { t.b.bar(cu, [[space.x0 + 0.1, y, z], [space.x1 - 0.1, y, z]], 0.014, 7); t.b.bar(cu, [[space.x0 + 0.1, y - 0.03, z + 0.09], [space.x1 - 0.1, y - 0.03, z + 0.09]], 0.014, 7); t.b.bar(m.look.paint('#6f6a62', { rough: 0.6, age: 0.6 }), [[space.x0 + 0.25, y - 0.05, space.z0 + 0.2], [space.x0 + 0.25, y - 0.02, space.z1 - 0.2]], 0.055, 10); }); }

function basement(m: Room): void {
  const { r, t, space } = m;
  m.made(0.7, 0.7, 1.7, { want: 'corner', surface: 'metal' }, () => t.heater());
  if (m.info.type !== 'laundry') m.wall(m.pick(['workbench_vice']), { front: 0.6 });
  const w = m.made(1.42, 0.7, 1.1, { front: 0.6, surface: 'metal' }, () => { t.b.at(-0.36, 0, 0, 0, () => t.washer()); t.b.at(0.36, 0, 0, 0, () => t.washer(true)); }); if (w) { m.on(w, 0.93, 0.36, 0.05, 0, () => t.packet(9, 0.2, 0.28, 0.08)); m.on(w, 0.93, -0.1, 0.1, 10, () => t.heap(0.5, 0.1, m.look.cut('sheet_clothes'))); }
  m.wall('laundry_tub', {}); m.wall('ironing_board', { gap: 0.1 });
  const sh = m.wall('shelves_steel', { front: 0.4 }); if (sh) { m.put('toolbox', sh, m.top('shelves_steel', -0.4, 0, 1.2), -0.4, 0); m.strew(sh, m.top('shelves_steel', 0.3, 0, 1.2), 0.6, 0.2, [() => t.can(15, 0.06, 0.2), () => t.can(6, 0.05, 0.14), () => t.can(15, 0.05, 0.14)], { cx: 0.4 }); }
  m.wall('freezer_chest', { front: 0.3 }); if (m.chance(0.6)) m.wall('bicycle', { gap: 0.06 });
  boxes(m, 2 + Math.round(m.clutter * 3)); if (m.chance(0.5)) m.wall('suitcases_old', { want: 'corner' }); m.wall('bucket_metal', { want: 'corner' }); m.wall('broom', { want: 'corner', gap: 0.05 });
  const p = space.bare(0.4, 1.2, 1.9, m.tall); if (p) m.hangModel('electrical_panel', p.edge, p.s, 1.55);
  pipes(m);
  const n = space.area > 18 ? 2 : 1; for (let i = 0; i < n; i++) m.ceilingLamp('bulb', { x: space.x0 + (space.x1 - space.x0) * (n > 1 ? 0.28 + i * 0.44 : 0.5), lm: 620 });
  void r;
}
function attic(m: Room): void { const { t, r, space } = m; boxes(m, 5); for (const id of ['trunk_old', 'suitcases_old', 'crib_old', 'rocking_horse', 'rocking_chair_old', 'wheelchair_old', 'suitcase_leather', 'chair_broken']) if (m.chance(0.55)) m.wall(id, { gap: 0.08, turn: r.bell(18) }); m.litter([() => t.pile('newspapers', 9), () => t.pile('records', 12), () => t.pile('magazines', 14)], 0.4); const p = space.wall(0.5, 0.3, 0.7); if (p) m.at(p, () => t.picture('paintings', r.int(0, 11), 0.5, 0.4, 0.26, 'gold')); m.ceilingLamp('bulb', { lm: 500 }); }
function garage(m: Room): void { const { t, r } = m; m.wall(m.pick(['workbench_vice']), { front: 0.5 }); m.wall('shelves_steel', { front: 0.4 }); boxes(m, 3); for (const id of ['bicycle', 'ladder', 'wheelbarrow_old', 'freezer_chest', 'trash_can_metal', 'toolbox', 'jerrycan', 'tyre_old', 'tricycle', 'potting_bench', 'broom', 'garden_hose']) if (m.chance(0.7)) m.wall(id, { gap: 0.06, want: 'corner', turn: r.bell(5) }); m.litter([() => t.b.tinted(0.4, () => t.spill('sheet_stains', 5, 0.9))], 0.8); m.ceilingLamp('tube'); }
function workshop(m: Room): void { const { t, r, space } = m; for (let i = 0; i < (space.area > 25 ? 3 : 1); i++) { const s = m.wall('workbench_vice', { front: 0.7 }); if (s) { m.put('desk_lamp_worn', s, m.top('workbench_vice', -0.4, -0.2), -0.4, -0.2, 20, { lit: m.lit }); m.strew(s, m.top('workbench_vice', 0.3, 0), 0.8, 0.3, [() => t.can(15, 0.05, 0.15), () => t.can(6), () => t.mug()], { cx: 0.1 }); } } for (const id of ['shelves_steel', 'locker_metal', 'locker_metal', 'oil_drum_red', 'oil_drum_blue', 'sink_metal_filthy', 'heater_oil', 'toolbox', 'jerrycan', 'ladder', 'tyre_old', 'crate_wood', 'boombox_black', 'fire_extinguisher_wall']) if (m.chance(0.75)) m.wall(id, { gap: 0.04, turn: r.bell(4) }); lines(m, 'tube', 3.2, 4000); }
/** Rows of ceiling lamps over a big room. */
function lines(m: Room, kind: 'tube' | 'panel', every: number, kelvin: number): void { const { space, r } = m, nx = Math.max(1, Math.round((space.x1 - space.x0) / every)), nz = Math.max(1, Math.round((space.z1 - space.z0) / every)); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = space.x0 + ((i + 0.5) * (space.x1 - space.x0)) / nx, z = space.z0 + ((j + 0.5) * (space.z1 - space.z0)) / nz; if (kind === 'tube') { m.ceilingLamp('tube', { x, z, kelvin }); continue; } const works = r.chance(0.93); m.at({ x, z, facing: 180 }, () => { m.t.dye('#d8d8d2', (q) => m.t.b.box(q, -0.62, -0.012, -0.32, 0.62, 0.002, 0.32, 'xXyzZ')); }, m.height); const l = m.light(x, m.height - 0.016, z, { kind: 'panel', lm: 3600, kelvin, size: [1.18, 0.56] }, m.lit || (!m.night && !m.unlit), works); l.lamp.rotation.x = -Math.PI / 2; if (r.chance(0.05)) l.lamp.flicker = 0.5; } }

function office(m: Room): void {
  const { r, t, space } = m, W = space.x1 - space.x0, D = space.z1 - space.z0, many = space.area > 22, desk = m.pick(['desk_metal']), one = (s: Spot) => {
    if (desk) m.add(desk, s.x, s.z, s.facing); else { m.at(s, () => t.table(1.5, 0.75, 0.74, t.wood('oak'))); m.block({ ...s, w: 1.5, d: 0.75 }); }
    const h = desk ? m.top(desk) : 0.75; // people sit behind the desk, at its back
    if (m.chance(0.7)) m.put(m.pick(['computer_beige']), s, h, r.range(-0.35, -0.1), -0.02, 180 + r.bell(8)); else m.put(m.pick(['typewriter']), s, h, 0, -0.1, 180);
    m.put(m.pick(['phone_black', 'phone_rotary_blue']), s, h, 0.62, -0.1, 170 + r.bell(20)); m.put(m.pick(['desk_lamp_teal', 'desk_lamp_worn', '', '']) || null, s, h, -0.75, 0.1, 150, { lit: m.chance(0.5) && m.night && !m.unlit });
    m.strew(s, h, 0.9, 0.34, r.shuffle([() => t.pile('mail', 7), () => t.mug(), () => t.pile('mail', 4), () => t.pile('magazines', 3), () => t.ashtray(), () => t.photo(), () => t.can(12, 0.033, 0.12)]).slice(0, 2 + Math.round(m.clutter * 4)), { cx: 0.42, cz: 0.12 });
    const c = m.from(s, r.bell(0.15), -0.85); if (space.at(c.x, c.z) !== 1) { const id = m.pick(['office_chair', 'chair_tubular_green']), f = s.facing + r.bell(35), q = id ? m.within({ ...c, facing: f }, id) : c; m.add(id, q.x, q.z, f); }
  };
  if (many) for (let z = space.z0 + 1.9; z < space.z1 - 1.0; z += 2.7) for (let x = space.x0 + 1.5; x < space.x1 - 1.2; x += 2.3) { const s: Spot = { x: x + r.bell(0.06), z: z + r.bell(0.06), facing: r.chance(0.5) || W < D ? 180 : 180, w: 1.9, d: 2.0, h: 0.8, edge: null, s: 0 }; if (space.claim(s)) one({ ...s, w: 1.6, d: 0.8 }); } else { const s = space.floor(2.0, 2.1, 0.8, { facing: r.pick([180, 90, 270]), tries: 80 }) ?? space.wall(1.7, 0.9, 0.8, { want: 'window' }); if (s) { one(s.edge ? { ...s, facing: s.facing + 180 } : { ...s }); /* against a wall people sit on the side of the room, and a visitor finds no chair */ const v = m.from(s, 0, 1.3); if (space.at(v.x, v.z) === 0) { const id = m.pick(['chair_tubular_green', 'chair_school']), f = s.facing + 180 + r.bell(20); if (!s.edge) m.add(id, v.x, v.z, f); } } }
  for (let i = 0; i < (many ? 4 : 2); i++) { const f = m.wall(m.pick(['file_cabinet_grey', 'file_cabinet_open']), { front: 0.4, turn: 0, want: 'corner' }); if (f && m.chance(0.6)) m.on(f, m.top('file_cabinet_grey'), 0, 0, 10, () => t.pile('mail', 9)); }
  const sh = m.made(1.0, 0.32, 1.9, { front: 0.4 }, () => {}); if (sh) shelves(m, sh, 1.0, 1.9, ['books', 'boxes', 'books'], 'walnut');
  if (many) { m.wall('photocopier', { front: 0.5 }); m.wall('water_cooler', {}); m.wall('printer_matrix', {}); }
  m.wall(m.pick(['plant_big_leaf', 'plant_potted', 'plant_snake']), { want: 'corner' }); m.wall('bin_pedal', { want: 'corner' });
  const k = space.bare(0.34, 1.9, 2.3, m.tall); if (k) m.hangModel('wall_clock', k.edge, k.s, 2.1);
  const nb = space.bare(1.3, 1.1, 1.9, m.tall); if (nb && m.has('flat_noticeboard')) m.hang(nb.edge, nb.s, () => { const f = t.wood('oak'); t.b.box(f, -0.64, 1.08, 0, 0.64, 1.94, 0.02, 'xXyYZ', 'x', 0.8); t.b.card(m.look.print('flat_noticeboard', { rough: 0.85 }), 0, 1.12, 0.021, 1.2, 0.78, [0.0, 0.0, 1, 0.98]); });
  m.pictures(2); m.blinds(); lines(m, 'panel', 2.7, 4300);
}
function shop(m: Room): void {
  const { r, t, space } = m, W = space.x1 - space.x0, D = space.z1 - space.z0;
  const door = space.keys[0], c = m.wall('cash_counter', { near: door, gap: 0.95, front: 0.8 }) ?? m.made(2.2, 0.7, 0.95, { near: door, gap: 0.9, front: 0.7 }, () => { const w = t.wood('oak'); t.b.box(w, -1.1, 0, -0.32, 1.1, 0.92, 0.32, undefined, 'y', 0.9); t.b.box(m.look.paint('#b9a98a', { rough: 0.3 }), -1.13, 0.92, -0.35, 1.13, 0.95, 0.35); });
  if (c) { const h = c.w > 2.8 ? m.top('cash_counter', -0.6, 0) : 0.95; m.put(m.pick(['cash_register_80s', 'cash_register']), c, h, -0.3, 0, 180); m.strew(c, h, 0.7, 0.3, [() => t.bowl('#c9d3d8', '#a8261a'), () => t.pile('newspapers', 6), () => t.pile('mail', 2), () => t.can(12, 0.033, 0.12)], { cx: 0.6 }); m.spots.counter = [c.x, 0, c.z]; const p = m.from(c, 0, -0.75); m.spots.keeper = [p.x, 0, p.z]; }
  /** Does a rack so long stand where the customers wait at the counter? */
  const before = (s: Spot, n: number): boolean => { const a = ((180 - c!.facing) * Math.PI) / 180, dx = s.x - c!.x, dz = s.z - c!.z, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a), same = Math.abs(s.facing - c!.facing) % 180 < 1; return Math.abs(u) < c!.w * 0.4 + (same ? n : 0.84) / 2 && v > 0 && v < c!.d / 2 + 0.7 + (same ? 0.84 : n) / 2; };
  // Goods along the walls, then rows in the middle.
  const rack = (w: number, h: number, boards: number, both: boolean) => goodsRack(m, w, h, boards, both);
  for (let i = 0; i < Math.min(5, Math.floor((W + D) / 2.4)); i++) m.made(1.85, 0.46, 2.0, { front: 0.8, gap: 0.01 }, () => rack(1.8, 1.95, 5, false));
  for (let i = 0; i < 2; i++) { const s = m.made(2.0, 0.7, 2.1, { front: 0.9, gap: 0.01, surface: 'glass' }, () => cooler(m)); if (s) { const q = m.from(s, 0, 0.42); m.light(q.x, 1.95, q.z, { kind: 'tube', lm: 1500, kelvin: 5200, size: 1.6, bare: true }, true).lamp.rotation.y = s.facing % 180 === 0 ? 0 : Math.PI / 2; } }
  const along = W > D; for (let k = 0; k < 6; k++) { const n = Math.max(1.8, Math.min(3.6, (along ? W : D) - 4.4)), s = space.floor(along ? n : n, 0.95, 1.4, { facing: along ? 180 : 90, tries: 60 }); if (s) { const drawn = m.b.noted(() => m.at(s, () => rack(n, 1.35, 3, true))); if (c && before(s, n)) m.b.erase(drawn); else m.block({ ...s, d: 0.84 }, 'metal', 1.35); } }
  m.wall('ice_cream_freezer', { front: 0.6 }); m.wall('shopping_cart', { near: door }); m.wall('wet_floor_sign', {}); const cam = space.edges.find((e) => e.b - e.a > 2); if (cam) m.hangModel('security_camera', cam, cam.a + 0.4, m.height - 0.35);
  m.pictures(3, ['covers']); lines(m, 'tube', 2.6, 4200);
}
/** Shop shelving stocked with packets, tins and bottles; one-sided against a wall, or both sides. */
export function goodsRack(m: Room, w: number, h: number, boards: number, both: boolean): void { const { t, r } = m; const steel = m.look.paint('#d6d2c4', { rough: 0.45, age: 0.4 }); for (const s of both ? [0, 180] : [0]) t.b.at(0, 0, 0, s, () => { const z0 = both ? 0.01 : -0.2, d = both ? 0.4 : 0.42; t.b.box(steel, -w / 2, 0, z0, w / 2, 0.14, z0 + d, 'xXyYZ'); t.b.box(steel, -w / 2, 0.14, z0, w / 2, h, z0 + 0.012, 'xXYZ', undefined, 0.8); for (let i = 0; i < boards; i++) { const y = 0.14 + (i * (h - 0.14)) / boards, q = 5 + i * 3 + r.int(0, 9); if (i) t.b.box(steel, -w / 2, y - 0.018, z0, w / 2, y, z0 + d * (1 - i * 0.05), 'xXyYZ'); for (let x = -w / 2 + 0.06; x < w / 2 - 0.05; ) { const kind = Math.floor((x + 9) / 0.75 + q) % 3, item = (Math.floor((x + 9) / 0.38) * 7 + q * 5) % 16, step = kind === 0 ? 0.2 : kind === 1 ? 0.078 : 0.09; if (r.chance(0.9)) for (let k = 0; k < (kind ? 2 : 1); k++) t.b.at(x + step / 2, y, z0 + d * (1 - i * 0.05) - 0.07 - k * 0.09 - r.range(0, 0.02), r.bell(4), () => { if (kind === 0) t.packet(item, 0.18, Math.min(0.27, (h - 0.14) / boards - 0.05), 0.06); else if (kind === 1) t.can(item % 10, 0.036, 0.11); else t.bottle(r.pick(['soda', 'soap', 'wine'])); }); x += step; } } }); }
/** Glass-doored fridge full of bottles, lit from inside. */
function cooler(m: Room): void { const { t, r } = m, w = m.look.paint('#cfcfc8', { rough: 0.4, age: 0.3 }); t.b.box(w, -1, 0, -0.33, 1, 0.16, 0.33); t.b.box(w, -1, 1.98, -0.33, 1, 2.1, 0.33); t.b.box(w, -1, 0.16, -0.33, 1, 1.98, -0.3, 'Z', undefined, 1.1); for (const x of [-1, -0.34, 0.32, 0.98]) t.b.box(w, x, 0.16, -0.33, x + 0.03, 1.98, 0.33); for (let i = 0; i < 5; i++) { const y = 0.18 + i * 0.36; t.b.box(m.look.steel, -0.97, y - 0.01, -0.28, 0.97, y, 0.24, 'yYZ'); for (let x = -0.92; x < 0.95; x += 0.085) if (r.chance(0.93) && Math.abs(((x + 0.98) % 0.66) - 0.02) > 0.04) t.b.at(x, y, 0.16 + r.range(0, 0.04), 0, () => (i % 2 ? t.can([10, 11, 12, 13][Math.floor((x + 1) * 3) % 4], 0.034, 0.12) : t.bottle(i ? 'milk' : 'soda'))); } t.b.quad(m.look.glass(0.1), [[-1, 0.16, 0.33], [1, 0.16, 0.33], [1, 1.98, 0.33], [-1, 1.98, 0.33]], [[0, 0], [1, 0], [1, 1], [0, 1]]); for (const x of [-0.4, 0.28, 0.9]) t.b.bar(m.look.chrome, [[x, 0.8, 0.35], [x, 1.3, 0.35]], 0.012, 7); }

/** Left behind: broken furniture, rubble, paper, leaves. */
function abandoned(m: Room): void {
  const { r, t, space } = m, by: Partial<Record<RoomType, string[]>> = { bedroom: ['bed_iron_stained', 'bed_iron_old', 'wardrobe_old', 'mattress_single'], child: ['crib_old', 'bed_iron_old', 'rocking_horse', 'teddy_bear'], kitchen: ['stove_enamel_old', 'fridge_retro', 'range_old_white', 'sink_metal_filthy', 'chair_broken'], living: ['sofa_green_old', 'sideboard_ruined', 'stove_iron', 'chair_broken', 'rocking_chair_old', 'tv_wood_70s'], dining: ['sideboard_ruined', 'chair_broken', 'chair_painted'], bathroom: ['bathtub', 'sink_pedestal', 'toilet'], hallway: ['chair_broken', 'suitcases_old'] };
  for (const id of by[m.info.type] ?? ['chair_broken', 'crates_dirty', 'trunk_old']) if (m.has(id) && m.chance(0.72)) m.wall(id, { gap: r.range(0.04, 0.25), turn: r.bell(12) });
  for (const id of ['chair_broken', 'bucket_metal', 'crates_dirty', 'oil_lamp', 'cans_empty', 'mattress_single']) if (m.has(id) && m.chance(0.3)) { const [w, , d] = m.size(id), s = space.floor(w, d, 0.5); if (s) m.add(id, s.x, s.z, s.facing, { tilt: id === 'chair_broken' ? r.pick([0, 90]) : 0, y: 0 }); }
  const n = Math.round(space.area / 2.2);
  for (let i = 0; i < n; i++) { const x = r.range(space.x0, space.x1), z = r.range(space.z0, space.z1), w = r.range(1.1, 2.3); if (space.fits(x, z, 180, w * 0.55, w * 0.55, true)) m.at({ x, z, facing: r.range(0, 360) }, () => t.spill('sheet_litter', 0, w, 0.004 + i * 0.0009)); }
  const plaster = m.look.paint('#b3aa97', { rough: 0.95, age: 0.6 }), lath = t.wood('grey');
  for (let i = 0; i < space.area * 9; i++) { const e = r.pick(space.edges), near = r.chance(0.65), s = r.range(e.a, e.b), off = near ? Math.abs(r.bell(0.35)) + 0.04 : r.range(0.1, 2), x = e.axis === 'x' ? s : e.plane + e.sign * off, z = e.axis === 'x' ? e.plane + e.sign * off : s; if (space.at(x, z) === 1) continue; const k = r.next(); m.at({ x, z, facing: r.range(0, 360) }, () => t.b.tinted(r.range(0.6, 1.1), () => { if (k < 0.72) { const a = r.range(0.015, 0.09); t.b.with(tz(0, 0, 0), () => t.b.block(plaster, 0, 0, 0, a, a * r.range(0.2, 0.5), a * r.range(0.6, 1.3))); } else t.b.with(leaning(r.range(0, 0.12)), () => t.b.block(lath, 0, 0.004, 0, r.range(0.2, 0.9), 0.008, 0.035)); })); }
  const e = r.pick(space.edges.filter((q) => q.b - q.a > 1.2)); if (e && m.chance(0.35)) { // on the wall, never across a window and its curtains or a door: there it would hang in the air
    const want = r.range(e.a + 0.6, e.b - 0.6), kind = r.pick([0, 3, 4]), holes = [...e.doors, ...e.windows.map((q) => [q.a - 0.2, q.b + 0.2] as const)], free = (s: number) => s - 0.55 >= e.a && s + 0.55 <= e.b && !holes.some(([p, q]) => s + 0.6 > p && s - 0.6 < q);
    const s = Array.from({ length: 80 }, (_, i) => want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.1).find(free); if (s !== undefined) m.hang(e, s, () => t.stain('sheet_graffiti', kind, 1.1, 1.1, 1.4, 0.004));
  }
  m.litter([() => t.bottle('whiskey'), () => t.bottle('beer'), () => t.can(4), () => t.pile('newspapers', 1), () => t.shoe(), () => t.book(undefined, true)], 0.2);
  if (m.chance(0.5)) m.curtains('cover_grubby', { long: false, shut: r.range(0.15, 0.6), lets: 0.2 });
  m.ceilingLamp('bulb', { on: false }); m.pictures(1);
}
const RECIPES: Partial<Record<RoomType, (m: Room) => void>> = { living, dining, kitchen, bedroom, child, bathroom, hallway, basement, laundry: basement, attic, garage, workshop, office, shop, storage: attic, closet: (m) => { boxes(m, 1); const e = m.space.edges.find((q) => !q.doors.length && q.b - q.a > 0.7); if (e) m.hang(e, (e.a + e.b) / 2, () => m.t.coats(Math.min(1, e.b - e.a - 0.1), [0, 2, 1])); m.ceilingLamp('bulb', { lm: 400 }); } };

/**
 * What lies about where nobody tidies up: along the walls and beside the furniture, never on the way from one door to the next. Small things that one walks through, and one or two sacks or
 * boxes in a corner where there is room for them. After everything else and by a chance of its own, so the room is the same room.
 */
function untidy(m: Room): void {
  const { t, space } = m, r = m.r.fork('untidy'), kind = m.info.type, much = m.state === 'squalid' ? 1 : m.clutter > 0.7 ? 0.4 : 0; if (!much || !/^(living|dining|kitchen|bedroom|child|storage|basement|attic)$/.test(kind)) return;
  const ins = space.edges.flatMap((e) => e.doors.map(([a, b]) => (e.axis === 'x' ? { x: (a + b) / 2, z: e.plane + e.sign * 0.3 } : { x: e.plane + e.sign * 0.3, z: (a + b) / 2 })));
  /** Metres to the straight ways between the doors, or round the only one. */
  const off = (x: number, z: number): number => { let d = 9; ins.forEach((p, i) => { d = Math.min(d, Math.hypot(x - p.x, z - p.z)); for (const q of ins.slice(i + 1)) { const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, k = Math.min(1, Math.max(0, ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / (l * l))); d = Math.min(d, Math.hypot(x - p.x - (q.x - p.x) * k, z - p.z - (q.z - p.z) * k)); } }); return d; };
  const aside = (w: number): { x: number; z: number; facing: number } | null => { for (let i = 0; i < 24; i++) { const by = m.tall.length && r.chance(0.4) ? r.pick(m.tall) : null, e = r.pick(space.edges), s = r.range(e.a + w / 2, Math.max(e.a + w / 2 + 0.01, e.b - w / 2)), o = e.plane + e.sign * (w / 2 + r.range(0.04, 0.3)), p = by ? m.from(by, r.bell(by.w * 0.4), by.d / 2 + w / 2 + r.range(0, 0.25)) : e.axis === 'x' ? { x: s, z: o } : { x: o, z: s }; if (off(p.x, p.z) > 0.55 + w * 0.3 && space.fits(p.x, p.z, 180, w * 0.8, w * 0.8)) return { ...p, facing: r.range(0, 360) }; } return null; };
  const rag = () => t.b.tinted(r.range(0.55, 1), () => t.spill('sheet_clothes', 0, r.range(0.6, 1.05))), news = () => t.b.tinted(r.range(0.7, 1), () => t.pile('newspapers', r.int(1, 3))), drink = () => (r.chance(0.5) ? t.bottle(r.pick(['beer', 'beer', 'soda', 'whiskey'])) : t.can(r.int(10, 13), 0.033, 0.12)), lying = () => t.b.with(tz(0, 0.034, 0).multiply(leaning(Math.PI / 2)), () => t.can(r.int(10, 13), 0.033, 0.12)), three = () => { for (let i = 0; i < 3; i++) t.b.at(r.bell(0.12), 0, r.bell(0.12), 0, drink); };
  const by: Partial<Record<RoomType, [Fn, number][]>> = { living: [[rag, 0.8], [news, 0.4], [three, 0.4], [lying, 0.2], [() => t.plate(true), 0.3], [() => t.pile('videos', 3), 0.3], [() => t.shoes(), 0.35], [news, 0.4], [lying, 0.2]], dining: [[news, 0.4], [three, 0.4], [() => t.packet(r.int(0, 5)), 0.3], [() => t.pile('magazines', 6), 0.35], [lying, 0.2], [() => t.pile('mail', 6), 0.3], [rag, 0.8]], kitchen: [[three, 0.4], [() => t.packet(r.int(0, 5)), 0.3], [lying, 0.2], [news, 0.4]], bedroom: [[rag, 0.9], [rag, 0.8], [() => t.shoe(), 0.25], [() => t.shoe(), 0.25], [lying, 0.2], [() => t.pile('magazines', 4), 0.35], [() => t.mug(), 0.2]], child: [[rag, 0.8], [() => t.book(), 0.3], [() => t.shoe('#d8d4cb'), 0.25], [() => t.book(undefined, true), 0.35], [rag, 0.7]] }, list = by[kind] ?? [[news, 0.4], [three, 0.4], [rag, 0.8]];
  for (const [fn, w] of list) if (r.chance(0.25 + 0.65 * much)) { const s = aside(w); if (s) m.at(s, fn); }
  if (space.area > 7) for (const id of r.shuffle(kind === 'kitchen' ? ['trash_bag'] : kind === 'bedroom' || kind === 'child' ? ['laundry_basket_full', 'cardboard_box'] : ['cardboard_box', 'trash_bag', 'cardboard_box_taped', 'crates_dirty']).slice(0, space.area > 12 ? 2 : 1)) if (m.has(id) && r.chance(0.75 * much)) m.wall(id, { want: 'corner', gap: 0.05, rng: r });
}
/** Furnishes one room by what it is for and the state it is in. */
export function furnish(m: Room): void {
  if (typeof m.info.extra.furnish === 'function') { (m.info.extra.furnish as (q: Room) => void)(m); return; }
  if (m.state === 'abandoned') abandoned(m); else RECIPES[m.info.type]?.(m);
  if (m.state === 'birthday' && ['living', 'dining', 'kitchen'].includes(m.info.type)) { garlands(m, undefined, 0.28); for (let i = 0; i < 7; i++) { const e = m.r.pick(m.space.edges); m.hang(e, m.r.range(e.a + 0.2, e.b - 0.2), () => m.t.b.at(0, m.height - 0.32 - m.r.range(0, 0.5), 0.14, 0, () => m.t.balloon())); } }
  if (m.state === 'christmas' && m.info.type !== 'living' && m.chance(0.4)) garlands(m, ['#1f5a2a', '#a81e22'], 0.25);
  m.dirt(); untidy(m);
}
import { Matrix4 } from 'three/webgpu';
const tz = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z), leaning = (a: number) => new Matrix4().makeRotationZ(a);
