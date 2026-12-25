import { game } from 'gecam';

/** The wood at night, filmed by somebody walking through it with a camcorder. wild/, fields/ and backdrops/ next to this file show the rest. */
export default game({
  title: 'LAB NATURE', camera: 'hi8', date: '1994-10-21 23:10', weather: 'clear', controls: 'walk',
  build(g) {
    const woods = g.place.forest({ size: 150, paths: [[[0, 45], [6, 5], [-20, -45]]], clearings: [{ at: [-20, -45], radius: 9 }], stream: true });
    g.player.walk({ at: woods.spots.path_start, facing: woods.spots.path_middle });
    g.player.torch.on = true;
    g.cam.held('hand');
    return { woods };
  },
  autopilot(g, s, pad) { pad.walkTo(s.woods.spots.clearing, { run: g.time > 14 && g.time < 20 }); },
});
