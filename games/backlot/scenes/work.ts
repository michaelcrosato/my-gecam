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
const lets = (p: Person): void => { p.reach(null, 'left'); p.reach(null, 'right'); };

// ---------------------------------------------------------------------------------------------- the workshop
/** She has said it once. */
const HARDER: Scene = {
  title: 'Harder', moves: 'hit_thumb arms_folded look_closely', people: 2, cast: ['man_checked_shirt', 'woman_leather_jacket'], marks: [[0, -0.1], [-1.3, 0.05, -80]], code: "yield joe.act('hit_thumb', { on: nail })",
  ready(t) { empty(t); thing(t, 'nail_board', t.at(0, 0.44, 0.8), 0).userData['work'](0); },
  *play(t) {
    const { a, b } = t, nail = t.keep.nail_board as THREE.Object3D; b.act('arms_folded', { seconds: 9 }); b.lookAt(place(nail)); const x = a.act('hit_thumb', { on: nail }); yield 2.5; yield b.say('Harder.'); yield 1.9; b.lookAt(a); yield x; b.stop(); yield 0.3;
    yield b.goTo(a, { near: 0.8 }); yield b.face(a.position); a.lookAt(b); b.lookAt(a.joint('leftHand')); b.act('look_closely', { seconds: 2.2 }); yield 1.7; a.lookAt(a.joint('leftHand')); yield 0.8; b.lookAt(a); yield b.say('Wrong nail.'); yield 0.9; a.lookAt(b); yield 0.6;
  },
};
/** Fire in the hole. */
const STAND_BACK: Scene = {
  title: 'Stand back', moves: 'hammer cover_ears rub_hands look_closely thumbs_up', people: 2, cast: ['man_checked_shirt', 'woman_leather_jacket'], marks: [[0, -0.1], [-1.3, 0.05, -80]],
  ready(t) { empty(t); thing(t, 'nail_board', t.at(0, 0.44, 0.8), 0).userData['work'](0.1); },
  *play(t) {
    const { a, b } = t, nail = t.keep.nail_board as THREE.Object3D; a.lookAt(place(nail)); yield a.act('rub_hands'); a.lookAt(b); b.lookAt(a); yield a.say('Stand back.'); const x = b.goTo(t.at(-3.1, 0.45), { near: 0.2 }); yield 0.9; a.lookAt(null); yield x; yield b.face(a.position); b.act('cover_ears', { seconds: 60 }); yield 0.9; a.lookAt(b); yield 0.5; a.act('nod'); yield 0.9; a.lookAt(null);
    a.act('hammer', { on: nail }); yield 2.35; a.stop(); yield 0.35; yield a.act('look_closely', { seconds: 2 }); a.lookAt(b); yield a.say('That will hold.'); b.stop(); yield 0.7; yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null);
  },
};
/** Measure once, cut three times. */
const TOO_SHORT: Scene = {
  title: 'Still too short', moves: 'saw arms_folded scratch_head think', people: 2, cast: ['worker_tool_belt', 'man_hoodie'], marks: [[0, -0.1], [-0.6, 2.15, 180]], most: 50, code: "yield joe.act('saw', { on: plank })",
  ready(t) { empty(t); thing(t, 'plank', t.at(0.2, 1.05, 0.79), 0).userData['work'](0); },
  *play(t) {
    const { a, b } = t, plank = t.keep.plank as THREE.Object3D, end = t.at(-0.35, 1.05, 0.85); b.act('arms_folded', { seconds: 15 }); b.lookAt(place(plank)); yield a.act('saw', { on: plank }); yield 0.3; a.lookAt(end); b.lookAt(end); yield 0.5; yield measured(t, a, 0.42, 1.3); lets(a); a.act('scratch_head'); yield 1.6;
    a.lookAt(b); b.lookAt(a); yield a.say('I have cut it three times.'); yield 0.5; a.lookAt(end); yield a.say('And it is still too short.'); yield 0.7; b.lookAt(end); b.act('think'); yield 3.2; a.lookAt(null); b.lookAt(null);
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
  title: 'This one is heavy', moves: 'crack_knuckles lift_heavy wipe_brow lift_box walk_carry', people: 2, cast: ['man_dark_tshirt', 'woman_short_blond'], marks: [[-0.35, 0.15, -90], [1.45, 0.75, 120]], most: 60, code: "yield joe.act('lift_heavy', { on: crate })",
  ready(t) { empty(t); lies(t, thing(t, 'cardboard_box', t.at(0.35, 0.15), 180, 'crate'), t.at(0.35, 0.13), 180); },
  *play(t) {
    const { a, b } = t, crate = t.keep.crate as THREE.Object3D; b.lookAt(a); a.lookAt(place(crate)); yield a.act('crack_knuckles'); yield a.act('lift_heavy', { on: crate }); a.lookAt(b); yield a.act('wipe_brow'); yield a.say('This one is heavy.'); yield 0.6; b.lookAt(crate); yield 0.8;
    const y = a.goTo(t.at(-0.9, 0.55), { facing: crate, near: 0.15 } as any); yield b.act('lift_box', { on: crate }); yield y; b.lookAt(a); a.lookAt(b); yield 1.1; b.lookAt(null); b.gait('carry'); const x = b.goTo(t.at(1.9, 0.1), { near: 0.3 }); yield 1.2; yield a.say('It was, just now.'); yield x; b.gait(null); a.lookAt(null);
  },
};
/** As if it were made of glass. */
const FRAGILE: Scene = {
  title: 'This side up', moves: 'carry_together calm_down sigh', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[-1.0, -4.3, 0], [-2.3, -3.1, 180]], most: 60, code: "yield june.act('carry_together', { with: joe, on: crate, to: [2.5, -3] })",
  ready(t) { empty(t); lies(t, thing(t, 'crate_wood', t.at(-1.6, -3.7), 0, 'crate'), t.at(-1.6, -3.7), 0); },
  *play(t) {
    const { a, b } = t, crate = t.keep.crate as THREE.Object3D; a.lookAt(crate); b.lookAt(crate); yield 0.4; a.act('calm_down'); yield a.say('Gently.'); yield b.act('carry_together', { with: a, on: crate, to: t.at(-1.5, -0.9) } as any); a.lookAt(b); b.lookAt(a); yield 0.5; a.act('sigh'); yield 1.6; sound(t).play('glass_break', { at: crate, gain: 0.8 }); a.lookAt(crate); b.lookAt(crate); yield 1.5; a.lookAt(b); b.lookAt(a); yield 1.2;
    a.lookAt(you(t)); yield 0.8; b.lookAt(null); const x = b.goTo(t.at(-3.4, -3.4), { near: 0.3 }); yield 0.3; a.lookAt(null); const y = a.goTo(t.at(-0.2, -4.4), { near: 0.3 }); sound(t).play('whistle_human', { at: a, gain: 0.5 }); yield x; yield y;
  },
};
/** Eighty pounds of rubber wheels, and what lies on it. */
const MIND_YOUR_BACKS: Scene = {
  title: 'Mind your backs', moves: 'trolley shoo stop wipe_brow shrug', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[0, -4.75], [-0.85, -2.6, 0]], most: 60, code: "yield joe.act('trolley', { on: trolley, seconds: 7 })",
  ready(t) { empty(t); const cart = t.with.trolley as THREE.Object3D; t.keep.home ??= { at: cart.position.clone(), turn: cart.rotation.y + Math.PI }; /* its bar to whoever comes from behind */ (t.g as any).world.remove(cart); cart.position.copy(t.keep.home.at); cart.rotation.y = t.keep.home.turn; (t.g as any).world.add(cart, { solid: 'mesh' }); const o = thing(t, 'duck_decoy', t.at(0, -3.7)); for (const p of t.all) if (p.holding() === o) p.hold(null); cart.add(o); o.position.set(0, 0.215, -0.05); o.rotation.set(0, 0.2, 0); },
  *play(t) {
    const { a, b } = t, cart = t.with.trolley as THREE.Object3D, duck = t.keep.duck_decoy as THREE.Object3D; b.lookAt(t.at(0, 5, 1.4)); yield b.act('stop'); yield b.say('Mind your backs!'); const push = a.act('trolley', { on: cart, seconds: 3.6 }), x = b.goTo(t.at(-0.75, 0.2), { near: 0.3 }); yield 1.2; b.act('shoo'); yield b.say('Heavy load coming through!'); yield push; yield x; b.lookAt(a); b.face(a.position); a.act('wipe_brow'); yield 1.8;
    yield b.goTo(cart.localToWorld(V(-0.75, 0, -0.1)).setY(t.spot.at.y), { near: 0.12 }); yield b.face(place(duck)); b.lookAt(duck); yield 0.5; b.reach(place(duck).add(V(0, 0.12, 0)), 'right'); yield 0.7; t.g.scene.attach(duck); b.hold(duck, 'right'); b.reach(null, 'right'); yield 0.7; b.lookAt(a); a.lookAt(b); yield b.say('Where do you want it?'); a.act('shrug'); yield 1.4; a.lookAt(null); b.lookAt(null);
  },
};
/** The wall is four and a half metres long and stands on the floor. */
const TO_THE_LEFT: Scene = {
  title: 'A little to the left', moves: 'paint_wall frame_shot push_wall okay_sign', people: 2, cast: ['man_denim_cap', 'woman_blue_blouse'], marks: [[0.3, -0.2], [-1.0, -1.3, -10]], most: 60, code: "yield joe.act('push_wall', { on: wall })",
  *play(t) {
    const { a, b } = t, face = t.at(0, 0.945, 0), look = t.at(-0.2, 0.95, 1.5); a.act('paint_wall', { on: face, seconds: 8 }); yield 1; b.goTo(t.at(-0.75, -0.95), { near: 0.2 }); b.lookAt(look); yield 3.6; yield b.act('frame_shot'); yield b.say('Could it go a little to the left?'); a.stop(); a.lookAt(b); yield 0.9; a.lookAt(look); yield 1.2; a.lookAt(b); yield 0.6; a.lookAt(null);
    a.act('push_wall', { on: face }); yield 6.4; a.stop(); yield 0.4; b.act('frame_shot'); yield 1.5; a.lookAt(b); yield 0.9; b.lookAt(a); yield b.act('okay_sign'); yield b.say('Perfect.'); yield 0.5; a.act('wipe_brow'); yield 1.6; a.lookAt(null); b.lookAt(null);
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
/** He holds it. He really does. */
const I_HAVE_IT: Scene = {
  title: 'I have got it', moves: 'ladder look_up look_at_watch', people: 2, cast: ['worker_dungarees', 'man_hoodie'], marks: [[-0.1, -0.5, 0], [0.75, 0.55, 90]], most: 60, code: "yield joe.act('ladder')",
  *play(t) {
    const { a, b } = t, side = t.at(0.26, 0.74, 1.3); a.lookAt(b); b.lookAt(a); yield a.say('Have you got it?'); b.reach(side, 'right'); yield 0.6; yield b.say('I have got it.'); a.lookAt(null); b.lookAt(null); yield a.goTo(t.at(0.0, 0.12), { near: 0.1 }); yield a.face(t.turn(0)); const up = a.act('ladder'); b.lookAt(a); yield 4.6; sound(t).play('doorbell', { at: t.at(-6, -4, 2) }); b.lookAt(t.at(-6, -4, 1.4)); yield 0.7; b.act('look_at_watch'); yield 1;
    yield b.say('Lunch.'); b.reach(null, 'right'); b.lookAt(null); b.goTo(t.at(3.4, 0.1), { near: 0.4 }); yield up; a.lookAt(t.at(0.75, 0.55, 1.2)); yield 0.7; yield a.say('Thank you.'); yield 0.6; a.lookAt(you(t)); yield 0.6; a.lookAt(null);
  },
};
/** Nobody walks under a ladder. */
const SEVEN_YEARS: Scene = {
  title: 'Seven years', moves: 'look_up fingers_crossed walk_big_steps put_down_floor face_in_hand', people: 1, cast: ['worker_dungarees'], marks: [[3.1, 0.0, 90]], most: 40,
  ready(t) { empty(t); t.a.hold(thing(t, 'picture_framed', t.at(3.1, 0)), 'right'); },
  *play(t) {
    const { a } = t, top = t.at(0, 1.2, 2.6); yield a.goTo(t.at(0.95, 0.35), { near: 0.15 }); a.lookAt(top); yield 1.3; a.lookAt(null); a.gait('big_steps'); yield a.goTo(t.at(0.5, -0.5), { near: 0.25 }); yield a.goTo(t.at(-0.6, -0.5), { near: 0.25 }); yield a.goTo(t.at(-1.5, 0.35), { near: 0.2 }); a.gait(null); a.lookAt(top); yield 0.7; yield a.act('fingers_crossed'); a.lookAt(null); a.act('put_down_floor'); yield 2.1;
    sound(t).play('glass_break', { at: a.joint('rightHand'), gain: 0.9 }); yield 1.6; a.lookAt(a.joint('rightHand')); yield 0.9; a.act('face_in_hand', { seconds: 3 }); yield 2.6; a.lookAt(null);
  },
};
/** The death scene. It has been going on since nine. */
const FROM_THE_TOP: Scene = {
  title: 'Once more, with feeling', moves: 'touched read_book desperate nod', people: 2, cast: ['man_dark_shirt', 'woman_long_cardigan'], marks: [[0.35, 0.05, 0], [-1.5, 0.05, 60]], most: 60, code: "yield joe.act('touched')",
  ready(t) { empty(t); t.b.hold(thing(t, 'book_open', t.at(-1.4, 0)), 'left'); },
  *play(t) {
    const { a, b } = t; b.act('read_book', { seconds: 60 }); a.act('touched'); yield a.say('To die... to sleep!', { loud: true } as any); yield 0.4; yield b.say('To sleep. To die.'); a.lookAt(b); yield 0.7; a.lookAt(null); a.act('touched'); yield a.say('To die... to sleep!', { loud: true } as any); yield 0.5; b.lookAt(a); yield b.say('Sleep first.'); a.lookAt(b); yield 1; a.lookAt(null); yield a.act('nod'); a.act('touched'); yield 0.4;
    yield a.say('To die...', { loud: true } as any); b.lookAt(a); yield 1.2; b.stop(); yield b.act('desperate'); yield b.say('Then die.'); b.lookAt(null); yield 0.6; a.lookAt(you(t)); yield 0.8; a.lookAt(null);
  },
};
/** Something has gone over the rail. */
const LOOK_OUT: Scene = {
  title: 'Look out', moves: 'lean_rail gasp crouch hush', people: 2, cast: ['man_dark_shirt', 'woman_long_cardigan'], marks: [[0.45, 0.0], [-0.55, 0.0]], most: 40, code: "joe.act('lean_rail', { seconds: 8 })",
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
  title: 'Shelf four', moves: 'put_on_mask roar give_me take_off_mask hang_head', people: 2, cast: ['woman_leather_jacket', 'man_beige_sweater'], marks: [[2.1, -0.4, -90], [-1.3, -0.1, 0]], most: 50, code: "yield joe.act('put_on_mask')",
  ready(t) { empty(t); t.a.hold(thing(t, 'clipboard', t.at(2, -0.4)), 'left'); },
  *play(t) {
    const { a, b } = t; a.act('write', { seconds: 60 }); b.lookAt(a); yield 0.6; yield b.act('put_on_mask'); b.lookAt(null); yield b.goTo(t.at(1.05, -0.55), { near: 0.15 }); yield b.face(a.position); yield b.act('roar'); yield 0.9; a.lookAt(b); yield 1.1; yield a.say('Shelf four.'); yield 0.8; a.stop(); a.act('give_me'); yield 0.9; yield b.act('take_off_mask'); yield 0.4; b.lookAt(a); yield b.say('Not even a little?'); a.act('shake_head'); yield 1.5; b.stop(); b.lookAt(null); b.act('hang_head', { seconds: 2.6 }); yield 2; a.lookAt(null);
  },
};

export const WORK: Record<string, readonly Scene[]> = {
  nail_table: [HARDER, STAND_BACK], saw_horses: [TOO_SHORT, MEASURE], vice: [LOOSENED, WHAT_FOR], crates: [HEAVY], trolley: [MIND_YOUR_BACKS, FRAGILE], paint_flat: [TO_THE_LEFT], rope_corner: [WHO_TURNED_OFF], ladder: [I_HAVE_IT, SEVEN_YEARS], gallery: [FROM_THE_TOP, LOOK_OUT], odd_shelves: [A_HEAD, SHELF_FOUR],
};
