import { game, THREE } from 'gecam';

/**
 * Snow under a grey sky, as bright at every edge of the picture as in its middle: a bar would stand out. People go their ways round the player, who turns about. When he has found whom
 * is a rule of this game, and rules must not know what shape the window has. tests/window.test.ts asks.
 */
export default game({
  title: 'WINDOW TEST', camera: 'hi8', date: '1994-01-20 12:05', weather: 'overcast', controls: 'walk', assets: ['man_checked_shirt', 'woman_cardigan', 'woman_red_blazer', 'sedan_us'],
  build(g) {
    // In pieces: what a processor draws in place of a card is exact to a quarter of a pixel, but triangles that reach from right under the lens to the horizon lie one and a half too low in some pictures,
    // and light that starts below the ground finds none. See docs/BUILDING.md.
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(300, 1, 300, 8, 1, 8), new THREE.MeshStandardMaterial({ color: '#dfe3e6', roughness: 1 })), { at: [0, -0.5, 0], surface: 'concrete' });
    g.player.walk({ at: [0, 0], facing: 0 }); g.sound.ambience('highway', { gain: 0.3 }); g.cam.held('hand'); if (!g.args['marks']) g.cam.stamp('camcorder'); if (g.args['camera']) g.cam.use(g.args['camera'] as 'film16color');
    const folk = ['man_checked_shirt', 'woman_cardigan', 'woman_red_blazer'].map((id, i) => { const a = 0.9 + i * 1.7, p = g.people.add(id, { at: [Math.sin(a) * 9, -Math.cos(a) * 9], name: ['Ray', 'Ruth', 'Gail'][i] }); g.run(function* () { while (true) { yield g.rng.range(0.5, 2); yield p.goTo([Math.sin(a + 0.5) * 8, -Math.cos(a + 0.5) * 8]); yield p.goTo([Math.sin(a) * 9, -Math.cos(a) * 9]); } }); return p; });
    g.vehicles.add('sedan_us', { at: [-14, -22], facing: 90 }); if (!g.args['marks']) { g.ui.gauge('found', () => `${s.found.size}/3`, { label: 'FOUND' }); g.ui.goal('Find Ray, Ruth and Gail'); }
    // Black balls to aim at, for a camera that stands still; then nothing dark is written into the picture.
    const marks = g.args['marks'] ? [[-3.6, 3.4, -5], [3.7, 0.4, -5], [-1.2, 4.6, -5], [1.1, 0.2, -4], [0.2, 1.7, -6]].map(([x, y, z]) => g.world.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), new THREE.MeshStandardMaterial({ color: '#000000', roughness: 1 })), { at: [x, y, z], solid: false })) : []; if (marks.length) g.cam.tripod([0, 1.7, 0], [0, 1.7, -6]);
    const s = { found: new Set<string>(), folk, marks }; return s;
  },
  update(g, s) {
    for (const p of s.folk) if (!s.found.has(p.name) && g.cam.inFrame(p.position.clone().setY(1.4), { seen: true })) { s.found.add(p.name); g.log('found', p.name); g.rng.next(); } // whoever draws lots by it goes another way from here on
  },
  autopilot(g, _, pad) { pad.vector('move', 0, g.time % 6 < 3 ? 0.6 : 0); pad.look('look', -0.01, 0); },
});
