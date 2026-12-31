import test from 'node:test';
import assert from 'node:assert/strict';
import { MenuModel, Repeater, neighbour } from '../engine/src/input/menu.ts';
import type { MenuItem } from '../engine/src/input/menu.ts';
import { MAX_BUTTONS, OFFER_HEIGHT, SIZES, fitPicture, scoresOf, touchLayout } from '../engine/src/input/touch-layout.ts';
import type { Spot } from '../engine/src/input/touch-layout.ts';
import { AimAssist, AutoFire, AutoGears, aimedAt, autoThrottle, cornerLimit } from '../engine/src/input/assists.ts';
import { DeviceTracker } from '../engine/src/input/tracker.ts';
import { RumbleMixer } from '../engine/src/input/rumble.ts';
import { radial } from '../engine/src/input/stick.ts';
import { glyph } from '../engine/src/input/glyphs.ts';
import { PAD_BUTTONS, PAD_EXTRA_BUTTONS } from '../engine/src/input/controls.ts';
import { explains, near } from './helpers/input.ts';

test('menu: focus skips disabled items, wraps, and sides change values', () => {
  const log: unknown[] = [];
  const m = new MenuModel([
    { id: 'a', label: 'A', onSelect: () => log.push('a') }, { id: 'b', label: 'B', disabled: true },
    { kind: 'slider', id: 'c', label: 'C', value: 0.5, min: 0, max: 1, step: 0.1, onChange: (v) => log.push(v) },
    { kind: 'toggle', id: 'd', label: 'D', value: false, onChange: (v) => log.push(v) },
    { kind: 'choice', id: 'e', label: 'E', value: 'x', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }], onChange: (v) => log.push(v) },
  ]);
  m.accept(); m.move('down'); assert.equal(m.current.id, 'c'); m.move('right'); m.move('right'); m.move('left'); m.accept();
  m.move('down'); m.accept(); m.move('left'); m.move('left'); m.move('down'); m.accept(); m.move('right'); m.move('down'); assert.equal(m.current.id, 'a'); m.move('up'); assert.equal(m.current.id, 'e');
  assert.deepEqual(log, ['a', 0.6, 0.7, 0.6, true, false, 'y', 'x']);
  for (let i = 0; i < 20; i++) { m.focus('c'); m.move('right'); } assert.equal((m.item('c') as any).value, 1);
});
test('menu: what a search has found is walked through as it stands there, from the best one down and round again', () => {
  const m = new MenuModel(['a', 'b', 'c', 'd'].map((id) => ({ id, label: id.toUpperCase() })) as MenuItem[]), walk = (dir: 'up' | 'down', n: number): string => Array.from({ length: n }, () => { m.move(dir); return m.current.id; }).join('');
  m.shown = ['d', 'a', 'c']; m.item('b').hidden = true; m.focus('d'); assert.equal(walk('down', 4), 'acda'); assert.equal(walk('up', 3), 'dca'); m.shown = null; m.item('b').hidden = false; m.focus('a'); assert.equal(walk('down', 4), 'bcda', 'and then all of them again as they were');
});
test('menu: free layouts pick what lies in that direction', () => {
  const box = (x: number, y: number) => ({ x, y, w: 10, h: 10 });
  const items = [{ id: 'tl', box: box(0, 0) }, { id: 'tr', box: box(100, 0) }, { id: 'bl', box: box(0, 100) }, { id: 'far', box: box(300, 5) }];
  assert.equal(neighbour(box(0, 0), items.slice(1), 'right'), 'tr'); assert.equal(neighbour(box(0, 0), items.slice(1), 'down'), 'bl'); assert.equal(neighbour(box(0, 0), items.slice(1), 'left'), null);
  assert.equal(neighbour(box(100, 0), [items[0]!, items[2]!, items[3]!], 'right'), 'far');
  // The foot of a title: a wide row lies close above three small ones, and to the right means the next small one.
  const foot = [['play', 0, 0, 300, 60], ['way0', 0, 70, 380, 46], ['how', 0, 120, 170, 46], ['settings', 180, 120, 130, 46], ['credits', 320, 120, 120, 46]].map(([id, x, y, w, h]) => ({ id: id as string, box: { x, y, w, h } as { x: number; y: number; w: number; h: number } })), to = (id: string, dir: 'up' | 'down' | 'left' | 'right') => neighbour(foot.find((i) => i.id === id)!.box, foot.filter((i) => i.id !== id), dir);
  assert.deepEqual([to('how', 'right'), to('settings', 'right'), to('credits', 'left'), to('settings', 'left'), to('how', 'up'), to('credits', 'right')], ['settings', 'credits', 'settings', 'how', 'way0', null]);
});
test('menu: a held direction steps once, pauses, then runs', () => {
  const r = new Repeater(); const at: number[] = [];
  for (let i = 0; i < 60; i++) if (r.step({ x: 0, y: -1 }, 1 / 60)) at.push(i);
  assert.equal(at[0], 0); assert.ok(at[1]! >= 22 && at[1]! <= 25, String(at)); assert.equal(at.length, 7);
  assert.equal(r.step({ x: 0, y: 0 }, 1 / 60), null); assert.equal(r.step({ x: 0.4, y: 0 }, 1 / 60), null); assert.equal(r.step({ x: 0.7, y: 0.2 }, 1 / 60), 'right');
});
test('menu mistakes explain themselves', () => {
  const m = (items: any) => () => new MenuModel(items);
  explains(m([]), /at least one item/, /resume/); explains(m([{ id: 'a' }]), /no label/, /label/); explains(m([{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }]), /Two menu items are called "a"/, /own id/);
  explains(m([{ id: 'a', label: 'A', kind: 'range' }]), /kind 'range'/, /'slider'/); explains(m([{ id: 'a', label: 'A', kind: 'choice', value: 'q', options: [{ value: 'x', label: 'X' }] }]), /not one of its options/, /x/);
  explains(m([{ id: 'a', label: 'A', kind: 'slider', value: 5, min: 0, max: 1, step: 0.1 }]), /value is 5/, /0 to 1/);
  const ok = new MenuModel([{ id: 'resume', label: 'Resume' }] as MenuItem[]); explains(() => ok.focus('resum'), /no item "resum"/, /"resume"/);
});

const SCREENS: [string, number, number, any][] = [
  ['iPhone portrait', 390, 844, { top: 47, right: 0, bottom: 34, left: 0 }], ['iPhone landscape', 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }],
  ['Pixel portrait', 412, 915, { top: 0, right: 0, bottom: 0, left: 0 }], ['Pixel landscape', 915, 412, { top: 0, right: 0, bottom: 0, left: 36 }], ['small phone', 360, 640, { top: 24, right: 0, bottom: 0, left: 0 }], ['small landscape', 640, 360, { top: 0, right: 0, bottom: 0, left: 0 }],
  ['tablet', 1180, 820, { top: 24, right: 0, bottom: 20, left: 0 }], ['tablet portrait', 820, 1180, { top: 24, right: 0, bottom: 20, left: 0 }], ['full HD touch', 1920, 1080, { top: 0, right: 0, bottom: 0, left: 0 }], ['foldable', 720, 748, { top: 0, right: 0, bottom: 0, left: 0 }],
];
test('in a round of 52in1 no small button stands under its scores, on every screen, and upright all writing begins below them', () => {
  for (const aspect of [undefined, 4 / 3]) for (const [name, w, h, safe] of [...SCREENS, ['the smallest', 320, 568, { top: 20, right: 0, bottom: 0, left: 0 }], ['the smallest, held sideways', 568, 320, { top: 0, right: 0, bottom: 0, left: 0 }]] as typeof SCREENS) for (let n = 1; n <= MAX_BUTTONS; n++) for (const players of [2, 3, 4]) {
    const l = touchLayout(w, h, safe, n, aspect, 1, players), { corner, inset, ...rest } = l, { corner: _, inset: i0, ...was } = touchLayout(w, h, safe, n, aspect), box = scoresOf(w, players), at = `${name}, ${n} buttons, ${players} players${aspect ? ', 4:3' : ''}`; void _; assert.deepEqual(rest, was, `${at}: the thumbs' controls move`); assert.deepEqual(inset, { ...i0, top: aspect || l.kind === 'landscape' ? i0.top : Math.max(i0.top, box.h - 6) }, at);
    corner.forEach((s, i) => {
      assert.ok(s.x + s.r <= w - box.w || s.y - s.r >= box.h, `${at}: the scores lie on small button ${i}`); assert.ok(s.x - s.r >= safe.left && s.y - s.r >= safe.top && s.y + s.r <= h - safe.bottom && s.r >= 22, `${at}: small button ${i} leaves the safe area`);
      for (const [what, q] of [...corner.slice(i + 1), l.stick, ...l.buttons].map((q, k) => [k, q] as const)) assert.ok(Math.hypot(s.x - q.x, s.y - q.y) >= s.r + q.r - 0.01, `${at}: small button ${i} lies on control ${what}`);
      if (!aspect) assert.ok(l.kind === 'portrait' ? s.y + s.r <= l.inset.top : s.x + s.r <= l.inset.left, `${at}: small button ${i} lies on what is written`);
    });
  }
  assert.deepEqual(touchLayout(844, 390, undefined, 3, undefined, 1, 0), touchLayout(844, 390, undefined, 3)); assert.deepEqual([scoresOf(390, 4), scoresOf(844, 2), scoresOf(844, 0)], [{ w: 176, h: 121.8 }, { w: 288, h: 75.4 }, { w: 0, h: 0 }]);
});
test('touch layouts: inside the safe area, nothing overlaps, big enough for a thumb, on every screen', () => {
  for (const aspect of [undefined, 4 / 3]) for (const [name, w, h, safe] of SCREENS) for (const size of Object.values(SIZES)) for (let n = 1; n <= MAX_BUTTONS; n++) {
    const l = touchLayout(w, h, safe, n, aspect, size); const at = `${name}, ${n} buttons${aspect ? ', 4:3' : ''}, size ${size}`, was = touchLayout(w, h, safe, n, aspect).buttons[0]!.r, now = l.buttons[0]!.r;
    assert.ok(size > 1 ? now >= was : now <= was, at); if (size > 1 && Math.min(w, h) > 800) assert.ok(now > was * 1.2, `${at}: there is room for large ones here`);
    if (!aspect) { // the picture is the whole screen, and says how far the controls reach into it: all buttons lie in what it gives away, or at the sides of a phone that lies
      assert.deepEqual(l.picture, { x: 0, y: 0, w, h }, at); const thumbs = [l.stick, ...l.buttons], i = l.inset;
      if (l.kind === 'portrait') { assert.ok(thumbs.every((s) => s.y - s.r >= h - i.bottom), `${at}: a control lies on what is written`); assert.ok(l.corner.every((s) => s.y + s.r <= i.top), at); assert.ok(h - i.bottom > h * 0.52, `${at}: only ${(1 - i.bottom / h).toFixed(2)} of the picture is free`); assert.ok(l.stick.y > h * 0.6 && l.buttons[0]!.y > h * 0.6, `${at}: the thumbs lie too high`); }
      else { assert.ok(l.corner.every((s) => s.x + s.r <= i.left || s.x - s.r >= w - i.right), at); assert.ok(l.stick.y + l.stick.r < h * 0.7625, `${at}: the stick lies on the date`); }
    } else {
      near(l.picture.w / l.picture.h, 4 / 3, 1e-6, at); assert.ok(l.picture.w <= w + 0.01 && l.picture.h <= h + 0.01, at);
      if (l.kind === 'portrait') { assert.ok(l.picture.y >= safe.top); assert.ok(l.buttons.every((b) => b.y - b.r >= l.picture.y + l.picture.h - 1), `${at}: a button covers the picture`); }
    }
    const spots: [string, Spot][] = [...l.buttons.map((b, i) => [`button ${i}`, b] as [string, Spot]), ...l.corner.slice(0, 2).map((b, i) => [`corner ${i}`, b] as [string, Spot]), ['stick', l.stick]];
    for (const [k, s] of spots) {
      assert.ok(s.x - s.r >= safe.left && s.x + s.r <= w - safe.right && s.y - s.r >= safe.top && s.y + s.r <= h - safe.bottom, `${at}: ${k} leaves the safe area ${JSON.stringify(s)}`);
      assert.ok(s.r * 2 >= 44, `${at}: ${k} is only ${s.r * 2} px`);
    }
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) { const [a, p] = spots[i]!; const [b, q] = spots[j]!; const gap = Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r; assert.ok(gap >= 0, `${at}: ${a} and ${b} overlap by ${(-gap).toFixed(1)}`); }
    const z = l.stickZone; assert.ok(l.buttons.every((b) => b.x - b.r > z.x + z.w - 1 || b.y + b.r < z.y), `${at}: a button lies in the stick zone`);
    // Two pop-ups of a generous width: stacked in portrait, side by side in landscape.
    const right = w - l.offers.right; const bottom = h - l.offers.bottom; const pw = 170;
    for (const k of [0, 1]) {
      const r = l.kind === 'portrait' ? { x: right - pw, y: bottom - OFFER_HEIGHT - k * (OFFER_HEIGHT + 10) } : { x: right - pw - k * (pw + 10), y: bottom - OFFER_HEIGHT };
      for (const [name2, s] of spots) { const dx = Math.max(r.x - s.x, 0, s.x - r.x - pw); const dy = Math.max(r.y - s.y, 0, s.y - r.y - OFFER_HEIGHT); if (k === 1 && name2 === 'stick') continue; assert.ok(Math.hypot(dx, dy) >= s.r, `${at}: pop-up ${k} covers ${name2}`); }
      assert.ok(r.x >= 0 && r.y >= 0, at);
    }
    assert.ok(l.stick.x > z.x && l.stick.x < z.x + z.w && l.stick.y > z.y && l.stick.y < z.y + z.h, at);
  }
  explains(() => touchLayout(390, 844, undefined, 7), /7 touch buttons/, /prompts\.offer/);
  assert.deepEqual(fitPicture(1920, 1080), { x: 240, y: 0, w: 1440, h: 1080 });
});

const eye = { position: { x: 0, y: 1.6, z: 0 }, yaw: 0, pitch: 0 };
const man = (deg: number, dist = 10) => ({ id: 'm', position: { x: -Math.sin((deg * Math.PI) / 180) * dist, y: 1.6, z: -Math.cos((deg * Math.PI) / 180) * dist }, radius: 0.35 });
test('aim: angles follow three.js, left is positive', () => {
  const a = aimedAt(eye, [man(5)])!; near((a.yaw * 180) / Math.PI, 5, 1e-6); near(a.pitch, 0, 1e-9); near(a.distance, 10, 1e-9);
  assert.equal(aimedAt(eye, [man(40)]), null); assert.equal(aimedAt({ ...eye, yaw: Math.PI - 0.05 }, [man(-178)])!.target.id, 'm', 'works across the back');
});
test('aim assist: slows, follows, snaps when aiming, and leaves an idle player alone', () => {
  const s = new AimAssist(); const still = s.adjust(1 / 60, eye, { yaw: 0, pitch: 0 }, [man(3)], { strength: 1 }); assert.deepEqual(still, { yaw: 0, pitch: 0 }); assert.deepEqual(s.adjust(1 / 60, eye, { yaw: 0, pitch: 0 }, [man(4)], { strength: 1 }), { yaw: 0, pitch: 0 }, 'a passing target does not drag the view of someone who does nothing');
  const on = new AimAssist().adjust(1 / 60, eye, { yaw: 0.02, pitch: 0 }, [man(0)], { strength: 1 }); near(on.yaw, 0.02 * 0.45, 1e-9);
  const away = new AimAssist().adjust(1 / 60, eye, { yaw: 0.02, pitch: 0 }, [man(30)], { strength: 1 }); assert.equal(away.yaw, 0.02);
  assert.equal(new AimAssist().adjust(1 / 60, eye, { yaw: 0.02, pitch: 0 }, [man(0)], { strength: 0 }).yaw, 0.02);
  const f = new AimAssist(); let v = { ...eye }; for (let i = 0; i <= 60; i++) { const t = man(i / 6); const d = f.adjust(1 / 60, v, { yaw: 0, pitch: 0 }, [t], { strength: 1, moving: true }); v = { ...v, yaw: v.yaw + d.yaw }; } assert.ok((v.yaw * 180) / Math.PI > 4, 'strafing past a target carries the aim along');
  const p = new AimAssist(); v = { ...eye }; for (let i = 0; i < 20; i++) { const d = p.adjust(1 / 60, v, { yaw: 0, pitch: 0 }, [man(6)], { strength: 1, aimStarted: i === 0 }); v = { ...v, yaw: v.yaw + d.yaw }; } near((v.yaw * 180) / Math.PI, 6, 0.6, `after 0.33 s the aim is at ${(v.yaw * 180) / Math.PI} of 6 degrees`);
});
test('auto fire: after a moment on a visible target, and not through walls', () => {
  const f = new AutoFire(); const a = aimedAt(eye, [man(0)]); let first = -1; for (let i = 0; i < 30; i++) if (f.step(1 / 60, a, () => true) && first < 0) first = i; assert.ok(first >= 7 && first <= 9, String(first));
  for (let i = 0; i < 12; i++) f.step(1 / 60, null, () => true); assert.equal(f.firing, false);
  const w = new AutoFire(); for (let i = 0; i < 60; i++) assert.equal(w.step(1 / 60, a, () => false), false);
});
test('driving assists: throttle, corner speed, gears that do not hunt', () => {
  assert.equal(autoThrottle({ speed: 30, brake: 0 }), 1); assert.equal(autoThrottle({ speed: 30, brake: 0.4 }), 0); assert.equal(autoThrottle({ speed: 30, brake: 0, limit: 20 }), 0); assert.ok(autoThrottle({ speed: 19, brake: 0, limit: 20 }) > 0.5);
  near(cornerLimit([{ distance: 0, radius: 50 }]), Math.sqrt(450)); assert.ok(cornerLimit([{ distance: 60, radius: 50 }]) > cornerLimit([{ distance: 0, radius: 50 }])); assert.equal(cornerLimit([]), Infinity);
  const g = new AutoGears({ ratios: [3.6, 2.2, 1.5, 1.15, 0.92], up: 6800, down: 2600 });
  let speed = 2; let shifts = 0; let was = 1; const rpm = () => Math.max(900, speed * g.ratios[g.gear - 1]! * 4.1 * 9.55 / 0.31); const seen: number[] = [];
  for (let i = 0; i < 60 * 40; i++) { speed += i < 60 * 25 ? (55 - speed) * 0.0025 : -0.05; const r = g.step(1 / 60, rpm(), i < 60 * 25 ? 1 : 0); if (r.gear !== was) { shifts++; seen.push(r.gear); was = r.gear; } }
  assert.deepEqual(seen, [2, 3, 4, 5, 4, 3, 2, 1], 'up through the gears while pulling, down again to a stop, each once'); assert.equal(shifts, 8);
  explains(() => new AutoGears({ ratios: [3.6, 2.2], up: 6000, down: 4500 }), /would hunt/, /Set down to 3300/); explains(() => new AutoGears({ ratios: [1, 2], up: 6000, down: 2000 }), /ratios/, /each smaller/);
});

test('tracker, rumble and stick maths in isolation', () => {
  const t = new DeviceTracker('kbm'); assert.equal(t.soft('pad', 0.4), false); t.step(2); assert.equal(t.soft('pad', 0.7), false); assert.equal(t.soft('pad', 0.7), true); assert.equal(t.current, 'pad'); assert.equal(t.soft('kbm', 5), false, 'too soon'); t.step(1); assert.equal(t.soft('kbm', 5), true);
  const m = new RumbleMixer(); m.hum('engine', 0.1, 0.3); m.pulse({ strong: 0.9, seconds: 0.1 }); m.pulse({ strong: 0.9, seconds: 0.1 }); assert.deepEqual(m.mix(0.05), { strong: 1, weak: 0.3, leftTrigger: 0, rightTrigger: 0 }); m.mix(0.06); assert.equal(m.mix(0.01).strong, 0.1);
  for (let a = 0; a < 6.3; a += 0.1) { const r = radial(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.12, 0.95); near(Math.atan2(r.y, r.x), Math.atan2(Math.sin(a), Math.cos(a)), 1e-9); near(r.tilt, 0.48 / 0.83, 1e-9); }
});
test('every control has a glyph, well-formed and without fonts', () => {
  for (const style of ['playstation', 'xbox'] as const) for (const c of [...PAD_BUTTONS, ...PAD_EXTRA_BUTTONS, 'dpad', 'leftStick', 'rightStick', 'leftStick.x', 'leftStick.y', 'rightStick.x', 'rightStick.y']) { const s = glyph(c, style); assert.match(s, /^<svg [^>]+aria-label="[^"]+">.+<\/svg>$/); assert.ok(!s.includes('<text') && !/NaN|undefined/.test(s), c); }
  for (const c of ['KeyW', 'Digit7', 'ArrowUp', 'Numpad5', 'F1', 'MouseLeft', 'MouseRight', 'MouseMiddle', 'MouseBack', 'MouseForward', 'WheelUp', 'WheelDown', 'mouse movement', 'tap', 'swipeLeft']) assert.match(glyph(c), /^<svg/);
  explains(() => glyph('A'), /No glyph for pad control 'A'/, /PAD_BUTTONS/); explains(() => glyph(undefined as any), /needs a control name/, /promptHTML/);
});
