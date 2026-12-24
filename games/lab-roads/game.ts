import { game } from 'gecam';
import { BoxCar } from './car.ts';

/** Tokyo's expressway at night with a camera beside the driver's head: 280 km/h through tunnels, city and bay. */
export default game({
  title: 'C1', subtitle: 'Road test', camera: 'onboard', date: '1993-08-07 00:43', where: [35.6, 139.8], controls: 'drive', seed: 4,
  build(g) {
    const road = g.place.expressway({ seed: 4, km: 16, tunnels: 3 }), first = road.tunnels[0]?.from ?? 900;
    const car = new BoxCar(g, road.route, { at: first - 520, side: road.lane(1), kmh: 280 }), rival = new BoxCar(g, road.route, { at: first - 470, side: road.lane(2), kmh: 281, body: true, lamps: false });
    g.cam.mount(car.object, [0.34, 1.2, 0.1], { stiff: 0.7 });
    return { road, car, rival };
  },
  update(_, s) { s.car.step(); s.rival.step(); },
  autopilot() {},
});
