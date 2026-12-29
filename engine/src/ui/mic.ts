import { hubSettings } from '../core/hub-settings.ts';

/** None is plugged in, or the browser has said no: it is asked again after so many milliseconds, or as soon as the player or 52in1 has changed something about it, though never twice within a second because of the latter: its news may be that answer. */
const AGAIN = 30000, NEWS = 1000;
/**
 * The player's own microphone, for games in which something out there listens. It comes from 52in1 alone, where the player has said once whether games may hear him: this page never asks, and on a page of its own there
 * is none. Then it is on by itself, unless he has switched it off in this game, and open only while the game really listens: not on the title, not in a pause.
 */
export class Mic {
  /** The game has asked for it, so the settings page offers it. */
  wanted = false;
  private choice = true;
  private ear: { stream: MediaStream; context: AudioContext; of: AnalyserNode } | null = null;
  private opening = false; private heard = -Infinity; private asked = 0; private later = 0; private hub: ReturnType<typeof hubSettings> = null; private timer: ReturnType<typeof setInterval> | undefined;
  private wave = new Float32Array(1024);
  get on(): boolean { return this.ear !== null; }
  /** The player's switch in this game. */
  get chosen(): boolean { return this.choice; }
  set chosen(on: boolean) { this.choice = on; this.later = 0; this.follow(); }
  /** What would have to happen first, in words for the settings page; '' when it may be used. */
  get problem(): string { const h = hubSettings(); return !h ? 'Allow it on 52in1.com, in Settings.' : h.mic ? '' : h.micLater ? 'Allowed. Open the game again to use it.' : "Allow it in 52in1's Settings, under Sound."; }
  get muted(): boolean { return !!hubSettings()?.muted; }
  /** 0 quiet room, about 0.5 speaking, 1 shouting. 0 while it is off. */
  get level(): number {
    this.wanted = true; if (this.rests) return 0; this.heard = performance.now(); if (!this.ear) { this.follow(); return 0; }
    const { context, of } = this.ear; if (context.state === 'suspended' && navigator.userActivation?.hasBeenActive) void context.resume().catch(() => undefined);
    of.getFloatTimeDomainData(this.wave); let s = 0; for (const v of this.wave) s += v * v;
    return Math.min(1, Math.max(0, (10 * Math.log10(s / this.wave.length + 1e-9) + 52) / 42));
  }
  /** Nobody plays now: it is shut at once, and stays so whoever asks, as a gauge does in the picture behind the pause menu. With `false` somebody plays again, and it opens when the game listens. */
  rest(on = true): void { this.rests = on; if (on) this.follow(); }
  private rests = false;
  /** Open or shut, as the game, the player and 52in1 have it at this moment. */
  private follow(): void {
    const h = hubSettings(); if (h && this.hub !== h) { this.hub = h; h.addEventListener('change', () => { this.later = Math.min(this.later, this.asked + NEWS); this.follow(); }); }
    const may = !!h?.mic && !this.rests && this.choice && this.wanted && performance.now() - this.heard < 5000; if (!may) return this.shut(); if (this.ear || this.opening || performance.now() < this.later || typeof AudioContext === 'undefined') return;
    this.opening = true; this.asked = performance.now(); void h!.openMicrophone().catch(() => null).then((stream) => {
      this.opening = false; if (!stream) { this.later = performance.now() + AGAIN; return; } let context: AudioContext | null = null;
      try { context = new AudioContext(); const of = context.createAnalyser(); of.fftSize = 1024; context.createMediaStreamSource(stream).connect(of); this.ear = { stream, context, of }; } catch { this.later = performance.now() + AGAIN; for (const t of stream.getTracks()) t.stop(); void context?.close().catch(() => undefined); return; } // a page may have only so many of them: then nobody listens, and nothing stays open
      clearInterval(this.timer); this.timer = setInterval(() => this.follow(), 1000); this.follow(); // taken back while it opened?
    });
  }
  private shut(): void { clearInterval(this.timer); const e = this.ear; if (!e) return; this.ear = null; for (const t of e.stream.getTracks()) t.stop(); void e.context.close().catch(() => undefined); }
}
export const mic = new Mic();
