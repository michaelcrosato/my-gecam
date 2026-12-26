import { game, THREE } from 'gecam';

/** For tests/faces.test.ts, and for looking at: people before the lens whose faces the tape hides. --set as=soft,do=stand,night=yes,who=ranger */
export default game({
  title: 'FACES', camera: 'vhs', date: '1994-06-18 16:30', weather: 'clear', controls: 'walk', assets: ['man_checked_shirt', 'woman_pink_blazer', 'police_patrol', 'woman_long_hair', 'creature_tall', 'ranger', 'woman_long_cardigan', 'man_plain'],
  build(g) {
    const what = g.args.do ?? 'stand', grey = new THREE.MeshStandardMaterial({ color: '#7d7a70', roughness: 1 }), box = (w: number, h: number, d: number, at: [number, number, number]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), grey); g.world.add(m, { at }); return m; };
    box(60, 0.4, 60, [0, -0.2, 0]); box(16, 5, 0.3, [0, 2.5, -8]); if (g.args.camera) g.cam.use(g.args.camera as any); if (g.args.night) { g.sky.time = '1994-06-18 23:30'; g.cam.lamp = true; } if (g.args.as) g.cam.faces = g.args.as as any;
    const who = g.args.who ?? 'man_checked_shirt', add = (id: string, x: number, z: number, facing = 180, more = {}) => { const p = g.people.add(id, { at: [x, z], facing, seed: 'here', ...more }); if (facing === 180) p.lookAt([0, 1.5, 6]); return p; }, all = [];
    if (what === 'stand') all.push(add(who, 0, -1));
    if (what === 'row') { all.push(add('man_checked_shirt', -1.5, -2.2), add('woman_pink_blazer', -0.5, -2.6), add('police_patrol', 0.5, -2.2), add('woman_long_hair', 1.5, -2.6)); }
    if (what === 'far') for (let i = 0; i < 7; i++) all.push(add(['man_checked_shirt', 'woman_pink_blazer', 'police_patrol', 'woman_long_hair'][i % 4], -2.4 + i * 0.75, 0.2 - i * 1.15));
    if (what === 'turn') { const p = add(who, 0, -0.6); all.push(p); p.lookAt(null); g.run(function* () { for (;;) { yield 0.6; p.face(p.heading + 45); yield 0.6; } }); }
    if (what === 'walk') { const p = add(who, -3, -2, 90); p.goTo([4, -2]); all.push(p); }
    if (what === 'behind') { all.push(add(who, 0, -1)); box(2, 2.4, 0.1, [0, 1.2, 0]); }
    if (what === 'half') { all.push(add(who, 0, -1)); box(1, 2.4, 0.1, [0.52, 1.2, 0]); }
    if (what === 'signed') all.push(add('man_checked_shirt', -0.5, -1), add('police_patrol', 0.5, -1, 180, { signed: true }));
    if (what === 'mirror') { all.push(add(who, 0, -4, 0)); const m = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.05), new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.02, metalness: 1 })); m.rotation.y = 0.32; g.world.add(m, { at: [-0.6, 1.5, -5.6] }); all[0].lookAt([0, 1.5, -9]); }
    if (what === 'creature') all.push(add('creature_tall', 0, -1.4));
    if (what === 'crowd') g.people.crowd({ area: { from: [-3.5, -6.5], to: [3.5, 0] }, count: 24, doing: 'stand', ids: ['man_checked_shirt', 'woman_pink_blazer', 'police_patrol'] });
    g.cam.tripod([0, 1.5, +(g.args.z ?? 1.4)], [0, 1.45, -3]); return { all };
  },
  autopilot() {},
});
