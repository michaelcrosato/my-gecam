import type { Facing, Game, Place } from '../../contract.ts';
import { fail, nearest, options } from '../../core/errors.ts';
import type { Random } from '../../core/random.ts';
import { type BuiltHouse, construct, placeOf } from './assemble.ts';
import type { DoorSpec } from './doors.ts';
import type { State } from './furnish.ts';
import { Look } from './look.ts';
import { HALF, Plan, type PlanRoom, readText, ROOM_TYPES, type RoomType, type Stairs, type Wall } from './plan.ts';
import type { OutsideLook } from './shell.ts';

export interface RoomSetting {
  type?: RoomType; name?: string; state?: State;
  /** Library material or a colour. */
  wall?: string; floor?: string; color?: string; trim?: string;
  /** 0 bare .. 1 everything lies about. */
  clutter?: number; furniture?: boolean; lights?: 'on' | 'off';
}
export interface ListedRoom extends RoomSetting { type: RoomType; /** Corner with the smallest x and z. */ at: [number, number]; size: [number, number]; level?: number }
export interface RoomsOptions {
  at?: Place; facing?: Facing;
  /** Letters, one per square metre; one text per storey, ground floor first. */
  plan?: string | string[];
  /** Metres per letter. */
  cell?: number;
  /** What the letters mean when it is not the usual, or a list of rooms instead of a plan. */
  rooms?: Record<string, RoomType | RoomSetting> | ListedRoom[];
  /** Doors besides the ones a house needs anyway: [room, room, { locked, open, style }]. 'outside' is a room too. */
  doors?: [string, string, (DoorSpec & { arch?: boolean })?][];
  /** Only the doors listed. */
  onlyDoors?: boolean;
  windows?: boolean;
  state?: State; clutter?: number; furniture?: boolean; lights?: 'some' | 'on' | 'off'; height?: number; outside?: 'brick' | 'siding' | 'stucco' | 'concrete' | 'none'; seed?: string | number;
}
const W = 'place.rooms';
export const STATE_RULE = 'tidy|lived_in|squalid|abandoned|christmas|birthday';

/** Skins of buildings seen from the street. */
export function skin(kind: string, look: Look, r: Random, age: number): OutsideLook | null {
  if (kind === 'none') return null;
  const trim = look.paint(r.pick(['#d9d5c9', '#cfc9b8', '#e2dfd6']), { rough: 0.55, age: 0.3 + age * 0.6 }), T = (id: string, o: object, c: string) => (look.has(id) ? look.tile(id, o) : look.paint(c, { rough: 0.9, age }));
  if (kind === 'brick') return { wall: T(r.pick(['brick_red', 'brick_red', 'brick_factory']), { age: 0.25 + age * 0.7, tint: r.pick(['#ffffff', '#e8d4c8', '#d9c4b8']) }, '#7d4030'), trim, depth: 0.17, age: 0.4 + age * 0.6, plinth: { material: T('concrete_grey', { age: 0.7 }, '#77736a'), height: 0.4 }, lintel: T('concrete_grey', { age: 0.5, tint: '#ffffff' }, '#a8a296'), sill: T('concrete_grey', { age: 0.5, tint: '#ffffff' }, '#a8a296') };
  if (kind === 'siding') return { wall: T('siding_cream', { tint: r.pick(['#ffffff', '#dfe6ea', '#e4e6d2', '#ead9c4', '#cfd8dc']), age: 0.2 + age * 0.7 }, '#cfc6a6'), trim, depth: 0.12, age: 0.3 + age * 0.6, plinth: { material: T('blocks_concrete', { age: 0.5 }, '#77736a'), height: 0.4 } };
  if (kind === 'concrete') return { wall: T('concrete_wall', { age: 0.5 + age * 0.4 }, '#8f897c'), trim: look.paint('#6f7274', { rough: 0.5, age: 0.5 }), depth: 0.17, age: 0.6 };
  return { wall: T('stucco_white', { tint: r.pick(['#efe6d2', '#e6dcc8', '#dcd2bc']), age: 0.35 + age * 0.6 }, '#cfc5ae'), trim, depth: 0.15, age: 0.5 };
}

const CONNECT: Partial<Record<RoomType, number>> = { hallway: 6, living: 3, dining: 2.6, kitchen: 2.2, office: 2.5, shop: 3, basement: 2, garage: 1.2, workshop: 2, attic: 2, laundry: 0.6, bedroom: 0.2, child: 0.1, storage: 0.4, empty: 1, bathroom: -9, closet: -9 };
/** Doors so that every room can be reached, front and back doors, and windows where light is wanted. */
export function openUp(plan: Plan, rng: Random, o: { doors?: RoomsOptions['doors']; onlyDoors?: boolean; windows?: boolean; state: State; entrance?: boolean }): void {
  const worn = o.state === 'squalid' || o.state === 'abandoned', index = (n: string) => { if (n === 'outside') return -1; const i = plan.rooms.findIndex((r) => r.name === n || r.key === n); if (i < 0) fail(W, `a door leads to "${n}", which is no room here`, `rooms: ${plan.rooms.map((r) => `"${r.name}"`).join(', ')}, or "outside".`); return i; };
  const long = (w: Wall) => w.b - w.a - 2 * HALF, make = (a: number, b: number, spec: DoorSpec & { arch?: boolean } = {}): boolean => {
    const outdoors = a < 0 || b < 0, t = plan.rooms[Math.max(a, b)].type, width = outdoors ? 0.92 : t === 'bathroom' || t === 'closet' ? 0.74 : 0.82, arch = spec.arch ?? false;
    let walls = plan.between(a, b).filter((w) => long(w) >= width + 0.22);
    if (outdoors) walls = walls.sort((p, q) => (q.axis === 'x' && q.high < 0 ? 100 + q.c : 0) - (p.axis === 'x' && p.high < 0 ? 100 + p.c : 0)); else walls = walls.sort((p, q) => long(q) - long(p));
    for (const w of walls) {
      const wide = arch ? Math.min(long(w) - 0.3, rng.range(1.2, 1.7)) : width, ends = rng.shuffle([w.a + HALF + 0.12 + wide / 2, w.b - HALF - 0.12 - wide / 2]), tries = [...(outdoors || arch ? [(w.a + w.b) / 2] : ends), ...ends, (w.a + w.b) / 2];
      for (const m of tries) if (plan.open(w, arch ? 'arch' : 'door', m, wide, 0, arch ? 2.15 : 2.06, arch ? {} : { style: outdoors ? 'front' : 'panel', color: outdoors ? rng.pick(['#5a2a22', '#2c4030', '#273448', '#d6cfbf']) : worn ? '#c9bfa6' : rng.pick(['#d9d3c4', '#d9d3c4', '#8a6244']), open: outdoors ? 0 : t === 'bathroom' || t === 'closet' ? rng.pick([0, 0.25]) : rng.chance(0.6) ? rng.range(0.65, 1) : 0, strength: outdoors ? 3 : 1, ...spec })) return true;
    }
    return false;
  };
  for (const [a, b, spec] of o.doors ?? []) { const p = index(a), q = index(b); if (!plan.between(p, q).length) fail(W, `"${a}" and "${b}" do not touch, so no door can join them`, `rooms next to "${a}": ${[...new Set(plan.around(Math.max(0, p)).map(({ wall, high }) => (high ? wall.low : wall.high)))].map((i) => `"${i < 0 ? 'outside' : plan.rooms[i].name}"`).join(', ')}.`); if (!make(p, q, spec)) fail(W, `there is no room for a door between "${a}" and "${b}"`, 'let them share at least 1.2 m of wall, away from the stairs.'); }
  const joined = (a: number, b: number) => plan.between(a, b).some((w) => w.openings.some((q) => q.kind !== 'window'));
  if (!o.onlyDoors) {
    const ground = plan.rooms.map((r, i) => i).filter((i) => plan.rooms[i].level === 0), rank = (i: number) => CONNECT[plan.rooms[i].type] ?? 0, outside = ground.filter((i) => plan.between(i, -1).some((w) => long(w) > 1.2));
    let first = outside.sort((a, b) => rank(b) - rank(a))[0] ?? ground[0] ?? 0;
    if (o.entrance !== false && !ground.some((i) => joined(i, -1)) && outside.length) make(first, -1);
    first = ground.find((i) => joined(i, -1)) ?? first;
    for (let guard = 0; guard < 60; guard++) {
      const have = plan.connected(first), left = plan.rooms.map((_, i) => i).filter((i) => !have.has(i));
      if (!left.length) break;
      const pairs: { a: number; b: number; s: number }[] = [];
      for (const b of left) for (const a of have) if (a >= 0) { const l = Math.max(0, ...plan.between(a, b).map(long)); if (l > 1.0) pairs.push({ a, b, s: rank(a) + (plan.rooms[b].type === 'hallway' ? 4 : 0) + Math.min(1, l / 4) + rng.next() * 0.4 }); }
      pairs.sort((p, q) => q.s - p.s);
      const both = (a: number, b: number) => { const t = [plan.rooms[a].type, plan.rooms[b].type]; return t.every((x) => ['living', 'dining', 'kitchen'].includes(x)); };
      if (!pairs.some(({ a, b }) => make(a, b, both(a, b) && !worn && rng.chance(0.55) ? { arch: true } : {}))) fail(W, `"${plan.rooms[left[0]].name}" cannot be reached: it shares no free metre of wall with a room that has a door`, 'move it next to a hallway, or draw stairs (^ v < >) at least 3 letters long to its storey.');
    }
    for (const [i, r] of plan.rooms.entries()) for (const [j, q] of plan.rooms.entries()) if (i < j && r.level === q.level && !joined(i, j)) { const t = [r.type, q.type]; if ((t.includes('hallway') && t.some((x) => ['living', 'kitchen', 'dining'].includes(x))) || (t.includes('living') && t.includes('kitchen')) || (t.includes('dining') && t.includes('kitchen'))) if (Math.max(0, ...plan.between(i, j).map(long)) > 1.3 && rng.chance(0.75)) make(i, j); }
    const back = ground.find((i) => plan.rooms[i].type === 'kitchen' || plan.rooms[i].type === 'laundry');
    if (back !== undefined && !joined(back, -1) && o.entrance !== false) { const w = plan.between(back, -1).filter((k) => long(k) > 2.2)[0]; if (w) plan.open(w, 'door', rng.chance(0.5) ? w.a + 0.7 : w.b - 0.7, 0.86, 0, 2.06, { style: 'glass', color: '#d6cfbf', strength: 2 }); }
  }
  if (o.windows === false) return;
  const WIN: Partial<Record<RoomType, { w: number; h: number; sill: number; every: number; most: number }>> = { living: { w: 1.7, h: 1.35, sill: 0.72, every: 3.2, most: 3 }, dining: { w: 1.1, h: 1.35, sill: 0.75, every: 2.4, most: 2 }, kitchen: { w: 1.05, h: 0.98, sill: 1.06, every: 3, most: 2 }, bedroom: { w: 0.95, h: 1.3, sill: 0.76, every: 2.5, most: 2 }, child: { w: 0.95, h: 1.25, sill: 0.8, every: 3, most: 1 }, bathroom: { w: 0.6, h: 0.72, sill: 1.32, every: 4, most: 1 }, hallway: { w: 0.8, h: 1.2, sill: 0.85, every: 5, most: 1 }, office: { w: 1.6, h: 1.35, sill: 0.85, every: 2.2, most: 9 }, shop: { w: 2.2, h: 1.9, sill: 0.45, every: 2.8, most: 4 }, laundry: { w: 0.7, h: 0.5, sill: 1.5, every: 5, most: 1 }, attic: { w: 0.7, h: 0.8, sill: 0.9, every: 5, most: 1 }, garage: { w: 0.9, h: 0.6, sill: 1.3, every: 6, most: 1 }, workshop: { w: 1.6, h: 1.1, sill: 1.2, every: 3, most: 4 }, basement: { w: 0.8, h: 0.35, sill: 1.85, every: 4, most: 2 }, empty: { w: 1, h: 1.3, sill: 0.8, every: 3, most: 2 } };
  plan.rooms.forEach((r, i) => {
    const k = WIN[r.type];
    if (!k) return;
    let left = k.most;
    for (const w of plan.between(i, -1).sort((p, q) => long(q) - long(p))) {
      if (left <= 0) break;
      const L = long(w), n = Math.min(left, Math.max(L > k.w + 0.7 ? 1 : 0, Math.floor(L / k.every)));
      for (let j = 0; j < n; j++) { const H = plan.levels[r.level].height, top = Math.min(k.sill + k.h, H - 0.2); if (plan.open(w, 'window', w.a + ((w.b - w.a) * (j + 0.5)) / n, Math.min(k.w, L - 0.6), Math.min(k.sill, top - 0.3), top, { style: r.type === 'shop' || r.type === 'office' ? 'fixed' : 'sash', cols: r.type === 'living' && k.w > 1.2 ? 2 : undefined, broken: o.state === 'abandoned' ? 0.5 : 0 }, 0.15)) left--; }
    }
  });
}
/** Every room gets its own name: bedroom, bedroom2, ... and none that another one has already. */
export function nameRooms(rooms: PlanRoom[]): void { const seen = new Map<string, number>(), all = new Set(rooms.map((r) => r.name)); for (const r of rooms) { const { name } = r; let n = (seen.get(name) ?? 0) + 1; if (n > 1) { while (all.has(name + n)) n++; all.add((r.name += n)); } seen.set(name, n); } }

/** Rooms from a drawn plan or a list, with walls, doors, windows, stairs, light and furniture. */
export function rooms(g: Game, opts: RoomsOptions = {}): BuiltHouse {
  const v = options(W, opts, { at: ['point', [0, 0]], facing: ['number|point', 180], plan: 'string|array?', cell: ['positive', 1], rooms: 'object|array?', doors: 'array?', onlyDoors: ['boolean', false], windows: ['boolean', true], state: [STATE_RULE, 'lived_in'], clutter: 'number?', furniture: ['boolean', true], lights: ['some|on|off', 'some'], height: ['positive', 2.45], outside: ['brick|siding|stucco|concrete|none', 'siding'], seed: SEED });
  const rng = seeded(g, 'rooms', v.seed), list: PlanRoom[] = [], flights: Stairs[] = [], own = v.rooms as RoomsOptions['rooms'];
  if (v.height < 2.1 || v.height > 6) fail(W, `the rooms are ${v.height} m high`, 'use 2.3 to 3 for homes, up to 6 for halls.');
  let storeys = 1;
  if (Array.isArray(own)) {
    own.forEach((r, i) => {
      const q = options(`${W}: rooms[${i}]`, r, { type: ROOM_TYPES.join('|'), at: 'array', size: 'array', level: ['integer', 0], name: 'string?', state: `${STATE_RULE}?`, wall: 'string?', floor: 'string?', color: 'string?', trim: 'string?', clutter: 'number?', furniture: 'boolean?', lights: 'on|off?' }), { type, at, size, level, name, ...extra } = q;
      if (!(size[0] > 0.9 && size[1] > 0.9)) fail(`${W}: rooms[${i}]`, `the size is [${size}]`, 'give width and depth in metres, at least 1: size: [4, 3.5].');
      for (const k of Object.keys(extra)) if (extra[k] === undefined) delete extra[k];
      list.push({ key: name ?? type, type, name: name ?? type, level, rects: [[at[0], at[1], at[0] + size[0], at[1] + size[1]]], extra }); storeys = Math.max(storeys, level + 1);
    });
  } else {
    const text = (v.plan ?? 'LLLLLKKKK\nLLLLLKKKK\nLLLLLKKKK\nLLLLLKKKK\nHHHHHHHWW\nBBBBBHHWW\nBBBBB    \nBBBBB    \nBBBBB    ') as string | string[], texts = Array.isArray(text) ? text : [text];
    storeys = texts.length;
    const w = Math.max(...texts.map((t) => Math.max(...t.split('\n').map((l) => l.length)))), names = Object.fromEntries(Object.entries((own ?? {}) as Record<string, RoomType | RoomSetting>).map(([k, r]) => { if (k.length !== 1) { const hit = nearest(k, ROOM_TYPES)[0]; fail(W, `rooms has the entry "${k}"`, hit ? `give the letter used in the plan: rooms: { '${k[0].toUpperCase()}': { type: '${hit}', ... } }.` : "each entry is one letter of the plan: rooms: { b: 'bedroom' }."); } if (typeof r === 'object') options(`${W}: rooms.${k}`, r, { type: `${ROOM_TYPES.join('|')}?`, name: 'string?', state: `${STATE_RULE}?`, wall: 'string?', floor: 'string?', color: 'string?', trim: 'string?', clutter: 'number?', furniture: 'boolean?', lights: 'on|off?' }); return [k, r]; }));
    void w;
    // Storeys share one origin, so they must be drawn to the same width: pad them.
    const lines = texts.map((t) => { const l = t.replace(/\t/g, ' ').split('\n').filter((q) => q.trim()), cut = Math.min(...l.map((q) => q.length - q.trimStart().length)); return l.map((q) => q.slice(cut).trimEnd()); }), cols = Math.max(...lines.flatMap((l) => l.map((q) => q.length))), rows = Math.max(...lines.map((l) => l.length));
    lines.forEach((l, level) => { const st: { rect: [number, number, number, number]; up: Stairs['up'] }[] = [], start = list.length; readText([...l.map((q) => q.padEnd(cols, '.')), ...Array.from({ length: rows - l.length }, () => '.'.repeat(cols))].join('\n').replace(/ /g, '.'), level, v.cell, names, list, st); for (const q of st) { const cx = (q.rect[0] + q.rect[2]) / 2, cz = (q.rect[1] + q.rect[3]) / 2, room = list.findIndex((r, i) => i >= start && r.rects.some((k) => cx > k[0] - 1e-6 && cx < k[2] + 1e-6 && cz > k[1] - 1e-6 && cz < k[3] + 1e-6)); /* the middle of an even number of letters lies on the line between two */ if (level + 1 < storeys) flights.push({ level, rect: q.rect, up: q.up, room }); } });
  }
  if (!list.length) fail(W, 'there are no rooms', "draw a plan: plan: 'LLLKK\\nLLLKK\\nHHHHH'.");
  nameRooms(list);
  const plan = new Plan(list, flights, Array.from({ length: storeys }, (_, i) => ({ y: i * (v.height + 0.28), height: v.height })));
  openUp(plan, rng.fork('doors'), { doors: v.doors, onlyDoors: v.onlyDoors, windows: v.windows, state: v.state });
  const p = placeOf(g, v.at, v.facing), look = new Look(g), age = v.state === 'abandoned' ? 1 : v.state === 'squalid' ? 0.7 : 0.25;
  p.at.y += 0.3;
  return construct({ g, where: W, at: p.at, facing: p.facing, plan, state: v.state, rng, outside: skin(v.outside, look, rng.fork('skin'), age), furniture: v.furniture, clutter: v.clutter, lights: v.lights, below: -0.3, extra: (c) => { if (v.outside === 'none') return; flatRoof(c); const X = list.flatMap((r) => r.rects.flatMap((q) => [q[0], q[2]])), Z = list.flatMap((r) => r.rects.flatMap((q) => [q[1], q[3]])); surround(c, 'country', [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)], -0.3, rng.fork('far'), false); } });
}
import { SEED, seeded } from './seed.ts';
import { surround } from './surround.ts';
import type { Construction } from './assemble.ts';
/** Tar roof with an edge, over everything on the top storey. */
export function flatRoof(c: Construction, parapet = 0.18): void {
  const { b, plan, look, solids } = c, L = plan.levels.length - 1, l = plan.levels[L], y = l.y + l.height + 0.05, tar = look.has('asphalt_cracked') ? look.tile('asphalt_cracked', { tint: '#8a8a88', age: 0.8 }) : look.paint('#33322f', { rough: 0.95, age: 0.8 }), D = c.shell.outside?.depth ?? 0.15;
  b.zone = 'outside';
  for (const r of plan.rooms) if (r.level === L) for (const [x0, z0, x1, z1] of r.rects) { b.box(tar, x0 - D, y, z0 - D, x1 + D, y + 0.03, z1 + D, 'YyxXzZ'); solids.box('asphalt', x0, y - 0.05, z0, x1, y + 0.03, z1); }
  if (c.shell.outside) for (const w of plan.walls) if (w.level === L && (w.low < 0 || w.high < 0)) { const s = w.low < 0 ? -1 : 1, a = w.a - D, e = w.b + D, p = w.c + s * (D + 0.05), q = w.c + s * (D - 0.14); if (w.axis === 'x') b.box(c.shell.outside.trim, a - 0.05, y - 0.12, Math.min(p, q), e + 0.05, y + parapet, Math.max(p, q)); else b.box(c.shell.outside.trim, Math.min(p, q), y - 0.12, a - 0.05, Math.max(p, q), y + parapet, e + 0.05); }
}
