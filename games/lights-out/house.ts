import { THREE, sign, write, type Game } from 'gecam';
import { KINDS, MORE, ROOMS, THINGS } from './lines.ts';
import type { House, Lamp, Night, Part, Player, Spot, Vec } from './night.ts';

// The house and what stands in it: the furniture to search, the generator, candles, balloons, the party, the plan on paper.

const DOWN = new THREE.Vector3(0, -1, 0), box = new THREE.Box3();
export const ahead = (facing: number) => new THREE.Vector3(Math.sin(facing * Math.PI / 180), 0, -Math.cos(facing * Math.PI / 180));

/** Does a way lead there from where the night begins? */
const leads = (g: Game, home: House, to: Vec) => { const end = g.world.path(home.spots.living, to).at(-1); return !!end && Math.abs(end.y - to.y) < 0.6 && Math.hypot(end.x - to.x, end.z - to.z) < 0.35; };

/** Everything in the house that opens, and a piece more for rooms that have nothing: each door, lid and drawer by itself, with the place before it from which one gets hold of it. */
export function search(g: Game, home: House): { spots: Spot[]; parts: Part[] } {
  const pieces = [...home.opens], spots: Spot[] = [], parts: Part[] = [];
  for (const [room, kinds] of Object.entries(MORE)) {
    if (!home.rooms[room] || pieces.some((o) => o.room === room)) continue;
    const place = () => { for (const kind of kinds) for (let n = 0; n < 3; n++) { const at = home.rooms[room].wall(kind, { front: 0.7 }); if (!at) break; if (leads(g, home, at.at.clone().addScaledVector(ahead(at.facing), 0.85))) return { kind, at }; } return null; };
    const p = place(); if (p) pieces.push(Object.assign(g.props.opens(p.kind, p.at), { room }));
  }
  pieces.forEach((o, piece) => {
    const kind = KINDS.findIndex((k) => k.id === o.kind); if (kind < 0) return;
    o.object.updateMatrixWorld(true); const n = new THREE.Vector3(0, 0, 1).applyQuaternion(o.object.getWorldQuaternion(new THREE.Quaternion())).round(), floor = o.object.getWorldPosition(new THREE.Vector3());
    const front = Math.max(...[box.setFromObject(o.object).min, box.max].map((v) => v.clone().sub(floor).dot(n)));
    for (const part of o.parts) {
      if (!part.inside) continue;
      const at = box.setFromObject(part.object).getCenter(new THREE.Vector3()); at.addScaledVector(n, front - at.clone().sub(floor).dot(n));
      const stand = at.clone().addScaledVector(n, 0.6).setY(floor.y); spots.push({ piece, kind, room: o.room, at, stand, open: false, // not behind a door that stands open, and not under the door of the oven
        reached: leads(g, home, stand) && part.name !== 'lower' && !home.doors.some((d) => d.position.distanceTo(stand.clone().setY(d.position.y)) < 0.95 && Math.abs(d.position.y - floor.y) < 1.5) }); parts.push(part);
    }
  });
  return { spots, parts };
}

/** Does a thing fit in there, standing or lying? null: no; else the degrees it is tilted. */
export function fits(part: Part, k: number): number | null {
  const { size, lying } = THINGS[k], room = (part as Part & { room: Vec }).room, into = (s: readonly number[]) => s[0] <= room.x + 0.01 && s[1] <= room.y + 0.01 && s[2] <= room.z + 0.01;
  return into(size) ? 0 : lying && into(lying) ? 90 : null;
}

/** Nothing but floor within a hand of a place. */
const clear = (g: Game, x: number, z: number, y: number) => { const hit = g.world.ray(new THREE.Vector3(x, y + 1.9, z), DOWN, 2.4); return !!hit && hit.point.y < y + 0.07; };

/** The generator: a garage is full to the walls, so it may stand anywhere in it where one can walk up to its front. */
export function generator(g: Game, home: House): { object: THREE.Object3D; at: Vec; stand: Vec } {
  const { min, max } = home.rooms.garage, y = min.y, places: { at: Vec; facing: number }[] = [];
  for (let x = min.x + 0.9; x < max.x - 0.9; x += 0.2) for (let z = min.z + 0.9; z < max.z - 0.9; z += 0.2) for (const facing of [0, 90, 180, 270]) {
    const n = ahead(facing), at = new THREE.Vector3(x, y, z); if (home.doors.some((d) => d.position.distanceTo(at) < 1.6)) continue;
    let free = true;
    for (let a = -0.95; free && a <= 0.95; a += 0.38) for (const b of [-0.36, 0, 0.45, 0.9, 1.3, 1.7]) if (!clear(g, x + n.x * b - n.z * a, z + n.z * b + n.x * a, y)) { free = false; break; }
    if (free) places.push({ at, facing });
  }
  const p = places.length ? g.rng.pick(places) : { at: home.rooms.garage.at, facing: 270 };
  return { object: g.props.add('generator_diesel', { at: [p.at.x, y, p.at.z], facing: p.facing }), at: p.at.clone(), stand: p.at.clone().addScaledVector(ahead(p.facing), 1.45) };
}

/** A free place in a room that nothing of ours has taken yet. */
export function somewhere(g: Game, home: House, room: string, taken: Vec[]): Vec | null {
  const list = home.rooms[room]?.free(14).filter((p) => taken.every((q) => q.distanceTo(p) > 0.45)) ?? []; if (!list.length) return null;
  const p = g.rng.pick(list); taken.push(p); return p;
}

/** The flames of a thing: candles of the library burn by themselves. */
export function flames(thing: THREE.Object3D): Lamp[] { const list: Lamp[] = []; thing.traverse((o) => { if ('lm' in o && 'level' in o) list.push(o as unknown as Lamp); }); return list; }

/** Candle ends the party has put on the floors. He blows out every one he comes past. */
export function candles(g: Game, home: House, taken: Vec[]): { at: Vec; lamps: Lamp[] }[] {
  return ['living', 'hallway', 'landing', 'kitchen', 'dining', 'bedroom', 'bedroom2', 'den'].flatMap((room) => {
    const at = somewhere(g, home, room, taken); if (!at) return [];
    const stub = g.props.add('candle_stub', { at: [at.x, at.y, at.z], solid: false }), lamp = g.light.lamp({ kind: 'bulb', lm: 42, kelvin: 1900, at: [at.x, at.y + 0.13, at.z], bare: true });
    return [{ at, lamps: [lamp, ...flames(stub)] }];
  });
}

// ---- balloons

const shape = (g: Game) => g.once('balloon', () => {
  const points = Array.from({ length: 15 }, (_, i) => { const a = i / 14 * Math.PI; return new THREE.Vector2(Math.max(0.001, Math.sin(a) * 0.135 * (1 - 0.16 * Math.cos(a))), 0.155 - Math.cos(a) * 0.155); });
  return new THREE.LatheGeometry([...points, new THREE.Vector2(0.014, 0.318), new THREE.Vector2(0.001, 0.33)], 20);
});
const skins = (g: Game) => g.once('balloon skins', () => ['#b3161c', '#1d4fa3', '#d8a21a', '#2b8a3c', '#c04f8e'].map((color) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.22 }); m.userData.surface = { thin: 0.5, lets: 0.12 }; return m;
}));

/** What lies about on the floors: whoever steps on one in the dark is heard all over the house. */
export function balloons(g: Game, home: House, count: number, taken: Vec[]): THREE.Mesh[] {
  const rooms = Object.keys(home.rooms).filter((r) => !/garage|bath/.test(r)), list: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const at = somewhere(g, home, i < 3 ? 'living' : g.rng.pick(rooms), taken); if (!at) continue;
    const b = new THREE.Mesh(shape(g), skins(g)[i % 5]); b.rotation.set(g.rng.range(1, 2), g.rng.range(0, 6), 0);
    g.world.add(b, { at: [at.x, at.y + 0.14, at.z], solid: false }); list.push(b);
  }
  return list;
}

// ---- the party

/** The heading from a place in which a whole stretch of bare wall of the same room is seen: room for letters, and no doorway one looks through. */
export function wallToFace(g: Game, home: House, room: string, from: Vec): number {
  let best = home.views[room], worth = -99;
  for (let h = 0; h < 360; h += 10) {
    const n = ahead(h), hit = g.world.ray(new THREE.Vector3(from.x, from.y + 1.9, from.z), n, 8); if (!hit || hit.distance < 1.5 || Math.abs(hit.normal.y) > 0.2 || hit.normal.dot(n) > -0.9) continue;
    const along = new THREE.Vector3(-hit.normal.z, 0, hit.normal.x); let flat = home.roomAt(hit.point.clone().addScaledVector(hit.normal, 0.2).setY(from.y + 1)) === room;
    for (const t of [-1.15, -0.6, 0.6, 1.15]) for (const high of [1.75, 2.15]) {
      const back = g.world.ray(hit.point.clone().addScaledVector(hit.normal, 0.6).addScaledVector(along, t).setY(from.y + high), hit.normal.clone().negate(), 0.9); flat &&= !!back && Math.abs(back.distance - 0.6) < 0.08;
    }
    const value = (flat ? 10 : 0) - Math.abs(hit.distance - 2.9); if (value > worth) { worth = value; best = h; }
  }
  return best;
}

/** What makes it a party: letters on the wall one looks at first, a string of coloured bulbs, and balloons under the ceiling, which are heads in the dark. The bulbs come back. */
export function party(g: Game, home: House, from: Vec, heading: number): Lamp[] {
  const bulbs: Lamp[] = [], wall = g.world.ray(new THREE.Vector3(from.x, from.y + 1.75, from.z), ahead(heading), 9);
  if (wall) {
    const skin = g.once('banner', () => {
      const canvas = new OffscreenCanvas(1024, 200), c = canvas.getContext('2d')!;
      sign(() => [...'HAPPY NEW YEAR'].forEach((letter, i) => {
        if (letter === ' ') return; c.save(); c.translate(40 + i * 71, 104 + Math.sin(i * 0.5 + 0.4) * 26); c.rotate(Math.sin(i * 2.1) * 0.09);
        c.fillStyle = ['#c9a227', '#b3161c', '#1d4fa3', '#2b8a3c'][i % 4]; c.fillRect(-32, -58, 64, 116); write(c, letter, 0, 34, { align: 'center', size: 92, face: 'race', color: '#f6efe0', edge: 'none' }); c.restore();
      }));
      const map = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement); map.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.7, side: THREE.DoubleSide });
    });
    const paper = new THREE.Mesh(g.once('banner shape', () => new THREE.PlaneGeometry(2.3, 0.45)), skin), n = wall.normal.clone().setY(0).normalize();
    g.world.add(paper, { at: [wall.point.x + n.x * 0.03, from.y + 1.98, wall.point.z + n.z * 0.03], facing: Math.atan2(n.x, -n.z) * 180 / Math.PI, solid: false });
    for (let i = 0; i < 7; i++) {
      const t = (i / 6 - 0.5) * 2.6, at = new THREE.Vector3(wall.point.x + n.x * 0.1 - n.z * t, from.y + 1.72 - Math.cos(t * 1.2) * 0.1, wall.point.z + n.z * 0.1 + n.x * t);
      if (home.roomAt(at) === 'living') bulbs.push(g.light.lamp({ kind: 'bulb', lm: 55, color: ['#ff3a1e', '#ffb52e', '#37d04a', '#3a6bff'][i % 4], at: [at.x, at.y, at.z] }));
    }
  }
  const string = g.once('string', () => new THREE.CylinderGeometry(0.0015, 0.0015, 0.9, 4).translate(0, -0.45, 0)), white = g.once('string skin', () => new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.9 }));
  for (const [room, count] of [['living', 5], ['hallway', 2], ['dining', 2], ['landing', 1]] as const) {
    if (!home.rooms[room]) continue; const { min, max } = home.rooms[room];
    for (let i = 0; i < count; i++) {
      const x = g.rng.range(min.x + 0.4, max.x - 0.4), z = g.rng.range(min.z + 0.4, max.z - 0.4), top = g.world.ray(new THREE.Vector3(x, min.y + 1.9, z), new THREE.Vector3(0, 1, 0), 1.5); if (!top) continue;
      const b = new THREE.Mesh(shape(g), g.rng.pick(skins(g))), cord = new THREE.Mesh(string, white); cord.userData.rays = false; b.rotation.order = 'ZYX'; b.rotation.z = Math.PI; cord.rotation.z = Math.PI; cord.position.y = 0.33; b.add(cord);
      g.world.add(b, { at: [x, top.point.y - 0.01, z], solid: false });
    }
  }
  return bulbs;
}

/** Where somebody stands for the camera, and where the camera stands: a free line between them, and as much of the wall one looks at behind him as the room gives. `beside`: one more, a step from him, if there is a place. */
export function stage(g: Game, home: House, room: string, heading: number): { him: Vec; lens: Vec; beside: Vec | undefined } {
  const n = ahead(heading), free = home.rooms[room].free(40); let best = -9, found = { him: home.rooms[room].at.clone(), lens: home.rooms[room].at.clone().addScaledVector(n, -1.6) };
  for (const him of free) for (const lens of free) {
    const way = him.clone().sub(lens), far = way.length(); if (far < 1.6 || far > 3.3) continue;
    const worth = way.dot(n) / far * 2 - Math.abs(far - 2.3) * 0.5 + him.dot(n) * 0.25; if (worth <= best) continue;
    const eye = lens.clone().setY(lens.y + 1.35); if (!g.world.sees(eye, him.clone().setY(him.y + 0.55)) || !g.world.sees(eye, him.clone().setY(him.y + 1.6))) continue;
    best = worth; found = { him, lens };
  }
  const { him, lens } = found, way = him.clone().sub(lens).setY(0).normalize(), eye = lens.clone().setY(lens.y + 1.35);
  const beside = free.filter((p) => { const d = p.clone().sub(him); return Math.abs(d.x * way.z - d.z * way.x) > 0.6 && d.length() < 1.3 && Math.abs(d.dot(way)) < 0.6 && g.world.sees(eye, p.clone().setY(p.y + 0.3)); })[0];
  return { him, lens, beside };
}

/** The plan that hangs in every corridor of a boarding school, drawn by him: the rooms of this floor, what can be opened (crossed out: has been), what he has talked about (?), and where one is. */
export function plan(c: OffscreenCanvasRenderingContext2D, w: number, h: number, s: Night, p: Player): void {
  const here = (y: number) => Math.abs(y - p.position.y) < 1.4, rooms = Object.entries(s.home.rooms).filter(([, r]) => here(r.min.y));
  const x0 = Math.min(...rooms.map(([, r]) => r.min.x)), x1 = Math.max(...rooms.map(([, r]) => r.max.x)), z0 = Math.min(...rooms.map(([, r]) => r.min.z)), z1 = Math.max(...rooms.map(([, r]) => r.max.z));
  const k = Math.min((w - 16) / (x1 - x0), (h - 16) / (z1 - z0)), X = (x: number) => 8 + (x - x0) * k, Z = (z: number) => 8 + (z - z0) * k;
  c.lineWidth = 2.5; c.lineCap = 'round';
  const line = (...xy: number[]) => { c.beginPath(); c.moveTo(xy[0], xy[1]); c.lineTo(xy[2], xy[3]); c.stroke(); };
  const pieces = new Map<number, { at: Vec; open: boolean; told: boolean }>();                                     // one mark for each piece of furniture, not for every drawer
  s.spots.forEach((q, i) => { if (!here(q.stand.y)) return; const m = pieces.get(q.piece) ?? { at: q.at, open: true, told: false }; m.open &&= q.open; m.told ||= s.told.includes(i) && !q.open; pieces.set(q.piece, m); });
  for (const [name, r] of rooms) {
    c.strokeRect(X(r.min.x), Z(r.min.z), (r.max.x - r.min.x) * k, (r.max.z - r.min.z) * k);
    const wide = (r.max.x - r.min.x) * k, x = X((r.min.x + r.max.x) / 2), mid = Z((r.min.z + r.max.z) / 2) + 6; if (wide < 44) continue;
    const z = [0, 15, -15, 28].map((d) => mid + d).find((y) => ![...pieces.values()].some((m) => Math.abs(X(m.at.x) - x) < Math.min(wide, 84) / 2 + 4 && Math.abs(Z(m.at.z) + 6 - y) < 14)) ?? mid;   // a name makes room for the marks
    write(c, ROOMS[name] ?? name, x, z, { align: 'center', size: 19, face: 'hand', width: wide - 8, edge: 'none', color: '#1d2a5c' });
  }
  c.lineWidth = 2;
  for (const { at, open, told } of pieces.values()) {
    const x = X(at.x), z = Z(at.z); c.strokeRect(x - 5, z - 5, 10, 10); if (open) { line(x - 6, z - 6, x + 6, z + 6); line(x - 6, z + 6, x + 6, z - 6); }
    if (told) write(c, '?', x + 9, z + 8, { size: 24, face: 'hand', edge: 'none', color: '#a01818' });
  }
  if (here(s.genAt.y)) { const x = X(s.genAt.x), z = Z(s.genAt.z); c.lineWidth = 3; line(x + 4, z - 11, x - 5, z + 1); line(x - 5, z + 1, x + 5, z - 1); line(x + 5, z - 1, x - 4, z + 11); }   // a flash: the generator
  c.strokeStyle = '#a01818'; c.lineWidth = 3.5; const x = X(p.position.x), z = Z(p.position.z), a = p.heading * Math.PI / 180;
  c.beginPath(); c.arc(x, z, 6, 0, 7); c.stroke(); line(x + Math.sin(a) * 6, z - Math.cos(a) * 6, x + Math.sin(a) * 17, z - Math.cos(a) * 17);
}
