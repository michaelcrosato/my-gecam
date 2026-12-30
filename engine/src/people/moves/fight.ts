import { set } from './kinds.ts';

/** Blows, falls, and getting up again. */
export const FIGHT = set('fight', {
  punch: { m: 'punch_cross', about: 'throws one punch', also: 'punch hit cross strike fist fight boxer knock out' },
  jab: { m: 'punch_jab', about: 'throws one quick punch', also: 'jab punch quick hit strike fist' },
  fight: { m: 'punching', loops: true, about: 'throws a series of punches', also: 'fight fist fight brawl punch combo beat up attack', code: "joe.act('fight', { seconds: 6 })" },
  threaten: { m: 'threaten_raise', stays: true, from: 0.8, about: 'threatens with a raised thing', also: 'threaten attack raise weapon bat club bottle menace', needs: 'thing' },
  scratch: { m: 'zombie_scratch', about: 'lunges and scratches, as monsters do', also: 'monster zombie claw attack creature bite lunge swipe' },
  throw: { m: 'throw_overhand', about: 'throws something overhand', also: 'throw toss pitch hurl grenade ball stone rock baseball', needs: 'thing' },
  hit: { about: 'is hit: the head snaps back, or he folds over the belly', also: 'hurt damage hit reaction flinch punched shot pain', order: true, code: 'joe.hit(8, [0, 1.6, 2], [0, 1.65, 0.1]); yield 1.4; joe.hit(8, [0, 1.2, 2], [0, 1.1, 0.1])' },
  fall: { m: 'fall_back', travels: true, stays: true, about: 'slips, lands on the back and stays down', also: 'fall trip slip banana ice knocked down backwards stumble accident', after: 'get_up' },
  go_limp: { about: 'dies: the body falls as the ground lies', also: 'die death dead body collapse ragdoll killed corpse unconscious faint', order: true, code: 'joe.health = 0' },
  get_up: { m: 'getup_back', travels: true, about: 'gets up from lying on the back', also: 'stand up recover get back on your feet rise from the ground', code: "joe.act('fall'); yield 3; yield joe.act('get_up')", before: 'fall lie', after: 'dust_off' },
  get_up_front: { m: 'getup_front', travels: true, about: 'gets up from lying on the belly', also: 'stand up recover get back on your feet rise push up', code: "joe.act('prone'); yield 3; yield joe.act('get_up_front')", before: 'prone', after: 'dust_off' },
});
