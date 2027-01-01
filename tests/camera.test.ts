// The body under the camera: shakes like the people who filmed the tapes we measured, and not at all when the player says so.
import { middleOf, Mounted, Trackside } from '../engine/src/camera/holders.ts';
import { Random } from '../engine/src/core/random.ts';
import { arcs, RoadLine } from '../engine/src/place/roads/line.ts';
import { World } from '../engine/src/world/index.ts';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BoxGeometry, Euler, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { BodyMotion, HOLDS, type HoldId } from '../engine/src/camera/motion.ts';
import { Electronics } from '../engine/src/camera/electronics.ts';
import { MODELS } from '../engine/src/camera/models.ts';

/** Spread of pan, tilt and roll in degrees and of their speed in degrees per second. The plain filter here keeps some of the slow drift that the measuring lab takes out, so pans read about half as much again. */
function film(hold: HoldId, o: { speed?: number; rough?: number; shake?: number; seed?: number; seconds?: number } = {}) {
  const m = new BodyMotion(HOLDS[hold], o.seed ?? 5), e = new Euler(0, 0, 0, 'YXZ'), at = new Vector3(), a: number[][] = [], n = 60 * (o.seconds ?? 60);
  m.shake = o.shake ?? 1;
  for (let i = -600; i < n; i++) { at.z -= (o.speed ?? 0) / 60; m.step(1 / 60, { position: at, speed: o.speed ?? 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0, rough: o.rough }); if (i >= 0) { e.setFromQuaternion(m.quaternion, 'YXZ'); a.push([e.y, e.x, e.z].map((v) => v * 57.29578)); } }
  const slow = 1 - Math.exp(-2 * Math.PI * 0.5 / 60), out = { shake: [0, 0, 0], speed: [0, 0, 0], last: a.at(-1)! };
  for (let k = 0; k < 3; k++) { let f = a[0][k], b = f, s2 = 0, v2 = 0, p = 0; for (let i = 1; i < a.length; i++) { f += (a[i][k] - f) * slow; b += (f - b) * slow; const q = a[i][k] - b; if (i > 120) { s2 += q * q; v2 += ((q - p) * 60) ** 2; } p = q; } out.shake[k] = Math.sqrt(s2 / (a.length - 121)); out.speed[k] = Math.sqrt(v2 / (a.length - 121)); }
  return out;
}
const between = (v: number, lo: number, hi: number, what: string) => assert.ok(v >= lo && v <= hi, `${what}: ${v.toFixed(2)}, real tapes ${lo} to ${hi}`);

describe('camera in human hands', () => {
  test('standing still: a third to half a degree, about two degrees a second', () => { const r = film('hand'); between(r.shake[0], 0.2, 1.5, 'pan'); between(r.shake[1], 0.15, 0.7, 'tilt'); between(r.speed[1], 1.2, 4.5, 'tilt speed'); });
  test('walking through a wood: one to three degrees', () => { const r = film('hand', { speed: 1.4, rough: 1 }); between(r.shake[0], 0.8, 4.5, 'pan'); between(r.shake[1], 0.8, 3, 'tilt'); between(r.speed[0], 5, 17, 'pan speed'); });
  test('a smooth floor shakes less than a forest floor', () => assert.ok(film('hand', { speed: 1.4, rough: 0.1 }).shake[1] < film('hand', { speed: 1.4, rough: 1 }).shake[1] * 0.75));
  test('a tripod is almost still', () => assert.ok(film('tripod').shake[0] < 0.1));
  test('shake 0 keeps the picture steady, whatever the legs do', () => { const r = film('hand', { speed: 4.6, shake: 0 }); assert.ok(Math.max(...r.shake) < 0.001, r.shake.join()); });
  test('the same seed moves the same way', () => { assert.deepEqual(film('hand', { speed: 2, seconds: 5 }).last, film('hand', { speed: 2, seconds: 5 }).last); assert.notDeepEqual(film('hand', { seconds: 5, seed: 1 }).last, film('hand', { seconds: 5, seed: 2 }).last); });
});
describe('exposure after a flash', () => {
  /** The gain in stops while a grey card is lit with so many lux, field by field. `slow` leaves the fast control out. */
  const watch = (lux: (t: number) => number, seconds: number, slow = false): number[] => {
    const m: any = slow ? { ...MODELS.vhs, film: {} } : MODELS.vhs, e = new Electronics(m), out: number[] = []; let meter: Float32Array | undefined, at = 0;
    for (let i = 0; i < seconds * 60; i++) { const s = e.update(1 / 60, meter, at, () => 0.5); out.push(Math.log2(s.exposure)); at = s.exposure; meter = new Float32Array(32 * 24 * 8); const l = (lux(i / 60) * 0.3 * at) / Math.PI; for (let k = 0; k < 768; k++) { meter.fill(l, k * 8, k * 8 + 3); meter[k * 8 + 4] = meter[k * 8 + 5] = 0.3; meter[k * 8 + 6] = l > 1 ? 1 : 0; } }
    return out;
  };
  const shot = (dark: number, flash: number) => (t: number) => (Math.abs(t - 3) < 0.005 ? flash : dark), most = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  test('a shot in the dark: the next fields are one to three stops darker, and it comes back within a second', () => {
    const r = watch(shot(1, 300), 5), before = r[179], low = Math.min(...r.slice(181, 186)); assert.ok(before - low > 1 && before - low < 3.3, `${before - low} stops`);
    assert.ok(before - r[181 + 12] > 0.5, 'not back after a fifth of a second'); assert.ok(before - r[181 + 60] < 0.35, `${before - r[181 + 60]} left after a second`);
  });
  test('one that is told to settle at once does: it neither swings from black to white nor ends as no number, at any rate of pictures', () => {
    for (const seconds of [0, 0.04, 0.1]) for (const rate of [30, 18]) { const e = new Electronics({ ...MODELS.vhs, electronics: { ...MODELS.vhs.electronics, aeSeconds: seconds } }), m = new Float32Array(32 * 24 * 8), out: number[] = []; let x = 1e-3; for (let i = 0; i < rate * 6; i++) { const l = (i > rate * 2 && i < rate * 4 ? 900 : 30) * x; for (let k = 0; k < 768; k++) { m.fill(l, k * 8, k * 8 + 3); m[k * 8 + 4] = m[k * 8 + 5] = 0.3; } x = e.update(1 / rate, m, x, () => 0.5).exposure; out.push(Math.log2(x)); }
      const of = (t: number) => out[Math.round(t * rate)]!, last = out.slice(-rate); assert.ok(Math.max(...last) - Math.min(...last) < 0.1 && of(3.9) < of(1.9) - 3 && Math.abs(of(2.6) - of(3.9)) < 0.3, `${seconds} s, ${rate} a second: ${[1.9, 2.6, 3.9, 5.9].map((t) => of(t).toFixed(1))} stops`); }
  });
  test('by daylight, and on film, nothing of it', () => { assert.ok(most(watch(shot(20000, 20300), 5), watch(shot(20000, 20300), 5, true)) < 1e-9); assert.ok(most(watch(shot(3000, 60000), 5), watch(shot(3000, 60000), 5, true)) < 1e-9, 'no gain in use, nothing to take away'); });
  test('pans from a dark room to a window go as slowly as ever', () => { for (const fields of [15, 40, 120]) { const pan = (t: number) => 2 * 2 ** (8 * Math.min(1, Math.max(0, (t - 3) * 60 / fields))); assert.ok(most(watch(pan, 6), watch(pan, 6, true)) < 1e-9, `${fields} fields`); } });
  test('police strobes and dying tubes do not make the picture pump', () => {
    const strobe = (t: number) => ((t * 2.4) % 1 < 0.25 ? 60 : 4), tube = (t: number) => { const w = Math.sin(t * 47) * Math.sin(t * 13.7) + Math.sin(t * 3.1); return w > -0.1 ? 3 : 38; }; // as the lamps of the engine flicker
    for (const f of [strobe, tube]) assert.ok(most(watch(f, 30).slice(240), watch(f, 30, true).slice(240)) < 0.12);
  });
});
test('every camera model is complete', () => { for (const [id, m] of Object.entries(MODELS) as [string, any][]) { assert.equal(m.id, id); assert.ok(m.about.length > 20); assert.ok(m.tape || m.film, `${id} records on nothing`); assert.ok(m.rate === (m.film ? 24 : 60)); } });
test('a shot is rated as an editor would', async () => {
  const { rate } = await import('../engine/src/camera/shot.ts'), good = { seen: true, x: 0.45, y: 0.3, size: 2.2, face: 0.9, steady: 0.95, lux: 400 }, at = (o: object) => rate({ ...good, ...o }).score;
  assert.ok(at({}) > 0.85, `${at({})}`); assert.equal(rate(good).kind, 'medium'); assert.equal(rate({ ...good, seen: false }).kind, null); assert.equal(at({ seen: false }), 0);
  for (const [why, o] of Object.entries({ 'his back': { face: -1 }, 'at the edge': { x: 0.97 }, 'far away': { size: 0.15 }, 'smeared': { steady: 0 }, 'in the dark': { lux: 0.05 }, 'head cut off': { y: 0.01 } })) assert.ok(at(o) < at({}) * 0.72, `${why}: ${at(o).toFixed(2)}`);
});
test('whoever rides along looks round without tilting the horizon', () => {
  const plane = new Object3D(); plane.rotation.set(0, 0.7, 0); plane.updateMatrixWorld(true);
  for (const down of [-22, 0, 12]) for (const yaw of [-85, 40, 85]) {
    const m = new Mounted(plane, new Vector3(0.2, 1, 0.6), [8, down], 0.6, () => ({ rpm: 0, load: 0, rough: 0 }), 1), eye = { position: new Vector3(), quaternion: new Quaternion() } as any; m.shake = 0; m.upright = plane; m.glance = { yaw, pitch: 0 };
    for (let i = 0; i < 240; i++) m.step(1 / 60, eye); const right = new Vector3(1, 0, 0).applyQuaternion(eye.quaternion), front = new Vector3(0, 0, -1).applyQuaternion(eye.quaternion);
    assert.ok(Math.abs(Math.asin(right.y)) < 0.02, `looking ${yaw} to the side with the lens ${down} down tilts by ${((Math.asin(right.y) * 180) / Math.PI).toFixed(1)} degrees`); assert.ok(Math.abs((Math.asin(front.y) * 180) / Math.PI - down) < 1.5, 'and the lens stays as low as it was');
  }
});
test('whoever films from a seat turns to what is to be seen, and comes back', () => {
  const plane = new Object3D(); plane.position.set(40, 3, -7); plane.rotation.set(0.1, 0.7, 0); plane.updateMatrixWorld(true); const eye = { position: new Vector3(), quaternion: new Quaternion() } as any, m = new Mounted(plane, new Vector3(0.2, 1, 0.6), [-8, -10], 0.6, () => ({ rpm: 0, load: 0, rough: 0 }), 1), run = (s: number) => { for (let i = 0; i < s * 60; i++) m.step(1 / 60, eye); return new Vector3(0, 0, -1).applyQuaternion(eye.quaternion); }; m.shake = 0; m.upright = plane;
  const before = run(2).clone(), guest = new Vector3(-1.5, 0.6, 0.1).applyMatrix4(plane.matrixWorld); m.attend(guest, { delay: 0.3, seconds: 5, shot: 1 }); assert.ok(run(0.25).angleTo(before) < 0.03, 'he needs a moment'); const at = run(4).clone(), off = guest.clone().sub(eye.position).normalize(); assert.ok(at.angleTo(off) < 0.06, `${((at.angleTo(off) * 180) / Math.PI).toFixed(1)} degrees beside it`); assert.ok(run(6).angleTo(before) < 0.03, 'and never comes back');
});
test('a camera aims at the middle of what one sees of a thing, where it is now', () => {
  const car = new Object3D(), body = new Mesh(new BoxGeometry(1.7, 1.2, 4.2)), wheel = new Mesh(new BoxGeometry(0.2, 0.6, 0.6)), parked = new Mesh(new BoxGeometry(1, 1, 1)), away = new Object3D();
  body.position.y = 0.8; wheel.position.set(0.8, 0.3, 1.2); parked.position.y = 240; away.add(parked); away.visible = false; car.add(body, wheel, away); car.updateMatrixWorld(true);
  // It has driven on since the last picture: nobody has moved the parts along yet.
  car.position.set(300, 40, -900); assert.ok(Math.abs(middleOf(car)! - 40.7) < 0.01, `${middleOf(car)}`); body.visible = wheel.visible = false; assert.equal(middleOf(car), null);
});
describe('whoever works the camera by hand', () => {
  /** What the light meter reads: `light(x, y)` in the scene, x and y from -1 to 1, y down; `warm` like a bulb. The loop runs until it has settled. */
  const settle = (id: 'betacam' | 'hi8', light: (x: number, y: number) => number, o: { spot?: { x: number; y: number; w: number; h: number }; warm?: boolean; wheel?: boolean | 'day'; seconds?: number; e?: Electronics } = {}) => {
    const e = o.e ?? new Electronics(MODELS[id]); e.spot = o.spot ?? null; e.wheel = o.wheel ?? false; let exposure = 1e-3, m = new Float32Array(32 * 24 * 8);
    for (let i = 0; i < 60 * (o.seconds ?? 6); i++) { m = new Float32Array(32 * 24 * 8); for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) { const l = light((x - 15.5) / 16, (y - 11.5) / 12) * exposure, k = (y * 32 + x) * 8; m[k] = l * (o.warm ? 1.35 : 1); m[k + 1] = l * (o.warm ? 0.95 : 1); m[k + 2] = l * (o.warm ? 0.42 : 1); m[k + 3] = 0.5; m[k + 4] = m[k + 5] = 0.3; m[k + 6] = l > 1 ? 1 : 0; } exposure = e.update(1 / 60, m, exposure, () => 0.5).exposure; }
    return { e, exposure };
  };
  const face = { x: 0.1, y: -0.3, w: 0.12, h: 0.22 }, onFace = (x: number, y: number) => ((x - face.x) / face.w) ** 2 + ((y - face.y) / face.h) ** 2 < 1;
  test('a face in the lamp keeps its skin against the black of the night; a home camcorder burns it out', () => {
    const night = (x: number, y: number) => (onFace(x, y) ? 90 : 0.6), crew = settle('betacam', night, { spot: face }).exposure * 90, alone = settle('betacam', night).exposure * 90; assert.ok(crew > 0.45 && crew < 0.85, `the crew: ${crew.toFixed(2)} of white`); assert.ok(alone > 1.3, `the light meter alone: ${alone.toFixed(2)}`);
  });
  test('against a bright sky he opens a little, not so far that the sky is lost', () => {
    const sky = (x: number, y: number) => (onFace(x, y) ? 400 : 9000), a = settle('betacam', sky).exposure, b = settle('betacam', sky, { spot: face }).exposure; assert.ok(b / a > 1.3 && b / a < 1.75, `${(b / a).toFixed(2)} times`);
  });
  test('set up in a car the camera leaves a night darker than by hand, darker where there are no lamps, and never black; a day is a day', () => {
    const by = (light: number, outlook: boolean): number => { const e = new Electronics(MODELS.hi8); e.outlook = outlook; return settle('hi8', () => light, { e }).exposure; }, less = (light: number): number => Math.log2(by(light, false) / by(light, true));
    assert.ok(Math.abs(less(3000)) < 0.05, `by day ${less(3000).toFixed(2)} stops less`); const city = less(1.5), wood = less(0.4); assert.ok(city > 0.3 && city < 1.8, `in a street ${city.toFixed(2)} stops less`); assert.ok(by(0.4, true) > by(1.5, true) * 1.2, 'it still opens further where it is darker'); assert.ok(wood < 2.2, `where nothing shines ${wood.toFixed(2)} stops less`);
  });
  test('in the open by day he leaves the filter alone, however golden the light on brown ground', () => { const e = settle('betacam', () => 50, { wheel: 'day', warm: true, seconds: 8 }).e; assert.ok(e.kelvin > 5000, `${e.kelvin}`); });
  test('from daylight into lamp light he turns the filter wheel, two seconds late, and back again', () => {
    const e = settle('betacam', () => 50, { wheel: true }).e; assert.ok(e.kelvin > 5000); settle('betacam', () => 50, { e, wheel: true, warm: true, seconds: 1.5 }); assert.ok(e.kelvin > 5000, 'not at once'); settle('betacam', () => 50, { e, wheel: true, warm: true, seconds: 2 }); assert.ok(e.kelvin < 3500, `${e.kelvin}`); settle('betacam', () => 50, { e, wheel: true, seconds: 3 }); assert.ok(e.kelvin > 5000);
    assert.ok(settle('betacam', () => 50, { warm: true }).e.kelvin > 5000, 'nobody there: it stays as it was set');
  });
});

test('nobody films from right behind a lit sign beside the road, if he can stand a few steps further on', () => {
  const places = (sign: boolean): (Vector3 & { worth: number })[] => {
    const g: any = { scene: new Object3D(), rng: new Random(1), log() {}, engine: {} }; g.world = new World(g); const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new Mesh(new BoxGeometry(w, h, d)); m.position.set(x, y, z); g.world.add(m); }; box(80, 1, 800, 0, -0.5, 0);
    const route = new RoadLine(arcs([[0, 300], [0, 0], [0, -300]], () => 200, false), { lanes: 3, laneWidth: 3.25 }), d = route.nearest(new Vector3(0, 0, 0)).distance, x = (3 * 3.25) / 2 + 1.1; if (sign) box(0.9, 3.4, 0.2, x, 1.7, -4);
    return (new Trackside(g, route as any, () => new Object3D(), 170, new Random(3), () => {}) as any).places(d);
  };
  const free = places(false), veiled = places(true), hit = free.map((p, i) => ({ p, lost: p.worth - veiled[i]!.worth })).filter((q) => q.lost > 3); assert.equal(free.length, veiled.length); assert.ok(hit.length > 0, 'the place behind the sign is worth as much as before');
  for (const { p } of hit) assert.ok(p.x > 5 && p.x < 7 && Math.abs(p.z + 4) < 7, `${p.toArray()} is not behind the sign`); assert.ok(free.filter((p, i) => p.x > 5 && p.x < 7 && free[i]!.worth - veiled[i]!.worth < 0.01).length > 1, 'and there are places beside it');
});

const { Cam } = await import('../engine/src/camera/index.ts'), { shapeOf } = await import('../engine/src/camera/frame.ts'), { FILM, headingTo, Operator } = await import('../engine/src/camera/holders.ts'), { Card, engineOn, play } = await import('./card-lab.ts');
const e = engineOn(new Card()), v = e.view, camera = (more: object = {}): InstanceType<typeof Cam> => { const g: any = { engine: e, scene: e.scene, time: 0, rng: new Random(1), world: { sees: () => true, point: (a: number[]) => new Vector3(...a) }, player: { torch: {} }, sky: {}, sound: { contact() {} }, ...more }; if ((more as any).real) g.world = new World(g); return new Cam(g); }, steps = (c: InstanceType<typeof Cam>, n: number): void => { for (let i = 0; i < n; i++) c.step(1 / 60); };
describe('what a game asks of its camera', () => {
  test('is explained when it cannot be meant, instead of poisoning the picture', () => {
    const c = camera(), o = new Object3D(); for (const [at, look] of [[[0, 1.2]], [[0, NaN, 1]], [[0, 1, -2], [180]], [[0, 1, -2], [NaN, 0]], [[0, , 0]], [[0, 1, -2], [180, ,]]] as any[]) assert.throws(() => c.mount(o, at, look ? { look } : {}), /cam\.mount: (?:the place|look) is/);
    assert.throws(() => c.mount(o, [0, 0, 0], { fov: 200 }), /200 degrees/); assert.throws(() => c.drop({ push: [1, 0] as any }), /push is \[1,0\]/); for (const m of [null, { rate: 60 }, { ...MODELS.vhs, tape: undefined }, { ...MODELS.vhs, sensor: null }] as any[]) assert.throws(() => c.use(m), /cam\.use/);
    for (const f of ['inFrame', 'maySee', 'onScreen'] as const) for (const x of [undefined, null, 30, 'dale', {}] as any[]) assert.throws(() => c[f](x), new RegExp(`cam\\.${f}: .* is no place[^]*a person or a thing`));
    c.mount(o, new Vector3(0, 1.2, -2) as any); steps(c, 1); assert.deepEqual(e.eye.position.toArray(), [0, 1.2, -2]); c.use({ ...MODELS.vhs, lens: { ...MODELS.vhs.lens, fov: 70 } }); assert.equal(v.model.lens.fov, 70); c.use('vhs');
  });
  test('looks the same way on every screen, for the rules of a game rest on it; and nothing goes or comes that the narrowest window shows', () => {
    const head = new Object3D(), man = { position: new Vector3(0, 0, -4), heading: 180, joint: () => head }; head.position.set(0, 1.6, -4); const ways = [4 / 3, 0.3, 3].map((a) => { v.shape = shapeOf(a); const c = camera(); c.tripod([0, 1.5, 0], man as any); c.zoom(1.3, { snap: true }); steps(c, 1); return [...e.eye.quaternion.toArray(), c.shot(man as any).score]; });
    assert.deepEqual(ways[1], ways[0]); assert.deepEqual(ways[2], ways[0]); v.shape = shapeOf(0.3); e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); const c = camera(); for (let y = 1.6; y < 4; y += 0.02) { const p = new Vector3(0, y, -1); if (c.onScreen(p)) assert.ok(c.maySee(p), `${y}`); } v.shape = shapeOf(4 / 3);
  });
  test('every window shows all of the 4:3 picture if the game wants it, and nothing else about it changes; the next run begins without', () => {
    e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); const c = camera(), t = Math.tan((c.fov * Math.PI) / 360), corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => new Vector3(x! * t * 3.98, 1.6 + y! * t * 0.75 * 3.98, -4)), free = { seen: false }, cut = (): number => corners.filter((p) => !c.onScreen(p, free)).length, all = (): unknown => corners.map((p) => c.inFrame(p, free)), was = all();
    try { for (const a of [0.46, 0.75, 21 / 9, 3.5]) {
      c.whole = false; v.resize(shapeOf(a)); assert.ok(cut() > 0, `at ${a.toFixed(2)} a corner is outside`); const { x, y } = c.sees; c.whole = true; assert.equal(cut(), 0, `at ${a.toFixed(2)}`); assert.ok(c.sees.x > x && c.sees.y > y && Math.abs(c.sees.x / c.sees.y - v.shape.aspect) < 1e-6); assert.deepEqual(all(), was, 'the rules ask the same picture');
      v.face(e.eye.position, e.eye.quaternion); assert.deepEqual({ ...v.sees }, { ...c.sees }, 'the lens takes in as much as it says'); for (let y = 1.6; y < 20; y += 0.25) for (const p of [new Vector3(0, y, -4), new Vector3((y - 1.6) * 2, 1.6, -4)]) if (c.onScreen(p, free)) assert.ok(c.maySee(p, free), 'what anybody sees may be seen');
    } v.resize(shapeOf(16 / 9)); assert.equal(v.shape.whole, true, 'another window keeps it'); camera(); assert.equal(v.shape.whole, false); } finally { v.resize(shapeOf(4 / 3)); }
  });
  test('about a person is answered for all of him and not for his feet, about a thing for its middle, and a place may be written as everywhere else', () => {
    const c = camera({ real: true }), g = (c as any).g, wall = (high: number): Mesh => g.world.add(new Mesh(new BoxGeometry(8, high, 0.2)), { at: [0, high / 2, -3] }), parts: Record<string, [number, number]> = { head: [0, 1.65], chest: [0, 1.3], hips: [0, 0.95], leftUpperArm: [0.2, 1.35], rightUpperArm: [-0.2, 1.35], leftHand: [0.3, 0.8], rightHand: [-0.3, 0.8], leftFoot: [0.1, 0.06], rightFoot: [-0.1, 0.06] }, all = Object.fromEntries(Object.entries(parts).map(([k, [x, y]]) => { const o = new Object3D(); o.position.set(x, y, -5); return [k, o]; }));
    const dale: any = { position: new Vector3(0, 0, -5), object: new Object3D(), joint: (n: string) => all[n] }; g.world.add(new Mesh(new BoxGeometry(60, 0.2, 60)), { at: [0, -0.1, 0] }); e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); let w = wall(1.2);
    assert.equal(c.maySee(dale.position), false, 'his feet are behind the wall'); assert.equal(c.maySee(dale), true, 'and all the rest of him is in full view'); assert.ok(Math.abs(c.inFrame(dale)!.y - c.inFrame([0, 1.65, -5])!.y) < 1e-9, 'asked where he is, it says where his head is'); assert.equal(c.maySee([0, -5]), false, 'the ground there'); assert.equal(c.maySee([0, -5], { seen: false }), true);
    g.world.remove(w); w = wall(2.4); assert.equal(c.maySee(dale), false); assert.equal(c.maySee(dale, { seen: false }), true); assert.equal(c.inFrame(dale), null); g.world.remove(w); all.leftHand!.position.set(2.2, 1.2, -5); w = wall(2.4); w.position.x = -3; w.updateMatrixWorld(); g.world.remove(w); g.world.add(w, { at: [-3, 1.2, -3] }); assert.equal(c.maySee(dale), true, 'a hand that sticks out');
    g.world.remove(w); const crate = g.world.add(new Mesh(new BoxGeometry(1, 1, 1)), { at: [0, 0.5, -8] }), hid = wall(0.8); assert.ok(c.inFrame(crate), 'a solid thing is not in its own way'); assert.equal(c.maySee([0, 0.1, -8]), false); assert.equal(c.maySee(crate), true, 'its upper corners show over the wall'); g.world.remove(hid); g.world.remove(crate);
  });
  test('about a thing that is hidden until nobody looks is answered for all of it, as it will stand there, and not for a point', () => {
    const c = camera(), box = (): Mesh => new Mesh(new BoxGeometry(12, 3, 3)), hid = box(), other = box(); e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); hid.visible = false; let ends = 0; for (let x = 0; x < 60; x += 0.5) { for (const o of [hid, other]) o.position.set(x, 1.5, -30); assert.equal(c.maySee(hid), c.maySee(other), `${x} m to the side`); if (c.maySee(other) && !c.maySee(other.position)) ends++; hid.visible = true; } assert.ok(ends > 5, 'for a few metres only its end is in the picture');
  });
  test('about a thing whose parts move, come later or are many of a kind is answered for where they are now; a car says how large it is', () => {
    const c = camera(), at = (o: Object3D): boolean[] => { (e as any).tick++; return [c.maySee(o), !!c.inFrame(o)]; }, box = (x: number): Mesh => { const m = new Mesh(new BoxGeometry(1, 1, 1)); m.position.x = x; return m; }; e.eye.quaternion.identity(); e.eye.position.set(0, 0, 0);
    const pile = new Object3D(); pile.position.set(60, 0, -10); assert.deepEqual(at(pile), [false, false], 'nothing there yet'); const crate = box(-60); pile.add(crate); assert.deepEqual(at(pile), [true, true], 'a part of it has come'); crate.position.x = 40; assert.deepEqual(at(pile), [false, false], 'and gone elsewhere'); crate.position.x = -60; crate.visible = false; assert.deepEqual(at(pile), [false, false]);
    const sheet = box(0), P = sheet.geometry.attributes.position as any; sheet.position.z = -10; assert.deepEqual(at(sheet), [true, true]); for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + 50); P.needsUpdate = true; assert.deepEqual(at(sheet), [false, false], 'its corners have moved away');
    const many = new InstancedMesh(new BoxGeometry(), undefined, 3); many.position.x = 40; const put = (x: number): void => { for (let i = 0; i < 3; i++) many.setMatrixAt(i, new Matrix4().setPosition(x + i, 0, -10)); many.instanceMatrix.needsUpdate = true; }; put(-41); assert.deepEqual(at(many), [true, true]); put(20); assert.deepEqual(at(many), [false, false]); many.count = 0; assert.equal(at(many)[0], false);
    let x = 0; while (c.maySee([x, 0, -10])) x += 0.1; const car: any = { object: new Object3D(), half: [0.9, 0.7, 2.2], position: new Vector3(x + 0.4, 0, -10) }; car.object.position.copy(car.position); assert.equal(c.maySee(car.position), false); assert.equal(c.maySee(car), true, 'its side is in the picture, though nothing of it has been drawn yet'); const size: any = new Object3D(); size.name = 'size'; size.geometry = new BoxGeometry(1.8, 1.4, 4.4).translate(0, 0.7, 0); car.object.userData.vehicle = true; car.object.add(size); const door = box(0.9); door.position.y = 9; for (const drawn of [false, true]) { if (drawn) car.object.add(door); car.object.position.x = x + 0.4; assert.equal(c.maySee(car.object), true, 'and so for whoever asks about its object'); car.object.position.x = 0; assert.ok(Math.abs(c.inFrame(car.object)!.y - c.inFrame(car)!.y) < 1e-6, drawn ? 'whatever of it is drawn right now' : 'nothing is drawn'); (e as any).tick++; }
    // One of many parts is not measured each time, but soon enough.
    const wood = new Object3D(); for (let i = 0; i < 80; i++) wood.add(box(60 + i)); wood.position.z = -10; assert.deepEqual(at(wood), [false, false]); wood.children[3]!.position.x = 0; let n = 0; while (!at(wood)[0]) n++; assert.ok(n > 0 && n <= 10, `${n} steps later`);
  });
  test('what hangs in a hidden part of a thing does not count, as it is not drawn; and to draw a mark over a thing changes nothing of what the rules are told', () => {
    const c = camera(), box = (x: number, y = 0): Mesh => { const m = new Mesh(new BoxGeometry(1, 1, 1)); m.position.set(x, y, 0); return m; }; e.eye.quaternion.identity(); e.eye.position.set(0, 0, 0);
    const chest = new Object3D(), loot = new Object3D(); chest.position.z = -10; loot.add(box(0, 90)); loot.visible = false; chest.add(box(0), loot); assert.ok(c.inFrame(chest) && c.onScreen(chest) && c.maySee(chest), 'with what lies hidden 90 m above it'); loot.visible = true; (e as any).tick++; assert.equal(c.inFrame(chest), null, 'when that is shown its middle is up there');
    const comes = (drawn: boolean): number => { const wood = new Object3D(); for (let i = 0; i < 80; i++) wood.add(box(60 + i)); wood.position.z = -10; (e as any).tick++; if (drawn) c.onScreen(wood); for (let n = 0; n < 30; n++) { (e as any).tick++; if (!n) for (const o of wood.children) o.position.x = 0; if (c.maySee(wood)) return n; if (drawn) c.onScreen(wood); } return 99; }; assert.deepEqual([comes(true), comes(false)], [0, 0], 'steps until it is seen, with a mark over it and without');
  });
  test('about a thing that somebody has measured before its corners moved is answered for where they are', () => {
    const c = camera(), sheet = new Mesh(new BoxGeometry(1, 1, 1)), P = sheet.geometry.attributes.position as any; e.eye.quaternion.identity(); e.eye.position.set(0, 0, 0); sheet.position.set(60, 0, -10); sheet.geometry.computeBoundingBox(); for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) - 60); P.needsUpdate = true; assert.equal(c.maySee(sheet), true); assert.ok(c.inFrame(sheet));
  });
  test('a large thing behind a fence is seen between its posts, one behind a wall is not', () => {
    const c = camera({ real: true }), g = (c as any).g, add = (w: number, h: number, x: number, z: number): Mesh => g.world.add(new Mesh(new BoxGeometry(w, h, 0.2)), { at: [x, h / 2, z] }); e.eye.quaternion.identity(); e.eye.position.set(0, 1.4, 0); const board = new Mesh(new BoxGeometry(4, 2, 0.1)); board.position.set(0, 1.4, -12); const posts = [-0.96, 0, 0.96].map((x) => add(0.3, 4, x, -6));
    assert.deepEqual([c.maySee([0, 1.4, -12]), c.maySee([1.9, 1.4, -12]), c.maySee([-1.9, 1.4, -12])], [false, false, false], 'a post stands before its middle and before either end'); assert.equal(c.maySee(board), true); for (const p of posts) g.world.remove(p); const wall = add(9, 4, 0, -6); assert.equal(c.maySee(board), false); g.world.remove(wall); assert.equal(c.maySee(board), true);
  });
  test('only the camera that is heard hands out the wireless microphone: the second picture films somebody else, and he whom the first one films goes on wearing it', () => {
    const one = (name: string): any => { const o = new Object3D(); return { name, position: o.position, object: o, heading: 0, speed: 0, alive: true, say() {}, joint: () => o }; }, [dale, norm] = [one('Dale'), one('Norm')], sound: any = { contact() {}, wears: null }, c = camera({ sound }), g = (c as any).g; g.cam = c; c.use('betacam'); c.film(dale, { style: 'news' }); assert.ok(sound.wears === dale, 'the first one'); const second = c.inset(); second.film(norm, { style: 'news' }); assert.ok(sound.wears === dale, 'the second picture takes it away'); second.film(new Object3D() as any, { style: 'sports' }); assert.ok(sound.wears === dale);
    const other = new Cam(Object.assign(Object.create(g), { looks: [{ cam: c }] })); other.film(norm, { style: 'cops' }); assert.ok(sound.wears === dale, 'and so does the camera of somebody else'); c.film(norm, { style: 'cops' }); assert.ok(sound.wears === norm); c.end(); other.end(); c.use('vhs');
  });
  test('about one of two who share a picture is answered for that one', () => { const a = { position: new Vector3(0, 0, -4), torch: {} }, b = { position: new Vector3(3, 0, -4) }; e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); const c = camera({ player: a, present: [a, b] }); assert.deepEqual([c.shot(a as any).seen, c.shot(b as any).seen], [true, false]); });
  test('about a player as about the body he wears: his head and face, not his knees', () => {
    const joint = new Object3D(); joint.position.set(0, 1.65, -2); joint.updateMatrixWorld(true); const body = { position: new Vector3(0, 0, -2), heading: 180, object: new Object3D(), joint: () => joint }, a = { position: body.position, head: new Vector3(0, 1.62, -2), heading: 180, person: body, figure: body, torch: {} }, bare = { position: new Vector3(0, 0, -2), head: new Vector3(0, 1.62, -2), figure: null };
    e.eye.quaternion.identity(); e.eye.position.set(0, 1.6, 0); const c = camera({ player: a, present: [a] }), of = (t: any) => { const { seen, kind, score } = camera({ player: a, present: [a] }).shot(t); return { seen, kind, score }; }; assert.equal(c.shot(a as any).seen, true); assert.deepEqual(of(a), of(body)); assert.equal(of(bare).seen, true);
  });
  test('a walk ends when a camera of the game\'s own takes over, a glitch of no length is none, and another machine keeps the lamp it was given', () => {
    const c = camera({ real: true }), walk = c.along([[0, 0], [0, -2]], null, { seconds: 1 }); steps(c, 1); c.holder = { step() {}, hit() {}, shake: 1, handling: 0 } as any; assert.equal(walk.done, true); c.glitch(1, 0); c.glitch(0.5, 0.5); steps(c, 8); assert.equal(v.electronics.damage, 0.5);
    const l = c.lampObject; l.on = true; l.level = 0.4; l.flicker = 0.7; c.use('betacam'); assert.ok(c.lampObject === l); assert.deepEqual([l.on, l.level, l.flicker, l.lm], [true, 0.4, 0.7, 800]); c.use('vhs'); c.end();
  });
  test('a camera that is dropped lies on the ground, from however high; the stand by a track does not shake for whoever wants none', () => {
    const c0 = camera({ real: true }), g = (c0 as any).g; g.world.add(new Mesh(new BoxGeometry(30, 0.02, 30)), { at: [0, -0.01, 0] }); for (const h of [3, 60, 200]) { e.eye.position.set(0, h, 0); const c = new Cam(g); c.drop({ push: [0, 0, 0] }); steps(c, 900); assert.ok(Math.abs(c.position.y - 0.07) < 0.01, `from ${h} m: ${c.position.y}`); }
    const roof = new Mesh(new BoxGeometry(5, 0.04, 5)); g.world.add(roof, { at: [0, 1.88, 0] }); e.eye.position.set(0, 1.6, 0); const low = new Cam(g); low.drop({ push: [0, -6, 0] }); let high = 0; for (let i = 0; i < 180; i++) { steps(low, 1); high = Math.max(high, low.position.y); } g.world.remove(roof); assert.ok(high < 1.61 && Math.abs(low.position.y - 0.07) < 0.01, `under a ceiling: up to ${high}, then ${low.position.y}`);
    const c = camera(); c.trackside({ length: 100, at() {}, nearest: () => ({ distance: 5 }), cameras: [{ position: new Vector3(0, 2, 0), from: 0, to: 99 }] } as any, { position: new Vector3(0, 0, -8) } as any); steps(c, 1); c.holder!.shake = 0; steps(c, 1); assert.equal((c.holder as any).stand.shake, 0);
  });
  test('two who stand far apart are filmed from between them', () => { const g: any = { engine: e, world: { sees: () => true, ground: () => ({ y: 0 }), walk() {}, ray: () => null } }, mate = { position: new Vector3(8, 0, 0) }, o = new Operator(g, { position: new Vector3() } as any, FILM.news, 1, new Random(1)) as any; o.with(mate); o.step(1 / 60, e.eye); const one = headingTo(o.position, o.subject), two = headingTo(o.position, mate.position); assert.ok(Math.abs(o.c.heading - (one + 0.45 * (two - one))) < 1e-6 && Math.abs(two - one) > 0.1); });
  test('and where both cannot be in it, one of them stays in the picture', () => { for (const z of [1, 2.5]) for (const x of [18, -18, 6]) { const g: any = { engine: e, world: { sees: () => true, ground: () => ({ y: 0 }), walk() {}, ray: () => null } }, mate = { position: new Vector3(x, 0, 0) }, o = new Operator(g, { position: new Vector3() } as any, FILM.news, 1, new Random(1)) as any; o.with(mate); v.electronics.zoom = z; o.position.set(0, 0, 3); o.deep = true; const was = o.place; o.place = () => null; o.started = true; o.step(1 / 60, e.eye); o.place = was; v.electronics.zoom = 1; const off = Math.abs(((o.c.heading - headingTo(o.position, o.subject) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), half = Math.atan(Math.tan((v.model.lens.fov * Math.PI) / 360) / z); assert.ok(!o.deep || off < half * 0.8, `${x} m, zoom ${z}: ${off} of ${half}`); } });
  test('and the copy of the tape follows what moves where the lens shows it, and so does the light meter, also through a lens that bends', async () => { for (const id of ['vhs', 'onboard'] as const) { v.setModel(MODELS[id]); await play(e, 3); const { copy, meter, lens } = (v.recorder as any).u; assert.ok(v.overscan > 1); for (const u of [copy.value, meter.value]) assert.deepEqual([u.overscan, u.bend, u.aspect], [v.overscan, lens.value.k1, lens.value.aspect]); assert.equal(lens.value.k2, lens.value.k1 * 0.25); } assert.ok((v.recorder as any).u.meter.value.bend > 0.1); v.setModel(MODELS.vhs); });
});
