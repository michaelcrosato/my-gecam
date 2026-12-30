import { set } from './kinds.ts';

/** Two people. The first one is told: `june.act('shake_hands', { with: walt })`; both go to their places, turn to each other and play together. */
export const TOGETHER = set('together', {
  hand_over: { about: 'hands something to somebody: hands meet, and it goes over', also: 'give hand over pass take receive deliver offer item object cup letter money another person', needs: 'partner thing', order: true, code: "june.hold('cup'); yield june.handTo(joe)", before: 'walk' },
  quarrel: { m: 'quarrel_a', about: 'two people quarrel, face to face', also: 'argue arguing fight couple two people arguing shouting dispute divorce row', needs: 'partner', code: "june.act('quarrel'); joe.act('quarrel_back')", after: 'walk_angry' },
  quarrel_back: { m: 'quarrel_b', about: 'the other half of quarrel', also: 'argue back answer', needs: 'partner', none: 'is seen together with quarrel' },
});
