import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Downstairs in the house whose fourth wall is missing, and in its garden. Whoever plays it, it is always the same family: he falls asleep wherever something is soft and has never been asleep in his life, she knows it and lets him have it, and nobody can leave anything alone in the kitchen.
 */
const you = (t: Take): any => t.g.player;
/** Goes there in a way of his own, and walks like everybody else again when he has come to rest. */
const goes = function* (p: Person, way: string, to: any, near = 0.3): Generator<any, void, any> { p.gait(way as any); yield p.goTo(to, { near }); yield 0.3; p.gait(null); };
/** Before anybody comes to it: shut, and not locked. */
const shut = (t: Take): void => { const { door } = t.with; door.locked = false; if (door.angle > 1) door.close(0.4); };
/** What only one scene needs is gone before the next. */
const clear = (t: Take): void => { for (const o of t.things.filter((x) => x.userData.ofLine)) { t.g.world.remove(o); t.things.splice(t.things.indexOf(o), 1); } };
/** A thing for one take, its front turned `turn` degrees to the right of where the spot looks; what the scene before has left is cleared away first. */
const thing = (t: Take, name: string, id: string, at: THREE.Vector3, turn: number): any => { clear(t); const o: any = t.prop(id, { at: at.toArray(), facing: t.turn(turn) }); o.userData.ofLine = true; return (t.keep[name] = o); };

// ---------------------------------------------------------------------------------------------- the living room
/** He has not slept. He was listening. */
const LISTENING: Scene = {
  title: 'I was listening', moves: 'nod_off watch_tv asleep_in_chair', people: 1, cast: ['grandfather'], marks: [[0.2, 0.2]], most: 60, code: "yield joe.act('nod_off', { seconds: 12 })",
  *play(t) {
    const { a } = t; yield a.sit(t.with.seat); yield 0.4; yield a.act('watch_tv', { seconds: 4.5 }); yield 0.3; yield a.act('nod_off', { seconds: 11 }); a.lookAt(you(t)); yield 0.9; yield a.say('I was listening.'); yield 1.1; a.lookAt(null); yield 0.8; a.act('asleep_in_chair'); yield 8;
  },
};
/** Extras die a lot. At home they ask whether one has eaten. */
const HOME: Scene = {
  title: 'Home from work', moves: 'flop_down read_paper nod', people: 2, marks: [[-2.6, 0.6, -90], [0.55, 0]], most: 45, code: "yield joe.act('flop_down', { on: sofa })",
  *play(t) {
    const { a, b } = t; a.gait('tired'); yield b.sit(t.with.seat2); const reads = b.act('read_paper', { seconds: 17 }); yield a.act('flop_down', { on: t.with.seat }); a.gait(null); yield 1.2;
    yield b.say('How was work?'); yield 0.7; yield a.say('They shot me four times.'); yield 1.3; yield b.say('Did you eat?'); yield 0.8; a.lookAt(b); yield 0.6; yield a.act('nod'); a.lookAt(null); yield reads; yield 1;
  },
};
/** He is fast asleep. All the same, she had better not get between him and the screen. */
const I_CANT_SEE: Scene = {
  title: "I can't see", moves: 'asleep_in_chair tiptoe look_closely shrug', people: 2, cast: ['man_beige_sweater', 'woman_cardigan'], marks: [[0.2, -0.15, 180], [-0.9, 2.3, -150]], most: 60, code: "yield joe.act('asleep_in_chair', { seconds: 20 })",
  *play(t) {
    const { a, b } = t, seat = t.with.seat; yield a.sit(seat); yield 0.3; a.act('asleep_in_chair'); yield 2.4; b.gait('tiptoe'); yield b.goTo(t.at(0.45, 0.04), { near: 0.12 }); b.gait(null); yield 0.2; yield a.say("I can't see."); yield 0.6; b.lookAt(a); yield b.face(seat); yield b.act('look_closely', { seconds: 4 }); b.lookAt(you(t)); yield 0.8; yield b.act('shrug'); b.lookAt(null); yield* goes(b, 'tiptoe', t.mark(1).at); yield 1.5;
  },
};
/** As soon as his hand is on its frame the picture goes up or down with it, so many metres. */
const shifts = (t: Take, p: Person, o: THREE.Object3D, by: number): void => { const at = new THREE.Vector3(), hand = new THREE.Vector3(); t.g.run(function* () {
  yield () => { (o.getObjectByName('grip') ?? o).getWorldPosition(at); p.joint('rightHand').getWorldPosition(hand); return at.distanceTo(hand) < 0.13; }; yield 0.35; const y = o.position.y, from = t.g.time; yield () => { const k = Math.min(1, (t.g.time - from) / 0.8); o.position.y = y + by * k * k * (3 - 2 * k); return k >= 1; };
}); };
/** Higher. Lower. It was better before. */
const BETTER_BEFORE: Scene = {
  title: 'It was better before', moves: 'hang_picture straighten_picture rub_chin throw_up_hands', people: 2, marks: [[0, 0.24], [-1.9, 0.1, -65]], most: 60, code: "yield joe.act('hang_picture')",
  ready(t) { const picture = thing(t, 'picture', 'picture_framed', t.at(0.3, 0.2, 0.7), 180); picture.userData.work = undefined; /* it hangs straight as it is: here it only goes up and down */ t.a.hold(picture, 'right'); },
  *play(t) {
    const { a, b } = t, on = t.keep.picture; b.lookAt(t.with.nail); yield a.act('hang_picture'); a.lookAt(b); yield 0.4; b.act('rub_chin', { seconds: 3 }); yield 1.6; yield b.say('Higher.'); a.lookAt(null); yield 0.3; shifts(t, a, on, 0.07); yield a.act('straighten_picture', { on }); a.lookAt(b); yield 0.9; yield b.say('Lower.'); a.lookAt(null); yield 0.5; shifts(t, a, on, -0.09); yield a.act('straighten_picture', { on }); a.lookAt(b); yield 0.6;
    b.act('rub_chin', { seconds: 3.4 }); yield 2.6; yield b.say('It was better before.'); yield 0.5; yield a.act('throw_up_hands'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** He lets the day in, turns round, and half of his house is gone. So he shuts the curtains. */
const A_WALL_HERE: Scene = {
  title: 'There was a wall here', moves: 'open_curtains flinch draw_curtains', people: 1, marks: [[0, -0.3]], most: 45, code: "yield joe.act('open_curtains', { on: curtains })",
  ready(t) { for (const half of t.with.curtains.parts) half.amount = 0; /* he opens the one he can reach over the radiator, and in the end the whole window is dark again */ },
  *play(t) {
    const { a } = t, half = { on: t.with.curtains, part: 'right' } as any; yield a.act('open_curtains', half); yield 0.4; yield a.goTo(t.at(-0.05, -0.62), { near: 0.12, facing: t.with.window }); yield 0.9; yield a.face(you(t).position); a.lookAt(you(t)); yield 0.25; yield a.act('flinch'); yield 0.3; yield a.say('There was a wall here this morning.'); yield 1; a.lookAt(null); yield a.act('draw_curtains', half); yield 0.6; a.lookAt(you(t)); yield 1; a.lookAt(null);
  },
};
/** The baby is played by a doll. One does not say so in front of it. */
const SHE_HEARS: Scene = {
  title: 'She can hear you', moves: 'rock_baby look_closely zip_lips', people: 2, marks: [[0.6, -0.5, -140], [-2.1, -2.3, 40]], most: 50, code: "yield joe.act('rock_baby', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; a.act('rock_baby', { seconds: 60 }); yield 3.4; b.gait('tiptoe'); yield b.goTo(t.at(-0.15, -0.75), { near: 0.12 }); b.gait(null); b.lookAt(a); yield b.face(a.position); yield b.act('look_closely', { seconds: 2.4 }); yield b.say('That is a doll.'); yield 0.9; a.lookAt(b); yield 0.6; yield a.say('She can hear you.'); yield 0.9; a.lookAt(null); yield b.act('zip_lips'); b.lookAt(null); yield* goes(b, 'tiptoe', t.mark(1).at); yield 2;
  },
};
/** The old man on the porch reads the paper until the paper is too much for him. */
const NOTHING_IN_IT: Scene = {
  title: 'Nothing in the paper', moves: 'read_paper nod_off', people: 1, cast: ['grandfather'], marks: [[0, 0.1]], most: 60, code: "yield joe.act('read_paper', { seconds: 9 })",
  *play(t) { const { a } = t; yield a.sit(t.with.seat); yield 0.4; yield a.act('read_paper', { seconds: 7 }); yield a.say('Nothing. Again.'); yield 0.6; yield a.act('nod_off', { seconds: 11 }); yield a.say('What? No.'); yield 1; },
};

// ---------------------------------------------------------------------------------------------- the kitchen
/** She says so. He does it all the same. Then she does it. */
const CAREFUL: Scene = {
  title: "Careful, it's hot", moves: 'burnt_tongue laugh_at', people: 2, marks: [[0.75, 0.35, 30], [0.75, 2.3, 120]], most: 50, code: "yield joe.act('burnt_tongue')", ready: clear,
  *play(t) {
    const { a, b } = t, sits = a.sit(t.with.seat); yield b.sit(t.with.seat3); yield sits; a.lookAt(b); b.lookAt(a); yield 0.4; yield b.say("Careful, it's hot."); yield 0.3; const x = a.act('burnt_tongue'); yield 2.6; b.act('laugh_at'); yield x; yield 0.5; yield b.say('I told you.'); yield 0.4; const y = b.act('burnt_tongue'); yield 2.4; a.act('laugh_at'); yield y; yield 0.7; a.lookAt(null); b.lookAt(null);
  },
};
/** The most beautiful present of the studio. It has been given eleven times. */
const JUST_WHAT_I_WANTED: Scene = {
  title: 'Just what I wanted', moves: 'unwrap_present hug', people: 2, marks: [[1.0, 1.4, 108], [1.05, 2.25, 150]], most: 50, code: "yield joe.act('unwrap_present', { on: present })",
  ready(t) { thing(t, 'present', 'present_box', t.at(0.11, 1.13, 0.66), -72); },
  *play(t) {
    const { a, b } = t; b.lookAt(a); a.lookAt(b); yield 0.5; yield b.say('Go on.'); a.lookAt(null); yield a.act('unwrap_present', { on: t.keep.present }); yield 0.6; a.lookAt(b); yield 0.5; yield a.say('It is empty.'); yield 0.7; yield b.say("It's only a prop."); yield 1.5; yield a.say('Just what I wanted.'); yield a.act('hug', { with: b }); a.lookAt(null); b.lookAt(null); yield 0.6;
  },
};
/** Somebody has a birthday in a house that lacks something. */
const A_WISH: Scene = {
  title: 'Make a wish', moves: 'blow_out_candles applaud', people: 2, marks: [[1.0, 1.4, 108], [1.05, 2.25, 150]], most: 45, code: "yield joe.act('blow_out_candles', { on: cake })",
  ready(t) { thing(t, 'cake', 'birthday_cake', t.at(0.11, 1.13, 0.66), -72); },
  *play(t) {
    const { a, b } = t; b.lookAt(a); yield 0.4; yield b.say('Make a wish.'); yield 0.2; const x = a.act('blow_out_candles', { on: t.keep.cake }); yield 4.4; b.act('applaud', { seconds: 2.2 }); yield x; yield 0.3; a.lookAt(b); yield b.say('What did you wish for?'); yield 0.8; a.lookAt(you(t)); yield 0.5; yield a.say('A fourth wall.'); yield 0.7; b.lookAt(you(t)); yield 2; a.lookAt(null); b.lookAt(null);
  },
};
/** Somebody weeps over a chopping board. The other one asks what one asks in such a case. */
const DID_IT_SUFFER: Scene = {
  title: 'Did it suffer?', moves: 'chop_onion wipe_tears shake_head', people: 2, marks: [[0, 0.02], [1.2, 0.7, 120]], most: 60, code: "yield joe.act('chop_onion')",
  ready(t) { thing(t, 'board', 'chopping_board', t.at(0, 0.5, 0.91), 180); },
  *play(t) {
    const { a, b } = t, x = a.act('chop_onion'); yield 5; b.lookAt(a); yield 1.2; yield b.say('What happened?'); yield x; a.lookAt(b); yield 0.6; yield a.say('The onion.'); yield 0.5; b.lookAt(t.with.counter); yield 1.6; b.lookAt(a); yield b.say('Did it suffer?'); yield 0.4; yield a.act('shake_head'); a.act('wipe_tears'); yield 0.9; yield b.act('wipe_tears'); yield 0.6; a.lookAt(null); b.lookAt(null);
  },
};
/** The most beautiful one yet. Thirty-nine to go. */
const FOR_THE_CREW: Scene = {
  title: 'Breakfast for the crew', moves: 'flip_pancake applaud sigh', people: 2, marks: [[0, 0.05], [-1.0, 0.35, 93]], most: 45, code: "yield joe.act('flip_pancake')",
  *play(t) { const { a, b } = t; b.lookAt(a); yield a.act('flip_pancake'); a.lookAt(b); b.act('applaud', { seconds: 2.6 }); yield 1; yield a.act('nod'); yield 1.4; yield b.say('Thirty-nine to go.'); yield 0.9; a.lookAt(null); yield a.act('sigh'); yield 0.3; const x = a.act('flip_pancake'); b.lookAt(null); yield x; },
};
/** It is full to the top. There is nothing in it. */
const NOTHING_NEW: Scene = {
  title: 'Nothing new', moves: 'look_in_fridge rub_chin', people: 1, marks: [[0.1, -0.35]], most: 60, code: "yield joe.act('look_in_fridge', { on: fridge })",
  *play(t) {
    const { a } = t, on = t.with.fridge; yield a.act('look_in_fridge', { on }); yield 0.3; yield a.goTo(t.at(-0.9, -0.15), { near: 0.2 }); yield a.face(t.at(-1.2, -1.2)); yield a.act('rub_chin', { seconds: 2.6 }); yield 0.2; yield a.act('look_in_fridge', { on }); yield 0.4; a.lookAt(you(t)); yield 0.7; yield a.say('Nothing new.'); yield 0.5; a.lookAt(null); yield 0.4;
  },
};
/** The floor is clean. Then somebody comes through with a sandwich. */
const CRUMBS: Scene = {
  title: 'Crumbs', moves: 'dustpan eat_sandwich facepalm', people: 2, marks: [[0, 0.35], [0.1, -1.05]], most: 60, code: "yield joe.act('dustpan')",
  *play(t) {
    const { a, b } = t; yield a.act('dustpan'); yield a.act('stand_proud', { seconds: 2 }); b.act('eat_sandwich'); yield 1; const x = b.goTo(t.at(0.75, 2.1), { near: 0.25 }); yield 1.4; a.lookAt(b); yield 1.6; a.lookAt(t.at(0.1, 1.1)); yield 0.9; yield a.act('facepalm'); a.lookAt(null); yield 0.9; yield a.act('dustpan'); yield x; yield 0.4;
  },
};
/** What one finds at the back of a drawer, and what it makes one think of. */
const DO_NOT_ERASE: Scene = {
  title: 'Do not erase', moves: 'open_drawer examine look_over_shoulder', people: 1, marks: [[0, -0.2]], most: 50, code: "yield joe.act('open_drawer', { on: drawers })",
  *play(t) { const { a } = t; yield a.act('open_drawer', { on: t.with.drawers }); yield 0.3; yield a.face(t.at(-1.6, -0.5)); yield a.act('examine', { seconds: 5 }); yield a.say('"Do not erase."'); yield 1; a.lookAt(you(t)); yield a.face(you(t).position); yield 0.9; yield a.say('And what are you taping over?'); yield 1.2; a.lookAt(null); yield a.act('look_over_shoulder'); yield 0.3; },
};
/** A car chase goes by behind the window. The pan is not clean yet. */
const EARLY_TODAY: Scene = {
  title: 'They are early today', moves: 'wash_up shrug', people: 1, marks: [[0, 0.02]], most: 40, code: "yield joe.act('wash_up', { seconds: 10 })",
  *play(t) { const { a } = t, x = a.act('wash_up', { seconds: 9 }); yield 3.4; (t.g as any).sound.play('siren_pass', { at: t.with.window, gain: 0.5 }); yield x; yield a.face(you(t).position); a.lookAt(you(t)); yield 0.5; yield a.say("They're early today."); yield a.act('shrug'); a.lookAt(null); yield 0.4; },
};
/** They look out through a crack, and out there somebody looks in. */
const STILL_THERE: Scene = {
  title: 'Is he still there?', moves: 'peep shake_head nod', people: 2, marks: [[0, -0.1], [-0.85, 0.4, -75]], most: 60, code: "yield joe.act('peep', { on: door })", ready: shut,
  *play(t) {
    const { a, b } = t, on = t.with.door; b.lookAt(a); yield b.say('Is he still there?'); yield a.act('peep', { on }); a.lookAt(b); yield 0.4; yield a.act('nod'); yield 0.3; yield b.say('What does he want?'); yield 0.3; a.lookAt(null); yield a.act('peep', { on }); a.lookAt(b); yield 0.6; yield a.say("He's waving."); yield 0.8; yield b.act('shake_head'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};

/** Somebody was at the door. He will not come again. */
const HE_SELLS_DOORS: Scene = {
  title: 'Who was that?', moves: 'shake_fist slam_door shrug', people: 2, marks: [[0.2, -0.25, -15], [-0.9, 0.35, -75]], most: 45, code: "yield joe.act('slam_door', { on: door })",
  ready(t) { const { door } = t.with; door.locked = false; door.open(0.1, 0.6); },
  *play(t) {
    const { a, b } = t, { door } = t.with; a.lookAt(t.at(-0.2, 3.5, 1.6)); a.say('And do not come back!'); yield a.act('shake_fist'); a.lookAt(null); yield a.act('slam_door', { on: door }); b.lookAt(a); yield 0.4; yield b.say('Who was that?'); a.lookAt(b); yield 0.7; yield a.say('He sells doors.'); yield 0.9; b.lookAt(door.object); yield 1.4; b.lookAt(a); yield b.act('nod'); yield a.act('shrug'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};

// ---------------------------------------------------------------------------------------------- before the house and behind it
/** The key was never needed. */
const IT_WAS_OPEN: Scene = {
  title: 'I had it a minute ago', moves: 'pat_pockets ring_bell open', people: 1, marks: [[-0.3, -0.6]], most: 60, code: "yield joe.act('pat_pockets')",
  ready: shut,
  *play(t) { const { a } = t, { door, bell } = t.with; yield a.goTo(t.at(0, 0.05), { near: 0.2 }); yield a.act('pat_pockets'); yield a.say('I had it a minute ago.'); yield 0.4; yield a.act('ring_bell', { on: bell }); yield 2; yield a.act('open', { on: door }); yield 0.3; a.lookAt(you(t)); yield 1.1; a.lookAt(null); yield a.goTo(t.at(0, 2.3), { near: 0.35, shuts: true }); yield 0.8; },
};
/** He has raked. Now nobody is looking. */
const NEARLY_DONE: Scene = {
  title: 'Nearly done', moves: 'rake look_over_shoulder lie', people: 2, marks: [[-0.1, 0.2, 10], [-3.4, -1.4, -70]], most: 75, code: "yield joe.act('rake', { seconds: 8 })", ready: clear,
  *play(t) {
    const { a, b } = t; yield a.act('rake', { seconds: 5 }); yield 0.3; yield a.act('look_over_shoulder'); yield a.goTo(t.at(0.45, 0.72), { near: 0.12 }); yield a.face(t.at(0.45, -2)); a.act('lie'); yield 3.6; yield b.goTo(t.at(-0.35, 0.3), { near: 0.15 }); yield b.face(t.at(0.35, 1.5)); b.lookAt(a); b.act('hands_on_hips', { seconds: 4 }); yield 1; yield b.say('Are you raking?'); yield 1; yield a.say('Nearly done.'); yield 1.4;
    b.lookAt(null); yield b.act('look_over_shoulder'); yield b.goTo(t.at(-0.3, 0.72), { near: 0.12 }); yield b.face(t.at(-0.3, -2)); b.act('lie'); yield 7;
  },
};
/** He has never been asleep in his life, in the grass neither. */
const SNORING: Scene = {
  title: 'You were snoring', moves: 'wake_lying asleep_on_ground get_up dust_off', people: 2, marks: [[0.45, 0.72, 0], [-3.4, -1.4, -70]], most: 60, code: "yield joe.act('asleep_on_ground'); yield june.act('wake_lying', { with: joe })", ready: clear,
  *play(t) {
    const { a, b } = t; yield a.act('asleep_on_ground'); yield 4.4; yield b.goTo(t.at(-0.45, 0.2), { near: 0.2 }); yield b.face(a); b.lookAt(a); yield 1; b.lookAt(you(t)); yield 1; b.lookAt(a); yield 0.4; yield b.act('wake_lying', { with: a }); yield 0.3; yield b.say('You were snoring.'); yield 0.7; yield a.say('That was the neighbour.'); yield 1; b.lookAt(you(t)); yield 1.3; b.lookAt(a); yield b.goTo(t.at(-1.1, 0.1), { near: 0.2 }); b.face(a); yield a.act('get_up'); a.act('dust_off'); yield 2;
  },
};
/** Whoever has raked all day may be asked what he would like. */
const FROM_THE_GRILL: Scene = {
  title: 'How would you like yours?', moves: 'flip_burgers', people: 2, marks: [[0.2, 0.15, 180], [0.45, 0.72, 180]], most: 50, code: "yield joe.act('flip_burgers', { on: burgers })",
  ready(t) { const grill = thing(t, 'grill', 'grill', t.at(0.2, -0.72), 0); t.keep.food = t.prop('grill_food', { on: grill, at: [0, 0.638, 0.09] }); t.keep.food.userData.ofLine = true; },
  *play(t) {
    const { a, b } = t; b.act('lie'); yield 1; yield a.act('flip_burgers', { on: t.keep.food }); yield 0.4; a.lookAt(b); yield 0.6; yield a.say('How would you like yours?'); yield 1.3; yield b.say('Real, please.'); yield 1.2; a.lookAt(t.keep.food); yield 1; a.lookAt(you(t)); yield 1.2; yield a.act('shrug'); a.lookAt(null); yield 0.4;
  },
};
/** A grown-up man behind a small red towel. */
const NOT_ME: Scene = {
  title: "That's not me", moves: 'stand_frozen look_around hands_on_hips rub_chin', people: 2, cast: ['man_denim_jacket', null], marks: [[-4.4, -0.5, 0], [2.7, -0.3, 90]], most: 60, code: "yield joe.act('stand_frozen', { seconds: 20 })",
  *play(t) {
    const { a, b } = t; a.gait('rushed'); yield a.goTo(t.at(-3.12, 0.72), { near: 0.1 }); a.gait(null); yield a.face(t.at(-1.2, -0.9)); a.act('stand_frozen', { seconds: 40 }); yield 0.9; yield b.goTo(t.at(0, -0.4), { near: 0.25 }); yield b.act('look_around', { seconds: 3.4 }); yield b.goTo(t.at(-1.6, 0.15), { near: 0.15 }); b.lookAt(a); yield b.face(a.position); b.act('hands_on_hips', { seconds: 4 }); yield 1.2; yield b.say('I can see you.'); yield 1.5; yield a.say("That's not me."); yield 1.2;
    yield b.act('rub_chin', { seconds: 2.6 }); b.lookAt(you(t)); yield 1; b.lookAt(null); yield b.goTo(t.mark(1).at, { near: 0.4 }); yield 0.7; yield* goes(a, 'tiptoe', t.mark(0).at); yield 0.4;
  },
};
/** A fence of the studio is as long as the picture. */
const IT_STOPS: Scene = {
  title: 'It stops over there', moves: 'climb_fence dust_off', people: 2, marks: [[0, -2.6, 0], [-1.7, -0.9, 20]], most: 50, code: "yield joe.act('climb_fence', { on: fence })",
  *play(t) {
    const { a, b } = t; yield a.goTo(t.at(0, -1.7), { run: true, near: 0.3 }); const x = a.act('climb_fence', { on: t.with.fence }), w = (function* () { yield 1.2; b.gait('hands_behind'); yield b.goTo(t.at(-5.9, 0.5), { near: 0.4 }); yield b.goTo(t.at(-5.9, 1.9), { near: 0.4 }); yield b.goTo(t.at(-0.55, 1.5), { near: 0.15 }); b.gait(null); b.lookAt(a); yield b.face(a.position); t.keep.there = true; })(); t.keep.there = false; t.g.run(() => w); yield x; yield a.goTo(t.at(0.4, 1.5), { near: 0.2 }); yield a.face(t.at(-0.6, -2)); yield a.act('dust_off'); yield a.act('stand_proud', { seconds: 1.6 }); yield () => t.keep.there; a.lookAt(b); yield 0.6;
    yield b.say('It stops over there.'); a.lookAt(t.at(-5.3, 0.9, 1)); yield 1.8; a.lookAt(b); yield 0.3; yield a.say('It says "climbs" in the script.'); yield 0.8; yield b.act('nod'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** Somebody wants to insure this house. */
const FOUR_WALLS: Scene = {
  title: 'Nothing but bills', moves: 'open pocket_it close', people: 1, marks: [[1.6, 0.9, 150]], most: 50, code: "yield joe.act('open', { on: letterBox })",
  ready(t) { t.with.box.amount = 0; },
  *play(t) { const { a } = t, on = t.with.box; yield a.act('open', { on }); yield 0.3; const reads = a.act('pocket_it'); yield 1.6; yield a.say('They want to insure all four walls.'); a.lookAt(t.at(-12, 5, 1.5)); yield reads; yield 1.2; a.lookAt(you(t)); yield 0.9; a.lookAt(null); yield a.act('close', { on }); yield 0.4; },
};
/** It nearly kills him. Then somebody comes and fetches it. */
const EMPTY: Scene = {
  title: 'Mind your back', moves: 'lift_heavy aching_back lift_box', people: 2, marks: [[0.1, -0.85, 0], [-3.7, 0.5, -90]], most: 60, code: "yield joe.act('lift_heavy', { on: box })",
  ready(t) { thing(t, 'carton', 'cardboard_box', t.at(0.1, -0.15), 0); },
  *play(t) {
    const { a, b } = t, on = t.keep.carton; yield a.act('lift_heavy', { on }); yield 0.2; yield* goes(a, 'aching', t.at(0.3, -0.3), 0.2); yield a.face(t.at(-1.6, -1)); const hurts = a.act('aching_back', { seconds: 5 }); yield 0.6; yield b.act('lift_box', { on }); a.lookAt(b); yield 0.4; b.lookAt(a); yield b.say('They are empty.'); yield 0.6; b.lookAt(null); const x = b.goTo(t.mark(1).at, { near: 0.4 }); yield hurts; yield 0.8; a.lookAt(you(t)); yield 1.4; a.lookAt(null); yield x;
  },
};
/** The director is satisfied. */
const PERFECT: Scene = {
  title: 'Perfect', moves: 'nod_off sigh', people: 2, marks: [[0.6, -0.2, 0], [1.1, 0.7, 163]], most: 60, code: "yield joe.act('nod_off', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; yield a.sit(t.with.seat); yield 0.5; b.lookAt(t.with.monitor); const x = a.act('nod_off', { seconds: 11 }); yield 7; b.lookAt(a); yield x; yield 0.2; yield a.say('Perfect! Once more, please.'); yield 1.3; yield b.say('We have not started yet.'); yield 1.4; yield a.act('nod'); yield 0.6; b.lookAt(null); yield b.act('sigh'); yield 0.4;
  },
};
/** They climb in on both sides, lean on the table, and nobody has brought anything. */
const WHO_BRINGS_THE_FOOD: Scene = {
  title: 'Who has the basket?', moves: 'sit_bench no_idea', people: 2, marks: [[0.3, 0.1], [-1.4, 4, 180]], most: 60, code: "yield joe.act('sit_bench', { on: bench })",
  *play(t) {
    const { a, b } = t, x = a.act('sit_bench', { on: t.with.seat }); yield 0.7; yield b.act('sit_bench', { on: t.with.seat2 }); yield x; a.lookAt(b); b.lookAt(a); yield 1.3; yield a.say('So.'); yield 1; yield b.say('So where is the basket?'); yield 0.9; yield a.act('no_idea'); yield 1.2; b.stop(); yield 0.5; a.stop(); yield 5; a.lookAt(null); b.lookAt(null);
  },
};

export const HOUSE: Record<string, readonly Scene[]> = {
  sofa: [LISTENING, HOME], armchair: [I_CANT_SEE], picture_wall: [BETTER_BEFORE], living_window: [A_WALL_HERE, SHE_HEARS], porch_seat: [NOTHING_IN_IT],
  kitchen_table: [CAREFUL, JUST_WHAT_I_WANTED, A_WISH], kitchen_block: [DID_IT_SUFFER], stove: [FOR_THE_CREW], fridge: [NOTHING_NEW], kitchen_floor: [CRUMBS], kitchen_drawers: [DO_NOT_ERASE], sink: [EARLY_TODAY], back_door: [STILL_THERE, HE_SELLS_DOORS],
  front_door: [IT_WAS_OPEN], garden_table: [WHO_BRINGS_THE_FOOD], lawn: [NEARLY_DONE, FROM_THE_GRILL, SNORING], clothes_line: [NOT_ME], front_fence: [IT_STOPS], letter_box: [FOUR_WALLS], driveway: [EMPTY], house_monitor: [PERFECT],
};
