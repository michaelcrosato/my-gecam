import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** A Japanese pass road at night, filmed from beside the driver's head. */
export default game({
  title: 'TOUGE', subtitle: 'Road test', camera: 'vhs', date: '1992-10-17 01:20', where: [35.2, 139], controls: 'drive', seed: 3,
  build(g) {
    const road = g.place.mountainRoad({ seed: 3, km: 6 });
    const car = new BoxCar(g, road.route, { at: 60, side: -1.55, kmh: 72 }), rival = new BoxCar(g, road.route, { at: 84, side: -1.4, kmh: 72, body: true, lamps: false });
    g.cam.mount(car.object, [0.34, 1.2, 0.1], { stiff: 0.7 });
    return { road, car, rival };
  },
  update(_, s) { s.car.step(); s.rival.step(); },
  autopilot() {},
});
