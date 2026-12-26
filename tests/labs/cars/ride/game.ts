import { game, THREE } from 'gecam';

/** A car on an endless plain at night, when shutters are slow, and a second camera on its driver: tests/vehicles-inset.test.ts. --set kmh=250, --set off=yes: it is not up yet */
export default game({
  title: 'RIDE', camera: 'betacam', date: '1991-06-18 23:20', controls: 'drive',
  build(g) {
    const kmh = +(g.args.kmh ?? 0), ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#77756e', roughness: 0.95 })); g.world.add(ground, { surface: 'asphalt' });
    const car = g.vehicles.add('sedan_jp', { at: [0, 0], facing: 0, kmh, tune: { power: 4 } }); g.player.drive(car); g.cam.mount(car, 'bumper'); const second = g.cam.inset({ corner: 'tr', size: 0.6 }); second.mount(car, 'face'); second.on = !g.args.off;
    if (g.args.far) g.vehicles.add('gt_jp', { at: [0, 3000], parked: true });      // for tests/newcomers.test.ts: another kind of car, out of sight; and 'taxi_us', which comes only later
    car.driver = { step(c) { c.controls = { steer: 0, throttle: Math.max(0, Math.min(1, (kmh / 3.6 - c.speed) * 0.5)), brake: kmh ? 0 : 1 }; } }; return { car };
  },
  update() {}, autopilot() {},
});
