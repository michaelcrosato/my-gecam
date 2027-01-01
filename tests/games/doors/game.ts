import { game } from 'gecam';
import { Vector3 } from 'three/webgpu';

/**
 * Past and through the outer doors of a building with a real body and nothing but the autopilot's buttons: from many places before and behind every door
 * to many others. Whoever does not get on for a while is written to the log, with the place where he hangs.
 * globalThis.doors = { of: 'shop', state: 'as built' | 'shut' | 'locked' | 'open', filmed: false, run: false, every: 1 }, set before the game begins.
 * With `all`: through every door inside as well, between all doors of a room and from room to room; `clutter` and `seed` go to the building. `turned`: so often whoever films has
 * walked round him before each way. `idle`: no ways at all, the tests ask the building themselves.
 */
export default game({
  title: 'DOORS', controls: 'walk', date: '1994-05-20 14:05', assets: ['creature_tall', 'key_ring', 'crate_wood'],
  build(g) {
    const o = { of: 'shop', state: 'as built', filmed: false, run: false, every: 1, all: false, turned: 0, idle: false, ...(globalThis as any).doors } as { of: string; state: string; filmed: boolean; run: boolean; every: number; all: boolean; turned: number; idle: boolean; clutter?: number; seed?: string; time?: string; opens?: boolean }, own = { ...(o.opens ? { opens: true } : {}), ...(o.clutter !== undefined ? { clutter: o.clutter } : {}), ...(o.seed ? { seed: o.seed } : {}) };
    const main = (open: 'shop' | 'diner' | 'office') => g.place.street({ kind: 'main', length: 60, open: [open], life: 0, cars: 0 }).houses[open];
    const make = {
      shop: () => g.place.shop(own), diner: () => g.place.diner(own), office: () => g.place.office(own), warehouse: () => g.place.warehouse(own), gardenCentre: () => g.place.gardenCentre(own),
      house: () => g.place.house({ kind: 'colonial', street: !o.all, cars: 0, ...own }), ranch: () => g.place.house({ kind: 'ranch', street: !o.all, cars: 0, ...own }), rowhouse: () => g.place.rowhouse({ street: !o.all, cars: 0, ...own }), squat: () => g.place.rowhouse({ state: 'squalid', street: !o.all, cars: 0, ...own }), cabin: () => g.place.cabin({ state: 'lived_in', ...own }), ruin: () => g.place.cabin(own),
      flat: () => g.place.rooms({ plan: 'LLLLLKKK\nLLLLLKKK\nLLLLHHHH\nBBBBHWWW\nBBBBHCCC\nBBBBHCCC', ...own }),
      shop_in_a_street: () => main('shop'), diner_in_a_street: () => main('diner'), office_in_a_street: () => main('office'),
    } as Record<string, () => ReturnType<typeof g.place.shop>>;
    if (o.time) g.sky.time = o.time;
    const b = make[o.of](), sealed = new Set(b.doors.filter((d) => d.locked && d.strength === 0)), out = b.doors.filter((d) => d.rooms.includes('outside') && !sealed.has(d)), legs: { door: number; what: string; from: Vector3; to: Vector3 }[] = [];
    for (const d of b.doors) { if (sealed.has(d)) continue; if (o.all) d.locked = false; if (o.state === 'as built') continue; d.locked = false; if (o.state === 'open') d.open(0.05); else d.close(0.05); }
    g.player.walk({ at: b.spots.door, facing: b.views.door, ...(o.filmed ? { as: 'man_checked_shirt' } : {}) });
    if (o.filmed) g.cam.film(g.player.person!, { style: 'news', side: 'front', distance: 2.7 });
    return { b, o, out, sealed, legs, at: -1, since: 0, limit: 0, held: { at: new Vector3(), since: 0 }, set: false, done: 0, bad: [] as string[] };
  },
  update(g, s) {
    if (s.o.idle) return; const f = (v: Vector3) => `${v.x.toFixed(2)}, ${v.z.toFixed(2)}`, p = g.player;
    if (!s.set) { // after a few steps, when all doors stand as they should
      if (g.time < 0.3) return; s.set = true; if (s.o.state === 'locked') for (const d of s.out) { d.locked = true; d.strength = 'never'; }
      const still = new Vector3(), down = new Vector3(0, -1, 0);
      /** Room for a whole body on the floor: nothing over it, nothing that pushes it away. */
      const free = (q: Vector3) => { if (g.world.ray(q.clone().setY(q.y + 1.9), down, 1.8, { people: false })) return false; const h = { position: q.clone(), velocity: still.set(0, 0, 0), radius: 0.27, height: 1.78 }; for (let i = 0; i < 3; i++) g.world.walk(h, 1 / 60); return Math.hypot(h.position.x - q.x, h.position.z - q.z) < 0.03 && Math.abs(h.position.y - q.y) < 0.12; };
      const path = (from: Vector3, to: Vector3) => { const w = g.world.path(from, to), e = w[w.length - 1], q = [from, ...w]; return { there: !!e && Math.hypot(e.x - to.x, e.z - to.z) < 0.35 && Math.abs(e.y - to.y) < 0.9, long: w.reduce((l, p, k) => l + p.distanceTo(q[k]), 0) }; };
      if (s.o.all) {
        const rooms = Object.values(s.b.rooms), add = (door: number, what: string, from: Vector3, to: Vector3, must: boolean) => { const w = path(from, to); if (w.there) s.legs.push({ door, what, from, to }); else if (must) { const q = `${s.o.of} door ${door} ${what}: NO WAY from ${f(from)} to ${f(to)}`; s.bad.push(q); g.log(q); } };
        s.b.doors.forEach((d, i) => { if (s.sealed.has(d)) return; add(i, `through ${d.rooms.join('>')}`, d.sides[0], d.sides[1], true); add(i, `back ${d.rooms.join('<')}`, d.sides[1], d.sides[0], true); });
        for (const r of rooms) { const sides = s.b.doors.map((d, i) => ({ i, at: d.rooms.includes(r.name) && !s.sealed.has(d) ? d.sides[d.rooms[0] === r.name ? 0 : 1] : null })).filter((q) => q.at); for (const p of sides) { add(p.i, `to the middle of ${r.name}`, p.at!, r.at, true); for (const q of sides) if (p !== q) add(p.i, `to door ${q.i} in ${r.name}`, p.at!, q.at!, true); } }
        for (const p of rooms) for (const q of rooms) if (p !== q && path(p.at, q.at).long < 9) add(-1, `${p.name} to ${q.name}`, p.at, q.at, false);
      } else s.out.forEach((d, i) => {
        const o = s.b.roomAt(d.sides[0]) ? 1 : 0, n = d.sides[o].clone().sub(d.sides[1 - o]).setY(0).normalize(), t = new Vector3(-n.z, 0, n.x), at = (a: number, c: number) => { const q = d.position.clone().addScaledVector(n, a).addScaledVector(t, c); q.y = g.world.ground(q.x, q.z, d.position.y + 0.4).y; return q; };
        const good = (list: [number, number][], inside: boolean) => list.map(([a, c]) => at(a, c)).filter((q) => Math.abs(q.y - d.position.y) < (inside ? 0.2 : 1.2) && !!s.b.roomAt(q) === inside && free(q));
        const before = good([[0.42, -0.25], [0.42, 0.25], [0.6, 0], [0.5, -2.6], [0.5, 2.6], [0.55, -1.3], [0.55, 1.3], [0.9, 0], [1.4, -3.4], [1.4, 3.4], [2.6, -1.2], [2.6, 1.2], [4, 0], [4, -4], [4, 4]], false), behind = good([[-0.42, -0.25], [-0.42, 0.25], [-0.6, 0], [-0.55, -0.55], [-0.55, 0.55], [-0.9, 0], [-0.8, -1.2], [-0.8, 1.2], [-2, 0], [-2.2, -1.6], [-2.2, 1.6], [-3.4, 0.4]], true);
        const go = (what: string, from: Vector3, to: Vector3) => { const w = g.world.path(from, to), e = w[w.length - 1]; if (!e || Math.hypot(e.x - to.x, e.z - to.z) > 0.35 || from.distanceTo(to) < 1.2) return; let l = 0, q = from; for (const k of w) { l += q.distanceTo(k); q = k; } if (l < from.distanceTo(to) * 3 + 6) s.legs.push({ door: i, what, from, to }); };
        for (const a of before) for (const c of before) if (a !== c) go('past', a, c);
        if (s.o.state !== 'locked') for (const a of before) for (const c of behind) { go('in', a, c); go('out', c, a); }
      });
      s.legs = s.legs.filter((_, i) => i % s.o.every === 0); g.log(`${s.o.of}: ${s.legs.length} ways ${s.o.all ? 'through' : 'round'} ${s.o.all ? s.b.doors.length : s.out.length} doors`);
    }
    const l = s.legs[s.at];
    if (l) {
      if (Math.hypot(p.position.x - s.held.at.x, p.position.z - s.held.at.z) > 0.4) s.held = { at: p.position.clone(), since: g.time };
      const there = Math.hypot(p.position.x - l.to.x, p.position.z - l.to.z) < 0.65 && Math.abs(p.position.y - l.to.y) < 1, hangs = g.time - s.held.since > 3.6, late = g.time > s.limit;
      if (!there && !hangs && !late) return;
      s.done++; if (!there) { const d = s.b.doors.slice().sort((x, y) => x.position.distanceTo(p.position) - y.position.distanceTo(p.position))[0], q = `${s.o.of} door ${l.door} ${l.what}: ${hangs ? 'HANGS' : 'LATE'} at ${f(p.position)} (${s.b.roomAt(p.position) ?? 'outside'}), from ${f(l.from)} to ${f(l.to)}; the door beside him ${Math.round(d.angle)} degrees open${d.moving ? ' and moving' : ''}, his way ${g.world.path(p.position, l.to).slice(0, 5).map(f).join(' > ')}`; s.bad.push(q); g.log(q); }
    }
    const n = s.legs[++s.at]; if (!n) return g.end({ won: !s.bad.length, title: s.bad.length ? 'NOT EVERYWHERE' : 'EVERYWHERE', lines: [`${s.done} ways`] });
    let len = 0, q = n.from; for (const k of g.world.path(n.from, n.to)) { len += q.distanceTo(k); q = k; }
    p.warp(n.from, g.rng.range(0, 360)); if (s.o.turned) (p as any).view += 360 * s.o.turned; s.held = { at: n.from.clone(), since: g.time }; s.limit = g.time + 6 + len * 1.6;
  },
  autopilot(g, s, pad) { const l = s.legs[s.at]; if (l) pad.walkTo(l.to, { near: 0.6, run: s.o.run }); },
});
