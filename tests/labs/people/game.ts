import { game, type Game, THREE } from 'gecam';

/**
 * Everything the people part can do. By itself it is a show reel: every eight seconds another scene, from a face at arm's length
 * to a crowd of a hundred. Played, one walks among them with a body of one's own. From the command line: --set only=fight, --set reel=no
 */
const ask = (g: Game, name: string) => g.args[name] ?? new URLSearchParams(globalThis.location?.search ?? '').get(name), LENGTH = 8, v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Scene = (g: Game, x: number, film: boolean) => { cast: { remove(): void }[]; seconds?: number };
/** A box whose texture coordinates are metres, as library materials want them. */
const block = (g: Game, material: string, [w, h, d]: [number, number, number], metres = 2) => { const q = new THREE.BoxGeometry(w, h, d), uv = q.attributes.uv, S = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * S[i >> 2][0], uv.getY(i) * S[i >> 2][1]); return new THREE.Mesh(q, g.props.material(material, { metres })); };
const box = (g: Game, material: string, size: [number, number, number], at: [number, number, number], metres = 2) => g.world.add(block(g, material, size, metres), { at });
const add = (g: Game, id: string, x: number, z: number, facing: number, o: object = {}) => g.people.add(id, { at: [x, z], facing, ...o });

const SCENES: Record<string, Scene> = {
  // Arm's length, low sun: skin, hair, eyes, lips, hands.
  talk(g, x, film) {
    const a = add(g, 'man_heavy_coat', x - 0.45, -2, 100, { name: 'Walt' }), b = add(g, 'woman_long_hair', x + 0.45, -2.1, 250, { name: 'Dana' });
    if (film) g.cam.tripod([x + 0.1, 1.6, -0.35], [x, 1.55, -2]);
    g.run(function* () { yield 0.4; yield a.say('Nobody told us anything. We heard the bang and then the lights went out.'); yield b.say('I thought it was the boiler again. It was not the boiler.'); b.act('shrug'); });
    a.lookAt(b); b.lookAt(a); return { cast: [a, b] };
  },
  // Many at once, a few of them real enough to stand next to.
  street(g, x, film) {
    const crowd = g.people.crowd({ area: { from: [x - 17, -27], to: [x + 17, -5] }, count: 110, doing: 'walk' }), cast = [add(g, 'man_track_jacket', x - 2.4, -4.5, 180, { doing: 'smoke' }), add(g, 'woman_blue_blouse', x - 1.5, -4.2, 230), add(g, 'grandfather', x + 6, -5.5, 270), add(g, 'boy_blue_sweater', x + 6.6, -5.1, 270)];
    cast[2].goTo([x - 9, -5]); cast[3].follow(cast[2], { distance: 1 }); g.after(3, () => { cast[1].act('wave'); }); if (film) g.cam.tripod([x, 1.7, 0.5], [x, 1.1, -8]);
    return { cast: [...cast, { remove: () => crowd.removeFromParent() }] };
  },
  // Feet on treads and on a ramp.
  stairs(g, x, film) {
    const cast = [add(g, 'woman_navy_suit', x - 0.5, -1.5, 0), add(g, 'man_bald_tie', x + 0.45, -8, 180), add(g, 'man_hoodie', x + 3, -1, 0), add(g, 'guard_old', x - 2.4, -3, 90, { doing: 'guard' })];
    cast[0].goTo([x - 0.5, 1.02, -7.4]); cast[1].goTo([x + 0.45, 0, 0]); cast[2].goTo([x + 3, 1.02, -8], { run: true }); if (film) g.cam.tripod([x - 3.6, 1.1, 0.6], [x + 0.2, 0.9, -4]); return { cast };
  },
  // What people do when nothing happens.
  idle(g, x, film) {
    const cast = [add(g, 'man_checked_shirt', x - 1.9, -4, 180, { doing: 'phone' }), add(g, 'mechanic', x - 0.7, -3.4, 150, { doing: 'fix' }), add(g, 'woman_cardigan', x + 1.7, -3.2, 200, { doing: 'drink' }), add(g, 'man_beige_sweater', x + 2.7, -3.9, 250, { doing: 'film' })], who = add(g, 'farmer', x + 0.5, -3.3, 180); who.sit([x + 0.5, 0.45, -4.6], 180);
    if (film) g.cam.tripod([x + 0.3, 1.5, 0.6], [x + 0.3, 0.95, -4]); return { cast: [...cast, who] };
  },
  // Every way to stand that has a name, and under them people who choose for themselves.
  stances(g, x, film) {
    const ways = ['hands_in_pockets', 'hand_in_pocket', 'arms_folded', 'thumbs_in_belt', 'hand_on_hip', 'hands_on_hips', 'hands_in_front', 'hands_behind', 'hold_arm'], ids = ['man_checked_shirt', 'man_denim_jacket', 'woman_brown_jacket', 'police_blue_shirt', 'woman_pink_blouse', 'man_balding', 'guard_old', 'grandfather', 'woman_cardigan'];
    const cast = ways.map((w, i) => add(g, ids[i], x - 3.8 + i * 0.95, -4.4, 180, { doing: w })); if (film) g.cam.tripod([x, 1.5, 1.6], [x, 1.0, -4.4]); return { cast, seconds: 12 };
  },
  standing(g, x, film) {
    const ids = ['man_grey_jacket', 'woman_long_hair', 'ranger', 'man_diamond_sweater', 'woman_navy_suit', 'man_bald_tie', 'police_patrol', 'woman_long_cardigan', 'man_hoodie', 'mechanic'];
    const cast = ids.map((id, i) => add(g, id, x - 4 + i * 0.9, -4.2 - (i % 2) * 1.1, 180 + ((i * 37) % 50) - 25)); if (film) g.cam.tripod([x, 1.6, 1.8], [x, 1.0, -4.6]); return { cast, seconds: 40 };
  },
  // Things in hands, small ones and some of the library.
  holding(g, x, film) {
    const cast = ([['woman_brown_jacket', 'bag'], ['man_denim_jacket', 'cup'], ['woman_cardigan', 'handbag_brown'], ['man_checked_shirt', 'cardboard_box'], ['grandfather', 'newspaper'], ['woman_long_hair', 'mug'], ['man_grey_jacket', 'suitcase_leather'], ['mechanic', 'spanner'], ['woman_long_cardigan', 'bread'], ['man_balding', 'thermos']] as const).map(([id, holds], i) => add(g, id, x - 4.2 + i * 0.95, -4.4, 180 + ((i * 37) % 40) - 20, { doing: 'stand', holds }));
    if (film) g.cam.tripod([x, 1.5, 1.6], [x, 1, -4.4]); return { cast, seconds: 12 };
  },
  // Backs, shoulders and hips against a wall, a door frame, a counter and a car.
  lean(g, x, film) {
    const block = (w: number, h: number, d: number, at: [number, number, number], c: string, surface: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })); m.position.set(...at); g.world.add(m, { surface: surface as any }); };
    block(4.6, 2.7, 0.2, [x - 3.4, 1.35, -6], '#9a9283', 'plaster'); block(0.16, 2.4, 0.16, [x - 0.4, 1.2, -5.2], '#6e5a42', 'wood'); block(2.2, 0.92, 0.6, [x + 1.4, 0.46, -5.6], '#5d4a3a', 'wood'); g.vehicles.add('sedan_us', { at: [x + 5.2, -5.4], facing: 90 } as any);
    const cast = ([['man_checked_shirt', -5.2, -5.4, 180], ['woman_brown_jacket', -4.2, -5.5, 175], ['man_denim_jacket', -3.2, -5.4, 180], ['man_hoodie', -2.1, -5.5, 95], ['woman_long_hair', -0.1, -5.1, 170], ['man_balding', 1, -4.8, 180], ['woman_cardigan', 1.9, -4.8, 180], ['mechanic', 4.4, -4.1, 180], ['man_grey_jacket', 5.6, -4.1, 180]] as const).map(([id, dx, z, f]) => add(g, id, x + dx, z, f, { doing: 'lean' }));
    if (film) g.cam.tripod([x + 0.3, 1.5, 0.6], [x + 0.3, 0.9, -5]); return { cast, seconds: 14 };
  },
  // On the ground: on the back, on the belly, slipped, hurt.
  down(g, x, film) {
    const cast = ['lie', 'prone', 'fall'].map((w, i) => { const p = add(g, ['man_denim_jacket', 'man_hoodie', 'woman_cardigan'][i], x - 2.6 + i * 1.9, -3.6, 200); p.act(w); return p; }), hurt = add(g, 'soldier_desert', x + 3.2, -3.4, 230); hurt.wound({ where: 'belly' });
    if (film) g.cam.tripod([x + 0.4, 1.3, 1.2], [x + 0.2, 0.2, -3.8]); return { cast: [...cast, hurt] };
  },
  // Cover, bursts, hits, falls, fear, giving up.
  fight(g, x, film) {
    const cops = [add(g, 'police_patrol', x - 5.6, -4, 90), add(g, 'police_vest', x - 5.2, -7.4, 90)], men = [add(g, 'man_hoodie', x + 5.4, -4, 270), add(g, 'man_dark_shirt', x + 5.6, -7, 270)], she = add(g, 'woman_party_blond', x + 0.6, -7.6, 180);
    she.fear({ of: men }); cops.forEach((p) => p.fight({ against: men, weapon: 'pistol', skill: 0.7, courage: 0.95, warns: false })); men.forEach((p, i) => p.fight({ against: cops, weapon: i ? 'revolver' : 'smg', skill: 0.4, courage: 0.7, warns: false }));
    if (film) g.cam.tripod([x - 0.4, 2.5, 5.2], [x, 0.9, -5.4]); return { cast: [...cops, ...men, she], seconds: 13 };
  },
  // Four of a squad cross a yard under fire: some run, the others shoot. One goes down, and the medic sees to him.
  squad(g, x, film) {
    const men = ['soldier_desert', 'soldier_woodland', 'soldier_desert', 'soldier_olive'].map((id, i) => add(g, id, x - 13 - i * 1.4, -4.6 - (i % 2) * 2.2, 90, { name: ['Marlow', 'Deets', 'Ruiz', 'Doc'][i], health: 500 })), foes = [add(g, 'fighter_afghan', x + 14.6, -4.4, 270), add(g, 'fighter_afghan', x + 15, -7.6, 270)];
    const team = g.people.squad(men, { leader: null, against: foes }); foes.forEach((p) => p.fight({ against: team, weapon: 'rifle_ak', hold: true, skill: 0.1, courage: 0.7, warns: false })); team.goTo([x + 3, -5.6], { run: true }); g.after(5.5, () => { men[1].wound({ where: 'leg' }); });
    if (film) g.cam.tripod([x - 2.4, 1.7, 2.4], [x - 1.6, 0.75, -5.4]); return { cast: [...men, ...foes], seconds: 27 };
  },
  // An order, and what people do about it: hands up, a phone that falls, a run for it. Then on the ground, in cuffs, and out by the arm.
  police(g, x, film) {
    const ruiz = add(g, 'police_patrol', x - 1.3, 0.2, 0, { name: 'Ruiz' }), kowal = add(g, 'police_vest', x + 1.5, 0, 0, { name: 'Kowal' }), rose = add(g, 'woman_cardigan', x - 1.7, -5, 120, { name: 'Rose' }), dale = add(g, 'man_hoodie', x + 0.2, -5.4, 90, { name: 'Dale' }), kurt = add(g, 'man_denim_jacket', x + 2.5, -5.2, 270, { name: 'Kurt' });
    rose.suspect({ complies: 1, holds: 'phone' }); dale.suspect({ complies: 1 }); kurt.suspect({ complies: 0, courage: 0.1 });
    g.run(function* () { yield 0.8; g.people.order('Police! Hands up!', { by: ruiz }); yield 3; g.people.order('Get on the ground!', { by: kowal, to: dale }); yield g.people.arrest(dale, { by: kowal }); yield kowal.escort(dale, [x + 4, 1.5]); });
    if (film) g.cam.tripod([x - 0.2, 1.6, 0.9], [x + 0.5, 0.95, -5]); return { cast: [ruiz, kowal, rose, dale, kurt], seconds: 13 };
  },
  // Weapons in both hands: running with them, aiming, a new magazine.
  drill(g, x, film) {
    const men = ['soldier_woodland', 'soldier_olive', 'soldier_cap_woodland'].map((id, i) => { const p = add(g, id, x - 7 - i * 1.4, -3.4 - i * 0.7, 90); p.hold(i === 1 ? 'rifle_ak' : 'rifle'); p.ready = 1; return p; });
    g.run(function* () { men.forEach((p, i) => p.goTo([x + 1.6 - i * 1.7, -3.2 - i * 0.6], { run: true })); yield 3.4; men.forEach((p) => p.aimAt([x + 30, 1.3, -6])); yield 1.6; men[0].act('reload', { seconds: 2.2 }); men[2].pointAt([x + 30, 2, -10]); });
    if (film) g.cam.tripod([x, 1.4, 1.4], [x, 1.1, -4]); return { cast: men };
  },
  creatures(g, x, film) { const a = add(g, 'creature_ape', x - 5, -9, 90), b = add(g, 'creature_tall', x + 2.4, -7, 200); a.goTo([x + 5, -10]); g.after(3.5, () => { a.lookAt([x, 1.5, 2]); }); if (film) g.cam.tripod([x, 1.6, 0], [x, 1.3, -8]); return { cast: [a, b] }; },
};

export default game({
  title: 'EVERYBODY', subtitle: 'Test bench for people', camera: 'betacam', date: '1994-09-18 17:10', weather: 'broken', controls: 'walk', credits: ['Written and built for the test bench'],
  build(g) {
    const names = Object.keys(SCENES).filter((n) => !ask(g, 'only') || n === ask(g, 'only')), W = 44, film = (g.demo || '__gecamTools' in globalThis) && ask(g, 'reel') !== 'no', long = names.length * W;
    box(g, 'concrete_grey', [long + 60, 0.4, 90], [long / 2 - W / 2, -0.2, -20], 2.5); names.forEach((n, i) => box(g, ['brick_red', 'wall_brick_plaster', 'concrete_wall', 'brick_yellow', 'brick_factory', 'blocks_concrete', 'concrete_boards'][i % 7], [W - 4, 6.5, 0.4], [i * W, 3.25, n === 'street' ? -29 : -12]));
    const at = (n: string) => names.indexOf(n) * W;
    if (names.includes('stairs')) { const x = at('stairs'); for (let i = 0; i < 6; i++) box(g, 'concrete_grey', [2.2, 0.17 * (i + 1), 0.3], [x, 0.085 * (i + 1), -3 - i * 0.3]); box(g, 'concrete_grey', [6, 1.02, 4], [x + 1.6, 0.51, -6.65]); const ramp = block(g, 'concrete_boards', [1.6, 0.2, 4.2]); ramp.rotation.x = 0.247; g.world.add(ramp, { at: [x + 3, 0.42, -2.62] }); }
    if (names.includes('idle')) box(g, 'concrete_wall', [1.6, 0.45, 0.45], [at('idle') + 0.5, 0.225, -4.75]);
    if (names.includes('fight')) for (const [x, z, w, h] of [[-3.6, -4.3, 1.2, 1.1], [-3, -7.6, 1.1, 2.1], [3.2, -4.2, 1.8, 1.1], [3.8, -7.4, 1.2, 2.1], [0.4, -8.6, 2.6, 1]]) box(g, 'siding_bare', [w, h, 1.1], [at('fight') + x, h / 2, z], 1);
    if (names.includes('squad')) for (const [x, z, w, h] of [[-9, -4.4, 1.2, 1], [-7.6, -7.4, 1, 2.1], [-4.4, -5.6, 1.7, 1], [-1.2, -7.6, 1.2, 1.1], [0.6, -4, 1.4, 1], [4.4, -6.4, 1.1, 2], [13.6, -4.4, 1, 1.15], [14, -7.6, 1, 1.15]]) box(g, 'siding_bare', [w, h, 1.3], [at('squad') + x, h / 2, z], 1);
    if (film) {
      g.run(function* () { for (const n of names) { let s!: ReturnType<Scene>; g.cam.cut(() => { s = SCENES[n](g, at(n), true); }); g.log(`scene ${n}`); yield s.seconds ?? LENGTH; s.cast.forEach((p) => p.remove()); } g.end({ won: true, title: 'END OF TAPE' }); });
    } else {
      const cast: Record<string, { remove(): void }[]> = {}; names.forEach((n) => { if (n !== 'fight') cast[n] = SCENES[n](g, at(n), false).cast; }); if (names.includes('fight')) g.every(1, () => { if (!cast.fight && Math.abs(g.player.position.x - at('fight')) < 16) cast.fight = SCENES.fight(g, at('fight'), false).cast; });
      g.player.walk({ at: [0, 4], facing: 0, as: 'man_denim_jacket' }); g.cam.held('hand'); g.ui.goal('Walk along the walls: everybody is here');
    }
    return { names, W };
  },
  autopilot(g, s, pad) { if (ask(g, 'reel') === 'no') pad.walkTo(v(Math.min(s.names.length * s.W, g.time * 1.4), 0, 3)); },
});
