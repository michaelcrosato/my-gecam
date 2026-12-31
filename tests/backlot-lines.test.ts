// One line of code of the catalogue where BACKLOT shows it: whoever asks for a movement sees it from beginning to end, and it does there what it says. On the bare stage of moves.test.ts there is no lot in the way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { onLot, playOn } from './backlot-lab.ts';
import { J } from '../engine/src/people/rig.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
import { bodies, read } from '../tools/moves/bench.ts';
import { Cameraman } from '../games/backlot/follow.ts';
import { bound } from '../games/backlot/homes.ts';

const lot = await onLot(), { d, l } = lot, DEG = 180 / Math.PI, v = new Vector3(), round = (deg: number): number => ((deg + 900) % 360) - 180;
interface Seen { /** Share of the time in which he is in the picture. */ inside: number; aside: number; error: string | null; missing: string[]; from: Vector3; to: Vector3; turned: number; /** Metres ahead and to the right, as he looked when he began. */ ahead: number; right: number; people: any[]; hand: boolean; opened: number; door: any; /** What he was at any time meanwhile; after the cut he is so no more. */ was: { low: boolean; rode: boolean; aimed: boolean } }
/** Plays a movement where the visitor is taken to see it, and holds the camcorder on it as the game does. */
async function seen(name: string): Promise<Seen> {
  const w = d.where(name)!, s = l.spots[w.spot], sc = d.programmes[w.spot]!.scenes[w.scene]!, seat = d.seat(w.spot, w.scene), eye = seat.view.clone().setY(seat.view.y + 1.62), door = s.with.door, me = { heading: Math.atan2(seat.look.x - eye.x, -(seat.look.z - eye.z)) * DEG, pitch: Math.atan2(seat.look.y - eye.y, Math.hypot(seat.look.x - eye.x, seat.look.z - eye.z)) * DEG, position: seat.view.clone(), head: eye };
  const man = new Cameraman(w.spot, name, me), near = bound(s, MOVES[sc.moves.split(' ')[0]!]!), o: Seen = { inside: 0, aside: 0, error: null, missing: [], from: null as any, to: new Vector3(), turned: 0, ahead: 0, right: 0, people: [], hand: false, opened: 0, door, was: { low: false, rode: false, aimed: false } }; let n = 0, ok = 0, h0 = 0, last = 0;
  const r = await playOn(lot, w.spot, w.scene, (t, people) => {
    assert.ok(man.step(1 / 60, me, d.live.get(w.spot), near), 'the cameraman lets go of it by himself'); const p = people[0] as any; o.people = people; if (!o.from) { o.from = p.position.clone(); h0 = last = p.heading; } o.to.copy(p.position); o.turned += round(p.heading - last); last = p.heading; o.was.low ||= !!p.crouch; o.was.rode ||= !!p.riding; o.was.aimed ||= !!p.aiming; if (door?.frame) { o.hand ||= door.hand === p && door.angle < 12; o.opened = Math.max(o.opened, door.angle); }
    if (Math.round(t * 60) % 6) return; n++; const who = sc.people && sc.people > 1 ? people : [p]; let all = true; for (const q of who as any[]) { q.body.jointAt((J as any).head, v); const off = Math.abs(round(Math.atan2(v.x - eye.x, -(v.z - eye.z)) * DEG - me.heading)), up = Math.atan2(v.y - eye.y, Math.hypot(v.x - eye.x, v.z - eye.z)) * DEG - me.pitch; o.aside = Math.max(o.aside, off); if (off > 33 || Math.abs(up) > 20.4) all = false; } if (all) ok++;
  });
  const x = o.to.x - o.from.x, z = o.to.z - o.from.z, a = h0 / DEG; o.ahead = x * Math.sin(a) - z * Math.cos(a); o.right = x * Math.cos(a) + z * Math.sin(a); o.inside = ok / Math.max(1, n); o.error = r.error; o.missing = r.missing; return o;
}
const line = (name: string): boolean => { const w = d.where(name); return !!w && d.programmes[w.spot]!.scenes[w.scene]!.far !== undefined; }, moved = (o: Seen): number => Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z);

/** What comes of an order: no recording belongs to it by which one could tell. */
const COMES: Record<string, (o: Seen) => boolean> = {
  pull_door: (o) => o.hand && o.opened > 60 && o.door.towards(o.from) !== o.door.towards(o.to), close_door: (o) => o.hand && o.opened > 60 && o.door.towards(o.from) !== o.door.towards(o.to),
  walk: (o) => o.ahead > 4, walk_start: (o) => moved(o) > 3, walk_stop: (o) => moved(o) > 3, run_start: (o) => moved(o) > 5, run_stop: (o) => moved(o) > 5, /* with their first and last steps, for there is a recording of those */
  walk_backwards: (o) => o.ahead < -1.5 && Math.abs(o.turned) < 40, step_sideways: (o) => Math.abs(o.right) > 1 && Math.abs(o.ahead) < 0.8 && Math.abs(o.turned) < 40, turn_and_walk: (o) => Math.abs(o.turned) > 130 && moved(o) > 3, turn_on_spot: (o) => moved(o) < 0.6,
  creep: (o) => o.was.low && moved(o) > 2, follow: (o) => moved(o) > 3 && o.people[0].position.distanceTo(o.people[1].position) < 2.6, flee: (o) => moved(o) > 4, wander: (o) => moved(o) > 0.5, patrol: (o) => moved(o) > 0.5, run_look_back: (o) => moved(o) > 7,
  mount_motorcycle: (o) => o.was.rode, dismount_motorcycle: (o) => !o.people[0].riding && moved(o) > 0.3, get_out: (o) => !o.people[0].riding && moved(o) > 0.4, aim: (o) => o.was.aimed, escort: (o) => moved(o) > 3, squad_walk: (o) => moved(o) > 5,
};
test('an order does what it says where it is shown', async () => { const wrong: string[] = []; for (const [name, comes] of Object.entries(COMES)) { if (!line(name)) { wrong.push(`${name} is shown by no line of its own`); continue; } const o = await seen(name); if (o.error || o.missing.length || !comes(o)) wrong.push(`${name}: ${o.error ?? (o.missing.length ? 'its recording was not seen' : null) ?? `${moved(o).toFixed(1)} m, ${o.ahead.toFixed(1)} ahead, ${o.right.toFixed(1)} to the right, turned by ${o.turned.toFixed(0)}, door ${o.opened.toFixed(0)}, ${o.hand ? 'by hand' : 'not by hand'}`}`); } assert.deepEqual(wrong, []); });
test('what he has asked for he sees again and again, with nobody of another spot in his picture, until he goes on', async () => {
  const { g } = lot, A = lot.s.assets.ready as Map<string, unknown>; for (const p of Object.values(d.programmes)) for (const id of p.cast) { if (!bodies.has(id)) bodies.set(id, await read(id)); A.set(id, bodies.get(id) as unknown); } d.only = null; const before = d.strict; d.strict = false;
  try { for (const name of ['knee_slide', 'mop']) {
    const w = d.where(name)!, title = d.programmes[w.spot]!.scenes[w.scene]!.title, { view, look } = d.show(w.spot, w.scene), aim = Math.atan2(look.x - view.x, look.z - view.z), wrong: string[] = []; g.player.warp(view, g.world.heading(look, view)); let most = 0;
    for (let i = 0; i < 60 * 40 && most < 2; i++) { lot.step(); const q = d.live.get(w.spot); assert.equal(q?.take.scene.title, title, 'another scene came on by itself'); if (q.state === 'action') most = Math.max(most, q.take.n); if (i % 30 === 0) for (const [k, o] of d.live) if (k !== w.spot) for (const p of o.take.all) { const x = p.position.x - view.x, z = p.position.z - view.z, off = Math.abs(round((Math.atan2(x, z) - aim) * DEG)); if (Math.hypot(x, z) < 3 && off < 40) wrong.push(`${p.name} of ${k} after ${(i / 60).toFixed(0)} s`); } }
    assert.equal(most, 2, `${name} is not played twice`); assert.deepEqual([...new Set(wrong)], []); const now = d.live.get(w.spot)!; d.next(now); for (let i = 0; i < 90; i++) lot.step(); assert.notEqual(d.live.get(w.spot)!.take.scene.title, title, 'the next one, please');
  } } finally { for (const k of [...d.live.keys()]) d.strike(k); d.strict = before; }
});
test('a car the visitor has taken is his: no take puts it back under him, nobody plays with it while it is away, and when he asks for what needs it it is there again', async () => {
  const { motorpool } = await import('../games/backlot/motorpool.ts'), { g } = lot, me = g.player, A = lot.s.assets.ready as Map<string, unknown>, before = d.strict, pool = motorpool(g, l, d), go = (seconds: number): void => { for (let i = 0; i < seconds * 60; i++) { lot.step(); pool.step(); } }; d.only = null; d.strict = false;
  try { for (const [key, which] of [['kerb_sedan', 'car'], ['traffic_stop', 'police']] as const) {
    const s = l.spots[key], car = s.with[which], home = car.position.clone(), way = car.heading, off = (): number => car.position.distanceTo(home); for (const id of d.programmes[key]!.cast) { if (!bodies.has(id)) bodies.set(id, await read(id)); A.set(id, bodies.get(id) as unknown); }
    me.walk({ at: s.view, facing: s.look }); d.only = key; d.dress(key); go(0.2); assert.equal(d.live.get(key)?.state, 'marks'); me.drive(car); go(0.1); assert.equal(me.vehicle, car); car.place([home.x - 9, home.z], way, 0); go(8); assert.equal(d.live.get(key)?.state, 'marks', `${key}: they play with a car that is not there`); assert.ok(off() > 7, `${key}: it is taken from under him`);
    car.place([home.x, home.z - 70], way, 0); go(0.5); d.strike(key); go(0.2); assert.ok(off() > 60 && me.vehicle === car, `${key}: he sits in it ${off().toFixed(0)} m from its place, with ${me.vehicle === car ? 'his hands on the wheel' : 'nothing around him'}`);
    me.walk({ at: [car.position.x + 3, car.position.z], facing: 0 }); go(0.3); d.dress(key); go(0.2); d.strike(key); assert.ok(off() > 60, `${key}: it is gone from where he has just left it`); const { view, look } = d.show(key, 0); me.warp(view, g.world.heading(look, view)); go(0.1); assert.ok(off() < 0.2, `${key}: it is still ${off().toFixed(0)} m away`); let on = false; for (let i = 0; i < 20 && !on; i++) { go(0.5); on = d.live.get(key)?.state === 'action'; } assert.ok(on, `${key}: nobody plays`); d.strike(key); go(0.3);
  } } finally { for (const k of [...d.live.keys()]) d.strike(k); d.strict = before; d.lent.clear(); }
});
test('whoever only looks on stands neither before the lens nor in the way', async () => {
  const { Take } = await import('../games/backlot/director.ts'), wrong: string[] = []; for (const [k, p] of Object.entries(d.programmes)) {
    const s = l.spots[k], t = new Take(lot.g, l, s, p, p.cast as any); for (const [i, sc] of p.scenes.entries()) {
      const many = sc.people ?? 1; if (sc.far === undefined || many >= p.cast.length) continue; t.scene = sc; const { view } = d.seat(k, i), at = t.order().map((q) => t.mark(q).at), off = (a: Vector3, b: Vector3): number => Math.abs(round((Math.atan2(a.x - view.x, a.z - view.z) - Math.atan2(b.x - view.x, b.z - view.z)) * DEG)), far = (a: Vector3): number => Math.hypot(a.x - view.x, a.z - view.z);
      for (const a of at.slice(many)) if (at.slice(0, many).some((b) => (far(a) < far(b) + 0.3 && off(a, b) < 24) || Math.hypot(a.x - b.x, a.z - b.z) < 0.8)) wrong.push(`${k}: ${sc.moves}`);
    }
  } assert.deepEqual(wrong, []);
});
/** Whoever goes far, and of the others every twelfth: all of them take a quarter of an hour. `GC_ALL=1` */
const names = Object.keys(MOVES).filter(line), far = (name: string): boolean => { const w = d.where(name)!; return Math.abs(d.programmes[w.spot]!.scenes[w.scene]!.far!) >= 1.2; }, /** What needs room or things that are not alike in two places: all of it. Three of these did nothing at all where they were shown. */ asks = (name: string): boolean => { const m = MOVES[name]!, needs = m.needs ?? ''; return !!m.over || (/partner/.test(needs) && /seat|bed/.test(needs)) || (/\bcar\b/.test(needs) && !m.order) || /position\.y/.test(m.code ?? ''); }, some = names.filter((n, i) => !!process.env.GC_ALL || asks(n) || (far(n) ? i % 3 === 0 : i % 12 === 0));
test(`whoever is asked for stays in the picture until it is done (${some.length} of ${names.length} lines)`, async () => { const wrong: string[] = []; for (const name of some) { const o = await seen(name); if (o.error) wrong.push(`${name}: ${o.error}`); else if (o.missing.length) wrong.push(`${name} was not seen`); else if (o.inside < 0.88) wrong.push(`${name} at ${d.where(name)!.spot}: only ${(o.inside * 100).toFixed(0)} % of the time in the picture, ${o.aside.toFixed(0)} degrees aside`); } assert.deepEqual(wrong, []); });
