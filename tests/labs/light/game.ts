import { game, THREE } from 'gecam';

/** The smallest world that shows light, camera and weather working together. */
export default game({
  title: 'LIGHT TEST',
  camera: 'hi8',
  date: '1994-10-21 22:40',
  weather: 'rain',
  controls: 'walk',
  build(g) {
    const std = (color: number, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), std(0x4a4a48, 0.85)), { surface: 'asphalt' });
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return g.world.add(b); };
    box(0, 2.5, -9, 16, 5, 0.4, std(0x8a5a44)); box(-6, 1.1, -5.5, 2, 2.2, 3, std(0x3a4a5a, 0.3, 0.6)); box(4.6, 0.5, -5, 1, 1, 1, std(0x7a6a4a));
    g.light.lamp({ kind: 'bulb', lm: 6500, kelvin: 2050, radius: 0.1, at: [3, 4.4, -7.6] });
    g.light.lamp({ kind: 'tube', lm: 2600, kelvin: 4300, at: [-3, 2.9, -8.6] });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.4, 40, 24), std(0xb02020, 0.12)); ball.position.y = 0.4; g.scene.add(ball);
    g.cam.tripod([0.5, 1.6, 2], [0, 1.2, -6]);
    g.cam.lamp = true;
    return { ball };
  },
  update(g, s) { s.ball.position.set(Math.sin(g.time * 0.8) * 2.5, 0.4, -4 + Math.cos(g.time * 0.8) * 1.5); },
  autopilot() {},
});
