import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three/webgpu';
import { aside } from '../core/aside.ts';

/** Skinned triangles as plain arrays, metres. */
export interface Shape {
  P: Float32Array; N: Float32Array; U: Float32Array;
  /** Four joints and four weights per vertex. */
  J: Uint8Array; W: Float32Array;
  /** Baked shade (rgb) and thinness (a), 0..1. */
  C: Float32Array;
  I: Uint32Array;
  /** Blendshapes: offsets per vertex. */
  M: Record<string, Float32Array>;
}

/** Reads any skinned glTF geometry. `scale` undoes the packing of the positions. */
export function shapeOf(g: BufferGeometry, scale: number, targets: string[] = []): Shape {
  const a = g.attributes as any, n = a.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), J = new Uint8Array(n * 4), W = new Float32Array(n * 4), C = new Float32Array(n * 4).fill(1), M: Record<string, Float32Array> = {};
  for (let i = 0; i < n; i++) {
    P[i * 3] = a.position.getX(i) * scale; P[i * 3 + 1] = a.position.getY(i) * scale; P[i * 3 + 2] = a.position.getZ(i) * scale;
    N[i * 3] = a.normal.getX(i); N[i * 3 + 1] = a.normal.getY(i); N[i * 3 + 2] = a.normal.getZ(i);
    U[i * 2] = a.uv.getX(i); U[i * 2 + 1] = a.uv.getY(i);
    for (let k = 0; k < 4; k++) { J[i * 4 + k] = a.skinIndex.getComponent(i, k); W[i * 4 + k] = a.skinWeight.getComponent(i, k); if (a.color) C[i * 4 + k] = a.color.getComponent(i, k); }
  }
  (g.morphAttributes.position ?? []).forEach((m: any, t) => { const d = new Float32Array(n * 3); for (let i = 0; i < n; i++) { d[i * 3] = m.getX(i) * scale; d[i * 3 + 1] = m.getY(i) * scale; d[i * 3 + 2] = m.getZ(i) * scale; } M[targets[t] ?? String(t)] = d; });
  return { P, N, U, J, W, C, I: Uint32Array.from(g.index!.array as any), M };
}

/** Joins shapes; `slots[i]` receives the first index and count of each. */
export function joinShapes(list: Shape[]): { shape: Shape; ranges: [number, number][] } {
  const cat = <T extends Float32Array | Uint8Array>(k: 'P' | 'N' | 'U' | 'J' | 'W' | 'C', make: new (n: number) => T): T => { const out = new make(list.reduce((s, x) => s + x[k].length, 0)); let o = 0; for (const x of list) { out.set(x[k] as any, o); o += x[k].length; } return out; };
  const ranges: [number, number][] = [], I = new Uint32Array(list.reduce((s, x) => s + x.I.length, 0));
  let v = 0, o = 0;
  for (const x of list) { for (let i = 0; i < x.I.length; i++) I[o + i] = x.I[i] + v; ranges.push([o, x.I.length]); o += x.I.length; v += x.P.length / 3; }
  return { shape: { P: cat('P', Float32Array), N: cat('N', Float32Array), U: cat('U', Float32Array), J: cat('J', Uint8Array), W: cat('W', Float32Array), C: cat('C', Float32Array), I, M: {} }, ranges };
}

/** The long work on shapes. It uses nothing from outside: while a game starts, helpers do it beside the page's thread (core/aside.ts). */
function shapeCore() {
  /** Drops vertices nothing uses. */
  function tidy(s: Shape): Shape {
    const to = new Int32Array(s.P.length / 3).fill(-1); let n = 0;
    for (const i of s.I) if (to[i] < 0) to[i] = n++;
    const take = <T extends Float32Array | Uint8Array>(a: T, k: number): T => { const out = new (a.constructor as any)(n * k) as T; for (let i = 0; i < to.length; i++) if (to[i] >= 0) for (let j = 0; j < k; j++) out[to[i] * k + j] = a[i * k + j]; return out; };
    return { P: take(s.P, 3), N: take(s.N, 3), U: take(s.U, 2), J: take(s.J, 4), W: take(s.W, 4), C: take(s.C, 4), I: s.I.map((i) => to[i]), M: Object.fromEntries(Object.entries(s.M).map(([k, m]) => [k, take(m, 3)])) };
  }

  /**
   * Rounds off what would show as straight edges close to the lens: caps, shoulders, heads, arms. Every edge whose ends face
   * clearly different ways gets a point in its middle, lifted onto the curve the normals describe. Seams stay closed because the
   * decision is taken per place, not per vertex.
   */
  function rounded(s: Shape, bend = 0.2, shortest = 0.011): Shape {
    const n = s.P.length / 3, place = new Int32Array(n), seen = new Map<string, number>(), names = Object.keys(s.M);
    for (let i = 0; i < n; i++) { const k = `${Math.round(s.P[i * 3] * 8000)},${Math.round(s.P[i * 3 + 1] * 8000)},${Math.round(s.P[i * 3 + 2] * 8000)}`; let p = seen.get(k); if (p === undefined) seen.set(k, (p = seen.size)); place[i] = p; }
    const m = seen.size, S = new Float32Array(m * 3), hard = new Uint8Array(m);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) S[place[i] * 3 + k] += s.N[i * 3 + k];
    for (let p = 0; p < m; p++) { const l = Math.hypot(S[p * 3], S[p * 3 + 1], S[p * 3 + 2]) || 1; for (let k = 0; k < 3; k++) S[p * 3 + k] /= l; }
    for (let i = 0; i < n; i++) { const p = place[i] * 3; if (s.N[i * 3] * S[p] + s.N[i * 3 + 1] * S[p + 1] + s.N[i * 3 + 2] * S[p + 2] < 0.82) hard[place[i]] = 1; }
    const P = [...s.P], N = [...s.N], U = [...s.U], C = [...s.C], J = [...s.J], W = [...s.W], M = names.map((k) => [...s.M[k]]), made = new Map<number, number>(), limit = Math.cos(bend), I: number[] = [];
    const split = (a: number, b: number): boolean => {
      const p = place[a] * 3, q = place[b] * 3; if (p === q) return false;
      const c = S[p] * S[q] + S[p + 1] * S[q + 1] + S[p + 2] * S[q + 2];
      return c < limit && c > -0.3 && Math.hypot(s.P[a * 3] - s.P[b * 3], s.P[a * 3 + 1] - s.P[b * 3 + 1], s.P[a * 3 + 2] - s.P[b * 3 + 2]) > shortest;
    };
    const middle = (a: number, b: number): number => {
      const key = a < b ? a * 1048576 + b : b * 1048576 + a, have = made.get(key); if (have !== undefined) return have;
      const v = P.length / 3; made.set(key, v);
      const p = place[a] * 3, q = place[b] * 3, dx = s.P[b * 3] - s.P[a * 3], dy = s.P[b * 3 + 1] - s.P[a * 3 + 1], dz = s.P[b * 3 + 2] - s.P[a * 3 + 2], soft = hard[place[a]] || hard[place[b]] ? 0 : 1;
      const w0 = (dx * S[p] + dy * S[p + 1] + dz * S[p + 2]) * soft, w1 = -(dx * S[q] + dy * S[q + 1] + dz * S[q + 2]) * soft;
      for (let k = 0; k < 3; k++) { P.push((s.P[a * 3 + k] + s.P[b * 3 + k]) / 2 - (w0 * S[p + k] + w1 * S[q + k]) / 8); }
      let x = s.N[a * 3] + s.N[b * 3], y = s.N[a * 3 + 1] + s.N[b * 3 + 1], z = s.N[a * 3 + 2] + s.N[b * 3 + 2]; const l = Math.hypot(x, y, z) || 1; N.push(x / l, y / l, z / l); void (x = y = z = 0);
      for (let k = 0; k < 2; k++) U.push((s.U[a * 2 + k] + s.U[b * 2 + k]) / 2);
      for (let k = 0; k < 4; k++) C.push((s.C[a * 4 + k] + s.C[b * 4 + k]) / 2);
      const w = new Map<number, number>(); for (const i of [a, b]) for (let k = 0; k < 4; k++) if (s.W[i * 4 + k] > 0) w.set(s.J[i * 4 + k], (w.get(s.J[i * 4 + k]) ?? 0) + s.W[i * 4 + k] / 2);
      const top = [...w].sort((i, j) => j[1] - i[1]).slice(0, 4), sum = top.reduce((t, i) => t + i[1], 0) || 1; for (let k = 0; k < 4; k++) { J.push(top[k]?.[0] ?? 0); W.push((top[k]?.[1] ?? 0) / sum); }
      names.forEach((name, t) => { for (let k = 0; k < 3; k++) M[t].push((s.M[name][a * 3 + k] + s.M[name][b * 3 + k]) / 2); });
      return v;
    };
    for (let t = 0; t < s.I.length; t += 3) {
      const a = s.I[t], b = s.I[t + 1], c = s.I[t + 2], x = split(a, b) ? middle(a, b) : -1, y = split(b, c) ? middle(b, c) : -1, z = split(c, a) ? middle(c, a) : -1, k = (x >= 0 ? 1 : 0) + (y >= 0 ? 1 : 0) + (z >= 0 ? 1 : 0);
      if (!k) I.push(a, b, c);
      else if (k === 3) I.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (k === 1) { if (x >= 0) I.push(a, x, c, x, b, c); else if (y >= 0) I.push(b, y, a, y, c, a); else I.push(c, z, b, z, a, b); }
      else if (x < 0) I.push(c, z, y, z, a, b, z, b, y); else if (y < 0) I.push(a, x, z, x, b, c, x, c, z); else I.push(b, y, x, y, c, a, y, a, x);
    }
    return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), C: Float32Array.from(C), J: Uint8Array.from(J), W: Float32Array.from(W), I: Uint32Array.from(I), M: Object.fromEntries(names.map((k, t) => [k, Float32Array.from(M[t])])) };
  }

  /**
   * Between two corners whose normals point opposite ways, the normal passes through nothing, and light on nothing is a white
   * flash on somebody's shoe. Corners that disagree with their face get a point of their own whose normal agrees.
   */
  function upright(s: Shape): Shape {
    const { P, N } = s, n = P.length / 3, I = s.I.slice(), from: number[] = [], own: number[] = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; const l = Math.hypot(fx, fy, fz); if (l < 1e-12) continue; fx /= l; fy /= l; fz /= l;
      for (let k = 0; k < 3; k++) { const i = I[t + k] * 3, d = N[i] * fx + N[i + 1] * fy + N[i + 2] * fz; if (d >= 0.2) continue; const x = N[i] - fx * d, y = N[i + 1] - fy * d, z = N[i + 2] - fz * d, m = Math.max(0.05, Math.hypot(x, y, z) * 0.3), q = Math.hypot(x + fx * m, y + fy * m, z + fz * m); own.push((x + fx * m) / q, (y + fy * m) / q, (z + fz * m) / q); from.push(I[t + k]); I[t + k] = n + from.length - 1; }
    }
    if (!from.length) return s;
    const grow = <T extends Float32Array | Uint8Array>(x: T, k: number): T => { const r = new (x.constructor as new (n: number) => T)((n + from.length) * k); r.set(x); from.forEach((i, j) => { for (let a = 0; a < k; a++) r[(n + j) * k + a] = x[i * k + a]; }); return r; }, N2 = grow(N, 3); N2.set(own, n * 3);
    return { P: grow(P, 3), N: N2, U: grow(s.U, 2), J: grow(s.J, 4), W: grow(s.W, 4), C: grow(s.C, 4), I, M: Object.fromEntries(Object.entries(s.M).map(([k, m]) => [k, grow(m, 3)])) };
  }

  return { tidy, rounded, upright, /** As it is drawn: close to the lens, and far away. */ near: (s: Shape): Shape => upright(rounded(tidy(s))), far: (s: Shape): Shape => upright(tidy(s)) };
}
export const { tidy, rounded, upright } = shapeCore();
export const shapesAside = /* @__PURE__ */ aside('shapes', shapeCore);

/** A geometry three.js can draw as a skinned mesh. */
export function geometryOf(s: Shape, groups?: [number, number][]): BufferGeometry {
  const g = new BufferGeometry(), n = s.P.length / 3, w = new Uint8Array(n * 4), c = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { let sum = 0, m = 0; for (let k = 0; k < 4; k++) { w[i * 4 + k] = Math.round(s.W[i * 4 + k] * 255); sum += w[i * 4 + k]; if (w[i * 4 + k] > w[i * 4 + m]) m = k; } w[i * 4 + m] += 255 - sum; }
  for (let i = 0; i < c.length; i++) c[i] = Math.round(Math.min(1, Math.max(0, s.C[i])) * 255);
  g.setAttribute('position', new BufferAttribute(s.P, 3)); g.setAttribute('normal', new BufferAttribute(s.N, 3)); g.setAttribute('uv', new BufferAttribute(s.U, 2));
  g.setAttribute('skinIndex', new BufferAttribute(s.J, 4)); g.setAttribute('skinWeight', new BufferAttribute(w, 4, true)); g.setAttribute('color', new BufferAttribute(c, 4, true));
  g.setIndex(new BufferAttribute(n < 65536 ? Uint16Array.from(s.I) : s.I, 1));
  const m = Object.values(s.M); if (m.length) { g.morphAttributes.position = m.map((x) => new BufferAttribute(x, 3)); g.morphTargetsRelative = true; }
  groups?.forEach(([start, count], i) => g.addGroup(start, count, i));
  g.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.6);
  return g;
}
