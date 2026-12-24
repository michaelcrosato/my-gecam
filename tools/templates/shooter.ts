import { game, type Person } from 'gecam';

/** First through the door, filmed by a camera on your chest: clear a house, do not shoot the wrong people. */
export default game({
  title: 'SEARCH WARRANT',
  subtitle: 'Vest camera, unit 14',
  camera: 'vhs', date: '1996-12-14 23:41', controls: 'shooter',
  help: ['Clear every room.', 'Aim at people and they may give up.', 'Not everybody in there is armed.'],

  build(g) {
    const house = g.place.rowhouse({ at: [0, 0], facing: 180 });
    g.player.walk({ at: house.spots.street, facing: house.spots.door, as: 'police_vest', health: 100 });
    g.cam.held('chest'); g.cam.stamp('bodycam');
    g.weapons.give('pistol', { rounds: 15, spare: 30 });
    g.player.torch = { on: true, battery: 1, drain: 0 };
    g.sound.ambience('city_night');
    const partner = g.people.add('police_patrol', { at: house.spots.street, name: 'Ruiz' }); partner.follow(g.player, { distance: 2.2 });

    const s = { partner, house, people: [] as { who: Person; armed: boolean; done: boolean }[] };
    ['living', 'kitchen', 'bedroom'].forEach((room, i) => {
      const armed = i !== 1, who = g.people.add(armed ? 'man_hoodie' : 'woman_pink_blouse', { at: house.spots[room], doing: 'wait', mood: 'scared' });
      if (armed) who.fight({ against: [g.player], weapon: 'revolver', skill: 0.35, courage: g.rng.range(0.2, 0.7) }); else who.fear({ of: g.player });
      s.people.push({ who, armed, done: false });
    });
    g.weapons.onHit((hit, by) => { const p = s.people.find((x) => x.who === hit.person); if (p && !p.armed && by === g.player) g.end({ won: false, title: 'SHE WAS UNARMED' }); });
    g.run(function* () { yield partner.say('Police! Search warrant!', { loud: true }); g.ui.goal('Clear every room'); });
    return s;
  },

  update(g, s) {
    for (const p of s.people) if (!p.done && (!p.who.alive || p.who.mood === 'calm')) { p.done = true; g.log(p.who.alive ? 'gave up' : 'down'); s.partner.say(p.who.alive ? 'One in custody!' : 'Suspect down!'); }
    if (!g.player.alive) g.end({ won: false, title: 'OFFICER DOWN' });
    if (s.people.every((p) => p.done)) g.end({ won: true, title: 'HOUSE CLEAR', lines: [`${s.people.filter((p) => p.who.alive).length} brought out alive`] });
  },

  autopilot(g, s, pad) {
    const next = s.people.find((p) => !p.done);
    if (!next) return;
    const inside = s.house.roomAt(g.player.position), seen = inside && g.world.sees(g.cam.position, next.who.joint('chest').getWorldPosition(g.cam.position.clone()), [next.who, g.player]);
    pad.set('aim', !!seen);
    if (!seen) return void pad.walkTo(next.who, { near: 1.5 });
    if (g.player.position.distanceTo(next.who.position) > 3) pad.walkTo(next.who, { near: 3 }); else pad.vector('move', 0, 0);
    if (pad.lookAt(next.who) && next.armed && next.who.mood === 'angry') pad.press('fire');
  },
});
