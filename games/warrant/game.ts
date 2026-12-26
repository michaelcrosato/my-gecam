import { game, MODELS, THREE, type Person } from 'gecam';

/** A lens the size of a thumb on the officer's chest, cabled to a VHS deck on the belt: wide, fixed focus, burns out in its own torch. */
const vest = {
  ...MODELS.vhs, id: 'vest', about: 'Chest lens cabled to a VHS deck on the belt, 1996',
  lens: { ...MODELS.vhs.lens, fov: 72, zoom: 1, barrel: 0.15, vignette: 0.24, fringe: 0.003 },
  electronics: { ...MODELS.vhs.electronics, afSeconds: 0, saturation: 0.55 },
};

type Room = { key: string; label: string; closet?: number; done: boolean; t: number };
type Nook = { kind: string; room: string; at: THREE.Vector3; facing: number; low: boolean; door: { close(): unknown } | null };
type One = { p: Person; up: boolean; out: boolean; armedOnce: boolean; found: boolean; late: boolean; active: boolean; room: string; gave: number };

const ROOMS: [string, string][] = [
  ['living', 'front room'], ['dining', 'dining room'], ['kitchen', 'kitchen'],
  ['landing', 'landing'], ['bathroom', 'bathroom'], ['bedroom2', 'back bedroom'], ['child', 'middle bedroom'], ['bedroom', 'front bedroom'],
];
const UP = ['landing', 'bathroom', 'bedroom2', 'child', 'bedroom'];

export default game({
  title: 'WARRANT',
  subtitle: 'Baltimore, February 1996. Vest camera, unit 14',
  camera: vest, date: '1996-02-09 23:41', where: [39.29, -76.62], weather: 'overcast', controls: 'shooter', seed: 'each run', together: 'split-screen co-op 2',
  actions: { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' }, map: { type: 'button', pad: ['touchpad', 'create'], keys: ['Tab', 'M'], label: 'What is left' }, melee: { type: 'button', pad: null, keys: null, label: 'Strike' } },
  help: [
    'Shout first: {shout}. Some give up when told, some only with a gun on them: hold {aim}. Then hold {interact} beside them to cuff.',
    'Not everybody in there is armed. Shoot somebody who is not, or who has given up, and your career is over.',
    'Two hits and you are down. Twelve rounds, no more. Your torch gives you away: {light}.',
  ],
  words: {
    brief: 'The tape of a police camera, Baltimore, February 1996: a search of a dark house at night. Serious, terse, like a documentary; no jokes. The player is a police officer, a man in his fifties without a name, called "You" in the captions; on the radio he is "Fourteen", the number of his unit. '
      + 'Ruiz is his partner, a man: calm, short sentences, on familiar terms with him. Dwyer is an officer outside. The dispatcher, a woman, speaks in the clipped way of police radio. Everybody else is a suspect in the house; Denise is the caller who hides there. What is shouted at them is what the police of the country really shouts. '
      + '"Rounds" are bullets, "in cuffs" is arrested. "Nobody will ever ask to see this tape" is praise: nothing went wrong. "The deck ran on for another forty minutes" is bleak: the recorder on his belt went on after he had been shot. Two can play: then they are Hardy and Keane, both men, and Ruiz is with them.',
    names: ['Hardy', 'Keane', 'Ruiz', 'Dwyer', 'Rose', 'Dale', 'Kurt', 'Marcus', 'Tina', 'Eddie', 'Denise', 'Baltimore'],
    notes: { Shout: 'a verb: he shouts an order at the people in the room', 'What is left': 'it shows which rooms have not been searched yet', landing: 'the space at the top of the stairs', You: 'the player himself, who speaks' },
  },
  // with friends on 52in1, and on its title screen
  hub: {
    about: 'A warrant for a row house in Baltimore, seen through the camera on your vest. Shout first, cuff whoever gives up, shoot only who shoots, and walk out with everybody alive.',
    genre: 'Action', tags: ['crime', 'story', 'stealth'], color: '#9b3f2a', goal: 'Clear the house. Everybody out alive counts most', covers: ['through the door'],
  },
  clips: {
    'through the door': { seconds: 18 },
    'the kitchen': { seconds: 18, skip: 15 },
    'up the stairs': { seconds: 20, from: { ground: 1, killed: 0, shots: 0, dale: true, time: 60 } },
  },

  *build(g) {
    const from = (g.from ?? (g.args.scene === 'from' ? { ground: 1, killed: 0, shots: 2, dale: true, time: 60 } : null)) as { ground: number; killed: number; shots: number; dale: boolean; time: number } | null, start = from ? 'stairs' : g.args.scene ?? '';   // on from the stairs, after a loss
    const house = g.place.rowhouse({ seed: 'warrant', at: [0, 0], facing: 180, state: 'squalid', locked: start !== 'stairs', lights: 'off', cars: 2 });
    yield;
    const { door, living, dining, kitchen, stairs, landing } = house.spots, rng = g.rng;
    const upstairs = start === 'stairs';

    // rooms out of sight are not drawn; this wide lens, tilted down in a doorway, sees more of them than the engine expects: then draw them all
    const walls = g.engine.system('buildings') as any, look = walls.look;
    walls.look = function (b: any, eye: THREE.Vector3, dir: THREE.Vector3, seen: Set<string>) { if (Math.hypot(dir.x, dir.z) < 0.94) for (const name of b.zones.keys()) seen.add(name); else look.call(this, b, eye, dir, seen); };

    // a partner who cannot get to somebody asks for the way in every step, and a way that is not there takes long to look for: the same question twice within a second gets the same answer
    const path = g.world.path.bind(g.world), asked = new Map<string, { at: number; way: THREE.Vector3[] }>(), spot = (v: THREE.Vector3) => `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
    (g.world as any).path = (a: any, b: any) => {
      if (!a?.isVector3 || !b?.isVector3) return path(a, b);
      const key = `${spot(a)}>${spot(b)}`, old = asked.get(key);
      if (old && g.time - old.at < 1) return old.way.map((v) => v.clone());
      if (asked.size > 60) asked.clear();
      const way = path(a, b); asked.set(key, { at: g.time, way: way.map((v: THREE.Vector3) => v.clone()) }); return way;
    };

    // ---- the street
    const cruiser = g.vehicles.add('police_us', { at: [1.9, 11.4], facing: 90, parked: true });
    cruiser.lights = 'low'; cruiser.beacon = true;
    g.sound.ambience('city_night');
    g.sky.glow = 0.1;

    // ---- the officer
    const begin = upstairs ? stairs : g.demo ? [door.x, door.z + 1.6] as [number, number] : [door.x, door.z + 4.6] as [number, number];
    const two = g.players.length > 1;                       // a second officer, with a vest camera of his own
    g.player.walk({ at: begin, facing: upstairs ? 0 : door, as: ['police_detective', 'police_patrol'], name: two ? 'Hardy' : 'You', voice: 'man_gravel', hits: 2, speed: 1.6, run: 3.9, jump: false });
    if (two) g.as(g.players[1]!, () => g.player.walk({ at: g.player.position, facing: g.player.heading, name: 'Keane', voice: 'man_southern' }));
    g.cam.held('chest'); g.cam.stamp('bodycam', { corner: 'tr' }); g.cam.exposure = 0;
    for (const p of g.players) { p.weapons.give('pistol', { rounds: 6, spare: 6 }); p.torch = { on: true, battery: 1, drain: 0 }; }
    if (upstairs) house.door().open(0.1);
    if (g.args.at) { g.player.warp(house.spots[g.args.at], +(g.args.face ?? 0)); g.player.torch.on = g.args.torch !== '0'; }
    const spills = g.players.map(() => { const spill = g.light.lamp({ kind: 'spot', lm: 10, angle: 100, soft: 1, kelvin: 3000, bare: true }); g.scene.add(spill); return spill; });   // what the torch throws back onto the own sleeves

    const ruiz = g.people.add('police_vest', { at: upstairs ? living : [door.x + 1.5, door.z + 2.6], facing: door, name: 'Ruiz', voice: 'man_latino' });
    const team = g.people.squad([ruiz], { weapon: 'pistol', skill: 0.3, formation: 'file' });
    const dwyer = g.people.add('police_patrol', { at: [door.x + 3, 8.4], facing: 0, name: 'Dwyer', voice: 'man', doing: 'guard' });

    // ---- who is inside, and what they do about it
    const cast: One[] = [];
    const add = (p: Person, room: string, late = false) => { const one: One = { p, up: UP.includes(room), out: false, armedOnce: false, found: false, late, active: !late, room, gave: -1 }; cast.push(one); return p; };
    const guns = ['revolver', 'pistol'];

    if (!upstairs) {
      const rose = add(g.people.add('woman_cardigan', { at: living, facing: rng.range(60, 300), name: 'Rose', voice: 'woman_warm', doing: rng.pick(['stand', 'smoke']) }), 'living');
      rose.suspect({ complies: 0.95, holds: 'remote', hesitates: rng.range(1.4, 2.6), deaf: rng.chance(0.3) });
    }
    if (!upstairs || from?.dale) {
      const dale = add(g.people.add('man_hoodie', { at: upstairs ? house.rooms.bathroom.at : rng.pick([kitchen, kitchen, dining]), name: 'Dale', voice: 'man_young', doing: 'phone' }), upstairs ? 'bathroom' : 'kitchen');
      dale.suspect({ complies: rng.pick([0.35, 0.45, 0.7]), courage: 0.2, holds: 'phone', hides: house.hides });
    }
    // three upstairs, in rooms that change from run to run
    const beds = rng.shuffle(['bedroom', 'bedroom2', 'child']), closet = house.closets.find((c) => c.room === beds[2]);
    const kurt = add(g.people.add('man_denim_cap', { at: house.rooms[beds[0]].at, facing: house.views[beds[0]] ?? 0, name: 'Kurt', voice: 'man_southern' }), beds[0]);
    const mood = rng.pick(['fights', 'fakes', 'folds']);
    if (mood === 'fights') kurt.suspect({ complies: 0.1, courage: 0.75, weapon: 'revolver', holds: 'gun', skill: 0.3 });
    else if (mood === 'fakes') kurt.suspect({ fakes: true, weapon: 'revolver', courage: 0.6, skill: 0.3 });
    else kurt.suspect({ complies: 0.6, holds: 'gun', weapon: 'revolver', courage: 0.5, skill: 0.3 });

    const marcus = add(g.people.add('man_track_jacket', { at: house.rooms[beds[1]].at, facing: rng.range(0, 360), name: 'Marcus', voice: 'man_deep' }), beds[1]);
    const marcusArmed = mood === 'folds' || rng.chance(0.35);
    marcus.suspect(marcusArmed ? { complies: 0.3, courage: 0.5, weapon: 'pistol', skill: 0.3 } : { complies: 0.4, courage: 0.7, holds: 'phone', hesitates: 2, foreign: rng.chance(0.3) });

    const tina = add(g.people.add('woman_long_hair', { at: closet ? closet.at : house.rooms[beds[2]].at, facing: closet?.facing ?? 0, name: 'Tina', voice: 'woman_young' }), beds[2]);
    tina.suspect({ complies: 0.85, courage: 0.1, hesitates: 1.2, holds: rng.pick(['phone', null]) });

    // not in the house yet: he comes in at the back when the lights go
    const eddie = add(g.people.add('man_heavy_coat', { at: [9, -17], facing: 270, name: 'Eddie', voice: 'man_russian', doing: 'smoke' }), 'kitchen', true);

    // the woman who called it in: she is in the house herself, and nobody has told you
    const denise = add(g.people.add('woman_long_cardigan', { at: [-9, -17], facing: 90, name: 'Denise', voice: 'woman' }), 'living', true);

    const rooms: Room[] = ROOMS.map(([key, label]) => ({ key, label, done: upstairs && !UP.includes(key), t: 0 }));
    house.closets.forEach((c, i) => { if (UP.includes(c.room)) rooms.push({ key: `closet:${i}`, label: `closet, ${ROOMS.find((r) => r[0] === c.room)![1]}`, closet: i, done: false, t: 0 }); });

    const s = {
      house, ruiz, dwyer, spills, hinted: false, back: false, team, cast, rooms, eddie, denise, caller: rng.chance(g.seed === 1 ? 1 : 0.75) ? 'waits' : 'done' as 'waits' | 'calls' | 'done', guns, cruiser, stage: upstairs ? 'inside' : 'street' as 'street' | 'inside' | 'dark' | 'leave',
      shots: from?.shots ?? 0, taken: from?.ground ?? 0, killed: from?.killed ?? 0, lost: false, queue: [] as One[], busy: false, lastNews: 0, rds: -1, rdsShown: 0,
      checkpoint: upstairs, shout: [0, 0], stuck: 0, before: from?.time ?? 0, before0: (from?.ground ?? 0) + (from?.killed ?? 0), nextNoise: 30, mark: [null, null] as (One | null)[], pressed: [0, 0],
      /** The officers who can still do something: of two, those on their feet. */
      up: () => (two ? g.players.filter((p) => p.alive && !p.out) : g.players),
    };

    // light: a lamp or two that somebody left on, the rest is yours to bring
    house.rooms[upstairs ? 'living' : 'kitchen'].light(true);
    house.rooms[beds[0]].light(rng.chance(0.6));
    const tv = g.light.lamp({ kind: 'panel', lm: 170, kelvin: 8500, size: [0.4, 0.3], at: [1.15, 1.2, 5.4], look: [-0.4, 1.4, 2.4], bare: true });
    const murmur = g.sound.play('tv_static', { at: tv, gain: 0.35 });
    const glow = g.every(0.17, () => { tv.level = g.rng.range(0.45, 1); });

    // ---- rules
    const police = (one: One) => g.people.arrest(one.p, { then: () => { s.taken++; s.pressed.fill(0); one.found = true; g.log('cuffed', one.p.name); s.queue.push(one); s.lastNews = g.time; } });
    for (const one of cast) police(one);

    // a shot at the partner is the end of it as well
    if (two) g.weapons.onHit((hit, by) => {
      const him = g.players.find((p) => p !== by && p.person && p.person === hit.person); if (!him || s.lost || !g.players.includes(by as never)) return;
      s.lost = true; g.log('WRONG', him.name); for (const p of g.players) p.fear = 1;
      g.run(function* () {
        yield 0.9; for (const p of g.players) p.frozen = true; g.ui.goal('');
        if (ruiz.healthy) yield ruiz.say('Officer down! Officer down!', { mood: 'scared', loud: true }); else yield 2;
        yield 1.2; g.cam.glitch(0.8, 0.6); yield 0.4;
        g.end({ won: false, title: 'CAREER OVER', lines: ['You shot your partner.', 'This tape is evidence for the prosecution.', `${s.taken} brought out before that`] });
      });
    });

    let cuffs = g.tries > 0 || g.demo;
    g.people.on('answer', ({ answer }) => { if (answer === 'complies' && !cuffs) { cuffs = true; g.after(0.8, () => s.lost || g.ui.tell('Go up to them and hold {interact}.', { title: 'Cuff them', seconds: 6 })); } });
    g.people.on('shot', ({ who, by, armed, surrendered, cuffed, killed }) => {
      const one = cast.find((c) => c.p === who);
      if (killed && one) { s.killed++; one.found = true; s.lastNews = g.time; }
      if (!g.players.includes(by as never) || s.lost) return;
      const soon = !!one?.armedOnce && !cuffed && (one.gave < 0 || g.time - one.gave < 0.7);   // the hands went up while the finger was already moving
      const wrong = who === ruiz || who === dwyer ? 'You shot a police officer.' : cuffed || (surrendered && !soon) ? `${who.name} had surrendered.` : !armed && !one?.armedOnce ? `${who.name} never had a weapon.` : '';
      if (!wrong) return;
      s.lost = true; for (const p of g.players) p.fear = 1; g.log('WRONG', who.name);
      if (!killed) g.after(0.15, () => { if (who.alive && !who.wounded) { who.cuffed = false; who.wound({ where: 'belly' }); } });
      g.run(function* () {
        yield 0.9; for (const p of g.players) p.frozen = true; g.ui.goal('');
        if (ruiz.healthy && who !== ruiz) yield ruiz.say(surrendered || cuffed ? 'Jesus Christ! The hands were up! What did you do?' : 'That\'s not a gun! That\'s not a gun!', { mood: 'scared', loud: true });
        else yield 2;
        yield 1.2; g.cam.glitch(0.8, 0.6); yield 0.4;
        g.end({ won: false, title: 'CAREER OVER', lines: [wrong, 'This tape is evidence for the prosecution.', `${s.taken} brought out before that`] });
      });
    });

    g.ui.targets(() => cast.filter((c) => c.active && c.p.alive && c.p.armed && c.p.answer !== 'complies').map((c) => c.p));

    // Ruiz takes them out one after the other; meanwhile you are alone
    g.run(function* () {
      const spots: [number, number][] = [[0.2, 8.1], [1.4, 8.2], [2.6, 8.1], [3.8, 8.2], [5, 8.1], [6.2, 8.2]];
      while (true) {
        yield () => s.queue.length > 0 && ruiz.healthy;
        const one = s.queue.shift()!, p = one.p;
        yield 0.6;
        if (!p.alive || !ruiz.healthy) continue;
        s.busy = true;
        ruiz.say(rng.pick(['Got you. Walk. Watch your step.', 'I\'ll walk this one out. Stay sharp.', 'Come on. Outside. You wait for me, partner.']));
        const spot = spots.shift() ?? [7, 8.1];
        yield ruiz.escort(p, spot, { speed: 1.7 });
        one.out = true; s.busy = false; p.act('kneel'); g.log('out', p.name);
        if (s.stage !== 'leave' && rng.chance(0.7)) ruiz.say(rng.pick(['One more on the curb. Coming back in.', 'Dwyer has that one. I\'m on my way back.']), { radio: true });
      }
    });
    team.on('down', () => { g.log('Ruiz down'); g.ui.tell('Ruiz is hit. Hold {interact} beside him.', { title: 'Officer down' }); });

    // ---- the night
    g.run(function* () {
      if (!upstairs) {
        g.ui.goal('Clear the house. Bring everybody out.');
        if (!g.demo) {
          yield 0.8;
          yield g.sound.speak('Fourteen, female caller says four or five people inside. At least one gun.', { voice: 'woman_dispatcher', radio: true });
          ruiz.say('You\'re first. I\'m right behind you.');
        }
        yield () => g.players.some((p) => p.position.distanceTo(door) < 2.2) || house.door().isOpen;
        g.people.order('Police! Search warrant!');
        yield () => house.door().isOpen;
        s.stage = 'inside'; g.log('door in'); for (const p of g.players) p.fear = 0.45;
        } else { g.ui.goal('Upstairs. Bring everybody out.'); yield 1; yield ruiz.say('Ground floor\'s ours. Go on up.'); }

      // the light goes when you are upstairs and think you know the house
      yield () => rooms.filter((r) => UP.includes(r.key) && r.done).length >= 3 && g.players.some((p) => UP.includes(house.roomAt(p.position) ?? '')) && !cast.some((c) => c.found && c.p.alive && !c.p.cuffed);
      yield rng.range(2, 6);
      glow.stop(); tv.on = false; murmur.stop(); house.power = false; s.stage = 'dark'; g.log('POWER CUT');
      g.sound.play('switch_light', { at: kitchen, gain: 1.5 }); for (const p of g.players) p.fear = 0.6; g.cam.glitch(0.35, 0.3);
      yield 1.6;
      const back = house.door('kitchen', 'outside'); back.locked = false; back.open(0.25);
      g.sound.play('door_slam', { at: back.position }); g.sound.play('dishes', { at: kitchen });
      eddie.position.copy(kitchen); eddie.stop(); s.back = true; cast.find((c) => c.p === eddie)!.active = true;
      eddie.fight({ against: [...g.players, ruiz], weapon: 'revolver', skill: 0.3, courage: rng.range(0.3, 0.6), hold: true });
      s.stuck = g.time;
      yield 1.5;
      if (s.busy) yield ruiz.say('Did you kill the lights? I\'m still outside.', { radio: true });
      else yield ruiz.say('[whisper] That was the back door. Somebody\'s downstairs.');
      g.ui.goal('Somebody came in downstairs');
    });

    g.after(38, () => { if (!g.over) { const ring = g.sound.play('phone_ring_old', { at: dining, gain: 0.8 }); g.after(11, () => ring.stop(0.1)); } });
    return s;
  },

  /** The torch lights the sleeves of whoever carries it, wherever he is seen from. */
  show(g, s) { const l = s.spills[g.player.n - 1]!; l.position.copy(g.cam.position); l.position.y += 0.12; l.quaternion.copy(g.cam.quaternion); l.on = g.player.torch.on; },

  update(g, s) {
    if (s.lost) return;
    const all = s.up(), me = all[0] ?? g.player, down = g.players.every((p) => !p.alive), { house, cast, rooms } = s, near = (at: THREE.Vector3) => Math.min(...all.map((p) => p.position.distanceTo(at)));
    for (const p of all) if (p.input.consume('shout')) g.as(p, () => g.people.order());

    for (const one of cast) {
      if (one.p.armed) one.armedOnce = true;
      if (one.p.answer !== 'complies') one.gave = -1; else if (one.gave < 0) one.gave = g.time;
      const at = one.p.position;
      if (one.p.alive && !one.p.cuffed && !!one.active && s.stage !== 'street' && (at.z < -11 || at.z > 9 || Math.abs(at.x) > 7)) {   // out of the house and gone: the units outside have him
        one.found = true; one.p.peace(); one.p.act('lie'); one.p.cuffed = true; one.out = true; s.taken++; s.lastNews = g.time; g.log('runner caught', one.p.name);
        s.dwyer.say(at.z < 0 ? 'Got your runner in the alley. He\'s in cuffs.' : 'Got your runner out front. He\'s in cuffs.', { radio: true });
      }
      const by = one.found || !one.p.alive ? undefined : all.find((p) => one.p.position.distanceTo(p.position) < 9 && p.cam.inFrame(one.p.position.clone().setY(one.p.position.y + 1.2), { seen: true }));
      if (by) {
        one.found = true; s.lastNews = g.time; g.log('found', one.p.name, 'in', house.roomAt(by.position)); by.fear = Math.max(by.fear, 0.3);
        if (g.tries === 0 && !g.demo && !s.hinted && s.stage !== 'street') { s.hinted = true; g.ui.tell('{shout} shout. Hold {aim} to point the gun at them.', { title: 'Make them give up', seconds: 6 }); }
      }
    }

    // a room is clear once you have stood in it and looked
    for (const me of all) { const here = house.roomAt(me.position), enemy = cast.some((c) => c.found && c.p.alive && !c.p.cuffed && house.roomAt(c.p.position) === here); for (const r of rooms) {
      if (r.done) continue;
      let inside = r.key === here;
      if (r.closet !== undefined) { const c = house.closets[r.closet]; inside = c.door.isOpen && me.position.distanceTo(c.front) < 2.6 && Math.abs(me.position.y - c.front.y) < 1; }
      if (inside && !enemy) r.t += 1 / 60;
      if (r.t > (r.closet !== undefined ? 0.5 : 1.3)) {
        r.done = true; s.lastNews = g.time; g.log('clear', r.label);
        me.input.rumble({ weak: 0.25, seconds: 0.08 });
        if (r.key !== 'landing') me.person?.say('Clear!', { loud: false });
      }
    } }

    // the ground floor is done: go on from the stairs after a loss
    if (!s.checkpoint && all.some((p) => house.roomAt(p.position) === 'landing') && cast.filter((c) => !c.up && !c.late && c.p.name === 'Rose').every((c) => c.p.cuffed || !c.p.alive)) {
      s.checkpoint = true;
      const dale = cast.find((c) => c.p.name === 'Dale')!.p;
      g.checkpoint('the stairs', { ground: s.taken, killed: s.killed, shots: s.shots, dale: dale.alive && !dale.cuffed, time: g.time });
    }

    const left = cast.filter((c) => c.p.alive && !c.p.cuffed && c.active), todo = rooms.filter((r) => !r.done);

    // those who are still hidden give themselves away, sooner or later
    if (s.stage !== 'street' && g.time > s.nextNoise) {
      s.nextNoise = g.time + g.rng.range(todo.length ? 16 : 7, todo.length ? 28 : 11);
      const hid = left.filter((c) => !c.found || near(c.p.position) > 5);
      if (hid.length) { const w = g.rng.pick(hid); g.sound.play(todo.length ? g.rng.pick(['creak_floor', 'creak_floor', 'bed_creak', 'impact_thud']) : g.rng.pick(['cough', 'creak_floor']), { at: w.p, gain: todo.length ? 1.2 : 1.6 }); }
    }
    if (s.stage !== 'street' && s.stage !== 'leave' && !todo.length && left.length && g.time - s.lastNews > 14) { s.lastNews = g.time; g.ui.goal(s.denise.alive && left[0].p === s.denise ? 'The caller is hiding. Follow the crying.' : 'Somebody is still in here. Listen.'); }
    if (all.some((p) => p.input.consume('map')) || (s.stage === 'inside' && todo.length && g.time - s.lastNews > 40)) {
      s.lastNews = g.time;
      g.ui.tell(todo.length ? `Not cleared: ${todo.slice(0, 3).map((r) => r.label).join(', ')}${todo.length > 3 ? `, ${todo.length - 3} more` : ''}` : left.length ? 'Every room cleared. Somebody is still in here.' : 'House clear. Walk out.', { title: `${s.taken} in cuffs`, seconds: 5 });
    }

    // all of them: out into the light
    if (s.back && s.stage === 'dark' && !left.length && !todo.length && s.caller === 'waits') {
      s.caller = 'calls'; g.log('THE CALLER');
      g.run(function* () {
        yield 2.5; if (s.ruiz.healthy && !s.busy) yield s.ruiz.say('That\'s all of them. Nice work.'); else yield 1.5;
        yield 1; g.sound.play('radio_signals');
        yield g.sound.speak('Fourteen, that caller is still on the line. She says she\'s in the house with you.', { voice: 'woman_dispatcher', radio: true });
        const p = s.denise, away = (h: Nook) => Math.min(...s.up().map((q) => Math.hypot(h.at.x - q.position.x, h.at.z - q.position.z) + Math.abs(h.at.y - q.position.y) * 2));
        const corner = (n: string): Nook => ({ kind: 'corner', room: n, at: house.spots[`${n}_corner`], facing: house.views[`${n}_corner`] ?? 0, low: true, door: null });
        const nooks: Nook[] = [...house.hides, ...house.closets.map((c): Nook => ({ kind: 'closet', room: c.room, at: c.at, facing: c.facing, low: false, door: c.door })), ...['kitchen', 'dining', 'living', 'bathroom', 'bedroom2'].map(corner)];
        const far = nooks.filter((h) => away(h) > 5 && !g.cam.maySee(h.at.clone().setY(h.at.y + 0.8))).sort((a, b) => away(b) - away(a));
        const spot = far[g.rng.int(0, Math.min(3, far.length - 1))];
        spot.door?.close(); p.position.copy(spot.at); p.face(spot.facing); p.crouch = spot.low;
        p.suspect({ complies: 0.9, courage: 0.1, holds: 'phone', hesitates: 1.4 });
        cast.find((c) => c.p === p)!.active = true; s.caller = 'done'; s.lastNews = g.time; s.nextNoise = g.time + 12; g.log('caller hides', spot.kind, spot.room);
        const sob = g.sound.play('sob', { at: p, gain: 1.8 }); for (const q of g.players) q.fear = 0.5;
        g.ui.goal('The caller is hiding in here. Listen.');
        yield g.sound.speak('She\'s hiding. She has a phone in her hand. Take it easy in there.', { voice: 'woman_dispatcher', radio: true });
        yield () => p.cuffed || !p.alive || p.answer === 'complies'; sob.stop(0.4);
        yield 1; if (p.alive) p.say('It was me. I\'m the one who called.', { mood: 'scared' });
      });
    } else if (s.back && s.stage === 'dark' && !left.length && !todo.length && s.caller === 'done') {
      s.stage = 'leave'; g.ui.goal('House clear. Walk out the front.'); g.log('ALL DONE');
      g.run(function* () { yield 0.8; yield me.person!.say('House is clear. Coming out.'); yield g.sound.speak('Copy, fourteen. House clear.', { voice: 'woman_dispatcher', radio: true }); });
    }
    // how he stands beside others in the same house: on the scale of what counts at the end
    g.standing(Math.max(0, (s.taken + cast.filter((c) => c.p.cuffed && !c.out && c.p.alive).length) * 1000 + s.rooms.filter((r) => r.done).length * 50 - s.shots * 60), 'points');
    if (s.stage === 'leave' && all.length && all.every((p) => p.position.z > 7.2)) {
      const t = Math.round(s.before + g.time), alive = cast.filter((c) => c.active).length + s.before0 - s.killed;
      g.end({ won: true, title: s.killed ? 'HOUSE CLEAR' : 'EVERYBODY OUT ALIVE', lines: [`${alive} brought out alive, ${s.killed} dead`, `${s.shots} shot${s.shots === 1 ? '' : 's'} fired, ${Math.floor(t / 60)} min ${t % 60} s`, s.killed ? 'The review board will watch this tape.' : 'Nobody will ever ask to see this tape.'], score: Math.max(0, alive * 1000 - s.shots * 60 - Math.max(0, t - 180) * 3 + (me.health > 99 ? 500 : 0)) });
    }

    // the units outside have the street and the alley
    for (const p of all) if (p.position.z < -12.5 || p.position.z > 16.5 || Math.abs(p.position.x) > 9) { p.warp([Math.min(8, Math.max(-8, p.position.x)), Math.min(15.5, Math.max(-11.5, p.position.z))], p.heading + 180); p.ui.tell('Outside is covered. The house is yours.'); }

    // rounds: shown when they matter
    const guns = g.players.map((p) => p.weapons.current);
    if (guns.some(Boolean)) { const n = guns.reduce((a, gun) => a + (gun ? gun.rounds + gun.spare : 0), 0); if (s.rds >= 0 && n < s.rds) s.shots += s.rds - n; s.rds = n; }

    // one of two is down: the other goes on, and somebody holds the camera on him
    if (!down) for (const p of g.players) if (!p.alive && !p.out) { g.log('OFFICER DOWN', p.name); g.out(p, 'hit'); s.up()[0]?.ui.tell(`${p.person?.name ?? p.name} is down. Finish it.`, { title: 'Officer down', seconds: 5 }); }
    if (down && !s.lost) {
      s.lost = true; g.log('OFFICER DOWN');
      g.run(function* () {
        yield 1; if (s.ruiz.healthy) yield s.ruiz.say('Officer down! Officer down!', { mood: 'scared', loud: true }); else yield 1.5;
        yield g.sound.speak('Fourteen, what\'s your status? Fourteen?', { voice: 'woman_dispatcher', radio: true });
        yield 1.2; g.cam.glitch(1, 0.6); yield 0.5;
        g.end({ won: false, title: 'OFFICER DOWN', lines: [`${s.taken} brought out, ${left.length} still inside`, 'The deck ran on for another forty minutes.'] });
      });
    }
  },

  autopilot(g, s, pad) {
    const i = g.player.n - 1, me = g.player.position, live = s.cast.filter((c) => c.p.alive && !c.p.cuffed && c.active);
    if (s.stage === 'street') { const d = s.house.door(); if (pad.walkTo(s.house.spots.door, { near: 0.9 }) && pad.lookAt(d.position)) pad.press('interact'); return; }
    if (s.stage === 'leave') return void pad.walkTo([s.house.spots.door.x, 9.5]);
    const foe = live.find((c) => c.p.answer === 'fights' || (c.p.armed && c.p.answer !== 'complies'));
    if (foe && pad.shoot(foe.p)) return;
    if (!s.mark[i] || !live.includes(s.mark[i]!)) s.mark[i] = live.filter((c) => c.found).sort((a, b) => a.p.position.distanceTo(me) - b.p.position.distanceTo(me))[0] ?? null;   // one at a time
    const seen = s.mark[i];
    const todo = s.rooms.filter((r) => !r.done), next = todo[i] ?? todo[0];
    const who = foe ?? seen ?? (next ? null : live[0]);
    if (who) {
      const p = who.p, easy = p.answer === 'complies';
      if (!pad.walkTo(p, { near: easy ? 1.1 : 3 })) { if (!easy && g.time > s.shout[i]! && p.position.distanceTo(me) < 7) { s.shout[i] = g.time + 2.6; pad.press('shout'); } return; }
      if (easy && ++s.pressed[i]! > 260) { if (s.pressed[i]! > 320) s.pressed[i] = 0; pad.vector('move', 0.5, -1); return; }   // in each other's way: a step back, and again
      pad.lookAt(p); pad.set('aim', !easy); pad.set('interact', easy);
      if (!easy && g.time > s.shout[i]!) { s.shout[i] = g.time + 2.6; pad.press('shout'); }
      return;
    }
    if (!next) return void pad.look(0.4, 0);
    if (next.closet !== undefined) { const c = s.house.closets[next.closet]; if (pad.walkTo(c.front, { near: 0.7 }) && pad.lookAt(c.door.position) && !c.door.isOpen) pad.press('interact'); return; }
    if (pad.walkTo(s.house.rooms[next.key].at, { near: 0.6 })) pad.look(0.7, 0);
  },
});
