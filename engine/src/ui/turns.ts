/** Seconds the title card stands while nobody touches anything: at first, between two scenes, after the last touch. */
export const CARD = 10;
/** Seconds a page of its menu stays open untouched, at least: whoever reads it, or looks into a dark corner while he sets the brightness, or has gone to the settings of 52in1, finds it as he left it. */
export const PAGE = 60;

/**
 * What the title does now. 'clip': the card goes, and a scene has the picture to itself. 'card': it comes back. 'build': the next scene is to be built behind the card.
 * 'close': nobody reads the open page any more.
 */
export type Cue = 'clip' | 'card' | 'build' | 'close';
/** `page`: for so many seconds the page of the menu that is open may stand untouched, 0 if there is none; `reading`: its text still rolls. `ready`: a scene stands behind the card. `building`: one is on its way. `ended`: the one that runs is over. */
export interface Title { page: number; reading: boolean; ready: boolean; building: boolean; ended: boolean }

/** The title screen takes turns like an arcade machine: the card, then a scene with only a small line on it, then the card again, then the next scene. */
export class Turns {
  /** The card has gone and the scene has the picture to itself. */
  away = false;
  private t = 0;
  private back = Infinity;
  /** The card came back by itself: nobody is there, and the next world may be built at once. Whoever has just touched something would have to wait for that. */
  private alone = false;
  private card: number;
  private between: number;
  /** `card`: how long it stands before the first scene; 0 for a picture without anything over it. `between`: the same between two scenes; with 0 only for as long as the next one is being made. */
  constructor(card = CARD, between = card ? CARD : 0) { this.card = card; this.between = between; }
  /** The card was called back a moment ago: a press right after that belongs to the same movement of the hand. */
  get waking(): boolean { return this.back < 0.45; }

  /** Time goes by. */
  step(dt: number, o: Title): Cue | null {
    this.back += dt; this.t = o.reading ? 0 : this.t + dt;
    if (this.away) { if (!o.ended) return null; this.away = false; this.t = 0; this.alone = true; return 'card'; }
    if (o.building) return null;
    if (this.t < (o.page || (this.alone ? this.between : this.card))) return this.alone && !o.ready ? 'build' : null;
    if (o.page) return 'close'; if (!o.ready) return 'build';
    this.away = true; this.t = 0; return 'clip';
  }
  /** A scene begins without waiting for the card: somebody has asked for it. */
  go(): void { this.away = true; this.t = 0; }
  /** Somebody is there: the card at once, and time to read the menu. Returns true if it had been away. */
  wake(): boolean { const was = this.away; this.away = this.alone = false; this.t = 0; if (was) this.back = 0; return was; }
}
