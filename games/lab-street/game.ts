import { game } from 'gecam';

/** Houses and streets from outside, by day. */
export default game({
  title: 'STREET', camera: 'vhs', date: '1991-06-15 15:05', weather: 'broken', controls: 'walk',
  build(g) {
    const home = g.place.house({ at: [0, 0], facing: 180, state: 'birthday' });
    const shots: [[number, number, number], [number, number, number]][] = [[[7, 1.6, 17], [-1, 2.2, 3]], [[-8, 1.6, 20], [20, 1.5, 21]], [[-4, 1.5, -15], [1.5, 0.9, -8]], [[3, 1.6, -7], [-3, 1, -14]]];
    const show = (i: number) => g.cam.cut(() => g.cam.tripod(...shots[i]));
    show(0);
    g.run(function* () { for (let i = 1; i < shots.length; i++) { yield 2; show(i); } });
    return { home };
  },
  autopilot() {},
});
