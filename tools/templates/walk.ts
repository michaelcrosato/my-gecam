import { game } from 'gecam';

export default game({
  title: 'THE LAST REEL',
  subtitle: 'Found in a car, Garrett County',
  camera: 'hi8',                       // vhs hi8 betacam dashcam onboard cctv film16 film16color
  // faces: 'shown',                   // the tape hides faces, as television did with people it had not asked: 'blocks' by itself, or 'soft' 'dot' 'bar'. A report shows them
  date: '1994-10-21 23:10',            // clock on the tape; decides sun, moon and season (where: [latitude, longitude] says for which place)
  weather: 'hazy',                     // clear hazy broken overcast rain storm snow fog
  controls: 'walk',                    // walk shooter drive fly camera: finished controls for pad, keyboard + mouse and touch. none: only watched
  help: ['Find the three reels.', 'It hears you run, and it sees your light.', 'When it comes: light out, step aside, keep low, wait.'],
  hub: { about: 'Three reels in a wood at night, and something that hears you.' },   // friends play it side by side on 52in1.com and see each other as ghosts: that is all it takes
  words: {                             // for whoever translates it: tone, who talks to whom, jokes explained; the game itself is written in English
    brief: 'Found footage, short and dry, meant to frighten. Somebody nobody ever sees, a man or a woman, is alone in a wood at night with a camcorder. "It" is a creature without a name.',
    names: ['Garrett County'],         // people, places, invented things
  },

  build(g) {                           // make the world; what you return is your state
    g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }] });
    g.place.cabin({ at: [-20, -56], facing: 180 });
    g.player.walk({ at: [0, 44], facing: 0 });
    g.player.torch = { on: true, battery: 1, drain: 1 / 480, at: 'camera' };
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.ui.gauge('light', () => g.player.torch.battery, { bar: true });
    g.sound.ambience('forest_night');
    g.sky.moonlight = 20;              // with the light out one still makes out trunks against the sky; 9 without this line, 1 is nature: black
    g.ui.goal('Find the three reels');

    const hunt = g.people.add('creature_tall', { at: [-60, -60] }).stalk(g.player, { patience: 0.7, rest: 30 });   // comes from tree to tree, stands still when you look
    const s = { found: 0, hide: 0, hunt, reels: [[12, 18], [-9, -14], [-20, -44]].map(([x, z]) => g.props.add('film_reel', { at: [x, z] })) };
    for (const reel of s.reels) g.player.usable(reel, { label: 'Take the reel', use() {
      g.world.remove(reel); s.found++; g.sound.play('tape_insert'); g.log('reel', s.found);
      g.ui.goal(s.found < 3 ? `${3 - s.found} left` : 'Back the way you came');
    } });
    hunt.on('caught', () => g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 3 reels`] }));
    g.run(function* () {               // a sequence: yield seconds, a condition, or anything that finishes
      yield () => s.found === 1; g.sound.play('branch_snap', { at: [-30, -20], gain: 1.5 }); g.player.fear = 0.7;
      yield () => s.found === 3; g.sound.play('creature_scream', { at: [-20, -70] });
    });
    return s;
  },

  update(g, s) {                       // rules, 60 times a second
    if (s.hunt.distance < 8) g.cam.glitch(1 - s.hunt.distance / 8);
    if (s.found === 3 && g.player.position.z > 41) g.end({ won: true, title: 'YOU MADE IT OUT' });
    g.standing(s.found, 'reels');      // how far one is: what counts beside the others there
  },

  autopilot(g, s, pad) {               // plays with the same buttons a player has: title screen, tests and `play` use it
    if (s.hunt.state === 'hunts' || (g.time < s.hide && s.hunt.distance < 14)) s.hide = Math.max(s.hide, g.time + 3);
    const hide = g.time < s.hide, next = s.reels.find((r) => r.parent);
    if (g.player.torch.on === hide) pad.press('light');
    if (hide) { pad.set('crouch', true); if (s.hunt.state === 'hunts' && s.hunt.distance > 5) pad.vector('move', 1, 0); return; }
    if (!next) return void pad.walkTo([0, 44], { run: true });
    if (pad.walkTo(next, { near: 1.3 }) && pad.lookAt(next)) pad.press('interact');
  },
});
