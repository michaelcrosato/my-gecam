// What g.place buildings answer and do: doors, electricity, hiding places, trees, and the ground round them, in the browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Random } from '../engine/src/core/random.ts';
import { Beds } from '../engine/src/sound/beds.ts';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;
/** Without a graphics card, on a small machine, everything takes ten times as long: a sample there, the whole of it here. */
const soft = !!gpu, LIMIT = soft ? 2400000 : 1200000;

describe('what a building is asked', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/doors'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Builds it, and asks: `b` the building, `g` the game, `steps(n)`. */
  const ask = async <T>(o: object, fn: (b: any, g: any, steps: (n: number) => void, a: any) => T, a: unknown = null): Promise<T> => {
    await s.page.evalWith({}, (q: object) => { (globalThis as any).doors = q; }, { idle: true, ...o }); await s.call('begin', false, 1); await s.call('advance', 0.2, 0);
    return s.page.eval(`((f, a) => { const x = gecam.session, steps = (n) => { for (let i = 0; i < n; i++) x.step(); }; x.stop?.(); return f(x.state.b, x.run, steps, a); })(${fn}, ${JSON.stringify(a)})`);
  };
  test('with opens: true the fridge, the cooker, wardrobes and drawers open, each says in which room it stands, the player is offered them, and a thing put inside is there; without it nothing does', async () => {
    const r = await ask({ of: 'house', kind: 'colonial', seed: 'maple', opens: true }, (b, g, steps) => {
      const out: any = { all: b.opens.map((o: any) => [o.kind, o.room, o.parts.length]), rooms: Object.keys(b.rooms) }, fridge = b.opens.find((o: any) => /fridge/.test(o.kind)), at = fridge.object.getWorldPosition(g.cam.position.clone()); out.inRoom = b.opens.every((o: any) => b.roomAt(o.object.getWorldPosition(at.clone())) === o.room);
      const key = g.props.add('key_ring', { on: fridge.part().inside, at: [0, 0.01, 0] }); steps(2); const p0 = key.getWorldPosition(at.clone()); out.inside = Math.hypot(p0.x - at.x, p0.z - at.z); fridge.open(0.5); steps(60); out.open = fridge.isOpen; fridge.close(0.4); steps(60); out.shut = !fridge.isOpen; return out;
    });
    assert.ok(r.all.length >= 6, `only ${r.all.length} of its things open`); for (const k of ['fridge', 'stove', 'wardrobe', 'nightstand']) assert.ok(r.all.some(([kind]: [string]) => kind.includes(k)), `no ${k} that opens: ${r.all.map((x: [string]) => x[0]).join(' ')}`); assert.ok(r.all.every(([, room, n]: [string, string, number]) => r.rooms.includes(room) && n > 0), JSON.stringify(r.all)); assert.ok(r.inRoom, 'one stands in another room than it says'); assert.ok(r.inside < 0.6 && r.open && r.shut, JSON.stringify(r));
    const none = await ask({ of: 'house', kind: 'colonial', seed: 'maple' }, (b) => { let said = ''; try { void b.opens[0].kind; } catch (e) { said = String((e as Error).message); } return { n: b.opens.length, said }; }); assert.equal(none.n, 0); assert.match(none.said, /opens: true/);
  });
  test('a room says where something more can stand against its walls, and where its floor is free: nothing in the way of a door, nobody walled in, no place twice', async () => {
    const r = await ask({ of: 'house', kind: 'colonial', seed: 'maple' }, (b, g, steps) => {
      const bad: string[] = []; let walls = 0, spots = 0; for (const [name, room] of Object.entries<any>(b.rooms)) {
        for (const [w, d, h] of [[0.9, 0.45, 1.1], [0.6, 0.4, 1.9]] as const) { const q = room.wall(w, d, { height: h, front: 0.5 }); if (!q) continue; walls++; const a = ((180 - q.facing) * Math.PI) / 180, n = { x: Math.sin(a), z: Math.cos(a) }, t = { x: n.z, z: -n.x }, from = q.at.clone(), V = q.at.constructor;
          for (const k of [-0.45, 0, 0.45]) { from.copy(q.at); from.x += t.x * k * w; from.z += t.z * k * w; from.y += 0.7; const back = g.world.ray(from, new V(-n.x, 0, -n.z), 1.5); if (!back || back.distance > d / 2 + 0.12) bad.push(`${name}: ${w} m wide, and no wall behind it`); const fore = g.world.ray(from, new V(n.x, 0, n.z), d / 2 + 0.3); if (fore) bad.push(`${name}: ${w} m wide, and something before it`); }
          for (const e of b.doors) if (Math.hypot(e.position.x - q.at.x, e.position.z - q.at.z) < w / 2 + 0.3 && Math.abs(e.position.y - q.at.y) < 1) bad.push(`${name}: before a door`); const o = g.props.add('crate_wood', { at: q.at, facing: q.facing }); void o; }
        const all = room.free(4); spots += all.length; for (const p of all) if (!room.contains(p)) bad.push(`${name}: a free place that is not in it`); } steps(5); const cut: string[] = []; for (const [name, room] of Object.entries<any>(b.rooms)) for (const other of ['landing', 'hallway']) if (b.rooms[other] && name !== other) { const w = g.world.path(b.rooms[other].at, room.at), e = w[w.length - 1]; if (!e || Math.hypot(e.x - room.at.x, e.z - room.at.z) > 0.6) cut.push(`${other} to ${name}`); } return { bad, walls, spots, cut };
    });
    assert.deepEqual(r.bad, []); assert.ok(r.walls >= 6, `${r.walls} places by the wall in the whole house`); assert.ok(r.spots >= 20, `${r.spots} free places`); assert.deepEqual(r.cut, [], 'somebody is walled in');
  });
  test('every lamp up there hangs from a ceiling, over the stairs as well', async () => {
    for (const o of [{ of: 'rowhouse', seed: 'pine' }, { of: 'house', kind: 'colonial', seed: 7 }]) { const r = await ask(o, (b, g) => { const bad: string[] = []; let n = 0; const V = g.cam.position.constructor; for (const [name, room] of Object.entries<any>(b.rooms)) for (const l of room.lamps) { const p = l.getWorldPosition(new V()); if (p.y - room.at.y < 2) continue; n++; const up = g.world.ray(p, new V(0, 1, 0), 3, { people: false }); if (!up || up.distance > 0.8) bad.push(`${name} at ${[p.x, p.y, p.z].map((x: number) => x.toFixed(1))}`); } return { n, bad }; }); assert.ok(r.n >= 5, `${o.of}: ${r.n} lamps`); assert.deepEqual(r.bad, [], `${o.of}: in mid-air`); }
  });
  test('whoever asks for room before it gets a place one can walk to, and no free strip behind the dining table', async () => {
    for (const seed of soft ? [7] : [7, 3, 'pine']) { const r = await ask({ of: 'house', kind: 'colonial', seed }, (b, g) => {
      const far: string[] = []; let n = 0; for (const [name, room] of Object.entries<any>(b.rooms)) { const q = room.wall('file_cabinet_grey', { front: 0.6 }); if (!q) continue; n++; g.props.add('file_cabinet_grey', q); const a = ((180 - q.facing) * Math.PI) / 180, to = q.at.clone(); to.x += Math.sin(a) * 0.76; to.z += Math.cos(a) * 0.76; const e = g.world.path(b.spots.living, to).at(-1); if (!e || Math.hypot(e.x - to.x, e.z - to.z) > 0.35) far.push(`${name}: ${e ? Math.hypot(e.x - to.x, e.z - to.z).toFixed(1) : 'no way at all, '} m short`); }
      return { far, n }; }); assert.deepEqual(r.far, [], `house ${seed}`); assert.ok(r.n >= 3, `house ${seed}: only ${r.n} places`); }
  });
  test('a thing of the library finds its place at a wall by its name: its back is at the wall and not in it, whatever its model is drawn round', async () => {
    const r = await ask({ of: 'house', kind: 'ranch', seed: 'maple', clutter: 0 }, (b, g, steps) => { // the picture of a model's middle is not always its middle
      const out: any[] = []; for (const id of ['chest_of_drawers', 'nightstand_brown', 'freezer_chest']) for (const [name, room] of Object.entries<any>(b.rooms)) {
        const q = room.wall(id, { front: 0.4 }); if (!q) continue; const o = g.props.add(id, q); steps(1); const a = ((180 - q.facing) * Math.PI) / 180, n = { x: Math.sin(a), z: Math.cos(a) }, V = q.at.constructor; let back = 1e9, y = q.at.y; o.updateWorldMatrix(true, true); const v = new V(); let low = 1e9, high = -1e9, left = 1e9, right = -1e9;
        o.traverse((c: any) => { const P = c.geometry?.attributes?.position; if (!P || !c.isMesh) return; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(c.matrixWorld); const d = (v.x - q.at.x) * n.x + (v.z - q.at.z) * n.z, s = (v.x - q.at.x) * n.z - (v.z - q.at.z) * n.x; back = Math.min(back, d); low = Math.min(low, v.y - y); high = Math.max(high, v.y - y); left = Math.min(left, s); right = Math.max(right, s); } });
        g.world.remove(o); const mid = (left + right) / 2, from = new V(q.at.x + n.z * mid + n.x * 0.2, y + 0.5, q.at.z - n.x * mid + n.z * 0.2), wall = g.world.ray(from, new V(-n.x, 0, -n.z), 3); out.push([id, name, +(back + (wall ? wall.distance - 0.2 : 9)).toFixed(3)]); } return { out };
    });
    assert.ok(r.out.length >= 4, `only ${r.out.length} places`); for (const [id, room, gap] of r.out) assert.ok(gap > -0.005 && gap < 0.08, `${id} in ${room}: ${gap} m between its back and the wall`);
  });
  test('locking a door that stands open shuts it first, and a burst one is whole again', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, _g, steps) => {
      const d = b.door('landing', 'bathroom'), out: any = {}; d.locked = false; d.open(0.1); steps(20); out.open = Math.round(d.angle); d.locked = true; out.at = d.locked; steps(6); out.moving = d.moving; steps(60); out.shut = d.angle; d.open(); steps(60); out.stays = d.angle;
      d.strength = 2; out.kicks = [d.kick(), d.kick()]; steps(90); out.burst = d.broken && d.angle > 60; d.locked = true; steps(60); out.mended = [d.broken, d.locked, d.angle, d.strength]; return out;
    });
    assert.ok(r.open > 70, `${r.open}`); assert.equal(r.at, true); assert.equal(r.moving, true); assert.equal(r.shut, 0); assert.equal(r.stays, 0); assert.deepEqual(r.kicks, [false, true]); assert.equal(r.burst, true); assert.deepEqual(r.mended, [false, true, 0, 2]);
  });
  test('a door that holds the first kick shows it: a gap, torn wood at the lock, and the button says so; then it bursts, and a new lock makes it whole', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const d = b.door('living', 'outside'), k = d.rooms[0] === 'outside' ? 0 : 1, out: any = {}, turn = () => Math.round(((d.object.rotation.y - d.rest) * d.way * 1800) / Math.PI) / 10, away = d.sides[k].clone().sub(d.position).setY(0).normalize();
      d.strength = 2; d.locked = true; g.player.warp([d.position.x + away.x, d.sides[k].y, d.position.z + away.z], (Math.atan2(-away.x, away.z) * 180) / Math.PI); steps(8); out.before = [turn(), d.scars.visible, g.player.atHand];
      out.first = d.kick(); let far = 0; for (let i = 0; i < 50; i++) { steps(1); far = Math.max(far, turn()); } out.jolt = far; out.after = [turn(), d.scars.visible, d.angle, d.locked]; steps(8); out.hand = g.player.atHand; out.second = d.kick(); steps(90); out.burst = [d.angle > 60, d.sprung, d.scars.visible]; d.locked = true; steps(60); out.mended = [turn(), d.scars.visible, g.player.atHand];
      const n = b.door('kitchen', 'outside'); n.strength = 'never'; n.locked = true; n.kick(); steps(50); out.never = [n.sprung, n.scars?.visible ?? false]; return out;
    });
    assert.deepEqual(r.before, [0, false, 'Kick the door in']); assert.equal(r.first, false); assert.ok(r.jolt > 5, `the leaf gives by ${r.jolt} degrees`); assert.ok(r.after[0] > 2.5 && r.after[0] < 4, `it stands ${r.after[0]} degrees out of its frame`); assert.deepEqual(r.after.slice(1), [true, 0, true]);
    assert.equal(r.hand, 'Kick it again'); assert.equal(r.second, true); assert.deepEqual(r.burst, [true, 0, true]); assert.deepEqual(r.mended, [0, false, 'Kick the door in']); assert.deepEqual(r.never, [0, false], 'one that nobody ever forces shows nothing');
  });
  test("strength 'never': no kick opens it, it says that it is locked, and nonsense is refused", async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const d = b.door('kitchen', 'outside'), k = d.rooms[0] === 'outside' ? 1 : 0, out: any = {}; d.strength = 'never'; d.locked = true; out.reads = d.strength; out.kicks = Array.from({ length: 12 }, () => d.kick()).some(Boolean); g.player.warp(d.sides[k], g.world.heading(d.position, d.sides[k])); steps(20); out.angle = d.angle; out.hand = g.player.atHand;
      d.strength = 2; steps(6); out.weak = g.player.atHand; try { d.strength = 'hard'; } catch (e) { out.error = (e as Error).message; } return out;
    });
    assert.equal(r.reads, 0); assert.equal(r.kicks, false); assert.equal(r.angle, 0); assert.equal(r.hand, 'Locked'); assert.equal(r.weak, 'Kick the door in'); assert.match(r.error, /"hard" is no strength[\s\S]*'never'/);
  });
  test('who walks up to a shut door stops an arm\'s length before it, so that the lens sees more than paint; an open one he walks through', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const d = b.doors.find((q: any) => q.rooms.includes('outside')), out: any = {}, side = d.sides.find((q: any) => !b.roomAt(q)) ?? d.sides[0], n = side.clone().sub(d.position).setY(0).normalize(), hand = (globalThis as any).gecam.session.input.bot, far = () => g.player.position.clone().sub(d.position).setY(0).dot(n);
      d.close(0.05); g.player.warp([d.position.x + n.x * 1.6, d.position.z + n.z * 1.6], (Math.atan2(-n.x, n.z) * 180) / Math.PI); steps(10); hand.vector('move', 0, 1); steps(200); out.shut = far(); d.locked = false; d.open(0.4); steps(90); out.open = far(); hand.vector('move', 0, 0); return out;
    });
    assert.ok(r.shut > 0.5 && r.shut < 0.75, `${r.shut} m before the shut door`); assert.ok(r.open < -0.3, `${r.open} m: he did not go through`);
  });
  test('knows what hangs before its windows: curtains, nets and boards are where rays would find them', async () => {
    const all = { shut: 0, blocked: 0, free: 0, clear: 0, nets: 0, windows: 0, cloth: 0 }; for (const o of [{ of: 'house', seed: 'maple' }, { of: 'house', seed: 'elm' }, { of: 'rowhouse' }, { of: 'cabin', state: 'abandoned', seed: 'ruin' }].slice(0, soft ? 2 : 4)) {
      const r = await ask(o, (b, g) => {
        const out = { shut: 0, blocked: 0, free: 0, clear: 0, nets: 0, windows: 0, cloth: 0 }, V = b.windows[0].at.clone().setScalar(0);
        for (const w of b.windows) { const h = (w.facing * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h); out.windows++; if (w.veil.net) out.nets++; if (w.veil.cloth.length) out.cloth++;
          for (let y = 1.15; y < 1.7; y += 0.1) for (let x = -0.45; x < 0.46; x += 0.1) { const at = (d: number) => V.clone().set(w.pane.x + fx * d - fz * x, w.pane.y + y, w.pane.z + fz * d + fx * x), clear = g.engine.clear(at(-0.4), at(0.9), 0), hid = w.veil.cloth.some(([p, q, lo, hi]: number[]) => x > p - 0.03 && x < q + 0.03 && y > lo && y < hi), near = w.veil.cloth.some(([p, q]: number[]) => Math.abs(x - p) < 0.06 || Math.abs(x - q) < 0.06); if (near) continue; if (hid) { out.shut++; if (!clear) out.blocked++; } else { out.free++; if (clear) out.clear++; } } } // folds wave a little at the hem
        return out; });
      for (const k in all) (all as any)[k] += (r as any)[k];
    }
    assert.ok(all.windows > 10 && all.cloth > 5 && all.nets > 0, JSON.stringify(all)); assert.ok(all.blocked > all.shut * 0.93, `rays go through what hangs there: ${JSON.stringify(all)}`); assert.ok(all.clear > all.free * 0.6, `something else hangs there: ${JSON.stringify(all)}`);
  });
  test('hiding places are only such as the player gets to with the doors as they are', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'hideaway' }, (b, g, steps) => {
      const rooms = () => [...new Set(b.hides.map((h: any) => h.room))].sort() as string[], out: any = { all: b.hides.length }, child = b.door('landing', 'child'), closet = b.closets.find((c: any) => c.room === 'bedroom');
      child.locked = true; child.strength = 'never'; out.noChild = rooms(); child.strength = 2; out.kicked = rooms(); closet.door.locked = true; closet.door.strength = 'never'; out.closet = b.hides.some((h: any) => h.door === closet.door);
      for (const d of b.doors) if (d.rooms.includes('outside')) { d.locked = true; d.strength = 'never'; } g.player.warp([40, 40]); steps(2); out.shutOut = b.hides.length; g.player.warp(b.rooms.child.at); steps(2); child.strength = 'never'; child.locked = true; steps(60); out.inside = rooms(); return out;
    });
    assert.ok(r.all >= 2, `${r.all}`); assert.deepEqual(r.noChild, ['bedroom']); assert.deepEqual(r.kicked, ['bedroom', 'child']); assert.equal(r.closet, false); assert.equal(r.shutOut, 0); assert.deepEqual(r.inside, ['child']);
  });
  test('a door leaves whoever hides behind it alone, and opens for whoever goes through', async () => {
    const r = await ask({ of: 'rowhouse' }, (b, g, steps) => {
      const c = b.closets.find((q: any) => q.room === 'bedroom'), out: any = {}, p = g.people.add('man_checked_shirt', { at: c.at, facing: c.facing }); g.player.warp(b.rooms.living.at); c.door.close(0.05); steps(20); let most = 0; const watch = (n: number) => { for (let i = 0; i < n; i += 5) { steps(5); most = Math.max(most, c.door.angle); } return Math.round(most * 10) / 10; };
      out.stands = watch(400); p.crouch = true; out.crouches = watch(300); p.crouch = false; p.lookAt(b.rooms.bedroom.at); p.face(90); out.turns = watch(300); p.goTo([p.position.x + 0.12, p.position.y, p.position.z + 0.1], { near: 0.02 }); out.fidgets = watch(200);
      p.goTo(b.rooms.bedroom.at); steps(420); out.angle = c.door.angle; out.room = b.roomAt(p.position); out.left = p.position.distanceTo(b.rooms.bedroom.at); return out;
    });
    assert.deepEqual([r.stands, r.crouches, r.turns, r.fidgets], [0, 0, 0, 0]); assert.ok(r.angle > 50, `${r.angle}`); assert.equal(r.room, 'bedroom'); assert.ok(r.left < 0.6, `${r.left} m to go`);
  });
  test('people take a door by its knob, from both sides, and shut it behind them when told to: it does not open before they are there', async () => {
    const r = await ask({ of: 'office' }, (b, g, steps) => {
      g.player.warp([60, 60]); const out: { door: number; back: number; shuts: boolean; hand: boolean | null; far: number; angle: number }[] = []; for (const [i, d] of b.doors.entries()) for (const back of [0, 1]) {
        d.locked = false; d.close(0.05); steps(12); const n = d.frame.into.clone().setY(0).normalize(), k = back ? -1 : 1, mid = d.position.clone(), at = (m: number) => { const p = mid.clone().addScaledVector(n, m), e = g.world.ground(p.x, p.z, mid.y + 0.6); return e.none || !g.world.roomy(p.setY(e.y)) || !g.world.sees(mid.clone().setY(mid.y + 1).addScaledVector(n, Math.sign(m) * 0.12), p.clone().setY(p.y + 1)) ? null : p; }, from = at(-k * 1.9), to = at(k * 1.6); if (!from || !to) continue;
        const shuts = out.length % 2 === 1, p = g.people.add('man_checked_shirt', { at: from, facing: g.world.heading(to, from) }); steps(6); const way = p.goTo(to, { shuts, near: 0.3 }); let hand: boolean | null = null; for (let q = 0; q < 420 && !way.done; q++) { steps(2); if (hand === null && d.angle > 4) hand = d.hand === p; } const x = p.position.clone().sub(mid); out.push({ door: i, back, shuts, hand, far: x.dot(n) * k, angle: d.angle }); p.remove(); steps(2);
      } return out;
    });
    assert.ok(r.length >= 6, `only ${r.length} ways with room`); for (const q of r) { assert.equal(q.hand, true, `door ${q.door}: nobody had his hand on it as it opened`); assert.ok(q.far > 0.6, `door ${q.door}: he did not get through`); if (q.shuts) assert.ok(q.angle < 6, `door ${q.door} stands open behind him (${q.angle.toFixed(0)} degrees)`); }
  });
  test('whoever hides behind a door stays hidden when it is opened, and whoever stands before it steps back', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      const h = b.hides.find((q: any) => q.kind === 'behind the door'), d = h.door, k = d.rooms[0] === h.room ? 0 : 1, eye = d.sides[1 - k].clone().setY(d.position.y + 1.6), out: any = {}, me = g.player; me.warp(h.at, h.facing); d.close(0.05); steps(20); const was = me.position.clone(); d.open(0.6); steps(90);
      out.moved = me.position.distanceTo(was); out.angle = d.angle; out.seen = [1.3, 0.9].some((y) => g.world.sees(eye, me.position.clone().setY(me.position.y + y))); d.close(0.05); steps(20); me.warp(d.sides[k], 0); steps(4); const p0 = me.position.clone(); d.open(0.6); steps(60); out.back = me.position.distanceTo(p0); out.wide = d.angle; out.clear = me.position.distanceTo(d.position); return out;
    });
    assert.ok(r.moved < 0.12, `moved ${r.moved} m`); assert.ok(r.angle > 60, `${r.angle}`); assert.equal(r.seen, false); assert.ok(r.back > 0.15 && r.back < 0.9, `stepped back ${r.back} m`); assert.ok(r.wide > 85, `${r.wide}`);
  });
  test('whoever walks at the back of an open leaf goes round its edge, and it does not fall shut before his nose; only who has no room there pushes it', async () => {
    const walk = (b: any, g: any, steps: (n: number) => void, a: { box: boolean }) => {
      const me = g.player, hand = (globalThis as any).gecam.session.input.bot, V = (x: number, y: number, z: number) => me.position.clone().set(x, y, z), out: any[] = [];
      for (const [i, d] of b.doors.entries()) {
        if (d.rooms.includes('outside')) continue; d.locked = false; d.open(0.05); hand.vector('move', 0, 0); me.warp(b.rooms.living.at); steps(12); const h = d.object.getWorldPosition(V(0, 0, 0)), e = d.object.localToWorld(V(1, 0, 0)).sub(h).setY(0).normalize(), w = d.width, y = d.position.y;
        // behind it is where the doorway is not
        const n = V(-e.z, 0, e.x), to = d.position.clone().sub(h).setY(0).normalize(); if (n.dot(to) > 0) n.negate(); const at = (far: number, off: number) => V(h.x + e.x * far + n.x * off, y, h.z + e.z * far + n.z * off), stays = (q: any) => { me.warp([q.x, q.y, q.z], 0); steps(6); return Math.hypot(me.position.x - q.x, me.position.z - q.z) < 0.05; };
        if (d.angle < 60 || ![[w * 0.55, 0.8], [w * 0.55, 0.5], [w + 0.4, 0.5], [w + 0.4, 0.1], [w + 0.4, -0.35]].every(([far, off]) => stays(at(far!, off!)))) continue; // furniture
        let box: any = null; if (a.box) { const s = d.solid; box = new s.constructor(new s.geometry.constructor(0.5, 2, 1.6), s.material); box.position.copy(at(w + 0.42, 0)).setY(y + 1); d.object.getWorldQuaternion(box.quaternion); g.world.add(box); }
        const from = at(w * 0.55, 0.75); me.warp([from.x, from.y, from.z], (Math.atan2(-n.x, n.z) * 180) / Math.PI); steps(6); let least = d.angle; hand.vector('move', 0, 1); for (let k = 0; k < 36; k++) { steps(5); least = Math.min(least, d.angle); } hand.vector('move', 0, 0);
        const p = me.position.clone().sub(h), far = p.x * e.x + p.z * e.z, off = p.x * n.x + p.z * n.z; out.push({ i, rooms: d.rooms.join('>'), least: Math.round(least), round: off < 0.1 || far > w + 0.2 }); if (box) g.world.remove(box);
      }
      return out;
    };
    let ways = 0; for (const [of, seed] of [['rowhouse', 'maple'], ['rowhouse', 'elm'], ['rowhouse', 'telly'], ['house', 'maple'], ['ranch', 'maple'], ['cabin', 'maple']]) for (const q of await ask({ of, seed, clutter: 0 }, walk, { box: false })) { const what = `${of} ${seed}, door ${q.i} ${q.rooms}`; ways++; assert.ok(q.least > 45, `${what}: it falls shut, ${q.least} degrees`); assert.ok(q.round, `${what}: he does not get round it`); } assert.ok(ways >= 5, `${ways} doors with room behind them`);
    let shut = 0, all = 0; for (const q of await ask({ of: 'rowhouse', seed: 'maple', clutter: 0 }, walk, { box: true })) { all++; if (q.least < 40) shut++; } assert.ok(all > 0 && shut === all, `with no room beyond the edge ${shut} of ${all} let him out`);
  });
  test('who gives up in a shut closet comes out by himself: his way leads to the place before it, and the door opens', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      g.player.warp(b.rooms.living.at); return b.closets.map((c: any) => { const p = g.people.add('man_checked_shirt', { at: c.at, facing: c.facing }); c.door.close(0.05); steps(20); const shut = c.door.angle, done = p.goTo(c.front); let n = 0; while (!done.done && n < 600) { steps(10); n += 10; } const out = { shut, seconds: n / 60, left: Math.hypot(p.position.x - c.front.x, p.position.z - c.front.z), room: b.roomAt(p.position) === c.room, open: c.door.angle, hide: b.hides.find((h: any) => h.door === c.door)?.front === c.front }; p.remove(); return out; });
    });
    assert.equal(r.length, 2); for (const q of r) { assert.equal(q.shut, 0); assert.ok(q.seconds < 6 && q.left < 0.45 && q.room && q.open > 40, JSON.stringify(q)); assert.equal(q.hide, true); }
  });
  test('who is taller than a door comes through it as well', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      g.player.warp(b.rooms.living.at); return b.closets.map((c: any) => { const p = g.people.add('creature_tall', { at: c.at, facing: c.facing }); c.door.open(0.05); steps(20); const done = p.goTo(c.front); let n = 0; while (!done.done && n < 480) { steps(10); n += 10; } const out = { seconds: n / 60, left: Math.hypot(p.position.x - c.front.x, p.position.z - c.front.z), room: b.roomAt(p.position) === c.room }; p.remove(); return out; });
    });
    assert.equal(r.length, 2); for (const q of r) assert.ok(q.seconds < 6 && q.left < 0.45 && q.room, JSON.stringify(q));
  });
  test('a light switch is offered with power, and not without', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly' }, (b, g, steps) => {
      const at = () => g.player.atHand; for (const n of ['kitchen', 'living', 'dining', 'bedroom', 'child', 'landing']) for (const d of b.doors) for (const k of [0, 1]) if (d.rooms[k] === n) for (let a = 0; a < 360; a += 45) { g.player.warp(d.sides[k], a); steps(2); if (at() !== 'Light switch') continue; b.power = false; steps(8); const off = at(); b.power = true; steps(8); return { on: 'Light switch', off, again: at() }; } return null;
    });
    assert.ok(r, 'a switch within reach of some door'); assert.notEqual(r!.off, 'Light switch'); assert.equal(r!.again, 'Light switch');
  });
  test('the key opens the door one stands before, shut or ajar and from either side, and never the one beside it; wide open it is left alone', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'warrant' }, (b, g, steps) => {
      const p = g.player, out: any[] = [], all = b.doors.filter((d: any) => !b.closets.some((c: any) => c.door === d)), set = (d: any, a: number) => { d.angle = d.from = d.to = a; d.t = 1; d.pose(); d.object.updateWorldMatrix(true, true); };
      for (const d of all) for (const k of [0, 1]) for (const open of [0, 27.6, 92]) {
        for (const q of all) { q.locked = false; set(q, 0); } set(d, open); const away = d.sides[k].clone().sub(d.position).setY(0).normalize(), at = d.position.clone().addScaledVector(away, 1); p.warp([at.x, d.sides[k].y + 0.05, at.z], g.world.heading(d.position, at)); p.pitch = 0; steps(4);
        const u = p.focus, hand = p.atHand; if (u && /door/.test(hand)) u.use(p); steps(100); const moved = all.filter((q: any) => q !== d && q.angle > 1).map((q: any) => String(q.rooms)); if (moved.length || (open < 60 ? d.angle < 60 || hand !== 'Open the door' : hand === 'Open the door')) out.push([String(d.rooms), 'from', d.rooms[k], open, hand, Math.round(d.angle), moved]);
      } return out;
    });
    assert.deepEqual(r, []);
  });
  test('in a doorway one is in the nearer room, on the threshold in the one inside', async () => {
    const r = await ask({ of: 'rowhouse' }, (b) => { const out: string[] = []; for (const d of b.doors) for (let k = 0; k <= 20; k++) { const p = d.sides[0].clone().lerp(d.sides[1], k / 20), half = k < 10 ? d.rooms[0] : d.rooms[1], at = b.roomAt(p), closet = b.closets.some((c: any) => c.door === d), away = p.distanceTo(d.position); if (closet) continue; if (at === null && away < 0.22) out.push(`${d.rooms} ${k}: nowhere`); else if (at !== null && half !== 'outside' && away > 0.08 && at !== half) out.push(`${d.rooms} ${k}: ${at}`); if (at !== null && !b.rooms[at].contains(p)) out.push(`${at} does not contain it`); } return out; });
    assert.deepEqual(r, []);
  });
  test('a power cut: lamps, television and hum die, switches do nothing, a candle burns on; then everything is as it was', async () => {
    const r = await ask({ of: 'rowhouse', seed: 'telly', time: '1994-05-20 22:30' }, (b, g, steps) => {
      const rooms = Object.values(b.rooms) as any[], lamps = rooms.flatMap((q) => q.lamps), on = () => lamps.filter((l) => l.on).length, out: any = {}, glow = () => { let n = 0; b.object.traverse((o: any) => { const m = o.material; if (m?.emissiveMap && m.emissiveIntensity > 1 && m.name === 'sheet_tv') n++; }); return n; };
      b.lights(true); steps(3); out.before = on(); out.was = lamps.map((l) => l.on); out.telly = glow(); g.player.warp(b.rooms.kitchen.at); steps(20); b.power = false; steps(20); out.dark = on(); out.tellyDark = glow(); out.silent = g.sound.powerless;
      const k = b.rooms.kitchen; k.light(); steps(2); out.switched = on(); const c = g.light.lamp({ kind: 'bulb', lm: 13, kelvin: 1850 }); g.scene.add(c); steps(3); out.candle = c.on;
      b.power = true; steps(20); out.after = on(); out.same = lamps.every((l, i) => l.on === out.was[i]); out.tellyAgain = glow(); out.hum = g.sound.powerless; b.power = false; b.lights(false); b.power = true; steps(2); out.meant = on(); b.power = false; steps(3); lamps[0].on = true; steps(1); out.forced = on(); b.power = true; steps(1); out.later = lamps[0].on; return out;
    });
    assert.ok(r.before > 5, `${r.before} lamps`); assert.equal(r.dark, 0); assert.equal(r.switched, 0); assert.equal(r.forced, 0); assert.equal(r.candle, true); assert.equal(r.after, r.before); assert.equal(r.same, true); assert.ok(r.telly > 0, 'this house has a television that is on'); assert.equal(r.tellyDark, 0); assert.equal(r.tellyAgain, r.telly); assert.equal(r.silent, true); assert.equal(r.hum, false); assert.equal(r.meant, 0); assert.equal(r.later, true, 'what the game switches on during a power cut burns afterwards');
  });
});
test('without power the fridge in the surroundings falls silent, and nothing else does', () => {
  const beds = new Map<string, { gain: number; muffled: number; stop(): void }>(), b = new Beds({ bed: (id: string, gain: number) => { const q = { gain, muffled: 0, stop() {} }; beds.set(id, q); return q; }, play: () => null, need: () => true, mic: { x: 0, y: 1.6, z: 0 } } as any, new Random(3));
  const air = { falling: 0, snowing: false, wind: 1, roof: 1, car: 0, leafy: false }, gains = (powerless: boolean) => { b.step(1 / 60, { ...air, powerless }); return ['room_quiet', 'room_fridge'].map((id) => beds.get(id)!.gain > 0.01); };
  b.set({ where: 'in', layers: [['room_quiet', 1], ['room_fridge', 0.45]] }, 1, 1); assert.deepEqual([gains(false), gains(true), gains(false)], [[true, true], [true, false], [true, true]]);
});
describe('trees', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); await s.call('begin', false, 1); await s.call('advance', 0.2, 0); }); after(async () => { await s?.close(); });
  /** Builds a place and counts the trees within so many metres of its ground, as the world knows it, and in all. Pots and bushes are none. */
  const planted = async (kind: string, o: object, reach = 29.9): Promise<{ near: number; all: number; close: number; error?: string }> => { await s.call('begin', false, 1); await s.call('advance', 0.3, soft ? 0.02 : 0.3); await s.page.send('HeapProfiler.collectGarbage'); return s.page.eval(`(({ kind, o, reach }) => { const x = gecam.session, b = x.state, g = x.run, list = [], plant = g.place.trees, V = g.player.position.constructor; g.place.trees = (q) => { for (const t of q.at) if (t.kind !== 'bush' && t.height >= 2.5) list.push([q.within, new V(...t.at)]); return plant.call(g.place, q); };
    let error; try { b.make(kind, o); } catch (e) { error = e.message; } finally { delete g.place.trees; if (g.place.trees !== plant) g.place.trees = plant; } let close = 99; const near = list.map(([o, p]) => { o.updateWorldMatrix(true, false); return o.localToWorld(p); }).filter((p) => g.world.claims.some((c) => c.out(p.x, p.z) < reach)); near.forEach((p, i) => near.slice(i + 1).forEach((q) => { close = Math.min(close, Math.hypot(p.x - q.x, p.z - q.z)); })); return { near: near.length, all: list.length, close, error }; })(${JSON.stringify({ kind, o, reach })})`); };
  test('`trees` means so many on the ground of a place, false none, and leaves the woods in the distance alone', async () => {
    const bad: string[] = []; for (const kind of soft ? ['house', 'rowhouse', 'gardenCentre'] : ['house', 'rowhouse', 'cabin', 'shop', 'diner', 'gardenCentre', 'town']) {
      const reach = kind === 'town' ? 150 : 29.9, usual = await planted(kind, { seed: 'grove' }, reach), none = await planted(kind, { seed: 'grove', trees: false }, reach); if (none.near) bad.push(`${kind}: trees: false leaves ${none.near}`); if (kind !== 'rowhouse' && !(none.all > 80)) bad.push(`${kind}: the horizon is bare`); if (usual.error || none.error) bad.push(`${kind}: ${usual.error ?? none.error}`);
      for (const n of soft ? [3] : [1, 3, 8]) { const r = await planted(kind, { seed: 'grove', trees: n }, reach); if (r.near !== n) bad.push(`${kind}: trees: ${n} gives ${r.near} ${r.error ?? ''}`); if (r.close < 0.8) bad.push(`${kind}: two of ${n} trees ${r.close.toFixed(1)} m apart`); }
    }
    for (const kind of ['main', 'rowhouses', 'suburb']) for (const n of soft ? [6] : [false, 6, 20]) { const r = await planted('street', { kind, length: 90, life: 0, cars: 0, seed: 'grove', trees: n }); if (r.near !== (n || 0)) bad.push(`a ${kind} street: trees: ${n} gives ${r.near} ${r.error ?? ''}`); }
    assert.deepEqual(bad, []);
  });
  test('where nothing grows or no more fit it says so', async () => {
    for (const [kind, o, why] of [['office', { trees: 3 }, /asphalt in the middle of a city/], ['street', { kind: 'tokyo', trees: 2 }, /nothing grows in a tokyo street/], ['rowhouse', { street: false, trees: 5 }, /no room for 5 trees[\s\S]*trees: 1 fit here/], ['house', { trees: -1 }, /trees: false for none/], ['shop', { trees: 'many' }, /trees: false for none/], ['shop', { front: true, trees: 2 }, /stands in a row/]] as const) assert.match((await planted(kind, o)).error ?? '', why, JSON.stringify(o));
    assert.equal((await planted('office', { trees: false })).error, undefined);
  });
});
describe('the ground', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/pits'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  test('nowhere does one get into a hollow and not out again: behind the shops, round the ends of a street, beside the paving', async () => {
    const names = ['main', 'rowhouses', 'suburb', 'tokyo', 'town', 'desertTown', 'shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'house', 'ranch', 'house_alone', 'house_without_garden', 'rowhouse', 'rowhouse_alone', 'cabin'], bad: string[] = [];
    for (const name of names) {
      await s.page.evalWith({}, (n: string) => { (globalThis as any).pits = n; }, name); await s.call('begin', false, 1); await s.page.send('HeapProfiler.collectGarbage');
      const r: { area: number; traps: string[] } = await s.page.evalWith({ timeout: 120000 }, () => {
        const S = (globalThis as any).gecam.session, g = S.run, st = S.state, V = g.player.position.constructor, R = st.reach as number, C = 0.4, N = Math.round((2 * R) / C), y = new Float32Array(N * N).fill(NaN), down = new V(0, -1, 0), c = st.middle.clone(), X = (i: number) => c.x - R + (i + 0.5) * C, Z = (j: number) => c.z - R + (j + 0.5) * C; for (let i = 0; i < 20; i++) S.step();
        for (let k = 0; k < N * N; k++) { const q = g.world.ray(new V(X(k % N), c.y + 1.7, Z(Math.floor(k / N))), down, 6, { people: false, vehicles: false }); if (q) y[k] = q.point.y; }
        const free = (k: number) => !Number.isNaN(y[k]) && y[k] < c.y + 1.2, up = (a: number, b: number) => free(b) && y[b] - y[a] < 0.36, seen2 = new Map<number, boolean>(), open = (a: number, b: number) => { const key = Math.min(a, b) * 4e5 + Math.max(a, b); let v = seen2.get(key); if (v === undefined) { const p = new V(X(a % N), Math.max(y[a], y[b]) + 0.7, Z(Math.floor(a / N))), d = new V(X(b % N), p.y, Z(Math.floor(b / N))).sub(p), l = d.length(); seen2.set(key, (v = !g.world.ray(p, d.normalize(), l, { people: false, vehicles: false }))); } return v; };
        const near = (k: number) => [k % N ? k - 1 : -1, k % N < N - 1 ? k + 1 : -1, k - N, k + N < N * N ? k + N : -1].filter((q) => q >= 0), flood = (from: number, ok: (a: number, b: number) => boolean) => { const seen = new Uint8Array(N * N), list = [from]; seen[from] = 1; while (list.length) { const a = list.pop()!; for (const b of near(a)) if (!seen[b] && ok(a, b)) { seen[b] = 1; list.push(b); } } return seen; };
        const at = Math.floor((st.start.z - (c.z - R)) / C) * N + Math.floor((st.start.x - (c.x - R)) / C), there = flood(at, (a, b) => up(a, b) && open(a, b)), back = flood(at, (a, b) => free(b) && up(b, a) && open(a, b)), done = new Set<number>(), traps: string[] = []; let n = 0;
        /** A body stands there without being pushed away: slits behind a woodpile are no traps. */
        const fits = (k: number) => { const b = { position: new V(X(k % N), y[k] + 0.02, Z(Math.floor(k / N))), velocity: new V(), radius: 0.27, height: 1.78 }, x = b.position.x, z = b.position.z; for (let i = 0; i < 3; i++) g.world.walk(b, 1 / 60); return Math.hypot(b.position.x - x, b.position.z - z) < 0.02; };
        for (let k = 0; k < N * N; k++) { if (!there[k]) continue; n++; if (back[k] || done.has(k)) continue; const list = [k], all: number[] = []; done.add(k); while (list.length) { const a = list.pop()!; all.push(a); for (const b of near(a)) if (!done.has(b) && there[b] && !back[b]) { done.add(b); list.push(b); } } if (all.length > 2 && all.some(fits)) traps.push(`${(all.length * C * C).toFixed(1)} square metres round ${X(k % N).toFixed(1)}, ${Z(Math.floor(k / N)).toFixed(1)}, ${y[k].toFixed(2)} high`); }
        return { area: n * C * C, traps };
      });
      if (r.area < 200) bad.push(`${name}: only ${r.area.toFixed(0)} square metres to walk on`); for (const t of r.traps) bad.push(`${name}: ${t}`);
    }
    assert.deepEqual(bad, []);
  });
});
