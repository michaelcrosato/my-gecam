import type { Shape } from '../camera/frame.ts';
import type { Session } from '../core/session.ts';
import { Recorder, type SavedClip } from './recorder.js';

/** Pixels a second an H.264 encoder of level 4.0 takes, which every phone and card has, at 60 pictures: no more than 1280 x 720. */
const MOST = 921600;
/** A clip looks like the window: half as large again as the tape, 960 x 720 at 4:3 and 1280 x 720 at 16:9, less where that would be too much for an encoder, and two thirds of it on phones. Even sides. */
export function clipSize({ aspect, lines }: Shape, small = false): [width: number, height: number] {
  const high = lines * 1.5, k = Math.min(1, Math.sqrt(MOST / (high * high * aspect))) * (small ? 2 / 3 : 1); return [8 * Math.round((high * aspect * k) / 8), 4 * Math.round((high * k) / 4)];
}
/** So far another shape is only trimmed to that of the clip; beyond that a new one begins. */
const NEAR = 1.12;
/** Seconds a clip in a new shape needs before it is worth more than the one of before. */
const WORTH = 12;
/** Seconds of play that are kept, and of the results behind them: enough to see how it ended. */
const KEEP = 60, AFTER = 3;

/** Always holds the last minute of play and saves it as an MP4, with sound. Pictures come straight from the tape, without prompts or menus. Time in the pause, on the title and on the results does not count. */
export class ClipSaver {
  private r: Recorder;
  private name: string;
  private aspect: number;
  private make: (shape: Shape) => Promise<Recorder | null>;
  /** The minute before the window was turned, as long as there is not enough of the new one. */
  private old: Recorder | null = null;
  private turning = false;
  /** When the last picture of play was taken, by the page's clock. */
  private played = 0;
  private constructor(r: Recorder, shape: Shape, name: string, make: ClipSaver['make']) { this.r = r; this.aspect = shape.aspect; this.name = name; this.make = make; }

  /** Null where the browser cannot encode video: the menus then leave "Save clip" out. */
  static async create(s: Session, sound: AudioNode | null): Promise<ClipSaver | null> {
    const small = !!s.engine.low, { device } = s.engine, make = async (shape: Shape): Promise<Recorder | null> => {
      const [width, height] = clipSize(shape, small), o = small ? { width, height, fps: 30, bitrate: 5e6 } : { width, height, fps: 60, bitrate: 11e6 * Math.max(1, (width * height) / 691200) };
      if (!(await Recorder.codecs(o).catch(() => null))) return null;
      return Recorder.create({ ...o, device, audio: sound, keep: KEEP + AFTER }).catch(() => null);
    }, { shape } = s.engine, r = await make(shape);
    return r && new ClipSaver(r, shape, s.spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clip', make);
  }
  /** Call while no picture comes because the game stands still. */
  rest(): void { this.r.rest(); }
  /** Call after every picture. */
  frame(s: Session): void {
    const now = performance.now() / 1000; if (s.phase !== 'over') this.played = now; else if (now - this.played > AFTER) return this.rest(); // whoever looks at the results wants to keep what was before them
    const { shape, view, panes } = s.engine, k = shape.aspect / this.aspect; if (this.turning || (panes.length < 2 && view.settling)) return; // the first pictures after a cut are for the light meter: the player does not see them either, and the last one stands until then
    if (k > NEAR || k < 1 / NEAR) void this.turn(shape); else this.r.frame(s.engine.picture(), s.turned / 1000 /* of the refresh that it is for: by when it was done they come now sooner, now later after each other, and one that follows too soon would be left out */, shape.aspect);
    if (this.old && this.r.seconds > WORTH) { this.old.close(); this.old = null; }
  }
  /** The window has another shape, and a video cannot change its own: another one begins, and the one of before can be saved until this is long enough. Of two from before, turned twice in a row, the longer one. */
  private async turn(shape: Shape): Promise<void> {
    this.turning = true; const was = this.r, r = await this.make(shape); if (this.closed) { r?.close(); return; } this.aspect = shape.aspect; // where it cannot be made the old one goes on, trimmed
    if (r) { void was.end(); if (!this.old || was.seconds > Math.min(WORTH, this.old.seconds)) { this.old?.close(); this.old = was; } else was.close(); this.r = r; } this.turning = false;
  }
  private get best(): Recorder { return this.old && this.old.seconds > this.r.seconds ? this.old : this.r; }
  get seconds(): number { return this.best.seconds; }
  /** The clip itself, for tests and games that want to do something else with it. */
  async take(seconds = KEEP + AFTER): Promise<SavedClip> { const { best } = this; if (best === this.r) await best.flush(); return best.clip(seconds, this.name); }
  async save(seconds = KEEP + AFTER): Promise<void> { Recorder.download(await this.take(seconds)); }
  /** Nobody will save it any more: the encoders stop, and the card gets back what it was read with. */
  close(): void { this.closed = true; this.old?.close(); this.old = null; this.r.close(); }
  private closed = false;
}
