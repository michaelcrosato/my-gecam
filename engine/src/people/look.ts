import { type Material, MeshStandardMaterial, MeshStandardNodeMaterial, type Texture, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Random } from '../core/random.ts';
import { forAll, ofThing } from '../render/still-draws.ts';

const { abs, attribute, cameraPosition, cross, dFdx, dFdy, dot, float, fract, length, materialReference, min, mix, modelWorldMatrixInverse, normalize, normalLocal, normalView, normalViewGeometry, positionLocal, positionView, screenCoordinate, sign, smoothstep, step: edge, uniform, vec2, vec3, vec4 } = TSL as any;

/** What a person wears today: tint (rgb) and how much of the cloth's own colour stays (a), for top, trousers and shoes. */
export type Dye = [Vector4, Vector4, Vector4];
export const PLAIN: Dye = [new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1)];
const dyeOf = [0, 1, 2].map((k) => ofThing(uniform(new Vector4(1, 1, 1, 1)).onObjectUpdate(({ object }: any, self: any) => { self.value.copy((object.userData.dye ?? PLAIN)[k]); }), 'dye'));
/** Hair colour: tint and how much of the original stays. */
const hairDye = ofThing(uniform(new Vector4(1, 1, 1, 1)).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.hair ?? PLAIN[0]); }), 'hair');
const LUMA = vec3(0.2126, 0.7152, 0.0722), shade = () => attribute('color', 'vec4').rgb;
/**
 * three.js tells shaders apart by the nodes they are made of. So everybody wears the same nodes, put together once: what differs, pictures and dyes, is asked of the material and of the
 * object. With nodes of his own everybody would have his shaders put together for himself, 5 to 10 ms each, and the texts would all be the same in the end.
 */
const once = <T>(make: () => T): (() => T) => { let made: T | undefined; return () => (made ??= make()); }, photo = () => materialReference('map', 'texture') as any;
const clothColor = once(() => {
  const c = photo().rgb, code = (materialReference('roughnessMap', 'texture') as any).r.mul(3), at = (k: number) => edge(k - 0.5, code).mul(edge(code, k + 0.5));
  const d = vec4(1, 1, 1, 1).mul(edge(code, 0.5)).add(dyeOf[0].mul(at(1))).add(dyeOf[1].mul(at(2))).add(dyeOf[2].mul(edge(2.5, code)));
  return vec4(mix(vec3(dot(c, LUMA)), c, d.a).mul(d.rgb).mul(shade()), 1);
}), shadedColor = once(() => vec4(photo().rgb.mul(shade()), 1)), hideColor = once(() => vec4(photo().rgb.mul(shade()).mul(1.15), 1));

export interface Maps { color: Texture; normal?: Texture | null; orm?: Texture | null }
/** Cloth: the garment's own dye, soft sheen towards the edges, folds a little deeper than photographed. */
export function cloth(m: Maps, sheen = 0.55): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map: m.color, ...(m.normal && { normalMap: m.normal }), roughnessMap: m.orm, metalnessMap: m.orm, roughness: 1, metalness: 1 } as any);
  x.normalScale.setScalar(1.35);
  x.colorNode = clothColor(); x.userData.surface = { sheen };
  return x;
}
/** Skin: lit softly past the shadow line by the engine, with reddish folds baked in. */
export function skin(m: Maps): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map: m.color, ...(m.normal && { normalMap: m.normal }), roughnessMap: m.orm, roughness: 1, metalness: 0 } as any);
  x.colorNode = shadedColor(); x.userData.surface = { skin: true };
  return x;
}
/** The wet ball of the eye, in the shade of its lids. */
export function eye(m: Maps, glint = 0): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map: m.color, roughness: 0.2, metalness: 0 } as any);
  x.colorNode = shadedColor();
  if (glint) x.userData.surface = { retro: glint }; // eyes of the night throw a lamp's light straight back
  return x;
}
/** Strands on cards. The edge dissolves into noise that changes with every picture; the camera's own blur turns it into hair. */
const tick = forAll(0);
export const nextGrain = (n: number): void => { tick.value = n % 64; };
/** Even noise over the picture, another one in every picture; the same that people made of blobs are dissolved with. */
export const grain = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(tick.mul(5.588238)), vec2(0.06711056, 0.00583715)))));
const thinning = once(() => mix(float(0.22), float(0.62), grain)), hairNodes = once(() => {
  // Light and dark hairs also lean to either side, so that a highlight breaks up into strands instead of lying on them like varnish.
  const t = photo(), h = dot(t.rgb, LUMA).add(0.012).log().mul(0.0016), px = dFdx(positionView), py = dFdy(positionView), n = normalView, rx = cross(py, n), ry = cross(n, px), det = dot(px, rx), lean = rx.mul(dFdx(h)).add(ry.mul(dFdy(h))).mul(sign(det)), tilt = lean.div(abs(det).add(1e-9)), much = length(tilt);
  return { colorNode: vec4(mix(vec3(dot(t.rgb, LUMA)), t.rgb, hairDye.a).mul(hairDye.rgb).mul(shade()), t.a), alphaTestNode: thinning(), normalNode: normalize(n.sub(tilt.mul(min(float(1), float(0.9).div(much.add(1e-4)))))), roughnessNode: float(0.74) };
});
export function hair(m: Maps): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map: m.color, roughness: 0.55, metalness: 0, side: 2 } as any); Object.assign(x, hairNodes()); x.alphaTest = 0.4;
  x.userData.cover = 0.75; x.userData.surface = { thin: 0.25 };
  return x;
}
/** Light that falls straight into a pelt is lost between the hairs: what faces the lens is nearly black, locks that turn away from it are lighter. That is what makes fur look like fur in a lamp held next to the lens. */
const open = (n: any) => mix(float(0.3), float(1.15), smoothstep(0.03, 0.55, float(1).sub(abs(dot(n, normalize(positionView))))));
const furNodes = once(() => { const t = photo(), n = normalize(normalViewGeometry); return { colorNode: vec4(mix(vec3(dot(t.rgb, LUMA)), t.rgb, hairDye.a).mul(hairDye.rgb).mul(shade()).mul(open(n)).mul(3.1), t.a), alphaTestNode: thinning(), normalNode: n }; });
/** A dark pelt. What little it gives back has the colour of its strands (hence the metal: anything else gleams white), and a lock is lit like the body it grows on, whichever side of it one sees. */
export function fur(map: Texture): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map, roughness: 1, metalness: 0.8, side: 2 } as any); Object.assign(x, furNodes()); x.alphaTest = 0.4; x.userData.cover = 0.9; return x;
}
/** The hide below, and the bare face and hands: dark leather. */
export function hide(m: Maps): MeshStandardNodeMaterial {
  const x = new MeshStandardNodeMaterial({ map: m.color, ...(m.normal && { normalMap: m.normal }), roughness: 1, metalness: 0.6 } as any);
  x.colorNode = hideColor(); return x;
}
const kinds = new Map<boolean, MeshStandardMaterial[]>();
/**
 * What people made of blobs are made of, part by part (PART in render/blobs.ts). Their colours and how rough they are the blobs bring along; light still needs to know what is
 * skin, cloth or hair. One set for everybody. `hidden`: heads and headgear carry the mark by which the recorder finds a face that television would hide.
 */
export function blobLooks(hidden: boolean): readonly MeshStandardMaterial[] {
  let l = kinds.get(hidden); if (l) return l; const head = hidden ? { face: true } : {}, of = (name: string, surface: object): MeshStandardMaterial => { const m = new MeshStandardMaterial({ roughness: 0.7 }); m.name = `blobs ${name}`; Object.assign(m.userData, { surface, soft: true, fuzzy: true, keep: true, ground: 'flesh' }); return m; };
  const flesh = of('skin', { skin: true }), face = of('face', { skin: true, ...head }); l = [of('cloth', { sheen: 0.55 }), face, of('hair', { thin: 0.25, ...head }), of('mouth', { ...head }), face, flesh, flesh, of('shoes', {})]; kinds.set(hidden, l); return l;
}
const behind = once(() => { const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz; return positionLocal.add(normalize(positionLocal.sub(eye)).mul(0.02)).sub(normalLocal.mul(0.006)); });
/** What shows in a gap between blobs: the plain body in the same clothes, pushed away from the lens, so that it lies just behind them, and a little slimmer, so that it never looks out beside them. */
export function lining(m: Maps): MeshStandardNodeMaterial {
  const x = cloth(m); x.positionNode = behind(); x.name = 'blobs lining'; Object.assign(x.userData, { soft: true, fuzzy: true, ground: 'flesh' }); return x;
}
const bare = new WeakMap<Material, Material>();
/** The material of a head, eyes, hair or glasses as `masked` wants it: with the mark by which the recorder finds a face to hide, as the library makes them, or the same without it. */
export function faceLook<T extends Material>(m: T, masked: boolean): T { if (masked) return m; let b = bare.get(m) as T | undefined; if (!b) { b = m.clone() as T; delete b.userData.gid; b.userData.surface = { ...m.userData.surface, face: false }; bare.set(m, b); } return b; }
export function glasses(m: Maps): MeshStandardNodeMaterial { const x = new MeshStandardNodeMaterial({ map: m.color, roughness: 0.25, metalness: 0.2, side: 2, alphaTest: 0.4 } as any); x.userData.cover = 0.3; return x; }

/** Stands in for a person where only rays look: mirrors, shadows, bounced light. Never drawn. */
export function forRays(map: Texture | null, o: { skin?: boolean; cut?: number; color?: [number, number, number] } = {}): MeshStandardMaterial {
  const x = new MeshStandardMaterial({ map, roughness: 0.8 });
  if (o.color) x.color.setRGB(...o.color);
  if (o.cut) { x.alphaTest = 0.4; x.userData.cover = o.cut; }
  if (o.skin) x.userData.surface = { skin: true };
  x.visible = false;
  return x;
}

// ------------------------------------------------------------------------------------------------ what people wore
type Tone = [string, number]; // colour, how much of the cloth's own colour stays
/** Tops, trousers and shoes as they were sold between 1980 and 1999: mostly muted and a little faded, now and then one loud thing. */
const TOPS: Tone[] = [['#6d5b52', 0.25], ['#4d5a68', 0.25], ['#59614f', 0.2], ['#a89f8b', 0.15], ['#7a6a55', 0.2], ['#3a414d', 0.15], ['#85857f', 0.1], ['#bcb7a8', 0.1], ['#4d443c', 0.2], ['#3b3b3d', 0.1], ['#74504b', 0.25], ['#5b6d78', 0.2]];
const LOUD: Tone[] = [['#7d4741', 0.3], ['#47686a', 0.2], ['#8a7748', 0.25], ['#5f5268', 0.2], ['#4e6a53', 0.2], ['#8b6244', 0.25], ['#465f86', 0.25], ['#7a5060', 0.2]];
const TROUSERS: Tone[] = [['#55616f', 0.3], ['#3a4350', 0.3], ['#7d8792', 0.3], ['#2f2f31', 0.2], ['#857a68', 0.2], ['#585047', 0.2], ['#686966', 0.2], ['#454b44', 0.2]];
const SHOES: Tone[] = [['#2a2522', 0.3], ['#544438', 0.3], ['#8d8a84', 0.2], ['#1d1d20', 0.3]];
const SUITS: Tone[] = [['#36383c', 0.3], ['#2c313b', 0.3], ['#4a443c', 0.3], ['#575859', 0.3], ['#23211f', 0.4], ['#5a544b', 0.3]];
const TEAMS: Tone[] = [['#96322f', 0.2], ['#30477a', 0.2], ['#b5a248', 0.2], ['#cfcdc3', 0.2], ['#35634c', 0.2], ['#a85f36', 0.2]];
const linear = (hex: string): [number, number, number] => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** The tint that brings a cloth of a mean colour to a tone, keeping its pattern. Dark cloth cannot become white, nor white black. */
function towards(tone: Tone, mean: readonly number[] | null, r: Random | null): Vector4 { // without chance: as it comes out on the whole
  if (!mean) return new Vector4(1, 1, 1, 1);
  const c = linear(tone[0]), from = Math.max(0.012, lum(mean)), fade = r ? r.range(0.85, 1.15) : 1, k = tone[1], l = lum(c);
  const want = Math.min(Math.max(l, from * 0.22), from * 3.2) * fade, g = want / l; // brightness the cloth can reach
  return new Vector4(...(c.map((v, i) => Math.min(6, (v * g) / Math.max(0.01, from + (mean[i] - from) * k))) as [number, number, number]), k);
}
/** The mean colour of a cloth in a dye. */
export const worn = (mean: readonly number[], d: Vector4): [number, number, number] => { const l = lum(mean); return [d.x * (l + (mean[0]! - l) * d.w), d.y * (l + (mean[1]! - l) * d.w), d.z * (l + (mean[2]! - l) * d.w)]; };
/**
 * Would this cloth pass for bare skin where a torch falls on it from close by? Its light is warm and burns out what it shows: salmon, tan and brown look like skin there, wine red turns into salmon, and white, grey,
 * charcoal and even blue-grey turn into cream. What keeps its colour has about half as much red as green, or less; at the legs less red than green is enough. Linear, 0..1.
 */
export function likeSkin([r, g]: readonly number[], legs = false): boolean { return r! > g! * (legs ? 0.94 : 0.52); }
/** What people wear instead. Tops: dark green, fir green, bottle green, petrol, teal, steel blue, navy, blue. Trousers: jeans, dark jeans, navy, midnight blue. */
const NOT_SKIN: readonly Tone[][] = [[['#35503f', 0.1], ['#2f4a3a', 0.1], ['#264d3b', 0.1], ['#355553', 0.1], ['#3c5f5c', 0.1], ['#3b5a6b', 0.1], ['#1f3a5c', 0.1], ['#2f5c94', 0.1]], [['#55616f', 0.2], ['#3a4350', 0.2], ['#2b3444', 0.2], ['#1f2937', 0.2]]];
/** Those tops in families, by which one tells people apart: in the light of a torch two dark greens are one colour. */
export const KIN: readonly number[] = [0, 0, 0, 1, 1, 2, 3, 4];
/** Somebody who is there already: which of those tops his own comes nearest to, and how many metres off he is. */
export interface Near { readonly tone: number; readonly far: number }
/** Which of those tops a colour comes nearest to: by its hue, and among the blue ones by how bright it is. Linear, 0..1. */
export function toneOf(c: readonly number[]): number {
  let best = 0, least = Infinity; NOT_SKIN[0]!.forEach(([hex], i) => { const t = linear(hex), d = 2 * Math.abs(Math.log((Math.max(1e-3, c[2]!) * t[1]) / (Math.max(1e-3, c[1]!) * t[2]))) + 0.5 * Math.abs(Math.log(Math.max(1e-3, lum(c)) / lum(t))); if (d < least) { least = d; best = i; } }); return best;
}
/** Seeded clothes for one body. The first of a kind keeps the clothes it was photographed in. `notSkin`: no top and no trousers that a torch turns into bare skin, whatever was drawn or photographed; what is worn under or over them goes with the top (`inOnePiece`). There are
 * few such colours, so nobody takes one that somebody `near` him wears as long as there are others, or five strangers look like one club. */
export function dress(wear: string, info: { mean?: (number[] | null)[]; suit?: boolean } | null, r: Random, original: boolean, notSkin = false, near: readonly Near[] = []): Dye {
  const d = drawn(wear, info, r, original), mean = info?.mean ?? []; if (!notSkin || wear === 'uniform') return d;
  // How much of a colour there is about him: everybody who wears it or nearly it counts, and the more the nearer he stands. A colour is what comes out on this cloth: on a dark one a clear blue is no more than steel blue.
  const about = (t: number): number => near.reduce((sum, q) => sum + (KIN[q.tone] === KIN[t] ? Math.exp(-q.far / 6) * (q.tone === t ? 1.1 : 1) : 0), 0), comes = (i: number): number => toneOf(worn(mean[0]!, towards(NOT_SKIN[0]![i]!, mean[0]!, null)));
  const suit = d[0].equals(d[1]); for (const k of [0, 1]) { // the big man who always wears his one dark coat ('none') has it dyed in one piece: nearly black cloth shows little but the warm gleam of the lamp. Creatures wear nothing
    const m = mean[k], bad = (): boolean => likeSkin(worn(m!, d[k]!), k === 1); if (!m || !(bad() || (!k && about(toneOf(worn(m, d[0]))) > 0.13 /* twelve metres off */))) continue;
    const order = r.shuffle([...NOT_SKIN[k]!.keys()]); if (!k) { const much = order.map((_, i) => about(comes(i))); order.sort((a, b) => much[a]! - much[b]!); } for (const i of order) { d[k] = towards(NOT_SKIN[k]![i]!, m, r); if (!bad()) break; } if (suit) d[1 - k] = d[k]!.clone(); // light cloth does not get black
  }
  return d;
}
function drawn(wear: string, info: { mean?: (number[] | null)[]; suit?: boolean } | null, r: Random, original: boolean): Dye {
  const mean = info?.mean ?? [null, null, null], soft = (k: number) => { const f = r.range(1 - k, 1 + k * 0.6); return new Vector4(f * r.range(0.97, 1.03), f, f * r.range(0.96, 1.02), r.range(0.86, 1)); };
  if (wear === 'none') return [new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1)];
  if (original || wear === 'uniform') { const a = soft(0.1); return [a, info?.suit ? a.clone() : soft(0.1), soft(0.12)]; }
  if (wear === 'team') { const a = towards(r.pick(TEAMS), mean[0], r); return [a, a.clone(), towards(['#26262a', 0.3], mean[2], r)]; }
  if (wear === 'suit' || info?.suit) { const a = towards(r.pick(SUITS), mean[0], r); return [a, a.clone(), soft(0.15)]; }
  if (wear === 'work') { const a = towards(r.pick<Tone>([['#40506a', 0.3], ['#545c4d', 0.25], ['#5f5a50', 0.25], ['#65503f', 0.25], ['#3f444a', 0.25]]), mean[0], r); return [a, r.chance(0.7) ? a.clone() : towards(r.pick(TROUSERS), mean[1], r), soft(0.2)]; }
  return [r.chance(0.85) ? towards(r.pick(r.chance(0.22) ? LOUD : TOPS), mean[0], r) : soft(0.15), r.chance(0.75) ? towards(r.pick(TROUSERS), mean[1], r) : soft(0.2), r.chance(0.5) ? towards(r.pick(SHOES), mean[2], r) : soft(0.2)];
}
export type AnyMaterial = Material;
