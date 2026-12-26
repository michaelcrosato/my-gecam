import { THREE } from 'gecam';
import { creature } from './it.ts';

// The scenes in which one sees it, or nearly. Each holds for one who plays and for two: whoever is still in it may be the one who sees it, and what happens happens to both.
type P2 = [number, number];
const RAD = Math.PI / 180, flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const sam = (g: any, text: string) => g.sound.speak(text, { voice: 'man_young', name: 'Sam', must: true });
/** Whoever is still in it. Alone it is Sam, whatever becomes of him. */
const all = (g: any): any[] => (g.players.length > 1 ? g.players.filter((p: any) => p.alive && !p.out) : [...g.players]);
/** A height on somebody: 1.5 m is the chest of a man and the hips of this thing. */
const at = (p: any, up = 1.5): THREE.Vector3 => { const q = p.position.clone(); q.y += up; return q; };
const three = (q: { x: number; y: number; z: number }): THREE.Vector3[] => [0.2, 1.2, 2.4].map((y) => new THREE.Vector3(q.x, q.y + y, q.z));
/** Might anybody see somebody who stands there, or who is standing there, whatever window he has? */
const shows = (g: any, q: { x: number; y: number; z: number }): boolean => three(q).some((v) => g.players.some((p: any) => p.cam.maySee(v)));
/** Has anybody that point in his picture, well inside of it, with nothing before it? */
const has = (g: any, v: THREE.Vector3, edge = 0.1): boolean => all(g).some((p) => { const f = p.cam.inFrame(v, { seen: true }); return !!f && f.x > edge && f.x < 1 - edge && f.y > 0.05 && f.y < 0.95; });
const near = (g: any, q: { x: number; z: number }): number => Math.min(...all(g).map((p) => flat(p.position, q)));
/** What anybody would stop for and look at, for so many seconds. The autopilot does; `zoom`: and brings it closer. */
const gaze = (g: any, s: any, q: { x: number; y: number; z: number }, up: number, seconds: number, zoom = false): void => { s.gaze = { x: q.x, y: q.y + up, z: q.z, until: g.time + seconds, zoom }; };
/** A fright for everybody: how much, the knock in the hands, trouble on the tape. */
const scare = (g: any, fear: number, knock = 0, glitch = 0): void => { for (const p of all(g)) { p.fear = Math.max(p.fear, fear); if (knock) p.input.rumble({ strong: knock, weak: knock * 0.5, seconds: 0.3 }); if (glitch) p.cam.glitch(glitch, 0.45); } };

/**
 * The first seconds of the tape. The camera lies beside the fire where Sam has fallen asleep, and what one sees is the camp, from the ground, and two bare feet that go past, stop before the lens for as
 * long as it takes to look down at somebody, and go on. He has lain still in the dark, and it has let him be: that is the rule of the whole night, seen before anybody has said it.
 */
export function* opening(g: any, lens: P2, heading: number): any {
  if (g.players.length > 1) lens = [lens[0] + Math.sin(heading * RAD) * 0.95, lens[1] - Math.cos(heading * RAD) * 0.95];        // two have bodies, and those stand there
  const along = (ahead: number, right: number): P2 => { const a = heading * RAD; return [lens[0] + Math.sin(a) * ahead + Math.cos(a) * right, lens[1] - Math.cos(a) * ahead + Math.sin(a) * right]; };
  for (const [i, p] of g.players.entries()) { // two of them have a camera each, a step apart
    p.cam.drop(); const lies = p.cam.holder as any, [x, z] = along(0, i * 0.7), y = g.world.ground(x, z).y;
    if (lies?.turn) { lies.at.set(x, y + 0.16, z); lies.turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(heading - i * 6) * RAD).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(5 * RAD, 0, (i ? 9 : -11) * RAD, 'YXZ'))); lies.rest = true; }
  }
  const it = creature(g, along(2.3, 3.3), along(2.3, 0)); it.goTo(along(2.1, 0.35), { speed: 1.05, near: 0.15 });
  g.sound.play('camcorder_beep'); yield 3.1;
  it.stop(); it.face(lens); g.sound.play('creature_breath', { at: it, gain: 1.2 }); yield 1.7;
  it.goTo(along(2.4, -6), { speed: 1.2 }); const t0 = g.time; yield () => !shows(g, it.position) || g.time - t0 > 7; yield 0.3;
  g.sound.play('crawl_brush', { at: it.position.clone(), gain: 0.8 })?.stop(2.2); it.remove(); yield 0.7;
  g.sound.play('branch_snap', { at: along(24, -22) }); yield 0.4;
}

/**
 * The first time. When he has a piece of open trail before him, something tall goes across it, at the end of the lamp: from one side to the other, in no hurry, without looking at him. Then the trail is empty.
 */
export function* crosses(g: any, s: any, trail: readonly P2[]): any {
  const line: P2[] = trail.slice(1).flatMap(([x, z], i) => { const [a, b] = trail[i]!, n = Math.ceil(Math.hypot(x - a, z - b)); return Array.from({ length: n }, (_, k): P2 => [a + ((x - a) * k) / n, b + ((z - b) * k) / n]); });
  let q: any = null, him: any = null; const t0 = g.time;
  yield () => {
    if (s.over || s.found > 1 || g.time - t0 > 60) return true; if (Math.round(g.time * 60) % 6) return false;
    for (const p of all(g)) for (const c of line) { const w = g.world.point(c), d = flat(p.position, w); if (d < 12 || d > 15) continue; w.y += 1.4; const f = p.cam.inFrame(w, { seen: true }); if (f && f.x > 0.3 && f.x < 0.7) { w.y -= 1.4; q = w; him = p; return true; } } return false;
  };
  if (!q) return; const dx = q.x - him.position.x, dz = q.z - him.position.z, l = Math.hypot(dx, dz), side = g.rng.chance(0.5) ? 1 : -1, off = (k: number): P2 => [q.x - (dz / l) * k * side, q.z + (dx / l) * k * side];
  const it = creature(g, off(4.6), off(-8)); it.goTo(off(-8), { speed: 2.1 }); g.sound.play('twig_snap', { at: it.position.clone(), gain: 1.2 });
  const t1 = g.time; yield () => flat(it.position, q) < 1.3 || g.time - t1 > 4; g.log('glimpse'); scare(g, 0.8, 0.35, 0.3); gaze(g, s, q, 1.4, 1.6);
  yield () => flat(it.position, q) > 5 || g.time - t1 > 7; const t2 = g.time; yield () => !shows(g, it.position) || g.time - t2 > 3; g.sound.play('crawl_brush', { at: it.position.clone() }); it.remove();
}

/**
 * The ring has five figures. When he looks up from Nell's sheet there is a sixth one, where the trail goes on: it stands as still as the others. As soon as he has it in the picture the candles go out one
 * after the other, his lamp fails for a second, and then there are five again.
 */
export function* sixth(g: any, s: any, gate: P2): any {
  const { x: cx, z: cz } = s.twigs.middle, places = [0, 318, 345, 300, 10, 200, 90].map((h, i): P2 => { const r = i < 3 ? 6.2 : 5.6; return i ? [cx + Math.sin(h * RAD) * r, cz - Math.cos(h * RAD) * r] : gate; });
  let q: P2 | undefined; yield () => (q = places.find((p) => { const w = g.world.point(p); return near(g, w) > 3.8 && !shows(g, w); })) || s.over || s.found > 3; if (!q) return;
  const it = creature(g, q, [cx, cz]), t0 = g.time; it.lookAt(g.player); g.sound.ambience('forest_night', { seconds: 0.8, gain: 0.12 }); gaze(g, s, it.position, 1.6, 5);
  let seen = 0; while (g.time - t0 < 14 && seen < 0.55 && !s.over) { yield 0.05; if (has(g, at(it))) seen += 0.05; if (near(g, it.position) < 3.2) break; }
  const flames = s.twigs.flames.length; if (s.gaze) s.gaze.until = g.time + (seen >= 0.55 ? 2.6 : 0);
  if (seen >= 0.55) {
    g.log('the sixth figure'); scare(g, 0.9, 0.6);
    for (let i = 0; i < flames; i++) { s.candles = i + 1; g.sound.play('cloth_move', { at: s.twigs.flames[i], gain: 0.7 }); yield 0.1; }        // `show` puts them out, on every copy
    const lit = all(g).filter((p) => p.torch.on); s.black = g.time + 1.25; for (const p of lit) p.torch.on = false; scare(g, 0.9, 0, 0.7); yield 0.55;
    g.sound.play('crawl_brush', { at: it.position.clone(), gain: 1.1 })?.stop(2.6); it.remove(); yield 0.75; if (!s.over) for (const p of lit) p.torch.on = true;
  } else { yield () => !shows(g, it.position) || s.over; it.remove(); g.sound.play('branch_snap', { at: q, gain: 1.2 }); for (let i = 0; i < flames; i++) { s.candles = i + 1; yield 0.12; } }
  g.sound.ambience('forest_night', { seconds: 5 }); yield 0.9; if (!s.over && seen >= 0.55) yield sam(g, '[whisper] There were five of them.');
}

/**
 * The old house is dark until he stands before it. Then somebody lights a lantern upstairs, and what stands in the window is no woman. From there it is as large as a finger nail: whoever brings it closer
 * sees it, and as soon as it has been looked at the light goes out.
 */
export function* window(g: any, s: any): any {
  const w = s.room.window as THREE.Vector3, looks = () => has(g, s.room.before, 0.08), inside = () => all(g).some((p) => s.house.roomAt(p.position)), closer = () => all(g).some((p) => p.cam.fov < 26 && !!p.cam.inFrame(s.room.before, { seen: true }));
  yield () => g.time > 1.2 && (near(g, w) < 17 || (near(g, w) < 25 && looks()) || s.found > 4); if (s.found > 4 || s.over) return;
  // it stands where he sees it in the middle of the pane, and so low that its head is under the lintel: nobody sees from outside that its feet are not on the floor
  const him = all(g).reduce((a, b) => (flat(b.position, w) < flat(a.position, w) ? b : a), all(g)[0] ?? g.player), into = new THREE.Vector3().subVectors(w, him.position).setY(0).normalize(), y = s.house.spots.child.y - 0.45;
  g.log('at the house'); const it = creature(g, [w.x + into.x * 0.7, y, w.z + into.z * 0.7], [w.x, w.z]); it.position.y = y; it.lookAt(him);
  g.sound.play('creak_house', { at: s.house.spots.landing, gain: 1.2 });
  for (const k of [0.35, 0, 0.6, 0.15, 0.8, 1]) { s.room.light(k, 0.2); yield 0.09; }
  for (const p of all(g)) p.ui.tell('{zoom+} looks closer', { seconds: 5 }); gaze(g, s, w, 0, 7, true);
  let seen = 0, big = 0; const t0 = g.time;
  while (g.time - t0 < 14 && seen < 5.5 && big < 2.2 && near(g, w) > 9 && !inside()) { yield 0.1; if (!looks()) continue; if (!seen) { g.log('in the window'); scare(g, 0.6); } seen += 0.1; if (closer()) big += 0.1; }
  if (big >= 2.2) {
    g.log('it has seen him, too'); yield 0.3; for (const k of [0.45, 0.9, 0.2]) { s.room.light(k, 0.3); yield 0.07; }
    s.room.light(0); scare(g, 0.95, 0.6, 0.4); s.gaze.until = g.time + 0.9; yield 1.4; it.remove(); return;
  }
  s.gaze.until = 0; it.goTo(s.room.aside, { speed: 0.9 }); yield 1.6; it.remove(); g.sound.play('creak_floor', { at: s.house.spots.child, gain: 1.2 });
}

/** Upstairs, with the keys in his hand: the door falls shut behind him, somebody comes up the stairs, stops on the other side of it, and tries the handle. Then it opens by itself, and there is nobody. */
export function* stairs(g: any, s: any, above: () => boolean): any {
  const h = s.house.spots, door = s.house.door('landing', 'child'), steps: [any, string][] = [[h.entry, 'creak_floor'], [h.hallway_corner, 'creak_floor'], [h.hallway, 'step_wood_hollow'], [h.hallway, 'step_wood_hollow'], [h.landing_corner, 'step_wood_hollow'], [h.landing_corner, 'creak_floor'], [door.position, 'creak_floor']];
  const felt = (strong: number, weak = 0) => { for (const p of all(g)) p.input.rumble({ strong, weak, seconds: 0.1 + weak * 0.2 }); }, knock = (k: number) => { for (const p of all(g)) p.cam.shake(k); };
  if (door.isOpen) door.close(0.28); g.sound.play('door_slam', { at: door.position, gain: 1.1 }); knock(0.45); scare(g, 1, 0.9); yield 1.3;
  g.sound.play('door_open_creak', { at: h.entry, gain: 1.4 }); yield 1.6; s.room.light(0.8, 0.5);
  for (const [i, [p, id]] of steps.entries()) { if (!above()) break; g.sound.play(id, { at: p, gain: 1 + i * 0.12 }); felt(0.18 + i * 0.05); s.room.light(0.8 - i * 0.07, 0.5 + i * 0.05); yield i === 3 ? 1.2 : 0.64; }
  if (above()) {
    const breath = g.sound.play('creature_breath', { at: door.position, gain: 1.6 }); yield 1.3; if (!door.isOpen) { door.try?.(); felt(0.3, 0.6); } yield 1.1;
    if (!door.isOpen) door.try?.(); yield 0.5; s.room.light(0); breath?.stop?.(0.4); g.log('at the door'); yield 1.5;
    if (!door.isOpen && above()) { door.open(2.8); yield 3; }          // it opens by itself, slowly, and there is nobody
  }
  s.room.light(0); g.sound.play('door_slam', { at: h.kitchen, gain: 1.2 }); knock(0.4);
}

/** On the way out of the house it stands where the trail goes on, at the edge of the lamp, and waits. It is gone before he is there. */
export function* waits(g: any, s: any, where: P2): any {
  const w = g.world.point(where); yield () => !shows(g, w) || s.over; if (s.over) return;
  const it = creature(g, where, s.house.spots.door); it.lookAt(g.player); let seen = 0;
  yield () => { if (near(g, it.position) < 17 && has(g, at(it), 0.15)) { if (!seen) gaze(g, s, it.position, 1.5, 0.8); seen += 1 / 60; } return seen > 0.7 || s.over || near(g, it.position) < 7; };
  if (seen > 0.7) { g.log('waits outside'); scare(g, 1, 0.5); } it.goTo([where[0] - 9, where[1] - 6], { speed: 3.4 }); const t0 = g.time; yield () => !shows(g, it.position) || g.time - t0 > 4; it.remove();
}

/** While the car does not start something goes across before it, close enough to darken the windscreen. */
export function* across(g: any, spot: (ahead: number, right: number) => any): any {
  const it = creature(g, [spot(3.2, -5).x, spot(3.2, -5).z]); it.goTo([spot(3.4, 6).x, spot(3.4, 6).z], { speed: 1.9 }); yield 5; it.remove();
}
