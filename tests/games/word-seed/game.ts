import { game } from 'gecam';

/** For tests/tools-pack.test.ts: land with a word as its seed and nothing built on it, and a place that is only named in `assets`, as the engine itself advises. */
export default game({
  title: 'WORD SEED', camera: 'vhs', date: '1994-06-18 15:30', controls: 'walk', assets: ['place:park'],
  build(g) {
    g.place.forest({ size: 60, seed: 'maple' }); g.player.walk({ at: [0, 20] }); g.cam.held('hand'); return {};
  },
  update(g) { if (g.time > 3) g.end({ won: true, title: 'THROUGH' }); },
  autopilot(_g, _s, pad) { pad.walkTo([0, 0]); },
});
