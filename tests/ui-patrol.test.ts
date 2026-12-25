// On foot and at the wheel in one game (tests/games/patrol), in a real browser and with every device: get in, drive, get out, search the house. See ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'games/patrol'), { begin: 'foot', place: 'bare' });
type Hands = Awaited<ReturnType<typeof open>>;
const now = (h: Hands) => h.eval(() => { const s = (globalThis as any).__gecamSession, p = s.run.player; return `${p.vehicle ? 'in the car' : 'outside'}, buttons for ${s.input.playMode}`; });
const FOOT = 'outside, buttons for foot', CAR = 'in the car, buttons for car';
/** Puts the player where he would step out of the car, looking at it. */
const beside = (h: Hands) => h.eval(() => { const g = (globalThis as any).__gecamSession.run, c = g.player.boarding.keys().next().value, e = g.player.exit(c), at = c.mount('driver').getWorldPosition(c.position.clone()); g.player.warp([e.x, e.z], [at.x, at.z]); });
const speed = (h: Hands) => h.eval(() => (globalThis as any).__gecamSession.run.player.speed), place = (h: Hands) => h.eval(() => (globalThis as any).__gecamSession.run.player.position.toArray().map((x: number) => +x.toFixed(2)));
const offers = (h: Hands, what: string) => h.soon(`nobody offers "${what}"`, () => h.eval((t: string) => [...document.querySelectorAll('.offer, .touch-offer')].some((e) => e.textContent!.includes(t)), what), () => now(h));
const buttons = (h: Hands) => h.eval(() => [...document.querySelectorAll('[data-touch]')].map((e) => (e as HTMLElement).dataset['touch']));

describe('a game on foot and at the wheel', { timeout: 1200000 }, () => {
  for (const [sets, what] of [['shooter,drive', 'drives up, searches the house and drives off'], ['walk,fly', 'lands with the mail and flies on']]) test(`the autopilot ${what}, with nothing but the buttons`, async () => {
    const h = await open('tv', { sets, begin: 'wheel', place: 'house' }), [log, over] = await h.eval(async () => { const s = (globalThis as any).__gecamSession; s.asPlayer = true; await s.begin(true); for (let n = 1; !s.run.over && n < 60 * 200; n++) { s.step(); if (n % 120 === 0) await new Promise((r) => setTimeout(r)); } return [s.run.journal.map((j: any) => j[1]).filter((t: string) => /used|now/.test(t)), s.run.over]; });
    const seat = sets.includes('fly') ? 'plane' : 'car'; assert.ok(over?.won, JSON.stringify([log, over])); assert.deepEqual(log, [`now wheel, buttons for ${seat}`, 'used: Get out', 'now foot, buttons for foot', 'used: Open the door', 'used: Take the tape', 'used: Get in', `now wheel, buttons for ${seat}`]); await h.close();
  });

  test('keyboard: F gets in and out, and what is still held down means nothing in the other set', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); assert.equal(await now(h), FOOT); await beside(h); await offers(h, 'Get in'); await h.key('KeyF'); await h.becomes(() => now(h), CAR); await offers(h, 'Get out');
    await h.p.keyDown('KeyW'); await h.soon('it does not drive', async () => (await speed(h)) > 3); assert.equal(await h.eval(() => document.querySelectorAll('.offer').length), 0, 'the way out is on offer while driving'); await h.p.keyUp('KeyW');
    await h.key('KeyF'); await h.beat(12); assert.equal(await now(h), CAR, 'nobody gets out of a moving car'); await h.p.keyDown('KeyS'); await h.soon('it does not stop', async () => (await speed(h)) < 0.8); await h.key('KeyF'); await h.becomes(() => now(h), FOOT);
    const at = await place(h); await h.beat(30); assert.deepEqual(await place(h), at, 'S was the brake and now makes him walk'); await h.p.keyUp('KeyS'); await h.p.keyDown('KeyW'); await h.soon('and now he cannot walk', async () => (await speed(h)) > 1); await h.p.keyUp('KeyW');
    assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.cam.holder.own), true, 'the camera is not in his hand again'); await h.close();
  });
  test('pad: the button held down to get in does not get out again', async () => {
    const h = await open(); await h.plug(); await h.pad(0); await h.until('play'); await beside(h); await offers(h, 'Get in'); const square = (on: 0 | 1) => h.p.gamepad.set({ buttons: { 2: on } });
    await square(1); await h.becomes(() => now(h), CAR); await h.beat(90); assert.equal(await now(h), CAR, 'the same press got out'); await square(0); await h.beat(4); await offers(h, 'Get out'); await square(1); await h.becomes(() => now(h), FOOT); await h.beat(90); assert.equal(await now(h), FOOT, 'the same press got in'); await square(0); await h.close();
  });
  for (const shape of ['flat', 'tall'] as const) test(`a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: other buttons as soon as the door shuts, and help only where it belongs`, async () => {
    const h = await open(shape), gas = () => h.eval(() => (globalThis as any).__gecamSession.input.touch.readValue('throttle')); await h.tap('[data-id=play]'); await h.until('play'); let b = await buttons(h); assert.ok(b.includes('fire') && !b.includes('brake'), b.join()); assert.equal(await gas(), 0, 'nobody accelerates on foot');
    await beside(h); await offers(h, 'Get in'); await h.tap('.touch-offer'); await h.becomes(() => now(h), CAR, 'one tap gets in, and not out again'); await h.soon('the buttons stay those of a walker', async () => { b = await buttons(h); return b.includes('brake') && !b.includes('fire'); }, async () => b.join()); await h.soon('it does not accelerate by itself', async () => (await speed(h)) > 1);
    const s = await h.see('[data-touch=brake]'), brake = { id: 1, x: s.x, y: s.y }; await h.p.touch([brake]); await offers(h, 'Get out'); const o = await h.see('.touch-offer'); await h.p.touch([brake, { id: 2, x: o.x, y: o.y }]); await h.p.touch([brake]); await h.becomes(() => now(h), FOOT, 'with the other thumb still on the brake');
    await h.soon('the buttons stay those of a driver', async () => { b = await buttons(h); return b.includes('fire') && !b.includes('brake'); }, async () => b.join()); await h.p.touch([]); await h.beat(20); assert.equal(await now(h), FOOT); assert.equal(await gas(), 0); assert.deepEqual(await h.eval(() => (globalThis as any).__gecamSession.screens.lostOnPhones), []); await h.close();
  });

  test('help and the list of buttons show both sets under a heading each, and one button can be changed alone', async () => {
    const h = await open(), heads = (sel: string) => h.eval((s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent), sel), keys = (id: string) => h.eval((id: string) => (globalThis as any).__gecamSession.screens.input.controls(id, 'keys'), id);
    await h.key('ArrowDown'); await h.key('Enter'); await h.see('.keys.two'); assert.deepEqual(await heads('.keys h3'), ['On foot', 'At the wheel']); const [foot, wheel] = await h.eval(() => [...document.querySelectorAll('.keys section')].map((s) => [...s.querySelectorAll('.key > span:last-child')].map((e) => e.textContent))); assert.ok(foot.includes('Move') && foot.includes('Fire') && !foot.includes('Steer'), foot.join()); assert.ok(wheel.includes('Steer') && wheel.includes('Brake') && wheel.at(-1) === 'Get out' && !wheel.includes('Fire'), wheel.join()); await h.key('Escape');
    await h.eval(() => (globalThis as any).__gecamSession.screens.settings('controls')); await h.click('[data-id=buttons]'); await h.see('.controls'); assert.deepEqual(await heads('.controls h3'), ['On foot', 'At the wheel', 'Always']); const ids = await h.eval(() => [...document.querySelectorAll('.controls .menu-item')].map((e) => (e as HTMLElement).dataset['id'])); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.includes('interact@foot') && ids.includes('interact@car') && ids.indexOf('steer') > ids.indexOf('fire'));
    await h.eval(() => (globalThis as any).__gecamSession.screens.stack.at(-1).model.focus('interact@car')); await h.key('Enter'); await h.soon('nobody listens for the new key', () => h.eval(() => (globalThis as any).__gecamSession.screens.input.rebinding)); await h.key('KeyG'); await h.becomes(() => keys('interact@car'), ['KeyG']); assert.deepEqual(await keys('interact@foot'), ['KeyF']);
    await h.eval(() => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.main.model.focus('play'); }); await h.key('Enter'); await h.until('play'); await beside(h); await offers(h, 'Get in'); await h.key('KeyF'); await h.becomes(() => now(h), CAR); await offers(h, 'Get out'); await h.key('KeyG'); await h.becomes(() => now(h), FOOT); await h.close();
  });
  test('in an aircraft the buttons say what this one has, and whoever flies it chooses how much it helps', async () => {
    const h = await open('tall', { sets: 'walk,fly', begin: 'wheel' }), labels = () => h.eval(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.touch-button')].map((e) => [e.dataset['touch'], e.getAttribute('aria-label')]))), helps = () => h.eval(() => (globalThis as any).__gecamSession.run.player.vehicle?.assist);
    await h.tap('[data-id=play]'); await h.until('play'); await h.soon('the cockpit has no buttons', async () => 'flaps' in (await labels())); await h.becomes(async () => { const l = await labels(); return [l.airbrake, l.boost, l.gear]; }, ['Wheel brakes', 'Full power', undefined], 'its wheels do not fold'); assert.equal(await helps(), 'gentle');
    await h.tap('[data-touch=pause]'); await h.until('pause'); await h.tap('[data-id=settings]'); await h.tap('[data-page=controls]'); assert.equal(await h.eval(() => document.querySelector('[data-id=flyingHelp] .menu-value')!.textContent), 'On'); await h.tap('.p-controls [data-id=flyingHelp]'); await h.soon('the switch does nothing', () => h.eval(() => (globalThis as any).__gecamSession.screens.input.settings.flyingHelp === 'off'));
    await h.tap('.p-controls [data-do=back]'); await h.tap('[data-id=resume]'); await h.until('play'); await h.becomes(helps, 'expert', 'at once'); await h.toTitle(); await h.tap('[data-id=play]'); await h.until('play'); await h.becomes(helps, 'expert', 'and in the next one he takes'); await h.close();
    const k = await open('tv', { sets: 'walk,fly', begin: 'wheel' }); await k.beat(12); await k.key('ArrowDown'); await k.key('Enter'); await k.see('.keys.two'); const cockpit = await k.eval(() => [...document.querySelectorAll('.keys section')].at(-1)!.textContent); assert.ok(cockpit.includes('Wheel brakes') && !cockpit.includes('Air brake') && !cockpit.includes('Gear'), cockpit); await k.key('Escape');
    await k.eval(() => (globalThis as any).__gecamSession.screens.settings('controls')); await k.see('.p-controls [data-id=flyingHelp]'); await k.close(); const c = await open(); await c.eval(() => (globalThis as any).__gecamSession.screens.settings('controls')); await c.see('.p-controls [data-id=invertY]'); assert.equal(await c.eval(() => document.querySelectorAll('[data-id=flyingHelp]').length), 0, 'nobody flies a police car'); await c.close();
  });
  test('a text on the screen changes its buttons with the mode', async () => {
    const h = await open('tv', { sets: 'walk,fly' }); await h.key('Enter'); await h.until('play'); const text = () => h.eval(() => document.querySelector('.goal')!.innerHTML.replace(/ style=""/g, '')); /* what fitting the line leaves behind */ await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal('Look closer with {zoom}')); const foot = await text();
    await beside(h); await offers(h, 'Get in'); await h.key('KeyE'); await h.becomes(() => now(h), 'in the car, buttons for plane'); assert.notEqual(await text(), foot, 'a wheel on foot, the right mouse button in the cockpit'); await offers(h, 'Get out'); await h.key('KeyE'); await h.becomes(() => now(h), FOOT); assert.equal(await text(), foot); await h.close();
  });
  test('after a loss he begins where the checkpoint was, with the buttons for that', async () => {
    const h = await open('tv', { sets: 'drive,shooter', begin: 'wheel' }); await h.key('Enter'); await h.until('play'); assert.equal(await now(h), CAR); const seen = () => h.eval(() => (globalThis as any).__gecamSession.run.cam.holder.on?.name), first = await seen(); await h.key('KeyV'); await h.soon('the camera button does nothing in the seat he begins in', async () => (await seen()) !== first); await h.ahead(4); await offers(h, 'Get out'); await h.key('KeyF'); await h.becomes(() => now(h), FOOT); await h.soon('no checkpoint', () => h.eval(() => !!(globalThis as any).__gecamSession.checkpoint));
    await h.end({ won: false }); await h.see('.results'); await h.key('Enter'); await h.until('play'); assert.equal(await now(h), FOOT, 'the first set is for the wheel, but he stands on his feet'); await h.eval(() => (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); assert.equal(await now(h), CAR); await h.close();
  });
  test('who may get in, and when: not without the key, beside a driver, into a wreck or after remove(); out of a wreck and off a roof always', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await beside(h); const got = await h.eval(() => {
      const s = (globalThis as any).__gecamSession, g = s.run, p = g.player, c = p.boarding.keys().next().value, steps = (n: number) => { for (let i = 0; i < n; i++) s.step(); }, hand = () => { steps(4); return p.atHand; }, press = () => { s.input.bot.press('interact'); steps(12); return !!p.vehicle; }; let key = false; const o: Record<string, unknown> = { free: hand() }, heard: string[] = [], play = g.sound.play.bind(g.sound); g.sound.play = (id: string, how: unknown) => { heard.push(id); return play(id, how); };
      const door = p.boards(c, { in: 'Take the wheel', out: 'Leave it', when: () => key }); o['locked'] = hand(); key = true; o['key'] = hand(); c.driver = { step() {} }; o['driver'] = hand(); c.driver = null; c.wrecked = true; o['wreck'] = hand(); c.wrecked = false; door.remove(); o['removed'] = hand(); p.boards(c); p.boards(c, { out: 'Leave it' }); o['twice'] = [hand(), p.usables.filter((u: any) => u.label === 'Get in').length];
      o['in'] = press(); steps(60); o['words'] = p.atHand; c.wrecked = true; o['out of the wreck'] = press(); o['heard'] = heard.filter((id) => /door/.test(id)); c.wrecked = false; const at = c.mount('driver').getWorldPosition(c.position.clone()); p.warp([p.position.x, p.position.z], [at.x, at.z]); steps(4); o['and in'] = press(); c.place([c.position.x, c.position.z], c.heading, 0); const b = c.body, { qx, qy, qz, qw } = b; b.qx = qy; b.qy = -qx; b.qz = qw; b.qw = -qz; b.py += 2; steps(20); o['in the air'] = press(); steps(220); o['roof'] = [c.upsideDown, p.atHand, press()]; return o;
    });
    assert.deepEqual(got, { free: 'Get in', locked: null, key: 'Take the wheel', driver: null, wreck: null, removed: null, twice: ['Get in', 1], in: true, words: 'Leave it', 'out of the wreck': false, heard: ['car_door_in', 'car_door'], 'and in': true, 'in the air': true, roof: [true, 'Leave it', false] }); await h.close();
  });
  test('whoever else films goes on filming, and his own camera comes back as he held it', async () => {
    const h = await open('tv', { body: 'yes', film: 'dash', begin: 'wheel' }); await h.key('Enter'); await h.until('play'); assert.equal(await now(h), CAR); const got = await h.eval(() => {
      const s = (globalThis as any).__gecamSession, g = s.run, p = g.player, c = p.vehicle, steps = (n: number) => { for (let i = 0; i < n; i++) s.step(); }, o: Record<string, unknown> = {};
      const press = () => { if (!p.vehicle) { const e = p.exit(c), at = c.mount('driver').getWorldPosition(c.position.clone()); p.warp([e.x, e.z], [at.x, at.z]); } steps(60); s.input.bot.press('interact'); steps(12); return p.vehicle ? 'in' : 'out'; };
      const dash = g.cam.holder; o['dashcam'] = [press(), g.cam.holder === dash, p.person.object.visible, press(), g.cam.holder === dash, press(), g.cam.holder === dash]; g.cam.film(p.person); const man = g.cam.holder; o['cameraman'] = [press(), g.cam.holder === man, press(), g.cam.holder === man];
      g.cam.held('chest'); const worn = g.cam.holder.motion.spec; o['his own'] = [press(), g.cam.holder.on === c.mount('driver'), p.person.object.visible, press(), g.cam.holder.motion.spec === worn]; press(); g.cam.film(p.person); const late = g.cam.holder; o['changed on the way'] = [press(), g.cam.holder === late];
      g.cam.cut(() => { p.walk({ at: [60, 60] }); p.drive(c); g.cam.film(p.person); }); o['there at once'] = g.cam.holder.position.distanceTo(c.position) < 15; return o;
    });
    assert.deepEqual(got, { dashcam: ['out', true, true, 'in', true, 'out', true], cameraman: ['in', true, 'out', true], 'his own': ['in', true, false, 'out', true], 'changed on the way': ['out', true], 'there at once': true }); await h.close();
  });
  test('he gets out where there is room: the other side, behind, and nowhere if there is none', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await beside(h); await offers(h, 'Get in'); await h.key('KeyF'); await h.becomes(() => now(h), CAR);
    /** Where he would get out with these walls around the car: metres to the right of its middle and behind its seat. */
    const out = (walls: [number, number, number, number][]) => h.eval((walls: number[][]) => {
      const g = (globalThis as any).__gecamSession.run, c = g.player.vehicle, size = c.object.getObjectByName('size'), made: any[] = [], k = (c.heading * Math.PI) / 180, cos = Math.cos(k), sin = Math.sin(k);
      let mesh: any = null; g.scene.traverse((o: any) => { if (!mesh && o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) mesh = o; }); const Box = size.geometry.constructor;
      for (const [x, z, w, d] of walls) { const m = new mesh.constructor(new Box(w, 3, d), mesh.material); m.position.set(c.position.x + cos * x - sin * z, 1.5, c.position.z + sin * x + cos * z); m.rotation.y = -k; g.world.add(m); made.push(m); }
      const e = g.player.exit(c), r = e && [+((e.x - c.position.x) * cos + (e.z - c.position.z) * sin).toFixed(1), +(-(e.x - c.position.x) * sin + (e.z - c.position.z) * cos).toFixed(1)]; for (const m of made) g.world.remove(m); return r;
    }, walls);
    const free = await out([]); assert.ok(free[0] < -1.2 && free[0] > -2.4, `the driver's door is on the left: ${free}`); const left = [-1.35, 0, 0.12, 9], right = [1.35, 0, 0.12, 9] as any, back = [0, 3.4, 6, 0.4], front = [0, -3.4, 6, 0.4];
    const other = await out([left] as any); assert.ok(other[0] > 1.2 && other[0] < 3, `a wall along the driver's side, thin as it is, sends him to the other: ${other}`); const behind = await out([left, right] as any); assert.ok(behind === null || Math.abs(behind[0]) < 1.4, `between two walls only the ends are left: ${behind}`); assert.equal(await out([left, right, back, front] as any), null, 'walled in');
    await h.close();
  });
});
