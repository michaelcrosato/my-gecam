import { Color, type Material, type Mesh, MeshStandardNodeMaterial, type Object3D, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';

const { abs, attribute, dot, float, fract, mix, normalView, normalize, positionView, screenCoordinate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any;

/**
 * How another player is shown: like a second exposure on the tape. Half there, without colours of his own but for a breath of his seat's, no shadow, no
 * reflection. What makes it so lies in `userData.haunts` of everything he is made of, so that figures that are drawn in other ways, such as people made of blobs,
 * can follow it: `share`, how much of him is there, and `tint`, linear light.
 */
export interface Haunt { share: number; tint: Color; /** The same as `breath` below, for those who are not drawn by these materials. */ breath?: number }
const NONE: Haunt = { share: 0.5, tint: new Color(0.6, 0.6, 0.6) }, of = (o: any): Haunt => o.userData.haunts ?? NONE;
const share = uniform(0.5).onObjectUpdate(({ object }: any) => of(object).share), tint = uniform(new Color()).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(of(object).tint); });
/** Light a ghost gives off by itself, in the scene's own measure: always the same share of what the film can hold, or nobody would find him in the dark. */
const breath = uniform(0);
/** Before each picture: what the camera multiplies light with. */
export const expose = (exposure: number): void => { breath.value = 1 / Math.max(1e-6, exposure); };

/** The same share of the picture's points everywhere, evenly spread: too fine for the lens, so what remains is half a man. */
const grain = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
/** Metres in front of the lens at which he fades: at the start all of them stand where the player stands, and look through him. */
const near = uniform(1.1).onObjectUpdate(({ object }: any) => object.userData.fades ?? 1.1);

const made = new WeakMap<object, Material>(), LUMA = vec3(0.2126, 0.7152, 0.0722);
/** Its picture in grey, whatever it is made of. Hair and other cut-outs keep their edges. */
function ghostOf(m: any, shaded: boolean): Material {
  const had = made.get(m); if (had) return had;
  const x = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: m.side } as any), map = m.map as Texture | null, t = map ? texture(map, uv()) : null, cut = m.alphaTest > 0 || m.alphaHash;
  const own = m.color ? 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b : 0.5, light = (t ? dot(t.rgb, LUMA).mul(own) : float(own)).mul(shaded ? attribute('color', 'vec4').g : 1), grey = light.mul(0.75).add(0.1);
  x.colorNode = vec4(mix(vec3(grey), tint.mul(grey.mul(1.6)), 0.3), 1);
  // Edges first, as on a plate that was exposed twice: where he turns away from the lens there is most of him.
  const rim = float(1).sub(abs(dot(normalView, normalize(positionView)))).pow(2);
  x.emissiveNode = mix(vec3(0.5), tint, 0.65).mul(rim.mul(0.24).add(grey.mul(0.1))).mul(breath);
  x.opacityNode = share.mul(smoothstep(near, near.mul(2.2), positionView.z.negate())).mul(cut && t ? smoothstep(0.35, 0.5, t.a) : 1);
  x.alphaTest = 0.004; x.alphaTestNode = grain; x.userData.cover = 0.5; x.name = `ghost of ${m.name || 'something'}`;
  made.set(m, x); return x;
}

/** Turns everything below `root` into a ghost, or changes how much of him is there; null gives all of it back as it was. Call it again when something new hangs there, such as what a hand holds. */
export function haunt(root: Object3D, h: Haunt | null, fades = 1.1): void {
  root.traverse((o) => {
    if (h) { o.userData.haunts = h; o.userData.fades = fades; } else delete o.userData.haunts;
    const m = o as Mesh; if (!m.isMesh) { if ((o as any).isLamp || (o as any).isSprite) o.visible = !h; return; }
    const was = m.userData.alive as { material: Material | Material[]; rays: unknown; solid: unknown; visible: boolean } | undefined;
    if (!h) { if (was) { m.material = was.material; m.userData.rays = was.rays; m.userData.solid = was.solid; m.visible = was.visible; delete m.userData.alive; } return; }
    if (was) return;
    const all = (Array.isArray(m.material) ? m.material : [m.material]) as any[];
    m.userData.alive = { material: m.material, rays: m.userData.rays, solid: m.userData.solid, visible: m.visible }; m.frustumCulled = false; // a few at most, and all of them are built with the first picture
    // What only light rays meet stands for his shadow: he has none. Lamps' glasses and panes would shine on their own.
    if (m.userData.rays === 'only' || all.every((x) => x.visible === false || x.transparent || x.userData.glass || x.name === 'blobs lining')) { m.visible = false; return; }
    m.userData.rays = m.userData.solid = false; const list = all.map((x) => ghostOf(x, !!m.geometry.attributes.color && x.isMeshStandardNodeMaterial && !!(m as any).isSkinnedMesh)); m.material = Array.isArray(m.material) ? list : list[0];
  });
}
