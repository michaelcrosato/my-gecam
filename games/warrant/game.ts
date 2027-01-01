import { game, MODELS, THREE, type Game, type Person } from 'gecam';

/** A lens the size of a thumb on the officer's chest, cabled to a VHS deck on the belt: wide, fixed focus, burns out in its own torch. */
const vest = {
  ...MODELS.vhs, id: 'vest', about: 'Chest lens cabled to a VHS deck on the belt, 1996',
  lens: { ...MODELS.vhs.lens, fov: 72, zoom: 1, barrel: 0.15, vignette: 0.24, fringe: 0.003 },
  electronics: { ...MODELS.vhs.electronics, afSeconds: 0, saturation: 0.55, aePeak: 0.5 },
};

type V3 = THREE.Vector3;
/** A room, or a closet of its own. `looked`: somebody has been in there and looked round. `done`: and nobody is left in there. */
type Room = { key: string; label: string; closet?: number; done: boolean; looked: boolean; t: number; seen: number };
type Nook = { kind: string; room: string; at: V3; facing: number; low: boolean; door: { close(): unknown } | null };
type One = { p: Person; up: boolean; out: boolean; armedOnce: boolean; found: boolean; late: boolean; active: boolean; room: string; gave: number; told: boolean; /** Goes out of her own will. */ safe: boolean; /** When the units outside have him, once he has got away. */ caught: number };
/** Somebody who has still to be brought out. */
const free = (c: One): boolean => c.p.alive && !c.p.cuffed && !c.safe;
/** A run that begins further in: at the stairs, or in the dark. Who is out already, and what is still to be searched. */
type From = { at: 'stairs' | 'dark'; gone: string[]; killed: number; shots: number; time: number; todo?: string[] };

const ROOMS: [string, string][] = [
  ['living', 'front room'], ['dining', 'dining room'], ['kitchen', 'kitchen'],
  ['landing', 'landing'], ['bathroom', 'bathroom'], ['bedroom2', 'back bedroom'], ['child', 'middle bedroom'], ['bedroom', 'front bedroom'],
];
const UP = ['landing', 'bathroom', 'bedroom2', 'child', 'bedroom'];
const RAD = Math.PI / 180, flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export default game({
  title: 'WARRANT',
  subtitle: 'Baltimore, February 1996. Vest camera, unit 14',
  clothes: 'notSkin',   // the torch turns salmon, tan and cream into bare skin
  camera: vest, date: '1996-02-09 23:41', where: [39.29, -76.62], weather: 'overcast', controls: 'shooter', seed: 'each run', together: 'split-screen co-op 2',
  peopleDetail: 0.67,   // nine of them in one page, and this lens shows no more
  actions: { shout: { type: 'button', pad: 'down', keys: 'H', label: 'Shout' }, map: { type: 'button', pad: ['touchpad', 'create'], keys: ['Tab', 'M'], label: 'What is left' }, melee: { type: 'button', pad: null, keys: null, label: 'Strike' } },
  help: [
    'Shout first: {shout}. Some give up when told, some only with a gun on them: hold {aim}. Then hold {interact} to cuff them.',
    'Not all of them are armed. Shoot one who is not, or who has given up, and your career is over.',
    'Two hits and you are down. Twelve rounds, no more. Your torch gives you away: {light}.',
    'Rooms not cleared yet: {map}.',
  ],
  words: {
    brief: 'The tape of a police camera, Baltimore, February 1996: a search of a dark house at night. Serious, terse, like a documentary; no jokes. The player is a police officer, a man in his fifties without a name, called "You" in the captions; on the radio he is "Fourteen", the number of his unit. '
      + 'Ruiz is his partner, a man: calm, short sentences, on familiar terms with him. Dwyer is an officer outside. The dispatcher, a woman, speaks in the clipped way of police radio. Everybody else is a suspect in the house; Denise, a woman of sixty, is the caller who hides there. What is shouted at them is what the police of the country really shouts. '
      + '"Rounds" are bullets, "in cuffs" is arrested. "Nobody will ever ask to see this tape" is praise: nothing went wrong. "The deck ran on for another forty minutes" is bleak: the recorder on his belt went on after he had been shot. Two can play: then they are Hardy and Keane, both men, and Ruiz is with them.',
    names: ['Hardy', 'Keane', 'Ruiz', 'Dwyer', 'Rose', 'Dale', 'Curtis', 'Danny', 'Tina', 'Leon', 'Vince', 'Eddie', 'Ray', 'Denise', 'Baltimore'],
    notes: { Ahead: 'where a noise comes from, in front of what it is: "Ahead: A floorboard creaks."', 'Behind you': 'where a noise comes from', Upstairs: 'where a noise comes from', Downstairs: 'where a noise comes from', 'To the left': 'where a noise comes from', 'To the right': 'where a noise comes from',
      Calm: 'the people inside keep calm: the easier game', 'As they come': 'the people inside are as they happen to be: the usual game', 'On edge': 'the people inside are nervous and dangerous: the harder game',
      Shout: 'a verb: he shouts an order at the people in the room', 'What is left': 'it shows which rooms have not been searched yet', landing: 'the space at the top of the stairs', You: 'the player himself, who speaks' },
  },
  // how hard it is, and a help for whoever plays without sound
  choices: {
    suspects: ['The people inside', { calm: 'Calm', real: 'As they come', edge: 'On edge' }, 'real', { hint: 'On edge they give up later, more of them are armed, and they aim better.' }],
    hits: ['You are down after', { one: 'One hit', two: 'Two hits', three: 'Three hits', five: 'Five hits' }, 'two'],
    noises: ['Noises in writing', { off: 'Off', on: 'On' }, 'off', { live: true, always: true, hint: 'Crying, steps and creaking boards are written down, with where they come from.' }],
  },
  tune: {
    nerve: [1, 0.3, 2, 'How soon they give up', 0.1], bold: [1, 0.3, 2, 'How bold they are', 0.1], guns: [1, 0, 2, 'How many have a gun', 0.1], aim: [0.3, 0, 1, 'How well they shoot', 0.05],
    rounds: [6, 1, 15, 'Rounds in the magazine', 1], hits: [2, 1, 9, 'Hits you can take', 1], cuffs: [2, 0.5, 5, 'Seconds to put on cuffs', 0.25],
    ruiz: [1.7, 1, 4, 'Pace of Ruiz with a man', 0.1], dark: [3, 1, 7, 'Rooms until the light goes', 1], quiet: [22, 5, 60, 'Seconds between noises', 1],
  },
  about: {
    source: 'The police reality shows of the 1990s, COPS (1989) first of all, and the body cameras that came later', plan: 'A raid on a row house, filmed by the lens on the officer\'s own chest', genre: 'Action, crime', perspective: 'first person',
    art: 'A VHS deck on the belt, a lens the size of a thumb, a torch that burns out what it shows', animation: 'Recorded movements of real people, with hands, feet and heads steered by the game', audio: 'Recorded sounds and spoken lines, heard through the microphone of the camera',
    online: 'Rounds, challenges and one house for two on 52in1; two officers at one screen', testing: 'A robot that plays it from the door to the street, and the pictures of its runs looked at one by one', research: 'How a search is done room by room, what is shouted, what a judge asks afterwards',
    environment: 'Claude Code on Linux', model: 'Anthropic, Claude Opus 5.6', effort: 'max',
  },
  // with friends on 52in1, and on its title screen
  hub: {
    about: 'A search warrant for a row house in Baltimore, seen through the camera on your vest. Shout first, cuff whoever gives up, fire only at whoever fires at you, and bring everybody out alive.',
    tagline: 'A police raid through a vest camera', genre: 'Action', tags: ['crime', 'story', 'combat'], color: '#9b3f2a', source: 'COPS (TV show)', minutes: 6,
    goal: 'Bring everybody out of the house, alive if you can', howto: 'H or D-pad down to shout; right click or L2 to aim; hold F or Square to cuff',
    controls: 'WASD or left stick to move; H or D-pad down to shout; right click or L2 to aim; click or R2 to fire; hold F or Square to cuff', covers: ['through the door', 'lights out'],
  },
  clips: {   // each with the world in which it goes well
    'through the door': { seconds: 18, seed: 1 },
    'up the stairs': { seconds: 15, seed: 16, from: { at: 'stairs', gone: ['Rose', 'Dale'], killed: 0, shots: 0, time: 60 } },
    'lights out': { seconds: 15, seed: 2, from: { at: 'dark', gone: ['Rose', 'Dale', 'Curtis', 'Danny', 'Tina'], killed: 0, shots: 0, time: 90 } },
    'the runner': { seconds: 11, seed: 1, challenge: 'alley' },
    'behind the closet door': { seconds: 12, seed: 1, challenge: 'hiding' },
  },

  *build(g) {
    const from = (g.from ?? null) as From | null, start: string = from?.at ?? g.args.scene ?? '';   // '' is the street; further in: 'stairs', 'dark', and 'room', an empty house for the challenges
    const house = g.place.rowhouse({ seed: 'warrant', at: [0, 0], facing: 180, state: 'squalid', locked: !start, lights: 'off', cars: 0 });
    yield;
    const { door, living, dining, kitchen, stairs, landing } = house.spots, rng = g.rng;
    if (from) g.sky.time = new Date(Date.UTC(1996, 1, 9, 23, 41, Math.round(from.time))).toISOString().slice(0, 19).replace('T', ' ');   // whoever goes on finds the clock where it was
    // what the player has chosen, and the sliders of Dev mode
    const T = g.tune, ease = { calm: { nerve: 1.5, bold: 0.6, guns: 0.5, aim: 0.6 }, real: { nerve: 1, bold: 1, guns: 1, aim: 1 }, edge: { nerve: 0.6, bold: 1.35, guns: 1.7, aim: 1.6 } }[g.choices.suspects as 'real'];
    const nerve = T.nerve * ease.nerve, bold = T.bold * ease.bold, guns = T.guns * ease.guns, skill = Math.min(1, T.aim * ease.aim), hits = Math.max(1, T.hits + { one: -1, two: 0, three: 1, five: 3 }[g.choices.hits as 'two']);
    type Ways = NonNullable<Parameters<Person['suspect']>[0]>;
    const suspect = (p: Person, o: Ways) => p.suspect({ ...o, ...(o.complies !== undefined ? { complies: Math.min(1, o.complies * nerve) } : {}), ...(o.courage !== undefined ? { courage: Math.min(1, o.courage * bold) } : {}), ...(o.weapon ? { skill } : {}) });
    const gone = new Set(from?.gone ?? (start === 'stairs' ? ['Rose'] : start ? ['Rose', 'Dale', 'Curtis', 'Danny', 'Tina', 'Leon', 'Vince'] : []));

    mess(g);

    // a partner who cannot get to somebody asks for the way in every step, and a way that is not there takes long to look for: the same question twice within a second gets the same answer
    const path = g.world.path.bind(g.world), asked = new Map<string, { at: number; way: V3[] }>(), spot = (v: V3) => `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
    (g.world as any).path = (a: any, b: any) => {
      if (!a?.isVector3 || !b?.isVector3) return path(a, b);
      const key = `${spot(a)}>${spot(b)}`, old = asked.get(key);
      if (old && g.time - old.at < 1) return old.way.map((v) => v.clone());
      if (asked.size > 60) asked.clear();
      const way = path(a, b); asked.set(key, { at: g.time, way: way.map((v: V3) => v.clone()) }); return way;
    };

    // ---- the street
    const cruiser = g.vehicles.add('police_us', { at: [1.9, 11.4], facing: 90, parked: true });
    cruiser.lights = 'low'; cruiser.beacon = true;
    // at the kerb what people drive here: two old saloons, and one that nobody has moved for years
    g.vehicles.add('sedan_us', { at: [-9.5, 9.9], facing: 91, color: '#5b2a2a', dirt: 0.7, parked: true }); g.vehicles.add('sedan_us', { at: [7.5, 9.85], facing: 89, color: '#8b8168', dirt: 0.5, parked: true }); g.props.add('car_under_cover', { at: [3.4, 16.25], facing: 91 });
    g.sound.ambience('city_night');
    g.sky.glow = 0.1;
    // of the street lamps one still works; its light lies on the ceilings of the front rooms
    g.props.add('street_lamp_arm', { at: [-6.4, 17.75], facing: 0, solid: false, lit: true });
    // the blue light has brought the neighbours out on the other side
    if (start !== 'room') for (const [id, x, z, facing, doing] of [['woman_long_cardigan', -3.3, 18.5, 8, 'stand'], ['man_hoodie', -2.45, 18.8, 352, 'smoke'], ['woman_cardigan', 0.1, 18.7, 340, 'stand']] as const) g.people.add(id, { at: [x, z], facing, name: 'A neighbour', voice: 'none', seed: `neighbour ${id}`, doing });   // no shout is meant for them

    // ---- the officer
    const begin = start === 'dark' ? landing : start ? stairs : g.demo ? [door.x, door.z + 1.6] as [number, number] : [door.x, door.z + 4.6] as [number, number];
    const two = g.players.length > 1;                       // a second officer, with a vest camera of his own
    g.player.walk({ at: begin, facing: start === 'dark' ? 180 : start ? 0 : door, as: 'police_patrol', name: two ? 'Hardy' : 'You', voice: 'man_gravel', hits, speed: 1.6, run: 3.9, jump: false });
    if (two) g.as(g.players[1]!, () => g.player.walk({ at: g.player.position, facing: g.player.heading, name: 'Keane', voice: 'man_southern' }));
    g.cam.held('chest'); g.cam.stamp('bodycam', { corner: 'tr' }); g.cam.exposure = 0;
    for (const p of g.players) { p.weapons.give('pistol', { rounds: T.rounds, spare: T.rounds }); p.torch = { on: true, battery: 1, drain: 0 }; }
    for (const line of [...ORDERS, 'Police! Search warrant!', 'House is clear. Coming out.', 'One down. We\'re still searching the house.', 'Two down. We\'re still searching the house.', 'We\'re all right. Still searching the house.']) g.players.forEach((_, i) => g.sound.prepare(line, { voice: i ? 'man_southern' : 'man_gravel', mood: 'angry' }));   // chance and the run choose among them, so each has to be recorded
    if (start) house.door().open(0.1);
    if (g.args.at) { g.player.warp(house.spots[g.args.at], +(g.args.face ?? 0)); g.player.torch.on = g.args.torch !== '0'; }
    const spills = g.players.map(() => { const spill = g.light.lamp({ kind: 'spot', lm: 10, angle: 100, soft: 1, kelvin: 3000, bare: true }); g.scene.add(spill); return spill; });   // what the torch throws back onto the own sleeves

    const ruiz = g.people.add('police_vest', { at: start === 'room' ? [door.x + 2.6, door.z + 3.4] : start === 'dark' ? [landing.x - 0.5, 3.6, landing.z + 1.6] : start ? living : [door.x + 1.5, door.z + 2.6], facing: door, name: 'Ruiz', voice: 'man_latino' });
    const team = g.people.squad([ruiz], { weapon: 'pistol', skill: 0.3, formation: 'file' });
    const dwyer = g.people.add('police_patrol', { at: [door.x + 3, 8.4], facing: 0, name: 'Dwyer', voice: 'man', doing: 'guard' });

    // whoever stands at arm's length gets the edge of the light and not its middle: nobody holds a torch like this into the face of somebody he is about to cuff, and the lens would see nothing but white
    // and the lens is set for him and not for the dark room behind him: burnt out by the torch, any cloth looks like skin
    // and beside a doorway the frame would take all of the light, and whoever stands in there would be black on black, a step away: there the beam spreads, the wall throws some of it back, and the lens opens up for the dark
    const low = g.players.map(() => 0), stop = g.players.map(() => 0), edge = g.players.map(() => 0), share = (x: number) => Math.max(0, Math.min(1, x));
    g.engine.use('lowered light', { step(dt: number) {
      g.players.forEach((p, i) => {
        const h = p.heading * RAD; let near = 0, fills = 0;
        const eye = p.position.clone().setY(p.position.y + 1.35), hand = eye.clone().add(new THREE.Vector3(Math.sin(h) * 0.1 - Math.cos(h) * 0.17, 0, -Math.cos(h) * 0.1 - Math.sin(h) * 0.17)), free = (from: V3, turn: number) => g.world.ray(from, new THREE.Vector3(Math.sin(h + turn), 0, -Math.cos(h + turn)), 2.6, { people: false })?.distance ?? 2.6;
        const wall = p.torch.on ? Math.min(free(eye, 0), free(hand, 0.055)) : 9, past = wall < 1.5 ? Math.max(free(eye, -0.44), free(eye, 0), free(eye, 0.44)) : 0;   // the torch is in the left hand: it meets the left side of a door while he looks through it
        for (const q of g.people.all) {
          const ours = q === ruiz || q === dwyer || g.players.some((o) => o.person === q); if (!q.alive || (q.armed && !ours) || q === p.person || Math.abs(q.position.y - p.position.y) > 1) continue;
          const x = q.position.x - p.position.x, z = q.position.z - p.position.z, d = Math.hypot(x, z), far = q.cuffed || q.answer === 'complies' || ours ? 2.9 : 2.1, ahead = (x * Math.sin(h) - z * Math.cos(h)) / (d || 1), k = Math.max(0, Math.min(1, (far - d) / 0.9));
          if (ahead > 0.6) near = Math.max(near, k); fills = Math.max(fills, k * Math.max(0, Math.min(1, (ahead - 0.7) / 0.14)) * (1.5 + 1.5 * Math.max(0, 1.5 - Math.max(1.15, d)))); // nearer than that the gun and its torch are lowered, and no more light arrives
        }
        low[i]! += (near - low[i]!) * Math.min(1, dt * 7); stop[i]! += (fills - stop[i]!) * Math.min(1, dt * 5); edge[i]! += (share((1.5 - wall) / 0.7) * share((past - wall - 0.3) / 0.5) - edge[i]!) * Math.min(1, dt * 7); p.cam.exposure = 1.5 * edge[i]! - stop[i]!; spills[i]!.lm = 10 + 180 * edge[i]!;
        const b = (p.weapons as any).beam as Record<'centre' | 'ring' | 'spill', { level: number }> | undefined; if (b && p.torch.on) { b.centre.level *= 1 - Math.max(0.997 * low[i]!, 0.97 * edge[i]!); b.ring.level *= 1 - Math.max(0.95 * low[i]!, 0.92 * edge[i]!); b.spill.level *= 1 - 0.6 * Math.max(low[i]!, edge[i]!); }
      });
    } }, 7.5);

    // ---- who is inside, and what they do about it. Each has chances of his own: who is out already changes nothing about the others
    const cast: One[] = [];
    const join = (p: Person, room: string, late = false) => {
      const one: One = { p, up: UP.includes(room), out: false, armedOnce: false, found: false, late, active: !late, room, gave: -1, told: false, safe: false, caught: 0 }; cast.push(one);
      if (p.voice !== 'none') g.sound.prepare('Help me!', { voice: p.voice as 'man', mood: 'scared', loud: true });   // whoever is hit cries with his own voice
      const taken = () => { if (s.cuffTold) { s.cuffTold = false; g.ui.tell(''); } s.taken++; one.found = true; s.queue.push(one); s.lastNews = g.time; };
      // she has called for help: nobody puts her in handcuffs
      if (p.name === 'Denise') g.player.usable(p, { label: 'Lead her out', hold: 0.8, reach: 1.9, when: () => free(one) && p.answer === 'complies' && p.busy !== 'walk', use: () => { one.safe = true; p.peace(); p.stop(); g.log('led out', p.name); taken(); } });
      else g.people.arrest(p, { seconds: T.cuffs, then: () => { g.log('cuffed', p.name); taken(); settle(one); } });
      return p;
    };

    if (!gone.has('Rose')) {
      const r = rng.fork('Rose'), rose = join(g.people.add('woman_cardigan', { at: living, facing: r.range(60, 300), name: 'Rose', voice: 'woman', seed: 'mavis', doing: r.pick(['stand', 'smoke']) }), 'living');
      suspect(rose, { complies: 0.95, holds: 'remote', hesitates: r.range(1.4, 2.6), deaf: r.chance(0.3) });
    }
    if (!gone.has('Dale')) {   // whoever was not caught downstairs has run up to the bathroom
      const r = rng.fork('Dale'), at = start ? 'bathroom' : r.pick(['kitchen', 'kitchen', 'dining']), dale = join(g.people.add('man_hoodie', { at: house.rooms[at].at, name: 'Dale', voice: 'man_young', doing: 'phone' }), at);
      suspect(dale, { complies: r.pick([0.35, 0.45, 0.7]), courage: 0.2, holds: 'phone', hides: house.hides });
      if (two && !gone.has('Leon')) {   // two officers have two men to watch at once
        const leon = join(g.people.add('man_track_jacket', { at: at === 'dining' ? kitchen : dining, facing: r.range(0, 360), name: 'Leon', voice: 'man', seed: 'leon' }), 'dining');
        suspect(leon, r.chance(Math.min(1, 0.6 * guns)) ? { complies: 0.35, courage: 0.5, holds: 'gun', weapon: 'pistol' } : { complies: 0.4, courage: 0.3, holds: 'phone', hides: house.hides });
      }
    }
    // three upstairs, in rooms that change from run to run
    const r = rng.fork('upstairs'), beds = r.shuffle(['bedroom', 'bedroom2', 'child']), closet = house.closets.find((c) => c.room === beds[2]), mood = r.pick(['fights', 'fakes', 'folds']);
    const armed = r.chance(Math.min(1, 0.35 * guns)) || (mood === 'folds' && guns > 0.3), bare = guns < 1 && !rng.fork('guns').chance(guns), foreign = r.chance(0.3), holds = r.pick(['phone', null]), turn = r.range(0, 360);
    if (!gone.has('Curtis')) {
      const curtis = join(g.people.add('man_denim_cap', { at: house.rooms[beds[0]].at, facing: house.views[beds[0]] ?? 0, name: 'Curtis', voice: 'man_southern' }), beds[0]);
      suspect(curtis, bare ? { complies: 0.4, courage: 0.5, holds: 'phone' } : mood === 'fights' ? { complies: 0.1, courage: 0.75, weapon: 'revolver', holds: 'gun' } : mood === 'fakes' ? { fakes: true, weapon: 'revolver', courage: 0.6 } : { complies: 0.6, holds: 'gun', weapon: 'revolver', courage: 0.5 });
    }
    if (!gone.has('Danny')) {
      const danny = join(g.people.add('man_track_jacket', { at: house.rooms[beds[1]].at, facing: turn, name: 'Danny', voice: 'man' }), beds[1]);
      suspect(danny, armed ? { complies: 0.3, courage: 0.5, weapon: 'pistol' } : { complies: 0.4, courage: 0.7, holds: 'phone', hesitates: 2, foreign });
    }
    if (!gone.has('Tina')) {
      const tina = join(g.people.add('woman_long_hair', { at: closet ? closet.at : house.rooms[beds[2]].at, facing: closet?.facing ?? 0, name: 'Tina', voice: 'woman_young' }), beds[2]);
      suspect(tina, { complies: 0.85, courage: 0.1, hesitates: 1.2, holds });
    }
    if (two && !gone.has('Vince')) {   // behind the bathroom door, which he has locked
      const bath = house.door('bathroom', 'landing'), vince = join(g.people.add('man_hoodie', { at: house.rooms.bathroom.at, facing: bath.position, name: 'Vince', voice: 'man', seed: 'vince' }), 'bathroom');
      bath.locked = true; bath.strength = 2; suspect(vince, r.chance(Math.min(1, 0.5 * guns)) ? { fakes: true, weapon: 'pistol', courage: 0.55 } : { complies: 0.5, courage: 0.3, holds: 'phone' });
    }

    // not in the house yet: he comes in at the back when the lights go; of two officers' worth of trouble one comes up the stairs to them
    const eddie = join(g.people.add('man_heavy_coat', { at: [9, -17], facing: 270, name: 'Eddie', voice: 'man_russian', doing: 'smoke' }), 'kitchen', true);
    const ray = two ? join(g.people.add('man_denim_cap', { at: [10.2, -17.4], facing: 90, name: 'Ray', voice: 'man', seed: 'ray', doing: 'smoke' }), 'landing', true) : null;
    // the woman who called it in: she is in the house herself, and nobody has told you
    const denise = join(g.people.add('woman_long_cardigan', { at: [-9, -17], facing: 90, name: 'Denise', voice: 'woman_warm' }), 'living', true);

    const rooms: Room[] = ROOMS.map(([key, label]) => ({ key, label, done: false, looked: false, t: 0, seen: 0 }));
    house.closets.forEach((c, i) => { if (UP.includes(c.room)) rooms.push({ key: `closet:${i}`, label: ROOMS.find((q) => q[0] === c.room)![1].replace('bedroom', 'closet'), closet: i, done: false, looked: false, t: 0, seen: 0 }); });
    if (start) for (const q of rooms) q.done = q.looked = start === 'room' ? false : from?.todo ? !from.todo.includes(q.key) : start === 'dark' || !(q.closet !== undefined || UP.includes(q.key));

    /** Sixteen places in each room, those of them that one sees from its middle: one of them in every step, until most of them have been in somebody's picture. */
    const places = new Map<string, V3[]>(), looks = (r: Room, p: (typeof g.players)[number]): boolean => {
      let all = places.get(r.key); if (!all) { const { min, max, at } = house.rooms[r.key], k = [0.13, 0.38, 0.62, 0.87], eye = at.clone().setY(at.y + 1.5); places.set(r.key, (all = k.flatMap((x) => k.map((z) => new THREE.Vector3(min.x + (max.x - min.x) * x, at.y + 1.1, min.z + (max.z - min.z) * z))).filter((v) => g.world.sees(eye, v)))); }
      const i = Math.round(g.time * 60) % all.length, v = all[i]; if (v && !(r.seen & (1 << i)) && (flat(v, p.position) < 0.9 || p.cam.inFrame(v, { seen: true }))) r.seen |= 1 << i;
      let n = 0; for (let k = 0; k < all.length; k++) n += (r.seen >> k) & 1; return n >= all.length * 0.6;
    };

    /** Walls and shut doors between two places: none, one, or two, and 3 for two of them on the same floor, for a ceiling is less in the way of a voice. */
    const between = (a: V3, b: V3): number => { const d = b.clone().sub(a), l = d.length(); let n = 0; d.divideScalar(l || 1); for (let t = 0; n < 2 && t < l; n++) { const hit = g.world.ray(a.clone().addScaledVector(d, t), d, l - t, { people: false }); if (!hit) break; t += hit.distance + 0.3; } return n === 2 && Math.abs(d.y * l) < 1.6 ? 3 : n; };
    /** She cries until somebody has found her; in writing at once, and then again and again. Through two doors one would hear nothing of it, and is told to follow it: it grows by what they swallow. */
    const cries = (p: Person) => { const sob = g.sound.play('sob', { at: p, gain: 5 }), up = (v: V3, y: number) => v.clone().setY(v.y + y); g.run(function* () { yield 0.7; for (let n = 0; p.alive && p.answer !== 'complies'; n++) { sob.gain += ([2, 5, 12, 35][Math.min(...g.players.map((q) => between(up(q.position, 1.5), up(p.position, 1.1))))]! - sob.gain) * 0.5; if (n % 50 === 0) hear(s, 'sob', p.position); yield 0.1; } sob.stop(0.4); }); };
    const s = {
      house, ruiz, dwyer, spills, join, looks, cries, hinted: g.tries > 0 || g.demo || start === 'room', cuffHint: g.tries > 0 || g.demo || start !== '', cuffTold: false, shouted: false, hint: null as Person | null, back: false, team, cast, rooms, eddie, ray, denise, two, caller: rng.fork('caller').chance(g.seed === 1 ? 1 : 0.75) ? 'waits' : 'done' as 'waits' | 'calls' | 'done', cruiser,
      stage: (start ? 'inside' : 'street') as 'street' | 'inside' | 'dark' | 'leave', shots: from?.shots ?? 0, taken: gone.size - (from?.killed ?? 0), killed: from?.killed ?? 0, lost: false, queue: [] as One[], busy: false, lastNews: 0, rds: [-1, -1],
      checkpoint: !!start, stuck: 0, before: from?.time ?? 0, before0: start === 'room' ? 0 : gone.size, nextNoise: 30,
      /** In a challenge: what the buttons are, and whether anybody was hit. */
      tip: (text: string, seconds = 5) => g.ui.tell(text, { seconds }), hurt: false, goal: 0, mark: null as V3 | null, lit: false, walk: { at: -9, left: 0 },
      save: () => {}, now: (): From | null => null, hides: () => {}, said: -9, called: -9, clears: null as Person | null, spoke: -9, noises: [] as Noise[], heard: 0, over: false, talks: false, mapped: false, orders: deck(rng.fork('cuffs'), [...ORDERS]),
      /** The officers who can still do something: of two, those on their feet. */
      up: () => (two ? g.players.filter((p) => p.alive && !p.out) : g.players),
    };
    if (start === 'room') { s.taken = 0; s.nextNoise = 999; }

    // light: a lamp or two that somebody left on, the rest is yours to bring
    const lit = rng.fork('lamps').chance(0.6);
    if (start !== 'room' && start !== 'dark') { house.rooms[start ? 'living' : 'kitchen'].light(true); house.rooms[beds[0]].light(lit); }
    const tv = g.light.lamp({ kind: 'panel', lm: 170, kelvin: 8500, size: [0.4, 0.3], at: [1.15, 1.2, 5.4], look: [-0.4, 1.4, 2.4], bare: true });
    const murmur = g.sound.play('tv_static', { at: tv, gain: 0.35 });
    const glow = g.every(0.17, () => { tv.level = g.rng.range(0.45, 1); });
    const dark = () => { glow.stop(); tv.on = false; murmur.stop(); house.power = false; };

    /** Once in cuffs they are told to get down by the wall: there nobody has to climb over them, and they stand in nobody's picture. Whoever lies stays where he is. */
    const settle = (one: One) => g.run(function* () {
      const p = one.p; yield 0.5; if (!p.alive || /prone|kneel|sit/.test(p.busy)) return;
      const at = p.position, up = (v: V3, y: number) => v.clone().setY(at.y + y), others = cast.filter((c) => c !== one && c.active && !c.out && c.p.alive), doors = (house as any).doors as { position: V3 }[];
      let best: V3 | null = null, wall = 0, least = 9;
      for (let i = 0; i < 16; i++) for (const d of [0.45, 0.8, 1.2]) {
        const a = i * 22.5 * RAD, q = new THREE.Vector3(at.x + Math.sin(a) * d, at.y, at.z - Math.cos(a) * d), floor = g.world.ground(q.x, q.z, at.y + 0.5).y;
        if (Math.abs(floor - at.y) > 0.08 || !g.world.sees(up(at, 0.45), up(q, 0.45)) || !g.world.sees(up(at, 1.1), up(q, 1.1)) || doors.some((x) => Math.abs(x.position.y - at.y) < 1.2 && flat(x.position, q) < 0.95) || others.some((c) => Math.abs(c.p.position.y - at.y) < 1 && flat(c.p.position, q) < 0.75)) continue;
        let near = 1.2, side = 0; for (let k = 0; k < 8; k++) { const h = g.world.ray(up(q, 0.9), new THREE.Vector3(Math.sin(k * 45 * RAD), 0, -Math.cos(k * 45 * RAD)), 1.2, { people: false }); if (h && h.distance < near) { near = h.distance; side = k * 45; } }
        const score = near < 0.28 ? 9 : near + d * 0.35; if (score < least) { least = score; best = q; wall = side; }
      }
      if (best) { const walk = p.goTo(best, { speed: 0.9, near: 0.12 }), since = g.time; yield () => walk.done || g.time - since > 2.5 || (p as any).led; if ((p as any).led) return; const turn = p.face(wall); yield () => turn.done || g.time - since > 4 || (p as any).led; }
      if (p.alive && !(p as any).led) p.act('kneel');
    });

    /** Does one of them see this place, or may he with half a turn of his head? Nobody appears there. */
    const watched = (at: V3, up = 0.9) => s.up().some((q) => q.cam.maySee(at.clone().setY(at.y + up)));

    /** The caller goes where nobody can look just now: into a closet, a corner. */
    s.hides = () => {
      const p = denise, away = (h: Nook) => Math.min(...s.up().map((q) => Math.hypot(h.at.x - q.position.x, h.at.z - q.position.z) + Math.abs(h.at.y - q.position.y) * 2));
      const corner = (n: string): Nook => ({ kind: 'corner', room: n, at: house.spots[`${n}_corner`], facing: house.views[`${n}_corner`] ?? 0, low: true, door: null });
      const nooks: Nook[] = [...house.hides, ...house.closets.map((c): Nook => ({ kind: 'closet', room: c.room, at: c.at, facing: c.facing, low: false, door: c.door })), ...['kitchen', 'dining', 'living', 'bathroom', 'bedroom2'].map(corner)];
      const far = nooks.filter((h) => away(h) > 5 && !watched(h.at)).sort((a, b) => away(b) - away(a));
      const spot = far[g.rng.int(0, Math.min(3, far.length - 1))];
      spot.door?.close(); p.position.copy(spot.at); p.face(spot.facing); p.crouch = spot.low;
      suspect(p, { complies: 0.9, courage: 0.1, holds: 'phone', hesitates: 1.4 });
      cast.find((c) => c.p === p)!.active = true; s.caller = 'done'; s.lastNews = g.time; s.nextNoise = g.time + 12; g.log('caller hides', spot.kind, spot.room);
      cries(p); g.run(function* () { yield () => !p.alive || p.answer === 'complies'; yield 1.4; if (p.alive) p.say('It was me. I\'m the one who called.', { mood: 'scared' }); });
    };

    // ---- rules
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

    // whoever has given up is offered with "Cuff" as soon as one stands beside him; only who keeps away is told so
    g.people.on('answer', ({ who, answer }) => { if (answer === 'complies' && s.hint === who) { s.hint = null; g.ui.tell(''); } if (answer === 'complies' && !s.cuffHint) g.after(5, () => { if (!s.lost && !s.cuffHint && !s.taken && who.alive && !who.cuffed && !((who as any).body.bound > 0.01)) { s.cuffHint = s.cuffTold = true; g.ui.tell('Go up to them and hold {interact}.', { title: 'Cuff them', seconds: 5 }); } }); });
    g.people.on('shot', ({ who, by, armed, surrendered, cuffed, killed }) => {
      const one = cast.find((c) => c.p === who);
      if (killed && one) { s.killed++; one.found = true; s.lastNews = g.time; }
      if (!g.players.includes(by as never) || s.lost) return; s.hurt = true;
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
    if (start === 'room') return s;

    // Ruiz takes them out one after the other; meanwhile you are alone
    g.run(function* () {
      const talk = rng.fork('Ruiz'), takes = deck(talk, ['Got you. Walk. Watch your step.', 'I\'ll walk this one out. Stay sharp.', 'Come on. Outside. You wait for me, partner.', 'On your feet. Slowly.', 'This one\'s mine. Don\'t go up without me.', 'Let\'s go. Mind the step.']);
      const back = deck(talk, ['One more on the curb. Coming back in.', 'Dwyer has that one. I\'m on my way back.', 'One more outside. Two minutes. Don\'t start without me.', 'That one\'s talking already. I\'m coming in.']);
      for (let n = 0; ; ) {
        const next = () => s.queue.findIndex((c) => !c.p.wounded);   // whoever is wounded waits where he lies, and nobody says a word about him, until somebody has patched him up
        yield () => ruiz.healthy && next() >= 0;
        const one = s.queue.splice(next(), 1)[0]!, p = one.p;
        yield 0.6;
        if (s.lost) return;   // he has other things to see to now
        if (!p.alive) continue; if (!ruiz.healthy || p.wounded) { s.queue.unshift(one); continue; }
        const line = (): string => { const t = takes(); return /go up/.test(t) && p.position.y > 2.4 ? takes() : t; };   // not to somebody who is up already
        s.busy = true; ruiz.say(one.safe ? 'It\'s over, ma\'am. I\'ll walk you out.' : line(), { mood: 'calm' });
        const place: [number, number] = [0.2 + (n % 6) * 1.2 + (n > 5 ? 0.6 : 0), n > 5 ? 7.3 : n % 2 ? 8.2 : 8.1]; n++;   // on the curb, side by side, a second row behind them
        yield ruiz.escort(p, place, { speed: T.ruiz }); s.busy = false;
        if (!ruiz.healthy || !p.alive || p.wounded) { if (p.alive) s.queue.unshift(one); n--; continue; }   // one of them was hit on the way: the man waits where he is, until somebody has helped him or Ruiz up
        one.out = true; p.act(one.safe ? 'stand' : 'kneel'); g.log('out', p.name);
        if (s.stage !== 'leave' && !s.lost && talk.chance(0.7)) ruiz.say(back(), { radio: true });
      }
    });
    team.on('down', () => { g.log('Ruiz down'); g.ui.tell('Ruiz is hit. Hold {interact} beside him.', { title: 'Officer down' }); });

    // ---- the night
    const now = (at: From['at']): From => ({ at, gone: [...gone, ...cast.filter((c) => !free(c)).map((c) => c.p.name)], killed: s.killed, shots: s.shots, time: s.before + g.time, todo: rooms.filter((q) => !q.done).map((q) => q.key) }), save = (name: string, at: From['at']) => g.checkpoint(name, now(at));
    const comesIn = function* () {
      g.sound.play('switch_light', { at: kitchen, gain: 1.5 }); for (const p of g.players) p.fear = 0.6; g.cam.glitch(0.35, 0.3);
      yield 1.6;
      const back = house.door('kitchen', 'outside'); back.locked = false; back.open(0.25);
      g.sound.play('door_slam', { at: back.position, gain: 25 }); g.sound.play('dishes', { at: kitchen, gain: 10 }); hear(s, 'door_slam', back.position);   // on the floor above as well, over his own breath: Ruiz speaks of it
      const seen = watched(kitchen); eddie.position.copy(kitchen); eddie.stop(); s.back = true; cast.find((c) => c.p === eddie)!.active = true;
      const mood = rng.fork('nerve'), against = [...g.players, ruiz];
      eddie.fight({ against, weapon: 'revolver', skill, courage: Math.min(1, mood.range(0.3, 0.6) * bold), hold: true, ...(seen ? { from: [1.4, -7.4] as [number, number] } : {}) });   // whoever still stands in the kitchen sees him come through the door
      if (ray) { ray.stop(); ray.position.copy(landing); cast.find((c) => c.p === ray)!.active = true; ray.fight({ against, weapon: 'pistol', skill, courage: Math.min(1, mood.range(0.35, 0.6) * bold), from: [1.4, -8] }); }
      s.stuck = g.time;
      yield 1.5; if (s.lost) return;   // he lies there: nobody asks him about the lights, and there is nothing more for him to do
      // where he is decides what he can say: out on the street, on his way with somebody, or here
      const close = g.players.some((p) => p.position.distanceTo(ruiz.position) < 6 && Math.abs(p.position.y - ruiz.position.y) < 1.5);
      if (ruiz.healthy) { if (house.roomAt(ruiz.position) === null) yield ruiz.say('Did you kill the lights? I\'m still outside.', { radio: true }); else if (s.busy || !close) yield ruiz.say('Did you kill the lights?', { radio: !close }); else yield ruiz.say('[whisper] That was the back door. Somebody\'s downstairs.'); }
      if (!s.lost) g.ui.goal(two ? 'Two men came in downstairs' : 'Somebody came in downstairs');
    };
    g.run(function* () {
      if (!start) {
        if (!g.challenge) g.ui.goal('Clear the house. Bring everybody out.');
        if (!g.demo && !g.challenge) {
          yield 0.8;
          yield g.sound.speak(two ? 'Fourteen, female caller says seven or eight people inside. More than one gun.' : 'Fourteen, female caller says four or five people inside. At least one gun.', { voice: 'woman_dispatcher', radio: true });
          if (s.stage === 'street') ruiz.say('You\'re first. I\'m right behind you.');
        }
        yield () => g.players.some((p) => p.position.distanceTo(door) < 2.2) || house.door().isOpen;
        g.people.order('Police! Search warrant!');
        yield () => house.door().isOpen;
        s.stage = 'inside'; g.log('door in'); for (const p of g.players) p.fear = 0.45;
      } else if (start === 'stairs') {
        if (from?.todo?.some((k) => !UP.includes(k))) g.ui.goal('Clear the house. Bring everybody out.'); // he had left before all of the ground floor was looked through (`resume`)
        else { if (!g.challenge) g.ui.goal('Upstairs. Bring everybody out.'); yield 1; yield ruiz.say('Ground floor\'s ours. Go on up.'); }
      }
      if (start === 'dark') { dark(); s.stage = 'dark'; yield* comesIn(); return; }

      // the light goes when you are upstairs and think you know the house
      yield () => rooms.filter((q) => UP.includes(q.key) && q.looked).length >= T.dark && g.players.some((p) => UP.includes(house.roomAt(p.position) ?? '')) && !cast.some((c) => c.found && free(c));
      yield g.rng.range(2, 6);
      dark(); s.stage = 'dark'; g.log('POWER CUT'); save('the dark house', 'dark');
      yield* comesIn();
    });
    s.save = () => save('the stairs', 'stairs'); s.now = () => now('stairs');

    g.after(38, () => { if (!g.over) { const ring = g.sound.play('phone_ring_old', { at: dining, gain: 0.8 }); hear(s, 'phone_ring_old', dining); g.after(11, () => ring.stop(0.1)); } });
    return s;
  },

  /** Whoever puts the page away inside goes on from the stairs, with the rooms that are clear by then and without those who are out. Not while somebody he has found is still free, somebody of them is hurt, or in the dark: then what was kept before stands. */
  resume: (_g, s) => (s.stage === 'inside' && !s.lost && s.ruiz.healthy && s.up().every((p) => p.alive) && !s.cast.some((c) => c.active && c.found && free(c)) ? s.now() : null),

  /** The torch lights the sleeves of whoever carries it, wherever he is seen from; and noises are written for whoever has asked for it. */
  show(g, s) { const l = s.spills[g.player.n - 1]!; l.position.copy(g.cam.position); l.position.y += 0.12; l.quaternion.copy(g.cam.quaternion); l.on = g.player.torch.on; writes(g, s); },

  update(g, s) {
    if (s.lost) return;
    const all = s.up(), me = all[0] ?? g.player, down = g.players.every((p) => !p.alive || p.out), { house, cast, rooms } = s, near = (at: V3) => Math.min(...all.map((p) => p.position.distanceTo(at)));
    for (const p of all) if (p.input.consume('shout')) { s.shouted = true; g.as(p, () => g.people.order()); }

    for (const one of cast) {
      // the first click of the cuffs: he says what every officer says
      if (!one.told && !one.p.cuffed && ((one.p as any).body.bound ?? 0) > 0.06) { one.told = true; const who = [...all].sort((a, b) => a.position.distanceTo(one.p.position) - b.position.distanceTo(one.p.position))[0]; if (g.time - s.said > 3) { s.said = g.time; const line = s.orders(); if (!line.startsWith('Other')) who?.person?.say(line); else g.after(g.tune.cuffs * 0.6, () => { if (one.p.cuffed || (one.p as any).body.bound > 0.06) who?.person?.say(line); }); } }
      if (one.p.armed) one.armedOnce = true;
      if (one.p.answer !== 'complies') one.gave = -1; else if (one.gave < 0) one.gave = g.time;
      const at = one.p.position;
      // out of the house and away: the units outside shout, run after him, and have him some seconds later. Whoever turns back is nobody's yet
      const away = free(one) && one.active && s.stage !== 'street' && (at.z < -11 || at.z > 9 || Math.abs(at.x) > 7);
      if (away && !one.caught) { one.caught = g.time + g.rng.range(5, 8); s.lastNews = g.time; g.log('runner out', one.p.name); g.after(0.9, () => { if (one.caught && free(one)) g.sound.speak('Police! Stop right there!', { voice: 'man', at: one.p.position.clone().setY(one.p.position.y + 1.6), mood: 'angry', loud: true }); }); }
      else if (!away) { if (at.z > -10 && at.z < 8 && Math.abs(at.x) < 6) one.caught = 0; }
      else if (g.time > one.caught) {
        one.found = true; one.p.peace(); if (one.p === s.denise) { one.safe = true; one.p.act('surrender'); g.after(4, () => one.p.stop()); } else { one.p.act('lie'); one.p.cuffed = true; } one.out = true; s.taken++; s.lastNews = g.time; g.log('runner caught', one.p.name);
        s.dwyer.say(one.p.voice.startsWith('woman') ? 'Your runner\'s out here. I\'ve got her.' : at.z < 0 ? 'Got your runner in the alley. He\'s in cuffs.' : 'Got your runner out front. He\'s in cuffs.', { radio: true });
      }
      const by = s.stage === 'street' /* a face at a window is nobody found yet */ || one.found || !one.p.alive ? undefined : all.find((p) => one.p.position.distanceTo(p.position) < 9 && p.cam.inFrame(one.p.position.clone().setY(one.p.position.y + 1.2), { seen: true }));
      if (by) {
        one.found = true; s.lastNews = g.time; g.log('found', one.p.name, 'in', house.roomAt(one.p.position) ?? 'the open'); by.fear = Math.max(by.fear, 0.3);
        // one hint, only for whoever does not shout by himself, and it goes as soon as nobody needs it
        if (!s.hinted && !s.shouted && s.stage !== 'street') g.after(1.6, () => { if (!s.hinted && !s.shouted && !s.lost && one.p.alive && one.p.answer !== 'complies' && !one.p.cuffed) { s.hinted = true; s.hint = one.p; g.ui.tell('Press {shout} to shout, hold {aim} to aim.', { title: 'Make them give up', seconds: 5 }); } });
      }
    }

    // a room is clear once somebody has stood in it and looked round, and nobody is left in there: not even somebody he has not seen yet
    const at = new Map(all.map((p) => [p, house.roomAt(p.position)])), inside = cast.filter((c) => c.active && free(c)).map((c) => ({ c, room: house.roomAt(c.p.position) }));
    for (const r of rooms) {
      if (r.done) continue; const shut = r.closet === undefined ? null : house.closets[r.closet]!, room = shut ? shut.room : r.key, there = all.filter((p) => (shut ? shut.door.isOpen && p.position.distanceTo(shut.front) < 2.6 && Math.abs(p.position.y - shut.front.y) < 1 : at.get(p) === r.key));
      if (!r.looked && there.length && !inside.some((x) => x.room === room && x.c.found)) { r.t += 1 / 60; let round = !!shut || r.key === 'landing'; if (!round) for (const p of there) round = s.looks(r, p) || round; r.looked = round && r.t > (shut ? 0.5 : 1.1); }
      if (!r.looked || inside.some((x) => x.room === room)) continue;
      r.done = true; s.lastNews = g.time; g.log('clear', r.label); const by = there[0]; if (!by) continue;
      by.input.rumble({ weak: 0.25, seconds: 0.08 }); if (r.key !== 'landing' && !g.challenge && g.time - s.called > 1) { s.called = g.time; s.clears = by.person ?? null; }   // one call for all that is clear by now: a bedroom and its closet become so together
    }
    // while others are talking, or draw breath to, it waits for a moment and no longer: said at the next door it would be a lie
    if (g.people.all.some((q) => q.talking)) s.spoke = g.time;
    if (s.clears) { if (g.time - s.spoke > 0.45) { s.clears.say('Clear!', { loud: false }); s.clears = null; } else if (g.time - s.called > 1.6) s.clears = null; }

    // the ground floor is done: go on from the stairs after a loss
    if (!s.checkpoint && all.some((p) => house.roomAt(p.position) === 'landing') && cast.filter((c) => !c.up && !c.late && c.p.name === 'Rose').every((c) => c.p.cuffed || !c.p.alive)) { s.checkpoint = true; s.save(); }

    // still in there: people, rooms nobody has looked through, and rooms nobody could call clear
    const left = cast.filter((c) => free(c) && c.active), rest = rooms.filter((r) => !r.looked), todo = rooms.filter((r) => !r.done), cuffs = s.taken - cast.filter((c) => c.safe).length;

    // those who are still hidden give themselves away, sooner or later
    if (s.stage !== 'street' && g.time > s.nextNoise) {
      const q = g.tune.quiet * (rest.length ? 1 : 0.4); s.nextNoise = g.time + g.rng.range(q * 0.73, q * 1.27);
      const hid = left.filter((c) => !c.found || near(c.p.position) > 5);
      if (hid.length) { const w = g.rng.pick(hid), id = g.rng.pick(rest.length ? ['creak_floor', 'creak_floor', 'bed_creak', 'impact_thud'] as const : ['cough', 'impact_thud'] as const); g.sound.play(id, { at: w.p, gain: LOUD[id] }); hear(s, id, w.p.position); }
    }
    if (!g.challenge || g.challenge === 'whole-house') {
      if (s.stage !== 'street' && s.stage !== 'leave' && !rest.length && left.length && g.time - s.lastNews > 14) { s.lastNews = g.time; g.ui.goal(still(left[0].p, all, left[0].p === s.denise)); }
      if (s.stage === 'street' && g.time - s.lastNews > 22) { s.lastNews = g.time; g.ui.tell('The front door is yours. Kick it in.'); }
      const asks = all.some((p) => p.input.consume('map')); if (asks) s.mapped = true;
      if (asks || ((s.stage === 'inside' || s.stage === 'dark') && todo.length && g.time - s.lastNews > 40)) {
        s.lastNews = g.time;
        g.ui.tell(todo.length ? `Not cleared: ${todo.slice(0, 3).map((r) => r.label).join(', ')}${todo.length > 3 ? `, ${todo.length - 3} more` : ''}` : left.length ? 'Every room cleared. Somebody is still in here.' : 'House clear. Walk out.', { title: `${cuffs} in cuffs`, seconds: 5 });
      }
      // it is over with whoever came in at the back: a word about it, and what is left to do
      const came = [s.eddie, ...(s.ray ? [s.ray] : [])];
      if (s.back && s.stage === 'dark' && !s.over && came.every((p) => !p.alive || p.cuffed)) {
        s.over = true; s.lastNews = g.time; const dead = came.filter((p) => !p.alive).length, shots = dead > 0 || s.shots > 0 || g.players.some((p) => p.health < 100) || !s.ruiz.healthy, more = () => cast.some((c) => c.active && free(c)) || rooms.some((r) => !r.looked);
        if (more()) g.run(function* () {
          s.talks = true; yield 1.6;
          if (shots && !s.lost) { yield g.sound.speak('Fourteen, we have calls about shots fired. Is everybody all right?', { voice: 'woman_dispatcher', radio: true }); yield 0.4; if (!s.lost) yield me.person!.say(dead > 1 ? 'Two down. We\'re still searching the house.' : dead ? 'One down. We\'re still searching the house.' : 'We\'re all right. Still searching the house.'); }
          else if (!s.lost && s.ruiz.healthy) yield s.ruiz.say('That\'s who came in the back. Let\'s finish the house.', { radio: s.ruiz.position.distanceTo(me.position) > 7 });
          s.talks = false; if (s.lost || s.stage !== 'dark' || s.caller === 'calls' || !more() || cast.some((c) => c.p === s.denise && c.active)) return;
          const hid = cast.find((c) => c.active && free(c)); g.ui.goal(rooms.some((r) => !r.done) || !hid ? 'Search the rest of the house' : still(hid.p, s.up())); if (!s.mapped) { yield 1.5; g.ui.tell('{map} shows what is left.', { seconds: 5 }); }
        });
      }
    }

    // all of them: out into the light
    if (s.back && s.stage === 'dark' && !left.length && !rest.length && s.caller === 'waits') {
      s.caller = 'calls'; g.log('THE CALLER');
      g.run(function* () {
        yield 2.5; yield () => !s.talks; if (s.ruiz.healthy && !s.busy) yield s.ruiz.say(s.killed ? 'That\'s all of them. You all right?' : 'That\'s all of them. Nice work.', { mood: 'calm' }); else yield 1.5;
        yield 1; g.sound.play('radio_signals');
        yield g.sound.speak('Fourteen, that caller is still on the line. She says she\'s in the house with you.', { voice: 'woman_dispatcher', radio: true });
        s.hides(); for (const q of g.players) q.fear = 0.5;
        g.ui.goal('The caller is hiding in here. Listen.');
        yield g.sound.speak('She\'s hiding. She has a phone in her hand. Take it easy in there.', { voice: 'woman_dispatcher', radio: true });
      });
    } else if (s.back && s.stage === 'dark' && !left.length && !rest.length && s.caller === 'done') {
      s.stage = 'leave'; g.ui.goal('House clear. Walk out the front.'); g.log('ALL DONE');
      g.run(function* () { yield 0.8; yield () => !s.talks; yield me.person!.say('House is clear. Coming out.'); yield g.sound.speak('Copy, fourteen. House clear.', { voice: 'woman_dispatcher', radio: true }); });
    }
    // how he stands beside others in the same house: on the scale of what counts at the end
    g.standing(Math.max(0, (s.taken + cast.filter((c) => !free(c) && !c.out && c.p.alive).length) * 1000 + s.rooms.filter((r) => r.done).length * 50 - s.shots * 60), 'points');
    if (s.stage === 'leave' && all.length && all.every((p) => p.position.z > 7.2)) {
      const t = Math.round(s.before + g.time), alive = cast.filter((c) => c.active).length + s.before0 - s.killed;
      g.end({ won: true, title: s.killed ? 'HOUSE CLEAR' : 'EVERYBODY OUT ALIVE', lines: [`${alive} brought out alive, ${s.killed} dead`, `${s.shots} shot${s.shots === 1 ? '' : 's'} fired, ${Math.floor(t / 60)} min ${t % 60} s`, s.killed ? 'The review board will watch this tape.' : 'Nobody will ever ask to see this tape.'], score: Math.max(0, alive * 1000 - s.shots * 60 - Math.max(0, t - 180) * 3 + (me.health > 99 ? 500 : 0)) });
    }

    // the units outside have the street and the alley
    if (!g.challenge || g.challenge === 'whole-house') for (const p of all) if (p.position.z < -12.5 || p.position.z > 16.5 || Math.abs(p.position.x) > 9) { p.warp([Math.min(8, Math.max(-8, p.position.x)), Math.min(15.5, Math.max(-11.5, p.position.z))], p.heading + 180); p.ui.tell('Outside is covered. The house is yours.'); }

    // shots are counted by the rounds that are gone; whoever falls or leaves has not fired what he still had
    g.players.forEach((p, k) => { const gun = p.weapons.current, n = gun ? gun.rounds + gun.spare : -1; if (n >= 0 && n < s.rds[k]!) s.shots += s.rds[k]! - n; s.rds[k] = n; });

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
    const i = g.player.n - 1, me = g.player.position, bot = plan(s, i), { house, cast, rooms } = s, up = (v: V3, y: number) => new THREE.Vector3(v.x, v.y + y, v.z);
    const live = cast.filter((c) => free(c) && c.active), mate = g.players.find((p) => p !== g.player && p.alive && !p.out);
    if (s.stage === 'street') {   // one on each side of the door, as they are taught; the second leaves it to the first, unless nothing happens
      const d = house.door(), at = house.spots.door, second = i === 1 && g.time < 14 && g.players[0]!.alive;
      if (pad.walkTo(second ? [at.x - 1.25, at.z + 0.55] : at, { near: second ? 0.35 : 0.9 }) && pad.lookAt(up(d.position, 1.15)) && !second) pad.press('interact'); return;
    }
    if (s.stage === 'leave') return void pad.walkTo([house.spots.door.x + i * 0.9, 9.5]);

    // whoever raises a gun is shot; whoever only holds one is told to drop it, with the sights on him, and gets a moment to think about it
    const sees = (p: Person) => Math.abs(p.position.y - me.y) < 1.6 && p.position.distanceTo(me) < 9 && g.world.sees(g.cam.position, p.joint('chest').getWorldPosition(new THREE.Vector3()), [p, p.object, g.player.person, g.player.person?.object]);
    const shouts = (every: number) => { if (g.time > bot.shout) { bot.shout = g.time + every; pad.press('shout'); } };
    // it has eyes in front only, and needs a moment to take in what it sees, as people do
    const ahead = (p: Person) => { const x = p.position.x - me.x, z = p.position.z - me.z, h = g.player.heading * RAD; return (x * Math.sin(h) - z * Math.cos(h)) / (Math.hypot(x, z) || 1) > 0.55; };
    for (const { p } of live) { const at = bot.aware.get(p), front = ahead(p); if (!p.armed || p.answer === 'complies' || !sees(p) || (at === undefined && !front && p.answer !== 'fights')) bot.aware.delete(p); else if (at === undefined) bot.aware.set(p, g.time + (front ? 0 : 0.6)); }   // whoever fires behind him is heard
    const knows = (c: One) => { const at = bot.aware.get(c.p); return at !== undefined && g.time - at > 0.45; };
    const foe = live.find((c) => c.p.answer === 'fights' && knows(c)), gun = live.find((c) => knows(c));
    if (foe && pad.shoot(foe.p)) return;
    if (gun) { pad.lookAt(gun.p, { speed: 170 }); pad.set('aim', true); shouts(1.7); if (gun.p.position.distanceTo(me) < 2) pad.vector('move', 0, -0.7); return; }

    // Ruiz lies there: whoever is nearer goes to him first, and goes on although the way round the stairs takes him further from him for a moment
    const lies = !s.ruiz.healthy && s.ruiz.alive; bot.helps = lies && (bot.helps || !mate || (!plan(s, 1 - i).helps && s.ruiz.position.distanceTo(me) <= s.ruiz.position.distanceTo(mate.position)));
    if (bot.helps && !live.some((c) => c.found && c.p.answer === 'fights')) { if (pad.walkTo(s.ruiz, { near: 1.4 }) && pad.lookAt(s.ruiz)) pad.set('interact', true); return; }
    // a step back from whoever was cuffed, and out of the other one's picture
    if (g.time < bot.back) { pad.vector('move', 0.35 - i * 0.7, -0.8); return; }
    // one at a time, and of two officers each takes whoever is nearer to him
    const found = live.filter((c) => c.found), to = (c: One | undefined, p: { position: V3 } | undefined) => (c && p ? c.p.position.distanceTo(p.position) : 0);
    if (bot.mark && !live.some((c) => c.p === bot.mark)) { if (bot.mark.alive) bot.back = g.time + 0.9; bot.mark = null; bot.look = 0; bot.pressed = 0; }
    if (g.time > bot.look) {
      bot.look = g.time + 1; const near = [...found].sort((a, b) => to(a, g.player) - to(b, g.player));
      if (!mate) bot.mark ??= near[0]?.p ?? null; else if (near.length < 2) bot.mark = near[0] && to(near[0], g.player) <= to(near[0], mate) - i * 0.01 ? near[0].p : null;
      else { let best: One | null = null, least = 1e9; for (const a of near) for (const b of near) if (a !== b) { const sum = to(a, g.player) + to(b, mate); if (sum < least - 0.01) { least = sum; best = a; } } bot.mark = best?.p ?? null; }
    }
    const todo = rooms.filter((r) => !r.looked && r.key !== plan(s, 1 - i).room), all = rooms.filter((r) => !r.looked), where = (r: Room) => (r.closet === undefined ? house.rooms[r.key].at : house.closets[r.closet].front), far = (r: Room) => flat(where(r), me) + Math.abs(where(r).y - me.y) * 3;
    const next = (s.two ? todo : all).sort((a, b) => (s.two ? far(a) - far(b) : 0))[0] ?? all[0];
    const who = live.find((c) => c.p === bot.mark) ?? (next ? null : live[0]);
    // not on the other one's heels: he goes first, and nobody walks before his lens
    if (mate && mate.position.distanceTo(me) < 1.7 && !(who && who.p.answer === 'complies' && who.p.position.distanceTo(me) < 1.6)) {
      const dx = mate.position.x - me.x, dz = mate.position.z - me.z, d = Math.hypot(dx, dz) || 1, h = g.player.heading * RAD, ahead = (dx * Math.sin(h) - dz * Math.cos(h)) / d, k = mate.heading * RAD, before = (-dx * Math.sin(k) + dz * Math.cos(k)) / d;
      if (ahead > 0.6 && (i === 1 || before < 0.4) && bot.waits < 1.4) { bot.waits += 1 / 60; if (d < 1.2) pad.vector('move', dx * Math.cos(h) + dz * Math.sin(h) > 0 ? -0.6 : 0.6, -0.6); else pad.look(Math.sin(g.time * 1.7) * 0.4, 0); return; }
    } else bot.waits = Math.max(0, bot.waits - 1 / 120);
    bot.room = who ? '' : next?.key ?? '';
    if (who) {
      const p = who.p, easy = p.answer === 'complies';
      if (!pad.walkTo(p, { near: easy ? 1.1 : 3 })) { if (!easy && p.position.distanceTo(me) < 7 && sees(p)) shouts(2.6); return; }
      if (easy && ++bot.pressed > 260) { if (bot.pressed > 320) bot.pressed = 0; pad.vector('move', 0.5, -1); return; }   // in each other's way: a step back, and again
      pad.lookAt(p); pad.set('aim', !easy); pad.set('interact', easy); if (!easy) shouts(2.6);
      return;
    }
    if (!next) {   // nothing to do for the moment: from the middle of the room he watches what his partner does
      if (mate && flat(mate.position, me) < 2.2 && Math.abs(mate.position.y - me.y) < 1) return void pad.lookAt(new THREE.Vector3(me.x * 2 - mate.position.x, me.y + 1.2, me.z * 2 - mate.position.z), { speed: 80 });   // two wait back to back
      const here = house.rooms[house.roomAt(me) ?? '']?.at, r = s.ruiz;
      if (here && flat(here, me) > 0.8 && !pad.walkTo(here, { near: 0.6 })) return;
      if (r.alive && Math.abs(r.position.y - me.y) < 1.2 && sees(r)) pad.lookAt(up(r.position, 1.3), { speed: 70 }); else pad.look(0.22, 0); return;
    }
    if (next.closet !== undefined) { const c = house.closets[next.closet]; if (pad.walkTo(c.front, { near: 0.7 }) && pad.lookAt(up(c.door.position, 1.2)) && !c.door.isOpen) pad.press('interact'); return; }
    if (!pad.walkTo(house.rooms[next.key].at, { near: house.roomAt(me) === next.key ? 1.3 : 0.4 })) { bot.left.length = 0; return; }
    // looks round as people do: into one corner after the other, at the height of a face, and rests there for a moment
    if (!bot.left.length) { const m = house.rooms[next.key], h = g.player.heading; bot.left = [[m.min.x, m.min.z], [m.max.x, m.min.z], [m.max.x, m.max.z], [m.min.x, m.max.z]].map(([x, z]) => new THREE.Vector3(x, me.y + 1.15, z)).filter((v) => flat(v, me) > 1).sort((a, b) => Math.abs((g.world.heading(a, me) - h + 540) % 360 - 180) - Math.abs((g.world.heading(b, me) - h + 540) % 360 - 180)); bot.since = 0; }
    if (bot.left[0] && pad.lookAt(bot.left[0], { speed: 95 }) && (bot.since += 1 / 60) > 0.35) { bot.left.shift(); bot.since = 0; }
  },

  // stretches of it with a goal, for 52in1. Each begins in the middle; nobody is ever rewarded for a shot
  challenges: {
    'drop-it': {
      kind: 'moment', seconds: 10, verb: 'stop', goal: 'He has a gun. Shout and aim until he drops it', label: 'guns dropped', target: 1, args: { scene: 'room' },
      set(g, s) {
        const [x, z] = g.rng.pick([[-1.35, 5.2], [1.3, 5.4], [-1.5, 3.9]]) as [number, number], at = on(0.62, 2.2, true); g.player.warp(at, Math.atan2(x - at[0], at[2] - z) / RAD + g.rng.pick([-21, 21]));
        const p = s.join(g.people.add('man_denim_cap', { at: on(x, z, true), facing: 150, name: 'Curtis', voice: 'man_southern' }), 'bedroom'); p.suspect({ complies: 0.5, courage: 0.6, holds: 'gun', weapon: 'revolver', skill: 0.4 }); s.tip('{shout} shout, hold {aim} to aim');
      }, watch: (g, s) => ({ score: dropped(s), lost: s.hurt || !g.player.alive }),
      autopilot(g, s, pad) { const p = s.cast.at(-1)!.p; if (g.time < 0.4) return; pad.lookAt(p, { speed: 150 }); pad.set('aim', g.time > 0.8); const bot = plan(s, 0); if (g.time > 0.9 && g.time > bot.shout) { bot.shout = g.time + 1.7; pad.press('shout'); } },
    },
    'which-one': {
      kind: 'moment', seconds: 9, verb: 'aim', goal: 'One has a gun, one has a phone. Aim at the gun', label: 'seconds on the gun', target: 1.2, args: { scene: 'room' },
      set(g, s) {
        const [a, b] = g.rng.shuffle([[-0.7, 1.45], [1.62, 1.55]] as [number, number][]), to = (q: [number, number]) => Math.atan2(q[0] + 0.4, 4.9 - q[1]) / RAD; g.player.warp(on(-0.4, 4.9), to(b!) + (to(a!) > to(b!) ? 10 : -10)); s.tip('Hold {aim} to aim');   // both are in the picture, the one with the telephone nearer to its middle
        const p = s.join(g.people.add('man_track_jacket', { at: on(...a!), facing: 330, name: 'Danny', voice: 'man' }), 'living'), q = s.join(g.people.add('man_hoodie', { at: on(...b!), facing: 20, name: 'Dale', voice: 'man_young' }), 'living');
        q.suspect({ complies: 0.95, courage: 0.1, holds: 'phone', hesitates: 1.6 }); p.hold('pistol'); s.cast.at(-2)!.armedOnce = true;
        g.run(function* () { yield 0.5; p.face(g.player); q.face(g.player); p.mood = 'angry'; (p as any).ready = 0.45; yield 1.4; if (!s.lit) p.say('Get out of here!', { mood: 'angry', loud: true }); yield 2.3; if (!s.lit) p.fight({ against: g.player, weapon: 'pistol', skill: 0.45, courage: 0.9, warns: false }); });
      }, watch(g, s) {
        const p = s.cast.at(-2)!.p, to = p.joint('chest').getWorldPosition(new THREE.Vector3()).sub(g.cam.position).normalize(), h = g.player.heading * RAD, k = g.player.pitch * RAD, on = to.x * Math.sin(h) * Math.cos(k) + to.y * Math.sin(k) - to.z * Math.cos(h) * Math.cos(k);
        if (on > 0.985 && g.input.held('aim')) s.goal += 1 / 60; if (s.goal >= 1.2 && !s.lit) { s.lit = true; p.suspect({ complies: 1, courage: 0, holds: 'gun', weapon: 'pistol', hesitates: 0 }); g.people.order('Drop it!', { to: p }); } return { score: Math.min(1.2, s.goal), lost: s.hurt || !g.player.alive };
      }, autopilot(_g, s, pad) { if (pad.lookAt(s.cast.at(-2)!.p, { speed: 170 })) pad.set('aim', true); },
    },
    belt: {
      kind: 'moment', seconds: 10, verb: 'catch', goal: 'He gave up with a gun in his belt. Cuff him first', label: 'in cuffs', target: 1, args: { scene: 'room' },
      set(g, s) {
        s.house.rooms.kitchen.light(true); g.player.warp(on(-1.45, -2.5), g.rng.pick([46, 50, 90]));
        const p = s.join(g.people.add('man_denim_cap', { at: on(1.35, -3.6), facing: 290, name: 'Curtis', voice: 'man_southern', doing: 'surrender' }), 'kitchen'); p.suspect({ fakes: true, weapon: 'revolver', courage: 0.8, skill: 0.4 }); (p as any).mind.gaveUp(); s.tip('Go to him, hold {interact}');
        g.after(6.4, () => { if (p.alive && !p.cuffed && !((p as any).body.bound > 0.1)) p.fight({ against: g.player, weapon: 'revolver', skill: 0.4, courage: 0.8, warns: false }); });
      }, watch: (g, s) => ({ score: s.taken, lost: s.hurt || !g.player.alive }),
      autopilot(_g, s, pad) { const p = s.cast.at(-1)!.p; if (pad.walkTo(p, { near: 1.2, run: true }) && pad.lookAt(p)) pad.set('interact', true); },
    },
    'two-cuffs': {
      kind: 'moment', seconds: 14, verb: 'catch', goal: 'Two have given up. Cuff both before they think again', label: 'in cuffs', target: 2, args: { scene: 'room' },
      set(g, s) {
        const [a, b] = g.rng.shuffle([[-0.4, 3.1], [-0.5, 0.4]] as [number, number][]); g.player.warp(on(-1.3, 5.2), g.rng.pick([4, 28]));
        for (const p of [s.join(g.people.add('woman_long_hair', { at: on(...a!), facing: 180, name: 'Tina', voice: 'woman_young', doing: 'surrender_kneel' }), 'living'), s.join(g.people.add('man_hoodie', { at: on(...b!), facing: 180, name: 'Dale', voice: 'man_young', doing: 'surrender' }), 'dining')]) { p.suspect({ complies: 0.6, courage: 0.2 }); (p as any).mind.gaveUp(); } s.tip('Hold {interact} beside them');
      }, watch: (g, s) => ({ score: s.taken, lost: s.hurt }),
      autopilot(g, s, pad) { const p = s.cast.filter((c) => c.active && !c.p.cuffed).sort((a, b) => flat(a.p.position, g.player.position) - flat(b.p.position, g.player.position))[0]?.p; if (p && pad.walkTo(p, { near: 1.2, run: true }) && pad.lookAt(p)) pad.set('interact', true); },
    },
    hiding: {
      kind: 'moment', seconds: 14, verb: 'find', goal: 'Somebody cries in one of two closets. Open the right one', label: 'found', target: 1, args: { scene: 'room' },
      set(g, s) {
        const c = g.rng.pick([...s.house.closets]), p = s.join(g.people.add('woman_long_cardigan', { at: [c.at.x, c.at.y, c.at.z], facing: c.facing, name: 'Denise', voice: 'woman_warm' }), c.room); p.position.copy(c.at);
        p.suspect({ complies: 0.95, courage: 0.1, holds: 'phone', hesitates: 1.4 }); s.cries(p); s.house.door('bedroom', 'landing').open(0.1); s.house.door('child', 'landing').open(0.1);
        g.player.warp(on(0.55, -0.6, true), g.rng.pick([0, 180])); s.tip('Listen. {interact} opens doors');
        g.run(function* () { yield () => p.answer === 'complies'; yield 1.6; p.say('It was me. I\'m the one who called.', { mood: 'scared' }); });
      }, watch(g, s) { const c = s.house.closets.find((x) => x.room === s.cast.at(-1)!.room)!; if (s.hurt) return SHOT; return +(c.door.isOpen && flat(g.player.position, c.front) < 2.4 && g.player.position.y > 3); },
      autopilot(g, s, pad) { const c = s.house.closets.find((x) => x.room === s.cast.at(-1)!.room)!; if (pad.walkTo(c.front, { near: 1, run: true }) && pad.lookAt(new THREE.Vector3(c.door.position.x, c.door.position.y + 1.2, c.door.position.z)) && !c.door.isOpen) pad.press('interact'); const p = s.cast.at(-1)!.p; if (!free(s.cast.at(-1)!)) return stepBack(g, pad, p); if (c.door.isOpen && g.time > 5.2 && pad.walkTo(p, { near: 1.2 }) && pad.lookAt(p)) pad.set('interact', true); },
    },
    'light-switch': {
      kind: 'moment', seconds: 10, verb: 'find', goal: 'Torch dead, somebody comes. Find the switch by the door', label: 'metres', target: 5, args: { scene: 'room' },
      set(g, s) {
        g.player.warp(on(-1.1, 5.2, true), g.rng.pick([46, 6])); g.player.torch.battery = 0; g.player.torch.on = false; g.player.fear = 0.7; s.mark = new THREE.Vector3(1.21, 3.54, 1.95); s.goal = flat(g.player.position, s.mark);
        s.eddie.position.set(-1.5, 3.54, 3.1); s.cast.find((c) => c.p === s.eddie)!.active = true; s.eddie.stop(); s.eddie.suspect({ complies: 0.99, courage: 0.3 }); g.run(function* () { yield 0.6; s.eddie.goTo(g.player, { speed: 0.55, near: 0.5 }); });
        g.run(function* () { while (!s.house.rooms.bedroom.lamps.some((l) => l.on)) yield 0.05; s.lit = true; s.eddie.act('surrender'); s.eddie.say('Okay! Okay!', { mood: 'scared', loud: true }); });
      }, watch: (g, s) => (s.hurt ? SHOT : s.lit ? 5 : { score: Math.min(4, Math.max(0, Math.round(s.goal - flat(g.player.position, s.mark!)))), lost: flat(s.eddie.position, g.player.position) < 0.62 }),
      autopilot(_g, s, pad) { if (pad.walkTo(s.mark!, { near: 0.45 }) && pad.lookAt(new THREE.Vector3(1.21, 4.74, 1.69))) pad.press('interact'); },
    },
    alley: {
      kind: 'moment', seconds: 12, verb: 'catch', goal: 'He runs for the alley. Catch him before he is out', label: 'metres gained', target: 4, args: { scene: 'room' },
      set(g, s) {
        s.house.rooms.kitchen.light(true); g.player.warp(on(-0.7, 2.6), g.rng.pick([330, 0, 30])); const p = g.people.add('man_hoodie', { at: on(-1.4, -2.5), facing: 0, name: 'Dale', voice: 'man_young' }); s.join(p, 'kitchen'); p.mood = 'scared'; s.house.door('dining', 'kitchen').open(0.1);
        s.goal = flat(p.position, g.player.position); s.tip('Hold {sprint} to run'); g.run(function* () {   // the back door sticks: a second in which one can still get hold of him
          yield 0.2; const back = s.house.door('kitchen', 'outside'); let run = p.goTo([1.45, -5.35], { run: true, near: 0.4 }); while (!run.done) { (p as any).hurry(2.7); yield 0.1; }
          g.sound.play('door_handle', { at: back.position }); yield 0.9; if (s.lit) return; back.locked = false; back.open(0.2); yield 0.25; run = p.goTo([1.3, -16], { run: true, near: 0.6 }); while (!run.done && !s.lit) { (p as any).hurry(2.6); yield 0.1; }
        });
        g.run(function* () { yield () => s.lit; p.stop(); p.suspect({ complies: 1, courage: 0 }); (p as any).mind.gaveUp(); p.act('surrender'); p.say('Okay! Okay! You got me!', { mood: 'scared', loud: true }); });
      }, watch: (g, s) => { const p = s.cast.at(-1)!.p, gap = flat(p.position, g.player.position); if (gap < 1.15 && Math.abs(p.position.y - g.player.position.y) < 1) s.lit = true; return s.hurt ? SHOT : s.lit ? 4 : { score: Math.min(3.9, Math.max(0, Math.round((s.goal - gap) * 10) / 10)), lost: p.position.z < -14.4 }; },
      autopilot(g, s, pad) { const p = s.cast.at(-1)!.p; if (p.cuffed) return stepBack(g, pad, p); if (pad.walkTo(p, { near: s.lit ? 1.15 : 0.8, run: true }) && s.lit && pad.lookAt(p)) pad.set('interact', true); },
    },
    ruiz: {
      kind: 'moment', seconds: 13, verb: 'reach', goal: 'Ruiz is hit. Get down to him and stop the bleeding', label: 'metres', target: 12, args: { scene: 'room' },
      set(g, s) { s.ruiz.position.copy(s.house.spots.living); s.ruiz.heading = 40; s.ruiz.wound({ where: 'leg' }); g.player.warp(on(0.55, 0.9, true), g.rng.pick([350, 10])); s.goal = 0; s.tip('Hold {interact} beside him'); },
      watch: (g, s) => { if (s.hurt) return SHOT; if (s.ruiz.healthy) return 12; s.goal = Math.max(s.goal, Math.min(11, Math.round(11.6 - way(g, s, s.ruiz.position)))); return s.goal; },
      autopilot(_g, s, pad) { if (pad.walkTo(s.ruiz, { near: 1.5, run: true }) && pad.lookAt(s.ruiz)) pad.set('interact', true); },
    },
    'way-out': {
      kind: 'moment', seconds: 13, verb: 'escape', goal: 'The torch is dying. Get out of the front door', label: 'metres', target: 14, args: { scene: 'room' },
      set(g, s) { s.house.power = false; g.player.torch.battery = 0.08; g.player.torch.drain = 0.008; g.player.warp(on(0.7, -3.4, true), g.rng.pick([140, 172])); s.house.door('bedroom', 'landing').open(0.1); g.player.fear = 0.6; s.mark = new THREE.Vector3(-1.45, 0, 7.6); s.goal = way(g, s, s.mark); s.tip('Follow the blue light. Hold {sprint} to run'); },
      watch: (g, s) => (g.player.position.z > 6.5 ? 14 : Math.min(13, Math.max(0, Math.round(s.goal - way(g, s, s.mark!))))),
      autopilot(_g, s, pad) { pad.walkTo(s.mark!, { near: 0.5, run: true }); },
    },
    'ground-floor': {
      kind: 'short', verb: 'catch', goal: 'Two people on the ground floor. Cuff both, hurt nobody', label: 'in cuffs', target: 2,
      set(g, s) { g.player.warp([s.house.spots.door.x, 0, s.house.spots.door.z + 0.75], 0); },
      watch: (g, s) => ({ score: s.taken, lost: s.lost || s.hurt || !g.player.alive }),
    },
    'the-caller': {
      kind: 'short', seconds: 90, verb: 'find', goal: 'She hides in the dark house. Follow the crying', label: 'found', target: 1, args: { scene: 'room' },
      set(g, s) { s.house.power = false; g.player.warp(s.house.spots.landing, 180); s.hides(); }, watch: (_g, s) => (s.hurt ? SHOT : +s.cast.find((c) => c.p === s.denise)!.found),
    },
    upstairs: {
      kind: 'medium', verb: 'catch', goal: 'Four people upstairs. Bring in as many as you can', label: 'in cuffs', target: 2, most: true, args: { scene: 'stairs' },
      watch: (g, s) => { const mine = s.cast.filter((c) => c.up && !c.late), left = mine.filter((c) => c.p.alive && !c.p.cuffed); return { score: mine.filter((c) => c.p.cuffed).length, lost: s.lost || !g.player.alive || !left.length }; },
    },
    'whole-house': {
      kind: 'long', verb: 'score', goal: 'Bring as many out alive as you can', label: 'in cuffs', target: 5, most: true,
      watch: (_g, s) => s.taken,
    },
  },
});

/** What people leave lying who gave up on the house long ago: beside the ways, so that nobody stumbles over it. */
function mess(g: Game): void {
  const put = (y: number, id: string, x: number, z: number, facing: number, o: { tilt?: number; lit?: boolean } = {}) => g.props.add(id, { at: [x, y, z], facing, solid: false, ...o }), F = 0.62, U = 3.54;
  // the front room: somebody sleeps on the sofa and keeps warm with paraffin; a blanket is nailed over half of the window
  put(F, 'heater_oil', 0.36, 5.62, 200, { lit: true }); put(F + 0.43, 'sleeping_bag', 1.66, 3.75, 92); put(F, 'cans_empty', -0.05, 5.55, 40); put(F, 'newspaper_folded', -0.9, 3.75, 70); put(F, 'newspaper_folded', 0.15, 2.55, 200); put(F, 'cardboard_box', -1.93, 3.72, 95); put(F, 'clothes_pile', 0.95, 2.35, 10);
  const cloth = new THREE.PlaneGeometry(1.12, 1.62, 14, 10), q = cloth.getAttribute('position'), uv = cloth.getAttribute('uv');
  for (let i = 0; i < q.count; i++) { uv.setXY(i, uv.getX(i) * 1.12, uv.getY(i) * 1.62); const x = q.getX(i), y = q.getY(i), low = (0.81 - y) / 1.62; q.setXYZ(i, x * (1 - 0.06 * low), y - 0.09 * Math.sin((x + 0.56) * 2.8) ** 2 * (1 - low), 0.025 * Math.sin(x * 17 + y * 3) * (0.3 + low) + 0.02 * Math.sin(x * 7)); } cloth.computeVertexNormals();
  const wool = g.props.material('cover_stripes', { rough: 0.95 }); wool.side = THREE.DoubleSide; const blanket = new THREE.Mesh(cloth, wool); blanket.rotation.set(0, Math.PI, 0.05); g.world.add(blanket, { at: [0.52, 2.12, 5.76], solid: false });
  // dining room and kitchen: what was never carried out
  put(F, 'trash_bag', -1.86, 0.95, 30); put(F, 'trash_bag', -1.78, 1.33, 160); put(F, 'cardboard_box', 0.8, 0.42, 5); put(F + 0.34, 'cardboard_box', 0.82, 0.4, 24); put(F, 'clothes_pile', -0.55, 0.98, 60);
  put(F, 'beer_crate', 1.96, -4.35, 88); put(F + 0.26, 'beer_crate', 1.95, -4.36, 95); put(F, 'trash_bag', 1.9, -2.55, 80); put(F, 'cans_empty', 1.55, -2.45, 130); put(F, 'newspaper_folded', -0.3, -2.7, 20);
  // on the stairs and above
  put(g.world.ground(1.33, 0.56, 2.4).y, 'newspaper_folded', 1.33, 0.56, 85); put(U, 'clothes_pile', 0.2, 0.7, 20); put(U, 'newspaper_folded', 1.75, -3.5, 120);
  put(U, 'mattress_single', -0.62, 5.52, 91); put(U + 0.22, 'clothes_pile', -1.35, 5.45, 100); put(U, 'cans_empty', 0.62, 5.35, 10); put(U, 'trash_bag', 0.02, -5.72, 200); put(U, 'cardboard_box', -1.95, -3.35, 90);
  put(0, 'mattress_double', 0.95, 6.32, 90, { tilt: 82 });   // out in front, against the wall
}

/** What every officer says when the cuffs click. */
const ORDERS = ['Hands behind your back.', 'Don\'t move. Nice and slow.', 'Other hand. Give me the other hand.', 'You\'re under arrest. Stay still.', 'Easy. It\'s over. Hands behind you.', 'Stay right there. Don\'t turn around.'] as const;
/** Lines in a chance order; none comes again before all the others have been said. */
const deck = (r: { shuffle<T>(all: readonly T[]): T[] }, all: string[]): (() => string) => { let left: string[] = []; return () => { if (!left.length) left = r.shuffle([...all]); return left.pop()!; }; };
/** The noises that tell where somebody is, by the sound that is played. */
const NOISES = { creak_floor: 'A floorboard creaks.', bed_creak: 'A bed creaks.', impact_thud: 'Something falls over.', cough: 'Somebody coughs.', sob: 'Somebody is crying.', phone_ring_old: 'A telephone rings.', door_slam: 'A door slams.' } as const;
/** And how loud they have to be for somebody who is told to listen: of a cough little comes through two shut doors, of a creak nothing. */
const LOUD = { creak_floor: 50, bed_creak: 40, impact_thud: 10, cough: 12 } as const;
/** What was to be heard, and where. It is part of the world, and each copy writes it for its own player, if he has asked for it. */
type Noise = [id: keyof typeof NOISES, x: number, y: number, z: number];
const hear = (s: { noises: Noise[]; heard: number }, id: keyof typeof NOISES, at: V3): void => { s.noises = [...s.noises.slice(-2), [id, at.x, at.y, at.z]]; s.heard++; };
/** How many of them each player has been told. */
const told = new WeakMap<object, number[]>();
/** The new ones in writing: from where as he stands, and what it is. */
function writes(g: Game, s: { noises: Noise[]; heard: number }): void {
  const all = told.get(s) ?? []; told.set(s, all); const n = g.player.n, more = s.heard - (all[n] ?? s.heard); all[n] = s.heard; if (more <= 0 || g.choices.noises !== 'on') return;
  for (const [id, x, y, z] of s.noises.slice(-Math.min(3, more))) {
    const p = g.player, up = y - p.position.y, turn = ((g.world.heading([x, y, z], p.position) - p.heading + 900) % 360) - 180;
    g.ui.subtitle(NOISES[id], { who: up > 1.5 ? 'Upstairs' : up < -1.5 ? 'Downstairs' : Math.abs(turn) < 45 ? 'Ahead' : Math.abs(turn) > 135 ? 'Behind you' : turn > 0 ? 'To the right' : 'To the left', noise: true, seconds: 3 });
  }
}

/** Somebody is left: on this floor, or up or down the stairs, where nobody hears him from here. */
const still = (who: Person, all: readonly { position: V3 }[], caller = false): string => {
  const up = who.position.y > 2.4, here = all.some((p) => p.position.y > 2.4 === up);
  if (caller) return here ? 'The caller is hiding. Follow the crying.' : up ? 'The caller is hiding upstairs. Follow the crying.' : 'The caller is hiding downstairs. Follow the crying.';
  return here ? 'Somebody is still in here. Listen.' : up ? 'Somebody is still upstairs. Listen.' : 'Somebody is still downstairs. Listen.';
};

/** What a robot has in mind: whom it goes to, when it shouted last, the room it is about to search and where it still has to look there, until when it steps back, and whose gun it has seen. No part of the world: online each copy has a robot of its own. */
interface Plan { mark: Person | null; look: number; shout: number; room: string; left: V3[]; since: number; back: number; waits: number; pressed: number; helps: boolean; aware: Map<Person, number> }
const plans = new WeakMap<object, Plan[]>();
const plan = (s: object, i: number): Plan => { let all = plans.get(s); if (!all) plans.set(s, (all = [0, 1].map(() => ({ mark: null, look: 0, shout: 0, room: '', left: [], since: 0, back: 0, waits: 0, pressed: 0, helps: false, aware: new Map() })))); return all[i]!; };

/** Whoever is in cuffs is looked at from a step away. */
const stepBack = (g: Game, pad: { vector(name: string, x: number, y: number): void; lookAt(p: Person): boolean }, p: Person): void => { if (flat(p.position, g.player.position) < 2.1) pad.vector('move', 0, -0.6); pad.lookAt(p); };

/** A place in the house: its floors lie 0.62 and 3.54 metres up. */
const on = (x: number, z: number, upstairs = false): [number, number, number] => [x, upstairs ? 3.56 : 0.64, z];
/** Whoever shoots at somebody in one of the small challenges has lost it, whatever he has reached: nobody is caught, found or passed by with a shot. */
const SHOT = { score: 0, lost: true };
/** Guns that lie on the floor because their owners were talked out of them. */
const dropped = (s: { cast: One[] }): number => s.cast.filter((c) => c.armedOnce && !c.p.armed && c.p.answer === 'complies').length;
/** Metres to walk to a place, worked out five times a second. */
const way = (g: any, s: { walk: { at: number; left: number } }, to: V3): number => {
  if (g.time - s.walk.at < 0.2 && g.time > s.walk.at) return s.walk.left; let from = g.player.position as V3, sum = 0; for (const w of g.world.path(from.clone(), to.clone()) as V3[]) { sum += Math.hypot(w.x - from.x, w.z - from.z); from = w; }
  s.walk = { at: g.time, left: sum + flat(from, to) }; return s.walk.left;
};
