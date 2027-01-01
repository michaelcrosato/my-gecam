// Feet against real furniture: nobody hops on the spot, nobody climbs the sofa, stairs and kerbs are smooth, ledges are rolled off.
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { registerLoaders } from '../engine/src/props/load.ts';
import { World } from '../engine/src/world/index.ts';

const LIB = path.join(import.meta.dirname, '../library'), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), items: Record<string, any> = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8'))));
const box = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); return m; };
const room = (...things: THREE.Object3D[]): World => { const g: any = { scene: new THREE.Scene() }, w = new World(g); g.world = w; w.add(box(0, -0.5, 0, 60, 1, 60)); for (const t of things) w.add(t); return w; };
/** Walks and reports: how often the height changed its direction by more than 1.5 cm, how often on the spot, how high it got, where it ended. */
function go(w: World, from: THREE.Vector3, heading: number, seconds: number, speed = 1.4) {
  const b = { position: from.clone(), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }, seen: THREE.Vector3[] = []; let was = from.y, dir = 0, flips = 0, hops = 0, top = 0;
  for (let i = 0; i < seconds * 60; i++) {
    b.velocity.x = Math.sin(heading) * speed; b.velocity.z = -Math.cos(heading) * speed; b.velocity.y -= 9.81 / 60; w.walk(b, 1 / 60); const d = b.position.y - was;
    if (Math.abs(d) > 0.015) { if (dir && Math.sign(d) !== dir) { flips++; if (i > 24 && Math.hypot(b.position.x - seen[i - 24].x, b.position.z - seen[i - 24].z) < 0.12) hops++; } dir = Math.sign(d); }
    was = b.position.y; top = Math.max(top, was); seen.push(b.position.clone());
  }
  return { at: b.position, flips, hops, top };
}
/** The model without its pictures: Node cannot decode those, and nothing here looks at them. */
function bare(file: string): Uint8Array<ArrayBuffer> {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(20 + n), plain = (e: string) => !/texture/.test(e);
  delete j.images; delete j.textures; delete j.samplers; j.materials = (j.materials ?? []).map((m: any) => ({ name: m.name })); for (const k of ['extensionsRequired', 'extensionsUsed']) if (j[k]) j[k] = j[k].filter(plain);
  let t = JSON.stringify(j); while (t.length % 4) t += ' '; const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + t.length + bin.length, 8); head.writeUInt32LE(t.length, 12); head.write('JSON', 16); return new Uint8Array(Buffer.concat([head, Buffer.from(t), bin]));
}

test('kerbs, stairs, steps before a wall, mattresses: up and down without a flutter', () => {
  const stairs = Array.from({ length: 10 }, (_, i) => box(0, 0.09 + i * 0.09, -2 - i * 0.28, 1.4, 0.18 + i * 0.18, 0.28));
  for (const [name, things, y, flips] of [['kerb', [box(0, 0.075, -4, 6, 0.15, 5)], 0.15, 0], ['stairs and off their end', stairs, 0, 1], ['step before a wall', [box(0, 0.1, -1.6, 2, 0.2, 0.2), box(0, 1.5, -1.8, 4, 3, 0.2)], 0.2, 0], ['mattress and down', [box(0, 0.11, -2.4, 2, 0.22, 2)], 0, 1]] as const) {
    const r = go(room(...things), V(0, 0, 0), 0, 4); assert.ok(r.flips <= flips, `${name}: ${r.flips} flips`); assert.ok(Math.abs(r.at.y - y) < 0.03, `${name}: ends at ${r.at.y.toFixed(2)}`);
  }
});
test('under a table, onto a plinth, against a rail: a wall, not a step', () => {
  for (const [name, things] of [['table with a rail', [box(0, 0.75, -2, 2, 0.04, 0.9), box(0, 0.2, -1.65, 2, 0.05, 0.04)]], ['coffee table with a shelf', [box(0, 0.42, -2, 1.2, 0.04, 0.6), box(0, 0.15, -2, 1.1, 0.03, 0.5)]], ['sideboard on a plinth', [box(0, 0.5, -2, 1.6, 0.8, 0.45), box(0, 0.05, -1.85, 1.5, 0.1, 0.4)]], ['shelf', [0.1, 0.4, 0.7, 1].map((y) => box(0, y, -2, 1, 0.03, 0.3))]] as const) {
    const r = go(room(...things), V(0.1, 0, 0), 0, 3); assert.ok(r.top < 0.06 && r.flips === 0, `${name}: ${r.flips} flips, ${r.top.toFixed(2)} m up`);
  }
});
test('a ledge too high for a step is rolled off, never climbed; ways keep off its foot', () => {
  const w = room(box(0, 0.21, 0, 4, 0.42, 4)); let r = go(w, V(0, 0.42, 0), 0, 3); assert.ok(r.at.y < 0.01 && r.at.z < -3.5, `${r.at.toArray()}`); r = go(w, V(0, 0, -4), Math.PI, 2); assert.ok(r.top < 0.03, `climbed ${r.top}`);
  for (const p of w.path(V(-2.6, 0, -6), V(-2.6, 0, 6))) assert.ok(Math.abs(p.x + 2) > 0.3 || Math.abs(p.z) > 2.2, `at the foot of the ledge: ${p.toArray()}`);
});
test('real furniture from eight sides: no hopping on the spot, no climbing of sofas, chairs and cabinets', async () => {
  registerLoaders(); const ids = 'sofa_brown sofa_skirted_cream loveseat_skirted_grey recliner_leather armchair_green dining_chair_cross office_chair chair_plastic stool_wood coffee_table_wood desk_child tv_cabinet_cherry dresser_dark bookcase_small wardrobe_old bed_metal bed_wood fridge_retro electric_stove vanity_sink oil_drum_red phone_booth street_lamp_classic shopping_cart tricycle wheelchair_old church_pew file_cabinet_grey iron_gate warehouse_shelf_worn'.split(' ').filter((id) => items[id]); assert.ok(ids.length > 24);
  const a = new Assets({ items: Object.fromEntries(ids.map((id) => [id, { ...items[id], id, needs: undefined }])), bytes: async (p) => bare(path.join(LIB, p)) }); await a.loadAll(ids); let hops = 0;
  for (const id of ids) {
    const m = a.get(id) as any, o = (m.scene ?? m.object ?? m).clone(true) as THREE.Object3D, bb = new THREE.Box3().setFromObject(o), size = bb.getSize(V(0, 0, 0)), c = bb.getCenter(V(0, 0, 0)), far = Math.hypot(size.x, size.z) / 2 + 0.5; o.position.y -= bb.min.y; const w = room(o); let mine = 0;
    for (let k = 0; k < 8; k++) { const t = (k * Math.PI) / 4 + 0.13, r = go(w, V(c.x - Math.sin(t) * far, 0, c.z + Math.cos(t) * far), t, 2); mine += r.hops; assert.ok(r.top < 0.5, `${id}: climbed ${r.top.toFixed(2)} m from side ${k}`); }
    assert.ok(mine <= 2, `${id}: hops ${mine} times on the spot`); hops += mine;
  }
  assert.ok(hops <= 4, `${hops} hops`);
});
test('a jump that falls short of the far edge ends below it; one that gets there, and a hole one steps over, are as before', () => {
  const over = (gap: number, speed: number, up: number): THREE.Vector3 => {
    const w = room(box(0, 3, 10, 6, 1, 20), box(0, 3, -gap - 10, 6, 1, 20)), b = { position: V(0, 3.5, 3), velocity: V(0, 0, 0), radius: 0.27, height: 1.75 }; let off = false;
    for (let i = 0; i < 150; i++) { b.velocity.z = -speed; b.velocity.y -= 9.81 / 60; if (!off && b.position.z < 0.05) { off = true; if (up) b.velocity.y = up; } w.walk(b, 1 / 60); }
    return b.position;
  };
  for (const [gap, speed, up, there] of [[3.6, 4.35, 3.9, true], [4, 4.35, 3.9, false], [5, 5.5, 3.9, false], [2.5, 2.65, 3.9, false], [0.7, 1.4, 0, true]] as const) { const p = over(gap, speed, up); assert.equal(p.y > 3.4, there, `${gap} m at ${speed} m/s: he is at ${p.y.toFixed(2)}`); }
});
