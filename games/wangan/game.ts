import { game, write } from 'gecam';
import * as versus from './versus.ts';

/**
 * WANGAN 0:43. A lipstick camera beside the driver's head, one night on the bay route, sold on tape in car shops.
 * Three duels; the gap decides. The night itself is the number of tries: a lost duel costs twenty minutes, and at five it is light.
 */

const DUELS = [
  { name: 'MIDORI', what: '1988 FASTBACK - 330 PS', at: 300, weather: 'hazy', perKm: 5, power: 1.62, skill: 0.86, push: 40, rest: 4 },
  { name: 'THE DENTIST', what: '1985 SALOON - 390 PS', at: 5150, weather: 'rain', perKm: 5.5, power: 2.4, skill: 0.9, push: 45, rest: 6 },
  { name: 'THE BLACK GT', what: '1990 TWIN TURBO - 480 PS', at: 13000, weather: 'broken', perKm: 6, power: 1.8, skill: 0.94, push: 45, rest: 4 },
] as const;
const START = [43, 145, 247], LOST = 20, DAWN = 300;      // minutes after midnight
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
type Shot = 'road' | 'wheel' | 'face' | 'behind' | 'rival';

export default game({
  title: 'WANGAN 0:43',
  subtitle: 'Tokyo, 1993. Three duels before dawn.',
  camera: 'hi8', style: 'race', date: '1993-08-07 00:43', where: [35.6, 139.8], weather: 'hazy', controls: 'drive', seed: 'each run',
  together: 'split-screen versus 2',
  help: [
    'Close up behind a rival and flash your lights with {headlights}. Get past, then pull away until the gap decides it.',
    'Hitting traffic costs speed and nerve. Slipping past it closely gives nerve back. Without nerve your foot lifts.',
    'A big crash ends the night. So does the sun: every lost duel costs twenty minutes.',
  ],
  words: {
    brief: 'A street-racing video as it was sold in Japanese car shops in 1993: loud capitals on the screen, dry humour in between. One night on the Wangan, the expressway round Tokyo Bay; "0:43" in the title is the time. The player drives and never speaks; a man or a woman, nobody says. '
      + 'Ogawa makes the video and talks over the radio from the car behind: excited, practical, in simple sentences. Midori is a young woman, quick and cheeky. The Dentist really is a dentist: exquisitely polite, he jokes about his insurance and his bedtime. The driver of the Black GT says almost nothing. The rivals know each other and respect a good driver. '
      + 'A "duel" is a race between two cars, decided by the gap between them. "Nerve" is the courage of the driver, shown in per cent. "On tape" means that somebody has at last been filmed. PS is horsepower and stays. Two can play against each other: they are called RED and BLUE, and Ogawa talks to both.',
    names: ['Wangan', 'Midori', 'Ogawa', 'Tokyo'],
    notes: { NERVE: 'how much courage the driver has left, in per cent', WIN: 'a duel was won', LOST: 'a duel was lost', 'TO THE RIVAL': 'below a distance: so far to the rival', YOU: "the player's car", SUNRISE: 'the night is over, and with it the game' },
  },
  // with friends on 52in1, and on its title screen
  hub: {
    about: 'One night on the bay expressway, filmed from beside your head. Flash your lights at three rivals, get past them and open the gap before the sun comes up.',
    tags: ['arcade', 'story'], color: '#c22a24', goal: 'Beat three rivals before the sun comes up', covers: ['the dentist, in the rain', 'two lorries'],
  },
  clips: {
    'flash your lights': { seconds: 15, from: { duel: 0, clock: 43, lost: 0 } },
    'the dentist, in the rain': { seconds: 14, from: { duel: 1, clock: 145, lost: 0 }, skip: 7 },
    'two lorries': { seconds: 9, challenge: 'lorries' },
    'patrol car': { seconds: 13, challenge: 'patrol' },
    'the black gt': { seconds: 15, from: { duel: 2, clock: 247, lost: 0 }, skip: 8 },
  },

  *build(g) {
    if (g.play.how === 'versus') return versus.build(g) as never;       // the other player is the rival
    const road = g.place.expressway({ km: 20, seed: 4, bends: 'sweeping', tunnels: 3 }), route = road.route;
    yield;
    const spot = (d: number, lane: number) => { const p = route.at(d, road.lane(lane)); return { at: p.point, facing: p.heading }; };
    const first = Math.min(2, Number(g.from?.duel ?? g.args.duel ?? (g.demo ? (g.seed - 1) % 3 : 0)));

    const car = g.vehicles.add('coupe_jp', {
      ...spot(DUELS[first].at, 1), color: '#1b1d22', kmh: 110, tune: { power: 1.95, grip: 1.08, brakes: 1.2, steer: 0.85 },
      cabin: { color: '#070708', shine: 0.7 }, sleeves: '#1d2430', name: 'YOU',
    });
    car.fragile = 0.5; g.vehicles.help = 'easy';
    g.cam.exposure = -0.3;
    const away = (i: number) => { const r = road.ramps[i % road.ramps.length].route, p = r.at(r.length - 40, 0); return { at: p.point, facing: p.heading }; };   // whoever has no part in it stands down in a street
    const rivals = [
      g.vehicles.add('fastback_jp', { ...away(0), color: '#d9dcd8', name: DUELS[0].name, tune: { power: DUELS[0].power } }),
      g.vehicles.add('sedan_eu', { ...away(1), color: '#8d949b', name: DUELS[1].name, tune: { power: DUELS[1].power, grip: 1.05 } }),
      g.vehicles.add('gt_jp', { ...away(2), color: '#08080a', name: DUELS[2].name, tune: { power: DUELS[2].power, grip: 1.05 } }),
    ];
    for (const r of rivals) r.fragile = 0.15;
    const patrol = g.vehicles.add('police_jp', { ...away(3), tune: { power: 1.9, grip: 1.05 } });

    const between = (a: { position: any }, b: { position: any }) =>
      ((route.nearest(a.position).distance - route.nearest(b.position).distance + route.length * 1.5) % route.length) - route.length / 2;

    const s = {
      road, car, rivals, patrol, duel: first, clock: Number(g.from?.clock ?? START[first]), lost: Number(g.from?.lost ?? 0),
      phase: 'cut' as 'cut' | 'find' | 'duel' | 'over', result: null as null | { won: boolean; title: string; line: string },
      nerve: 1, began: 0, top: 0, close: 0, lastHit: -9, lastClose: -9, slow: 0, asked: -9, told: new Set<string>(),
      flow: null as ReturnType<typeof g.vehicles.traffic> | null, passed: new Map<any, number>(),
      get rival() { return rivals[s.duel]; },
      /** Metres in front of the rival; below 0 the rival leads. */
      gap: () => between(car, s.rival),
      /** The gap that decides: 200 m at first, 30 m after two minutes. */
      limit: () => (s.phase === 'duel' ? Math.max(30, 200 - Math.max(0, g.time - s.began - 15) * 1.7) : 200),
      /** Falling back is judged more kindly: who hangs on 50 m behind is still in it, but not for ever. */
      behind: () => Math.max(s.limit(), 80 - Math.max(0, g.time - s.began - 125)),
      patrolGap: () => between(car, patrol),
      once(id: string, text: string) { if (!g.demo && !s.told.has(id)) { s.told.add(id); g.ui.tell(text, { seconds: 5 }); } },
      score: () => s.duel * 2000 + Math.round(s.top) * 5 + s.close * 40 - s.lost * 500,
      /** A challenge puts everybody somewhere else as soon as the night has begun. `lets`: the rival takes it easy first. */
      begins: null as null | (() => void), lets: false, hit: false, best: 0,
      /** So far in front of the rival (below 0 behind), so fast both, `on` metres down the road; `duel`: it is on already. */
      put(gap: number, kmh: number, his: number, duel: boolean, on = 900) {
        const at = DUELS[s.duel]!.at + on, me = spot(at, 1), him = spot(at - gap, duel ? 0 : 1);
        g.cam.cut(() => { car.place(me.at, me.facing, kmh / 3.6); s.rival.place(him.at, him.facing, his / 3.6); });
        if (duel) { const d = DUELS[s.duel]!; s.phase = 'duel'; s.began = g.time - 5; s.rival.driver = g.vehicles.follow(route, { kmh: 310, skill: d.skill, duel: car, ahead: d.push, help: 0 }); }
      },
      /** Two lorries side by side in front of him, one lane left. */
      wall(ahead: number) { const at = route.nearest(car.position).distance + ahead; for (const i of [0, 1]) { const p = spot(at + i * 4, i); lorries[i] ??= g.vehicles.add('truck_jp', { ...p, kmh: 80 }); lorries[i].place(p.at, p.facing, 22); lorries[i].driver ??= g.vehicles.follow(route, { kmh: 80, lane: i, overtake: false }); } },
      past: () => (lorries[0] ? between(car, lorries[0]) : -999),
      /** The patrol car right behind him, siren on. */
      hunt(back: number) { const p = spot(route.nearest(car.position).distance - back, 1); patrol.parked = false; patrol.place(p.at, p.facing, 34); patrol.siren = true; patrol.driver = g.vehicles.chase(car, { distance: 18, help: 0.2, route }); },
    };

    g.player.drive(car);
    g.cam.views(car, ['driver', 'shoulder', 'bonnet']); g.cam.stamp('camcorder');
    g.sound.ambience('highway', { gain: 0.3 });
    g.sky.glow = 0.15; g.sky.moonlight = 5;
    g.vehicles.traffic(road.opposite, { perKm: 6, kmh: 95, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });

    g.ui.gauge('nerve', () => (s.phase === 'over' || s.phase === 'cut' ? null : `${Math.round(s.nerve * 100)}%`), { label: 'NERVE', warn: () => s.nerve < 0.35, flash: 3 });
    g.ui.gauge('speed', () => (s.phase === 'over' || s.phase === 'cut' ? null : `${Math.round(car.kmh)}`), { label: 'KM/H' });
    g.ui.draw((c) => {                                      // the two cars on a line, and the gap that decides at either end
      if (s.phase !== 'duel' && s.phase !== 'find') return;
      c.scale(1.125, 1);
      const gap = s.gap(), limit = s.limit(), x0 = 350, half = 92, y = 60, x = x0 + half * Math.max(-1, Math.min(1, gap / (gap < 0 ? s.behind() : limit)));
      const text = s.phase === 'find' ? `${Math.abs(Math.round(gap))} m` : gap >= 0 ? `+${Math.round(gap)} m` : `${Math.round(gap)} m`;
      const hot = (gap > limit * 0.7 || gap < -s.behind() * 0.7) && s.phase === 'duel';
      write(c, text, x0, 42, { size: 28, face: 'race', align: 'center', color: s.phase === 'find' ? '#ffffff' : gap >= 0 ? '#ffe23a' : '#ff5a3c' });
      if (s.phase === 'find') return void write(c, gap < 0 ? 'TO THE RIVAL' : 'RIVAL IS BEHIND', x0, 66, { size: 22, face: 'race', align: 'center', color: '#ffffff' });
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x0 - half - 4, y - 8, half * 2 + 8, 16);
      c.fillStyle = '#ff5a3c'; c.fillRect(x0 - half, y - 3, half, 6); c.fillStyle = '#ffe23a'; c.fillRect(x0, y - 3, half, 6);
      c.fillStyle = '#fff'; c.fillRect(x0 - 2, y - 8, 4, 16);
      if (!hot || g.time % 0.4 < 0.25) { c.fillStyle = '#000'; c.fillRect(x - 8, y - 11, 16, 22); c.fillStyle = '#fff'; c.fillRect(x - 5, y - 8, 10, 16); }
      write(c, `GOAL ${Math.round(limit)} m`, x0, 90, { size: 22, face: 'race', align: 'center', color: '#ffffff' });
    }, { every: 0.1 });

    // ---- voices over the radio ----
    const ogawa = (text: string, loud = false) => { if (!g.demo) g.sound.speak(text, { voice: 'man_japanese', radio: true, name: 'Ogawa', loud }); };
    const midori = (text: string) => { if (!g.demo) g.sound.speak(text, { voice: 'woman_japanese', radio: true, name: 'Midori' }); };
    const dentist = (text: string) => { if (!g.demo) g.sound.speak(text, { voice: 'man_british', radio: true, name: 'The Dentist' }); };
    const black = (text: string) => { if (!g.demo) g.sound.speak(text, { voice: 'man_deep', radio: true, name: 'Black GT' }); };

    // ---- the second picture in the corner ----
    const second = g.cam.inset({ corner: 'br', size: 0.3 }); second.on = false;
    let hide: { stop(): void } | null = null;
    const show = (kind: Shot, seconds = 5) => {
      second.cut(() => {
        if (kind === 'road') second.trackside(route, car, { every: 170 });
        else if (kind === 'wheel') second.mount(car, 'wheel_fr');
        else if (kind === 'face') second.mount(car, 'face');
        else if (kind === 'behind') second.mount(car, 'behind');
        else second.mount(s.rival, 'behind');
      });
      second.on = true; hide?.stop(); hide = g.after(seconds, () => { second.on = false; });
    };

    // ---- things that happen ----
    const lorries: ReturnType<typeof g.vehicles.add>[] = [];
    /** From there on, the first 60 metres without a car in them. */
    const empty = (at: number) => {
      const taken = [...(s.flow?.cars ?? []), s.rival, ...lorries].map((c) => route.nearest(c.position).distance);
      for (let i = 0; i < 12 && taken.some((d) => Math.abs(d - (at % route.length)) < 30); i++) at += 35;
      return at;
    };
    const twoLorries = () => {                              // side by side, one lane left
      if (patrol.siren) return;
      const at = empty(route.nearest(car.position).distance + 800);
      for (const i of [0, 1]) {
        const p = spot(at + i * 4, i);
        lorries[i] ??= g.vehicles.add('truck_jp', { ...p, kmh: 80 });
        lorries[i].place(p.at, p.facing, 22); lorries[i].driver ??= g.vehicles.follow(route, { kmh: 80, lane: i, overtake: false });
      }
      g.log('two lorries');
    };
    function* police() {
      const p = spot(empty(route.nearest(car.position).distance + 900), 0);
      patrol.parked = false; patrol.place(p.at, p.facing, 25); patrol.driver = g.vehicles.follow(route, { kmh: 85, lane: 0, overtake: false });
      yield () => s.patrolGap() > -420;                     // sees two pairs of lights coming in the mirror, and puts his foot down
      patrol.driver = g.vehicles.follow(route, { kmh: 225, skill: 0.93 });
      yield () => s.patrolGap() > 12;
      patrol.siren = true; g.log('patrol car'); g.ui.banner('PATROL CAR', { color: 'red', seconds: 2 }); s.once('patrol', 'Stay above 100 km/h or he pulls you over.');
      yield () => s.patrolGap() > 40;
      patrol.driver = g.vehicles.chase(car, { distance: 18, help: 0.2, route });
      const until = g.time + 50;
      yield () => s.phase !== 'duel' || s.patrolGap() > 260 || g.time > until;
      if (s.phase !== 'duel') return;
      patrol.siren = false; patrol.driver = g.vehicles.follow(route, { kmh: 80, lane: 0, overtake: false }); g.log('patrol car gave up');
      ogawa('The patrol car gave up. Go, go!');
    }
    function* stretch(n: number) {                          // something new every quarter of a minute
      const shots: Shot[] = n === 0 ? ['road', 'face', 'wheel', 'road'] : n === 1 ? ['road', 'wheel', 'face', 'road'] : ['road', 'face', 'behind', 'road'];
      yield 13; show(shots[0], 6);
      yield 9;
      if (n === 0) { if (s.gap() < 0) ogawa('Stay behind her for a moment. There is no wind there.'); else ogawa('Good! You are in front. Now make it a big gap.'); }
      if (n === 1) { twoLorries(); ogawa('Two lorries, side by side! Keep right!', true); }
      if (n === 2) { g.run(police); ogawa('Patrol car ahead! Do not slow down now!', true); }
      yield 12; show(shots[1], 5);
      yield 11;
      if (n === 0) { if (s.gap() < 0) midori('That lorry was close. Are you scared?'); else midori('I can still see your lights, you know.'); twoLorries(); }
      if (n === 1) dentist('My insurance does not cover this, you know.');
      if (n === 2) { if (s.gap() < 0) black('You are still there. Good.'); else black('Enjoy the view from the front.'); }
      yield 7; show(shots[2], 5);
      yield 10; s.once('limit', 'The gap that decides is getting smaller.'); if (n > 0) twoLorries();
      yield 12; show(shots[3], 6);
      for (;;) { yield 22; show(g.rng.pick(['road', 'face', 'wheel', 'behind'] as const), 5); yield 9; twoLorries(); }
    }

    // ---- the night ----
    const setUp = () => {
      const d = DUELS[s.duel];
      s.flow?.stop(); s.passed.clear(); s.nerve = 1; s.slow = 0; s.result = null; second.on = false;
      g.cam.cut(() => {
        const from = d.at + (g.demo && s.duel === 0 ? 500 : 0), me = spot(from, 1), him = spot(from + (g.demo ? 58 : 240), 1);
        car.driver = null; car.place(me.at, me.facing, (g.demo ? 150 : 120) / 3.6);
        rivals.forEach((r, i) => {
          r.indicator = 'off';
          if (i === s.duel) { r.parked = false; r.place(him.at, him.facing, 110 / 3.6); r.driver = g.vehicles.follow(route, { kmh: 110, lane: 1, skill: 0.85, overtake: false }); }
          else { r.driver = null; const p = away(i); r.place(p.at, p.facing, 0); r.parked = true; }
        });
        patrol.driver = null; patrol.siren = false; const p = away(3); patrol.place(p.at, p.facing, 0); patrol.parked = true;
        lorries.forEach((t, i) => { const q = spot(d.at + 9000, i); t.place(q.at, q.facing, 22); });
        g.sky.time = clock(s.clock); g.sky.change(d.weather, 0);
        g.cam.mount(car, 'driver');
      });
      s.flow = g.vehicles.traffic(route, { perKm: d.perKm, kmh: 88, clear: 450, overtake: 0.35, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });
      s.phase = 'find'; g.log('stretch', s.duel + 1, clock(s.clock));
    };

    g.run(function* () {
      let again = s.lost > 0 && !!g.from;
      for (;;) {
        setUp(); s.begins?.(); s.begins = null;
        const n = s.duel, d = DUELS[n], rival = s.rival;
        if (n > 0 && !g.demo) g.checkpoint(`duel ${n + 1}`, { duel: n, clock: s.clock, lost: s.lost });
        g.ui.caption(`DUEL ${n + 1}  ${d.name}`, d.what, { style: 'race', seconds: 5 });
        g.ui.goal('Close up behind the rival');
        if (n === 0 && g.tries === 0 && g.input.device !== 'touch') s.once('keys', '{throttle} to go, {brake} to brake, {steer} to steer');
        yield 1.2;
        if (again) ogawa('Okay. One more time. Watch the lorries.');
        else if (n === 0) ogawa('Camera is running. The white fastback ahead, that is Midori. Flash your lights.');
        else if (n === 1) ogawa('Silver saloon ahead. He really is a dentist. The road is wet, be careful.');
        else ogawa('That is him. The black one. Nobody has him on tape.');

        yield () => s.phase === 'duel';                     // update() decides that: close enough, and flashed
        rival.lights = 'high'; rival.indicator = 'both'; g.after(1.6, () => { rival.indicator = 'off'; rival.lights = 'low'; });
        g.ui.caption('DUEL', `${d.name} ACCEPTS`, { style: 'race', seconds: 3 }); g.ui.goal('Get past and open the gap');
        g.sound.music('music_race_video', { gain: 0.3 });
        const push = g.vehicles.follow(route, { kmh: 310, skill: d.skill, duel: car, ahead: d.push, help: 0 });      // nobody drives flat out all the time:
        const rest = g.vehicles.follow(route, { kmh: 290, skill: d.skill - 0.04, duel: car, ahead: d.rest, help: 0 });   // now they get away, now they let you come
        rival.driver = push;
        show('rival', 5);
        yield 1;
        if (!again) {
          if (n === 0) midori('You again? Fine. Try to keep up.');
          if (n === 1) dentist('Lovely evening for it. After me, then.');
          if (n === 2) black('You flashed me. So drive.');
        }
        const pace = g.run(function* () { for (;;) { if (!s.lets) { rival.driver = push; yield g.rng.range(13, 19); } s.lets = false; rival.driver = rest; yield g.rng.range(9, 13); } });
        const events = g.run(() => stretch(n));
        yield () => s.result !== null;
        events.stop(); pace.stop(); second.on = false; g.sound.music(null, { fade: 3 } as any);
        const { won, title, line } = s.result!;
        g.ui.caption(title, line, { style: 'race', seconds: 6 });
        s.clock += won ? START[1] - START[0] : LOST; if (!won) s.lost++;
        if (won) g.input.rumble({ strong: 0.5, weak: 0.5, seconds: 0.4 });
        car.driver = g.vehicles.follow(route, { kmh: 210, skill: 0.9 });
        yield 1.3;
        g.cam.cut(() => g.cam.trackside(route, won ? car : rival, { every: 170 }));       // the other camera, full picture
        if (won && n === 0) midori('Okay, okay. That was good. Now find the others.');
        if (won && n === 1) dentist('Well. I am late for bed, I suppose.');
        if (won && n === 2) black('Keep the tape.');
        if (!won) ogawa('Too far. We lost that one. Go round again.');
        yield 6;
        const top = `Top speed ${Math.round(s.top)} km/h`, near = `Close passes: ${s.close}`;
        if (won && n === 2) { s.duel = 3; const score = s.score(); s.duel = 2; s.phase = 'over'; return g.end({ won: true, title: 'ON TAPE', lines: ['3 of 3 duels', top, near], score }); }
        if (s.clock >= DAWN) { s.phase = 'over'; return g.end({ won: false, title: 'SUNRISE', lines: [`${s.duel} of 3 duels. It is light now.`, top, near], score: s.score() }); }
        g.cam.glitch(1, 0.6); yield 0.3;
        if (won) s.duel++; again = !won;
      }
    });
    return s;
  },

  update(g, s, dt) {
    if (g.play.how === 'versus') return versus.update(g, s as never, dt);
    const { car, rival } = s;
    if (s.phase === 'find') {
      const d = s.gap();
      if (d > -60 && d < 40) {
        if (g.time - s.asked > 2.8) { s.asked = g.time; if (!g.demo) g.ui.tell('Flash your lights: {headlights}', { seconds: 1.2 }); }
        if (g.input.consume('headlights')) { s.phase = 'duel';  s.began = g.time; g.log('duel', s.duel + 1); }
      } else if (d > 60) { s.once('slow', 'You are past. Slow down, let the rival close up.'); }
    }
    if (s.phase !== 'over') g.standing(s.score(), 'points');
    if (s.phase === 'cut' || s.phase === 'over') return;
    s.top = Math.max(s.top, car.kmh);

    // nerve: hits take it, close passes give it
    const hit = car.contact.speed; if (hit > 1.5) s.hit = true;
    if (hit > 1.5 && g.time - s.lastHit > 0.6) {
      s.lastHit = g.time; s.nerve = Math.max(s.phase === 'find' ? 0.2 : 0, s.nerve - Math.min(0.5, 0.04 + hit * (car.contact.car ? 0.022 : 0.013))); g.cam.glitch(Math.min(1, hit / 14), 0.3); g.log('hit', car.contact.surface, car.contact.car?.id ?? '', hit.toFixed(1), 'm/s at', Math.round(car.kmh));
    }
    if (hit > 27 || car.wrecked) {                          // the tape ends here
      s.phase = 'over'; car.parked = true; g.log('crash', hit.toFixed(1)); g.cam.shake(3); g.cam.glitch(1, 2.5); g.sound.music(null);
      g.run(function* () { yield 4; g.end({ won: false, title: 'THE NIGHT ENDS HERE', lines: [`${s.duel} of 3 duels`, `Top speed ${Math.round(s.top)} km/h`, `Close passes: ${s.close}`], score: s.score() }); });
      return;
    }
    if (car.kmh > 150 && s.flow) {
      const h = (car.heading * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h);
      for (const other of s.flow.cars) {
        const dx = other.position.x - car.position.x, dz = other.position.z - car.position.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (Math.abs(along) > 3.5 || side > (other.id === 'truck_jp' ? 3 : 2.75) || g.time - (s.passed.get(other) ?? -9) < 6) continue;
        if (car.speed - other.speed < 18) continue;
        s.passed.set(other, g.time);
        g.after(0.3, () => { if (g.time - s.lastHit > 0.8) { s.close++; s.nerve = Math.min(1, s.nerve + 0.07); g.input.rumble({ weak: 0.6, seconds: 0.12 }); g.log('close pass', side.toFixed(1)); s.once('close', 'Close! That gives nerve back.'); } });
      }
    }
    s.nerve = Math.min(1, s.nerve + dt * 0.006);
    if (s.nerve < 0.35) { s.once('nerve', 'Your nerve is going, your foot lifts. Drive clean.'); g.player.fear = 0.8; }
    car.limit = s.nerve < 0.35 ? (190 + Math.max(0, s.nerve) * 200) / 3.6 : 999;

    // the patrol car
    if (s.patrol.siren && s.phase === 'duel') {
      const p = s.patrolGap(); s.slow = car.kmh < 100 && p > -30 && p < 45 ? s.slow + dt : Math.max(0, s.slow - dt);
      if (s.slow > 1.2) g.ui.banner('TOO SLOW', { color: 'red', seconds: 1 });
      if (s.slow > 4.5) { s.phase = 'over'; g.log('pulled over'); return g.end({ won: false, title: 'PULLED OVER', lines: [`${s.duel} of 3 duels`, 'The patrol car keeps the tape.'], score: s.score() }); }
    }
    if (s.phase !== 'duel') return;
    if (g.time - s.began < 4.5) {                           // they saw the flash coming and are on the throttle first
      const h = (rival.heading * Math.PI) / 180, n = 5200;
      rival.push(Math.sin(h) * n, 0, -Math.cos(h) * n);
    }
    const gap = s.gap(), limit = s.limit();
    const over = (won: boolean, title: string, line: string) => {
      s.phase = 'cut'; s.result = { won, title, line }; car.limit = 999;
      g.log(won ? 'WON duel' : 'LOST duel', s.duel + 1, title, `after ${Math.round(g.time - s.began)} s, limit ${Math.round(limit)}, nerve ${Math.round(s.nerve * 100)}, top ${Math.round(s.top)}`);
    };
    if (gap > limit) over(true, 'WIN', `${Math.round(gap)} m AHEAD`);
    else if (gap < -s.behind()) over(false, 'LOST', `${Math.round(-gap)} m BEHIND`);
    else if (s.nerve <= 0) over(false, 'LOST', 'NO NERVE LEFT');
    else if (rival.wrecked) over(true, 'WIN', `${rival.name} IS OUT`);
  },

  autopilot(g, s, pad) {
    if (g.play.how === 'versus') return versus.autopilot(g, s as never, pad);
    const d = s.gap(), find = s.phase === 'find';
    pad.drive(s.road.route, find ? { kmh: d > -70 ? 112 : 190, skill: 0.9 } : { kmh: 300, skill: Number(g.args.skill ?? 0.92) });
    if (find && d > -58 && d < 30) pad.press('headlights');
  },

  // stretches of the night with a goal of their own
  challenges: {
    flash: {
      kind: 'moment', seconds: 12, verb: 'catch', goal: 'Close up behind Midori and flash your lights at her', label: 'metres', target: 100, args: { duel: '0' },
      set(_g, s) { s.begins = () => s.put(-150, 185, 110, false); }, watch: (_g, s) => (s.phase === 'duel' ? 100 : Math.max(0, Math.min(99, Math.round(150 + s.gap())))),
    },
    ahead: {
      kind: 'moment', seconds: 15, verb: 'race', goal: 'Side by side into the bend. Be 15 metres ahead, and clean', label: 'metres', target: 15, args: { duel: '0' },
      set(_g, s) { s.begins = () => s.put(0, 215, 215, true, 1990); }, watch: (_g, s) => ({ score: Math.max(0, Math.round(s.gap())), lost: s.hit || s.phase === 'over' }),
    },
    lorries: {
      kind: 'moment', seconds: 10, verb: 'dodge', goal: 'Two lorries side by side. Take the free lane', label: 'metres', target: 260, args: { duel: '0' },
      set(_g, s) { s.begins = () => { s.put(-90, 215, 215, true); s.wall(250); }; }, watch: (_g, s) => ({ score: Math.max(0, Math.round(250 + Math.max(-250, s.past()))), lost: s.hit || s.phase === 'over' }),
    },
    clean: {
      kind: 'moment', seconds: 15, verb: 'reach', goal: 'Reach 240 km/h and touch nobody', label: 'km/h', target: 240, args: { duel: '0' },
      set(_g, s) { s.begins = () => s.put(-60, 200, 230, true, 1980); }, watch: (_g, s) => ({ score: Math.round(s.car.kmh), lost: s.hit || s.phase === 'over' }),
    },
    patrol: {
      kind: 'moment', seconds: 14, verb: 'escape', goal: 'Do not let the patrol car pull you over: stay above 100', lasts: true, args: { duel: '2' },
      set(_g, s) { s.begins = () => { s.put(-60, 130, 200, true, 700); s.hunt(22); }; }, watch: (_g, s) => ({ score: 0, lost: s.hit || s.phase === 'over' || s.result !== null }),
    },
    midori: {
      kind: 'short', verb: 'race', goal: 'Beat Midori: get past and open the gap until it decides', label: 'per cent of the gap', target: 100, args: { duel: '0' },
      watch: (_g, s) => { if (s.phase === 'duel') s.best = Math.max(s.best, Math.min(99, Math.round((s.gap() / s.limit()) * 100))); return { score: s.result?.won ? 100 : Math.max(0, s.best), lost: s.result?.won === false || s.phase === 'over' }; },
    },
    'two-rivals': {
      kind: 'medium', verb: 'race', goal: 'Beat Midori and the Dentist before the light comes', label: 'rivals', target: 2, args: { duel: '0' },
      watch: (_g, s) => ({ score: s.duel + (s.result?.won ? 1 : 0), lost: s.phase === 'over' }),
    },
  },
});
