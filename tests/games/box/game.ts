import { game, THREE } from 'gecam';
/** A closed box with one bulb: the exact answer is known, see tests/helpers/box.ts. */
export default game({
  title: 'BOX', camera: 'betacam', date: '1991-03-02 23:00', controls: 'walk', weather: 'overcast',
  build(g) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.color.setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace);
    const s = (w: number, h: number, d: number, x: number, y: number, z: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), { at: [x, y, z] });
    s(6, 0.2, 6, 0, -0.1, 0); s(6, 0.2, 6, 0, 2.6, 0); s(6, 2.5, 0.2, 0, 1.25, -2.6); s(6, 2.5, 0.2, 0, 1.25, 2.6); s(0.2, 2.5, 6, -2.6, 1.25, 0); s(0.2, 2.5, 6, 2.6, 1.25, 0);
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 800, kelvin: 6500, radius: 0.05 }), { at: [0.8, 1.6, -0.6], solid: false });
    g.cam.tripod([-1.8, 1.3, 2.0], [0.6, 1.2, -2]);
    return {};
  },
  autopilot() {},
});
