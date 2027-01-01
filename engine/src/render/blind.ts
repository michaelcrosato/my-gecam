import { Electronics } from '../camera/electronics.ts';
import { TV } from '../camera/frame.ts';
import type { CameraModel } from '../camera/models.ts';

/**
 * Stands in for a View where nobody here looks at the picture: the camera of a player who sits at another device, or of one whom the autopilot plays. Lens, zoom and
 * machine are what they are, so that `inFrame` answers for him; nothing is drawn, and nothing of it lies on the graphics card.
 */
export class Blind {
  readonly blind = true;
  readonly electronics: Electronics;
  readonly recorder = { night: 0, meter: undefined, setInset(): void {}, setModel(): void {}, cut(): void {} };
  readonly lighting = { width: 480, height: 324 };
  readonly overscan = 1.12;
  /** As the rules see him: what his own window is like only his copy knows. */
  readonly shape = TV; whole = false;
  readonly settings = undefined;
  readonly settling = false;
  index = 0;
  model: CameraModel;
  constructor(model: CameraModel) { this.model = model; this.electronics = new Electronics(model); }
  setModel(model: CameraModel): void { this.model = model; this.electronics.swap(model); }
  cut(): void { this.electronics.reset(); }
}
