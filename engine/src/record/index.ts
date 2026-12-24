import type { Session } from '../core/session.ts';
import { Recorder, type SavedClip } from './recorder.js';

/** Always holds the last minute of play and saves it as an MP4, with sound. Pictures come straight from the tape, without prompts or menus. */
export class ClipSaver {
  private r: Recorder;
  private name: string;
  private constructor(r: Recorder, name: string) { this.r = r; this.name = name; }

  /** Null where the browser cannot encode video: the menus then leave "Save clip" out. */
  static async create(s: Session, sound: AudioNode | null): Promise<ClipSaver | null> {
    const small = !!s.engine.low, o = small ? { width: 640, height: 480, fps: 30, bitrate: 5e6 } : { width: 960, height: 720, fps: 60, bitrate: 11e6 };
    if (!(await Recorder.codecs(o).catch(() => null))) return null;
    const r = await Recorder.create({ ...o, device: s.engine.device, audio: sound, keep: 60 }).catch(() => null);
    return r && new ClipSaver(r, s.spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clip');
  }
  /** Call after every picture. */
  frame(s: Session): void { this.r.frame(s.engine.view.recorder.picture); }
  get seconds(): number { return this.r.seconds; }
  /** The clip itself, for tests and games that want to do something else with it. */
  async take(seconds = 60): Promise<SavedClip> { await this.r.flush(); return this.r.clip(seconds, this.name); }
  async save(seconds = 60): Promise<void> { Recorder.download(await this.take(seconds)); }
}
