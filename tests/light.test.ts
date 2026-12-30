// Light measured in small rooms, in candela per square metre before the camera touches it. Each test was once a fault that a game would have shown.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
describe('light', { timeout: 1500000, skip: soft ? 'too slow without a graphics card; tests/browser.test.ts compares light with an exact calculation there' : false }, () => {
  let s: any;
  before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'games/light'), { gpu, width: 960, height: 720 }); });
  after(async () => { await s?.close(); });
  const js = (fn: any, ...a: unknown[]): Promise<any> => s.page.evalWith({ timeout: 300000 }, fn, ...a);
  /** Builds a scene and lets the light settle. */
  const show = async (scene: string, args: Record<string, unknown> = {}, seconds = 3): Promise<void> => { await js((a: any) => { (globalThis as any).gecam.session.args = a; }, { scene, ...args }); await s.call('begin', false, 1); await s.call('advance', seconds, seconds); };
  /** Mean rgb around points of the world, as light leaves them; `misty`: as it arrives, through the mist before them. */
  const lum = (points: number[][], r = 4, misty = false): Promise<number[][]> => js(async (pts: number[][], r: number, misty: boolean) => {
    const e = (globalThis as any).gecam.session.engine, v = e.view, L = v.lighting, t = misty ? v.behind[1] : L.color, d = e.gpu.device, W = t.width, H = t.height, row = Math.ceil((W * 8) / 256) * 256, b = d.createBuffer({ size: row * H, usage: 9 }), enc = d.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [W, H]); d.queue.submit([enc.finish()]); await b.mapAsync(1);
    const u = new Uint16Array(b.getMappedRange()), half = (h: number): number => { const x = (h >> 10) & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }, c = v.camera, V = c.position.constructor, white = L.fd[40], out: number[][] = [];
    for (const p of pts) { const q = new V(p[0], p[1], p[2]).project(c), x = Math.round((q.x * 0.5 + 0.5) * W), y = Math.round((0.5 - q.y * 0.5) * H), sum = [0, 0, 0]; let n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const k = (Y * row) / 2 + X * 4; for (let l = 0; l < 3; l++) sum[l] += half(u[k + l]); n++; } out.push(sum.map((q2) => (q2 / n) * white)); }
    b.destroy(); return out;
  }, points, r, misty);
  const g = async (...p: number[][]): Promise<number[]> => (await lum(p)).map((c) => c[1]), close = (a: number, b: number, share: number, what: string): void => assert.ok(Math.abs(a - b) <= share * Math.max(a, b), `${what}: ${a.toPrecision(3)} and ${b.toPrecision(3)} cd/m2`);

  test('a cloned lamp post shines like the first', async () => { await show('posts', {}, 2); const [a, ...rest] = await g([-5.4, 0, -4], [-1.4, 0, -4], [2.6, 0, -4], [6.6, 0, -4]); for (const b of rest) close(a, b, 0.12, 'first post and clone'); assert.ok(a > 10); });
  test('a lamp shines where it is aimed, whichever way one says it', async () => { const v: number[] = []; for (const n of ['spotlook', 'spotLookAt', 'spotfacing']) { await show('help', { n }, 2); v.push((await g([0, 1.5, -8.89]))[0]); } close(v[0], v[1], 0.1, 'look: and lookAt()'); close(v[0], v[2], 0.1, 'look: and facing:'); });
  test('a lamp that blinks two walls away changes nothing here', async () => { const seen: number[][] = []; for (const alarm of ['', 'yes']) { await show('rooms3', { alarm, small: 800, big: 800 }); const v: number[] = []; for (let i = 0; i < 40; i++) { await s.call('advance', 1 / 60, 1 / 60); v.push((await g([-1.5, 0, -1]))[0]); } seen.push(v); } const mean = (v: number[]) => v.reduce((a, b) => a + b) / v.length; close(mean(seen[0]), mean(seen[1]), 0.04, 'steady and beside a blinking lamp'); assert.ok(Math.min(...seen[1]) > mean(seen[0]) * 0.93); });
  test('nets and lamp shades let through what they say, lamplight like sunlight', async () => { for (const light of ['bulb', 'sun']) { await show('net', { light, net: 'no' }); const open = (await g([0, 0, 0.8]))[0]; for (const lets of [0.4, 0.8]) { await show('net', { light, lets }, 4); const share = (await g([0, 0, 0.8]))[0] / open; assert.ok(share > lets * 0.68 && share < lets * 1.2, `${light}: ${(share * 100).toFixed(0)} % arrive of ${lets * 100}`); } } });
  test('a lamp shines out of a glowing ball', async () => { await show('lantern', { how: 'both' }); const both = (await g([1.2, 0, 0]))[0]; await show('lantern', { how: 'lamp' }); assert.ok(both > (await g([1.2, 0, 0]))[0] * 0.9); });
  test('corner colours and black instances count for bounced light', async () => { await show('painted', { how: 'color' }, 4); const a = (await g([-0.2, 1, 0.26]))[0]; await show('painted', { how: 'vertex' }, 4); close(a, (await g([-0.2, 1, 0.26]))[0], 0.15, 'dark walls by colour and by corners'); await show('tiles', { how: 'color' }); const b = (await g([0, 1, -0.44]))[0]; await show('tiles', { how: 'instance' }); close(b, (await g([0, 1, -0.44]))[0], 0.08, 'black tiles by colour and by instance'); });
  test('no moon is dark, not white; and no lightning outlives its run', async () => { await show('field', { moon: '0', time: '1994-10-21 23:00' }); assert.ok((await g([0, 0, 0]))[0] < 0.01); await js(() => { (globalThis as any).gecam.session.engine.sky.flash = 1; }); await show('field', { weather: 'overcast', time: '1994-10-05 23:00' }); assert.ok((await g([0, 0, 0]))[0] < 0.01); });
  test('dusk under closed cloud is blue: neither violet nor red from a sun that shines in at the side', async () => { const at = async (time: string): Promise<[number, number]> => { await show('field', { weather: 'overcast', time: `1994-10-21 ${time}` }, 0.6); const [r, g1, b] = (await lum([[0, 0, 0]]))[0]; return [r / g1, b / g1]; }, [noonR, noonB] = await at('12:00'), [duskR, duskB] = await at('18:20'); assert.ok(duskR < noonR * 0.85, `red to green ${noonR.toFixed(2)} at noon, ${duskR.toFixed(2)} at dusk`); assert.ok(duskB > noonB * 1.3, `blue to green ${noonB.toFixed(2)} at noon, ${duskB.toFixed(2)} at dusk`); });
  test('on a grey day it is darkest right at the foot of things, or they float', async () => {
    await show('foot', {}, 3); const [foot, hand, step, ball, open] = (await lum([[-0.6, 0, 0.365], [-0.6, 0, 0.45], [-0.6, 0, 0.9], [0.6, 0, 0.31], [0, 0, 1.6]], 1)).map((c) => c[1]), of = (x: number): string => `${((100 * x) / open).toFixed(0)} %`, all = `at the box ${of(foot)}, a hand away ${of(hand)}, half a metre ${of(step)}, under the ball ${of(ball)}`;
    assert.ok(foot < hand * 0.93 && hand < step * 0.93 && step < open, all); assert.ok(foot < open * 0.7 && ball < open * 0.45, all);
  });
  test('daylight does not shine through the walls into the mist of a closed room', async () => {
    const wall = [-6, -3, 0, 3, 6].flatMap((x) => [0.8, 2.4, 4].map((y) => [x, y, 9.98])), seen = async (args: Record<string, unknown>, seconds: number): Promise<number[]> => { await show('mist', args, seconds); return (await lum(wall, 6, true)).map((c) => c[1]).filter((v) => !Number.isNaN(v)); };
    const open = Math.min(...(await seen({ how: 'open' }, 2))); assert.ok(open > 300, `mist in the sun: ${open}`);
    for (const [what, args, seconds] of [['standing', {}, 2], ['walking towards it', { pace: 1.5 }, 6]] as const) { const most = Math.max(...(await seen(args, seconds))); assert.ok(most < 1e-4 * open, `${what}: ${most.toPrecision(3)} cd/m2 at the wall, ${open.toFixed(0)} in the open`); }
  });
  test('a board that shares its shape with a curtain still throws a shadow', async () => { await show('shared', { surface: 'lets', first: 'curtain', sun: 'yes' }); const at = await js(() => { const k = (globalThis as any).gecam.session.engine.sky.keyDir, e = 1.2 / k.y; return [k.x * e, k.z * e]; }), [own, shared, open] = await g([-1.4 - at[0], 0, -at[1]], [1.4 - at[0], 0, -at[1]], [0, 0, 2.5]); close(own, shared, 0.15, 'shade of the two boards'); assert.ok(shared < open * 0.2); });
  test('a wall lowered by its corners takes its shadow along', async () => { await show('deform', {}, 1.4); const was = (await g([-3.1, 0, -0.3]))[0]; await s.call('advance', 2.5, 2.5); const [corners, scaled] = await g([-3.1, 0, -0.3], [3.1, 0, -0.3]); assert.ok(corners > was * 20, `${was} -> ${corners}`); close(corners, scaled, 0.15, 'lowered by corners and by scale'); });
  test('a rope rebuilt in every step stays small in memory', async () => { await show('rope', {}, 3); const size = () => js(() => { const r = (globalThis as any).gecam.session.engine.rays; return r.triAt; }), a = await size(); await s.call('advance', 12, 0.2); const b = await size(); assert.ok(b < a * 1.6 + 5000, `${a} triangles after 3 s, ${b} after 15 s`); });
  test('a mirror made of a plain material is sharp, and what is polished shines', async () => {
    await show('gloss', {}, 2); const [far, near, near2, far2, polished, matt] = await lum([[-0.7, 1.6, -1.47], [-0.07, 1.6, -1.47], [0.07, 1.6, -1.47], [0.7, 1.6, -1.47], [-2.2, 0.45, -2.6], [2.2, 0.45, -2.6]], 1);
    for (const c of [far, near]) assert.ok(c[0] > 3 * c[1], `red on the left: ${c}`); for (const c of [near2, far2]) assert.ok(c[1] > 3 * c[0], `green on the right: ${c}`); assert.ok(polished[1] > 2 * matt[1], `the polished slab ${polished[1]}, the matt one ${matt[1]}`);
  });
  test('the tube flickers with its light', async () => { await show('tube', {}, 1); const v: number[][] = []; for (let i = 0; i < 90; i++) { await s.call('advance', 1 / 60, 1 / 60); v.push(await js(() => { let l: any; (globalThis as any).gecam.session.engine.scene.traverse((o: any) => { if (o.isLamp && o.flicker > 0) l = o; }); return [l.shine, l.glow.mesh.material.emissiveIntensity / l.glow.rated]; })); } for (const [light, glow] of v) assert.ok(Math.abs(light - glow) < 1e-6); assert.ok(Math.min(...v.map((x) => x[0])) < 0.2 && Math.max(...v.map((x) => x[0])) > 0.9); });
  test('stickers on a wall, blood on the floor, sprites and lines are seen', async () => {
    const red = (png: Buffer): number => { const { data } = decodePng(png); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 1] * 1.7 && data[i] > data[i + 2] * 1.7 && data[i] > 60) n++; return n / (data.length / 4); };
    await show('sticker'); const five = red(await s.photo(undefined, 960, 720)); assert.ok(five > 0.05, `${(five * 100).toFixed(1)} % red`); await show('drawn'); const drawn = red(await s.photo(undefined, 960, 720)); assert.ok(drawn > 0.012, `${(drawn * 100).toFixed(1)} % red`);
  });
});
