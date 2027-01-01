// The picture fills the window at every shape: the rule itself, and small games in the browser. GC_GPU=swiftshader does it without a graphics card.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { bendOf, detailOf, marginOf, pixelsOf, shapeOf, slopes, straighten, TV, widest } from '../engine/src/camera/frame.ts';
import { MODELS } from '../engine/src/camera/models.ts';
import { clipSize } from '../engine/src/record/index.ts';
import { Space } from '../engine/src/ui/space.ts';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const near = (a: number, b: number, by: number, what = ''): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`), RAD = Math.PI / 180;
/** The windows 52in1.com asks for, a phone held both ways, and one that is 4:3. */
const WINDOWS = [[1600, 900], [2100, 900], [1200, 900], [390, 844], [844, 390]] as const;

describe('the rule', () => {
  test('4:3 is what it was, and a window that is a pixel off as well', () => {
    for (const a of [4 / 3, 960 / 720, 1024 / 768, 1366 / 1024, NaN]) assert.equal(shapeOf(a), TV); assert.deepEqual(TV, { aspect: 4 / 3, samples: 720, lines: 480 });
    for (const fov of [6, 27, 50, 74]) { const s = slopes(4 / 3, fov * RAD), x = Math.tan((fov * RAD) / 2); assert.deepEqual(s, { x: x * 0.75 * (4 / 3), y: x * 0.75 }); }
    assert.deepEqual(pixelsOf(TV, [800, 540]), [800, 540]); assert.deepEqual(pixelsOf(TV, [480, 324]), [480, 324]); for (const m of Object.values(MODELS)) if (!/^(?:cctv|onboard)$/.test(m.id)) assert.equal(marginOf(4 / 3, m.lens.barrel), 1.12, m.id); assert.deepEqual(clipSize(TV), [960, 720]); assert.deepEqual(clipSize(TV, true), [640, 480]);
    const s = new Space(); assert.deepEqual([s.W, s.H, s.left, s.right, s.top, s.foot, s.own, s.at(288)], [640, 480, 40, 600, 32, 446, 0, 288]);
  });
  test('how much a window sees, line by line', () => {
    // window, samples, lines, degrees across and down with a lens of 50 degrees, worked out from the rule by hand
    for (const [w, h, samples, lines, across, down] of [[1600, 900, 960, 480, 63.74, 38.55], [2100, 900, 1264, 480, 72.73, 35.03], [390, 844, 424, 816, 38.49, 74.15], [844, 390, 1168, 480, 70.69, 36.29], [1000, 1000, 624, 556, 46.64, 46.64]] as const) {
      const s = shapeOf(w / h), l = slopes(s.aspect, 50 * RAD), at = `${w} x ${h}`; assert.deepEqual([s.samples, s.lines], [samples, lines], at); near((2 * Math.atan(l.x)) / RAD, across, 0.01, `${at} across`); near((2 * Math.atan(l.y)) / RAD, down, 0.01, `${at} down`); near(l.x / l.y, w / h, 1e-9, at);
    }
    let was = { x: 0, y: Infinity }; for (let a = 0.3; a <= 4; a += 0.05) { const l = slopes(a, 50 * RAD), s = shapeOf(a); assert.ok(l.x > was.x && l.y <= was.y + 1e-9, `at ${a.toFixed(2)} it sees less although it is wider`); assert.ok(s.samples <= 1920 && s.samples % 8 === 0 && s.lines % 4 === 0 && s.lines >= 480, JSON.stringify(s)); was = l; }
    assert.deepEqual([shapeOf(9).aspect, shapeOf(0.1).aspect], [4, 0.3]);
  });
  test('no window shows more than what counts as in anybody\'s picture: no phone, no cinema and no two monitors side by side', () => {
    for (const fov of [6, 27, 50, 74]) for (const a of [9 / 21, 9 / 16, 1, 4 / 3, 16 / 9, 21 / 9, 32 / 9, 5]) { const most = widest(fov * RAD), l = slopes(shapeOf(a).aspect, fov * RAD); assert.ok(l.x <= most.x + 1e-9 && l.y <= most.y + 1e-9, `${a.toFixed(2)} to 1 with a lens of ${fov} degrees`); }
  });
  test('the light costs as much at every shape, and less in a small window', () => {
    for (let a = 0.3; a <= 4; a += 0.1) for (const [w, h] of [[800, 540], [480, 324]] as const) { const s = shapeOf(a), [x, y] = pixelsOf(s, [w, h]); assert.ok(x * y < w * h * 1.02, `${a.toFixed(1)}: ${x} x ${y}`); assert.ok((x / s.samples) * 0.9 > 0.42 * (w / 800) && y / s.lines > 0.6 * (h / 540), `${a.toFixed(1)}: ${x} x ${y} for ${s.samples} x ${s.lines}`); }
    assert.equal(detailOf(TV, 720), 1); assert.equal(detailOf(TV, 500), 0); assert.ok(detailOf(TV, 600) > 0.3 && detailOf(TV, 600) < 0.6); assert.equal(detailOf(shapeOf(457 / 332), 332), 0); assert.equal(detailOf(shapeOf(457 / 697), 697), 0); // four copies on a page of the hub
  });
  test('the scene is drawn as far as the bent picture reaches, for every lens and shape', () => {
    for (const m of Object.values(MODELS)) for (const zoom of [1, 3]) for (let a = 0.3; a <= 4; a += 0.1) {
      const now = 2 * Math.atan(Math.tan((m.lens.fov * RAD) / 2) / Math.min(zoom, m.lens.zoom)), bend = bendOf(m.lens, now), r2 = (y: number, x: number) => (x * x * a * a + y * y) / (a * a + 1);
      for (const [x, y] of [[1, 0], [0, 1]] as const) { const q = r2(y, x); assert.ok(1 + bend * q + bend * 0.25 * q * q <= marginOf(a, bend) + 1e-9 || a === 4 / 3, `${m.id} at ${a.toFixed(1)}: the edge takes from beyond what is drawn`); }
      const k = straighten(0.7, -0.6, a, bend), q = r2(-0.6 * k, 0.7 * k); near(k * (1 + bend * q + bend * 0.25 * q * q), 1, 1e-4, `${m.id}: there and back`);
    }
  });
  test('and into its corners, in every colour', () => {
    for (const { id, lens: { barrel: b, fringe } } of Object.values(MODELS)) for (const shape of [TV, ...[0.3, 0.46, 1, 16 / 9, 21 / 9, 4].map(shapeOf)]) {
      const A = shape.aspect, u = 1 - 1 / shape.samples, v = 1 - 1 / shape.lines, r = (u * u * A * A + v * v) / (A * A + 1), far = Math.max(u, v) * (1 + b * r + b * 0.25 * r * r) * (1 + fringe * r); // the middle of the last dot, and red a little further out
      assert.ok(far <= marginOf(A, b) + 0.008, `${id} at ${A.toFixed(2)}: its corners ask for ${far.toFixed(3)}, and ${marginOf(A, b).toFixed(3)} is drawn`);
    }
  });
  test('a clip has the shape of the window, even sides, and no more pixels than an encoder takes', () => {
    for (let a = 0.3; a <= 4; a += 0.05) for (const small of [false, true]) { const s = shapeOf(a), [w, h] = clipSize(s, small); assert.ok(w % 2 === 0 && h % 2 === 0 && w <= 1920 && Math.ceil(w / 16) * Math.ceil(h / 16) <= 4096, `${w} x ${h}`); near(w / h / s.aspect, 1, 0.012, `${w} x ${h}`); }
    assert.deepEqual(clipSize(shapeOf(16 / 9)), [1280, 720]);
  });
});

const soft = process.env['GC_GPU'] === 'swiftshader', gpu = soft ? 'swiftshader' : undefined, dir = path.join(import.meta.dirname, 'games/window'), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits for something that should happen within a moment; without a graphics card a moment is long. What has not come by then is for the assertion that follows. */
const until = async (ok: () => Promise<boolean>, most = soft ? 90000 : 10000): Promise<void> => { for (const end = Date.now() + most; Date.now() < end && !(await ok()); ) await wait(40); };
/** Brightness of the outermost rows and columns and of the four corners, as shares of the picture's middle. */
const edges = (png: Buffer): Record<string, number> => {
  const { data, width: w, height: h } = decodePng(png), n = data.length / (w * h), L = (x: number, y: number): number => { const o = (y * w + x) * n; return data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11; };
  const box = (x0: number, y0: number, x1: number, y1: number): number => { let s = 0, k = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += L(x, y); k++; } return s / k; }, mid = box(w >> 2, h >> 2, (w * 3) >> 2, (h * 3) >> 2);
  return Object.fromEntries(Object.entries({ left: box(0, 0, 2, h), right: box(w - 2, 0, w, h), top: box(0, 0, w, 2), foot: box(0, h - 2, w, h), 'upper left': box(0, 0, 5, 5), 'upper right': box(w - 5, 0, w, 5), 'lower left': box(0, h - 5, 5, h), 'lower right': box(w - 5, h - 5, w, h) }).map(([k, v]) => [k, v / mid]));
};

describe('in the browser', { timeout: 1500000 }, () => {
  const tv: string[] = [];
  test('the picture reaches every edge and every corner, on tape and on film; 4:3 as it was does not', async () => {
    for (const [w, h] of WINDOWS) for (const camera of ['hi8', 'film16color']) {
      const s = await Stage.open(dir, { gpu, width: w, height: h, whole: true, args: { camera } });
      try { await s.call('begin', false, 1); await s.call('advance', 1.2, soft ? 0.2 : 1); const e = edges(await s.photo(undefined, w, h)); for (const [k, v] of Object.entries(e)) assert.ok(v > 0.3, `${camera} at ${w} x ${h}: ${k} has ${(v * 100).toFixed(0)}% of the light of the middle`); } finally { await s.close(); }
    }
    for (const camera of ['hi8', 'film16color']) { const s = await Stage.open(dir, { gpu, args: { camera } }); try { await s.call('begin', false, 1); await s.call('advance', 1.2, soft ? 0.2 : 1); const e = edges(await s.photo()); assert.ok(camera === 'hi8' ? e.left < 0.2 && e.right < 0.2 : e['upper left'] < 0.2, `the tools without --size show ${JSON.stringify(e)}`); } finally { await s.close(); } }
  });

  const model = { ...MODELS.betacam, lens: { ...MODELS.betacam.lens, fov: 66, zoom: 1, barrel: 0.2, vignette: 0 } }; // bent like a security camera, on a tape that keeps fine things
  test('onScreen says where something stands in the bent picture of any window, and inFrame where it would on a television', async () => {
    for (const [w, h] of [[1600, 900], [390, 844], [960, 720]]) {
      const s = await Stage.open(dir, { gpu, width: w, height: h, whole: true, args: { marks: 'yes' } });
      try {
        await s.call('begin', false, 1); await s.page.eval((m: any) => (globalThis as any).gecam.session.run.cam.use(m), model); await s.call('advance', 1.5, soft ? 0.3 : 1.2);
        const { data, width: W, height: H } = decodePng(await s.photo(undefined, w, h)), n = data.length / (W * H), all = (await s.page.eval(() => { const { run, state } = (globalThis as any).gecam.session; return state.marks.map((m: any) => ({ is: run.cam.onScreen(m.position, { seen: false }), tv: run.cam.inFrame(m.position, { seen: false }) })); })) as { is: { x: number; y: number; size: number } | null; tv: object | null }[]; let seen = 0;
        for (const { is } of all) {
          if (!is || is.x < 0.05 || is.x > 0.95 || is.y < 0.05 || is.y > 0.95) continue; seen++; const r = is.size * H * 0.13, px = is.x * W, py = is.y * H; let sx = 0, sy = 0, k = 0;
          for (let y = Math.max(0, Math.floor(py - r * 2.4)); y < Math.min(H, py + r * 2.4); y++) for (let x = Math.max(0, Math.floor(px - r * 2.4)); x < Math.min(W, px + r * 2.4); x++) { const o = (y * W + x) * n, l = data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11; if (l < 70) { sx += x + 0.5; sy += y + 0.5; k++; } }
          assert.ok(k > r * r, `${w} x ${h}: no ball near ${px.toFixed(0)}, ${py.toFixed(0)}`); const off = Math.hypot(sx / k - px, sy / k - py) / H; assert.ok(off < 0.008, `${w} x ${h}: a ball stands at ${(sx / k).toFixed(1)}, ${(sy / k).toFixed(1)}, and onScreen says ${px.toFixed(1)}, ${py.toFixed(1)}`);
        }
        assert.ok(seen >= 2, `${w} x ${h}: only ${seen} balls are in the picture`); tv.push(JSON.stringify(all.map((x) => x.tv)));
      } finally { await s.close(); }
    }
    assert.deepEqual([tv[1], tv[2]], [tv[0], tv[0]], 'inFrame has another answer in another window');
  });
  test('maySee takes in what any window shows, however bent, and says the same in all of them', async () => {
    const said: string[] = [];
    for (const [w, h] of [[1920, 540], [360, 840], [1600, 900], [960, 720]]) for (const bent of [true, false]) {
      const s = await Stage.open(dir, { gpu, width: w, height: h, whole: true });
      try {
        await s.call('begin', false, 1); if (bent) await s.page.eval((m: any) => (globalThis as any).gecam.session.run.cam.use(m), model); await s.call('advance', 0.4, 0);
        const { on, may, solid, behind } = (await s.page.eval(() => {
          const { cam } = (globalThis as any).gecam.session.run, eye = cam.position, on: number[] = [], may: number[] = [], V = (x: number, y: number, z: number) => eye.clone().set(x, y, z).applyQuaternion(cam.quaternion).add(eye), free = { seen: false };
          for (let y = -2.4; y <= 2.4; y += 0.04) for (let x = -2.4; x <= 2.4; x += 0.04) { const p = V(x * 9, y * 9, -9); on.push(cam.onScreen(p, free) ? 1 : 0); may.push(cam.maySee(p, free) ? 1 : 0); }
          const low = V(0, -0.5 * 9, -9); return { on, may, solid: [cam.maySee(low, free), cam.maySee(low)], behind: cam.maySee(V(0, 0, 3), free) }; // `low` lies under the snow
        })) as { on: number[]; may: number[]; solid: boolean[]; behind: boolean }, count = (l: number[]) => l.reduce((a, b) => a + b, 0);
        assert.equal(on.filter((x, i) => x && !may[i]).length, 0, `${w} x ${h}: this window shows more than anybody may see`); assert.ok(count(on) > 200 && count(may) < may.length * 0.7, `${count(on)} and ${count(may)} of ${may.length}`); assert.deepEqual([solid, behind], [[true, false], false]); said.push(`${bent} ${may.join('')}`);
      } finally { await s.close(); }
    }
    assert.equal(new Set(said).size, 2, 'maySee has another answer in another window');
  });
  test('the same seed gives the same run in every window', async () => {
    const runs: { at: string; places: string; journal: string }[] = [];
    for (const [w, h] of [[960, 720], ...WINDOWS]) {
      const s = await Stage.open(dir, { gpu, width: w, height: h, whole: w !== 960 });
      try { await s.call('begin', true, 1); const st = await s.call('advance', 20, soft ? 0 : 0.3); runs.push({ at: `${w} x ${h}`, journal: st.journal.map((x: unknown[]) => x.join(' ')).join('\n'), places: await s.page.eval(() => { const g = (globalThis as any).gecam.session.run, r = (p: any) => p.toArray().map((v: number) => +v.toFixed(4)); return JSON.stringify([r(g.player.position), r(g.cam.position), g.people.all.map((p: any) => r(p.position))]); }) }); } finally { await s.close(); }
    }
    assert.match(runs[0].journal, /found/); for (const r of runs.slice(1)) { assert.equal(r.journal, runs[0].journal, r.at); assert.equal(r.places, runs[0].places, r.at); }
  });

  describe('a window that changes', () => {
    let s: any; before(async () => { s = await Stage.open(dir, { gpu, page: true, width: 1280, height: 720 }); }); after(async () => { await s?.close(); });
    const eval_ = (fn: any, ...a: any[]): Promise<any> => s.page.eval(fn, ...a);
    const now = () => eval_(() => { const x = (globalThis as any).__gecamSession, e = x.engine, r = e.view.recorder, c = document.querySelector('#picture')!.getBoundingClientRect(); return { phase: x.phase, time: x.run.time, count: x.count, found: [...x.state.found].join(), box: [c.x, c.y, c.width, c.height], canvas: [e.canvas.width, e.canvas.height], lines: [r.picture.width, r.picture.height], exposure: Math.log2(e.view.settings.exposure), waits: e.next !== null }; });
    const errors = () => s.page.errors.map((e: any) => e.text), fits = async (samples: number, lines: number): Promise<boolean> => { const n = await now(); return !n.waits && n.lines[0] === samples && n.lines[1] === lines; };
    /** Twice in a row: where the new window has the shape of the old one, a slow page looks finished before it has noticed anything. */
    const shown = (samples: number, lines: number) => until(async () => (await fits(samples, lines)) && (await wait(soft ? 1500 : 60), await fits(samples, lines)));
    /** Pulls the window to that size and waits until the picture has its shape. */
    const size = async (w: number, h: number) => { await s.page.setViewport({ width: w, height: h }); await until(() => eval_((w: number) => innerWidth === w, w)); await wait(200); const { samples, lines } = shapeOf(w / h); await shown(samples, lines); };
    test('goes on with the same run, fills the page at once, and keeps its exposure', async () => {
      await eval_(() => (globalThis as any).__gecamSession.begin(false, 1)); await until(async () => (await now()).time > 2.5); const was = await now(); assert.equal(was.phase, 'play');
      // Where the picture lies two rounds of the page after the window has changed: long before the new one can be there.
      await eval_(() => addEventListener('resize', () => requestAnimationFrame(() => requestAnimationFrame(() => { const c = document.querySelector('#picture')!.getBoundingClientRect(); (globalThis as any).atOnce = [c.x, c.y, c.width, c.height]; }))));
      for (const [w, h] of [...WINDOWS, [1280, 720]]) {
        await eval_(() => { (globalThis as any).atOnce = null; }); await s.page.setViewport({ width: w, height: h }); await until(async () => !!(await eval_(() => (globalThis as any).atOnce))); const early = await now(); assert.deepEqual(await eval_(() => (globalThis as any).atOnce), [0, 0, w, h], 'until the new picture is there the old one is stretched');
        await size(w, h); const then = await now(), { samples, lines } = shapeOf(w / h); assert.deepEqual([then.lines, then.count, then.phase, then.waits], [[samples, lines], was.count, 'play', false], `${w} x ${h}`); await until(async () => (await now()).time > early.time); assert.ok((await now()).time > early.time, 'the run stands still'); near(then.exposure, was.exposure, 0.6, `stops at ${w} x ${h}`);
        const e = edges(await s.page.screenshot(undefined, { source: 'page' })); for (const k of ['left', 'right', 'top', 'foot']) assert.ok(e[k] > 0.3, `${w} x ${h}: ${k} ${e[k].toFixed(2)}`);
      }
      assert.deepEqual(errors(), []);
    });
    test('many times in a row is once, and nothing piles up on the card', async () => {
      await eval_(() => { const e = (globalThis as any).__gecamSession.engine, d = e.device, live = ((globalThis as any).__live = new Map()); for (const k of ['createTexture', 'createBuffer']) { const make = d[k].bind(d); d[k] = (o: any) => { const x = make(o), end = x.destroy.bind(x); live.set(x, o.label ?? ''); x.destroy = () => { live.delete(x); end(); }; return x; }; } const fit = e.view.resize.bind(e.view); (globalThis as any).__resized = 0; e.view.resize = (...a: any[]) => { (globalThis as any).__resized++; fit(...a); }; });
      for (let w = 900; w <= 1280; w += 20) await s.page.setViewport({ width: w, height: 720 }); await size(1280, 720); assert.ok((await eval_(() => (globalThis as any).__resized)) <= 3, 'every step of a pulled window made a picture of its own');
      const held = () => eval_(() => [...(globalThis as any).__live.values()].filter((l: string) => !/^recorder read/.test(l)).length), round = async () => { for (const [w, h] of [[2100, 900], [390, 844], [1280, 720]]) await size(w, h); await wait(600); return held(); }; await round(); const first = await round(); for (let i = 0; i < 3; i++) await round(); const last = await held(); assert.ok(last <= first + 2, `${first} textures and buffers after two rounds, ${last} after five`); assert.ok((await eval_(() => (globalThis as any).__live.size)) - last <= 80, 'the clips keep more than two sets of buffers'); assert.deepEqual(errors(), []); // how many a clip needs depends on how busy the card is
    });
    test('right after a cut, in the pause, and with the results up', async () => {
      await eval_(() => { const x = (globalThis as any).__gecamSession; x.run.cam.cut(() => undefined); }); await size(1600, 900); assert.deepEqual((await now()).lines, [960, 480]);
      await eval_(() => (globalThis as any).__gecamSession.pause(true)); await wait(400); await size(390, 844); const still = await now(); assert.deepEqual([still.phase, still.lines], ['pause', [424, 816]]); const lit = () => s.page.screenshot(undefined, { source: 'page' }).then((p: Buffer) => { const { data } = decodePng(p); let m = 0; for (let i = 0; i < data.length; i += 4) m += data[i + 1]; return m / (data.length / 4); }); assert.ok((await lit()) > 20, 'the paused picture is black');
      const t = still.time; await wait(300); assert.equal((await now()).time, t, 'the world goes on in the pause'); await eval_(() => (globalThis as any).__gecamSession.pause(false)); await until(async () => (await now()).time > t); assert.ok((await now()).time > t);
      await eval_(() => (globalThis as any).__gecamSession.run.end({ won: true, title: 'DONE' })); await until(async () => (await now()).phase === 'over'); await size(2100, 900); assert.deepEqual([(await now()).phase, (await now()).lines], ['over', [1264, 480]]); assert.ok((await lit()) > 10); assert.deepEqual(errors(), []);
    });
    test('a machine the title finds too slow goes on with lighter light, and its card has nothing to complain of', { skip: soft ? 'without a graphics card the light is light from the start' : false }, async () => {
      const r = await eval_(async () => { const x = (globalThis as any).__gecamSession; Object.assign(x, { watched: 5, pace: 1 / 30, cpuMs: 3 }); const slow = x.tooSlow; await x.begin(true, 1); await x.engine.device.queue.onSubmittedWorkDone(); return [slow, x.engine.low]; }); assert.deepEqual(r, [true, true]);
      await wait(400); assert.deepEqual(errors(), []); await eval_(() => { const x = (globalThis as any).__gecamSession; x.slow = false; x.light(); }); await wait(400); assert.equal(await eval_(() => (globalThis as any).__gecamSession.engine.low), false); assert.deepEqual(errors(), []);
    });
    test('4:3, as it was: at once, black around it, and back', async () => {
      await size(1600, 900); await eval_(() => (globalThis as any).__gecamSession.begin(false, 1)); await wait(1500); await eval_(() => (globalThis as any).__gecamSession.settings.set('picture', 'old')); await shown(720, 480); const old = await now(); assert.deepEqual([old.box, old.lines], [[200, 0, 1200, 900], [720, 480]]);
      const e = edges(await s.page.screenshot(undefined, { source: 'page' })); assert.ok(e.left < 0.05 && e.right < 0.05, JSON.stringify(e)); assert.equal(await eval_(() => (globalThis as any).__gecamSession.engine.view.recorder.open), false); assert.equal(await eval_(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /window-test|WINDOW TEST/i.test(k) && /"picture"/.test(localStorage.getItem(k)!))!)!).picture), 'old');
      await eval_(() => (globalThis as any).__gecamSession.settings.set('picture', 'whole')); await shown(960, 480); assert.deepEqual((await now()).box, [0, 0, 1600, 900]); assert.deepEqual(errors(), []);
    });
    test('a clip has the shape of the window it was made in, and turning a phone does not lose the last minute', async () => {
      const clip = (seconds: number) => s.page.evalWith({ timeout: 120000 }, async (n: number) => { const c = (globalThis as any).__gecamSession.clip; if (!c) return null; const k = await c.take(n), v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(k.blob); await new Promise((r, no) => { v.onloadedmetadata = r; v.onerror = () => no(new Error(`the clip cannot be played: ${v.error?.message}`)); }); return { size: [v.videoWidth, v.videoHeight], seconds: k.seconds }; }, seconds);
      if ((await now()).phase !== 'play') await eval_(() => (globalThis as any).__gecamSession.begin(false, 1)); const low = await eval_(() => (globalThis as any).__gecamSession.engine.low), of = (w: number, h: number) => clipSize(shapeOf(w / h), low); // a weak machine saves a smaller one
      // The longer one of two is handed out, so the one that runs now has to be longer than what the tests before have left.
      const counts = (seconds: number) => until(() => eval_((s: number) => { const c = (globalThis as any).__gecamSession.clip; return !c || c.r.seconds > Math.max(s, c.old?.seconds ?? 0); }, seconds), soft ? 180000 : 25000);
      await size(1280, 720); await counts(4); const wide = await clip(60); if (!wide) return assert.equal(await eval_(() => typeof VideoEncoder), 'undefined', 'there is no clip, though this browser could make one'); assert.deepEqual(wide.size, of(1280, 720));
      await size(390, 844); await wait(1200); const just = await clip(60); assert.deepEqual(just!.size, of(1280, 720), 'just after the turn the minute before is worth more'); assert.ok(just!.seconds >= wide.seconds - 1.1, `${just!.seconds} s of ${wide.seconds}`); // a clip begins with a whole picture, and there is one every second
      await counts(8); const tall = await clip(60); assert.deepEqual(tall!.size, of(390, 844)); if (!low) assert.deepEqual(tall!.size, [568, 1224]); assert.ok(tall!.seconds > 8, `${tall!.seconds} s`); assert.deepEqual(errors(), []);
    });
  });
});
