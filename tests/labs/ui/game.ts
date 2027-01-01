import { game, THREE, write } from 'gecam';
import type { Game, GameSpec } from 'gecam';
import type { Board, Ui } from 'gecam/ui/index.ts';
import { plate } from 'gecam/ui/keys.ts';

/**
 * Everything the ui part can do. By itself (title screen, `gecam shot`) it is a show reel of a minute: every five seconds another
 * machine with its own stamp, captions, speech and readings. Played, it is a tiny game with prompts, a goal, a question and an ending.
 * In the browser: ?camera=onboard&controls=drive&style=race&reel=no; on the command line: --set style=film,camera=film16color
 * Paper: --set note=diary (letter, form, postcard, label, map), with paper=goes the world goes on meanwhile.
 */
const ask = new URLSearchParams(globalThis.location?.search ?? ''), set = (globalThis as any).__gecamTools?.args ?? {}, query = (k: string, d?: string): any => set[k] ?? ask.get(k) ?? d;

if (globalThis.location) Object.assign(globalThis, { __write: write, __plate: plate }); // for tests that draw as a game does, and as a machine does
/** With ?buttons=yes an action for every button there is, so that all their pictures can be looked at: {bCross}, {bL1}; on the keyboard the keys of the same place in this list. */
const BUTTONS = ['cross E', 'circle Q', 'square W', 'triangle R', 'L1 Space', 'R1 Shift', 'L2 CapsLock', 'R2 G', 'create Tab', 'options Enter', 'L3 Backspace', 'R3 Escape', 'up ArrowUp', 'down ArrowDown', 'left ArrowLeft', 'right ArrowRight', 'touchpad 7', 'mic F5', 'fnLeft MouseLeft', 'fnRight MouseRight', 'paddleLeft MouseMiddle', 'paddleRight WheelUp'].map((t) => t.split(' '));
const spec = game({
  title: query('title', 'TAPE 4'),
  subtitle: query('subtitle', 'Tanner Creek, October 21 to 23'),
  camera: query('camera', 'hi8'),
  date: query('date', '1994-10-21 23:47'),
  weather: query('weather', 'clear'),
  controls: query('controls', 'walk').includes(',') ? query('controls').split(',') : query('controls', 'walk'),
  style: query('style'), // left out: the one that suits the camera
  ...(query('buttons') ? { actions: Object.fromEntries(BUTTONS.map(([pad, keys]) => [`b${pad[0].toUpperCase()}${pad.slice(1)}`, { type: 'button' as const, pad: /^(touchpad|mic|fn|paddle)/.test(pad) ? [pad as 'mic', 'create'] as const : pad as 'cross', keys, shared: true, label: pad }])) } : {}),
  ...(query('gone') ? { actions: Object.fromEntries(query('gone').split(',').map((n: string) => [n, { type: 'button' as const, pad: null, keys: null, label: `No ${n}` }])) } : {}), // ?gone=jump,nightShot: this game has no such thing
  ...(query('own') ? { actions: { shout: { type: 'button' as const, pad: 'down' as const, keys: 'H', label: 'Shout' }, map: { type: 'button' as const, pad: ['touchpad', 'create'] as const, keys: ['Tab', 'M'] as const, label: 'What is left' } } } : {}), // ?own=yes: two buttons no other game has, the second in the place of one that others have
  ...(query('levers') ? { actions: { turn: { type: 'axis' as const, pad: 'leftStick.x' as const, keys: { minus: 'A', plus: 'D' } as const, label: 'Turn' }, winch: { type: 'axis' as const, pad: { minus: 'L2', plus: 'R2' } as const, keys: { minus: 'S', plus: 'W' } as const, label: 'Winch' } } } : {}), // ?controls=none&levers=yes: a crane with two of them
  help: ['Find what the others left behind.', 'The lamp shows you the way, and shows you to everyone else.', ...(query('words') ? ['Not everybody in there wants to be found. Whoever is startled runs, and whoever runs is gone for the night.', 'Two falls and you are done. Twelve batteries, no more, and what you have not found yet is on the back of your map.'] : [])], // ?words=many: so many that the keys would lie below the foot of the page
  credits: ['Written and built for the test bench'],
  ...(query('about') ? { about: {
    source: 'The Turn of the Screw (1898)', plan: 'PLAN.md', genre: 'Horror', perspective: 'first person, a camcorder in the hand', art: 'found footage of October 1994 on Hi8', animation: 'motion capture, blended by speed', audio: 'field recordings and voices from the library, no music', online: 'none',
    testing: 'played by its autopilot, no limit', research: 'camcorder manuals of 1994', environment: 'Claude Code on Linux', model: 'Anthropic, Claude Opus 5.6', effort: 'high',
    feedback: { testing: ['The first shot was black until the lamp beside the door had more light.', 'A run of ten seeds found two places where the autopilot could not get out of the cellar again.'], engine: ['Rooms with a seed of their own made building the house a matter of minutes.', 'I missed a way to ask which lamp somebody stands under.'], prompt: ['The size of the game was not said: I took twenty minutes of play.'] },
  } } : {}),
  ...(query('choices') ? { choices: { wood: ['What is out there', { calm: 'Keeps away', real: 'As it comes', hard: 'Knows you are here' }, 'real'], map: ['The way is marked', { off: 'Off', on: 'On' }, 'off', { live: true, hint: 'Rags in the trees, for whoever loses his way in the dark.' }] } as const } : {}),
  // ?dev=own: a place, a switch and a challenge of its own for whoever tries it out.
  ...(query('dev') ? { dev: { places: { 'Behind the car': { car: 1 } }, toggles: { paths: 'Paths they walk' } }, challenges: { box: { kind: 'moment' as const, seconds: 12, verb: 'reach', goal: 'Reach the box', label: 'metres', target: 3, watch: () => ({ score: 0 }) } } } : {}),
  // ?pages=own: a title and results that it draws itself, and rows of its own in the menus. What the painters were given lies in __page; with __drop one of them makes a mistake.
  ...(query('pages') ? { screens: {
    behind: { args: { shot: 'poster' } },
    title(c, p, g) { const b = globalThis as any; if (b.__drop) throw new Error('the painter has dropped his brush'); b.__page = { ...p, args: g.args }; c.fillStyle = '#7a1f1a'; c.fillRect(p.left, p.top, p.width / 4, p.height / 5); write(c, 'OWN TITLE', p.left, p.top + 40, { size: 40 }); return p.time < 0.5; },
    pause(c, p) { (globalThis as any).__page = p; c.fillStyle = '#2a5a3a'; c.fillRect(p.free.left, p.free.top, p.width / 4, p.height / 5); },
    results(c, p) { (globalThis as any).__page = p; c.fillStyle = '#1f3a7a'; c.fillRect(p.left, p.top, p.width / 4, p.height / 5); write(c, p.end!.title, p.left, p.top + 40, { size: 40 }); },
    rows: {
      title: { nights: { label: (g) => (g.saved.get('nights', 0) ? 'Nights so far' : null), read: (g) => [`${g.saved.get('nights', 0)} nights`, 'Hold {crouch} in the dark'] } },
      pause: { map: { label: 'The map', draw(c, p) { (globalThis as any).__page = p; c.fillStyle = '#c8b98a'; c.fillRect(0, 0, p.width, p.height); } }, early: { label: 'Give it up', sure: true, go: (g) => { g.log('given up'); } }, again: { label: 'This room again', go: () => ({ from: { room: 3 } }) } },
      results: { tapes: { label: 'All that is on these tapes', read: ['One', 'Two'] } },
    },
  } as GameSpec<any>['screens'] } : {}),
  tune: { patience: [0.7, 0, 1, 'Its patience'], drain: [0.01, 0, 0.1, 'Battery used in a second', 0.005], far: [3.4, 1, 9, 'Metres to the box', 0.2] },
  build(g) {
    const ui = g.ui as Ui, std = (color: number, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), std(0x3e3e3c, 0.8)), { surface: 'asphalt' });
    const box = (x: number, z: number, w: number, h: number, d: number, m: THREE.Material, y = h / 2) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.world.add(b); return b; };
    for (let i = 0; i < 7; i++) box(-15 + i * 5, -14 - (i % 3), 4.7, 5 + ((i * 7) % 5), 5, std([0x8a5a44, 0x9b8f7c, 0x6d6257, 0x7c4b3c][i % 4]));
    box(3.4, -6.4, 1.8, 0.7, 4.2, std(0xe8e6de, 0.3, 0.2), 0.75); box(3.5, -6.2, 1.5, 0.6, 2, std(0x202428, 0.1, 0.3), 1.35);
    box(-4.2, -5, 0.9, 2.3, 0.9, std(0x9a2a22, 0.4)); const crate = box(-1.6, -g.tune.far, 0.7, 0.6, 0.6, std(0x7a6a4a));
    for (const x of [-7, 1.2, 9]) { box(x, -8.6, 0.12, 5, 0.12, std(0x30343a, 0.5, 0.6)); g.light.lamp({ kind: 'bulb', lm: 5200, kelvin: 2100, radius: 0.12, at: [x, 5.1, -8.4] }); }
    if (query('note')) paper(g, ui, crate);
    else if (query('levers')) g.cam.tripod([0.3, 1.6, 3.2], [0.2, 1.5, -6]); // nobody walks about there
    else if (g.auto && query('reel', 'yes') !== 'no') { g.cam.tripod([0.3, 1.6, 3.2], [0.2, 1.5, -6]); g.run(() => reel(g, ui)); }
    else play(g, ui, crate);
    return { crate };
  },
  update(g) { if (spec.controls === 'drive') { for (const a of ['steer', 'throttle', 'brake']) g.input.value(a); g.input.held('handbrake'); } }, // what a car would ask for
  autopilot() {},
});
export default spec;

const order = (t: number): Board => ({
  lap: [12, 44], position: [3, 24], speed: 262 + 14 * Math.sin(t),
  rows: [{ place: 1, name: 'Moreau', gap: '12' }, { place: 2, name: 'Hayashi', gap: '+4.1' }, { place: 3, name: 'Lindqvist', gap: `+${(6.3 + Math.sin(t) * 0.4).toFixed(1)}`, you: true }, { place: 4, name: 'Da Costa', gap: '+9.8' }, { place: 5, name: 'Whitlock', gap: '+21' }],
});

/** The same for American television: car numbers, laps to go, flags. */
const sunday = (t: number, more: Partial<Board> = {}): Board => ({
  lap: [171, 200], position: [16, 22], speed: 268 + 9 * Math.sin(t), ...more,
  rows: [['Rainey', 7], ['Castle', 11], ['Whitlock', 28], ['Mayfield', 3], ['Dempsey', 17], ['Spears', 88], ['Barlow', 30], ['Tarpley', 60], ['Orrick', 67], ['Kowalski', 15], ['Bodine', 9], ['Pruitt', 21], ['Hale', 5], ['Sutter', 44], ['Coyle', 71], ['Ware', 43]].map(([name, number], i) => ({ place: i + 1, name: String(name), number, you: i === 15 })),
});

/** A game's own drawing: the focus frame of a viewfinder, narrow samples and all. */
function viewfinder(c: OffscreenCanvasRenderingContext2D, time: number) {
  c.scale(1.125, 1); // from here on 640 x 480 with square corners
  const s = 46 + 5 * Math.max(0, Math.sin(time * 3)) * (time % 6 < 2 ? 1 : 0);
  for (const [colour, w] of [['#050505', 8], ['#efefef', 4]] as const) { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(320 + x * s, 240 + y * (s - 18)); c.lineTo(320 + x * s, 240 + y * s); c.lineTo(320 + x * (s - 18), 240 + y * s); } c.stroke(); }
}

/** Another one, in ready-made lettering and only twice a second. */
function wind(c: OffscreenCanvasRenderingContext2D) { c.scale(1.125, 1); write(c, 'WIND 14 MPH', 42, 366, { face: 'network', color: '#f6d31f', size: 26 }); }

function* reel(g: Game, ui: Ui) {
  const shot = (camera: Parameters<Game['cam']['use']>[0], time: string) => { g.cam.stamp(null); for (const id of ['battery', 'tape', 'rounds', 'tires', 'fuel']) ui.gauge(id, null); ui.race(null); ui.draw(null); g.cam.use(camera); g.sky.time = time; g.cam.cut(() => undefined); };
  {
    shot('hi8', '1994-10-21 23:47'); g.cam.stamp('camcorder');
    ui.gauge('battery', () => 0.62); ui.gauge('tape', () => 41); ui.draw(viewfinder);
    ui.subtitle('Owen? Owen, if that is you, this is not funny any more.', { who: 'Colleen' }); yield 5;

    shot('dashcam', '1995-11-02 01:17'); g.cam.stamp('dashcam');
    ui.subtitle('Show me on a stop, white pickup, Fifth and Main.', { who: 'Unit 14' }); yield 5;

    shot('cctv', '1995-03-04 02:16'); g.cam.stamp('cctv', { lines: () => ['CAM 03 LOADING BAY'] }); yield 5;

    shot('vhs', '1996-12-14 22:41'); g.cam.stamp('bodycam', { lines: () => ['UNIT 2217'] });
    ui.gauge('rounds', () => 4, { label: 'RDS', warn: (v) => v < 5 }); ui.gauge('battery', () => 0.15, { warn: (v) => v < 0.2 });
    ui.subtitle('Police! Search warrant! Hands, let me see your hands!', { who: 'Ofc. Reyes' }); yield 5;

    shot('betacam', '1991-06-08 15:20'); ui.caption('Dale Purvis', 'Garden Center Owner', { style: 'news', seconds: 4.8 });
    ui.subtitle('I never said it was a bear. I said it was bigger than a bear.', { who: 'Dale' }); yield 5;

    shot('betacam', '1995-07-02 17:40'); ui.caption('Sgt. Ray Moss', 'Domestic Disturbance, 9:42 PM', { style: 'cops', seconds: 4.8 }); yield 5;

    shot('onboard', '1993-05-23 14:10'); ui.race(() => order(g.time)); yield 5;

    shot('onboard', '1993-11-05 00:43'); ui.race(() => ({ speed: 278 + 6 * Math.sin(g.time) })); ui.caption('湾岸線 最終対決', '首都高速 午前0時43分', { style: 'race', seconds: 4.8 }); yield 5;

    shot('onboard', '1993-11-05 05:50'); ui.caption('Kenji Mori', 'Skyline, 620 PS', { style: 'race', seconds: 4.8 }); yield 5;

    shot('betacam', '1987-09-27 15:10'); ui.race(() => sunday(g.time), { look: 'network' }); ui.gauge('tires', () => 0.62, { bar: true }); ui.gauge('fuel', () => '9 LAPS'); ui.draw(wind, { every: 0.5 });
    ui.subtitle('Thirty to go, and nobody down there is lifting.', { who: 'Booth' }); yield 5;
    ui.race(() => sunday(g.time, { flag: 'yellow' }), { look: 'network' }); ui.banner('WRECK AHEAD - GO LOW', { color: 'red', seconds: 3.5 }); yield 3.8;
    ui.draw(null); ui.race(() => ({ replay: true }), { look: 'network' }); ui.caption('#43 Dale Rainey', 'Cedar Gap, Tennessee', { style: 'network', seconds: 3.6 }); yield 4;

    shot('film16color', '1988-09-12 18:10'); ui.caption('Ruth Halvorsen', 'Kestrel, Alaska', { style: 'documentary', seconds: 4.8 }); yield 5;

    shot('vhs', '1991-12-25 10:20'); g.cam.stamp('camcorder', { corner: 'br' }); ui.caption('Christmas 1991', "At Grandma's", { style: 'home', seconds: 4.8 }); yield 5;
  }
  g.end({ won: true, title: 'End of reel' });
}

const FOUND: Record<string, [string, NonNullable<Parameters<Ui['note']>[1]>]> = {
  diary: ['It sees the LAMP. Turn it off, stand still, let it pass. We are at the brook.', { title: 'Sam -', by: 'Nell' }],
  letter: ["Dear Ruth, I know what they say about the mill, and most of it is true. I have put the key where we used to hide the cigarettes. Go in by the coal door, never by the front.\n\nWhatever you hear upstairs, it is not me. I have been gone since Sunday, and I am not coming back for the dog.\n\nBurn this when you have read it.", { kind: 'letter', title: 'Tuesday night', by: 'Arthur' }],
  form: ['SUBJECT WAS LAST SEEN AT 11:40 PM NEAR THE WATER TOWER. TWO WITNESSES HEARD A TRUCK. NO TIRE TRACKS FOUND. DOG REFUSED TO ENTER THE BUILDING.', { kind: 'form', title: 'Missing person', by: 'R. Moss' }],
  postcard: ['The food is bad and the lake is lovely. We saw the light again last night, right over the island. Back on Sunday, if the boat runs.', { kind: 'postcard', title: 'Mrs. E. Halvorsen - 14 Mill Road - Kestrel, Alaska', by: 'Ted' }],
  label: ['Camp, last night\nDO NOT PLAY', { kind: 'label', title: 'Hi8  P6-120' }],
  map: ['Follow the tapes, not the voices.', { by: 'W.', draw: (c, w, h) => { c.beginPath(); c.moveTo(16, h - 8); c.bezierCurveTo(90, h - 50, 50, 70, 160, 74); c.stroke(); c.setLineDash([2, 10]); c.beginPath(); c.moveTo(160, 74); c.lineTo(w - 74, 34); c.stroke(); c.setLineDash([]); c.strokeRect(w - 70, 12, 34, 26); c.fillText('old house', w - 120, 68); c.fillText('brook', 84, h - 40); } }],
};
/** Something is found: with ?note=letter at once, and again from the box by the wall. */
function paper(g: Game, ui: Ui, crate: THREE.Object3D): void {
  const [text, o] = FOUND[query('note')] ?? FOUND.diary, read = () => ui.note(query('words', text), { ...o, pause: query('paper') !== 'goes' });
  if (g.auto) g.cam.tripod([0.3, 1.6, 3.2], [0.2, 1.5, -6]); else g.player.walk({ at: [0.3, 3.2], facing: 0 });
  g.cam.stamp('camcorder'); ui.gauge('battery', () => 0.62); if (query('lamp')) g.cam.lamp = true;
  if (!g.auto) g.player.usable(crate, { label: 'Read it again', reach: 3, use: () => g.run(function* () { yield read(); g.log('read again'); }) });
  g.run(function* () { ui.goal('Look in the box by the wall'); yield 1; const at = g.time; yield read(); g.log('read', +(g.time - at).toFixed(2)); if (query('says')) ui.subtitle(query('says')); yield 0.5; ui.tell('Press {light} for the lamp'); });
  if (query('says')) g.run(function* () { yield 0.9; ui.subtitle(query('says'), { who: 'Theo', seconds: 6 }); });
}

function play(g: Game, ui: Ui, crate: THREE.Object3D): void {
  const drive = spec.controls === 'drive' || spec.controls === 'fly';
  if (drive) g.cam.tripod([0.3, 1.6, 3.2], [0.2, 1.5, -6]); else g.player.walk({ at: [0.3, 3.2], facing: 0 });
  if (['hi8', 'vhs'].includes(String(spec.camera))) g.cam.stamp('camcorder'); if (spec.camera === 'dashcam') g.cam.stamp('dashcam'); if (spec.camera === 'cctv') g.cam.stamp('cctv');
  let battery = 1; g.every(1, () => { battery = Math.max(0, battery - g.tune.drain); }); ui.gauge('battery', () => battery, { warn: (v) => v < 0.2 });
  if (!drive) g.player.usable(crate, { label: 'Open the box', reach: 3, use: () => g.run(function* () {
    const pick = ui.ask('Take the tape?', { take: 'Take it', leave: 'Leave it here' }, { seconds: 20 }); yield pick; g.log('answer', pick.value);
    if (pick.value === 'take') g.end({ won: true, title: 'You got out', lines: ['4 of 5 things found', '12 minutes of tape left', 'Seen twice'] });
    else ui.tell('You leave it where it is.');
  }) });
  if (query('places')) g.after(3, () => g.checkpoint('The box', { box: 1 }));
  g.run(function* () {
    yield 0.6; ui.goal('Look in the box by the wall');
    yield 1.4; const say = { drive: 'Hold {brake} before the bend', fly: 'Press {flaps} to come in slowly' } as Record<string, string>;
    ui.tell(say[String(spec.controls)] ?? 'Press {light} for the lamp', { title: 'Lamp' });
    yield 4; ui.subtitle('Did you hear that? Over by the car.', { who: 'Theo' });
  });
}
