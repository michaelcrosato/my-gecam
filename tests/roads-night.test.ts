// What one sees of a night on the expressway: lamps far ahead, windows far away, the sea below. Partly in headless Chrome.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { LIGHT_SHADERS } from '../engine/src/light/shaders.ts';
import { SURFACE_WGSL } from '../engine/src/light/trace.ts';
import { awakeAt, WAVES } from '../engine/src/place/roads/look.ts';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;

test('a city goes to bed: fewer windows are lit from hour to hour, and in the evening all are again', () => {
  const at = (h: string) => awakeAt(`1993-08-07 ${h}:00`), night = ['20:00', '23:30', '00:43', '02:25', '04:00'].map(at); assert.equal(at('20:00'), 1);
  for (let i = 1; i < night.length; i++) assert.ok(night[i]! < night[i - 1]!, night.join()); assert.ok(Math.abs(at('04:00') - 0.3) < 0.01); for (let m = 0; m < 1440; m++) { const t = (k: number) => `${String(Math.floor((k % 1440) / 60)).padStart(2, '0')}:${String(k % 60).padStart(2, '0')}`, a = at(t(m)), b = at(t(m + 1)); assert.ok(a >= 0.3 - 1e-9 && a <= 1 && Math.abs(a - b) < 0.006, `${t(m)}: ${a}, a minute later ${b}`); }
});

test('no two layers of waves lie along or across each other, and none goes into another a whole number of times', () => {
  WAVES.forEach(([long, turn], i) => WAVES.slice(i + 1).forEach(([other, way]) => {
    const quarter = Math.PI / 2, off = (((turn - way) % quarter) + quarter) % quarter, apart = (Math.min(off, quarter - off) * 180) / Math.PI, times = Math.max(long, other) / Math.min(long, other);
    assert.ok(apart > 8, `${long} m and ${other} m lie ${apart.toFixed(1)} degrees off a grid`); assert.ok(Math.abs(times - Math.round(times)) > 0.2, `${long} m goes into ${other} m ${times.toFixed(2)} times`);
  }));
});

describe('through the lens', { timeout: 900000, skip: soft ? 'needs a graphics card' : false }, () => {
  let s: any; after(async () => { await s?.close(); });
  test('the tail lamps of a car are red dots at 150 m, and not gone', async () => {
    s = await Stage.open(path.join(import.meta.dirname, 'games/meadow'), { gpu, width: 640, height: 480 });
    /** The reddest dot of six pictures around the place where the car is: they flicker, as in every such recording. */
    const red = async (lights: string): Promise<number> => {
      await s.page.evalWith({}, (lights: string) => { (globalThis as any).__scene = (g: any) => { g.sky.time = '23:30'; g.sky.moonlight = 1; const car = g.vehicles.add('sedan_us', { at: [0, -150], facing: 0 }); car.lights = lights; g.cam.tripod([0, 1.3, 0], [0, 0.8, -150]); return { car }; }; }, lights);
      await s.call('begin', false, 1); await s.call('advance', 1.5, 1.5); let top = 0; for (let n = 0; n < 6; n++) { await s.call('advance', 0.1, 0.1); const { data } = decodePng(await s.photo(undefined, 640, 480)); for (let y = 200; y < 280; y++) for (let x = 280; x < 360; x++) { const k = (y * 640 + x) * 4; top = Math.max(top, data[k]! - Math.max(data[k + 1]!, data[k + 2]!)); } } return top;
    };
    const on = await red('low'), off = await red('off'); assert.ok(on > off + 12, `red above green and blue by ${on} with the lamps on, ${off} without`);
  });
  test('windows a mile off count together: as bright as single ones, and far more even', async () => {
    const all = Object.values(LIGHT_SHADERS).join('\n'), noise = /fn pcg3\([\s\S]*?\n\}/.exec(all)![0], pane = /fn pane\([\s\S]*?\n\}/.exec(SURFACE_WGSL(''))![0];
    const at = (t: number): Promise<{ mean: number; spread: number }> => s.page.evalWith({}, async (code: string) => {
      const d = (globalThis as any).gecam.session.engine.gpu.device, N = 16384, B = d.createBuffer({ size: N * 4, usage: 128 | 4 }), R = d.createBuffer({ size: N * 4, usage: 1 | 8 }), p = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: d.createShaderModule({ code }) } }), g = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: B } }] }), c = d.createCommandEncoder(), q = c.beginComputePass();
      q.setPipeline(p); q.setBindGroup(0, g); q.dispatchWorkgroups(N / 64); q.end(); c.copyBufferToBuffer(B, 0, R, 0, N * 4); d.queue.submit([c.finish()]); await R.mapAsync(1); const v = new Float32Array(R.getMappedRange().slice(0)), mean = v.reduce((a, b) => a + b, 0) / N; return { mean, spread: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / N) / mean };
    }, `${noise}\n${pane}\n@group(0) @binding(0) var<storage, read_write> o: array<f32>;\n@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) { let r = vec3f(pcg3(vec3u(id.x, 7u, 11u)) >> vec3u(8u)) * 5.96e-8; o[id.x] = pane(r.xy * 900.0, 3.0, vec2f(3.5), ${t.toFixed(1)}).g; }`);
    const close = await at(100), far = await at(1700); assert.ok(close.mean > 0.5, `${close.mean}`); assert.ok(Math.abs(far.mean / close.mean - 1) < 0.2, `${far.mean.toFixed(2)} far away, ${close.mean.toFixed(2)} close by`); assert.ok(close.spread > 2 && far.spread < 0.8, `they differ by ${far.spread.toFixed(2)} of it far away, by ${close.spread.toFixed(2)} close by`);
  });
});
