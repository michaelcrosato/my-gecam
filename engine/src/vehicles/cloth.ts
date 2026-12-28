import { Color, type Material, type MeshStandardMaterial, MeshStandardNodeMaterial, type Texture, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { choose, fail } from '../core/errors.ts';
import { hexOf } from './colors.ts';
import { ofThing } from '../render/still-draws.ts';

const { cameraPosition, clamp, dot, mix, modelWorldMatrix, positionGeometry, texture, uniform, vec3, vec4 } = TSL as any;
/** What is worn at the wheel, by name: sleeves and the body they belong to. The library names them the same way (data.sleeves). */
export const WORN = { sports: 'dark sports jacket with light stripes', suit: 'dark suit', denim: 'denim jacket', hoodie: 'brown sweatshirt, bare forearms', police: 'dark blue uniform', soldier: 'olive field jacket' } as const;
export type Sleeves = keyof typeof WORN | `#${string}`;
/** Checks what a game asks for: a name, or a colour as '#rrggbb'. */
export function sleevesOf(x: unknown, where: string): Sleeves { if (typeof x !== 'string' || !x) fail(where, `sleeves is ${JSON.stringify(x)}`, "give a name such as 'suit', or a colour: sleeves: '#2b3038'."); if (x[0] === '#' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x)) return hexOf(x) as Sleeves; choose(where, 'kind of sleeves', x, WORN, "Or give a colour: sleeves: '#2b3038'."); return x as Sleeves; }

const NONE = new Vector4(), FREE = new Vector4(0, 0, 0, 1e9), c0 = new Color();
/** Another colour for the cloth of one arm or body, in userData.dye of the mesh: factors for its brightness, and 1 when there is one. */
const dyeOf = ofThing(uniform(NONE.clone()).onObjectUpdate(({ object }: any) => object.userData.dye ?? NONE), 'dye');
/** Where the eyes of the body are that these arms belong to, and how near a camera has to be to see them. */
const eyesOf = ofThing(uniform(FREE.clone()).onObjectUpdate(({ object }: any) => object.userData.eyes ?? FREE), 'eyes');
/** Turns cloth of that brightness (data.cloth of the library) into that colour; folds and seams stay. */
export function dyeFor(want: Sleeves | null, cloth: number): Vector4 | undefined { if (want?.[0] !== '#' || !(cloth > 0)) return undefined; c0.set(want); return new Vector4(c0.r / cloth, c0.g / cloth, c0.b / cloth, 1); }
/** A picture whose cloth can be dyed; `where` says what of it is cloth. */
const dyed = (map: Texture, where: (c: any) => any): any => { const c = texture(map), l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); return mix(c.rgb, clamp(dyeOf.xyz.mul(l), 0, 0.85), where(c).mul(dyeOf.w)); };

/** Somebody at the wheel or on the saddle. What of him is cloth stands in the alpha of his picture. */
export function bodyMaterial(map: Texture, cloth: number): MeshStandardNodeMaterial { const m = new MeshStandardNodeMaterial({ map, roughness: 0.72 }); m.colorNode = dyed(map, (c) => c.a); m.userData.cloth = cloth; m.userData.surface = { dry: true }; return m; }
/** How near its eyes a camera is that looks out of a body, metres. */
export const OWN_EYES = 0.32;
/**
 * A body for whoever looks out of it: without its head, and at a wheel without its arms, because finer ones sit on its shoulders (cockpit.ts). Only in
 * pictures taken from there: a second camera, or the picture in a corner, sees all of it. The origin of the model is between the eyes.
 */
export function own(m: Material, shoulder: number | null): Material {
  const key = shoulder === null ? 'headless' : 'bodyOnly'; if (m.userData[key]) return m.userData[key]; const k = new MeshStandardNodeMaterial({ roughness: 0.72, map: (m as MeshStandardMaterial).map }), away = cameraPosition.sub(modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz).length().greaterThan(OWN_EYES);
  k.colorNode = (m as MeshStandardNodeMaterial).colorNode; k.maskNode = away.or(shoulder === null ? positionGeometry.length().greaterThan(0.3) : positionGeometry.y.lessThan(-0.165).and(positionGeometry.x.abs().lessThan(shoulder + 0.125))); k.userData.plain = m; k.userData.cloth = m.userData.cloth; k.userData.surface = m.userData.surface; return (m.userData[key] = k);
}
/** The fine arms on those shoulders: only in the pictures where the body does without its own. The blue of their roughness picture says what is cloth. */
export function armMaterial(m: MeshStandardMaterial): MeshStandardNodeMaterial {
  if (m.userData.fine) return m.userData.fine; const k = new MeshStandardNodeMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: m.roughness, metalness: 0 }); k.normalScale.copy(m.normalScale); const mask = m.metalnessMap;
  if (m.map) k.colorNode = dyed(m.map, () => (mask && m.userData.cloth ? texture(mask).b : 0)); k.maskNode = cameraPosition.sub(eyesOf.xyz).length().lessThan(eyesOf.w); k.userData.surface = { ...m.userData.surface, dry: true }; k.userData.cloth = m.userData.cloth; return (m.userData.fine = k);
}
