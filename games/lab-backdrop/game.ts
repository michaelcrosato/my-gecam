import { game, THREE } from 'gecam';
/** A photographed panorama as far view and as the light on things that are really there. */
export default game({
  title: 'BACKDROP', camera: 'vhs', date: '1991-07-04 13:00', controls: 'walk', assets: ['garden_test', 'street_test', 'man_test'],
  build(g) {
    g.sky.backdrop('garden_test');
    const man = g.props.add('man_test', { at: [0, -3], facing: 170 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a5a2a, roughness: 1 })); g.world.add(ground, { surface: 'grass' });
    g.cam.tripod([0.6, 1.5, 1.2], [0, 1.2, -3]);
    g.after(4, () => { ground.visible = false; g.sky.backdrop('street_test', { heading: 40 }); g.cam.cut(() => g.cam.tripod([-0.5, 1.5, 1.2], [0, 1.2, -3])); });
    return { man };
  },
  autopilot() {},
});
