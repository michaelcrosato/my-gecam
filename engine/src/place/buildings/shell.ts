import { type MeshStandardMaterial, Vector3 } from 'three/webgpu';
import type { Flight } from '../../world/index.ts';
import type { Random } from '../../core/random.ts';
import type { Look } from './look.ts';
import { cellOf } from './look.ts';
import { Builder, type Rect, type Solids, type V3 } from './mesh.ts';
import { EPS, HALF, type Opening, type Plan, type Wall } from './plan.ts';

type Mat = MeshStandardMaterial;
export interface RoomLook {
  wall: Mat; floor: Mat; ceiling: Mat; trim: Mat;
  /** Tiles, panelling or another paint up to a height, with a rail on top. */
  lower?: { material: Mat; height: number; rail?: Mat };
  skirting: number; crown: number; surface: string;
  /** 0 clean .. 1 ruined: dirt in corners, over doors, on edges. */
  age: number;
  /** Plaster fallen off the laths: how many places, and how much of them. */
  broken?: number;
  /** Ceiling lower than the storey: an office inside a hall. */
  ceilingAt?: number;
  /** Bare joists instead of a ceiling. */
  joists?: boolean;
}
export interface OutsideLook { wall: Mat; trim: Mat; /** Half thickness outwards from the middle line. */ depth: number; age: number; /** Below the ground floor. */ plinth?: { material: Mat; height: number }; shutters?: Mat; sill?: Mat; lintel?: Mat; skip?: (w: Wall) => boolean }
/**
 * What hangs before a window and hides what is behind it: a net, and pieces of cloth or boards, each [from, to, low, high]: metres to the right of its middle as one looks out, and above the
 * floor. All of it is drawn but not solid, so whoever wants to know what can be seen through a window asks here. Phones and slow computers know it as well as any other.
 */
export interface Veil { net: boolean; cloth: [from: number, to: number, low: number, high: number][] }
export interface WindowPlace { veil: Veil; wall: Wall; o: Opening; level: number; inside: number; /** Middle of the pane, on the plan. */ x: number; y: number; z: number; /** Way in: +1 or -1 along z (axis x) or x (axis z). */ way: number; width: number; height: number }
export interface DoorPlace { wall: Wall; o: Opening; level: number; x: number; y: number; z: number; width: number; height: number }
export interface Shell { plan: Plan; b: Builder; solids: Solids; look: Look; rng: Random; rooms: RoomLook[]; outside: OutsideLook | null; zone: (room: number) => string; windows: WindowPlace[]; doors: DoorPlace[]; /** Its stairs, for feet (world/index.ts). */ flights: Omit<Flight, 'of'>[] }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** What is left of a wall between a0..b0, y0..y1 once its openings are cut out. */
export function around(a0: number, b0: number, y0: number, y1: number, holes: readonly { a: number; b: number; y0: number; y1: number }[]): [number, number, number, number][] {
  const h = holes.filter((q) => q.b > a0 + EPS && q.a < b0 - EPS && q.y1 > y0 + EPS && q.y0 < y1 - EPS), cuts = [a0, b0, ...h.flatMap((q) => [q.a, q.b])].filter((x) => x >= a0 && x <= b0).sort((p, q) => p - q), out: [number, number, number, number][] = [];
  for (let i = 1; i < cuts.length; i++) {
    const l = cuts[i - 1], r = cuts[i];
    if (r - l < EPS) continue;
    const m = (l + r) / 2, col = h.filter((q) => q.a < m && q.b > m).sort((p, q) => p.y0 - q.y0);
    const put = (lo: number, hi: number) => { if (hi - lo < EPS) return; const last = out.find((q) => Math.abs(q[2] - l) < EPS && Math.abs(q[1] - lo) < EPS && Math.abs(q[3] - hi) < EPS); if (last) last[2] = r; else out.push([l, lo, r, hi]); }; // one piece where neighbours match
    let y = y0;
    for (const q of col) { put(y, Math.min(y1, q.y0)); y = Math.max(y, q.y1); }
    put(y, y1);
  }
  return out;
}
/** Points along a wall and up it, on a face: turns them into the building's space. */
export const onWall = (axis: 'x' | 'z', plane: number) => (s: number, y: number, out = 0, sign = 1): V3 => (axis === 'x' ? [s, y, plane + out * sign] : [plane + out * sign, y, s]);

/** One flat piece of wall, cut fine enough for dirt to gather in corners. */
export function wallPiece(b: Builder, m: Mat, axis: 'x' | 'z', plane: number, sign: number, a0: number, b0: number, y0: number, y1: number, shade?: (s: number, y: number) => number, step = 0.45): void {
  const t = 1 / ((m.userData.metres as number) ?? 1), nu = shade ? clamp(Math.ceil((b0 - a0) / step), 1, 40) : 1, nv = shade ? clamp(Math.ceil((y1 - y0) / step), 1, 12) : 1, p = b.part(m), flip = (axis === 'x') === (sign < 0), N: V3 = axis === 'x' ? [0, 0, sign] : [sign, 0, 0], id: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = flip ? 1 - i / nu : i / nu, s = a0 + (b0 - a0) * k, y = y0 + ((y1 - y0) * j) / nv, u = (flip ? -s : s) * t;
    id.push(b.vertex(p, axis === 'x' ? s : plane, y, axis === 'x' ? plane : s, ...N, u, -y * t, shade ? shade(s, y) : 1));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; p.idx.push(id[k], id[k + 1], id[k + nu + 2], id[k], id[k + nu + 2], id[k + nu + 1]); }
}
/** Level piece: floor (up) or ceiling (down). */
export function flatPiece(b: Builder, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number, up: boolean, shade?: (x: number, z: number) => number, step = 0.5): void {
  const t = 1 / ((m.userData.metres as number) ?? 1), nu = shade ? clamp(Math.ceil((x1 - x0) / step), 1, 40) : 1, nv = shade ? clamp(Math.ceil((z1 - z0) / step), 1, 40) : 1, p = b.part(m), id: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const x = x0 + ((x1 - x0) * i) / nu, z = z0 + ((z1 - z0) * j) / nv; id.push(b.vertex(p, x, y, z, 0, up ? 1 : -1, 0, x * t, (up ? z : -z) * t, shade ? shade(x, z) : 1)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i, W = nu + 1; if (up) p.idx.push(id[k], id[k + W], id[k + W + 1], id[k], id[k + W + 1], id[k + 1]); else p.idx.push(id[k], id[k + 1], id[k + W + 1], id[k], id[k + W + 1], id[k + W]); }
}

/** Smooth random field for torn edges. */
function field(rng: Random) {
  const g: number[] = Array.from({ length: 1024 }, () => rng.next()), at = (i: number, j: number) => g[(((i * 57 + j * 131) % 1024) + 1024) % 1024], f = (x: number) => x * x * (3 - 2 * x);
  const n = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = f(x - i), v = f(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  return (x: number, y: number) => n(x * 3, y * 3) * 0.5 + n(x * 9, y * 9) * 0.3 + n(x * 26, y * 26) * 0.2;
}
/**
 * Plaster with a hole torn into it: paper hanging loose round a rim of bare plaster, then laths with the plaster that was pressed between them, studs and darkness
 * behind. Fills the rectangle a0..b0, y0..y1 of a face completely. `onFloor` says whether the room has floor so far from the wall: crumbs lie there.
 */
function tornPlaster(b: Builder, look: Look, m: Mat, axis: 'x' | 'z', plane: number, sign: number, a0: number, b0: number, y0: number, y1: number, rng: Random, shade: (s: number, y: number) => number, deep: number, floor: number, onFloor: (s: number, out: number) => boolean): void {
  const f = field(rng), own = rng.fork('torn'), cx = (a0 + b0) / 2, cy = (y0 + y1) / 2, rx = (b0 - a0) / 2, ry = (y1 - y0) / 2, cell = 0.045, nx = Math.ceil((b0 - a0) / cell), ny = Math.ceil((y1 - y0) / cell), t = 1 / ((m.userData.metres as number) ?? 1), rim = look.paint('#b9b1a0', { rough: 0.95 }), flip = (axis === 'x') === (sign < 0), PAPER = 0.0022;
  /** Above 0 there is still plaster. The hole keeps away from the border of the patch: none of its sides is cut straight. */
  const g = (s: number, y: number) => { const dx = (s - cx) / rx, dy = (y - cy) / ry, d = Math.max(Math.abs(dx), Math.abs(dy)); return d > 0.93 ? 1 : Math.hypot(dx, dy) * 1.12 - 0.86 + (f(s + 40, y + 9) - 0.5) * 1.15 + 3.2 * Math.max(0, d - 0.74); };
  /** Above 0 there is still paper on it, or paint. */
  const h = (s: number, y: number, hole: number) => hole - 0.05 - 1.1 * Math.max(0, f(s * 0.7 + 11, y * 0.7 + 70) - 0.47);
  const P = (s: number, y: number, depth = 0): V3 => (axis === 'x' ? [s, y, plane - depth * sign] : [plane - depth * sign, y, s]), N: V3 = axis === 'x' ? [0, 0, sign] : [sign, 0, 0];
  const S = (i: number) => a0 + ((b0 - a0) * i) / nx, Y = (j: number) => y0 + ((y1 - y0) * j) / ny, hole: number[] = [], paper: number[] = [], edge: [[number, number], [number, number]][] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = g(S(i), Y(j)); hole.push(v); paper.push(h(S(i), Y(j), v)); }
  /** What is left of one layer, `depth` below the face of the wall; `need` leaves out what another layer covers; `ends` gets every piece of its torn edge. */
  const layer = (m: Mat, v: readonly number[], depth: number, tone: (s: number, y: number) => number, need: ((k: number) => boolean) | null, ends: (p: [number, number], q: [number, number]) => void) => {
    const part = b.part(m), put = (poly: [number, number][]) => { const id = poly.map(([s, y]) => { const q = P(s, y, depth); return b.vertex(part, ...q, ...N, (flip ? -s : s) * t, -y * t, tone(s, y)); }); for (let i = 1; i + 1 < id.length; i++) if (flip) part.idx.push(id[0], id[i + 1], id[i]); else part.idx.push(id[0], id[i], id[i + 1]); };
    for (let j = 0; j < ny; j++) {
      let run = -1; // whole squares in a row become one strip
      const flush = (i: number) => { if (run >= 0) { put([[S(run), Y(j)], [S(i), Y(j)], [S(i), Y(j + 1)], [S(run), Y(j + 1)]]); run = -1; } };
      for (let i = 0; i < nx; i++) {
        const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], at = c.map(([p, q]) => q * (nx + 1) + p), w = at.map((k) => v[k]);
        if (w.every((k) => k > 0) && (!need || at.some(need))) { if (run < 0) run = i; continue; }
        flush(i);
        if (w.every((k) => k > 0) || w.every((k) => k <= 0)) continue;
        const poly: [number, number][] = [], cut: [number, number][] = [];
        for (let k = 0; k < 4; k++) { const n = (k + 1) % 4, p: [number, number] = [S(c[k][0]), Y(c[k][1])], q: [number, number] = [S(c[n][0]), Y(c[n][1])]; if (w[k] > 0) poly.push(p); if (w[k] > 0 !== w[n] > 0) { const e = w[k] / (w[k] - w[n]), x: [number, number] = [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e]; poly.push(x); cut.push(x); } }
        put(poly); if (cut.length === 2) ends(cut[0], cut[1]);
      }
      flush(nx);
    }
  };
  layer(m, paper, 0, shade, null, (p, q) => edge.push([p, q]));
  layer(rim, hole, PAPER, (s, y) => (0.82 + 0.4 * f(s * 1.7 + 5, y * 1.7 + 30)) * Math.min(1, shade(s, y) + 0.12), (k) => paper[k] <= 0, (p, q) => { const r = b.part(rim), one: V3[] = [P(...p, PAPER), P(...q, PAPER), P(q[0], q[1], 0.017), P(p[0], p[1], 0.017)], nn: V3 = axis === 'x' ? [q[1] - p[1], p[0] - q[0], 0] : [0, p[0] - q[0], q[1] - p[1]], id = one.map((o, i) => b.vertex(r, ...o, ...nn, 0, 0, i < 2 ? 1 : 0.72)); r.idx.push(id[0], id[1], id[2], id[0], id[2], id[3], id[0], id[2], id[1], id[0], id[3], id[2]); });
  // Paper that has come loose rolls away from the wall, its pale back outwards.
  const back = look.paint('#c9bb98', { rough: 0.95 }), right = flip ? -1 : 1, field_ = (x: number, y: number) => h(x, y, g(x, y));
  for (let k = 0, n = Math.min(edge.length, own.int(3, 7)); k < n; k++) {
    const [p, q] = own.pick(edge), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, e = 0.03, u = field_(x + e, y) - field_(x - e, y), v = field_(x, y + e) - field_(x, y - e), l = Math.hypot(u, v) || 1, is = -u / l, iy = -v / l, hangs = iy < -0.3, wide = own.range(0.05, 0.16), long = own.range(0.05, 0.15) * (hangs ? 1.5 : 1), roll = own.range(0.9, 2.7) * (hangs ? 0.6 : 1), lean = own.range(-0.3, 0.3);
    // `is, iy` leads into the hole; seen from the room `ts, ty` lies to the right of that: so the front of the paper looks at whoever stands there.
    const ts = right * iy, ty = -right * is, at = (a: number, c: number): V3 => { const w = ((a - 0.5) * (1 - 0.35 * c) + lean * c) * wide, i = (Math.sin(roll * c) / roll) * long - 0.012, o = ((1 - Math.cos(roll * c)) / roll) * long; return P(x + ts * w + is * i, y + ty * w + iy * i - c * c * 0.02, -0.0015 - o); };
    b.sheet(m, 3, 5, at, (a, c) => [(x + ts * (a - 0.5) * wide + is * long * c) * right * t, -(y + ty * (a - 0.5) * wide + iy * long * c) * t], () => shade(x, y)); b.sheet(back, 3, 5, (a, c) => at(1 - a, c), undefined, (_a, c) => 0.75 + 0.25 * c);
  }
  // Laths, dusty from the plaster, some broken off; plaster that was pressed between them; studs; the dark back of the other side.
  const wood = look.has('plywood') ? look.tile('plywood', { tint: '#f1e6d2', rough: 0.95, age: 0.7 }) : look.paint('#b5a58a', { rough: 0.95, age: 0.6 }), dark = look.paint('#2b231b', { rough: 1 });
  const slat = (s0: number, s1: number, yy: number, tilt: number) => {
    const d = 0.018 + own.range(-0.002, 0.004), y2 = yy + own.bell(0.0022), h = 0.034 + own.range(-0.004, 0.003), n = Math.max(1, Math.round((s1 - s0) / 0.32)), q = (s: number, y: number, o: number) => P(s, y + (s - s0) * tilt, o); let dust = own.range(0.8, 1.35);
    for (let i = 0; i < n; i++) { const p = s0 + ((s1 - s0) * i) / n, r = s0 + ((s1 - s0) * (i + 1)) / n, next = own.range(0.8, 1.35), tone = flip ? [next, dust, dust, next] : [dust, next, next, dust], ends = flip ? [r, p, p, r] : [p, r, r, p]; dust = next; b.quad(wood, [q(ends[0], y2, d), q(ends[1], y2, d), q(ends[2], y2 + h, d), q(ends[3], y2 + h, d)], ends.map((e, k) => [e / 2, (y2 + (k > 1 ? h : 0)) * 0.5]) as [number, number][], tone); b.quad(rim, [q(ends[0], y2 + h, d), q(ends[1], y2 + h, d), q(ends[2], y2 + h, d + 0.008), q(ends[3], y2 + h, d + 0.008)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.8, 0.8, 0.5, 0.5]); }
  };
  for (let y = y0 + 0.03; y < y1 - 0.05; y += 0.044) {
    for (let s = a0; s < b0; ) { const l = own.range(0.03, 0.2), e = Math.min(b0, s + l); if (own.chance(0.6) && g((s + e) / 2, y + 0.04) < 0.2) { const w = own.range(0.006, 0.013), o = 0.021 + own.range(0, 0.004), A = P(s, y + 0.039 - w, o), B = P(e, y + 0.039 + w, o + 0.001); b.box(rim, A[0], A[1], A[2], B[0], B[1], B[2], axis === 'x' ? (sign > 0 ? 'ZY' : 'zY') : sign > 0 ? 'XY' : 'xY', undefined, own.range(0.55, 0.95)); } s = e; }
    const k = rng.next();
    if (k < 0.1) continue;
    b.tinted(0.75 + rng.next() * 0.4, () => { if (k < 0.24) { const c = a0 + (b0 - a0) * rng.range(0.25, 0.7); slat(a0, c, y, -rng.range(0, 0.05)); if (rng.chance(0.6)) slat(c + rng.range(0.05, 0.25), b0, y, 0); } else slat(a0, b0, y, rng.bell(0.002)); });
  }
  for (let s = Math.ceil(a0 / 0.41) * 0.41; s < b0; s += 0.41) { const [p, q] = [P(s - 0.022, y0, 0.03), P(s + 0.022, y1, deep - 0.012)]; b.box(wood, p[0], y0, p[2], q[0], y1, q[2], axis === 'x' ? 'xX' + (sign > 0 ? 'Z' : 'z') : 'zZ' + (sign > 0 ? 'X' : 'x'), 'y', 0.55); }
  // Closed all round: past the edge of the hole one would else look along inside the wall and out into the daylight.
  for (const [s0, h0, s1, h1] of [[a0 - 0.004, y0, a0, y1], [b0, y0, b0 + 0.004, y1], [a0, y0 - 0.004, b0, y0], [a0, y1, b0, y1 + 0.004]]) { const p = P(s0, h0, 0.006), q = P(s1, h1, deep - 0.012); b.box(dark, Math.min(p[0], q[0]), h0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), h1, Math.max(p[2], q[2])); }
  { const q = (s: number, y: number) => P(s, y, deep - 0.012); b.quad(dark, flip ? [q(b0, y0), q(a0, y0), q(a0, y1), q(b0, y1)] : [q(a0, y0), q(b0, y0), q(b0, y1), q(a0, y1)], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
  // What has come down lies on the floor below: crumbs near the wall, a few further out, bits of lath.
  for (let k = 0, n = Math.round((10 + 34 * rx * ry) * own.range(0.8, 1.3)); k < n; k++) {
    const s = cx + own.bell(rx * 0.55), out = 0.03 + Math.abs(own.bell(0.16)) + (own.chance(0.12) ? own.range(0.1, 0.5) : 0); if (s < a0 - 0.3 || s > b0 + 0.3 || !onFloor(s, out)) continue;
    const q = P(s, floor, -out), a = own.range(0.006, 0.02) * (own.chance(0.2) ? 2.6 : 1), stick = own.chance(0.07); b.at(q[0], floor, q[2], own.range(0, 360), () => (stick ? b.block(wood, 0, 0.001, 0, own.range(0.1, 0.35), 0.007, 0.03, 'xXYzZ', undefined, 0.9) : b.block(rim, 0, 0, 0, a * own.range(1, 1.8), a * own.range(0.35, 0.8), a, 'xXYzZ', undefined, own.range(0.75, 1.12))));
  }
}

/** Walls, floors, ceilings, trims and stairs of every room, and the outside skin. */
export function buildShell(s: Shell): void {
  const { plan, b, solids, look, rng } = s, dirtRng = rng.fork('dirt');
  for (const w of plan.walls) {
    const L = plan.levels[w.level], y0 = L.y, y1 = L.y + L.height, slab = plan.levels[w.level + 1] ? plan.levels[w.level + 1].y - y1 : 0.05, holes = w.openings.map((o) => ({ a: o.a, b: o.b, y0: y0 + o.y0, y1: y0 + o.y1 }));
    for (const high of [false, true]) {
      const room = high ? w.high : w.low, sign = high ? 1 : -1;
      if (room < 0) {
        const o = s.outside;
        if (!o || o.skip?.(w)) continue;
        const plane = w.c + o.depth * sign, a = w.a - plan.end(w, high, false, o.depth), e = w.b + plan.end(w, high, true, o.depth), low = w.level === 0 ? y0 - (o.plinth?.height ?? 0) : plan.levels[w.level - 1].y + plan.levels[w.level - 1].height, seed = dirtRng.range(0, 99);
        b.zone = 'outside';
        const shade = (q: number, y: number) => clamp(1 - o.age * (0.34 * Math.exp(-(y - low) / 0.35) + 0.1 * Math.abs(Math.sin(q * 3.1 + seed) * Math.sin(q * 0.7 + seed * 2)) + holes.reduce((d, h) => d + (y < h.y0 && q > h.a - 0.1 && q < h.b + 0.1 ? 0.16 * Math.exp(-(h.y0 - y) / 0.6) : 0), 0)), 0.3, 1.05);
        const top = y1 + slab;
        if (o.plinth && w.level === 0) wallPiece(b, o.plinth.material, w.axis, plane + 0.015 * sign, sign, a - (plan.end(w, high, false, 1) > 0 ? 0.015 : 0), e + (plan.end(w, high, true, 1) > 0 ? 0.015 : 0), low, y0, shade);
        for (const [p, q, r, t] of around(a, e, w.level === 0 ? y0 : low, top, holes)) wallPiece(b, o.wall, w.axis, plane, sign, p, r, q, t, shade, 0.9);
        continue;
      }
      const R = s.rooms[room], plane = w.c + HALF * sign, a = w.a - plan.end(w, high, false, HALF), e = w.b + plan.end(w, high, true, HALF), corner = [plan.end(w, high, false, 1), plan.end(w, high, true, 1)], seed = dirtRng.range(0, 99);
      b.zone = s.zone(room);
      const shade = (q: number, y: number) => {
        const lo = y - y0, hi = y1 - y, side = Math.min(corner[0] < 0 ? q - a : 9, corner[1] < 0 ? e - q : 9);
        let d = 0.3 * Math.exp(-lo / 0.16) + 0.2 * Math.exp(-hi / 0.22) + 0.16 * Math.exp(-side / 0.14) + 0.07 * (Math.sin(q * 2.3 + seed) * Math.sin(y * 1.9 + seed * 3) + 1);
        for (const h of holes) if (y > h.y0 - 0.1 && y < h.y1 + 0.3) d += 0.12 * Math.exp(-Math.min(Math.abs(q - h.a), Math.abs(q - h.b)) / 0.12); // hands on door frames
        return clamp(1 - (0.12 + R.age) * d, 0.25, 1.04);
      };
      // Broken places first: they are cut out of the plain wall like openings.
      const torn: { a: number; b: number; y0: number; y1: number }[] = [];
      if (R.broken && e - a > 0.9) for (let k = 0; k < 4; k++) if (rng.chance(R.broken)) {
        const W = rng.range(0.6, Math.min(2.2, (e - a) * 0.8)), H = rng.range(0.5, 1.7), p = rng.range(a + 0.02, e - W - 0.02), q = rng.chance(0.5) ? y0 + R.skirting : rng.range(y0 + R.skirting, Math.max(y0 + R.skirting + 0.01, y1 - H - 0.02)), box = { a: p, b: p + W, y0: q, y1: Math.min(y1 - 0.01, q + H) };
        if (![...holes, ...torn].some((h) => box.a < h.b + 0.12 && box.b > h.a - 0.12 && box.y0 < h.y1 + 0.12 && box.y1 > h.y0 - 0.12)) torn.push(box);
      }
      for (const t of torn) tornPlaster(b, look, R.wall, w.axis, plane, sign, t.a, t.b, t.y0, t.y1, rng, shade, 2 * HALF - 0.004, y0, (q, out) => { const o = plane + out * sign, x = w.axis === 'x' ? q : o, z = w.axis === 'x' ? o : q; return plan.at(w.level, x, z) === room && !plan.stairs.some((k) => k.level === w.level - 1 && x > k.rect[0] && x < k.rect[2] && z > k.rect[1] && z < k.rect[3]); });
      const cut = [...holes, ...torn], split = R.lower ? y0 + R.lower.height : y0;
      if (R.lower) for (const [p, q, r, t] of around(a, e, y0, split, cut)) wallPiece(b, R.lower.material, w.axis, plane, sign, p, r, q, t, shade);
      for (const [p, q, r, t] of around(a, e, split, y1, cut)) wallPiece(b, R.wall, w.axis, plane, sign, p, r, q, t, shade);
      const strip = (m: Mat, h0: number, h1: number, thick: number, tone = 1) => { for (const [p, , r] of around(a, e, h0, h1, holes.filter((h) => h.y0 < h1 && h.y1 > h0).map((h) => ({ ...h, a: h.a - 0.075, b: h.b + 0.075, y0: h0 - 1, y1: h1 + 1 })))) { const f = w.axis === 'x' ? (sign > 0 ? 'ZYyxX' : 'zYyxX') : sign > 0 ? 'XYyzZ' : 'xYyzZ', u = plane, v = plane + thick * sign; if (w.axis === 'x') b.box(m, p, h0, u, r, h1, v, f, 'x', tone); else b.box(m, u, h0, p, v, h1, r, f, 'z', tone); } };
      const tone = 1 - R.age * 0.35;
      if (R.skirting) { strip(R.trim, y0, y0 + R.skirting, 0.016, tone); strip(R.trim, y0, y0 + 0.02, 0.028, tone * 0.85); }
      if (R.crown) strip(R.trim, y1 - R.crown, y1, 0.03, tone);
      if (R.lower?.rail) strip(R.lower.rail, split - 0.02, split + 0.03, 0.022, tone);
    }
    // The solid wall: what people bump into and shots hit.
    const lo = w.low < 0 ? s.outside?.depth ?? HALF : HALF, hi = w.high < 0 ? s.outside?.depth ?? HALF : HALF, a = w.a - HALF, e = w.b + HALF, foot = w.level === 0 ? y0 - 0.5 : y0 - 0.3;
    for (const [p, q, r, t] of around(a, e, foot, y1 + slab, holes)) if (w.axis === 'x') solids.box('concrete', p, q, w.c - lo, r, t, w.c + hi); else solids.box('concrete', w.c - lo, q, p, w.c + hi, t, r);
    for (const o of w.openings) opening(s, w, o);
  }
  floors(s);
  for (const st of plan.stairs) stairs(s, st);
}

function floors(s: Shell): void {
  const { plan, b, solids } = s;
  plan.levels.forEach((L, level) => {
    const nx = L.xs.length - 1, inHole = (x: number, z: number, up: boolean) => plan.stairs.some((q) => q.level === (up ? level : level - 1) && x > q.rect[0] && x < q.rect[2] && z > q.rect[1] && z < q.rect[3]);
    /** Squares of the same room next to each other become one piece. */
    const pieces = (skip: (x: number, z: number) => boolean) => {
      const done = new Set<number>(), out: { room: number; r: [number, number, number, number] }[] = [];
      const ok = (i: number, j: number, room: number) => i < nx && j < L.zs.length - 1 && !done.has(j * nx + i) && L.cell[j * nx + i] === room && !skip((L.xs[i] + L.xs[i + 1]) / 2, (L.zs[j] + L.zs[j + 1]) / 2);
      for (let j = 0; j < L.zs.length - 1; j++) for (let i = 0; i < nx; i++) {
        const room = L.cell[j * nx + i];
        if (room < 0 || !ok(i, j, room)) continue;
        let i1 = i, j1 = j;
        while (ok(i1 + 1, j, room)) i1++;
        while (Array.from({ length: i1 - i + 1 }, (_, k) => ok(i + k, j1 + 1, room)).every(Boolean)) j1++;
        for (let q = j; q <= j1; q++) for (let p = i; p <= i1; p++) done.add(q * nx + p);
        out.push({ room, r: [L.xs[i], L.zs[j], L.xs[i1 + 1], L.zs[j1 + 1]] });
      }
      return out;
    };
    const near = (room: number) => {
      const lines = plan.around(room).map(({ wall, high }) => ({ axis: wall.axis, p: wall.c + (high ? HALF : -HALF), a: wall.a, b: wall.b }));
      return (x: number, z: number) => { let d = 9; for (const l of lines) { const along = l.axis === 'x' ? x : z, off = Math.abs((l.axis === 'x' ? z : x) - l.p), past = Math.max(0, l.a - along, along - l.b); d = Math.min(d, Math.hypot(off, past)); } return d; };
    };
    for (const { room, r } of pieces((x, z) => inHole(x, z, false))) {
      const R = s.rooms[room], d = near(room), k = (0.1 + R.age);
      b.zone = s.zone(room);
      flatPiece(b, R.floor, ...r, L.y, true, (x, z) => clamp(1 - k * (0.3 * Math.exp(-d(x, z) / 0.22) + 0.08 * (1 + Math.sin(x * 2.1 + room) * Math.sin(z * 1.7 + room * 2))), 0.3, 1.03));
      solids.box(R.surface, r[0], L.y - (level ? 0.22 : 0.4), r[1], r[2], L.y, r[3]);
    }
    for (const { room, r } of pieces((x, z) => inHole(x, z, true))) {
      const R = s.rooms[room], d = near(room), y = L.y + (R.ceilingAt ?? L.height);
      b.zone = s.zone(room);
      if (R.joists) { // open beams with the boards of the floor above
        flatPiece(b, R.ceiling, ...r, y + 0.16, false, () => 0.6);
        const long = r[2] - r[0] < r[3] - r[1];
        for (let q = (long ? r[1] : r[0]) + 0.2; q < (long ? r[3] : r[2]); q += 0.41) if (long) b.box(R.trim, r[0], y - 0.03, q - 0.022, r[2], y + 0.16, q + 0.022, 'yzZ', 'x', 0.8); else b.box(R.trim, q - 0.022, y - 0.03, r[1], q + 0.022, y + 0.16, r[3], 'yxX', 'z', 0.8);
        for (const { wall: w, high } of plan.around(room)) { const g = high ? 1 : -1, c = w.c + HALF * g; if (w.axis === 'x' ? c < r[1] - 0.1 || c > r[3] + 0.1 : c < r[0] - 0.1 || c > r[2] + 0.1) continue; wallPiece(b, R.wall, w.axis, c, g, w.a - plan.end(w, high, false, HALF), w.b + plan.end(w, high, true, HALF), y - 0.01, y + 0.17); } // the walls go up between the beams
      } else flatPiece(b, R.ceiling, ...r, y, false, (x, z) => clamp(1 - (0.08 + R.age) * (0.28 * Math.exp(-d(x, z) / 0.25) + 0.12 * (1 + Math.sin(x * 1.3 + room * 5) * Math.sin(z * 1.1 + room))), 0.3, 1.03));
      solids.box('concrete', r[0], y + (R.joists ? 0.16 : 0), r[1], r[2], y + (R.joists ? 0.2 : 0.1), r[3]);
    }
    // Between the ceiling of a stairwell and the floor above it.
    for (const q of plan.stairs) if (q.level === level && plan.levels[level + 1]) {
      const [x0, z0, x1, z1] = q.rect, y = L.y + L.height, top = plan.levels[level + 1].y, trim = s.rooms[q.room].trim;
      b.zone = s.zone(q.room);
      const inside = (x: number, z: number) => plan.at(level, x, z) === q.room;
      // Towards the hall a board; on a side with a wall that wall goes on up to the floor above, and where that floor ends at it, its edge has a cover. From the middle of the flight one looks right into this gap.
      const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, hall = plan.at(level + 1, xm, zm);
      for (const [axis, at, sign, dx, dz, a, e] of [['z', x0, 1, -1, 0, z0, z1], ['z', x1, -1, 1, 0, z0, z1], ['x', z0, 1, 0, -1, x0, x1], ['x', z1, -1, 0, 1, x0, x1]] as const) {
        const px = dx ? at : xm, pz = dz ? at : zm; if (inside(px + dx * 0.02, pz + dz * 0.02)) { wallPiece(b, trim, axis, at, sign, a, e, y, top + 0.03); continue; }
        const face = at + HALF * sign; wallPiece(b, s.rooms[q.room].wall, axis, face, sign, a, e, y - 0.01, top + 0.03); if (plan.at(level + 1, px + dx * 0.3, pz + dz * 0.3) !== hall) continue;
        const u = Math.min(at, face), w = Math.max(at, face); if (axis === 'z') flatPiece(b, trim, u, z0, w, z1, top + 0.03, true); else flatPiece(b, trim, x0, u, x1, w, top + 0.03, true);
      }
    }
  });
}

/** Side a door opens to: into the house from outdoors, out of corridors into rooms. */
export function hingeOf(w: Wall, o: Opening): 'a' | 'b' { return o.o.hinge ?? (o.a - w.a < w.b - o.b ? 'a' : 'b'); }
/** Where two doorways share a corner, one door is hung the other way round, so that neither bars the other when it stands open. Asked for hinges and swings stay. */
export function hang(plan: Plan): void {
  type Box = [number, number, number, number]; interface One { w: Wall; o: Opening }
  const all: One[] = plan.walls.flatMap((w) => w.openings.filter((o) => o.kind !== 'window').map((o) => ({ w, o }))), done: { room: number; leaf: Box }[] = [], meet = (p: Box, q: Box) => p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1];
  /** Along the wall from a to b, from its face `deep` metres into the room on that side. */
  const box = ({ w }: One, high: boolean, a: number, b: number, deep: number): Box => { const s = high ? 1 : -1, t0 = w.c + s * HALF, t1 = t0 + s * deep, lo = Math.min(t0, t1), hi = Math.max(t0, t1); return w.axis === 'x' ? [a, lo, b, hi] : [lo, a, hi, b]; }, way = (p: One, high: boolean) => { const m = (p.o.a + p.o.b) / 2, k = Math.min(0.35, m - p.o.a - 0.08); return box(p, high, m - k, m + k, 0.8); }; // the middle of a wide arch is enough to get through
  for (const d of [...all].sort((p, q) => Math.min(p.w.low, p.w.high) - Math.min(q.w.low, q.w.high))) {
    if (d.o.kind !== 'door') continue;
    const swing = swingOf(plan, d.w, d.o), hinge = hingeOf(d.w, d.o), free = !d.o.o.swing && d.w.low >= 0 && d.w.high >= 0, tries: ['low' | 'high', 'a' | 'b'][] = [[swing, hinge]], other = hinge === 'a' ? 'b' : 'a', back = swing === 'low' ? 'high' : 'low';
    if (!d.o.o.hinge) tries.push([swing, other]); if (free) { tries.push([back, hinge]); if (!d.o.o.hinge) tries.push([back, other]); }
    let best = tries[0], least = Infinity, mine: { room: number; leaf: Box } | null = null;
    for (const t of tries) {
      const high = t[0] === 'high', room = high ? d.w.high : d.w.low, at = t[1] === 'a' ? d.o.a + 0.03 : d.o.b - 0.03, leaf = box(d, high, at - 0.05, at + 0.05, d.o.b - d.o.a - 0.05); let n = 0;
      for (const p of all) if (p !== d) for (const h of [false, true]) if ((h ? p.w.high : p.w.low) === room && p.w.level === d.w.level && meet(leaf, way(p, h))) n++;
      for (const e of done) { if (e.room === room && meet(leaf, e.leaf)) n++; for (const h of [false, true]) if ((h ? d.w.high : d.w.low) === e.room && meet(e.leaf, way(d, h))) n++; }
      if (n < least) { least = n; best = t; mine = { room, leaf }; }
      if (!n) break;
    }
    if (best !== tries[0]) { d.o.o.swing = best[0]; d.o.o.hinge = best[1]; }
    if (mine) done.push(mine);
  }
}
export function swingOf(plan: Plan, w: Wall, o: Opening): 'low' | 'high' { return o.o.swing ?? (w.low < 0 ? 'high' : w.high < 0 ? 'low' : plan.rooms[w.low].type === 'hallway' ? 'high' : 'low'); }
/** Lining and casing of a doorway; frame, sashes, panes and sills of a window. */
function opening(s: Shell, w: Wall, o: Opening): void {
  const { b, look, plan } = s, y = plan.levels[w.level].y, out = s.outside?.depth ?? HALF, lo = w.c - (w.low < 0 ? out : HALF), hi = w.c + (w.high < 0 ? out : HALF), side = (room: number) => (room >= 0 ? s.rooms[room] : null), first = w.low >= 0 ? w.low : w.high, trim = side(first)!.trim, x = w.axis === 'x';
  const bx = (m: Mat, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, faces?: string, grain?: 'x' | 'y' | 'z', shade?: number) => { if (x) b.box(m, a0, y + h0, d0, a1, y + h1, d1, faces, grain, shade); else b.box(m, d0, y + h0, a0, d1, y + h1, a1, faces, grain === 'x' ? 'z' : grain, shade); };
  b.zone = s.zone(first);
  const J = 0.028, mid = (o.a + o.b) / 2, zoneOf = (room: number) => { b.zone = room >= 0 ? s.zone(room) : 'outside'; };
  const age = side(first)!.age, tone = 1 - age * 0.3;
  /** Flat boards round the opening on both faces of the wall. */
  const casing = (room: number, face: number, sign: number, width: number, thick: number, sill: boolean) => {
    const m = room >= 0 ? s.rooms[room].trim : s.outside?.trim;
    if (!m) return;
    zoneOf(room);
    const f = face + thick * sign, k = room >= 0 ? 1 - s.rooms[room].age * 0.3 : 1 - (s.outside?.age ?? 0) * 0.3, bottom = sill ? o.y0 : o.y0;
    bx(m, o.a - width, bottom, face, o.a + 0.006, o.y1 - 0.006, f, undefined, 'y', k); bx(m, o.b - 0.006, bottom, face, o.b + width, o.y1 - 0.006, f, undefined, 'y', k);
    bx(m, o.a - width - 0.012, o.y1 - 0.006, face, o.b + width + 0.012, o.y1 + width + 0.012, f + 0.006 * sign, undefined, 'x', k);
  };
  if (o.kind !== 'window') {
    b.zone = s.zone(first);
    bx(trim, o.a, 0, lo, o.a + J, o.y1, hi, undefined, 'y', tone); bx(trim, o.b - J, 0, lo, o.b, o.y1, hi, undefined, 'y', tone); bx(trim, o.a, o.y1 - J, lo, o.b, o.y1, hi, undefined, 'x', tone);
    casing(w.low, lo, -1, 0.075, 0.016, false); casing(w.high, hi, 1, 0.075, 0.016, false);
    b.zone = s.zone(first);
    bx(look.has('floor_wood_worn') ? look.tile('floor_wood_worn', { tint: '#9a7a5c', age: 0.7 }) : trim, o.a, 0, lo + 0.005, o.b, 0.012, hi - 0.005, 'Y' + (x ? 'zZ' : 'xX'), 'x', 0.8);
    s.solids.box('wood', ...(x ? [o.a - 0.001, y - 0.3, lo] : [lo, y - 0.3, o.a - 0.001]) as V3, ...(x ? [o.b + 0.001, y + 0.004, hi] : [hi, y + 0.004, o.b + 0.001]) as V3);
    /** Solid part of the frame: along the wall, up, and through it. */
    const hard = (a0: number, h0: number, d0: number, a1: number, h1: number, d1: number) => { if (x) s.solids.box('wood', a0, y + h0, d0, a1, y + h1, d1); else s.solids.box('wood', d0, y + h0, a0, d1, y + h1, a1); };
    if (o.kind === 'door') { hard(o.a - 0.01, -0.02, lo, o.a + J, o.y1, hi); hard(o.b - J, -0.02, lo, o.b + 0.01, o.y1, hi); hard(o.a, o.y1 - J, lo, o.b, o.y1 + 0.01, hi); } // nobody is seen, or shot, past the edge of a shut door
    if (o.kind === 'door') { // strips the leaf shuts against, so no light shows round it
      const k = swingOf(plan, w, o) === 'high' ? 1 : -1, d0 = w.c + k * (HALF - 0.041), d1 = d0 - k * 0.034, p = Math.min(d0, d1), q = Math.max(d0, d1);
      b.zone = s.zone(first); bx(trim, o.a + J, 0, p, o.a + J + 0.013, o.y1 - J, q, undefined, 'y', tone * 0.92); bx(trim, o.b - J - 0.013, 0, p, o.b - J, o.y1 - J, q, undefined, 'y', tone * 0.92); bx(trim, o.a + J, o.y1 - J - 0.013, p, o.b - J, o.y1 - J, q, undefined, 'x', tone * 0.92); bx(trim, o.a + J, 0, p, o.b - J, 0.022, q, undefined, 'x', tone * 0.8);
      hard(o.a, 0, p, o.a + J + 0.013, o.y1, q); hard(o.b - J - 0.013, 0, p, o.b, o.y1, q); hard(o.a, o.y1 - J - 0.013, p, o.b, o.y1, q);
    }
    if (o.kind === 'door') s.doors.push({ wall: w, o, level: w.level, x: x ? mid : w.c, y, z: x ? w.c : mid, width: o.b - o.a - 2 * J, height: o.y1 - J });
    return;
  }
  // A window: the sash sits near the outside of the wall; indoors it has a sill to put things on.
  const inHigh = w.high >= 0, room = inHigh ? w.high : w.low, way = inHigh ? 1 : -1, face = inHigh ? hi : lo, outer = inHigh ? lo : hi, R = s.rooms[room], width = o.b - o.a, height = o.y1 - o.y0, at = outer + (o.o.deep ?? 0.075) * way, kind = (o.o.style ?? 'sash') as string;
  b.zone = s.zone(room);
  const D = 0.035, F = 0.04, sash = look.paint(o.o.color ?? '#d8d3c6', { rough: 0.5, age: 0.3 + R.age * 0.7 }), pane = look.glass(clamp(0.1 + R.age * 0.5, 0, 0.6));
  bx(trim, o.a, o.y0, lo, o.a + F * 0.6, o.y1, hi, undefined, 'y', tone); bx(trim, o.b - F * 0.6, o.y0, lo, o.b, o.y1, hi, undefined, 'y', tone); bx(trim, o.a, o.y1 - F * 0.6, lo, o.b, o.y1, hi, undefined, 'x', tone); bx(trim, o.a, o.y0, lo, o.b, o.y0 + 0.02, hi, undefined, 'x', tone);
  const frame = (a0: number, h0: number, a1: number, h1: number, d: number, cols: number, rows: number, rail = 0.045) => {
    const z0 = d - D / 2, z1 = d + D / 2;
    bx(sash, a0, h0, z0, a0 + rail, h1, z1, undefined, 'y'); bx(sash, a1 - rail, h0, z0, a1, h1, z1, undefined, 'y'); bx(sash, a0, h0, z0, a1, h0 + rail * 1.2, z1, undefined, 'x'); bx(sash, a0, h1 - rail, z0, a1, h1, z1, undefined, 'x');
    for (let i = 1; i < cols; i++) { const c = a0 + ((a1 - a0) * i) / cols; bx(sash, c - 0.011, h0, d - 0.01, c + 0.011, h1, d + 0.01, undefined, 'y'); }
    for (let i = 1; i < rows; i++) { const c = h0 + ((h1 - h0) * i) / rows; bx(sash, a0, c - 0.011, d - 0.01, a1, c + 0.011, d + 0.01, undefined, 'x'); }
    if (o.o.broken && s.rng.chance(o.o.broken)) return;
    const q: V3[] = x ? (way > 0 ? [[a0, y + h0, d], [a1, y + h0, d], [a1, y + h1, d], [a0, y + h1, d]] : [[a1, y + h0, d], [a0, y + h0, d], [a0, y + h1, d], [a1, y + h1, d]]) : way > 0 ? [[d, y + h0, a1], [d, y + h0, a0], [d, y + h1, a0], [d, y + h1, a1]] : [[d, y + h0, a0], [d, y + h0, a1], [d, y + h1, a1], [d, y + h1, a0]];
    b.quad(pane, q, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  };
  const open = kind === 'open'; // a hole in a mud wall: one can see, shoot and be shot through it
  const cols = o.o.cols ?? (width > 1.3 ? 1 : 2), rows = o.o.rows ?? 1, a0 = o.a + F * 0.6, a1 = o.b - F * 0.6, h0 = o.y0 + 0.02, h1 = o.y1 - F * 0.6;
  if (open) { /* no frame, no pane */ } else if (kind === 'sash') {
    const n = Math.max(1, Math.round(width / 1.15)), up = o.o.open ? 0.32 * (h1 - h0) : 0;
    for (let i = 0; i < n; i++) { const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n, m = (h0 + h1) / 2; frame(p, m - 0.02, q, h1, at, cols, rows); frame(p, h0 + up, q, m + 0.02 + up, at + D * way, cols, rows); if (i) bx(sash, p - 0.03, h0, at - 0.03, p + 0.03, h1, at + 0.06, undefined, 'y'); }
  } else if (kind === 'fixed') { const n = Math.max(1, Math.round(width / 1.6)); for (let i = 0; i < n; i++) frame(a0 + ((a1 - a0) * i) / n, h0, a0 + ((a1 - a0) * (i + 1)) / n, h1, at, cols, rows, 0.05); }
  else { frame(a0, h0, (a0 + a1) / 2 + 0.02, h1, at, 1, rows); frame((a0 + a1) / 2 - 0.02, h0, a1, h1, at + D * way, 1, rows); } // slider
  if (!open) casing(room, face, way, 0.07, 0.016, true);
  zoneOf(room);
  if (!open) { const p = face + 0.05 * way; bx(trim, o.a - 0.1, o.y0 - 0.028, Math.min(at + 0.03 * way, p), o.b + 0.1, o.y0 + 0.002, Math.max(at + 0.03 * way, p), undefined, 'x', tone); bx(trim, o.a - 0.07, o.y0 - 0.1, Math.min(face, face + 0.014 * way), o.b + 0.07, o.y0 - 0.028, Math.max(face, face + 0.014 * way), undefined, 'x', tone); }
  if (s.outside) {
    b.zone = 'outside';
    const m = s.outside.trim, f = outer - 0.02 * way, k = 1 - s.outside.age * 0.25;
    if (!s.outside.lintel) { bx(m, o.a - 0.09, o.y0, Math.min(outer, f), o.a, o.y1, Math.max(outer, f), undefined, 'y', k); bx(m, o.b, o.y0, Math.min(outer, f), o.b + 0.09, o.y1, Math.max(outer, f), undefined, 'y', k); bx(m, o.a - 0.11, o.y1, Math.min(outer, f), o.b + 0.11, o.y1 + 0.1, Math.max(outer, f - 0.008 * way), undefined, 'x', k); }
    else bx(s.outside.lintel, o.a - 0.12, o.y1, Math.min(outer, f), o.b + 0.12, o.y1 + 0.19, Math.max(outer, f), undefined, 'x', k);
    const sl = outer - 0.06 * way; bx(s.outside.sill ?? m, o.a - 0.1, o.y0 - 0.07, Math.min(outer + 0.07 * way, sl), o.b + 0.1, o.y0, Math.max(outer + 0.07 * way, sl), undefined, 'x', k);
    if (s.outside.shutters && width < 1.4) for (const e of [o.a - 0.1 - width * 0.42, o.b + 0.1]) { const g = outer - 0.03 * way, W = width * 0.42, lo2 = Math.min(outer, g), hi2 = Math.max(outer, g), sh = s.outside.shutters; bx(sh, e, o.y0 - 0.03, lo2, e + W, o.y1 + 0.03, hi2, undefined, 'y', 0.8); for (let q = o.y0 + 0.05; q < o.y1 - 0.04; q += 0.055) bx(sh, e + 0.04, q, Math.min(g, g - 0.01 * way), e + W - 0.04, q + 0.035, Math.max(g, g - 0.01 * way), undefined, 'x', 1.05); }
  }
  if (!open) s.solids.box('glass', ...(x ? [o.a, y + o.y0, at - 0.01] : [at - 0.01, y + o.y0, o.a]) as V3, ...(x ? [o.b, y + o.y1, at + 0.01] : [at + 0.01, y + o.y1, o.b]) as V3);
  s.windows.push({ wall: w, o, level: w.level, inside: room, x: x ? mid : at, y: y + (o.y0 + o.y1) / 2, z: x ? at : mid, way, width: width - 2 * F, height: height - 2 * F, veil: { net: false, cloth: [] } });
}

/** A straight flight with treads, risers, strings, rail and balusters; walked on as a slope. */
function stairs(s: Shell, st: Plan['stairs'][number]): void {
  const { b, solids, look, plan, rng } = s, L = plan.levels[st.level], top = plan.levels[st.level + 1];
  if (!top) return;
  const [x0, z0, x1, z1] = st.rect, H = top.y - L.y, alongZ = st.up === 'n' || st.up === 's', len = alongZ ? z1 - z0 : x1 - x0, n = Math.max(3, Math.round(H / 0.19)), rise = H / n, run = len / (n - 0.0), R = s.rooms[st.room], wide = alongZ ? x1 - x0 : z1 - z0;
  /** From the foot: how far along, how far across, height above the lower floor. */
  const P = (l: number, c: number, y: number): V3 => (st.up === 'n' ? [x0 + c, L.y + y, z1 - l] : st.up === 's' ? [x1 - c, L.y + y, z0 + l] : st.up === 'e' ? [x0 + l, L.y + y, z0 + c] : [x1 - l, L.y + y, z1 - c]);
  const box = (m: Mat, l0: number, c0: number, h0: number, l1: number, c1: number, h1: number, grain: 'long' | 'cross' | 'y' = 'cross', shade = 1) => { const p = P(l0, c0, h0), q = P(l1, c1, h1); b.box(m, p[0], p[1], p[2], q[0], q[1], q[2], 'xXyYzZ', grain === 'y' ? 'y' : (grain === 'long') === alongZ ? 'z' : 'x', shade); };
  b.zone = s.zone(st.room);
  const tread = R.age > 0.75 && look.has('wood_paint_peeling') ? look.tile('wood_paint_peeling', { age: 0.9 }) : look.has('floor_wood_worn') ? look.tile('floor_wood_worn', { tint: '#b08e6c', age: 0.35 + R.age * 0.6 }) : R.trim, white = R.trim, inset = 0.03;
  // Which sides are open? A wall is there when another room, or outdoors, lies beyond.
  const beyond = (c: number, l: number) => { const p = P(l, c, 0); return plan.at(st.level, p[0], p[2]); }, openLeft = beyond(-0.03, len / 2) === st.room, openRight = beyond(wide + 0.03, len / 2) === st.room;
  const c0 = openLeft ? 0.0 : HALF, c1 = wide - (openRight ? 0.0 : HALF);
  for (let i = 0; i < n; i++) {
    const l = i * run, h = (i + 1) * rise, wear = 0.8 + 0.25 * rng.next();
    if (i < n - 1) box(tread, l - 0.03, c0 + (openLeft ? inset : 0), h - 0.032, l + run + 0.01, c1 - (openRight ? inset : 0), h, 'cross', wear);
    box(white, l, c0 + inset, i * rise, l + 0.018, c1 - inset, h - 0.032, 'cross', 1 - R.age * 0.4);
  }
  // Strings along both sides, as a row of slanted boards; the space below an open side is closed.
  const slope = H / len, string = (c: number, out: number, open: boolean) => {
    const p = (l: number, up: number, cc: number): V3 => P(l, cc, l * slope + up), a = open ? -0.34 : -0.02, e = open ? 0.12 : 0.3, m = white, d = c + out * 0.028;
    const q = (cc: number, flip: boolean) => { const v: V3[] = [p(0, a, cc), p(len, a, cc), p(len, e, cc), p(0, e, cc)]; for (const k of v) k[1] = Math.max(k[1], L.y); b.quad(m, flip ? [v[1], v[0], v[3], v[2]] : v, [[0, 0], [len, 0], [len, 0.3], [0, 0.3]]); };
    q(d, true); q(d, false); q(c, true); q(c, false);
    b.quad(m, [p(0, e, c), p(len, e, c), p(len, e, d), p(0, e, d)], [[0, 0], [len, 0], [len, 0.03], [0, 0.03]]); b.quad(m, [p(0, e, d), p(len, e, d), p(len, e, c), p(0, e, c)], [[0, 0], [len, 0], [len, 0.03], [0, 0.03]]);
  };
  string(openLeft ? 0 : HALF, 1, openLeft); string(openRight ? wide : wide - HALF, -1, openRight);
  // The paint has gone where feet go, and hands have gone along the walls: all of it by a chance of its own.
  const stair = R.age > 0.25 && look.worn('stair'), hand = R.age > 0.35 && look.worn('hands'), own = rng.fork('worn'), four = (m: typeof stair & object, q: [V3, V3, V3, V3]) => b.quad(m.material, q, [[m.at[0], m.at[3]], [m.at[2], m.at[3]], [m.at[2], m.at[1]], [m.at[0], m.at[1]]]);
  /** Four corners seen from where they are to be seen. */
  const seen = (q: [V3, V3, V3, V3], n: V3): [V3, V3, V3, V3] => { const [a, c, , e] = q, u = c.map((v, i) => v - a[i]), w = e.map((v, i) => v - a[i]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; return f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0 ? q : [q[1], q[0], q[3], q[2]]; };
  if (stair) b.tinted(1.35, () => { for (let i = 0; i < n - 1; i++) { const l = i * run, h = (i + 1) * rise + 0.0025, m = (c0 + c1) / 2 + own.bell(0.05), w = Math.min(0.36, (c1 - c0) * 0.42) * own.range(0.8, 1.15); four(stair, seen([P(l - 0.03, m - w, h), P(l - 0.03, m + w, h), P(l + run * 0.95, m + w, h), P(l + run * 0.95, m - w, h)], [0, 1, 0])); } });
  if (hand) b.tinted(1.7 - R.age * 0.7, () => { for (const [c, out, open] of [[HALF + 0.004, 1, openLeft], [wide - HALF - 0.004, -1, openRight]] as const) if (!open) for (let l = 0.1; l < len - 0.5; l += 0.78) { if (own.chance(0.25)) continue; const e = P(0, 1, 0), o = P(0, 0, 0), y = own.range(0.86, 1), at = (d: number, up: number): V3 => P(l + d, c, (l + d) * slope + up); four(hand, seen([at(0, y), at(0.9, y), at(0.9, y + 0.34), at(0, y + 0.34)], [(e[0] - o[0]) * out, 0, (e[2] - o[2]) * out])); } });
  const rail = look.paint('#5a3a24', { rough: 0.35, age: 0.3 + R.age * 0.5 });
  const closeBelow = (c: number, flip: boolean) => { // panel under an open flight
    const m = R.lower?.material ?? R.wall, t = 1 / ((m.userData.metres as number) ?? 1), part = b.part(m), dir: V3 = alongZ ? [st.up === 'n' ? (flip ? 1 : -1) : flip ? -1 : 1, 0, 0] : [0, 0, st.up === 'e' ? (flip ? 1 : -1) : flip ? -1 : 1], pts: [number, number][] = [[0.3 / slope, 0], [len, 0], [len, H - 0.3]];
    const id = pts.map(([l, h]) => { const q = P(l, c, h); return b.vertex(part, ...q, ...dir, l * t, -h * t, 0.92); });
    part.idx.push(id[0], id[1], id[2], id[0], id[2], id[1]);
  };
  const banister = (c: number) => {
    if (R.broken && rng.chance(0.4)) return;
    for (let i = 0; i < n - 1; i++) for (const k of [0.25, 0.75]) { if (R.age > 0.6 && rng.chance(0.25)) continue; const l = (i + k) * run, q = P(l, c, (i + 1) * rise), tall = 0.86 - k * rise + rise * 0.5; b.block(white, q[0], q[1], q[2], 0.028, tall - 0.02, 0.028, 'xXzZ', 'y', 1 - R.age * 0.3); }
    b.bar(rail, [P(-0.02, c, rise + 0.84), P(len - run, c, H + 0.84 - 0.0)], 0.028, 8);
    const q = P(-0.06, c, 0); b.block(white, q[0], q[1], q[2], 0.09, 1.12, 0.09, undefined, 'y', 1 - R.age * 0.3); b.block(rail, q[0], q[1] + 1.12, q[2], 0.11, 0.03, 0.11);
    solids.hexa('wood', [P(0, c - 0.03, 0), P(len, c - 0.03, H), P(len, c + 0.03, H), P(0, c + 0.03, 0), P(0, c - 0.03, 1.0), P(len, c - 0.03, H + 0.95), P(len, c + 0.03, H + 0.95), P(0, c + 0.03, 1.0)]);
  };
  if (openLeft) { closeBelow(0.004, false); banister(0.03); } if (openRight) { closeBelow(wide - 0.004, true); banister(wide - 0.03); }
  if (!openLeft && !openRight) b.bar(rail, [P(0.1, wide - HALF - 0.06, 0.95), P(len - 0.1, wide - HALF - 0.06, H + 0.85)], 0.022, 8);
  { const [fx, fy, fz] = P(0, wide / 2, 0), [tx, , tz] = P(1, wide / 2, 0); s.flights.push({ foot: new Vector3(fx, fy, fz), dir: new Vector3(tx - fx, 0, tz - fz), wide, run, rise, n }); }
  solids.hexa('wood', [P(-0.12, 0, -0.05), P(len, 0, -0.05), P(len, wide, -0.05), P(-0.12, wide, -0.05), P(-0.12, 0, 0), P(len, 0, H), P(len, wide, H), P(-0.12, wide, 0)]);
  // Upstairs: a railing round the hole, except where one arrives.
  const up = st.level + 1, room = plan.at(up, (x0 + x1) / 2, (z0 + z1) / 2), arrive = P(len + 0.03, wide / 2, 0);
  void arrive;
  if (room >= 0) {
    b.zone = s.zone(room);
    const guard = (p: V3, q: V3) => { const y = top.y, d = Math.hypot(q[0] - p[0], q[2] - p[2]), k = Math.max(1, Math.round(d / 0.13)); for (let i = 0; i <= k; i++) { if (R.age > 0.6 && rng.chance(0.2)) continue; const f = i / k; b.block(white, p[0] + (q[0] - p[0]) * f, y, p[2] + (q[2] - p[2]) * f, i % k ? 0.028 : 0.08, i % k ? 0.88 : 1.0, i % k ? 0.028 : 0.08, undefined, 'y', 1 - R.age * 0.3); } b.bar(rail, [[p[0], y + 0.9, p[2]], [q[0], y + 0.9, q[2]]], 0.028, 8); solids.box('wood', Math.min(p[0], q[0]) - 0.03, y, Math.min(p[2], q[2]) - 0.03, Math.max(p[0], q[0]) + 0.03, y + 0.95, Math.max(p[2], q[2]) + 0.03); };
    const free = (l: number, c: number) => { const p = P(l, c, 0); return plan.at(up, p[0], p[2]) === room; };
    if (free(len / 2, -0.05)) guard(P(0, 0, 0), P(len, 0, 0)); if (free(len / 2, wide + 0.05)) guard(P(0, wide, 0), P(len, wide, 0)); if (free(-0.05, wide / 2)) guard(P(0, 0, 0), P(0, wide, 0));
  }
}
/** Picture `i` of the sheet of windows as seen from the street. */
export const windowPicture = (i: number): Rect => cellOf(i, 4, 2, 0.01);
