import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * The street, where everybody is on his way somewhere, and what there is on the lot to walk on, over, under and against. Some of them turn up again and again: the man who has seen the camera, and the voice with the megaphone, who has never yet been satisfied.
 */
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), you = (t: Take): any => t.g.player;
/** Where a mark of the spot lies in the world. */
const place = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(V(0, 0, 0));
/** Metres somebody has got ahead of the middle of the spot. */
const ahead = (t: Take, p: Person): number => { const h = (t.spot.facing * Math.PI) / 180; return (p.position.x - t.spot.at.x) * Math.sin(h) - (p.position.z - t.spot.at.z) * Math.cos(h); };
const near = (p: Person, q: { x: number; z: number }): number => Math.hypot(p.position.x - q.x, p.position.z - q.z);
/** The voice of the lot: somebody with a megaphone, whom nobody has ever seen. */
const voice = (t: Take, text: string): any => t.g.sound.speak(text, { voice: 'man_gravel', radio: 'megaphone', at: t.at(-7, -7, 3), name: 'Megaphone' } as any);
/** A thing that this spot keeps from take to take. */
const thing = (t: Take, name: string, id: string, at: THREE.Vector3): THREE.Object3D => (t.keep[name] ??= t.prop(id, { at: at.toArray() }));
/** On the other side of the door, so far behind it. */
const beyond = (t: Take, far: number): THREE.Vector3 => { const d = t.with.door, n = d.frame.into.clone().setY(0).normalize(), p = d.position.clone().setY(t.spot.at.y), side = Math.sign((t.spot.at.x - p.x) * n.x + (t.spot.at.z - p.z) * n.z) || 1; return p.addScaledVector(n, -side * far); };

// ---------------------------------------------------------------------------------------------- the street, where the sun is
/** Walks past like anybody, sees that somebody is filming, and comes past again, and again: every time a little more like somebody one ought to film. */
const FAMOUS: Scene = {
  title: 'He has seen the camera', moves: 'walk_cool walk_strut trip bow_grand', people: 1, cast: ['man_checked_shirt'], marks: [[0, -4.6]], most: 60, code: "joe.gait('strut'); joe.goTo([0, 5])",
  *play(t) {
    const { a } = t, one = t.at(0, -3.4), two = t.at(0, 2.4), sees = function* (from: number, long: number): Generator<any, void, any> { yield () => ahead(t, a) > from; a.lookAt(you(t)); yield long; a.lookAt(null); };
    let way = a.goTo(t.at(0, 3.4)); yield* sees(-1.1, 0.8); yield () => ahead(t, a) > 1.2 || way.done; a.stop(); yield 0.5; a.lookAt(you(t)); yield 0.9; a.lookAt(null); a.gait('rushed'); yield a.goTo(one);
    a.gait('cool'); way = a.goTo(two); yield* sees(-1.4, 1.1); yield way; a.gait('rushed'); yield a.goTo(one); a.gait('strut'); way = a.goTo(two); yield* sees(-1.6, 1.5); a.gait(null); yield a.act('trip'); yield 0.4; a.lookAt(you(t)); yield a.face(you(t).position); yield 0.7; yield a.act('bow_grand'); a.lookAt(null);
  },
};
/** Two come towards each other, and both step aside to the same side. Three times. There is only one way out. */
const PAVEMENT: Scene = {
  title: 'Excuse me', moves: 'whirl_round step_sideways chuckle', people: 2, cast: [null, 'woman_brown_jacket'], marks: [[0, -4.6], [0, 4.6, 180]], code: "yield joe.act('whirl_round', { with: june })",
  *play(t) {
    const { a, b } = t, x = a.goTo(t.at(0, -0.62), { near: 0.1 }); yield b.goTo(t.at(0, 0.62), { near: 0.1 }); yield x; a.lookAt(b); b.lookAt(a);
    for (const side of [0.42, -0.42, 0.42]) { const p = a.goTo(t.at(side, -0.62), { facing: b, near: 0.08 } as any); yield 0.12; yield b.goTo(t.at(side, 0.62), { facing: a, near: 0.08 } as any); yield p; yield 0.1; }
    yield 0.35; yield b.act('chuckle'); yield a.act('whirl_round', { with: b }); a.lookAt(null); b.lookAt(null); const p = a.goTo(t.at(0, 4.6)); yield b.goTo(t.at(0, -4.6)); yield p;
  },
};
/** She carries a suitcase, and he will not have it. */
const LET_ME: Scene = {
  title: 'Let me', moves: 'carry_heavy_suitcase carry_suitcase put_down_suitcase lift_suitcase aching_back', people: 2, cast: [null, 'woman_brown_jacket'], marks: [[0.1, 4.4, 180], [0, -4.8]], most: 60,
  ready(t) { const o = thing(t, 'bag', 'suitcase', t.at(-0.3, -4.8)); t.b.hold(o); },
  *play(t) {
    const { a, b } = t, bag = t.keep.bag; b.gait('suitcase'); const x = b.goTo(t.at(0, -1.6), { near: 0.15 }); yield 1.1; const y = a.goTo(t.at(0.1, -0.2), { near: 0.15 }); a.lookAt(b); yield x; b.gait(null); yield b.act('put_down_suitcase'); b.act('wipe_brow'); yield y; b.lookAt(a); yield 0.4; yield a.say('Let me.');
    b.goTo(t.at(0.95, -1.5), { facing: a } as any); yield a.act('lift_suitcase', { on: bag }); a.lookAt(null); a.gait('heavy_suitcase'); const go = a.goTo(t.at(0, 1.6), { near: 0.2 }); yield 1.6; b.lookAt(a); b.goTo(t.at(0.75, 0.6)); yield go; a.gait(null); yield a.act('put_down_suitcase'); a.act('aching_back'); yield 1.6;
    yield b.act('lift_suitcase', { on: bag }); b.lookAt(null); b.gait('suitcase'); const off = b.goTo(t.at(0, 5.4)); yield 1; a.lookAt(b); yield 1.4; a.lookAt(you(t)); yield 0.5; yield a.act('shrug'); a.lookAt(null); yield off;
  },
};

/** The hotel is six feet deep, and yet one gets anywhere with it. */
const LIFT: Scene = {
  title: 'Going up', moves: 'carry_suitcase use look_up open_door walk_looking_up', people: 3, cast: ['man_denim_jacket', 'woman_long_hair', 'man_heavy_coat'], marks: [[3.9, -0.6, 90], [-0.75, 2.45, 180], [0.75, 2.5, 180]], most: 60, code: "joe.act('look_up', { seconds: 3 })",
  ready(t) { const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); t.a.hold(thing(t, 'bag', 'suitcase', t.at(3.6, -0.6))); },
  *play(t) {
    const { a, b, c } = t, d = t.with.door, g = t.g as any, up = t.at(0, 0.9, 2.5), out = t.at(0, -1.6, 2.4); a.gait('suitcase'); yield a.goTo(t.at(0.62, -0.1), { near: 0.12 }); a.gait(null); yield a.face(t.turn(-12)); yield a.act('use'); a.lookAt(up); yield 2.2; g.sound.play('elevator', { at: d }); yield 1.4; yield d.open(1.1); a.lookAt(b); yield 0.7; a.lookAt(null);
    yield a.goTo(t.at(0, 2.3), { near: 0.12 }); yield a.face(t.turn(180)); b.lookAt(out); a.lookAt(out); c.lookAt(out); yield 0.5; yield d.close(1.1); yield 2.6; g.sound.play('elevator', { at: d }); yield 1.4; yield d.open(1.1); for (const p of [a, b, c]) p.lookAt(null); yield 0.4;
    a.gait('suitcase'); const x = a.goTo(t.at(0.4, -1.1)); yield 1.4; const y = b.goTo(t.at(-3.6, -0.4)); yield 1.3; const z = c.goTo(t.at(4.2, -0.3)); yield x; a.gait(null); a.act('look_up', { seconds: 1.6 }); yield 1.8; a.lookAt(you(t)); yield 0.3; yield a.act('thumbs_up'); a.lookAt(null); yield y; yield z;
  },
};
/** She has been told to lean on a wall. There are many ways to do it. */
const CASUAL: Scene = {
  title: 'More casual', moves: 'lean arms_folded hands_in_pockets tip_back', people: 1, cast: ['woman_brown_jacket'], marks: [[0.45, -0.1]], most: 50,
  *play(t) {
    const { a } = t; yield voice(t, 'Lean on the wall, please.'); const l = a.act('lean', { seconds: 40 }); yield 2.2; a.lookAt(you(t)); yield 0.8; yield voice(t, 'More casual.'); a.lookAt(null); a.act('arms_folded', { seconds: 30 }); yield 1.8; a.lookAt(you(t)); yield 0.5; yield voice(t, 'More.'); a.lookAt(null); a.act('hands_in_pockets', { seconds: 30 }); yield 1.7; a.lookAt(you(t)); yield 0.6; yield voice(t, 'Perfect. And now without the wall.'); void l;
    yield 0.9; a.lookAt(null); a.stop(); yield a.goTo(t.at(0.2, 0.7), { near: 0.12 }); yield a.face(t.turn(0)); a.lookAt(you(t)); yield 0.6; yield a.act('tip_back'); yield 1.1; a.lookAt(null);
  },
};
/** He only stops to tie his shoe. */
const LINE: Scene = {
  title: 'There is a line', moves: 'tie_shoe lean_and_look look_at_watch wait', people: 3, cast: ['man_checked_shirt', 'woman_wool_coat', 'man_heavy_coat'], marks: [[4.6, -0.4, 90], [-5.2, -0.6, -90], [-6.6, -0.4, -90]], most: 50,
  *play(t) {
    const { a, b, c } = t; const x = b.goTo(t.at(-0.95, -0.42), { near: 0.12 }); const y = c.goTo(t.at(-1.95, -0.72), { near: 0.12 }); yield a.goTo(t.at(0.05, -0.05), { near: 0.12 }); yield a.face(t.turn(0)); const tie = a.act('tie_shoe'); yield x; b.face(t.turn(68)); yield y; c.face(t.turn(72)); yield tie; yield 0.3;
    a.lookAt(b); yield 0.6; yield a.face(b.position); a.lookAt(c); yield 1.1; b.lookAt(a); yield 0.4; b.lookAt(null); a.lookAt(null); yield a.face(t.turn(0)); a.lookAt(place(t.with.window).setY(t.spot.at.y + 1.5)); yield 1.5; yield a.act('look_at_watch'); a.act('wait', { seconds: 6 }); yield 0.7; yield c.act('lean_and_look'); b.act('look_at_watch'); yield 2; c.act('wait', { seconds: 4 }); yield 2;
  },
};
/** One runs, one runs after him. There is a wall. */
const CHASE: Scene = {
  title: 'A pause in the chase', moves: 'climb_fence catch_breath hand_on_shoulder run walk_together', people: 2, cast: ['man_hoodie', 'police_patrol'], marks: [[0.35, -7.4], [0.1, -9.4]], most: 60, code: "yield joe.act('climb_fence', { on: wall })",
  *play(t) {
    const { a, b } = t, { fence } = t.with, over = a.act('climb_fence', { on: fence }); yield 0.9; const x = b.goTo(t.at(0.75, -0.5), { run: true, near: 0.2 }); yield x; b.lookAt(place(t.with.top)); yield 0.9; yield over; b.lookAt(null); b.act('catch_breath', { seconds: 9 }); yield 3; void 0;
    yield a.act('climb_fence', { on: fence }); yield 0.3; yield a.act('hand_on_shoulder', { with: b }); b.lookAt(a); a.lookAt(b); yield a.say('You all right?'); yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null); yield a.act('walk_together', { with: b, to: t.at(0.3, -6.2) });
  },
};
/** Somebody has thrown away the best film they ever made. Nobody must know that she knows. */
const REEL: Scene = {
  title: 'Reel four', moves: 'glance_about rummage examine walk_proud', people: 1, cast: ['woman_skirt_suit'], marks: [[-2.6, -0.9, 60]], most: 50,
  ready(t) { const o = thing(t, 'reel', 'film_reel', t.at(0, 1.35, 1.0)); if (!(o as any).parent?.isScene) t.a.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(0.05, 1.3, 1.12)); o.rotation.set(0.5, 0.4, 0); },
  *play(t) {
    const { a } = t; yield a.goTo(t.at(0, 0.1), { near: 0.12 }); a.act('glance_about', { seconds: 2.6 }); yield 2.7; yield a.act('pick_up', { on: t.keep.reel }); yield a.act('examine'); a.lookAt(you(t)); yield 0.8; a.lookAt(null); a.gait('proud'); yield a.goTo(t.at(-2.4, -1.2)); a.gait(null);
  },
};
/** He has come to see the sights, and they are all up there. */
const TOURIST: Scene = {
  title: 'Mind the lamp', moves: 'walk_looking_up hit_head no_harm tip_hat', people: 1, cast: ['man_checked_shirt'], marks: [[-4.0, -0.6, -110]], most: 40, code: "joe.gait('looking_up'); joe.goTo([0, 3])",
  *play(t) {
    const { a } = t, post = place(t.with.post), side = post.clone().sub(a.position).setY(0).normalize(); a.gait('looking_up'); yield a.goTo(post.clone().addScaledVector(side, -0.42), { near: 0.1 }); a.gait(null); yield a.act('hit_head'); a.lookAt(post.clone().setY(t.spot.at.y + 1.7)); yield 0.8; yield a.say('Oh. I beg your pardon.', { act: 'no_harm' } as any); yield 0.3; a.lookAt(null);
  },
};
/** She has all the time in the world. They have a mirror each. */
const GLASS: Scene = {
  title: 'Both sides of the glass', moves: 'wash_window wipe_window knock point_at thumbs_up', people: 2, cast: ['grandfather', 'woman_cardigan'], marks: [[0.3, -0.1], [-0.6, 1.75, 180]], most: 60,
  *play(t) {
    const { a, b } = t, pane = t.with.window as THREE.Object3D, spot = t.at(0.05, 0.86, 1.45), back = (t.keep.back ??= Object.assign(new THREE.Object3D(), { userData: { size: pane.userData.size } })) as THREE.Object3D; back.position.copy(pane.position).add(V(0, 0, -0.08)); back.rotation.y = pane.rotation.y + Math.PI; back.updateMatrixWorld(true);
    b.act('read_paper', { seconds: 60 }); yield a.act('wipe_window', { on: pane, seconds: 4 }); a.lookAt(spot); yield a.act('look_closely', { seconds: 2.4 }); yield a.act('wipe_window', { on: pane, seconds: 2.4 }); yield 0.4; yield a.act('knock', { on: pane }); b.lookAt(a); a.lookAt(b); yield 0.7; yield a.pointAt(spot, { seconds: 1.5 });
    b.stop(); b.lookAt(spot); const x = b.act('wash_window', { on: back }); yield 1.2; a.lookAt(b); const y = a.act('wipe_window', { on: pane }); yield x; yield y; b.lookAt(a); a.lookAt(b); yield 0.5; const z = a.act('thumbs_up'); yield 0.6; yield b.act('thumbs_up'); yield z; a.lookAt(null); b.lookAt(null);
  },
};
/** He has had enough. He has not had enough. */
const HAT: Scene = {
  title: 'You forgot something', moves: 'stagger_along hand_over bow_grand hold_door', people: 2, cast: ['man_heavy_coat', 'woman_wool_coat'], marks: [[0, 2.6, 180], [-0.3, 3.6, 180]], most: 60,
  ready(t) { const d = t.with.door; if (!d) return; d.locked = false; if (d.angle > 1) d.close(0.4); const o = thing(t, 'hat', 'hat_fedora', t.at(0.9, 2.6)); t.a.hold(null, 'right'); t.b.hold(o); },
  *play(t) {
    const { a, b } = t, d = t.with.door; if (!d) return; a.gait('drunk'); yield a.goTo(t.at(0, 0.1), { near: 0.3 }); a.gait(null); a.act('sway_drunk'); yield 1.6; const x = b.goTo(t.at(0.25, 0.75), { near: 0.2 }); yield x; b.lookAt(a); yield b.say('You forgot something.'); void 0; yield b.act('hand_over', { with: a }); yield 0.3; yield a.act('bow_grand');
  },
};
/** Somebody is round the corner. Now they are two. */
const SPIES: Scene = {
  title: 'What are we looking at?', moves: 'peek tiptoe tap_shoulder jump_with_fright hush', people: 2, cast: ['man_denim_jacket', 'woman_brown_jacket'], marks: [[0, 0], [2.6, -4.2, 20]], most: 40,
  *play(t) {
    const { a, b } = t; yield a.act('peek'); b.gait('tiptoe'); const x = b.goTo(t.at(0.35, -0.95), { near: 0.12 }); yield a.act('peek'); yield x; b.gait(null); b.lookAt(t.with.beyond); yield b.act('lean_and_look'); yield b.act('tap_shoulder', { with: a }); a.lookAt(b); yield b.say('What are we looking at?'); yield a.act('hush'); a.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the street, where the shade is
/** Line 9 comes when it comes. */
const TUESDAY: Scene = {
  title: 'Since Tuesday', moves: 'run_tired catch_breath watch_stopped sit_out_of_breath read_paper', people: 2, cast: ['grandfather', 'woman_cardigan'], marks: [[1.6, -0.1], [-6.2, 0.3, 90]], most: 60, code: "yield joe.act('watch_stopped')",
  *play(t) {
    const { a, b } = t, { seat, seat2 } = t.with; yield a.sit(seat); a.act('read_paper', { seconds: 40 }); yield 0.8; b.gait('run_tired'); yield b.goTo(t.at(-1.1, 0.1), { run: true, near: 0.2 }); b.gait(null); b.act('catch_breath', { seconds: 2.2 }); yield 2.6; b.lookAt(a); a.lookAt(b); yield b.say('Has it gone?'); yield 0.3; yield a.say('Not since I have been here.'); yield b.act('relief');
    yield b.sit(seat2); a.lookAt(null); b.lookAt(null); yield 1.6; b.lookAt(a); yield b.say('And how long is that?'); a.act('watch_stopped'); yield 3.2; a.lookAt(b); yield a.say('Tuesday.'); a.lookAt(null); b.lookAt(null); yield 1.2; const road = place(t.with.from).setY(1.5); b.lookAt(road); yield 0.5; a.lookAt(road); yield 2.4; a.lookAt(null); b.lookAt(null);
  },
};
/** He has lost something, and somebody is after him. */
const DROPPED: Scene = {
  title: 'You dropped this', moves: 'pick_up_quick walk_followed run_panicked surrender hand_over relief', people: 2, cast: ['man_denim_jacket', 'man_heavy_coat'], marks: [[0, 7.6, 180], [0.35, 4.2, 100]], most: 60,
  ready(t) { const o = thing(t, 'wallet', 'wallet', t.at(0.05, 7.4)); for (const p of [t.a, t.b]) { p.hold(null, 'right'); p.hold(null, 'left'); } t.g.scene.add(o); o.position.copy(t.at(0.05, 4.9, 0.02)); o.rotation.set(0, 0.6, 0); o.visible = false; },
  *play(t) {
    const { a, b } = t, o = t.keep.wallet as THREE.Object3D; const way = a.goTo(t.at(0, 1.4), { near: 0.2 }); yield () => ahead(t, a) < 5.1 || way.done; o.visible = true; (t.g as any).sound.contact('drop', 'cloth', o.position, 0.5); yield 0.5; b.lookAt(o); yield 0.5; yield b.act('pick_up_quick', { on: o }); b.lookAt(a); yield 0.3; const come = b.goTo(t.at(0.05, 3.0), { near: 0.2, speed: 1.9 }); yield 0.9;
    a.lookAt(b); yield 0.6; a.lookAt(null); a.gait('followed'); yield come; b.act('raise_hand', { seconds: 1.6 }); const go = a.goTo(t.at(0, -4.6)); yield 0.9; b.gait('rushed'); const go2 = b.goTo(t.at(0.05, -2.2)); yield 1.6; a.lookAt(b); yield 0.7; a.lookAt(null); a.gait('panic'); a.goTo(t.at(0, -9), { run: true }); yield 1.2; void go; void go2; b.gait(null); yield b.goTo(t.at(0.05, -7.4), { run: true });
    a.stop(); a.gait(null); yield a.face(b.position); a.act('surrender'); a.lookAt(b); yield b.goTo(a, { near: 1 }); b.lookAt(a); yield 0.8; yield b.say('You dropped this.'); a.stop(); yield b.act('hand_over', { with: a }); yield a.act('relief');
  },
};
/** It rings, and nobody is there but him. And you. */
const FOR_YOU: Scene = {
  title: 'It is for you', moves: 'phone_listen answer_phone shrug', people: 1, cast: ['man_checked_shirt'], marks: [[4.6, -0.4, 90]], most: 50,
  *play(t) {
    const { a } = t, g = t.g as any, phone = t.with.phone as THREE.Object3D, box = place(phone), way = a.goTo(t.at(-3.4, -0.4)); yield () => ahead(t, a) > 9 || way.done || near(a, box) < 3.2; const ring = g.sound.play('phone_ring_old', { at: box }); try {
      yield () => near(a, box) < 1.5 || way.done; a.lookAt(box); yield 0.5; a.stop(); yield 1.1; a.lookAt(you(t)); yield 1; a.lookAt(box); yield 0.4; const h = a.act('answer_phone', { on: phone }); yield () => near(a, box) < 0.9 || h.done; yield 0.8; } finally { ring.stop(0.05); }
    yield 2.4; a.lookAt(you(t)); yield 0.6; yield a.say('It is for you.');
  },
};
/** One does a good deed. Nobody has asked her. */
const GOOD_DEED: Scene = {
  title: 'A good deed', moves: 'lead_by_arm walk_stick walk_rushed scratch_head', people: 2, cast: ['man_denim_jacket', 'woman_wool_coat'], marks: [[3.8, -5.0, -90], [-0.2, -4.6]], most: 70,
  ready(t) { if (!t.b.holding('right')) t.b.hold('walking_stick'); },
  *play(t) {
    const { a, b } = t, over = t.at(0, 4.5); b.act('look_both_ways'); yield a.goTo(t.at(0.9, -4.6), { near: 0.2 }); a.lookAt(b); b.lookAt(a); yield 0.4; yield a.say('Allow me.'); yield a.act('lead_by_arm', { with: b, to: over }); b.lookAt(a); a.lookAt(b); yield 0.5; const n = a.act('thumbs_up'); yield 1.3; b.lookAt(t.at(0, -4.6, 1.2)); yield 0.9; void n;
    yield b.say('I was waiting for the bus.'); b.lookAt(null); b.gait('rushed'); const x = b.goTo(t.at(-0.2, -4.6), { near: 0.2 }); yield 1.1; a.lookAt(b); yield 1; yield a.act('scratch_head'); yield x; b.gait(null); a.lookAt(null);
  },
};
export const GOING: Record<string, readonly Scene[]> = {
  sunny_pavement: [FAMOUS, PAVEMENT, LET_ME], hotel_door: [LIFT], brick_wall: [CASUAL], cinema: [LINE], alley_wall: [CHASE], dumpster: [REEL], lamp_post: [TOURIST], shop_window: [GLASS], bar_door: [HAT], street_corner: [SPIES],
  bus_stop: [TUESDAY], shady_pavement: [DROPPED], phone_box: [FOR_YOU], crossing: [GOOD_DEED],
};
