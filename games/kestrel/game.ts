import { game, MODELS, THREE, type Aircraft, type Pad, type Person } from 'gecam';
import { TriggerEffect } from 'gecam/input/index.ts';
import type { Strip } from 'gecam/place/nature/index.ts';

/**
 * LAST MAIL TO KESTREL. A documentary crew has bolted a 16 mm camera behind Walt Brannick's right shoulder on the day
 * he flies the mail to Kestrel for the last time. Four strips, one afternoon, less light and more weather on every leg.
 */

type Who = 'walt' | 'june' | 'gus' | 'roy' | 'ada' | 'nora';
type Line = { who: Who; text: string; mood?: 'calm' | 'tired' | 'sad' | 'happy' | 'scared' | 'angry'; /** Waits until the needle stands up. */ ahead?: true };

/** Film runs at 24 pictures a second; hands on a stick want 60, so the machine is the film camera with a faster motor. */

/** What each leg looks like. `at`: seconds in the air before the first talk of the leg. */
const LEGS = [
  { name: 'Loon Lake', where: 'The lake shore. Easy one', time: '10:05', weather: 'broken', wind: 4, rough: 0.12, icing: 2, load: 320, iris: 0 },
  { name: 'Barrier Bar', where: 'Gravel bar on the river', time: '10:35', weather: 'broken', wind: 6, rough: 0.3, icing: 2, load: 240, iris: 0 },
  { name: 'Sourdough Ledge', where: 'Up over the pass, a shelf on the hillside', time: '17:25', weather: 'broken', wind: 7, rough: 0.4, icing: 3.5, load: 160, iris: 0 },
  { name: 'Kestrel', where: 'Snow. Last one', time: '19:05', weather: 'overcast', wind: 7, rough: 0.35, icing: 3, load: 80, iris: -0.6 },
] as const;

const FROM = ['start', 'start', 'end', 'end'] as const;
/** From which end people come down on each strip: from where it begins (1), or from the far one. */
const COMES = [1, 1, -1, 1] as const;
/** What is in the tanks when a leg begins, 0..1. */
const FULL = [0.36, 0.27, 0.2, 0.14] as const;

const WALT = { voice: 'man_gravel' }, NORA = { voice: 'woman_warm', name: 'Nora' };

const RAD = Math.PI / 180;

/** Where the wind blows to when the country is laid out, degrees: from it follow the four strips of this story. */
const WIND = 20.0165;

/** In the air the sound man takes Walt off the intercom: over full throttle nothing else is heard. */
const headset = (p: Aircraft) => (p.engine.on && !p.onGround ? { radio: 'intercom' as const } : {});

/** What Walt mutters about the approach, and what the player's hands should do about it. */
const CALLS: Record<string, { say: string[]; tell: string }> = {
  down: { say: ['There she is. Ease it back.', 'That\'s the strip. Let her come down.', 'Okay. Power off, nice and slow.'], tell: 'In line with the strip: hold {throttle-} and let it sink' },
  climb: { say: ['We\'re gonna need more height than that.', 'Up. Come on, up a bit.'], tell: 'Climb: {throttle+} and {stick.back}' },
  high: { say: ['Bit high.', 'Too high. Let her sink.'], tell: 'Too high: {throttle-}' },
  low: { say: ['Low. We\'re low.', 'Little more power.'], tell: 'Too low: {throttle+}' },
  fast: { say: ['Too fast.', 'Whoa. Slow down, girl.'], tell: 'Too fast: {throttle-}' },
  missed: { say: ['No. No good. We go round.', 'Missed it. Round again.'], tell: 'Once more, in line with the strip: {throttle-} a little' },
};
/** The same said for the hands. It depends on how fast she is and on where the lever stands: with speed to spare height comes from the stick, and power that is off already cannot go back. `again`: she has heard it and it still is so. */
const hands = (word: string, p: Aircraft, left: number, again = false): string => {
  const quick = p.airspeed > 50, gas = p.controls.throttle > 0.06;
  if (word === 'climb') return quick ? 'Climb: pull {stick.back}' : CALLS.climb.tell;
  if (word === 'low') return quick ? 'Too low: pull {stick.back}' : again && left > 400 ? 'Still too low: {throttle+} and {stick.back}' : again ? 'Still too low: more {throttle+}' : CALLS.low.tell;
  if (word === 'high') return again || !gas ? 'Still too high: {throttle-} and {stick.forward}' : CALLS.high.tell;
  return word === 'fast' && !gas ? 'Too fast: pull {stick.back} a little' : CALLS[word].tell;
};
const SHOUTS: Record<string, string> = { ground: 'Up! Come on, up!', stall: 'Nose down. Nose down!', steep: 'Easy. Easy!', fast: 'Easy on her, easy!' };
const TOUCH = { soft: ['There. Like a feather.', 'Didn\'t even wake the mail.'], fair: ['That\'ll do.', 'We\'re down.'], hard: ['Ooh. Sorry, girl.', 'Felt that one in my teeth.'], bent: ['That bent something.', 'Damn it. She won\'t take another like that.'] };

/** What it takes to go on: from a strip (a checkpoint), or from the air (`resume`). */
interface Kept { leg: number; fuel: number; score: number; hard: number; late: boolean; fly?: { at: [number, number, number]; heading: number; speed: number; gas: number; air: number; time: string; spoken: number; thawed: boolean; damage: number } }

/** Talk in the air. A number is a pause in seconds. */
const TALK: readonly (readonly (Line | number)[])[] = [
  [
    13, { who: 'nora', text: 'You sleep last night, Walt?' }, { who: 'walt', text: 'Some. [sigh] Not so you\'d notice.', mood: 'tired' },
    5, { who: 'walt', text: 'Loon Lake\'s dead ahead. June\'ll have coffee on.', mood: 'tired', ahead: true },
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
  { who: 'june', id: 'woman_parka', name: 'June', voice: 'woman', title: 'June Halvorsen', job: 'Loon Lake lodge' },
  { who: 'gus', id: 'man_miner', name: 'Gus', voice: 'man_deep', title: 'Gus Tolliver', job: 'Placer miner, Barrier Bar' },
  { who: 'roy', id: 'man_down_jacket', name: 'Roy', voice: 'man', title: 'Roy Pruitt', job: 'Trapper, Sourdough Ledge' },
  { who: 'ada', id: 'woman_wool_coat', name: 'Ada', voice: 'old_woman', title: 'Ada Lindqvist', job: 'Postmistress, Kestrel. Population 1' },
] as const;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x)), wrap = (d: number): number => d - 360 * Math.round(d / 360);

/** The middle of the river above Barrier Bar, down two bends. */
const RIVER = [[5754, 74], [5816, 153], [5884, 226], [5927, 315], [5955, 411], [5968, 510], [5988, 608], [6022, 702], [6071, 789], [6140, 860], [6223, 917], [6302, 977], [6381, 1039], [6464, 1095]] as const;
/** How far along the river a place is, and how far beside its middle; and the place so many metres along it. */
const along = (x: number, z: number): { along: number; side: number } => {
  let best = { along: 0, side: 1e9 }, done = 0; for (let i = 1; i < RIVER.length; i++) { const [ax, az] = RIVER[i - 1], dx = RIVER[i][0] - ax, dz = RIVER[i][1] - az, l = Math.hypot(dx, dz), t = clamp(((x - ax) * dx + (z - az) * dz) / l / l, 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < Math.abs(best.side)) best = { along: done + l * t, side: d }; done += l; } return best;
};
const pointOf = (d: number): readonly [number, number] => { for (let i = 1; i < RIVER.length; i++) { const [ax, az] = RIVER[i - 1], dx = RIVER[i][0] - ax, dz = RIVER[i][1] - az, l = Math.hypot(dx, dz); if (d <= l || i === RIVER.length - 1) return [ax + (dx * d) / l, az + (dz * d) / l]; d -= l; } return RIVER[0]; };

/** What the player's choice makes of the day (wind, bumps, ice) and of the tanks. */
const DAY = { kind: [0.5, 0.4, 0.4], real: [1, 1, 1], rough: [1.45, 1.8, 1.7] } as const, TANKS = { full: 1.6, real: 1, low: 0.72 } as const;
/** How a longer challenge stands: metres of its way, all of them once the last bag is out. */
const flown = (all: { s: { dead: boolean }; behind(): number }, target: number): { score: number; lost: boolean } => { const k = all.behind(); return { score: k >= 1 ? target : Math.min(target - 1, Math.round(target * k)), lost: all.s.dead }; };
/** The crew's second camera, out on the left behind the wheel: one sees where she goes, and the wheel with its shadow meet the snow. */
const WHEEL: [number, number, number] = [-2.4, -0.2, 1.9], AHEAD: { look: [number, number] } = { look: [8, -10] };
/** The challenges that are whole legs of the route. */
const LONGER = new Set(['gravel-bar', 'last-light', 'over-the-pass', 'mail-run']);

/** For the autopilot of a moment: the stick as somebody works it who can fly, for a bank in degrees and so many metres a second up or down. */
const work = (pad: Pad, p: Aircraft, bank: number, climb: number): void => pad.vector('stick', clamp((bank - p.bank) / 12, -1, 1), clamp((climb - p.verticalSpeed) * 0.45, -1, 1));
/** How far to lean over to come round to a heading. */
const turnTo = (p: Aircraft, heading: number, most = 42): number => clamp(wrap(heading - p.heading) * 2.4, -most, most);
/** How far to lean over to come onto a line that runs in that direction and stay there, wind or no wind. `side`: metres to the right of it. */
const ontoLine = (p: Aircraft, heading: number, side: number, most = 38): number => { const a = heading * RAD, over = p.velocity.x * Math.cos(a) + p.velocity.z * Math.sin(a); return clamp(Math.atan(-(0.3 * side + 1.05 * over) / 9.81) / RAD, -most, most); };
/** The way down to a place so many metres behind the beginning of a strip, m/s. */
const down = (p: Aircraft, at: { along: number; up: number }, to = 50): number => (at.up < 5 ? -0.9 : -Math.max(0.6, (at.up - 1.5) / Math.max(1.2, (to - at.along) / Math.max(20, p.speed))));

/** Whoever holds a DualSense feels her cough in the trigger that is the throttle: the more ice in the carburettor, the harder. */
function cough(g: any, s: { plane: Aircraft; cough: number }): void {
  const n = s.plane.engine.on && !s.plane.onGround ? Math.round(clamp((s.plane.engine.carbIce - 0.15) * 9, 0, 7)) : 0; if (n === s.cough) return;
  s.cough = n; g.input.extras.add('adaptive triggers'); g.input.dualsense.trigger('R2', n ? TriggerEffect.vibration({ from: 1, strength: n, hertz: 7 + n }) : TriggerEffect.off());
}

/** A bag goes out of the door and flies on with the aircraft until it is down. What counts is how near to the cross. Whoever films on the ground is there to see it. */
function drop(g: any, s: { plane: Aircraft; land: { strips: readonly Strip[] } }, m: { mark: number; bags: number; falling: number; far: number }): void {
  const p = s.plane, a = p.heading * RAD, bag = g.props.add('mail_bag', { at: [p.position.x - Math.cos(a) * 0.75 + Math.sin(a) * 2.2, p.position.y - 0.7, p.position.z - Math.sin(a) * 0.75 - Math.cos(a) * 2.2], facing: p.heading, solid: false }) as THREE.Object3D, home = s.land.strips[0], to = home.route.at(m.mark).point;
  bag.rotateX(-1.1); bag.rotateZ(0.5); m.bags--; m.falling++; g.ui.tell(''); g.sound.play('cloth_move', { gain: 2 }); const body = g.world.tumble(bag, { mass: 14, bounce: 0.1, surface: 'cloth', velocity: p.velocity.clone(), spin: new THREE.Vector3(g.rng.range(-2, 2), g.rng.range(-1, 1), g.rng.range(-3, 3)) }) as { v?: THREE.Vector3 };
  g.run(function* () {
    yield 0.35; const eye = home.route.at(m.mark - 9, 12).point; g.cam.cut(() => g.cam.tripod([eye.x, eye.y + 1.5, eye.z], { position: bag.position }));
    const late = g.time + 8; yield () => bag.position.y < g.world.ground(bag.position.x, bag.position.z).y + 0.55 || g.time > late; body.v?.multiplyScalar(0.3);
    const far = Math.hypot(bag.position.x - to.x, bag.position.z - to.z); g.fx.burst('dust', bag.position.clone(), { size: 2.2, surface: 'snow' }); g.sound.contact('drop', 'cloth', bag.position, 1); g.cam.shake(far < 25 ? 0.4 : 0.1); g.log('bag down', far.toFixed(0), 'm from the cross'); m.far = Math.max(m.far, 60 - far); m.falling--;
  });
}

/** A landing that counts by itself: metres of the way that are behind her, all of them once she touches the strip. Over when she comes down anywhere else, or flies past. */
function land(s: { plane: Aircraft; stops: readonly Strip[] }, m: { by(strip: Strip): { along: number; side: number; up: number; away: number }; far: number }, i: number, all: number): { score: number; lost: boolean } | number {
  const p = s.plane, strip = s.stops[i], at = m.by(strip); if (!m.far) m.far = Math.max(1, at.away);
  if (p.onGround && !p.wrecked && at.away < 6) return all; const score = Math.max(0, Math.min(all - 1, Math.round(all * (1 - at.away / m.far))));
  return { score, lost: p.wrecked || p.onGround || at.along > strip.length };
}

export default game({
  title: 'LAST MAIL TO KESTREL',
  subtitle: 'Alaska, October 1988',
  camera: { ...MODELS.film16color, rate: 60 }, faces: 'soft', date: '1988-10-14 10:05', where: [61, -153], weather: 'broken', controls: 'fly', style: 'film',
  help: [
    'Turn until the orange needle stands up: there lies the next strip.',
    'In line with it, let her sink early: {throttle-}. She settles by herself. On the wheels, brake: {airbrake}.',
    'To leave: full {throttle+}, then pull {stick.back}. Cloud means ice. Watch the fuel.',
  ],
  // with friends on 52in1, and on its title screen
  // No world for several (no `together`): it would have one sky, and here hour and weather jump at every stop, for each when he gets there. Everybody flies in a world of his own, against the others' ghosts.
  hub: {
    about: 'Fly the last mail into the mountains of Alaska in an old bush plane: four strips in one afternoon, each with less light and more weather, and a film crew behind your shoulder.',
    tagline: 'Four strips, one afternoon, one letter', genre: 'Flight', tags: ['story', 'first-person', 'third-person'],   // from the crew's seat, and from the wing, the wheel and the ground
    color: '#6f8f9f', minutes: 10,
    goal: 'Be the first to bring all four bags to their strips', howto: 'Arrows or left stick to fly; W and S or R2 and L2 to set the power',
    controls: 'arrows or left stick to fly; W or S or R2 or L2 to set the power; H or D-pad left to warm the carburettor; B or Square to brake; Space or Circle to drop the bag',
    covers: [618, 'fires in the snow'],                 // 618 s into the run Ada holds the letter into the light
  },
  // how it was made, for the credits
  about: {
    source: 'None: an original story',
    plan: 'One page: the last mail to four rough strips in one afternoon, and a film crew behind the pilot who has nothing to go by but the panel in the picture (bench/briefs/4-flying.md)', genre: 'Flight with a story', perspective: 'First person, from a film camera behind the pilot',
    art: 'A documentary of 1988 on 16 mm colour film: grain, a soft lens, an iris that comes late',
    animation: 'Air, engine, ice and wheels are calculated. People move from recordings of movement and reach for what they are given',
    audio: 'Engine, wind and rain are made while you fly. Sounds and music from the free library of the engine, voices by a speech model from descriptions, none of a real person',
    online: 'Rounds side by side, ghosts and challenges on 52in1', research: 'The heights of a real valley in Alaska; how a bush plane of the 1950s climbs, stalls and gathers ice',
    testing: 'An autopilot, a hundred simulated beginners for each challenge, real keys, and every picture looked at', environment: 'Linux, Claude Code, Chrome with WebGPU',
    model: 'Anthropic, Claude Opus 5.6', effort: 'max',
    feedback: {
      testing: ['A lab that flies the real country without pictures tries a challenge hundreds of times in a minute. It was wrong twice, about snow under the wheels and about how far a bag falls, until the browser was asked.', 'Playing by hand found what no number had shown: a wing that hid the strip, and a needle whose two ends looked alike.'],
      engine: ['A camera on the wheel, the strut or the fin costs one line, and each of them tells another story.', 'The strips of a real country are chosen by the wind, and the wind came from the seed: every world had other strips until it was fixed.'],
      prompt: ['It left the story alone and wanted proof for everything else. That was right.'],
    },
  },
  clips: {
    'over the lake': { seconds: 18 },
    'low over the river': { seconds: 13, challenge: 'two-bends' },
    'bread for ada': { seconds: 12.6, args: { leg: '0', stop: '1' }, skip: 2 },
    'off the ledge': { seconds: 13, from: { leg: 3, fuel: 0.2, score: 500, hard: 0.8, late: false }, skip: 7.5 },
    'fires in the snow': { seconds: 14, challenge: 'crosswind' },
    'the last letter': { seconds: 10.3, args: { leg: '3', stop: '1' }, skip: 2 },          // until she has it in her hand: what is in it is for those who flew it there
  },
  // for whoever tries it out: these change how it plays
  tune: {
    gas: [1, 0.3, 2, 'Fuel at the start'],
    thirst: [7, 0, 20, 'How fast it burns', 0.5],
    wind: [1, 0, 3, 'Wind'],
    bumps: [1, 0, 3, 'Bumps in the air'],
    icing: [1, 0, 4, 'How fast ice gathers'],
    choke: [32, 5, 90, 'Seconds to engine trouble', 1],
    mail: [1, 0, 1.3, 'Weight of the mail'],
    power: [1.3, 0.8, 2, 'Engine power', 0.05],
    soft: [0.6, 0.2, 2.5, 'Soft landing below, m/s', 0.1],
  },
  // what players may choose, kept between visits; in rounds and challenges everybody has the usual
  choices: {
    landing: ['Landing', { helped: 'She settles herself', own: 'You set her down' }, 'helped', { live: true, hint: 'In line with a strip, with the power eased back, she comes down by herself. Or do all of it yourself.' }],
    hands: ['When you let go', { turns: 'She keeps her turn', straight: 'She flies straight' }, 'turns', { live: true, hint: 'What she does when nobody touches the stick.' }],
    day: ['The weather', { kind: 'Kind', real: 'As it was', rough: 'Rough' }, 'real', { live: true, hint: 'How hard it blows and shakes, and how fast ice gathers.' }],
    tanks: ['The tanks', { full: 'Well filled', real: 'As they were', low: 'Nearly dry' }, 'real', { hint: 'How much gas she starts with.' }],
  },
  actions: {
    heat: { type: 'button', pad: 'left', keys: 'H', label: 'Carb heat', phone: { icon: 'M12 21C8 21 6 18.4 6 15.4C6 11 11 9 11 3C15 5 18 9.5 18 14.5C18 18.5 16 21 12 21ZM12 21C10.5 19 10.5 17 12 15C13.5 17 13.5 19 12 21Z' } },
    drop: { type: 'button', pad: 'circle', keys: 'Space', label: 'Drop the bag' },
    interact: { type: 'button', pad: 'cross', keys: 'Enter', label: 'Next scene' },              // by this name it has no place of its own on a phone: it pops up while a scene is on
    fire: { type: 'button', pad: null, keys: null, label: 'Fire' },
    missile: { type: 'button', pad: null, keys: null, label: 'Missile' },
    gear: { type: 'button', pad: null, keys: null, label: 'Gear' },                                    // her wheels are bolted on
  },
  assets: ['woman_parka', 'man_miner', 'man_down_jacket', 'woman_wool_coat'],
  words: {
    brief: 'A documentary film of 1988, slow, warm and a little sad: a bush pilot in Alaska flies the mail to a village in which one person is left. The player is Walt Brannick, a man of about sixty who has done this for twenty-six years. He says little and says it dryly; he calls his aircraft "she" and "girl". '
      + 'Nora is the film-maker and asks questions over the intercom. June, Gus and Roy live at the airstrips on the way and know Walt well. Ada is the postmistress of Kestrel and its last inhabitant. They love each other and have never said so: the last letter in the bag is from Walt to her and says that there is room at his place. Nobody mentions love; it has to stay between the lines. '
      + '"Just Ada, now", "Then it isn\'t heavy" and "Just open it" carry the story and must stay as plain as they are. "Didn\'t even wake the mail" is his joke about a soft landing. The narrator speaks like an old nature film. A bar here is a bank of gravel in a river, never a pub; a strip is a landing strip.',
    names: ['Walt', 'Brannick', 'Nora', 'June', 'Halvorsen', 'Gus', 'Tolliver', 'Roy', 'Pruitt', 'Ada', 'Lindqvist', 'Kestrel', 'Loon Lake', 'Barrier Bar', 'Sourdough Ledge', 'Merrill Camp', 'Alaska'],
    notes: { 'Drop the bag': 'a button: a bag of mail falls out of the aircraft', 'Carb heat': 'warm air for the carburettor, which melts the ice in it', 'Next scene': 'skips what is being said' },
  },

  *build(g) {
    g.sky.wind.heading = WIND;                                                    // before the strips are chosen: they are laid by the wind, and every run and every challenge is to have the same four
    const land = g.place.wilderness({
      terrain: 'alaska_valley', spread: 1.3, lit: false, seed: 1,                 // the same country in every run: so the page brings only what grows in it
      strips: [{ kind: 'airfield', name: 'Merrill Camp' }, { kind: 'lake_shore', name: 'Loon Lake' }, { kind: 'gravel_bar', name: 'Barrier Bar' }, { kind: 'ledge', name: 'Sourdough Ledge' }, { kind: 'snowfield', name: 'Kestrel' }],
    });
    yield;
    const stops = land.strips.slice(1), saved = g.from as Kept | null, fly = saved?.fly;
    const leg = Number(g.args.leg ?? saved?.leg ?? 0);
    const first = stops[0].position, from = String(g.args.start ?? '-3300_700_-2600').split('_').map(Number);
    const open: [number, number, number] = [first.x + from[0], from[1], first.z + from[2]]; g.log('ground under the start', Math.round(land.height(open[0], open[2])));
    const gas = TANKS[g.choices.tanks as 'real'];
    const plane: Aircraft = g.vehicles.add('bush_plane', {
      base: '#cfae4a', plate: 'N3192J',                                            // Walt's own, the same in every round
      ...(leg ? { at: stops[leg - 1] } : { at: open, facing: Number(g.args.face ?? 128), speed: 54 }),
      pilot: { name: 'Walt', ...WALT }, units: 'mph', dirt: 0.6, dials: 1.5, load: 320, tune: { power: g.tune.power, drag: 0.82 }, thirst: g.tune.thirst, fuel: Math.min(1, saved?.fuel ?? FULL[leg] * gas * g.tune.gas),
      note: ['LAST RUN 10-14-88', 'Loon Lake', 'Barrier Bar', 'Sourdough', 'KESTREL'],
    });
    /** The crew has more cameras on her than the one behind his shoulder: the button for the camera goes round them. In a moment there is only the one it was made for. */
    const crew = () => g.cam.views(plane, g.challenge && !LONGER.has(g.challenge) ? ['shoulder'] : ['shoulder', () => g.cam.mount(plane, WHEEL, AHEAD), 'strut', 'tail']);
    g.player.fly(plane); const eye = plane.mount('shoulder').position; eye.y += Number(g.args.up ?? 0.02); eye.x += Number(g.args.right ?? 0); crew();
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
      score: saved?.score ?? 0, hard: saved?.hard ?? 0, calls: 0, still: 0, astray: 0, off: 0, said: null as string | null, told: {} as Record<string, number>, shout: 0, story: 0, landing: null as unknown,
      air: 0, dead: false, lastIce: 0, lastTouch: 0, bad: 0, fuelSaid: false, frame: 0, cough: 0, spoken: 0, thawed: false, cloudy: 0, tip: 0, round: 0, near: 0, air0: { wind: 4, rough: 0.1, icing: 2, load: 320 },
    };

    /** What a challenge counts. Of the longer ones: from which leg to which, how far it is from where he begins to the first strip, all of it, and what lies behind him. */
    const m = { put: null as unknown as (strip: Strip, along: number, side: number, up: number, off?: number, speed?: number) => void, stand: null as unknown as (strip: Strip, along: number, side: number, up: number, near?: number, other?: Person) => { stop(): void }, by: null as unknown as (strip: Strip) => { along: number; side: number; up: number; away: number },
      busy: false, far: 0, far0: 1, since: 0, seen: 0, way: 1, mark: 300, bags: 0, falling: 0, first: 0, last: 4, start: 0, total: 1, done: 0 };
    const apart = (i: number) => (i === m.first ? m.start : stops[i - 1].position.distanceTo(stops[i].position));

    // Whose voice these are, for the packer: it cannot tell from the table.
    g.sound.prepare('You\'re not going up there now.', { voice: 'man', mood: 'calm' });
    g.sound.prepare('Walt. That bag\'s one letter.', { voice: 'man', mood: 'calm' });
    g.sound.prepare('You\'re late.', { voice: 'old_woman', mood: 'calm' });
    g.sound.prepare('Who\'d write to me in this weather?', { voice: 'old_woman', mood: 'calm' });

    const voice = (line: Line, who?: ReturnType<typeof g.people.add>) => {
      const { who: name, text, mood } = line; s.story = g.time + 6;                   // while the story is told nobody mutters about speed and height
      if (name === 'nora') return g.sound.speak(text, { ...NORA, radio: 'intercom' });
      return (name === 'walt' ? plane.pilot : who!).say(text, mood ? { mood, ...headset(plane) } : { ...headset(plane) });
    };

    /** What the last landing bent is straightened with wire and tape before she goes on: nobody has to take off in an aircraft that cannot fly. */
    const patch = () => { if (plane.damage > 0.35) { plane.mend(); (plane as any).flight.damage = 0.35; } };
    /** On the last strip, ready to go, from the end that has room in front. */
    const leave = (i: number) => plane.lineUp(stops[i - 1], { from: (g.args.from as 'start') ?? FROM[i] });

    /** What the air of this leg does, times what the player has chosen and what whoever tries the game out has set in dev mode. */
    const feel = () => { const a = s.air0, k = g.tune, d = DAY[g.choices.day as 'real']; plane.lands = g.choices.landing !== 'own'; plane.levels = g.choices.hands === 'straight'; g.sky.wind.speed = a.wind * k.wind * d[0]; plane.air.roughness = a.rough * k.bumps * d[1]; plane.icing = a.icing * k.icing * d[2]; plane.load = a.load * k.mail; plane.thirst = k.thirst; };
    /** Light, wind and weather of a leg, all at once: always inside a cut. */
    const day = (i: number) => {
      const L = LEGS[i], late = s.late && i >= 2;
      g.sky.time = (g.args.time as string) ?? (i === 3 && late ? '19:30' : i === 2 && late ? '18:50' : L.time);            // the sun goes down at seven: whoever has waited for the gas sees it
      g.sky.change((g.args.weather as 'hazy') ?? L.weather, 0);
      s.air0 = { wind: L.wind + (late ? 2 : 0), rough: L.rough + (late ? 0.1 : 0), icing: L.icing, load: L.load }; feel(); g.cam.exposure = L.iris;
      if (g.args.haze) g.sky.haze = Number(g.args.haze);
      g.sky.speed = i === 3 ? 4 : 1;
      g.sky.wind.heading = (stops[i].route.at(0).heading + (i === 2 ? -27 : 205) + 360) % 360;         // mostly on the nose of whoever lands here the way he comes: on the ledge from its far end
      stops[3].lit = false;
    };

    const goal = () => { const L = LEGS[s.leg]; g.ui.goal(`${L.name}. ${L.where}`); plane.homing = stops[s.leg]; };
    const airborne = () => !plane.onGround && plane.height > 40;
    const quiet = () => !s.scene && !s.dead && airborne() && (plane.approach?.left ?? 9999) > 900 && !plane.warning;

    /** Everything that happens on one leg in the air. */
    const flight = (i: number) => {
      if (!g.challenge) g.run(function* () {                       // the talk
        let n = -1; for (const part of TALK[i]) {                  // not `.entries()`: whoever gives these people their voices reads the table here, and loses who says what
          if (++n < s.spoken) continue;                            // whoever goes on in the middle of a leg has heard the first of it
          if (typeof part === 'number') yield part;
          yield () => (quiet() && (typeof part === 'number' || !part.ahead || Math.abs(plane.approach?.turn ?? 0) < 12)) || s.leg !== i || s.scene;
          if (s.leg !== i || s.scene || s.dead) return;
          if (typeof part !== 'number') yield voice(part);
          s.spoken = n + 1;
        }
      });
      if (i === 1 && !s.thawed) g.run(function* () {               // the engine chokes on its own ice
        yield () => s.leg !== 1 || (airborne() && s.air > g.tune.choke && plane.height > 110 && plane.approach!.left > 1700);
        if (s.leg !== 1 || s.dead) return;
        g.log('carburettor ices up');
        const thaw = plane.fail('carburettor', { seconds: 26 });
        yield 5; plane.pilot.say('Hear that? She\'s choking. Carburettor\'s icing up.', { ...headset(plane), mood: 'calm' });
        while (!plane.carbHeat || plane.carbHeat === 'auto') { if (s.dead || plane.onGround) break; g.ui.tell('Carburettor heat: press {heat}', { seconds: 5 }); yield 1; }
        yield thaw; if (s.dead) return; s.thawed = true;
        g.log('carburettor thawed'); plane.carbHeat = 'auto';
        if (!plane.onGround) yield plane.pilot.say('There she goes. Good girl.', { ...headset(plane), mood: 'calm' });
      });
      if (i === 2) g.run(function* () { yield () => s.leg !== 2 || s.air > 40; if (s.leg === 2) yield g.sky.change('overcast', 45); });
      if (i === 3) g.run(function* () { yield () => s.air > 12; yield g.sky.change('snow', 60); });
      if (i === 3 && stops[3].lit !== true) g.run(function* () {
        yield () => s.air > 22; const strip = stops[3]; strip.lit = true; g.log('barrels lit');
        yield () => quiet() || s.dead; if (s.dead || s.scene) return;
        s.story = g.time + 12; yield g.sound.speak('Walt, it\'s Ada. I lit the barrels. Follow the fires in.', { voice: 'old_woman', name: 'Ada', radio: 'aircraft', must: true });
        yield plane.pilot.say('Copy that. Put the coffee on.', { ...headset(plane), mood: 'tired' });
      });
    };

    /** Breath shows in this cold: a little with every word, and a small cloud now and then. */
    const breathes = (who: Person, to: () => number) => {
      const r = g.rng.fork(`breath of ${who.name}`), at = new THREE.Vector3(), way = new THREE.Vector3();
      return g.run(function* () { while (who.object.parent) { const h = to() * RAD; way.set(Math.sin(h), 0.02, -Math.cos(h)); who.joint('head').getWorldPosition(at).addScaledVector(way, 0.15); at.y += 0.02; g.fx.burst('breath', at, { direction: way, size: who.talking ? 0.42 : 0.5, count: 2 }); yield who.talking ? r.range(0.5, 1.1) : r.range(2.6, 3.8); } });
    };

    /** In a challenge nobody comes to the window: the bag is out, she is turned round, and on it goes. */
    const onward = (i: number) => {
      s.scene = true; m.done += apart(i); if (i + 1 >= m.last) { m.done = m.total; return; }
      g.run(function* () { yield 0.8; s.leg = i + 1; g.cam.cut(() => { plane.homing = stops[s.leg]; day(s.leg); patch(); leave(s.leg); plane.engine.on = true; }); begin(); s.scene = false; });
    };
    /** Begins such a challenge: in the air, a share of the way from the strip before to the first of its strips; or on that strip, ready to go. */
    const route = (count: number, share = 0, up = 170, off = 0) => {
      const to = stops[s.leg].position, from = stops[s.leg - 1].position; m.first = s.leg; m.last = s.leg + count;
      if (share) { const x = from.x + (to.x - from.x) * share, z = from.z + (to.z - from.z) * share; plane.place([x, Math.max(land.height(x, z), Math.min(from.y, to.y)) + up, z], Math.atan2(to.x - from.x, from.z - to.z) / RAD + off, 52); plane.controls.throttle = 0.75; s.air = 30; g.ui.tell('Follow the orange needle: {stick.left} {stick.right}', { seconds: 7 }); }
      m.start = plane.position.distanceTo(to); m.total = m.start; m.done = m.far = 0; for (let i = m.first + 1; i < m.last; i++) m.total += apart(i);
    };
    /** How much of it is behind him, 0..1. */
    const behind = () => { if (!s.scene) m.far = Math.max(m.far, m.done + Math.max(0, apart(s.leg) - plane.position.distanceTo(stops[s.leg].position))); return Math.max(m.far, m.done) / m.total; };

    /** The stop: a cut, somebody at the window, a few words, something changes hands, a cut, engine up. */
    const stop = (i: number) => {
      s.scene = g.player.frozen = true; m.done += apart(i);
      return g.run(function* () {
        const f = FOLK[i], strip = stops[i], walt = plane.pilot as Person;
        yield 1.2;
        let gone = false, asks = false; const pass = (d: { done: boolean }) => () => { if (g.input.consume('interact')) gone = true; return gone || d.done; }, wait = (seconds: number) => { const to = g.time + seconds; return pass({ get done() { return g.time >= to; } }); };
        let who!: Person; const running: { stop(): void }[] = [];
        const at = (ahead: number, right: number): [number, number] => { const a = plane.heading * RAD, p = plane.position; return [p.x + Math.sin(a) * ahead + Math.cos(a) * right, p.z - Math.cos(a) * ahead + Math.sin(a) * right]; };
        g.cam.cut(() => {
          plane.lineUp(strip); plane.engine.on = false; plane.flaps = 0; plane.fill = i === 3 ? 4 : 3; if (i === 1) g.sky.time = '17:10'; g.cam.views(plane, ['window']);
          who = g.people.add(f.id, { at: at(-2.5, -5), name: f.name, voice: f.voice });
          // They have come over from the trees; beside the strip their prints lie in the snow.
          if (i !== 1) for (let d = strip.width / 2 + 2, n = 0; d < 46; d += 0.64, n++) {
            const [x, z] = at(-(2.5 + d * 0.2 + Math.sin(d * 0.4) * 0.5 + (n % 2 ? 0.12 : -0.12)), -d), q = g.world.ground(x, z);
            if (q.surface !== 'water') g.fx.mark('footprint', g.world.point([q.x, q.y + 0.035, q.z]), q.normal, { size: 0.36, turn: plane.heading + 101 + (n % 2 ? 6 : -6) });
          }
          if (i === 0) who.hold('bread'); if (i === 1) { who.hold('spanner'); g.props.add('jerrycan', { at: at(-1.6, -3.1), facing: 40 }); g.props.add('jerrycan', { at: at(-2.1, -3.4), facing: 95 }); } if (i === 3) { const lamp = g.props.add('lantern_kerosene', { at: at(-2, -4), lit: true, solid: false }); who.hold(lamp, 'left'); g.cam.exposure = 0.4; } if (i === 2) g.cam.exposure = 0.55;
        });
        running.push(breathes(who, () => who.heading), breathes(walt, () => plane.heading - 70));
        if (i === 3) { // her lantern lights them both
          const glow = g.light.lamp({ kind: 'bulb', lm: 700, kelvin: 2000, bare: true, at: [0, 0, 0] }), face = new THREE.Vector3();
          running.push(g.run(function* () { while (who.object.parent) { const l = who.holding('left'); if (l) { l.getWorldPosition(glow.position); walt.joint('head').getWorldPosition(face); face.sub(glow.position).setY(0).normalize(); glow.position.addScaledVector(face, 0.24); glow.position.y += 0.1; } yield 0; } glow.removeFromParent(); }));
        }
        if (i === 1 || i === 2) { // one stands with his back to the sun, the other has none any more: the crew's hand lamp helps them
          const [x, z] = at(0.75, -0.5), sun = g.light.lamp({ kind: 'spot', lm: i === 1 ? 12000 : 2400, kelvin: 5000, angle: 34, soft: 0.8, radius: 0.09, bare: true, at: [x, plane.position.y + 0.55, z] });
          running.push(g.run(function* () { while (who.object.parent) { sun.lookAt(who.joint('chest').getWorldPosition(new THREE.Vector3())); yield 0; } sun.removeFromParent(); }));
        }
        g.sound.play('film_camera', { gain: 0.5 }).stop(9);
        const there = plane.meets(who); g.cam.attend(who, { seconds: 60 });
        g.ui.caption(f.title, f.job);
        // Whoever has seen a scene, or knows how they go by now, may leave it: four seconds of a hint, and on a phone a button as long as it lasts.
        if (i || g.tries || g.input.device === 'touch') {
          if (g.input.device !== 'touch') g.ui.tell('{interact} Next scene', { seconds: 4 });
          running.push(g.run(function* () { while (!gone && !asks && s.scene) { if (g.input.device === 'touch') g.ui.offer('interact', 'Next scene'); yield 0; } }));
        }
        yield pass(there);
        /** A place before her: metres ahead, to her right, and up. */
        const before = (ahead: number, right: number, up: number): [number, number, number] => { const a = who.heading * RAD, p = who.position; return [p.x + Math.sin(a) * ahead + Math.cos(a) * right, p.y + up, p.z - Math.cos(a) * ahead + Math.sin(a) * right]; };
        if (i === 3 && !gone) who.reach(before(0.44, -0.36, 1.35), 'left');                                      // the lantern held out to him; nearer to her the wide sleeve folds up into a block
        for (const [n, line] of MEET[i].entries()) {
          if (gone) break; let hands: { done: boolean } | null = null;
          if (i === 0 && n === 2) hands = who.handTo(walt);                                               // the bread
          if (i === 0 && n === 3) hands = walt.handTo(who, pouch());                                      // and her mail
          if (i === 1 && n === 1) hands = walt.handTo(who, pouch());
          if (i === 2 && n === 1) hands = walt.handTo(who, 'parcel_1980s');
          if (i === 3 && n === 2) { yield pass(walt.handTo(who, 'letter_envelope')); if (!gone) { who.reach(before(0.33, 0.06, 1.2), 'right'); who.lookAt(before(0.33, 0.06, 1.2)); } }   // the last one: she holds it into the light
          if (i === 3 && n === 3) who.lookAt(walt);
          yield pass(voice(line, who)); if (hands) yield pass(hands); if (i === 2 && n === 1) who.ready = 0.65;
        }
        if (i === 1) {
          asks = true; const pick = g.ui.ask('Two hours of light left. The tanks are low.', { go: 'Go now, with the light', gas: 'Pump the gas. Lose the light' }, { seconds: 14 });
          yield pick; s.late = pick.value === 'gas'; g.log('choice', pick.value ?? 'none');
          if (s.late) plane.fuel += 0.11;
          yield voice(s.late ? { who: 'walt', text: 'Okay. Pump it.', mood: 'tired' } : { who: 'walt', text: 'Can\'t wait. I want the daylight.', mood: 'calm' });
        }
        if (!gone) yield wait(i === 3 ? 1.6 : 0.6);
        if (i === 3) { // from outside: two people, a row of fires, snow. Whoever has left the talk gets this all the same, for it is how the story ends; pressed once more it is over
          gone = false; const [x, z] = at(-9.5, -7.4); g.cam.exposure = -0.25; g.cam.cut(() => g.cam.tripod([x, g.world.ground(x, z).y + 1.35, z], [at(0.8, -1.2)[0], plane.position.y + 0.35, at(0.8, -1.2)[1]]));
          yield 0.6; g.sound.music('music_nature_film', { over: true, gain: 0.6 });
          yield pass(g.sound.speak('The Kestrel post office closed that night. Walt and Ada were married in the spring.', { voice: 'narrator' }));
          yield wait(2); return finish(true);
        }
        s.leg = i + 1;
        // From here a loss costs one leg, not the day; what is in the tanks then is enough for somebody who has learned the way.
        g.checkpoint(strip.name, { leg: s.leg, fuel: Math.max(plane.fuel, FULL[s.leg] * gas), score: s.score, hard: s.hard, late: s.late });
        g.cam.cut(() => { for (const r of running) r.stop(); who.remove(); if (i === 0) loaf(); crew(); plane.homing = stops[s.leg]; day(s.leg); patch(); leave(s.leg); plane.engine.on = true; plane.fill = 2.2; if (i === 2) away(); });
        begin();
        s.scene = g.player.frozen = false;
      });
    };
    /** She leaves the ledge as those see her who stay behind: a man with a tripod stands where it ends. When she is over his head the film goes on on board. */
    const away = () => {
      g.cam.views(plane, ['tail']); const man = m.stand(stops[2], -14, 10, 2.2, 45);
      g.run(function* () { yield () => s.dead || s.scene || (!plane.onGround && (plane.height > 48 || by(stops[2]).along < -32)); man.stop(); if (s.dead) return; g.cam.zoom(1, { snap: true }); crew(); });
    };
    /** June's bread lies on the dash from now on, all the way to Kestrel. */
    const loaf = () => { const o = g.props.add('bread', { at: [plane.position.x, plane.position.z], solid: false }), [x, y, z, turn] = String(g.args.loaf ?? '0.36_0.35_-0.9_30').split('_').map(Number); plane.object.add(o); o.position.set(x, y, z); o.rotation.set(0, turn * RAD, 0); };
    /** A small sack of mail that goes through a window. */
    const pouch = () => { const o = g.props.add('mail_bag', { at: [plane.position.x, plane.position.z], solid: false }); o.scale.multiplyScalar(0.52); return o; };

    const hint = () => { g.after(3, () => { if (plane.onGround && plane.speed < 15) g.ui.tell('Full {throttle+}, then pull {stick.back}', { seconds: 6 }); }); };
    const begin = () => { s.air = 0; s.spoken = 0; s.still = 0; s.lastIce = 0; s.said = null; s.told = {}; goal(); flight(s.leg); hint(); };

    const finish = (won: boolean, title = '', why = '') => {
      const minutes = Math.round(plane.fuel * 290 / plane.thirst * 0.85);
      if (won) return g.end({ won, title: 'THE MAIL GOT THROUGH', score: g.round ? undefined : Math.round(s.score + plane.fuel * 1500 + (1 - Math.min(1, plane.damage)) * 200), lines: ['All four bags delivered.', `Hardest landing: ${Math.round(s.hard * 197)} feet a minute`, minutes < 1 ? 'The tanks were dry.' : `Fuel left: ${minutes} minute${minutes === 1 ? '' : 's'}`] });
      g.end({ won, title, lines: [why, `${s.leg} of 4 bags delivered`] });
    };
    const lose = (title: string, why: string, wait: number) => { if (s.dead) return; s.dead = true; g.ui.goal(''); g.ui.tell(''); g.log('lost', why); g.run(function* () { yield wait; s.frame = g.time; yield 1.1; finish(false, title, why); }); };

    // Behind the title nobody has to steer: there the first flight is cut as a film is, from one of the crew's cameras to the next.
    if (g.demo && !leg && !g.challenge && !g.args.stop) g.run(function* () { yield 7.5; g.cam.cut(() => g.cam.mount(plane, 'strut')); yield 5; g.cam.cut(() => g.cam.mount(plane, 'tail')); });

    // The end of the reel: the film runs out of the gate. Drawn into the picture, so it goes through grain and lens.
    g.ui.draw((c, t, all) => {
      if (!s.frame) return;
      const k = t - s.frame; c.fillStyle = k > 0.75 ? '#000' : Math.floor(k * 24) % 5 === 1 ? '#1a0a04' : k > 0.5 ? '#fff4dc' : Math.floor(k * 24) % 3 ? '#ff9a3c' : '#ffe9b8';
      c.globalAlpha = k > 0.5 ? 1 : 0.35 + k; c.fillRect(0, 0, all.width, all.height); c.globalAlpha = 1;
    }, { whole: true });

    // ---- challenges: 52in1 opens straight into the middle of something
    /** Puts her somewhere by a strip: metres along it from where it begins (before it: below 0), to its right and above it, degrees off its direction, m/s. */
    const put = (strip: Strip, along: number, side: number, up: number, off = 0, speed = 40) => {
      const { point, heading } = strip.route.at(0), a = heading * RAD, dx = Math.sin(a), dz = -Math.cos(a), x = point.x + dx * along - dz * side, z = point.z + dz * along + dx * side;
      if (up > 0) plane.place([x, point.y + up, z], heading + off, speed); else { plane.place([x, z], heading + off); const h = (heading + off) * RAD; plane.velocity.set(Math.sin(h) * speed, 0, -Math.cos(h) * speed); }
    };
    /** Where she is by a strip: metres along it and to its right, over it, and how far from its nearest edge. */
    const by = (strip: Strip) => {
      const { point, heading } = strip.route.at(0), a = heading * RAD, x = plane.position.x - point.x, z = plane.position.z - point.z, along = x * Math.sin(a) - z * Math.cos(a), side = x * Math.cos(a) + z * Math.sin(a);
      return { along, side, up: plane.position.y - point.y, away: Math.hypot(Math.max(0, -along, along - strip.length), Math.max(0, Math.abs(side) - strip.width / 2)) };
    };
    /** The crew has a man with a tripod by the strip: so many metres along it, to its right and above it. His lens is long as long as she is far off, and opens as she comes. With somebody else to look at he keeps both in the picture. */
    const stand = (strip: Strip, along: number, side: number, up: number, near = 0, other?: Person) => {
      const { point, heading } = strip.route.at(0), a = heading * RAD, x = point.x + Math.sin(a) * along + Math.cos(a) * side, z = point.z - Math.cos(a) * along + Math.sin(a) * side;
      const eye = new THREE.Vector3(x, Math.max(land.height(x, z), strip.route.at(clamp(along, 0, strip.length)).point.y) + up, z), aim = new THREE.Vector3(), turn = (q: THREE.Vector3) => Math.atan2(q.x - eye.x, eye.z - q.z) / RAD;
      const look = () => { if (!other) return; const own = turn(other.position), b = (own + clamp(wrap(turn(plane.position) - own) / 2, -16, 16)) * RAD; aim.set(eye.x + Math.sin(b) * 60, eye.y - 0.5, eye.z - Math.cos(b) * 60); }, lens = () => (near ? clamp((plane.position.distanceTo(eye) / near) ** 0.75, 1, 5) : 1);
      look(); g.cam.tripod(eye, other ? { position: aim } : plane); g.cam.zoom(lens(), { snap: true }); return g.run(function* () { while (true) { for (let k = 0; k < 12; k++) { yield 0; look(); } if (near) g.cam.zoom(lens()); } });
    };
    Object.assign(m, { put, by, stand });

    /** A missed approach. In a film there is a cut here: she is on her way in once more, a mile before the strip and in line with it. What the way round would have burnt has gone in part. */
    const again = () => {
      const strip = stops[s.leg], ahead = COMES[s.leg] > 0, { point, heading } = strip.route.at(ahead ? 0 : strip.length), a = heading * RAD, w = ahead ? -1 : 1; let up = 135, out = 1500;
      // Whoever is to land has to see the strip: where the cloud hangs low she begins lower, and nearer by as much.
      const grey = (d: number) => plane.air.cloud(point.x + Math.sin(a) * w * d, point.y + (up * d) / out, point.z - Math.cos(a) * w * d) > 0.06; do { up -= 7; out = Math.max(1000, up / 0.0853); } while (up > 72 && [out, out - 250, out - 500].some(grey));
      g.cam.cut(() => { put(strip, ahead ? -out : strip.length + out, 0, up, ahead ? 0 : 180, 40); plane.homing = null; plane.homing = strip; plane.controls.throttle = 0.66; plane.flaps = 1; });                // with that much power nobody is brought down: she waits for the hand that takes it back
      plane.fuel = Math.max(0.03, plane.fuel - 0.01); s.said = null; s.told = {}; s.off = 0; s.near = g.time + 10; g.log('once more,', up, 'm up, fuel', plane.fuel.toFixed(3));
    };

    if (leg > 0) loaf();
    m.start = new THREE.Vector3(...open).distanceTo(stops[0].position); m.total = 0; stops.forEach((_, i) => { m.total += apart(i); if (i < leg) m.done += apart(i); }); // the whole route, for whoever looks at the others
    const moment = g.challenge && !LONGER.has(g.challenge), window = !!g.args.stop;                                      // --set leg=1,stop=1: straight to the window at that strip
    if (moment) { day(leg); plane.homing = stops[leg]; m.busy = true; s.air = 9; }                                        // its own `set` does the rest
    else if (fly) { // he had left in the air: there she is again, as she was
      g.cam.cut(() => { day(leg); g.sky.time = fly.time; plane.homing = stops[leg]; plane.place(fly.at, fly.heading, fly.speed); plane.controls.throttle = fly.gas; plane.engine.on = true; (plane as any).flight.damage = fly.damage; if (leg === 3) stops[3].lit = fly.air > 22; });
      s.air = fly.air; s.spoken = fly.spoken; s.thawed = fly.thawed; flight(leg);
    } else { g.cam.cut(() => { day(leg); if (leg) { plane.homing = stops[leg]; leave(leg); } if (leg === 3 && !window && !g.challenge) away(); }); if (!window) flight(leg); if (!leg) plane.homing = stops[0]; }
    if (window) { if (leg === 3) { stops[3].lit = true; g.sky.change('snow', 0); } plane.lineUp(stops[leg]); stop(leg); }
    else if (moment) { /* nothing else */ }
    else if (fly) { goal(); g.ui.tell('Follow the orange needle: {stick.left} {stick.right}', { seconds: 7 }); }
    else if (!leg) g.run(function* () {
      g.sound.music('music_nature_film', { over: true, gain: 0.7 });
      g.ui.caption('Walt Brannick', 'Mail pilot, Merrill Camp');
      const told = g.sound.speak('Walt Brannick has flown the mail to Kestrel for twenty-six years. Today is the last time.', { voice: 'narrator' });
      yield 3.4; goal(); yield 1; g.ui.tell('Follow the orange needle: {stick.left} {stick.right}', { seconds: 7 });                                // where to, and with what: while he is still speaking, so that nobody waits for his keys
      yield told; g.sound.music(null);
    });
    else { s.air = 0; goal(); hint(); }
    return { s, m, stop, onward, route, behind, feel, lose, again };
  },

  /** Whoever puts the page away in the air finds her there again. Near the ground, in trouble and at a window it is not the moment: then the one before stands. */
  resume(g, { s }): Kept | null {
    const p = s.plane, q = p.position; if (s.dead || s.scene || p.wrecked || p.onGround || p.height < 80 || p.warning || !p.engine.on || p.faults.length || (p.approach?.left ?? 9999) < 900) return null;
    return { leg: s.leg, fuel: p.fuel, score: s.score, hard: s.hard, late: s.late, fly: { at: [Math.round(q.x), Math.round(q.y), Math.round(q.z)], heading: Math.round(p.heading), speed: Math.round(p.speed), gas: p.controls.throttle, air: s.air, time: g.sky.time as string, spoken: s.spoken, thawed: s.thawed, damage: p.damage } };
  },

  update(g, all, dt) {
    const { s, m, stop, lose } = all, p = s.plane, strip = s.stops[s.leg], way = p.approach;
    if (s.dead) return; cough(g, s);
    if (m.busy) { // a moment: what counts is in its own `watch`; Walt still says what he feels
      if (p.warning && !p.onGround && g.time > s.shout) { s.shout = g.time + 7; p.pilot.say(SHOUTS[p.warning], { ...headset(p), mood: 'scared', loud: true }); }
      if (p.lastLanding && p.lastLanding !== s.landing) { s.landing = p.lastLanding; const v = p.lastLanding.verticalSpeed; g.log('touch', v.toFixed(1), 'm/s', p.lastLanding.onStrip ? 'on strip' : 'OFF strip'); }
      if (p.wrecked) g.cam.shake(1.5);
      if (m.bags && g.input.consume('drop')) drop(g, s, m);
      if (g.input.consume('heat') && p.carbHeat === 'auto' && p.faults.includes('carburettor')) { p.carbHeat = true; g.sound.play('switch_light'); g.log('heat on'); }
      return;
    }
    g.standing(Math.round(all.behind() * m.total / 100) / 10, 'kilometres');       // beside others: how much of the route is behind him. Who has brought all four bags ranks by his time
    all.feel();
    if (p.wrecked) { g.cam.shake(1.5); return lose('THEY FOUND THE CAMERA', `${p.cause![0].toUpperCase()}${p.cause!.slice(1)}.`, 1.6); }
    if (s.scene) { p.controls.throttle = 0; return; }
    if (!p.onGround) s.air += dt;

    // Touching down
    if (p.lastLanding && p.lastLanding !== s.landing) {
      s.landing = p.lastLanding; const v = p.lastLanding.verticalSpeed;
      s.hard = Math.max(s.hard, v); g.input.rumble({ strong: Math.min(1, 0.25 + v * 0.2), weak: 0.4, seconds: 0.2 }); g.log('touch', v.toFixed(1), 'm/s', p.lastLanding.onStrip ? 'on strip' : 'OFF strip');
      if (!g.auto && p.speed > 22) g.ui.tell('Brake: hold {throttle-} and {airbrake}', { seconds: 5 });
      if (g.time > s.lastTouch + 4) { s.lastTouch = g.time; const said = v < 1.1 ? TOUCH.soft : v < 2.1 ? TOUCH.fair : v < 3.4 ? TOUCH.hard : TOUCH.bent; p.pilot.say(said[s.leg % said.length], { ...headset(p), mood: 'tired' }); }          // in turn: who lands well four times must not hear the same joke four times
    }
    // Standing on the right strip
    // The film forgives a landing that ends a good way behind the strip; where it is counted, only the strip and what lies next to it will do.
    s.still = p.onGround && p.speed < 3 && s.air > 5 && m.by(strip).away < (g.challenge ? 120 : 300) ? s.still + dt : 0;
    if (s.still > 0.3) { const v = p.lastLanding?.verticalSpeed ?? 2; s.score += Math.round(Math.max(20, 200 - Math.max(0, v - g.tune.soft) * 60)); s.still = 0; g.log('delivered', s.leg + 1, 'fuel', p.fuel.toFixed(3), 'ice', p.ice.toFixed(2)); return void (g.challenge ? all.onward(s.leg) : stop(s.leg)); }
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
    if (way?.say === 'missed' && !s.round && !p.onGround && p.fuel > 0) { // he flies past, says so, and the film goes on where the next try begins
      s.round = g.time; g.ui.tell(''); const { say, tell } = CALLS.missed; if (!p.pilot.talking) p.pilot.say(say[s.calls++ % say.length], { ...headset(p), mood: 'calm' });
      g.run(function* () { yield 1.8; if (!s.dead && !s.scene && !p.onGround && !p.wrecked) { all.again(); yield 0.8; if (!g.auto) g.ui.tell(tell, { seconds: 6 }); } s.round = 0; });
    }
    if (s.round) return;
    // How high she would be over the beginning of the strip if she went on like this. Whoever would reach it is not too low, however low it looks.
    // And in a cloud, with the power off, she slows down by herself: to pull would be further up into it.
    const edge = way ? way.above + (p.verticalSpeed * way.left) / Math.max(20, p.speed) : 0, called = (way?.say === 'low' && way.left < 700 && edge > 3 && p.controls.throttle > 0.25) || (way?.say === 'fast' && p.inCloud > 0.3 && p.controls.throttle <= 0.06) ? null : way?.say;
    const word = called ?? (way?.final && Math.abs(way.turn) < 15 && way.above > way.left * 0.055 && g.time > Math.max(s.near, (s.told.low ?? -99) + 12) && p.controls.throttle > 0.6 && p.ice <= 0.35 && !p.onGround && p.verticalSpeed < 1.5 && way.left > 150 ? 'down' : null); // with ice on her wings she sinks by herself: then the word is to keep some power
    if (word !== s.said && !p.onGround && g.time > 16 && !(word === 'climb' && (s.air < 20 || p.verticalSpeed > 1.5))) {
      s.said = word; const call = word && CALLS[word];
      if (call && g.time > (s.told[word] ?? -99) + 9) { s.told[word] = g.time; if (!g.auto) g.ui.tell(hands(word, p, way!.left), { seconds: 5 }); if (!p.pilot.talking && g.time > s.story) p.pilot.say(call.say[s.calls++ % call.say.length], { ...headset(p), mood: 'calm' }); }
    } else if (word && word !== 'down' && word !== 'missed' && !g.auto && !p.onGround && g.time > (s.told[word] ?? 0) + 6) { // it still is so: short of a strip there are trees, and behind it as well
      s.told[word] = g.time; g.ui.tell(hands(word, p, way!.left, true), { seconds: 5 }); if (word === 'low' && !p.pilot.talking) p.pilot.say('Little more power.', { ...headset(p), mood: 'calm' });
    }
    // How early one has to come down, and how slow, where the strip is short: said while there is room for it
    if (way && !word && !g.auto && !p.onGround && s.air > 25 && g.time > s.near) {
      const v = p.airspeed, gas = p.controls.throttle, ledge = s.leg === 2;
      const tell = way.left < 5000 && way.left > 900 && p.height > 110 && way.above > way.left * 0.085 + 40 && edge > 60 ? (ledge ? 'Come down now, well before the ledge: {throttle-} and {stick.forward}' : 'Come down now, well before the strip: {throttle-} and {stick.forward}')
        : !way.final && way.left < 3200 && v > 57 && gas > 0.3 && way.above + (v * v - 1600) / 19.6 > way.left * 0.085 - 60 ? (ledge ? 'Slow down before the ledge: {throttle-}' : 'Slow down before the strip: {throttle-}')
        : way.left < 5000 && way.left > 500 && gas < 0.3 && v < 45 && edge < -30 ? 'That is enough. A little more {throttle+}'
        : way.final && way.left < 700 && v > (ledge ? 41.5 : 45) && gas > 0.06 ? (ledge ? 'Too fast for the ledge: {throttle-}' : 'Too fast to land: {throttle-}') : null;
      if (tell) { s.near = g.time + 6; g.ui.tell(tell, { seconds: 5 }); }
    }
    // What nobody says aloud, but whoever has never flown cannot know
    s.cloudy = p.inCloud > 0.4 && p.height > 140 ? s.cloudy + dt : 0;
    const v = p.velocity, q = p.position, white = word !== 'climb' && v.y > 2 && p.air.cloud(q.x + v.x * 12, q.y + v.y * 12, q.z + v.z * 12) > 0.35;
    const tip = p.ice > 0.35 && way?.final && p.controls.throttle < 0.35 && p.height < 160 ? 'Heavy with ice. Keep some {throttle+} until she is down' : s.cloudy > 5 && v.y > -1.5 ? 'In the cloud. Down out of it: {stick.forward}' : white ? 'Stay under the cloud: {stick.forward} a little' : way && !way.final && v.y > 3 && p.controls.throttle > 0.6 && q.y > way.point.y + 160 ? 'High enough: less power, {throttle-}' : null;
    if (tip && !g.auto && !p.onGround && s.air > 25 && g.time > s.tip) { s.tip = g.time + 20; g.ui.tell(tip, { seconds: 5 }); }
    // High up there is a way out of the cloud. Low, and close over the strip, there is none, at Kestrel it hangs down to the snow: there he waits with it until she really is heavy, for until then the word is to take the power back.
    const out = p.inCloud > 0.3 && p.height > 140 && (way?.above ?? 999) > 120;
    if ((out ? Math.max(p.ice, p.frost * 0.6) > 0.22 : p.ice > 0.35) && g.time > s.lastIce && !p.onGround && !p.pilot.talking) {
      s.lastIce = g.time + (out ? 45 : 999); s.tip = Math.max(s.tip, g.time + 12); g.log('ice', p.ice.toFixed(2), 'glass', p.frost.toFixed(2));
      p.pilot.say(out ? g.rng.pick(['That\'s ice on the wing. Get us out of this cloud.', 'She\'s getting heavy. Get below it.']) : 'She\'s getting heavy. Keep some power on.', { ...headset(p) }); g.ui.tell(out ? 'Ice. Down out of the cloud: {stick.forward}' : 'Heavy with ice. Keep some {throttle+} until she is down', { seconds: 4 });
    }
    if (p.fuel < 0.115 && !s.fuelSaid && !p.onGround && !p.pilot.talking) { s.fuelSaid = true; g.log('fuel lamp'); p.pilot.say('Don\'t look at that one. It always says empty.', { ...headset(p), mood: 'tired' }); }
    if (p.fuel > 0.02) s.bad = 0;
    if (p.fuel <= 0 && !p.onGround && !s.bad) { s.bad = 1; g.log('tanks dry'); p.pilot.say('That\'s it. That\'s the gas gone.', { ...headset(p), mood: 'scared' }); g.ui.tell('No engine. Glide: keep the nose down and find somewhere flat', { seconds: 7 }); }
    if (g.input.consume('heat') && p.carbHeat === 'auto' && p.faults.includes('carburettor')) { p.carbHeat = true; g.sound.play('switch_light'); g.log('heat on'); }
  },

  challenges: {
    'dead-engine': {
      kind: 'moment', seconds: 15, verb: 'land', goal: 'The engine has quit. Glide her onto the beach strip', label: 'metres', target: 300, args: { leg: '0' },
      set(g, { s, m }) { const p = s.plane; p.lands = false; p.levels = true; g.sky.wind.speed = 1.5; m.way = g.rng.pick([-1, 1]); m.put(s.stops[0], -290, 45 * m.way, 42, 0, 39); p.engine.on = false; p.controls.throttle = 0; p.flaps = 1; g.cam.mount(p, [0, 2.35, 5.5], { look: [0, -12] }); g.ui.tell('A short {stick.left} or {stick.right} towards the strip, then let go', { seconds: 6 }); },
      // Once she is turned towards the strip, whoever lets go is brought into line with it
      watch: (_g, { s, m }) => { const strip = s.stops[0]; if (wrap(s.plane.heading - strip.route.at(0).heading) * -Math.sign(m.by(strip).side) > 6.5) s.plane.lands = true; return land(s, m, 0, 300); },
      autopilot(_g, { s, m }, pad) { const at = m.by(s.stops[0]); work(pad, s.plane, ontoLine(s.plane, s.stops[0].route.at(0).heading, at.side), down(s.plane, at)); },
    },
    crosswind: {
      kind: 'moment', seconds: 15, verb: 'land', goal: 'Wind from the side. Keep her over the snow and set her down', label: 'metres', target: 300, args: { leg: '3' },
      set(g, { s, m }) {
        const p = s.plane, strip = s.stops[3]; p.lands = false; strip.lit = true; m.way = g.rng.pick([-1, 1]);
        g.sky.wind.heading = (strip.route.at(0).heading + 90 * m.way + 360) % 360; g.sky.wind.speed = 6.5; m.put(strip, -210, 0, 21, 0, 34); p.controls.throttle = 0.4; p.flaps = 2; g.cam.mount(p, WHEEL, AHEAD);
        g.run(function* () { yield 1.2; g.log('gust'); g.cam.shake(0.5); g.sound.play('mic_wind', { gain: 1.6 }).stop(3); for (let k = 0; k < 1; k += 1 / 45) { g.sky.wind.speed = 6.5 + 4 * k; yield 0; } });
        g.ui.tell('Steer against it. Over the strip: {throttle-} and {stick.forward}', { seconds: 6 });
      },
      watch: (_g, { s, m }) => land(s, m, 3, 300),
      autopilot(_g, { s, m }, pad) { const at = m.by(s.stops[3]), gas = at.up > 6 ? 0.3 : 0.02; pad.set('throttle', s.plane.controls.throttle > gas ? -1 : 0); work(pad, s.plane, ontoLine(s.plane, s.stops[3].route.at(0).heading, at.side), down(s.plane, at)); },
    },
    'two-bends': {
      kind: 'moment', seconds: 15, verb: 'fly', goal: 'Low over the river. Stay with it round both bends', label: 'metres', target: 600, args: { leg: '1' },
      set(g, { s, m }) { const p = s.plane; p.lands = false; const [x, z] = RIVER[1]; p.place([x, 352, z], 139, 50); p.controls.throttle = 0.6; g.cam.mount(p, [-2.2, -0.35, 0.9], { look: [2, -9] }); m.far0 = along(x, z).along; m.far = 0; g.ui.tell('{stick.left} {stick.right} along the river', { seconds: 5 }); },
      watch(g, { s, m }) { const r = along(s.plane.position.x, s.plane.position.z); m.far = Math.max(m.far, r.along - m.far0); m.since = Math.abs(r.side) > 60 ? m.since + 1 / 60 : 0; return { score: Math.round(m.far), lost: s.plane.wrecked || s.plane.onGround || m.since > 0.7 }; },
      autopilot(_g, { s }, pad) { const p = s.plane, r = along(p.position.x, p.position.z), to = pointOf(r.along + 110); work(pad, p, turnTo(p, Math.atan2(to[0] - p.position.x, p.position.z - to[1]) / RAD), (350 - p.position.y) * 0.3); },
    },
    'off-the-ledge': {
      kind: 'moment', seconds: 15, verb: 'climb', goal: 'The ledge is short. Get her off it and over the trees', label: 'metres', target: 50, args: { leg: '3' },
      set(g, { s, m }) { const p = s.plane, strip = s.stops[2]; g.sky.time = '18:05'; g.sky.change('broken', 0); g.cam.exposure = 0; p.load = 80; m.put(strip, 110, 0, 0, 0, 22); p.controls.throttle = 0; g.sky.wind.speed = 1.5; m.stand(strip, 440, -10, 2.2, 45); g.ui.tell('Full {throttle+}, then pull {stick.back}', { seconds: 6 }); },
      watch: (_g, { s, m }) => { const at = m.by(s.stops[2]); m.far = Math.max(m.far, at.along > s.stops[2].length + 40 ? at.up : 0); return { score: Math.max(0, Math.round(m.far)), lost: s.plane.wrecked }; },
      autopilot(_g, { s }, pad) { const p = s.plane; pad.set('throttle', 1); pad.vector('stick', 0, p.speed > 27 ? 0.8 : 0); },
    },
    'find-the-fires': {
      kind: 'moment', seconds: 15, verb: 'find', goal: 'The needle is dead. Find the fires and fly at them', label: 'per cent', target: 100, args: { leg: '3' },
      set(g, { s, m }) {
        const p = s.plane, strip = s.stops[3], to = strip.position; p.lands = false; strip.lit = true; m.way = g.rng.pick([-1, 1]); m.put(strip, -900, 800, 130, 0, 42);
        m.far0 = 75; p.place([p.position.x, p.position.y, p.position.z], (Math.atan2(to.x - p.position.x, p.position.z - to.z) / RAD + m.far0 * m.way + 360) % 360, 39); p.controls.throttle = 0.5; p.fail('electrics');
        g.ui.tell(m.way > 0 ? 'They burn somewhere on your left: {stick.left}' : 'They burn somewhere on your right: {stick.right}', { seconds: 5 });
      },
      watch(g, { s, m }) { const p = s.plane, to = s.stops[3].position, off = Math.abs(wrap(Math.atan2(to.x - p.position.x, p.position.z - to.z) / RAD - p.heading)); m.since = off < 10 ? m.since + 1 / 60 : 0; m.far = Math.max(m.far, 100 * (1 - off / m.far0)); const held = m.since / 1.5; m.seen = Math.max(m.seen, held); return { score: held >= 1 ? 100 : Math.max(0, Math.min(99, Math.round(m.far * 0.75 + m.seen * 25))), lost: p.wrecked }; },
      autopilot(_g, { s }, pad) { const p = s.plane, to = s.stops[3].position; work(pad, p, turnTo(p, Math.atan2(to.x - p.position.x, p.position.z - to.z) / RAD, 48), 0); },
    },
    'iced-up': {
      kind: 'moment', seconds: 15, verb: 'survive', goal: 'She is choking on ice. Warm her carburettor and climb', label: 'metres', target: 28, args: { leg: '1' },
      set(g, { s, m }) { const p = s.plane; p.lands = false; m.put(s.stops[1], -1900, -500, 52, 0, 40); p.controls.throttle = 1; p.fail('carburettor', { seconds: 6 }); (p as any).flight.engines[0].choke = 0.55; m.far = 0; m.seen = p.position.y; g.ui.tell('Carburettor heat: {heat}. Then pull {stick.back}', { seconds: 6 }); },
      watch: (_g, { s, m }) => { m.far = Math.max(m.far, s.plane.position.y - m.seen); return { score: Math.max(0, Math.round(m.far)), lost: s.plane.wrecked || s.plane.onGround }; },
      autopilot(g, { s }, pad) { const p = s.plane; if (g.time > 0.8 && p.carbHeat === 'auto') pad.press('heat'); pad.set('throttle', 1); work(pad, p, 0, p.engine.carbIce > 0.25 ? -0.5 : 6); },
    },
    'touch-and-go': {
      kind: 'moment', seconds: 14, verb: 'jump', goal: 'Touch the snow with the wheels, then climb away again', label: 'metres', target: 20, args: { leg: '3' },
      set(g, { s, m }) { const p = s.plane, strip = s.stops[3]; p.lands = false; g.sky.time = '11:20'; g.sky.change('clear', 0); g.cam.exposure = 0; g.sky.wind.speed = 1.5; m.put(strip, 30, -3, 8, 0, 37); p.controls.throttle = 0.36; p.flaps = 1; g.cam.mount(p, WHEEL, AHEAD); m.far = 0; g.ui.tell('{stick.forward} down onto the snow, then full {throttle+} and {stick.back}', { seconds: 7 }); },
      watch: (_g, { s, m }) => { const p = s.plane; if (p.onGround) m.seen = 1; if (m.seen) m.far = Math.max(m.far, p.height); return { score: m.seen ? Math.min(20, 1 + Math.floor(m.far * 0.96)) : 0, lost: p.wrecked }; },
      autopilot(_g, { s, m }, pad) { const p = s.plane, x = clamp((ontoLine(p, s.stops[3].route.at(0).heading, m.by(s.stops[3]).side, 12) - p.bank) / 12, -1, 1); if (!m.seen) { pad.vector('stick', x, p.height > 3 ? -0.5 : -0.2); pad.set('throttle', p.height < 8 ? -1 : 0); } else { pad.set('throttle', 1); pad.vector('stick', p.onGround ? 0 : x, p.airspeed > 29 ? 0.8 : 0); } },
    },
    'mail-drop': {
      kind: 'moment', seconds: 13, verb: 'throw', goal: 'Drop the mail on the orange cross. You have one bag', label: 'points', target: 40, args: { leg: '0' },
      set(g, { s, m }) {
        // The crew's camera looks over her left wheel: at this height and this speed a bag that leaves her when the cross goes behind the wheel comes down on it.
        const p = s.plane, home = s.land.strips[0], { point, heading } = home.route.at(m.mark = 600); p.lands = false; g.sky.time = '16:45'; g.sky.change('broken', 0); g.cam.exposure = 0.35; g.sky.wind.speed = 1; m.way = g.rng.pick([-1, 1]);
        m.put(home, m.mark + 330, 5 * m.way, 14, 180, 44); p.load = 80; p.controls.throttle = 0.27; m.bags = 1; m.far = 0;
        const cloth = new THREE.MeshStandardMaterial({ color: '#d4501c', roughness: 0.95 }); for (const turn of [45, -45]) g.world.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.05, 11), cloth), { at: [point.x, point.y + 0.09, point.z], facing: heading + turn, solid: false });
        g.cam.mount(p, [-1.3, -0.24, 0.75], { look: [0, -11] }); g.ui.tell('Let go when the cross touches the wheel: {drop}', { seconds: 7 });
      },
      watch: (_g, { m }) => ({ score: Math.max(0, Math.round(m.far)), lost: m.bags === 0 && m.falling === 0 && m.far < 40 }),
      autopilot(_g, { s, m }, pad) {
        const p = s.plane, home = s.land.strips[0], at = m.by(home), h = Math.max(1, p.position.y - 0.9 - home.route.at(m.mark).point.y), t = (p.verticalSpeed + Math.sqrt(p.verticalSpeed ** 2 + 2 * 9.81 * h)) / 9.81;
        work(pad, p, ontoLine(p, home.route.at(0).heading + 180, -at.side, 25), (14 - at.up) * 0.4); if (m.bags && at.along - p.speed * t < m.mark + 2) pad.press('drop');
      },
    },
    'beside-roy': {
      kind: 'moment', seconds: 14, verb: 'stop', goal: 'Roll up to Roy and stop with the window beside him', label: 'points', target: 42, args: { leg: '2' },
      set(g, { s, m }) {
        const p = s.plane, strip = s.stops[2]; g.sky.time = '17:50'; m.mark = 250; m.put(strip, m.mark - 92, 0, 0, 0, 12.5); p.controls.throttle = 0.12; const { point, heading } = strip.route.at(m.mark + 3, -4.2), f = FOLK[2];
        const roy = g.people.add(f.id, { at: [point.x, point.z], facing: heading + 160, name: f.name, voice: f.voice }); roy.act('wave_long', { loop: true }); g.sky.wind.speed = 1.5; m.stand(strip, m.mark + 12, -8, 1.6, 0, roy); g.ui.tell('{throttle-} brakes, {throttle+} rolls on', { seconds: 6 });
      },
      watch: (_g, { s, m }) => { const p = s.plane, d = m.by(s.stops[2]).along - m.mark; if (p.speed < 0.7) m.far = Math.max(m.far, 50 - Math.abs(d)); return { score: Math.max(0, Math.round(m.far)), lost: p.wrecked || d > 30 }; },
      autopilot(_g, { s, m }, pad) { const p = s.plane, d = m.mark - m.by(s.stops[2]).along, need = p.speed ** 2 / (2 * Math.max(0.3, d)); pad.set('throttle', need > 1.3 ? -1 : p.speed < Math.min(5, d * 0.6) ? 1 : p.controls.throttle > 0.12 && need > 1 ? -1 : 0); pad.set('airbrake', need > 1.5 || d < 1.5); },
    },
    'gravel-bar': {
      kind: 'short', verb: 'land', goal: 'The engine ices up on the way. Get down on Barrier Bar', label: 'metres', target: 3000, args: { leg: '1' },
      set: (_g, all) => all.route(1, 0.24, 170, -20), watch: (_g, all) => flown(all, 3000),
    },
    'last-light': {
      kind: 'short', verb: 'land', goal: 'Snow and hardly any light. Follow the fires to Kestrel', label: 'metres', target: 3000, args: { leg: '3' },
      set: (_g, all) => all.route(1, 0.27, 170, 25), watch: (_g, all) => flown(all, 3000),
    },
    'over-the-pass': {
      kind: 'medium', verb: 'fly', goal: 'Off the gravel, over the pass, and down on the ledge', label: 'metres', target: 5000, args: { leg: '2' },
      set: (_g, all) => all.route(1), watch: (_g, all) => flown(all, 5000),
    },
    'mail-run': {
      kind: 'long', verb: 'fly', goal: 'Three bags for three strips, the last one before dark', label: 'metres', target: 12000, args: { leg: '1' },
      set: (_g, all) => all.route(3, 0.24, 170, -20), watch: (_g, all) => flown(all, 12000),
    },
  },

  // --set stranger=1: somebody who has never flown. --set leg=2: from the third leg on. --set gas=1: takes the fuel.
  autopilot(g, all, pad) {
    const s = all.s; if (s.scene || s.dead) { g.ui.answer(g.args.gas ? 'gas' : 'go'); return; }
    if (s.plane.faults.includes('carburettor') && s.plane.carbHeat === 'auto' && s.plane.engine.carbIce > 0.45) pad.press('heat');
    if (g.args.crash) { s.plane.assist = 'expert'; pad.set('throttle', 1); pad.vector('stick', 0, 1); return; }                 // to look at the end of the reel
    pad.land(s.stops[s.leg], g.args.stranger ? { like: 'beginner' } : {});
  },
});
