import { isBranch } from './branches.ts';
import { Color, type Material, MeshStandardNodeMaterial, type Texture } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import * as TSL from 'three/tsl';
import { type PlantNodes, wind } from './flora.ts';
import { wrapTexture } from '../../render/interop.ts';
import { noise2, NOISE_WGSL, smooth } from './noise.ts';
import type { Palette } from './palette.ts';
import { forAll } from '../../render/still-draws.ts';

const { step, length, atan, varying, fract, attribute, cos, exp, floor, log, positionGeometry, positionPrevious, sin, transformNormalToView, screenCoordinate, cross, inverseSqrt, normalize, normalViewGeometry, Fn, If, Loop, abs, clamp, dFdx, dFdy, dot, float, log2, max, min, mix, normalMap, normalWorldGeometry, positionViewDirection, positionView, positionWorld, select, smoothstep, texture, TBNViewMatrix, uniform, uv, vec2, vec3, vec4, wgsl, wgslFn, int } = TSL as any;
const NOISE = wgsl(NOISE_WGSL);
/** Smooth noise -1..1 at a point given in metres divided by its size. */
export const noise = wgslFn('fn plantNoise(p: vec2f) -> f32 { return noise2(p); }', [NOISE]);
export const fbm = wgslFn('fn plantFbm(p: vec2f, octaves: i32) -> f32 { return fbm2(p, octaves, 0.5); }', [NOISE]);

/** The weather as the plants and the ground feel it. */
export const weather = { snow: forAll(0), moss: forAll(0.5) };
/** The lands that stand in each world. */
const lands = new WeakMap<Game, number>();
/** How much of both there is in this world. A land says it, for whatever grows beside it as well; single trees (`alone`) only where there is no land. Else they would wear what fell in the world before. */
export function snowed(g: Game, snow: number, moss: number, alone = false): void { const n = lands.get(g) ?? 0; if (alone && n) return; if (!alone) lands.set(g, n + 1); weather.snow.value = snow; weather.moss.value = moss; }
/** A land has gone: what grows from now on goes by the weather again. */
export function unsaid(g: Game): void { lands.set(g, (lands.get(g) ?? 1) - 1); }
const SNOW = vec3(0.80, 0.83, 0.88);

const at = (t: Texture, p: any, layer: any) => texture(t, p).depth(int(layer.add(0.5)));
/** Normal from the two channels that are stored. */
const bump = (n: any, k: any) => { const xy = n.rg.mul(2).sub(1).mul(k); return normalMap(vec3(xy.mul(0.5).add(0.5), float(1).sub(dot(xy, xy)).max(0.06).sqrt().mul(0.5).add(0.5))); };
/**
 * The same for leaves: their normals fan out from the crown and must stay as they are on both sides of a card. three turns
 * normals round on the back of a surface, which would light half of all leaves from below.
 */
/**
 * Foliage normals fan out from the crown and often point away from the viewer, or off to the side of a flat card. The light takes a
 * normal that leans too far back for a mistake and turns it round, which would light crowns from below; so it leans back only so far.
 */
export const upright = (n: any) => { const flat = normalize(cross(dFdx(positionView), dFdy(positionView))).toVar(), F = flat.mul(select(dot(flat, positionView).greaterThan(0), float(-1), float(1))), c = dot(n, F); return normalize(n.sub(F.mul(c.add(0.12).min(0)))); };
const leafBump = (n: any, k: any) => {
  const N = normalize(normalViewGeometry), p0 = dFdx(positionView), p1 = dFdy(positionView), u0 = dFdx(uv()), u1 = dFdy(uv()), a = cross(p1, N), b = cross(N, p0), T = a.mul(u0.x).add(b.mul(u1.x)), B = a.mul(u0.y).add(b.mul(u1.y)), s = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-12)), xy = n.rg.mul(2).sub(1).mul(k);
  return normalize(T.mul(xy.x.mul(s)).add(B.mul(xy.y.mul(s))).add(N.mul(float(1).sub(dot(xy, xy)).max(0.06).sqrt())));
};
const soften = (c: any, k: number) => mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, k);

/** Bark, dead wood and sticks: real depth when a lamp comes close, moss on the shaded side, snow on what faces up or into the wind. */
export function barkMaterial(p: Palette, n: PlantNodes, o: { /** 1 = as the picture is; trees that stand in the open are darker, streaked by rain. */ dark?: number } = {}): Material {
  // No picture of bark climbs a trunk as straight as a ruler: it wanders round it, on each its own way, so its marks do not stand in rows.
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }), layer = n.extra.w, base = uv().add(vec2(noise(vec2(uv().y.mul(0.83), n.luck.mul(37))).mul(0.2).add(noise(vec2(uv().y.mul(2.7), n.luck.mul(53).add(9))).mul(0.055)).mul(step(-0.25, n.extra.x)), 0));
  m.positionNode = n.place; m.maskNode = n.mask;
  // The picture is pushed along the line of sight by its own height, so furrows open and close as the camera moves.
  const relief = Fn(() => {
    const q = base.toVar(), z = positionView.z.negate();
    If(z.lessThan(7), () => {
      const v = positionViewDirection.mul(TBNViewMatrix), dir = v.xy.div(max(v.z, 0.28)).mul(0.055).mul(smoothstep(7, 4, z)), h = float(1).toVar(), s = float(0).toVar();
      Loop(9, () => { const d = texture(p.color, base.sub(dir.mul(s))).depth(int(layer.add(0.5))).level(1).a.oneMinus(); If(d.greaterThan(s), () => { s.addAssign(float(1 / 9)); }); h.assign(d); });
      q.assign(base.sub(dir.mul(mix(s, h, 0.35))));
    });
    return q;
  })().toVar();
  const c = at(p.color, relief, layer), t = at(p.normal, relief, layer), w = positionWorld, N = normalWorldGeometry;
  const blot = noise(vec2(w.x.add(w.z).mul(0.9), w.y.mul(0.55))), fine = noise(vec2(w.x.sub(w.z).mul(5.1), w.y.mul(3.3)));
  const low = smoothstep(2.6, 0, w.y.sub(n.foot.y)), shady = smoothstep(-0.35, 0.75, N.z.negate().mul(0.8).add(N.x.mul(0.25)).add(N.y.mul(1.4)).add(blot.mul(0.55)));
  const moss = clamp(shady.mul(low.mul(0.8).add(0.2)).add(N.y.mul(0.8)).sub(0.28).add(fine.mul(0.22)).add(c.a.sub(0.5).mul(0.35)), 0, 1).mul(weather.moss).toVar();
  // One trunk is red, the next grey; one stands in the wet and is dark, another was scoured pale.
  const own = fract(n.luck.mul(5.31)), skin = mix(soften(c.rgb, 0.85), vec3(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.97, 1, 1.03)), own.mul(own).mul(0.85)), bark = skin.mul(mix(0.42, 1.12, c.a)).mul(blot.mul(0.16).add(1)).mul(fract(n.luck.mul(11.7)).mul(0.55).add(0.68)).mul(n.extra.z).mul(n.tint);
  const streak = o.dark ? noise(vec2(base.x.mul(3.3), base.y.mul(0.31))).mul(0.24).add(noise(vec2(base.x.mul(9.7).add(5), base.y.mul(0.8))).mul(0.16)).add(1).mul(mix(0.55, 1.18, smoothstep(0.25, 0.75, c.a))).mul(o.dark) : float(1);
  const green = mix(vec3(0.028, 0.040, 0.010), vec3(0.075, 0.098, 0.022), c.a.mul(0.6).add(fine.mul(0.25)).add(0.2));
  const drift = smoothstep(0.42, 0.62, N.y.add(fine.mul(0.12)).add(smoothstep(0.55, 0.95, N.x.mul(0.86).add(N.z.mul(0.5))).mul(0.55)).add(c.a.sub(0.5).mul(0.25)).add(smoothstep(blot.mul(0.07).add(0.13), 0, w.y.sub(n.foot.y)).mul(0.5))).mul(weather.snow).toVar();
  // Bare wood where a trunk was sawn: weathered, its rings a little off the middle, cracks from the heart outwards, darker towards the bark.
  const cut = step(n.extra.x, -0.5).toVar(), e = base.sub(vec2(n.luck.mul(0.16).add(0.42), 0.47)), R0 = length(e).mul(2), turn = atan(e.y, e.x), wob = noise(e.mul(5).add(n.luck.mul(9))), rings = sin(R0.add(wob.mul(0.05)).mul(74)).mul(0.5).add(0.5), crack = smoothstep(0.085, 0.02, abs(noise(vec2(turn.mul(1.9).add(wob.mul(0.12)).add(n.luck.mul(31)), n.luck.mul(7)))).div(R0.mul(0.5).add(0.5))).mul(smoothstep(0.05, 0.35, R0.add(wob.mul(0.2)))), stain = noise(e.mul(3.1).add(4)).mul(0.5).add(0.5);
  // Fibres run along the trunk: a tear shows its cross-section drawn out lengthwise, streaks where it is steep and grain where it is flat.
  const run = vec2(w.y.mul(0.9), w.y.mul(-0.7)), strand = noise(base.mul(24).add(n.luck.mul(31)).add(run)), fibre = noise(base.mul(61).add(run.mul(2))).mul(smoothstep(9, 3, positionView.z.negate())), torn = strand.mul(0.24).add(fibre.mul(0.28)).add(1).mul(smoothstep(-0.7, -0.2, strand.add(fibre.mul(0.5))).mul(0.3).add(0.7));
  const timber = mix(vec3(0.21, 0.165, 0.115), vec3(0.115, 0.098, 0.08), stain).mul(mix(rings.mul(0.22).add(0.86).mul(crack.mul(0.72).oneMinus()), torn, step(n.extra.x, -1.5))).mul(smoothstep(1.15, 0.75, R0).mul(0.45).add(0.6)).mul(n.luck.mul(0.5).add(0.75)).mul(smoothstep(0.945, 0.9, length(base.sub(0.5)).mul(2).add(wob.mul(0.02))).mul(0.68).add(0.32)) /* the bark's own thickness */, algae = smoothstep(0.35, 0.75, stain.add(fine.mul(0.2))).mul(weather.moss).mul(0.45);
  m.colorNode = vec4(mix(mix(mix(bark.mul(streak), green, moss.mul(0.85)), mix(timber, green, algae), cut), SNOW, drift), 1);
  m.roughnessNode = mix(clamp(t.b, 0.5, 1), 0.95, max(moss, drift));
  m.normalNode = bump(t, mix(1.35, 0.5, max(moss.mul(0.6), drift)).mul(cut.oneMinus()));
  m.color = new Color(0.11, 0.09, 0.07);
  m.userData.ground = 'wood';
  return m;
}

/**
 * Alpha for a cut-out seen small. A blade narrower than a pixel cannot be cut out: averaged, it is a thin veil. So the smaller the
 * picture, the more the threshold wanders from pixel to pixel and from frame to frame, and the camera sees the veil.
 */
export const thinning = (a: any, texels: any, test: number): any => {
  const mip = log2(max(dot(dFdx(texels), dFdx(texels)), dot(dFdy(texels), dFdy(texels))).max(1)).mul(0.5), px = screenCoordinate.xy.add(wind.frame.mul(5.588238)), n = fract(fract(dot(px, vec2(0.06711056, 0.00583715))).mul(52.9829189));
  return a.mul(mip.mul(0.12).add(1)).mul(test).div(mix(test, n.mul(0.86).add(0.07), smoothstep(0.7, 2.6, mip))).min(1);
};
/** No two trees have the same green: one is darker and cooler, the next pale and yellowish. The same for a tree and its picture. `k`: how much. */
export const temper = (n: PlantNodes, k = 1): any => { const h = fract(n.luck.mul(7.31)).sub(0.5).mul(2 * k); return vec3(h.mul(0.11).add(1), h.mul(0.02).add(1), h.mul(-0.16).add(1)).mul(n.luck.mul(0.4 * k).add(1 - 0.2 * k)); };
/** Leaves, needles, grass, ferns and fallen leaves: cut out, uneven in colour, glowing when the light is behind them. */
export function leafMaterial(p: Palette, n: PlantNodes, o: { thin?: number; /** How strongly single leaves stand out of a card, and how much of their colour is kept. */ relief?: number; rich?: number; /** The sky's picture and how much of its light shines through. */ sky?: GPUTexture; glow?: number } = {}): Material {
  const m = new MeshStandardNodeMaterial({ side: 2, roughness: 0.7, metalness: 0, alphaTest: 0.42 }), layer = n.extra.w, c = at(p.color, uv(), layer).bias(-1), t = at(p.normal, uv(), layer);
  m.positionNode = n.place; m.maskNode = n.mask;
  // A branch seen edge-on would show its leaves as streaks: there it gives way to the ones that face the viewer.
  const branchy = p.ids.reduce((q, id, i) => (isBranch(id) ? q | (1 << i) : q), 0), face = abs(dot(normalize(cross(dFdx(positionView), dFdy(positionView))), normalize(positionView))), turned = branchy ? select(int(branchy).shiftRight(int(layer.add(0.5))).bitAnd(int(1)).greaterThan(int(0)), smoothstep(0.08, 0.36, face), float(1)) : float(1);
  m.opacityNode = thinning(c.a.mul(turned), uv().mul(p.size), 0.42);
  const N = normalWorldGeometry, w = positionWorld, wide = noise(w.xz.mul(0.13)), white = smoothstep(0.25, 0.62, N.y.add(noise(w.xz.mul(7.3).add(w.y)).mul(0.25))).mul(weather.snow);
  m.colorNode = vec4(mix(soften(c.rgb, o.rich ?? 0.8).mul(n.extra.z).mul(n.tint).mul(temper(n)).mul(vec3(wide.mul(0.10).add(1), 1, wide.mul(-0.08).add(1))).mul(mix(vec3(0.94, 0.98, 1.08), vec3(1.06, 1.01, 0.9), smoothstep(0.3, 1.05, n.extra.z))), SNOW, white.mul(0.85)), 1);
  // One leaf shines, a crown full of them does not: they face every way. Smooth ones would look frosted against the sun.
  m.roughnessNode = mix(clamp(t.b.add(0.05), 0.45, 1), 1, smoothstep(3, 13, positionView.z.negate()));
  m.normalNode = upright(leafBump(t, o.relief ?? 0.8));
  m.color = new Color(0.05, 0.07, 0.025);
  m.userData.surface = { thin: o.thin ?? 0.55 }; m.userData.cover = 0.5; m.userData.ground = 'leaves';
  return m;
}

/** Boulders: the picture is laid on from three sides, moss and snow on top. */
export function stoneMaterial(p: Palette, sheet: string, n?: PlantNodes, tint = 1): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 }), l = float(p.layer(sheet));
  if (n) { m.positionNode = n.place; m.maskNode = n.mask; }
  const w = positionWorld.div(1.3), N = normalWorldGeometry, k0 = abs(N).pow(vec3(4)), k = k0.div(k0.x.add(k0.y).add(k0.z)), X = at(p.color, w.zy, l), Y = at(p.color, w.xz, l), Z = at(p.color, w.xy, l), c = X.mul(k.x).add(Y.mul(k.y)).add(Z.mul(k.z));
  // Moss grows in cushions and leaves gaps: dark in its depths, yellowish on its tips, never one plain green.
  const fine = noise(positionWorld.xz.mul(4.3).add(positionWorld.y)), small = noise(positionWorld.xz.mul(19).add(positionWorld.y.mul(13))), tips = noise(positionWorld.xz.mul(61).add(positionWorld.y.mul(47)));
  const moss = smoothstep(0.5, 0.85, N.y.mul(0.62).add(fine.mul(0.42)).add(small.mul(0.3)).add(c.a.sub(0.5).mul(0.5)).sub(0.12)).mul(weather.moss), snow = smoothstep(0.3, 0.6, N.y.add(fine.mul(0.2))).mul(weather.snow);
  const green = mix(vec3(0.021, 0.026, 0.01), vec3(0.088, 0.082, 0.03), clamp(small.mul(0.5).add(tips.mul(0.65)).sub(0.08), 0, 1)).mul(mix(0.6, 1.2, c.a));
  m.colorNode = vec4(mix(mix(c.rgb.mul(mix(0.5, 1.1, c.a)).mul(n ? n.extra.z.mul(n.tint) : 1).mul(tint), green, moss), SNOW, snow), 1);
  m.color = new Color(0.16, 0.15, 0.13);
  m.userData.ground = 'gravel';
  return m;
}

/** White flowers strewn over cells of size 1: some cells have one, each at its own place. */
const daisies = wgslFn('fn plantDaisies(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let a = hash2(i * 3); let c = vec2f(0.2) + 0.6 * vec2f(hash2(i * 3 + 1), hash2(i * 3 + 2)); return step(0.72, a) * smoothstep(0.085, 0.05, distance(f, c)); }', [NOISE]);
export interface FloorSheets { litter: string; bare: string; green: string; wet: string; /** Metres one repeat covers. */ size?: number; /** Brightness of the litter. */ tint?: number; /** Colour of the scans, as multipliers. */ litters?: readonly [number, number, number]; greens?: readonly [number, number, number]; bares?: readonly [number, number, number]; wets?: readonly [number, number, number]; /** The fourth scan is only another ground, not wet. */ dry?: boolean; /** How ragged the edge of what is trodden is: 1 a forest path, 0 a kept walk. */ ragged?: number; /** What the lanes are: a kept walk with worn edges, or two wheel tracks with grass between them. Needs `lanes`. */ track?: 'walk' | 'ruts'; /** From laneMap(). */ lanes?: Texture; /** How much bare earth shows along the tracks, 0..1. */ worn?: number; /** Mown grass: stripes, clover, dry and worn spots, 1 = daisies as well. */ lawn?: number; /** Leaves that gather along the walks, 0..1. */ drift?: number; /** Waves run up this beach; still water at this height. */ sea?: number }
/**
 * The forest floor from four scans. `wear` holds: r trodden, g litter, b green, a wet. Where two meet, the higher bits of one
 * poke through the other; every scan is laid twice at different angles so its repeats never line up.
 */
export function floorMaterial(p: Palette, wear: Texture, area: { x0: number; z0: number; size: number }, s: FloorSheets): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }), w = positionWorld.xz, size = s.size ?? 2.1;
  const W = texture(wear, w.sub(vec2(area.x0, area.z0)).div(area.size)), far = positionView.z.negate();
  const steep = normalWorldGeometry, side = smoothstep(0.80, 0.62, steep.y), lie = mix(w, select(abs(steep.x).greaterThan(abs(steep.z)), vec2(positionWorld.y, w.y), vec2(w.x, positionWorld.y)), side.greaterThan(0.5).select(float(1), float(0))).toVar();
  const a1 = lie.div(size), a2 = vec2(lie.x.mul(0.819).sub(lie.y.mul(0.574)), lie.x.mul(0.574).add(lie.y.mul(0.819))).div(size * 1.47).add(0.37);
  const n1 = noise(w.mul(0.42)).toVar(), n2 = noise(w.mul(1.9).add(7)).toVar(), n3 = noise(w.mul(0.09).add(3)).toVar();
  const two = (id: string, k: any, tint?: readonly [number, number, number]) => { const l = float(p.layer(id)), c1 = at(p.color, a1, l), c2 = at(p.color, a2, l), t1 = at(p.normal, a1, l), t2 = at(p.normal, a2, l); const c = mix(c1, c2, k); return { c: tint ? vec4(c.rgb.mul(vec3(...tint)), c.a) : c, t: mix(t1, t2, k) }; };
  const k = smoothstep(0.32, 0.68, n1.mul(0.5).add(0.5)), A = two(s.litter, k, s.litters), B = two(s.bare, k, s.bares), C = two(s.green, k, s.greens), D = two(s.wet, k.oneMinus(), s.wets);
  // Shares of the four grounds, with their own relief deciding the borders.
  let trod: any = s.track === 'ruts' ? smoothstep(0.12, 0.95, W.r.add(n1.mul(0.14)).add(n2.mul(0.16)).add(noise(w.mul(5.3).add(17)).mul(0.12))) : smoothstep(0.35, 0.75, W.r.add(n2.mul(0.18 * (s.ragged ?? 1)))), earth: any = float(0), drift: any = float(0), wet: any = smoothstep(0.4, 0.8, W.a.add(n2.mul(0.15))), field: any = W.g;
  if (s.lanes) {
    // Metres from the lanes, frayed by noise from a hand's breadth down to a finger's.
    const L = texture(s.lanes, w.sub(vec2(area.x0, area.z0)).div(area.size)).mul(8).sub(4).toVar(), fine = noise(w.mul(5.3).add(17)).mul(0.055).add(noise(w.mul(14.1).add(3)).mul(0.035)), fray = n1.mul(0.09).add(n2.mul(0.085)).add(fine).toVar(), some = smoothstep(-0.45, 0.3, noise(w.mul(0.61).add(11))).toVar();
    if (s.track === 'walk') {
      const e = min(L.y, L.w).toVar(), out = e.add(n1.mul(0.035)).add(n2.mul(0.045)).add(fine.mul(1.25)).toVar();
      // Gravel gets thinner stone by stone, then trodden earth, then grass.
      trod = smoothstep(0.24, -0.22, out); earth = smoothstep(0.5, 0.12, abs(out.sub(0.2))).mul(some.mul(0.65).add(0.4));
      drift = smoothstep(1.25, 0.05, abs(e.add(0.02))).mul(smoothstep(-0.2, 0.42, noise(w.mul(0.9).add(23)).add(n2.mul(0.35)))).mul(s.drift ?? 0);
    } else {
      const rut = (side: any, e: any, wide: number, soft: number) => smoothstep(wide + soft, wide, abs(abs(side).sub(0.86)).add(n1.mul(0.03)).add(n2.mul(0.05)).add(fine.mul(1.3))).mul(smoothstep(1.6, 0.7, e));
      const off = smoothstep(-0.1, 0.9, min(L.y, L.w).add(n1.mul(0.25)).add(fray)); wet = wet.mul(off); field = field.mul(off); // crops end at the verge
      trod = max(trod, max(rut(L.x, L.y, 0.12, 0.26), rut(L.z, L.w, 0.12, 0.26))); earth = max(rut(L.x, L.y, 0.26, 0.45), rut(L.z, L.w, 0.26, 0.45)).mul(some.mul(0.5).add(0.45)).mul(s.worn ?? 1);
    }
  }
  const bald = s.lawn !== undefined ? smoothstep(0.46, 0.72, noise(w.mul(0.13).add(5)).add(n2.mul(0.16)).add(noise(w.mul(0.047).add(2)).mul(0.35))).toVar() : float(0); if (s.lawn !== undefined) earth = max(earth, bald.mul(0.75));
  const green = smoothstep(0.42, 0.72, W.b.add(n1.mul(0.22)).add(n2.mul(0.1)).sub(drift.mul(0.75)).sub(earth.mul(0.18)));
  const share = (v: any, h: any) => v.mul(1.4).add(h.mul(v.min(0.5)).mul(s.track === 'walk' ? 1.5 : s.lanes ? 1.2 : Math.min(1, (s.ragged ?? 1) + 0.15))).toVar();
  const sa = share(max(trod.oneMinus().mul(green.oneMinus()).mul(wet.oneMinus()), 0.12).mul(field.add(drift).mul(0.8).add(0.3)), A.c.a), sb = share(trod.mul(wet.oneMinus()), B.c.a.mul(s.lanes ? 1 : s.ragged ?? 1)), sc = share(green.mul(trod.oneMinus()).mul(wet.oneMinus()), C.c.a), sd = share(max(wet, earth.mul(trod.oneMinus())), D.c.a);
  const top = max(max(sa, sb), max(sc, sd)).sub(0.22), ka = sa.sub(top).max(0), kb = sb.sub(top).max(0), kc = sc.sub(top).max(0), kd = sd.sub(top).max(0), sum = ka.add(kb).add(kc).add(kd).max(1e-4);
  const blend = (x: string) => (A as any)[x].mul(ka).add((B as any)[x].mul(kb)).add((C as any)[x].mul(kc)).add((D as any)[x].mul(kd)).div(sum);
  if (s.lawn !== undefined) {
    // Mown in stripes that lean to and fro, clover and dry patches, clumps a hand wide. Daisies stand in the clover.
    const near = smoothstep(150, 25, far), band = smoothstep(-0.3, 0.3, sin(w.x.mul(0.42).add(w.y.mul(0.9)).mul(2.6).add(n3.mul(1.7)))).mul(2).sub(1), patchy = noise(w.mul(0.37).add(31)).add(n2.mul(0.22)), clover = smoothstep(0.22, 0.42, patchy).toVar(), dry = smoothstep(0.15, 0.62, noise(w.mul(0.17).add(9)).add(n1.mul(0.25)));
    const clump = noise(w.mul(3.1)).mul(0.13).add(noise(w.mul(8.3).add(4)).mul(0.13)).add(noise(w.mul(21)).mul(0.10)).mul(smoothstep(40, 6, far).mul(0.7).add(0.3));
    const daisy = s.lawn > 0 ? daisies(w.mul(6.2)).mul(clover.mul(0.8).add(0.12)).mul(smoothstep(16, 7, far)).mul(s.lawn) : float(0);
    C.c = vec4(mix(C.c.rgb.mul(mix(vec3(1), vec3(0.74, 0.92, 0.78), clover)).mul(mix(vec3(1), vec3(1.5, 1.12, 0.8), dry.mul(0.75))).mul(band.mul(0.085).mul(near).add(1).add(clump)), vec3(0.72, 0.72, 0.66), daisy), C.c.a);
  }
  const c = blend('c').toVar(), t = blend('t').toVar();
  const N = normalWorldGeometry, tone = n3.mul(0.16).add(n1.mul(0.10)).add(1);
  const snow = clamp(weather.snow.mul(1.35).add(n1.mul(0.12)).add(n2.mul(0.07)).sub(c.a.mul(0.32)).sub(W.r.mul(0.12)).sub(0.12), 0, 1).mul(smoothstep(0.3, 0.6, N.y)), cold = smoothstep(0.2, 0.5, snow).toVar();
  m.colorNode = vec4(mix(soften(c.rgb, 0.85).mul(mix(0.55, 1.12, c.a)).mul(tone).mul(s.tint ?? 1).mul(s.dry ? 1 : mix(1, 0.62, wet)), SNOW.mul(n2.mul(0.02).add(0.98)).mul(mix(1, 0.86, trod)), cold), 1);
  m.roughnessNode = mix(clamp(t.b.add(0.05), 0.35, 1), 0.8, cold).sub(s.dry ? 0 : wet.mul(0.35)).clamp(0.12, 1);
  m.normalNode = bump(t, mix(1.25, 0.35, cold).mul(smoothstep(60, 12, far).mul(0.7).add(0.3)));
  if (s.sea !== undefined) {
    const up = positionWorld.y.sub(s.sea).toVar(), run = swash(w, up), dry = m.colorNode as any, wetter = run.wet.mul(0.52).oneMinus();
    m.colorNode = vec4(mix(dry.rgb.mul(wetter), vec3(0.72, 0.74, 0.74), run.foam), 1);
    m.roughnessNode = mix(mix(m.roughnessNode as any, 0.3, run.wet), 0.08, run.film).add(run.foam.mul(0.6)).clamp(0.08, 1);
    m.normalNode = bump(t, mix(1.25, 0.1, run.film.max(run.wet.mul(0.6))));
  }
  m.color = new Color(0.085, 0.062, 0.04); m.userData.anywhere = true; // it asks nothing but where in the world a point is: a bank that somebody lays on this ground can be painted with it as well
  return m;
}

const PERIOD = 7.4; // seconds; two waves arrive in that time
const arrive = (x: any) => noise(vec2(x.div(31), 2.5)).mul(0.45);
/** Net of foam left on water or sand. */
const lace = (q: any) => smoothstep(0.16, 0.02, abs(noise(q.mul(1.15).add(noise(q.mul(0.5)).mul(1.4))))).mul(smoothstep(-0.5, 0.35, noise(q.mul(0.31).add(5))));
/** Waves running up a flat beach, `up` metres above the still sea: the white front, the film of water behind it, and the sand they darken. */
function swash(w: any, up: any): { foam: any; film: any; wet: any } {
  const one = (k: number) => {
    const t = wind.now.div(PERIOD).add(k * 0.5).add(arrive(w.x)), ph = fract(t), reach = noise(vec2(w.x.div(6.5).add(floor(t).mul(3.7)), k)).mul(0.04).add(0.10), level = select(ph.lessThan(0.28), sin(ph.mul(5.61)), smoothstep(1, 0.28, ph)).mul(reach).sub(0.015), under = smoothstep(level, level.sub(0.004), up);
    return { film: under, foam: under.mul(smoothstep(level.sub(0.022), level.sub(0.006), up).mul(smoothstep(0.75, 0.3, ph)).add(lace(w.mul(1.3).add(floor(t).mul(7))).mul(smoothstep(0.95, 0.35, ph)).mul(0.75))) };
  };
  const a = one(0), b = one(1);
  return { foam: max(a.foam, b.foam).clamp(0, 1), film: max(a.film, b.film), wet: smoothstep(0.2, 0.09, up.add(noise(w.div(3.1)).mul(0.015))) };
}
/** Metres the swell stands above the still water, `off` metres out from its edge: what `seaMaterial` draws, for whoever has to know whether a lens is under it. */
export function swell(off: number, x: number, t: number): number {
  const o = Math.max(0, off), at = noise2(x / 31, 2.5) * 0.45, ph = Math.log(o * 0.25 + 5) * 4 - 6.438 + (t * 2) / PERIOD + at * 2, s = (a: number, b: number) => smooth(a, b, off);
  return (Math.cos(ph * 6.2832) * 0.5 + 0.5) ** 3 * s(0.5, 10) * (s(110, 28) * 0.8 + 0.2) * (noise2(x / 19, t / 9) * 0.3 + 0.8) * 0.36;
}
/** Green murk round a lens that is under water: lighter towards the surface, nothing to be seen beyond an arm's length. */
export function murkMaterial(sky: GPUTexture): Material {
  const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 1, color: 0x000000 }), up = positionGeometry.y.toVarying(), p = positionGeometry.xz.toVarying(), S = texture(wrapTexture(sky)), light = varying([0.05, 0.3, 0.55, 0.8].map((a) => S.sample(vec2(a, 0.2)).level(0).rgb).reduce((a: any, b: any) => a.add(b)).div(4)), t = wind.now;
  const play = noise(p.mul(2.6).add(vec2(t.mul(0.35), t.mul(-0.22)))).mul(0.5).add(noise(p.mul(6.1).sub(t.mul(0.4))).mul(0.3));
  m.emissiveNode = dot(light, vec3(0.3, 0.6, 0.1)).mul(vec3(0.075, 0.2, 0.165)).mul(smoothstep(-1, 1, up).pow(1.6).mul(1.5).add(0.1)).mul(play.mul(smoothstep(-0.3, 0.8, up)).mul(0.7).add(1)); m.colorNode = vec4(0, 0, 0, 1); m.opacityNode = mix(float(1), float(0.95), smoothstep(0.5, 1, up));
  return m;
}
/** The sea at a beach: a low swell that steepens, breaks and leaves foam. Its mesh carries `off`, metres from the still water's edge. */
export function seaMaterial(): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0, color: 0x0b1c20 }), off = attribute('off', 'float'), far = off.toVarying(), at = positionWorld.xz;
  const phase = (o: any, x: any, t: any) => log(o.max(0).mul(0.25).add(5)).mul(4).sub(6.438).add(t.mul(2 / PERIOD)).add(arrive(x).mul(2));
  const height = (o: any, x: any, t: any) => cos(phase(o, x, t).mul(6.2832)).mul(0.5).add(0.5).pow(3).mul(smoothstep(0.5, 10, o)).mul(smoothstep(110, 28, o).mul(0.8).add(0.2)).mul(noise(vec2(x.div(19), t.div(9))).mul(0.3).add(0.8)).mul(0.36);
  m.positionNode = Fn(() => { const p = positionGeometry, up = (t: any) => p.add(vec3(0, height(off, p.x, t), 0)); positionPrevious.assign(up(wind.before)); return up(wind.now); })();
  const t = wind.now, h = (p: any) => noise(vec2(p.x.mul(1.2), p.y.mul(0.54).add(t.mul(0.6)))).mul(0.5).add(noise(vec2(p.x.mul(2.96).add(t.mul(0.4)), p.y.mul(1.9).add(t.mul(1.1)))).mul(0.3)), e = 0.09, calm = smoothstep(260, 30, positionView.z.negate()).mul(0.75).add(0.25);
  const ripple = vec2(h(at.add(vec2(e, 0))).sub(h(at)), h(at.add(vec2(0, e))).sub(h(at))).div(e).mul(0.055).mul(calm), slope = height(far.add(0.35), at.x, t).sub(height(far.sub(0.35), at.x, t)).div(0.7);
  m.normalNode = transformNormalToView(normalize(vec3(ripple.x.negate(), 1, ripple.y.add(slope).negate())));
  const ph = phase(far, at.x, t), since = fract(ph), n = floor(ph.add(0.5)), breaks = smoothstep(0.5, 3, far).mul(smoothstep(24, 11, far)).mul(smoothstep(-0.35, 0.15, noise(vec2(at.x.div(11).add(n.mul(5.3)), n)))), front = smoothstep(0.80, 0.95, max(since, since.oneMinus())).mul(noise(at.mul(2.3)).mul(0.35).add(0.75)), trail = smoothstep(0.55, 0.02, since).mul(lace(at)).mul(0.8);
  const foam = breaks.mul(max(front, trail)).add(smoothstep(1.6, 0.2, far).mul(lace(at.mul(1.4))).mul(0.6)).clamp(0, 1).toVar();
  // Shallow water shows the sand below it.
  m.colorNode = vec4(mix(mix(vec3(0.15, 0.125, 0.085), vec3(0.0033, 0.0116, 0.0144), exp(far.max(0).mul(-0.28)).oneMinus()), vec3(0.72, 0.75, 0.76), foam), 1);
  m.roughnessNode = foam.mul(0.7).add(0.1);
  m.userData.ground = 'water';
  return m;
}

/** Still or slowly running water: dark, clear, shining; the lit world is mirrored in it. */
export function waterMaterial(o: { speed?: number; rough?: number; color?: number } = {}): Material {
  const m = new MeshStandardNodeMaterial({ roughness: o.rough ?? 0.07, metalness: 0, color: o.color ?? 0x14130c }), t = uniform(0).onFrameUpdate((f: any) => f.time), q = uv(), s = o.speed ?? 0.35;
  const h = (p: any) => noise(vec2(p.x.mul(3.1), p.y.mul(1.4).sub(t.mul(s * 1.7)))).mul(0.5).add(noise(vec2(p.x.mul(7.7).add(t.mul(0.4)), p.y.mul(4.9).sub(t.mul(s * 3.1)))).mul(0.3));
  const e = 0.03, d = vec2(h(q.add(vec2(e, 0))).sub(h(q)), h(q.add(vec2(0, e))).sub(h(q))).div(e).mul(0.022);
  m.normalNode = normalMap(vec3(d.negate().mul(0.5).add(0.5), 1));
  m.userData.ground = 'water';
  return m;
}
