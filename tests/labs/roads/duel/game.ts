import { game } from 'gecam';

/** Flat out on the bay route: long straights, bends of 700 metres and more, two tuned cars at 280 km/h. */
export default game({
  title: 'WANGAN', subtitle: 'Road test', camera: 'hi8', date: '1993-08-07 02:10', where: [35.6, 139.8], controls: 'drive', seed: 4,
  build(g) {
    const road = g.place.expressway({ km: 20, seed: 4, tunnels: 3, bends: 'sweeping' }), put = (id: string, d: number, lane: number, power: number, color: string) => { const p = road.route.at(d, road.lane(lane)); return g.vehicles.add(id, { at: p.point, facing: p.heading, color, tune: { power } }); };
    const car = put('coupe_jp', 20, 1, 1.75, '#1b1d22'), rival = put('gt_jp', 62, 2, 1.6, '#b8bcc0');
    car.driver = g.vehicles.follow(road.route, { kmh: 290, skill: 0.95 }); rival.driver = g.vehicles.follow(road.route, { kmh: 285, skill: 0.95 });
    g.vehicles.traffic(road.route, { perKm: 3, kmh: 95 }); g.cam.mount(car, 'driver');
    return { road, car, rival };
  },
  update() {},
  autopilot() {},
});
