import { Box3, BufferAttribute, BufferGeometry, BoxGeometry, ClampToEdgeWrapping, Color, DataTexture, FloatType, LinearFilter, type Material, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, NearestFilter, Object3D, PlaneGeometry, RGBAFormat, Quaternion, RedFormat, Sphere, SphereGeometry, UnsignedByteType, Vector2, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Area, Built, Game, Place, Surface } from '../../contract.ts';
import { fail, options } from '../../core/errors.ts';
import { tells } from '../../core/link.ts';
import { presentOf, sightsOf } from '../../core/seats.ts';
import { type Basin, Swimming } from '../../people/swimming.ts';
import { forAll } from '../../render/still-draws.ts';
import { murkMaterial, noise } from './materials.ts';
import { clamp, smooth } from './noise.ts';
import { abide, drawn, drops, settle } from './presence.ts';
import { sharpOf, sizesOf, Water, WAVES_WGSL } from './waves.ts';

const { abs, cameraPosition, dot, exp2, float, floor, Fn, fract, length, log2, max, min, mix, normalize, positionGeometry, positionPrevious, positionWorld, sin, smoothstep, step, texture, transformNormalToView, vec2, vec3, vec4, wgslFn } = TSL as any;

/** How the water itself looks: what light comes back out of it, and what shows through a thin crest. */
const COLORS = { ocean: [0x04161a, 0x1d5a55], coast: [0x0a2422, 0x2f7a68], tropic: [0x06494f, 0x38b8a8], river: [0x2a2114, 0x5c4a2c], harbour: [0x0b1a17, 0x24483c] } as const;
export interface SeaOptions {
  /**
   * How high the waves are in metres, as sailors give it, the mean of the highest third: 0.1 a harbour, 0.5 a fine day, 1.2 a small boat has work to do, 2.5 rough, 5 a storm. Left out it goes by the weather, and follows when that turns.
   * It may change at any time: `sea.waves = 3` takes about a minute to build up.
   */
  waves?: number;
  /** Long, slow waves from far away below them, metres. Default 0.3 of a metre, none in a basin. */ swell?: number;
  /** Where to the waves run: degrees clockwise from north. Default: with the wind. */ toward?: number;
  /** Metres of water. Default 40. */ depth?: number;
  /** Height of the still water. Default 0. */ level?: number;
  /** Only here: a dock, a lake with straight banks, the tank of a film studio. Without it the water goes to the horizon on all sides. A rectangle; of a round pond the banks hide the corners. */ area?: { from: [number, number]; to: [number, number] };
  /** Where it is quieter: behind a mole, in a bay. `to`: how much of the waves is left there, 0..1, default 0.2. */ lee?: readonly { at: Place; radius: number; to?: number }[];
  /** Metres from crest to crest of the highest waves. By itself what the wind makes of that height: 40 for 1.5 m. A wave machine makes short, steep ones: 11 for 1 m. */ length?: number;
  /** In a basin: from how many metres on before its walls the waves lie down. By itself a fifth of its narrower side, 3.4 at most. */ calm?: number;
  color?: keyof typeof COLORS;
}
export interface FloatOptions {
  /** How many metres its origin lies under the water. Default: a third of its height for what stands on its origin, a crate, a drum; 0 for what reaches down below it, a buoy of the library, a box of your own. */ draft?: number;
  /** How well it rights itself: 0 lies on the water like a plank, 1 stands like a buoy with a weight below. Default 0.3. */ upright?: number;
  /** A chain holds it where it is. Default true for what stands, false for what lies. */ held?: boolean;
}
/** A hull that lies in the water: no water shows inside of it, and nobody in it swims. */
export interface Hull { readonly object: Object3D; /** Half its width at the water line, 0 where only the bow or the stern leans out over it. */ readonly outline: Float32Array; /** Its lowest rail. */ readonly top: number; /** From bow to stern in 48 even steps, three numbers each: half its width at the water line, half its width at the rail, and how high the rail lies. */ readonly skin: Float32Array; readonly from: number; readonly to: number; readonly draft: number; /** It has gone down, or lies on its side: water stands in it as everywhere. */ full?: boolean }
export interface Sea extends Built {
  /** How high the waves are to be: set it, and they grow or lie down within a minute. */ waves: number; /** How high they are at this moment, on their way there. */ readonly wavesNow: number;
  /** Height of the water at a place, waves included. */ height(x: number, z: number): number;
  /** Lets something drift there: a buoy, a crate, a hat. What is not in the world yet comes into it, solid, and carries whoever climbs onto it. A hull pushes it aside, unless it is nearly as large as the boat. */ float<T extends Object3D>(object: T, o?: FloatOptions): T;
  /** Is this place under water now? Not inside of a boat, and not in a cellar, a tunnel or a room below it. */ wet(at: Vector3): boolean;
  /** Is somebody swimming in it, the player or one of your people? */ swims(who: { readonly position: Vector3 }): boolean;
}

/** How far apart the points of an even net over a basin lie. So many points and no more: over a large one they would lie too far apart for the short waves, and boats beside the lens lay higher or lower than the water one sees. Then it gets the net of the open sea, and ends at its walls. */
const cellOf = (low: boolean, a: { x0: number; x1: number; z0: number; z1: number }): number => Math.max(0.25, Math.max(a.x1 - a.x0, a.z1 - a.z0) / (low ? 90 : 180)), COARSE = 0.6;
/** Rings of points round the lens, closer than a hand's breadth there and hundreds of metres far out; or an even net over a basin. */
function net(low: boolean, area: { x0: number; x1: number; z0: number; z1: number } | null): BufferGeometry {
  const P: number[] = [], I: number[] = [], C: number[] = [];
  if (area) {
    const w = area.x1 - area.x0, h = area.z1 - area.z0, cell = cellOf(low, area), nx = Math.ceil(w / cell), nz = Math.ceil(h / cell);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { P.push(area.x0 + (w * i) / nx, 0, area.z0 + (h * j) / nz); C.push(cell); if (i && j) { const a = (j - 1) * (nx + 1) + i - 1, b = a + nx + 1; I.push(a, b, b + 1, a, b + 1, a + 1); } }
  } else {
    const n = low ? 96 : 176, grow = 1 + 6.6 / n; let r = 0.35, rows = 0; P.push(0, 0, 0); C.push(0.1);
    for (; r < 14000; r *= grow, rows++) for (let i = 0; i < n; i++) { const a = ((i + (rows & 1) * 0.5) / n) * Math.PI * 2; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); C.push(r * (grow - 1)); const q = (i + 1) % n, o = 1 + (rows - 1) * n, t = 1 + rows * n; if (!rows) I.push(0, t + q, t + i); else if (rows & 1) I.push(o + i, o + q, t + i, o + q, t + q, t + i); else I.push(o + i, t + q, t + i, o + i, o + q, t + q); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: P.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('cell', new BufferAttribute(Float32Array.from(C), 1)); g.setIndex(I); return g;
}

/** White water that something has left: drops of foam that spread, thin out and drift. They are painted into a small picture of the water round the lens, which the sea is painted with. */
class Foam {
  static readonly N = 384; static readonly CELL = 0.5;
  readonly map: DataTexture; readonly corner = forAll(new Vector2(0, 0)); private bytes = new Uint8Array(Foam.N ** 2); private sum = new Float32Array(Foam.N ** 2);
  private readonly drops: { x: number; z: number; vx: number; vz: number; r: number; grows: number; age: number; life: number; much: number }[] = []; private bare = true;
  constructor() { const t = (this.map = new DataTexture(this.bytes, Foam.N, Foam.N, RedFormat, UnsignedByteType)); t.magFilter = t.minFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true; }
  add(x: number, z: number, o: { vx?: number; vz?: number; r: number; grows?: number; life: number; much: number }): void { if (this.drops.length > 1400) this.drops.shift(); this.drops.push({ x, z, vx: 0, vz: 0, grows: 0.25, age: 0, ...o }); }
  step(dt: number): void { const d = this.drops; let n = 0; for (const q of d) { q.age += dt; if (q.age >= q.life) continue; q.x += q.vx * dt; q.z += q.vz * dt; const k = Math.exp(-dt * 1.1); q.vx *= k; q.vz *= k; q.r += q.grows * dt; q.grows *= Math.exp(-dt * 0.25); d[n++] = q; } d.length = n; }
  /** Paints them anew for a lens at `x`, `z`. */
  frame(x: number, z: number): void {
    if (!this.drops.length && this.bare) return; const { N, CELL } = Foam, { sum, bytes } = this, cx = Math.round(x / CELL) - N / 2, cz = Math.round(z / CELL) - N / 2; this.corner.value.set(cx * CELL, cz * CELL); sum.fill(0); this.bare = !this.drops.length;
    for (const q of this.drops) {
      const u = q.x / CELL - cx, v = q.z / CELL - cz, r = q.r / CELL; if (u < -r || v < -r || u > N + r || v > N + r) continue; const much = q.much * (1 - q.age / q.life) ** 1.4 * Math.min(1, q.age * 6 + 0.4), i0 = Math.max(1, Math.floor(u - r)), i1 = Math.min(N - 2, Math.ceil(u + r)), j0 = Math.max(1, Math.floor(v - r)), j1 = Math.min(N - 2, Math.ceil(v + r));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = ((i + 0.5 - u) ** 2 + (j + 0.5 - v) ** 2) / (r * r); if (d < 1) sum[j * N + i]! += much * (1 - d) * (1 - d); }
    }
    for (let i = 0; i < sum.length; i++) { const s = sum[i]!; bytes[i] = s <= 0 ? 0 : (1 - Math.exp(-s * 1.25)) * 215; } /* however much comes together, it stays a net with water between */ this.map.needsUpdate = true;
  }
}

/** At most so many hulls keep the water out in one picture: those nearest to the lens. */
const HULLS = 6, ALONG = 48;
class Look {
  readonly size = Array.from({ length: 5 }, () => forAll(new Vector4())); readonly now = forAll(0); readonly before = forAll(0); readonly toward = forAll(new Vector2(0, -1)); readonly level = forAll(0); readonly wind = forAll(5); readonly rough = forAll(0.2); readonly sharp = forAll(1); /** How white it is, 0..1: from 1.5 m on the wind tears crests off, in a storm it draws them out into streaks. */ readonly froth = forAll(0);
  readonly deep = forAll(new Color()); readonly glow = forAll(new Color()); readonly foam = new Foam(); readonly lee: any[]; readonly hulls = Array.from({ length: HULLS }, () => forAll(new Matrix4())); readonly spans = Array.from({ length: HULLS }, () => forAll(new Vector4(0, 0, -1e9, -1e9)));
  readonly outlines: DataTexture; private widths = new Float32Array(HULLS * ALONG * 4);
  /** The sides of a basin: west, north, east, south. */ readonly walls: any;
  readonly calm: number;
  constructor(lee: readonly (readonly [number, number, number, number])[], span: { x0: number; z0: number; x1: number; z1: number } | null, calm = 1) { this.calm = calm; this.walls = span && forAll(new Vector4(span.x0, span.z0, span.x1, span.z1)); this.lee = lee.map((l) => forAll(new Vector4(...l))); const t = (this.outlines = new DataTexture(this.widths, ALONG, HULLS, RGBAFormat, FloatType)); t.magFilter = t.minFilter = NearestFilter; t.needsUpdate = true; }
  /** Which hulls lie in the water before this lens. */
  dry(all: readonly Hull[], eye: Vector3): void {
    const near = all.length > HULLS ? [...all].sort((a, b) => a.object.position.distanceToSquared(eye) - b.object.position.distanceToSquared(eye)) : all; let other = false;
    for (let i = 0; i < HULLS; i++) { const h = near[i]; if (!h || h.full) { this.spans[i].value.w = 1e9; continue; } this.hulls[i].value.copy(h.object.matrixWorld).invert(); this.spans[i].value.set(h.from, h.to, 0, -h.draft - 0.6); for (let k = 0; k < ALONG; k++) for (let j = 0; j < 3; j++) if (this.widths[(i * ALONG + k) * 4 + j] !== h.skin[k * 3 + j]) { this.widths[(i * ALONG + k) * 4 + j] = h.skin[k * 3 + j]!; other = true; } }
    if (other) this.outlines.needsUpdate = true;
  }
}

/** Along the walls of a basin the waves lie down, or they would stand above its rim and go through its sides: how much is left there, and from how many metres on there is all of them. */
const WALL = [0.1, 3.4] as const;
const wallOf = (span: { x0: number; z0: number; x1: number; z1: number }, calm?: number): number => calm ?? Math.min(WALL[1], Math.min(span.x1 - span.x0, span.z1 - span.z0) * 0.2);
function seaMaterial(l: Look, /** Its net lies still, and does not go with the lens. */ still: boolean, low: boolean): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0, color: 0x04161a }), move = wgslFn(WAVES_WGSL.move), form = wgslFn(WAVES_WGSL.form), squeeze = wgslFn(WAVES_WGSL.squeeze), [a, b, c, d, e] = l.size, of = (p: any, t: any, small: any) => ({ p, t, toward: l.toward, a, b, c, d, e, small, sharp: l.sharp });
  const share = (p: any): any => l.lee.reduce((k: any, z: any) => k.mul(mix(z.w, float(1), smoothstep(z.z.mul(0.7), z.z.mul(1.25), length(p.sub(z.xy))))), l.walls ? mix(float(WALL[0]), float(1), smoothstep(0, l.calm, min(p.x.sub(l.walls.x), l.walls.z.sub(p.x)).min(min(p.y.sub(l.walls.y), l.walls.w.sub(p.y))))) : float(1)), here = still ? positionGeometry.xz : positionGeometry.xz.add(cameraPosition.xz), cell = TSL.attribute('cell', 'float') as any;
  m.positionNode = Fn(() => {
    const p = here.toVar(), k = share(p).toVar(), up = (t: any): any => { const o = move(of(p, t, cell)).mul(k); return vec3(p.x.add(o.x), l.level.add(o.y), p.y.add(o.z)); }; positionPrevious.assign(up(l.before)); return up(l.now);
  })();
  const at = here.toVarying(), view = positionWorld.sub(cameraPosition), far = length(view).toVar(), graze = abs(view.y).div(far).max(0.03), foot = far.mul(0.0017).div(graze.sqrt()).toVar(), k = share(at).toVar(), t = l.now;
  const f = form(of(at, t, foot.mul(1.6))).toVar(), slope = f.xz.div(f.y).mul(k), crest = f.w.mul(k).toVar();
  // Ripples that no list of waves has: shorter than a man, quicker, and the stronger the more it blows.
  const h = (p: any) => noise(vec2(p.x.mul(1.25).add(t.mul(0.55)), p.y.mul(1.05).sub(t.mul(0.8)))).mul(0.5).add(noise(vec2(p.x.mul(2.9).sub(t.mul(1.1)), p.y.mul(3.3).add(t.mul(1.35)))).mul(0.27)).add(noise(p.mul(7.3).add(vec2(t.mul(1.9), t.mul(-1.6)))).mul(0.11)), s = max(foot, 0.05).toVar(), h0 = h(at).toVar(), calm = smoothstep(130, 12, far), ripple = vec2(h(at.add(vec2(s, 0))).sub(h0), h(at.add(vec2(0, s))).sub(h0)).div(s).mul(calm).mul(smoothstep(0, 14, l.wind).mul(0.085).add(0.02));
  // Farther out waves are smaller than a dot of the picture. Each dot then sees one of them that leans some way, and another a moment later: that is what glitters.
  const grid = exp2(floor(log2(max(0.2, far.mul(0.0017))))), tile = floor(at.div(grid)), dice = (n: number) => fract(sin(dot(tile.mod(977).add(n), vec2(12.9898, 78.233))).mul(43758.5453)), beat = floor(t.mul(7).add(dice(3.1).mul(9))).mod(61).mul(7.7), lean = vec2(fract(dice(11.3).mul(91.7).add(beat.mul(0.618))), fract(dice(29.9).mul(83.1).add(beat.mul(0.755)))).sub(0.5), eye = normalize(view.xz.negate().add(1e-3)), facet = lean.add(eye.mul(dot(lean, eye).abs().sub(dot(lean, eye)))).mul(l.rough).mul(smoothstep(60, 420, far));
  // No lens sees the side of a wave that leans away from it: what a dot averages over may say so all the same, and would be black.
  const tilt = slope.sub(ripple).add(facet), N = normalize(vec3(tilt.x, 1, tilt.y)).toVar(), V = view.div(far).negate().toVar(); const B = normalize(N.add(V.mul(float(0.09).sub(dot(N, V)).max(0).mul(1.6)))).toVar(), R = B.mul(dot(B, V).mul(2)).sub(V).toVar(); m.normalNode = transformNormalToView(normalize(V.add(normalize(vec3(R.x, R.y.max(0.035), R.z))))); // what a slope behind a crest mirrors at such a flat angle is the sky low over the horizon, never what lies under the water: that is black
  // White water: where a crest breaks, what it left there a moment ago, and what boats leave behind them. As it dies it opens into a net.
  const lace = noise(at.mul(0.9).add(noise(at.mul(0.42)).mul(1.5))).abs().oneMinus().mul(0.6).add(noise(at.mul(3.1)).mul(0.22)).add(noise(at.mul(9.7)).mul(0.14).mul(smoothstep(14, 4, far))).add(0.2).toVar(), soft = smoothstep(500, 90, far), lip = mix(float(0.3), float(0.13), l.froth).toVar(), breaks = (v: any) => smoothstep(lip, lip.add(0.22), v.add(noise(at.div(4.7)).mul(0.08))), spent = low ? breaks(crest) : max(breaks(crest), max(breaks(squeeze(of(at, t.sub(1.3), foot.mul(1.6))).mul(k)).mul(0.72), breaks(squeeze(of(at, t.sub(2.9), foot.mul(1.6))).mul(k)).mul(0.5)));
  const uv = at.sub(l.foam.corner).div(Foam.N * Foam.CELL), inside = step(0.005, uv.x).mul(step(uv.x, 0.995)).mul(step(0.005, uv.y)).mul(step(uv.y, 0.995)), wake = texture(l.foam.map, uv.clamp(0, 1)).level(0).r.mul(inside), down = vec2(dot(at, l.toward), at.x.mul(l.toward.y).sub(at.y.mul(l.toward.x))), streaks = smoothstep(0.18, 0.75, noise(vec2(down.x.div(23), down.y.div(1.5))).add(noise(vec2(down.x.div(9), down.y.div(0.55)).add(7)).mul(0.5))).mul(smoothstep(0.35, 1, l.froth)).mul(0.5), much = max(max(spent, wake), streaks).toVar(), close = smoothstep(16, 4, far), torn = mix(much, much.mul(0.78), close) /* near the eye a crest is no band of paint: water shows through it, and its bubbles are of every size */, white = mix(much, smoothstep(torn.oneMinus(), torn.oneMinus().add(0.38), lace), soft).mul(step(0.004, much)).mul(noise(at.mul(23)).mul(0.5).add(noise(at.mul(7)).mul(0.5)).mul(close).mul(0.34).add(1).sub(close.mul(0.12))).clamp(0, 1).toVar();
  const thin = smoothstep(0.08, 0.62, crest).mul(0.55).add(wake.mul(0.6)).clamp(0, 1); m.colorNode = vec4(mix(mix(l.deep, l.glow, thin), vec3(0.74, 0.78, 0.79), white), 1); m.roughnessNode = white.mul(0.62).add(smoothstep(25, 700, far).mul(l.rough).mul(0.55)).add(0.045).clamp(0, 1);
  // No water inside of a boat.
  let dry: any = float(1); l.hulls.forEach((M, i) => { const q = M.mul(vec4(positionWorld, 1)), span = l.spans[i], u = q.z.sub(span.x).div(span.y.sub(span.x)), skin = texture(l.outlines, vec2(u.clamp(0, 0.9999), (i + 0.5) / HULLS)).level(0), half = mix(skin.r, skin.g, q.y.div(skin.b.max(0.1)).clamp(0, 1)); dry = dry.mul(step(half.sub(0.03), abs(q.x)).max(step(u, 0)).max(step(1, u)).max(step(skin.b.add(0.5), q.y)).max(step(q.y, span.w))); }); // as far up as its rail: a deck lies half a metre over the still water, and a wave stands higher than that beside it. What comes over the rail as well is seen on deck
  if (l.walls && !still) dry = dry.mul(step(l.walls.x, positionWorld.x)).mul(step(positionWorld.x, l.walls.z)).mul(step(l.walls.y, positionWorld.z)).mul(step(positionWorld.z, l.walls.w));
  m.maskNode = dry.greaterThan(0.5); m.userData['ground'] = 'water'; return m;
}

/** What drifts on the water, each with its own swing. */
interface Drift { o: Object3D; /** Half its width, metres. */ wide: number; draft: number; upright: number; at: Vector2 | null; vy: number; lean: Vector3; turn: number; spin: Vector3 }
const HEIGHT = 1.42, up = new Vector3(), goes = new Vector3(), v = new Vector3(), Y = new Vector3(0, 1, 0), qa = new Quaternion(), qb = new Quaternion();
/** All water there is in this world on which something can float. */
type Seas = Set<Sea & { readonly water: Water; readonly hulls: Hull[]; readonly foam: Foam; /** Not the open sea. */ readonly basin: boolean; /** Where a basin ends. */ readonly span: { x0: number; x1: number; z0: number; z1: number } | null; /** Metres of water, where it has no floor. */ readonly depth: number; covers(x: number, z: number): boolean; /** Does this drift here, and give way to a hull of that length? */ yields(o: Object3D | null, length: number): boolean }>;
/** All water of this run, whoever of its players asks. It lies with the run itself: hub/guest.ts, which must not bring a sea into games that have none, looks there as well. */
export const seasOf = (g: Game): Seas => { const r = ((g as unknown as { root?: object }).root ?? g) as { seas?: Seas }; return (r.seas ??= new Set()); };
/** Everybody who swims in it, kept in the same place: people look for it there and nowhere else. */
const swimmersOf = (g: Game): Swimming => { const r = ((g as unknown as { root?: Game }).root ?? g) as Game & { swimming?: Swimming }; return (r.swimming ??= new Swimming(r)); };
/** How high the waves are in each weather, metres. */
const BLOWN: Record<string, number> = { clear: 0.45, hazy: 0.35, broken: 0.7, overcast: 0.8, rain: 1.2, storm: 3.4, snow: 1, fog: 0.25 };

/**
 * The open sea, or a basin of water: waves that carry whatever floats, foam where they break, a horizon. The same waves everywhere for everybody who plays, for they follow from the clock.
 */
export function sea(g: Game, opts: SeaOptions = {}): Sea {
  const o = options('place.sea', opts, { waves: 'number?', swell: 'number?', toward: 'number?', depth: ['positive', 40], level: ['number', 0], area: 'any?', lee: 'array?', length: 'positive?', calm: 'positive?', color: ['ocean|coast|tropic|river|harbour', opts.area ? 'harbour' : 'ocean'] }), e = g.engine as any;
  if (o.waves !== undefined && !(o.waves >= 0 && o.waves <= 12)) fail('place.sea', `waves are ${o.waves} m high`, 'use 0 to 12: 0.5 is a fine day, 2.5 rough, 5 a storm.');
  for (const [i, l] of ((o.lee ?? []) as NonNullable<SeaOptions['lee']>).entries()) { if (!(l?.radius > 0 && l.radius < Infinity)) fail('place.sea', `place ${i + 1} under lee has the radius ${l?.radius}`, 'write lee: [{ at: [0, -40], radius: 60, to: 0.2 }]: for so many metres round that place it is quieter.'); if (Number.isNaN(l.to)) fail('place.sea', `place ${i + 1} under lee leaves NaN of the waves`, 'to is the share of them that is left there, 0 to 1.'); }
  const span = o.area ? spanOf(o.area as Area) : null, lee = ((o.lee ?? []) as NonNullable<SeaOptions['lee']>).map((l) => { const p = g.world.point(l.at); return [p.x, p.z, l.radius, clamp(l.to ?? 0.2)] as [number, number, number, number]; }), strip = span ? wallOf(span, o.calm) : 1, look = new Look(lee, span, strip), root = new Object3D(); root.name = 'sea';
  const water = new Water(); water.level = o.level; if (lee.length || span) water.share = (x, z) => lee.reduce((k: number, [a, b, r, to]: readonly [number, number, number, number]) => { const f = smooth(r * 0.7, r * 1.25, Math.hypot(x - a, z - b)); return k * (to + (1 - to) * f); }, span ? WALL[0] + (1 - WALL[0]) * smooth(0, strip, Math.min(x - span.x0, span.x1 - x, z - span.z0, span.z1 - z)) : 1);
  const asks = (): number => o.waves ?? BLOWN[(g.sky as unknown as { weather: string }).weather] ?? 0.5, swell = o.swell ?? (span ? 0 : 0.3), wind = (): { speed: number; heading: number } => (g.sky as unknown as { wind: { speed: number; heading: number } }).wind; let height = asks(), told: number | undefined;
  const course = (): void => { const h = ((o.toward ?? wind().heading) * Math.PI) / 180; water.toward = [Math.sin(h), -Math.cos(h)]; look.toward.value.set(...water.toward); }, sizes = (): void => { sizesOf(height, swell * Math.min(1, height * 2 + 0.3), water.size, o.length); for (let i = 0; i < 5; i++) look.size[i].value.fromArray(water.size, i * 4); water.sharp = look.sharp.value = sharpOf(water.size); look.rough.value = clamp(0.1 + height * 0.09, 0.1, 0.42); look.froth.value = clamp(Math.max((height - 1.2) / 5, o.length ? (height / o.length - 1 / 14) * 9 : 0)); /* steep waves break, however low they are */ }; course(); sizes(); look.level.value = o.level;
  const [deep, glow] = COLORS[o.color as keyof typeof COLORS]; look.deep.value.set(deep); look.glow.value.set(glow);
  const still = span && cellOf(!!e.low, span) <= COARSE ? span : null, surface = new Mesh(net(!!e.low, still), seaMaterial(look, !!still, !!e.low)); surface.name = 'water'; surface.frustumCulled = !!still; if (still && span) surface.geometry.boundingSphere = new Sphere(new Vector3((span.x0 + span.x1) / 2, o.level, (span.z0 + span.z1) / 2), Math.hypot(span.x1 - span.x0, span.z1 - span.z0) / 2 + 2); /* a basin behind somebody costs nothing */ surface.userData['rays'] = false; surface.userData['solid'] = false; root.add(surface);
  // For light and mirrors it is a flat sheet: what a hull gets back from the water, and what a wave shows of a hull, needs no more. It lies below the deepest trough, or a trough would lie in the dark under it.
  const w = span ? span.x1 - span.x0 : 4000, h = span ? span.z1 - span.z0 : 4000, sheet = new Mesh(new PlaneGeometry(w, h).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: deep, roughness: 0.35 })); sheet.name = 'water for the light'; const lies = (): number => o.level - 0.3 - height * 1.05 - swell; sheet.position.set(span ? (span.x0 + span.x1) / 2 : 0, lies(), span ? (span.z0 + span.z1) / 2 : 0); sheet.userData['rays'] = 'only'; sheet.userData['solid'] = false; root.add(sheet);
  if (!span) { const bed = new Mesh(new BoxGeometry(9000, 2, 9000), new MeshStandardMaterial({ color: 0x1c1a14 })); bed.name = 'sea bed'; bed.position.y = o.level - o.depth - 1; bed.visible = false; bed.userData['rays'] = false; bed.userData['deep'] = true; root.add(bed); }
  const murk = new Mesh(new SphereGeometry(1, 24, 16), e.sky.map ? murkMaterial(e.sky.map) : new MeshStandardMaterial()); murk.name = 'under water'; murk.scale.setScalar(0.3); murk.visible = false; murk.frustumCulled = false; murk.userData['rays'] = false; murk.userData['solid'] = false; let ready = false; murk.userData['comes'] = (on: boolean): void => { ready = on; }; /* made ready with everything else (`Engine.comes`), though nobody is under water yet: or the picture of the first dive would wait for it */ root.add(murk);
  settle(g, root); if (!span) g.world.add(root.getObjectByName('sea bed')!, { surface: 'sand' });

  const hulls: Hull[] = [], drifts: Drift[] = [], swimming = new Map<object, { at: number; was: number; place: Vector3 }>(), lens = new Vector3(), covers = (x: number, z: number): boolean => !span || (x > span.x0 && x < span.x1 && z > span.z0 && z < span.z1);
  const inHull = (p: Vector3): boolean => hulls.some((q) => { if (q.full) return false; const l = q.object.worldToLocal(v.copy(p)), u = (l.z - q.from) / (q.to - q.from); if (!(u > 0 && u < 1)) return false; const k = Math.min(ALONG - 1, Math.floor(u * ALONG)) * 3, S = q.skin, tall = S[k + 2]!; return l.y > -q.draft - 0.3 && l.y < tall + 2 && Math.abs(l.x) < S[k]! + (S[k + 1]! - S[k]!) * Math.min(1, Math.max(0, l.y / Math.max(0.1, tall))) + 0.1; });
  /** Something solid hangs over this place, still under the surface: a cellar beside the sea, a tunnel, the room below a pool. No water gets in there. Looked at once for a hand's breadth, and again after a second: by the next half metre somebody else may be outside of it. Pictures have notes of their own, for they are not taken in every run. */
  type Roofs = Map<number, { is: boolean; until: number }>; const roofs: Roofs = new Map(), filmed: Roofs = new Map(), W = g.world as unknown as { solidRay(from: Vector3, dir: Vector3, max: number): { point: Vector3; object: Object3D } | null; moves(o: Object3D): boolean }, roofed = (p: Vector3, known = roofs): boolean => {
    const top = o.level - 0.1; let y = p.y + 0.3; if (y >= top) return false; const k = (Math.round(p.x * 10) * 131072 + Math.round(p.z * 10)) * 4096 + Math.round(p.y * 10), was = known.get(k); if (was && was.until > g.time) return was.is; if (known.size > 300) known.clear();
    let is = false; for (let i = 0; i < 3 && y < top; i++) { const h = W.solidRay(v.set(p.x, y, p.z), Y, top - y); if (!h) break; if (!W.moves(h.object)) { is = true; break; } /* what floats there, a raft or a hull, is no ceiling */ y = h.point.y + 0.05; } known.set(k, { is, until: g.time + 1 }); return is;
  }, dry = (p: Vector3, known = roofs): boolean => inHull(p) || roofed(p, known), wet = (p: Vector3, known = roofs): boolean => covers(p.x, p.z) && p.y < water.height(p.x, p.z, g.time) && !dry(p, known);
  const gives = (d: Drift, length: number): boolean => d.wide < length * 0.13, drift = (d: Drift, dt: number): void => {
    const p = d.o.position, y = water.at(p.x, p.z, g.time, up, goes); if (d.at) { p.x += (d.at.x - p.x) * dt * 0.8 + goes.x * dt * 0.6; p.z += (d.at.y - p.z) * dt * 0.8 + goes.z * dt * 0.6; } else { p.x += (goes.x + water.toward[0] * 0.03 * wind().speed) * dt; p.z += (goes.z + water.toward[1] * 0.03 * wind().speed) * dt; }
    // A hull much larger than it pushes it aside, as it does in any harbour; what is nearly as large as the boat itself stops it (`Boat.touches`).
    for (const h of hulls) {
      const L = h.to - h.from; if (h.full || !gives(d, L) || h.object.position.distanceToSquared(p) > L * L) continue; const l = h.object.worldToLocal(v.copy(p)), s = l.z - h.from; if (s < -d.wide || s > L + d.wide || l.y < -h.draft - 1.5 || l.y > h.top + 1) continue;
      const k = Math.min(ALONG - 1, Math.max(0, Math.floor((s / L) * ALONG))) * 3, half = s < 0 ? Math.sqrt(d.wide * d.wide - s * s) /* its stem comes at it */ : (h.skin[k]! + h.skin[k + 1]!) / 2 + d.wide, far = half - Math.abs(l.x); if (far <= 0) continue;
      if (s > L * 0.9 && L + d.wide - s < far) l.z = h.to + d.wide; else l.x = Math.sign(l.x || 1) * half; h.object.localToWorld(l); p.x += clamp(l.x - p.x, -0.35, 0.35); p.z += clamp(l.z - p.z, -0.35, 0.35);
    }
    if (span) { p.x = Math.min(span.x1 - 0.5, Math.max(span.x0 + 0.5, p.x)); p.z = Math.min(span.z1 - 0.5, Math.max(span.z0 + 0.5, p.z)); } /* nothing drifts through the wall of a basin */ d.vy += ((y - d.draft - p.y) * 26 - (d.vy - goes.y) * 5) * dt; p.y += d.vy * dt; up.lerp(Y, d.upright * 0.75).normalize(); d.spin.addScaledVector(v.copy(up).sub(d.lean), dt * (9 - 4 * d.upright)).multiplyScalar(Math.exp(-dt * 1.3)); d.lean.addScaledVector(d.spin, dt).normalize(); if (!d.at) d.turn += (goes.x * 0.2 - goes.z * 0.13) * dt; d.o.quaternion.copy(qa.setFromUnitVectors(Y, d.lean)).multiply(qb.setFromAxisAngle(Y, d.turn));
  };
  /** A basin that lies in the open sea has water of its own: whoever swims in it does not swim in the sea as well. */
  const elsewhere = (p: Vector3): boolean => { if (!span && all.size > 1) for (const s of all) if (s.basin && s.covers(p.x, p.z) && p.y < s.height(p.x, p.z)) return true; return false; };
  /** Whoever is in deep water swims: he goes up and down with it, his head above it, and gets on slowly. */
  const swim = (p: any, dt: number): void => { if (elsewhere(p.position)) { swimming.delete(p); return; } const y = covers(p.position.x, p.position.z) ? water.height(p.position.x, p.position.z, g.time) : -1e9, deep_ = y - p.position.y; let s = swimming.get(p); if (s && s.place.distanceToSquared(p.position) > 1) s = undefined; /* a game has put him somewhere else */ if (deep_ < (s ? 0.95 : 1.2) * Math.min(1, (p.height ?? 1.75) / 1.75) || inHull(p.position) || (!s && roofed(p.position))) { swimming.delete(p); return; } if (!s) { swimming.set(p, (s = { at: g.time + 0.8, was: 0, place: new Vector3() })); const hard = Math.min(1, Math.abs(p.velocity.y) / 6); if (hard > 0.25) { (g.fx as any).sound?.('body_splash', p.position, { gain: 0.4 + 0.6 * hard }); (g.fx as any).burst?.('splash', v.set(p.position.x, y, p.position.z).clone(), { size: 1 + hard, count: 26 }); } look.foam.add(p.position.x, p.position.z, { r: 0.5, grows: 0.6, life: 4, much: 0.7 }); }
    const pace = Math.hypot(p.velocity.x, p.velocity.z); if (g.time > s.at && p.alive) { s.at = g.time + (pace > 0.3 ? 1.15 : 2.4); (g.fx as any).sound?.('swim_stroke', p.position, { gain: pace > 0.3 ? 0.8 : 0.35 }); look.foam.add(p.position.x, p.position.z, { r: 0.3, grows: 0.35, life: 2.5, much: pace > 0.3 ? 0.5 : 0.25 }); }
    const to = y - (p.height ?? 1.75) + 1.75 - HEIGHT; if (to - p.position.y > 0.7 && Math.abs(p.velocity.y) < 1) p.position.y = to; /* put into the water, he does not begin on its floor */ p.position.y += (to - p.position.y) * Math.min(1, dt * 5); p.velocity.y = 9.81 * dt + 0.02; /* his weight is the water's: with less he would be drawn down onto a floor within a step of his feet, and in a pool as deep as a man his eyes would stay under water */ p.grounded = true; p.surface = 'water'; s.place.copy(p.position); };
  const below = drawn(g, root, (c) => { lens.setFromMatrixPosition(c.matrixWorld); const under = wet(lens, filmed); murk.visible = under || ready; surface.visible = !under; murk.position.copy(lens); murk.updateMatrixWorld(); look.dry(hulls, lens); });
  const made: Sea & { water: Water; hulls: Hull[]; foam: Foam; basin: boolean; span: typeof span; depth: number; covers: typeof covers; yields(o: Object3D | null, length: number): boolean } = {
    object: root, spots: {}, contains: (p) => wet(p), water, hulls, foam: look.foam, basin: !!span, span, depth: o.depth, covers, yields(o, length) { for (; o; o = o.parent) { const q = o, d = drifts.find((d) => d.o === q); if (d) return gives(d, length); } return false; }, get waves() { return told ?? asks(); }, set waves(m: number) { if (!(m >= 0 && m <= 12)) fail('sea.waves', `waves are ${m} m high`, 'use 0 to 12: 0.5 is a fine day, 2.5 rough, 5 a storm.'); if (told !== m) tells(g, 'waves', [...all].indexOf(made), m); told = m; }, get wavesNow() { return height; },
    height: (x, z) => water.height(x, z, g.time), wet: (p) => wet(p), swims: (who) => { const q = (who as { afloat?: { on: boolean; sea: Basin } | null }).afloat; return swimming.has(who) || (!!q?.on && q.sea === basin); },
    float(object, q = {}) {
      const f = options('sea.float', q, { draft: 'number?', upright: ['number', 0.3], held: 'boolean?' }); if (!(object as any)?.isObject3D) fail('sea.float', 'the first argument is no object', 'give what g.props.add(...) gives back, or a mesh of your own.'); object.updateWorldMatrix(true, true);
      const high = heightOf(object); if (!object.parent || !(g.world as any).moves?.(object)) { if (object.parent && object.parent !== g.scene) fail('sea.float', 'it is fastened to something else', 'let what it stands on float instead.'); const own = ((g.world as unknown as { solids?: readonly { owner: Object3D; surface: Surface }[] }).solids ?? []).filter((q) => q.owner === object), of = own[0]?.surface; g.world.remove(object); g.world.add(object, { moves: true, ...(of && own.every((q) => q.surface === of) ? { surface: of } : {}) }); /* of wood it stays of wood */ }
      const p = object.position, box = new Box3().setFromObject(object), draft = f.draft ?? (p.y - box.min.y > high * 0.15 ? 0 : high / 3), lies = water.height(p.x, p.z, g.time) - draft; if (p.y < lies) { p.y = lies; object.updateWorldMatrix(false, true); } /* `at: [40, -90]` is the ground there: from forty metres down it would shoot out of the water like a cork */ const size = box.getSize(new Vector3()); drifts.push({ o: object, wide: Math.max(size.x, size.z, 0.1) / 2, draft, upright: clamp(f.upright), at: f.held ?? f.upright > 0.5 ? new Vector2(p.x, p.z) : null, vy: 0, lean: new Vector3(0, 1, 0), turn: object.rotation.y, spin: new Vector3() }); return object;
    },
  } as Sea & { water: Water; hulls: Hull[]; foam: Foam; basin: boolean; span: typeof span; depth: number; covers: typeof covers; yields(o: Object3D | null, length: number): boolean };
  const all = seasOf(g); all.add(made); const swimmers = swimmersOf(g), basin: Basin = {
    at: (x, z, up, goes) => water.at(x, z, g.time, up, goes), height: made.height, covers, open: !span, get top() { return o.level + 0.1 + height * 1.1 + swell; }, inHull, dry: (p) => dry(p), hulls, foam: (x, z, r, much, life) => look.foam.add(x, z, { r, grows: 0.35, life, much }), drift(out) { const w = wind().speed * 0.02; out.set(water.toward[0] * w, 0, water.toward[1] * w); },
  }; swimmers.seas.add(basin);
  abide(g, all.size > 1 ? `sea ${root.id}` : 'sea', root, {
    step(dt) { const to = told ?? asks(); if (Math.abs(to - height) > 0.004) { height += clamp(to - height, -0.07 * dt - Math.abs(to - height) * dt * 0.03, 0.05 * dt + Math.abs(to - height) * dt * 0.03); sizes(); if (Math.abs(sheet.position.y - lies()) > 0.1) sheet.position.y = lies(); } look.foam.step(dt); for (let i = drifts.length - 1; i >= 0; i--) if (!drifts[i]!.o.parent) drifts.splice(i, 1); else drift(drifts[i]!, dt); for (const p of presentOf(g) as any[]) if (p.mode === 'walk') swim(p, dt); else swimming.delete(p); swimmers.step(); },
    frame() { look.before.value = look.now.value; look.now.value = g.time; if (look.before.value > look.now.value || look.now.value - look.before.value > 0.5) look.before.value = look.now.value; look.wind.value = wind().speed; const eyes = sightsOf(g), one = eyes[0]?.eye.position, wide = Foam.N * Foam.CELL * 0.35, near = one ? eyes.filter((s) => Math.hypot(s.eye.position.x - one.x, s.eye.position.z - one.z) < wide) : []; if (one) { let x = 0, z = 0; for (const q of near) { v.set(0, 0, -1).applyQuaternion(q.eye.quaternion); const l = Math.hypot(v.x, v.z) || 1, on = Math.min(1, l * 1.5) * Foam.N * Foam.CELL * 0.36; x += q.eye.position.x + (v.x / l) * on; z += q.eye.position.z + (v.z / l) * on; } look.foam.frame(x / near.length, z / near.length); /* most of it lies before the lens: 165 metres, and 25 behind it */ } /* there is one map: between those who look, if they are near each other */ const n = eyes.filter((s) => wet(s.eye.position, filmed)).length; murk.visible = n > 0; surface.visible = n < eyes.length; },
    end() { below(); all.delete(made); swimming.clear(); swimmers.dries(basin); look.foam.map.dispose(); look.outlines.dispose(); drops(g, root); },
  }, 2.5);
  return made;
}
function spanOf(a: Area): { x0: number; x1: number; z0: number; z1: number } {
  const q = a as { from?: readonly number[]; to?: readonly number[] }; if (!q.from || !q.to) fail('place.sea', 'its area is no rectangle', "write area: { from: [-12, -20], to: [12, 20] }; round a pond of another shape the banks hide the corners.");
  const s = { x0: Math.min(q.from[0]!, q.to[0]!), x1: Math.max(q.from[0]!, q.to[0]!), z0: Math.min(q.from.at(-1)!, q.to.at(-1)!), z1: Math.max(q.from.at(-1)!, q.to.at(-1)!) }, w = s.x1 - s.x0, h = s.z1 - s.z0; if (!(w > 0.2 && h > 0.2 && w < Infinity && h < Infinity)) fail('place.sea', `its area is ${w} by ${h} m`, 'give two corners across from each other, [x, z]: area: { from: [-12, -20], to: [12, 20] }.'); return s;
}
const heightOf = (o: Object3D): number => { let lo = 1e9, hi = -1e9; o.traverse((c) => { const q = (c as Mesh).geometry; if (!q) return; q.boundingBox ?? q.computeBoundingBox(); for (const y of [q.boundingBox!.min.y, q.boundingBox!.max.y]) { v.set(0, y, 0).applyMatrix4(c.matrixWorld); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } }); return hi > lo ? hi - lo : 0.5; };

declare module '../../contract.ts' {
  interface PlacePart {
    /** The open sea, or a basin of water (`area`): waves that carry what floats, boats among it. `const sea = g.place.sea({ waves: 1.2 }); sea.float(g.props.add('buoy_red', { at: [8, -20] }))`. */ sea(o?: SeaOptions): Sea;
  }
}
