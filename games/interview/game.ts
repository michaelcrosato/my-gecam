import { game, THREE, type Game } from 'gecam';

/**
 * A report of a small television station, November 1991: a farmer's letter box stands a little further down the road every morning.
 * Nobody plays here, one watches. The crew has one camera; what is seen is what the editor made of its tape.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Something painted on a small sheet, as a material. */
function painted(w: number, h: number, draw: (c: OffscreenCanvasRenderingContext2D) => void) {
  const sheet = new OffscreenCanvas(w, h), c = sheet.getContext('2d')!;
  c.textAlign = 'center'; c.textBaseline = 'middle'; draw(c);
  const map = new THREE.CanvasTexture(sheet as unknown as HTMLCanvasElement); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.75 });
}

/** The letter box on its post, dug in by hand, its owner's name stuck on both sides. Its door (+Z) looks to the lane, the flag is up. */
function letterBox(g: Game) {
  const all = new THREE.Group(), wood = g.props.material('siding_bare', { metres: 1.2 }), red = new THREE.MeshStandardMaterial({ color: '#8e2018', roughness: 0.6 });
  const part = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); p.position.set(x, y, z); all.add(p); };
  part(0.095, 1.5, 0.095, wood, 0, 0.36, 0);
  part(0.17, 0.025, 0.46, wood, 0, 1.115, 0.05);
  part(0.006, 0.15, 0.018, red, 0.131, 1.35, 0.17); part(0.006, 0.05, 0.075, red, 0.131, 1.4, 0.135);
  const box = g.props.add('mailbox_us', { at: [0, 0], solid: false });
  all.add(box); box.position.set(0, 1.128, 0.05); box.rotation.set(0, 0, 0);
  const letters = painted(512, 160, (c) => {
    c.fillStyle = '#d2cfc0'; c.font = '700 108px "Arial Narrow", Arial, sans-serif';
    c.save(); c.translate(70, 86); c.rotate(-0.04); c.fillText('G', 0, 0); c.restore();
    c.save(); c.translate(300, 80); c.rotate(0.015); c.fillText('TULLY', 0, 0, 330); c.restore();
  });
  for (const side of [-1, 1]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.115), letters); s.position.set(side * 0.1275, 1.225, 0); s.rotation.y = side * Math.PI / 2; all.add(s); }
  return all;
}

/** The cameraman: thirteen kilos on his shoulder. He breathes, his arm tires, and he follows a face a moment late. `sway` 0 is the tripod. */
class Shoulder {
  shake = 1; handling = 0;
  private stand = V(); private seen = V(); private lens = new THREE.PerspectiveCamera(); private sway = 1; private t = 0; private quick = 1.6;
  private aim: () => THREE.Vector3 = () => this.seen;
  /** Inside g.cam.cut: he stands there already and has his picture. */
  at(stand: THREE.Vector3, aim: () => THREE.Vector3, sway: number) { this.stand.copy(stand); this.aim = aim; this.seen.copy(aim()); this.sway = sway; this.quick = 1.6; }
  /** Swings over to something else, without a cut. */
  to(aim: () => THREE.Vector3, quick = 1.6) { this.aim = aim; this.quick = quick; }
  step(dt: number, eye: THREE.Object3D) {
    this.t += dt; const t = this.t, s = this.sway, l = this.lens;
    this.seen.lerp(this.aim(), 1 - Math.exp(-dt * this.quick));
    const wave = (a: number, b: number, c: number) => Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.3) * 0.33 + Math.sin(t * c + 4.1) * 0.17;
    l.position.copy(this.stand).add(V(wave(0.83, 1.47, 2.9) * 0.012, Math.sin(t * 1.75) * 0.004 + wave(0.61, 1.9, 3.7) * 0.005, wave(0.71, 1.21, 3.1) * 0.01).multiplyScalar(s));
    l.lookAt(this.seen);
    l.rotateY(s * (wave(0.47, 1.13, 2.3) * 0.0042 + wave(7.1, 11.3, 17) * 0.0003));
    l.rotateX(s * (wave(0.39, 0.97, 1.75) * 0.0036 + wave(8.3, 12.1, 19) * 0.0003));
    l.rotateZ(s * wave(0.31, 0.77, 1.9) * 0.004);
    eye.position.copy(l.position); eye.quaternion.copy(l.quaternion);
  }
  hit() {}
}

export default game({
  title: 'POST AND ALL',
  subtitle: 'Channel 6, November 1991',
  camera: 'betacam', date: '1991-11-08 15:35', where: [36.0, -84.9], weather: 'hazy', controls: 'none',
  style: 'station', station: '6', faces: 'shown', captions: false,                 // television came without what is said in writing: whoever wants it has it in Settings
  hub: { about: 'A television report from 1991: a reporter, a farmer, and a letter box that will not stay where it was put. Nothing to play, fifty seconds to watch.' },
  words: {
    brief: 'A report of a small television station in Tennessee in 1991, under a minute, played absolutely straight. Carol Dunn, the reporter, is friendly and brisk. Gene Tully, a farmer of 62, tells that his letter box stands a little further down the road every morning; he is dry, polite and a little embarrassed, and never makes a joke of it: that is the joke.',
    names: ['Gene Tully', 'Carol Dunn', 'Sugar Run Road', 'G', 'TULLY'],
  },

  build(g) {
    // ---- the place: a lane between fields, a low sun, trees behind whoever is filmed
    g.place.countryside({ size: 300, lanes: [[[-150, 0], [0, 0], [150, -4]]], farm: true, wires: true, seed: 3 });
    g.place.trees({ at: [[-12, -36], [-9, -44], [-16, -42]], kind: ['maple', 'beech'], height: [9, 12] });
    g.place.trees({ at: [[-28.6, -12.3], [-33, -19], [-36, -27], [-33, -33], [-39, -18.4], [-38, -25], [-35, -30.5]], kind: ['maple', 'beech'], height: [8, 9.5] });
    g.vehicles.add('pickup_us', { at: [-8.6, -9.8], facing: 62, color: '#6b7672', dirt: 0.8, parked: true });
    g.sound.ambience('country_day');
    const ground = (x: number, z: number, h: number) => V(x, g.world.point([x, z]).y + h, z);

    const gene = g.people.add('man_feed_cap', { at: [0, -6], facing: 200, name: 'Gene Tully', voice: 'man_southern', mood: 'tired', signed: true });
    const carol = g.people.add('woman_brown_jacket', { at: [-0.42, -4.92], facing: 21, name: 'Carol Dunn', voice: 'woman_reporter', signed: true, holds: 'microphone' });
    carol.interview(gene); gene.act('hand_in_pocket', { loop: true });

    const box = letterBox(g), stood = g.world.point([27.5, -3.2]), stands = g.world.point([31.2, -3.25]);     // in the first picture, and in the last one
    g.world.add(box, { at: stood, facing: 172, solid: false });

    // ---- a neighbour drives by behind the camera
    const walt = g.vehicles.add('pickup_us', { at: [120, -3.2], facing: 270, color: '#7a2a22', dirt: 0.7 });
    const lane = (x: number) => (x > 0 ? -x * 4 / 150 : 0);
    const passes = () => { walt.place([62, lane(62)], 270, 11); walt.driver = { step: (car: any) => { const off = car.position.z - lane(car.position.x - 8); car.controls.steer = Math.max(-0.4, Math.min(0.4, off * 0.12 + (270 - car.heading) * 0.02)); car.controls.throttle = car.speed < 11 ? 0.45 : 0.1; } }; };

    const studio = { voice: 'woman_reporter', over: true, name: 'Carol Dunn' };

    // ---- the pictures
    const man = new Shoulder();
    let push: { stop(): void } | null = null;                                      // a slow zoom lasts until the next cut
    const shot = (zoom: number, stand: THREE.Vector3, aim: () => THREE.Vector3, sway = 1, iris = 0) => g.cam.cut(() => { push?.stop(); push = null; g.cam.holder = man; man.at(stand, aim, sway); g.cam.zoom(zoom, { snap: true }); g.cam.exposure = iris; });
    const face = (who: typeof gene, down: number, left = 0) => { const p = V(); return () => { who.joint('head').getWorldPosition(p); p.y -= down; p.x -= left; return p; }; };
    const still = (p: THREE.Vector3) => () => p;
    const near = (zoom: number, down = 0.12) => shot(zoom, ground(0.95, -2.45, 1.56), face(gene, down, 0.07), 1, -0.4);
    const closer = (from: number, to: number, seconds: number) => { push = g.run(function* () { for (let t = 0; t < 1; t += 1 / 60 / seconds) { g.cam.zoom(from * (to / from) ** (t * t * (3 - 2 * t)), { snap: true }); yield; } }); };
    const both = () => shot(2.5, ground(4.2, -3.5, 1.5), still(ground(-0.15, -5.5, 1.22)));
    const listens = () => shot(3.8, ground(2.0, -8.1, 1.56), face(carol, 0.1));
    const far = ground(48, -4.3, 1.0), wide = still(ground(27.5, -3.86, 0.66));

    g.run(function* () {
      shot(15, far, still(V(stood.x, stood.y + 1.22, stood.z)), 0); g.cam.glitch(0.6, 0.5);
      g.after(5.2, () => g.sound.play('bird_crow', { at: [6, 9, -40] }));
      const told = g.sound.speak("For thirty-one years, Gene Tully's mailbox stood at the end of his drive. Then, last Monday, it moved.", studio);
      yield 1.9; g.cam.zoom(5.2); man.to(wide, 1.1);
      yield told; yield 0.5;

      near(3.8);
      yield 0.3; yield carol.say('When did you first notice?');
      g.ui.caption('Gene Tully', 'Sugar Run Road');
      yield 0.2; yield gene.say("Monday. I come out for the paper, and it's, uh...");
      gene.pointAt([2.5, 0.3, 4], { seconds: 1.3 });
      yield gene.say("it's across the road. Post and all.");
      yield carol.say('So you put it back.');
      yield gene.say('Well, yeah. I figured kids.');
      yield 0.3; passes(); yield gene.say("Dug it in deep. Next morning, it's out past the gate.");
      yield 0.5; yield gene.say('So Wednesday I sat up with it.');
      yield () => walt.position.x < 12; gene.lookAt(walt); yield () => walt.position.x < 2; gene.act('nod'); yield 0.45; gene.lookAt(carol);     // a neighbour; he goes on once it is quiet again
      yield () => walt.position.x < -3; yield 1.1; yield gene.say('In the truck. All night.');
      listens(); g.after(2.5, () => g.sound.play('dog_bark', { at: [22, 0.4, 30], gain: 0.6 }));
      yield carol.say('And you saw it move?');
      near(4.4);
      yield 0.3; yield gene.say("No, ma'am."); yield 0.3;
      closer(4.4, 5.1, 5);
      gene.lookAt([-0.2, 0.2, -5.3]); yield gene.say('I looked down to pour my coffee...');
      yield 0.5; gene.lookAt(carol); yield gene.say('and it was further off.');
      both(); g.ui.caption('Carol Dunn', 'Reporting');
      yield 0.3; yield carol.say('What does your wife say?');
      yield gene.say("[chuckle] She thinks it's me.");
      near(4);
      yield 0.2; yield carol.say("Where do you think it's going?");
      yield 0.4; gene.lookAt([12, 0.9, 6]); yield 1.6;
      box.position.copy(stands); box.rotateY(0.14); carol.lookAt(box); gene.lookAt(box);          // nobody says so, but it has come nearer since the first picture
      shot(5.2, far, wide, 0);
      yield gene.say('Town, looks like.');
      yield 0.4; carol.interview(null); yield 0.3;
      yield g.sound.speak('On Sugar Run Road, Carol Dunn, Channel Six News.', studio);
      yield 1.5;
      g.end({ title: 'POST AND ALL', lines: ['Channel 6, November 1991'] });
    });

    return {};
  },
});
