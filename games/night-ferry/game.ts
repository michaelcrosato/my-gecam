import { game, THREE } from 'gecam';
import { harbour, glow, OWN, weed, ROAD, FRONT, WAIT, DECK, BAY, TO_BAY, OUT_OF_BAY } from './harbour.ts';
import { PEOPLE, type Key, type Slip, type Traveller } from './people.ts';

// The harbour office films every car since a coat with empty pockets was washed up. One of four drivers travels on another one's papers,
// every night another one. When the ferry has gone, a voice on the radio says a name that was read at the barrier, and she who films takes
// the rescue boat out. Who they are and what they say: people.ts. The place: harbour.ts.

/** Who lies, and by what one can tell: nine nights until all of it has been, and no rhythm that gives the next one away. */
const NIGHTS: [Key, Slip][] = [['hallett', 'trunk'], ['amory', 'trade'], ['pell', 'date'], ['pell', 'trunk'], ['hallett', 'trade'], ['amory', 'date'], ['amory', 'trunk'], ['pell', 'trade'], ['hallett', 'date']];

/** What a later start must know. `slip`: what gives the liar away tonight. `odd`: 0 or 1, which questions and trunks it is. `call`: after whose car the office speaks of the coat again, if the liar has gone aboard by then.
 *  `next`: the car that comes now; as many as there are cars: the ferry has gone. `spent`: seconds at the barrier, in which the skiff has taken in water. `time`: seconds since the tape began. */
interface Night { order: Key[]; liar: Key; slip: Slip; odd: number; call: number; held: Key[]; passed: Key[]; next: number; spent: number; time: number }

/** Where the skiff may lie: out of the harbour and then to the right, straight on, to the left. */
const ADRIFT: [number, number][] = [[-105, 300], [45, 345], [150, 285]];
const WHERE = ['Past the bell, then to the right', 'Past the bell, and straight on', 'Past the bell, then to the left'];

export default game({
  title: 'NIGHT FERRY',
  subtitle: 'Port Alder harbor office, tape 14',
  camera: 'vhs',
  faces: 'shown',                       // the office's own tape, and faces are what one has to look at
  date: '1988-11-19 21:32',             // a Saturday, as Tibbs says
  where: [44.3, -68.2],
  weather: 'rain',
  seed: 'each run',
  controls: ['walk', 'drive'],
  help: [
    'A coat was washed up, without papers. Somebody may be travelling on them. Who it is changes every time you play.',
    'Honest people are odd, too. Whoever lies makes one slip: a date, an answer, something in the trunk.',
    'At the yellow gate post you let a car through, or hold it. You may change your mind until the ferry leaves.',
  ],
  hub: {
    about: 'Four cars for the last ferry, and one driver with somebody else\'s papers. Find him, then get out on the water.',
    genre: 'Adventure', tags: ['story', 'crime', 'first-person'], minutes: 10, color: '#2a3f46',
  },
  words: {
    brief: 'A quiet, rainy night at a small harbor in Maine in 1988, told dry and short. The player is Doyle, a woman of about forty, the officer at the barrier; she films every car for the harbor office. '
      + 'Abel, an old man, speaks from the office over the radio; Lou, a young woman, looks after the cars that are held; Benny helps on the ferry. The drivers talk like people who want to catch a boat: friendly, tired, a little short. '
      + 'The jokes are small and dry. One driver of four lies; what he says must sound nearly right. The voice on the radio later is an older person in a sinking boat, polite and frightened.',
    names: ['Port Alder', 'Gannet Queen', 'Gannet Island', 'Pollock Cove', 'Doyle', 'Abel', 'Lou', 'Benny', 'Harlan Tibbs', 'Paul Hallett', 'Ruth Amory', 'Arthur Pell'],
    notes: {
      'Your papers, please': 'an answer: what the officer asks a driver', 'Read the papers again': 'an answer: what the officer does', 'When were you born?': 'an answer: what the officer asks a driver',
      'Anybody on the coast road?': 'an answer: what the officer asks the lobsterman, whether he has seen anybody there', 'Ask the same again': 'an answer: the officer asks both questions once more',
      'It hurts, down on the left': 'an answer: what the officer says to try out a doctor; the appendix is on the right', 'It hurts, down on the right': 'an answer: what the officer says to try out a doctor; the appendix is on the right',
      'What is twelve times thirteen?': 'an answer: what the officer asks to try out a teacher', 'What is fifteen times fifteen?': 'an answer: what the officer asks to try out a teacher',
      'How many degrees has a right angle?': 'an answer: what the officer asks to try out a surveyor', 'What do the angles of a triangle add up to?': 'an answer: what the officer asks to try out a surveyor',
      'I will look at your load': 'an answer: what the officer says to the driver of a pickup', 'Open the trunk, please': 'an answer: what the officer says to a driver', 'That is all for now': 'an answer: ends the talk at the car window',
      'Raise the barrier': 'an answer: the car may go on', 'Hold this car in the bay': 'an answer: the car has to wait beside the road', 'Not yet': 'an answer: no decision yet',
    },
  },

  build(g) {
    const quay = harbour(g), { gate, ferry, launch, booth, lou, benny, sea } = quay;
    const scene = g.args.scene as 'leaving' | 'voice' | 'out' | 'drivers' | undefined;       // where clips, challenges and whoever tests begin

    // ---- who comes tonight, and who lies. In the first night somebody honest comes before the liar, and somebody after him
    const [liar, slip] = NIGHTS[(g.seed + 8) % 9], odd = (g.seed + 1) % 2;
    const others = g.rng.shuffle((['hallett', 'amory', 'pell'] as Key[]).filter((key) => key !== liar)), mixed = g.rng.shuffle<Key>([liar, ...others]), aim = g.rng.int(0, 2), later = g.rng.int(0, 1);
    const order: Key[] = scene === 'drivers' ? mixed : g.seed === 1 ? ['tibbs', others[0], liar, others[1]] : mixed.toSpliced(g.rng.int(2, 3), 0, 'tibbs');          // later he comes late: then what he has seen can turn a decision over
    const from = g.from as Night | null;
    const night: Night = from ? { ...from, held: [...from.held], passed: [...from.passed], time: from.time ?? 0 /* a place kept by an older build has none */ } : { order, liar, slip, odd, call: order.indexOf(liar) + (g.seed === 1 ? 0 : later), held: [], passed: [], next: 0, spent: 0, time: 0 };
    if (from?.time) g.sky.time = new Date(Date.UTC(1988, 10, 19, 21, 32, Math.round(from.time))).toISOString().slice(0, 19).replace('T', ' ');          // whoever goes on finds the clock where it was
    if (scene && scene !== 'drivers' && !from) {
      for (const key of night.order) (key === night.liar && g.args.held ? night.held : night.passed).push(key);
      night.next = night.order.length; night.spent = 240;
    }
    const cars: Traveller[] = night.order.map((key) => {
      const who = PEOPLE[key], lies = key === night.liar, way = who.ways[key === 'tibbs' && night.liar !== 'pell' ? (night.liar === 'amory' ? 1 : 0) : night.odd];
      return { key, who, lies, way, birthday: lies && night.slip === 'date' ? way.wrongDay : way.birthday, answer: lies && night.slip === 'trade' ? way.wrong : way.right, load: lies && night.slip === 'trunk' ? who.sea! : way.load,
        state: 'away', asked: new Set(), car: null!, p: null!, trunk: null! };
    });
    const real = PEOPLE[night.liar].real!, caught = () => night.held.includes(night.liar), wrong = () => night.held.filter((key) => key !== night.liar);

    const s = {
      ...quay, cars, night, real,
      stage: 'barrier' as 'barrier' | 'leaving' | 'close' | 'voice' | 'sea' | 'water' | 'aboard' | 'over',
      /** Who stands at the barrier. */ front: null as Traveller | null,
      /** A talk is on. */ busy: false, /** Where her eyes go by themselves: to the face of the driver, into the trunk. */ eyes: null as THREE.Object3D | null, /** Seconds in which they come up again afterwards, and how far. */ up: 0, level: -3,
      /** The question on the screen, for the autopilot. */ asking: null as 'driver' | 'gate' | null, since: 0,
      /** The ferry: metres she has gone, metres a second. */ gone: 0, speed: 0,
      /** The one out there. */ out: null as ReturnType<typeof adrift> | null, /** 0 to 1: how cold he is. */ cold: 0, /** -1 left, 1 right: the side of the boat he is at. */ side: 1,
      /** What was in the coat has been told. */ clue: false, /** Cars that have been sent to the ferry. */ deck: night.passed.length, calledAt: 0, saved: 0, /** Lou has said that she may change her mind. */ offered: false, /** Lou leads somebody off the ferry. */ leading: false, /** The hasty autopilot has been at the post too early. */ hurried: false,
    };

    // ---- voices
    const doyle = (text: string) => g.sound.speak(text, { voice: 'woman', name: 'Doyle' });
    const abel = (text: string) => g.sound.speak(text, { voice: 'man_gravel', radio: true, name: 'Abel, office' });
    for (const t of cars) for (const line of [...Object.values(t.who.lines), t.way.given, t.birthday, t.answer]) g.sound.prepare(line, { voice: t.who.voice });

    // ---- cars, and who sits in them
    const arrive = (t: Traveller, far = 0) => {
      const [x, z] = ROAD[far], [x2, z2] = ROAD[far + 1], { who } = t;
      t.car = g.vehicles.add(who.car, { at: [x - 1.5, z], facing: [x2 - 1.5, z2], color: who.color, plate: who.plate, dirt: 0.5, name: who.name });
      t.p = g.people.add(who.id, { at: [x + 6, z], voice: who.voice, name: 'Driver' }); t.p.ride(t.car, 'driver', { climbs: false });
      let last: THREE.Object3D | null = null;
      for (const id of t.load.things) {
        if (id === 'weed') { weed(last!, t.key === 'pell' ? 5 : 16); continue; }          // on his boots less, or nobody sees that they are boots
        last = OWN[id] ? OWN[id](g) : g.props.add(id, { at: [x + 8, z] }); if (id === 'birthday_cake') last.userData.work(1, 'out');          // nobody has lit it
        t.car.load(last);
      }
      if (t.key === 'tibbs') for (const [px, py, pz, f] of [[-0.42, 0.78, 1.2, 5], [0.3, 0.78, 1.25, 175], [-0.05, 1.19, 1.2, 92], [0.35, 0.78, 2.1, 90]]) g.props.add('lobster_pot', { on: t.car.object, at: [px, py, pz], facing: f });
      t.trunk = new THREE.Object3D(); t.trunk.position.set(0, t.key === 'amory' ? 0.85 : 0.6, t.key === 'amory' ? 2.35 : 1.95); t.car.object.add(t.trunk);
      t.state = 'coming';
      g.player.usable(t.p, { label: 'Talk to the driver', reach: 3.2, when: (who) => s.front === t && !s.busy && !(t.asked.has('trunk') && !t.asked.has('seen') && who.position.z < t.car.position.z - 1.2), use: () => { g.run(() => talk(t)); } });
      const corner = (x: number) => { const o = new THREE.Object3D(); o.position.copy(t.trunk.position).add(new THREE.Vector3(x, 0.1, 0.35)); t.car.object.add(o); return o; };          // whoever stands beside the open lid has the pillar before the middle of it
      for (const at of [t.trunk, corner(-0.75), corner(0.75)]) g.player.usable(at, { label: t.key === 'tibbs' ? 'Look at the load' : 'Look in the trunk', reach: at === t.trunk ? 3.1 : 1.9, when: () => s.front === t && t.asked.has('trunk') && !s.busy, use: () => { g.run(() => look(t)); } });
      // she may change her mind, both ways, as long as the ferry is there
      const still = () => s.stage === 'barrier' && t.car.parked && !s.busy;
      g.player.usable(t.car.object, { label: `Let ${who.name} go after all`, reach: 4.8, when: () => still() && t.state === 'bay' && t.car.position.z < 20, use: () => { g.run(() => release(t)); } });
      g.player.usable(t.p, { label: `Let ${who.name} go after all`, reach: 3, when: () => still() && t.state === 'bay' && t.car.position.z > 20 && !s.leading, use: () => { g.run(() => release(t)); } });
      g.player.usable(t.car.object, { label: `Hold ${who.name} after all`, reach: 4.8, when: () => still() && t.state === 'go' && night.held.length < BAY.length, use: () => { g.run(() => fetch(t)); } });
    };
    /** In his lane, which is 1.5 m to the right of these places, a driver minds people and the barrier. He comes to rest at the last one. */
    const drive = (t: Traveller, places: [number, number][], kmh: number) => { t.car.driver = g.vehicles.follow(places, { kmh, lane: 1, overtake: false }); };
    const comeTo = (t: Traveller, z: number, kmh = 32) => drive(t, [...ROAD, [1.5, z]], kmh);
    const park = (t: Traveller) => g.run(function* () { yield 2; yield () => t.car.speed < 0.1; yield 0.6; t.car.driver = null; t.car.parked = true; });
    /** `way`: to the ramp, from the barrier or out of the bay, for the place on the deck he gets. */
    const goAboard = (t: Traveller, way: (x: number) => [number, number][]) => {
      const [x, z] = DECK[s.deck++]; night.passed.push(t.key); t.state = 'go';
      drive(t, [...way(x), [x + 1.5, 23], [x + 1.5, z]], 15);
      g.run(function* () { yield () => t.car.position.z > 24; park(t); });
    };

    // ---- at the window
    function* talk(t: Traveller) {
      const { who, asked } = t, load = t.key === 'tibbs';
      s.busy = true; s.eyes = t.p.joint('head'); t.p.lookAt(g.player); g.cam.zoom(1.5);
      if (!asked.has('hello')) { asked.add('hello'); yield t.p.say(who.lines.hello); yield t.p.say(who.lines.story); }
      for (;;) {
        const o: Record<string, string> = {};                       // what is new comes first: who just goes on pressing gets through all of it
        if (!asked.has('papers')) o.papers = 'Your papers, please'; else if (!asked.has('born')) o.born = 'When were you born?';
        if (!asked.has('trade')) o.trade = t.way.ask;
        if (!asked.has('trunk')) o.trunk = load ? 'I will look at your load' : 'Open the trunk, please';
        if (asked.has('papers')) o.papers = 'Read the papers again';
        if (asked.has('born') && asked.has('trade')) o.again = 'Ask the same again';
        o.done = 'That is all for now';
        const pick = g.ui.ask('What do you ask the driver?', o); s.asking = 'driver'; s.since = g.time; yield pick; s.asking = null;
        const a = pick.value ?? 'done', again = asked.has(a); g.log(`${t.key}: ${a}`);
        if (a === 'done') break;
        asked.add(a);
        if (a === 'papers') {
          if (!again) { yield doyle('Your papers, please.'); t.p.hold('wallet', 'left'); t.p.reach([t.car.position.x + 1.35, 1.25, t.car.position.z - 0.35], 'left'); yield 1.3; }
          g.sound.play('paper', { gain: 2 }); yield g.ui.note(who.papers, { kind: 'form', title: 'DRIVER LICENSE' });
          if (!again) { t.p.reach(null, 'left'); t.p.hold(null, 'left'); yield t.p.say(t.way.given); }
        } else if (a === 'born' || a === 'trade' || a === 'again') {
          if (a !== 'trade') { yield doyle('When were you born?'); yield t.p.say(t.birthday); }
          if (a !== 'born') { yield doyle(t.way.says); yield t.p.say(t.answer); }
        } else {
          yield doyle(load ? 'I\'ll have a look at your load.' : 'Open the trunk, please.'); void t.car.boot?.open(1.2);
          g.ui.goal(load ? 'Look at his load' : 'Look in the trunk'); break;
        }
      }
      t.p.lookAt(null); s.busy = false; s.eyes = null; s.up = 0.7; s.level = -14; g.cam.zoom(1);
      if (asked.has('papers') && (asked.has('seen') || !asked.has('trunk'))) g.ui.goal('At the yellow gate post: let it through, or hold it');
    }
    function* look(t: Traveller) {
      s.busy = true; s.eyes = t.trunk; g.sound.play('box_handling', { at: t.trunk, gain: 3 });
      g.ui.goal(''); yield doyle(t.load.seen); if (!t.asked.has('seen')) yield t.p.say(t.load.excuse, { loud: true });          // from the wheel to the back of the car
      t.asked.add('seen'); s.busy = false; s.eyes = null; s.up = 0.7; s.level = -3; g.ui.goal('At the yellow gate post: let it through, or hold it');
    }

    // ---- at the gate post
    g.player.usable(quay.post, { label: 'Let through, or hold', reach: 3.4, when: () => !!s.front && !s.busy, use: () => { g.run(decide); } });
    function* decide() {
      const t = s.front!, full = night.held.length === BAY.length, o: Record<string, string> = { go: 'Raise the barrier' };
      if (!full) o.bay = 'Hold this car in the bay';
      o.wait = 'Not yet';
      s.busy = true;
      const pick = g.ui.ask(full ? `${t.who.name}: let through? The bay is full.` : !t.asked.has('papers') ? 'You have not seen any papers. Let it through?' : `${t.who.name}: let through, or hold?`, o);
      s.asking = 'gate'; s.since = g.time; yield pick; s.asking = null; s.busy = false;
      if (pick.value !== 'go' && pick.value !== 'bay') return;
      g.input.rumble({ strong: 0.3, weak: 0.5, seconds: 0.15 }); g.log(`${t.key}: ${pick.value}${t.lies ? ' (the liar)' : ''}`); t.state = pick.value;
    }
    function* leave(t: Traveller) {
      s.front = null; if (t.car.boot?.isOpen) { void t.car.boot.close(0.8); yield 0.9; }
      if (t.state === 'go') {
        void gate.open(1.8); g.sound.play('gate_creak', { at: quay.post, gain: 3 }); t.p.say(t.who.lines.go);
        goAboard(t, () => [[1.5, FRONT], [1.5, 2]]); benny.act('direct_traffic', { seconds: 14 });
        yield () => t.car.position.z > -5; void gate.close(2.2);
      } else {
        const spot = BAY.findIndex(([, z]) => !cars.some((c) => c.state === 'bay' && c !== t && Math.abs(c.car.position.z - z) < 2)), offer = !s.offered && t !== cars[cars.length - 1];
        night.held.push(t.key); yield doyle('Pull over there, please. Under the lamp.'); t.p.say(t.who.lines.bay); yield 1;
        t.car.driver = g.vehicles.follow(TO_BAY[spot], { kmh: 12 });                                        // exactly along them, without a lane: he would wait for the gate beside him
        yield () => t.car.position.x < -5; park(t);
        g.run(function* () { yield () => t.car.parked && !s.leading; yield lou.goTo([-18.4, BAY[spot][1] + 1.95]); lou.lookAt(t.p); if (offer) { s.offered = true; yield lou.say('I\'ll watch this one. If you change your mind, come over!', { loud: true }); } });
      }
    }
    function* release(t: Traveller) {
      const walks = t.car.position.z > 20;                                                                  // his car is on the ferry already
      s.busy = true; night.held.splice(night.held.indexOf(t.key), 1); t.state = 'go'; g.log(`${t.key}: after all`);
      yield doyle(walks ? 'All right. Back to your car.' : 'All right. Drive on to the boat.'); t.p.say(t.who.lines.go); s.busy = false;
      if (walks) { night.passed.push(t.key); t.p.doing = null; yield t.p.ride(t.car, 'driver'); return; }
      t.car.parked = false; goAboard(t, (x) => [[t.car.position.x, t.car.position.z], ...OUT_OF_BAY, [x - 4, 7.4], [x, 10.6], [x + 1.5, 15.5]]);          // round in front of the ramp: Benny stands at its side, and for him one stops
    }
    /** Somebody who sits on the ferry already: Lou comes running and leads him away. His car goes to sea without him. */
    function* fetch(t: Traveller) {
      s.busy = true; night.passed.splice(night.passed.indexOf(t.key), 1); night.held.push(t.key); t.state = 'bay'; g.log(`${t.key}: taken off the ferry${t.lies ? ' (the liar)' : ''}`);
      yield doyle('Out of the car, please. You stay here.'); t.p.say(t.who.lines.bay); s.busy = false;
      yield t.p.ride(null); yield () => !s.leading; if (t.state !== 'bay') return; s.leading = true;                  // one after the other
      yield lou.goTo(t.p, { run: true, near: 1.3 }); yield lou.escort(t.p, [-12.5 - 1.2 * night.held.indexOf(t.key), -12.6]); t.p.doing = 'arms_folded'; s.leading = false;
    }

    // ---- the evening
    const stand = (key: Key, at: [number, number], facing: number, state: 'bay' | 'go') => {
      const t = cars.find((c) => c.key === key)!; arrive(t); t.car.place(at, facing); t.car.parked = true; t.state = state;
    };
    night.held.forEach((key, i) => stand(key, BAY[i], 270, 'bay'));
    if (night.next < cars.length || scene === 'leaving') night.passed.forEach((key, i) => stand(key, DECK[i], 180, 'go'));
    g.run(function* () {
      if (night.next < cars.length) yield* barrier();
      if (night.next < cars.length || scene === 'leaving') yield* leaving();
      else { benny.remove(); ferry.object.position.set(-150, 0, 330); ferry.object.rotation.y = -0.8; ferry.ramp.visible = false; s.speed = 5.5; s.gone = 400; }
      night.next = cars.length;
      if (scene !== 'out') yield* voice();
      yield* rescue();
    });

    function* barrier() {
      const begins = night.next, spent = night.spent;
      arrive(cars[begins], begins || scene ? 4 : 2); comeTo(cars[begins], FRONT);
      if (!begins && !scene) {
        yield 1; yield abel('Barrier two, this is the office. Four cars for the last boat.');
        yield abel('A coat has washed up at Pollock Cove. Nobody in it. No papers in the pockets.');
        g.ui.goal('Somebody may be travelling on those papers');
        if (Math.cos(THREE.MathUtils.degToRad(g.player.heading)) < 0) g.ui.tell('The cars come down the road behind you');
        yield doyle('So somebody\'s got them. A man or a woman?');
        yield abel('It\'s a raincoat. It fits anybody. Read their papers. Ask about their trade. Look in their trunks.');
      }
      for (let n = begins; n < cars.length; n++) {
        const t = cars[n], next = cars[n + 1]; night.next = n;
        yield () => t.car.position.z > FRONT - 1 && t.car.speed < 0.15;
        void t.car.door('driver').wind(1); s.front = t; t.state = 'front'; const since = g.time;
        g.ui.goal(n === 0 ? 'Go to the driver\'s window' : `Car ${n + 1} of ${cars.length}: go to the window`);
        g.run(function* () {                                          // whoever has lost the thread is told again what comes next
          for (;;) {
            yield 30; if (t.state !== 'front') return;
            if (!s.busy) g.ui.tell(!t.asked.has('papers') ? 'Go to the driver\'s window' : !t.asked.has('trunk') || t.asked.has('seen') ? 'At the yellow gate post: let it through, or hold it' : t.key === 'tibbs' ? 'Look at his load' : 'Look in the trunk');
          }
        });
        if (next) g.run(function* () {
          yield 10; arrive(next); comeTo(next, WAIT);
          yield () => g.time > since + 75 || t.state !== 'front'; if (t.state === 'front') next.car.horn(0.5);
        });
        yield () => t.state !== 'front';
        yield* leave(t); night.spent = spent + g.time; if (n === 0 && !scene) g.ui.tell('{notes} shows who went where');
        if (!next) break;
        // what was in the coat after all, if he sits on the boat: nobody comes while she hears it. Whoever holds him hears it when the ferry has left, or waiting for this call would be a way to play
        const told = n === night.call && !scene && night.passed.includes(night.liar);
        if (told) { s.clue = true; yield 1; yield abel(PEOPLE[night.liar].clue); yield abel('If you want somebody back off that boat, be quick.'); g.ui.tell('You can still change your mind, even on the ferry'); }
        yield () => !!next.car; comeTo(next, FRONT, next.car.position.z > WAIT - 12 ? 17 : 32);
        if (n === cars.length - 2 && !told && !scene) g.run(function* () { yield 2; yield abel('Skipper\'s asking how long. I said five minutes. Don\'t make me a liar.'); });
      }
    }

    function* leaving() {
      s.stage = 'leaving'; s.front = null; yield 0.5; g.ui.goal('The ferry is leaving');
      const since = g.time, late = () => cars.filter((t) => (t.state === 'go' ? !t.car.parked || t.p.position.z < 22 : t.p.position.z > 19)); yield () => !late().length || g.time > since + 60;
      if (late().length) g.log('THE FERRY LEAVES WITHOUT', ...late().map((t) => t.key));
      const aboard = () => g.player.position.z > 20.4 && Math.abs(g.player.position.x) < 7;
      if (aboard()) { yield benny.say('Off the boat, Doyle. You\'ve got no ticket.'); yield () => !aboard(); }
      g.sound.play('ship_horn', { at: ferry.object }); yield 2.5;
      s.gone = 0.01; yield 7; yield doyle('Barrier two. Boat\'s away. I\'m closing up.');
      if (s.clue) yield abel('Good. Go home, Doyle.'); else { s.clue = true; yield abel(PEOPLE[night.liar].clue); yield 1.5; }          // too late, or he is held: then she hears that she was right
      s.stage = 'close'; g.ui.goal('Switch off the lights, in the booth');
      g.run(function* () { for (;;) { yield 30; if (s.stage !== 'close') return; g.ui.tell('Switch off the lights, in the booth'); } });
      yield () => !booth.on; yield 2.8;
    }
    for (const at of [booth.pull, booth.house]) g.player.usable(at, { label: 'Switch off the lights', reach: at === booth.pull ? 2.4 : 3.2,          // at its door and all round it: nobody who is told "in the booth" looks for a window first
      when: () => s.stage === 'close' && booth.on, use() { booth.on = false; g.ui.goal(''); g.sound.play('switch_light', { at: booth.pull }); } });

    function* voice() {
      s.stage = 'voice'; booth.on = false; s.calledAt = g.time; s.out = adrift();
      g.checkpoint('the voice on the radio', { ...night, next: cars.length, time: night.time + g.time } satisfies Night);
      const { p } = s.out, lost = (text: string) => p.say(text, { radio: 'far', must: true });
      const hiss = g.sound.play('radio_static', { gain: 0.4 }); yield 1.5;
      if (!from) { yield lost(real.lines.first); yield doyle('This is Port Alder. Who is that?'); }              // who comes back from a loss has heard that
      hiss.stop(1); yield lost(real.lines.name);
      g.player.boards(launch, { in: 'Take the rescue boat', out: null });
      if (caught()) yield doyle(real.inBay); else yield g.sound.speak(real.letGo, { voice: 'woman', name: 'Doyle', mood: 'scared' });
      g.ui.goal('Take the rescue boat at the jetty');
      yield abel('I can see a lamp, out past the bell buoy. Take the boat, Doyle!');
      if (caught()) { yield lou.say(real.told[aim], { radio: true, must: true }); g.ui.tell(WHERE[aim]); } else g.ui.tell('Look for a lamp, past the bell');
      g.run(function* () { for (const wait of [4, 35]) { yield wait; if (g.player.vehicle || s.stage !== 'voice') return; if (g.player.position.distanceTo(launch.position) > 14) yield abel('The jetty, Doyle! Behind the life ring!'); } });          // by night nobody sees it from the booth
      g.run(function* () { yield () => s.out!.skiff.flooded > 0.6; if (launch.position.distanceTo(p.position) > 60) yield lost(real.lines.seats); });
      yield () => g.player.vehicle === launch || s.out!.skiff.flooded > 0.95;
    }

    // ---- out there: somebody stands in a skiff that fills up, with a lamp on a pole; later he has only the life ring with the lamp on it
    function adrift() {
      const skiff = g.vehicles.add('boat_skiff', { at: ADRIFT[aim], facing: 120, parked: true, moored: true });      // she hangs on the line of a lobster pot: else the wind takes her along
      const p = g.people.add(real.id, { at: skiff.spot([0, 0.3]), voice: real.voice, name: 'A voice', mood: 'scared', doing: 'wave_help' });
      const lamp = g.light.lamp({ kind: 'bulb', lm: 700, kelvin: 2900, radius: 0.09, at: [0, -50, 0] }), bulb = glow('#ffd9a0', 9000, true), dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), bulb);
      dot.userData.rays = false; lamp.add(dot);
      const ring = g.props.add('life_ring', { at: [0, -50, 0], solid: false });
      skiff.flooded = Math.min(0.5, 0.2 + night.spent / 2400);
      return { skiff, p, lamp, bulb, dot, ring };
    }
    function* rescue() {
      s.out ??= adrift(); const { skiff, p } = s.out, near = () => launch.position.distanceTo(p.position);
      if (scene === 'out') {
        g.player.boards(launch, { out: null }); launch.place([skiff.position.x - 8, skiff.position.z - 60], 172, 5); launch.moored = false; g.cam.cut(() => g.player.drive(launch)); s.calledAt = g.time;
      }
      s.stage = 'sea';
      g.run(function* () { yield () => g.player.vehicle === launch; for (const beam of quay.beams) beam.on = true; if (s.stage === 'sea') g.ui.goal('Find the lamp'); while (s.stage === 'sea') { yield 40; if (s.stage === 'sea') g.ui.tell(caught() ? WHERE[aim] : 'Look for a lamp, past the bell'); } });
      // one easily runs past him: then he whistles, and the caption says from where
      const where = () => { const { x, z } = launch.object.worldToLocal(p.position.clone()); return Math.abs(x) > Math.abs(z) * 0.6 ? (x < 0 ? 'To the left' : 'To the right') : z < 0 ? 'Ahead' : 'Behind you'; };
      const beside = () => (launch.object.worldToLocal(p.position.clone()).x < 0 ? -1 : 1);
      const shout = (text: string) => (near() < 70 ? g.sound.speak(text, { voice: real.voice, at: p, loud: true, mood: 'scared', name: where() }) : p.say(text, { radio: 'far', must: true }));
      g.run(function* () { while (s.stage === 'sea') { yield 5.5; if (s.stage === 'sea' && near() < 110 && !g.cam.inFrame(p)) { p.act('whistle'); g.ui.subtitle('A whistle', { noise: true, who: where() }); } } });
      yield () => near() < 15 || skiff.flooded > 0.95;
      // the skiff has had enough
      s.stage = 'water'; p.doing = null; shout(real.lines.going);
      yield () => sea.swims(p); if (g.player.vehicle) g.ui.goal(real.reach);
      g.player.boards(launch, { in: 'Take the wheel', out: 'Let go of the wheel', when: () => s.stage === 'water' && near() > 7 });
      g.run(function* () {                                          // she lets go and throws the anchor out: else the boat runs on, and nobody swims that fast
        if (!g.player.vehicle) { yield () => !!g.player.vehicle || s.stage !== 'water'; if (s.stage === 'water') g.ui.goal(real.reach); }          // she is still ashore
        while (s.stage === 'water') {
          yield () => !g.player.vehicle || s.stage !== 'water'; if (s.stage !== 'water') return;
          launch.moored = true; s.side = beside(); yield () => near() < 5 || !!g.player.vehicle || s.stage !== 'water'; if (s.stage !== 'water') return; if (g.player.vehicle) continue;
          g.ui.goal(s.side < 0 ? 'Look over the left side' : 'Look over the right side');
          g.run(function* () {                                      // he is down there below the rail: once he is alongside, her eyes go to him, and then they are hers again
            yield () => near() < 2.7 || !!g.player.vehicle || s.stage !== 'water'; if (g.player.vehicle || s.stage !== 'water') return;
            s.eyes = p.joint('head'); yield 1.8; if (s.stage === 'water') s.eyes = null;
          });
          yield () => !!g.player.vehicle || s.stage !== 'water'; if (s.stage === 'water') g.ui.goal(real.reach);
        }
      });
      g.player.usable(p, { label: real.hand, reach: 2.9, hold: 1.4, when: () => s.stage === 'water' && !g.player.vehicle, use: () => { g.run(pull); } });
      const swim = g.every(1.5, () => {                                                                     // to the nearer side of the boat, and along with it; when she has let go of the wheel he stays at that side
        if (s.stage !== 'water') return swim.stop();
        if (near() > 30) return;
        if (g.player.vehicle) s.side = beside(); p.goTo(launch.object.localToWorld(new THREE.Vector3(s.side * 1.75, 0, 0.3)), { near: 0.5 });
      });
      g.run(function* () { yield 4; while (s.stage === 'water' && s.cold < 0.5) { yield shout(real.lines.here); yield 9; } });
      yield () => s.cold > 0.6; if (s.stage === 'water') yield shout(real.lines.weak);
      yield () => s.cold >= 1 || s.stage !== 'water'; if (s.stage !== 'water') return;
      s.stage = 'over'; p.act('drown'); yield 3; p.health = 0; yield 2.5; yield abel('Doyle? I can\'t see the lamp any more.'); end(false);
    }
    function* pull() {
      const { p } = s.out!; s.stage = 'aboard'; s.saved = g.time; s.eyes = p.joint('head'); g.ui.goal(''); g.cam.lampObject.level = 0.22; g.cam.exposure = -0.9; g.log('by the hand');      // a wet white shirt, a metre before the lamp
      g.input.rumble({ strong: 0.9, weak: 0.5, seconds: 0.5 }); g.cam.shake(0.5); doyle('I\'ve got you. Up! Come on!');
      p.goTo(launch.spot([0, -1.5])); const since = g.time;
      yield () => (launch.holds(p) && !sea.swims(p)) || g.time > since + 12; yield 2.2;
      p.face(g.player); p.lookAt(g.player); p.act('shiver', { seconds: 60 }); yield 1;
      yield p.say(real.lines.aboard); yield 0.6; yield doyle(caught() ? real.sayCaught : real.sayGone); yield 0.8; yield p.say(caught() ? real.lines.endCaught : real.lines.endGone); yield 0.8;
      if (caught()) { end(true); return; }
      g.run(function* () { yield g.sound.speak(real.captain, { voice: 'pilot', radio: true, name: 'Gannet Queen', must: true }); });
      yield 3.5; end(true);
    }

    // ---- how it ends, and what one could have seen
    const points = () => (night.held.length + night.passed.length) * 50 - wrong().length * 100 + (s.calledAt && caught() ? 300 : 0) + (s.saved ? 500 + Math.max(0, Math.round(200 - (s.saved - s.calledAt))) : 0);
    const end = (won: boolean) => {
      const stopped = g.saved.get('stopped', {} as Record<string, boolean>); if (caught()) g.saved.set('stopped', { ...stopped, [night.liar]: true });
      const known = new Set([...Object.keys(stopped), ...(caught() ? [night.liar] : [])]).size;
      const tell = night.slip === 'trade' ? cars.find((t) => t.lies)!.way.tell : real.tell[night.slip];
      const missed = wrong().map((key) => PEOPLE[key].missed).slice(0, 1);
      // the card takes three lines beside the score: what became of the one out there; what one could have noticed; whom it cost, or how many have been stopped
      const lines = [won ? real.alive : real.dead, ...(won ? [] : ['In November that water leaves you one minute.']), ...(!caught() ? [tell] : won && missed.length ? [] : [real.stopped]), ...missed, `Liars stopped so far: ${known} of 3`].slice(0, 3);
      g.end({ won, title: !won ? 'THE LAMP WENT OUT' : caught() ? 'ONE OF THEM STAYED ON THE QUAY' : 'SOMEBODY LANDED WITH THAT NAME', lines, score: Math.max(0, points()), hold: 7 });
    };

    // ---- her list: who went where
    const list = () => g.ui.note(cars.filter((t) => night.passed.includes(t.key) || night.held.includes(t.key)).map((t) => `${t.who.name}: ${night.held.includes(t.key) ? 'in the bay' : 'on the boat'}`).join('\n') || 'Nobody yet.', { title: 'Tonight' });
    g.input.relabel('notes', 'Who went where');

    // ---- where she stands when the tape begins: before the lit ferry, on the side of the barrier where the cars come (its arm is at the waist, and who looks over it does not know what stops her), or at the jetty
    if (night.next === 0 && !scene) g.player.walk({ at: [3.6, -11.7], facing: 187 }); else if (night.next < cars.length) g.player.walk({ at: [3.4, -12.8], facing: 320 }); else g.player.walk({ at: [5.2, -9.8], facing: 170 });
    g.cam.held('shoulder'); g.cam.stamp('camcorder'); g.cam.lamp = true; g.sky.moonlight = 16; g.sky.glow = 0.05; g.sound.ambience('harbour');
    return { s, points, list };
  },

  clips: {
    'the last boat': { seconds: 18 },
    'at the window': { seconds: 20, skip: 15 },
    'the boat goes': { seconds: 16, args: { scene: 'leaving' } },
    'the voice on the radio': { seconds: 18, args: { scene: 'voice' } },
    'out there': { seconds: 20, args: { scene: 'out' }, skip: 6 },
  },

  challenges: {
    hand: {
      kind: 'short', seconds: 80, verb: 'catch', goal: 'Get somebody out of the water before the cold does', label: 'saved', target: 1, args: { scene: 'out' },
      set(g) { g.ui.tell('Stop beside the skiff, let go of the wheel, take the hand'); }, watch: (g, { s }) => ({ score: s.saved ? 1 : 0, lost: s.stage === 'over' && !s.saved }),
    },
    drivers: {
      kind: 'medium', seconds: 290, verb: 'solve', goal: 'Three drivers, one liar: send each the right way', label: 'right', target: 3, args: { scene: 'drivers' },
      set(g) { g.ui.tell('Ask, read, look in the trunk. Then to the yellow post'); },
      watch(g, { s: { cars } }) { const done = cars.filter((t) => t.state === 'go' || t.state === 'bay'), right = done.filter((t) => (t.state === 'bay') === t.lies).length; return { score: right, lost: right < done.length }; },
    },
  },

  resume: (g, { s }) => (s.stage === 'aboard' || s.stage === 'over' ? null : { ...s.night, next: s.stage === 'barrier' ? s.night.next : s.cars.length, time: s.night.time + g.time }),

  update(g, { s, points, list }) {
    const dt = 1 / 60, { ferry, out } = s;
    if (g.input.consume('notes') && !s.busy && !g.player.frozen) list();
    // her eyes go to what she asks and looks into; a little below a face, so that the questions stand under it, and less so in a wide window, whose picture is low
    if (s.eyes) {
      const to = s.eyes.getWorldPosition(new THREE.Vector3()).sub(g.player.head), deg = THREE.MathUtils.radToDeg, turn = deg(Math.atan2(to.x, -to.z)) - g.player.heading;
      g.player.heading += (THREE.MathUtils.euclideanModulo(turn + 180, 360) - 180) * 4 * dt; g.player.pitch += (deg(Math.atan2(to.y, Math.hypot(to.x, to.z))) - Math.min(5, 6.7 * (innerHeight / innerWidth)) - g.player.pitch) * 4 * dt;
    } else if (s.up > 0) { s.up -= dt; g.player.pitch += (s.level - g.player.pitch) * 6 * dt; }
    // pale faces in black cars: the meter would burn them out
    if (s.stage === 'barrier' || s.stage === 'leaving') g.cam.exposure += ((s.front && s.front.p.position.distanceTo(g.player.position) < 2.8 ? s.front.who.iris : 0) - g.cam.exposure) * 4 * dt;
    // the ferry goes out between the moles and turns away to the right
    if (s.gone > 0 && s.gone < 900) {
      s.speed = Math.min(5.5, s.speed + 0.22 * dt); s.gone += s.speed * dt;
      const { position: at, rotation } = ferry.object, turn = THREE.MathUtils.smoothstep(s.gone, 120, 300) * 0.8; rotation.y = -turn;
      at.x -= Math.sin(turn) * s.speed * dt; at.z += Math.cos(turn) * s.speed * dt;
      ferry.ramp.rotation.x = -Math.min(1.25, s.gone * 0.25); ferry.ramp.position.set(at.x, 0.02, at.z - 0.1); ferry.ramp.visible = s.gone < 200;
    }
    if (out) {
      const { skiff, p, lamp, bulb, dot, ring } = out, wet = s.stage === 'water' && s.sea.swims(p), near = s.launch.position.distanceTo(p.position);
      // the water rises; once he is in it, the cold does
      if (s.stage === 'voice' || s.stage === 'sea') skiff.flooded = Math.min(1, skiff.flooded + dt / 300); else skiff.flooded = Math.min(1, skiff.flooded + dt / 5);
      if (wet) s.cold += dt / 55;
      // the lamp: on a pole in the skiff, then on the ring beside him, and there it stays when he is out. Five flashes, a pause. Seen from afar, and no sun from near
      if (wet || s.saved) { if (!s.saved) ring.position.set(p.position.x + 0.75, 0, p.position.z + 0.5); ring.position.y = s.sea.height(ring.position.x, ring.position.z) + 0.02; lamp.position.copy(ring.position).setY(ring.position.y + 0.35); } else if (s.stage !== 'over') lamp.position.copy(skiff.object.localToWorld(new THREE.Vector3(0.35, 2.05, 0.3)));
      const beat = (g.time * 1.5) % 7; lamp.on = dot.visible = s.stage === 'over' && !s.saved ? false : wet || (beat < 5 && beat % 1 < 0.65);
      bulb.emissiveIntensity = THREE.MathUtils.clamp(near * near * 0.9, 1500, 45000); dot.scale.setScalar(THREE.MathUtils.clamp(near / 70, wet || s.saved ? 0.5 : 1, 4));
    }
    g.standing(points(), 'points');
  },

  autopilot(g, { s }, pad) {
    // careful: looks at everything. Stubborn: holds two honest ones, and then the bay is full. Late: dawdles at the end, and will not let go of the wheel. Hasty: wants to
    // decide before he has seen any papers, holds somebody honest, and lets him go again. Sorry: lets the liar through, and fetches him off the ferry. Fooled: only lets him through
    const way = g.demo || g.challenge ? 'careful' : (g.args.way as string | undefined) ?? ['careful', 'stubborn', 'late', 'hasty', 'sorry', 'fooled'][(g.seed + 5) % 6], t = s.front, { night } = s;
    const suspect = way === 'hasty' ? s.cars.find((c) => c.key !== 'tibbs' && !c.lies) : null, liar = s.cars.find((c) => c.lies)!;
    if (s.asking) {
      if (g.time < s.since + 0.9 || !t) return;
      if (s.asking === 'gate' && !t.asked.has('papers')) { s.hurried = true; return g.ui.answer('wait'); }
      if (s.asking === 'gate') return g.ui.answer(t === suspect || (way === 'stubborn' ? !t.lies && night.held.length < 2 : t.lies && way !== 'fooled' && way !== 'sorry') ? 'bay' : 'go');
      return g.ui.answer(['papers', 'born', 'trade', 'trunk'].find((q) => !t.asked.has(q)) ?? 'done');
    }
    if (s.busy) return;
    if (s.stage === 'barrier') {
      if (way === 'sorry' && s.clue && liar.state === 'go' && liar.car.parked && night.held.length < 2) { const { x, z } = liar.car.position; if (pad.walkTo([x < 0 ? x + 2 : x - 2, z], { near: 0.6, run: true }) && pad.lookAt(liar.p.joint('head'))) pad.press('interact'); return; }
      if (suspect?.state === 'bay' && s.offered && suspect.car.parked) { if (pad.walkTo([suspect.car.position.x + 0.6, suspect.car.position.z + 2], { near: 0.6 }) && pad.lookAt(suspect.p.joint('head'))) pad.press('interact'); return; }
      if (!t) { if (g.time < 5 && !night.next) pad.lookAt(new THREE.Vector3(0.5, 3.4, 30)); else if (pad.walkTo([3.1, -12.4], { near: 0.4 })) pad.lookAt(new THREE.Vector3(-3, 1, -60)); return; }
      const { position: at } = t.car, post = () => { if (pad.walkTo([3.7, -10.4], { near: 0.4 }) && pad.lookAt(s.post)) pad.press('interact'); };
      if (t === suspect && !s.hurried) return post();
      if (!t.asked.has('trunk')) { if (pad.walkTo([at.x + 2, at.z + 0.1], { near: 0.5 }) && pad.lookAt(t.p.joint('head'))) pad.press('interact'); return; }
      if (!t.asked.has('seen')) { const low = t.who.car.startsWith('sedan'); if (pad.walkTo([at.x + (low ? 1 : 1.45), at.z - (low ? 3.4 : 4.2)], { near: 0.5 }) && pad.lookAt(t.trunk)) pad.press('interact'); return; }
      return post();
    }
    if (s.stage === 'leaving') { if (pad.walkTo([3.5, -2], { near: 0.6 })) pad.lookAt(s.ferry.object); return; }
    if (s.stage === 'close') { if (pad.walkTo(s.booth.stand, { near: 0.5 }) && pad.lookAt(s.booth.pull)) pad.press('interact'); return; }
    if (!s.out || s.stage === 'over' || (way === 'late' && g.time < s.calledAt + 64)) return;
    const { launch, out: { p, skiff } } = s, near = launch.position.distanceTo(p.position);
    if (s.stage === 'aboard') return void pad.lookAt(p.joint('head'));
    if (!g.player.vehicle) {
      if (s.stage !== 'water') return void pad.board(launch);
      if (pad.walkTo(launch.spot([s.side * 0.75, 0.9]), { near: 0.45 }) && pad.lookAt(p.joint('head')) && near < 3.4) pad.set('interact', true);
      return;
    }
    if (s.stage === 'water' && near < 6 && Math.abs(launch.speed) < 1.6 && way !== 'late') return void pad.board(null);
    if (launch.position.z < 110) return pad.sailTo([2, 120], { knots: 20 });
    const to = s.stage === 'water' ? p.position : skiff.position; pad.sailTo([to.x - 3, to.z - 1], { knots: near > 120 ? 26 : near > 60 ? 12 : near > 28 ? 6 : near > 9 ? 4 : 2.5 });
  },
});
