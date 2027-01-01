import { THREE, type Game } from 'gecam';
import { ahead } from './house.ts';
import { KINDS, ROOMS, WHY, WORDS, type Why } from './lines.ts';
import { MIDNIGHT, NAPS, apart, up, type Lamp, type Night, type Player, type Vec } from './night.ts';

// Mr. Pym, asleep, on his round through a dormitory that was closed years ago. He hears feet, doors and drawers, he sees light; whom he catches he puts to bed.
// What keeps still, low and dark he takes for furniture, and falls over it.

const V = new THREE.Vector3();
/** So many seconds after he has noticed something he takes nobody, however near they are: everybody gets a warning. */
const WARNS = 2.2;

export interface Mind {
  /** Something can be heard, or a light be seen, so many metres far. */
  hears(at: Vec, metres: number, light?: boolean): void;
  /** What goes on in the night, to be stopped when it is over. */
  runs: { stop(): void }[];
}

/** How many more than one he has to look after: the more they are, the less peace he gives. */
const more = (g: Game) => g.players.length - 1;
/** The night gets worse: 0 when he gets up, 1 in the last minute. */
const late = (g: Game) => Math.max(0, Math.min(1, (g.time - 20) / (MIDNIGHT - 80)));
/** How much keener he is when there are several to look after, and when a player has asked for it. For a while after he has put somebody to bed he is content, and dull. */
const keen = (g: Game, s: Night) => (g.time < s.dull ? 0.55 : 1) * g.tune.ears * (1 + more(g) * 0.15) * ({ deep: 0.7, usual: 1, light: 1.35 }[g.choices.sleep] ?? 1);

/** His ears and eyes, in every step: what each of them does, and whether he has somebody by the ear. */
export function senses(g: Game, s: Night, mind: Mind): void {
  const pym = s.pym; if (s.mode === 'bed' || s.caught) return;
  for (const p of g.players) {
    if (!up(s, p)) continue;
    const q = s.guests[p.n - 1], d = apart(p.position, pym.position), sees = d < 14 && g.world.sees(pym.joint('head').getWorldPosition(V), p.head, [pym, p.person]);
    const steps = p.speed > 3 ? 9 : p.speed > 0.4 ? (p.crouching ? 0.9 : 3.2) : 0, still = p.crouching && !p.torch.on && p.speed < 0.4;
    const front = Math.cos(pym.heading * Math.PI / 180 - Math.atan2(p.position.x - pym.position.x, pym.position.z - p.position.z));      // 1: right before him, -1: behind his back
    if (s.mode === 'comes' && d < 9 && !q.warned) { q.warned = true; p.ui.banner(p.torch.on ? 'HE SEES YOUR LIGHT - PUT IT OUT, KEEP LOW' : 'HE HEARS YOU - KEEP LOW, KEEP STILL', { seconds: 5 }); p.ui.tell('{light} torch. {crouch} keep low', { seconds: 3 }); }
    if (still && d < 0.85 && front > 0.2 && g.time > s.bump) { s.bump = g.time + 5; s.over = p; s.alert = null; s.news++; continue; }
    if (g.time > s.since + 0.9) {
      if (steps) mind.hears(p.position, sees ? steps : steps * 0.7);
      if (p.torch.on && sees && d < g.tune.eyes * (g.time < s.dull ? 0.55 : 1) && (d < 2.5 || front > 0.1)) mind.hears(p.position, 99, true);                            // not behind his back
    }
    if (still || g.time < q.free || !sees) continue;
    const why: Why | null = d < 1.15 && p.torch.on ? 'light' : d < 1.15 && p.speed > 0.4 ? 'feet' : d < 0.72 ? 'way' : null;
    if (why && (why === 'way' || g.time > s.first + WARNS)) { q.why = why; s.caught = p; s.news++; return; }
  }
}

/** What somebody carries lies on the floor, for the others: he sleeps, or has left. */
export function drop(g: Game, s: Night, p: Player, at: Vec): void {
  for (const t of s.things) if (t.by === p.n) { t.by = 0; t.object.visible = true; g.world.add(t.object, { at: [at.x, at.y, at.z], solid: false }); }
}

/** Where he is, as one says it to somebody who stands there. */
export function whereabouts(s: Night, p: Player): string {
  const a = s.pym.position, b = p.position; if (a.y - b.y > 1.5) return 'Upstairs'; if (b.y - a.y > 1.5) return 'Downstairs';
  const room = s.home.roomAt(a); if (room !== s.home.roomAt(b)) return ROOMS[room ?? 'hallway'] ?? 'Next door';
  return ahead(p.heading).dot(V.copy(a).sub(b)) < 0 ? 'Behind you' : 'In here';
}

/** Gives him his night. `own`: the candles on the floors and the flame in his hand; `beds`: where he puts people. */
export function sleepwalker(g: Game, s: Night, own: { stubs: { at: Vec }[]; candle: Lamp[] }, beds: readonly string[]): Mind {
  const { home, pym } = s, runs: Mind['runs'] = [], bags = new Map<readonly string[], string[]>();
  const next = (list: readonly string[]) => { let bag = bags.get(list); if (!bag?.length) bags.set(list, bag = g.rng.shuffle([...list])); return bag.pop()!; };   // each once before one comes again
  const hears = (at: Vec, metres: number, light = false) => {
    if (!s.dark || s.mode === 'sleeps' || apart(at, pym.position) > metres * (light ? 1 : keen(g, s))) return;
    if (s.mode !== 'comes' && g.time > s.since + 3) s.first = g.time;
    s.alert = { at: at.clone(), light }; s.heard = at.clone(); s.news++; s.since = g.time;
  };
  const called = () => s.alert || s.caught || s.over;

  /** Goes there, keys jingling, until something else calls him, and blows out what burns on his way. */
  const walk = function* (to: Vec, speed: number, near = 0.5) {
    const news = s.news, way = pym.goTo(to, { speed, near }); let keys = g.time + 0.8, held = 0;
    yield () => {
      if (g.time > keys) { keys = g.time + g.rng.range(1.6, 3); if (g.rng.chance(0.25)) g.sound.play('creak_floor', { at: pym, gain: 2.5 }); else g.sound.play('keys_jingle', { at: pym, gain: 1.9 }); }
      own.stubs.forEach((c, i) => {
        if (!s.candles[i] || apart(c.at, pym.position) > 1.5) return;
        s.candles[i] = false; g.sound.play('blow', { at: pym, gain: 2 }); if (s.candles.filter((lit) => !lit).length === 2) pym.say(WORDS.candle);
      });
      held = pym.speed < 0.15 && to.distanceTo(pym.position) > near + 0.5 ? held + 1 / 60 : 0;                             // no way: somebody sits in the door he wants to go through
      if (held > 2.2) { held = 0; const by = g.players.filter((p) => up(s, p) && apart(p.position, pym.position) < 4).sort((x, y) => apart(x.position, pym.position) - apart(y.position, pym.position))[0]; if (by) { if (by.crouching) s.over = by; else { s.guests[by.n - 1].why = 'way'; s.caught = by; } s.news++; } }
      return way.done || s.news !== news;
    };
  };
  const wait = function* (seconds: number) { const news = s.news, until = g.time + seconds; yield () => g.time > until || s.news !== news; };

  let talk = 0, fell = -99;
  const mumble = () => {                                                       // as often as not where he has put something
    if (g.time < talk) return; talk = g.time + g.rng.range(8, 13);
    const left = s.things.filter((t) => !t.found); if (!left.length || g.rng.chance(0.3)) { pym.say(next(WORDS.round)); return; }
    const t = g.rng.pick(left), kind = KINDS[s.spots[t.spot].kind]; pym.say(kind.hint);
    if (!s.told.includes(t.spot)) { s.told.push(t.spot); for (const p of g.players) if (up(s, p)) p.ui.tell('{notes} the plan of the house'); }          // there it has a question mark now, and there may be two cabinets of that kind
  };

  /** Follows what he has heard, stops a step before it and listens. Whoever keeps still is then a step away from him. */
  const follow = function* (a: { at: Vec; light: boolean }) {
    s.alert = null; s.mode = 'comes'; pym.stop(); pym.lookAt([a.at.x, a.at.y + 1.4, a.at.z]); const fresh = g.time < s.first + 0.3; yield 0.35;
    if (fresh || g.time > talk - 4) { pym.say(a.light ? next(WORDS.light) : next(WORDS.noise)); talk = g.time + 9; }
    if (fresh) yield 0.9;                                                      // he stands, and has to think: time enough to put the light out
    pym.gait('monster'); yield* walk(a.at, g.tune.pace * (0.92 + 0.2 * late(g)) * (1 + more(g) * 0.07) * (apart(a.at, pym.position) < 4.5 ? 1.35 : 1), 1); if (called()) return;
    pym.act('look_around'); yield* wait(2.2); if (called()) return;
    pym.gait('slippers'); pym.lookAt(null); pym.say(next(WORDS.nothing)); s.rest = true;
  };

  /** Falls over somebody who crouches in his way, lands on the other side of him, and blames the furniture. */
  const fall = function* (p: Player) {
    s.over = null; s.mode = 'busy';
    if (p.position.distanceTo(pym.position) > 0.95) { const near = pym.goTo(p.position.clone(), { speed: 1, near: 0.7 }), until = g.time + 3; yield () => near.done || g.time > until || p.position.distanceTo(pym.position) < 0.9; }
    if (!up(s, p) || p.position.distanceTo(pym.position) > 1.3) return;
    const way = p.position.clone().sub(pym.position).setY(0).normalize(), beyond = g.world.ray(V.copy(p.position).setY(p.position.y + 0.5), way, 3, { people: false })?.distance ?? 3;
    g.log('falls over', p.n); pym.stop(); pym.gait('slippers'); pym.lookAt(null); p.cam.shake(0.9); p.input.rumble({ strong: 0.7, weak: 0.5, seconds: 0.25 });
    if (beyond > 2) { pym.heading = Math.atan2(way.x, -way.z) * 180 / Math.PI; yield pym.act('trip'); }
    else {                                                                     // no room to fall: he rolls over him, and each is where the other was
      const mine = pym.position.clone(), his = p.position.clone(); yield 0.25; g.sound.play('body_fall', { at: his }); p.cam.glitch(0.8, 0.35); p.cam.cut(() => p.warp([mine.x, mine.y, mine.z])); pym.position.copy(his); yield 0.4;
    }
    if (g.time > fell + 12) yield pym.say(next(WORDS.bumped)); fell = g.time; s.bump = g.time + 2.5; s.rest = true;
  };

  /** Takes somebody by the ear, tucks him in, and goes. The camera lies on the pillow. */
  const tuck = function* (p: Player) {
    const q = s.guests[p.n - 1], low = p.crouching; s.mode = 'bed'; q.naps++; q.bed = 1; q.at = null; p.frozen = true; g.log('caught', p.n, q.naps, q.why);
    pym.stop(); pym.gait('slippers'); pym.lookAt(p); pym.face(p); p.torch.on = false; p.ui.banner(null); p.cam.shake(0.7); g.sound.play('gasp', { at: p });
    yield [pym.say(next(WORDS.caught[q.why])), 1.4];
    const bed = beds.find((b) => !s.guests.some((o) => o.bedroom === b)) ?? beds[0], at = home.spots[bed], room = home.roomAt(at)!, beside = home.rooms[room].at.clone().sub(at).setY(0).normalize().multiplyScalar(1.05).add(at);
    q.bedroom = bed; q.at = at.clone(); pym.position.copy(beside);
    const head = at.clone().multiplyScalar(2).sub(beside).lerp(at, 0.68);                                           // his own head lies behind the lens, not before it
    p.cam.cut(() => { p.walk({ at: [head.x, at.y - 0.72, head.z], facing: beside }); p.limits({ stay: true }); p.cam.tripod([at.x, at.y + 0.98, at.z], pym); });
    pym.face(at); pym.lookAt([at.x, at.y + 0.9, at.z]); yield 0.4; pym.act('hush');
    if (q.naps < NAPS) { yield pym.say(next(WORDS.bed)); p.ui.tell(low && q.why === 'feet' ? 'Torch off: {light}. Keep low: {crouch}. Keep still.' : WHY[q.why], { seconds: 5 }); yield 0.6; q.bed = 2; }          // he stays held until he gets up: else "Open the drawer", of the table beside the bed, is written over "Get up"
    else {
      yield pym.say('Fast asleep at last. Good boy.'); yield 0.6; q.bed = 3; g.log('asleep', p.n);
      drop(g, s, p, beside);
      g.sound.play('blow', { at: pym, gain: 1.4 }); yield 0.2; s.flame = false; for (const l of own.candle) l.on = false; yield 1.4;
      if (g.players.length > 1) p.ui.goal('Fast asleep. A friend can wake you'); p.frozen = false; g.out(p, 'asleep');
    }
    s.caught = null; s.alert = null; s.dull = g.time + 16 / (1 + more(g) * 0.7); pym.lookAt(null);
    const away = Object.values(home.rooms).filter((r) => Math.abs(r.at.y - at.y) < 1 && r.name !== room).sort((a, b) => Number(b.name === 'landing') - Number(a.name === 'landing'))[0] ?? home.rooms[room];
    yield* walk(away.at, 0.95); s.rest = true;
  };

  /** Somebody is on the telephone, or the radio is on. */
  const answer = function* (call: string) {
    const thing = call === 'phone' ? s.phone : s.radio, at = thing.getWorldPosition(new THREE.Vector3()); s.mode = 'busy'; pym.gait('slippers');
    yield* walk(at, 1.2, 0.8); if (called()) return; s.call = ''; pym.lookAt(at);
    if (call === 'radio') { s.music = false; g.sound.play('tv_switch', { at: s.radio }); pym.say(WORDS.radio_off); g.log('radio off'); yield 2; }
    else if (s.rings) { s.rings = false; g.log('he answers the phone'); yield 0.4; for (const line of WORDS.phone) { yield pym.say(line); yield 0.9; } }
    pym.lookAt(null);
  };

  /** From room to room, first upstairs, where one hears him before one meets him; then now near one of them, now anywhere; and when he has found nobody, first to the other end of the house. */
  const round = function* () {
    s.mode = 'round'; const awake = g.players.filter((p) => up(s, p)), who = awake.length ? g.rng.pick(awake).position : pym.position;
    const rooms = Object.values(home.rooms).filter((r) => r.type !== 'garage' && (g.time > 42 || r.at.y > 2)).sort((a, b) => apart(a.at, who) - apart(b.at, who));
    const rest = s.rest, room = rest ? rooms[rooms.length - 1 - g.rng.int(0, 2)] : g.rng.chance(g.tune.near * (1 + more(g) * 0.5) * (0.3 + 1.2 * late(g))) ? rooms[g.rng.int(0, 2)] : g.rng.pick(rooms); s.rest = false;
    mumble(); yield* walk(room.at, rest ? 1.1 : 0.85); if (called()) return; mumble();
    pym.act(g.rng.pick(['look_around_low', 'scratch_head', 'yawn', 'listen_at_door'])); yield* wait(rest ? g.rng.range(9, 16) * (1.15 - 0.8 * late(g)) / (1 + more(g) * 0.7) : g.rng.range(1.5, 4));   // there he counts his beds, and everybody has a moment's peace
  };

  runs.push(g.run(function* () {
    yield () => s.dark;
    if (s.mode === 'sleeps') { yield 8; g.sound.play('creak_floor', { at: pym, gain: 2 }); yield 1.5; s.flame = true; s.mode = 'round'; pym.gait('slippers'); yield pym.say('Lights out, gentlemen. Lights out.'); talk = g.time + 4; }
    for (;;) { if (s.caught) yield* tuck(s.caught); else if (s.over) yield* fall(s.over); else if (s.alert) yield* follow(s.alert); else if (s.call) yield* answer(s.call); else yield* round(); }
  }));
  return { hears, runs };
}
