import { game, THREE } from 'gecam';
/** A closed box with one bulb: the exact answer is known, see tests/helpers/box.ts. With `day: 'lamp'` it has a window in one wall instead, and grey daylight outside; any other `day` leaves the hole without one. */
export default game({
  title: 'BOX', camera: 'betacam', date: '1991-03-02 23:00', controls: 'walk', weather: 'overcast',
  build(g) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.color.setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace);
    const s = (w: number, h: number, d: number, x: number, y: number, z: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), { at: [x, y, z] });
    s(6, 0.2, 6, 0, -0.1, 0); s(6, 0.2, 6, 0, 2.6, 0); s(6, 2.5, 0.2, 0, 1.25, -2.6); s(6, 2.5, 0.2, 0, 1.25, 2.6); s(0.2, 2.5, 6, 2.6, 1.25, 0); const { day } = g.args;
    if (!day) { s(0.2, 2.5, 6, -2.6, 1.25, 0); g.world.add(g.light.lamp({ kind: 'bulb', lm: 800, kelvin: 6500, radius: 0.05 }), { at: [0.8, 1.6, -0.6], solid: false }); }
    else {
      g.sky.time = '1991-06-15 12:00'; s(0.2, 0.7, 6, -2.6, 0.35, 0); s(0.2, 0.4, 6, -2.6, 2.3, 0); s(0.2, 1.4, 2.2, -2.6, 1.4, -1.9); s(0.2, 1.4, 2.2, -2.6, 1.4, 1.9);
      if (day === 'lamp') { const w = g.light.lamp({ kind: 'window', size: [1.6, 1.4], at: [-2.5, 1.4, 0], look: [0, 1.4, 0] }); w.level = 1; }
    }
    g.cam.tripod([-1.8, 1.3, 2.0], [0.6, 1.2, -2]);
    return {};
  },
  autopilot() {},
});
