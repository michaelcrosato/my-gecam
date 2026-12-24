import { game } from 'gecam';

/** Two rooms and a corridor: the autopilot walks through doors, and up the stairs of a row house. */
export default game({
  title: 'ROOMS TEST', controls: 'walk', date: '1990-11-24 14:10',
  build(g) {
    const flat = g.place.rooms({ plan: ['LLLLHKKKK\nLLLLHKKKK\nLLLLHKKKK\nHHHHHHHHH\nBBBBHWWWW\nBBBBHWWWW\nBBBBHWWWW'], seed: 'test', outside: 'none', windows: false });
    const row = g.place.rowhouse({ at: [60, 0], street: false, cars: 0, locked: false });
    g.player.walk({ at: flat.spots.living, facing: 180 });
    return { flat, row, stage: 0 };
  },
  update(g, s) {
    const goals = [s.flat.spots.kitchen, s.flat.spots.bedroom, s.row.spots.bedroom2];
    if (s.stage < 3 && g.player.position.distanceTo(goals[s.stage]) < 1.1) { g.log(`reached ${['kitchen', 'bedroom', 'upstairs'][s.stage]}`); s.stage++; if (s.stage === 2) g.player.warp(s.row.spots.living); }
    if (s.stage === 3) g.end({ won: true });
    if (g.time > 110) g.end({ won: false });
  },
  autopilot(g, s, pad) { pad.walkTo([s.flat.spots.kitchen, s.flat.spots.bedroom, s.row.spots.bedroom2][Math.min(2, s.stage)], { near: 0.9 }); },
});
