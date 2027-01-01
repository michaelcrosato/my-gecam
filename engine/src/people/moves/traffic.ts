import { type HandKey, set } from './kinds.ts';

const by = (out: number, up: number, ahead: number): { off: [number, number, number] } => ({ off: [out, up, ahead] }), CAR = "joe.ride(car, 'driver', { climbs: false }); yield 0.6; ", s = (t: number): number => +t.toFixed(3);
/** One beat of what comes out of the radio: 112 a minute. */ const B = 60 / 112;
/** Both hands play on the rim: at these beats. */ const RIGHT = [8, 9, 9.5, 10, 11, 12, 13, 13.5, 14, 15], LEFT = [8.5, 9.25, 10.5, 11.5, 12.5, 13.25, 14.5, 15.25, 15.5];
/** Before each hit the hand comes up. */
const hits = (at: readonly number[]): HandKey[] => at.flatMap((n) => [[s(n * B - 0.13), 'rim', 'flat', by(0.02, 0.085, -0.05)], [s(n * B), 'rim', 'flat']] as HandKey[]);
/** The head goes down with every beat and up behind it, two to this side, two to the other. */
const nods = (from: number, to: number): [number, number, number][] => Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((n) => [[s(n * B), 12, n % 4 < 2 ? 6 : -6], [s((n + 0.5) * B), -3, n % 4 < 2 ? 6 : -6]] as [number, number, number][]);
/** Both fists up before the wheel, a little higher every time. */ const FISTS = [0.3, 0.76, 1.2] as const, beats = (late: number): HandKey[] => FISTS.flatMap((t, i) => [[t + late, [-0.02, 0.2 + i * 0.05, 0.56], 'fist'], [t + 0.22 + late, 'rim', 'fist']] as HandKey[]);
const WHAT = { palm: [0.1, 1, -0.2], fingers: [0.3, 0.35, 0.9] } as const;

/** What drivers do while nothing moves. By keys, over somebody who sits at the wheel of any car: hands come off it and are back on it as he held it before. */
/** Two wires between the fingertips, low under a dashboard. */
const WIRE = { fingers: [-0.55, -0.1, 0.83], palm: [-0.5, -0.8, -0.3], elbow: [0.6, -0.75, -0.2] } as const, WIRES = { fingers: [-0.6, 0.15, 0.78], palm: [-0.75, -0.35, -0.55], elbow: [0.6, -0.75, -0.2] } as const;
export const TRAFFIC = set('cars', {
  drum_on_wheel: { upper: true, loops: true, needs: 'car', about: 'waits at the wheel: the fingers drum on the rim, then both hands play along with the radio', also: 'steering wheel driver traffic jam stuck bored impatient red light music rhythm beat song nod', code: `${CAR}yield joe.act('drum_on_wheel', { seconds: 11 })`, before: 'drive', after: 'road_rage drive',
    sounds: [...[1, 2, 3, 4, 5, 6].flatMap((n) => [[s(n * B + 0.03), 'tap_nail', 0.12], [s(n * B + 0.2), 'tap_nail', 0.16]] as [number, string, number][]), ...[...RIGHT, ...LEFT].map((n) => [s(n * B), 'pat', 0.4] as [number, string, number])],
    keys: { seconds: s(19 * B), round: [s(B), s(17 * B)], taps: [[s(B), s(7.6 * B), 'right', 1.87]],
      right: [[s(0.6 * B), null], [s(B), 'rim', 'rest'], [s(7.4 * B), 'rim', 'rest'], ...hits(RIGHT), [s(15.6 * B), [0.5, 0.36, 0.62], 'open'], [s(16 * B), [0.55, 0.18, 0.7], 'open'], [s(17 * B), 'rim', 'rest'], [s(17.4 * B), 'rim', 'rest'], [s(18.6 * B), null]], left: [[s(7 * B), null], ...hits(LEFT), [s(16.6 * B), null]],
      head: [[0, 0], [s(1.2 * B), 2, -4], [s(2.4 * B), 0, 34], [s(4 * B), 2, 36], [s(5 * B), -6, -4], [s(6.4 * B), 4, -30], [s(7.4 * B), 2, -4], ...nods(8, 15), [s(16 * B), -8, -16], [s(17 * B), 2, -4], [s(19 * B), 0]], trunk: [[s(7.4 * B), 0], [s(8 * B), 5], [s(12 * B), 7, 0, 3], [s(15 * B), 6, 0, -3], [s(16 * B), -4], [s(17 * B), 0]] } },
  hotwire: { upper: true, loops: true, needs: 'car', about: 'bends down under the dashboard, twists two wires together and strikes a third against them, looks up through the windscreen, and down again', also: 'hot-wire steal stolen car thief theft ignition no key cables start engine joyride getaway short circuit sparks', code: `${CAR}yield joe.act('hotwire', { seconds: 10 })`, before: 'get_in', after: 'drive',
    keys: { seconds: 11.2, round: [1.6, 9.8], right: [[0.4, null], [1.4, [-0.1, -0.5, 0.56], 'pinch', WIRE], [2, [-0.12, -0.48, 0.58], 'pinch', WIRES], [2.4, [-0.1, -0.5, 0.56], 'pinch', WIRE], [2.8, [-0.12, -0.48, 0.58], 'pinch', WIRES], [3.3, [-0.02, -0.47, 0.52], 'pinch', WIRE], ...[3.6, 4, 4.4].flatMap((t) => [[t, [-0.12, -0.5, 0.58], 'pinch', WIRE], [s(t + 0.16), [-0.05, -0.48, 0.54], 'pinch', WIRE]] as const), [6.9, [-0.05, -0.48, 0.54], 'pinch', WIRE], ...[7.4, 7.8, 8.2, 8.6].flatMap((t) => [[t, [-0.12, -0.5, 0.58], 'pinch', WIRE], [s(t + 0.16), [-0.05, -0.48, 0.54], 'pinch', WIRE]] as const), [9.8, [-0.1, -0.5, 0.56], 'pinch', WIRE], [11, null]],
      left: [[0.5, null], [1.5, [-0.12, -0.52, 0.56], 'pinch', WIRE], [2.2, [-0.1, -0.5, 0.57], 'pinch', WIRES], [2.7, [-0.12, -0.52, 0.56], 'pinch', WIRE], [9.8, [-0.12, -0.52, 0.56], 'pinch', WIRE], [10.9, null]],
      trunk: [[0.4, 0], [1.5, 25, 3, -3], [4.8, 27, 3, -4], [5.4, 14], [6.4, 14], [7.1, 26, 3, -3], [9.8, 25, 3, -3], [11, 0]], head: [[0.4, 0], [1.5, 22, -5], [4.8, 25, -7], [5.3, -10, 30], [5.8, -9, 26], [6.3, -8, -34], [6.6, -6, -30], [7.2, 24, -5], [9.8, 22, -5], [11, 0]] }, sounds: [['electric_arc', 3.62, 4.02, 4.42, 7.42, 7.82, 8.22, 8.62]] },
  road_rage: { upper: true, needs: 'car', mood: 'angry', works: [[1.85, 1, 1.35]], about: 'beats on the wheel with both fists, leans on the horn, shakes a fist and points at the other driver', also: 'steering wheel horn honk angry furious rage traffic jam idiot shout swear temper cut off', code: `${CAR}yield joe.act('road_rage')`, before: 'drum_on_wheel drive', after: 'sigh drive',
    sounds: [...FISTS.flatMap((t) => [[t + 0.22, 'thump', 0.7], [t + 0.12, 'effort', 0.7]] as [number, string, number][]), [3.55, 'effort', 0.8]],
    keys: { seconds: 8.2,
      right: [...beats(0), [1.84, 'hub', 'flat'], [3.2, 'hub', 'flat'], [3.65, [0.4, 0.28, 0.62], 'open', WHAT], [4.5, [0.44, 0.24, 0.6], 'open', WHAT], ...[5, 5.4, 5.8].flatMap((t) => [[t, [0.1, 0.24, 0.85], 'point'], [t + 0.2, [0.1, 0.1, 0.88], 'point']] as HandKey[]), [6.9, null]],
      left: [...beats(0.02), ...[2.05, 2.41, 2.77].flatMap((t) => [[t, [-0.04, 0.46, 0.56], 'fist'], [t + 0.18, [-0.04, 0.3, 0.68], 'fist']] as HandKey[]), [3.68, [0.04, 0.3, 0.6], 'open', WHAT], [4.55, [0.05, 0.26, 0.6], 'open', WHAT], [5.3, null]],
      trunk: [[0.05, 0], [0.3, -5], [0.52, 9], [0.76, -2], [0.98, 10], [1.2, -3], [1.42, 12], [1.9, 14], [3.2, 13], [3.65, -4], [4.5, -2], [5, 11], [6, 9], [7.4, 0]],
      head: [[0.05, 0], [0.3, -8], [0.52, 10], [0.76, -8], [0.98, 10], [1.2, -10], [1.42, 12], [1.9, -10, 8], [2.4, -12, -6], [3.2, -10, 8], [3.65, -14, 14], [4.1, -10, -10], [4.5, -12, 12], [5, -6, 0], [6, -4, 0], [6.5, 6, 16], [6.9, 6, -16], [7.3, 6, 10], [8, 0, 0]] } },
});
