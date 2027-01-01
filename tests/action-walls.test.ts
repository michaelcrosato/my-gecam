// Close to a wall arms fold, the light stays on the player's side, the lens never touches what it films; and arms and gun stay out of the way of a camera on the chest. With bare hands and with a real worn body.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { box, lab, type Lab, load, V } from './action-lab.ts';
import * as crew from './people-lab.ts';

before(async () => { await load(); await crew.load(); });

/** A bathroom of 1.9 by 2.3 m with a cupboard in one corner. Distance of a point to the nearest surface; negative inside something solid. */
const ROOM: [number, number, number, number, number, number][] = [[0, 1.25, -1.25, 2.3, 2.5, 0.2], [0, 1.25, 1.25, 2.3, 2.5, 0.2], [-1.05, 1.25, 0, 0.2, 2.5, 2.5], [1.05, 1.25, 0, 0.2, 2.5, 2.5], [0.7, 0.9, -0.95, 0.5, 1.8, 0.4], [0, 2.6, 0, 2.3, 0.2, 2.7]];
const free = (p: THREE.Vector3): number => Math.min(...ROOM.map(([x, y, z, w, h, d]) => { const a = Math.abs(p.x - x) - w / 2, b = Math.abs(p.y - y) - h / 2, c = Math.abs(p.z - z) - d / 2, out = Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)); return out > 0 ? out : Math.max(a, b, c); }));
const place = (o: Parameters<typeof lab>[0]): Lab => { const l = lab(o); for (const [x, y, z, w, h, d] of ROOM) l.g.world.add(box(x, y, z, w, h, d), { surface: 'wood' }); return l; };

test('a bullet that passes a hand and a blast beside it leave in it what it holds: the pistol of the player, and that of somebody else', () => {
  const { g, w, run } = lab({ controls: 'shooter', body: 'man_denim_jacket' }), theirs = new THREE.Group(); w.give('pistol'); run(1.5); const other = g.people.add('man_denim_jacket', { at: [6, -4], facing: 180 }); theirs.name = 'pistol'; other.joint('rightHand').add(theirs); run(0.3);
  for (const [who, man] of [['the player', g.player.person], ['somebody else', other]] as [string, any][]) {
    let gun: THREE.Object3D | undefined; man.object.traverse((o: THREE.Object3D) => { if (o.name === 'pistol') gun = o; }); assert.ok(gun, `${who} has no pistol in his hand`); const hand = gun.parent, p = gun.getWorldPosition(new THREE.Vector3()).add(V(0, 0.06, 0)), table = box(p.x, p.y - 0.6, p.z, 0.2, 1, 0.2); g.world.add(table, { surface: 'wood' }); // right over a table: there a thing would lie loose
    for (const way of [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)]) assert.ok(!(w as any).looseThing(p.clone().addScaledVector(way, -3), way, 10), `a bullet takes it from ${who}`); w.blast(p.clone().add(V(1.2, 0.3, 1.2)), 0.4); g.world.remove(table); run(0.1);
    assert.ok(gun.parent === hand && !g.world.bodies.list.some((b: any) => b.object === gun), `a blast takes it from ${who}`);
  }
});

describe('in a small room, walking against the wall in 24 directions', () => {
  for (const [name, o] of Object.entries({ 'bare hands': { lens: 'hand' }, 'a camera on the chest': { lens: 'chest', body: 'police_vest' }, 'a camera on the forehead': { lens: 'head', body: 'police_vest' } } as Record<string, Parameters<typeof lab>[0]>)) for (const id of ['pistol', 'rifle', '']) test(`${name}, ${id || 'only a torch'}`, () => {
    const l = place({ ...o, controls: 'shooter' }), { g, w, pad, run } = l, bad: string[] = [], c = V(0, 0, 0); g.player.torch.on = true; if (id) w.give(id); run(1);
    for (let i = 0; i < 24; i++) {
      g.player.warp([0, 0.1], i * 15); run(0.3); pad.y = 1; let t = 0;
      run(1.6, () => {
        const at = w.beam.position, lens = g.cam.position; t += 1 / 60; if (t < 0.05) return; const say = (what: string) => { if (bad.length < 12) bad.push(`${i * 15} degrees, ${t.toFixed(2)} s: ${what}`); };
        if (!g.world.sees(g.player.chest, at)) say('the light is behind a wall'); if (free(at) < 0.05) say(`the light is ${free(at).toFixed(3)} m from a wall`); if (free(lens) < 0.08 - 1e-6) say(`the lens is ${free(lens).toFixed(3)} m from a wall`);
        // It must light the wall it points at, from a hand's breadth away.
        const h = g.world.ray(at, c.set(0, 0, 1).applyQuaternion(w.beam.quaternion), 3); if (h && h.distance < 0.1) say(`the beam starts ${h.distance.toFixed(3)} m before the wall`);
      });
      if (id && t > 1.5) { const m = V(0, 0, 0), known = w.hands?.point('muzzle', m) || (w as any).fromBody('muzzle', m); if (known && free(m) < -0.005) bad.push(`${i * 15} degrees: the muzzle is ${(-free(m)).toFixed(2)} m inside a wall`); }
      pad.y = 0;
    }
    assert.deepEqual(bad, []);
  });
});

describe('the own arms in the picture of a camera on the chest', () => {
  /** What the player's body and hands put into a part of the picture (`wide`, `high`: half its size, 0.49 and 0.37 are all of it), up to so many metres away. */
  const seen = (g: any, far: number, wide: number, high: number): string[] => {
    const b = g.player.person.body, eye = g.cam.position as THREE.Vector3, back = g.cam.quaternion.clone().invert(), now = b.skeleton.now as Float32Array, world = b.root.children[0].matrixWorld, m = new THREE.Matrix4(), v = V(0, 0, 0), t = V(0, 0, 0), out = new Map<string, number>();
    const look = (name: string) => { v.sub(eye).applyQuaternion(back); const d = -v.z; if (d > 0.005 && d < far && Math.abs(v.x / d) < wide && Math.abs(v.y / d) < high) out.set(name, Math.min(d, out.get(name) ?? 9)); };
    for (const mesh of b.meshes) { const a = mesh.geometry.attributes; if (!a.skinIndex) continue; for (let i = 0; i < a.position.count; i++) { v.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = a.skinWeight.getComponent(i, k); if (w) v.addScaledVector(t.fromBufferAttribute(a.position, i).applyMatrix4(m.fromArray(now, a.skinIndex.getComponent(i, k) * 16)), w); } v.applyMatrix4(world); look(mesh.name); } }
    g.scene.updateMatrixWorld(true); for (const side of ['right', 'left']) b.held[side]?.object.traverse((o: any) => { const P = o.isMesh && o.geometry.attributes.position; for (let i = 0; P && i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); look(o.name || 'gun'); } });
    return [...out].map(([n, d]) => `${n} at ${(d * 100).toFixed(0)} cm`);
  };
  test('a pistol is aimed with bent arms: no sleeve of a jacket goes past a wide lens and hides who stands there', () => {
    const { g, w, pad, run } = lab({ lens: 'chest', body: 'man_denim_jacket', controls: 'shooter' }), bad: string[] = []; g.player.torch.on = true; w.give('pistol'); run(1); pad.down.add('aim'); for (const [pitch, near] of [[-15, 0.15], [0, 0.15], [15, 0.11]] as const) { run(0.8, () => { g.player.pitch = pitch; }); for (const x of seen(g, near, 1.3, 0.73)) bad.push(`${pitch} degrees: ${x}`); } assert.deepEqual(bad, []);
  });
  for (const id of ['pistol', 'smg', 'rifle', 'rifle_ak', 'shotgun', 'rifle_bolt', '']) test(id || 'only a torch', () => {
    const { g, w, pad, run } = lab({ lens: 'chest', body: 'police_vest', controls: 'shooter' }), bad: string[] = []; g.player.torch.on = id === 'pistol' || !id; if (id) w.give(id); run(1.5);
    for (const aim of [false, true]) { if (aim) pad.down.add('aim'); for (const pitch of [-40, -15, 0, 15, 30, 45]) { run(0.8, () => { g.player.pitch = pitch; });
      for (const x of seen(g, 0.1, 0.49, 0.37)) bad.push(`${aim ? 'aiming' : 'not aiming'}, ${pitch} degrees: ${x} fills the picture`); // nearer than the lens can draw: it would be cut open
      if (!aim && Math.abs(pitch) <= 15) for (const x of seen(g, 2, 0.24, 0.16)) bad.push(`not aiming, ${pitch} degrees: ${x} in the middle of the picture`); } }
    assert.deepEqual(bad, []);
  });
});

test('whoever is put somewhere and turned round is seen turned round before the next step: a lens on his chest does not look into him while a countdown runs', () => {
  const { g, run } = lab({ lens: 'chest', body: 'police_vest' }), p = g.player, off = (): number => Math.abs(((((180 - (p.person.object.rotation.y * 180) / Math.PI - p.heading) % 360) + 540) % 360) - 180), hand = (): THREE.Vector3 => p.person.joint('leftHand').getWorldPosition(new THREE.Vector3()).sub(p.position);
  for (const wait of [0, 1.5]) for (const heading of [180, 90, 245]) { if (wait) run(wait); p.warp([3, 2], heading); g.people.frame(1 / 60); assert.ok(off() < 0.1, `${off().toFixed(0)} degrees off after ${wait} s`); const h = hand(), right = h.x * Math.cos((heading * Math.PI) / 180) + h.z * Math.sin((heading * Math.PI) / 180); assert.ok(right < -0.05 && h.length() < 1.7, `his left hand is ${right.toFixed(2)} m to the right of him`); }
});

test('a run begins with gun and torch up and the lens before the chest, whichever way he has been turned, and so it is after he has been put somewhere else', () => {
  const ahead = (g: any): number => { const chest = g.player.person.joint('chest').getWorldPosition(new THREE.Vector3()), h = (g.player.heading * Math.PI) / 180; return (g.cam.position.x - chest.x) * Math.sin(h) - (g.cam.position.z - chest.z) * Math.cos(h); }, high = (g: any, hand: string): number => g.player.person.joint(hand).getWorldPosition(new THREE.Vector3()).y - g.player.position.y;
  for (const heading of [0, 147, 180, 270]) {
    const { g, w, run } = lab({ lens: 'chest', body: 'police_vest', controls: 'shooter' }), p = g.player; g.player.torch.on = true; w.give('pistol'); p.warp([1, 1], heading); run(2 / 60); assert.ok(ahead(g) > 0.1, `turned to ${heading}: the lens is ${ahead(g).toFixed(2)} m before the chest`); for (const hand of ['leftHand', 'rightHand']) assert.ok(high(g, hand) > 0.95, `${hand} ${high(g, hand).toFixed(2)} m up at the start`);
    run(1); p.warp([3, 2], heading + 170); run(2 / 60); assert.ok(ahead(g) > 0.1, `put somewhere else, looking the other way: ${ahead(g).toFixed(2)} m`);
  }
});

describe('shots and blasts among people with bodies', () => {
  test('whoever is hit is told as he was a moment before, the player too; of nine pellets one kills, and the dead are not shot once more', () => {
    const { g, w, run } = lab({ body: 'police_vest', controls: 'shooter' }), told: any[] = []; w.give('rifle'); run(1); g.people.on('shot', (e: any) => told.push(e)); w.fire('pistol', V(0, 1.25, -4), V(0, 0, 1), 'somebody'); const [e] = told; assert.ok(e.who === g.player.person && e.armed && e.holding === 'rifle' && !e.killed, `armed ${e.armed}, holding ${e.holding}`);
    const him = g.people.add('man_denim_jacket', { at: [6, -3] }); told.length = 0; run(0.1); w.fire('shotgun', V(6, 1.3, 0), V(0, 0, -1), g.player); assert.ok(!him.alive); assert.equal(told.filter((x) => x.killed).length, 1, 'nine deaths of one man'); const n = told.length; w.fire('pistol', V(6, 1.3, 0), V(0, 0, -1), g.player); w.fire('pistol', V(6, 0.2, 0), V(0, 0, -1), g.player); assert.equal(told.length, n);
  });
  test('a blast passes children by as shots do: they run, nobody is told that they were hit; and who is not there is not hurt', () => {
    const { g, w, run } = lab({ body: 'police_vest', controls: 'shooter' }), boy = g.people.add('boy_blue_sweater', { at: [3, -9] }), gone = g.people.add('man_denim_jacket', { at: [-2, -9] }), man = g.people.add('man_denim_jacket', { at: [0, -9] }), told: unknown[] = []; gone.object.visible = false; w.onHit((h) => told.push(h.person)); run(0.2);
    w.blast(V(0, 0.1, -10.5), 1, g.player); assert.ok(told.length === 1 && told[0] === man, `${told.length} told`); assert.equal(gone.health, 100); assert.equal(boy.mood, 'scared'); const from = boy.position.clone(); run(1.5); assert.ok(boy.position.distanceTo(from) > 1, 'he stays'); w.claimed(boy, 50, V(3, 1, -5), boy.position.clone()); assert.equal(told.length, 1, 'and nobody on another copy can say so');
    const l = lab({ body: 'boy_blue_sweater', controls: 'shooter' }), heard: unknown[] = []; l.w.onHit((h) => heard.push(h.person)); l.run(0.2); l.w.blast(V(0, 1.1, -3), 1, 'somebody'); l.w.claimed(l.g.player, 50, V(0, 1, -5), V(0, 1, 0)); assert.deepEqual([l.g.player.health, heard.length], [100, 0], 'whoever plays a child is one');
  });
  test('another body has the gun in its hands as well; with empty hands it points at nothing', () => {
    const { g, w, run } = lab({ body: 'police_vest', controls: 'shooter' }); w.give('pistol'); run(1); const gun = g.player.person.holding(); assert.equal(gun?.name, 'pistol'); assert.ok(g.player.person.body.aim); g.player.walk({ at: [2, 0], as: 'man_denim_jacket' }); run(0.3); assert.ok(g.player.person.holding() === gun, 'he has left it behind'); w.give(null); run(1); assert.ok(!g.player.person.holding() && !g.player.person.body.aim, 'he aims with nothing'); assert.equal(g.player.person.ready, 0);
  });
});
test('shots, blows and blasts go past whom the game spares, and meet who stands behind him; and everybody else as ever', () => {
  const go = (spares: boolean, how: (g: any, w: any) => void): number[] => { const { g, w, run } = lab({ body: 'police_vest', controls: 'shooter' }), mate = g.people.add('police_vest', { at: [0, -0.9], facing: 0 }), foe = g.people.add('fighter_afghan', { at: [0, -1.65], facing: 180 }); run(0.3); if (spares) w.spares = (who: unknown, by: unknown) => who === mate && by === g.player; how(g, w); return [mate, foe].map((p) => Math.round(p.health)); };
  const shot = (g: any, w: any) => w.fire('pistol', V(0, 1.25, -0.4), V(0, 0, -1), g.player), blow = (_g: any, w: any) => w.land(30, 'swing'), blast = (g: any, w: any) => w.blast(V(1.5, 0.3, -1.5), 0.6, g.player);
  for (const [what, how] of Object.entries({ shot, blow, blast })) { const hard = go(false, how), soft = go(true, how); assert.ok(hard[0]! < 100, `${what}: ${hard}`); assert.ok(soft[0] === 100 && soft[1]! < 100, `${what}, spared: ${soft}`); }
  const { g, w, run } = lab({ body: 'police_vest', controls: 'shooter' }), mate = g.people.add('police_vest', { at: [0, -3], facing: 0 }), foe = g.people.add('fighter_afghan', { at: [0, -6], facing: 180 }); w.give('pistol'); run(1); assert.ok(w.inSight === mate); w.spares = (who: unknown) => who === mate; assert.ok(w.inSight === foe); w.spares = null; assert.ok(w.inSight === mate); assert.throws(() => { w.spares = 'mate' as any; }, /team\.includes/);
});
