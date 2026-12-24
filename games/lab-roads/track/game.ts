import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** A Sunday race on television, 1991. */
export default game({
  title: 'GRAND PRIX', subtitle: 'Road test', camera: 'betacam', date: '1991-07-14 14:10', where: [49.3, 8.6], weather: 'broken', controls: 'drive', seed: 2,
  build(g) {
    const road = g.place.raceTrack({ layout: 'forest_ring' }), cars = [0, 1, 2].map((i) => new BoxCar(g, road.line, { at: i * 22, kmh: 200, body: true, lamps: false }));
    road.lights = 'red';
    g.cam.trackside(road.route, cars[1].object);
    return { road, cars };
  },
  update(_, s) { for (const c of s.cars) c.step(); },
  autopilot() {},
});
