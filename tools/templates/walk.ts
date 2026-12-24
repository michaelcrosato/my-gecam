import { game } from 'gecam';

export default game({
  title: 'THE LAST REEL',
  subtitle: 'Found in a car, Garrett County',
  camera: 'hi8',                       // vhs hi8 betacam dashcam onboard cctv film16 film16color
  date: '1994-10-21 23:10',            // clock on the tape; decides sun, moon and season (where: [latitude, longitude] says for which place)
  weather: 'hazy',                     // clear hazy broken overcast rain storm snow fog
  controls: 'walk',                    // walk shooter drive fly camera: finished controls for pad, keyboard + mouse and touch
  help: ['Find the three reels.', 'It hears you run.'],

  build(g) {                           // make the world; what you return is your state
    g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
    g.place.cabin({ at: [-20, -56], facing: 180 });
    g.player.walk({ at: [0, 44], facing: 0 });
    g.player.torch = { on: true, battery: 1, drain: 1 / 480 };
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.ui.gauge('light', () => g.player.torch.battery, { bar: true });
    g.sound.ambience('forest_night');
    g.ui.goal('Find the three reels');

    const s = { found: 0, reels: [[12, 18], [-9, -14], [-20, -44]].map(([x, z]) => g.props.add('film_reel', { at: [x, z] })), hunter: g.people.add('creature_tall', { at: [-60, -60], health: 1e9 }) };
    for (const reel of s.reels) g.player.usable(reel, { label: 'Take the reel', use() {
      g.world.remove(reel); s.found++; g.sound.play('tape_insert'); g.log('reel', s.found);
      g.ui.goal(s.found < 3 ? `${3 - s.found} left` : 'Back to the car');
    } });
    g.run(function* () {               // a sequence: yield seconds, a condition, or anything that finishes
      yield () => s.found === 1; g.sound.play('branch_snap', { at: [-30, -20], gain: 1.5 }); g.player.fear = 0.7;
      yield () => s.found === 2; yield 12; s.hunter.follow(g.player, { distance: 1 });
    });
    return s;
  },

  update(g, s) {                       // rules, 60 times a second
    const d = s.hunter.position.distanceTo(g.player.position);
    if (d < 7) g.cam.glitch(1 - d / 7);
    if (g.player.speed > 3.5 && g.rng.chance(1 / 240)) s.hunter.goTo(g.player.position, { run: true });   // it hears you run
    if (d < 1.4) g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 3 reels`] });
    if (s.found === 3 && g.player.position.z > 41) g.end({ won: true, title: 'YOU MADE IT OUT' });
  },

  autopilot(g, s, pad) {               // plays with the same buttons a player has: title screen, tests and `play` use it
    const next = s.reels.find((r) => r.parent);
    if (!next) return void pad.walkTo([0, 44], { run: true });
    if (pad.walkTo(next, { near: 1.3, run: s.found === 2 }) && pad.lookAt(next)) pad.press('interact');
  },
});
