import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, type Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';

const { attribute, cameraPosition, cross, length, max, mix, normalize, positionGeometry, smoothstep, varying, vec3, vec4 } = TSL as any;
const MOST = 96;

/** Fires too far away for flames. Each becomes a soft point with the light of its flames, never smaller than a pixel or two: barrels beside a strip can be counted from 2 km, a camp fire shows across a valley. */
export class FarFires {
  readonly mesh: Mesh;
  private at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4); private how = new InstancedBufferAttribute(new Float32Array(MOST), 1); private geometry = new InstancedBufferGeometry(); private n = 0;
  constructor() {
    const q = this.geometry; q.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); for (const a of [this.at, this.how]) a.setUsage(DynamicDrawUsage); q.setAttribute('at', this.at); q.setAttribute('how', this.how); q.instanceCount = 0;
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 2, color: 0x000000 }), a = attribute('at', 'vec4'), away = length(a.xyz.sub(cameraPosition)), own = a.w.mul(0.36), half = max(own, away.mul(0.0013)), back = normalize(cameraPosition.sub(a.xyz)), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-4, 0, 0)));
    m.positionNode = a.xyz.add(right.mul(positionGeometry.x).mul(half)).add(vec3(0, positionGeometry.y.mul(half).add(own), 0));
    // The same light on more pixels is dimmer; far away it gets some of that back, as a film shows a light that no grain can hold.
    const far = varying(away), thin = varying(own.div(half)), burns = varying(attribute('how', 'float')); m.opacityNode = smoothstep(1, 0.15, length(positionGeometry.xy.toVarying())).mul(smoothstep(95, 150, far)); m.colorNode = vec4(0, 0, 0, 1);
    m.emissiveNode = mix(vec3(1, 0.24, 0.035), vec3(1, 0.34, 0.06), smoothstep(400, 1600, far)).mul(5200).mul(burns).mul(thin.mul(thin)).mul(smoothstep(250, 1400, far).mul(13).add(1));
    this.mesh = new Mesh(q, m); this.mesh.name = 'far fires'; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false; this.mesh.visible = false;
  }
  /** Before the fires of a step are counted. */
  clear(): void { this.n = 0; }
  /** One that burns now: `size` as in fx.stream, `level` how strongly. */
  add(p: Vector3, size: number, level: number): void { if (this.n >= MOST) return; this.at.setXYZW(this.n, p.x, p.y, p.z, size); this.how.setX(this.n++, level); }
  show(): void { this.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.at.needsUpdate = this.how.needsUpdate = true; }
  end(): void { this.geometry.dispose(); }
}
