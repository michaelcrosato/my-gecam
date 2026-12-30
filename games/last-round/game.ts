import { game, THREE, type Game } from 'gecam';

/**
 * A bar in 1991, twenty minutes before it closes. Somebody stands by the wall with a camcorder and watches: a quarrel, a door,
 * a waitress who cannot see anybody sad, and a landlord who takes the last one home, and then the one with the camera.
 */

/** A box whose material keeps its real size, whatever the box measures. */
function block(w: number, h: number, d: number, m: THREE.MeshStandardMaterial): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(w, h, d), uv = geometry.attributes.uv!, one = (m.userData.metres as number) ?? 1;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const f = faces[i >> 2]!; uv.setXY(i, uv.getX(i) * f[0]! / one, uv.getY(i) * f[1]! / one); }
  return new THREE.Mesh(geometry, m);
}

/** The room: ten metres by eight, the door in the east, the counter along the north wall. */
function bar(g: Game) {
  const house = g.place.rooms({
    at: [0, 0], facing: 90, seed: 'anchor', plan: Array(10).fill('EEEEEEEE').join('\n'),
    rooms: { E: { type: 'empty', name: 'bar', wall: 'wood_panel_70s', floor: 'floor_wood_worn' } },
    windows: false, furniture: false, height: 2.8, outside: 'brick', lights: 'off',
  });
  const dark = g.props.material('wood_panel_dark'), wood = g.props.material('wood_panel_brown', { tint: '#8a5a3a', rough: 0.35 });
  const paint = (color: string, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const black = paint('#14110f', 0.5), brass = new THREE.MeshStandardMaterial({ color: '#b98a3a', roughness: 0.3, metalness: 1 });

  // ---- the counter, with a rail for the feet, and the shelf with the bottles behind it
  const counter = new THREE.Group(); counter.name = 'counter';
  const put = (to: THREE.Object3D, m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); to.add(m); return m; };
  put(counter, block(5.2, 1.02, 0.5, dark), 0, 0.51, 0); put(counter, block(5.4, 0.05, 0.66, wood), 0, 1.045, 0.03);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.2, 12), brass); rail.rotation.z = Math.PI / 2; put(counter, rail, 0, 0.2, 0.36);
  g.world.add(counter, { at: [0.2, -2.45], surface: 'wood' });
  const shelf = new THREE.Group();
  put(shelf, block(5.2, 0.95, 0.38, dark), 0, 0.475, 0); for (const y of [0.97, 1.35, 1.73]) put(shelf, block(5.2, 0.03, y < 1 ? 0.4 : 0.24, wood), 0, y, y < 1 ? 0 : -0.07);
  g.world.add(shelf, { at: [0.2, -3.76], surface: 'wood' });
  for (const y of [0.985, 1.365, 1.745]) for (let x = -2.3; x < 2.7; x += g.rng.range(0.13, 0.22)) {
    const at: [number, number, number] = [x, 0.3 + y, -3.83 + g.rng.range(-0.03, 0.05)];
    const what = g.rng.int(0, 5);
    if (what < 3) g.props.add('bottle_whiskey', { at, facing: g.rng.range(0, 360), solid: false }); else if (what < 5) g.props.add('bottle_beer', { at, solid: false }); else g.props.add('wine_glass', { at, solid: false });
  }
  g.props.add('cash_register_80s', { at: [2.35, 1.37, -2.5], facing: 0, solid: false });
  for (const [x, z] of [[-1.3, -2.35], [0.62, -2.3], [0.8, -2.42]] as const) g.props.add('beer_mug', { at: [x, 1.37, z], solid: false });
  g.props.add('ashtray_full', { at: [-0.3, 1.37, -2.3], solid: false });
  const stools = [-1.9, -0.7, 0.5, 1.7].map((x) => g.props.add('stool_diner', { at: [x, -1.75], facing: 0 }));

  // ---- tables: a round top on an iron foot
  const table = (x: number, z: number) => {
    const t = new THREE.Group(); t.name = 'table';
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.035, 32), wood), leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 12), black), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.03, 20), black);
    put(t, top, 0, 0.732, 0); put(t, leg, 0, 0.37, 0); put(t, foot, 0, 0.015, 0);
    return g.world.add(t, { at: [x, z], surface: 'wood' });
  };
  const rayTable = table(-1.25, 2.45), rickTable = table(-0.75, -0.85), third = table(3.7, -1.9);
  const chair = (x: number, z: number, facing: number) => g.props.add('dining_chair_cross', { at: [x, z], facing });
  const rayChair = chair(-0.62, 2.45, 270), rickChair = chair(-0.8, -0.05, 195);
  chair(-1.25, 3.15, 0); chair(4.35, -1.9, 270);
  g.props.add('ashtray', { on: rayTable, at: [0.12, 0.75, 0.2], solid: false }); g.props.add('bottle_whiskey', { on: rayTable, at: [-0.12, 0.75, -0.22], solid: false });
  const bag = g.props.add('handbag_brown', { at: [-0.62, 1.05, -0.72], facing: 200, solid: false });
  g.props.add('wine_glass', { on: rickTable, at: [0.05, 0.75, -0.24], solid: false }); g.props.add('beer_mug', { on: rickTable, at: [-0.16, 0.75, -0.05], solid: false });
  g.props.add('beer_mug', { on: third, at: [0.1, 0.75, -0.1], solid: false });

  // ---- what hangs and stands along the walls
  const jukebox = g.props.add('jukebox', { at: [4.4, 2.75], facing: 270, lit: true });
  g.props.picture('flat_posters', { at: [1.2, 1.95, 3.97], facing: 0, width: 1.9 });
  g.props.picture('flat_family_photos', { at: [-2.6, 1.95, 3.97], facing: 0, width: 1.5 });
  g.props.add('dart_board', { at: [4.95, 1.77, 1.5], facing: 270, solid: false }); g.props.add('wall_clock', { at: [4.95, 2.45, -1.2], facing: 270, solid: false });
  g.props.add('piano_console', { at: [-0.6, 3.68], facing: 0 });
  const lightSwitch = block(0.08, 0.12, 0.02, paint('#d8d0bc', 0.5)); g.world.add(lightSwitch, { at: [4.92, 1.5, 0.74], facing: 270, solid: false });

  // ---- light: warm lamps over the counter and the tables, red where one dances
  const lamps: { on: boolean; level: number }[] = [];
  const pendant = (x: number, z: number, y: number, lm: number, color: string) => {
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.17, 0.16, 24, 1, true), new THREE.MeshStandardMaterial({ color, roughness: 0.4, side: THREE.DoubleSide }));
    g.world.add(shade, { at: [x, 0.3 + y + 0.05, z], solid: false });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 2.8 - y - 0.1, 6), black); g.world.add(cord, { at: [x, 0.3 + (2.8 + y + 0.1) / 2, z], solid: false });
    lamps.push(g.light.lamp({ kind: 'bulb', lm, kelvin: 2500, at: [x, 0.3 + y, z] }));
  };
  for (const x of [-1.4, 0.4, 2.2]) pendant(x, -2.5, 1.95, 420, '#1f4a35');
  pendant(-1.45, 2.3, 1.9, 520, '#7a2a1e'); pendant(-1.1, -0.35, 2.05, 620, '#7a2a1e'); pendant(3.7, -1.9, 1.8, 260, '#7a2a1e'); pendant(1.1, 0.75, 2.15, 760, '#7a2a1e');
  lamps.push(g.light.lamp({ kind: 'bulb', lm: 240, kelvin: 2700, at: [-3.9, 2.9, 1.6], bare: true }));     // from the shelf behind whoever films: a little light in the faces
  lamps.push(g.light.lamp({ kind: 'spot', lm: 260, angle: 60, soft: 0.8, color: '#ff5a3a', at: [4.2, 3.0, 3.6], look: [2.5, 1.9], bare: true }));
  lamps.push(g.light.lamp({ kind: 'bulb', lm: 260, kelvin: 2600, at: [4.7, 2.6, 0], bare: true }));
  g.light.lamp({ kind: 'bulb', lm: 700, kelvin: 2100, at: [5.7, 2.9, 0.9] });                     // over the door, outside
  return { house, door: house.door(), stools, bag, counter, rayTable, rickTable, third, rayChair, rickChair, jukebox, lightSwitch, lamps };
}

export default game({
  title: 'LAST ROUND',
  subtitle: 'The Anchor, March 1991',
  camera: 'hi8', date: '1991-03-15 01:42', weather: 'hazy', controls: 'walk', faces: 'shown',
  help: ['Stay by the wall and watch.', 'They close at two.'],
  hub: { about: 'A bar in 1991, just before it closes: a quarrel, a door, a slow dance, and a landlord who sends everybody home. Ninety seconds to watch.' },
  words: {
    brief: 'A small scene in an American bar in March 1991, warm and a little sad, seen by somebody with a camcorder who never speaks. Walt is the landlord, dry and kind. Jo is the waitress. Ray is drunk every night and everybody likes him. Dana waited three hours for Rick on her birthday. Norm and June are an old couple who dance here every week.',
    names: ['Walt', 'Jo', 'Ray', 'Dana', 'Rick', 'Norm', 'June', 'The Anchor'],
  },

  build(g) {
    const b = bar(g), P = g.people;
    g.player.walk({ at: [-4.3, 0.7], facing: 90 });
    g.cam.held('hand'); g.cam.stamp('camcorder');
    g.sound.ambience('house'); const song = g.sound.music('music_small_town', { from: b.jukebox });
    g.after(17, () => g.ui.goal('Stay by the wall and watch'));          // not before: it would lie across the faces of the two who quarrel

    const walt = P.add('man_waistcoat', { at: [0.4, -3.2], facing: 180, name: 'Walt', voice: 'man_gravel', signed: true });
    const jo = P.add('woman_short_blond', { at: [3.1, -1.4], facing: 90, name: 'Jo', voice: 'woman_warm', signed: true });
    const ray = P.add('man_miner', { at: b.rayChair.position, facing: 270, doing: 'sit_table', name: 'Ray', voice: 'man_southern', mood: 'drunk', signed: true });
    const dana = P.add('woman_party_curls', { at: [1.2, -0.75], facing: 180, name: 'Dana', voice: 'woman_young', mood: 'angry', signed: true });
    const rick = P.add('man_denim_jacket', { at: [1.2, 0.85], facing: 0, name: 'Rick', voice: 'man_young', signed: true });
    const norm = P.add('grandfather', { at: [2.4, 2.2], facing: 90, name: 'Norm', voice: 'old_man_slow', signed: true });
    const june = P.add('woman_cardigan', { at: [3.2, 2.2], facing: 270, name: 'June', voice: 'woman', signed: true });
    const s = { b, walt, jo, ray, dana, rick, norm, june, eye: dana as { position: THREE.Vector3 }, zoom: 1, part: 'quarrel', shut: false };
    const look = (at: { position: THREE.Vector3 }, zoom = 1) => { s.eye = at; s.zoom = zoom; };

    // ---- what goes on by itself until somebody has other plans
    walt.act('wipe_counter', { on: b.counter, loop: true });
    jo.act('wipe_table', { on: b.third, loop: true });
    norm.act('dance_slow_together', { with: june, loop: true });
    g.run(function* () { yield 0.5; yield ray.act('drink_drunk'); });

    g.run(function* () {
      // ---- the quarrel
      g.log('quarrel'); look(dana); const began = g.time;
      dana.act('quarrel', { with: rick });
      yield 0.8; yield dana.say('Three hours, Rick! On my birthday!', { mood: 'angry', loud: true });
      yield rick.say('I know what day it is!', { mood: 'angry', loud: true });
      yield dana.say('I talked to Ray for three hours!', { mood: 'angry', loud: true });
      yield ray.say('We had a nice talk.', { mood: 'drunk' });
      yield () => g.time > began + 10.6;
      g.log('drink'); dana.hold('beer_mug'); dana.say('Happy birthday to me!', { mood: 'angry', loud: true, must: true });
      dana.act('throw_drink', { with: rick }); yield 4.6;
      // ---- the door
      g.log('door'); dana.hold(null); dana.gait('angry'); const out = dana.goTo([6.4, 0.1]);
      yield out; b.door.close(0.16); s.part = 'after'; g.cam.shake(0.3); g.log('bang'); dana.gait(null); dana.goTo([6.9, -1.3]);
      yield 0.5; rick.gait('sad'); const down = rick.sit(b.rickChair);
      look(ray, 1.6); yield ray.say('Was that me?', { mood: 'drunk' });
      look(walt, 1.6); walt.lookAt(ray); jo.goTo([0.6, 0.3]); yield walt.say('No, Ray. That was love.', { must: true });

      // ---- somebody is sad, and somebody cannot see that
      look(rick, 1.3); yield down; rick.act('sit_slump'); g.log('sad');
      const kneels = jo.act('kneel_comfort', { with: rick }); yield 3;
      yield jo.say('She left her bag. Nobody leaves without her bag.', { must: true }); yield kneels; g.log('comfort');
      look(jo); jo.say('Look at me. It can always be worse.', { mood: 'happy', must: true }); jo.act('dance_silly', { seconds: 5.5 });
      yield 2; rick.act('laugh', { seconds: 4 }); yield 2.5; g.log('silly');

      // ---- last round
      look(walt, 1.5); walt.hold(null); walt.act('tap_watch'); dana.goTo([0.15, 1.4]); yield walt.say('Last round, folks! Drink up!', { loud: true, must: true });
      jo.act('stool', { on: b.stools[1]! });
      look(ray, 1.6); ray.act('asleep_at_table'); g.log('asleep'); yield 1.7;
      // ---- she comes back for the bag
      look(dana); yield () => dana.position.x < 2.7; g.log('back'); g.run(function* () { yield 1.5; jo.act('polish_glass', { loop: true }); });
      yield dana.say('I forgot my bag.', { must: true }); rick.gait(null); look(rick); yield rick.act('pick_up', { on: b.bag }); g.log('bag');
      yield rick.act('hand_over', { with: dana }); g.log('given'); yield rick.say('I am an idiot.', { mood: 'sad', must: true }); dana.say('I know.', { must: true });
      const there = walt.goTo([-0.78, 1.9], { near: 0.12 });
      // ---- the old couple goes home, and so do they
      const hug = dana.act('hug', { with: rick, seconds: 3.5 }); norm.stop(); june.act('arm_in_arm', { with: norm, to: [7, 5.5] });
      yield 1.8; june.say('Good night, Walt.'); walt.act('wave', { seconds: 2.5 }); yield hug; g.log('hug');
      g.run(function* () { yield dana.act('hand_in_hand', { with: rick, to: [3.6, 0.1] }); dana.goTo([7, -5.5]); yield 0.8; rick.goTo([7.6, -5]); g.log('gone'); song.stop(3); jo.hold(null); jo.act('wave', { seconds: 2 }); jo.goTo([6.6, 4.5]); });

      // ---- and Ray
      look(ray, 1.2); yield there; walt.face(ray); yield 0.4; walt.reach(ray.joint('chest').getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, -0.06)), 'right');
      yield 0.7; yield walt.say('Ray. Time to go home.', { must: true });
      walt.reach(null); walt.goTo([-1.25, 1.1], { facing: ray }); ray.gait('drunk'); yield ray.goTo([-0.35, 1.35]); g.log('up'); look(walt);
      const home = walt.act('arm_round', { with: ray, to: [3.7, 0.1] }); yield 2;
      yield ray.say('Is it tomorrow yet?', { mood: 'drunk', must: true }); yield walt.say('For two hours now, Ray.', { must: true });
      yield home; ray.goTo([7, 5]); look(walt, 1.5);
      // ---- the last one
      yield walt.goTo([4.3, 0.95]); walt.face(g.player); yield 0.7; walt.lookAt(g.cam);
      walt.act('after_you', { hand: 'right' }); yield walt.say('You too, friend. Home.', { must: true }); g.log('you'); yield 0.8; walt.lookAt(null);
      yield walt.act('switch_light', { on: b.lightSwitch }); for (const l of b.lamps) l.on = false; s.shut = true;
      yield 1.3; g.end({ won: true, title: 'GOOD NIGHT', lines: ['The Anchor, five past two'] });
    });
    return s;
  },

  update() {},

  autopilot(g, s, pad) {
    if (Math.abs(zoomed.now - s.zoom) > 0.01) { g.cam.zoom(s.zoom); zoomed.now = s.zoom; }
    pad.lookAt(s.eye);
  },
});
const zoomed = { now: 1 };
