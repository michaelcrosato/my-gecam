import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Slopes } from '../camera/frame.ts';
import type { View } from '../render/view.ts';
import { wrapTexture } from '../render/interop.ts';

const { Fn, attribute, float, max, mix, screenUV, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } = TSL as any;
const ROOM = 46;
/** `x` and `y`: 1 is the edge of the picture, `r` in half heights of a 4:3 one. */
interface Drop { x: number; y: number; r: number; age: number; life: number; slide: number; rest: number }

/**
 * Drops on the glass of the lens. They are far too close to be in focus: soft round windows that show the picture upside down
 * and smeared. They sit, run down when they grow heavy, and dry.
 */
export class LensDrops {
  readonly mesh: Mesh;
  private drops: Drop[] = [];
  private data = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  private geometry: InstancedBufferGeometry;
  private picture: any;
  private exposure = uniform(1);
  private wraps = new WeakMap<GPUTexture, any>();
  private debt = 0;

  constructor(view: View) {
    const g = (this.geometry = new InstancedBufferGeometry()), quad = new PlaneGeometry(2, 2);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('drop', this.data); g.instanceCount = 1;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }) as any, D = attribute('drop', 'vec4'), v = varying(D, 'lensDrop');
    this.picture = texture(this.wrap(view.lighting.color ?? view.lighting.motion));
    // Half height of the picture at 10 cm; the mesh rides with the camera.
    m.positionNode = Fn(() => { const q = attribute('position', 'vec3').xy; return vec3(D.x.add(q.x.mul(D.z)), D.y.add(q.y.mul(D.z).mul(1.12)), float(0)); })();
    const q = uv().sub(0.5).mul(2), r = q.length(), look = (dx: number, dy: number) => this.picture.sample(vec2(screenUV.x.sub(q.x.mul(0.34).add(dx * 0.02)), screenUV.y.add(q.y.mul(0.4).add(dy * 0.026))).clamp(0.01, 0.99)).rgb;
    const seen = look(0, 0).add(look(2.6, 1.5)).add(look(-1.8, 2.6)).add(look(-2.6, -1.5)).add(look(1.6, -2.6)).add(look(0.4, 1.3)).add(look(-1.2, -0.3)).mul(0.1429);
    const rim = smoothstep(0.3, 1, r);
    m.colorNode = vec4(vec3(0), smoothstep(1, 0.28, r).mul(v.w).mul(0.8));
    m.emissiveNode = seen.mul(mix(1.1, 0.8, rim)).div(max(this.exposure, 1e-9));
    this.mesh = new Mesh(g, m); this.mesh.name = 'fx lens'; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false; this.mesh.renderOrder = 30; this.mesh.visible = false;
  }
  private wrap(t: GPUTexture): any { let w = this.wraps.get(t); if (!w) this.wraps.set(t, (w = wrapTexture(t))); return w; }

  /** `amount` 0..1 of the glass wet; `rain` new drops keep coming. */
  step(dt: number, amount: number, rnd: () => number): void {
    this.debt += dt * amount * 5;
    if (amount > 0 && !this.drops.length) this.debt += 9 * amount;
    while (this.debt >= 1) { this.debt--; if (this.drops.length >= ROOM) this.drops.shift(); this.drops.push({ x: (rnd() * 2 - 1) * 1.02, y: rnd() * 2 - 1, r: 0.07 + 0.2 * rnd() ** 2.4, age: 0, life: 5 + 16 * rnd(), slide: 0, rest: 0.6 + 6 * rnd() }); }
    for (const d of this.drops) { d.age += dt; if (d.r > 0.13 && (d.rest -= dt) < 0) { d.slide += ((d.rest < -0.7 ? 0 : 1.1) - d.slide) * Math.min(1, dt * 5); d.y -= d.slide * dt; d.r *= 1 - 0.1 * d.slide * dt; if (d.rest < -1.1) d.rest = 0.4 + 4 * rnd(); } }
    this.drops = this.drops.filter((d) => d.age < d.life && d.y > -1.4);
  }
  /** `sees`: half of what is in the picture, one metre away; `old`: half the height of a 4:3 one. A drop is as large on the lens in every window, and a run is the same in all of them: they only lie further apart. */
  frame(view: View, eye: Vector3, turn: Quaternion, sees: Slopes, old: number): void {
    const n = view.lighting.color ? this.drops.length : 0; this.mesh.visible = n > 0; // nothing to show before the first picture
    if (!n) return;
    this.drops.forEach((d, i) => this.data.setXYZW(i, (d.x * sees.x) / old, (d.y * sees.y) / old, d.r, Math.min(1, d.age * 14) * Math.min(1, (d.life - d.age) * 0.7)));
    this.data.needsUpdate = true; this.geometry.instanceCount = n;
    const z = 0.1; this.mesh.position.set(0, 0, -z).applyQuaternion(turn).add(eye); this.mesh.quaternion.copy(turn); this.mesh.scale.setScalar(z * old);
    this.picture.value = this.wrap(view.lighting.color); this.exposure.value = view.settings?.exposure ?? 1;
  }
}
