import { type Game, THREE } from 'gecam';
import type { Lot, SetName } from './lot.ts';

/**
 * What the lot sounds like when nobody plays anything: from each set what one would hear standing in it or beside it, and all of it comes out of something. The music comes out of a jukebox or a radio, one song at a time. The crickets of Stage 3 come out of a
 * recorder behind a tree, with an owl that is always the same owl; and Route 9 is loud, though nobody has ever driven on it. Somewhere else a take is always about to begin: a bell, a megaphone, silence, and two rings when it is over.
 *
 * Never much at once: beside the air of a place, a song and what goes on by itself there is one small noise at a time, with pauses, and only where the visitor cannot see that nobody makes it. Walls are walls: what goes on in a hall is heard outside through its door,
 * and whoever stands in a hall hears the hall, and the loudspeaker under its roof.
 */
export interface Hearing {
  /** The bell of the stage a scene plays on: once long, and everybody keeps still; twice short, and everybody may cough. */ bell(what: 'take' | 'cut', at?: THREE.Vector3): void;
}
type P = readonly [x: number, y: number, z: number];
/** The air of each set, outside and under a roof. */
const AIR: Record<SetName, readonly [out: string, gain: number, inside?: string, insideGain?: number]> = {
  gate: ['suburb_day', 1], lot: ['suburb_day', 0.8], street: ['suburb_day', 0.6, 'house', 0.7], house: ['suburb_day', 0.7, 'house', 1], cars: ['suburb_day', 0.6], bar: ['suburb_day', 0.6, 'house', 0.9], gym: ['suburb_day', 0.8, 'warehouse_empty', 0.7], workshop: ['suburb_day', 0.8, 'warehouse_empty', 0.6],
  police: ['suburb_day', 0.8, 'office_night', 0.8], stunt: ['suburb_day', 0.9], wood: ['suburb_day', 0.7, 'warehouse_empty', 0.3], stand: ['suburb_day', 0.9], tank: ['harbour', 0.5],
};
/** What the man with the megaphone has to say. He is the assistant director of whatever is being shot over there. */
const CALLS = [
  'Quiet on Stage Two, please. The sofa is asleep.', 'Whoever has parked on the ocean, please move your car.', 'Extras for the end of the world, five minutes. Bring a jacket.', 'The rain is over. Would somebody please turn off the rain.', 'Would the real policeman come to the gate, please. The real one.',
  'Lunch is half an hour. It has always been half an hour.', 'We have found a left shoe. We believe it belongs to the monster.', 'Stage Three, it is midnight. Please stop saying good morning.', 'A little less wind, please. The hat was not insured.', 'The duck is not food. Thank you.',
  'Somebody has painted over the sign that says wet paint. It is still wet.', 'Everybody who died this morning is needed again at four.', 'Reel four is in the wrong can. Please look before you open the beans.',
];
/** On the grandstand they practise. */
const FEEL = [['And now amazed.', 'cheer_small', 0.7], ['And now a little less amazed.', 'applause_small', 0.5], ['And now moved. No. Moved.', 'applause_small', 0.25]] as const;
const CUTS = ['Cut. Thank you. That was almost it.', 'Cut. Lovely. Who was that?', 'Cut. And why is it Thursday?'] as const, FALLS = ['Thank you. Once more, and with your eyes open.', 'Thank you. That was nearly the mattress.', 'Very good. Now without waving.'] as const;

/** What the Captain says to whoever takes the wheel out of his hands (motorpool.ts). */
export const YIELDS = "She's all yours. I'm only an actor.";
const ROLLING = 'Quiet, please. And rolling.', OVER = { voice: 'man_gravel', radio: 'megaphone', loud: true } as const, INSIDE = { voice: 'man_gravel', radio: 'intercom' } as const, NEAR = { voice: 'man_gravel', radio: 'megaphone' } as const;
/** Everything that may be called across the lot, out in the open and under a roof: which of it somebody hears is left to chance, and what no tool has heard on its tour would have no voice. */
export const CALLED: readonly (readonly [text: string, how: object])[] = [...[...CALLS, ...CUTS, ROLLING].flatMap((t) => [[t, OVER], [t, INSIDE]] as const), ...[...FALLS, ...FEEL.map((f) => f[0])].map((t) => [t, NEAR] as const), ['Nothing happened.', { voice: 'man_southern', loud: true }], ['Not yet, Gerald.', { voice: 'man_british', loud: true }], [YIELDS, { voice: 'old_man_slow' }], ['On the ground!', { voice: 'man_gravel', loud: true }] /* the officer of the catalogue's arrest: a listener on his tour comes by there only now and then */];

/** `told`: a story is being told before him right now; then nobody far away puts in a word. */
export function hearing(g: Game, l: Lot, told: () => boolean = () => false): Hearing {
  const r = g.rng.fork('hearing'), ear = new THREE.Vector3(), s = l.spots, v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), has = (n: SetName): boolean => !!l.sets[n], at = (n: string, y = 1.2): THREE.Vector3 => s[n]!.at.clone().setY(s[n]!.at.y + y), V = (p: P): THREE.Vector3 => new THREE.Vector3(...p);
  const far = (p: THREE.Vector3): number => ear.distanceTo(p), hears = (p: THREE.Vector3, most: number): boolean => far(p) < most, /** Out of his sight: far off, or behind a wall. */ hidden = (p: THREE.Vector3): boolean => far(p) > 5 && (far(p) > 34 || !g.world.sees(ear, p)), /** Where one hears it: there or over the wall before it; from outside, at the door of the hall it is in. Null: nowhere, there is too much between. */ way = (set: SetName, p: THREE.Vector3): THREE.Vector3 | null => { const a = l.sets[set]?.inside && place !== set ? l.sets[set]!.entry.clone().setY(1.6) : p; return [a, a.clone().setY(a.y + 3.5)].find((q) => g.world.sees(ear, q)) ?? null; };
  ear.copy(g.cam.position); let place: SetName | null = null, roof = false, talk = 0;

  // ---- the air: by the set one stands in, and by whether there is a roof over the microphone
  const air = (): void => {
    const now = l.near(ear), a = AIR[now], under = !!a[2] && (!!g.world.ray(v.copy(ear), UP, 12, { people: false }) || l.sets[now]!.spots.some((n) => s[n]!.indoors && Math.hypot(s[n]!.at.x - ear.x, s[n]!.at.z - ear.z) < 2.4)); if (now === place && under === roof) return;
    const was = place; place = now; roof = under; g.sound.ambience(under ? a[2]! : a[0], { gain: under ? a[3]! : a[1], seconds: was ? 1.6 : 0.1 });
  };

  // ---- what goes on by itself: loops that begin where one can hear them, and end where one cannot
  const loops: { id: string; at: THREE.Vector3; gain: number; near: number; on: { stop(fade?: number): void } | null }[] = [], loop = (id: string, p: THREE.Vector3, gain: number, near: number): void => { loops.push({ id, at: p, gain, near, on: null }); };
  if (has('cars')) loop('bed_highway', V([27, 2, -13.4]), 1.4, 46); // behind the painted horizon
  if (s.sea_tank) loop('waves', at('sea_tank', 0.3), 0.8, 20);
  if (s.weather) loop('wind_howl', at('weather', 1.6), 0.35, 14);
  if (s.pump) loop('transformer_hum', at('pump', 1.4), 0.5, 7);
  if (s.catering) loop('room_fridge', at('catering', 1), 1.6, 8);

  // ---- music: out of whatever stands nearest and can play, one song at a time, and none while somebody plays himself
  const radios: { at: THREE.Vector3; box: THREE.Object3D; near: number; gain: number; songs: readonly string[]; n: number }[] = [], radio = (p: THREE.Vector3, near: number, gain: number, ...songs: string[]): void => { const box = new THREE.Object3D(); box.position.copy(p); g.scene.add(box); radios.push({ at: p, box, near, gain, songs, n: r.int(0, songs.length - 1) }); };
  if (s.jukebox) radio(V([19.0, 1.0, -5.4]), 24, 2.4, 'music_night_drive', 'music_small_town', 'music_race_video'); if (s.dance_corner) radio(V([-20.5, 0.5, 18.9]), 20, 3.5, 'music_training_video', 'music_race_video', 'music_night_drive'); if (s.court_hoop) radio(V([51.7, 0.65, -25.3]), 17, 2, 'music_race_video', 'music_training_video'); if (s.vice) radio(V([0.5, 1.15, -30.9]), 12, 1, 'music_small_town');
  let song: { stop(fade?: number): void } | null = null, from: (typeof radios)[number] | null = null, since = 0; const pianos = ['bar_piano', 'piano'].flatMap((n) => { const p = s[n]?.with.piano as THREE.Object3D | undefined; return p ? [p] : []; });
  const music = (): void => {
    const live = pianos.some((p) => g.time - ((p.userData.played as number | undefined) ?? -99) < 5 && hears(p.getWorldPosition(v), 26)), best = live ? null : radios.filter((q) => far(q.at) < q.near + (q === from ? 5 : 0)).sort((a, b) => far(a.at) / a.near - far(b.at) / b.near)[0] ?? null;
    if (best === from && (!from || g.time - since < 100)) return; song?.stop(0.7); song = null; from = best; since = g.time; if (best) song = g.sound.music(best.songs[best.n++ % best.songs.length]!, { from: best.box, gain: best.gain });
  };

  // ---- the wood: a recorder plays the night, over and over. It has forty seconds of it, one owl, and a place where it was cut
  if (has('wood')) {
    const p = V([-22.6, 0.4, -43.1]), box = g.props.add('boombox_black', { at: [p.x, p.z], facing: 205 }); p.copy(box.position).setY(box.position.y + 0.3); 
    g.run(function* () {
      for (;;) {
        yield () => hears(p, 30); const tape = g.sound.play('bed_crickets', { at: p, gain: 7 }); for (let i = 0; i < 6 && hears(p, 36); i++) { const t = g.time; yield () => g.time - t > 11.5 || !hears(p, 36); if (!hears(p, 36)) break; if (i % 2 === 0) g.sound.play('bird_owl', { at: p, gain: 0.9, take: 0 }); }
        tape.stop(0.02); if (hears(p, 36)) { g.sound.play('small_button', { at: p, gain: 2 }); yield 1.4; g.sound.play('tape_rewind', { at: p, gain: 1.2 }); yield 10.5; g.sound.play('small_button', { at: p, gain: 2 }); yield 0.5; } // the end of the tape; and once more from the beginning
      }
    });
  }

  // ---- small noises, one at a time
  type Row = { set: SetName; at: THREE.Vector3; /** From how far one hears it, metres; and how long it is not heard again, seconds: a joke is one only once. */ most: number; rests: number; due: number; does: (p: THREE.Vector3) => Generator<any, void, any> }; const rows: Row[] = [], row = (n: string, most: number, rests: number, does: Row['does'], y = 1): void => { if (s[n]) rows.push({ set: s[n]!.set, at: at(n, y), most, rests, due: 0, does }); }, hit = (id: string, p: THREE.Vector3, gain = 1, rate = 1): void => { g.sound.play(id, { at: p, gain: gain * r.range(0.8, 1.2), rate: rate * r.range(0.96, 1.04) }); };
  row('bar_stools', 24, 20, function* (p) { hit(r.pick(['glasses_clink', 'glass_down', 'glass_down', 'dishes']), p, 0.7); yield r.range(0.4, 1.1); if (r.chance(0.5)) hit('glass_down', p, 0.6); });
  row('pool_table', 22, 25, function* (p) { hit('pool_balls', p); yield r.range(0.7, 1.3); if (r.chance(0.6)) hit('pool_balls', p, 0.5); });
  row('court_hoop', 34, 50, function* (p) { let t = 0.62; for (let i = 0; i < 6; i++) { hit('ball_bounce', p, 0.9 * 0.82 ** i, 1 + i * 0.012); yield t; t *= 0.8; } }, 0.1); // a ball that got away
  row('court_catch', 26, 40, function* (p) { for (let i = r.int(2, 4); i--; ) { hit('shoe_squeak', p, 0.8); yield r.range(0.18, 0.5); } }, 0.1);
  row('weights', 22, 50, function* (p) { hit('barbell_clank', p, 0.8); yield r.range(1.6, 2.4); hit('barbell_clank', p, 0.6); });
  row('saw_horses', 34, 70, function* (p) { for (let i = r.int(7, 13); i--; ) { hit('saw_wood', p, i % 2 ? 1 : 0.7); yield r.range(0.34, 0.42); } yield 0.4; hit('impact_wood', p, 0.35); });
  row('nail_table', 38, 60, function* (p) { for (let i = r.int(3, 6); i--; ) { hit('hammer_nail', p, 0.7); yield r.range(0.4, 0.5); } if (r.chance(0.3)) { yield 0.2; hit('grunt_pain', p, 0.8); } });
  row('odd_shelves', 26, 400, function* (p) { hit('toolbox_rattle', p); yield 0.5; hit('impact_metal', p, 0.35); yield 1.8; yield g.sound.speak('Nothing happened.', { voice: 'man_southern', at: p, over: true, loud: true }); });
  row('crash_mats', 40, 240, function* (p) { hit('scream_man', p, 0.12); yield 1.1; hit('body_mat', p, 1.6); yield 1.2; yield g.sound.speak(r.pick(FALLS), { voice: 'man_gravel', radio: 'megaphone', at: p, over: true, gain: 0.45 }); });
  row('golf_cart', 60, 110, function* (p) { hit('duck_horn', p, 0.5); yield 0.2; });
  row('guard_post', 44, 90, function* (p) { hit('car_horn', p, 0.06); yield 0.2; });
  row('hall_phone', 24, 200, function* (p) { const ring = g.sound.play('phone_ring_old', { at: p, gain: 0.6 }); yield 5.6; ring.stop(0.05); });
  row('trailer_door', 32, 160, function* (p) { const ring = g.sound.play('phone_ring_80s', { at: p, gain: 0.6 }); yield 7.8; ring.stop(0.05); }); // the star does not answer
  row('drill_yard', 44, 80, function* (p) { hit('whistle_ref', p, 0.4); yield 0.2; });
  row('search_room', 26, 80, function* (p) { hit('radio_signals', p, 0.4); yield 0.8; hit('door_metal_slam', p, 0.3); });
  row('sea_tank', 22, 30, function* (p) { const gull = g.sound.play('bird_gull', { at: p, gain: 0.5 }); yield 3.4; gull.stop(0.02); }); // on a tape as well: it is cut short every time
  row('breakdown', 40, 150, function* (p) { hit('car_start_fail', p, 0.6); yield 0.2; });
  row('thicket', 26, 300, function* (p) { hit('howl_man', p, 0.35); yield 5.2; yield g.sound.speak('Not yet, Gerald.', { voice: 'man_british', at: p, over: true, loud: true }); });
  row('speaker', 70, 420, function* (p) { for (const [say, id, gain] of FEEL) { yield g.sound.speak(say, { voice: 'man_gravel', radio: 'megaphone', at: p, over: true, gain: 0.45 }); yield 0.5; hit(id, p, gain); yield 3.4; } }, 1.6);
  g.run(function* () { yield r.range(5, 9); for (;;) { const can = rows.filter((q) => g.time >= q.due && (roof ? q.set === place : !l.sets[q.set]!.inside || q.set !== place) && hears(q.at, q.most) && hidden(q.at) && way(q.set, q.at)); if (can.length && g.time - talk > 2 && !told()) { const q = r.pick(can); q.due = g.time + q.rests * r.range(0.8, 1.4); yield* q.does(way(q.set, q.at)!); } yield r.range(4, 11); } });

  // ---- somewhere else a take begins. Its man speaks through horns on masts, over the roofs; in a hall he is heard from the loudspeaker under the roof
  const bell = (what: 'take' | 'cut', p = at('stage_door', 3)): void => { g.run(function* () { for (let i = what === 'take' ? 1 : 2; i--; ) { const b = g.sound.play('alarm_bell', { at: p, gain: THREE.MathUtils.clamp(far(p) / 85, 0.03, 0.4) /* as loud here as over there: nobody films with a hand over his ear */ }); yield what === 'take' ? 1.2 : 0.3; b.stop(0.05); yield 0.3; } }); };
  const horns = ['stage_door', 'speaker', 'catwalk', 'weather', 'saucer', 'the_end', 'guard_post', 'pump'].filter((n) => s[n]).map((n) => at(n, 7.5)), horn = (): THREE.Vector3 | null => { const can = (roof ? l.sets[place!]!.spots.map((n) => at(n, 3)) : horns).filter((q) => far(q) > (roof ? 5 : 16) && far(q) < 95 && g.world.sees(ear, q)); return can.length ? r.pick(can) : null; };
  const calls = (text: string, p: THREE.Vector3): { done: boolean } => (roof ? g.sound.speak(text, { voice: 'man_gravel', radio: 'intercom', at: p, over: true, gain: 0.6 }) : g.sound.speak(text, { voice: 'man_gravel', radio: 'megaphone', loud: true, at: p, over: true, gain: 0.25 }));
  g.run(function* () {
    yield r.range(14, 26); for (let n = r.int(0, CALLS.length - 1); ; ) {
      const p = g.time - talk > 3 && !told() ? horn() : null; if (!p) { yield 4; continue; } n++;
      if (n % 3) yield calls(CALLS[n % CALLS.length]!, p); else { bell('take', p); yield 2.4; yield calls(ROLLING, p); yield r.range(14, 26); const q = horn(); if (q) { bell('cut', q); yield 1.4; yield calls(r.pick(CUTS), q); } }
      yield r.range(45, 95);
    }
  });

  g.every(0.25, () => {
    ear.copy(g.cam.position); if (g.people.all.some((p) => p.talking && hears(p.position, 25))) talk = g.time; air(); music();
    for (const q of loops) { const d = far(q.at); if (!q.on && d < q.near) q.on = g.sound.play(q.id, { at: q.at, gain: q.gain, loop: true }); else if (q.on && d > q.near + 6) { q.on.stop(0.8); q.on = null; } }
  });
  return { bell };
}
