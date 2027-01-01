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
/** Sets a box down that he has in his arms, on something that is no table to the world: the bed of a pickup. Both hands go along until it stands there. */
const onto = function* (t: Take, p: Person, to: THREE.Vector3, turn: number): Generator<any, void, any> {
  const o = p.holding('right') ?? p.holding('left'); if (!o) return; const from = o.getWorldPosition(V(0, 0, 0)), q0 = o.getWorldQuaternion(new THREE.Quaternion()), q1 = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ((180 - turn) * Math.PI) / 180), t0 = t.g.time, size = new THREE.Box3().setFromObject(o).getSize(V(0, 0, 0)), h = (p.heading * Math.PI) / 180, side = V(Math.cos(h), 0, Math.sin(h)).multiplyScalar(size.x / 2 + 0.02), at = V(0, 0, 0);
  p.hold(null, 'right'); p.hold(null, 'left'); t.g.scene.add(o); yield () => { const u = Math.min(1, (t.g.time - t0) / 0.8), k = u * u * (3 - 2 * u); o.position.lerpVectors(from, to, k); o.quaternion.slerpQuaternions(q0, q1, k); at.copy(o.position).setY(o.position.y + size.y * 0.6); p.reach(at.clone().add(side), 'right'); p.reach(at.clone().sub(side), 'left'); return u >= 1; }; yield 0.15; p.reach(null, 'right'); p.reach(null, 'left');
};
/** Where cars stand when nobody has pushed them, and the way back there: a car outlives the people who play with it. */
const homes = new WeakMap<object, { at: THREE.Vector3; facing: number }>(), park = (car: any): void => { const h = homes.get(car); if (!h) homes.set(car, { at: car.position.clone(), facing: car.heading }); else if (car.position.distanceTo(h.at) > 0.15) car.place(h.at, h.facing); };
/** Drives backwards until the car stands where it belongs, as one does it who looks into the mirror. */
const backHome = function* (car: any, who: Person): Generator<any, void, any> {
  const h = homes.get(car)!; car.parked = false; car.driver = who; yield () => { const far = car.position.distanceTo(h.at), slow = car.speed < -Math.min(1.5, 0.35 + far * 0.6); car.reversing = true; car.controls = { steer: 0, throttle: slow ? 0.3 : 0, brake: slow ? 0 : 0.45 }; return far < 0.12; }; car.reversing = false; car.controls = { steer: 0, throttle: 0, brake: 1 }; yield 0.6; car.driver = null; car.parked = true;
};
/** Goes somewhere in a way of his own, and stands like everybody else again once he has come to rest there. */
const goes = function* (p: Person, way: string, to: THREE.Vector3, o: { near?: number; run?: boolean; shuts?: boolean } = {}): Generator<any, void, any> { p.gait(way as any); yield p.goTo(to, o as any); yield 0.4; p.gait(null); };
/** Takes what he holds into the other hand: both come together before the belly, and there it changes over. */
const swaps = function* (p: Person, to: 'left' | 'right'): Generator<any, void, any> {
  const from = to === 'left' ? 'right' : 'left', o = p.holding(from); if (!o) return; const h = (p.heading * Math.PI) / 180, at = p.joint('chest').getWorldPosition(V(0, 0, 0)).add(V(Math.sin(h) * 0.3, -0.16, -Math.cos(h) * 0.3)); p.reach(at, 'left'); p.reach(at, 'right'); yield 0.45; p.hold(null, from); p.hold(o, to); yield 0.12; p.reach(null, 'left'); p.reach(null, 'right');
};
const sound = (t: Take, id: string, at: any): any => (t.g as any).sound.play(id, { at });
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
/** There are four metres of room beside it. But a barrier is a barrier. */
const BARRIER: Scene = {
  title: 'Please wait for the barrier', moves: 'open look_at_watch nod close', people: 2, cast: ['guard_old', 'guard_woman'], marks: [[0, 0], [0.52, 5.24, 180]], most: 75, view: [-5.15, -0.7], look: [0.05, 1.6, 1.2], code: "yield joe.act('open', { on: barrier })",
  ready(t) { t.with.arm.part().amount = 0; },
  *play(t) {
    const { a, b } = t, { arm } = t.with; a.lookAt(b); yield b.goTo(t.at(-0.3, 3), { near: 0.15 }); b.lookAt(a); yield b.face(a.position); yield 0.9; b.lookAt(null); yield b.act('look_at_watch'); b.lookAt(a); yield 0.5; yield a.say('One moment, please.'); a.lookAt(null); yield a.act('open', { on: arm }); a.lookAt(b); yield 0.3;
    yield b.act('nod'); b.lookAt(null); yield b.goTo(t.at(-1.5, 0.95), { near: 0.2 }); b.lookAt(a); yield b.face(a.position); a.lookAt(null); yield a.act('close', { on: arm }); yield a.face(b.position); a.lookAt(b); yield 0.5; yield a.say('You could have walked round it.'); yield 0.7; yield b.say('I am not an animal.'); yield 0.9;
    void arm.open(3.4); yield 0.8; b.lookAt(arm.object.position.clone().setY(2.6)); yield 0.5; a.lookAt(arm.object.position.clone().setY(3)); yield 2.4; a.lookAt(b); yield 0.3; yield a.say('It does that.'); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** He is used to signing things. */
const AUTOGRAPH: Scene = {
  title: 'Sign here, please', moves: 'hand_over write stand_proud nod', people: 2, cast: ['guard_woman', 'man_sports_jacket'], marks: [[-0.6, -0.35, -50], [3.4, 0.15, -90]], code: "yield june.act('hand_over', { with: joe })",
  ready(t) { const o = (t.keep.list ??= t.prop('clipboard', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'left'); t.b.hold(null, 'left'); t.b.hold(null, 'right'); },
  *play(t) {
    const { a, b } = t, o = t.keep.list; yield b.goTo(t.at(0.42, 0.18), { near: 0.12 }); a.lookAt(b); b.lookAt(a); yield b.face(a.position); a.say('Sign here, please.'); yield 0.5; yield a.act('hand_over', { with: b }); b.lookAt(null); yield* swaps(b, 'left');
    yield b.act('write', { seconds: 5 }); b.lookAt(a); yield b.act('hand_over', { with: a }); yield* swaps(a, 'left'); a.lookAt(o); b.act('stand_proud', { seconds: 7 }); yield 1.7; a.lookAt(b); yield 0.6; yield a.say('This is the lunch list.'); yield 1.5; b.lookAt(a); yield b.say('Then the soup.'); yield a.act('nod');
  },
};
/** Nobody gets in without a name on the list, and hers is not there. She takes it well, and that is what he cannot bear. */
const NOT_ON_THE_LIST: Scene = {
  title: 'Not on the list', moves: 'twist_ring look_closely hold_back_tears write delighted', people: 2, cast: ['guard_woman', 'woman_long_hair'], marks: [[-0.6, -0.35, -50], [0.42, 0.12, 90]], most: 50, code: "yield june.act('hold_back_tears')",
  ready(t) { const o = (t.keep.list ??= t.prop('clipboard', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'left'); t.b.hold(null, 'left'); t.b.hold(null, 'right'); },
  *play(t) {
    const { a, b } = t, o = t.keep.list; a.face(b.position); yield b.face(a.position); b.lookAt(a); b.act('twist_ring', { seconds: 5.5 }); a.lookAt(o); yield 2.6; a.act('look_closely', { seconds: 2.2 }); yield 2.9; a.lookAt(b); yield 0.4; yield a.say('You are not on the list.'); yield 0.7; const brave = b.act('hold_back_tears', { hand: 'left' }); yield 3.2; a.lookAt(o); yield 1.3; a.lookAt(b); yield 1.5; a.lookAt(o); yield brave;
    b.lookAt(null); const goes_ = b.goTo(t.at(1.25, -0.05), { near: 0.2 }); yield 0.5; yield a.act('write', { seconds: 2.6 }); a.lookAt(b); yield goes_; yield a.say('Wait. Now you are.'); b.lookAt(a); yield b.face(a.position); yield 0.7; yield b.act('delighted'); a.act('nod'); yield 0.8;
  },
};
/** He goes where he is sent, and comes to where he was. */
const STAGE_5: Scene = {
  title: 'Where is Stage 5?', moves: 'look_closely scratch_head point_at sigh', people: 2, cast: ['man_grey_jacket', 'woman_leather_jacket'], marks: [[0.2, 0.15], [3.4, -0.9, 60]], code: 'joe.pointAt([-4, 1, -4], { seconds: 2 })',
  *play(t) {
    const { a, b } = t, board = t.with.board, left = t.at(5, 1.2, 1.4), right = t.at(-5, 1.2, 1.4); a.lookAt(board); yield a.act('look_closely', { seconds: 3 }); const x = b.goTo(t.at(1.15, -0.55), { near: 0.2 }); yield a.act('scratch_head'); yield x;
    a.face(b.position); a.lookAt(b); b.lookAt(a); yield a.say('Stage Five?'); yield b.pointAt(left, { seconds: 1.5 }); a.act('nod'); yield 0.8;
    yield a.goTo(t.at(2.5, 1.5)); b.lookAt(null); yield a.goTo(t.at(2.0, 2.6)); yield a.goTo(t.at(-1.9, 2.6)); b.lookAt(t.at(-2, 0.6, 1.5)); yield a.goTo(t.at(-1.5, 0.6)); yield a.goTo(t.at(-0.1, -0.3), { near: 0.2 });
    a.lookAt(b); b.face(a.position); b.lookAt(a); yield a.face(b.position); yield 1.3; yield b.pointAt(right, { seconds: 1.4 }); a.lookAt(board); yield 0.5; yield a.act('sigh');
  },
};
/** She has waited for this call for eleven years. It comes. */
const FOR_YOU: Scene = {
  title: 'It is for you', moves: 'sit_nervous read_paper phone_listen overjoyed beckon', people: 2, cast: ['woman_short_blond', 'man_waistcoat'], marks: [[-0.5, 0.0], [0.6, 0.05]], most: 56, code: "joe.act('phone_listen', { seconds: 3 })",
  ready(t) { const { a, b } = t, at = { at: [t.spot.at.x, t.spot.at.z] }; b.hold(null, 'right'); b.hold(null, 'left'); a.hold(t.keep.phone ??= t.prop('phone_cordless', at), 'right'); b.hold(t.keep.paper ??= t.prop('newspaper_open', at), 'right'); a.sit(t.with.seat); b.sit(t.with.seat2); },
  *play(t) {
    const { a, b } = t, { seat, seat2 } = t.with, o = t.keep.phone; const x = (a as any).seated ? null : a.sit(seat), y = (b as any).seated ? null : b.sit(seat2); if (x) yield x; if (y) yield y; b.act('read_paper', { loop: true }); a.act('sit_nervous'); a.lookAt(o); yield 1.8; const ring = sound(t, 'phone_ring_80s', a); yield 1; ring.stop?.(); a.lookAt(null);
    a.act('phone_listen', { seconds: 3 }); yield 0.7; yield a.say('Yes! Yes, that is me!'); yield 1.4; yield a.say('Oh.'); a.lookAt(b); yield 0.9; yield a.say('It is for you.'); b.lookAt(a); yield 0.4; for (const h of ['left', 'right'] as const) b.reach(b.joint(`${h}Hand`).getWorldPosition(V(0, 0, 0)), h); yield 0.3; b.drop(); yield 0.15; b.reach(null, 'left'); b.reach(null, 'right'); /* the paper falls, the hands stay a moment where it was */ yield 0.4; yield a.handTo(b); a.lookAt(b); b.lookAt(null); b.act('phone_listen', { seconds: 2.6 }); yield 2.4; yield b.say('I got it?'); yield 0.3; yield b.act('stand_up'); b.hold(null, 'right');
    yield b.act('overjoyed', { seconds: 4.6 }); b.lookAt(a); yield 0.4; yield b.goTo(t.at(0.35, 1.3), { near: 0.2 }); yield b.face(a.position); b.act('beckon'); yield 1.1; yield b.say('They need two.'); yield a.act('stand_up'); a.act('cheer', { seconds: 1.5 }); yield 1.4;
  },
};
/** Three on a bench before an audition. It is catching, and the one in the middle has only two hands. */
const CATCHING: Scene = {
  title: 'It is catching', moves: 'leg_bounce', people: 3, cast: ['woman_short_blond', 'man_waistcoat', 'man_hoodie'], marks: [[0, -0.35, 0], [0.68, -0.35, 0], [-0.68, -0.35, 0]], most: 46, stays: true, code: "yield joe.sit(bench); joe.act('leg_bounce', { loop: true })",
  ready(t) { [t.a, t.b, t.c].forEach((p, i) => { const s = (t.keep[`place ${i}`] ??= t.with.seat.clone()) as THREE.Object3D; if (!s.parent) { t.g.scene.add(s); t.things.push(s); s.position.copy(t.at([0, 0.68, -0.68][i]!, -1.1)).setY(t.with.seat.position.y); s.updateMatrixWorld(true); } if (!(p as any).seated) p.sit(s); }); },
  *play(t) {
    const { a, b, c } = t, knee = (p: Person, s: 'left' | 'right') => p.joint(`${s}LowerLeg` as any), over = (p: Person, s: 'left' | 'right') => knee(p, s).getWorldPosition(V(0, 0, 0)), lays = (hand: 'left' | 'right', p: Person, s: 'left' | 'right'): void => { const o = (t.keep[hand] ??= new THREE.Object3D()) as THREE.Object3D; t.keep.holds = true; t.g.run(() => (function* () { yield () => { o.position.copy(over(p, s)).setY(over(p, s).y + 0.075); o.updateMatrixWorld(true); return !t.keep.holds; }; })()); o.position.copy(over(p, s)); a.reach(o, hand); };
    for (const [i, p] of [a, b, c].entries()) if (!(p as any).seated) yield p.sit(t.keep[`place ${i}`]); yield 0.6;
    b.act('leg_bounce', { hand: 'right', seconds: 4.4 }); yield 1.9; a.lookAt(over(b, 'right')); yield 1.4; lays('left', b, 'right'); yield 0.9; b.lookAt(a); yield 0.7; a.lookAt(null); yield 0.4; b.lookAt(null); yield 1.3;
    c.act('leg_bounce', { hand: 'left', seconds: 4.1 }); yield 1.7; a.lookAt(over(c, 'left')); yield 1.3; lays('right', c, 'left'); yield 0.9; c.lookAt(a); yield 0.7; a.lookAt(null); yield 0.4; c.lookAt(null); yield 1.7;
    a.act('leg_bounce', { seconds: 8.5 }); yield 1.7; b.lookAt(over(a, 'left')); yield 0.4; c.lookAt(over(a, 'left')); yield 1.5; b.lookAt(c); yield 0.25; c.lookAt(b); yield 1.1; b.lookAt(null); c.lookAt(null); yield 0.4; a.lookAt(over(a, 'left')); yield 1.3; a.lookAt(you(t)); yield 2.2; t.keep.holds = false; a.reach(null, 'left'); a.reach(null, 'right'); a.lookAt(null); yield 0.8;
  },
};

// ---------------------------------------------------------------------------------------------- the road
/** The car is locked on his side. She takes the other one. */
const KEYS: Scene = {
  title: 'Where are the keys?', moves: 'pat_pockets look_closely ride_along get_in', people: 2, cast: ['man_feed_cap', 'woman_parka'], marks: [[-0.9, -1.1, 20], [2.6, 3.4, 90]], most: 46, code: "joe.ride(car, 'passenger')",
  ready(t) { for (const d of t.with.car.doors) if (d.isOpen) d.close(0.4); },
  *play(t) {
    const { a, b } = t, { car } = t.with, door = car.door('driver'), at = door.stand(a.position); const inside = b.ride(car, 'passenger'); yield a.goTo(at.at, { near: 0.12 }); a.face(car.position); a.lookAt(door.world(door.handle)); yield 0.2; a.act('use'); yield 0.7; sound(t, 'door_handle', a); yield 0.7; a.lookAt(null);
    yield a.act('pat_pockets'); yield inside; b.lookAt(a); yield a.act('look_closely', { seconds: 2.6 }); a.lookAt(b); yield 0.9; yield a.goTo(door.stand(a.position, true).at, { near: 0.15 }); a.face(car.position); yield door.open(1, 0.8); yield b.say('It was open.'); yield 0.8; yield a.say('I know.'); a.lookAt(null); b.lookAt(null); yield a.ride(car); yield 1; a.lookAt(b); yield 1.2; a.lookAt(null);
  },
};
/** She gets out for the photographer, who has come for the car. */
const THE_STAR: Scene = {
  title: 'The star arrives', moves: 'get_out_back wave_wide press_photos shoo nod get_in_back', people: 2, cast: ['woman_red_blazer', 'man_beige_sweater'], marks: [[-0.4, 0.3, 0], [-2.8, -0.1, -80]], most: 50, stays: true, code: "yield june.ride(null)",
  ready(t) {
    t.a.ride(t.with.car, 'back_right'); if (t.keep.lamp) return; // this side of the street is in the shade in the afternoon, and nobody arrives in the shade: a lamp stands beside the visitor
    const l = (t.keep.lamp = (t.g as any).light.lamp({ kind: 'spot', lm: 240000, angle: 62, soft: 0.7, kelvin: 4800, radius: 0.2 }) as THREE.Object3D); l.position.copy(t.at(2.9, -2.3, 3.1)); t.g.scene.add(l); l.lookAt(t.at(-1.2, 0.7, 1)); t.things.push(l);
  },
  *play(t) {
    const { a, b } = t, { car } = t.with, g = t.g as any; yield a.ride(car, 'back_right'); yield 0.4; b.lookAt(a); yield a.ride(null); a.lookAt(b); yield a.face(b.position); a.act('wave_wide'); yield 0.9; b.act('press_photos', { seconds: 2.4 }); yield 2.2; b.lookAt(car); yield 0.4; b.lookAt(a); b.act('shoo'); yield 1.3;
    yield 0.3; yield a.goTo(t.at(-3.4, 0.45), { near: 0.2 }); a.face(car.position); a.lookAt(car); b.lookAt(car); yield b.face(car.position); const p = b.act('press_photos'); yield 1; sound(t, 'photo_camera', b); yield p;
    yield b.say('Lovely car.'); yield 0.7; a.act('nod'); yield 1; yield a.say('Isn\'t it.'); yield 0.5; a.lookAt(null); b.lookAt(null); yield a.ride(car, 'back_right', { climbs: true }); b.face(t.mark(1).facing); yield 0.8;
  },
};
/** An officer who believes what stands in his script, and a driver who does not drive. */
const PARKED: Scene = {
  title: 'Licence and registration', moves: 'look_closely rub_chin write_ticket salute', people: 2, cast: ['police_patrol', 'woman_long_hair'], marks: [[-3.9, -0.1, -90], [0.6, 0.2, 0]], most: 50, stays: true, code: "yield joe.handTo(june)",
  ready(t) { t.b.ride(t.with.car); },
  *play(t) {
    const { a, b } = t, { car } = t.with, door = car.door('driver'), at = door.stand(a.position), win = door.world(door.seat.eyes); yield b.ride(car); yield* goes(a, 'cowboy', at.at.clone().add(V(-0.12, 0, 0)), { near: 0.15 }); yield a.face(win); a.lookAt(b); b.lookAt(a); yield a.act('look_closely', { seconds: 2.2 }); yield a.say('Do you know how fast you were going?'); yield 0.7; yield b.say('It is parked.');
    a.lookAt(car.object.localToWorld(V(0, 0.3, 1.6))); yield 1; a.lookAt(car.object.localToWorld(V(0, 0.3, -1.8))); yield 0.8; yield a.act('rub_chin', { seconds: 2 }); a.lookAt(null); yield a.say('Parking, then.'); yield a.act('write_ticket', { seconds: 5 }); yield a.handTo(b, 'letter'); yield 0.3; a.lookAt(b); yield a.act('salute'); a.lookAt(null); yield* goes(a, 'cowboy', t.mark(0).at, { near: 0.3 }); a.face(t.mark(0).facing); yield 0.6;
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
/** Something wooden follows him on a string, waddling, and stops when he stops: also on the way back to his mark, until the next take puts it down beside him. */
const led = function* (t: Take, p: Person, duck: THREE.Object3D): Generator<any, void, any> {
  const line = (t.keep.line ??= new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d8cdb0', roughness: 0.9 }))) as THREE.Mesh; if (!t.things.includes(line)) t.things.push(line); t.g.scene.add(line); t.keep.led = true; const hand = V(0, 0, 0), way = V(0, 0, 0), neck = V(0, 0, 0); let gone = 0;
  yield () => { p.joint('rightHand').getWorldPosition(hand); way.subVectors(p.position, duck.position).setY(0); const far = way.length(), step = Math.min(0.05, Math.max(0, far - 1.15)); if (step > 1e-4) { way.normalize(); duck.position.addScaledVector(way, step); gone += step; const to = Math.atan2(way.x, way.z), turn = to - duck.rotation.y - Math.round((to - duck.rotation.y) / 6.2832) * 6.2832; duck.rotation.y += turn * 0.12; } duck.position.y = t.spot.at.y; duck.rotation.z = Math.sin(gone * 26) * 0.09; neck.set(0, 0.13, 0.14).applyEuler(duck.rotation).add(duck.position); line.position.copy(neck); line.lookAt(hand); line.scale.z = neck.distanceTo(hand); line.visible = !!t.keep.led; return !t.keep.led || !duck.parent; };
};
/** Traffic stands still for the oldest member of the studio. */
const MAKE_WAY: Scene = {
  title: 'Make way', moves: 'direct_traffic stop after_you look_closely salute signal_go', people: 2, marks: [[0, 0.2, 60], [-0.2, 3.6, 180]], most: 46, code: "yield joe.act('stop', { hand: 'left' })",
  ready(t) { const o = (t.keep.duck ??= t.prop('duck_decoy', { at: [t.spot.at.x, t.spot.at.z] })) as THREE.Object3D; if (t.keep.led) return; t.g.scene.add(o); o.position.copy(t.at(-0.5, 3.75)); o.rotation.set(0, ((180 - t.turn(180)) * Math.PI) / 180, 0); },
  *play(t) {
    const { a, b } = t, duck = t.keep.duck as THREE.Object3D; if (!t.keep.led) t.g.run(() => led(t, b, duck)); a.act('direct_traffic', { seconds: 60 }); yield 1.4; b.gait('old'); const over = b.goTo(t.at(1.35, 0.9)); yield 1.5; a.stop(); a.lookAt(duck); yield 0.7; a.lookAt(null); yield a.face(t.turn(-90)); a.act('stop', { hand: 'right' }); yield 1.5; yield a.face(t.turn(90)); a.act('stop', { hand: 'left' }); yield 1.4; yield a.face(duck.position); a.lookAt(duck); a.act('after_you', { hand: 'right' }); yield over;
    yield b.goTo(t.at(1.7, -0.2), { near: 0.2 }); b.lookAt(duck); a.lookAt(duck); yield 0.9; yield a.face(duck.position); yield a.act('look_closely', { seconds: 1.8 }); yield 0.3; b.lookAt(null); const off = b.goTo(t.at(2.3, -2.2), { near: 0.25 }); yield 0.6; a.act('salute'); yield off; yield 0.4; b.gait(null); yield b.face(a.position); b.act('nod'); a.lookAt(null); yield a.face(t.turn(-60)); yield a.act('signal_go');
  },
};
/** One wants out, the other one wants in. */
const BOTH_WAYS: Scene = {
  title: 'Anywhere but here', moves: 'hitchhike carry_suitcase put_down_suitcase shrug', people: 2, cast: ['man_grey_jacket', 'woman_parka'], marks: [[-0.35, -0.5, 55], [2.6, 3.6, 215]], code: "joe.act('hitchhike', { hand: 'left', loop: true })",
  ready(t) { for (const [i, p] of [t.a, t.b].entries()) { const o = (t.keep[i] ??= t.prop(i ? 'suitcase' : 'suitcase_leather', { at: [t.spot.at.x, t.spot.at.z] })); if (i) p.hold(o, 'right'); else { p.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(-0.75, -0.95)); o.rotation.set(0, 1.2, 0); } } },
  *play(t) {
    const { a, b } = t, thumb = (p: Person, hand: 'left' | 'right') => p.act('hitchhike', { hand, loop: true }); thumb(a, 'right'); yield 0.8; yield* goes(b, 'suitcase', t.at(0.4, 0.6), { near: 0.15 }); yield b.face(t.turn(55)); a.lookAt(b); yield b.act('put_down_suitcase'); a.lookAt(null); thumb(b, 'left'); yield 1.8;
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
    const { a, b } = t, tank = t.with.tank.position; yield a.face(t.turn(8)); a.reach(tank, 'right'); a.lookAt(tank); yield 0.8; yield b.goTo(t.at(-0.95, 0.35), { near: 0.15 }); b.face(a.position); const smoke = b.act('light_cigarette'); yield 1.1; sound(t, 'match_lighter', b); yield 0.5; a.lookAt(b); yield 0.5; a.reach(null, 'right'); a.lookAt(null); a.act('cower', { seconds: 4.2 });
    yield smoke; b.lookAt(a); yield 1.4; yield b.say('It is water.'); yield 2.2; a.lookAt(tank); yield 1.2; a.lookAt(b); yield 0.4; a.act('relief'); yield b.act('chuckle', { seconds: 3 });
  },
};
/** Four are on, and one lies there. */
const ONE_OVER: Scene = {
  title: 'One left over', moves: 'change_wheel dust_hands hands_on_hips count_on_fingers nod', people: 2, cast: ['mechanic', 'woman_leather_jacket'], marks: [[-0.25, -0.35, 0], [-1.6, 0.05, -105]], most: 46, code: "yield joe.act('change_wheel', { on: wheel })",
  *play(t) {
    const { a, b } = t, { wheel, spare } = t.with; b.act('arms_folded', { loop: true }); yield a.act('change_wheel', { on: wheel, seconds: 7 }); yield a.act('dust_hands'); a.face(b.position); a.act('hands_on_hips', { seconds: 5 }); a.lookAt(b); yield 1.4; b.lookAt(spare); yield 0.8; b.lookAt(a); yield 0.5; yield b.pointAt(spare, { seconds: 1.2 }); a.lookAt(spare); yield 1.3; a.lookAt(wheel); yield 1; a.lookAt(spare); yield 0.9;
    yield a.act('count_on_fingers'); a.lookAt(b); yield 0.4; yield a.say('Five.'); yield 0.7; b.act('nod'); yield 1.2;
  },
};
/** Lifting is a matter of preparation. */
const PREPARED: Scene = {
  title: 'It is all in the preparation', moves: 'roll_neck crack_knuckles shake_arms lift_box dust_hands flex', people: 2, cast: ['man_sports_jacket', 'woman_parka'], marks: [[-1.45, -0.85, -90], [-2.4, 0.6, -90]], most: 46, code: "yield june.act('lift_box', { on: parcel })",
  ready(t) { const o = (t.keep.box ??= t.prop('cardboard_box', { at: [t.spot.at.x, t.spot.at.z] })); t.with.car.boot?.open(0.4); t.b.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(-0.1, -0.85)); o.rotation.set(0, ((180 - t.spot.facing) * Math.PI) / 180, 0); },
  *play(t) {
    const { a, b } = t, { car } = t.with, box = t.keep.box, bed = t.at(-0.2, 0.55, car.boot?.sill?.y ?? 0.62); a.lookAt(box); yield 0.8; a.lookAt(null); yield together(t, (function* () { yield a.act('roll_neck'); yield a.act('crack_knuckles'); yield a.act('shake_arms'); })(), (function* () { yield 0.6; yield b.act('lift_box', { on: box }); yield b.goTo(t.at(-0.2, -0.12), { near: 0.15 }); yield b.face(bed); yield* onto(t, b, bed, t.spot.facing); b.act('dust_hands'); yield 1.2; yield b.goTo(t.mark(1).at, { near: 0.3 }); b.face(a.position); })());
    a.lookAt(t.at(-0.1, -0.85)); yield 1.4; a.lookAt(b); yield 0.7; b.lookAt(box); yield 0.6; a.lookAt(box); yield 1.1; yield a.goTo(t.at(-0.35, -0.2), { near: 0.2 }); yield a.face(box.position); yield a.act('dust_hands'); a.lookAt(you(t)); yield a.face(you(t).position); yield a.act('flex'); a.lookAt(null);
  },
};
/** Forty people are wanted. There are two, and a van. */
const CROWD_OF_TWO: Scene = {
  title: 'A crowd of two', moves: 'walk_cowboy march walk_catwalk zombie', people: 3, cast: ['woman_brown_jacket', 'man_dark_shirt', 'man_waistcoat'], marks: [[-0.7, -0.6, -40], [2.9, 0.9, 180], [3.4, 1.9, 180]], most: 50, code: "joe.gait('cowboy'); joe.goTo([-3, 0])",
  ready(t) { const o = (t.keep.list ??= t.prop('clipboard', { at: [t.spot.at.x, t.spot.at.z] })); t.a.hold(o, 'left'); },
  *play(t) {
    const { a, b, c } = t, from = t.at(2.7, 0.3), to = t.at(-3.0, 0.3), behind = [t.at(-3.3, 1.8), t.at(-3.0, 3.5), t.at(1.6, 3.5), t.at(2.9, 1.9)]; let n = 0;
    const walks = function* (p: Person, ways: string[], wait: number): Generator<any, void, any> { yield wait; for (const [i, way] of ways.entries()) { yield p.goTo(from, { near: 0.35 }); p.gait(way as any); a.lookAt(p); if (way === 'zombie') { yield 1; yield a.say('Zombies are Thursday.'); yield 1.2; p.gait(null); yield p.act('shrug'); } else { a.say(['Thirty-eight.', 'Thirty-nine.', 'Forty.'][n++]!); yield p.goTo(to, { near: 0.35 }); } yield 0.3; p.gait(null); if (i < ways.length - 1) for (const q of behind) yield p.goTo(q, { run: true, near: 0.5 }); } };
    a.act('write', { loop: true }); yield together(t, walks(b, ['cowboy', 'catwalk'], 0.2), walks(c, ['march', 'zombie'], 4.4)); a.lookAt(null); yield 0.4;
  },
};
/** He pushes, she reads. */
const HANDBRAKE: Scene = {
  title: 'It will not start', moves: 'push_car look_closely', people: 2, cast: ['man_red_top', 'woman_parka'], marks: [[0, 0.3, 0], [-1.2, 2.6, 0]], most: 60, stays: true, code: "yield joe.act('push_car', { on: car })",
  ready(t) { park(t.with.car); t.b.ride(t.with.car); },
  *play(t) {
    const { a, b } = t, { car } = t.with, g = t.g as any, win = car.door('driver'); yield b.ride(car); b.act('read_paper', { loop: true }); const first = a.act('push_car', { on: car }); let l: any; yield () => ((l = (a as any).body.base.at(-1)) && /push_car/.test(l.clip.name) && l.t > 1.75) || first.done; if (l) l.speed = 0.02; yield 2.6; a.stop(); yield 0.5;
    yield a.goTo(win.stand(a.position).at, { near: 0.15 }); yield a.face(b.position); yield a.act('look_closely', { seconds: 1.6 }); g.sound.play('knock_door', { at: a }); b.lookAt(a); yield 0.8; yield a.say('The handbrake?'); yield 0.8; b.act('nod'); yield b.say('Oh.'); g.sound.play('handbrake', { at: b }); b.lookAt(null); yield a.goTo(t.at(0, 0.5), { near: 0.2 }); yield a.act('push_car', { on: car, speed: 1.15 });
    const aside = a.goTo(t.at(-1.7, 1.2), { near: 0.3 }); g.sound.play('car_start', { at: car }); yield aside; a.lookAt(car); a.face(car.position); yield* backHome(car, b); a.lookAt(b); yield 0.7; yield b.say('It starts!'); yield 1; a.lookAt(null); yield a.goTo(t.mark(0).at, { near: 0.2 }); a.face(t.mark(0).facing); yield 0.5;
  },
};
/** The car stands still, so it is the landscape that has to run. */
const LOST: Scene = {
  title: 'Country road', moves: 'drive walk_carry run_low', people: 3, cast: ['man_feed_cap', 'woman_leather_jacket', 'man_red_top'], marks: [[0.7, 2.0], [-1.7, 0.1, -60], [-2.5, 0.75, -60]], most: 46, stays: true, code: 'car.driver = joe',
  ready(t) { t.a.ride(t.with.car); for (const [i, p] of [t.b, t.c].entries()) p.hold((t.keep[i] ??= t.prop(i ? 'plant_big_leaf' : 'plant_potted', { at: [t.spot.at.x, t.spot.at.z] })), 'right'); },
  *play(t) {
    const { a, b, c } = t, { car } = t.with, L = (x: number, z: number): THREE.Vector3 => car.object.localToWorld(V(x, 0, z)).setY(t.spot.at.y); let steers = true; yield a.ride(car);
    const past = function* (p: Person, n: number, wait: number): Generator<any, void, any> { yield wait; for (let i = 0; i < n; i++) { yield p.goTo(L(1.5, -2.6), { near: 0.3 }); p.gait('carry'); yield p.goTo(L(1.5, 2.6), { near: 0.3 }); yield 0.35; p.gait('run_low'); for (const [x, z] of [[-1.5, 2.7], [-1.6, -2.7]] as const) yield p.goTo(L(x, z), { near: 0.4 }); yield 0.35; p.gait(null); } };
    yield together(t, past(b, 2, 0.2), past(c, 1, 3.4), (function* () { for (let i = 0; steers && i < 12; i++) { a.lookAt(L((i % 2 ? 1 : -1) * 1.6, -9).setY(1.1)); yield 1.2; } })(), (function* () { yield () => b.position.distanceTo(L(1.5, 2.6)) < 1; yield 2.5; yield () => b.position.distanceTo(L(1.5, 0)) < 1.3; steers = false; a.lookAt(b); yield 1; yield a.say('I know that tree.'); yield 0.6; a.lookAt(null); })()); yield 0.4;
  },
};

// ---------------------------------------------------------------------------------------------- the grandstand
export const EXTRAS = ['man_down_jacket', 'woman_wool_coat', 'man_balding', 'woman_brown_jacket', 'man_checked_shirt', 'woman_blue_blouse', 'man_grey_jacket', 'woman_cardigan'], stands = new WeakMap<object, THREE.Object3D>();
/** The two hundred who are paid to be amazed (it is about one hundred; the others are plywood). There is one crowd on the grandstand for whoever needs one, and it stays. The first rows keep a few seats free for people with a name. */
export function audience(g: Take['g'], lot: Take['lot']): THREE.Object3D {
  let c = stands.get(g); if (c?.parent) return c; const { rows, seat, seat2, seat3, seat4 } = lot.spots.rows!.with as { rows: THREE.Vector3[]; seat: THREE.Object3D; seat2: THREE.Object3D; seat3: THREE.Object3D; seat4: THREE.Object3D }, own = [seat, seat2, seat3, seat4], top = Math.max(...rows.map((q) => q.y)), free = rows.filter((q) => q.y < top - 0.5 && !own.some((s) => Math.hypot(s.position.x - q.x, s.position.z - q.z) < 0.75));
  c = g.people.crowd({ seats: free, count: Math.round(free.length * 0.74), look: lot.spots.rows!.with.looks.position, ids: EXTRAS } as any); stands.set(g, c); return c;
}
const crowd = (t: Take): any => audience(t.g, t.lot).userData;
/** A wave runs along the stand and comes to a man who reads. */
const THE_WAVE: Scene = {
  title: 'The wave', moves: 'crowd_sit crowd_cheer read_paper cheer', people: 1, cast: ['grandfather'], marks: [[0.2, 0.45, 0]], most: 46, stays: true, code: "crowd.userData.tell('cheer')",
  ready(t) { crowd(t).tell('sit'); t.a.sit(t.with.seat2); },
  *play(t) {
    const { a } = t, c = crowd(t), g = t.g, me = t.with.seat2.position.z, wave = function* (from: number, to: number): Generator<any, void, any> { const dir = Math.sign(to - from), t0 = g.time, p = t.with.area.position as THREE.Vector3; let z0 = from; sound(t, 'cheer_small', [p.x - 1, p.y, from + dir * 3]); yield () => { const z = from + dir * Math.min(Math.abs(to - from), (g.time - t0) * 6.5), lo = Math.min(z0, z), hi = Math.max(z0, z); if (hi > lo) { const row = (at: THREE.Vector3): boolean => at.z >= lo && at.z < hi; c.tell('cheer', row, 0.12); g.after(1.15, () => c.tell('sit', row, 0.12)); } z0 = z; return z === to; }; };
    if (!(a as any).seated) yield a.sit(t.with.seat2); a.act('read_paper', { loop: true }); yield 1.5; yield* wave(50.4, me + 0.9); yield 2.2; a.lookAt(t.at(3, 1.4, 1.3)); yield 1; a.lookAt(t.at(-3, 1.4, 1.3)); yield 1.2; a.lookAt(you(t)); yield 0.9; a.lookAt(null); yield a.act('sigh'); a.act('cheer', { seconds: 1.6 }); yield 0.7; yield* wave(me - 0.9, 30); yield 1.3; c.tell('clap'); sound(t, 'applause_small', t.with.area.position.toArray()); yield 2.6; c.tell('sit'); a.act('read_paper', { loop: true }); yield 1.6;
  },
};
/** He tells them what to feel. What they feel when he does not look is their own business. */
const FEELINGS: Scene = {
  title: 'He tells them what to feel', moves: 'conduct_orchestra crowd_cheer watching_you bow', people: 1, cast: ['man_waistcoat'], marks: [[0, -0.05, 0]], most: 46, code: "yield joe.act('conduct_orchestra', { seconds: 10 })",
  ready(t) { crowd(t).tell('sit'); },
  *play(t) {
    const { a } = t, c = crowd(t), g = t.g as any, all = t.lot.spots.rows!.with.area.position as THREE.Vector3, z = all.z, roar = (big: boolean): void => { g.sound.play(big ? 'crowd_roar' : 'cheer_small', { at: all.toArray() }); }; a.act('conduct_orchestra', { loop: true }); yield 1.2;
    c.tell('cheer', (at: THREE.Vector3) => at.z < z - 2.6); roar(false); yield 1.3; c.tell('sit', (at: THREE.Vector3) => at.z < z - 2.6); c.tell('cheer', (at: THREE.Vector3) => at.z > z + 2.6); roar(false); yield 1.3; c.tell('sit', (at: THREE.Vector3) => at.z > z + 2.6); c.tell('cheer', (at: THREE.Vector3) => Math.abs(at.z - z) <= 2.6); yield 1.2; c.tell('cheer', null, 0.6); roar(true); yield 2.2; c.tell('sit', null, 0.1); a.stop(); yield 1.3;
    yield a.face(t.turn(180)); a.lookAt(you(t)); yield 0.7; c.tell('cheer', null, 0.7); roar(false); yield 1.6; c.tell('sit', null, 0.25); yield a.face(t.turn(0)); a.lookAt(all); yield 1.4; yield a.act('watching_you'); yield a.face(t.turn(180)); a.lookAt(you(t)); yield 0.5; c.tell('clap', (_: unknown, i: number) => i === 7, 0); yield 1.8; c.tell('sit', null, 0.1); yield a.face(t.turn(0)); yield 0.9; a.lookAt(null); yield a.act('bow'); c.tell('clap'); g.sound.play('applause_small', { at: all.toArray() }); yield 2.6; c.tell('sit'); yield 0.6;
  },
};
/** Two dozen people on the field who walk about, or stand and talk, for as long as somebody wants them to. */
const passers = (t: Take): any => { const had = t.keep.passers; if (had?.parent) return had.userData; const p = t.at(3, 0.9), q = t.at(-5.6, 7.6), c = t.g.people.crowd({ area: { from: [Math.min(p.x, q.x), Math.min(p.z, q.z)], to: [Math.max(p.x, q.x), Math.max(p.z, q.z)] }, count: 24, doing: 'walk', knows: ['dance', 'mosh'], ids: EXTRAS.slice(0, 6) }); t.things.push(c); t.keep.passers = c; return c.userData; };
/** The monster of the studio: the same rubber head at both, and it stays on. */
const beast = (t: Take, p: Person): void => { const head = (t.keep.head ??= t.prop('monster_head', { at: [t.spot.at.x, t.spot.at.z] })); if ((p as any).hat !== head) { p.hold(null, 'right'); (p as any).wear(head); } };
/** A busy street until she says cut. Then everybody stands still, but for one who has lost his film. */
const BACKGROUND: Scene = {
  title: 'Background, action!', moves: 'crowd_walk megaphone walk_in_thought cut facepalm tiptoe', people: 2, cast: ['woman_short_blond', 'grandfather'], marks: [[2.4, -0.5, -45], [-2.3, -3.1, -41]], most: 50, code: "g.people.crowd({ area, count: 60, doing: 'walk' })",
  ready(t) { passers(t).tell('back'); beast(t, t.b); },
  *play(t) {
    const { a, b } = t, c = passers(t); a.lookAt(t.at(-1, 4, 1.2)); a.act('megaphone', { seconds: 3.4 }); yield 0.9; yield a.say('Background... action!', { loud: true }); b.gait('thoughtful'); b.goTo(t.at(3.4, 3.4), { near: 0.3 }); yield 0.3; c.tell('go', null, 0.7); yield 5;
    a.act('cut'); yield 0.7; a.say('Cut!', { loud: true }); yield 0.25; c.tell('stop', null, 0.15); yield 0.8; a.lookAt(b); yield 2; yield a.say('Cut.'); yield 0.4; b.stop(); yield 0.4; b.gait(null); yield 0.4; b.lookAt(t.at(6, 3, 1.3)); yield 0.9; b.lookAt(t.at(-6, 5, 1.3)); yield 0.9; b.lookAt(a); yield 0.8; a.act('facepalm'); yield 1; b.lookAt(null); yield* goes(b, 'tiptoe', t.at(0.2, -0.4), { near: 0.3 }); c.tell('back', null, 1.2); yield a.say('Back to one, please.'); yield 0.8;
  },
};
/** Joy by order. One of them is still at it when it is over. */
const SPONTANEOUS: Scene = {
  title: 'Spontaneously, please', moves: 'crowd_dance mosh_pit megaphone dance_silly dance_wild cut', people: 2, marks: [[2.4, -0.5, -45], [-0.3, 0.1, 180]], most: 50, code: "crowd.userData.tell('dance')",
  ready(t) { passers(t).tell('back'); beast(t, t.b); },
  *play(t) {
    const { a, b } = t, c = passers(t), g = t.g as any, box = (t.keep.box ??= t.prop('boombox_black', { at: t.at(1.75, -0.1), facing: t.turn(150) })), song = (id: string): { stop(fade?: number): void } => g.sound.music(id, { from: box, gain: 3 }); a.lookAt(t.at(-1, 4, 1.2)); a.act('megaphone', { seconds: 5.2 }); yield 0.9; yield a.say('Now you are happy.', { loud: true }); yield 0.5; yield a.say('Spontaneously, please.', { loud: true }); yield 0.7;
    let plays = song('music_training_video'); c.tell('dance', null, 0.9); yield 0.5; b.act('dance_silly', { loop: true }); yield 4.6; a.act('megaphone', { seconds: 2.4 }); yield 0.7; yield a.say('Happier!', { loud: true }); plays.stop(0.1); plays = song('music_race_video'); c.tell('mosh', null, 0.5); b.act('dance_wild', { loop: true }); yield 6.4;
    a.act('cut'); yield 0.7; a.say('Cut!', { loud: true }); yield 0.2; plays.stop(0.05); c.tell('stop', null, 0.1); yield 1.1; a.lookAt(b); yield 2.4; b.stop(); yield 0.5; b.lookAt(t.at(5, 3, 1.3)); yield 0.7; b.lookAt(t.at(-6, 4, 1.3)); yield 0.8; b.lookAt(a); yield 0.9; yield a.say('Too spontaneous.'); yield 0.6; c.tell('back', null, 1.2); a.lookAt(null); b.lookAt(null); yield 1;
  },
};
/** They run for their lives, for they are paid to. He is learning his line. */
const RUN: Scene = {
  title: 'Everybody runs', moves: 'crowd_scatter crowd_talk walk_monster roar take_off_mask run_panicked', people: 3, cast: [null, null, 'man_grey_jacket'], marks: [[2.4, -0.5, -45], [-3.4, 5.8, 160], [-0.4, -0.8, -125]], most: 56, code: 'g.people.scatter([0, 0, -7])',
  ready(t) { passers(t).tell('back'); beast(t, t.b); t.c.hold(t.keep.script ??= t.prop('letter', { at: [t.spot.at.x, t.spot.at.z] }), 'right'); },
  *play(t) {
    const { a, b, c } = t, all = passers(t), g = t.g as any; c.lookAt(t.keep.script); c.reach(t.at(-0.05, -1.15, 1.2), 'right'); a.act('megaphone', { seconds: 2.4 }); yield 0.7; yield a.say('Monster!', { loud: true }); b.gait('monster'); yield b.goTo(t.at(-2.0, 2.9), { near: 0.3 }); b.act('roar'); g.sound.play('creature_growl', { at: b }); yield 0.7; g.people.scatter(b.position); g.sound.play('crowd_panic', { at: t.at(0, 4).toArray() }); yield 2.8;
    b.gait(null); yield b.goTo(t.at(-1.2, -1.2), { near: 0.15 }); b.face(t.keep.script.getWorldPosition(V(0, 0, 0))); b.lookAt(t.keep.script); yield 1.9; c.lookAt(b.joint('head')); yield 1.2; c.reach(null, 'right'); yield c.say('Is it my turn?'); yield 0.6; b.act('take_off_mask'); yield 3; b.lookAt(c); yield b.say('Yes.'); yield 0.4; c.lookAt(null); c.gait('panic'); const off = c.goTo(t.at(4.4, 5.5), { run: true }); yield 0.9; a.act('facepalm'); b.lookAt(null); const on = b.act('put_on_mask'); yield off; yield 0.4; c.gait(null); all.tell('back', null, 0.8); yield on;
  },
};
/** The first one is too early, then the other one. After that they are polite. */
const FALSE_START: Scene = {
  title: 'On your marks', moves: 'start_sprint raise_hand no_harm after_you facepalm', people: 3, cast: ['man_track_jacket', 'man_hoodie', 'woman_cardigan'], marks: [[0.2, 0.3, 0], [-0.8, 0.3, 0], [-1.9, 2.2, 170]], most: 56, code: "yield joe.act('start_sprint')",
  *play(t) {
    const { a, b, c } = t, g = t.g as any, line = (i: number) => t.mark(i).at, set = function* (): Generator<any, void, any> { c.lookAt(t.at(0, -0.3, 1.2)); yield c.say('Ready...'); c.act('raise_hand', { seconds: 2.4 }); yield 0.7; yield c.say('Set...'); }, early = function* (p: Person, i: number): Generator<any, void, any> { p.act('start_sprint'); yield 0.8; c.lookAt(p); g.sound.play('whistle_ref', { at: c }); p.goTo(t.at(i ? -0.8 : 0.2, 4.0), { run: true }); yield 0.7; const back = p.goTo(line(i), { near: 0.12 }); yield 0.9; yield back; p.face(t.turn(0)); p.act('no_harm', { seconds: 1.6 }); yield 1.2; };
    yield* set(); yield 0.2; yield* early(a, 0); yield* set(); yield 0.25; yield* early(b, 1); yield* set(); yield 0.8; yield c.say('Go!', { loud: true }); yield 1.1; a.lookAt(b); yield 0.5; b.lookAt(a); yield 0.6; a.act('after_you', { hand: 'left' }); yield 1.7; b.act('after_you', { hand: 'right' }); yield 1.9; c.act('facepalm'); yield 1.6; a.lookAt(null); b.lookAt(null);
  },
};
/** Everybody waits because the one before him does. */
const THE_QUEUE: Scene = {
  title: 'What are we waiting for?', moves: 'look_at_watch shrug squeeze_through', people: 4, cast: ['man_down_jacket', 'woman_wool_coat', 'man_feed_cap', 'woman_parka'], marks: [[0, -0.7, 0], [0.05, 0.3, 0], [-0.05, 1.3, 0], [0, 2.3, 0]], most: 60, code: "joe.gait('crowd'); joe.goTo([0, 5])",
  *play(t) {
    const all = [t.a, t.b, t.c, t.d]; yield all[0]!.act('look_at_watch'); for (let i = 0; i < 3; i++) { const p = all[i]!, q = all[i + 1]!; p.act('use'); yield 0.7; q.lookAt(p); yield q.face(p.position); if (!i) yield p.say('What are we waiting for?'); else yield 0.3; yield 0.3; yield q.act('shrug'); q.lookAt(null); yield q.face(t.turn(0)); yield 0.2; }
    const first = all[3]!; first.lookAt(t.at(0, 6, 1.3)); yield 1.5; first.lookAt(null); first.gait('crowd'); const back = first.goTo(t.at(0.05, -1.7), { near: 0.2 }); for (let i = 2; i >= 0; i--) { yield 0.7; all[i]!.lookAt(first); } yield back; first.gait(null); yield first.face(t.turn(0)); for (let i = 2; i >= 0; i--) { all[i]!.lookAt(null); all[i]!.goTo(t.at(0, 0.3 + i), { near: 0.1 }); yield 0.45; } yield 0.7; yield first.act('sigh');
  },
};
/** A train as the workshop builds it: two posts on castors, a bar between them, and a strap for everybody who has a ticket. The posts stand to the left of the bar, and it is pushed from its far end. */
const carriage = (straps: readonly number[]): THREE.Group => {
  const g = new THREE.Group(), of = (color: string, roughness: number, metalness = 0): THREE.Material => new THREE.MeshStandardMaterial({ color, roughness, metalness }), steel = of('#9aa0a5', 0.35, 0.9), hide = of('#5a3b24', 0.8), bone = of('#e7dfcc', 0.5), black = of('#1d1d1f', 0.6), put = (o: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => { o.position.set(x, y, z); g.add(o); return o; };
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m = steel): void => { const l = b.clone().sub(a); put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l.length(), 10), m), (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).quaternion.setFromUnitVectors(V(0, 1, 0), l.normalize()); }, ends = [straps[0]! - 0.25, straps[straps.length - 1]! + 0.7] as const;
  for (const z of ends) { rod(V(0.32, 0.07, z), V(0.32, 2.06, z), 0.02); rod(V(0.32, 2.06, z), V(0, 2.06, z), 0.016); rod(V(0.54, 0.07, z), V(0.05, 0.07, z), 0.018); for (const x of [0.5, 0.09]) put(new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), black), x, 0.034, z); } rod(V(0, 2.06, ends[0]), V(0, 2.06, ends[1]), 0.016);
  straps.forEach((z, i) => { put(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.17, 0.034), hide), 0, 1.98, z); put(new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 8, 18), bone), 0, 1.85, z).rotation.y = Math.PI / 2; const hold = new THREE.Object3D(); hold.name = `strap ${i}`; hold.position.set(0, 1.8, z); g.add(hold); }); [1.24, 1.02].forEach((y, i) => { const hold = new THREE.Object3D(); hold.name = `grip ${i}`; hold.position.set(0.32, y, ends[1]); g.add(hold); }); return g;
};
/** The 8:15 is late, short, and moved by hand. */
const THE_8_15: Scene = {
  title: 'The 8:15', moves: 'look_at_watch hold_strap', people: 4, cast: ['man_down_jacket', 'woman_wool_coat', 'man_feed_cap', 'woman_parka'], marks: [[-0.1, 0.05, 180], [-0.1, 1.05, 180], [-0.1, 2.05, 180], [0.46, 7.15, 180]], most: 60, code: "joe.act('hold_strap', { on: strap })",
  ready(t) {
    const d = t.d; if (!t.keep.train) { const g = (t.keep.train = carriage([-0.2, 0.8, 1.8])), along = V(0, 0, 0), ahead = t.at(0, 1).sub(t.at(0, 0)); let shakes = 0; t.things.push(g); t.g.scene.add(g); g.rotation.y = Math.PI - (t.turn(0) * Math.PI) / 180; t.keep.rolls = false;
      t.g.run(function* () { yield () => { const go = t.keep.rolls ? Math.min(4.2, Math.max(0, along.subVectors(d.position, t.spot.at).dot(ahead) - 2.95)) : 4.2, s = t.g.time; shakes += ((t.keep.rides ? 1 : 0) - shakes) * 0.05; g.position.copy(t.at(0.14, go)); g.position.y += Math.abs(Math.sin(s * 8.6)) * 0.004 * shakes; g.rotation.z = Math.sin(s * 4.3) * 0.006 * shakes; return !g.parent; }; }); }
    t.keep.rides = t.keep.rolls = false;
  },
  *play(t) {
    const { a, b, c, d } = t, g = t.keep.train as THREE.Group, at = (n: string) => g.getObjectByName(n)!, all = [a, b, c]; a.act('look_at_watch'); yield 1.1; c.lookAt(d); yield 0.4; b.lookAt(d); yield 0.6; d.reach(at('grip 0'), 'right'); d.reach(at('grip 1'), 'left'); yield 0.6; t.keep.rolls = true; const comes = d.goTo(t.at(0.46, 2.95), { near: 0.12, speed: 1.15 } as any); yield 1.2; a.lookAt(d); yield comes; for (const p of all) p.lookAt(null);
    all.forEach((p, i) => p.act('hold_strap', { on: at(`strap ${i}`), loop: true })); yield 1.5; t.keep.rides = true; yield 0.7; yield d.say('Tadum, tadum.'); yield 0.5; yield d.say('Tadum, tadum.'); yield 1.4; yield d.say('Next stop, lunch.'); t.keep.rides = false; yield 0.3; d.reach(null, 'left'); all.forEach((p) => p.act('hold_strap', { loop: true })); yield d.face(t.turn(0)); const off = d.goTo(t.at(0.46, 7.15), { near: 0.2, speed: 1.15 } as any); yield off; t.keep.rolls = false; d.reach(null, 'right');
    yield 1.2; const hand = a.joint('rightHand').getWorldPosition(V(0, 0, 0)); a.lookAt(hand); yield 1.1; a.lookAt(d); yield 0.7; a.stop(); yield 0.3; yield a.say('That was our train.'); b.stop(); yield 0.25; c.stop(); b.act('look_at_watch'); yield 1.5; yield b.say('On time, for once.'); yield 0.4;
  },
};
/** Two people insist. A third one sits down. */
const AFTER_YOU: Scene = {
  title: 'No, please', moves: 'sit_wait stand_up after_you refuse insist read_paper', people: 3, cast: ['man_grey_jacket', 'woman_wool_coat', 'man_balding'], marks: [[-0.62, 0.0, 0], [3.2, 0.7, -90], [-3.8, -0.1, 90]], most: 50, code: "yield joe.act('after_you')",
  ready(t) { t.a.sit(t.with.seat3); },
  *play(t) {
    const { a, b, c } = t, { seat3 } = t.with; if (!(a as any).seated) yield a.sit(seat3); a.act('sit_wait'); yield 0.6; yield b.goTo(t.at(0.55, 0.4), { near: 0.2 }); a.lookAt(b); yield 0.5; yield a.act('stand_up'); yield a.goTo(t.at(-1.35, 0.25), { near: 0.2 }); b.lookAt(a); yield a.face(b.position); b.face(a.position); a.act('after_you', { hand: 'left' }); yield 1.6; b.act('refuse'); yield 1.7; a.act('insist'); const comes = c.sit(seat3); yield 1.6; b.act('insist'); yield comes;
    c.act('read_paper', { loop: true }); yield 0.6; a.lookAt(c); yield 0.4; b.lookAt(c); yield 1.6; a.lookAt(b); b.lookAt(a); yield 1; a.act('shrug'); yield 0.4; yield b.act('shrug'); yield 0.4;
  },
};

// ---------------------------------------------------------------------------------------------- the house
/** A burglar in his first film. She takes him for a coat stand. */
const COAT_STAND: Scene = {
  title: 'The coat stand', moves: 'sneak_comic stand_frozen take_off_hat put_on_hat', people: 2, cast: ['man_dark_shirt', 'woman_long_cardigan'], marks: [[0.2, -1.2, 0], [0.1, -3.7, 0]], most: 50, code: "joe.act('stand_frozen', { seconds: 8 })",
  ready(t) { const { a, b } = t, o = (t.keep.hat ??= t.prop('hat_fedora', { at: [t.spot.at.x, t.spot.at.z] })); a.hold(null, 'right'); if ((a as any).hat === o) { o.removeFromParent(); (a as any).hat = null; } if ((b as any).hat !== o) { b.hold(null, 'right'); (b as any).wear(o); } const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); },
  *play(t) {
    const { a, b } = t, hook = (): THREE.Vector3 => t.at(0.3, -0.02, 1.42); yield* goes(a, 'sneak', t.at(0.45, 0.55), { near: 0.12 }); sound(t, 'creak_floor', a); a.act('stand_frozen', { loop: true }); yield 1.4; a.stop(); yield a.face(t.turn(80)); const comes = b.goTo(t.at(0.05, -1.2), { shuts: true, near: 0.2 }); yield 0.9; a.act('stand_frozen', { loop: true }); a.reach(hook(), 'right'); yield comes;
    yield 0.2; yield b.act('take_off_hat'); yield b.goTo(t.at(-0.1, -0.55), { near: 0.15 }); yield b.face(hook()); yield b.handTo(a); a.reach(hook(), 'right'); yield 0.3; a.lookAt(t.keep.hat); yield b.goTo(t.at(-1.6, 1.5), { near: 0.3 }); b.face(t.turn(80)); yield 0.6; a.stop(); a.reach(null, 'right'); a.lookAt(t.keep.hat); yield 1.3; a.lookAt(you(t)); yield 1; yield a.act('put_on_hat', { seconds: 5 }); a.lookAt(null); yield* goes(a, 'sneak', t.at(0.2, -1.1), { near: 0.2 });
  },
};
/** One wants it dark, one wants it light, and there is one switch. */
const ON_AND_OFF: Scene = {
  title: 'On. Off. On.', moves: 'switch_light no_idea shrug', people: 2, cast: ['man_blue_shirt', 'woman_cardigan'], marks: [[0.05, -0.05, 0], [-0.85, -0.45, 20]], most: 44, code: "yield joe.act('switch_light', { on: lamp_switch })",
  ready(t) { t.keep.lamp ??= t.prop('floor_lamp_brass', { at: t.at(0.94, 0.34), lit: true }); for (const l of t.keep.lamp.userData.lamps) l.on = true; },
  *play(t) {
    const { a, b } = t, { switch: s } = t.with, { lamp } = t.keep, shade = lamp.position.clone().setY(lamp.position.y + 1.4); let above = t.keep.above as any; if (!above) { const p = V(0, 0, 0); t.g.scene.traverse((o: any) => { if (o.isLamp && o.getWorldPosition(p).distanceTo(t.at(-0.05, -1.85, 2.4)) < 1.2) above = t.keep.above = o; }); }
    const click = (on: boolean): void => { sound(t, 'switch_light', s); for (const l of [above, ...lamp.userData.lamps]) if (l) l.on = on; }, flick = function* (p: Person, on: boolean): Generator<any, void, any> { const d = p.act('switch_light', { on: s }); yield 0.85; click(on); yield d; };
    yield* flick(a, false); const off = a.goTo(t.at(0.5, -0.8), { near: 0.2 }); yield 0.5; yield b.goTo(t.at(0.05, 0.0), { near: 0.12 }); yield* flick(b, true); a.lookAt(b); yield off; const back = b.goTo(t.at(-0.85, -0.45), { near: 0.2 }); yield 0.5; yield a.goTo(t.at(0.05, 0.0), { near: 0.12 }); yield* flick(a, false); b.lookAt(a); yield back; a.lookAt(b); yield a.face(b.position); yield b.face(a.position); yield 0.9;
    click(true); a.lookAt(shade); yield 0.35; b.lookAt(shade); yield 1.6; a.lookAt(b); b.lookAt(a); yield 0.6; a.act('no_idea', { hand: 'right' }); yield 0.5; yield b.act('shrug'); click(false); yield 0.7; click(true); a.lookAt(null); b.lookAt(null); yield 0.8;
  },
};
/** The star needs somebody who falls off things for him, and has the same tie. */
const THE_DOUBLE: Scene = {
  title: 'The double', moves: 'straighten_tie fix_hair finger_gun chicken_dance shake_hands', people: 2, cast: ['man_black_suit', 'man_black_suit'], marks: [[0.45, 0.3, 142], [-0.44, -0.82, -38]], most: 46, code: "joe.act('finger_gun', { hand: 'left' })",
  *play(t) {
    const { a, b } = t, as = function* (name: string, o: object, wait: number, late = 0.22): Generator<any, void, any> { a.act(name, { ...o, hand: 'right' } as any); yield late; b.act(name, { ...o, hand: 'left' } as any); yield wait; }; a.lookAt(b); b.lookAt(a); yield 0.8; yield* as('straighten_tie', {}, 3.3); yield* as('fix_hair', {}, 3.4); yield 0.5; yield* as('finger_gun', {}, 2.2, 0.3);
    a.lookAt(null); a.face(t.turn(-20)); yield 0.16; b.lookAt(null); b.face(t.turn(150)); yield 1.7; a.lookAt(b); yield 0.12; b.lookAt(a); yield 1.3; a.face(b.position); yield 0.1; yield b.face(a.position); yield 0.6; yield* as('chicken_dance', { seconds: 4.4 }, 5, 0.25); yield 0.9; yield a.act('shake_hands', { with: b }); yield a.say('You start Monday.'); yield 0.3;
  },
};
/** She has been talking since Tuesday, and does not mind who listens. */
const YES_MOTHER: Scene = {
  title: 'Yes, mother', moves: 'phone_listen dance_silly dance_easy', people: 2, cast: ['man_beige_sweater', 'woman_cardigan'], marks: [[-0.05, -0.05, 0], [0.15, -2.5, 0]], most: 50, code: "joe.act('phone_listen', { seconds: 9 })",
  ready(t) { t.a.hold(null, 'right'); t.b.hold(null, 'right'); const h = (t.keep.receiver ??= t.prop('receiver', { at: [t.spot.at.x, t.spot.at.z] })); t.g.scene.add(h); h.position.copy(t.with.table.position).add(t.at(-0.35, 0.1).sub(t.spot.at)).setY(t.with.table.position.y + 0.035); h.rotation.set(0, 0.7, 0); },
  *play(t) {
    const { a, b } = t, { table } = t.with, { receiver } = t.keep, ring = sound(t, 'phone_ring_old', t.with.phone); yield 1.3; ring.stop?.(); yield a.act('pick_up', { on: receiver }); a.act('phone_listen', { seconds: 3.4 }); yield 2; yield a.say('Yes, mother.'); yield 0.6; yield a.act('put_down', { on: table }); yield 0.2; yield a.act('dance_silly', { seconds: 4 }); yield a.act('pick_up', { on: receiver }); a.act('phone_listen', { seconds: 2.6 }); const x = b.goTo(t.at(0.42, -0.52), { near: 0.15 }); yield 0.7; yield a.say('Yes, mother.');
    yield x; b.face(a.position); b.lookAt(a); a.lookAt(b); yield a.face(b.position); yield 0.3; yield a.handTo(b); b.lookAt(null); b.act('phone_listen', { seconds: 5 }); a.lookAt(null); yield 0.5; a.act('dance_easy', { seconds: 4 }); yield 1.5; yield b.say('Yes, mother.'); yield 1.6;
  },
};
/** Bad news from upstairs. */
const CUT_SCENE: Scene = {
  title: 'Which one?', moves: 'bad_news_phone', people: 2, cast: ['man_beige_sweater', 'woman_cardigan'], marks: [[0.15, -2.5, 0], [0.2, -0.75, 10]], most: 50, code: "yield joe.act('bad_news_phone', { on: phone })",
  ready(t) { t.keep.telephone ??= t.prop('telephone', { at: t.with.table.position.clone().add(t.at(-0.38, 0.1).sub(t.spot.at)), facing: t.turn(180) }); },
  *play(t) {
    const { a, b } = t, o = t.keep.telephone, ring = sound(t, 'phone_ring_80s', o); yield 1.2; b.lookAt(o); yield 0.5; const news = b.act('bad_news_phone', { on: o }); yield () => b.busy !== 'walk'; yield 0.9; ring.stop?.(); yield 7.2; const comes = a.goTo(t.at(0.32, -0.5), { near: 0.15 }); a.lookAt(b); yield comes; a.face(b.position); yield news; b.lookAt(a); yield b.face(a.position); yield a.say('What is it?'); yield 0.4; yield b.say('They have cut a scene.'); yield 0.9; yield a.say('Which one?'); yield 0.5;
    b.lookAt(you(t)); yield 0.9; a.lookAt(you(t)); yield 0.4; yield b.say('This one.'); yield 0.8; a.lookAt(null); b.lookAt(null); a.goTo(t.at(0.15, -2.5), { near: 0.25 }); yield 0.5; yield b.goTo(t.at(-0.2, -2.3), { near: 0.3 });
  },
};
/** Haunted house, take nine. The ghost has overslept. */
const LATE_GHOST: Scene = {
  title: 'The ghost is late', moves: 'creep_softly what_was_that walk_rushed gasp relief', people: 2, cast: ['man_beige_sweater', 'man_dark_shirt'], marks: [[1.35, 0.1, 30], [0.45, -2.1, 0]], most: 46, code: "joe.gait('softly'); joe.goTo(stairs.head)",
  ready(t) { const o = (t.keep.sheet ??= t.prop('ghost_sheet', { at: [t.spot.at.x, t.spot.at.z] })), { b } = t, d = t.lot.spots.hall?.with.door; if (d && d.angle > 1) d.close(0.4); if ((b as any).hat !== o) { b.hold(null, 'right'); (b as any).wear(o); } },
  *play(t) {
    const { a, b } = t, { foot, head } = t.with, on = (k: number): THREE.Vector3 => foot.position.clone().lerp(head.position, k); a.gait('softly'); const up = a.goTo(on(0.24), { near: 0.2 }); yield 2.2; sound(t, 'creak_floor', a); yield up; yield 0.4; a.gait(null); a.lookAt(on(1.1)); a.act('what_was_that', { seconds: 3.4 }); yield 1.4; b.gait('rushed'); const late = b.goTo(on(0.02), { near: 0.15, shuts: true }); yield 1.5; a.lookAt(b); yield late; yield 0.4; b.gait(null); yield b.face(a.position); b.lookAt(a);
    yield a.face(b.position); yield 0.3; a.act('gasp', { seconds: 1.8 }); yield 0.2; b.act('gasp', { seconds: 1.6 }); yield 2; yield b.say('Sorry. Am I late?'); yield 0.6; a.act('relief', { seconds: 2 }); yield 1.7; yield a.say('Second floor.'); a.lookAt(null); b.lookAt(null); const first = a.goTo(head.position, { near: 0.3 }); yield 0.9; yield b.goTo(on(0.55), { near: 0.35 }); yield first; yield 0.7; b.goTo(t.mark(1).at, { near: 0.3 }); /* he first, or they would meet on the stairs */ yield 2.6;
  },
};
/** They listen at the door until somebody opens it. */
const EARS: Scene = {
  title: 'Somebody is in there', moves: 'listen_at_door tiptoe cup_ear fall_forward knock walk_cool', people: 3, cast: ['man_beige_sweater', 'woman_pink_blouse', 'woman_long_cardigan'], marks: [[0.0, 0.15, 0], [2.0, -0.9, -20], [0.6, 2.4, 180]], most: 46, code: "joe.act('listen_at_door', { on: door, seconds: 7 })",
  ready(t) { const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); },
  *play(t) {
    const { a, b, c } = t, { door } = t.with; a.act('listen_at_door', { on: door, seconds: 12 }); yield 2.4; yield* goes(b, 'tiptoe', t.at(0.8, 0.1), { near: 0.15 }); yield b.face(t.at(0, 0.8)); a.lookAt(b); yield 0.5; b.act('cup_ear', { hand: 'right' }); a.lookAt(null); yield 2.6; const opens = c.goTo(t.at(1.0, 1.75), { near: 0.2 }); door.open(0.35); sound(t, 'door_handle', door.position.toArray()); yield 0.3;
    b.lookAt(c); yield a.act('fall_forward'); yield opens; c.face(a.position); c.lookAt(a); yield 0.8; b.lookAt(a); yield 0.9; b.lookAt(t.at(0.62, 0.8, 1.6)); yield b.face(t.at(0.62, 0.8)); yield b.act('knock', { on: t.at(0.62, 0.72, 1.45) } as any); yield b.say('Solid.'); yield 0.6; b.lookAt(null); yield* goes(b, 'cool', t.mark(1).at, { near: 0.3 });
  },
};
/** She has come to wake him, with a megaphone. */
const QUIET: Scene = {
  title: 'Quiet on the set', moves: 'lie_bed megaphone hush tiptoe', people: 2, cast: ['mechanic', 'woman_long_cardigan'], marks: [[0.0, 0.1, 0], [1.6, 1.9, -160]], most: 60, stays: true, code: "yield joe.act('lie_bed', { on: bed })",
  ready(t) { t.b.hold((t.keep.horn ??= t.prop('megaphone', { at: [t.spot.at.x, t.spot.at.z] })), 'right'); if ((t.a as any).busy !== 'lie_bed') t.a.act('lie_bed', { on: t.with.bed }); },
  *play(t) {
    const { a, b } = t, bed = t.with.bed; if ((a as any).busy !== 'lie_bed') yield a.act('lie_bed', { on: bed }); const snores = sound(t, 'snore', a.joint('head')); yield 1.2; yield* goes(b, 'determined', t.at(0.55, -0.1), { near: 0.2 }); b.lookAt(a.joint('head')); yield b.face(bed.position); yield 0.5; b.act('megaphone', { seconds: 2.4 }); yield 2.2; b.stop(); yield 1.1; b.lookAt(you(t)); yield b.face(you(t).position); yield 0.3; yield b.act('hush'); b.lookAt(null); yield* goes(b, 'tiptoe', t.mark(1).at, { near: 0.3 }); b.face(t.mark(1).facing); yield 0.8; snores?.stop?.(0.6);
  },
};
/** She has practised it for years, and somebody believes every word. */
const AND_THE_WINNER: Scene = {
  title: 'And the winner is', moves: 'who_me gasp touched thank_audience applaud curtsey', people: 2, cast: ['woman_red_blazer', 'woman_wool_coat'], marks: [[0, -0.1, 0], [2.2, -1.25, -60]], most: 46, code: "yield june.act('thank_audience')",
  *play(t) {
    const { a, b } = t, { mirror } = t.with; a.lookAt(mirror); yield 0.7; a.act('gasp', { seconds: 1.9 }); yield 1.9; yield a.act('who_me', { hand: 'right' }); yield a.act('touched', { hand: 'right' }); const x = b.goTo(t.at(1.35, -0.5), { near: 0.2 }); yield a.say('I did not prepare anything.'); yield x; b.face(a.position); b.lookAt(a); yield 0.4; yield a.act('thank_audience'); yield 0.3; b.act('applaud', { seconds: 5 }); sound(t, 'applause_small', b); yield 0.6; a.act('stand_frozen', { seconds: 1.4 }); yield 1.4; a.lookAt(b); yield a.face(b.position); yield 1.1; yield a.act('curtsey'); yield 0.4; b.act('wipe_tears'); yield 2; a.lookAt(null); b.lookAt(null);
  },
};
/** The burglar needs a place to hide, and is not the first. */
const OCCUPIED: Scene = {
  title: 'Occupied', moves: 'sneak_comic startle open_cupboard no_harm stand_frozen nod', people: 2, cast: ['man_dark_shirt', 'woman_navy_suit'], marks: [[1.9, -0.9, 60], [0.2, 1.12, 180]], most: 46, code: "yield joe.act('open_cupboard', { on: wardrobe })",
  ready(t) { const { b } = t; for (const p of t.with.wardrobe.parts) if (p.isOpen) p.close(0.4); const home = { at: t.at(0.2, 1.12, 0.09), facing: t.turn(180) }; (t as any).asides[1] = home; /* she lives in there, also while others play */ b.position.copy(home.at); b.heading = home.facing; (b as any).body.ground = null; /* its floor is higher than hers: she stands behind the drawers */ b.act('hands_behind', { loop: true }); },
  *play(t) {
    const { a, b } = t, w = t.with.wardrobe, doors = w.parts.filter((p: any) => /left|right/.test(p.name)), all = (open: boolean, seconds: number): void => { for (const p of doors) if (open) p.open(seconds); else p.close(seconds); }; yield* goes(a, 'sneak', t.at(0.2, -0.3), { near: 0.2 }); sound(t, 'creak_floor', t.at(3, -2).toArray()); yield a.act('startle', { seconds: 2 }); const opens = a.act('open_cupboard', { on: w }); yield () => doors.some((p: any) => p.amount > 0.3) || opens.done; for (const p of doors) if (!p.hand) p.open(0.6);
    b.lookAt(a); a.lookAt(b.joint('head')); yield opens; yield 0.6; yield b.say('Occupied.'); yield 0.2; a.act('no_harm', { seconds: 1.6 }); yield 0.5; a.say('Sorry.'); all(false, 0.7); yield 1.3; a.lookAt(null); yield a.goTo(t.at(-1.0, 0.5), { near: 0.15 }); yield a.face(t.turn(150)); a.act('stand_frozen', { loop: true }); yield 1.6; all(true, 0.6); yield 0.5; b.lookAt(a); yield 0.9; yield b.say('First time?'); yield 0.5; a.stop(); a.lookAt(b.joint('head')); yield a.act('nod'); all(false, 0.6); yield 0.9; a.lookAt(null);
  },
};
/** Out there they make several films at once, and the window is thin. */
const WHAT_IS_ON: Scene = {
  title: 'What is on today?', moves: 'yawn open_window cup_ear close_window flinch bow', people: 1, cast: ['man_beige_sweater'], marks: [[0.1, -0.3, 0]], most: 60, code: "yield joe.act('open_window', { on: window })",
  ready(t) { for (const p of t.with.window.parts) if (p.isOpen) p.close(0.4); },
  *play(t) {
    const { a } = t, { window: w } = t.with, out = t.at(0, 2.5, 1.2).toArray(), on = (...ids: string[]): (() => void) => { const all = ids.map((id) => sound(t, id, out)); return () => { for (const s of all) s?.stop?.(0.25); }; }; yield a.act('yawn', { seconds: 3 }); yield a.act('open_window', { on: w }); let off = on('bed_jungle', 'bird_crow'); yield 0.4; yield a.act('cup_ear', { hand: 'right' }); a.act('close_window', { on: w }); yield 1.3; off(); yield 1.6; a.lookAt(you(t)); yield 1.2; a.lookAt(null);
    yield a.act('open_window', { on: w }); off = on('battle_far', 'explosion_far'); yield 0.3; a.act('flinch', { seconds: 1.6 }); yield 1.5; a.act('close_window', { on: w }); yield 1.2; off(); yield 2.4; yield a.act('open_window', { on: w }); off = on('applause_big'); yield 1.2; a.act('touched'); yield 1.8; yield a.act('bow'); yield 0.6; off();
  },
};
/** There is one basin, one mirror, and, it turns out, one toothbrush. */
const TOOTHBRUSH: Scene = {
  title: 'Is this yours?', moves: 'brush_teeth', people: 2, cast: ['man_blue_shirt', 'woman_cardigan'], marks: [[0.1, -0.05, 0], [0.7, -1.7, 10]], most: 46, code: "yield joe.act('brush_teeth')",
  ready(t) { t.a.hold((t.keep.brush ??= t.prop('toothbrush', { at: [t.spot.at.x, t.spot.at.z] })), 'right'); t.b.hold(null, 'right'); },
  *play(t) {
    const { a, b } = t; a.lookAt(t.with.mirror); a.act('brush_teeth', { seconds: 9 }); yield 2.2; yield b.goTo(t.at(0.75, -0.1), { near: 0.15 }); b.lookAt(t.with.mirror); yield b.face(t.at(0.2, 0.9)); yield 1.5; b.lookAt(a.joint('rightHand')); yield 1.8; a.lookAt(b); yield 0.7; a.stop(); yield 0.6; a.lookAt(t.keep.brush); yield 1.1; a.lookAt(b); yield a.face(b.position); yield b.face(a.position); yield a.say('Is this yours?'); yield 1; yield a.handTo(b); yield 0.4; b.lookAt(t.keep.brush); yield 1.2; yield b.say('Not any more.'); yield b.handTo(a); yield 0.8; a.lookAt(null); yield b.goTo(t.mark(1).at, { near: 0.25 });
  },
};
/** Every book begins with one word. */
const THE_WRITER: Scene = {
  title: 'It is a start', moves: 'type sigh stretch_arms nod', people: 2, cast: ['man_diamond_sweater', 'woman_navy_suit'], marks: [[-0.1, -0.3, 0], [0.7, -1.9, 20]], most: 50, stays: true, code: "yield joe.act('type', { seconds: 9 })",
  ready(t) { if (!(t.a as any).seated) t.a.sit(t.with.seat); },
  *play(t) {
    const { a, b } = t, { seat, desk } = t.with, page = desk.position.clone().setY(desk.position.y + 0.12); if (!(a as any).seated) yield a.sit(seat); a.lookAt(page); yield 0.8; a.act('type', { seconds: 1.6 }); sound(t, 'typewriter_typing', a)?.stop?.(0.5); yield 2; a.lookAt(null); yield a.act('sigh'); const pleased = a.act('stretch_arms'); yield 3.4; const x = b.goTo(t.at(-0.75, 0.75), { near: 0.2 }); yield pleased; yield x; yield b.face(page); b.lookAt(page); a.lookAt(b); yield 1.3; yield b.say('"The."'); yield 1.1; b.lookAt(a); yield 0.6; yield a.say('It is a start.'); yield 0.9; yield b.act('nod'); b.lookAt(null); a.lookAt(page); b.goTo(t.mark(1).at, { near: 0.3 }); yield 1.2; a.act('type', { seconds: 1.4 }); yield 2.4; a.lookAt(null);
  },
};
/** He searches the horizon. She stands beside him. */
const FAR_AWAY: Scene = {
  title: 'Nobody for miles', moves: 'binoculars wave flinch', people: 2, cast: ['man_diamond_sweater', 'woman_leather_jacket'], marks: [[-0.4, 0.1, 0], [1.9, -0.3, -80]], most: 46, code: "joe.act('binoculars', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; a.act('binoculars', { loop: true }); yield 2; a.lookAt(t.at(-6, 9, 0.4)); yield b.goTo(t.at(0.55, 0.15), { near: 0.15 }); b.lookAt(a); yield b.face(a.position); yield 0.8; b.act('wave', { hand: 'left' }); a.lookAt(t.at(-1, 12, 0.8)); yield 1.6; a.lookAt(t.at(4, 10, 1)); yield 1.4; yield a.face(t.turn(-55)); a.lookAt(b.joint('head')); yield 1.4; a.stop(); a.act('flinch', { hand: 'right' }); yield 2.4; yield b.say('Anybody there?'); yield 0.8; yield a.say('No.'); yield 0.6; a.lookAt(null); b.lookAt(null);
  },
};

export const STANDING: Record<string, readonly Scene[]> = {
  guard_post: [SMILE, BARRIER, COPY], sign_in: [AUTOGRAPH, NOT_ON_THE_LIST], lot_map: [STAGE_5], gate_bench: [FOR_YOU, CATCHING],
  kerb_sedan: [KEYS], back_seat: [THE_STAR], traffic_stop: [PARKED], junction: [NO_TRAFFIC, MAKE_WAY], hitchhiker: [BOTH_WAYS], motorcycle: [THE_CHASE], pump: [WATER], wheel_change: [ONE_OVER], pickup: [PREPARED], van: [CROWD_OF_TWO], breakdown: [HANDBRAKE], backing_out: [LOST],
  rows: [THE_WAVE], speaker: [FEELINGS], arena: [BACKGROUND, SPONTANEOUS, RUN], arena_line: [FALSE_START], extras: [THE_QUEUE, THE_8_15], extras_chairs: [AFTER_YOU],
  hall: [COAT_STAND], hall_switch: [ON_AND_OFF], hall_mirror: [THE_DOUBLE], hall_phone: [YES_MOTHER, CUT_SCENE], stairs: [LATE_GHOST], bedroom_door: [EARS], bed: [QUIET], dresser: [AND_THE_WINNER], wardrobe: [OCCUPIED], bedroom_window: [WHAT_IS_ON], basin: [TOOTHBRUSH], desk: [THE_WRITER], roof_deck: [FAR_AWAY],
};

