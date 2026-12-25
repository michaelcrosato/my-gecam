import { Group, type Object3D, Vector3 } from 'three/webgpu';
import { Lamp } from '../light/lamps.ts';

/**
 * The beam of a strong hand torch of the time: a small hot centre that burns out what is near, and a wide soft spill. Two
 * lamps in one place. Shines along +Z, like everything one can hold.
 */
export class Beam extends Group {
  readonly centre: Lamp;
  readonly spill: Lamp;
  constructor(lumens = 350) {
    super();
    this.name = 'torch light';
    this.centre = new Lamp({ kind: 'spot', lm: lumens * 0.42, kelvin: 3050, angle: 15, soft: 0.95, radius: 0.018 });
    this.spill = new Lamp({ kind: 'spot', lm: lumens * 0.58, kelvin: 2900, angle: 58, soft: 1, radius: 0.018 });
    for (const l of [this.centre, this.spill]) { l.rotation.y = Math.PI; l.level = 1e-7; this.add(l); }
  }
  shine(power: number, time: number): void { const k = burns(power, time); for (const l of [this.centre, this.spill]) l.level = k; }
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
  torch.traverse((o: any) => { if (o.isMesh && /lamp_head|lens|glass/.test(o.material?.name ?? '')) { o.material = o.material.clone(); o.material.emissive.set(0xffe2b0); o.material.userData.surface = { ...o.material.userData.surface, lamp: true, noShadow: true }; list.push(o.material); } });
  return (on) => { for (const m of list) m.emissiveIntensity = on * 30000; };
}
