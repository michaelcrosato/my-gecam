import type { Game } from '../contract.ts';
import { handsOf } from '../core/seats.ts';
import type { Cam } from './index.ts';
import { setsOf } from '../input/sets.ts';
import { Held, Mounted } from './holders.ts';

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/**
 * What the player's own fingers do on the camera, so that no game has to wire it up: the zoom rocker and night shot of a camera held in the hand;
 * for a cameraman (controls 'camera') also focus, iris and white balance; from the seat of an aircraft looking round, and closer while the zoom
 * button is held. A game that moves the zoom itself has it for itself: these hands stay off for a second and a half.
 */
export class Fingers {
  private g: Game;
  private cam: Cam;
  private turn = { yaw: 0, pitch: 0 };
  private closer = false;
  constructor(g: Game, cam: Cam) { this.g = g; this.cam = cam; }

  step(dt: number): void {
    const { g, cam } = this, h = cam.holder, me = h?.by ?? (g as any).made?.get('player'), i = handsOf(g, me) as any; this.hands = i;
    if (!me || !me.alive || me.frozen || i.mode === 'ui') return;
    if (h instanceof Held) { this.rocker(dt, i, cam); if (cam.view.model.sensor.infrared && i.typeOf('nightShot') === 'button' && i.consume('nightShot') && cam.nightAt !== g.engine.tick) { cam.nightShot = !cam.nightShot; this.click(); } if (this.set('camera')) this.cameraman(dt, i, cam); }
    else if (h instanceof Mounted && me.mode === 'fly') this.seat(dt, i, h, cam);
  }
  private set(genre: 'walk' | 'camera'): boolean { const c = (this.g as any).spec?.controls; return !!c && setsOf(c).includes(genre); }
  /** Of whoever holds it. */
  private hands: any = null;
  private click(): void { this.hands.rumble({ strong: 0, weak: 0.25, seconds: 0.03 }); }
  private rocker(dt: number, i: any, cam: Cam): void {
    const most = cam.view.model.lens.zoom; if (most <= 1 || i.typeOf('zoom') !== 'axis') return;
    // In a game on foot the rocker is an extra of the machine: reading it here does not ask for a rocker on the glass of a phone.
    const asked = i.asked as Set<string>, had = asked.has('zoom'), v = i.value('zoom') as number; if (!had && this.set('walk')) asked.delete('zoom');
    if (v && !cam.handed) cam.motor(clamp(cam.zooming * 2 ** (v * 1.5 * dt), Math.min(1, cam.rest), most));
  }
  private cameraman(dt: number, i: any, cam: Cam): void {
    const e = cam.view.electronics;
    if (i.typeOf('autoFocus') === 'button' && i.consume('autoFocus')) { cam.focus(cam.focused === null ? e.distance : null); this.click(); }
    const f = i.typeOf('focus') === 'axis' ? (i.value('focus') as number) : 0; if (f) cam.focus(clamp((typeof cam.focused === 'number' ? cam.focused : e.distance) * 2 ** (f * 1.8 * dt), 0.4, 80));
    const s = i.typeOf('iris') === 'axis' ? (i.value('iris') as number) : 0; if (s) cam.exposure = clamp(cam.exposure + s * 1.6 * dt, -3, 3);
    if (i.typeOf('whiteBalance') === 'button' && i.consume('whiteBalance')) { cam.balance = cam.balance === null ? 3200 : cam.balance < 4000 ? 5600 : null; this.click(); }
  }
  private seat(dt: number, i: any, h: Mounted, cam: Cam): void {
    const e = i.typeOf('glance') === 'vector' ? (i.vector('glance') as { x: number; y: number }) : { x: 0, y: 0 }, k = 1 - Math.exp(-dt * 7), t = this.turn;
    t.yaw += (e.x * 70 - t.yaw) * k; t.pitch += (e.y * 24 - t.pitch) * k; h.glance = Math.abs(t.yaw) + Math.abs(t.pitch) > 0.05 ? t : null;
    const want = i.typeOf('zoom') === 'button' && i.held('zoom') && cam.view.model.lens.zoom > 1.5; if (want !== this.closer) { this.closer = want; if (!cam.handed) cam.motor((want ? 2.4 : 1) * cam.rest); }
  }
}
