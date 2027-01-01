import { game } from 'gecam';

/** A mail plane in the mountains, filmed from behind the pilot: three strips, less and less weather. */
export default game({
  title: 'MOUNTAIN MAIL',
  subtitle: 'Alaska, 1988',
  camera: 'film16color', date: '1988-10-14 17:20', where: [61, -153], weather: 'broken', controls: 'fly',
  help: ['The orange needle leads to the next strip: turn until it stands straight up.', 'Full {throttle+}, then pull {stick.back}. In line with the strip hold {throttle-} and let it sink.', 'Land, let the mail be unloaded, take off again.'],
  hub: { about: 'Mail for three mountain strips, and less weather at every one of them.' },
  words: {                             // for whoever translates it; the game itself is written in English
    brief: 'A quiet documentary film of 1988 about a mail pilot in the mountains of Alaska. Nobody speaks; the messages are what an experienced pilot beside the player would say, short and calm. A strip is a landing strip, a bar is a bank of gravel in a river.',
    names: ['Alaska'],                 // the names of the strips come along by themselves
  },

  build(g) {
    const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips, next = g.from?.next ?? 0; // after a loss: from the last strip reached
    const plane = g.vehicles.add('bush_plane', { at: next ? stops[next - 1] : home, thirst: 5 });
    g.player.fly(plane);
    g.cam.views(plane, ['shoulder', 'driver']);
    g.sky.wind.speed = 5;
    const s = { plane, stops, next, wait: 0, said: null as string | null };
    g.ui.goal(`${stops[next].name}, ${stops[next].hint}`); plane.homing = stops[next]; // the orange arrow leads there: onto the line of the strip, then down to it
    g.run(function* () { yield () => s.next >= 1; yield g.sky.change('overcast', 90); yield () => s.next >= 2; yield g.sky.change('snow', 60); });
    return s;
  },

  update(g, s, dt) {
    const p = s.plane, stop = s.stops[s.next];
    const way = p.approach!, word = way.say ?? (way.final && p.controls.throttle > 0.6 && !p.onGround ? 'down' : null); // what somebody beside him would call out
    if (word !== s.said) { s.said = word; if (word && !g.auto) g.ui.tell(CALLS[word], { seconds: 4 }); }
    if (p.wrecked) return g.end({ won: false, title: 'THEY FOUND THE CAMERA', lines: [p.cause!, `${s.next} of ${s.stops.length} delivered`] });
    if (p.fuel <= 0 && p.onGround && p.speed < 1) return g.end({ won: false, title: 'OUT OF FUEL' });
    const off = p.position.distanceTo(stop.route.at(stop.route.nearest(p.position).distance).point); // metres to the strip: who has never flown rolls out far beyond its end, and has landed all the same
    s.wait = p.onGround && p.speed < 1 && off < 250 ? s.wait + dt : 0;
    if (s.wait > 3) { s.wait = 0; s.next++; g.log('delivered', s.next); if (s.next === s.stops.length) return g.end({ won: true, title: 'ALL THE MAIL' }); g.checkpoint(stop.name, { next: s.next }); p.homing = s.stops[s.next]; g.cam.cut(() => p.lineUp(stop)); g.ui.goal(`${s.stops[s.next].name}, ${s.stops[s.next].hint}`); }
  },

  // `--set stranger=1`: somebody who has never flown, to see whether he can play it.
  autopilot(g, s, pad) { pad.land(s.stops[s.next], g.args.stranger ? { like: 'beginner' } : {}); },
});

const CALLS: Record<string, string> = { down: 'In line. Hold {throttle-} and let it sink', climb: 'Higher: {throttle+} and {stick.back}', high: 'Too high: {throttle-}', low: 'Too low: {throttle+}', fast: 'Too fast: {throttle-}', missed: 'Missed it. {throttle+} full power, follow the needle' };
