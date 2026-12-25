import { game, THREE } from 'gecam';

/**
 * Streets by day and by night, for looking at: `gecam shot tests/labs/street --at 1.7,3.7,...`, two seconds for each view.
 * 0 s birthday garden and front, 6 s main street with life, 10 s desert town (street, gunner's window), then the same row houses
 * and main street by night from 16 s.
 */
export default game({
  title: 'STREETS', camera: 'betacam', controls: 'walk', date: '1990-06-16 15:10', weather: 'broken',
  build(g) {
    const home = g.place.house({ at: [0, 0], state: 'birthday' }), main = g.place.street({ kind: 'main', at: [600, 0], facing: 90, length: 120, enter: 2, life: 0.7 }), town = g.place.desertTown({ at: [0, 700], facing: 90, length: 110 }), row = g.place.street({ kind: 'rowhouses', at: [600, 700], facing: 90, length: 90, enter: 1 });
    type V = InstanceType<typeof THREE.Vector3>;
    const up = (p: V, h: number) => p.clone().setY(p.y + h), look = (p: V, heading: number, h = 1.4) => { const a = (heading * Math.PI) / 180; return new THREE.Vector3(p.x + Math.sin(a) * 5, p.y + h, p.z - Math.cos(a) * 5); };
    const from = (o: { spots: Record<string, V>; views: Record<string, number> }, s: string): [V, V] => [up(o.spots[s], 1.6), look(o.spots[s], o.views[s])], along = (p: V[], a: number, b: number, side: number): [V, V] => { const d = p[8].clone().sub(p[0]).normalize(); return [up(p[a], 1.65).add(new THREE.Vector3(-d.z * side, 0, d.x * side)), up(p[b], 2.4)]; };
    const h1 = town.houses.house1, gun = h1.windows.find((w) => w.open && w.level === 1)!;
    const shots: [V, V][] = [
      [up(home.spots.garden, 1.55), up(home.spots.table, 0.9)], from(home, 'street'), from(home, 'kitchen'),
      along(main.path, 2, 6, 7), from(main.houses.diner, 'entry'),
      along(town.path, 1, 5, -1.5), [up(gun.at, 1.5), look(gun.at, gun.facing, 0.4)], [up(town.lanes[1][2], 1.65), up(town.lanes[1][7], 1.6)],
      along(row.path, 2, 7, 5), [up(row.houses.house1.spots['street' in row.houses.house1.spots ? 'street' : 'door'], 1.6), up(row.houses.house1.door().position, 1.4)], from(row.houses.house1, 'living'), along(main.path, 2, 6, 7), from(home, 'street'),
    ];
    g.cam.cut(() => g.cam.tripod(...shots[0]));
    g.run(function* () { for (let i = 1; i < shots.length; i++) { yield 2; if (i === 8) g.sky.time = '1990-06-16 22:50'; g.cam.cut(() => g.cam.tripod(...shots[i])); } });
    return {};
  },
  autopilot() {},
});
