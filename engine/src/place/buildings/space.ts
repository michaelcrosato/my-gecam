import type { Random } from '../../core/random.ts';
import { HALF, type Plan } from './plan.ts';

export interface Edge { axis: 'x' | 'z'; plane: number; sign: number; a: number; b: number; doors: [number, number][]; windows: { a: number; b: number; sill: number; top: number }[]; outer: boolean }
/** Something standing in the room. `facing` in degrees on the plan: 180 looks to +z. */
export interface Spot { x: number; z: number; facing: number; w: number; d: number; h: number; edge: Edge | null; /** Along the edge. */ s: number }
export interface WallWish {
  /** Gap behind it. */
  gap?: number;
  want?: 'corner' | 'middle' | 'window' | 'door' | 'any';
  /** Be close to / far from a point, or across from something. */
  near?: { x: number; z: number } | null; far?: { x: number; z: number } | null; across?: Spot | null; beside?: Spot | null;
  /** Free floor needed in front of it. */
  front?: number;
  /** May stand in front of a window although it is higher than the sill. */
  cover?: boolean; edge?: Edge; loose?: boolean; /** Tries every place, not only the ninety best. */ all?: boolean; /** Somebody must get there from the doors, to use it: a strip behind the dining table may be free and still out of reach. */ reach?: boolean;
  /** Chance of its own, for what comes in later: the places that are looked for afterwards stay the same. */
  rng?: Random;
}
export interface Point { x: number; z: number }
/** From x, z to x, z. */
export type Line = readonly [number, number, number, number];
/** Cells a person takes up on both sides of the one they stand in: 60 cm where there is room, 50 at a pinch. */
type Body = readonly [number, number];
const BODIES: readonly Body[] = [[-3, 2], [-2, 2]], TWO: readonly Body[] = [[-5, 4], [-4, 4], [-4, 3], [-3, 3]], SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** LOOSE: rugs, clothes and toys on the floor. One walks round them, or over them if there is no other way. */
const CELL = 0.1, FREE = 0, WALL = 1, THING = 2, KEEP = 3, LEAF = 4, LOOSE = 5;
const RAD = Math.PI / 180;

/** The floor of one room as squares of 10 cm: what is taken, what must stay clear, and whether one can still get about. */
export class Space {
  readonly edges: Edge[] = [];
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  readonly area: number;
  /** Points that must stay reachable: in front of every door and stair. */
  readonly keys: { x: number; z: number }[] = [];
  private grid: Uint8Array;
  /** The same before anything stood in it: walls and floor. */
  private readonly shell: Uint8Array;
  private nx: number;
  private nz: number;
  private rng: Random;

  /** Halls and landings: two people must get past each other, so a way one metre wide stays free between all doors and stairs, or as wide as the bare walls allow. */
  private readonly hall: boolean;
  constructor(plan: Plan, room: number, rng: Random) {
    this.hall = plan.rooms[room].type === 'hallway';
    const R = plan.rooms[room], L = plan.levels[R.level], X = R.rects.flatMap((r) => [r[0], r[2]]), Z = R.rects.flatMap((r) => [r[1], r[3]]);
    this.rng = rng;
    this.x0 = Math.min(...X); this.x1 = Math.max(...X); this.z0 = Math.min(...Z); this.z1 = Math.max(...Z);
    this.nx = Math.ceil((this.x1 - this.x0) / CELL); this.nz = Math.ceil((this.z1 - this.z0) / CELL);
    this.grid = new Uint8Array(this.nx * this.nz).fill(WALL);
    for (const { wall, high } of plan.around(room)) {
      const sign = high ? 1 : -1, e: Edge = { axis: wall.axis, plane: wall.c + HALF * sign, sign, a: wall.a - plan.end(wall, high, false, HALF), b: wall.b + plan.end(wall, high, true, HALF), doors: [], windows: [], outer: (high ? wall.low : wall.high) < 0 };
      for (const o of wall.openings) if (o.kind === 'window') e.windows.push({ a: o.a, b: o.b, sill: o.y0, top: o.y1 }); else { e.doors.push([o.a, o.b]); this.keys.push(wall.axis === 'x' ? { x: (o.a + o.b) / 2, z: e.plane + 0.4 * sign } : { x: e.plane + 0.4 * sign, z: (o.a + o.b) / 2 }); }
      this.edges.push(e);
    }
    let free = 0;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL;
      if (plan.at(R.level, x, z) !== room) continue;
      if (this.edges.some((e) => { const along = e.axis === 'x' ? x : z, off = ((e.axis === 'x' ? z : x) - e.plane) * e.sign; return along > e.a - 0.02 && along < e.b + 0.02 && off < 0 && off > -HALF - 0.05; })) continue;
      this.grid[j * this.nx + i] = FREE; free++;
    }
    this.area = free * CELL * CELL; this.shell = this.grid.slice();
    for (const s of plan.stairs) if (s.level === R.level || s.level === R.level - 1) {
      this.flights.push({ r: s.rect, up: s.up, high: s.level === R.level && plan.levels[R.level + 1] ? plan.levels[R.level + 1].y - L.y : 0 });
      this.fill((s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2, 0, s.rect[2] - s.rect[0], s.rect[3] - s.rect[1], LOOSE, FREE); // its first steps are floor to walk on: what is solid tells `learn`
      const up = s.level === R.level, cx = (s.rect[0] + s.rect[2]) / 2, cz = (s.rect[1] + s.rect[3]) / 2, k = (up ? 1 : -1) * 0.5, p = s.up === 'n' ? { x: cx, z: up ? s.rect[3] + 0.5 : s.rect[1] - 0.5 } : s.up === 's' ? { x: cx, z: up ? s.rect[1] - 0.5 : s.rect[3] + 0.5 } : s.up === 'e' ? { x: up ? s.rect[0] - 0.5 : s.rect[2] + 0.5, z: cz } : { x: up ? s.rect[2] + 0.5 : s.rect[0] - 0.5, z: cz };
      void k;
      if (this.at(p.x, p.z) !== WALL) { this.keys.push(p); this.fill(p.x, p.z, 0, 0.9, 0.9, KEEP, FREE); }
    }
    void L;
  }
  /** A step inside every doorway: there a body must really have room, too. */
  private readonly steps: Point[] = [];
  private stepsFree(sum: Int32Array, list = this.steps): Point[] { return list.filter((p) => { const i = Math.floor((p.x - this.x0) / CELL), j = Math.floor((p.z - this.z0) / CELL); return [0, 1, -1].some((a) => [0, 1, -1].some((b) => this.clear(sum, i + a, j + b, -3, 2) || this.clear(sum, i + a, j + b, -2, 3))); }); }
  /** Ground a door sweeps, and a step in front of it. */
  keepDoor(x: number, z: number, width: number, axis: 'x' | 'z', sign: number, sweeps: boolean): void { this.steps.push(axis === 'x' ? { x, z: z + sign * 0.58 } : { x: x + sign * 0.58, z }); const d = Math.max(0.94, sweeps ? width + 0.08 : 0); if (axis === 'x') this.fill(x, z + (sign * d) / 2, 0, width + 0.12, d, KEEP, FREE); else this.fill(x + (sign * d) / 2, z, 0, d, width + 0.12, KEEP, FREE); }
  at(x: number, z: number): number { const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? WALL : this.grid[j * this.nx + i]; }

  /**
   * The nearest place to this one where nothing of something so wide and deep stands in a wall. The squares miss a thin thing, and one that is turned a little, or deeper than the shelf it stands on, reaches beyond the
   * place that was measured for it. Asks for no chance.
   */
  roomFor(x: number, z: number, facing: number, w: number, d: number): { x: number; z: number } {
    const floor = (p: number, q: number): boolean => { const i = Math.floor((p - this.x0) / CELL), j = Math.floor((q - this.z0) / CELL); return i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.shell[j * this.nx + i] !== WALL; };
    if (!floor(x, z)) for (let k = 1, there = false; k < 40 && !there; k++) for (let i = 0; i < 16 && !there; i++) { const p = x + k * 0.05 * Math.cos((i * Math.PI) / 8), q = z + k * 0.05 * Math.sin((i * Math.PI) / 8); if (floor(p, q)) { x = p; z = q; there = true; } }
    const a = (180 - facing) * RAD, c = Math.cos(a), n = Math.sin(a);
    for (let k = 0; k < 2; k++) {
      let mx = 0, mz = 0; for (const e of this.edges) {
        const along = e.axis === 'x'; if ((e.plane - (along ? z : x)) * e.sign > 2 * HALF) continue; // it stands beyond that wall
        let deep = 0; for (const i of [-1, 1]) for (const j of [-1, 1]) { const p = (i * w) / 2, q = (j * d) / 2, X = x + p * c + q * n, Z = z - p * n + q * c, s = along ? X : Z; if (s > e.a && s < e.b) deep = Math.max(deep, (e.plane - (along ? Z : X)) * e.sign); }
        if (along) { if (deep > Math.abs(mz)) mz = deep * e.sign; } else if (deep > Math.abs(mx)) mx = deep * e.sign;
      }
      x += mx; z += mz;
    }
    return { x, z };
  }
  private cells(x: number, z: number, facing: number, w: number, d: number, fn: (i: number) => boolean | void): boolean {
    const a = (facing - 180) * RAD, c = Math.cos(a), s = Math.sin(a), r = (Math.abs(w * c) + Math.abs(d * s)) / 2, q = (Math.abs(w * s) + Math.abs(d * c)) / 2;
    const i0 = Math.floor((x - r - this.x0) / CELL), i1 = Math.floor((x + r - this.x0) / CELL), j0 = Math.floor((z - q - this.z0) / CELL), j1 = Math.floor((z + q - this.z0) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.x0 + (i + 0.5) * CELL - x, pz = this.z0 + (j + 0.5) * CELL - z, u = px * c + pz * s, v = -px * s + pz * c;
      if (Math.abs(u) > w / 2 || Math.abs(v) > d / 2) continue;
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) { if (fn(-1) === false) return false; continue; }
      if (fn(j * this.nx + i) === false) return false;
    }
    return true;
  }
  fill(x: number, z: number, facing: number, w: number, d: number, what: number, over = -1): void { this.cells(x, z, facing, w, d, (i) => { if (i >= 0 && (over < 0 || this.grid[i] === over)) this.grid[i] = what; }); }
  /** Is this piece of floor empty? */
  fits(x: number, z: number, facing: number, w: number, d: number, keep = false): boolean { return this.cells(x, z, facing, w - 0.04, d - 0.04, (i) => i >= 0 && (this.grid[i] === FREE || (keep && this.grid[i] === KEEP))); }
  /** Puts something down if it fits and nobody gets walled in. */
  claim(s: Spot, o: { low?: boolean; front?: number } = {}): boolean {
    if (!this.fits(s.x, s.z, s.facing, s.w, s.d)) return false;
    if (o.front) { const a = (180 - s.facing) * RAD, k = (s.d + o.front) / 2; if (!this.fits(s.x + Math.sin(a) * k, s.z + Math.cos(a) * k, s.facing, s.w * 0.8, o.front, true)) return false; }
    if (o.low) { this.fill(s.x, s.z, s.facing, s.w, s.d, LOOSE); return true; }
    return this.settle(s);
  }
  /** The same for something that stands partly under or against other furniture, like a chair at a table. */
  join(s: Spot): boolean { return this.cells(s.x, s.z, s.facing, s.w, s.d, (i) => i >= 0 && this.grid[i] !== WALL && this.grid[i] !== KEEP) && this.settle(s); }
  /** Takes the floor for it, unless somebody would then be walled in. */
  private settle(s: Spot): boolean {
    this.measure();
    const old = this.grid.slice();
    this.fill(s.x, s.z, s.facing, s.w, s.d, THING);
    if (!this.body) return true;
    const f = this.flood(...this.body);
    if (f.all && f.lost <= this.lost + 14 && (!this.two || this.flood(...this.two, true, []).all) && (!this.home || this.spare(this.home))) { this.lost = f.lost; return true; } // no corner where one could stand but not get to
    this.grid = old;
    return false;
  }
  /** What still gets from every door to every other, reckoned before anything stands in the room: `body` with its doors open, in halls also `two` people past each other. */
  private measure(): void {
    if (this.body !== undefined) return;
    const fits = () => BODIES.find(([lo, hi]) => { const f = this.flood(lo, hi); this.lost = f.lost; return f.all; });
    let b = fits(); if (!b && this.leaves.length) { this.leaves.length = 0; b = fits(); } // too small to get round its open doors: shut ones, then
    this.body = b ?? null; const free = this.stepsFree(this.sums()); this.steps.length = 0; this.steps.push(...free); if (this.hall) this.two = TWO.find((k) => this.flood(...k, true, []).all) ?? null;
    const wish = Math.round((Math.min(1.9, Math.max(0.9, Math.sqrt(0.15 * this.area))) / CELL - 1) / 2); for (let k = wish; k > 3 && !this.home; k--) if (this.spare(k)) this.home = k;
  }
  private two: Body | null = null;
  /** Half the side, in squares, of the piece of floor that stays free for whoever is in the room: 0.9 m in a small one, 1.9 m in a large one. */
  private home = 0;
  private spare(k: number): boolean { const { seen } = this.flood(...BODIES[1]), sum = this.sums(this.leaves); for (let c = 0; c < seen.length; c++) if (seen[c] && this.grid[c] !== KEEP && this.clear(sum, c % this.nx, Math.floor(c / this.nx), -k, k)) return true; return false; }
  /** Doors that open into the room, wide open: one must get round them, too. */
  private readonly leaves: Line[] = [];
  leaf(l: Line): void { this.leaves.push(l); }
  /** How wide the way between all doors is now, in metres, round everything solid. */
  get width(): number { const b = [...TWO, ...BODIES].find((k) => this.flood(...k, false, []).all); return b ? (b[1] - b[0] + 1) * CELL : 0; }
  /** Can a person still walk between all doors? */
  open(): boolean { return !this.keys.length || BODIES.some(([lo, hi]) => this.flood(lo, hi).all); }

  /** Squares where something is really solid, whoever put it there. */
  private real: Uint8Array | null = null;
  /** Notes what is solid between knee and shoulder. `cast` tells where a line on the plan meets something, in metres from its start. Says whether it is something else than before. */
  learn(cast: (x0: number, z0: number, x1: number, z1: number, height: number) => number[]): boolean {
    const { nx, nz } = this, real = new Uint8Array(nx * nz), mark = (i: number, j: number) => { if (i >= 0 && j >= 0 && i < nx && j < nz) real[j * nx + i] = 1; };
    for (const h of [0.42, 0.76, 1.1, 1.5]) {
      for (let j = 0; j < nz; j++) { const z = this.z0 + (j + 0.5) * CELL; for (const t of cast(this.x0, z, this.x1, z, h)) mark(Math.floor(t / CELL), j); }
      for (let i = 0; i < nx; i++) { const x = this.x0 + (i + 0.5) * CELL; for (const t of cast(x, this.z0, x, this.z1, h)) mark(i, Math.floor(t / CELL)); }
    }
    // Rays only meet surfaces: whatever they close in and no door leads to is solid, too.
    if (this.keys.length) {
      const seen = new Uint8Array(nx * nz), todo: number[] = [];
      for (const k of this.keys) { const i = Math.floor((k.x - this.x0) / CELL), j = Math.floor((k.z - this.z0) / CELL); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = (j + b) * nx + i + a; if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz && !real[c] && this.grid[c] !== WALL && !seen[c]) { seen[c] = 1; todo.push(c); } } }
      while (todo.length) { const c = todo.pop()!, i = c % nx, j = (c - i) / nx; for (const [a, b] of SIDES) { const k = (j + b) * nx + i + a; if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz && !seen[k] && !real[k] && this.grid[k] !== WALL) { seen[k] = 1; todo.push(k); } } }
      for (let k = 0; k < seen.length; k++) if (!seen[k] && this.grid[k] !== WALL) real[k] = 1;
    }
    const was = this.real; this.real = real; this.got = null; return !was || real.some((v, k) => v !== was[k]);
  }
  /** Can one really get from every door to every other, and to where one stands? */
  passable(): boolean { if (!this.keys.length) return true; this.measure(); return this.flood(...BODIES[1], false).all && (!this.two || this.flood(...this.two, false, []).all) && this.stepsFree(this.sums([], false)).length === this.steps.length; }
  /** Things in the way, by their outlines on the plan: the first one, or two, without which one gets through again. Their squares are free from then on. */
  clearing(things: readonly Line[]): number[] {
    const real = this.real, grid = this.grid;
    if (!real || this.passable()) return [];
    const without = (list: number[]) => { const g = real.slice(), f = grid.slice(); for (const k of list) { const [x0, z0, x1, z1] = things[k]; for (let j = Math.max(0, Math.floor((z0 - this.z0) / CELL)); j <= Math.min(this.nz - 1, Math.floor((z1 - this.z0) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 - this.x0) / CELL)); i <= Math.min(this.nx - 1, Math.floor((x1 - this.x0) / CELL)); i++) { const c = j * this.nx + i; g[c] = 0; if (f[c] === THING) f[c] = FREE; } } this.real = g; this.grid = f; return this.passable(); };
    for (let k = 0; k < things.length; k++) if (without([k])) return [k];
    for (let k = 0; k < things.length; k++) for (let l = k + 1; l < things.length; l++) if (without([k, l])) return [k, l];
    this.real = real; this.grid = grid;
    return [];
  }
  private body: Body | null | undefined;
  private lost = 0;
  /** For every cell, how many taken ones lie before it in both directions: tells with four look-ups whether a square is free. `lines` are extra obstacles, such as open doors. */
  private sums(lines: readonly Line[] = [], plan = true): Int32Array {
    const { nx, nz } = this, n = nx + 1, out = new Int32Array(n * (nz + 1));
    let g = this.grid;
    if (lines.length) { g = g.slice(); for (const [ax, az, bx, bz] of lines) { const k = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05); for (let q = 0; q <= k; q++) { const i = Math.floor((ax + ((bx - ax) * q) / k - this.x0) / CELL), j = Math.floor((az + ((bz - az) * q) / k - this.z0) / CELL); if (i >= 0 && j >= 0 && i < nx && j < nz) g[j * nx + i] = LEAF; } } }
    for (let j = 0; j < nz; j++) { let row = 0; for (let i = 0; i < nx; i++) { const k = j * nx + i, c = g[k]; if (c === WALL || c === THING || (c === LOOSE && plan) || c === LEAF || this.real?.[k]) row++; out[(j + 1) * n + i + 1] = out[j * n + i + 1] + row; } }
    return out;
  }
  private clear(sum: Int32Array, i: number, j: number, lo: number, hi: number): boolean {
    const n = this.nx + 1, a = i + lo, b = j + lo, c = i + hi + 1, d = j + hi + 1;
    return a >= 0 && b >= 0 && c <= this.nx && d <= this.nz && sum[d * n + c] - sum[b * n + c] - sum[d * n + a] + sum[b * n + a] === 0;
  }
  /** Nearest cell to a point where a body fits, or -1. */
  private nearest(sum: Int32Array, x: number, z: number, [lo, hi]: Body, within: number): number {
    const mid = (lo + hi) / 2, i = Math.floor((x - this.x0) / CELL - mid), j = Math.floor((z - this.z0) / CELL - mid);
    for (let r = 0; r <= within; r++) { let best = -1, bd = Infinity; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r && this.clear(sum, i + a, j + b, lo, hi) && a * a + b * b < bd) { bd = a * a + b * b; best = (j + b) * this.nx + i + a; } if (best >= 0) return best; }
    return -1;
  }
  /** Where one gets to from the doors, and how much standing room is cut off. */
  private flood(lo: number, hi: number, plan = true, lines: readonly Line[] = this.leaves): { all: boolean; seen: Uint8Array; lost: number } {
    const { nx, nz } = this, sum = this.sums(lines, plan), seen = new Uint8Array(nx * nz), goals = this.keys.map((k) => this.nearest(sum, k.x, k.z, [lo, hi], 4)), todo = goals.length && goals[0] >= 0 ? [goals[0]] : [];
    if (todo.length) seen[todo[0]] = 1;
    while (todo.length) { const c = todo.pop()!, i = c % nx, j = (c - i) / nx; for (const [a, b] of SIDES) { const k = (j + b) * nx + i + a; if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz && !seen[k] && this.clear(sum, i + a, j + b, lo, hi)) { seen[k] = 1; todo.push(k); } } }
    let lost = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (!seen[j * nx + i] && this.clear(sum, i, j, lo, hi)) lost++;
    return { all: goals.every((g) => g >= 0 && seen[g] === 1), seen, lost };
  }
  /** A way on foot round the furniture, corners cut where there is room. If nobody can stand at the goal, or get there, it ends as near as one can. Null when one is stuck fast. */
  route(from: Point, to: Point, lines: readonly Line[] = []): { way: Point[]; there: boolean } | null {
    let best: { way: Point[]; there: boolean } | null = null, least = Infinity;
    for (const plan of this.real ? [true, false] : [true]) { // round everything first; over rugs and clothes on the floor if there is no other way, or if the goal lies among them
      const sum = this.sums(lines, plan);
      for (const b of BODIES) { const r = this.search(sum, b, from, to); if (!r) continue; const e = r.way[r.way.length - 1], d = Math.hypot(e.x - to.x, e.z - to.z) + (r.there ? 0 : 100); if (d < 0.25) return r; if (d < least - 0.1) { least = d; best = r; } }
    }
    return best;
  }
  private search(sum: Int32Array, body: Body, from: Point, to: Point): { way: Point[]; there: boolean } | null {
    const { nx, nz } = this, [lo, hi] = body, mid = (lo + hi) / 2, start = this.nearest(sum, from.x, from.z, body, 6), wish = this.nearest(sum, to.x, to.z, body, 9);
    if (start < 0) return null;
    let goal = wish >= 0 ? wish : Math.max(0, Math.min(nz - 1, Math.floor((to.z - this.z0) / CELL))) * nx + Math.max(0, Math.min(nx - 1, Math.floor((to.x - this.x0) / CELL)));
    const gi = goal % nx, gj = (goal - gi) / nx, guess = (k: number) => { const a = Math.abs((k % nx) - gi), b = Math.abs(Math.floor(k / nx) - gj); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const cost = new Float32Array(nx * nz).fill(Infinity), back = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz), heap: number[] = [], rank: number[] = [];
    const push = (k: number, f: number) => { let i = heap.length; heap.push(k); rank.push(f); while (i > 0) { const u = (i - 1) >> 1; if (rank[u] <= f) break; heap[i] = heap[u]; rank[i] = rank[u]; i = u; } heap[i] = k; rank[i] = f; };
    const pop = (): number => { const top = heap[0], k = heap.pop()!, f = rank.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && rank[c + 1] < rank[c]) c++; if (rank[c] >= f) break; heap[i] = heap[c]; rank[i] = rank[c]; i = c; } heap[i] = k; rank[i] = f; } return top; };
    cost[start] = 0; push(start, guess(start));
    while (heap.length) {
      const c = pop();
      if (c === goal) break;
      if (done[c]) continue;
      done[c] = 1;
      const i = c % nx, j = (c - i) / nx;
      for (const [a, b] of AROUND) {
        const x = i + a, z = j + b, k = z * nx + x;
        if (x < 0 || z < 0 || x >= nx || z >= nz || done[k] || !this.clear(sum, x, z, lo, hi)) continue;
        const d = cost[c] + (a && b ? 1.414 : 1) * (this.clear(sum, x, z, lo - 3, hi + 3) ? 1 : this.clear(sum, x, z, lo - 1, hi + 1) ? 1.3 : 1.9); // rather not brush along the furniture
        if (d < cost[k]) { cost[k] = d; back[k] = c; push(k, d + guess(k)); }
      }
    }
    const there = wish >= 0 && (goal === start || back[goal] >= 0);
    if (!there) { goal = start; for (let k = 0; k < done.length; k++) if (done[k] && guess(k) < guess(goal)) goal = k; }
    const at = (k: number): Point => ({ x: this.x0 + ((k % nx) + 0.5 + mid) * CELL, z: this.z0 + (Math.floor(k / nx) + 0.5 + mid) * CELL }), way: Point[] = [];
    for (let k = goal; k >= 0; k = back[k]) way.unshift(at(k));
    const straight = (p: Point, q: Point) => { const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.05); for (let s = 0; s <= n; s++) { const t = n ? s / n : 0; if (!this.clear(sum, Math.floor((p.x + (q.x - p.x) * t - this.x0) / CELL - mid), Math.floor((p.z + (q.z - p.z) * t - this.z0) / CELL - mid), lo, hi)) return false; } return true; };
    const out: Point[] = [];
    let p = way[0], i = 0;
    if (Math.hypot(p.x - from.x, p.z - from.z) > 0.12) out.push(p); // step out from between the furniture first
    while (i < way.length - 1) { let j = way.length - 1; while (j > i + 1 && !straight(p, way[j])) j--; out.push((p = way[j])); i = j; }
    if (there && Math.hypot(p.x - to.x, p.z - to.z) < 0.15) { if (out.length) out[out.length - 1] = { x: to.x, z: to.z }; else out.push({ x: to.x, z: to.z }); }
    if (!out.length) out.push(p);
    return { way: out, there };
  }

  /** Best free stretch of wall for something w wide, d deep, h high. Its back is to the wall. */
  wall(w: number, d: number, h: number, o: WallWish = {}): Spot | null {
    const list: { s: Spot; score: number }[] = [], gap = o.gap ?? 0.02, rng = o.rng ?? this.rng;
    for (const e of this.edges) {
      if (o.edge && e !== o.edge) continue;
      for (let s = e.a + w / 2 + 0.01; s <= e.b - w / 2 - 0.01 + 1e-6; s += 0.1) {
        if (e.doors.some(([a, b]) => s + w / 2 > a - 0.09 && s - w / 2 < b + 0.09)) continue;
        const win = e.windows.find((q) => s + w / 2 > q.a - 0.05 && s - w / 2 < q.b + 0.05);
        if (win && h > win.sill + 0.03 && !o.cover) continue;
        const off = e.plane + e.sign * (gap + d / 2), x = e.axis === 'x' ? s : off, z = e.axis === 'x' ? off : s, facing = e.axis === 'x' ? (e.sign > 0 ? 180 : 0) : e.sign > 0 ? 90 : 270;
        let score = rng.next() * 0.35;
        const end = Math.min(s - w / 2 - e.a, e.b - s - w / 2), mid = 1 - Math.abs(s - (e.a + e.b) / 2) / ((e.b - e.a) / 2 + 0.01);
        if (o.want === 'corner') score += 1.2 * Math.exp(-end / 0.25); else if (o.want === 'middle') score += mid + Math.min(1, (e.b - e.a) / 6); else if (o.want === 'window') score += win ? 1.5 : 0; else if (o.want === 'door') { const k = Math.min(9, ...e.doors.map(([a, b]) => Math.min(Math.abs(s - a), Math.abs(s - b)))); score += Math.exp(-k / 0.9) * 1.4; } else score += 0.3 * Math.exp(-end / 0.3);
        if (o.near) score += 1.6 * Math.exp(-Math.hypot(x - o.near.x, z - o.near.z) / 1.4);
        if (o.far) score += Math.min(1.2, Math.hypot(x - o.far.x, z - o.far.z) / 5);
        if (o.across) { const a = (180 - o.across.facing) * RAD, fx = Math.sin(a), fz = Math.cos(a), dx = x - o.across.x, dz = z - o.across.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); score += along > 1.2 ? 2.2 * Math.exp(-side / 0.7) : -1; if (Math.abs(((facing - o.across.facing + 540) % 360) - 180) > 170) score += 0.8; }
        if (o.beside) { const g = Math.hypot(x - o.beside.x, z - o.beside.z) - (w + o.beside.w) / 2; score += (e === o.beside.edge ? 2.2 : 0.4) * Math.exp(-Math.max(0, g) / 0.25); }
        list.push({ s: { x, z, facing, w, d, h, edge: e, s }, score });
      }
    }
    list.sort((p, q) => q.score - p.score);
    for (const { s } of list.slice(0, o.all ? list.length : 90)) { const was = o.reach ? this.grid.slice() : null, { lost } = this; if (!this.claim(s, { front: o.front ?? 0, low: o.loose })) continue; if (!was || this.reached(s)) return s; this.grid = was; this.lost = lost; }
    return null;
  }
  /** Does somebody who comes in by a door get before it, near enough to put a hand on it? */
  private reached(s: Spot): boolean {
    if (!this.keys.length) return true; const { seen } = this.flood(...BODIES[1]), a = (180 - s.facing) * RAD, k = s.d / 2 + 0.35, i = Math.floor((s.x + Math.sin(a) * k - this.x0) / CELL), j = Math.floor((s.z + Math.cos(a) * k - this.z0) / CELL);
    for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) if (i + c >= 0 && i + c < this.nx && j + b >= 0 && j + b < this.nz && seen[(j + b) * this.nx + i + c]) return true; return false;
  }
  /** The same for a game that puts something more into the finished room: it may stand on a rug, and a piece of floor 90 cm wide is enough for whoever is in there. What has been put there since counts. */
  more(w: number, d: number, h: number, o: WallWish): Spot | null {
    const { grid: g, real, home } = this, lay: number[] = []; for (let i = 0; i < g.length; i++) { if (g[i] === LOOSE) { lay.push(i); g[i] = FREE; } if (real?.[i] && g[i] === FREE) g[i] = THING; }
    this.home = Math.min(home, 4); const s = this.wall(w, d, h, { ...o, all: true, reach: !!o.front }); this.home = home; for (const i of lay) if (this.grid[i] === FREE) this.grid[i] = LOOSE; return s;
  }
  /** Somewhere on the open floor; `turn` in degrees or at random. */
  floor(w: number, d: number, h: number, o: { near?: { x: number; z: number } | null; within?: number; facing?: number; loose?: boolean; tries?: number; keep?: boolean; edge?: boolean } = {}): Spot | null {
    for (let i = 0; i < (o.tries ?? 40); i++) {
      const a = this.rng.range(0, Math.PI * 2), r = (o.within ?? 1) * Math.sqrt(this.rng.next()), x = o.near ? o.near.x + Math.cos(a) * r : this.rng.range(this.x0, this.x1), z = o.near ? o.near.z + Math.sin(a) * r : this.rng.range(this.z0, this.z1), facing = o.facing ?? this.rng.range(0, 360), s: Spot = { x, z, facing, w, d, h, edge: null, s: 0 };
      if (o.keep ? this.fits(x, z, facing, w, d, true) : this.claim(s, { low: o.loose })) return s;
    }
    return null;
  }
  /** Some places one can stand on and get to, for whoever wants to choose the best. */
  places(n: number, rng = this.rng): { x: number; z: number }[] {
    const reach = this.keys.length ? this.flood(...BODIES[1]).seen : null, out: { x: number; z: number }[] = [];
    for (let i = 0; i < 400 && out.length < n; i++) { const x = rng.range(this.x0 + 0.3, this.x1 - 0.3), z = rng.range(this.z0 + 0.3, this.z1 - 0.3); if ((!reach || reach[Math.floor((z - this.z0) / CELL) * this.nx + Math.floor((x - this.x0) / CELL)] === 1) && this.fits(x, z, 180, 0.62, 0.62, true) && this.empty(x, z) && !out.some((q) => Math.hypot(q.x - x, q.z - z) < 0.7)) out.push({ x, z }); }
    return out;
  }
  /**
   * Places one can stand on and get to from the doors, out of the doors' way, with as much free floor round them as the room has: up to `wish` metres
   * to every side. A dozen of them, spread over the room.
   */
  roomy(n = 14, wish = 0.9): { x: number; z: number; free: number }[] {
    const { nx, nz } = this, solid = !this.real, sum = this.sums(this.leaves, solid), plan = this.sums(this.leaves), seen = this.keys.length ? this.flood(...BODIES[1], solid).seen : null, most = Math.round(wish / CELL), free = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (seen && !seen[k]) continue; let r = 0; while (r < most && this.clear(sum, i, j, -r - 1, r + 1)) r++; if (r >= 2) free[k] = r; }
    // Out of the doors' way, and not among the clothes on the floor, if there is such a place.
    const out: { x: number; z: number; free: number }[] = [], at = (k: number) => ({ x: this.x0 + ((k % nx) + 0.5) * CELL, z: this.z0 + (Math.floor(k / nx) + 0.5) * CELL, free: (free[k] + 0.5) * CELL }), good = [(k: number) => this.grid[k] !== KEEP && this.clear(plan, k % nx, Math.floor(k / nx), -2, 2), (k: number) => this.grid[k] !== KEEP, () => true];
    for (const ok of good) {
      let top = 0; const list: number[] = []; for (let k = 0; k < free.length; k++) if (free[k] > top && ok(k)) top = free[k];
      if (!top) continue;
      const least = top === most ? top : Math.max(2, top - 1); for (let k = 0; k < free.length; k++) if (free[k] >= least && ok(k)) list.push(k); // in a small room 10 cm less, for a better view
      while (out.length < n && list.length) { let best = 0, far = -1; for (let q = 0; q < Math.min(24, list.length); q++) { const i = this.rng.int(0, list.length - 1), p = at(list[i]), d = Math.min(9, ...out.map((o) => Math.hypot(o.x - p.x, o.z - p.z))); if (d > far) { far = d; best = i; } } out.push(at(list[best])); list.splice(best, 1); }
      break;
    }
    return out;
  }
  /** Nearest place to a point, within `reach` metres, where one can stand and get to from the doors. */
  close(x: number, z: number, reach = 0.6): { x: number; z: number } | null {
    const seen = (this.got ??= this.flood(...BODIES[1], false).seen), i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL), n = Math.round(reach / CELL);
    let best: { x: number; z: number } | null = null, least = Infinity;
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const p = i + a, q = j + b, d = a * a + b * b; if (p >= 0 && q >= 0 && p < this.nx && q < this.nz && d < least && seen[q * this.nx + p]) { least = d; best = { x: this.x0 + (p + 0.5) * CELL, z: this.z0 + (q + 0.5) * CELL }; } }
    return best;
  }
  /** Where one gets to from the doors, round everything solid. Reckoned once, until something solid is added. */
  private got: Uint8Array | null = null;
  /** Is there really nothing solid within arm's reach of the hips? */
  private empty(x: number, z: number): boolean { return !this.real || this.cells(x, z, 180, 0.62, 0.62, (i) => i >= 0 && !this.real![i]); }
  /** A place on the floor for a person: free all round, far from the doors if wanted. */
  stand(o: { near?: { x: number; z: number }; far?: boolean } = {}): { x: number; z: number } {
    let best: { x: number; z: number; score: number } | null = null;
    const slim = BODIES[1], reach = this.keys.length ? this.flood(...slim).seen : null, there = (x: number, z: number) => !reach || reach[Math.floor((z - this.z0) / CELL) * this.nx + Math.floor((x - this.x0) / CELL)] === 1;
    for (let i = 0; i < 260; i++) {
      const x = this.rng.range(this.x0 + 0.3, this.x1 - 0.3), z = this.rng.range(this.z0 + 0.3, this.z1 - 0.3);
      if (!there(x, z) || !this.fits(x, z, 180, 0.62, 0.62, true) || !this.empty(x, z)) continue;
      const wide = this.fits(x, z, 180, 1.1, 1.1, true) ? 0.5 : 0, door = Math.min(6, ...this.keys.map((k) => Math.hypot(k.x - x, k.z - z)));
      const score = wide + (o.near ? 2 * Math.exp(-Math.hypot(x - o.near.x, z - o.near.z) / 0.8) : 0) + (o.far ? door * 0.4 : 0) + this.rng.next() * 0.2;
      if (!best || score > best.score) best = { x, z, score };
    }
    return best ?? this.keys[0] ?? { x: (this.x0 + this.x1) / 2, z: (this.z0 + this.z1) / 2 };
  }
  /** Is there no floor at this place, or closer to it than `room`: the stairs that go up here or come up from below? */
  stairs(x: number, z: number, room = 0): boolean { return this.flights.some(({ r }) => x > r[0] - room && x < r[2] + room && z > r[1] - room && z < r[3] + room); }
  /** The nearest place to this one where something so wide and deep lies on the floor and not over stairs: a rug in a hall. */
  level(x: number, z: number, w: number, d: number): { x: number; z: number } | null {
    const fits = (p: number, q: number): boolean => p - w / 2 > this.x0 - 0.02 && p + w / 2 < this.x1 + 0.02 && q - d / 2 > this.z0 - 0.02 && q + d / 2 < this.z1 + 0.02 && !this.flights.some(({ r }) => p + w / 2 > r[0] + 0.02 && p - w / 2 < r[2] - 0.02 && q + d / 2 > r[1] + 0.02 && q - d / 2 < r[3] - 0.02);
    if (!this.flights.length) return { x, z }; let best: { x: number; z: number } | null = null, least = Infinity; for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const p = x + i * 0.05, q = z + j * 0.05, far = Math.hypot(i, j); if (far < least && fits(p, q)) { least = far; best = { x: p, z: q }; } } return best;
  }
  /** Does what hangs there from the height `y0` up stick in the stairs that climb along this wall? `stands`: somebody has to get at it from the floor before it. */
  private climbed(e: Edge, s: number, w: number, y0: number, stands: boolean): boolean {
    const out = e.plane + e.sign * 0.3; if (stands && [0, -0.4, 0.4].some((d) => this.stairs(e.axis === 'x' ? s + d * w : out, e.axis === 'x' ? out : s + d * w))) return true;
    return this.flights.some(({ r, up, high }) => {
      if (!high) return false; const [a, b, lo, hi] = e.axis === 'x' ? [r[0], r[2], r[1], r[3]] : [r[1], r[3], r[0], r[2]]; if (e.plane < lo - 0.2 || e.plane > hi + 0.2 || s + w / 2 < a || s - w / 2 > b) return false;
      const at = (q: number): number => { const k = Math.min(1, Math.max(0, (q - a) / (b - a))), along = e.axis === 'x' ? up === 'e' || up === 'w' : up === 'n' || up === 's'; return along ? (up === 'e' || up === 's' ? k : 1 - k) * high : (up === 'e' || up === 's') === e.sign < 0 ? high : 0; }; // along it, or across its head or its foot
      return Math.max(at(s - w / 2), at(s + w / 2)) > y0 - 0.12;
    });
  }
  /** Free wall for pictures: stretches without door, window or tall furniture between two heights, and not in the stairs. `stands`: with floor before it. */
  bare(w: number, y0: number, y1: number, tall: readonly Spot[], stands = false): { edge: Edge; s: number } | null { const q = this.wished(w, y0, y1, tall, stands); return q && !q.none ? q : null; }
  /** The same; `none`: there was a place, but only in the stairs. Whoever has more to choose by the same chance goes on as if it had been taken, so that nothing else in the room is another one. */
  wished(w: number, y0: number, y1: number, tall: readonly Spot[], stands = false): { edge: Edge; s: number; none?: boolean } | null {
    const list: { edge: Edge; s: number; score: number }[] = [];
    for (const e of this.edges) for (let s = e.a + w / 2 + 0.12; s <= e.b - w / 2 - 0.12; s += 0.12) {
      if (e.doors.some(([a, b]) => s + w / 2 > a - 0.14 && s - w / 2 < b + 0.14) || e.windows.some((q) => s + w / 2 > q.a - 0.3 && s - w / 2 < q.b + 0.3 && q.top > y0)) continue;
      if (tall.some((t) => t.edge === e && t.h > y0 && s + w / 2 > t.s - t.w / 2 - 0.03 && s - w / 2 < t.s + t.w / 2 + 0.03)) continue;
      if (this.hung.some((q) => q.edge === e && Math.abs(q.s - s) < (q.w + w) / 2 + 0.12 && q.y1 > y0 && q.y0 < y1)) continue;
      const over = tall.find((t) => t.edge === e && Math.abs(t.s - s) < 0.15);
      list.push({ edge: e, s, score: this.rng.next() + (over ? 1.4 : 0) });
    }
    if (!list.length) return null;
    list.sort((p, q) => q.score - p.score);
    const first = list[0], best = list.find((c) => !this.climbed(c.edge, c.s, w, y0, stands) && !this.moved.some((q) => q.edge === c.edge && Math.abs(q.s - c.s) < (q.w + w) / 2 + 0.12 && q.y1 > y0 && q.y0 < y1));
    this.hung.push({ edge: first.edge, s: first.s, w, y0, y1 }); if (!best) return { ...first, none: true }; if (best !== first) this.moved.push({ edge: best.edge, s: best.s, w, y0, y1 });
    return best;
  }
  /** Where things would hang by their chance alone; and where those hang that would have been in the stairs there. */
  readonly hung: { edge: Edge; s: number; w: number; y0: number; y1: number }[] = []; private readonly moved: { edge: Edge; s: number; w: number; y0: number; y1: number }[] = [];
  /** Stairs that go up from here, `high` metres, and those that come up from below, 0. */
  private readonly flights: { r: readonly [number, number, number, number]; up: 'n' | 's' | 'e' | 'w'; high: number }[] = [];
}
