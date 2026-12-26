import { game, MODELS, type Aircraft } from 'gecam';

/**
 * LAST MAIL TO KESTREL. A documentary crew has bolted a 16 mm camera behind Walt Brannick's right shoulder on the day
 * he flies the mail to Kestrel for the last time. Four strips, one afternoon, less light and more weather on every leg.
 */

type Who = 'walt' | 'june' | 'gus' | 'roy' | 'ada' | 'nora';
type Line = { who: Who; text: string; mood?: 'calm' | 'tired' | 'sad' | 'happy' | 'scared' | 'angry' };

/** Film runs at 24 pictures a second; hands on a stick want 60, so the machine is the film camera with a faster motor. */

/** What each leg looks like. `at`: seconds in the air before the first talk of the leg. */
const LEGS = [
  { name: 'Loon Lake', where: 'The lake shore. Easy one', time: '10:05', weather: 'broken', wind: 4, rough: 0.12, icing: 2, load: 320, iris: 0 },
  { name: 'Barrier Bar', where: 'Gravel bar on the river', time: '10:35', weather: 'broken', wind: 6, rough: 0.3, icing: 2, load: 240, iris: 0 },
  { name: 'Sourdough Ledge', where: 'Up over the pass, a shelf on the hillside', time: '17:25', weather: 'broken', wind: 7, rough: 0.4, icing: 3.5, load: 160, iris: 0 },
  { name: 'Kestrel', where: 'Snow. Last one', time: '19:05', weather: 'overcast', wind: 7, rough: 0.35, icing: 3, load: 80, iris: -0.6 },
] as const;

const FROM = ['start', 'start', 'end', 'end'] as const;

const WALT = { voice: 'man_gravel' }, NORA = { voice: 'woman_warm', name: 'Nora' };

/** In the air the sound man takes Walt off the intercom: over full throttle nothing else is heard. */
const headset = (p: Aircraft) => (p.engine.on && !p.onGround ? { radio: 'intercom' as const } : {});

/** What Walt mutters about the approach, and what the player's hands should do about it. */
const CALLS: Record<string, { say: string[]; tell: string }> = {
  down: { say: ['There she is. Ease it back.', 'That\'s the strip. Let her come down.', 'Okay. Power off, nice and slow.'], tell: 'In line with the strip: hold {throttle-} and let it sink' },
  climb: { say: ['We\'re gonna need more height than that.', 'Up. Come on, up a bit.'], tell: 'Climb: {throttle+} and {stick.back}' },
  high: { say: ['Bit high.', 'Too high. Let her sink.'], tell: 'Too high: {throttle-}' },
  low: { say: ['Low. We\'re low.', 'Little more power.'], tell: 'Too low: {throttle+}' },
  fast: { say: ['Too fast.', 'Whoa. Slow down, girl.'], tell: 'Too fast: {throttle-}' },
  missed: { say: ['No. No good. We go round.', 'Missed it. Round again.'], tell: 'Go round: full {throttle+}, then follow the orange needle' },
};
const SHOUTS: Record<string, string> = { ground: 'Up! Come on, up!', stall: 'Nose down. Nose down!', steep: 'Easy. Easy!', fast: 'Easy on her, easy!' };
const TOUCH = { soft: ['There. Like a feather.', 'Didn\'t even wake the mail.'], fair: ['That\'ll do.', 'We\'re down.'], hard: ['Ooh. Sorry, girl.', 'Felt that one in my teeth.'], bent: ['That bent something.', 'Damn it. She won\'t take another like that.'] };

/** Talk in the air. A number is a pause in seconds. */
const TALK: readonly (readonly (Line | number)[])[] = [
  [
    13, { who: 'nora', text: 'You sleep last night, Walt?' }, { who: 'walt', text: 'Some. [sigh] Not so you\'d notice.', mood: 'tired' },
    5, { who: 'walt', text: 'Loon Lake\'s dead ahead. June\'ll have coffee on.', mood: 'tired' },
  ],
  [
    4, { who: 'nora', text: 'Who\'s still living up at Kestrel?' }, { who: 'walt', text: 'Ada.', mood: 'calm' }, 1.2, { who: 'walt', text: 'Just Ada, now.', mood: 'tired' },
    16, { who: 'walt', text: 'Feel that? Wind\'s coming round.', mood: 'calm' },
  ],
  [
    5, { who: 'walt', text: 'That\'s the pass, up ahead. Stay out of the white stuff.', mood: 'calm' },
    9, { who: 'nora', text: 'What happens to Kestrel after today?' }, { who: 'walt', text: 'Nothing happens to it. That\'s the trouble.', mood: 'tired' },
  ],
  [
    5, { who: 'nora', text: 'Who\'s the letter from, Walt?' }, 2.5, { who: 'walt', text: 'From me.', mood: 'calm' },
    11, { who: 'nora', text: 'What does it say?' }, 1.5, { who: 'walt', text: 'Says there\'s room at my place. [sigh] That\'s about all it says.', mood: 'tired' },
  ],
];

/** Talk at the window, after each landing. */
const MEET: readonly (readonly Line[])[] = [
  [{ who: 'june', text: 'So that\'s it, then. Last of it.' }, { who: 'walt', text: 'Last of it.', mood: 'tired' }, { who: 'june', text: 'Put this in with hers. It\'s only bread.', mood: 'calm' }, { who: 'walt', text: 'She\'ll say she\'s got bread.', mood: 'calm' }, { who: 'june', text: 'She always says that.', mood: 'happy' }],
  [{ who: 'gus', text: 'Carburettor\'s clean. Took us till five, but she\'ll run.', mood: 'calm' }, { who: 'walt', text: 'And Kestrel?', mood: 'tired' }, { who: 'gus', text: 'Snowing. Heard it on the radio.', mood: 'calm' }, { who: 'walt', text: 'Radio always says snow.', mood: 'tired' }, { who: 'gus', text: 'I got some gas here. It\'ll take a while to pump.', mood: 'calm' }],
  [{ who: 'roy', text: 'You\'re not going up there now.' }, { who: 'walt', text: 'I got a bag for her.', mood: 'calm' }, { who: 'roy', text: 'Walt. That bag\'s one letter.', mood: 'calm' }, { who: 'walt', text: 'Then it isn\'t heavy.', mood: 'tired' }],
  [{ who: 'ada', text: 'You\'re late.', mood: 'calm' }, { who: 'walt', text: 'Twenty-six years, Ada. First time.', mood: 'tired' }, { who: 'ada', text: 'Who\'d write to me in this weather?', mood: 'calm' }, { who: 'walt', text: 'Just open it.', mood: 'calm' }],
];

const FOLK = [
  { who: 'june', id: 'woman_brown_jacket', name: 'June', voice: 'woman', title: 'June Halvorsen', job: 'Loon Lake lodge' },
  { who: 'gus', id: 'man_denim_cap', name: 'Gus', voice: 'man_deep', title: 'Gus Tolliver', job: 'Placer miner, Barrier Bar' },
  { who: 'roy', id: 'man_heavy_coat', name: 'Roy', voice: 'man', title: 'Roy Pruitt', job: 'Trapper, Sourdough Ledge' },
  { who: 'ada', id: 'woman_long_cardigan', name: 'Ada', voice: 'old_woman', title: 'Ada Lindqvist', job: 'Postmistress, Kestrel. Population 1' },
] as const;

export default game({
  title: 'LAST MAIL TO KESTREL',
  subtitle: 'Alaska, October 1988',
  camera: { ...MODELS.film16color, rate: 60 }, date: '1988-10-14 10:05', where: [61, -153], weather: 'broken', controls: 'fly', style: 'film',
  help: [
    'Turn until the orange needle on the panel stands straight up: that way lies the next strip.',
    'In line with the strip, hold {throttle-} and let it sink. She settles by herself if you let her.',
    'To leave: full {throttle+}, then pull {stick.back}. Cloud means ice. Watch the fuel. Land gently.',
  ],
  // with friends on 52in1, and on its title screen
  // No world for several (no `together`): it would have one sky, and here hour and weather jump at every stop, for each when he gets there. Everybody flies in a world of his own, against the others' ghosts.
  hub: {
    about: 'Fly the last mail over the mountains of Alaska in an old bush plane: four strips, one afternoon, less light and more weather on every leg, and a film crew behind your shoulder.',
    tags: ['story', 'exploration'], color: '#6f8f9f', goal: 'Bring the mail to all four strips, and land gently', covers: ['on the way to the lake', 'over the pass'],
  },
  clips: {
    'on the way to the lake': { seconds: 18, skip: 3 },
    'the gravel bar': { seconds: 18, from: { leg: 1, fuel: 0.3, score: 180, hard: 0.8, late: false }, skip: 6 },
    'over the pass': { seconds: 20, from: { leg: 2, fuel: 0.3, score: 350, hard: 0.8, late: false }, skip: 15 },
    'snow at kestrel': { seconds: 20, from: { leg: 3, fuel: 0.3, score: 500, hard: 0.8, late: false }, skip: 15 },
  },
  actions: {
    heat: { type: 'button', pad: 'left', keys: 'H', label: 'Carb heat' },
    skip: { type: 'button', pad: 'cross', keys: 'Enter', label: 'Next scene' },
    fire: { type: 'button', pad: null, keys: null, label: 'Fire' },
    missile: { type: 'button', pad: null, keys: null, label: 'Missile' },
    camera: { type: 'button', pad: null, keys: null, label: 'Camera' },
  },
  assets: ['woman_brown_jacket', 'man_denim_cap', 'man_heavy_coat', 'woman_long_cardigan'],
  words: {
    brief: 'A documentary film of 1988, slow, warm and a little sad: a bush pilot in Alaska flies the mail to a village in which one person is left. The player is Walt Brannick, a man of about sixty who has done this for twenty-six years. He says little and says it dryly; he calls his aircraft "she" and "girl". '
      + 'Nora is the film-maker and asks questions over the intercom. June, Gus and Roy live at the airstrips on the way and know Walt well. Ada is the postmistress of Kestrel and its last inhabitant. They love each other and have never said so: the last letter in the bag is from Walt to her and says that there is room at his place. Nobody mentions love; it has to stay between the lines. '
      + '"Just Ada, now", "Then it isn\'t heavy" and "Just open it" carry the story and must stay as plain as they are. "Didn\'t even wake the mail" is his joke about a soft landing. The narrator speaks like an old nature film. A bar here is a bank of gravel in a river, never a pub; a strip is a landing strip.',
    names: ['Walt', 'Brannick', 'Nora', 'June', 'Halvorsen', 'Gus', 'Tolliver', 'Roy', 'Pruitt', 'Ada', 'Lindqvist', 'Kestrel', 'Loon Lake', 'Barrier Bar', 'Sourdough Ledge', 'Merrill Camp', 'Alaska'],
    notes: { 'Carb heat': 'warm air for the carburettor, which melts the ice in it', 'Next scene': 'skips what is being said' },
  },

  *build(g) {
    const land = g.place.wilderness({
      terrain: 'alaska_valley', spread: 1.3, lit: false,
      strips: [{ kind: 'airfield', name: 'Merrill Camp' }, { kind: 'lake_shore', name: 'Loon Lake' }, { kind: 'gravel_bar', name: 'Barrier Bar' }, { kind: 'ledge', name: 'Sourdough Ledge' }, { kind: 'snowfield', name: 'Kestrel' }],
    });
    yield;
    const stops = land.strips.slice(1), saved = g.from as { leg: number; fuel: number; score: number; hard: number; late: boolean } | null;
    const leg = Number(g.args.leg ?? saved?.leg ?? 0);
    const first = stops[0].position, from = String(g.args.start ?? '-3300_700_-2600').split('_').map(Number);
    const open: [number, number, number] = [first.x + from[0], from[1], first.z + from[2]]; g.log('ground under the start', Math.round(land.height(open[0], open[2])));
    const plane: Aircraft = g.vehicles.add('bush_plane', {
      ...(leg ? { at: stops[leg - 1] } : { at: open, facing: Number(g.args.face ?? 128), speed: 54 }),
      pilot: { name: 'Walt', ...WALT }, units: 'mph', dirt: 0.6, dials: 1.5, load: 320, tune: { power: 1.3, drag: 0.82 }, thirst: 7, fuel: saved?.fuel ?? [0.36, 0.27, 0.2, 0.14][leg],
      note: ['LAST RUN 10-14-88', 'Loon Lake', 'Barrier Bar', 'Sourdough', 'KESTREL'],
    });
    g.player.fly(plane); const eye = plane.mount('shoulder').position; eye.y += Number(g.args.up ?? 0.02); eye.x += Number(g.args.right ?? 0); g.cam.mount(plane, 'shoulder');
    plane.fill = 2.2;
    g.sound.ambience('mountain_wind');

    // What stands beside the strips: somebody lives there.
    stops.forEach((strip, i) => {
      const { point, heading } = strip.route.at(strip.length * 0.62), a = heading * Math.PI / 180, side = i % 2 ? 1 : -1;
      const spot = (along: number, out: number): [number, number] => [point.x + Math.sin(a) * along + Math.cos(a) * out * side, point.z - Math.cos(a) * along + Math.sin(a) * out * side];
      g.props.add('cabin_forest', { at: spot(0, 44), facing: heading - 90 * side });
      ['oil_drum_red', 'oil_drum_rusty', 'oil_drum_blue', 'crate_wood', 'mail_bag'].forEach((id, k) => g.props.add(id, { at: spot(-14 + k * 1.1, 27 + (k % 2) * 0.9), facing: k * 70, solid: false }));
      const roof = g.world.ground(...spot(0, 44)); g.fx.stream('smoke', [roof.x, roof.y + 6.5, roof.z], { size: 1.4, rate: 0.6 });
    });

    const s = {
      land, plane, stops, leg, scene: false, choice: null as string | null, late: saved?.late ?? false,
      score: saved?.score ?? 0, hard: saved?.hard ?? 0, calls: 0, still: 0, astray: 0, off: 0, said: null as string | null, told: {} as Record<string, number>, shout: 0, landing: null as unknown,
      air: 0, dead: false, lastIce: 0, lastTouch: 0, bad: 0, fuelSaid: false, frame: 0, far0: -1, far: 1,
    };

    // Whose voice these are, for the packer: it cannot tell from the table.
    g.sound.prepare('You\'re not going up there now.', { voice: 'man', mood: 'calm' });
    g.sound.prepare('Walt. That bag\'s one letter.', { voice: 'man', mood: 'calm' });
    g.sound.prepare('You\'re late.', { voice: 'old_woman', mood: 'calm' });
    g.sound.prepare('Who\'d write to me in this weather?', { voice: 'old_woman', mood: 'calm' });

    const voice = (line: Line, who?: ReturnType<typeof g.people.add>) => {
      const { who: name, text, mood } = line;
      if (name === 'nora') return g.sound.speak(text, { ...NORA, radio: 'intercom' });
      return (name === 'walt' ? plane.pilot : who!).say(text, mood ? { mood, ...headset(plane) } : { ...headset(plane) });
    };

    /** On the last strip, ready to go, from the end that has room in front. */
    const leave = (i: number) => plane.lineUp(stops[i - 1], { from: (g.args.from as 'start') ?? FROM[i] });

    /** Light, wind and weather of a leg, all at once: always inside a cut. */
    const day = (i: number) => {
      const L = LEGS[i], late = s.late && i >= 2;
      g.sky.time = (g.args.time as string) ?? (i === 3 && late ? '19:20' : i === 2 && late ? '17:55' : L.time);
      g.sky.change((g.args.weather as 'hazy') ?? L.weather, 0);
      g.sky.wind.speed = L.wind + (late ? 2 : 0);
      plane.air.roughness = L.rough + (late ? 0.1 : 0); plane.icing = L.icing; plane.load = L.load; g.cam.exposure = L.iris;
      if (g.args.haze) g.sky.haze = Number(g.args.haze);
      g.sky.speed = i === 3 ? 4 : 1;
      const land = stops[i].route.at(0).heading; g.sky.wind.heading = (land + 205) % 360;         // mostly on the nose of whoever lands here
      stops[3].lit = false;
    };

    const goal = () => { const L = LEGS[s.leg]; g.ui.goal(`${L.name}. ${L.where}`); plane.homing = stops[s.leg]; };
    const airborne = () => !plane.onGround && plane.height > 40;
    const quiet = () => !s.scene && !s.dead && airborne() && (plane.approach?.left ?? 9999) > 900 && !plane.warning;

    /** Everything that happens on one leg in the air. */
    const flight = (i: number) => {
      g.run(function* () {                                         // the talk
        for (const part of TALK[i]) {
          if (typeof part === 'number') yield part;
          yield () => quiet() || s.leg !== i || s.scene;
          if (s.leg !== i || s.scene || s.dead) return;
          if (typeof part !== 'number') yield voice(part);
        }
      });
      if (i === 1) g.run(function* () {                            // the engine chokes on its own ice
        yield () => s.leg !== 1 || (airborne() && s.air > 32 && plane.height > 110 && plane.approach!.left > 1700);
        if (s.leg !== 1 || s.dead) return;
        g.log('carburettor ices up');
        const thaw = plane.fail('carburettor', { seconds: 26 });
        yield 5; plane.pilot.say('Hear that? She\'s choking. Carburettor\'s icing up.', { ...headset(plane), mood: 'calm' });
        while (!plane.carbHeat || plane.carbHeat === 'auto') { if (s.dead || plane.onGround) break; g.ui.tell('Carburettor heat: press {heat}', { seconds: 5 }); yield 1; }
        yield thaw; if (s.dead) return;
        g.log('carburettor thawed'); plane.carbHeat = 'auto';
        if (!plane.onGround) yield plane.pilot.say('There she goes. Good girl.', { ...headset(plane), mood: 'calm' });
      });
      if (i === 2) g.run(function* () { yield () => s.leg !== 2 || s.air > 40; if (s.leg === 2) yield g.sky.change('overcast', 45); });
      if (i === 3) g.run(function* () { yield () => s.air > 12; yield g.sky.change('snow', 60); });
      if (i === 3) g.run(function* () {
        yield () => s.air > 22; const strip = stops[3]; strip.lit = true; g.log('barrels lit');
        yield () => quiet() || s.dead; if (s.dead || s.scene) return;
        yield g.sound.speak('Walt, it\'s Ada. I lit the barrels. Follow the fires in.', { voice: 'old_woman', name: 'Ada', radio: 'aircraft', must: true });
        yield plane.pilot.say('Copy that. Put the coffee on.', { ...headset(plane), mood: 'tired' });
      });
    };

    /** The stop: a cut, somebody at the window, a few words, a cut, engine up. */
    const stop = (i: number) => {
      s.scene = true;
      return g.run(function* () {
        const f = FOLK[i], L = plane.lastLanding;
        yield 1.2;
        let gone = false; const pass = (d: { done: boolean }) => () => { if (g.input.consume('skip')) gone = true; return gone || d.done; };
        const strip = stops[i];
        let glow: ReturnType<typeof g.light.lamp> | null = null, who!: ReturnType<typeof g.people.add>;
        g.cam.cut(() => {
          plane.lineUp(strip); plane.engine.on = false; plane.flaps = 0; plane.fill = i === 3 ? 4 : 3; if (i === 1) g.sky.time = '17:10';
          const a = plane.heading * Math.PI / 180, p = plane.position;
          who = g.people.add(f.id, { at: [p.x - Math.cos(a) * 5 + Math.sin(a) * 2.5, p.z - Math.sin(a) * 5 - Math.cos(a) * 2.5], name: f.name, voice: f.voice });
          // They have come over from the trees; beside the strip their prints lie in the snow.
          if (i !== 1) for (let d = strip.width / 2 + 2, n = 0; d < 46; d += 0.64, n++) {
            const f = 2.5 + d * 0.2 + Math.sin(d * 0.4) * 0.5 + (n % 2 ? 0.12 : -0.12), q = g.world.ground(p.x - Math.cos(a) * d + Math.sin(a) * f, p.z - Math.sin(a) * d - Math.cos(a) * f);
            if (q.surface !== 'water') g.fx.mark('footprint', g.world.point([q.x, q.y + 0.035, q.z]), q.normal, { size: 0.36, turn: plane.heading + 101 + (n % 2 ? 6 : -6) });
          }
          if (i === 0) who.hold('bread'); if (i === 1) who.hold('spanner');
          if (i === 3) { who.hold('lantern_kerosene'); glow = g.light.lamp({ kind: 'bulb', lm: 420, kelvin: 2100, bare: true, at: [p.x, p.y, p.z] }); }
        });
        if (glow) g.run(function* () { while (true) { const c = who.joint('chest').getWorldPosition(glow!.position), a = who.heading * Math.PI / 180; c.x += Math.sin(a) * 0.55 - Math.cos(a) * 0.25; c.z -= Math.cos(a) * 0.55 + Math.sin(a) * 0.25; c.y -= 0.1; yield 0; } });
        g.sound.play('film_camera', { gain: 0.5 }).stop(9);
        const there = plane.meets(who); g.cam.attend(who, { seconds: 60 });
        g.ui.caption(f.title, f.job);
        if (i || g.tries) g.ui.tell('{skip} Next scene', { seconds: 4 });
        yield pass(there);
        for (const line of MEET[i]) { if (gone) break; if (line.text.startsWith('Put this')) who.ready = 1; yield pass(voice(line, who)); } // she holds the bread out to him
        if (i === 1) {
          const pick = g.ui.ask('Two hours of light left. The tanks are low.', { go: 'Go now, with the light', gas: 'Pump the gas. Lose the light' }, { seconds: 14 });
          yield pick; s.late = pick.value === 'gas'; g.log('choice', pick.value ?? 'none');
          if (s.late) plane.fuel += 0.11;
          yield voice(s.late ? { who: 'walt', text: 'Okay. Pump it.', mood: 'tired' } : { who: 'walt', text: 'Can\'t wait. I want the daylight.', mood: 'calm' });
        }
        if (i === 3) {
          if (!gone) {
            yield 1; g.sound.music('music_nature_film', { over: true, gain: 0.6 });
            yield pass(g.sound.speak('The Kestrel post office closed that night. Walt and Ada were married in the spring.', { voice: 'narrator' }));
            yield pass(g.after(2, () => {}) as unknown as { done: boolean });
          }
          return finish(true);
        }
        s.leg = i + 1;
        // From here a loss costs one leg, not the day; what is in the tanks then is enough for somebody who has learned the way.
        g.checkpoint(strip.name, { leg: s.leg, fuel: Math.max(plane.fuel, [0, 0.27, 0.2, 0.14][s.leg]), score: s.score, hard: s.hard, late: s.late });
        g.cam.cut(() => { who.remove(); g.cam.mount(plane, 'shoulder'); plane.homing = stops[s.leg]; day(s.leg); leave(s.leg); plane.engine.on = true; plane.fill = 2.2; });
        begin();
        s.scene = false;
      });
    };

    const hint = () => { if (s.leg < 3 || g.from) g.after(3, () => { if (plane.onGround && plane.speed < 15) g.ui.tell('Full {throttle+}, then pull {stick.back}', { seconds: 6 }); }); };
    const begin = () => { s.air = 0; s.still = 0; s.said = null; s.told = {}; goal(); flight(s.leg); hint(); };

    const finish = (won: boolean, title = '', why = '') => {
      const minutes = Math.round(plane.fuel * 290 / plane.thirst * 0.85);
      if (won) return g.end({ won, title: 'THE MAIL GOT THROUGH', score: Math.round(s.score + plane.fuel * 1500 + (1 - Math.min(1, plane.damage)) * 200), lines: ['All four bags delivered.', `Hardest landing: ${Math.round(s.hard * 197)} feet a minute`, minutes < 1 ? 'The tanks were dry.' : `Fuel left: ${minutes} minute${minutes === 1 ? '' : 's'}`] });
      g.end({ won, title, lines: [why, `${s.leg} of 4 bags delivered`] });
    };
    const lose = (title: string, why: string, wait: number) => { if (s.dead) return; s.dead = true; g.ui.goal(''); g.ui.tell(''); g.log('lost', why); g.run(function* () { yield wait; s.frame = g.time; yield 1.1; finish(false, title, why); }); };

    // The end of the reel: the film runs out of the gate. Drawn into the picture, so it goes through grain and lens.
    g.ui.draw((c, t, all) => {
      if (!s.frame) return;
      const k = t - s.frame; c.fillStyle = k > 0.75 ? '#000' : Math.floor(k * 24) % 5 === 1 ? '#1a0a04' : k > 0.5 ? '#fff4dc' : Math.floor(k * 24) % 3 ? '#ff9a3c' : '#ffe9b8';
      c.globalAlpha = k > 0.5 ? 1 : 0.35 + k; c.fillRect(0, 0, all.width, all.height); c.globalAlpha = 1;
    }, { whole: true });

    g.cam.cut(() => { day(leg); if (leg) { plane.homing = stops[leg]; leave(leg); } }); flight(leg); if (!leg) plane.homing = stops[0];
    if (!leg) g.run(function* () {
      g.sound.music('music_nature_film', { over: true, gain: 0.7 });
      g.ui.caption('Walt Brannick', 'Mail pilot, Merrill Camp');
      yield g.sound.speak('Walt Brannick has flown the mail to Kestrel for twenty-six years. Today is the last time.', { voice: 'narrator' });
      g.sound.music(null);
      yield 0.5; goal(); yield 5; g.ui.tell('Follow the orange needle: {stick.left} {stick.right}', { seconds: 7 });
    });
    else { s.air = 0; goal(); hint(); }
    if (g.args.stop) { plane.lineUp(stops[leg]); stop(leg); }                  // --set leg=1,stop=1: straight to the window at that strip
    return { s, stop, lose };
  },

  update(g, all, dt) {
    const { s, stop, lose } = all, p = s.plane, strip = s.stops[s.leg], way = p.approach;
    if (s.dead) return;
    // beside others: the bags so far, and how much of the way to the next strip is behind him. The end counts on the same scale
    if (s.far0 !== s.leg) { s.far0 = s.leg; s.far = p.position.distanceTo(strip.position); } g.standing(Math.round(s.score + 150 * Math.max(0, 1 - p.position.distanceTo(strip.position) / Math.max(1, s.far))), 'points');
    if (p.wrecked) { g.cam.shake(1.5); return lose('THEY FOUND THE CAMERA', `${p.cause![0].toUpperCase()}${p.cause!.slice(1)}.`, 1.6); }
    if (s.scene) { p.controls.throttle = 0; return; }
    if (!p.onGround) s.air += dt;

    // Touching down
    if (p.lastLanding && p.lastLanding !== s.landing) {
      s.landing = p.lastLanding; const v = p.lastLanding.verticalSpeed;
      s.hard = Math.max(s.hard, v); g.input.rumble({ strong: Math.min(1, 0.25 + v * 0.2), weak: 0.4, seconds: 0.2 }); g.log('touch', v.toFixed(1), 'm/s', p.lastLanding.onStrip ? 'on strip' : 'OFF strip');
      if (g.time > s.lastTouch + 4) { s.lastTouch = g.time; p.pilot.say(g.rng.pick(v < 1.1 ? TOUCH.soft : v < 2.1 ? TOUCH.fair : v < 3.4 ? TOUCH.hard : TOUCH.bent), { ...headset(p), mood: 'tired' }); }
    }
    // Standing on the right strip
    s.still = p.onGround && p.speed < 3 && s.air > 5 && p.position.distanceTo(strip.position) < strip.length + 150 ? s.still + dt : 0;
    if (s.still > 0.3) { const v = p.lastLanding?.verticalSpeed ?? 2; s.score += Math.round(Math.max(20, 200 - Math.max(0, v - 0.6) * 60)); s.still = 0; g.log('delivered', s.leg + 1, 'fuel', p.fuel.toFixed(3), 'ice', p.ice.toFixed(2)); return void stop(s.leg); }
    s.astray = !s.still && p.onGround && p.speed < 1 && s.air > 5 ? s.astray + dt : 0;
    if (s.astray > 3 && p.fuel > 0) { s.astray = -9; g.log('down in the wrong place'); p.pilot.say('Nobody here. Let\'s get off again.', { ...headset(p), mood: 'tired' }); g.ui.tell('Not the strip. Full {throttle+}, then pull {stick.back}', { seconds: 6 }); }
    if (p.fuel <= 0 && p.onGround && p.speed < 1) return lose('OUT OF GAS', 'She came down in one piece, a long way from anybody.', 1.5);

    // Somebody who has lost the needle hears which way it lies.
    const turn = way?.turn ?? 0;
    s.off = !p.onGround && p.height > 60 && g.time > 18 && Math.abs(turn) > 35 && p.bank * turn < 200 ? s.off + dt : 0;
    if (s.off > 9 && !p.pilot.talking) { s.off = -8; p.pilot.say(turn > 0 ? 'Come right. Follow the needle.' : 'Come left. Follow the needle.', { ...headset(p), mood: 'calm' }); g.ui.tell(turn > 0 ? 'Turn right {stick.right} until the needle stands straight up' : 'Turn left {stick.left} until the needle stands straight up', { seconds: 5 }); }

    // What Walt says about how it goes
    const warn = p.warning;
    if (warn && !p.onGround && g.time > s.shout) { s.shout = g.time + 7; p.pilot.say(SHOUTS[warn], { ...headset(p), mood: 'scared', loud: true }); }
    const word = way?.say ?? (way?.final && p.controls.throttle > 0.6 && !p.onGround && p.verticalSpeed < 1.5 && way.left > 150 ? 'down' : null);
    if (word !== s.said && !p.onGround && g.time > 16 && !(word === 'climb' && (s.air < 20 || p.verticalSpeed > 1.5))) {
      s.said = word; const call = word && CALLS[word];
      if (call && g.time > (s.told[word] ?? -99) + 9) { s.told[word] = g.time; if (!g.auto) g.ui.tell(call.tell, { seconds: 5 }); if (!p.pilot.talking) p.pilot.say(call.say[s.calls++ % call.say.length], { ...headset(p), mood: 'calm' }); }
    }
    if (Math.max(p.ice, p.frost * 0.6) > 0.22 && g.time > s.lastIce && !p.onGround && !p.pilot.talking) { s.lastIce = g.time + 45; g.log('ice', p.ice.toFixed(2), 'glass', p.frost.toFixed(2)); p.pilot.say(g.rng.pick(['That\'s ice on the wing. Get us out of this cloud.', 'She\'s getting heavy. Get below it.']), { ...headset(p) }); g.ui.tell('Ice: get out of the cloud', { seconds: 4 }); }
    if (p.fuel < 0.115 && !s.fuelSaid && !p.onGround && !p.pilot.talking) { s.fuelSaid = true; g.log('fuel lamp'); p.pilot.say('Don\'t look at that one. It always says empty.', { ...headset(p), mood: 'tired' }); }
    if (p.fuel <= 0 && !p.onGround && g.time > s.bad) { s.bad = g.time + 30; g.log('tanks dry'); p.pilot.say('That\'s it. That\'s the gas gone.', { ...headset(p), mood: 'scared' }); g.ui.tell('No engine. Glide: keep the nose down and find somewhere flat', { seconds: 7 }); }
    if (g.input.consume('heat') && p.carbHeat === 'auto' && p.faults.includes('carburettor')) { p.carbHeat = true; g.sound.play('switch_light'); g.log('heat on'); }
  },

  // --set stranger=1: somebody who has never flown. --set leg=2: from the third leg on. --set gas=1: takes the fuel.
  autopilot(g, all, pad) {
    const s = all.s; if (s.scene || s.dead) { g.ui.answer(g.args.gas ? 'gas' : 'go'); return; }
    if (s.plane.faults.includes('carburettor') && s.plane.carbHeat === 'auto' && s.plane.engine.carbIce > 0.45) pad.press('heat');
    if (g.args.crash) { s.plane.assist = 'expert'; pad.set('throttle', 1); pad.vector('stick', 0, 1); return; }                 // to look at the end of the reel
    pad.land(s.stops[s.leg], g.args.stranger ? { like: 'beginner' } : {});
  },
});
