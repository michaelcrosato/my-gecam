import type { Person } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Downstairs in the house that has no fourth wall, and in its garden. The same family lives in all of its rooms, whoever plays them: he falls asleep wherever something soft is and has never been asleep in his life, she knows it and lets him have it, and in the
 * kitchen nobody can leave anything alone. What looks like a home is a set: the fridge is empty because nobody has filled it.
 */
const you = (t: Take): any => t.g.player;
/** Goes there in a way of his own, and is like everybody else again when he has come to rest. */
const goes = function* (p: Person, way: string, to: any, near = 0.3): Generator<any, void, any> { p.gait(way as any); yield p.goTo(to, { near }); yield 0.3; p.gait(null); };

// ---------------------------------------------------------------------------------------------- the living room
/** He has not slept. He was listening. */
const LISTENING: Scene = {
  title: 'I was listening', moves: 'nod_off watch_tv asleep_in_chair', people: 1, cast: ['grandfather'], marks: [[0.2, 0.2]], most: 60, code: "yield joe.act('nod_off', { seconds: 12 })",
  *play(t) {
    const { a } = t; yield a.sit(t.with.seat); yield 0.4; yield a.act('watch_tv', { seconds: 4.5 }); yield 0.3; yield a.act('nod_off', { seconds: 11 }); a.lookAt(you(t)); yield 0.9; yield a.say('I was listening.'); yield 1.1; a.lookAt(null); yield 0.8; a.act('asleep_in_chair'); yield 8;
  },
};
/** As long as it is on, he snores. */
const WATCHING: Scene = {
  title: "I'm watching that", moves: 'asleep_in_chair tiptoe freeze hush', people: 2, cast: ['man_beige_sweater', 'woman_cardigan'], marks: [[0.5, 0.3, 180], [-1.5, 2.4, -120]], most: 60, code: "joe.act('asleep_in_chair')",
  *play(t) {
    const { a, b } = t, seat = t.with.seat; yield a.sit(seat); yield 0.5; a.act('asleep_in_chair'); yield 4.5; const set = t.at(-0.25, 1.35); yield* goes(b, 'tiptoe', set); yield b.face(seat); b.lookAt(a); yield 0.5; yield b.act('hush'); yield 0.5;
    b.lookAt(t.with.tv); yield b.face(t.with.tv); b.act('freeze', { seconds: 3.4 }); yield 0.35; yield a.say("I'm watching that."); yield 2.6; b.lookAt(you(t)); yield b.act('shrug'); b.lookAt(null); yield* goes(b, 'tiptoe', t.mark(1).at); yield 1;
  },
};
/** Higher. Lower. It was better before. */
const BETTER_BEFORE: Scene = {
  title: 'It was better before', moves: 'hang_picture rub_chin throw_up_hands', people: 2, marks: [[0, -0.05], [1.05, -0.75, 40]], most: 60, code: "yield joe.act('hang_picture')",
  *play(t) {
    const { a, b } = t; b.lookAt(t.with.nail); yield a.act('hang_picture'); a.lookAt(b); yield 0.4; b.act('rub_chin', { seconds: 3 }); yield 1.6; yield b.say('Higher.'); a.lookAt(null); yield 0.3; yield a.act('hang_picture'); a.lookAt(b); yield 0.7; yield b.say('Lower.'); a.lookAt(null); yield 0.5; yield a.act('hang_picture'); a.lookAt(b); yield 0.6;
    b.act('rub_chin', { seconds: 3.4 }); yield 2.6; yield b.say('It was better before.'); yield 0.5; yield a.act('throw_up_hands'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** He lets the day in, and there stands somebody with a camera. */
const SOMEBODY_THERE: Scene = {
  title: 'Somebody is out there', moves: 'open_curtains startle draw_curtains', people: 1, marks: [[0, -0.3]], most: 45, code: "yield joe.act('open_curtains', { on: curtains })",
  ready(t) { t.with.curtains.amount = 0; },
  *play(t) {
    const { a } = t, on = t.with.curtains; yield a.act('open_curtains', { on }); yield 0.8; a.lookAt(you(t)); yield a.face(you(t).position); yield a.act('startle'); yield 0.7; a.lookAt(null); yield a.act('draw_curtains', { on }); yield 0.6; a.lookAt(you(t)); yield a.say('We gave already.'); a.lookAt(null); yield 0.6;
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
  title: "Careful, it's hot", moves: 'burnt_tongue laugh_at', people: 2, marks: [[0.55, 0, 70], [-0.55, 0, -70]], code: "yield joe.act('burnt_tongue')",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield 0.4; yield b.say("Careful, it's hot."); yield 0.3; const x = a.act('burnt_tongue'); yield 2.6; b.act('laugh_at'); yield x; yield 0.5; yield b.say('I told you.'); yield 0.4; const y = b.act('burnt_tongue'); yield 2.4; a.act('laugh_at'); yield y; yield 0.7; a.lookAt(null); b.lookAt(null);
  },
};
/** She is not crying. By the end both are. */
const ONLY_THE_ONION: Scene = {
  title: 'Only the onion', moves: 'chop_onion hand_on_shoulder wipe_tears', people: 2, marks: [[0, 0.02], [1.9, -0.75, 60]], most: 60, code: "yield joe.act('chop_onion')",
  *play(t) {
    const { a, b } = t, x = a.act('chop_onion'); yield 5; b.lookAt(a); yield b.goTo(t.at(0.75, -0.35), { near: 0.2 }); yield b.face(a.position); yield b.say('What happened?'); yield x; a.lookAt(b); yield 0.4; yield b.act('hand_on_shoulder', { with: a }); yield 0.3; yield a.say('The onion.'); yield 0.8; b.lookAt(t.with.counter); yield 1; b.act('wipe_tears'); yield 1.2; yield a.act('wipe_tears'); yield 0.8; a.lookAt(null); b.lookAt(null);
  },
};
/** The most beautiful one yet. Thirty-nine to go. */
const FOR_THE_CREW: Scene = {
  title: 'Breakfast for the crew', moves: 'flip_pancake applaud sigh', people: 2, marks: [[0, 0.05], [1.5, -0.9, 50]], most: 45, code: "yield joe.act('flip_pancake')",
  *play(t) { const { a, b } = t; b.lookAt(a); yield a.act('flip_pancake'); a.lookAt(b); b.act('applaud', { seconds: 2.6 }); yield 1; yield a.act('nod'); yield 1.4; yield b.say('Thirty-nine to go.'); yield 0.9; a.lookAt(null); yield a.act('sigh'); yield 0.3; const x = a.act('flip_pancake'); b.lookAt(null); yield x; },
};
/** Perhaps something has grown in it meanwhile. */
const ELEVEN_AT_NIGHT: Scene = {
  title: 'Eleven at night', moves: 'look_in_fridge rub_chin take_from_fridge', people: 1, marks: [[0.1, -0.35]], most: 60, code: "yield joe.act('look_in_fridge', { on: fridge })",
  *play(t) {
    const { a } = t, on = t.with.fridge; yield a.act('look_in_fridge', { on }); yield 0.3; yield a.goTo(t.at(-0.2, -1.35), { near: 0.25 }); yield 0.5; yield a.act('rub_chin', { seconds: 2.4 }); yield a.act('look_in_fridge', { on }); yield 0.4; a.lookAt(you(t)); yield 0.7; yield a.say('It was empty an hour ago, too.'); a.lookAt(null); yield 0.6;
  },
};
/** The floor is clean. Then somebody comes through with a sandwich. */
const CRUMBS: Scene = {
  title: 'Crumbs', moves: 'dustpan eat_sandwich facepalm', people: 2, marks: [[0, 0.35], [0.1, -1.05]], most: 60, code: "yield joe.act('dustpan')",
  *play(t) {
    const { a, b } = t; yield a.act('dustpan'); yield a.act('stand_proud', { seconds: 2 }); b.act('eat_sandwich'); yield 1; const x = b.goTo(t.with.to, { near: 0.4 }); yield 1.4; a.lookAt(b); yield 1.6; a.lookAt(t.at(0.1, 1.1)); yield 0.9; yield a.act('facepalm'); a.lookAt(null); yield 0.4; yield a.act('dustpan'); yield x; yield 0.4;
  },
};
/** What one finds at the back of a drawer. */
const DO_NOT_ERASE: Scene = {
  title: 'Do not erase', moves: 'open_drawer examine look_around_wary', people: 1, marks: [[0, -0.2]], most: 50, code: "yield joe.act('open_drawer', { on: drawers })",
  *play(t) { const { a } = t; yield a.act('open_drawer', { on: t.with.drawers }); yield 0.4; yield a.act('examine', { seconds: 5 }); yield a.say('"Do not erase."'); yield 0.7; yield a.act('look_around_wary'); a.lookAt(you(t)); yield 1; yield a.act('hush'); a.lookAt(null); yield 0.5; },
};
/** A car chase goes by behind the window. The pan is not clean yet. */
const EVERY_DAY: Scene = {
  title: 'Every day at four', moves: 'wash_up shrug', people: 1, marks: [[0, 0.02]], most: 40, code: "yield joe.act('wash_up', { seconds: 10 })",
  *play(t) { const { a } = t, x = a.act('wash_up', { seconds: 9 }); yield 3.4; (t.g as any).sound.play('siren_pass', { at: t.with.window, gain: 0.5 }); yield x; yield a.face(you(t).position); a.lookAt(you(t)); yield 0.5; yield a.say('Every day at four.'); yield a.act('shrug'); a.lookAt(null); yield 0.4; },
};
/** He looks out through a crack, and out there somebody looks in. */
const STILL_THERE: Scene = {
  title: 'Is he still there?', moves: 'peep shake_head nod', people: 2, marks: [[0, -0.1], [0.95, -0.75, 35]], most: 60, code: "yield joe.act('peep', { on: door })",
  *play(t) {
    const { a, b } = t, on = t.with.door; b.lookAt(a); yield b.say('Is he still there?'); yield a.act('peep', { on }); a.lookAt(b); yield 0.4; yield a.act('nod'); yield 0.3; yield b.say('What does he want?'); yield 0.3; a.lookAt(null); yield a.act('peep', { on }); a.lookAt(b); yield 0.6; yield a.say("He's waving."); yield 0.8; yield b.act('shake_head'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};

// ---------------------------------------------------------------------------------------------- before the house and behind it
/** The key was never needed. */
const IT_WAS_OPEN: Scene = {
  title: 'I had it a minute ago', moves: 'pat_pockets ring_bell shrug', people: 1, marks: [[-0.3, -0.6]], most: 60, code: "yield joe.act('pat_pockets')",
  *play(t) { const { a } = t; yield a.goTo(t.at(0, 0.05), { near: 0.2 }); yield a.act('pat_pockets'); yield a.say('I had it a minute ago.'); yield 0.4; yield a.act('ring_bell', { on: t.with.bell }); yield 1.8; a.lookAt(you(t)); yield a.act('shrug'); a.lookAt(null); yield 0.5; yield a.goTo(t.at(0, 2.3), { near: 0.35, shuts: true }); yield 0.8; },
};
/** They climb in on both sides, lean on the table, and nobody has brought anything. */
const WHO_BRINGS_THE_FOOD: Scene = {
  title: 'Who has the basket?', moves: 'sit_bench no_idea', people: 2, marks: [[0.3, 0.1], [-1.4, 4, 180]], most: 60, code: "yield joe.act('sit_bench', { on: bench })",
  *play(t) {
    const { a, b } = t, x = a.act('sit_bench', { on: t.with.seat }); yield 0.7; yield b.act('sit_bench', { on: t.with.seat2 }); yield x; a.lookAt(b); b.lookAt(a); yield 1.3; yield a.say('So.'); yield 1; yield b.say('So where is the basket?'); yield 0.9; yield a.act('no_idea'); yield 1.2; b.stop(); yield 0.5; a.stop(); yield 5; a.lookAt(null); b.lookAt(null);
  },
};

export const HOUSE: Record<string, readonly Scene[]> = {
  sofa: [LISTENING], armchair: [WATCHING], picture_wall: [BETTER_BEFORE], living_window: [SOMEBODY_THERE], porch_seat: [NOTHING_IN_IT],
  kitchen_table: [CAREFUL], kitchen_block: [ONLY_THE_ONION], stove: [FOR_THE_CREW], fridge: [ELEVEN_AT_NIGHT], kitchen_floor: [CRUMBS], kitchen_drawers: [DO_NOT_ERASE], sink: [EVERY_DAY], back_door: [STILL_THERE],
  front_door: [IT_WAS_OPEN], garden_table: [WHO_BRINGS_THE_FOOD],
};
