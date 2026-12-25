import { game } from 'gecam';

/** One place at a time, globalThis.pits says which: tests/buildings-doors.test.ts looks for hollows in it that one can get into on foot and not out of again. */
export default game({
  title: 'PITS', controls: 'walk', date: '1994-05-20 14:05',
  build(g) {
    const make = {
      main: () => g.place.street({ kind: 'main', length: 60, enter: 3, life: 0, cars: 0 }), rowhouses: () => g.place.street({ kind: 'rowhouses', length: 60, enter: 1, life: 0, cars: 0 }), suburb: () => g.place.street({ kind: 'suburb', length: 60, enter: 1, life: 0, cars: 0 }),
      tokyo: () => g.place.street({ kind: 'tokyo', length: 60, life: 0 }), desert: () => g.place.street({ kind: 'desert', length: 80, enter: 1, crossroads: true }), town: () => g.place.town({ length: 60, life: 0, cars: 0 }), desertTown: () => g.place.desertTown({ length: 80, houses: 2 }),
      shop: () => g.place.shop(), diner: () => g.place.diner(), office: () => g.place.office(), warehouse: () => g.place.warehouse(), gardenCentre: () => g.place.gardenCentre(), house: () => g.place.house({ cars: 0 }), ranch: () => g.place.house({ kind: 'ranch', cars: 0 }),
      house_alone: () => g.place.house({ street: false, cars: 0 }), house_without_garden: () => g.place.house({ garden: false, cars: 0 }), rowhouse: () => g.place.rowhouse({ cars: 0 }), rowhouse_alone: () => g.place.rowhouse({ street: false, cars: 0 }), cabin: () => g.place.cabin(),
    } as Record<string, () => any>;
    const p = make[(globalThis as any).pits ?? 'shop'](), start = (p.spots.start ?? p.spots.pavement ?? p.spots.street ?? p.spots.outside ?? p.spots.door).clone();
    g.player.walk({ at: start }); return { p, start, names: Object.keys(make), reach: (p.path ? p.path[0].distanceTo(p.path[p.path.length - 1]) / 2 + 40 : 45) as number, middle: (p.path ? p.path[p.path.length >> 1] : start).clone() };
  },
  update() {}, autopilot() {},
});
