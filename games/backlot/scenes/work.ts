import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Workshop, gymnasium, garage and garden: where things are made for films, and people for them. Nothing here weighs what it says on it. Some turn up at several places: the apprentice who does as he is told, the actor who has to look like a boxer by Monday, and the
 * woman from props, who can do all of it better and never says so.
 */
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), you = (t: Take): any => t.g.player, sound = (t: Take): any => (t.g as any).sound;
/** Where a mark or a thing is in the world. */
const place = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(V(0, 0, 0));
const near = (p: Person, q: { x: number; z: number }): number => Math.hypot(p.position.x - q.x, p.position.z - q.z);
/** Several people at once, each in his own time: goes on when all of them are through. */
const together = (t: Take, ...all: Generator<any, void, any>[]): (() => boolean) => {
  const left = all.map((go) => ({ go, what: null as any, until: 0 })); return () => { for (const q of [...left]) for (;;) { const w = q.what; if (typeof w === 'number' ? t.g.time < q.until : w && (typeof w === 'function' ? !w() : !w.done)) break; const r = q.go.next(); if (r.done) { left.splice(left.indexOf(q), 1); break; } q.what = r.value; if (typeof r.value === 'number') q.until = t.g.time + r.value; } return !left.length; };
};
/** A thing this spot keeps from take to take. `lies`: before every take it is out of everybody's hands and back at its place, looking `turn` degrees to the right of the way the spot looks. */
const thing = (t: Take, id: string, at: THREE.Vector3, turn = 180, name = id): THREE.Object3D => (t.keep[name] ??= t.prop(id, { at: at.toArray(), facing: t.turn(turn) }));
const lies = (t: Take, o: THREE.Object3D, at: THREE.Vector3, turn = 180): THREE.Object3D => { for (const p of t.all) for (const h of ['right', 'left'] as const) if (p.holding(h) === o) p.hold(null, h); if (o.parent !== t.g.scene) t.g.scene.add(o); o.position.copy(at); o.rotation.set(0, ((180 - t.turn(turn)) * Math.PI) / 180, 0); o.visible = true; o.updateMatrixWorld(true); return o; };
/** Empty hands, and nothing on the floor that an earlier take has left there. */
const empty = (t: Take): void => { for (const p of t.all) { p.hold(null, 'right'); p.hold(null, 'left'); } };
/** Holds his hands so far apart, standing or on his way: a measure that must not get lost. Until he is there, or for so many seconds. */
const measured = (t: Take, p: Person, wide: number, until: { done: boolean } | number): (() => boolean) => {
  const from = t.g.time; return () => { const h = (p.heading * Math.PI) / 180, F = V(Math.sin(h), 0, -Math.cos(h)), L = V(-Math.cos(h), 0, -Math.sin(h)), at = (k: number) => p.position.clone().setY(p.position.y + 1.16).addScaledVector(F, 0.4).addScaledVector(L, (k * wide) / 2); p.reach(at(1), 'left'); p.reach(at(-1), 'right'); return typeof until === 'number' ? t.g.time - from > until : until.done; };
};
/** Carries what he has in his arms over there, and puts his feet down before he walks like himself again. */
const carries = function* (p: Person, to: THREE.Vector3, near_ = 0.15): Generator<any, void, any> { p.gait('carry'); yield p.goTo(to, { near: near_ }); yield 0.35; p.gait(null); yield 0.1; };
/** Out of his hands and down to the floor, as heavy as it is. */
const falls = function* (t: Take, p: Person, o: THREE.Object3D, rests: number): Generator<any, void, any> { o.updateWorldMatrix(true, false); const m = o.matrixWorld.clone(); for (const h of ['right', 'left'] as const) if (p.holding(h) === o) p.hold(null, h); t.g.scene.add(o); m.decompose(o.position, o.quaternion, o.scale); let v = 0; const floor = t.spot.at.y + rests; yield () => { v += 9.81 / 60; o.position.y = Math.max(floor, o.position.y - v / 60); return o.position.y <= floor; }; };
/** Where something of the lot stood before anybody moved it: it outlives the people who play with it. */
const homes = new WeakMap<object, THREE.Vector3>(), homeOf = (o: { position: THREE.Vector3 }): THREE.Vector3 => { let h = homes.get(o); if (!h) homes.set(o, (h = o.position.clone())); return h; };
/** The trolley is back at the near end, its bar to whoever comes from behind. */
const cartHome = (t: Take): void => { const cart = t.with.trolley as THREE.Object3D, at = homeOf(cart); (t.g as any).world.remove(cart); (t.g as any).world.add(cart, { at, facing: t.turn(180), solid: 'mesh' }); };
const lets = (p: Person): void => { p.reach(null, 'left'); p.reach(null, 'right'); };

// ---------------------------------------------------------------------------------------------- the workshop
/** The board on the table, with a nail that is in so far. */
const nails = (t: Take, k: number): void => { empty(t); (t.keep.nail_board ??= t.with.nails ?? thing(t, 'nail_board', t.at(0, 0.86, 0.8), 0)).userData['work'](k); };
/** She has said it once. */
const HARDER: Scene = {
  title: 'Harder', moves: 'hit_thumb arms_folded look_closely', people: 2, cast: ['man_checked_shirt', 'woman_leather_jacket'], marks: [[0, 0.3], [1.2, 0.55, 105]], code: "yield joe.act('hit_thumb', { on: nail })",
  ready(t) { nails(t, 0); },
  *play(t) {
    const { a, b } = t, nail = t.keep.nail_board as THREE.Object3D; b.act('arms_folded', { seconds: 9 }); b.lookAt(place(nail)); const x = a.act('hit_thumb', { on: nail }); yield 2.5; yield b.say('Harder.'); yield 1.9; b.lookAt(a); yield x; b.stop(); yield 0.3;
    yield b.goTo(t.at(0.88, 0.36), { near: 0.12 }); const y = a.face(b.position); yield b.face(a.position); a.lookAt(b); b.lookAt(a.joint('leftHand')); yield y; b.act('look_closely', { seconds: 2.2 }); yield 1.7; a.lookAt(a.joint('leftHand')); yield 0.8; b.lookAt(a); yield b.say('Wrong nail.'); yield 0.9; a.lookAt(b); yield 0.6;
  },
};
/** Fire in the hole. */
const STAND_BACK: Scene = {
  title: 'Stand back', moves: 'hammer cover_ears rub_hands look_closely thumbs_up', people: 2, cast: ['man_checked_shirt', 'woman_leather_jacket'], marks: [[0, 0.3], [1.2, 0.55, 105]],
  ready(t) { nails(t, 0.1); },
  *play(t) {
    const { a, b } = t, nail = t.keep.nail_board as THREE.Object3D; a.lookAt(place(nail)); yield a.act('rub_hands'); a.lookAt(b); b.lookAt(a); yield a.say('Stand back.'); const x = b.goTo(t.at(2.4, -1.8), { near: 0.25 }); yield 0.9; a.lookAt(null); yield x; yield 0.35; yield b.face(a.position); yield 0.25; b.act('cover_ears', { seconds: 60 }); yield 0.9; a.lookAt(b); yield 0.5; a.act('nod'); yield 0.9; a.lookAt(null);
    a.act('hammer', { on: nail }); yield 2.35; a.stop(); yield 0.35; yield a.goTo(t.at(0.02, 0.2), { near: 0.07, facing: place(nail) }); /* half a step back: whoever bends down to look goes forward with it */ yield a.act('look_closely', { seconds: 2 }); a.lookAt(b); yield a.say('That will hold.'); b.stop(); yield 0.7; yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null);
  },
};
/** Measure once, cut three times. */
const TOO_SHORT: Scene = {
  title: 'Still too short', moves: 'saw arms_folded scratch_head think sand', people: 2, cast: ['worker_tool_belt', 'man_hoodie'], marks: [[0, -0.1], [-0.6, 2.15, 180]], most: 50, code: "yield joe.act('saw', { on: plank })",
  ready(t) { empty(t); thing(t, 'plank', t.at(0.2, 1.05, 0.79), 0).userData['work'](0); },
  *play(t) {
    const { a, b } = t, plank = t.keep.plank as THREE.Object3D, end = t.at(-0.35, 1.05, 0.85); b.act('arms_folded', { seconds: 15 }); b.lookAt(place(plank)); yield a.act('saw', { on: plank }); yield 0.3; a.lookAt(end); b.lookAt(end); yield 0.5; yield measured(t, a, 0.42, 1.3); lets(a); a.act('scratch_head'); yield 1.6;
    a.lookAt(b); b.lookAt(a); yield a.say('I have cut it three times.'); yield 0.5; a.lookAt(end); yield a.say('And it is still too short.'); yield 0.7; b.lookAt(end); b.act('think'); yield 1.6; a.lookAt(null); const z = a.act('sand', { on: t.at(-0.05, 1.05, 0.82), seconds: 4 }); yield 2.6; b.lookAt(a); yield z; b.lookAt(null);
  },
};
/** The measure is in his hands, and it has to get over there. */
const MEASURE: Scene = {
  title: 'From here to there', moves: 'wave grab_head raise_hand', people: 2, cast: ['worker_tool_belt', 'man_hoodie'], marks: [[3.0, 4.0, 100], [0.5, 1.75, 180]], most: 60, code: "joe.reach([0.3, 1.2, -4], 'left')",
  *play(t) {
    const { a, b } = t, board = t.at(0.4, 1.05, 0.85), wide = 0.62, off = t.at(-1.9, 3.1), mid = t.at(-0.8, 2.6); b.lookAt(board); yield measured(t, b, wide, 1.7); let way = b.goTo(mid, { near: 0.25 }); const c = a.goTo(t.at(1.5, 3.5), { near: 0.3 }); yield measured(t, b, wide, way); a.lookAt(b); yield measured(t, b, wide, c);
    yield measured(t, b, wide, a.face(b.position)); a.act('wave'); yield measured(t, b, wide, 0.7); b.lookAt(a); yield measured(t, b, wide, b.face(a.position)); yield measured(t, b, wide, 0.35); lets(b); yield b.act('wave'); yield 0.5; b.lookAt(b.joint('leftHand')); yield 0.8; b.lookAt(b.joint('rightHand')); yield 0.8; b.act('grab_head'); yield 1.8;
    b.lookAt(board); yield b.goTo(t.at(0.5, 1.75), { near: 0.12 }); yield b.face(t.turn(180)); yield measured(t, b, wide, 1.2); way = b.goTo(mid, { near: 0.25 }); yield measured(t, b, wide, way); a.lookAt(b); a.act('raise_hand', { seconds: 2 }); b.lookAt(a); yield measured(t, b, wide, b.face(a.position)); yield measured(t, b, wide, b.say('Do not.')); yield measured(t, b, wide, 0.3); a.stop();
    b.lookAt(null); yield measured(t, b, wide, b.goTo(off, { near: 0.3 })); yield measured(t, b, wide, b.goTo(t.at(-2.2, 5), { near: 0.4 })); lets(b); a.lookAt(null);
  },
};
/** All the work was done before she came. */
const LOOSENED: Scene = {
  title: 'He had loosened it', moves: 'wrench wipe_brow aching_back nod', people: 2, cast: ['mechanic', 'woman_leather_jacket'], marks: [[0.1, -0.1], [-2.3, 0.5, -90]], most: 50, code: "yield joe.act('wrench', { on: gears })",
  ready(t) { empty(t); thing(t, 'gear_case', t.at(0.2, 0.5, 0.81), 0).userData['work'](0); },
  *play(t) {
    const { a, b } = t, gears = t.keep.gear_case as THREE.Object3D, top = place(gears).setY(t.spot.at.y + 0.95); a.act('wrench', { on: gears }); yield 1.2; const x = b.goTo(t.at(-0.85, -0.05), { near: 0.12 }); yield x; b.face(place(gears)); b.lookAt(a); yield 2.4; a.stop(); yield 0.4; yield a.act('wipe_brow'); a.act('aching_back'); yield 1.5; a.lookAt(b); yield a.say('It does not move.');
    yield 0.4; const y = a.goTo(t.at(1.15, -0.25), { facing: b, near: 0.15 } as any); yield 0.7; yield b.goTo(t.at(0.2, -0.12), { near: 0.1 }); yield b.face(top); yield y; b.lookAt(top); a.lookAt(top); b.reach(top, 'right'); yield 0.5; let k = 0; yield () => { k = Math.min(1, k + 1 / 75); gears.userData['work'](k); return k >= 1; }; b.reach(null, 'right'); yield 0.7; b.lookAt(a); yield 0.6; a.lookAt(b); yield a.say('I had loosened it.'); yield 0.8; b.act('nod'); yield 0.9;
  },
};
/** Nobody knows what it is for. */
const WHAT_FOR: Scene = {
  title: 'What is it for?', moves: 'look_closely rub_chin scratch_head idea nod', people: 2, cast: ['mechanic', 'woman_leather_jacket'], marks: [[0.55, -0.2, 0], [-2.3, 0.5, -90]], most: 50, code: "yield joe.act('look_closely', { seconds: 3 })",
  ready(t) { empty(t); thing(t, 'gear_case', t.at(0.2, 0.5, 0.81), 0).userData['work'](0); t.b.hold(thing(t, 'coffee_cup', t.at(-2.5, 1.2))); },
  *play(t) {
    const { a, b } = t, gears = t.keep.gear_case as THREE.Object3D, cup = t.keep.coffee_cup as THREE.Object3D, top = t.at(0.2, 0.5, 0.975); a.lookAt(place(gears)); a.act('rub_chin', { seconds: 3 }); const x = b.goTo(t.at(-0.45, -0.12), { near: 0.12 }); yield 2.8; yield a.act('look_closely', { seconds: 2.4 }); yield x; b.face(place(gears)); b.lookAt(place(gears)); yield a.act('scratch_head'); a.lookAt(b); yield a.say('What is it for?');
    yield 1.1; b.reach(top.clone().add(V(0, 0.05, 0)), 'right'); yield 0.6; b.hold(null, 'right'); t.g.scene.add(cup); cup.position.copy(top); cup.rotation.set(0, 0.6, 0); b.reach(null, 'right'); sound(t).play('small_button', { at: top }); a.lookAt(top); yield 1.6; a.lookAt(b); yield 0.4; yield a.act('idea'); b.act('nod'); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** They are for the scene in the harbour. */
const HEAVY: Scene = {
  title: 'This one is heavy', moves: 'crack_knuckles lift_heavy wipe_brow lift_box', people: 2, cast: ['man_dark_tshirt', 'woman_short_blond'], marks: [[-0.35, 0.15, -90], [0.95, 1.25, 150]], most: 60, code: "yield joe.act('lift_heavy', { on: crate })",
  ready(t) { empty(t); lies(t, thing(t, 'cardboard_box', t.at(0.35, 0.15), 180, 'crate'), t.at(0.35, 0.13), 180); },
  *play(t) {
    const { a, b } = t, crate = t.keep.crate as THREE.Object3D; b.lookAt(a); a.lookAt(place(crate)); yield a.act('crack_knuckles'); yield a.act('lift_heavy', { on: crate }); a.lookAt(b); yield a.act('wipe_brow'); yield a.say('This one is heavy.'); yield 0.6; b.lookAt(crate); yield 0.8;
    const y = a.goTo(t.at(-0.9, 0.55), { facing: crate, near: 0.15 } as any); yield b.act('lift_box', { on: crate }); yield y; b.lookAt(a); a.lookAt(b); yield 1.1; b.lookAt(null); yield together(t, carries(b, t.at(1.9, 0.1)), (function* () { yield 1.2; yield a.say('It was, just now.'); })()); a.lookAt(null);
  },
};
/** The list says twenty. */
const NUMBER_TWENTY: Scene = {
  title: 'Number twenty', moves: 'write sit look_around shrug', people: 2, cast: ['man_dark_tshirt', 'woman_short_blond'], marks: [[0.55, 0.55, 0], [-0.75, 0.35, -40]], most: 50, code: "yield joe.sit(crate)",
  ready(t) { empty(t); t.b.hold(thing(t, 'clipboard', t.at(-0.8, 0.4)), 'left'); },
  *play(t) {
    const { a, b } = t, { low } = t.with; yield a.sit(low); yield b.pointAt(place(t.with.stack), { seconds: 1 }); yield b.say('Eighteen. Nineteen.'); b.act('write', { seconds: 2.4 }); yield 2.6; b.lookAt(a); a.lookAt(b); yield b.say('One is missing.'); yield 0.5; a.lookAt(null); b.act('look_around'); a.lookAt(t.at(1.9, 0.9, 0.3)); yield 1.2; a.lookAt(t.at(-1.6, 0.2, 0.3)); yield 1.4; b.stop(); a.lookAt(b); b.lookAt(a); yield a.act('shrug');
    b.act('write', { seconds: 1.5 }); yield 1.6; b.stop(); b.lookAt(null); const x = b.goTo(t.at(-2.4, -0.2), { near: 0.3 }); yield 1.4; a.lookAt(null); yield a.goTo(t.at(0.35, 0.75), { near: 0.15 }); yield 0.3; yield a.face(place(low)); a.lookAt(place(low)); yield 1.4; yield x; a.lookAt(you(t)); yield 0.9; yield a.say('Twenty.'); yield 0.5; a.lookAt(null);
  },
};
/** As if it were made of glass. */
const FRAGILE: Scene = {
  title: 'This side up', moves: 'carry_together calm_down sigh', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[-1.0, -4.3, 0], [-2.3, -3.1, 180]], most: 60, code: "yield june.act('carry_together', { with: joe, on: crate, to: [2.5, -3] })",
  ready(t) { empty(t); cartHome(t); lies(t, thing(t, 'crate_wood', t.at(-1.6, -3.7), 0, 'crate'), t.at(-1.6, -3.7), 0); },
  *play(t) {
    const { a, b } = t, crate = t.keep.crate as THREE.Object3D; a.lookAt(crate); b.lookAt(crate); yield 0.4; a.act('calm_down'); yield a.say('Gently.'); yield b.act('carry_together', { with: a, on: crate, to: t.at(-1.5, -0.9) } as any); a.lookAt(b); b.lookAt(a); yield 0.5; a.act('sigh'); yield 1.6; sound(t).play('glass_break', { at: crate, gain: 0.8 }); a.lookAt(crate); b.lookAt(crate); yield 1.5; a.lookAt(b); b.lookAt(a); yield 1.2;
    a.lookAt(you(t)); yield 0.8; b.lookAt(null); const x = b.goTo(t.at(-3.4, -3.4), { near: 0.3 }); yield 0.3; a.lookAt(null); const y = a.goTo(t.at(-0.2, -4.4), { near: 0.3 }); sound(t).play('whistle_human', { at: a, gain: 0.5 }); yield x; yield y;
  },
};
/** Eighty pounds of rubber wheels, and what lies on it. */
const MIND_YOUR_BACKS: Scene = {
  title: 'Mind your backs', moves: 'trolley shoo stop wipe_brow shrug', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[0, -4.75], [-0.85, -2.6, 0]], most: 60, code: "yield joe.act('trolley', { on: trolley, seconds: 7 })",
  ready(t) { empty(t); cartHome(t); const cart = t.with.trolley as THREE.Object3D, o = thing(t, 'duck_decoy', t.at(0, -3.7)); for (const p of t.all) if (p.holding() === o) p.hold(null); cart.add(o); o.position.set(0, 0.505, -0.14); o.rotation.set(0, 0.2, 0); },
  *play(t) {
    const { a, b } = t, cart = t.with.trolley as THREE.Object3D, duck = t.keep.duck_decoy as THREE.Object3D; b.lookAt(t.at(0, 5, 1.4)); yield b.act('stop'); yield b.say('Mind your backs!'); const push = a.act('trolley', { on: cart, seconds: 3.6 }), x = b.goTo(t.at(-0.75, 0.2), { near: 0.3 }); yield 1.2; b.act('shoo'); yield b.say('Heavy load coming through!'); yield push; yield x; b.lookAt(a); b.face(a.position); a.act('wipe_brow'); yield 1.8;
    yield b.goTo(cart.localToWorld(V(0.72, 0, -0.2)).setY(t.spot.at.y), { near: 0.12 }); yield b.face(place(duck)); b.lookAt(duck); yield 0.5; b.reach(place(duck).add(V(0, 0.12, 0)), 'right'); yield 0.7; t.g.scene.attach(duck); b.hold(duck, 'right'); b.reach(null, 'right'); yield 0.7; b.lookAt(a); a.lookAt(b); yield b.say('Where do you want it?'); a.act('shrug'); yield 1.4; a.lookAt(null); b.lookAt(null);
  },
};
/** The wall is four and a half metres long and stands on the floor. */
const TO_THE_LEFT: Scene = {
  title: 'A little to the left', moves: 'paint_wall frame_shot push_wall okay_sign', people: 2, cast: ['man_denim_cap', 'woman_blue_blouse'], marks: [[0.3, -0.2], [-1.0, -0.15, 5]], most: 60, code: "yield joe.act('push_wall', { on: wall })",
  *play(t) {
    const { a, b } = t, face = t.at(0, 0.945, 0), look = t.at(-0.2, 0.95, 1.5); a.act('paint_wall', { on: face, seconds: 8 }); yield 1; b.goTo(t.at(-0.85, -0.35), { near: 0.2 }); b.lookAt(look); yield 3.6; yield b.act('frame_shot'); yield b.say('Could it go a little to the left?'); a.stop(); a.lookAt(b); yield 0.9; a.lookAt(look); yield 1.2; a.lookAt(b); yield 0.6; a.lookAt(null);
    a.act('push_wall', { on: face }); yield 6.4; a.stop(); yield 0.4; b.act('frame_shot'); yield 1.5; a.lookAt(b); yield 0.9; b.lookAt(a); yield b.act('okay_sign'); yield b.say('Perfect.'); yield 0.5; a.act('wipe_brow'); yield 1.6; a.lookAt(null); b.lookAt(null);
  },
};
/** It says WET on the sign. It also says: yes, still. */
const IS_IT_DRY: Scene = {
  title: 'Is it dry?', moves: 'paint_wall lean hush', people: 2, cast: ['man_denim_cap', 'woman_blue_blouse'], marks: [[0.35, -0.2], [2.3, -0.9, -60]], most: 50, code: "yield joe.act('lean')",
  *play(t) {
    const { a, b } = t, face = t.at(-0.1, 0.945, 0); a.act('paint_wall', { on: face, seconds: 5 }); yield 1.6; const x = b.goTo(t.at(1.15, 0.38), { near: 0.12 }); yield 3.4; a.stop(); a.lookAt(b); yield x; yield b.face(t.turn(180)); b.act('lean', { seconds: 60 }); yield 1.2; b.lookAt(a); yield b.say('Is it dry?'); yield 1.1; a.lookAt(t.at(1.15, 0.95, 1.2)); yield 0.9; a.lookAt(b); yield 0.5; yield a.say('Nearly.'); yield 0.6; b.stop(); b.lookAt(null); yield 0.5;
    const y = b.goTo(t.at(2.6, -1.0), { near: 0.3 }); yield 1.1; a.lookAt(b.joint('chest')); yield 1.6; yield a.face(you(t).position); a.lookAt(you(t)); yield a.act('hush'); a.lookAt(null); yield y;
  },
};
/** It took him a while to coil it all up. */
const WHO_TURNED_OFF: Scene = {
  title: 'All tidy', moves: 'coil_rope dust_hands freeze', people: 1, cast: ['man_feed_cap'], marks: [[0.1, -0.2]], most: 40,
  *play(t) {
    const { a } = t; const x = a.act('coil_rope'); yield 5.5; sound(t).play('switch_light', { at: t.at(0, -6, 3) }); yield x; a.act('dust_hands'); yield 1.6; yield sound(t).speak('Who turned off Stage Two?', { voice: 'man_gravel', radio: 'megaphone', at: t.at(-6, -8, 3), name: 'Megaphone' }); a.lookAt(t.at(-3, -6, 2)); yield 1.2; a.lookAt(place(t.with.rope)); yield 1.3; a.act('freeze', { seconds: 1.4 }); yield 1.5; a.lookAt(you(t)); yield 0.7; a.lookAt(null);
    sound(t).play('whistle_human', { at: a, gain: 0.6 }); yield a.goTo(t.at(1.5, 0.7), { near: 0.3 });
  },
};
/** One of them holds the curtain, one the moon, and one a sandbag. */
const NOT_THAT_ONE: Scene = {
  title: 'Not that one', moves: 'jump_aside', people: 1, cast: ['man_feed_cap'], marks: [[0.15, 0.0]], most: 40, code: "world.tumble(sandbag, { mass: 12 })",
  ready(t) { empty(t); const bag = t.keep.bag as THREE.Object3D | undefined; if (bag) (t.g as any).world.remove(bag); t.keep.bag = null; },
  *play(t) {
    const { a } = t, rope = t.at(0.0, 0.42, 1.72), up = t.at(0.0, 0.7, 4.5), low = (y: number): THREE.Vector3 => rope.clone().setY(rope.y - y), pulls = function* (): Generator<any, void, any> { a.reach(low(0), 'right'); a.reach(low(0.2), 'left'); yield 0.8; a.reach(low(0.5), 'right'); a.reach(low(0.66), 'left'); yield 0.5; sound(t).play('creak_rope', { at: rope, gain: 0.7 }); yield 0.2; lets(a); yield 0.6; };
    a.lookAt(rope); yield 0.6; yield* pulls(); a.lookAt(up); yield 1.4; a.lookAt(rope); yield* pulls(); a.lookAt(up); yield 0.8; sound(t).play('creak_rope', { at: up }); yield 0.5; const bag = (t.keep.bag = t.prop('sandbag', { at: t.at(-0.55, 0.55, 5.2).toArray(), facing: t.turn(70) })) as THREE.Object3D; (t.g as any).world.tumble(bag, { mass: 12, surface: 'cloth', bounce: 0.05 }); yield 0.62; a.lookAt(null); const x = a.act('jump_aside'); yield 0.4; sound(t).play('impact_thud', { at: t.at(-0.55, 0.55) }); yield x; yield 0.3;
    a.lookAt(place(bag)); yield a.face(place(bag)); yield 1.2; a.lookAt(up); yield 1; a.lookAt(you(t)); yield a.say('Not that one.'); a.lookAt(null);
  },
};
/** He holds it. He really does. */
const I_HAVE_IT: Scene = {
  title: 'I have got it', moves: 'ladder look_at_watch', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[-0.1, -0.5, 0], [0.75, 0.55, 90]], most: 60, code: "yield joe.act('ladder')",
  *play(t) {
    const { a, b } = t, side = t.at(0.26, 0.74, 1.3); a.lookAt(b); b.lookAt(a); yield a.say('Have you got it?'); b.reach(side, 'right'); yield 0.6; yield b.say('I have got it.'); a.lookAt(null); b.lookAt(null); yield a.goTo(t.at(0.0, 0.12), { near: 0.1 }); yield a.face(t.turn(0)); const up = a.act('ladder'); b.lookAt(a); yield 4.6; sound(t).play('doorbell', { at: t.at(-6, -4, 2) }); b.lookAt(t.at(-6, -4, 1.4)); yield 0.7; b.act('look_at_watch'); yield 1;
    yield b.say('Lunch.'); b.reach(null, 'right'); b.lookAt(null); b.goTo(t.at(3.4, 0.1), { near: 0.4 }); yield up; a.lookAt(t.at(0.75, 0.55, 1.2)); yield 0.7; yield a.say('Thank you.'); yield 0.6; a.lookAt(you(t)); yield 0.6; a.lookAt(null);
  },
};
/** Nobody walks under a ladder. */
const SEVEN_YEARS: Scene = {
  title: 'Seven years', moves: 'walk_big_steps fingers_crossed put_down_floor face_in_hand', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[1.65, 0.35, 95], [1.35, 1.75, 150]], most: 40,
  ready(t) { empty(t); t.a.hold(thing(t, 'picture_framed', t.at(1.9, 0)), 'right'); },
  *play(t) {
    const { a, b } = t, top = t.at(0, 1.2, 2.6); b.lookAt(a); yield a.goTo(t.at(0.95, 0.2), { near: 0.15 }); a.lookAt(top); yield 1.3; a.lookAt(null); a.gait('big_steps'); yield a.goTo(t.at(0.5, -0.5), { near: 0.25 }); yield a.goTo(t.at(-0.6, -0.5), { near: 0.25 }); yield a.goTo(t.at(-1.5, 0.35), { near: 0.2 }); a.gait(null); a.lookAt(top); yield 0.7; yield a.act('fingers_crossed'); a.lookAt(null); a.act('put_down_floor'); yield 2.1;
    sound(t).play('glass_break', { at: a.joint('rightHand'), gain: 0.9 }); yield 1.6; a.lookAt(a.joint('rightHand')); yield 0.9; b.lookAt(null); sound(t).play('whistle_human', { at: b, gain: 0.5 }); const x = b.goTo(t.at(-2.3, 1.9), { near: 0.3 }); yield 1.1; a.lookAt(b); yield x; a.lookAt(null); yield a.act('face_in_hand', { seconds: 2.4 });
  },
};
/** The death scene. It has been going on since nine. */
const FROM_THE_TOP: Scene = {
  title: 'Once more, with feeling', moves: 'touched read_book nod', people: 2, cast: ['man_dark_shirt', 'woman_long_cardigan'], marks: [[0.35, 0.05, 0], [-1.5, 0.05, 60]], most: 60, code: "yield joe.act('touched')",
  ready(t) { empty(t); t.b.hold(thing(t, 'book_open', t.at(-1.4, 0)), 'left'); },
  *play(t) {
    const { a, b } = t; b.act('read_book', { seconds: 60 }); yield 0.8; a.act('touched'); yield a.say('To die... to sleep!', { loud: true } as any); yield 0.4; yield b.say('To sleep. To die.'); a.lookAt(b); yield 0.7; a.lookAt(null); a.act('touched'); yield a.say('To die... to sleep!', { loud: true } as any); yield 0.5; b.lookAt(a); yield b.say('Sleep first.'); a.lookAt(b); yield 1; a.lookAt(null); yield a.act('nod'); a.act('touched'); yield 0.4;
    yield a.say('To die...', { loud: true } as any); b.lookAt(a); yield 2.2; yield b.say('Then die.'); b.lookAt(null); yield 0.6; a.lookAt(you(t)); yield 0.8; a.lookAt(null);
  },
};
/** Something has gone over the rail. */
const LOOK_OUT: Scene = {
  title: 'Look out', moves: 'lean_rail gasp crouch hush', people: 2, view: [3.3, 0.1], look: [-0.1, 0.35, 1.1], cast: ['man_dark_shirt', 'woman_long_cardigan'], marks: [[0.45, 0.0], [-0.55, 0.0]], most: 40, code: "joe.act('lean_rail', { seconds: 8 })",
  ready(t) { empty(t); t.a.hold(thing(t, 'coffee_cup', t.at(0.4, 0)), 'right'); },
  *play(t) {
    const { a, b } = t, cup = t.keep.coffee_cup as THREE.Object3D, down = t.at(0.75, 1.5, -2.7); yield b.goTo(t.at(-0.5, 0.18), { near: 0.1 }); b.act('lean_rail', { seconds: 60 }); yield 1.6; a.lookAt(b); yield b.say('Nice view.'); a.reach(t.at(0.62, 0.62, 1.12), 'right'); yield 0.8; a.hold(null, 'right'); t.g.scene.add(cup); const from = a.joint('rightHand').getWorldPosition(V(0, 0, 0)); cup.position.copy(from); a.reach(null, 'right'); let v = 0;
    const y0 = t.spot.at.y - 2.74; yield () => { v += 9.8 / 60; cup.position.y -= v / 60; cup.position.addScaledVector(down.clone().sub(from).setY(0), 0.9 / 60); cup.rotation.x += 0.12; return cup.position.y < y0 + 0.05; }; cup.visible = false; sound(t).play('glass_bottle', { at: cup.position.clone() }); b.lookAt(down); a.lookAt(down); b.stop(); a.act('gasp'); yield 1.1; yield a.say('Look out!'); yield 0.6; yield sound(t).speak('Hey!', { voice: 'man_deep', at: down, name: 'Somebody below' });
    a.lookAt(null); b.lookAt(null); const x = a.act('crouch', { seconds: 3.2 }); yield b.act('crouch', { seconds: 3 }); yield x; a.lookAt(b); b.lookAt(a); yield a.act('hush'); a.lookAt(null); b.lookAt(null);
  },
};
/** Art department, with a list. */
const A_HEAD: Scene = {
  title: 'I need a head', moves: 'hand_over browse nod', people: 2, cast: ['woman_leather_jacket', 'man_beige_sweater'], marks: [[0.4, 0.1], [2.6, -1.9, -40]], most: 60, code: "yield june.act('hand_over', { with: joe })",
  ready(t) { empty(t); lies(t, thing(t, 'monster_head', t.at(0.4, 0.86, 1.28)), t.at(0.1, 0.78, 1.3)); lies(t, thing(t, 'duck_decoy', t.at(1.1, 0.86, 0.75)), t.at(1.05, 0.74, 0.74)); },
  *play(t) {
    const { a, b } = t, head = t.keep.monster_head as THREE.Object3D, duck = t.keep.duck_decoy as THREE.Object3D, takes = function* (o: THREE.Object3D): Generator<any, void, any> { a.lookAt(o); a.reach(place(o).add(V(0, 0.05, 0)), 'right'); yield 0.75; a.hold(o, 'right'); a.reach(null, 'right'); yield 0.5; };
    a.act('browse', { seconds: 3 }); yield b.goTo(t.at(1.0, -0.65), { near: 0.15 }); b.lookAt(a); yield b.face(a.position); yield b.say('I need a head.'); a.stop(); a.lookAt(b); yield 0.6; a.act('nod'); yield 0.7; yield a.goTo(t.at(0.1, 0.28), { near: 0.1 }); yield a.face(t.turn(0)); yield* takes(head); a.lookAt(b); yield a.face(b.position); yield a.act('hand_over', { with: b }); yield 0.7; b.lookAt(head); yield 1; yield b.say('For the Queen of England.');
    a.lookAt(head); yield 0.9; a.lookAt(b); yield b.act('hand_over', { with: a }); a.lookAt(null); yield a.goTo(t.at(0.1, 0.28), { near: 0.1 }); yield a.face(t.turn(0)); a.reach(t.at(0.1, 0.78, 1.36), 'right'); yield 0.7; a.hold(null, 'right'); lies(t, head, t.at(0.1, 0.78, 1.3)); a.reach(null, 'right'); yield 0.4; yield a.goTo(t.at(1.0, 0.25), { near: 0.1 }); yield a.face(t.turn(0)); yield* takes(duck); a.lookAt(b); yield a.face(b.position); yield a.act('hand_over', { with: b }); b.lookAt(duck); yield 1.3; b.lookAt(a); yield b.act('nod'); yield b.say('That is her.'); a.lookAt(null); b.lookAt(null); yield b.goTo(t.at(2.7, -2.1), { near: 0.3 });
  },
};
/** He has worked on that roar for a week. */
const SHELF_FOUR: Scene = {
  title: 'Shelf four', moves: 'put_on_mask roar give_me take_off_mask hang_head', people: 2, cast: ['woman_leather_jacket', 'man_beige_sweater'], marks: [[1.15, 0.05, -90], [-1.3, -0.1, 0]], most: 50, code: "yield joe.act('put_on_mask')",
  ready(t) { empty(t); t.a.hold(thing(t, 'clipboard', t.at(1.1, 0)), 'left'); },
  *play(t) {
    const { a, b } = t; a.act('write', { seconds: 60 }); b.lookAt(a); yield 0.6; yield b.act('put_on_mask'); b.lookAt(null); yield b.goTo(t.at(0.05, -0.1), { near: 0.15 }); yield b.face(a.position); yield b.act('roar'); yield 0.9; a.lookAt(b); yield 1.1; yield a.say('Shelf four.'); yield 0.8; a.stop(); a.act('give_me'); yield 0.9; yield b.act('take_off_mask'); yield 0.4; b.lookAt(a); yield b.say('Not even a little?'); a.act('shake_head'); yield 1.5; b.stop(); b.lookAt(null); b.act('hang_head', { seconds: 2.6 }); yield 2; a.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the courts
/** The young one has the shoes for it. */
const NOTHING_BUT_NET: Scene = {
  title: 'Nothing but net', moves: 'basketball jump_shot free_throw throw_up_hands grab_head', people: 2, cast: ['man_hoodie', 'grandfather'], marks: [[0, -0.3], [-4.2, 0.5, -90]], most: 50, code: "yield joe.act('free_throw', { to: hoop })",
  ready(t) { empty(t); t.b.hold(thing(t, 'basketball', t.at(-4, 0.5))); },
  *play(t) {
    const { a, b } = t, rim = place(t.with.rim); yield a.act('basketball', { to: t.at(0.8, 3.5, 2.95) }); a.act('throw_up_hands'); yield 1.6; const x = b.goTo(t.at(-1.5, -0.1), { near: 0.2 }); yield a.goTo(t.at(0, -0.3), { near: 0.15 }); yield a.face(rim); yield a.act('jump_shot', { to: t.at(-0.95, 3.6, 3.0) }); a.act('grab_head'); yield x; b.lookAt(a); yield 1.2; a.lookAt(b); yield 0.7;
    yield b.face(rim); yield b.act('free_throw', { to: rim }); b.lookAt(null); const y = b.goTo(t.at(3.6, -0.3), { near: 0.3 }); a.lookAt(rim); yield 0.9; a.lookAt(b); yield 1.3; a.lookAt(rim); yield 1; a.lookAt(b); yield y; a.lookAt(null);
  },
};
/** A hand is up in the air. */
const LEFT_HANGING: Scene = {
  title: 'Up there', moves: 'free_throw fist_pump raise_hand scratch_head look_at_watch high_five', people: 2, cast: ['man_hoodie', 'grandfather'], marks: [[0, -0.3], [-4.2, -0.9, -90]], most: 50, code: "yield june.act('high_five', { with: joe })",
  *play(t) {
    const { a, b } = t; yield a.act('free_throw', { to: place(t.with.rim) }); yield a.act('fist_pump'); a.lookAt(b); const x = b.goTo(t.at(2.6, -0.9), { near: 0.25 }); yield a.face(b.position); a.act('raise_hand', { seconds: 30 }); yield () => near(b, a.position) < 1.5; b.act('look_at_watch'); yield () => near(b, a.position) > 1.5 || x.done; yield 0.5; a.stop(); yield 0.2; a.act('scratch_head'); yield x;
    yield 0.4; b.lookAt(a); yield b.face(a.position); yield 1; a.lookAt(b); yield 0.6; const y = a.face(b.position); yield b.act('high_five', { with: a }); yield y; a.lookAt(null); b.lookAt(null);
  },
};
/** Eleven metres. One minute to go. It is an old song. */
const PENALTY: Scene = {
  title: 'One minute to go', moves: 'hands_on_hips rub_hands slip pick_up_quick', people: 2, cast: ['man_red_top', 'woman_short_blond'], marks: [[0.1, 0.1], [-0.25, 3.35, 178]], most: 40, code: "yield joe.act('slip')",
  ready(t) { empty(t); lies(t, thing(t, 'soccer_ball', t.at(0, 1.6, 0.11)), t.at(0, 1.6, 0.11)); },
  *play(t) {
    const { a, b } = t, ball = t.keep.soccer_ball as THREE.Object3D; a.lookAt(ball); b.lookAt(a); a.act('hands_on_hips', { seconds: 2.4 }); yield 0.5; b.act('rub_hands'); yield 1.9; a.lookAt(b); yield 1; a.lookAt(ball); yield 0.5; const x = a.act('slip'); yield 1.05; b.lookAt(ball); let far = 1.6, v = 1.05; const q = t.at(0, far, 0.11);
    yield () => { far += v / 60; v = Math.max(0, v - 0.55 / 60); q.copy(t.at(0, far, 0.11)); ball.position.copy(q); ball.rotation.x -= v / 60 / 0.11; return v <= 0 || far > 2.62; }; yield x; yield 0.5; yield b.act('pick_up_quick', { on: ball }); b.lookAt(a); yield 0.7; yield b.say('Saved.'); yield 0.9; b.lookAt(null);
  },
};
/** He has seen how it goes, and he has the shoes for it. */
const DID_IT_MOVE: Scene = {
  title: 'Did it move?', moves: 'wall_flip dust_hands rub_hands fall help_up_floor', people: 2, cast: ['man_red_top', 'woman_short_blond'], marks: [[-1.9, 1.3, 40], [0, 0.4, 0]], most: 50, code: "yield joe.act('wall_flip', { on: wall })",
  ready(t) { empty(t); if (t.keep.soccer_ball) lies(t, t.keep.soccer_ball, t.at(2.6, 3.4, 0.11)); },
  *play(t) {
    const { a, b } = t, wall = place(t.with.wall).setY(t.spot.at.y); a.lookAt(b); yield b.act('wall_flip', { on: t.at(0, 4.02) }); b.act('dust_hands'); yield 1.4; b.lookAt(a); yield b.face(a.position); a.lookAt(b); yield a.say('Is that all?'); a.lookAt(wall); const x = b.goTo(t.at(-2.0, 2.6), { near: 0.2 }); yield a.goTo(t.at(0.2, -0.2), { near: 0.15 }); yield a.face(wall); a.act('rub_hands'); yield 1.9; a.stop(); yield x; b.face(t.at(0.2, 3.2)); b.lookAt(a);
    yield a.goTo(t.at(0.2, 3.44), { run: true, near: 0.15 }); sound(t).play('body_fall', { at: t.at(0.2, 3.9, 1) }); a.lookAt(null); yield 0.7; yield a.face(t.turn(180)); a.gait('drunk'); yield a.goTo(t.at(0.25, 2.1), { near: 0.2 }); a.gait(null); yield 0.4; a.lookAt(b); yield a.say('Nothing to it.'); yield 0.3; a.lookAt(null); a.act('fall'); yield 2.6; yield b.goTo(a, { near: 1.0 }); b.lookAt(a); a.lookAt(b); yield a.say('Did it move?'); yield 0.6; yield b.say('Not much.'); yield 0.5; yield b.act('help_up_floor', { with: a }); a.lookAt(null); b.lookAt(null);
  },
};
/** One step back after every throw. */
const FURTHER: Scene = {
  title: 'One step back', moves: 'throw_underhand throw_ball throw_hard shrug', people: 2, cast: ['man_sports_jacket', 'man_track_jacket'], marks: [[-1.2, -0.85, -54], [1.2, 0.9, 126]], most: 60, code: "yield joe.act('throw_ball', { with: june })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield a.act('throw_underhand', { with: b }); const x = a.goTo(t.at(-1.5, -1.05), { facing: b, near: 0.1 } as any); yield b.goTo(t.at(1.6, 1.2), { facing: a, near: 0.1 } as any); yield x; yield b.act('throw_ball', { with: a }); yield a.say('Further!'); yield b.goTo(t.at(1.95, 1.4), { facing: a, near: 0.1 } as any);
    a.act('throw_hard', { to: t.at(19.5, 14.3, 12) }); yield 1.75; const up = t.at(9.5, 6.9, 8); b.lookAt(up); a.lookAt(up); yield 0.7; b.lookAt(t.at(19.5, 14.3, 2)); yield b.face(t.at(19.5, 14.3)); yield 0.6; sound(t).play('glass_break', { at: t.at(20.5, 15, 1), gain: 1.4 }); yield 0.4; a.lookAt(t.at(19.5, 14.3, 1)); yield 1.3; b.lookAt(a); yield b.face(a.position); a.lookAt(b); yield 1; a.act('shrug'); yield 1.2;
    a.lookAt(null); b.lookAt(null); sound(t).play('whistle_human', { at: b, gain: 0.5 }); const c = a.goTo(t.at(3.2, -1.2), { near: 0.3 }); yield b.goTo(t.at(-2.6, 3.2), { near: 0.3 }); yield c;
  },
};
/** In slow motion, says the script. Nobody has told the ball. */
const SLOW_MOTION: Scene = {
  title: 'Now in slow motion', moves: 'throw_ball catch_high hit_head', people: 2, cast: ['man_sports_jacket', 'man_track_jacket'], marks: [[-1.2, -0.85, -54], [1.2, 0.9, 126]], most: 50, code: "yield joe.act('throw_ball', { speed: 0.35 })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield a.say('And now in slow motion.'); b.act('nod'); yield 1.4; const head = b.joint('head').getWorldPosition(V(0, 0, 0)); a.act('throw_ball', { to: head, speed: 0.4 }); yield 0.5; b.act('catch_high', { speed: 0.22 }); yield () => (a as any).busy !== 'throw_ball' || !!(a as any).thrown; yield 0.1; yield 1; b.stop(); yield b.act('hit_head'); a.lookAt(b); yield 1; yield a.say('That was very real.'); a.lookAt(null); b.lookAt(null);
  },
};
/** He has been working up to this all week. */
const WORLD_RECORD: Scene = {
  title: 'World record', moves: 'shake_leg jump_over cheer_wild step_up_and_over', people: 2, cast: ['man_track_jacket', 'woman_wool_coat'], marks: [[-0.3, 0.6], [-3.9, 0.7, -90]], most: 60, code: "yield joe.act('jump_over', { on: bench })",
  ready(t) { empty(t); t.b.hold(thing(t, 'coffee_cup', t.at(-3.9, 0.7))); },
  *play(t) {
    const { a, b } = t, { bench } = t.with; a.lookAt(place(bench)); yield 0.9; yield a.act('shake_leg'); a.lookAt(null); yield a.goTo(t.at(0, -4.3), { near: 0.2 }); yield a.face(place(bench)); a.act('jump_over', { on: bench }); yield () => (a as any).body.over || (a as any).busy === 'jump_over'; yield () => (a as any).busy !== 'jump_over'; a.stop(); yield 0.2; yield a.goTo(t.at(0.95, 3.0), { near: 0.25 }); yield a.face(t.turn(-120)); yield a.act('cheer_wild', { seconds: 2.4 });
    a.stop(); yield 0.3; yield b.goTo(t.at(-0.55, 0.9), { near: 0.15 }); a.lookAt(b); yield b.act('step_up_and_over', { on: bench }); a.lookAt(b); yield b.goTo(t.at(-1.6, 3.0), { near: 0.3 }); yield 0.6; a.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the gymnasium
/** Tuesdays and Thursdays. Bring a towel. */
const AND_RELAX: Scene = {
  title: 'And relax', moves: 'jumping_jacks arms_folded side_bends toe_touches plump_down catch_breath cartwheel', people: 3, cast: ['woman_short_blond', 'man_balding', 'grandfather'], marks: [[1.15, 1.0, 175], [0.45, -0.9], [-1.3, -0.9]], most: 60, code: "yield joe.act('jumping_jacks', { seconds: 4 })",
  *play(t) {
    const { a, b, c } = t; b.lookAt(a); c.lookAt(a); yield a.say('And one, and two!'); a.act('jumping_jacks', { seconds: 4.4 }); yield 0.6; b.act('jumping_jacks', { seconds: 4.4, speed: 0.85 }); c.act('arms_folded', { seconds: 40 }); yield 4.1; yield a.say('Side!'); a.act('side_bends'); yield 0.7; b.act('side_bends', { speed: 0.9 }); yield 5; yield a.say('Toes!'); a.act('toe_touches', { speed: 1.2 }); yield 0.8; b.act('toe_touches'); yield 5;
    b.stop(); yield a.say('And relax.'); a.act('catch_breath', { seconds: 9 }); b.act('plump_down'); yield 1.8; c.lookAt(a); yield c.say('Is that all?'); c.stop(); c.lookAt(null); yield 0.4; yield c.act('cartwheel'); a.lookAt(c); b.lookAt(c); yield 1.3; b.lookAt(a); a.stop(); yield 1.2; a.lookAt(null); b.lookAt(null);
  },
};
/** She has counted the others already. */
const NINETY_EIGHT: Scene = {
  title: 'Ninety-eight', moves: 'press_ups hands_on_hips collapse', people: 3, cast: ['woman_short_blond', 'man_balding', 'grandfather'], marks: [[-0.9, -1.5, 0], [0.7, -0.5, 90], [-1.75, -1.9, 15]], most: 50, code: "yield joe.act('press_ups')",
  *play(t) {
    const { a, b, c } = t; a.lookAt(b); c.lookAt(b); c.act('arms_folded', { seconds: 60 }); a.act('hands_on_hips', { seconds: 30 }); const x = b.act('press_ups'), says = ['Ninety-six.', 'Ninety-seven.', 'Ninety-eight.', 'Ninety-nine.']; yield 2.1; for (const n of says) { a.say(n); yield 1.65; } yield 1.2; yield a.say('One hundred.'); yield x; b.lookAt(a); c.lookAt(a); yield 0.8; yield a.say('And now the other arm.'); yield 0.6; c.lookAt(b); yield b.act('collapse'); a.stop(); c.stop(); yield 0.7; a.lookAt(you(t)); yield 0.7; a.lookAt(null); c.lookAt(null);
  },
};
/** She had thought of twenty. */
const NINETEEN_TO_GO: Scene = {
  title: 'Nineteen to go', moves: 'one_press_up arms_folded crouch', people: 3, cast: ['woman_short_blond', 'man_balding', 'grandfather'], marks: [[-0.9, -1.5, 0], [0.7, -0.5, 90], [-1.75, -1.9, 15]], most: 50, code: "yield joe.act('one_press_up')",
  *play(t) {
    const { a, b, c } = t; a.lookAt(b); b.lookAt(a); c.lookAt(b); c.act('arms_folded', { seconds: 60 }); yield a.say('Twenty press-ups. Go!'); b.lookAt(null); a.act('arms_folded', { seconds: 9.2 }); const x = b.act('one_press_up'); yield 7.7; yield a.say('One.'); yield x; yield 0.4; a.stop(); yield a.goTo(t.at(-0.75, -0.75), { near: 0.2 }); yield a.face(b.position); a.act('crouch', { seconds: 4.6 }); yield 1.5; yield a.say('Nineteen to go.'); c.stop(); c.lookAt(null); yield 0.4; c.act('look_at_watch'); yield 0.8; a.lookAt(you(t)); yield 0.8; a.lookAt(null); yield 1.2;
  },
};
/** It is all a question of nerve. */
const HIS_TURN: Scene = {
  title: 'Now you', moves: 'handspring loosen_up roll_backwards strut_and_tada clap_slow', people: 2, cast: ['woman_leather_jacket', 'man_hoodie'], marks: [[2.4, -2.6, 90], [2.7, -1.6, 90]], most: 60, code: "yield joe.act('handspring')",
  *play(t) {
    const { a, b } = t; b.lookAt(a); yield a.act('handspring'); a.lookAt(b); yield a.face(b.position); yield a.say('Now you.'); a.lookAt(b); a.act('arms_folded', { seconds: 60 }); yield b.act('loosen_up'); b.lookAt(t.at(-1, -1.6)); b.gait('determined'); yield b.goTo(t.at(0.75, -1.6), { near: 0.2 }); yield 0.5; b.gait(null); b.act('hands_on_hips', { seconds: 2.4 }); b.lookAt(t.at(-0.4, -1.6)); yield 1.7; b.lookAt(a); yield 1.1; b.lookAt(null); yield b.face(t.turn(-90)); yield 0.3; yield b.act('roll_backwards'); yield b.act('strut_and_tada'); a.stop(); yield 0.3; a.act('clap_slow'); yield 2.4; a.lookAt(null);
  },
};
/** Breathe in. Breathe out. */
const INNER_PEACE: Scene = {
  title: 'Inner peace', moves: 'sun_salutation stretch_up aching_back lie', people: 2, cast: ['woman_leather_jacket', 'man_hoodie'], marks: [[1.0, -0.6, 0], [-1.3, -0.9, 0]], most: 60, code: "yield joe.act('sun_salutation')",
  *play(t) {
    const { a, b } = t; const x = a.act('sun_salutation'); b.lookAt(a); yield 0.9; yield b.act('stretch_up'); yield 0.4; b.act('toe_touches'); yield 3.6; b.stop(); yield 0.3; b.act('aching_back'); yield 2.2; b.lookAt(null); b.act('lie'); yield x; yield 0.6; a.lookAt(b); yield 1.5; yield a.say('Very good.'); yield 0.8; a.lookAt(null);
  },
};
/** Two hundred pounds. It says so on both ends. */
const CARDBOARD: Scene = {
  title: 'Two hundred pounds', moves: 'weights show_muscles pick_up_quick', people: 2, cast: ['man_dark_tshirt', 'woman_cardigan'], marks: [[0.35, 1.0, 115], [1.3, 3.1, 160]], most: 50, code: "yield joe.act('weights')",
  ready(t) { empty(t); const o = thing(t, 'barbell', t.at(0.3, 0.95), 90, 'bar'); if (o.parent !== t.g.scene) t.g.scene.add(o); t.a.hold(o); },
  *play(t) {
    const { a, b } = t, bar = t.keep.bar as THREE.Object3D; yield a.act('weights'); yield 0.45; yield* falls(t, a, bar, 0.1); sound(t).play('can_kick', { at: bar, gain: 0.4 }); yield 0.9; const x = b.goTo(t.at(0.15, 1.75), { near: 0.25 }); a.act('show_muscles'); yield x; b.lookAt(bar); yield 0.4; yield b.goTo(place(bar).setY(t.spot.at.y), { near: 0.6 }); yield b.face(place(bar)); yield b.act('pick_up_quick', { on: bar }); a.lookAt(b); yield 0.5; b.lookAt(a); yield b.say('Props wants it back.'); a.stop(); b.lookAt(null);
    const y = b.goTo(t.at(1.5, 3.1), { near: 0.3 }); yield 1.7; a.lookAt(you(t)); yield 1; a.lookAt(b); yield y; a.lookAt(null);
  },
};
/** A trainer who can read and count at the same time. */
const ONE_MORE: Scene = {
  title: 'One more', moves: 'weights read_book collapse', people: 2, cast: ['man_dark_tshirt', 'woman_cardigan'], marks: [[0.3, 0.95, 115], [1.0, 2.5, 145]], most: 60, code: "yield joe.act('weights', { speed: 1.6 })",
  ready(t) { empty(t); const o = thing(t, 'barbell', t.at(0.3, 0.95), 90, 'bar'); if (o.parent !== t.g.scene) t.g.scene.add(o); t.a.hold(o); },
  *play(t) {
    const { a, b } = t; b.act('read_book', { seconds: 60 }); yield 0.7; for (const [i, speed] of [1.8, 1.55, 1.25].entries()) { yield b.say(i ? 'And one more.' : 'One more.'); yield a.act('weights', { speed }); a.lookAt(b); yield 0.5; a.lookAt(null); } yield b.say('Good. And one more.'); yield 0.3; yield* falls(t, a, t.keep.bar, 0.1); sound(t).play('impact_metal', { at: t.keep.bar, gain: 0.6 }); yield 0.1; yield a.act('collapse'); yield 0.8; b.stop(); b.lookAt(a); yield 0.9; yield b.say('How many was that?'); yield 1.2; b.lookAt(null);
  },
};
/** Never turn your back on it. */
const HITS_BACK: Scene = {
  title: 'It hits back', moves: 'punch_bag flex hit_back point_at no_harm', people: 2, cast: ['man_hoodie', 'grandfather'], marks: [[0, 0.1], [-1.75, 1.45, -110]], most: 50, code: "yield joe.act('punch_bag', { on: bag })",
  *play(t) {
    const { a, b } = t, { bag } = t.with, middle = place(t.with.middle); b.lookAt(bag); a.act('punch_bag', { on: bag }); yield 7.4; a.stop(); yield 0.5; yield a.face(t.turn(-125)); a.lookAt(you(t)); const f = a.act('flex'); yield 0.9; const back = a.position.clone().sub(place(bag)).setY(0).normalize(); bag.userData['hit']?.(back.clone().negate(), 2.2); yield 0.62; bag.userData['hit']?.(back, 2.6); yield 0.42; void f; a.stop(); a.lookAt(null); sound(t).play('punch', { at: middle }); yield a.act('hit_back'); yield 0.3;
    yield a.face(b.position); a.lookAt(b); yield a.say('Did you do that?'); yield b.pointAt(middle, { seconds: 1.4 }); a.lookAt(bag); yield a.face(middle); yield 0.7; yield a.act('no_harm'); a.lookAt(null); b.lookAt(null);
  },
};
/** Forty years of practice, one finger. */
const ONE_FINGER: Scene = {
  title: 'One finger', moves: 'tai_chi gasp bow_in', people: 2, cast: ['man_hoodie', 'grandfather'], marks: [[1.25, 0.5, 95], [-0.05, 0.05, 0]], most: 50, code: "yield joe.act('tai_chi')",
  *play(t) {
    const { a, b } = t, { bag } = t.with, middle = place(t.with.middle); a.lookAt(b); b.act('tai_chi'); yield 6.4; b.stop(); yield 0.5; yield b.goTo(t.at(0, 0.2), { near: 0.1 }); yield b.face(middle); b.lookAt(middle); const tip = t.at(-0.05, 0.8, 1.32); b.reach(t.at(-0.05, 0.62, 1.34), 'right'); yield 1.5; b.reach(tip, 'right'); yield 0.45; bag.userData['hit']?.(middle.clone().sub(b.position).setY(0).normalize(), 6.5); a.lookAt(bag); a.act('gasp'); yield 0.8; b.reach(null, 'right'); yield 1.3;
    b.lookAt(a); yield b.face(a.position); a.lookAt(b); yield b.say('It is all in the breathing.'); yield 0.4; yield a.act('bow_in'); a.lookAt(null); b.lookAt(null);
  },
};
/** He thinks he is alone. The mirror knows better. */
const THE_LEFT_ONE: Scene = {
  title: 'He thinks he is alone', moves: 'flex finger_gun stretch_arms fix_hair', people: 2, cast: ['man_dark_tshirt', 'woman_short_blond'], marks: [[0.35, -0.05], [-3.5, 0.0, -90]], most: 50, code: "yield joe.act('flex')",
  *play(t) {
    const { a, b } = t, self = t.at(0.35, 1.6, 1.6); a.lookAt(self); yield a.act('flex'); yield 0.3; yield a.act('finger_gun'); yield 0.3; a.act('flex'); const x = b.goTo(t.at(-1.05, -0.05), { near: 0.25 }); yield 1.6; a.stop(); yield 0.15; a.act('stretch_arms'); yield 1.5; b.lookAt(a); yield x; a.act('fix_hair'); yield b.face(a.position); yield 0.9; yield b.say('The left one is bigger.'); b.lookAt(null); const y = b.goTo(t.at(-3.6, -0.1), { near: 0.3 }); yield 0.9;
    a.lookAt(a.joint('leftHand')); yield 1; a.lookAt(a.joint('rightHand')); yield 1; yield a.act('flex'); yield y; a.lookAt(null);
  },
};
/** Everybody has his own way to count to eight. */
const YOUR_STEP: Scene = {
  title: 'Five, six, seven, eight', moves: 'dance_easy dance_stiff think', people: 2, cast: ['man_dark_tshirt', 'woman_short_blond'], marks: [[-0.75, -0.15], [0.75, -0.15]], most: 50, code: "joe.act('dance_stiff', { seconds: 8 })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); yield b.say('Five, six, seven, eight!'); b.act('dance_easy', { seconds: 60 }); yield 0.5; a.act('dance_stiff', { seconds: 60 }); yield 4.2; b.lookAt(a); yield 1.2; b.stop(); yield 0.8; a.stop(); a.lookAt(b); yield 0.7; b.act('think'); yield 1.7; b.stop(); yield b.say('Show me yours.'); yield 0.5; a.lookAt(null); b.lookAt(a); a.act('dance_stiff', { seconds: 7 }); yield 1.25; yield b.act('dance_stiff', { seconds: 5.6 }); a.lookAt(b); yield 0.8; b.lookAt(null); a.lookAt(null);
  },
};
/** The other one has not said a word since. */
const ON_POINTS: Scene = {
  title: 'On points', moves: 'sit_out_of_breath fan_somebody fist_pump', people: 2, cast: ['man_dark_tshirt', 'grandfather'], marks: [[0.2, -0.35, 0], [1.0, 0.0, 75]], most: 50, code: "yield joe.act('sit_out_of_breath', { seconds: 9 })",
  *play(t) {
    const { a, b } = t, { seat } = t.with; yield a.sit(seat); a.act('sit_out_of_breath', { seconds: 4.4 }); b.lookAt(a); b.act('fan_somebody', { seconds: 5 }); yield 4.8; a.lookAt(b); yield a.say('Did I win?'); yield 0.9; b.lookAt(a); yield b.say('On points.'); a.lookAt(null); yield a.act('fist_pump'); yield 0.6; a.lookAt(b); yield a.say('Who was he?'); yield 0.8; yield b.say('That was the punch bag.'); a.lookAt(null); b.lookAt(null); yield 1.6;
  },
};
/** Something has died in there, on Tuesday. */
const TUESDAYS: Scene = {
  title: 'Tuesday\'s', moves: 'smell_stink eat_sandwich sick', people: 2, cast: ['man_dark_tshirt', 'grandfather'], marks: [[-0.9, -0.5, 0], [0.55, -0.1, 180]], most: 50, stays: true, code: "yield joe.act('smell_stink')",
  ready(t) { empty(t); t.with.locker.close(0.1); const o = thing(t, 'sandwich', t.at(-1.2, 1.4, 1.2)); lies(t, o, t.at(-1.2, 1.45, 1.2)); o.visible = false; },
  *play(t) {
    const { a, b } = t, { locker, seat } = t.with, o = t.keep.sandwich as THREE.Object3D, end = t.at(-1.55, 0.78), knob = place(locker.part().knob ?? locker.object), inside = t.at(-1.24, 1.12, 1.25); const sits = b.sit(seat); yield a.goTo(end, { near: 0.1 }); yield a.face(inside); a.lookAt(inside); a.reach(knob, 'right'); yield 0.7; locker.open(0.9); yield 0.35; a.reach(null, 'right'); yield 0.6; yield a.act('smell_stink'); yield sits; a.lookAt(b); yield a.say('What is that?'); b.lookAt(a); yield 0.6; yield b.say('My sandwich.'); yield 0.7;
    const x = a.goTo(t.at(0.3, -0.2), { near: 0.15 }); yield 0.9; yield b.goTo(end, { near: 0.1 }); yield b.face(inside); b.lookAt(inside); b.reach(inside, 'right'); yield 0.8; o.visible = true; b.hold(o, 'right'); b.reach(null, 'right'); yield x; yield a.face(b.position); a.lookAt(o); yield b.face(a.position); b.lookAt(o); yield 0.9; yield a.say('From when?'); b.lookAt(a); yield 0.4; yield b.say('Tuesday.'); b.act('eat_sandwich', { seconds: 20 }); yield 2.6; yield a.act('sick', { seconds: 3.4 }); a.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- garage and garden
/** She is at the wheel, and she only wants to help. */
const TRY_IT_NOW: Scene = {
  title: 'Try it now', moves: 'under_bonnet hit_head kick_low thumbs_up', people: 2, cast: ['mechanic', 'woman_cardigan'], marks: [[-0.05, -0.2], [2.4, 2.6, 90]], most: 60, stays: true, code: "car.horn(0.8)",
  ready(t) { empty(t); t.with.car.bonnet?.open(0.6); t.b.ride(t.with.car); },
  *play(t) {
    const { a, b } = t, { car } = t.with; yield b.ride(car); const hood = car.bonnet, at = hood ? hood.world([0.05, hood.edge[1] - 0.06, hood.edge[2] + 0.08]) : t.at(0, 0.7, 0.85); a.act('under_bonnet', { on: at }); yield 5.2; yield a.say('Try it now!'); yield 0.8; car.horn(0.9); yield 0.12; a.stop(); yield a.act('hit_head'); yield b.say('Sorry!'); yield 0.6; a.lookAt(b); yield 1.1; a.lookAt(null); yield a.goTo(t.at(0, 0.05), { near: 0.12 }); yield a.face(at);
    yield a.act('kick_low'); sound(t).play('car_start', { at: car }); yield 1.4; const run = sound(t).play('car_idling', { at: car, gain: 0.7 }); a.lookAt(b); yield 1.1; b.lookAt(a); yield b.say('What was it?'); yield 0.5; yield a.say('The kick.'); yield a.act('thumbs_up'); run.stop?.(0.6); a.lookAt(null); b.lookAt(null);
  },
};
/** It is clean work, if one does it properly. */
const CLEAN_WORK: Scene = {
  title: 'Shake on it', moves: 'wipe_hands_rag shake_hands wipe_hands', people: 2, cast: ['mechanic', 'woman_cardigan'], marks: [[0.05, -0.32, 50], [-0.75, 0.38, -130]], most: 40, code: "yield joe.act('wipe_hands_rag', { seconds: 5 })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); a.act('wipe_hands_rag', { seconds: 40 }); yield 1.4; yield a.say('It is the carburettor.'); yield 0.6; yield b.say('Is that bad?'); yield 0.8; yield a.say('For you.'); yield 1.6; a.stop(); yield 0.4; yield a.say('Shall we shake on it?'); yield a.act('shake_hands', { with: b }); a.lookAt(null); yield 0.4; b.lookAt(b.joint('rightHand')); yield 1.4; b.lookAt(a); yield 0.8; b.act('wipe_hands'); yield 2.4; b.lookAt(null);
  },
};
/** He has looked everywhere. */
const WHERE_IS_IT: Scene = {
  title: 'Where is it?', moves: 'open_drawer scratch_head', people: 2, view: [4, -0.3], look: [0.9, 0.4, 1.02], cast: ['man_diamond_sweater', 'woman_long_cardigan'], marks: [[1.35, 0.1, 0], [-1.5, 0.1, 80]], most: 60, code: "yield joe.act('open_drawer', { on: chest })",
  ready(t) { empty(t); t.a.hold(thing(t, 'wrench', t.at(1.3, 0)), 'left'); },
  *play(t) {
    const { a, b } = t, { chest } = t.with, o = t.keep.wrench as THREE.Object3D; yield a.act('open_drawer', { on: chest, part: 'drawer' } as any); yield 0.3; yield a.goTo(t.at(0.8, 0.28), { near: 0.12 }); yield a.face(t.turn(0)); a.lookAt(t.at(1.1, 0.9, 0.85)); yield 0.8; a.lookAt(t.at(0.1, 0.9, 0.85)); yield 0.8; b.lookAt(a); yield a.act('scratch_head'); const x = b.goTo(t.at(-0.75, 0.3), { near: 0.12 }); yield x; yield b.face(a.position); a.lookAt(b); yield b.say('What are you looking for?'); yield a.say('The wrench.');
    yield 0.6; b.lookAt(o); yield b.pointAt(place(o), { seconds: 1.3 }); a.lookAt(o); yield 1.6; a.lookAt(b); yield 0.4; yield a.say('The other one.'); yield 0.7; a.lookAt(null); b.lookAt(null);
  },
};
/** There is a technique to it. */
const DID_YOU_HIT_IT: Scene = {
  title: 'Did you try hitting it?', moves: 'look_closely desperate dance_easy', people: 2, cast: ['man_diamond_sweater', 'woman_long_cardigan'], marks: [[0.72, 0.22, 25], [-1.6, 0.25, 80]], most: 60, code: "yield joe.act('look_closely', { seconds: 3 })",
  ready(t) { empty(t); thing(t, 'boombox_silver', t.at(0.12, 0.74, 0.815), 180, 'radio'); t.a.hold(thing(t, 'screwdriver', t.at(0.3, 0)), 'right'); },
  *play(t) {
    const { a, b } = t, radio = t.keep.radio as THREE.Object3D, top = place(radio).add(V(0, 0.27, 0)); a.lookAt(place(radio)); yield a.act('look_closely', { seconds: 2.4 }); const hiss = sound(t).play('radio_static', { at: radio, gain: 0.5 }); yield 1.2; const x = b.goTo(t.at(-0.42, 0.24), { near: 0.1 }); a.act('desperate'); yield 1.6; hiss.stop?.(0.1); yield x; yield b.face(a.position); a.lookAt(b); b.lookAt(a); yield b.say('Did you try hitting it?'); yield 0.5; yield a.say('It is a precision instrument.'); yield 0.8;
    b.lookAt(top); yield b.face(place(radio)); b.reach(top.clone().add(V(0, 0.2, 0)), 'right'); yield 0.5; b.reach(top, 'right'); yield 0.12; sound(t).play('impact_thud', { at: radio }); const tune = sound(t).music('music_small_town', { from: radio, gain: 0.8 }); yield 0.3; b.reach(null, 'right'); a.lookAt(radio); yield 0.9; b.lookAt(a); yield b.goTo(t.at(-1.35, 0.2), { near: 0.2 }); b.act('dance_easy', { seconds: 5 }); a.lookAt(b); yield 4.6; tune.stop?.(0.8); a.lookAt(null); b.lookAt(null);
  },
};
/** It goes faster for two. */
const NINE_BOXES: Scene = {
  title: 'Nine boxes', moves: 'set_down_box wipe_brow lift_box nod', people: 2, cast: ['man_blue_shirt', 'woman_long_cardigan'], marks: [[3.7, 0.1, 90], [1.6, 1.2, -115]], most: 60, code: "yield joe.act('set_down_box')",
  ready(t) { empty(t); t.a.hold(thing(t, 'cardboard_box', t.at(3.7, 0.1), 90, 'parcel')); },
  *play(t) {
    const { a, b } = t, o = t.keep.parcel as THREE.Object3D; a.gait('carry'); yield a.goTo(t.at(2.65, -0.35), { near: 0.15 }); yield 0.4; yield a.act('set_down_box'); a.gait(null); b.lookAt(a); yield a.say('Nine.'); a.lookAt(null); const x = a.goTo(t.at(3.7, -0.2), { near: 0.2 }); yield 1.1; yield b.act('lift_box', { on: o }); b.lookAt(null); yield x; a.face(t.turn(-100)); a.act('wipe_brow'); b.gait('carry'); yield b.goTo(t.at(2.45, 0.45), { near: 0.15 }); yield 0.4; yield b.act('set_down_box'); b.gait(null); b.lookAt(a); yield a.face(place(o)); a.lookAt(o); yield 1.4; a.lookAt(b); yield 0.6;
    yield a.say('Ten?'); yield 0.6; b.act('nod'); yield 1.4; a.lookAt(null); b.lookAt(null);
  },
};
/** It says KITCHEN on it. */
const A_DUCK: Scene = {
  title: 'It says kitchen', moves: 'open_box', people: 2, cast: ['man_blue_shirt', 'woman_long_cardigan'], marks: [[0.35, 0.05, 180], [1.9, -0.7, 90]], most: 50, code: "yield joe.act('open_box', { on: carton })",
  ready(t) { empty(t); const c = thing(t, 'carton', t.at(0.35, -0.6, 0.765), 180); c.userData['work']?.(0); lies(t, thing(t, 'duck_decoy', t.at(0.35, -0.6, 0.8)), t.at(0.35, -0.6, 0.8), 90).visible = false; },
  *play(t) {
    const { a, b } = t, box = t.keep.carton as THREE.Object3D, duck = t.keep.duck_decoy as THREE.Object3D; b.lookAt(box); yield a.act('open_box', { on: box }); a.lookAt(place(box)); a.reach(t.at(0.35, -0.58, 1.0), 'right'); yield 0.7; duck.visible = true; a.hold(duck, 'right'); a.reach(null, 'right'); yield 0.7; a.lookAt(duck); yield 1.7; a.lookAt(b); b.lookAt(duck); yield a.say('Do we have a duck?'); yield 1.1; b.lookAt(a); yield b.say('We do now.'); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** A log on the middle of the block, in one piece again. */
const block = (t: Take, turn = 0): void => { empty(t); (lies(t, thing(t, 'log_split', t.at(0, 1.25, 0.43), turn, 'log'), t.at(0, 1.25, 0.43), turn).userData as any).work(0); };
/** What is split up there falls off to both sides, into the grass. */
const comesApart = function* (t: Take): Generator<any, void, any> {
  const log = t.keep.log as THREE.Object3D, halves = [log.getObjectByName('left half')!, log.getObjectByName('right half')!], y = log.position.y; yield () => Math.abs(halves[0]!.rotation.z) > 0.5; let from = t.g.time; yield () => { const u = Math.min(1, (t.g.time - from) / 0.3); log.position.y = y - 0.43 * u * u; return u >= 1; };
  yield 0.1; from = t.g.time; const x = halves.map((h) => h.position.x); yield () => { const u = Math.min(1, (t.g.time - from) / 0.35); halves.forEach((h, i) => { h.position.x = x[i]! + Math.sign(x[i]!) * 0.13 * u * (2 - u); }); return u >= 1; };
};
/** Oak. Sixty years old. So is she. */
const IT_WAS_OAK: Scene = {
  title: 'It is oak', moves: 'axe_sticks wipe_brow give_me hand_over split_log', people: 2, cast: ['man_feed_cap', 'woman_wool_coat'], marks: [[0, 0.1], [-0.45, 2.6, -165]], most: 60, code: "yield joe.act('split_log', { on: log })",
  ready(t) { block(t, 90); t.a.hold(thing(t, 'axe', t.at(0, 0)), 'right'); },
  *play(t) {
    const { a, b } = t, log = t.keep.log as THREE.Object3D; b.lookAt(a); a.lookAt(place(log)); yield 0.9; yield a.act('axe_sticks', { on: log }); yield a.act('wipe_brow', { hand: 'left' }); a.lookAt(b); yield a.say('It is oak.'); yield 0.5; yield b.act('give_me');
    yield a.goTo(t.at(0.95, 1.3), { near: 0.3 }); yield a.goTo(t.at(0.33, 2.6), { near: 0.1 }); const x = a.face(b.position); yield b.face(a.position); yield x; yield a.act('hand_over', { with: b }); yield 0.2; b.lookAt(null); a.lookAt(place(log));
    yield together(t, (function* () { yield b.act('split_log', { on: log }); })(), (function* () { yield 0.7; yield a.face(place(log)); })(), comesApart(t)); yield 0.5; a.lookAt(b); b.lookAt(a); yield b.say('It was.'); yield 0.9; a.lookAt(null); b.lookAt(null);
  },
};
/** It has to be said, and then it has to be said more exactly. */
const WHEN_I_NOD: Scene = {
  title: 'When I nod', moves: 'crouch_talk nod hand_over split_log', people: 2, cast: ['man_feed_cap', 'woman_wool_coat'], marks: [[0.72, 1.1, 100], [0, 0.1, 0]], most: 50, code: "yield june.act('hand_over', { with: joe })",
  ready(t) { block(t); t.b.hold(thing(t, 'axe', t.at(0, 0)), 'right'); },
  *play(t) {
    const { a, b } = t, log = t.keep.log as THREE.Object3D, side = t.at(0.12, 1.22, 0.62); a.act('crouch', { seconds: 60 }); yield 0.8; a.reach(side, 'right'); a.lookAt(log); b.lookAt(a); yield 1; a.lookAt(b); yield a.say('When I nod, you hit it.'); yield 0.7; b.lookAt(log); yield 0.6; b.lookAt(a); yield b.say('Hit what?'); yield 1.5; a.lookAt(log); yield 0.7; a.lookAt(b); yield 0.6; a.reach(null, 'right'); yield 0.3; a.stop(); yield 0.6;
    yield a.goTo(t.at(0.62, 0.1), { near: 0.12 }); yield a.face(b.position); yield b.face(a.position); yield b.act('hand_over', { with: a }); yield 0.4; b.lookAt(null); yield b.goTo(t.at(-1.5, 0.1), { near: 0.2 }); b.lookAt(log); b.face(place(log)); yield a.goTo(t.at(0, 0.1), { near: 0.1 }); yield a.face(place(log)); yield together(t, (function* () { yield a.act('split_log', { on: log }); })(), comesApart(t)); b.lookAt(a); a.lookAt(b); yield 0.5; b.act('nod'); yield 1.3; a.lookAt(null); b.lookAt(null);
  },
};
/** A tent stands as long as nobody needs its pegs for anything else. */
const THAT_WILL_HOLD: Scene = {
  title: 'That will hold', moves: 'drive_peg dust_hands scratch_head', people: 2, cast: ['man_checked_shirt', 'creature_ape'], marks: [[0.45, 0.35, -80], [2.2, 4.2, 190]], most: 60, code: "yield joe.act('drive_peg', { on: peg })",
  ready(t) { empty(t); const o = thing(t, 'tent_peg', t.at(-0.35, 0.35), 100, 'peg'); o.userData['work']?.(0); lies(t, o, t.at(-0.35, 0.35), 100); },
  *play(t) {
    const { a, b } = t, peg = t.keep.peg as THREE.Object3D; yield a.act('drive_peg', { on: peg }); yield a.act('dust_hands'); yield a.say('That will hold.'); const x = a.goTo(t.at(-0.6, -1.3), { near: 0.2 }); yield 0.5; yield b.goTo(t.at(0.15, 0.55), { near: 0.2 }); yield x; a.face(t.turn(160)); a.lookAt(t.at(-1.4, -3, 0.4)); yield b.face(place(peg)); b.lookAt(peg); b.reach(place(peg).add(V(0, 0.05, 0)), 'right'); yield 1.1; peg.userData['work']?.(0); b.hold(peg, 'right'); b.reach(null, 'right'); yield 0.6; b.lookAt(null); const y = b.goTo(t.at(3.2, 3.6), { near: 0.4 });
    yield 2.2; a.lookAt(null); yield a.goTo(t.at(0.3, -0.3), { near: 0.2 }); yield a.face(t.at(-0.35, 0.35)); a.lookAt(t.at(-0.35, 0.35, 0)); yield 1.4; yield a.act('scratch_head'); a.lookAt(b); yield y; yield 0.7; a.lookAt(null);
  },
};
/** They rehearse a funeral. One of them is not acting. */
const I_PLAY_HIM: Scene = {
  title: 'Did you know him?', moves: 'dig mourn nod', people: 2, cast: ['man_denim_cap', 'man_black_suit'], marks: [[0.05, -0.15], [-0.75, 2.1, 175]], most: 50, code: "joe.act('mourn', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; b.act('mourn', { seconds: 60 }); b.lookAt(place(t.with.hole)); a.act('dig'); yield 8.3; a.stop(); yield 0.5; a.lookAt(b); yield 0.9; yield a.say('Did you know him?'); yield 1; b.lookAt(a); yield b.say('I play him.'); b.lookAt(null); yield 0.8; a.act('nod'); yield 1.2; a.lookAt(null); a.act('dig'); yield 3.4; a.stop(); yield 0.4;
  },
};
/** A good grave is made to measure. */
const DOES_IT_FIT: Scene = {
  title: 'Does it fit?', moves: 'lean_and_look lie okay_sign', people: 2, cast: ['man_denim_cap', 'man_black_suit'], marks: [[1.45, 0.0, 40], [-1.5, 0.0, -90]], most: 50, code: "yield joe.act('lie')",
  *play(t) {
    const { a, b } = t, hole = place(t.with.hole); a.lookAt(hole); yield a.act('lean_and_look'); a.lookAt(b); b.lookAt(a); yield a.say('Would you mind?'); yield 0.7; b.act('nod'); yield 0.7; b.lookAt(null); yield b.goTo(t.at(0.55, -0.42), { near: 0.15 }); yield b.face(t.turn(-90)); yield b.act('lie'); a.lookAt(b); yield 0.6; yield measured(t, a, 0.7, 2.2); lets(a); a.lookAt(hole); yield 1.1; a.lookAt(b); yield b.say('How is it?'); yield a.act('okay_sign'); yield a.say('Room to grow.'); yield 0.6; a.lookAt(null);
  },
};
/** It says so on the sign. Everybody has to find out for himself. */
const WET_PAINT: Scene = {
  title: 'Wet paint', moves: 'paint_wall look_closely wipe_hands', people: 3, cast: ['worker_dungarees', 'woman_brown_jacket', 'grandfather'], marks: [[0.2, 0.0], [3.2, -0.5, 90], [4.3, -0.7, 90]], most: 60, code: "yield joe.act('paint_wall', { on: wall })",
  *play(t) {
    const { a, b, c } = t, wall = t.at(0.2, 0.83), touch = function* (p: Person, l: number): Generator<any, void, any> { yield p.goTo(t.at(l, 0.2), { near: 0.1 }); yield p.face(t.turn(0)); const at = t.at(l - 0.08, 0.86, 1.32); p.lookAt(at); yield 0.9; p.reach(at, 'right'); yield 0.75; p.reach(null, 'right'); yield 0.25; p.lookAt(p.joint('rightHand')); yield 0.9; p.lookAt(null); p.act('wipe_hands'); yield 1.5; };
    a.act('paint_wall', { on: wall, seconds: 6 }); yield 6.2; a.lookAt(you(t)); yield a.say('Wet paint.'); a.lookAt(null); const x = a.goTo(t.at(-1.7, -0.42), { near: 0.2 }); /* behind his bucket, not in it */ yield together(t, (function* () { yield* touch(b, 0.35); yield b.goTo(t.at(1.15, -0.05), { near: 0.2 }); yield b.face(t.at(0.4, 0.4)); })(), (function* () { yield 6.4; yield* touch(c, 0.45); })(), (function* () { yield x; a.act('hands_on_hips', { seconds: 40 }); })()); yield x;
    a.lookAt(b); yield 0.6; a.lookAt(c); yield 0.8; a.lookAt(null); a.stop(); yield 0.4; yield a.face(t.at(0.4, 0.3)); yield a.goTo(t.at(-0.1, 0.2), { near: 0.12 }); yield a.face(t.turn(0)); a.act('look_closely', { seconds: 1.6 }); yield 1.9; a.stop(); const at = t.at(-0.2, 0.86, 1.3); a.reach(at, 'right'); yield 0.8; a.reach(null, 'right'); yield 0.3; a.lookAt(a.joint('rightHand')); b.lookAt(a); c.lookAt(a); yield 1.1; yield a.act('nod'); a.lookAt(null); b.lookAt(null); c.lookAt(null);
  },
};
/** Three coats. */
const THE_OLD_ONE: Scene = {
  title: 'Three coats', moves: 'paint_wall lean_and_look rub_chin hang_head', people: 2, cast: ['worker_dungarees', 'woman_brown_jacket'], marks: [[0.1, 0.0], [1.5, -0.2, 70]], most: 40, code: "yield joe.act('paint_wall', { on: wall })",
  *play(t) {
    const { a, b } = t, wall = t.at(0.2, 0.83), look = t.at(0, 0.85, 1.5); b.lookAt(look); a.act('paint_wall', { on: wall, seconds: 7 }); yield 3; yield b.act('lean_and_look'); b.act('rub_chin', { seconds: 2.4 }); yield 2.4; a.stop(); a.lookAt(b); yield 0.8; b.lookAt(a); yield b.say('I think I liked the old one.'); yield 0.8; a.lookAt(look); yield 1.2; a.lookAt(null); b.lookAt(look); a.act('hang_head', { seconds: 2.4 }); yield 2.6; b.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the road, and the green
/** Two experts. */
const AT_THE_BOTTOM: Scene = {
  title: 'Only at the bottom', moves: 'look_closely kneel rub_chin nod', people: 2, cast: ['mechanic', 'woman_leather_jacket'], marks: [[0.15, -0.15, 0], [-1.35, -0.2, 40]], most: 40, code: "yield joe.act('kneel', { seconds: 4 })",
  *play(t) {
    const { a, b } = t, wheel = place(t.with.wheel); a.lookAt(wheel); b.lookAt(wheel); yield a.act('look_closely', { seconds: 2.2 }); a.act('kneel', { seconds: 4.6 }); b.act('rub_chin', { seconds: 3 }); yield 3.4; a.lookAt(b); yield a.say('It is only flat at the bottom.'); yield 0.4; b.stop(); a.lookAt(wheel); yield 1.4; a.lookAt(b); b.lookAt(a); yield 0.5; yield b.say('Then turn it over.'); yield 0.7; a.act('nod'); yield 1.3; a.lookAt(null); b.lookAt(null);
  },
};
/** It does not start, and then it does. */
const IT_CATCHES: Scene = {
  title: 'It catches', moves: 'push_car fall_forward thumbs_up', people: 2, cast: ['man_red_top', 'woman_parka'], marks: [[0.1, 0.35, 0], [-1.3, 2.6, 90]], most: 60, stays: true, code: "yield joe.act('push_car', { on: car })",
  ready(t) { empty(t); const { car } = t.with, at = homeOf(car); if (car.position.distanceTo(at) > 0.15) car.place(at, t.spot.facing); (t.b as any).ride(car, 'driver', { climbs: false }); },
  *play(t) {
    const { a, b } = t, { car } = t.with, at = homeOf(car); yield a.say('Ready?'); yield 0.5; car.horn(0.25); yield 0.6; a.act('push_car', { on: car }); yield () => car.position.distanceTo(at) > 0.7; sound(t).play('car_start', { at: car }); yield 0.5; car.parked = false; car.driver = b; car.controls = { steer: 0, throttle: 0.55, brake: 0 }; yield () => car.position.distanceTo(at) > 1.5; a.stop(); a.act('fall_forward'); yield () => car.position.distanceTo(at) > 3.1; car.controls = { steer: 0, throttle: 0, brake: 0.9 }; yield 1.6; car.horn(0.3); yield 0.3; yield b.say('It works!'); yield 0.6;
    a.lookAt(car); yield 0.9; yield a.act('thumbs_up'); a.lookAt(null); yield a.goTo(t.at(1.6, 0.6), { near: 0.3 }); yield () => { const far = car.position.distanceTo(at), slow = car.speed < -Math.min(1.5, 0.35 + far * 0.6); car.reversing = true; car.controls = { steer: 0, throttle: slow ? 0.3 : 0, brake: slow ? 0 : 0.45 }; return far < 0.12; }; car.reversing = false; car.controls = { steer: 0, throttle: 0, brake: 1 }; yield 0.6; car.driver = null; car.parked = true;
  },
};
/** One hears a great deal, once somebody has asked for silence. */
const QUIET_PLEASE: Scene = {
  title: 'Quiet, please', moves: 'golf_putt hush cough grab_head thumbs_up', people: 2, cast: ['man_sports_jacket', 'man_diamond_sweater'], marks: [[0.0, 0.85], [1.2, 2.55, 140]], most: 50, code: "yield joe.act('golf_putt', { on: ball })",
  *play(t) {
    const { a, b } = t, ball = (t.keep.ball ??= t.prop('golf_ball', { at: t.at(0.06, 1.51).toArray() })) as THREE.Object3D; lies(t, ball, t.at(0.06, 1.51, 0.022)); a.lookAt(ball); b.lookAt(ball); yield 1.2; sound(t).play('paper', { at: b, gain: 0.8 }); yield 0.5; a.lookAt(b); yield 1.1; a.act('hush'); b.lookAt(a); yield 1.6; b.act('no_harm'); yield 1.4; a.lookAt(ball); b.lookAt(ball); yield 1.3; const x = a.act('golf_putt', { on: ball, to: place(t.with.hole) } as any); yield 1.15; b.act('cough'); yield x; a.lookAt(t.at(0, 3.9)); b.lookAt(t.at(0, 3.9)); yield 1.5;
    a.act('grab_head'); yield 1.6; a.lookAt(b); yield 0.4; yield b.say('It is in.'); yield 0.6; a.lookAt(t.at(0, 3.9)); yield 0.9; a.lookAt(b); yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null);
  },
};
/** One can read a green like a letter. The other one never answers letters. */
const IT_BREAKS: Scene = {
  title: 'It breaks to the left', moves: 'examine_ground shade_eyes look_at_watch yawn pass_ball', people: 2, cast: ['man_sports_jacket', 'man_diamond_sweater'], marks: [[0.0, 0.85], [0.9, 2.9, 155]], most: 60, code: "yield joe.act('examine_ground')",
  ready(t) { empty(t); lies(t, thing(t, 'golf_ball', t.at(0.06, 1.51, 0.022), 180, 'ball'), t.at(0.06, 1.51, 0.022)); },
  *play(t) {
    const { a, b } = t, ball = t.keep.ball as THREE.Object3D, hole = t.at(0, 3.9); b.lookAt(a); yield a.act('examine_ground', { seconds: 4.4 }); a.lookAt(hole); b.act('look_at_watch'); yield a.act('shade_eyes', { seconds: 2.4 }); yield a.goTo(t.at(-0.75, 1.25), { near: 0.15 }); yield a.face(hole); b.act('yawn'); a.act('crouch', { seconds: 2.6 }); yield 3; yield a.say('It breaks to the left.'); yield 0.5; b.lookAt(null); yield b.goTo(t.at(0.42, 1.05), { near: 0.1 }); a.lookAt(b); yield b.face(hole); b.lookAt(ball); yield b.act('pass_ball', { on: ball, to: hole } as any); b.lookAt(hole); a.lookAt(hole); yield 1.4;
    sound(t).play('small_button', { at: hole, gain: 0.8 }); yield 0.7; a.lookAt(b); b.lookAt(a); yield b.say('It did.'); yield 1.1; a.lookAt(null); b.lookAt(null);
  },
};
/** Everybody has tried it, and nobody has ever done it. */
const TEN_DOLLARS: Scene = {
  title: 'Exactly ten dollars', moves: 'fuel_car', people: 2, cast: ['man_feed_cap', 'mechanic'], marks: [[0.65, -0.05, 0], [-0.9, 0.05, -90]], most: 50, code: "yield joe.act('fuel_car', { on: tank })",
  ready(t) { empty(t); const o = thing(t, 'fuel_nozzle', t.at(0.3, -0.3, 1.1), 0, 'nozzle'); o.userData['from'] = t.at(-0.2, -0.32, 1.45); t.a.hold(o, 'right'); },
  *play(t) {
    const { a, b } = t; const x = a.act('fuel_car', { on: place(t.with.tank) }); yield 3.4; b.lookAt(t.at(-0.1, -0.4, 1.5)); yield b.say('Eight dollars.'); yield 0.8; yield b.say('Nine.'); yield 0.8; b.lookAt(a); yield b.say('Nine ninety. Now!'); yield x; a.lookAt(b); b.lookAt(t.at(-0.1, -0.4, 1.5)); yield 1; b.lookAt(a); yield b.say('Twelve.'); yield 1.4; a.lookAt(null); b.lookAt(null);
  },
};
/** In films no policeman ever walks round a car. */
const A_WAY_ROUND: Scene = {
  title: 'There is a way round', moves: 'bonnet_slide hands_on_head pat_pockets', people: 2, cast: ['police_patrol', 'man_dark_shirt'], marks: [[1.5, -5.4, 0], [-1.35, 0.1, 0]], most: 60, code: "yield joe.act('bonnet_slide', { on: car })",
  *play(t) {
    const { a, b } = t, { car } = t.with; b.act('hands_on_head', { seconds: 60 }); yield 0.7; b.lookAt(a); yield a.act('bonnet_slide', { on: car }); yield a.goTo(t.at(2.6, 4.3), { near: 0.3 }); yield 0.3; yield a.act('pat_pockets'); a.lookAt(b); b.lookAt(a); yield 0.7; a.lookAt(null); yield a.act('bonnet_slide', { on: car }); yield a.goTo(t.at(-0.15, -0.55), { near: 0.2 }); yield a.face(b.position); a.lookAt(b); yield 0.5; yield b.say('There is a way round.'); yield 1.2; a.lookAt(null); b.lookAt(null);
  },
};
/** Ladies and gentlemen, start your engines. */
const THE_RACE_IS_ON: Scene = {
  title: 'The race is on', moves: 'flag_start walk_very_old look_at_watch', people: 2, cast: ['police_blue_shirt', 'grandfather'], marks: [[0.9, 1.2, 180], [-0.5, 2.6, 180]], most: 50, code: "yield joe.act('flag_start')",
  *play(t) {
    const { a, b } = t; a.lookAt(b); yield a.say('Ready?'); b.act('nod'); yield 1.3; a.lookAt(null); const x = a.act('flag_start'); yield 1.95; b.gait('very_old'); const y = b.goTo(t.at(-0.7, -0.6), { near: 0.2 }); yield x; a.lookAt(b); yield 1.4; a.act('look_at_watch'); yield 2.4; a.lookAt(b); yield y; yield 0.4; b.gait(null); yield 0.6; a.lookAt(null);
  },
};
/** He had not touched the ball. */
const THAT_WAS_A_SAVE: Scene = {
  title: 'That was a save', moves: 'goalkeeper_dive knee_slide', people: 2, cast: ['woman_short_blond', 'grandfather'], marks: [[0, 5.6, 180], [-4.0, 3.2, -40]], most: 60, code: "yield joe.act('goalkeeper_dive')",
  *play(t) {
    const { a, b } = t; b.lookAt(a); yield 0.6; yield a.act('goalkeeper_dive', { hand: 'left' }); a.lookAt(b); yield b.face(t.turn(-117)); b.lookAt(null); yield b.act('knee_slide'); yield 0.3; yield a.goTo(b, { near: 1.2 }); yield a.face(b.position); yield a.say('That was a save.'); b.lookAt(a); yield 0.7; yield b.say('I know.'); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** Chapter one. It has been chapter one since March. */
const VERY_BUSY: Scene = {
  title: 'Very busy', moves: 'pretend_to_work type_two_fingers arms_folded', people: 2, cast: ['man_diamond_sweater', 'woman_navy_suit'], marks: [[-0.1, -0.3, 0], [0.7, -1.9, 20]], most: 60, stays: true, code: "yield joe.act('pretend_to_work')",
  ready(t) { t.a.sit(t.with.seat); },
  *play(t) {
    const { a, b } = t, { seat } = t.with; yield a.sit(seat); yield 0.6; const x = a.act('pretend_to_work'); yield 2.6; yield b.goTo(t.at(0.75, 0.95), { near: 0.2 }); b.lookAt(a); yield 1.1; b.lookAt(null); yield b.goTo(t.at(0.7, -1.7), { near: 0.2 }); yield x; yield 0.8; yield b.goTo(t.at(0.68, 0.6), { near: 0.15 }); yield b.face(place(seat)); b.lookAt(a); b.act('arms_folded', { seconds: 30 }); yield 1.5; a.lookAt(b); yield 0.8; a.lookAt(null); a.act('type_two_fingers', { seconds: 5 }); yield 3.4; b.lookAt(you(t)); yield 1.2; b.lookAt(null); yield 0.8;
  },
};

/** Every family has one who packs and one who packs. */
const THAT_ONE_IS_MINE: Scene = {
  title: 'It is mine', moves: 'load_boot dust_hands carry_suitcase put_down_suitcase unload_boot', people: 2, cast: ['man_beige_sweater', 'woman_blue_blouse'], marks: [[0.35, -0.75, 10], [3.9, -1.0, 75]], most: 75, code: "yield joe.act('unload_boot', { on: car })",
  ready(t) { empty(t); const { car } = t.with, box = t.keep.carton as THREE.Object3D | undefined; if (box) lies(t, box, t.at(-2.5, 0.4), 20); /* of the scene before this one */ for (const o of car.luggage) t.g.scene.attach(o); car.boot.amount = 1; car.load(thing(t, 'suitcase', t.at(4, -1.4), 180, 'first')); const his = thing(t, 'suitcase_leather', t.at(0.35, -0.75), 180, 'his'), hers = thing(t, 'suitcase_leather', t.at(3.9, -1.0), 180, 'hers'); t.g.scene.add(his, hers); t.a.hold(his); t.b.hold(hers); },
  *play(t) {
    const { a, b } = t, { car } = t.with, { his, hers } = t.keep; yield a.act('load_boot', { on: car, thing: his }); a.act('dust_hands'); yield 1.1; b.gait('suitcase'); const x = b.goTo(t.at(1.1, 0.3), { near: 0.12 }); yield 0.6; yield a.say('That is everything.'); yield 0.3; a.lookAt(b); yield x; yield b.face(a.position); b.gait(null); b.lookAt(a); yield b.act('put_down_suitcase'); yield b.say('And this one.'); a.lookAt(hers); yield 1; a.lookAt(car.boot.world([0, 0.8, 2])); yield 1.1; a.lookAt(b); yield a.say('That does not fit.'); yield 0.7; yield b.say('It is mine.'); yield 1.2;
    a.lookAt(null); b.act('arms_folded', { seconds: 26 }); yield a.act('unload_boot', { on: car, thing: his, to: t.at(1.35, 1.2) }); /* where one sees it to the end: behind the boxes in front nobody would */ yield 0.2; yield a.act('load_boot', { on: car, thing: hers }); yield a.act('close', { on: car.boot }); a.act('dust_hands'); yield 0.6; b.lookAt(his); yield 0.7; yield b.say('And whose is that?'); a.lookAt(his); yield 1.1; a.lookAt(you(t)); yield 1.4; a.lookAt(null); b.lookAt(null);
  },
};
export const WORK: Record<string, readonly Scene[]> = {
  nail_table: [HARDER, STAND_BACK], saw_horses: [TOO_SHORT, MEASURE], vice: [LOOSENED, WHAT_FOR], crates: [HEAVY, NUMBER_TWENTY], trolley: [MIND_YOUR_BACKS, FRAGILE], paint_flat: [TO_THE_LEFT, IS_IT_DRY], rope_corner: [WHO_TURNED_OFF, NOT_THAT_ONE], ladder: [I_HAVE_IT, SEVEN_YEARS], gallery: [FROM_THE_TOP, LOOK_OUT], odd_shelves: [A_HEAD, SHELF_FOUR],
  court_hoop: [NOTHING_BUT_NET, LEFT_HANGING], court_wall: [PENALTY, DID_IT_MOVE], court_catch: [FURTHER, SLOW_MOTION], court_jump: [WORLD_RECORD], gym_mat: [AND_RELAX, NINETY_EIGHT, NINETEEN_TO_GO], gym_mat2: [HIS_TURN, INNER_PEACE], weights: [CARDBOARD, ONE_MORE], punch_bag: [HITS_BACK, ONE_FINGER], gym_mirror: [THE_LEFT_ONE, YOUR_STEP], lockers: [ON_POINTS, TUESDAYS],
  driveway: [THAT_ONE_IS_MINE], garage_car: [TRY_IT_NOW, CLEAN_WORK], garage_bench: [WHERE_IS_IT, DID_YOU_HIT_IT], moving_boxes: [NINE_BOXES, A_DUCK], chopping_block: [IT_WAS_OAK, WHEN_I_NOD], hole: [I_PLAY_HIM, DOES_IT_FIT], paint_wall: [WET_PAINT, THE_OLD_ONE], wheel_change: [AT_THE_BOTTOM], breakdown: [IT_CATCHES], putting_green: [QUIET_PLEASE, IT_BREAKS], tent: [THAT_WILL_HOLD], pump: [TEN_DOLLARS], frisk_car: [A_WAY_ROUND], junction: [THE_RACE_IS_ON], arena: [THAT_WAS_A_SAVE], desk: [VERY_BUSY],
};
