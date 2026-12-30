import { game } from 'gecam';
import { NEEDS } from './kit.ts';
import { lot, type SetName } from './lot.ts';

/** A walk over the empty lot: the place as its builders leave it in the evening. `--set only=house` builds one set, `--set at=bar_stools` begins at a spot. */
export default game({
  title: 'BACKLOT', subtitle: 'Canvasback Pictures, October 1993', camera: 'hi8', faces: 'shown', date: '1993-10-14 15:50', where: [35.2, -80.8], weather: 'clear', controls: 'walk', assets: NEEDS,
  help: ['Walk about. Film what you like.'],
  words: { brief: 'The back lot of an invented film studio in 1993. Dry humour. Signs in the world are pictures and stay as they are.', names: ['Canvasback Pictures', 'The Martini'] },
  *build(g) {
    const l = yield* lot(g, g.args.only ? { only: g.args.only.split('+') as SetName[] } : {}), s = g.args.at ? l.spots[g.args.at] : undefined, first = Object.values(l.sets)[0]!, from = s?.view ?? (g.args.only ? first.entry : l.start);
    g.player.walk({ at: from, facing: s?.look ?? (g.args.only ? first.facing : l.facing) }); g.cam.held('hand'); g.cam.stamp('camcorder'); g.sound.ambience('amb_city_day'); return l;
  },
  update() {},
  autopilot(g, l, pad) { const list = Object.values(l.spots), n = Math.floor(g.time / 6) % Math.max(1, list.length), s = list[n]; if (s && pad.walkTo(s.view, { near: 0.8 })) pad.lookAt(s.look); },
});
