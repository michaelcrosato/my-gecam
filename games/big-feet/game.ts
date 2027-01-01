import { game, type Game, THREE, write } from 'gecam';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { covers, LAMP, moments, START } from './moments.ts';

/**
 * BIG FEET, SMALL TOWN. You are Dale; a Channel 6 crew films you. VIEWERS must stay above 100, PROOF must reach 100% before the news at seven.
 * Three verbs: show things to the camera, play to it, and shout "Look over there!", which is a lie until the day it is not.
 * Two on one screen: the other one is Norm, who owns the garden centre. The crew films both, and while one shouts the other has a foot to press.
 * Two online: each has a crew that follows him, both look where somebody shouts, and what one shows is on both screens. Whoever goes home leaves the man he was behind, and what that one carried.
 * Two online: each has a crew that follows him, both look where somebody shouts, and what one shows is on both screens.
 */

const NEED = 100, CANCEL = 100, STRIKES = 3;
type XZ = [number, number];
type XYZ = [number, number, number];

// ---- the place: garden centre at the origin, looking south; the wood is north of it
const TRAIL: XZ[] = [[0, -11], [3, -22], [-3, -36], [0, -52], [2, -66]];
const WEST: XZ[] = [[1, -27], [-11, -31], [-20, -39]];
const EAST: XZ[] = [[-2, -38], [9, -42], [19, -46]];
const DEN: XZ = [2, -72], CRUMBS: XZ[] = [[0.6, -56], [1.6, -62]];
const SPOTS: { at: XZ; name: string }[] = [{ at: [-20, -40], name: 'west hollow' }, { at: [19, -47], name: 'east hollow' }, { at: [-1, -50], name: 'big stump' }];

/** A foot sawn out of a plank, on a broom handle: Dale's secret. It stands on its sole. */
function woodenFoot(material: THREE.Material) {
  const foot = new THREE.Group(), flat = new THREE.Group(), sole = new THREE.Shape(), thick = 0.045; foot.add(flat); flat.rotation.x = -Math.PI / 2; flat.scale.set(1.3, 1.3, 1);
  sole.moveTo(-0.06, -0.2); sole.quadraticCurveTo(0, -0.26, 0.06, -0.2); sole.quadraticCurveTo(0.075, 0, 0.11, 0.13); sole.quadraticCurveTo(0, 0.2, -0.1, 0.12); sole.quadraticCurveTo(-0.05, 0, -0.06, -0.2);
  flat.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sole, { depth: thick, bevelEnabled: false }), material));
  for (let i = 0; i < 5; i++) {
    const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.03 - i * 0.003, 0.03 - i * 0.003, thick, 14), material);
    toe.rotation.x = Math.PI / 2; toe.position.set(-0.075 + i * 0.044, 0.19 - Math.abs(i - 1) * 0.013, thick / 2); flat.add(toe);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, POLE, 12), new THREE.MeshStandardMaterial({ color: 0xa8875a, roughness: 0.75 })); pole.position.y = thick + POLE / 2; foot.add(pole);
  return foot;
}
const POLE = 1.18;
/** Metres to the outline of that same foot, less than 0 in it; its toes point to -z. Whoever compares it with a print will notice something. */
const sole = (x: number, z: number) => {
  const u = x / 1.3, v = -z / 1.3, oval = (cx: number, cy: number, rx: number, ry: number) => (Math.hypot((u - cx) / rx, (v - cy) / ry) - 1) * Math.min(rx, ry); let d = Math.min(oval(0, -0.15, 0.066, 0.09), oval(-0.005, -0.03, 0.062, 0.13), oval(0.003, 0.09, 0.1, 0.085));
  for (let i = 0; i < 5; i++) d = Math.min(d, oval(-0.075 + i * 0.044, 0.196 - Math.abs(i - 1) * 0.013, 0.029 - i * 0.003, 0.031 - i * 0.003)); return d * 1.3;
};
/** Stamps a second. */
const BEAT = 2.6;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
/** Both fists round the handle, `high` metres from the sole and a hand's breadth below. The engine holds wheels and rails like this. */
function grips(who: any, foot: THREE.Object3D, high: number) {
  foot.updateMatrixWorld(true); const at = (y: number, side: number) => { v1.set(0, 1, 0).transformDirection(foot.matrixWorld); v2.set(Math.sin((who.heading * Math.PI) / 180), 0, -Math.cos((who.heading * Math.PI) / 180)); v3.crossVectors(v2, v1).normalize().multiplyScalar(side); return new THREE.Matrix4().makeBasis(v2.crossVectors(v3, v1).normalize(), v3.clone(), v1.clone()).setPosition(foot.localToWorld(new THREE.Vector3(0, y, 0))); };
  who.body.wheel = { right: at(high - 0.2, 1), left: at(high, -1) };
}

const hash = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };
/** Smooth noise from 0 to 1, a hill every `size` metres. */
const lumps = (x: number, y: number, size: number) => { const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return (hash(i, j) * (1 - s) + hash(i + 1, j) * s) * (1 - t) + (hash(i, j + 1) * (1 - s) + hash(i + 1, j + 1) * s) * t; };
const ease = (from: number, to: number, x: number) => { const k = Math.min(1, Math.max(0, (x - from) / (to - from))); return k * k * (3 - 2 * k); };
/**
 * Ground of another kind, laid over what is there. At its edge it dives under it, and because it is lumpy the edge is as ragged as real gravel in a lawn. `rim`: metres to the edge in a direction;
 * `rings`: metres before the edge at which there is a row of points; `high`: how high it lies there. It throws no shadow, or a black line would run round it.
 */
function laid(rim: (a: number) => number, turns: number, rings: number[], high: (x: number, z: number, inside: number) => number, material: THREE.Material, metres: number, tone: null | ((x: number, z: number) => number) = null) {
  const at: number[] = [0, high(0, 0, rim(0)), 0], uv: number[] = [0, 0], index: number[] = [], ink: number[] = []; if (tone) ink.push(...Array(3).fill(tone(0, 0)));
  for (const [j, d] of rings.entries()) for (let i = 0; i < turns; i++) {
    const a = (i / turns) * Math.PI * 2, r = Math.max(0.02, d > 1 ? (rim(a) * d) / 100 : rim(a) - d), x = Math.cos(a) * r, z = Math.sin(a) * r; at.push(x, high(x, z, rim(a) - r), z); uv.push(x / metres, z / metres); if (tone) { const k = tone(x, z); ink.push(k, k, k); }
    const n = 1 + j * turns + i, next = 1 + j * turns + ((i + 1) % turns); if (!j) index.push(0, next, n); else index.push(n - turns, next, n, n - turns, next - turns, next);
  }
  const shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (tone) shape.setAttribute('color', new THREE.Float32BufferAttribute(ink, 3)); shape.setIndex(index); shape.computeVertexNormals();
  const skin = new THREE.Mesh(shape, material); skin.castShadow = false; return skin;
}

/** Where to go next: for all of them together, or for one who has a picture of his own and maybe a bait in his hands. */
const next = (g: Game, s: any, who: Game['player'] | null): { at: THREE.Vector3; name: string } | null => {
  const p = who?.position ?? middle(g), near = <T,>(list: T[], at: (t: T) => THREE.Vector3): THREE.Vector3 | null => { const q = list.map(at).sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0]; return q ?? null; };
  const is = (at: THREE.Vector3 | null, name: string) => (at ? { at, name } : null);
  if (s.act === 1) return is(near(s.signs.filter((i: any) => !i.done), (i: any) => i.thing.position), 'SIGN');
  if (s.act === 2) return (who ? s.carry.has(who) : s.carry.size) ? is(near(s.traps.filter((t: any) => !t.id), (t: any) => t.point), 'HOLLOW') : is(near(s.items.filter((i: any) => !i.used), (i: any) => i.thing.position), 'BAIT');
  return s.finale ? is(s.foot.position, 'GNOMES') : is(s.alarm?.point ?? null, 'NOISE');
};
/** Whose hands are at something, for each run: whoever is no longer among them gets his own hands back. */
const POSED = new WeakMap<object, Set<any>>();
/** What hands do with things: arms like a scarecrow, a bait held up, the wooden foot. It decides nothing, and in a world with friends every copy does it for itself (`show`). */
function poses(g: Game, s: any) {
  const was = POSED.get(s) ?? new Set<any>(), now = new Set<any>(), axes = (who: any) => { const h = (who.heading * Math.PI) / 180; return [new THREE.Vector3(Math.sin(h), 0, -Math.cos(h)), new THREE.Vector3(Math.cos(h), 0, Math.sin(h))] as const; };
  // whoever is looked at in a garden centre in October had better be a scarecrow
  if (s.crow) {
    const me = s.dale, [f, r] = axes(me), arm = (side: number) => new THREE.Matrix4().makeBasis(r.clone().multiplyScalar(side).cross(f), r.clone().multiplyScalar(side), f).setPosition(me.position.clone().addScaledVector(r, side * 0.72).add(new THREE.Vector3(0, 1.43, 0)));
    me.body.wheel = { left: arm(-1), right: arm(1) }; now.add(me);
  }
  // "This is Gary": held up in both hands before the chest
  if (s.offers?.held && s.offers.who?.holding()) {
    const { who, held } = s.offers, [f, r] = axes(who), size = (held.userData.size ??= new THREE.Box3().setFromObject(held).getSize(new THREE.Vector3())) as THREE.Vector3, wide = Math.max(size.x, size.z) / 2;
    who.holding().visible = false; held.position.copy(who.position).addScaledVector(f, 0.4); held.position.y += 1.22 - size.y / 2; held.rotation.set(0, Math.PI - (who.heading * Math.PI) / 180, 0);
    const hand = (side: number) => new THREE.Matrix4().makeBasis(r.clone().multiplyScalar(side).cross(v1.set(0, 1, 0)), r.clone().multiplyScalar(-side), v1.clone()).setPosition(who.position.clone().addScaledVector(f, 0.4).addScaledVector(r, side * (wide + 0.02)).setY(who.position.y + 1.16)); who.body.wheel = { left: hand(-1), right: hand(1) }; now.add(who);
  }
  // caught: he holds it out to them, sole first
  if (s.shows) {
    const me = s.shows, foot = s.wood.get(me), [f, r] = axes(me); if (foot) {
      const out = f.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.6, 0)).normalize(), toes = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();      // the sole to the lens, the toes up
      foot.position.copy(me.position).addScaledVector(f, 0.55).addScaledVector(r, 0.34); foot.position.y += 1.55; foot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(out, toes), out.clone().negate(), toes.clone().negate())); grips(me, foot, 1);
      const rest = me.position.clone().addScaledVector(r, -0.3).addScaledVector(f, 0.05); rest.y += 0.8; me.body.wheel.left = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0).cross(f), new THREE.Vector3(0, -1, 0), f).setPosition(rest); now.add(me);
    }
  }
  // and before that: he stamps
  for (const [me, since] of s.stamping as Map<any, number>) {
    const foot = s.wood.get(me), mud = s.muds.filter((m: any) => !m.done).sort((a: any, b: any) => a.point.distanceTo(me.position) - b.point.distanceTo(me.position))[0]; if (!foot || !mud || s.shows === me) continue;
    const up = Math.max(0, Math.sin((g.time - since) * BEAT * Math.PI)) * 0.2, to = mud.point.clone().sub(me.position).setY(0), far = Math.max(0.52, Math.min(0.62, to.length())); to.normalize();
    foot.position.copy(me.position).addScaledVector(to, far); foot.position.y = mud.point.y + 0.03 + up; foot.rotation.set(0, Math.atan2(-to.x, -to.z), 0); me.body.lean = [0.3 - up * 0.7, 0, 0]; grips(me, foot, 1.02); now.add(me);
  }
  for (const [me, foot] of s.wood as Map<any, THREE.Object3D>) foot.visible = s.shows === me || s.stamping.has(me);
  for (const who of was) if (!now.has(who) && who) { who.body.wheel = null; who.body.lean = [0, 0, 0]; const mine = who.holding?.(); if (mine) mine.visible = true; }
  POSED.set(s, now);
}
/** What each player sees and holds: the second picture in the corner of his screen, and whether the light on his controller burns. */
const HIS = new WeakMap<object, Map<number, { inset?: ReturnType<Game['cam']['inset']>; lit?: boolean }>>();

/** Interviews this player has sat through already, in whichever try. */
const HEARD = new Set<string>();
const crew = { voice: 'man_young', name: 'Gil' }, reporter = { voice: 'woman_reporter', name: 'Debbie' };
/** What Norm says where Dale would say something else, when somebody plays him. */
const NORM: Record<string, string> = {
  'footprint': "That's a footprint. It's standing on my petunias.", 'trash can': "That's my trash can. He owes me a lid.", 'stick thing': 'I sell those. Four ninety-nine.', 'bent bucket': 'Somebody bit my bucket. I want that on the record.',
  'broken chair': 'That was the display model.', 'giant hat': "We don't carry that size. I checked.", 'moved statue': "Forty pounds, that statue. I'm not saying who. I'm saying how.", 'fresh print': 'Fresh. And I just raked this.',
  'garden_gnome': "That's my gnome. I want that gnome back.", 'bucket_bait': 'Those are my apples. This is costing me money.', 'boombox_silver': "I've heard the tape. I've asked him to stop.",
};
const MUTTER = ['Where did he go?', 'Dale? Dale! He does this.', 'I had him. I had him a second ago.', "I think he's behind the shed."];

/** Is half of him in anybody's picture, where a tree has his face? He counts as well: whoever sees him and shouts is right. */
const half = (g: Game, him: { joint(name: any): THREE.Object3D; object: THREE.Object3D }, men: readonly { object: THREE.Object3D }[]) => { const parts = (['chest', 'hips', 'leftUpperArm', 'rightUpperArm'] as const).map((j) => him.joint(j).getWorldPosition(new THREE.Vector3())), not = [him, him.object, ...men, ...men.map((m) => m.object), ...g.players]; return there(g).some((p) => parts.filter((q) => p.cam.inFrame(q, { seen: false }) && g.world.sees(p.cam.position, q, not)).length > 1); };
/** Between all who play: alone it is where he stands. */
const middle = (g: Game) => { const all = there(g); return all.reduce((v, p) => v.add(p.position), new THREE.Vector3()).divideScalar(all.length); };
/** Who still plays: somebody may leave a round. */
const there = (g: Game) => { const all = g.players.filter((p) => !p.gone); return all.length ? all : [...g.players]; };

export default game({
  title: 'BIG FEET, SMALL TOWN',
  subtitle: 'A Channel 6 special report',
  camera: 'betacam', style: 'station', station: '6',
  date: '1991-10-12 14:10', where: [47.4, -121.6], weather: 'hazy',
  controls: 'walk', together: 'same-screen co-op 2',
  seed: 'each run',
  actions: {
    decoy: { type: 'button', pad: 'R1', keys: 'R', label: 'Shout', phone: { icon: 'shout' } },                                      // first, so it is the large one under a thumb: it is what has to be quick
    ham: { type: 'button', pad: 'L1', keys: 'Q', label: 'Tell a joke', phone: { icon: 'M4 5H20V15.5H12L7 20V15.5H4ZM8.5 9H8.6M15.4 9H15.5M8.5 11.5C10 13.3 14 13.3 15.5 11.5' } },
    light: { type: 'button', pad: null, keys: null, label: 'Light' },
    zoom: { type: 'axis', pad: null, keys: null, label: 'Zoom' },
    nightShot: { type: 'button', pad: null, keys: null, label: 'Night shot' },
    crouch: { type: 'button', pad: null, keys: null, label: 'Crouch' },
    jump: { type: 'button', pad: null, keys: null, label: 'Jump' },
  },
  help: [
    'You are Dale. Get PROOF to 100% before the news at seven, and keep more than 100 VIEWERS.',
    'Press {ham} and play to the camera. Stand still until the crew has you.',
    'Press {decoy} and they look away. Handy, if you want to help the evidence along. Do not wear it out: one day it is true.',
  ],
  tune: {                                                     // for whoever tries it out: sliders in the pause menu's dev mode
    leave: [1, 0.2, 3, 'How fast people switch off'], hours: [1, 0.3, 3, 'How fast seven comes'], near: [3.6, 2, 8, 'Metres the crew keeps'], eyes: [0.7, 0.2, 2.5, 'Seconds to catch a faker'],
    press: [2.4, 0.6, 5, 'Seconds to press a foot'], lie: [0.24, 0.04, 0.6, 'Trust that one lie costs'], away: [1, 0.3, 2.5, 'How long they look away'], joke: [26, 4, 60, 'Seconds a joke stays old'],
    visits: [1, 0.25, 3, 'How seldom Bigfoot comes'], stays: [8, 3, 16, 'Seconds Bigfoot stays'],
  },
  about: {
    source: 'An original story. It looks like local television news and like films that pretend to be documentaries',
    plan: 'One page: Dale wants to prove that Bigfoot lives behind the garden center, and is only ever seen through the camera of the crew that runs after him (bench/briefs/5-mockumentary.md)', genre: 'Comedy adventure', perspective: 'Through the lens of a television crew that films the player',
    art: 'A Betacam on the shoulder of a cameraman, Pacific Northwest, October 1991; faces hidden as television did with people it had not asked', animation: 'Recorded movement; the wooden foot, the scarecrow and whatever is held up are moved by the game',
    audio: 'One tune, the sounds of the place as the camera hears them, and seven voices made on the computer it was built on', online: 'Rounds, ghosts and challenges with friends on 52in1.com',
    testing: 'An autopilot that plays it to the end, every challenge in four worlds by it and by people who do nothing or hold one button, and by hand with real keys', research: 'Stills of local news from the early 1990s, looked at and not copied',
    environment: 'Linux, Chrome, RTX 4070 SUPER', model: 'Anthropic, Claude Opus 5.6', effort: 'max',
    feedback: {
      testing: ['A joke can only be tested by looking at it. The autopilot said that everything was well while Dale greeted his mother with his back to the camera.'],
      engine: ['A second camera is the best thing in it: the crew films a woodpile, and his own camera in the tree films him.', 'The man who holds the camera is a character of his own. He is late, and lateness is half of comedy.'],
      prompt: ['"Channel 6 never asks" gave the game its last line.'],
    },
  },
  // with friends on 52in1, and on its title screen
  hub: {
    about: 'Dale swears that Bigfoot lives behind the garden center, and a local TV crew films all he does. Show them proof, or make some with a wooden foot, and keep people watching until seven.',
    genre: 'Adventure', tags: ['comedy', 'story', 'stealth', 'exploration', 'third-person'], color: '#2f66b0', tagline: 'A Channel 6 special report',
    goal: 'Get PROOF to 100% before seven, and keep them watching', howto: 'WASD or stick to move; E or Square to use; Q or L1 to joke; R or R1 to shout',
    controls: 'WASD or stick to move; Shift or L3 to run; E or Square to use; R or R1 to shout; Q or L1 to joke', covers: [['right behind you', 10.1], ['just trees', 7.8]], minutes: 7,
  },
  clips: {
    'right behind you': { seconds: 15 },
    'a wooden foot': { seconds: 13, challenge: 'wooden-foot' },
    'norm counts his gnomes': { seconds: 15, challenge: 'gary' },
    'good apples': { seconds: 12, challenge: 'apples' },
    'just trees': { seconds: 13, challenge: 'just-trees' },
    'every single gnome': { seconds: 19, args: { scene: 'finale', end: 'show' }, skip: 6 },
  },
  credits: ['Story, dialogue and direction: made for this programme', 'No gnomes were harmed'],
  words: {
    brief: 'A comedy that looks like a local television report of 1991, played completely straight: nobody in it knows that he is funny. The player is Dale Hutchins, a man who is sure that Bigfoot lives behind the garden center and helps the evidence along with a wooden foot. Dale is warm and sincere and says absurd things as if they were reasonable. '
      + 'Debbie, the reporter, stays professional; Gil, the cameraman, is young and tired. Norm owns the garden center and misses eleven gnomes; Marge at the till is old, dry and has seen Bigfoot often; Ellis is a forest ranger who has seen everything. They have all known each other for years. '
      + 'The jokes: Bigfoot walks past behind Dale while Dale explains that one never sees him. "Fourteen ninety-five" is the price of a gnome, 14.95 dollars. Bigfoot takes the gnome Gary and "left change": he has paid for him. "Bumped for bowling": the report is dropped for a bowling match. '
      + '"No gnomes were harmed" plays on what films say about animals. "Just trees" at the end is Dale\'s kindest lie: he keeps the secret. All day the crew answers his lies with "It\'s a tree, Dale"; at the end he says so himself, "That\'s a tree", while Bigfoot waves behind him. '
      + 'Television hides everybody\'s face, as it did with people who had not signed a form that allows it to show them, and writes their names below in large letters; Channel 6 never asks anybody. Only Bigfoot\'s face is clear: he has signed the form. "There\'s a form?" is the last thing Dale says. '
      + 'Two can play: then the second one is Norm, dry where Dale is warm, and thinking of what it costs him.',
    names: ['Dale', 'Hutchins', 'Norm', 'Pruitt', 'Marge', 'Tillery', 'Ellis', 'Debbie', 'Gil', 'Gary', 'Bigfoot', 'Pine Hollow'],
    notes: {
      'Tell a joke': 'Dale says something funny to the viewers', Shout: 'Dale points somewhere and shouts, which is mostly a lie, so that the camera crew looks away', 'FILMING HIM': 'the crew films Bigfoot and not Dale', PROOF: 'how much evidence of Bigfoot is on tape, in per cent', TRUST: 'how far the crew still believes Dale', VIEWERS: 'how many people are watching the report right now',
      'the evening': 'the last part of the game', 'the traps': 'the second part of the game', YOU: 'written beside a circle drawn round Dale: this man is the player', Me: 'he means himself', Bears: 'the animals', 'Between us': 'said in confidence, like "do not tell anybody"', CANCELLED: 'the programme has been taken off the air',
      'JUST TREES': 'the viewers at home cannot see Bigfoot, who stands behind Dale: all they see is trees', 'THEY SEE HIM': 'the viewers can see Bigfoot', 'HE HIDES': 'Bigfoot stands where nobody can see him',
    },
  },

  *build(g) {
    const act0 = Number(g.args.act ?? g.from?.act ?? 0), scene = g.args.scene ?? null;      // a scene of its own (moments.ts): then no programme runs
    g.place.gardenCentre({ at: [0, 0], facing: 180, seed: 'pine hollow', lawn: '#c08856', trees: 0, cars: false, inside: false, clutter: 0 });      // nobody ever sees its front or goes in
    g.place.trees({ at: [{ at: [6.6, 0, -15.2], height: 13, kind: 'maple', clear: 3 }, { at: [-15.4, 0, -12.6], height: 11, kind: 'birch', clear: 2.6 }, { at: [18.4, 0, -14.6], height: 11, kind: 'fir' }, { at: [-24.6, 0, -18.8], height: 9, kind: 'fir' }] as any, season: 'autumn' });
    yield;
    const woods = g.place.forest({
      size: 90, at: [0, -56], kind: 'pine', density: 0.62, hills: 0.25, mist: 0.12, undergrowth: 0.75, seed: 'pine hollow',
      paths: [TRAIL, WEST, EAST],
      clearings: [{ at: [-20, -40], radius: 5 }, { at: [19, -47], radius: 5 }, { at: [-1, -50], radius: 5 }, { at: DEN, radius: 7 }, { at: [0, -14], radius: 11 }],
    });
    yield;

    // Grass and gravel are too rough to shine. As they are in the library they do from afar, and against the sun the lawn was snow.
    g.scene.traverse((o: any) => { const m = o.material; if (m?.name === 'lawn_mown' || m?.name === 'gravel_yard') { m.roughness = 1; m.roughnessMap = null; } });

    // ---- the yard behind the shop: things to stand in front of, things to vanish behind
    const shed = g.props.add('farm_shed', { at: [13, -15], facing: 0 }); shed.traverse((o: any) => {      // it has stood there for twenty years: the roof is no longer the colour of toothpaste
      const pic = o.material?.map?.image; if (!pic?.width) return; const c = new OffscreenCanvas(pic.width, pic.height), x = c.getContext('2d')!; x.drawImage(pic, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const roof = p[i + 1]! - p[i]! > 14, grey = (p[i]! + p[i + 1]! + p[i + 2]!) / 3; for (let k = 0; k < 3; k++) p[i + k] = roof ? grey * [0.5, 0.55, 0.47][k]! : (p[i + k]! * 0.6 + grey * 0.4) * 0.74; }
      x.putImageData(d, 0, 0); o.material = o.material.clone(); o.material.map = o.material.map.clone(); o.material.map.image = c; o.material.map.needsUpdate = true;
    });
    g.props.add('potting_bench', { at: [-3.1, -6.5], facing: 0 }); g.props.add('watering_can', { at: [-4.4, -8.2], facing: 200, solid: false }); g.props.add('garden_hose', { at: [-7.4, -7.1], facing: 20, solid: false }); g.props.add('bird_feeder', { at: [-7.6, -21.3], facing: 10 });
    g.props.add('hay_bale', { at: [-12, -16], facing: 20 }); g.props.add('hay_bale', { at: [-12.4, -14.4], facing: 80 });
    g.props.add('ibc_tank', { at: [9.2, -13.4], facing: 10 }); g.props.add('oil_drum_blue', { at: [9, -11.6] });
    g.props.add('pallet', { at: [-8, -8.6], facing: 15 }); g.props.add('wheelbarrow_old', { at: [-6.2, -9.4], facing: 130 });
    g.props.add('trash_bags_pile', { at: [4.6, -7.4], facing: 180 }); g.props.add('dumpster_green', { at: [8, -8.2], facing: 0 });
    g.props.add('tyre_old', { at: [-3.4, -7.4] }); g.props.add('ladder', { at: [-5.7, -6.2], facing: 0 }); g.props.add('tarp_blue', { at: [15.6, -11.4], facing: 60 });
    g.props.add('log_seat', { at: [0.8, -51.6], facing: 70 }); g.props.add('stone_cairn', { at: [-22.6, -42] }); g.props.add('chair_plastic', { at: [-10, -11.4], facing: 200 });
    const edge = (a: number) => { const c = Math.cos(a) * 17, s = Math.sin(a) * 8.6; return Math.hypot(c, s) * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + 0.012 * Math.sin(a * 23 + 2)); };
    const gravel = (g.props.material('gravel_yard') as THREE.MeshStandardMaterial).clone(); gravel.color.setRGB(0.29, 0.248, 0.2); gravel.roughness = 1; gravel.roughnessMap = null;      // dry: the library's shines like wet stones against the sun
    const yard = laid((a) => { const k = Math.atan2(Math.sin(a) / 8.6, Math.cos(a) / 17); return edge(k); }, 1300, [40, 75, 1, 0.75, 0.55, 0.42, 0.3, 0.2, 0.1, 0, -0.12], (x, z, d) => 0.03 - 0.055 * ease(1, 0, d) + (0.03 * (lumps(x, z, 0.5) - 0.5) + 0.03 * (lumps(x, z, 0.13) - 0.5)) * ease(1.1, 0.6, d), gravel, gravel.userData.metres ?? 2);
    g.world.add(yard, { at: [0, 0, -13.6], surface: 'gravel' });
    const nursery = ['shrub_green', 'shrub_round', 'plant_potted', 'flower_pot'];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) if (row + i !== 4) g.props.add(nursery[(row * 2 + (i >> 1)) % 4]!, { at: [-19 + i * 1.25 + (row % 2) * 0.4, -7.6 - row * 1.9], facing: i * 71, solid: false });
    for (const [x, z, f] of [[-13, -21.6, 8], [-10.6, -21.9, 2], [7.4, -21.4, 355], [9.8, -21.2, 350], [12.2, -20.8, 352]] as const) g.props.add('picket_fence', { at: [x, z], facing: f });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd2621a, roughness: 0.5 }), stalk = new THREE.MeshStandardMaterial({ color: 0x5b5a2c, roughness: 0.9 });
    const gourd = new THREE.SphereGeometry(0.2, 40, 18), gp = gourd.attributes.position!;
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), k = 1 - 0.09 * Math.abs(Math.cos(Math.atan2(z, x) * 5)) , dip = 0.05 * Math.exp(-(x * x + z * z) / 0.004); gp.setXYZ(i, x * k, y * 0.78 - Math.sign(y) * dip, z * k); }
    gourd.computeVertexNormals();
    const chance = g.rng.fork('pumpkins'), bodies: THREE.BufferGeometry[] = [], stems: THREE.BufferGeometry[] = [], one = new THREE.Object3D();      // one mesh for all: many small ones cost the processor
    const stem = new THREE.CylinderGeometry(0.012, 0.022, 0.09, 7).rotateZ(0.3).translate(0, 0.16, 0);
    for (const [cx, cz, count, spread] of [[-11.6, -15.2, 9, 1.9], [4.4, -8.6, 7, 1.2], [15.4, -10, 8, 1.6], [-1.8, -7.2, 5, 0.9]] as const) for (let i = 0; i < count; i++) {
      const size = chance.range(0.75, 1.35);
      one.position.set(cx + chance.range(-spread, spread), 0.15 * size, cz + chance.range(-spread, spread) * 0.7); one.scale.setScalar(size); one.rotation.y = chance.range(0, 6); one.updateMatrix();
      bodies.push(gourd.clone().applyMatrix4(one.matrix)); stems.push(stem.clone().applyMatrix4(one.matrix));
    }
    g.world.add(new THREE.Mesh(mergeGeometries(bodies)!, skin), { at: [0, 0.03, 0], solid: false }); g.world.add(new THREE.Mesh(mergeGeometries(stems)!, stalk), { at: [0, 0.03, 0], solid: false });
    const board = g.props.add('sign_hand_painted', { at: [-4.6, -17.6], facing: 168 });
    { const c = new OffscreenCanvas(552, 300), x = c.getContext('2d')!; x.fillStyle = '#e9e2cc'; x.fillRect(0, 0, 552, 300); for (const [text, y, size, color] of [['GNOMES', 92, 108, '#8c1f16'], ['$14.95', 188, 112, '#1c2619'], ['we count them', 266, 62, '#1c2619']] as const) for (const [dx, dy] of [[-3, -2], [3, -2], [-3, 2], [3, 2], [0, 0]] as const) write(x, text, 276 + dx, y + dy, { size, face: 'hand', align: 'center', color, edge: 'none' });      // a broad brush
      const paint = new THREE.CanvasTexture(c as any); paint.colorSpace = THREE.SRGBColorSpace; const front = new THREE.Mesh(new THREE.PlaneGeometry(0.925, 0.51), new THREE.MeshStandardMaterial({ map: paint, roughness: 0.85 })); front.position.set(0.01, 1.064, 0.0745); front.userData.solid = false; board.add(front); }

    g.sound.ambience('forest_day');
    let mate: (typeof g.players)[number] | null = g.players[1] ?? null;          // whoever plays Norm, as long as he is there
    mate?.walk({ at: [-3.4, -11.4], facing: 180, as: 'man_diamond_sweater', name: 'Norm', voice: 'man_gravel', speed: 1.9, run: 4.4 });
    g.player.walk({ at: [-2, -12], facing: 180, as: 'man_checked_shirt', name: 'Dale', voice: 'man', speed: 1.9, run: 4.4 });
    let dale = g.player.person!;

    let norm = mate?.person ?? g.people.add('man_diamond_sweater', { at: [-7.6, -10.8], facing: 90, name: 'Norm', voice: 'man_gravel', doing: 'arms_folded' });
    const marge = g.people.add('woman_long_cardigan', { at: [6.2, -10.4], facing: 330, name: 'Marge', voice: 'old_woman', doing: 'smoke' });
    const ellis = g.people.add('ranger', { at: [9, 16], facing: 180, name: 'Ellis', voice: 'pilot', doing: 'hands_in_pockets' });
    const deb = g.people.add('woman_brown_jacket', { at: [-1.4, -10.4], facing: 0, name: 'Debbie', voice: 'woman_reporter' }); deb.hold('microphone');
    deb.holding()?.traverse((o: any) => { if (o.material?.name === 'flag') { o.scale.setScalar(0.76); o.position.y += 0.059 * 0.24; } });      // a small station: its box is not to be the brightest thing in the picture
    const foot = g.people.add('creature_ape', { at: [-30, -60] });
    const men = g.players.map((p) => p.person!), wood = new Map(men.map((m) => { const foot = woodenFoot(g.props.material('plywood')); foot.visible = false; g.world.add(foot, { at: [0, -5, 0], solid: false }); return [m, foot]; }));

    const s = {
      woods, dale, norm, marge, ellis, deb, foot, wood,
      men, act: act0, viewers: g.from ? Math.max(act0 === 3 ? 300 : 280, g.from.viewers ?? 0) : START, proof: g.from?.proof ?? 0, strikes: 0, trust: 1, minutes: 14 * 60 + 10, rate: 0, live: false, insert: '' as '' | 'thing' | 'man', steps: null as null | number, reach: 2.4, tells: false, out: 0, joked: false, shouts: 0, told: 0, ring: false, you: scene ? 0 : -9, asks: false, crow: false,
      busy: true, lost: 0, seen: true, front: true, sees: new Map(men.map((m) => [m, true])), score: 0, fresh: 1, noise: 0, warned: false, finale: false,
      ape: null as null | ReturnType<typeof foot.appear>, real: 0, sighted: 0, taped: false, mudTold: 0, asking: null as null | { ids: string[]; at: number }, muttered: 0, mutterIndex: 0, apeInShot: 0, taught: false, tapped: 0, /** Where he was last seen, and until when whoever points there has not lied. */ last: new THREE.Vector3(), honest: 0, /** When he was told of the button. */ hint: -9, enough: false,
      signs: [] as Sign[], muds: [] as Mud[], shown: 0, faked: 0,
      carry: new Map<unknown, string>(), items: [] as Item[], traps: [] as Trap[], alarm: null as null | Trap, checked: 0,
      target: null as null | THREE.Vector3, targetName: '', mark: null as null | THREE.Object3D, beams: new Map<unknown, THREE.Vector3>(), talked: {} as Record<string, boolean>, claim: '', hamIndex: 0,
      print: 0, footage: 0, showing: 0, called: false, walks: false, tree: null as null | { eye: XYZ; at: XYZ }, stamping: new Map<unknown, number>(), shows: null as null | typeof dale, offers: null as null | { who: typeof dale; held: THREE.Object3D; from: number; until: number },
      fakeRisk: new Map<unknown, number>(), hamHot: 0, decoyHot: 0, normIndex: 0, calls: 0, tapes: 0, /** The crew has eyes for Bigfoot only. */ onHim: false, /** When a cut has put the crew on a side of its own. */ sided: 0, /** Whoever has a microphone has been told. */ mic: false, gnomes: [] as THREE.Object3D[], botDecoy: 0,
    };

    // ---- the crews: one that films both of them, or online one for each. What is said to `g.cam` in nobody's name is said to both.
    const two = !!mate && g.play.online, here = () => (two ? g.player.position : middle(g)), played = (m: typeof dale) => g.players.find((p) => !p.gone && p.person === m) ?? null, ofHim = (m: typeof dale) => (played(m) ?? g.player).cam;
    /** Everybody is filmed as he goes about his business. */
    const everyday = (o: { distance?: number; side?: 'behind' | 'front' } = {}) => g.cam.film((two ? there(g) : played(dale) ? dale : norm) as any, { style: 'documentary', distance: g.tune.near!, ...o });
    /** A scene is for everybody: begun in nobody's name, its cuts and its questions go to every crew and every screen. What `use` begins is in the name of whoever has pressed. */
    const scenes: (() => Generator<any, any, any>)[] = []; g.run(function* () { for (;;) { yield () => scenes.length > 0; for (const f of scenes.splice(0)) g.run(f); } });

    // ---- readings. In a moment there is one thing to do and so long for it, and nothing else stands in the picture.
    const brief = g.challenge ? moments[g.challenge]!.seconds ?? 0 : 0, short = brief > 0 && brief <= 15;
    if (g.challenge === 'more-viewers') g.ui.gauge('viewers', () => `+${Math.max(0, Math.round(s.viewers - START))}`, { label: 'VIEWERS' });      // with a plus: what counts here are the new ones
    else g.ui.gauge('viewers', () => s.act === 0 || short ? null : Math.round(s.viewers), { label: 'VIEWERS', warn: (v) => v < 160, flash: 12 });
    g.ui.gauge('proof', () => s.act === 0 || short ? null : `${Math.round(s.proof)}%`, { label: 'PROOF', flash: 3 });
    g.ui.gauge('trust', () => s.act === 0 || short || s.trust > 0.97 ? null : s.trust, { label: 'TRUST', bar: true, warn: (v) => v < 0.25 });
    g.ui.draw((c, _, all) => {                                     // in the upper right corner, in a window of any shape
      const free = g.round && s.act ? g.ui.room(210, 118, 'tr') : null, edge = free ? free.x + 208 : all.right - 2, top = free ? free.y : all.top;      // with friends 52in1's scores may lie in that corner
      if (s.act === 0) return; if (g.time < s.you + (s.mark ? 9 : 2.4) && !g.demo) { const age = g.time - s.you; if (age < 2.4 && !g.tries && (two || !mate)) ring(c, all, age, (two ? g.player.person! : s.dale).position, 1.86, 'YOU'); if (s.mark) ring(c, all, age - (g.tries ? 0 : 0.5), s.mark.position, 0.5, 'GARY'); }      // who he is he knows the second time; where Gary stands he has to see each time, and no line may lie on him
      if (brief) { const left = Math.max(0, Math.ceil(brief - g.time)); write(c, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, edge, top + 34, { size: short ? 40 : 30, align: 'right', face: 'broadcast', color: left <= 5 ? '#ffd23a' : '#ffffff' }); }
      else write(c, g.clock(s.minutes), edge, top + 30, { size: 27, align: 'right', face: 'broadcast', color: s.minutes > 18 * 60 + 50 ? '#ffd23a' : '#ffffff' });
      if (!s.busy && !short && !s.live) {
        const good = s.seen && s.score > 0.5 && s.front;
        write(c, s.onHim ? 'FILMING HIM' : s.lost > 0.5 ? 'CREW LOST YOU' : good ? 'GOOD SHOT' : 'FILMING YOU', edge, top + 60, { size: 23, align: 'right', face: 'broadcast', color: s.onHim || good ? '#a8f08c' : s.lost > 0.5 ? '#ff7a5a' : '#ffffff' });
      }
      if (s.steps !== null && !s.busy) {               // before the lens, with somebody behind him: does one see that one?
        const shows = s.showing > (s.live ? 0.4 : 0.7), good = shows !== s.live; write(c, shows ? 'THEY SEE HIM' : s.live ? 'JUST TREES' : 'HE HIDES', edge, top + (short ? 72 : 60), { size: 25, align: 'right', face: 'broadcast', color: good ? '#a8f08c' : s.live ? '#ff7a5a' : '#ffffff' });
      }
      const arrow = (goal: THREE.Vector3, name: string, y: number, ink: string) => {      // it shows which way to push the stick
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(g.cam.quaternion), to = goal.clone().sub(here());
        const metres = Math.hypot(to.x, to.z), a = Math.atan2(to.x, -to.z) - Math.atan2(f.x, -f.z);
        const text = `${name} ${Math.round(metres * 3.28)} FT`;
        const w = write(c, text, edge, y, { size: 23, align: 'right', face: 'broadcast', color: ink });
        c.save(); c.translate(edge - w - 18, y - 8); c.rotate(a); c.fillStyle = '#101010';
        for (const [k, color] of [[1.25, '#101010'], [1, ink]] as const) {
          c.fillStyle = color; c.beginPath(); c.moveTo(0, -11 * k); c.lineTo(8.5 * k, 8 * k); c.lineTo(0, 4 * k); c.lineTo(-8.5 * k, 8 * k); c.closePath(); c.fill();
        }
        c.restore();
      };
      if (s.busy || s.live || s.onHim) return;
      const goal = two ? next(g, s, g.player) : s.target && { at: s.target, name: s.targetName }; if (goal) arrow(goal.at, goal.name, top + (short ? 66 : 90), '#ffd23a');
      const mud = s.act === 1 && s.mudTold && s.muds.filter((m) => !m.done).sort((a, b) => a.point.distanceTo(here()) - b.point.distanceTo(here()))[0];
      if (mud) { c.globalAlpha = Math.min(1, 0.17 + Math.max(0, g.time - s.mudTold - 0.5) * 3); arrow(mud.point, 'MUD', top + 118, '#d8b48a'); c.globalAlpha = 1; }      // it fades in: whatever stood there has made room by then
    }, { every: 0.1, whole: true });

    /** With the pen of the sports people: this one is you, and that one is what you want. */
    const ring = (c: OffscreenCanvasRenderingContext2D, all: { width: number; height: number; left: number; right: number; top: number }, age: number, at: THREE.Vector3, high: number, label: string) => {
      const hip = g.cam.onScreen(at.clone().setY(at.y + high / 2)), top = g.cam.onScreen(at.clone().setY(at.y + high)); if (!hip || !top || age <= 0) return;
      const tall = (hip.y - top.y) * all.height * 1.12, near = tall > all.height * 0.42, x = hip.x * all.width, h = near ? all.height * 0.21 : Math.max(26, tall), y = near ? top.y * all.height + h * 0.8 : hip.y * all.height, w = near ? h * 0.85 : Math.max(18, h * 0.42), drawn = Math.min(1, age / 0.45);
      c.save(); c.lineCap = 'round'; for (const [ink, wide] of [['#101010', 7.5], ['#ffe23a', 4.2]] as const) { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); for (let i = 0; i <= 46 * drawn; i++) { const a = -1.1 + (i / 46) * 6.75, k = 1 + 0.035 * Math.sin(a * 2 + 1) + i * 0.0014; const px = x + Math.cos(a) * w * k, py = y + Math.sin(a) * h * k; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.stroke(); } c.restore();
      if (drawn === 1) write(c, label, Math.min(all.right - 60, x + w * 1.15), y - h * 0.72 > all.top + 135 || x + w * 1.15 < all.right - (short ? 190 : 380) ? Math.max(all.top + 40, y - h * 0.72) : Math.max(all.top + 150, y + h * 0.75), { size: 34, face: 'hand', color: '#ffe23a', edge: 'ring' });
    };
    const like = (n: number) => { s.viewers = Math.max(0, Math.min(999, s.viewers + n)); if (Math.abs(n) >= 12) g.log(n > 0 ? 'viewers up' : 'viewers down', Math.round(n), 'to', Math.round(s.viewers)); };
    const prove = (n: number) => {
      s.proof = Math.max(0, Math.min(100, s.proof + n)); g.log('proof', Math.round(n), 'to', Math.round(s.proof));
      if (s.proof >= NEED && !s.enough && !g.challenge && !scene && !s.finale) { s.enough = true; g.after(2.5, () => { if (s.checked < 3 && !g.over) g.ui.tell('That is PROOF enough. Now keep them watching until seven.', { seconds: 6 }); }); }
    };
    const free = () => !s.busy && !g.over;
    const freeze = (on: boolean) => { for (const p of g.players) p.frozen = on; if (!on && mate && !played(dale)) dale.follow(norm, { distance: 2.6 }); };
    /** Metres from a place to whoever is nearest to it. */
    const far = (at: THREE.Vector3) => Math.min(...there(g).map((p) => p.position.distanceTo(at)));

    /** A question; remembers what can be answered, for the autopilot. */
    const ask = (question: string, answers: Record<string, string>, o: { seconds: number }) => { const pick = g.ui.ask(question, answers, o); s.asking = { ids: Object.keys(answers), at: g.time + 1.2 }; return pick; };

    /** Does he look that way? Whoever stands there is in his way when he goes on. */
    const ahead = (at: THREE.Vector3) => { const a = (dale.heading * Math.PI) / 180; return (at.x - dale.position.x) * Math.sin(a) - (at.z - dale.position.z) * Math.cos(a) > 0; };
    // ---- showing something to the camera
    function* show(thing: THREE.Object3D, worth: number, talk: () => unknown, by = dale) {
      s.busy = true; freeze(true); g.ui.tell(''); if (two) for (const p of there(g)) if (p.person !== by) p.cam.cut(() => p.cam.film(by, { style: 'documentary', distance: 3 }));      // the other crew cuts to him
      if (!s.sees.get(by)) {
        yield by === dale ? dale.say('Guys? Guys! Over here!', { loud: true, must: true }) : norm.say('Over here. Bring the camera.', { loud: true, must: true });
        const until = g.time + 7; yield () => s.sees.get(by) || g.time > until;
      }
      const size = new THREE.Box3().setFromObject(thing).getSize(new THREE.Vector3()), low = size.y < 0.6; by.lookAt(thing); if (low) by.act('crouch_talk', { loop: true }); else { by.pointAt(thing, { seconds: 2 }); g.after(2.1, () => { if (s.busy) by.act('present'); }); }
      g.cam.attend(thing, { seconds: 4.4, shot: 'close', delay: 0.25 });
      // What lies on the ground is nothing from five metres away. So they do it as the news does: the thing from above, and then the expert behind it. In the wood they go nearer, for the grass is high.
      const up = new THREE.Vector3(0, 1, 0), p = thing.position, around = (turns: number[], away: number, high: number, clear: THREE.Vector3, to: THREE.Vector3) =>
        turns.map((turn) => p.clone().addScaledVector(to.clone().applyAxisAngle(up, turn), away).setY(p.y + high)).find((q) => !woods.trees.some((w) => Math.hypot(w.position.x - q.x, w.position.z - q.z) < w.radius + 0.5) && g.world.sees(q, clear) && g.world.sees(q, p.clone().setY(p.y + Math.max(0.35, size.y + 0.1))));
      if (low) g.run(function* () {
        const who = g.players.find((q) => q.person === by), to = by.position.clone().sub(p).setY(0); if (!who || to.length() < 0.3) return; to.normalize();
        const front = new THREE.Vector3(0, 0, 1).applyQuaternion(thing.quaternion), shows = (turn: number) => to.clone().applyAxisAngle(up, turn).dot(front);      // a radio from behind is a box
        /** The other man, where somebody plays only one of the two: beside the expert, not before what he shows. */
        const aside = () => { if (mate && !played(dale) && by !== dale) { put(dale, [p.x + to.x * 1.5 - to.z * 0.95, p.z + to.z * 1.5 + to.x * 0.95]); dale.face(thing); dale.lookAt(thing); } };
        yield 1.1; const above = around(thing.userData.sown ? [2.4, -2.4, 1.7, -1.7, 3.1] : [2.4, -2.4, 1.5, -1.5, 3.1, 0.9, -0.9].sort((a, b) => shows(b) - shows(a)), 0.55 + size.y, 1 + size.y * 0.6, p.clone().setY(p.y + size.y + 0.12), to); if (!s.busy) return;
        if (above) { s.insert = 'thing'; g.cam.cut(() => { aside(); g.cam.tripod([above.x, above.y, above.z], [p.x, p.y + size.y * 0.5, p.z]); g.cam.zoom(1.2, { snap: true }); }); }
        yield 2; if (!s.busy) return; const yard = p.z > -22.6, at = p.clone().addScaledVector(to, 0.8), lens = around([Math.PI, 2.6, -2.6, 2, -2], yard ? 2.3 : 1.75, yard ? 0.95 : 1.12, at.clone().setY(at.y + 0.75), to);
        if (!lens) { s.insert = 'man'; g.cam.cut(() => g.cam.film(by, { style: 'documentary', distance: 2.4, side: 'front' })); return; }
        s.insert = 'thing'; g.cam.cut(() => { if (by.position.distanceTo(p) > 1.05) { who.warp([at.x, at.z], p); by.act('crouch_talk', { loop: true }); } g.cam.tripod([lens.x, lens.y, lens.z], [p.x + to.x * 0.5, p.y + (yard ? 0.14 : 0.4), p.z + to.z * 0.5]); g.cam.zoom(1, { snap: true }); by.lookAt(lens); if (s.act === 3) g.cam.lampObject.level = 0.3; });
      });
      const since = g.time; let sum = 0, n = 0; const meter = g.every(0.1, () => { const a = g.cam.shot(by).score, b = g.cam.shot(thing); sum += Math.max(a, b.seen ? 0.85 : 0); n++; });
      yield talk(); yield () => g.time > since + (low ? 5 : 4.2); meter.stop();
      const q = n ? Math.min(1, sum / n * 1.25) : 0;
      prove(worth * (0.45 + 0.55 * q)); like(12 + 24 * q);
      g.input.rumble({ strong: 0.2, weak: 0.5, seconds: 0.15 });
      if (low) by.stop(); by.lookAt(null); if (s.act === 3) g.cam.lampObject.level = LAMP; const was = s.insert, side = s.target && ahead(s.target) ? 'behind' as const : 'front' as const; s.insert = ''; if (was === 'thing' || two) refilm(side); else if (was) everyday({ side }); freeze(false); s.busy = false; s.told++;
    }

    // ---- act one: signs under Dale's cones, and soft mud for whoever has a wooden foot
    type Sign = { thing: THREE.Object3D; done: boolean; name: string };
    type Mud = { at: XZ; done: boolean; rest: number; point: THREE.Vector3 };
    const dirt = (g.props.material('sand_packed') as THREE.MeshStandardMaterial).clone(); dirt.color.setRGB(0.105, 0.072, 0.048); dirt.roughness = 0.62; dirt.roughnessMap = null;
    const clods = (x: number, z: number) => 0.022 * (lumps(x, z, 0.27) - 0.5) + 0.017 * (lumps(x + 7, z - 5, 0.09) - 0.5);
    const wet = dirt.clone(); wet.vertexColors = true; wet.color.setRGB(0.135, 0.1, 0.072); wet.roughness = 0.85; const pebble = new THREE.MeshStandardMaterial({ color: 0x6f665a, roughness: 1 });
    /** Earth with that foot in it: a pit with a rim, dark where it is wet. `under`: how the ground slopes. */
    const print = (under: (x: number, z: number) => number = () => 0) => {
      const rim = (a: number) => 0.45 + 0.05 * Math.sin(a * 3 + 2) + 0.03 * Math.sin(a * 7 + 1) + 0.05 * (lumps(Math.cos(a) * 3, Math.sin(a) * 3, 0.4) - 0.5), rough = (x: number, z: number) => clods(x * 1.6, z * 1.6) * 1.1 + 0.007 * (lumps(x, z, 0.045) - 0.5);
      const it = laid(rim, 170, [...Array(37).keys()].map((i) => 0.4 - i * 0.0122), (x, z, d) => { const f = sole(x, z); return 0.034 - 0.05 * ease(0.27, -0.03, d) + rough(x, z) * (0.25 + 0.75 * ease(0.01, 0.05, f)) - 0.028 * ease(0.005, -0.016, f) + 0.008 * Math.exp(-(((f - 0.015) / 0.011) ** 2)) * (0.5 + lumps(x, z, 0.06)) + under(x, z); }, wet, 0.7,
        (x, z) => (1 - 0.6 * ease(0.004, -0.014, sole(x, z))) * (0.62 + 0.7 * lumps(x, z, 0.035)) * (1 + 0.6 * ease(0.2, 0.42, Math.hypot(x, z))));
      // Crumbs and pebbles, as nobody sweeps where he has dug.
      const q = new THREE.Object3D(), bits: THREE.BufferGeometry[] = [], one = new THREE.IcosahedronGeometry(1, 0), r = g.rng.fork(`crumbs ${s.signs.length} ${s.muds.length}`);
      for (let i = 0; i < 110; i++) { const a = r.range(0, 6.283), d = Math.sqrt(r.range(0.05, 1)) * (rim(a) + 0.05), x = Math.cos(a) * d, z = Math.sin(a) * d, size = r.range(0.003, 0.0095); if (sole(x, z) < 0.012) continue; q.position.set(x, 0.034 - 0.05 * ease(0.27, -0.03, rim(a) - d) + rough(x, z) + under(x, z) + size * 0.4, z); if (d > rim(a) - 0.1) q.position.y = size * 0.5 + under(x, z); q.scale.set(size * r.range(0.8, 1.5), size * r.range(0.5, 0.9), size); q.rotation.set(r.range(0, 3), r.range(0, 3), 0); q.updateMatrix(); bits.push(one.clone().applyMatrix4(q.matrix)); }
      const crumbs = new THREE.Mesh(mergeGeometries(bits)!, pebble); crumbs.castShadow = false; it.add(crumbs);
      it.userData.sown = true; return it;
    };
    const sign = (id: string, at: XZ, facing: number, name: string, worth: number, talk: () => unknown, cone: XZ | null = [at[0] + 0.7, at[1] + 0.4]) => {
      const floor = g.world.ground(at[0], at[1]).y, thing = id === 'print' ? g.world.add(print(), { at: [at[0], floor, at[1]], facing, solid: false, surface: 'mud' }) : g.props.add(id, { at: [at[0], floor, at[1]], facing, scale: id === 'wool_hat' ? 2.3 : 1 }); if (id === 'statue_mary') thing.traverse((o: any) => { if (o.isMesh) { o.material = o.material.clone(); o.material.roughness = 1; o.material.roughnessMap = null; o.material.color.multiplyScalar(0.62); } });      // she has been out in the rain
      if (cone) g.props.add('traffic_cone', { at: cone, solid: false });
      const it: Sign = { thing, done: false, name }; s.signs.push(it);
      g.player.usable(thing, { label: `Show the ${name}`, reach: 2.4, when: () => !it.done && s.act === 1 && free(), use(who) { it.done = s.busy = true; s.shown++; g.log('sign', name); scenes.push(() => show(thing, worth, who === mate ? () => norm.say(NORM[name]!) : talk, who.person!)); } });
    };
    const signs = () => {
      sign('print', [-8.6, -14.6], 330, 'footprint', 15, () => dale.say('Size twenty-two. Now, I called the shoe store. They haven\'t sold one.'));
      const more = g.rng.shuffle([
        () => sign('trash_can_rusty', [3.4, -17.5], 140, 'trash can', 9, () => dale.say('He took the lid off. A raccoon wouldn\'t take the lid off. That\'s manners.')),
        () => sign('twig_figure', [-6.4, -30.5], 90, 'stick thing', 13, () => dale.say('This is either a warning, or a coat rack.')),
        () => sign('bucket_metal', [7.6, -23.5], 0, 'bent bucket', 10, () => dale.say('That\'s a tooth mark. Or my truck. But probably a tooth.')),
        () => sign('chair_broken', [-15.6, -24.5], 40, 'broken chair', 11, () => dale.say('He sat down. For the chair, that was the end of it.')),
        () => sign('wool_hat', [3.6, -34.4], 10, 'giant hat', 12, () => dale.say('Would not fit a normal head. I tried it on. Don\'t use that.')),
        () => sign('statue_mary', [10.4, -20.4], 250, 'moved statue', 10, () => dale.say('Yesterday she was facing the parking lot. Now she\'s facing the woods. Think about it.')),
      ]);
      for (const m of more.slice(0, 4)) m();
      for (const at of [[16.2, -18.2], g.rng.pick([[-14.4, -18], [-9.4, -27.6]] as XZ[])] as XZ[]) mud(at);
    };
    /** Where nobody sees it: under the shirt, down the trousers, one does not ask. */
    const away = (who: typeof dale) => { s.stamping.delete(who); };
    /** Soft ground that takes a wooden foot. */
    const mud = (at: XZ) => {
      // Clods and puddles: where it lies low it is wet. The ground under it is hardly ever level, so it follows that.
      const y0 = woodsY(at), slope = [[-1.4, 0], [1.4, 0], [0, -1.4], [0, 1.4]].map(([x, z]) => woodsY([at[0] + x!, at[1] + z!]) - y0) as [number, number, number, number], under = (x: number, z: number) => (x < 0 ? (slope[0] * -x) / 1.4 : (slope[1] * x) / 1.4) + (z < 0 ? (slope[2] * -z) / 1.4 : (slope[3] * z) / 1.4);
      const patch = laid((a) => 1.12 + 0.17 * Math.sin(a * 3 + at[0]) + 0.1 * Math.sin(a * 5), 90, [18, 36, 52, 66, 78, 88, 0.1, 0.05, 0, -0.07], (x, z, d) => 0.022 - 0.045 * ease(0.34, -0.04, d) + clods(x + at[0], z + at[1]) * (0.3 + 0.7 * ease(0.25, 0.55, Math.hypot(x, z))) + under(x, z), dirt, 1.4);
      g.world.add(patch, { at: [at[0], y0, at[1]], solid: false, surface: 'mud' });
      const it: Mud = { at, done: false, rest: 0, point: new THREE.Vector3(at[0], woodsY(at), at[1]) }; s.muds.push(it);
      // The print is there from the beginning, and shown when he has pressed it: with friends every copy has the same one then.
      const turn = g.rng.range(0, 360), c = Math.cos((turn * Math.PI) / 180), d = Math.sin((turn * Math.PI) / 180), thing = g.world.add(print((x, z) => under(-x * c + z * d, -x * d - z * c)), { at: [at[0], y0 + 0.02, at[1]], facing: turn, solid: false, surface: 'mud' }); thing.visible = false;
      g.player.usable(it.point, {
        label: 'Press the wooden foot', hold: g.tune.press, reach: 2.2, when: () => !it.done && s.act === 1 && g.time > it.rest && free(),
        use(who) {
          it.done = true; s.faked++; s.print = 1; away(who.person!); s.fakeRisk.clear(); g.log('faked a print'); g.sound.play('step_mud');
          thing.visible = true;
          const fresh: Sign = { thing, done: false, name: 'fresh print' }; s.signs.push(fresh);
          g.player.usable(thing, { label: 'Discover the fresh print', reach: 2.4, when: () => !fresh.done && s.act === 1 && free(), use(who) {
            fresh.done = s.busy = true; s.shown++; scenes.push(() => show(thing, 17, () => who === mate ? norm.say(NORM[fresh.name]!) : dale.say(s.faked > 1 ? 'Another one! Boy, he gets around.' : 'Well, would you look at that. Fresh. Still damp, even.'), who.person!));
          } });
          g.ui.tell('Nobody saw that. Now let the crew find you, and discover it.');
        },
      });
      return it;
    };
    const woodsY = (at: XZ) => g.world.ground(at[0], at[1]).y;

    const caught = (by = dale) => {
      s.fakeRisk.clear(); s.strikes++; s.busy = true; by.stop(); away(by); s.shows = by; const lens = ofHim(by).position.clone(); by.face(lens); by.lookAt(lens); if (two) for (const p of there(g)) if (p.person !== by) p.cam.cut(() => p.cam.film(by, { style: 'documentary', distance: 3 })); freeze(true); g.log('caught faking', s.strikes);
      const mud = s.muds.find((m) => !m.done && m.point.distanceTo(by.position) < 3); if (mud) mud.rest = g.time + 6;
      g.ui.banner(`CAUGHT ON CAMERA - ${s.strikes} OF ${STRIKES}`, { color: 'red', seconds: 1.7 }); g.input.rumble({ strong: 0.8, weak: 0.4, seconds: 0.3 });
      like(40 / s.strikes); prove(-10);
      g.run(function* () {
        if (s.strikes < 3 && by !== dale) { yield g.sound.speak(s.strikes > 1 ? "That's the wooden foot again, Norm." : 'Norm? Is that a foot?', reporter); yield norm.say(s.strikes > 1 ? "I'm only holding it for Dale." : "It's a sample."); }
        else if (s.strikes === 1) { yield g.sound.speak('Dale? What\'s that in your hand?', reporter); yield dale.say('This? This is a different foot.'); }
        else if (s.strikes === 2) { yield g.sound.speak('Dale, that is the wooden foot again.', reporter); yield dale.say('I was comparing. It\'s called science.'); }
        else {
          yield g.sound.speak('We\'re going to have to use that, Dale.', reporter); yield dale.say('Yeah. I figured.', { mood: 'sad' });
          g.end({ won: false, title: 'LOCAL MAN OWNS WOODEN FOOT', lines: ['It did lead the news, though.', 'Caught faking three times', `Viewers ${Math.round(s.viewers)}, proof ${Math.round(s.proof)}%`] });
        }
        s.shows = null; away(by); by.lookAt(null); if (two) refilm(); freeze(false); s.busy = false;
      });
    };

    // ---- the two verbs
    const gesture = (name: string, o?: { seconds?: number }, who = dale) => { g.after(0.75, () => { if (!s.busy && who.speed < 0.3) who.act(name, o); }); };
    const HAM: (() => { done: boolean })[] = [
      () => { gesture('wave'); return dale.say('Hi, Mom. Still out here.'); },
      () => { gesture('present'); return dale.say('Nature. You can\'t put a price on it. Norm does.'); },
      () => { gesture('scratch_head'); return dale.say('I\'m not saying he\'s my friend. I\'m saying he waves.'); },
      () => { gesture('point'); return dale.say('My ex-wife said it was him or her. And he was here first.'); },
      () => { gesture('nod'); return dale.say('People ask, Dale, are you an expert? And I say, who else is there?'); },
      () => { gesture('shrug'); return dale.say('Eight feet tall, and nobody\'s ever helped him move a couch.'); },
      () => { gesture('look_around'); return dale.say('You don\'t find him. He lets you walk around until dinner.'); },
      () => { gesture('arms_folded', { seconds: 3 }); return dale.say('I took a week off for this. From what is none of your business.'); },
      () => { gesture('laugh'); return dale.say('You can smell him sometimes. Like a wet couch. With opinions.'); },
      () => { gesture('present'); return dale.say('They laughed at the guy with the round earth, too.'); },
      () => { gesture('shrug'); return dale.say('They blur my face on this. So now I know how he feels.'); },
    ];
    const NIGHT: typeof HAM = [
      () => { gesture('shiver', { seconds: 3 }); return dale.say('I\'m not cold. This is alertness.'); },
      () => { gesture('look_around'); return dale.say('[whisper] He can see us. He\'s probably thinking, who brought the lady.'); },
      () => { gesture('point'); return dale.say('That\'s an owl. Or a guy doing an owl. Out here you never know.'); },
      () => { gesture('nod'); return dale.say('If I don\'t come back, the truck needs a new battery.'); },
      () => { gesture('present'); return dale.say('People say it\'s dark. It\'s not dark. It\'s just not lit.'); },
      () => { gesture('shrug'); return dale.say('My mother is watching this. So I can\'t say what I think of Norm.'); },
    ];
    const mom = HAM[0]!; g.rng.shuffle(HAM); g.rng.shuffle(NIGHT); if (scene === 'norm') HAM.unshift(mom);
    const DRY: [string, string][] = [['arms_folded', 'Open nine to five. Closed when it howls.'], ['present', 'No comment. The comment is, ten percent off mulch.'], ['shrug', "Dale is my best customer. He's never bought anything."], ['nod', "I've seen strange things in this yard. Most of them were Dale."], ['scratch_head', 'If he wants a gnome, he can pay for a gnome.'], ['arms_folded', 'This is the smile.'], ['shrug', 'I told them, no face. So they wrote my name under it.']];
    const DARK: [string, string][] = [['shiver', 'I have a store to open in the morning.'], ['present', 'I brought the good flashlight. Nobody gets the good flashlight.'], ['shrug', "It's not the dark I mind. It's the company."]];
    if (mate) { g.rng.shuffle(DRY); g.rng.shuffle(DARK); }
    const ham = (by = dale) => {
      s.hamHot = g.time + 3.4; const lens = ofHim(by).position.clone(), off = Math.abs((((Math.atan2(lens.x - by.position.x, by.position.z - lens.z) * 180) / Math.PI - by.heading + 900) % 360) - 180), turns = off > 45 ? 0.45 : 0.05;      // nobody tells a joke with his back to the people
      by.face(lens); by.lookAt(lens); g.after(3.4, () => { if (!s.busy) by.lookAt(null); });
      const fresh = s.fresh; s.fresh = Math.max(0.15, s.fresh - 0.6);
      if (!s.sees.get(by)) { like(-8); g.sound.speak('Dale? Where did he go?', crew); g.ui.tell('The crew has to see you first.'); return; }
      s.joked = true; const jokes = s.act === 3 ? NIGHT : HAM, dry = s.act === 3 ? DARK : DRY; g.after(turns, () => { if (s.busy) return; if (by === dale) jokes[s.hamIndex++ % jokes.length]!(); else { const [how, line] = dry[s.normIndex++ % dry.length]!; gesture(how, { seconds: 3 }, norm); norm.say(line); } });
      let sum = 0, n = 0; const m = g.every(0.1, () => { if (g.time < s.hamHot - 3.4 + turns) return; sum += g.cam.shot(by).score; n++; });
      g.after(2 + turns, () => { m.stop(); const q = Math.min(1, (sum / Math.max(1, n)) * 1.3); like(Math.max(3, 34 * q * fresh)); g.input.rumble({ strong: 0.1, weak: 0.4, seconds: 0.12 }); if (fresh < 0.4 && !g.tries) g.ui.tell('Give it a rest between jokes. They work better fresh.'); });
    };
    /** The day he does not lie: new words every time, and new ones from the man behind the camera. */
    const SCARED = { loud: true, mood: 'scared', must: true } as const, CALLS = [() => dale.say('There! Behind you! No, behind me!', SCARED), () => dale.say('It\'s him! I swear on my truck!', SCARED), () => dale.say('There! That\'s the guy! That\'s the guy!', SCARED), () => dale.say('Over there! And this time I mean it!', SCARED)];
    const TAPES = [() => g.sound.speak('I got it. I think I got it.', crew), () => g.sound.speak('That\'s not a tree, Dale.', crew), () => g.sound.speak('He looked at me. Dale, he looked at me.', crew), () => g.sound.speak('I was filming my shoes. No. No, I got him.', crew)], onTape = () => { TAPES[s.tapes++ % TAPES.length]!(); };
    /** Is he really there, for the crew to turn to? */
    const near = () => { const f = s.ape; return !s.taped && (s.walks ? s.apeInShot > 0 || g.cam.maySee(foot.position.clone().setY(foot.position.y + 1.6)) : !!f && (f.state === 'shows' || s.apeInShot > 0 || (f.state === 'goes' && s.real > g.time))); };
    const decoy = (by = dale) => {
      s.decoyHot = g.time + 3; s.hamHot = Math.max(s.hamHot, g.time + 2);
      // They have him on tape already and he still stands there, or he has gone this very moment: whoever shouts then has not lied. They look, and that is all.
      const still = s.apeInShot > 0; if (!near() && (still || g.time < s.honest)) {
        const at = still ? foot : s.last.clone().setY(s.last.y + 1.5); s.called = true; s.noise = g.time + 5; g.log(still ? 'they have him already' : 'he has just gone'); by.pointAt(at, { seconds: 3 }); if (by === dale) CALLS[s.calls++ % CALLS.length]!(); else norm.say('Behind you! Behind you, for crying out loud!', { loud: true, mood: 'scared', must: true });
        g.after(5, () => { if (by.mood === 'scared') by.mood = 'calm'; }); g.cam.attend(at, { seconds: 3, shot: still ? 'close' : 'wide', delay: 0.1 + (1 - s.trust) * 1.5 }); g.input.rumble({ weak: 0.4, seconds: 0.1 });
        if (!still) g.after(3.4, () => { if (!s.busy) g.sound.speak('Sorry. I thought it was another tree.', crew); }); return;
      }
      if (near()) {
        s.called = true; g.log('real sighting called, trust', s.trust.toFixed(2)); by.pointAt(foot, { seconds: 3 }); if (by === dale) CALLS[s.calls++ % CALLS.length]!(); else norm.say('Behind you! Behind you, for crying out loud!', { loud: true, mood: 'scared', must: true });
        g.after(5, () => { if (by.mood === 'scared') by.mood = 'calm'; });               // and on with his jokes, in the voice he always has for them
        g.cam.attend(foot, { seconds: 4, shot: 'close', delay: 0.1 + (1 - s.trust) * 2.2 }); s.sighted = g.time + 6; s.tapped = 0; g.input.rumble({ strong: 0.9, weak: 0.9, seconds: 0.4 });
        if (s.act === 3 && !scene) { const lamp = ofHim(by).lampObject; lamp.level = 0.05; g.after(4.4, () => { if (!s.finale) lamp.level = LAMP; }); }      // what they look for now is far away, and the lamp would only burn out whatever stands near
        // Whoever shouts often stands right before the lens. Then they film him over his shoulder, or nobody would ever see anything but his ear.
        if (!scene) g.run(function* () {
          const flat = (v: THREE.Vector3) => v.clone().setY(0), his = ofHim(by), before = () => men.some((m) => { const a = flat(m.position.clone().sub(his.position)), b = flat(foot.position.clone().sub(his.position)); return a.length() < 1.9 && a.angleTo(b) < 0.42; });
          yield 0.45 + (1 - s.trust) * 2.2; const until = g.time + 1.8; yield () => before() || g.time > until; if (g.time > until || s.busy || !foot.object.visible) return;
          const to = flat(foot.position.clone().sub(by.position)).normalize(), lens = [1, -1].map((k) => by.position.clone().addScaledVector(to, -1.15).add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(0.62 * k)).setY(by.position.y + 1.66)).find((q) => g.world.sees(q, foot.position.clone().setY(foot.position.y + 1.5)) && g.world.sees(by.position.clone().setY(by.position.y + 1.6), q) && [0, 1.57, 3.14, 4.71].every((a) => g.world.sees(q, q.clone().add(new THREE.Vector3(Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55))))); if (!lens) return;      // not in a wall
          s.insert = 'man'; his.cut(() => { his.tripod([lens.x, lens.y, lens.z], foot); his.zoom(2.2, { snap: true }); }); yield 2.6; if (s.insert === 'man' && !s.busy) { s.insert = ''; refilm(undefined, by); }
        });
        return;
      }
      const cam = ofHim(by).position, away = cam.clone().sub(by.position).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rng.chance(0.5) ? 0.7 : -0.7);
      const place = new THREE.Vector3(cam.x + away.x * 16, cam.y + 0.4, cam.z + away.z * 16);
      const wrong = scene === 'behind' && g.cam.shot(norm).seen ? norm : null; if (wrong) place.copy(wrong.position);       // one can be mistaken
      by.pointAt(place, { seconds: 2 }); const look = () => norm.say('There. By the trees. The other trees.', { loud: true, must: true });
      if (s.trust < 0.2) { if (by === dale) dale.say('Look! Over there!', { loud: true, must: true }); else look(); g.after(1.4, () => g.sound.speak('Yeah, no. I\'m good.', crew)); like(-10); g.log('decoy refused'); return; }
      g.run(function* () {
        const k = s.trust; s.trust = Math.max(0, s.trust - g.tune.lie!); g.log('decoy, trust left', s.trust.toFixed(2));
        if (by === dale) dale.say(k > 0.8 ? 'Look! Over there!' : k > 0.5 ? 'Whoa! What was that?' : 'There! In that tree! The other tree!', { loud: true, must: true }); else look();
        yield 0.5; g.cam.attend(wrong ?? place, { seconds: (3.4 + 3.4 * k) * g.tune.away!, shot: 'wide', delay: 0.1 }); s.noise = g.time + (4 + 3 * k) * g.tune.away!;
        yield 2; const there = wrong ?? [norm, marge, ellis].find((p) => !men.includes(p) && g.cam.shot(p).seen); if (!wrong) yield 3;
        g.sound.speak(there === norm ? "That's Norm, Dale." : there === marge ? "That's Marge." : there === ellis ? "That's the ranger." : k > 0.8 ? "I don't see anything." : k > 0.5 ? "It's a tree, Dale." : "That's still a tree.", crew);
      });
    };

    // ---- people who know better
    /** Has he something in reach that he has come for? Then whoever follows him about does not push in between hand and thing. */
    const atWork = (p: Game['player'] | null) => !!p && ([...(s.act === 1 ? s.signs.filter((i) => !i.done).map((i) => i.thing.position) : []), ...(s.act === 2 ? (s.carry.has(p) ? s.traps.filter((t) => !t.id).map((t) => t.point) : s.items.filter((i) => !i.used).map((i) => i.thing.position)) : [])]).some((q) => q.distanceTo(p.position) < 3);
    const talk = (who: typeof norm, id: string, label: string, says: () => Generator<any, any, any>) => {
      return g.player.usable(who, { label, reach: 2.8, ...(mate ? { for: g.players[0] } : {}), when: () => !scene && !s.talked[id] && free() && s.act > 0 && s.act < 3 && !!played(dale) && !atWork(played(dale)), use() { s.talked[id] = s.busy = true; g.log('talks to', who.name); scenes.push(function* () {
        s.busy = true; freeze(true); who.lookAt(dale); who.face(dale); dale.face(who); const near = !mate && g.cam.shot(who).seen && g.cam.shot(dale).seen; if (near) g.cam.film([dale, who], { style: 'documentary' }); else { pair(dale, who); g.after(0.05, () => keep(true)); }
        const third = !mate && who !== norm && norm.position.distanceTo(who.position) < 2 ? norm : null;      // he has come after his gnome. Right behind her he would be her second head: he listens from behind the two, between them
        if (third) { const m = dale.position.clone().add(who.position).multiplyScalar(0.5), r = new THREE.Vector3(dale.position.z - who.position.z, 0, who.position.x - dale.position.x).normalize(); m.addScaledVector(r, r.dot(g.cam.position.clone().sub(m)) > 0 ? -1.9 : 1.9); third.goTo([m.x, m.z], { near: 0.3 }); third.lookAt(who); }
        yield 0.5; yield* says(); who.lookAt(null); if (near && !two) everyday(); else refilm(); freeze(false); s.busy = false;
        if (third) { third.lookAt(null); if (s.act === 2 && [...s.carry.values()].includes('garden_gnome')) third.follow(dale, { distance: 4.5 }); }
      }); } });
    };
    const askNorm = () => talk(norm, 'norm', 'Talk to Norm', function* () {
      g.ui.caption('Norm Pruitt', 'Owns the garden center', { seconds: 3 }); yield 1.3;
      yield norm.say('That\'s eleven gnomes this year, Dale. Eleven.');
      const pick = ask('Norm is missing gnomes.', { foot: 'It is Bigfoot', pay: 'Offer to pay', me: 'Look guilty' }, { seconds: 10 }); yield pick;
      if (pick.value === 'pay') { yield dale.say('I can give you four dollars. Today.'); yield norm.say('They\'re fourteen ninety-five.'); like(16); }
      else if (pick.value === 'me') { yield dale.say('I wouldn\'t know anything about that.'); yield norm.say('You\'re holding one in your yearbook photo.'); like(30); prove(-3); }
      else { yield dale.say('He\'s lonely, Norm. He wants company his own shape.'); yield norm.say('They\'re a foot tall.'); like(22); prove(4); }
    });
    let chat = askNorm();
    talk(marge, 'marge', 'Talk to Marge', function* () {
      g.ui.caption('Marge Tillery', 'Register two', { seconds: 3 }); yield 1.3;
      yield dale.say('Marge. Have you ever seen anything out back?');
      yield marge.say('The big fella? Tuesdays, mostly.');
      const pick = ask('She has seen him.', { more: 'Ask what he does', where: 'Ask why she never said', scoff: 'Say that was a bear' }, { seconds: 10 }); yield pick;
      if (pick.value === 'where') { yield dale.say('Why did you never tell anybody?'); yield marge.say('Nobody asked. You just talk, honey.'); like(30); prove(8); }
      else if (pick.value === 'scoff') { yield dale.say('That was probably a bear, Marge.'); yield marge.say('Bears don\'t hold the door.'); like(28); prove(6); }
      else { yield dale.say('What does he do?'); yield marge.say('Looks at the gnomes. Puts them back neater than Norm.'); like(26); prove(10); }
    });
    talk(ellis, 'ellis', 'Talk to the ranger', function* () {
      g.ui.caption('Ray Ellis', 'Forest Service, retired twice', { seconds: 3 }); yield 1.3;
      yield ellis.say('Thirty-one years in these woods. You know what I have seen?');
      const pick = ask('What has he seen?', { him: 'Bigfoot', bears: 'Bears', you: 'Me' }, { seconds: 10 }); yield pick;
      if (pick.value === 'bears') { yield dale.say('Bears.'); yield ellis.say('Paperwork. But also bears.'); like(24); prove(3); }
      else if (pick.value === 'you') { yield dale.say('Me?'); yield ellis.say('Every day, Dale. Every single day.'); like(34); }
      else { yield dale.say('Bigfoot.'); yield ellis.say('I\'ve seen you, in a fur coat, in July.'); yield dale.say('That was a separate project.'); like(36); prove(-3); }
    });

    /** Somebody has gone home. The man he was goes on by himself, as everybody else in town does, and what he carried lies where he stood. */
    const goes = (p: (typeof g.players)[number]) => {
      const old = p.person!, was = old === norm, at = old.position.clone(), carried = s.carry.get(p); g.log('goes home', old.name);
      s.carry.delete(p); s.fakeRisk.delete(old); s.sees.delete(old); men.splice(men.indexOf(old), 1); away(old); if (s.shows === old) s.shows = null; if (s.offers?.who === old) { g.world.remove(s.offers.held); s.offers = null; }
      const o = { at: [at.x, at.y, at.z] as XYZ, facing: old.heading, like: old };
      if (was) { norm = s.norm = g.people.add('man_diamond_sweater', { ...o, name: 'Norm', voice: 'man_gravel' }); mate = null; chat.remove(); chat = askNorm(); }
      else { dale = s.dale = g.people.add('man_checked_shirt', { ...o, name: 'Dale', voice: 'man' }); dale.follow(norm, { distance: 2.6 }); }
      if (carried && s.act === 2) bait(carried, place(carried, [at.x, at.z])); if (!s.busy) everyday();
    };

    // ---- act two: the traps
    type Item = { id: string; name: string; thing: THREE.Object3D; used: boolean };
    type Trap = { at: XZ; name: string; id: string | null; thing: THREE.Object3D | null; point: THREE.Vector3; checked: boolean };
    const BAIT: Record<string, [string, () => unknown]> = {
      garden_gnome: ['Gary the gnome', () => dale.say('This is Gary. Gary is the bait.')], bucket_bait: ['the apples', () => dale.say('Everybody likes apples. That isn\'t even a theory.')],
      boombox_silver: ['the mating call', () => dale.say('This is the mating call. I did it myself. In the shower.')],
    };
    /** It stands there and can be taken. */
    const bait = (id: string, thing: THREE.Object3D) => {
      const [name, line] = BAIT[id]!;
      const it: Item = { id, name, thing, used: false }; s.items.push(it);
      g.player.usable(thing, { label: `Take ${name}`, reach: 2.4, when: (who) => !it.used && !s.carry.has(who) && s.act === 2 && free(), use(who) {
        it.used = true; s.carry.set(who, id); g.world.remove(thing); g.log('takes', id); const me = who.person!; me.hold(id);
        g.run(function* () {
          const late = g.time + 4; yield () => !me.talking || g.time > late; if (!s.carry.has(who)) return; const stops = g.time + 0.5; yield () => me.speed < 0.4 || g.time > stops;
          const lens = g.cam.position.clone(); if (me.speed < 0.5) { me.face(lens); me.lookAt(lens); s.offers = { who: me, held: g.props.add(id, { at: [0, 0], solid: false }), from: g.time, until: g.time + 9 }; }
          if (who.gone) return; yield who === mate ? norm.say(NORM[id]!) : line(); if (s.offers?.who === me) s.offers.until = g.time + 0.4; if (!s.busy) me.lookAt(null);
          if (id === 'garden_gnome' && !mate) { yield 0.5; if (s.act === 2 && norm.position.distanceTo(dale.position) < 16) { norm.say(NORM[id]!); norm.follow(dale, { distance: 4.5 }); } }      // it is his, after all, and he keeps an eye on it
        });
      } });
    };
    const itemsOut = () => {
      bait('garden_gnome', g.props.add('garden_gnome', { at: [-4.6, -9], facing: 0 })); bait('bucket_bait', g.props.add('bucket_bait', { at: [10.6, -17.2] }));
      bait('boombox_silver', g.props.add('boombox_silver', { at: [-10.9, -12.6], facing: 150, solid: 'box' }));
    };
    const place = (id: string, at: XZ, facing = 180) => id === 'garden_gnome' ? g.props.add('garden_gnome', { at, facing }) : id === 'bucket_bait' ? g.props.add('bucket_bait', { at }) : g.props.add('boombox_silver', { at, facing });
    const cones: THREE.Vector3[] = [];
    for (const spot of SPOTS) {
      const t: Trap = { ...spot, id: null, thing: null, point: g.world.point(spot.at), checked: false };
      cones.push(g.props.add('traffic_cone', { at: [spot.at[0] + 1.1, spot.at[1] - 0.8], solid: false }).position); s.traps.push(t);
      g.player.usable(t.point, { label: 'Set the trap here', reach: 2.6, when: (who) => s.carry.has(who) && !t.id && s.act === 2 && free(), use(who) {
        s.busy = true; t.id = s.carry.get(who)!; s.carry.delete(who); who.person!.hold(null);
        const me = who.position, side = g.cam.position.clone().sub(me).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6);      // on the crew's side, or his legs are all they get
        t.at = [me.x + side.x * 1.05, me.z + side.z * 1.05]; t.thing = place(t.id!, t.at, (Math.atan2(side.x, -side.z) * 180) / Math.PI); g.log('sets', t.id, 'at', t.name);
        scenes.push(function* () { yield* show(t.thing!, 6, () =>
          who === mate ? norm.say('If he takes it, I want a receipt.') : t.id === 'garden_gnome' ? dale.say('He sees a friend. He sits down. And then we have him.')
            : t.id === 'bucket_bait' ? dale.say('He eats the apples, he gets sleepy, he makes a mistake.')
              : dale.say('Now, if a big female shows up instead, nobody run.'), who.person!);
          if (t.id === 'garden_gnome' && !mate && norm.position.distanceTo(dale.position) < 22) {                       // and there he stands, who has come after his gnome
            s.busy = true; freeze(true); const p = t.thing!.position, to = dale.position.clone().sub(p).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), at = [2.4, -2.4, 1.6, -1.6, 3.1].map((a) => p.clone().addScaledVector(to.clone().applyAxisAngle(up, a), 1.25)).find((q) => g.world.sees(q.clone().setY(p.y + 1), p.clone().setY(p.y + 1))) ?? norm.position.clone();
            put(norm, [at.x, at.z]); norm.face(dale); norm.lookAt(dale); dale.face(norm); dale.lookAt(norm); pair(dale, norm, p); g.after(0.05, () => keep(true)); yield 0.7; yield norm.say('If he takes it, I want a receipt.'); yield 0.7; dale.lookAt(null); norm.lookAt(null); refilm(); freeze(false); s.busy = false; if (s.act === 2) norm.goTo([-7.6, -10.8]);
          }
        });
      } });
    }

    // ---- him
    const seen = () => {
      s.real = g.time + 9; s.taped = false; g.log('he is in the picture'); g.sound.play(g.rng.pick(['twig_snap', 'branch_snap']), { at: foot, gain: 1.2 });
      if (!s.taught) g.run(function* () {                            // he hears of the button when he can use it and sees what for: not in the middle of a scene, nor when that one has gone again
        const late = g.time + 5; yield 0.8; do { yield () => s.called || g.time > late || (!s.busy && s.apeInShot > 0.3); if (!s.called) yield 0.3; } while (!s.called && g.time < late && (s.busy || s.apeInShot < 0.3));
        if (s.called) s.taught = true; if (s.taught || g.time > late) return; s.taught = true; s.hint = g.time; s.honest = g.time + 6; g.ui.tell('Behind you, Dale! Press {decoy}', { seconds: 5 });
      });
    };
    const letOut = (every: number) => {
      s.ape = foot.appear({ from: s.act === 3 ? 9 : 13, to: s.act === 3 ? 17 : 27, seconds: g.tune.stays!, every: every * g.tune.visits! });
      s.ape.on('seen', seen);
      s.ape.on('gone', () => {
        if (!s.taped) s.honest = Math.max(s.honest, g.time + 3); s.taped = false; g.log('he is gone');
        if (g.time < s.hint + 5 && !s.called) { g.ui.tell(''); s.taught = g.time > s.hint + 3; }      // nobody is to be told of somebody who is not there; if he had hardly time to read it, he is told again
      });
    };

    // ---- the programme
    /** Somewhere else at once, and at rest: whoever ran runs on for a step otherwise. */
    const put = (who: typeof norm, at: XZ) => { who.stop(); (who as any).velocity.set(0, 0, 0); who.position.copy(g.world.point(at)); };
    /** The same for the two, whether somebody plays them or not. */
    const move = (who: typeof norm, at: XZ, facing: number) => { const p = played(who); if (p) p.warp(at, facing); else { put(who, at); who.heading = facing; } };
    const cutTo = (minutes: number, clock: string, at: XZ, facing: number, rate: number) => {
      s.minutes = minutes; s.rate = rate; g.sky.time = clock; g.sky.speed = rate * 60;
      move(dale, at, facing); if (mate) move(norm, [at[0] - 1.2 * Math.cos((facing * Math.PI) / 180), at[1] - 0.3], facing);      // at his left: on the other side Debbie stands
    };
    const debbie = (text: string) => g.sound.speak(text, reporter);
    /** For two who stand close to the lens by night: a hand torch in a face takes all the light there is, so it goes out, and the lamp on the camera down. */
    const lit = (on: boolean) => { for (const p of g.players) p.torch.on = on; g.cam.lampObject.level = on ? LAMP : 0.35; g.cam.exposure = on ? 0 : -0.15; };
    /** Two people who have something to say to each other, in one picture: he stands where he sees both, and no trunk is before his lens. */
    const pair = (a: { position: THREE.Vector3 }, b: { position: THREE.Vector3 }, about: THREE.Vector3 | null = null) => {      // `about`: what it is about, which is to lie on his side
      const m = a.position.clone().add(b.position).multiplyScalar(0.5), to = b.position.clone().sub(a.position).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), heads = [a, b].map((w) => w.position.clone().setY(w.position.y + 0.95)), fit = (Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) / 2 + 0.42) / 0.326;      // both within the middle of the picture, which is all a phone held upright shows
      const side = about && to.x * (about.z - a.position.z) - to.z * (about.x - a.position.x) > 0 ? -1 : 1; for (const well of [true, false]) for (const away of [Math.max(3.5, fit), Math.max(4.2, fit * 1.18), Math.max(3.1, fit * 0.9)]) for (const turn of [1.57, 1.1, 2, -1.57, -1.1, -2].map((x) => x * side)) {
        const q = m.clone().addScaledVector(to.clone().applyAxisAngle(up, turn), away); q.y = g.world.ground(q.x, q.z).y + 1.5; if (woods.trees.some((w) => Math.hypot(w.position.x - q.x, w.position.z - q.z) < w.radius + 0.9) || !heads.every((h) => g.world.sees(q, h))) continue; if (well && about && cones.some((k) => { const c = k.clone().sub(q).setY(0), it = about.clone().sub(q).setY(0); return c.length() < it.length() + 0.4 && c.angleTo(it) < 0.16; })) continue;      // a cone in front of what they talk about
        g.cam.cut(() => { g.cam.tripod([q.x, q.y, q.z], [m.x, m.y + 1.05, m.z]); g.cam.zoom(1.15, { snap: true }); }); return true;
      }
      g.cam.film([a, b] as any, { style: 'documentary' }); return false;
    };
    /** Behind the scenes: waits until nobody can see these places, but not for ever. */
    const unseen = (...at: THREE.Vector3[]) => { const t = g.time; return () => g.time - t > 6 || at.every((p) => !g.cam.maySee(p.clone().setY(p.y + 1))); };

    /** Straight into a scene: who stands where, who films him and how, and what the clock says. */
    const open = (at: XZ, facing: number, o: { side?: 'front' | 'behind' | 'any'; distance?: number; minutes?: number; clock?: string } = {}) => {
      s.act = 1; s.busy = false; s.fresh = 1; s.minutes = o.minutes ?? 14 * 60 + 20; if (o.clock) g.sky.time = o.clock; g.player.warp(at, facing); deb.position.copy(g.world.point([-9, 15]));
      g.cam.cut(() => g.cam.film(dale, { style: 'documentary', side: o.side ?? 'any', distance: o.distance ?? 3.2 }));
    };

    /** How much of him nobody stands in front of, 0 to 1: head and chest count most. */
    const spot = new THREE.Vector3(), PARTS = [['head', 0.32], ['chest', 0.3], ['hips', 0.14], ['leftHand', 0.12], ['rightHand', 0.12]] as const;
    const bare = () => {
      const covers = men.map((m) => { let x0 = 1, x1 = 0, y0 = 1; for (const j of ['leftUpperArm', 'rightUpperArm', 'leftHand', 'rightHand', 'hips', 'head'] as const) { const f = g.cam.inFrame((m.joint(j as any) as THREE.Object3D).getWorldPosition(spot), { seen: false }); if (f) { x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); y0 = Math.min(y0, f.y); } } return [x0 - 0.012, x1 + 0.012, y0 - 0.05] as const; });
      return PARTS.reduce((sum, [j, w]) => { const f = g.cam.inFrame((foot.joint(j as any) as THREE.Object3D).getWorldPosition(spot), { seen: false }); return sum + (f && !covers.some(([a, b, c]) => f.x > a && f.x < b && f.y > c) ? w : 0); }, 0);
    };

    /**
     * An interview: the camera stands on its legs, Debbie holds the microphone up to him from the left of the picture, and he has a name. Behind him there is room for whoever walks past.
     */
    const interview = (at: XZ, facing: number, title: string, far = 3.1) => {
      const h = (facing * Math.PI) / 180, on = (f: number, r: number): XZ => [at[0] + Math.sin(h) * f + Math.cos(h) * r, at[1] - Math.cos(h) * f + Math.sin(h) * r];      // before him, and to his right
      move(dale, at, facing); const [x, z] = on(0, 0.42), eye = on(far, 0.1), y = g.world.ground(at[0], at[1]).y; g.cam.tripod(eye, [x, y + 1.32, z]); g.cam.zoom(1, { snap: true });
      s.asks = true; put(deb, on(0.42, 0.5)); deb.face(dale); deb.interview(dale); deb.aimAt(dale); const lens = new THREE.Vector3(eye[0], y + 1.6, eye[1]); dale.lookAt(deb); g.after(1.4, () => dale.lookAt(lens)); g.ui.caption('Dale Hutchins', title, { seconds: 3.2 });
    };
    /** What is said in it, one line after the other. Whoever has heard enough goes on: Enter, Cross or a tap. Debbie speaks into the microphone and holds it out to him again. */
    const hear = (line: ReturnType<typeof dale.say>) => g.ui.listen(line), asks = (text: string) => hear(deb.say(text, { must: true })), says = (text: string) => hear(dale.say(text));
    /** Has the player heard this one before? Then he is let go at once. Autopilots hear them all, or one run would depend on the one before it. */
    const known = (what: string) => { if (g.auto || g.demo || g.round) return false; const had = HEARD.has(what); HEARD.add(what); return had; };
    /** And off they go: the cut to where he already walks. */
    const thanks = () => { s.asks = false; deb.interview(null); deb.aimAt(null); dale.lookAt(null); refilm(); s.you = g.time; };
    /** A cut back to Dale as he goes about his business. Debbie is behind the lens again: she would run through the picture otherwise. */
    const refilm = (side?: 'behind' | 'front', only?: typeof dale) => { if (only && two) { const his = ofHim(only); his.cut(() => his.film(only, { style: 'documentary', distance: g.tune.near! })); } else g.cam.cut(() => everyday(side ? { side } : {})); s.sided = side ? g.time : 0; g.after(0.05, () => keep(true)); };
    /** The side is for the cut alone: up on the stick leads on from there. Once he walks they go with him from wherever they are, or they would run round him all the way. */
    const loose = () => { s.sided = 0; everyday(); };
    // Otherwise she keeps behind the lens, and sometimes they turn round and she is in the picture.
    const keep = (now = false) => {
      if (s.asks || s.insert || g.over || scene) return; const eye = g.cam.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(g.cam.quaternion).setY(0).normalize(), r = new THREE.Vector3(-f.z, 0, f.x), rel = deb.position.clone().sub(eye), ahead = rel.dot(f), aside = rel.dot(r) < 0 ? -1 : 1;
      const to = eye.clone().addScaledVector(r, aside * 1.2).addScaledVector(f, -1.4), d = Math.hypot(rel.x, rel.z), inWay = ahead > 0 && ahead < 5.5 && Math.abs(rel.dot(r)) < ahead * 0.8 + 0.5;      // on the side where she is: never across the picture
      if (now || (d > 26 && !g.cam.maySee(deb.position.clone().setY(deb.position.y + 1.4)) && !g.cam.maySee(to))) { put(deb, [to.x, to.z]); deb.face(dale); }
      else if (inWay) { const out = eye.clone().addScaledVector(r, aside * (ahead * 0.8 + 1.6)).addScaledVector(f, ahead * 0.5); deb.goTo([out.x, out.z], { run: ahead < 3, near: 0.4 }); }
      else if (Math.hypot(to.x - deb.position.x, to.z - deb.position.z) > (ahead > 0 ? 7 : 2.4)) deb.goTo([to.x, to.z], { run: d > 5.5, near: 0.7 }); else if (!deb.busy || deb.busy === 'stand') deb.lookAt(dale);
    };
    g.every(0.5, () => keep());

    if (scene === 'finale') g.run(function* () {               // the last minute by itself, for the title and for whoever wants to look at it
      s.busy = true; freeze(true); s.act = 3; s.proof = 100; s.viewers = 610; g.cam.lamp = true; g.cam.lampObject.level = LAMP; g.sound.ambience('forest_night'); g.sky.moonlight = 24; for (const p of g.players) p.torch = { on: true, battery: 1, drain: 0 };
      g.cam.cut(() => { cutTo(18 * 60 + 53, '18:51', [DEN[0] + 0.6, DEN[1] + 5.2], 0, 0.12); everyday(); }); s.busy = false; yield* finale();
    });
    if (!scene) g.run(function* () {
      freeze(true);
      if (act0 <= 1) yield* tracks();
      if (act0 <= 2) yield* traps();
      yield* evening();
    });

    function* tracks() {
      // cold open: he passes behind Dale while Dale explains that he is never where you look
      signs();
      s.busy = true; s.minutes = 14 * 60 + 10; s.rate = 0.17; g.sky.time = '14:10'; g.sky.speed = s.rate * 60;
      if (g.round || g.challenge || known('the opening')) return void (yield* hunt());                       // with friends nobody listens to an interview first
      g.cam.cut(() => interview([0, -15], 180, 'Has seen Bigfoot')); g.sound.music('music_small_town'); foot.position.copy(g.world.point([-15, -24.5])); foot.heading = 90; if (mate) move(norm, [1.2, -15.3], 180);
      yield 2.3; g.run(function* () { yield 0.4; foot.goTo([17, -25], { speed: 2.5 }); yield 5; foot.lookAt(g.cam.position.clone()); });       // he waits for his sign, as people do who have never been on television
      yield says('The thing about Bigfoot is, he\'s always right behind you.');
      yield asks('And have you seen him today, Dale?');
      yield says('Today? No. It\'s very quiet today.');
      g.sound.music(null);
      yield asks('What exactly did you see, that first time?');
      const pick = ask('What did you see that first time?', { tall: 'Eight feet of him', ladder: 'He borrowed my ladder', eyes: 'Just his eyes' }, { seconds: 9 }); yield pick;
      s.claim = pick.value ?? 'tall';
      if (s.claim === 'ladder') { yield says('He borrowed my ladder. And I want to be fair to him. He brought it back.'); s.viewers += 30; }
      else if (s.claim === 'eyes') { yield says('Just his eyes. Kind eyes. Like a dog that has read a book.'); s.viewers += 20; s.proof += 2; }
      else { yield says('Eight feet tall. Nine, if he stood up straight, which he doesn\'t.'); s.proof += 5; }
      yield* hunt();
    }
    /** A challenge says itself what it wants, from the countdown on; only the whole report needs to be told the way as well. */
    const aim = (text: string, report: string) => { if (g.challenge === 'the-report') g.ui.goal(report); else if (!g.challenge) g.ui.goal(text); };
    /** The crew is his, and the signs are out. */
    function* hunt() {
      letOut(50); s.ape!.leave(45);
      s.act = 1; if (!s.claim) move(dale, [0, -15], 180); thanks(); freeze(false); s.busy = false;
      aim('Find 3 signs of Bigfoot and show them to the camera', 'Get PROOF to 100%. Find 3 signs and show them');
      g.run(function* () {
        yield 2; g.ui.tell('Orange cones mark the signs. Wait for the crew before you show one.', { seconds: 6 });
        yield () => s.shown >= 1 && !s.busy; yield 0.5; g.ui.tell('Press {ham} and play to the camera. It keeps people watching.', { seconds: 6 });
        yield () => s.shown + s.faked >= 1 && !s.busy; yield 6;
        between();
      });
      const between = () => { if (s.act === 1 && !s.mudTold) { s.mudTold = g.time; g.ui.tell('Dark mud takes a wooden foot.', { seconds: 5, title: 'Between us' }); } };
      g.run(function* () {                                         // the rest of it when he stands there, foot in hand
        yield () => s.act > 1 || (!s.busy && s.muds.some((m) => !m.done && there(g).some((p) => m.point.distanceTo(p.position) < 2.2)));
        if (!s.mudTold) { between(); yield 1.6; } if (s.act === 1) g.ui.tell('Press {decoy} first, so that nobody sees it.', { seconds: 6 });
      });
      yield () => s.shown >= 3 && !s.busy; yield 1.5;
    }

    function* traps() {
      if (act0 === 2) { s.proof = g.from?.proof ?? 34; s.viewers = Math.max(280, g.from?.viewers ?? 0); s.trust = g.from?.trust ?? 0.8; s.strikes = g.from?.strikes ?? 0; signs(); for (const it of s.signs) it.done = true; for (const m of s.muds) m.done = true; }
      s.act = 2; s.busy = true; freeze(true); itemsOut(); ellis.position.copy(g.world.point([-4.2, -32])); ellis.heading = 180;
      g.checkpoint('the traps', { act: 2, proof: s.proof, viewers: s.viewers, trust: s.trust, strikes: s.strikes }); dale.hold(null);
      const ask2 = !g.challenge && !known('the traps'); g.cam.cut(() => { cutTo(16 * 60 + 35, '16:35', [-2, -11.5], 180, 0.2); if (ask2) interview([-2, -11.5], 180, 'Trap designer', 2.8); });
      if (!s.ape) letOut(42); s.ape!.leave(24);
      if (ask2) {
        yield 1.6; yield asks('So these are the traps.');
        yield says('I wouldn\'t say traps. I\'d say invitations.'); yield 0.3;
      }
      thanks(); freeze(false); s.busy = false;
      aim('Take the 3 baits from the yard to the 3 hollows', 'Get PROOF to 100%. Take the 3 baits to the hollows');
      yield () => s.traps.every((t) => t.id) && !s.busy; yield 1.5;
    }

    function* evening() {
      if (act0 === 3) { s.proof = g.from?.proof ?? 48; s.viewers = Math.max(300, g.from?.viewers ?? 0); s.trust = g.from?.trust ?? 0.6; s.strikes = g.from?.strikes ?? 0; const ids = ['garden_gnome', 'bucket_bait', 'boombox_silver']; s.traps.forEach((t, i) => { t.id = ids[i]!; t.thing = place(t.id, t.at); }); }
      s.act = 3; s.busy = true; freeze(true); s.trust = Math.min(1, s.trust + 0.25);
      g.checkpoint('the evening', { act: 3, proof: s.proof, viewers: s.viewers, trust: s.trust, strikes: s.strikes });
      const thief = mate ? marge : norm;
      for (const p of mate ? [marge, ellis] : [norm, marge, ellis]) { p.stop(); p.position.copy(g.world.point([p === norm ? 1 : p === marge ? 3 : 5, 14])); }
      const ask3 = !g.challenge && !known('the evening'); g.cam.cut(() => { cutTo(18 * 60 + 34, '18:34', [1, -21], 180, 0.12); g.cam.lamp = true; g.cam.lampObject.level = LAMP; if (ask3) interview([1, -21], 180, 'Has not had dinner', 2.9); });
      g.sound.ambience('forest_night'); g.sky.moonlight = 24; for (const p of g.players) p.torch = { on: true, battery: 1, drain: 0 };
      s.ape?.leave(30); if (!s.ape) letOut(38); s.ape!.leave(28); dig();
      if (ask3) {
        yield 1.6; yield asks('We\'re live at seven. The station wants something by then.');
        yield says('[whisper] You can\'t rush him. He isn\'t from the city.');
      }
      thanks(); freeze(false); s.busy = false;
      const order = g.rng.shuffle(s.traps.slice()).sort((a, b) => Number(a.id === 'garden_gnome') - Number(b.id === 'garden_gnome'));      // Gary comes last: his trail leads on
      for (const t of act0 === 3 && g.args.finale ? [] : order) {
        s.alarm = t;
        // A challenge has its own goal up during the countdown and for as long as it takes to read it.
        const go = (text: string) => { if (g.challenge && g.time < 4) g.after(4 - g.time, () => { if (s.alarm === t && !s.busy) g.ui.goal(text); }); else g.ui.goal(text); };
        if (t.id === 'boombox_silver') { g.sound.play('creature_howl', { at: t.thing!, gain: 1 }); go('Something answered the mating call. Go and look'); }
        else if (t.id === 'bucket_bait') { g.sound.play('impact_metal', { at: t.thing!, gain: 1.4 }); go('Something is at the apples. Go and look'); }
        else { g.sound.play('branch_snap', { at: t.thing!, gain: 1.4 }); go('Something is at Gary. Go and look'); }
        yield unseen(t.point, ...(t.id === 'bucket_bait' ? [thief.position] : []));
        if (t.id === 'bucket_bait') { thief.position.copy(g.world.point([t.at[0] - 0.9, t.at[1] - 0.5])); thief.stop(); thief.face(t.thing!); thief.act('crouch_talk', { loop: true }); }
        if (t.id === 'garden_gnome') { g.world.remove(t.thing!); t.thing = g.props.add('stone_cairn', { at: t.at }); }
        if (t.id === 'boombox_silver') { g.world.remove(t.thing!); t.thing = place(t.id, t.at, [middle(g).x, middle(g).z] as any); }
        yield () => far(t.point) < 3.4 && !s.busy;
        t.checked = true; s.checked++; s.alarm = null; g.log('checks', t.id);
        if (t.id === 'bucket_bait') {
          s.busy = true; freeze(true); pair(dale, thief, t.thing!.position); dale.face(thief); dale.aimAt(t.thing!); lit(false); const late = g.time + 3.5; yield () => (g.cam.shot(thief).seen && g.cam.shot(dale).seen) || g.time > late; yield 0.4;
          yield dale.say('Nobody move! It\'s him!', { loud: true }); thief.stop(); thief.face(dale); yield 0.6; dale.aimAt(null); yield thief.say('They\'re good apples, Dale.');
          if (thief === marge) { if (mate) yield norm.say('Marge. Those are my apples.'); yield marge.say('I get a discount.'); } else { yield dale.say('Norm.'); yield norm.say('I was going to pay for them. They\'re mine.'); }
          lit(true); like(50); prove(5); thief.goTo([4, -24]); refilm(); freeze(false); s.busy = false; yield 2;
        } else if (t.id === 'boombox_silver') {
          yield* show(t.thing!, 7, () => dale.say('[whisper] He turned it off. He didn\'t like it.'));
          s.ape!.show(); g.sound.play('creature_breath', { at: foot, gain: 1.3, loop: false }); yield 9;
        } else {
          yield* show(t.thing!, 9, () => dale.say('He took Gary. He took Gary, and he left change.')); like(20); yield 1;
        }
      }
      s.checked = 3;
      if (s.proof < NEED && !g.args.finale) {
        g.ui.goal(`Get PROOF to ${NEED}% before seven: watch the trees behind you`); debbie('It isn\'t enough yet, Dale. We need one good shot.'); letOut(14); s.ape!.leave(3);
        const enough = () => s.proof >= NEED && !s.busy && g.time > s.sighted; let quiet = g.time + 3;
        while (!enough()) {
          yield () => enough() || s.apeInShot > 0 || (g.time > quiet + 8 && g.time > s.noise && !s.busy && !s.insert); if (enough()) break;
          if (s.apeInShot > 0) yield () => s.apeInShot <= 0; else yield* turnsUp(); quiet = g.time;
        }
      }
      yield* finale();
    }

    /** Nobody has come for a while: the programme shows Dale from another side, and there he has been standing all the time. */
    function* turnsUp() {
      const by = played(dale) ? dale : norm, his = ofHim(by), me = by.position.clone(), up = new THREE.Vector3(0, 1, 0), from = g.rng.range(0, Math.PI * 2), high = (q: THREE.Vector3, y: number) => q.clone().setY(g.world.ground(q.x, q.z).y + y);
      const open = (q: THREE.Vector3, air: number) => !woods.trees.some((w) => Math.hypot(w.position.x - q.x, w.position.z - q.z) < w.radius + air);
      for (const far of [7.5, 9.5, 6]) for (let i = 0; i < 12; i++) for (const off of [0.24, -0.24]) {
        const to = new THREE.Vector3(0, 0, 1).applyAxisAngle(up, from + (i * Math.PI) / 6), q = me.clone().addScaledVector(to, far), lens = high(me.clone().addScaledVector(to.clone().applyAxisAngle(up, off), -3.2), 1.5);
        if (!open(q, 0.75) || !open(lens, 0.6) || !g.world.sees(lens, high(me, 1.5)) || ![[0, 1], [0, 1.7], [0, 2.2], [0.2, 1.5], [-0.2, 1.5], [0.4, 1.3], [-0.4, 1.3]].every(([k, y]) => g.world.sees(lens, high(q.clone().add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(k!)), y!))) || (two && g.cam.maySee(high(q, 1.2)))) continue;
        s.ape?.leave(); foot.peace(); put(foot, [q.x, q.z]); foot.heading = (Math.atan2(-to.x, to.z) * 180) / Math.PI; foot.crouch = false; foot.object.visible = s.walks = true; s.insert = 'man';
        his.cut(() => { his.tripod([lens.x, lens.y, lens.z], [me.x + to.x * far * 0.3, me.y * 0.7 + q.y * 0.3 + 1.2, me.z + to.z * far * 0.3]); his.zoom(1.15, { snap: true }); his.lampObject.level = 0.12; if (!two) put(deb, [lens.x - to.x * 2.6, lens.z - to.z * 2.6]); }); seen(); foot.lookAt(by);
        const until = g.time + Math.max(5, g.tune.stays!); yield () => g.time > until || s.taped || by.position.distanceTo(me) > 3.5; if (s.taped) { const long = g.time + 3.2; yield () => !s.insert || g.time > long; }
        s.walks = false; letOut(14); if (s.insert) { yield 1.2; if (s.insert) { s.insert = ''; refilm(undefined, by); } } his.lampObject.level = LAMP;      // and off he goes, by himself. One visit is one tape
        const late = g.time + 9; yield () => s.ape?.state === 'away' || g.time > late; s.taped = false; return;
      }
    }

    /**
     * The den: eleven gnomes in a ring, a lantern, and him. Its things are there from the evening on, unlit and unseen: made at the moment he is found they held the picture up for half a second.
     */
    let dug = null as null | { ring: THREE.Object3D[]; trail: THREE.Object3D[]; lantern: THREE.Object3D; lamp: ReturnType<Game['light']['lamp']> };
    const dig = () => {
      if (dug) return dug; const gnome = (at: XZ, facing: number | XZ) => g.props.add('garden_gnome', { at, facing, solid: false });
      const ring = [...Array(11)].map((_, i) => { const a = (i / 11) * Math.PI * 2; return gnome([DEN[0] + Math.sin(a) * 2.3, DEN[1] + Math.cos(a) * 2.3], DEN); }), trail = CRUMBS.map((at) => gnome(at, 180)), lantern = g.props.add('lantern_kerosene', { at: DEN });
      const lamp = g.light.lamp({ kind: 'bulb', lm: 1000, kelvin: 2700, at: [DEN[0], 0.8 + woodsY(DEN), DEN[1]], bare: true }); lamp.flicker = 0.12; lamp.level = 0;      // in the middle of the ring, as a fire would be: he is lit by it, and so is every face that looks at him
      for (const o of [...ring, ...trail, lantern]) o.visible = false; return (dug = { ring, trail, lantern, lamp });
    };
    const den = () => {
      const d = dig(); for (const o of [...d.ring, d.lantern]) o.visible = true; d.lamp.level = 1;
      foot.position.copy(g.world.point([DEN[0], DEN[1] - 2.8])); foot.stop(); foot.heading = 180; foot.crouch = true; foot.object.visible = true; return d;
    };
    /**
     * Live at seven: Dale before the lens, and behind him what nobody may see. The camera stands still, he can only go sideways, and what counts is how much of the other one is in the clear.
     */
    const goLive = (lamp: { level: number }) => {
      g.cam.zoom(1, { snap: true }); for (const p of g.players) p.torch = { on: false, battery: 1, drain: 0 };
      for (const m of men) { m.hold(null); m.hold(null, 'left'); m.aimAt(null); m.pointAt(null); m.ready = 0; m.stop(); m.lookAt(null); m.crouch = false; }
      const y = woodsY(DEN), z = DEN[1] + 4.6; move(dale, [DEN[0] - 0.5, z], 180); if (mate) move(norm, [DEN[0] - 1.6, z], 180);
      foot.stop(); foot.crouch = false; foot.position.copy(g.world.point([DEN[0] + 1.7, DEN[1] - 3.2])); foot.heading = 180; foot.lookAt(null); foot.act('wave_long');
      lamp.level = 1; g.cam.lamp = true; g.cam.lampObject.level = 0.1;
      g.cam.tripod([DEN[0], DEN[1] + 7.5], [DEN[0], y + 1.3, DEN[1] - 1]); s.live = true; s.out = 0; s.steps = DEN[0];
    };
    /** He has things to do back there, and no idea that he is on television. */
    function* potters(seconds: number): Generator<any, any, any> {
      const until = g.time + seconds, y = DEN[1] - 3.2; let side = g.rng.chance(0.5) ? 1 : -1;
      while (g.time < until) {
        const x = DEN[0] + side * g.rng.range(1.2, 3.4); yield foot.goTo([x, y], { speed: g.rng.range(1.1, 1.9) }); foot.face(g.cam.position.clone());
        if (g.rng.chance(0.75)) { foot.lookAt(g.cam.position.clone()); foot.act(g.rng.chance(0.35) ? 'wave_help' : 'wave'); } yield g.rng.range(0.6, 1.4); side = g.rng.chance(0.75) ? -side : side;
      }
    }

    function* finale() {
      s.finale = true; s.minutes = Math.max(s.minutes, 18 * 60 + 53); g.log('finale'); s.ape?.leave(); g.sound.music(null);
      if (!scene) yield unseen(foot.position, ...[...CRUMBS, DEN].map((at) => g.world.point(at))); foot.peace(); s.ape = null;
      const { ring, lamp, trail } = den(); for (const o of trail) o.visible = true; s.gnomes = [...ring, ...trail];
      debbie('Dale. Is that one of the gnomes?'); const one = trail[0]!.position, lens = [[0.7, 2], [-0.7, 2], [1.7, 1.2], [-1.7, 1.2]].map(([x, z]) => new THREE.Vector3(one.x + x!, one.y + 0.7, one.z + z!)).find((q) => g.world.sees(q, one.clone().setY(one.y + 0.3)));
      if (lens && !scene && !g.challenge) {                           // the first of them, for everybody to see: small, in the middle of the wood. Then back to Dale, who has to find it
        s.busy = true; freeze(true); s.insert = 'thing'; g.cam.cut(() => { g.cam.tripod([lens.x, lens.y, lens.z], [one.x, one.y + 0.25, one.z]); g.cam.zoom(1.1, { snap: true }); g.cam.lampObject.level = 0.2; }); yield 2.2; s.insert = ''; g.cam.lampObject.level = LAMP; refilm(); freeze(false); s.busy = false;
      }
      g.ui.goal('Follow the gnomes up the trail');
      yield () => far(foot.position) < 9.5 && !s.busy; s.ring = true; g.ui.goal(null); g.cam.lampObject.level = 0.3;      // a lamp two steps behind him makes a ghost of whoever stands in it
      s.busy = true; freeze(true); if (mate) g.cam.cut(() => { move(dale, [DEN[0] + 0.4, DEN[1] + 5.4], 0); move(norm, [DEN[0] - 1.2, DEN[1] + 5.9], 0); norm.crouch = true; norm.face(foot); everyday(); }); dale.crouch = true; dale.face(foot); foot.lookAt(ring[5]!);
      g.cam.attend(ring[0]!, { seconds: 2.4, shot: 'medium' });
      g.after(2.6, () => g.cam.cut(() => {              // over Dale's shoulder: the ring, and who sits in it
        const to = foot.position.clone().sub(dale.position).setY(0).normalize(), lens = dale.position.clone().addScaledVector(to, -2.5).add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(1.15));
        g.cam.tripod([lens.x, lens.z], foot); g.cam.zoom(1.25, { snap: true });
      })); g.after(2.65, () => keep(true));
      yield dale.say('[whisper] That\'s all of them. That\'s every single gnome.'); foot.lookAt(dale); foot.crouch = false; g.sound.play('creature_breath', { at: foot, gain: 1.2, loop: false }); yield 0.7;      // what looked like a bush gets up
      yield g.sound.speak('[whisper] We\'re live in ten seconds, Dale.', reporter);
      s.minutes = 18 * 60 + 59; const pick = ask('Live in ten seconds.', { show: 'Point at him', hush: 'Step in front of the camera' }, { seconds: 12 }); yield pick;
      for (const m of men) m.crouch = false; foot.crouch = false;
      // As the picture has them at the very end: what he shows live counts, and so does whoever has switched off meanwhile.
      const bonus = () => Math.round(s.viewers + s.proof * 5 + (STRIKES - s.strikes) * 50), tail = () => [`${Math.round(s.viewers)} viewers, proof ${Math.round(s.proof)}%`, `Caught faking ${s.strikes} of ${STRIKES} times`];
      let tells = pick.value !== 'hush'; const head = () => foot.joint('head').getWorldPosition(new THREE.Vector3());
      /** Dale's torch shows him, from the side. The lamp on the camera would only light the mist before the lens. */
      const beam = (up: number) => { const hand = played(dale); if (!hand) { g.cam.lampObject.level = 1; return; } hand.torch.on = true; dale.pointAt(null); dale.aimAt(head().add(new THREE.Vector3(0, up, 0))); g.cam.lampObject.level = 0.12; };
      if (!tells) {
        // He says that there is nothing, and has to see to it himself: whoever plays stands in front of what is not there.
        g.cam.cut(() => goLive(lamp)); g.after(0.05, () => keep(true)); g.ui.caption('LIVE  Dale Hutchins', 'Has seen nothing', { seconds: 2.4 }); g.ui.goal('Step sideways and stand in front of him'); s.busy = false; freeze(false);
        const he = g.run(() => potters(40)), says = g.run(function* () {
          yield 2.3; yield dale.say('Good evening. There\'s nothing out here. Just trees.'); g.ui.goal(null);
          yield debbie('Nothing at all?'); if (s.out > 1.1) { yield 0.3; yield debbie('Then what is that behind you?'); yield dale.say('That\'s a tree.'); }
          yield dale.say('Not a thing. Go home, everybody. Drive safe.'); yield 0.4;
        });
        yield () => says.done || s.tells; tells = s.tells; says.stop(); he.stop();      // he can still think better of it, with the button he has lied with all day
        const seen = s.out > 2.4; s.live = false; s.steps = null; s.busy = true; freeze(true); g.ui.goal(null);
        if (!tells) {                                                      // and the tape runs on
          g.ui.banner('OFF THE AIR', { color: 'white', seconds: 2 }); const side = dale.position.x > DEN[0] ? -1 : 1, l = g.cam.position; yield foot.goTo([DEN[0] + side * 2.4, DEN[1] - 2.2], { speed: 2 });
          foot.face(l.clone()); foot.lookAt(l.clone()); dale.face(foot); g.cam.tripod([l.x, l.z], foot); g.cam.zoom(2.8); yield 0.8; beam(-0.2); lamp.level = 1.4; foot.act('wave_long'); dale.lookAt(foot); yield 3.4;
          g.end(seen ? { won: true, title: 'LOCAL MAN SAYS IT WAS A TREE', lines: ['The tree waved.', ...tail()], score: bonus() + 50 } : { won: true, title: 'NOTHING OUT THERE', lines: ['Dale kept the secret. The camera got the wave.', ...tail()], score: bonus() + 100 });
        } else { const l = g.cam.position; g.cam.tripod([l.x, l.z], foot); }
      }
      if (tells) {
        g.ui.caption('LIVE  Pine Hollow', 'Exclusive to Channel 6', { seconds: 3 }); dale.pointAt(foot, { seconds: 1.9 }); g.after(1.1, () => g.cam.zoom(4)); g.after(2, () => beam(-0.35));
        yield dale.say('There he is. That\'s him. And that is Gary.'); foot.lookAt(null); foot.act('wave_long'); like(200); prove(30);
        yield debbie('Oh my God. Gil, are you getting this?'); yield g.sound.speak('Battery is at two percent.', crew); foot.stop(); foot.lookAt(g.cam.position.clone());
        const l = g.cam.position.clone(), look = dale.position.clone().sub(l).setY(0).normalize(); g.cam.tripod([l.x, l.z], head()); g.cam.zoom(10); beam(0.42); yield dale.say('How come you can see his face?');
        dale.pointAt(null); dale.lookAt(l); yield debbie('He signed the form.'); dale.aimAt(null); dale.face(l); foot.lookAt(null); foot.goTo([DEN[0] + 4, DEN[1] - 18]);
        g.cam.cut(() => { g.cam.tripod([l.x, l.z], [dale.position.x - look.z * 0.6, dale.position.y + 1.35, dale.position.z + look.x * 0.6]); g.cam.zoom(1.5, { snap: true }); g.cam.lampObject.level = 0.13; for (const p of g.players) p.torch.on = false; }); yield 0.9; yield dale.say('There\'s a form?'); yield 1.9;      // the man with the hidden face
        g.end({ won: true, title: 'TOP STORY AT SEVEN', lines: ['He waved. Then he went home.', ...tail()], score: bonus() });
      }
    }

    return Object.assign(s, { goes, ham, decoy, near, onTape, loose, caught, like, prove, open, mud, freeze, away, den, goLive, potters, bare, lit, pair });
  },

  update(g, s, dt) {
    if (g.over) return;
    for (const p of g.players) if (p.gone && s.men.includes(p.person!)) s.goes(p);
    g.standing(Math.round(s.viewers + s.proof * 5 + (STRIKES - s.strikes) * 50), 'points');       // as they count at the end
    const shots = s.men.map((m) => { const q = g.cam.shot(m); s.sees.set(m, q.seen); return q; }), best = Math.max(...shots.map((q) => q.score));
    s.seen = shots.some((q) => q.seen); s.front = shots.some((q) => q.seen && q.face > -0.15); s.score += (best - s.score) * Math.min(1, dt * 4);
    s.minutes = Math.min(19 * 60, s.minutes + s.rate * g.tune.hours! * dt); s.fresh = Math.min(1, s.fresh + dt / g.tune.joke!); s.trust = Math.min(1, s.trust + dt / 150);

    // ---- him, in the picture
    const him = (s.ape || s.walks) && s.foot.object.visible ? g.cam.shot(s.foot) : null;
    const plain = !!him && (him.seen || half(g, s.foot, s.men)); s.apeInShot = plain ? s.apeInShot + dt : 0; if (plain) s.last.copy(s.foot.position); if (plain && s.called) s.footage += dt;
    s.onHim = !s.seen && s.called && (plain || g.time < s.sighted); s.lost = s.seen || s.busy || s.onHim ? 0 : s.lost + dt;      // whoever shouts is not lost: they film what he has shown them
    if (g.time < s.sighted && plain) { s.tapped += dt; if (s.tapped > 0.8) { s.sighted = 0; s.taped = true; s.like(75); s.prove(20); g.log('BIGFOOT ON TAPE'); g.ui.banner('ON TAPE', { color: 'green' }); s.onTape(); } }
    else if (s.sighted && g.time > s.sighted) { s.sighted = 0; g.log('missed him'); g.sound.speak('Sorry. I thought it was another tree.', crew); }

    // ---- live: what the viewers at home can make out behind Dale
    // ---- whoever has a microphone may shout himself: but only the truth, or a loud room would lie for him all day
    const voice = g.ui.voice; s.shouts = voice > 0.6 && s.near() ? s.shouts + dt : 0;
    if (voice > 0 && !s.mic && s.act > 0 && !s.busy && !g.challenge && g.time > 6) { s.mic = true; g.ui.tell('Your microphone is on. When Bigfoot is there, shout yourself.', { seconds: 6 }); }

    if (s.steps !== null) {
      const bare = s.bare(); if (s.live && bare > 0.4 && s.showing <= 0.4) for (const p of there(g)) p.input.rumble({ strong: 0.35, seconds: 0.12 }); s.showing = bare; if (s.live && bare > 0.4) s.out += dt * bare; if (!s.live && bare > 0.7) s.footage += dt;
    }

    // ---- "This is Gary": until he walks on
    if (s.offers && (g.time > s.offers.until || (s.offers.who.speed > 0.5 && g.time > s.offers.from + 0.7) || !s.offers.who.holding())) { g.world.remove(s.offers.held); s.offers = null; }

    // ---- his own camera, up in a tree to catch Bigfoot, catches him
    const sly = s.act === 1 && !s.busy ? there(g).find((p) => !s.sees.get(p.person!) && s.muds.some((m) => !m.done && m.point.distanceTo(p.position) < 2.2)) : undefined;
    if (!sly) s.tree = null; else if (!s.tree) {                                      // from beyond the mud: his face, his hands, and what is in them
      const q = sly.position, m = s.muds.filter((m) => !m.done).sort((a, b) => a.point.distanceTo(q) - b.point.distanceTo(q))[0]!.point, a = Math.atan2(m.x - q.x, m.z - q.z), eye = new THREE.Vector3(), at = new THREE.Vector3(q.x, q.y + 1.2, q.z);
      for (const off of [0.35, -0.35, 0.8, -0.8, 1.3, -1.3, 2, -2]) { eye.set(q.x + Math.sin(a + off) * 3.4, q.y + 2.1, q.z + Math.cos(a + off) * 3.4); if (g.world.sees(eye, at, [s.dale.object])) break; }
      s.tree = { eye: [eye.x, eye.y, eye.z], at: [q.x + (m.x - q.x) * 0.4, q.y + 0.85, q.z + (m.z - q.z) * 0.4] };
    }

    if (s.sided && !s.busy && !s.insert && !s.live && (there(g).some((p) => p.speed > 0.5) || g.time > s.sided + 6)) s.loose();

    // ---- where to go next
    const to = next(g, s, null); s.target = to?.at.clone() ?? null; s.targetName = to?.name ?? '';

    if (s.busy || s.act === 0) return;

    // ---- by night: his torch searches the ground before him. Held straight ahead it shines into the lens whenever he comes towards it, and then nobody sees anything
    for (const p of g.players) if (p.torch.on && !p.frozen && p.person) { const a = (p.heading * Math.PI) / 180, beam = s.beams.get(p) ?? new THREE.Vector3(); beam.set(p.position.x + Math.sin(a) * 3.4, p.position.y + 0.1, p.position.z - Math.cos(a) * 3.4); if (!s.beams.has(p)) s.beams.set(p, beam); p.person.aimAt(beam); }
      else { const beam = s.beams.get(p); s.beams.delete(p); if (beam && (p.person as any)?.aiming === beam) p.person!.aimAt(null); }

    // ---- the audience
    if (!g.args.scene) s.viewers -= dt * g.tune.leave! * (1.1 + 0.4 * s.act) * (0.45 + s.viewers / 420) * (s.onHim ? 0.5 : s.lost > 0.8 && g.time > s.noise ? 2.4 : s.score > 0.5 ? 0.7 : 1);
    if (s.viewers < 160 && !s.warned) { s.warned = true; g.sound.play('phone_ring_80s', { gain: 0.5 }).stop(2.5); g.sound.speak('That\'s the station calling, Dale. Do something.', reporter); g.ui.banner('LOSING VIEWERS', { color: 'red' }); }
    if (s.viewers > 220) s.warned = false;
    if (s.viewers < CANCEL) return g.end({ won: false, title: 'CANCELLED', lines: ['We now join league bowling, already in progress.', `Proof ${Math.round(s.proof)} of ${NEED}%`] });
    if (s.act === 3 && !s.finale && s.minutes >= 19 * 60) return g.end({ won: false, title: 'BUMPED FOR BOWLING', lines: ['Seven o\'clock, and not enough to show.', `Proof ${Math.round(s.proof)} of ${NEED}%`] });

    if (!g.args.scene && s.lost > 2.6 && g.time > s.muttered && g.time > s.noise + 2) { s.muttered = g.time + 24; g.sound.speak(MUTTER[s.mutterIndex++ % MUTTER.length]!, crew); }

    for (const who of there(g)) {
      // ---- the wooden foot
      const me = who.person!, mud = s.muds.find((m) => !m.done && g.time > m.rest && m.point.distanceTo(who.position) < 2.2);
      if (s.act === 1 && mud && who.input.held('interact')) {
        if (!s.stamping.has(me)) { s.stamping.set(me, g.time); me.stop(); }
        const beat = (g.time - s.stamping.get(me)!) * BEAT; me.face(mud.point);
        if (Math.floor(beat) !== Math.floor(beat - dt * BEAT) && Math.floor(beat) % 2 === 1) { g.sound.play('step_mud', { at: mud.point, gain: 1.4 }); who.input.rumble({ strong: 0.35, weak: 0.1, seconds: 0.06 }); }
        const risk = (s.fakeRisk.get(me) ?? 0) + (s.sees.get(me) ? dt : 0); s.fakeRisk.set(me, risk); s.print = Math.min(0.99, s.print + dt / g.tune.press!); if (risk > g.tune.eyes!) return s.caught(me);
      } else if (s.stamping.has(me)) { s.away(me); s.fakeRisk.delete(me); if (s.print < 1) s.print = 0; }

      const joke = who.input.consume('ham'), lie = who.input.consume('decoy') || (who.n === 1 && s.shouts > 0.22 && g.time > s.decoyHot);
      if (s.live) { if (lie && !s.tells) { s.tells = true; me.pointAt(s.foot, { seconds: 4 }); } continue; }
      if (lie && g.time > s.decoyHot) s.decoy(me); else if (joke && g.time > s.hamHot) s.ham(me); else if (joke || lie) who.input.rumble({ weak: 0.3, seconds: 0.06 });
    }
  },

  // What only eyes, ears and hands get. In a world with friends this runs on every copy, `update` on one.
  show(g, s, dt) {
    const me = g.player, all = HIS.get(s) ?? new Map(), his = all.get(me.n) ?? {}; HIS.set(s, all); all.set(me.n, his); if (me.n === there(g)[0]!.n) poses(g, s);

    // ---- his own camera, up in a tree to catch Bigfoot, catches him: in the corner of every picture there is
    const one = g.play.where === 'same-screen'; if (!one || me.n === there(g)[0]!.n) {                       // on one screen it belongs to all of them
      const screen = one ? all.get(0) ?? {} : his; if (one) all.set(0, screen); screen.inset ??= g.cam.inset({ corner: 'br', size: 0.4 }); if (s.tree && !screen.inset.on) screen.inset.wall([...s.tree.eye], [...s.tree.at]); screen.inset.on = !!s.tree;
    }

    // ---- live, he can only go sideways. Whoever sits at another device walks there
    if (s.steps !== null && !(me as any).far) {
      const q = me as any, x = g.input.vector('move').x, off = me.position.x - s.steps, edge = Math.abs(off) > s.reach && x * off > 0; me.frozen = true; q.velocity.x = edge ? 0 : q.velocity.x + (x * 1.5 - q.velocity.x) * Math.min(1, dt * 16); q.heading = 180;
    }

    // ---- the red lamp burns while they have him, and goes out when they have lost him
    const lit = s.sees.get(me.person!) !== false || s.busy; if (lit !== (his.lit ?? true)) { his.lit = lit; if (lit) g.input.dualsense.light(null); else g.input.dualsense.light(0, 0, 0); }
  },

  autopilot(g, s, pad) {
    if (s.asking && g.time > s.asking.at) { g.ui.answer(s.asking.ids[(g.args.end === 'hush' ? 1 : g.args.end === 'show' ? 0 : g.seed + s.shown) % s.asking.ids.length]!); s.asking = null; }
    if (s.busy || g.args.bot === 'idle') return;
    const second = g.player.n > 1 && there(g).length > 1;      // whoever is left does what the first one did
    if (s.live) return void (second || covers(g, s, pad, g.player.person!));       // Norm stands where he stands, and that is something as well
    const p = g.player.position;
    if (second) { // Norm: stays with Dale, shows every other thing, carries what lies about, and shouts while Dale has a foot in his hand
      const dale = g.players[0]!, sign = s.signs.find((i) => !i.done && i.thing.position.distanceTo(p) < 2.6), item = s.act === 2 && !s.carry.has(g.player) ? s.items.find((i) => !i.used && i.thing.position.distanceTo(p) < 7 && i.thing.position.distanceTo(p) < i.thing.position.distanceTo(dale.position)) : null, hollow = s.carry.has(g.player) ? s.traps.find((t) => !t.id && t.point.distanceTo(p) < 7) : null;
      if (s.act === 1 && s.stamping.size && s.seen && g.time > s.decoyHot) return void pad.press('decoy');
      if (sign && s.act === 1 && s.shown % 2 === 1 && s.seen) { if (pad.walkTo(sign.thing, { near: 1.5 })) pad.press('interact'); return; } const to = item?.thing ?? hollow?.point; if (to) { if (pad.walkTo(to, { near: 1.5 })) pad.press('interact'); return; }
      if (s.fresh > 0.95 && s.seen && g.time > s.hamHot && s.act > 0 && g.time % 60 > 30) return void pad.press('ham');
      return void pad.walkTo(dale.position.clone().add(new THREE.Vector3(1.6, 0, 1)), { near: 1.6, run: dale.position.distanceTo(p) > 6 });
    }
    const lazy = g.args.bot === 'lazy', use = (what: THREE.Vector3 | THREE.Object3D | typeof s.norm, near: number, run = false) => { if (pad.walkTo(what as any, { near, run })) pad.press('interact'); };       // lazy, for the tools: somebody who neither jokes nor cheats
    if (!lazy && s.apeInShot > 0.7 && g.time > s.decoyHot && !s.sighted && !s.taped) return void pad.press('decoy');
    if (!lazy && s.fresh > 0.95 && s.seen && s.score > 0.35 && g.time > s.hamHot && s.act > 0) pad.press('ham');
    if ((g.time < s.hamHot - 1.4 || s.dale.talking) && s.lost < 0.5 && !s.stamping.size) return;      // he stands still while he speaks, or nobody films his face
    if (s.act === 1) {
      const mud = s.muds.find((m) => !m.done);
      if (g.args.bot === 'cheat') { if (mud && pad.walkTo(mud.point, { near: 1.2 }) && s.seen) pad.set('interact', true); return; }
      if (!lazy && s.shown === 1 && mud && s.faked === 0 && s.strikes < 2) {
        if (!pad.walkTo(mud.point, { near: 1.2 })) return;
        if (s.lost < 0.2 && g.time > s.botDecoy) { s.botDecoy = g.time + 9; return void pad.press('decoy'); }
        if (s.lost > 0.2 || s.stamping.size) pad.set('interact', true);
        return;
      }
      const next = s.signs.filter((i) => !i.done).sort((a, b) => a.thing.position.distanceTo(p) - b.thing.position.distanceTo(p))[0];
      if (next && pad.walkTo(next.thing, { near: 1.4 }) && s.seen) pad.press('interact');
    } else if (s.act === 2) {
      const chat = ([['norm', s.norm], ['marge', s.marge], ['ellis', s.ellis]] as const).find(([id, who]) => !s.talked[id] && who.position.distanceTo(p) < 9);
      if (chat && !g.challenge && g.player.n === 1) return use(chat[1], 1.8);
      if (s.target) use(s.target, 1.5, s.target.distanceTo(p) > 12);
    } else if (s.act === 3 && s.target) pad.walkTo(s.target, { near: s.finale ? 8 : 1.6, run: s.target.distanceTo(p) > 12 });
  },
  challenges: moments,
});
