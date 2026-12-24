import { game } from 'gecam';

/**
 * The bot walks from outside into every room of a building, and to every place outdoors that has a name, with nothing but its buttons.
 * All outer doors are locked, so it has to kick one in. What it cannot reach is written to the log.
 * Which building: globalThis.visit = 'house', set before the game begins (default: the row house).
 */
export default game({
  title: 'VISITS', controls: 'walk', date: '1994-05-20 14:05',
  build(g) {
    const make = {
      rowhouse: () => g.place.rowhouse({ cars: 0 }), house: () => g.place.house({ cars: 0 }), ranch: () => g.place.house({ kind: 'ranch', cars: 0 }), birthday: () => g.place.house({ state: 'birthday', cars: 0 }),
      cabin: () => g.place.cabin(), shop: () => g.place.shop(), diner: () => g.place.diner(), office: () => g.place.office(), warehouse: () => g.place.warehouse(), gardenCentre: () => g.place.gardenCentre(),
      mud1: () => g.place.desertTown({ length: 80, houses: 2 }).houses.house1 as any, mud2: () => g.place.desertTown({ length: 80, houses: 2 }).houses.house2 as any,
      row1: () => g.place.street({ kind: 'rowhouses', length: 70, enter: 1, life: 0 }).houses.house1 as any, suburb1: () => g.place.street({ kind: 'suburb', length: 80, enter: 1, life: 0 }).houses.house1 as any,
      rooms: () => g.place.rooms({ plan: 'LLLLLKKK\nLLLLLKKK\nLLLLHHHH\nBBBBHWWW\nBBBBHWWW\nBBBBHWWW' }),
    } as Record<string, () => ReturnType<typeof g.place.rowhouse>>;
    const name = ((globalThis as any).visit as string) ?? 'rowhouse', b = make[name](), rooms = Object.keys(b.rooms), outside = b.doors.filter((d) => d.rooms.includes('outside'));
    const start = (b.spots.street ?? b.spots.clearing ?? b.spots.outside ?? b.spots.pavement ?? b.spots.door).clone(), strength = outside.map((d) => Math.max(1, d.strength));
    const goals = [...rooms, ...Object.keys(b.spots).filter((k) => !rooms.includes(k) && !/table|bed$|counter|desk|^bed/.test(k) && !b.spots[k].equals(start))];
    g.player.walk({ at: start, facing: b.spots.door });
    return { b, name, goals, start, outside, strength, at: -1, since: 0, missed: [] as string[] };
  },
  update(g, s) {
    const goal = s.goals[s.at], f = (v: { toArray(): number[] }) => v.toArray().map((x) => x.toFixed(1)).join(',');
    const there = goal && g.player.position.distanceTo(s.b.spots[goal]) < 1.25, late = g.time - s.since > 100;
    if (goal && !there && !late) return;
    if (goal) {
      if (there) g.log(`${s.name}: reached ${goal} in ${(g.time - s.since).toFixed(1)} s`);
      else { s.missed.push(goal); g.log(`${s.name}: NOT REACHED ${goal} at ${f(s.b.spots[goal])}, stopped at ${f(g.player.position)} in ${s.b.roomAt(g.player.position) ?? 'the open'}, way ${g.world.path(g.player.position, s.b.spots[goal]).slice(0, 6).map(f).join(' > ')}`); }
    }
    if (++s.at >= s.goals.length) return g.end({ won: !s.missed.length, title: s.missed.length ? 'NOT EVERYWHERE' : 'EVERYWHERE', lines: s.missed });
    // Everything as it was: shut, locked, and back outside.
    for (const d of s.b.doors) d.close(0.05);
    s.outside.forEach((d, i) => { d.broken = false; d.locked = true; d.strength = s.strength[i]; });
    g.player.warp(s.start); s.since = g.time;
  },
  autopilot(g, s, pad) { if (s.goals[s.at]) pad.walkTo(s.b.spots[s.goals[s.at]], { near: 0.9 }); },
});
