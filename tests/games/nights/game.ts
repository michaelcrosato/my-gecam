import { game } from 'gecam';

/** A bit of everything that stays loaded or hangs in no scene: a wood in the rain, a cabin, a car, somebody, a torch and a gun. For the test that no world outlives its run. */
export default game({
  title: 'NIGHTS', camera: 'hi8', date: '1994-10-21 23:10', weather: 'rain', controls: 'shooter',
  build(g) {
    g.place.forest({ size: 90, seed: 3 }); g.place.cabin({ at: [0, -14], seed: 'nights' }); g.vehicles.add('sedan_us', { at: [6, 8], facing: 40 });
    const who = g.people.add('man_denim_jacket', { at: [1, 2], facing: 180, doing: 'guard' });
    g.player.walk({ at: [0, 9], facing: 0 }); g.player.torch = { on: true, battery: 1, drain: 0 }; g.weapons.give('pistol'); g.cam.held('hand'); g.cam.stamp('camcorder'); g.sound.ambience('forest_night'); g.ui.goal('Stay');
    g.after(0.4, () => { g.weapons.current; void who.say('Who is there?'); }); return { who };
  },
  update() {},
  autopilot(g, s, pad) { pad.lookAt(s.who); if (g.time > 0.8 && g.time < 0.83) pad.press('fire'); },
});
