import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three/webgpu';

/** How far a motorcycle leans that stands on its side stand, radians, to its left; and at least so far it leans as long as the stand is down. */
export const PROPPED = -0.19, UPRIGHT = -0.14;
/** Where the stand is hinged under the footpeg, and where its foot is, down on the ground and folded back along the frame; metres, in the space of a motorcycle that leans on it. */
const HINGE = new Vector3(-0.115, 0.262, 0.1), DOWN = new Vector3(-0.292, 0.058, 0.03), BACK = new Vector3(-0.14, 0.25, 0.375), UP = new Vector3(0, -1, 0), steel = new MeshStandardMaterial({ color: '#5d6063', metalness: 0.85, roughness: 0.42 });

/** The side stand: one leg of steel with a small foot. The model has none, and nothing on two wheels stands up by itself. */
export class SideStand {
  readonly object = new Group(); private readonly down = new Quaternion().setFromUnitVectors(UP, DOWN.clone().sub(HINGE).normalize()); private readonly back = new Quaternion().setFromUnitVectors(UP, BACK.clone().sub(HINGE).normalize());
  constructor() {
    const long = DOWN.distanceTo(HINGE), leg = new Mesh(new CylinderGeometry(0.0095, 0.0125, long, 8).translate(0, -long / 2, 0), steel), foot = new Mesh(new BoxGeometry(0.03, 0.009, 0.075).translate(0, -long, 0), steel); this.object.position.copy(HINGE); this.object.name = 'side stand'; for (const m of [leg, foot]) { m.userData.solid = false; m.userData.rays = false; this.object.add(m); }
  }
  /** 0 folded .. 1 down. */
  set(k: number): void { this.object.quaternion.slerpQuaternions(this.back, this.down, k); }
}
