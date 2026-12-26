// Rumble is a mix, not a call: a new playEffect cancels the one before it, so an engine hum would vanish at every bump.
import { InputError, needNumber } from './errors.ts';

export interface Pulse { strong?: number; weak?: number; leftTrigger?: number; rightTrigger?: number; seconds?: number }
export interface Mix { strong: number; weak: number; leftTrigger: number; rightTrigger: number }

/** So many seconds after a menu has opened the last bump is over. */
const EBB = 0.2;
export class RumbleMixer {
  private pulses: { p: Required<Pulse>; age: number }[] = [];
  private hums = new Map<string, Mix>();

  /** One bump that fades out: a shot, a kerb, a door. strong is the heavy left motor, weak the light right one. */
  pulse(p: Pulse): void {
    const full = { strong: 0, weak: 0, leftTrigger: 0, rightTrigger: 0, seconds: 0.12, ...p };
    for (const k of Object.keys(p)) if (!(k in full) || !['strong', 'weak', 'leftTrigger', 'rightTrigger', 'seconds'].includes(k)) throw new InputError(`rumble({ ${k} }) is unknown.`, `Use strong, weak, leftTrigger, rightTrigger (0..1) and seconds.`);
    needNumber('rumble strong', full.strong, 0, 1); needNumber('rumble weak', full.weak, 0, 1);
    needNumber('rumble leftTrigger', full.leftTrigger, 0, 1); needNumber('rumble rightTrigger', full.rightTrigger, 0, 1);
    needNumber('rumble seconds', full.seconds, 0.01, 5, ' seconds');
    this.pulses.push({ p: full, age: 0 });
    if (this.pulses.length > 32) this.pulses.shift();
  }
  /** A steady vibration that stays until you change it: engine, rotor, heartbeat. Call every frame if you like; 0, 0 ends it. */
  hum(id: string, strong: number, weak: number): void {
    needNumber(`hum "${id}" strong`, strong, 0, 1); needNumber(`hum "${id}" weak`, weak, 0, 1);
    if (strong === 0 && weak === 0) this.hums.delete(id);
    else this.hums.set(id, { strong, weak, leftTrigger: 0, rightTrigger: 0 });
  }
  clear(): void { this.pulses = []; this.hums.clear(); }
  /** Another tab came to the front: bumps are over, a hum waits for the game to go on. */
  hush(): void { this.pulses = []; }
  /** A menu opens: what still shakes from the game dies away, long as it was meant to be. What the menu itself makes felt comes after it and is whole. */
  ebb(): void { for (const q of this.pulses) q.p.seconds = Math.min(q.p.seconds, q.age + EBB); }

  /** Advance time and return the current mix. Bumps ride on top of the hum. `muteHums` is for menus: a paused engine must not buzz on. */
  mix(dt: number, muteHums = false): Mix {
    const m: Mix = { strong: 0, weak: 0, leftTrigger: 0, rightTrigger: 0 };
    if (!muteHums) for (const h of this.hums.values()) { m.strong = Math.max(m.strong, h.strong); m.weak = Math.max(m.weak, h.weak); }
    for (const q of this.pulses) {
      const left = 1 - q.age / q.p.seconds;
      const gain = left <= 0 ? 0 : Math.min(1, left * 2); // full for the first half, then fades
      m.strong += q.p.strong * gain; m.weak += q.p.weak * gain;
      m.leftTrigger += q.p.leftTrigger * gain; m.rightTrigger += q.p.rightTrigger * gain;
      q.age += dt;
    }
    this.pulses = this.pulses.filter((q) => q.age < q.p.seconds);
    for (const k of ['strong', 'weak', 'leftTrigger', 'rightTrigger'] as const) m[k] = Math.min(1, m[k]);
    return m;
  }
}

/** Decides when a changed mix is worth sending. playEffect lasts 250 ms and is renewed while the mix is not silent. */
export class RumbleSender {
  private last: Mix = { strong: 0, weak: 0, leftTrigger: 0, rightTrigger: 0 };
  private since = Infinity;
  private readonly renew: number;
  constructor(renewSeconds = 0.15) { this.renew = renewSeconds; }
  /** 'send' a new level, 'stop', or null for nothing to do. */
  step(m: Mix, dt: number): 'send' | 'stop' | null {
    this.since += dt;
    const silent = m.strong + m.weak + m.leftTrigger + m.rightTrigger < 0.01;
    const was = this.last.strong + this.last.weak + this.last.leftTrigger + this.last.rightTrigger >= 0.01;
    if (silent) {
      if (!was) return null;
      this.last = { ...m }; this.since = 0; return 'stop';
    }
    const change = Math.max(Math.abs(m.strong - this.last.strong), Math.abs(m.weak - this.last.weak), Math.abs(m.leftTrigger - this.last.leftTrigger), Math.abs(m.rightTrigger - this.last.rightTrigger));
    if (!was || (change > 0.04 && this.since >= 0.03) || this.since >= this.renew) { this.last = { ...m }; this.since = 0; return 'send'; }
    return null;
  }
  forget(): void { this.last = { strong: 0, weak: 0, leftTrigger: 0, rightTrigger: 0 }; this.since = Infinity; }
}
