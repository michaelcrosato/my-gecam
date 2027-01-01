// A camera on a stand: how high it stands, how it frames somebody at every zoom, who turns it, and what it says when it hangs in a wall.
import { load, play, slab, V } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type * as THREE from 'three/webgpu';

before(load);
const near = (a: number, b: number, off: number, what = ''): void => assert.ok(Math.abs(a - b) <= off, `${what} ${a} should be ${b} +- ${off}`);
describe('g.cam.tripod', () => {
  test('stands so high over the ground that is there, or at a point of the world, and a height is said once', async () => {
    const p = await play({ controls: 'camera', build(g: any) { g.world.add(slab(40, -0.25, 0, 10, 2.5, 10), { surface: 'wood' }); g.cam.tripod([40, 0], [30, 0]); return {}; } }), g = p.run, stands = (...a: unknown[]): number => { g.cam.cut(() => g.cam.tripod(...a)); p.go(0.1); return +g.cam.position.y.toFixed(1); };
    p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 2.5, 'by itself a metre and a half over it'); assert.equal(stands([40, 0], [30, 0], { height: 0.6 }), 1.6); assert.equal(stands([0, 0], [30, 0], { height: 0.6 }), 0.6); assert.equal(stands([40, 1.4, 0], [30, 0]), 1.4, 'three numbers are a point of the world');
    assert.throws(() => g.cam.tripod([40, 1.4, 0], [30, 0], { height: 1.2 }), /the height is said twice[^]*cam\.tripod\(\[40, 0\], \.\.\., \{ height: 1\.2 \}\)/); g.cam.cut(() => g.cam.wall([40, 0], [30, 0], { height: 2 })); p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 3); g.cam.cut(() => g.cam.wall([40, 0], [30, 0])); p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 3.8);
  });
  const film = async (o: { far?: number; act?: string; zooms: number[]; walks?: boolean }): Promise<{ zoom: number; high: number; tall: number; top: number; eyes: number; feet: number; side: number }[]> => {
    const p = await play({ controls: 'camera', camera: 'betacam', build(g: any) { const man = g.people.add('man_denim_jacket', { at: [0, 0], facing: 180, signed: true }); if (o.act) man.act(o.act, { loop: true }); if (o.walks) man.goTo([30, 0]); g.cam.tripod([0, o.far ?? 4], man); return { man }; } }), g = p.run, { man } = (p.session as any).state, out = []; p.go(2);
    for (const zoom of o.zooms) {
      g.cam.zoom(zoom, { snap: true }); p.go(o.walks ? 1.2 : 2.5); const head = (man.joint('head') as THREE.Object3D).getWorldPosition(V(0, 0, 0)), Y = (q: THREE.Vector3): number => { const c = g.cam.position as THREE.Vector3, v = q.clone().sub(c).applyQuaternion(g.cam.quaternion.clone().invert()); return 0.5 - v.y / -v.z / (2 * g.cam.middle.y); }, X = (q: THREE.Vector3): number => { const v = q.clone().sub(g.cam.position).applyQuaternion(g.cam.quaternion.clone().invert()); return 0.5 + v.x / -v.z / (2 * g.cam.middle.x); };
      out.push({ zoom, high: 2 * g.cam.middle.y * head.distanceTo(g.cam.position), tall: head.y + 0.2 - man.position.y, top: Y(head.clone().setY(head.y + 0.2)), eyes: Y(head.clone().setY(head.y + 0.08)), feet: Y(man.position), side: X(head) });
    }
    return out;
  };
  test('frames somebody by its zoom: close up his face, then head and shoulders, and all of him where there is room; nobody ever loses his head', async () => {
    for (const o of [{ zooms: [1, 1.5, 2, 3, 4.5, 7, 10, 14] }, { far: 9, zooms: [1, 2, 4, 8, 14] }, { act: 'crouch', zooms: [1, 2, 4, 8] }, { act: 'sit', zooms: [1, 2, 4, 8] }]) for (const s of await film(o)) {
      const say = `${o.act ?? 'stands'}, ${o.far ?? 4} m, zoom ${s.zoom}: ${s.high.toFixed(2)} m from top to bottom, the top of his head at ${(s.top * 100).toFixed(0)} %, his eyes at ${(s.eyes * 100).toFixed(0)} %, his feet at ${(s.feet * 100).toFixed(0)} %`;
      if (s.high > 0.36) assert.ok(s.top > 0.01, say); if (s.high > 0.36 && s.high < s.tall * 0.9) assert.ok(s.top < 0.2, say); if (s.high < 0.8) assert.ok(s.eyes > 0.2 && s.eyes < 0.62 && Math.abs(s.side - 0.5) < 0.12, `${say}, ${(s.side * 100).toFixed(0)} % across`);
      if (s.high > s.tall * 1.2) assert.ok(s.feet < 0.99 && Math.abs((s.top + s.feet) / 2 - 0.5) < 0.12, say);
    }
  });
  test('and follows him like that when he walks', async () => { for (const s of await film({ far: 7, walks: true, zooms: [2, 4, 7] })) assert.ok(s.top > -0.02 && s.top < 0.3 && Math.abs(s.side - 0.5) < 0.3, JSON.stringify(s)); });
  test('a thing it films as before: at its middle', async () => { const p = await play({ controls: 'camera', build(g: any) { const box = slab(0, 0, 0, 0.6, 2, 0.6); g.world.add(box, { at: [0, 1, 0] }); g.cam.tripod([0, 5], box); return {}; } }); p.run.cam.zoom(4, { snap: true }); p.go(2); const f = p.run.cam.inFrame(V(0, 1, 0), { seen: false }); assert.ok(f && Math.abs(f.y - 0.5) < 0.1, JSON.stringify(f)); });
});
/** Degrees to the right that the lens looks, and how far the picture leans. */
const looks = (g: any): { right: number; up: number; lean: number } => { const q = g.cam.quaternion as THREE.Quaternion, f = V(0, 0, -1).applyQuaternion(q), x = V(1, 0, 0).applyQuaternion(q); return { right: (Math.atan2(f.x, -f.z) * 180) / Math.PI, up: (Math.asin(f.y) * 180) / Math.PI, lean: (Math.asin(x.y) * 180) / Math.PI }; };
test('a crane runs along ways of any length without going back or rushing, and what it looks at may be things; an empty list is told of', async () => {
  for (const way of [[[0, 1, 0], [1, 1, 0], [40, 1, 0]], [[0, 1, 0], [30, 1, 0], [31, 2, 0], [60, 2, 0]], [[0, 1, 0], [10, 1, 0], [20, 1, 0]]]) {
    const p = await play({ controls: 'camera', build: () => ({}) }), g = p.run, long = way.at(-1)![0]!; g.cam.cut(() => { g.cam.along(way as any, [long / 2, 1, -60], { seconds: 10, hold: 'crane' }); }); let fast = 0, back = 0, was = g.cam.position.clone(); p.go(11, () => { const q = g.cam.position; fast = Math.max(fast, q.distanceTo(was) * 60); back = Math.max(back, was.x - q.x); was.copy(q); }); near(g.cam.position.x, long, 0.05); assert.ok(back < 0.005 && fast < (long / 10) * 1.8, `${JSON.stringify(way)}: ${back.toFixed(2)} m back in one step, ${fast.toFixed(1)} m/s`);
  }
  const p = await play({ controls: 'camera', build: () => ({}) }), g = p.run, at = (x: number, z: number): THREE.Object3D => { const o = slab(x, 1, z, 0.1, 0.1, 0.1), all = slab(0, -90, 0, 1, 1, 1); all.add(o); o.position.y += 90; g.scene.add(all); return o; }; g.cam.cut(() => { g.cam.along([[0, 1, 0], [0, 1, 0.1]], [at(0, -10), at(10, 0)], { seconds: 3, hold: 'crane' }); }); p.go(0.1); near(looks(g).right, 0, 3, 'at the first'); p.go(4); near(looks(g).right, 90, 4, 'and then at the second');
  assert.throws(() => g.cam.along([[0, 1, 0], [0, 1, 1]], []), /cam\.along: the list of what it looks at is empty/);
});
test('a short piece at a corner swings the long one before it neither aside nor under the floor; and however fast it goes, without anything to look at it looks ahead to the end', async () => {
  for (const [way, hold, room] of [[[[0, 2, 0], [0, 2, -30], [0, 2.4, -30]], 'crane', 0.2], [[[0, 0], [0, -30], [0.25, -30]], 'hand', 0.5], [[[0, 0], [0, -20], [5, -20]], 'hand', 1.2]] as const) {
    const p = await play({ controls: 'camera', build: () => ({}) }), g = p.run, [from, corner] = way; g.cam.cut(() => { g.cam.along(way as any, [0, 1, -60], { seconds: 12, hold }); }); let aside = 0, low = Infinity; p.go(9, () => { const q = g.cam.position; if (q.z > corner.at(-1)! + 0.5) aside = Math.max(aside, Math.abs(q.x - from[0]!)); low = Math.min(low, q.y); }); assert.ok(aside < room && low > 1.3, `${JSON.stringify(way)}: ${aside.toFixed(2)} m aside, the lens ${low.toFixed(2)} m over the floor`);
  }
  for (const [long, seconds] of [[120, 10], [60, 4], [12, 8]] as const) { const p = await play({ controls: 'camera', build: () => ({}) }), g = p.run; g.cam.cut(() => { g.cam.along([[0, 2, 0], [0, 2, -long]], null, { seconds, hold: 'crane' }); }); let off = 0; p.go(seconds + 1, () => { off = Math.max(off, Math.abs(looks(g).right)); }); assert.ok(off < 5, `${long} m in ${seconds} s: it turns away by ${off.toFixed(0)} degrees`); }
});
describe('g.cam.wall', () => {
  test('is turned by the player if the game says so: as far as it goes, no quicker than its motor, and it stays where he leaves it', async () => {
    let one: any, two: any; const first = (g: any): void => { one = g.cam.wall([0, 0], [0, 2.8, -9], { pan: 40, tilt: 10, steer: true }); }, p = await play({ controls: 'camera', build(g: any) { g.cam.cut(() => first(g)); return {}; } }), g = p.run; p.go(0.5); near(looks(g).right, 0, 0.6, 'at first it looks where it was told to');
    p.look(1, -0.35); p.go(0.1); assert.ok(looks(g).right > 1 && looks(g).right < 9, `after a tenth of a second it is on its way: ${looks(g).right}`); p.go(1); near(looks(g).right, 20, 1); near(one.right, 20, 0.2); assert.equal(one.up, 0); for (let i = 0; i < 9; i++) p.look(1, -0.35); p.go(1.5); near(looks(g).right, 40, 1, 'no further than its bracket lets it');
    g.cam.cut(() => { two = g.cam.wall([5, 0], [5, 2.8, -9], { steer: true }); }); p.go(0.5); near(looks(g).right, 0, 0.6, 'another one has not been turned yet'); g.cam.cut(() => first(g)); p.go(0.3); near(looks(g).right, 40, 1, 'back at the first'); assert.equal(two.right, 0); one.right = -15; one.up = 6; p.go(1.5); near(looks(g).right, -15, 1, 'the game may set it'); near(looks(g).up, 6, 1);
    const [a] = [g.cam.wall([9, 0], [9, 2.8, -9], { pan: 40 })]; let least = 99, most = -99; p.go(20, () => { const { right } = looks(g); least = Math.min(least, right); most = Math.max(most, right); }); assert.ok(least < -35 && most > 35, `by itself it swings: ${least} to ${most}`); assert.equal(a.right, 0);
    const b = g.cam.wall([12, 0], [12, 2.8, -9]); p.go(0.5); b.right = 30; p.go(2.5); near(looks(g).right, 30, 1, 'one that nobody turns by hand the game can turn');
    assert.throws(() => g.cam.wall([0, 0], [0, 0, -9], { tilt: 5 }), /cam\.wall: `tilt`[^]*steer: true/); const d = await play({ controls: 'none', build(g: any) { g.cam.wall([0, 0], [0, 0, -9]); return {}; } }); assert.throws(() => d.run.cam.wall([0, 0], [0, 0, -9], { steer: true }), /no action "look"[^]*actions: \{ look/);
  });
});
test('who turns a camera in the very step in which it cuts turns it once', async () => {
  for (const cuts of [false, true]) { let eye: any; const wall = (g: any): void => { eye = g.cam.wall([0, 0], [0, 2.8, -9], { pan: 60, steer: true }); }, p = await play({ controls: 'camera', build(g: any) { g.cam.cut(() => wall(g)); return {}; } }), g = p.run; p.go(0.5); p.go(1 / 60, () => { p.look(1, -0.35); if (cuts) g.after(0, () => g.cam.cut(() => wall(g))); }); p.go(1); near(eye.right, 20, 0.3, cuts ? 'with a cut' : 'without'); }
});
test('a stand on something that moves goes along with it, and its picture leans as that does', async () => {
  const deck = slab(0, 0, 0, 4, 0.2, 4), p = await play({ controls: 'camera', build(g: any) { g.world.add(deck, { moves: true, at: [0, 1, 0] }); return {}; } }), g = p.run, spot = slab(0, 0.1, 1, 0.01, 0.01, 0.01); deck.add(spot); g.cam.cut(() => g.cam.tripod(spot, [0, 1, -60])); p.go(0.5); near(g.cam.position.y, 2.6, 0.05, 'a metre and a half over it'); near(looks(g).lean, 0, 0.5);
  p.go(2, (t) => { deck.position.set(3 * t, 1 + t / 4, 0); deck.rotation.z = -0.1 * t; }); assert.ok(g.cam.position.distanceTo(spot.getWorldPosition(V(0, 0, 0)).add(V(0, 1.5, 0))) < 0.1, `it stands at ${g.cam.position.toArray()}`); near(looks(g).lean, -11.5, 1.2, 'as far as the deck'); let eye: any; g.cam.cut(() => { eye = g.cam.wall(spot, [0, 1, -60], { height: 2 }); }); deck.position.x += 5; assert.ok(g.cam.wall(spot, [0, 1, -60], { height: 2 }) === eye, 'it is the same one, wherever its deck has gone'); p.go(0.2); near(g.cam.position.y - spot.getWorldPosition(V(0, 0, 0)).y, 2, 0.05);
});
test('a crane glides from lens to lens, straight up as well, and its view along what it is given; no step and no jerk is felt', async () => {
  const p = await play({ controls: 'camera', build: () => ({}) }), g = p.run, at: THREE.Vector3[] = [], ups: number[] = []; let shot: any; g.cam.cut(() => { shot = g.cam.along([[0, 1, 6], [0, 9, 6]], [[0, 1, 0], [0, 1, -30]], { seconds: 4, hold: 'crane' }); }); p.go(5, () => { at.push(g.cam.position.clone()); ups.push(looks(g).up); });
  assert.ok(at[0]!.distanceTo(V(0, 1, 6)) < 0.05 && at.at(-1)!.distanceTo(V(0, 9, 6)) < 0.05, `${at[0]!.toArray()} to ${at.at(-1)!.toArray()}`); assert.equal(shot.done, true); near(ups[0]!, 0, 1); near(ups.at(-1)!, -(Math.atan2(8, 36) * 180) / Math.PI, 1, 'it looks at the last of them');
  let jerk = 0; for (let i = 2; i < at.length; i++) jerk = Math.max(jerk, at[i]!.clone().sub(at[i - 1]!).sub(at[i - 1]!.clone().sub(at[i - 2]!)).length() * 3600); assert.ok(jerk < 6, `${jerk.toFixed(1)} m/s2`); for (const q of at) assert.ok(Math.hypot(q.x, q.z - 6) < 0.05, 'not a step aside');
  g.cam.cut(() => { shot = g.cam.along([[0, 0], [6, 0]], [0, 1, -20], { seconds: 2, hold: 'crane', height: 0.5 }); }); p.go(1); near(g.cam.position.y, 0.5, 0.03, 'on a dolly, so high over the ground'); assert.equal(shot.done, false);
});
test('who films players that have no body yet waits for them, and where he is when they have lost it', async () => {
  const p = await play({ controls: 'walk', together: 'same-screen co-op 2', build(g: any) { g.cam.cut(() => g.cam.film(g.players)); g.players.forEach((q: any, i: number) => q.walk({ at: [i * 2, 0] })); return {}; } }, { way: 'same-screen co-op', count: 2 }), g = p.run, both = (): boolean => g.players.every((q: any) => !!g.cam.inFrame(q, { seen: false })); p.go(1); assert.ok(both(), 'both are in the picture');
  const mode = g.players.map((q: any) => q.mode); for (const q of g.players) q.mode = 'none'; p.go(0.2); const at = g.cam.position.clone(); p.go(1); assert.ok(g.cam.position.distanceTo(at) < 0.05); g.players.forEach((q: any, i: number) => { q.mode = mode[i]; }); p.go(2); assert.ok(both(), 'and again');
});
test('whoever films somebody at the edge of the sea goes onto the water and back onto the sand without a jump; beside a swimmer he keeps his distance, and has the head in the picture', async () => {
  for (const [what, from, to, most, style] of [['out', [0, 1, 27], [0, -1.4, -25], 32, 'news'], ['back', [0, -1.4, -10], [0, 1, 30], 42, 'documentary'], ['at him', [0, -1.4, -30], null, 16, 'home']] as const) {
    const p = await play({ controls: 'walk', build(g: any) { g.world.remove(g.scene.children.find((q: any) => q.isMesh)); const sand = slab(0, -2.75, -4, 60, 0.5, 59); sand.rotation.x = -Math.atan(0.12); g.world.add(sand, { surface: 'sand' }); g.world.add(slab(0, 0.5, 40, 60, 1, 30), { surface: 'sand' }); g.world.add(slab(300, -0.5, 300, 8, 1, 8)); g.player.walk({ at: [300, 300] }); const joe = g.people.add('man_denim_jacket', { at: from, facing: what === 'out' ? 0 : 180 }), sea = g.place.sea({ waves: 0.2 }); g.cam.film(joe, { style }); return { joe, sea }; } }), g = p.run, { joe, sea } = (p.session as any).state, eye = g.cam.position as THREE.Vector3, h = g.cam.holder as any; p.go(1);
    joe.goTo(to ?? [joe.position.x + (h.position.x - joe.position.x) * 5, -1.4, joe.position.z + (h.position.z - joe.position.z) * 5]); const was = eye.clone(); let step = 0, afloat = 0, seen = 0, swims = 0, close = 9;
    p.go(most, () => { step = Math.max(step, Math.abs(eye.y - was.y)); was.copy(eye); if (h.legs.afloat) afloat++; if (!sea.swims(joe)) return; swims++; if (g.cam.inFrame(joe, { seen: false })) seen++; close = Math.min(close, Math.hypot(h.position.x - joe.position.x, h.position.z - joe.position.z)); });
    assert.ok(afloat > 300 && (!to || afloat < most * 60 - 300), `${what}: on the water for ${(afloat / 60).toFixed(0)} s of ${most}`); assert.ok(step < 0.05, `${what}: ${(step * 100).toFixed(0)} cm up or down in one step`); assert.ok(swims > 400 && seen / swims > (to ? 0.93 : 0.75), `${what}: his head is in the picture for ${((seen / swims) * 100).toFixed(0)} % of the time`); if (!to) assert.ok(close > 0.8, `${what}: ${close.toFixed(1)} m beside his feet, and the lens looks straight down`);
  }
});
test('a camera that hangs in a wall is told of in the report, one that hangs on it is not', async () => {
  const at = async (z: number, more: (g: any) => void = () => {}): Promise<string[]> => { const p = await play({ controls: 'camera', build(g: any) { const w = slab(0, 0, 0, 6, 3, 0.2); w.name = 'back wall'; g.world.add(w, { at: [0, 1.5, 0], surface: 'concrete' }); g.cam.wall([0, z], [0, 1, 9]); more(g); return {}; } }); p.go(1.5); return [...p.run.notes].filter((n: string) => /camera at/.test(n)) as string[]; };
  const [said, ...rest] = await at(0.02); assert.ok(/\[0, 2\.8, 0\.02\].*0\.0\d m before its lens \("back wall", concrete\).*inside of it/.test(said ?? ''), said); assert.equal(rest.length, 0); assert.deepEqual(await at(0.14), [], 'on the wall, a hand in front of it'); assert.ok(/Behind it there is room/.test((await at(-0.4))[0] ?? ''), 'from behind it looks at the wall');
  assert.deepEqual(await at(0.14, (g) => { const box = slab(0, 0, 0, 0.3, 0.3, 0.3); g.world.add(box, { at: [0, 2.6, 0.5] }); g.cam.wall([0, 0.14], box); }), [], 'what it films is not in its way');
});
