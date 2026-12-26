import { BufferGeometry, CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, type Material, MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';

const { abs, acos, atan, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, If, length, max, fwidth, min, mix, mrt, mx_noise_float, normalGeometry, normalize, normalView, normalWorld, packNormalToOctahedral, positionGeometry, positionView, select, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } = TSL as any;

/** Dirt (0..1) and cracks (0..1) of the vehicle that is being drawn, from userData of its glass mesh. */
const dirtOf = uniform(0.3).onObjectUpdate(({ object }: any) => object.userData.dirt ?? 0.3);
const cracksOf = uniform(0).onObjectUpdate(({ object }: any) => object.userData.cracks ?? 0);

/** Rain on it, from userData.rain: how much falls (0..1), how fast the air goes over the glass (0..1), seconds, and how often the wipers have gone to and fro (the fraction is where they are; below 0 they rest). */
const DRY = new Vector4(0, 0, 0, -1), rainOf = uniform(DRY.clone()).onObjectUpdate(({ object }: any) => object.userData.rain ?? DRY);
/** Wipers: where they turn (shares of half the width, away from the passenger), from which angle to which, and half as wide as a blade is, metres. */
const PIVOTS = [0.36, -0.42] as const, REST = (172 * Math.PI) / 180, SWEEP = (92 * Math.PI) / 180, BLADE = 0.011;
const dice = Fn(([p]: any) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453)));

/** Where the windscreen is in vehicle space: half its width, bottom, top, how much longer the pane is than it is high, and everything in front of `z` counts. */
export interface Pane { x: number; y0: number; y1: number; rake: number; z: number; driver: 1 | -1 }
export function paneOf(g: BufferGeometry, eye: readonly number[]): Pane | null {
  const p = g.attributes.position.array, n = g.attributes.normal.array, z = eye[2] - 0.12; let x = 0, y0 = 9, y1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < p.length; i += 3) { if (p[i + 2] > z || Math.abs(n[i]) > 0.72 || Math.abs(n[i + 2]) < 0.2) continue; x = Math.max(x, Math.abs(p[i])); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
  return y1 - y0 > 0.15 && x > 0.2 ? { x, y0, y1, rake: Math.hypot(z1 - z0, y1 - y0) / (y1 - y0), z, driver: eye[0] < 0 ? -1 : 1 } : null;
}

/** The same car without its wipers, which lie on the lower edge of the windscreen as loose pieces of the body: while they work the glass draws them. Null when none are found. */
export function withoutWipers(g: BufferGeometry, pane: Pane): BufferGeometry | null {
  const P = g.attributes.position, I = g.index; if (!I) return null; const up = Int32Array.from({ length: P.count }, (_, i) => i), root = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, key = new Map<string, number>();
  const low = (i: number): boolean => P.getZ(i) < pane.z && Math.abs(P.getX(i)) < pane.x + 0.2 && Math.abs(P.getY(i) - pane.y0) < 0.2; // only what is near counts: a whole body has thousands of corners
  for (let i = 0; i < P.count; i++) { if (!low(i)) continue; const k = `${Math.round(P.getX(i) * 1000)},${Math.round(P.getY(i) * 1000)},${Math.round(P.getZ(i) * 1000)}`, j = key.get(k); if (j === undefined) key.set(k, i); else up[root(i)] = root(j); }
  const box = new Map<number, number[]>(), part = new Set<number>(); for (let i = 0; i < I.count; i += 3) { const a = root(I.getX(i)); up[root(I.getX(i + 1))] = a; up[root(I.getX(i + 2))] = a; }
  for (let i = 0; i < I.count; i++) { const v = I.getX(i), r = root(v), b = box.get(r); if (!b) box.set(r, [P.getX(v), P.getX(v), P.getY(v), P.getY(v), P.getZ(v), P.getZ(v)]); else { b[0] = Math.min(b[0], P.getX(v)); b[1] = Math.max(b[1], P.getX(v)); b[2] = Math.min(b[2], P.getY(v)); b[3] = Math.max(b[3], P.getY(v)); b[4] = Math.min(b[4], P.getZ(v)); b[5] = Math.max(b[5], P.getZ(v)); } }
  for (const [r, [x0, x1, y0, y1, z0, z1]] of box) if (x1 - x0 > 0.24 && x1 - x0 < 0.72 && y1 - y0 < 0.17 && z1 - z0 < 0.18 && Math.abs(x0 + x1) / 2 < pane.x && Math.abs((y0 + y1) / 2 - pane.y0) < 0.12 && (z0 + z1) / 2 < pane.z) part.add(r);
  if (!part.size) return null; const found = [...part].map((r) => box.get(r)!); // and the small things that belong to them: the spindle, a hinge, a nozzle
  for (const [r, b] of box) if (!part.has(r) && b[1] - b[0] < 0.2 && b[3] - b[2] < 0.2 && b[5] - b[4] < 0.2 && found.some((f) => [0, 2, 4].every((k) => (b[k] + b[k + 1]) / 2 > f[k] - 0.05 && (b[k] + b[k + 1]) / 2 < f[k + 1] + 0.05))) part.add(r); const keep: number[] = []; for (let i = 0; i < I.count; i += 3) if (!part.has(root(I.getX(i)))) keep.push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
  const o = new BufferGeometry(); for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k]); o.setIndex(keep); o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere; return o;
}

let cracks: CanvasTexture | null | undefined;
/** The cracks of all windscreens, drawn once. Left = the side away from the driver. Green: how much crack; red / green: how bad the damage must be before that piece shows.
 *  They start in the corners and run along the edges: whoever drives must see the road in every state. */
function crackMap(): CanvasTexture | null {
  if (cracks !== undefined) return cracks; if (typeof document === 'undefined') return (cracks = null);
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d')!; q.fillStyle = '#000'; q.fillRect(0, 0, W, H); q.lineCap = 'round'; let s = 4711; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const run = (x: number, y: number, a: number, len: number, wide: number, from: number, to: number, depth = 0): void => {
    const bend = (rnd() - 0.5) * 0.05; for (let d = 0; d < len; ) {
      const go = 7 + rnd() * 20, t = from + ((to - from) * d) / len; a += bend + (rnd() - 0.5) * 0.3; const nx = x + Math.cos(a) * go, ny = y + Math.sin(a) * go; q.strokeStyle = `rgb(${Math.round(t * 255)},255,0)`; q.lineWidth = Math.max(0.8, wide * (1 - (0.6 * d) / len)); q.beginPath(); q.moveTo(x, y); q.lineTo(nx, ny); q.stroke(); x = nx; y = ny; d += go;
      if (depth < 2 && rnd() < 0.13) run(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.6), len * (0.16 + rnd() * 0.2), wide * 0.7, t, Math.min(1, t + 0.3), depth + 1);
    }
  };
  /** A blow: rings close in, long cracks away from it. */
  const star = (x: number, y: number, from: number, size: number, rays: [number, number][]): void => {
    for (let r = 5; r < 34 * size; r *= 1.45) for (let k = 0; k < 9; k++) if (rnd() < 0.72) { const a = rnd() * 6.283, w = 0.3 + rnd() * 0.5; q.strokeStyle = `rgb(${Math.round((from + r * 0.002) * 255)},255,0)`; q.lineWidth = 0.9; q.beginPath(); q.arc(x, y, r * (0.9 + rnd() * 0.2), a, a + w); q.stroke(); }
    for (let k = 0; k < 11; k++) run(x, y, rnd() * 6.283, (18 + rnd() * 46) * size, 1.2, from, from + 0.15, 1);
    for (const [a, len] of rays) run(x, y, (a * Math.PI) / 180, len, 1.7, from, Math.min(1, from + 0.55));
  };
  star(120, 420, 0.1, 1, [[-8, 420], [12, 300], [-62, 330], [-84, 390], [172, 120], [-28, 210], [80, 90]]); star(210, 44, 0.45, 0.8, [[4, 520], [160, 200], [70, 150], [-20, 90]]); star(965, 470, 0.7, 0.6, [[-172, 330], [-96, 240]]); run(1020, 60, 2.75, 380, 1.4, 0.72, 1);
  cracks = new CanvasTexture(c); cracks.minFilter = LinearMipmapLinearFilter; cracks.magFilter = LinearFilter; cracks.anisotropy = 4; return cracks;
}

/** Glass as it is used: clear where the wipers go, road film at the edges, a tinted band along the top. Dirt lights up in the sun and under lamps, so it is kept low. Without `fine`, on phones, the smallest drops are left out. */
export function glassMaterial(pane: Pane | null, fine = true): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.01, metalness: 0, side: DoubleSide }), p = positionGeometry, blot = mx_noise_float(p.mul(vec3(3.1, 4.4, 3.1))).mul(0.55).add(mx_noise_float(p.mul(17)).mul(0.25)).add(0.75), plain = vec3(0.76, 0.82, 0.8);
  let tint: any = plain, veil: any = float(0.004).add(dirtOf.mul(0.04)).mul(blot), at: any = vec2(p.z, p.y), here: any = float(0), reach = 0.5;
  if (pane) {
    const high = pane.y1 - pane.y0, long = high * pane.rake, u = p.x.mul(pane.driver / (2 * pane.x)).add(0.5), v = p.y.sub(pane.y0).div(high); here = step(p.z, pane.z).mul(step(normalGeometry.x.abs(), 0.75)); const on = vec2(u.sub(0.5).mul(2 * pane.x), v.mul(long)); at = mix(at, on, here); reach = Math.min(long * 0.93, pane.x * 0.92);
    const arc = min(...PIVOTS.map((x) => length(on.sub(vec2(pane.x * x, -0.05))))).sub(reach + 0.05), dry = smoothstep(-0.006, 0.02, arc), rim = smoothstep(0.03, 0, arc.abs());
    veil = mix(veil, float(0.0015).add(dirtOf.mul(0.005)).add(dry.mul(dirtOf.mul(0.075).add(0.008))).add(rim.mul(dirtOf).mul(0.03)).mul(blot), here); tint = mix(plain, mix(vec3(0.8, 0.85, 0.83), vec3(0.34, 0.47, 0.45), smoothstep(0.84, 0.99, v)), here);
    const map = crackMap(); if (map) { const c = texture(map, vec2(u, v)), line = c.g.mul(step(c.r.div(max(c.g, 0.02)), cracksOf)).mul(step(0.02, cracksOf)).mul(here); veil = veil.add(line.mul(0.3)); tint = tint.mul(float(1).sub(line.mul(0.5))); }
  }
  // ---- rain
  const fall = rainOf.x, air = rainOf.y, time = rainOf.z, wet = fall.greaterThan(0.01), TURN = Math.PI * 2, PERIOD = 1.2;
  /** x: seconds since a wiper has passed here, y: how much of this spot a blade covers while the shutter is open. */
  const wiped = Fn(() => {
    const out = vec2(99, 0).toVar(); if (!pane) return out;
    If(rainOf.w.greaterThanEqual(0).and(here.greaterThan(0.5)), () => {
      const t = rainOf.w.fract().mul(PERIOD), share = (s: any) => cos(s.mul(TURN / PERIOD)).mul(-0.5).add(0.5), now = share(t), was = share(t.sub(1 / 60));
      for (const x of PIVOTS) {
        const d = at.sub(vec2(pane.x * x, -0.05)), r = length(d), k = float(REST).sub(atan(d.y, d.x)).div(SWEEP), inside = step(0, k).mul(step(k, 1)).mul(step(0.05, r)).mul(step(r, reach)), pass = acos(clamp(float(1).sub(k.mul(2)), -1, 1)).mul(PERIOD / TURN), back = float(PERIOD).sub(pass);
        const age = select(t.greaterThan(back), t.sub(back), select(t.greaterThan(pass), t.sub(pass), t.add(pass))); out.x.assign(mix(out.x, min(out.x, age), inside));
        const wide = select(r.lessThan(reach * 0.24), float(BLADE * 0.6), float(BLADE)), a = min(now, was).mul(SWEEP).mul(r).sub(wide), b = max(now, was).mul(SWEEP).mul(r).add(wide), s = k.mul(SWEEP).mul(r), covers = smoothstep(a.sub(0.002), a.add(0.002), s).mul(smoothstep(b.add(0.002), b.sub(0.002), s)).mul(min(wide.mul(2).div(b.sub(a)), 1)).mul(step(r, reach)).mul(step(0.02, r)); out.y.assign(max(out.y, covers));
      }
    }); return out;
  })().toVar();
  // Drops land, hang there, are pushed on by the air, get smaller and are gone; the faster the car, the quicker. What fell before the wiper came has been taken along. xy: how the water leans, z: how much of it there is.
  const grain = length(fwidth(at)).toVar(), drops = Fn(() => {
    const out = vec3(0).toVar(); If(wet, () => {
      const up = smoothstep(0.1, 0.32, air), flow = normalize(mix(vec2(0.001, -1), mix(vec2(1, -0.3), vec2(at.x.mul(0.9), 0.5), here), up)), push = max(up, 0.12);
      for (const [cell, life, big, k] of ([[0.011, 1.5, 0.32, 1], [0.021, 0.8, 0.36, 2], [0.04, 0.45, 0.33, 3]] as const).slice(fine ? 0 : 1)) {
        const q = at.div(vec2(cell, cell * 1.35)).add(vec2(k * 3.7, k * 1.9)), id = floor(q), a = dice(id.add(k * 17)), b = dice(id.add(k * 31 + 7)), rate = b.x.mul(0.7).add(0.65).mul(air.mul(1.5).add(0.12)).mul(life), beat = time.mul(rate).add(a.x), age = fract(beat), again = dice(id.add(floor(beat).mul(3.1))), on = step(again.x, fall.mul(k === 1 ? 0.7 : 1.2)).mul(step(age.div(rate), wiped.x)).mul(smoothstep(cell * 0.5, cell * 0.17, grain)); // none that would be smaller than a few points of the picture
        const R = mix(0.13, big, again.y.mul(again.y)).mul(age.mul(-0.7).add(1)), mid = again.sub(0.5).mul(0.42).add(flow.mul(age.sub(0.35)).mul(push).mul(0.7)), d = fract(q).sub(0.5).sub(mid), along = dot(d, flow), e = d.sub(flow.mul(along)).add(flow.mul(along.mul(mix(float(1), float(0.34), up)))), l = length(e).div(R), body = smoothstep(0.82, 1, l).oneMinus().mul(on);
        out.addAssign(vec3(e.div(R).mul(body).mul(smoothstep(0, 0.35, l).mul(0.6).add(0.4)), body));
      }
    }); return out;
  })().toVar();
  // Behind the blade a thin film stays for a moment, in fine curved lines; what is never wiped is misted all over.
  const film = wet.select(exp(wiped.x.div(-0.07)).mul(0.016).add(smoothstep(4, 9, wiped.x).mul(0.02).mul(here)).mul(fall).mul(mx_noise_float(vec3(length(at.sub(vec2((pane?.x ?? 0) * PIVOTS[0], -0.05))).mul(190), 1, 1)).mul(0.6).add(0.7)), float(0));
  veil = veil.add(film).toVar(); tint = tint.mul(wiped.y.mul(0.985).oneMinus()).toVar();
  m.normalNode = Fn(() => {
    const own = normalView.toVar(); If(wet, () => {
      const flat = normalize(cross(dFdx(positionView), dFdy(positionView))), face = flat.mul(dot(flat, positionView).negate().sign()), side = own.mul(dot(own, face).sign()), lean = side.sub(face), dry = face.add(lean.mul(min(float(1), float(0.045).div(max(length(lean), 1e-5)))));
      own.assign(normalize(dry.add(vec3(drops.x.mul(pane ? mix(float(1), float(pane.driver), here) : float(1)), drops.y, 0).mul(1.1))));
    }); return own;
  })();
  // three.js never lets roughness fall below 0.045, which here would be a grey veil on the cleanest glass: written past it.
  m.colorNode = tint; m.roughnessNode = veil; m.mrtNode = mrt({ tint: vec4(tint, clamp(veil, 0, 1)), normal: vec4(packNormalToOctahedral(normalWorld).mul(0.5).add(0.5), wet.select(float(1), float(0)), 1) }); // the third number tells the light that there is water on it
  m.userData.glass = true; return m;
}
