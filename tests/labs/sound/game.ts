import { game, THREE } from 'gecam';

/**
 * Everything the microphone can hear, one thing after the other. Listen with: ./gecam sound tests/labs/sound --from 0 --to 30
 *   0 the owner of the camera talks    6 a car goes by        14 the police radio         22 shots near and far
 *  30 a voice behind a shut wall, then through the open door  44 inside: whisper, shout, music from a radio  62 out into the rain, a creature
 *  78 the same street as a televised race with two commentators, then as a documentary with a narrator: all laid over the recording
 */
export default game({
  title: 'LAB SOUND', subtitle: 'What the microphone heard', camera: 'hi8', date: '1994-10-21 22:40', controls: 'walk', seed: 5,
  build(g) {
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, surface: any, color = 0x8a8378) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.9 })), { at: [x, y, z], surface });
    box(0, -0.25, 0, 260, 0.5, 260, 'grass', 0x3d4a2c); box(0, 0.01, 12, 220, 0.04, 6, 'asphalt', 0x2c2c2e); box(0, 0.02, 1, 2, 0.04, 15, 'gravel', 0x777064);
    // One room with an open door to the south, and a shut one behind it.
    const H = 2.6, wall = (x: number, z: number, w: number, d: number) => box(x, H / 2, z, w, H, d, 'concrete', 0xb9b0a0);
    box(0, 0.03, -13, 8, 0.06, 12, 'wood', 0x6b4a2b); box(0, H + 0.1, -13, 8.4, 0.2, 12.4, 'wood', 0x4d4238);
    for (const [x, z, w, d] of [[-4, -10, 0.15, 6], [4, -10, 0.15, 6], [-2.45, -7, 3.1, 0.15], [2.45, -7, 3.1, 0.15], [0, -13, 8, 0.15], [-4, -16, 0.15, 6], [4, -16, 0.15, 6], [0, -19, 8, 0.15]]) wall(x, z, w, d);
    g.light.lamp({ kind: 'bulb', lm: 900, kelvin: 2700, at: [0, 2.3, -10] }); g.light.lamp({ kind: 'bulb', lm: 7000, kelvin: 2050, at: [6, 6, 8] });
    const car = new THREE.Object3D(); car.position.set(-110, 0.6, 12); g.scene.add(car);
    const radio = box(-3.4, 1, -9.5, 0.4, 0.25, 0.2, 'tile', 0x222222);
    g.player.walk({ at: [0, 6], facing: 0 }); g.cam.held('hand'); g.cam.stamp('camcorder');
    g.sound.ambience('suburb_night');
    const neighbour = g.people.add('man_checked_shirt', { at: [1.2, 0, -10.5], facing: 180, name: 'Neighbour', voice: 'man_southern' });
    const motor = g.sound.engine('muscle8', car), s = { car, motor, neighbour, v: 0, goal: [0, 6] as [number, number] };
    const behind = { position: new THREE.Vector3(1, 1.6, -16) };
    g.run(function* () {
      yield 1; yield g.sound.speak('Is this thing on? Okay. Okay, uh, we are rolling.', { voice: 'man' });
      yield () => g.time > 6; s.v = 26; motor.rpm = 4300; motor.load = 0.9;
      yield () => g.time > 14; motor.stop(); yield g.sound.speak('All units, two eleven in progress, liquor store at Sixth and Alvarado.', { voice: 'woman_dispatcher', radio: true });
      yield () => g.time > 22; for (let i = 0; i < 3; i++) { g.sound.play('shot_pistol', { at: [18, 1.4, -34] }); yield 0.45; } yield 2.5; g.sound.play('shot_rifle', { at: [150, 1.4, -240] });
      yield () => g.time > 30; yield g.sound.speak('Who is there? I have got a gun!', { voice: 'old_man_slow', at: behind, loud: true });
      s.goal = [0, -9]; yield neighbour.say('Evening. You the fella with the camera?'); yield () => g.time > 44;
      yield neighbour.say('[whisper] Keep your voice down. He is right behind that wall.'); yield 1; yield neighbour.say('Get down! Get down on the floor!', { loud: true, mood: 'scared' });
      g.sound.music('music_night_drive', { from: radio }); yield 7; g.sound.music(null); s.goal = [0, 4]; g.sky.change('rain', 5);
      yield () => g.time > 66; g.sound.play('creature_scream', { at: [-26, 1, -30] }); g.player.fear = 0.9; yield 1.5; yield g.sound.speak('What the hell was that?', { voice: 'man', mood: 'scared' });
      yield () => g.time > 76; g.player.fear = 0; g.sky.change('clear', 2); g.sound.music('music_newsroom', { over: true }); yield 3; g.sound.music(null);
      const race = g.sound.engine('stock8', car), ken = { voice: 'announcer_race', over: true, name: 'Ken' }, buddy = { voice: 'man_southern', over: true, name: 'Buddy' }; car.position.x = -110; s.v = 34; race.rpm = 7400; race.load = 1;
      yield g.sound.speak('And here they come, out of turn four!', { ...ken, loud: true }); g.sound.speak('Look at that blue car. He set that up a whole lap ago, Ken.', buddy); g.sound.speak('Two laps to go.', ken); yield 2.6;
      yield g.sound.speak('Trouble! Big trouble in turn one!', { ...ken, loud: true, interrupt: true }); yield g.sound.speak('Oh my. Oh my goodness.', buddy); race.stop();
      g.sound.music('music_nature_film', { over: true }); yield 2.5; yield g.sound.speak('In the evening, the valley belongs to the crickets again.', { voice: 'narrator', over: true }); yield 2.5; g.sound.music(null); yield 1.5; g.end({ won: true, title: 'END OF TAPE' });
    });
    return s;
  },
  update(g, s, dt) { s.car.position.x += s.v * dt; void g; },
  autopilot(g, s, pad) { pad.walkTo(s.goal, { near: 0.7 }); if (g.time > 40 && g.time < 60) pad.lookAt(s.neighbour); },
});
