import { game, THREE } from 'gecam';

/** The whole cast made from photographs, all seventy of them, on one lawn for one picture (`--set faces=hidden`: as television would show them). Somebody has climbed a stepladder with the family's camcorder. */
const ROWS = [
  ['man_checked_shirt', 'woman_pink_blouse', 'mechanic', 'woman_long_hair', 'man_beige_sweater', 'nurse', 'man_track_jacket', 'woman_red_blazer', 'man_denim_cap', 'woman_party_curls', 'cook', 'man_blue_shirt', 'woman_pink_blazer', 'grandfather'],
  ['farmer', 'woman_blue_blouse', 'man_diamond_sweater', 'police_patrol', 'woman_short_blond', 'man_afro', 'doctor', 'woman_navy_suit', 'man_red_top', 'woman_long_cardigan', 'racing_driver', 'man_dark_shirt', 'woman_leather_jacket', 'man_feed_cap'],
  ['worker_dungarees', 'man_hoodie', 'woman_skirt_suit', 'pilot_airline', 'man_balding', 'woman_brown_jacket', 'police_vest', 'man_sports_jacket', 'woman_party_blond', 'man_bald_tie', 'paramedic', 'man_grey_jacket', 'woman_cardigan', 'runner'],
  ['man_waistcoat', 'ranger', 'man_dark_tshirt', 'guard_woman', 'man_white_shirt', 'worker_tool_belt', 'woman_parka', 'man_black_suit', 'police_detective', 'man_denim_jacket', 'woman_wool_coat', 'pilot_white_shirt', 'man_hood_up', 'soldier_olive'],
  ['man_miner', 'guard_old', 'man_club_suit', 'lumberjack', 'police_blue_shirt', 'firefighter', 'man_heavy_coat', 'guard_red_beret', 'soldier_woodland', 'man_down_jacket', 'police_swat', 'soldier_cap_woodland', 'fighter_afghan', 'soldier_desert'],
];
const STANDS = ['stand', 'arms_folded', 'stand', 'hands_in_pockets', 'stand', 'hands_behind', 'stand', 'hands_in_front'], NOW = ['wave', 'laugh', 'scratch_head', 'wave_long', 'look_around', 'nod', 'cheer', 'wave'];

/** He stands on it with both feet and turns slowly from one end to the other, a little unsure of his footing. */
class Stepladder {
  private t = 0; private readonly eye = new THREE.PerspectiveCamera(); private readonly lens: THREE.Vector3; private readonly from: THREE.Vector3; private readonly to: THREE.Vector3;
  constructor(lens: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) { this.lens = lens; this.from = from; this.to = to; }
  step(dt: number, eye: THREE.Object3D): void {
    this.t += dt; const { t } = this, k = Math.min(1, Math.max(0, (t - 1) / 11)), wave = (a: number, b: number): number => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4;
    this.eye.position.copy(this.lens).add(new THREE.Vector3(wave(0.8, 1.7) * 0.02, wave(1.1, 2.3) * 0.012, wave(0.7, 1.3) * 0.015)); this.eye.lookAt(new THREE.Vector3().lerpVectors(this.from, this.to, k * k * (3 - 2 * k)));
    this.eye.rotateY(wave(0.9, 2.1) * 0.006 + wave(7.3, 11.9) * 0.0004); this.eye.rotateX(wave(0.6, 1.9) * 0.005 + wave(8.1, 13.3) * 0.0004); this.eye.rotateZ(wave(0.4, 1.2) * 0.006);
    eye.position.copy(this.eye.position); eye.quaternion.copy(this.eye.quaternion);
  }
  hit(): void {}
}

export default game({
  title: 'EVERYBODY', subtitle: 'One lawn, one afternoon, 1993', camera: 'hi8', date: '1993-06-19 17:20', where: [40.4, -79.9], weather: 'hazy', controls: 'none', faces: 'blocks', captions: false,
  words: { brief: 'A home video of seventy invented people who stand together for a picture. Nobody speaks, nobody plays.', names: [] },
  build(g) {
    g.place.house({ at: [0, 0], facing: 180, seed: 'maple', trees: false, cars: 0 });
    const [X, Z] = [-3.4, 11.6], ground = (x: number, z: number, h: number): THREE.Vector3 => new THREE.Vector3(x, g.world.point([x, z]).y + h, z), lens = ground(X, Z + 7.6, 3.2);
    const all = ROWS.flatMap((row, r) => row.map((id, i) => g.people.add(id, { at: [X + (i - (row.length - 1) / 2) * 0.7 + (r % 2 ? 0.35 : 0) + g.rng.range(-0.05, 0.05), Z - r * 0.95], facing: 180, doing: STANDS[(i * 3 + r * 5) % STANDS.length] as any, signed: g.args['faces'] !== 'hidden' })));
    for (const [i, who] of all.entries()) who.lookAt(i % 9 === 4 && all[i + 1] ? all[i + 1]! : lens);
    g.every(0.35, () => { const who = g.rng.pick(all); if (!who.busy || who.busy === 'stand') who.act(g.rng.pick(NOW) as any); });
    g.cam.holder = new Stepladder(lens, ground(X - 3.9, Z - 1.6, 1.42), ground(X + 3.9, Z - 1.6, 1.42)) as any; g.cam.zoom(2.35, { snap: true }); g.cam.focus(8.3); g.cam.stamp('camcorder');
    return {};
  },
});
