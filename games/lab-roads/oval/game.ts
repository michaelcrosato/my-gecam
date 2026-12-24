import { game } from 'gecam';
import { BoxCar } from '../car.ts';

/** A Saturday race on a short oval, 1987. */
export default game({
  title: 'SHORT TRACK 400', subtitle: 'Road test', camera: 'betacam', date: '1987-04-12 14:20', where: [36.5, -82.2], weather: 'broken', controls: 'drive', seed: 2,
  build(g) {
    const road = g.place.raceTrack({ layout: 'oval' }), cars = [0, 1, 2, 3, 4].map((i) => new BoxCar(g, road.line, { at: i * 16 + (i % 2) * 4, side: (i % 3) - 1, kmh: 170, body: true, lamps: false }));
    road.lights = 'green';
    g.cam.trackside(road.route, cars[2].object);
    return { road, cars };
  },
  update(_, s) { for (const c of s.cars) c.step(); },
  autopilot() {},
});
