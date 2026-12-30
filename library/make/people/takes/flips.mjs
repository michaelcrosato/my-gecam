// Somebody upside down, or with his hands on the floor. The recorders have the hands of these people 5 to 15 cm in the ground or above it, and lose the markers of a leg that flies past: hands come to rest where they are put down, feet stay on the ground, and what twitches is smoothed.
import { Take, soften, track, rooted, floorHands, floorFeet, steady } from './take.mjs';
/** Which take, and what its hands need: nothing at all (null), or to be put on the floor. */
const LIST = { handstand: ['handstand', {}], cartwheel: ['cartwheel', {}], cartwheel_woman: ['cartwheel_woman', {}], handspring: ['handspring', {}], back_walkover: ['back_walkover', {}], sun_salutation: ['sun_salutation', {}], roll_backwards: ['roll_backwards', {}], gymnast: ['gymnast', {}], back_flip: ['new/h1_back_flip', null], front_flip: ['new/h1_front_flip', null], side_flip: ['new/h1_side_flip', null], roundoff_flip: ['new/h1_roundoff_flip', {}], slow_form: ['new/h1_slow_form', null], squat_jump: ['new/h1_squat_jump', {}], dive_roll: ['dive_roll', {}], wall_flip: ['new/h1_wall_flip', null] };
const LEG = (side) => [`${side}UpperLeg`, `${side}LowerLeg`, `${side}Foot`], ARM = (side) => [`${side}Shoulder`, `${side}UpperArm`, `${side}LowerArm`, `${side}Hand`];
function flip(k) {
  const [raw, o] = LIST[k]; let t = Take.open(raw); const from = t.c.source; if (o) t = floorHands(t, o); t = floorFeet(steady(t), k === 'dive_roll' ? { toes: 0.05, heel: 0.12 } : {}); if (/^dive_roll$|^gymnast$/.test(k)) t = rooted(t);
  if (k === 'gymnast') soften(t, ['leftUpperLeg', 'leftLowerLeg'], 1.2, 1.55, 3); if (k === 'cartwheel_woman') { soften(t, LEG('right'), 1.95, 2.45, 3); soften(t, LEG('left'), 1.45, 1.95, 3); } if (k === 'slow_form') soften(t, [...ARM('left'), ...ARM('right')], 0.2, t.seconds - 0.2, 3); // the arms of this one twitch, and it is the slowest thing there is
  if (k === 'dive_roll') { const d = track([[0, 0], [0.55, 0], [0.85, 0.06], [1.2, 0.06], [1.55, 0], [99, 0]]); t.each((i, s) => { t.sk.hips[1] -= d(s); t.sk.solve(); }); t = floorFeet(t, { toes: 0.03, heel: 0.09 }); soften(t, [...LEG('right'), 'hips', 'spine'], 0.9, 1.4, 4); } // his back is on the floor while he rolls, and not above it
  t.c.source = from; return t;
}
export const FLIPS = Object.fromEntries(Object.keys(LIST).map((k) => [k, () => flip(k)]));
