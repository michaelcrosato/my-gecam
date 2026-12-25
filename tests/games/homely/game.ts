// Two homes with seeds of their own: they must be the same in the finished file.
import { game } from 'gecam';

export default game({
  title: 'HOMELY', camera: 'vhs', date: '1994-06-21 20:40', controls: 'walk',
  build(g) { g.place.house({ at: [0, 0], seed: 'maple', street: false }); g.place.rowhouse({ at: [60, 0], seed: 'oak', street: false, cars: 0 }); g.player.walk({ at: [0, 14], facing: 0 }); g.cam.held('hand'); return {}; },
  update(g) { if (g.time > 2) g.end({ won: true }); },
  autopilot() {},
});
