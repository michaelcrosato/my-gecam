import { type Game, THREE } from 'gecam';
import type { Car } from './night.ts';

const MARKS = 20, STEP = 10;
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/**
 * Help for whoever wants it: marks on the road along the way somebody takes who has driven here for years, past the others and through the gaps, and red where he would brake.
 * They lie on the road and do not run ahead of the car. That somebody sits beside the player and never touches a thing: his hands are put back where they were.
 */
export function guide(g: Game, route: any, his: () => Car) {
  const plate = (color: number) => { const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, roughness: 1 }); m.userData.surface = { lamp: true, noShadow: true }; const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 5).rotateX(-Math.PI / 2), m, MARKS); o.frustumCulled = false; o.userData.rays = o.userData.solid = false; o.visible = false; g.scene.add(o); return o; };
  let calm: ReturnType<typeof plate> | null = null, stop: ReturnType<typeof plate> | null = null;
  const somebody = g.vehicles.follow(route, { kmh: 320, skill: 0.93 }) as { step(c: unknown, dt: number): void; goal?: number | null };
  const at = new THREE.Object3D(); let goal = 0, brakes = 0, due = 0;
  return {
    on: false,
    step(dt: number, busy: boolean): void {
      const car = his(), shown = this.on && busy && car.speed > 6 && !car.upsideDown && !g.demo; if (calm) calm.visible = stop!.visible = shown; if (!shown) return;
      calm ??= plate(0xffd21c); stop ??= plate(0xff2a12);
      const mine = { ...car.controls }, revs = (car as any).pressed; somebody.step(car, dt); brakes += ((car.controls.brake > 0.12 ? 1 : 0) - brakes) * Math.min(1, dt * 12); car.controls = mine; (car as any).pressed = revs;
      if ((due -= dt) > 0) return; due = 0.05;
      const here = route.nearest(car.position), v = Math.max(8, car.speed), want = somebody.goal ?? here.side * 0.9; goal += (want - goal) * 0.35;
      const long = Math.abs(goal - here.side) / 2.4 + 0.7, grip = 0.9 - 0.27 * g.sky.wet, from = Math.ceil((here.distance + 13) / STEP) * STEP, glow = 1.5 / Math.max(1e-4, (g.engine.view as any).settings?.exposure ?? 0.05); let a = 0, b = 0;
      for (let i = 0; i < MARKS; i++) {
        const d = from + i * STEP, far = d - here.distance, side = (x: number) => here.side + (goal - here.side) * smooth((x - here.distance) / v / long), p = route.at(d, side(d)), lean = (Math.atan2(side(d + 3) - side(d - 3), 6) * 180) / Math.PI;
        at.position.copy(p.point); at.position.y += 0.035; at.rotation.set(0, (-(p.heading + lean) * Math.PI) / 180, 0); at.updateMatrix();
        const fast = Math.sqrt(Math.max(0, v * v - 11 * far)) * 3.6 > route.limit(d, grip, STEP) + 6 || (brakes > 0.5 && far < v * 1.6);
        if (fast) stop.setMatrixAt(b++, at.matrix); else calm.setMatrixAt(a++, at.matrix);
      }
      calm.count = a; stop.count = b; calm.instanceMatrix.needsUpdate = stop.instanceMatrix.needsUpdate = true;
      (calm.material as THREE.MeshStandardMaterial).emissiveIntensity = glow; (stop.material as THREE.MeshStandardMaterial).emissiveIntensity = glow * 1.6;
    },
  };
}
