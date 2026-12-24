import { game, THREE } from 'gecam';

/** Photographed flats on plain boxes, by night: how far do they carry a street? */
export default game({
  title: 'BACK STREET', camera: 'vhs', date: '1992-08-14 23:20', weather: 'rain', where: [35.7, 139.7], controls: 'walk',
  build(g) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.9 }));
    g.world.add(road, { surface: 'asphalt' });
    const rows: [string, number, number][] = [['facade_tokyo_shops', 12, 6], ['facade_tokyo_narrow', 14, 14], ['facade_tokyo_office', 18, 18], ['facade_convenience', 12, 4.5], ['facade_tokyo_flats', 18, 18], ['facade_tokyo_shops', 12, 6], ['facade_tokyo_tower', 40, 40]];
    for (const side of [-1, 1]) {
      let z = 10;
      for (const [id, w] of side < 0 ? rows : [...rows].reverse()) { g.props.picture(id, { at: [side * 4.6, z - w / 2], facing: side < 0 ? 90 : 270 }); z -= w + 0.4; }
    }
    g.props.picture('sign_neon_jp', { at: [-3.9, 4.6, -9], facing: 0, width: 0.9, part: [0.02, 0, 0.17, 1] });
    g.props.picture('sign_neon_jp', { at: [3.8, 5, -17], facing: 0, width: 0.9, part: [0.67, 0, 0.83, 1] });
    g.props.picture('sign_neon_jp', { at: [-3.8, 5.4, -26], facing: 0, width: 0.9, part: [0.34, 0, 0.5, 1] });
    g.props.picture('flat_vending', { at: [4.4, -1.4], facing: 270 });
    for (let i = 0; i < 6; i++) g.light.lamp({ kind: 'bulb', lm: 4200, kelvin: i % 2 ? 4200 : 3000, radius: 0.12, at: [i % 2 ? 3.6 : -3.6, 5.4, -4 - i * 17] });
    g.sky.glow = 0.12;
    const walker = new THREE.Object3D(); walker.position.set(0.8, 1.6, 6); g.scene.add(walker);
    g.cam.mount(walker, [0, 0, 0], { look: [-4, 4], stiff: 0.2 });
    return { walker };
  },
  update(g, s) { s.walker.position.z -= 1.4 / 60; },
  autopilot() {},
});
