import type { Game, Pad, PlayerPart } from 'gecam';
import { gapBar, tight, upright } from './hud.ts';
import { aside } from './night.ts';

/**
 * Two lipstick cameras, two tapes, one night: the other player is the rival. The same road, the same rules: the gap decides, and it gets smaller. Three stretches, and whoever
 * wins two of them has the night.
 */
const STRETCHES = [
  { at: 300, clock: '00:43', weather: 'hazy', perKm: 5 }, { at: 5150, clock: '02:25', weather: 'rain', perKm: 5.5 }, { at: 13000, clock: '04:23', weather: 'broken', perKm: 6 },
] as const;
const PAINT = ['#a3161c', '#1d3f95'];

type Vehicle = ReturnType<Game['vehicles']['add']>;
interface One { p: PlayerPart; car: Vehicle; ready: boolean; nerve: number; top: number; close: number; won: number; lastHit: number; slow: number; passed: Map<unknown, number>; told: Set<string> }
export interface Night { one: One[]; stretch: number; phase: 'ready' | 'duel' | 'cut' | 'over'; began: number; result: { by: One; why: string; line: string; other: string } | null; gap(i: number): number; limit(): number; patrol: Vehicle; lorries: Vehicle[]; road: any; route: any; between(a: { position: any }, b: { position: any }): number; flow: { cars: Vehicle[]; stop(): void } | null; once(o: One, id: string, text: string): void }

export function build(g: Game): Night {
  const road = g.place.expressway({ km: 20, seed: 4, bends: 'sweeping', tunnels: 3 }), route = road.route;
  const spot = (d: number, lane: number) => { const p = route.at(d, road.lane(lane)); return { at: p.point, facing: p.heading }; }, along = (c: { position: any }): number => route.nearest(c.position).distance;
  const away = () => { const r = road.ramps[3 % road.ramps.length]!.route, p = r.at(r.length - 40, 0); return { at: p.point, facing: p.heading }; };
  g.vehicles.help = 'easy';
  const made = (i: number): Vehicle => { const c = g.vehicles.add('coupe_jp', { ...spot(STRETCHES[0].at, i + 1), color: PAINT[i % 2]!, kmh: 110, tune: { power: 1.95, grip: 1.08, brakes: 1.2, steer: 0.85 }, cabin: { color: '#070708', shine: 0.7, mirror: 'wide' }, sleeves: i ? '#2a2f38' : '#1d2430', name: g.players[i]!.name }); c.fragile = 0.5; return c; };
  const patrol = g.vehicles.add('police_jp', { ...away(), tune: { power: 1.9, grip: 1.05 } }), lorries: Vehicle[] = [];

  const at = Math.min(2, Number(g.args.duel ?? 0));          // --set duel=2: the last stretch, for looking at it
  const s: Night = {
    one: g.players.map((p, i) => ({ p, car: made(i), ready: false, nerve: 1, top: 0, close: 0, won: at >> 1, lastHit: -9, slow: 0, passed: new Map(), told: new Set() })),
    stretch: at, phase: 'cut', began: 0, result: null, patrol, lorries, road, route, flow: null, between: (a, b) => ((along(a) - along(b) + route.length * 1.5) % route.length) - route.length / 2,
    /** Metres in front of the other one; below 0 he leads. */
    gap: (i) => s.between(s.one[i]!.car, s.one[1 - i]!.car),
    /** The gap that decides: 200 m at first, 30 m after two minutes. */
    limit: () => (s.phase === 'duel' ? Math.max(30, 200 - Math.max(0, g.time - s.began - 15) * 1.7) : 200),
    once(o, id, text) { if (!o.told.has(id)) { o.told.add(id); g.as(o.p, () => g.ui.tell(text, { seconds: 5 })); } },
  };
  const me = (): One => s.one[g.player.n - 1]!, rolls = (): boolean => s.phase === 'ready' || s.phase === 'duel';
  // Upright, a picture of one's own shows more from the bonnet. The mirror is missing there: then whoever is close behind is in a second picture, see show().
  const tall = g.play.where === 'shared-world' && upright(g), views = tall ? ['bonnet', 'driver', 'shoulder'] : ['driver', 'shoulder', 'bonnet'];
  own.set(s, { tall, glass: null, on: null, ahead: s.one.map(() => new Map()) });
  for (const o of s.one) { o.p.drive(o.car); o.p.cam.views(o.car, views); o.p.cam.stamp('camcorder'); }
  g.sound.ambience('highway', { gain: 0.3 }); g.sky.glow = 0.15; g.sky.moonlight = 5;
  g.vehicles.traffic(road.opposite, { perKm: 6, kmh: 95, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] });

  // Each has these on his own tape, and reads his own numbers there.
  g.ui.gauge('nerve', () => (rolls() ? `${Math.round(me().nerve * 100)}%` : null), { label: 'NERVE', side: 'right', warn: () => me().nerve < 0.35, flash: 3 });
  g.ui.gauge('speed', () => (rolls() && !tight(g) ? `${Math.round(me().car.kmh)}` : null), { label: 'KM/H', side: 'right' });
  g.ui.draw((c, _time, p) => { if (s.phase === 'duel') { const i = g.player.n - 1, limit = s.limit(), { car } = s.one[i]!; gapBar(g, c, p, { gap: s.gap(i), limit, behind: limit, kmh: car.kmh, draft: car.draft }); } }, { every: 0.1, whole: true });

  const ogawa = (text: string, loud = false): void => void g.sound.speak(text, { voice: 'man_japanese', radio: true, name: 'Ogawa', loud }), first = (): One => (s.gap(0) >= 0 ? s.one[0]! : s.one[1]!);
  /** From there on, the first 60 metres without a car in them. */
  const empty = (at: number): number => { const taken = [...(s.flow?.cars ?? []), ...lorries].map(along); for (let i = 0; i < 12 && taken.some((d) => Math.abs(d - (at % route.length)) < 30); i++) at += 35; return at; };
  const twoLorries = (): void => {                          // side by side, one lane left, in front of whoever leads
    if (patrol.siren) return; const at = empty(along(first().car) + 800), left = g.rng.chance(0.5), lanes = left ? [1, 2] : [0, 1];
    lanes.forEach((lane, i) => { const p = spot(at + i * 4, lane), t = (lorries[i] ??= g.vehicles.add('truck_jp', { ...p, kmh: 80 })); t.place(p.at, p.facing, 22); t.driver = g.vehicles.follow(route, { kmh: 80, lane, overtake: false }); });
    g.log('two lorries', left ? 'left' : 'right', 'is free'); if (left) ogawa('Two lorries, side by side! Keep left!', true); else ogawa('Two lorries, side by side! Keep right!', true);
  };
  function* police() {                                      // hunts whoever is in front when he wakes up
    const p = spot(empty(along(first().car) + 900), 0); patrol.parked = false; patrol.place(p.at, p.facing, 25); patrol.driver = g.vehicles.follow(route, { kmh: 85, lane: 0, overtake: false }); ogawa('Patrol car ahead! Do not slow down now!', true);
    yield () => s.phase !== 'duel' || Math.abs(along(patrol) - along(first().car)) < 25; if (s.phase !== 'duel') return; const prey = first(); patrol.siren = true; g.log('patrol car hunts', prey.p.name); g.as(prey.p, () => { g.ui.tell(''); g.ui.caption('PATROL CAR', 'STAY ABOVE 100 km/h', { style: 'race', seconds: 3 }); });      // on his tape only, and beside the mirror: that is where he is
    patrol.driver = g.vehicles.chase(prey.car, { distance: 18, help: 0.2, route }); const until = g.time + 45; yield () => s.phase !== 'duel' || along(prey.car) - along(patrol) > 260 || g.time > until;
    if (s.phase === 'duel') { patrol.siren = false; patrol.driver = g.vehicles.follow(route, { kmh: 80, lane: 0, overtake: false }); g.log('patrol car gave up'); ogawa('The patrol car gave up. Go, go!'); }
  }

  g.run(function* () {
    for (; s.stretch < 3; s.stretch++) {
      const d = STRETCHES[s.stretch]!; s.flow?.stop(); s.result = null; s.phase = 'ready';
      s.one.forEach((o, i) => o.p.cam.cut(() => {           // side by side, in the lanes that are left and right of each other
        if (o.car.wrecked) { o.car.remove(); o.car = made(i); o.p.drive(o.car); o.p.cam.views(o.car, views); }
        const lane = 1 + ((i + s.stretch) % 2), p = spot(d.at, lane); o.car.parked = false; o.car.limit = 999; o.car.place(p.at, p.facing, 118 / 3.6);
        o.car.driver = g.vehicles.follow(route, { kmh: 118, lane, overtake: false });   // a rolling start: until both are ready the cars keep beside each other by themselves
        Object.assign(o, { ready: false, nerve: 1, slow: 0 }); o.passed.clear();
      }));
      { const p = away(); patrol.driver = null; patrol.siren = false; patrol.place(p.at, p.facing, 0); patrol.parked = true; } for (let k = lorries.length; k-- > 0;) if (lorries[k]!.wrecked) lorries.splice(k, 1)[0]!.remove(); /* whoever drove into one has wrecked it as well: it would stand in the way in the next duel */ lorries.forEach((t, i) => { const q = spot(d.at + 9000, i); t.place(q.at, q.facing, 22); });
      g.sky.time = d.clock; g.sky.change(d.weather, 0); s.flow = g.vehicles.traffic(route, { perKm: d.perKm, kmh: 88, clear: 450, overtake: 0.35, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] }) as unknown as Night['flow'];
      g.log('stretch', s.stretch + 1, d.clock); { const [a, b] = s.one as [One, One]; g.ui.caption(`DUEL ${s.stretch + 1}`, s.stretch ? `${a.p.name} ${a.won} - ${b.won} ${b.p.name}` : `${a.p.name} AGAINST ${b.p.name}`, { style: 'race', seconds: 2.4 }); } const n = s.stretch; g.after(2.6, () => { if (s.phase === 'ready' && s.stretch === n) g.ui.goal('Flash your lights to start: {headlights}'); });      // when the caption has gone: beside it there is no room but for one word under the other
      for (const o of s.one) if (!o.told.has('keys')) { o.told.add('keys'); g.as(o.p, () => g.ui.tell('{throttle} to go, {brake} to brake, {steer} to steer', { seconds: 2.5 })); }      // gone before the next: until both have flashed the pedals do nothing
      // What there is to do stands in the picture of whoever has not done it yet.
      g.run(function* () { yield 5; while (s.phase === 'ready' && s.stretch === n) { for (const o of s.one) if (!o.ready) g.as(o.p, () => g.ui.tell('Flash your lights to start: {headlights}', { seconds: 1.4 })); yield 0.4; } });

      const late = g.time + 14; yield () => s.one.every((o) => o.ready) || g.time > late;
      for (const o of s.one) { o.car.driver = null; g.as(o.p, () => g.ui.tell('')); } s.phase = 'duel'; s.began = g.time; g.log('duel', s.stretch + 1); g.ui.goal('Open the gap'); g.ui.banner('DUEL', { color: 'yellow', seconds: 1.6 }); g.sound.music('music_race_video', { gain: 0.3 });
      const events = g.run(function* () { yield 16; for (const o of s.one) s.once(o, 'aside', 'Slow car ahead? {headlights} asks it to move over.'); if (s.stretch === 2) g.run(police); else twoLorries(); yield 24; for (;;) { twoLorries(); for (const o of s.one) s.once(o, 'limit', 'The gap that decides is getting smaller.'); yield 28; } });
      yield () => s.result !== null; events.stop(); g.sound.music(null);
      const { by, why, line, other } = s.result!; by.won++; g.log(`WON duel ${s.stretch + 1}: ${by.p.name}`, why, `after ${Math.round(g.time - s.began)} s`);
      for (const o of s.one) { g.as(o.p, () => { g.ui.goal(null); g.ui.caption(o === by ? 'WIN' : 'LOST', o === by ? line : other, { style: 'race', seconds: 5 }); }); o.car.limit = 999; if (!o.car.wrecked) o.car.driver = g.vehicles.follow(route, { kmh: 200, skill: 0.9 }); }
      yield 5.5; if (by.won === 2) break; for (const o of s.one) o.p.cam.glitch(1, 0.6); yield 0.3;
    }
    s.phase = 'over'; const [a, b] = s.one as [One, One], w = a.won > b.won ? a : b, l = w === a ? b : a;
    g.end({ winner: w.p, scores: s.one.map((o) => o.won), lines: [`${w.won} to ${l.won} duels`, `${Math.round(w.top)} and ${Math.round(l.top)} km/h at the most`] });
  });
  return s;
}

export function update(g: Game, s: Night, dt: number): void {
  if (s.phase !== 'ready' && s.phase !== 'duel') return; const duel = s.phase === 'duel';
  s.one.forEach((o, i) => g.as(o.p, () => {
    const { car } = o, gap = s.gap(i), other = s.one[1 - i]!, loses = (why: string, line: string): void => { if (s.result || !duel) return; s.phase = 'cut'; s.result = { by: other, why, line: why === 'gap' ? line : `${o.p.name} IS OUT`, other: why === 'gap' ? `${Math.round(-gap)} m BEHIND` : line }; };
    o.top = Math.max(o.top, car.kmh);
    if (g.input.consume('headlights')) { if (duel) aside(g, { car: car as never, route: s.route, road: s.road, lorries: s.lorries as never, between: s.between, flow: s.flow }); else { o.ready = true; g.log('ready'); g.ui.tell('Ready', { seconds: 2 }); } }

    // nerve: hits take it, close passes give it
    const hit = car.contact.speed;
    if (hit > 1.5 && g.time - o.lastHit > 0.6) { o.lastHit = g.time; o.nerve = Math.max(duel ? 0 : 0.2, o.nerve - Math.min(0.5, 0.04 + hit * (car.contact.car ? 0.022 : 0.013))); g.cam.glitch(Math.min(1, hit / 14), 0.3); g.log('hit', car.contact.surface, car.contact.car?.id ?? '', hit.toFixed(1), 'm/s'); }
    if (hit > 27 || car.wrecked) { g.cam.shake(3); g.cam.glitch(1, 2.5); car.parked = true; if (duel) return loses('crash', 'THE CAR IS DONE'); }
    if (car.kmh > 150 && s.flow) {
      const h = (car.heading * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h);
      for (const t of s.flow.cars) {
        const dx = t.position.x - car.position.x, dz = t.position.z - car.position.z; if (Math.abs(dx * fx + dz * fz) > 3.5 || Math.abs(dx * fz - dz * fx) > (t.id === 'truck_jp' ? 3 : 2.75) || g.time - (o.passed.get(t) ?? -9) < 6 || car.speed - t.speed < 18) continue;
        o.passed.set(t, g.time); g.after(0.3, () => { if (g.time - o.lastHit > 0.8) { o.close++; o.nerve = Math.min(1, o.nerve + 0.07); g.input.rumble({ weak: 0.6, seconds: 0.12 }); s.once(o, 'close', 'Close! That gives nerve back.'); } });
      }
    }
    o.nerve = Math.min(1, o.nerve + dt * 0.006); if (o.nerve < 0.35) { s.once(o, 'nerve', 'Your nerve is going, your foot lifts. Drive clean.'); g.player.fear = 0.8; }
    car.limit = duel && o.nerve < 0.35 ? (190 + Math.max(0, o.nerve) * 200) / 3.6 : 999;

    if (s.patrol.siren && duel) { const p = s.route.nearest(car.position).distance - s.route.nearest(s.patrol.position).distance; o.slow = car.kmh < 100 && p > -30 && p < 45 ? o.slow + dt : Math.max(0, o.slow - dt); if (o.slow > 1.2) g.ui.banner('TOO SLOW', { color: 'red', seconds: 1 }); if (o.slow > 4.5) return loses('patrol', 'PULLED OVER'); }
    if (duel && gap < -s.limit()) loses('gap', `${Math.round(-gap)} m AHEAD`); else if (duel && o.nerve <= 0) loses('nerve', 'NO NERVE LEFT');
  }));
}

/** The mirror of an upright picture and the car it hangs on, and where everybody around was a moment ago: this machine's own, nothing of it is told to the other. */
const own = new WeakMap<Night, { tall: boolean; glass: ReturnType<Game['cam']['inset']> | null; on: Vehicle | null; ahead: Map<unknown, number>[] }>();

/** What each sees and feels of it, on his own machine: the light of the hour, the breath of a car he goes past, and upright whoever is close behind him. */
export function show(g: Game, s: Night): void {
  const mine = own.get(s); if (!mine) return; const { ahead } = mine, i = g.player.n - 1, { car } = s.one[i]!; g.cam.exposure = s.stretch === 2 ? 0.5 : -0.3;
  if (mine.tall && g.player.here) {      // of the other one there is only a stand-in on this machine, without a picture
    const second = (mine.glass ??= g.cam.inset({ corner: 'tr', size: 0.3 })), gap = s.gap(i), p = s.patrol.siren ? s.between(car, s.patrol) : -1, on = (s.phase === 'duel' && gap > 2 && gap < 110) || (p > 0 && p < 70);
    if (mine.on !== car) { mine.on = car; second.mirrored = true; second.cut(() => { second.mount(car, 'behind'); second.zoom(1.5, { snap: true }); }); }      // also when he has got another car after a crash
    if (second.on !== on) second.on = on;
  }
  const h = (car.heading * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h), was = ahead[i]!;
  for (const t of (g.vehicles as unknown as { near(at: unknown, within: number): Vehicle[] }).near(car, 16)) {
    if (t === car) continue; const dx = t.position.x - car.position.x, dz = t.position.z - car.position.z, at = dx * fx + dz * fz, side = dz * fx - dx * fz, before = was.get(t); was.set(t, at);
    if (before === undefined || before < 0 || at >= 0 || Math.abs(side) > 5 || car.speed - t.speed < 14) continue;
    const k = Math.min(1, (car.speed - t.speed) / 45) * (t.id === 'truck_jp' ? 1 : 0.4) * Math.min(1, 1.6 - Math.abs(side) / 5); g.cam.shake(0.32 * k); g.input.rumble({ strong: 0.5 * k, weak: 0.7 * k, seconds: 0.1 + 0.08 * k });
  }
  if (was.size > 60) was.clear();
}
/** Two of the same skill would never decide it: when one of them has a good stretch of road the other has a bad one, and whose turn it is first changes from run to run. */
export function autopilot(g: Game, s: Night, pad: Pad): void {
  const n = g.player.n, mood = Math.sin(g.time * 0.11 + n * Math.PI + g.seed * 1.9 + s.stretch * 2.3) * 0.05; pad.drive(s.route, { kmh: 300, skill: Number(g.args[`skill${n}`] ?? 0.9) + mood }); if (s.phase === 'ready' && g.time % 3 > 1.2 + n * 0.4) pad.press('headlights');
}
