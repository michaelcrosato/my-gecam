import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * The street, where everybody is on his way somewhere, and what there is on the lot to walk on, over, under and against. Some of them turn up again and again: the man who has seen the camera, and the voice with the megaphone, who has never yet been satisfied.
 */
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), you = (t: Take): any => t.g.player;
/** Where a mark of the spot lies in the world. */
const place = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(V(0, 0, 0));
/** Metres somebody has got ahead of the middle of the spot. */
const ahead = (t: Take, p: Person): number => { const h = (t.spot.facing * Math.PI) / 180; return (p.position.x - t.spot.at.x) * Math.sin(h) - (p.position.z - t.spot.at.z) * Math.cos(h); };
/** Up on the pavement: the middle of a spot may lie on the road. */
const onto = (t: Take, p: Person): void => { const f = t.g.world.ground(p.position.x, p.position.z, t.spot.at.y + 0.5); if (Math.abs(f.y - p.position.y) > 0.01 && Math.abs(f.y - p.position.y) < 0.4) { p.position.y = f.y; (p as any).body.cut?.(); } };
const near = (p: Person, q: { x: number; z: number }): number => Math.hypot(p.position.x - q.x, p.position.z - q.z);
/** Somebody with a megaphone, whom nobody has ever seen: by the casting wall and in the yard of the weather department. Out here and with places in numbers, or whoever makes the list of words would have to go through every scene there is to know what is said. */
const WALL: any = { voice: 'man_gravel', radio: 'megaphone', at: new THREE.Vector3(-37, 3.1, -5), name: 'Megaphone' }, YARD: any = { voice: 'man_gravel', radio: 'megaphone', at: new THREE.Vector3(40.6, 3, -11.6), name: 'Megaphone' };
/** A thing that this spot keeps from take to take. */
const thing = (t: Take, name: string, id: string, at: THREE.Vector3): THREE.Object3D => (t.keep[name] ??= t.prop(id, { at: at.toArray() }));
/** Light where a film would put it: against the afternoon sun a room with a bulb in it is a black hole. It stays for as long as the spot plays. */
const light = (t: Take, o: object, at: THREE.Vector3, look?: THREE.Vector3): void => { if (t.keep.light) return; const l = (t.g as any).light.lamp({ bare: true, ...o, at, ...(look ? { look } : {}) }); t.g.scene.add(l); t.things.push(l); t.keep.light = l; };
/** Many small things in the air for as long as somebody wants them: rain out of a pipe, leaves before the wind. `flies` puts one of them where it is so many seconds after it came, and says whether it is still under way. */
const flurry = (t: Take, n: number, size: readonly [number, number, number], color: string, every: number, flies: (o: THREE.Object3D, age: number, chance: (k: number) => number) => boolean): { stop(): void } => {
  const g = t.g as any, look = new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), all = new THREE.InstancedMesh(new THREE.BoxGeometry(...size), look, n), o = new THREE.Object3D(), born = Array.from({ length: n }, (_, i) => g.time + (i / n) * every), seed = born.map(() => t.rng.next()); look.userData.surface = { noShadow: true }; all.frustumCulled = false; g.scene.add(all); t.things.push(all); let stopped = false, live = 1;
  g.run(function* () { yield () => { live = 0; for (let i = 0; i < n; i++) { const age = g.time - born[i]!, s = seed[i]!; o.position.set(0, -50, 0); o.rotation.set(0, 0, 0); if (age >= 0 && age < 90) { if (flies(o, age, (k) => (s * 9973 * (k + 1)) % 1)) live++; else { o.position.set(0, -50, 0); if (stopped) born[i] = -1e9; else { born[i] = g.time; seed[i] = t.rng.next(); live++; } } } o.updateMatrix(); all.setMatrixAt(i, o.matrix); } all.instanceMatrix.needsUpdate = true; return stopped && !live; }; g.world.remove(all); });
  return { stop() { stopped = true; const now = g.time; for (let i = 0; i < n; i++) if (born[i]! > now) born[i] = -1e9; } };
};
/** On the other side of the door, so far behind it. */
const beyond = (t: Take, far: number): THREE.Vector3 => { const d = t.with.door, n = d.frame.into.clone().setY(0).normalize(), p = d.position.clone().setY(t.spot.at.y), side = Math.sign((t.spot.at.x - p.x) * n.x + (t.spot.at.z - p.z) * n.z) || 1; return p.addScaledVector(n, -side * far); };

/** Drives a car straight ahead or straight back to a place in its own lane, and stops there. Not over people: it sounds its horn for whoever stands in its way, and if he will not go it stays where it is. */
const rolls = function* (t: Take, car: any, who: Person, to: THREE.Vector3, most = 4.5): Generator<any, void, any> {
  const g = t.g as any, h = (car.heading * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h), way = Math.sign((to.x - car.position.x) * fx + (to.z - car.position.z) * fz) || 1, z0 = car.heading; let honked = -9, waits = 0, last = g.time; car.parked = false; car.driver = who;
  yield () => {
    const p = car.position, left = ((to.x - p.x) * fx + (to.z - p.z) * fz) * way, v = car.speed * way, stop = 3.4 + (v * v) / 5, him = [g.player, ...g.people.all].some((q: any) => { if (q === who || q.riding || !q.position) return false; const x = q.position.x - p.x, z = q.position.z - p.z, a = (x * fx + z * fz) * way; return a > 1.5 && a < stop + 1.4 && Math.abs(x * fz - z * fx) < 1.35; });
    if (him && g.time > honked + 1.7 && v < 1.2) { honked = g.time; car.horn(0.35); } waits += him && v < 0.2 ? g.time - last : 0; last = g.time;
    const want = him ? 0 : Math.min(most, Math.sqrt(Math.max(0, 2.6 * left))), off = ((((z0 - car.heading) % 360) + 540) % 360) - 180, aside = (p.x - to.x) * fz - (p.z - to.z) * fx; const gas = v < want - 0.15 ? 0.34 : 0, stops = v > want + 0.25 ? 0.4 : left < 0.12 ? 1 : 0; car.reversing = way < 0; /* backwards the pedals change places */ car.controls = { steer: Math.max(-0.4, Math.min(0.4, (off * 0.03 + aside * 0.12) * way)), throttle: way < 0 ? stops : gas, brake: way < 0 ? gas : stops }; return (left < 0.15 && Math.abs(v) < 0.12) || waits > 3;
  };
  car.controls = { steer: 0, throttle: 0, brake: 1 }; yield 0.4; car.reversing = false; car.driver = null; car.parked = true;
};

// ---------------------------------------------------------------------------------------------- the street, where the sun is
/** Walks past like anybody, sees that somebody is filming, and comes past again, and again: every time a little more like somebody one ought to film. */
const FAMOUS: Scene = {
  title: 'He has seen the camera', moves: 'walk_cool walk_strut trip bow_grand', people: 1, cast: ['man_checked_shirt'], marks: [[0, -4.6]], most: 60, code: "joe.gait('strut'); joe.goTo([0, 5])",
  *play(t) {
    const { a } = t, one = t.at(0, -3.4), two = t.at(0, 2.4), sees = function* (from: number, long: number): Generator<any, void, any> { yield () => ahead(t, a) > from; a.lookAt(you(t)); yield long; a.lookAt(null); };
    let way = a.goTo(t.at(0, 3.4)); yield* sees(-1.1, 0.8); yield () => ahead(t, a) > 1.2 || way.done; a.stop(); yield 0.5; a.lookAt(you(t)); yield 0.9; a.lookAt(null); a.gait('rushed'); yield a.goTo(one);
    a.gait('cool'); way = a.goTo(two); yield* sees(-1.4, 1.1); yield way; a.gait('rushed'); yield a.goTo(one); a.gait('strut'); way = a.goTo(two); yield* sees(-2.9, 1.7); yield () => ahead(t, a) > -1.5 || way.done; const over = a.act('trip'); yield 0.5; a.gait(null); yield over; yield 0.3; a.lookAt(you(t)); yield a.face(you(t).position); yield 0.7; yield a.act('bow_grand'); a.lookAt(null);
  },
};
/** Two come towards each other, and both step aside to the same side. Three times. There is only one way out. */
const PAVEMENT: Scene = {
  title: 'Excuse me', moves: 'whirl_round step_sideways chuckle', people: 2, cast: [null, 'woman_brown_jacket'], marks: [[0, -4.6], [0, 4.6, 180]], code: "yield joe.act('whirl_round', { with: june })",
  *play(t) {
    const { a, b } = t, x = a.goTo(t.at(0, -0.62), { near: 0.1 }); yield b.goTo(t.at(0, 0.62), { near: 0.1 }); yield x; a.lookAt(b); b.lookAt(a);
    for (const side of [0.42, -0.42, 0.42]) { const p = a.goTo(t.at(side, -0.62), { facing: b, near: 0.1, speed: 1.3 } as any); yield 0.12; const q = b.goTo(t.at(side, 0.62), { facing: a, near: 0.1, speed: 1.3 } as any); yield () => p.done && q.done; }
    yield 0.25; b.act('chuckle'); yield 1.5; yield a.act('whirl_round', { with: b }); a.lookAt(null); b.lookAt(null); const p = a.goTo(t.at(0, 4.6)); yield b.goTo(t.at(0, -4.6)); yield p;
  },
};
/** She carries a suitcase, and he will not have it. */
const LET_ME: Scene = {
  title: 'Let me', moves: 'carry_heavy_suitcase carry_suitcase put_down_suitcase lift_suitcase aching_back', people: 2, cast: [null, 'woman_brown_jacket'], marks: [[0.1, 4.4, 180], [0, -4.8]], most: 60,
  ready(t) { const o = thing(t, 'bag', 'suitcase', t.at(-0.3, -4.8)); t.b.hold(o); },
  *play(t) {
    const { a, b } = t, bag = t.keep.bag; b.gait('suitcase'); const x = b.goTo(t.at(0, -1.6), { near: 0.15 }); yield 1.1; const y = a.goTo(t.at(0.1, -0.2), { near: 0.15 }); a.lookAt(b); yield x; b.gait(null); yield b.act('put_down_suitcase'); b.act('wipe_brow'); yield y; b.lookAt(a); yield 0.4; yield a.say('Let me.');
    b.goTo(t.at(0.95, -1.5), { facing: a } as any); yield a.act('lift_suitcase', { on: bag }); a.lookAt(null); a.gait('heavy_suitcase'); const go = a.goTo(t.at(0, 1.6), { near: 0.2 }); yield 1.6; b.lookAt(a); b.goTo(t.at(0.75, 0.6)); yield go; a.gait(null); yield a.act('put_down_suitcase'); a.act('aching_back'); yield 1.6;
    yield b.act('lift_suitcase', { on: bag }); b.lookAt(null); b.gait('suitcase'); const off = b.goTo(t.at(0, 5.4)); yield 1; a.lookAt(b); yield 1.4; a.lookAt(you(t)); yield 0.5; yield a.act('shrug'); a.lookAt(null); yield off;
  },
};

/** The hotel is six feet deep, and yet one gets anywhere with it. */
const LIFT: Scene = {
  title: 'Going up', moves: 'carry_suitcase use look_up thumbs_up', people: 3, cast: ['man_denim_jacket', 'woman_long_hair', 'man_heavy_coat'], marks: [[3.9, -0.6, 90], [-0.75, 2.45, 180], [0.75, 2.5, 180]], most: 60, code: "joe.act('look_up', { seconds: 3 })",
  ready(t) { const d = t.with.door; d.locked = false; if (d.angle > 1) d.close(0.4); t.a.hold(thing(t, 'bag', 'suitcase', t.at(3.6, -0.6))); light(t, { kind: 'bulb', lm: 190000, kelvin: 3300, radius: 0.12 }, beyond(t, 0.55).setY(t.spot.at.y + 2.3)); },
  *play(t) {
    const { a, b, c } = t, d = t.with.door, g = t.g as any, up = t.at(0, 0.9, 2.5), out = t.at(0, -1.6, 2.4); a.gait('suitcase'); yield a.goTo(t.at(0.42, 0.3), { near: 0.12 }); a.gait(null); yield a.face(t.turn(-6)); yield a.act('use'); a.lookAt(up); yield 2.2; g.sound.play('elevator', { at: d }); yield 1.4; yield d.open(1.1); a.lookAt(b); yield 0.7; a.lookAt(null);
    yield a.goTo(t.at(0, 2.3), { near: 0.12 }); yield a.face(t.turn(180)); b.lookAt(out); a.lookAt(out); c.lookAt(out); yield 0.5; yield d.close(1.1); yield 2.6; g.sound.play('elevator', { at: d }); yield 1.4; yield d.open(1.1); for (const p of [a, b, c]) p.lookAt(null); yield 0.4;
    a.gait('suitcase'); const x = a.goTo(t.at(0.4, -1.1)); yield 1.4; const y = b.goTo(t.at(-3.6, -0.4)); yield 1.3; const z = c.goTo(t.at(4.2, -0.3)); yield x; a.gait(null); a.act('look_up', { seconds: 1.6 }); yield 1.8; a.lookAt(you(t)); yield 0.3; yield a.act('thumbs_up'); a.lookAt(null); yield y; yield z;
  },
};
/** She has been told to lean on a wall. There are many ways to do it. */
const CASUAL: Scene = {
  title: 'More casual', moves: 'lean arms_folded hands_in_pockets tip_back', people: 1, cast: ['woman_brown_jacket'], marks: [[0.45, -0.1]], most: 50,
  *play(t) {
    const { a } = t; yield (t.g as any).sound.speak('Lean on the wall, please.', WALL); const l = a.act('lean', { seconds: 40 }); yield 2.2; a.lookAt(you(t)); yield 0.8; yield (t.g as any).sound.speak('More casual.', WALL); a.lookAt(null); a.act('arms_folded', { seconds: 30 }); yield 1.8; a.lookAt(you(t)); yield 0.5; yield (t.g as any).sound.speak('More.', WALL); a.lookAt(null); a.act('hands_in_pockets', { seconds: 30 }); yield 1.7; a.lookAt(you(t)); yield 0.6; yield (t.g as any).sound.speak('Perfect. And now without the wall.', WALL); void l;
    yield 0.9; a.lookAt(null); a.stop(); yield a.goTo(t.at(0.2, 0.7), { near: 0.12 }); yield a.face(t.turn(0)); a.lookAt(you(t)); yield 0.6; yield a.act('tip_back'); yield 1.1; a.lookAt(null);
  },
};
/** He only stops to tie his shoe. */
const LINE: Scene = {
  title: 'There is a line', moves: 'tie_shoe lean_and_look look_at_watch wait', people: 3, cast: ['man_checked_shirt', 'woman_wool_coat', 'man_heavy_coat'], marks: [[4.6, -0.4, 90], [-5.2, -0.6, -90], [-6.6, -0.4, -90]], most: 50,
  *play(t) {
    const { a, b, c } = t; const x = b.goTo(t.at(-0.95, -0.42), { near: 0.12 }); const y = c.goTo(t.at(-1.95, -0.72), { near: 0.12 }); yield a.goTo(t.at(0.05, -0.05), { near: 0.12 }); yield a.face(t.turn(0)); const tie = a.act('tie_shoe'); yield x; b.face(t.turn(68)); yield y; c.face(t.turn(72)); yield tie; yield 0.3;
    a.lookAt(b); yield 0.6; yield a.face(b.position); a.lookAt(c); yield 1.1; b.lookAt(a); yield 0.4; b.lookAt(null); a.lookAt(null); yield a.face(t.turn(0)); a.lookAt(place(t.with.window).setY(t.spot.at.y + 1.5)); yield 1.5; yield a.act('look_at_watch'); a.act('wait', { seconds: 6 }); yield 0.7; yield c.act('lean_and_look'); b.act('look_at_watch'); yield 2; c.act('wait', { seconds: 4 }); yield 2;
  },
};
/** One runs, one runs after him. There is a wall. */
const CHASE: Scene = {
  title: 'A pause in the chase', moves: 'climb_fence run catch_breath thumbs_up arm_round', people: 2, cast: ['man_hoodie', 'police_patrol'], marks: [[0.35, -7.4], [0.1, -9.4]], most: 60, code: "yield joe.act('climb_fence', { on: wall })",
  ready(t) { light(t, { kind: 'spot', lm: 260000, kelvin: 5400, angle: 62, soft: 0.8, radius: 0.25 }, t.at(-1.2, -5.4, 3.7), t.at(0.4, 0.8, 0.9)); },
  *play(t) {
    const { a, b } = t, { fence } = t.with, over = a.act('climb_fence', { on: fence }); yield 0.9; const x = b.goTo(t.at(0.75, -0.5), { run: true, near: 0.2 }); yield x; b.lookAt(place(t.with.top)); yield 0.9; yield over; b.lookAt(null); b.act('catch_breath', { seconds: 9 }); yield 3; void 0;
    yield a.act('climb_fence', { on: fence }); yield 0.2; const q = a.goTo(t.at(0.15, -1.35), { near: 0.2 }); b.lookAt(a); yield 0.5; b.stop(); yield q; yield a.face(b.position); a.lookAt(b); yield b.face(a.position); yield a.say('You all right?'); yield b.act('thumbs_up'); yield 0.2; yield b.say('Once more?'); yield a.act('nod'); a.lookAt(null); b.lookAt(null); yield b.act('arm_round', { with: a, to: t.at(0.3, -6.4) });
  },
};
/** Somebody has thrown away the best film they ever made. Nobody must know that she knows. */
const REEL: Scene = {
  title: 'Reel four', moves: 'glance_about pick_up examine hush walk_proud', people: 1, cast: ['woman_skirt_suit'], marks: [[-2.6, -0.9, 60]], most: 50,
  ready(t) { const o = thing(t, 'reel', 'film_reel', t.at(0, 1.35, 1.0)); if (!(o as any).parent?.isScene) t.a.hold(null, 'right'); t.g.scene.add(o); o.position.copy(t.at(0.05, 1.3, 1.12)); o.rotation.set(0.5, 0.4, 0); light(t, { kind: 'spot', lm: 170000, kelvin: 5200, angle: 58, soft: 0.8, radius: 0.25 }, t.at(3.7, -1.7, 3.5), t.at(-0.4, 0.4, 1)); },
  *play(t) {
    const { a } = t; yield a.goTo(t.at(0, 0.04), { near: 0.12 }); a.act('glance_about', { seconds: 2.6 }); yield 2.7; yield a.act('pick_up', { on: t.keep.reel }); yield a.act('examine'); a.lookAt(you(t)); yield 0.7; yield a.face(you(t).position); yield a.act('hush'); yield 0.2; yield a.say('You have not seen me.'); yield 0.3; a.lookAt(null); a.gait('proud'); yield a.goTo(t.at(-2.6, -0.9), { near: 0.25 });
  },
};
/** He has come to see the sights, and they are all up there. */
const TOURIST: Scene = {
  title: 'Mind the lamp', moves: 'walk_looking_up hit_head no_harm', people: 2, cast: ['man_checked_shirt', 'police_patrol'], marks: [[-2.9, -0.35, -100], [1.5, -0.95, 20]], most: 40, code: "joe.gait('looking_up'); joe.goTo([0, 3])",
  *play(t) {
    const { a, b } = t, post = place(t.with.post), side = post.clone().sub(a.position).setY(0).normalize(), on = V(-side.z, 0, side.x), face = (t.keep.face ??= new THREE.Object3D()) as THREE.Object3D; face.position.copy(post).setY(t.spot.at.y + 1.68); face.updateMatrixWorld(); a.gait('looking_up'); const way = a.goTo(post, { near: 0.33, speed: 0.75 }); yield () => way.done || near(a, post) < 0.42; const hit = a.act('hit_head'); (t.g as any).sound.contact('hit', 'metal', post.clone().setY(t.spot.at.y + 1.6), 0.7); a.gait(null); yield 0.35; b.lookAt(a); yield hit; a.lookAt(face); yield a.face(post); yield 0.4; a.act('no_harm'); yield a.say('Oh. I beg your pardon.'); yield 0.3; a.gait('looking_up'); a.lookAt(null); yield a.goTo(post.clone().addScaledVector(side, 0.3).addScaledVector(on, 0.75), { speed: 0.9 }); const off = a.goTo(post.clone().addScaledVector(side, 2.6), { speed: 0.75 }); yield 0.9; a.lookAt(face); yield 0.9; a.lookAt(null); b.lookAt(face); yield 1; b.lookAt(null); yield off; a.gait(null);
  },
};
/** He is on his way home from the bar, and there is nothing the matter with him. Nothing at all. */
const SOBER: Scene = {
  title: 'Good evening, officer', moves: 'walk_sober walk_drunk straighten_tie casual_salute lose_balance', people: 2, cast: ['man_checked_shirt', 'police_patrol'], marks: [[-3.3, -0.2, -100], [0.4, -0.95, 10]], most: 60, code: "joe.gait('sober'); joe.goTo([0, 5])",
  *play(t) {
    const { a, b } = t, h = (t.spot.facing * Math.PI) / 180, left = (): number => -(Math.cos(h) * (a.position.x - t.spot.at.x) + Math.sin(h) * (a.position.z - t.spot.at.z)); a.gait('drunk'); let way = a.goTo(t.at(-1.3, -0.05), { near: 0.2 }); yield () => left() > -2 || way.done; b.lookAt(a); yield way; a.lookAt(b); yield 0.6; a.act('straighten_tie'); a.gait(null); yield 2.2;
    a.lookAt(null); a.gait('sober'); way = a.goTo(t.at(1.6, -0.02), { near: 0.2 }); yield () => left() > -0.45 || way.done; a.lookAt(b); a.act('casual_salute'); yield a.say('Good evening, officer.'); a.lookAt(null); yield () => left() > 1.2 || way.done; b.lookAt(null); yield way; yield 0.25; const lost = a.act('lose_balance'); yield 1; b.lookAt(a); yield b.face(a.position); yield lost; a.lookAt(b); yield 0.2; a.act('casual_salute'); yield 1.4;
    a.lookAt(null); a.goTo(t.at(4.6, -0.2)); yield 1.5; yield b.act('shake_head'); b.lookAt(you(t)); yield 1; b.lookAt(null);
  },
};
/** There is a spot on the glass, and it is on the other side. */
const GLASS: Scene = {
  title: 'Both sides of the glass', moves: 'wipe_window look_closely knock point_at thumbs_up read_paper', people: 2, cast: ['grandfather', 'woman_cardigan'], marks: [[-0.55, 0.0], [0.45, 1.75, 180]], most: 60, code: "yield joe.act('wipe_window', { on: window })",
  *play(t) {
    const { a, b } = t, pane = t.with.window as THREE.Object3D, spot = t.at(-0.15, 0.86, 1.42), back = (t.keep.back ??= Object.assign(new THREE.Object3D(), { userData: { size: pane.userData.size } })) as THREE.Object3D; back.position.copy(pane.position).add(V(0, 0, -0.08)); back.rotation.y = pane.rotation.y + Math.PI; back.updateMatrixWorld(true);
    b.act('read_paper', { seconds: 60 }); yield a.act('wipe_window', { on: pane, seconds: 3.4 }); a.lookAt(spot); yield a.act('look_closely', { seconds: 2.2 }); yield a.act('wipe_window', { on: pane, seconds: 2.4 }); yield 0.3; yield a.act('knock', { on: pane }); b.lookAt(a); a.lookAt(b); yield 0.7; yield a.pointAt(spot, { seconds: 1.4 });
    b.stop(); b.lookAt(spot); yield b.goTo(t.at(0.22, 1.5), { near: 0.1 }); yield 0.4; const x = b.act('wipe_window', { on: back }); yield 1.1; a.lookAt(b); const y = a.act('wipe_window', { on: pane }); yield x; yield y; b.lookAt(a); a.lookAt(b); yield 0.4; const z = a.act('thumbs_up'); yield 0.6; yield b.act('thumbs_up'); yield z; a.lookAt(null); b.lookAt(null);
  },
};
/** He has had enough. He has not had enough. */
const FORGOT: Scene = {
  title: 'You forgot something', moves: 'walk_drunk sway_drunk hand_over bow_grand open_door close_door', people: 2, cast: ['man_heavy_coat', 'woman_wool_coat'], marks: [[0, 2.6, 180], [-0.3, 3.6, 180]], most: 60, code: "yield june.act('hand_over', { with: joe })",
  ready(t) { const d = t.with.door; if (!d) return; d.locked = false; if (d.angle > 1) d.close(0.4); const o = thing(t, 'umbrella', 'umbrella', t.at(0.9, 2.6)); (o as any).userData.work?.(0); for (const p of [t.a, t.b]) { p.hold(null, 'right'); p.hold(null, 'left'); } t.b.hold(o, 'left'); },
  *play(t) {
    const { a, b } = t, d = t.with.door; if (!d) return; a.gait('drunk'); yield a.goTo(t.at(0.35, -0.5), { near: 0.3 }); a.gait(null); a.act('sway_drunk'); yield 1.2; const x = b.goTo(t.at(0.1, 0.55), { near: 0.2 }); yield x; b.lookAt(a); yield b.say('You forgot something.'); a.stop(); yield b.act('hand_over', { with: a }); yield 0.2; yield a.act('bow_grand');
    b.goTo(t.at(-0.9, 0.2), { facing: a } as any); yield 0.5; a.gait('drunk'); const back = a.goTo(t.mark(0).at, { shuts: true }); yield 2.6; b.lookAt(d.position); yield back; a.gait(null); b.lookAt(you(t)); yield 0.8; yield b.act('shrug'); b.lookAt(null);
  },
};
/** Somebody is round the corner. Now they are two. */
const SPIES: Scene = {
  title: 'What are we looking at?', moves: 'peek tiptoe lean_and_look gasp hush', people: 2, cast: ['man_denim_jacket', 'woman_brown_jacket'], marks: [[0, 0], [2.4, -4.0, 20]], most: 40, code: "yield joe.act('peek')",
  *play(t) {
    const { a, b } = t, there = place(t.with.beyond).setY(1.4); const first = a.act('peek'); yield 1.4; b.lookAt(a); yield 0.6; b.gait('tiptoe'); const x = b.goTo(t.at(0.35, -0.95), { near: 0.12 }); yield first; const again = a.act('peek'); yield x; b.gait(null); b.lookAt(there); const l = b.act('lean_and_look'); yield again; yield l; yield 0.4;
    b.say('What are we looking at?'); yield 0.5; yield a.act('gasp'); a.lookAt(b); yield 0.4; yield a.act('hush'); yield 0.3; a.lookAt(there); b.lookAt(there); yield a.act('peek'); a.lookAt(you(t)); b.lookAt(you(t)); yield 0.6; yield a.act('hush'); a.lookAt(null); b.lookAt(null);
  },
};

/** Something has been in his shoe all morning. */
const STONE: Scene = {
  title: 'Something in his shoe', moves: 'hop_on_one_leg stone_in_shoe pick_up_quick examine shrug_big', people: 1, cast: ['man_denim_jacket'], marks: [[2.7, -2.7, 50]], most: 50, code: "yield joe.act('hop_on_one_leg'); yield joe.act('stone_in_shoe')",
  ready(t) { const o = thing(t, 'ball', 'golf_ball', t.at(0, -1.2)); t.a.hold(null, 'right'); t.g.scene.add(o); o.visible = false; },
  *play(t) {
    const { a } = t; yield a.act('hop_on_one_leg'); yield a.goTo(t.at(0.55, -0.75), { near: 0.2 }); a.lookAt(t.at(0.5, -0.4, 0)); yield a.act('stone_in_shoe'); const o = t.keep.ball as THREE.Object3D, h = (a.heading * Math.PI) / 180, p = a.position.clone().add(V(Math.sin(h) * 0.7, 0.022, -Math.cos(h) * 0.7)); t.g.scene.add(o); o.position.copy(p); o.rotation.set(0, 0, 0); o.visible = true; a.lookAt(p); yield 0.9;
    yield a.act('pick_up_quick', { on: o }); yield a.act('examine'); yield a.face(you(t).position); a.lookAt(you(t)); yield 0.7; yield a.act('shrug_big'); a.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the street, where the shade is
/** Line 9 comes when it comes. */
const TUESDAY: Scene = {
  title: 'Since Tuesday', moves: 'watch_stopped run_tired catch_breath relief read_paper sit', people: 2, cast: ['grandfather', 'woman_cardigan'], marks: [[0.8, -0.3], [-6.2, 0.3, 90]], most: 60, code: "yield joe.act('watch_stopped')",
  *play(t) {
    const { a, b } = t, { seat, seat2 } = t.with; yield a.sit(seat); a.act('read_paper', { seconds: 40 }); yield 0.8; b.gait('run_tired'); yield b.goTo(t.at(-1.1, 0.1), { run: true, near: 0.2 }); b.gait(null); b.act('catch_breath', { seconds: 2.2 }); yield 2.6; b.lookAt(a); a.lookAt(b); yield b.say('Has it gone?'); yield 0.3; yield a.say('Not since I have been here.'); yield b.act('relief');
    yield b.sit(seat2); a.lookAt(null); b.lookAt(null); yield 1.6; b.lookAt(a); yield b.say('And how long is that?'); a.act('watch_stopped'); yield 3.2; a.lookAt(b); yield a.say('Tuesday.'); a.lookAt(null); b.lookAt(null); yield 1.2; const road = place(t.with.from).setY(1.5); b.lookAt(road); yield 0.5; a.lookAt(road); yield 2.4; a.lookAt(null); b.lookAt(null);
  },
};
/** He has lost something, and somebody is after him. */
const DROPPED: Scene = {
  title: 'You dropped this', moves: 'walk_followed pick_up_quick run_panicked surrender pat_pockets hand_over relief', people: 2, cast: ['man_denim_jacket', 'man_heavy_coat'], marks: [[0, 4.3, 180], [0.5, 1.9, 80]], most: 60, code: "joe.gait('followed'); joe.goTo([0, 6])",
  ready(t) { const o = thing(t, 'wallet', 'wallet', t.at(0.05, 4)); for (const p of [t.a, t.b]) { p.hold(null, 'right'); p.hold(null, 'left'); } t.g.scene.add(o); o.position.copy(t.at(-0.1, 1.35, 0.02)); o.rotation.set(0, 0.6, 0); o.visible = false; },
  *play(t) {
    const { a, b } = t, o = t.keep.wallet as THREE.Object3D, far = t.at(0, -4.6); let way = a.goTo(t.at(0, -1.0), { near: 0.2 }); b.lookAt(a); yield () => ahead(t, a) < 1.1 || way.done; o.visible = true; (t.g as any).sound.contact('drop', 'cloth', o.position, 0.5); b.lookAt(o); yield 0.6; yield b.act('pick_up_quick', { on: o }); b.lookAt(a); yield way;
    const come = b.goTo(t.at(0.05, 0.4), { near: 0.2, speed: 1.6 }); yield 0.5; a.lookAt(b); yield 0.6; a.lookAt(null); a.gait('followed'); way = a.goTo(t.at(0, -2.4)); yield come; b.goTo(t.at(0.05, -0.35), { near: 0.2, speed: 1.6 }); yield 0.5; a.lookAt(b); yield 0.5; a.lookAt(null); a.gait('panic'); way = a.goTo(far, { run: true }); yield 1.1;
    b.lookAt(o); yield 0.6; b.lookAt(you(t)); yield 0.3; b.act('shrug'); yield way; a.gait('nervous'); yield 0.5; b.lookAt(a); yield a.goTo(t.at(0, -1.45), { near: 0.15, speed: 1.1 }); a.gait(null); a.face(b.position); a.lookAt(b); a.act('surrender'); yield b.face(a.position); yield 0.7; yield b.say('You dropped this.'); yield 0.3; a.stop(); a.lookAt(o); yield a.act('pat_pockets');
    yield b.act('hand_over', { with: a }); a.lookAt(b); yield a.act('relief'); a.lookAt(null); b.lookAt(null);
  },
};
/** Two who want something, at so much an hour. */
const DUCKS: Scene = {
  title: 'More ducks', moves: 'protest nod', people: 2, cast: ['man_denim_jacket', 'man_heavy_coat'], marks: [[0.05, 4.2, 180], [0.05, -4.4, 0]], most: 60, code: "joe.act('protest', { seconds: 9 }); joe.goTo([0, 5])",
  ready(t) { const more = (t.keep.more ??= t.prop('protest_sign', { at: t.at(0, 4).toArray(), words: 'MORE DUCKS' })), less = (t.keep.less ??= t.prop('protest_sign', { at: t.at(0, -4.2).toArray(), words: 'FEWER DUCKS' })); for (const p of [t.a, t.b]) { p.hold(null, 'right'); p.hold(null, 'left'); } t.a.hold(more); t.b.hold(less); },
  *play(t) {
    const { a, b } = t, { more, less } = t.keep, all = [a, b], up = (): void => { for (const p of all) p.act('protest', { seconds: 30 }); }; up(); const x = a.goTo(t.at(0.05, 0.7), { near: 0.12 }); yield b.goTo(t.at(0.05, -0.7), { near: 0.12 }); yield x; for (const p of all) p.stop(); a.lookAt(less); b.lookAt(more); yield 1.6; const f = a.face(you(t).position); yield b.face(you(t).position); yield f; for (const p of all) p.lookAt(you(t)); up(); yield 2.6; for (const p of all) p.stop();
    a.lookAt(more); yield 0.9; a.lookAt(less); yield 1; a.lookAt(b); b.lookAt(a); yield 0.4; yield a.say('Are we for it or against it?'); yield 0.7; yield b.say('Until six.'); yield 0.5; yield a.act('nod'); for (const p of all) p.lookAt(null); up(); const y = a.goTo(t.at(0.35, -5.4)); yield 0.5; yield b.goTo(t.at(-0.35, -5.6)); yield y;
  },
};
/** It rings, and nobody is there but him. And you. */
const FOR_YOU: Scene = {
  title: 'He can wait', moves: 'phone_listen use shrug', people: 1, cast: ['man_checked_shirt'], marks: [[4.4, -0.4, 90]], most: 50, code: "yield joe.act('phone_listen', { seconds: 4 })",
  *play(t) {
    const { a } = t, box = place(t.with.phone), ear = t.at(0.05, 0.36), way = a.goTo(t.at(-3.4, -0.4)); yield () => near(a, box) < 3.2 || way.done; const ring = (t.g as any).sound.play('phone_ring_old', { at: box }); try { yield () => near(a, box) < 1.5 || way.done; a.lookAt(box); yield 0.4; a.stop(); yield 1.2; a.lookAt(you(t)); yield 1.1; a.lookAt(box); yield 0.4; yield a.goTo(ear, { near: 0.12 }); yield a.face(t.turn(0)); a.act('use'); yield 0.55; } finally { ring.stop(0.05); }
    a.hold('handset', 'right'); a.act('phone_listen', { seconds: 30 }); yield 2.6; a.lookAt(you(t)); yield 1; a.stop(); yield a.face(you(t).position); const to = you(t).position.clone().sub(a.position).setY(0).normalize(); a.reach(a.position.clone().addScaledVector(to, 0.62).setY(t.spot.at.y + 1.28), 'right'); yield 0.6; yield a.say('It is for you.'); yield 2.6; a.reach(null, 'right'); yield 0.25; a.act('phone_listen', { seconds: 30 }); yield 1.7; yield a.say('He says he can wait.'); a.stop(); a.lookAt(null); yield a.face(t.turn(0)); a.act('use'); yield 0.55; a.hold(null, 'right'); yield 0.5; a.lookAt(you(t)); yield 0.7; yield a.act('shrug'); a.lookAt(null);
  },
};
/** One does a good deed. Nobody has asked her. */
const GOOD_DEED: Scene = {
  title: 'A good deed', moves: 'lead_by_arm look_both_ways walk_rushed scratch_head', people: 2, cast: ['man_denim_jacket', 'woman_wool_coat'], marks: [[3.8, -5.0, -90], [-0.2, -4.6]], most: 70,
  ready(t) { for (const p of [t.a, t.b]) onto(t, p); if (!t.b.holding('right')) t.b.hold('walking_stick'); },
  *play(t) {
    const { a, b } = t, over = t.at(0, 4.1); b.act('look_both_ways'); yield a.goTo(t.at(0.9, -4.6), { near: 0.2 }); a.lookAt(b); b.lookAt(a); yield 0.4; yield a.say('Allow me.'); yield a.act('lead_by_arm', { with: b, to: over }); b.lookAt(a); a.lookAt(b); yield 0.4; const n = a.act('thumbs_up'); yield 0.9; b.lookAt(t.at(0, -4.6, 1.2)); yield 0.7; void n;
    b.gait('rushed'); yield b.goTo(t.at(-0.1, -1.9), { near: 0.2 }); a.lookAt(b); b.lookAt(a); yield b.face(a.position); yield b.say('I was waiting for the bus.'); /* in the sun: over there nobody would see her say it */ yield 0.3; b.lookAt(null); const x = b.goTo(t.at(-0.2, -4.6), { near: 0.2 }); yield 0.3; yield a.goTo(t.at(0.3, -0.7), { near: 0.2 }); yield a.act('scratch_head'); yield x; b.gait(null); a.lookAt(null);
  },
};
/** She lets him go first. He lets her go first. In the end each of them is where the other one was, and they are no further. */
const NO_YOU: Scene = {
  title: 'No, after you', moves: 'after_you look_both_ways no_harm arms_folded who_me get_in get_out wave', people: 2, cast: [null, 'woman_wool_coat'], marks: [[-4.7, 0.3], [2.6, -4.6, -90]], most: 80, code: "june.act('after_you')",
  ready(t) { const { car } = t.with, h = (t.keep.home ??= { at: car.position.clone(), facing: car.heading }); if (car.position.distanceTo(h.at) > 0.2) car.place(h.at, h.facing); onto(t, t.b); },
  *play(t) {
    const { a, b } = t, { car } = t.with, h = t.keep.home, f = (h.facing * Math.PI) / 180, on = (m: number) => h.at.clone().add(V(Math.sin(f) * m, 0, -Math.cos(f) * m)), kerb = t.at(0.2, -3.95), step = t.at(0.2, -2.7), quick = { brisk: 1.35 };
    const sits = a.ride(car, 'driver', quick); yield 1.3; yield b.goTo(kerb, { near: 0.12 }); b.act('look_both_ways'); yield sits; a.lookAt(b); b.lookAt(a); yield* rolls(t, car, a, on(0.9), 2);
    b.act('after_you'); yield 1.5; a.act('after_you'); car.horn(0.12); yield 1; const x = b.goTo(step, { near: 0.12 }); yield* rolls(t, car, a, on(1.7), 2); yield x; b.act('no_harm'); yield 0.4;
    b.act('arms_folded', { seconds: 20 }); yield a.ride(null as any, 'driver', { ...quick, shuts: false }); a.lookAt(b); yield a.goTo(t.at(-2.5, -1.35), { facing: b, near: 0.15 }); a.act('after_you'); yield 1; a.lookAt(car.object); b.lookAt(car.object); yield 0.5; const me = b.act('who_me'); yield 1; a.lookAt(b); b.lookAt(a); yield me; b.lookAt(you(t)); yield 0.6; b.lookAt(null);
    const in_ = b.ride(car, 'driver', quick); yield 1.6; a.lookAt(b); yield in_; car.horn(0.16); b.lookAt(a); yield 0.3; a.act('wave'); yield 0.3; a.lookAt(null); yield a.goTo(t.at(-0.4, -4.5), { near: 0.15 }); a.lookAt(car.object); yield a.face(car.position); a.act('after_you'); yield 0.5; yield* rolls(t, car, b, h.at, 2.4); a.lookAt(b); yield b.ride(null as any, 'driver', quick); b.lookAt(a); b.act('after_you'); yield 2; a.lookAt(null); b.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- the street, once more
/** She weeps on the steps of a house that is none. Somebody cannot walk past. */
const TEARS: Scene = {
  title: 'How was that?', moves: 'sob sit pat_pockets wipe_tears clap', people: 2, cast: ['man_checked_shirt', 'woman_skirt_suit'], marks: [[4.6, 0.6, 90], [0.1, -0.4]], most: 70, code: "joe.sit(steps); joe.act('sob', { seconds: 10 })",
  ready(t) { const o = thing(t, 'cloth', 'handkerchief', t.at(4, 0.6)); for (const p of [t.a, t.b]) { p.hold(null, 'right'); p.hold(null, 'left'); } t.g.scene.add(o); o.visible = false; },
  *play(t) {
    const { a, b } = t, o = t.keep.cloth as THREE.Object3D; yield b.sit(t.with.seat); b.act('sob', { seconds: 60 }); yield 0.4; const way = a.goTo(t.at(-3.6, 0.6)); yield () => near(a, b.position) < 2.6 || way.done; a.lookAt(b); yield () => a.position.distanceTo(t.at(-1.2, 0.6)) < 0.6 || way.done; a.stop(); a.lookAt(null); yield 0.9; a.lookAt(b); yield 0.7;
    yield a.goTo(t.at(-0.42, -0.42), { near: 0.12 }); yield a.face(b.position); yield 0.3; yield a.act('pat_pockets'); o.visible = true; a.hold(o, 'right'); yield 0.5; b.lookAt(a); b.act('sigh'); yield 1.5; yield a.handTo(b); yield b.act('wipe_tears'); yield 0.5; b.lookAt(a); yield b.say('How was that?'); yield 1.1; a.act('clap', { seconds: 2 }); yield 1.2; b.act('sit_dust_off'); yield 1.4; b.lookAt(null); a.lookAt(null);
  },
};
/** The young lady does not dance. */
const NOT_ME: Scene = {
  title: 'I do not dance', moves: 'dance_groove dance_shy arms_folded clap applaud', people: 2, cast: ['woman_brown_jacket', 'woman_long_hair'], marks: [[0.55, 0.1, -8], [-0.6, 0, 10]], most: 50, code: "joe.act('dance_groove', { seconds: 8 })",
  *play(t) {
    const { a, b } = t, floor = t.at(0, 4.5, 1.2); a.lookAt(floor); b.lookAt(floor); a.act('arms_folded', { seconds: 40 }); b.act('clap', { seconds: 12 }); yield 2.4; a.act('dance_shy', { seconds: 3.4 }); yield 1.4; b.lookAt(a); yield 0.8; a.stop(); a.act('arms_folded', { seconds: 30 }); a.lookAt(t.at(3, 2, 4)); yield 1.7; b.lookAt(floor); yield 0.9; a.lookAt(floor); yield 0.4; a.act('dance_shy', { seconds: 2.2 }); yield 2;
    a.act('dance_groove', { seconds: 9 }); yield 1.6; b.stop(); b.lookAt(a); yield b.face(a.position); yield 2.2; a.lookAt(b); yield 0.35; a.stop(); a.act('arms_folded', { seconds: 12 }); a.lookAt(t.at(3, 2, 4)); yield 1.2; yield b.act('applaud', { seconds: 2.6 }); a.lookAt(null); b.lookAt(null);
  },
};
/** The box takes her coin and keeps its paper. He knows where to hit it. */
const THE_RIGHT_PLACE: Scene = {
  title: 'One has to know where', moves: 'kick_low use throw_up_hands pick_up nod shrug', people: 2, cast: ['woman_skirt_suit', 'man_balding'], marks: [[0.2, -0.3], [-4.4, -0.3, -90]], most: 60, code: "yield joe.act('kick_low')",
  ready(t) { const o = thing(t, 'paper', 'newspaper_folded', t.at(0.2, 0.62, 1.2)); t.b.hold(null, 'right'); t.b.hold(null, 'left'); t.g.scene.add(o); o.position.copy(t.at(0.2, 0.66, 1.21)); o.rotation.set(0, 0.2, 0); o.visible = false; },
  *play(t) {
    const { a, b } = t, g = t.g as any, box = place(t.with.box), front = t.at(0.2, -0.02), o = t.keep.paper as THREE.Object3D, slap = function* (p: Person): Generator<any, void, any> { p.reach(t.at(0.12, 0.5, 1.62), 'right'); yield 0.45; p.reach(t.at(0.12, 0.6, 1.2), 'right'); yield 0.2; g.sound.contact('hit', 'metal', box.clone().setY(t.spot.at.y + 1.2), 0.75); yield 0.12; p.reach(null, 'right'); yield 0.4; };
    yield a.goTo(front, { near: 0.12 }); yield a.face(box); a.lookAt(box); yield a.act('use'); g.sound.play('coins', { at: box }); yield 0.9; yield a.act('use'); yield 0.5; const come = b.goTo(t.at(-1.25, -0.25), { near: 0.2 }); yield a.act('kick_low'); yield 0.3; yield a.act('throw_up_hands'); yield come; b.lookAt(a); a.lookAt(b); yield 0.4; yield b.say('May I?'); a.goTo(t.at(1.15, -0.25), { facing: box, near: 0.12 } as any); yield 0.7;
    yield b.goTo(front, { near: 0.12 }); yield b.face(box); b.lookAt(box); a.lookAt(box); yield 0.3; yield* slap(b); o.visible = true; yield 0.4; yield b.act('pick_up', { on: o }); b.lookAt(a); yield 0.3; yield b.act('nod'); b.lookAt(null); b.goTo(t.at(4.8, -0.3)); yield 1.4; yield a.goTo(front, { near: 0.12 }); yield a.face(box); yield 0.3; yield* slap(a); yield 1; a.lookAt(you(t)); yield 0.4; yield a.act('shrug'); a.lookAt(null);
  },
};

/** She wants to go to the hotel. So does he, he has just come from there. */
const TAXI: Scene = {
  title: 'To the hotel, please', moves: 'hail_taxi get_in_back get_out_back get_in wave', people: 2, cast: ['woman_long_hair', 'man_balding'], marks: [[0, 0.1, 60], [-15.2, -8.0, 160]], most: 95, code: "yield june.ride(taxi, 'back_right')",
  ready(t) { const { car } = t.with, h = (t.keep.home ??= { at: car.position.clone(), facing: car.heading }); if (car.position.distanceTo(h.at) > 0.2) car.place(h.at, h.facing); },
  *play(t) {
    const { a, b } = t, { car } = t.with, h = t.keep.home, dir = V(Math.sin((h.facing * Math.PI) / 180), 0, -Math.cos((h.facing * Math.PI) / 180)), stop = h.at.clone().addScaledVector(dir, ((t.spot.at.x - 4.2 - h.at.x) * dir.x)); a.lookAt(car.position); a.act('hail_taxi'); yield 1.8; b.lookAt(a); yield 0.6; const sits = b.ride(car); yield 1.4; a.act('hail_taxi'); yield sits; b.lookAt(null); yield 0.3;
    yield* rolls(t, car, b, stop); a.lookAt(null); yield a.ride(car, 'back_right'); yield 0.5; b.lookAt(a); yield a.say('To the hotel, please.'); yield 0.9; b.lookAt(null); yield* rolls(t, car, b, h.at, 3.6); yield 0.5; yield a.ride(null); a.lookAt(b); yield 0.3; yield a.act('wave'); a.lookAt(null); yield b.ride(null);
  },
};

// ---------------------------------------------------------------------------------------------- to walk on, over, under and against
/** Anybody can walk angrily. The hard one comes last. */
const JUST_WALK: Scene = {
  title: 'And now just walk', moves: 'walk_angry walk_sad walk_elated walk_silly scratch_head megaphone', people: 4, cast: ['man_diamond_sweater', 'woman_short_blond'], marks: [[0.1, -2.4], [0.2, 3.05, 165], [0.2, -6.4, 0], [0.2, -7.5, 0]], most: 80, code: "joe.gait('angry'); joe.goTo([0, 5])",
  *play(t) {
    const { a, b } = t, up = (): void => { b.act('megaphone', { seconds: 1.6 }); }, one = t.at(0.1, -2.2), two = t.at(0.1, 1.7); b.lookAt(a);
    up(); yield 0.4; yield b.say('Angry!', { loud: true }); a.gait('angry'); yield a.goTo(two); a.gait(null); a.lookAt(b); up(); yield 0.4; yield b.say('Sad!', { loud: true }); a.lookAt(null); a.gait('sad'); yield a.goTo(t.at(0.1, 0.1)); up(); yield 0.4; yield b.say('In love!', { loud: true }); a.gait('elated'); yield a.goTo(one); a.gait(null); a.lookAt(b); yield 0.2; up(); yield 0.4; yield b.say('And now just walk.', { loud: true }); a.lookAt(null); yield 0.8;
    yield a.goTo(t.at(0.1, -1.5), { near: 0.1 }); yield 0.4; a.lookAt(t.at(0.1, -0.9, 0)); yield 0.9; a.gait('silly'); yield a.goTo(t.at(0.1, 1.3), { near: 0.15 }); yield 0.7; a.gait(null); a.lookAt(null); yield 0.3; yield a.act('scratch_head'); a.lookAt(b); yield a.say('How does it go again?'); yield 0.5; yield b.act('facepalm'); a.lookAt(null); b.lookAt(null);
  },
};
/** Four who walk for a living, one after the other. */
const PARADE: Scene = {
  title: 'Next, please', moves: 'walk_strut walk_cowboy walk_belly_first walk_tiny_steps', people: 4, cast: ['man_diamond_sweater', 'woman_short_blond', 'man_balding', 'woman_cardigan'], marks: [[0.1, -4.4], [0.1, -5.5], [0.1, -6.6], [0.1, -7.6]], most: 60, code: "joe.gait('cowboy'); joe.goTo([0, 6])",
  *play(t) {
    const how = ['cowboy', 'strut', 'belly', 'tiny_steps'] as const, all = [t.a, t.b, t.c, t.d], ways: any[] = []; for (const [i, p] of all.entries()) { p.gait(how[i]!); ways.push(p.goTo(t.at(0.1 + (i % 2 ? 0.45 : 0), 3.2 - i * 1.15), { near: 0.25 })); yield 2.2; }
    for (const w of ways) yield w; yield 0.6; for (const p of all) { p.gait(null); p.face(you(t).position); p.lookAt(you(t)); } yield 1.8; const [a, , , d] = all; d!.lookAt(a!); yield 0.7; for (const p of all) p.lookAt(null);
  },
};
/** They run for their lives. Whoever they run from is out of breath. */
const MONSTER: Scene = {
  title: 'The monster needs a minute', moves: 'run_panicked run_tired take_off_mask catch_breath hand_on_shoulder flee', people: 3, cast: ['man_balding', 'woman_leather_jacket', 'man_afro'], marks: [[0.3, -6.2], [1.0, -6.9], [0.6, -10.5]], most: 70, code: "joe.gait('panic'); joe.goTo([0, 11], { run: true })",
  ready(t) { const o = thing(t, 'head', 'monster_head', t.at(0.6, -10)), c = t.c as any; if (c.hat !== o) { c.hold(null, 'right'); c.hold(null, 'left'); c.wear(o); } },
  *play(t) {
    const { a, b, c } = t, g = t.g as any; c.lookAt(a); g.sound.play('creature_growl', { at: c }); yield 0.3; a.gait('panic'); b.gait('panic'); const x = a.goTo(t.at(0.2, 6.5), { run: true }); yield 0.15; const y = b.goTo(t.at(1.2, 5.8), { run: true }); yield 0.5; c.gait('run_tired'); const z = c.goTo(t.at(0.6, -0.4), { run: true, near: 0.25 }); yield z; c.gait(null); c.act('catch_breath', { seconds: 2.2 }); yield x; yield y; a.gait(null); b.gait(null); a.lookAt(c); b.lookAt(c); yield a.face(c.position); b.face(c.position); yield 1; c.stop(); yield 0.4;
    c.act('take_off_mask'); yield 1.4; yield c.say('One minute.'); yield 0.3; const p = a.goTo(t.at(0.6, 0.9), { near: 0.2 }); yield 0.4; yield b.goTo(t.at(-0.5, 0.3), { near: 0.2 }); yield p; a.lookAt(c); yield b.act('hand_on_shoulder', { with: c }); yield a.say('Take your time.'); yield 0.6; a.lookAt(null); b.lookAt(null); c.lookAt(null);
  },
};
/** A band without its instruments. The one in front has eyes for the road only. */
const LEFT_RIGHT: Scene = {
  title: 'Halt', moves: 'march bump_into stop no_harm', people: 3, cast: ['man_balding', 'woman_leather_jacket', 'man_afro'], marks: [[0.6, -3.5], [0.6, -4.65], [0.6, -5.8]], most: 50, code: "joe.gait('march'); joe.goTo([0, 5])",
  *play(t) {
    const { a, b, c } = t, all = [a, b, c], ways: any[] = [], to = 0.6; for (const [i, p] of all.entries()) { p.gait('march'); ways.push(p.goTo(t.at(0.6, to - i * 0.95), { near: 0.2 })); yield 0.12; } yield ways[0]; a.gait(null); a.act('stop'); yield ways[1]; b.gait(null); yield b.act('bump_into', { with: a }); b.act('no_harm'); a.lookAt(b); yield 0.9; yield ways[2]; c.gait(null); yield c.act('bump_into', { with: b }); b.lookAt(c); yield 0.5; a.lookAt(you(t)); yield 0.9; yield a.act('sigh'); for (const p of all) p.lookAt(null);
  },
};
/** As long as he has the coffee, nothing can happen to him. */
const COFFEE: Scene = {
  title: 'Do not spill it', moves: 'step_over tiptoe hand_over sip_hot trip relief', people: 2, cast: ['man_balding', 'man_diamond_sweater'], marks: [[0.1, 0.7, 180], [0, -4.9]], most: 60, code: "yield joe.act('step_over', { on: log })",
  ready(t) { const o = thing(t, 'cup', 'coffee_cup', t.at(0, -4.4)); t.a.hold(null, 'right'); t.a.hold(null, 'left'); t.b.hold(null, 'right'); t.b.hold(o, 'left'); },
  *play(t) {
    const { a, b } = t, { beam } = t.with, cup = t.keep.cup; a.lookAt(b); a.act('look_at_watch'); b.lookAt(cup); b.gait('tiptoe'); yield b.goTo(t.at(0, -2.4), { near: 0.15, speed: 0.8 }); b.gait(null); b.lookAt(place(beam)); yield 0.6; b.lookAt(cup); yield b.act('step_over', { on: beam }); b.lookAt(a); yield b.goTo(t.at(0.05, -0.15), { near: 0.1 }); yield b.act('hand_over', { with: a }); b.lookAt(null); yield b.act('relief');
    b.lookAt(you(t)); yield 0.7; b.lookAt(null); a.act('sip_hot'); yield b.face(t.turn(180)); yield b.act('trip'); a.lookAt(b); yield b.face(t.turn(0)); b.lookAt(a); yield 0.5; a.stop(); yield a.say('No sugar?'); yield 1; b.lookAt(you(t)); yield 1; a.lookAt(null); b.lookAt(null);
  },
};
/** The wind comes out of a machine, and the machine has a switch. */
const WIND: Scene = {
  title: 'More wind', moves: 'walk_against_wind stumble brush_front', people: 1, cast: ['woman_leather_jacket'], marks: [[0, -3.2]], most: 50, code: "joe.gait('wind'); joe.goTo([0, 4])",
  ready(t) { (t.with.fan as THREE.Object3D).userData.blows = 1; },
  *play(t) {
    const { a } = t, fan = t.with.fan as THREE.Object3D, g = t.g as any; fan.userData.blows = 2.2; const blow = g.sound.play('wind_howl', { at: place(fan) }), leaves = flurry(t, 46, [0.06, 0.004, 0.045], '#b0632a', 1.1, (o, age, c) => { const far = age * (5.5 + c(0) * 3.5), y = 1.35 + (c(1) - 0.5) * 1.1 + Math.sin(age * 5 + c(2) * 6) * 0.14 - age * 0.35; if (far > 9.5 || y < 0.03) return false; o.position.copy(t.at((c(3) - 0.5) * 1.6 * (0.6 + far * 0.12), 5 - far, y)); o.rotation.set(age * (6 + c(4) * 9), age * 4 + c(5) * 6, age * (5 + c(6) * 7)); return true; }); try { yield 0.7; a.gait('wind'); const way = a.goTo(t.at(0, 2.6)); yield () => ahead(t, a) > -1.2 || way.done; g.sound.speak('More wind!', YARD); fan.userData.blows = 3.4; yield () => ahead(t, a) > 0.9 || way.done; fan.userData.blows = 0; } finally { blow.stop(0.4); leaves.stop(); } const s = a.act('stumble'); a.gait(null); yield s;
    yield 0.4; a.lookAt(place(fan)); yield 0.8; yield g.sound.speak('Cut. Who turned it off?', YARD); a.lookAt(you(t)); yield 0.6; a.act('brush_front'); yield 1.8; a.lookAt(null); fan.userData.blows = 1;
  },
};
/** It rains when it is told to, and not a moment sooner. */
const RAIN: Scene = {
  title: 'And... rain!', moves: 'open_umbrella close_umbrella look_up shield_from_rain', people: 1, cast: ['woman_leather_jacket'], marks: [[0.2, -1.7]], most: 60, code: "joe.hold('umbrella'); yield joe.act('open_umbrella')",
  ready(t) { const o = thing(t, 'umbrella', 'umbrella', t.at(0.2, -1.5)); (o as any).userData.work?.(0); if (t.a.holding('right') !== o) { t.a.hold(null, 'right'); t.a.hold(o, 'right'); } },
  *play(t) {
    const { a } = t, g = t.g as any, pipe = place(t.with.rain); yield a.goTo(t.at(0.1, 0.5), { near: 0.15 }); yield g.sound.speak('And... rain!', YARD); a.act('look_up', { seconds: 1.4 }); yield 1.5; yield a.act('open_umbrella'); yield 1.4; a.lookAt(pipe); yield 1; yield g.sound.speak('Rain!', YARD); yield 1.6; a.lookAt(you(t)); yield 0.8; a.lookAt(null); yield a.act('close_umbrella'); yield 0.7;
    const from = 3.15, drops = [flurry(t, 260, [0.007, 0.17, 0.007], '#eef4fa', 0.8, (o, age, c) => { const y = from - 1.6 * age - 4.9 * age * age; if (y < 0.03) return false; o.position.copy(t.at(1.9 - c(0) * 3.8, 0.6 + (c(1) - 0.5) * 0.3 + (c(2) - 0.5) * 1.7 * age, y)); return true; }), g.fx.stream('splash', t.at(0.5, 0.6, 0.03), { size: 0.5, rate: 14 }), g.fx.stream('splash', t.at(-0.4, 0.5, 0.03), { size: 0.5, rate: 14 })]; const hiss = g.sound.play('rain_heavy', { at: pipe }); try { yield 0.5; a.act('shield_from_rain'); yield 1.4; yield g.sound.speak('There it is.', YARD); a.gait('rushed'); yield a.goTo(t.at(0.3, -3.6)); } finally { for (const d of drops) d.stop(); hiss.stop(0.8); }
  },
};
/** The man who is looking for Stage 5 has found stairs. From up there one can see everything. */
const LOOKOUT: Scene = {
  title: 'Stairs to nowhere', moves: 'stairs shade_eyes point_at shrug', people: 2, cast: ['man_grey_jacket', 'woman_leather_jacket'], marks: [[0.1, -0.6], [-1.6, -0.7, 20]], most: 70, code: "yield joe.goTo(stairs.top)",
  *play(t) {
    const { a, b } = t, head = place(t.with.head); b.lookAt(a); yield a.goTo(head); yield a.face(t.turn(70)); b.lookAt(a.joint('head')); a.act('shade_eyes', { seconds: 2.4 }); yield 2.6; yield a.face(t.turn(-70)); a.act('shade_eyes', { seconds: 2 }); yield 2.2; b.lookAt(a.joint('head')); yield b.say('Can you see it?'); a.lookAt(b); yield 0.5; yield a.say('I can see everything.'); yield 0.7; yield b.say('And Stage Five?'); a.lookAt(null); yield 0.6; yield a.act('shrug');
    yield a.goTo(t.at(0.1, -0.7), { near: 0.2 }); a.lookAt(null); b.lookAt(null);
  },
};
/** He has jumped higher things than this. Not today. */
const BENCH: Scene = {
  title: 'Third attempt', moves: 'jump_over step_up_and_over shake_arms loosen_up fist_pump', people: 2, cast: ['man_track_jacket', 'woman_wool_coat'], marks: [[0, -2.1], [3.4, -1.6, -20]], most: 70, code: "yield joe.act('jump_over', { on: log })",
  *play(t) {
    const { a, b } = t, { bench } = t.with, start = t.at(0, -2.1), before = t.at(0, 0.85); a.act('loosen_up', { seconds: 1.6 }); yield 1.7; yield a.goTo(before, { run: true, near: 0.25 }); a.lookAt(place(bench)); yield 0.9; a.lookAt(null); yield a.goTo(start, { near: 0.2 }); yield a.face(t.turn(0)); a.act('shake_arms'); yield 1; const x = b.goTo(t.at(0.75, -0.6), { near: 0.2 }); yield 0.5; yield a.goTo(before, { run: true, near: 0.25 }); a.lookAt(place(bench)); yield x;
    b.lookAt(a); a.lookAt(b); yield 0.7; b.lookAt(null); yield b.act('step_up_and_over', { on: bench }); b.goTo(t.at(1.5, 4.4)); a.lookAt(b); yield 1.6; a.lookAt(you(t)); yield 0.8; a.lookAt(null); yield a.goTo(start, { near: 0.2 }); yield a.face(t.turn(0)); yield 0.4; yield a.act('jump_over', { on: bench }); yield 0.3; a.lookAt(you(t)); yield 0.5; a.lookAt(null); yield a.goTo(t.at(0.8, 2.75), { facing: you(t), near: 0.2 } as any); /* so far he had run on, and nobody had seen it */ a.lookAt(you(t)); yield 0.3; yield a.act('fist_pump'); a.lookAt(null); b.lookAt(null);
  },
};

// ---------------------------------------------------------------------------------------------- what strangers asked for: the bench, the hole, the rice
/** The bar of the rack: the one in his hands is another one, and the two are never seen at the same time. */
const racked = (t: Take, there: boolean): void => { const b = t.with.barbell as THREE.Object3D | undefined; if (b) b.visible = there; };
/** He presses two, and one of them is hers. */
const HOW_MANY: Scene = {
  title: 'How many was that?', moves: 'lie_on_bench bench_press_hard spot_bench loosen_up', people: 2, cast: ['man_dark_tshirt', 'woman_cardigan'], marks: [[-0.4, 0.1], [0.75, 0.9, -40]], most: 80, code: "joe.act('bench_press_hard'); june.act('spot_bench')",
  ready(t) { racked(t, true); },
  *play(t) {
    const { a, b } = t; b.lookAt(a); a.act('loosen_up', { seconds: 1.6 }); yield 1.7; yield a.sit(t.with.seat); yield a.act('lie_on_bench'); yield b.goTo(a.position.clone().add(V(0, 0, -1.24)), { near: 0.06 }); yield b.face(180); b.lookAt(null); yield b.say('I have got you.'); yield 0.2;
    try { const lift = a.act('bench_press_hard'), helps = b.act('spot_bench'); racked(t, false); yield 8.9; racked(t, true); yield lift; yield helps; } finally { racked(t, true); } yield 0.4; b.lookAt(a); a.lookAt(b); yield a.say('How many was that?'); yield 0.3; yield b.say('Two. One of them was yours.'); a.lookAt(you(t)); yield 0.9; a.lookAt(null); b.lookAt(null);
  },
};
/** The bar lies on his chest. She only wants to know one thing. */
const ALL_YOURS: Scene = {
  title: 'Are you using this?', moves: 'stuck_bench lie_on_bench', people: 2, cast: ['man_dark_tshirt', 'woman_cardigan'], marks: [[-0.4, 0.1], [2.0, -0.3, 60]], most: 80, code: "joe.act('stuck_bench')",
  ready(t) { racked(t, true); },
  *play(t) {
    const { a, b } = t; yield a.sit(t.with.seat); yield a.act('lie_on_bench'); yield 0.3; try {
      const under = a.act('stuck_bench'), began = t.g.time; racked(t, false); yield 5.6; const comes = b.goTo(t.at(0.42, 1.3), { near: 0.15 }); yield 1.9; void a.say('Help.', { loud: true } as any); yield comes; b.lookAt(a); yield b.face(a.position); yield b.say('Are you using this?'); yield 0.3; b.act('look_at_watch'); yield () => t.g.time - began > 11.5 || under.done; /* he sits, and has it on his knees */ a.lookAt(b); b.lookAt(a); yield a.say('All yours.'); b.lookAt(you(t)); yield under; } finally { racked(t, true); }
    a.lookAt(null); b.lookAt(null);
  },
};
/** One digs, one leans on his shovel. Somebody has to keep an eye on it. */
const LABOUR: Scene = {
  title: 'Division of labour', moves: 'dig lean_shovel', people: 2, cast: ['man_denim_cap', 'man_black_suit'], marks: [[-0.3, -0.15], [0.7, 1.65, 165]], most: 70, code: "joe.act('lean_shovel', { seconds: 12 })",
  ready(t) { const o = thing(t, 'spade', 'shovel_digging', t.at(-0.3, 0.2, 0.9)); t.a.hold(null, 'right'); t.a.hold(null, 'left'); t.a.hold(o, 'left'); }, /* one shovel for all he does with it */
  *play(t) {
    const { a, b } = t, pit = place(t.with.hole); void b.act('lean_shovel', { seconds: 60 }); b.lookAt(pit); yield 0.5; yield a.act('dig', { seconds: 7 }); a.lookAt(b); yield 1.1; b.lookAt(a); yield b.say('You are doing very well.'); yield 0.6; a.lookAt(you(t)); yield 1.5; a.lookAt(null); b.lookAt(pit); yield a.act('dig', { seconds: 5 }); a.lookAt(null); b.lookAt(null);
  },
};
/** Everybody can carry one plate. */
const PLATES: Scene = {
  title: 'And now with the plates', moves: 'too_many_plates clap megaphone', people: 4, cast: ['man_diamond_sweater', 'woman_short_blond'], marks: [[0.1, -1.9], [0.2, 3.05, 165], [0.2, -6.4, 0], [0.2, -7.5, 0]], most: 60, code: "joe.act('too_many_plates')",
  ready(t) { const o = thing(t, 'plates', 'plates_pile', t.at(0.1, -2.2, 0.9)); t.a.hold(null, 'right'); t.a.hold(null, 'left'); t.a.hold(o); },
  *play(t) {
    const { a, b } = t; b.lookAt(a); b.act('megaphone', { seconds: 1.8 }); yield 0.3; yield b.say('And now with the plates.', { loud: true } as any); yield 0.3; const all = a.act('too_many_plates'); yield 2.2; b.act('gasp'); yield all; yield 0.2; a.lookAt(b); b.act('clap', { seconds: 2.4 }); yield 1.6; a.lookAt(you(t)); yield 1.2; a.lookAt(null); b.lookAt(null);
  },
};
/** He has only just closed his eyes. */
const SHORT_NIGHT: Scene = {
  title: 'That was a short night', moves: 'alarm_clock look_at_watch shrug', people: 2, marks: [[0, 0], [0.3, -2.8]], most: 60, code: "yield joe.act('alarm_clock', { on: bed })",
  ready(t) { t.keep.clock ??= t.prop('alarm_clock', { at: [61.17, t.with.table.position.y, -0.09], facing: 180 }); },
  *play(t) {
    const { a, b } = t, bed = t.with.bed.clone(); bed.position.z += 0.13; bed.updateMatrixWorld(true); /* a little further down: the lamp stands where his hand would come */ const sleeps = a.act('alarm_clock', { on: bed }); b.lookAt(a); yield 13.2; yield b.act('look_at_watch'); b.lookAt(you(t)); yield b.act('shrug'); void sleeps; yield 0.6; b.lookAt(null);
  },
};
/** It never boils while somebody looks. */
const WATCHED: Scene = {
  title: 'A watched pot', moves: 'fill_kettle kettle_on look_at_watch', people: 1, marks: [[-0.5, -0.5]], most: 70, code: "yield joe.act('fill_kettle'); joe.goTo(stove); yield joe.act('kettle_on')",
  ready(t) { const k = thing(t, 'kettle', 'kettle_blue', t.at(-0.5, -0.5, 0.9)) as any; for (const w of ['fill', 'flame']) k.userData.work?.(0, w); t.a.hold(null, 'right'); t.a.hold(k, 'right'); },
  *play(t) {
    const { a } = t, k = t.keep.kettle as THREE.Object3D, g = t.g as any; yield a.goTo(t.at(0.03, 0.34), { near: 0.05 }); yield a.face(t.turn(0)); yield a.act('fill_kettle'); yield a.goTo(t.at(-1.2, 0.33), { near: 0.05 }); yield a.face(t.turn(0)); yield a.act('kettle_on'); a.lookAt(k); yield 2.6; a.act('look_at_watch'); yield 2.2; a.lookAt(k); yield 2.4; a.lookAt(you(t)); yield a.face(you(t).position); yield 0.7;
    const sings = g.sound.play('kettle', { at: k }); try { yield 0.5; const jumps = a.act('startle'); a.lookAt(k); yield jumps; yield a.face(k.getWorldPosition(new THREE.Vector3())); yield 1.2; } finally { sings.stop(0.3); } a.lookAt(null);
  },
};
/** Two on the line, and the sun is out. One should not have said it. */
const WASHING: Scene = {
  title: 'It will stay dry', moves: 'hang_washing look_up', people: 1, marks: [[0.3, -0.5]], most: 60, code: "joe.act('hang_washing')",
  ready(t) { for (const o of (t.keep.hung ??= []) as THREE.Object3D[]) t.g.world.remove(o); t.keep.hung = []; thing(t, 'basket', 'laundry_basket_full', t.at(-0.17, 0.2)).scale.setScalar(0.8); /* one for each piece: the other one has always stood here */ },
  *play(t) {
    const { a } = t, hung = t.keep.hung as THREE.Object3D[], line = t.with.line.position as THREE.Vector3; for (const [i, x] of [0.35, -0.62].entries()) {
      if (i) yield a.goTo(t.at(-0.1, -0.5), { near: 0.2 }); /* round the basket */ yield a.goTo(t.at(x, 0.13), { near: 0.06 }); yield a.face(t.turn(0)); const up = a.act('hang_washing', (i ? { thing: 'dish_towel' } : {}) as any); yield () => !!a.holding('right') || up.done; const o = a.holding('right') as THREE.Object3D | null; if (!o) continue; hung.push(o); t.things.push(o);
      yield () => a.holding('right') !== o || up.done; /* it lies on the line, however tall whoever hangs it up is */ const from = o.position.clone(), top = line.y - (i ? 0.35 : 0.42), t0 = t.g.time; t.g.run(function* () { yield () => { const u = Math.min(1, (t.g.time - t0) / 0.4), k = u * u * (3 - 2 * u); o.position.set(from.x, from.y + (top - from.y) * k, from.z + (line.z - from.z) * k); return u >= 1; }; }); yield up;
    }
    yield a.goTo(t.at(0.05, -0.75), { near: 0.15 }); yield a.face(t.turn(0)); yield 0.7; a.lookAt(you(t)); yield 0.9; a.lookAt(null); yield a.act('look_up', { seconds: 1.6 }); const g = t.g as any; g.sound.play('thunder_far', { gain: 0.8 }); yield 1.1; a.lookAt(you(t)); yield 1.3; a.lookAt(null);
  },
};
/** One more on the left. Now one more on the right. */
const TOPIARY: Scene = {
  title: 'A little more off the left', moves: 'prune facepalm', people: 1, cast: ['grandfather'], marks: [[-1.3, -1.6, 60]], most: 70, code: "joe.act('prune', { seconds: 12 })",
  ready(t) {
    if (!t.keep.tree) { // a little standard tree: its crown is where his hands are, and there it gets smaller
      const tree = new THREE.Group(), crown = new THREE.Group(), stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.021, 0.95, 8), new THREE.MeshStandardMaterial({ color: '#5d4c38', roughness: 0.9 })), part = (name: string, id: string, to: THREE.Object3D, size: readonly [number, number, number], tilt: number, turn: number): void => { const o = thing(t, name, id, t.at(-0.1, 0.2)); to.add(o); o.position.set(0, 0, 0); o.rotation.set(tilt, turn, 0); o.scale.set(...size); };
      part('pot', 'flower_pot', tree, [1.45, 1.45, 1.45], 0, 0); for (const [n, tilt, turn, high] of [['a', 0, 0, 0.36], ['b', 0, 1.7, 0.3], ['c', Math.PI, 0.6, 0.28], ['d', Math.PI, 2.4, 0.22]] as const) part(`leaves_${n}`, 'shrub_round', crown, [0.38, high, 0.36], tilt, turn);
      stem.position.y = 0.74; stem.castShadow = true; crown.position.y = 1.17; tree.add(stem, crown); tree.position.copy(t.at(-0.1, 0.2)); t.g.scene.add(tree); t.things.push(tree); t.keep.tree = tree; t.keep.crown = crown;
    }
    t.keep.crown.scale.setScalar(1); const own = thing(t, 'shears', 'secateurs', t.at(-1.3, -1.6, 0.9)); t.a.hold(null, 'right'); t.a.hold(null, 'left'); t.a.hold(own, 'right');
  },
  *play(t) {
    const { a } = t, crown = t.keep.crown as THREE.Object3D, trims = (to: number): void => { const from = crown.scale.x, t0 = t.g.time; t.g.run(function* () { yield () => { const u = Math.min(1, (t.g.time - t0) / 0.4); crown.scale.setScalar(from + (to - from) * u * u * (3 - 2 * u)); return u >= 1; }; }); };
    yield a.goTo(t.at(-0.1, -0.5), { near: 0.05 }); yield a.face(t.turn(0)); const cuts = a.act('prune', { seconds: 23.5 }); yield 1.78; trims(0.88); yield 2; trims(0.76); yield 0.6; trims(0.7); yield 5.4; trims(0.58); yield 2; trims(0.47); yield 2; trims(0.37); yield 0.6; trims(0.31); yield 5.4; trims(0.2); yield 2; trims(0.11); yield cuts;
    a.lookAt(crown); yield 1.2; a.lookAt(you(t)); yield 0.9; a.lookAt(null); yield a.act('facepalm', { hand: 'left' });
  },
};
/** Just married, for the fourth time today. Only one guest is left, and he has all the rice. */
const MARRIED: Scene = {
  title: 'Just married, take four', moves: 'throw_rice arm_in_arm look_at_watch', people: 3, cast: ['man_balding', 'woman_leather_jacket', 'man_afro'], marks: [[-0.1, -5.2], [-0.6, -5.2], [1.75, -0.7, 90]], most: 70, code: "june.act('throw_rice', { seconds: 6 })",
  *play(t) {
    const { a, b, c } = t; void c.act('look_at_watch'); yield 2.3; c.lookAt(a); const way = a.act('arm_in_arm', { with: b, to: t.at(-0.1, 5.2) }); yield () => ahead(t, a) > -3.9 || way.done; void c.act('throw_rice', { seconds: 9 }); yield () => ahead(t, a) > 1.5 || way.done; c.lookAt(null); yield () => ahead(t, a) > 3 || way.done; c.lookAt(you(t)); yield way; yield c.act('shrug'); c.lookAt(null);
  },
};

export const GOING: Record<string, readonly Scene[]> = {
  sunny_pavement: [FAMOUS, PAVEMENT, LET_ME], hotel_door: [LIFT], brick_wall: [CASUAL], cinema: [LINE], alley_wall: [CHASE], dumpster: [REEL], lamp_post: [TOURIST, SOBER], shop_window: [GLASS], bar_door: [FORGOT], street_corner: [SPIES, STONE], stoop: [TEARS],
  bus_stop: [TUESDAY], shady_pavement: [DROPPED, DUCKS], phone_box: [FOR_YOU], crossing: [GOOD_DEED, NO_YOU], dance_watchers: [NOT_ME], news_box: [THE_RIGHT_PLACE], taxi_kerb: [TAXI],
  walk_test: [JUST_WALK, PARADE, PLATES], avenue: [MONSTER, LEFT_RIGHT, MARRIED], obstacles: [COFFEE], weather: [WIND, RAIN], free_stairs: [LOOKOUT], court_jump: [BENCH], weights: [HOW_MANY, ALL_YOURS], hole: [LABOUR], lawn: [TOPIARY], sink: [WATCHED], clothes_line: [WASHING], bed: [SHORT_NIGHT],
};
