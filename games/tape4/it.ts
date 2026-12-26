import { THREE } from 'gecam';
import { float, mix, mx_noise_float, positionGeometry, positionView, smoothstep, uniform, vec3 } from 'three/tsl';

/**
 * What follows him. The library's creature is as pale as a man, and a lamp beside the lens makes a naked man of it. This one is taller and thinner, has the grey of the bark round it and loses itself upwards
 * in black, so that nobody ever sees a face; and its eyes throw the lamp back, as the eyes of animals do: one sees them before one sees what they belong to.
 * Black before a black wood is nothing at all, though: when he hides with the lamp out the moon lights the mist behind it (`night` in game.ts), and it goes past as an outline.
 */
export function creature(g: any, at: readonly number[], facing?: unknown): any {
  const p = g.people.add('creature_tall', facing === undefined ? { at } : { at, facing });
  dress(p); return p;
}
/** The same for one that is there already: on the copy of a friend who is online it comes without all this. */
export function dress(p: any): void {
  if (p.object.userData.dressed) return; p.object.userData.dressed = true; p.object.scale.set(0.86, 1.14, 0.86);
  p.object.traverse((o: any) => {
    if (!o.isMesh || !o.material?.colorNode || o.name === 'eyes') return;
    const m = o.material.clone(); delete m.userData.gid; m.userData.surface = {}; m.roughnessMap = null; m.roughness = 0.95;
    const up = smoothstep(float(0.7), float(1.75), positionGeometry.y), by = ([legs, head]: readonly [number, number]) => float(legs).sub(up.mul(legs - head)), far = smoothstep(float(7.4), float(9), positionView.length()).mul(lamp);
    m.colorNode = o.material.colorNode.mul(mix(by(NEAR), by(FAR), far)).mul(bark()); o.material = m;
  });
  p.object.userData.eyes = []; for (const x of [-0.034, 0.034]) { const eye = new THREE.Mesh(DISC(), SHINE()); eye.position.set(x, 0.082, 0.108); eye.userData.solid = false; p.joint('head').add(eye); p.object.userData.eyes.push(eye); }
}
/** Its eyes shine when a lamp is near; from far away the two of them would melt into one, like a lamp on its head. */
export function eyes(p: any, metres: number): void { for (const e of p.object.userData.eyes ?? []) e.visible = metres < 13; }
/** What is left of the colour of the skin at the legs and at the head: close by, and at the end of the lamp, where a thing as dark as that would not be there at all. */
const NEAR = [0.13, 0.022] as const, FAR = [0.95, 0.22] as const, lamp = uniform(1);
/** 1: he has light. 0: only the moon, and then it is black from near and far. */
export const lit = (k: number): void => { lamp.value = k; };
/** Long dark streaks from top to bottom, so that a lamp close by finds something to show. */
const bark = (): any => smoothstep(float(-0.55), float(0.5), mx_noise_float(positionGeometry.mul(vec3(34, 3.2, 34))).add(mx_noise_float(positionGeometry.mul(vec3(90, 14, 90))).mul(0.5))).mul(0.72).add(0.28);
/** A sound of the library that goes on until somebody stops it (its breath, the many voices), for so many seconds. */
export function awhile(g: any, id: string, o: any, seconds: number): void { const s = g.sound.play(id, o); g.after(seconds, () => s?.stop?.(0.9)); }
let disc: any = null, shine: any = null;
const DISC = (): any => (disc ??= new THREE.CircleGeometry(0.014, 12)), SHINE = (): any => { if (!shine) { shine = new THREE.MeshStandardMaterial({ color: 0xc8d2a8, roughness: 0.3, side: THREE.DoubleSide }); shine.userData.surface = { retro: 1 }; } return shine; };
