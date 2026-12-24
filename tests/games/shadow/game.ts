import { game, THREE } from 'gecam';
/** Light must be stopped by a finely divided model, not only by plain boxes, and must bounce into the shade. */
export default game({
  title: 'SHADOW', camera: 'betacam', date: '1991-03-02 23:00', controls: 'walk', weather: 'overcast',
  build(g) {
    const grey = new THREE.MeshStandardMaterial({ color: '#b8b4aa', roughness: 0.95 });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), grey));
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), grey); wall.position.set(0, 3, -4); g.world.add(wall);
    const ball = new THREE.Mesh(new THREE.TorusKnotGeometry(0.55, 0.28, 160, 24), grey); ball.position.set(-1.5, 1.4, -1.5); g.world.add(ball, { solid: false });
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 3000, kelvin: 3200, radius: 0.04 }), { at: [-1.5, 3.4, -0.4], solid: false });
    g.cam.tripod([0, 2.2, 5.5], [0, 1, -2]);
    return { shade: [-1.5, 0.02, -1.9], open: [1.4, 0.02, -1.5] };
  },
  autopilot() {},
});
