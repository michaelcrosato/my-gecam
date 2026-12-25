import { game } from 'gecam';

/** A mistake as games make it: half a second into the run it waits in a loop for something that only happens once the loop is over. tests/tools-stuck.test.ts looks for the message. */
let rounds = 0;
export default game({
  title: 'ENDLESS TEST', controls: 'walk', date: '1994-05-20 14:05',
  build() {}, autopilot() {},
  update(g) {
    if (g.time > 0.5) while (g.time < 1) rounds++;
  },
});
