import { game, THREE } from 'gecam';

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
const TAPE = 13 * 60;                       // seconds of tape left when Sam wakes up
/** Metres of the trail from the camp on, up to where he is on the way to the next thing: how he stands beside others who walk it. */
const LONG = TRAIL.map((leg) => leg.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - leg[i]![0], q[1] - leg[i]![1]), 0)), before = (found: number) => LONG.slice(0, found).reduce((a, b) => a + b, 0);
function along(found: number, p: { x: number; z: number }): number {
  const leg = TRAIL[Math.min(found, 5)]!; let near = Infinity, at = 0, sum = 0;
  for (let i = 1; i < leg.length; i++) { const [ax, az] = leg[i - 1]!, dx = leg[i]![0] - ax, dz = leg[i]![1] - az, len = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (len * len))), d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t); if (d < near) { near = d; at = sum + t * len; } sum += len; }
  return before(Math.min(found, 5)) + at;
}
/** Metres he has come nearer to something since the challenge began; `whole` once he has it, one less until then. */
const nearer = (g: any, s: any, to: any, has: boolean, whole: number): number => { const p = g.player.position, d = Math.hypot(to.x - p.x, to.z - p.z); s.off ??= d; return has ? whole : Math.min(whole - 1, Math.max(0, Math.floor(s.off - d))); };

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

/** Nell's map, with what has been found crossed out. */
const map = (found: number) => (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => {
  const kx = w / 215, ky = h / 222, at = (p: P2): P2 => [w * 0.54 + p[0] * kx, h * 0.5 + (p[1] + 14) * ky];   // drawn by hand: wider than it is
  const line = (pts: P2[], dash: number[] = []) => { c.setLineDash(dash); c.beginPath(); pts.forEach((p, i) => { const [x, y] = at(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke(); c.setLineDash([]); };
  c.lineWidth = 2.4; c.lineCap = 'round';
  line(PATH, [6, 6]);
  c.lineWidth = 1.6; line([[-100, 40], [-60, 43], [-17, 31], [30, 44], [80, 34]]);
  c.lineWidth = 3; line([[-105, -115], [-60, -113], [-20, -113], [60, -115]]);
  c.font = `${Math.max(21, Math.round(h * 0.075))}px ${c.font.replace(/^.*?px\s*/, '')}`;
  const spots: [P2, string][] = [[CAMP, 'camp'], [FORD, 'creek'], [TWIGS, 'twigs'], [SHACK, 'shack'], [HOUSE, 'HOUSE'], [CAR, 'car']];
  spots.forEach(([p, name], i) => {
    const [x, y] = at(p), r = 6;
    c.lineWidth = 2.4; c.beginPath();
    if (i < found) { c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); } else c.rect(x - r / 2, y - r / 2, r, r);
    c.stroke();
    if (i === found) { c.beginPath(); c.arc(x, y, 14, 0.3, 6.9); c.stroke(); }
    const left = i === 4 || i === 1; c.textAlign = left ? 'right' : 'left'; c.fillText(name, x + (left ? -17 : 17), y + 5);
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
  assets: ['man_hoodie', 'woman_brown_jacket'],             // whom one of them sees in the picture of the other
  seed: 'each run',
  style: 'tape',
  help: [
    'Find the five things Nell and Owen left behind. Follow the reflectors on the trail.',
    'It hears you run, and it comes to your light. When it is close: {light} lamp off, a few steps aside, hold {crouch}, wait.',
    'Never keep it in the picture. Look away.',
  ],
  words: {
    brief: 'A found-footage horror game: quiet, dry and frightening, without a single joke. October 1994, a wood in Maryland. The player is Sam, a young man with a camcorder who looks for his friends Nell (a woman) and Owen (a man). Sam only whispers to himself, in short, unfinished sentences. '
      + 'Nell and Owen are never met: Nell has left handwritten notes, in a hurry, and Owen has whispered advice onto a tape. "It" is a tall creature that has no name and is never explained; it hears running and comes to light. '
      + "Nell's sentence \"Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.\" is a recording that lures Sam: it comes over the radio and from a tape in exactly the same words, and he notices that it is the same. The messages to the player are plain orders.",
    names: ['Sam', 'Nell', 'Owen', 'Elk Hollow', 'Maryland'],
    notes: { Tape: 'Not a person: the voice comes from a tape that plays by itself', Radio: 'Not a person: the voice comes from a radio that lies on the ground', twigs: 'on a map: a clearing full of figures made of twigs', shack: 'on a map: a hut of boards' },
  },
  actions: { nightShot: { type: 'button', pad: null, keys: null, label: 'Night shot' } },    // Hi8 had none before 1998

  // ---------------------------------------------------------------- with friends on 52in1, and on its title screen
  hub: {
    about: 'Nell and Owen are gone, and their camcorder is all you have. Follow the orange reflectors through the wood at night, find five things, and do not look at what follows you.',
    genre: 'Horror', tags: ['story', 'exploration', 'stealth'], color: '#8a5a2b', goal: 'Find the five things, then get to the road alive', covers: ['the twig figures', 'it is coming'],
  },
  clips: {
    'empty tents': { seconds: 17, from: { found: 0, tape: TAPE, battery: 0.9 } },
    'the twig figures': { seconds: 14, from: { found: 2, tape: 480, battery: 0.8 }, args: { at: 'twigs' } },
    'it is coming': { seconds: 14, challenge: 'it-comes' },
    'the old house': { seconds: 14, challenge: 'keys' },
    'the last run': { seconds: 13, challenge: 'car' },
  },

  *build(g) {
    read = null; const from: { found: number; tape: number; battery: number } | null = g.from ? g.from : g.args.stage ? { found: +g.args.stage, tape: 400, battery: 0.8 } : (g.demo ? { found: 2, tape: 520, battery: 0.72 } : null);
    const found = from?.found ?? 0;

    // ---- the wood
    const woods = g.place.forest({
      size: 250, seed: 'elk hollow', kind: 'autumn', density: 1, hills: 0.45, mist: 0.35, paths: [PATH],
      stream: [[-140, 30], [-60, 43], [-17, 31], [30, 44], [140, 30]],
      clearings: [{ at: CAMP, radius: 8 }, { at: TWIGS, radius: 8 }, { at: SHACK, radius: 8 }, { at: [-57, -66], radius: 8 }],
    });
    yield;
    const road = g.place.countryRoad({ along: [[-150, -119], [-60, -114], [-20, -114], [60, -117], [150, -122]], land: false });
    yield;
    g.sky.moonlight = 23;
    const house = g.place.cabin({ at: HOUSE, facing: 90, seed: 'corry', state: 'abandoned', lights: 'off' });
    yield;

    // ---- the camp
    g.props.add('camping_tent', { at: [19.5, 87], facing: 250 });
    g.props.add('camping_tent_torn', { at: [11.5, 86], facing: 120 });
    g.props.add('camping_tent', { at: [20.5, 80.5], facing: 290 });
    g.props.add('campfire_burning', { at: [15.4, 82.6] });
    g.props.add('log_seat', { at: [13.4, 81.6], facing: 60 });
    g.props.add('folding_chair_camp', { at: [17.3, 81.2], facing: 310 });
    g.props.add('cooler_box', { at: [18.2, 83.6], facing: 200 });
    g.props.add('boots_muddy', { at: [12.6, 84], facing: 160 });
    g.props.add('sleeping_bag', { at: [17.9, 86.3], facing: 250 });
    g.props.add('camera_tripod', { at: [13, 79.6] });
    g.props.add('mug_tin_red', { at: [14.6, 81.4] });
    // ---- the twig clearing
    g.props.add('stone_cairn', { at: [42, -7] });
    for (const [x, z, f] of [[39.5, -10, 40], [44.8, -9.5, 330], [45, -4.6, 250], [40.6, -3, 160], [42.6, -11.4, 10]] as [number, number, number][]) g.props.add('twig_figure', { at: [x, z], facing: f });
    for (const [x, z, y] of [[40.7, -7.9, 2.9], [43.6, -8, 2.6], [42.2, -4.6, 3.1], [37, -5.6, 2.8], [45.6, -7, 2.7]] as [number, number, number][]) g.props.add('twig_bundle', { at: [x, woods.height(x, z) + y, z], solid: false });
    for (const [x, z] of [[41.4, -7.7], [42.8, -7.5], [41.6, -6.1], [43.3, -6.9], [40.9, -6.8]] as P2[]) g.props.add('candle_stub', { at: [x, z], lit: true });
    const candles = g.light.lamp({ kind: 'bulb', lm: 70, kelvin: 1850, at: [42.3, woods.height(42, -7) + 0.55, -6.2], bare: true }); candles.flicker = 0.18; g.scene.add(candles);
    // ---- the shack and the truck
    g.props.add('shack_wood_damaged', { at: [-10.5, -59], facing: 20 });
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
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b4a36, roughness: 0.9 }), tape = new THREE.MeshStandardMaterial({ color: 0x643302, roughness: 0.15 });
    tape.userData.surface = { retro: 0.09 }; // a good one burns out white in the lamp, and it is the colour that shows the way: dark tape that is just brighter than white is most orange
    const posts: any[] = [], bands: any[] = [];
    let gap = 0, side = 1;
    for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1]!, [bx, bz] = PATH[i]!, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let d = 9 - gap; d < len; d += 9) {
        const x = ax + dx * d - dz * 1.25 * side, z = az + dz * d + dx * 1.25 * side, y = woods.height(x, z), turn = Math.atan2(dx, dz);
        side = -side;
        posts.push({ at: [x, y + 0.42, z], size: [0.035, 0.95, 0.03], turn }); bands.push({ at: [x, y + 0.8, z], size: [0.08, 0.16, 0.05], turn });
      }
      gap = (gap + len) % 9;
    }
    g.world.add(boxes(posts, wood), { solid: false }); g.world.add(boxes(bands, tape), { solid: false });

    // ---- the player
    const starts: [P2 | any, number][] = [[[18.2, 85.2], 325], [[15.6, 79], 330], [[-16.6, 32], 5], [[37, -5], 356], [[-3, -46], 280], [house.spots.child, house.views.child!]];
    const [at, facing] = g.from ? starts[Math.min(found, 5)]! : g.args.at === 'keys' ? [house.spots.child_corner, house.spots.child] as [any, any] : g.args.at === 'car' ? [[-26, -107], 40] as [P2, number] : g.args.at === 'radio' ? [[-4.9, -47.6], 341] as [P2, number] : g.demo ? [[33, 1], 130] as [P2, number] : starts[Math.min(found, 5)]!;
    g.player.walk({ at, facing, stamina: 13, jump: false, ...(g.players.length > 1 ? { as: ['man_hoodie', 'woman_brown_jacket'] } : {}) });
    for (const p of g.players) p.torch = { on: true, battery: from ? Math.max(from.battery, 0.5) : 0.9, drain: 1 / 380, at: 'camera' };
    g.cam.held('hand'); g.cam.stamp('camcorder');

    // ---- the five things
    const led = (parent: any, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshStandardMaterial({ emissive: 0xff1a08, emissiveIntensity: 900 })); m.position.set(x, y, z); parent.add(m); return m; };
    const things: any[] = [
      g.props.add('notebook_diary', { at: [14.3, 80.7], facing: 30 }),
      g.props.add('cassette_recorder', { at: pick2(g, [[-15.4, 28.6], [-17.4, 27.6], [-13.6, 26.6]]), facing: 200 }),
      g.props.add('polaroid_photo', { at: [42.7, -5.9], facing: 300 }),
      g.props.add('radio', { at: [-6.2, drumTop, -51.4], facing: 20 }),
      g.props.add('key_ring', { at: house.spots.child, facing: 20 }),
    ];
    led(things[1], 0.05, 0.055, 0.09); led(things[3], 0, 0.2, 0.03);
    const extra = [[42.2, -5.6, 80], [43.1, -6.3, 200], [42.5, -6.4, 140]].map(([x, z, f]) => g.props.add('polaroid_photo', { at: [x!, z!], facing: f! }));
    const pack = g.props.add('backpack', { at: [-5, -50.6], facing: 200 });
    const kid = house.spots.child!, near = (x: number, z: number) => [kid.x + x, kid.y, kid.z + z] as [number, number, number];
    const lantern = g.props.add('lantern_kerosene', { at: near(0.35, 0.3), lit: true });
    const glow = g.light.lamp({ kind: 'bulb', lm: 260, kelvin: 1950, at: [kid.x + 0.35, kid.y + 0.75, kid.z + 0.3], bare: true }); glow.flicker = 0.12; g.scene.add(glow);
    const flame = (on: boolean, flicker = 0.12) => { for (const l of [glow, ...(lantern.userData.lamps ?? [])] as any[]) { l.on = on; l.flicker = flicker; } };
    const player2 = g.props.add('cassette_recorder', { at: near(0.1, 0.55), facing: 80 }); led(player2, 0.05, 0.055, 0.09);
    // a camera battery, on the ground beside the truck
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.22), new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.5 }));
    const label = new THREE.Mesh(new THREE.BoxGeometry(0.162, 0.05, 0.12), tape); cell.add(label);
    g.world.add(cell, { at: pick2(g, [[25.6, -34], [24.9, -33.2], [26.4, -35]]), facing: 40, solid: false });

    const s = {
      found, things, woods, house, car, flame, atHouse: false, player2, road, hunt: null as any, it: null as any,
      tape: from ? Math.max(from.tape, [0, 0, 480, 390, 290, 170][found]!) : TAPE, used: 0, stare: 0, over: false, scene: false, taught: false, warned: false, stuck: 0, hinted: 0,
      /** What each of two has for himself: how long it has been in his picture, what he was told, how his bot gets on; and whose turn it is to read. */
      one: g.players.map(() => ({ stare: 0, warned: false, taught: false, praised: false, hide: 0, aside: 0, side: 1 })), paper: null as null | { n: number; what: 'notebook' | 'photos' }, peace: 0,
      cell: cell as any, loops: [] as any[], wp: 0, leg: -1, hide: 0, aside: 0, side: 1, free: false, praised: false, charged: 0, at: 0, far: 0, inCar: false, spot: null as any,
    };
    s.used = TAPE - s.tape;
    for (let i = 0; i < found; i++) g.world.remove(things[i]);
    if (found >= 3) extra.forEach((e) => g.world.remove(e));
    if (found >= 5) flame(false);

    g.ui.gauge('light', () => (g.player.torch.battery > 0 ? g.player.torch.battery : 0), { bar: true, warn: (v) => v < 0.2 });
    g.ui.gauge('tape', () => `${Math.floor(s.tape / 60)}:${String(Math.floor(s.tape % 60)).padStart(2, '0')}`, { warn: () => s.tape < 90 });
    g.sound.ambience('forest_night');

    // ---- what each of them does
    const take = (i: number, label: string, then: () => void) => g.player.usable(things[i], {
      label, reach: 2.3, when: () => s.found === i && !s.over && (i < 4 || house.roomAt(g.player.position) === 'child'), use() {
        g.world.remove(things[i]); s.found = i + 1; s.stuck = 0; s.hinted = 0; g.log('found', FOUND[i]); for (const p of g.players) if (p !== g.player) p.ui.tell(FOUND[i]!, { title: 'Found' });
        g.input.rumble({ strong: 0.3, weak: 0.5, seconds: 0.12 });
        for (const l of s.loops) l.stop(0.2); s.loops = [];
        then();
        if (i > 0) g.checkpoint(FOUND[i]!, { found: s.found, tape: Math.round(s.tape), battery: g.player.torch.battery });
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
    g.player.usable(car.object, { label: 'Get in', reach: 2.8, when: () => s.found === 5 && !s.over, use(who) { if (up(g).some((p) => p.position.distanceTo(car.position) > 7)) who.ui.tell(who.n === 1 ? 'Not without Kim' : 'Not without Sam'); else g.run(drive(g, s)); } });

    // ---- how it begins
    if (found === 0) g.run(wake(g, s)); else { calls(g, s); goal(g, GOALS[found]!); if (found >= 2) g.after(g.demo ? 5 : 14, () => hunts(g, s)); if (found === 5) g.run(outside(g, s)); }
    g.run(noises(g, s));
    return s;
  },

  /** What is in his own hands and before his own eyes: the map, a sheet he has just picked up, tape trouble and a heartbeat when it is near. */
  show(g, s) {
    const n = g.player.n, two = g.players.length > 1; if (g.player.out) return;
    if (g.input.consume('notes') && s.found > 0 && !s.scene) g.ui.note(`${NOTES[s.found]}`, { title: 'The map', draw: map(s.found) });
    if (s.paper?.n === n && g.player.here && read !== s.paper.what) { read = s.paper.what; if (read === 'notebook') notebook(g); else photos(g); }
    if (!s.it || (!two && !s.hunt) || s.over) return;
    const d = two ? (s.it.object.visible ? s.it.position.distanceTo(g.player.position) : 99) : s.hunt.distance as number, want = Math.max(d < 9 ? (1 - d / 9) * 0.8 : 0, mine(g, s).stare * 0.75);
    if (want > 0.05) g.cam.glitch(want);
    const dread = d < 22 ? 1 - d / 22 : 0;
    if (dread > 0) g.player.fear = Math.max(g.player.fear, dread * 0.8);
    const beat = g.time % 0.9 < 0.09 || (g.time % 0.9 > 0.24 && g.time % 0.9 < 0.32);
    g.input.hum('dread', beat ? dread * 0.5 : 0, beat ? dread * 0.35 : 0);
    if (g.cam.lampObject) g.cam.lampObject.flicker = d < 11 ? 0.55 * (1 - d / 11) : 0;
  },

  update(g, s, dt) {
    const all = up(g), two = g.players.length > 1, near = (at: THREE.Vector3) => Math.min(...all.map((p) => p.position.distanceTo(at)));
    if (s.over) { for (const p of g.players) p.input.hum('dread', 0, 0); return; }
    s.tape = Math.max(0, s.tape - dt); s.used += dt; s.stuck += dt;
    for (const p of all) s.far = Math.max(s.far, along(s.found, p.position)); g.standing(Math.round(s.far), 'metres of the trail');
    if (s.tape <= 0) { s.over = true; g.log('tape out'); g.run(tapeOut(g, s)); return; }
    for (const p of all) { const me = mine(g, s, p); if (p.torch.battery < 0.2 && !me.warned) { me.warned = true; p.ui.tell('The lamp is dying. {light} saves it'); } }
    // lost: the way is on the map
    if (s.stuck > 80 + s.hinted * 60 && s.found > 0) { s.hinted++; g.ui.tell('Follow the orange reflectors. {notes} shows the map'); }

    // it does not follow to the house: it is there already
    if (s.found === 4 && !s.atHouse && near(s.house.spots.door!) < 21) { s.atHouse = true; s.hunt?.leave(600); g.run(window(g, s)); }

    const h = s.hunt;
    // on every leg it comes for him once, however quick he is: walking on with the lamp lit is no way through
    if (h && s.charged < s.found && s.found >= 2 && s.found <= 4 && !s.atHouse) {
      const [x, z] = [[0, 0], [0, 0], TWIGS, SHACK, HOUSE][s.found]!, left = Math.min(...all.map((p) => Math.hypot(p.position.x - x!, p.position.z - z!)));
      if (h.state === 'hunts') s.charged = s.found;
      else if (left < s.at && h.distance > 12) { s.charged = s.found; g.log('comes for you'); h.charge(); }
    }
    if (h && s.it) for (const p of all) {
      const me = mine(g, s, p), d = two ? s.it.position.distanceTo(p.position) : h.distance as number, chest = s.it.position.clone(); chest.y += 1.5;
      const f = h.seen ? p.cam.inFrame(chest, { seen: true }) : null;
      me.stare = THREE.MathUtils.clamp(me.stare + (f && f.x > 0.25 && f.x < 0.75 && h.state !== 'hunts' && g.time >= s.peace ? dt / (2.2 + d * 0.06) : -dt / 3), 0, 1);
      if (me.stare >= 1) { me.stare = 0; g.log('stared too long'); h.charge(); }
    }
  },

  autopilot(g, s, pad) {
    if (s.over || s.scene || g.cam.dropped) return;
    if (g.player !== up(g)[0]) return beside(g, s, pad);        // Kim keeps close to Sam, and does what he does; alone she goes on by herself
    const h = s.hunt, final = s.found === 5;
    if (s.leg !== s.found) {                                  // a new leg: from the point of it that is nearest
      const way = TRAIL[s.found] ?? [], p = g.player.position, far = (q: P2) => Math.hypot(q[0] - p.x, q[1] - p.z);
      s.leg = s.found; s.wp = way.reduce((best, q, i) => (far(q) < far(way[best]!) ? i : best), 0);
    }
    if (h && !final && !g.args.naive) {                        // it hears steps: aside is only worth it if he is still again before it comes
      if (h.state === 'hunts') { if (g.time > s.hide) { s.side = g.rng.chance(0.5) ? 1 : -1; s.aside = g.time + g.rng.range(0.9, 1.5); } s.hide = g.time + 6; }
      else if (g.time < s.hide && h.distance < 12) s.hide = Math.max(s.hide, g.time + 1.5);
    }
    const hide = g.time < s.hide && !final;
    if (g.player.torch.on === hide && g.player.torch.battery > 0) pad.press('light');
    if (hide) { if (g.time < s.aside) pad.vector('move', s.side, 0); else pad.set('crouch', true); return; }
    if (s.stare > 0.35) { pad.look(0.8, -0.2); pad.vector('move', 0, 1); return; }
    const leg = TRAIL[s.found] ?? [], run = final || (g.demo && g.time % 26 > 15 && g.time % 26 < 21);
    if (s.cell && s.found === 3 && s.wp === 3) { if (pad.walkTo(s.cell, { near: 1.4 }) && pad.lookAt(s.cell)) pad.press('interact'); return; }
    if (final && !s.free && s.house.roomAt(g.player.position)) { pad.lookAt(s.house.spots.landing); return; }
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
      set(g, s) { g.player.warp([15.4, -33.4], 303); hunts(g, s); s.charged = s.found; g.ui.tell('{light} lamp off, step aside, hold {crouch}', { seconds: 6 }); g.after(3, () => s.hunt.charge()); }, watch: (_g, s) => ({ score: 0, lost: s.over }),
      autopilot(g, s, pad) { if (g.player.torch.on) { if (g.time > 1) pad.press('light'); } else if (s.hunt.state === 'hunts' && !s.hide) s.hide = g.time; else if (g.time < (s.hide || 0) + 1.1 && s.hide) pad.vector('move', 1, 0); else pad.set('crouch', true); },
    },
    battery: {
      kind: 'moment', seconds: 13, verb: 'find', goal: 'The lamp is dying. Find the battery beside the truck', label: 'metres', target: 10, args: { stage: '3' },
      set(g, s) { g.player.warp([35.2, -29.5], 60); g.player.torch.battery = 0.036; s.charged = s.found; s.warned = true; s.spot = s.cell.position.clone(); }, watch: (g, s) => nearer(g, s, s.spot, !s.cell, 10),
      autopilot(_g, s, pad) { if (s.cell && pad.walkTo(s.cell, { near: 1.4 }) && pad.lookAt(s.cell)) pad.press('interact'); },
    },
    keys: {
      kind: 'moment', seconds: 15, verb: 'collect', goal: 'The car keys are upstairs. Take them before the lamp dies', label: 'keys', target: 1, args: { stage: '4' },
      set(g, s) { g.player.warp(s.house.spots.entry, 250); g.player.torch.battery = 0.042; s.atHouse = s.warned = true; }, watch: (_g, s) => (s.found > 4 ? 1 : 0),
      autopilot(_g, s, pad) { if (pad.walkTo(s.things[4], { near: 1.4 }) && pad.lookAt(s.things[4])) pad.press('interact'); },
    },
    car: {
      kind: 'moment', seconds: 15, verb: 'escape', goal: 'Run for the car and get in. Do not look back', label: 'metres', target: 30, args: { stage: '5' },
      set(g, s) { g.player.warp([-44.5, -87], 40); s.free = true; }, watch: (g, s) => (s.inCar ? 30 : { score: nearer(g, s, s.car.position, false, 30), lost: s.over }),
    },
    shack: {
      kind: 'short', verb: 'sneak', goal: "Get Owen's radio from the shack without being caught", label: 'metres', target: 60, args: { stage: '3' },
      watch: (g, s) => (s.found > 3 ? 60 : { score: Math.min(59, Math.floor(s.far - before(3))), lost: s.over }),
    },
    'way-out': {
      kind: 'medium', verb: 'escape', goal: 'Get the keys from the old house and reach the car', label: 'metres', target: 110, args: { stage: '4' },
      watch: (_g, s) => (s.inCar ? 110 : { score: Math.min(109, Math.floor(s.far - before(4))), lost: s.over }),
    },
  },
});

const GOALS = ["Nell's notebook is by the fire. Take it", "Follow the reflectors to the creek. Find Owen", 'Follow the trail. Find Nell', 'Go on to the shack', 'Get to the old house. Nell is upstairs', 'Run for the road. The car is there'];
const NOTES = ['', 'Orange reflectors all the way.', 'It hears you run. It comes to the light.', "Don't look at it.", 'House. Upstairs.', 'Out. Road. Car.'];

const notebook = (g: any) => g.ui.note("Owen hears it every night. He took his recorder down to the creek. I'm going after him.\nTrail is marked. Orange.", { title: 'Sam -', by: 'Nell', draw: map(1) });
const photos = (g: any) => g.ui.note("It's in every picture I took. It only came closer when I looked.\nDON'T LOOK AT IT.", { by: 'Nell', draw: figure });
let read: string | null = null;             // the sheet whoever sits here has read last

/** Whoever is still in it: alone it is Sam, whatever becomes of him. */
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

/** Alone Sam speaks close to his own microphone; of two each speaks from where he stands, and only as long as he is there. */
const says = (g: any, n: number, text: string) => { const two = g.players.length > 1, who = g.players[n]; return two && !up(g).includes(who) ? { done: true } : g.sound.speak(text, { voice: n ? 'woman' : 'man_young', name: n ? 'Kim' : 'Sam', must: true, ...(two ? { at: who } : {}) }); };
const sam = (g: any, text: string) => says(g, 0, text), kim = (g: any, text: string) => (g.players.length > 1 ? says(g, 1, text) : { done: true });
const behind = (g: any, metres: number, spread = 70, who = g.player): P2 => {
  const a = THREE.MathUtils.degToRad(who.heading + 180 + g.rng.range(-spread, spread)), p = who.position;
  return [p.x + Math.sin(a) * metres, p.z - Math.cos(a) * metres];
};

/** Kim's bot: a few steps behind Sam, on her own side of the trail, lamp off and down when he is. */
function beside(g: any, s: any, pad: any): void {
  const him = g.players[0], me = s.one[g.player.n - 1], hunted = s.hunt?.state === 'hunts', h = THREE.MathUtils.degToRad(him.heading), at: P2 = [him.position.x + Math.cos(h) * 1.6 - Math.sin(h) * 1.4, him.position.z + Math.sin(h) * 1.6 + Math.cos(h) * 1.4];
  if (hunted) { if (g.time > me.hide) { me.side = -me.side; me.aside = g.time + 1.2; } me.hide = g.time + 5; } const hide = g.time < me.hide && s.found < 5; if (g.player.torch.on === hide && g.player.torch.battery > 0) pad.press('light');
  if (hide) { if (g.time < me.aside) pad.vector('move', me.side, 0); else pad.set('crouch', true); return; }
  if (me.stare > 0.35) { pad.look(-0.8, -0.2); pad.vector('move', 0, 1); return; } const far = Math.hypot(at[0] - g.player.position.x, at[1] - g.player.position.z); if (s.found === 5 && g.player.position.distanceTo(s.car.position) < 9) return void pad.walkTo(s.car, { near: 3 }); pad.walkTo(at, { near: 1, run: far > 5 });
}

function* wake(g: any, s: any): any {
  if (!g.round) {                             // with friends nobody lies about first
    s.scene = true; for (const p of g.players) p.frozen = true; g.cam.drop();
    g.sound.play('camcorder_beep');
    yield 2.6;
    g.sound.play('branch_snap', { at: [0, 62] });
    yield 1.6;
    g.sound.play('tape_handling'); g.cam.held('hand'); for (const p of g.players) p.frozen = false; s.scene = false;
  }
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
    g.run(function* () { while (s.found === 3 && !s.over) { yield 9; if (s.found === 3 && close(g, s.things[3].position) < 34) yield g.sound.speak('Sam? Sam, are you there?', { voice: 'woman_young', at: s.things[3], radio: true, name: 'Radio' }); } });
  }
  if (n === 4) g.run(function* () {
    while (s.found === 4 && !s.over) { yield 7; if (s.found === 4 && close(g, s.player2.position) < 24) yield g.sound.speak("Sam, it's Nell. I'm upstairs. I have the car keys. Please hurry.", { voice: 'woman_young', at: s.player2, radio: 'phone', name: 'Nell' }); }
  });
}

/** It comes. Harder with everything that is found. */
function hunts(g: any, s: any) {
  if (s.over || s.found < 2 || s.found > 4) return;
  const o = [{ patience: 0.65, rest: 26, speed: 4.3 }, { patience: 0.48, rest: 21, speed: 4.5 }, { patience: 0.36, rest: 18, speed: 4.6 }][s.found - 2]!;
  if (!s.it) s.it = g.people.add('creature_tall', { at: [-90, 90] });
  s.at = g.rng.range(...([[17, 22], [22, 38], [30, 42]] as P2[])[s.found - 2]!);      // metres before the next place
  s.hunt = s.it.stalk(g.players.length > 1 ? g.players : g.player, { ...o, enters: false, near: 5 });      // of two it wants whoever strays, or carries a light
  const h = s.hunt;
  h.on('comes', () => { g.log('it is about'); g.sound.play(g.rng.pick(['branch_snap', 'twig_snap', 'crawl_brush']), { at: behind(g, 16), gain: 1.2 }); });
  h.on('seen', () => { const me = mine(g, s); g.log('seen', Math.round(h.distance)); if (!me.taught) { me.taught = true; g.ui.tell('Do not look at it. Look away'); } });
  h.on('near', () => { g.log('near'); g.sound.play('creature_breath', { at: s.it }); });
  h.on('hunt', () => { g.log('hunts'); g.input.rumble({ strong: 0.9, weak: 0.6, seconds: 0.5 }); g.player.fear = 1; g.ui.tell(g.player.torch.on ? '{light} lamp off, step aside, hold {crouch}' : 'Step aside, hold {crouch}, wait', { seconds: 5 }); });
  // who gets away from it in the dark has earned some peace
  h.on('lost', () => {
    const me = mine(g, s); g.log('lost you'); if (!me.praised) { me.praised = true; g.ui.tell('It has lost you. Keep still a moment', { seconds: 4 }); }
    g.after(1, () => { if (h === s.hunt && !s.over && h.state !== 'hunts' && !g.player.torch.on) { g.log('goes'); g.sound.play('crawl_brush', { at: s.it }); h.leave(o.rest); } });
  });
  h.on('caught', () => taken(g, s));
}
/** It has somebody. Alone that is the end of the tape; the other one of two goes on, and it is back for him soon. */
function taken(g: any, s: any) {
  if (s.over) return; const who = g.player, h = s.hunt, left = up(g).filter((p) => p !== who), other = left[0]; g.log('caught'); if (!other) { s.over = true; g.run(caught(g, s)); return; }
  g.run(function* () { yield* seized(g, s); g.out(who, 'caught'); if (h === s.hunt && !s.over) { h.leave(22); s.peace = g.time + 10; } });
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
  // a glimpse, no more than that
  const ghost = g.people.add('creature_tall', { at: [-90, 90] }), show = ghost.appear({ from: 13, to: 20, seconds: 0.9, every: 10, times: 1 });
  show.on('seen', () => { g.log('glimpse'); g.cam.glitch(0.35, 0.5); g.player.fear = 0.8; });
  show.on('gone', () => { g.sound.play('crawl_brush', { at: ghost.position.clone() }); });
  yield () => s.found > 1; show.leave(); yield () => show.state === 'away'; ghost.remove();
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
  yield 0.8; g.sound.play('creature_breath', { gain: 0.6 }); yield 1.6;
  g.sound.play('tape_eject'); g.player.fear = 0.6;
  yield 1.5; for (const p of g.players) p.ui.tell('It comes to the light: {light} lamp off, hold {crouch} to keep low', { seconds: 7 });
  yield 9; hunts(g, s);
}

function* afterPhotos(g: any, s: any): any {
  yield* sheet(g, s, 'photos');
  g.sound.play('whisper_many', { at: [44, -12], gain: 0.7 }); goal(g, GOALS[3]!); calls(g, s); hunts(g, s);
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

/** Somebody stands in the only lit window, until one comes nearer. */
function* window(g: any, s: any): any {
  g.log('at the house'); g.sound.play('creak_house', { at: s.house.spots.landing });
  const ghost = g.people.add('creature_tall', { at: [-90, 90] }), show = ghost.appear({ at: [s.house.spots.window5], seconds: 1.6, every: 1, times: 1 });
  show.on('seen', () => { g.log('in the window'); g.player.fear = 0.7; g.cam.glitch(0.25, 0.4); });
  show.on('gone', () => g.sound.play('creak_floor', { at: s.house.spots.child }));
  yield () => s.found > 4 || indoors(g, s); show.leave(); yield () => show.state === 'away'; ghost.remove();
}

function* afterKeys(g: any, s: any): any {
  s.hunt?.leave(500);
  goal(g, '');
  yield 0.8; g.sound.play('tape_eject', { at: s.player2 }); yield 1;
  yield sam(g, "[whisper] It's a tape. It's just a tape."); yield 0.8;
  const hall = s.house.spots.hallway, entry = s.house.spots.entry;
  // it comes in below and goes through the house; whoever is downstairs by then, or out, does not have to wait for it
  const above = () => up(g).some((p) => s.house.roomAt(p.position) && p.position.y - s.house.spots.entry.y > 1.4);
  if (above()) {
    g.sound.play('door_open_creak', { at: entry, gain: 1.4 }); g.player.fear = 1; yield 2.2;
    s.flame(true, 0.9);
    for (let i = 0; i < 4 && above(); i++) { g.sound.play('creak_floor', { at: i < 2 ? entry : hall, gain: 1.3 }); g.input.rumble({ strong: 0.35, weak: 0, seconds: 0.1 }); yield 0.95; }
    if (above()) { s.flame(false); g.sound.play('creature_breath', { at: hall, gain: 1.3 }); yield 2.4; }
  }
  s.flame(false); g.sound.play('door_slam', { at: s.house.spots.kitchen, gain: 1.2 }); g.cam.shake(0.5);
  yield 0.8; g.run(outside(g, s));
}

/** The last run: from the house to the road. */
function* outside(g: any, s: any): any {
  s.free = true;
  goal(g, GOALS[5]!);
  g.run(function* () { yield 1.5; yield sam(g, '[whisper] Go. Go. Go.'); });
  yield () => up(g).some((p) => !s.house.roomAt(p.position) && p.position.distanceTo(s.house.spots.entry) > 9);
  g.sound.play('creature_scream', { at: s.house.spots.child, gain: 1.3 }); g.log('the last run');
  for (const p of up(g)) { p.cam.shake(0.6); p.fear = 1; p.input.rumble({ strong: 1, weak: 1, seconds: 0.7 }); p.ui.tell('Hold {run} and do not look back', { seconds: 4 }); }
  if (!s.it) s.it = g.people.add('creature_tall', { at: HOUSE });
  yield 1.5; if (s.over) return;
  s.hunt = s.it.stalk(g.players.length > 1 ? g.players : g.player, { patience: 0, rest: 6, speed: 3.3, light: 1, near: 6 });
  s.hunt.on('caught', () => taken(g, s));
  s.hunt.charge();
}

function* drive(g: any, s: any): any {
  s.over = s.inCar = true; g.log('in the car'); goal(g, ''); s.hunt?.leave(500);
  const all = up(g); g.sound.play('car_door', { at: s.car }); for (const p of all) { p.frozen = true; p.torch.on = false; }
  yield 0.4;
  // two sit in it, or one, and then whoever has only watched sees it from there as well; nobody is left standing on the road
  const far = s.road.route.at(s.road.route.nearest(s.car.position).distance - 45, 14).point; s.car.indicator = 'off';
  for (const p of g.players) p.cam.cut(() => { p.cam.mount(s.car, p === all[1] ? 'rear' : 'passenger'); if (g.players.length > 1) p.warp([far.x + p.n, far.z], 0); });
  yield 0.8; g.sound.play('car_door_in'); yield 0.7; g.sound.play('keys_jingle'); yield 0.8;
  g.sound.play('car_start_fail'); yield 2.2;
  yield sam(g, 'Come on. Come on!');
  g.sound.play('impact_metal', { at: s.car, gain: 1.2 }); for (const p of g.players) { p.cam.shake(0.8); p.input.rumble({ strong: 1, weak: 0.5, seconds: 0.3 }); } yield 0.8;
  g.sound.play('car_start_fail'); yield 1.7;
  g.sound.play('car_start'); yield 1.1;
  // the headlamps come on, and it is there
  const p = s.road.route.nearest(s.car.position).distance, ahead = s.road.route.at(p + 13, 1.2);
  const it = g.people.add('creature_tall', { at: ahead.point, facing: s.car.position });
  yield 0.6; s.car.parked = false; s.car.lights = 'high'; g.sound.play('creature_growl', { at: it }); yield 1.1;
  for (const p of g.players) p.cam.glitch(1, 0.35); yield 0.2; it.remove(); yield 0.6;
  s.car.driver = g.vehicles.follow(s.road.route, { kmh: 70 });
  yield 6.5; for (const p of g.players) p.cam.glitch(0.9, 1.2); yield 0.9;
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
  g.sound.play('creature_breath', { at: s.it }); yield 1.8; g.cam.glitch(1, 1.2); yield 0.8;
}
function* caught(g: any, s: any): any {
  yield* seized(g, s);
  g.end({ won: false, title: 'THE TAPE ENDS HERE', lines: [`${s.found} of 5 things found`, `${clock(s.used)} of tape used`] });
}

function* tapeOut(g: any, s: any): any {
  for (const p of up(g)) { p.frozen = true; p.cam.glitch(1, 1.4); } g.sound.play('camcorder_beep'); yield 1; g.sound.play('tape_eject'); yield 0.6;
  g.end({ won: false, title: 'END OF TAPE', lines: [`${s.found} of 5 things found`, 'The tape ran out before you did'] });
}

/** The wood is never quite still. */
function* noises(g: any, s: any): any {
  yield 25;
  while (!s.over) {
    yield g.rng.range(16, 32) - Math.min(8, s.found * 2);
    if (s.over || s.scene || indoors(g, s) || (s.hunt && s.hunt.state === 'hunts')) continue;
    const who = one(g), far = behind(g, g.rng.range(28, 45), 150, who), near = behind(g, g.rng.range(11, 18), 70, who);
    const what = g.rng.int(0, s.found < 2 ? 3 : 7);
    if (what === 0) g.sound.play('twig_snap', { at: near });
    else if (what === 1) g.sound.play('bird_owl', { at: far });
    else if (what === 2) g.sound.play('branch_snap', { at: far, gain: 1.3 });
    else if (what === 3) g.sound.play('fox_scream', { at: behind(g, 60, 180, who) });
    else if (what === 4) { for (let i = 0; i < 4; i++) { g.sound.play('step_leaves', { at: near }); yield 0.55; } who.fear = 0.5; }
    else if (what === 5) for (let i = 0; i < 3; i++) { g.sound.play('axe_wood', { at: far, gain: 0.7 }); yield 0.9; }
    else if (what === 6) g.sound.play('laugh_child', { at: far, gain: 0.8 });
    else g.sound.play('whisper_many', { at: near, gain: 0.5 });
  }
}

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
