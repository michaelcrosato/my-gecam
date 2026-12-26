import { game } from 'gecam';
import { moments } from './moments.ts';
import { drive, night, rules } from './night.ts';
import * as versus from './versus.ts';

/**
 * WANGAN 0:43. A lipstick camera beside the driver's head, one night on the bay route, sold on tape in car shops.
 * Three duels; the gap decides. The night itself is the number of tries: a lost duel costs a quarter of an hour, and at five it is light.
 */
export default game({
  title: 'WANGAN 0:43',
  subtitle: 'Tokyo, 1993. Three duels before dawn.',
  camera: 'hi8', style: 'race', date: '1993-08-07 00:43', where: [35.6, 139.8], weather: 'hazy', controls: 'drive', seed: 'each run',
  together: 'split-screen versus 2',
  help: [
    'Close up behind a rival and flash your lights with {headlights}. Get past, then pull away until the gap decides it.',
    'Hitting traffic costs speed and nerve. Slipping past it closely gives nerve back. Without nerve your foot lifts.',
    'A big crash ends the night. So does the sun: every lost duel costs a quarter of an hour.',
  ],
  words: {
    brief: 'A street-racing video as it was sold in Japanese car shops in 1993: loud capitals on the screen, dry humour in between. One night on the Wangan, the expressway round Tokyo Bay; "0:43" in the title is the time. The player drives and never speaks; a man or a woman, nobody says. '
      + 'Ogawa makes the video and talks over the radio from the car behind: excited, practical, in simple sentences. Midori is a young woman, quick and cheeky. The Dentist really is a dentist: exquisitely polite, he jokes about his insurance and his bedtime. The driver of the Black GT says almost nothing. The rivals know each other and respect a good driver. '
      + 'A "duel" is a race between two cars, decided by the gap between them. "Nerve" is the courage of the driver, shown in per cent. "On tape" means that somebody has at last been filmed. PS is horsepower and stays. Two can play against each other: they are called RED and BLUE, and Ogawa talks to both.',
    names: ['Wangan', 'Midori', 'Ogawa', 'Tokyo'],
    notes: { NERVE: 'how much courage the driver has left, in per cent', WIN: 'a duel was won', LOST: 'a duel was lost', 'TO THE RIVAL': 'below a distance: so far to the rival', YOU: "the player's car", SUNRISE: 'the night is over, and with it the game', SLIPSTREAM: 'he drives in the calm air behind another car' },
  },
  // with friends on 52in1, and on its title screen
  hub: {
    about: 'One night on the bay expressway, filmed from beside your head. Flash your lights at three rivals, get past them and open the gap before the sun comes up.',
    tags: ['arcade', 'story'], color: '#c22a24', goal: 'Beat three rivals before the sun comes up', covers: ['the dentist, in the rain', 'two lorries'],
  },
  // what decides how it feels, for whoever tries it out
  tune: {
    power: [1.95, 1.2, 2.8, 'Power of your car', 0.05], grip: [1.08, 0.7, 1.6, 'Grip of your car', 0.02], rivals: [1, 0.7, 1.3, 'Power of the rivals', 0.02],
    gap: [200, 80, 400, 'Metres that win a duel', 10], shrink: [1.7, 0, 5, 'Metres less each second', 0.1], traffic: [1, 0, 2.5, 'Traffic', 0.1],
    nerve: [1, 0, 2.5, 'What a blow costs', 0.1], brave: [0.07, 0, 0.3, 'What a close pass gives', 0.01], lost: [15, 0, 60, 'Minutes for a lost duel', 5],
  },
  // what helps the player, or does not: a page of the settings, kept between visits
  choices: {
    rivals: ['The rivals', { near: 'Wait for you', fair: 'Drive to win', hard: 'Show no mercy' }, 'fair', { live: true, hint: 'How close they stay, and how hard they drive.' }],
    line: ['Line on the road', { off: 'Off', on: 'On' }, 'off', { live: true, hint: 'Shows the way past the others, and turns red where one should brake.' }],
    gears: ['Gears', { auto: 'Automatic', hand: 'By hand' }, 'auto', { live: true, hint: 'By hand: the picture shows the gear, and it blinks when it is time for the next.' }],
    hands: ['Steering help', { much: 'Much', some: 'Some', none: 'None' }, 'much', { live: true, hint: 'How much the car catches a slide by itself.' }],
  },
  clips: {
    'flash your lights': { seconds: 15, from: { duel: 0 } },
    'the dentist, in the rain': { seconds: 14, from: { duel: 1 }, skip: 7 },
    'two lorries': { seconds: 11, challenge: 'lorries' },
    'the black gt': { seconds: 15, from: { duel: 2 }, skip: 8 },
    'on the way home': { seconds: 12, from: { duel: 3 } },
  },

  *build(g) {
    if (g.play.how === 'versus') return versus.build(g) as never;       // the other player is the rival
    return yield* night(g);
  },
  update(g, s, dt) { if (g.play.how === 'versus') versus.update(g, s as never, dt); else rules(g, s, dt); },
  autopilot(g, s, pad) { if (g.play.how === 'versus') versus.autopilot(g, s as never, pad); else drive(g, s, pad); },
  challenges: moments,
});
