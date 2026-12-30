import { set } from './kinds.ts';

/** Dancing, and what else happens in a bar. */
export const DANCE = set('dance', {
  dance: { m: 'm_dancing_neutral', f: 'f_dancing_neutral', loops: true, about: 'dances, calm', also: 'dance dancing party club disco music groove people', code: "joe.act('dance', { seconds: 10 })" },
  dance_wild: { m: 'm_dancing_silly', f: 'f_dancing_cool', loops: true, about: 'dances, showing off', also: 'dance dancing party club disco wild crazy show off people', code: "joe.act('dance_wild', { seconds: 10 })" },
});
