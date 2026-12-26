import { game, THREE } from 'gecam';
/** A cassette with pictures in its model, and wallpaper: for a test that damages one of them. */
export default game({
  title: 'PICTURES', camera: 'vhs', date: '1991-03-02 21:00', controls: 'walk',
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 12), new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.7 })), { at: [0, -0.1, 0] });
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 0.2), g.props.material('wallpaper_stripes')), { at: [0, 1.3, -3] });
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 1400, kelvin: 2700, radius: 0.05 }), { at: [0.5, 2.3, -1], solid: false });
    g.props.add('vhs_tape', { at: [0, -1.5] }); g.cam.tripod([0, 0.9, 0.4], [0, 0.2, -1.5]);
    return {};
  },
  autopilot() {},
});
