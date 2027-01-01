import { Color, type Group, type Mesh, MeshStandardMaterial, Vector2 } from 'three/webgpu';
import { Assets, type LibraryItem } from '../core/assets.ts';
import { glb, texture } from '../props/load.ts';
import { glassMaterial } from './glass.ts';

/** A boat as it lies in the library: hull, deck, fittings, glass, wheel or outboard, door, and the glass of each lamp, each a mesh of its own under its name. */
export interface BoatModel { readonly item: LibraryItem; readonly scene: Group }
/** What one holds on to, steers with or looks through at a hand's breadth stops nobody who walks. */
const AIR = new Set(['fittings', 'wheel', 'outboard']);
/** The colour of the glass before each of its lamps. */
export const LENS: Readonly<Record<string, string>> = { lamp_port: '#ff2a1c', lamp_starboard: '#22e07a', lamp_blue: '#2a5cff' };

/** Reads one. Outside has one set of pictures, the wheelhouse inside another; without a browser there are only the shapes. */
Assets.loader('boat', async (item, get): Promise<BoatModel> => {
  const pictures = typeof createImageBitmap === 'undefined' ? [] : ['color', 'orm', 'normal', 'inColor', 'inOrm', 'inNormal'].filter((k) => item.files[k]);
  const [scene, ...tex] = await Promise.all([get('model').then((b) => glb(b, undefined, item.id)), ...pictures.map(async (k) => texture(await get(k), item.files[k]!, { of: item.id, srgb: /color/i.test(k) }))]), T = Object.fromEntries(pictures.map((k, i) => [k, tex[i]!]));
  const made = (color?: typeof tex[number], orm?: typeof tex[number], normal?: typeof tex[number]): MeshStandardMaterial => { const m = new MeshStandardMaterial({ color: color ? 0xffffff : 0x8a8a80, roughness: orm ? 1 : 0.7, metalness: orm ? 1 : 0, map: color ?? null, roughnessMap: orm ?? null, metalnessMap: orm ?? null, normalMap: normal ?? null }); if (normal) m.normalScale = new Vector2(1, -1); m.userData.keep = true; return m; };
  const out = made(T['color'], T['orm'], T['normal']), inside = made(T['inColor'], T['inOrm'], T['inNormal']), glass = pictures.length ? glassMaterial(null) : made(); glass.userData.keep = true; glass.userData.glass = true;
  scene.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh) return; const name = (m.material as { name?: string }).name ?? ''; for (let p: { name: string; parent: unknown } | null = m; p; p = p.parent as typeof p) { if (AIR.has(p.name)) m.userData.solid = false; if (p.name.startsWith('lamp_') || p.name === 'wheel') m.userData.rays = false; /* small things that only cost the light its time */ }
    m.material = name === 'in' ? inside : name === 'glass' ? glass : name === 'lamp' ? Object.assign(new MeshStandardMaterial({ color: new Color(LENS[lampOf(m)] ?? '#fff4dc').multiplyScalar(0.5), roughness: 0.25 }), { userData: { keep: true } }) : out;
  });
  return { item, scene };
});
/** The name of the lamp that a mesh belongs to. */
export function lampOf(m: { name: string; parent: unknown }): string { for (let p: { name: string; parent: unknown } | null = m; p; p = p.parent as typeof p) if (p.name.startsWith('lamp_')) return p.name; return ''; }
