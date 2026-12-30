import type { Scene, Take } from '../director.ts';

/** On the other side of the door, so far behind it. */
const beyond = (t: Take, far = 1.7) => { const d = t.with.door, n = d.frame.into.clone().setY(0).normalize(), p = d.position.clone().setY(t.spot.at.y), side = Math.sign((t.spot.at.x - p.x) * n.x + (t.spot.at.z - p.z) * n.z) || 1; return p.addScaledVector(n, -side * far); };
const shut = (t: Take): void => { const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); };

/** Through a door as everybody does it a dozen times a day, and hardly any game. */
export const THROUGH: Scene = { title: 'Through a door, and shut it', moves: 'open_door close_door', people: 1, code: 'joe.goTo(kitchen, { shuts: true })', ready: shut, *play(t) { yield t.a.goTo(beyond(t), { shuts: true }); yield 0.8; t.a.face(t.spot.at); yield 1; yield t.a.goTo(t.mark(0).at, { shuts: true, near: 0.25 }); yield 0.4; } };
export const LOCKED: Scene = { title: 'Nobody home', moves: 'knock try_door shrug', people: 1, ready(t) { shut(t); t.with.door.locked = true; }, *play(t) { const { door } = t.with; yield t.a.act('knock', { on: door }); yield 1.3; yield t.a.act('try_door', { on: door }); yield 0.3; yield t.a.act('shrug'); } };
export const AFTER_YOU: Scene = {
  title: 'After you', moves: 'hold_door after_you nod', people: 2, code: "joe.act('hold_door', { on: door }); yield 3; joe.act('after_you'); yield june.goTo(hall)", marks: [[0, 0.1], [1.15, 0.3, 45]], ready: shut, *play(t) {
    const { a, b } = t, { door } = t.with; b.lookAt(a); a.act('hold_door', { on: door }); yield 3.4; a.lookAt(b); a.act('after_you'); yield 1.1; const from = door.position.clone().setY(t.spot.at.y + 1), far = [2.4, 1.7, 1.2].find((n) => t.g.world.sees(from, beyond(t, n).setY(from.y), t.all)) ?? 1.2 /* behind some doors there is hardly a room */, goes = b.goTo(beyond(t, far), { near: 0.25 }); yield 1.2; b.act('nod'); yield goes; a.lookAt(null); /* a door that opens away from him has led him to the other side of it already */
    const within = beyond(t, 1.2), front = t.mark(0).at; if (within.distanceTo(a.position) < front.distanceTo(a.position)) { a.stop(); yield a.act('close', { on: door }); } else yield a.goTo(within, { shuts: true }); b.face(a); yield 0.8;
  },
};
/** The same at doors that swing away from whoever looks on: there he holds it on the other side of the wall, and nobody who asks for it by name is sent there. */
export const AFTER_YOU_IN: Scene = { ...AFTER_YOU, moves: 'open_door hold_door after_you nod' };
