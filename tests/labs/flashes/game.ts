import { game, THREE } from 'gecam';

/** Everything in the engine that flashes, one at a time (`--set what=gun`): lightning, a gun in one's hands and in another's, a shell, a dying tube, a police car, and a lamp that the game itself switches on and off. */
export default game({
  title: 'FLASHES', camera: 'hi8', date: '1994-10-21 23:30', weather: 'clear', controls: 'shooter',
  build(g) {
    const std = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness }), what = g.args.what ?? 'gun', inside = ['tube', 'own'].includes(what);
    const box = (at: [number, number, number], size: [number, number, number], m: THREE.Material, surface: 'concrete' | 'asphalt' = 'concrete') => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(...size), m), { at, surface });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), std(0x55524c)), { surface: 'asphalt' });
    const wall = std(0xa09684); box([-3.2, 1.7, -4], [0.2, 3.4, 16], wall); box([3.2, 1.7, -4], [0.2, 3.4, 16], wall); box([0, 1.7, -9], [6.4, 3.4, 0.2], std(0x8f9a94)); if (inside || what === 'gun') box([0, 3.5, -4], [6.6, 0.2, 16], wall);
    box([1.6, 0.5, -6], [1, 1, 1], std(0x7c5a36)); box([-2, 0.9, -7], [0.8, 1.8, 0.8], std(0x3e4a55));
    g.light.lamp({ kind: 'bulb', lm: 260, kelvin: 2600, radius: 0.06, at: [-2.4, 2.6, -1] }); // just enough to see by
    if (what === 'storm') g.sky.weather = 'storm';
    const tube = what === 'tube' ? g.light.lamp({ kind: 'tube', lm: 3000, kelvin: 4100, size: 1.2, at: [0, 3.3, -4] }) : null; if (tube) tube.flicker = 0.9;
    const own = what === 'own' ? g.light.lamp({ kind: 'bulb', lm: 4000, color: '#ff2010', radius: 0.08, at: [0, 3, -5] }) : null;
    g.player.walk({ at: [0, 1.5], facing: 0 }); g.cam.held('head');
    if (what === 'gun') g.weapons.give('smg', { spare: 900 });
    if (what === 'police') { const c = g.vehicles.add('police_us', { at: [0.4, -4.4], facing: 200 }); c.beacon = true; }
    return { own, what, steps: 0 };
  },
  update(g, s) {
    const n = s.steps++, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    if (s.own) s.own.on = Math.floor(g.time * 12) % 2 === 0;
    if (s.what === 'storm' && n % 60 === 30) (g.sky as any).strike = 0;
    if (s.what === 'blast' && n % 90 === 30) g.fx.burst('explosion', V((Math.floor(n / 90) % 3) - 1, 0.3, -7.5));
    if (s.what === 'other' && n % 6 === 0) g.fx.burst('muzzle', V(0.4, 1.4, -5.5), { direction: V(-0.2, 0, 1) });
    if (s.what === 'tape' && n % 50 === 0) g.cam.glitch(1, 0.5);
  },
  autopilot(_g, s, pad) { if (s.what === 'gun') { pad.set('fire', true); } },
});
