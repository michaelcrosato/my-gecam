import { set } from './kinds.ts';

/** Work: tools, loads, yard and workshop. */
export const WORK = set('work', {
  work: { m: 'm_work_mid', loops: true, about: 'works with both hands at chest height: machine, shelf, engine', also: 'work working machine factory shelf assemble worker labor mechanic', code: "joe.act('work', { seconds: 9 })" },
  fix: { m: 'kneel_fix', from: 0.7, to: 4.5, loops: true, about: 'kneels and works on something on the ground', also: 'repair fix kneel mechanic wheel pipe plumber bomb defuse work on the ground', code: "joe.act('fix', { seconds: 8 })" },
  search: { m: 'search_ground', about: 'searches the ground, squats, picks about', also: 'search look for lost evidence clue ground forage tracks detective' },
  push: { m: 'push_loop', loops: true, about: 'pushes something heavy', also: 'push shove heavy cart crate car object move', needs: 'thing', code: "joe.act('push', { seconds: 6 })" },
  climb: { m: 'climb_1m', travels: true, about: 'gets up onto something 1 m high', also: 'climb up onto ledge wall mount crate loading dock', needs: 'thing' },
  ladder: { m: 'ladder_up_down', about: 'climbs a ladder and comes down again', also: 'ladder climb rungs roof up', needs: 'ladder' },
});
