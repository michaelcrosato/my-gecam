// Weapons and effects without a browser: real library models, a small world of boxes, a real player with a scripted pad.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Fx } from '../engine/src/action/fx.ts';
import { GUNS, TOOLS } from '../engine/src/action/guns.ts';
import { rounder } from '../engine/src/action/hands.ts';
import { Player } from '../engine/src/action/player.ts';
import { Weapons } from '../engine/src/action/weapons.ts';
import type { Hit } from '../engine/src/contract.ts';
import { Assets } from '../engine/src/core/assets.ts';
import { GecamError } from '../engine/src/core/errors.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import { registerLoaders } from '../engine/src/props/load.ts';
import { World } from '../engine/src/world/index.ts';

const LIB = path.join(import.meta.dirname, '../library'), read = (n: string): Record<string, any> => JSON.parse(fs.readFileSync(path.join(LIB, `index/${n}.json`), 'utf8'));
const items = read('items'), fxs = read('fx'), sounds = read('sounds'), all: Record<string, any> = Object.fromEntries(Object.entries({ ...items, ...fxs, ...sounds }).map(([id, it]) => [id, { id, ...it }]));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), DT = 1 / 60, HELD = Object.keys(items).filter((k) => items[k].data?.hold);
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n), plain = (e: string) => !/texture/.test(e);
  delete j.images; delete j.textures; delete j.samplers; j.materials = j.materials.map((m: any) => ({ name: m.name })); if (j.extensionsRequired) j.extensionsRequired = j.extensionsRequired.filter(plain); if (j.extensionsUsed) j.extensionsUsed = j.extensionsUsed.filter(plain);
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin]));
}
const loaded = new Map<string, unknown>();
before(async () => {
  registerLoaders();
  const a = new Assets({ items: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { ...v, needs: undefined }])), bytes: async (p) => bare(path.join(LIB, p)) }), ids = Object.keys(items);
  await a.loadAll(ids); for (const id of ids) loaded.set(id, a.get(id));
  const s = fxs.fx_sprites; loaded.set('fx_sprites', { sprites: new THREE.Texture(), marks: new THREE.Texture(), normal: new THREE.Texture(), size: s.data.size, strips: s.data.strips });
  for (const id in sounds) loaded.set(id, {});
});

/** Presses of a player, by name. */
class Pad {
  down = new Set<string>(); fresh = new Set<string>(); rumbles = 0; x = 0; y = 0;
  actionNames = () => ['move', 'look', 'fire', 'aim', 'reload', 'melee', 'grenade', 'nextWeapon', 'previousWeapon', 'light', 'sprint', 'crouch'];
  held = (n: string) => this.down.has(n);
  pressed = (n: string) => this.fresh.has(n);
  released = () => false;
  consume = (n: string) => this.fresh.delete(n);
  vector = () => ({ x: this.x, y: this.y }); look = () => ({ yaw: 0, pitch: 0 }); rumble = () => { this.rumbles++; }; hum = () => {}; lookScale = 1;
}
interface Lab { g: any; pad: Pad; w: Weapons; fx: Fx; lines: string[]; heard: string[]; run(seconds: number, each?: (t: number) => void): void; press(n: string): void }
/** A concrete floor and nothing else. `player: false` leaves out the one who holds things. */
function lab(o: { seed?: number; player?: boolean } = {}): Lab {
  const assets = new Assets({ items: all, bytes: async () => new Uint8Array() }), scripts = new Scripts(), pad = new Pad(), lines: string[] = [], heard: string[] = [], eye = V(0, 1.6, 0);
  for (const [k, v] of loaded) (assets as any).ready.set(k, v);
  const view: any = { index: 0, overscan: 1.06, lighting: { width: 720, height: 540, motion: { format: 'rgba16float', width: 720, height: 540, depthOrArrayLayers: 1, dimension: '2d' } }, model: { sensor: { shutter: 1 / 60 } }, settings: { exposure: 0.01 }, electronics: { zoom: 1 } };
  const g: any = { scene: new THREE.Scene(), rng: new Random(o.seed ?? 1), assets, time: 0, made: new Map(), engine: { view }, input: pad, sky: { wind: { speed: 1.5, heading: 40 }, falling: 0, wet: 0, snowing: false }, lines, log: (...x: unknown[]) => lines.push(x.join(' ')),
    cam: { position: eye, quaternion: new THREE.Quaternion(), fov: 60, shakes: 0, shake() { g.cam.shakes++; }, focus() {}, focusOn: null, holder: { body: true, shake: 1 }, held() {} }, sound: { play: (id: string) => { heard.push(id); return { stop() {} }; }, contact() {} }, ui: {},
    after: (t: number, fn: () => void) => scripts.run(function* () { yield t; fn(); }, 'after') };
  g.world = new World(g); g.world.add(box(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); g.player = new Player(g); if (o.player !== false) g.player.walk({ at: [0, 0], facing: 0 }); else g.player.warp([60, 60]);
  g.fx = new Fx(g); g.weapons = new Weapons(g);
  const step = () => { g.time += DT; scripts.step(DT); if (o.player !== false) { g.player.step(DT); eye.set(g.player.position.x, g.player.position.y + 1.6, g.player.position.z); g.cam.quaternion.setFromEuler(new THREE.Euler((g.player.pitch * Math.PI) / 180, (-g.player.heading * Math.PI) / 180, 0, 'YXZ')); } g.world.step(DT); g.weapons.step(DT); g.fx.step(DT); g.weapons.frame(); g.fx.frame(DT); view.index++; pad.fresh.clear(); };
  return { g, pad, w: g.weapons, fx: g.fx, lines, heard, press: (n) => pad.fresh.add(n), run(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i / 60); step(); } } };
}
const box = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial()); m.position.set(x, y, z); return m; };
/** Somebody made of one upright cylinder, who remembers what hurt him. */
function dummy(g: any, x: number, z: number) {
  const p: any = { name: 'dummy', position: V(x, 0, z), object: new THREE.Object3D(), health: 100, alive: true, hits: [] as { damage: number; y: number }[], hit(d: number, _from: THREE.Vector3, at: THREE.Vector3) { p.hits.push({ damage: d, y: at.y }); p.health -= d; if (p.health <= 0) p.alive = false; } };
  g.world.hittables.add({ kind: 'person', ray(from: THREE.Vector3, dir: THREE.Vector3, max: number, ignore?: readonly unknown[]): Hit | null {
    if (ignore?.includes(p)) return null; const ox = from.x - x, oz = from.z - z, a = dir.x ** 2 + dir.z ** 2, b = ox * dir.x + oz * dir.z, c = ox * ox + oz * oz - 0.05, q = b * b - a * c; if (a < 1e-9 || q < 0) return null;
    const t = (-b - Math.sqrt(q)) / a, y = from.y + dir.y * t; return t > 0 && t < max && y > 0 && y < 1.8 ? { point: from.clone().addScaledVector(dir, t), normal: dir.clone().negate(), distance: t, surface: 'flesh', object: p.object, person: p, vehicle: null } : null;
  } });
  return p;
}
const explains = (f: () => unknown, problem: RegExp, fix: RegExp) => assert.throws(f, (e: Error & { fix?: string }) => { assert.ok(e instanceof GecamError, `${e.name}: ${e.message}`); assert.match(e.message, problem); assert.match(e.fix ?? '', fix); return true; });

describe('the library of held things', () => {
  test('every gun and tool is a model with a grip, a licence that allows it, and sounds that exist', () => {
    for (const id of [...Object.keys(GUNS), ...Object.keys(TOOLS)]) {
      const it = items[id]; assert.ok(it, `no model for ${id}`); assert.equal(it.kind, 'model'); assert.match(it.licence, /CC0|CC[- ]BY|public domain/i, id); assert.ok(it.author && it.source, id);
      const p = loaded.get(id) as any; assert.ok(p.scene.getObjectByName('grip'), `${id} has no grip`); if (GUNS[id]) for (const n of ['muzzle', 'eject']) assert.ok(p.scene.getObjectByName(n), `${id} has no ${n}`);
      for (const n of it.needs ?? []) assert.ok(all[n], `${id} needs ${n}, which is not in the library: run node library/make/items/needs.mjs`);
    }
    for (const [id, gun] of Object.entries(GUNS)) for (const s of [gun.sound, gun.mid]) assert.ok(items[id].needs.includes(s), `${id} does not bring its sound ${s}: run node library/make/items/needs.mjs`);
    assert.ok(Object.values({ ...items, ...fxs }).reduce((s, x) => s + x.bytes, 0) < 5e6, 'more than the 5 MB they may take');
  });
  test('guns stay within what their real models did', () => { for (const [id, g] of Object.entries(GUNS)) { assert.ok(g.rate >= 30 && g.rate <= 900, id); assert.ok(g.damage * g.pellets >= 36 && g.damage * g.pellets <= 170, id); assert.ok(g.energy >= 1 && g.energy < 4, id); assert.ok(g.brass[1] < 0.08, id); } });
  test('rounder sleeves: four times the triangles, no holes, no broken numbers, inside the same box', () => {
    const src = new THREE.SphereGeometry(1, 10, 8), r = rounder(src); assert.equal(r.index!.count, src.index!.count * 4);
    const p = r.attributes.position; let off = 0; for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); assert.ok(Number.isFinite(l)); off = Math.max(off, Math.abs(1 - l)); } assert.ok(off < 0.03, `a coarse ball came out ${off} from round`);
    const arm = (loaded.get('arm_plain') as any).geometry, w = arm.attributes.skinWeight; for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.01);
  });
});

describe('shots', () => {
  test('hit what they are aimed at, tell who fired, and leave a hole', () => {
    const { g, w, fx } = lab({ player: false }), wall = g.world.add(box(0, 1.5, -10, 6, 3, 0.4), { surface: 'concrete' }), who = {}, told: [Hit, unknown][] = []; w.onHit((h, by) => told.push([h, by]));
    const h = w.fire('pistol', V(0, 1.5, 0), V(0, 0, -1), who)!; assert.equal(h.object, wall); assert.equal(h.surface, 'concrete'); assert.ok(Math.abs(h.distance - 9.8) < 0.05); assert.equal(told.length, 1); assert.equal(told[0][1], who); assert.ok(fx.sprites.n > 12, 'dust and grit'); assert.equal(w.fire('pistol', V(0, 1.5, 0), V(0, 1, 0)), null);
  });
  test('go through glass and thin wood, lose force in wood, stop in concrete', () => {
    const through = (surface: string, thick: number, gun = 'pistol') => { const { g, w } = lab({ player: false }), p = dummy(g, 0, -8); g.world.add(box(0, 1.5, -4, 3, 3, thick), { surface }); w.fire(gun, V(0, 1.2, 0), V(0, 0, -1)); return p.hits[0]?.damage ?? 0; };
    const free = through('glass', 0.0001), glass = through('glass', 0.006), door = through('wood', 0.035), beam = through('wood', 0.2), brick = through('concrete', 0.1); assert.ok(glass > 0.6 * free, `${glass} of ${free}`); assert.ok(door > 0 && door < 0.8 * free, `${door} of ${free}`); assert.equal(beam, 0); assert.equal(brick, 0); assert.ok(through('wood', 0.09, 'rifle') > 0, 'a rifle goes through a thick plank');
  });
  test('hurt by where they hit and how far they came', () => {
    const at = (y: number, far = 5, gun = 'pistol') => { const { g, w } = lab({ player: false }), p = dummy(g, 0, -far); w.fire(gun, V(0, y, 0), V(0, 0, -1)); return p.hits.reduce((s: number, x: any) => s + x.damage, 0); };
    const chest = at(1.2), head = at(1.65), leg = at(0.5); assert.ok(chest > 35 && chest < 45, `${chest}`); assert.ok(head > 100, `${head}`); assert.ok(leg < 25 && leg > 15, `${leg}`); assert.ok(at(1.2, 60) < 0.6 * chest); assert.ok(at(1.2, 3, 'shotgun') > 100, 'a shotgun from near by'); assert.ok(at(1.2, 40, 'shotgun') < 60, 'and from far away');
  });
  test('reach a player who wears no body, but never the one who fired', () => {
    const { g, w } = lab(); w.fire('pistol', V(0, 1.2, -6), V(0, 0, 1), {}); assert.ok(g.player.health < 90 && g.player.health > 60, `${g.player.health}`); const left = g.player.health;
    w.fire('pistol', V(3, 1.2, -6), V(0, 0, 1), {}); w.fire('pistol', V(0, 1.2, 0.5), V(0, 0, -1), g.player); assert.equal(g.player.health, left); g.world.add(box(0, 1.5, -3, 4, 3, 0.3), { surface: 'concrete' }); w.fire('rifle', V(0, 1.2, -6), V(0, 0, 1), {}); assert.equal(g.player.health, left, 'a wall protects');
  });
  test('the same seed gives the same shots', () => { const go = (seed: number) => { const { g, w, run } = lab({ seed, player: false }); g.world.add(box(0, 5, -30, 40, 10, 0.4), { surface: 'wood' }); const l: number[] = []; w.onHit((h) => l.push(h.point.x, h.point.y)); for (let i = 0; i < 4; i++) w.fire('shotgun', V(0, 1.5, 0), V(0, 0, -1)); run(0.5); return l; }; const a = go(3); assert.ok(a.length >= 72); assert.deepEqual(a, go(3)); assert.notDeepEqual(a, go(4)); });
  test('explosions spare what stands behind a wall, and tell of everybody they hurt', () => {
    const { g, w } = lab({ player: false }), near = dummy(g, 2, -10), far = dummy(g, 6, -10), hidden = dummy(g, -2.5, -10); g.people = { all: [near, far, hidden] }; g.made.set('people', g.people); g.world.add(box(-1.5, 1.5, -10, 0.3, 3, 4), { surface: 'concrete' }); const told: unknown[] = []; w.onHit((h) => told.push(h.person));
    w.blast(V(0, 0.1, -10)); assert.ok(near.health < 0); assert.ok(far.health > 40 && far.health < 100, `${far.health}`); assert.equal(hidden.health, 100); assert.deepEqual(told, [near, far]);
  });
});

describe('in the hands of the player', () => {
  test('rounds are counted, an empty gun clicks, a new magazine takes its time', () => {
    const { w, pad, press, run, lines, heard } = lab(); w.give('pistol', { rounds: 2, spare: 20 }); run(0.5); assert.deepEqual(w.current, { id: 'pistol', rounds: 2, spare: 20 });
    press('fire'); run(0.5); press('fire'); run(0.5); assert.equal(w.current!.rounds, 0); assert.ok(heard.includes('shot_pistol_light')); assert.ok(pad.rumbles >= 2);
    press('fire'); run(0.4); assert.ok(lines.some((l) => /is empty/.test(l))); assert.ok(heard.includes('gun_dry')); run(0.6); assert.equal(w.current!.rounds, 0, 'not yet'); run(1.6); assert.deepEqual(w.current, { id: 'pistol', rounds: 15, spare: 5 });
  });
  test('automatic guns fire as fast as they should while the trigger is held, others once', () => {
    for (const [id, least, most] of [['rifle', 11, 14], ['smg', 12, 15], ['pistol', 1, 1]] as const) { const { w, pad, press, run } = lab(); w.give(id, { rounds: 60 }); run(0.5); press('fire'); pad.down.add('fire'); run(1); const n = 60 - w.current!.rounds; assert.ok(n >= least && n <= most, `${id} fired ${n} in a second`); }
  });
  test('a pump gun is loaded shell by shell and can be fired in between', () => { const { w, press, run } = lab(); w.give('shotgun', { rounds: 2, spare: 10 }); run(0.5); press('reload'); run(1.5); const n = w.current!.rounds; assert.ok(n === 4, `${n}`); press('fire'); run(0.1); assert.equal(w.current!.rounds, n - 1); });
  test('aiming down the sights is worth it; running is not', () => {
    const wide = (aim: boolean, walk: number) => { const { g, w, pad, press, run } = lab(); g.world.add(box(0, 5, -30, 90, 40, 0.4), { surface: 'concrete' }); const off: number[] = []; w.onHit((h) => { const e = V(0, 1.6, 0).add(g.player.position), d = h.point.clone().sub(e).normalize(); off.push(d.angleTo(V(Math.sin(g.player.heading * Math.PI / 180) * Math.cos(g.player.pitch * Math.PI / 180), Math.sin(g.player.pitch * Math.PI / 180), -Math.cos(g.player.heading * Math.PI / 180) * Math.cos(g.player.pitch * Math.PI / 180)))); }); w.give('pistol', { rounds: 99 }); if (aim) pad.down.add('aim'); pad.y = walk; run(0.8); for (let i = 0; i < 14; i++) { press('fire'); run(0.7); g.player.warp([0, 0], 0); g.player.pitch = 0; } return off.reduce((a, b) => a + b, 0) / off.length; };
    const still = wide(true, 0), hip = wide(false, 0), walking = wide(false, 1); assert.ok(still < 0.4 * hip, `${still} ${hip}`); assert.ok(walking > hip, `${walking} ${hip}`);
  });
  test('the bag: more ammunition for what is there, changing over, empty hands', () => { const { w, press, run } = lab(); w.give('pistol'); w.give('rifle'); run(1); assert.equal(w.current!.id, 'rifle'); press('nextWeapon'); run(1); assert.equal(w.current!.id, 'pistol'); const s = w.current!.spare; w.give('gun', { spare: 7 }); run(0.2); assert.equal(w.current!.spare, s + 7); w.give(null); run(1); assert.equal(w.current, null); });
  test('a grenade flies, waits and goes off', () => { const { g, w, press, run, lines } = lab(); let boom = 0; const old = w.blast.bind(w); w.blast = (at, s, by) => { boom = g.time; assert.ok(at.z < -6, `${at.z}`); old(at, s, by); }; w.give('grenade', { rounds: 1, spare: 0 }); run(0.5); const t = g.time; press('fire'); run(5); assert.ok(lines.includes('grenade thrown')); assert.ok(boom - t > 3 && boom - t < 4.5, `${boom - t}`); assert.equal(w.current, null); assert.equal(g.player.health, 100); });
  test('blows reach an arm and a bat, not further', () => { const hit = (z: number) => { const { g, w, press, run } = lab(), p = dummy(g, 0, -z); w.give('bat'); run(0.5); press('fire'); run(0.6); return p.hits.length; }; assert.equal(hit(1.4), 1); assert.equal(hit(3), 0); });
  test('an extinguisher puts a fire out and then runs dry', () => { const { g, w, fx, pad, run, lines } = lab(); const f = fx.stream('fire', [0, 0, -3]); g.player.pitch = -22; w.give('extinguisher'); run(1); pad.down.add('fire'); run(4); assert.equal(f.rate, 0); assert.ok(lines.includes('a fire is out')); const n = () => { fx.sprites.clear(); run(0.5); return fx.sprites.n; }; assert.ok(n() > 5); run(12); assert.equal(n(), 0); });
  test('the torch lights, fades with its battery and hides when it is off', () => { const { g, w, run } = lab(); assert.ok(w.beam.centre.level < 1e-6); g.player.torch.on = true; run(0.1); assert.equal(w.beam.centre.level, 1); g.player.torch.battery = 0.05; run(0.1); assert.ok(w.beam.centre.level < 0.6 && w.beam.centre.level > 0); g.player.torch.on = false; run(0.1); assert.ok(w.beam.centre.level < 1e-6); });
  test('a torch that starts off waits for the light button, no torch means no light', () => { const { g, w, press, run } = lab(); press('light'); run(0.1); assert.equal(g.player.torch.on, false); g.player.torch = { on: false, battery: 1, drain: 0 }; run(0.1); press('light'); run(0.1); assert.equal(g.player.torch.on, true); assert.equal(w.beam.spill.level, 1); press('light'); run(0.1); assert.equal(g.player.torch.on, false); });
  test('hands stay finite and in reach through everything one can do', () => {
    for (const id of HELD) { const { g, w, pad, press, run } = lab(); w.give(id, { rounds: 3, spare: 12 }); g.player.torch.on = true; run(0.4); const act = ['fire', 'reload', 'melee', 'grenade', 'aim', 'nextWeapon']; pad.y = 1; run(5, (t) => { const n = act[Math.floor(t * 7) % act.length]; press(n); if (n === 'aim') pad.down.add(n); else pad.down.delete('aim'); }); w.hands!.root.updateMatrixWorld(true); w.hands!.root.traverse((o) => { const e = o.matrixWorld.elements; for (let i = 0; i < 16; i++) assert.ok(Number.isFinite(e[i]), `${id}: ${o.name}`); }); }
  });
});

describe('effects', () => {
  const KINDS = ['smoke', 'steam', 'dust', 'fire', 'embers', 'sparks', 'muzzle', 'glass', 'splinters', 'blood', 'splash', 'exhaust', 'breath', 'leaves', 'explosion', 'tyre'] as const, MARKS = ['bullet', 'crack', 'scorch', 'blood', 'footprint', 'skid', 'oil'] as const;
  test('every kind bursts, streams, and is gone again by itself', () => {
    for (const k of KINDS) { const { fx, run } = lab({ player: false }); fx.burst(k, V(0, 1, -4)); assert.ok(fx.sprites.n + Object.values((fx.bits as any).bits as { moving: boolean }[][]).flat().filter((b) => b.moving).length > 0, k); const s = fx.stream(k, V(1, 0.5, -4)); run(1); s.stop(); run(k === 'explosion' ? 22 : 13); assert.equal(fx.sprites.n, 0, `${k} left ${fx.sprites.n}`); assert.equal((fx as any).streams.length, 0, k); }
  });
  test('never more than there is room for, however much is asked', () => { const { fx, run } = lab({ player: false }); for (let i = 0; i < 60; i++) fx.burst('smoke', V(0, 1, -4), { count: 400 }); for (let i = 0; i < 40; i++) fx.burst('glass', V(0, 1, -4), { size: 3 }); assert.ok(fx.sprites.n <= 4096); run(0.2); for (let i = 0; i < 2000; i++) for (const m of MARKS) fx.mark(m, V(i * 0.01, 0, 0), V(0, 1, 0)); run(0.1); assert.ok(fx.marks.mesh.count < 900); });
  test('streams follow their object and end with it', () => { const { g, fx, run } = lab({ player: false }), o = new THREE.Object3D(); g.scene.add(o); fx.stream('fire', o); run(1, () => { o.position.x += 0.05; }); const lamp = (fx as any).streams[0].lamp; assert.ok(Math.abs(lamp.position.x - o.position.x) < 0.2, 'the light comes along'); assert.ok(lamp.level > 0.3); o.removeFromParent(); run(4); assert.equal((fx as any).streams.length, 0); assert.equal(lamp.parent, null); });
  test('sparks bounce and nothing falls through the floor', () => { const { fx, run } = lab({ player: false }); fx.burst('sparks', V(0, 1.5, -4), { count: 60 }); let low = 9; run(1.5, () => { for (let i = 0; i < fx.sprites.n; i++) low = Math.min(low, fx.sprites.place(i, V(0, 0, 0)).y); }); assert.ok(low > -0.2, `${low}`); });
  test('marks stick to what moves and go when it goes', () => { const { g, fx, run } = lab({ player: false }), door = g.world.add(box(0, 1, -3, 1, 2, 0.05), { surface: 'wood', moves: true }); fx.impact(g.world.ray(V(0, 1, 0), V(0, 0, -1), 9)!, V(0, 0, -1)); run(0.05); const m = new THREE.Matrix4(), p = V(0, 0, 0), where = () => { fx.marks.mesh.getMatrixAt(0, m); return p.setFromMatrixPosition(m); }; assert.ok(Math.abs(where().z + 2.97) < 0.01); door.position.x = 2; door.updateMatrixWorld(true); run(0.05); assert.ok(Math.abs(where().x - 2) < 0.02); g.world.remove(door); run(0.05); assert.ok(where().y < -1000); });
  test('drops come onto the lens when asked and dry afterwards', () => { const { fx, run } = lab({ player: false }), drops = () => (fx as any).glassy?.drops.length ?? 0; run(1); assert.equal((fx as any).glassy, null, 'costs nothing until it is asked for'); fx.lens = 1; run(20); assert.ok(drops() > 20 && drops() <= 46, `${drops()}`); fx.lens = 0; run(25); assert.equal(drops(), 0); });
});

describe('mistakes are explained', () => {
  test('in weapons', () => {
    const { w } = lab(); explains(() => w.give('pistoll'), /no weapon or tool|pistoll/, /pistol/); explains(() => w.give('pistol', { ammo: 3 } as any), /ammo/, /rounds/); explains(() => w.fire('torch', V(0, 1, 0), V(0, 0, 1)), /does not shoot/, /pistol/); explains(() => w.fire('pistol', V(0, 1, 0), V(0, 0, 0)), /no length/, /sub/); explains(() => w.fire('pistol', V(NaN, 1, 0), V(0, 0, 1)), /broken/, /Vector3/); explains(() => w.onHit(undefined as any), /not a function/, /onHit/);
  });
  test('in effects', () => {
    const { fx } = lab(); explains(() => fx.burst('smok' as any, V(0, 0, 0)), /smok/, /smoke/); explains(() => fx.burst('smoke', undefined as any), /missing/, /Vector3/); explains(() => fx.burst('smoke', V(NaN, 0, 0)), /NaN/, /broken number/); explains(() => fx.burst('dust', V(0, 0, 0), { surface: 'brick' as any }), /brick/, /concrete/); explains(() => fx.burst('smoke', V(0, 0, 0), { scale: 2 } as any), /scale/, /size/); explains(() => fx.stream('smoke', undefined as any), /nothing to stream/, /object/); explains(() => fx.mark('bullet', V(0, 0, 0), V(0, 0, 0)), /no direction/, /normal/); explains(() => fx.mark('hole' as any, V(0, 0, 0), V(0, 1, 0)), /hole/, /bullet/);
  });
});
