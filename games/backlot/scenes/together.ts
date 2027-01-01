import { type Person, THREE } from 'gecam';
import type { Scene, Take } from '../director.ts';

/**
 * The bar, the corner where they dance, the letters that say THE END, and a bench for two: people who meet, flirt, quarrel, make up, and dance badly and well. It is the bar of a film studio: what is in the glasses is cold tea, nobody has real money, and whoever
 * breaks somebody's heart asks afterwards whether it was all right. Some turn up at several places: the barman, who was hired for one evening in 1987 and has not been told that it is over; and the old couple, who can do everything better and pay for it in the back.
 */
/** What a sound may be told: the engine's own words, so that a wrong one is found here and not on the lot. */
type Heard = NonNullable<Parameters<Take['g']['sound']['play']>[1]>;
const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z), you = (t: Take): any => t.g.player, sound = (t: Take, id: string, at: Heard['at'], o: Heard = {}): ReturnType<Take['g']['sound']['play']> => t.g.sound.play(id, { at, ...o });
/** Where a mark or a thing is in the world; and a mark so far to the left of another one, looking the same way: two on one bench. */
const place = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(V()), beside = (o: THREE.Object3D, left: number, ahead = 0): THREE.Object3D => { const q = new THREE.Object3D(), y = o.rotation.y; q.rotation.y = y; q.position.copy(place(o)).add(V(Math.cos(y) * left + Math.sin(y) * ahead, 0, -Math.sin(y) * left + Math.cos(y) * ahead)); q.updateMatrixWorld(true); return q; };
/** Several people at once, each in his own time: goes on when all of them are through. */
const both = (t: Take, ...all: Generator<any, void, any>[]): (() => boolean) => {
  const left = all.map((go) => ({ go, what: null as any, until: 0 })); return () => { for (const q of [...left]) for (;;) { const w = q.what; if (typeof w === 'number' ? t.g.time < q.until : w && (typeof w === 'function' ? !w() : !w.done)) break; const r = q.go.next(); if (r.done) { left.splice(left.indexOf(q), 1); break; } q.what = r.value; if (typeof r.value === 'number') q.until = t.g.time + r.value; } return !left.length; };
};
/** A thing this spot keeps from take to take; before every take it is out of everybody's hands and stands at its place again. */
const thing = (t: Take, id: string, at: THREE.Vector3, turn = 0, name = id): THREE.Object3D => {
  const o: THREE.Object3D = (t.keep[name] ??= t.prop(id, { at: at.toArray(), facing: t.turn(turn), solid: false, moves: false })); for (const p of t.all) for (const h of ['right', 'left'] as const) if (p.holding(h) === o) p.hold(null, h); if (o.parent !== t.g.scene) t.g.scene.add(o); o.position.copy(at); o.rotation.set(0, ((180 - t.turn(turn)) * Math.PI) / 180, 0); o.visible = true; o.updateMatrixWorld(true); return o;
};
const empty = (t: Take): void => { for (const p of t.all) { p.hold(null, 'right'); p.hold(null, 'left'); } };
/** Sits there already when it begins. Whoever is only on his way back to his mark goes there and sits down. */
const seats = (t: Take, p: Person, on: THREE.Object3D, how = 'sit'): void => { if ((p as any).sits) return; const at = place(on).setY(t.spot.at.y), h = 180 - (on.rotation.y * 180) / Math.PI; if (p.position.distanceTo(t.mark(t.all.indexOf(p)).at) < 0.02) (p as any).seatAt(at, h, how); else void p.act(how as any, { on } as any); };
/** Until all of these sit. */
const seated = (...all: Person[]) => (): boolean => all.every((p) => (p as any).sits);
/** Goes somewhere in a way of his own, and like everybody else again once he has come to rest there. */
const goes = function* (p: Person, way: string, to: THREE.Vector3, near = 0.15): Generator<any, void, any> { p.gait(way as any); yield p.goTo(to, { near }); yield 0.4; p.gait(null); };
/** Holds a glass that is his: a new one for every take. */
const glass = (p: Person, id = 'whiskey_glass', hand: 'left' | 'right' = 'right'): void => { p.hold(id, hand); };
/** The way a hand goes from one place to the next, softly: for what no movement does. */
const leads = function* (t: Take, p: Person, hand: 'left' | 'right', way: readonly THREE.Vector3[], each: number, then?: (at: THREE.Vector3) => void): Generator<any, void, any> {
  const n = way.length - 1, curve = new THREE.CatmullRomCurve3(way as THREE.Vector3[], false, 'catmullrom', 0.5), from = t.g.time, at = V(); yield () => { const u = Math.min(1, (t.g.time - from) / (each * n)), k = n > 1 ? u + (u * u * (3 - 2 * u) - u) * 0.6 : u * u * (3 - 2 * u); curve.getPoint(k, at); p.reach(at, hand); then?.(at); return u >= 1; };
};

// ---------------------------------------------------------------------------------------------- the counter
/** Nine takes ago he still made a face of his own. */
const COLD_TEA: Scene = {
  title: 'Cold tea', moves: 'stool drink cough', people: 2, cast: ['man_diamond_sweater', 'man_sports_jacket'], marks: [[0.15, -0.1, 0], [-1.35, -0.1, 0]], code: 'yield joe.sit(stool); yield joe.act("drink")',
  ready(t) { empty(t); seats(t, t.a, t.with.seat, 'stool'); seats(t, t.b, t.with.seat3, 'stool'); },
  *play(t) {
    const { a, b } = t; yield seated(a, b); glass(a); glass(b); yield 0.5; yield a.act('drink', { seconds: 2.6 }); yield 0.4; b.lookAt(a); yield 0.7; b.lookAt(null); yield b.act('drink', { seconds: 2.2 }); yield 0.2; yield b.act('cough'); yield b.say('Strong.'); a.lookAt(b); yield 0.9; yield a.say('That is tea.'); b.lookAt(a); yield 0.8; yield b.say('I know. I am practising.'); a.lookAt(null); yield 0.9; yield a.act('drink', { seconds: 2.4 }); yield 0.15; yield a.act('cough'); b.lookAt(a); yield 0.4; yield b.say('Better.'); yield 0.6;
  },
};
/** Both of them have paid for everything since 1978, if one believes them. */
const THIS_ONE_IS_MINE: Scene = {
  title: 'This one is mine', moves: 'refuse pat_pockets glance_about sneak_comic', people: 2, cast: ['man_checked_shirt', 'man_grey_jacket'], marks: [[0.42, -0.02, 8], [-0.5, 0.0, -10]], code: "yield joe.act('pat_pockets')",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield a.say('This one is mine.'); void b.act('refuse'); yield 0.6; yield b.say('No, no. Mine.'); a.lookAt(null); b.lookAt(null); const x = a.act('pat_pockets', { speed: 1.25 }); yield 0.7; yield* t.both(b.act('pat_pockets', { speed: 1.25 }), x); yield 0.3; a.lookAt(b); b.lookAt(a); yield 1.2; a.lookAt(null); b.lookAt(null);
    void a.act('glance_about', { speed: 1.35 }); yield 3.4; a.stop(); yield both(t, goes(a, 'sneak', t.at(-2.3, -1.0)), (function* () { yield 0.35; yield* goes(b, 'sneak', t.at(-2.9, -0.3)); })());
  },
};
/** He has seen it in every Western. In none of them did one see how often they did it. */
const LONG_SLIDE: Scene = {
  title: 'The long slide', moves: 'pour shrug', people: 2, cast: ['man_waistcoat', 'man_heavy_coat'], marks: [[-1.25, 0.4, 0], [0.7, 2.14, 178]], code: "yield joe.act('pour')", most: 46,
  ready(t) { empty(t); for (const [i, n] of ['one', 'two', 'three'].entries()) thing(t, 'beer_mug', place(t.with.counter).add(V(-1.5 - i * 0.16, 0, 0.2)), 180, n); },
  *play(t) {
    const { a, b } = t, top = place(t.with.counter), z = top.z + 0.22, mug = (n: string): THREE.Object3D => t.keep[n], end = top.x + 4.08;
    /** Pushes it off with the flat hand and lets it go; it slows down as things do on a wet counter. */
    const slides = function* (o: THREE.Object3D, speed: number, slows: number): Generator<any, void, any> {
      const x0 = a.position.x - 0.12, hand = V(x0 - 0.1, top.y + 0.07, z); yield* leads(t, a, 'right', [V(x0 - 0.02, top.y + 0.2, z), hand], 0.5); o.position.set(x0, top.y, z); let v = 0, x = x0; const from = t.g.time; a.lookAt(b); sound(t, 'glass_down', o.position); yield () => { const u = t.g.time - from; if (u < 0.22) v = (speed * u) / 0.22; else v = Math.max(0, v - slows / 60); x += v / 60; o.position.x = x; if (u < 0.24) { hand.x = x - 0.09; a.reach(hand, 'right'); } else if (u > 0.4) a.reach(null, 'right'); return v <= 0 || x > end; };
    };
    yield a.act('pour'); yield 0.2; yield* slides(mug('one'), 4.1, 1.2); const o = mug('one'), fall = t.g.time; b.lookAt(o); yield () => { const u = t.g.time - fall; o.position.x += 0.03; o.position.y = Math.max(t.spot.at.y, top.y - 4.9 * u * u); return o.position.y <= t.spot.at.y; }; o.visible = false; t.g.fx?.burst?.('glass', o.position.clone(), { size: 0.35 }); t.g.fx?.burst?.('splash', o.position.clone(), { size: 0.4 }); sound(t, 'glass_break', o.position); yield 0.5; b.lookAt(a); yield 0.7; yield a.act('shrug');
    yield* slides(mug('two'), 1.5, 1.15); const m = mug('two'); a.lookAt(m); b.lookAt(m); yield 1.5; b.lookAt(a); yield 0.8; a.lookAt(null); a.hold(mug('three')); yield 0.4; yield a.goTo(t.at(0.25, 0.4), { near: 0.1 }); yield a.face(b); const third = mug('three'), there = V(b.position.x - 0.22, top.y, top.z + 0.3); yield* leads(t, a, 'right', [place(a.joint('rightHand')), there.clone().setY(top.y + 0.18), there.clone().setY(top.y + 0.09)], 0.4); a.hold(null, 'right'); t.g.scene.add(third); third.position.copy(there); third.rotation.set(0, 0, 0); third.updateMatrixWorld(true); sound(t, 'glass_down', there); yield 0.1; a.reach(null, 'right'); a.lookAt(b); yield a.say('There you are, sir.'); yield 0.8;
  },
};

// ---------------------------------------------------------------------------------------------- the booths
/** She has broken his heart four times this morning. */
const NEVER_LOVED_YOU: Scene = {
  title: 'I never loved you', moves: 'sob wipe_tears this_small sit_shrug', people: 2, cast: ['woman_red_blazer', 'man_beige_sweater'], marks: [[0.55, 0.35, 0], [-0.55, 0.35, 0]], most: 46, code: "yield joe.act('sob', { seconds: 4 })",
  ready(t) { empty(t); seats(t, t.a, beside(t.with.seat, -0.25)); seats(t, t.b, beside(t.with.seat2, 0.25)); },
  *play(t) {
    const { a, b } = t, line = 'I never loved you, Frank.'; yield seated(a, b); a.lookAt(b); b.lookAt(a); yield 0.9; yield a.say(line); yield 0.5; b.lookAt(null); yield b.act('sob', { seconds: 4.2 }); yield b.act('wipe_tears'); yield 0.5; b.lookAt(a); yield 0.4; yield b.say('Too much?'); yield a.act('this_small'); yield 0.3; yield b.say('Again.'); yield 1.1; yield a.say(line); yield 1.0; yield b.act('sit_shrug'); yield b.say('All right.'); yield 0.7; yield a.say('That one we keep.'); yield 0.5;
  },
};
/** Good manners take their time. */
const THE_LAST_ONE: Scene = {
  title: 'The last one', moves: 'after_you refuse eat_sandwich', people: 3, cast: ['man_waistcoat', 'woman_cardigan', 'man_feed_cap'], marks: [[0.55, 0.35, 0], [-0.55, 0.35, 0], [-1.7, -1.3, 40]], most: 44, code: "yield joe.act('after_you')",
  ready(t) { empty(t); seats(t, t.a, beside(t.with.seat, -0.35)); seats(t, t.b, beside(t.with.seat2, 0.35)); const p = place(t.with.table); thing(t, 'plate_empty', V(p.x + 0.35, p.y, p.z + 0.2)); thing(t, 'sandwich', V(p.x + 0.35, p.y + 0.02, p.z + 0.2)); },
  *play(t) {
    const { a, b, c } = t, food = t.keep.sandwich as THREE.Object3D; yield seated(a, b); a.lookAt(food); b.lookAt(food); yield 1.2; a.lookAt(b); b.lookAt(a); void a.act('after_you'); yield a.say('You have it.'); void b.act('refuse'); yield b.say('No, you.'); yield 0.4; a.lookAt(food); yield 0.7; a.lookAt(b); yield a.say('I insist.'); b.lookAt(food); yield 0.6; b.lookAt(a); yield b.say('I could not.'); a.lookAt(food); b.lookAt(food);
    const p = place(food); yield c.goTo(V(p.x + 0.62, t.spot.at.y, p.z), { near: 0.1 }); yield c.face(food); a.lookAt(c); b.lookAt(c); yield 0.25; yield* leads(t, c, 'right', [place(c.joint('rightHand')), p.clone().setY(p.y + 0.04)], 0.55); c.hold(food); yield 0.1; c.reach(null, 'right'); yield 0.35; yield c.act('eat_sandwich', { seconds: 3.2 }); yield 0.2; yield c.say('Tuna.'); yield both(t, (function* () { yield c.goTo(t.at(-2.0, -1.6), { near: 0.3 }); })(), (function* () { yield 0.9; a.lookAt(b); b.lookAt(a); yield 0.9; a.lookAt(t.keep.plate_empty); b.lookAt(t.keep.plate_empty); yield 1.1; })());
  },
};

// ---------------------------------------------------------------------------------------------- tables
/** She has carried the milk cans since she was nine. */
const BEST_OF_THREE: Scene = {
  title: 'Best of three', moves: 'arm_wrestle show_muscles no_harm', people: 2, cast: ['woman_wool_coat', 'lumberjack'], marks: [[0.59, 0.2, -38], [-0.59, 1.7, 142]], code: "yield june.act('arm_wrestle', { with: joe, on: table })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield b.act('show_muscles', { speed: 1.3 }); yield 0.2; yield b.say('Ready, ma\'am?'); yield 0.3; yield b.act('arm_wrestle', { with: a, on: t.with.table }); /* whoever begins it goes down */ yield 0.3; b.lookAt(a); yield 0.9; yield b.say('I was not ready.'); a.lookAt(b); yield 0.8; yield a.say('Other arm?'); yield 0.5; b.lookAt(null); yield b.act('no_harm'); yield 0.2;
  },
};
/** He asks for it. That is the beautiful thing about this profession. */
const NOT_YOU: Scene = {
  title: 'It is not you', moves: 'throw_drink', people: 2, cast: ['woman_party_blond', 'man_white_shirt'], marks: [[0.95, 1.1, 167], [0.7, 0.0, 347]], most: 48, code: "joe.hold('beer_mug'); yield joe.act('throw_drink', { with: june })",
  ready(t) { empty(t); thing(t, 'beer_mug', place(t.with.table).add(V(0.12, 0, -0.18)), 200, 'second'); },
  *play(t) {
    const { a, b } = t; glass(a, 'beer_mug'); a.lookAt(b); b.lookAt(a); yield 0.4; yield b.say('It is not you.'); yield 0.6; yield b.say('It is me.'); yield 0.5; yield a.act('throw_drink', { with: b }); yield 0.4; a.lookAt(b); yield a.say('Sorry. Was that all right?'); b.lookAt(a); yield 0.9; yield b.say('One more. For safety.'); yield 0.3; const m = t.keep.second as THREE.Object3D; a.hold(null, 'right'); yield a.face(m); yield* leads(t, a, 'right', [place(a.joint('rightHand')), place(m).add(V(0, 0.08, 0))], 0.5); a.hold(m); a.reach(null, 'right'); yield 0.3; yield a.face(b); a.lookAt(b); yield 0.4; yield a.act('throw_drink', { with: b }); yield 0.5;
  },
};
/** At two in the morning everything is wiped that does not get up and go. */
const CLOSING_TIME: Scene = {
  title: 'Closing time', moves: 'asleep_at_table wipe_table look_at_watch', people: 2, cast: ['man_heavy_coat', 'woman_pink_blouse'], marks: [[0.35, 0.05, 30], [-1.35, 2.25, 150]], most: 44, code: "yield joe.act('sit_table'); yield joe.act('asleep_at_table')",
  ready(t) { empty(t); seats(t, t.a, t.with.seat, 'sit_table'); },
  *play(t) {
    const { a, b } = t, desk = place(t.with.table), side = V(desk.x - 0.74, t.spot.at.y, desk.z + 0.02); yield seated(a); yield 0.4; void a.act('asleep_at_table'); yield 2.6; b.hold('cloth'); yield b.goTo(side, { near: 0.1 }); yield b.face(desk); b.lookAt(a); yield b.say('We are closing.'); yield 1.2; yield b.act('look_at_watch'); b.lookAt(null); const y = desk.y + 0.03, ring = (x: number, z: number, r: number): THREE.Vector3[] => [0, 1, 2, 3, 4, 5, 6].map((i) => V(x + Math.sin(i * 1.05) * r, y, z + Math.cos(i * 1.05) * r));
    void b.act('wipe_table', { seconds: 3 }); yield 3.1; yield* leads(t, b, 'right', ring(desk.x - 0.2, desk.z + 0.05, 0.09), 0.2); const head = place(a.joint('head')).add(V(0, 0.13, 0)), over = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => head.clone().add(V(Math.sin(i * 1.2) * 0.05, 0.01, Math.cos(i * 1.2) * 0.05))); yield* leads(t, b, 'right', [V(desk.x - 0.1, y, desk.z + 0.1), head.clone().add(V(-0.05, 0.12, 0)), ...over], 0.24); b.lookAt(a); yield 0.4; b.reach(null, 'right'); yield 0.7; b.lookAt(null); yield b.goTo(t.mark(1).at, { near: 0.3 });
  },
};

/** She has tried it with the cloth, with the clock and with words. */
const LAST_ONE: Scene = {
  title: 'Is it morning?', moves: 'wake_sleeper asleep_at_table look_at_watch', people: 2, cast: ['man_heavy_coat', 'woman_pink_blouse'], marks: [[0.35, 0.05, 30], [-1.35, 2.25, 150]], most: 50, code: "joe.act('asleep_at_table'); yield june.act('wake_sleeper', { with: joe })",
  ready(t) { empty(t); seats(t, t.a, t.with.seat, 'sit_table'); },
  *play(t) {
    const { a, b } = t; yield seated(a); yield 0.3; void a.act('asleep_at_table'); yield 3; const seat = place(t.with.seat); b.lookAt(a); yield b.goTo(V(seat.x + 0.35, t.spot.at.y, seat.z + 0.72), { near: 0.2 }); /* on the far side of him, or she would stand in the picture */ yield b.act('wake_sleeper', { with: a }); yield 0.2; yield a.say('Is it morning?'); yield 0.4; yield b.act('look_at_watch'); b.lookAt(a); yield b.say('It is Tuesday.'); yield 0.9; a.lookAt(null); yield 0.5; void a.act('asleep_at_table'); yield 1.6; b.lookAt(you(t)); yield 1.4; yield b.act('shrug'); b.lookAt(null); yield b.goTo(t.mark(1).at, { near: 0.3 });
  },
};

// ---------------------------------------------------------------------------------------------- the dance floor and the stage
/** They won the cup of the county, and it is still on the television set. */
const SINCE_1946: Scene = {
  title: 'Since 1946', moves: 'bow_grand salsa salsa_dip aching_back clap', people: 4, cast: ['grandfather', 'woman_wool_coat', 'man_hoodie', 'woman_long_hair'], marks: [[0.7, 0.2, 100], [-0.65, 0.1, -80], [2.08, 0.04, 250], [-0.03, -2.0, 20]], most: 48, code: "yield joe.act('salsa', { with: june, seconds: 9 })",
  *play(t) {
    const { a, b, c, d } = t, stops = function* (p: Person, after: number, claps: number): Generator<any, void, any> { yield after; p.stop(); p.lookAt(a); yield p.face(a.position.clone()); yield p.act('clap', { seconds: claps }); }; void c.act('dance_hiphop', { seconds: 14 }); void d.act('dance_groove', { seconds: 14 }); a.lookAt(b); b.lookAt(a); yield 0.5; yield a.act('bow_grand'); yield b.say('If you must, Walter.'); a.lookAt(null); b.lookAt(null);
    yield both(t, (function* () { yield a.act('salsa', { with: b, seconds: 8 }); yield a.act('salsa_dip', { with: b }); })(), stops(c, 4.5, 9.4), stops(d, 5.6, 8.2)); yield 0.3; const back = a.act('aching_back'); yield 0.35; yield* t.both(b.act('aching_back'), back); a.lookAt(b); yield 0.3; yield a.say('Same time tomorrow?'); yield 0.5;
  },
};
/** He has read a book about it. */
const DO_NOT_COUNT: Scene = {
  title: 'Do not count', moves: 'chacha_basic no_harm dance_slow_together', people: 2, marks: [[0.55, 0.3, 95], [-0.55, 0.2, -85]], most: 46, code: "yield joe.act('dance_slow_together', { with: june, seconds: 9 })",
  *play(t) {
    const { a, b } = t; a.lookAt(b); b.lookAt(a); yield 0.4; const x = a.act('chacha_basic', { with: b, seconds: 5.5 }); yield 1.4; a.say('One, two, three.', { over: true }); yield 2.6; a.say('Four, five ...', { over: true }); yield x; yield b.say('Ow.'); a.lookAt(b); yield a.act('no_harm'); yield 0.3; yield b.say('Do not count.'); yield 0.4; const y = a.act('dance_slow_together', { with: b, seconds: 8 }); yield 6.2; a.say('One.', { over: true }); yield 1.0; b.say('Eddie.', { over: true }); yield y; yield 0.4;
  },
};
/** The best dancers are those who believe themselves alone. */
const NOBODY_LOOKS: Scene = {
  title: 'Nobody is looking', moves: 'dance_airplane dance_sway stand_frozen stretch_up', people: 2, cast: ['man_blue_shirt', 'woman_short_blond'], marks: [[0.1, 0.2, 0], [2.5, -1.2, 90]], most: 46, code: "joe.act('dance_airplane', { seconds: 12 })",
  *play(t) {
    const { a, b } = t; void a.act('dance_sway', { seconds: 9 }); yield 2.6; a.lookAt(t.at(3, 1, 1.5)); yield 0.7; a.lookAt(t.at(-3, 1, 1.5)); yield 0.8; a.lookAt(null); yield 0.3; void a.act('dance_airplane', { seconds: 14 }); yield 2.4; yield b.goTo(t.at(0.95, 0.45), { near: 0.12 }); yield b.face(a); b.lookAt(a); yield 0.9; a.stop(); a.lookAt(b); void a.act('stand_frozen', { seconds: 2 }); yield 2.1; a.stop(); yield 0.1; yield a.act('stretch_up'); a.lookAt(b); yield 1.0; b.lookAt(null); void b.act('dance_airplane', { seconds: 6 }); yield 1.8; a.lookAt(null); void a.act('dance_airplane', { seconds: 4.6 }); yield 5.2;
  },
};
/** He used to be a jukebox man himself. */
const IT_TAKES_COINS: Scene = {
  title: 'It takes coins', moves: 'play_piano play_piano_lively play_piano_fast pat_pockets', people: 2, cast: ['man_afro', 'woman_pink_blouse'], marks: [[0.1, 0.35, 0], [1.05, 0.95, 140]], most: 46, code: "yield joe.sit(seat); yield joe.act('play_piano', { seconds: 16 })",
  ready(t) { empty(t); seats(t, t.a, t.with.seat); const p = place(t.with.table); thing(t, 'whiskey_glass', V(p.x + 0.29, t.spot.at.y + 1.12, p.z - 0.56), 0, 'tips'); },
  *play(t) {
    const { a, b } = t, jar = place(t.keep.tips).add(V(0, 0.2, 0)), pays = function* (): Generator<any, void, any> { b.lookAt(t.keep.tips); yield* leads(t, b, 'right', [place(b.joint('rightHand')), jar], 0.5); sound(t, 'coins', jar); yield 0.25; b.reach(null, 'right'); b.lookAt(a); }; yield seated(a); void a.act('play_piano', { seconds: 60 }); b.lookAt(a); yield 4.2; yield* pays(); yield 0.35; void a.act('play_piano_lively', { seconds: 60 }); void b.act('dance_easy', { seconds: 3.6 }); yield 4.2; b.stop(); yield 0.3; yield* pays(); yield 0.35; void a.act('play_piano_fast', { seconds: 7.4 }); yield 4.4; yield b.act('pat_pockets', { speed: 1.2 }); yield b.say('That is all I have.'); yield 0.3; a.lookAt(b); yield 0.4; void a.act('shrug'); yield 0.5; yield a.say('Then that was all.'); yield 0.5;
  },
};
/** They only needed somebody for the microphone. */
const ONE_TWO: Scene = {
  title: 'One, two', moves: 'bow_grand thumbs_up applaud', people: 2, cast: ['woman_skirt_suit', 'man_waistcoat'], marks: [[0.1, 0.12, 0], [-1.35, 1.95, 140]], code: "yield joe.act('bow_grand')",
  *play(t) {
    const { a, b } = t, mic = place(t.with.mic), tap = mic.clone().add(V(0.02, 0.06, 0.02)); b.lookAt(a); a.lookAt(mic); yield 0.6; yield* leads(t, a, 'right', [place(a.joint('rightHand')), tap], 0.55); for (let i = 0; i < 2; i++) { sound(t, 'mic_handling', mic); yield* leads(t, a, 'right', [tap, tap.clone().add(V(0, 0.07, -0.02)), tap], 0.13); } a.reach(null, 'right'); a.lookAt(you(t)); yield 0.6; yield a.say('One.'); yield 0.35; yield a.say('Two.'); yield 0.4; yield b.act('thumbs_up'); a.lookAt(b); yield b.say('That is it. Thank you.'); yield 1.1; yield a.say('I have learned a whole song.'); yield 1.1; a.lookAt(null); yield a.act('bow_grand'); yield b.act('applaud', { seconds: 2.6 }); yield 0.4;
  },
};
/** It goes like this every evening, and both look forward to it. */
const SOMETHING_QUIETER: Scene = {
  title: 'Something quieter', moves: 'drums cover_ears calm_down no_harm drum_solo', people: 2, cast: ['man_afro', 'man_waistcoat'], marks: [[1.42, -0.95, 0], [-1.0, 1.5, 130]], most: 44, code: "yield joe.sit(seat); yield joe.act('drums', { seconds: 10 })",
  ready(t) { empty(t); seats(t, t.a, t.with.seat); },
  *play(t) {
    const { a, b } = t; yield seated(a); void a.act('drums', { seconds: 60 }); yield 1.6; yield b.goTo(t.at(0.5, 0.72), { near: 0.12 }); yield b.face(a); void b.act('cover_ears', { seconds: 1.6 }); yield 1.9; b.lookAt(a); const quiet = b.act('calm_down'); yield 1.1; void a.act('no_harm'); yield quiet; a.lookAt(b); yield b.say('Thank you.'); b.lookAt(null); yield b.goTo(t.at(0.36, 1.15), { near: 0.1 });
    a.lookAt(null); void a.act('drums', { seconds: 0.62 }); yield 0.75; yield b.face(a); b.lookAt(a); a.lookAt(t.at(1.4, 2.4, 2.4)); yield 1.5; yield b.say('Every evening.'); b.lookAt(null); a.lookAt(null); void a.act('drum_solo', { seconds: 5.5 }); yield 1.1; void b.act('dance_easy', { seconds: 4.2 }); yield 4.6;
  },
};
/** One has it, or one has not. */
const THE_TOUCH: Scene = {
  title: 'The touch', moves: 'kick use shake_leg finger_gun', people: 2, cast: ['man_track_jacket', 'woman_leather_jacket'], marks: [[-0.12, -0.02, 0], [-1.3, -2.5, 20]], most: 44, code: "yield joe.act('kick')",
  *play(t) {
    const { a, b } = t, box = place(t.with.jukebox), at = t.at(0.12, -0.12), edge = box.clone().add(V(-0.4, 0.24, -0.2)), piano = t.lot.spots.bar_piano?.with.piano, silent = (seconds: number): void => { if (piano) piano.userData.played = t.g.time + seconds - 5; } /* the music of the lot (hearing.ts) waits five seconds after the last note of a piano, and then comes back by itself, whatever has become of this scene */, taps = function* (p: Person): Generator<any, void, any> { yield* leads(t, p, 'right', [place(p.joint('rightHand')), edge.clone().add(V(-0.16, 0.1, 0)), edge], 0.28); sound(t, 'table_thump', edge); p.reach(null, 'right'); };
    silent(40); a.lookAt(box); sound(t, 'coins', box); yield a.act('use'); yield 0.9; yield a.goTo(t.at(-0.14, -0.42), { near: 0.1 }); yield a.face(box); sound(t, 'transformer_hum', box, { gain: 0.4 }); yield a.act('kick'); yield a.act('shake_leg'); const comes = b.goTo(at, { near: 0.1 }); yield a.goTo(t.at(-0.95, 0.3), { near: 0.12 }); void a.face(at); a.lookAt(b); yield comes; yield b.face(box); b.lookAt(box); yield* taps(b); yield 0.15; silent(0); yield 0.8; yield b.face(a); b.lookAt(a); yield b.act('finger_gun'); b.lookAt(null);
    yield both(t, (function* () { yield b.goTo(t.at(2.2, -0.8), { near: 0.3 }); })(), (function* () { yield 1.3; yield a.goTo(at, { near: 0.1 }); yield a.face(box); a.lookAt(box); yield* taps(a); silent(9); yield 1.2; a.lookAt(you(t)); yield 1.3; })()); a.lookAt(null);
  },
};
/** Thirty years of practice, and somebody else's luck. */
const DO_NOT_LOOK: Scene = {
  title: 'Do not look', moves: 'loosen_up throw_dart double_take', people: 2, cast: ['man_club_suit', 'woman_party_blond'], marks: [[0.0, 0.16, 0], [1.5, 0.2, 157]], most: 44, code: "yield joe.act('throw_dart')",
  ready(t) { empty(t); for (const n of ['miss', 'bull', 'hers']) { const d = thing(t, 'dart', t.at(0, -30), 0, n); d.visible = false; } },
  *play(t) {
    const { a, b } = t, bull = place(t.with.bull), hers = t.keep.hers as THREE.Object3D, sticks = (n: string, x: number, y: number): void => { const d = t.keep[n] as THREE.Object3D; d.position.set(bull.x + x, bull.y + y, bull.z - 0.02); d.rotation.set(0, Math.PI, 0); d.visible = true; d.updateMatrixWorld(true); }; glass(b); hers.visible = true; b.hold(hers, 'left'); b.lookAt(you(t));
    yield a.act('loosen_up'); a.lookAt(bull); yield 0.4; const x = a.act('throw_dart', { to: bull.clone().add(V(-0.5, 0.12, 0)) }); yield 3.45; sticks('miss', -0.5, 0.12); yield x; yield 0.4; yield a.say('Nearly.'); yield 0.4;
    void b.act('point_back', { hand: 'left' }); yield 0.66; const p0 = place(b.joint('leftHand')); b.hold(null, 'left'); t.g.scene.add(hers); const t0 = t.g.time; yield () => { const u = Math.min(1, (t.g.time - t0) / 0.42); hers.position.lerpVectors(p0, bull, u); hers.position.y += Math.sin(u * Math.PI) * 0.16; hers.rotation.set(0, Math.PI, 0); hers.updateMatrixWorld(true); return u >= 1; }; hers.visible = false; sticks('bull', 0, 0); sound(t, 'dart_hit', bull);
    yield 0.5; yield a.act('double_take'); a.lookAt(b); yield 0.6; b.lookAt(a); yield b.say('What?'); yield 0.3; b.lookAt(null); yield b.act('drink', { seconds: 2.2 }); yield 0.3;
  },
};
/** Geometry is one thing. */
const YOUR_TURN: Scene = {
  title: 'Your turn', moves: 'study_table look_at_watch tap_foot dust_hands', people: 2, cast: ['man_sports_jacket', 'man_feed_cap'], marks: [[-0.7, 0.42, 0], [1.75, 2.1, -90]], most: 46, code: "yield joe.act('study_table', { seconds: 6 })",
  ready(t) { // the five balls of the table belong to the room; this one is his
    empty(t); const o = (t.keep.ball ??= new THREE.Mesh(new THREE.SphereGeometry(0.0286, 20, 14), new THREE.MeshStandardMaterial({ color: '#c8621c', roughness: 0.15 }))) as THREE.Mesh, top = place(t.with.table); o.castShadow = o.visible = true; o.position.set(top.x + 1.08, t.spot.at.y + 0.828, top.z + 1.2); t.g.scene.add(o);
  },
  *play(t) {
    const { a, b } = t, top = place(t.with.table), y = t.spot.at.y, o = t.keep.ball as THREE.Mesh, ball = o.position.clone(), hole = V(top.x + 1.36, ball.y + 0.02, top.z + 1.76), hand = V(0, 0.06, 0); b.lookAt(a); void a.act('study_table', { seconds: 5 }); yield 2.6; yield b.act('look_at_watch'); yield 0.5; a.stop(); yield 0.3; yield a.goTo(V(top.x + 0.5, y, top.z - 0.31), { near: 0.1 }); yield a.face(t.turn(0)); void a.act('study_table', { seconds: 12 }); void b.act('tap_foot', { seconds: 2.4 }); yield 2.6;
    b.lookAt(ball); yield* leads(t, b, 'left', [place(b.joint('leftHand')), ball.clone().add(hand)], 0.5); sound(t, 'pool_balls', ball, { gain: 0.4 }); yield* leads(t, b, 'left', [ball.clone().add(hand), ball.clone().lerp(hole, 0.5).add(V(0, 0.2, 0)), hole.clone().add(hand)], 0.45, (p) => { o.position.copy(p).sub(hand); }); o.visible = false; sound(t, 'pool_balls', hole); b.reach(null, 'left'); yield 0.3; yield b.act('dust_hands'); b.lookAt(a); a.stop(); a.lookAt(b); yield 0.3; yield b.say('Your turn.'); yield 1.3; a.lookAt(hole); yield 0.9;
  },
};
/** Everything here was painted this morning. */
const WET_PAINT: Scene = {
  title: 'Evening', moves: 'lean fix_hair look_over_shoulder', people: 2, cast: ['man_black_suit', 'woman_blue_blouse'], marks: [[0.1, -0.05, 0], [-2.05, 0.05, 90]], most: 40, code: "joe.act('lean', { seconds: 8 })",
  *play(t) {
    const { a, b } = t; void a.act('lean', { seconds: 30 }); yield 2.2; const comes = b.goTo(t.at(-0.4, 0.8), { near: 0.12 }); yield 0.7; a.lookAt(b); void a.act('fix_hair'); yield comes; yield b.face(a); b.lookAt(a); yield 0.4; yield a.say('Evening.'); yield 0.7; b.lookAt(a.position.clone().setY(t.spot.at.y + 1.2)); yield 0.8; yield b.say('That is wet paint.'); b.lookAt(a); yield 1.2; yield a.say('I know.'); yield 0.6; b.lookAt(null); yield both(t, (function* () { yield b.goTo(t.at(1.5, 1.1), { near: 0.3 }); })(), (function* () { yield 1.6; a.stop(); yield 0.5; a.lookAt(null); yield a.act('look_over_shoulder'); sound(t, 'hug_cloth', a.position); yield 0.4; })());
  },
};

/** A kitchen as people have it, except that somebody has to be able to carry it away. */
const THE_OTHERS: Scene = {
  title: 'And the others?', moves: 'wash_and_dry', people: 2, cast: ['woman_cardigan', 'man_beige_sweater'], marks: [[0.03, 0.02, 0], [-0.95, 0.0, 12]], most: 36, code: "yield june.act('wash_and_dry', { with: joe })",
  *play(t) {
    const { a, b } = t, rack = t.at(-0.62, 0.55, 1.02); a.hold('plate_empty'); a.hold('sponge', 'left'); b.hold('dish_towel'); yield 0.3; yield b.act('wash_and_dry', { with: a }); a.lookAt(b); yield 0.4; b.lookAt(rack); yield 0.9; yield b.say('And the others?'); yield 0.4; yield a.say('Those are glued on.'); yield 0.8; b.lookAt(a); yield 0.9; b.lookAt(rack); yield 1.0;
  },
};

// ---------------------------------------------------------------------------------------------- out of doors
/** He only wanted to get past. */
const RESPECT: Scene = {
  title: 'Respect', moves: 'toprock breakdance locking cossack_dance bow', people: 3, cast: ['man_track_jacket', 'man_hood_up', 'grandfather'], marks: [[0.95, 0.15, 5], [-0.95, 0.15, -5], [-3.6, 0.9, 90]], most: 50, code: "yield joe.act('breakdance')",
  *play(t) {
    const { a, b, c } = t, mid = t.at(-0.05, 1.05); c.hold('walking_stick'); c.gait('stick'); b.lookAt(a); void b.act('dance_easy', { seconds: 30 }); void a.act('toprock', { seconds: 2.4 }); yield 2.5; const spins = a.act('breakdance'); yield 5.2; const comes = c.goTo(mid, { near: 0.12 }); yield spins; a.lookAt(b); yield 0.2; b.lookAt(null); void b.act('locking', { seconds: 3.6 }); yield 3.7; b.lookAt(a); yield comes; yield 0.4; c.gait(null); yield c.face(b); a.lookAt(c); b.lookAt(c); yield 0.6; yield c.handTo(b); yield () => !!b.holding('right') || !!b.holding('left'); yield c.face(t.turn(0)); yield 0.3; yield c.act('cossack_dance', { seconds: 2.9 }); yield 0.4; yield c.face(b); yield b.handTo(c); yield () => !!c.holding('right') || !!c.holding('left'); yield 0.3; c.gait('stick');
    yield both(t, (function* () { yield c.goTo(t.at(3.4, 1.0), { near: 0.3 }); yield 0.3; c.gait(null); })(), (function* () { yield 1.0; yield* t.both(a.act('bow'), b.act('bow')); })());
  },
};
/** It took them a whole summer. */
const ALL_SUMMER: Scene = {
  title: 'All summer', moves: 'secret_handshake arms_folded shrug', people: 3, cast: ['man_denim_jacket', 'man_red_top', 'man_balding'], marks: [[0.5, 0.2, 90], [-0.45, 0.15, -90], [-2.4, -0.3, 60]], most: 40, code: "yield june.act('secret_handshake', { with: joe })",
  *play(t) {
    const { a, b, c } = t; c.lookAt(a); const theirs = a.act('secret_handshake', { with: b }); yield 4.6; const comes = c.goTo(t.at(-1.5, 0.25), { near: 0.15 }); yield theirs; yield 0.5; b.lookAt(c); yield comes; yield* t.both(c.face(b), b.face(c)); a.lookAt(c); b.lookAt(c); yield 0.2; yield c.say('May I?'); yield 0.3; a.lookAt(b); void a.act('arms_folded', { seconds: 9 }); yield 0.7; yield c.act('secret_handshake', { with: b }); yield 0.4; a.stop(); yield b.face(a); b.lookAt(a); a.lookAt(b); yield 0.3; yield a.say('Who told him?'); yield b.act('shrug'); yield 0.5;
  },
};
/** He had the kiss in his contract. */
const AND_CUT: Scene = {
  title: 'And cut', moves: 'almost_kiss kiss', people: 3, cast: ['man_black_suit', 'woman_party_blond', 'man_down_jacket'], marks: [[0.3, 0.1, -90], [-0.3, 0.1, 90], [1.35, 1.6, 221]], most: 50, code: "yield joe.act('kiss', { with: june })",
  *play(t) {
    const { a, b, c } = t; c.lookAt(a); a.lookAt(b); b.lookAt(a); yield c.say('And action.'); yield 0.3; yield a.act('almost_kiss', { with: b }); yield c.say('Cut. Where is the kiss?'); a.lookAt(c); b.lookAt(c); yield 0.4; yield b.say('He forgot it.'); yield 0.5; a.lookAt(b); b.lookAt(a); yield c.say('Once more.'); const x = a.act('kiss', { with: b }); yield 3.6; c.say('And cut. Thank you.', { over: true }); yield x; yield 0.3; const y = a.act('kiss', { with: b }); yield 2.0; c.lookAt(null); yield both(t, goes(c, 'tiptoe', t.at(3.2, 1.9), 0.3), (function* () { yield y; })());
  },
};
/** The director had said: into the sunset. He had not said how far. */
const EVER_AFTER: Scene = {
  title: 'Happily ever after', moves: 'hand_in_hand facepalm', people: 3, cast: ['man_black_suit', 'woman_party_blond', 'man_down_jacket'], marks: [[0.4, 0.8, 0], [-0.4, 0.8, 0], [-1.5, 0.3, 75]], most: 44, code: "yield june.act('hand_in_hand', { with: joe, to: [1, -7] })",
  *play(t) {
    const { a, b, c } = t; c.lookAt(t.at(0, -1, 1.4)); a.lookAt(b); b.lookAt(a); yield 0.8; yield a.act('hand_in_hand', { with: b, to: t.at(0.1, -2.7) }); yield 0.7; a.lookAt(b); b.lookAt(a); yield 1.3; yield b.say('How far?'); yield 0.6; yield a.say('He did not say.'); yield 0.9; a.lookAt(null); b.lookAt(null); yield a.act('hand_in_hand', { with: b, to: t.at(0.5, 0.9) }); a.lookAt(c); b.lookAt(c); yield 0.3; yield c.act('facepalm'); yield 0.3;
  },
};
/** He has been that tired since Tuesday. */
const VERY_TIRED: Scene = {
  title: 'He is very tired', moves: 'sit_yawn', people: 2, cast: ['grandfather', 'woman_wool_coat'], marks: [[0.32, -0.35, 0], [-0.32, -0.35, 0]], most: 40, code: "yield joe.sit(bench); yield joe.act('sit_yawn')",
  ready(t) { empty(t); seats(t, t.a, beside(t.with.seat, 0.3)); seats(t, t.b, beside(t.with.seat, -0.32)); },
  *play(t) {
    const { a, b } = t; yield seated(a, b); yield 1.4; a.lookAt(b); yield 0.8; a.lookAt(null); yield 0.6; yield a.act('sit_yawn'); const sh = place(a.joint('rightUpperArm')), far = place(b.joint('rightUpperArm')), neck = place(b.joint('neck')), her = far.clone().sub(sh).setY(0).normalize(), ahead = V(her.z, 0, -her.x), by = (p: THREE.Vector3, x: number, y: number, z: number): THREE.Vector3 => p.clone().addScaledVector(her, x).addScaledVector(ahead, z).add(V(0, y, 0));
    yield* leads(t, a, 'right', [place(a.joint('rightHand')), by(sh, 0.2, 0.2, 0.34), by(sh, 0.34, 0.46, 0.12), by(neck, 0.05, 0.3, 0), by(far, 0, 0.09, -0.05)], 0.6); yield 0.8; b.lookAt(far); yield 1.1; b.lookAt(a); a.lookAt(t.at(1.5, 4, 1.2)); yield 1.4; b.lookAt(null); yield b.say('You are very tired today.'); yield 0.6; a.lookAt(b); yield a.say('Since Tuesday.'); yield 1.6; a.reach(null, 'right'); yield 0.5;
  },
};

/** By the spot where they play, in the order they come. */
export const TOGETHER: Record<string, readonly Scene[]> = {
  bar_stools: [COLD_TEA], till: [THIS_ONE_IS_MINE], behind_bar: [LONG_SLIDE], booth: [NEVER_LOVED_YOU], booth2: [THE_LAST_ONE], arm_table: [BEST_OF_THREE], toast_table: [NOT_YOU], sleeper_table: [CLOSING_TIME, LAST_ONE],
  dance_floor: [SINCE_1946], dance_floor_edge: [NOBODY_LOOKS, DO_NOT_COUNT], bar_piano: [IT_TAKES_COINS], band_stage: [ONE_TWO], drums: [SOMETHING_QUIETER], jukebox: [THE_TOUCH], darts: [DO_NOT_LOOK], pool_table: [YOUR_TURN], bar_wall: [WET_PAINT],
  sink: [THE_OTHERS], dance_corner: [RESPECT, ALL_SUMMER], the_end: [AND_CUT, EVER_AFTER], street_bench: [VERY_TIRED],
};
