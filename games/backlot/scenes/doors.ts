import type { Scene, Take } from '../director.ts';

/** On the other side of the door, so far behind it. */
const beyond = (t: Take, far = 1.7) => { const d = t.with.door, n = d.frame.into.clone().setY(0).normalize(), p = d.position.clone().setY(t.spot.at.y), side = Math.sign((t.spot.at.x - p.x) * n.x + (t.spot.at.z - p.z) * n.z) || 1; return p.addScaledVector(n, -side * far); };
const shut = (t: Take): void => { const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); };

/** Through a door as everybody does it a dozen times a day, and hardly any game. */
export const THROUGH: Scene = { title: 'Through a door, and shut it', moves: 'open_door close_door', people: 1, code: 'joe.goTo(kitchen, { shuts: true })', ready: shut, *play(t) { yield t.a.goTo(beyond(t), { shuts: true }); yield 0.8; t.a.face(t.spot.at); yield 1; yield t.a.goTo(t.mark(0).at, { shuts: true, near: 0.25 }); yield 0.4; } };
export const LOCKED: Scene = { title: 'Nobody home', moves: 'knock try_door shrug', people: 1, ready(t) { shut(t); t.with.door.locked = true; }, *play(t) { const { door } = t.with; yield t.a.act('knock', { on: door }); yield 1.3; yield t.a.act('try_door', { on: door }); yield 0.3; yield t.a.act('shrug'); } };
export const AFTER_YOU: Scene = {
  title: 'After you', moves: 'hold_door', people: 2, code: 'walt.goTo(hall, { shuts: true })', marks: [[0, 0.3], [0.9, 1.6, 160]], ready: shut, *play(t) { const to = beyond(t, 2.4), side = beyond(t, 1.2); const first = t.a.goTo(to); yield 1.6; yield t.b.goTo(side, { shuts: true }); yield first; t.a.face(t.b.position); yield 0.5; yield t.a.act('nod'); },
};
