import { game } from 'gecam';

/** The open sea, for the start page: `--set shot=deck`, a trawler works its way into the evening; `heli`, the coast guard on its way; `dark`, the same trawler with its lamps on. */
export default game({
  title: 'HER LAST SEASON', subtitle: 'Off the cape, June 1993', camera: 'hi8', date: '1993-06-14 19:52', where: [44.2, -68.4], weather: 'broken', controls: ['walk', 'drive'], captions: false,
  words: { brief: 'A home video from a small fishing boat. Nobody speaks, nobody plays.', names: [] },
  build(g) {
    const shot = g.args['shot'] ?? 'deck'; if (shot === 'heli') { g.sky.time = '1993-06-14 11:20'; g.sky.weather = 'broken'; } if (shot === 'dark') { g.sky.time = '1993-06-14 20:58'; }
    g.place.sea({ waves: shot === 'heli' ? 0.8 : shot === 'dark' ? 1.5 : 1.7, toward: 160 });
    const trawler = g.vehicles.add('boat_fishing', { at: [0, 0], facing: 350, speed: 3.5 }), guard = g.vehicles.add('boat_rescue', { at: shot === 'heli' ? [-26, 70] : shot === 'dark' ? [13, 12] : [30, 34], facing: 350, speed: shot === 'dark' ? 3.5 : 12 });
    trawler.sails([[-60, -340], [-160, -700]], { knots: 7 }); guard.sails(shot === 'dark' ? [[-46, -330], [-150, -700]] : [[-10, -120], [-120, -420], [-300, -700]], { knots: shot === 'dark' ? 7 : 30 });
    trawler.driver = g.people.add('man_heavy_coat', { at: trawler.spot([0, 2]) }); guard.driver = g.people.add('man_down_jacket', { at: guard.spot([0, 0.4]) });
    const mate = g.people.add('man_hood_up', { at: trawler.spot([1.35, -2.9]), facing: 80, doing: 'lean_rail' }), second = g.people.add('man_denim_cap', { at: trawler.spot([-1, -0.6]), facing: 40 }), rower = g.people.add('man_grey_jacket', { at: guard.spot([0.5, 1.9]), facing: 350 });
    if (shot === 'heli') { g.cam.use('betacam'); g.cam.helicopter([guard, trawler], { height: 13, distance: 34 }); }
    else if (shot === 'dark') { g.player.walk({ at: guard.spot([-0.55, -0.4]), facing: 310 }); g.cam.held('shoulder'); trawler.lights = 'low'; trawler.fill = 1; }
    else { g.player.walk({ at: trawler.spot([-0.9, 0.9]), facing: 8 }); g.cam.held('hand'); g.cam.stamp('camcorder'); }
    g.run(function* () { yield 2; second.goTo(trawler.spot([-0.9, -3.6])); yield 4; mate.lookAt(guard); });
    return { trawler, guard };
  },
  update() {}, autopilot() {},
});
