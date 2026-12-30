import { type Done, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/** What goes on beside the rest of a scene. It ends with the take, also when the visitor wants it once more in the middle of it. */
function beside(t: Take, play: () => Generator<any, void, any>): Done { const mine = t.keep.take, own = play(), d = { done: false }; t.g.run(function* () { let v: any; while (t.keep.take === mine) { const r = own.next(v); if (r.done) break; v = yield r.value; } d.done = true; }); return d as Done; }
/** Every take begins with a clean slate: what still ran beside the last one stops, and what another scene had set up here is cleared away. */
const scene = (s: Scene): Scene => ({ ...s, ready(t) { t.keep.take = {}; for (const o of t.things.filter((x) => x.userData.ofLine)) { t.g.world.remove(o); t.things.splice(t.things.indexOf(o), 1); } s.ready?.(t); } });
/** A thing of this scene, made once and put back to where it belongs before every take. */
function thing(t: Take, name: string, id: string, at: THREE.Vector3, facing = 0): THREE.Object3D { const o: THREE.Object3D = (t.keep[name] ??= t.prop(id, { at: at.clone(), facing })); for (const p of t.all) if (p && (p.holding('right') === o || p.holding('left') === o)) p.hold(null, p.holding('right') === o ? 'right' : 'left'); o.userData.ofLine = true; (t.g.world as any).remove(o); (t.g.world as any).add(o, { at: at.clone(), facing, solid: false }); if (!t.things.includes(o)) t.things.push(o); return o; }

/** Light where a film would put it: by day a corridor without a window is a black hole for this camera. It stays for as long as the spot plays. */
const light = (t: Take, o: object, at: THREE.Vector3, look: THREE.Vector3): void => { if (t.keep.light) return; const l = (t.g as any).light.lamp({ kind: 'spot', bare: true, soft: 0.8, radius: 0.2, ...o, at, look }); t.g.scene.add(l); t.things.push(l); t.keep.light = l; };
/** A torch that is on: by itself it only shines after dark. (Who shall use what he is given gets it out of the other one's left hand: then he takes it with his right, where the movements look for it.) */
const torch = (p: Take['a'], hand: 'right' | 'left' = 'right'): void => { p.hold('torch' as any, hand); for (const l of p.holding(hand)?.userData.lamps ?? []) l.on = true; };

// ---------------------------------------------------------------- over the rail
/** The rail that breaks goes back up as it came down: drawn up on its rope, once everybody is on his mark. */
function rail(t: Take): void {
  const { breaks } = t.with, w = t.g.world as any, home = (breaks.userData.home ??= { at: breaks.position.clone(), q: breaks.quaternion.clone() }); if (!breaks.userData.down) return; breaks.userData.down = false; breaks.userData.rises = true; w.remove(breaks); t.g.scene.add(breaks); const from = breaks.position.clone(), turn = breaks.quaternion.clone(), up = from.clone().setY(home.at.y + 0.5);
  t.g.run(function* () { for (let f = 0; f < 1; f += 1 / 90) { const e = f * f * (3 - 2 * f), a = Math.min(1, e / 0.75), c = Math.max(0, (e - 0.75) / 0.25); breaks.position.lerpVectors(from, up, a).lerp(home.at, c); breaks.quaternion.slerpQuaternions(turn, home.q, a); yield; } breaks.position.copy(home.at); breaks.quaternion.copy(home.q); w.add(breaks, { solid: 'box', surface: 'wood' }); breaks.userData.rises = false; });
}
/** It gives way: out of his way at once, tips over its foot and lies on the mat. */
function snaps(t: Take): void {
  const { breaks } = t.with, w = t.g.world as any, home = breaks.userData.home, out = t.at(0, 1).sub(t.at(0, 0)), axis = new THREE.Vector3(out.z, 0, -out.x), q = new THREE.Quaternion(), down = t.with.mat.position.y + 0.05 - home.at.y; breaks.userData.down = true; w.remove(breaks); t.g.scene.add(breaks); t.g.sound.play('wood_break' as any, { at: breaks.position.clone() } as any);
  t.g.run(function* () { for (let s = 0; s < 0.86; s += 1 / 60) { const tip = Math.min(1, s / 0.62) ** 2, fall = Math.min(1, Math.max(0, s - 0.2) / 0.56) ** 2; breaks.quaternion.copy(home.q).premultiply(q.setFromAxisAngle(axis, tip * 1.62)); breaks.position.copy(home.at).addScaledVector(out, 0.15 + 0.55 * Math.min(1, s / 0.7)).setY(home.at.y + down * fall + 0.02); yield; } t.g.sound.contact('hit', 'wood', breaks.position, 0.8); });
}
const LOADED: Scene = scene({
  title: 'Careful, it is loaded', moves: 'explain look_at_watch taunt finger_gun lie_unconscious check_nails get_up thumbs_up hand_in_pocket', people: 2, cast: ['man_track_jacket', 'man_dark_shirt'], marks: [[0.1, 0.68, 180], [-0.75, -0.7, 0]], code: "ruiz.act('finger_gun'); joe.act('lie_unconscious')", ready: rail,
  *play(t) {
    const { a, b } = t, { breaks } = t.with; a.lookAt(b); b.lookAt(a); yield 0.4; yield () => !breaks.userData.rises; const tale = a.act('explain'); yield 2.4; yield b.act('look_at_watch'); yield tale; a.act('taunt'); yield 1.7; const bang = b.act('finger_gun'); yield 0.62; // he has heard it before
    a.act('lie_unconscious'); yield 0.05; snaps(t); yield bang; yield 0.8; // nobody moves
    b.lookAt(null); b.act('check_nails'); yield 2.3; b.stop(); const edge = b.goTo(t.at(-0.6, 0.45), { near: 0.15 }), up = a.act('get_up'); yield edge; b.lookAt(a); yield 1.2; b.act('hand_in_pocket', { seconds: 7 }); yield up; a.lookAt(t.g.player as any); yield a.face(t.g.player as any); yield a.act('thumbs_up'); yield 0.6;
  },
});

// ---------------------------------------------------------------- the stairs to nowhere
/** The man who is looking for Stage 5 is still up there. She has asked somebody. */
const QUICK_WAY: Scene = scene({
  title: 'The quick way down', moves: 'tumble_down_stairs shade_eyes fist_pump dust_off', people: 2, cast: ['man_grey_jacket', 'woman_leather_jacket'], marks: [[0.1, 0.1, 0], [1.3, -0.3, 20]], most: 60, code: "yield joe.act('tumble_down_stairs')",
  *play(t) {
    const { a, b } = t, { head, foot } = t.with, down = (foot.position as THREE.Vector3).clone().sub(head.position).setY(0).normalize(), top = (head.position as THREE.Vector3).clone().addScaledVector(down, 0.28); b.lookAt(a); yield a.goTo(head, { near: 0.3 }); yield a.goTo(top, { near: 0.12 }); yield a.face(t.turn(180)); a.act('shade_eyes', { seconds: 1.8 }); yield 1.6; yield b.say('I have found it!'); a.lookAt(b); yield 0.3; a.act('fist_pump'); yield 1.5;
    yield a.act('tumble_down_stairs'); yield 0.9; b.lookAt(a); yield b.goTo(a, { near: 1.15 }); yield 0.9; yield b.say('It has a lift.'); yield 0.8; yield a.act('get_up', { speed: 1.35 }); a.lookAt(b); yield 0.5; b.goTo(t.at(1.35, -0.35), { near: 0.15, facing: head } as any); yield a.goTo(t.at(0.05, 0.05), { near: 0.12 }); /* he lay where he happened to roll */ a.lookAt(null); yield a.act('dust_off'); a.lookAt(head.position); yield 1.4;
  },
});

// ---------------------------------------------------------------- off the platform
const SMALL_STEP: Scene = scene({
  title: 'Two metres are nothing', moves: 'lie_unconscious clap_slate get_up_fast bow_grand fall_on_seat applaud thumbs_up', people: 2, cast: ['man_dark_shirt', 'woman_short_blond'], marks: [[5.9, 3.9, 90], [-2.6, 0.5, -70]], most: 46, code: "yield joe.act('lie_unconscious')   // backwards, off the platform",
  *play(t) {
    const { a, b } = t, { edge, head } = t.with, up = (function* () { yield a.goTo(head, { near: 0.35, speed: 1.9 }); yield a.goTo([edge.position.x + 1.1, edge.position.y, edge.position.z + 0.2] as any, { near: 0.06 }); a.face(0); }), way = beside(t, up); b.lookAt(a); yield 1.2; yield b.act('clap_slate'); yield way; a.lookAt(b); yield 0.9;
    yield a.act('lie_unconscious'); yield 0.8; yield a.act('get_up_fast'); const claps = b.act('applaud', { seconds: 6 }); yield a.goTo(t.at(0.5, -0.3), { near: 0.2 }); yield a.face(t.g.player as any); yield a.act('bow_grand'); yield a.goTo(t.at(1.55, -0.1), { near: 0.1, facing: t.g.player } as any); const gone = a.act('fall_on_seat'); yield 0.9; b.stop(); yield claps; yield b.goTo(t.at(-2.35, -0.2), { near: 0.2 }); b.lookAt(a); yield gone; yield a.act('thumbs_up'); yield 0.6;
  },
});
/** The star shows his double how it is done, and is better at it than he thinks. */
const OWN_STUNTS: Scene = scene({
  title: 'He does his own stunts', moves: 'superhero lie_unconscious signal_stop shrug applaud', people: 3, cast: ['man_dark_shirt', 'woman_short_blond', 'man_dark_shirt'], marks: [[5.9, 4.5, 90], [-2.6, 0.5, -70], [5.1, 3.9, 90]], most: 44, code: "star.act('superhero')   // his back to the edge",
  *play(t) {
    const { a, b, c } = t, { edge, head } = t.with, by = (x: number, z: number): any => [edge.position.x - x, edge.position.y, edge.position.z + z]; a.lookAt(null); const star = beside(t, function* () { yield c.goTo(head, { near: 0.35, speed: 1.9 }); yield c.goTo(by(-1.1, 0.2), { near: 0.06 }); yield c.face(0); }), double = beside(t, function* () { yield 1; yield a.goTo(head, { near: 0.35, speed: 1.9 }); yield a.goTo(by(-1.15, -1.2), { near: 0.1 }); yield a.face(c); });
    b.lookAt(c); yield 3.4; yield b.act('clap_slate'); yield* t.both(star, double); a.lookAt(c); c.lookAt(a); yield 0.4; c.act('superhero'); yield 2.7; a.act('signal_stop'); yield 1.5; c.act('lie_unconscious'); yield 2.2; // nobody moves
    yield a.goTo(by(-1.1, 0.0), { near: 0.1 }); a.lookAt(c); b.lookAt(c); yield 1.4; a.lookAt(t.g.player as any); a.act('shrug'); yield 1.2; b.act('applaud', { seconds: 4 }); yield 1.6; yield b.say('Perfect. Once more, please.'); yield 1;
  },
});

// ---------------------------------------------------------------- the ring
const CLINCH: Scene = scene({
  title: 'A long clinch', moves: 'dance_slow_together clinch box look_at_watch facepalm dance_alone', people: 3, cast: ['woman_leather_jacket', 'man_track_jacket', 'man_waistcoat'], marks: [[-1.15, 0.7, -90], [0.15, 0.7, 90], [1.0, -1.5, 20]], most: 46, code: "june.act('dance_slow_together', { with: joe })",
  *play(t) {
    const { a, b, c } = t; c.lookAt(a); a.act('box', { with: b }); yield 5.2; a.act('clinch', { with: b, seconds: 20 }); yield 2.2; c.lookAt(null); yield c.act('look_at_watch'); c.lookAt(a); yield c.say('Break!'); yield 1.1;
    const dance = a.act('dance_slow_together', { with: b, seconds: 10 }); yield 3.2; yield c.act('facepalm'); yield 0.4; c.lookAt(null); yield c.face(t.turn(-60)); c.act('dance_alone', { seconds: 6 }); yield dance; yield 0.5;
  },
});
const LEARNED: Scene = scene({
  title: 'He learns quickly', moves: 'throw_and_help laugh_at lie_unconscious shrug applaud', people: 3, marks: [[-1.0, 0.2, -90], [0.3, 0.2, 90], [1.0, -1.7, 0]], most: 46, code: "yield june.act('throw_and_help', { with: joe })",
  *play(t) {
    const { a, b, c } = t; c.lookAt(a); a.lookAt(b); yield b.act('laugh_at'); a.lookAt(t.g.player as any); yield 0.7; a.lookAt(b); yield a.act('throw_and_help', { with: b }); yield 0.4; yield* t.both(b.goTo(t.at(0.3, 0.2), { near: 0.12 }), a.goTo(t.at(-1.0, 0.2), { near: 0.12 })); a.lookAt(b); yield* t.both(b.face(a), a.face(b)); yield 0.7; const step = a.goTo(t.at(-0.5, 0.2), { near: 0.1 }); yield 0.3; b.act('lie_unconscious'); yield step; yield 0.9; a.lookAt(t.g.player as any); yield 0.4; c.act('applaud', { seconds: 3 }); yield a.act('shrug'); yield 0.9; // one step of hers is enough
  },
});

// ---------------------------------------------------------------- the rolling mat
const EXERCISES: Scene = scene({
  title: 'Morning exercises', moves: 'tie_shoe stretch_up hook lie_unconscious look_around hush tiptoe', people: 3, cast: ['grandfather', 'man_dark_shirt', 'man_hoodie'], marks: [[-0.14, 0.14, 45], [1.45, 1.1, 135], [-1.1, -1.45, -45]], most: 40, code: "joe.act('tie_shoe')",
  *play(t) {
    const { a, b, c } = t; b.lookAt(a); c.lookAt(a); const up = a.act('stretch_up'); yield 0.5; b.gait('sneak'); c.gait('sneak'); const x = b.goTo(t.at(0.67, 0.35), { near: 0.15 }), y = c.goTo(t.at(-0.35, -0.67), { near: 0.15 }); yield up; yield* t.both(x, y); b.gait(null); c.gait(null); b.lookAt(c); c.lookAt(b);
    const shoe = a.act('tie_shoe'); yield 0.55; b.act('hook'); c.act('hook'); yield 0.36; b.act('lie_unconscious'); c.act('lie_unconscious'); yield shoe; yield 0.4; yield a.act('look_around'); a.lookAt(t.g.player as any); yield a.act('hush'); a.gait('tiptoe'); yield a.goTo(t.at(0.2, 3.4), { near: 0.3 }); a.gait(null);
  },
});

// ---------------------------------------------------------------- everything here breaks
const ONE_DRINKS: Scene = scene({
  title: 'One of them only drinks', moves: 'swing_stool shove knock_out drink sway_drunk collapse shrug', people: 3, cast: ['man_hoodie', 'man_denim_jacket', 'man_checked_shirt'], marks: [[-0.6, -0.6, 32], [-1.3, 0.5, -148], [1.4, 0.8, 100]], most: 46, code: "june.hold('stool_light'); yield june.act('swing_stool', { with: joe })",
  ready(t) { const { stool } = t.with; if (stool.visible) { stool.visible = false; (t.g.world as any).remove(stool); } thing(t, 'light', 'stool_light', t.at(-0.45, -0.95)); },
  *play(t) {
    const { a, b, c } = t, { seat } = t.with, { light } = t.keep; c.hold('whiskey_glass' as any); beside(t, function* () { yield c.sit(seat); c.act('drink', { loop: true }); }); a.lookAt(b); b.lookAt(a); yield 0.8; yield a.act('shove', { with: b }); yield a.act('pick_up_quick', { on: light }); a.hold(light); yield a.act('swing_stool', { with: b }); a.hold(null); yield 0.2; yield b.act('knock_out', { with: a }); yield 0.8; yield b.act('dust_hands');
    b.lookAt(c); c.hold(null); b.act('arms_folded', { seconds: 9 }); yield c.act('leave_table_right'); yield c.goTo(t.at(0.35, 0.3), { near: 0.3 }); c.act('sway_drunk'); yield 4; yield c.act('collapse'); b.lookAt(t.g.player as any); yield b.act('shrug'); yield 0.5;
  },
});

// ---------------------------------------------------------------- the rest of the stunt corner
const LUNCH: Scene = scene({
  title: 'He does not move', moves: 'check_pulse lie_unconscious tap_watch scratch_head eat_sandwich get_up_fast hand_over', people: 2, cast: ['man_dark_shirt', 'woman_short_blond'], marks: [[-0.4, 0.2, 180], [1.3, -0.4, 100]], most: 50, code: "yield june.act('check_pulse', { with: joe })",
  *play(t) {
    const { a, b } = t; b.lookAt(a); yield 0.5; yield a.act('lie_unconscious'); yield 1.2; yield b.act('tap_watch'); yield b.act('check_pulse', { with: a }); yield b.goTo(t.at(0.75, -0.9), { near: 0.2 }); yield b.face(t.g.player as any); b.act('scratch_head'); yield 1.6; b.act('eat_sandwich'); yield 2.2; a.lookAt(b); yield a.act('get_up_fast', { speed: 1.3 }); b.stop(); b.hold('sandwich' as any, 'left'); yield b.act('hand_over', { with: a }); a.act('eat_sandwich'); yield 1.2; b.lookAt(null); yield b.act('lie_unconscious'); yield 1; a.lookAt(b); yield 1.5;
  },
});
const TWO_ROUNDS: Scene = scene({
  title: 'Between two rounds', moves: 'shoulder_rub sit_out_of_breath combo fight catch_breath sit', people: 2, cast: ['man_track_jacket', 'man_feed_cap'], marks: [[-0.2, 0.1, 180], [-0.75, -0.06, -90]], most: 46, code: "yield june.act('shoulder_rub', { with: joe })",
  *play(t) {
    const { a, b } = t, { seat } = t.with; b.lookAt(a); yield a.sit(seat); a.act('sit_out_of_breath', { seconds: 9 }); a.lookAt(b); yield 0.5; yield b.act('combo'); yield b.act('fight', { seconds: 5 }); b.act('catch_breath', { seconds: 4 }); yield 1.6; yield a.act('stand_up'); yield a.goTo(t.at(0.85, 0.1), { near: 0.2 }); a.lookAt(b); const x = a.act('after_you'); yield 0.8; const down = b.sit(seat); yield x; yield a.goTo(t.at(1.25, 1.0), { near: 0.25 }); yield a.goTo(t.at(0.35, 1.45), { near: 0.2 }); yield down; yield a.act('shoulder_rub', { with: b, seconds: 6 }); yield 0.4;
  },
});
const CUSHIONED: Scene = scene({
  title: 'Thrown against the wall', moves: 'shove lean tap_watch megaphone startle', people: 3, cast: ['man_hoodie', 'man_denim_jacket', 'woman_short_blond'], marks: [[0.05, 0.1, -123], [0.95, -0.5, 57], [2.5, -0.9, 60]], most: 46, code: "yield june.act('shove', { with: joe })",
  *play(t) {
    const { a, b, c } = t; a.lookAt(b); b.lookAt(a); yield 0.5; yield b.act('shove', { with: a }); a.lookAt(null); yield a.goTo(t.at(-0.75, 0.88), { near: 0.1, facing: b.position.clone() } as any); a.act('lean', { loop: true }); yield 2; yield b.act('tap_watch'); yield 0.7; yield b.goTo(t.at(0.3, 0.85), { near: 0.12 }); b.lookAt(null); yield b.face(t.turn(180)); b.act('lean', { loop: true }); yield 2.6; c.lookAt(a); yield c.goTo(t.at(1.25, -0.3), { near: 0.2 }); yield c.face(a); c.act('megaphone', { seconds: 2.4 }); yield 0.7; c.say('And action!', { loud: true }); yield 0.25; a.act('startle'); yield 0.15; yield b.act('startle'); yield 0.8;
  },
});
/** Without a gun, without a bang, only with a megaphone; and one of them takes it too seriously. */
const BANG: Scene = scene({
  title: 'Imagine the gun', moves: 'shot_down_wall megaphone shrug', people: 3, cast: ['man_hoodie', 'man_denim_jacket', 'woman_short_blond'], marks: [[-0.95, 0.2, 180], [0.15, 0.25, 180], [1.35, -0.4, -60]], most: 44, code: "yield joe.act('shot_down_wall')",
  *play(t) {
    const { a, b, c } = t, me = t.g.player as any; c.lookAt(a); a.lookAt(c); b.lookAt(a); yield 0.8; c.act('megaphone', { seconds: 2.6 }); yield 0.9; c.say('Bang.'); yield 0.35; a.lookAt(null); a.act('shot_down_wall'); yield 0.55; b.lookAt(null); b.act('shot_down_wall'); yield 1.4; c.lookAt(b); yield 2.6; // she thinks about it
    yield c.say('Only him.'); yield 1; b.lookAt(c); b.stop(); yield 0.3; yield () => (b as any).busy === 'stand'; b.lookAt(me); yield b.act('shrug'); yield 0.6;
  },
});

// ---------------------------------------------------------------- police corner: the house
const MANNERS: Scene = scene({
  title: 'Good manners', moves: 'knock signal_stop signal_look count_on_fingers straighten_tie fix_hair welcome nod close', people: 4, cast: ['police_vest', 'police_blue_shirt', 'police_patrol', 'woman_cardigan'], marks: [[1.6, -0.9, 60], [2.6, -1.0, 60], [3.6, -1.1, 60], [0.2, 3.4, 180]], most: 50, code: "yield joe.act('knock', { on: door })",
  ready(t) { const { door } = t.with; door.locked = false; if (door.angle > 1) door.close(0.4); },
  *play(t) {
    const { a, b, c, d } = t, { door, stack } = t.with, go = (p: typeof a, i: number): Done => { p.gait('tactical'); return p.goTo(stack[i].position, { near: 0.12 }); }; const x = go(a, 0); yield 0.35; const y = go(b, 1); yield 0.35; const z = go(c, 2); yield* t.both(x, y, z); for (const p of [a, b, c]) { p.gait(null); p.face(t.turn(90)); } yield 0.4;
    a.act('signal_stop'); yield 1.7; a.act('signal_look'); yield 2.3; a.act('count_on_fingers'); yield 2.6; yield a.act('knock', { on: door }); const s = b.act('straighten_tie'), h = c.act('fix_hair'), aside = a.goTo(t.at(0.95, 0.25), { near: 0.15 }); yield 0.7; const out = d.goTo(t.at(0.0, 0.85), { near: 0.15 }); yield aside; yield a.face(door.position); a.lookAt(d); yield out; d.lookAt(a); yield* t.both(s, h);
    d.act('welcome'); yield 2.6; const back = d.goTo(t.at(-0.3, 5.2), { near: 0.3 }); a.act('nod'); yield 1.3; const i1 = a.goTo(t.at(0.4, 4.4), { near: 0.3 }); yield 1.4; const i2 = b.goTo(t.at(-0.2, 3.9), { near: 0.3 }); yield 1.4; yield c.goTo(t.at(0.0, 2.5), { near: 0.2 }); yield c.act('close', { on: door }); yield 0.7; yield d.say('Shoes off!'); yield 0.9;
  },
});
/** The board beside the house says so every day: ESCAPED: 1 (LUNCH). */
const ESCAPED: Scene = scene({
  title: 'Escaped: one', moves: 'stack_enter vault dust_off hush sip_hot', people: 4, cast: ['police_vest', 'police_blue_shirt', 'police_patrol', 'woman_cardigan'], marks: [[2.3, -0.9, 60], [3.2, -1.0, 60], [4.1, -1.1, 60], [4.3, 1.8, 150]], most: 60, code: "yield g.people.squad([joe, ruiz, kowal], { weapon: 'pistol' }).enter(house)",
  ready(t) { const { door, sill } = t.with; door.locked = false; if (door.angle > 1) door.close(0.4); thing(t, 'cup', 'coffee_cup', t.at(3.75, 1.2, sill.position.y + 0.85 - t.spot.at.y)); },
  *play(t) {
    const { a, b, c, d } = t, { house, sill } = t.with, { cup } = t.keep, squad = t.g.people.squad([a, b, c], { leader: null, weapon: 'pistol' } as any), search = squad.enter(house), rest = cup.position.clone(); d.hold(cup); d.lookAt(b); d.act('sip_hot'); // she has seen it all from the window
    yield () => (house.roomAt?.(b.position) ?? null) !== null || search.done; d.stop(); d.reach(rest); yield 0.55; d.hold(null); (t.g.world as any).add(cup, { at: rest, solid: false }); d.reach(null); yield d.goTo(t.at(3.45, 4.2), { near: 0.2, speed: 2 }); yield d.act('vault', { on: sill });
    squad.release(a); a.peace(); a.hold(null); const finds = beside(t, function* () { yield a.goTo(t.at(4.25, 1.75), { near: 0.15, run: true }); yield a.face(t.at(2, -2)); a.act('look_around'); yield 2.2; a.stop(); a.lookAt(cup.position); a.reach(rest); yield 0.6; a.hold(cup); a.reach(null); yield 0.5; a.act('sip_hot'); yield 3; });
    yield d.act('dust_off'); d.lookAt(t.g.player as any); yield d.goTo(t.at(0.4, -0.7), { near: 0.2 }); yield d.act('hush'); d.goTo(t.at(-4.2, -0.4), { near: 0.3 }); yield finds; squad.release();
  },
});
const PUSH: Scene = scene({
  title: 'Push', moves: 'kick_in_door try_door catch_breath facepalm hand_over', people: 2, cast: ['man_denim_jacket', 'woman_blue_blouse'], marks: [[0.2, -0.2, 0], [-3.0, -0.9, -60]], most: 50, code: "yield joe.act('kick_in_door', { on: door })",
  ready(t) { const { door } = t.with; door.strength = 'never'; door.locked = true; },
  *play(t) {
    const { a, b } = t, { door } = t.with; yield a.act('kick_in_door', { on: door }); yield 0.3; yield a.act('try_door', { on: door }); b.hold('coffee_cup' as any, 'left'); const come = b.goTo(t.at(-0.95, 0.05), { near: 0.2 }); yield a.act('kick_in_door', { on: door }); yield a.goTo(t.at(0.95, -0.45), { near: 0.2 }); a.act('catch_breath', { seconds: 5 }); yield come; b.lookAt(a); yield 0.9; door.locked = false;
    yield b.goTo(t.at(0.0, 2.2), { near: 0.2, facing: a.position.clone() } as any); yield door.close(0.8); door.locked = true; a.lookAt(t.g.player as any); yield 0.5; yield a.act('facepalm'); door.locked = false; yield door.open(0.8); a.lookAt(b); yield b.goTo(t.at(0.0, 1.3), { near: 0.15 }); yield b.act('hand_over', { with: a }); a.act('sip_hot'); yield 2.5;
  },
});
const BEHIND_YOU: Scene = scene({
  title: 'Somebody is behind you', moves: 'startle look_over_shoulder creep_softly look_with_torch hand_over relief thank_you', people: 2, cast: ['guard_old', 'man_hoodie'], marks: [[-0.38, 2.2, 180], [0.35, 3.9, 180]], most: 50, code: "yield joe.act('startle')", ready(t) { light(t, { lm: 40000, kelvin: 4300, angle: 58 }, t.at(0.6, -4.4, 2.3), t.at(-0.1, 0.4, 1)); },
  *play(t) {
    const { a, b } = t, arm = a.joint('rightUpperArm') as THREE.Object3D, at = new THREE.Vector3(); torch(a, 'left'); a.gait('followed'); b.gait('softly'); b.lookAt(a); const on = a.goTo(t.at(-0.38, 0.9), { near: 0.2 }); yield 0.4; const after = b.goTo(t.at(0.35, 2.3), { near: 0.2, speed: 0.8 }); yield on; yield* t.both(after, a.act('look_over_shoulder'));
    const last = a.goTo(t.at(-0.38, -0.2), { near: 0.2 }); yield 0.4; yield* t.both(last, b.goTo(t.at(-0.45, 0.42), { near: 0.12, speed: 0.9 })); yield 0.8; // both stand still, and only one of them knows it
    a.gait(null); b.gait(null); for (let s = 0; s < 0.6; s += 1 / 60) { b.reach(arm.getWorldPosition(at)); yield; } const fright = a.act('startle', { hand: 'right' }); yield 0.25; b.reach(null); b.act('flinch'); yield fright; a.lookAt(b); yield a.goTo(t.at(0.45, -1.4), { near: 0.12, facing: b } as any); yield a.face(b); b.hold('wallet' as any); a.act('look_with_torch', { hand: 'left', seconds: 2.4 } as any); yield 1.9; // he has leapt as far as he did, and keeps his distance
    yield b.act('hand_over', { with: a }); a.lookAt(b); yield 0.3; b.lookAt(null); const off = b.goTo(t.at(0.2, 3.6), { near: 0.3 }); yield a.act('thank_you'); a.lookAt(null); yield a.face(t.g.player as any); yield a.act('relief'); yield off;
  },
});
const HOW: Scene = scene({
  title: 'How do these work?', moves: 'cuff explain nod shake_head', people: 2, cast: ['police_vest', 'man_hoodie'], marks: [[0.1, -0.7, -10], [0.3, 0.45, 170]], most: 50, code: "yield joe.act('cuff', { with: ruiz }); ruiz.cuffed = true",
  ready(t) { const { door } = t.with; door.locked = false; if (door.angle > 1) door.close(0.4); t.a.cuffed = false; t.b.cuffed = true; },
  *play(t) {
    const { a, b } = t, { door } = t.with; a.lookAt(b); b.lookAt(a); yield 0.8; yield b.say('How do these work?'); yield a.act('explain'); yield b.act('shake_head'); b.cuffed = false; b.peace(); yield 0.4; yield a.act('nod'); yield b.act('cuff', { with: a }); a.cuffed = true; yield 0.4; yield a.act('nod'); b.lookAt(null);
    yield b.goTo((door.sides as THREE.Vector3[]).slice().sort((p, q) => q.distanceTo(t.spot.at) - p.distanceTo(t.spot.at))[0]!, { near: 0.3 }); a.lookAt(door.position); yield b.act('close', { on: door }); door.locked = true; yield 0.9; yield a.goTo(t.at(-0.95, -0.25), { near: 0.15 }); yield a.face(door.position); yield 0.5; yield a.say('Hey!'); a.lookAt(t.g.player as any); yield 1.6;
  },
});
const COAT_STAND: Scene = scene({
  title: 'The new coat stand', moves: 'stand_frozen look_with_torch dust_off', people: 2, cast: ['police_detective', 'man_waistcoat'], marks: [[-1.4, 0.6, 20], [-2.1, -0.9, -90]], most: 50, code: "joe.act('stand_frozen')",
  *play(t) {
    const { a, b } = t, hand = a.joint('leftHand') as THREE.Object3D, at = new THREE.Vector3(); torch(a); b.hold('hat_fedora' as any); a.gait('softly'); yield a.goTo(t.at(0.05, 0.5), { near: 0.2 }); a.gait(null); yield a.face(t.turn(100)); a.act('look_with_torch'); yield 3.4; a.stop(); yield 0.7; a.act('stand_frozen', { loop: true }); yield 0.6; yield b.goTo(t.at(-0.45, 1.35), { near: 0.12 }); b.lookAt(a); yield b.face(a); yield 0.6; // past his nose
    for (let s = 0; s < 0.7; s += 1 / 60) { b.reach(hand.getWorldPosition(at)); yield; } const hat = b.holding('right'); b.hold(null); a.hold(hat ?? ('hat_fedora' as any), 'left'); b.reach(null); yield 0.4; yield b.act('dust_off'); b.lookAt(null); yield b.goTo(t.at(-2.1, -0.9), { near: 0.3 }); yield 0.7; a.lookAt(t.g.player as any); yield 1.8;
  },
});
const SEEN: Scene = scene({
  title: 'He has seen you', moves: 'binoculars lean_rail write', people: 1, cast: ['guard_old'], marks: [[0.2, 0.3, 0]], most: 40, code: "joe.act('binoculars')",
  *play(t) {
    const { a } = t, me = t.g.player as any; a.act('lean_rail', { seconds: 4 }); yield 3.4; a.lookAt(me); yield 0.7; yield a.face(me); yield a.act('binoculars', { seconds: 5 }); yield 1.2; yield a.act('write', { seconds: 4 }); yield 0.3; a.lookAt(me); yield 0.3; yield a.act(t.rng.chance(0.5) ? 'thumbs_up' : 'shake_head'); yield 0.5;
  },
});

// ---------------------------------------------------------------- police corner: the yard and the range
const PUMP: Scene = scene({
  title: 'At ease', moves: 'salute keep_saluting relief', people: 2, cast: ['soldier_woodland', 'soldier_olive'], marks: [[-0.4, 0.55, 0], [-2.8, -1.0, 20]], most: 46, code: "joe.act('keep_saluting')",
  *play(t) {
    const { a, b } = t, at = new THREE.Vector3(), press = function* (side: 'right' | 'left', other: boolean): Generator<any, void, any> { const hand = a.joint(`${side}Hand`) as THREE.Object3D, mine = side === 'right' ? 'left' : 'right'; for (let s = 0; s < 0.55; s += 1 / 60) { b.reach(hand.getWorldPosition(at), mine); yield; } if (other) a.act('keep_saluting', { hand: mine }); else a.stop(); for (let s = 0; s < 0.5; s += 1 / 60) { b.reach(hand.getWorldPosition(at), mine); yield; } b.reach(null, mine); yield 0.7; };
    a.lookAt(null); yield b.goTo(t.at(-0.45, -0.2), { near: 0.12 }); a.lookAt(b); b.lookAt(a); yield a.face(b); a.act('keep_saluting'); yield 0.5; yield b.act('salute'); yield 1; yield* press('right', true); yield* press('left', true); yield* press('right', true); yield 0.4; yield b.act('salute'); b.lookAt(null); const off = b.goTo(t.at(-2.4, -1.2), { near: 0.3 }); yield 1.6; a.stop(); yield a.act('relief'); yield off; b.lookAt(a); yield b.face(a); a.act('keep_saluting'); yield 1.6;
  },
});
const ROLL_CALL: Scene = scene({
  title: 'Left, left, the other left', moves: 'march tiptoe lean salute look_around whistle casual_salute look_at_watch', people: 4, cast: ['guard_old', 'soldier_woodland', 'soldier_desert', 'soldier_cap_woodland'], marks: [[0, -2.5, 0], [0, -3.4, 0], [0, -4.2, 0], [0, -5.0, 0]], most: 50, code: "joe.gait('march'); joe.goTo([0, 5])",
  *play(t) {
    const { a, b, c, d } = t, wall = 4.35; for (const p of [b, c, d]) p.lookAt(null); yield a.act('whistle'); for (const p of t.all) p.gait('march'); const lead = a.goTo(t.at(0, 1.3), { near: 0.25, speed: 0.95 }); [b, c, d].forEach((p, i) => p.goTo(t.at(0, 0.4 - i * 0.85), { speed: 0.95 }));
    const off = (p: typeof a, after: number, x: number) => beside(t, function* () { yield after; p.gait('tiptoe'); yield p.goTo(t.at(wall, x), { near: 0.25 }); p.gait(null); p.act('lean', { loop: true }); }); off(d, 0.9, -6.3); off(c, 1.7, -5.4); off(b, 2.5, -4.5); yield lead; yield 0.45; a.gait(null); yield 0.1; yield a.face(t.turn(180)); yield a.act('salute'); a.act('look_around'); yield 2.4; a.lookAt(b); b.lookAt(a); b.act('casual_salute'); yield 1.6; yield a.act('look_at_watch'); yield a.goTo(t.at(wall, -3.6), { near: 0.25 }); a.act('lean', { loop: true }); yield 2.5;
  },
});
/** One of the four in the line is made of wood, and looks where it likes. */
const ON_PARADE: Scene = scene({
  title: 'On parade', moves: 'attention salute look_closely march', people: 4, cast: ['guard_old', 'soldier_woodland', 'soldier_desert', 'soldier_cap_woodland'], marks: [[1.0, -5.0, 0], [0, -1.4, -90], [0, -2.3, -90], [0, -3.2, -90]], most: 50, code: "joe.act('attention', { loop: true })",
  ready(t) { const stand = thing(t, 'stand', 'stool_light', t.at(0, -0.4)), top = new THREE.Box3().setFromObject(stand).max.y - t.spot.at.y, duck = thing(t, 'duck', 'duck_decoy', t.at(0, -0.4, top)), o = looks(t, duck, t.at(-2, 0.8, top), 0.01); while (!o.next().done); },
  *play(t) {
    const { a, b, c, d } = t, { duck } = t.keep, front = t.at(3, -0.4), salutes = function* (p: typeof a): Generator<any, void, any> { yield a.face(p); p.act('salute'); yield a.act('salute'); p.act('attention', { loop: true }); yield 0.2; }; for (const p of [b, c, d]) p.act('attention', { loop: true });
    a.gait('march'); yield a.goTo(t.at(1.0, -3.2), { near: 0.15 }); yield* salutes(d); yield a.goTo(t.at(1.0, -1.85), { near: 0.15 }); yield a.face(t.turn(90)); a.lookAt(c); yield 0.7; a.lookAt(b); yield 0.7; a.lookAt(null); yield a.goTo(t.at(0.95, -0.4), { near: 0.12 }); yield a.face(duck.position); a.lookAt(duck.position); yield 1.5; a.lookAt(b); yield 0.9; a.lookAt(duck.position); yield a.act('look_closely');
    a.reach([duck.position.x, duck.position.y + 0.18, duck.position.z] as any); yield 0.6; yield* looks(t, duck, front, 0.9); a.reach(null); yield 0.4; yield a.say('Eyes front.'); a.act('salute'); yield 2.8; a.lookAt(null); const off = a.goTo(t.at(1.5, 0.35), { near: 0.15 }); yield 0.9; yield* looks(t, duck, t.at(1.7, 1.6), 0.8); yield off; yield 0.5; a.lookAt(duck.position); yield 0.35; yield* looks(t, duck, front, 0.16); yield 1.7; a.lookAt(null); yield a.goTo(t.at(1.3, 3.6), { near: 0.3 }); yield 0.4;
  },
});
const KETCHUP: Scene = scene({
  title: 'He cannot see blood', moves: 'drag_wounded bandage look_closely lie_unconscious get_up limp_thigh', people: 3, cast: ['nurse', 'police_patrol', 'man_dark_shirt'], marks: [[1.02, 3.11, 155], [2.5, -0.7, 15], [1.2, 2.2, 65]], most: 60, code: "yield june.act('drag_wounded', { with: joe })",
  ready(t) { thing(t, 'red', 'bottle_ketchup', t.at(0.6, 2.65, 0)); },
  *play(t) {
    const { a, b, c } = t; a.act('bandage', { with: c }); yield 7.5; b.lookAt(c); yield b.goTo(t.at(2.38, 1.43), { near: 0.2 }); yield b.face(c); b.act('look_closely'); yield 1.8; b.lookAt(null); yield b.face(t.turn(-115)); yield 0.3; yield b.act('lie_unconscious'); yield 0.8; a.lookAt(b); a.stop(); yield c.act('get_up', { speed: 1.2 }); c.lookAt(b); yield c.act('drag_wounded', { with: b }); yield 0.6; c.lookAt(a); a.lookAt(c); yield 0.8; c.act('limp_thigh'); yield 3.5;
  },
});
const POCKETS: Scene = scene({
  title: 'What he had in his pockets', moves: 'pat_down hand_over hands_behind shrug examine', people: 2, cast: ['police_patrol', 'man_dark_shirt'], marks: [[0.3, 0.05, 90], [-0.85, 0.05, 90]], most: 60, code: "yield june.act('pat_down', { with: joe })",
  *play(t) {
    const { a, b } = t, give = function* (what: string): Generator<any, void, any> { b.act('hands_behind', { seconds: 1.1 }); yield 1; b.hold(what as any, 'left'); yield b.act('hand_over', { with: a }); a.hold(null); yield 0.3; };
    yield a.act('pat_down', { with: b }); a.act('examine', { thing: 'duck_decoy' }); yield 0.3; b.lookAt(a); yield b.face(a); yield 1.6; yield b.act('shrug'); a.stop(); a.hold('duck_decoy' as any, 'left'); yield* give('wallet'); yield* give('radio'); yield* give('handcuffs_pair'); a.lookAt(t.g.player as any); yield 1; a.lookAt(b); yield b.say('The duck is mine.'); yield a.act('hand_over', { with: b }); yield 0.4; b.lookAt(null); yield b.goTo(t.at(-3.0, 0.0), { near: 0.3 }); yield 0.4;
  },
});
const DUEL: Scene = scene({
  title: 'The fastest gun in lane two', moves: 'draw finger_gun flinch ready_stance pick_up_quick look_around holster check_nails hand_in_pocket', people: 1, cast: ['police_detective'], marks: [[0, 0.05, 0]], most: 46, code: "joe.aimAt(target); yield joe.act('draw')",
  *play(t) {
    const { a } = t, { target } = t.with; a.act('ready_stance'); a.lookAt(target.position); yield 2; a.aimAt(target.position); const d = a.act('draw'); yield 0.5; a.drop('right'); yield d; a.aimAt(null); yield 0.9; yield a.act('pick_up_quick'); a.hold('pistol' as any); a.act('look_around'); yield 3; yield a.act('holster'); a.hold(null); yield 0.4; a.lookAt(target.position); yield a.face(t.turn(-25)); const f = a.act('finger_gun', { hand: 'left' }); yield 0.6; t.g.sound.play('shot_revolver' as any, { at: a.position } as any); yield 0.08; void f; yield a.act('flinch'); a.lookAt(t.g.player as any); yield a.face(t.g.player as any); a.act('check_nails', { hand: 'left' }); yield 2.2; yield a.act('hand_in_pocket', { seconds: 3 }); yield 0.3;
  },
});
/** A wooden duck looks at something: it creaks as it turns. */
function* looks(t: Take, duck: THREE.Object3D, at: THREE.Vector3, seconds = 0.7): Generator<any, void, any> {
  const bill = duck.getObjectByName('tip')?.position ?? new THREE.Vector3(1, 0, 0), from = duck.rotation.y; let by = Math.atan2(at.x - duck.position.x, at.z - duck.position.z) - Math.atan2(bill.x, bill.z) - from; by = Math.atan2(Math.sin(by), Math.cos(by)); t.g.sound.contact('scrape', 'wood', duck.position, 0.4); for (let s = 0; s < seconds; s += 1 / 60) { const f = Math.min(1, s / seconds); duck.rotation.y = from + by * f * f * (3 - 2 * f); yield; } duck.rotation.y = from + by;
}
const DUCK: Scene = scene({
  title: 'Somebody is watching', moves: 'fire_once aim look_at', people: 1, cast: ['police_blue_shirt'], marks: [[-0.5, 0.12, 0]], most: 46, code: "joe.aimAt(target); yield joe.act('fire_once')",
  ready(t) { const top = t.with.table.position.y - t.spot.at.y; const duck = thing(t, 'duck', 'duck_decoy', t.at(-1.06, 0.77, top)); const o = looks(t, duck, t.with.target.position, 0.01); while (!o.next().done); },
  *play(t) {
    const { a } = t, { target } = t.with, { duck } = t.keep, me = t.g.player as any, ahead = target.position as THREE.Vector3, shot = function* (): Generator<any, void, any> { a.aimAt(ahead); yield 1.2; a.act('fire_once'); yield 0.12; t.g.sound.play('shot_pistol' as any, { at: a.position } as any); yield 1; };
    a.hold('pistol' as any); yield* shot(); yield* shot(); a.aimAt(null); a.lookAt(null); yield 0.6; yield* looks(t, duck, a.position); yield 0.8; a.lookAt(duck.position); yield 1.6; // it does not stir
    a.reach([duck.position.x, duck.position.y + 0.16, duck.position.z] as any, 'right'); yield 0.7; yield* looks(t, duck, ahead, 0.9); a.reach(null, 'right'); a.lookAt(null); yield 0.6; a.aimAt(ahead); yield 1.3; yield* looks(t, duck, a.position, 1.1); yield 0.3; a.aimAt(null); a.lookAt(duck.position); yield 1.8;
    a.lookAt(me); const round = a.face(me); yield 0.5; yield* looks(t, duck, me.position, 0.8); yield round; yield 2.2; // both of them
  },
});

// ---------------------------------------------------------------- police corner: walls to be behind
const PLAN: Scene = scene({
  title: 'The plan', moves: 'signal_look signal_gather signal_down signal_go who_me thumbs_up hand_over shrug', people: 2, cast: ['police_vest', 'police_patrol'], marks: [[-0.35, 0.15, 0], [0.75, 0.15, 0]], most: 60, code: "joe.act('signal_look')",
  *play(t) {
    const { a, b } = t; a.crouch = true; b.crouch = true; yield 0.8; a.lookAt(b); b.lookAt(a); a.act('signal_look'); yield 2.3; a.act('signal_gather'); yield 2.3; a.act('signal_down'); yield 2.2; yield b.act('who_me'); a.act('signal_go'); yield 1.8; yield b.act('thumbs_up'); b.crouch = false; yield 0.7; b.lookAt(null); yield b.goTo(t.at(-3.1, 0.1), { near: 0.3 }); yield 1.2; b.hold('coffee_cup' as any); yield b.goTo(t.at(-1.2, -0.1), { near: 0.2 }); a.crouch = false; a.lookAt(b); yield 0.6; yield b.act('hand_over', { with: a }); a.lookAt(t.g.player as any); yield a.act('shrug'); yield 0.4; a.act('sip_hot', { hand: a.holding('left') ? 'left' : 'right' }); yield 2;
  },
});
const DIES_LONG: Scene = scene({
  title: 'He takes his time', moves: 'crawl_wounded hit_body stagger point_at_you collapse get_up_front look_at_watch yawn clap_slow', people: 2, cast: ['man_dark_shirt', 'police_detective'], marks: [[0.45, -0.1, 100], [-2.0, 0.3, -80]], most: 60, code: "yield joe.act('crawl_wounded')",
  *play(t) {
    const { a, b } = t, me = t.g.player as any; b.hold('pistol' as any); b.aimAt(a); a.lookAt(b); yield 1.2; b.act('fire_once'); yield 0.15; t.g.sound.play('shot_pistol' as any, { at: b.position } as any); yield a.act('hit_body'); b.aimAt(null); a.act('stagger', { seconds: 3 }); yield 1.8; yield a.act('point_at_you'); yield a.act('collapse'); yield 1.2; yield b.act('look_at_watch'); yield a.act('get_up_front', { speed: 1.3 }); a.act('stagger', { seconds: 2.5 }); yield a.face(b); yield 1.4; b.act('yawn'); yield a.act('crawl_wounded'); yield 1; b.lookAt(a); b.act('clap_slow', { seconds: 4 }); yield 1.6; a.lookAt(me); yield a.say('Too much?'); yield 0.8;
  },
});
const ROOM_SERVICE: Scene = scene({
  title: 'Room service', moves: 'crawl_under_fire hand_over eat_sandwich shrug', people: 2, cast: ['soldier_cap_woodland', 'soldier_desert'], marks: [[-0.55, 0.3, 135], [3.2, -1.55, 80]], most: 60, code: "yield joe.act('crawl_under_fire')",
  *play(t) {
    const { a, b } = t; a.hold('coffee_cup' as any); a.act('sip_hot'); yield 1.2; const x = b.act('crawl_under_fire'); yield 2; a.lookAt(b); yield x; a.hold(null); b.lookAt(a); yield b.face(a); b.hold('sandwich' as any, 'left'); yield b.act('hand_over', { with: a }); a.act('eat_sandwich'); a.face(t.turn(140)); yield 1.9; b.lookAt(null); yield b.act('look_around'); a.lookAt(b); yield b.act('shrug'); b.gait('pockets'); yield b.goTo(t.at(2.8, -1.3), { near: 0.3 }); b.gait(null); yield 0.4;
  },
});

// ---------------------------------------------------------------- Route 9: at the window of a car
/** She takes him for somebody else, and he is too polite to say so. */
const COFFEE: Scene = scene({
  title: 'One coffee, please', moves: 'talk_at_window hand_through_window salute', people: 2, cast: ['police_patrol', 'woman_long_hair'], marks: [[-2.6, -0.9, -60], [0.6, 0.2, 0]], most: 70, stays: true, code: "yield joe.act('hand_through_window', { with: june, thing: 'coffee_cup' })",
  ready(t) { const { car } = t.with; t.b.ride(car); car.door('driver').wind(0); },
  *play(t) {
    const { a, b } = t, { car } = t.with; yield b.ride(car); yield a.act('talk_at_window', { with: b }); yield 0.3; yield a.say('Good afternoon. Your papers, please.'); yield 0.5; yield b.say('One coffee, please.'); yield 0.9; a.lookAt(t.g.player as any); yield 1.3; a.lookAt(b); yield b.say('With milk.'); yield 0.7;
    a.stop(); yield 1.1; yield a.goTo(t.at(-3.3, -0.5), { near: 0.3 }); a.hold('coffee_cup' as any); yield 0.4; yield a.act('talk_at_window', { with: b }); yield a.act('hand_through_window', { with: b }); yield 0.5; yield b.act('hand_through_window', { with: a, thing: 'banknote' }); yield 0.3; yield b.say('Keep the change.'); a.stop(); yield 1.2; a.lookAt(t.g.player as any); yield a.face(t.g.player as any); yield 0.9; a.hold(null); yield a.act('salute'); yield 0.5;
  },
});
/** She has lost her way and gives him the map. It is not the map. */
const NOT_THE_MAP: Scene = scene({
  title: 'That is not the map', moves: 'talk_at_window hand_through_window read_paper flinch thumbs_up', people: 2, cast: ['man_feed_cap', 'woman_parka'], marks: [[-2.4, 1.6, 60], [0.6, 0.2, 0]], most: 60, stays: true, code: "yield june.act('hand_through_window', { with: joe, thing: 'newspaper_folded' })",
  ready(t) { const { car } = t.with; t.b.ride(car); for (const d of car.doors) if (d.isOpen) d.close(0.4); car.door('driver').wind(0); },
  *play(t) {
    const { a, b } = t, { car } = t.with; yield b.ride(car); yield a.act('talk_at_window', { with: b }); yield 3.4; yield b.act('hand_through_window', { with: a, thing: 'newspaper_folded' }); a.stop(); yield 1.1; a.lookAt(null); yield a.face(t.turn(125)); a.hold(null, 'left'); a.hold(null); a.act('read_paper', { seconds: 30 }); b.lookAt(a); yield 5.6; car.horn(0.5); yield 0.12; a.stop(); a.act('flinch'); yield 1.1;
    a.hold('newspaper_folded' as any); a.lookAt(b); yield a.act('hand_through_window', { with: b }); yield 0.5; yield b.say('And the way?'); a.lookAt(t.g.player as any); yield 1; a.lookAt(b); yield a.act('thumbs_up'); yield 0.6;
  },
});

/** By the spot where they play, in the order they come. */
export const FIGHT: Record<string, readonly Scene[]> = {
  free_stairs: [QUICK_WAY],
  railing: [LOADED], crash_mats: [SMALL_STEP, OWN_STUNTS], ring: [CLINCH, LEARNED], stunt_mat: [EXERCISES], breakaway_bar: [ONE_DRINKS], box_fall: [LUNCH], ring_corner: [TWO_ROUNDS], padded_wall: [CUSHIONED, BANG],
  raid_door: [MANNERS, ESCAPED], kick_door: [PUSH], dark_corridor: [BEHIND_YOU], arrest_room: [HOW], search_room: [COAT_STAND], catwalk: [SEEN], flag: [PUMP], drill_yard: [ROLL_CALL, ON_PARADE], first_aid: [KETCHUP], frisk_car: [POCKETS], range2: [DUEL], range: [DUCK], cover_wall: [PLAN], cover_car: [DIES_LONG], sandbags: [ROOM_SERVICE], traffic_stop: [COFFEE], kerb_sedan: [NOT_THE_MAP],
};
