import { game } from 'gecam';

/** On foot with a camcorder: find three reels in the woods while something listens. Change the place, the things, the threat. */
export default game({
  title: 'THE LAST REEL',
  subtitle: 'Found in a car, Garrett County',
  camera: 'hi8', date: '1994-10-21 23:10', weather: 'hazy', controls: 'walk',
  help: ['Find the three reels.', 'It hears you run.'],

  build(g) {
    g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
    g.place.cabin({ at: [-20, -52], facing: 20 });
    g.player.walk({ at: [0, 44], facing: 0 });
    g.player.torch = { on: true, battery: 1, drain: 1 / 480 };
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.ui.gauge('light', () => g.player.torch.battery, { bar: true });
    g.sound.ambience('forest_night');
    g.ui.goal('Find the three reels');

    const s = { found: 0, reels: [[12, 18], [-9, -14], [-20, -45]].map(([x, z]) => g.props.add('film_reel', { at: [x, z] })), hunter: g.people.add('creature_tall', { at: [-60, -60], health: 1e9 }), noise: 0 };
    for (const reel of s.reels) g.player.usable(reel, { label: 'Take the reel', use() {
      g.world.remove(reel); s.found++; g.sound.play('tape_insert'); g.log('reel', s.found);
      g.ui.goal(s.found < 3 ? `${3 - s.found} left` : 'Back to the car');
    } });
    g.run(function* () {                                   // the night gets worse with every reel
      yield () => s.found === 1; g.sound.play('branch_snap', { at: [-30, -20], gain: 1.5 }); g.player.fear = 0.7;
      yield () => s.found === 2; s.hunter.follow(g.player, { distance: 1 });
    });
    return s;
  },

  update(g, s, dt) {
    const d = s.hunter.position.distanceTo(g.player.position);
    if (d < 7) g.cam.glitch(1 - d / 7);
    s.noise = Math.max(0, s.noise + (g.player.speed > 3 ? dt : -dt * 0.4));
    if (s.noise > 5) { s.noise = 0; s.hunter.goTo(g.player.position, { run: true }); g.player.fear = 1; }
    if (d < 1.4) g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 3 reels`] });
    if (s.found === 3 && g.player.position.z > 41) g.end({ won: true, title: 'YOU MADE IT OUT' });
  },

  autopilot(g, s, pad) {
    const next = s.reels.find((r) => r.parent);
    if (!next) return void pad.walkTo([0, 44], { run: s.noise < 3 });
    if (pad.walkTo(next, { near: 1.3 }) && pad.lookAt(next)) pad.press('interact');
  },
});
