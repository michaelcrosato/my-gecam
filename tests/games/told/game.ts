import { game, THREE } from 'gecam';

/** A yard, somebody who says something that nobody has recorded, and a dog too far away to be heard: what the command line has to tell about it (tests/tools-told.test.ts). */
export default game({
  title: 'TOLD', camera: 'hi8', faces: 'shown', date: '1994-06-21 12:10', weather: 'overcast', controls: 'walk',
  words: { brief: 'A test: a woman asks whether anybody has heard the dog.', names: ['Nell'] },
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(400, 0.2, 400), new THREE.MeshStandardMaterial({ color: '#6a7a4a', roughness: 0.95 })), { at: [0, -0.1, 0], surface: 'grass' });
    g.player.walk({ at: [0, 2], facing: 0 }); const nell = g.people.add('woman_long_hair', { at: [0, -0.4], facing: 180, name: 'Nell' });
    g.after(0.2, () => { nell.say('Did you hear that dog, behind the barn over there? It has been barking all night long.'); });
    g.after(1, () => { g.sound.play('dog_bark', { at: [0, -170], gain: 0.05 }); });
    return {};
  },
  autopilot() {},
});
