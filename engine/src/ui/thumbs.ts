import type { Game, Genre, Person, Vehicle } from '../contract.ts';
import { AimAssist, aimedAt, AutoFire, autoThrottle, createTouch, haptic, type Input, presets, type Touch, touchLayout, type TouchLayout } from '../input/index.ts';
import { takenAway } from '../input/actions.ts';
import { OFFER_HEIGHT, SIZES, type Spot } from '../input/touch-layout.ts';
import { show, tongue } from '../core/tongue.ts';
import type { Hud } from './hud.ts';

/** What a phone shows for a game: the left thumb's stick, buttons for the right one, small ones in the corner, a rocker. */
export interface TouchPlan { stick?: string; run?: string; look?: string; buttons: { action: string; drag?: boolean }[]; corner: string[]; /** Two-way control under the right thumb: zoom, the throttle lever, or the game's own. */ rocker?: string; /** What the game reads and nobody can reach on the glass. */ lost: string[] }

/** Most important first. `*` lets the finger that holds the button aim with it. Things to use pop up by themselves as offers. */
const BY_GENRE: Record<Genre, { stick?: string; run?: string; look?: string; buttons: string[]; corner: string[]; rocker?: string }> = {
  walk: { stick: 'move', run: 'run', look: 'look', buttons: ['light', 'crouch', 'jump', 'nightShot'], corner: ['notes'], rocker: 'zoom' },
  shooter: { stick: 'move', run: 'sprint', look: 'look', buttons: ['fire*', 'aim*', 'reload', 'crouch', 'nextWeapon', 'grenade', 'jump', 'melee', 'gadget'], corner: ['light', 'map'] },
  drive: { stick: 'steer', look: 'glance', buttons: ['brake', 'handbrake', 'headlights', 'horn', 'lookBack'], corner: ['camera', 'reset'] },
  fly: { stick: 'stick', look: 'glance', buttons: ['flaps', 'airbrake', 'fire', 'missile', 'gear', 'boost'], corner: ['camera'], rocker: 'throttle' },
  camera: { stick: 'move', run: 'run', look: 'look', buttons: ['record', 'light', 'nightShot', 'steady', 'autoFocus'], corner: [], rocker: 'zoom' },
  none: { buttons: [], corner: [] },
};
const MOST = 6;
/** Nobody misses these until it is known that the game uses them. */
const SPARE = new Set(['gadget', 'jump', 'grenade']);

/**
 * Chooses the controls. `asked` holds the actions the game has read so far (null: not known yet): buttons nobody reads stay away,
 * and so do actions the game took off pad and keys (`pad: null, keys: null`). What makes this game special, `own` actions it added
 * or described anew and the free `gadget`, comes right after the genre's main two.
 */
export function planTouch(genre: Genre, actions: Record<string, { type: string; pad?: unknown; keys?: unknown; mouse?: unknown; phone?: unknown }>, asked: ReadonlySet<string> | null, o: { throttleByItself?: boolean; shiftByHand?: boolean; own?: readonly string[] } = {}): TouchPlan {
  const g = BY_GENRE[genre], base = presets[genre](), bare = (b: string): string => b.replace('*', '');
  const has = (a: string | undefined): a is string => !!a && a in actions && !takenAway(actions[a]) && actions[a].phone !== false, wanted = (a: string): boolean => has(a) && (asked ? asked.has(a) : !SPARE.has(a));
  const free = genre === 'none', ahead = (a: string): boolean => !!(actions[a]?.phone as { first?: boolean } | undefined)?.first; // what the game wants right under the thumb
  const placed = [...g.buttons.slice(0, 2).map(bare), ...g.corner, g.run, ...(free || ahead('interact') ? [] : ['interact']), 'pause'], special = (a: string): boolean => !(a in base) || !!o.own?.includes(a) || (a === 'gadget' && !!asked);
  const own = [...new Set([...(o.own ?? []), ...Object.keys(actions)])].filter((a) => actions[a]?.type === 'button' && !placed.includes(a) && special(a) && wanted(a));
  const buttons = g.buttons.map((b) => ({ action: bare(b), ...(b.endsWith('*') ? { drag: true } : {}) })).filter((b) => wanted(b.action) && !own.includes(b.action));
  if (genre === 'drive' && !o.throttleByItself && has('throttle')) buttons.unshift({ action: 'throttle' });
  if (genre === 'drive' && o.shiftByHand) buttons.splice(2, 0, ...['shiftUp', 'shiftDown'].filter(has).map((action) => ({ action })));
  buttons.splice(Math.min(2, buttons.length), 0, ...own.map((action) => ({ action })));
  buttons.sort((a, b) => +ahead(b.action) - +ahead(a.action));
  // The first two-way control a game adds gets the rocker, if the genre leaves it free. What finds no place is named, so that `gecam test` can say so.
  const more = [...new Set([...(o.own ?? []), ...Object.keys(actions)])].filter((a) => actions[a] && actions[a].type !== 'button' && ![g.stick, g.look, g.rocker, ...(genre === 'drive' ? ['throttle', 'brake'] : [])].includes(a) && special(a) && has(a) && (!asked || asked.has(a)));
  const ready = g.rocker && actions[g.rocker]?.type === 'axis' && (genre === 'walk' ? asked?.has(g.rocker) && has(g.rocker) : has(g.rocker)) ? g.rocker : undefined, mine = ready ? undefined : more.find((a) => actions[a].type === 'axis');
  // Where the game makes all of its controls itself the left thumb is free: for its first stick, or else for a second lever, which lies on its side there; and the bare glass turns what it calls a view.
  const spare = (type: string, not?: string): string | undefined => (free ? more.find((a) => actions[a].type === type && a !== not) : undefined), stick = spare('vector') ?? spare('axis', mine), look = spare('look');
  const rocker = ready ?? mine, lost = more.filter((a) => a !== mine && a !== stick && a !== look), room = MOST - (rocker ? 1 : 0), corner = g.corner.filter(wanted);
  for (const b of buttons.splice(room)) if (corner.length < 2 && actions[b.action].type === 'button') corner.push(b.action); else if (own.includes(b.action)) lost.push(b.action); // the genre's own lesser ones nobody misses
  return { stick: has(g.stick) ? g.stick : stick, run: has(g.run) && has(g.stick) ? g.run : undefined, look: has(g.look) && (g.look !== 'glance' || wanted(g.look)) ? g.look : look, buttons, corner: corner.slice(0, 2), rocker, lost };
}

/** The touch layer of one run: the input module's controls by the plan, our rocker, and help for what thumbs do badly. */
export class Thumbs {
  readonly plan: TouchPlan;
  readonly touch: Touch;
  private input: Input<any>;
  private hud: Hud;
  private rocker: HTMLElement | null = null;
  private off = new AbortController();
  private assist = new AimAssist();
  private trigger = new AutoFire();
  private genre: Genre;
  /** The picture keeps this shape and the controls lie beside it; left out, they lie on one that fills the screen. */
  private aspect: number | undefined;
  /** So many buttons it will have once the game has asked for everything it has announced; and where those will be that are not there yet. */
  private coming: number;
  later: readonly Spot[] = [];

  constructor(input: Input<any>, hud: Hud, picture: HTMLElement, genre: Genre, plan: TouchPlan, aspect?: number, fullscreen?: () => boolean, coming = 0) {
    this.input = input; input.levers = { upright: plan.rocker, lying: plan.stick }; this.hud = hud; this.plan = plan; this.genre = genre; this.aspect = aspect; this.coming = coming;
    if (plan.rocker) this.rocker = this.makeRocker(plan.rocker);
    this.touch = createTouch(input, { root: hud.stage, picture, stick: plan.stick, run: plan.run, look: plan.look, buttons: plan.buttons, corner: plan.corner, prompts: hud.prompts, aspect, fullscreen, scores: () => hud.scores, grab: (x, y) => hud.grab(x, y), onLayout: (l) => this.arrange(l) });
    if (this.rocker) this.touch.el.append(this.rocker);
    hud.touch = this.touch;
    this.touch.el.classList.add(genre);
    if (this.touch.layout) this.arrange(this.touch.layout);
  }
  /** A scene is on, or its last picture still stands: only pause and what is offered lie on the glass. */
  get still(): boolean { return this.touch.el.classList.contains('still'); }
  set still(on: boolean) { this.touch.el.classList.toggle('still', on); }
  dispose(): void { this.off.abort(); this.letGo(); if (this.plan.rocker) this.input.touch.set(this.plan.rocker, 0); this.touch.dispose(); this.hud.touch = null; }

  /** The rocker takes the main button's place and the others fan out round it. */
  private arrange(l: TouchLayout): void {
    if (l.kind !== this.kind) this.rest?.(); this.kind = l.kind; const { plan } = this, whole = !this.aspect, { clientHeight: h = innerHeight, clientWidth: w = innerWidth } = this.hud.stage, inset = this.input.settings.touchSide === 'left' ? { ...l.inset, left: l.inset.right, right: l.inset.left } : l.inset; this.hud.place(l.picture, l.kind, whole, inset);
    // Below this line a phone held upright has its menus: under the picture, or under the title card where the picture is everywhere.
    this.hud.stage.style.setProperty('--deck', `${l.kind !== 'portrait' ? 0 : whole ? l.inset.top + 12 + w * 0.75 : l.picture.y + l.picture.h}px`);
    if (!this.touch) return; const n = plan.buttons.length; this.later = this.coming > n && !this.rocker ? touchLayout(w, h, this.touch.room(), this.coming, this.aspect, SIZES[this.input.settings.touchSize], this.hud.scores, this.touch.mirrored).buttons.slice(n) : [];
    if (whole) this.touch.el.querySelectorAll<HTMLElement>('.touch-button.small').forEach((el) => { el.style.zIndex = '1'; }); else
    // Beside a wide picture bar the small buttons lie in a row, out of the way of the thumb's fan.
    if (l.kind === 'landscape' && l.picture.x >= 60 + 50 * this.plan.corner.length) ['pause', ...this.plan.corner].forEach((a, i) => { const el = this.touch.el.querySelector<HTMLElement>(`.touch-button.small[data-touch="${a}"]`), p = l.corner[0]; if (el) { el.style.left = `${p.x - p.r + (p.x < w / 2 ? i : -i) * 50}px`; el.style.top = `${p.y - p.r}px`; } });
    else if (l.kind === 'landscape' && this.plan.corner.length > 1 && !this.hud.scores) { // where the bar is too narrow for that, the third one goes over to the other thumb: on this side it would lie on the fan
      const el = this.touch.el.querySelector<HTMLElement>(`.touch-button.small[data-touch="${this.plan.corner[1]}"]`), p = l.corner[0]; if (el) { el.style.left = `${this.touch.room().left + 30 - p.r}px`; el.style.top = `${p.y - p.r}px`; }
    }
    if (!this.rocker) return;
    const safe = this.touch.room(), full = touchLayout(w, h, safe, this.plan.buttons.length + 1, this.aspect, SIZES[this.input.settings.touchSize]), spots = full.buttons, main = spots[0], put = (el: HTMLElement, x: number, y: number, rx: number, ry: number): void => { Object.assign(el.style, { left: `${x - rx}px`, top: `${y - ry}px`, width: `${rx * 2}px`, height: `${ry * 2}px` }); el.style.setProperty('--r', `${rx}px`); };
    // The pop-ups have a line of their own under it when the phone lies, and stand above everything when it is upright: the rocker ends before them, and they step aside for what has moved.
    const lies = l.kind === 'landscape', wide = main.r * 0.72, line = lies ? h - full.offers.bottom - OFFER_HEIGHT - 8 : Infinity, top = main.y - main.r * 1.75, end = Math.min(main.y + main.r * 1.75, Math.max(line, top + main.r * 2.2)), x0 = main.x + main.r * 0.2;
    const taken = [{ x: x0 - wide, top, end }]; put(this.rocker, x0, (top + end) / 2, wide, (end - top) / 2);
    // Beside the picture of a long phone there is room for the rocker and one column: then nothing has to lie on the picture.
    const r = wide, many = this.plan.buttons.length - (this.plan.buttons.length > 2 ? 1 : 0), pitch = Math.min(r * 2 + 6, (line - r * 2 - 60) / Math.max(1, many - 1)), room = lies && pitch > r * 2 + 2 && w - safe.right - l.picture.x - l.picture.w >= wide * 2 + r * 2 + 30;
    this.plan.buttons.forEach((b, i) => {
      const el = this.touch.el.querySelector<HTMLElement>(`.touch-button[data-touch="${b.action}"]`), p = spots[i + 1]; if (!el || !p) return;
      let at = { x: p.x - main.r * 0.25, y: p.y + (p.x > main.x - main.r ? Math.sign(p.y - main.y) * main.r * 0.6 : 0), r: p.r };
      if (room) at = i === 2 ? { x: x0, y: top - r - 8, r } : { x: x0 - wide - 8 - r, y: line - r - (i < 2 ? i : i - 1) * pitch, r };
      put(el, at.x, at.y, at.r, at.r); taken.push({ x: at.x - at.r, top: at.y - at.r, end: at.y + at.r });
    });
    if (whole && !lies) this.hud.place(l.picture, l.kind, whole, { ...inset, bottom: Math.max(l.inset.bottom, h - Math.min(...taken.map((t) => t.top)) + 6) });
    const pops = this.touch.el.querySelector<HTMLElement>('.touch-offers')!.style; pops.bottom = `${lies ? full.offers.bottom : h - Math.min(...taken.map((t) => t.top)) + 12}px`; pops.right = `${lies ? Math.max(safe.right + 14, ...taken.filter((t) => t.end > line + 2).map((t) => w - t.x + 12)) : full.offers.right}px`;
  }
  /** Which way the phone is held; and lets go of the rocker: turned, or with another window in front, no finger is on it any more. */
  private kind = ''; private rest: (() => void) | null = null;
  private makeRocker(action: string): HTMLElement {
    const el = document.createElement('div'), signal = this.off.signal, zoom = action === 'zoom', a = this.input.need(action, ['axis'], 'touch rocker');
    el.className = 'rocker'; el.dataset['ui'] = ''; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', a.def.label ?? action);
    el.innerHTML = `<b>${zoom ? 'T' : '+'}</b><i></i><b>${zoom ? 'W' : '−'}</b>${zoom ? '' : '<span></span>'}`; if (!zoom) tongue.guide(el.querySelector('span')!).textContent = show('action', a.def.label ?? action); // T and W stand on every camera; of anything else nobody could tell what it moves
    let id = -1;
    const push = (e: PointerEvent): void => { const r = el.getBoundingClientRect(), v = Math.max(-1, Math.min(1, (r.top + r.height / 2 - e.clientY) / (r.height * 0.36))), k = Math.abs(v) < 0.18 ? 0 : v; el.style.setProperty('--v', String(k)); this.input.touch.set(action, k); };
    const rest = this.rest = (): void => { id = -1; el.style.setProperty('--v', '0'); el.classList.remove('down'); this.input.touch.set(action, 0); };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || this.input.mode === 'ui') return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('down'); haptic(this.input, 'tick'); push(e); }, { signal });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) push(e); }, { signal });
    addEventListener('blur', rest, { signal }); el.addEventListener('pointerup', (e) => { if (e.pointerId === id) rest(); }, { signal }); el.addEventListener('pointercancel', (e) => { if (e.pointerId === id) rest(); }, { signal });
    return el;
  }

  /** Runs once per step while the player uses the glass; pads and keyboards never come here. */
  step(dt: number, g: Game, foes: (() => readonly Person[]) | null): void {
    const { asked } = this.input, n = asked.size;
    this.help(dt, g, foes);
    if (asked.size > n) { let i = 0; for (const a of asked) if (i++ >= n) asked.delete(a); } // what the help itself has read says nothing about the game; a set keeps its order
  }
  /** Is a finger on the controls? Then they are not laid out anew: the stick would slip from under the thumb. */
  get held(): boolean { return (this.touch as unknown as { fingers: ReadonlyMap<number, unknown> }).fingers.size > 0 || !!this.rocker?.classList.contains('down'); }
  private help(dt: number, g: Game, foes: (() => readonly Person[]) | null): void {
    const i = this.input, s = i.settings, made = (g as any).made as Map<string, any> | undefined, player = made?.get('player');
    if (i.device !== 'touch' || i.mode === 'ui') { if (this.helping) this.letGo(); return; }
    // A scene is there to be looked at: what does nothing now is out of the way, only pause and what is offered stay. It ends with a cut, and until that shows the new place the old picture stands: the controls wait for it.
    this.still = !!player?.frozen || (this.still && g.engine.settling); this.helping = true;
    if (this.genre === 'drive' && s.touchAutoThrottle && !i.gone(i.need('throttle', null, 'touch').id) && !this.plan.buttons.some((b) => b.action === 'throttle')) {
      const car = player?.vehicle;
      this.hold('throttle', autoThrottle({ speed: car?.speed ?? 0, brake: i.value('brake'), handbrake: 'handbrake' in this.actions && i.held('handbrake') }));
    }
    if (this.genre === 'drive' && player?.manual && player.vehicle) { // without a gear asked for, the car changes by itself
      const car = player.vehicle as Vehicle;
      if (!s.touchAutoGears) car.controls.gear ??= car.gear; else if (car.controls.gear !== undefined) { this.lever = car; car.controls.gear = undefined; }
    }
    if (this.genre === 'fly' && 'rudder' in this.actions) { // feet follow the hand; on the ground they do the steering
      const x = i.vector('stick').x, slow = (player?.vehicle?.speed ?? 0) < 28;
      this.hold('rudder', Math.max(-1, Math.min(1, x * (slow ? 1 : 0.35))));
    }
    if (this.genre === 'shooter' && player && this.plan.look) this.aim(dt, g, player, foes ? foes() : null);
  }
  private get actions(): Record<string, true> { return (this.names ??= Object.fromEntries(this.input.actionNames().map((n) => [n, true]))); }
  private names: Record<string, true> | null = null;
  private helping = false;
  /** What is held for the thumbs at this moment. Nothing else is let go for them: a game without ready-made controls may call a stick of its own `rudder`. */
  private readonly ours = new Set<string>();
  private hold(name: string, v: number | boolean): void { this.ours.add(name); this.input.touch.set(name, v); }
  /** Another device took over: what was held for the thumbs is let go, so that pad and keyboard play the game as it is. */
  private letGo(): void {
    this.helping = this.pulled = false; this.pull = 0; this.trigger = new AutoFire(); for (const a of this.ours) this.input.touch.set(a, 0); this.ours.clear();
    if (this.lever) { this.lever.controls.gear ??= this.lever.gear; this.lever = null; }
  }
  /** Seconds into the present pull of the trigger, and whether it is back right now. */
  private pull = 0;
  private pulled = false;
  /** The car whose gears were changed by hand before the thumbs came. */
  private lever: Vehicle | null = null;

  private aim(dt: number, g: Game, player: any, foes: readonly Person[] | null): void {
    const i = this.input, s = i.settings, people: readonly Person[] = foes ?? ((g as any).made.get('people')?.all as readonly Person[] | undefined) ?? [], p = g.cam.position;
    const targets = people.filter((x) => x.alive && x !== player.person).map((x) => ({ id: x.name, position: { x: x.position.x, y: x.position.y + 1.15, z: x.position.z }, radius: 0.32, who: x }));
    const view = { position: p, yaw: (-player.heading * Math.PI) / 180, pitch: (player.pitch * Math.PI) / 180 }, m = i.vector(this.plan.stick ?? 'move'), look = i.look(this.plan.look!);
    if (s.touchAim > 0 && targets.length) {
      const to = this.assist.adjust(dt, view, look, targets, { strength: s.touchAim, moving: Math.hypot(m.x, m.y) > 0.1, aimStarted: 'aim' in this.actions && i.pressed('aim') }), k = s.touchSensitivity * i.lookScale || 1;
      const dy = (to.yaw - look.yaw) / k, dp = ((to.pitch - look.pitch) / k) * (s.invertY ? -1 : 1);
      if (dy || dp) i.touch.look(this.plan.look!, dy, dp);
    }
    // The trigger pulls itself only at people the game has named as enemies: never at a bystander.
    if (foes && s.touchAutoFire && 'fire' in this.actions) {
      const on = this.trigger.step(dt, aimedAt(view, targets), (t) => g.world.sees(p, (t as any).who.position.clone().setY(t.position.y), [(t as any).who, (t as any).who.object, player.person, player.person?.object]));
      // In short pulls: a pistol wants a new one for every shot, and an automatic fires bursts.
      this.pull = on ? (this.pull + dt) % 0.42 : 0;
      const fire = on && this.pull < 0.3;
      if (fire !== this.pulled && !this.touch.el.querySelector('[data-touch="fire"].down')) { this.pulled = fire; this.hold('fire', fire); }
    } else if (this.pull) { this.pulled = false; this.pull = 0; this.trigger = new AutoFire(); if (!this.touch.el.querySelector('[data-touch="fire"].down')) i.touch.set('fire', 0); } // nobody is an enemy any more
  }
}
