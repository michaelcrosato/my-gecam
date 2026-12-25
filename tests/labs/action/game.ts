import { game, THREE } from 'gecam';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Plate = { mesh: THREE.Mesh; down: boolean };

/**
 * A night exercise in an old workshop, to see weapons and effects at their best and at their hardest: torch and pistol in the
 * dark, glass, wood and tin, a shotgun through a window, rain outside, a burning barrel to put out, a hand grenade at the end.
 */
export default game({
  title: 'NIGHT EXERCISE', subtitle: 'Range 4, tape 2', seed: 4, camera: 'hi8', date: '1993-11-12 23:20', weather: 'rain', controls: 'shooter',
  help: ['Knock down the six tin plates.', 'Put out the fire in the yard.', 'Then clear the pit with the grenade.'],
  build(g) {
    const std = (color: number, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const box = (at: [number, number, number], size: [number, number, number], m: THREE.Material, surface: any, solid: any = 'mesh') => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(...size), m), { at, surface, solid });
    const wall = std(0x8b8372), wood = std(0x6d4f30, 0.8), dark = std(0x33302c), tin = std(0x9aa0a4, 0.35, 0.9), pane = new THREE.MeshStandardMaterial({ color: 0xe6efec, roughness: 0.03, transparent: true, opacity: 0.3 });
    pane.userData.glass = true;
    // Yard, and a workshop of 9 x 12 m with a door and two windows to the north.
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), std(0x4b4640, 0.95)), { surface: 'dirt' });
    box([0, 0.02, 0], [9, 0.04, 12], std(0x6a675f, 0.85), 'concrete'); box([0, 3.06, 0], [9.4, 0.12, 12.4], dark, 'metal');
    box([-4.5, 1.5, 0], [0.18, 3, 12], wall, 'concrete'); box([4.5, 1.5, 0], [0.18, 3, 12], wall, 'concrete'); box([0, 1.5, 6], [9, 3, 0.18], wall, 'concrete');
    box([-4, 1.5, -6], [1, 3, 0.18], wall, 'concrete'); box([-2.5, 0.45, -6], [2, 0.9, 0.18], wall, 'concrete'); box([-2.5, 2.65, -6], [2, 0.7, 0.18], wall, 'concrete'); box([-1, 1.5, -6], [1, 3, 0.18], wall, 'concrete'); box([0.1, 2.6, -6], [1.2, 0.8, 0.18], wall, 'concrete'); box([1.2, 1.5, -6], [1, 3, 0.18], wall, 'concrete'); box([2.9, 0.45, -6], [2.4, 0.9, 0.18], wall, 'concrete'); box([2.9, 2.65, -6], [2.4, 0.7, 0.18], wall, 'concrete'); box([4.3, 1.5, -6], [0.4, 3, 0.18], wall, 'concrete');
    box([-2.5, 1.6, -6], [2, 1.4, 0.008], pane, 'glass'); box([2.9, 1.6, -6], [2.4, 1.4, 0.008], pane, 'glass');
    // Benches with things on them, crates, a steel cupboard.
    for (const x of [-2.6, 2.6]) { box([x, 0.82, -4.2], [2.2, 0.06, 0.7], wood, 'wood'); for (const [a, b] of [[-1, -0.28], [1, -0.28], [-1, 0.28], [1, 0.28]]) box([x + a, 0.41, -4.2 + b], [0.07, 0.8, 0.07], wood, 'wood'); }
    box([-3.7, 0.45, 1.2], [0.9, 0.9, 0.9], wood, 'wood'); box([-3.6, 1.2, 1.15], [0.62, 0.6, 0.62], wood, 'wood'); box([3.95, 1, -1.4], [0.8, 2, 1.1], std(0x4d5a52, 0.5, 0.7), 'metal');
    g.props.add('radio', { at: [2.2, 0.85, -4.3], facing: 160 }); g.props.add('torch_old', { at: [3.1, 0.85, -4.1], facing: 120, lit: false }); g.props.add('camcorder', { at: [-3.2, 0.85, -4.25], facing: 200 }); g.props.add('bat', { at: [-3.4, 0.04, 2.4], facing: 70 });
    g.light.lamp({ kind: 'tube', lm: 1500, kelvin: 4100, size: 1.2, at: [2.6, 2.9, 3.6] }).flicker = 0.5;
    g.light.lamp({ kind: 'bulb', lm: 7000, kelvin: 2050, radius: 0.1, at: [9, 5.4, -13] });
    const plates: Plate[] = [[-3.3, 1.02, -4.25], [-2.5, 1.02, -4.15], [-1.9, 1.02, -4.3], [1.8, 1.02, -4.2], [2.6, 1.02, -4.3], [3.4, 1.02, -4.2]].map(([x, y, z]) => ({ mesh: box([x, y, z], [0.24, 0.32, 0.012], tin, 'metal'), down: false }));
    const fire = g.fx.stream('fire', [-3, 0, -11], { size: 1.2 });
    g.props.add('extinguisher', { at: [-0.75, 0, -6.5] });
    for (let i = 0; i < 6; i++) box([3 + (i % 3) * 0.9, 0.35 + (i > 2 ? 0.7 : 0), -21 - (i % 2) * 0.3], [0.8, 0.68, 0.7], wood, 'wood');
    g.player.walk({ at: [0, 4.4], facing: 0 }); g.cam.held('head'); g.cam.stamp('camcorder');
    g.player.torch.on = true;
    g.weapons.give('pistol'); g.weapons.give('shotgun', { spare: 14 }); g.weapons.give('pistol', { spare: 0 });
    g.ui.goal('Knock down the six plates'); g.ui.gauge('rounds', () => g.weapons.current?.rounds ?? 0);
    const s = { plates, fire, phase: 0, since: 0 };
    g.weapons.onHit((hit) => { const p = plates.find((q) => q.mesh === hit.object && !q.down); if (!p) return; p.down = true; g.world.remove(p.mesh); g.world.tumble(p.mesh, { mass: 0.6, surface: 'metal', bounce: 0.35, velocity: V(0.3, 1.6, -3.2), spin: V(-9, 2, 1) }); g.log('plate', plates.filter((q) => q.down).length); });
    return s;
  },
  update(g, s) {
    if (s.phase === 0 && s.plates.every((p) => p.down)) { s.phase = 1; s.since = g.time; g.weapons.give('extinguisher'); g.ui.goal('Put out the fire outside'); }
    if (s.phase === 1 && s.fire.rate <= 0) { s.phase = 2; s.since = g.time; g.weapons.give('grenade', { rounds: 1, spare: 1 }); g.weapons.give('smg'); g.ui.goal('Throw the grenade at the crates'); }
    if (s.phase === 3 && g.time - s.since > 7) g.end({ won: true, title: 'RANGE CLEAR', lines: [`${Math.round(g.time - 7)} seconds`] });
    if (g.time > 240) g.end({ won: false, title: 'TIME', lines: [`${s.plates.filter((p) => p.down).length} of 6 plates`] });
  },
  autopilot(g, s, pad) {
    const hold = g.weapons.current;
    if (s.phase === 0) {
      if (g.time < 1) return;
      const p = s.plates.find((q) => !q.down); if (!p) return; const near = pad.walkTo([p.mesh.position.x * 0.3, 1.2], { near: 0.5 });
      pad.set('aim', near); if (near && pad.lookAt(p.mesh, { speed: 90 }) && g.player.speed < 0.3 && g.time - s.since > 0.55 && hold) { s.since = g.time; pad.press(hold.rounds ? 'fire' : 'reload'); }
    } else if (s.phase === 1) {
      const there = pad.walkTo([-2.6, -8.2], { near: 0.7 }); if (there) { pad.lookAt([-3, 0.35, -11]); pad.set('fire', true); }
    } else if (s.phase === 2) {
      pad.set('fire', false); if (pad.walkTo([2.4, -8.6], { near: 0.8 }) && pad.lookAt([3.6, 2.2, -21]) && g.time - s.since > 2) { pad.press('grenade'); s.phase = 3; s.since = g.time; }
    } else pad.lookAt([3.8, 1, -21]);
  },
});
