import { set } from './kinds.ts';

/** Hundreds for the price of two: `g.people.crowd`. */
export const CROWD = set('crowd', {
  crowd_walk: { about: 'hundreds of people walk about, some in pairs, some with bags', also: 'crowd people street pedestrians busy city station mall passers-by extras', order: true, code: "g.people.crowd({ area: { from: [-9, -14], to: [9, -4] }, count: 60, doing: 'walk' })" },
  crowd_talk: { about: 'groups of people stand and talk', also: 'crowd people party groups chat gathering reception bystanders', order: true, code: "g.people.crowd({ area: { from: [-6, -10], to: [6, -4] }, count: 30, doing: 'stand' })" },
  crowd_cheer: { about: 'a crowd cheers', also: 'crowd concert stadium audience fans cheering applause sport party', order: true, code: "g.people.crowd({ area: { from: [-6, -10], to: [6, -4] }, count: 60, doing: 'cheer' })" },
  crowd_sit: { about: 'rows of people sit and watch', also: 'audience stadium spectators seats theatre cinema church watch', order: true, code: "g.people.crowd({ area: { from: [-6, -10], to: [6, -4] }, count: 40, doing: 'sit' })" },
  crowd_scatter: { about: 'a shot scatters a crowd: everybody runs', also: 'panic crowd run flee shot explosion chaos scatter terror', order: true, code: "g.people.crowd({ area: { from: [-6, -10], to: [6, -4] }, count: 60, doing: 'stand' }); yield 1.5; g.people.scatter([0, 0, -7])" },
});
