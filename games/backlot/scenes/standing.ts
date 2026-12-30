import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Whoever waits, and there is nobody at a film studio who does not: at the gate, on the road that leads into a painting, on the grandstand, and upstairs in the house. Some of them turn up at several places: the man who is looking for Stage 5 (there is none), the burglar
 * in his first film, and the two hundred who are paid to be amazed.
 */
const you = (t: Take): any => t.g.player, V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------------------------- the gate
/** ALL VISITORS SMILE AT THE GUARD, it says above him, and he waits for it. */
const SMILE: Scene = {
  title: 'Smile at the guard', moves: 'stop look_closely salute', people: 1, cast: ['guard_old', 'guard_woman'], code: "joe.lookAt(g.player)", marks: [[0, 0]],
  *play(t) {
    const joe = t.a, sign = t.with.booth.position.clone().setY(t.spot.at.y + 2.4); yield joe.face(you(t).position); joe.lookAt(you(t)); yield 0.4; yield joe.act('stop'); yield joe.pointAt(sign, { seconds: 1.4 }); joe.lookAt(you(t)); yield 1.9;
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

export const STANDING: Record<string, readonly Scene[]> = {
  guard_post: [SMILE, COPY],
};
void V; void ({} as Person);
