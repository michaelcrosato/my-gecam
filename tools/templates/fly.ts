import { game } from 'gecam';

/** A mail plane in the mountains, filmed from behind the pilot: three strips, less and less weather. */
export default game({
  title: 'MOUNTAIN MAIL',
  subtitle: 'Alaska, 1988',
  camera: 'film16color', date: '1988-10-14 17:20', where: [61, -153], weather: 'broken', controls: 'fly',
  help: ['Land, let the mail be unloaded, take off again.', 'Slow down before the strip: 75 mph on the dial over the fence.'],

  build(g) {
    const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips, start = home.route.at(20);
    const plane = g.vehicles.add('bush_plane', { at: start.point, facing: start.heading });
    g.player.fly(plane);
    g.cam.mount(plane, 'shoulder');
    g.sky.wind.speed = 5;
    const s = { plane, stops, next: 0, wait: 0 };
    g.ui.goal(`${stops[0].name}, ${stops[0].hint}`);
    g.run(function* () { yield () => s.next === 1; yield g.sky.change('overcast', 90); yield () => s.next === 2; yield g.sky.change('snow', 60); });
    return s;
  },

  update(g, s, dt) {
    const p: any = s.plane, stop = s.stops[s.next];
    if (p.wrecked) return g.end({ won: false, title: 'THEY FOUND THE CAMERA', lines: [`${s.next} of ${s.stops.length} delivered`] });
    if (p.fuel <= 0 && p.onGround && p.speed < 1) return g.end({ won: false, title: 'OUT OF FUEL' });
    s.wait = p.onGround && p.speed < 1 && p.position.distanceTo(stop.position) < stop.length ? s.wait + dt : 0;
    if (s.wait > 3) { s.wait = 0; s.next++; g.log('delivered', s.next); if (s.next === s.stops.length) return g.end({ won: true, title: 'ALL THE MAIL' }); g.ui.goal(`${s.stops[s.next].name}, ${s.stops[s.next].hint}`); }
  },

  autopilot(g, s, pad) { pad.land(s.stops[s.next].route); },
});
