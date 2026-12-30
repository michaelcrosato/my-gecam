import { set } from './kinds.ts';

/** Kitchen and housework: cooking, eating, drinking, cleaning. */
export const KITCHEN = set('kitchen', {
  drink: { m: 'm_drink_drinking', upper: true, loops: true, thing: 'can', about: 'drinks from a glass or can', also: 'drink sip beer soda cola glass water thirsty beverage', code: "joe.act('drink', { seconds: 9 })" },
});
