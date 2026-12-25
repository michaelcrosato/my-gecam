// Aircraft as a game meets them: parked, taken over, walked into, sent off from any strip. Each test was once a fault somebody found in a game.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DoubleSide, Matrix4, type Mesh, MeshBasicMaterial, type NodeMaterial, type Object3D, Raycaster, Vector3 } from 'three/webgpu';
import { autoland } from '../engine/src/vehicles/flight-bot.ts';
import { type Arm, type Bar, Hands, lay } from '../engine/src/vehicles/flight-hands.ts';
import { add, airfield, TYPES } from './flight-lab.ts';
import { floor } from './vehicles-lab.ts';

/** A straight strip on level ground, 1000 m long, as a place would hand it out. */
const strip = (x: number, z: number, heading: number, length = 1000) => { const a = (heading * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a); return { length, closed: false, lanes: 1, laneWidth: 20, at: (d: number, e = 0) => ({ point: new Vector3(x + s * d + c * e, 0, z - c * d + s * e), heading, bank: 0, curve: 0 }), nearest: (p: { x: number; z: number }) => ({ distance: Math.max(0, Math.min(length, (p.x - x) * s - (p.z - z) * c)), side: (p.x - x) * c + (p.z - z) * s }) } as any; };
const fly = (g: any, vehicle: unknown): void => { g.made.set('player', { vehicle, mode: 'fly', alive: true, position: new Vector3() }); };
/** A pad whose buttons do to the aircraft what the player's part does with them. */
const padFor = (a: any) => ({ press: (n: string) => { if (n === 'flaps') a.flaps = (a.flaps + 1) % 4; }, vector: (_: string, x: number, y: number) => { a.controls.steer = x; a.controls.pitch = y; }, set: (n: string, v: number | boolean) => { if (n === 'rudder') a.controls.rudder = v; if (n === 'airbrake') a.controls.brake = v ? 1 : 0; if (n === 'throttle') a.controls.throttle = Math.max(0, Math.min(1, a.controls.throttle + (v as number) * 0.0092)); } }) as any;

describe('getting in', () => {
  for (const id of TYPES) test(`${id}: parked, it starts for whoever takes the controls, and for nobody else`, () => {
    const g = airfield(); floor(g); const a = add(g, id, { at: [0, 0], parked: true }); g.tick(120); assert.ok(a.parked && !a.engine.on && a.pilot === null, 'runs by itself, or somebody sits in it');
    fly(g, a); g.tick(360); assert.ok(!a.parked && a.engine.on, 'the engine stays off'); assert.ok(a.flight.engines[0].rpm > a.flight.engines[0].spec.idle * 0.8, `turns at ${a.flight.engines[0].rpm.toFixed(0)}`); assert.ok(a.pilot, 'nobody in the seat');
  });
  test('an engine a game has switched off stays off when the player gets in', () => { const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }); a.engine.on = false; fly(g, a); g.tick(120); assert.ok(!a.engine.on); });
  test('a parked aircraft that is sent somewhere takes off', () => { const g = airfield(); floor(g); const a = add(g, 'trainer', { at: [0, 0], parked: true }); a.flyTo([0, -5000], { height: 300 }); g.tick(60 * 60); assert.ok(a.height > 60, `${a.height.toFixed(0)} m up after a minute`); });
});

describe('knowing the country', () => {
  test('a pilot uses the strips of the place without being told, also the runway of an airfield', () => {
    const g = airfield(); floor(g); const one = strip(0, 0, 0), two = strip(4000, 0, 90); (g as any).place.standing.push({ strips: [{ route: one }] }, { route: two, taxiway: {} }, { route: strip(9, 9, 9) }, {}); const a = add(g, 'bush_plane', { at: one.at(980).point, facing: 0 });
    assert.deepEqual(a.fields, [one, two], 'the strips it knows'); assert.equal(a.fields, a.fields, 'the same list as long as nothing changes'); let y = 0; a.flyTo([0, -9000]); g.tick(60 * 25); for (let i = 0; i < 40; i++) { g.tick(60); if (a.height > 5 && !y) y = a.position.z; } assert.ok(y > -960 && y < 0, `lifted off at z ${y.toFixed(0)}: twenty metres before the end one turns round first`);
  });
  test('a place that is taken away takes its strips along, also when another comes in its stead', () => {
    const g = airfield(), old = strip(0, 0, 0), next = strip(4000, 0, 90), own = strip(-4000, 0, 30), country = (g as any).place.standing as unknown[]; country.push({ strips: [{ route: old }] }); const a = add(g, 'bush_plane', { at: [0, 0] }), pilot = () => (a as any).brain.strips.map((s: { ax: number }) => Math.round(s.ax)) as number[]; a.strips.push(own); a.flyTo([0, -9000]); assert.deepEqual(a.fields, [old, own]); assert.ok(pilot().includes(0));
    country.splice(0, 1, { strips: [{ route: next }] }); a.flyTo([0, -8000]); assert.deepEqual(a.fields, [next, own]); assert.ok(!pilot().includes(0) && pilot().includes(4000), `it still looks for ${pilot()}`);
  });
  test('its landings are measured on them', () => { const g = airfield(); floor(g); g.sky.wind.speed = 0; const one = strip(0, 0, 0); (g as any).place.standing.push({ strips: [{ route: one }] }); const a = add(g, 'trainer', { at: [3, 14, -100], facing: 0, speed: 34 }); a.controls.throttle = 0; g.tick(60 * 20); assert.ok(a.lastLanding, 'never touched'); assert.ok(Math.abs(a.lastLanding!.centre - 3) < 3 && a.lastLanding!.distance > 100, JSON.stringify(a.lastLanding)); });
  for (const id of ['bush_plane', 'helicopter'] as const) test(`the autopilot takes a parked ${id} from one strip to the next`, () => {
    const g = airfield(); floor(g); const one = strip(0, 0, 20), two = strip(2600, -2400, 100); (g as any).place.standing.push({ strips: [{ route: one }, { route: two }] }); const p = one.at(20), a = add(g, id, { at: p.point, facing: p.heading, parked: true }), pad = padFor(a); fly(g, a); let there = false;
    for (let i = 0; i < 60 * 320 && !there; i++) { there = autoland(g as any, pad, a, two); g.tick(); } assert.ok(there, `still ${(a.brain as any)?.phase} at ${a.position.toArray().map((x) => x.toFixed(0))}`); assert.equal(a.damage, 0);
  });
});

describe('standing in the way', () => {
  for (const id of TYPES) test(`${id} is solid`, () => {
    const g = airfield(); floor(g); const a = add(g, id, { at: [0, 0], facing: 90, parked: true }), me = { position: new Vector3(0, 0, 12), velocity: new Vector3(), radius: 0.3, height: 1.8 }; g.made.set('player', { vehicle: null, alive: true, position: me.position });
    const walk = (seconds: number, x: number, z: number) => { for (let i = 0; i < seconds * 60; i++) { me.velocity.set(x, me.velocity.y - 9.81 / 60, z); g.world.walk(me, 1 / 60); g.tick(); } };
    walk(7, 0, -3); assert.ok(me.position.z > 0.3, `walks through it to z ${me.position.z.toFixed(1)}`); me.position.set(0, 0, 0); walk(5, 0, 3); assert.ok(me.position.z > 8, 'who starts inside is locked in');
    g.made.delete('player'); const c = g.vehicles.add('sedan_us', { at: [0, 34], facing: 0, speed: 12 }) as any; g.tick(60 * 6); assert.ok(c.position.z > 0.5, `a car drives through it to z ${c.position.z.toFixed(1)}`); assert.ok(a.position.length() < 3);
    c.place([500, 500], 0); g.tick(12); assert.ok(!g.world.ray(new Vector3(0, 1.4, 12), new Vector3(0, 0, -1), 24, { vehicles: false }), 'the block stays although nobody is near');
  });
});

test('the same seed paints the same aircraft, also in a second run', () => {
  const look = (seed: number): string => { const g = airfield(seed); floor(g); return TYPES.slice(0, 4).flatMap((id) => [0, 1].map((i) => { const a = add(g, id, { at: [i * 40, 0], parked: true }), m = a.craft.mats as any; return `${m.paint.color.getHexString()} ${m.accent.color.getHexString()}`; })).join(','); };
  const one = look(3); assert.equal(look(3), one); assert.notEqual(look(4), one);
});

describe('looking round from the seat', () => {
  // The three bodies built by hand (the trainer has the bush plane's); jet and helicopter wear a loaded model, which this lab has not got.
  for (const id of ['bush_plane', 'crop_duster', 'twin_prop']) test(`${id}: the way out leads through glass and nothing else`, () => {
    const { root, mounts } = add(airfield(), id, { at: [0, 0, 0] }).craft, panes: Object3D[] = [], walls: Object3D[] = []; root.updateMatrixWorld(true); root.traverse((o) => { if ((o as Mesh).isMesh) (/^(glass|screen)$/.test(o.name) && ((o as Mesh).material as NodeMaterial).isNodeMaterial ? panes : walls).push(o); }); assert.ok(panes.length && walls.length > 20, 'no cabin to look round in'); for (const p of panes) (p as Mesh).material = new MeshBasicMaterial({ side: DoubleSide }); // a wall counts from the side it is drawn on, a pane from both
    const ray = new Raycaster(), R = Math.PI / 180; for (const seat of ['driver', 'shoulder']) { const [x, y, z] = mounts[seat], open: string[] = []; ray.near = 0.02; ray.far = 40;
      for (let yaw = -97; yaw < 98; yaw += 4.1) for (let pitch = -44; pitch < 42; pitch += 3.7) { ray.ray.origin.set(x, y, z).applyMatrix4(root.matrixWorld); ray.ray.direction.set(Math.sin(yaw * R) * Math.cos(pitch * R), Math.sin(pitch * R), -Math.cos(yaw * R) * Math.cos(pitch * R)).transformDirection(root.matrixWorld); if (!ray.intersectObjects(panes, false).length && !ray.intersectObjects(walls, false).length) open.push(`${yaw.toFixed(0)}/${pitch.toFixed(0)}`); }
      assert.ok(open.length < 2, `from "${seat}" one looks past the walls at ${open.length} places (degrees right/up): ${open.slice(0, 12).join(' ')}`); }
  });
});

describe('hands on the controls', () => {
  // Measured on the pilots the aircraft bring along, in their seats: from the eye point to the shoulders, and the length of an arm.
  const man = { left: [-0.204, -0.235, 0.17], right: [0.219, -0.229, 0.147], arm: 0.557 }, woman = { left: [-0.198, -0.322, 0.15], right: [0.129, -0.316, 0.189], arm: 0.493 };
  for (const id of TYPES) test(`${id}: the pilot reaches all he holds, with straight wrists, and the hands lie on it`, () => {
    const a = add(airfield(), id, { at: [0, 0, 0] }), c = a.craft, who = id === 'helicopter' ? woman : man, eye = new Vector3(...c.eye!), { left, right, lever } = c.bars, yoke = c.yokes[0], home = yoke.position.clone(), t = c.levers.throttle, back = new Matrix4();
    const arm = (side: 'left' | 'right'): Arm => ({ side, shoulder: new Vector3(...who[side]).add(eye), upper: who.arm / 2, lower: who.arm / 2 }), place = (b: Bar) => { a.object.updateWorldMatrix(true, false); b.on.updateWorldMatrix(true, false); return new Matrix4().multiplyMatrices(back.copy(a.object.matrixWorld).invert(), b.on.matrixWorld); };
    for (const [pull, power] of [[0, 0], [-0.4, 1], [0.6, 0.5]]) { // as far as they go in flight, and the throttle from end to end
      if (c.stick) yoke.rotation.x = pull * 0.28; else yoke.position.z = home.z + pull * 0.085; if (t && lever) t.rotation.x = 0.42 - 0.84 * power; else if (t) t.position.z = (t.userData.home as Vector3).z + 0.07 - 0.16 * power;
      for (const [name, bar, side] of [['left', left, 'left'], ['right', right, 'right'], ['throttle', lever, 'right']] as const) { if (!bar) continue; const l = lay(bar, arm(side), place(bar)); assert.ok(l.short < 0.01, `${name}: the arm is ${(l.short * 100).toFixed(1)} cm too short (elevator ${pull}, throttle ${power})`); assert.ok(l.wrist < 0.45, `${name}: the wrist bends ${(l.wrist * 57.3).toFixed(0)} degrees`); }
    }
    const h = new Hands(c.bars, c.eye!, a.object), off = (m: Matrix4, b: Bar) => new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3(...b.at).applyMatrix4(b.on.matrixWorld)); h.step(0); assert.ok(off(h.left, left) < 0.01 && off(h.right, right) < 0.01, 'a hand beside its bar'); if (lever) { h.step(1); assert.ok(off(h.right, lever) < 0.01, 'the right hand misses the throttle'); }
  });
});
