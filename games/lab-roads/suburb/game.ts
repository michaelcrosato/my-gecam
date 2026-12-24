import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** A beltway through the suburbs, police-car camera. */
export default game({
  title: 'BELTWAY', subtitle: 'Road test', camera: 'dashcam', date: '1996-04-19 22:40', where: [39.3, -76.6], controls: 'drive', seed: 8,
  build(g) {
    const road = g.place.highway({ seed: 8, km: 12, scene: 'suburb', lanes: 3 }), car = new BoxCar(g, road.route, { at: 60, side: road.lane(1), kmh: 110 }), rival = new BoxCar(g, road.route, { at: 95, side: road.lane(1), kmh: 110, body: true, lamps: false });
    g.cam.mount(car.object, [0, 1.25, -0.2], { stiff: 0.7 });
    return { road, car, rival };
  },
  update(_, s) { s.car.step(); s.rival.step(); },
  autopilot() {},
});
