// Somebody else films the player on foot: what the stick means while the crew walks about, and what the mouse does.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { load, play, slab, V } from './seats-lab.ts'; // before the engine: see there

before(load);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180, DEG = 180 / Math.PI;
const filmed = (o: object, place: (g: any) => void = () => {}) => play({ controls: 'walk', build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); place(g); g.cam.film(g.player.person ?? g.player, { style: 'documentary', distance: 3.6, ...o }); return {}; } }, {});
/** What so many pixels of a mouse turn a head by, radians; a crew goes round by three times that. */
const mouse = (g: any, px: number): number => ((-px * 0.04 * Math.PI) / 180) * g.input.lookScale;
/** Where the lens looks, in degrees. */
const looks = (g: any): number => { const f = V(0, 0, -1).applyQuaternion(g.cam.quaternion); return Math.atan2(f.x, -f.z) * DEG; }, seen = (g: any): boolean => !!g.cam.inFrame(g.player.position.clone().setY(1.3), { seen: false });

describe('whoever is filmed', () => {
  // Told to stay behind him or before him, the crew keeps going round to its side. Up on the stick went round with it: he walked in circles.
  for (const side of ['behind', 'front', undefined]) test(`walks straight on with the stick held, whatever side the crew keeps to: ${side ?? 'any'}`, async () => {
    const p = await filmed(side ? { side } : {}), g = p.run; p.go(1); p.hold(1, 'move', [0, 1]); p.go(1.2); const at = g.player.position.clone(), way = g.player.heading; let most = 0; p.go(12, () => { most = Math.max(most, Math.abs(wrap(g.player.heading - way))); });
    assert.ok(most < 2, `he turns by ${most.toFixed(0)} degrees`); assert.ok(g.player.position.distanceTo(at) > 18, `${g.player.position.distanceTo(at).toFixed(1)} m in 12 s`);
  });
  for (const [px, asked, late] of [[110, 13, 1.5], [500, 60, 2.2], [-900, -108, 2.8]] as const) test(`turns the picture with the mouse at once, and the crew comes after it: ${px} pixels`, async () => {
    const p = await filmed({}), g = p.run; p.go(3); const from = looks(g); let lost = 0; for (let i = 0; i < 6; i++) { p.look(1, mouse(g, px / 6)); p.go(1 / 60); } const soon = Math.abs(wrap(looks(g) - from)); assert.ok(soon > 3.5, `after a tenth of a second ${soon.toFixed(1)} degrees`);
    p.go(late, () => { if (!seen(g)) lost++; }); assert.ok(Math.abs(wrap(looks(g) - from - asked)) < 9, `asked for ${asked}, it has turned by ${wrap(looks(g) - from).toFixed(0)}`); assert.equal(lost, 0, 'he is out of the picture on the way');
  });
  test('stays in the picture on the way round, also when it begins with a close-up', async () => {
    for (const px of [300, 1200, -1800]) { const p = await filmed({}), g = p.run, h = g.cam.holder; p.go(2); p.go(1.5, () => { h.shot = 2; h.think = 9; }); assert.ok(g.engine.view.electronics.zoom > 2, 'no close-up'); let lost = 0; for (let i = 0; i < 24; i++) { p.look(1, mouse(g, px / 24)); p.go(1 / 60); } p.go(4, () => { if (!g.cam.inFrame(g.player.position.clone().setY(1.6), { seen: false })) lost++; }); assert.ok(lost < 20, `${px} pixels: out of the picture for ${(lost / 60).toFixed(1)} s`); }
  });
  test('is filmed from the way round that was asked for, also when it is the longer one', async () => {
    const p = await filmed({}), g = p.run; p.go(3); let turned = 0, last = looks(g); for (let i = 0; i < 12; i++) { p.look(1, mouse(g, 1800 / 12)); p.go(1 / 60, () => { turned += wrap(looks(g) - last); last = looks(g); }); } p.go(4, () => { turned += wrap(looks(g) - last); last = looks(g); }); assert.ok(turned > 110, `the picture has turned by ${turned.toFixed(0)}`);
  });
  test('with a controller the crew stops soon after the stick is let go', async () => {
    const p = await filmed({}), g = p.run; Object.defineProperty(g.input, 'device', { value: 'pad' }); p.go(3); for (let i = 0; i < 60; i++) { p.look(1, -2.4 / 60); p.go(1 / 60); } const then = looks(g); p.go(3); assert.ok(Math.abs(wrap(looks(g) - then)) < 45, `${wrap(looks(g) - then).toFixed(0)} degrees after it was let go`);
  });
  // He turned by all that the stick had asked for and the picture by a third of it: after that he walked across the picture with the stick still pushed away from the lens.
  for (const [what, device, seconds, turn] of [['the right stick', 'pad', 1, (g: any, t: number) => ((t > 0.4 ? 255 : 170) / 60 / DEG) * g.input.lookScale], ['half the right stick', 'pad', 1.5, (g: any) => (50 / 60 / DEG) * g.input.lookScale], ['half a turn with the mouse', 'kbm', 0.5, (g: any) => -mouse(g, 1500 / 30)], ['half a turn with a finger', 'touch', 1, (g: any) => (450 / 60) * (0.4 / DEG) * g.input.lookScale]] as const) test(`walks away from the lens again soon after it was turned on the way: ${what}`, async () => {
    for (const side of [1, -1]) for (const run of [false, true]) {
      const p = await filmed({}), g = p.run; Object.defineProperty(g.input, 'device', { value: device }); p.go(1); p.hold(1, 'move', [0, 1]); p.hold(1, 'run', run); p.go(6); const h = g.player.heading, v = looks(g); for (let i = 0; i < seconds * 60; i++) { p.look(1, -side * turn(g, i / 60)); p.go(1 / 60); }
      const off = (): number => { const eye = g.cam.position, at = g.player.position; return wrap(g.player.heading - Math.atan2(at.x - eye.x, eye.z - at.z) * DEG); }; p.go(2); const says = `${side} ${run}: he turned by ${wrap(g.player.heading - h).toFixed(0)} degrees, the picture by ${wrap(looks(g) - v).toFixed(0)}`; assert.ok(Math.abs(off()) < 10, `${says}; two seconds later he walks ${off().toFixed(0)} off`);
      const way = g.player.heading; let most = 0; p.go(8, () => { most = Math.max(most, Math.abs(wrap(g.player.heading - way))); }); assert.ok(most < 6, `${says}; after that by ${most.toFixed(0)}`);
    }
  });
  test('walks straight on with a hand on the mouse that only trembles', async () => {
    for (const side of ['behind', 'front']) { const p = await filmed({ side }), g = p.run; p.go(1); p.hold(1, 'move', [0, 1]); p.go(1.2); const way = g.player.heading; let n = 0, most = 0; p.go(16, () => { if (++n % 100 === 0) p.look(1, mouse(g, n % 200 ? 2 : -2)); most = Math.max(most, Math.abs(wrap(g.player.heading - way))); }); assert.ok(most < 6, `${side}: he turns by ${most.toFixed(0)} degrees`); }
  });
  test('sees where the crew can get to when it cannot go further, and stays in the picture', async () => {
    const p = await filmed({}, (g) => { for (const x of [-1.4, 1.4]) g.world.add(slab(x, 1.5, 0, 0.3, 3, 30), { surface: 'concrete' }); }), g = p.run; p.go(3); const from = looks(g); let lost = 0; for (let i = 0; i < 6; i++) { p.look(1, -0.1); p.go(1 / 60); } p.go(6, () => { if (!seen(g)) lost++; }); assert.equal(lost, 0); assert.ok(Math.abs(Math.sin((looks(g) - from) / DEG)) < 0.5, `between two walls the lens looks along them: ${wrap(looks(g) - from).toFixed(0)}`);
  });
});
