import { game } from 'gecam';

/** Farm country on a summer evening, on foot. Try g.place.desert(), g.place.shore() or g.place.park() in its place. */
export default game({
  title: 'LAB FIELDS', camera: 'vhs', date: '1991-07-14 17:20', weather: 'broken', controls: 'walk',
  build(g) {
    const land = g.place.countryside({ size: 300 });
    g.player.walk({ at: land.spots.lane_start, facing: land.spots.lane_end });
    g.cam.held('hand');
    return { land };
  },
  autopilot(g, s, pad) { pad.walkTo(s.land.spots.farm, { near: 14 }); },
});
