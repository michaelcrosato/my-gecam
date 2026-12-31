import type { Car } from '../../../engine/src/vehicles/car.ts';
import type { Scene } from '../director.ts';

/** By the door, wherever the visitor stands: that is what they are about. */
const BY_THE_DOOR = { climbs: true };

/** In by the door: hand on the handle, head under the roof, legs over the sill, and shut. And out again. */
export const IN_AND_OUT: Scene = { title: 'Getting in, getting out', moves: 'get_in get_out', people: 1, code: "yield joe.ride(car)", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'driver', BY_THE_DOOR); yield 2.6; t.a.lookAt(t.g.player as any); yield 1.2; t.a.lookAt(null); yield t.a.ride(null, 'driver', BY_THE_DOOR); yield 0.6; } };
export const BOTH: Scene = { title: 'You drive', moves: 'ride_along get_in', people: 2, code: "june.ride(car, 'passenger')", most: 46, *play(t) { const { car } = t.with, x = t.a.ride(car, 'driver', BY_THE_DOOR); yield 1.1; const y = t.b.ride(car, 'passenger', BY_THE_DOOR); yield x; yield y; yield 1; t.a.lookAt(t.b); t.b.lookAt(t.a); yield 2; t.a.lookAt(null); t.b.lookAt(null); const p = t.b.ride(null, 'passenger', BY_THE_DOOR); yield 0.6; yield t.a.ride(null, 'driver', BY_THE_DOOR); yield p; yield 0.5; } };
export const IN_THE_BACK: Scene = { title: 'The star arrives', moves: 'get_in_back', people: 1, code: "yield joe.ride(car, 'back_right')", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'back_right', BY_THE_DOOR); yield 2; yield t.a.ride(null, 'back_right', BY_THE_DOOR); t.a.lookAt(t.g.player as any); yield t.a.act('wave'); t.a.lookAt(null); } };
/** By the door that slides: a last push, and it rolls on by itself. */
export const BY_THE_SIDE: Scene = { title: 'Room for three', moves: 'get_in_back get_out_back', people: 1, code: "yield joe.ride(van, 'back_right')", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'back_right', BY_THE_DOOR); yield 1.8; yield t.a.ride(null, 'back_right', BY_THE_DOOR); t.a.lookAt(t.g.player as any); yield t.a.act('thumbs_up'); t.a.lookAt(null); } };
/** How far a car has come from where it stood, metres along its nose. */
const way = (car: Car): (() => number) => { const home = car.position.clone(), h = (car.heading * Math.PI) / 180; return () => (car.position.x - home.x) * Math.sin(h) - (car.position.z - home.z) * Math.cos(h); };
const pedals = (car: Car, throttle: number, brake: number, gear?: number): void => { car.controls = { steer: 0, throttle, brake, handbrake: false, ...(gear !== undefined && { gear }) }; }, stands = (car: Car) => (): boolean => Math.abs(car.speed) < 0.06;
/** Rolls so far, `left` metres still to go, backwards or not, and never faster than `most`. True when it is there. */
const rolls = (car: Car, left: number, most: number, gear: 1 | -1): boolean => { const v = car.speed * gear, want = Math.min(most, Math.sqrt(1.4 * Math.max(0, left))); pedals(car, v < want ? 0.4 : 0, v > want + 0.15 ? 0.4 : 0, gear); return left < 0.03; };
/** Without an engine and without a gear, as one moves a motorcycle backwards: with one's feet. True when it is there. */
const walked = (car: Car, left: number): boolean => { const h = (car.heading * Math.PI) / 180, f = Math.max(-600, Math.min(600, (-Math.min(0.62, Math.sqrt(0.7 * Math.max(0, left))) - car.speed) * 900)); car.freewheel = true; car.push(Math.sin(h) * f, 0, -Math.cos(h) * f); return left < 0.02; };
/** The star has done the great chase, with a fan and without moving. Now it is done once more, by whoever held the fan. */
export const HIS_DOUBLE: Scene = {
  title: 'His double', moves: 'ride_motorcycle dismount_motorcycle mount_motorcycle bow', people: 2, cast: ['man_sports_jacket', 'woman_leather_jacket'], marks: [[-1.4, 0.4], [-2.35, -0.5, 25]], most: 70, code: 'yield joe.ride(car); car.driver = joe; car.controls.throttle = 0.3',
  ready(t) { if (!(t.a as any).riding) t.a.ride(t.with.car, 'driver', { climbs: false }); },
  *play(t) {
    const { a, b } = t, { car } = t.with, far = way(car); if (!(a as any).riding) yield a.ride(car, 'driver', { climbs: false }); b.lookAt(a); yield 0.7; yield a.ride(null, 'driver', BY_THE_DOOR); a.lookAt(null); const off = a.goTo(t.at(0.35, 2.3), { near: 0.25 }); yield 0.5; yield b.ride(car, 'driver', BY_THE_DOOR); yield off; a.face(car); a.lookAt(b); yield 0.3;
    car.parked = false; car.driver = b; yield 0.9; pedals(car, 0.42, 0); yield () => far() > 2.1; pedals(car, 0, 0.4); yield stands(car); yield 0.8; car.parked = true; pedals(car, 0, 0); yield () => walked(car, far()); car.freewheel = false; pedals(car, 0, 1); yield stands(car); car.driver = null; pedals(car, 0, 0);
    yield b.ride(null, 'driver', BY_THE_DOOR); b.face(a.position); a.lookAt(t.g.player as any); yield 0.4; yield a.act('bow'); a.lookAt(b); b.lookAt(a); yield a.say('I was very good.'); yield 0.9; a.lookAt(null); b.lookAt(null);
  },
};
/** Behind the road that is carried past the car there is a painted one, and it is right from one place only: the car has to stand on its mark. */
export const A_LITTLE_MORE: Scene = {
  title: 'A little more', moves: 'look_back beckon stop', people: 2, marks: [[0.7, 2.0], [0.2, 5.0, 138]], most: 60, code: 'car.driver = joe; car.controls.gear = -1; car.controls.throttle = 0.3',
  ready(t) { t.a.ride(t.with.car, 'driver', { climbs: false }); },
  *play(t) {
    const { a, b } = t, { car } = t.with, far = way(car); yield a.ride(car, 'driver', { climbs: false }); car.parked = false; car.driver = a; pedals(car, 0.5, 0); yield () => far() > 4.4; pedals(car, 0, 0.45); yield stands(car); b.lookAt(a); yield 0.5; b.say('More.'); let waves = true, says = 0;
    t.g.run(function* () { while (waves) { yield b.act('beckon'); yield 0.3; } } as any); yield () => { const left = far() + 0.4; if (says < 2 && far() < [3.4, 1.6][says]!) { says++; b.say('More.'); } if (waves && far() < 0.15) { waves = false; b.act('stop'); b.say('Stop!'); } return rolls(car, left, 1.5, -1); };
    pedals(car, 0, 1, -1); yield stands(car); yield 0.5; a.lookAt(b); yield b.say('It was perfect a moment ago.'); a.lookAt(null); yield 0.3; yield () => rolls(car, -far(), 0.7, 1); pedals(car, 0, 1, 1); yield stands(car); car.driver = null; pedals(car, 0, 0); car.parked = true; b.act('thumbs_up'); yield 1.6; b.lookAt(null);
  },
};
/** Nobody at this studio walks. It is eight metres. */
export const NOT_FAR: Scene = {
  title: 'It is not far', moves: 'get_in ride_along drive get_out thumbs_up', people: 2, marks: [[-1.6, 3.5, 110], [0.4, 0.3, 0]], most: 60, code: 'car.driver = joe; car.controls.throttle = 0.4',
  *play(t) {
    const { a, b } = t, { car } = t.with, ahead = way(car); const he = a.ride(car, 'driver', BY_THE_DOOR); yield 0.5; const she = b.ride(car, 'passenger', BY_THE_DOOR); yield he; yield she; a.lookAt(b); b.lookAt(a); yield 0.8; a.lookAt(null); b.lookAt(null);
    car.parked = false; car.driver = a; car.horn(); yield 0.5; pedals(car, 0.6, 0); yield () => ahead() > 6.4; pedals(car, 0, 0.45); yield stands(car); b.lookAt(a); yield 0.7; b.lookAt(null); yield b.ride(null, 'passenger', BY_THE_DOOR); b.lookAt(a); void b.act('thumbs_up'); yield 1.2; b.lookAt(null); b.goTo(t.mark(1).at, { near: 0.3 });
    yield () => rolls(car, ahead(), 2.4, -1); pedals(car, 0, 1, -1); yield stands(car); car.driver = null; pedals(car, 0, 0); car.parked = true; // back where it stood, for the next one
    yield a.ride(null, 'driver', BY_THE_DOOR); yield 0.4;
  },
};
