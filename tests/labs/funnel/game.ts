import { game, THREE } from 'gecam';

// A tornado over a field: the example of a pass of a game's own (`OwnPass` in engine/src/render/view.ts). A cloud has no triangles, so a compute shader walks through it from every dot of the picture, as far as to what
// one sees there. "common" and "frame" bring the camera, the sky and the dice; light is divided by frame.white. Its own numbers and pictures are in group 2.
const FUNNEL = /* wgsl */ `
#include "common"
#include "frame"
@group(2) @binding(0) var<uniform> own: vec4f; // where it stands, x and z, and in w the time
@group(2) @binding(1) var lit: texture_2d<f32>;
@group(2) @binding(2) var dist: texture_2d<f32>;
@group(2) @binding(3) var outC: texture_storage_2d<rgba16float, write>;
fn dice(p: vec3f) -> f32 { return f32(pcg3(vec3u(vec3i(floor(p)) + 4096)).x >> 8u) * 5.96e-8; }
fn noise(p: vec3f) -> f32 { let f = fract(p); let u = f * f * (3.0 - 2.0 * f); var s = 0.0; for (var i = 0u; i < 8u; i++) { let o = vec3f(f32(i & 1u), f32((i >> 1u) & 1u), f32(i >> 2u)); let w = mix(1.0 - u, u, o); s += dice(p + o) * w.x * w.y * w.z; } return s; }
/// How thick it is at a place, share of light lost per metre: a horn that leans and turns.
fn thick(p: vec3f) -> f32 {
  let y = max(p.y, 0.0); let q = p.xz - own.xz - vec2f(sin(y * 0.02 + own.w * 0.3), cos(y * 0.017)) * y * 0.12; let a = atan2(q.y, q.x) + own.w * 3.0 - y * 0.05;
  let grain = noise(vec3f(cos(a) * 3.0, y * 0.06, sin(a) * 3.0)) + 0.5 * noise(vec3f(cos(a) * 9.0, y * 0.2, sin(a) * 9.0)); return smoothstep(1.15, 0.6, length(q) / (5.0 + y * y * 0.004)) * (0.35 + grain) * smoothstep(170.0, 90.0, y) * 0.5;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; } let px = vec2i(id.xy); let d = pixelRay(px); let o = frame.pos.xyz; let far = textureLoad(dist, px, 0).w / -dot(d, frame.z.xyz); // how far one sees in this dot: w is measured straight ahead
  let near = max(length(own.xz - o.xz) - 90.0, 1.0); let step = 180.0 / 48.0; var s = seedOf(id.xy, frame.frame, 3u); var left = 1.0; var light = vec3f(0.0); let day = (sky(vec3f(0.0, 1.0, 0.0)) + sky(vec3f(0.7, 0.3, 0.0))) * 0.16 / frame.white;
  for (var i = 0; i < 48 && left > 0.02; i++) { let t = near + (f32(i) + rnd(&s)) * step; if (t > far) { break; } let p = o + d * t; let a = 1.0 - exp(-thick(p) * step); light += left * a * day * vec3f(0.34, 0.31, 0.27) * (0.6 + 0.8 * noise(p * 0.08 + own.w)); left *= 1.0 - a; }
  textureStore(outC, px, vec4f(textureLoad(lit, px, 0).rgb * left + light, 1.0));
}`;

export default game({
  title: 'WALL CLOUD', camera: 'hi8', date: '1991-04-26 18:20', weather: 'overcast', controls: 'none',
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 16, 16).rotateX(-Math.PI / 2), g.props.material('lawn_mown')), { surface: 'grass' });
    for (let k = 0; k < 12; k++) g.props.add('power_pole_simple', { at: [-14, 10 - k * 22] });
    const e = g.engine, own = e.gpu.buffer('funnel', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST), numbers = new Float32Array(4), funnel = e.gpu.pass('funnel', e.view.lighting.build(FUNNEL));
    g.scene.userData.passes = [{
      run(enc: GPUCommandEncoder, p: any) {
        numbers.set([-40 + g.time * 6, 0, -260, g.time]); e.device.queue.writeBuffer(own, 0, numbers);
        funnel.run(enc, { ...p.shared, own, lit: p.lit, dist: p.motion, outC: p.out }, p.size); return true;
      },
    }];
    g.cam.tripod([0, 8], [-20, 40, -260]); g.sound.ambience('desert_wind'); return {};
  },
  update() {},
});
