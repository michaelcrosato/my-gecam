import { CanvasTexture, Color, MeshStandardNodeMaterial, RepeatWrapping, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ONE_FOR_TWO } from '../light/air.ts';
import type { View } from '../render/view.ts';

const { abs, cameraViewMatrix, color, cos, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, length, max, min, mix, normalView, normalize, positionView, screenCoordinate, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any;

/**
 * Glass nearest to the lens, with what a windscreen needs on top of a window pane: dirt and scratches glow round the sun and nowhere
 * else (light goes through them and is scattered forwards), drops bend what lies behind, frost glows with the light of the whole sky.
 * The tint texture's alpha (roughness) means dirt from 0 to 0.5 and frost from 0.5 to 1. Drop-in for GLASS in light/air.ts.
 */
export const WINDSCREEN = /* wgsl */ `
#include "head"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "cache"
#include "hitlight"
@group(2) @binding(2) var glassN: texture_2d<f32>;
@group(2) @binding(3) var glassC: texture_2d<f32>;
@group(2) @binding(4) var glassD: texture_depth_2d;
@group(2) @binding(5) var lit: texture_2d<f32>;
@group(2) @binding(6) var dist: texture_2d<f32>;
@group(2) @binding(7) var outC: texture_storage_2d<rgba16float, write>;
fn paneZ(px: vec2i) -> f32 { let k = bitcast<vec4f>(frame.opt); let d = textureLoad(glassD, clamp(px, vec2i(0), vec2i(frame.size) - 1), 0); return select(k.x / (k.y + d * k.z), 1e9, d <= 0.0); }
fn paneN(px: vec2i) -> vec3f { let e = textureLoad(glassN, clamp(px, vec2i(0), vec2i(frame.size) - 1), 0).xy * 2.0 - 1.0; var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let q = max(-n.z, 0.0); n.x += select(q, -q, n.x >= 0.0); n.y += select(q, -q, n.y >= 0.0); return normalize(n); }
fn paneAt(px: vec2i) -> vec3f { let r = pixelRay(px); return r * (paneZ(px) / -dot(r, frame.z.xyz)); }
/// Light at a point without dice: the sun with one ray, and the openings it stands near. Quiet from picture to picture.
fn lightNow(u: Surface, seed: u32) -> vec3f {
  var e = vec3f(0.0);
  for (var i = 0u; i < min(u32(frame.skyZ.z), 32u); i++) { let c = lights[i].a.xyz - u.pos; if (dot(c, c) > 9.0) { continue; }
    for (var k = 0u; k < 4u; k++) { let l = sampleLight(i, vec2f(0.25 + 0.5 * f32(k & 1u), 0.25 + 0.5 * f32(k >> 1u)), u.pos); e += l.li * (0.25 * max(0.0, dot(u.n, l.dir))); } }
  if (frame.sunE.w > 0.0) { let nl = dot(u.n, frame.sunDir.xyz); if (nl > 0.0 && dot(u.ng, frame.sunDir.xyz) > 0.0 && !traceAny(leaveTo(u, frame.sunDir.xyz), frame.sunDir.xyz, 0.0, 1e9, seed)) { e += frame.sunE.xyz * nl; } }
  return e / (PI * frame.white);
}
const TAPS = array<vec2i, 12>(vec2i(2, 1), vec2i(-1, 2), vec2i(-2, -1), vec2i(1, -2), vec2i(4, -2), vec2i(2, 4), vec2i(-4, 2), vec2i(-2, -4), vec2i(6, 3), vec2i(-3, 6), vec2i(-6, -3), vec2i(3, -6));
fn spread(c: f32, g: f32) -> f32 { return 0.0795775 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5); }
/// What the pane mirrors: what the ray of a dot has found, which its neighbour can use. z: how far away the pane is, 0 where there is none.
struct Seen { mirrored: vec3f, z: f32, n: vec3f }
fn look(id: vec2u, lent: Seen) -> Seen {
  let px = vec2i(id.xy); var c = textureLoad(lit, px, 0).rgb; let z = paneZ(px); var seen = Seen(vec3f(0.0), 0.0, vec3f(0.0));
  if (z < 1e8 && z < textureLoad(dist, px, 0).w) {
    let t = textureLoad(glassC, px, 0); let d = pixelRay(px); var n = paneN(px);
    // Ten bits a normal are steps of a fifth of a degree, and a mirror shows them as saw teeth. The dry pane dithers them; here they are smoothed out.
    if (t.b >= t.g * 0.915) { var sum = n; for (var i = 0; i < 12; i++) { let o = px + TAPS[i]; if (abs(paneZ(o) - z) < z * 0.04) { let m = paneN(o); if (dot(m, n) > 0.9992) { sum += m; } } } n = normalize(sum); }
    if (dot(n, d) > 0.0) { n = -n; } let P = d * (z / -dot(d, frame.z.xyz)); let p = frame.pos.xyz + P; var s = seedOf(id.xy, frame.frame, 9u);
    // A drop is a little lens: how far its surface leans away from the pane decides where one looks through it.
    let sx = select(1, -1, abs(paneZ(px + vec2i(1, 0)) - z) > abs(paneZ(px - vec2i(1, 0)) - z)); let sy = select(1, -1, abs(paneZ(px + vec2i(0, 1)) - z) > abs(paneZ(px - vec2i(0, 1)) - z));
    var flat = cross(paneAt(px + vec2i(sx, 0)) - P, paneAt(px + vec2i(0, sy)) - P); let fl = length(flat); let sure = fl > 0.0 && abs(paneZ(px + vec2i(sx, 0)) - z) < z * 0.05 && abs(paneZ(px + vec2i(0, sy)) - z) < z * 0.05; flat = flat / max(fl, 1e-20); if (dot(flat, d) > 0.0) { flat = -flat; }
    let lean = n - flat; let bend = vec2f(dot(lean, normalize(frame.x.xyz)), -dot(lean, normalize(frame.y.xyz)));
    if (sure && t.b < t.g * 0.915 && dot(bend, bend) > 0.004) { // panes with drops on them say so in their blue
      let to = clamp(px + vec2i(bend * f32(frame.size.y) * 0.34), vec2i(0), vec2i(frame.size) - 1); if (textureLoad(dist, to, 0).w > z) { c = textureLoad(lit, to, 0).rgb; } c *= 1.0 - 0.86 * smoothstep(0.25, 0.85, length(bend)) + 0.2 * smoothstep(0.05, 0.4, -bend.y) * (1.0 - smoothstep(0.4, 0.7, length(bend))); }
    let F = min(1.0, (0.04 + 0.96 * pow(1.0 - max(dot(n, -d), 0.0), 5.0)) * 1.25); let r = reflect(d, n); var L = lent.mirrored;
    if (lent.z <= 0.0 || abs(lent.z - z) > 0.05 * z || dot(lent.n, n) < 0.999) { L = sky(r) / frame.white; let h = traceClosest(p + n * 0.003, r, 0.0, 1e9, s);
    if (h.tri != NO_HIT) { let u = surfaceAt(h, p, r); let m = cacheLookup(u.pos, u.n);
      // Light is remembered by where in the world it falls. In an aircraft at speed the panel is somewhere else every picture, and what is remembered comes in blocks.
      let known = smoothstep(4.0, 24.0, f32(m.n)) * (1.0 - smoothstep(0.02, 0.15, distance(frame.pos.xyz, frame.ppos.xyz)));
      var now = vec3f(0.0); if (known < 1.0) { now = lightNow(u, s) * 1.2; }
      L = min(u.emit / frame.white + u.albedo * mix(now, m.direct + m.indirect, known) * select(1.0, 0.13, h.t < 2.5), vec3f(4.0)); } // cockpits are matt for a reason; lit dials show at night all the same
    if (h.tri == NO_HIT && r.y < 0.0) { L *= 0.12; } } // down through a gap in the floor of the cockpit: dark in there, not the bright haze below the horizon
    seen = Seen(L, z, n);
    L *= t.rgb * t.rgb; // glass that is tinted is coated as well: a head-up display must not mirror the sun behind the pilot
    var f: Surface; f.pos = p; f.n = -n; f.ng = -n; f.dist = z; let dirt = min(t.a, 0.5); let frost = clamp(t.a * 2.0 - 1.0, 0.0, 1.0);
    // One looks through a clean enough pane without noticing it. Only within some 30 degrees of the sun does it show what it has been through.
    var veil = vec3f(0.0); let toward = dot(d, frame.sunDir.xyz);
    if (frame.sunE.w > 0.0 && toward > 0.8 && dirt > 0.001) { let open = select(0.0, 1.0, !traceAny(p - n * 0.004, normalize(frame.sunDir.xyz + (vec3f(rnd(&s), rnd(&s), rnd(&s)) - 0.5) * 0.03), 0.0, 1e9, s)); veil = frame.sunE.xyz / frame.white * open * dirt * smoothstep(0.8, 0.95, toward) * (spread(toward, 0.93) * 0.5 + spread(toward, 0.8) * 0.06); }
    // Frost lets light in from everywhere and nothing through.
    var front = vec3f(0.0); if (frost > 0.01) { front = min(directAt(f, &s), vec3f(2.0)); }
    let glow = (sky(normalize(d * 0.4 - n * 0.6 + vec3f(0.0, 0.35, 0.0))) + sky(vec3f(0.0, 1.0, 0.0))) * 0.5 / frame.white; let behind = c;
    c = c * t.rgb * (1.0 - F) * (1.0 - dirt * 0.12) + min(L, vec3f(200.0)) * F * (1.0 - frost) + min(veil, vec3f(60.0));
    let pale = mix(glow, vec3f(luma(glow)), 0.7); let ice = max(pale * 0.95, mix(behind, vec3f(luma(behind)), 0.6) * 0.5) * (0.5 + 0.72 * frost) + front * 0.22 + frame.sunE.xyz / frame.white * 0.022 * max(dot(-n, frame.sunDir.xyz), 0.0);
    c = mix(c, ice, min(1.0, frost * 1.35) * 0.94);
  }
  textureStore(outC, px, vec4f(c, 1.0)); return seen;
}
${ONE_FOR_TWO}`;
/** Puts the windscreen pass into a view, unless the engine's own already knows drops and frost. */
export function fitPass(view: View): void { const v = view as any; if (v.windscreen || !v.lighting?.build) return; v.windscreen = true; v.glassPass = v.gpu.pass('glass', v.lighting.build(WINDSCREEN)); }

const panes = new Map<string, CanvasTexture>();
/** Picture of a used pane: green = grime, blue = when ice reaches a spot (0 first .. 1 last), red = its crystals. */
function worn(seed: number, wear: number, clear: readonly [x: number, y: number, r: number][]): CanvasTexture {
  // Three sorts of grime are enough for a whole airfield.
  const key = `${(seed = 1 + (seed % 3))}|${(wear = Math.round(wear * 4) / 4)}|${clear}`, had = panes.get(key); if (had) return had;
  let s = (seed * 48271) % 2147483647 || 1; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647), n = 512, c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = `rgb(0,${Math.round(2 + 4 * wear)},0)`; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = r() * n, y = r() * n, R = 40 + r() * 190, q = g.createRadialGradient(x, y, 0, x, y, R), a = r() * 0.022 * wear; q.addColorStop(0, `rgba(0,255,0,${a})`); q.addColorStop(1, 'rgba(0,255,0,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(0,255,0,${(0.02 + r() * 0.07) * wear})`; g.beginPath(); g.arc(r() * n, r() * n, 0.7 + r() * r() * 2.6, 0, 6.3); g.fill(); }
  // Ice: from the edges and in stars, last where the warm air blows.
  const ice = new OffscreenCanvas(256, 256), h = ice.getContext('2d')!; h.fillStyle = '#b8b8b8'; h.fillRect(0, 0, 256, 256); const blot = (x: number, y: number, R: number, v: number, a: number) => { const q = h.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(${v},${v},${v},${a})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); h.fillStyle = q; h.fillRect(x - R, y - R, 2 * R, 2 * R); };
  for (const [x, y] of [[0, 0], [256, 0], [0, 80], [256, 80], [0, 159], [64, 164], [128, 168], [192, 164], [256, 159], [0, 256], [128, 256], [256, 256]]) blot(x, y, 88, 6, 0.9); for (let i = 0; i < 70; i++) blot(r() * 256, r() * 256, 14 + r() * 40, r() < 0.5 ? 90 : 225, 0.4); for (const [x, y, R] of clear) blot(x * 256, y * 256, R * 256 * 1.25, 255, 1);
  const crystals = new OffscreenCanvas(n, n), k = crystals.getContext('2d')!; k.fillStyle = '#6a6a6a'; k.fillRect(0, 0, n, n); for (let i = 0; i < 900; i++) { const x = r() * n, y = r() * n, a = r() * 6.28, l = 12 + r() * 60; k.strokeStyle = `rgba(${r() < 0.6 ? '255,255,255' : '0,0,0'},${0.08 + r() * 0.2})`; k.lineWidth = 0.8 + r() * 1.6; for (let j = 0; j < 3; j++) { const b = a + (j - 1) * 0.5; k.beginPath(); k.moveTo(x, y); k.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); k.stroke(); } }
  g.globalCompositeOperation = 'source-over'; const A = g.getImageData(0, 0, n, n), big = new OffscreenCanvas(n, n), m = big.getContext('2d')!; m.drawImage(ice, 0, 0, n, n); const B = m.getImageData(0, 0, n, n).data, C = k.getImageData(0, 0, n, n).data; for (let i = 0; i < A.data.length; i += 4) { A.data[i] = C[i]; A.data[i + 2] = Math.max(0, Math.min(255, B[i] + (C[i] - 106) * 0.45)); A.data[i + 3] = 255; } g.putImageData(A, 0, 0);
  const t = new CanvasTexture(c as any); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.flipY = false; panes.set(key, t); return t;
}

const rand = Fn(([p]: any) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453)));

/**
 * Fine scratches run every which way, but a groove sends the sun into the eye only when it lies square to the line from the sun:
 * so of a thousand scratches one sees the short arcs round the sun, and others when the aircraft turns.
 */
const arcs = Fn(([sun]: any) => {
  const p = uv(), px = dFdx(p), py = dFdy(p), f = dot(normalize(positionView), cameraViewMatrix.mul(vec4(sun, 0)).xyz), fx = dFdx(f), fy = dFdy(f), det = px.x.mul(py.y).sub(px.y.mul(py.x)), up = vec2(fx.mul(py.y).sub(fy.mul(px.y)), fy.mul(px.x).sub(fx.mul(py.x))).mul(det.sign()), way = up.div(max(length(up), 1e-20)), foot = max(length(px), length(py)).mul(1.3), sum = float(0).toVar();
  for (const [n, k] of [[5, 1], [8, 2], [13, 3], [19, 4], [27, 5], [36, 6]] as const) {
    const q = p.mul(n).add(k * 1.37), id = floor(q), a = rand(id.add(k * 13.1)), b = rand(id.add(k * 29.7 + 3)), t = a.x.mul(Math.PI), axis = vec2(cos(t), sin(t)), d = fract(q).sub(0.5).sub(vec2(a.y, b.x).sub(0.5).mul(0.35)), along = dot(d, axis), bow = along.mul(along).mul(b.y.sub(0.5)).mul(0.7), across = abs(dot(d, vec2(axis.y.negate(), axis.x)).add(bow)).div(n), wide = max(foot, 0.0003), slope = dot(way, axis).div(0.09);
    sum.addAssign(smoothstep(0, 1, across.div(wide)).oneMinus().mul(float(0.0004).div(wide).min(0.8)).mul(smoothstep(0.2, 0.32, abs(along)).oneMinus()).mul(exp(slope.mul(slope).negate())).mul(b.y.mul(0.8).add(0.2)));
  }
  return sum.min(1);
});

/** An aircraft pane that scratches, rain and ice belong to. */
export class Pane {
  readonly material: MeshStandardNodeMaterial;
  private frost = uniform(0);
  private rain = uniform(0);
  private speed = uniform(0);
  private time = uniform(0);
  private sun = uniform(new Vector3(0, 1, 0));
  private clock = 0;
  /** `clear`: where the warm air keeps the ice away longest, in shares of the pane from its lower left. */
  constructor(seed: number, wear: number, tint: string, clear: readonly [number, number, number][] = []) {
    const m = (this.material = new MeshStandardNodeMaterial({ color: new Color(tint), roughness: 0.3 })); m.userData.glass = true; const wet = this.rain.greaterThan(0.01); m.colorNode = color(new Color(tint)).mul(wet.select(vec3(1, 1, 0.92), vec3(1, 1, 1))); const map = texture(worn(seed, wear, clear), uv()), { frost, rain, speed, time } = this;
    const reach = smoothstep(map.b, map.b.add(0.2), frost.mul(1.12)).mul(map.r.mul(1.1).add(0.32)).min(1), scratch = map.g.mul(0.9).add(rain.mul(0.006)).add(arcs(this.sun).mul(0.2 * wear));
    m.roughnessNode = mix(scratch.min(0.5), reach.mul(0.5).add(0.5), step(0.02, reach));
    // Drops: they land, are pushed up and outwards by the air, get smaller, and are gone. The faster, the longer and quicker.
    m.normalNode = Fn(() => {
      const p = uv(), flow = normalize(vec2(p.x.sub(0.5).mul(0.9), 1)), bend = vec2(0, 0).toVar();
      for (const [n, life, big, k] of [[46, 1.5, 0.3, 1], [25, 0.75, 0.36, 2], [13, 0.42, 0.34, 3]] as const) {
        const q = p.mul(vec2(n * 1.6, n)).add(vec2(k * 3.7, k * 1.9)), id = floor(q), a = rand(id.add(k * 17)), b = rand(id.add(k * 31 + 7)), beat = time.mul(life).mul(b.x.mul(0.7).add(0.65)).mul(speed.mul(1.1).add(0.25)).add(a.x), age = fract(beat), again = rand(id.add(floor(beat).mul(3.1))), on = step(again.x, rain.mul(1.15));
        const R = mix(0.13, big, again.y.mul(again.y)).mul(age.mul(-0.75).add(1)), mid = again.sub(0.5).mul(0.42).add(flow.mul(age.sub(0.35)).mul(speed).mul(0.62)), d = fract(q).sub(0.5).sub(mid), along = dot(d, flow), side = d.sub(flow.mul(along)), e = side.add(flow.mul(along.mul(mix(float(1), float(0.42), speed)))), l = length(e).div(R);
        bend.addAssign(e.div(R).mul(smoothstep(0.82, 1, l).oneMinus()).mul(on).mul(smoothstep(0, 0.35, l).mul(0.6).add(0.4)));
      }
      // The light pass takes a surface that leans away from the pane for a drop, so a dry one may do so only a little, however coarse its mesh.
      const plain = normalize(cross(dFdx(positionView), dFdy(positionView))), face = plain.mul(dot(plain, positionView).negate().sign()), own = normalView.mul(dot(normalView, face).sign()), lean = own.sub(face), dry = face.add(lean.mul(min(float(1), float(0.045).div(max(length(lean), 1e-5)))));
      return wet.select(normalize(dry.add(vec3(bend.x, bend.y, 0).mul(1.1).mul(float(1).sub(reach)))), normalize(own.add(vec3(rand(screenCoordinate), rand(screenCoordinate.yx.add(71)).x).sub(0.5).mul(0.0022))));
    })();
  }
  /** `frost`, `rain` 0..1, `air` speed in m/s. */
  update(frost: number, rain: number, air: number, dt: number, sun?: Vector3): void { this.clock += dt; if (sun) this.sun.value.copy(sun); this.time.value = this.clock % 3600; this.frost.value = frost; this.rain.value = rain; this.speed.value = Math.min(1, air / 55); }
}
