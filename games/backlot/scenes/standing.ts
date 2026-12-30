import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Whoever waits, and there is nobody at a film studio who does not: at the gate, on the road that leads into a painting, on the grandstand, and upstairs in the house. Some of them turn up at several places: the man who is looking for Stage 5 (there is none), the burglar
 * in his first film, and the two hundred who are paid to be amazed.
 */
/** Several people at once, each in his own time: `yield together(t, this_one(), that_one())` goes on when all of them are through. */
const together = (t: Take, ...all: Generator<any, void, any>[]): (() => boolean) => {
  const left = all.map((go) => ({ go, what: null as any, until: 0 })); return () => { for (const q of [...left]) for (;;) { const w = q.what; if (typeof w === 'number' ? t.g.time < q.until : w && (typeof w === 'function' ? !w() : !w.done)) break; const r = q.go.next(); if (r.done) { left.splice(left.indexOf(q), 1); break; } q.what = r.value; if (typeof r.value === 'number') q.until = t.g.time + r.value; } return !left.length; };
};
const you = (t: Take): any => t.g.player, V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------------------------- the gate
/** ALL VISITORS SMILE AT THE GUARD, it says above him, and he waits for it. */
const SMILE: Scene = {
  title: 'Smile at the guard', moves: 'stop look_closely salute', people: 1, cast: ['guard_old', 'guard_woman'], code: "joe.lookAt(g.player)", marks: [[0, 0]],
  *play(t) {
    const joe = t.a, sign = t.with.booth.position.clone().setY(t.spot.at.y + 2.4); yield joe.face(you(t).position); joe.lookAt(you(t)); yield 0.4; yield joe.act('stop'); yield joe.pointAt(sign, { seconds: 1.4 }); joe.lookAt(you(t)); yield joe.face(you(t).position); yield 1.7;
    yield joe.act('look_closely', { seconds: 3.6 }); yield 0.5; yield joe.say('Good enough.'); yield joe.act('salute'); joe.lookAt(null); yield 0.5;
  },
};
/** Two guards talk by radio, back to back. */
const COPY: Scene = {
  title: 'Do you copy?', moves: 'radio nod', people: 2, cast: ['guard_old', 'guard_woman'], marks: [[0.8, 0, -80], [-0.8, 0, 80]], code: "joe.say('Do you copy?', { radio: true })",
  *play(t) {
    const { a, b } = t; a.act('radio'); yield 0.7; yield a.say('Gate one to gate two. Do you copy?', { radio: true }); yield 0.4; b.act('radio'); yield 0.7; yield b.say('Loud and clear. Where are you?', { radio: true }); yield 0.3; a.act('radio'); yield 0.6; yield a.say('At the gate.', { radio: true }); yield 0.9;
    const x = a.face(b.position); yield 0.35; yield b.face(a.position); yield x; a.lookAt(b); b.lookAt(a); yield 1.1; a.act('nod'); yield 0.6; yield b.act('nod'); yield b.say('Quiet day.'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** He is used to signing things. */
const AUTOGRAPH: Scene = {
  title: 'Sign here, please', moves: 'hand_over write stand_proud', people: 2, cast: ['guard_woman', 'man_sports_jacket'], marks: [[-1.0, 0.1, -75], [1.7, -1.9, 30]], code: "yield june.act('hand_over', { with: joe })",
  ready(t) { const o = (t.keep.list ??= t.prop('clipboard', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'left'); t.b.hold(null, 'left'); t.b.hold(null, 'right'); },
  *play(t) {
    const { a, b } = t, o = t.keep.list; yield b.goTo(t.at(0.15, -0.15), { near: 0.15 }); a.lookAt(b); b.lookAt(a); yield b.face(a.position); a.say('Sign here, please.'); yield 0.5; yield a.act('hand_over', { with: b }); b.hold(null, 'right'); b.hold(o, 'left'); b.lookAt(null);
    yield b.act('write', { seconds: 5 }); b.lookAt(a); yield b.act('hand_over', { with: a }); a.hold(null, 'right'); a.hold(o, 'left'); a.lookAt(o); b.act('stand_proud', { seconds: 7 }); yield 1.9; a.lookAt(b); yield 0.6; yield a.say('This is the lunch list.'); yield 1.5; b.lookAt(a); yield b.say('Then the soup.'); yield a.act('nod');
  },
};
/** He goes where he is sent, and comes to where he was. */
const STAGE_5: Scene = {
  title: 'Where is Stage 5?', moves: 'look_closely point', people: 2, cast: ['man_grey_jacket', 'woman_leather_jacket'], marks: [[0.2, 0.15], [3.4, -0.9, 60]], code: 'joe.pointAt([-4, 1, -4], { seconds: 2 })',
  *play(t) {
    const { a, b } = t, board = t.with.board, left = t.at(5, 1.2, 1.4), right = t.at(-5, 1.2, 1.4); a.lookAt(board); yield a.act('look_closely', { seconds: 3 }); const x = b.goTo(t.at(1.15, -0.55), { near: 0.2 }); yield a.act('scratch_head'); yield x;
    a.face(b.position); a.lookAt(b); b.lookAt(a); yield a.say('Stage 5?'); yield b.pointAt(left, { seconds: 1.5 }); a.act('nod'); yield 0.8;
    yield a.goTo(t.at(2.5, 1.5)); b.lookAt(null); yield a.goTo(t.at(2.0, 2.6)); yield a.goTo(t.at(-1.9, 2.6)); b.lookAt(t.at(-2, 0.6, 1.5)); yield a.goTo(t.at(-1.5, 0.6)); yield a.goTo(t.at(-0.1, -0.3), { near: 0.2 });
    a.lookAt(b); b.face(a.position); b.lookAt(a); yield a.face(b.position); yield 1.3; yield b.pointAt(right, { seconds: 1.4 }); a.lookAt(board); yield 0.5; yield a.act('sigh');
  },
};
/** She has waited for this call for eleven years. */
const FOR_YOU: Scene = {
  title: 'It is for you', moves: 'sit_nervous read_paper phone_listen overjoyed beckon', people: 2, cast: ['woman_short_blond', 'man_waistcoat'], marks: [[-0.5, 0.2], [0.6, 0.35]], most: 46, code: "joe.act('phone_listen', { seconds: 3 })",
  ready(t) { const o = (t.keep.phone ??= t.prop('phone_cordless', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'right'); t.b.hold(null, 'left'); },
  *play(t) {
    const { a, b } = t, { seat, seat2 } = t.with, o = t.keep.phone; const x = a.sit(seat); yield 0.7; yield b.sit(seat2); yield x; b.act('read_paper', { loop: true }); a.act('sit_nervous'); a.lookAt(o); yield 3.2; const ring = (t.g as any).sound.play('phone_ring_80s', { at: a }); yield 0.9; ring.stop?.(); a.lookAt(null);
    a.act('phone_listen', { seconds: 3.4 }); yield 0.9; yield a.say('Yes! Yes, that is me!'); yield 1.6; yield a.say('Oh.'); a.lookAt(b); yield 0.8; b.lookAt(a); yield a.say('It is for you.');
    yield 0.4;
  },
};

// ---------------------------------------------------------------------------------------------- the road
/** The car is locked on his side. She takes the other one. */
const KEYS: Scene = {
  title: 'Where are the keys?', moves: 'pat_pockets look_closely ride_along get_in', people: 2, cast: ['man_feed_cap', 'woman_parka'], marks: [[-0.9, -1.1, 20], [2.6, 3.4, 90]], most: 46, code: "joe.ride(car, 'passenger')",
  ready(t) { for (const d of t.with.car.doors) if (d.isOpen) d.close(0.4); },
  *play(t) {
    const { a, b } = t, { car } = t.with, door = car.door('driver'), at = door.stand(a.position); const inside = b.ride(car, 'passenger'); yield a.goTo(at.at, { near: 0.12 }); a.face(car.position); a.lookAt(door.world(door.handle)); yield 0.2; a.act('use'); yield 0.7; (t.g as any).sound.play('door_handle', { at: a }); yield 0.7; a.lookAt(null);
    yield a.act('pat_pockets'); yield inside; b.lookAt(a); yield a.act('look_closely', { seconds: 2.6 }); a.lookAt(b); yield 0.9; yield a.goTo(door.stand(a.position, true).at, { near: 0.15 }); a.face(car.position); yield door.open(1, 0.8); yield b.say('It was open.'); yield 0.8; yield a.say('I know.'); a.lookAt(null); b.lookAt(null); yield a.ride(car); yield 1; a.lookAt(b); yield 1.2; a.lookAt(null);
  },
};
/** She gets out for the photographer, who has come for the car. */
const THE_STAR: Scene = {
  title: 'The star arrives', moves: 'get_out_back wave_wide press_photos shoo nod get_in_back', people: 2, cast: ['woman_red_blazer', 'man_beige_sweater'], marks: [[-0.4, 0.3, 0], [-2.8, -0.1, -80]], most: 50, stays: true, code: "yield june.ride(null)",
  ready(t) { t.a.ride(t.with.car, 'back_right'); },
  *play(t) {
    const { a, b } = t, { car } = t.with, g = t.g as any; yield a.ride(car, 'back_right'); yield 0.4; b.lookAt(a); yield a.ride(null); a.lookAt(b); yield a.face(b.position); a.act('wave_wide'); yield 0.9; b.act('press_photos', { seconds: 2.4 }); yield 2.2; b.lookAt(car); yield 0.4; b.lookAt(a); b.act('shoo'); yield 1.3;
    yield 0.3; yield a.goTo(t.at(-1.9, -0.6), { near: 0.2 }); a.face(car.position); a.lookAt(car); b.lookAt(car); yield b.face(car.position); const p = b.act('press_photos'); yield 1; g.sound.play('photo_camera', { at: b }); yield p;
    yield b.say('Lovely car.'); yield 0.7; a.act('nod'); yield 1; yield a.say('Isn\'t it.'); yield 0.5; a.lookAt(null); b.lookAt(null); yield a.ride(car, 'back_right', { climbs: true }); b.face(t.mark(1).facing); yield 0.8;
  },
};
/** An officer who believes what stands in his script, and a driver who does not drive. */
const PARKED: Scene = {
  title: 'Licence and registration', moves: 'look_closely rub_chin write_ticket salute', people: 2, cast: ['police_patrol', 'woman_long_hair'], marks: [[-3.9, -0.1, -90], [0.6, 0.2, 0]], most: 50, stays: true, code: "yield joe.handTo(june)",
  ready(t) { t.b.ride(t.with.car); },
  *play(t) {
    const { a, b } = t, { car } = t.with, door = car.door('driver'), at = door.stand(a.position), win = door.world(door.seat.eyes); yield b.ride(car); a.gait('cowboy'); yield a.goTo(at.at.clone().add(V(-0.12, 0, 0)), { near: 0.15 }); a.gait(null); yield a.face(win); a.lookAt(b); b.lookAt(a); yield a.act('look_closely', { seconds: 2.2 }); yield a.say('Do you know how fast you were going?'); yield 0.7; yield b.say('It is parked.');
    a.lookAt(car.object.localToWorld(V(0, 0.3, 1.6))); yield 1; a.lookAt(car.object.localToWorld(V(0, 0.3, -1.8))); yield 0.8; yield a.act('rub_chin', { seconds: 2 }); a.lookAt(null); yield a.say('Parking, then.'); yield a.act('write_ticket', { seconds: 5 }); yield a.handTo(b, 'letter'); yield 0.3; a.lookAt(b); yield a.act('salute'); a.lookAt(null); a.gait('cowboy'); yield a.goTo(t.mark(0).at, { near: 0.3 }); a.gait(null); a.face(t.mark(0).facing); yield 0.6;
  },
};
/** There is no traffic here. He lets nobody through it. */
const NO_TRAFFIC: Scene = {
  title: 'Nobody gets through', moves: 'direct_traffic stop signal_go wipe_brow', people: 2, cast: ['police_blue_shirt', 'grandfather'], marks: [[0, 0.2, 60], [-0.2, 3.6, 180]], code: "joe.act('direct_traffic', { seconds: 14 })",
  *play(t) {
    const { a, b } = t, far = (l: number, h: number) => t.at(l, h, 0.9); a.act('direct_traffic', { seconds: 60 }); yield 1.6; const x = b.goTo(t.at(-0.1, 2.2), { near: 0.2 }); b.lookAt(a); yield x; a.stop(); a.lookAt(b); yield a.face(b.position); yield a.act('stop'); yield 0.3; yield a.face(t.at(5, 0)); a.lookAt(null);
    a.act('direct_traffic', { seconds: 60 }); for (let i = 0; i < 2; i++) { b.lookAt(far(9, 0.6)); yield 0.7; b.lookAt(far(2, 0.4)); yield 0.28; b.lookAt(far(-3, 0.4)); yield 0.28; b.lookAt(far(-9, 0.6)); yield 0.9; } b.lookAt(a); yield 0.5; a.stop(); yield a.face(b.position); a.lookAt(b); yield a.act('signal_go'); b.gait('rushed'); yield b.goTo(t.at(1.3, 0.4)); yield b.goTo(t.at(2.3, -1.4), { near: 0.25 }); b.gait(null); yield b.face(a.position); b.act('nod'); a.lookAt(b); yield 0.8; a.lookAt(null); yield a.act('wipe_brow');
  },
};
/** One wants out, the other one wants in. */
const BOTH_WAYS: Scene = {
  title: 'Anywhere but here', moves: 'hitchhike carry_suitcase put_down_suitcase shrug', people: 2, cast: ['man_grey_jacket', 'woman_parka'], marks: [[-0.35, -0.5, 55], [2.6, 3.6, 215]], code: "joe.act('hitchhike', { hand: 'left', loop: true })",
  ready(t) { for (const [i, p] of [t.a, t.b].entries()) { const o = (t.keep[i] ??= t.prop(i ? 'suitcase' : 'suitcase_leather', { at: [t.spot.at.x, t.spot.at.z] })); if (i) p.hold(o, 'right'); else { p.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(-0.75, -0.95)); o.rotation.set(0, 1.2, 0); } } },
  *play(t) {
    const { a, b } = t, thumb = (p: Person, hand: 'left' | 'right') => p.act('hitchhike', { hand, loop: true }); thumb(a, 'right'); yield 0.8; b.gait('suitcase'); yield b.goTo(t.at(0.4, 0.6), { near: 0.15 }); b.gait(null); yield b.face(t.turn(55)); a.lookAt(b); yield b.act('put_down_suitcase'); a.lookAt(null); thumb(b, 'left'); yield 1.8;
    for (let i = 0; i < 2; i++) { a.lookAt(b.joint(i ? 'rightHand' : 'leftHand')); yield 0.45; b.lookAt(a.joint(i ? 'leftHand' : 'rightHand')); yield 0.8; a.lookAt(b); b.lookAt(a); yield 0.6; thumb(a, i ? 'right' : 'left'); yield 0.1; thumb(b, i ? 'left' : 'right'); yield 0.6; a.lookAt(null); b.lookAt(null); yield 1.2; }
    a.lookAt(b); b.lookAt(a); yield 0.6; a.stop(); b.stop(); yield 0.4; a.act('shrug'); yield 0.2; yield b.act('shrug'); yield 0.3;
  },
};
/** A hundred miles an hour, and not a drop of petrol: the wind is made by hand. */
const THE_CHASE: Scene = {
  title: 'The great chase', moves: 'fan_somebody look_over_shoulder catch_breath thumbs_up', people: 2, cast: ['man_sports_jacket', 'woman_leather_jacket'], marks: [[-1.4, 0.4], [-2.35, -0.5, 25]], stays: true, code: "joe.act('fan_somebody', { seconds: 6 })",
  ready(t) { t.a.ride(t.with.car); },
  *play(t) {
    const { a, b } = t, { car } = t.with, ahead = (side: number, up = 1.3) => car.object.localToWorld(V(side, up, -6)); if (!(a as any).riding) yield a.ride(car); a.lookAt(ahead(0)); yield b.face(a.position); b.lookAt(a); b.act('fan_somebody', { loop: true }); yield 1.6; a.lookAt(ahead(3)); yield 1.2; a.lookAt(ahead(-3)); yield 1.1; a.lookAt(null); yield a.act('look_over_shoulder'); a.lookAt(ahead(0, 1.1)); yield a.say('Faster!', { loud: true }); yield 0.2; b.act('fan_somebody', { loop: true, speed: 1.6 });
    yield 1.2; a.lookAt(ahead(3.4)); yield 0.9; a.lookAt(ahead(-3.4)); yield 0.9; a.lookAt(ahead(0)); yield 1.4; b.stop(); b.act('catch_breath', { seconds: 4 }); yield 1.4; a.lookAt(b); yield 0.6; yield a.say('How fast was I?'); yield 1.6; yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null); yield 0.6;
  },
};
/** DRAKE OIL & WATER, says the sign. */
const WATER: Scene = {
  title: 'Oil and water', moves: 'light_cigarette cower relief chuckle', people: 2, cast: ['man_feed_cap', 'mechanic'], marks: [[0.25, 0.05, 0], [-2.4, 0.1, -80]], code: 'joe.reach(tank)',
  *play(t) {
    const { a, b } = t, tank = t.with.tank.position; yield a.face(t.turn(8)); a.reach(tank, 'right'); a.lookAt(tank); yield 0.8; yield b.goTo(t.at(-1.2, 0.1), { near: 0.15 }); b.face(a.position); const smoke = b.act('light_cigarette'); yield 1.1; (t.g as any).sound.play('match_lighter', { at: b }); yield 0.5; a.lookAt(b); yield 0.5; a.reach(null, 'right'); a.lookAt(null); a.act('cower', { seconds: 4.2 });
    yield smoke; b.lookAt(a); yield 1.4; yield b.say('It is water.'); yield 2.2; a.lookAt(tank); yield 1.2; a.lookAt(b); yield 0.4; a.act('relief'); yield b.act('chuckle', { seconds: 3 });
  },
};
/** Four are on, and one lies there. */
const ONE_OVER: Scene = {
  title: 'One left over', moves: 'change_wheel dust_hands hands_on_hips count_on_fingers nod', people: 2, cast: ['mechanic', 'woman_leather_jacket'], marks: [[-0.25, -0.35, 0], [-1.5, -0.65, 45]], most: 46, code: "yield joe.act('change_wheel', { on: wheel })",
  *play(t) {
    const { a, b } = t, { wheel, spare } = t.with; b.act('arms_folded', { loop: true }); yield a.act('change_wheel', { on: wheel, seconds: 7 }); yield a.act('dust_hands'); a.face(b.position); a.act('hands_on_hips', { seconds: 5 }); a.lookAt(b); yield 1.4; b.lookAt(spare); yield 0.8; b.lookAt(a); yield 0.5; yield b.pointAt(spare, { seconds: 1.2 }); a.lookAt(spare); yield 1.3; a.lookAt(wheel); yield 1; a.lookAt(spare); yield 0.9;
    yield a.act('count_on_fingers'); a.lookAt(b); yield 0.4; yield a.say('Five.'); yield 0.7; b.act('nod'); yield 1.2;
  },
};
/** Lifting is a matter of preparation. */
const PREPARED: Scene = {
  title: 'It is all in the preparation', moves: 'roll_neck crack_knuckles shake_arms lift_box dust_hands flex', people: 2, cast: ['man_sports_jacket', 'woman_parka'], marks: [[0.35, -1.5, 0], [-3.0, -0.4, -90]], most: 46, code: "yield june.act('lift_box', { on: parcel })",
  ready(t) { const o = (t.keep.box ??= t.prop('cardboard_box', { at: [t.spot.at.x, t.spot.at.z] })); t.b.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(0.35, -0.75)); o.rotation.set(0, (-t.spot.facing * Math.PI) / 180, 0); },
  *play(t) {
    const { a, b } = t, { tail } = t.with, box = t.keep.box; a.lookAt(box); yield 0.8; a.lookAt(null); yield together(t, (function* () { yield a.act('roll_neck'); yield a.act('crack_knuckles'); yield a.act('shake_arms'); })(), (function* () { yield 1.2; yield b.act('lift_box', { on: box }); yield b.goTo(t.at(-0.2, 0.0), { near: 0.2 }); yield b.face(tail.position); yield b.act('put_down', { on: tail }); b.act('dust_hands'); yield 1.2; yield b.goTo(t.at(-2.6, 0.4), { near: 0.3 }); b.face(a.position); })());
    yield a.act('breathe', { seconds: 2.2 }); a.lookAt(t.at(0.35, -0.8)); yield 1.4; a.lookAt(b); yield 0.7; b.lookAt(box); yield 0.8; a.lookAt(box); yield 1.2; yield a.goTo(t.at(0.1, 0.1), { near: 0.2 }); yield a.act('dust_hands'); a.face(you(t).position); a.lookAt(you(t)); yield a.act('flex'); a.lookAt(null);
  },
};
/** Forty people are wanted. There are two, and a van. */
const CROWD_OF_TWO: Scene = {
  title: 'A crowd of two', moves: 'walk_cowboy march walk_catwalk walk_belly_first walk_too_cool zombie', people: 3, cast: ['woman_brown_jacket', 'man_dark_shirt', 'man_waistcoat'], marks: [[1.6, -1.3, -40], [2.9, 0.9, 180], [3.4, 1.9, 180]], most: 50, code: "joe.gait('cowboy'); joe.goTo([-3, 0])",
  ready(t) { const o = (t.keep.list ??= t.prop('clipboard', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'left'); },
  *play(t) {
    const { a, b, c } = t, from = t.at(2.7, 0.25), to = t.at(-3.0, 0.25), behind = [t.at(-3.3, 1.8), t.at(-3.0, 3.5), t.at(1.6, 3.5), t.at(2.9, 1.9)]; let n = 37; const say = (what: string): void => { a.lookAt(null); a.say(what); };
    const walks = function* (p: Person, ways: string[], wait: number): Generator<any, void, any> { yield wait; for (const [i, way] of ways.entries()) { p.gait(null); yield p.goTo(from, { near: 0.35 }); p.gait(way as any); if (way === 'zombie') { yield 1.1; a.lookAt(p); say('Zombies are Thursday.'); } else { a.lookAt(p); say(String(++n)); } yield p.goTo(to, { near: 0.35 }); p.gait(null); if (i < ways.length - 1) for (const q of behind) yield p.goTo(q, { run: true, near: 0.5 }); } };
    a.act('write', { loop: true }); yield together(t, walks(b, ['cowboy', 'catwalk', 'too_cool'], 0.2), walks(c, ['march', 'belly', 'zombie'], 4.2)); yield 0.6;
  },
};
/** He pushes, she reads. */
const HANDBRAKE: Scene = {
  title: 'It will not start', moves: 'push_wall catch_breath knock push_car', people: 2, cast: ['man_red_top', 'woman_parka'], marks: [[0, 0.3, 0], [-1.2, 2.6, 0]], most: 60, stays: true, code: "yield joe.act('push_car', { on: car })",
  ready(t) { const { car } = t.with; t.b.ride(car); t.keep.home ??= { at: car.position.clone(), facing: car.heading }; if (car.position.distanceTo(t.keep.home.at) > 0.2) car.place(t.keep.home.at, t.keep.home.facing); },
  *play(t) {
    const { a, b } = t, { car } = t.with, g = t.g as any, back = car.object.localToWorld(V(0, 0.9, 2.1)), win = car.door('passenger'); yield b.ride(car); b.act('read_paper', { loop: true }); yield a.act('push_wall', { on: back, seconds: 5 }); yield a.act('catch_breath', { seconds: 2.6 });
    yield a.goTo(win.stand(a.position).at, { near: 0.15 }); yield a.face(b.position); yield a.act('look_closely', { seconds: 1.8 }); g.sound.play('knock_door', { at: a }); b.lookAt(a); yield 0.7; b.stop(); yield a.say('The handbrake?'); yield 0.9; yield b.say('Oh.'); g.sound.play('handbrake', { at: b }); b.lookAt(null); yield 0.4; yield a.goTo(t.at(0, 0.6), { near: 0.2 }); yield a.act('push_car', { on: car }); yield 0.6;
  },
};
/** She waves. He is not the one. */
const NOT_YOU: Scene = {
  title: 'Is there anybody behind me?', moves: 'beckon wave_wide high_five', people: 3, cast: ['man_feed_cap', 'woman_leather_jacket', 'man_red_top'], marks: [[0.7, 2.0], [5.6, 4.4, 120], [-2.4, 3.6, -60]], most: 46, stays: true, code: 'car.driver = joe; car.controls.throttle = 0.4',
  ready(t) { const { car } = t.with; t.a.ride(car); t.keep.home ??= { at: car.position.clone(), facing: car.heading }; if (car.position.distanceTo(t.keep.home.at) > 0.2) car.place(t.keep.home.at, t.keep.home.facing); },
  *play(t) {
    const { a, b, c } = t, { car } = t.with; yield a.ride(car); yield b.face(c.position); b.lookAt(c); b.act('wave_wide'); yield 0.6; a.lookAt(b); yield 0.9; yield b.act('beckon'); yield 0.8; console.log('drives', car.speed);
  },
};

export const STANDING: Record<string, readonly Scene[]> = {
  guard_post: [SMILE, COPY], sign_in: [AUTOGRAPH], lot_map: [STAGE_5], gate_bench: [FOR_YOU],
  kerb_sedan: [KEYS], back_seat: [THE_STAR], traffic_stop: [PARKED], junction: [NO_TRAFFIC], hitchhiker: [BOTH_WAYS], motorcycle: [THE_CHASE], pump: [WATER], wheel_change: [ONE_OVER], pickup: [PREPARED], van: [CROWD_OF_TWO], breakdown: [HANDBRAKE], backing_out: [NOT_YOU],
};

