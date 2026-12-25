import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** A road through farmland on a Sunday afternoon, filmed out of the windscreen. */
export default game({
  title: 'SUNDAY DRIVE', subtitle: 'Road test', camera: 'hi8', date: '1994-09-04 16:30', where: [40.2, -79.6], weather: 'hazy', controls: 'drive', seed: 6,
  build(g) {
    const road = g.place.countryRoad({ seed: 6, km: 4 }), car = new BoxCar(g, road.route, { at: 30, side: 1.5, kmh: 75 });
    g.cam.mount(car.object, [-0.34, 1.25, 0.1], { stiff: 0.6 });
    return { road, car };
  },
  update(_, s) { s.car.step(); },
  autopilot() {},
});
