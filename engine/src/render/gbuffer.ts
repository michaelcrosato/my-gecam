import {
  type Camera, Matrix4, type Object3D, DepthTexture, FloatType, HalfFloatType, Lighting, NearestFilter, RedIntegerFormat, RenderTarget, RGBAFormat, RGFormat, RGBFormat, type Scene,
  SRGBColorSpace, type Texture, UnsignedByteType, UnsignedInt101111Type, UnsignedIntType, type WebGPURenderer,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Formats } from './blobs.ts';
import { StillDraws } from './still-draws.ts';

const { mrt, vec4, vec3, float, uniform, diffuseColor, roughness, metalness, emissive, normalWorld, positionLocal, positionPrevious, modelWorldMatrix, packNormalToOctahedral, instanceIndex, renderGroup, Fn } = TSL as any;

/** Row of the material table (1..4095), set by the scene sync; and an id per object so history never leaks between things. */
const materialId = uniform(0, 'uint').onObjectUpdate(({ material }: any) => material.userData.gid ?? 1);
const objectId = uniform(0, 'uint').onObjectUpdate(({ object }: any) => object.userData.gid ?? object.id);
const packedId = Fn((builder: any) => {
  const { object } = builder;
  const id = object.isInstancedMesh || object.count > 1 ? objectId.add(instanceIndex) : objectId;
  return materialId.shiftLeft(20).bitOr(id.bitAnd(0xfffff));
}, 'uint');

/**
 * Motion under the engine's control. three keeps last frame's matrices only while an object is on screen, so something that
 * comes back into view would streak across the picture; here every object's last matrix is stored every step.
 * `current` and `previous` are the view's projection x view matrices without sub-pixel shift.
 */
export const motion = { current: uniform(new Matrix4()).setGroup(renderGroup), previous: uniform(new Matrix4()).setGroup(renderGroup) }; // the same for everything in a picture: sent once
/** Where everything was in the last picture of the camera that is drawing: each remembers it for itself, for an extra one takes a picture only now and then. */
let lastWorld = new WeakMap<Object3D, Matrix4>(); const kept = new WeakMap<object, WeakMap<Object3D, Matrix4>>();
/** Before a camera draws. `fresh`: its last picture does not count, after a cut. */
export function recall(camera: object, fresh: boolean): void { let m = fresh ? undefined : kept.get(camera); if (!m) kept.set(camera, (m = new WeakMap())); lastWorld = m; }
const previousWorld = uniform(new Matrix4()).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(lastWorld.get(object) ?? object.matrixWorld); });
const movement = Fn(() => {
  const a = motion.current.mul(modelWorldMatrix).mul(positionLocal), b = motion.previous.mul(previousWorld).mul(positionPrevious);
  return a.xy.div(a.w).sub(b.xy.div(b.w));
}, 'vec2')();
/** After a camera has drawn its picture. */
export function rememberPlaces(scene: Object3D): void {
  scene.traverse((o: any) => { if (o.isMesh || o.isPoints || o.isSprite) { let m = lastWorld.get(o); if (!m) lastWorld.set(o, (m = new Matrix4())); m.copy(o.matrixWorld); } });
}

/**
 * three.js compiles only what the camera sees at the moment, and whoever comes into the picture later would make the game stand still for up to half a second. It gathers what it is going to compile before it
 * waits for the first time: so long nothing counts as out of the picture.
 */
export function everywhere<T>(scene: Object3D, gather: () => T): T {
  const culled: Object3D[] = []; scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } }); try { return gather(); } finally { for (const o of culled) o.frustumCulled = true; }
}

/**
 * What all cameras of a renderer have in common: what is written down for each dot, and what has been drawn before. three.js knows a shader again by these very objects. So a second camera finds all of them there with its first
 * picture, and a window of another size as well; if each had its own, all of a place would be built once more in that picture, a tenth of a second long.
 */
interface Common { outputs: any; noLights: any; still: StillDraws }
const commons = new WeakMap<object, Common>();
function commonOf(renderer: WebGPURenderer): Common {
  const had = commons.get(renderer); if (had) return had;
  // Lambert, Phong, toon and basic materials have no roughness of their own: matt, as the ray table takes them.
  // (three.js builds its own node material behind a plain one; here it is still the plain one, and both kinds count.)
  const own = (n: any, other: number) => Fn(({ material }: any) => (material.isMeshStandardMaterial || material.isMeshStandardNodeMaterial ? n : float(other)))();
  const outputs = mrt({
    albedo: vec4(diffuseColor.rgb, own(roughness, 0.9)),
    normal: vec4(packNormalToOctahedral(normalWorld).mul(0.5).add(0.5), own(metalness, 0), 0),
    emissive: vec3(emissive),
    velocity: movement,
    id: packedId(),
  }), noLights = new Lighting() as any; noLights.enabled = false; // no light loops in the shaders and no shadow maps: our own passes do the light
  const c = { outputs, noLights, still: new StillDraws(renderer, [materialId, objectId, previousWorld], (o) => lastWorld.get(o)) }; commons.set(renderer, c); return c;
}

/**
 * Everything the light needs to know about each pixel, drawn once by three.js:
 *   albedo   rgba8unorm-srgb  base colour, roughness
 *   normal   rgb10a2unorm     world normal (octahedral), metalness, 1 for people made of blobs: no flat normal can be had from their depth
 *   emissive rg11b10ufloat    light given off, cd/m2 divided by EMISSIVE_SCALE
 *   velocity rg16float        NDC motion since the last picture, y up
 *   id       r32uint          material << 20 | object
 *   depth    depth32float     reversed: 1 near, 0 far
 */
export class GBuffer {
  readonly target: RenderTarget;
  readonly albedo: Texture;
  readonly normal: Texture;
  readonly emissive: Texture;
  readonly velocity: Texture;
  readonly id: Texture;
  readonly depth: DepthTexture;
  private renderer: WebGPURenderer;
  private common: Common;
  /** What has not changed since the last picture is drawn by it. */
  get still(): StillDraws { return this.common.still; }

  constructor(renderer: WebGPURenderer, width: number, height: number) {
    this.renderer = renderer; this.common = commonOf(renderer);
    const rt = (this.target = new RenderTarget(width, height, { count: 5, depthBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: UnsignedByteType }));
    this.depth = rt.depthTexture = new DepthTexture(width, height, FloatType);
    const [a, n, e, v, i] = rt.textures as any[];
    a.name = 'albedo'; a.colorSpace = SRGBColorSpace;
    n.name = 'normal'; n.internalFormat = 'rgb10a2unorm';
    e.name = 'emissive';
    if (renderer.hasFeature('rg11b10ufloat-renderable')) { e.format = RGBFormat; e.type = UnsignedInt101111Type; } else e.type = HalfFloatType;
    v.name = 'velocity'; v.format = RGFormat; v.type = HalfFloatType; // three finds the motion output by this name
    i.name = 'id'; i.format = RedIntegerFormat; i.type = UnsignedIntType;
    [this.albedo, this.normal, this.emissive, this.velocity, this.id] = [a, n, e, v, i];
  }

  private within<T>(fn: () => T): T {
    const r = this.renderer as any, old = [r.getRenderTarget(), r.getMRT(), r.lighting, r.transparent];
    r.setRenderTarget(this.target); r.setMRT(this.common.outputs); r.lighting = this.common.noLights; r.transparent = false;
    try { return fn(); } finally { r.setRenderTarget(old[0]); r.setMRT(old[1]); r.lighting = old[2]; r.transparent = old[3]; }
  }

  render(scene: Scene, camera: Camera): void {
    const r = this.renderer, { still } = this; still.stats.again = still.stats.moved = still.stats.whole = 0; r.setRenderObjectFunction(still.draw as any); try { this.within(() => r.render(scene, camera)); } finally { r.setRenderObjectFunction(null as any); }
  }
  /** Builds every pipeline up front, so nothing stutters when it first appears: of all there is, or only `of` this. */
  compile(scene: Scene, camera: Camera, of: Object3D = scene): Promise<unknown> { return everywhere(of, () => this.within(() => (this.renderer as any).compileAsync(of, camera, scene))); }
  /** What the card calls the textures above: for passes that draw into them and are prepared before there is a picture. */
  get formats(): Formats { return { albedo: 'rgba8unorm-srgb', normal: 'rgb10a2unorm', glow: this.emissive.type === HalfFloatType ? 'rgba16float' : 'rg11b10ufloat', velocity: 'rg16float', id: 'r32uint', depth: 'depth32float' }; }
  resize(width: number, height: number): void { this.target.setSize(width, height); }
  dispose(): void { this.target.dispose(); }
}
