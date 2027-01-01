import type { Game, Pad } from 'gecam';
import { TriggerEffect } from 'gecam/input/index.ts';
import { guide } from './guide.ts';
import { gapBar, head, tight, upright, YELLOW } from './hud.ts';

/** Where on the loop, in which weather, against whom. `push`: so many metres he tries to be in front; `rest`: when he takes it easy, which is when one gets past him. */
export const DUELS = [
  { name: 'MIDORI', what: '1988 FASTBACK - 330 PS', at: 300, weather: 'hazy', perKm: 5, power: 1.62, skill: 0.86, push: 40, rest: 4 },
  { name: 'THE DENTIST', what: '1985 SALOON - 390 PS', at: 5150, weather: 'rain', perKm: 5.5, power: 2.4, skill: 0.9, push: 45, rest: 6 },
  { name: 'THE BLACK GT', what: '1990 TWIN TURBO - 480 PS', at: 13000, weather: 'broken', perKm: 6, power: 1.8, skill: 0.94, push: 45, rest: 4 },
] as const;
/** Minutes after midnight: when each of them begins for whoever has lost none, and when it is light. */
const START = [43, 145, 263] as const, DAWN = 300;
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** What the player has chosen about them: how much of `push` and `rest` counts, how much better or worse they are, how far back he may fall, and how long they take it easy. */
const THEY = {
  near: { push: 0.35, rest: -8, skill: -0.02, behind: 150, easy: 1.4 }, fair: { push: 1, rest: 0, skill: 0, behind: 80, easy: 1 }, hard: { push: 1.5, rest: 14, skill: 0.03, behind: 60, easy: 0.6 },
} as const;
/** From here on back one may ask for a duel: metres behind the rival, and in front. */
const FLASH = { behind: 90, ahead: 40 };

export type Car = ReturnType<Game['vehicles']['add']>;
export type Night = ReturnType<typeof night> extends Generator<unknown, infer S, unknown> ? S : never;
type Shot = 'road' | 'wheel' | 'who' | 'behind' | 'rival';
/** Who sits in the three cars. The tape hides their faces; a dentist is one all the same. */
const WHO = ['woman_pink_blazer', 'doctor', 'man_black_suit'] as const;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** The road, the four cars, and the story of the night: three duels, and what gets in their way. */
export function* night(g: Game) {
  const road = g.place.expressway({ km: 20, seed: 4, bends: 'sweeping', tunnels: 3 }), route = road.route, L = route.length;
  yield;                                                    // the page takes a breath
  const spot = (d: number, lane: number) => { const p = route.at(d, road.lane(lane)); return { at: p.point, facing: p.heading }; };
  const along = (c: { position: any }): number => route.nearest(c.position).distance;
  const between = (a: { position: any }, b: { position: any }): number => ((along(a) - along(b) + L * 1.5) % L) - L / 2;
  /** Does he point back to where he came from? */
  const turned = (c: Car): boolean => Math.cos(((c.heading - route.at(along(c)).heading) * Math.PI) / 180) < -0.3;
  const first = Number(g.from?.duel ?? g.args.duel ?? (g.demo ? (g.seed - 1) % 3 : 0)), home = first > 2;          // home: all three are beaten, and it is getting light

  const made = () => {
    const c = g.vehicles.add('coupe_jp', {
      ...spot(DUELS[Math.min(2, first)]!.at, 1), color: '#1b1d22', kmh: 110, tune: { power: g.tune.power, grip: g.tune.grip, brakes: 1.2, steer: 0.85 },
      cabin: { color: '#070708', shine: 0.7, mirror: 'wide' }, sleeves: '#1d2430', name: 'YOU',
    }); c.fragile = 0.5;
    c.onReset = () => { const p = route.nearest(c.position); return turned(c) ? spot(p.distance, clamp(Math.round((p.side - road.lane(0)) / route.laneWidth), 0, 2)) : null; };      // whoever stands the wrong way round is turned round as well
    return c;
  };
  let car = made(); g.vehicles.help = 'easy'; g.cam.exposure = -0.3;       // another one after a crash, where the night goes on
  const away = (i: number) => { const r = road.ramps[i % road.ramps.length]!.route, p = r.at(r.length - 40, 0); return { at: p.point, facing: p.heading }; };   // whoever has no part in it stands down in a street
  const theirs = [
    () => g.vehicles.add('fastback_jp', { ...away(0), color: '#c9ccc6', name: DUELS[0].name, tune: { power: DUELS[0].power * g.tune.rivals! } }),
    () => g.vehicles.add('sedan_eu', { ...away(1), color: '#8d949b', name: DUELS[1].name, tune: { power: DUELS[1].power * g.tune.rivals!, grip: 1.05 } }),
    () => g.vehicles.add('gt_jp', { ...away(2), color: '#08080a', name: DUELS[2].name, tune: { power: DUELS[2].power * g.tune.rivals!, grip: 1.05 } }),
  ], his = (i: number) => { const r = theirs[i]!(); r.fragile = 0.15; return r; }, rivals = [his(0), his(1), his(2)];
  const who = WHO.map((id, i) => { const r = rivals[i]!, p = g.people.add(id, { at: [r.position.x, r.position.z], name: r.name }); p.ride(r); return p; });
  yield;
  const police = () => g.vehicles.add('police_jp', { ...away(3), tune: { power: 1.9, grip: 1.05 } }), lorries: Car[] = []; let patrol = police();

  const s = {
    road, route, get car() { return car; }, rivals, get patrol() { return patrol; }, lorries, duel: Math.min(2, first), clock: Number(g.from?.clock ?? START[Math.min(2, first)]), lost: Number(g.from?.lost ?? 0),
    phase: 'cut' as 'cut' | 'find' | 'duel' | 'over', result: null as null | { won: boolean; title: string; line: string; /** He cannot drive on from there. */ out?: boolean },
    /** A crash, or the police, costs no more than a lost duel: for challenges of more than one try. */
    goesOn: false,
    nerve: 1, began: 0, top: 0, close: 0, lastHit: -9, slow: 0, asked: -9, spoke: -9, placed: 0, gears: 'auto', revs: false, led: false, leads: 0, passes: 0, told: new Set<string>(),
    /** Close enough to ask for a duel. `far`: he has been told whom he has to look for. */
    near: false, far: false, aims: false, hand: '', taught: new Set<string>(), taughtAt: -9,
    flow: null as ReturnType<typeof g.vehicles.traffic> | null,
    /** How far in front of him everybody else was a moment ago, and when he last slipped past them. */
    ahead: new Map<Car, number>(), passed: new Map<Car, number>(),
    get rival() { return rivals[s.duel]!; },
    /** Metres in front of the rival; below 0 the rival leads. */
    gap: () => between(car, s.rival),
    /** The gap that decides: 200 m at first, 30 m after two minutes. */
    limit: () => (s.phase === 'duel' ? Math.max(30, g.tune.gap! - Math.max(0, g.time - s.began - 15) * g.tune.shrink!) : g.tune.gap!),
    /** Falling back is judged more kindly: who hangs on 50 m behind is still in it, but not for ever. */
    behind: () => Math.max(s.limit(), s.they.behind - Math.max(0, g.time - s.began - 125)),
    get they() { return THEY[g.choices.rivals as keyof typeof THEY]; },
    along, between, spot, turned, wrong: 0, warned: false,
    once(id: string, text: string) { if (!g.demo && s.script && !s.told.has(id)) { s.told.add(id); g.ui.tell(text, { seconds: 5 }); } },
    /** With which buttons one drives: for whoever has never yet driven a duel with this kind of device, and again when he picks up another. A phone drives by itself. */
    teach() {
      const hand = (s.hand = g.input.device); if (g.demo || !s.script || hand === 'touch' || s.taught.has(hand) || g.saved.get(`driven ${hand}`, false)) return;
      s.taught.add(hand); s.taughtAt = g.time; g.ui.tell('{throttle} to go, {brake} to brake, {steer} to steer', { seconds: 5 });
    },
    /** A thousand for each rival, ten for each minute left before sunrise, fifty for each close pass, and the top speed. */
    score: () => s.beaten * 1000 + Math.round(s.top) + s.close * 50 + (s.beaten === 3 ? Math.max(0, DAWN - s.clock) * 10 : 0), beaten: Math.min(3, first),
    /** For challenges. `shows`: what stands where the gap stands otherwise. `script`: people talk and things happen by themselves. `hit`: the hardest blow so far, m/s; 99 for touching another car. `lets`: whether the rival takes it easy first; null leaves him to whoever has set him up. `alone`: no rival at all. */
    tall: upright(g), script: true, shows: null as null | { what: 'go' | 'gap' | 'seconds' | 'passes'; now(): number; of: number }, hit: 0, best: 0, cars: [] as Car[], lets: false as boolean | null, alone: g.args.alone === 'yes', place, wall, block, hunt, others,
  };
  yield;
  const line = guide(g, route, () => car);

  g.player.drive(car);
  /** Upright the camera sits on the bonnet: road from edge to edge. */
  const stand = (tall: boolean) => { s.tall = tall; g.cam.views(car, tall ? ['bonnet', 'driver', 'shoulder'] : ['driver', 'shoulder', 'bonnet']); };
  stand(s.tall); g.cam.stamp('camcorder');
  g.sound.ambience('highway', { gain: 0.3 });
  g.sky.glow = 0.15; g.sky.moonlight = 5;
  g.vehicles.traffic(road.opposite, { perKm: 6, kmh: 95, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });

  // ---- what stands in the picture. The mirror is at the left: numbers keep out of it
  const rolls = () => s.phase === 'find' || s.phase === 'duel';
  g.ui.gauge('nerve', () => (rolls() ? `${Math.round(s.nerve * 100)}%` : null), { label: 'NERVE', side: 'right', warn: () => s.nerve < 0.35, flash: 3 });
  g.ui.gauge('speed', () => (rolls() && !tight(g) ? `${Math.round(car.kmh)}` : null), { label: 'KM/H', side: 'right' });
  g.ui.gauge('gear', () => (rolls() && s.gears === 'hand' ? Math.max(0, car.gear) : null), { label: 'GEAR', side: 'right', warn: () => s.revs });
  g.ui.draw((c, _time, p) => {
    if (!rolls()) return;
    const plain = s.script && !s.shows; if (s.phase === 'duel' && plain) return gapBar(g, c, p, { gap: s.gap(), limit: s.limit(), behind: s.behind(), kmh: car.kmh, draft: car.draft });
    const { row, speed } = head(g, c, p, car.kmh); if (plain) { const gap = s.gap(); row(`${Math.abs(Math.round(gap))} m`, -18, undefined, 28); if (gap < 0) row('TO THE RIVAL', 6); else row('RIVAL IS BEHIND', 6); return speed(); }
    if (!s.shows) return; const { what, now, of } = s.shows, n = now();        // a challenge counts something else
    if (what === 'go') { row(`${Math.max(0, Math.round(n))} m`, -16, YELLOW, 30); row('TO GO', 8); }
    else if (what === 'gap') { row(`${Math.abs(Math.round(n))} m`, -16, YELLOW, 30); if (n < 0) row('TO THE RIVAL', 8); else row('AHEAD', 8); }
    else if (what === 'seconds') { row(`${n.toFixed(1)} s`, -16, YELLOW, 30); row(`OF ${of} SECONDS`, 8); }
    else { row(`${n}`, -16, YELLOW, 30); row(`OF ${of} CLOSE PASSES`, 8); }
    speed();
  }, { every: 0.1, whole: true });

  // ---- voices over the radio
  const ogawa = (text: string, loud = false) => { if (!g.demo) { s.spoke = g.time; return g.sound.speak(text, { voice: 'man_japanese', radio: true, name: 'Ogawa', loud }); } };
  const midori = (text: string) => { if (!g.demo) { s.spoke = g.time; return g.sound.speak(text, { voice: 'woman_japanese', radio: true, name: 'Midori' }); } };
  const dentist = (text: string) => { if (!g.demo) { s.spoke = g.time; return g.sound.speak(text, { voice: 'man_british', radio: true, name: 'The Dentist' }); } };
  const black = (text: string) => { if (!g.demo) { s.spoke = g.time; return g.sound.speak(text, { voice: 'man_deep', radio: true, name: 'Black GT' }); } };
  /** A remark that only fits right now: once in a night, and not into anybody's sentence. */
  const remark = (id: string, say: () => void) => { if (g.demo || !s.script || s.told.has(id) || g.time - s.spoke < 6) return; s.told.add(id); say(); };

  // ---- the second picture in the corner
  const second = g.cam.inset({ corner: s.tall ? 'tr' : 'br', size: 0.3 }); second.on = false;
  let hide: { stop(): void } | null = null, busy = 0;
  const show = (kind: Shot, seconds = 5) => {
    if (s.tall && (kind !== 'who' || g.demo)) return;       // upright the title needs the corner itself
    const d = along(car); if (kind === 'road' && road.tunnels.some((t) => d > t.from - 400 && d < t.to)) kind = 'behind';      // beside the road in a tunnel there is only wall; looking back, the lamps run away
    busy = g.time + seconds; second.mirrored = false;
    second.cut(() => {
      second.zoom(1, { snap: true });
      if (kind === 'road') second.trackside(route, car, { every: 170 });
      else if (kind === 'wheel') second.mount(car, 'wheel_fr');
      else if (kind === 'who') second.mount(s.rival, 'face');
      else if (kind === 'behind') second.mount(car, 'behind');
      else second.mount(s.rival, s.gap() > 0 ? 'bonnet' : 'behind');      // where the other one is: him she sees in front of her, or behind her
    });
    second.on = true; hide?.stop(); hide = g.after(seconds, () => { second.on = false; });
  };
  /** On the bonnet there is no mirror: whoever is close behind is in the second picture instead, left and right as in one. */
  const glass = (on: boolean) => { if (g.time < busy || on === (second.on && second.mirrored)) return; if (on) { hide?.stop(); second.cut(() => { second.mount(car, 'behind'); second.zoom(1.5, { snap: true }); }); } second.on = second.mirrored = on; };

  // ---- what gets in their way. Whatever is still under way when a duel is decided ends with it
  const under: { stop(): void }[] = [], go = (what: () => Generator<any, any, any>) => void under.push(g.run(what));
  /** From there on, the first 60 metres without a car in them. */
  function empty(at: number): number {
    const taken = [...(s.flow?.cars ?? []), s.rival, ...lorries, patrol].map(along);
    for (let i = 0; i < 12 && taken.some((d) => Math.abs(d - (at % L)) < 30); i++) at += 35;
    return at;
  }
  /** The lorry that is of no use to anybody just now. */
  const lorry = (n: number): Car => {
    if (lorries.length < n) { const p = spot(DUELS[s.duel]!.at + 9000, lorries.length % 3); lorries.push(g.vehicles.add('truck_jp', { ...p, kmh: 80, tune: { power: 2.4 } })); return lorries.at(-1)!; }
    return lorries.reduce((a, b) => (Math.abs(between(b, car)) > Math.abs(between(a, car)) ? b : a));
  };
  /** Lorries beside each other in these lanes, `at` metres along the road. */
  function wall(at: number, lanes: readonly number[], kmh = 80): Car[] {
    return lanes.map((lane, i) => { const t = lorry(4), p = spot(at + i * 4, lane); t.place(p.at, p.facing, kmh / 3.6); t.driver = g.vehicles.follow(route, { kmh, lane, overtake: false }); return t; });
  }
  /** Two of them, one lane left. It is called out when one can see them, and that is early enough. */
  function* twoLorries(free: 0 | 2, voice: boolean) {
    if (patrol.siren) return;
    const [t] = wall(empty(along(car) + 800), free ? [0, 1] : [1, 2]); g.log('two lorries', free ? 'right' : 'left', 'is free');
    if (!voice) return;
    yield () => between(t!, car) < 330 || s.phase !== 'duel'; if (s.phase !== 'duel') return;
    if (free) ogawa('Two lorries, side by side! Keep right!', true); else ogawa('Two lorries, side by side! Keep left!', true);
  }
  /** Three abreast, nothing goes. The one on the right is about to get past the others: whoever brakes in time and keeps right is through first. */
  function* block(at: number, voice = true) {
    const [, middle, fast] = wall(at, [0, 1, 2], 80), near = () => Math.max(between(car, fast!), between(s.rival, fast!)); g.log('three lorries');
    if (voice) { yield () => near() > -330; ogawa('Three lorries! All lanes! Brake, brake!', true); yield () => near() > -190; }
    else { const p = spot(at + 14, 2); fast!.place(p.at, p.facing, 92 / 3.6); }      // a challenge comes upon them when he is about to pull over
    fast!.driver = g.vehicles.follow(route, { kmh: 106, lane: 2, overtake: false });
    yield () => between(fast!, middle!) > 24; g.log('the right lane opens'); yield* pull(g, fast!, road.lane(2), road.lane(1), 2.8); fast!.driver = g.vehicles.follow(route, { kmh: 104, lane: 1, overtake: false });
  }
  /** The patrol car right behind him, siren on. `help`: how much stronger than built it may be. */
  function hunt(back: number, help = 0.2, distance = 18) { const p = spot(along(car) - back, 1); patrol.parked = false; patrol.place(p.at, p.facing, car.speed); patrol.siren = true; patrol.driver = g.vehicles.chase(car, { distance, help, route }); }
  function* patrols() {
    const p = spot(empty(along(car) + 900), 0);
    patrol.parked = false; patrol.place(p.at, p.facing, 25); patrol.driver = g.vehicles.follow(route, { kmh: 85, lane: 0, overtake: false });
    yield () => between(car, patrol) > -420;                // sees two pairs of lights coming in the mirror, and puts his foot down
    ogawa('Patrol car ahead! Do not slow down now!', true);
    patrol.driver = g.vehicles.follow(route, { kmh: 225, skill: 0.93 });
    yield () => between(car, patrol) > 12;
    patrol.siren = true; g.log('patrol car'); g.ui.tell(''); g.ui.caption('PATROL CAR', 'STAY ABOVE 100 km/h', { style: 'race', seconds: 3 });      // not a banner: that would lie over the mirror, and he is in it. And whatever else is being said makes room for it, or it would have to go up onto the road
    yield () => between(car, patrol) > 40;
    patrol.driver = g.vehicles.chase(car, { distance: 18, help: 0.2, route });
    const until = g.time + 50;
    yield () => s.phase !== 'duel' || between(car, patrol) > 260 || g.time > until;
    if (s.phase !== 'duel') return;
    patrol.siren = false; patrol.driver = g.vehicles.follow(route, { kmh: 80, lane: 0, overtake: false }); g.log('patrol car gave up');
    ogawa('The patrol car gave up. Go, go!');
  }
  /** The black car without its lights: between two lamps there is nothing there. */
  function* dark(seconds: number) {
    const r = s.rival; r.lights = 'off'; g.log('lights out'); ogawa('He has switched his lights off!', true);
    const until = g.time + seconds; yield () => g.time > until || s.phase !== 'duel'; r.lights = 'high'; yield 0.35; r.lights = 'low';
  }
  function* stretch(n: number) {                            // something new every quarter of a minute
    const shots: Shot[] = n === 0 ? ['road', 'rival', 'wheel', 'road'] : n === 1 ? ['road', 'wheel', 'who', 'road'] : ['road', 'wheel', 'behind', 'road'];
    yield 13; show(shots[0]!, 6);
    // While somebody speaks, his words stand below the windscreen, and the tip would lie on the road: it waits for him, but not for ever
    if (n < 2) go(function* () { const until = g.time + 8; yield () => g.time - s.spoke > 5 || g.time > until || s.phase !== 'duel'; if (s.phase === 'duel') s.once('aside', 'Slow car ahead? {headlights} asks it to move over.'); });
    yield 5; if (n === 2) go(() => dark(9));
    yield 4;
    if (n === 0) go(function* () { const until = g.time + 15; yield () => (s.gap() < -14 && s.gap() > -60) || s.gap() > 8 || g.time > until; if (s.phase !== 'duel' || g.time > until) return; if (s.gap() < 0) ogawa('Stay behind her for a moment. There is no wind there.'); else ogawa('Good! You are in front. Now make it a big gap.'); });
    if (n === 1) go(() => twoLorries(2, true));
    if (n === 2) go(patrols);
    yield 12; show(shots[1]!, 5);
    yield 11;
    if (n === 0) { if (s.gap() < 0) midori('That lorry was close. Are you scared?'); else midori('I can still see your lights, you know.'); go(() => twoLorries(0, true)); }
    if (n === 1) dentist('My insurance does not cover this, you know.');
    if (n === 2) { if (s.gap() < 0) black('You are still there. Good.'); else black('Enjoy the view from the front.'); }
    yield 7; show(shots[2]!, 5);
    yield 10; s.once('limit', 'The gap that decides is getting smaller.'); if (n === 1) go(() => block(empty(along(car) + 850)));
    yield 12; show(shots[3]!, 6);
    for (;;) { yield 22; show(g.rng.pick(['road', 'rival', 'wheel', 'behind'] as const), 5); yield 9; go(() => twoLorries(g.rng.pick([0, 2] as const), false)); }
  }

  // ---- for challenges
  /** So far in front of the rival (below 0 behind), so fast both, `on` metres down the road; `duel`: it is on already. */
  function place(o: { gap: number; kmh: number; his: number; on: number; duel?: boolean; lane?: number; lanes?: number }) {
    const d = DUELS[s.duel]!, at = d.at + o.on, me = spot(at, o.lane ?? 1), him = spot(at - o.gap, o.lanes ?? 1);
    g.cam.cut(() => { car.place(me.at, me.facing, o.kmh / 3.6); s.placed = g.time; s.rival.place(him.at, him.facing, o.his / 3.6); });
    if (o.duel) { s.phase = 'duel'; s.began = g.time - 5; s.rival.driver = g.vehicles.follow(route, { kmh: 310, skill: d.skill, duel: car, ahead: d.push, help: 0 }); }
  }
  /** Others on the road, each [metres ahead of him, lane, km/h]. They keep to their lanes, siren or not. */
  function others(list: readonly (readonly [ahead: number, lane: number, kmh: number])[]) {
    const ids = ['taxi_jp', 'sedan_jp', 'compact_eu', 'sedan_jp', 'taxi_jp'] as const;
    list.forEach(([ahead, lane, kmh], i) => { const p = spot(along(car) + ahead, lane), c = (s.cars[i] ??= g.vehicles.add(ids[i % ids.length]!, { ...p })); c.place(p.at, p.facing, kmh / 3.6); c.driver = g.vehicles.follow(route, { kmh, lane, overtake: false }); (c as unknown as { orders: object }).orders = { hold: true }; });
  }

  // ---- the night
  const setUp = () => {
    const d = DUELS[s.duel]!, anew = !!s.result?.out;
    s.flow?.stop(); s.passed.clear(); s.ahead.clear(); s.nerve = 1; s.slow = 0; s.result = null; s.led = s.near = s.far = s.aims = false; second.on = false;
    g.cam.cut(() => {
      if (anew) {                                           // the same paint, and not a scratch. What he has driven into is done as well, and nobody puts a wreck on the road again
        car.remove(); car = made(); g.player.drive(car); s.gears = 'auto'; stand(s.tall); const i = s.duel, r = rivals[i]!;
        if (r.wrecked || r.damage > 0.4) { r.remove(); rivals[i] = his(i); who[i]!.ride(rivals[i]!); } if (patrol.wrecked) { patrol.remove(); patrol = police(); }
        for (let k = lorries.length; k-- > 0;) if (lorries[k]!.wrecked) lorries.splice(k, 1)[0]!.remove();
      }
      const from = d.at + (s.alone ? 3100 : g.demo && s.duel === 0 ? 500 : 0), me = spot(from, 1), him = spot(from + (g.demo ? 58 : g.challenge ? 72 : 135), 1);      // a challenge begins in the middle of it
      car.driver = null; car.fragile = 0.5; car.place(me.at, me.facing, (s.alone ? 190 : 150) / 3.6); s.placed = g.time; car.controls.gear = undefined;
      car.lights = 'low'; rivals.forEach((r, i) => {
        r.indicator = 'off'; r.lights = 'low';
        if (i === s.duel) { r.parked = false; r.place(him.at, him.facing, 138 / 3.6); r.driver = g.vehicles.follow(route, { kmh: 138, lane: 1, skill: 0.85, overtake: false }); }
        else { r.driver = null; const p = away(i); r.place(p.at, p.facing, 0); r.parked = true; }
      });
      patrol.driver = null; patrol.siren = false; const p = away(3); patrol.place(p.at, p.facing, 0); patrol.parked = true;
      lorries.forEach((t, i) => { const q = spot(d.at + 9000 + i * 60, i % 3); t.place(q.at, q.facing, 22); });
      g.sky.time = clock(s.clock); g.sky.change(d.weather, 0); g.sky.haze = 0; g.cam.exposure = s.clock > 270 ? 0.5 : -0.3;      // against the morning sky the road would be black
      g.cam.mount(car, s.tall ? 'bonnet' : 'driver');
    });
    s.flow = g.vehicles.traffic(route, { perKm: d.perKm * Math.max(0.05, g.tune.traffic! * Number(g.args.traffic ?? 1)), kmh: 88, clear: s.alone ? 100 : 450, overtake: s.alone ? 0.15 : 0.35, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });
    s.phase = 'find'; g.log('stretch', s.duel + 1, clock(s.clock));
  };

  /** All four of them on the bridge in the first light, on their way home, and for once at sixty, as the sign says. */
  function* bridge() {
    s.phase = 'cut'; s.flow?.stop(); second.on = false; car.limit = 999; patrol.siren = false;
    const at = along({ position: road.spots.bridge }), by = (d: number, side: number, up: number) => { const p = route.at(at + d, side).point; return [p.x, p.y + up, p.z] as [number, number, number]; };
    const row = (from: number) => { for (const [c, lane, on] of [[car, 1, 0], [rivals[0]!, 0, -9], [rivals[1]!, 2, -16], [rivals[2]!, 1, 21]] as const) { const p = spot(at + from + on, lane); c.parked = false; c.lights = 'low'; c.place(p.at, p.facing, 60 / 3.6); c.driver = g.vehicles.follow(route, { kmh: 60, lane, overtake: false }); } };
    g.cam.cut(() => { row(-140); g.sky.change('broken', 0); g.sky.time = clock(Math.max(s.clock + 6, 293)); g.sky.haze = 0.0004; g.cam.exposure = 0.2; g.cam.tripod(by(40, -6.3, 2.3), car); g.cam.zoom(7, { snap: true }); });      // through a long lens the morning mist over the bay hides where the clouds end
    g.log('home'); g.sound.music('music_night_drive', { gain: 0.35 });
    yield 1.4; for (const c of rivals) c.indicator = 'both';      // thank you, in lamps
    const asked = midori('Same time next week?'); yield 2.8; if (asked) yield asked;
    g.cam.cut(() => { row(-100); g.cam.tripod(by(-60, -6.3, 1.5), by(140, -1, 6)); g.cam.zoom(1.3, { snap: true }); });
    yield 0.8; const told = dentist('I have a patient at nine.'); yield 2.2; if (told) yield told; for (const c of rivals) c.indicator = 'off';
    yield 0.4; ogawa('All three, on one tape. Go home, all of you.'); yield 5.4;
  }

  /** The duel itself, from the flash to whatever decides it. `tries`: so often he has lost against this one. */
  function* fight(n: number, again: boolean, tries: number) {
    const d = DUELS[n]!, rival = rivals[n]!; rival.lights = 'high'; rival.indicator = 'both'; g.after(1.6, () => { rival.indicator = 'off'; rival.lights = 'low'; });
    if (s.script) { g.ui.caption('DUEL', `${d.name} ACCEPTS`, { style: 'race', seconds: 2.4 }); g.after(again ? 2.6 : 6, () => { if (s.phase !== 'duel') return; if (s.gap() > 0) g.ui.goal('Open the gap'); else g.ui.goal('Get past and open the gap'); }); }
    g.sound.music('music_race_video', { gain: 0.3 });
    // Nobody drives flat out all the time: now they get away, now they let you come. Whoever has lost against her finds her a little kinder, and need not know.
    const kind = Math.min(2, tries), goes = (easy: boolean) => { const t = s.they; rival.driver = g.vehicles.follow(route, { kmh: easy ? 290 : 310, skill: d.skill + t.skill - 0.015 * kind - (easy ? 0.04 : 0), duel: car, ahead: easy ? d.rest + t.rest - 8 * kind : d.push * t.push * (1 - 0.3 * kind), help: 0 }); };
    if (s.lets !== null) goes(false);
    if (s.script) show(n === 2 ? 'rival' : 'who', 5);        // the Black GT is seen from behind only: nobody has him on tape
    yield 2.5;
    if (!again && s.script && s.phase === 'duel') {
      if (n === 0) midori('You again? Fine. Try to keep up.');
      if (n === 1 && s.gap() < 0) dentist('Lovely evening for it. After me, then.');       // to whoever is past him by then he says something else, see manners()
      if (n === 2) black('You flashed me. So drive.');
    }
    const pace = s.lets === null ? null : g.run(function* () { for (;;) { if (!s.lets) { goes(false); yield g.rng.range(13, 19) * (1 - 0.2 * kind); } s.lets = false; goes(true); yield g.rng.range(9, 13) * (1 + 0.35 * kind) * s.they.easy; } });
    const events = s.script ? g.run(() => stretch(n)) : null;
    yield () => s.result !== null || s.phase === 'over';
    events?.stop(); pace?.stop(); if (!g.demo && s.hand && g.time - s.began > 15) g.saved.set(`driven ${s.hand}`, true);      // with this device he knows how to drive now
  }

  if (!home) setUp();                                       // at once: a round with others stands by with everything in its place
  g.run(function* () {
    let again = s.lost > 0 && !!g.from, fresh = true, tries = 0, before: ReturnType<typeof ogawa>;
    if (home) { for (;;) yield* bridge(); }                 // a scene of the title
    for (;;) {
      if (!fresh) setUp(); fresh = false;
      const n = s.duel, d = DUELS[n]!, rival = s.rival;
      if (n > 0 && !g.demo) g.checkpoint(`duel ${n + 1}`, { duel: n, clock: s.clock, lost: s.lost });
      if (s.alone) { s.phase = 'duel'; s.began = g.time; const p = away(n); rival.driver = null; rival.place(p.at, p.facing, 0); rival.parked = true; g.sound.music('music_race_video', { gain: 0.3 }); return; }
      if (s.script) {
        // One thing after the other: who it is, what Ogawa says, what there is to do.
        g.ui.caption(`DUEL ${n + 1}  ${d.name}`, d.what, { style: 'race', seconds: 2.2 });
        s.teach();
        const soon = g.time + 2.3; yield () => g.time > soon || s.phase !== 'find';
        if (s.phase !== 'find') before = undefined;         // he was quicker, and needs no telling
        else if (again) before = ogawa('Okay. One more time. Watch the lorries.');
        else if (n === 0) before = ogawa('Camera is running. The white fastback ahead, that is Midori. Flash your lights.');
        else if (n === 1) before = ogawa('Silver saloon ahead. He really is a dentist. The road is wet, be careful.');
        else before = ogawa('That is him. The black one. Nobody has him on tape.');
        const said = before; g.run(function* () { if (said) yield said; if (s.phase === 'find' && s.duel === n) s.far = true; });      // rules() says then what there is to do
      }

      yield () => s.phase === 'duel' || s.result !== null;  // rules() decides that: close enough, and flashed
      before?.stop(); before = undefined;                   // nobody is told to do what he has done
      if (s.script) {                                       // and what still waited to be said belongs to the way there; only who has not touched the pedal yet is told once more which one it is
        const lost = g.time - s.taughtAt < 2.8 && car.controls.throttle < 0.3; g.ui.goal(null); g.ui.tell(''); if (lost) { s.taught.clear(); g.after(2.6, () => { if (s.phase === 'duel') s.teach(); }); }
      }
      if (s.phase === 'duel') yield* fight(n, again, tries);
      for (const u of under.splice(0)) u.stop(); second.on = false; rival.lights = 'low'; g.sound.music(null, { fade: 3 } as any); if (s.script) { g.ui.goal(null); g.ui.tell(''); }
      if (!s.result) return;                                // a crash, or the police: rules() ends the tape
      const { won, title, line: how, out } = s.result;
      s.clock += won ? (START[n + 1] ?? DAWN) - START[n]! : g.tune.lost!; if (won) s.beaten++; else s.lost++;
      if (won) g.input.rumble({ strong: 0.5, weak: 0.5, seconds: 0.4 });
      g.ui.caption(title, how, { style: 'race', seconds: 3.6 });
      if (out) yield 3.7;                                   // one looks at that for a moment, and then goes round again in another car
      else {
        car.driver = g.vehicles.follow(route, { kmh: 210, skill: 0.9 });
        yield 1.3;
        g.cam.cut(() => g.cam.trackside(route, won ? car : rival, { every: 170 }));       // the other camera, full picture
        yield 2.2;
        if (won) { g.cam.cut(() => g.cam.mount(rival, 'face')); yield 0.4; }     // and who that was
        if (won && n === 0) midori('Okay, okay. That was good. Now find the others.');
        if (won && n === 1) dentist('Well. I am late for bed, I suppose.');
        if (won && n === 2) black('Keep the tape.');
        if (!won) ogawa('Too far. We lost that one. Go round again.');
        yield 4;
      }
      const top = `Top speed ${Math.round(s.top)} km/h`, near = `Close passes: ${s.close}`;
      if (won && n === 2) { s.clock -= DAWN - START[2]; const score = s.score(), left = DAWN - s.clock; g.cam.glitch(1, 0.6); yield 0.3; if (s.script && !g.demo) yield* bridge(); s.phase = 'over'; return g.end({ won: true, title: 'ON TAPE', lines: [`3 of 3 rivals, ${left} minutes before sunrise`, top, near], score }); }
      if (s.clock >= DAWN) { s.phase = 'over'; return g.end({ won: false, title: 'SUNRISE', lines: [`${s.beaten} of 3 rivals. It is light now.`, top, near], score: s.score() }); }
      g.cam.glitch(1, 0.6); yield 0.3;
      if (won) { s.duel++; tries = 0; } else tries++; again = !won;
    }
  });

  return Object.assign(s, { line, remark, ogawa, midori, dentist, away, stand, glass });
}

/** The rules, once a step. */
export function rules(g: Game, s: Night, dt: number): void {
  const { car, rival } = s, busy = s.phase === 'find' || s.phase === 'duel';
  assists(g, s); s.line.step(dt, busy); { const tall = upright(g); if (tall !== s.tall && busy) s.stand(tall); } if (s.phase !== 'over') g.standing(s.score() + (s.phase === 'duel' ? Math.round(900 * clamp(s.gap() / s.limit(), 0, 1)) : 0), 'points');
  if (!busy) return;
  const gap = s.gap(), stop = (line: string) => { s.phase = 'cut'; s.result = { won: false, title: 'LOST', line, out: true }; car.limit = 999; g.log('LOST duel', s.duel + 1, line, 'and goes round again'); }; if (g.input.device !== s.hand) s.teach();
  if (s.phase === 'find') {
    // She sees two lamps coming and lets nobody drive into her: the closer he is, the more she keeps his pace.
    const d = rival.driver as { kmh?: number } | null; if (d?.kmh) d.kmh = gap < -250 ? 100 : clamp(gap < 0 ? car.kmh - (-gap - 14) * 0.85 : car.kmh + (gap - 16) * 0.8, 138, 245);
    // What there is to do right now stands in the picture until it is done: farther away to close up, and from here on to flash. Whoever has read that need not come any closer.
    const was = s.near; s.near = gap > -FLASH.behind - (s.near ? 20 : 0) && gap < FLASH.ahead + (s.near ? 15 : 0);
    if (s.script && !g.demo) {
      if (s.near && !was) g.ui.tell('');                    // that he is too far away is not true any more
      const far = !s.near && s.far && gap < 0; if (far !== s.aims) { s.aims = far; if (far) g.ui.goal('Close up behind the rival'); else g.ui.goal(null); }
      if (s.near && g.time - s.asked > 0.4) { s.asked = g.time; g.ui.tell('Flash your lights: {headlights}', { seconds: 1.4 }); }
    }
    if (s.near) { if (g.input.consume('headlights')) { s.phase = 'duel'; s.began = g.time; g.log('duel', s.duel + 1); } }
    else if (gap < 0) { if (g.input.consume('headlights') && s.script && !g.demo) g.ui.tell('Too far away. At 90 metres flash again: {headlights}', { seconds: 3 }); }
    else if (gap > 60 && s.script) s.once('slow', 'You are past. Slow down, let the rival close up.');
  }
  s.top = Math.max(s.top, car.kmh);
  // The handbrake or a blow has turned him round: in a tunnel both ways look alike.
  if (s.turned(car)) { s.wrong += dt; if (s.wrong > 1.5 && s.script && !g.demo) { s.wrong = -5; s.warned = true; g.ui.tell('Wrong way. To turn round, hold {reset}', { seconds: 4 }); } }
  else { s.wrong = 0; if (s.warned) { s.warned = false; g.ui.tell(''); } }                 // he has seen to it: what is still waiting to be said is no longer true

  // nerve: hits take it, close passes give it
  const hit = car.contact.speed; if (hit > 1.5) s.hit = Math.max(s.hit, car.contact.car ? 99 : hit);
  if (hit > 1.5 && g.time - s.lastHit > 0.6) {
    s.lastHit = g.time; s.nerve = Math.max(s.phase === 'find' ? 0.2 : 0, s.nerve - g.tune.nerve! * Math.min(0.5, 0.04 + hit * (car.contact.car ? 0.022 : 0.013))); g.cam.glitch(Math.min(1, hit / 14), 0.3); g.log('hit', car.contact.surface, car.contact.car?.id ?? '', hit.toFixed(1), 'm/s at', Math.round(car.kmh));
    if (hit > 5) s.remark('rented', () => s.ogawa('Careful! That camera is rented!'));
  }
  // To lean on the wall all the way round and only stand on the gas is no way to drive: that wears the nerve down as well.
  if ((car as unknown as { knock: { scrape: number } }).knock.scrape > 10) s.nerve = Math.max(s.phase === 'find' ? 0.2 : 0, s.nerve - g.tune.nerve! * 0.13 * dt);
  if ((hit > 27 || car.wrecked) && !g.cheat.safe) {         // the tape ends here
    car.parked = true; g.log('crash', hit.toFixed(1)); g.cam.shake(3); g.cam.glitch(1, 2.5); g.sound.music(null); if (s.goesOn) return stop('THE CAR IS DONE'); s.phase = 'over';
    const slow = !!car.contact.car && !s.rivals.includes(car.contact.car as Car);         // for whoever has not passed anybody closely yet there is something better to read than a nought
    g.run(function* () { yield 4; g.end({ won: false, title: 'THE NIGHT ENDS HERE', lines: [`${s.beaten} of 3 rivals`, `Top speed ${Math.round(s.top)} km/h`, slow && !s.close ? 'Slow car ahead? {headlights} asks it to move over.' : `Close passes: ${s.close}`], score: s.score() }); });
    return;
  }
  passing(g, s);
  s.nerve = Math.min(1, s.nerve + dt * 0.006);
  if (s.nerve < 0.35) { s.once('nerve', 'Your nerve is going, your foot lifts. Drive clean.'); g.player.fear = 0.8; }
  car.limit = s.nerve < 0.35 ? (190 + Math.max(0, s.nerve) * 200) / 3.6 : 999;

  // the patrol car
  if (s.patrol.siren && s.phase === 'duel') {
    const p = s.between(car, s.patrol); s.slow = car.kmh < 100 && p > -30 && p < 45 ? s.slow + dt : Math.max(0, s.slow - dt);
    if (s.slow > 1.2) g.ui.banner('TOO SLOW', { color: 'red', seconds: 1 });
    if (s.slow > 6 && !g.cheat.safe) { g.log('pulled over'); if (s.goesOn) { car.parked = true; return stop('PULLED OVER'); } s.phase = 'over'; return g.end({ won: false, title: 'PULLED OVER', lines: [`${s.beaten} of 3 rivals`, 'The patrol car keeps the tape.'], score: s.score() }); }
  }
  if (s.tall && !g.demo) { const p = s.patrol.siren ? s.between(car, s.patrol) : -1; s.glass((gap > 2 && gap < 110) || (p > 0 && p < 70)); }
  if (s.phase === 'duel' && g.input.consume('headlights')) aside(g, s);
  if (s.phase !== 'duel' || s.alone) return;
  if (g.time - s.began < 4.5 && s.script) {                             // they saw the flash coming and are on the throttle first
    const h = (rival.heading * Math.PI) / 180, n = 5200;
    rival.push(Math.sin(h) * n, 0, -Math.cos(h) * n);
  }
  manners(g, s, gap);
  const limit = s.limit();
  const over = (won: boolean, title: string, line: string) => {
    s.phase = 'cut'; s.result = { won, title, line }; car.limit = 999; car.fragile = 0;      // it is decided: what he drives into now, with nobody's hands on the wheel, must not cost him the next one
    g.log(won ? 'WON duel' : 'LOST duel', s.duel + 1, title, `after ${Math.round(g.time - s.began)} s, limit ${Math.round(limit)}, nerve ${Math.round(s.nerve * 100)}, top ${Math.round(s.top)}`);
  };
  if (gap > limit) over(true, 'WIN', `${Math.round(gap)} m AHEAD`);
  else if (gap < -s.behind()) over(false, 'LOST', `${Math.round(-gap)} m BEHIND`);
  else if (s.nerve <= 0) over(false, 'LOST', 'NO NERVE LEFT');
  else if (rival.wrecked) over(true, 'WIN', `${rival.name} IS OUT`);
}

/** What helps the player as he has chosen in the settings, also in the middle of the night. */
function assists(g: Game, s: Night): void {
  const { car } = s, { line, gears, hands } = g.choices, help = hands === 'much' ? 'easy' : hands === 'some' ? 'normal' : 'off'; s.line.on = line === 'on'; if (g.vehicles.help !== help) g.vehicles.help = help;
  if (gears !== s.gears) { s.gears = gears!; g.player.drive(car, { gears: gears === 'hand' ? 'manual' : 'automatic' }); car.controls.gear = undefined; if (gears === 'hand') s.once('gears', '{shiftUp} for the next gear, {shiftDown} for the one before'); }
  if (s.gears !== 'hand') return;
  if (car.controls.gear === undefined && g.time - s.placed > 0.6 && !car.driver) car.controls.gear = Math.max(1, car.gear);     // after a cut the box finds the gear for that speed by itself
  const revs = car.rpm > (car as any).spec.red * 0.95; if (revs === s.revs) return; s.revs = revs;
  g.input.dualsense.trigger('R2', revs ? TriggerEffect.vibration({ from: 3, strength: 4, hertz: 45 }) : TriggerEffect.feedback({ from: 5, strength: 1 }));      // the pedal says when it is time
}

/** From one place across the road to another, whoever comes up behind: by himself an ordinary driver would wait until that one is past. */
function* pull(g: Game, t: Car, from: number, to: number, seconds: number) {
  const way = t as unknown as { orders: { side: number } | null }, began = g.time; t.indicator = to < from ? 'left' : 'right';
  for (;;) { const k = clamp((g.time - began) / seconds, 0, 1); way.orders = { side: from + (to - from) * k * k * (3 - 2 * k) }; if (k >= 1) break; yield 1 / 60; }
  way.orders = null; t.indicator = 'off';
}

/** Lights flashed at somebody slow in his lane: most of them look into the mirror and move over to the left, if there is room. */
export function aside(g: Game, s: Pick<Night, 'car' | 'route' | 'road' | 'lorries' | 'between'> & { flow: { cars: readonly unknown[] } | null }): void {
  const { car, route, road } = s, mine = route.nearest(car.position), all = [...(s.flow?.cars ?? []), ...s.lorries] as Car[], at = all.map((t) => ({ t, far: s.between(t, car), side: route.nearest(t.position).side }));
  const slow = at.filter((x) => x.far > 12 && x.far < 230 && Math.abs(x.side - mine.side) < 1.8).sort((a, b) => a.far - b.far)[0], left = slow && slow.side - route.laneWidth; if (!slow || left! < road.lane(0) - 1) return;
  if (at.some((x) => x !== slow && Math.abs(x.side - left!) < 1.8 && x.far > slow.far - 30 && x.far < slow.far + 14)) return;
  const d = slow.t.driver as unknown as { lane?: number | null } | null; if (!d || typeof d.lane !== 'number' || !g.rng.chance(0.8)) return;
  const to = Math.max(0, d.lane - 1); g.log('moves over', slow.t.id, Math.round(slow.far), 'm ahead'); g.run(function* () { yield g.rng.range(0.2, 0.7); yield* pull(g, slow.t, slow.side, road.lane(to), 1.9); d.lane = to; });
}

/** Whoever he goes past at speed: a breath of air, a bump from a lorry, and nerve for him who leaves no room. */
function passing(g: Game, s: Night): void {
  const { car } = s, h = (car.heading * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h);
  for (const t of [...(s.flow?.cars ?? []), ...s.lorries, ...s.cars] as Car[]) {
    const dx = t.position.x - car.position.x, dz = t.position.z - car.position.z, at = dx * fx + dz * fz, side = -dx * fz + dz * fx, was = s.ahead.get(t); s.ahead.set(t, at);
    if (was === undefined || was < 0 || was > 12 || at >= 0 || at < -12 || Math.abs(side) > 5 || car.speed - t.speed < 14) continue;
    const big = t.id === 'truck_jp', k = clamp((car.speed - t.speed) / 45, 0, 1) * (big ? 1 : 0.4) * clamp(1.6 - Math.abs(side) / 5, 0, 1);
    g.cam.shake(0.32 * k); g.input.rumble({ strong: 0.5 * k, weak: 0.7 * k, seconds: 0.1 + 0.08 * k }); car.push(-Math.sign(side) * -fz * 15000 * k, 0, -Math.sign(side) * fx * 15000 * k);
    if (car.kmh < 150 || Math.abs(side) > (big ? 3 : 2.75) || car.speed - t.speed < 18 || g.time - (s.passed.get(t) ?? -9) < 6) continue;
    s.passed.set(t, g.time);
    g.after(0.3, () => {
      if (g.time - s.lastHit < 0.8) return;
      s.close++; s.nerve = Math.min(1, s.nerve + g.tune.brave!); g.input.rumble({ weak: 0.6, seconds: 0.12 }); g.log('close pass', Math.abs(side).toFixed(1)); s.once('close', 'Close! That gives nerve back.');
      if (s.close > 2) s.remark('saw', () => s.ogawa('Did you see that? Again, again!'));
    });
  }
}

/** Each of them drives in his own way, and what is worth a word gets one. */
function manners(g: Game, s: Night, gap: number): void {
  const { car, rival } = s;
  // The Dentist signals when he changes lanes. At two hundred.
  if (s.duel === 1 && g.time - s.began > 3) { const { heading } = s.route.at(s.along(rival)), a = (heading * Math.PI) / 180, slide = rival.velocity.x * Math.cos(a) + rival.velocity.z * Math.sin(a); rival.indicator = slide > 1 ? 'right' : slide < -1 ? 'left' : Math.abs(slide) < 0.3 ? 'off' : rival.indicator; if (rival.indicator !== 'off' && gap < -8 && gap > -40) s.remark('signals', () => s.ogawa('Look at that. He signals!')); }
  if (gap > 6 && !s.led) { s.led = true; s.leads = g.time; s.passes++; if (s.duel === 0) rival.horn(0.2); }
  else if (gap < -6 && s.led) { s.led = false; if (s.duel === 0) { rival.horn(0.15); s.remark('hello', () => void s.midori('Hello again!')); } }
  if (s.duel === 1 && gap > 6 && g.time - s.began > 8 && g.time - Math.max(s.leads, s.began + 8) < 5) s.remark('insist', () => void s.dentist('After you. I insist.'));      // not in the first seconds: there he has just asked him to follow
  if (gap > 4 && gap < 22 && rival.speed > car.speed + 2) s.remark(s.duel ? 'he comes' : 'she comes', () => (s.duel ? s.ogawa('In the mirror! Here he comes!', true) : s.ogawa('In the mirror! Here she comes!', true)));
  if (gap > 3 && gap < 18 && rival.speed > car.speed - 1 && s.duel < 2) rival.lights = g.time % 2.2 < 0.16 || (g.time % 2.2 > 0.32 && g.time % 2.2 < 0.48) ? 'high' : 'low';      // wants to get past, and says so in the mirror
  if (gap > s.limit() * 0.72) s.remark(`more ${s.duel}`, () => s.ogawa('A little more! A little more!', true));
  if (car.kmh > 272) s.remark('fast', () => s.ogawa('Two hundred and seventy! I have it on tape!', true));
}

/** Plays the night with the same buttons a player has. */
export function drive(g: Game, s: Night, pad: Pad): void {
  const d = s.gap(), find = s.phase === 'find';
  pad.drive(s.route, find ? { kmh: d > -70 ? 150 : 210, skill: 0.9 } : { kmh: 300, skill: Number(g.args.skill ?? 0.92) });
  if (find && d > -58 && d < 30) pad.press('headlights');
  if (s.gears !== 'hand' || s.car.controls.gear === undefined) return;                       // the lever
  const revs = s.car.rpm / (s.car as any).spec.red; if (revs > 0.94) pad.press('shiftUp'); else if (revs < 0.5 && s.car.gear > 1) pad.press('shiftDown');
}
