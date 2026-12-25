// The autopilot sees very little of this game. A player meets the rest: rain, a man with a gun, a mine, a torch, and a second part somewhere else.
import { game } from 'gecam';

export default game({
  title: 'UNSEEN', camera: 'vhs', date: '1994-10-21 14:20', controls: 'shooter', seed: 'each run',
  build(g) {
    const three = g.from?.part === 3, two = g.from?.part === 2, house = three ? g.place.rooms({ at: [0, -14], seed: 'cellar' }) : two ? g.place.diner({ at: [0, -14], seed: 'route 9' }) : g.place.cabin({ at: [0, -14] });
    g.player.walk({ at: [0, 6], facing: 0 }); g.cam.held('chest');
    const man = g.people.add('man_denim_cap', { at: [3, 0], facing: 180 });
    if (!g.auto) g.run(function* () {
      yield 1; g.sky.change('rain', 1); man.fight({ against: g.player });
      yield 1; g.weapons.blast(g.world.point([-8, -2]), 0.6);
      yield 1; g.player.torch.on = true;
      yield 1; g.end({ won: true, title: 'ALL SEEN' });
    });
    return { house, man, passed: 0 };
  },
  update(g, s) {
    if (!g.auto) return;
    if (!g.from && g.time > 0.5 && s.passed < 1) { s.passed = 1; g.checkpoint('The diner', { part: 2 }); }
    if (!g.from && g.time > 1 && s.passed < 2) { s.passed = 2; g.checkpoint('The cellar', { part: 3 }); }
    if (g.time > 1.2) g.end({ won: true });
  },
  autopilot() {},
});
