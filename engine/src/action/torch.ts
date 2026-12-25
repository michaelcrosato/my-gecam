import { Group, type Object3D, Vector3 } from 'three/webgpu';
import { Lamp } from '../light/lamps.ts';

/**
 * The beam of a strong hand torch of the time, three lamps in one place: a hot spot that burns out on the wall, a paler ring around it where the reflector
 * throws the light it did not focus, and a wide weak corona straight from the bulb, as far as the rim lets it: about a 75th of the peak, but enough for a
 * face at arm's length beside the beam. Shines along +Z, like everything one can hold.
 */
export class Beam extends Group {
  readonly centre: Lamp;
  readonly ring: Lamp;
  readonly spill: Lamp;
  constructor(lumens = 470) {
    super();
    this.name = 'torch light';
    this.centre = new Lamp({ kind: 'spot', lm: lumens * 0.27, kelvin: 3050, angle: 13, soft: 0.9, radius: 0.018 });
    this.ring = new Lamp({ kind: 'spot', lm: lumens * 0.18, kelvin: 2900, angle: 33, soft: 0.42, radius: 0.018 });
    this.spill = new Lamp({ kind: 'spot', lm: lumens * 0.55, kelvin: 2850, angle: 136, soft: 0.35, radius: 0.012 });
    for (const l of this.parts) { l.rotation.y = Math.PI; l.level = 1e-7; this.add(l); }
  }
  private get parts(): Lamp[] { return [this.centre, this.ring, this.spill]; }
  shine(power: number, time: number): void { const k = burns(power, time); for (const l of this.parts) l.level = k; }
  /** Points at a place in the world, from where its parent has put it. */
  toward(p: Vector3): void { this.lookAt(p); }
}
/** How brightly a lamp burns on a battery of 0..1. A weak one turns the light yellow long before it goes out, and now and then a contact fails. */
export function burns(power: number, time: number): number {
  return Math.max(1e-7, power <= 0 ? 0 : power >= 0.16 ? 1 : 0.12 + 5.5 * power * (0.75 + 0.25 * Math.sin(time * 21) * Math.sin(time * 7.3)) * (Math.sin(time * 2.1) * Math.sin(time * 5.7) > 0.86 ? 0.15 : 1));
}
/** The glowing glass of the torch model itself. */
export function lens(torch: Object3D): (on: number) => void {
  const list: any[] = [];
  // Its own light passes through all of it: at a wall the light starts further back than the glass, and must not stay inside the housing.
  torch.traverse((o: any) => { if (o.isMesh && !/lamp_head|lens|glass/.test(o.material?.name ?? '')) { o.material = o.material.clone(); o.material.userData = { ...o.material.userData, surface: { ...o.material.userData.surface, noShadow: true } }; } });
  torch.traverse((o: any) => { if (o.isMesh && /lamp_head|lens|glass/.test(o.material?.name ?? '')) { o.material = o.material.clone(); o.material.emissive.set(0xffe2b0); o.material.userData.surface = { ...o.material.userData.surface, lamp: true, noShadow: true }; list.push(o.material); } });
  return (on) => { for (const m of list) m.emissiveIntensity = on * 30000; };
}
