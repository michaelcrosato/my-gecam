import { set } from './kinds.ts';

/** Camp and wood, what lives there, and people with cameras. */
export const WILD = set('wild', {
  film: { m: 'film_camcorder', upper: true, loops: true, thing: 'camcorder', about: 'films with a camcorder', also: 'film video camera camcorder record camera man cameraman tourist home video', code: "joe.act('film', { seconds: 9 })" },
  take_picture: { m: 'm_take_picture', upper: true, thing: 'camera_35mm', about: 'takes a photograph', also: 'photo picture camera photographer tourist snapshot paparazzi taking photos' },
  stalk: { who: 'creature', about: 'something follows at a distance from trunk to trunk and stops when one looks', also: 'stalk monster creature hunt follow wood night bigfoot horror hide', needs: 'creature', order: true, code: 'creature.stalk(g.player, { patience: 0.7 })' },
  appear: { who: 'creature', about: 'stands half behind a trunk, looks, and is gone', also: 'appear bigfoot figure ghost sighting edge of the forest shadow monster watch', needs: 'creature', order: true, code: 'creature.appear({ from: 8, to: 20, every: 6 })' },
  zombie: { gait: 'zombie', m: 'walk_zombie', about: 'walks like the dead', also: 'zombie undead monster shamble horror living dead', code: "joe.gait('zombie'); joe.goTo([0, -3])", after: 'scratch' },
});
