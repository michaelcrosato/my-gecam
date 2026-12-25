// A game with two mistakes in it: one that only the title screen's demo makes, one that only a player meets.
import { game, THREE } from 'gecam';

export default game({
  title: 'TROUBLE', camera: 'vhs', date: '1994-06-18 16:20', controls: 'walk',
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 60), new THREE.MeshStandardMaterial({ color: '#6a6a60' })), { at: [0, -0.1, 0], surface: 'asphalt' });
    g.player.walk({ at: [0, 5], facing: 0 }); g.cam.held('hand');
    return { places: [[0, 0]] as [number, number][], log: null as null | { n: number } };
  },
  update(g, s) { if (!g.auto && g.time > 1.5) s.log!.n++; },
  autopilot(g, s, pad) { pad.walkTo(s.places[Math.floor(g.time / 1.5)]); },
});
