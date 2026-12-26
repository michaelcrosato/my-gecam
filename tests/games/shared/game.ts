import { game, THREE } from 'gecam';

/**
 * The smallest game that needs everything one world for several players has to carry: somebody who walks about, a lamp that goes out, a crate that is moved, a lever, a car to drive, a count they share.
 * Eight pulls of the lever and they are out; nobody gets there by walking about.
 */
export default game({
  title: 'THE YARD', subtitle: 'Four friends and a lever', camera: 'vhs', date: '1991-03-02 21:00', controls: ['walk', 'drive'], seed: 'each run', together: 'split-screen co-op 2-4',
  help: ['Pull the lever eight times. {interact} pulls it.'],
  hub: { about: 'A yard at night with a lever in it that several friends pull together until the gate opens.', goal: 'Pull the lever eight times', minutes: 2, color: '#7a5a1a' },

  build(g) {
    const wall = new THREE.MeshStandardMaterial({ color: '#b9a98a', roughness: 0.9 }), floor = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.7 }), wood = new THREE.MeshStandardMaterial({ color: '#8a6a40', roughness: 0.8 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return g.world.add(b, { surface: 'concrete', moves: m === wood }); };
    box(60, 0.2, 60, 0, -0.1, 0, floor); for (const [w, d, x, z] of [[60, 0.2, 0, -30], [60, 0.2, 0, 30], [0.2, 60, -30, 0], [0.2, 60, 30, 0]] as const) box(w, 2.4, d, x, 1.2, z);
    const crate = box(0.9, 0.9, 0.9, -4, 0.45, -5, wood), lamps = [[-6, -9], [6, -9], [0, 8]].map(([x, z]) => g.world.add(g.light.lamp({ kind: 'bulb', lm: 2600, kelvin: 2700, radius: 0.05 }), { at: [x!, 2.6, z!], solid: false }));
    g.player.walk({ at: [0, 4], facing: 0, as: ['man_grey_jacket', 'man_denim_jacket'] }); g.cam.held('hand');
    const guard = g.people.add('man_checked_shirt', { at: [-6, -8], facing: 90, name: 'Ed' }), car = g.vehicles.add('sedan_us', { at: [9, -6], facing: 0, parked: true }); g.player.boards(car);
    const s = { crate, lamps, guard, car, pulls: 0, by: '' };
    g.player.usable([0, 1.2, -6], { label: 'Pull the lever', reach: 2.4, use(who) { s.pulls++; s.by = who.name; lamps[s.pulls % 3]!.on = !lamps[s.pulls % 3]!.on; g.sound.play('switch_light', { at: [0, 1.2, -6] }); who.ui.tell('It moves'); g.log('pull', s.pulls); if (s.pulls === 8) g.end({ won: true, title: 'OUT' }); } });
    g.run(function* () { for (;;) { yield guard.goTo([6, -8]); yield guard.say('All quiet.'); yield guard.goTo([-6, -8]); yield 1; } });
    g.ui.goal('Pull the lever eight times'); g.ui.gauge('pulls', () => `${s.pulls} of 8`, { label: 'LEVER' });
    return s;
  },

  update(g, s) { s.crate.position.x = -4 + Math.sin(g.time) * 1.5; g.standing(s.pulls, 'pulls'); if (g.time > 110) g.end({ won: false, title: 'THE GATE STAYS SHUT' }); },
  autopilot(g, s, pad) { if (pad.walkTo([Math.sin(g.player.n) * 0.8, -4.6], { near: 0.6 }) && pad.lookAt([0, 1.2, -6]) && g.time % 2 < 0.1) pad.press('interact'); },
});
