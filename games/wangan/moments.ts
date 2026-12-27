import type { Challenge, Game, Pad } from 'gecam';
import type { Night } from './night.ts';

/** Out of the night and into the middle of something: everybody is where it begins, and nobody says a word. */
const quiet = (s: Night, fn: () => void, shows: Night['shows'] = null) => { s.script = false; s.shows = shows; fn(); };
/** The gap, metres still to go, seconds, or how many: what stands at the top of the picture meanwhile. */
const gap = (s: Night): Night['shows'] => ({ what: 'gap', now: s.gap, of: 0 }), go = (metres: () => number): Night['shows'] => ({ what: 'go', now: metres, of: 0 }), held = (g: Game, of: number): Night['shows'] => ({ what: 'seconds', now: () => Math.min(of, g.time), of });
/** He has touched somebody, or the wall harder than one shrugs off. */
const down = (s: Night, wall = 7) => s.hit > wall || s.phase === 'over';
const lane = (s: Night, n: number) => s.road.lane(n), side = (s: Night, c: { position: any }) => s.route.nearest(c.position).side;
/** The autopilot keeps to a place of its own across the road instead of the best one. */
const at = (s: Night, pad: Pad, x: number, kmh = 320) => { (s.car as any).orders = { side: x }; pad.drive(s.route, { kmh, skill: 0.96 }); };
/** Metres he still has to go to be past all of these, 0 once he is. */
const left = (s: Night, all: readonly { position: any }[]) => Math.min(0, ...all.map((t) => s.between(s.car, t) - 7));

/** Stretches of the night with a goal of their own. */
export const moments: Record<string, Challenge<any>> = {
  flash: {
    kind: 'moment', seconds: 10, verb: 'catch', goal: 'Close up behind Midori and flash your lights at her', label: 'metres', target: 100, args: { duel: '0' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: -190, kmh: 185, his: 138, on: 3140 }); g.ui.tell('At 90 metres flash your lights: {headlights}', { seconds: 10 }); }, gap(s)),      // who has never played must know with which button, and has ten seconds
    watch: (_g, s: Night) => (s.phase === 'duel' ? 100 : Math.max(0, Math.min(99, Math.round(190 + s.gap())))),
  },
  ahead: {
    kind: 'moment', seconds: 12, verb: 'race', goal: 'Side by side into the bend. Get 10 metres clear', label: 'metres', target: 10, args: { duel: '0' },
    set: (_g, s: Night) => quiet(s, () => { s.place({ gap: 0, kmh: 215, his: 215, on: 1990, duel: true, lanes: 0 }); s.flow?.stop(); s.others([[440, 0, 92]]); }, gap(s)),      // somebody slow in her lane, nobody in his: he only has to hold it in the bend
    watch: (_g, s: Night) => ({ score: Math.max(0, Math.min(10, Math.round(s.gap()))), lost: down(s) }),
  },
  lorries: {
    kind: 'moment', seconds: 14, verb: 'dodge', goal: 'Two lorries, then two more. Find the free lane twice', label: 'metres', target: 420, args: { duel: '0', traffic: '0.3' },
    set: (_g, s: Night) => quiet(s, () => { s.place({ gap: 40, kmh: 205, his: 200, on: 1060, duel: true }); const from = s.along(s.car); s.wall(from + 190, [0, 1]); s.wall(from + 400, [1, 2]); }, go(() => -left(s, s.lorries))),
    watch: (_g, s: Night) => ({ score: Math.max(0, Math.round(420 + left(s, s.lorries))), lost: down(s) }),
  },
  'three-abreast': {
    kind: 'moment', seconds: 14, verb: 'escape', goal: 'Three lorries abreast. Take the lane that opens', label: 'metres', target: 300, args: { duel: '0', traffic: '0.3' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: 2, kmh: 190, his: 185, on: 3140, duel: true, lanes: 0 }); const from = s.along(s.car); g.run(() => s.block(from + 270, false)); }, go(() => -left(s, s.lorries))),
    watch: (_g, s: Night) => ({ score: Math.max(0, Math.round(300 + left(s, s.lorries))), lost: down(s) }),
  },
  mirror: {
    kind: 'moment', seconds: 10, verb: 'block', goal: 'Watch your mirror and keep the black car behind you', lasts: true, args: { duel: '2' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: 26, kmh: 226, his: 242, on: 900, duel: true }); s.rival.lights = 'high'; s.rival.driver = g.vehicles.follow(s.route, { kmh: 340, skill: 0.94, duel: s.car, ahead: 60, help: 0.2 }); s.lets = null; }, held(g, 10)),
    watch: (_g, s: Night) => ({ score: 0, lost: down(s) || s.gap() < 1 }),
    autopilot: (_g, s: Night, pad) => at(s, pad, Math.max(lane(s, 0), Math.min(lane(s, 2), side(s, s.rival)))),
  },
  patrol: {
    kind: 'moment', seconds: 12, verb: 'escape', goal: 'A patrol car behind you. Never drop below 100 km/h', lasts: true, args: { duel: '2' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: -90, kmh: 150, his: 210, on: 940, duel: true, lanes: 0 }); s.hunt(15, 1.2, 9); s.others([[100, 1, 84], [152, 2, 88], [204, 0, 84], [262, 1, 86], [322, 2, 90]]); }, held(g, 12)),
    watch: (_g, s: Night) => ({ score: 0, lost: down(s, 4) || s.result !== null || s.car.kmh < 100 }),
  },
  'lights-out': {
    kind: 'moment', seconds: 14, verb: 'find', goal: 'The black car has no lights on. Find it and get past it', label: 'metres', target: 80, args: { duel: '2' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: -80, kmh: 215, his: 192, on: 250, duel: true, lane: 2 }); s.rival.lights = 'off'; s.rival.driver = g.vehicles.follow(s.route, { kmh: 194, skill: 0.9 }); s.lets = null; s.flow?.stop(); s.others([[175, 2, 112], [380, 0, 104]]); }, gap(s)),      // his own lane is about to end behind somebody; the dark one has the middle
    watch: (_g, s: Night) => { s.rival.lights = 'off'; return { score: Math.max(0, Math.round(80 * Math.min(1, (80 + s.gap()) / 85))), lost: down(s) }; },
  },
  slipstream: {                                             // nobody else on this side of the road: with somebody in front of her and you at her side she would have to brake, and hard
    kind: 'moment', seconds: 15, verb: 'steer', goal: 'Get close behind her and stay there for four seconds', label: 'seconds', target: 4, args: { duel: '0', traffic: '0' },
    set: (g, s: Night) => quiet(s, () => { s.place({ gap: -44, kmh: 218, his: 212, on: 1060, duel: true, lane: 0, lanes: 2 }); s.rival.driver = g.vehicles.follow(s.route, { kmh: 224, skill: 0.9 }); s.lets = null; s.flow?.stop(); }, { what: 'seconds', now: () => Math.min(4, s.best), of: 4 }),
    watch: (_g, s: Night) => { if (s.gap() > -30 && s.gap() < -4 && Math.abs(side(s, s.car) - side(s, s.rival)) < 1.7) s.best += 1 / 60; return { score: Math.min(4, Math.floor(s.best * 10) / 10), lost: down(s) }; },
    autopilot: (_g, s: Night, pad) => { at(s, pad, side(s, s.rival)); const far = -s.gap() - 16, slower = s.rival.speed - s.car.speed; pad.set('throttle', Math.max(0, Math.min(1, 0.55 + far * 0.06 + slower * 0.25))); pad.set('brake', far + slower * 1.2 < -4 ? 0.5 : 0); },
  },
  'close-pass': {
    kind: 'moment', seconds: 13, verb: 'score', goal: 'Slip past three cars, less than a metre from each', label: 'close passes', target: 3, args: { duel: '0' },
    set: (_g, s: Night) => quiet(s, () => { s.place({ gap: -170, kmh: 200, his: 210, on: 3140, duel: true, lane: 2, lanes: 0 }); s.others([[115, 1, 88], [190, 1, 90], [265, 1, 88], [345, 1, 90], [430, 1, 88]]); }, { what: 'passes', now: () => s.close, of: 3 }),
    watch: (_g, s: Night) => ({ score: s.close, lost: down(s) }),
    autopilot: (_g, s: Night, pad) => at(s, pad, lane(s, 1) + 2.3),
  },

  midori: {
    kind: 'short', verb: 'race', goal: 'Beat Midori: get past and open the gap until it decides', label: 'per cent of the gap', target: 100, args: { duel: '0' },
    watch: (_g, s: Night) => duel(s),
  },
  'the-dentist': {
    kind: 'short', verb: 'race', goal: 'Beat the Dentist in the rain', label: 'per cent of the gap', target: 100, args: { duel: '1' },
    set: (_g, s: Night) => { s.place({ gap: -45, kmh: 185, his: 190, on: 2450, duel: true }); s.others([[150, 1, 88], [290, 0, 86], [420, 2, 92]]); },
    watch: (_g, s: Night) => duel(s),
  },
  'needle-work': {
    kind: 'short', seconds: 75, verb: 'score', goal: 'No rival, much traffic: slip past as closely as you dare', label: 'close passes', target: 4, most: true, args: { duel: '0', traffic: '1.6', alone: 'yes' },
    set: (_g, s: Night) => { s.shows = { what: 'passes', now: () => s.close, of: 4 }; },
    watch: (_g, s: Night) => ({ score: s.close, lost: s.phase === 'over' }),
    autopilot: (_g, s: Night, pad) => needle(s, pad),
  },
  // In the three long ones a crash costs a quarter of an hour, as a lost duel does, and the same duel begins again.
  'two-rivals': {
    kind: 'medium', verb: 'race', goal: 'Beat Midori and the Dentist before the light comes', label: 'rivals', target: 2, args: { duel: '0' }, set: (_g, s: Night) => { s.goesOn = true; },
    watch: (_g, s: Night) => ({ score: s.beaten, lost: s.phase === 'over' }),
  },
  'the-black-gt': {
    kind: 'medium', verb: 'race', goal: 'Three tries at the Black GT before the sun comes up', label: 'rivals', target: 1, args: { duel: '2' }, set: (_g, s: Night) => { s.goesOn = true; },
    watch: (_g, s: Night) => ({ score: s.beaten - 2, lost: s.phase === 'over' && s.beaten < 3 }),
  },
  'the-whole-night': {
    kind: 'long', verb: 'race', goal: 'Beat all three rivals before the sun comes up', label: 'rivals', target: 3, args: { duel: '0' }, set: (_g, s: Night) => { s.goesOn = true; },
    watch: (_g, s: Night) => ({ score: s.beaten, lost: s.phase === 'over' && s.beaten < 3 }),
  },
};

/** One duel, won or lost: how much of the gap that decides it he has had, at best. */
function duel(s: Night) {
  if (s.phase === 'duel') s.best = Math.max(s.best, Math.min(99, Math.round((s.gap() / s.limit()) * 100)));
  return { score: s.result?.won ? 100 : Math.max(0, s.best), lost: s.result?.won === false || s.phase === 'over' };
}
/** Past the next one in the way with a hand's breadth to spare, on the side where there is room; behind him if there is none. A lorry is wider. */
function needle(s: Night, pad: Pad): void {
  const cars = (s.flow?.cars ?? []).map((c) => ({ far: s.between(c as any, s.car), x: side(s, c as any), wide: c.id === 'truck_jp' ? 2.8 : 2.45 })).filter((c) => c.far > -4 && c.far < 190).sort((a, b) => a.far - b.far), here = side(s, s.car), beside = cars.find((c) => c.far < 7), next = cars.find((c) => c.far >= 7);
  if (!next) return void at(s, pad, beside ? here : lane(s, 1), 235);
  const room = (x: number) => x > lane(s, 0) - 1.1 && x < lane(s, 2) + 1.1 && !cars.some((c) => c !== next && Math.abs(c.far - next.far) < 45 && Math.abs(c.x - x) < c.wide - 0.2), free = [next.x + next.wide, next.x - next.wide].filter(room).sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
  // Not yet across while somebody is still beside him.
  const to = free[0] ?? here; at(s, pad, beside && Math.abs(to - beside.x) < beside.wide ? here : to, 235);
}
