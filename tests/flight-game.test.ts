// Aircraft as a game meets them: parked, taken over, walked into, sent off from any strip. Each test was once a fault somebody found in a game.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BoxGeometry, DoubleSide, Group, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type NodeMaterial, type Object3D, Quaternion, Ray, Raycaster, Vector3 } from 'three/webgpu';
import { FarFires } from '../engine/src/action/farfire.ts';
import { wayOut } from '../engine/src/vehicles/flight-pilot.ts';
import { Cam } from '../engine/src/camera/index.ts';
import { MODELS } from '../engine/src/camera/models.ts';
import { Markers } from '../engine/src/place/nature/markers.ts';
import { autoland } from '../engine/src/vehicles/flight-bot.ts';
import { type Arm, type Bar, Hands, lay } from '../engine/src/vehicles/flight-hands.ts';
import { arrow, Panel } from '../engine/src/vehicles/panel.ts';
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
  test('over the sea the height is that over the water, and whoever comes down on it has come down: nobody flies on underneath', () => {
    for (const id of ['bush_plane', 'helicopter'] as const) {
      const g = airfield(); g.world.add(new Mesh(new BoxGeometry(9000, 2, 9000).translate(0, -41, 0), new MeshStandardMaterial()), { surface: 'sand' }); (g as any).seas = new Set([{ covers: () => true, height: (x: number) => 0.4 * Math.sin(x * 0.1), wet: (p: Vector3) => p.y < 0.4 * Math.sin(p.x * 0.1) }]); const a = add(g, id, { at: [0, 30, 0], facing: 0, speed: id === 'helicopter' ? 4 : 32 }); fly(g, a); g.tick(6); assert.ok(Math.abs(a.flight.now.height - 30) < 4, `${id}: ${a.flight.now.height.toFixed(0)} m, and the bed is 40 m deeper`);
      let least = 99; for (let i = 0; i < 60 * 60; i++) { const q = (g as any).input; if (q?.bot) { q.bot.set('throttle', -1); q.bot.vector('stick', 0, -0.25); } g.tick(1); least = Math.min(least, a.position.y); } assert.ok(least > -3, `${id}: it was at ${least.toFixed(1)}`); if (least < 2) assert.ok(a.wrecked, `${id}: it rolls about on the water`);
    }
  });
  test('off the end of a low runway into the sea it is wrecked within a few lengths, and nobody is set down where there is only water, nor flies under it', () => {
    const sea = (g: any, deep: number): void => { g.world.add(new Mesh(new BoxGeometry(9000, 2, 9000).translate(0, -deep - 1, 0), new MeshStandardMaterial()), { surface: 'sand' }); g.seas = new Set([{ covers: () => true, height: () => 0, wet: (p: Vector3) => p.y < 0 }]); };
    for (const id of ['bush_plane', 'twin_prop'] as const) for (const high of [0.1, 0.6]) { const g = airfield(); sea(g, 40); g.world.add(new Mesh(new BoxGeometry(30, 1, 40).translate(0, high - 0.5, 0), new MeshStandardMaterial()), { surface: 'concrete' }); const a = add(g, id, { at: [0, high, 12], facing: 0 }); fly(g, a); let z = 0; for (let i = 0; i < 60 * 12 && !a.wrecked; i++) { a.controls.throttle = 0.8; g.tick(1); z = a.position.z; } assert.ok(a.wrecked && z < -18 && z > -45, `${id}, ${high} m: ${a.wrecked ? 'wrecked' : 'rolls'} at ${z.toFixed(0)}`); }
    for (const deep of [40, 400]) for (const id of ['bush_plane', 'helicopter'] as const) { const g = airfield(); sea(g, deep); for (const at of [[0, 0], [0, 60, 0]] as any[]) assert.throws(() => add(g, id, { at }), /nothing but water/); assert.throws(() => add(g, id, { at: [0, -12, 0], speed: 30 }), /the water there stands at 0 m/); const a = add(g, id, { at: [0, 0], speed: 30 }); assert.ok(a.position.y > 100, `${id} over ${deep} m starts at ${a.position.y.toFixed(0)}`); }
  });
  test('a parked aircraft that is sent somewhere takes off', () => { const g = airfield(); floor(g); const a = add(g, 'trainer', { at: [0, 0], parked: true }); a.flyTo([0, -5000], { height: 300 }); g.tick(60 * 60); assert.ok(a.height > 60, `${a.height.toFixed(0)} m up after a minute`); });
});

describe('the needle of the radio compass', () => {
  test('is an arrow: one sees which end points, on a phone too', () => {
    const p = arrow(1).getAttribute('position'), wide = (from: number, to: number) => Math.max(0, ...Array.from({ length: p.count }, (_, i) => (p.getY(i) >= from && p.getY(i) <= to ? Math.abs(p.getX(i)) : 0))), far = (s: number) => Math.max(...Array.from({ length: p.count }, (_, i) => p.getY(i) * s));
    assert.ok(wide(0.1, 0.6) > wide(-1, 0) * 4, `head ${wide(0.1, 0.6)}, tail ${wide(-1, 0)}`); assert.ok(far(1) > far(-1) * 1.4, 'the head has to be the longer side'); assert.ok(far(1) < 1, 'it scrapes along the rim');
  });
});

describe('the dials', () => {
  test('what moves on them has nothing closer than a millimetre and a half behind it: far out in a large country the card rounds the place of each thing by half of one, and it would sink into the face', () => {
    const m = new MeshStandardMaterial(), glass = new MeshStandardMaterial(), ids = ['speed', 'altitude', 'climb', 'heading', 'beacon', 'fuel', 'manifold', 'clock'] as const;
    const panel = new Panel({ units: 'mph', redline: 2700, marks: { flapsLow: 20, flapsHigh: 45, stall: 22, caution: 60, never: 75, approach: 33 }, slots: ids.map((id, i) => [id, i * 0.12, 0, 0.09]) }, { metal: m, dark: m, glass }); panel.object.updateMatrixWorld(true);
    const ray = new Raycaster(), into = new Vector3(0, 0, -1), own = (o: Object3D): Object3D => { while (o.parent && o.parent !== panel.object) o = o.parent; return o; }, close = new Set<string>(); let seen = 0;
    for (const [i, id] of ids.entries()) for (let k = 0; k < 400; k++) {
      const a = k * 2.399963, r = 0.041 * Math.sqrt(k / 400); ray.set(new Vector3(i * 0.12 + Math.cos(a) * r, Math.sin(a) * r, 0.05), into);
      const [front, back] = ray.intersectObject(panel.object, true).filter((h) => h.object.visible && (h.object as Mesh).material !== glass); if (!front || !back || own(front.object) === own(back.object)) continue;
      seen++; const gap = back.distance - front.distance; if (gap < 0.0015) close.add(`${id}: ${(gap * 1000).toFixed(1)} mm`);
    }
    assert.ok(seen > 200, `only ${seen} places looked at`); assert.deepEqual([...close], []);
  });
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
    c.place([500, 500], 0); g.tick(12); assert.ok(!g.world.ray(new Vector3(0, 1.4, 12), new Vector3(0, 0, -1), 24, { vehicles: 'block' }), 'the block stays although nobody is near');
  });
});

test('the same seed paints the same aircraft, also in a second run', () => {
  const look = (seed: number): string => { const g = airfield(seed); floor(g); return TYPES.slice(0, 4).flatMap((id) => [0, 1].map((i) => { const a = add(g, id, { at: [i * 40, 0], parked: true }), m = a.craft.mats as any; return `${m.paint.color.getHexString()} ${m.accent.color.getHexString()}`; })).join(','); };
  const one = look(3); assert.equal(look(3), one); assert.notEqual(look(4), one);
  // The plane of a story is the same one whatever the round: ground colour given, line and letters of the scheme it belongs to.
  const own = (seed: number, o: object): string => { const g = airfield(seed); floor(g); const m = add(g, 'bush_plane', { at: [0, 0], parked: true, ...o }).craft.mats as any; return ['paint', 'accent', 'trim'].map((k) => m[k].color.getHexString()).join(' '); };
  assert.deepEqual([...new Set([1, 2, 3, 4, 5, 6].map((seed) => own(seed, { base: '#cfae4a' })))], ['cfae4a 33372f 1d201b']); assert.equal(own(2, { base: '#d0b050', color: '#804020' }), 'd0b050 804020 1d201b');
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map((seed) => own(seed, {}))).size > 1, 'without it the lot decides'); assert.throws(() => own(1, { base: 'yellowish' }), /yellowish/);
});

describe('looking at it from outside', () => {
  // A centimetre between the fin and its rudder is enough: against a bright sky it shines as a dotted line, in the last picture of a story of all places.
  for (const id of ['bush_plane', 'crop_duster', 'twin_prop']) test(`${id}: no sky between the tail and what moves on it`, () => {
    const { root } = add(airfield(), id, { at: [0, 0, 0] }).craft, R = Math.PI / 180, all: [Vector3, Vector3, Vector3, boolean][] = [], hit = new Vector3(); root.updateMatrixWorld(true);
    root.traverse((o) => { const m = o as Mesh, q = m.geometry?.getAttribute('position'), ix = m.geometry?.index; if (!m.isMesh || !q) return; const flip = m.matrixWorld.determinant() < 0, both = (m.material as NodeMaterial).side === DoubleSide, at = (i: number) => new Vector3().fromBufferAttribute(q, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); for (let i = 0; i < (ix ?? q).count; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)]; if (Math.max(a.z, b.z, c.z) > 2.5) all.push(flip ? [a, c, b, both] : [a, b, c, both]); } });
    const moving: Object3D[] = []; root.traverse((o) => { if (/^(rudder|elevator)/.test(o.name)) moving.push(o); }); assert.ok(moving.length >= 3, 'no rudder or no elevators');
    for (const part of moving) {
      const up = /^rudder/.test(part.name), h = part.getWorldPosition(new Vector3()), span = up ? 1 : part.children[0]!.scale.x < 0 ? -1 : 1, near = all.filter(([a, b, c]) => [a, b, c].some((p) => Math.abs(p.z - h.z) < 0.9)), lost: string[] = [];
      for (const far of [0.35, 0.6, 0.85, 1.1]) for (const turn of [-65, -35, 0, 35, 65]) for (const lift of [-25, 0, 25]) for (const side of [1, -1]) {
        const way = new Vector3(Math.cos(turn * R) * Math.cos(lift * R) * side, Math.sin(lift * R), Math.sin(turn * R) * Math.cos(lift * R)); if (!up) way.set(way.y, way.x, way.z); // at the tailplane one looks from above and from below
        const row: boolean[] = []; for (let z = -0.35; z < 0.35; z += 0.004) { const to = up ? new Vector3(0, h.y + far, h.z + z) : new Vector3(h.x + far * span, h.y, h.z + z), ray = new Ray(to.addScaledVector(way, -4), way); row.push(near.some(([a, b, c, both]) => ray.intersectTriangle(a, b, c, !both, hit))); }
        const first = row.indexOf(true), last = row.lastIndexOf(true), gap = row.findIndex((on, i) => i > first && i < last && !on); if (gap > 0) lost.push(`${part.name} ${far} m out, seen from ${turn}/${lift}`);
      }
      assert.deepEqual(lost, []);
    }
  });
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

describe('filmed from inside', () => {
  test('behind the pilot, beside him and at his eyes the camera takes a wide lens, elsewhere its own, and a game may ask for another', () => {
    const g = airfield() as any, e = { zoom: 1, manual: {}, swap() {} }; g.scene ??= new Group(); g.made.set('sound', {}); Object.assign(g.engine, { eye: { position: new Vector3(), quaternion: new Quaternion() }, view: { model: MODELS.film16color, electronics: e, recorder: { setInset() {} }, cut() {} } });
    const cam = new Cam(g), a = add(g, 'bush_plane', { at: [0, 0] }), lens = (name: string, o?: object) => { cam.cut(() => cam.mount(a as any, name, o)); return Math.round(cam.fov); }, own = MODELS.film16color.lens.fov; assert.deepEqual([lens('shoulder'), lens('driver'), lens('cabin'), lens('shoulder', { fov: 40 }), lens('wing_l')], [56, 56, own, 40, own]);
    for (const id of TYPES) { const o = add(g, id, { at: [0, 0] }).mount('shoulder'); assert.ok((o.userData.fov as number) > 50, `${id}: ${o.userData.fov} degrees`); }
  });
  // What the picture over the shoulder shows, from the numbers of lens and cabin: 0 its upper edge, 1 the lower one.
  for (const id of ['bush_plane', 'trainer', 'twin_prop']) test(`${id}: over the shoulder there is little roof, the horizon stands high, and the panel fills the lower part`, () => {
    const c = add(airfield(), id, { at: [0, 0, 0] }).craft, [x, y, z, yaw, pitch, lens] = c.mounts.shoulder, R = Math.PI / 180, half = Math.tan((lens! * R) / 2) * 0.75, row = (up: number) => 0.5 - Math.tan(up * R - pitch * R) / half / 2, walls: Object3D[] = []; for (const p of c.props) p.propeller.object.removeFromParent(); c.root.updateMatrixWorld(true); c.root.traverse((o) => { if ((o as Mesh).isMesh && !/^(glass|screen|pane|visor)$/.test(o.name)) { (o as Mesh).material = new MeshBasicMaterial({ side: DoubleSide }); walls.push(o); } });
    const ray = new Raycaster(), hits = (up: number, right: number) => { ray.ray.origin.set(x, y, z).applyMatrix4(c.root.matrixWorld); ray.ray.direction.set(Math.sin((right + yaw) * R) * Math.cos(up * R), Math.sin(up * R), -Math.cos((right + yaw) * R) * Math.cos(up * R)).transformDirection(c.root.matrixWorld); return ray.intersectObjects(walls, false).length > 0; }, edge = (from: number, by: number) => [2, 12, 17].map((right) => { let a = from; while (a * from > 0 && hits(a, right)) a += by; return a; }).sort((p, q) => p - q)[1], roof = edge(25, -0.25), dash = edge(-25, 0.25); // a post or the compass may stand in one of the three
    assert.ok(row(roof) < 0.07, `${(row(roof) * 100).toFixed(0)} % of the picture is roof`); assert.ok(row(0) > 0.3 && row(0) < 0.46, `the horizon at ${(row(0) * 100).toFixed(0)} %`); assert.ok(row(dash) > 0.44 && row(dash) < 0.62, `the view ends at ${(row(dash) * 100).toFixed(0)} %`);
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
    const b = at(900, 62); b.controls.throttle = 1; b.controls.pitch = -0.4; heard = ''; for (let i = 0; i < 900 && heard !== 'fast'; i++) { g.tick(); heard = b.warning ?? ''; } assert.equal(heard, 'fast'); const c = at(150, 55); c.controls.pitch = -0.5; heard = ''; for (let i = 0; i < 600 && heard !== 'ground' && !c.wrecked; i++) { g.tick(); heard = c.warning ?? ''; } assert.equal(heard, 'ground'); const d = at(900, 50); d.controls.throttle = 0.8; heard = ''; for (let i = 0; i < 300 && heard !== 'steep'; i++) { d.controls.steer = d.bank < 66 ? 0.6 : 0; g.tick(); heard = d.warning ?? ''; } assert.equal(heard, 'steep');
  });
});

describe('a stranger at the stick', () => {
  /** A country of two strips, somebody who flies, and a pad that works. */
  const country = (id = 'bush_plane') => { const g = airfield(); floor(g, 'grass', 40000); g.sky.wind.speed = 2; const one = strip(0, 0, 0), two = strip(400, -5200, 20); known(g, one, two); const a = add(g, id, { at: one }); fly(g, a); return { g, a, one, two, pad: padFor(a) }; };
  test('a strip as `homing` leads onto its line first and then down to it; a place is only pointed at', () => {
    const { g, a, two } = country(), now = () => (a as any).approach; a.place([0, 300, 0], 0, 45); assert.equal(now(), null); a.homing = [0, -9000]; g.tick(2); assert.equal(now(), null); a.homing = two; g.tick(2); const w = now(), first = w.point.clone(), h = 20 * Math.PI / 180, end = two.at(0).point, from = first.clone().sub(end), along = from.x * Math.sin(h) - from.z * Math.cos(h), beside = Math.abs(from.x * Math.cos(h) + from.z * Math.sin(h));
    assert.ok(along < -900 && along > -2000 && beside < 5, `the first point lies ${along.toFixed(0)} m along the line, ${beside.toFixed(0)} beside it`); assert.ok(first.y > 60 && !w.final && w.say === null, 'above the ground, nothing said'); assert.equal(now(), w); a.homing = two; assert.equal(now(), w, 'set again in every step it stays the same');
    a.place([end.x - Math.sin(h) * 1200, 100, end.z + Math.cos(h) * 1200], 20, 40); g.tick(5); assert.ok(now().final && Math.abs(now().turn) < 4 && Math.abs(now().left - 1200) < 60 && Math.abs(now().above - 100) < 8, `${now().left.toFixed(0)} m to go`); a.homing = null; assert.equal(now(), null);
  });
  test('it says high, low, fast and missed, each when it is so', () => {
    const { g, a, two } = country(), end = two.at(0).point, h = 20 * Math.PI / 180, hear = (out: number, y: number, speed: number, throttle: number, s = 4, drop = 0): string[] => { a.homing = null; a.place([end.x - Math.sin(h) * out, y, end.z + Math.cos(h) * out], 20, speed); a.homing = two; const l: string[] = []; for (let i = 0; i < 60 * s; i++) { a.controls.throttle = throttle; a.controls.pitch = 0; if (i === 20) a.flight.position.y -= drop; g.tick(); const w = a.approach!.say; if (w && w !== l.at(-1)) l.push(w); } return l; };
    assert.deepEqual(hear(900, 190, 36, 0.5), ['high']); assert.deepEqual(hear(900, 45, 36, 0.4, 4, 28), ['low']); assert.deepEqual(hear(900, 75, 60, 0.9, 3), ['fast']); assert.deepEqual(hear(1100, 80, 35, 0.3), []); assert.ok(hear(450, 60, 45, 0.8, 25).includes('missed'));
  });
  test('pad.land(strip, { like: "beginner" }) arrives by the needle, clumsily, and with keys only', () => {
    const { g, a, two, pad } = country(); a.homing = two; let there = false, most = 0, half = 0; const was = pad.vector; pad.vector = (n: string, x: number, y: number) => { if (![-1, 0, 1].includes(x) || ![-1, 0, 1].includes(y)) half++; was(n, x, y); }; for (let i = 0; i < 60 * 420 && !there; i++) { there = autoland(g as any, pad, a, two, 'beginner'); g.tick(); most = Math.max(most, Math.abs(a.bank)); } assert.ok(there && !a.wrecked && half === 0 && most > 12, `there ${there}, wrecked ${a.wrecked}: ${a.cause}, banked ${most.toFixed(0)}`); assert.ok(a.position.distanceTo(two.at(500).point) < 700);
  });
  test('and so he does in a helicopter, straight to the spot', () => { const { g, a, two, pad } = country('helicopter'); a.homing = two; let there = false, s = 0; for (; s < 60 * 420 && !there; s++) { there = autoland(g as any, pad, a, two, 'beginner'); g.tick(); } assert.ok(there && !a.wrecked, `there ${there} after ${(s / 60).toFixed(0)} s, wrecked ${a.wrecked}: ${a.cause}`); });
  test('in ordinary flying nothing is wrong: no alarm on the take-off run, in the climb or in the steepest turn `gentle` allows', () => {
    const { g, a } = country(), heard = new Set<string | null>(); for (let i = 0; i < 60 * 70; i++) { a.controls.throttle = i < 90 ? i / 90 : 1; a.controls.pitch = a.airspeed > 27 && a.height < 4 ? 0.6 : 0; a.controls.steer = i > 60 * 40 ? 1 : 0; g.tick(); heard.add(a.warning); } assert.deepEqual([...heard], [null]); assert.ok(Math.abs(a.bank) > 40 && a.height > 60, `${a.bank.toFixed(0)} degrees, ${a.height.toFixed(0)} m`);
  });
  test('it tells what the help is doing, and `levels` ends a turn', () => {
    const { g, a, two } = country(), end = two.at(0).point, h = 20 * Math.PI / 180; assert.equal(a.helping, null); a.place([end.x - Math.sin(h) * 1200, 90, end.z + Math.cos(h) * 1200], 20, 42); a.controls.throttle = 0.25; for (let i = 0; i < 60 * 3; i++) g.tick(); assert.equal(a.helping, 'landing'); const b = add(g, 'trainer', { at: [0, 900, 0], facing: 0, speed: 50, levels: true }); assert.ok(b.levels && !a.levels); a.levels = true; assert.ok(a.levels); assert.equal(add(g, 'helicopter', { at: [90, 0] }).levels, false);
  });
});

describe('what breaks for the story', () => {
  test('a propeller that hits the ground at speed ends the flight at once, and so does a landing on the belly soon after', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }); g.tick(30); a.flight.hurt('prop', 1.2, 24, 'grass', 0, 0, -2); assert.ok(a.wrecked && a.cause === 'the propeller hit the ground'); const b = add(g, 'jet_fighter', { at: [400, 12, 0], facing: 0, speed: 80, assist: 'expert' }); b.wheels = false; b.controls.throttle = 0; let down = 0, over = 0; for (let i = 0; i < 60 * 60 && !over; i++) { b.wheels = false; b.controls.throttle = 0; b.controls.pitch = b.height > 3 ? 0 : 0.25; g.tick(); if (!down && b.speed < 1) down = i / 60; if (b.wrecked) over = i / 60; } assert.ok(over && (!down || over - down < 3), `stands after ${down.toFixed(0)} s, wrecked after ${over.toFixed(0)}`); assert.ok(b.cause);
  });
  test('an aircraft that can neither fly nor roll any more counts as wrecked two seconds later, one whose engine the game has stopped does not', () => {
    const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0] }), b = add(g, 'bush_plane', { at: [60, 0] }); g.tick(60); a.flight.hurt('prop', 1.5, 6, 'grass', 0, 0, -2); b.fail('engine', { seconds: 0.2 }); g.tick(60); assert.ok(!a.wrecked && a.damage < 1, 'at once'); g.tick(60 * 2); assert.ok(a.wrecked, 'it still stands there'); assert.equal(a.cause, 'the propeller hit the ground'); g.tick(60 * 60); assert.ok(!b.wrecked && !b.engine.on);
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

describe('what a game may choose', () => {
  test('who sits in it, what he is called and how he speaks', () => {
    const g = airfield() as any, asked: any[] = [], was = g.people.add; g.people.add = (id: string, o: any) => { asked.push([id, o.name, o.voice]); return was(id, o); }; floor(g); add(g, 'bush_plane', { at: [0, 0], pilot: { name: 'Walt', voice: 'man_gravel' } }); add(g, 'trainer', { at: [60, 0], pilot: { id: 'woman_leather_jacket', name: 'Ann' } }); add(g, 'trainer', { at: [90, 0], pilot: 'farmer' }); add(g, 'trainer', { at: [120, 0], pilot: false });
    assert.deepEqual(asked, [['man_checked_shirt', 'Walt', 'man_gravel'], ['woman_leather_jacket', 'Ann', undefined], ['farmer', 'pilot', undefined]]); assert.throws(() => add(g, 'trainer', { at: [150, 0], pilot: { nmae: 'Walt' } as never }), /did you mean "name"/);
  });
  test('more freight than it takes stays behind and stops nothing; a broken number does', () => { const g = airfield(); floor(g); const a = add(g, 'bush_plane', { at: [0, 0], load: 300 }); assert.equal(a.load, 300); a.load = 420.003; assert.equal(a.load, 420); a.load = 9000; assert.equal(a.load, 420); assert.throws(() => { a.load = NaN; }, /0 to 420 kg/); assert.throws(() => { a.load = -1; }, /0 to 420/); });
  test('the help prints all of it', async () => { const { typesOf } = await import('../tools/lib/types.mjs'), text = typesOf('vehicles/flight') as string; for (const w of ['fill: number', 'readonly engine: Engineroom', 'interface Engineroom', 'readonly approach: Guidance | null', 'interface Guidance', 'levels: boolean', "readonly helping: 'landing' | 'slope' | null", 'load: number']) assert.ok(text.includes(w), `"${w}" is missing`); });
  test("the crew's lamp shines on pilot and dials and not on what hangs a hand's breadth away from it", () => {
    for (const id of ['bush_plane', 'trainer', 'twin_prop', 'helicopter'] as const) { const a = add(airfield(), id, { at: [0, 0, 0] }) as any, l = a.hangLamp(), root = a.craft.root as Object3D, walls: Object3D[] = [], ray = new Raycaster(), V = (x: number, y: number, z: number) => new Vector3(x, y, z); a.object.updateMatrixWorld(true); root.traverse((o) => { if ((o as Mesh).isMesh) { (o as Mesh).material = new MeshBasicMaterial({ side: DoubleSide }); walls.push(o); } });
      const at = l.getWorldPosition(V(0, 0, 0)), axis = V(0, 0, -1).applyQuaternion(l.getWorldQuaternion(new Quaternion())), edge = Math.cos((l.angle * Math.PI) / 360); let near = 9; for (let i = 0; i < 900; i++) { const y = 1 - (2 * (i + 0.5)) / 900, r = Math.sqrt(1 - y * y), d = V(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r); if (d.dot(axis) < edge) continue; ray.set(at, d); const h = ray.intersectObjects(walls, false)[0]; if (h) near = Math.min(near, h.distance); } assert.ok(near > 0.25, `${id}: something ${(near * 100).toFixed(0)} cm in front of it burns out`);
      const eye = V(...(a.craft.eye as [number, number, number])).applyMatrix4(a.object.matrixWorld).sub(at).normalize(); assert.ok(eye.dot(axis) > edge, `${id}: it misses the pilot`); }
  });
});

describe('between two flights', () => {
  test('without being told it takes the quick way out: not towards a mountain, not a little uphill, and towards where it is going', () => {
    const g = airfield(); floor(g); g.sky.wind.speed = 0; const one = strip(0, 0, 0), a = add(g, 'bush_plane', { at: one }), faces = () => Math.round(a.heading); a.homing = [0, 9000]; a.lineUp(one); assert.equal(faces(), 180); a.homing = [0, -9000]; a.lineUp(one); assert.equal(faces(), 0); a.homing = strip(300, 7000, 90); a.lineUp(one); assert.equal(faces(), 180, 'a strip as well as a place');
    const s = (slope: number, heading = 0) => ({ ax: 0, ay: 0, az: 0, bx: 0, by: slope * 600, bz: -600, length: 600, heading, dx: 0, dz: -1, slope }), out = (slope: number, hill: number, head = 0, to: number | null = null, ahead = 600) => wayOut(s(slope), ahead, 27, { x: 0, z: head }, hill, to); assert.ok(out(0, 0.08) < 25, `${out(0, 0.08).toFixed(0)} s on level ground`); assert.ok(out(0.05, 0.08) > out(-0.05, 0.08) + 10, 'uphill takes longer'); assert.ok(out(0, 0.3) > out(0, 0.08) + 60, 'a mountain behind the end'); assert.ok(out(0, 0.08, -5) > out(0, 0.08, 5) + 5, 'the wind from behind'); assert.ok(out(0, 0.08, 0, Math.PI) > out(0, 0.08, 0, 0) + 15, 'the wrong way'); assert.ok(out(0, 0.08, 0, null, 120) > 60, 'no room');
  });
  test('the bot takes off from where a game has put it, instead of taxiing to the other end first, and starts anew when it is put elsewhere', () => {
    const g = airfield(); floor(g, 'grass', 40000); g.sky.wind.speed = 2.5; g.sky.wind.heading = 0; const one = strip(0, 0, 0), two = strip(300, 5200, 90); known(g, one, two); const a = add(g, 'bush_plane', { at: one, from: 'start' }), pad = padFor(a); fly(g, a); const up = (): number => { for (let i = 0; i < 60 * 90; i++) { autoland(g as any, pad, a, two); g.tick(); if (a.height > 40) return i / 60; } return 99; }; const first = up(); assert.ok(first < 34, `40 m up after ${first.toFixed(0)} s, with the wind from behind and the goal behind it`);
    a.lineUp(one, { from: 'end' }); const again = up(); assert.ok(again < 32 && !a.wrecked, `the second time after ${again.toFixed(0)} s, ${a.cause}`);
  });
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
describe('what was wrong with them once more', () => {
  const road = (z0: number, z1: number, wide = 20) => ({ length: Math.abs(z1 - z0), closed: false, lanes: 1, laneWidth: wide, at: (d: number, side = 0) => ({ point: new Vector3(side, 0, z0 + Math.sign(z1 - z0) * d), heading: z1 < z0 ? 0 : 180 }), nearest(q: Vector3) { const d = Math.max(0, Math.min(this.length, (q.z - z0) * Math.sign(z1 - z0))); return { ...this.at(d), distance: d }; } }) as any;
  test('a helicopter arrives: at the end of a route, and beside whom it joins', () => {
    const g = airfield(); g.sky.wind.speed = 0; const h = add(g, 'helicopter', { at: [0, 100, 0], speed: 20 }), way = h.fly(road(0, -300), { height: 100 }); for (let i = 0; i < 2400 && !way.done; i++) g.tick(); assert.ok(way.done, 'it hovers at the end for ever'); const f = airfield(); floor(f); f.sky.wind.speed = 0; const other = add(f, 'trainer', { at: [0, -300], pilot: false }), k = add(f, 'helicopter', { at: [0, 0], pilot: false }), beside = k.join(other, { right: 30, up: 60 }); for (let i = 0; i < 4800 && !beside.done; i++) f.tick(); assert.ok(beside.done && Math.hypot(k.position.x - 30, k.position.z + 285) < 26 && Math.abs(k.position.y - 60) < 30, `${k.position.toArray().map((x) => x.toFixed(0))}`);
  });
  test('it has not arrived a kilometre beside the end of the road, nor a kilometre below the one it joins', () => {
    const g = airfield(), h = add(g, 'helicopter', { at: [1000, 100, -295], speed: 20, pilot: false }), way = h.fly(road(0, -300), { height: 100 }); g.tick(); assert.equal(way.done, false); const w = add(g, 'trainer', { at: [h.position.x - 25, h.position.y + 1000, h.position.z - 15], speed: 20, pilot: false }), beside = h.join(w); g.tick(); assert.equal(beside.done, false);
  });
  test('whoever has arrived has arrived, also when he flies on; and nobody waits for one that is gone, or for a guest who is sent away', () => {
    const g = airfield(), a = add(g, 'trainer', { at: [0, 300, 0], speed: 50, pilot: false }), d = a.flyTo([0, -250]); g.tick(300); assert.ok(d.done); g.tick(300); assert.ok(d.done, 'and then no more'); assert.equal(a.wheels, true, 'wheels that do not fold are out');
    const far = a.flyTo([0, -9000]), walker = { goTo: () => ({ done: false }), position: new Vector3(50, 0, 50), alive: true, face() {}, lookAt() {} }, m = a.meets(walker as any); a.meets({ ...walker } as any); assert.ok(m.done, 'another guest'); a.remove(); assert.ok(far.done);
  });
  test('the stall horn and the shaking end with whoever flew it', () => {
    const g = airfield(), on: string[] = [], hums: number[] = []; g.assets = Object.assign(Object.create(g.assets), { has: () => true }); (g as any).sound = { play: (id: string) => { on.push(id); return { stop() { on.splice(on.indexOf(id), 1); } }; }, engine: () => ({ stop() {} }), contact() {} }; g.input.hum = (_: string, x: number) => { hums.push(x); };
    const a = add(g, 'trainer', { at: [0, 1000, 0], speed: 16, assist: 'expert' }); fly(g, a); a.controls.pitch = 1; g.tick(25); assert.deepEqual(on, ['stall_horn']); assert.ok(hums.every((x) => x <= 1)); g.made.delete('player'); g.tick(5); assert.deepEqual(on, []); assert.equal(hums.at(-1), 0);
  });
  test('put somewhere else in a stall it goes on flying', () => { const g = airfield(), a = add(g, 'trainer', { at: [0, 1000, 0], speed: 16, assist: 'expert' }), most: number[] = []; g.input.hum = (_: string, x: number) => { most.push(x); }; fly(g, a); a.controls.pitch = 1; for (let i = 0; i < 180 && a.flight.now.buffet < 0.925; i++) g.tick(); a.place([0, 1000, 0], 0, 83); g.tick(); assert.ok(Math.max(...most) <= 1, `${Math.max(...most)}`); });
  test('on the strip means on the strip, however wide it is', () => {
    for (const [wide, x, on] of [[8, 15, false], [80, 31, true]] as const) { const g = airfield(); floor(g); g.sky.wind.speed = 0; const a = add(g, 'trainer', { at: [x, 4, -100], speed: 29, assist: 'expert' }); a.strips.push(road(0, -1000, wide)); a.controls.throttle = 0; for (let i = 0; i < 600 && !a.lastLanding; i++) g.tick(); assert.equal(a.lastLanding?.onStrip, on, `${wide} m wide, ${a.lastLanding?.centre.toFixed(1)} m beside`); }
  });
  test('one that cannot be put there leaves nothing behind', () => { const g = airfield(), n = g.scene.children.length; assert.throws(() => add(g, 'trainer', { at: [50, 1, 50], speed: 50 }), /it is to fly 50/); assert.equal(g.scene.children.length, n); assert.ok((g.world.ray(new Vector3(0, 0, 10), new Vector3(0, 0, -1), 50)?.vehicle ?? null) === null); });
  test('speed is speed, also straight up', () => { const g = airfield(), h = add(g, 'helicopter', { at: [0, 100, 0], speed: 20 }); h.flight.velocity.set(0, 5, 0); h.flight.now.ground = 0; assert.equal(h.speed, 5); });
  test('its lamps have no number of their own, it has one, and gives it back', async () => {
    const { Things } = await import('../engine/src/core/link.ts'), { Light } = await import('../engine/src/light/index.ts'), g = airfield() as any, t = (g.things = new Things()), gone: string[] = []; g.light = new Light(g); t.onGone = (kind, n) => gone.push(`${kind} ${n}`); add(g, 'trainer', { at: [0, 0, 0], pilot: false }).remove(); assert.deepEqual([[...t.all('lamp')].length, [...t.all('vehicle')].length, gone], [0, 0, ['vehicle 1']]);
  });
  test('the dials: revs of turbines in per cent, the units that were asked for, a card that knows where north is after two rounds, and a dark head-up display without current', () => {
    const twin = add(airfield(), 'twin_prop', { at: [0, 0, 0] }) as any; twin.flight.engines[0].rpm = 1000; twin.read(1 / 60); assert.equal(twin.seen.rpm[0], 50); for (const id of ['jet_fighter', 'helicopter']) assert.equal((add(airfield(), id, { at: [0, 0, 0], units: 'kmh' }) as any).craft.panel.spec.units, 'kmh');
    const a = add(airfield(), 'bush_plane', { at: [0, 0, 0] }) as any, p = a.craft.panel; for (let i = 0; i < 2280; i++) { a.flight.now.heading = (350 + i / 6) % 360; a.read(1 / 60); if (i < 60) continue; const off = Math.abs(((((p.cards[0].rotation.z * 180) / Math.PI - a.flight.now.heading) % 360) + 540) % 360 - 180); assert.ok(off < 5, `${off} degrees at ${a.flight.now.heading}`); }
    const g = airfield(), jet = add(g, 'jet_fighter', { at: [0, 0, 0] }) as any; jet.fail('electrics'); g.engine.eye.position.copy(jet.position); for (let i = 0; i < 4; i++) { g.tick(); jet.frame(1 / 60); } assert.equal(jet.craft.headUp.mesh.visible, false);
  });
  test('whoever has got out of a jet after a shot from his seat is there again, and stays when it is taken away', () => {
    const g = airfield(), a = add(g, 'jet_fighter', { at: [0, 0], pilot: 'man' }), p = a.pilot as any; g.cam.holder = { on: a.mount('driver') }; g.tick(); a.frame(1 / 60); assert.equal(p.object.visible, false); p.ride(null); g.tick(); a.frame(1 / 60); assert.equal(p.object.visible, true);
    const [out, sits] = [true, false].map((goes) => { const b = add(g, 'trainer', { at: [40, 0], pilot: 'man' }), q = b.pilot as any; g.tick(); if (goes) q.ride(null); b.remove(); return q.alive; }); assert.deepEqual([out, sits], [true, false]);
  });
  test('cloud round a small picture does not fog the large one, but whoever flies in it sees white', () => {
    const g = airfield() as any; g.sky.weather = 'overcast'; const a = add(g, 'trainer', { at: [0, 1300, 0], speed: 55, pilot: false }) as any, air = () => { g.engine.air.density = 0; g.tick(); a.frame(1 / 60); assert.ok(a.flight.sample.cloud > 0.5); return g.engine.air.density; }; g.engine.extra = [{ on: true, eye: { position: a.position }, view: { model: MODELS.betacam } }]; assert.equal(air(), 0); g.engine.extra = []; g.engine.eye.position.copy(a.position); assert.ok(air() > 0.01);
  });
  test('a strip that comes in the middle of a game is known at once', () => { const g = airfield() as any, a = add(g, 'trainer', { at: [0, 0], pilot: false }); g.tick(); assert.equal(a.fields.length, 0); g.place.standing = [{ strips: [{ route: road(0, -600) }] }]; assert.equal(a.fields.length, 1); a.lineUp(); });
  test('the iris of a picture does not hold the world of the flight that is over', async () => {
    const { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm'); setFlagsFromString('--expose-gc'); const sweep = runInNewContext('gc') as () => void, electronics = { manual: {} as any };
    const was = (() => { const g = airfield() as any, a = add(g, 'trainer', { at: [0, 300, 0], speed: 53, pilot: false }) as any; g.looks = [{ cam: { holder: { on: a.mount('driver') } }, eye: { position: a.position }, view: { model: MODELS.film16, electronics, recorder: { meter: new Float32Array(768 * 8).fill(0.07), meterExposure: 1 } } }]; g.tick(); a.frame(1 / 60); assert.ok(electronics.manual.exposure !== undefined); g.vehicles.end(); return new WeakRef(g); })(); for (let i = 0; i < 6; i++) { await new Promise((r) => setImmediate(r)); sweep(); } assert.ok(was.deref() === undefined);
  });
  test('its radar does not draw from the chance of the flight, and a small picture in its cabin shows dials that move', () => {
    const g = airfield(), jet = add(g, 'jet_fighter', { at: [0, 300, 0], speed: 200, pilot: false }) as any; g.engine.eye.position.copy(jet.position); g.tick(); g.engine.eye.position.copy(jet.position); const d = jet.rng.dice; for (let i = 0; i < 30; i++) jet.frame(1 / 60); assert.equal(jet.rng.dice, d);
    const h = airfield() as any, a = add(h, 'trainer', { at: [0, 300, 0], speed: 53, pilot: false }) as any, eye = { position: a.mount('driver').getWorldPosition(new Vector3()) }; h.engine.extra = [{ view: { model: MODELS.betacam }, eye, on: true }]; h.tick(); a.frame(1 / 60); assert.ok(a.craft.panel.t > 0);
  });
  test('two who film out of two cockpits: whoever cuts away gives back his iris, and only his', () => {
    const g = airfield() as any, view = () => ({ model: MODELS.film16, electronics: { manual: {} as any }, recorder: { meter: new Float32Array(768 * 8).fill(0.07), meterExposure: 1 } }), planes = [0, 60].map((x) => add(g, 'trainer', { at: [x, 300, 0], speed: 53, pilot: false }) as any); g.looks = planes.map((p) => { const m = p.mount('driver'); return { cam: { holder: { on: m }, position: m.getWorldPosition(new Vector3()) }, eye: { position: p.position }, view: view() }; });
    const set = () => g.looks.map((l: any) => l.view.electronics.manual.exposure !== undefined); for (const order of [[1, 0], [0, 1]]) { for (const l of g.looks) l.cam.holder ??= l.was; g.tick(); for (const i of order) planes[i].frame(1 / 60); assert.deepEqual(set(), [true, true]); g.looks[1].was = g.looks[1].cam.holder; g.looks[1].cam.holder = null; for (const i of order) planes[i].frame(1 / 60); assert.deepEqual(set(), [true, false]); }
  });
  test('the land it flies over is the one that is there now', () => { const g = airfield() as any, a = add(g, 'bush_plane', { at: [0, 100, 0], speed: 25 }), forest = (h: number) => ({ strips: [], trees: () => 0.7, height: () => h }); g.place.standing.push(forest(10)); assert.equal(a.flown.land(0, 0), 10); g.place.standing.splice(0, 1, forest(700)); g.tick(); assert.equal(a.flown.land(0, 0), 700); });
  test('whoever films in the cabin hears it from inside, on the wing from outside', () => { for (const id of TYPES) { const g = airfield(), a = add(g, id, { at: [0, 300, 0], speed: 50, pilot: false }); for (const [m, inside] of [['shoulder', true], ['driver', true], ['tail', false], ['nose', false]] as const) { const o = a.mount(m); assert.equal(a.shelters(o, o.getWorldPosition(new Vector3())), inside, `${id} ${m}`); } const e = a.craft.eye!; a.object.updateMatrixWorld(true); assert.equal(a.shelters(null, a.object.localToWorld(new Vector3(...e))), true, id); assert.equal(a.shelters(null, a.object.localToWorld(new Vector3(-3, 0.2, 0.5))), false, id); } });
});
describe('on several machines', () => {
  test('a wreck that was mended runs there too, an engine that was patched up gives what it has, and whoever got out before his aircraft went stays', async () => {
    const { share, load } = await import('./shared-lab.ts'); await load();
    const r = await share({ n: 2, play: 4, spec: { controls: 'fly', build(g: any) {
      g.props.material = g.props.flat = () => new MeshStandardMaterial(); const [a, b] = g.players.map((p: any, i: number) => { const t = g.vehicles.add('trainer', { at: [40 * i, 300, 0], speed: 55, pilot: false }); p.fly(t); return t; }), c = g.vehicles.add('trainer', { at: [10, 0], pilot: 'man_denim_jacket' });
      g.run(function* () { yield 0.5; a.flight.wreck('it broke'); b.fail('engine', { seconds: 0.2 }); c.pilot.ride(null); yield 1 / 60; c.remove(); yield 1; a.mend(); a.place([0, 300, 0], 0, 55); b.mend('engine'); b.fail('engine', { seconds: 0.1, power: 0.6 }); }); return { a, b };
    } } });
    assert.deepEqual(r.errors, []); for (const c of r.copies) { const { a, b } = (c.session as any).state; assert.deepEqual([a.wrecked, a.engine.health, a.engine.on, +b.engine.health.toFixed(2), c.run.people.all.length, c.run.vehicles.flying.length], [false, 1, true, c.id ? 0.6 : b.engine.health, 1, 2], c.key); }
  });
});
