// What a building generator asks the library for: runs the generators in Node, with real walls, rays and chances but boxes for models and blank pictures.
// kits.mjs makes the kits with it, tests/buildings-kits.test.ts checks them with it.
import fs from 'node:fs'; import path from 'node:path';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Texture, Vector3 } from 'three/webgpu';
// Signs are painted on canvases, which Node does not have: a pen that leaves no mark.
const pen = new Proxy({ measureText: (t) => ({ width: String(t).length * 12, actualBoundingBoxAscent: 14, actualBoundingBoxDescent: 4 }) }, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return pen; } };
const ROOT = path.resolve(import.meta.dirname, '../../..'), LIB = path.resolve(process.env.GECAM_LIBRARY ?? path.join(ROOT, 'library')), at = (f) => import(path.join(ROOT, 'engine/src', f));
const [{ Random }, { World }, { Props }, { Light }, { buildings }, { Look }, { Buildings }, { Space }, { kitOf, NARROW }] = await Promise.all(['core/random.ts', 'world/index.ts', 'props/index.ts', 'light/index.ts', 'place/buildings/index.ts', 'place/buildings/look.ts', 'place/buildings/system.ts', 'place/buildings/space.ts', 'place/buildings/kits.ts'].map(at));
export { kitOf, NARROW };

/** Every library thing by its id, as the games see them. */
export const items = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8')))); for (const id in items) items[id].id = id;
export const KINDS = Object.keys(buildings);

let asked = new Set(), taken = new Set(), eager = false;
const note = (x) => { if (typeof x === 'string') { if (Object.hasOwn(items, x)) asked.add(x); } else if (Array.isArray(x)) x.forEach(note); };
// Whatever stands in a list to choose from may be chosen by another seed: all of it counts.
for (const [of, names] of [[Random, ['pick', 'shuffle']], [Look, ['pick', 'pick2']]]) for (const n of names) { const was = of.prototype[n]; of.prototype[n] = function (list, ...rest) { note([...list]); return was.call(this, list, ...rest); }; }
// And what happens once in twenty houses happens in every other one here.
const chance = Random.prototype.chance; Random.prototype.chance = function (p) { return eager && p > 0 && p < 1 ? this.next() < 0.5 : chance.call(this, p); };

// Where a thing finds no room another one is tried: in some room of some house every one of them fails to fit, so here any may.
const luck = new Random(5); for (const n of ['wall', 'floor', 'claim']) { const was = Space.prototype[n]; Space.prototype[n] = function (...a) { return eager && luck.next() < 0.3 ? (n === 'claim' ? false : null) : was.apply(this, a); }; }

const blank = new Texture(), made = new Map();
/** The look of a loaded thing without its files: a box of the right size, a plain colour. */
function stand(id) {
  let v = made.get(id); if (v) return v; const item = items[id], d = item.data ?? {};
  if (item.kind === 'model') { const [w, h, l] = d.size ?? [1, 1, 1], scene = new Group(), g = new BoxGeometry(w, h, l).translate(0, h / 2, 0); scene.add(new Mesh(g, new MeshStandardMaterial())); v = { item, scene, size: d.size ?? [1, 1, 1], ground: d.surface }; }
  else if (item.kind === 'material') v = { item, material: new MeshStandardMaterial({ map: blank }), metres: d.metres ?? 1 };
  else if (item.kind === 'picture') v = { item, color: blank, glow: blank, size: d.size ?? [1, 1], nits: d.nits ?? 120 };
  else v = item;
  made.set(id, v); return v;
}
/** As much of a game as the generators need. */
function game(seed, time) {
  const month = +time.slice(5, 7), hour = +time.slice(11, 13), light = month > 4 && month < 10 ? [5, 21] : [7, 17], still = () => {}, spot = new Vector3(300, 0, 300);
  const assets = { source: { items }, used: new Set(), open: new Set(), item: (id) => { note(id); return items[id]; }, has: (id) => { note(id); return Object.hasOwn(items, id); }, get(id) { if (!Object.hasOwn(items, id)) throw new Error(`there is nothing called "${id}" in the library`); note(id); taken.add(id); return stand(id); } };
  const cast = (x) => { note(x); for (const i of [x].flat()) taken.add(i); };
  const g = { assets, rng: new Random(seed), time: 0, auto: false, scene: new Scene(), sky: { time, night: hour < light[0] || hour >= light[1], wind: { heading: 0, speed: 2 } }, engine: { use: still, sky: { map: {} }, eye: { position: spot, quaternion: { x: 0, y: 0, z: 0, w: 1 } }, extra: [] }, cam: { shake: still, position: spot }, input: { actionNames: () => [] }, player: { usable: () => ({ remove: still }), position: spot.clone(), velocity: new Vector3(), vehicle: null }, fx: { burst: still }, sound: { play: note, contact: still }, people: { crowd: (o) => cast([...(o.ids ?? [])]), add: cast }, vehicles: { add: cast, traffic: (_way, o) => cast([...(o?.ids ?? [])]) }, place: { trees: () => cast('place:trees') } };
  g.world = new World(g); g.props = new Props(g); g.light = new Light(g); return g;
}

/**
 * Builds a place once and returns the ids of everything it asked for or might have picked instead. `often` lets rare things happen often.
 * The noises of its doors and switches come later, when somebody uses them: they are asked for here.
 */
export function asks(kind, options = {}, { seed = 1, time = '1994-05-20 14:05', often = false } = {}) {
  asked = new Set(); taken = new Set(); eager = often; const g = game(seed, time);
  try {
    const place = buildings[kind](g, { ...options }), homes = place.houses ? Object.values(place.houses) : [place];
    for (const h of homes) { h.lights?.(true); const d = h.doors?.[0]; if (d) { d.locked = false; d.open(2); d.close(1); d.close(0.2); d.open(1); d.knock(); d.try(); d.kick(); } }
  } finally { eager = false; Buildings.of?.delete?.(g.engine); }
  return Object.assign(asked, { taken }); // `taken`: what really stands there, without what might have
}
/** Every kit there should be: [id, name of the place, options that are given]. The wide ones first. */
export const KITS = KINDS.flatMap((kind) => [[`place:${kind}`, kind, {}], ...(NARROW[kind]?.kits ?? []).map((k) => [`place:${kind}:${k.name}`, kind, k.when])]);
/** A kit with everything it needs, and what that needs. */
export function closure(ids) { const all = new Set(), todo = [...ids]; while (todo.length) { const id = todo.pop(); if (all.has(id) || !Object.hasOwn(items, id)) continue; all.add(id); todo.push(...(items[id].needs ?? [])); } return all; }

const STATES = ['tidy', 'lived_in', 'squalid', 'abandoned', 'christmas', 'birthday'], LIGHTS = ['some', 'on', 'off'], HOURS = ['1994-07-20 14:05', '1994-07-20 23:30', '1992-10-20 17:50', '1990-12-24 11:00', '1990-12-24 21:15'], ROOMS = ['living', 'dining', 'kitchen', 'bedroom', 'child', 'bathroom', 'hallway', 'laundry', 'basement', 'attic', 'garage', 'workshop', 'office', 'shop', 'storage', 'closet', 'empty'];
/** Every documented option of every place with the values it may have. `undefined` leaves it out. */
export const OPTIONS = (() => {
  const TREES = [undefined, undefined, true, false, 1, 9], home = { state: STATES, clutter: [undefined, 0, 0.5, 1], lights: LIGHTS }, grown = { ...home, trees: TREES }, shop = { ...grown, front: [undefined, true] };
  /** Two storeys of rooms of all kinds, a few at a time; each may have a state of its own. */
  const list = (r) => { const w = r.pick([3, 4.2, 7]), d = r.pick([3, 4.4, 8]), some = r.shuffle([...ROOMS]).slice(0, 7); return [{ type: 'hallway', name: 'hall', at: [0, 0], size: [w * 4, 2.4] }, ...some.map((type, i) => ({ type, name: `room${i}`, at: [(i % 4) * w, i < 4 ? -d : 2.4], size: [w, d], ...(r.chance(0.4) ? { state: r.pick(STATES) } : {}) }))]; };
  /** Doors one may ask for by hand, of every make, from the hall into the first rooms. */
  const doors = (r) => r.shuffle(['panel', 'flush', 'front', 'glass', 'screen', 'boards', 'metal']).slice(0, 3).map((style, i) => ['hall', `room${i}`, { style, open: r.pick([0, 1]) }]), storeys = ['LLLLLKKK\nLLLLHHHH\nLLLLH^^H\nLLLLH^^H\nLLLLH^^H\nLLLLHHHH', 'BBBBBWWW\nBBBBHHHH\nBBBBHHHH\nCCCCHHHH\nCCCCHHHH\nCCCCHHHH'];
  return {
    rooms: { ...home, outside: ['brick', 'siding', 'stucco', 'concrete', 'none'], windows: [undefined, false], plan: [undefined, undefined, undefined, storeys], rooms: [undefined, list, list, list, list], doors: [undefined, doors], furniture: [undefined, undefined, undefined, false], height: [undefined, 3] },
    house: { ...grown, kind: ['colonial', 'ranch'], garden: [undefined, true, false], street: [undefined, true, false], cars: [undefined, 0, 4] },
    rowhouse: { ...grown, locked: [undefined, false], street: [undefined, true, false], cars: [undefined, 0, 5] },
    cabin: grown,
    street: { kind: ['main', 'rowhouses', 'suburb', 'tokyo', 'desert'], length: [undefined, 60, 160], enter: [0, 1, 3], life: [undefined, 0, 1], cars: [undefined, 0, 9], open: [undefined, ['shop', 'diner', 'office']], crossroads: [undefined, true], trees: TREES },
    town: { places: [undefined, ['diner', 'garden_centre', 'church', 'gas_station', 'shop'], []], length: [undefined, 90, 160], cars: [undefined, 0, 9], life: [undefined, 0, 1], trees: TREES },
    desertTown: { length: [undefined, 90, 160], crossroads: [undefined, false], houses: [0, 1, 3] },
    shop, diner: shop, office: shop, warehouse: shop, gardenCentre: shop,
  };
})();
/** Case number n of a place: other options, another hour, another seed each time. `fixed`: options that stay the same in all of them. */
export function drawn(kind, n, fixed = {}) {
  const r = new Random(n * 7919 + 17), o = {}; for (const [k, list] of Object.entries(OPTIONS[kind])) { const v = list[Math.floor(r.next() * list.length)]; if (v !== undefined) o[k] = typeof v === 'function' ? v(r) : v; }
  Object.assign(o, fixed);
  if (kind === 'rooms') { if (o.rooms) delete o.plan; else delete o.doors; } // the drawing or the list; and a hall to put doors into
  if (kind === 'street') { if (o.kind !== 'main') delete o.open; if (o.kind !== 'desert') delete o.crossroads; if (o.kind === 'tokyo') delete o.enter; }
  if (o.trees > 0 && (kind === 'office' || kind === 'warehouse' || o.kind === 'tokyo' || o.kind === 'desert' || (o.front && kind !== 'gardenCentre'))) o.trees = false; // no soil there
  if (kind === 'rowhouse' && o.street === false && o.trees > 1) o.trees = 1;
  return { options: o, at: { seed: n + 1, time: HOURS[Math.floor(r.next() * HOURS.length)] } };
}
