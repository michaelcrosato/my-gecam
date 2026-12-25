import { type Aircraft, game } from 'gecam';
/** Every call of the help page on aircraft, so that the type check and one run notice when it promises too much. */
export default game({ title: 'HELP', subtitle: 'x', camera: 'hi8', date: '1988-10-14 15:20', where: [61, -153], weather: 'broken', controls: 'fly',
  build(g) {
    const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), [home, ...stops] = land.strips, start = home.route.at(20);
    const plane = g.vehicles.add('bush_plane', { at: start.point, facing: start.heading, units: 'mph', load: 120, gear: 'skis', tune: { power: 1.2, drag: 0.9, weight: 1.1 }, dials: 1.5, thirst: 8, icing: 3 }), same: Aircraft = plane;
    const jet = g.vehicles.add('jet_fighter', { at: [0, 1900, 0], facing: 90, speed: 200, pilot: false });
    g.player.fly(plane); g.cam.mount(plane, 'shoulder'); plane.fill = 2; plane.mount('shoulder').position.x += 0.02; same.icing = 2; same.thirst = 4; same.fuel = 0.6; same.ice = 0; same.frost = 0.1; same.air.roughness = 0.5; same.carbHeat = 'auto'; same.onKnock = (k) => g.log(`touch ${k.speed.toFixed(1)}`);
    const n: number[] = [plane.altitude, plane.height, plane.airspeed, plane.speed, plane.verticalSpeed, plane.pitch, plane.bank, plane.heading, plane.fuel, plane.ice, plane.frost, plane.inCloud, plane.damage, plane.engine.carbIce];
    const b: boolean[] = [plane.onGround, plane.stalled, plane.wrecked]; plane.flaps = 1; jet.wheels = false; void n; void b;
    plane.engine.fail({ seconds: 8, power: 0.9 }); plane.engine.fix(); plane.homing = stops[0].position; plane.strips.push(...stops.map((s) => s.route));
    const ace = g.vehicles.add('trainer', { at: stops[1].route.at(20).point, facing: stops[1].route.at(20).heading }), enemy = g.vehicles.add('trainer', { at: [2000, 1500, 0], facing: 0, speed: 50 });
    g.run(function* () { yield ace.land(stops[2]); g.log('ace is down'); ace.flyTo([4000, -2000], { height: 900, kmh: 200 }); }); enemy.hunt(plane, { distance: 90 }); jet.join(plane, { right: 25, back: 15, up: 0 });
    return { plane, ace, stops };
  },
  update(g, s) { const l = s.plane.lastLanding; if (l) g.end({ won: true, title: 'DOWN', lines: [l.verticalSpeed.toFixed(1)] }); },
  autopilot(g, s, pad) { pad.land(s.stops[0].route); },
});
