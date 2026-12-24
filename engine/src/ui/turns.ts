/** Seconds the title card stands, the longer stay after somebody touched something, and the demo's own time. */
export const CARD = 7, STAY = 15, DEMO = 23;
/** So long the card stays over a new demo, until light and exposure have settled. */
const SETTLE = 3;

/** The title screen takes turns like an arcade machine: the card, then the running game with only a small line on it, then the card again. */
export class Turns {
  /** The card has gone and the demo has the picture to itself. */
  away = false;
  private t = 0;
  private stay = CARD;
  private back = Infinity;
  /** The card was called back a moment ago: a press right after that belongs to the same movement of the hand. */
  get waking(): boolean { return this.back < 0.45; }

  /**
   * Time goes by. `busy`: somebody reads a page of the menu. `cut`: the demo has ended or is being built, and the card covers for it.
   * Returns true when the card has just come or gone.
   */
  step(dt: number, o: { busy: boolean; cut: boolean }): boolean {
    this.back += dt; this.t = o.busy && !this.away ? 0 : this.t + dt;
    if (o.cut && !this.away) this.t = Math.min(this.t, this.stay - SETTLE);
    if (this.away ? !o.cut && this.t < DEMO : o.cut || this.t < this.stay) return false;
    this.away = !this.away; this.t = 0; this.stay = CARD;
    return true;
  }
  /** Somebody is there: the card at once, and time to read the menu. Returns true if it had been away. */
  wake(): boolean {
    const was = this.away;
    this.away = false; this.t = 0; this.stay = STAY;
    if (was) this.back = 0;
    return was;
  }
}
