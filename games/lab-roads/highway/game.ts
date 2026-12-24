import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** An empty desert highway, from a camera on the dashboard. */
export default game({
  title: 'ROUTE 40', subtitle: 'Road test', camera: 'dashcam', date: '1995-06-11 17:40', where: [34.8, -114.5], controls: 'drive', seed: 5,
  build(g) {
    const road = g.place.highway({ seed: 5, km: 14 });
    const car = new BoxCar(g, road.route, { at: 60, side: road.lane(1), kmh: 120 }), rival = new BoxCar(g, road.route, { at: 110, side: road.lane(0), kmh: 122, body: true, lamps: false });
    g.cam.mount(car.object, [0, 1.25, -0.2], { stiff: 0.7 });
    return { road, car, rival };
  },
  update(_, s) { s.car.step(); s.rival.step(); },
  autopilot() {},
});
