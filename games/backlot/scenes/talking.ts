import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * Trailers, lunch, waiting, and the wood that is indoors. Some of them turn up again and again: an ape who is the politest person of the whole studio, a man who wears a monster's head to work, one cup of coffee that everybody wants to bring to the star,
 * and Kevin, whom nobody has ever seen: he makes the fog.
 */
type Strand = Generator<any, void, any>;
/** Everybody has a part of his own, with pauses of his own: runs them side by side, by the clock of the game, until all are over. In a strand one waits as in `play`: seconds, a function, whatever has an end. */
function* parts(t: Take, ...all: Strand[]): Strand {
  const on = all.map((s) => ({ s: s as Strand | null, w: null as any, until: 0 }));
  for (let open = true; open; ) {
    open = false; for (const p of on) { for (let guard = 0; p.s && guard < 99; guard++) { const { w } = p; if (typeof w === 'number' ? t.g.time < p.until - 1e-6 : typeof w === 'function' ? !w() : w && !w.done) break; const r = p.s.next(); if (r.done) p.s = null; else { p.w = r.value; if (typeof p.w === 'number') p.until = t.g.time + p.w; if (p.w === null || p.w === undefined) break; } } open ||= !!p.s; }
    if (open) yield;
  }
}
const you = (t: Take): any => t.g.player, sits = (p: Person): boolean => !!(p as any).seated, plays = (p: Person): string => (p as any).over?.name ?? p.busy;
/** Off and away, hands in the air, by these places and out of the picture; whoever sits is up in a moment. */
function* bolts(p: Person, ...ways: any[]): Strand { p.lookAt(null); if (sits(p)) yield p.act('stand_up', { speed: 1.8 }); p.gait('panic'); for (const [i, to] of ways.entries()) yield p.goTo(to, { run: true, near: i < ways.length - 1 ? 0.9 : 0.6 }); yield 0.35; p.gait(null); }
/** Goes there in his own way, and takes his time to stand as other people do. */
function* walks(p: Person, how: string, to: any, near = 0.12, o: object = {}): Strand { p.gait(how); yield p.goTo(to, { near, ...o }); yield 0.35; p.gait(null); }

/** Puts something on somebody's head before a take, or takes it off again: the monster's head, a sheet. */
const dons = (p: Person, o: THREE.Object3D | null): void => { const q = p as any; q.hat?.removeFromParent(); q.hat = null; if (o) { o.visible = true; q.wear(o); } };
/** A thing that belongs to a scene: made once, kept for every take. */
const own = (t: Take, id: string, key = id): THREE.Object3D => (t.keep[key] ??= t.prop(id, { at: t.at(0, -30), solid: false, moves: false }));
/** Out of sight until it is needed. */
const away = (...all: THREE.Object3D[]): void => { for (const o of all) { o.removeFromParent(); o.visible = false; } };
const lays = (t: Take, o: THREE.Object3D, at: THREE.Vector3, facing = 0): void => { t.g.scene.add(o); o.visible = true; o.position.copy(at); o.rotation.set(0, Math.PI - (t.turn(facing) * Math.PI) / 180, 0); o.updateMatrixWorld(true); };
/** He has it in his hand when the take begins. */
const takes = (t: Take, p: Person, o: THREE.Object3D, hand: 'left' | 'right' = 'right'): void => { t.g.scene.add(o); o.visible = true; p.hold(o, hand); };
/** Something moves by itself: rolls, sinks, is carried by a string nobody sees. */
function* glides(t: Take, o: THREE.Object3D, to: THREE.Vector3, seconds: number, ease = (u: number): number => 1 - (1 - u) ** 2): Strand { const from = o.position.clone(), began = t.g.time; for (let u = 0; u < 1; ) { u = Math.min(1, (t.g.time - began) / seconds); o.position.lerpVectors(from, to, ease(u)); o.updateMatrixWorld(true); if (u < 1) yield; } }
const noise = (t: Take, id: string, at: THREE.Vector3, gain = 1): void => void t.g.sound.play(id as any, { at, gain } as any);
/** A place on a bench beside its middle; on a log so far to its front edge that whoever gets up stands before it, not on it. */
const beside = (seat: THREE.Object3D, along: number, front = 0): THREE.Object3D => { const o = new THREE.Object3D(); o.position.copy(seat.position).add(new THREE.Vector3(along, 0, front).applyQuaternion(seat.quaternion)); o.rotation.y = seat.rotation.y; o.userData.size = seat.userData.size; seat.parent?.add(o); o.updateMatrixWorld(true); return o; };
/** A thick cushion that gives way under nobody: one sits on it and well to the front, not in it. */
const soft = (seat: THREE.Object3D): THREE.Object3D => { const o = beside(seat, 0, 0.09); o.position.y += 0.055; o.updateMatrixWorld(true); return o; };
/** They sit already when it begins: at once where they have just been put, as in a cut, and otherwise they sit down while the crew gets ready. */
const seats = (t: Take, p: Person, at: THREE.Vector3, turn: number): void => { if (sits(p)) return; const i = t.all.indexOf(p); if (p.position.distanceTo(t.mark(i).at) < 0.02) (p as any).seatAt(at, t.turn(turn), 'sit'); else void p.sit([at.x, at.y, at.z] as any, t.turn(turn)); };
/** The lamp that burns nearest to a place. */
const lampBy = (t: Take, at: THREE.Vector3, within = 3): any => { let best: any = null, d = within; const p = new THREE.Vector3(); t.g.scene.traverse((o: any) => { if (o.isLamp && o.getWorldPosition(p).distanceTo(at) < d) { d = p.distanceTo(at); best = o; } }); return best; };

// ------------------------------------------------------------------------------------------------ the wood
/** He tells it so well that his listeners run. It is not because of him. */
const GHOST: Scene = {
  title: 'And then it came closer', moves: 'ghost_story walk_ape gasp tap_shoulder run_panicked shrug warm_hands beckon', people: 4, cast: ['man_miner', 'woman_parka', 'man_down_jacket', 'creature_ape'], marks: [[0.15, 3.0, -178], [1.5, -0.1, 0], [0.25, -0.35, 0], [-1.4, 8.4, 170]], most: 48, code: "creature.act('tap_shoulder', { with: joe })",
  ready(t) { seats(t, t.b, beside(t.with.seat, 0.45, 0.14).position, 15); seats(t, t.c, beside(t.with.seat3, 0, 0.14).position, 15); },
  *play(t) {
    const { a, b, c, d } = t, far = () => d.position.distanceTo(a.position); let gone = false;
    yield* parts(t, (function* () { // the one who tells it
      yield 0.4; a.lookAt(b); a.act('ghost_story', { seconds: 9 }); yield 2.2; yield a.say('And then it came closer.'); yield () => gone; yield 1.1; a.stop(); a.lookAt(null); yield 0.3; yield a.act('fist_pump', { speed: 1.5 });
    })(), (function* () { yield () => far() < 1.9; b.lookAt(d); yield 0.4; b.act('gasp', { speed: 1.4 }); yield 1.5; gone = true; yield* bolts(b, t.at(-0.4, 0.35), t.at(-2.8, 0.9), t.at(-6.2, 2.2)); })(),
    (function* () { yield () => far() < 1.7; c.lookAt(d); yield () => gone; yield 0.5; yield* bolts(c, t.at(-1.6, 0.25), t.at(-6, 0.7)); })(),
    (function* () { // and what stands behind him
      yield 1; d.gait('ape'); yield d.goTo(t.at(-0.5, 4.35), { near: 0.12 }); d.lookAt(b); yield () => gone; d.gait(null); yield 2.3; yield d.act('tap_shoulder', { with: a });
    })());
    a.lookAt(d); yield 0.9; yield* parts(t, bolts(a, t.at(-1.5, 1.9), t.at(-6, 1.2)), (function* () { yield 1; yield d.act('shrug'); yield d.goTo(t.at(0.25, 2.65), { near: 0.12 }); yield d.face(t.with.fire); yield d.act('warm_hands', { seconds: 3.4 }); d.lookAt(you(t)); yield 0.7; yield d.act('beckon'); })());
  },
};
/** Somebody comes after him in the dark, and only means well. */
const LOST: Scene = {
  title: 'You have dropped something', moves: 'walk_ape walk_dark what_was_that stand_frozen pick_up_floor pat_pockets hand_over run_panicked charge_ape', people: 2, cast: ['man_down_jacket', 'creature_ape'], marks: [[-0.3, -0.75, 0], [0.5, -6.8, 0]], most: 46, code: "creature.gait('ape'); creature.goTo(joe)",
  ready(t) { away(own(t, 'wallet')); },
  *play(t) {
    const { a, b } = t, wallet = own(t, 'wallet'); let lies = false, near = false;
    yield* parts(t, (function* () { // he walks into the wood, feeling his way
      a.gait('dark'); yield a.goTo(t.at(-0.35, 0.7), { near: 0.15 }); yield 0.2; yield a.act('what_was_that', { speed: 1.35 }); lays(t, wallet, t.at(-0.35, 0.85, 0.02), 40); lies = true; yield a.goTo(t.at(-1.35, 1.4), { near: 0.15 }); yield 0.3; a.act('pat_pockets', { speed: 1.15 }); yield () => near;
    })(), (function* () { // and past the visitor comes somebody else
      b.gait('ape'); yield b.goTo(t.at(0.45, -1.7), { near: 0.15 }); yield 0.35; b.gait(null); b.act('stand_frozen', { seconds: 9 }); yield () => lies; yield 0.7; b.stop(); b.gait('ape'); yield b.goTo(t.at(-0.1, 0.25), { near: 0.1 }); yield 0.35; b.gait(null); yield b.act('pick_up_floor', { on: wallet, speed: 1.2 }); near = true;
    })());
    a.stop(); a.gait(null); b.lookAt(a); yield a.face(b); a.lookAt(b); yield 0.5; yield b.act('hand_over', { with: a }); yield a.say('Oh. Thanks.'); a.lookAt(null); yield a.goTo(t.at(0.75, 3.8), { near: 0.15 }); yield 0.8; yield a.face(b); yield 0.6;
    yield* parts(t, bolts(a, t.at(0.3, 10)), (function* () { yield 0.2; b.lookAt(null); yield b.face(t.at(0.4, -6)); b.gait('ape_charge'); yield b.goTo(t.at(0.4, -6), { near: 1, speed: 1.75 }); yield 0.4; b.gait(null); yield 0.5; })());
  },
};
/** She has been watching for it since the summer of '84. It has been behind her since a little later. */
const NINE_YEARS: Scene = {
  title: 'Nine years now', moves: 'appear binoculars sigh', people: 2, cast: ['woman_leather_jacket', 'creature_ape'], marks: [[1.2, 0.3, 126], [-2.6, 3.4, 0]], most: 46, code: 'creature.appear({ from: 8, to: 20, every: 6 })',
  *play(t) {
    const { a, b } = t, began = t.g.time, sight = b.appear({ near: you(t), from: 4, to: 14, seconds: 3.5, every: 4 }); let seen = 0, gone = 0; sight.on('seen', () => { seen++; }); sight.on('gone', () => { gone = t.g.time; }); sight.show(); void a.act('binoculars', { seconds: 40 });
    yield () => { if (gone && sight.state === 'away' && t.g.time > gone + 1) sight.show(); return seen > 1 || t.g.time - began > 22; }; yield 1.6; a.stop(); a.lookAt(you(t)); yield a.say('Nothing. Nine years now.'); yield 0.5; yield a.act('sigh'); a.lookAt(null); (b as any).peace(); yield 0.3;
  },
};
/** He offers without looking. That is how one makes friends. */
const ROOM_FOR_TWO: Scene = {
  title: 'Room for two', moves: 'sit walk_ape drink shrug', people: 2, cast: ['man_down_jacket', 'creature_ape'], marks: [[0.3, -0.1, 0], [-3.4, 5.4, 180]], most: 46, code: 'yield joe.handTo(creature)',
  ready(t) { const { a } = t; takes(t, a, own(t, 'soda_can')); seats(t, a, beside(t.with.seat, 0.45).position, 182); },
  *play(t) {
    const { a, b } = t, can = own(t, 'soda_can'), has = (p: Person) => () => (p as any).holding('right') === can;
    yield* parts(t, (function* () { yield () => sits(a); yield 0.4; yield a.act('drink', { seconds: 4 }); yield () => sits(b); yield 0.9; yield a.handTo(b); })(), (function* () { b.gait('ape'); yield b.goTo(t.at(-3.1, 2.2), { near: 0.5 }); yield b.goTo(t.at(-2.6, 0.1), { near: 0.5 }); yield b.goTo(t.at(0.4, -0.15), { near: 0.4 }); yield b.goTo(t.at(1.25, 0.5), { near: 0.12 }); yield 0.35; b.gait(null); yield b.sit(beside(t.with.seat, -0.45)); })());
    yield has(b); yield 0.5; b.act('drink', { seconds: 3.4 }); yield 1.6; a.lookAt(b); yield 1.9; a.lookAt(null); yield 0.6; b.lookAt(a); yield b.handTo(a); yield has(a); b.lookAt(null); yield 0.4; a.lookAt(can); yield 1.3; a.lookAt(you(t)); yield 0.9; yield a.act('shrug'); a.lookAt(null); yield a.act('drink', { seconds: 3 });
  },
};
/** It only wants to sleep. */
const GOOD_NIGHT: Scene = {
  title: 'Good night, Kevin', moves: 'lie yawn walk_ape hush', people: 2, cast: ['man_checked_shirt', 'creature_ape'], marks: [[0.45, 0.35, -80], [3.3, 4.2, 200]], most: 50, code: "yield joe.act('lie')",
  ready(t) { const l = lampBy(t, t.at(0, 3.3, 0.5), 2); if (l) l.on = true; },
  *play(t) {
    const { a, b } = t, lamp = lampBy(t, t.at(0, 3.3, 0.5), 2); yield a.act('yawn', { speed: 1.4 }); const down = a.act('lie'); yield 2.2; yield* walks(b, 'ape', t.at(0.95, 1.6)); yield down; b.lookAt(a); yield 1.2; b.lookAt(you(t)); yield 0.6; yield b.act('hush'); b.lookAt(null); yield b.face(t.turn(-80)); yield b.act('lie'); yield 1.2; yield a.say('Good night, Kevin.'); yield 1; if (lamp) lamp.on = false; noise(t, 'switch_light', t.at(0, 3.3, 0.5)); yield 2.2;
  },
};
/** Both of them have seen it. */
const PEEPERS: Scene = {
  title: 'There is somebody in there', moves: 'look_closely creep walk_ape nod run_panicked charge_ape', people: 2, cast: ['woman_parka', 'creature_ape'], marks: [[-2.6, 0.1, 90], [5.0, -0.5, 95]], most: 40, code: "yield joe.act('look_closely', { seconds: 7 })",
  ready(t) { const l = lampBy(t, t.at(-0.3, 1.9, 1.5), 2); if (l) l.on = true; },
  *play(t) {
    const { a, b } = t, pane = t.at(0, 1.1, 1.35), lamp = lampBy(t, t.at(-0.3, 1.9, 1.5), 2); (a as any).crouch = true; const creep = a.goTo(t.at(-0.72, 0.12), { near: 0.08 }); yield 0.9; b.gait('ape'); const come = b.goTo(t.at(-0.02, 0.02), { near: 0.1 }); yield creep; (a as any).crouch = false; yield a.face(pane); a.lookAt(pane); void a.act('look_closely', { seconds: 9 });
    yield come; yield 0.55; b.gait(null); yield b.face(pane); b.lookAt(pane); yield 0.6; void b.act('look_closely', { seconds: 9 }); yield 1.4; yield a.say('There is somebody in there.'); yield b.act('nod', { speed: 1.4 }); yield 0.5; a.stop(); a.lookAt(b); yield 0.5; b.stop(); b.lookAt(a); yield 1.2; a.lookAt(pane); b.lookAt(pane); yield 0.7; noise(t, 'knock_pound', pane); if (lamp) lamp.on = false; yield 0.35;
    yield* parts(t, bolts(a, t.at(-1.6, -0.6), t.at(-6, 0)), (function* () { yield 0.1; b.lookAt(null); yield b.face(t.turn(-95)); b.gait('ape_charge'); yield b.goTo(t.at(5.6, -0.8), { near: 0.8, speed: 1.75 }); yield 0.4; b.gait(null); yield 0.3; })()); yield 0.6; if (lamp) lamp.on = true;
  },
};
/** Two who are careful, back to back. One of them is a ghost, by trade. */
const BACK_TO_BACK: Scene = {
  title: 'Two careful people', moves: 'walk_backwards run_panicked', people: 2, cast: ['man_feed_cap', 'man_balding'], marks: [[3.3, 3.6, 45], [0.45, -1.1, 180]], most: 34, code: 'joe.goTo(corner, { facing: there })',
  ready(t) { dons(t.b, own(t, 'ghost_sheet')); t.a.hold('torch'); },
  *play(t) {
    const { a, b } = t; (a as any).ready = 1; void b.act('hands_in_pockets', { seconds: 30 }); b.lookAt(t.at(0.55, -5, 5)); /* chin up and hands still, or they come through the sheet */ const x = a.goTo(t.at(0.6, 1.48), { facing: t.at(5, 5.4), near: 0.1, speed: 0.7 }); yield 1.6; const y = b.goTo(t.at(0.12, 0.85), { facing: t.at(0.6, -6), near: 0.1, speed: 0.55 }); yield x; yield y; yield 1; a.lookAt(b); yield 0.9; b.lookAt(a); yield 1.1;
    yield* parts(t, (function* () { (a as any).ready = 0; yield* bolts(a, t.at(-0.6, 2.6), t.at(-5.2, 3.4)); })(), (function* () { yield 0.25; yield* bolts(b, t.at(-1.2, 0.6), t.at(-5.6, 0.3)); })());
  },
};
/** Something in there wants to play. */
const PLAY_WITH_ME: Scene = {
  title: 'Something in there wants to play', moves: 'throw_ball what_was_that catch_ball chuckle', people: 2, cast: ['man_checked_shirt', 'creature_ape'], marks: [[0.1, 2.6, 180], [-0.05, -0.35, 0]], most: 46, code: "yield joe.act('throw_ball', { with: creature })",
  *play(t) {
    const { a, b } = t, wood = t.at(0, 0, 1.3), back = function* (p: Person, i: number): Strand { yield p.goTo(t.mark(i).at, { near: 0.12 }); yield p.face(t.mark(1 - i).at); }; a.lookAt(wood); yield a.act('what_was_that', { speed: 1.3 }); yield 0.2; yield a.act('throw_ball', { with: b }); yield 1; a.lookAt(you(t)); yield 0.8; a.lookAt(wood); yield 0.3; yield b.act('throw_underhand', { with: a }); yield 0.4; a.lookAt(you(t)); yield 0.8; a.lookAt(wood);
    yield* parts(t, back(a, 0), back(b, 1)); yield a.act('throw_ball', { with: b }); yield 0.5; yield b.act('throw_underhand', { with: a }); yield 0.2; yield* parts(t, (function* () { yield a.goTo(t.mark(0).at, { near: 0.15 }); a.lookAt(you(t)); yield a.act('chuckle', { speed: 1.4 }); })(), back(b, 1)); a.lookAt(null);
  },
};
/** It stands as long as somebody looks. He who looks away finds it nearer; he who never does tires it out. */
const GRANDMOTHER: Scene = {
  title: 'Do not look away', moves: 'stalk stand_frozen ape_scratch shrug', people: 2, cast: [null, 'creature_ape'], marks: [[3.2, -6.4, 20], [-1.7, 1.9, 162]], most: 60, code: 'creature.stalk(g.player)',
  *play(t) {
    const { b } = t, g = t.g, near = [t.at(-0.8, 0.35), t.at(0.1, -1.1), t.at(0.75, -2.5)], seen = (): boolean => !!g.cam.inFrame(b.position.clone().setY(b.position.y + 1.2)); let at = 0, still = 0, was = g.time, poses = false; b.lookAt(you(t));
    for (;;) {
      yield; const dt = g.time - was; was = g.time; if (seen()) { if (b.busy === 'walk') b.stop(); else if (!poses) { poses = true; void b.act('stand_frozen', { seconds: 40 }); } still += dt; if (still > (at ? 9 : 5)) break; continue; } // looked at: not a hair moves
      still = 0; if (b.busy === 'walk') continue; if (at >= near.length) break; if (poses) { poses = false; b.stop(); } void b.goTo(near[at++]!, { near: 0.1, speed: 2.4 });
    }
    b.stop(); yield seen; yield b.face(you(t)); yield 0.6; if (at >= near.length) { yield b.act('wave'); yield 0.4; } else { yield b.act('ape_scratch', { speed: 1.5 }); yield 0.3; yield b.act('shrug'); } b.lookAt(null);
  },
};
/** A hundred kilos of terror, as ordered. */
const HUNGRIER: Scene = {
  title: 'Once more, but hungrier', moves: 'charge_ape action chest_beat nod walk_ape', people: 2, cast: ['woman_leather_jacket', 'creature_ape'], marks: [[1.15, 0.35, -20], [4.2, 6.9, 145]], most: 44, code: "creature.gait('ape_charge'); creature.goTo(you)",
  *play(t) {
    const { a, b } = t; a.lookAt(b); yield 0.6; void a.act('action'); yield 0.7; yield a.say('And action!'); yield 0.5; noise(t, 'creature_growl', b.position); b.gait('ape_charge'); yield b.goTo(t.at(0.2, 2.2), { near: 0.9, speed: 1.8 }); yield b.goTo(t.at(-1.05, -0.1), { near: 0.15, speed: 1.75 }); yield 0.4; b.gait(null); b.lookAt(you(t)); yield b.face(you(t)); yield b.act('chest_beat', { seconds: 2.8 }); yield 1.2;
    b.lookAt(a); a.lookAt(b); yield 0.5; yield a.say('Lovely. Once more, but hungrier.'); yield 0.3; yield b.act('nod', { speed: 1.2 }); b.lookAt(null); yield b.face(t.at(-0.2, 2)); b.gait('ape'); yield b.goTo(t.at(-0.1, 2), { near: 0.6 }); yield b.goTo(t.at(2.6, 5), { near: 0.5 }); yield 0.4; b.gait(null); yield 0.4;
  },
};
/** Not now. Not here. Not you either. */
const SNEEZE: Scene = {
  title: 'Quiet, please', moves: 'tiptoe hush sneeze stop hold_nose relief', people: 2, cast: ['man_down_jacket', 'guard_old'], marks: [[-3.4, -0.35, 90], [1.75, 0.75, 195]], most: 40, code: "joe.gait('tiptoe'); joe.goTo(there)",
  *play(t) {
    const { a, b } = t; b.lookAt(a); a.gait('tiptoe'); const walk = a.goTo(t.at(0.05, -0.35), { near: 0.1 }); yield 1.4; yield b.act('hush'); yield walk; yield 0.2; a.gait(null); void a.act('sneeze', { speed: 0.75 }); yield 0.75; void b.act('stop'); a.act('hold_nose', { seconds: 2.6 }); yield 2.9; a.stop(); yield 0.3; a.lookAt(b); yield* parts(t, (function* () { yield a.act('relief', { speed: 1.4 }); })(), (function* () { yield 0.4; yield b.act('relief', { speed: 1.4 }); })());
    a.lookAt(null); a.gait('tiptoe'); const on = a.goTo(t.at(-0.15, 1.5), { near: 0.15 }); yield 1.9; yield b.act('sneeze', { speed: 1.2 }); yield on; yield 0.45; a.gait(null); yield 0.2; yield a.face(b); a.lookAt(b); yield 0.6; yield a.act('hush'); a.lookAt(null); b.lookAt(null);
  },
};
/** There is a sign on the moon. */
const DO_NOT_HOWL: Scene = {
  title: 'Hot. Do not howl.', moves: 'howl loosen_up no_idea facepalm tiptoe', people: 2, cast: ['man_white_shirt', 'woman_leather_jacket'], marks: [[-0.75, 1.7, 60], [1.0, 0.55, -40]], most: 40, code: "yield joe.act('howl')",
  ready(t) { dons(t.a, own(t, 'monster_head')); const moon = t.g.scene.getObjectByName('the moon') as any; if (moon) { moon.on = true; moon.flicker = 0; } },
  *play(t) {
    const { a, b } = t, moon = t.g.scene.getObjectByName('the moon') as any, at = t.with.lamp.position.clone(); b.lookAt(a); yield a.act('loosen_up'); yield a.face(at); a.lookAt(at); yield 0.6; void a.act('howl'); yield 3.1;
    try {
      if (moon) moon.flicker = 0.9; noise(t, 'electric_arc', at, 1.5); yield 0.8; if (moon) { moon.flicker = 0; moon.on = false; }
      yield 1.4; b.lookAt(at); yield 0.6; yield a.face(b); a.lookAt(b); yield 0.3; yield a.act('no_idea', { speed: 1.2 });
    } finally { if (moon) { moon.on = true; moon.flicker = 0; } }
    noise(t, 'switch_light', at, 2); b.lookAt(a); yield 0.5; yield b.say('It is on the sign.'); yield 0.3; void b.act('facepalm'); yield 0.9; a.lookAt(null); a.gait('tiptoe'); yield a.goTo(t.at(-0.8, 5.4), { near: 0.3 }); yield 0.4; a.gait(null); yield 0.4;
  },
};

// ------------------------------------------------------------------------------------------------ behind the scenes
/** Terror is a craft: a tennis ball, yes; a real monster, not now. */
const TENNIS_BALL: Scene = {
  title: 'Be afraid of the tennis ball', moves: 'cower gasp scared roar chest_beat hush hang_head', people: 2, cast: ['woman_short_blond', 'creature_ape'], marks: [[-0.35, 1.1, 24], [2.6, -0.7, 60]], most: 48, code: "june.act('scared', { seconds: 5 })",
  *play(t) {
    const { a, b } = t, ball = t.with.monster.position.clone(); a.lookAt(ball); yield 0.5; yield a.act('gasp', { speed: 1.3 }); void a.act('scared', { seconds: 5 }); yield 0.3; yield b.goTo(t.at(0.95, 0.5), { near: 0.12 }); yield b.face(a); yield 0.3; yield b.act('roar'); yield 0.6;
    a.lookAt(b); yield 0.8; yield a.act('hush'); a.lookAt(ball); yield 0.4; void a.act('cower', { seconds: 9 }); yield 1.2; b.lookAt(ball); yield 1.2; b.lookAt(a); yield 0.5; yield b.act('chest_beat', { seconds: 2.4 }); yield 0.7; b.lookAt(null); b.act('hang_head', { seconds: 2 }); yield 1.8; b.stop(); yield* walks(b, 'sad', t.at(2.9, -0.9), 0.2); a.stop(); yield 0.4;
  },
};
/** The ape rehearses as well, when nobody is there. */
const REHEARSAL: Scene = {
  title: 'He does his own stunts', moves: 'gorilla_charge applaud thumbs_up', people: 2, cast: ['woman_short_blond', 'creature_ape'], marks: [[2.2, 0.45, 0], [1.3, -1.1, 39]], most: 36, code: "yield creature.act('gorilla_charge')",
  *play(t) { const { a, b } = t; a.lookAt(b); yield 0.4; const x = b.act('gorilla_charge'); yield 8.6; void a.act('applaud', { seconds: 4 }); yield x; yield 0.3; yield b.face(a); b.lookAt(a); yield 0.4; yield b.act('thumbs_up'); a.lookAt(null); b.lookAt(null); },
};
/** It goes from one to the next, and nobody can do anything about it. */
const YAWN: Scene = {
  title: 'It goes round', moves: 'sit_yawn', people: 4, cast: ['woman_short_blond', 'man_afro', 'man_balding', 'creature_ape'], marks: [[1.68, -0.6, 0], [0.96, -0.55, 0], [0.06, -0.5, 0], [-0.8, -0.6, 0]], most: 44, code: "yield joe.act('sit_yawn')",
  ready(t) { const { a, b, c, d } = t, w = t.with; for (const [p, q, turn] of [[a, w.seat5, -5], [b, w.seat3, 5], [c, w.seat, 1], [d, w.seat2, -3]] as const) seats(t, p, q === w.seat ? soft(q).position : q.position.clone(), turn); },
  *play(t) {
    const { a, b, c, d } = t, after = (s: number, p: Person): Strand => (function* () { yield s; yield p.act('sit_yawn'); })(); yield () => [a, b, c, d].every(sits); yield 0.8; yield* parts(t, after(0, a), after(2.6, b), after(5.4, c), after(8.6, d));
    yield 0.5; for (const p of [d, c, b, a]) { p.lookAt(you(t)); yield 0.35; } yield 3; for (const p of [a, b, c, d]) p.lookAt(null); yield 0.4; // and now you
  },
};
/** The question was short. */
const HE_SAYS: Scene = {
  title: 'He says it was fine', moves: 'interview explain_big chest_beat roar film_news hold_boom', people: 4, cast: ['woman_brown_jacket', 'creature_ape', 'man_diamond_sweater', 'man_afro'], marks: [[0.5, 0.05, -62], [-0.55, -0.05, 58], [1.75, 1.45, -128], [1.8, -0.6, 136]], most: 50, code: 'june.interview(creature)',
  *play(t) {
    const { a, b, c, d } = t; c.lookAt(b); c.act('film_news', { seconds: 30 }); d.lookAt(b); d.act('hold_boom', { seconds: 30 }); a.lookAt(b); b.lookAt(a); a.hold('microphone'); yield 0.8; a.interview(b); yield a.say('How was it, working with her?'); yield 0.6;
    yield b.act('explain_big', { speed: 1.3 }); yield b.act('chest_beat', { seconds: 2.6 }); yield b.act('roar', { speed: 1.1 }); yield b.act('sad', { seconds: 2.4 }); yield 0.9; a.interview(null); a.lookAt(you(t)); yield 0.8; yield a.say('He says it was fine.'); yield 0.6; b.lookAt(you(t)); yield b.act('nod'); yield 0.6; a.lookAt(null); b.lookAt(null);
  },
};
/** He puts on his work clothes and looks into the mirror. */
const MIRROR: Scene = {
  title: 'He had not expected that', moves: 'put_on_mask flinch finger_gun', people: 1, cast: ['man_white_shirt'], marks: [[0.35, 0.25, 8]], most: 30, code: "yield joe.act('put_on_mask')",
  ready(t) { dons(t.a, null); takes(t, t.a, own(t, 'monster_head')); },
  *play(t) { const { a } = t; yield 0.4; yield a.act('put_on_mask'); yield a.goTo(t.at(0.25, 0.75), { near: 0.1 }); a.lookAt(t.with.mirror); yield 0.9; yield a.act('flinch'); yield 0.3; a.lookAt(null); yield a.face(you(t)); a.lookAt(you(t)); yield 0.4; yield a.act('finger_gun'); a.lookAt(null); yield 0.4; },
};
/** Half an hour among colleagues. Then the slate claps, and for four seconds everybody is what he is paid for. */
const LUNCH: Scene = {
  title: 'Lunch is half an hour', moves: 'this_big sit_talk laugh_hard clap_slate roar gasp cut this_small chuckle', people: 4, view: [2.3, -1.28], look: [-0.1, 2.62, 0.8], cast: ['woman_pink_blouse', 'creature_ape', 'man_white_shirt', 'man_waistcoat'], marks: [[-1.9, 0.4, 60], [-1.7, 3.9, 120], [1.6, 3.3, -90], [-1.4, 5.4, 160]], most: 44, code: "yield walt.act('clap_slate')",
  ready(t) { const { seat, seat2 } = t.with, on = (s: THREE.Object3D, ahead: number): THREE.Vector3 => s.position.clone().add(t.at(0, ahead).sub(t.at(0, 0))); dons(t.c, own(t, 'monster_head')); seats(t, t.b, on(seat2, 0.65), -90); seats(t, t.a, on(seat2, -0.35), -90); seats(t, t.c, on(seat, 0.25), 90); },
  *play(t) {
    const { a: b, b: a, c, d } = t; let on = false, off = false; yield () => sits(a) && sits(b) && sits(c); a.lookAt(c); b.lookAt(a); c.lookAt(a); yield 0.4;
    yield* parts(t, (function* () { a.act('sit_talk', { seconds: 2 }); yield 2; yield a.act('this_big'); a.lookAt(b); yield () => on; yield a.act('roar'); yield () => off; yield 0.5; a.lookAt(b); yield 0.3; yield a.act('this_small'); })(),
      (function* () { yield () => on; b.lookAt(c); yield b.act('gasp'); yield () => off; b.lookAt(a); yield 1.9; yield b.act('chuckle', { speed: 1.4 }); })(),
      (function* () { yield () => plays(a) === 'this_big'; yield 1.4; void c.act('laugh_hard', { speed: 1.2 }); yield () => on; yield 0.15; yield c.act('roar'); yield () => off; c.lookAt(a); yield 2.2; yield c.act('nod', { speed: 1.2 }); })(),
      (function* () { yield 3; yield d.goTo(t.at(-0.05, 3.95), { near: 0.1 }); yield d.face(t.turn(180)); yield 0.2; const slate = d.act('clap_slate'); yield 1.85; on = true; yield slate; yield 1.4; d.say('Cut! Thank you.'); yield d.act('cut'); off = true; yield 1; d.lookAt(b); })()); d.lookAt(null);
  },
};
/** Two polite people and one cup. */
const LAST_COFFEE: Scene = {
  title: 'Coffee, one', moves: 'after_you drink_coffee shrug', people: 3, view: [3.1, 0.5], look: [0, 1, 1.12], cast: ['man_waistcoat', 'woman_blue_blouse', 'creature_ape'], marks: [[1.75, 2.1, -130], [-1.7, 2.1, 130], [-2.9, -0.7, -40]], most: 40, code: "yield joe.act('after_you')",
  ready(t) { lays(t, own(t, 'coffee_cup'), t.at(-0.05, 0.98, 0.768), 200); },
  *play(t) {
    const { a, b, c } = t, cup = own(t, 'coffee_cup'), taken = () => (c as any).holding('right') === cup; let gone = false;
    yield* parts(t, (function* () { yield a.goTo(t.at(0.35, 1.72), { near: 0.08 }); a.lookAt(cup); yield a.face(t.turn(190)); yield 0.4; a.lookAt(b); yield 0.4; yield a.act('after_you'); a.lookAt(cup); yield taken; a.lookAt(c); yield () => gone; yield 0.5; a.lookAt(b); yield 0.9; yield a.act('shrug'); yield 0.4; })(),
      (function* () { yield 0.15; yield b.goTo(t.at(-0.75, 1.72), { near: 0.08 }); b.lookAt(cup); yield b.face(t.turn(170)); yield 0.35; b.lookAt(a); yield 2.7; yield b.act('after_you'); b.lookAt(cup); yield taken; yield 0.3; b.lookAt(c); yield () => gone; yield 0.7; b.lookAt(a); yield 0.9; yield b.act('shrug'); yield 0.4; })(),
      (function* () { yield 4.4; yield c.goTo(t.at(0.25, 0.08), { near: 0.1 }); const sips = c.act('drink_coffee', { on: cup }); yield taken; yield 0.5; yield c.face(you(t)); yield sips; yield c.face(t.at(-0.2, 1.7)); yield c.act('nod', { speed: 1.3 }); gone = true; yield c.goTo(t.at(-3.2, -0.9), { near: 0.4 }); })());
  },
};
/** Whatever you say, it is a sandwich. */
const THE_USUAL: Scene = {
  title: 'The usual', moves: 'this_big count_on_fingers delighted wait_a_moment nod', people: 3, cast: ['man_balding', 'woman_navy_suit', 'man_waistcoat'], marks: [[0.45, -0.1, 0], [-1.2, -0.35, 90], [0.15, 1.12, 180]], most: 46, code: "yield joe.act('this_big')",
  ready(t) { away(own(t, 'sandwich', 's1'), own(t, 'sandwich', 's2'), own(t, 'sandwich', 's3')); },
  *play(t) {
    const { a, b, c } = t, s1 = own(t, 'sandwich', 's1'), s2 = own(t, 'sandwich', 's2'), s3 = own(t, 'sandwich', 's3'), top = t.at(0.12, 0.56, 1.13), mouth = t.at(0.12, 0.56, 1.2);
    const serves = function* (o: THREE.Object3D): Strand { t.g.scene.add(o); o.visible = true; c.hold(o); yield 0.1; c.reach(mouth, 'right'); yield 0.75; c.hold(null, 'right'); lays(t, o, top, 90); yield 0.15; c.reach(null, 'right'); yield 0.4; }, takesIt = function* (p: Person, o: THREE.Object3D): Strand { p.reach(top, 'right'); yield 0.6; p.hold(o, 'right'); p.reach(null, 'right'); yield 0.5; };
    b.lookAt(a); c.lookAt(a); a.lookAt(c); yield 0.4; yield a.act('this_big'); yield a.act('count_on_fingers', { speed: 1.1 }); yield 0.2; yield c.act('nod', { speed: 1.5 }); yield* serves(s1); yield 0.4; yield a.act('delighted'); yield* takesIt(a, s1); a.lookAt(null); const off = a.goTo(t.at(3.6, -1), { near: 0.4 }); yield 0.8;
    yield b.goTo(t.at(0.2, -0.1), { near: 0.1 }); yield b.face(c); b.lookAt(c); c.lookAt(b); yield 0.2; const order = b.act('wait_a_moment'); yield 0.7; yield* serves(s2); b.lookAt(s2); yield 0.9; b.lookAt(c); yield 0.9; yield order; yield c.act('nod', { speed: 1.5 }); yield* takesIt(b, s2); b.lookAt(null); yield off; const go = b.goTo(t.at(-3.4, -1.2), { near: 0.4 }); yield 1.4; c.lookAt(you(t)); yield 0.9; yield* serves(s3); yield 0.3; yield c.act('nod', { speed: 1.3 }); yield go; c.lookAt(null);
  },
};
/** It is for the star. The star does not answer. Not at once. */
const STARS_COFFEE: Scene = {
  title: 'It is for the star', moves: 'knock_and_listen drink flinch put_down_floor', people: 1, cast: ['man_waistcoat'], marks: [[0, -0.05, 0]], most: 36, code: "yield joe.act('knock_and_listen', { on: door })",
  ready(t) { takes(t, t.a, own(t, 'coffee_cup'), 'left'); },
  *play(t) {
    const { a } = t, { door } = t.with, cup = own(t, 'coffee_cup'); yield 0.4; yield a.act('knock_and_listen', { on: door }); yield 0.9; a.lookAt(cup); yield 1; a.lookAt(you(t)); yield 0.9; a.lookAt(null); yield a.act('drink', { seconds: 5, hand: 'left' }); yield 0.6;
    noise(t, 'knock_door', door.position); yield 0.2; a.lookAt(door.position); yield a.act('flinch'); yield 0.3; a.lookAt(cup); yield 0.9; a.lookAt(null); yield a.act('put_down_floor', { hand: 'left' }); yield a.act('hands_behind', { seconds: 2.5 });
  },
};
/** A real one, and one who can act. */
const JURY: Scene = {
  title: 'The jury is not convinced', moves: 'thumbs_down ape_about chest_beat play_monkey thumbs_up applaud hang_head', people: 4, cast: ['man_beige_sweater', 'woman_navy_suit', 'creature_ape', 'man_dark_tshirt'], marks: [[0.45, 0.1, 0], [-0.65, 0.1, 0], [0.9, 4, 180], [2.6, 3.4, 170]], most: 50, code: "creature.act('ape_about', { seconds: 12 })",
  ready(t) { const { seat, seat2 } = t.with; seats(t, t.a, seat.position.clone(), 0); seats(t, t.b, seat2.position.clone(), -4); },
  *play(t) {
    const { a, b, c, d } = t; let out = false;
    yield* parts(t, (function* () { yield () => sits(a); a.lookAt(c); yield 5.4; a.lookAt(b); yield 1; yield a.act('thumbs_down'); a.lookAt(d); yield () => out; yield 5.6; a.lookAt(b); yield 0.5; a.lookAt(d); yield a.act('thumbs_up'); yield a.act('applaud', { seconds: 3 }); })(),
      (function* () { yield () => sits(b); b.lookAt(c); yield 5.6; b.lookAt(a); yield 0.8; yield b.act('thumbs_down'); b.lookAt(d); yield () => out; yield 6; yield b.act('applaud', { seconds: 4 }); })(),
      (function* () { yield 0.3; yield c.goTo(t.at(0.5, 2.1), { near: 0.1 }); yield c.face(t.turn(180)); c.act('ape_about', { seconds: 4 }); yield 4; c.stop(); yield c.act('chest_beat', { seconds: 3 }); yield 2.2; c.act('hang_head', { seconds: 2 }); yield 1.8; c.stop(); c.gait('sad'); out = true; yield c.goTo(t.at(3.2, 3.4), { near: 0.3 }); yield 0.3; c.gait(null); yield c.face(d); })(),
      (function* () { yield () => out; yield 0.8; yield d.goTo(t.at(0.5, 3.1), { near: 0.15 }); yield d.face(t.turn(180)); yield d.act('play_monkey'); yield 1.6; yield d.act('bow', { speed: 1.2 }); })());
  },
};
/** They have seen everybody. Except you. Whoever moves has a part; whoever stands there like a tripod hears what everybody hears. */
const NEXT_PLEASE: Scene = {
  title: 'And what can you do?', moves: 'beckon write', people: 2, cast: ['man_beige_sweater', 'woman_navy_suit'], marks: [[0.45, 0.1, 0], [-0.65, 0.1, 0]], most: 40, code: 'joe.lookAt(g.player)',
  ready(t) { const { seat, seat2 } = t.with; seats(t, t.a, seat.position.clone(), 0); seats(t, t.b, seat2.position.clone(), -4); },
  *play(t) {
    const { a, b } = t, g = t.g, p = you(t), was = p.position.clone(); let done = 0, turned = 0, h = p.heading, low = false; yield () => sits(a) && sits(b); yield 0.4; b.lookAt(p); yield 0.4; a.lookAt(p); yield 0.6; yield a.say('And what can you do?'); void a.act('beckon');
    for (const from = g.time; g.time - from < 7; ) { yield; done += Math.min(0.12, p.position.distanceTo(was)); was.copy(p.position); turned += Math.min(12, Math.abs(((p.heading - h + 540) % 360) - 180)); h = p.heading; if (!!p.crouching !== low) { low = !low; done += 1.5; } } // up and down counts more than to and fro
    const part = done > 3.5 || turned > 330; void b.act('write', { seconds: 3 }); yield 2.2; a.lookAt(b); yield 1; b.lookAt(a); yield 0.8; a.lookAt(p); b.lookAt(p); yield 0.4;
    if (part) { void b.act('applaud', { seconds: 4 }); yield 0.5; yield a.act('thumbs_up'); yield a.say('You start on Monday.'); } else { yield b.act('shake_head', { speed: 1.2 }); yield a.say('Thank you. We will call you.'); } yield 0.6; a.lookAt(null); b.lookAt(null);
  },
};
/** The producer thinks. This is how he gets his best ideas. Only one has seen it, and that is you. */
const HOLE_ONE: Scene = {
  title: 'Hole one of one', moves: 'golf_putt grab_head feel_watched look_at_watch fist_pump applaud hush', people: 2, cast: ['man_sports_jacket'], marks: [[0.95, 1.05, 90], [1.75, 3.3, 165]], most: 38, code: "yield joe.act('golf_putt', { on: ball })",
  ready(t) { lays(t, own(t, 'golf_ball'), t.at(0, 1.12, 0.021)); },
  *play(t) {
    const { a, b } = t, ball = own(t, 'golf_ball'), hole = t.at(0, 3.9, 0.021); b.lookAt(ball); yield 0.4; a.lookAt(hole); yield 0.9; a.lookAt(null); const putt = a.act('golf_putt', { on: ball }); yield () => a.busy === 'golf_putt'; yield 1.15; yield* parts(t, glides(t, ball, t.at(-0.07, 3.45, 0.021), 2.3), (function* () { a.lookAt(ball); yield putt; })());
    yield 0.3; const no = a.act('grab_head', { speed: 1.3 }); yield 1.2; b.lookAt(t.at(4, 9, 1.6)); yield no; void b.act('look_at_watch'); yield a.act('feel_watched', { seconds: 2.4 }); a.lookAt(null); const walk = a.goTo(t.at(0.3, 3.62), { near: 0.1 }); yield () => a.position.distanceTo(ball.position) < 0.55 || walk.done; yield* parts(t, glides(t, ball, t.at(0, 3.9, -0.06), 0.55), (function* () { yield walk; yield a.goTo(t.at(0.66, 4.12), { near: 0.1 }); })());
    yield 0.35; b.lookAt(hole); yield a.face(hole); a.lookAt(hole); yield 0.4; void b.act('applaud', { seconds: 3.6 }); yield a.act('fist_pump', { speed: 1.2 }); a.lookAt(you(t)); b.lookAt(a); yield 0.9; yield a.act('hush'); a.lookAt(null); b.lookAt(null);
  },
};
/** He has got the part. The list is from yesterday. */
const THE_LIST: Scene = {
  title: 'He has got the part', moves: 'delighted point_at hug hang_head arm_round', people: 2, cast: ['man_afro', 'man_waistcoat'], marks: [[-0.1, -0.7, 0], [-0.98, 0.15, 30]], most: 44, code: "yield walt.act('arm_round', { with: joe })",
  *play(t) {
    const { a, b } = t, line = t.at(-0.15, 1.05, 1.42), date = t.at(-0.42, 1.05, 1.86); b.lookAt(line); yield a.goTo(t.at(-0.1, 0.32), { near: 0.08 }); yield a.face(line); a.lookAt(line); yield 0.4; yield a.pointAt(line, { seconds: 2.2 }); yield 0.3; const joy = a.act('delighted'); yield 0.8; b.lookAt(a); yield joy; a.lookAt(b); yield 0.3; yield a.act('hug', { with: b, seconds: 3 });
    b.lookAt(line); yield 1; b.lookAt(date); yield 0.8; void b.pointAt(date, { seconds: 2.4 }); yield 0.7; a.lookAt(date); yield 1.7; yield b.say('That is yesterday.'); a.lookAt(null); void a.act('hang_head', { seconds: 3 }); yield 1.4; a.stop(); yield b.act('arm_round', { with: a, seconds: 4 }); yield 0.3;
  },
};
/** A door, a wall, no house, and somebody at home. */
const WHO_IS_THERE: Scene = {
  title: 'Somebody is at home', moves: 'knock try_door run_panicked shrug', people: 2, cast: ['man_beige_sweater', 'creature_ape'], marks: [[0.05, 0.2, 0], [0.02, 2.2, 180]], most: 46, code: "yield joe.act('knock', { on: door })",
  ready(t) { const { door } = t.with; door.locked = false; if (door.angle > 1) door.close(0.4); door.locked = true; },
  *play(t) {
    const { a, b } = t, { door } = t.with; yield a.act('knock', { on: door, speed: 1.2 }); yield 0.6; yield b.act('knock', { on: door, speed: 1.2 }); a.lookAt(door.position); yield 0.4; a.lookAt(you(t)); yield 1; a.lookAt(null); yield a.act('try_door', { on: door, speed: 1.4 });
    yield a.goTo(t.at(2.5, -0.1), { near: 0.6 }); /* out of the way of the beam that holds the wall */ const round = a.goTo(t.at(2.4, 2.35), { near: 0.2 }); yield () => a.position.distanceTo(t.at(2.4, 2.35)) < 1; b.lookAt(a); yield b.face(a); yield round; a.lookAt(b); yield a.face(b); yield 0.7; // and for him it is open
    yield* parts(t, bolts(a, t.at(2.7, 0.4), t.at(4.2, -4.5)), (function* () { yield 0.9; door.locked = false; b.lookAt(null); yield b.goTo(t.at(0.05, 0.45), { near: 0.12 }); b.lookAt(a); yield 1.2; b.lookAt(you(t)); yield 0.7; yield b.act('shrug'); b.lookAt(null); yield b.goTo(t.at(0.02, 2.2), { near: 0.2, shuts: true }); })());
  },
};
/** There is no glass in it that would do that. */
const TWIN: Scene = {
  title: 'The mirror', moves: 'wave scratch_head flex thumbs_up peace_sign', people: 2, cast: ['man_diamond_sweater', 'man_diamond_sweater'], marks: [[0.3, -0.55, -8], [0.5, 2.0, 172]], most: 40, code: 'joe.lookAt(walt); walt.lookAt(joe)',
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); const same = (name: string, lag = 0.12): Strand => (function* () { const x = a.act(name, { hand: 'right' }); yield lag; const y = b.act(name, { hand: 'left' }); yield x; yield y; })();
    yield* parts(t, (function* () { yield a.goTo(t.at(0.46, 0.19), { near: 0.05 }); yield a.face(t.turn(0)); })(), (function* () { yield 0.1; yield b.goTo(t.at(0.46, 1.21), { near: 0.05 }); yield b.face(t.turn(180)); })()); yield 0.6; yield* same('wave'); yield 0.4; yield* same('scratch_head'); yield 0.4; yield* same('flex', 0.2); yield 0.4; const x = a.act('thumbs_up', { hand: 'right' }); yield 0.15; const y = b.act('peace_sign', { hand: 'left' }); yield 1.5; yield x; yield y; yield 0.7; a.lookAt(you(t)); yield 0.25; b.lookAt(you(t)); yield 1.4; a.lookAt(null); b.lookAt(null); yield 0.3;
  },
};
/** Fifteen metres wide, two feet deep, no ship. */
const CASTAWAY: Scene = {
  title: 'Two feet of sea', moves: 'wave_help shade_eyes drink nod', people: 2, cast: ['man_afro', 'woman_blue_blouse'], marks: [[0.05, 0.45, 0], [0.2, -0.75, 0]], most: 44, code: "joe.act('wave_help', { seconds: 6 })",
  ready(t) { takes(t, t.b, own(t, 'coffee_cup')); seats(t, t.b, t.with.seat.position.clone(), 0); },
  *play(t) {
    const { a, b } = t, sea = t.at(-3, 14, 1.2); a.lookAt(sea); b.lookAt(a); yield* parts(t, (function* () { yield a.act('shade_eyes', { seconds: 2.6 }); yield a.act('wave_help', { seconds: 6 }); a.act('catch_breath', { seconds: 2 }); })(), (function* () { yield 3; yield () => sits(b); yield b.act('drink', { seconds: 3.4 }); yield 1.4; yield b.say('Coffee?'); })());
    a.stop(); a.lookAt(b); yield 0.4; yield a.face(b); yield b.handTo(a); yield a.act('drink', { seconds: 3 }); yield a.handTo(b); yield a.act('nod', { speed: 1.3 }); yield a.face(t.turn(0)); a.lookAt(sea); yield 0.3; yield a.act('wave_help', { seconds: 4.5 }); a.lookAt(null);
  },
};
/** They have come from very far. It smells of soup. */
const IN_PEACE: Scene = {
  title: 'They came in peace', moves: 'peace_sign surrender yummy point_aside thank_you zombie_stagger', people: 3, cast: ['man_diamond_sweater', 'man_waistcoat', 'creature_tall'], marks: [[0.3, -0.9, 35], [-1.9, -0.9, -58], [0.15, 0.85, 180]], most: 44, code: "yield creature.act('peace_sign')",
  *play(t) {
    const { a, b, c } = t; a.lookAt(c); b.lookAt(c); yield 0.5; const comes = c.goTo(t.at(-0.5, 0.15), { near: 0.1 }); void a.act('surrender'); yield 0.5; void b.act('gasp'); yield comes; c.lookAt(a); yield 1; void b.act('arms_folded', { seconds: 14 }); yield c.act('peace_sign'); yield 0.5; a.stop(); yield 0.4; yield a.act('peace_sign'); yield 0.3; yield c.act('yummy'); yield 0.6; a.lookAt(b); b.lookAt(a); yield 0.9; a.lookAt(c); yield a.act('point_aside'); c.lookAt(t.at(-6, -3, 1.4)); yield 0.6; c.lookAt(a); yield c.act('thank_you'); c.lookAt(null); c.gait('dead'); const lunch = c.goTo(t.at(-6, 0.2), { near: 0.5 }); yield 1.4; a.lookAt(c); b.lookAt(c); yield 2.2; void b.act('shrug'); yield a.act('shrug'); yield lunch; yield 0.4; c.gait(null); yield 0.4;
  },
};
/** The best drunk of the whole studio. It is only that his bottle is real. */
const REAL_BOTTLE: Scene = {
  title: 'He plays it very well', moves: 'drunk_pick_up drink_bottle clap hand_over thumbs_up sway_drunk', people: 2, cast: ['man_heavy_coat', 'woman_short_blond'], marks: [[-1.75, -2.85, 45], [1.5, 0.65, 130]], most: 46, code: "yield joe.act('drunk_pick_up', { on: bottle })",
  ready(t) { lays(t, own(t, 'bottle_beer'), t.at(0.15, -0.75), 0); },
  *play(t) {
    const { a, b } = t, bottle = own(t, 'bottle_beer'); b.lookAt(a); yield a.act('drunk_pick_up', { on: bottle, speed: 1.5 }); a.hold(bottle); yield a.act('drink_bottle', { speed: 1.3 }); void b.act('clap', { seconds: 2 }); yield b.say('Cut! That was wonderful.'); a.lookAt(b); yield 0.2;
    yield a.act('hand_over', { with: b }); void a.act('thumbs_up'); yield 1.6; a.lookAt(null); const off = a.goTo(t.at(-4.6, 3.4), { near: 0.6 }); yield 0.4; yield b.face(t.at(-2.6, 2.4)); b.lookAt(bottle); yield 0.8; yield b.act('drink_bottle', { speed: 1.2 }); b.lookAt(bottle); yield 0.9; yield b.act('sway_drunk', { seconds: 3.6 }); yield off;
  },
};
/** The cart stands. The world drives. */
const SCENERY: Scene = {
  title: 'It is the trees that drive', moves: 'nod run catch_breath', people: 3, cast: ['woman_short_blond', 'man_balding', 'man_diamond_sweater'], marks: [[0.4, 0.3, 0], [-2.4, 3.1, 90], [-2.6, 3.9, 90]], most: 44, code: 'joe.goTo(there, { run: true })',
  ready(t) { const { a, b, c } = t; if (!(a as any).riding) void a.ride(t.with.car, 'driver', { climbs: false }); takes(t, b, own(t, 'plant_big_leaf', 'one')); takes(t, c, own(t, 'plant_potted', 'two')); },
  *play(t) {
    const { a, b, c } = t, { car } = t.with, lap = function* (p: Person, n: number, v: number): Strand { for (let i = 0; i < n; i++) { yield p.goTo(t.at(3.0, 3.1), { near: 0.35, speed: v - i * 0.5 }); (p as any).crouch = true; yield p.goTo(t.at(2.6, 3.9), { near: 0.4 }); yield p.goTo(t.at(-2.2, 3.9), { near: 0.4, speed: 2.2 }); (p as any).crouch = false; yield p.goTo(t.at(-2.4, 3.2), { near: 0.3 }); } }; let there = false;
    a.lookAt(t.at(-8, 1.7, 1.3)); yield 0.3; yield* parts(t, lap(b, 2, 3), (function* () { const from = t.g.time; while (!there) { car.controls.steer = Math.sin((t.g.time - from) * 1.1) * 0.3; yield; } car.controls.steer = 0; })(), (function* () { // left bend, right bend
      yield 1.7; yield* lap(c, 1, 2.8); yield 0.4; yield c.goTo(t.at(-1.3, 1.8), { near: 0.12, speed: 1.7 }); yield c.face(t.turn(-90)); c.act('catch_breath', { seconds: 7 }); yield 1; there = true; a.lookAt(c); yield 1; yield a.say('Are we there?'); yield 0.5; c.stop(); yield 0.4; c.lookAt(a); yield c.act('nod', { speed: 1.2 }); a.lookAt(null); c.lookAt(null); yield 0.4; })());
  },
};
/** For one minute it is hers. */
const FOR_A_MINUTE: Scene = {
  title: 'For one minute', moves: 'walk_catwalk press_photos wave stand_vain shake_head shrug', people: 2, cast: ['woman_blue_blouse', 'man_grey_jacket'], marks: [[2.6, 0.35, -90], [0.6, -2.5, -10]], most: 48, code: "joe.gait('catwalk'); joe.goTo(car)",
  *play(t) {
    const { a, b } = t, { car } = t.with; a.gait('catwalk'); const walk = a.goTo(t.at(0.35, 0.35), { near: 0.1 }); yield 0.7; b.lookAt(a); const come = b.goTo(t.at(0.05, -0.72), { near: 0.1 }); yield walk; yield 0.4; a.gait(null); yield a.face(b); yield come; a.lookAt(b); void b.act('press_photos'); yield a.act('wave'); void a.act('stand_vain'); yield 3.4; a.stop();
    b.hold('note_pad', 'left'); b.lookAt((b as any).holding('left')); yield 1.4; b.lookAt(a); yield 0.8; yield b.act('shake_head', { speed: 1.2 }); b.hold(null, 'left'); b.lookAt(null); const off = b.goTo(t.at(3.4, -3.6), { near: 0.4 }); yield 0.9; yield a.act('shrug'); a.lookAt(null); yield a.ride(car, 'passenger'); yield 0.8; a.lookAt(you(t)); yield 1.7; a.lookAt(null); yield off;
  },
};
/** SCENE 31: A MAN WAITS. He was too quick, a hundred and twelve times. */
const A_MAN_WAITS: Scene = {
  title: 'A man waits, take 113', moves: 'look_at_watch action wipe_tears cut nod', people: 3, cast: ['man_diamond_sweater', 'woman_brown_jacket', 'man_checked_shirt'], marks: [[-0.5, -0.4, 0], [-1.05, 2.7, 190], [3.0, 1.25, -90]], most: 46, code: "joe.act('look_at_watch')",
  ready(t) { const { carriage } = t.with; carriage.position.copy(t.at(1.7, 1.25, 0.12)); carriage.updateMatrixWorld(true); },
  *play(t) {
    const { a, b, c } = t, { carriage } = t.with, zero = t.at(0, 0), left = t.at(1, 0).sub(zero), along = (p: Person): number => p.position.clone().sub(zero).dot(left), gap = 1.3; const bars = (t.keep.bars ??= [-0.18, 0.18].map((x) => { const o = new THREE.Object3D(); o.position.set(x, 0.96, -0.84); carriage.add(o); return o; }));
    a.lookAt(carriage); b.lookAt(a); yield 0.4; void b.act('action'); yield b.say('A man waits. One hundred and thirteen.'); yield 0.3; const roll = c.goTo(t.at(-1.6 + gap, 1.25), { near: 0.05, speed: 0.55 }); (c as any).reach(bars[0], 'right'); (c as any).reach(bars[1], 'left');
    yield* parts(t, (function* () { while (!roll.done) { const l = Math.min(1.7, along(c) - gap); carriage.position.copy(t.at(l, 1.25, 0.12)); carriage.updateMatrixWorld(true); yield; } (c as any).reach(null, 'right'); (c as any).reach(null, 'left'); })(), (function* () { a.lookAt(t.at(-0.5, 9, 1.6)); yield 3.6; yield a.act('look_at_watch', { speed: 0.9 }); })(), (function* () { yield 5.2; yield b.act('wipe_tears', { speed: 1.2 }); })());
    yield 0.5; void b.act('cut'); yield b.say('Cut!'); a.lookAt(b); yield 1.2; yield b.say('A little slower.'); yield 0.4; yield a.act('nod'); a.lookAt(t.at(-0.5, 9, 1.6)); b.lookAt(null); yield 1.2;
  },
};

// ------------------------------------------------------------------------------------------------ what strangers asked for
/** The director, from somewhere behind the lamps. */
const VOICE = (t: Take): any => ({ voice: 'man_gravel', radio: 'megaphone', at: t.at(5.5, 6, 3), name: 'Megaphone' });
/** He makes fire as people did ten thousand years ago. Behind his back there is one already. (His own flame is that of a candle, for the flames of a big fire go with the wind, and small ones would go away.) */
const GAS: Scene = {
  title: 'The other one is gas', moves: 'warm_hands rub_fire cheer nod', people: 2, cast: ['man_miner', 'woman_parka'], marks: [[-0.55, 0.0, 158], [0.15, 3.0, -178]], most: 44, code: "yield joe.act('rub_fire', { seconds: 14 })",
  *play(t) {
    const { a, b } = t, g = t.g as any, ember = (t.keep.ember ??= new THREE.Object3D()) as THREE.Object3D, box = new THREE.Box3(), { fire } = t.with; g.scene.add(ember); void b.act('warm_hands', { seconds: 40 }); void a.act('rub_fire', { seconds: 30 }); const flame = own(t, 'candle_stub'); let smoke: any = null, glow: any = null; flame.scale.setScalar(2.3);
    try {
      yield 4.6; const stick = (a as any).holding('right'); if (stick) { box.setFromObject(stick); box.getCenter(ember.position).setY(box.min.y + 0.03); } else ember.position.copy(t.at(-0.4, -0.38, 0.03)); ember.updateMatrixWorld(true);
      smoke = g.fx.stream('smoke', ember, { size: 0.16, rate: 5 }); yield 2.4; b.lookAt(a); smoke.rate = 9; yield 3.6; lays(t, flame, ember.position.clone().add(new THREE.Vector3(0, -0.175, 0))); glow = g.fx.stream('embers', ember, { size: 0.12, rate: 4 }); yield 1; b.stop(); yield a.act('stand'); a.lookAt(you(t)); void a.act('cheer', { seconds: 2.6 }); yield a.say('Fire! I have made fire!', { loud: true }); yield 0.4;
      b.lookAt(fire); void b.pointAt(fire, { seconds: 2.2 }); yield 0.5; yield b.say('And that one?'); a.lookAt(null); yield a.face(fire); a.lookAt(fire); yield 1; b.lookAt(a); a.lookAt(b); yield a.say('That is gas.'); yield 0.3; yield b.act('nod', { speed: 1.2 });
    } finally { smoke?.stop(); glow?.stop(); away(flame); } a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** A wood of plaster, and the mosquitoes are real. */
const DRINKS: Scene = {
  title: 'And you are the monster here?', moves: 'slap_mosquito shake_head wave', people: 2, cast: ['man_down_jacket', 'creature_ape'], marks: [[0.3, -0.1, 0], [1.25, 0.5, 0]], most: 44, code: "yield joe.act('slap_mosquito')",
  ready(t) { const { a, b } = t, s = t.with.seat; seats(t, a, beside(s, 0.45).position, 182); seats(t, b, beside(s, -0.45).position, 182); },
  *play(t) {
    const { a, b } = t, g = t.g as any, fly = (t.keep.fly ??= new THREE.Object3D()) as THREE.Object3D, at = new THREE.Vector3(), rest = (p: Person, side: string): THREE.Vector3 => (p.joint(side as any) as THREE.Object3D).getWorldPosition(at).add(new THREE.Vector3(0, 0.07, 0)); g.scene.add(fly);
    const flies = function* (to: () => THREE.Vector3, seconds: number, wild = 0.22): Strand { const from = fly.position.clone(), began = g.time; for (let u = 0; u < 1; ) { u = Math.min(1, (g.time - began) / seconds); const w = Math.sin(Math.PI * u) * wild, s = g.time * 7; fly.position.lerpVectors(from, to(), u).add(new THREE.Vector3(Math.sin(s) * w, Math.sin(s * 1.7) * w * 0.8, Math.cos(s * 1.3) * w)); fly.updateMatrixWorld(true); if (u < 1) yield; } };
    yield () => sits(a) && sits(b); fly.position.copy(t.at(-0.9, -1.4, 1.5)); fly.updateMatrixWorld(true); const hum = (): any => g.sound.play('mosquito', { at: fly, gain: 1.2 }); let h = hum();
    try {
      yield 0.3; a.lookAt(fly); b.lookAt(fly); yield* flies(() => rest(a, 'leftLowerArm'), 2.6, 0.4); const slap = a.act('slap_mosquito', { hand: 'right' }); h.stop(0.05); yield 1.75; h = hum(); yield* flies(() => t.at(0.9, -0.5, 1.5), 0.9, 0.3); yield* flies(() => t.at(1.3, -0.3, 1.7), 1, 0.3); yield slap; a.lookAt(fly); yield* flies(() => rest(b, 'leftLowerArm'), 1.6, 0.25); h.stop(0.05);
      yield 0.6; a.lookAt(b); yield 0.4; void a.say('Hit it!'); yield 0.7; b.lookAt(a); yield 0.3; yield b.act('shake_head', { speed: 1.2 }); b.lookAt(b.joint('leftLowerArm')); yield 2.2; h = hum(); b.lookAt(fly); a.lookAt(fly); void b.act('wave'); yield* flies(() => t.at(-0.6, -2.2, 2.6), 2.4, 0.3); h.stop(0.4); yield 0.4; a.lookAt(b); yield 0.8; yield a.say('And you are the monster here?'); b.lookAt(a); yield 0.6; yield b.act('shrug');
    } finally { h.stop(0.1); } a.lookAt(null); b.lookAt(null); yield 0.3;
  },
};
/** He waits until it begins. */
const RUNNING: Scene = {
  title: 'When does it start?', moves: 'pick_nose write hold_boom film_news nod facepalm', people: 4, cast: ['woman_brown_jacket', 'creature_ape', 'man_diamond_sweater', 'man_afro'], marks: [[-1.3, 0.75, 75], [1.4, 0.15, 140], [1.75, 1.75, -118], [-0.25, 0.55, 23]], most: 40, code: "yield joe.act('pick_nose')",
  *play(t) {
    const { a, b, c, d } = t; c.lookAt(d); c.act('film_news', { seconds: 40 }); b.lookAt(d); b.act('hold_boom', { seconds: 40 }); void a.act('write'); yield 0.5; const nose = d.act('pick_nose'); yield nose; d.lookAt(a); yield 0.4; yield d.say('When does it start?');
    a.lookAt(d); yield 0.5; a.lookAt(c); yield 0.8; a.lookAt(d); yield a.say('It has been running for a while.'); yield 0.3; d.lookAt(c); b.stop(); yield 0.5; yield b.act('nod', { speed: 1.2 }); d.lookAt(you(t)); yield 1.2; d.lookAt(null); yield d.act('facepalm'); for (const p of [a, b, c, d]) p.lookAt(null);
  },
};
/** Both of them have come for the same part. */
const NERVOUS: Scene = {
  title: 'Is this one free?', moves: 'double_take nod', people: 4, cast: ['woman_short_blond', 'man_afro', 'man_balding', 'creature_ape'], marks: [[1.68, -0.6, 0], [0.96, -0.55, 0], [-3.0, 0.35, -85], [-0.8, -0.6, 0]], most: 40, code: "yield joe.act('double_take')",
  ready(t) { const { a, b, d } = t, w = t.with; for (const [p, q, turn] of [[a, w.seat5, -5], [b, w.seat3, 5], [d, w.seat2, -3]] as const) seats(t, p, q.position.clone(), turn); },
  *play(t) {
    const { a, b, c, d } = t; yield () => [a, b, d].every(sits); void a.act('read_paper', { seconds: 40 }); b.lookAt(t.at(1.6, 3, 1.4)); yield c.goTo(t.at(-0.1, -0.05), { near: 0.12 }); yield c.say('Is this one free?'); d.lookAt(c); yield 0.2; void d.act('nod', { speed: 1.2 }); yield 0.5; yield c.sit(soft(t.with.seat)); d.lookAt(null); yield 0.6; yield c.act('double_take', { hand: 'left' });
    yield 0.5; yield c.say('First time?'); d.lookAt(c); yield 0.4; yield d.act('nod'); c.lookAt(d); yield 0.3; yield c.say('Me too.'); yield 0.7; c.lookAt(null); d.lookAt(null); yield 1.2;
  },
};
/** She has seen him at last. Not him: him. */
const NOT_HIM: Scene = {
  title: 'It was not for him', moves: 'wave_wide wave_back_mistaken hug hands_nowhere', people: 3, cast: ['man_afro', 'man_waistcoat', 'woman_pink_blouse'], marks: [[-0.7, 0.35, -130], [-2.3, -0.75, -80], [4.6, 0.3, 90]], most: 44, code: "yield joe.act('wave_back_mistaken')",
  *play(t) {
    const { a, b, c } = t; b.lookAt(c); yield c.goTo(t.at(1.65, 0.1), { near: 0.1 }); c.lookAt(b); a.lookAt(c); void c.act('wave_wide'); yield 0.3; void c.say('There you are!', { loud: true }); yield 0.5; const back = a.act('wave_back_mistaken', { hand: 'left' });
    yield* parts(t, (function* () { yield 0.7; yield b.goTo(t.at(0.75, -0.4), { near: 0.12 }); yield b.act('hug', { with: c, seconds: 3.4 }); yield 0.3; yield* parts(t, (function* () { yield b.goTo(t.at(5.2, -0.6), { near: 0.4 }); })(), (function* () { yield 0.2; yield c.goTo(t.at(5.2, -1.5), { near: 0.4 }); })()); })(),
      (function* () { yield 1.7; a.lookAt(null); yield back; yield a.face(t.turn(-172)); yield a.act('hands_nowhere', { seconds: 9 }); })());
    yield 0.2; a.lookAt(you(t)); yield 1; a.lookAt(null); yield a.face(t.with.board); a.lookAt(t.with.board); yield 1.2; a.lookAt(null);
  },
};
/** Somebody tries the switch. */
const ON_OFF: Scene = {
  title: 'On. Off. On.', moves: 'turn_werewolf thumbs_up', people: 2, cast: ['man_white_shirt', 'woman_leather_jacket'], marks: [[0.3, 0.5, 98], [-1.5, 0.35, -86]], most: 46, code: "yield joe.act('turn_werewolf')",
  ready(t) { dons(t.a, null); },
  *play(t) {
    const { a, b } = t, moon = t.g.scene.getObjectByName('the moon') as any, at = t.with.lamp.position.clone(), light = (on: boolean): void => { if (moon) moon.on = on; noise(t, 'switch_light', at, 2.5); }; b.hold('walkie_talkie' as any);
    try {
      yield 0.4; light(false); b.lookAt(at); yield 1.1; yield b.say('Moon, please.'); yield 0.4; light(true); b.lookAt(a); a.lookAt(at); yield 0.8; a.lookAt(null); void a.act('turn_werewolf', { speed: 1.2 }); yield 6.9; light(false); yield 0.35; a.stop(); yield 0.9; a.lookAt(at); yield 1.1; a.lookAt(null);
      light(true); yield 0.3; void a.act('turn_werewolf', { speed: 1.4 }); yield 2.5; light(false); yield 0.25; a.stop(); yield 0.9; light(true); void a.act('turn_werewolf', { speed: 1.5 }); yield 1.3; light(false); yield 0.2; a.stop(); yield 0.8; a.lookAt(b); yield 0.7; yield b.say('It works.'); void b.act('thumbs_up'); yield 1.2;
    } finally { if (moon) moon.on = true; b.hold(null); a.lookAt(null); b.lookAt(null); } yield 0.5;
  },
};
/** They have seen thirty of them today. */
const LIKE_THAT: Scene = {
  title: 'Exactly like that', moves: 'thumbs_down tantrum applaud bow', people: 4, cast: ['man_beige_sweater', 'woman_navy_suit', 'creature_ape', 'man_dark_tshirt'], marks: [[0.45, 0.1, 0], [-0.65, 0.1, 0], [2.7, 3.3, 170], [0.6, 1.65, 186]], most: 46, code: "yield joe.act('tantrum', { seconds: 6 })",
  ready(t) { const { seat, seat2 } = t.with; seats(t, t.a, seat.position.clone(), 0); seats(t, t.b, seat2.position.clone(), -4); },
  *play(t) {
    const { a, b, c, d } = t; yield () => sits(a) && sits(b); a.lookAt(d); b.lookAt(d); c.lookAt(d); yield d.act('bow', { speed: 1.3 }); d.lookAt(a); yield 0.3; b.lookAt(a); a.lookAt(b); yield 0.7; void a.act('thumbs_down'); a.lookAt(d); b.lookAt(d); yield 0.6; yield a.say('Thank you. Next.'); yield 0.3; d.lookAt(b); yield 0.6; yield b.act('thumbs_down'); d.lookAt(null);
    const fit = d.act('tantrum', { seconds: 5.5 }); yield 0.5; void d.say('I want it! I want it! I want it!', { loud: true }); yield 2.6; a.lookAt(b); b.lookAt(a); yield 1; a.lookAt(d); b.lookAt(d); yield fit; yield 0.4; void b.act('applaud', { seconds: 4 }); yield 0.6; void a.say('That! Exactly like that!', { loud: true }); d.lookAt(a); yield 1.5; d.lookAt(null); yield d.act('bow'); yield 0.3; for (const p of [a, b, c]) p.lookAt(null);
  },
};
/** A man, his puppet, and somebody who has a look how it is done. In the end the jury is convinced. */
const WHO_HOLDS: Scene = {
  title: 'And who holds you?', moves: 'play_puppet puppet_on_strings applaud point_at who_me thumbs_up', people: 4, cast: ['man_beige_sweater', 'woman_navy_suit', 'creature_ape', 'man_dark_tshirt'], marks: [[0.45, 0.1, 0], [-0.65, 0.1, 0], [1.9, 4.1, -160], [0.5, 1.75, 182]], most: 50, code: "yield joe.act('play_puppet', { seconds: 11 })",
  ready(t) { const { seat, seat2 } = t.with; seats(t, t.a, seat.position.clone(), 0); seats(t, t.b, seat2.position.clone(), -4); takes(t, t.d, own(t, 'puppet')); },
  *play(t) {
    const { a, b, c, d } = t, toy = own(t, 'puppet'), up = (t.keep.up ??= [new THREE.Object3D(), new THREE.Object3D()]) as THREE.Object3D[], sides = ['right', 'left'] as const; for (const o of up) t.g.scene.add(o); yield () => sits(a) && sits(b);
    void d.act('play_puppet', { seconds: 30, thing: toy } as any); a.lookAt(toy); b.lookAt(toy); yield 1.8; c.lookAt(toy); yield c.goTo(t.at(0.5, 2.55), { near: 0.08 }); yield c.face(d); c.lookAt(toy); yield 1.5;
    const follow = (h: number): void => { for (const [i, s] of sides.entries()) { (d.joint(`${s}Hand` as any) as THREE.Object3D).getWorldPosition(up[i]!.position); up[i]!.position.y = Math.max(up[i]!.position.y, d.position.y + 1.35) + h; up[i]!.updateMatrixWorld(true); } }; follow(0.35); for (const [i, s] of sides.entries()) (c as any).reach(up[i], s); yield 0.5; // he lifts his own two hands in the same way
    const hung = d.act('puppet_on_strings'), from = t.g.time; let seen = false; while (t.g.time - from < 7) { follow(0.42); if (!seen && t.g.time - from > 2) { seen = true; a.lookAt(c); b.lookAt(c); } yield; } for (const s of sides) (c as any).reach(null, s); // and lets go
    void b.act('applaud', { seconds: 5 }); yield 1.4; yield a.say('Wonderful. You are hired.'); d.lookAt(a); yield hung; yield 0.3; void a.act('point_at', { on: c } as any); yield 0.3; yield a.say('Not you. The one behind you.'); d.lookAt(c); yield 0.5; c.lookAt(a); yield c.act('who_me'); void a.act('thumbs_up'); yield 1.8; for (const p of [a, b, c, d]) p.lookAt(null);
  },
};
/** It pays to listen. */
const LISTENS: Scene = {
  title: 'Nobody else wanted to', moves: 'explain nod_along double_take', people: 2, cast: ['man_white_shirt', 'woman_short_blond'], marks: [[0.75, -0.2, 152], [-0.25, -0.5, -72]], most: 40, code: "joe.act('nod_along', { seconds: 12 })",
  ready(t) { dons(t.a, null); },
  *play(t) {
    const { a, b } = t; b.lookAt(a); yield 0.2; void a.act('nod_along', { seconds: 11 }); void b.act('explain'); yield b.say('You come in, you roar, they shoot, you burn.'); yield 0.3; void b.act('point_up'); yield b.say('Then you fall off the roof.'); yield 0.3; yield b.say('Yes?'); yield 1; yield b.say('Thank you. Nobody else wanted to.'); b.lookAt(null); const off = b.goTo(t.at(-3.4, 0.5), { near: 0.4 }); yield 1.4; a.stop(); yield 0.7;
    yield a.act('double_take', { hand: 'right' }); a.lookAt(b); yield a.say('Off the roof?'); yield 0.7; yield off; a.lookAt(null);
  },
};
/** It is only a rehearsal. It is only an ape. */
const ONLY_AN_APE: Scene = {
  title: 'It is only an ape', moves: 'hug jealous walk_sulky hang_head', people: 3, cast: ['woman_short_blond', 'creature_ape', 'man_grey_jacket'], marks: [[0.55, 0.15, -60], [1.0, -0.6, -20], [-1.5, 0.25, -18]], most: 48, code: "yield joe.act('jealous')",
  *play(t) {
    const { a, b, c } = t, g = t.g as any; a.lookAt(b); b.lookAt(a); yield 0.4; void c.act('jealous', { seconds: 14 }); yield a.act('hug', { with: b, seconds: 3.4 }); yield 0.2; a.lookAt(c); yield 0.8; yield g.sound.speak('Once more, please.', VOICE(t)); a.lookAt(b); yield 0.3; const again = a.act('hug', { with: b, seconds: 3.4 }); yield 2.4; c.stop(); yield 0.2; c.gait('sulky'); const off = c.goTo(t.at(-4.2, 2.6), { near: 0.4 }); yield again;
    a.lookAt(c); yield 0.3; yield a.say('It is only an ape!', { loud: true }); b.lookAt(a); yield 0.8; void b.act('hang_head', { seconds: 4 }); yield 1.2; a.lookAt(b); yield 1.1; b.stop(); yield a.act('hug', { with: b, seconds: 3 }); yield off; c.gait(null); a.lookAt(null); b.lookAt(null);
  },
};

// ------------------------------------------------------------------------------------------------ the last round
/** He dies for fourteen seconds, and he would die longer if they let him. */
const DYING: Scene = {
  title: 'He is not finished yet', moves: 'die_dramatic look_at_watch applaud', people: 4, cast: ['man_beige_sweater', 'woman_navy_suit', 'creature_ape', 'man_dark_tshirt'], marks: [[0.45, 0.1, 0], [-0.65, 0.1, 0], [2.7, 3.3, 170], [0.5, 2.45, 182]], most: 46, code: "yield joe.act('die_dramatic')",
  ready(t) { const { seat, seat2 } = t.with; seats(t, t.a, seat.position.clone(), 0); seats(t, t.b, seat2.position.clone(), -4); },
  *play(t) {
    const { a, b, c, d } = t; yield () => sits(a) && sits(b); for (const p of [a, b, c]) p.lookAt(d); yield 0.6; const end = d.act('die_dramatic'); yield 5.2; b.lookAt(a); yield 0.5; b.lookAt(d); yield 1.6; void a.act('look_at_watch'); yield 3.5; a.lookAt(d); yield a.say('Thank you.'); yield 0.6; b.lookAt(a); a.lookAt(b); yield 0.7; b.lookAt(d); a.lookAt(d); yield end;
    yield 1.4; void b.act('applaud', { seconds: 3.4 }); yield 1; yield a.say('Is he finished?'); yield 0.5; a.lookAt(b); yield 0.9; for (const p of [a, b, c]) p.lookAt(null);
  },
};
/** There is a page for the bang, a page for the light, and none for the greeting. */
const CONTACT: Scene = {
  title: 'Nobody has practised this part', moves: 'hug_or_handshake shrug', people: 3, cast: ['man_diamond_sweater', 'man_waistcoat', 'creature_tall'], marks: [[0.3, -0.9, 35], [-1.9, -0.9, -58], [0.15, 0.85, 180]], most: 40, code: "yield joe.act('hug_or_handshake', { with: creature })",
  *play(t) {
    const { a, b, c } = t; a.lookAt(c); b.lookAt(c); c.lookAt(a); yield 0.4; yield b.say('And now they greet each other.'); yield 0.2; yield a.act('hug_or_handshake', { with: c }); yield 0.3; a.lookAt(b); c.lookAt(b); yield 0.9; b.lookAt(you(t)); yield b.say('Nobody has practised this part.'); yield 0.3; void c.act('shrug'); yield a.act('shrug'); for (const p of [a, b, c]) p.lookAt(null); yield 0.4;
  },
};
/** She was wonderful, and so was he. */
const UP_HERE: Scene = {
  title: 'Up here', moves: 'high_five_missed applaud thumbs_up', people: 3, cast: ['woman_short_blond', 'creature_ape', 'man_grey_jacket'], marks: [[2.75, 0.55, -90], [0.3, -0.45, -12], [-1.45, -0.35, -30]], most: 34, code: "yield joe.act('high_five_missed')",
  *play(t) {
    const { a, b, c } = t, g = t.g as any; c.lookAt(a); b.lookAt(a); yield 0.3; yield g.sound.speak('Cut! Wonderful, both of you!', VOICE(t)); void c.act('applaud', { seconds: 5 }); const off = a.goTo(t.at(-6.2, 1.6), { near: 0.6 }); yield 0.1; b.lookAt(null); yield b.act('high_five_missed', { hand: 'right' }); yield off; yield 0.3; c.lookAt(b); b.lookAt(c); yield 0.8; yield c.act('thumbs_up'); yield b.act('thumbs_up'); b.lookAt(null); c.lookAt(null);
  },
};
/** The only one on the whole lot is in there, and so is the star. */
const OCCUPIED: Scene = {
  title: 'There is only this one', moves: 'needs_toilet relief', people: 1, cast: ['man_waistcoat'], marks: [[0, -0.05, -78]], most: 36, code: "yield joe.act('needs_toilet', { seconds: 7 })",
  *play(t) {
    const { a } = t, { door } = t.with, at = door.position.clone().setY(t.spot.at.y + 1.2), g = t.g as any; void a.act('needs_toilet', { seconds: 30 }); yield 2.6; yield a.say('Please! It is urgent!'); yield 1; const tap = g.sound.play('tap_water', { at, gain: 1.4 }); yield 2.8; yield a.say('Not the tap!'); yield 1.6; tap.stop(0.1); yield 1.2;
    noise(t, 'toilet_flush', at, 1.6); yield 0.7; a.stop(); a.lookAt(at); yield 2; yield a.act('relief', { speed: 1.3 }); yield 1.6; a.lookAt(you(t)); void a.act('needs_toilet', { seconds: 4 }); yield 1.2; yield a.say('Is there another one?'); yield 2; a.stop(); a.lookAt(null); yield 0.7;
  },
};
/** Two fingers are enough, if they are the right ones. */
const LET_ME: Scene = {
  title: 'She had loosened it', moves: 'open_jar nod shrug', people: 3, view: [-0.9, -2.9], look: [0.6, 0.1, 1.12], cast: ['man_waistcoat', 'woman_blue_blouse', 'creature_ape'], marks: [[-0.45, 1.72, 165], [1.12, -0.25, 118], [-0.02, -0.02, -130]], most: 44, code: "yield june.act('open_jar')",
  ready(t) { const jar = own(t, 'pickle_jar'); jar.userData.work?.(0, 'lid'); takes(t, t.b, jar, 'left'); },
  *play(t) {
    const { a, b, c } = t, jar = own(t, 'pickle_jar'), has = (p: Person) => () => (p as any).holding('left') === jar || (p as any).holding('right') === jar, at = new THREE.Vector3(); a.lookAt(b); yield 0.3;
    const tries = b.act('open_jar', { speed: 1.15 }); yield 3.2; c.lookAt(jar); yield tries; b.lookAt(c); yield 0.3; yield b.handTo(c); yield has(c); yield 0.2; c.lookAt(jar); yield c.face(t.turn(128)); const other = (c as any).holding('left') === jar ? 'right' : 'left'; (jar.getObjectByName('grip2') ?? jar).getWorldPosition(at); (c as any).reach(at.clone(), other); yield 0.75; const from = t.g.time; noise(t, 'bottle_open', at, 1.4);
    while (t.g.time - from < 0.3) { jar.userData.work?.((t.g.time - from) / 0.3, 'lid'); yield; } jar.userData.work?.(1, 'lid'); (c as any).reach(null, other); yield 0.5; b.lookAt(jar); yield 0.6; c.lookAt(b); b.lookAt(c); yield c.handTo(b); yield has(b); b.lookAt(jar); yield 0.8; b.lookAt(c); yield b.say('I had loosened it.'); yield 0.2; yield c.act('nod', { speed: 1.2 }); a.lookAt(you(t)); yield 0.6; yield a.act('shrug'); for (const p of [a, b, c]) p.lookAt(null); yield 0.3;
  },
};
/** It is nine feet high, made of plaster, and has started it. */
const STARED: Scene = {
  title: 'It did not even duck', moves: 'punch_and_miss point_at get_up', people: 2, cast: ['man_heavy_coat', 'woman_short_blond'], marks: [[1.25, -0.85, -138], [-0.9, -1.5, -70]], most: 38, code: "yield joe.act('punch_and_miss')",
  *play(t) {
    const { a, b } = t, head = t.with.head.position.clone().setY(1.7); a.lookAt(head); b.lookAt(a); yield 0.4; yield a.say('What are you looking at?', { loud: true }); yield 0.9; yield a.say('I will count to three. Three!', { loud: true }); a.lookAt(null); yield a.act('punch_and_miss'); yield 1; b.lookAt(head); yield 0.7; b.lookAt(a); yield b.say('It did not even duck.'); yield 0.4; yield a.act('get_up'); yield 0.3; yield a.face(head); a.lookAt(head); yield 0.5; yield a.say('Coward.'); a.lookAt(null); b.lookAt(null); yield 0.4;
  },
};
/** A golf cart has a wheel, four seats and a roof. */
const RADIO: Scene = {
  title: 'It has no radio', moves: 'sing_in_car', people: 1, cast: ['woman_short_blond', 'man_balding', 'man_diamond_sweater'], marks: [[0.4, 0.3, 0]], most: 34, code: "yield june.act('sing_in_car')",
  ready(t) { if (!(t.a as any).riding) void t.a.ride(t.with.car, 'driver', { climbs: false }); },
  *play(t) {
    const { a } = t; a.lookAt(null); yield 0.4; const song = a.act('sing_in_car', { hand: 'left' }); yield 4.4; void a.say('Oh baby, you are the road, and I am the wheels! Yeah!', { loud: true }); yield song; yield 0.6; a.lookAt(you(t)); yield 0.7; yield a.say('It has no radio.'); yield 0.5; a.lookAt(null); yield 0.7;
  },
};
/** Everybody waits in his own way. */
const FLUTE: Scene = {
  title: 'It is only the flute', moves: 'headbang twiddle_thumbs', people: 4, cast: ['woman_short_blond', 'man_afro', 'man_balding', 'creature_ape'], marks: [[1.68, -0.6, 0], [0.96, -0.55, 0], [0.06, -0.5, 0], [-0.8, -0.6, 0]], most: 44, code: "yield joe.act('headbang', { seconds: 8 })",
  ready(t) { const { a, b, c, d } = t, w = t.with; for (const [p, q, turn] of [[a, w.seat5, -5], [b, w.seat3, 5], [c, w.seat, 1], [d, w.seat2, -3]] as const) seats(t, p, q === w.seat ? soft(q).position : q.position.clone(), turn); dons(b, own(t, 'headphones')); },
  *play(t) {
    const { a, b, c, d } = t; yield () => [a, b, c, d].every(sits); void a.act('twiddle_thumbs', { seconds: 40 }); void d.act('twiddle_thumbs', { seconds: 9 }); yield 0.8; const bang = b.act('headbang', { seconds: 9 }); yield 2.4; c.lookAt(b); yield 1.6; d.lookAt(b); yield 1.8; void c.say('What are you listening to?'); yield bang; b.lookAt(c); yield 0.5; yield b.say('It is only the flute.'); b.lookAt(null); yield 0.4;
    void b.act('headbang', { seconds: 7 }); yield 1.2; c.lookAt(d); yield 0.6; d.lookAt(null); void d.act('headbang', { seconds: 5 }); yield 1.6; c.lookAt(you(t)); yield 3.6; for (const p of [a, b, c, d]) { p.stop(); p.lookAt(null); } yield 0.7;
  },
};
/** Real (probably). */
const BURNT: Scene = {
  title: 'It is well done now', moves: 'fan_smoke cough shrug', people: 3, cast: ['man_balding', 'woman_navy_suit', 'man_waistcoat'], marks: [[0.45, -0.1, 0], [-1.2, -0.35, 20], [0.15, 1.12, 180]], most: 40, code: "yield joe.act('fan_smoke', { seconds: 9 })",
  *play(t) {
    const { a, b, c } = t, g = t.g as any, pan = t.at(0.95, 1.7, 1.0), smoke = [g.fx.stream('smoke', pan, { size: 0.4, rate: 9 }), g.fx.stream('smoke', t.at(0.5, 1.9, 1.5), { size: 0.5, rate: 5 })], alarm = g.sound.play('smoke_alarm', { at: t.at(0.3, 2, 2.2), loop: true, gain: 0.7 });
    try { a.lookAt(c); b.lookAt(c); yield 0.3; const fans = c.act('fan_smoke', { seconds: 9.5 }); yield 3.2; void b.act('cough'); yield 1.4; yield a.say('Is that mine?'); yield fans; } finally { for (const s of smoke) s.stop(); alarm.stop(0.1); }
    yield 0.5; c.lookAt(a); yield 0.3; yield c.say('It is well done now.'); yield 0.3; yield c.act('shrug'); b.lookAt(null); const off = b.goTo(t.at(-3.6, -1.2), { near: 0.4 }); yield 0.8; a.lookAt(you(t)); yield 1.4; yield off; for (const p of [a, c]) p.lookAt(null);
  },
};
/** Some things are worse than death. */
const NO_COFFEE: Scene = {
  title: 'There is tea', moves: 'fall_to_knees look_closely', people: 2, cast: ['man_waistcoat', 'woman_blue_blouse', 'creature_ape'], marks: [[0.55, -0.55, 0], [-0.55, 1.72, 175]], most: 36, code: "yield joe.act('fall_to_knees', { seconds: 5 })",
  *play(t) {
    const { a, b } = t, urn = t.with.urn.position.clone().setY(1.05); b.lookAt(a); yield a.goTo(t.at(0.55, 0.0), { near: 0.08 }); yield a.face(urn); a.lookAt(urn); yield 0.4; yield a.act('look_closely', { seconds: 2.2 } as any); a.lookAt(b); yield b.say('That was the last one.'); yield 0.3; b.lookAt(a); a.lookAt(null); yield a.goTo(t.at(-0.2, -0.12), { near: 0.1 }); yield a.face(t.turn(124)); const no = a.act('fall_to_knees', { seconds: 11 }); yield 4.2; b.lookAt(a); yield b.say('There is tea.'); yield 0.3; noise(t, 'scream_man', a.position.clone().setY(1.2), 0.9); yield no; yield 0.4; b.lookAt(you(t)); yield 0.8; yield b.act('shrug'); b.lookAt(null);
  },
};
/** He has a nose, and he has it on duty. */
const ON_DUTY: Scene = {
  title: 'Who gave you a nose?', moves: 'itchy_attention shout_in_face', people: 3, cast: ['man_down_jacket', 'guard_old', 'soldier_olive'], marks: [[1.55, 1.15, -165], [-2.0, 0.25, -110], [0.55, -0.45, 140]], most: 40, code: "yield walt.act('shout_in_face', { with: joe })",
  *play(t) {
    const { a, b, c } = t; a.lookAt(c); const itch = c.act('itchy_attention', { seconds: 8.4 }); yield 2.6; b.lookAt(c); yield 2.7; const come = b.goTo(t.at(-0.1, -1.15), { near: 0.15 }); yield itch; void c.act('attention'); yield come; const shout = b.act('shout_in_face', { with: c }); yield 1.6; void b.say('Who gave you permission to have a nose?', { loud: true }); yield shout; void c.act('attention'); b.lookAt(null); yield b.goTo(t.at(-2.0, 0.25), { near: 0.15 }); yield 0.3; void c.act('itchy_attention', { seconds: 6.2 }); yield 5.6; a.lookAt(you(t)); yield 0.9; a.lookAt(null); c.stop(); yield 0.4;
  },
};

export const TALKING: Record<string, readonly Scene[]> = {
  campfire: [GHOST, GAS], wood_path: [LOST, GRANDMOTHER], fallen_log: [ROOM_FOR_TWO, DRINKS], tent: [GOOD_NIGHT], hut_window: [PEEPERS], hut_corner: [BACK_TO_BACK], thicket: [PLAY_WITH_ME], wood_edge: [HUNGRIER, NINE_YEARS], stage_door: [SNEEZE, ON_DUTY], behind_the_moon: [DO_NOT_HOWL, ON_OFF],
  blue_screen: [TENNIS_BALL, REHEARSAL, ONLY_AN_APE, UP_HERE], casting_chairs: [YAWN, NERVOUS, FLUTE], interview: [HE_SAYS, RUNNING], wardrobe_rail: [MIRROR, LISTENS], lunch_table: [LUNCH], catering: [LAST_COFFEE, NO_COFFEE, LET_ME], lunch_hatch: [THE_USUAL, BURNT], trailer_door: [STARS_COFFEE, OCCUPIED], directors_chairs: [JURY, NEXT_PLEASE, LIKE_THAT, WHO_HOLDS, DYING], putting_green: [HOLE_ONE], call_board: [THE_LIST, NOT_HIM], free_door: [WHO_IS_THERE], free_window: [TWIN],
  sea_tank: [CASTAWAY], saucer: [IN_PEACE, CONTACT], plaster_head: [REAL_BOTTLE, STARED], golf_cart: [SCENERY, RADIO], star_car: [FOR_A_MINUTE], dolly: [A_MAN_WAITS],
};
