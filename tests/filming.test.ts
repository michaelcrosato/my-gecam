// Whoever films gets the picture: after hard cuts, when somebody falls, beside parked cars, from the air, with every machine. Each test was once a fault that a game would have shown.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
describe('filming', { timeout: 1500000 }, () => {
  let s: any; const text = (f: any): string | null => (f ? `(${f})` : null);
  before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'games/meadow'), { gpu, width: 480, height: 360 }); });
  after(async () => { await s?.close(); });
  /** Functions are sent as text and run in the page: they see `g` and `where` (0..1 in the picture, or null behind the lens). */
  const begin = async (o: { scene?: any; update?: any; pilot?: any; walk?: object; camera?: string } = {}): Promise<void> => {
    await s.page.eval((a: any, b: any, c: any, w: any, cam: string) => {
      const t = globalThis as any; for (const [k, f] of [['__scene', a], ['__update', b], ['__pilot', c]]) t[k] = f ? (0, eval)(f) : undefined; t.__walk = w; t.gecam.session.spec.camera = cam;
      t.where = (g: any, p: any) => { const e = g.engine.eye, v = g.engine.view, h = Math.tan((v.model.lens.fov * Math.PI) / 360) / v.electronics.zoom, q = p.clone().sub(e.position).applyQuaternion(e.quaternion.clone().invert()); return q.z > -0.05 ? null : [0.5 + q.x / -q.z / h / 2, 0.5 - q.y / -q.z / (h * 0.75) / 2]; };
      t.inside = (w2: any) => !!w2 && w2[0] > 0 && w2[0] < 1 && w2[1] > 0 && w2[1] < 1; t.joint = (p: any, n: string) => p.joint(n).getWorldPosition(p.position.clone());
    }, text(o.scene), text(o.update), text(o.pilot), o.walk ?? null, o.camera ?? 'hi8'); await s.call('begin', true, 1);
  };
  /** So many seconds without pictures; collects what `each(g, step)` returns. */
  const steps = (seconds: number, each: any): Promise<any[]> => s.page.evalWith({ timeout: 300000 }, (n: number, src: string) => { const x = (globalThis as any).gecam.session, f = (0, eval)(src), out: any[] = []; for (let i = 0; i < n; i++) { x.step(); if (x.engine.due) x.engine.pictureDebt -= 1; const v = f(x.run, i); if (v !== undefined) out.push(v); } return out; }, Math.round(seconds * 60), text(each));
  const run = (f: any): Promise<any> => s.page.evalWith({}, (src: string) => (0, eval)(src)((globalThis as any).gecam.session.run), text(f)), mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

  test('after a hard cut to another place the crew is there already', async () => {
    await begin({ walk: { as: 'man_checked_shirt', at: [0, 0] }, scene: (g: any) => { g.cam.film(g.player.person, { style: 'documentary' }); return {}; } }); await steps(3, () => undefined); await run((g: any) => { g.cam.cut(() => { g.player.warp([30, -20], 180); g.cam.film(g.player.person, { style: 'documentary' }); }); });
    const v = await steps(2, `(g) => inside(where(g, joint(g.player.person, 'chest'))) && g.cam.position.distanceTo(g.player.position) < 15`), first = v.indexOf(true); assert.ok(first >= 0 && first < 30, `in the picture after ${first < 0 ? 'more than 2' : (first / 60).toFixed(1)} s`);
  });
  test('the light meter knows how far away something is where the lens shows it, also at the edges', async () => {
    for (const [side, camera] of [[-1, 'hi8'], [1, 'hi8'], [-1, 'onboard'], [1, 'onboard']] as const) { // the last one's lens bends
      await begin({ camera, scene: `(g, T) => { const flat = (c, w, h, x, z) => g.world.add(new T.Mesh(new T.BoxGeometry(w, h, 0.02), new T.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 900, roughness: 1 })), { at: [x, 1.5, z] }); flat('#fff', 2, 6, ${side * (camera === 'onboard' ? 2.7 : 1.45)}, -1.2); flat('#080808', 60, 40, 0, -20); g.player.warp([0, 30]); g.cam.tripod([0, 1.5, 1.5], [0, 1.5, -10]); return {}; }` }); await s.call('advance', 1.5, 1.2);
      // A bright panel close by at the edge of the picture before a dark wall: so many cells wide by its light, and by its distance.
      const [light, near] = await s.page.eval((left: boolean) => { const m = (globalThis as any).gecam.session.engine.view.recorder.meter, width = (k: number): number => { let sum = 0; for (let y = 1; y < 11; y++) { /* above the ground */ const l = Array.from({ length: 32 }, (_, x) => m[(y * 32 + (left ? x : 31 - x)) * 8 + k]); let at = 1; for (let x = 1; x < 30; x++) if (l[x - 1] - l[x + 1] > l[at - 1] - l[at + 1]) at = x; sum += at + (l[at] - l[at + 1]) / (l[at - 1] - l[at + 1]); } return sum / 10; }; return [width(1), width(4)]; }, side < 0);
      assert.ok(light > 1.5 && light < 13, `${light} cells of light`); assert.ok(Math.abs(light - near) < 0.25, `${camera}, ${side < 0 ? 'left' : 'right'}: ${light.toFixed(2)} cells wide by its light, ${near.toFixed(2)} by its distance`);
    }
  });
  test('a filmed player who dies stays in the picture', async () => {
    for (const style of ['cops', 'news']) { await begin({ walk: { as: 'man_checked_shirt', at: [0, 0] }, scene: `(g) => { g.cam.film(g.player.person, { style: '${style}' }); return {}; }`, pilot: (g: any, _: any, pad: any) => { pad.vector('move', 0, g.time < 3 ? 1 : 0); } }); await steps(3.5, () => undefined); await run((g: any) => { g.player.hurt(999); }); const v = await steps(6, `(g, i) => i < 90 || i % 6 ? undefined : +['head', 'chest', 'hips', 'leftFoot', 'rightHand'].some((n) => inside(where(g, joint(g.player.person, n))))`); assert.ok(mean(v) > 0.95, `${style}: in ${(mean(v) * 100).toFixed(0)} % of the time`); }
  });
  test('who kneels or lies is filmed where he is, and a small thing in its middle', async () => {
    for (const how of ['kneel', 'lie']) { await begin({ scene: `(g) => { const p = g.people.add('woman_cardigan', { at: [0, -6], facing: 180 }); p.act('${how}'); globalThis.who = p; g.cam.film(p, { style: 'news', side: 'front' }); return {}; }` }); await steps(4, () => undefined); const v = await steps(8, `(g) => +inside(where(g, joint(who, 'head')))`); assert.ok(mean(v) > 0.85, `${how}: face in ${(mean(v) * 100).toFixed(0)} % of the time`); }
    await begin({ scene: `(g) => { globalThis.gnome = g.props.add('garden_gnome', { at: [0, -4] }); g.cam.tripod([0, 0], gnome); return {}; }` }); await steps(2, () => undefined); const [, y] = await run(`(g) => { const p = gnome.position.clone(); p.y += 0.21; return where(g, p); }`); assert.ok(y > 0.4 && y < 0.6, `gnome at ${y}`);
  });
  test('in an interview he films past the shoulder of whoever asks, and swings over only to a face he can see', async () => {
    for (const side of ['front', 'any']) {
      await begin({ camera: 'betacam', scene: `(g) => { const a = (globalThis.dale = g.people.add('man_checked_shirt', { at: [2, 12], facing: 180 })), b = (globalThis.karen = g.people.add('woman_red_blazer', { at: [3.4, 12.6], facing: 250 })); a.face(b); b.face(a); g.player.warp([2, 30]); g.cam.film(a, { style: 'news', side: '${side}' }); g.run(function* () { for (;;) { yield a.say('He is out there. He took eleven gnomes.'); yield 0.5; yield b.say('And you have seen him?'); yield 0.4; } }); return {}; }` });
      await steps(1, () => undefined);
      // Hidden: her head or shoulders lie on the line from the lens to the face he films now. Hair: he turns to her while she shows him her back.
      const v = await steps(24, `(g, i) => { if (i % 6) return undefined; const e = g.engine.eye.position, f = joint(dale, 'head'), k = karen.position, dx = f.x - e.x, dz = f.z - e.z, t = Math.max(0, Math.min(1, ((k.x - e.x) * dx + (k.z - e.z) * dz) / (dx * dx + dz * dz))), off = Math.hypot(k.x - e.x - dx * t, k.z - e.z - dz * t), at = where(g, joint(karen, 'head')), him = where(g, f); const back = Math.abs((((Math.atan2(e.x - k.x, -(e.z - k.z)) * 180 / Math.PI - karen.heading + 540) % 360) + 360) % 360 - 180); return [+(t < 0.95 && off < 0.2), +(inside(at) && !inside(him) && back > 110)]; }`);
      assert.ok(mean(v.map((x) => x[0])) < 0.08, `${side}: her head before his in ${(mean(v.map((x) => x[0])) * 100).toFixed(0)} % of the time`); assert.ok(mean(v.map((x) => x[1])) < 0.05, `${side}: only her hair in ${(mean(v.map((x) => x[1])) * 100).toFixed(0)} %`);
    }
  });
  test('two who belong into one picture are both in it, neither hides the other, and when they part he stays with the first', async () => {
    for (const facing of [180, 250, 20]) {
      await begin({ camera: 'betacam', scene: `(g) => { const a = (globalThis.dale = g.people.add('man_checked_shirt', { at: [2, 12], facing: ${facing} })), b = (globalThis.norm = g.people.add('man_checked_shirt', { at: [3.5, 12.5], facing: 250 })); a.face(b); b.face(a); g.player.warp([2, 40]); g.cam.film([a, b], { style: 'documentary' }); g.run(function* () { yield a.say('It is him. I know those feet.'); yield b.say('It is a bear, Dale.'); }); return {}; }` });
      await steps(1, () => undefined);
      const v = await steps(12, `(g, i) => { if (i % 6) return undefined; const e = g.engine.eye.position, f = [dale, norm].map((p) => joint(p, 'head')), at = f.map((p) => where(g, p)), t = ((f[1].x - e.x) * (f[0].x - e.x) + (f[1].z - e.z) * (f[0].z - e.z)) / ((f[0].x - e.x) ** 2 + (f[0].z - e.z) ** 2); return [+at.every(inside), +(at.every(inside) && Math.abs(at[0][0] - at[1][0]) > 0.12), t]; }`);
      assert.ok(mean(v.map((x) => x[0])) > 0.95, `both faces in ${(mean(v.map((x) => x[0])) * 100).toFixed(0)} % of the time`); assert.ok(mean(v.map((x) => x[1])) > 0.95, `side by side in ${(mean(v.map((x) => x[1])) * 100).toFixed(0)} %`);
    }
    await run(`(g) => { norm.goTo([24, 30], { speed: 3 }); }`); await steps(8, () => undefined); const v = await steps(4, `(g) => +inside(where(g, joint(dale, 'chest')))`); assert.ok(mean(v) > 0.9, `the first in ${(mean(v) * 100).toFixed(0)} % after they parted`);
    // Too far apart for that he looks past the first at the second.
    await begin({ camera: 'betacam', scene: `(g) => { globalThis.dale = g.people.add('man_checked_shirt', { at: [2, 12], facing: 180 }); globalThis.norm = g.people.add('man_checked_shirt', { at: [4, -4], facing: 180 }); g.player.warp([2, 40]); g.cam.film([dale, norm], { style: 'documentary' }); return {}; }` }); await steps(3, () => undefined);
    const far = await steps(8, `(g, i) => { if (i % 6) return undefined; const at = [dale, norm].map((p) => where(g, joint(p, 'head'))); return +(at.every(inside) && Math.abs(at[0][0] - at[1][0]) > 0.08 && g.world.sees(g.cam.position, joint(norm, 'head'), [norm, norm.object])); }`); assert.ok(mean(far) > 0.9, `both, one far behind the other, in ${(mean(far) * 100).toFixed(0)} %`);
    await assert.rejects(run('(g) => g.cam.film([dale, norm, dale])'), /same person twice/); await assert.rejects(run('(g) => g.cam.film([dale, dale])'), /same person twice/);
  });
  test('what he is asked to look at he goes to see, and it fills half the picture, whatever its size', async () => {
    await begin({ camera: 'betacam', scene: `(g) => { const a = (globalThis.dale = g.people.add('man_checked_shirt', { at: [2, 12], facing: 180 })); g.player.warp([2, 40]); g.cam.film(a, { style: 'news', side: 'front' }); globalThis.gnome = g.props.add('garden_gnome', { at: [4.4, 13.2] }); return {}; }` }); await steps(2, () => undefined);
    // A door is put between his lens and the gnome.
    await run(`(g) => { const e = g.cam.position, T = gnome.position; g.props.add('door_painted_worn', { at: [T.x + (e.x - T.x) * 0.3, T.z + (e.z - T.z) * 0.3], facing: (Math.atan2(e.x - T.x, -(e.z - T.z)) * 180) / Math.PI }); }`); await steps(0.1, () => undefined); assert.equal(await run('(g) => g.world.sees(g.cam.position, gnome.position.clone().setY(gnome.position.y + 0.2), [gnome])'), false);
    await run(`(g) => { g.cam.attend(gnome, { seconds: 9, shot: 'close' }); }`); await steps(5, () => undefined);
    const v = await steps(3, `(g) => { const p = gnome.position.clone(), low = where(g, p), top = where(g, p.setY(p.y + 0.42)); return low && top ? [+(inside(low) && inside(top)), Math.abs(low[1] - top[1]), +g.world.sees(g.cam.position, p, [gnome])] : [0, 0, 0]; }`);
    assert.ok(mean(v.map((x) => x[0])) > 0.9, `whole in ${(mean(v.map((x) => x[0])) * 100).toFixed(0)} %`); const high = mean(v.map((x) => x[1])); assert.ok(high > 0.3 && high < 0.7, `fills ${(high * 100).toFixed(0)} % of the height`); assert.ok(mean(v.map((x) => x[2])) > 0.9, `seen in ${(mean(v.map((x) => x[2])) * 100).toFixed(0)} %`);
  });
  test('by day he strolls round somebody who stands there until the sun is behind him; at night he stays where he is', async () => {
    // -1: the sun is behind the camera, 0: it comes from the side, 1: the camera looks towards it. He begins on the side, before a face that looks past the sun.
    const sun = (g: any) => { const d = g.engine.sky.keyDir, p = g.player.position, c = g.cam.position, x = p.x - c.x, z = p.z - c.z; return (x * d.x + z * d.z) / Math.hypot(x, z) / Math.hypot(d.x, d.z); };
    const go = async (time: string): Promise<{ from: number; to: number; way: number; seen: number }> => {
      await begin({ walk: { as: 'man_checked_shirt', at: [0, 0] }, scene: `(g) => { g.sky.time = '${time}'; g.cam.film(g.player.person, { style: 'documentary', side: 'front' }); return {}; }` }); await steps(0.7, () => undefined);
      await run((g: any) => { const d = g.engine.sky.keyDir; g.cam.cut(() => { g.player.warp([0, 0], (Math.atan2(d.x, -d.z) * 180) / Math.PI + 90); g.cam.film(g.player.person, { style: 'documentary', side: 'front' }); }); }); await steps(1, () => undefined);
      const from = await run(sun), at = await run((g: any) => g.cam.position.toArray()); await run((g: any) => { g.cam.film(g.player.person, { style: 'documentary' }); }); const v = await steps(12, (g: any) => +g.cam.shot(g.player.person).seen), end = await run((g: any) => g.cam.position.toArray());
      return { from, to: await run(sun), way: Math.hypot(end[0] - at[0], end[2] - at[2]), seen: mean(v) };
    }, day = await go('16:30'), night = await go('23:50');
    assert.ok(Math.abs(day.from) < 0.72 && day.to > 0.55, `by day from ${day.from.toFixed(2)} to ${day.to.toFixed(2)}`); assert.ok(day.seen > 0.98, `seen ${(day.seen * 100).toFixed(0)} % of the time on the way`); assert.ok(night.way < 0.6, `at night he walked ${night.way.toFixed(1)} m`);
  });
  test('somebody unseen walks along a way with the camera, in his time, and looks at what he is told', async () => {
    await begin({ scene: `(g) => { globalThis.tent = g.props.add('camping_tent', { at: [2, -12] }); g.run(function* () { yield 0.2; globalThis.walk = g.cam.along([[12, 8], [9, 1], [4, -4], [2.6, -8.6]], tent, { seconds: 6, height: 1.9 }); yield walk; globalThis.there = g.time; }); return {}; }` });
    const v = await steps(8, `(g, i) => (i > 20 && i % 6 === 0 ? [g.cam.position.x, g.cam.position.y - g.world.ground(g.cam.position.x, g.cam.position.z).y, g.cam.position.z, +inside(where(g, tent.position))] : undefined)`), jumps = v.slice(1).map((p, i) => Math.hypot(p[0] - v[i][0], p[2] - v[i][2]));
    assert.ok(Math.max(...jumps) < 0.75, `a step of ${Math.max(...jumps).toFixed(2)} m in a tenth of a second`); assert.ok(v.every((p) => p[1] > 1.6 && p[1] < 2.2), 'the lens at its height'); assert.ok(mean(v.map((p) => p[3])) > 0.9); const end = v.at(-1)!; assert.ok(Math.hypot(end[0] - 2.6, end[2] + 8.6) < 0.7); const there = await run('() => there'); assert.ok(Math.abs(there - 6.2) < 0.2, `there after ${there}`);
    await assert.rejects(run('(g) => g.cam.along([3, 4])'), /at least two places/);
  });
  test('a parked car can be filmed, and its driver', async () => {
    await begin({ scene: `(g) => { globalThis.car = g.vehicles.add('sedan_us', { at: [6, -14], facing: 60 }); g.player.warp([0, 0], 25); return {}; }` }); await steps(1.5, () => undefined); assert.equal(await run(`(g) => g.cam.shot(car).seen`), true); await run(`(g) => { g.cam.film(car, { style: 'documentary' }); }`); await steps(5, () => undefined); const [far, up] = await run(`(g) => [Math.hypot(g.cam.position.x - car.position.x, g.cam.position.z - car.position.z), g.cam.position.y]`); assert.ok(far > 2.4 && far < 10 && up < 2.1, `${far.toFixed(1)} m away, ${up.toFixed(1)} m up`);
  });
  test('from the helicopter the car stays in the picture, and in focus, with every machine', async () => {
    for (const camera of ['hi8', 'betacam', 'onboard']) { await begin({ camera, scene: `(g) => { globalThis.box = new (g.scene.constructor.__proto__)(); g.scene.add(box); g.cam.helicopter(box); return {}; }`, update: `(g) => { const a = g.time * 0.35; box.position.set(80 * Math.sin(a), 0.7, -80 * Math.cos(a)); }` }); await steps(6, () => undefined); const v = await steps(12, `(g) => { const w = where(g, box.position); return [+inside(w), g.engine.view.electronics.zoom, g.engine.view.electronics.distance / g.cam.position.distanceTo(box.position)]; }`); assert.ok(mean(v.map((x) => x[0])) > 0.9, `${camera}: in the picture ${(mean(v.map((x) => x[0])) * 100).toFixed(0)} %`); assert.ok(v.at(-1)[1] > 4, `${camera}: zoom ${v.at(-1)[1]}`); if (camera === 'betacam') assert.ok(Math.abs(v.at(-1)[2] - 1) < 0.1, `focused at ${v.at(-1)[2].toFixed(2)} of the distance`); }
  });
  test('the zoom obeys the game while somebody else films, and is there at once after a cut', async () => {
    await begin({ walk: { as: 'man_checked_shirt', at: [0, 0] }, scene: (g: any) => { g.cam.film(g.player.person, { style: 'news' }); return {}; } }); await steps(1, () => undefined); await run((g: any) => { g.cam.zoom(3); }); await steps(4, () => undefined); const z = await run((g: any) => g.engine.view.electronics.zoom); assert.ok(Math.abs(z - 3) < 0.15, `${z}`); await run((g: any) => { g.cam.cut(() => { g.cam.tripod([4, 4], [0, 1, 0]); }); }); assert.equal(await run((g: any) => g.engine.view.electronics.zoom), 1);
  });
  test('tape trouble follows whoever causes it, also when asked for in every step', async () => {
    await begin({ update: (g: any) => { const d = 1.5 + g.time * 1.5; (globalThis as any).asked = Math.max(0, 1 - d / 7); if (d < 7) g.cam.glitch(1 - d / 7); } }); const v = await steps(5, `(g, i) => i % 10 ? undefined : [asked, g.engine.view.electronics.damage]`); for (const [asked, seen] of v.slice(3)) assert.ok(Math.abs(asked - seen) < 0.2, `asked ${asked.toFixed(2)}, in the picture ${seen.toFixed(2)}`);
    await begin({ scene: `(g) => { globalThis.gnome = g.props.add('garden_gnome', { at: [6, 0] }); g.cam.tripod([0, 5], [0, 1, -5]); return {}; }`, update: `(g) => { if (g.time > 1 && g.time < 4) g.cam.attend(gnome); }` }); const w = await steps(4, `(g) => g.time > 2 ? +inside(where(g, gnome.position)) : undefined`); assert.ok(mean(w) > 0.7, `looks there ${(mean(w) * 100).toFixed(0)} % of the time`);
  });
  test('television and film are not burnt out by the summer sun', async () => {
    for (const camera of ['betacam', 'film16color', 'hi8']) { await begin({ camera, scene: (g: any) => { g.cam.tripod([0, 0], [0, 0.5, -20]); return {}; } }); await s.call('advance', 1.2, soft ? 0.5 : 0.8); const { data } = decodePng(await s.photo(undefined, 480, 360)); let l = 0; for (let i = 0; i < data.length; i += 4) l += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; l /= data.length / 4; assert.ok(l > 70 && l < (soft ? 200 : 170), `${camera}: brightness ${l.toFixed(0)}`); /* without a card the light meter answers later: the iris is still closing */ }
  });
  test('the same seed throws the same dice, with and without pictures', async () => {
    const scene = (g: any) => { (globalThis as any).dice = []; g.every(0.5, () => (globalThis as any).dice.push(g.rng.int(1, 1000))); return {}; }, throwDice = async (warm: number) => { await begin({ scene }); await s.call('advance', 3.2, warm); return s.page.eval(() => (globalThis as any).dice.join()); }; assert.equal(await throwDice(0), await throwDice(soft ? 0.5 : 3.2));
  });
  test('a strong machine, a weak one, and one that is found too slow in the middle play the same run', async () => {
    if (soft) return; // there every machine is a weak one
    // Boards that are drawn, but not solid. Where he stands rests on what hides the walker from him, and in this game everything rests on where he stands.
    const board = { walk: { as: 'man_checked_shirt', at: [0, 0] }, pilot: (g: any, _: any, pad: any) => { pad.vector('move', 0, 0.7); pad.look('look', g.time % 9 < 6 ? 0.012 : -0.01, 0); },
      scene: (g: any, THREE: any) => { for (let i = 0; i < 26; i++) { const a = i * 2.4, m = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3, 0.12), new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.9 })); g.world.add(m, { at: [Math.sin(a) * (3 + i * 0.7), 1.5, -Math.cos(a) * (3 + i * 0.7)], facing: i * 47, solid: false }); } g.cam.film(g.player.person, { style: 'documentary' }); return { near: null }; },
      update: (g: any, x: any) => { const c = g.cam.position, p = g.player.position, near = Math.round(Math.atan2(c.x - p.x, p.z - c.z) / (Math.PI / 4)); if (near !== x.near) { x.near = near; g.log('films him from side', near, g.rng.int(1, 1000)); } } };
    const lighten = (low: boolean) => s.page.eval((low: boolean) => (globalThis as any).gecam.session.engine.lighten(low), low), play = async (slow = false) => { await begin(board); const way: number[][] = []; let st: any; for (let i = 0; i < 12; i++) { if (slow && i === 3) await lighten(true); st = await s.call('advance', 4, 0); way.push(await run((g: any) => g.cam.position.toArray())); } if (slow) await lighten(false); return { journal: st.journal.map((x: unknown[]) => x.join(' ')), way }; };
    const strong = await play(), slowed = await play(true), first = s; let weak: any; s = await Stage.open(path.join(import.meta.dirname, 'games/meadow'), { gpu, width: 480, height: 360, mobile: true }); try { weak = await play(); assert.equal(await s.page.eval(() => (globalThis as any).gecam.session.engine.low), true, 'a phone gets the lighter light'); } finally { await s.close(); s = first; }
    assert.ok(strong.journal.length > 6, `only ${strong.journal.length} lines`); for (const [name, r] of [['found too slow after 12 s', slowed], ['a phone', weak]]) { assert.deepEqual(r.journal, strong.journal, `${name}: other things happen`); assert.deepEqual(r.way, strong.way, `${name}: he films from other places`); }
  });
  test('what hides a place from a lens does not rest on the pictures that are taken, whoever moves about and whatever comes meanwhile', async () => {
    const scene = (g: any, THREE: any) => {
      const board = (x: number, z: number, facing: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 0.1), new THREE.MeshStandardMaterial({ color: '#b08d57' })), { at: [x, 1.3, z], facing, solid: false }), folk = ['man_checked_shirt', 'woman_cardigan'];
      board(-6, -6, 30); g.vehicles.add('sedan_us', { at: [5, -7], facing: 40 }); g.people.crowd({ area: { from: [-12, -20], to: [12, -13] }, count: 10, doing: 'stand', ids: folk }); g.people.add(folk[0], { at: [-2, -3], facing: 200, holds: 'garden_gnome' });
      g.run(function* () { yield 1; g.vehicles.add('sedan_us', { at: [-9, -10], facing: 120 }); g.people.crowd({ area: { from: [2, -4], to: [10, 2] }, count: 8, doing: 'stand', ids: folk }); g.people.add(folk[1], { at: [1, -9], holds: 'garden_gnome' }); board(2, -11, 80); board(8, -14, 10); g.engine.grown(); }); return {};
    };
    /** Every so many of the pictures that are due are taken, 0: none. Then a thousand looks across the meadow. */
    const looks = async (every: number): Promise<string> => { await begin({ scene }); return s.page.evalWith({ timeout: 300000 }, async (every: number) => {
      const x = (globalThis as any).gecam.session, e = x.engine; for (let i = 0, n = 0; i < 150; i++) { x.step(); if (!e.due) continue; if (every && n++ % every === 0) await e.draw(); else e.pictureDebt -= 1; }
      const spot = (a: number, y: number) => e.eye.position.clone().set(Math.sin(a) * 15, y, -8 - Math.cos(a) * 15); let out = ''; for (let i = 0; i < 1000; i++) out += +e.clear(spot(i * 2.4, 0.4 + (i % 7) * 0.25), spot(i * 2.4 + 2.2 + (i % 11) * 0.17, 0.3 + (i % 5) * 0.35)); return out;
    }, every); };
    const none = await looks(0), hidden = none.split('0').length - 1; assert.ok(hidden > 60 && hidden < 700, `${hidden} of 1000 are hidden`); for (const every of soft ? [1] : [1, 3]) { const seen = await looks(every), other = [...seen].filter((c, i) => c !== none[i]).length; assert.equal(other, 0, `${other} of 1000 answers are others when ${every === 1 ? 'every' : 'only one in three'} picture is taken`); }
  });
  test('slips are named on the spot', async () => {
    await begin({ scene: `(g) => { globalThis.joe = g.people.add('man_checked_shirt', { at: [2, -5], name: 'Joe' }); globalThis.car = g.vehicles.add('sedan_us', { at: [6, -14] }); return {}; }` });
    for (const [what, says] of [[`(g) => g.cam.mount(joe, [0, 1.7, 0.1])`, /Joe is a person[^]*joint\('head'\)/], [`(g) => g.cam.trackside({}, car)`, /no road/], [`(g) => g.cam.views(car, ['driver', 'hood'])`, /hood[^]*Fix/], [`(g) => g.cam.shake(1 / 0)`, /shake/], [`(g) => g.cam.film(null)`, /no body[^]*walk\(\{ as/], [`(g) => { g.cam.use('film16'); g.cam.inset(); }`, /film has no picture in picture/]] as const) await assert.rejects(() => run(what), says, what);
  });
});
