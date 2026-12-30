import { fail, nearest } from '../../core/errors.ts';

/** What a room is for; decides walls, floor, lamps and furniture. */
export const ROOM_TYPES = ['living', 'dining', 'kitchen', 'bedroom', 'child', 'bathroom', 'hallway', 'laundry', 'basement', 'attic', 'garage', 'workshop', 'office', 'shop', 'storage', 'closet', 'empty'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];
/** Letters for text plans. A second bedroom is written b, a third 3, ... with `rooms: { b: 'bedroom' }`. */
export const LETTERS: Record<string, RoomType> = { L: 'living', D: 'dining', K: 'kitchen', B: 'bedroom', C: 'child', W: 'bathroom', H: 'hallway', U: 'laundry', M: 'basement', A: 'attic', G: 'garage', T: 'workshop', O: 'office', S: 'shop', R: 'storage', X: 'closet', E: 'empty' };

export interface PlanRoom { key: string; type: RoomType; name: string; level: number; rects: [number, number, number, number][]; extra: Record<string, any> }
export interface Stairs { level: number; rect: [number, number, number, number]; /** Way up: n s e w. */ up: 'n' | 's' | 'e' | 'w'; room: number }
export interface Opening { kind: 'door' | 'arch' | 'window'; a: number; b: number; y0: number; y1: number; o: Record<string, any> }
/** Part of a wall between the same two rooms. axis x: runs along x at z = c, `low` is the room to the north; axis z: runs along z at x = c, `low` is to the west. -1 is outdoors. */
export interface Wall { level: number; axis: 'x' | 'z'; c: number; a: number; b: number; low: number; high: number; openings: Opening[] }
export interface Level { y: number; height: number; xs: number[]; zs: number[]; cell: Int16Array }

/** Half a partition wall; and how far an outside wall reaches beyond the middle line. */
export const HALF = 0.06;
export const EPS = 1e-3;
const WHERE = 'place.rooms';

const uniq = (v: number[]) => v.sort((p, q) => p - q).filter((x, i, all) => !i || x - all[i - 1] > EPS);

/** A building as rooms on levels. Everything else (walls, corners, floors) follows from it. No drawing here. */
export class Plan {
  readonly rooms: PlanRoom[];
  readonly stairs: Stairs[];
  readonly levels: Level[] = [];
  readonly walls: Wall[] = [];

  constructor(rooms: PlanRoom[], stairs: Stairs[], heights: { y: number; height: number }[]) {
    this.rooms = rooms; this.stairs = stairs;
    heights.forEach((h, level) => {
      const xs: number[] = [], zs: number[] = [];
      for (const r of rooms) if (r.level === level) for (const q of r.rects) { xs.push(q[0], q[2]); zs.push(q[1], q[3]); }
      for (const s of stairs) if (s.level === level || s.level === level - 1) { xs.push(s.rect[0], s.rect[2]); zs.push(s.rect[1], s.rect[3]); }
      const X = uniq(xs), Z = uniq(zs), nx = Math.max(0, X.length - 1), nz = Math.max(0, Z.length - 1), cell = new Int16Array(nx * nz).fill(-1);
      rooms.forEach((r, i) => { if (r.level === level) for (const q of r.rects) for (let j = 0; j < nz; j++) for (let k = 0; k < nx; k++) { const x = (X[k] + X[k + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2; if (x > q[0] && x < q[2] && z > q[1] && z < q[3]) cell[j * nx + k] = i; } });
      this.levels.push({ y: h.y, height: h.height, xs: X, zs: Z, cell });
      this.build(level);
    });
  }
  /** Room at a point of a level, -1 outdoors. */
  at(level: number, x: number, z: number): number {
    const l = this.levels[level];
    if (!l) return -1;
    let i = -1, j = -1;
    for (let k = 0; k + 1 < l.xs.length; k++) if (x >= l.xs[k] && x < l.xs[k + 1]) i = k; // a point on a line belongs to the far side, never to nobody
    for (let k = 0; k + 1 < l.zs.length; k++) if (z >= l.zs[k] && z < l.zs[k + 1]) j = k;
    return i < 0 || j < 0 ? -1 : l.cell[j * (l.xs.length - 1) + i];
  }
  private build(level: number): void {
    const { xs, zs } = this.levels[level], add = (axis: 'x' | 'z', c: number, a: number, b: number, low: number, high: number) => {
      const last = this.walls[this.walls.length - 1];
      if (last && last.level === level && last.axis === axis && last.c === c && Math.abs(last.b - a) < EPS && last.low === low && last.high === high) last.b = b;
      else this.walls.push({ level, axis, c, a, b, low, high, openings: [] });
    };
    for (const z of zs) for (let i = 0; i + 1 < xs.length; i++) { const x = (xs[i] + xs[i + 1]) / 2, n = this.at(level, x, z - 2 * EPS), s = this.at(level, x, z + 2 * EPS); if (n !== s) add('x', z, xs[i], xs[i + 1], n, s); }
    for (const x of xs) for (let j = 0; j + 1 < zs.length; j++) { const z = (zs[j] + zs[j + 1]) / 2, w = this.at(level, x - 2 * EPS, z), e = this.at(level, x + 2 * EPS, z); if (w !== e) add('z', x, zs[j], zs[j + 1], w, e); }
  }
  /** How far a wall's face runs past (+) or stops short of (-) the end of its middle line, for a face `off` away from that line. */
  end(w: Wall, high: boolean, far: boolean, off: number): number {
    const room = high ? w.high : w.low, e = far ? w.b + 2 * EPS : w.a - 2 * EPS, s = high ? 2 * EPS : -2 * EPS;
    const beside = w.axis === 'x' ? this.at(w.level, e, w.c + s) : this.at(w.level, w.c + s, e), across = w.axis === 'x' ? this.at(w.level, e, w.c - s) : this.at(w.level, w.c - s, e);
    return beside !== room ? -off : across === room ? off : 0;
  }
  /** Walls that touch a room, with the side it is on. */
  around(room: number): { wall: Wall; high: boolean }[] { return this.walls.filter((w) => w.low === room || w.high === room).map((wall) => ({ wall, high: wall.high === room })); }
  between(a: number, b: number): Wall[] { return this.walls.filter((w) => (w.low === a && w.high === b) || (w.low === b && w.high === a)); }

  /** Puts an opening into a wall if there is room for it. */
  open(w: Wall, kind: Opening['kind'], middle: number, width: number, y0: number, y1: number, o: Record<string, any> = {}, margin = 0.1): Opening | null {
    const lo = w.a + HALF + margin, hi = w.b - HALF - margin;
    if (hi - lo < width) return null;
    const m = Math.min(hi - width / 2, Math.max(lo + width / 2, middle)), a = m - width / 2, b = m + width / 2;
    if (w.openings.some((q) => a < q.b + 0.12 && b > q.a - 0.12)) return null;
    for (const s of this.stairs) { // nothing opens onto a flight of stairs, on either storey
      if (s.level !== w.level && s.level !== w.level - 1) continue;
      const [x0, z0, x1, z1] = s.rect, along = w.axis === 'x' ? [x0, x1] : [z0, z1], across = w.axis === 'x' ? [z0, z1] : [x0, x1];
      if (kind !== 'window' && w.c > across[0] - EPS && w.c < across[1] + EPS && a < along[1] - EPS && b > along[0] + EPS) return null;
    }
    const q: Opening = { kind, a, b, y0, y1, o };
    w.openings.push(q);
    return q;
  }
  /** Rooms that can be reached from one another through doors, as sets. */
  connected(from: number): Set<number> {
    const seen = new Set([from]), todo = [from], links: [number, number][] = [];
    for (const w of this.walls) if (w.openings.some((o) => o.kind !== 'window')) links.push([w.low, w.high]);
    for (const s of this.stairs) { const [x0, z0, x1, z1] = s.rect, up = this.at(s.level + 1, (x0 + x1) / 2, (z0 + z1) / 2); if (up >= 0) links.push([s.room, up]); }
    while (todo.length) { const r = todo.pop()!; for (const [p, q] of links) { const o = p === r ? q : q === r ? p : null; if (o !== null && !seen.has(o)) { seen.add(o); todo.push(o); } } }
    return seen;
  }
}

/**
 * The rows of a drawing, without what belongs to the code round it: notes behind //, and how far it is indented. The first row stands right behind the quotation mark, and all the others four blanks or more to the right of it: then
 * those are the code's own. Whoever means a yard there draws it: '....'.
 */
export function drawn(text: string): string[] {
  const rows = text.replace(/\t/g, ' ').split('\n').map((l) => l.replace(/\/\/.*$/, '').trimEnd()).filter((l) => l), edge = (l: string): number => l.length - l.trimStart().length, rest = Math.min(...rows.slice(1).map(edge)), own = rows.length > 1 && !edge(rows[0]!) && rest >= 4;
  const cut = Math.min(...rows.map(edge)); return rows.map((l, i) => l.slice(own ? (i ? rest : 0) : cut));
}
/** Reads a plan drawn with letters: one letter is one square of `cell` metres, `. ` or a blank is outdoors, `^ v < >` are stairs going up that way. */
export function readText(text: string, level: number, cell: number, names: Record<string, any>, rooms: PlanRoom[], stairs: { rect: [number, number, number, number]; up: Stairs['up'] }[]): void {
  const rows = drawn(text);
  if (!rows.length) fail(WHERE, 'the plan is empty', "draw it with letters, one per square metre: plan: `LLLKK\\nLLLKK\\nHHHHH`.");
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length, ox = (-w * cell) / 2, oz = (-h * cell) / 2, WAY: Record<string, Stairs['up']> = { '^': 'n', v: 's', '<': 'w', '>': 'e' };
  const get = (i: number, j: number) => rows[j]?.[i] ?? ' ', clean = (ch: string) => (ch === '.' ? ' ' : ch);
  const isStair = (ch: string) => ch in WAY && !(ch in names);
  const by = new Map<string, PlanRoom>();
  const roomOf = (ch: string): PlanRoom => {
    let r = by.get(ch);
    if (r) return r;
    const own = names[ch], spec = typeof own === 'string' ? { type: own } : own ?? {}, type = (spec.type ?? LETTERS[ch] ?? LETTERS[ch.toUpperCase()]) as RoomType | undefined;
    if (!type) fail(WHERE, `the plan uses the letter "${ch}", which stands for nothing`, `letters: ${Object.entries(LETTERS).map(([k, v]) => `${k} ${v}`).join(', ')}. Or say what it is: rooms: { '${ch}': 'bedroom' }.`);
    if (!ROOM_TYPES.includes(type)) fail(WHERE, `room "${ch}" has the type "${type}"`, `${nearest(type, ROOM_TYPES)[0] ? `did you mean "${nearest(type, ROOM_TYPES)[0]}"? ` : ''}Types: ${ROOM_TYPES.join(', ')}.`);
    const { type: _t, name, ...extra } = spec;
    void _t;
    by.set(ch, (r = { key: ch, type, name: name ?? type, level, rects: [], extra }));
    rooms.push(r);
    return r;
  };
  // Stairs first: they belong to the room beside them.
  const seen = new Set<string>();
  const owner = new Map<string, string>();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = get(i, j);
    if (!isStair(ch) || seen.has(`${i},${j}`)) continue;
    let i1 = i, j1 = j;
    while (get(i1 + 1, j) === ch) i1++;
    while (Array.from({ length: i1 - i + 1 }, (_, k) => get(i + k, j1 + 1)).every((c) => c === ch)) j1++;
    let host = '';
    const count = new Map<string, number>();
    for (let b = j - 1; b <= j1 + 1; b++) for (let a = i - 1; a <= i1 + 1; a++) { const c = clean(get(a, b)); if (c !== ' ' && !isStair(c)) count.set(c, (count.get(c) ?? 0) + (LETTERS[c] === 'hallway' || (names[c]?.type ?? names[c]) === 'hallway' ? 10 : 1)); }
    for (const [c, k] of count) if (!host || k > count.get(host)!) host = c;
    if (!host) fail(WHERE, 'the stairs in the plan touch no room', 'put the arrows inside a room or next to a hallway, for example "HH^H".');
    for (let b = j; b <= j1; b++) for (let a = i; a <= i1; a++) { seen.add(`${a},${b}`); owner.set(`${a},${b}`, host); }
    const long = WAY[ch] === 'n' || WAY[ch] === 's' ? j1 - j + 1 : i1 - i + 1;
    if (long * cell < 2.9) fail(WHERE, `the stairs are ${(long * cell).toFixed(1)} m long, too steep to climb`, `draw at least ${Math.ceil(3 / cell)} arrows in a row in the direction of the climb.`);
    stairs.push({ rect: [ox + i * cell, oz + j * cell, ox + (i1 + 1) * cell, oz + (j1 + 1) * cell], up: WAY[ch] });
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = owner.get(`${i},${j}`) ?? clean(get(i, j));
    if (ch === ' ') continue;
    const r = roomOf(ch), x0 = ox + i * cell, z0 = oz + j * cell, last = r.rects[r.rects.length - 1];
    if (last && Math.abs(last[2] - x0) < EPS && Math.abs(last[1] - z0) < EPS) last[2] = x0 + cell; else r.rects.push([x0, z0, x0 + cell, z0 + cell]);
  }
}
