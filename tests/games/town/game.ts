import { game } from 'gecam';

/** A desert town to fight in, for the tests: nothing happens by itself. */
export default game({ title: 'TOWN TEST', controls: 'walk', date: '1991-02-26 10:20', build(g) { const t = g.place.desertTown({ length: 100, crossroads: true, houses: 3 }); g.player.walk({ at: t.path[1], facing: t.path[4] }); return { t }; }, autopilot() {} });
