import { game, THREE } from 'gecam';
import { SCENES } from './scenes.ts';
/** Small scenes to measure light in: --set scene=<name>. Used by tests/light.test.ts. */
export default game({
  title: 'LIGHT LAB', camera: 'betacam', date: '1991-03-02 23:00', controls: 'walk', weather: 'overcast', seed: 1,
  build(g) {
    const f = SCENES[g.args.scene ?? 'materials']; if (!f) throw new Error('no scene ' + g.args.scene);
    return { step: f(g, THREE) };
  },
  update(g, s) { s.step?.(g); },
  autopilot() {},
});
