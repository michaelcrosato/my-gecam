import { game, THREE } from 'gecam';

/** The smallest complete game: a lit room, a crate to knock over, a switch to press, a door to leave by. */
export default game({
  title: 'SMOKE TEST', camera: 'vhs', date: '1991-03-02 21:00', controls: 'walk',
  build(g) {
    const wall = new THREE.MeshStandardMaterial({ color: '#b9a98a', roughness: 0.9 }), floor = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.7 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return g.world.add(b, { surface: m === floor ? 'wood' : 'concrete' }); };
    box(8, 0.2, 14, 0, -0.1, -3, floor); box(8, 0.2, 14, 0, 2.7, -3); box(0.2, 2.8, 14, -4, 1.3, -3); box(0.2, 2.8, 14, 4, 1.3, -3); box(8, 2.8, 0.2, 0, 1.3, 4); box(3.4, 2.8, 0.2, -2.3, 1.3, -10); box(3.4, 2.8, 0.2, 2.3, 1.3, -10);
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 1400, kelvin: 2700, radius: 0.05 }), { at: [0.5, 2.3, -4], solid: false });
    const crate = box(0.5, 0.5, 0.5, 1.2, 1.4, -5); g.world.tumble(crate, { mass: 8 });
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.05), new THREE.MeshStandardMaterial({ color: '#c22' })); g.world.add(knob, { at: [-1.6, 1.25, -9.86], solid: false });
    const s = { pressed: false, crate, knob };
    g.player.walk({ at: [0, 2], facing: 0 });
    g.cam.held('hand');
    g.player.usable(knob, { label: 'Press', use: () => { s.pressed = true; g.log('pressed'); } });
    return s;
  },
  update(g, s) {
    if (s.pressed && g.player.position.z < -9.4 && Math.abs(g.player.position.x) < 0.6) g.end({ won: true, title: 'OUT' });
    if (g.time > 60) g.end({ won: false, title: 'TOO SLOW' });
  },
  autopilot(g, s, pad) {
    if (s.pressed) return void pad.walkTo([0, -10]);
    if (pad.walkTo([-1.6, -8.9], { near: 0.5 }) && pad.lookAt(s.knob)) pad.press('interact');
  },
});
