import { game } from 'gecam';

/** At night on the expressway with a camera beside your head: catch three rivals before the tape runs out. */
export default game({
  title: 'BAYSHORE',
  subtitle: 'Tokyo, 1993',
  camera: 'hi8', date: '1993-08-07 00:43', where: [35.6, 139.8], controls: 'drive',
  help: ['Flash your lights behind a rival to start a duel.', 'Get 200 metres ahead to win it.'],
  hub: { about: 'Three rivals on the Tokyo expressway, one night, and a camera beside your head.' },
  words: {                                                 // for whoever translates it; the game itself is written in English
    brief: 'A Japanese street-racing video of 1993: few words, loud capitals. The player drives and never speaks. A duel is a race between two cars, decided by the gap between them. "GT JP" and the like are the names of the rivals\' cars.',
    names: ['Bayshore', 'Tokyo'], notes: { gap: 'metres between the two cars', 'OUT OF TAPE': 'the cassette in the camcorder is full, and with it the game is over' },
  },

  build(g) {
    const road = g.place.expressway({ km: 14, seed: 4, tunnels: 3 }), start = road.route.at(0, road.lane(1));
    const car = g.vehicles.add('coupe_jp', { at: start.point, facing: start.heading, color: '#1b1d22', tune: { power: 1.6 } });
    g.vehicles.traffic(road.route, { perKm: 7, kmh: 90, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });
    g.player.drive(car);
    g.cam.views(car, ['driver', 'bumper', 'rear']); g.cam.stamp('camcorder');
    g.sound.ambience('highway', { gain: 0.3 });

    const s = { car, road, now: 0, duel: false, gap: () => 0, rivals: ['gt_jp', 'fastback_jp', 'sedan_eu'].map((id, i) => {
      const at = road.route.at(400 + i * 1700, 1), rival = g.vehicles.add(id, { at: at.point, facing: at.heading, tune: { power: 1.3 + i * 0.2 } });
      rival.driver = g.vehicles.follow(road.route, { kmh: 95, overtake: true, skill: 0.7 + i * 0.1 }); return rival;
    }) };
    s.gap = () => {                                        // metres to the rival of the moment, above 0 when he is behind
      const a = road.route.nearest(car.position).distance, b = road.route.nearest(s.rivals[Math.min(s.now, 2)].position).distance, L = road.route.length;
      return ((a - b + L * 1.5) % L) - L / 2;
    };
    g.ui.gauge('gap', () => (s.duel ? `${Math.round(s.gap())} m` : ''), {});
    g.ui.goal('Find the first rival');
    return s;
  },

  update(g, s) {
    const rival = s.rivals[s.now], d = s.gap();
    if (!s.duel && d > -45 && d < 5 && g.input.consume('headlights')) { s.duel = true; g.ui.caption('DUEL', rival.id.replace('_', ' ').toUpperCase(), { style: 'race' }); rival.driver = g.vehicles.follow(s.road.route, { kmh: 230 + s.now * 20, overtake: true, skill: 0.85 }); }
    if (s.duel && d > 200) { s.duel = false; s.now++; g.log('won duel', s.now); if (s.now === s.rivals.length) return g.end({ won: true, title: 'NOBODY LEFT', lines: [g.sky.time.slice(11)] }); g.ui.goal('Find the next one'); }
    if (s.duel && d < -300) { s.duel = false; g.ui.tell('Lost them. Catch up and flash again.'); }
    if (s.car.wrecked) g.end({ won: false, title: 'INTO THE WALL', lines: [`${s.now} of 3 duels`] });
    if (g.time > 600) g.end({ won: false, title: 'OUT OF TAPE', lines: [`${s.now} of 3 duels`] });
  },

  autopilot(g, s, pad) {
    pad.drive(s.road.route, { kmh: 260, skill: 0.95 });
    if (!s.duel && s.gap() > -40) pad.press('headlights');
  },
});
