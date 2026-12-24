// Which device did the player use last? Pure and clock-free, so it can be tested frame by frame.
export type DeviceKind = 'pad' | 'kbm' | 'touch';

/**
 * Buttons, keys, clicks and fingers are deliberate, so they switch at once.
 * A bumped mouse or a drifting stick is not: soft signals fill a bucket that leaks away in a quarter second, and they
 * only win when the other device has been quiet for a moment. Prompts therefore never flicker.
 */
export class DeviceTracker {
  current: DeviceKind;
  /** Seconds since the current device last did anything deliberate. */
  quiet = Infinity;
  /** Seconds since the last switch. */
  settled = Infinity;
  private bucket: Record<DeviceKind, number> = { pad: 0, kbm: 0, touch: 0 };
  constructor(initial: DeviceKind) { this.current = initial; }

  /** A press. Returns true when the device changed. */
  hard(kind: DeviceKind): boolean {
    if (kind === this.current) { this.quiet = 0; return false; }
    return this.switchTo(kind);
  }
  /** Movement. `amount` 1 is a clear, deliberate move. Returns true when the device changed. */
  soft(kind: DeviceKind, amount: number): boolean {
    if (kind === this.current) return false;
    this.bucket[kind] += amount;
    return this.bucket[kind] >= 1 && this.quiet > 0.4 && this.settled > 0.5 ? this.switchTo(kind) : false;
  }
  /** The current device is clearly in use (a held stick, a moving mouse), so soft signals from others do not count. */
  busy(kind: DeviceKind): void { if (kind === this.current) this.quiet = 0; }
  step(dt: number): void {
    this.quiet += dt; this.settled += dt;
    const leak = Math.exp(-dt / 0.25);
    this.bucket.pad *= leak; this.bucket.kbm *= leak; this.bucket.touch *= leak;
  }
  private switchTo(kind: DeviceKind): boolean {
    this.current = kind; this.quiet = 0; this.settled = 0;
    this.bucket = { pad: 0, kbm: 0, touch: 0 };
    return true;
  }
}
