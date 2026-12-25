import { game } from 'gecam';
import { autoland } from 'gecam/vehicles/flight-bot.ts';
import { country } from './land.ts';

/** One aeroplane, two strips, hills between: the place to look at cockpits and to fly circuits. `show` sets up a picture. */
export default game({
  title: 'LAB FLIGHT', subtitle: 'Circuits', assets: ['trainer', 'crop_duster', 'twin_prop', 'helicopter', 'jet_fighter'], camera: 'film16color', date: '1988-10-14 15:20', where: [61, -153], weather: 'broken', controls: 'fly',
  build(g) {
    const land = country(g, [{ x: 0, z: 0, heading: 0, length: 520 }, { x: 2600, z: -3600, heading: 65, length: 420 }]), start = land.strips[0].at(20), fleet: Record<string, any> = { trainer: null, crop_duster: null, twin_prop: null, helicopter: null, jet_fighter: null }; let plane: any = (fleet.bush_plane = g.vehicles.add('bush_plane', { at: start.point, facing: start.heading }));
    plane.strips.push(...land.strips); plane.homing = land.strips[1].at(200).point;
    g.player.fly(plane); g.cam.mount(plane, 'shoulder'); g.sky.wind.speed = 4;
    const s = { plane, land, done: false, hold: null as null | (() => void), show(name: string, o: any = {}) {
      const look = o.mount ?? 'shoulder'; if (o.time) g.sky.time = o.time; if (o.weather) g.sky.weather = o.weather; if (o.camera) g.cam.use(o.camera);
      const id = o.id ?? 'bush_plane'; if (plane.id !== id || o.gear) { plane.place([4000, 900, 4000], 0, 60); plane = s.plane = fleet[id + (o.gear ?? '')] ??= g.vehicles.add(id, { at: [600, 500, 600], speed: 50, gear: o.gear } as any); g.player.fly(plane); }
      const at = o.at ?? [300, 420, -900]; plane.driver = null; plane.place(at, o.facing ?? 20, o.speed ?? 55); if (o.assist) plane.assist = o.assist; s.hold = o.hold ?? null; plane.controls.steer = o.steer ?? 0; s.steer = o.steer ?? 0; s.throttle = o.throttle ?? 0.66; if (o.flaps !== undefined) plane.flaps = o.flaps; if (o.ice !== undefined) plane.glassIce = o.ice; if (o.boost) plane.controls.boost = true; if (o.pane) for (const q of plane.craft.panes) { q.own ??= q.update; q.update = q.own; q.update(o.pane[0], o.pane[1], o.pane[2] ?? 50, 1); q.update = (_a: number, _b: number, _c: number, dt: number) => { q.clock += dt; q.time.value = q.clock; q.sun.value.copy(g.engine.sky.keyDir); }; }
      g.cam.cut(() => { if (o.tripod) g.cam.tripod(o.tripod, plane); else if (o.point) g.cam.mount(plane, o.point, { look: o.look, fov: o.fov }); else g.cam.mount(plane, look, { fov: o.fov, look: o.look }); }); void name;
    }, steer: 0, throttle: 0 };
    g.ui.goal('Land on the other strip'); return s;
  },
  update(g, s) {
    if (s.plane.wrecked && !g.over) g.end({ won: false, title: 'BROKEN' });
    if (s.done && !g.over) g.end({ won: true, title: 'HOME AGAIN', lines: [`touched down at ${s.plane.lastLanding?.verticalSpeed.toFixed(1)} m/s`] });
  },
  autopilot(g, s, pad) {
    if (s.throttle) { pad.vector('stick', s.steer, 0); pad.set('throttle', Math.max(-1, Math.min(1, (s.throttle - s.plane.controls.throttle) * 5))); return; }
    if (autoland(g, pad, s.plane, s.land.strips[1] as any)) s.done = true;
    const ph = `${(s as any).phase ?? ''}`, n = s.plane.flight.now, q = s.plane.onGround ? 'ground' : 'air'; if (q !== ph) { (s as any).phase = q; g.log(q, `${(n.cas * 1.944).toFixed(0)} kn`, s.plane.lastLanding ? `sink ${s.plane.lastLanding.verticalSpeed.toFixed(2)}, ${s.plane.lastLanding.centre.toFixed(1)} m beside` : ''); }
  },
});
