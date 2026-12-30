import type { Scene } from '../director.ts';

/** By the door, wherever the visitor stands: that is what they are about. */
const BY_THE_DOOR = { climbs: true };

/** In by the door: hand on the handle, head under the roof, legs over the sill, and shut. And out again. */
export const IN_AND_OUT: Scene = { title: 'Getting in, getting out', moves: 'get_in get_out', people: 1, code: "yield joe.ride(car)", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'driver', BY_THE_DOOR); yield 2.6; t.a.lookAt(t.g.player as any); yield 1.2; t.a.lookAt(null); yield t.a.ride(null, 'driver', BY_THE_DOOR); yield 0.6; } };
export const BOTH: Scene = { title: 'You drive', moves: 'ride_along get_in', people: 2, code: "june.ride(car, 'passenger')", most: 46, *play(t) { const { car } = t.with, x = t.a.ride(car, 'driver', BY_THE_DOOR); yield 1.1; const y = t.b.ride(car, 'passenger', BY_THE_DOOR); yield x; yield y; yield 1; t.a.lookAt(t.b); t.b.lookAt(t.a); yield 2; t.a.lookAt(null); t.b.lookAt(null); const p = t.b.ride(null, 'passenger', BY_THE_DOOR); yield 0.6; yield t.a.ride(null, 'driver', BY_THE_DOOR); yield p; yield 0.5; } };
export const IN_THE_BACK: Scene = { title: 'The star arrives', moves: 'get_in_back', people: 1, code: "yield joe.ride(car, 'back_right')", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'back_right', BY_THE_DOOR); yield 2; yield t.a.ride(null, 'back_right', BY_THE_DOOR); t.a.lookAt(t.g.player as any); yield t.a.act('wave'); t.a.lookAt(null); } };
/** By the door that slides: a last push, and it rolls on by itself. */
export const BY_THE_SIDE: Scene = { title: 'Room for three', moves: 'get_in_back get_out_back', people: 1, code: "yield joe.ride(van, 'back_right')", most: 40, *play(t) { const { car } = t.with; yield t.a.ride(car, 'back_right', BY_THE_DOOR); yield 1.8; yield t.a.ride(null, 'back_right', BY_THE_DOOR); t.a.lookAt(t.g.player as any); yield t.a.act('thumbs_up'); t.a.lookAt(null); } };
/** Nobody at this studio walks. It is eight metres. */
export const NOT_FAR: Scene = {
  title: 'It is not far', moves: 'get_in ride_along drive get_out thumbs_up', people: 2, marks: [[-1.6, 3.5, 110], [0.4, 0.3, 0]], most: 60, code: 'car.driver = joe; car.controls.throttle = 0.4',
  *play(t) {
    const { a, b } = t, { car } = t.with, home = car.position.clone(), facing = car.heading, h = (facing * Math.PI) / 180, ahead = (): number => (car.position.x - home.x) * Math.sin(h) - (car.position.z - home.z) * Math.cos(h), stands = (): boolean => Math.abs(car.speed) < 0.08; const he = a.ride(car, 'driver', BY_THE_DOOR); yield 0.5; const she = b.ride(car, 'passenger', BY_THE_DOOR); yield he; yield she; a.lookAt(b); b.lookAt(a); yield 0.8; a.lookAt(null); b.lookAt(null);
    car.parked = false; car.driver = a; car.horn(); yield 0.5; car.controls = { steer: 0, throttle: 0.6, brake: 0, handbrake: false }; yield () => ahead() > 6.4; car.controls = { steer: 0, throttle: 0, brake: 0.45, handbrake: false }; yield stands; b.lookAt(a); yield 0.7; b.lookAt(null); yield b.ride(null, 'passenger', BY_THE_DOOR); b.lookAt(a); void b.act('thumbs_up'); yield 1.2; b.lookAt(null); b.goTo(t.mark(1).at, { near: 0.3 });
    yield () => { const left = ahead(), v = -car.speed, want = Math.min(2.4, Math.sqrt(1.4 * Math.max(0, left))); car.controls = { steer: 0, throttle: v < want ? 0.4 : 0, brake: v > want + 0.15 ? 0.4 : 0, handbrake: false, gear: -1 }; return left < 0.04; }; // back to where it stood, for the next one
    car.controls = { steer: 0, throttle: 0, brake: 1, handbrake: false, gear: -1 }; yield stands; car.driver = null; car.controls = { steer: 0, throttle: 0, brake: 0 }; car.parked = true; yield a.ride(null, 'driver', BY_THE_DOOR); yield 0.4;
  },
};
