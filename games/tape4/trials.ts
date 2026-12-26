import { THREE } from 'gecam';
import { creature } from './it.ts';

// What happens in the challenges that the night itself does not have. Each begins in the middle of the thing.
type P2 = [number, number];
const RAD = Math.PI / 180, flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const high = (p: any, up: number): THREE.Vector3 => { const q = p.position.clone(); q.y += up; return q; };

/** Lamp dead, and the picture has long got used to it. */
export function blind(g: any, s: any): void { g.player.torch.battery = 0; g.player.torch.on = false; s.dark = 0.99; s.warned = true; }

/** The lamp alone does not save him: whoever stands where it saw him last has it coming once more, from close by. */
export function* stays(g: any, s: any): any {
  const p = g.player, from = p.position.clone(), stands = () => !p.torch.on && !p.crouching && flat(p.position, from) < 1; yield () => s.over || (s.hunt.state !== 'away' && s.hunt.distance < 4.6); if (s.over || !stands()) return;
  s.hunt.charge(); const it = s.it.mind; yield () => { if (stands()) { it.trace = 0; it.known.copy(p.position); } return s.over || !stands(); };
}

/** It stands at the fire, has its back to him and listens. One upright step within fifteen metres, or a sleeve that brushes it, and it turns round. */
export function* listens(g: any, s: any, at: P2, away: P2): any {
  const it = (s.it = creature(g, at, away)), p = g.player; g.sound.play('creature_breath', { at: it, gain: 1.1 });
  yield () => s.over || flat(it.position, p.position) < 1.35 || (p.speed > 0.95 && !p.crouching && flat(it.position, p.position) < 15); if (s.over) return;
  s.noticed = g.time; g.log('it has heard him'); it.lookAt(p); it.face([p.position.x, p.position.z]); g.sound.play('creature_scream', { at: it }); p.fear = 1; g.cam.glitch(0.4, 0.4); g.input.rumble({ strong: 0.9, weak: 0.6, seconds: 0.5 });
  yield 0.45; it.goTo(p, { speed: 5.2, near: 0.9 });
}

/** One more stands in the ring than there are figures, with its back to the middle. `s.frames`: how many pictures in a row have it in them. */
export function among(g: any, s: any): void {
  for (let i = 0; i < s.twigs.flames.length; i++) if (i !== 1 && i !== 4) s.twigs.out(i);
  const { x, z } = s.twigs.middle, h = g.rng.pick([36, 88, 138, 200, 252, 310]), r = 4.1, side = g.rng.chance(0.5) ? 1 : -1, at: P2 = [x + Math.sin(h * RAD) * r, z - Math.cos(h * RAD) * r], out: P2 = [x + Math.sin(h * RAD) * 12, z - Math.cos(h * RAD) * 12], it = (s.it = creature(g, at, out)); s.frames = s.best = 0;
  s.only = true; g.player.warp([x - Math.sin(h * RAD) * 0.6 - 0.5, z + Math.cos(h * RAD) * 0.6 + 0.4], h + side * g.rng.range(100, 128));       // beside him: whoever only walks, whichever way, never has it before the lens
  g.every(1 / 60, () => { const f = g.player.torch.on ? g.cam.inFrame(high(it, 1.3), { seen: true }) : null; s.frames = f && f.x > 0.18 && f.x < 0.82 && flat(it.position, g.player.position) < 9 ? s.frames + 0.5 : 0; if (s.frames > s.best) { s.best = s.frames; if (s.best > 6) g.cam.glitch(s.best / 60, 0.1); } });
}

/** It comes up the stairs while the door stands open. In less than seven seconds it is there. */
export function* upstairsItComes(g: any, s: any, door: any): any {
  const h = s.house.spots, stairs: [any, string, number][] = [[h.entry, 'creak_floor', 0.5], [h.hallway_corner, 'creak_floor', 0.6], [h.hallway, 'step_wood_hollow', 0.55], [h.hallway, 'step_wood_hollow', 0.55], [h.hallway, 'step_wood_hollow', 0.5], [h.landing_corner, 'step_wood_hollow', 0.5], [h.landing_corner, 'step_wood_hollow', 0.45]];
  yield 0.6; for (const [i, [p, id, t]] of stairs.entries()) { if (!door.isOpen) break; g.sound.play(id, { at: p, gain: 1.2 + i * 0.12 }); g.input.rumble({ strong: 0.2 + i * 0.06, weak: 0, seconds: 0.1 }); s.room.light(1 - i * 0.05, 0.3 + i * 0.08); yield t; }
  const pounds = function* (): any { yield 0.35; for (let i = 0; i < 3 && !door.isOpen; i++) { g.sound.play('knock_pound', { at: door.position, gain: 1.5 }); g.cam.shake(0.3); yield 0.3; if (!door.isOpen) s.held++; } };        // it has held when it is still shut after the blow
  if (!door.isOpen) { yield* pounds(); return; }
  const it = (s.it = creature(g, [h.landing_corner.x, h.landing_corner.y, h.landing_corner.z], [door.position.x, door.position.z])); g.sound.play('creature_growl', { at: it, gain: 1.3 }); it.lookAt(g.player); it.goTo(door.position, { speed: 2.4, near: 0.5 }); yield 1;
  if (!door.isOpen) { yield* pounds(); return; }
  s.late = true; g.sound.play('creature_scream', { at: it }); g.player.fear = 1; g.cam.glitch(1, 0.6); it.goTo(g.player, { speed: 4.5, near: 0.8 });
}

/** It has stood in the closet all the time. The door swings open, it growls, and after three seconds it stoops, steps out and comes at a walk: whoever stands still or cannot make up his mind has it upon him.
 * The lantern goes down when it moves, and the lamp fails when it is within reach: nobody is to see what its face is like. */
export function* outOfTheCloset(g: any, s: any): any {
  const c = s.house.closets.find((q: any) => q.room === 'child'), it = (s.it = creature(g, [c.at.x, c.at.y, c.at.z], c.facing)); it.lookAt(g.player);
  yield 0.5; c.door.open(0.9); g.sound.play('door_open_creak', { at: c.at, gain: 1.5 })?.stop?.(1.4); g.player.fear = 1; yield 1.1; g.sound.play('creature_growl', { at: it, gain: 1.3 }); g.input.rumble({ strong: 0.8, weak: 0.5, seconds: 0.4 });
  yield 1.3; g.log('it steps out'); it.crouch = true; it.goTo(g.player, { speed: 1.9, near: 0.7 }); s.room.light(0.2, 0.7); let steps = 0;
  yield () => { if ((steps += it.speed / 60) > 0.8) { steps = 0; g.sound.play('step_wood_hollow', { at: it, gain: 1.3 }); } if (flat(it.position, g.player.position) < 1.9 && !s.black) { s.room.light(0); s.black = g.time + 1.6; } return s.over || (flat(it.position, g.player.position) < 1.15 && Math.abs(it.position.y - g.player.position.y) < 1.2); };
  if (!s.over) { g.log('it has him'); g.sound.play('creature_scream', { at: it }); g.cam.glitch(1, 0.5); s.over = true; }
}
/** Metres of the way that is left to walk from where he is, looked up four times a second. */
export function left(g: any, s: any, to: THREE.Vector3): number { if (g.time >= (s.look ?? 0)) { s.look = g.time + 0.25; let d = 0, from = g.player.position as THREE.Vector3; for (const q of g.world.path(from, to) as THREE.Vector3[]) { d += from.distanceTo(q); from = q; } s.way = d + flat(from, to); s.whole ??= s.way; } return s.way; }
