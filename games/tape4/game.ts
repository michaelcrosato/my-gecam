import { game, THREE } from 'gecam';
import { awhile, creature, dress, eyes, lit as lamp } from './it.ts';
import { clearing, upstairs } from './places.ts';
import { across, crosses, opening, sixth, stairs, waits, window } from './scenes.ts';
import { among, blind, left, listens, outOfTheCloset, stays, upstairsItComes } from './trials.ts';

type P2 = [number, number];

// ---------------------------------------------------------------- the place, x east, z south
const CAMP: P2 = [16, 84], FORD: P2 = [-17, 33], TWIGS: P2 = [42, -7], SHACK: P2 = [-7, -50], HOUSE: P2 = [-66, -66], CAR: P2 = [-22, -112];
/** Nell's trail, one leg for each thing to find, the last one to the road. */
const TRAIL: P2[][] = [
  [[16, 86], [15, 80]],
  [[15, 80], [11, 70], [-2, 57], [-14, 45], [-17, 35]],
  [[-17, 35], [-15, 24], [-6, 15], [10, 12], [26, 5], [38, -4]],
  [[38, -4], [36, -18], [22, -29], [8, -38], [-3, -46]],
  [[-3, -46], [-20, -49], [-34, -58], [-48, -64], [-57, -66]],
  [[-57, -66], [-52, -78], [-42, -90], [-30, -101], [-23, -108]],
];
const PATH: P2[] = TRAIL.flatMap((leg, i) => (i ? leg.slice(1) : leg));
const FOUND = ['Notebook', "Owen's recorder", 'Instant photos', "Owen's radio", 'Car keys'];
/** The same where it says "From the car keys": on the results, in the pause and at the next visit. */
const FROM = ['', "Owen's recorder", 'the photos', "Owen's radio", 'the car keys'];
const TAPE = 13 * 60;                       // seconds of tape left when Sam wakes up
/** Where the trail goes on: out of the ring of figures, and from the old house to the road. */
const GATE: P2 = [38.4, -12.2], ROADWARDS: P2 = [-51.8, -78.6];
/** Metres of the trail from the camp on, up to where he is on the way to the next thing: how he stands beside others who walk it. */
const LONG = TRAIL.map((leg) => leg.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - leg[i]![0], q[1] - leg[i]![1]), 0)), before = (found: number) => LONG.slice(0, found).reduce((a, b) => a + b, 0);
function along(found: number, p: { x: number; z: number }): number {
  const leg = TRAIL[Math.min(found, 5)]!; let near = Infinity, at = 0, sum = 0;
  for (let i = 1; i < leg.length; i++) { const [ax, az] = leg[i - 1]!, dx = leg[i]![0] - ax, dz = leg[i]![1] - az, len = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (len * len))), d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t); if (d < near) { near = d; at = sum + t * len; } sum += len; }
  return before(Math.min(found, 5)) + at;
}
/** Metres he has come nearer to something since the challenge began; `whole` once he has it, one less until then. */
const nearer = (g: any, s: any, to: any, has: boolean, whole: number): number => { const p = g.player.position, d = Math.hypot(to.x - p.x, to.z - p.z); s.off ??= d; return has ? whole : Math.min(whole - 1, Math.max(0, Math.floor(s.off - d))); };

/** Metres from which on his lamp makes it out between the trunks. The hunter knows itself seen from eighteen; but nobody can look away from what he does not see, and it must not come for him because of that. */
const PLAIN = 13;
const pick2 = (g: any, list: P2[]): P2 => (g.seed === 1 ? list[0] : g.rng.pick(list));

/** Many boxes in one mesh: the markers along the trail. */
function boxes(list: { at: [number, number, number]; size: [number, number, number]; turn: number }[], material: any) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const b of list) {
    const geo = new THREE.BoxGeometry(...b.size).toNonIndexed();
    geo.applyMatrix4(m.compose(new THREE.Vector3(...b.at), q.setFromAxisAngle(up, b.turn), new THREE.Vector3(1, 1, 1)));
    pos.push(...(geo.attributes.position!.array as any)); nor.push(...(geo.attributes.normal!.array as any)); uv.push(...(geo.attributes.uv!.array as any));
  }
  const all = new THREE.BufferGeometry();
  all.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  all.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  all.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return new THREE.Mesh(all, material);
}

/** Where each word on the map stands, from its place. */
const WORDS: [number, number, 'left' | 'right' | 'center'][] = [[17, 6, 'left'], [-17, -7, 'right'], [17, 6, 'left'], [17, 6, 'left'], [0, 27, 'center'], [10, 26, 'left']];
/** Nell's map, with what has been found crossed out. */
const map = (found: number) => (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => {
  const kx = w / 215, ky = h / 222, at = (p: P2): P2 => [w * 0.54 + p[0] * kx, h * 0.5 + (p[1] + 14) * ky];   // drawn by hand: wider than it is
  const line = (pts: P2[], dash: number[] = []) => { c.setLineDash(dash); c.beginPath(); pts.forEach((p, i) => { const [x, y] = at(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke(); c.setLineDash([]); };
  c.lineWidth = 2.4; c.lineCap = 'round';
  line(PATH, [6, 6]);
  c.lineWidth = 1.6; line([[-100, 40], [-60, 43], [-17, 31], [30, 44], [80, 34]]);
  c.lineWidth = 3; line([[-105, -115], [-60, -113], [-20, -113], [60, -115]]);
  const size = Math.max(21, Math.round(h * 0.075)), hand = c.font.replace(/^.*?px\s*/, '');
  const spots: [P2, string][] = [[CAMP, 'camp'], [FORD, 'creek'], [TWIGS, 'twigs'], [SHACK, 'shack'], [HOUSE, 'HOUSE'], [CAR, 'car']];
  spots.forEach(([p, name], i) => {
    const [x, y] = at(p), r = 6;
    c.lineWidth = 2.4; c.beginPath();
    if (i < found) { c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); } else c.rect(x - r / 2, y - r / 2, r, r);
    c.stroke();
    if (i === found) { c.beginPath(); c.arc(x, y, 14, 0.3, 6.9); c.stroke(); }
    // each word where no line runs through it: beside its place, above the creek, below the house and the road. A longer one is written smaller, so that all of it stands on the paper
    const [dx, dy, side] = WORDS[i]!, X = x + dx, from = w * 0.01, to = w * 0.99, room = side === 'left' ? to - X : side === 'right' ? X - from : 2 * Math.min(X - from, to - X);
    c.font = `${size}px ${hand}`; const wide = c.measureText(name).width; if (wide > room) c.font = `${Math.max(11, Math.floor((size * room) / wide))}px ${hand}`; c.textAlign = side; c.fillText(name, X, y + dy, room);
  });
};

/** What Nell drew on the back of a photo. */
const figure = (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => {
  c.lineCap = 'round';
  for (const [x, t] of [[0.12, 6], [0.27, 4], [0.4, 7], [0.63, 6], [0.78, 4], [0.9, 7]] as P2[]) { c.lineWidth = t; c.beginPath(); c.moveTo(w * x, 0); c.lineTo(w * (x + 0.012), h); c.stroke(); }
  const x = w * 0.52, y = h * 0.16;
  c.lineWidth = 2.5; c.beginPath(); c.ellipse(x, y, 7, 11, 0, 0, 7); c.fill();
  for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x - 6 + i * 3, y + 12); c.lineTo(x - 5 + i * 2.5, h * 0.55); c.stroke(); }
  c.beginPath(); c.moveTo(x - 7, y + 16); c.lineTo(x - 17, h * 0.45); c.lineTo(x - 15, h * 0.72); c.moveTo(x + 7, y + 16); c.lineTo(x + 18, h * 0.45); c.lineTo(x + 17, h * 0.74);
  c.moveTo(x - 4, h * 0.55); c.lineTo(x - 8, h * 0.98); c.moveTo(x + 4, h * 0.55); c.lineTo(x + 7, h * 0.98); c.stroke();
};

export default game({
  title: 'TAPE 4',
  subtitle: 'Hi8, found beside Route 9, Elk Hollow, Maryland',
  camera: 'hi8',
  date: '1994-10-22 23:41',
  weather: 'hazy',
  controls: 'walk', together: 'split-screen co-op 2',       // a friend with a camcorder of her own: one tape each, five things between them
  assets: ['man_hoodie', 'woman_brown_jacket', 'camcorder'],             // whom one of them sees in the picture of the other, and what each of them holds
  seed: 'each run',
  style: 'tape',
  help: [
    'Find the five things Nell and Owen left behind. Follow the reflectors on the trail.',
    'It hears you run, and it comes to your light. When it is close: {light} lamp off, a few steps aside, hold {crouch}, let it pass.',
    'Never keep it in the picture. When the wood falls silent, it is near.',
  ],
  words: {
    brief: 'A found-footage horror game: quiet, dry and frightening, without a single joke. October 1994, a wood in Maryland. The player is Sam, a young man with a camcorder who looks for his friends Nell (a woman) and Owen (a man). Sam only whispers to himself, in short, unfinished sentences. If two play, Kim, a young woman, is with him and has a camcorder of her own. '
      + 'Nell and Owen are never met: Nell has left handwritten notes, in a hurry, and Owen has whispered advice onto a tape. "It" is a tall creature that has no name and is never explained; it hears running and comes to light. '
      + "Nell's sentence \"Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.\" is a recording that lures Sam: it comes over the radio and from a tape in exactly the same words, and he notices that it is the same. The messages to the player are plain orders.",
    names: ['Sam', 'Kim', 'Nell', 'Owen', 'Elk Hollow', 'Maryland'],
    notes: { Tape: 'Not a person: the voice comes from a tape that plays by itself', Radio: 'Not a person: the voice comes from a radio that lies on the ground', 'Car radio': 'Not a person: the radio in the dashboard of the car starts by itself', twigs: 'on a map: a clearing full of figures made of twigs', shack: 'on a map: a hut of boards', 'pictures of it': 'under a score: how many pictures of the tape show the creature', metres: 'under a score: how far he has got', 'blows the door has held': 'under a score: how often it has pounded at the shut door and did not get in', 'Kim? Kim!': 'Sam calls her name, afraid: it has caught her', 'Sam? Sam!': 'Kim calls his name, afraid: it has caught him' },
  },
  actions: { nightShot: { type: 'button', pad: null, keys: null, label: 'Night shot' } },    // Hi8 had none before 1998
  choices: { it: ['What follows you', { shy: 'Shy', real: 'As it is', hungry: 'Hungry' }, 'real', { hint: 'How long it waits before it comes, and how fast it is then' }] },
  tune: {
    patience: [1, 0.2, 2, 'Its patience', 0.05], speed: [1, 0.6, 1.4, 'Its speed', 0.02], rest: [1, 0.2, 3, 'Peace after a visit', 0.05], light: [2, 1, 5, 'What a lit lamp costs', 0.1], stare: [2.2, 0.6, 8, 'Seconds to look at it', 0.1],
    lamp: [6.3, 1, 20, 'Minutes of lamp light', 0.1], tape: [13, 4, 30, 'Minutes of tape', 1], dark: [45, 15, 80, 'Moonlight, lamp off', 1], mist: [16, 2, 40, 'Mist, lamp off', 1], posts: [9, 5, 20, 'Metres between markers', 1],
  },

  about: {
    source: 'An original story in the manner of The Blair Witch Project (1999)', genre: 'Horror', perspective: 'Through the lens of a Hi8 camcorder, held in the hand',
    plan: 'Five things on one trail. Something hears you, comes to your light and must not be looked at: lamp off, step aside, keep low, let it pass. It is seen rarely, and never well',
    art: 'A wood in Maryland, October 1994, by the lamp of a camcorder and by the moon; traced light, and a tape with all its faults', animation: 'Recorded movement, and a hunter that finds its own way from tree to tree',
    audio: 'No music. The wood as the camera hears it, and three voices made on the computer it was built on', online: 'Rounds, ghosts and challenges with friends on 52in1',
    testing: 'An autopilot that plays it to the end and wins every challenge in four worlds, players who do nothing or hold one button, and nine of the twelve challenges by hand with real keys', research: 'One still of the film, for looking at only',
    environment: 'Linux, Chrome, RTX 4070 SUPER', model: 'Anthropic, Claude Opus 5.6', effort: 'max',
    feedback: {
      testing: ['The autopilot won, and the creature had been in the picture for one second of four and a half minutes. Somebody has to ask what was seen, not only who won.'],
      engine: ['Moonlight that comes up slowly once the lamp is out does more for fear than any darkness: one sees it go past.', 'A figure that is dark from the knees up, with eyes that throw the lamp back, needs no face.'],
      prompt: ['"Sound before sight, and the player must always make out enough to act" decided more scenes than any other sentence.'],
    },
  },
  // ---------------------------------------------------------------- with friends on 52in1, and on its title screen
  hub: {
    about: "Your friends' tents are empty, and all you have is a camcorder with a lamp. Follow the orange reflectors through the wood, find five things, and do not look at what follows you.",
    tagline: 'A camcorder, a wood at night, and something that follows', source: 'The Blair Witch Project', series: 'Blair Witch', minutes: 8,
    genre: 'Horror', tags: ['story', 'exploration', 'stealth'], color: '#8a5a2b', goal: 'Find the five things, then get to the road alive', howto: 'WASD or left stick to walk; F or Up for the lamp; hold C or Circle to keep low',
    controls: 'WASD or left stick to walk; C or Circle to keep low; F or D-pad up for the lamp; E or Square to use; Tab or touchpad for the map', covers: ['the figures in the clearing', 'on the road'],
  },
  clips: {
    'beside the fire': { seconds: 12, from: { found: 0, tape: TAPE, battery: 0.9 } },
    'the figures in the clearing': { seconds: 15, from: { found: 2, tape: 480, battery: 0.8 }, args: { at: 'twigs' } },
    'it goes past': { seconds: 14.5, challenge: 'it-comes' },
    'a light upstairs': { seconds: 11.5, from: { found: 4, tape: 290, battery: 0.8 }, args: { at: 'house' } },
    'the door': { seconds: 10, from: { found: 5, tape: 170, battery: 0.6 }, args: { at: 'door' }, skip: 12.5 },
    'on the road': { seconds: 11.5, args: { stage: '5', at: 'car' }, skip: 8.5 },
  },

  *build(g) {
    Object.assign(own, { read: '', dark: [], step: [], lamp: [], closer: [], candles: 0, sky: 0, wide: 0, leds: [] }); const from: { found: number; tape: number; battery: number; /** Where he stood when he left in the middle of the wood (`resume`), and whether the spare battery still lay there. */ at?: [number, number]; facing?: number; cell?: boolean } | null = g.from ? g.from : g.args.stage ? { found: +g.args.stage, tape: 400, battery: 0.8 } : (g.demo ? { found: 2, tape: 520, battery: 0.72 } : null);
    const found = from?.found ?? 0, whole = g.tune.tape! * 60, apart = g.tune.posts!;

    // ---- the wood
    const woods = g.place.forest({
      size: 250, seed: 'elk hollow', kind: 'autumn', density: 1, hills: 0.45, mist: 0.35, paths: [PATH],
      stream: [[-140, 30], [-60, 43], [-17, 31], [30, 44], [140, 30]],
      clearings: [{ at: CAMP, radius: 8 }, { at: TWIGS, radius: 8 }, { at: SHACK, radius: 8 }, { at: [-57, -66], radius: 8 }],
    });
    yield;
    const road = g.place.countryRoad({ along: [[-150, -119], [-60, -114], [-20, -114], [60, -117], [150, -122]], land: false });
    yield;
    g.sky.moonlight = 23; if (from) g.sky.time = hour(whole - from.tape);        // whoever goes on finds the clock where it was
    const house = g.place.cabin({ at: HOUSE, facing: 90, seed: 'corry', state: 'abandoned', lights: 'off' });
    yield;

    // ---- the camp
    g.props.add('camping_tent', { at: [19.5, 87], facing: 250 });
    g.props.add('camping_tent_torn', { at: [11.5, 86], facing: 120 });
    g.props.add('camping_tent', { at: [20.5, 80.5], facing: 290 });
    g.props.add('campfire_burning', { at: [15.4, 82.6] }); g.fx.stream('fire', [15.4, 82.6], { size: 0.5, rate: 0.7 });
    g.props.add('log_seat', { at: [13.4, 81.6], facing: 60 });
    g.props.add('folding_chair_camp', { at: [17.3, 81.2], facing: 310 });
    g.props.add('cooler_box', { at: [18.2, 83.6], facing: 200 });
    g.props.add('boots_muddy', { at: [12.6, 84], facing: 160 });
    g.props.add('sleeping_bag', { at: [17.9, 86.3], facing: 250 });
    g.props.add('camera_tripod', { at: [13, 79.6] });
    g.props.add('mug_tin_red', { at: [14.6, 81.4] });
    // ---- the twig clearing
    const twigs = clearing(g, woods, TWIGS);
    // ---- the shack and the truck
    g.props.add('shack_wood_damaged', { at: [-10.5, -59], facing: 20 });
    g.player.usable([-13.7, woods.height(-15, -58.8) + 1.9, -58.9], { label: 'Open the door', reach: 1.5, use(who) { g.sound.play('door_handle', { at: [-13.4, -58.9] }); who.ui.tell('It is nailed shut'); } });
    g.props.add('crate_wood', { at: [-3.4, -53.4], facing: 15 });
    const drum = g.props.add('oil_drum_rusty', { at: [-6.2, -51.4] }), drumTop = new THREE.Box3().setFromObject(drum).max.y;
    g.props.add('truck_wrecked', { at: [27.5, -32.5], facing: 215 });
    g.props.add('tyre_old', { at: [25, -30.2] });
    // ---- the way into the house, and the road
    for (const [x, z] of [[-55, -62.6], [-55.4, -69.6], [-59.4, -61.5]] as P2[]) g.props.add('twig_figure', { at: [x, z], facing: 90 });
    const carAt = road.route.nearest(CAR), spot = road.route.at(carAt.distance, 1.7);
    const car = g.vehicles.add('wagon_us', { at: spot.point, facing: spot.heading, color: '#6a4a34', parked: true, dirt: 0.6 });
    car.indicator = 'both';

    // ---- reflectors
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b4a36, roughness: 0.9 }), tape = new THREE.MeshStandardMaterial({ color: 0x743000, roughness: 0.15 });
    tape.userData.surface = { retro: 0.1 }; // a good one burns out white in the lamp, and it is the colour that shows the way: dark tape that is just brighter than white is most orange
    const posts: any[] = [], bands: any[] = [];
    let gap = 0, side = 1;
    for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1]!, [bx, bz] = PATH[i]!, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let d = apart - gap; d < len; d += apart) {
        const x = ax + dx * d - dz * 1.25 * side, z = az + dz * d + dx * 1.25 * side, y = woods.height(x, z), turn = Math.atan2(dx, dz);
        side = -side;
        posts.push({ at: [x, y + 0.42, z], size: [0.035, 0.95, 0.03], turn }); bands.push({ at: [x, y + 0.8, z], size: [0.1, 0.19, 0.05], turn });
      }
      gap = (gap + len) % apart;
    }
    g.world.add(boxes(posts, wood), { solid: false }); g.world.add(boxes(bands, tape), { solid: false });

    // ---- the player
    const room = upstairs(g, house), way = house.door('landing', 'child').position;        // it opens the door upstairs, and clears the way to it
    const starts: [P2 | any, number | any][] = [[[15.3, 78.3], 180], [[15.6, 79], 330], [[-16.6, 32], 5], [[37, -5], 356], [[-3, -46], 280], [room.exit, [way.x, way.z]]];
    const places: Record<string, [any, any]> = { twigs: [[33.2, 0.2], 50], photos: [[36.6, -2.6], 62], house: [[-41.5, -61.2], 251], door: [house.spots.child_corner, [way.x, way.z]], keys: [house.spots.child_corner, house.windows.find((q: any) => q.name === 'window12')!.at], car: [[-26, -107], 40], radio: [[-4.9, -47.6], 341] };
    const [at, facing] = from?.at ? [from.at, from.facing ?? 0] : places[g.args.at!] ?? starts[g.demo && !g.from && !g.args.stage ? 2 : Math.min(found, 5)]!;
    g.player.walk({ at, facing, stamina: 13, jump: false, ...(g.players.length > 1 ? { as: ['man_hoodie', 'woman_brown_jacket'] } : {}) });
    for (const p of g.players) p.torch = { on: true, battery: from ? (from.at ? from.battery : Math.max(from.battery, 0.5)) : 0.9, drain: 1 / (g.tune.lamp! * 60), at: 'camera' };
    g.cam.held('hand'); g.cam.stamp('camcorder');
    if (g.players.length > 1) for (const { person } of g.players as any[]) { person.hold('camcorder'); person.act('film', { loop: true }); }        // each of them has one before the face, and that is where the light comes from

    // ---- the five things
    /** The red light of a machine that runs: on top of it, where it is seen from every side, or at a height `y` of its own, and it blinks (`show`). With `glow` the leaves round it turn red as well, and one finds it from eight metres. */
    const led = (parent: any, x: number, z: number, glow = false, y?: number) => {
      const top = y ?? new THREE.Box3().setFromObject(parent).max.y - parent.getWorldPosition(new THREE.Vector3()).y, m = new THREE.Mesh(new THREE.SphereGeometry(glow ? 0.014 : 0.008, 10, 8), new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0000, emissiveIntensity: glow ? LED : LED / 12 })); m.position.set(x, top / (parent.scale?.y || 1), z); parent.add(m);
      const l = glow ? g.light.lamp({ kind: 'bulb', lm: 110, color: '#ff0600', radius: 0.014, at: [x, m.position.y + 0.09, z], bare: true }) : null; if (l) parent.add(l); own.leds.push({ m, l, full: m.material.emissiveIntensity });
    };
    // Owen's recorder lies on a log by the water: among the leaves nobody would see its light
    const bank = pick2(g, [[-15.4, 28.6], [-17.4, 27.6], [-13.6, 26.6]]), bankTop = new THREE.Box3().setFromObject(g.props.add('log_seat', { at: bank, facing: 20 })).max.y;
    // the recorder that has called him up here stands on a stool under the window across from the door, and the keys lie beside it: on the floor they lay behind the open leaf, and he took them without having seen either
    const stool = house.windows.find((q: any) => q.name === 'window12')!.at, seat = [stool.x - 0.1, new THREE.Box3().setFromObject(g.props.add('stool_wood', { at: [stool.x - 0.1, house.spots.child!.y, stool.z - 0.15], facing: 176 })).max.y, stool.z - 0.15] as [number, number, number];
    const things: any[] = [
      g.props.add('notebook_diary', { at: [14.3, 80.7], facing: 30 }),
      g.props.add('cassette_recorder', { at: [bank[0], bankTop, bank[1]], facing: 200 }),
      g.props.add('polaroid_photo', { at: [42.7, -5.9], facing: 300 }),
      g.props.add('radio', { at: [-6.2, drumTop, -51.4], facing: 20 }),
      g.props.add('key_ring', { at: [seat[0] - 0.11, seat[1], seat[2] + 0.08], facing: 20 }),
    ];
    led(things[1], 0.04, 0.05, true); led(things[3], 0, 0.03, true, 0.2); // on the radio's body: its antenna is the highest thing of it. Black on a black drum nobody finds it by its voice alone
    const extra = [[42.2, -5.6, 80], [43.1, -6.3, 200], [42.5, -6.4, 140]].map(([x, z, f]) => g.props.add('polaroid_photo', { at: [x!, z!], facing: f! }));
    const pack = g.props.add('backpack', { at: [-5, -50.6], facing: 200 });
    const player2 = g.props.add('cassette_recorder', { at: [seat[0] + 0.06, seat[1], seat[2]], facing: 170 }); led(player2, 0.04, 0.05);
    // a camera battery, on the ground beside the truck. It stands on its end, and its label throws the lamp back: also a lamp that is dying finds it among the leaves
    const white = new THREE.MeshStandardMaterial({ color: 0xe6dfc4, roughness: 0.3 }); white.userData.surface = { retro: 0.35 };
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.1), new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.5 }));
    const label = new THREE.Mesh(new THREE.BoxGeometry(0.164, 0.13, 0.104), white), band = new THREE.Mesh(new THREE.BoxGeometry(0.166, 0.03, 0.106), tape); label.position.y = 0.03; band.position.y = -0.05; cell.add(label, band);
    g.world.add(cell, { at: pick2(g, [[25.6, -34], [24.9, -33.2], [26.4, -35]]), facing: 40, solid: false });

    // it is there from the beginning, and nobody sees it: what the card has to know of it is made with everything else, and nothing stutters when it steps out from behind a tree
    const it = creature(g, [-90, 90]); it.object.visible = false;

    const s = {
      found, things, woods, house, car, twigs, room, atHouse: false, player2, road, hunt: null as any, it: it as any,
      tape: from ? (from.at ? from.tape : Math.max(from.tape, [0, 0, 480, 390, 290, 170][found]!)) : whole, used: 0, stare: 0, over: false, scene: false, taught: false, warned: false, stuck: 0, hinted: 0, clued: -1, past: 0,
      cell: cell as any, loops: [] as any[], wp: 0, leg: -1, hide: 0, aside: 0, side: 1, free: false, praised: false, charged: 0, at: 0, far: 0, inCar: false, spot: null as any,
      /** What each of two has for himself: how long it has been in his picture, what he was told, how his bot gets on; whose turn it is to read; until when it leaves the other one alone; how many it has in its hands. */
      one: g.players.map(() => ({ stare: 0, warned: false, taught: false, praised: false, hide: 0, aside: 0, side: 1 })), paper: null as null | { n: number; what: 'notebook' | 'photos' }, peace: 0, taking: 0,
      /** What it is about, for the autopilots: on the copy of a friend there is no hunter to be asked. */
      about: { state: 'away', metres: 999 },
      /** Until then no lamp comes on; how dark it is for somebody's eyes when it begins, and what mist there is by the lamp; what anybody would stop for and look at; when it lost him, how near it has come since, and how long it stays away; the wood holds its breath; candles that are out. */
      black: 0, dark: 0, air: g.sky.haze, gaze: null as null | { x: number; y: number; z: number; until: number; zoom: boolean }, lost: 0, near: 99, visits: 0, twice: 0, rest: 20, hush: false, candles: found > 2 ? twigs.flames.length : 0,
      /** Of the challenges: when it has heard him, pictures in a row that have it in them, and the most there were, that it is too late, that nothing is to be taken here, and how many blows the door has held. */
      noticed: 0, frames: 0, best: 0, late: false, only: false, held: 0,
    };
    s.used = whole - s.tape;
    for (let i = 0; i < found; i++) g.world.remove(things[i]);
    if (found >= 3) extra.forEach((e) => g.world.remove(e)); if (from?.cell === false) { g.world.remove(cell); s.cell = null; }
    room.light(0);

    g.ui.gauge('light', () => (g.player.torch.battery > 0 ? g.player.torch.battery : 0), { bar: true, warn: (v) => v < 0.2 });
    g.ui.gauge('tape', () => `${Math.floor(s.tape / 60)}:${String(Math.floor(s.tape % 60)).padStart(2, '0')}`, { warn: () => s.tape < 90 });
    g.sound.ambience('forest_night');

    // ---- what each of them does
    const take = (i: number, label: string, then: () => void) => g.player.usable(things[i], {
      label, reach: 2.3, when: () => s.found === i && !s.over && !s.only && !s.noticed && (i < 4 || house.roomAt(g.player.position) === 'child'), use() {
        g.world.remove(things[i]); s.found = i + 1; s.stuck = 0; s.hinted = 0; g.log('found', FOUND[i]); for (const p of g.players) if (p !== g.player) p.ui.tell(FOUND[i]!, { title: 'Found' });
        g.input.rumble({ strong: 0.3, weak: 0.5, seconds: 0.12 });
        for (const l of s.loops) l.stop(0.2); s.loops = [];
        then();
        if (i > 0) g.checkpoint(FROM[i]!, { found: s.found, tape: Math.round(s.tape), battery: g.player.torch.battery });
      },
    });
    take(0, 'Take the notebook', () => { g.sound.play('paper'); g.run(afterNotebook(g, s)); });
    take(1, 'Take the recorder', () => { g.sound.play('tape_handling'); g.run(afterRecorder(g, s)); });
    take(2, 'Take the photos', () => { extra.forEach((e) => g.world.remove(e)); g.sound.play('paper'); g.run(afterPhotos(g, s)); });
    take(3, 'Take the radio', () => { g.world.remove(pack); g.sound.play('radio_tune'); g.run(afterRadio(g, s)); });
    take(4, 'Take the car keys', () => { g.sound.play('keys_jingle'); g.run(afterKeys(g, s)); });
    g.player.usable(cell, { label: 'Take the battery', reach: 2.3, use() {
      g.world.remove(cell); s.cell = null; g.player.torch.battery = Math.min(1, g.player.torch.battery + 0.55); g.sound.play('gun_handling', { gain: 0.5 }); g.sound.play('camcorder_beep');
      g.ui.tell('Fresh battery for the lamp'); g.input.rumble({ strong: 0.2, weak: 0.4, seconds: 0.1 }); g.log('battery');
    } });
    // at any of its doors: whoever comes running stands anywhere beside it, and has no time to look for the right spot
    car.object.updateWorldMatrix(true, true); for (const x of [-0.9, 0.9]) for (const z of [-0.55, 0.6]) g.player.usable(car.object.localToWorld(new THREE.Vector3(x, 1, z)), { label: 'Get in', reach: 2.6, when: () => !s.over, use(who) { if (s.found < 5) { g.sound.play('door_handle', { at: car }); who.ui.tell('It is locked'); } else if (up(g).some((p) => p.position.distanceTo(car.position) > 7)) who.ui.tell(who.n === 1 ? 'Not without Kim' : 'Not without Sam'); else g.run(drive(g, s)); } });

    // ---- how it begins
    if (found === 0 && !from?.at) g.run(wake(g, s)); else { calls(g, s); goal(g, GOALS[found]!); if (found >= 2 && !/twigs|photos/.test(g.args.at ?? '')) g.after(g.demo ? 5 : 14, () => { if (!s.hunt) hunts(g, s); }); if (found === 5) { if (g.args.at === 'door') { s.atHouse = true; room.light(1); g.run(afterKeys(g, s)); } else g.run(outside(g, s)); } if (g.args.at === 'car') s.free = true; }
    g.run(noises(g, s));
    return s;
  },

  /** Whoever puts the page away in the wood stands there again, with what he has found, his light and his tape. In a scene, in the house, on the run and while it is near it is not the moment: then the one before stands, or the last thing that was found. */
  resume(g, s) {
    const p = up(g)[0]; if (!p || s.scene || s.over || s.only || s.found === 5 || s.hunt?.state === 'hunts' || s.about.metres < 30 || indoors(g, s) || (!s.found && g.time < 12)) return null; const near = (x: number) => Math.round(x * 10) / 10;
    return { found: s.found, tape: Math.round(s.tape), battery: p.torch.battery, at: [near(p.position.x), near(p.position.z)], facing: Math.round(p.heading), cell: !!s.cell };
  },

  /** What is before his own eyes, in his ears and in his own hands. Online this runs on everybody's own machine, and so do the dark and the mist: each has his own. */
  show(g, s, dt) {
    const p = g.player, n = p.n, two = g.players.length > 1, red = g.time % 1.2 < 0.7; night(g, s, dt); if (p.torch.on) shine(g, s, dt);
    for (const { m, l, full } of own.leds) { m.material.emissiveIntensity = red ? full : 0; if (l) l.on = red; }
    for (const q of g.people.all as any) if (q.id === 'creature_tall') { dress(q); eyes(q, Math.min(...g.players.map((w) => w.cam.position.distanceTo(q.position)))); } while (own.candles < s.candles) s.twigs.out(own.candles++);
    if (p.out) return;
    if (g.input.consume('notes') && s.found > 0 && !s.scene) g.ui.note(`${NOTES[s.found]}`, { title: 'The map', draw: map(s.found) });
    if (s.paper?.n === n && p.here && own.read !== s.paper.what) { own.read = s.paper.what; if (own.read === 'notebook') notebook(g); else photos(g); }
    // somebody stands in the window, as large as a finger nail. A phone has no rocker for the zoom: there the camera brings it closer by itself, once he has it in the picture
    const w = s.gaze?.zoom && g.time < s.gaze.until ? s.gaze : null, was = own.closer[n] ?? 0;
    if (p.here && w && !was) { own.closer[n] = 1; if (g.input.device !== 'touch') g.ui.tell('{zoom+} looks closer', { seconds: 5 }); }
    if (p.here && g.input.device === 'touch') { if (w && was === 1 && g.cam.inFrame(new THREE.Vector3(w.x, w.y, w.z))) { own.closer[n] = 2; g.cam.zoom(4.5); } else if (!w && was === 2) { own.closer[n] = 3; g.cam.zoom(1); } }
    const bar = g.input.dualsense; if (!s.it || (!two && !s.hunt) || s.over) { if (bar.on) bar.light(null); return; }
    const d = two ? (s.it.object.visible ? s.it.position.distanceTo(p.position) : 99) : s.hunt.distance as number, lit = p.torch.on && p.torch.battery > 0;
    const want = Math.max(d < 9 ? (1 - d / 9) * (lit ? 0.8 : 0.4) : 0, mine(g, s).stare * 0.75);        // in the dark he is to see it go past
    if (want > 0.05) g.cam.glitch(want);
    const dread = d < 22 ? 1 - d / 22 : 0;
    if (dread > 0) p.fear = Math.max(p.fear, dread * 0.8);
    if (d < 11 && s.it.speed > 0.4) { own.step[n] = (own.step[n] ?? 0) + s.it.speed * dt; if (own.step[n]! > 0.95) { own.step[n] = 0; g.input.rumble({ strong: 0.35 * (1 - d / 11), weak: 0, seconds: 0.07 }); } }     // its steps, through the ground
    const beat = g.time % 0.9 < 0.09 || (g.time % 0.9 > 0.24 && g.time % 0.9 < 0.32);
    g.input.hum('dread', beat ? dread * 0.5 : 0, beat ? dread * 0.35 : 0);
    if (bar.on) { if (lit) bar.light(null); else bar.light(beat ? dread * 0.6 : 0, 0, 0); }          // with his lamp the light bar in his hands goes out as well, and beats only when it is near
    if (g.cam.lampObject) g.cam.lampObject.flicker = d < 11 ? 0.55 * (1 - d / 11) : 0;
  },

  update(g, s, dt) {
    const all = up(g), two = g.players.length > 1, near = (q: { x: number; z: number }) => Math.min(...all.map((p) => Math.hypot(p.position.x - q.x, p.position.z - q.z)));
    s.tape = Math.max(0, s.tape - dt); s.used += dt;            // the camera runs on, whatever becomes of him
    if (g.time < s.black) for (const p of all) p.torch.on = false;
    if (s.over) { for (const p of g.players) p.input.hum('dread', 0, 0); return; }
    // one of them was caught and the other one has left, or both are out of it: nobody is left to carry a tape on
    if (two && !all.length && !s.taking) { s.over = true; g.log('nobody left'); g.run(nobody(g, s)); return; }
    s.stuck += dt;
    for (const p of all) s.far = Math.max(s.far, along(s.found, p.position)); g.standing(Math.round(s.far), 'metres of the trail');
    if (s.tape <= 0) { s.over = true; g.log('tape out'); g.run(tapeOut(g, s)); return; }
    for (const p of all) { const me = mine(g, s, p); if (p.torch.battery < 0.2 && !me.warned) { me.warned = true; p.ui.tell('The lamp is dying. {light} saves it'); } }
    // lost: the way is on the map. Whoever is there already hears what to look for (there are no reflectors in the house, and with the keys he has to run), and so does whoever has walked past it: the trail leads on, and without that thing nothing more would ever happen
    const next = s.found < 5 ? near(s.things[s.found].position) : 0, past = next > 22 && (!s.found || all.some((p) => along(s.found + 1, p.position) - before(s.found + 1) > 24));
    if (past && g.time > s.past && s.hunt?.state !== 'hunts') { s.past = g.time + 30; clue(g, s); }
    if (s.stuck > 80 + s.hinted * 60) { s.hinted++; if (next < 22 || !s.found || indoors(g, s)) clue(g, s); else g.ui.tell('Follow the orange reflectors. {notes} shows the map'); }

    // it does not follow to the house: it is there already
    if (s.found === 4 && !s.atHouse) { const left = near(s.room.window); if (left < 16 || (left < 27 && !/hunts|searches/.test(s.hunt?.state ?? ''))) { s.atHouse = true; s.hunt?.leave(600); g.run(window(g, s)); } }
    if (s.found === 4 && !s.room.level && indoors(g, s)) s.room.light(1);

    const h = s.hunt; s.about.state = h?.state ?? 'away'; s.about.metres = h ? Math.min(999, Math.round(h.distance * 10) / 10) : 999;
    // on every leg it comes for him once, however quick he is: walking on with the lamp lit is no way through
    const [x, z] = [CAMP, FORD, TWIGS, SHACK, HOUSE, CAR][s.found]!, left = near({ x, z });
    if (h && s.charged < s.found && s.found >= 2 && s.found <= 4 && !s.atHouse) {
      if (h.state === 'hunts') s.charged = s.found;
      else if (left < s.at && h.distance > 12) { s.charged = s.found; g.log('comes for you'); h.charge(); }
    }
    // it has lost him, and goes past; when it has gone far enough on it gives up. The first time it turns away before it is quite there: then he learns, later he has to know
    if (h && s.lost) {
      if (h.state !== 'searches') s.lost = 0;
      else { s.near = Math.min(s.near, h.distance); if (g.time - s.lost > [8, 9.5, 11][s.found - 2]! || ((!s.visits || g.choices.it === 'shy') && h.distance < 4.6) || (g.time - s.lost > 3 && h.distance > s.near + 4)) { s.lost = 0; s.visits++; g.log('goes', +s.near.toFixed(1)); h.leave(s.rest); if (g.choices.it === 'hungry' && s.twice < s.found) { s.twice = s.found; s.charged = s.found - 1; s.at = Math.max(10, left * 0.62); } } }        // hungry it comes a second time
    }
    // while it is about, nothing else in the wood makes a sound
    const hush = !!h && h.state !== 'away' && h.distance < 32; if (hush !== s.hush) { s.hush = hush; g.sound.ambience('forest_night', { seconds: hush ? 2.5 : 7, gain: hush ? 0.25 : 1 }); }
    if (h && s.it) for (const p of all) {
      const me = mine(g, s, p), d = two ? s.it.position.distanceTo(p.position) : h.distance as number, chest = s.it.position.clone(); chest.y += 1.5;
      const f = h.seen && d < PLAIN ? p.cam.inFrame(chest, { seen: true }) : null; if (f && !me.taught && h.state !== 'hunts') { me.taught = true; p.ui.tell('Do not look at it. Look away'); }
      me.stare = THREE.MathUtils.clamp(me.stare + (f && f.x > 0.25 && f.x < 0.75 && h.state !== 'hunts' && g.time >= s.peace ? dt / (g.tune.stare! + d * 0.06) : -dt / 3), 0, 1);
      if (me.stare >= 1) { me.stare = 0; g.log('stared too long'); h.charge(); }
    }
  },

  autopilot(g, s, pad) {
    if (s.over || s.scene || g.cam.dropped) return;
    if (g.player !== up(g)[0]) return beside(g, s, pad);        // Kim keeps close to Sam, and does what he does; alone she goes on by herself
    const h = s.about, final = s.found === 5;
    if (s.leg !== s.found) {                                  // a new leg: from the point of it that is nearest
      const way = TRAIL[s.found] ?? [], p = g.player.position, far = (q: P2) => Math.hypot(q[0] - p.x, q[1] - p.z);
      s.leg = s.found; s.wp = way.reduce((best, q, i) => (far(q) < far(way[best]!) ? i : best), 0);
    }
    if (!final && !g.args.naive) {                        // it hears steps: aside is only worth it if he is still again before it comes
      if (h.state === 'hunts') { if (g.time > s.hide) { s.side = freer(g, s); s.aside = g.time + g.rng.range(0.9, 1.5); } s.hide = g.time + 6; }
      else if (g.time < s.hide && g.time < s.aside + 22 && (h.metres < 12 || h.state === 'searches')) s.hide = Math.max(s.hide, g.time + 1.5);
    }
    const hide = g.time < s.hide && !final;
    if (g.player.torch.on === hide && g.player.torch.battery > 0 && g.time > s.black) pad.press('light');
    if (hide) { if (g.time < s.aside) sideways(g, s, pad); else { pad.set('crouch', true); if (s.it && h.metres < 30) pad.lookAt([s.it.position.x, s.it.position.y + 1.4, s.it.position.z]); } return; }      // in the dark one may look
    if (s.gaze && g.time < s.gaze.until) { pad.lookAt([s.gaze.x, s.gaze.y, s.gaze.z]); if (s.gaze.zoom) { own.wide = g.time + 2.3; if (g.cam.fov > 9) pad.set('zoom', 1); } return; }        // he stops, and brings it closer
    if (g.time < own.wide) { pad.set('zoom', -1); return; }
    if (s.stare > 0.35) { pad.look(0.8, -0.2); pad.vector('move', 0, 1); return; }
    const leg = TRAIL[s.found] ?? [], run = final || (g.demo && g.time % 26 > 15 && g.time % 26 < 21);
    if (s.cell && s.found === 3 && s.wp === 3) { if (pad.walkTo(s.cell, { near: 1.4 }) && pad.lookAt(s.cell)) pad.press('interact'); return; }
    if (final && !s.free && s.house.roomAt(g.player.position)) { const q = s.house.door('landing', 'child').position; pad.lookAt([q.x, q.y + 1.3, q.z]); return; }
    if (final && s.house.roomAt(g.player.position)) { pad.walkTo(s.house.spots.clearing, { run: true, near: 1.5 }); return; }
    if (s.wp < leg.length) { if (pad.walkTo(leg[s.wp]!, { near: 2, run })) s.wp++; return; }
    const next = final ? s.car : s.things[s.found];
    if (pad.walkTo(next, { near: final ? 2.4 : 1.4, run }) && pad.lookAt(next)) pad.press('interact');
  },
  // ---------------------------------------------------------------- stretches of it with a goal of their own
  challenges: {
    recorder: {
      kind: 'moment', seconds: 15, verb: 'find', goal: "Find Owen's recorder: listen, and look for its red light", label: 'metres', target: 11, args: { stage: '1' },
      set(g, s) { g.player.warp([-13.2, 40.5], 75); s.wp = 9; }, watch: (g, s) => nearer(g, s, s.things[1].position, s.found > 1, 11),
      autopilot(g, s, pad) { if (pad.walkTo(s.things[1], { near: 1.4 }) && pad.lookAt(s.things[1])) pad.press('interact'); },
    },
    'it-comes': {
      kind: 'moment', seconds: 15, verb: 'hide', goal: 'It is coming. Lamp off, step aside, keep low', lasts: true, args: { stage: '3' },
      set(g, s) { g.player.warp([15.4, -33.4], 303); hunts(g, s); s.charged = s.found; s.visits = 1; g.ui.tell('{light} lamp off, step aside, hold {crouch}', { seconds: 6 }); g.after(3, () => s.hunt.charge()); g.run(stays(g, s)); }, watch: (_g, s) => ({ score: 0, lost: s.over }),
      autopilot(g, s, pad) { if (g.player.torch.on) { if (g.time > 1) pad.press('light'); } else if (s.hunt.state === 'hunts' && g.time > s.hide) { s.side = freer(g, s); s.aside = g.time + 1.2; s.hide = g.time + 5; } else if (g.time < s.aside) sideways(g, s, pad); else { pad.set('crouch', true); if (s.it && s.hunt.distance < 30) pad.lookAt([s.it.position.x, s.it.position.y + 1.4, s.it.position.z]); } },
    },
    battery: {
      kind: 'moment', seconds: 13, verb: 'find', goal: 'The lamp is dying. Find the battery beside the truck', label: 'metres', target: 10, args: { stage: '3' },
      set(g, s) { g.player.warp([35.2, -29.5], 60); g.player.torch.battery = 0.036; s.charged = s.found; s.warned = true; s.spot = s.cell.position.clone(); }, watch: (g, s) => nearer(g, s, s.spot, !s.cell, 10),
      autopilot(_g, s, pad) { if (s.cell && pad.walkTo(s.cell, { near: 1.4 }) && pad.lookAt(s.cell)) pad.press('interact'); },
    },
    keys: {
      kind: 'moment', seconds: 15, verb: 'collect', goal: 'The car keys are upstairs. Take them before the lamp dies', label: 'keys', target: 1, args: { stage: '4' },
      set(g, s) { g.player.warp(s.house.spots.entry, 250); g.player.torch.battery = 0.042; s.atHouse = s.warned = true; s.room.light(1); }, watch: (_g, s) => (s.found > 4 ? 1 : 0),
      autopilot(_g, s, pad) { if (pad.walkTo(s.things[4], { near: 1.4 }) && pad.lookAt(s.things[4])) pad.press('interact'); },
    },
    car: {
      kind: 'moment', seconds: 15, verb: 'escape', goal: 'Run for the car and get in. Do not look back', label: 'metres', target: 30, args: { stage: '5' },
      set(g, s) { g.player.warp([-44.5, -87], 40); s.free = true; }, watch: (g, s) => (s.inCar ? 30 : { score: nearer(g, s, s.car.position, false, 30), lost: s.over }),
    },
    'at-the-fire': {
      kind: 'moment', seconds: 15, verb: 'sneak', goal: 'It stands at your fire. Take the notebook behind its back', label: 'metres', target: 7, args: { stage: '0' },
      set(g, s) { g.player.warp([12.4, 73.6], 162); blind(g, s); g.ui.tell('Hold {crouch}. One loud step and it turns round', { seconds: 5 }); g.run(listens(g, s, [16.8, 83.2], [19.4, 88])); },
      watch: (g, s) => ({ score: nearer(g, s, s.spot ??= s.things[0].position.clone(), s.found > 0, 7), lost: !!s.noticed && g.time - s.noticed > 1.5 }),
      autopilot(_g, s, pad) { pad.set('crouch', true); if (pad.walkTo(s.things[0], { near: 1.7 }) && pad.lookAt(s.things[0])) pad.press('interact'); },
    },
    'one-too-many': {
      kind: 'moment', seconds: 10, verb: 'find', goal: 'One of them is not made of twigs. Get it on tape', label: 'pictures of it', target: 30, args: { stage: '2' },
      set(g, s) { s.charged = 9; among(g, s); }, watch: (_g, s) => Math.min(30, Math.floor(s.best)),
      autopilot(g, s, pad) { if (g.time > 0.8) pad.lookAt([s.it.position.x, s.it.position.y + 1.4, s.it.position.z]); },
    },
    'the-door': {
      kind: 'moment', seconds: 9, verb: 'block', goal: 'It is on the stairs. Shut the door', label: 'blows the door has held', target: 3, args: { stage: '4' },
      set(g, s) {
        const d = s.house.door('landing', 'child'); s.only = s.atHouse = true; s.room.light(1); g.player.warp(s.house.spots.child, 75); d.open(0.1); g.after(0.3, () => g.run(upstairsItComes(g, s, d)));
        for (const what of [[d.position.x, d.position.y + 1.2, d.position.z] as [number, number, number], d.object]) g.player.usable(what, { label: 'Close the door', reach: 2.3, when: () => d.isOpen && !d.moving, use: () => void d.close() });       // whether he looks out of the door or at the back of its leaf: he means the door
      },
      watch: (_g, s) => ({ score: s.held, lost: s.late }),      // won when it has pounded at it three times, and it has held
      autopilot(g, s, pad) { const d = s.house.door('landing', 'child'), q = d.position; if (g.time > 0.6 && pad.walkTo([q.x, q.y, q.z], { near: 1.6 }) && pad.lookAt([q.x, q.y + 1.2, q.z]) && d.isOpen && !d.moving) pad.press('interact'); },
    },
    'get-out': {
      kind: 'moment', seconds: 12, verb: 'escape', goal: 'It is in the room with you. Get out of the house', label: 'metres', target: 14, args: { stage: '5' },
      set(g, s) { const d = s.house.door('landing', 'child').position; s.free = true; s.atHouse = true; s.room.light(0.7, 0.3); g.player.warp(s.room.exit, [d.x, d.z]); g.run(outOfTheCloset(g, s)); },
      watch: (g, s) => { const out = s.house.spots.clearing, way = left(g, s, out); return { score: Math.max(0, Math.min(way < 3 ? 14 : 13, Math.floor(14 - way + 2))), lost: s.over }; },
      autopilot(_g, s, pad) { pad.walkTo(s.house.spots.clearing, { run: true, near: 1 }); },
    },
    shack: {
      kind: 'short', verb: 'sneak', goal: "Get Owen's radio from the shack without being caught", label: 'metres', target: 60, args: { stage: '3' },
      watch: (g, s) => (s.found > 3 ? 60 : { score: Math.min(59, Math.floor(s.far - before(3))), lost: s.over }),
    },
    'way-out': {
      kind: 'medium', verb: 'escape', goal: 'Get the keys from the old house and reach the car', label: 'metres', target: 110, args: { stage: '4' },
      watch: (_g, s) => (s.inCar ? 110 : { score: Math.min(109, Math.floor(s.far - before(4))), lost: s.over }),
    },
    'whole-tape': {
      kind: 'long', verb: 'survive', goal: 'Follow the trail towards the road, as far as you get', label: 'metres of the trail', target: 190, most: true,
      watch: (_g, s) => ({ score: Math.floor(s.far), lost: s.over }),
    },
  },
});

const GOALS = ["Nell's notebook is by the fire. Take it", "Follow the reflectors to the creek. Find Owen", 'Follow the trail. Find Nell', 'Go on to the shack', 'Get to the old house. Nell is upstairs', 'Run for the road. The car is there'];
/** The bot gets out of its way as somebody would who hears from where it comes: across that line, to the side with more room. */
const line = (g: any, s: any): number => { const p = g.player.position, q = s.it?.position ?? p; return s.it && Math.hypot(p.x - q.x, p.z - q.z) < 60 ? Math.atan2(p.x - q.x, -(p.z - q.z)) : THREE.MathUtils.degToRad(g.player.heading); };
const freer = (g: any, s: any): number => { const a = line(g, s), from = g.player.position.clone().setY(g.player.position.y + 0.6), room = (k: number) => g.world.ray(from, new THREE.Vector3(Math.cos(a) * k, 0, Math.sin(a) * k), 5, { people: false })?.distance ?? 5; return room(1) > room(-1) + 0.3 ? 1 : room(-1) > room(1) + 0.3 ? -1 : g.rng.chance(0.5) ? 1 : -1; };
const sideways = (g: any, s: any, pad: any, side = s.side): void => { const to = line(g, s) + (side * Math.PI) / 2 - THREE.MathUtils.degToRad(g.player.heading); pad.vector('move', Math.sin(to), Math.cos(to)); };
/** What to look for: for whoever stands there and does not see it, and for whoever has gone past it. */
const CLUES = ["Nell's notebook is by the fire. Take it", 'Look for a small red light at the creek', 'Something lies between the figures. Take it', 'A radio calls near the shack. Find it', 'Get to the old house. Nell is upstairs', 'Run for the road. The car is there'];
/** A goal that has not changed is not shown a second time: then it is said. */
const clue = (g: any, s: any): void => { const text = CLUES[s.found]!; if (s.clued < s.found && text !== GOALS[s.found]) { s.clued = s.found; goal(g, text); } else for (const p of up(g)) p.ui.tell(text, { seconds: 6 }); };
const NOTES = ['', 'Orange reflectors all the way.', 'It hears you run. It comes to the light.', "Don't look at it.", 'House. Upstairs.', 'Out. Road. Car.'];

const notebook = (g: any) => g.ui.note("Owen hears it every night. He took his recorder down to the creek. I'm going after him.\nTrail is marked. Orange.", { title: 'Sam -', by: 'Nell', draw: map(1) });
const photos = (g: any) => g.ui.note("It's in every picture I took. It only came closer when I looked.\nDON'T LOOK AT IT.", { by: 'Nell', draw: figure });
/** What only this device knows: the sheet whoever sits here has read last, how far each picture has got used to the dark and what that has made of the sky, its steps, how much each lamp gives, whether he was told how to look closer, the candles that are out; until when the autopilot has to go back to the whole picture; and the red lights that blink. */
const own = { read: '', dark: [] as number[], step: [] as number[], lamp: [] as number[], closer: [] as number[], candles: 0, sky: 0, wide: 0, leds: [] as { m: any; l: any; full: number }[] };
/** How bright the red light of Owen's recorder is, in candela a square metre. A tape makes a pale dot of a weaker one, and nobody would find it in the light of his own lamp. */
const LED = 40000;
/**
 * Without the lamp the picture comes up slowly, as far as the machine can: the mist between the trunks lights up under the moon, and what goes past stands black before it. Two at one device have one night,
 * half as dark for both when one lamp burns; whoever is out sees through the lens of the other one.
 */
function night(g: any, s: any, dt: number): void {
  const n = g.player.n, p = g.player.out ? up(g)[0] ?? g.player : g.player, lit = p.torch.on && p.torch.battery > 0; own.dark[n] = THREE.MathUtils.clamp((own.dark[n] ?? s.dark) + (lit ? -dt * 9 : g.time < s.black ? 0 : dt / 2.5), 0, 1);        // back at once: in the lamp the mist would be a white veil
  const here = g.players.filter((q: any) => q.here), k = here.reduce((sum: number, q: any) => sum + (own.dark[q.n] ?? s.dark), 0) / (here.length || 1); if (k === own.sky) return;
  own.sky = k; lamp(1 - k); g.sky.moonlight = 23 + (g.tune.dark - 23) * k; g.sky.haze = s.air + (g.tune.mist / 1000 - s.air) * k;
}

/**
 * A lamp beside the lens burns a white hole into a wall that is near, and when he turns away from it everything is black until the machine has got used to it: in a house as narrow as this one he would see
 * nothing half of the time. So the nearer the thing is that it shines at, the wider is the beam and the less it gives: a wall at arm's length is as light as one across the room.
 */
const ahead = new THREE.Vector3(), aside = new THREE.Vector3(), beam = new THREE.Vector3();
function shine(g: any, s: any, dt: number): void {
  const n = g.player.n, from = g.cam.position; ahead.set(0, 0, -1).applyQuaternion(g.cam.quaternion); aside.set(1, 0, 0).applyQuaternion(g.cam.quaternion); const far = (d: number) => Math.max(0, Math.min(1, (d - 0.5) / 1.9)); let want = 0;
  for (const [k, much] of [[0, 0.6], [-0.3, 0.2], [0.3, 0.2]] as P2[]) want += much * far(g.world.ray(from, beam.copy(ahead).addScaledVector(aside, k).normalize(), 3, { people: false })?.distance ?? 3);       // what he looks at counts most: a wall beside him must not take the light from the way ahead
  if (s.it?.object.visible) { beam.copy(s.it.position).setY(from.y).sub(from); const d = beam.length(); if (beam.dot(ahead) > d * 0.8) want = Math.min(want, far(d)); }
  const was = own.lamp[n] ?? want, k = (own.lamp[n] = was + (want - was) * Math.min(1, dt * 9)), l = g.cam.lampObject; l.angle = 50 + 75 * (1 - k); l.soft = 0.85 + 0.15 * (1 - k); l.lm = 300 * (0.1 + 0.9 * k);
}

/** Whoever is still in it: alone it is Sam, whatever becomes of him. Whoever has left is not. */
const up = (g: any): any[] => (g.players.length > 1 ? g.players.filter((p: any) => p.alive && !p.out) : [...g.players]);
/** What each of two has for himself; alone it is all his. */
const mine = (g: any, s: any, p = g.player): any => (g.players.length > 1 ? s.one[p.n - 1] : s);
/** What to do next is for both, whoever has found the last thing. */
const goal = (g: any, text: string): void => { for (const p of g.players) p.ui.goal(text); };
/** One of those who are still in it, for what happens near somebody. */
const one = (g: any): any => (g.players.length > 1 ? g.rng.pick(up(g)) ?? g.player : g.player);
/** Metres from there to whoever is nearest. */
const close = (g: any, at: THREE.Vector3): number => Math.min(...up(g).map((p) => p.position.distanceTo(at)));
const indoors = (g: any, s: any): boolean => up(g).some((p) => s.house.roomAt(p.position));

/** Alone Sam speaks close to his own microphone; of two each speaks from where he stands, and only as long as he is there. For that he holds his breath: panting he would drown himself out. */
const says = (g: any, n: number, text: string) => {
  const two = g.players.length > 1, who = g.players[n]; if (two && !up(g).includes(who)) return { done: true }; who.fear = Math.min(who.fear, 0.25);
  return g.sound.speak(text, { voice: n ? 'woman' : 'man_young', name: n ? 'Kim' : 'Sam', must: true, ...(two ? { at: who } : {}), ...(text.startsWith('[whisper]') ? { gain: 2 } : {}) }); // whispered right beside the microphone: over leaves and steps one has to understand it
};
const sam = (g: any, text: string) => says(g, 0, text), kim = (g: any, text: string) => (g.players.length > 1 ? says(g, 1, text) : { done: true });
const behind = (g: any, metres: number, spread = 70, who = g.player): P2 => {
  const a = THREE.MathUtils.degToRad(who.heading + 180 + g.rng.range(-spread, spread)), p = who.position;
  return [p.x + Math.sin(a) * metres, p.z - Math.cos(a) * metres];
};

/** Kim's bot: a few steps behind Sam, on her own side of the trail, lamp off and down when he is. */
function beside(g: any, s: any, pad: any): void {
  const him = g.players[0], me = s.one[g.player.n - 1], hunted = s.about.state === 'hunts', h = THREE.MathUtils.degToRad(him.heading), at: P2 = [him.position.x + Math.cos(h) * 1.6 - Math.sin(h) * 1.4, him.position.z + Math.sin(h) * 1.6 + Math.cos(h) * 1.4];
  if (hunted) { if (g.time > me.hide) { me.side = freer(g, s); me.aside = g.time + 1.2; } me.hide = g.time + 6; } else if (g.time < me.hide && g.time < me.aside + 22 && (s.about.metres < 12 || s.about.state === 'searches')) me.hide = Math.max(me.hide, g.time + 1.5);
  const hide = g.time < me.hide && s.found < 5; if (g.player.torch.on === hide && g.player.torch.battery > 0 && g.time > s.black) pad.press('light');
  if (hide) { if (g.time < me.aside) sideways(g, s, pad, me.side); else pad.set('crouch', true); return; }
  if (s.gaze && g.time < s.gaze.until) return void pad.lookAt([s.gaze.x, s.gaze.y, s.gaze.z]);
  if (me.stare > 0.35) { pad.look(-0.8, -0.2); pad.vector('move', 0, 1); return; } const far = Math.hypot(at[0] - g.player.position.x, at[1] - g.player.position.z); if (s.found === 5 && g.player.position.distanceTo(s.car.position) < 9) return void pad.walkTo(s.car, { near: 3 }); pad.walkTo(at, { near: 1, run: far > 5 });
}

function* wake(g: any, s: any): any {
  if (!g.round && !g.challenge) {             // with friends nobody lies about first
    s.scene = true; for (const p of g.players) p.frozen = true; yield* opening(g, [15.45, 78.1], 176);
    g.sound.play('tape_handling'); g.cam.held('hand'); for (const p of g.players) p.frozen = false; s.scene = false;
  }
  if (g.challenge === 'at-the-fire') return;
  if (g.challenge) yield 6;                   // first what this challenge is about, then what comes first
  goal(g, GOALS[0]!);
  yield sam(g, '[whisper] Nell? Owen, are you out there?');
  yield 1.2;
  yield sam(g, '[whisper] Their tents are empty.');
  if (g.players.length > 1) { yield 0.8; yield kim(g, "[whisper] Their boots are still here, Sam."); }
}

/** What can be heard of the next thing, so that ears find it as well as eyes. */
function calls(g: any, s: any) {
  const n = s.found;
  if (n === 1) {
    s.loops.push(g.sound.play('radio_static', { at: s.things[1], loop: true, gain: 0.25 }));
    g.run(function* () {
      const lines = ['[whisper] It was right there. By the water.', '[whisper] Nell, turn the light off.', '[whisper] Did you hear that?'];
      for (let i = 0; s.found === 1 && !s.over; i++) { yield 2.5; if (s.found !== 1 || close(g, s.things[1].position) > 17) continue; yield g.sound.speak(lines[i % 3]!, { voice: 'man', at: s.things[1], radio: 'phone', name: 'Tape', gain: 2 }); yield 4; }
    });
  }
  if (n === 2) { s.loops.push(g.sound.play('creak_rope', { at: [42, -7], loop: true }), g.sound.play('wind_chimes', { at: [43.6, -8], loop: true, gain: 0.8 })); }
  if (n === 3) {
    s.loops.push(g.sound.play('radio_static', { at: s.things[3], loop: true, gain: 0.6 }));
    g.run(function* () { while (s.found === 3 && !s.over) { yield 9; if (s.found !== 3 || close(g, s.things[3].position) > 34) continue; yield g.sound.speak('Sam? Sam, are you there?', { voice: 'woman_young', at: s.things[3], radio: true, name: 'Radio' }); if (s.found === 3 && s.clued < 3 && close(g, s.things[3].position) < 20) clue(g, s); } });
  }
  if (n === 4) g.run(function* () {
    while (s.found === 4 && !s.over) { yield 7; if (s.found === 4 && close(g, s.player2.position) < 24) yield g.sound.speak("Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.", { voice: 'woman_young', at: s.player2, radio: 'phone', name: 'Nell' }); }
  });
}

/** It comes. Harder with everything that is found. */
function hunts(g: any, s: any) {
  if (s.over || s.found < 2 || s.found > 4) return;
  const [calm, quick] = ({ shy: [1.6, 0.93], real: [1, 1], hungry: [0.55, 1.06] } as Record<string, [number, number]>)[g.choices.it] ?? [1, 1], q = [{ patience: 0.65, rest: 26, speed: 4.3 }, { patience: 0.48, rest: 21, speed: 4.5 }, { patience: 0.36, rest: 18, speed: 4.6 }][s.found - 2]!;
  const o = { patience: Math.min(1, q.patience * calm * g.tune.patience), rest: q.rest * calm * g.tune.rest, speed: q.speed * quick * g.tune.speed, light: g.tune.light, misses: g.choices.it === 'hungry' ? 0.9 : 1 };        // lamp out, aside, low: whoever does that is safe, or nobody would learn it
  s.at = g.rng.range(...([[25, 30], [22, 38], [30, 42]] as P2[])[s.found - 2]!);      // metres before the next place
  s.rest = o.rest; s.lost = 0; s.hunt = s.it.stalk(g.players.length > 1 ? g.players : g.player, { ...o, enters: false, near: 5 });      // of two it wants whoever strays, or carries a light
  const h = s.hunt;
  h.on('comes', () => { g.log('it is about'); g.sound.play(g.rng.pick(['branch_snap', 'twig_snap', 'crawl_brush']), { at: behind(g, 16), gain: 1.2 }); });
  h.on('seen', () => g.log('seen', Math.round(h.distance)));
  h.on('near', () => { g.log('near'); awhile(g, 'creature_breath', { at: s.it }, 4); });
  h.on('hunt', () => { g.log('hunts'); s.hide = 0; g.input.rumble({ strong: 0.9, weak: 0.6, seconds: 0.5 }); g.player.fear = 1; g.ui.tell(g.player.torch.on ? '{light} lamp off, step aside, hold {crouch}' : 'Step aside, hold {crouch}, wait', { seconds: 5 }); });
  // it goes past now, close by, and whoever keeps still sees it go; then he has some peace (update)
  h.on('lost', () => { const me = mine(g, s); g.log('lost you'); s.lost = g.time; s.near = 99; if (!me.praised) { me.praised = true; g.ui.tell('It has lost you. Keep still, let it pass', { seconds: 5 }); } });
  h.on('caught', () => taken(g, s));
}
/** It has somebody. Alone that is the end of the tape; the other one of two goes on, and it is back for him soon. */
function taken(g: any, s: any) {
  if (s.over) return; const who = g.player, h = s.hunt, left = up(g).filter((p) => p !== who), other = left[0]; g.log('caught'); if (!other) { s.over = true; g.run(caught(g, s)); return; }
  s.taking++; g.run(function* () { yield* seized(g, s); s.taking--; g.out(who, 'caught'); if (h === s.hunt && !s.over) { h.leave(22); s.peace = g.time + 10; } });
  g.as(other, () => g.run(function* () { yield 1.4; other.fear = 1; other.ui.tell(who.n === 1 ? 'It has Sam. Go on without him' : 'It has Kim. Go on without her', { seconds: 5 }); yield other.n === 1 ? sam(g, 'Kim? Kim!') : kim(g, 'Sam? Sam!'); }));
}

function* afterNotebook(g: any, s: any): any {
  yield* sheet(g, s, 'notebook');
  goal(g, GOALS[1]!); for (const p of g.players) p.ui.tell('{notes} shows the map again'); calls(g, s);
  yield 6; yield sam(g, '[whisper] Orange. Okay. Follow the orange.');
  yield () => up(g).some((p) => p.position.z < 62) || s.found > 1;
  // three knocks on a trunk, far to the left; the first thing that is wrong
  for (let i = 0; i < 3; i++) { g.sound.play('axe_wood', { at: [-34, 46], gain: 0.8 }); yield 0.9; }
  yield 1.5; g.player.fear = 0.5; yield sam(g, '[whisper] Owen? Is that you?');
  if (s.found > 1) return;
  yield* crosses(g, s, TRAIL[1]!);
}

/** Alone the world waits until it is read. With somebody else in it, it does not: whoever has found the sheet reads it, and the other one keeps watch. */
function* sheet(g: any, s: any, what: 'notebook' | 'photos'): any { if (g.players.length > 1) { goal(g, ''); s.paper = { n: g.player.n, what }; yield 5; } else yield what === 'notebook' ? notebook(g) : photos(g); }

function* afterRecorder(g: any, s: any): any {
  s.scene = false; goal(g, GOALS[2]!); calls(g, s);
  g.sound.play('tape_play'); yield 0.6;
  const owen = (text: string) => g.sound.speak(text, { voice: 'man', radio: 'phone', name: 'Owen, on tape', must: true });
  yield owen("[whisper] It hears you when you run. So don't run.");
  yield 0.5;
  yield owen('[whisper] And it comes to the light. I put mine out and I kept low, and it walked right past me.');
  yield 0.8; awhile(g, 'creature_breath', { gain: 0.6 }, 1.7); yield 1.6;
  g.sound.play('tape_eject'); g.player.fear = 0.6;
  yield 1.5; for (const p of g.players) p.ui.tell('It comes to the light: {light} lamp off, hold {crouch} to keep low', { seconds: 7 });
  g.run(echo(g, s));
  yield 9; hunts(g, s);
}

/** Half way to the clearing the recorder in his pocket starts by itself. What it plays is what he said at the camp. */
function* echo(g: any, s: any): any {
  yield () => up(g).some((p) => p.position.x > 1 && p.position.z < 24) || s.found > 2 || s.over; if (s.found > 2 || s.over || s.hunt?.state === 'hunts') return;
  g.sound.play('tape_play'); yield 0.9; g.player.fear = Math.max(g.player.fear, 0.6);
  yield g.sound.speak('[whisper] Nell? Owen, are you out there?', { voice: 'man_young', radio: 'phone', name: "Owen's recorder", must: true });
  yield 0.5; g.sound.play('tape_eject', { gain: 0.45 }); yield 2.2; if (!s.over && s.hunt?.state !== 'hunts') yield sam(g, "[whisper] That's me.");
}

function* afterPhotos(g: any, s: any): any {
  s.hunt?.leave(60);        // for as long as another one stands in the ring
  yield* sheet(g, s, 'photos');
  goal(g, GOALS[3]!); calls(g, s); yield* sixth(g, s, GATE, sam); if (s.over || s.found > 3) return;
  awhile(g, 'whisper_many', { at: [44, -12], gain: 0.7 }, 5); hunts(g, s);
  yield 2.5; for (const l of ['twig_snap', 'branch_snap']) { g.sound.play(l, { at: behind(g, 14) }); yield 0.8; }
  yield sam(g, "[whisper] Don't look. Don't look. Just walk.");
}

function* afterRadio(g: any, s: any): any {
  g.player.torch.battery = Math.min(1, g.player.torch.battery + 0.4); goal(g, GOALS[4]!); hunts(g, s);
  const nell = () => g.sound.speak("Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.", { voice: 'woman_young', radio: true, name: 'Nell, on the radio', must: true });
  yield 0.8; yield nell(); yield 1;
  yield sam(g, 'Nell? Nell, where are you?'); yield 1.6;
  yield nell(); yield 1.2;
  yield sam(g, "[whisper] That's the same. That's exactly the same."); g.player.fear = 0.7;
  g.ui.tell("There was a battery in Owen's pack", { seconds: 4 });
  calls(g, s);
}

function* afterKeys(g: any, s: any): any {
  s.hunt?.leave(500);
  goal(g, '');
  yield 0.8; g.sound.play('tape_eject', { at: s.player2 }); yield 1;
  yield sam(g, "[whisper] It's a tape. It's just a tape."); yield 0.8;
  // it comes in below and up the stairs; whoever is downstairs by then, or out, does not have to wait for it
  const above = () => up(g).some((p) => s.house.roomAt(p.position) && p.position.y - s.house.spots.entry.y > 1.4);
  if (above()) yield* stairs(g, s, above); else { s.room.light(0); g.sound.play('door_slam', { at: s.house.spots.kitchen, gain: 1.2 }); g.cam.shake(0.4); }
  yield 0.8; g.run(outside(g, s));
}

/** So many metres from him, where nobody's lens finds it, outside of the house and with a way to him: behind his back if possible. */
function unseen(g: any, s: any, metres: number): THREE.Vector3 {
  const him = up(g)[0], p = him.position, on = (turn: number, far: number) => { const a = THREE.MathUtils.degToRad(him.heading + 180 + turn); return g.world.point([p.x + Math.sin(a) * far, p.z - Math.cos(a) * far]) as THREE.Vector3; };
  for (const far of [metres, metres + 5, metres - 4]) for (const turn of [0, 25, -25, 50, -50, 75, -75, 100, -100]) {
    const q = on(turn, far), high = q.clone().setY(q.y + 1.6), way = g.world.path(q, p) as THREE.Vector3[], end = way.at(-1);
    if (end && Math.hypot(end.x - p.x, end.z - p.z) < 1.5 && !s.house.roomAt(q) && up(g).every((w) => !w.cam.maySee(high, { seen: true }))) return q;
  }
  return on(0, metres);
}

/** The last run: from the house to the road. */
function* outside(g: any, s: any): any {
  s.free = true;
  goal(g, GOALS[5]!);
  g.run(function* () { yield 1.5; yield sam(g, '[whisper] Go. Go. Go.'); }); g.run(waits(g, s, ROADWARDS));
  yield () => up(g).some((p) => !s.house.roomAt(p.position) && p.position.distanceTo(s.house.spots.entry) > 9);
  g.sound.play('creature_scream', { at: s.house.spots.child, gain: 1.3 }); g.log('the last run');
  for (const p of up(g)) { p.cam.shake(0.6); p.fear = 1; p.input.rumble({ strong: 1, weak: 1, seconds: 0.7 }); p.ui.tell('Hold {run} and do not look back', { seconds: 4 }); }
  yield 1.5; if (s.over) return;
  // whoever has gone on from the car keys has never been followed: it still stands where it was made, at the other end of the wood. Out of his sight it comes nearer, round the house
  if (close(g, s.it.position) > 30) { const at = unseen(g, s, 17); s.it.position.set(at.x, at.y, at.z); }
  s.it.object.visible = true; // and nobody but the first encounter has shown it yet
  s.hunt = s.it.stalk(g.players.length > 1 ? g.players : g.player, { patience: 0, rest: 6, speed: 3.3, light: 1, near: 6 });
  s.hunt.on('caught', () => taken(g, s));
  s.hunt.charge();
}

function* drive(g: any, s: any): any {
  s.over = s.inCar = true; g.log('in the car'); goal(g, ''); for (const p of g.players) p.ui.tell(''); s.hunt?.leave(500);
  const all = up(g); g.sound.play('car_door', { at: s.car }); for (const p of all) { p.frozen = true; p.torch.on = false; }
  yield 0.4;
  // two sit in it, or one, and then whoever has only watched sees it from there as well; nobody is left standing on the road
  const far = s.road.route.at(s.road.route.nearest(s.car.position).distance - 45, 14).point; s.car.indicator = 'off';
  for (const p of g.players) p.cam.cut(() => { p.cam.mount(s.car, p === all[1] ? 'rear' : 'passenger'); if (g.players.length > 1) p.warp([far.x + p.n, far.z], 0); });
  yield 0.8; g.sound.play('car_door_in'); yield 0.7; g.sound.play('keys_jingle'); yield 0.8;
  g.sound.play('car_start_fail'); yield 2.2;
  yield sam(g, 'Come on. Come on!');
  const here = s.road.route.nearest(s.car.position).distance; g.run(across(g, (ahead, right) => s.road.route.at(here + ahead, 1.7 + right).point)); yield 2.7;
  g.sound.play('impact_metal', { at: s.car, gain: 1.2 }); for (const p of g.players) { p.cam.shake(0.8); p.input.rumble({ strong: 1, weak: 0.5, seconds: 0.3 }); } yield 0.8;
  g.sound.play('car_start_fail'); yield 1.7;
  g.sound.play('car_start'); yield 1.1;
  // the headlamps come on, and it is there
  const p = s.road.route.nearest(s.car.position).distance, ahead = s.road.route.at(p + 13, 1.2);
  const it = creature(g, ahead.point, s.car.position);
  yield 0.6; s.car.parked = false; s.car.lights = 'high'; g.sound.play('creature_growl', { at: it }); yield 1.1;
  for (const p of g.players) p.cam.glitch(1, 0.35); yield 0.2; it.remove(); yield 0.6;
  s.car.driver = g.vehicles.follow(s.road.route, { kmh: 70 });
  // he is out; and then the car radio finds a station
  yield 4.6; g.sound.play('radio_tune'); yield 1.5;
  g.sound.speak("Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.", { voice: 'woman_young', radio: true, name: 'Car radio', must: true });
  yield 2.5; for (const p of g.players) p.cam.glitch(0.9, 1.2); yield 0.9;
  g.end({ won: true, title: all.length < g.players.length ? 'ONE OF YOU MADE IT OUT' : 'YOU MADE IT OUT', lines: ['5 of 5 things found', `${clock(s.used)} of tape used`, 'Nell and Owen were never found'] });
}

function* seized(g: any, s: any): any {
  g.ui.tell(''); g.ui.goal('');
  // the lamp comes on once more, and there it is
  const p = g.player.position, to = s.it.position;
  g.player.warp([p.x, p.y, p.z], (THREE.MathUtils.radToDeg(Math.atan2(to.x - p.x, -(to.z - p.z))) + 360) % 360);
  g.player.frozen = true; if (g.player.torch.battery < 0.05) g.player.torch.battery = 0.05; g.player.torch.on = true;
  g.sound.play('creature_scream', { at: s.it }); g.cam.shake(1.2); g.cam.glitch(0.5, 0.5);
  g.input.rumble({ strong: 1, weak: 1, seconds: 0.8 });
  yield 0.55; g.cam.glitch(1, 0.4); g.sound.play('gasp'); const push = [g.rng.range(-1, 1), 1, g.rng.range(-1, 1)]; if (g.players.length > 1) g.player.hurt(1e3, to); else g.cam.drop({ push }); g.sound.play('body_fall'); // one of two is seen to fall
  yield 2.4; if (g.cam.lampObject) g.cam.lampObject.flicker = 1;
  awhile(g, 'creature_breath', { at: s.it }, 2.4); yield 1.8; g.cam.glitch(1, 1.2); yield 0.8;
}
function* caught(g: any, s: any): any { yield* seized(g, s); ends(g, s); }
function* nobody(g: any, s: any): any { for (const p of g.players) if (!p.gone) p.cam.glitch(1, 0.9); yield 0.9; ends(g, s); }
const ends = (g: any, s: any): void => g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 5 things found`, `${clock(s.used)} of tape used`] });

function* tapeOut(g: any, s: any): any {
  for (const p of up(g)) { p.frozen = true; p.cam.glitch(1, 1.4); } g.sound.play('camcorder_beep'); yield 1; g.sound.play('tape_eject'); yield 0.6;
  g.end({ won: false, title: 'END OF TAPE', lines: [`${s.found} of 5 things found`, 'The tape ran out before you did'] });
}

/** The wood is never quite still. */
function* noises(g: any, s: any): any {
  yield 25;
  while (!s.over) {
    yield g.rng.range(16, 32) - Math.min(8, s.found * 2);
    if (s.over || s.scene || s.hush || indoors(g, s) || (s.hunt && s.hunt.state === 'hunts')) continue;
    const who = one(g), far = behind(g, g.rng.range(28, 45), 150, who), near = behind(g, g.rng.range(11, 18), 70, who);
    const what = g.rng.int(0, s.found < 2 ? 3 : 7);
    if (what === 0) g.sound.play('twig_snap', { at: near });
    else if (what === 1) g.sound.play('bird_owl', { at: far });
    else if (what === 2) g.sound.play('branch_snap', { at: far, gain: 1.3 });
    else if (what === 3) g.sound.play('fox_scream', { at: behind(g, 60, 180, who) });
    else if (what === 4) { for (let i = 0; i < 4; i++) { g.sound.play('step_leaves', { at: near }); yield 0.55; } who.fear = 0.5; }
    else if (what === 5) for (let i = 0; i < 3; i++) { g.sound.play('axe_wood', { at: far, gain: 0.7 }); yield 0.9; }
    else if (what === 6) g.sound.play('laugh_child', { at: far, gain: 0.8 });
    else awhile(g, 'whisper_many', { at: near, gain: 0.5 }, 4);
  }
}

/** What the clock of the camcorder says when so many seconds of tape are used: Sam woke at 23:41. */
const hour = (used: number): string => { const m = 23 * 60 + 41 + Math.floor(used / 60), two = (n: number) => String(n).padStart(2, '0'); return m < 1440 ? `23:${two(m - 1380)}` : `1994-10-23 00:${two(m - 1440)}`; };
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
