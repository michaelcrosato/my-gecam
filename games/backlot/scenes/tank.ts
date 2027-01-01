import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';
import type { Weather } from '../tank.ts';

/**
 * The tank, where the sea comes out of a desk. They have been shooting the same shipwreck since August. The boat has not gone down once, the electrician is sick every day, and the voice with the megaphone, who has never yet been satisfied, would like a little more ocean.
 */
const you = (t: Take): any => t.g.player, sky = (t: Take): Weather => t.with.weather;
/** The man with the megaphone, whom nobody has ever seen, stands behind the crane; and what the painter hears comes out of a small radio at his feet. Out here and with places in numbers, or whoever makes the list of words would have to go through every scene there is to know what is said. */
const CRANE: any = { voice: 'man_gravel', radio: 'megaphone', at: new THREE.Vector3(58.6, 3.4, -42.2), name: 'Megaphone' }, SET: any = { voice: 'man_gravel', radio: 'police', at: new THREE.Vector3(40.05, 1.2, -56.0), name: 'Radio' };
/** Hand on the lever, and with it to where it says CALM, ROUGH or STORM. */
const pulls = function* (t: Take, p: Person, to: number): Generator<any, void, any> { const { knob } = t.with, at = new THREE.Vector3(), goes = function* (s: number): Generator<any, void, any> { for (let i = 0; i < s * 60; i++) { p.reach(knob.getWorldPosition(at)); yield; } }; p.lookAt(knob); yield* goes(0.55); sky(t).sea = to; (t.g as any).sound.play('gear_shift', { at: knob, gain: 1.4, rate: 0.7 }); yield* goes(0.6); p.reach(null); yield 0.35; p.lookAt(null); };
/** The weather as it was before, whatever becomes of the scene. */
const spares = (t: Take): (() => void) => { const w = sky(t), { sea, wind, rain } = w; return () => { w.sea = sea; w.wind = wind; w.rain = rain; }; };
/** What only one scene needs is gone before the next. */
const clear = (t: Take): void => { for (const o of t.things.filter((x) => x.userData.ofLine)) { t.g.world.remove(o); t.things.splice(t.things.indexOf(o), 1); } };

/** She wants more. There is a little more. Then there is no more. */
const MORE: Scene = {
  title: 'More storm', moves: 'megaphone shrug nod', people: 2, cast: ['man_feed_cap', 'woman_leather_jacket'], marks: [[0.2, 0.05, 0], [2.3, 0.3, -76]], most: 70, code: 'sea.waves = 1.3',
  ready(t) { clear(t); },
  *play(t) {
    const { a, b } = t, w = sky(t), back = spares(t), hers = (s: number): void => { b.act('megaphone', { seconds: s }); }; b.lookAt(w.boat.object); try {
      hers(2.6); yield 0.8; yield b.say('Storm, please!', { loud: true }); yield* pulls(t, a, 1); w.wind = true; yield 2.2; hers(2.2); yield 0.7; yield b.say('More!', { loud: true }); yield* pulls(t, a, 2); w.rain = true; yield 4.6; w.thunder(0.8); yield 2.2;
      hers(2.2); yield 0.7; yield b.say('More!', { loud: true }); a.lookAt(b); yield 1; yield a.act('shrug'); yield a.say('The hurricane is on Thursday.'); b.lookAt(a); yield 1.6; yield b.say('Oh.'); yield 0.4; yield b.act('nod'); b.lookAt(null); a.lookAt(null); yield 0.5; w.wind = w.rain = false; yield* pulls(t, a, 0); a.lookAt(you(t)); yield 1.2; a.lookAt(null);
    } finally { back(); }
  },
};
/** From the cross it is the sea. One step beside it, it is laundry. */
const BED_SHEET: Scene = {
  title: 'One step to the left', moves: 'frame_shot shake_head nod', people: 2, cast: ['man_beige_sweater', 'woman_short_blond'], marks: [[0, 0, 0], [1.05, 0.1, 25]], most: 60, code: "joe.act('frame_shot')",
  *play(t) {
    const { a, b } = t, far = t.at(0, 16, 1.7); a.lookAt(far); yield a.act('frame_shot'); yield a.say('The open sea.'); b.lookAt(far); yield 1.2; yield b.act('shake_head'); yield b.say("It's a bed sheet."); a.lookAt(b); yield 0.7; yield a.say('Stand here.'); b.lookAt(null); const x = a.goTo(t.at(-0.35, -0.85), { near: 0.12 }); yield 0.9; yield b.goTo(t.at(0, 0), { near: 0.1 }); yield x; yield b.face(t.turn(0)); a.lookAt(b); yield a.say('One eye.'); b.lookAt(far); yield b.act('frame_shot'); yield 0.5;
    yield b.say('Oh.'); yield 1.5; yield b.say("There's a ship."); a.lookAt(far); yield 1; yield a.say("There's always a ship."); yield a.act('nod'); yield 1.6; a.lookAt(null); b.lookAt(null);
  },
};
/** From the wheel one looks out over the boneyard of the studio, and he has never claimed to be a sailor. */
const ICEBERG: Scene = {
  title: 'What do you see, Captain?', moves: 'sigh', people: 1, cast: ['grandfather'], marks: [[0, 0, 0]], most: 60, stays: true, code: 'boat.driver = joe',
  ready(t) { const { boat } = sky(t); clear(t); Object.assign(t.a, { name: 'Captain', introduced: true }); boat.driver = t.a as any; },
  *play(t) {
    const { a } = t, g = t.g as any, { boat } = sky(t), ahead = t.with.ahead as THREE.Object3D, wheel = function* (to: number, s: number): Generator<any, void, any> { const from = boat.controls.steer; for (let i = 0; i <= s * 60; i++) { boat.controls = { steer: from + (to - from) * Math.min(1, i / (s * 40)), throttle: 0, brake: 0 }; yield; } }; if (boat.skipper !== a) { if (a.position.distanceTo(t.spot.at) > 0.3) yield a.goTo(t.at(0, 0), { near: 0.15 }); boat.driver = a as any; } yield 0.6;
    yield g.sound.speak('Captain! What do you see?', CRANE); a.lookAt(ahead); yield 1.4; yield a.say('A rocket.'); yield 0.9; yield g.sound.speak('And what else?', CRANE); a.lookAt(t.with.left); yield 1.1; yield a.say('A flying saucer.'); yield 1.1; yield g.sound.speak("It's an iceberg! Turn round!", CRANE); a.lookAt(null); yield* wheel(1, 1.6); yield 0.5; yield* wheel(-1, 2.2); boat.horn(); yield 1.8; yield* wheel(0, 0.8); a.lookAt(you(t)); yield 0.8; yield a.say("We're tied to the jetty."); a.lookAt(null); yield 0.5; yield a.act('sigh'); yield 0.3; yield g.sound.speak('Lovely. Keep that face.', CRANE); a.lookAt(you(t)); yield 1.6; a.lookAt(null);
  },
};
/** Two of them are actors. */
const SEASICK: Scene = {
  title: 'He is the electrician', moves: 'stomach_ache dizzy sick', people: 3, cast: ['man_down_jacket', 'woman_parka', 'mechanic'], marks: [[-0.95, 0, -8], [0.95, 0, 10], [0, -0.12, 0]], most: 60, code: "joe.act('sick')",
  *play(t) {
    const { a, b, c } = t, g = t.g as any; yield g.sound.speak("You're all very seasick. And action!", CRANE); const x = a.act('stomach_ache', { seconds: 12 }), y = b.act('dizzy', { seconds: 12 }); yield 1.2; c.lookAt(a); yield 1.1; c.lookAt(b); yield 1.2; c.lookAt(null); const z = c.act('sick'); yield 4.4; yield g.sound.speak("The one in the middle's overdoing it.", CRANE); yield z; yield () => x.done && y.done; a.lookAt(c); b.lookAt(c); yield 0.6; yield a.say("He's the electrician."); yield 1.7; const more = c.act('sick'); yield 2.2; yield g.sound.speak('Keep him.', CRANE); yield more; a.lookAt(you(t)); yield 1.2; a.lookAt(null); b.lookAt(null);
  },
};
/** Before he may fall into the water he has to be wet. It has to do with yesterday. */
const CONTINUITY: Scene = {
  title: 'Continuity', moves: 'shield radio shiver', people: 2, cast: ['man_heavy_coat', 'man_balding'], marks: [[0.95, 0.15, 100], [-1.05, -0.1, -84]], most: 60, code: "joe.act('shiver', { seconds: 8 })",
  ready(t) { clear(t); const { nozzle } = t.with; t.b.hold(null, 'right'); t.b.hold(nozzle, 'right'); },
  *play(t) {
    const { a, b } = t, g = t.g as any, { nozzle } = t.with, chest = new THREE.Vector3(); a.lookAt(b); b.lookAt(a); yield 0.5; yield a.say('I fall into the sea in two minutes.'); yield 0.6; yield b.say('You were wet yesterday.'); yield 0.7; b.reach(a.joint('chest').getWorldPosition(chest).add(new THREE.Vector3(0.9, -0.05, 0))); yield 0.5;
    const jet = g.fx.stream('splash', nozzle.getObjectByName('mouth') ?? nozzle, { size: 0.9, rate: 3 }), hiss = g.sound.play('shower', { at: nozzle, gain: 1.4, loop: true }); try { const x = a.act('shield', { seconds: 3.4 }); yield 3.6; a.stop(); yield x; } finally { jet.stop(); hiss.stop(0.3); } b.reach(null); yield 0.4; a.act('shiver'); yield 1.4; yield a.say('Is that the cold one?'); yield 0.8; yield b.say("There's only one."); yield 0.9; b.lookAt(null); yield b.act('radio'); b.lookAt(a); yield 0.4; yield b.say('Now they want you dry.'); a.lookAt(you(t)); yield 2.2; a.lookAt(null);
  },
};
/** A cloud that nobody had asked for. */
const THE_SAME_CLOUD: Scene = {
  title: 'It was a good cloud', moves: 'paint_wall sigh', people: 1, cast: ['man_checked_shirt'], marks: [[0, 0.02, 0]], most: 60, code: "yield joe.act('paint_wall', { seconds: 10 })",
  *play(t) {
    const { a } = t, g = t.g as any; const face = t.at(0, 0.93, 0); let x = a.act('paint_wall', { on: face, seconds: 7 } as any); yield x; yield g.sound.speak('Lose the cloud on the left, please.', SET); a.lookAt(t.at(0.4, 1, 2.6)); yield 1.1; a.lookAt(null); yield a.act('sigh'); x = a.act('paint_wall', { on: face, seconds: 7 } as any); yield x; yield 0.4; yield g.sound.speak('Now the sky looks empty.', SET); yield 1.4; a.lookAt(t.with.radio); yield 0.8; yield a.say('The same cloud?'); yield 1; yield g.sound.speak('A happier one.', SET); a.lookAt(you(t)); yield 1.5; a.lookAt(null); x = a.act('paint_wall', { on: face, seconds: 4 } as any); yield x;
  },
};
/** It goes round. One only has to be afraid at the right moment. */
const NEXT_SHARK: Scene = {
  title: 'The next one is in a minute', moves: 'shade_eyes tap_watch scared', people: 2, cast: ['man_denim_jacket', 'woman_brown_jacket'], marks: [[0, 0.1, 0], [-0.74, 0.02, -52]], most: 60, code: "joe.act('scared', { seconds: 6 })",
  ready(t) { clear(t); },
  *play(t) {
    const { a, b } = t, w = sky(t), out = t.at(0.6, 8, 0), was = w.shark; w.shark = true; w.passes(11.5); try {
      a.lookAt(out); yield a.act('shade_eyes', { seconds: 3 }); a.lookAt(b); yield a.say('Shark?'); b.lookAt(a); yield 0.5; yield b.say('Not yet.'); yield 0.6; a.lookAt(null); const x = a.act('tap_watch'); b.lookAt(w.fin); yield x; yield () => w.fin.position.x < 47.5; yield b.say('Now!'); a.lookAt(b); yield 1.1; a.lookAt(w.fin); yield 0.5; const y = a.act('scared', { seconds: 3.4 }); yield 0.7; yield a.say('Shark!'); yield 0.8; b.lookAt(a); yield y; yield b.say('That was the back of it.'); yield 0.9; a.lookAt(b); yield 0.4; yield b.say("The next one's in a minute."); yield 1.6; a.lookAt(null); b.lookAt(null);
    } finally { w.shark = was; }
  },
};

/** She has bought them for this picture. */
const SHOES: Scene = {
  title: 'A little further back', moves: 'frame_shot tip_back tread_water', people: 2, cast: ['man_diamond_sweater', 'woman_party_blond'], marks: [[0.05, -2.05, 180, 2.7], [0.12, -3.2, -4, 2.7]], most: 60, code: 'yield joe.goTo(sea)',
  *play(t) {
    const { a, b } = t, g = t.g as any, up = 2.7, back = function* (to: number, s: number): Generator<any, void, any> { const z0 = a.position.clone(), z1 = t.at(0.05, to, up); for (let i = 1; i <= s * 60; i++) { const k = i / (s * 60); a.position.x = z0.x + (z1.x - z0.x) * k * k; a.position.z = z0.z + (z1.z - z0.z) * k * k; yield; } };
    a.lookAt(b); b.lookAt(a); yield a.act('frame_shot'); yield b.say('Are my shoes in it?'); yield 0.3; yield a.say('Not yet.'); yield a.goTo(t.at(0.05, -1.55, up), { facing: b, near: 0.06 } as any); yield 0.3; yield b.say('And now?'); yield 0.3; yield a.say('Nearly.'); yield a.goTo(t.at(0.05, -1.27, up), { facing: b, near: 0.04 } as any); a.act('tip_back'); yield 0.42; yield* back(-0.35, 0.36); yield 0.9;
    yield b.goTo(t.at(0.35, -1.75, up), { near: 0.15 }); a.lookAt(b); b.lookAt(a); yield b.face(a.position); yield 0.7; yield b.say('And now?'); yield 0.9; yield a.say('Now they are.'); yield 1.8; b.lookAt(null); a.lookAt(null); g.log('the shoes', 'in the picture');
  },
};
/** He asks because he would like to know. */
const IS_THAT_ACTING: Scene = {
  title: 'Is that acting?', moves: 'call_from_water climb_aboard shiver', people: 2, cast: ['man_dark_shirt', 'man_grey_jacket'], marks: [[0, 0, 0], [1.25, 3.5, 176, 2.7]], most: 70, code: 'yield joe.goTo(boat.spot([0.2, 5]))',
  *play(t) {
    const { a, b } = t, deck = t.with.deck as THREE.Object3D; a.act('call_from_water', { seconds: 60 }); b.lookAt(a); yield 1.6; yield a.say('Help!', { loud: true }); yield 1; b.act('rub_chin', { seconds: 3 }); yield 1.4; yield b.say('Is that acting?'); yield 0.3; yield a.say('No!', { loud: true }); yield 1.1; b.lookAt(you(t)); yield b.say("He's getting better."); yield 0.5; b.lookAt(a); const out = b.goTo(t.at(1.75, 4.1, 2.7), { near: 0.2 }); a.stop(); yield a.goTo(deck, { near: 0.3 }); yield out; yield b.face(a.position); a.lookAt(b); a.act('shiver'); yield 1.8; yield b.say('Can you do that again?'); a.lookAt(you(t)); yield 2; a.lookAt(null); b.lookAt(null);
  },
};
/** It is only a hundred feet away, and it is still wet. */
const TO_AMERICA: Scene = {
  title: 'To America', moves: 'swim tread_water swim_on_back', people: 1, cast: ['man_track_jacket'], marks: [[0, 2.6, 180]], most: 70, code: "yield joe.act('swim', { to: [0, 7] })",
  *play(t) {
    const { a } = t, g = t.g as any, words = t.with.words as THREE.Object3D; yield 0.4; yield g.sound.speak("Swim! That's America over there!", CRANE); yield a.goTo(t.at(0.3, -4.1), { near: 0.4 }); a.act('tread_water', { seconds: 60 }); a.lookAt(words); yield 1.6; yield a.say('It says: end of the world.'); yield 1; yield g.sound.speak("Then you've gone too far.", CRANE); a.lookAt(you(t)); yield 1.4; a.lookAt(null); a.stop(); yield a.act('swim_on_back', { to: t.at(0, 2.6) } as any); yield 0.6;
  },
};

export const TANK: Record<string, readonly Scene[]> = { tank_desk: [MORE], tank_mark: [BED_SHEET], tank_helm: [ICEBERG], tank_seasick: [SEASICK], tank_hose: [CONTINUITY], tank_sky: [THE_SAME_CLOUD], tank_shark: [NEXT_SHARK], tank_edge: [SHOES], tank_stern: [IS_THAT_ACTING], tank_swim: [TO_AMERICA] };
