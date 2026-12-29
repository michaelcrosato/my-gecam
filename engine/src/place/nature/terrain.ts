import { BufferAttribute, BufferGeometry, Color, DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, type Material, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, type PerspectiveCamera, RGBAFormat, RGFormat, SRGBColorSpace, type Texture, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game, Surface } from '../../contract.ts';
import { wrapTexture } from '../../render/interop.ts';
import { type Country, type Grade, type Land, LAND_WGSL, SHADE, shaded, shades } from './land.ts';
import { weather } from './materials.ts';
import type { Palette } from './palette.ts';
import { raysOnly } from './planting.ts';
import { forAll } from '../../render/still-draws.ts';

const { Fn, abs, attribute, clamp, dot, exp, exp2, float, floor, fract, int, log2, max, min, mix, normalize, positionGeometry, positionPrevious, positionWorld, select, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4, wgsl, wgslFn, cameraPosition, sqrt, asin, atan, length } = TSL as any;

const CELLS = 32, REACH = 3.2, FINEST = 32; // cells along a patch; how many of its own sizes away a patch may be; metres of the smallest
/** The far side of the air: what light is lost and what is added on the way, for things kilometres away. */
export interface Distance { /** rgb share of light that arrives */ through: any; /** cd/m2 added by the air */ glow: any }

/** The tiles that light meets, per country: every world that lies there has the same ones. */
const casts = new WeakMap<Country, BufferGeometry[]>();
/** One of them: `w` samples from `i0, j0` on, every `st`th, and as much lower as `drop` says. */
function tile(h: Float32Array, n: number, size: number, i0: number, j0: number, w: number, st: number, pic: number, drop: (i: number, j: number) => number): BufferGeometry {
  const m = Math.ceil(w / st), pos: number[] = [], uv: number[] = [], idx: number[] = [], cs = size / n, at = (i: number, j: number) => { const a = Math.min(n - 1, i), b = Math.min(n - 1, j); let lo = Infinity; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) lo = Math.min(lo, h[Math.max(0, Math.min(n - 1, b + v * (st >> 1))) * n + Math.max(0, Math.min(n - 1, a + u * (st >> 1)))]); return lo - drop(a, b); };
  for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const x = Math.min(w, i * st), y = Math.min(w, j * st), a = i0 + x, b = j0 + y; pos.push((a + 0.5) * cs - size / 2, at(a, b), (b + 0.5) * cs - size / 2); uv.push((0.5 + (x / w) * (pic - 1)) / pic, (0.5 + (y / w) * (pic - 1)) / pic); } // half a texel inside: at the very edge a picture that repeats shows its other side. And the last row lies on the first of the next tile, or rays slip through
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = j * (m + 1) + i, d = a + m + 1; idx.push(a, d, d + 1, a, d + 1, a + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Land to the horizon: one grid, laid out again and again, finer near the camera, bending into the next size before it changes. */
export class Terrain {
  readonly root = new Group();
  readonly mesh: Mesh;
  readonly land: Land;
  readonly tex: ReturnType<Land['textures']>;
  readonly code: string;
  readonly lib: any;
  /** height, roughness, shore, strip at a point: landAt(p, foot) */
  readonly at: (p: any, foot: any) => any;
  readonly air = { loss: forAll(new Vector3()) };
  /** Snow lies above this height; how sharp the line is. */
  readonly snowline = forAll(1e5);
  readonly clock = forAll(0);
  /** What the season does to the colour of woods seen from above. */
  readonly leaves = forAll(new Vector3(1, 1, 1));
  private g: Game;
  private list = new Float32Array(1500 * 4);
  private nodes: InstancedBufferAttribute;
  private geo: InstancedBufferGeometry;
  /** Between which heights a patch lies, by its size and then by its place. */
  private bounds: Map<number, [number, number]>[] = [];
  private root0: number;
  readonly shadows: Mesh[] = [];
  private white = false;

  constructor(g: Game, land: Land, paint: Palette) {
    this.g = g; this.land = land; this.tex = land.textures(); this.root.name = 'land';
    const c = land.c;
    this.code = LAND_WGSL(c.size, c.n, c.ring, c.farN);
    this.lib = wgsl(this.code);
    const f = wgslFn('fn landHere(p: vec2f, foot: f32, nearT: texture_2d<f32>, farT: texture_2d<f32>, gradeT: texture_2d<f32>) -> vec4f { return landAt(p, foot, nearT, farT, gradeT); }', [this.lib]), nearT = texture(this.tex.near), farT = texture(this.tex.far), gradeT = texture(this.tex.grades);
    this.at = (p, foot) => f({ p, foot, nearT, farT, gradeT });
    this.root0 = land.reach;
    // One patch, unit size.
    const P: number[] = [], I: number[] = [], n = CELLS;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i / n, 0, j / n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; I.push(a, d, e, a, e, b); }
    const geo = (this.geo = new InstancedBufferGeometry());
    geo.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); geo.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: P.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); geo.setIndex(I);
    this.nodes = new InstancedBufferAttribute(this.list, 4); this.nodes.setUsage(35048); // changes all the time
    geo.setAttribute('node', this.nodes); geo.instanceCount = 0;
    const m = (this.mesh = new Mesh(geo, this.material(paint)));
    m.name = 'land'; m.frustumCulled = false; m.userData.rays = false; m.userData.solid = false; m.userData.soil = (x: number, z: number) => this.soil(x, z);
    this.root.add(m);
    this.cast();
  }

  /** What the air between here and there does to light, cheaply: the engine's own sky gives the colour of the haze. */
  distance(p: any): Distance {
    const v = p.sub(cameraPosition), d = length(v), dir = v.div(d.max(1e-3)), skyT = texture(wrapTexture(this.g.engine.sky.map));
    // Haze lies low: less of it on lines that climb.
    const low = exp(p.y.add(cameraPosition.y).mul(0.5).div(2600).negate()), through = exp(this.air.loss.mul(d).mul(low).negate());
    const y = clamp(dir.y, 0.015, 0.09), e = asin(y).div(1.5707963), uvs = vec2(atan(dir.x, dir.z.negate()).div(6.2831853).add(0.5), float(0.5).sub(sqrt(e).mul(0.5)));
    return { through, glow: skyT.sample(uvs).level(0).rgb.mul(through.oneMinus()) };
  }

  private material(paint: Palette): Material {
    const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }), node = attribute('node', 'vec4'), c = this.land.c;
    const foot0 = (d: any) => d.div(CELLS * REACH);
    m.positionNode = Fn(() => {
      const s = node.z, g = positionGeometry.xz, p0 = node.xy.add(g.mul(s)), here = this.at(p0, foot0(length(p0.sub(cameraPosition.xz)))).x, d = length(vec3(p0.x, here, p0.y).sub(cameraPosition));
      // Every second vertex slides onto its neighbour before the next bigger patch takes over.
      const k = clamp(d.sub(s.mul(REACH + 1.5)).div(s.mul(REACH - 1.5 - 0.15)), 0, 1), odd = fract(g.mul(CELLS / 2)).mul(2 / CELLS), p = p0.sub(odd.mul(s).mul(k)).toVar();
      const y = this.at(p, foot0(length(p.sub(cameraPosition.xz)))).x, q = vec3(p.x, y, p.y);
      positionPrevious.assign(q);
      return q;
    })();
    const w = positionWorld, p = w.xz, view = w.sub(cameraPosition), d = length(view), eps = max(d.mul(0.0013), 0.3).toVar(), h = this.at(p, eps.mul(1.4)).toVar(), hx = this.at(p.add(vec2(eps, 0)), eps.mul(1.4)).x, hz = this.at(p.add(vec2(0, eps)), eps.mul(1.4)).x;
    const noise = wgslFn('fn landNoise(p: vec2f) -> f32 { return noise2(p); }', [this.lib]), up = normalize(vec3(h.x.sub(hx), eps, h.x.sub(hz))).toVar(), slope = up.y.oneMinus();
    // Colour from above, corrected for what lies under one's feet.
    const inner = p.div(c.size).add(0.5), outer = p.div(c.size * c.ring).add(0.5), edge = smoothstep(c.size / 2 - 1900, c.size / 2 - 250, max(abs(p.x), abs(p.y))), n1 = noise(p.div(61)).toVar(), n2 = noise(p.div(13)).toVar(), n3 = noise(p.div(3.7)).toVar();
    const jog = vec2(n1, noise(p.div(57).add(9))).mul(7), above = mix(texture(this.tex.color, inner.add(jog.div(c.size))).rgb, texture(this.tex.farColor, outer).rgb, edge).toVar();
    const maskT = this.maskTexture(), mask = texture(maskT, inner.add(jog.div(c.size))).toVar(), wood = mask.r.mul(edge.oneMinus()).toVar(), ice = mask.g.mul(edge.oneMinus()).toVar();
    const wet = smoothstep(0.8, -0.8, h.z.add(n3.mul(1.2)).add(n2.mul(2).mul(smoothstep(0, 40, d)))).toVar(), beach = smoothstep(34, 6, h.z.add(n2.mul(7))).mul(wet.oneMinus()), rock = smoothstep(0.17, 0.36, slope.add(n2.mul(0.05)).add(n1.mul(0.05))).mul(ice.oneMinus().mul(0.8).add(0.2)).toVar();
    // Structure at three sizes from the scans, each only while the eye can still make it out.
    const scan = (id: string, q: any) => { const t = texture(paint.color, q).depth(int(paint.layer(id))), mean = texture(paint.color, q).depth(int(paint.layer(id))).level(7).rgb; return t.rgb.div(dot(mean, vec3(0.33)).max(0.01)); };
    const lum = (v: any) => dot(v, vec3(0.3, 0.5, 0.2)), side = select(abs(up.x).greaterThan(abs(up.z)), vec2(w.z, w.y), vec2(w.x, w.y)), pick = (q: any, qs: any) => mix(mix(mix(lum(scan('ground_alpine', q)), lum(scan('ground_moss', q)), wood), lum(scan('ground_stones', q)), max(beach, h.w.mul(0.12))), lum(scan('ground_cliff', qs)), rock);
    const small = pick(p.div(3.1), side.div(3.7)), middle = pick(p.div(29).add(0.3), side.div(23).add(0.1)), big = pick(p.div(230).add(0.7), side.div(170).add(0.6));
    const grain = mix(1, small, smoothstep(170, 15, d).mul(0.9)).mul(mix(1, middle, smoothstep(2600, 150, d).mul(0.85))).mul(mix(1, big, smoothstep(20000, 1500, d).mul(0.7))).clamp(0.3, 2.1).toVar();
    // Hollows are darker and moister than ribs: the relief itself shades the ground.
    const relief = wgslFn('fn landForm(p: vec2f, rough: f32, foot: f32) -> f32 { let a = landRelief(p, rough, foot); return a / (0.35 + 14.0 * rough * rough + 1.2 * rough); }', [this.lib])({ p, rough: h.y, foot: eps.mul(1.4) }), form = clamp(relief.mul(0.75).add(1), 0.45, 1.4).toVar();
    // Close by, true colours of ground take over from the colour seen from space.
    // Along the water the picture from space has the green of neither: half a pixel of glacier water, half a pixel of land. There it is gravel, from however far away.
    const near = smoothstep(420, 25, d), bed = smoothstep(52, 16, h.z.add(n2.mul(9))).mul(wet.oneMinus()).mul(0.85), base = mix(above.mul(mix(vec3(1), this.leaves.mul(n2.mul(0.25).add(n1.mul(0.2)).add(0.95)), wood)), vec3(0.155, 0.143, 0.122), bed), own = mix(mix(mix(vec3(0.085, 0.082, 0.040), vec3(0.052, 0.050, 0.026), wood), vec3(0.17, 0.155, 0.13), max(beach, h.w.mul(0.10))), vec3(0.15, 0.142, 0.13), rock), land = mix(base, mix(base, own, 0.6), near).mul(grain).mul(form).mul(n1.mul(0.12).add(1)).toVar();
    // From far away the trees hide the snow under them: what shows between them there is no white speck.
    const canopy = noise(p.div(6.1)).mul(0.5).add(noise(p.div(2.9)).mul(0.3)), trees = land.mul(mix(1, canopy.mul(0.55).add(0.72), wood.mul(smoothstep(500, 1500, d)).mul(smoothstep(9000, 3000, d))));
    const snowy = clamp(smoothstep(-90, 110, w.y.sub(this.snowline).add(n1.mul(55)).add(n2.mul(18)).sub(slope.mul(420))).add(smoothstep(0.34, 0.62, ice.add(n2.mul(0.1)))).add(weather.snow.mul(1.25).sub(slope.mul(1.7)).sub(wood.mul(0.25)).add(n3.mul(0.1))), 0, 1).mul(smoothstep(0.62, 0.40, slope)).mul(wet.oneMinus()).toVar();
    const blue = smoothstep(0.55, 0.9, ice).mul(smoothstep(0.03, 0.2, slope)).mul(0.5), snow = mix(vec3(0.78, 0.80, 0.83), vec3(0.42, 0.56, 0.66), blue).mul(mix(1, big, 0.10)).mul(n2.mul(0.03).add(0.97));
    // Lakes keep the colour they have from above, darker; ripples move.
    const t = this.clock, wave = (q: any) => noise(q.div(vec2(5.3, 3.1)).add(vec2(t.mul(0.31), t.mul(0.12)))).mul(0.5).add(noise(q.div(1.7).sub(vec2(t.mul(0.5), t.mul(-0.2)))).mul(0.32)).add(noise(q.div(0.61).add(t.mul(0.9))).mul(0.16)), calm = smoothstep(2600, 60, d), wind = noise(p.div(410).add(t.mul(0.004))).mul(0.5).add(0.5), we = max(eps, 0.12), w0 = wave(p), ripple = vec2(wave(p.add(vec2(we, 0))).sub(w0), wave(p.add(vec2(0, we))).sub(w0)).div(we).mul(0.055).mul(calm).mul(wind.mul(0.8).add(0.35)), lake = min(above, vec3(0.16)).mul(vec3(0.42, 0.5, 0.5)).add(vec3(0.004, 0.007, 0.008));
    // Farther out waves are smaller than a pixel. Where wind ruffles the lake, more and more pixels each see one of them, leaning towards the eye, and another a moment later: that is what glitters. The calm ones between them stay a mirror.
    const grid = exp2(floor(log2(max(0.25, d.mul(0.0019))))), tile = floor(p.div(grid)), dice = (k: number) => fract(sin(dot(tile.mod(977).add(k), vec2(12.9898, 78.233))).mul(43758.5453)), beat = floor(t.mul(7).add(dice(3.1).mul(9))).mod(61).mul(7.7), lean = vec2(fract(dice(11.3).mul(91.7).add(beat.mul(0.618))), fract(dice(29.9).mul(83.1).add(beat.mul(0.755)))).sub(0.5), eye = normalize(cameraPosition.xz.sub(p).add(1e-3)), paws = step(fract(dice(17.7).mul(71.3).add(beat.mul(0.569))), smoothstep(0.3, 0.92, wind.mul(0.72).add(noise(p.div(vec2(131, 83)).add(t.mul(0.02))).mul(0.2)).add(noise(p.div(vec2(37, 23)).add(5)).mul(0.1)))).toVar(),
      facet = lean.add(eye.mul(dot(lean, eye).abs().sub(dot(lean, eye)))).mul(paws.mul(0.34).add(0.03)).mul(smoothstep(140, 900, d)).toVar();
    // The strips: a track worn pale where the land is dark, dark where it is bright; ruts, threshold cloths, a landing T.
    const S = wgslFn('fn landTrack(p: vec2f, gradeT: texture_2d<f32>) -> vec4f { return landStrip(p, gradeT); }', [this.lib])({ p, gradeT: texture(this.tex.grades) }).toVar(), v = S.x, along = S.z, half = S.w.sub(2.4), fine = noise(p.div(1.3)).toVar(), hand = select(v.greaterThan(0), float(7.7), float(2.3)), close = smoothstep(420, 60, d).toVar();
    // Its edge wanders in long bows, as whoever ploughs or drives it does: bumps of a metre would be a saw from so low a line of sight.
    const bow = noise(vec2(along.div(33), hand)).mul(1.7).add(noise(vec2(along.div(12.3), hand.add(5))).mul(0.75)).toVar(), fray = bow.add(n3.mul(0.55).add(fine.mul(0.45)).mul(close)), aside = abs(v).add(bow).toVar();
    const tone = this.tone(p, maskT).toVar(), patchy = smoothstep(half, 1.5, abs(v)).mul(0.2).add(0.8).mul(smoothstep(0.25, 0.75, n2.add(n3.mul(0.3))).mul(0.2).oneMinus());
    const worn = smoothstep(half.add(1.9), half.sub(1.7), abs(v).add(fray)).mul(smoothstep(-5, 5, S.y.add(n2.mul(3)))).mul(mix(patchy, 1, tone)).toVar();
    // Two lanes where everybody's wheels go, from end to end.
    const way = v.sub(noise(vec2(along.div(95), 13.1)).mul(1.5)), lanes = smoothstep(0.95, 0.25, abs(abs(way).sub(1.45)).add(n3.mul(0.12)).add(fine.mul(0.14).mul(close))).mul(noise(vec2(along.div(21), 3.9)).mul(0.3).add(0.75)).toVar();
    const rut = (off: number, seed: number) => { const mid = noise(vec2(along.div(75), float(seed))).mul(1.9).add(off); const q = v.sub(mid), wheel = smoothstep(0.24, 0.05, abs(abs(q).sub(1.3)).add(fine.mul(0.09))), tail = smoothstep(0.12, 0.03, abs(q).add(fine.mul(0.05))).mul(0.5); return max(wheel, tail).mul(noise(vec2(along.div(8.3), float(seed + 5))).mul(0.45).add(0.72)); }, ruts = max(max(rut(-2.3, 3.7), rut(0.4, 11.1)), rut(2.9, 23.9)).mul(smoothstep(700, 160, d)).mul(worn).toVar();
    const pebbles = mix(1, lum(scan('ground_stones', p.div(2.3))).pow(1.5).clamp(0.2, 2.2), smoothstep(90, 6, d)).mul(mix(1, lum(scan('ground_stones', p.yx.div(0.83).add(0.4))).pow(1.3).clamp(0.3, 2), smoothstep(26, 3, d))).toVar(), // from the aircraft's window one looks at gravel, not at paint
      dirt = mix(vec3(0.42, 0.38, 0.315), vec3(0.078, 0.068, 0.055), tone).mul(grain.mul(0.35).add(0.65)).mul(pebbles).mul(lanes.mul(mix(-0.16, 0.42, tone)).add(1)), // Fallen snow is ploughed down to the gravel, a glacier only rolled hard; ash marks the edges, for orange cloth is a grey spot on black and white film.
      ash = smoothstep(1.15, 0.55, abs(abs(v).sub(half.sub(0.6))).add(fine.mul(0.35))).mul(smoothstep(-3, 0, S.y)), left = smoothstep(0.35, 0.95, n2.mul(0.4).add(n3.mul(0.4)).add(fine.mul(0.4)).add(aside.div(half).mul(0.55)).sub(lanes.mul(0.55)).add(smoothstep(0.8, 0.1, abs(way)).mul(0.25))), ploughed = mix(vec3(0.085, 0.078, 0.068).mul(pebbles), vec3(0.5, 0.52, 0.56).mul(pebbles.mul(0.3).add(0.7)), left.mul(0.8)), packed = mix(mix(ploughed, vec3(0.20, 0.21, 0.23).mul(n2.mul(0.12).add(n3.mul(0.12)).add(1)).mul(pebbles.mul(0.35).add(0.65)).mul(lanes.mul(0.35).oneMinus()), smoothstep(0.35, 0.6, ice)), vec3(0.045, 0.045, 0.048), ash), track = mix(dirt, packed, snowy).mul(ruts.mul(0.5).oneMinus()).mul(fine.mul(0.05).add(n3.mul(0.05)).add(1));
    // What the plough has pushed aside lies there as a bank, bright on the side of the light and dark on the other.
    const heap = aside.sub(half).add(n3.mul(0.35)).add(fine.mul(0.3)).toVar(), bank = smoothstep(0.1, 0.9, heap).mul(smoothstep(3.1, 1.5, heap)).mul(smoothstep(-4, 4, S.y)).mul(snowy).mul(smoothstep(0.6, 0.35, ice)).toVar(), across = wgslFn('fn landAcross(p: vec2f, gradeT: texture_2d<f32>) -> vec2f { for (var i = 0; i < 16; i++) { let b = textureLoad(gradeT, vec2i(1, i), 0); if (b.x <= 0.0) { break; } let a = textureLoad(gradeT, vec2i(0, i), 0); let d = p - a.xy; if (dot(d, d) < 360000.0 && abs(d.y * a.z - d.x * a.w) < b.y + 16.0) { return vec2f(-a.w, a.z); } } return vec2f(0.0); }', [this.lib])({ p, gradeT: texture(this.tex.grades) }).mul(select(v.greaterThan(0), float(1), float(-1))).toVar(), lie = bank.mul(smoothstep(1.9, 1.1, heap).mul(2).sub(1)).mul(-0.55).toVar();
    const box = (x: any, y: any, wide: number, long: number) => smoothstep(wide + 0.06, wide - 0.06, abs(x)).mul(smoothstep(long + 0.06, long - 0.06, abs(y))), pale = mix(vec3(0.78, 0.77, 0.72), vec3(0.80, 0.17, 0.02), tone), alarm = vec3(0.80, 0.17, 0.02);
    const lane = abs(v).div(3.5), bar = box(fract(lane).sub(0.5).mul(3.5), float(0), 0.85, 1).mul(smoothstep(half.add(0.4), half, abs(v))), odd = floor(lane).mod(2), cloth = bar.mul(max(box(float(0), along.sub(7), 1, 5.5), box(float(0), S.y.sub(4), 1, 2.5)));
    const tee = max(box(v.add(S.w).add(8), along.sub(34), 0.75, 4.2), box(v.add(S.w).add(8), along.sub(37.4), 3.4, 0.75));
    const strip = mix(mix(mix(mix(trees, snow, snowy.mul(wood.mul(smoothstep(500, 2600, d)).mul(0.74).oneMinus())), track, worn.mul(0.95)), snow.mul(fine.mul(0.07).add(0.97)), bank.mul(0.9)), mix(mix(pale, alarm, odd), pale, tee.greaterThan(cloth).select(float(1), float(0))), max(cloth, tee).mul(wet.oneMinus())), ground = mix(strip, lake, wet), air = this.distance(w);
    m.colorNode = vec4(ground.mul(air.through), 1);
    m.emissiveNode = air.glow;
    // The track is as rough as can be: anything smoother shines in low sun, just when one looks along it.
    // Ruffled water is just rough enough to catch the sun itself, not only its picture (SPEC_TRACED in light/shaders.ts).
    m.roughnessNode = mix(mix(mix(0.92, 0.75, snowy), 1, worn), mix(mix(wind.mul(0.09).add(0.06), 0.34, smoothstep(900, 9000, d)), 0.37, paws.mul(smoothstep(140, 700, d))), smoothstep(0.7, 1, wet)); // wet gravel is dark before it is a mirror, or a white line runs along every shore
    const rough = noise(p.div(1.13)).mul(0.5).add(noise(p.div(0.41)).mul(0.3)), tilt = vec2(rough, noise(p.div(1.13).add(31)).mul(0.5)).mul(smoothstep(90, 8, d)).mul(0.22).mul(snowy.oneMinus().add(worn.mul(0.8)).min(1)), bumped = normalize(up.add(vec3(tilt.x.add(across.x.mul(lie)), 0, tilt.y.add(across.y.mul(lie)))));
    m.normalNode = transformNormalToView(normalize(mix(bumped, vec3(facet.x.sub(ripple.x), 1, facet.y.sub(ripple.y)), wet)));
    m.color = new Color(0.08, 0.08, 0.05);
    m.userData.ground = 'dirt';
    return m;
  }
  private mask: Texture | null = null;
  private maskTexture(): Texture {
    if (this.mask) return this.mask; const c = this.land.c, d = new Uint8Array(c.n * c.n * 2);
    for (let i = 0; i < c.n * c.n; i++) { d[i * 2] = c.mask[i * 3]; d[i * 2 + 1] = c.mask[i * 3 + 2]; }
    const t = (this.mask = new DataTexture(d, c.n, c.n, RGFormat)); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
    return t;
  }

  /** Lays the patches out for one camera. */
  look(camera: PerspectiveCamera): void {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], R = this.root0, list = this.list, planes: number[][] = [];
    const m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
    for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) { const p = [m[3] + s * m[a], m[7] + s * m[4 + a], m[11] + s * m[8 + a], m[15] + s * m[12 + a]], l = Math.hypot(p[0], p[1], p[2]); planes.push(p.map((v) => v / l)); }
    let n = 0;
    const visit = (a: number, b: number, s: number, deep: number): void => {
      const [lo, hi] = this.span(a, b, s, deep);
      for (const p of planes) if (p[0] * (p[0] > 0 ? a + s : a) + p[1] * (p[1] > 0 ? hi : lo) + p[2] * (p[2] > 0 ? b + s : b) + p[3] < 0) return;
      const dx = Math.max(a - x, 0, x - a - s), dy = Math.max(lo - y, 0, y - hi), dz = Math.max(b - z, 0, z - b - s);
      if (s > FINEST && Math.hypot(dx, dy, dz) < REACH * s) { const h = s / 2, d = deep + 1; visit(a, b, h, d); visit(a + h, b, h, d); visit(a, b + h, h, d); visit(a + h, b + h, h, d); return; }
      if (n < 1500) { list[n * 4] = a; list[n * 4 + 1] = b; list[n * 4 + 2] = s; list[n * 4 + 3] = 0; n++; }
    };
    for (const a of [-R, 0]) for (const b of [-R, 0]) visit(a, b, R, 0);
    this.geo.instanceCount = n;
    this.nodes.clearUpdateRanges(); this.nodes.addUpdateRange(0, n * 4); this.nodes.needsUpdate = true;
  }
  private span(a: number, b: number, s: number, deep: number): [number, number] {
    const all = (this.bounds[deep] ??= new Map<number, [number, number]>()), R = this.root0, key = Math.round((a + R) / s) * (4 << deep) + Math.round((b + R) / s), had = all.get(key);
    if (had) return had;
    const c = this.land.c, q = 6;
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) { const px = a + (s * i) / q, pz = b + (s * j) / q, far = Math.max(Math.abs(px), Math.abs(pz)) > c.size / 2 - 300, S = far ? c.size * c.ring : c.size, N = far ? c.farN : c.n, D = far ? c.far : c.h, u = Math.max(0, Math.min(N - 1, Math.floor((px / S + 0.5) * N))), v = Math.max(0, Math.min(N - 1, Math.floor((pz / S + 0.5) * N))), h = D[v * N + u]; if (h < lo) lo = h; if (h > hi) hi = h; }
    const room = Math.min(900, 30 + s * 0.35), out: [number, number] = [lo - room, hi + room];
    if (all.size > 12000) all.clear();
    all.set(key, out);
    return out;
  }

  /** What light meets: the same land, coarse and a little lower, in tiles with their own small pictures. */
  private cast(): void {
    const { size: PIC, tiles: T } = SHADE, c = this.land.c, step = 3, q = c.n / T, known = casts.get(c) ?? [], pictures = shaded.get(c) ?? shades(c.color, c.farColor, T, PIC), make = (h: Float32Array, n: number, size: number, i0: number, j0: number, w: number, st: number, drop: (i: number, j: number) => number) => {
      const mold = (known[this.shadows.length] ??= tile(h, n, size, i0, j0, w, st, PIC, drop)), g = new BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, mold.attributes[k]); g.setIndex(mold.index);
      const t = new DataTexture(pictures[this.shadows.length].slice(), PIC, PIC, RGBAFormat); t.colorSpace = SRGBColorSpace; t.needsUpdate = true;
      const me = raysOnly(new Mesh(g, new MeshStandardMaterial({ map: t, roughness: 0.95 }))); me.name = 'land for light'; me.frustumCulled = false; me.userData.solid = false; this.shadows.push(me); this.root.add(me); this.painted.push({ t, h, n, size, i0, j0, w });
    };
    const drop = (i: number, j: number) => 2 + this.land.data[(j * c.n + i) * 4 + 1] ** 2 * 22;
    for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) make(c.h, c.n, c.size, a * q, b * q, q, step, drop);
    make(c.far, c.farN, c.size * c.ring, 0, 0, c.farN, 4, () => 90); casts.set(c, known); shaded.set(c, pictures);
  }

  private painted: { t: DataTexture; h: Float32Array; n: number; size: number; i0: number; j0: number; w: number }[] = [];
  /** Lays the season's snow on what light meets as well: a white mountain throws light back, and is white in the lake. The rule is the one of `snowy` above. */
  season(): void {
    const line = this.snowline.value, soft = (v: number, a: number, b: number) => { const x = Math.max(0, Math.min(1, (v - a) / (b - a))); return x * x * (3 - 2 * x); };
    for (const { t, h, n, size, i0, j0, w } of this.painted) {
      const d = t.image.data as unknown as Uint8Array, s = t.image.width, cs = size / n, at = (i: number, j: number) => h[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))], near = size === this.land.c.size;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const i = Math.round(i0 + ((x + 0.5) / s) * w), j = Math.round(j0 + ((y + 0.5) / s) * w), e = at(i, j); if (e < line - 90) continue;
        const steep = 1 - 1 / Math.hypot(1, (at(i + 1, j) - at(i - 1, j)) / (2 * cs), (at(i, j + 1) - at(i, j - 1)) / (2 * cs)), k = soft(e - line - steep * 420, -90, 110) * soft(-steep, -0.62, -0.4); if (k < 0.02) continue;
        if (near && this.land.wet((i + 0.5) * cs - size / 2, (j + 0.5) * cs - size / 2, 0)) continue; // open water
        const q = (y * s + x) * 4; d[q] += (225 - d[q]) * k; d[q + 1] += (228 - d[q + 1]) * k; d[q + 2] += (232 - d[q + 2]) * k;
      }
      t.needsUpdate = true;
    }
  }

  /**
   * 1 where the land round the strip nearest to `p` is bright (snow, salt, dry grass), else 0. Track, cloths and smoke take the other tone.
   * One hard choice for a whole strip: anything blended meets, somewhere, exactly the colour it lies on.
   */
  tone(p: any, mask = this.maskTexture()): any {
    const size = this.land.c.size, at = wgslFn('fn landTone(p: vec2f, size: f32, gradeT: texture_2d<f32>, colorT: texture_2d<f32>) -> vec4f { return landBeside(p, size, gradeT, colorT); }', [this.lib])({ p, size: float(size), gradeT: texture(this.tex.grades), colorT: texture(this.tex.color) }).toVar(), ice = smoothstep(0.35, 0.6, texture(mask, at.zw.div(size).add(0.5)).level(0).g);
    // Worked out at the corners of the ground and the same all round a strip, so it costs nothing per pixel.
    return select(varying(mix(at.x, 0.8, clamp(smoothstep(-90, 110, at.y.sub(this.snowline)).add(ice).add(weather.snow.mul(1.25)), 0, 1))).greaterThan(0.125), float(1), float(0)); // below the middle between the two tracks: film and tape press bright tones together, so on half-bright land the dark one shows better
  }
  /** What small things lie on there: strips show their own gravel, whatever the land round them is. Colours as in `material`, reckoned once for each strip and kind. */
  soil(x: number, z: number): { key: string; surface: Surface; tone: readonly [number, number, number]; has?: object } {
    const L = this.land, y = L.y(x, z), ice = L.ice(x, z), snowy = weather.snow.value > 0.5 || y > this.snowline.value + 40 || ice > 0.5;
    for (let i = 0; i < L.grades.length; i++) { const g = L.grades[i], dx = x - g.x, dz = z - g.z; if (Math.abs(dx * g.dx + dz * g.dz) > g.long + 8 || Math.abs(dz * g.dx - dx * g.dz) > g.wide + 0.5) continue; const bright = (this.lit[i] ??= this.beside(g)) > 0.125; return snowy ? { key: `strip ${i} snow`, surface: 'gravel', tone: ice > 0.5 ? [0.3, 0.31, 0.34] : [0.13, 0.125, 0.12], has: { grains: 1, stones: 0.9, big: 1.5, white: ice > 0.5 ? 0.9 : 0.5, leaves: 0, twigs: 0.05, weeds: 0, tufts: 0.004 } } : { key: `strip ${i}`, surface: 'gravel', tone: bright ? [0.1, 0.088, 0.072] : [0.36, 0.33, 0.275], has: { grains: 1, stones: 1, big: 1.7, leaves: 0, twigs: 0.05, weeds: 0.12, tufts: 0.006 } }; }
    if (snowy) return { key: 'snow', surface: 'snow', tone: [0.78, 0.8, 0.83], has: { leaves: 0 } }; return L.shore(x, z) < 34 ? { key: 'shore', surface: 'gravel', tone: [0.17, 0.155, 0.13], has: { stones: 1, big: 2, leaves: 0 } } : { key: 'land', surface: 'dirt', tone: [0.085, 0.08, 0.045], has: { leaves: 0.05, tufts: 0.25, stones: 0.3 } };
  }
  private lit: number[] = [];
  /** How bright the land beside a strip is, from the small pictures that light meets. */
  private beside(g: Grade): number {
    let sum = 0, n = 0; for (let k = 0; k < 10; k++) { const u = g.long * ((k % 5) * 0.45 - 0.9), v = (g.wide + 14) * (k > 4 ? 1 : -1), x = g.x + g.dx * u - g.dz * v, z = g.z + g.dz * u + g.dx * v; for (const { t, n: N, size, i0, j0, w } of this.painted) { const s = t.image.width, a = Math.floor((((x / size + 0.5) * N - i0) / w) * s), b = Math.floor((((z / size + 0.5) * N - j0) / w) * s); if (a < 0 || b < 0 || a >= s || b >= s || size !== this.land.c.size) continue; const d = t.image.data as unknown as Uint8Array, q = (b * s + a) * 4, l = (c: number) => (d[q + c] / 255) ** 2.2; sum += l(0) * 0.3 + l(1) * 0.5 + l(2) * 0.2; n++; } } return n ? sum / n : 0.1;
  }
  /** Once per picture: air as clear or thick as the weather says. */
  frame(time: number): void {
    const s = this.g.sky.weather, haze = { clear: 1.3, hazy: 7, broken: 1.8, overcast: 2.6, rain: 5, storm: 5, snow: 6, fog: 12 }[s] ?? 1.5;
    const thick = 4.4e-6 * haze + (this.g.sky.falling ?? 0) * ((this.g.sky as { snowing?: boolean }).snowing ? 1.5e-3 : 5e-4); // behind falling snow there is nothing after two or three kilometres
    this.air.loss.value.set(6.8e-6 + thick, 13.8e-6 + thick, 31.7e-6 + thick); // the same air as in light/sky.ts
    this.clock.value = time;
    // A white country throws more light back at the clouds.
    const white = weather.snow.value > 0.55;
    if (white !== this.white) { this.white = white; for (const m of this.shadows) { const x = m.material as MeshStandardMaterial & { was?: Texture | null }; if (white) { x.was = x.map; x.map = null; x.color.setRGB(0.68, 0.71, 0.75); } else { x.map = x.was ?? x.map; x.color.setRGB(1, 1, 1); } } }
  }
  dispose(): void { this.geo.dispose(); this.mask?.dispose(); for (const t of Object.values(this.tex)) (t as Texture).dispose(); for (const m of this.shadows) { m.geometry.dispose(); const x = m.material as MeshStandardMaterial & { was?: Texture | null }; (x.map ?? x.was)?.dispose(); } }
}
