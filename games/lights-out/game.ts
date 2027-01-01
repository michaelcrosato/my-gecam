import { game, THREE, type Game } from 'gecam';
import { bot, newcomer, practised } from './bots.ts';
import { balloons, candles, fits, flames, generator, party, plan, search, somewhere, stage, wallToFace } from './house.ts';
import { KINDS, THINGS, WORDS } from './lines.ts';
import { MIDNIGHT, NAPS, apart, progress, up, type Lamp, type Night, type Part, type Vec } from './night.ts';
import { drop, senses, sleepwalker, whereabouts, type Mind } from './pym.ts';

const FRIENDS = ['man_diamond_sweater', 'woman_party_curls', 'man_sports_jacket', 'woman_party_blond'];
/** Where one begins in the middle of the night: for clips, and for looking at it, `--set scene=bed` (see `begin`, at the end). */
const sceneOf = (g: Game) => g.args.scene ?? '';
/** So long the party has light; before such a scene hardly at all. */
const partyEnds = (g: Game) => (sceneOf(g) ? 0.4 : 7), midnight = (g: Game) => (sceneOf(g) === 'lost' ? 2 : MIDNIGHT);
/** What every copy of the game has built for itself: functions, lamps and the insides of cupboards do not travel in the state. */
const own = new WeakMap<object, { mind: Mind; parts: Part[]; trap: number; doors: boolean[]; candle: Lamp[]; stubs: { lamps: Lamp[] }[]; bulbs: Lamp[]; reading: ({ done: boolean } | null)[]; finale: (won: boolean) => Generator; wake: (i: number) => void }>();
const V = new THREE.Vector3();

export default game({
  title: 'LIGHTS OUT',
  subtitle: "New Year's Eve 1989, five minutes to midnight",
  camera: 'hi8',
  faces: 'shown',
  date: '1989-12-31 23:55',
  where: [44.3, -72.6],
  weather: 'snow',
  controls: 'walk',
  actions: { notes: { type: 'button', pad: ['touchpad', 'create'], keys: 'Tab', label: 'Plan of the house' } },
  seed: 'each run',
  together: 'split-screen co-op 2-4',
  help: [
    'The generator in the garage wants petrol, a cable and a key before midnight. Mr. Pym has tidied them away: open every cupboard, drawer and bin.',
    'Mr. Pym ran a boarding school for 41 years. He still does, in his sleep. He says where he puts things.',
    'He sees light and he hears feet. Light out, keep low, keep still, and he takes you for furniture.',
  ],
  hub: {
    about: "New Year's Eve 1989, a power cut, and an old schoolmaster who walks in his sleep and puts everybody to bed. Find three things in the dark and start the generator before midnight.",
    minutes: 5, genre: 'Horror', tags: ['co-op', 'stealth', 'comedy'], goal: 'Petrol, cable and key to the generator before midnight',
  },
  words: {
    brief: "A home video of New Year's Eve 1989 in a snowed-in country house: frightening and silly at once. The players are grown-up friends at a party. Mr. Pym, the father of one of them, was housemaster of a boys' boarding school for 41 years; he walks in his sleep, believes he is on his round through the dormitory, and takes everybody for a boy called Jenkins. Matron is the school's nurse, whom he tells where he has put what he has confiscated. Kevin is a friend who hides in a closet. \"Lights out!\" is what a housemaster calls at bedtime, and it is also the power cut.",
    names: ['Mr. Pym', 'Jenkins', 'Matron', 'Kevin'],
  },
  choices: {
    sleep: ['How Mr. Pym sleeps', { deep: 'Like a log', usual: 'As he always does', light: 'With one eye open' }, 'usual'],
    noises: ['Where he is, in writing', { on: 'On', off: 'Off' }, 'on', { live: true, always: true, hint: 'For whoever plays without sound: keys and steps as captions' }],
  },
  tune: {
    ears: [1, 0.3, 2, 'How far he hears'], pace: [1.5, 0.8, 3, 'How fast he comes'], eyes: [8.5, 2, 16, 'Metres he sees a light'], near: [0.34, 0, 1, 'How often he is near'],
  },

  build(g): Night {
    const home = g.place.house({ at: [0, 0], facing: 180, kind: 'colonial', street: false, cars: 1, lights: 'on', opens: true });
    for (const d of home.doors) if (d.sides.some((p) => !home.roomAt(p))) { d.locked = true; d.strength = 'never'; }   // snowed in
    const view = wallToFace(g, home, 'living', home.spots.living), taken: Vec[] = [home.spots.living.clone()];
    g.sky.glow = 0.1;                                                          // no moon that night, and snow clouds
    g.player.walk({ at: home.spots.living, facing: view, as: FRIENDS, jump: false });
    for (const p of g.players) p.torch = { on: false, battery: 1, drain: 1 / 700 };
    g.cam.held('hand'); g.cam.stamp('camcorder'); g.sound.ambience('old_house');
    const bulbs = party(g, home, home.spots.living, view);

    // ---- what opens, the generator, a radio that runs on batteries, a telephone
    const { spots, parts } = search(g, home), gen = generator(g, home);
    const radio = g.props.add('boombox_black', { at: somewhere(g, home, 'living', taken) ?? home.spots.living_corner, facing: home.spots.living });
    const wall = ['hallway', 'living', 'den', 'dining'].map((r) => home.rooms[r]?.wall('end_table_wood_metal', { front: 0.3 })).find((at) => at);
    const table = wall ? g.props.add('end_table_wood_metal', wall) : null, phone = g.props.add('telephone', table ? { on: table, at: [0, 0.61, 0] } : { at: somewhere(g, home, 'hallway', taken) ?? home.spots.hallway });

    // ---- where he has put them: each in another room, and not all on one floor
    const can = g.rng.shuffle(spots.map((_, i) => i).filter((i) => spots[i].reached)), used: number[] = [];
    const pieces = (list: number[]) => { const one = new Map<number, number>(); for (const i of list) if (!one.has(spots[i].piece)) one.set(spots[i].piece, i); return [...one.values()]; };   // a wardrobe counts once, whatever it has of doors
    const things = THINGS.map((t, k) => {
      const free = pieces(can.filter((i) => fits(parts[i], k) !== null && !used.some((u) => spots[u].piece === spots[i].piece))), other = free.filter((i) => !used.some((u) => spots[u].room === spots[i].room));
      const floor = other.filter((i) => used.length === 1 && Math.abs(spots[i].at.y - spots[used[0]].at.y) > 1.5), i = floor[0] ?? other[0] ?? free[0]; used.push(i);
      return { k, object: g.props.add(t.model, { on: parts[i].inside!, at: [0, 0.01, 0], solid: false, scale: t.scale, tilt: fits(parts[i], k) ?? 0 }), spot: i, by: 0, found: false, done: false };
    });
    g.log('spots', spots.length, 'reached', can.length, 'pieces', new Set(spots.map((q) => q.piece)).size, things.map((t) => `${THINGS[t.k].id}: ${KINDS[spots[t.spot].kind].id} ${spots[t.spot].room}`).join(', '));
    const trap = can.find((i) => !used.includes(i) && (parts[i] as Part & { room: Vec }).room.y > 0.14) ?? -1;
    if (trap >= 0) g.props.add('alarm_clock', { on: parts[trap].inside!, at: [0.06, 0.01, 0.03], solid: false });

    // ---- who is in the house
    const stubs = candles(g, home, taken), beds = ['bedroom2_bed', 'child_bed', 'bed', 'study_bed'].filter((b) => b in home.spots);
    const pym = g.people.add('grandfather', { at: home.rooms.bedroom2?.at ?? home.spots.landing, facing: 180, name: 'Mr. Pym', voice: 'old_man_slow', mood: 'tired', signed: true });
    pym.hold('candle'); const flame = g.light.lamp({ kind: 'bulb', lm: 60, kelvin: 1900, at: [0, 0.11, 0], bare: true }); pym.holding()!.add(flame); flame.position.set(0, 0.11, 0);
    const candle = flames(pym.holding()!); for (const l of candle) l.on = false;
    const closet = home.closets.length ? g.rng.pick(home.closets) : null;
    const kevin = closet ? g.people.add('man_hoodie', { at: closet.at, facing: closet.facing, name: 'Kevin', voice: 'man_young', mood: 'scared', signed: true }) : null;

    const s: Night = {
      home, spots, things, bots: g.players.map(bot), guests: g.players.map(() => ({ naps: 0, bed: 0, at: null, bedroom: '', why: 'way', free: 0, warned: false, where: '', heard: 0 })),
      mode: 'sleeps', dark: false, won: false, pym, flame: false, kevin, closet, alert: null, heard: null, news: 0, since: -99, first: -99, call: '', caught: null, over: null, bump: 0, rest: false, dull: 0, told: [],
      candles: stubs.map(() => true), balloons: balloons(g, home, 14, taken), radio, music: true, phone, rings: false,
      gen: gen.object, genAt: gen.at, genStand: gen.stand, ready: 0, cranks: 0, fails: g.rng.int(1, 2) + Math.floor(g.players.length / 2), busy: 0, runs: false,
    };
    const mind = sleepwalker(g, s, { stubs, candle }, beds), night = mind.runs;

    // ---- what there is to do
    for (const t of things) {
      const word = THINGS[t.k];
      g.player.usable(t.object, { label: word.take, reach: 2.4, when: () => (s.spots[t.spot].open || t.found) && !t.by && !t.done, use(who) {
        t.by = who.n; t.found = true; t.object.visible = false; g.input.rumble({ weak: 0.5, seconds: 0.1 }); g.log('took', word.id);
        g.ui.goal(things.every((x) => x.found) ? 'To the generator: in the garage, through the kitchen' : word.got);
      } });
      g.player.usable(gen.object, { label: word.put, hold: 0.8, reach: 2.6, when: (who) => t.by === who.n, use() {
        t.by = 0; t.done = true; s.ready++; mind.hears(gen.at, 6); g.sound.play(['pour_glass', 'switch_light', 'door_lock'][t.k], { at: gen.object }); g.log('in', word.id);
        if (word.id !== 'key') { t.object.visible = true; g.world.add(t.object, { at: [gen.stand.x + (t.k ? -0.5 : 0.5), gen.at.y, gen.stand.z + 0.2], solid: false }); }
        g.ui.goal(s.ready === 3 ? 'Now start it' : things.every((x) => x.found) ? 'Put the rest in as well' : 'The rest is still in the house');
      } });
    }
    g.player.usable(gen.object, { label: 'Turn the key', reach: 2.6, when: () => s.ready === 3 && !s.runs && g.time > s.busy, use() {
      const starts = s.cranks >= s.fails; s.cranks++; s.busy = g.time + 3.4; mind.hears(gen.at, 40); g.log('crank', s.cranks); g.cam.shake(0.25);
      g.sound.play(starts ? 'car_start' : 'car_start_fail', { at: gen.object }); if (starts) g.after(1.6, () => { s.runs = true; });
    } });
    g.player.usable(phone, { label: 'Answer the phone', reach: 2.2, when: () => s.rings, use() {
      s.rings = false; g.log('answered'); mind.hears(phone.getWorldPosition(V), 7);
      g.run(function* () { yield 0.5; yield g.sound.speak("Hello, dear! It's your mother. Are you all warm enough? ... Hello?", { voice: 'old_woman', radio: 'phone', at: phone }); });
    } });
    const wake = (i: number) => {
      const q = s.guests[i], p = g.players[i], bed = home.spots[q.bedroom], room = home.rooms[home.roomAt(bed)!]; if (!p || p.gone) return;
      Object.assign(q, { bed: 0, bedroom: '', naps: NAPS - 1, free: g.time + 3 }); g.log('woken', p.n); mind.hears(bed, 5);
      p.cam.cut(() => { p.limits(null); p.walk({ at: room.at, facing: bed, health: 100 }); p.cam.held('hand'); }); p.ui.goal('Up again. Once more, and you sleep till morning');
    };
    const sleeper = (b: string) => s.guests.findIndex((q) => q.bed === 3 && q.bedroom === b);
    for (const b of beds) g.player.usable(home.spots[b], { label: 'Wake your friend', hold: 2.5, reach: 2.6, when: () => sleeper(b) >= 0, use: () => wake(sleeper(b)) });

    // ---- the night
    night.push(g.run(function* () {
      if (!sceneOf(g)) { g.sound.music('music_race_video', { from: radio }); yield 0.6; yield g.sound.speak('Five minutes to midnight, folks! Five minutes left of the eighties!', { voice: 'announcer_tv', radio: 'tv', at: radio }); }
      yield () => g.time > partyEnds(g);
      g.sound.music(null); g.sound.play('electric_arc', { at: home.spots.living, gain: 2.5 }); g.sound.play('tv_switch', { at: home.spots.living, gain: 2 }); home.power = false; s.dark = true; g.cam.glitch(0.7, 0.4); g.log('dark');
      if (sceneOf(g)) return;
      for (const p of g.players) p.ui.goal('Find petrol, a cable and a key for the generator');
      yield 1.2; for (const p of g.players) { p.ui.tell('{light} torch. {interact} opens cupboards, drawers, doors'); p.ui.tell('{notes} the plan of the house'); }
      for (const [at, line] of WORDS.radio) { yield () => g.time > at || !s.music; if (!s.music) return; yield g.sound.speak(line, { voice: 'announcer_tv', radio: 'tv', at: radio }); }
    }));
    let ring: ReturnType<Game['sound']['play']> | null = null; night.push({ stop: () => ring?.stop() });
    night.push(g.run(function* () {                                            // the telephone, the radio, his candle: one after the other, and never when he is busy
      yield () => s.dark && s.mode !== 'sleeps'; yield sceneOf(g) === 'phone' ? 0.5 : sceneOf(g) ? 999 : g.rng.range(50, 110);
      s.rings = true; ring = g.sound.play('phone_ring_old', { at: phone }); g.log('phone'); s.call = 'phone'; s.news++;
      const until = g.time + 26; yield () => !s.rings || g.time > until; ring.stop(); s.rings = false; if (s.call === 'phone') s.call = '';
      yield g.rng.range(20, 40); s.call = 'radio'; s.news++;
      yield g.rng.range(15, 30); yield () => s.mode === 'round'; s.flame = false; pym.say('Who blew out my candle?');
    }));
    if (kevin && closet) night.push(g.run(function* () {                       // somebody has had a better idea
      for (const line of WORDS.kevin) {
        yield () => closet.door.isOpen && g.players.some((p) => apart(p.position, closet.at) < 3); g.log('kevin'); mind.hears(closet.at, 4);
        const who = [...g.players].sort((a, b) => apart(a.position, closet.at) - apart(b.position, closet.at))[0]; kevin.face(who); kevin.lookAt(who); kevin.act('flinch');
        yield 0.8; yield kevin.say(line, { mood: 'scared', act: 'shoo' }); yield 0.4; yield closet.door.close(0.5); yield 1;
      }
    }));

    // ---- how it ends: he stands where one can see him, and the camera on something before him
    const finale = function* (won: boolean) {
      for (const r of night) r.stop();
      const room = won ? 'living' : 'hallway', { him, lens, beside } = stage(g, home, room, won ? view : home.views[room]), turned = g.world.heading(lens, him);
      yield won ? 1.9 : 0.9;
      for (const p of g.players) p.cam.cut(() => { pym.stop(); pym.gait(null); pym.position.copy(him); pym.heading = turned; p.cam.nightShot = false; p.cam.tripod([lens.x, lens.y + 1.42, lens.z], pym); });
      if (kevin && won && beside) { kevin.position.copy(beside); kevin.heading = turned; kevin.act('cheer'); }
      pym.lookAt(g.cam); if (!won) for (const l of candle) { l.on = true; l.level = 1; } yield 0.5;
      if (won) { g.sound.play('cheer_small', { at: home.spots.living }); yield pym.say('What on earth are you all doing out of bed?', { must: true }); pym.hold(null); yield 0.3; pym.act('twist', { seconds: 12 }); return; }
      yield pym.say('Happy New Year, gentlemen. And now: lights out.', { must: true }); yield 0.5; g.sound.play('blow', { at: pym, gain: 1.5 }); yield 0.25; for (const l of candle) l.on = false;
    };
    own.set(g, { mind, parts, trap, doors: home.doors.map((d) => d.isOpen), candle, stubs, bulbs, reading: g.players.map(() => null), finale, wake });

    // ---- what is written in the picture all the time: what is still wanted, and how sleepy one is
    g.ui.gauge('wanted', () => (!s.dark || s.won ? '' : s.ready === 3 ? 'START IT' : s.things.every((t) => t.found) ? 'TO THE GARAGE' : s.things.filter((t) => !t.found).map((t) => THINGS[t.k].name).join(', ')), { label: '' });
    g.ui.gauge('sleepy', () => { const n = s.guests[g.player.n - 1].naps; return n ? `${n}/3` : ''; }, { label: 'SLEEPY', warn: () => s.guests[g.player.n - 1].naps >= NAPS - 1 });
    begin(g, s, trap);
    return s;
  },

  challenges: {
    still: {
      kind: 'short', verb: 'hide', goal: 'He is coming. Do not let him put you to bed', seconds: 24, lasts: true, skip: 1.2, args: { scene: 'hide' },
      set(g) { g.player.torch.on = true; g.ui.tell('Torch off: {light}. Keep low: {crouch}. Keep still.'); },
      watch: (_g, s) => ({ score: 0, lost: s.guests.some((q) => q.naps > 0) }),
    },
  },
  clips: {
    'five minutes to midnight': { seconds: 18, skip: 2.5 },
    'put to bed': { seconds: 12, args: { scene: 'bed' }, skip: 1.6 },
    'right past you': { seconds: 14, challenge: 'still', skip: 1 },
  },

  update(g, s) {
    const mine = own.get(g)!, { mind, parts } = mine, pym = s.pym;
    if (s.runs) {                                                              // light
      s.won = true; s.music = false; const left = Math.max(0, Math.round(MIDNIGHT - g.time)), naps = s.guests.reduce((a, q) => a + q.naps, 0);
      s.gen.userData.work?.(1, 'run'); g.sound.play('generator', { at: s.gen, gain: 0.5 }); s.home.power = true; s.home.lights(true); g.sound.music('music_race_video', { from: s.radio }); g.run(() => mine.finale(true));
      g.end({ won: true, title: 'LET THERE BE LIGHT', lines: [`${Math.floor(left / 60)} min ${left % 60} s left of the eighties`, g.line({ zero: 'Nobody was put to bed', one: 'Put to bed once', other: 'Put to bed {count} times' }, { count: naps })], score: 1000 + left * 10, hold: 11 }); return;
    }
    const lost = s.things.find((t) => !t.found), where = lost ? `${THINGS[lost.k].was} ${KINDS[s.spots[lost.spot].kind].name}.` : s.ready < 3 ? 'All three found, and not all in the generator.' : 'All three in the generator, and it did not start in time.';
    if (g.players.every((p) => p.out)) { g.run(function* () { for (const r of mind.runs) r.stop(); }); g.end({ won: false, title: 'FAST ASLEEP', lines: ['He has put everybody to bed.', where], score: progress(s), hold: 3 }); return; }
    if (g.time > midnight(g)) {
      g.sound.play('church_bell', { at: [60, 20, 90], gain: 1.5 }); g.sound.play('fireworks', { at: [40, 30, 60] }); g.run(() => mine.finale(false));
      g.end({ won: false, title: '1990 BEGAN IN THE DARK', lines: [where], score: progress(s), hold: 8 }); return;
    }
    g.standing(progress(s), 'points'); if (!s.dark) return;
    for (const p of g.players) if (p.gone) drop(g, s, p, p.position);
    parts.forEach((part, i) => {                                               // what somebody has opened, and who hears it
      if (s.spots[i].open || part.amount < 0.15) return; s.spots[i].open = true; mind.hears(s.spots[i].at, 5);
      if (part.name !== 'lid') g.run(function* () {                            // one looks in and shuts it again: an open drawer hides those below, two open doors can bar the way out of a small room
        yield /drawer/.test(part.name) ? 1.1 : 1.9; yield () => !s.things.some((x) => x.spot === i && !x.found); yield 0.3; if (part.amount > 0.3) yield part.close(0.4);
      });
      const t = s.things.find((x) => x.spot === i); g.log('opened', KINDS[s.spots[i].kind].id, s.spots[i].room, t ? THINGS[t.k].id : i === mine.trap ? 'alarm clock' : '');
      if (i !== mine.trap) return;
      const ring = g.sound.play('clock_alarm', { at: part.inside! }), quiet = g.player.usable(part.inside!, { label: 'Stop the alarm', reach: 2.4, use: () => { g.log('alarm stopped'); ring.stop(); quiet.remove(); } });
      mind.runs.push(g.run(function* () { for (let k = 0; k < 9 && !ring.done; k++) { mind.hears(s.spots[i].at, 30); yield 1; } ring.stop(); quiet.remove(); }));
    });
    s.home.doors.forEach((d, i) => {
      if (d.isOpen === mine.doors[i]) return; mine.doors[i] = d.isOpen;
      if (g.players.some((p) => up(s, p) && apart(p.position, d.position) < 1.8 && apart(p.position, d.position) < apart(pym.position, d.position))) mind.hears(d.position, 3.5);
    });
    for (const b of s.balloons) {                                              // whoever steps on one
      if (!b.visible) continue; const at = b.getWorldPosition(V);
      const foot = [...g.players.filter((p) => up(s, p)), pym].find((w) => Math.abs(w.position.y - at.y) < 0.6 && Math.hypot(w.position.x - at.x, w.position.z - at.z) < 0.24 && w.speed > 0.3); if (!foot) continue;
      if ('crouching' in foot && foot.crouching) { const away = at.clone().sub(foot.position).setY(0).normalize(); b.position.addScaledVector(away, 0.02); continue; }
      b.visible = false; g.sound.play('hand_clap', { at: at.clone(), rate: 0.7, gain: 2 }); g.log('pop', foot === pym ? 'Mr. Pym' : 'player'); mind.hears(at.clone(), 14);
    }
    if (s.mode !== 'sleeps') senses(g, s, mind);
  },

  each(g, s) {
    const p = g.player, q = s.guests[p.n - 1], d = apart(p.position, s.pym.position);
    if (q.bed === 2) {
      g.ui.offer('interact', d < 4.5 ? 'Get up (he is still near)' : 'Get up');
      if (g.input.consume('interact')) {
        const room = s.home.roomAt(q.at!)!; Object.assign(q, { bed: 0, bedroom: '', free: g.time + 3 }); p.frozen = false; g.sound.play('bed_creak', { at: p }); g.log('up', p.n);
        g.cam.cut(() => { p.limits(null); p.walk({ at: s.home.rooms[room].at, facing: s.home.views[room] }); g.cam.held('hand'); });
      }
    }
    if (g.choices.noises === 'off' || q.bed === 1 || s.mode === 'sleeps' || s.mode === 'bed' || d > 13 || s.pym.talking || s.pym.speed < 0.3 || g.time < q.heard + 5 || g.cam.inFrame(s.pym)) return;
    const where = whereabouts(s, p); if (where === q.where && g.time < q.heard + 12) return;
    q.where = where; q.heard = g.time; g.ui.subtitle(s.mode === 'comes' ? 'quick steps' : 'keys jingle', { who: where, noise: true, seconds: 2 });
  },

  show(g, s, dt) {
    const p = g.player, mine = own.get(g)!, q = s.guests[p.n - 1], d = s.dark && s.mode !== 'sleeps' ? apart(p.position, s.pym.position) : 99;
    if (q.bed === 1 && !q.at) {                                                // whoever is caught looks him in the face
      const face = s.pym.joint('head').getWorldPosition(V), eye = p.head, flat = Math.hypot(face.x - eye.x, face.z - eye.z), turn = ((Math.atan2(face.x - eye.x, eye.z - face.z) * 180 / Math.PI - p.heading + 540) % 360) - 180;
      p.heading += turn * Math.min(1, dt * 7); p.pitch += (Math.atan2(face.y - eye.y, flat) * 180 / Math.PI - p.pitch) * Math.min(1, dt * 7);
    }
    p.fear = Math.max(0, Math.min(0.9, 1.1 - d / 6)); g.input.hum('heart', d < 5 ? 0.25 : 0, d < 5 ? 0.1 : 0);
    p.pace = g.cam.nightShot ? 0.55 : 1;                                       // with the eye at the finder one walks slowly
    if (s.won && g.cam.nightShot) g.cam.nightShot = false;
    if (p.here && g.input.pressed('notes') && s.dark && !g.over && (mine.reading[p.n - 1]?.done ?? true)) mine.reading[p.n - 1] = g.ui.note(p.position.y > 2 ? 'Upstairs' : 'Ground floor', { title: 'In case of fire', by: 'W. Pym', pause: false, draw: (c, w, h) => plan(c, w, h, s, p) });
    const shiver = (k: number) => 0.8 + 0.2 * Math.sin(g.time * 11 + k) * Math.sin(g.time * 7.3 + k * 2);
    if (!g.over) for (const l of mine.candle) { l.on = s.flame; if (l.on) l.level = shiver(0); }
    mine.stubs.forEach((c, k) => { for (const l of c.lamps) { l.on = s.candles[k]; if (l.on) l.level = shiver(k + 1); } });
    for (const b of mine.bulbs) b.on = !s.dark || s.won;
  },

  autopilot(g, s, pad) { (g.args.bot === 'new' || (!g.args.bot && !g.demo && !g.challenge && !sceneOf(g) && g.seed % 3 === 2) ? newcomer : practised)(g, s, pad); },
});

/** Begins in the middle, at one scene: for the title, and for whoever wants to see it. `--set scene=bed` sleep hide trip phone closet alarm won lost */
function begin(g: Game, s: Night, trap: number): void {
  const scene = sceneOf(g), p = g.player, pym = s.pym, home = s.home, last = g.players[g.players.length - 1]; if (!scene) return;
  const near = (from: Vec) => Object.values(home.rooms).filter((r) => r.type !== 'garage' && Math.abs(r.at.y - from.y) < 1 && r.at.distanceTo(from) > 4).sort((a, b) => a.at.distanceTo(from) - b.at.distanceTo(from))[0] ?? home.rooms.hallway;
  if (scene === 'fridge') { const q = s.spots.find((o) => o.room === 'kitchen' && /fridge/.test(KINDS[o.kind].id))!; p.warp([q.stand.x, q.stand.y, q.stand.z + Number(g.args.far ?? 0.6)], g.world.heading(q.at, q.stand)); }
  if (scene === 'closet' && s.closet) p.warp(s.closet.front, g.world.heading(s.closet.at, s.closet.front));
  if (scene === 'phone') { const to = s.phone.getWorldPosition(new THREE.Vector3()), at = home.rooms[home.roomAt(to) ?? 'hallway'].free(30).filter((f) => f.distanceTo(to) > 1.1).sort((a, b) => a.distanceTo(to) - b.distanceTo(to))[0]; p.warp(at, g.world.heading(s.phone, at)); }
  if (scene === 'alarm' && trap >= 0) p.warp(s.spots[trap].stand, g.world.heading(s.spots[trap].at, s.spots[trap].stand));
  g.run(function* () {
    yield () => s.dark; if (scene === 'won') { yield 1; s.runs = true; } if (scene === 'won' || scene === 'lost') return;
    s.flame = true; pym.gait('slippers'); if (scene === 'closet' || scene === 'alarm') return;
    s.mode = 'round';
    if (scene === 'bed' || scene === 'sleep') { yield 1.1; const who = scene === 'bed' ? p : last, way = who.heading * Math.PI / 180; if (scene === 'sleep') s.guests[who.n - 1].naps = NAPS - 1; pym.position.copy(who.position).add(V.set(Math.sin(way), 0, -Math.cos(way)).multiplyScalar(1.15)); s.guests[who.n - 1].why = 'light'; s.caught = who; s.news++; }
    if (scene === 'wake') {                                                    // the last of them sleeps, and the first stands beside his bed
      const q = s.guests[last.n - 1], at = home.spots.bedroom2_bed ?? home.spots.bed, room = home.rooms[home.roomAt(at)!]; Object.assign(q, { naps: NAPS, bed: 3, at: at.clone(), bedroom: 'bedroom2_bed' in home.spots ? 'bedroom2_bed' : 'bed' }); pym.position.copy(home.rooms.kitchen.at);
      last.walk({ at: [at.x, at.y - 0.72, at.z], facing: room.at }); last.limits({ stay: true }); g.out(last, 'asleep'); p.warp(room.at, g.world.heading(at, room.at));
    }
    if (scene === 'trip') {                                                    // whoever crouches beside the stairs, where the hall is a metre wide, is in his way
      const [from, to] = [home.spots.entry, home.spots.hallway_corner], at = from.clone().lerp(to, 0.5); g.players.forEach((q, i) => q.warp([at.x, at.y, at.z - i * 0.8], from)); pym.position.copy(from);
      if (g.args.side) g.cam.tripod([0.75, at.y + 1.7, from.z + 0.35], [at.x, at.y + 0.7, at.z]);
      for (let k = 0; k < 3; k++) { own.get(g)!.mind.hears(k % 2 ? from : to, 99); yield 7; }
    }
    if (scene === 'hide') { pym.position.copy(near(p.position).at); const hears = () => own.get(g)!.mind.hears(p.position, 99, true); hears(); own.get(g)!.mind.runs.push(g.every(9, hears)); }
  });
}
