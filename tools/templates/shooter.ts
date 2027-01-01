import { game, type Person } from 'gecam';

/** First through the door, filmed by a camera on your chest: shout, cuff them, bring them out, and do not shoot the wrong people. */
export default game({
  title: 'SEARCH WARRANT',
  subtitle: 'Vest camera, unit 14',
  camera: 'vhs', date: '1996-12-14 23:41', controls: 'shooter',
  actions: { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout', mode: 'foot' } },                       // mode: on foot only. In a car H is the horn, should there be one
  help: ['Shout {shout}: most people give up when they are told to, some need a gun pointed at them.', 'Hold {interact} beside them to cuff. Ruiz takes them out.', 'Not everybody in there is armed.'],
  hub: { about: 'First through the door with a camera on your chest: shout, cuff them, bring them out alive.' },
  words: {                                                                                       // for whoever translates it; the game itself is written in English
    brief: 'The tape of a police camera, serious and terse. The player is a police officer, a man; Ruiz, a man, is his partner. Rose is slow to understand, Dale runs away, Kurt may have a gun. What is shouted at them is what real police shout.',
    names: ['Ruiz', 'Rose', 'Dale', 'Kurt'], notes: { Shout: 'a verb: he shouts an order at the people in the room' },
  },

  build(g) {
    const house = g.place.rowhouse({ at: [0, 0], facing: 180 }), { street, door, pavement, living, kitchen, bedroom } = house.spots;
    g.player.walk({ at: street, facing: door, as: 'police_patrol', health: 100 });
    g.cam.held('chest'); g.cam.stamp('bodycam');
    g.weapons.give('pistol', { rounds: 15, spare: 30 });
    g.player.torch = { on: true, battery: 1, drain: 0 };
    g.sound.ambience('city_night');
    const ruiz = g.people.add('police_vest', { at: street, name: 'Ruiz' }); g.people.squad([ruiz]);

    const rose = g.people.add('woman_pink_blouse', { at: living, name: 'Rose' }); rose.suspect({ complies: 0.95, holds: 'remote', hesitates: 2 });   // slow to understand, with something dark in her hand
    const dale = g.people.add('man_hoodie', { at: kitchen, name: 'Dale' }); dale.suspect({ complies: 0.4, courage: 0.2, hides: house.hides });       // runs and hides, if you let him
    const kurt = g.people.add('man_denim_cap', { at: bedroom, name: 'Kurt' }); kurt.suspect({ complies: g.rng.range(0.2, 0.9), courage: 0.6, weapon: 'revolver', fakes: g.rng.chance(0.5) });   // may give up at once, with the gun in his belt

    const s = { ruiz, pavement, taking: { done: true }, people: [rose, dale, kurt], out: new Set<Person>(), shout: 0 };
    for (const p of s.people) g.people.arrest(p);
    g.people.on('shot', ({ who, by, armed, surrendered }) => { if (by === g.player && (!armed || surrendered)) g.end({ won: false, title: `${who.name.toUpperCase()} WAS NO THREAT` }); });
    g.run(function* () { yield 1; g.people.order('Police! Search warrant!'); g.ui.goal('Bring everybody out'); });
    return s;
  },

  update(g, s) {
    if (g.input.consume('shout')) g.people.order();                                              // "Show me your hands!", "Drop it!": whatever fits
    const next = s.people.find((p) => p.healthy && p.cuffed && !s.out.has(p));                   // Ruiz takes them out one by one; they count when they are there
    if (next && s.ruiz.healthy && s.taking.done) s.taking = s.ruiz.escort(next, s.pavement, { then: () => { s.out.add(next); g.log('out', next.name); } });
    if (!g.player.alive || !s.ruiz.alive) g.end({ won: false, title: 'OFFICER DOWN' });          // shot, he lies there for a minute and a half: you can still patch him up
    if (s.people.every((p) => !p.healthy || s.out.has(p))) g.end({ won: true, title: 'HOUSE CLEAR', lines: [`${s.out.size} brought out alive`] });
  },

  autopilot(g, s, pad) {
    const next = s.people.find((p) => p.healthy && !p.cuffed);
    if (!next || (next.answer === 'fights' && pad.shoot(next))) return;                    // aims, waits for steady sights, spares bystanders
    if (!pad.walkTo(next, { near: next.answer === 'complies' ? 1.1 : 3 })) return;
    pad.lookAt(next); pad.set('aim', next.answer !== 'complies'); pad.set('interact', next.answer === 'complies');
    if (next.answer !== 'complies' && g.time > s.shout) { s.shout = g.time + 2.5; pad.press('shout'); }
  },
});
