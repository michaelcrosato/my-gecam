import { game } from 'gecam';

/** A small airfield on a summer morning. */
export default game({
  title: 'FIELD 27', subtitle: 'Road test', camera: 'vhs', date: '1989-06-24 09:20', where: [40.2, -79.6], weather: 'broken', controls: 'walk', seed: 7,
  build(g) {
    const road = g.place.airfield({ seed: 7, heading: 90 });
    g.cam.tripod([road.spots.apron.x, road.spots.apron.y + 1.6, road.spots.apron.z], road.spots.hangar);
    return { road };
  },
  autopilot() {},
});
