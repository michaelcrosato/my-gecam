import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * People who act, people who make music, and somebody with a bicycle. The actors are good at it, that is the trouble: they despair at once, all of them, whenever somebody looks, and never know what comes next.
 */
const you = (t: Take): any => t.g.player;
/** The voice of the lot, which nobody has ever seen. */
const voice = (t: Take, text: string): any => t.g.sound.speak(text, { voice: 'man_gravel', radio: 'megaphone', at: t.at(-7, -7, 3), name: 'Megaphone' } as any);
/** A thing that this spot keeps from take to take, and where it stands when one begins. */
const thing = (t: Take, name: string, id: string, at: THREE.Vector3, facing: number): THREE.Object3D => { const o = (t.keep[name] ??= t.prop(id, { at: at.toArray(), facing })) as THREE.Object3D; t.g.world.remove(o); o.position.copy(at); o.rotation.set(0, ((180 - facing) * Math.PI) / 180, 0); return t.g.world.add(o, { solid: 'box', moves: true } as any); };
/** Metres somebody has got ahead of the middle of the spot. */
const ahead = (t: Take, p: Person): number => { const h = (t.spot.facing * Math.PI) / 180; return (p.position.x - t.spot.at.x) * Math.sin(h) - (p.position.z - t.spot.at.z) * Math.cos(h); };

// ---------------------------------------------------------------------------------------------- acted
/** An interrogation as in every film, until the suspect has to say something himself. */
const LAWYER: Scene = {
  title: 'He wants a lawyer', moves: 'interrogate facepalm sit_question', people: 2, cast: ['man_black_suit', 'man_denim_jacket'], marks: [[-2.3, 0.5, 60], [0.9, 0.1, 0]], most: 60, code: "yield joe.sit(chair); yield june.act('interrogate', { with: joe, seconds: 12 })",
  *play(t) {
    const { a, b } = t; yield b.sit(t.with.seat); yield 0.3; const asks = a.act('interrogate', { with: b, seconds: 9 } as any); yield 3.6; a.say('Where were you on Thursday night?'); yield 3.4; a.say('Answer me!'); yield asks; b.lookAt(a); yield 0.9; yield b.say('Line?'); a.lookAt(b); yield 0.8;
    yield a.say('"I want a lawyer."'); yield 0.4; b.act('sit_question', { seconds: 4 } as any); yield b.say('I want a lawyer!'); yield 0.5; a.act('facepalm'); yield 1.6; b.lookAt(you(t)); yield b.say('Too much?'); yield 0.8; b.lookAt(null); a.lookAt(null);
  },
};
/** Terrible news, for the ninth time today. He is the one who will never get used to it. */
const AGAIN: Scene = {
  title: 'She can do it at once', moves: 'bad_news wipe_tears', people: 2, cast: ['woman_navy_suit', 'man_beige_sweater'], marks: [[1.85, -0.4, -109], [3.6, -1.0, 71]], most: 50, code: "yield june.act('bad_news', { with: joe, on: sofa })",
  *play(t) {
    const { a, b } = t; b.lookAt(a); b.say('I am so sorry. It was very quick.'); yield 1.1; yield a.act('bad_news', { with: b, on: t.with.seat } as any); yield 1.4; a.act('sit'); yield 0.7; a.lookAt(b); yield 0.4; yield a.say('Was that all right?'); b.act('wipe_tears'); yield 2.4; yield b.say('It was ... yes. Yes.'); a.lookAt(you(t)); yield 0.6; yield a.say('Again?'); yield 0.5; a.lookAt(null);
  },
};
/** They are looking for somebody who can despair. Everybody practises; then a door goes. */
const DESPAIR: Scene = {
  title: 'Wanted: despair', moves: 'sit_crushed sulk sit_slump sit_turned_away', people: 4, marks: [[0.05, -0.3], [0.95, -0.3], [-0.85, -0.3], [-1.65, -0.3]], most: 60, code: "yield joe.sit(chair); joe.act('sit_crushed')",
  *play(t) {
    const w = t.with, all = [t.a, t.b, t.c, t.d], seats = [w.seat, w.seat3, w.seat2, w.seat4], how = ['sit_crushed', 'sulk', 'sit_slump', 'sit_turned_away']; const down = all.map((p, i) => p.sit(seats[i])); for (const x of down) yield x; yield 0.4;
    for (const [i, p] of all.entries()) { p.act(how[i]!); yield 0.7; } yield 4; yield voice(t, 'Next!'); yield 0.25; for (const p of all) { p.act('sit'); p.lookAt(w.called ?? you(t)); yield 0.09; } yield 2.6; for (const p of all) p.lookAt(null); yield 0.5; for (const i of [2, 0, 3, 1]) { all[i]!.act(how[i]!); yield 0.8; } yield 1.2; t.b.lookAt(you(t)); yield 1.6; t.b.lookAt(null); yield 1.4;
  },
};

// ---------------------------------------------------------------------------------------------- played
/** A man with a box, a piano, and nobody at home. Or so he thinks. */
const MOVER: Scene = {
  title: 'The mover', moves: 'play_piano set_down_box lift_box scratch_head', people: 2, cast: ['man_checked_shirt', 'woman_long_cardigan'], marks: [[-0.25, -3.9, 0], [-4, 3, 180]], most: 75, code: "yield joe.sit(stool); yield joe.act('play_piano', { seconds: 10 })",
  ready(t) { t.a.hold(thing(t, 'box', 'cardboard_box', t.at(-0.25, -3.5), t.spot.facing)); },
  *play(t) {
    const { a, b } = t, box = t.keep.box, { piano } = t.with; let w = a.goTo(t.at(-0.35, 0.05)); yield () => ahead(t, a) > -1.6; a.lookAt(piano); yield w; yield 0.6; a.lookAt(you(t)); yield 0.7; a.lookAt(null); yield a.goTo(t.at(-1.05, 0.1)); yield 0.3; yield a.act('set_down_box'); yield 0.3; yield a.sit(t.with.seat); const plays = a.act('play_piano', { seconds: 12 } as any); yield 7;
    w = b.goTo(t.at(-2.3, 0.35)); yield w; b.face(a); b.act('listen_eager'); yield plays; yield 1; a.lookAt(b); yield 0.6; yield a.goTo(t.at(-1.05, 0.1)); yield a.act('lift_box', { on: box } as any); a.lookAt(b); yield 0.5; yield b.say('Lovely. The piano goes too.'); a.lookAt(piano); yield 1.5; a.lookAt(b); yield 0.6; b.lookAt(null); w = b.goTo(t.at(-3.6, 0.4)); yield 0.9; a.lookAt(piano); yield a.act('set_down_box'); yield a.act('scratch_head'); a.lookAt(null); yield w;
  },
};
/** Something sad, she says. He can play sad, or fast. */
const SAD: Scene = {
  title: 'Something sad', moves: 'play_piano play_piano_fast listen_eager wipe_tears', people: 2, marks: [[-0.7, -0.6, 0], [-2.4, 0.2, 60]], most: 70, code: "yield joe.sit(stool); yield joe.act('play_piano', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; yield a.sit(t.with.seat); yield 0.7; a.act('play_piano_lively', { seconds: 30 } as any); yield 3; yield b.goTo(t.at(-1.05, 0.2)); b.face(a); b.act('listen_eager'); yield 3; b.lookAt(a); yield b.say('Do you know something sad?'); a.lookAt(b); yield 0.5; a.lookAt(null); a.act('play_piano', { seconds: 14 } as any); yield 6.5; b.act('wipe_tears'); yield 4.6; yield b.say('Not that sad.'); a.act('play_piano_fast', { seconds: 9 } as any); yield 1; b.act('laugh'); yield 6; b.lookAt(null);
  },
};

/** The house is empty, the radio is on. She comes home earlier than he thinks. */
const NOBODY: Scene = {
  title: 'When nobody looks', moves: 'air_guitar arms_folded', people: 2, marks: [[0.2, 0.1, 20], [-2, -5.9, 0]], most: 60, code: "yield joe.act('air_guitar', { seconds: 10.5 })",
  *play(t) {
    const { a, b } = t, at = t.at(-1.5, -0.35); a.act('air_guitar', { seconds: 20.5 } as any); yield 3.6; const w = b.goTo(at); yield w; yield b.face(a); b.lookAt(a); b.act('arms_folded'); yield 3.6; a.lookAt(b); yield 0.5; a.stop(); yield 0.8; yield a.act('scratch_head'); yield 0.7; b.stop(); yield 0.7;
    b.act('air_guitar', { seconds: 10.5 } as any); yield 2; yield a.act('air_guitar', { seconds: 10.5 } as any); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** There is a tree in the road, and it has no wish to be anywhere else. */
const TREE: Scene = {
  title: 'A tree in the road', moves: 'drum_on_wheel road_rage', people: 2, marks: [[0.7, 2.0], [-1.7, 0.1, -60]], most: 70, code: "joe.ride(car, 'driver', { climbs: false }); yield joe.act('road_rage')",
  ready(t) { t.a.ride(t.with.car); t.b.hold((t.keep['tree'] ??= t.prop('plant_potted', { at: [t.spot.at.x, t.spot.at.z] })), 'right'); },
  *play(t) {
    const { a, b } = t, { car } = t.with, L = (x: number, z: number): THREE.Vector3 => car.object.localToWorld(new THREE.Vector3(x, 0, z)).setY(t.spot.at.y); yield a.ride(car); b.gait('carry'); yield b.goTo(L(0.1, -2.35), { near: 0.25 }); yield 0.45; b.gait(null); yield b.face(L(6, -2.35)); a.act('drum_on_wheel', { seconds: 9 } as any); yield 8.6; a.lookAt(b); yield 0.9;
    const mad = a.act('road_rage'); yield 2.1; b.lookAt(a); yield 2.4; b.say('I am a tree.'); yield mad; yield 0.5; b.gait('carry'); const w = b.goTo(L(2.6, -2.2), { near: 0.3 }); yield 1; a.lookAt(null); a.act('drum_on_wheel', { seconds: 9 } as any); yield w; yield 0.45; b.gait(null); b.lookAt(null); yield 6;
  },
};

// ---------------------------------------------------------------------------------------------- the bicycle
/** Down the avenue and back: the second time one is supposed to look. */
const NO_HANDS: Scene = {
  title: 'Look, no hands', moves: 'ride_no_hands ride_bike', people: 1, marks: [[2.3, -1.7, 40]], most: 70, code: "yield joe.ride(bike); joe.goTo([20, -5]); yield 3; joe.act('ride_no_hands', { seconds: 4 })",
  ready(t) { thing(t, 'bike', 'bicycle_city', t.at(1.1, -0.9), t.spot.facing); },
  *play(t) {
    const { a } = t, bike = t.keep.bike; yield a.ride(bike); yield a.goTo(t.at(0.3, 14), { near: 2 }); const back = a.goTo(t.at(0.2, -5.4)); yield () => ahead(t, a) < 8.5 || back.done; a.act('ride_no_hands', { seconds: 3.4 } as any); yield 0.8; a.lookAt(you(t)); yield 2; a.lookAt(null); yield back; yield a.ride(null as any); a.gait('proud'); yield a.goTo(t.at(-1.2, -1.2)); yield 0.45; a.gait(null); yield a.face(you(t).position); a.lookAt(you(t)); yield 0.7; yield a.act('nod'); a.lookAt(null);
  },
};
/** She waits for the bus. He comes by bicycle, reads the timetable, and sits down to wait as well. One of them has thought about it. */
const LINE_NINE: Scene = {
  title: 'Line 9, eventually', moves: 'ride_bike wait_for_bus look_at_watch', people: 2, marks: [[-1.5, 0.55, 10], [-9.6, 1.0, -60]], most: 80, code: 'yield june.ride(bike); yield june.goTo([14, -4])',
  ready(t) { thing(t, 'bike', 'bicycle_city', t.at(-8.6, 2.3), t.turn(-90)); },
  *play(t) {
    const { a, b } = t, bike = t.keep.bike, sign = t.with.sign; const on = b.ride(bike); a.act('wait_for_bus'); yield on; yield b.goTo(t.at(-0.4, 2.2)); a.lookAt(b); b.lookAt(sign ?? a); yield 1.6; b.lookAt(null); yield b.ride(null as any); a.lookAt(null); const sits = b.sit(t.with.seat); yield 1.2; a.lookAt(b); yield sits; yield 0.8; a.act('look_at_watch'); yield 2.4; a.lookAt(bike); yield 1; a.lookAt(b); yield 0.9; a.lookAt(null);
    yield a.ride(bike); const off = a.goTo(t.at(12, 3.6)); yield 1.6; b.lookAt(a); yield 1.4; b.act('stand_up'); yield 1.2; yield b.say('Hey!'); yield b.goTo(t.at(-1.2, 0.6)); b.lookAt(null); yield b.act('look_at_watch'); yield off; yield a.ride(null as any);
  },
};

export const ACTING: Record<string, readonly Scene[]> = { arm_table: [LAWYER], directors_chairs: [AGAIN], casting_chairs: [DESPAIR], piano: [MOVER], bar_piano: [SAD], living_rug: [NOBODY], backing_out: [TREE], avenue: [NO_HANDS], bus_stop: [LINE_NINE] };
