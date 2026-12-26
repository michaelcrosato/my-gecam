import { game, THREE } from 'gecam';
/** A world that is made in parts of a twentieth of a second each, as a big one is. All that stands in it carries the number of its run. */
let runs = 0;
export default game({
  title: 'PARTS', camera: 'vhs', date: '1991-03-02 21:00', controls: 'walk', seed: 'each run',
  *build(g) {
    const n = ++runs, m = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.7 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.name = `run ${n}`; g.world.add(b, { surface: 'wood' }); };
    box(40, 0.2, 40, 0, -0.1, 0); yield;
    for (let i = 0; i < 16; i++) { const t = performance.now(); while (performance.now() - t < 50); box(1, 1, 1, i - 8, 0.5, -6); yield; }
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 1400, kelvin: 2700, radius: 0.05 }), { at: [0.5, 2.3, -4], solid: false });
    g.player.walk({ at: [0, 2], facing: 0 }); g.cam.held('hand');
    return {};
  },
  autopilot(_g, _s, pad) { pad.walkTo([5, 2]); },
});
