import { game, THREE } from 'gecam';

const LAMP: [number, number] = [6, -6];

/** The smallest game with everything 52in1 has a place for: what it is, how one stands, challenges of all three sorts, scenes for the title. */
export default game({
  title: 'TOGETHER', subtitle: 'A yard with a lamp in its corner', camera: 'vhs', date: '1991-03-02 21:00', controls: 'walk', seed: 'each run', together: 'split-screen versus 2',
  help: ['Walk to the lamp in the corner of the yard.'],
  hub: { about: 'A yard at night, crates in the way, and a lamp in the corner of it. Whoever is there first has won.', goal: 'Reach the lamp before the others', minutes: 1, color: '#7a5a1a' },
  clips: { 'the yard': { seconds: 4 }, 'the lamp': { seconds: 3, from: { at: [4, -4] } } },

  build(g) {
    const wall = new THREE.MeshStandardMaterial({ color: '#b9a98a', roughness: 0.9 }), floor = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.7 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return g.world.add(b, { surface: 'concrete' }); };
    box(18, 0.2, 18, 0, -0.1, -2, floor); for (const [w, d, x, z] of [[18, 0.2, 0, -11], [18, 0.2, 0, 7], [0.2, 18, -9, -2], [0.2, 18, 9, -2]] as const) box(w, 2.4, d, x, 1.2, z);
    for (let i = 0; i < 3; i++) box(0.8, 0.8, 0.8, g.rng.range(-6, 6), 0.4, g.rng.range(-9, -7));
    g.world.add(g.light.lamp({ kind: 'bulb', lm: 2600, kelvin: 2700, radius: 0.05 }), { at: [LAMP[0], 2.2, LAMP[1]], solid: false });
    const at = ((g.from as { at: [number, number] } | null)?.at ?? [0, 2]) as [number, number]; g.player.walk({ at, facing: 0, ...(g.players.length > 1 ? { as: ['man_grey_jacket', 'man_denim_jacket'] } : {}) }); g.cam.held('hand');
    const left = () => Math.hypot(g.player.position.x - LAMP[0], g.player.position.z - LAMP[1]); return { left, from: left() };
  },

  challenges: {
    lamp: { kind: 'short', verb: 'reach', goal: 'Reach the lamp', label: 'metres', target: 9, watch: (_g, s) => Math.floor(s.from - s.left()) },
    dark: { kind: 'moment', seconds: 5, verb: 'hide', goal: 'Stay out of the lamp\'s light', lasts: true, set(g) { g.player.warp([4, -4], 135); }, watch: (g, s) => ({ score: 0, lost: g.time > 2.5 && s.left() < 5 }), autopilot(_g, _s, pad) { pad.walkTo([-4, 3], { run: true }); } },
  },

  update(g, s) {
    g.standing(Math.max(0, s.from - s.left()), 'metres');
    if (s.left() < 0.9) g.end({ won: true, title: 'THERE' }); else if (g.time > 90) g.end({ won: false, title: 'TOO SLOW' });
  },
  autopilot(_g, _s, pad) { pad.walkTo(LAMP); },
});
