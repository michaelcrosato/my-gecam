import { game } from 'gecam';

/** You are the cameraman: keep people in frame, be there when it happens. The tape is judged at the end. */
export default game({
  title: 'BIRTHDAY',
  subtitle: "Dad's new camcorder",
  camera: 'vhs', date: '1991-06-15 15:05', weather: 'broken', controls: 'camera',
  help: ['Keep the birthday boy in the picture.', 'Be close when something happens.'],
  hub: { about: 'A birthday party, a new camcorder, and you are the one who films it.' },
  words: {                                                              // for whoever translates it one day; the game itself stays in English
    brief: 'A home video of a birthday party in 1991, warm and a little clumsy. The player is the father with his new camcorder and never speaks; Danny is the birthday boy, Mom is his mother and talks to him the way mothers do. "One for the shelf" and "Mostly grass" judge the finished tape, gently.',
    names: ['Danny'],
  },

  build(g) {
    const home = g.place.house({ at: [0, 0], facing: 180, state: 'birthday' });
    g.player.walk({ at: home.spots.garden, facing: home.spots.table });
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.sound.ambience('suburb_day');
    const boy = g.people.add('boy_blue_sweater', { at: home.spots.table, name: 'Danny', mood: 'happy' }), mother = g.people.add('woman_cardigan', { at: home.spots.kitchen, name: 'Mom' });
    const s = { boy, mother, home, tape: 90, good: 0, moments: 0, now: null as null | { who: typeof boy; until: number; text: string } };
    g.ui.gauge('tape', () => Math.ceil(s.tape), { label: 'MIN', warn: (v) => v < 15 });
    const moment = (who: typeof boy, text: string) => { s.now = { who, until: g.time + 7, text }; g.ui.tell(text); };
    g.run(function* () {
      yield mother.say('Danny, look at Daddy! Wave!'); moment(boy, 'He waves'); yield boy.act('wave');
      yield mother.goTo(home.spots.table); moment(mother, 'The cake'); yield mother.say('Make a wish, sweetheart.', { mood: 'happy' });
      yield boy.goTo(home.spots.garden, { run: true }); moment(boy, 'He opens the big one'); yield boy.act('cheer'); yield 6;
      g.end({ won: s.moments >= 2, title: s.moments >= 2 ? 'ONE FOR THE SHELF' : 'MOSTLY GRASS', lines: [`${s.moments} of 3 moments on tape`], score: Math.round(s.good * 10) });
    });
    return s;
  },

  update(g, s, dt) {
    s.tape -= dt / 60;                                                  // minutes, as the camcorder counts them
    s.good += g.cam.shot(s.boy).score * dt;                             // how good the picture of him is, 0 to 1
    if (s.now) { if (g.cam.shot(s.now.who).score > 0.45) { s.moments++; g.log('caught', s.now.text); s.now = null; } else if (g.time > s.now.until) { g.log('missed', s.now.text); s.now = null; } }
  },

  autopilot(g, s, pad) {
    const who = s.now?.who ?? s.boy;
    if (g.player.position.distanceTo(who.position) > 3.5) pad.walkTo(who, { near: 3 }); else pad.vector('move', 0, 0);
    pad.lookAt(who);
  },
});
