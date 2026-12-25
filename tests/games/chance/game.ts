// The packer's own run comes to a street in Tokyo, where nothing grows. Players also come to a suburb, which must be inside with everything it may need.
// No other place may be named here, not even in a comment: the packer would keep its code for that, and the test in tools-pack.test.ts would see nothing.
import { game } from 'gecam';

export default game({
  title: 'CHANCE', camera: 'hi8', date: '1994-05-20 14:05', controls: 'walk', seed: 'each run',
  build(g) {
    const kind = g.seed === 1 ? 'tokyo' : 'suburb', street = g.place.street({ kind });
    g.player.walk({ at: street.path[3], facing: street.path[7] }); return { kind };
  },
  update(g, s) { if (g.time > 1) g.end({ won: true, title: s.kind.toUpperCase() }); },
  autopilot() {},
});
