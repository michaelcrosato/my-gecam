// Aircraft as a game meets them: parked, taken over, walked into, sent off from any strip. Each test was once a fault somebody found in a game.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DoubleSide, Group, type InstancedMesh, Matrix4, type Mesh, MeshBasicMaterial, type NodeMaterial, type Object3D, Raycaster, Vector3 } from 'three/webgpu';
import { FarFires } from '../engine/src/action/farfire.ts';
import { Markers } from '../engine/src/place/nature/markers.ts';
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

/** Every number an aircraft hands out, by name. */
function numbers(a: any): [string, number][] {
  const out: [string, number][] = []; for (let p = Object.getPrototypeOf(a); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(p))) if (d.get) { const v = a[k]; if (typeof v === 'number') out.push([k, v]); }
  for (const [k, v] of Object.entries(a.lastLanding ?? {})) if (typeof v === 'number') out.push([`lastLanding.${k}`, v]); for (const k of ['health', 'carbIce', 'rpm']) out.push([`engine.${k}`, a.engine[k]]); return out;
}
const known = (g: any, ...routes: unknown[]): void => { g.place.standing.push({ strips: routes.map((route) => ({ route })) }); };

describe('what a game reads', () => {
  for (const id of TYPES) test(`${id}: its height is right from the first step on, wherever the sea is`, () => {
    const g = airfield(); floor(g, 'grass', 40000, [0, 343, 0]); const a = add(g, id, { at: [0, 0] }); assert.ok(a.height < 0.3, `${a.height.toFixed(1)} m up before anything has moved`); for (let i = 0; i < 90; i++) { g.tick(); assert.ok(a.height < 0.3 && a.onGround, `${a.height.toFixed(1)} m up after ${i + 1} steps`); }
    const b = add(g, id, { at: [500, 800, 0], facing: 0, speed: id === 'jet_fighter' ? 150 : 45 }); assert.ok(Math.abs(b.height - 455) < 4, `${b.height.toFixed(0)} m up in the air`);
  });
  for (const id of TYPES) test(`${id}: every number is one, also with broken ones at the controls, without a strip, out of fuel and as a wreck`, () => {
    const g = airfield(); floor(g); const a = add(g, id, { at: [0, 0] }), check = (when: string) => { for (const [k, v] of numbers(a)) assert.ok(Number.isFinite(v), `${k} is ${v} ${when}`); }; check('before the first step'); g.tick(); check('after the first step'); fly(g, a);
    a.controls = { steer: NaN, throttle: undefined, brake: NaN, pitch: undefined, rudder: NaN } as never; g.tick(30); check('with broken controls'); a.controls = { steer: 0, throttle: 0, brake: 0, pitch: 0, rudder: 0 }; a.homing = [0, 0]; g.tick(30);
    a.place([300, 6, 0], 0, a.flight.spec.speeds.approach); a.wheels = true; for (let i = 0; i < 60 * 25; i++) { a.controls.throttle = 0; g.tick(); } assert.ok(a.lastLanding, 'it never came down'); check('after a landing where no strip is known'); assert.ok(a.lastLanding.centre === 0 && a.lastLanding.distance === 0 && !a.lastLanding.onStrip);
    a.fuel = 0; g.tick(30); check('without fuel'); a.flight.wreck('test'); g.tick(120); check('as a wreck');
  });
  for (const id of ['bush_plane', 'twin_prop', 'jet_fighter', 'helicopter'] as const) test(`${id}: the last drops: the tanks read exactly 0 and the engine stands`, () => {
    const g = airfield(); floor(g); const a = add(g, id, { at: [0, 2500, 0], facing: 0, speed: id === 'jet_fighter' ? 180 : 55, thirst: 60, fuel: 0.03 }); let dry = 0; for (let i = 0; i < 60 * 240 && !dry; i++) { g.tick(); if (a.fuel === 0) dry = i / 60; else assert.ok(a.fuel > 0.0005, `${a.fuel} left that it never burns`); } assert.ok(dry, `${a.fuel} left after four minutes`); g.tick(60 * 9); assert.ok(!a.engine.on && a.fuel === 0, `the engine turns at ${a.rpm.toFixed(0)}`);
  });
  test('a hard landing costs something, a harder one more, and the hardest everything, with a reason one can print', () => {
    const drop = (sink: number) => { const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }); g.tick(60); a.flight.position.y += 0.04; a.flight.aloft = 3; a.flight.velocity.y = -sink; g.tick(20); return a; };
    const soft = drop(1.2), clumsy = drop(2.8), hard = drop(4.8), last = drop(8); assert.equal(soft.damage, 0); assert.ok(clumsy.damage > 0.005 && clumsy.damage < 0.06, `2.8 m/s: ${clumsy.damage.toFixed(3)}`); assert.ok(hard.damage > 0.15 && !hard.wrecked && hard.cause === null, `4.8 m/s: ${hard.damage.toFixed(2)}`); assert.ok(last.wrecked && /too hard/.test(last.cause!), `8 m/s: ${last.cause}`);
  });
  test('it says what the pilot should hear: too slow, too low, too fast, too steep', () => {
    const g = airfield(); floor(g); const at = (y: number, speed: number) => { const a = add(g, 'trainer', { at: [0, y, 0], facing: 0, speed, assist: 'expert' }); return a; }; const a = at(800, 45); g.tick(30); assert.equal(a.warning, null); a.controls.throttle = 0; a.controls.pitch = 1; let heard = ''; for (let i = 0; i < 900 && !heard; i++) { g.tick(); heard = a.warning ?? ''; } assert.equal(heard, 'stall');
    const b = at(900, 62); b.controls.throttle = 1; b.controls.pitch = -0.4; heard = ''; for (let i = 0; i < 900 && heard !== 'fast'; i++) { g.tick(); heard = b.warning ?? ''; } assert.equal(heard, 'fast'); const c = at(150, 55); c.controls.pitch = -0.5; heard = ''; for (let i = 0; i < 600 && heard !== 'ground' && !c.wrecked; i++) { g.tick(); heard = c.warning ?? ''; } assert.equal(heard, 'ground'); const d = at(900, 50); d.controls.throttle = 0.8; heard = ''; for (let i = 0; i < 300 && heard !== 'steep'; i++) { d.controls.steer = d.bank < 58 ? 0.6 : 0; g.tick(); heard = d.warning ?? ''; } assert.equal(heard, 'steep');
  });
});

describe('what breaks for the story', () => {
  test('an aircraft that can neither fly nor roll any more counts as wrecked after some seconds, one whose engine the game has stopped does not', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }), b = add(g, 'bush_plane', { at: [60, 0] }); g.tick(60); a.flight.hurt('prop', 1.5, 6, 'grass', 0, 0, -2); b.fail('engine', { seconds: 0.2 }); g.tick(60 * 3); assert.ok(!a.wrecked && a.damage < 1, 'at once'); g.tick(60 * 4); assert.ok(a.wrecked, 'it still stands there'); assert.equal(a.cause, 'the propeller hit the ground'); g.tick(60 * 60); assert.ok(!b.wrecked && !b.engine.on);
    const c = add(g, 'trainer', { at: [120, 0] }); g.tick(30); c.flight.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 2.6); c.flight.position.y += 0.6; g.tick(60 * 12); assert.ok(c.wrecked && c.cause, `on its back: ${c.cause}`);
  });
  test('a carburettor that iced up for the story is thawed by the heat, pulled by hand, and by nothing else', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 900, 0], facing: 0, speed: 55 }); a.controls.throttle = 0.65; g.tick(120); const ice = a.fail('carburettor', { seconds: 12 }); assert.deepEqual(a.faults, ['carburettor']); g.tick(60 * 14); assert.ok(a.engine.carbIce > 0.8 && !ice.done, `${a.engine.carbIce.toFixed(2)} after 14 s: the pilot saw to it`); a.carbHeat = true; g.tick(60 * 11); assert.ok(ice.done && a.engine.carbIce < 0.05 && a.engine.on && !a.faults.length, `${a.engine.carbIce.toFixed(2)} after 11 s of heat`); assert.throws(() => add(g, 'twin_prop', { at: [90, 0] }).fail('carburettor'), /has no carburettor/); assert.throws(() => a.fail('motor' as never), /engine/);
  });
  test('mending one thing leaves the others broken', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }); g.tick(60); a.engine.fail({ seconds: 0.5 }); a.fail('carburettor', { seconds: 1 }); g.tick(60 * 4); assert.ok(!a.engine.on && a.engine.carbIce > 0.8); a.mend('carburettor'); g.tick(5); assert.ok(a.engine.carbIce < 0.05 && a.engine.health < 0.05, 'the engine came back with the carburettor'); a.fail('carburettor', { seconds: 1 }); g.tick(120); a.mend('engine'); g.tick(5); assert.ok(a.engine.health === 1 && a.engine.carbIce > 0.8 && a.faults.join() === 'carburettor', 'the carburettor was thawed with the engine');
  });
  test('engine, electrics and tanks fail and are mended, one by one or all at once, and so is a wreck', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }); g.tick(120); const dead = a.fail('engine', { seconds: 1 }), dark = a.fail('electrics'), leak = a.fail('leak', { seconds: 10 }); a.lights = 'high'; g.tick(60 * 12); const now = [a.engine.on, a.lights, a.fuel]; assert.deepEqual(now, [false, 'off', 0]); assert.ok(!dead.done && !dark.done && !leak.done);
    a.mend('electrics'); assert.ok(dark.done && a.lights === 'high' && !dead.done); a.fuel = 0.5; a.mend('leak'); g.tick(60 * 5); assert.equal(a.fuel, 0.5); a.flight.hurt('wing_l', 9, 20, 'grass', 0, 0, 0); a.flight.wreck('test'); g.tick(5); a.mend(); a.lineUp(strip(0, 0, 0)); g.tick(60 * 6); assert.ok(dead.done && !a.wrecked && a.damage === 0 && a.engine.on && a.cause === null && a.flight.wings[0] === 1, 'as good as new');
  });
});

describe('lights set out for a landing', () => {
  test('the barrels along one strip are lit in the middle of a game and put out again', () => {
    const root = new Group(), side = { at: (d: number, e: number) => ({ point: new Vector3(e, 0, -d), heading: 0 }), length: 450, width: 26, snow: false }, lamps: { on?: boolean; position: Vector3 }[] = [];
    const g: any = { time: 0, rng: { fork: () => ({ range: (a: number) => a, bell: () => 0 }) }, sky: { wind: { heading: 90, speed: 5 } }, cam: { position: new Vector3() }, light: { lamp: () => { const l = { position: new Vector3(), on: true }; lamps.push(l); return l; } }, world: { ground: () => ({ y: 0 }) }, engine: { sky: { map: { width: 4, height: 4, depthOrArrayLayers: 1, format: 'rgba16float' }, keyLux: [1, 1, 1] }, view: { model: {} } } };
    const m = new Markers(g, [side, { ...side, at: (d, e) => ({ point: new Vector3(4000 + e, 0, -d), heading: 0 }) }], root, false, (p) => p.x), drums = () => root.children.find((o) => o.name === 'fire barrels') as InstancedMesh | undefined; m.frame(); assert.ok(!drums() && !m.lit(1) && !lamps.length, 'by day nothing burns'); m.light(1, true); m.frame();
    const at = new Matrix4(), x = new Vector3(); assert.ok(m.lit(1) && !m.lit(0) && drums()!.count >= 16, `${drums()?.count} barrels`); for (let i = 0; i < drums()!.count; i++) { drums()!.getMatrixAt(i, at); assert.ok(x.setFromMatrixPosition(at).x > 3900, 'a barrel of the other strip burns'); } assert.ok(lamps.every((l) => l.on && l.position.x > 3900)); const one = drums()!.count; m.light(0, true); assert.equal(drums()!.count, one * 2); m.light(0, false); m.light(1, false); m.frame(); assert.ok(!drums()!.visible && lamps.every((l) => !l.on), 'put out'); m.end();
  });
  test('a fire too far away for flames is still a point of light', () => { const f = new FarFires(); assert.ok(!f.mesh.visible); f.clear(); for (let i = 0; i < 12; i++) f.add(new Vector3(i * 40, 1, -2000), 1.7, 0.8); f.show(); const q = f.mesh.geometry as any; assert.ok(f.mesh.visible && q.instanceCount === 12); assert.deepEqual([...q.getAttribute('at').array.slice(4, 8)].map((v) => +v.toFixed(1)), [40, 1, -2000, 1.7]); f.clear(); for (let i = 0; i < 500; i++) f.add(new Vector3(), 1, 1); f.show(); assert.ok(q.instanceCount < 200); f.clear(); f.show(); assert.ok(!f.mesh.visible); f.end(); });
});

describe('between two flights', () => {
  test('it stands ready at the end of a strip a game asks for, or at the better one', () => {
    const g = airfield(); floor(g); g.sky.wind.speed = 6; g.sky.wind.heading = 200; const one = strip(0, 0, 20), stands = (a: any) => [Math.round(one.nearest(a.position).distance), Math.round(a.heading)], start = add(g, 'bush_plane', { at: one, from: 'start' }), end = add(g, 'trainer', { at: { route: one }, from: 'end' }), west = add(g, 'crop_duster', { at: one, from: 190 });
    assert.deepEqual(stands(start), [20, 20]); assert.deepEqual(stands(end), [980, 200]); assert.deepEqual(stands(west), [980, 200]); assert.deepEqual(stands(add(g, 'bush_plane', { at: one })), [20, 20], 'the wind blows to 200, so it starts to 20'); g.sky.wind.heading = 20; assert.deepEqual(stands(add(g, 'bush_plane', { at: one })), [980, 200]);
    assert.throws(() => add(g, 'bush_plane', { at: [0, 0], from: 'end' }), /`at` is a place/); assert.throws(() => add(g, 'bush_plane', { at: one, from: 'far' as never }), /start/); assert.throws(() => add(g, 'bush_plane', { at: one, speed: 40 }), /start on a strip/);
  });
  test('after a landing it turns round for the next leg, without ice and with the engine running', () => {
    const g = airfield(); floor(g); g.sky.wind.speed = 5; g.sky.wind.heading = 0; const one = strip(0, 0, 0), two = strip(3000, 0, 90); known(g, one, two); const a = add(g, 'bush_plane', { at: one.at(700).point, facing: 0 }); g.tick(60); a.ice = 0.4; a.frost = 0.7; a.flaps = 3; a.lineUp(); assert.ok(Math.abs(a.position.z + 980) < 1 && Math.round(a.heading) === 180, `at z ${a.position.z.toFixed(0)}, heading ${a.heading.toFixed(0)}`); assert.ok(a.ice === 0 && a.frost === 0 && a.flaps === 0 && a.engine.on && a.height < 0.3); a.lineUp(two, { from: 'start' }); assert.ok(Math.abs(a.position.x - 3020) < 1 && Math.round(a.heading) === 90); a.place([9000, 9000], 0); assert.throws(() => a.lineUp(), /no strip it knows/);
  });
  for (const id of TYPES) test(`${id}: whoever is to take the mail walks up to the pilot's window, clear of wings and wheels, and they look at each other`, () => {
    const g = airfield(); floor(g); const a = add(g, id, { at: [0, 0], facing: 70 }); g.tick(60); let goal: any = null, near = 0, faced: any = null, seen: unknown = null; const man: any = { alive: true, position: new Vector3(-30, 0, 10), goTo(to: any, o: any) { goal = to; near = o.near; return { get done() { return man.position.distanceTo(goal.position) <= near; } }; }, face(f: unknown) { faced = f; }, lookAt(w: unknown) { seen = w; } };
    const there = a.meets(man); for (let i = 0; i < 60 * 40 && !there.done; i++) { const d = goal.position.clone().sub(man.position); man.position.addScaledVector(d.normalize(), 1.3 / 60); g.tick(); } assert.ok(there.done && faced && seen, 'he never got there'); g.tick(3);
    const at = man.position.clone().sub(a.position).applyQuaternion(a.object.quaternion.clone().invert()), eye = a.craft.eye!; assert.ok(at.x < eye[0] - 0.4 && Math.hypot(at.x - eye[0], at.z - eye[2]) < 3.4, `stands ${at.x.toFixed(1)}, ${at.z.toFixed(1)}; the pilot's eyes are at ${eye[0]}, ${eye[2]}`); for (const [lo, hi] of a.craft.boxes) if (lo[1] + (a as any).stand < 1.8) assert.ok(at.x < lo[0] - 0.2 || at.x > hi[0] + 0.2 || at.z < lo[2] - 0.2 || at.z > hi[2] + 0.2, 'inside the aircraft'); assert.ok(a.mount('window')); assert.throws(() => a.meets({} as never), /nobody/);
  });
  test('let go, the lever of a helicopter comes back to the middle and it stays at its height', () => {
    const g = airfield(); floor(g); g.sky.wind.speed = 0; const a = add(g, 'helicopter', { at: [0, 0] }); fly(g, a); g.tick(60 * 3); for (let i = 0; i < 60 * 5; i++) { a.controls.throttle = Math.min(1, a.controls.throttle + 0.55 / 60); g.tick(); } g.tick(60 * 3); const y = a.position.y; assert.ok(a.height > 6 && Math.abs(a.controls.throttle - 0.5) < 0.01, `${a.height.toFixed(0)} m up, lever at ${a.controls.throttle.toFixed(2)}`); g.tick(60 * 10); assert.ok(Math.abs(a.position.y - y) < 1.5, `${(a.position.y - y).toFixed(1)} m higher ten seconds later`);
  });
});
