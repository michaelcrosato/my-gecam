import { Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, CylinderGeometry, Vector3 } from 'three/webgpu';
import type { Game, LightPart, Place } from '../contract.ts';
import { Lamp, type LampOptions } from './lamps.ts';

/** Lamps for games. Each comes with a glowing bulb, tube or panel, so it is seen as well as felt. */
export class Light implements LightPart {
  private g: Game;
  constructor(g: Game) { this.g = g; }
  lamp(o: LampOptions & { at?: Place; look?: Place; bare?: boolean } = {}): Lamp {
    const { at, look, bare, ...rest } = o, l = new Lamp(rest);
    if (!bare && l.kind !== 'spot' && l.kind !== 'headlamp' && l.kind !== 'window') l.add(glow(l));
    if (at) { l.position.copy(this.g.world.point(at)); this.g.scene.add(l); }
    if (look) { const p = this.g.world.point(look); l.lookAt(new Vector3().copy(l.position).multiplyScalar(2).sub(p)); }
    return l;
  }
}
/** The visible part of a lamp. Its light already comes from the lamp, so shadow and bounce rays skip it; mirrors and puddles show it. */
export function glow(l: Lamp): Mesh {
  const m = new MeshStandardMaterial({ color: 0x000000, emissive: l.tint.clone(), emissiveIntensity: Math.min(60000, l.nits), roughness: 1 });
  m.userData.surface = { lamp: true, noShadow: true };
  const g = l.kind === 'panel' ? new PlaneGeometry(l.size[0], l.size[1]).rotateY(Math.PI) : l.kind === 'tube' ? new CylinderGeometry(l.radius, l.radius, l.size[0], 10).rotateZ(Math.PI / 2) : new SphereGeometry(l.radius, 16, 12);
  const mesh = new Mesh(g, m), rated = m.emissiveIntensity;
  mesh.userData.solid = false;
  mesh.onBeforeRender = () => { m.emissiveIntensity = l.on ? rated * l.level : 0; };
  return mesh;
}
